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
  await ctx.route(/youtube\.com/, r => r.abort())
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
// 2b. TV 화면: 코드만으로 들어오고 멤버 수에는 안 잡힌다
const tvCtx = await browser.newContext({ viewport: { width: 1280, height: 720 } })
const tv = await tvCtx.newPage()
tv.on('pageerror', e => errors.push(`TV: ${e.message}`))
tv.on('console', m => { if (m.type() === 'error' && !m.text().includes('Failed to load resource')) errors.push(`TV console: ${m.text()}`) })
await tv.goto(`${BASE}#/tv?code=${code}`)
await tv.getByText(`${names.length}명이 들어와 있어요`).waitFor()
await tv.getByRole('button', { name: /화면 켜기/ }).click()
await tv.screenshot({ path: `${SHOTS}/20-tv-idle.png` })
await host.reload(); await host.waitForSelector('.people')
assert.equal(await host.locator('.person').count(), names.length)

// 3. 선물: 여러 개 넣고, 방장이 상자를 하나씩 열면 모두에게 공개된다
for (let i = 0; i < 5; i++) {
  const p = pages[i]
  await p.goto(`${BASE}#/g/${gid}/gift`)
  await p.getByPlaceholder('예: 충전식 손난로').fill(`선물${i}`)
  if (i === 0) { await p.locator('input[type=file]').setInputFiles('/tmp/gift.jpg'); await p.locator('.thumb').waitFor() }
  await p.getByRole('button', { name: '선물 넣기', exact: true }).click()
  await p.getByText('내가 넣은 선물').waitFor()
}
await pages[1].getByPlaceholder('예: 충전식 손난로').fill('선물1 하나 더'); await pages[1].getByPlaceholder('닫힌 상자에').fill('먹는 것')
await pages[1].getByRole('button', { name: '선물 넣기', exact: true }).click(); await pages[1].getByText('2개', { exact: true }).waitFor()
const gp = pages[5]
await gp.goto(`${BASE}#/g/${gid}/gift`); await gp.locator('.gift-box').nth(5).waitFor()
assert.equal(await gp.getByText('선물0').count(), 0); assert.equal(await gp.locator('.gift-box .hint', { hasText: '먹는 것' }).count(), 1)
await gp.locator('.gift-box').first().click(); await gp.getByText('선물 상자는 방장이 열어요').waitFor()
assert.equal(await gp.locator('.gift-card').count(), 0)
await host.goto(`${BASE}#/g/${gid}/gift`); await host.locator('.gift-box').nth(5).waitFor()
await shot(host, '03-gift-closed')
await host.locator('.gift-box').first().click()
await gp.locator('.gift-card').first().waitFor({ timeout: 8000 })          // 다른 사람 폰에서도 같이 열린다
assert.equal(await gp.locator('.gift-box').count(), 5)
for (let k = 0; k < 5; k++) {
  if (await host.locator('.viewer').count()) { await host.locator('.viewer').click(); await sleep(200) }
  await host.locator('.gift-box').first().click(); await sleep(500)
}
await gp.locator('.gift-card').nth(5).waitFor({ timeout: 8000 }); await gp.getByText('선물0').first().waitFor()
await sleep(1200); if (await gp.locator('.viewer').count()) await gp.locator('.viewer').click()
await gp.locator('.gift-photo').waitFor(); assert.equal(await gp.locator('.gift-photo').count(), 1)
await sleep(300); await shot(gp, '03-gift')
await gp.locator('.gift-card.has-photo').click(); await gp.locator('.viewer img').waitFor()
const dims = await gp.locator('.viewer img').evaluate(i => [i.naturalWidth, i.naturalHeight]); assert.deepEqual(dims, [900, 675])
await sleep(700); await gp.screenshot({ path: `${SHOTS}/03b-gift-photo.png` })
await gp.locator('.viewer').click(); await sleep(200); assert.equal(await gp.locator('.viewer').count(), 0)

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
// 팀 짜기와 팀 점수
await host.getByRole('tab', { name: '팀' }).click()
await host.getByRole('button', { name: '7명을 2팀으로 무작위로 나누기' }).click()
await host.getByRole('tab', { name: '팀 (2)' }).waitFor()
await host.locator('.box').filter({ has: host.locator('input.team-name') }).first().getByRole('button', { name: '1점 주기' }).click(); await host.getByText('1팀 +1점').first().waitFor()
await host.locator('input.team-name').first().fill('동인천팀'); await host.locator('input.team-name').first().blur()
await host.getByText('최근 팀 점수').waitFor(); await sleep(600); await shot(host, '05b-teams')
await np.getByRole('tab', { name: '팀 (2)' }).click(); await np.getByText('동인천팀').first().waitFor({ timeout: 8000 })
assert.equal(await np.getByRole('button', { name: '1점 주기' }).count(), 0)
await np.getByRole('tab', { name: '개인' }).click()
await host.getByRole('tab', { name: '개인' }).click()
await host.getByRole('button', { name: '동인천팀 선택' }).click()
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

// 7-2. 라이어 게임
await host.goto(`${BASE}#/g/${gid}/games`); await host.getByText('라이어 게임').first().click()
await host.getByRole('button', { name: '제시어 나누고 시작' }).click()
for (const p of pages) { if (p !== host) await p.goto(`${BASE}#/g/${gid}/liar`); await p.locator('.role-card').waitFor() }
let liarCount = 0, word = ''
for (const p of pages) { const t = await p.locator('.role-card .front').innerText(); if (t.includes('라이어\n') || t.startsWith('라이어')) liarCount++; else word = (await p.locator('.role-card .role-name').innerText()).trim() }
assert.equal(liarCount, 1); assert.ok(word.length > 0)
await shot(pages[1], '10b-liar-playing')
await host.getByRole('button', { name: '설명 끝, 지목 투표 시작' }).click()
for (const p of pages) { await p.getByText('누가 라이어일까요').waitFor(); await p.locator('.box .opts .opt').first().click(); await p.locator('.opt[aria-pressed=true]').waitFor() }
await host.getByText('7/7명 투표함').waitFor()
await host.getByRole('button', { name: '투표 마감하고 결과 열기' }).click()
for (const p of pages) await p.getByText(`제시어: ${word}`).waitFor({ timeout: 8000 })
await shot(pages[1], '10c-liar-ended')

// 7-3. 사진 퀴즈: 사회자가 넣고 넘기면 모두의 폰에 뜨고, 끝내면 사라진다
const mcPage = pages[2], viewerPage = pages[3]
await host.goto(`${BASE}#/g/${gid}/photo`)
await host.getByRole('heading', { name: '사진 퀴즈' }).waitFor()        // 앞 화면의 선택지를 누르지 않도록 화면이 바뀐 걸 확인한다
await host.locator('.opts .opt', { hasText: names[2] }).click()
await host.getByRole('button', { name: '사진 퀴즈 만들기' }).click()
await mcPage.goto(`${BASE}#/g/${gid}/photo`); await viewerPage.goto(`${BASE}#/g/${gid}/photo`)
await viewerPage.getByText('사회자가 사진을 넣고 있어요').waitFor()
await mcPage.getByText('사진 넣는 중').waitFor({ timeout: 10000 }).catch(async e => { await shot(mcPage, 'debug-mc'); await shot(host, 'debug-host'); throw e })
await mcPage.locator('input[type=file]').waitFor({ state: 'attached', timeout: 6000 }).catch(async e => { await shot(mcPage, 'debug-mc'); await shot(host, 'debug-host'); throw e })
await mcPage.locator('input[type=file]').setInputFiles(['/tmp/q1.jpg', '/tmp/q2.jpg'])
await mcPage.getByRole('button', { name: '2장으로 시작' }).waitFor({ timeout: 15000 })
await mcPage.locator('.pq-thumb').nth(1).waitFor(); await mcPage.getByPlaceholder('정답 (선택)').first().fill('유재석'); await mcPage.getByPlaceholder('정답 (선택)').first().blur()
await sleep(500); await shot(mcPage, '10d-photo-setup')
await mcPage.getByRole('button', { name: '2장으로 시작' }).click()
await viewerPage.getByText('사회자가 첫 사진을 띄우길').waitFor()
await mcPage.getByRole('button', { name: '첫 사진 띄우기' }).click()
await viewerPage.locator('.stage img').waitFor({ timeout: 8000 }); await viewerPage.getByText('1번째 사진').waitFor()
const firstSrc = await viewerPage.locator('.stage img').getAttribute('src')
await sleep(700); await shot(viewerPage, '10e-photo-playing')
await mcPage.locator('.stage').click()                                   // 사진을 눌러도 다음으로 넘어간다
await viewerPage.getByText('2번째 사진').waitFor({ timeout: 8000 })
await viewerPage.waitForFunction(old => document.querySelector('.stage img')?.src !== old, firstSrc)
assert.equal(await viewerPage.getByRole('button', { name: '다음 사진' }).count(), 0)
await mcPage.getByRole('button', { name: '게임 끝내기 (사진 전부 삭제)' }).click()
await mcPage.getByRole('button', { name: '끝내고 지우기' }).click()
await viewerPage.getByText('방장이 사진 퀴즈를 만들면').waitFor({ timeout: 8000 })

// 7-4. 동시 퀴즈: 다 같이 답을 내고 사회자가 한 번에 공개한다
{
  const qmc = pages[4], pa = pages[1], pb = pages[5]
  await host.goto(`${BASE}#/g/${gid}/quiz`)
  await host.getByRole('heading', { name: '동시 퀴즈' }).waitFor()
  await host.locator('.opts .opt', { hasText: names[4] }).click(); await host.getByRole('button', { name: '동시 퀴즈 만들기' }).click()
  for (const p of [qmc, pa, pb]) await p.goto(`${BASE}#/g/${gid}/quiz`)
  await pa.getByText('사회자가 준비하고 있어요').waitFor()
  await qmc.getByPlaceholder('예: 우리 중 가장 먼저').fill('세계에서 가장 높은 산은?'); await qmc.getByPlaceholder('적어 두면 자동으로').fill('에베레스트')
  await qmc.getByRole('button', { name: '문제 추가' }).click(); await qmc.getByText('넣은 문제 1개').waitFor()
  await sleep(300); await shot(qmc, '10f-quiz-setup')
  await qmc.getByRole('button', { name: '1문제로 시작' }).click()
  await pa.getByText('세계에서 가장 높은 산은?').waitFor({ timeout: 8000 })
  await pa.getByPlaceholder('답을 적어 주세요').fill('에베레스트'); await pa.getByRole('button', { name: '제출', exact: true }).click(); await pa.getByText('내 답:').waitFor()
  await pb.getByPlaceholder('답을 적어 주세요').fill('백두산'); await pb.getByRole('button', { name: '제출', exact: true }).click(); await pb.getByText('내 답:').waitFor()
  assert.equal(await pa.getByText('백두산').count(), 0)                       // 공개 전에는 남의 답이 안 보인다
  assert.equal(await qmc.getByPlaceholder('답을 적어 주세요').count(), 0)      // 사회자는 답을 못 낸다
  await qmc.getByText('정답. 아직 나만 보여요').waitFor()
  await qmc.getByRole('button', { name: '정답 공개 (2명 제출)' }).waitFor({ timeout: 8000 }); await sleep(300); await shot(pa, '10g-quiz-answering')
  await qmc.getByRole('button', { name: /정답 공개/ }).click()
  await pb.getByText('정답: 에베레스트').waitFor({ timeout: 8000 }); await pb.locator('.answer', { hasText: '백두산' }).waitFor()
  assert.equal(await pb.locator('.answer.ok').count(), 1)
  await sleep(900); await shot(pb, '10h-quiz-revealed')
  await qmc.locator('.answer', { hasText: '백두산' }).click(); await qmc.locator('.answer.ok').nth(1).waitFor()   // 손으로 정답 처리
  await qmc.getByRole('button', { name: '맞힌 2명에게 1점 주기' }).click(); await qmc.getByRole('button', { name: '점수를 줬어요' }).waitFor()
  await qmc.getByRole('button', { name: '다음 문제' }).click()
  // 넣어 둔 문제가 끝나면 말로 내는 문제: 답 적는 칸만 뜬다
  await pa.getByText(`사회자 ${names[4]}의 문제를 듣고 답을 적어 주세요.`).waitFor({ timeout: 8000 })
  await qmc.getByPlaceholder('정답 (선택)').fill('학'); await qmc.getByRole('button', { name: '저장' }).click()
  await qmc.getByText('정답. 아직 나만 보여요').waitFor()
  await pa.getByPlaceholder('답을 적어 주세요').fill('학'); await pa.getByRole('button', { name: '제출', exact: true }).click(); await pa.getByText('내 답:').waitFor()
  await shot(pa, '10i-quiz-verbal')
  await qmc.getByRole('button', { name: /정답 공개/ }).click()
  await pa.getByText('정답: 학').waitFor({ timeout: 8000 }); assert.equal(await pa.locator('.answer.ok').count(), 1)
  await qmc.getByRole('button', { name: '퀴즈 끝내기' }).click(); await qmc.getByRole('button', { name: '끝내기', exact: true }).click()
  await pa.getByText('방장이 동시 퀴즈를 만들면').waitFor({ timeout: 8000 })
  await np.goto(`${BASE}#/g/${gid}/scores`); await np.getByText('퀴즈 1번').waitFor()
}

// 7b. 노래 퀴즈: 사회자만 영상과 정답을 보고, 나머지는 버저를 누른다
{
  const mcp = pages[0], a = pages[1], b = pages[2]
  for (const p of [mcp, a, b]) await p.goto(`${BASE}#/g/${gid}/song`)
  await mcp.getByRole('button', { name: '노래 퀴즈 만들기' }).click()
  await mcp.getByRole('heading', { name: '곡 넣는 중' }).waitFor()
  await mcp.getByText('유튜브에 연결하지 못했어요').waitFor()
  await mcp.getByPlaceholder('공유 주소 붙여 넣기').fill('노래 제목')
  await mcp.getByText('유튜브 주소를 알아볼 수 없어요').waitFor()
  assert.ok(await mcp.getByRole('button', { name: '곡 넣기' }).isDisabled())
  await mcp.getByPlaceholder('공유 주소 붙여 넣기').fill('https://youtu.be/dQw4w9WgXcQ?t=43')
  assert.equal(await mcp.getByPlaceholder('예: 1:05 (비우면 처음부터)').inputValue(), '0:43')
  await mcp.getByPlaceholder('가수 - 제목').fill('릭 애슬리 - Never Gonna Give You Up')
  await mcp.getByRole('button', { name: '곡 넣기' }).click()
  await mcp.getByText('0:43부터 5초').waitFor()
  await mcp.getByPlaceholder('공유 주소 붙여 넣기').fill('https://www.youtube.com/watch?v=aaaaaaaaaaa')
  await mcp.getByPlaceholder('예: 1:05 (비우면 처음부터)').fill('1:05')
  await mcp.getByRole('button', { name: '곡 넣기' }).click()
  await mcp.getByText('1:05부터 5초').waitFor(); await shot(mcp, '21-song-setup')
  await a.getByText('곡을 넣고 있어요').waitFor()
  await mcp.getByRole('button', { name: '2곡으로 시작' }).click()
  await mcp.getByRole('heading', { name: '1번 곡' }).waitFor()
  await mcp.getByText('릭 애슬리 - Never Gonna Give You Up').waitFor()
  await a.getByRole('button', { name: '버저 누르기' }).waitFor({ timeout: 8000 })
  assert.equal(await a.getByText('릭 애슬리').count(), 0); assert.equal(await a.locator('.player').count(), 0)
  await a.getByRole('button', { name: '버저 누르기' }).dispatchEvent('pointerdown')
  await a.getByText('1번째').waitFor()
  await b.getByRole('button', { name: '버저 누르기' }).dispatchEvent('pointerdown'); await b.getByText('2번째').waitFor()
  await mcp.getByText(`${names[1]}가 답할 차례`).waitFor({ timeout: 8000 }); await shot(mcp, '22-song-mc')
  await tv.getByText(`${names[1]}가 답할 차례`).waitFor({ timeout: 8000 }); await tv.screenshot({ path: `${SHOTS}/23-tv-song.png` })
  assert.equal(await tv.getByText('릭 애슬리').count(), 0)
  await mcp.getByRole('button', { name: '오답' }).click()
  await b.getByText(`${names[2]}가 답할 차례`).waitFor({ timeout: 8000 }); await shot(b, '24-song-player')
  await mcp.getByRole('button', { name: '정답 공개' }).click()
  await a.getByText('릭 애슬리 - Never Gonna Give You Up').waitFor({ timeout: 8000 })
  await tv.getByText('릭 애슬리 - Never Gonna Give You Up').waitFor({ timeout: 8000 })
  await mcp.getByRole('button', { name: '다음 곡' }).click()
  await a.getByRole('heading', { name: '2번 곡' }).waitFor({ timeout: 8000 })
  await a.getByRole('button', { name: '버저 누르기' }).waitFor()
  await mcp.getByRole('button', { name: '노래 퀴즈 끝내기' }).click(); await mcp.getByRole('button', { name: '끝내기', exact: true }).click()
  await a.getByText('방장이 노래 퀴즈를 만들면').waitFor({ timeout: 8000 })
  await tv.getByText('지금 순위').waitFor({ timeout: 8000 }); await tv.screenshot({ path: `${SHOTS}/25-tv-board.png` })
}

// 8. 마피아 한 판
for (const p of pages) await p.goto(`${BASE}#/g/${gid}/mafia`)
await host.getByRole('button', { name: '역할 나누고 시작' }).click()
for (const p of pages) await p.locator('.role-card').waitFor()
const roles = []
for (const p of pages) roles.push(await p.locator('.role-name').innerText())
console.log('역할:', roles.join(' '))
assert.equal(roles.filter(r => r === '마피아').length, 2)
assert.equal(roles.filter(r => r === '의사').length, 1); assert.equal(roles.filter(r => r === '경찰').length, 1)
await tv.getByText('1번째 밤').waitFor({ timeout: 8000 }); await sleep(800); await tv.screenshot({ path: `${SHOTS}/26-tv-mafia.png` })
assert.equal(await tv.locator('.players li').count(), names.length)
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
await np.getByPlaceholder('예: 충전식 손난로').fill('늦은 선물'); await np.getByRole('button', { name: '선물 넣기', exact: true }).click()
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

// 11. 멤버 관리: 이름 바꾸기, 내보내기, 방장 넘기기
{
  await host.goto(`${BASE}#/g/${gid}/host`)
  await host.getByText('멤버 관리').waitFor()
  await host.locator('.van-cell__title').getByText(names[6], { exact: true }).click()
  await host.locator('.van-popup input').first().fill('현우형')
  await host.getByRole('button', { name: '저장' }).click()
  await host.locator('.van-cell', { hasText: '현우형' }).waitFor(); await shot(host, '27-host-members')
  await pages[6].goto(`${BASE}#/g/${gid}`); await pages[6].getByText('현우형, 어서 와').waitFor()
  await host.locator('.van-cell__title').getByText(names[5], { exact: true }).click()
  await host.getByRole('button', { name: '내보내기' }).click(); await shot(host, '28-host-remove')
  await host.locator('.van-dialog').getByRole('button', { name: '내보내기' }).click()
  await host.getByText(`${names[5]}을 내보냈어요`).waitFor()
  await host.locator('.van-popup').first().waitFor({ state: 'hidden' })
  assert.equal(await host.locator('.van-cell__title').getByText(names[5], { exact: true }).count(), 0)   // 지난 모임 우승자 칸에 같은 이름이 나올 수 있어 멤버 칸만 본다
  await pages[5].goto(`${BASE}#/g/${gid}`); await pages[5].getByText('이 기기는 지금 이 모임의 멤버가 아니에요').waitFor()
  await host.locator('.van-cell__title').getByText(names[1], { exact: true }).click()
  await host.getByRole('button', { name: '방장 넘기기' }).click()
  await host.locator('.van-dialog').getByRole('button', { name: '넘기기' }).click()
  await host.getByText('방장만 쓸 수 있는 화면이에요').waitFor()
  await pages[1].goto(`${BASE}#/g/${gid}/host`); await pages[1].getByText('멤버 관리').waitFor()
  await tv.getByText('지금 순위').or(tv.getByText('명이 들어와 있어요')).first().waitFor()
}

await browser.close()
if (errors.length) { console.log('브라우저 오류:\n' + [...new Set(errors)].join('\n')); process.exit(1) }
console.log('화면 흐름 테스트 통과')
