<script setup>
import { inject, reactive, ref, computed, watch, onUnmounted } from 'vue'
import { showConfirmDialog } from 'vant'
import { rpc } from '../api.js'
import { usePoll } from '../store.js'
import { josa } from '../lib/josa.js'
import { sfx, buzzPhone } from '../lib/sfx.js'
import { party } from '../lib/fx.js'

const g = inject('group')
const s = ref(null)                 // 서버가 내려준 내 시점의 게임 상태
const error = ref(''), busy = ref(false), pick = ref(undefined), cardOpen = ref(false), editing = ref(false)
let offset = 0                       // 서버 시계와 내 폰 시계의 차이
const nowTick = ref(Date.now())
const clock = setInterval(() => (nowTick.value = Date.now()), 500)
onUnmounted(() => { clearInterval(clock); document.body.classList.remove('night') })

const load = usePoll(async () => {
  const r = await rpc('mafia_state', { p_group: g.id })
  offset = new Date(r.now).getTime() - Date.now()
  s.value = r
}, 1500)

const ROLES = {
  mafia: { name: '마피아', desc: '밤에 고른 사람을 탈락시킨다. 낮에는 시민인 척한다.' },
  doctor: { name: '의사', desc: '밤에 고른 사람을 지킨다. 자기 자신도 고를 수 있다.' },
  police: { name: '경찰', desc: '밤에 고른 사람이 마피아인지 알게 된다.' },
  citizen: { name: '시민', desc: '밤에 고르는 건 효과가 없다. 의심 가는 사람을 찍어 두자. 낮에 투표로 마피아를 찾는다.' },
}
const game = computed(() => s.value?.game)
const me = computed(() => s.value?.me)
const players = computed(() => s.value?.players ?? [])
const alive = computed(() => players.value.filter(p => p.alive))
const active = computed(() => game.value && game.value.status !== 'ended')
const nameOf = id => players.value.find(p => p.id === id)?.name ?? '?'
const actedCount = computed(() => alive.value.filter(p => p.acted).length)
const canAct = computed(() => me.value?.in_game && me.value.alive && ['night', 'vote'].includes(game.value?.status))
const showPicker = computed(() => canAct.value && (!me.value.action || editing.value))
const targets = computed(() => {
  if (game.value.status === 'vote') return alive.value
  return alive.value.filter(p => (me.value.role === 'doctor' || p.id !== me.value.id) && !(me.value.role === 'mafia' && p.role === 'mafia'))
})
const remain = computed(() => {
  if (game.value?.status !== 'day' || !game.value.phase_ends_at) return 0
  return Math.max(0, Math.ceil((new Date(game.value.phase_ends_at).getTime() - (nowTick.value + offset)) / 1000))
})
const mmss = n => `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`
const events = computed(() => [...(game.value?.events ?? [])].reverse())
// 마피아끼리는 밤에 누가 누구를 골랐는지 실시간으로 본다(동률이면 무작위로 정해진다)
const isMafiaNight = computed(() => me.value?.role === 'mafia' && me.value.alive && game.value?.status === 'night')
const mafiaVotes = computed(() => {
  const by = {}
  for (const x of s.value?.mafia_picks ?? []) if (x.target) (by[x.target] ||= []).push(x.actor === me.value.id ? '나' : nameOf(x.actor))
  return by
})
const mafiaAlive = computed(() => players.value.filter(p => p.role === 'mafia' && p.alive).length)
const mafiaTally = computed(() => Object.entries(mafiaVotes.value).map(([id, who]) => ({ name: nameOf(id), who })).sort((a, b) => b.who.length - a.who.length))

// 역할이 드러나는 정보는 전부 카드 앞면(누르고 있을 때만 보임)에 넣는다
const secrets = computed(() => {
  const out = []
  if (me.value?.role === 'mafia') {
    const mates = players.value.filter(p => p.role === 'mafia' && p.id !== me.value.id).map(p => p.name)
    if (mates.length) out.push(`같은 편: ${mates.join(', ')}`)
    for (const x of s.value?.mafia_picks ?? []) if (x.actor !== me.value.id && x.target) out.push(`${josa(nameOf(x.actor), '이/가')} 고른 사람: ${nameOf(x.target)}`)
  }
  if (me.value?.role === 'police') for (const x of me.value.investigations) out.push(`${x.round}번째 밤 ${nameOf(x.target)}: ${x.is_mafia ? '마피아가 맞다' : '마피아가 아니다'}`)
  return out
})

function describe(ev) {
  if (ev.type === 'night') {
    if (ev.killed) return `${ev.round}번째 밤: ${josa(nameOf(ev.killed), '이/가')} 탈락했다.`
    return ev.saved ? `${ev.round}번째 밤: 의사가 살려서 아무도 탈락하지 않았다.` : `${ev.round}번째 밤: 아무도 탈락하지 않았다.`
  }
  const tally = ev.tally.map(t => `${nameOf(t.target)} ${t.count}표`).concat(ev.abstain ? [`기권 ${ev.abstain}표`] : []).join(', ')
  if (ev.executed) return `${ev.round}번째 투표: ${josa(nameOf(ev.executed), '이/가')} 처형됐다. ${ev.was_mafia ? '마피아였다.' : '마피아가 아니었다.'} (${tally})`
  return `${ev.round}번째 투표: 아무도 처형되지 않았다. (${tally || '전원 기권'})`
}

// 단계가 바뀌는 순간의 소리와 화면
let live = false
watch(() => `${game.value?.id}:${game.value?.status}:${game.value?.round}`, (v, old) => {
  const st = game.value?.status
  document.body.classList.toggle('night', st === 'night')
  if (!live) { live = !!s.value; return }       // 화면을 처음 열었을 때는 조용히
  if (v === old) return
  if (st === 'night') { sfx.night(); buzzPhone(60) }
  else if (st === 'day') { events.value[0]?.killed ? sfx.thud() : sfx.day(); buzzPhone(60) }
  else if (st === 'vote') { sfx.vote(); buzzPhone([40, 60, 40]) }
  else if (st === 'ended' && game.value.winner !== 'aborted') {
    const won = me.value?.in_game && (me.value.role === 'mafia') === (game.value.winner === 'mafia')
    if (won) { sfx.tada(); party() } else sfx.lose()
  }
}, { immediate: true })
// 토론이 10초 남으면 초침 소리
watch(remain, v => { if (v > 0 && v <= 10 && game.value?.status === 'day') sfx.tick() })

// 단계가 바뀌면 고르던 것을 비운다
watch(() => `${game.value?.id}:${game.value?.status}:${game.value?.round}`, () => { pick.value = undefined; editing.value = false; error.value = '' })
// 토론 시간이 끝나면 누구 폰에서든 투표를 연다
watch(remain, v => { if (v === 0 && game.value?.status === 'day' && game.value.phase_ends_at) call('mafia_start_vote', { p_game: game.value.id }, true) })

async function call(fn, args, quiet) {
  if (!quiet) { error.value = ''; busy.value = true }
  try { const r = await rpc(fn, args); await load(); return r }
  catch (e) { if (!quiet) error.value = e.message }
  finally { if (!quiet) busy.value = false }
}
async function act() {
  sfx.pop()
  await call('mafia_act', { p_game: game.value.id, p_target: pick.value ?? null })
  editing.value = false
}

// 새 게임 설정(방장)
const setup = reactive({ out: new Set(), mafia: 0, doctor: true, police: true, minutes: 3 })  // mafia 0 = 자동
const joined = computed(() => g.members.filter(m => !setup.out.has(m.id)))
const autoMafia = computed(() => (joined.value.length >= 11 ? 3 : joined.value.length >= 7 ? 2 : 1))
const mafiaCount = computed(() => setup.mafia || autoMafia.value)
async function start() {
  await call('mafia_start', { p_group: g.id, p_members: joined.value.map(m => m.id), p_mafia: mafiaCount.value,
    p_doctor: setup.doctor, p_police: setup.police, p_discuss: Math.round(setup.minutes * 60) })
}
const hold = on => { if (on && !cardOpen.value) sfx.flip(); cardOpen.value = on }
async function abort() {
  try { await showConfirmDialog({ title: '게임 중단', message: '진행 중인 판을 끝낼까요?', confirmButtonText: '중단', cancelButtonText: '계속하기' }) } catch { return }
  call('mafia_abort', { p_game: game.value.id })
}
</script>

<template>
  <main class="page">
    <van-loading v-if="!s" class="center" style="margin-top: 40px" />

    <template v-else>
      <template v-if="game">
        <h1 class="page-title">
          <template v-if="game.status === 'night'">{{ game.round }}번째 밤</template>
          <template v-else-if="game.status === 'day'">{{ game.round }}번째 낮</template>
          <template v-else-if="game.status === 'vote'">투표 시간</template>
          <template v-else-if="game.winner === 'mafia'">마피아가 이겼어요</template>
          <template v-else-if="game.winner === 'citizen'">시민이 이겼어요</template>
          <template v-else>게임이 중단됐어요</template>
        </h1>
        <p class="lead">
          <template v-if="game.status === 'night'">모두 자기 폰에서 한 명을 고르세요.</template>
          <template v-else-if="game.status === 'day'">누가 마피아인지 이야기하세요.</template>
          <template v-else-if="game.status === 'vote'">처형할 사람을 고르세요.</template>
          <template v-else>아래에서 모두의 역할을 확인하세요.</template>
        </p>

        <van-notice-bar v-if="events.length" wrapable :scrollable="false" left-icon="volume-o" :key="events.length" class="pop-in" style="border-radius: 12px; margin-bottom: 12px" aria-live="polite">{{ describe(events[0]) }}</van-notice-bar>

        <div v-if="me.in_game && active" class="role-card" :class="{ open: cardOpen }" role="button" tabindex="0"
          aria-label="내 역할 카드. 누르고 있는 동안만 보여요."
          @pointerdown.prevent="hold(true)" @pointerup="hold(false)" @pointerleave="hold(false)" @pointercancel="hold(false)"
          @keydown.space.prevent="hold(true)" @keyup.space="hold(false)" @contextmenu.prevent>
          <div class="face back"><van-icon name="eye-o" size="28" /><span style="margin-top: 6px">꾹 누르고 있으면 내 역할이 보여요</span></div>
          <div class="face front">
            <div class="role-name" :class="me.role">{{ ROLES[me.role].name }}</div>
            <p style="font-size: 14px; margin-top: 6px">{{ ROLES[me.role].desc }}</p>
            <p v-for="x in secrets" :key="x" style="font-size: 14px; font-weight: 800; margin-top: 4px">{{ x }}</p>
          </div>
        </div>
        <div v-if="me.in_game && active && !me.alive" class="box" style="margin-top: 12px"><p>탈락했어요. 지금부터는 말없이 구경만 해요.</p></div>
        <div v-if="!me.in_game && active" class="box"><p>이번 판에는 참가하지 않았어요. 구경만 할 수 있어요.</p></div>

        <div v-if="game.status === 'day'" class="box center" style="margin-top: 12px">
          <p class="sub">남은 토론 시간</p>
          <p class="big-num" :class="{ bump: remain > 0 && remain <= 10 }" :key="remain <= 10 ? remain : 'calm'">{{ mmss(remain) }}</p>
          <van-button v-if="s.is_host" type="primary" size="large" :loading="busy" style="margin-top: 12px" @click="call('mafia_start_vote', { p_game: game.id })">토론 끝내고 투표 시작</van-button>
          <p v-else class="sub" style="margin-top: 8px">시간이 끝나면 자동으로 투표가 열려요.</p>
        </div>

        <div v-if="showPicker" class="box stack" style="margin-top: 12px">
          <h2>{{ game.status === 'vote' ? '처형할 사람' : '한 명 고르기' }}</h2>
          <p v-if="game.status === 'night'" class="sub">고른 사람에게 무슨 일이 생기는지는 역할 카드에 적혀 있어요.</p>
          <div class="opts two">
            <button v-for="p in targets" :key="p.id" type="button" class="opt" :aria-pressed="pick === p.id" @click="pick = p.id">
              {{ p.name }}
              <van-tag v-if="isMafiaNight && mafiaVotes[p.id]" type="danger" round style="margin-left: 4px">{{ mafiaVotes[p.id].join(', ') }}</van-tag>
            </button>
            <button v-if="game.status === 'vote'" type="button" class="opt" :aria-pressed="pick === null" @click="pick = null">기권</button>
          </div>
          <p v-if="isMafiaNight && mafiaAlive > 1" class="sub mafia-votes">마피아 {{ mafiaAlive }}명 중 {{ (s.mafia_picks || []).length }}명이 골랐어요. 표가 갈리면 많은 쪽, 같으면 무작위로 정해져요.</p>
          <p v-if="error" class="err" role="alert">{{ error }}</p>
          <van-button type="primary" size="large" :loading="busy" :disabled="pick === undefined" @click="act">이 선택으로 확정</van-button>
        </div>
        <div v-else-if="canAct" class="box stack" style="margin-top: 12px">
          <h2>선택 완료</h2>
          <p>{{ me.action.target ? `${josa(nameOf(me.action.target), '을/를')} 골랐어요.` : '기권했어요.' }}</p>
          <p v-if="game.status === 'night'" class="sub">결과가 있는 역할이면 역할 카드에 나와요.</p>
          <div v-if="isMafiaNight && mafiaTally.length" class="mafia-votes">
            <p class="sub" style="margin-bottom: 4px">마피아 투표 현황</p>
            <p v-for="t in mafiaTally" :key="t.name" style="font-size: 14.5px"><strong>{{ t.name }}</strong> <van-tag type="danger" round>{{ t.who.join(', ') }}</van-tag></p>
          </div>
          <p class="sub">다른 사람을 기다리는 중 ({{ actedCount }}/{{ alive.length }})</p>
          <van-button size="small" plain @click="editing = true; pick = me.action.target">다시 고르기</van-button>
        </div>
        <p v-else-if="active && game.status !== 'day'" class="sub" style="margin: 12px 4px 0">선택을 기다리는 중 ({{ actedCount }}/{{ alive.length }})</p>

        <section class="section">
          <h2 class="section-title">참가자 <span style="font-weight: 400">{{ alive.length }}명 생존</span></h2>
          <div class="box">
            <div class="people">
              <div v-for="p in players" :key="p.id" class="person" :class="{ me: p.id === me.id, dead: !p.alive }">
                <div class="avatar" aria-hidden="true">{{ p.name.slice(0, 1) }}</div>
                <div class="nm">{{ p.name }}</div>
                <div class="mark">
                  <template v-if="game.status === 'ended'">{{ ROLES[p.role]?.name }}</template>
                  <template v-else-if="!p.alive">탈락</template>
                  <template v-else-if="['night', 'vote'].includes(game.status)">{{ p.acted ? '선택함' : '고르는 중' }}</template>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section v-if="events.length > 1" class="section">
          <h2 class="section-title">지난 기록</h2>
          <div class="box"><ul class="plain"><li v-for="(ev, i) in events.slice(1)" :key="i" style="font-size: 14.5px">{{ describe(ev) }}</li></ul></div>
        </section>

        <section v-if="s.is_host && active" class="section stack">
          <h2 class="section-title">방장 도구</h2>
          <van-button v-if="['night', 'vote'].includes(game.status)" block plain :disabled="busy" @click="call('mafia_force', { p_game: game.id })">멈췄을 때: 지금까지 고른 것만으로 넘기기</van-button>
          <van-button block plain type="danger" :disabled="busy" @click="abort">게임 중단</van-button>
        </section>
      </template>

      <template v-if="!active">
        <section v-if="s.is_host" :class="{ section: game }">
          <h1 v-if="!game" class="page-title">새 게임</h1>
          <h2 v-else class="section-title">한 판 더</h2>
          <p v-if="!game" class="lead">사회자 없이 각자 폰으로 진행해요.</p>
          <div class="box">
            <p class="sub" style="margin-bottom: 8px">참가자 {{ joined.length }}명 (눌러서 빼기)</p>
            <div class="opts two">
              <button v-for="m in g.members" :key="m.id" type="button" class="opt" :aria-pressed="!setup.out.has(m.id)"
                @click="setup.out.has(m.id) ? setup.out.delete(m.id) : setup.out.add(m.id)">{{ m.name }}</button>
            </div>
          </div>
          <van-cell-group inset style="margin-top: 12px">
            <van-cell title="마피아 수" :label="setup.mafia ? '' : `0으로 두면 자동 (${autoMafia}명)`" center><template #value><van-stepper v-model="setup.mafia" min="0" max="3" integer /></template></van-cell>
            <van-cell title="토론 시간 (분)" center><template #value><van-stepper v-model="setup.minutes" min="1" max="10" integer /></template></van-cell>
            <van-cell title="의사 넣기" center><template #value><van-switch v-model="setup.doctor" aria-label="의사 넣기" /></template></van-cell>
            <van-cell title="경찰 넣기" center><template #value><van-switch v-model="setup.police" aria-label="경찰 넣기" /></template></van-cell>
          </van-cell-group>
          <p v-if="error" class="err" role="alert" style="margin: 10px 4px 0">{{ error }}</p>
          <van-button type="primary" size="large" :loading="busy" :disabled="joined.length < 4" style="margin-top: 14px" @click="start">역할 나누고 시작</van-button>
          <p v-if="joined.length < 4" class="sub" style="margin: 8px 4px 0">4명 이상이어야 시작할 수 있어요.</p>
        </section>
        <van-empty v-else-if="!game" description="방장이 게임을 시작하면 여기에 내 역할이 나와요." />
        <p v-else class="sub center" style="margin-top: 16px">방장이 다음 판을 시작하길 기다리는 중이에요.</p>
      </template>
    </template>
  </main>
</template>
