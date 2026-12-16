import { reactive, onMounted, onUnmounted } from 'vue'
import { rpc } from './api.js'

// 이 기기에서 들어간 모임 목록
const KEY = 'moim-groups'
export const savedGroups = () => { try { return JSON.parse(localStorage.getItem(KEY)) || [] } catch { return [] } }
export function rememberGroup(g) {
  const list = savedGroups().filter(x => x.id !== g.id)
  list.unshift(g)
  try { localStorage.setItem(KEY, JSON.stringify(list.slice(0, 8))) } catch {}
}
export function forgetGroup(id) {
  try { localStorage.setItem(KEY, JSON.stringify(savedGroups().filter(x => x.id !== id))) } catch {}
}

// 일정 간격으로 서버 상태를 다시 읽는다. 화면이 꺼져 있으면 쉬고, 다시 켜지면 바로 읽는다.
export function usePoll(fn, ms) {
  let timer = null, stopped = false, running = false
  const tick = async () => {
    if (stopped || running || document.hidden) return
    running = true
    try { await fn() } catch {} finally { running = false }
  }
  const onVis = () => { if (!document.hidden) tick() }
  onMounted(() => { tick(); timer = setInterval(tick, ms); document.addEventListener('visibilitychange', onVis) })
  onUnmounted(() => { stopped = true; clearInterval(timer); document.removeEventListener('visibilitychange', onVis) })
  return tick
}

export function createGroupStore(groupId) {
  const store = reactive({
    id: groupId, loaded: false, error: '', group: null, event: null, me: null, members: [], former: [], gifts: [], teams: [], teamLog: [],
    draws: [], scores: [], scoreLog: [], past: [], mafia: null, buzzerOpen: false, pollOpen: false, liarOn: false, photoOn: false, quizOn: false, songOn: false,
    score(id) { return store.scores.find(x => x.member_id === id)?.total ?? 0 },
    name(id) { return (store.members.find(m => m.id === id) ?? store.former.find(m => m.id === id))?.name ?? '?' },
    async refresh() {
      try {
        const s = await rpc('get_state', { p_group: groupId })
        Object.assign(store, { group: s.group, event: s.event, me: s.me, members: s.members, former: s.former ?? [], gifts: s.gifts, teams: s.teams, teamLog: s.team_log,
          draws: s.draws, scores: s.scores, scoreLog: s.score_log, past: s.past, mafia: s.mafia,
          buzzerOpen: s.buzzer_open, pollOpen: s.poll_open, liarOn: s.liar_on, photoOn: s.photo_on, quizOn: s.quiz_on, songOn: s.song_on, loaded: true, error: '' })
      } catch (e) { store.error = e.message; throw e }
    },
  })
  return store
}

export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true } catch {}
  const ta = document.createElement('textarea')
  ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0'
  document.body.appendChild(ta); ta.select()
  let ok = false
  try { ok = document.execCommand('copy') } catch {}
  ta.remove()
  return ok
}
