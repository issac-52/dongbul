// 화면 흐름 테스트: 가짜 서버 + 실제 브라우저 7개(폰 크기)로 모임 생성부터 마피아 한 판까지.
// 준비: npm run mock, VITE_MOCK_URL=http://localhost:8787 npm run dev
import { createRequire } from 'node:module'
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
const require = createRequire('/opt/npm-tools/node_modules/')
const { chromium } = require('playwright')

const BASE = process.env.BASE || 'http://localhost:5173/'
const SHOTS = process.env.SHOTS || '/tmp/shots'
mkdirSync(SHOTS, { recursive: true })
const names = ['이삭', '민수', '준호', '성민', '지훈', '동현', '현우']
const sleep = ms => new Promise(r => setTimeout(r, ms))
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome' })
const pages = []
const errors = []
for (const n of names) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true })
  const page = await ctx.newPage()
  page.on('pageerror', e => errors.push(`${n}: ${e.message}`))
  page.on('console', m => { if (m.type() === 'error' && !m.text().includes('Failed to load resource')) errors.push(`${n} console: ${m.text()}`) })
  pages.push(page)
}
const host = pages[0]
const shot = (page, name) => page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true })

// 1. 동불 만들기 (첫 모임: 송년회)
await host.goto(BASE)
await shot(host, '01-home')
await host.getByRole('tab', { name: '처음 만들기' }).click()
await host.getByPlaceholder('예: 송년회').fill('송년회')
await host.getByPlaceholder('친구들이 알아볼 이름').fill(names[0])
await host.getByPlaceholder('숫자 4자리').fill('1234')
await host.getByRole('button', { name: '동불 만들기' }).click()
await host.waitForSelector('.people')
const code = (await host.locator('.van-nav-bar .num').innerText()).replace(/\D/g, '')
const gid = host.url().split('/g/')[1]
assert.match(code, /^\d{5}$/)
await host.getByRole('heading', { name: '송년회' }).waitFor()

// 2. 나머지 입장 (초대 링크)
for (let i = 1; i < names.length; i++) {
  const p = pages[i]
  await p.goto(`${BASE}#/?code=${code}`)
  assert.equal(await p.getByPlaceholder('숫자 5자리').inputValue(), code)
  await p.getByPlaceholder('친구들이 알아볼 이름').fill(names[i])
  await p.getByPlaceholder('숫자 4자리').fill('000' + i)
  await p.getByRole('button', { name: '입장하기' }).click()
  await p.waitForSelector('.people')
}
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } }); const p = await ctx.newPage()
  await p.goto(`${BASE}#/?code=${code}`)
  await p.getByPlaceholder('친구들이 알아볼 이름').fill(names[2]); await p.getByPlaceholder('숫자 4자리').fill('9999')
  await p.getByRole('button', { name: '입장하기' }).click()
  await p.getByText('이미 있는 이름이에요').waitFor()
  await ctx.close()
}
await host.reload(); await host.waitForSelector('.people')
assert.equal(await host.locator('.person').count(), names.length)

// 3. 선물
for (let i = 0; i < 5; i++) {
  const p = pages[i]
  await p.goto(`${BASE}#/g/${gid}/gift`)
  await p.getByPlaceholder('예: 충전식 손난로').fill(`선물${i}`)
  if (i === 0) { await p.locator('input[type=file]').setInputFiles('/tmp/gift.jpg'); await p.locator('.thumb').waitFor() }
  await p.getByRole('button', { name: '선물 등록' }).click()
  await p.getByRole('button', { name: /고쳐서 저장|저장했어요/ }).waitFor()
}
await pages[5].goto(`${BASE}#/g/${gid}/gift`); await pages[5].getByText('공개 전이에요').waitFor()
assert.equal(await pages[5].getByText('선물0').count(), 0)
await host.goto(`${BASE}#/g/${gid}/host`)
await host.getByRole('switch', { name: '선물 목록 공개' }).click(); await host.getByText('누가 뭘 가져왔는지').waitFor()
await pages[5].locator('.gift-box').first().waitFor({ timeout: 8000 })
assert.equal(await pages[5].getByText('선물0').count(), 0)          // 상자를 열기 전에는 내용이 안 보인다
await pages[5].locator('.gift-box').first().click(); await pages[5].locator('.gift-card').first().waitFor()
await sleep(700)
if (await pages[5].locator('.viewer').count()) await pages[5].locator('.viewer').click()
await sleep(250); await shot(pages[5], '03-gift')
await pages[5].getByRole('button', { name: '모두 열기' }).click(); await pages[5].getByText('선물0').first().waitFor()
await pages[5].locator('.gift-card').nth(4).waitFor()
// 사진을 올린 선물은 카드에 사진이 보이고, 누르면 크게 뜬다
await pages[5].locator('.gift-photo').waitFor(); assert.equal(await pages[5].locator('.gift-photo').count(), 1)
await pages[5].locator('.gift-card.has-photo').click(); await pages[5].locator('.viewer img').waitFor()
const dims = await pages[5].locator('.viewer img').evaluate(i => [i.naturalWidth, i.naturalHeight]); assert.deepEqual(dims, [900, 675])
await sleep(700); await pages[5].screenshot({ path: `${SHOTS}/03b-gift-photo.png` })
await pages[5].locator('.viewer').click(); await sleep(200); assert.equal(await pages[5].locator('.viewer').count(), 0)
// 올린 사람이 다시 들어와도 미리 보기가 남아 있다
await pages[0].goto(`${BASE}#/g/${gid}/gift`); await pages[0].locator('.thumb').waitFor()

// 4. 뽑기 (팀 나누기 포함)
const dp = pages[2]
await dp.goto(`${BASE}#/g/${gid}/draw`)
await dp.getByPlaceholder('예: 설거지 당번').fill('설거지 당번')
await dp.getByRole('button', { name: '뽑기', exact: true }).click()
await dp.locator('[aria-live=polite]').waitFor()
for (const k of ['순서 정하기', '선물 배정', '숫자', '팀 나누기']) {
  await dp.getByRole('tab', { name: k, exact: true }).click(); await dp.getByRole('button', { name: '뽑기', exact: true }).click()
  await dp.locator('[aria-live=polite]').waitFor(); await sleep(150)
}
await sleep(300); await shot(dp, '04-draw')

// 5. 점수판
const np = pages[3]
await np.goto(`${BASE}#/g/${gid}/scores`); await np.getByText('점수는 방장이 줘요').waitFor()
assert.equal(await np.getByRole('button', { name: /점 주기/ }).count(), 0)
await host.goto(`${BASE}#/g/${gid}/scores`)
await host.getByRole('button', { name: /점 주기/ }).click(); await host.getByText('받을 사람을 먼저').waitFor()
await host.getByRole('button', { name: '1팀 선택' }).click()
const teamSize = await host.locator('.rank-row.on').count(); assert.ok(teamSize === 3 || teamSize === 4)
await host.locator('.van-stepper__plus').click(); await host.locator('.van-stepper__plus').click()
await host.getByPlaceholder('예: 퀴즈 3번').fill('볼링 승리')
await host.getByRole('button', { name: `${teamSize}명에게 3점 주기` }).click()
await host.getByText('볼링 승리').waitFor()
assert.equal(await host.locator('.rank-row strong', { hasText: '3점' }).count(), teamSize)
await host.locator('.rank-row', { hasText: names[6] }).click()
await host.getByRole('button', { name: '1명에게 3점 주기' }).click(); await sleep(600)
await host.getByRole('button', { name: '되돌리기' }).first().click(); await host.getByText('되돌렸어요').waitFor()
await sleep(400); await shot(host, '05-scores')
await host.goto(`${BASE}#/g/${gid}/host`); await host.getByRole('switch', { name: '누구나 점수 주기' }).click(); await host.getByText('모든 멤버가 점수를').waitFor()
await np.getByText('사람을 눌러서 고르고').waitFor({ timeout: 8000 })
await np.locator('.rank-row', { hasText: names[3] }).click(); await np.getByRole('button', { name: '1명에게 1점 주기' }).click()
await np.getByText('성민 +1점').waitFor()
await shot(host, '06-host')

// 6. 버저
for (const p of pages) await p.goto(`${BASE}#/g/${gid}/buzzer`)
await pages[1].getByText('버저 대기 중').waitFor()
assert.ok(await pages[1].locator('.buzzer').isDisabled())
await host.getByRole('button', { name: '버저 열기' }).click()
for (const i of [4, 2, 5]) { await pages[i].locator('.buzzer.live').waitFor(); await pages[i].locator('.buzzer').click(); await pages[i].locator('.buzzer.done').waitFor(); await sleep(250) }
await host.getByRole('heading', { name: '누른 순서' }).waitFor()
await host.locator('li', { hasText: names[4] }).getByRole('button', { name: '오답' }).click()
await host.locator('li', { hasText: names[2] }).getByRole('button', { name: /정답 \+1/ }).waitFor()
await shot(host, '07-buzzer-host'); await shot(pages[5], '08-buzzer-player')
await pages[5].getByText('3번째').waitFor()
await host.locator('li', { hasText: names[2] }).getByRole('button', { name: /정답 \+1/ }).click()
await host.getByText('버저 대기 중').waitFor()
await pages[2].getByText('정답! 준호 +1점').waitFor(); await sleep(300); await shot(pages[2], '08b-buzzer-winner')
await host.getByRole('button', { name: /다음 문제/ }).click()
await pages[4].locator('.buzzer.live').waitFor()
await host.getByRole('button', { name: '버저 닫기' }).click()
await np.goto(`${BASE}#/g/${gid}/scores`); await np.getByText('퀴즈 정답').waitFor()

// 7. 투표
const pp = pages[1]
await pp.goto(`${BASE}#/g/${gid}/poll`)
await pp.getByRole('button', { name: '좀비 사태 때 제일 먼저 죽을 사람' }).click()
await pp.getByRole('button', { name: '투표 열기' }).click()
for (const [i, t] of [[1, 0], [2, 0], [3, 4], [4, 0], [5, 4]]) {
  const p = pages[i]; if (i !== 1) await p.goto(`${BASE}#/g/${gid}/poll`)
  await p.getByRole('heading', { name: '좀비 사태 때' }).waitFor()
  await p.locator('.opts .opt', { hasText: names[t] }).click(); await p.locator('.opt[aria-pressed=true]').waitFor()
}
await pp.getByText('5/7명 투표함').waitFor(); await shot(pp, '09-poll-open')
assert.equal(await pages[3].getByRole('button', { name: '마감하고 결과 보기' }).count(), 0)
await pp.getByRole('button', { name: '마감하고 결과 보기' }).click()
await pages[3].getByText('3표').waitFor({ timeout: 8000 })
await pp.getByPlaceholder('예: 다음 모임 장소는?').fill('다음 모임 장소')
await pp.getByRole('radio', { name: '선택지' }).click()
await pp.locator('textarea').fill('부천\n인천\n홍대')
await pp.getByRole('switch', { name: '익명 투표' }).click()
await pp.getByRole('button', { name: '투표 열기' }).click()
await pages[3].locator('.opts .opt', { hasText: '인천' }).click()
await pp.locator('.opts .opt', { hasText: '부천' }).click(); await sleep(300)
await pp.getByRole('button', { name: '마감하고 결과 보기' }).click()
await pp.getByText('투표 결과').waitFor(); await pp.locator('.box', { hasText: '다음 모임 장소' }).getByText(names[3]).waitFor()
await shot(pp, '10-poll-results')

// 8. 마피아 한 판
for (const p of pages) await p.goto(`${BASE}#/g/${gid}/mafia`)
await host.getByRole('button', { name: '역할 나누고 시작' }).click()
for (const p of pages) await p.locator('.role-card').waitFor()
const roles = []
for (const p of pages) roles.push(await p.locator('.role-name').innerText())
console.log('역할:', roles.join(' '))
assert.equal(roles.filter(r => r === '마피아').length, 2)
assert.equal(roles.filter(r => r === '의사').length, 1); assert.equal(roles.filter(r => r === '경찰').length, 1)
// 꾹 누르기 전에는 앞면이 안 보인다
const mi = roles.indexOf('마피아')
await shot(pages[mi], '11-mafia-night')
await pages[mi].locator('.role-card').dispatchEvent('pointerdown'); await sleep(500)
assert.equal(await pages[mi].locator('.role-card.open').count(), 1)
await pages[mi].getByText('같은 편:').waitFor(); await shot(pages[mi], '12-mafia-card-open')
await pages[mi].locator('.role-card').dispatchEvent('pointerup')
assert.equal(await pages[roles.indexOf('시민')].getByText('같은 편:').count(), 0)
{
  const mafias = roles.map((r, i) => (r === '마피아' ? i : -1)).filter(i => i >= 0), [m1, m2] = mafias
  await pages[m1].locator('.box .opts .opt').first().click(); await pages[m1].getByRole('button', { name: '이 선택으로 확정' }).click()
  await pages[m2].locator('.opt .van-tag', { hasText: names[m1] }).waitFor({ timeout: 8000 })
  await pages[m2].getByText('마피아 2명 중 1명이 골랐어요').waitFor(); await shot(pages[m2], '12b-mafia-votes')
  await pages[m1].getByText('마피아 투표 현황').waitFor()
  assert.equal(await pages[roles.indexOf('시민')].locator('.opt .van-tag').count(), 0)
}

let ended = false, sawDay = false, sawVote = false
for (let step = 0; step < 150 && !ended; step++) {
  for (let i = 0; i < pages.length; i++) {
    const p = pages[i]
    const confirm = p.getByRole('button', { name: '이 선택으로 확정' })
    if (await confirm.count()) {
      const opts = p.locator('.box .opts .opt'); const n = await opts.count()
      if (n) { await opts.nth(Math.floor(Math.random() * n)).click(); await confirm.click().catch(() => {}) }
      if (await p.getByText('처형할 사람').count() && !sawVote) { sawVote = true; await shot(p, '14-mafia-vote') }
    }
  }
  const startVote = host.getByRole('button', { name: '토론 끝내고 투표 시작' })
  if (await startVote.count()) { if (!sawDay) { sawDay = true; await shot(host, '13-mafia-day') } await startVote.click().catch(() => {}) }
  ended = (await host.getByText(/이겼어요/).count()) > 0
  await sleep(500)
}
assert.ok(ended, '게임이 끝나야 한다'); assert.ok(sawDay)
await sleep(1800)
await shot(host, '15-mafia-ended')
console.log('결과:', await host.locator('.page-title').innerText())
for (const p of pages) assert.ok(await p.getByText(/이겼어요/).count() > 0)
assert.equal(await host.getByRole('button', { name: '역할 나누고 시작' }).count(), 1)
await host.goto(`${BASE}#/g/${gid}`); await host.waitForSelector('.people'); await sleep(300); await shot(host, '16-hub')

// 9. 모임 끝내기: 방장 말고는 못 바꾼다. 다시 열면 풀린다.
await host.goto(`${BASE}#/g/${gid}/host`)
await host.getByRole('button', { name: '모임 끝내기' }).click()
await host.getByRole('button', { name: '끝내기', exact: true }).click()
await host.getByText('방장인 나만 기록을 고칠 수 있어요').waitFor()
await np.goto(`${BASE}#/g/${gid}/gift`); await np.getByText('기록만 볼 수 있어요').waitFor()
await np.getByPlaceholder('예: 충전식 손난로').fill('늦은 선물'); await np.getByRole('button', { name: /고쳐서 저장|선물 등록/ }).click()
await np.getByText('끝난 모임이에요. 방장만 바꿀 수 있어요').waitFor()
await np.goto(`${BASE}#/g/${gid}/scores`); await np.getByText('최종 순위예요').waitFor()
assert.equal(await np.getByRole('button', { name: /점 주기/ }).count(), 0)
await shot(np, '16b-ended')
await host.getByRole('button', { name: '끝낸 모임 다시 열기' }).click(); await host.getByText('지금 열려 있는 모임이에요').waitFor()

// 10. 다음 모임 열기: 점수판이 비고 지난 모임에 기록이 남는다
await host.goto(`${BASE}#/g/${gid}/host`)
await host.getByPlaceholder('예: 신년회').fill('신년회')
await host.getByRole('button', { name: '새 모임 열기' }).click()
await host.getByRole('button', { name: '열기', exact: true }).click()
await host.getByRole('heading', { name: '신년회' }).waitFor()
await host.getByText('지난 모임').waitFor()
await np.goto(`${BASE}#/g/${gid}/scores`); await np.getByRole('heading', { name: '신년회 점수판' }).waitFor(); await np.locator('.van-cell', { hasText: '송년회' }).waitFor()
assert.equal(await np.locator('.rank-row strong', { hasText: /^0점$/ }).count(), names.length)
await shot(np, '17-scores-next-event')

await browser.close()
if (errors.length) { console.log('브라우저 오류:\n' + [...new Set(errors)].join('\n')); process.exit(1) }
console.log('화면 흐름 테스트 통과')
