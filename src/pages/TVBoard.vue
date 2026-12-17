<script setup>
import { ref, reactive, computed, watch, onMounted, onUnmounted } from 'vue'
import { rpc } from '../api.js'
import { createGroupStore, usePoll } from '../store.js'
import { sfx, unlock } from '../lib/sfx.js'
import { party } from '../lib/fx.js'
import { josa } from '../lib/josa.js'
import DrawResult from './DrawResult.vue'

const props = defineProps({ id: String })
const g = createGroupStore(props.id)
const sub = reactive({ quiz: null, photo: null, song: null, buzzer: null, poll: null, mafia: null, liar: null })
const mafiaOn = computed(() => !!g.mafia && g.mafia.status !== 'ended')

// 한 번 돌 때마다 전체 상태와, 지금 켜져 있는 것들의 상세를 읽는다
usePoll(async () => {
  await g.refresh()
  const G = { p_group: props.id }
  const want = {
    quiz: g.quizOn && 'qz_state', photo: g.photoOn && 'pq_state', song: g.songOn && 'sq_state',
    buzzer: (g.buzzerOpen || sub.buzzer?.round?.status === 'open') && 'buzzer_state',
    poll: (g.pollOpen || sub.poll?.polls?.[0]?.status === 'open') && 'poll_state',
    mafia: (mafiaOn.value || (sub.mafia && sub.mafia.game?.status !== 'ended')) && 'mafia_state',
    liar: (g.liarOn || (sub.liar && sub.liar.game?.status !== 'ended')) && 'liar_state',
  }
  await Promise.all(Object.entries(want).map(async ([k, fn]) => {
    if (!fn) { if (['quiz', 'photo', 'song'].includes(k)) sub[k] = null; return }
    try { sub[k] = await rpc(fn, G) } catch {}
  }))
}, 1000)

// 방금 끝난 일(버저 정답, 투표 결과, 선물 공개, 뽑기 결과, 게임 결과)은 잠깐 화면을 차지한다
const flash = ref(null), now = ref(Date.now())
let clock = null, seen = false
const show = (kind, data, sec) => { flash.value = { kind, data, until: Date.now() + sec * 1000 } }
watch(() => g.loaded, v => { if (v) setTimeout(() => (seen = true), 1500) })

const quiz = computed(() => (sub.quiz?.quiz?.status === 'playing' ? sub.quiz : null))
const photo = computed(() => (sub.photo?.quiz?.status === 'playing' ? sub.photo : null))
const song = computed(() => (sub.song?.quiz?.status === 'playing' ? sub.song : null))
const buzzer = computed(() => (sub.buzzer?.round?.status === 'open' ? sub.buzzer : null))
const poll = computed(() => (sub.poll?.polls?.[0]?.status === 'open' ? sub.poll.polls[0] : null))
const mafia = computed(() => (sub.mafia?.game && sub.mafia.game.status !== 'ended' ? sub.mafia : null))
const liar = computed(() => (sub.liar?.game && sub.liar.game.status !== 'ended' ? sub.liar : null))
const live = computed(() => (flash.value && now.value < flash.value.until ? flash.value : null))
const active = computed(() => (quiz.value ? 'quiz' : photo.value ? 'photo' : song.value ? 'song' : buzzer.value ? 'buzzer' : poll.value ? 'poll' : mafia.value ? 'mafia' : liar.value ? 'liar' : 'board'))
// 새 게임이 시작되면 잠깐 띄우던 결과 화면은 바로 비킨다
watch(active, v => { if (v !== 'board') flash.value = null })
const scene = computed(() => (live.value ? live.value.kind : active.value))

// ── 순위
const ranking = computed(() => {
  const rows = g.members.map(m => ({ id: m.id, name: m.name, total: g.score(m.id) })).sort((a, b) => b.total - a.total)
  rows.forEach((r, i) => { r.rank = i > 0 && rows[i - 1].total === r.total ? rows[i - 1].rank : i + 1 })
  return rows
})
const hasScores = computed(() => g.scores.length > 0)
const teams = computed(() => [...g.teams].sort((a, b) => b.total - a.total))
const joinUrl = computed(() => `${location.host}${location.pathname}`.replace(/\/$/, ''))

// ── 버저
const turnOf = list => list.find(b => !b.wrong)
watch(() => sub.buzzer?.buzzes?.length, (n, old) => { if (seen && n > (old ?? 0)) sfx.buzz() })
watch(() => sub.buzzer?.round?.winner, (id, old) => {
  if (seen && id && id !== old) { sfx.tada(); party(); show('winner', { name: g.name(id), points: sub.buzzer.round.win_points }, 6) }
})
watch(() => sub.song?.buzzes?.length, (n, old) => { if (seen && n > (old ?? 0)) sfx.buzz() })
watch(() => sub.song?.quiz?.answer_shown, (v, old) => { if (seen && v && old === false) sfx.ding() })

// ── 투표 결과
const pollLabel = (p, c) => (p.kind === 'member' ? g.name(c) : c)
watch(() => sub.poll?.polls?.[0]?.status, (v, old) => {
  if (seen && v === 'closed' && old === 'open') { sfx.ding(); show('pollResult', sub.poll.polls[0], 20) }
})

// ── 동시 퀴즈
const quizPlayers = computed(() => g.members.filter(m => m.id !== quiz.value?.quiz.mc))
watch(() => sub.quiz?.quiz?.revealed, (v, old) => { if (seen && v && old === false) sfx.ding() })
watch(() => sub.quiz?.question?.id, (v, old) => { if (seen && v && old && v !== old) sfx.pop() })

// ── 사진 퀴즈: 사진은 화면에 나온 것만 읽을 수 있다
const photoSrc = ref('')
watch(() => photo.value?.item?.id, async id => {
  if (!id) { photoSrc.value = ''; return }
  try { photoSrc.value = (await rpc('pq_photo', { p_item: id })) || ''; if (seen) sfx.bang() } catch { photoSrc.value = '' }
})
watch(() => sub.photo?.quiz?.answer_shown, (v, old) => { if (seen && v && old === false) sfx.ding() })

// ── 선물, 뽑기
watch(() => g.gifts.filter(x => x.opened).map(x => x.id).join(), async (v, old) => {
  if (!seen || old === undefined) return
  const before = new Set(old.split(','))
  const x = g.gifts.find(x => x.opened && !before.has(String(x.id)))
  if (!x) return
  let src = ''
  if (x.has_photo) { try { src = (await rpc('gift_photo', { p_gift: x.id })) || '' } catch {} }
  sfx.open(); if (src) setTimeout(() => sfx.bang(), 350)
  show('gift', { ...x, src }, 14)
})
watch(() => g.draws[0]?.id, (v, old) => { if (seen && v && v !== old) { sfx.pop(); show('draw', g.draws[0], 14) } })
watch(() => g.event?.ended_at, (v, old) => { if (seen && v && !old) { sfx.tada(); party() } })

// ── 마피아, 라이어
const offset = computed(() => (sub.mafia?.now ? new Date(sub.mafia.now).getTime() - Date.now() : 0))
const remain = computed(() => {
  const gm = mafia.value?.game
  if (gm?.status !== 'day' || !gm.phase_ends_at) return null
  return Math.max(0, Math.ceil((new Date(gm.phase_ends_at).getTime() - (now.value + offset.value)) / 1000))
})
const mmss = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
function describe(ev) {
  if (!ev) return ''
  if (ev.type === 'night') {
    if (ev.killed) return `지난밤 ${josa(g.name(ev.killed), '이/가')} 탈락했어요.`
    return ev.saved ? '지난밤 의사가 살려서 아무도 탈락하지 않았어요.' : '지난밤 아무도 탈락하지 않았어요.'
  }
  if (ev.executed) return `${josa(g.name(ev.executed), '이/가')} 처형됐어요. ${ev.was_mafia ? '마피아였어요.' : '마피아가 아니었어요.'}`
  return '투표 결과 아무도 처형되지 않았어요.'
}
watch(() => sub.mafia?.game?.status, (st, old) => {
  if (!seen || !st || st === old) return
  if (st === 'night') sfx.night()
  else if (st === 'day') (sub.mafia.game.events.at(-1)?.killed ? sfx.thud : sfx.day)()
  else if (st === 'vote') sfx.vote()
  else if (st === 'ended' && sub.mafia.game.winner !== 'aborted') { sfx.tada(); party(); show('mafiaEnd', sub.mafia, 25) }
})
watch(() => sub.liar?.game?.status, (st, old) => { if (seen && st === 'ended' && old && old !== 'ended') { sfx.ding(); show('liarEnd', sub.liar.game, 25) } })
const night = computed(() => scene.value === 'mafia' && mafia.value.game.status === 'night')

// ── 켜기: 소리와 전체 화면은 한 번 눌러야 쓸 수 있다
const started = ref(false)
let wake = null
async function start() {
  started.value = true; unlock(); sfx.ready()
  try { await document.documentElement.requestFullscreen?.() } catch {}
  try { wake = await navigator.wakeLock?.request('screen') } catch {}
}
const onVis = async () => { if (!document.hidden && started.value) { try { wake = await navigator.wakeLock?.request('screen') } catch {} } }
onMounted(() => { clock = setInterval(() => (now.value = Date.now()), 500); document.addEventListener('visibilitychange', onVis) })
onUnmounted(() => { clearInterval(clock); document.removeEventListener('visibilitychange', onVis); try { wake?.release() } catch {} })
</script>

<template>
  <div class="tv" :class="{ night }">
    <p v-if="!g.loaded" class="tv-wait">{{ g.error || '불러오는 중이에요' }}</p>
    <template v-else>
      <header class="tv-head">
        <h1>{{ g.group.name }} <span>{{ g.event.name }}</span></h1>
        <p class="tv-join">{{ joinUrl }} <span>입장 코드</span> <strong class="num">{{ g.group.code }}</strong></p>
      </header>

      <div class="tv-body" :class="{ wide: scene === 'board' }">
        <main class="tv-main" aria-live="polite">
          <!-- 기본: 순위 -->
          <section v-if="scene === 'board'" class="scene">
            <h2 class="scene-title">{{ g.event.ended_at ? '최종 순위' : '지금 순위' }}</h2>
            <TransitionGroup v-if="hasScores" tag="ol" name="rank" class="rank-grid">
              <li v-for="r in ranking" :key="r.id" :class="{ first: r.rank === 1 }">
                <span class="rk num">{{ r.rank }}</span><span class="nm">{{ r.name }}</span><span class="pt num">{{ r.total }}</span>
              </li>
            </TransitionGroup>
            <div v-else class="idle">
              <p class="idle-big">{{ g.members.length }}명이 들어와 있어요</p>
              <p class="idle-names">{{ g.members.map(m => m.name).join('  ') }}</p>
              <p class="idle-sub">폰으로 {{ joinUrl }} 에 들어가서 코드 {{ g.group.code }} 를 넣으면 돼요.</p>
            </div>
          </section>

          <!-- 동시 퀴즈 -->
          <section v-else-if="scene === 'quiz'" class="scene">
            <h2 class="scene-title">동시 퀴즈 <span class="num">{{ quiz.quiz.current }}번</span> <span v-if="quiz.question">{{ quiz.question.points }}점</span></h2>
            <template v-if="quiz.question">
              <p :key="quiz.question.id" class="question pop-in">{{ quiz.question.text || '문제를 듣고 폰에 답을 적어 주세요' }}</p>
              <ul v-if="quiz.question.choices" class="choices">
                <li v-for="c in quiz.question.choices" :key="c" :class="{ right: quiz.quiz.revealed && quiz.question.answer === c }">{{ c }}</li>
              </ul>
              <template v-if="quiz.quiz.revealed">
                <p v-if="quiz.question.answer" class="answer pop-in">정답 {{ quiz.question.answer }}</p>
                <ul class="chips">
                  <li v-for="a in quiz.answers" :key="a.member_id" class="pop-in" :class="{ right: a.correct, wrong: a.correct === false }">
                    <strong>{{ g.name(a.member_id) }}</strong> {{ a.answer }}
                  </li>
                </ul>
              </template>
              <p v-else class="count"><strong class="num">{{ quiz.answers.length }}</strong> / {{ quizPlayers.length }}명 제출</p>
            </template>
            <p v-else class="idle-big">곧 첫 문제가 나와요</p>
          </section>

          <!-- 사진 퀴즈 -->
          <section v-else-if="scene === 'photo'" class="scene">
            <h2 class="scene-title">사진 퀴즈 <span class="num">{{ photo.quiz.current }}/{{ photo.quiz.total }}</span></h2>
            <div class="photo-stage">
              <img v-if="photoSrc && photo.item" :key="photo.item.id" :src="photoSrc" alt="퀴즈 사진" class="bang-in" />
              <p v-else class="idle-big">곧 첫 사진이 나와요</p>
            </div>
            <p v-if="photo.quiz.answer_shown && photo.item?.answer" class="answer pop-in">{{ photo.item.answer }}</p>
          </section>

          <!-- 노래 퀴즈, 버저 -->
          <section v-else-if="scene === 'song' || scene === 'buzzer'" class="scene">
            <h2 v-if="scene === 'song'" class="scene-title">노래 퀴즈 <span class="num">{{ song.quiz.current }}/{{ song.quiz.total }}</span></h2>
            <h2 v-else class="scene-title">퀴즈 버저</h2>
            <template v-for="list in [scene === 'song' ? song.buzzes : buzzer.buzzes]" :key="scene">
              <p v-if="scene === 'song' && song.quiz.answer_shown" class="answer pop-in">{{ song.item?.answer || '정답 공개!' }}</p>
              <p v-else-if="turnOf(list)" :key="turnOf(list).member_id" class="question pop-in">{{ josa(g.name(turnOf(list).member_id), '이/가') }} 답할 차례</p>
              <p v-else class="question">{{ scene === 'song' ? (song.quiz.plays ? '아는 사람은 버저!' : '노래가 곧 나와요') : '버저가 열렸어요' }}</p>
              <ol class="buzz-list">
                <li v-for="(b, i) in list" :key="b.member_id" class="pop-in" :class="{ out: b.wrong, turn: turnOf(list)?.member_id === b.member_id }">
                  <span class="rk num">{{ i + 1 }}</span><span class="nm">{{ g.name(b.member_id) }}</span>
                  <span class="pt num">{{ b.wrong ? '오답' : b.ms === 0 ? '가장 먼저' : `+${(b.ms / 1000).toFixed(2)}초` }}</span>
                </li>
              </ol>
            </template>
          </section>
          <section v-else-if="scene === 'winner'" class="scene mid">
            <p class="shout pop-in">정답! {{ live.data.name }}</p>
            <p class="count">+{{ live.data.points }}점</p>
          </section>

          <!-- 투표 -->
          <section v-else-if="scene === 'poll'" class="scene">
            <h2 class="scene-title">투표 중 {{ poll.anonymous ? '(익명)' : '' }}</h2>
            <p class="question">{{ poll.question }}</p>
            <p class="count"><strong class="num">{{ poll.voted }}</strong> / {{ g.members.length }}명 투표</p>
          </section>
          <section v-else-if="scene === 'pollResult'" class="scene">
            <h2 class="scene-title">투표 결과</h2>
            <p class="question">{{ live.data.question }}</p>
            <ul class="bars">
              <li v-for="(r, i) in live.data.results.slice(0, 6)" :key="r.choice" :class="{ first: i === 0 }">
                <div class="bar-top"><strong>{{ pollLabel(live.data, r.choice) }}</strong><span class="num">{{ r.count }}표</span></div>
                <div class="bar"><i :style="{ width: (r.count / Math.max(1, live.data.results[0].count)) * 100 + '%' }"></i></div>
                <p v-if="r.voters" class="voters">{{ r.voters.map(id => g.name(id)).join(', ') }}</p>
              </li>
            </ul>
          </section>

          <!-- 선물, 뽑기 -->
          <section v-else-if="scene === 'gift'" class="scene mid">
            <h2 class="scene-title">선물 공개</h2>
            <img v-if="live.data.src" :src="live.data.src" alt="선물 사진" class="gift-photo bang-in" />
            <p class="shout pop-in">{{ live.data.title }}</p>
            <p class="count">{{ g.name(live.data.member_id) }}의 선물</p>
          </section>
          <section v-else-if="scene === 'draw'" class="scene mid">
            <h2 class="scene-title">{{ g.name(live.data.member_id) }}의 뽑기: {{ live.data.title }}</h2>
            <div class="draw pop-in"><DrawResult :result="live.data.result" /></div>
          </section>

          <!-- 마피아 -->
          <section v-else-if="scene === 'mafia'" class="scene">
            <h2 class="scene-title">마피아</h2>
            <p class="question">
              <template v-if="mafia.game.status === 'night'">{{ mafia.game.round }}번째 밤. 각자 폰에서 한 명을 고르세요.</template>
              <template v-else-if="mafia.game.status === 'day'">{{ mafia.game.round }}번째 낮. 토론 <span class="num">{{ remain === null ? '' : mmss(remain) }}</span></template>
              <template v-else>투표 시간. 처형할 사람을 고르세요.</template>
            </p>
            <p v-if="mafia.game.events.length && mafia.game.status !== 'night'" class="count">{{ describe(mafia.game.events.at(-1)) }}</p>
            <ul class="players">
              <li v-for="p in mafia.players" :key="p.id" :class="{ dead: !p.alive }">
                <span class="nm">{{ p.name }}</span>
                <span class="st">{{ !p.alive ? '탈락' : mafia.game.status === 'day' ? '' : p.acted ? '선택함' : '고르는 중' }}</span>
              </li>
            </ul>
          </section>
          <section v-else-if="scene === 'mafiaEnd'" class="scene">
            <p class="shout pop-in">{{ live.data.game.winner === 'mafia' ? '마피아가 이겼어요' : '시민이 이겼어요' }}</p>
            <ul class="players">
              <li v-for="p in live.data.players" :key="p.id" :class="{ dead: !p.alive, mafia: p.role === 'mafia' }">
                <span class="nm">{{ p.name }}</span><span class="st">{{ { mafia: '마피아', doctor: '의사', police: '경찰', citizen: '시민' }[p.role] }}</span>
              </li>
            </ul>
          </section>

          <!-- 라이어 -->
          <section v-else-if="scene === 'liar'" class="scene mid">
            <h2 class="scene-title">라이어 게임</h2>
            <p class="question">주제: {{ liar.game.category }}</p>
            <p v-if="liar.game.status === 'vote'" class="count"><strong class="num">{{ liar.game.voted }}</strong> / {{ liar.game.player_ids.length }}명 투표</p>
            <p v-else class="count">{{ g.name(liar.game.first_id) }}부터 한 명씩 설명해요. 라이어는 {{ liar.game.liar_count }}명.</p>
          </section>
          <section v-else-if="scene === 'liarEnd'" class="scene mid">
            <h2 class="scene-title">라이어는</h2>
            <p class="shout pop-in">{{ live.data.liar_ids.map(id => g.name(id)).join(', ') }}</p>
            <p class="count">제시어는 {{ live.data.word }}</p>
            <p v-if="live.data.tally?.length" class="voters">{{ live.data.tally.map(t => `${g.name(t.target)} ${t.count}표`).join(', ') }}</p>
          </section>
        </main>

        <!-- 다른 화면이 떠 있을 때도 순위는 옆에 보인다 -->
        <aside v-if="scene !== 'board' && hasScores" class="tv-side">
          <h2>순위</h2>
          <ol>
            <li v-for="r in ranking.slice(0, 10)" :key="r.id" :class="{ first: r.rank === 1 }">
              <span class="rk num">{{ r.rank }}</span><span class="nm">{{ r.name }}</span><span class="pt num">{{ r.total }}</span>
            </li>
          </ol>
        </aside>
        <aside v-else-if="scene === 'board' && (teams.length || g.draws.length)" class="tv-side">
          <template v-if="teams.length">
            <h2>팀 점수</h2>
            <ol>
              <li v-for="(t, i) in teams" :key="t.id" :class="{ first: i === 0 && t.total > 0 }">
                <span class="nm">{{ t.name }}<small>{{ t.member_ids.map(id => g.name(id)).join(', ') }}</small></span><span class="pt num">{{ t.total }}</span>
              </li>
            </ol>
          </template>
          <template v-if="g.draws.length">
            <h2 :style="teams.length ? 'margin-top: 3vh' : ''">최근 뽑기</h2>
            <p class="side-draw">{{ g.draws[0].title }}</p>
            <DrawResult :result="g.draws[0].result" />
          </template>
        </aside>
      </div>

      <button v-if="!started" type="button" class="tv-start" @click="start">
        <strong>화면 켜기</strong><span>누르면 소리가 켜지고 전체 화면이 돼요</span>
      </button>
    </template>
  </div>
</template>

<style scoped>
/* 글자 크기는 화면 높이에 맞춘다. 노트북이든 TV든 멀리서 읽을 수 있게. */
.tv { position: fixed; inset: 0; z-index: 10; display: flex; flex-direction: column; padding: 3.2vh 3vw 3vh; background: var(--bg); color: var(--text); overflow: hidden; font-size: 2.6vh; transition: background-color 0.6s, color 0.6s; }
.tv.night { --bg: #121829; --surface: #1c2540; --text: #f1f3f7; --sub: #9aa5bd; --line: #2e3a5c; --brand-soft: #3b2438; }
.tv-wait { margin: auto; color: var(--sub); font-size: 3vh; }
.tv-head { display: flex; align-items: baseline; justify-content: space-between; gap: 2vw; flex: none; }
.tv-head h1 { font-size: 4.4vh; font-weight: 800; letter-spacing: -0.03em; color: var(--brand); }
.tv-head h1 span { color: var(--text); margin-left: 0.4em; }
.tv-join { font-size: 2.6vh; color: var(--sub); white-space: nowrap; }
.tv-join span { margin-left: 1em; }
.tv-join strong { font-size: 3.6vh; color: var(--text); letter-spacing: 0.06em; }
.tv-body { flex: 1; min-height: 0; display: grid; grid-template-columns: minmax(0, 1fr) 24vw; gap: 2.4vw; margin-top: 2.6vh; }
.tv-body:not(:has(.tv-side)) { grid-template-columns: minmax(0, 1fr); }
.tv-main, .tv-side { background: var(--surface); border-radius: 2.4vh; min-height: 0; overflow: hidden; transition: background-color 0.6s; }
.tv-main { padding: 3.6vh 3vw; display: flex; }
.scene { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.scene.mid { align-items: center; justify-content: center; text-align: center; }
.scene-title { font-size: 3vh; font-weight: 700; color: var(--sub); flex: none; }
.scene-title span { margin-left: 0.5em; color: var(--brand); }
.question { font-size: 6.4vh; font-weight: 800; line-height: 1.3; letter-spacing: -0.03em; margin-top: 2vh; }
.shout { font-size: 10vh; font-weight: 800; line-height: 1.2; letter-spacing: -0.04em; color: var(--brand); margin-top: 2vh; }
.answer { align-self: flex-start; margin-top: 2.4vh; padding: 1.4vh 2.4vw; border-radius: 2vh; background: var(--brand); color: #fff; font-size: 5.6vh; font-weight: 800; letter-spacing: -0.02em; }
.count { font-size: 4vh; color: var(--sub); margin-top: 2vh; }
.count strong { font-size: 7vh; color: var(--brand); }
.voters { font-size: 2.6vh; color: var(--sub); margin-top: 0.6vh; }

.rank-grid { list-style: none; margin: 2.4vh 0 0; padding: 0; flex: 1; min-height: 0; display: grid; grid-auto-flow: column; grid-template-rows: repeat(5, 1fr); grid-auto-columns: 1fr; gap: 1.4vh 2.4vw; }
.rank-grid li, .buzz-list li, .tv-side li { display: flex; align-items: center; gap: 1.2vw; }
.rank-grid li { padding: 0 1.6vw; border-radius: 1.8vh; background: var(--bg); font-size: 4.6vh; font-weight: 700; }
.rank-grid li.first { background: var(--brand); color: #fff; }
.rk { width: 1.6em; flex: none; color: var(--sub); font-weight: 800; }
li.first .rk { color: inherit; }
.nm { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pt { flex: none; font-weight: 800; }
.rank-move { transition: transform 0.5s ease; }
.idle { margin: auto 0; }
.idle-big { font-size: 7vh; font-weight: 800; letter-spacing: -0.03em; margin: auto 0; }
.idle-names { font-size: 4vh; font-weight: 600; margin-top: 2vh; word-spacing: 0.4em; line-height: 1.5; }
.idle-sub { font-size: 3vh; color: var(--sub); margin-top: 3vh; }

.choices { list-style: none; margin: 3vh 0 0; padding: 0; display: grid; grid-template-columns: 1fr 1fr; gap: 1.6vh 1.6vw; }
.choices li { padding: 2vh 1.6vw; border-radius: 1.8vh; border: 0.4vh solid var(--line); font-size: 4vh; font-weight: 700; }
.choices li.right { border-color: var(--brand); background: var(--brand-soft); color: var(--brand); }
.chips { list-style: none; margin: 2.4vh 0 0; padding: 0; display: flex; flex-wrap: wrap; gap: 1.2vh 1vw; }
.chips li { padding: 1vh 1.2vw; border-radius: 1.6vh; background: var(--bg); font-size: 3.2vh; }
.chips li strong { margin-right: 0.4em; }
.chips li.right { background: var(--brand); color: #fff; }
.chips li.wrong { color: var(--sub); }

.photo-stage { flex: 1; min-height: 0; display: flex; align-items: center; justify-content: center; margin-top: 2vh; }
.photo-stage img { max-width: 100%; max-height: 100%; border-radius: 2vh; object-fit: contain; }
.gift-photo { max-height: 46vh; max-width: 80%; border-radius: 2vh; margin-top: 2vh; }
.draw { font-size: 4.4vh; margin-top: 2vh; text-align: left; }
.draw :deep(p), .draw :deep(li) { font-size: inherit !important; }

.buzz-list { list-style: none; margin: 3vh 0 0; padding: 0; display: grid; grid-template-columns: 1fr 1fr; gap: 1.4vh 2vw; }
.buzz-list li { padding: 1.4vh 1.6vw; border-radius: 1.8vh; background: var(--bg); font-size: 4.2vh; font-weight: 700; }
.buzz-list li.turn { background: var(--brand); color: #fff; }
.buzz-list li.turn .rk { color: inherit; }
.buzz-list li.out .nm { text-decoration: line-through; color: var(--sub); }
.buzz-list .pt { font-size: 2.8vh; font-weight: 600; }

.bars { list-style: none; margin: 3vh 0 0; padding: 0; display: grid; gap: 2vh; }
.bar-top { display: flex; justify-content: space-between; font-size: 4vh; }
.bars .bar { height: 2vh; border-radius: 1vh; margin-top: 0.8vh; }
.bars .bar > i { border-radius: 1vh; background: var(--sub); }
.bars li.first .bar > i { background: var(--brand); }
.bars li.first strong { color: var(--brand); }

.players { list-style: none; margin: 3vh 0 0; padding: 0; display: grid; grid-template-columns: repeat(5, 1fr); gap: 1.6vh 1.2vw; }
.players li { padding: 1.6vh 1vw; border-radius: 1.8vh; background: var(--bg); text-align: center; }
.players .nm { display: block; font-size: 3.6vh; font-weight: 700; }
.players .st { display: block; font-size: 2.4vh; color: var(--sub); min-height: 1.5em; }
.players li.dead { opacity: 0.45; }
.players li.dead .nm { text-decoration: line-through; }
.players li.mafia { background: #e03131; color: #fff; opacity: 1; }
.players li.mafia .st { color: #fff; }

.tv-side { padding: 3vh 1.6vw; }
.tv-side h2 { font-size: 2.6vh; font-weight: 700; color: var(--sub); margin-bottom: 1.4vh; }
.tv-side ol { list-style: none; margin: 0; padding: 0; display: grid; gap: 0.6vh; }
.tv-side li { padding: 0.9vh 0.8vw; border-radius: 1.2vh; font-size: 3vh; font-weight: 600; }
.tv-side li.first { background: var(--brand-soft); color: var(--brand); }
.tv-side li.first .rk { color: var(--brand); }
.tv-side small { display: block; font-size: 2vh; font-weight: 400; color: var(--sub); overflow: hidden; text-overflow: ellipsis; }
.side-draw { font-size: 2.8vh; font-weight: 700; }

.tv-start { position: absolute; right: 3vw; bottom: 4vh; display: flex; flex-direction: column; align-items: flex-start; gap: 0.4vh; padding: 2vh 2vw; border: 0; border-radius: 2vh; background: var(--text); color: var(--bg); cursor: pointer; box-shadow: 0 1vh 3vh rgba(0, 0, 0, 0.25); }
.tv-start strong { font-size: 3.2vh; }
.tv-start span { font-size: 2.2vh; opacity: 0.8; }
.tv-start:focus-visible { outline: 0.5vh solid var(--brand); outline-offset: 0.4vh; }

/* 세로로 긴 화면(폰에서 열었을 때)은 한 줄로 쌓는다 */
@media (max-aspect-ratio: 1/1) {
  .tv { font-size: 1.8vh; overflow-y: auto; }
  .tv-head { flex-direction: column; gap: 0.6vh; }
  .tv-body, .tv-body.wide { grid-template-columns: 1fr; }
  .rank-grid { grid-auto-flow: row; grid-template-rows: none; grid-template-columns: 1fr; }
  .rank-grid li { padding: 1.4vh 4vw; font-size: 3vh; }
  .question { font-size: 4vh; } .shout { font-size: 6vh; }
  .buzz-list, .choices { grid-template-columns: 1fr; }
  .players { grid-template-columns: repeat(3, 1fr); }
}
@media (prefers-reduced-motion: reduce) { .tv, .tv-main, .tv-side, .rank-move { transition: none; } }
</style>
