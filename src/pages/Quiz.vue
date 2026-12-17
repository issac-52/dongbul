<script setup>
import { inject, reactive, ref, computed, watch } from 'vue'
import { showToast, showConfirmDialog } from 'vant'
import { rpc } from '../api.js'
import { usePoll } from '../store.js'
import { sfx, buzzPhone } from '../lib/sfx.js'
import { party } from '../lib/fx.js'

const g = inject('group')
const s = ref(null), busy = ref(false), error = ref(''), text = ref('')
const load = usePoll(async () => { s.value = await rpc('qz_state', { p_group: g.id }) }, 1000)
const quiz = computed(() => s.value?.quiz)
const q = computed(() => s.value?.question)
const answers = computed(() => s.value?.answers ?? [])
const mc = ref(g.me.id)
const players = computed(() => g.members.filter(m => m.id !== quiz.value?.mc))
const answerOf = id => answers.value.find(a => a.member_id === id)
const correctCount = computed(() => answers.value.filter(a => a.correct).length)

// 문제 넣기(사회자)
const form = reactive({ text: '', kind: 'text', choices: '', answer: '', points: 1 })
const choiceList = computed(() => form.choices.split('\n').map(x => x.trim()).filter(Boolean))

async function run(fn) {
  error.value = ''; busy.value = true
  try { await fn(); await load(); await g.refresh() } catch (e) { error.value = e.message } finally { busy.value = false }
}
const create = () => run(() => rpc('qz_create', { p_group: g.id, p_mc: mc.value }))
const control = action => run(() => rpc('qz_control', { p_quiz: quiz.value.id, p_action: action }))
const addOne = () => run(async () => {
  if (form.kind === 'choice' && choiceList.value.length < 2) throw new Error('보기를 한 줄에 하나씩 2개 이상 적어 주세요.')
  await rpc('qz_add', { p_quiz: quiz.value.id, p_items: [{ text: form.text, choices: form.kind === 'choice' ? choiceList.value : null, answer: form.answer, points: form.points }] })
  form.text = ''; form.choices = ''; form.answer = ''
})
const key = ref('')
const saveKey = () => run(async () => { await rpc('qz_set_answer', { p_quiz: quiz.value.id, p_answer: key.value }); key.value = '' })
const removeItem = x => run(() => rpc('qz_remove', { p_question: x.id }))
async function submit(value) {
  const v = (value ?? text.value).trim()
  if (!v) return
  sfx.pop()
  try { await rpc('qz_answer', { p_quiz: quiz.value.id, p_answer: v }); await load() } catch (e) { showToast(e.message) }
}
const mark = a => { if (s.value.can_control && quiz.value.revealed && !quiz.value.scored) rpc('qz_mark', { p_quiz: quiz.value.id, p_member: a.member_id, p_correct: !a.correct }).then(load).catch(e => showToast(e.message)) }
async function end() {
  try { await showConfirmDialog({ title: '퀴즈 끝내기', message: '끝내면 넣어 둔 문제와 답이 지워져요. 이미 준 점수는 점수판에 남아요.', confirmButtonText: '끝내기', cancelButtonText: '취소' }) } catch { return }
  control('end')
}

// 새 문제가 뜨는 순간, 정답이 공개되는 순간
let live = false
watch(() => `${quiz.value?.id}:${quiz.value?.current}:${quiz.value?.revealed}`, (v, old) => {
  if (!live) { live = !!s.value; return }
  if (v === old || !quiz.value) return
  if (quiz.value.revealed) {
    const mine = answerOf(g.me.id)
    if (mine?.correct) { sfx.tada(); party(); buzzPhone([80, 60, 80]) } else { sfx.bang(); buzzPhone(80) }
  } else if (quiz.value.status === 'playing') { text.value = ''; sfx.ready(); buzzPhone(60) }
}, { immediate: true })
watch(() => quiz.value?.scored, (v, old) => { if (v && old === false) sfx.coin() })
</script>

<template>
  <main class="page">
    <van-loading v-if="!s" class="center" style="margin-top: 40px" />
    <template v-else>
      <!-- 퀴즈 없음 -->
      <template v-if="!quiz">
        <h1 class="page-title">동시 퀴즈</h1>
        <p class="lead">사회자가 말로 문제를 내면 모두 자기 폰에 답을 적고, 사회자가 공개를 누르면 모두의 답이 한 번에 열려요. 한 명만 맞히는 문제는 버저를 쓰세요.</p>
        <template v-if="s.is_host">
          <div class="box">
            <p class="sub" style="margin-bottom: 8px">사회자 (문제를 내고 공개하는 사람. 답은 못 내요)</p>
            <div class="opts two">
              <button v-for="m in g.members" :key="m.id" type="button" class="opt" :aria-pressed="mc === m.id" @click="mc = m.id">{{ m.name }}{{ m.id === g.me.id ? ' (나)' : '' }}</button>
            </div>
          </div>
          <p v-if="error" class="err" role="alert" style="margin: 10px 4px 0">{{ error }}</p>
          <van-button type="primary" size="large" :loading="busy" style="margin-top: 14px" @click="create">동시 퀴즈 만들기</van-button>
        </template>
        <van-empty v-else description="방장이 동시 퀴즈를 만들면 여기에 떠요." />
      </template>

      <!-- 준비 -->
      <template v-else-if="quiz.status === 'setup'">
        <h1 class="page-title">문제 넣는 중</h1>
        <p class="lead">사회자 {{ g.name(quiz.mc) }}. 지금 {{ quiz.total }}문제.</p>
        <template v-if="s.can_control">
          <div class="box" style="margin-bottom: 12px">
            <p><strong>문제를 안 넣어도 돼요.</strong> 바로 시작하면 사회자가 말로 문제를 내고, 모두 자기 폰에 답만 적어요.</p>
            <p class="sub" style="margin-top: 4px">문제를 화면에 띄우고 싶거나 보기를 주고 싶을 때만 아래에 넣어 주세요. 넣은 문제가 끝나면 말로 내는 문제로 이어져요.</p>
          </div>
          <van-cell-group inset>
            <van-field v-model="form.text" label="문제" type="textarea" rows="2" autosize placeholder="예: 우리 중 가장 먼저 결혼할 사람은?" maxlength="200" />
            <van-cell title="답하는 방식" center>
              <template #value>
                <van-radio-group v-model="form.kind" direction="horizontal" style="justify-content: flex-end">
                  <van-radio name="text">직접 쓰기</van-radio><van-radio name="choice">보기 고르기</van-radio>
                </van-radio-group>
              </template>
            </van-cell>
            <van-field v-if="form.kind === 'choice'" v-model="form.choices" label="보기" type="textarea" rows="3" autosize placeholder="한 줄에 하나씩&#10;치킨&#10;피자" />
            <van-field v-model="form.answer" label="정답 (선택)" :placeholder="form.kind === 'choice' ? '보기 중 하나를 똑같이' : '적어 두면 자동으로 채점해요'" maxlength="60" />
            <van-cell title="점수" center><template #value><van-stepper v-model="form.points" min="1" max="20" integer /></template></van-cell>
          </van-cell-group>
          <p class="sub" style="margin: 8px 4px 0">정답을 비워 두면 공개한 뒤에 사회자가 맞은 사람을 눌러서 채점해요.</p>
          <p v-if="error" class="err" role="alert" style="margin: 8px 4px 0">{{ error }}</p>
          <van-button block plain type="primary" :disabled="busy || !form.text.trim()" style="margin-top: 12px" @click="addOne">문제 추가</van-button>

          <section v-if="s.items.length" class="section">
            <h2 class="section-title">넣은 문제 {{ s.items.length }}개</h2>
            <van-cell-group inset>
              <van-cell v-for="(x, i) in s.items" :key="x.id" :title="`${i + 1}. ${x.text}`" :label="[x.choices ? x.choices.join(' / ') : '직접 쓰기', x.answer ? `정답 ${x.answer}` : '손으로 채점', `${x.points}점`].join(', ')" center>
                <template #value><van-button size="mini" plain @click="removeItem(x)">빼기</van-button></template>
              </van-cell>
            </van-cell-group>
          </section>
          <div class="row" style="margin-top: 14px">
            <van-button class="grow" plain type="danger" :disabled="busy" @click="end">취소</van-button>
            <van-button class="grow" type="primary" :loading="busy" style="flex: 2" @click="control('start')">{{ quiz.total ? `${quiz.total}문제로 시작` : '문제 없이 바로 시작' }}</van-button>
          </div>
        </template>
        <van-empty v-else image="search" description="사회자가 준비하고 있어요. 시작하면 이 화면에 답 적는 칸이 떠요." />
      </template>

      <!-- 진행 -->
      <template v-else-if="q">
        <div class="row" style="margin-bottom: 8px">
          <van-tag type="primary" round size="large" class="num">{{ quiz.current }}번</van-tag>
          <span class="sub grow">{{ q.points }}점짜리 문제</span>
          <span class="sub num">{{ answers.length }}/{{ players.length }}명 제출</span>
        </div>
        <div :key="q.id" class="box pop-in">
          <p v-if="q.text" style="font-size: 21px; font-weight: 800; line-height: 1.4; letter-spacing: -0.3px">{{ q.text }}</p>
          <p v-else style="font-size: 18px; font-weight: 700; line-height: 1.4">{{ s.is_mc ? '말로 문제를 내 주세요.' : `사회자 ${g.name(quiz.mc)}의 문제를 듣고 답을 적어 주세요.` }}</p>
        </div>

        <!-- 답 내기 (공개 전, 사회자가 아닌 사람) -->
        <div v-if="!quiz.revealed && !s.is_mc" class="box stack">
          <div v-if="q.choices" class="opts" :class="{ two: q.choices.length > 2 }">
            <button v-for="c in q.choices" :key="c" type="button" class="opt" :aria-pressed="s.my_answer === c" @click="submit(c)">{{ c }}</button>
          </div>
          <form v-else class="row" @submit.prevent="submit()">
            <van-field v-model="text" class="grow" placeholder="답을 적어 주세요" maxlength="60" aria-label="내 답" style="padding: 10px 12px; border: 1.5px solid var(--line); border-radius: 12px" />
            <van-button type="primary" native-type="submit" :disabled="!text.trim()">제출</van-button>
          </form>
          <p v-if="s.my_answer" class="sub" role="status">내 답: <strong style="color: var(--brand)">{{ s.my_answer }}</strong>. 공개 전까지 바꿀 수 있어요.</p>
          <p v-else class="sub">아직 답을 안 냈어요.</p>
        </div>
        <form v-if="!quiz.revealed && s.is_mc && !q.answer" class="row" style="margin-top: 12px" @submit.prevent="saveKey">
          <van-field v-model="key" class="grow" placeholder="정답 (선택). 적어 두면 자동으로 채점해요" maxlength="60" aria-label="정답" style="padding: 10px 12px; border: 1.5px solid var(--line); border-radius: 12px" />
          <van-button plain type="primary" native-type="submit" :disabled="busy || !key.trim()">저장</van-button>
        </form>
        <div v-if="!quiz.revealed && s.is_mc && q.answer" class="banner" style="margin-top: 12px">{{ q.answer }}<span style="display: block; font-size: 13px; font-weight: 600; opacity: 0.85">정답. 아직 나만 보여요</span></div>

        <!-- 공개 전: 누가 냈는지만 -->
        <div v-if="!quiz.revealed" class="box">
          <div class="people">
            <div v-for="m in players" :key="m.id" class="person" :class="{ me: m.id === g.me.id, dead: !answerOf(m.id) }">
              <div class="avatar" aria-hidden="true">{{ m.name.slice(0, 1) }}</div><div class="nm" style="text-decoration: none">{{ m.name }}</div>
              <div class="mark">{{ answerOf(m.id) ? '제출함' : '쓰는 중' }}</div>
            </div>
          </div>
        </div>

        <!-- 공개 후: 모두의 답 -->
        <template v-else>
          <div v-if="q.answer" class="banner pop-in" style="margin-top: 12px">정답: {{ q.answer }}</div>
          <p class="sub" style="margin: 12px 4px 8px">{{ s.can_control && !quiz.scored ? '맞은 사람을 눌러서 정답 여부를 바꿀 수 있어요.' : `${correctCount}명이 맞혔어요.` }}</p>
          <div class="answers">
            <button v-for="(m, i) in players" :key="m.id" type="button" class="answer pop-in" :class="{ ok: answerOf(m.id)?.correct, none: !answerOf(m.id) }" :style="{ animationDelay: `${i * 70}ms` }"
              :disabled="!s.can_control || quiz.scored || !answerOf(m.id)" :aria-label="`${m.name}: ${answerOf(m.id)?.answer || '답 없음'}${answerOf(m.id)?.correct ? ', 정답' : ''}`" @click="mark(answerOf(m.id))">
              <span class="who">{{ m.name }}</span>
              <strong>{{ answerOf(m.id)?.answer || '답 없음' }}</strong>
              <van-icon v-if="answerOf(m.id)?.correct" name="success" class="tick" />
            </button>
          </div>
        </template>

        <!-- 사회자 버튼 -->
        <template v-if="s.can_control">
          <p v-if="error" class="err" role="alert" style="margin: 10px 4px 0">{{ error }}</p>
          <van-button v-if="!quiz.revealed" type="primary" size="large" :loading="busy" style="margin-top: 14px" @click="control('reveal')">정답 공개 ({{ answers.length }}명 제출)</van-button>
          <template v-else>
            <van-button type="primary" size="large" :loading="busy" :disabled="quiz.scored || !correctCount" style="margin-top: 14px" @click="control('score')">{{ quiz.scored ? '점수를 줬어요' : `맞힌 ${correctCount}명에게 ${q.points}점 주기` }}</van-button>
            <van-button block plain type="primary" :disabled="busy" style="margin-top: 10px" @click="control('next')">{{ quiz.current >= quiz.total ? '다음 문제 (말로 내기)' : '다음 문제' }}</van-button>
          </template>
          <van-button block plain type="danger" :disabled="busy" style="margin-top: 10px" @click="end">퀴즈 끝내기</van-button>
        </template>
        <p v-else-if="quiz.revealed" class="sub center" style="margin-top: 14px">사회자 {{ g.name(quiz.mc) }}가 다음 문제를 준비하고 있어요.</p>
      </template>
    </template>
  </main>
</template>

<style scoped>
.answers { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.answer { position: relative; display: flex; flex-direction: column; gap: 2px; min-height: 68px; padding: 10px 12px; border-radius: 14px; border: 2px solid transparent; background: var(--surface); color: var(--text); text-align: left; font-size: 16px; }
.answer:disabled { opacity: 1; }
.answer:not(:disabled) { cursor: pointer; }
.answer .who { font-size: 12.5px; color: var(--sub); font-weight: 600; }
.answer strong { font-size: 17px; line-height: 1.3; word-break: break-all; }
.answer.ok { border-color: #2f9e44; background: #ebfbee; }
.answer.none strong { color: var(--sub); font-weight: 500; }
.answer .tick { position: absolute; top: 8px; right: 10px; color: #2f9e44; font-weight: 800; }
.answer:focus-visible { outline: 3px solid var(--brand); outline-offset: 2px; }
</style>
