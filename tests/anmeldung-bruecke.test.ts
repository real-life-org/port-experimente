import { afterAll, beforeAll, expect, test, vi } from 'vitest'
import { createHash, randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync, readFileSync, statSync } from 'node:fs'
import { subscribe, unsubscribe } from 'node:diagnostics_channel'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHolder, seedKeys } from 'rltp-login'
import { fetchSend, limitedTransport } from 'rltp-login/login'
import { InMemoryStore } from 'rltp-login/testing'
import { BRIDGE_TIMES, serveBridge, usernameOf } from '../src/lab/anmeldung/bridge'
import { readSecret } from '../src/lab/anmeldung/keys'
import { dbPathOf, initBridge, mainBridge, oidcKeyPathOf } from '../src/lab/anmeldung/run'
import { APP_LINK, openService } from '../src/lab/anmeldung/service'
import type { LoginStore } from 'rltp-login/login-service'

// The bridge (src/lab/anmeldung/bridge.ts) over real HTTP on 127.0.0.1: a client that does what an
// OpenID Connect source of an identity provider does (the authorization request, the exchange of the code
// with its secret and the PKCE proof, /userinfo, the ID token checked against /jwks), browsers with their
// cookies, and the library's own wallet. The bridge calls itself https://bruecke.example; the client's
// address is https://sso.example and is never fetched: the test reads the redirects.

const ORIGIN = 'https://bruecke.example'
// a secret as an identity provider's generator makes one: punctuation among it, a percent sign, a plus, a colon
const CLIENT = { id: 'authentik', secret: 'p%4:x+y/z=&ä' + 'c'.repeat(30), redirect: 'https://sso.example/source/oauth/callback/wot/' }
const dir = mkdtempSync(join(tmpdir(), 'anmeldung-bruecke-'))
let S: Awaited<ReturnType<typeof bridge>>, DID: string
const closers: Array<() => Promise<void>> = []
async function until (what: string, done: () => boolean): Promise<void> {
  for (let i = 0; i < 400; i++) { if (done()) return; await new Promise((r) => setTimeout(r, 5)) }
  throw new Error(`the test waited in vain for ${what}`)
}
afterAll(async () => { for (const c of closers) await c().catch(() => undefined); rmSync(dir, { recursive: true, force: true }) })

async function bridge (name: string, more: Record<string, string> = {}) {
  const data = join(dir, `data-${name}`)
  mkdirSync(data)
  writeFileSync(join(dir, `secret-${name}`), `${createHash('sha256').update(name).digest('hex')}\n`)
  writeFileSync(join(dir, `client-${name}`), `${CLIENT.secret}\n`)
  const env = { PUBLIC_ORIGIN: ORIGIN, SECRET_FILE: join(dir, `secret-${name}`), DATA_DIR: data, PORT: '0', HOST: '127.0.0.1', OIDC_CLIENT_ID: CLIENT.id, OIDC_CLIENT_SECRET_FILE: join(dir, `client-${name}`), OIDC_REDIRECT_URI: CLIENT.redirect, ...more }
  const did = await initBridge(env)
  const s = await mainBridge({ ...env, SERVICE_DID: did })
  closers.push(s.close)
  return { ...s, base: `http://127.0.0.1:${s.port}`, did, env: { ...env, SERVICE_DID: did } }
}
beforeAll(async () => { const b = await bridge('main'); S = b; DID = b.did })

function browser (base = S.base) {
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
      take(await fetch(base + path, { method: 'POST', redirect: 'manual', headers: { ...cookie(), 'Content-Type': 'application/x-www-form-urlencoded', ...(origin ? { Origin: origin } : {}) }, body: new URLSearchParams(form).toString() })),
  }
}
async function wallet (seed: number, name?: string, base = S.base) {
  const laid: typeof fetch = (input, init) => fetch(base + String(input).slice(ORIGIN.length), { ...init, headers: { ...(init?.headers as Record<string, string>), Origin: 'https://web-of-trust.de' } })
  const holder = await createHolder({ store: new InMemoryStore(), keys: seedKeys(new Uint8Array(64).fill(seed)) }, { login: { transport: limitedTransport(fetchSend(laid)), now: () => Date.now(), appLink: APP_LINK } })
  if (name) expect((await holder.setProfile({ name }, { when: Date.now(), actId: `p-${seed}` })).ok).toBe(true)
  return holder
}
/** what the client keeps for one request: the state and the PKCE verifier */
function request (o: Record<string, string | null> = {}) {
  const verifier = randomBytes(48).toString('base64url'), state = randomBytes(12).toString('base64url')
  const q = new URLSearchParams({ client_id: CLIENT.id, redirect_uri: CLIENT.redirect, response_type: 'code', scope: 'openid email profile', state, code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256' })
  for (const [k, v] of Object.entries(o)) { if (v === null) q.delete(k); else q.set(k, v) }
  return { verifier, state, url: `/authorize?${q.toString()}` }
}
/** the client's credentials as they are (what most clients send), or form-encoded first (what RFC 6749 says) */
const basic = (id = CLIENT.id, secret = CLIENT.secret, coded = false): string => `Basic ${Buffer.from(coded ? `${encodeURIComponent(id)}:${encodeURIComponent(secret)}` : `${id}:${secret}`).toString('base64')}`
const exchange = (code: string, verifier: string, o: { auth?: string | null, redirect?: string, base?: string, form?: Record<string, string> } = {}) =>
  fetch(`${o.base ?? S.base}/token`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', ...(o.auth === null ? {} : { Authorization: o.auth ?? basic() }) }, body: new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: o.redirect ?? CLIENT.redirect, code_verifier: verifier, ...(o.form ?? {}) }).toString() })
const userinfo = (token: string, base = S.base) => fetch(`${base}/userinfo`, { headers: { Authorization: `Bearer ${token}` } })

/** the browser from the client's request to the page of the bridge: the transaction's name */
async function begun (b: ReturnType<typeof browser>, r = request()) {
  const res = await b.get(r.url)
  expect(res.status).toBe(303)
  const t = new URL(res.headers.get('location')!, ORIGIN).searchParams.get('t')!
  expect(t).toMatch(/^[A-Za-z0-9_-]{22}$/)
  return { ...r, t }
}
/** one attempt of a transaction, confirmed by a wallet on the QR way: the address the page is sent on to */
async function confirmedQr (b: ReturnType<typeof browser>, t: string, w: Awaited<ReturnType<typeof wallet>>) {
  const start = await b.post('/start', { geraet: 'anderes', t })
  expect(start.status).toBe(200)
  const started = await start.json() as { link: string, vorgang: string }
  const o = await w.login!.open(started.link)
  if (!o.ok) throw new Error(`the wallet did not open the link: ${o.reason}`)
  expect((await w.login!.confirm(o.request)).ok).toBe(true)
  return { started, answer: await (await b.get(`/status?vorgang=${started.vorgang}`)).json() as { weiter?: string, over?: boolean } }
}
/** a code: the name of its transaction, then 32 random bytes */
const CODE = /^[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{44}$/
const codeOf = (weiter: string, state: string): string => {
  const u = new URL(weiter)
  expect(u.origin + u.pathname).toBe(CLIENT.redirect)
  expect(u.searchParams.get('state')).toBe(state)
  return u.searchParams.get('code')!
}
async function checked (idToken: string, base = S.base) {
  const [h, p, sig] = idToken.split('.') as [string, string, string]
  const header = JSON.parse(Buffer.from(h, 'base64url').toString()) as { alg: string, kid: string }
  const { keys } = await (await fetch(`${base}/jwks`)).json() as { keys: Array<JsonWebKey & { kid: string }> }
  const jwk = keys.find((k) => k.kid === header.kid)!
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify'])
  expect(await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, Buffer.from(sig, 'base64url'), Buffer.from(`${h}.${p}`))).toBe(true)
  expect(header.alg).toBe('RS256')
  return JSON.parse(Buffer.from(p, 'base64url').toString()) as Record<string, unknown>
}

/** a bridge whose clock the test moves and whose store the test can make fail, with a wallet on the same clock */
async function moved (name: string) {
  const made = await bridge(name)
  await made.close()
  // `broken`: the transaction is not written; `lost`: it is written, and its answer does not come
  const at = { now: Date.now(), broken: (_keys: readonly string[]): boolean => false, lost: (_keys: readonly string[]): boolean => false, unread: false, gate: async (_keys: readonly string[]): Promise<void> => undefined, afterStart: async (): Promise<void> => undefined, forgot: [] as string[], taken: 0, swept: 0, lines: [] as string[] }
  const clock = (): number => at.now
  const opened = await openService({ publicOrigin: ORIGIN, did: made.did, secret: readSecret(made.env.SECRET_FILE), dbPath: dbPathOf(made.env.DATA_DIR), now: clock })
  const store: LoginStore = {
    transact: async (keys, change) => {
      await at.gate(keys)
      if (at.broken(keys)) throw new Error('the store fails')
      await opened.store.transact(keys, change)
      if (at.lost(keys)) throw new Error('the answer of the store is lost')
    },
    read: async (key) => { if (at.unread) throw new Error('the store fails'); return opened.store.read(key) },
    sweep: (prefix, now) => opened.store.sweep(prefix, now),
  }
  const pem = readFileSync(oidcKeyPathOf(made.env.DATA_DIR), 'utf8')
  // the library's service, with a moment the test can use after an attempt was made and before the bridge
  // hears of it, and a record of the attempts given up
  const service: typeof opened.service = {
    ...opened.service,
    start: async (...a) => { const r = await opened.service.start(...a); await at.afterStart(); return r },
    forget: async (...a) => { at.forgot.push(String(a[0])); return opened.service.forget(...a) },
    collect: async (...a) => { at.taken++; return opened.service.collect(...a) },
    redeem: async (...a) => { at.taken++; return opened.service.redeem(...a) },
    sweep: async (...a) => { at.swept++; return opened.service.sweep(...a) },
  }
  /** one more process on the same store, as it is when a second one is started beside the first */
  const beside = async (redirectUri: string, port = 0): Promise<string> => {
    const more = await serveBridge({ service, publicOrigin: ORIGIN, now: clock, port }, { clientId: CLIENT.id, clientSecret: CLIENT.secret, redirectUris: [redirectUri], signingKeyPem: pem, store })
    closers.push(() => new Promise<void>((done) => { more.server.close(() => done()); more.server.closeAllConnections() }))
    return `http://127.0.0.1:${more.port}`
  }
  const s = await serveBridge({ service, publicOrigin: ORIGIN, now: clock }, { clientId: CLIENT.id, clientSecret: CLIENT.secret, redirectUris: [CLIENT.redirect], signingKeyPem: pem, store, report: (line) => { at.lines.push(line) } })
  closers.push(() => new Promise<void>((done) => { s.server.close(() => { opened.close(); done() }); s.server.closeAllConnections() }))
  const base = `http://127.0.0.1:${s.port}`
  const b = browser(base)
  const laid: typeof fetch = (input, init) => fetch(base + String(input).slice(ORIGIN.length), { ...init, headers: { ...(init?.headers as Record<string, string>), Origin: 'https://web-of-trust.de' } })
  const walletOf = (seed: number) => createHolder({ store: new InMemoryStore(), keys: seedKeys(new Uint8Array(64).fill(seed)) }, { login: { transport: limitedTransport(fetchSend(laid)), now: clock, appLink: APP_LINK } })
  /** a request begun and an attempt of it confirmed, on the way said; nothing collected yet */
  const confirmed = async (seed: number, geraet: 'anderes' | 'gleich' = 'anderes', r?: Awaited<ReturnType<typeof begun>>) => {
    r ??= await begun(b)
    const start = await (await b.post('/start', { geraet, t: r.t })).json() as { link: string, vorgang: string }
    const w = await walletOf(seed)
    const o = await w.login!.open(start.link)
    if (!o.ok) throw new Error(o.reason)
    const d = await w.login!.confirm(o.request) as { ok: boolean, sent: { reply: { returnTo?: string } } }
    expect(d.ok).toBe(true)
    const back = d.sent.reply.returnTo ? new URL(d.sent.reply.returnTo) : null
    return { r, start, poll: `/status?vorgang=${start.vorgang}&t=${r.t}`, back: back ? back.pathname + back.search : '' }
  }
  return { at, base, b, confirmed, beside, walletOf, opened, dbPath: dbPathOf(made.env.DATA_DIR), sweep: s.sweep }
}

test('the whole way, QR: the client’s request, the app’s confirmation, the code, the tokens; the same identifier in the ID token, at /userinfo and in the wallet', async () => {
  const b = browser()
  const r = await begun(b, request({ nonce: 'n-0S6_WzA2Mj' }))
  expect((await b.get(`/?t=${r.t}`)).status).toBe(200)
  const w = await wallet(21, 'Ada Lovelace')
  const { answer } = await confirmedQr(b, r.t, w)
  const code = codeOf(answer.weiter!, r.state)
  expect(answer.weiter).toBe(`${CLIENT.redirect}?code=${code}&state=${r.state}`)
  // the attempt's cookie is gone with the hand-over; the transaction's stays until its time, so that the
  // browser can be led on again if this answer did not arrive whole
  expect([...b.jar.keys()]).toEqual([`__Host-t_${r.t}`])
  const res = await exchange(code, r.verifier)
  expect([res.status, res.headers.get('cache-control'), res.headers.get('pragma')]).toEqual([200, 'no-store', 'no-cache'])
  const tokens = await res.json() as { access_token: string, token_type: string, expires_in: number, scope: string, id_token: string }
  // the client asked for `openid email profile`: what was granted is said
  expect([tokens.token_type, tokens.expires_in, tokens.scope]).toEqual(['Bearer', 300, 'openid profile'])
  const claims = await checked(tokens.id_token)
  const [held] = await w.logins()
  expect(held).toMatchObject({ service: DID, host: 'bruecke.example' })
  const now = Math.floor(Date.now() / 1000)
  expect(claims).toEqual({ iss: ORIGIN, aud: CLIENT.id, iat: expect.any(Number), exp: expect.any(Number), nonce: 'n-0S6_WzA2Mj', sub: held!.identifier, name: 'Ada Lovelace', preferred_username: usernameOf(held!.identifier, 'Ada Lovelace') })
  expect((claims.exp as number) - (claims.iat as number)).toBe(300)
  expect(Math.abs((claims.iat as number) - now)).toBeLessThan(5)
  const info = await userinfo(tokens.access_token)
  expect([info.status, await info.json()]).toEqual([200, { sub: held!.identifier, name: 'Ada Lovelace', preferred_username: usernameOf(held!.identifier, 'Ada Lovelace') }])

  // the same person again: the same sub; without a name given: no name, a neutral user name; no nonce asked, none answered
  const again = await begun(b)
  const start = await (await b.post('/start', { geraet: 'anderes', t: again.t })).json() as { link: string, vorgang: string }
  const o = await w.login!.open(start.link)
  if (!o.ok) throw new Error(o.reason)
  await w.login!.confirm(o.request, { name: false, picture: false })
  const next = await (await b.get(`/status?vorgang=${start.vorgang}`)).json() as { weiter: string }
  const t2 = await (await exchange(codeOf(next.weiter, again.state), again.verifier)).json() as { id_token: string, access_token: string }
  const c2 = await checked(t2.id_token)
  expect([c2.sub, c2.name, c2.nonce, c2.preferred_username]).toEqual([held!.identifier, undefined, undefined, usernameOf(held!.identifier)])
  expect(await (await userinfo(t2.access_token)).json()).toEqual({ sub: held!.identifier, preferred_username: usernameOf(held!.identifier) })
})

test('the same device: the way back from the app leads on to the client with the code, in the browser that began and in no other', async () => {
  const b = browser(), other = browser()
  const r = await begun(b)
  const started = await (await b.post('/start', { geraet: 'gleich', t: r.t })).json() as { link: string }
  const w = await wallet(22, 'Bea')
  const o = await w.login!.open(started.link)
  if (!o.ok) throw new Error(o.reason)
  const d = await w.login!.confirm(o.request) as { sent: { reply: { returnTo: string } } }
  const back = new URL(d.sent.reply.returnTo)
  const path = back.pathname + back.search
  const refused = await other.get(path)
  expect([refused.status, refused.headers.get('location')]).toEqual([303, '/?zurueck=offen'])
  const on = await b.get(path)
  expect(on.status).toBe(303)
  const tokens = await (await exchange(codeOf(on.headers.get('location')!, r.state), r.verifier)).json() as { id_token: string }
  expect((await checked(tokens.id_token)).name).toBe('Bea')
  expect([...b.jar.keys()]).toEqual([`__Host-t_${r.t}`])
})

test('the answer that leads the browser on is lost: the browser that began is led on again, with a new code in place of the first, and nobody else is', async () => {
  const b = browser()
  const r = await begun(b)
  const start = await (await b.post('/start', { geraet: 'anderes', t: r.t })).json() as { link: string, vorgang: string }
  const w = await wallet(70, 'Hal')
  const o = await w.login!.open(start.link)
  if (!o.ok) throw new Error(o.reason)
  expect((await w.login!.confirm(o.request)).ok).toBe(true)
  // the browser as it is when the answer does not arrive at all: its cookies are still the ones from before
  const again = browser()
  for (const [k, v] of b.jar) again.jar.set(k, v)
  const poll = `/status?vorgang=${start.vorgang}&t=${r.t}`
  const lost = await (await b.get(poll)).json() as { weiter: string }
  const first = codeOf(lost.weiter, r.state)
  // and as it is when the head of the answer arrived and its body did not: the cookies are the ones after
  // it. It asks again as it is and is led on, with another code
  const headOnly = codeOf((await (await b.get(poll)).json() as { weiter: string }).weiter, r.state)
  expect(headOnly).not.toBe(first)
  expect((await exchange(first, r.verifier)).status).toBe(400)
  // a request another site makes this browser send is not led on (and so cannot use the code up)
  const cookies = [...again.jar].map(([k, v]) => `${k}=${v}`).join('; ')
  for (const site of ['cross-site', 'same-site', 'none']) expect(await (await fetch(S.base + poll, { headers: { Cookie: cookies, 'Sec-Fetch-Site': site } })).json(), site).not.toHaveProperty('weiter')
  // nor is a browser that holds a cookie of the transaction's name with a secret of its own
  const forger = browser()
  forger.jar.set(`__Host-t_${r.t}`, 'AAAAAAAAAAAAAAAAAAAAAA')
  expect(await (await forger.get(poll)).json()).not.toHaveProperty('weiter')
  // a stranger who knows both names is not led on; without the transaction's name nothing is resumed
  expect(await (await browser().get(poll)).json()).toEqual({})
  expect(await (await again.get(`/status?vorgang=${start.vorgang}`)).json()).not.toHaveProperty('weiter')
  // the browser that began asks again: led on, with another code; the first one is good no more
  const resumed = await (await fetch(S.base + poll, { headers: { Cookie: cookies, 'Sec-Fetch-Site': 'same-origin' } })).json() as { weiter: string }
  const second = codeOf(resumed.weiter, r.state)
  expect(second).not.toBe(headOnly)
  expect((await exchange(headOnly, r.verifier)).status).toBe(400)
  // two askings at once (a page loaded again while the poll of the page before is still under way): all
  // are led on, whichever comes first, and exactly the code of the one the store took last is good
  const both = await Promise.all([again.get(poll), again.get(poll), again.get(`/status?t=${r.t}`)])
  const codes = await Promise.all(both.map(async (res) => codeOf((await res.json() as { weiter: string }).weiter, r.state)))
  expect(new Set(codes).size).toBe(3)
  expect((await exchange(second, r.verifier)).status).toBe(400)
  // a code is the transaction's name and what was drawn for it: another drawing under the same name is no code
  expect((await exchange(`${codes[0]!.split('.')[0]}.${'A'.repeat(44)}`, r.verifier)).status).toBe(400)
  const answers = await Promise.all(codes.map(async (code) => { const res = await exchange(code, r.verifier); return { code, status: res.status, body: await res.json() as { id_token: string, access_token: string } } }))
  expect(answers.map((a) => a.status).sort()).toEqual([200, 400, 400])
  const good = answers.find((a) => a.status === 200)!
  expect((await checked(good.body.id_token)).name).toBe('Hal')
  // a code that was replaced, shown again with the right proof after the exchange, ends nothing: the
  // token stays good. The code that was exchanged, shown again, ends it
  for (const replaced of answers.filter((a) => a.status === 400)) expect((await exchange(replaced.code, r.verifier)).status).toBe(400)
  expect((await userinfo(good.body.access_token)).status).toBe(200)
  // once the code is exchanged nothing is resumed any more
  expect(await (await again.get(poll)).json()).not.toHaveProperty('weiter')
  expect((await exchange(good.code, r.verifier)).status).toBe(400)
  expect((await userinfo(good.body.access_token)).status).toBe(401)
})

test('one request ends once: of two confirmed attempts the first login makes the code, the second makes none', async () => {
  const b = browser()
  const r = await begun(b)
  // the page renewed its code: two attempts of one transaction, confirmed by two people
  const first = await (await b.post('/start', { geraet: 'anderes', t: r.t })).json() as { link: string, vorgang: string }
  const second = await (await b.post('/start', { geraet: 'anderes', t: r.t })).json() as { link: string, vorgang: string }
  const [w1, w2] = [await wallet(23, 'Erste'), await wallet(24, 'Zweite')]
  for (const [w, s] of [[w1, first], [w2, second]] as const) {
    const o = await w.login!.open(s.link)
    if (!o.ok) throw new Error(o.reason)
    expect((await w.login!.confirm(o.request)).ok).toBe(true)
  }
  const held = new Map(b.jar)
  const won = await (await b.get(`/status?vorgang=${second.vorgang}`)).json() as { weiter: string }
  const late = await (await b.get(`/status?vorgang=${first.vorgang}`)).json()
  expect(late).toEqual({ over: true })
  const tokens = await (await exchange(codeOf(won.weiter, r.state), r.verifier)).json() as { id_token: string }
  expect((await checked(tokens.id_token)).name).toBe('Zweite')
  // and nothing begins for a transaction that ended, also for a browser that kept its cookie
  expect([(await b.post('/start', { geraet: 'anderes', t: r.t })).status, (await b.post('/abbrechen-anmeldung', { t: r.t })).status]).toEqual([409, 409])
  const kept = browser()
  for (const [k, v] of held) kept.jar.set(k, v)
  expect([(await kept.post('/start', { geraet: 'anderes', t: r.t })).status, (await kept.post('/abbrechen-anmeldung', { t: r.t })).status]).toEqual([409, 409])
})

test('a code is exchanged once, by the client, with its secret, the registered address and the proof; what is wrong uses nothing up; a second exchange ends the first token', async () => {
  const b = browser()
  const r = await begun(b)
  const { answer } = await confirmedQr(b, r.t, await wallet(25, 'Cem'))
  const code = codeOf(answer.weiter!, r.state)
  const other = request()
  const wrong: Array<[number, string, Parameters<typeof exchange>[2]] | [number, string, Parameters<typeof exchange>[2], string]> = [
    [401, 'invalid_client', { auth: null }],
    [401, 'invalid_client', { auth: basic(CLIENT.id, 'd'.repeat(40)) }],
    [401, 'invalid_client', { auth: basic(CLIENT.id, CLIENT.secret.slice(0, -1)) }],
    [401, 'invalid_client', { auth: `Basic ${Buffer.from(CLIENT.id).toString('base64')}` }],
    [401, 'invalid_client', { auth: basic('another', CLIENT.secret) }],
    [401, 'invalid_client', { auth: 'Bearer x' }],
    [400, 'invalid_grant', { redirect: 'https://sso.example/another/' }],
    [400, 'unsupported_grant_type', { form: { grant_type: 'refresh_token' } }],
    [400, 'invalid_grant', {}, other.verifier],                       // the proof of another request
    [400, 'invalid_grant', {}, 'short'],
  ]
  for (const [status, error, o, verifier] of wrong) {
    const res = await exchange(code, verifier ?? r.verifier, o)
    expect([res.status, await res.json()], JSON.stringify(o)).toEqual([status, { error }])
    if (status === 401) expect(res.headers.get('www-authenticate')).toBe('Basic realm="token"')
  }
  expect((await exchange('A'.repeat(44), r.verifier)).status).toBe(400)
  // none of them used the code up; the credentials are taken form-encoded as well as as they are
  const ok = await exchange(code, r.verifier, { auth: basic(CLIENT.id, CLIENT.secret, true) })
  expect(ok.status).toBe(200)
  const tokens = await ok.json() as { access_token: string }
  expect((await userinfo(tokens.access_token)).status).toBe(200)
  // while the token is good: only the whole token as it was given is taken
  const [rowPart, random] = tokens.access_token.split('.') as [string, string]
  const flipped = (text: string): string => (text.endsWith('A') ? `${text.slice(0, -1)}B` : `${text.slice(0, -1)}A`)
  for (const token of ['', 'x', tokens.access_token.slice(1), `${rowPart}.${flipped(random)}`, `${flipped(rowPart)}.${random}`, `${rowPart}.`, rowPart, `${rowPart}.${random}x`]) expect((await userinfo(token)).status, token.slice(0, 12)).toBe(401)
  expect((await userinfo(tokens.access_token)).status).toBe(200)
  // an exchange again with a wrong proof is refused and ends nothing: the token stays good
  expect((await exchange(code, other.verifier)).status).toBe(400)
  expect((await userinfo(tokens.access_token)).status).toBe(200)
  // again with the right proof: refused, and the access token of the first exchange is good no more
  const again = await exchange(code, r.verifier)
  expect([again.status, await again.json()]).toEqual([400, { error: 'invalid_grant' }])
  const ended = await userinfo(tokens.access_token)
  expect([ended.status, ended.headers.get('www-authenticate')]).toEqual([401, 'Bearer error="invalid_token"'])
  expect((await exchange(code, r.verifier)).status).toBe(400)

  // two exchanges of one code at once: one answer with tokens at most, and then no token that is good
  const r2 = await begun(b)
  const second = await confirmedQr(b, r2.t, await wallet(28))
  const code2 = codeOf(second.answer.weiter!, r2.state)
  const both = await Promise.all([exchange(code2, r2.verifier), exchange(code2, r2.verifier)])
  expect(both.map((x) => x.status).sort()).toEqual([200, 400])
  const winner = await both.find((x) => x.status === 200)!.json() as { access_token: string }
  expect((await userinfo(winner.access_token)).status).toBe(401)
})

test('a request that is not the registered client’s stays at the bridge; every other fault goes back to the registered address with the state', async () => {
  const b = browser()
  const foreign: Array<Record<string, string | null>> = [{ client_id: 'another' }, { redirect_uri: 'https://angreifer.example/cb' }, { redirect_uri: `${CLIENT.redirect}x` }, { redirect_uri: null }, { client_id: null }]
  for (const o of foreign) {
    const res = await b.get(request(o).url)
    expect([res.status, res.headers.get('location')], JSON.stringify(o)).toEqual([400, null])
    expect(await res.text()).not.toContain('angreifer')
  }
  const cases: Array<[Record<string, string | null>, string]> = [
    [{ response_type: 'token' }, 'unsupported_response_type'],
    [{ response_type: 'code id_token' }, 'unsupported_response_type'],
    [{ scope: 'profile' }, 'invalid_scope'],
    [{ code_challenge: null }, 'invalid_request'],
    [{ code_challenge_method: 'plain' }, 'invalid_request'],
    [{ code_challenge: 'short' }, 'invalid_request'],
    [{ code_challenge: 'A'.repeat(44) }, 'invalid_request'],              // no SHA-256 in base64url
    [{ code_challenge: `${'A'.repeat(42)}B` }, 'invalid_request'],        // 43 characters that are no 32 bytes
    [{ prompt: 'none' }, 'login_required'],
    [{ prompt: 'login' }, 'invalid_request'],
    [{ max_age: '0' }, 'invalid_request'],
    [{ nonce: '' }, 'invalid_request'],
    [{ request: 'x.y.z' }, 'request_not_supported'],
    [{ request_uri: 'https://x.example/r' }, 'request_uri_not_supported'],
  ]
  for (const [o, error] of cases) {
    const r = request(o)
    const res = await b.get(r.url)
    const to = new URL(res.headers.get('location')!)
    expect([res.status, to.origin + to.pathname, to.searchParams.get('error'), to.searchParams.get('state'), to.searchParams.get('code')], JSON.stringify(o)).toEqual([303, CLIENT.redirect, error, r.state, null])
  }
  // a parameter given twice is no parameter the bridge reads one way or the other
  const twice = await b.get(`${request().url}&prompt=none&prompt=consent`)
  expect(new URL(twice.headers.get('location')!).searchParams.get('error')).toBe('invalid_request')
  expect(b.jar.size).toBe(0)
  // parameters a client may send and the bridge does not act on are taken; the request by POST as well
  const taken = await b.get(request({ display: 'page', ui_locales: 'de', acr_values: 'x', login_hint: 'ada' }).url)
  expect(new URL(taken.headers.get('location')!, ORIGIN).pathname).toBe('/')
  const r = request()
  const posted = await fetch(`${S.base}/authorize`, { method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: r.url.slice('/authorize?'.length) })
  expect(new URL(posted.headers.get('location')!, ORIGIN).searchParams.get('t')).toMatch(/^[A-Za-z0-9_-]{22}$/)
})

test('a transaction is the browser’s that began it: another browser begins no attempt for it, collects nothing of it and cannot give it up; the person can', async () => {
  const b = browser(), stranger = browser()
  const r = await begun(b)
  for (const post of [() => stranger.post('/start', { geraet: 'anderes', t: r.t }), () => stranger.post('/abbrechen-anmeldung', { t: r.t }), () => b.post('/start', { geraet: 'anderes' }), () => b.post('/start', { geraet: 'anderes', t: 'AAAAAAAAAAAAAAAAAAAAAA' })]) {
    const res = await post()
    expect([res.status, await res.json()]).toEqual([409, { error: 'over' }])
  }
  expect((await b.post('/abbrechen-anmeldung', { t: r.t }, 'https://anderswo.example')).status).toBe(403)
  // nor does a cookie of the transaction's name with a secret of the stranger's own
  const forger = browser()
  forger.jar.set(`__Host-t_${r.t}`, 'AAAAAAAAAAAAAAAAAAAAAA')
  expect([(await forger.post('/start', { geraet: 'anderes', t: r.t })).status, (await forger.post('/abbrechen-anmeldung', { t: r.t })).status]).toEqual([409, 409])
  // a stranger with the name of one of its attempts gets nothing
  const r2 = r
  const start = await (await b.post('/start', { geraet: 'anderes', t: r2.t })).json() as { vorgang: string }
  expect(await (await stranger.get(`/status?vorgang=${start.vorgang}`)).json()).toEqual({})
  // the person gives the request up while an attempt of it is open; a confirmation that comes after it makes no code
  const open = await (await b.post('/start', { geraet: 'anderes', t: r2.t })).json() as { link: string, vorgang: string }
  const gone = await b.post('/abbrechen-anmeldung', { t: r2.t })
  const late = await wallet(27)
  const lo = await late.login!.open(open.link)
  if (!lo.ok) throw new Error(lo.reason)
  expect((await late.login!.confirm(lo.request)).ok).toBe(true)
  expect(await (await b.get(`/status?vorgang=${open.vorgang}`)).json()).toEqual({ over: true })
  const to = new URL((await gone.json() as { weiter: string }).weiter)
  expect([to.origin + to.pathname, to.searchParams.get('error'), to.searchParams.get('state')]).toEqual([CLIENT.redirect, 'access_denied', r2.state])
  expect(b.jar.has(`__Host-t_${r2.t}`)).toBe(false)
  expect((await b.post('/start', { geraet: 'anderes', t: r2.t })).status).toBe(409)
})

test('the times: a request waits ten minutes for the person, a code a minute for its exchange, an access token five minutes', async () => {
  // a bridge whose clock the test moves (the service's and the bridge's are one)
  const made = await bridge('times')
  await made.close()
  let now = Date.now()
  const clock = (): number => now
  const opened = await openService({ publicOrigin: ORIGIN, did: made.did, secret: readSecret(made.env.SECRET_FILE), dbPath: dbPathOf(made.env.DATA_DIR), now: clock })
  const s = await serveBridge({ service: opened.service, publicOrigin: ORIGIN, now: clock }, { clientId: CLIENT.id, clientSecret: CLIENT.secret, redirectUris: [CLIENT.redirect], signingKeyPem: readFileSync(oidcKeyPathOf(made.env.DATA_DIR), 'utf8'), store: opened.store })
  closers.push(() => new Promise<void>((done) => { s.server.close(() => { opened.close(); done() }); s.server.closeAllConnections() }))
  const base = `http://127.0.0.1:${s.port}`
  const b = browser(base)
  const one = async (seed: number) => {
    const r = await begun(b)
    const start = await (await b.post('/start', { geraet: 'anderes', t: r.t })).json() as { link: string, vorgang: string }
    const laid: typeof fetch = (input, init) => fetch(base + String(input).slice(ORIGIN.length), { ...init, headers: { ...(init?.headers as Record<string, string>), Origin: 'https://web-of-trust.de' } })
    const w = await createHolder({ store: new InMemoryStore(), keys: seedKeys(new Uint8Array(64).fill(seed)) }, { login: { transport: limitedTransport(fetchSend(laid)), now: clock, appLink: APP_LINK } })
    const o = await w.login!.open(start.link)
    if (!o.ok) throw new Error(o.reason)
    expect((await w.login!.confirm(o.request)).ok).toBe(true)
    return { r, start }
  }
  // the code: good in its last millisecond, not after it
  for (const [after, status] of [[59_999, 200], [60_000, 400]] as const) {
    const { r, start } = await one(30 + status)
    const code = codeOf((await (await b.get(`/status?vorgang=${start.vorgang}`)).json() as { weiter: string }).weiter, r.state)
    now += after
    const res = await exchange(code, r.verifier, { base })
    expect(res.status, `a code after ${after} ms`).toBe(status)
    if (status !== 200) continue
    // the access token: five minutes from the exchange
    const { access_token: token } = await res.json() as { access_token: string }
    now += 299_999
    expect((await userinfo(token, base)).status).toBe(200)
    now += 1
    expect((await userinfo(token, base)).status).toBe(401)
  }
  // a code made anew for a browser that asks again keeps the time of the first: no minute is added
  {
    const { r, start } = await one(55)
    const poll = `/status?vorgang=${start.vorgang}&t=${r.t}`
    const held = new Map(b.jar)
    await b.get(poll)
    const again = browser(base)
    for (const [k, v] of held) again.jar.set(k, v)
    now += 59_000
    const code = codeOf((await (await again.get(poll)).json() as { weiter: string }).weiter, r.state)
    now += 999
    const late = browser(base)
    for (const [k, v] of held) late.jar.set(k, v)
    const last = codeOf((await (await late.get(poll)).json() as { weiter: string }).weiter, r.state)
    expect(last).not.toBe(code)
    now += 1                                           // the first code's minute is over
    expect((await exchange(last, r.verifier, { base })).status).toBe(400)
    expect(await (await late.get(poll)).json()).not.toHaveProperty('weiter')
  }
  // a code exchanged again after its own minute, while the token of the first exchange lives: that token ends
  {
    const { r, start } = await one(50)
    const code = codeOf((await (await b.get(`/status?vorgang=${start.vorgang}`)).json() as { weiter: string }).weiter, r.state)
    const { access_token: token } = await (await exchange(code, r.verifier, { base })).json() as { access_token: string }
    now += 120_000
    // the row lives as long as its token: a sweep after the code's minute does not take it
    await opened.store.sweep('bridge/', now)
    expect((await userinfo(token, base)).status).toBe(200)
    expect((await exchange(code, r.verifier, { base })).status).toBe(400)
    expect((await userinfo(token, base)).status).toBe(401)
  }
  // the request: an attempt begun shortly before its ten minutes end is confirmed after them: that login
  // makes no code, and nothing begins for the request any more
  const r = await begun(b)
  now += 590_000
  const start = await (await b.post('/start', { geraet: 'anderes', t: r.t })).json() as { link: string, vorgang: string }
  const laid: typeof fetch = (input, init) => fetch(base + String(input).slice(ORIGIN.length), { ...init, headers: { ...(init?.headers as Record<string, string>), Origin: 'https://web-of-trust.de' } })
  const w = await createHolder({ store: new InMemoryStore(), keys: seedKeys(new Uint8Array(64).fill(40)) }, { login: { transport: limitedTransport(fetchSend(laid)), now: clock, appLink: APP_LINK } })
  const o = await w.login!.open(start.link)
  if (!o.ok) throw new Error(o.reason)
  now += 9_999                                         // the request's last millisecond
  expect((await w.login!.confirm(o.request)).ok).toBe(true)
  now += 1
  expect(await (await b.get(`/status?vorgang=${start.vorgang}`)).json()).toEqual({ over: true })
  expect((await b.post('/start', { geraet: 'anderes', t: r.t })).status).toBe(409)
  // and in its last millisecond a login still makes the code
  const r2 = await begun(b)
  now += 590_000
  const s2 = await (await b.post('/start', { geraet: 'anderes', t: r2.t })).json() as { link: string, vorgang: string }
  const o2 = await w.login!.open(s2.link)
  if (!o2.ok) throw new Error(o2.reason)
  expect((await w.login!.confirm(o2.request)).ok).toBe(true)
  now += 9_999
  expect(await (await b.get(`/status?vorgang=${s2.vorgang}`)).json()).toHaveProperty('weiter')
})

test('what was begun under one registration makes no code under another; the number of requests begun is bounded', async () => {
  // a transaction is begun and confirmed; then the bridge comes back with another callback on the same store
  const first = await bridge('register')
  const b = browser(first.base)
  const r = await begun(b)
  const start = await (await b.post('/start', { geraet: 'anderes', t: r.t })).json() as { link: string, vorgang: string }
  const w = await wallet(60, 'Gus', first.base)
  const o = await w.login!.open(start.link)
  if (!o.ok) throw new Error(o.reason)
  expect((await w.login!.confirm(o.request)).ok).toBe(true)
  // a second one, finished under the first registration: its code is not exchanged under the second
  const r0 = await begun(b)
  const done = await confirmedQr(b, r0.t, await wallet(61, undefined, first.base))
  const code0 = codeOf(done.answer.weiter!, r0.state)
  const r1 = await begun(b)
  await first.close()
  const other = 'https://anderer.example/callback'
  const second = await mainBridge({ ...first.env, OIDC_REDIRECT_URI: other })
  closers.push(second.close)
  const base = `http://127.0.0.1:${second.port}`
  const b2 = browser(base)
  for (const [k, v] of b.jar) b2.jar.set(k, v)
  // the login the first registration's attempt brings goes nowhere, neither to the old address nor to the new
  expect(await (await b2.get(`/status?vorgang=${start.vorgang}`)).json()).toEqual({ over: true })
  expect((await b2.post('/abbrechen-anmeldung', { t: r.t })).status).toBe(409)
  expect((await b2.post('/start', { geraet: 'anderes', t: r.t })).status).toBe(409)
  expect((await exchange(code0, r0.verifier, { base, redirect: other })).status).toBe(400)
  expect((await exchange(code0, r0.verifier, { base })).status).toBe(400)
  // a third request, begun under the first registration and left open
  // (r1 below): the first registration set again brings nothing of before back
  await second.close()
  const third = await mainBridge(first.env)
  closers.push(third.close)
  const base3 = `http://127.0.0.1:${third.port}`
  const b3 = browser(base3)
  for (const [k, v] of b.jar) b3.jar.set(k, v)
  expect((await b3.post('/start', { geraet: 'anderes', t: r1.t })).status).toBe(409)
  expect((await b3.post('/abbrechen-anmeldung', { t: r1.t })).status).toBe(409)
  expect((await exchange(code0, r0.verifier, { base: base3 })).status).toBe(400)
  // what is begun now is the registration's of now, and a restart with nothing changed keeps it
  const fresh = await begun(b3)
  await third.close()
  const fourth = await mainBridge(first.env)
  closers.push(fourth.close)
  const b4 = browser(`http://127.0.0.1:${fourth.port}`)
  for (const [k, v] of b3.jar) b4.jar.set(k, v)
  expect((await b4.post('/start', { geraet: 'anderes', t: fresh.t })).status).toBe(200)

  // the bound: as many requests as the bridge is told to begin in ten minutes, the next one is told so
  const few = await bridge('few', { BRIDGE_LIMIT: '3' })
  const fb = browser(few.base)
  for (let i = 0; i < 3; i++) expect(new URL((await fb.get(request().url)).headers.get('location')!, ORIGIN).pathname).toBe('/')
  const r4 = request()
  const over = new URL((await fb.get(r4.url)).headers.get('location')!)
  expect([over.origin + over.pathname, over.searchParams.get('error'), over.searchParams.get('state')]).toEqual([CLIENT.redirect, 'temporarily_unavailable', r4.state])
  await expect(mainBridge({ ...few.env, BRIDGE_LIMIT: '0' })).rejects.toThrow('limit is a count')

  // the windows, with a clock the test moves: full until the window ends, then as many again; a clock that
  // went back begins a new window and locks nobody out
  const w10 = await bridge('window')
  await w10.close()
  let now = Date.now()
  const clock = (): number => now
  const opened = await openService({ publicOrigin: ORIGIN, did: w10.did, secret: readSecret(w10.env.SECRET_FILE), dbPath: dbPathOf(w10.env.DATA_DIR), now: clock })
  const s = await serveBridge({ service: opened.service, publicOrigin: ORIGIN, now: clock }, { clientId: CLIENT.id, clientSecret: CLIENT.secret, redirectUris: [CLIENT.redirect], signingKeyPem: readFileSync(oidcKeyPathOf(w10.env.DATA_DIR), 'utf8'), store: opened.store, limit: 2 })
  closers.push(() => new Promise<void>((done) => { s.server.close(() => { opened.close(); done() }); s.server.closeAllConnections() }))
  const wb = browser(`http://127.0.0.1:${s.port}`)
  const begins = async (): Promise<boolean> => new URL((await wb.get(request().url)).headers.get('location')!, ORIGIN).searchParams.has('t')
  expect([await begins(), await begins(), await begins()]).toEqual([true, true, false])
  now += 599_999
  expect(await begins()).toBe(false)
  now += 1
  expect([await begins(), await begins(), await begins()]).toEqual([true, true, false])
  now -= 3_600_000
  expect([await begins(), await begins(), await begins()]).toEqual([true, true, false])
})

test('a client gets what it asked for and no more: with `openid` alone the identifier, and nothing of the profile', async () => {
  const b = browser()
  const r = await begun(b, request({ scope: 'openid' }))
  const w = await wallet(80, 'Ina Only')
  const { answer } = await confirmedQr(b, r.t, w)
  // the names of the two schemes are taken in any case (RFC 9110), what follows them as it is
  const res = await exchange(codeOf(answer.weiter!, r.state), r.verifier, { auth: basic().replace('Basic', 'bASIC') })
  expect(res.status).toBe(200)
  const tokens = await res.json() as { access_token: string, scope: string, id_token: string }
  expect(tokens.scope).toBe('openid')
  const [held] = await w.logins()
  expect(await checked(tokens.id_token)).toEqual({ iss: ORIGIN, aud: CLIENT.id, iat: expect.any(Number), exp: expect.any(Number), sub: held!.identifier })
  const info = await fetch(`${S.base}/userinfo`, { headers: { Authorization: `bearer ${tokens.access_token}` } })
  expect([info.status, await info.json()]).toEqual([200, { sub: held!.identifier }])
  const last = tokens.access_token.slice(-1) === 'A' ? 'B' : 'A'
  expect((await fetch(`${S.base}/userinfo`, { headers: { Authorization: `bearer ${tokens.access_token.slice(0, -1)}${last}` } })).status).toBe(401)
  // the order and what else is asked change nothing: what the bridge knows of it, in its own order
  const r2 = await begun(b, request({ scope: 'profile address openid offline_access' }))
  const second = await confirmedQr(b, r2.t, w)
  const t2 = await (await exchange(codeOf(second.answer.weiter!, r2.state), r2.verifier)).json() as { scope: string, id_token: string }
  expect([t2.scope, (await checked(t2.id_token)).name]).toEqual(['openid profile', 'Ina Only'])
  expect((await (await fetch(`${S.base}/.well-known/openid-configuration`)).json() as { scopes_supported: string[] }).scopes_supported).toEqual(['openid', 'profile'])
})

test('the registered address keeps what it carries and carries nothing an answer sets', async () => {
  for (const name of ['code', 'state', 'error', 'error_description', 'error_uri', 'iss']) {
    await expect(mainBridge({ ...S.env, OIDC_REDIRECT_URI: `https://sso.example/cb?quelle=wot&${name}=x` }), name).rejects.toThrow(`carries the parameter ${name}`)
  }
  // an address is taken only in a writing every reader reads alike: sent to a browser as it is, each of
  // these would lead somewhere else than the URL parser says, or put what is added where no client reads it
  for (const odd of ['https:sso.example/cb', 'https:/sso.example/cb', 'https:\\\\sso.example/cb', 'https://sso.example/cb#', 'https://sso.example/cb?a=1#x', 'https://sso.example/c b', 'HTTPS://sso.example/cb', 'https:///cb', 'sso.example/cb', 'https://例.example/cb', 'https://SSO.example/cb', 'https://sso.example:443/cb', 'https://sso.example', 'https://sso.example/a/../cb', 'https://sso.example/cb?a=ä']) {
    await expect(mainBridge({ ...S.env, OIDC_REDIRECT_URI: odd }), JSON.stringify(odd)).rejects.toThrow('https address without a fragment')
  }
  // several addresses stand apart by blanks, so a blank around one is no part of it; none twice, and
  // not more than a client can sensibly have
  await expect(mainBridge({ ...S.env, OIDC_REDIRECT_URI: 'https://sso.example/cb https://sso.example/cb' })).rejects.toThrow('names an address twice')
  await expect(mainBridge({ ...S.env, OIDC_REDIRECT_URI: Array.from({ length: 9 }, (_, n) => `https://sso.example/cb${n}`).join(' ') })).rejects.toThrow('1 to 8 addresses')
  await expect(mainBridge({ ...S.env, OIDC_REDIRECT_URI: '  \n ' })).rejects.toThrow('OIDC_REDIRECT_URI')
  // the refusal says the writing that is taken, and that one is: a host outside ASCII in its `xn--` form
  await expect(mainBridge({ ...S.env, OIDC_REDIRECT_URI: 'https://例.example/cb' })).rejects.toThrow('https://xn--fsq.example/cb')
  const idn = await bridge('idn', { OIDC_REDIRECT_URI: 'https://xn--fsq.example/cb' })
  const sent = (await browser(idn.base).get(request({ redirect_uri: 'https://xn--fsq.example/cb', prompt: 'none' }).url)).headers.get('location')!
  expect(sent.startsWith('https://xn--fsq.example/cb?error=login_required')).toBe(true)
  await idn.close()
  // a start that is refused writes nothing: what was begun under the registration that stands goes on
  const kept = await bridge('kept')
  const kb = browser(kept.base)
  const open = await begun(kb)
  await kept.close()
  await expect(mainBridge({ ...kept.env, OIDC_REDIRECT_URI: 'https://sso.example/cb?code=x' })).rejects.toThrow('carries the parameter code')
  await expect(mainBridge({ ...kept.env, BRIDGE_LIMIT: '0' })).rejects.toThrow('limit is a count')
  const back = await mainBridge(kept.env)
  closers.push(back.close)
  const kb2 = browser(`http://127.0.0.1:${back.port}`)
  for (const [k, v] of kb.jar) kb2.jar.set(k, v)
  expect((await kb2.post('/start', { geraet: 'anderes', t: open.t })).status).toBe(200)

  // what the address carries stays as it was registered, character for character (a client may compare it
  // as text: `%2f` is not written anew as `%2F`), and what an answer adds comes after it
  const redirect = 'https://sso.example/cb?return=%2fhome&quelle=w%c3%b6t+x'
  const q = await bridge('query', { OIDC_REDIRECT_URI: redirect })
  const b = browser(q.base)
  const r = request({ redirect_uri: redirect, prompt: 'none', state: 'a b&c=d' })
  expect((await b.get(r.url)).headers.get('location')).toBe(`${redirect}&error=login_required&state=a%20b%26c%3Dd`)
  const ok = await begun(b, request({ redirect_uri: redirect }))
  const start = await (await b.post('/start', { geraet: 'anderes', t: ok.t })).json() as { link: string, vorgang: string }
  const w = await wallet(95, undefined, q.base)
  const o = await w.login!.open(start.link)
  if (!o.ok) throw new Error(o.reason)
  expect((await w.login!.confirm(o.request)).ok).toBe(true)
  expect((await (await b.get(`/status?vorgang=${start.vorgang}`)).json() as { weiter: string }).weiter).toMatch(new RegExp(`^${redirect.replace(/[.?+]/g, '\\$&')}&code=[A-Za-z0-9_-]{22}\\.[A-Za-z0-9_-]{44}&state=${ok.state}$`))
  // where the query begins and how it ends decides how what is added is joined
  for (const [registered, joined] of [['https://sso.example/cb?', 'https://sso.example/cb?error='], ['https://sso.example/cb?a=1&', 'https://sso.example/cb?a=1&error='], ['https://sso.example/cb?quelle=?', 'https://sso.example/cb?quelle=?&error='], ['https://sso.example/cb?a=b?c', 'https://sso.example/cb?a=b?c&error=']] as const) {
    const j = await bridge(`join-${createHash('sha256').update(registered).digest('hex').slice(0, 8)}`, { OIDC_REDIRECT_URI: registered })
    expect((await browser(j.base).get(request({ redirect_uri: registered, prompt: 'none' }).url)).headers.get('location')!.startsWith(joined), registered).toBe(true)
    await j.close()
  }
  // a start that cannot listen writes nothing either: the process that runs goes on under its registration
  const running = await begun(b, request({ redirect_uri: redirect }))
  await expect(mainBridge({ ...q.env, OIDC_REDIRECT_URI: 'https://anderer.example/cb', PORT: String(q.port) })).rejects.toThrow(/EADDRINUSE/)
  await expect(mainBridge({ ...q.env, OIDC_REDIRECT_URI: 'https://anderer.example/cb', PORT: 'keiner' })).rejects.toThrow()
  expect((await b.post('/start', { geraet: 'anderes', t: running.t })).status).toBe(200)
})

test('a store that fails: a request is told so at the client’s address; after a login was handed out the person goes on at the page, and nothing is called over that is not', async () => {
  const m = await moved('faulty')
  const codeRows = (keys: readonly string[]): boolean => keys.some((k) => k.startsWith('bridge/code/'))
  // the request itself
  m.at.broken = (keys) => keys.includes('bridge/started')
  const r = request()
  const res = await m.b.get(r.url)
  const to = new URL(res.headers.get('location')!)
  expect([res.status, to.origin + to.pathname, to.searchParams.get('error'), to.searchParams.get('state')]).toEqual([303, CLIENT.redirect, 'server_error', r.state])
  expect(m.b.jar.size).toBe(0)
  m.at.broken = () => false
  // where the store cannot say whether the address is still the registered one, nothing is sent there:
  // not for a request that could begin, and not for one with a fault of its own
  m.at.unread = true
  for (const asked of [request(), request({ prompt: 'none' })]) {
    const local = await m.b.get(asked.url)
    expect([local.status, local.headers.get('location')]).toEqual([503, null])
  }
  m.at.unread = false
  // a QR login whose code cannot be written: that attempt is gone (the library handed it out), and the
  // page is told to go on, not that the login ended. The request is open: the next attempt makes the code
  const qr = await m.confirmed(81)
  m.at.broken = codeRows
  const gone = await m.b.get(qr.poll)
  expect([gone.status, await gone.json()]).toEqual([200, {}])
  expect(m.b.jar.has(`__Host-v_${qr.start.vorgang}`)).toBe(false)
  m.at.broken = () => false
  const next = await m.confirmed(81, 'anderes', qr.r)
  expect(codeOf((await (await m.b.get(next.poll)).json() as { weiter: string }).weiter, qr.r.state)).toMatch(CODE)
  // the code was written and the store's answer did not come: the page's next asking leads the browser on
  const unknown = await m.confirmed(88)
  m.at.lost = codeRows
  expect(await (await m.b.get(unknown.poll)).json()).toEqual({})
  m.at.lost = () => false
  // (the page asks by the request's name alone: the attempt is gone for it)
  const led = codeOf((await (await m.b.get(`/status?t=${unknown.r.t}`)).json() as { weiter: string }).weiter, unknown.r.state)
  expect((await exchange(led, unknown.r.verifier, { base: m.base })).status).toBe(200)
  // on the same device: the browser leaves the address with the code, for the page of its request, and the
  // attempt's cookie is cleared; from that page the person begins again and comes through
  const same = await m.confirmed(82, 'gleich')
  expect([...m.b.jar.keys()].filter((k) => k.startsWith('__Host-g_'))).toHaveLength(1)
  m.at.broken = codeRows
  const back = await m.b.get(same.back)
  expect([back.status, back.headers.get('location'), back.headers.get('cache-control')]).toEqual([303, `/?t=${same.r.t}&zurueck=offen`, 'no-store'])
  expect([...m.b.jar.keys()].filter((k) => k.startsWith('__Host-g_'))).toEqual([])
  m.at.broken = () => false
  const again = await m.confirmed(82, 'gleich', same.r)
  expect(codeOf((await m.b.get(again.back)).headers.get('location')!, same.r.state)).toMatch(CODE)
  // and where the code was written after all, the page the browser lands on is led on
  const sameLost = await m.confirmed(96, 'gleich')
  m.at.lost = codeRows
  expect((await m.b.get(sameLost.back)).headers.get('location')).toBe(`/?t=${sameLost.r.t}&zurueck=offen`)
  m.at.lost = () => false
  expect(codeOf((await (await m.b.get(`/status?t=${sameLost.r.t}`)).json() as { weiter: string }).weiter, sameLost.r.state)).toMatch(CODE)
  // a request that ended otherwise is said to be over, on both ways
  const ended = await m.confirmed(89)
  const other = await m.confirmed(90, 'gleich', ended.r)
  await m.b.get(ended.poll)
  expect((await m.b.get(other.back)).headers.get('location')).toBe(`/?t=${ended.r.t}&zurueck=offen`)

  // what is seen run out is answered so only once the store holds it: with the store failing the answer is
  // a fault, and nothing was said that a clock going back could take back
  const c = await m.confirmed(91)
  const code = codeOf((await (await m.b.get(c.poll)).json() as { weiter: string }).weiter, c.r.state)
  const { access_token: token } = await (await exchange(code, c.r.verifier, { base: m.base })).json() as { access_token: string }
  const open = await begun(m.b)
  m.at.now += BRIDGE_TIMES.transaction
  m.at.broken = () => true
  expect((await userinfo(token, m.base)).status).toBe(500)
  expect((await m.b.post('/start', { geraet: 'anderes', t: open.t })).status).toBe(500)
  expect((await m.b.post('/abbrechen-anmeldung', { t: open.t })).status).toBe(500)
  m.at.broken = () => false
  expect((await userinfo(token, m.base)).status).toBe(401)
  expect((await m.b.post('/start', { geraet: 'anderes', t: open.t })).status).toBe(409)
})

test('a second process with another registration on the same store: the first one decides nothing any more', async () => {
  const m = await moved('beside')
  // under the first registration: a request left open, one with a confirmed attempt, a code, a token
  const open = await begun(m.b)
  const waiting = await m.confirmed(92)
  const withCode = await m.confirmed(93)
  const code = codeOf((await (await m.b.get(withCode.poll)).json() as { weiter: string }).weiter, withCode.r.state)
  const withToken = await m.confirmed(94)
  const exchanged = codeOf((await (await m.b.get(withToken.poll)).json() as { weiter: string }).weiter, withToken.r.state)
  const { access_token: token } = await (await exchange(exchanged, withToken.r.verifier, { base: m.base })).json() as { access_token: string }
  expect((await userinfo(token, m.base)).status).toBe(200)
  const sameDevice = await m.confirmed(97, 'gleich')
  // the second process starts, and the first goes on running. It starts while the first begins a request,
  // after the first's look at the registration, and the store then fails for the first: the fault is not
  // sent to the address that is the registered one no more
  const other = 'https://anderer.example/callback'
  let second = ''
  m.at.gate = async (keys) => { if (keys.includes('bridge/started') && second === '') { second = 'starting'; second = await m.beside(other) } }
  m.at.broken = (keys) => keys.includes('bridge/started')
  const midway = await m.b.get(request().url)
  expect([midway.status, midway.headers.get('location')]).toEqual([503, null])
  m.at.gate = async () => undefined
  m.at.broken = () => false
  expect(second).toMatch(/^http:/)
  // the first begins nothing: its address is the registered one no more, so nothing is sent there
  // (also where the request has a fault of its own, which would be answered at the address)
  for (const asked of [request(), request({ prompt: 'none' }), request({ scope: 'profile' }), request({ response_type: 'token' })]) {
    const refused = await m.b.get(asked.url)
    expect([refused.status, refused.headers.get('location')]).toEqual([400, null])
  }
  // and ends nothing of what it began: no attempt, no code, no exchange, no claims, no giving up
  expect((await m.b.post('/start', { geraet: 'anderes', t: open.t })).status).toBe(409)
  expect((await m.b.post('/abbrechen-anmeldung', { t: open.t })).status).toBe(409)
  // nor does it take a login out of the library, which hands one out once: the confirmed attempts stay
  // as they are (the page goes on asking, the way back keeps its code and its cookie)
  const takenBefore = m.at.taken
  expect(await (await m.b.get(waiting.poll)).json()).toEqual({ pending: true })
  expect(await (await m.b.get(waiting.poll)).json()).toEqual({ pending: true })
  const held = await m.b.get(sameDevice.back)
  expect([held.status, held.headers.get('location'), held.headers.getSetCookie()]).toEqual([503, null, []])
  // (the person is told what to do, and the library was not asked)
  expect(await held.text()).toContain('Lade die Seite neu')
  expect(m.at.taken).toBe(takenBefore)
  expect(await (await m.b.get(withCode.poll)).json()).not.toHaveProperty('weiter')
  expect((await exchange(code, withCode.r.verifier, { base: m.base })).status).toBe(400)
  expect((await userinfo(token, m.base)).status).toBe(401)
  // a start whose registration cannot be written: a request that arrived meanwhile is answered a fault at
  // the bridge, the start fails, and the registration that stands is as it was
  const port = await new Promise<number>((ok) => { const probe = createServer(); probe.listen(0, '127.0.0.1', () => { const at = (probe.address() as { port: number }).port; probe.close(() => ok(at)) }) })
  let release!: () => void
  const gateHeld = new Promise<void>((ok) => { release = ok })
  let asked = 0
  m.at.gate = async (keys) => { if (keys.length === 1 && keys[0] === 'bridge/registration') { asked++; await gateHeld; throw new Error('the store fails') } }
  const failing = m.beside('https://dritter.example/cb', port)
  failing.catch(() => undefined)
  // the registration is asked for only once the bridge listens. The request is sent then, and the store
  // is let go once the listener has taken this very request (Node says so) and its handler ran on to
  // where it waits for the registration
  let taken = false
  const seenByListener = (message: unknown): void => { const { request: incoming } = message as { request: { url?: string, socket: { localPort?: number } } }; if (incoming.socket.localPort === port && (incoming.url ?? '').startsWith('/authorize')) taken = true }
  subscribe('http.server.request.start', seenByListener)
  let pendingRequest: Promise<Response> = Promise.reject(new Error('the request was not sent'))
  pendingRequest.catch(() => undefined)
  try {
    await until('the start to ask for its registration', () => asked === 1)
    pendingRequest = fetch(`http://127.0.0.1:${port}${request({ redirect_uri: 'https://dritter.example/cb' }).url}`, { redirect: 'manual' })
    pendingRequest.catch(() => undefined)
    await until('the listener to take the request', () => taken)
    for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r))
  } finally { unsubscribe('http.server.request.start', seenByListener); release() }
  await expect(failing).rejects.toThrow('the store fails')
  const answered = await pendingRequest
  expect([answered.status, answered.headers.get('location')]).toEqual([503, null])
  m.at.gate = async () => undefined
  // the second one does its work, and takes nothing of the first's
  const b2 = browser(second)
  const r2 = request({ redirect_uri: other })
  expect(new URL((await b2.get(r2.url)).headers.get('location')!, ORIGIN).searchParams.get('t')).toMatch(/^[A-Za-z0-9_-]{22}$/)
  expect((await exchange(code, withCode.r.verifier, { base: second, redirect: other })).status).toBe(400)
  expect((await userinfo(token, second)).status).toBe(401)
})

test('what was seen run out stays run out when the clock goes back: a code, an access token, a request', async () => {
  const m = await moved('runout')
  const codeAt = async (seed: number) => {
    const c = await m.confirmed(seed)
    return { ...c, code: codeOf((await (await m.b.get(c.poll)).json() as { weiter: string }).weiter, c.r.state) }
  }
  // a code, seen at its exchange
  const a = await codeAt(83)
  m.at.now += BRIDGE_TIMES.code
  expect((await exchange(a.code, a.r.verifier, { base: m.base })).status).toBe(400)
  m.at.now -= BRIDGE_TIMES.code
  expect((await exchange(a.code, a.r.verifier, { base: m.base })).status).toBe(400)
  // a wrong proof sees nothing run out and ends nothing
  const a2 = await codeAt(84)
  m.at.now += BRIDGE_TIMES.code
  expect((await exchange(a2.code, request().verifier, { base: m.base })).status).toBe(400)
  m.at.now -= BRIDGE_TIMES.code
  expect((await exchange(a2.code, a2.r.verifier, { base: m.base })).status).toBe(200)
  // a code, seen by the browser that asks to be led on again
  const c = await codeAt(85)
  m.at.now += BRIDGE_TIMES.code
  expect(await (await m.b.get(c.poll)).json()).not.toHaveProperty('weiter')
  m.at.now -= BRIDGE_TIMES.code
  expect(await (await m.b.get(c.poll)).json()).not.toHaveProperty('weiter')
  expect((await exchange(c.code, c.r.verifier, { base: m.base })).status).toBe(400)
  // an access token
  const d = await codeAt(86)
  const { access_token: token } = await (await exchange(d.code, d.r.verifier, { base: m.base })).json() as { access_token: string }
  m.at.now += BRIDGE_TIMES.token
  expect((await userinfo(token, m.base)).status).toBe(401)
  m.at.now -= BRIDGE_TIMES.token
  expect((await userinfo(token, m.base)).status).toBe(401)
  // a request, seen where an attempt is begun for it
  const r = await begun(m.b)
  m.at.now += BRIDGE_TIMES.transaction
  expect((await m.b.post('/start', { geraet: 'anderes', t: r.t })).status).toBe(409)
  m.at.now -= BRIDGE_TIMES.transaction
  expect((await m.b.post('/start', { geraet: 'anderes', t: r.t })).status).toBe(409)
  // seen where the person gives it up
  const r2 = await begun(m.b)
  m.at.now += BRIDGE_TIMES.transaction
  expect((await m.b.post('/abbrechen-anmeldung', { t: r2.t })).status).toBe(409)
  m.at.now -= BRIDGE_TIMES.transaction
  expect((await m.b.post('/abbrechen-anmeldung', { t: r2.t })).status).toBe(409)
  // and seen where a login comes for it after its time
  // (an attempt begun shortly before the request's end, so that its login can still be taken after it)
  const r3 = await begun(m.b)
  m.at.now += BRIDGE_TIMES.transaction - 10_000
  const late = await m.confirmed(87, 'anderes', r3)
  m.at.now += 10_000
  expect(await (await m.b.get(`/status?vorgang=${late.start.vorgang}`)).json()).toEqual({ over: true })
  m.at.now -= 10_000
  expect((await m.b.post('/start', { geraet: 'anderes', t: r3.t })).status).toBe(409)
})

test('discovery and the keys say what the bridge does; the signing key is made once, kept, and only its public part is served', async () => {
  const d = await (await fetch(`${S.base}/.well-known/openid-configuration`)).json() as Record<string, unknown>
  expect(d).toMatchObject({ issuer: ORIGIN, authorization_endpoint: `${ORIGIN}/authorize`, token_endpoint: `${ORIGIN}/token`, userinfo_endpoint: `${ORIGIN}/userinfo`, jwks_uri: `${ORIGIN}/jwks`, response_types_supported: ['code'], id_token_signing_alg_values_supported: ['RS256'], token_endpoint_auth_methods_supported: ['client_secret_basic'], code_challenge_methods_supported: ['S256'], subject_types_supported: ['public'] })
  const { keys } = await (await fetch(`${S.base}/jwks`)).json() as { keys: Array<Record<string, string>> }
  expect(keys).toHaveLength(1)
  expect(Object.keys(keys[0]!).sort()).toEqual(['alg', 'e', 'kid', 'kty', 'n', 'use'])
  const path = oidcKeyPathOf(S.env.DATA_DIR)
  expect(statSync(path).mode & 0o777).toBe(0o600)
  const pem = readFileSync(path, 'utf8')
  // init again (a check, with SERVICE_DID): the key is kept, and a restart serves the same one
  expect(await initBridge(S.env)).toBe(DID)
  expect(readFileSync(path, 'utf8')).toBe(pem)
  // a key file that is none is not kept as one: init says so, and so does a start
  const broken = await bridge('broken-key')
  await broken.close()
  writeFileSync(oidcKeyPathOf(broken.env.DATA_DIR), '-----BEGIN PRIVATE KEY-----\n')
  await expect(initBridge(broken.env)).rejects.toThrow('no private key')
  await expect(mainBridge(broken.env)).rejects.toThrow('no private key')
  // what a start needs is asked before anything listens
  writeFileSync(join(dir, 'client-short'), 'kurz\n')
  await expect(mainBridge({ ...S.env, OIDC_CLIENT_SECRET_FILE: join(dir, 'client-short') })).rejects.toThrow('fewer than 32')
  for (const [env, why] of [[{ ...S.env, OIDC_CLIENT_ID: '' }, /OIDC_CLIENT_ID/], [{ ...S.env, DATA_DIR: join(dir, 'data-none') }, /signing key/], [{ ...S.env, OIDC_REDIRECT_URI: 'http://sso.example/cb' }, /https/]] as const) {
    await expect(mainBridge(env)).rejects.toThrow(why)
  }
})

test('the user name a client is proposed: plain, with a piece of the identifier, never empty, the same for the same person', () => {
  const did = 'did:vh:QmExample'
  expect(usernameOf(did, 'Ada Lovelace')).toMatch(/^ada-lovelace-[0-9a-f]{10}$/)
  expect(usernameOf(did, 'Ada Lovelace')).toBe(usernameOf(did, 'Ada Lovelace'))
  expect(usernameOf('did:vh:QmOther', 'Ada Lovelace')).not.toBe(usernameOf(did, 'Ada Lovelace'))
  expect(usernameOf(did, 'Jörg Müßig-Ångström')).toMatch(/^jorg-mu-?ig-angstrom-[0-9a-f]{10}$/)
  for (const name of [undefined, '', '   ', '😀', '---']) expect(usernameOf(did, name)).toMatch(/^wot-[0-9a-f]{10}$/)
  expect(usernameOf(did, 'x'.repeat(200)).length).toBeLessThanOrEqual(43)
  expect(BRIDGE_TIMES).toEqual({ transaction: 600_000, code: 60_000, token: 300_000 })
})

test('a request given up or run out while an attempt is made for it: no link for the wallet goes out, and the attempt is given up', async () => {
  const m = await moved('midstart')
  // the person gives the request up in another tab while the library makes the attempt
  const r = await begun(m.b)
  m.at.afterStart = async () => { m.at.afterStart = async () => undefined; expect((await m.b.post('/abbrechen-anmeldung', { t: r.t })).status).toBe(200) }
  const jar = new Map(m.b.jar)
  const start = browser(m.base)
  for (const [k, v] of jar) start.jar.set(k, v)
  const refused = await start.post('/start', { geraet: 'anderes', t: r.t })
  expect([refused.status, await refused.json(), refused.headers.getSetCookie()]).toEqual([409, { error: 'over' }, []])
  expect(m.at.forgot).toHaveLength(1)
  // its time runs out meanwhile
  const r2 = await begun(m.b)
  m.at.afterStart = async () => { m.at.afterStart = async () => undefined; m.at.now += BRIDGE_TIMES.transaction }
  const late = await m.b.post('/start', { geraet: 'gleich', t: r2.t })
  expect([late.status, await late.json()]).toEqual([409, { error: 'over' }])
  expect(m.at.forgot).toHaveLength(2)
  m.at.now -= BRIDGE_TIMES.transaction
  expect((await m.b.post('/start', { geraet: 'anderes', t: r2.t })).status).toBe(409)
  // the link cannot be written: the attempt is given up too, and the page is told a fault
  const r3 = await begun(m.b)
  m.at.broken = (keys) => keys.some((k) => k.startsWith('bridge/attempt/'))
  expect((await m.b.post('/start', { geraet: 'anderes', t: r3.t })).status).toBe(500)
  expect(m.at.forgot).toHaveLength(3)
  m.at.broken = () => false
  expect((await m.b.post('/start', { geraet: 'anderes', t: r3.t })).status).toBe(200)
  expect(m.at.forgot).toHaveLength(3)
})

test('askings that overlap: the code of the one the store took last is the good one, whichever was sent first', async () => {
  const m = await moved('order')
  const c = await m.confirmed(98)
  const first = codeOf((await (await m.b.get(c.poll)).json() as { weiter: string }).weiter, c.r.state)
  // three askings under way at once, each held where its step begins; the store takes them in an order
  // the test sets: the second, the third, and the one sent first last
  const held: Array<() => void> = []
  m.at.gate = (keys) => (keys.some((k) => k.startsWith('bridge/code/')) ? new Promise<void>((ok) => { held.push(ok) }) : Promise.resolve())
  const asked: Array<Promise<Response>> = []
  const codes: string[] = []
  try {
    for (let i = 0; i < 3; i++) {
      asked.push(m.b.get(c.poll))
      await until(`asking ${i} to reach its step`, () => held.length === i + 1)
    }
    for (const i of [1, 2, 0]) {
      held[i]!()
      codes[i] = codeOf((await (await asked[i]!).json() as { weiter: string }).weiter, c.r.state)
    }
  } finally { m.at.gate = async () => undefined; for (const go of held) go() }
  expect(new Set([first, ...codes]).size).toBe(4)
  for (const earlier of [first, codes[1]!, codes[2]!]) expect((await exchange(earlier, c.r.verifier, { base: m.base })).status).toBe(400)
  expect((await exchange(codes[0]!, c.r.verifier, { base: m.base })).status).toBe(200)
})

test('a client reached under several names: a request names one registered address, and everything that comes of it goes to that one', async () => {
  const A = 'https://sso.example/source/oauth/callback/wot/', B = 'https://auth.example/source/oauth/callback/wot/?haus=b'
  const two = await bridge('two', { OIDC_REDIRECT_URI: ` ${A}\n${B} ` })
  const b = browser(two.base)
  const through = async (redirect: string, seed: number) => {
    const r = await begun(b, request({ redirect_uri: redirect }))
    const start = await (await b.post('/start', { geraet: 'anderes', t: r.t })).json() as { link: string, vorgang: string }
    const w = await wallet(seed, undefined, two.base)
    const o = await w.login!.open(start.link)
    if (!o.ok) throw new Error(o.reason)
    expect((await w.login!.confirm(o.request)).ok).toBe(true)
    return { r, weiter: (await (await b.get(`/status?vorgang=${start.vorgang}&t=${r.t}`)).json() as { weiter: string }).weiter, poll: `/status?vorgang=${start.vorgang}&t=${r.t}` }
  }
  // each request's code goes to the address it named, as text
  const a = await through(A, 101), viaB = await through(B, 102)
  expect(a.weiter.startsWith(`${A}?code=`)).toBe(true)
  expect(viaB.weiter.startsWith(`${B}&code=`)).toBe(true)
  // led on again: to the same address
  expect((await (await b.get(viaB.poll)).json() as { weiter: string }).weiter.startsWith(`${B}&code=`)).toBe(true)
  const codeA = new URL(a.weiter).searchParams.get('code')!
  // the exchange names the address the code was sent to: the other registered one is refused and uses
  // nothing up, as is none at all
  expect((await exchange(codeA, a.r.verifier, { base: two.base, redirect: B })).status).toBe(400)
  const none = await fetch(`${two.base}/token`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Authorization: basic() }, body: new URLSearchParams({ grant_type: 'authorization_code', code: codeA, code_verifier: a.r.verifier }).toString() })
  expect(none.status).toBe(400)
  expect((await exchange(codeA, a.r.verifier, { base: two.base, redirect: A })).status).toBe(200)
  // a fault of a request and a request given up go back to the address that request named
  const faulty = request({ redirect_uri: B, prompt: 'none' })
  expect((await b.get(faulty.url)).headers.get('location')!.startsWith(`${B}&error=login_required`)).toBe(true)
  const given = await begun(b, request({ redirect_uri: B }))
  expect(((await (await b.post('/abbrechen-anmeldung', { t: given.t })).json()) as { weiter: string }).weiter.startsWith(`${B}&error=access_denied`)).toBe(true)
  // an address that is none of the registered ones stays at the bridge, also one that only looks alike
  for (const other of ['https://sso.example/source/oauth/callback/wot', 'https://auth.example/source/oauth/callback/wot/', `${A} ${B}`, 'https://evil.example/cb']) {
    const res = await b.get(request({ redirect_uri: other }).url)
    expect([res.status, res.headers.get('location')], other).toEqual([400, null])
  }
  // the addresses are a set: the same ones in another order are the same registration, and what was
  // begun goes on; one more or one fewer is another registration
  const open = await begun(b, request({ redirect_uri: A }))
  await two.close()
  const again = await mainBridge({ ...two.env, OIDC_REDIRECT_URI: `${B} ${A}` })
  closers.push(again.close)
  const b2 = browser(`http://127.0.0.1:${again.port}`)
  for (const [k, v] of b.jar) b2.jar.set(k, v)
  expect((await b2.post('/start', { geraet: 'anderes', t: open.t })).status).toBe(200)
  await again.close()
  const fewer = await mainBridge({ ...two.env, OIDC_REDIRECT_URI: A })
  closers.push(fewer.close)
  const b3 = browser(`http://127.0.0.1:${fewer.port}`)
  for (const [k, v] of b.jar) b3.jar.set(k, v)
  expect((await b3.post('/start', { geraet: 'anderes', t: open.t })).status).toBe(409)
  expect((await b3.get(request({ redirect_uri: B }).url)).status).toBe(400)
  // and one more is another registration too
  const under = await begun(b3, request({ redirect_uri: A }))
  await fewer.close()
  // (an address that sorts behind the one that stands: the set before is the beginning of the new one)
  const more = await mainBridge({ ...two.env, OIDC_REDIRECT_URI: `${A} https://zuletzt.example/cb` })
  closers.push(more.close)
  const b4 = browser(`http://127.0.0.1:${more.port}`)
  for (const [k, v] of b3.jar) b4.jar.set(k, v)
  expect((await b4.post('/start', { geraet: 'anderes', t: under.t })).status).toBe(409)
})

test('a bridge that knew one address is replaced by one that knows several: the same client and the same address are the same registration, and what was begun goes on', async () => {
  const old = await bridge('upgrade')
  const b = browser(old.base)
  const confirmedOf = async (seed: number) => {
    const r = await begun(b)
    const { answer } = await confirmedQr(b, r.t, await wallet(seed, undefined, old.base))
    return { r, code: codeOf(answer.weiter!, r.state) }
  }
  // under way before the change: a request left open, one to be given up, two codes, a token
  const open = await begun(b), given = await begun(b)
  const first = await confirmedOf(111), second = await confirmedOf(112), third = await confirmedOf(113)
  const { access_token: token } = await (await exchange(third.code, third.r.verifier, { base: old.base })).json() as { access_token: string }
  await old.close()
  // the store as the bridge before wrote it: the registration with its one address under `redirect`,
  // at a generation of its own, and rows of requests and codes that name no address
  const rewrite = async (change: (key: string, row: Record<string, unknown>) => Record<string, unknown>) => {
    const s = await openService({ publicOrigin: ORIGIN, did: old.did, secret: readSecret(old.env.SECRET_FILE), dbPath: dbPathOf(old.env.DATA_DIR) })
    try {
      for (const key of ['bridge/registration', ...[open, given, first.r, second.r, third.r].flatMap((r) => [`bridge/tx/${r.t}`, `bridge/code/${r.t}`])]) {
        await s.store.transact([key], (rows) => (rows.has(key) ? { [key]: change(key, rows.get(key) as Record<string, unknown>) as never } : {}))
      }
      return await s.store.read('bridge/registration')
    } finally { s.close() }
  }
  expect(await rewrite((key, row) => {
    if (key === 'bridge/registration') return { client: CLIENT.id, redirect: CLIENT.redirect, gen: 7 }
    const { redirect: _named, ...rest } = row
    return { ...rest, gen: 7 }
  })).toEqual({ client: CLIENT.id, redirect: CLIENT.redirect, gen: 7 })

  // the bridge of now, with the same client and the same one address: the same generation
  const now = await mainBridge(old.env)
  closers.push(now.close)
  const base = `http://127.0.0.1:${now.port}`
  const b2 = browser(base)
  for (const [k, v] of b.jar) b2.jar.set(k, v)
  // the open request goes on, and a login of it makes its code for the address it was asked under
  const went = await confirmedQr(b2, open.t, await wallet(114, undefined, base))
  expect(went.answer.weiter!.startsWith(`${CLIENT.redirect}?code=`)).toBe(true)
  expect((await exchange(codeOf(went.answer.weiter!, open.state), open.verifier, { base })).status).toBe(200)
  // a code made before is exchanged at its address, and at no other; a token given before is good
  expect((await exchange(first.code, first.r.verifier, { base, redirect: 'https://sso.example/another/' })).status).toBe(400)
  expect((await exchange(first.code, first.r.verifier, { base })).status).toBe(200)
  expect((await userinfo(token, base)).status).toBe(200)
  // a request given up goes back to that address
  expect(((await (await b2.post('/abbrechen-anmeldung', { t: given.t })).json()) as { weiter: string }).weiter.startsWith(`${CLIENT.redirect}?error=access_denied`)).toBe(true)
  await now.close()
  // the registration is kept in the form of now, at the generation it had
  expect(await rewrite((_key, row) => row)).toEqual({ client: CLIENT.id, redirects: [CLIENT.redirect], gen: 7 })

  // an address more is another registration: what was begun before makes nothing, also the rows that name no address
  const more = await mainBridge({ ...old.env, OIDC_REDIRECT_URI: `${CLIENT.redirect} https://auth.example/source/oauth/callback/wot/` })
  closers.push(more.close)
  const base2 = `http://127.0.0.1:${more.port}`
  expect((await exchange(second.code, second.r.verifier, { base: base2 })).status).toBe(400)
  expect((await userinfo(token, base2)).status).toBe(401)
  const b3 = browser(base2)
  for (const [k, v] of b.jar) b3.jar.set(k, v)
  expect(await (await b3.get(`/status?t=${second.r.t}`)).json()).not.toHaveProperty('weiter')
  await more.close()
  // a row that names no address means the one address of its registration. Were such a row ever of a
  // generation with several (none is written so), it would mean none of them, not the first
  expect(await rewrite((key, row) => (key === 'bridge/registration' ? row : { ...row, gen: 8 }))).toMatchObject({ gen: 8 })
  const again = await mainBridge({ ...old.env, OIDC_REDIRECT_URI: `${CLIENT.redirect} https://auth.example/source/oauth/callback/wot/` })
  closers.push(again.close)
  expect((await exchange(second.code, second.r.verifier, { base: `http://127.0.0.1:${again.port}` })).status).toBe(400)
})

test('after a login nothing of the person stays in the store’s files but the identifier and the head of its log', async () => {
  const m = await moved('spurlos')
  const standsIn = (text: string): string[] => ['', '-wal', '-shm'].filter((x) => existsSync(m.dbPath + x) && readFileSync(m.dbPath + x).includes(text)).map((x) => x || 'file')
  // a person with a name and a picture logs in on both ways; one code is exchanged, one is left to run out
  // (the smallest JPEG there is: one pixel)
  const picture = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA='
  const login = async (geraet: 'anderes' | 'gleich') => {
    const r = await begun(m.b, request({ nonce: 'NONCE-MARKE-0123456789' }))
    const start = await (await m.b.post('/start', { geraet, t: r.t })).json() as { link: string, vorgang: string }
    const o = await w.login!.open(start.link)
    if (!o.ok) throw new Error(o.reason)
    const d = await w.login!.confirm(o.request) as { ok: boolean, sent: { reply: { returnTo?: string } } }
    expect(d.ok).toBe(true)
    const back = d.sent.reply.returnTo ? new URL(d.sent.reply.returnTo) : null
    const weiter = back ? (await m.b.get(back.pathname + back.search)).headers.get('location')! : (await (await m.b.get(`/status?vorgang=${start.vorgang}&t=${r.t}`)).json() as { weiter: string }).weiter
    return { r, code: codeOf(weiter, r.state) }
  }
  const w = await m.walletOf(120)
  expect((await w.setProfile({ name: 'NAMENS-MARKE Lovelace', image: picture }, { when: m.at.now, actId: 'p' })).ok).toBe(true)
  const qr = await login('anderes'), same = await login('gleich')
  const tokens = await (await exchange(qr.code, qr.r.verifier, { base: m.base })).json() as { access_token: string, id_token: string }
  expect(await checked(tokens.id_token, m.base)).toMatchObject({ name: 'NAMENS-MARKE Lovelace', picture })
  const [held] = await w.logins()
  // while the login is under way its rows are there: this is what has to go
  expect(standsIn('NAMENS-MARKE')).not.toEqual([])
  // everything runs out, and the service sweeps as its timer does
  m.at.now += 3_600_000
  await m.opened.service.sweep()
  await m.opened.store.sweep('bridge/', m.at.now)
  for (const gone of ['NAMENS-MARKE', picture.slice(0, 60), 'NONCE-MARKE', qr.r.state, same.r.state, qr.r.t, same.code.split('.')[1]!, tokens.access_token.split('.')[1]!]) expect(standsIn(gone), gone.slice(0, 24)).toEqual([])
  // what stays about the person, and is meant to: the identifier, with the head of its log (a key change
  // would not lock an old key out otherwise). And the same person is the same again
  expect(standsIn(held!.identifier)).toEqual(['file'])
  const again = await login('anderes')
  const t2 = await (await exchange(again.code, again.r.verifier, { base: m.base })).json() as { id_token: string }
  expect((await checked(t2.id_token, m.base)).sub).toBe(held!.identifier)
})

test('the bridge says what it did in counts by kind, every ten minutes where there was anything, and keeps no record of a request', async () => {
  const m = await moved('zaehler')
  // the sweep is what the service's timer runs every minute: the test runs it itself
  const said = async (): Promise<string> => { const before = m.at.lines.length; await m.sweep(); expect(m.at.lines).toHaveLength(before + 1); return m.at.lines.at(-1)! }
  // a login that comes through, a request with a fault, one that is not the client's, one given up, a
  // wrong secret, a code that is none, a token that is none
  const w = await m.walletOf(130)
  expect((await w.setProfile({ name: 'ZAEHL-MARKE' }, { when: m.at.now, actId: 'p' })).ok).toBe(true)
  const r = await begun(m.b)
  const start = await (await m.b.post('/start', { geraet: 'anderes', t: r.t })).json() as { link: string, vorgang: string }
  const o = await w.login!.open(start.link)
  if (!o.ok) throw new Error(o.reason)
  expect((await w.login!.confirm(o.request)).ok).toBe(true)
  const code = codeOf((await (await m.b.get(`/status?vorgang=${start.vorgang}&t=${r.t}`)).json() as { weiter: string }).weiter, r.state)
  const { access_token: token } = await (await exchange(code, r.verifier, { base: m.base })).json() as { access_token: string }
  expect((await userinfo(token, m.base)).status).toBe(200)
  // every answer of the bridge's own endpoints that is no success, each kind of it: the test keeps its own
  // tally of the answers it got, and the bridge's counts must come to the same
  const got: Record<string, number> = {}
  const refusal = async (what: string, answer: Promise<Response>, status: number): Promise<void> => { expect((await answer).status, what).toBe(status); got[what] = (got[what] ?? 0) + 1 }
  await refusal('authorize refused: login_required', m.b.get(request({ prompt: 'none' }).url), 303)
  await refusal('authorize refused: not the client', m.b.get(request({ client_id: 'another' }).url), 400)
  await refusal('authorize refused: method', fetch(`${m.base}/authorize`, { method: 'PUT' }), 405)
  const given = await begun(m.b)
  expect((await m.b.post('/abbrechen-anmeldung', { t: given.t })).status).toBe(200)
  await refusal('giving up refused: over', m.b.post('/abbrechen-anmeldung', { t: given.t }), 409)
  await refusal('giving up refused: forbidden', m.b.post('/abbrechen-anmeldung', { t: given.t }, 'https://anderswo.example'), 403)
  await refusal('attempt refused: over', m.b.post('/start', { geraet: 'anderes', t: given.t }), 409)
  await refusal('token refused: invalid_client', exchange(code, r.verifier, { base: m.base, auth: basic(CLIENT.id, 'd'.repeat(40)) }), 401)
  await refusal('token refused: invalid_client', exchange(code, r.verifier, { base: m.base, auth: null }), 401)
  await refusal('token refused: invalid_grant', exchange(`${r.t}.${'A'.repeat(44)}`, r.verifier, { base: m.base }), 400)
  await refusal('token refused: invalid_grant', exchange('no-code', r.verifier, { base: m.base }), 400)
  await refusal('token refused: unsupported_grant_type', exchange(code, r.verifier, { base: m.base, form: { grant_type: 'refresh_token' } }), 400)
  await refusal('token refused: invalid_request', fetch(`${m.base}/token`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: basic() }, body: '{}' }), 400)
  await refusal('token refused: method', fetch(`${m.base}/token`), 405)
  // a token that is none, one that is no token at all, and no header: each is a refusal, and each is counted
  await refusal('userinfo refused: invalid_token', userinfo(`${r.t}.${'A'.repeat(44)}`, m.base), 401)
  await refusal('userinfo refused: invalid_token', userinfo('x', m.base), 401)
  await refusal('userinfo refused: invalid_token', fetch(`${m.base}/userinfo`), 401)
  await refusal('userinfo refused: method', fetch(`${m.base}/userinfo`, { method: 'DELETE' }), 405)
  // nothing is said before the time is up
  m.at.now += 599_999
  await m.sweep()
  expect(m.at.lines).toEqual([])
  m.at.now += 1
  const line = await said()
  expect(line.startsWith('Brücke, letzte 10 min: ')).toBe(true)
  const counted = Object.fromEntries(line.slice('Brücke, letzte 10 min: '.length).split(', ').map((part) => { const at = part.lastIndexOf(' '); return [part.slice(0, at), Number(part.slice(at + 1))] }))
  expect(counted).toEqual({ ...got, 'authorize begun': 2, 'login: code made': 1, 'request given up': 1, 'token given': 1, 'userinfo given': 1 })
  expect(Object.keys(counted)).toEqual(Object.keys(counted).slice().sort())
  // no identifier, no name, no name of a request, no state, no code in it
  const [held] = await w.logins()
  for (const none of [held!.identifier, 'ZAEHL-MARKE', r.t, r.state, code, 'did:']) expect(line.includes(none), none).toBe(false)
  // where nothing happened nothing is said, and the counts begin anew
  m.at.now += 600_000
  await m.sweep()
  expect(m.at.lines).toHaveLength(1)
  await m.b.get(request({ prompt: 'none' }).url)
  m.at.now += 600_000
  expect(await said()).toBe('Brücke, letzte 20 min: authorize refused: login_required 1')
})

test('a start that fails has swept nothing, one that comes through sweeps at once; a reporter that fails takes nothing with it', async () => {
  const m = await moved('fehlstart')
  // the start of this bridge came through: the library's rows were swept once, without waiting a minute
  await until('the sweep of the start', () => m.at.swept === 1)
  // a row of a login that ran out, left in the store (nothing swept it yet)
  const c = await m.confirmed(140)
  m.at.now += 3_600_000
  const key = `bridge/attempt/${c.start.vorgang}`
  expect(await m.opened.store.read(key)).toBeDefined()
  // a second start on the same store that fails at its registration: nothing was swept, neither the
  // bridge's rows nor the library's
  // (the minutes of the timer are the test's to move, and only they: everything else runs as it is. The
  // registration is held while two minutes pass, so a timer that ran before the start stands would tick)
  let asked = 0, letFail!: () => void
  const held = new Promise<void>((ok) => { letFail = ok })
  m.at.gate = async (keys) => { if (keys.length === 1 && keys[0] === 'bridge/registration') { asked++; await held; throw new Error('the store fails') } }
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
  try {
    const failing = m.beside('https://dritter.example/cb')
    failing.catch(() => undefined)
    await until('the start to ask for its registration', () => asked === 1)
    vi.advanceTimersByTime(120_000)
    for (let i = 0; i < 5; i++) await new Promise((done) => setImmediate(done))
    expect(m.at.swept).toBe(1)
    letFail()
    await expect(failing).rejects.toThrow('the store fails')
    vi.advanceTimersByTime(120_000)
    for (let i = 0; i < 5; i++) await new Promise((done) => setImmediate(done))
    expect([await m.opened.store.read(key) !== undefined, m.at.swept]).toEqual([true, 1])
    // a start that comes through sweeps at once and then every minute
    m.at.gate = async () => undefined
    await m.beside(CLIENT.redirect)
    await until('the sweep of the new start', () => m.at.swept === 2)
    vi.advanceTimersByTime(60_000)
    await until('the first tick of its timer', () => m.at.swept === 3)
  } finally { vi.useRealTimers(); letFail(); m.at.gate = async () => undefined }
  expect(await m.opened.store.read(key)).toBeUndefined()
  // (the row for what follows: another login that ran out)
  const c2 = await m.confirmed(142)
  m.at.now += 3_600_000
  const keyB = `bridge/attempt/${c2.start.vorgang}`
  const sweptHere = m.at.swept
  // the counts are taken by something that throws: the rows are swept all the same, and the next line comes
  await m.b.get(request({ prompt: 'none' }).url)
  m.at.now += 600_000
  let fails = true
  const lines: string[] = []
  m.at.lines.push = (line: string) => { if (fails) throw new Error('the reporter fails'); return lines.push(line) }
  await m.sweep()
  fails = false
  expect([await m.opened.store.read(keyB), m.at.swept]).toEqual([undefined, sweptHere + 1])
  await m.b.get(request({ prompt: 'none' }).url)
  m.at.now += 600_000
  await m.sweep()
  expect(lines).toEqual(['Brücke, letzte 10 min: authorize refused: login_required 1'])
  // a start that comes through sweeps as soon as it stands: a row that ran out goes without a minute's wait
  const d = await m.confirmed(141)
  m.at.now += 3_600_000
  const key2 = `bridge/attempt/${d.start.vorgang}`
  const sweptBefore = m.at.swept
  await m.beside('https://vierter.example/cb')
  await until('the new start to sweep', () => m.at.swept === sweptBefore + 1)
  let there = true
  for (let i = 0; i < 400 && there; i++) { there = await m.opened.store.read(key2) !== undefined; if (there) await new Promise((r) => setTimeout(r, 5)) }
  expect(there).toBe(false)
})
