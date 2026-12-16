<script setup>
import { inject, reactive, ref, computed, watch } from 'vue'
import { showToast } from 'vant'
import { rpc } from '../api.js'
import { usePoll } from '../store.js'
import { sfx, buzzPhone } from '../lib/sfx.js'
import { party } from '../lib/fx.js'
import { randInt } from '../lib/random.js'
import { liarWords } from '../data/liarWords.js'

const g = inject('group')
const s = ref(null), busy = ref(false), error = ref(''), cardOpen = ref(false)
const load = usePoll(async () => { s.value = await rpc('liar_state', { p_group: g.id }) }, 1500)
const game = computed(() => s.value?.game)
const me = computed(() => s.value?.me)
const active = computed(() => game.value && game.value.status !== 'ended')
const players = computed(() => (game.value?.player_ids ?? []).map(id => ({ id, name: g.name(id) })))
const caught = computed(() => game.value?.tally?.[0] && game.value.liar_ids.includes(game.value.tally[0].target)
  && (!game.value.tally[1] || game.value.tally[1].count < game.value.tally[0].count))

// 새 게임 설정(방장)
const setup = reactive({ out: new Set(), category: '음식', custom: '', liars: 1 })
const categories = [...Object.keys(liarWords), '직접 입력']
const joined = computed(() => g.members.filter(m => !setup.out.has(m.id)))

async function call(fn, args) {
  error.value = ''; busy.value = true
  try { await rpc(fn, args); await load(); await g.refresh() } catch (e) { error.value = e.message } finally { busy.value = false }
}
// 이 폰에서 이미 나온 제시어는 다시 뽑지 않는다. 주제의 단어를 다 쓰면 처음부터 다시.
const USED = `liar-used:${g.id}`
function pickFresh(list) {
  let used = []
  try { used = JSON.parse(localStorage.getItem(USED)) || [] } catch {}
  let fresh = list.filter(w => !used.includes(w))
  if (!fresh.length) { used = used.filter(w => !list.includes(w)); fresh = list }
  const word = fresh[randInt(fresh.length)]
  try { localStorage.setItem(USED, JSON.stringify([...used, word])) } catch {}
  return word
}
function start() {
  const custom = setup.category === '직접 입력'
  const list = liarWords[setup.category] ?? []
  // 제시어는 방장 폰에서 뽑지만 화면에는 보여 주지 않는다. 방장도 같이 놀 수 있게.
  const word = custom ? setup.custom.trim() : pickFresh(list)
  call('liar_start', { p_group: g.id, p_members: joined.value.map(m => m.id), p_category: custom ? '직접 입력' : setup.category, p_word: word, p_liars: setup.liars })
}
async function vote(id) {
  sfx.pop()
  try { await rpc('liar_vote', { p_game: game.value.id, p_target: id }); await load() } catch (e) { showToast(e.message) }
}
const hold = on => { if (on && !cardOpen.value) sfx.flip(); cardOpen.value = on }

let live = false
watch(() => `${game.value?.id}:${game.value?.status}`, (v, old) => {
  if (!live) { live = !!s.value; return }
  if (v === old) return
  const st = game.value?.status
  if (st === 'playing') { sfx.ready(); buzzPhone(60) }
  else if (st === 'voting') { sfx.vote(); buzzPhone([40, 60, 40]) }
  else if (st === 'ended') {
    const won = me.value?.in_game && me.value.is_liar !== !!caught.value
    if (won) { sfx.tada(); party() } else sfx.bang()
  }
}, { immediate: true })
</script>

<template>
  <main class="page">
    <van-loading v-if="!s" class="center" style="margin-top: 40px" />
    <template v-else>
      <template v-if="game">
        <h1 class="page-title">
          <template v-if="game.status === 'playing'">돌아가며 설명하기</template>
          <template v-else-if="game.status === 'voting'">라이어 지목</template>
          <template v-else>{{ caught ? '라이어를 잡았어요' : '라이어가 숨었어요' }}</template>
        </h1>
        <p class="lead">
          <template v-if="game.status === 'playing'">주제는 "{{ game.category }}". {{ g.name(game.first_id) }}부터 한 사람씩 제시어를 한마디로 설명해요. 라이어는 {{ game.liar_count }}명이에요.</template>
          <template v-else-if="game.status === 'voting'">라이어 같은 사람을 한 명 골라요. {{ game.voted }}/{{ players.length }}명 투표함.</template>
          <template v-else>{{ caught ? '지목당한 라이어가 제시어를 맞히면 라이어의 역전승이에요.' : '라이어를 못 찾았어요. 라이어의 승리예요.' }}</template>
        </p>

        <div v-if="active && me.in_game" class="role-card" :class="{ open: cardOpen }" role="button" tabindex="0" aria-label="내 카드. 누르고 있는 동안만 보여요."
          @pointerdown.prevent="hold(true)" @pointerup="hold(false)" @pointerleave="hold(false)" @pointercancel="hold(false)"
          @keydown.space.prevent="hold(true)" @keyup.space="hold(false)" @contextmenu.prevent>
          <div class="face back"><van-icon name="eye-o" size="28" /><span style="margin-top: 6px">꾹 누르고 있으면 내 카드가 보여요</span></div>
          <div class="face front">
            <template v-if="me.is_liar"><div class="role-name mafia">라이어</div><p style="font-size: 14px; margin-top: 6px">제시어를 몰라요. 주제만 보고 아는 척하세요.</p></template>
            <template v-else><p class="sub">제시어</p><div class="role-name">{{ me.word }}</div><p style="font-size: 14px; margin-top: 6px">라이어가 눈치채지 못하게 설명하세요.</p></template>
          </div>
        </div>
        <div v-if="active && !me.in_game" class="box"><p>이번 판에는 참가하지 않았어요.</p></div>

        <div v-if="game.status === 'voting' && me.in_game" class="box stack" style="margin-top: 12px">
          <h2>누가 라이어일까요</h2>
          <div class="opts two">
            <button v-for="p in players.filter(p => p.id !== me.id)" :key="p.id" type="button" class="opt" :aria-pressed="me.vote === p.id" @click="vote(p.id)">{{ p.name }}</button>
          </div>
          <p class="sub">방장이 결과를 열 때까지 바꿀 수 있어요.</p>
        </div>

        <div v-if="game.status === 'ended'" class="stack">
          <div class="banner pop-in">제시어: {{ game.word }}</div>
          <div class="box">
            <h2>라이어</h2>
            <p style="font-size: 20px; font-weight: 800; color: #e03131">{{ game.liar_ids.map(id => g.name(id)).join(', ') }}</p>
          </div>
          <div class="box">
            <h2>지목 결과</h2>
            <p v-if="!game.tally.length" class="sub">아무도 투표하지 않았어요.</p>
            <div v-for="t in game.tally" :key="t.target" style="margin-top: 8px">
              <div class="row"><span class="grow" style="font-weight: 700">{{ g.name(t.target) }}</span><span class="num" style="font-weight: 700">{{ t.count }}표</span></div>
              <div class="bar"><i :style="{ width: (t.count / game.tally[0].count) * 100 + '%' }"></i></div>
            </div>
          </div>
        </div>

        <section v-if="active" class="section">
          <h2 class="section-title">참가자 {{ players.length }}명</h2>
          <div class="box"><div class="people">
            <div v-for="p in players" :key="p.id" class="person" :class="{ me: p.id === me.id }">
              <div class="avatar" aria-hidden="true">{{ p.name.slice(0, 1) }}</div><div class="nm">{{ p.name }}</div>
              <div class="mark">{{ p.id === game.first_id ? '첫 순서' : '' }}</div>
            </div>
          </div></div>
        </section>

        <section v-if="s.is_host && active" class="section">
          <p v-if="error" class="err" role="alert" style="margin-bottom: 8px">{{ error }}</p>
          <van-button type="primary" size="large" :loading="busy" @click="call('liar_advance', { p_game: game.id })">{{ game.status === 'playing' ? '설명 끝, 지목 투표 시작' : '투표 마감하고 결과 열기' }}</van-button>
        </section>
      </template>

      <template v-if="!active">
        <section v-if="s.is_host" :class="{ section: game }">
          <h1 v-if="!game" class="page-title">라이어 게임</h1>
          <h2 v-else class="section-title">한 판 더</h2>
          <p v-if="!game" class="lead">한 명만 제시어를 몰라요. 제시어는 방장 화면에도 안 보이니 방장도 같이 할 수 있어요.</p>
          <div class="box">
            <p class="sub" style="margin-bottom: 8px">주제</p>
            <div class="opts two">
              <button v-for="c in categories" :key="c" type="button" class="opt" :aria-pressed="setup.category === c" @click="setup.category = c">{{ c }}</button>
            </div>
            <van-field v-if="setup.category === '직접 입력'" v-model="setup.custom" placeholder="제시어를 직접 적기 (방장은 답을 알게 돼요)" maxlength="30"
              style="margin-top: 10px; padding: 10px 12px; border: 1.5px solid var(--line); border-radius: 12px" />
          </div>
          <div class="box">
            <p class="sub" style="margin-bottom: 8px">참가자 {{ joined.length }}명 (눌러서 빼기)</p>
            <div class="opts two">
              <button v-for="m in g.members" :key="m.id" type="button" class="opt" :aria-pressed="!setup.out.has(m.id)"
                @click="setup.out.has(m.id) ? setup.out.delete(m.id) : setup.out.add(m.id)">{{ m.name }}</button>
            </div>
          </div>
          <van-cell-group inset style="margin-top: 12px">
            <van-cell title="라이어 수" center><template #value><van-stepper v-model="setup.liars" min="1" max="3" integer /></template></van-cell>
          </van-cell-group>
          <p v-if="error" class="err" role="alert" style="margin: 10px 4px 0">{{ error }}</p>
          <van-button type="primary" size="large" :loading="busy" :disabled="joined.length < 3 || (setup.category === '직접 입력' && !setup.custom.trim())" style="margin-top: 14px" @click="start">제시어 나누고 시작</van-button>
        </section>
        <van-empty v-else-if="!game" description="방장이 라이어 게임을 시작하면 여기에 내 카드가 나와요." />
        <p v-else class="sub center" style="margin-top: 16px">방장이 다음 판을 시작하길 기다리는 중이에요.</p>
      </template>
    </template>
  </main>
</template>
