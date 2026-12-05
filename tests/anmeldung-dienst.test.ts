import { afterAll, beforeAll, expect, test } from 'vitest'
import { createHash } from 'node:crypto'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { connect } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHolder, seedKeys } from 'rltp-login'
import { fetchSend, limitedTransport, REQUEST_MEDIA_TYPE, verifyService } from 'rltp-login/login'
import { loginResponseHeaders, LOGIN_SERVICE_LIMITS, type LoginService } from 'rltp-login/login-service'
import { InMemoryStore } from 'rltp-login/testing'
import { serve, WALLET_ORIGINS, type ServeOptions } from '../src/lab/anmeldung/http'
import { readSecret, serviceKeys } from '../src/lab/anmeldung/keys'
import { PAGE } from '../src/lab/anmeldung/page'
import { init, main } from '../src/lab/anmeldung/run'
import { APP_LINK } from '../src/lab/anmeldung/service'

// The demo's login service (src/lab/anmeldung/) over real HTTP on 127.0.0.1: the library's own wallet
// (`createHolder` with `login`, its `limitedTransport`) logs in at it, on both ways, and browsers with
// their cookies collect what was admitted. The service calls itself https://dienst.example, the origin in
// its DID; only the `fetch` handed to the wallet's transport lays exactly that origin on the listener and
// keeps path, method, headers and body as they are.

const ORIGIN = 'https://dienst.example'
const dir = mkdtempSync(join(tmpdir(), 'anmeldung-dienst-'))
const closers: Array<() => Promise<void>> = []
afterAll(async () => { for (const c of closers) await c().catch(() => undefined); rmSync(dir, { recursive: true, force: true }) })

let n = 0
/** a deployment of its own: a data directory and a secret file */
function place (secretHex = 'ab'.repeat(32)) {
  const data = join(dir, `data-${++n}`)
  const secretFile = join(dir, `secret-${n}`)
  writeFileSync(secretFile, `${secretHex}\n`)
  return { PUBLIC_ORIGIN: ORIGIN, SECRET_FILE: secretFile, DATA_DIR: data, PORT: '0', HOST: '127.0.0.1' }
}
async function up (env: Record<string, string>) {
  const s = await main(env)
  closers.push(s.close)
  return { ...s, base: `http://127.0.0.1:${s.port}` }
}
async function fresh (secretHex?: string) {
  const env = place(secretHex)
  const { mkdirSync } = await import('node:fs')
  mkdirSync(env.DATA_DIR)
  const did = await init(env)
  return { env: { ...env, SERVICE_DID: did }, did }
}

/** a browser: its cookies, and requests from the service's own page */
function browser (base: string) {
  const jar = new Map<string, string>()
  const take = (res: Response): Response => {
    for (const line of res.headers.getSetCookie()) {
      const [pair, ...attrs] = line.split(';').map((p) => p.trim())
      const at = pair!.indexOf('='), name = pair!.slice(0, at), value = pair!.slice(at + 1)
      if (value === '' || attrs.some((a) => a.toLowerCase() === 'max-age=0')) jar.delete(name)
      else jar.set(name, value)
    }
    return res
  }
  const cookie = (): Record<string, string> => (jar.size ? { Cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; ') } : {})
  return {
    jar,
    get: async (path: string) => take(await fetch(base + path, { headers: cookie(), redirect: 'manual' })),
    post: async (path: string, form: Record<string, string> = {}, origin: string | null = ORIGIN) =>
      take(await fetch(base + path, { method: 'POST', headers: { ...cookie(), 'Content-Type': 'application/x-www-form-urlencoded', ...(origin ? { Origin: origin } : {}) }, body: new URLSearchParams(form).toString() })),
  }
}
/** the library's wallet, reaching the service's origin on the listener (`base` may move: a restart) */
async function wallet (base: string | (() => string), seed: number, name?: string) {
  const sent: string[] = []
  const at = typeof base === 'string' ? () => base : base
  const laid: typeof fetch = async (input, init) => {
    const url = String(input)
    if (!url.startsWith(`${ORIGIN}/`)) throw new TypeError(`the test reaches ${ORIGIN} only`)
    sent.push(`${init?.method ?? 'GET'} ${new URL(url).pathname}`)
    return fetch(at() + url.slice(ORIGIN.length), { ...init, headers: { ...(init?.headers as Record<string, string>), Origin: 'https://web-of-trust.de' } })
  }
  const holder = await createHolder({ store: new InMemoryStore(), keys: seedKeys(new Uint8Array(64).fill(seed)) }, { login: { transport: limitedTransport(fetchSend(laid)), now: () => Date.now(), appLink: APP_LINK } })
  if (name) expect((await holder.setProfile({ name }, { when: Date.now(), actId: `profile-${seed}` })).ok).toBe(true)
  return { holder, login: holder.login!, sent }
}
const startOf = async (b: ReturnType<typeof browser>, geraet: 'gleich' | 'anderes') => {
  const res = await b.post('/start', { geraet })
  expect(res.status).toBe(200)
  const started = await res.json() as { link: string, expiresAt: number, lifeMs: number, vorgang?: string, qrSvg?: string }
  // how long the window still runs, by the service's own clock
  expect(started.lifeMs).toBeGreaterThan(290_000)
  expect(started.lifeMs).toBeLessThanOrEqual(300_000)
  return started
}
const opened = async (w: Awaited<ReturnType<typeof wallet>>, link: string) => {
  const o = await w.login.open(link)
  if (!o.ok) throw new Error(`the wallet did not open the link: ${o.reason} ${o.detail ?? ''}`)
  return o.request
}

let S: Awaited<ReturnType<typeof up>>, DID: string, ENV: Record<string, string>
beforeAll(async () => { const f = await fresh(); DID = f.did; ENV = f.env; S = await up(f.env) })

test('the service serves the log of its own DID, and a wallet verifies it as that DID’s', async () => {
  expect(DID).toMatch(/^did:webvh:[^:]+:dienst\.example$/)
  const res = await fetch(`${S.base}/.well-known/did.jsonl`)
  expect([res.status, res.headers.get('content-type')]).toEqual([200, 'text/jsonl; charset=utf-8'])
  const check = await verifyService(DID, await res.text(), new Date())
  expect(check.ok).toBe(true)
})

test('QR: the wallet confirms what the page showed, and only the browser that began collects the login, once', async () => {
  const a = browser(S.base), stranger = browser(S.base)
  const started = await startOf(a, 'anderes')
  expect(started.link.startsWith(`${APP_LINK}#`)).toBe(true)
  expect(started.qrSvg).toContain('<svg')
  expect(await (await a.get(`/status?vorgang=${started.vorgang}`)).json()).toEqual({ pending: true })
  const w = await wallet(S.base, 5, 'Anton')
  const request = await opened(w, started.link)
  expect([request.host, request.profile]).toEqual(['dienst.example', { name: 'Anton' }])
  expect(await w.login.confirm(request)).toEqual({ ok: true, decided: 'now', sent: { state: 'started', reply: { status: 200 } } })
  expect(w.sent).toEqual(['GET /.well-known/did.jsonl', expect.stringMatching(/^GET \/login\/request\//), 'POST /login/response'])
  // the name of the attempt alone gets nothing, and uses nothing up
  expect(await (await stranger.get(`/status?vorgang=${started.vorgang}`)).json()).toEqual({})
  expect(stranger.jar.size).toBe(0)
  // nor does a cookie of the attempt's name with a secret of the stranger's own
  // every cookie of the service is one a browser takes from this very host only
  for (const line of (await browser(S.base).post('/start', { geraet: 'anderes' })).headers.getSetCookie()) expect(line).toMatch(/^__Host-[^=]+=[^;]+; HttpOnly; Secure; SameSite=Lax; Path=\/; Max-Age=\d+$/)
  // a cookie that comes twice is read as absent: the right secret beside a planted one gets nothing
  const twice = await fetch(`${S.base}/status?vorgang=${started.vorgang}`, { headers: { Cookie: `__Host-v_${started.vorgang}=AAAAAAAAAAAAAAAAAAAAAA; __Host-v_${started.vorgang}=${a.jar.get(`__Host-v_${started.vorgang}`)}` } })
  expect(await twice.json()).toEqual({})
  const forger = browser(S.base)
  forger.jar.set(`__Host-v_${started.vorgang}`, 'AAAAAAAAAAAAAAAAAAAAAA')
  expect(await (await forger.get(`/status?vorgang=${started.vorgang}`)).json()).toEqual({})
  expect(forger.jar.has('__Host-sitzung')).toBe(false)
  const login = await (await a.get(`/status?vorgang=${started.vorgang}`)).json() as { user: string, name: string }
  expect(login).toEqual({ user: expect.stringMatching(/^did:vh:/), name: 'Anton' })
  expect([...a.jar.keys()]).toEqual(['__Host-sitzung'])
  expect(await (await a.get('/status')).json()).toEqual(login)
  expect(await (await stranger.get('/status')).json()).toEqual({})
  // signing out ends the session, and the page's POSTs are the page's only
  expect((await a.post('/abmelden', {}, 'https://anderswo.example')).status).toBe(403)
  expect((await a.post('/abmelden', {}, null)).status).toBe(403)
  expect(await (await a.get('/status')).json()).toEqual(login)
  const session = a.jar.get('__Host-sitzung')!
  expect((await a.post('/abmelden')).status).toBe(200)
  expect(a.jar.size).toBe(0)
  expect(await (await a.get('/status')).json()).toEqual({})
  // the session is ended at the service, not only forgotten by the browser
  const replay = browser(S.base)
  replay.jar.set('__Host-sitzung', session)
  expect(await (await replay.get('/status')).json()).toEqual({})

  // the same person again: the same identifier
  const again = await startOf(a, 'anderes')
  expect((await w.login.confirm(await opened(w, again.link))).ok).toBe(true)
  expect((await (await a.get(`/status?vorgang=${again.vorgang}`)).json() as { user: string }).user).toBe(login.user)
})

test('the same device: the way back makes the session in the browser that began, and in no other; the code leaves the address', async () => {
  const a = browser(S.base), other = browser(S.base)
  const started = await startOf(a, 'gleich')
  expect([started.vorgang, started.qrSvg]).toEqual([undefined, undefined])
  expect([...a.jar.keys()]).toEqual([expect.stringMatching(/^__Host-g_/)])
  const w = await wallet(S.base, 6, 'Bea')
  const d = await w.login.confirm(await opened(w, started.link))
  const back = new URL((d as { sent: { reply: { returnTo: string } } }).sent.reply.returnTo)
  expect([back.origin, back.pathname]).toEqual([ORIGIN, '/login/return'])
  const path = back.pathname + back.search
  // another browser, with the whole address: no session, and the answer says nothing about why
  // (and the code leaves the address there too: the page says how to go on)
  const refused = await other.get(path)
  expect([refused.status, refused.headers.get('location'), refused.headers.get('cache-control')]).toEqual([303, '/?zurueck=offen', 'no-store'])
  expect(other.jar.size).toBe(0)
  const binding = new Map(a.jar)
  const home = await a.get(path)
  expect([home.status, home.headers.get('location'), home.headers.get('cache-control')]).toEqual([303, '/', 'no-store'])
  expect([...a.jar.keys()]).toEqual(['__Host-sitzung'])
  expect(await (await a.get('/status')).json()).toEqual({ user: expect.stringMatching(/^did:vh:/), name: 'Bea' })
  // the code is used up: the same address with the cookie the first redemption came with makes no second session
  const replay = browser(S.base)
  for (const [k, v] of binding) replay.jar.set(k, v)
  expect((await replay.get(path)).headers.get('location')).toBe('/?zurueck=offen')
  expect(replay.jar.has('__Host-sitzung')).toBe(false)
  expect((await a.get('/login/return')).headers.get('location')).toBe('/?zurueck=offen')
})

test('starts on the same device that overlap stand beside each other: each way back makes its session, and a start that fails touches no other', async () => {
  // two tabs of one browser begin at once; the browser holds a cookie for each attempt
  const a = browser(S.base)
  const [one, two] = await Promise.all([startOf(a, 'gleich'), startOf(a, 'gleich')])
  expect([...a.jar.keys()].filter((k) => k.startsWith('__Host-g_'))).toHaveLength(2)
  const w = await wallet(S.base, 7, 'Fee')
  // the way back of the first, after the second began
  const first = await w.login.confirm(await opened(w, one.link)) as { sent: { reply: { returnTo: string } } }
  const back = new URL(first.sent.reply.returnTo)
  const home = await a.get(back.pathname + back.search)
  expect(home.headers.get('location')).toBe('/')
  expect(await (await a.get('/status')).json()).toMatchObject({ name: 'Fee' })
  // the code was offered to the other attempt too, which refused it and lost nothing: its own way back works
  expect((await a.post('/abmelden')).status).toBe(200)
  const second = await w.login.confirm(await opened(w, two.link)) as { sent: { reply: { returnTo: string } } }
  const back2 = new URL(second.sent.reply.returnTo)
  expect((await a.get(back2.pathname + back2.search)).headers.get('location')).toBe('/')
  expect([...a.jar.keys()]).toEqual(['__Host-sitzung'])

  // a start that gives no attempt sets and clears no cookie: the binding of an attempt that began stands
  let n = 0
  const s = await over({
    start: async () => (++n === 1 ? { kind: 'started', attempt: 'AAAAAAAAAAAAAAAAAAAAAA', link: `${APP_LINK}#x`, requestUri: `${ORIGIN}/login/request/x`, state: 's', expiresAt: Date.now() + 300_000 } : { kind: 'full' }) as never,
    redeem: async (attempt: unknown) => (attempt === 'AAAAAAAAAAAAAAAAAAAAAA' ? { kind: 'login', did: 'did:vh:x', versionId: '1-x' } : { kind: 'unknown' }) as never,
  })
  const b = browser(s.base)
  await startOf(b, 'gleich')
  const full = await b.post('/start', { geraet: 'gleich' })
  expect([full.status, full.headers.getSetCookie()]).toEqual([503, []])
  expect((await b.get('/login/return?response_code=c')).headers.get('location')).toBe('/')
})

test('a way back is offered to a few attempts only, to each by its own cookie, and the newest start is always among them', async () => {
  const asked: string[] = [], forgotten: string[] = []
  let n = 0
  const s = await over({
    start: async () => ({ kind: 'started', attempt: `new${String(++n).padStart(2, '0')}`, link: `${APP_LINK}#x`, requestUri: `${ORIGIN}/login/request/x`, state: 's', expiresAt: Date.now() + 300_000 }) as never,
    redeem: async (attempt: unknown) => { asked.push(String(attempt)); return { kind: 'unknown' } as never },
    // an attempt is given up with its own proof, as the browser that holds its cookie could
    forget: async (attempt: unknown, proof: unknown) => { forgotten.push(`${String(attempt)} ${(proof as { binding: string }).binding}`); return { kind: 'forgotten' } as never },
  })
  const proofOf = (name: string): string => `${name} ${createHash('sha256').update(`anmeldung-demo binding secret${name}`).digest('base64url')}`
  const names = Array.from({ length: 20 }, (_, i) => `attempt${String(i).padStart(2, '0')}`)
  // around them: a name that comes twice, a name that is none, a secret that is none, other cookies, and
  // the cookies of QR codes, which a way back is never offered to and which stand in nobody's way
  const qr = Array.from({ length: 10 }, (_, i) => `__Host-v_code${i}=secret${i}`)
  const cookie = [...qr, '__Host-g_bad!=x', '__Host-g_nosecret=', '__Host-g_odd=a b', 'g_plain=x', '__Host-sitzung=x', ...names.map((name) => `__Host-g_${name}=secret${name}`)].join('; ')
  const res = await fetch(`${s.base}/login/return?response_code=c`, { headers: { Cookie: cookie }, redirect: 'manual' })
  expect(res.headers.get('location')).toBe('/?zurueck=offen')
  // the last few, in which a browser has the newest
  expect(asked).toEqual(names.slice(-16))
  // a name that comes twice is no cookie, by the one rule every cookie is read with
  asked.length = 0
  await fetch(`${s.base}/login/return?response_code=c`, { headers: { Cookie: '__Host-g_twice=a; __Host-g_twice=b; __Host-g_once=a' }, redirect: 'manual' })
  expect(asked).toEqual(['once'])

  // a browser holds no more than those: a start with as many held gives the ones in front up, at the
  // service and in the browser, and its own attempt is among the ones tried on the way back
  const b = browser(s.base)
  for (const name of names) b.jar.set(`__Host-g_${name}`, `secret${name}`)
  for (let i = 0; i < 10; i++) b.jar.set(`__Host-v_code${i}`, `secret${i}`)
  expect((await b.post('/start', { geraet: 'gleich' })).status).toBe(200)
  expect(forgotten).toEqual(names.slice(0, 13).map(proofOf))
  expect([...b.jar.keys()].filter((k) => k.startsWith('__Host-g_'))).toEqual([...names.slice(13).map((name) => `__Host-g_${name}`), '__Host-g_new01'])
  expect([...b.jar.keys()].filter((k) => k.startsWith('__Host-v_'))).toHaveLength(10)
  asked.length = 0
  await b.get('/login/return?response_code=c')
  expect(asked).toEqual([...names.slice(13), 'new01'])
  // a start for a QR code gives none of them up
  forgotten.length = 0
  await b.post('/start', { geraet: 'anderes' })
  expect([forgotten, [...b.jar.keys()].filter((k) => k.startsWith('__Host-g_')).length]).toEqual([[], 8])
  // starts that run at once each see the cookies of before and give nothing up: the browser then holds
  // more than a start leaves it with, and a way back still tries every one of them
  const many = browser(s.base)
  for (const name of names.slice(0, 7)) many.jar.set(`__Host-g_${name}`, `secret${name}`)
  forgotten.length = 0
  await Promise.all([many.post('/start', { geraet: 'gleich' }), many.post('/start', { geraet: 'gleich' }), many.post('/start', { geraet: 'gleich' })])
  const heldNow = [...many.jar.keys()].filter((k) => k.startsWith('__Host-g_')).map((k) => k.slice('__Host-g_'.length))
  expect([forgotten, heldNow.length]).toEqual([[], 10])
  asked.length = 0
  await many.get('/login/return?response_code=c')
  expect(asked).toEqual(heldNow)
})

test('a cancellation reported for a QR code is told to the page and ends nothing: another wallet’s confirmation is still collected', async () => {
  const a = browser(S.base)
  const started = await startOf(a, 'anderes')
  const w = await wallet(S.base, 8)
  expect(await w.login.cancel(await opened(w, started.link))).toMatchObject({ ok: true, sent: { state: 'started', reply: { status: 200 } } })
  expect(await (await a.get(`/status?vorgang=${started.vorgang}`)).json()).toEqual({ pending: true, cancelled: true })
  expect(a.jar.has('__Host-sitzung')).toBe(false)
  const second = await wallet(S.base, 9, 'Cem')
  expect((await second.login.confirm(await opened(second, started.link))).ok).toBe(true)
  expect(await (await a.get(`/status?vorgang=${started.vorgang}`)).json()).toMatchObject({ name: 'Cem' })
})

test('giving an attempt up: only from the page and by the browser that began; afterwards the wallet’s answer is not admitted', async () => {
  const a = browser(S.base), stranger = browser(S.base)
  const started = await startOf(a, 'anderes')
  const w = await wallet(S.base, 10)
  const request = await opened(w, started.link)
  expect((await stranger.post('/abbrechen', { vorgang: started.vorgang! })).status).toBe(200)
  expect((await a.post('/abbrechen', { vorgang: started.vorgang! }, 'https://anderswo.example')).status).toBe(403)
  expect(await (await a.get(`/status?vorgang=${started.vorgang}`)).json()).toEqual({ pending: true })
  expect((await a.post('/abbrechen', { vorgang: started.vorgang! })).status).toBe(200)
  expect(a.jar.size).toBe(0)
  expect(await w.login.confirm(request)).toMatchObject({ ok: true, sent: { state: 'started', reply: { status: 400 } } })
})

test('a start that is not the page’s starts nothing', async () => {
  const b = browser(S.base)
  expect((await b.post('/start', { geraet: 'anderes' }, 'https://anderswo.example')).status).toBe(403)
  expect((await b.post('/start', { geraet: 'anderes' }, null)).status).toBe(403)
  expect((await fetch(`${S.base}/start?geraet=anderes`)).status).toBe(404)
  expect(b.jar.size).toBe(0)
})

test('every answer of a wallet’s endpoint carries the headers of that endpoint, also a refusal', async () => {
  const headersOf = (res: Response, kind: 'log' | 'request' | 'answer', origin?: string) => {
    for (const [k, v] of Object.entries(loginResponseHeaders(kind, origin, WALLET_ORIGINS))) expect(res.headers.get(k), `${res.url} ${res.status} ${k}`).toBe(v)
  }
  headersOf(await fetch(`${S.base}/.well-known/did.jsonl`), 'log')
  headersOf(await fetch(`${S.base}/.well-known/did.jsonl`, { method: 'POST' }), 'log')
  const none = await fetch(`${S.base}/login/request/AAAAAAAAAAAAAAAAAAAAAA`)
  expect(none.status).toBe(404)
  headersOf(none, 'request')
  const b = browser(S.base)
  const started = await startOf(b, 'anderes')
  const requestUri = new URLSearchParams(started.link.slice(APP_LINK.length + 1)).get('request_uri')!
  const served = await fetch(S.base + new URL(requestUri).pathname)
  expect([served.status, served.headers.get('content-type')]).toEqual([200, REQUEST_MEDIA_TYPE])
  headersOf(served, 'request')

  const post = (o: { origin?: string, type?: string, body?: string, method?: string } = {}) =>
    fetch(`${S.base}/login/response`, { method: o.method ?? 'POST', headers: { 'Content-Type': o.type ?? 'application/x-www-form-urlencoded', ...(o.origin ? { Origin: o.origin } : {}) }, ...(o.method === 'GET' ? {} : { body: o.body ?? 'state=x&error=user_cancelled' }) })
  for (const origin of [...WALLET_ORIGINS, 'https://anderswo.example', undefined]) {
    const res = await post(origin ? { origin } : {})
    expect([res.status, res.headers.get('content-type')]).toEqual([400, 'application/json'])
    headersOf(res, 'answer', origin)
    // who may read the answer: the wallets' origins, exactly; and a cache never serves one's allowance to another
    expect(res.headers.get('access-control-allow-origin')).toBe(origin && WALLET_ORIGINS.includes(origin) ? origin : null)
    expect(res.headers.get('vary')).toBe('Origin')
    // the body is the library's, written once
    expect(JSON.parse(await res.text())).toMatchObject({ error: 'invalid_request' })
  }
  const cases: Array<[number, Parameters<typeof post>[0]]> = [
    [415, { type: 'application/json', body: '{}' }],
    [415, { type: 'text/plain' }],
    [413, { body: `state=${'x'.repeat(LOGIN_SERVICE_LIMITS.answerBytes)}` }],
    [405, { method: 'GET' }],
  ]
  for (const [status, o] of cases) {
    const res = await post({ ...o, origin: 'https://localhost' })
    expect(res.status).toBe(status)
    headersOf(res, 'answer', 'https://localhost')
    expect(await res.text()).toBe('{"error":"invalid_request"}')
  }
  // a media type with a parameter is the form all the same
  expect((await post({ type: 'application/x-www-form-urlencoded; charset=UTF-8' })).status).toBe(400)
})

/** a service on the listener whose calls a test replaces */
async function over (service: Partial<LoginService>, o: Partial<ServeOptions> = {}) {
  const base = { didLog: async () => null, requestObject: async () => null, receiveForm: async () => ({ status: 200, body: '{}' }), sweep: async () => 0 }
  const s = await serve({ service: { ...base, ...service } as LoginService, publicOrigin: ORIGIN, ...o })
  closers.push(() => new Promise<void>((done) => { s.server.close(() => done()); s.server.closeAllConnections() }))
  return { ...s, base: `http://127.0.0.1:${s.port}` }
}
/** wait for something the service must do, and say what did not happen */
async function until (what: string, done: () => boolean): Promise<void> {
  for (let i = 0; i < 400; i++) { if (done()) return; await new Promise((r) => setTimeout(r, 5)) }
  throw new Error(`the test waited in vain for ${what}`)
}
const form = (base: string, headers: Record<string, string> = {}) => fetch(`${base}/login/response`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Origin: 'https://localhost', ...headers }, body: 'state=x' })

test('the library’s status and body go out as they are; a fault of the store goes out as a 500 without a word of it, with the endpoint’s headers', async () => {
  const body = '{"redirect_uri":"https://dienst.example/login/return?response_code=c"}'
  const ok = await over({ receiveForm: async () => ({ status: 200, body }) })
  const res = await form(ok.base)
  expect([res.status, await res.text(), res.headers.get('content-type')]).toEqual([200, body, 'application/json'])
  const broken = await over({
    receiveForm: async () => { throw new Error('SQLITE_IOERR: /data/login.sqlite') },
    didLog: async () => { throw new Error('SQLITE_IOERR') },
    requestObject: async () => { throw new Error('SQLITE_IOERR') },
  })
  const failed = await form(broken.base)
  expect([failed.status, await failed.text(), failed.headers.get('access-control-allow-origin'), failed.headers.get('vary')]).toEqual([500, '{}', 'https://localhost', 'Origin'])
  for (const path of ['/.well-known/did.jsonl', '/login/request/x']) {
    const r = await fetch(broken.base + path)
    expect([r.status, await r.text(), r.headers.get('access-control-allow-origin')]).toEqual([500, '', '*'])
  }
  const gone = await over({})
  expect((await fetch(`${gone.base}/.well-known/did.jsonl`)).status).toBe(404)
})

test('answers are bounded in front of the library: per address and in all within a minute, and at once', async () => {
  let t = 1_000_000, calls = 0
  await expect(serve({ service: {} as LoginService, publicOrigin: 'http://dienst.example' })).rejects.toThrow(TypeError)
  const s = await over({ receiveForm: async () => { calls++; return { status: 200, body: '{}' } } }, { now: () => t, limits: { atOnce: 8, atOncePerAddress: 8, perAddressPerMinute: 3, perMinute: 4 }, clientAddress: 'forwarded' })
  const from = (address: string) => form(s.base, { 'X-Forwarded-For': `1.1.1.1, ${address}` })
  for (let i = 0; i < 3; i++) expect((await from('10.0.0.1')).status).toBe(200)
  // the fourth of this address: refused, in the endpoint's own form and with its headers
  const refused = await from('10.0.0.1')
  expect([refused.status, refused.headers.get('retry-after'), refused.headers.get('access-control-allow-origin'), refused.headers.get('vary'), await refused.text()]).toEqual([429, '60', 'https://localhost', 'Origin', '{"error":"invalid_request"}'])
  // the address a sender claims in front of the proxy's own word does not count
  expect((await form(s.base, { 'X-Forwarded-For': '10.0.0.2, 10.0.0.1' })).status).toBe(429)
  expect((await from('10.0.0.2')).status).toBe(200)    // another address: the fourth in all
  expect((await from('10.0.0.3')).status).toBe(429)    // the fifth in all
  expect(calls).toBe(4)
  t += 60_000                                          // the next minute
  expect((await from('10.0.0.3')).status).toBe(200)
  expect(calls).toBe(5)

  // at once: while one answer is under way a second is refused, and taken once the first has ended
  let open: () => void = () => undefined
  let under = 0
  const one = await over({ receiveForm: () => new Promise((r) => { under++; open = () => r({ status: 200, body: '{}' }) }) }, { limits: { atOnce: 1 } })
  const waiting = form(one.base)
  await until('the first answer to reach the library', () => under === 1)
  expect((await form(one.base)).status).toBe(429)
  expect(under).toBe(1)
  open()
  expect((await waiting).status).toBe(200)
  const next = form(one.base)
  await until('the next answer to reach the library', () => under === 2)
  open()
  expect((await next).status).toBe(200)

  // one address does not take every place: its third at once is refused while another address is taken
  const opens: Array<() => void> = []
  const shared = await over({ receiveForm: () => new Promise((r) => { opens.push(() => r({ status: 200, body: '{}' })) }) }, { limits: { atOnce: 8, atOncePerAddress: 2 }, clientAddress: 'forwarded' })
  const of = (address: string) => form(shared.base, { 'X-Forwarded-For': address })
  const held = [of('10.0.0.1'), of('10.0.0.1')]
  await until('two answers of one address under way', () => opens.length >= 2)
  expect((await of('10.0.0.1')).status).toBe(429)
  const neighbour = of('10.0.0.2')
  await until('the neighbour’s answer under way', () => opens.length >= 3)
  for (const o of opens) o()
  expect((await Promise.all([...held, neighbour])).map((x) => x.status)).toEqual([200, 200, 200])
  // the places are given back
  const again = of('10.0.0.1')
  await until('the place given back', () => opens.length >= 4)
  opens[3]!()
  expect((await again).status).toBe(200)
})

test('a start that gives no attempt gives no link and no cookie; a session ends after its hour', async () => {
  for (const [kind, status, error] of [['full', 503, 'busy'], ['deactivated', 410, 'ended'], ['invalid', 500, 'failed'], ['unsettled', 500, 'failed']] as const) {
    const s = await over({ start: async () => ({ kind }) as never, forget: async () => ({ kind: 'unknown' }) as never })
    for (const geraet of ['gleich', 'anderes']) {
      const b = browser(s.base)
      const res = await b.post('/start', { geraet })
      expect([res.status, await res.json()]).toEqual([status, { error }])
      expect(b.jar.size).toBe(0)
    }
  }
  // a fault of the store on the way back: no session, and the code leaves the address all the same
  const faulty = await over({ start: async () => ({ kind: 'started', attempt: 'AAAAAAAAAAAAAAAAAAAAAA', link: `${APP_LINK}#x`, requestUri: `${ORIGIN}/login/request/x`, state: 's', expiresAt: Date.now() + 300_000 }) as never, redeem: async () => { throw new Error('SQLITE_IOERR') }, forget: async () => ({ kind: 'unknown' }) as never })
  const fb = browser(faulty.base)
  await startOf(fb, 'gleich')
  const back = await fb.get('/login/return?response_code=geheim')
  expect([back.status, back.headers.get('location')]).toEqual([303, '/?zurueck=offen'])
  expect(fb.jar.has('__Host-sitzung')).toBe(false)
  let t = 5_000_000
  const s = await over({
    start: async () => ({ kind: 'started', attempt: 'AAAAAAAAAAAAAAAAAAAAAA', link: `${APP_LINK}#x`, requestUri: `${ORIGIN}/login/request/x`, state: 's', expiresAt: t + 300_000 }) as never,
    collect: async () => ({ kind: 'login', did: 'did:vh:x', versionId: '1-x', name: 'Eva' }) as never,
  }, { now: () => t })
  const b = browser(s.base)
  const started = await startOf(b, 'anderes')
  expect(await (await b.get(`/status?vorgang=${started.vorgang}`)).json()).toEqual({ user: 'did:vh:x', name: 'Eva' })
  t += 60 * 60_000
  expect(await (await b.get('/status')).json()).toEqual({ user: 'did:vh:x', name: 'Eva' })
  t += 1
  expect(await (await b.get('/status')).json()).toEqual({})
  expect(s.sessions()).toBe(0)
})

/** one request written by hand, and what came back until the service closed the connection */
const raw = (port: number, text: string, more: string[] = []): Promise<string> => new Promise((resolve) => {
  const socket = connect(port, '127.0.0.1', () => { socket.write(text); for (const m of more) socket.write(m) })
  let got = ''
  socket.on('data', (d) => { got += d.toString() })
  socket.on('close', () => resolve(got))
  // the service ends the connection once it has answered; a write after that is reset
  socket.on('error', () => undefined)
  setTimeout(() => socket.destroy(), 3000).unref()
})
const HEAD = 'POST /login/response HTTP/1.1\r\nHost: dienst.example\r\nOrigin: https://localhost\r\nContent-Type: application/x-www-form-urlencoded\r\n'

test('a body longer than the service takes is refused: at once where its length says so, and while it is read where nothing says so', async () => {
  let calls = 0
  const s = await over({ receiveForm: async () => { calls++; return { status: 200, body: '{}' } } }, { readTimeoutMs: 2000 })
  // the length is declared and no byte of the body comes: refused without waiting for the reading time
  const began = Date.now()
  const declared = await raw(s.port, `${HEAD}Content-Length: ${LOGIN_SERVICE_LIMITS.answerBytes + 1}\r\n\r\n`)
  expect(declared).toMatch(/^HTTP\/1\.1 413 /)
  expect(Date.now() - began).toBeLessThan(1500)
  // no length (chunked): counted while it is read
  const piece = 'x'.repeat(65536)
  const chunk = `${piece.length.toString(16)}\r\n${piece}\r\n`
  const chunked = await raw(s.port, `${HEAD}Transfer-Encoding: chunked\r\n\r\n`, Array.from({ length: 5 }, () => chunk))
  expect(chunked).toMatch(/^HTTP\/1\.1 413 /)
  for (const answer of [declared, chunked]) {
    expect(answer.toLowerCase()).toContain('access-control-allow-origin: https://localhost')
    expect(answer).toContain('{"error":"invalid_request"}')
  }
  expect(calls).toBe(0)
})

test('a body that does not come is given up after the reading time, and the answer carries the endpoint’s headers', async () => {
  let calls = 0
  const s = await over({ receiveForm: async () => { calls++; return { status: 200, body: '{}' } } }, { readTimeoutMs: 150 })
  const answer = await new Promise<string>((resolve, reject) => {
    const socket = connect(s.port, '127.0.0.1', () => {
      socket.write('POST /login/response HTTP/1.1\r\nHost: dienst.example\r\nOrigin: https://localhost\r\nContent-Type: application/x-www-form-urlencoded\r\nContent-Length: 100\r\n\r\nstate=')
    })
    let got = ''
    socket.on('data', (d) => { got += d.toString() })
    socket.on('close', () => resolve(got))
    socket.on('error', reject)
  })
  expect(answer).toMatch(/^HTTP\/1\.1 408 /)
  expect(answer.toLowerCase()).toContain('access-control-allow-origin: https://localhost')
  expect(answer.toLowerCase()).toContain('vary: origin')
  expect(calls).toBe(0)
})

test('a restart changes nothing about who the service is: the same DID, the same log, and the same identifier for the same person', async () => {
  const f = await fresh('12'.repeat(32))
  let running = await up(f.env)
  const log = await (await fetch(`${running.base}/.well-known/did.jsonl`)).text()
  const w = await wallet(() => running.base, 11, 'Dana')
  const a = browser(running.base)
  const s1 = await startOf(a, 'anderes')
  expect((await w.login.confirm(await opened(w, s1.link))).ok).toBe(true)
  const first = await (await a.get(`/status?vorgang=${s1.vorgang}`)).json() as { user: string }
  expect(first.user).toMatch(/^did:vh:/)
  await running.close()

  running = await up(f.env)
  expect(await (await fetch(`${running.base}/.well-known/did.jsonl`)).text()).toBe(log)
  // a session of the demo lives in memory: it is gone, and the page begins anew
  const b = browser(running.base)
  for (const [k, v] of a.jar) b.jar.set(k, v)
  expect(await (await b.get('/status')).json()).toEqual({})
  // the wallet holds the service from before: it takes it as the same service, and is the same person there
  const s2 = await startOf(b, 'anderes')
  expect(await w.login.confirm(await opened(w, s2.link))).toMatchObject({ ok: true, sent: { state: 'started', reply: { status: 200 } } })
  expect(await (await b.get(`/status?vorgang=${s2.vorgang}`)).json()).toEqual({ user: first.user, name: 'Dana' })
  expect(await w.holder.logins()).toMatchObject([{ host: 'dienst.example', service: f.did, identifier: first.user, deactivated: false }])
})

test('the service does not start where it is not itself: no store, another secret, another DID, a DID elsewhere; init runs once', async () => {
  const f = await fresh()
  await expect(init(f.env)).resolves.toBe(f.did)                                     // with SERVICE_DID: a check, nothing written
  const { SERVICE_DID: _did, ...bare } = f.env
  await expect(init(bare)).rejects.toThrow('init is run once')
  // another service on the same host, under another secret
  const other = await fresh('ef'.repeat(32))
  expect(other.did).not.toBe(f.did)
  const cases: Array<[Record<string, string>, RegExp]> = [
    [bare, /required/],
    [{ ...f.env, DATA_DIR: join(dir, 'nowhere') }, /./],
    [{ ...f.env, DATA_DIR: other.env.DATA_DIR }, /./],                                 // another service's store
    [{ ...f.env, SERVICE_DID: other.did }, /./],                                       // another service's DID
    [{ ...f.env, SECRET_FILE: place('cd'.repeat(32)).SECRET_FILE }, /./],              // another secret
    [{ ...f.env, PUBLIC_ORIGIN: 'https://anderswo.example' }, /does not live on PUBLIC_ORIGIN/],
    [{ ...f.env, PUBLIC_ORIGIN: 'http://dienst.example' }, /https origin/],
    [{ ...f.env, SERVICE_DID: 'did:key:z6Mk' }, /SERVICE_DID/],
  ]
  // a start makes nothing: no file where there was none
  const { existsSync } = await import('node:fs')
  expect(existsSync(join(dir, 'nowhere'))).toBe(false)
  for (const [i, [env, why]] of cases.entries()) {
    const started = await main(env).then((s) => s.close().then(() => 'started'), (e: unknown) => e)
    expect(started, `case ${i}`).toBeInstanceOf(Error)
    expect(String((started as Error).message), `case ${i}`).toMatch(why)
  }
  expect(existsSync(join(dir, 'nowhere'))).toBe(false)
  // a start on an empty data directory makes no store either, and init still runs there afterwards
  const { mkdirSync, readdirSync } = await import('node:fs')
  const empty = place('34'.repeat(32))
  mkdirSync(empty.DATA_DIR)
  await expect(main({ ...empty, SERVICE_DID: f.did })).rejects.toThrow('run init first')
  expect(readdirSync(empty.DATA_DIR)).toEqual([])
  // two inits at once on one data directory: one service, and the other call is refused
  const both = await Promise.allSettled([init(empty), init(empty)])
  expect(both.map((b) => b.status).sort()).toEqual(['fulfilled', 'rejected'])
  const made = (both.find((b) => b.status === 'fulfilled') as PromiseFulfilledResult<string>).value
  const one = await up({ ...empty, SERVICE_DID: made })
  expect(await verifyService(made, await (await fetch(`${one.base}/.well-known/did.jsonl`)).text(), new Date())).toMatchObject({ ok: true })
  // and the one that is itself starts
  const s = await up(f.env)
  expect((await fetch(`${s.base}/.well-known/did.jsonl`)).status).toBe(200)
})

test('a service on a port of its own: init answers a DID with the port in its host, and the service starts under it', async () => {
  const env = { ...place('56'.repeat(32)), PUBLIC_ORIGIN: 'https://dienst.example:8443' }
  const { mkdirSync } = await import('node:fs')
  mkdirSync(env.DATA_DIR)
  const did = await init(env)
  expect(did).toMatch(/^did:webvh:[^:]+:dienst\.example%3A8443$/)
  const s = await up({ ...env, SERVICE_DID: did })
  const log = await (await fetch(`${s.base}/.well-known/did.jsonl`)).text()
  expect(await verifyService(did, log, new Date())).toMatchObject({ ok: true })
  // an address the DID method cannot name: init refuses, and makes no store
  const odd = { ...place('78'.repeat(32)), PUBLIC_ORIGIN: 'https://[::1]:8443' }
  mkdirSync(odd.DATA_DIR)
  await expect(init(odd)).rejects.toThrow()
  const { readdirSync } = await import('node:fs')
  expect(readdirSync(odd.DATA_DIR)).toEqual([])
  // and the same DID without its port is not this service's
  await expect(main({ ...env, SERVICE_DID: did.replace('%3A8443', '') })).rejects.toThrow('does not live on PUBLIC_ORIGIN')
})

test('the keys come from the secret alone, by number; a secret file that is none is refused without its content', async () => {
  const secret = new Uint8Array(32).fill(7)
  const a = serviceKeys(secret), b = serviceKeys(Uint8Array.from(secret))
  const hex = (u: Uint8Array) => Buffer.from(u).toString('hex')
  const pub = async (k: ReturnType<typeof serviceKeys>, role: 'update' | 'auth', i: number) => hex((await k[role](i)).publicKey)
  expect(await pub(a, 'update', 0)).toBe(await pub(b, 'update', 0))
  const all = new Set([await pub(a, 'update', 0), await pub(a, 'update', 1), await pub(a, 'auth', 0), await pub(a, 'auth', 1), await pub(serviceKeys(new Uint8Array(32).fill(8)), 'update', 0)])
  expect(all.size).toBe(5)
  // fixed for the life of a service's DID: this key is the one a log written today commits to
  expect(await pub(serviceKeys(new Uint8Array(32)), 'auth', 0)).toMatchInlineSnapshot(`"45d600707ecd198757c724ef845b1fb8e4b2120f08a399c5fe6280e3f8c5720c"`)
  const signer = await a.auth(3)
  const signature = await signer.sign(new TextEncoder().encode('x'))
  const key = await crypto.subtle.importKey('raw', signer.publicKey, { name: 'Ed25519' }, false, ['verify'])
  expect(await crypto.subtle.verify({ name: 'Ed25519' }, key, signature, new TextEncoder().encode('x'))).toBe(true)
  for (const bad of [-1, 1.5, NaN, 2 ** 53]) expect(() => a.update(bad)).toThrow(TypeError)
  expect(() => serviceKeys(new Uint8Array(31))).toThrow(TypeError)
  const file = join(dir, 'bad-secret')
  for (const text of ['', 'geheim', 'ab'.repeat(31), 'ab'.repeat(33), 'zz'.repeat(32)]) {
    writeFileSync(file, text)
    expect(() => readSecret(file)).toThrow('64 hex digits')
    if (text) expect(() => readSecret(file)).not.toThrow(text)
  }
})

test('the page writes nothing of a login into HTML, loads nothing from elsewhere, and says what a person needs', async () => {
  const res = await fetch(`${S.base}/`)
  expect(res.headers.get('content-security-policy')).toContain("default-src 'none'")
  expect(await res.text()).toBe(PAGE)
  // the demo's page takes no notice of a `t` in its address (that is the bridge's)
  expect(PAGE).toContain('const T=null')
  // the one innerHTML is the QR code the service drew itself
  expect(PAGE.match(/innerHTML/g)).toEqual(['innerHTML'])
  expect(PAGE).toContain("$('qr').innerHTML=r.qrSvg")
  expect(PAGE).not.toMatch(/(src|href)="https?:/)
  for (const text of ['Du brauchst die Web-of-Trust-App.', 'Versuch.', 'Abgemeldet. Deine Kennung für diese Seite bleibt in deiner App; du findest sie dort im Profil.', 'Abbruch gemeldet.', 'Das Abmelden hat nicht geklappt. Du bist weiter angemeldet', 'Setze sie in dem Browser fort, in dem du sie begonnen hast']) expect(PAGE).toContain(text)
  // the service does not say who reported a cancellation, and says signed out only on its own word
  expect(PAGE).not.toContain('In der App wurde')
  expect(PAGE).toContain("if(!ok){$('abfehler').hidden=false;return}")
})

test('the operator’s script makes the secret once, complete, for its owner alone, and never writes over one that is there', async () => {
  const { execFileSync } = await import('node:child_process')
  const { mkdirSync, readFileSync, statSync, readdirSync, chmodSync } = await import('node:fs')
  const script = join(process.cwd(), 'deploy/anmeldung/make-secret.sh')
  const run = (cwd: string, ...args: string[]): { ok: boolean, out: string } => {
    try { return { ok: true, out: execFileSync('bash', [script, ...args], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }) } } catch (e) { return { ok: false, out: String((e as { stderr?: unknown }).stderr) } }
  }
  const here = join(dir, 'operator')
  mkdirSync(here)
  // (the test runs as the user who owns the file; the script hands it to uid 1000 only when root runs it)
  const mine = process.getuid!() === 1000 || process.getuid!() === 0
  const first = run(here)
  if (!mine) { expect(first).toMatchObject({ ok: false }); expect(readdirSync(here)).toEqual([]); return }
  expect(first.ok).toBe(true)
  const made = readFileSync(join(here, 'secret'), 'utf8')
  expect(made).toMatch(/^[0-9a-f]{64}$/)
  expect(statSync(join(here, 'secret')).mode & 0o777).toBe(0o400)
  expect(() => readSecret(join(here, 'secret'))).not.toThrow()
  expect(readdirSync(here)).toEqual(['secret'])                      // nothing is left beside it
  // again: refused, and the secret is the one it was
  const again = run(here)
  expect([again.ok, again.out]).toEqual([false, expect.stringContaining('exists already and is kept')])
  expect(readFileSync(join(here, 'secret'), 'utf8')).toBe(made)
  // also where the file there is empty or writable: what is there is never touched
  chmodSync(join(here, 'secret'), 0o600)
  expect(run(here).ok).toBe(false)
  expect(readFileSync(join(here, 'secret'), 'utf8')).toBe(made)
  expect(run(here, 'other').ok).toBe(true)
  expect(readFileSync(join(here, 'other'), 'utf8')).not.toBe(made)
})
