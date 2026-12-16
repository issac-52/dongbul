<script setup>
import { inject, reactive, ref, computed, watch } from 'vue'
import { sfx } from '../lib/sfx.js'
import { burst } from '../lib/fx.js'
import { showToast } from 'vant'
import { rpc } from '../api.js'

const g = inject('group')
const picked = reactive(new Set())
const form = reactive({ points: 1, reason: '' })
const busy = ref(false), error = ref('')
const canEdit = computed(() => g.me.is_host || (g.event.scores_open && !g.event.ended_at))

// 동점이면 같은 등수
const ranking = computed(() => {
  const rows = g.members.map(m => ({ id: m.id, name: m.name, total: g.score(m.id) })).sort((a, b) => b.total - a.total)
  rows.forEach((r, i) => { r.rank = i > 0 && rows[i - 1].total === r.total ? rows[i - 1].rank : i + 1 })
  return rows
})
const hasScores = computed(() => g.scores.length > 0)
const lastTeams = computed(() => g.draws.find(d => d.result?.team_ids)?.result.team_ids ?? [])
const toggle = id => (picked.has(id) ? picked.delete(id) : picked.add(id))
function pickTeam(ids) { picked.clear(); ids.forEach(id => picked.add(id)) }
function pickAll() { if (picked.size === g.members.length) picked.clear(); else g.members.forEach(m => picked.add(m.id)) }

async function give(sign) {
  error.value = ''
  if (!picked.size) return (error.value = '점수를 받을 사람을 먼저 눌러 주세요.')
  busy.value = true
  try {
    await rpc('add_scores', { p_group: g.id, p_members: [...picked], p_points: sign * form.points, p_reason: form.reason })
    await g.refresh()
    showToast(`${picked.size}명에게 ${sign > 0 ? '+' : '-'}${form.points}점`)
    picked.clear(); form.reason = ''
  } catch (e) { error.value = e.message } finally { busy.value = false }
}
async function undo(batch) {
  try { await rpc('undo_scores', { p_group: g.id, p_batch: batch }); await g.refresh(); showToast('되돌렸어요') }
  catch (e) { showToast(e.message) }
}
// 점수가 바뀐 순간: 누가 얼마나 바뀌었는지 잠깐 띄우고 소리를 낸다
const delta = reactive({})
let prev = null
watch(() => g.members.map(m => `${m.id}:${g.score(m.id)}`).join(), () => {
  const now = Object.fromEntries(g.members.map(m => [m.id, g.score(m.id)]))
  if (prev) {
    let up = false, changed = false
    for (const id in now) {
      const d = now[id] - (prev[id] ?? 0)
      if (!d) continue
      changed = true; if (d > 0) up = true
      delta[id] = d
      setTimeout(() => { if (delta[id] === d) delete delta[id] }, 1600)
    }
    if (changed) up ? sfx.coin() : sfx.wrong()
    if (now[g.me.id] > (prev[g.me.id] ?? 0)) burst(document.querySelector('.rank-row.mine'), 35)
  }
  prev = now
}, { immediate: true })
const logText = l => `${l.member_ids.map(id => g.name(id)).join(', ')} ${l.points > 0 ? '+' : ''}${l.points}점`
const canUndo = l => g.me.is_host || l.by === g.me.id
</script>

<template>
  <main class="page">
    <h1 class="page-title">{{ g.event.name }} 점수판</h1>
    <p class="lead">{{ g.event.ended_at && !g.me.is_host ? '모임이 끝났어요. 최종 순위예요.' : canEdit ? '사람을 눌러서 고르고 아래에서 점수를 주세요.' : '점수는 방장이 줘요.' }}</p>

    <div class="box">
      <TransitionGroup tag="ul" name="rank" class="plain">
        <li v-for="r in ranking" :key="r.id">
          <button type="button" class="rank-row" :class="{ on: picked.has(r.id), mine: r.id === g.me.id }" :disabled="!canEdit" :aria-pressed="picked.has(r.id)" @click="toggle(r.id)">
            <span class="rank num" :class="{ first: hasScores && r.rank === 1 }">{{ hasScores ? r.rank : '-' }}</span>
            <span class="grow nm">{{ r.name }}</span>
            <span v-if="delta[r.id]" :key="delta[r.id] + ':' + r.total" class="delta num" :class="{ minus: delta[r.id] < 0 }">{{ delta[r.id] > 0 ? '+' : '' }}{{ delta[r.id] }}</span>
            <strong :key="r.total" class="num" :class="{ bump: delta[r.id] }">{{ r.total }}점</strong>
          </button>
        </li>
      </TransitionGroup>
    </div>

    <template v-if="canEdit">
      <div class="box stack" style="margin-top: 12px">
        <div class="row" style="flex-wrap: wrap">
          <van-button size="small" plain @click="pickAll">{{ picked.size === g.members.length ? '전체 해제' : '전체 선택' }}</van-button>
          <van-button v-for="(t, i) in lastTeams" :key="i" size="small" plain type="primary" @click="pickTeam(t)">{{ i + 1 }}팀 선택</van-button>
        </div>
        <van-cell-group inset style="border: 1.5px solid var(--line)">
          <van-cell title="점수" center><template #value><van-stepper v-model="form.points" min="1" max="100" integer /></template></van-cell>
          <van-field v-model="form.reason" label="메모 (선택)" placeholder="예: 퀴즈 3번, 볼링 승리" maxlength="40" />
        </van-cell-group>
        <p v-if="error" class="err" role="alert">{{ error }}</p>
        <div class="row">
          <van-button class="grow" plain type="danger" :disabled="busy" @click="give(-1)">{{ form.points }}점 빼기</van-button>
          <van-button class="grow" type="primary" :loading="busy" style="flex: 2" @click="give(1)">{{ picked.size ? `${picked.size}명에게 ` : '' }}{{ form.points }}점 주기</van-button>
        </div>
      </div>
    </template>

    <section v-if="g.scoreLog.length" class="section">
      <h2 class="section-title">최근 기록</h2>
      <div class="box">
        <ul class="plain">
          <li v-for="l in g.scoreLog" :key="l.batch" class="row">
            <div class="grow"><div style="font-size: 14.5px; font-weight: 600">{{ logText(l) }}</div><div class="sub" style="font-size: 13px">{{ [l.reason, g.name(l.by)].filter(Boolean).join(', ') }}</div></div>
            <van-button v-if="canUndo(l)" size="mini" plain @click="undo(l.batch)">되돌리기</van-button>
          </li>
        </ul>
      </div>
    </section>

    <section v-if="g.past.length" class="section">
      <h2 class="section-title">지난 모임</h2>
      <van-cell-group inset>
        <van-cell v-for="p in g.past" :key="p.id" :title="p.name" :label="p.scores.slice(0, 3).map((s, i) => `${i + 1}위 ${g.name(s.member_id)} ${s.total}점`).join(', ') || '점수 기록 없음'" :value="p.created_at.slice(0, 10)" />
      </van-cell-group>
    </section>
  </main>
</template>

<style scoped>
.rank-row { display: flex; align-items: center; gap: 12px; width: 100%; padding: 6px 8px; margin: -4px 0; border: 0; border-radius: 10px; background: transparent; font-size: 16px; color: var(--text); text-align: left; cursor: pointer; }
.rank-row:disabled { cursor: default; opacity: 1; }
.rank-row.on { background: var(--brand-soft); box-shadow: inset 0 0 0 1.5px var(--brand); }
.rank-row:focus-visible { outline: 3px solid var(--brand); outline-offset: 2px; }
.rank { width: 28px; height: 28px; border-radius: 50%; display: flex; align-items: center; justify-content: center; background: var(--bg); color: var(--sub); font-weight: 700; font-size: 14px; }
.rank.first { background: var(--brand); color: #fff; }
.nm { font-weight: 600; }
.rank-move { transition: transform 0.5s cubic-bezier(0.2, 0.8, 0.2, 1); }
.delta { color: #2f9e44; font-weight: 800; animation: float-up 1.5s ease-out both; }
.delta.minus { color: #e03131; }
@media (prefers-reduced-motion: reduce) { .rank-move { transition: none; } .delta { animation: none; } }
</style>
