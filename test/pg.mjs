// 로컬 Postgres(pglite)에 스키마를 올리고, Supabase의 rpc 호출을 흉내 낸다.
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const schemaPath = fileURLToPath(new URL('../supabase/schema.sql', import.meta.url))

export async function makeDb() {
  const db = new PGlite()
  await db.exec(`
    create role anon; create role authenticated;
    create schema auth;
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  `)
  await db.exec(readFileSync(schemaPath, 'utf8'))
  const sigs = new Map()
  const r = await db.query(`select proname, pg_get_function_arguments(oid) args from pg_proc
    where pronamespace = 'public'::regnamespace`)
  for (const row of r.rows) {
    sigs.set(row.proname, row.args ? row.args.split(',').map(s => {
      const [name, ...t] = s.trim().split(' '); return { name, type: t.join(' ') }
    }) : [])
  }
  let chain = Promise.resolve()
  async function call(user, fn, args = {}) {
    const run = async () => {
      const sig = sigs.get(fn)
      if (!sig || fn.startsWith('_')) throw new Error('unknown function ' + fn)
      const vals = [], parts = []
      for (const a of sig) {
        let v = args[a.name]
        if (v === undefined) v = null
        if (v !== null) {
          if (a.type === 'jsonb') v = JSON.stringify(v)
          else if (a.type.endsWith('[]')) v = '{' + v.map(x => '"' + String(x).replace(/["\\]/g, '\\$&') + '"').join(',') + '}'
          else if (a.type === 'boolean' || a.type === 'integer' || a.type === 'bigint') v = v
          else v = String(v)
        }
        vals.push(v); parts.push(`${a.name} => $${vals.length}::${a.type}`)
      }
      await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [user])
      const res = await db.query(`select public.${fn}(${parts.join(', ')}) as r`, vals)
      return res.rows[0].r
    }
    const p = chain.then(run, run); chain = p.catch(() => {}); return p
  }
  return { db, call }
}
