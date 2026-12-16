<script setup>
import { inject, ref, reactive, computed } from 'vue'
import { showConfirmDialog, showToast } from 'vant'
import { rpc } from '../api.js'
import { copyText } from '../store.js'
import { josa } from '../lib/josa.js'

const g = inject('group')
const busy = ref(false), error = ref(''), nextName = ref('')
const seedNames = ref(Array.from({ length: 9 }, (_, i) => `친구${i + 1}`).join('\n'))
const SEED_PIN = '0000'
const seed = () => run(async () => {
  const n = await rpc('seed_members', { p_group: g.id, p_names: seedNames.value.split('\n'), p_pin: SEED_PIN })
  showToast(n ? `${n}명을 넣었어요` : '새로 넣을 이름이 없어요')
})

// 멤버 관리
const edit = reactive({ show: false, id: null, name: '', pin: '' })
const editing = computed(() => g.members.find(m => m.id === edit.id))
function openEdit(m) { Object.assign(edit, { show: true, id: m.id, name: m.name, pin: '' }); error.value = '' }
const editValid = computed(() => edit.name.trim() && (!edit.pin || /^\d{4}$/.test(edit.pin)) && (edit.name.trim() !== editing.value?.name || !!edit.pin))
const saveEdit = () => run(async () => {
  const name = edit.name.trim()
  await rpc('member_edit', { p_group: g.id, p_member: edit.id, p_name: name !== editing.value.name ? name : null, p_pin: edit.pin || null })
  edit.show = false; showToast('바꿨어요')
})
async function removeMember() {
  const m = editing.value
  try {
    await showConfirmDialog({ title: `${m.name} 내보내기`, message: `${josa(m.name, '은/는')} 멤버 목록에서 빠지고, 그 폰에서는 이 모임을 더 볼 수 없어요. 지금까지 받은 점수는 기록에 남아요. 아직 안 연 선물은 지워져요.`, confirmButtonText: '내보내기', cancelButtonText: '취소' })
  } catch { return }
  await run(async () => { await rpc('member_remove', { p_group: g.id, p_member: m.id }); edit.show = false; showToast(`${josa(m.name, '을/를')} 내보냈어요`) })
}
async function giveHost() {
  const m = editing.value
  try {
    await showConfirmDialog({ title: `${m.name}에게 방장 넘기기`, message: `넘기면 나는 일반 멤버가 되고, 이 화면을 더 쓸 수 없어요. 다시 방장이 되려면 ${josa(m.name, '이/가')} 넘겨 줘야 해요.`, confirmButtonText: '넘기기', cancelButtonText: '취소' })
  } catch { return }
  await run(async () => { await rpc('host_transfer', { p_group: g.id, p_member: m.id }); edit.show = false; showToast(`이제 ${josa(m.name, '이/가')} 방장이에요`) })
}

// TV 화면
const tvLink = computed(() => `${location.origin}${location.pathname}#/tv?code=${g.group.code}`)
const copyTv = async () => showToast((await copyText(tvLink.value)) ? 'TV 화면 주소를 복사했어요' : '복사하지 못했어요')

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
        <van-cell title="누구나 점수 주기" :label="g.event.scores_open ? '모든 멤버가 점수를 주고 뺄 수 있어요.' : '지금은 방장만 점수를 줄 수 있어요.'" center>
          <template #value><van-switch :model-value="g.event.scores_open" :disabled="busy" aria-label="누구나 점수 주기" @update:model-value="v => flag('scores_open', v)" /></template>
        </van-cell>
      </van-cell-group>

      <div style="margin-top: 14px">
        <van-button v-if="!g.event.ended_at" block plain type="danger" :disabled="busy" @click="endEvent">모임 끝내기</van-button>
        <van-button v-else block plain :disabled="busy" @click="reopen">끝낸 모임 다시 열기</van-button>
      </div>

      <section class="section">
        <h2 class="section-title">TV 화면</h2>
        <div class="box">
          <p>TV에 연결한 노트북에서 아래 주소를 열면 순위, 버저 순서, 퀴즈 문제, 사진, 투표 결과가 크게 나와요. 이름을 넣을 필요가 없고 멤버 수에도 안 잡혀요.</p>
          <p class="num" style="margin-top: 8px; font-weight: 700; word-break: break-all">{{ tvLink }}</p>
          <div class="row" style="margin-top: 12px">
            <van-button class="grow" plain type="primary" icon="link-o" @click="copyTv">주소 복사</van-button>
            <van-button class="grow" plain icon="tv-o" :to="`/tv?code=${g.group.code}`">이 기기에서 열기</van-button>
          </div>
        </div>
      </section>

      <section class="section">
        <h2 class="section-title">멤버 관리 <span style="font-weight: 400">{{ g.members.length }}명</span></h2>
        <van-cell-group inset>
          <van-cell v-for="m in g.members" :key="m.id" :title="m.name" :value="m.id === g.me.id ? '나 (방장)' : ''" is-link @click="openEdit(m)" />
        </van-cell-group>
        <p class="sub" style="margin: 8px 4px 0">이름을 누르면 이름과 비밀번호를 바꾸거나, 내보내거나, 방장을 넘길 수 있어요.</p>
      </section>

      <section class="section">
        <h2 class="section-title">다음 모임 열기</h2>
        <van-cell-group inset>
          <van-field v-model="nextName" label="모임 이름" placeholder="예: 신년회" maxlength="20" />
        </van-cell-group>
        <p class="sub" style="margin: 8px 4px 0">다음에 모일 때 여기서 새로 열면 돼요. 친구들은 다시 가입할 필요가 없어요.</p>
        <van-button type="primary" size="large" :loading="busy" :disabled="!nextName.trim()" style="margin-top: 14px" @click="openNext">새 모임 열기</van-button>
      </section>

      <section class="section">
        <h2 class="section-title">멤버 미리 넣기</h2>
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

    <van-popup v-model:show="edit.show" position="bottom" round safe-area-inset-bottom closeable>
      <div v-if="editing" style="padding: 22px 16px 20px">
        <h2 style="font-size: 18px; font-weight: 800; margin-bottom: 12px">{{ editing.name }}</h2>
        <van-cell-group inset style="border: 1px solid var(--line)">
          <van-field v-model="edit.name" label="이름" maxlength="10" />
          <van-field v-model="edit.pin" label="새 비밀번호" type="digit" maxlength="4" placeholder="숫자 4자리 (안 바꾸면 비워 두기)" />
        </van-cell-group>
        <p class="sub" style="margin: 8px 4px 0">비밀번호를 잊어버린 친구는 여기서 새로 정해 주면 돼요.</p>
        <p v-if="error" class="err" role="alert" style="margin: 8px 4px 0">{{ error }}</p>
        <van-button type="primary" size="large" :loading="busy" :disabled="!editValid" style="margin-top: 14px" @click="saveEdit">저장</van-button>
        <div v-if="editing.id !== g.me.id" class="row" style="margin-top: 10px">
          <van-button class="grow" plain :disabled="busy" @click="giveHost">방장 넘기기</van-button>
          <van-button class="grow" plain type="danger" :disabled="busy" @click="removeMember">내보내기</van-button>
        </div>
      </div>
    </van-popup>
  </main>
</template>
