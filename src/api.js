// 서버 호출은 전부 여기를 지난다. 모든 기능은 Supabase의 rpc 함수 하나씩이다.
import { createClient } from '@supabase/supabase-js'

const MOCK = import.meta.env.VITE_MOCK_URL
const URL_ = import.meta.env.VITE_SUPABASE_URL
const KEY = import.meta.env.VITE_SUPABASE_ANON_KEY
export const configured = !!MOCK || (!!URL_ && !!KEY)

const supabase = !MOCK && configured ? createClient(URL_, KEY) : null
let ready = null

// 가입 화면 없이 기기마다 익명 계정을 하나 만든다. 브라우저에 저장되어 다시 열어도 유지된다.
async function ensureAuth() {
  const { data } = await supabase.auth.getSession()
  if (data.session) return
  const { error } = await supabase.auth.signInAnonymously()
  if (error) throw new Error('익명 로그인에 실패했어요. Supabase에서 Anonymous sign-ins를 켰는지 확인해 주세요.')
}

function mockUser() {
  let id = localStorage.getItem('mock-user')
  if (!id) { id = crypto.randomUUID(); localStorage.setItem('mock-user', id) }
  return id
}

export async function rpc(fn, args = {}) {
  if (MOCK) {
    const res = await fetch(`${MOCK}/rpc/${fn}`, {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-user': mockUser() }, body: JSON.stringify(args),
    })
    const json = await res.json()
    if (!res.ok) throw new Error(json.error)
    return json.data
  }
  if (!supabase) throw new Error('Supabase 설정이 없어요')
  await (ready ??= ensureAuth().catch(e => { ready = null; throw e }))
  const { data, error } = await supabase.rpc(fn, args)
  if (error) throw new Error(error.message)
  return data
}
