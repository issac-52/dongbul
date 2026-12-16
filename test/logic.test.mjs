import assert from 'node:assert/strict'
import { derangement, teams, pickN, randInt, shuffle } from '../src/lib/random.js'
import { josa } from '../src/lib/josa.js'

const names = ['이삭','민수','준호','성민','지훈','동현','현우','태양','재영','상우']
for (let i = 0; i < 300; i++) { const d = derangement(names); assert.ok(d.every(x => x.from !== x.to)); assert.equal(new Set(d.map(x => x.to)).size, 10) }
const tm = teams(names, 2); assert.deepEqual(tm.map(t => t.length), [5, 5]); assert.equal(new Set(tm.flat()).size, 10)
assert.deepEqual(teams(names, 3).map(t => t.length), [4, 3, 3])
assert.equal(pickN(names, 3).length, 3); assert.equal(new Set(shuffle(names)).size, 10)
for (let i = 0; i < 1000; i++) assert.ok(randInt(6) < 6)
assert.equal(josa('민수', '이/가'), '민수가'); assert.equal(josa('성민', '이/가'), '성민이'); assert.equal(josa('신년회', '을/를'), '신년회를')

const { parseYouTube, parseTime, formatTime } = await import('../src/lib/youtube.js')
assert.deepEqual(parseYouTube('https://www.youtube.com/watch?v=dQw4w9WgXcQ'), { id: 'dQw4w9WgXcQ', start: null })
assert.deepEqual(parseYouTube('https://youtu.be/dQw4w9WgXcQ?si=abc&t=83'), { id: 'dQw4w9WgXcQ', start: 83 })
assert.deepEqual(parseYouTube('m.youtube.com/watch?v=dQw4w9WgXcQ&t=1m23s'), { id: 'dQw4w9WgXcQ', start: 83 })
assert.deepEqual(parseYouTube('https://music.youtube.com/watch?v=dQw4w9WgXcQ&list=x'), { id: 'dQw4w9WgXcQ', start: null })
assert.deepEqual(parseYouTube('https://www.youtube.com/shorts/dQw4w9WgXcQ'), { id: 'dQw4w9WgXcQ', start: null })
assert.deepEqual(parseYouTube(' dQw4w9WgXcQ '), { id: 'dQw4w9WgXcQ', start: null })
for (const bad of ['', '노래 제목', 'https://naver.com/watch?v=dQw4w9WgXcQ', 'https://youtube.com/watch?v=short', 'https://www.youtube.com/'])
  assert.equal(parseYouTube(bad), null)
assert.equal(parseTime('83'), 83); assert.equal(parseTime('1:23'), 83); assert.equal(parseTime('1:02:03'), 3723)
assert.equal(parseTime('1m23s'), 83); assert.equal(parseTime('45s'), 45); assert.equal(parseTime(''), null); assert.equal(parseTime('abc'), null)
assert.equal(formatTime(83), '1:23'); assert.equal(formatTime(5), '0:05')
console.log('계산 로직 테스트 통과')
