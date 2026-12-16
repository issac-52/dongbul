<script setup>
import { inject, reactive, ref, computed, watch, onUnmounted, nextTick } from 'vue'
import { showConfirmDialog } from 'vant'
import { rpc } from '../api.js'
import { usePoll } from '../store.js'
import { sfx, buzzPhone } from '../lib/sfx.js'
import { josa } from '../lib/josa.js'
import { parseYouTube, parseTime, formatTime, createClipPlayer } from '../lib/youtube.js'

const g = inject('group')
const s = ref(null), busy = ref(false), error = ref('')
const load = usePoll(async () => { s.value = await rpc('sq_state', { p_group: g.id }) }, 1000)
const quiz = computed(() => s.value?.quiz)
const mc = ref(g.me.id)
const buzzes = computed(() => s.value?.buzzes ?? [])
const turn = computed(() => buzzes.value.find(b => !b.wrong))
const myOrder = computed(() => { const i = buzzes.value.findIndex(b => b.member_id === g.me.id); return i < 0 ? 0 : i + 1 })
const sec = ms => (ms === 0 ? '가장 먼저' : `+${(ms / 1000).toFixed(2)}초`)

async function run(fn) {
  error.value = ''; busy.value = true
  try { await fn(); await load(); await g.refresh() } catch (e) { error.value = e.message } finally { busy.value = false }
}
const create = () => run(() => rpc('sq_create', { p_group: g.id, p_mc: mc.value }))
const control = action => run(() => rpc('sq_control', { p_quiz: quiz.value.id, p_action: action }))
async function end() {
  try { await showConfirmDialog({ title: '노래 퀴즈 끝내기', message: '끝내면 넣어 둔 곡 목록이 지워져요.', confirmButtonText: '끝내기', cancelButtonText: '취소' }) } catch { return }
  player?.stop(); control('end')
}

// ── 곡 넣기
const form = reactive({ url: '', start: '', dur: 5, answer: '' })
const parsed = computed(() => parseYouTube(form.url))
watch(parsed, v => { if (v?.start != null && !form.start) form.start = formatTime(v.start) })
const startSec = computed(() => (form.start.trim() ? parseTime(form.start) : 0))
const formError = computed(() => {
  if (form.url.trim() && !parsed.value) return '유튜브 주소를 알아볼 수 없어요. 영상의 공유 주소를 붙여 넣어 주세요.'
  if (startSec.value === null) return '시작 시간은 1:05 또는 65처럼 적어 주세요.'
  return ''
})
const addOne = () => run(async () => {
  await rpc('sq_add', { p_quiz: quiz.value.id, p_video: parsed.value.id, p_start: startSec.value, p_dur: form.dur, p_answer: form.answer })
  Object.assign(form, { url: '', start: '', answer: '' })
})
const removeItem = x => run(() => rpc('sq_remove', { p_item: x.id }))

// ── 재생: 영상은 사회자 폰에서만 튼다
const playerBox = ref(null), playing = ref(false), playerError = ref(''), playerReady = ref(false), nowPlaying = ref(null)
let player = null, making = null
async function ensurePlayer() {
  if (player) return player
  await nextTick()
  making ??= createClipPlayer(playerBox.value, {
    onChange: v => { playing.value = v === 'playing'; if (!playing.value) nowPlaying.value = null },
    onError: m => { playerError.value = m; nowPlaying.value = null },
  }).then(p => { player = p; playerReady.value = true; return p }, e => { making = null; playerError.value = e.message; throw e })
  return making
}
async function playClip(x, dur = x.dur_sec, key = x.id) {
  playerError.value = ''
  try {
    const p = await ensurePlayer()
    if (playing.value && nowPlaying.value === key) { p.stop(); return }
    nowPlaying.value = key
    p.play(x.video_id, x.start_sec, dur)
  } catch {}
}
// 사회자 화면이 뜨면 플레이어를 미리 만들고, 곡이 바뀌면 그 곡을 불러 둔다
watch(() => s.value?.can_control && !!quiz.value, async v => { if (v) { try { await ensurePlayer() } catch {} } }, { immediate: true })
watch(() => `${playerReady.value}:${s.value?.item?.id ?? ''}`, () => {
  const x = s.value?.item
  if (playerReady.value && x?.video_id) player.cue(x.video_id, x.start_sec, x.dur_sec)
})
watch(() => quiz.value?.id, (v, old) => { if (old && !v) { player?.destroy(); player = null; making = null; playerReady.value = false } })
onUnmounted(() => player?.destroy())
function playCurrent(extra = 0) {
  const x = s.value.item
  if (!(playing.value && nowPlaying.value === x.id)) rpc('sq_control', { p_quiz: quiz.value.id, p_action: 'play' }).catch(() => {})
  playClip(x, x.dur_sec + extra)
}

// ── 버저
const pressed = ref(false)
watch(() => `${quiz.value?.current}:${buzzes.value.length === 0}`, () => { pressed.value = false })
async function buzz() {
  if (pressed.value || s.value.me_buzzed) return
  pressed.value = true; sfx.buzz(); buzzPhone(120)
  try { await rpc('sq_buzz', { p_group: g.id }); await load() } catch (e) { pressed.value = false; error.value = e.message }
}
const wrong = id => run(() => rpc('sq_wrong', { p_quiz: quiz.value.id, p_member: id }))
watch(() => buzzes.value.length, (n, old) => { if (old !== undefined && n > old && !pressed.value) sfx.buzz() })
watch(() => buzzes.value.filter(b => b.wrong).length, (n, old) => { if (old !== undefined && n > old) sfx.wrong() })
watch(() => quiz.value?.answer_shown, (v, old) => { if (v && old === false) sfx.ding() })
watch(() => quiz.value?.plays, (v, old) => { if (old !== undefined && v > old && !s.value.can_control) buzzPhone(40) })
</script>

<template>
  <main class="page">
    <van-loading v-if="!s" class="center" style="margin-top: 40px" />
    <template v-else>
      <!-- 아직 퀴즈가 없음 -->
      <template v-if="!quiz">
        <h1 class="page-title">노래 퀴즈</h1>
        <p class="lead">사회자가 유튜브 영상과 틀 구간을 넣어 두면, 진행할 때 사회자 폰에서 그 구간만 나오고 멈춰요. 사회자 폰을 스피커에 연결해 두세요.</p>
        <template v-if="s.is_host">
          <div class="box">
            <p class="sub" style="margin-bottom: 8px">사회자 (곡을 넣고 트는 사람)</p>
            <div class="opts two">
              <button v-for="m in g.members" :key="m.id" type="button" class="opt" :aria-pressed="mc === m.id" @click="mc = m.id">{{ m.name }}{{ m.id === g.me.id ? ' (나)' : '' }}</button>
            </div>
          </div>
          <p v-if="error" class="err" role="alert" style="margin: 10px 4px 0">{{ error }}</p>
          <van-button type="primary" size="large" :loading="busy" style="margin-top: 14px" @click="create">노래 퀴즈 만들기</van-button>
        </template>
        <van-empty v-else description="방장이 노래 퀴즈를 만들면 여기에 떠요." />
      </template>

      <template v-else>
        <!-- 사회자만 보는 플레이어. 준비와 진행에서 같은 것을 쓴다. -->
        <template v-if="s.can_control">
          <h1 class="page-title">{{ quiz.status === 'setup' ? '곡 넣는 중' : `${quiz.current}번 곡` }}</h1>
          <p class="lead">{{ quiz.status === 'setup' ? `사회자 ${g.name(quiz.mc)}. 지금 ${quiz.total}곡.` : `${quiz.total}곡 중 ${quiz.current}번째. 이 화면은 다른 사람에게 보여 주지 마세요.` }}</p>
          <div class="player" :class="{ on: playing }"><div ref="playerBox" class="player-in"></div></div>
          <p v-if="playerError" class="err" role="alert" style="margin: 8px 4px 0">{{ playerError }}</p>
          <p v-else class="sub" style="margin: 8px 4px 0">재생 버튼을 눌러도 소리가 안 나면 위 영상 화면을 한 번 직접 눌러 주세요. 정해 둔 구간이 끝나면 알아서 멈춰요.</p>
        </template>

        <!-- 준비 -->
        <template v-if="quiz.status === 'setup'">
          <template v-if="s.can_control">
            <van-cell-group inset style="margin-top: 14px">
              <van-field v-model="form.url" label="유튜브 주소" placeholder="공유 주소 붙여 넣기" clearable />
              <van-field v-model="form.start" label="시작 시간" placeholder="예: 1:05 (비우면 처음부터)" />
              <van-cell title="재생 길이" center><template #value><van-stepper v-model="form.dur" min="1" max="30" integer /><span class="sub" style="margin-left: 6px">초</span></template></van-cell>
              <van-field v-model="form.answer" label="정답 (선택)" placeholder="가수 - 제목" maxlength="40" />
            </van-cell-group>
            <p v-if="formError || error" class="err" role="alert" style="margin: 8px 4px 0">{{ formError || error }}</p>
            <div class="row" style="margin-top: 12px">
              <van-button class="grow" plain :disabled="!parsed || !!formError" @click="playClip({ id: 'form', video_id: parsed.id, start_sec: startSec, dur_sec: form.dur })">{{ playing && nowPlaying === 'form' ? '멈추기' : '미리 듣기' }}</van-button>
              <van-button class="grow" plain type="primary" :disabled="busy || !parsed || !!formError" style="flex: 2" @click="addOne">곡 넣기</van-button>
            </div>

            <section v-if="s.items.length" class="section">
              <h2 class="section-title">넣은 곡 {{ s.items.length }}개 <span style="font-weight: 400">넣은 순서대로 나와요</span></h2>
              <van-cell-group inset>
                <van-cell v-for="(x, i) in s.items" :key="x.id" :title="`${i + 1}. ${x.answer || '정답 안 적음'}`" :label="`${formatTime(x.start_sec)}부터 ${x.dur_sec}초`" center>
                  <template #value>
                    <van-button size="mini" plain @click="playClip(x)">{{ playing && nowPlaying === x.id ? '멈추기' : '듣기' }}</van-button>
                    <van-button size="mini" plain :disabled="busy" @click="removeItem(x)">빼기</van-button>
                  </template>
                </van-cell>
              </van-cell-group>
            </section>
            <div class="row" style="margin-top: 14px">
              <van-button class="grow" plain type="danger" :disabled="busy" @click="end">취소</van-button>
              <van-button class="grow" type="primary" :loading="busy" :disabled="!quiz.total" style="flex: 2" @click="control('start')">{{ quiz.total }}곡으로 시작</van-button>
            </div>
          </template>
          <template v-else>
            <h1 class="page-title">노래 퀴즈 준비 중</h1>
            <van-empty image="search" :description="`사회자 ${josa(g.name(quiz.mc), '이/가')} 곡을 넣고 있어요. 시작하면 이 화면에 버저가 떠요.`" />
          </template>
        </template>

        <!-- 진행 -->
        <template v-else>
          <template v-if="!s.can_control">
            <div class="row" style="margin-bottom: 4px">
              <h1 class="page-title grow">{{ quiz.current }}번 곡</h1>
              <van-tag type="primary" round size="large" class="num">{{ quiz.current }}/{{ quiz.total }}</van-tag>
            </div>
            <p class="lead">{{ quiz.answer_shown ? '정답이 공개됐어요.' : quiz.plays ? '노래를 알면 바로 누르세요.' : `사회자 ${josa(g.name(quiz.mc), '이/가')} 곧 노래를 틀어요.` }}</p>
          </template>

          <div v-if="quiz.answer_shown && s.item?.answer" class="banner pop-in" role="status" style="margin: 12px 0">{{ s.item.answer }}</div>
          <div v-else-if="quiz.answer_shown" class="banner pop-in" role="status" style="margin: 12px 0">정답 공개! 사회자가 말해 줘요.</div>
          <div v-else-if="turn" :key="turn.member_id" class="banner pop-in" role="status" style="margin: 12px 0">{{ josa(g.name(turn.member_id), '이/가') }} 답할 차례</div>

          <template v-if="s.can_control">
            <div class="row" style="margin-top: 12px">
              <van-button class="grow" type="primary" size="large" :icon="playing ? 'pause' : 'play'" style="flex: 2" @click="playCurrent()">{{ playing ? '멈추기' : `${s.item.dur_sec}초 틀기` }}</van-button>
              <van-button class="grow" plain type="primary" size="large" :disabled="playing" @click="playCurrent(3)">3초 더</van-button>
            </div>
            <p v-if="s.item.answer && !quiz.answer_shown" class="sub" style="margin: 10px 4px 0">정답: <strong style="color: var(--text)">{{ s.item.answer }}</strong> (아직 나만 보여요)</p>
          </template>
          <button v-else-if="!s.is_mc" type="button" class="buzzer" :class="{ live: !quiz.answer_shown && !pressed && !s.me_buzzed, done: pressed || s.me_buzzed }"
            :disabled="quiz.answer_shown || pressed || s.me_buzzed" :aria-label="quiz.answer_shown ? '정답이 공개됨' : '버저 누르기'" @pointerdown.prevent="buzz" @keydown.enter.prevent="buzz" @keydown.space.prevent="buzz">
            <template v-if="myOrder">{{ myOrder }}번째</template>
            <template v-else-if="pressed">눌렀어요</template>
            <template v-else-if="quiz.answer_shown">공개됨</template>
            <template v-else>누르기</template>
          </button>

          <section v-if="buzzes.length" class="section">
            <h2 class="section-title">누른 순서</h2>
            <div class="box">
              <ul class="plain" aria-live="polite">
                <li v-for="(b, i) in buzzes" :key="b.member_id" class="row pop-in">
                  <span class="order num" :class="{ turn: turn && b.member_id === turn.member_id }">{{ i + 1 }}</span>
                  <div class="grow">
                    <strong :style="b.wrong ? 'text-decoration: line-through; color: var(--sub)' : ''">{{ g.name(b.member_id) }}</strong>
                    <div class="sub num" style="font-size: 13px">{{ b.wrong ? '오답' : sec(b.ms) }}</div>
                  </div>
                  <van-button v-if="s.can_control && turn && b.member_id === turn.member_id && !quiz.answer_shown" size="small" plain :disabled="busy" @click="wrong(b.member_id)">오답</van-button>
                </li>
              </ul>
            </div>
          </section>

          <template v-if="s.can_control">
            <p v-if="error" class="err" role="alert" style="margin: 10px 4px 0">{{ error }}</p>
            <div class="row" style="margin-top: 14px">
              <van-button class="grow" plain type="primary" :disabled="busy" @click="control('answer')">{{ quiz.answer_shown ? '정답 숨기기' : '정답 공개' }}</van-button>
              <van-button class="grow" type="primary" :disabled="busy || quiz.current >= quiz.total" @click="player?.stop(); control('next')">{{ quiz.current >= quiz.total ? '마지막 곡이에요' : '다음 곡' }}</van-button>
            </div>
            <div class="row" style="margin-top: 10px">
              <van-button class="grow" plain :disabled="busy || quiz.current <= 1" @click="player?.stop(); control('prev')">이전 곡</van-button>
              <van-button class="grow" plain :disabled="busy || !buzzes.length" @click="control('clear')">버저 다시 받기</van-button>
            </div>
            <van-button block plain type="danger" :disabled="busy" style="margin-top: 10px" @click="end">노래 퀴즈 끝내기</van-button>
            <p class="sub" style="margin: 10px 4px 0">맞힌 사람 점수는 방장이 점수판에서 주면 돼요.</p>
          </template>
          <p v-else-if="error" class="err" role="alert" style="margin: 10px 4px 0">{{ error }}</p>
        </template>
        <van-button v-if="s.is_host && !s.can_control" block plain type="danger" :disabled="busy" style="margin-top: 24px" @click="end">방장: 노래 퀴즈 끝내기</van-button>
      </template>
    </template>
  </main>
</template>

<style scoped>
.player { position: relative; aspect-ratio: 16 / 9; background: #000; border-radius: 14px; overflow: hidden; outline: 3px solid transparent; transition: outline-color 0.15s; }
.player.on { outline-color: var(--brand); }
.player-in, .player :deep(iframe) { position: absolute; inset: 0; width: 100%; height: 100%; border: 0; }
.buzzer {
  display: flex; align-items: center; justify-content: center; width: 220px; height: 220px; margin: 8px auto 0; border-radius: 50%;
  border: 0; font-size: 34px; font-weight: 800; letter-spacing: -0.5px; color: var(--sub); background: var(--line);
  touch-action: manipulation; user-select: none; -webkit-user-select: none;
}
.buzzer.live { background: var(--brand); color: #fff; box-shadow: 0 10px 0 #d9435a; cursor: pointer; animation: pulse-ring 1.1s ease-out infinite; }
.buzzer.live:active { transform: translateY(8px); box-shadow: 0 2px 0 #d9435a; animation: none; }
.buzzer.done { background: var(--brand-soft); color: var(--brand); box-shadow: inset 0 0 0 3px var(--brand); animation: bump 0.35s ease-out; }
.buzzer:focus-visible { outline: 4px solid var(--text); outline-offset: 4px; }
.order { width: 28px; height: 28px; border-radius: 50%; display: flex; align-items: center; justify-content: center; background: var(--bg); color: var(--sub); font-weight: 700; font-size: 14px; }
.order.turn { background: var(--brand); color: #fff; }
</style>
