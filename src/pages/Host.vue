<script setup>
import { inject, ref } from 'vue'
import { showConfirmDialog, showToast } from 'vant'
import { rpc } from '../api.js'
import { josa } from '../lib/josa.js'

const g = inject('group')
const busy = ref(false), error = ref(''), nextName = ref('')
const seedNames = ref(Array.from({ length: 9 }, (_, i) => `친구${i + 1}`).join('\n'))
const SEED_PIN = '0000'
const seed = () => run(async () => {
  const n = await rpc('seed_members', { p_group: g.id, p_names: seedNames.value.split('\n'), p_pin: SEED_PIN })
  showToast(n ? `${n}명을 넣었어요` : '새로 넣을 이름이 없어요')
})

async function run(fn) {
  error.value = ''; busy.value = true
  try { await fn(); await g.refresh() } catch (e) { error.value = e.message } finally { busy.value = false }
}
const flag = (what, value) => run(() => rpc('set_event_flag', { p_group: g.id, p_what: what, p_value: value }))
async function endEvent() {
  try {
    await showConfirmDialog({ title: `${g.event.name} 끝내기`, message: '끝내면 방장 말고는 점수, 선물, 뽑기, 투표를 바꿀 수 없어요. 열려 있는 버저와 투표는 닫히고 진행 중인 마피아는 중단돼요. 방장은 나중에 다시 열 수 있어요.', confirmButtonText: '끝내기', cancelButtonText: '취소' })
  } catch { return }
  await run(() => rpc('end_event', { p_group: g.id }))
}
const reopen = () => run(async () => { await rpc('reopen_event', { p_group: g.id }); showToast('다시 열었어요') })
async function openNext() {
  const name = nextName.value.trim()
  try {
    await showConfirmDialog({ title: `${name} 열기`, message: `${g.event.name}의 점수와 선물은 기록으로 남고, 점수판과 선물이 새로 시작돼요. 멤버는 그대로예요.`, confirmButtonText: '열기', cancelButtonText: '취소' })
  } catch { return }
  await run(async () => { await rpc('new_event', { p_group: g.id, p_name: name }); nextName.value = ''; showToast(`${josa(name, '을/를')} 열었어요`) })
}
</script>

<template>
  <main class="page">
    <van-empty v-if="!g.me.is_host" image="error" description="방장만 쓸 수 있는 화면이에요." />
    <template v-else>
      <h1 class="page-title">{{ g.event.name }}</h1>
      <p class="lead">{{ g.event.ended_at ? '끝난 모임이에요. 방장만 기록을 고칠 수 있어요.' : '지금 열려 있는 모임이에요.' }}</p>
      <p v-if="error" class="err" role="alert" style="margin-bottom: 12px">{{ error }}</p>

      <van-cell-group inset>
        <van-cell title="선물 목록 공개" :label="g.event.gifts_revealed ? '누가 뭘 가져왔는지 모두에게 보여요.' : '지금은 각자 자기 것만 보여요.'" center>
          <template #value><van-switch :model-value="g.event.gifts_revealed" :disabled="busy" aria-label="선물 목록 공개" @update:model-value="v => flag('gifts', v)" /></template>
        </van-cell>
        <van-cell title="누구나 점수 주기" :label="g.event.scores_open ? '모든 멤버가 점수를 주고 뺄 수 있어요.' : '지금은 방장만 점수를 줄 수 있어요.'" center>
          <template #value><van-switch :model-value="g.event.scores_open" :disabled="busy" aria-label="누구나 점수 주기" @update:model-value="v => flag('scores_open', v)" /></template>
        </van-cell>
      </van-cell-group>

      <div style="margin-top: 14px">
        <van-button v-if="!g.event.ended_at" block plain type="danger" :disabled="busy" @click="endEvent">모임 끝내기</van-button>
        <van-button v-else block plain :disabled="busy" @click="reopen">끝낸 모임 다시 열기</van-button>
      </div>

      <section class="section">
        <h2 class="section-title">다음 모임 열기</h2>
        <van-cell-group inset>
          <van-field v-model="nextName" label="모임 이름" placeholder="예: 신년회" maxlength="20" />
        </van-cell-group>
        <p class="sub" style="margin: 8px 4px 0">다음에 모일 때 여기서 새로 열면 돼요. 친구들은 다시 가입할 필요가 없어요.</p>
        <van-button type="primary" size="large" :loading="busy" :disabled="!nextName.trim()" style="margin-top: 14px" @click="openNext">새 모임 열기</van-button>
      </section>

      <section class="section">
        <h2 class="section-title">멤버 미리 넣기 <span style="font-weight: 400">지금 {{ g.members.length }}명</span></h2>
        <van-cell-group inset>
          <van-field v-model="seedNames" label="이름" type="textarea" rows="3" autosize placeholder="한 줄에 한 명씩" />
        </van-cell-group>
        <p class="sub" style="margin: 8px 4px 0">혼자 테스트하거나 친구 자리를 미리 만들 때 써요. 친구가 같은 이름과 비밀번호 {{ SEED_PIN }}으로 입장하면 그 자리를 이어받아요. 이미 있는 이름은 건너뛰어요.</p>
        <van-button block plain type="primary" :disabled="busy || !seedNames.trim()" style="margin-top: 12px" @click="seed">이 이름들로 멤버 넣기</van-button>
      </section>

      <section v-if="g.past.length" class="section">
        <h2 class="section-title">지난 모임</h2>
        <van-cell-group inset>
          <van-cell v-for="p in g.past" :key="p.id" :title="p.name" :value="p.created_at.slice(0, 10)" :label="p.scores.length ? `1위 ${g.name(p.scores[0].member_id)} ${p.scores[0].total}점` : '점수 기록 없음'" />
        </van-cell-group>
      </section>
    </template>
  </main>
</template>
