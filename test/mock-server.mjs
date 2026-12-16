// 화면 테스트용 가짜 서버. Supabase 없이 로컬 Postgres로 rpc를 처리한다.
// 실행: npm run mock  →  다른 터미널에서 VITE_MOCK_URL=http://localhost:8787 npm run dev
import http from 'node:http'
import { makeDb } from './pg.mjs'
const { call } = await makeDb()
http.createServer(async (req, res) => {
  res.setHeader('access-control-allow-origin', '*')
  res.setHeader('access-control-allow-headers', 'content-type,x-user')
  if (req.method === 'OPTIONS') return res.end()
  let body = ''
  for await (const c of req) body += c
  try {
    const fn = req.url.split('/rpc/')[1]
    const data = await call(req.headers['x-user'], fn, body ? JSON.parse(body) : {})
    res.setHeader('content-type', 'application/json'); res.end(JSON.stringify({ data: data ?? null }))
  } catch (e) {
    res.statusCode = 400; res.end(JSON.stringify({ error: e.message }))
  }
}).listen(8787, () => console.log('mock rpc on :8787'))
