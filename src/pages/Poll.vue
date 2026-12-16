<script setup>
import { inject, reactive, ref, computed, watch } from 'vue'
import { sfx } from '../lib/sfx.js'
import { showToast } from 'vant'
import { rpc } from '../api.js'
import { usePoll } from '../store.js'

const g = inject('group')
const s = ref(null), busy = ref(false), error = ref('')
const load = usePoll(async () => { s.value = await rpc('poll_state', { p_group: g.id }) }, 2000)
const form = reactive({ question: '', kind: 'member', options: '', anonymous: true })
const presets = ['좀비 사태 때 제일 먼저 죽을 사람', '오늘 제일 늦게까지 남을 사람', '무인도에 데려갈 한 명']

const current = computed(() => (s.value?.polls[0]?.status === 'open' ? s.value.polls[0] : null))
const closed = computed(() => (s.value?.polls ?? []).filter(p => p.status === 'closed'))
const choices = p => (p.kind === 'member' ? g.members.map(m => ({ value: m.id, text: m.name })) : p.options.map(o => ({ value: o, text: o })))
const label = (p, c) => (p.kind === 'member' ? g.name(c) : c)
const canClose = p => s.value.is_host || p.created_by === s.value.me
const maxCount = p => Math.max(1, ...p.results.map(r => r.count))

async function run(fn) {
  error.value = ''; busy.value = true
  try { await fn(); await load(); await g.refresh() } catch (e) { error.value = e.message } finally { busy.value = false }
}
const create = () => run(async () => {
  await rpc('poll_create', { p_group: g.id, p_question: form.question, p_kind: form.kind,
    p_options: form.kind === 'options' ? form.options.split('\n') : null, p_anonymous: form.anonymous })
  form.question = ''; form.options = ''
})
// 투표가 마감돼 결과가 뜨는 순간
watch(() => closed.value[0]?.id, (id, old) => { if (id && old !== id && s.value && seen) sfx.ding() })
let seen = false
watch(s, v => { if (v) setTimeout(() => (seen = true), 0) })
async function vote(p, value) {
  sfx.pop()
  try { await rpc('poll_vote', { p_poll: p.id, p_choice: value }); await load() } catch (e) { showToast(e.message) }
}
const close = p => run(() => rpc('poll_close', { p_poll: p.id }))
</script>

<template>
  <main class="page">
    <van-loading v-if="!s" class="center" style="margin-top: 40px" />
    <template v-else>
      <!-- 진행 중인 투표 -->
      <template v-if="current">
        <p class="sub">{{ g.name(current.created_by) }}의 질문{{ current.anonymous ? ', 익명 투표' : ', 누가 골랐는지 공개' }}</p>
        <h1 class="page-title" style="margin-bottom: 14px">{{ current.question }}</h1>
        <div class="opts two">
          <button v-for="c in choices(current)" :key="c.value" type="button" class="opt" :aria-pressed="current.my_choice === c.value" @click="vote(current, c.value)">{{ c.text }}</button>
        </div>
        <p class="sub" style="margin: 12px 4px">{{ current.voted }}/{{ g.members.length }}명 투표함. 마감 전까지 바꿀 수 있고, 결과는 마감하면 보여요.</p>
        <p v-if="error" class="err" role="alert">{{ error }}</p>
        <van-button v-if="canClose(current)" type="primary" size="large" :loading="busy" @click="close(current)">마감하고 결과 보기</van-button>
      </template>

      <!-- 새 투표 -->
      <template v-else>
        <h1 class="page-title">새 투표</h1>
        <p class="lead">질문을 올리면 모두의 폰에 떠요. 누구나 열 수 있어요.</p>
        <van-cell-group inset>
          <van-field v-model="form.question" label="질문" placeholder="예: 다음 모임 장소는?" maxlength="80" />
          <van-cell title="고르는 대상" center>
            <template #value>
              <van-radio-group v-model="form.kind" direction="horizontal" style="justify-content: flex-end">
                <van-radio name="member">멤버</van-radio><van-radio name="options">선택지</van-radio>
              </van-radio-group>
            </template>
          </van-cell>
          <van-field v-if="form.kind === 'options'" v-model="form.options" label="선택지" type="textarea" rows="3" autosize placeholder="한 줄에 하나씩&#10;부천&#10;인천&#10;홍대" />
          <van-cell title="익명 투표" label="끄면 누가 뭘 골랐는지 결과에 나와요" center><template #value><van-switch v-model="form.anonymous" aria-label="익명 투표" /></template></van-cell>
        </van-cell-group>
        <div v-if="form.kind === 'member'" class="row" style="flex-wrap: wrap; margin-top: 10px">
          <van-button v-for="q in presets" :key="q" size="small" plain round @click="form.question = q">{{ q }}</van-button>
        </div>
        <p v-if="error" class="err" role="alert" style="margin: 10px 4px 0">{{ error }}</p>
        <van-button type="primary" size="large" :loading="busy" :disabled="!form.question.trim()" style="margin-top: 14px" @click="create">투표 열기</van-button>
      </template>

      <!-- 끝난 투표 -->
      <section v-if="closed.length" class="section">
        <h2 class="section-title">투표 결과</h2>
        <div v-for="p in closed" :key="p.id" class="box pop-in">
          <strong style="font-size: 17px">{{ p.question }}</strong>
          <p v-if="!p.results.length" class="sub" style="margin-top: 6px">아무도 투표하지 않았어요.</p>
          <div v-for="r in p.results" :key="r.choice" style="margin-top: 10px">
            <div class="row"><span class="grow" style="font-weight: 700">{{ label(p, r.choice) }}</span><span class="num" style="font-weight: 700">{{ r.count }}표</span></div>
            <div class="bar"><i :style="{ width: (r.count / maxCount(p)) * 100 + '%' }"></i></div>
            <div v-if="r.voters" class="sub" style="font-size: 13px">{{ r.voters.map(id => g.name(id)).join(', ') }}</div>
          </div>
        </div>
      </section>
    </template>
  </main>
</template>
