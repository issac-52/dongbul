<script setup>
import { inject, reactive, ref, computed, nextTick } from 'vue'
import { rpc } from '../api.js'
import { pickN, shuffle, teams, derangement, randInt } from '../lib/random.js'
import DrawResult from './DrawResult.vue'
import { sfx, buzzPhone } from '../lib/sfx.js'
import { burst } from '../lib/fx.js'

const g = inject('group')
const kinds = [
  { id: 'pick', label: '몇 명 뽑기' }, { id: 'teams', label: '팀 나누기' }, { id: 'order', label: '순서 정하기' },
  { id: 'gift', label: '선물 배정' }, { id: 'number', label: '숫자' }, { id: 'items', label: '직접 입력' },
]
const kind = ref('pick')
const opt = reactive({ title: '', count: 1, teamCount: 2, min: 1, max: 10, items: '' })
const excluded = reactive(new Set())
const busy = ref(false), error = ref(''), rolling = ref(''), last = ref(null), resultBox = ref(null)
const usesMembers = computed(() => ['pick', 'teams', 'order', 'gift'].includes(kind.value))
const poolMembers = computed(() => g.members.filter(m => !excluded.has(m.id) && (kind.value !== 'gift' || m.has_gift)))
const pool = computed(() => poolMembers.value.map(m => m.name))
const toggle = id => (excluded.has(id) ? excluded.delete(id) : excluded.add(id))

function make() {
  const p = pool.value
  if (kind.value === 'pick') {
    if (p.length < 1) throw new Error('뽑을 사람이 없어요.')
    return { type: 'names', names: pickN(p, Math.max(1, Math.min(opt.count, p.length))) }
  }
  if (kind.value === 'teams') {
    if (p.length < opt.teamCount) throw new Error('팀 수보다 사람이 적어요.')
    // 점수판에서 팀 단위로 점수를 줄 수 있게 멤버 id도 같이 남긴다
    const split = teams(poolMembers.value, Math.max(2, opt.teamCount))
    return { type: 'teams', teams: split.map(t => t.map(m => m.name)), team_ids: split.map(t => t.map(m => m.id)) }
  }
  if (kind.value === 'order') return { type: 'order', names: shuffle(p) }
  if (kind.value === 'gift') {
    if (p.length < 2) throw new Error('선물을 등록한 사람이 2명 이상이어야 해요.')
    return { type: 'gift', pairs: derangement(p) }
  }
  if (kind.value === 'number') {
    const a = Math.round(Number(opt.min) || 0), b = Math.round(Number(opt.max) || 0)
    const lo = Math.min(a, b), hi = Math.max(a, b)
    return { type: 'number', value: lo + randInt(hi - lo + 1) }
  }
  const items = opt.items.split('\n').map(s => s.trim()).filter(Boolean)
  if (items.length < 2) throw new Error('항목을 한 줄에 하나씩 2개 이상 적어 주세요.')
  return { type: 'items', items: pickN(items, 1) }
}

async function draw() {
  error.value = ''; last.value = null
  let result
  try { result = make() } catch (e) { return (error.value = e.message) }
  busy.value = true
  // 결과가 나오기 전 잠깐 이름이 돌아간다
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
  const names = usesMembers.value ? pool.value : ['?', '!', '…']
  // 이름이 돌아가다가 점점 느려지면서 멈춘다
  const steps = reduce ? 0 : 18
  for (let i = 0; i < steps; i++) {
    rolling.value = names[i % names.length]; sfx.tick()
    await new Promise(r => setTimeout(r, 50 + (i / steps) ** 3 * 260))
  }
  rolling.value = ''
  const title = opt.title.trim() || kinds.find(k => k.id === kind.value).label
  try {
    await rpc('add_draw', { p_group: g.id, p_kind: kind.value, p_title: title, p_result: result })
    if (kind.value === 'teams' && g.me.is_host) {
      await rpc('teams_set', { p_group: g.id, p_teams: result.team_ids.map((ids, i) => ({ name: `${i + 1}팀`, member_ids: ids })) })
    }
    last.value = { title, result }
    sfx.tada(); buzzPhone(80)
    nextTick(() => burst(resultBox.value, 60))
    await g.refresh()
  } catch (e) { error.value = e.message } finally { busy.value = false }
}
</script>

<template>
  <main class="page">
    <p class="lead" style="margin-top: 0">뽑은 결과는 모두의 폰에 같이 떠요.</p>

    <van-tabs v-model:active="kind" shrink style="margin: 0 -16px 14px">
      <van-tab v-for="k in kinds" :key="k.id" :title="k.label" :name="k.id" />
    </van-tabs>

    <van-cell-group inset>
      <van-field v-model="opt.title" label="제목 (선택)" placeholder="예: 설거지 당번" maxlength="30" />
      <van-cell v-if="kind === 'pick'" title="몇 명" center><template #value><van-stepper v-model="opt.count" min="1" :max="Math.max(1, g.members.length)" integer /></template></van-cell>
      <van-cell v-if="kind === 'teams'" title="팀 수" center><template #value><van-stepper v-model="opt.teamCount" min="2" max="5" integer /></template></van-cell>
      <template v-if="kind === 'number'">
        <van-field v-model.number="opt.min" label="최소" type="digit" />
        <van-field v-model.number="opt.max" label="최대" type="digit" />
      </template>
      <van-field v-if="kind === 'items'" v-model="opt.items" label="항목" type="textarea" rows="4" autosize placeholder="한 줄에 하나씩&#10;치킨&#10;피자&#10;족발" />
    </van-cell-group>

    <p v-if="kind === 'teams'" class="sub" style="margin: 10px 4px 0">{{ g.me.is_host ? '방장이 뽑으면 이 팀이 그대로 저장돼서 점수판의 팀 점수에 쓰여요. 기존 팀 점수는 지워져요.' : '방장이 뽑아야 팀으로 저장돼요. 내가 뽑으면 결과만 보여요.' }}</p>
    <div v-if="usesMembers" class="box" style="margin-top: 12px">
      <p class="sub" style="margin-bottom: 8px">{{ kind === 'gift' ? '선물을 등록한 사람끼리 섞어요. 뺄 사람은 눌러서 끄기' : '참여할 사람 (눌러서 빼기)' }}</p>
      <div class="opts two">
        <button v-for="m in g.members" :key="m.id" type="button" class="opt" :aria-pressed="!excluded.has(m.id) && (kind !== 'gift' || m.has_gift)"
          :disabled="kind === 'gift' && !m.has_gift" @click="toggle(m.id)">{{ m.name }}</button>
      </div>
    </div>
    <p v-if="error" class="err" role="alert" style="margin: 10px 4px 0">{{ error }}</p>
    <van-button type="primary" size="large" :loading="busy" style="margin-top: 14px" @click="draw">뽑기</van-button>

    <div v-if="rolling" class="box center" style="margin-top: 12px"><p :key="rolling" class="big-num bump">{{ rolling }}</p></div>
    <div v-if="last" ref="resultBox" class="box pop-in" style="margin-top: 12px; box-shadow: inset 0 0 0 2px var(--brand)" aria-live="polite">
      <strong>{{ last.title }}</strong>
      <DrawResult :result="last.result" />
    </div>

    <section v-if="g.draws.length" class="section">
      <h2 class="section-title">지난 뽑기</h2>
      <div class="box">
        <ul class="plain">
          <li v-for="d in g.draws" :key="d.id">
            <div class="row"><strong class="grow">{{ d.title }}</strong><span class="sub">{{ g.name(d.member_id) }}</span></div>
            <DrawResult :result="d.result" />
          </li>
        </ul>
      </div>
    </section>
  </main>
</template>
