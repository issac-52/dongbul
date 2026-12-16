<script setup>
import { inject, ref, computed, watch } from 'vue'
import { sfx, buzzPhone } from '../lib/sfx.js'
import { party, burst } from '../lib/fx.js'
import { josa } from '../lib/josa.js'
import { showToast } from 'vant'
import { rpc } from '../api.js'
import { usePoll } from '../store.js'

const g = inject('group')
const s = ref(null), busy = ref(false), points = ref(1), pressed = ref(false)
const load = usePoll(async () => {
  s.value = await rpc('buzzer_state', { p_group: g.id })
  if (!s.value.me_buzzed) pressed.value = false
}, 700)

const open = computed(() => s.value?.round?.status === 'open')
const buzzes = computed(() => s.value?.buzzes ?? [])
const myOrder = computed(() => buzzes.value.findIndex(b => b.member_id === g.me.id) + 1)
// 답할 차례: 오답 처리되지 않은 사람 중 가장 먼저 누른 사람
const turn = computed(() => buzzes.value.find(b => !b.wrong))
const sec = ms => (ms === 0 ? '가장 먼저' : `+${(ms / 1000).toFixed(2)}초`)

async function run(fn, quiet) {
  busy.value = true
  try { await fn(); await load() } catch (e) { if (!quiet) showToast(e.message) } finally { busy.value = false }
}
function buzz() {
  if (!open.value || pressed.value || s.value.me_buzzed) return
  pressed.value = true            // 서버 응답을 기다리지 않고 바로 눌린 모양으로 바꾸고 소리를 낸다
  sfx.buzz(); buzzPhone(120)
  rpc('buzz', { p_group: g.id }).then(load).catch(e => { pressed.value = false; showToast(e.message) })
}
const openRound = () => run(() => rpc('buzzer_open', { p_group: g.id }))
const closeRound = () => run(() => rpc('buzzer_close', { p_group: g.id }))
const wrong = id => run(() => rpc('buzzer_wrong', { p_group: g.id, p_member: id }))
const correct = id => run(async () => {
  await rpc('buzzer_correct', { p_group: g.id, p_member: id, p_points: points.value })
  await g.refresh()
})

// 서버 상태가 바뀌는 순간마다 소리와 움직임을 붙인다
const winner = computed(() => s.value?.round?.winner)
const shaking = ref(null), btn = ref(null)
let live = false                 // 화면을 처음 열었을 때 이미 있던 기록에는 소리를 내지 않는다
watch(s, v => { if (v) setTimeout(() => (live = true), 0) })
watch(() => `${s.value?.round?.id}:${s.value?.round?.status}`, (v, old) => {
  if (old && !old.startsWith('undefined') && v.endsWith(':open') && v !== old) { sfx.ready(); buzzPhone(60) }
})
watch(() => turn.value?.member_id, (id, old) => {
  // 내가 누른 게 아닌데 누군가 답할 차례가 되면 방장 폰에서도 버저가 울린다
  if (live && id && id !== old && id !== g.me.id && s.value?.is_host && open.value) sfx.buzz()
})
watch(() => buzzes.value.filter(b => b.wrong).map(b => b.member_id).join(), (v, old) => {
  if (!live || v === old || !v) return
  sfx.wrong(); shaking.value = v.split(',').pop()
  setTimeout(() => (shaking.value = null), 450)
})
watch(winner, (id, old) => {
  if (!live || !id || id === old) return
  if (id === g.me.id) { sfx.tada(); party(); buzzPhone([80, 60, 80]) } else { sfx.ding(); burst(btn.value, 30) }
})
</script>

<template>
  <main class="page">
    <van-loading v-if="!s" class="center" style="margin-top: 40px" />
    <template v-else>
      <h1 class="page-title">{{ open ? '버저가 열렸어요' : '버저 대기 중' }}</h1>
      <p class="lead">{{ open ? '답을 알면 바로 누르세요. 먼저 누른 순서대로 기회가 가요.' : s.is_host ? '문제를 읽고 버저를 여세요.' : '방장이 버저를 열면 누를 수 있어요.' }}</p>

      <div v-if="winner" :key="s.round.id" class="banner pop-in" role="status" style="margin-bottom: 14px">정답! {{ g.name(winner) }} +{{ s.round.win_points }}점</div>
      <div v-else-if="turn && open" :key="turn.member_id" class="banner pop-in" role="status" style="margin-bottom: 14px">{{ josa(g.name(turn.member_id), '이/가') }} 답할 차례</div>

      <button ref="btn" type="button" class="buzzer" :class="{ live: open && !pressed && !s.me_buzzed, done: pressed || s.me_buzzed }"
        :disabled="!open || pressed || s.me_buzzed" :aria-label="open ? '버저 누르기' : '버저가 닫혀 있음'" @pointerdown.prevent="buzz" @keydown.enter.prevent="buzz" @keydown.space.prevent="buzz">
        <template v-if="myOrder">{{ myOrder }}번째</template>
        <template v-else-if="pressed">눌렀어요</template>
        <template v-else-if="open">누르기</template>
        <template v-else>닫힘</template>
      </button>

      <section v-if="buzzes.length" class="section">
        <h2 class="section-title">누른 순서</h2>
        <div class="box">
          <ul class="plain" aria-live="polite">
            <li v-for="(b, i) in buzzes" :key="b.member_id" class="row pop-in" :class="{ shake: shaking === b.member_id }">
              <span class="order num" :class="{ turn: turn && b.member_id === turn.member_id }">{{ i + 1 }}</span>
              <div class="grow">
                <strong :style="b.wrong ? 'text-decoration: line-through; color: var(--sub)' : ''">{{ g.name(b.member_id) }}</strong>
                <div class="sub num" style="font-size: 13px">{{ b.wrong ? '오답' : sec(b.ms) }}</div>
              </div>
              <template v-if="s.is_host && turn && b.member_id === turn.member_id && s.round.status === 'open'">
                <van-button size="small" plain :disabled="busy" @click="wrong(b.member_id)">오답</van-button>
                <van-button size="small" type="primary" :disabled="busy" @click="correct(b.member_id)">정답 +{{ points }}</van-button>
              </template>
            </li>
          </ul>
        </div>
      </section>

      <section v-if="s.is_host" class="section">
        <h2 class="section-title">방장 도구</h2>
        <van-cell-group inset>
          <van-cell title="정답 점수" center><template #value><van-stepper v-model="points" min="1" max="20" integer /></template></van-cell>
        </van-cell-group>
        <div class="row" style="margin-top: 12px">
          <van-button v-if="open" class="grow" plain :disabled="busy" @click="closeRound">버저 닫기</van-button>
          <van-button class="grow" type="primary" :loading="busy" style="flex: 2" @click="openRound">{{ s.round ? '다음 문제 (버저 새로 열기)' : '버저 열기' }}</van-button>
        </div>
      </section>
    </template>
  </main>
</template>

<style scoped>
.buzzer {
  display: flex; align-items: center; justify-content: center; width: 220px; height: 220px; margin: 8px auto 0; border-radius: 50%;
  border: 0; font-size: 34px; font-weight: 800; letter-spacing: -0.5px; color: var(--sub); background: var(--line);
  touch-action: manipulation; user-select: none; -webkit-user-select: none;
}
.buzzer.live { background: var(--brand); color: #fff; box-shadow: 0 10px 0 #d9435a; cursor: pointer; animation: pulse-ring 1.1s ease-out infinite; }
.buzzer.live:active { transform: translateY(8px); box-shadow: 0 2px 0 #d9435a; animation: none; }
.buzzer.done { animation: bump 0.35s ease-out; }
.buzzer.done { background: var(--brand-soft); color: var(--brand); box-shadow: inset 0 0 0 3px var(--brand); }
.buzzer:focus-visible { outline: 4px solid var(--text); outline-offset: 4px; }
.order { width: 28px; height: 28px; border-radius: 50%; display: flex; align-items: center; justify-content: center; background: var(--bg); color: var(--sub); font-weight: 700; font-size: 14px; }
.order.turn { background: var(--brand); color: #fff; }
</style>
