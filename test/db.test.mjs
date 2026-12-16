import { makeDb } from './pg.mjs'
import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'

const { db, call } = await makeDb()
const rejects = async (p, re) => { try { await p } catch (e) { assert.match(e.message, re); return } assert.fail('should have failed: ' + re) }
const names = ['이삭','민수','준호','성민','지훈','동현','현우','태양','재영','상우']
const users = names.map(() => randomUUID())

// 크루 만들기와 입장
const g = await call(users[0], 'create_group', { p_name: '동불', p_event: '송년회', p_host_name: names[0], p_pin: '1234' })
assert.match(g.code, /^\d{5}$/)
const ids = [g.member_id]
for (let i = 1; i < 10; i++) ids.push((await call(users[i], 'join_group', { p_code: g.code, p_name: names[i], p_pin: '000' + i })).member_id)
await rejects(call(randomUUID(), 'join_group', { p_code: g.code, p_name: names[3], p_pin: '9999' }), /이미 있는 이름/)
await rejects(call(randomUUID(), 'join_group', { p_code: '99999x', p_name: 'x', p_pin: '1111' }), /입장 코드/)
const newDevice = randomUUID()
const rj = await call(newDevice, 'join_group', { p_code: g.code, p_name: names[3], p_pin: '0003' })
assert.equal(rj.member_id, ids[3]); users[3] = newDevice
await rejects(call(randomUUID(), 'get_state', { p_group: g.group_id }), /멤버가 아니/)
const G = { p_group: g.group_id }
let st = await call(users[1], 'get_state', G)
assert.equal(st.members.length, 10); assert.equal(st.event.name, '송년회'); assert.equal(st.group.name, '동불'); assert.equal(st.me.is_host, false)

// 선물: 공개 전에는 본인 것만
await call(users[1], 'set_gift', { ...G, p_title: '충전식 손난로', p_hint: '겨울 필수' })
await call(users[2], 'set_gift', { ...G, p_title: '즉석 복권', p_hint: '' })
st = await call(users[2], 'get_state', G)
assert.equal(st.gifts, null); assert.equal(st.my_gift.title, '즉석 복권')
assert.equal(st.members.filter(m => m.has_gift).length, 2)
const PHOTO = 'data:image/jpeg;base64,' + 'A'.repeat(2000)
await rejects(call(users[5], 'set_gift_photo', { ...G, p_photo: PHOTO }), /먼저 등록/)
await rejects(call(users[1], 'set_gift_photo', { ...G, p_photo: 'javascript:alert(1)' }), /형식/)
await rejects(call(users[1], 'set_gift_photo', { ...G, p_photo: 'data:image/jpeg;base64,' + 'A'.repeat(800000) }), /너무 커요/)
await call(users[1], 'set_gift_photo', { ...G, p_photo: PHOTO })
st = await call(users[1], 'get_state', G); assert.equal(st.my_gift.has_photo, true); assert.equal(JSON.stringify(st).includes('AAAA'), false)
assert.equal(await call(users[1], 'get_gift_photo', { ...G, p_member: ids[1] }), PHOTO)
await rejects(call(users[2], 'get_gift_photo', { ...G, p_member: ids[1] }), /공개 전/)
await rejects(call(users[2], 'set_event_flag', { ...G, p_what: 'gifts', p_value: true }), /방장만/)
await call(users[0], 'set_event_flag', { ...G, p_what: 'gifts', p_value: true })
st = await call(users[5], 'get_state', G); assert.equal(st.gifts.length, 2)
assert.equal(st.gifts.find(x => x.member_id === ids[1]).has_photo, true); assert.equal(st.gifts.find(x => x.member_id === ids[2]).has_photo, false)
assert.equal(await call(users[5], 'get_gift_photo', { ...G, p_member: ids[1] }), PHOTO)
assert.equal(await call(users[5], 'get_gift_photo', { ...G, p_member: ids[2] }), null)
await call(users[1], 'set_gift_photo', { ...G, p_photo: null }); assert.equal(await call(users[5], 'get_gift_photo', { ...G, p_member: ids[1] }), null)

// 뽑기
await call(users[4], 'add_draw', { ...G, p_kind: 'pick', p_title: '설거지 당번', p_result: { names: ['민수'] } })
assert.equal((await call(users[0], 'get_state', G)).draws[0].title, '설거지 당번')

// 점수판
await rejects(call(users[1], 'add_scores', { ...G, p_members: [ids[1]], p_points: 100, p_reason: '셀프' }), /방장만 점수/)
await rejects(call(users[0], 'add_scores', { ...G, p_members: [], p_points: 1, p_reason: '' }), /받을 사람/)
await rejects(call(users[0], 'add_scores', { ...G, p_members: [ids[1]], p_points: 0, p_reason: '' }), /0이 아닌/)
const b1 = await call(users[0], 'add_scores', { ...G, p_members: ids.slice(0, 5), p_points: 3, p_reason: '1라운드 팀 승리' })
await call(users[0], 'add_scores', { ...G, p_members: [ids[2]], p_points: 2, p_reason: '' })
await call(users[0], 'add_scores', { ...G, p_members: [ids[0]], p_points: -1, p_reason: '반칙' })
st = await call(users[7], 'get_state', G)
const total = id => st.scores.find(x => x.member_id === id)?.total ?? 0
assert.equal(total(ids[2]), 5); assert.equal(total(ids[0]), 2); assert.equal(total(ids[9]), 0)
assert.equal(st.score_log.length, 3); assert.equal(st.score_log[0].reason, '반칙'); assert.equal(st.score_log[2].member_ids.length, 5)
await rejects(call(users[3], 'undo_scores', { ...G, p_batch: b1 }), /되돌릴 수 없는/)
await call(users[0], 'set_event_flag', { ...G, p_what: 'scores_open', p_value: true })
const b2 = await call(users[3], 'add_scores', { ...G, p_members: [ids[3]], p_points: 1, p_reason: '' })
await call(users[3], 'undo_scores', { ...G, p_batch: b2 })
await call(users[0], 'undo_scores', { ...G, p_batch: b1 })
st = await call(users[7], 'get_state', G)
assert.equal(total(ids[2]), 2); assert.equal(total(ids[3]), 0); assert.equal(st.score_log.length, 2)

// 버저
await rejects(call(users[2], 'buzz', G), /닫혀/)
await rejects(call(users[2], 'buzzer_open', G), /방장만/)
assert.equal((await call(users[2], 'buzzer_state', G)).round, null)
await call(users[0], 'buzzer_open', G)
assert.equal((await call(users[2], 'get_state', G)).buzzer_open, true)
for (const i of [4, 2, 7]) await call(users[i], 'buzz', G)
await call(users[4], 'buzz', G)
let bz = await call(users[2], 'buzzer_state', G)
assert.deepEqual(bz.buzzes.map(b => b.member_id), [ids[4], ids[2], ids[7]]); assert.equal(bz.buzzes[0].ms, 0); assert.ok(bz.buzzes[2].ms >= bz.buzzes[1].ms)
assert.equal(bz.me_buzzed, true); assert.equal(bz.is_host, false)
await call(users[0], 'buzzer_wrong', { ...G, p_member: ids[4] })
bz = await call(users[0], 'buzzer_state', G); assert.equal(bz.buzzes[0].wrong, true); assert.equal(bz.buzzes[1].wrong, false)
await call(users[0], 'buzzer_open', G)
bz = await call(users[4], 'buzzer_state', G); assert.equal(bz.buzzes.length, 0); assert.equal(bz.me_buzzed, false)
await call(users[4], 'buzz', G)
await rejects(call(users[4], 'buzzer_correct', { ...G, p_member: ids[4], p_points: 2 }), /방장만/)
await rejects(call(users[0], 'buzzer_correct', { ...G, p_member: ids[6], p_points: 2 }), /누른 사람만/)
const before = (await call(users[0], 'get_state', G)).scores.find(x => x.member_id === ids[4])?.total ?? 0
await call(users[0], 'buzzer_correct', { ...G, p_member: ids[4], p_points: 2 })
bz = await call(users[1], 'buzzer_state', G); assert.equal(bz.round.status, 'closed'); assert.equal(bz.round.winner, ids[4]); assert.equal(bz.round.win_points, 2)
st = await call(users[0], 'get_state', G); assert.equal(st.scores.find(x => x.member_id === ids[4]).total, before + 2); assert.equal(st.score_log[0].reason, '퀴즈 정답')
await call(users[0], 'undo_scores', { ...G, p_batch: st.score_log[0].batch })
await rejects(call(users[4], 'buzz', G), /닫혀/); await rejects(call(users[0], 'buzzer_correct', { ...G, p_member: ids[4], p_points: 1 }), /닫혀/)

// 투표
await rejects(call(users[1], 'poll_create', { ...G, p_question: '야식', p_kind: 'options', p_options: ['치킨'], p_anonymous: true }), /2개 이상/)
const p1 = await call(users[1], 'poll_create', { ...G, p_question: '야식은?', p_kind: 'options', p_options: ['치킨', ' 피자 ', '치킨', '족발'], p_anonymous: false })
let ps = await call(users[2], 'poll_state', G)
assert.deepEqual(ps.polls[0].options, ['치킨', '피자', '족발']); assert.equal(ps.polls[0].results, null)
await rejects(call(users[2], 'poll_vote', { p_poll: p1, p_choice: '라면' }), /선택지 중/)
for (const [i, c] of [[2, '피자'], [3, '치킨'], [4, '피자'], [5, '피자'], [2, '치킨']]) await call(users[i], 'poll_vote', { p_poll: p1, p_choice: c })
ps = await call(users[2], 'poll_state', G)
assert.equal(ps.polls[0].voted, 4); assert.equal(ps.polls[0].my_choice, '치킨'); assert.equal(ps.polls[0].results, null)
await rejects(call(users[5], 'poll_close', { p_poll: p1 }), /연 사람이나 방장/)
await call(users[1], 'poll_close', { p_poll: p1 })
ps = await call(users[9], 'poll_state', G)
assert.deepEqual(ps.polls[0].results.map(r => [r.choice, r.count]), [['치킨', 2], ['피자', 2]]); assert.equal(ps.polls[0].results[0].voters.length, 2)
await rejects(call(users[6], 'poll_vote', { p_poll: p1, p_choice: '족발' }), /마감/)
const p2 = await call(users[4], 'poll_create', { ...G, p_question: '좀비 사태 때 제일 먼저 죽을 사람', p_kind: 'member', p_options: null, p_anonymous: true })
await rejects(call(users[4], 'poll_vote', { p_poll: p2, p_choice: 'nobody' }), /멤버 중/)
await call(users[4], 'poll_vote', { p_poll: p2, p_choice: ids[1] }); await call(users[5], 'poll_vote', { p_poll: p2, p_choice: ids[1] })
await call(users[0], 'poll_close', { p_poll: p2 })
ps = await call(users[4], 'poll_state', G)
assert.equal(ps.polls.length, 2); assert.equal(ps.polls[0].results[0].choice, ids[1]); assert.equal(ps.polls[0].results[0].voters, null)
await rejects(call(randomUUID(), 'poll_vote', { p_poll: p2, p_choice: ids[1] }), /멤버가 아니/)

// 모임 끝내기: 방장 말고는 아무것도 못 바꾼다. 다시 열면 풀린다.
await call(users[0], 'buzzer_open', G)
const pOpen = await call(users[3], 'poll_create', { ...G, p_question: '끝나기 전 투표', p_kind: 'member', p_options: null, p_anonymous: true })
await call(users[0], 'mafia_start', { ...G, p_members: ids, p_mafia: 2, p_doctor: true, p_police: true, p_discuss: 60 })
await rejects(call(users[4], 'end_event', G), /방장만/)
await call(users[0], 'end_event', G)
st = await call(users[4], 'get_state', G)
assert.ok(st.event.ended_at); assert.equal(st.buzzer_open, false); assert.equal(st.poll_open, false); assert.equal(st.mafia.status, 'ended')
for (const [fn, args] of [['set_gift', { ...G, p_title: '늦은 선물', p_hint: '' }], ['add_draw', { ...G, p_kind: 'pick', p_title: 'x', p_result: {} }],
  ['add_scores', { ...G, p_members: [ids[4]], p_points: 1, p_reason: '' }], ['poll_create', { ...G, p_question: 'q', p_kind: 'member', p_options: null, p_anonymous: true }],
  ['set_gift', { ...G, p_title: '', p_hint: '' }]]) {
  if (fn === 'set_gift' && args.p_title === '') { await call(users[2], 'set_gift', { ...args }).then(() => assert.fail('삭제가 막혀야 한다'), e => assert.match(e.message, /끝난 모임/)); continue }
  await rejects(call(users[4], fn, args), /끝난 모임/)
}
const sEnd = (await call(users[4], 'get_state', G)).scores.length
await call(users[0], 'add_scores', { ...G, p_members: [ids[4]], p_points: 7, p_reason: '방장 정정' })
await call(users[0], 'set_gift', { ...G, p_title: '방장 선물', p_hint: '' })
assert.equal((await call(users[4], 'get_state', G)).scores.find(x => x.member_id === ids[4]).total >= 7, true)
await call(users[0], 'undo_scores', { ...G, p_batch: (await call(users[0], 'get_state', G)).score_log[0].batch })
assert.equal((await call(users[4], 'get_state', G)).scores.length, sEnd)
await rejects(call(users[4], 'reopen_event', G), /방장만/)
await call(users[0], 'reopen_event', G)
assert.equal((await call(users[4], 'get_state', G)).event.ended_at, null)
await call(users[4], 'add_draw', { ...G, p_kind: 'pick', p_title: '다시 열림', p_result: { names: ['x'] } })
await call(users[0], 'set_gift', { ...G, p_title: '', p_hint: '' })
await db.query(`delete from draws where title = '다시 열림'`)

// 멤버 미리 넣기: 빈자리를 만들고, 같은 이름과 비밀번호로 입장하면 이어받는다
{
  const h = randomUUID(), f = randomUUID()
  const c = await call(h, 'create_group', { p_name: '동불', p_event: '테스트', p_host_name: '방장', p_pin: '1111' })
  const C = { p_group: c.group_id }
  assert.equal(await call(h, 'seed_members', { ...C, p_names: ['친구1', ' 친구2 ', '', '친구1', '방장'], p_pin: '0000' }), 2)
  let s2 = await call(h, 'get_state', C); assert.deepEqual(s2.members.map(m => m.name), ['방장', '친구1', '친구2'])
  await call(h, 'add_scores', { ...C, p_members: s2.members.map(m => m.id), p_points: 1, p_reason: '' })
  await rejects(call(f, 'join_group', { p_code: c.code, p_name: '친구1', p_pin: '9999' }), /이미 있는 이름/)
  const j = await call(f, 'join_group', { p_code: c.code, p_name: '친구1', p_pin: '0000' })
  assert.equal(j.member_id, s2.members[1].id); assert.equal((await call(f, 'get_state', C)).me.name, '친구1')
  await rejects(call(f, 'seed_members', { ...C, p_names: ['x'], p_pin: '0000' }), /방장만/)
}

// 다음 모임 회차: 선물, 점수, 뽑기는 새로 시작하고 지난 점수는 기록으로 남는다
await rejects(call(users[1], 'new_event', { ...G, p_name: '신년회' }), /방장만/)
await call(users[0], 'new_event', { ...G, p_name: '신년회' })
st = await call(users[2], 'get_state', G)
assert.equal(st.event.name, '신년회'); assert.equal(st.scores.length, 0); assert.equal(st.draws.length, 0)
assert.equal(st.my_gift, null); assert.equal(st.gifts, null); assert.equal(st.members.length, 10)
assert.equal(st.past.length, 1); assert.equal(st.past[0].name, '송년회'); assert.equal(st.past[0].scores[0].total, 2)
assert.equal((await call(users[2], 'poll_state', G)).polls.length, 0)
await rejects(call(users[3], 'add_scores', { ...G, p_members: [ids[3]], p_points: 1, p_reason: '' }), /방장만 점수/)

// 내부 함수는 직접 못 부른다
const priv = await db.query(`select has_function_privilege('authenticated', 'public._mafia_resolve(uuid)', 'execute') x`)
assert.equal((await db.query(`select has_function_privilege('authenticated', 'public._poll_json(public.polls, uuid)', 'execute') x`)).rows[0].x, false)
assert.equal(priv.rows[0].x, false)

// 마피아: 무작위로 여러 판 끝까지
const rnd = a => a[Math.floor(Math.random() * a.length)]
await rejects(call(users[1], 'mafia_start', { p_group: g.group_id, p_members: ids, p_mafia: 2, p_doctor: true, p_police: true, p_discuss: 60 }), /방장만/)
await rejects(call(users[0], 'mafia_start', { p_group: g.group_id, p_members: ids, p_mafia: 5, p_doctor: true, p_police: true, p_discuss: 60 }), /마피아 수/)
const wins = { mafia: 0, citizen: 0 }
for (let gameNo = 0; gameNo < 60; gameNo++) {
  const n = 4 + (gameNo % 7), part = ids.slice(0, n), nm = n >= 8 ? 2 : 1
  const gid = await call(users[0], 'mafia_start', { p_group: g.group_id, p_members: part, p_mafia: nm, p_doctor: n >= 5, p_police: n >= 6, p_discuss: 60 })
  const view = i => call(users[i], 'mafia_state', { p_group: g.group_id })
  // 역할 가시성
  const roles = {}
  for (let i = 0; i < n; i++) { const v = await view(i); roles[ids[i]] = v.me.role
    const seen = v.players.filter(p => p.role).map(p => p.id)
    if (v.me.role === 'mafia') assert.equal(seen.length, nm); else assert.deepEqual(seen, [ids[i]])
    assert.equal(v.mafia_picks === null, v.me.role !== 'mafia') }
  assert.equal(Object.values(roles).filter(r => r === 'mafia').length, nm)
  if (n < 10) { const out = await view(9); assert.equal(out.me.in_game, false); assert.equal(out.players.filter(p => p.role).length, 0) }
  let guard = 0
  for (;;) {
    assert.ok(guard++ < 40)
    let s = await view(0)
    if (s.game.status === 'ended') break
    const alive = s.players.filter(p => p.alive).map(p => p.id)
    if (s.game.status === 'night') {
      const stopEarly = Math.random() < 0.15
      for (const id of alive) {
        const i = ids.indexOf(id), role = roles[id]
        let cand = alive.filter(x => role === 'doctor' || x !== id).filter(x => !(role === 'mafia' && roles[x] === 'mafia'))
        const cur = await view(i); if (cur.game.status !== 'night') break
        if (stopEarly && id === alive[alive.length - 1]) break
        const r = await call(users[i], 'mafia_act', { p_game: gid, p_target: rnd(cand) })
        if (role === 'police') { assert.equal(typeof r.is_mafia, 'boolean')
          const again = await view(i); if (again.game.status === 'night') await rejects(call(users[i], 'mafia_act', { p_game: gid, p_target: rnd(cand) }), /이미 조사/) }
      }
      s = await view(0)
      if (s.game.status === 'night') { await rejects(call(users[1], 'mafia_force', { p_game: gid }), /방장만/); await call(users[0], 'mafia_force', { p_game: gid }) }
      s = await view(0); assert.notEqual(s.game.status, 'night')
      const ev = s.game.events.at(-1); assert.equal(ev.type, 'night')
      if (ev.killed) assert.equal(s.players.find(p => p.id === ev.killed).alive, false)
    } else if (s.game.status === 'day') {
      const nonHost = ids.indexOf(alive.find(x => x !== ids[0]) ?? ids[1])
      await rejects(call(users[nonHost], 'mafia_start_vote', { p_game: gid }), /토론 시간/)
      await rejects(call(users[0], 'mafia_act', { p_game: gid, p_target: alive[0] }), /선택하는 시간이 아니|탈락/)
      if (Math.random() < 0.5) { await db.query(`update mafia_games set phase_ends_at = now() - interval '1 second' where id = $1`, [gid]); await call(users[nonHost], 'mafia_start_vote', { p_game: gid }) }
      else await call(users[0], 'mafia_start_vote', { p_game: gid })
    } else if (s.game.status === 'vote') {
      const dead = s.players.find(p => !p.alive)
      if (dead) await rejects(call(users[ids.indexOf(dead.id)], 'mafia_act', { p_game: gid, p_target: alive[0] }), /탈락/)
      for (const id of alive) {
        const cur = await view(0); if (cur.game.status !== 'vote') break
        await call(users[ids.indexOf(id)], 'mafia_act', { p_game: gid, p_target: Math.random() < 0.2 ? null : rnd(alive) })
      }
      s = await view(0); assert.notEqual(s.game.status, 'vote')
      const ev = s.game.events.at(-1); assert.equal(ev.type, 'vote')
      if (ev.executed) { assert.equal(ev.was_mafia, roles[ev.executed] === 'mafia'); assert.ok(ev.tally[0].count > ev.abstain); assert.ok(!ev.tally[1] || ev.tally[1].count < ev.tally[0].count) }
    }
  }
  const end = await view(n - 1)
  assert.ok(['mafia', 'citizen'].includes(end.game.winner)); wins[end.game.winner]++
  assert.equal(end.players.filter(p => p.role).length, n)
  const am = end.players.filter(p => p.alive && p.role === 'mafia').length, ac = end.players.filter(p => p.alive && p.role !== 'mafia').length
  if (end.game.winner === 'citizen') assert.equal(am, 0); else assert.ok(am >= ac && am > 0)
}
// 중단
const gid = await call(users[0], 'mafia_start', { p_group: g.group_id, p_members: ids, p_mafia: 2, p_doctor: true, p_police: true, p_discuss: 60 })
await call(users[0], 'mafia_abort', { p_game: gid })
assert.equal((await call(users[3], 'mafia_state', { p_group: g.group_id })).game.winner, 'aborted')
console.log('DB 테스트 통과. 60판 결과:', wins)
