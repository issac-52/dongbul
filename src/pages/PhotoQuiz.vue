<script setup>
import { inject, reactive, ref, computed, watch } from 'vue'
import { showToast, showConfirmDialog } from 'vant'
import { rpc } from '../api.js'
import { usePoll } from '../store.js'
import { sfx, buzzPhone } from '../lib/sfx.js'
import { shrinkImage } from '../lib/image.js'

const g = inject('group')
const s = ref(null), busy = ref(false), error = ref(''), fileInput = ref(null), adding = ref('')
const load = usePoll(async () => { s.value = await rpc('pq_state', { p_group: g.id }) }, 1000)
const quiz = computed(() => s.value?.quiz)
const mc = ref(g.me.id)

// 사진은 한 장씩 따로 읽는다. 지금 화면에 띄울 사진과, 사회자가 준비 중에 보는 작은 사진들.
const photos = reactive({})
async function photo(id) {
  if (photos[id] === undefined) { photos[id] = ''; try { photos[id] = (await rpc('pq_photo', { p_item: id })) || '' } catch { delete photos[id] } }
  return photos[id]
}
const current = ref('')
watch(() => s.value?.item?.id, async (id, old) => {
  if (!id) { current.value = ''; return }
  current.value = await photo(id)
  if (old !== undefined || s.value.quiz.current > 0) { sfx.bang(); buzzPhone(60) }
})
watch(() => s.value?.quiz?.answer_shown, (v, old) => { if (v && old === false) sfx.ding() })
watch(() => (s.value?.items ?? []).map(x => x.id).join(), () => { for (const x of s.value?.items ?? []) photo(x.id) })
watch(() => quiz.value?.id, (v, old) => { if (old && !v) { for (const k in photos) delete photos[k]; current.value = '' } })

async function run(fn) {
  error.value = ''; busy.value = true
  try { await fn(); await load(); await g.refresh() } catch (e) { error.value = e.message } finally { busy.value = false }
}
const create = () => run(() => rpc('pq_create', { p_group: g.id, p_mc: mc.value }))
const control = action => run(() => rpc('pq_control', { p_quiz: quiz.value.id, p_action: action }))
async function pick(ev) {
  const files = [...(ev.target.files ?? [])]
  ev.target.value = ''
  let done = 0
  for (const f of files) {
    adding.value = `${done + 1}/${files.length}장 올리는 중`
    try { await rpc('pq_add', { p_quiz: quiz.value.id, p_photo: await shrinkImage(f), p_answer: '' }); done++ } catch (e) { showToast(e.message || '올리지 못한 사진이 있어요'); break }
  }
  adding.value = ''
  await load()
}
const setAnswer = (x, v) => rpc('pq_edit', { p_item: x.id, p_answer: v, p_remove: false }).catch(e => showToast(e.message))
const removeItem = x => run(() => rpc('pq_edit', { p_item: x.id, p_answer: '', p_remove: true }))
async function end() {
  try { await showConfirmDialog({ title: '사진 퀴즈 끝내기', message: '끝내면 올린 사진이 전부 지워져요.', confirmButtonText: '끝내고 지우기', cancelButtonText: '취소' }) } catch { return }
  control('end')
}
</script>

<template>
  <main class="page">
    <van-loading v-if="!s" class="center" style="margin-top: 40px" />
    <template v-else>
      <!-- 아직 퀴즈가 없음 -->
      <template v-if="!quiz">
        <h1 class="page-title">사진 퀴즈</h1>
        <p class="lead">사회자가 인물이나 캐릭터 사진을 넣어 두면, 진행할 때 모두의 폰에 한 장씩 떠요. 끝내면 사진은 전부 지워져요.</p>
        <template v-if="s.is_host">
          <div class="box">
            <p class="sub" style="margin-bottom: 8px">사회자 (사진을 넣고 넘기는 사람)</p>
            <div class="opts two">
              <button v-for="m in g.members" :key="m.id" type="button" class="opt" :aria-pressed="mc === m.id" @click="mc = m.id">{{ m.name }}{{ m.id === g.me.id ? ' (나)' : '' }}</button>
            </div>
          </div>
          <p v-if="error" class="err" role="alert" style="margin: 10px 4px 0">{{ error }}</p>
          <van-button type="primary" size="large" :loading="busy" style="margin-top: 14px" @click="create">사진 퀴즈 만들기</van-button>
        </template>
        <van-empty v-else description="방장이 사진 퀴즈를 만들면 여기에 떠요." />
      </template>

      <!-- 준비: 사회자가 사진을 넣는다 -->
      <template v-else-if="quiz.status === 'setup'">
        <h1 class="page-title">사진 넣는 중</h1>
        <p class="lead">사회자 {{ g.name(quiz.mc) }}. 지금 {{ quiz.total }}장.</p>
        <template v-if="s.can_control">
          <input ref="fileInput" type="file" accept="image/*" multiple hidden aria-hidden="true" tabindex="-1" @change="pick" />
          <van-button block plain type="primary" icon="photograph" :loading="!!adding" :loading-text="adding" @click="fileInput.click()">사진 고르기 (여러 장 가능)</van-button>
          <p class="sub" style="margin: 8px 4px 0">정답은 적어 두면 진행할 때 내 화면에만 보여요. 안 적어도 돼요. 순서는 시작할 때 섞여요.</p>
          <div v-for="x in s.items" :key="x.id" class="box row" style="padding: 10px">
            <img v-if="photos[x.id]" :src="photos[x.id]" alt="" class="pq-thumb" /><div v-else class="pq-thumb"></div>
            <van-field class="grow" :model-value="x.answer || ''" placeholder="정답 (선택)" maxlength="30" :aria-label="`사진 정답`" style="padding: 6px 0" @change="setAnswer(x, $event.target.value)" />
            <van-button size="mini" plain @click="removeItem(x)">빼기</van-button>
          </div>
          <p v-if="error" class="err" role="alert" style="margin: 10px 4px 0">{{ error }}</p>
          <div class="row" style="margin-top: 14px">
            <van-button class="grow" plain type="danger" :disabled="busy" @click="end">취소</van-button>
            <van-button class="grow" type="primary" :loading="busy" :disabled="!quiz.total" style="flex: 2" @click="control('start')">{{ quiz.total }}장으로 시작</van-button>
          </div>
        </template>
        <van-empty v-else image="search" description="사회자가 사진을 넣고 있어요. 시작하면 이 화면에 사진이 떠요." />
      </template>

      <!-- 진행 -->
      <template v-else>
        <div class="row" style="margin-bottom: 10px">
          <h1 class="page-title grow">{{ quiz.current ? `${quiz.current}번째 사진` : '곧 시작해요' }}</h1>
          <van-tag type="primary" round size="large" class="num">{{ quiz.current }}/{{ quiz.total }}</van-tag>
        </div>
        <div class="stage" :role="s.can_control ? 'button' : undefined" :tabindex="s.can_control ? 0 : undefined" :aria-label="s.can_control ? '다음 사진으로' : undefined"
          @click="s.can_control && quiz.current < quiz.total && control('next')" @keydown.enter="s.can_control && quiz.current < quiz.total && control('next')">
          <img v-if="current && s.item" :key="s.item.id" :src="current" alt="퀴즈 사진" class="bang-in" />
          <p v-else class="sub">{{ s.can_control ? '화면을 누르면 첫 사진이 떠요.' : '사회자가 첫 사진을 띄우길 기다리는 중이에요.' }}</p>
        </div>
        <div v-if="s.item?.answer" class="banner" :class="{ 'pop-in': quiz.answer_shown }" style="margin-top: 12px">
          {{ s.item.answer }}<span v-if="!quiz.answer_shown" style="display: block; font-size: 13px; font-weight: 600; opacity: 0.85">아직 나만 보여요</span>
        </div>

        <template v-if="s.can_control">
          <p v-if="error" class="err" role="alert" style="margin: 10px 4px 0">{{ error }}</p>
          <van-button type="primary" size="large" :disabled="busy || quiz.current >= quiz.total" style="margin-top: 14px" @click="control('next')">{{ quiz.current >= quiz.total ? '마지막 사진이에요' : quiz.current ? '다음 사진' : '첫 사진 띄우기' }}</van-button>
          <div class="row" style="margin-top: 10px">
            <van-button class="grow" plain :disabled="busy || quiz.current <= 1" @click="control('prev')">이전</van-button>
            <van-button class="grow" plain type="primary" :disabled="busy || !s.item?.answer" @click="control('answer')">{{ quiz.answer_shown ? '정답 숨기기' : '정답 모두에게 보이기' }}</van-button>
          </div>
          <van-button block plain type="danger" :disabled="busy" style="margin-top: 10px" @click="end">게임 끝내기 (사진 전부 삭제)</van-button>
        </template>
        <p v-else class="sub center" style="margin-top: 12px">사회자 {{ g.name(quiz.mc) }}가 사진을 넘겨요.</p>
      </template>
    </template>
  </main>
</template>

<style scoped>
.stage { min-height: 52vh; display: flex; align-items: center; justify-content: center; background: var(--surface); border-radius: 18px; padding: 10px; overflow: hidden; }
.stage img { max-width: 100%; max-height: 60vh; border-radius: 12px; }
.stage[role='button'] { cursor: pointer; }
.stage:focus-visible { outline: 3px solid var(--brand); outline-offset: 2px; }
.pq-thumb { width: 52px; height: 52px; border-radius: 10px; object-fit: cover; background: var(--bg); flex: none; }
</style>
