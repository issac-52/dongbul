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

// 선물: 한 사람이 여러 개, 방장이 하나씩 연다. 열리기 전에는 힌트만 보인다.
const PHOTO = 'data:image/jpeg;base64,' + 'A'.repeat(2000)
const g1 = await call(users[1], 'gift_add', { ...G, p_title: '충전식 손난로', p_hint: '겨울 필수', p_photo: PHOTO })
const g1b = await call(users[1], 'gift_add', { ...G, p_title: '즉석 복권', p_hint: '', p_photo: null })
const g2 = await call(users[2], 'gift_add', { ...G, p_title: '하이볼 잔', p_hint: '마시는 것', p_photo: null })
await rejects(call(users[1], 'gift_add', { ...G, p_title: ' ', p_hint: '', p_photo: null }), /이름을 적어/)
await rejects(call(users[1], 'gift_add', { ...G, p_title: 'x', p_hint: '', p_photo: 'javascript:alert(1)' }), /형식/)
st = await call(users[2], 'get_state', G)
assert.equal(st.gifts.length, 3); assert.equal(st.members.filter(m => m.has_gift).length, 2)
let seen = st.gifts.find(x => x.id === g1)
assert.equal(seen.title, null); assert.equal(seen.member_id, ids[1]); assert.equal(seen.hint, '겨울 필수'); assert.equal(seen.has_photo, false); assert.equal(seen.opened, false)
assert.equal(st.gifts.find(x => x.id === g2).title, '하이볼 잔'); assert.equal(JSON.stringify(st).includes('AAAA'), false)
await rejects(call(users[2], 'gift_photo', { p_gift: g1 }), /열리지 않은/)
assert.equal(await call(users[1], 'gift_photo', { p_gift: g1 }), PHOTO)
await rejects(call(users[2], 'gift_open', { p_gift: g1 }), /방장이 열어요/)
await rejects(call(users[2], 'gift_delete', { p_gift: g1 }), /내 선물만/)
await call(users[0], 'gift_open', { p_gift: g1 })
st = await call(users[5], 'get_state', G); seen = st.gifts.find(x => x.id === g1)
assert.equal(seen.title, '충전식 손난로'); assert.equal(seen.member_id, ids[1]); assert.equal(seen.has_photo, true); assert.equal(seen.opened, true)
assert.equal(st.gifts.find(x => x.id === g1b).title, null)
assert.equal(await call(users[5], 'gift_photo', { p_gift: g1 }), PHOTO)
await rejects(call(users[1], 'gift_delete', { p_gift: g1 }), /열리기 전/)
await call(users[1], 'gift_delete', { p_gift: g1b })
assert.equal((await call(users[5], 'get_state', G)).gifts.length, 2)

// 팀: 방장이 짜고, 팀 점수는 개인 점수와 따로 쌓인다
await rejects(call(users[1], 'teams_set', { ...G, p_teams: [] }), /방장만/)
await call(users[0], 'teams_set', { ...G, p_teams: [{ name: '', member_ids: ids.slice(0, 5) }, { name: '불알팀', member_ids: ids.slice(5) }] })
st = await call(users[3], 'get_state', G)
assert.deepEqual(st.teams.map(t => [t.name, t.member_ids.length, t.total]), [['1팀', 5, 0], ['불알팀', 5, 0]])
const [tA, tB] = st.teams.map(t => t.id)
await rejects(call(users[3], 'team_add_score', { ...G, p_team: tA, p_points: 5, p_reason: '' }), /방장만 점수/)
await call(users[0], 'team_add_score', { ...G, p_team: tA, p_points: 5, p_reason: '볼링' })
await call(users[0], 'team_add_score', { ...G, p_team: tB, p_points: 2, p_reason: '' })
await call(users[0], 'team_add_score', { ...G, p_team: tA, p_points: -1, p_reason: '' })
await call(users[0], 'team_rename', { ...G, p_team: tA, p_name: '동인천팀' })
st = await call(users[3], 'get_state', G)
assert.deepEqual(st.teams.map(t => [t.name, t.total]), [['동인천팀', 4], ['불알팀', 2]]); assert.equal(st.team_log.length, 3)
await call(users[0], 'team_undo_score', { ...G, p_id: st.team_log[0].id })
assert.equal((await call(users[3], 'get_state', G)).teams[0].total, 5)
await call(users[0], 'teams_set', { ...G, p_teams: [{ name: 'A', member_ids: ids.slice(0, 3) }, { name: 'B', member_ids: ids.slice(3, 6) }, { name: 'C', member_ids: ids.slice(6).concat(ids[0]) }] })
st = await call(users[3], 'get_state', G)
assert.deepEqual(st.teams.map(t => [t.name, t.member_ids.length, t.total]), [['A', 3, 0], ['B', 3, 0], ['C', 4, 0]]); assert.equal(st.team_log.length, 0)

// 라이어 게임: 제시어는 라이어에게 내려가지 않고, 라이어가 누군지는 끝나야 보인다
await rejects(call(users[1], 'liar_start', { ...G, p_members: ids, p_category: '음식', p_word: '떡볶이', p_liars: 1 }), /방장만/)
await rejects(call(users[0], 'liar_start', { ...G, p_members: ids, p_category: '음식', p_word: '떡볶이', p_liars: 5 }), /라이어 수/)
const lg = await call(users[0], 'liar_start', { ...G, p_members: ids, p_category: '음식', p_word: '떡볶이', p_liars: 2 })
const lviews = []; for (let i = 0; i < 10; i++) lviews.push(await call(users[i], 'liar_state', G))
const liars = lviews.map((v, i) => (v.me.is_liar ? i : -1)).filter(i => i >= 0)
assert.equal(liars.length, 2)
for (const [i, v] of lviews.entries()) { assert.equal(v.me.word, v.me.is_liar ? null : '떡볶이'); assert.equal(v.game.word, null); assert.equal(v.game.liar_ids, null); assert.equal(v.game.liar_count, 2) }
assert.ok(ids.includes(lviews[0].game.first_id)); assert.equal((await call(users[0], 'get_state', G)).liar_on, true)
await rejects(call(users[1], 'liar_vote', { p_game: lg, p_target: ids[2] }), /투표 시간이 아니/)
await rejects(call(users[1], 'liar_advance', { p_game: lg }), /방장만/)
await call(users[0], 'liar_advance', { p_game: lg })
await rejects(call(users[1], 'liar_vote', { p_game: lg, p_target: ids[1] }), /다른 참가자/)
for (let i = 0; i < 6; i++) await call(users[i], 'liar_vote', { p_game: lg, p_target: ids[liars[0] === i ? liars[1] : liars[0]] })
assert.equal((await call(users[3], 'liar_state', G)).game.voted, 6)
await call(users[0], 'liar_advance', { p_game: lg })
const lend = await call(users[7], 'liar_state', G)
assert.equal(lend.game.status, 'ended'); assert.equal(lend.game.word, '떡볶이'); assert.deepEqual([...lend.game.liar_ids].sort(), liars.map(i => ids[i]).sort())
assert.equal(lend.game.tally[0].target, ids[liars[0]]); assert.equal((await call(users[0], 'get_state', G)).liar_on, false)

// 사진 퀴즈: 사회자만 넣고 넘긴다. 아직 안 나온 사진은 못 읽고, 끝내면 사진이 지워진다.
await rejects(call(users[1], 'pq_create', { ...G, p_mc: ids[1] }), /방장만/)
const pq = await call(users[0], 'pq_create', { ...G, p_mc: ids[4] })
await rejects(call(users[2], 'pq_add', { p_quiz: pq, p_photo: PHOTO, p_answer: 'x' }), /사회자만/)
const items = []; for (const a of ['유재석', '강호동', '마리오']) items.push(await call(users[4], 'pq_add', { p_quiz: pq, p_photo: PHOTO + a.length, p_answer: a }))
await call(users[4], 'pq_edit', { p_item: items[2], p_answer: '루이지', p_remove: false })
let pv = await call(users[4], 'pq_state', G); assert.equal(pv.can_control, true); assert.deepEqual(pv.items.map(x => x.answer), ['유재석', '강호동', '루이지'])
pv = await call(users[2], 'pq_state', G); assert.equal(pv.can_control, false); assert.equal(pv.items, null); assert.equal(pv.quiz.total, 3); assert.equal(pv.item, null)
await rejects(call(users[2], 'pq_photo', { p_item: items[0] }), /아직 나오지 않은/)
await rejects(call(users[2], 'pq_control', { p_quiz: pq, p_action: 'next' }), /사회자만/)
await call(users[4], 'pq_control', { p_quiz: pq, p_action: 'start' })
assert.equal((await call(users[2], 'pq_state', G)).item, null)
await call(users[4], 'pq_control', { p_quiz: pq, p_action: 'next' })
pv = await call(users[2], 'pq_state', G); assert.equal(pv.quiz.current, 1); assert.equal(pv.item.answer, null)
assert.ok((await call(users[2], 'pq_photo', { p_item: pv.item.id })).startsWith('data:image/jpeg'))
const notYet = items.find(x => x !== pv.item.id); let blocked = 0
for (const x of items.filter(x => x !== pv.item.id)) await call(users[2], 'pq_photo', { p_item: x }).then(() => 0, () => blocked++)
assert.equal(blocked, 2)
assert.ok((await call(users[4], 'pq_state', G)).item.answer)
await call(users[0], 'pq_control', { p_quiz: pq, p_action: 'answer' })
assert.ok((await call(users[2], 'pq_state', G)).item.answer)
for (let i = 0; i < 5; i++) await call(users[4], 'pq_control', { p_quiz: pq, p_action: 'next' })
assert.equal((await call(users[2], 'pq_state', G)).quiz.current, 3); assert.equal((await call(users[0], 'get_state', G)).photo_on, true)
await call(users[4], 'pq_control', { p_quiz: pq, p_action: 'end' })
assert.equal((await call(users[2], 'pq_state', G)).quiz, null)
assert.equal((await db.query('select count(*)::int n from photo_quiz_items')).rows[0].n, 0); assert.equal((await call(users[0], 'get_state', G)).photo_on, false)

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
for (const [fn, args] of [['gift_add', { ...G, p_title: '늦은 선물', p_hint: '', p_photo: null }], ['add_draw', { ...G, p_kind: 'pick', p_title: 'x', p_result: {} }],
  ['add_scores', { ...G, p_members: [ids[4]], p_points: 1, p_reason: '' }], ['poll_create', { ...G, p_question: 'q', p_kind: 'member', p_options: null, p_anonymous: true }],
  ['gift_delete', { p_gift: g2 }]]) await rejects(call(users[fn === 'gift_delete' ? 2 : 4], fn, args), /끝난 모임/)
const sEnd = (await call(users[4], 'get_state', G)).scores.length
await call(users[0], 'add_scores', { ...G, p_members: [ids[4]], p_points: 7, p_reason: '방장 정정' })
const gHost = await call(users[0], 'gift_add', { ...G, p_title: '방장 선물', p_hint: '', p_photo: null })
assert.equal((await call(users[4], 'get_state', G)).scores.find(x => x.member_id === ids[4]).total >= 7, true)
await call(users[0], 'undo_scores', { ...G, p_batch: (await call(users[0], 'get_state', G)).score_log[0].batch })
assert.equal((await call(users[4], 'get_state', G)).scores.length, sEnd)
await rejects(call(users[4], 'reopen_event', G), /방장만/)
await call(users[0], 'reopen_event', G)
assert.equal((await call(users[4], 'get_state', G)).event.ended_at, null)
await call(users[4], 'add_draw', { ...G, p_kind: 'pick', p_title: '다시 열림', p_result: { names: ['x'] } })
await call(users[0], 'gift_delete', { p_gift: gHost })
await db.query(`delete from draws where title = '다시 열림'`)

// 동시 퀴즈: 공개 전에는 남의 답이 안 보이고, 공개하면 자동 채점된다. 사회자는 답을 못 낸다.
{
  await rejects(call(users[1], 'qz_create', { ...G, p_mc: ids[1] }), /방장만/)
  const qz = await call(users[0], 'qz_create', { ...G, p_mc: ids[6] })
  await rejects(call(users[2], 'qz_add', { p_quiz: qz, p_items: [{ text: 'x' }] }), /사회자만/)
  assert.equal(await call(users[6], 'qz_add', { p_quiz: qz, p_items: [
    { text: '500원 동전의 새는?', choices: ['학', '까치', '참새'], answer: '학', points: 2 }, { text: '  ' }, { text: '세계에서 가장 높은 산은?', answer: '에베레스트' }, { text: '말로 내는 문제' }] }), 3)
  let v = await call(users[6], 'qz_state', G); assert.equal(v.items.length, 3); assert.equal(v.items[0].points, 2); assert.equal(v.is_mc, true)
  await call(users[6], 'qz_remove', { p_question: v.items[2].id })
  assert.equal((await call(users[2], 'qz_state', G)).items, null)
  await rejects(call(users[2], 'qz_answer', { p_quiz: qz, p_answer: '학' }), /아직 문제가/)
  await call(users[6], 'qz_control', { p_quiz: qz, p_action: 'start' })
  await rejects(call(users[6], 'qz_answer', { p_quiz: qz, p_answer: '학' }), /사회자는 답을/)
  for (const [i, a] of [[1, '학'], [2, '까치'], [3, ' 학 '], [2, '참새']]) await call(users[i], 'qz_answer', { p_quiz: qz, p_answer: a })
  v = await call(users[4], 'qz_state', G)
  assert.equal(v.question.text, '500원 동전의 새는?'); assert.equal(v.question.answer, null); assert.equal(v.answers.length, 3); assert.equal(v.answers[0].answer, null); assert.equal(v.my_answer, null)
  assert.equal((await call(users[6], 'qz_state', G)).question.answer, '학'); assert.equal((await call(users[2], 'qz_state', G)).my_answer, '참새')
  await rejects(call(users[6], 'qz_control', { p_quiz: qz, p_action: 'score' }), /먼저 공개/)
  await rejects(call(users[2], 'qz_control', { p_quiz: qz, p_action: 'reveal' }), /사회자만/)
  await call(users[6], 'qz_control', { p_quiz: qz, p_action: 'reveal' })
  v = await call(users[4], 'qz_state', G); assert.equal(v.question.answer, '학')
  assert.deepEqual(Object.fromEntries(v.answers.map(a => [ids.indexOf(a.member_id), a.correct])), { 1: true, 2: false, 3: true })
  await rejects(call(users[2], 'qz_answer', { p_quiz: qz, p_answer: '학' }), /이미 정답이/)
  await call(users[6], 'qz_mark', { p_quiz: qz, p_member: ids[2], p_correct: true })
  const beforeQ = Object.fromEntries((await call(users[0], 'get_state', G)).scores.map(x => [x.member_id, x.total]))
  await call(users[6], 'qz_control', { p_quiz: qz, p_action: 'score' })
  await rejects(call(users[6], 'qz_control', { p_quiz: qz, p_action: 'score' }), /이미 점수/)
  await rejects(call(users[6], 'qz_mark', { p_quiz: qz, p_member: ids[2], p_correct: false }), /바꿀 수 없어요/)
  let stq = await call(users[0], 'get_state', G); assert.equal(stq.quiz_on, true); assert.equal(stq.score_log[0].reason, '퀴즈 1번'); assert.equal(stq.score_log[0].member_ids.length, 3)
  for (const i of [1, 2, 3]) assert.equal(stq.scores.find(x => x.member_id === ids[i]).total, (beforeQ[ids[i]] ?? 0) + 2)
  await call(users[0], 'undo_scores', { ...G, p_batch: stq.score_log[0].batch })
  await call(users[6], 'qz_control', { p_quiz: qz, p_action: 'next' })
  await call(users[1], 'qz_answer', { p_quiz: qz, p_answer: 'EVEREST' }); await call(users[3], 'qz_answer', { p_quiz: qz, p_answer: '에 베 레 스 트' })
  await call(users[6], 'qz_control', { p_quiz: qz, p_action: 'reveal' })
  v = await call(users[4], 'qz_state', G); assert.equal(v.quiz.current, 2)
  assert.deepEqual(Object.fromEntries(v.answers.map(a => [ids.indexOf(a.member_id), a.correct])), { 1: false, 3: true })
  // 넣어 둔 문제가 끝나면 말로 내는 문제로 이어진다. 사회자가 정답을 적어 두면 자동 채점된다.
  await call(users[6], 'qz_control', { p_quiz: qz, p_action: 'next' })
  v = await call(users[4], 'qz_state', G); assert.equal(v.quiz.current, 3); assert.equal(v.quiz.total, 3); assert.equal(v.question.text, ''); assert.equal(v.question.points, 1)
  await rejects(call(users[4], 'qz_set_answer', { p_quiz: qz, p_answer: '독도' }), /사회자만/)
  await call(users[6], 'qz_set_answer', { p_quiz: qz, p_answer: ' 독도 ' })
  assert.equal((await call(users[4], 'qz_state', G)).question.answer, null); assert.equal((await call(users[6], 'qz_state', G)).question.answer, '독도')
  await call(users[1], 'qz_answer', { p_quiz: qz, p_answer: '독 도' }); await call(users[2], 'qz_answer', { p_quiz: qz, p_answer: '울릉도' })
  await call(users[6], 'qz_control', { p_quiz: qz, p_action: 'reveal' })
  await rejects(call(users[6], 'qz_set_answer', { p_quiz: qz, p_answer: 'x' }), /공개하기 전/)
  v = await call(users[4], 'qz_state', G)
  assert.deepEqual(Object.fromEntries(v.answers.map(a => [ids.indexOf(a.member_id), a.correct])), { 1: true, 2: false })
  await call(users[0], 'qz_control', { p_quiz: qz, p_action: 'end' })
  assert.equal((await call(users[4], 'qz_state', G)).quiz, null); assert.equal((await db.query('select count(*)::int n from quiz_answers')).rows[0].n, 0)
  // 문제를 하나도 안 넣고 바로 시작할 수 있다
  const qz2 = await call(users[0], 'qz_create', { ...G, p_mc: ids[6] })
  await call(users[6], 'qz_control', { p_quiz: qz2, p_action: 'start' })
  v = await call(users[1], 'qz_state', G); assert.equal(v.quiz.status, 'playing'); assert.equal(v.quiz.current, 1); assert.equal(v.question.text, '')
  await call(users[1], 'qz_answer', { p_quiz: qz2, p_answer: '아무 답' })
  await call(users[6], 'qz_control', { p_quiz: qz2, p_action: 'reveal' })
  await call(users[6], 'qz_mark', { p_quiz: qz2, p_member: ids[1], p_correct: true })
  await call(users[6], 'qz_control', { p_quiz: qz2, p_action: 'next' })
  assert.equal((await call(users[1], 'qz_state', G)).quiz.current, 2)
  await call(users[6], 'qz_control', { p_quiz: qz2, p_action: 'end' })
}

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
assert.equal(st.gifts.length, 0); assert.equal(st.teams.length, 0); assert.equal(st.members.length, 10)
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

// 노래 퀴즈: 영상 주소와 구간은 사회자만 본다. 버저는 누른 순서대로, 사회자는 못 누른다.
{
  await rejects(call(users[1], 'sq_create', { ...G, p_mc: ids[1] }), /방장만/)
  const sq = await call(users[0], 'sq_create', { ...G, p_mc: ids[2] })
  assert.equal((await call(users[5], 'get_state', G)).song_on, true)
  await rejects(call(users[3], 'sq_add', { p_quiz: sq, p_video: 'dQw4w9WgXcQ', p_start: 10, p_dur: 5, p_answer: 'a' }), /사회자만/)
  await rejects(call(users[2], 'sq_add', { p_quiz: sq, p_video: 'https://x', p_start: 10, p_dur: 5, p_answer: 'a' }), /유튜브 주소/)
  await rejects(call(users[2], 'sq_control', { p_quiz: sq, p_action: 'start' }), /곡을 먼저/)
  const i1 = await call(users[2], 'sq_add', { p_quiz: sq, p_video: 'dQw4w9WgXcQ', p_start: 43, p_dur: 5, p_answer: '첫 곡' })
  await call(users[2], 'sq_add', { p_quiz: sq, p_video: 'aaaaaaaaaaa', p_start: -5, p_dur: 999, p_answer: '둘째 곡' })
  const i3 = await call(users[2], 'sq_add', { p_quiz: sq, p_video: 'bbbbbbbbbbb', p_start: 0, p_dur: 3, p_answer: '' })
  let v = await call(users[2], 'sq_state', G)
  assert.equal(v.items.length, 3); assert.equal(v.items[1].start_sec, 0); assert.equal(v.items[1].dur_sec, 60)
  assert.equal((await call(users[4], 'sq_state', G)).items, null)
  await call(users[2], 'sq_remove', { p_item: i3 })
  await rejects(call(users[4], 'sq_buzz', G), /진행 중이 아니/)
  await call(users[2], 'sq_control', { p_quiz: sq, p_action: 'start' })
  await rejects(call(users[2], 'sq_remove', { p_item: i1 }), /시작한 뒤/)
  v = await call(users[4], 'sq_state', G)
  assert.equal(v.quiz.current, 1); assert.equal(v.quiz.total, 2); assert.equal(v.item.video_id, null); assert.equal(v.item.answer, null); assert.equal(v.item.start_sec, null)
  v = await call(users[2], 'sq_state', G)
  assert.equal(v.item.video_id, 'dQw4w9WgXcQ'); assert.equal(v.item.start_sec, 43); assert.equal(v.item.answer, '첫 곡')
  await call(users[2], 'sq_control', { p_quiz: sq, p_action: 'play' })
  await rejects(call(users[2], 'sq_buzz', G), /사회자는/)
  await call(users[4], 'sq_buzz', G); await call(users[5], 'sq_buzz', G); await call(users[4], 'sq_buzz', G)
  v = await call(users[5], 'sq_state', G)
  assert.deepEqual(v.buzzes.map(b => b.member_id), [ids[4], ids[5]]); assert.equal(v.me_buzzed, true); assert.equal(v.quiz.plays, 1)
  await rejects(call(users[5], 'sq_wrong', { p_quiz: sq, p_member: ids[4] }), /사회자만/)
  await call(users[2], 'sq_wrong', { p_quiz: sq, p_member: ids[4] })
  assert.equal((await call(users[5], 'sq_state', G)).buzzes[0].wrong, true)
  await call(users[2], 'sq_control', { p_quiz: sq, p_action: 'answer' })
  assert.equal((await call(users[6], 'sq_state', G)).item.answer, '첫 곡')
  await rejects(call(users[6], 'sq_buzz', G), /이미 정답/)
  await rejects(call(users[0], 'sq_control', { p_quiz: sq, p_action: 'next' }), /사회자만/)
  assert.equal((await call(users[0], 'sq_state', G)).item.video_id, null)   // 방장도 사회자가 아니면 영상을 못 본다
  await call(users[2], 'sq_control', { p_quiz: sq, p_action: 'next' })
  v = await call(users[5], 'sq_state', G)
  assert.equal(v.quiz.current, 2); assert.equal(v.buzzes.length, 0); assert.equal(v.me_buzzed, false); assert.equal(v.quiz.answer_shown, false); assert.equal(v.quiz.plays, 0)
  await call(users[5], 'sq_buzz', G); await call(users[2], 'sq_control', { p_quiz: sq, p_action: 'clear' })
  assert.equal((await call(users[5], 'sq_state', G)).buzzes.length, 0)
  await call(users[2], 'sq_control', { p_quiz: sq, p_action: 'next' })
  assert.equal((await call(users[5], 'sq_state', G)).quiz.current, 2)
  await rejects(call(users[5], 'sq_control', { p_quiz: sq, p_action: 'end' }), /사회자만/)
  await call(users[0], 'sq_control', { p_quiz: sq, p_action: 'end' })        // 끝내기는 방장도 할 수 있다
  assert.equal((await call(users[5], 'sq_state', G)).quiz, null)
  assert.equal((await db.query('select count(*)::int n from song_quiz_items')).rows[0].n, 0)
}

// TV 화면: 코드만으로 관전 접속. 멤버 목록과 게임에는 끼지 않고, 숨겨진 정보는 못 본다.
{
  const tv = randomUUID()
  await rejects(call(tv, 'tv_join', { p_code: '00000x' }), /입장 코드/)
  const t = await call(tv, 'tv_join', { p_code: g.code })
  assert.equal((await call(tv, 'tv_join', { p_code: g.code })).member_id, t.member_id)
  let s = await call(tv, 'get_state', G)
  assert.equal(s.me.tv, true); assert.equal(s.members.some(m => m.id === t.member_id), false)
  const before = (await call(users[0], 'get_state', G)).members.length
  assert.equal(s.members.length, before)
  await rejects(call(users[0], 'mafia_start', { p_group: g.group_id, p_members: [ids[0], ids[1], ids[2], t.member_id], p_mafia: 1, p_doctor: false, p_police: false, p_discuss: 60 }), /4명 이상/)
  await rejects(call(users[0], 'pq_create', { ...G, p_mc: t.member_id }), /멤버 중에서/)
  const mg = await call(users[0], 'mafia_start', { p_group: g.group_id, p_members: ids, p_mafia: 2, p_doctor: true, p_police: true, p_discuss: 60 })
  const ms = await call(tv, 'mafia_state', G)
  assert.equal(ms.players.length, 10); assert.equal(ms.players.filter(p => p.role).length, 0); assert.equal(ms.mafia_picks, null)
  await call(users[0], 'mafia_abort', { p_game: mg })
  // 이미 멤버인 기기는 TV 주소로 들어와도 그 멤버 그대로
  assert.equal((await call(users[4], 'tv_join', { p_code: g.code })).member_id, ids[4])
  // TV로 쓰던 기기가 이름을 넣고 입장하면 관전 자리는 없어진다
  const j = await call(tv, 'join_group', { p_code: g.code, p_name: 'TV', p_pin: '1111' })
  assert.notEqual(j.member_id, t.member_id)
  s = await call(tv, 'get_state', G); assert.equal(s.me.tv, false); assert.equal(s.members.length, before + 1)
  assert.equal((await db.query('select count(*)::int n from members where tv')).rows[0].n, 0)
  for (let i = 0; i < 7; i++) await call(randomUUID(), 'tv_join', { p_code: g.code })
  assert.equal((await db.query('select count(*)::int n from members where tv')).rows[0].n, 5)
  ids.push(j.member_id); users.push(tv)
}

// 멤버 관리: 이름·비밀번호 바꾸기, 내보내기, 방장 넘기기
{
  await rejects(call(users[1], 'member_edit', { ...G, p_member: ids[2], p_name: '바꿈', p_pin: null }), /방장만/)
  await rejects(call(users[0], 'member_edit', { ...G, p_member: ids[2], p_name: names[1], p_pin: null }), /이미 있는 이름/)
  await rejects(call(users[0], 'member_edit', { ...G, p_member: ids[2], p_name: '  ', p_pin: null }), /이름을 입력/)
  await rejects(call(users[0], 'member_edit', { ...G, p_member: ids[2], p_name: null, p_pin: '12' }), /숫자 4자리/)
  await call(users[0], 'member_edit', { ...G, p_member: ids[2], p_name: '준호짱', p_pin: '7777' })
  await call(users[1], 'member_edit', { ...G, p_member: ids[1], p_name: '민수형', p_pin: null })      // 자기 이름은 누구나
  let s = await call(users[3], 'get_state', G)
  assert.equal(s.members.find(m => m.id === ids[2]).name, '준호짱'); assert.equal(s.members.find(m => m.id === ids[1]).name, '민수형')
  const dev = randomUUID()
  await rejects(call(dev, 'join_group', { p_code: g.code, p_name: '준호짱', p_pin: '0002' }), /이미 있는 이름/)
  assert.equal((await call(dev, 'join_group', { p_code: g.code, p_name: '준호짱', p_pin: '7777' })).member_id, ids[2]); users[2] = dev

  // 내보내기
  await call(users[0], 'new_event', { ...G, p_name: '관리 테스트' })
  await call(users[0], 'add_scores', { ...G, p_members: [ids[9], ids[8]], p_points: 3, p_reason: 't' })
  await call(users[9], 'gift_add', { ...G, p_title: '안 연 선물', p_hint: '', p_photo: null })
  await call(users[0], 'teams_set', { ...G, p_teams: [{ name: 'A', member_ids: [ids[9], ids[8]] }, { name: 'B', member_ids: [ids[7]] }] })
  await rejects(call(users[1], 'member_remove', { ...G, p_member: ids[9] }), /방장만/)
  await rejects(call(users[0], 'member_remove', { ...G, p_member: ids[0] }), /방장을 넘겨/)
  const n0 = s.members.length
  await call(users[0], 'member_remove', { ...G, p_member: ids[9] })
  await rejects(call(users[0], 'member_remove', { ...G, p_member: ids[9] }), /찾을 수 없/)
  await rejects(call(users[9], 'get_state', G), /멤버가 아니/)
  s = await call(users[0], 'get_state', G)
  assert.equal(s.members.length, n0 - 1); assert.equal(s.former.find(m => m.id === ids[9]).name, names[9])
  assert.equal(s.scores.find(x => x.member_id === ids[9]).total, 3)                      // 점수 기록은 남는다
  assert.equal(s.gifts.length, 0); assert.deepEqual(s.teams[0].member_ids, [ids[8]])
  await rejects(call(users[0], 'add_scores', { ...G, p_members: [ids[9]], p_points: 1, p_reason: '' }), /./)
  await rejects(call(users[0], 'qz_create', { ...G, p_mc: ids[9] }), /멤버 중에서/)
  // 같은 이름으로 새로 들어올 수 있고, 내보내진 기기도 새 멤버로 다시 들어올 수 있다
  const again = await call(users[9], 'join_group', { p_code: g.code, p_name: names[9], p_pin: '4321' })
  assert.notEqual(again.member_id, ids[9])
  s = await call(users[9], 'get_state', G); assert.equal(s.members.length, n0); assert.equal(s.me.id, again.member_id)

  // 방장 넘기기
  await rejects(call(users[1], 'host_transfer', { ...G, p_member: ids[1] }), /방장만/)
  await rejects(call(users[0], 'host_transfer', { ...G, p_member: ids[9] }), /찾을 수 없/)
  await call(users[0], 'host_transfer', { ...G, p_member: ids[1] })
  assert.equal((await call(users[1], 'get_state', G)).me.is_host, true); assert.equal((await call(users[0], 'get_state', G)).me.is_host, false)
  await rejects(call(users[0], 'end_event', G), /방장만/)
  await call(users[1], 'member_remove', { ...G, p_member: ids[0] })                       // 예전 방장도 내보낼 수 있다
  await rejects(call(users[0], 'get_state', G), /멤버가 아니/)
}
console.log('DB 테스트 통과. 60판 결과:', wins)
