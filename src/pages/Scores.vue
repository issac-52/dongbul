<script setup>
import { inject, reactive, ref, computed, watch } from 'vue'
import { sfx } from '../lib/sfx.js'
import { burst } from '../lib/fx.js'
import { showToast, showConfirmDialog } from 'vant'
import { teams as splitTeams } from '../lib/random.js'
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
const view = ref('person')
const teamCount = ref(2)
const teamRank = computed(() => [...g.teams].sort((a, b) => b.total - a.total))
const teamHasScore = computed(() => g.teams.some(t => t.total !== 0))
async function makeTeams() {
  if (g.teams.length) {
    try { await showConfirmDialog({ title: '팀 다시 짜기', message: '지금 팀과 팀 점수가 지워지고 새로 나뉘어요.', confirmButtonText: '다시 짜기', cancelButtonText: '취소' }) } catch { return }
  }
  const split = splitTeams(g.members, teamCount.value)
  try {
    await rpc('teams_set', { p_group: g.id, p_teams: split.map((t, i) => ({ name: `${i + 1}팀`, member_ids: t.map(m => m.id) })) })
    await g.refresh(); sfx.tada()
  } catch (e) { showToast(e.message) }
}
async function teamGive(t, sign) {
  try {
    await rpc('team_add_score', { p_group: g.id, p_team: t.id, p_points: sign * form.points, p_reason: form.reason })
    await g.refresh(); sign > 0 ? sfx.coin() : sfx.wrong()
    showToast(`${t.name} ${sign > 0 ? '+' : '-'}${form.points}점`); form.reason = ''
  } catch (e) { showToast(e.message) }
}
const rename = (t, name) => rpc('team_rename', { p_group: g.id, p_team: t.id, p_name: name }).then(() => g.refresh()).catch(e => showToast(e.message))
const teamUndo = id => rpc('team_undo_score', { p_group: g.id, p_id: id }).then(() => g.refresh()).then(() => showToast('되돌렸어요')).catch(e => showToast(e.message))
const teamName = id => g.teams.find(t => t.id === id)?.name ?? '?'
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
    <p class="lead">{{ g.event.ended_at && !g.me.is_host ? '모임이 끝났어요. 최종 순위예요.' : !canEdit ? '점수는 방장이 줘요.' : view === 'team' ? '팀마다 점수를 주거나 빼세요.' : '사람을 눌러서 고르고 아래에서 점수를 주세요.' }}</p>

    <van-tabs v-model:active="view" type="card" style="margin: 0 -16px 14px">
      <van-tab title="개인" name="person" />
      <van-tab :title="g.teams.length ? `팀 (${g.teams.length})` : '팀'" name="team" />
    </van-tabs>

    <template v-if="view === 'team'">
      <van-empty v-if="!g.teams.length" :description="g.me.is_host ? '아직 팀이 없어요. 아래에서 나눠 보세요.' : '아직 팀이 없어요. 방장이 팀을 짜면 여기에 나와요.'" />
      <div v-for="(t, i) in teamRank" :key="t.id" class="box">
        <div class="row">
          <span class="rank num" :class="{ first: teamHasScore && i === 0 }">{{ teamHasScore ? i + 1 : '-' }}</span>
          <input v-if="g.me.is_host" class="native-input grow team-name" :value="t.name" maxlength="12" :aria-label="`${t.name} 이름 바꾸기`" @change="rename(t, $event.target.value)" />
          <strong v-else class="grow team-name">{{ t.name }}</strong>
          <strong :key="t.total" class="num bump" style="font-size: 20px">{{ t.total }}점</strong>
        </div>
        <p class="sub" style="margin: 6px 0 0 40px">{{ t.member_ids.map(id => g.name(id)).join(', ') }}</p>
        <div v-if="canEdit" class="row" style="margin-top: 10px">
          <van-button class="grow" size="small" plain type="danger" @click="teamGive(t, -1)">{{ form.points }}점 빼기</van-button>
          <van-button class="grow" size="small" type="primary" style="flex: 2" @click="teamGive(t, 1)">{{ form.points }}점 주기</van-button>
        </div>
      </div>
      <van-cell-group v-if="canEdit && g.teams.length" inset style="margin-top: 12px">
        <van-cell title="한 번에 줄 점수" center><template #value><van-stepper v-model="form.points" min="1" max="100" integer /></template></van-cell>
        <van-field v-model="form.reason" label="메모 (선택)" placeholder="예: 볼링 승리" maxlength="40" />
      </van-cell-group>
      <section v-if="g.me.is_host" class="section">
        <h2 class="section-title">팀 짜기</h2>
        <van-cell-group inset>
          <van-cell title="팀 수" center><template #value><van-stepper v-model="teamCount" min="2" max="5" integer /></template></van-cell>
        </van-cell-group>
        <van-button block plain type="primary" style="margin-top: 12px" @click="makeTeams">{{ g.members.length }}명을 {{ teamCount }}팀으로 무작위로 나누기</van-button>
        <p class="sub" style="margin: 8px 4px 0">팀 이름은 눌러서 바꿀 수 있어요. 팀 점수는 개인 점수와 따로 쌓여요.</p>
      </section>
      <section v-if="g.teamLog.length" class="section">
        <h2 class="section-title">최근 팀 점수</h2>
        <div class="box"><ul class="plain">
          <li v-for="l in g.teamLog" :key="l.id" class="row">
            <div class="grow"><div style="font-size: 14.5px; font-weight: 600">{{ teamName(l.team_id) }} {{ l.points > 0 ? '+' : '' }}{{ l.points }}점</div><div class="sub" style="font-size: 13px">{{ [l.reason, g.name(l.by)].filter(Boolean).join(', ') }}</div></div>
            <van-button v-if="g.me.is_host || l.by === g.me.id" size="mini" plain @click="teamUndo(l.id)">되돌리기</van-button>
          </li>
        </ul></div>
      </section>
    </template>

    <template v-else>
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
          <van-button v-for="t in g.teams" :key="t.id" size="small" plain type="primary" @click="pickTeam(t.member_ids)">{{ t.name }} 선택</van-button>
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

    </template>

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
.team-name { font-size: 18px; font-weight: 800; }
input.team-name { border-bottom: 1.5px dashed var(--line); padding-bottom: 2px; }
.rank-move { transition: transform 0.5s cubic-bezier(0.2, 0.8, 0.2, 1); }
.delta { color: #2f9e44; font-weight: 800; animation: float-up 1.5s ease-out both; }
.delta.minus { color: #e03131; }
@media (prefers-reduced-motion: reduce) { .rank-move { transition: none; } .delta { animation: none; } }
</style>
