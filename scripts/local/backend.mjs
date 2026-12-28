// A stand-in for the Amplify database and admin login, for running the site on your own
// computer (npm run dev starts it). It runs the real migrations/ on a small Postgres inside
// Node, so the shop and the admin work without an AWS account. It only answers this computer
// and is never part of the live site.
//
// It understands just the requests this site makes; anything else gets a clear error.
import { createHmac, randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { join } from 'node:path'
import { PGlite } from '@electric-sql/pglite'
import { fillWithSamples } from './sample.mjs'

const RELATED = { products: { product_variants: 'product_id' }, orders: { order_items: 'order_id' } }
const quote = (name) => {
  if (!/^[a-z_][a-z0-9_]*$/.test(name)) throw fail(400, `Unknown name: ${name}`)
  return `"${name}"`
}
const fail = (status, message, code = 'LOCAL') => Object.assign(new Error(message), { status, code })

// "id, variants:product_variants(id, name)" → [{ column }, { alias, table, columns }]
function readSelect(text) {
  const parts = []
  let depth = 0
  let start = 0
  for (let i = 0; i <= text.length; i++) {
    if (text[i] === '(') depth++
    else if (text[i] === ')') depth--
    else if ((text[i] === ',' && !depth) || i === text.length) {
      parts.push(text.slice(start, i).trim())
      start = i + 1
    }
  }
  return parts.filter(Boolean).map((part) => {
    const inner = /^(?:(\w+):)?(\w+)\((.*)\)$/s.exec(part)
    if (inner) return { alias: inner[1] || inner[2], table: inner[2], columns: readSelect(inner[3]) }
    return { column: part }
  })
}

export async function startBackend({ folder, port, fresh = false }) {
  const migrations = join(import.meta.dirname, '..', '..', 'migrations')
  if (fresh) rmSync(folder, { recursive: true, force: true })
  mkdirSync(folder, { recursive: true })
  const db = new PGlite(join(folder, 'db'))
  await db.exec('create table if not exists public.local_migrations (name text primary key)')
  const done = new Set((await db.query('select name from public.local_migrations')).rows.map((r) => r.name))
  const first = !done.size
  if (first) {
    await db.exec(`
      create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth; grant usage on schema auth to public;
      create function auth.uid() returns text language sql stable as
        $$ select nullif(current_setting('request.uid', true), '') $$;
      create table auth.users (id text primary key, email text unique not null, name text, password text not null);
      create table auth.sessions (token text primary key, user_id text not null, created_at timestamptz default now());
      alter default privileges in schema public revoke execute on functions from public;`)
  }
  for (const name of readdirSync(migrations).filter((n) => n.endsWith('.sql')).sort()) {
    if (done.has(name)) continue
    await db.transaction(async (tx) => {
      await tx.exec(readFileSync(join(migrations, name), 'utf8'))
      await tx.query('insert into public.local_migrations values ($1)', [name])
    })
    console.log(`local backend: ran ${name}`)
  }

  const hash = (password) => {
    const salt = randomBytes(16)
    return `${salt.toString('hex')}:${scryptSync(password, salt, 32).toString('hex')}`
  }
  const matches = (password, saved) => {
    const [salt, key] = saved.split(':').map((h) => Buffer.from(h, 'hex'))
    return timingSafeEqual(scryptSync(password, salt, 32), key)
  }
  if (first) {
    await fillWithSamples(db, async ({ email, name, password }) => {
      const id = randomUUID()
      await db.query('insert into auth.users values ($1, $2, $3, $4)', [id, email, name, hash(password)])
      await db.query('insert into public.admins (user_id) values ($1)', [id])
    })
    console.log('local backend: added sample prices, orders and messages')
  }

  const secretFile = join(folder, 'secret')
  if (!existsSync(secretFile)) writeFileSync(secretFile, randomBytes(32).toString('hex'))
  const secret = readFileSync(secretFile, 'utf8')
  const b64 = (v) => Buffer.from(v).toString('base64url')
  const sign = (text) => createHmac('sha256', secret).update(text).digest('base64url')
  const makeToken = (uid) => {
    const now = Math.floor(Date.now() / 1000)
    const body = `${b64('{"alg":"HS256","typ":"JWT"}')}.${b64(JSON.stringify({ sub: uid, iat: now, exp: now + 900 }))}`
    return `${body}.${sign(body)}`
  }
  const readToken = (token) => {
    const [head, body, signature] = token.split('.')
    if (!signature || sign(`${head}.${body}`) !== signature) throw fail(401, 'Bad token')
    const claims = JSON.parse(Buffer.from(body, 'base64url'))
    if (claims.exp * 1000 < Date.now()) throw fail(401, 'Token expired')
    return claims.sub
  }

  // Column and function types, so values arrive as the right kind.
  const columns = {}
  for (const r of (await db.query(`select table_name t, column_name c, format_type(a.atttypid, a.atttypmod) k
      from information_schema.columns i join pg_attribute a on a.attrelid = ('public.' || i.table_name)::regclass and a.attname = i.column_name
      where table_schema = 'public'`)).rows) (columns[r.t] ??= {})[r.c] = r.k
  const functions = {}
  for (const r of (await db.query(`select proname, coalesce(proargnames, '{}') names, prorettype::regtype::text ret,
      (select coalesce(array_agg(t::regtype::text order by n), '{}') from unnest(proargtypes) with ordinality x(t, n)) kinds
      from pg_proc where pronamespace = 'public'::regnamespace`)).rows) functions[r.proname] = r

  const as = (role, uid, work) =>
    db.transaction(async (tx) => {
      await tx.query(`select set_config('request.uid', $1, true)`, [uid ?? ''])
      await tx.exec(`set local role ${role}`)
      return work(tx)
    })

  function condition(table, column, text, params) {
    // address->>name looks inside a JSON column.
    const [base, inside] = column.split('->>')
    const kind = inside ? 'text' : columns[table]?.[base]
    if (!kind || !columns[table][base]) throw fail(400, `No column ${column} in ${table}`)
    let [, not, op, value] = /^(not\.)?(\w+)\.(.*)$/s.exec(text) ?? []
    const param = (v) => {
      params.push(v)
      return `($${params.length}::text)::${kind}`
    }
    const c = inside ? `(m.${quote(base)}->>'${inside.replace(/\W/g, '')}')` : `m.${quote(base)}`
    const OPS = { eq: '=', neq: '<>', gt: '>', gte: '>=', lt: '<', lte: '<=' }
    let sql
    if (OPS[op]) sql = `${c} ${OPS[op]} ${param(value)}`
    else if (op === 'is') sql = `${c} is ${{ null: 'null', true: 'true', false: 'false' }[value]}`
    else if (op === 'ilike') {
      params.push(value.replaceAll('*', '%'))
      sql = `${c}::text ilike $${params.length}`
    } else if (op === 'in') {
      const list = [...value.slice(1, -1).matchAll(/"((?:[^"\\]|\\.)*)"|([^,]+)/g)].map((m) => m[1]?.replace(/\\(.)/g, '$1') ?? m[2])
      sql = list.length ? `${c} in (${list.map(param).join(', ')})` : 'false'
    } else throw fail(400, `The local backend doesn't know "${op}"`)
    return not ? `not (${sql})` : sql
  }

  function rowSql(table, list, orders) {
    const fields = list.map((f) => {
      if (f.column === '*') return Object.keys(columns[table]).map((c) => `'${c}', m.${quote(c)}`).join(', ')
      if (f.column) {
        if (!columns[table][f.column]) throw fail(400, `No column ${f.column} in ${table}`)
        return `'${f.column}', m.${quote(f.column)}`
      }
      const link = RELATED[table]?.[f.table]
      if (!link) throw fail(400, `${table} isn't linked to ${f.table}`)
      const order = orders[f.alias] || orders[f.table]
      return `'${f.alias}', coalesce((select jsonb_agg(${rowSql(f.table, f.columns, {}).replaceAll('m.', 'k.')}${order ? ` order by ${order.replaceAll('m.', 'k.')}` : ''}) from public.${quote(f.table)} k where k.${quote(link)} = m.id), '[]'::jsonb)`
    })
    // jsonb_build_object takes 100 arguments at most, so long rows are joined up.
    return fields.map((f) => `jsonb_build_object(${f})`).join(' || ')
  }

  const orderSql = (text) =>
    text.split(',').map((part) => {
      const [c, ...how] = part.split('.')
      return `m.${quote(c)}${how.includes('desc') ? ' desc' : ''}${how.includes('nullslast') ? ' nulls last' : ''}`
    }).join(', ')

  async function table(tx, name, method, query, body, headers) {
    if (!columns[name]) throw fail(404, `No table ${name}`)
    const params = []
    const where = []
    const orders = {}
    for (const [key, value] of query) {
      if (['select', 'limit', 'offset', 'on_conflict', 'columns'].includes(key)) continue
      if (key === 'order') orders.main = orderSql(value)
      else if (key.endsWith('.order')) orders[key.slice(0, -6)] = orderSql(value)
      else if (key === 'or') {
        const parts = [...value.slice(1, -1).matchAll(/([\w>-]+)\.((?:not\.)?\w+\.(?:"[^"]*"|\([^)]*\)|[^,]*))/g)]
        where.push(`(${parts.map((m) => condition(name, m[1], m[2].replace(/"/g, ''), params)).join(' or ')})`)
      } else where.push(condition(name, key, value, params))
    }
    const list = readSelect(query.get('select') || '*')
    const row = rowSql(name, list, orders)
    const filter = where.length ? ` where ${where.join(' and ')}` : ''
    const prefer = headers.prefer || ''
    const single = (headers.accept || '').includes('vnd.pgrst.object')
    const answer = (rows, extra = {}) => {
      const out = rows.map((r) => r.row)
      if (single) {
        if (out.length !== 1) throw fail(406, `Expected one row, found ${out.length}`, 'PGRST116')
        return { status: 200, body: out[0], ...extra }
      }
      return { status: 200, body: out, ...extra }
    }
    const from = `public.${quote(name)}`

    if (method === 'GET' || method === 'HEAD') {
      const limit = query.get('limit') ? ` limit ${Number(query.get('limit'))}` : ''
      const offset = query.get('offset') ? ` offset ${Number(query.get('offset'))}` : ''
      const total = prefer.includes('count=')
        ? (await tx.query(`select count(*)::int n from ${from} m${filter}`, params)).rows[0].n
        : null
      if (method === 'HEAD') return { status: 200, range: `*/${total}` }
      const { rows } = await tx.query(`select ${row} as row from ${from} m${filter}${orders.main ? ` order by ${orders.main}` : ''}${limit}${offset}`, params)
      return answer(rows, total == null ? {} : { range: rows.length ? `0-${rows.length - 1}/${total}` : `*/${total}` })
    }

    const back = prefer.includes('return=representation')
    const returning = back ? ` returning *` : ' returning 1'
    const wrap = (sql) => (back ? `with m as (${sql}) select ${row} as row from m` : sql)
    if (method === 'DELETE') {
      const { rows } = await tx.query(wrap(`delete from ${from} m${filter}${returning}`), params)
      return back ? answer(rows) : { status: 204 }
    }
    if (method === 'PATCH') {
      const keys = Object.keys(body)
      params.push(JSON.stringify(body))
      const set = keys.map((k) => `${quote(k)} = v.${quote(k)}`).join(', ')
      const { rows } = await tx.query(
        wrap(`update ${from} m set ${set} from jsonb_populate_record(null::${from}, $${params.length}::text::jsonb) v${filter}${back ? ' returning m.*' : ' returning 1'}`), params)
      return back ? answer(rows) : { status: 204 }
    }
    if (method === 'POST') {
      const items = Array.isArray(body) ? body : [body]
      const keys = [...new Set(items.flatMap(Object.keys))].map(quote).join(', ')
      const merge = prefer.includes('resolution=merge-duplicates')
      const target = (query.get('on_conflict') || 'id').split(',').map(quote).join(', ')
      const conflict = merge
        ? ` on conflict (${target}) do update set ${keys.split(', ').map((k) => `${k} = excluded.${k}`).join(', ')}`
        : ''
      const { rows } = await tx.query(
        wrap(`insert into ${from} as m (${keys}) select ${keys} from jsonb_populate_recordset(null::${from}, $1::text::jsonb)${conflict}${returning}`), [JSON.stringify(items)])
      return back ? { ...answer(rows), status: 201 } : { status: 201 }
    }
    throw fail(405, 'Not here')
  }

  async function call(tx, name, args) {
    const f = functions[name]
    if (!f) throw fail(404, `No function ${name}`)
    const params = []
    const list = Object.entries(args ?? {}).map(([key, value]) => {
      const kind = f.kinds[f.names.indexOf(key)]
      if (!kind) throw fail(404, `${name} has no ${key}`)
      params.push(value == null ? null : typeof value === 'object' ? JSON.stringify(value) : String(value))
      return `${quote(key)} := ($${params.length}::text)::${kind}`
    })
    const run = `public.${quote(name)}(${list.join(', ')})`
    if (f.ret === 'void') {
      await tx.query(`select ${run}`, params)
      return { status: 204 }
    }
    return { status: 200, body: (await tx.query(`select to_jsonb(${run}) as row`, params)).rows[0].row }
  }

  const COOKIES = /(?:^|;\s*)[^=;]*session_token=([0-9a-f]+)/
  async function auth(path, method, body, headers) {
    const token = COOKIES.exec(`${headers['x-amplifygen3-session'] ?? ''}; ${headers.cookie ?? ''}`)?.[1]
    const session = token
      ? (await db.query('select s.token, s.created_at, u.id, u.email, u.name from auth.sessions s join auth.users u on u.id = s.user_id where s.token = $1', [token])).rows[0]
      : null
    const show = (s) => ({
      session: { id: s.token.slice(0, 12), userId: s.id, token: s.token, expiresAt: new Date(Date.now() + 6e8), createdAt: s.created_at, updatedAt: s.created_at },
      user: { id: s.id, email: s.email, name: s.name, emailVerified: true, createdAt: s.created_at, updatedAt: s.created_at },
    })
    if (path === '/get-session') return { status: 200, body: session ? show(session) : null }
    if (path === '/token') return session ? { status: 200, body: { token: makeToken(session.id) } } : { status: 401, body: { code: 'UNAUTHORIZED', message: 'Signed out' } }
    if (path === '/sign-out' && method === 'POST') {
      if (token) await db.query('delete from auth.sessions where token = $1', [token])
      return { status: 200, body: { success: true }, cookie: '; Max-Age=0' }
    }
    if (path === '/sign-in/email' && method === 'POST') {
      const user = (await db.query('select * from auth.users where email = $1', [String(body?.email).toLowerCase()])).rows[0]
      if (!user || !matches(String(body.password), user.password))
        return { status: 401, body: { code: 'INVALID_EMAIL_OR_PASSWORD', message: 'Invalid email or password' } }
      const fresh = randomBytes(24).toString('hex')
      await db.query('insert into auth.sessions (token, user_id) values ($1, $2)', [fresh, user.id])
      const { password, ...rest } = user
      return { status: 200, body: { redirect: false, token: fresh, user: { ...rest, emailVerified: true } }, cookie: `${fresh}; Max-Age=600000` }
    }
    throw fail(404, `The local backend has no /auth${path}`)
  }

  const server = createServer(async (req, res) => {
    const origin = req.headers.origin
    // Only this computer's own pages.
    if (origin && !/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) return res.writeHead(403).end()
    const cors = origin
      ? { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Credentials': 'true', 'Access-Control-Expose-Headers': '*, Content-Range, X-AmplifyGen3-Set-Session', Vary: 'Origin' }
      : {}
    if (req.method === 'OPTIONS') {
      return res.writeHead(204, { ...cors, 'Access-Control-Allow-Methods': 'GET, HEAD, POST, PATCH, DELETE', 'Access-Control-Allow-Headers': req.headers['access-control-request-headers'] || '*' }).end()
    }
    try {
      const chunks = []
      for await (const chunk of req) chunks.push(chunk)
      const text = Buffer.concat(chunks).toString()
      const body = text ? JSON.parse(text) : undefined
      const url = new URL(req.url, 'http://localhost')
      let out
      if (url.pathname.startsWith('/auth/')) out = await auth(url.pathname.slice(5), req.method, body, req.headers)
      else if (url.pathname.startsWith('/rest/')) {
        const bearer = req.headers.authorization || ''
        const [role, uid] = bearer.startsWith('AWS4-HMAC-SHA256')
          ? ['service_role']
          : bearer.startsWith('Bearer ey')
            ? ['authenticated', readToken(bearer.slice(7))]
            : ['anon']
        const [, , a, b] = url.pathname.split('/')
        out = await as(role, uid, (tx) => (a === 'rpc' ? call(tx, b, body) : table(tx, a, req.method, url.searchParams, body, req.headers)))
      } else throw fail(404, 'Not here')
      const headers = { ...cors, 'Content-Type': 'application/json' }
      if (out.range) headers['Content-Range'] = out.range
      if (out.cookie) {
        const line = `amplifygen3.session_token=${out.cookie}; Path=/; HttpOnly; SameSite=Lax`
        headers['Set-Cookie'] = line
        headers['X-AmplifyGen3-Set-Session'] = JSON.stringify([line])
      }
      res.writeHead(out.status, headers).end(out.body === undefined ? '' : JSON.stringify(out.body))
    } catch (e) {
      // Postgres' own code, answered the way the real one does.
      const status = e.status ?? { 23505: 409, 23503: 409, 42501: 403 }[e.code] ?? 400
      if (!e.status && !['P0001', '23505', '42501', '23514'].includes(e.code)) console.error(`local backend: ${req.method} ${req.url}\n `, e.message)
      res.writeHead(status, { ...cors, 'Content-Type': 'application/json' }).end(JSON.stringify({ code: e.code, message: e.message, details: e.detail ?? null, hint: null }))
    }
  })
  await new Promise((resolve, reject) => server.once('error', reject).listen(port, 'localhost', resolve))
  return { url: `http://localhost:${port}`, db, close: () => new Promise((r) => server.close(r)).then(() => db.close()) }
}
