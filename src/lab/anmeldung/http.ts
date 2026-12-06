// The demo's HTTP part. Node only; the browser's sessions are cookies.
//
// Routes a wallet uses (each answer, also an error, carries the headers of its endpoint,
// `loginResponseHeaders`):
//   GET  /.well-known/did.jsonl      the service's DID log
//   GET  /login/request/<id>         the signed request of an open attempt
//   POST /login/response             the wallet's answer (form); status and body are the library's
// Routes the page uses (same origin; the POSTs check `Origin`):
//   GET  /                           the page
//   POST /start                      begin an attempt: `geraet=gleich` on this device, else a QR code
//   GET  /status[?vorgang=]          the signed-in login; with `vorgang`, collect an admitted attempt
//   GET  /login/return?response_code=   the way back from the app on the same device
//   POST /abbrechen                  give an attempt up
//   POST /abmelden                   end the session
//
// The service checks nothing itself: what the library does not hand out as a login makes no session.
// A session is made only in the browser that began the attempt. `start` draws a secret for the attempt,
// sets it as a cookie and gives the library its hash as the attempt's binding; collecting, redeeming and
// giving up send the hash of the cookie they came with.
// Every attempt has a cookie of its own, on both ways (`__Host-v_<attempt>` for a QR code,
// `__Host-g_<attempt>` for the same device): tabs and starts that overlap stand beside each other, and no
// answer of one start touches the cookie of another.
//   - QR: the attempt's name is in the page, which asks for it by name.
//   - the same device: the way back is a navigation that carries only the code. The service offers the
//     code to each same-device attempt this browser holds a cookie for (the last `RETURN_TRIES`), and the
//     one it belongs to takes it; an attempt the code is not for refuses it and uses nothing up. A start
//     leaves a browser with `RETURN_HELD` of these cookies at most and gives the ones in front up (an
//     attempt of another tab of the same browser may be among them). A way back that arrives in another
//     browser finds no cookie and makes no session.
// Every cookie carries the `__Host-` prefix (with `Secure`, `Path=/`, no `Domain`): a browser takes such a
// cookie only from this very host, so another site under the same parent domain cannot plant a binding or
// a session. A name that comes twice in a request is read as absent.

import { createHash, randomBytes } from 'node:crypto'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import QRCode from 'qrcode'
import { REQUEST_MEDIA_TYPE } from 'rltp-login/login'
import { LOGIN_PATHS, LOGIN_SERVICE_LIMITS, PICKUP_LIFETIME_MS, CODE_LIFETIME_MS, loginResponseHeaders, type LoginResponseKind, type LoginService } from 'rltp-login/login-service'
import { PAGE } from './page'

export const LOG_PATH = '/.well-known/did.jsonl'
/** the origins the Web of Trust app sends its answer from: the web app, the Android shell, the iOS shell */
export const WALLET_ORIGINS: readonly string[] = ['https://web-of-trust.de', 'https://localhost', 'capacitor://localhost']
/** a signed-in session lives one hour, in memory: it does not outlive a restart */
export const SESSION_LIFETIME_MS = 60 * 60_000
export const SWEEP_EVERY_MS = 60_000
/** how many answers of wallets are checked at once (in all and from one address), and how many are taken in a
 *  minute, from one address and in all: reading an answer may be asked of the service by anyone, so it is bounded in front of the library */
export interface AnswerLimits { atOnce: number, atOncePerAddress: number, perAddressPerMinute: number, perMinute: number }
export const ANSWER_LIMITS: Readonly<AnswerLimits> = Object.freeze({ atOnce: 8, atOncePerAddress: 2, perAddressPerMinute: 30, perMinute: 600 })

const SIGNED_IN = '__Host-sitzung'
/** the cookie of an attempt, by its way: one the page asks for by name (QR), one the way back is offered to
 *  (the same device). Apart, so that cookies of the one way never stand in the way of the other */
const BINDING = '__Host-v_', RETURNING = '__Host-g_'
/** how many same-device attempts a browser is left with after a start, and how many a way back is offered
 *  to. Starts that run at the same instant each see the cookies of before and may leave more than
 *  `RETURN_HELD` together; a way back tries twice as many, so it takes nine such starts at once before an
 *  attempt is not tried */
export const RETURN_HELD = 8
export const RETURN_TRIES = 16
const TOKEN = /^[A-Za-z0-9_-]{1,64}$/
const cookieOf = (req: IncomingMessage, name: string): string | null => {
  let found: string | null = null
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const at = part.indexOf('=')
    if (at <= 0 || part.slice(0, at).trim() !== name) continue
    if (found !== null) return null
    found = part.slice(at + 1).trim()
  }
  return found
}
const fresh = (): string => randomBytes(16).toString('base64url')
/** what the library keeps of a browser's secret: its hash, so the store never holds what the cookie holds */
const bindingOf = (secret: string): string => createHash('sha256').update(`anmeldung-demo binding ${secret}`).digest('base64url')

export interface ServeOptions {
  service: LoginService
  /** the address people open; the service's DID lives on it */
  publicOrigin: string
  port?: number
  host?: string                                   // default 127.0.0.1
  now?: () => number
  walletOrigins?: readonly string[]
  limits?: Partial<AnswerLimits>
  /** how long the body of a wallet's POST is read, in ms (default: the library's limit) */
  readTimeoutMs?: number
  /** the address of who sent a request, for the bound per address: `socket` (default), or `forwarded` behind
   *  one proxy that appends the peer to `X-Forwarded-For` (the last entry is the proxy's own word) */
  clientAddress?: 'socket' | 'forwarded'
}

type Login = { user: string, name?: string, picture?: string }
/** the login the library hands out for an attempt */
export type Handed = { did: string, name?: string, picture?: string }

/** What the shared part hands a front to answer with. */
export interface Tools {
  readonly publicOrigin: string
  now(): number
  cookie(name: string, value: string, maxAgeS?: number): string
  cookieOf(req: IncomingMessage, name: string): string | null
  fresh(): string
  send(res: ServerResponse, status: number, headers: Record<string, string | string[]>, body?: string): void
  json(res: ServerResponse, status: number, o: unknown, more?: Record<string, string | string[]>): void
  html(res: ServerResponse, status: number, body: string, more?: Record<string, string | string[]>): void
  /** a POST of the page: from this origin, with a small form; null where it is not (the caller answers) */
  ownPost(req: IncomingMessage, res: ServerResponse): Promise<URLSearchParams | null>
  /** the body of a POST, counted while it is read and given up after the reading time */
  bodyOf(req: IncomingMessage, maxBytes: number): Promise<{ text: string } | { error: 413 | 408 | 400 }>
  readonly NO_STORE: Record<string, string>
}

/**
 * What stands behind the login with the app: the wallet's three exchanges, the attempts and their binding
 * to a browser are the same for everyone (this file); what a login is good for is the front's. The demo
 * makes a session of it (below); the bridge hands it on as OpenID Connect (bridge.ts). A front is handed
 * no secret of an attempt, and gets a login only from `collect` and `redeem` of the library, for an
 * attempt the asking browser holds the cookie of; with a login it gets no request at all. (Where a front
 * is handed a request, for its own cookies, it could read the others' too: a front is this service's own
 * code, not a guest.)
 */
export interface Front {
  /** GET / */
  page(req: IncomingMessage, res: ServerResponse, url: URL): void | Promise<void>
  /** the page asks to begin an attempt: what it will belong to (a text the front knows), or `refused` where
   *  the front has answered itself */
  begin(req: IncomingMessage, res: ServerResponse, form: URLSearchParams): Promise<{ belongs: string | null } | 'refused'>
  /** an attempt began, before the browser hears of it: false where it belongs to nothing any more (the
   *  attempt is then given up, and the page is told that the login is over) */
  began(attempt: string, belongs: string | null): boolean | Promise<boolean>
  /** whether this front may take a login out of the library now. Asked before a login is collected or
   *  redeemed: what the library hands out it hands out once */
  mayTake(): boolean | Promise<boolean>
  /** GET /status, before anything is collected: true where the front has answered */
  status(req: IncomingMessage, res: ServerResponse, url: URL): boolean | Promise<boolean>
  /** the library handed a login out for `attempt`; `clear` is the Set-Cookie that ends the attempt's cookie */
  login(res: ServerResponse, handed: Handed, attempt: string, way: 'collect' | 'redeem', clear: string): void | Promise<void>
  /** any route the shared part does not know: true where the front has answered */
  other(req: IncomingMessage, res: ServerResponse, url: URL): boolean | Promise<boolean>
  sweep(): void | Promise<void>
}

/** Start the demo's HTTP part over an opened service. Port 0 picks a free one. */
export async function serve (opts: ServeOptions): Promise<{ server: Server, port: number, sessions: () => number, sweep: () => Promise<void> }> {
  let count = (): number => 0
  const s = await serveWith(opts, (tools) => {
    const demo = demoFront(tools)
    count = demo.sessions
    return demo.front
  })
  // the start is complete: what ran out while nothing ran goes now, and the timer runs from here
  s.beginSweeping()
  return { server: s.server, port: s.port, sweep: s.sweep, sessions: () => count() }
}

/** The demo's front: a login makes a session of the page, in memory. */
function demoFront (t: Tools): { front: Front, sessions: () => number } {
  const sessions = new Map<string, { login: Login, at: number }>()
  const signedIn = (req: IncomingMessage): Login | null => {
    const id = t.cookieOf(req, SIGNED_IN)
    const s = id ? sessions.get(id) : undefined
    if (!s) return null
    if (t.now() - s.at > SESSION_LIFETIME_MS) { sessions.delete(id!); return null }
    return s.login
  }
  /** the one way a session is made: from a login the library handed out */
  const signIn = (handed: Handed, clear: string): { cookies: string[], login: Login } => {
    const login: Login = { user: handed.did, ...(handed.name !== undefined ? { name: handed.name } : {}), ...(handed.picture !== undefined ? { picture: handed.picture } : {}) }
    const id = t.fresh()
    sessions.set(id, { login, at: t.now() })
    return { cookies: [t.cookie(SIGNED_IN, id, SESSION_LIFETIME_MS / 1000), clear], login }
  }
  const front: Front = {
    page: (_req, res) => t.html(res, 200, PAGE, t.NO_STORE),
    begin: async () => ({ belongs: null }),
    began: () => true,
    mayTake: () => true,
    status: (req, res) => {
      const login = signedIn(req)
      if (login) t.json(res, 200, login)
      return login !== null
    },
    login: (res, handed, _attempt, way, clear) => {
      const s = signIn(handed, clear)
      // on the same device the code leaves the address bar with the redirect
      if (way === 'redeem') t.send(res, 303, { Location: '/', ...t.NO_STORE, 'Set-Cookie': s.cookies })
      else t.json(res, 200, s.login, { 'Set-Cookie': s.cookies })
    },
    other: async (req, res, url) => {
      if (req.method !== 'POST' || url.pathname !== '/abmelden') return false
      if (await t.ownPost(req, res) === null) { t.json(res, 403, { error: 'forbidden' }); return true }
      const id = t.cookieOf(req, SIGNED_IN)
      if (id) sessions.delete(id)
      t.json(res, 200, {}, { 'Set-Cookie': [t.cookie(SIGNED_IN, '', 0)] })
      return true
    },
    sweep: () => { const now = t.now(); for (const [id, s] of sessions) if (now - s.at > SESSION_LIFETIME_MS) sessions.delete(id) },
  }
  return { front, sessions: () => sessions.size }
}

/** The shared part with a front of the caller's. */
export async function serveWith (opts: ServeOptions, makeFront: (tools: Tools) => Front): Promise<{ server: Server, port: number, sweep: () => Promise<void>, beginSweeping: () => void }> {
  const { service, publicOrigin } = opts
  const now = opts.now ?? Date.now
  const wallets = opts.walletOrigins ?? WALLET_ORIGINS
  const limits = { ...ANSWER_LIMITS, ...(opts.limits ?? {}) }
  const readTimeoutMs = opts.readTimeoutMs ?? LOGIN_SERVICE_LIMITS.readTimeoutMs
  if (!publicOrigin.startsWith('https://') || new URL(publicOrigin).origin !== publicOrigin) throw new TypeError('serve: publicOrigin is an https origin')
  // the bound in front of the library: answers under way, and answers taken in the running minute
  let atOnce = 0
  const atOnceBy = new Map<string, number>()
  let minute = { from: now(), all: 0, by: new Map<string, number>() }

  const cookie = (name: string, value: string, maxAgeS?: number): string =>
    `${name}=${value}; HttpOnly; Secure; SameSite=Lax; Path=/${maxAgeS !== undefined ? `; Max-Age=${Math.max(0, Math.ceil(maxAgeS))}` : ''}`
  const send = (res: ServerResponse, status: number, headers: Record<string, string | string[]>, body = ''): void => { res.writeHead(status, headers); res.end(body) }
  const NO_STORE = { 'Cache-Control': 'no-store' }
  const json = (res: ServerResponse, status: number, o: unknown, more: Record<string, string | string[]> = {}): void =>
    send(res, status, { 'Content-Type': 'application/json', ...NO_STORE, ...more }, JSON.stringify(o))
  const html = (res: ServerResponse, status: number, body: string, more: Record<string, string | string[]> = {}): void =>
    send(res, status, { 'Content-Type': 'text/html; charset=utf-8', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; connect-src 'self'; base-uri 'none'; form-action 'none'", ...more }, body)

  /** the headers of a wallet's endpoint, fixed before anything of the request is read */
  const wire = (kind: LoginResponseKind, req: IncomingMessage): Record<string, string> => loginResponseHeaders(kind, req.headers.origin, wallets)

  /** the body of a POST: counted while it is read, given up after the reading time */
  const bodyOf = (req: IncomingMessage, maxBytes: number, timeoutMs: number): Promise<{ text: string } | { error: 413 | 408 | 400 }> =>
    new Promise((resolve) => {
      const declared = Number(req.headers['content-length'])
      if (Number.isFinite(declared) && declared > maxBytes) { resolve({ error: 413 }); return }
      const chunks: Buffer[] = []
      let size = 0, done = false
      const end = (r: { text: string } | { error: 413 | 408 | 400 }): void => { if (done) return; done = true; clearTimeout(timer); resolve(r) }
      // the reading stops; the connection is closed by whoever answers, after the answer went out
      const timer = setTimeout(() => { req.pause(); end({ error: 408 }) }, timeoutMs)
      req.on('data', (chunk: Buffer) => {
        if (done) return
        size += chunk.length
        if (size > maxBytes) { req.pause(); end({ error: 413 }); return }
        chunks.push(chunk)
      })
      // the bytes as they came; what is no UTF-8 becomes U+FFFD and is no form the library takes
      req.on('end', () => end({ text: Buffer.concat(chunks).toString('utf8') }))
      req.on('error', () => end({ error: 400 }))
      req.on('aborted', () => end({ error: 400 }))
    })
  const isForm = (req: IncomingMessage): boolean => (req.headers['content-type'] ?? '').split(';')[0]!.trim().toLowerCase() === 'application/x-www-form-urlencoded'
  const addressOf = (req: IncomingMessage): string => {
    if (opts.clientAddress === 'forwarded') {
      const last = String(req.headers['x-forwarded-for'] ?? '').split(',').pop()?.trim()
      if (last) return last
    }
    return req.socket.remoteAddress ?? 'unknown'
  }
  /** whether one more answer is taken now; counts it where it is, and answers how to give its place back */
  const admit = (req: IncomingMessage): null | (() => void) => {
    const t = now()
    if (t - minute.from >= 60_000 || t < minute.from) minute = { from: t, all: 0, by: new Map() }
    const who = addressOf(req), n = minute.by.get(who) ?? 0, under = atOnceBy.get(who) ?? 0
    if (atOnce >= limits.atOnce || under >= limits.atOncePerAddress || minute.all >= limits.perMinute || n >= limits.perAddressPerMinute) return null
    minute.all++
    minute.by.set(who, n + 1)
    atOnce++
    atOnceBy.set(who, under + 1)
    let given = false
    return () => {
      if (given) return
      given = true
      atOnce--
      const left = (atOnceBy.get(who) ?? 1) - 1
      if (left > 0) atOnceBy.set(who, left)
      else atOnceBy.delete(who)
    }
  }

  /** the same-device attempts this browser holds a cookie for: name and secret, each cookie read by the one rule */
  const attemptsOf = (req: IncomingMessage): Array<{ attempt: string, secret: string }> => {
    const names = new Set<string>()
    for (const part of (req.headers.cookie ?? '').split(';')) {
      const name = part.slice(0, Math.max(0, part.indexOf('='))).trim()
      if (name.startsWith(RETURNING) && TOKEN.test(name.slice(RETURNING.length))) names.add(name)
    }
    const held: Array<{ attempt: string, secret: string }> = []
    for (const name of names) {
      const secret = cookieOf(req, name)
      if (secret !== null && TOKEN.test(secret)) held.push({ attempt: name.slice(RETURNING.length), secret })
    }
    return held
  }
  /** a POST of the page: from this origin, with a small form */
  const ownPost = async (req: IncomingMessage, res: ServerResponse): Promise<URLSearchParams | null> => {
    if (req.headers.origin !== publicOrigin) return null
    const body = await bodyOf(req, 2048, readTimeoutMs)
    if ('text' in body) return new URLSearchParams(body.text)
    res.on('finish', () => req.destroy())
    return null
  }

  const front = makeFront({ publicOrigin, now, cookie, cookieOf, fresh, send, json, html, ownPost, bodyOf: (req, maxBytes) => bodyOf(req, maxBytes, readTimeoutMs), NO_STORE })

  const handle = async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const url = new URL(req.url ?? '/', publicOrigin), path = url.pathname

    // ── the wallet's three exchanges ────────────────────────────────────
    if (path === LOG_PATH) {
      const headers = wire('log', req)
      try {
        if (req.method !== 'GET') { send(res, 405, { ...headers, Allow: 'GET' }); return }
        const log = await service.didLog()
        if (log === null) send(res, 404, headers)
        else send(res, 200, { ...headers, 'Content-Type': 'text/jsonl; charset=utf-8' }, log)
      } catch { if (!res.headersSent) send(res, 500, headers) }
      return
    }
    if (path.startsWith(LOGIN_PATHS.request)) {
      const headers = wire('request', req)
      try {
        if (req.method !== 'GET') { send(res, 405, { ...headers, Allow: 'GET' }); return }
        const jwt = await service.requestObject(path.slice(LOGIN_PATHS.request.length))
        if (jwt === null) send(res, 404, headers)
        else send(res, 200, { ...headers, 'Content-Type': REQUEST_MEDIA_TYPE }, jwt)
      } catch { if (!res.headersSent) send(res, 500, headers) }
      return
    }
    if (path === LOGIN_PATHS.response) {
      const headers = { ...wire('answer', req), 'Content-Type': 'application/json' }
      // a refusal reads no (more of a) body: the connection ends with the answer
      const refuse = (status: number, more: Record<string, string> = {}): void => {
        res.on('finish', () => req.destroy())
        send(res, status, { ...headers, Connection: 'close', ...more }, '{"error":"invalid_request"}')
      }
      let done: null | (() => void) = null
      try {
        if (req.method !== 'POST') { refuse(405, { Allow: 'POST' }); return }
        if (!isForm(req)) { refuse(415); return }
        done = admit(req)
        if (done === null) { refuse(429, { 'Retry-After': '60' }); return }
        const body = await bodyOf(req, LOGIN_SERVICE_LIMITS.answerBytes, readTimeoutMs)
        if ('error' in body) { refuse(body.error); return }
        const reply = await service.receiveForm(body.text)
        // the library's own status and body, as it wrote them
        send(res, reply.status, headers, reply.body)
      } catch {
        // nothing of the store or of the fault goes out
        if (!res.headersSent) send(res, 500, headers, '{}')
      } finally { done?.() }
      return
    }

    // ── the page ────────────────────────────────────────────────────────
    if (req.method === 'GET' && path === '/') { await front.page(req, res, url); return }
    if (req.method === 'POST' && path === '/start') {
      const form = await ownPost(req, res)
      if (form === null) { json(res, 403, { error: 'forbidden' }); return }
      const asked = await front.begin(req, res, form)
      if (asked === 'refused') return
      const same = form.get('geraet') === 'gleich'
      const secret = fresh()
      const started = await service.start(same ? 'same-device' : 'cross-device', { binding: bindingOf(secret) })
      if (started.kind !== 'started') {
        // no link and no cookie for anything but a started attempt; the page says which it was
        const [status, error] = started.kind === 'full' ? [503, 'busy'] : started.kind === 'deactivated' ? [410, 'ended'] : [500, 'failed']
        json(res, status, { error })
        return
      }
      // what the attempt belongs to may have ended while the library made it: then nobody gets its link
      let linked = false
      try { linked = await front.began(started.attempt, asked.belongs) } finally {
        if (!linked) await service.forget(started.attempt, { binding: bindingOf(secret) }).catch(() => undefined)
      }
      if (!linked) { json(res, 409, { error: 'over' }); return }
      // the cookie outlives the request's window by the time an admitted login waits to be taken
      const lifeS = (started.expiresAt - now() + (same ? CODE_LIFETIME_MS : PICKUP_LIFETIME_MS)) / 1000 + 5
      const cookies = [cookie((same ? RETURNING : BINDING) + started.attempt, secret, lifeS)]
      // a way back is offered to a few attempts, so a browser is left with fewer than those: with a new
      // one the ones in front (a browser sends the older first) are given up, each with its own proof, as
      // the browser itself could. The newest is among the tried
      if (same) {
        const held = attemptsOf(req)
        for (const old of held.slice(0, Math.max(0, held.length - (RETURN_HELD - 1)))) {
          await service.forget(old.attempt, { binding: bindingOf(old.secret) }).catch(() => undefined)
          cookies.push(cookie(RETURNING + old.attempt, '', 0))
        }
      }
      // how long the attempt's window still runs, by the service's clock: the page counts from its own
      const reply = { link: started.link, expiresAt: started.expiresAt, lifeMs: Math.max(0, started.expiresAt - now()) }
      json(res, 200, same ? reply : { ...reply, vorgang: started.attempt, qrSvg: await QRCode.toString(started.link, { type: 'svg', margin: 2, errorCorrectionLevel: 'L' }) }, { 'Set-Cookie': cookies })
      return
    }
    if (req.method === 'GET' && path === '/status') {
      if (await front.status(req, res, url)) return
      const attempt = url.searchParams.get('vorgang') ?? ''
      const secret = TOKEN.test(attempt) ? cookieOf(req, BINDING + attempt) : null
      if (secret === null || !TOKEN.test(secret)) { json(res, 200, {}); return }
      // not this process's to take: the attempt stays as it is, and the page asks again
      if (!(await front.mayTake())) { json(res, 200, { pending: true }); return }
      const r = await service.collect(attempt, { binding: bindingOf(secret) })
      if (r.kind === 'login') { await front.login(res, r, attempt, 'collect', cookie(BINDING + attempt, '', 0)); return }
      if (r.kind === 'pending') { json(res, 200, { pending: true, ...(r.notice === 'user_cancelled' ? { cancelled: true } : {}) }); return }
      // nothing to wait for any more: the page begins anew. Refused and unknown look alike and use nothing up
      json(res, 200, r.kind === 'blocked' || r.kind === 'gone' ? { again: true } : {})
      return
    }
    if (req.method === 'GET' && path === LOGIN_PATHS.return) {
      const code = url.searchParams.get('response_code') ?? ''
      // not this process's to take: the code stays in the address and unused, for the next try
      if (!(await front.mayTake())) { html(res, 503, '<!doctype html><html lang="de"><meta charset="utf-8"><title>Anmeldung</title><p>Die Anmeldung kann gerade nicht abgeschlossen werden. Lade die Seite neu.</p>', { ...NO_STORE, 'Retry-After': '1' }); return }
      // the code is offered to the attempts this browser began; the one it is for takes it, the others
      // refuse it and use nothing up. A fault is answered like every other case
      for (const held of attemptsOf(req).slice(-RETURN_TRIES)) {
        const r = await service.redeem(held.attempt, code, { binding: bindingOf(held.secret) }).catch(() => null)
        if (r?.kind !== 'login') continue
        await front.login(res, r, held.attempt, 'redeem', cookie(RETURNING + held.attempt, '', 0))
        return
      }
      // one answer for every other case (a browser that did not begin, a code that is none, a time that ran
      // out), and the code leaves the address here too: the page says how to go on
      send(res, 303, { Location: '/?zurueck=offen', ...NO_STORE })
      return
    }
    if (req.method === 'POST' && path === '/abbrechen') {
      const form = await ownPost(req, res)
      if (form === null) { json(res, 403, { error: 'forbidden' }); return }
      const attempt = form.get('vorgang') ?? ''
      const secret = TOKEN.test(attempt) ? cookieOf(req, BINDING + attempt) : null
      if (secret !== null && TOKEN.test(secret)) {
        await service.forget(attempt, { binding: bindingOf(secret) })
        json(res, 200, {}, { 'Set-Cookie': [cookie(BINDING + attempt, '', 0)] })
      } else json(res, 200, {})
      return
    }
    if (await front.other(req, res, url)) return
    send(res, 404, NO_STORE)
  }

  const listener = (req: IncomingMessage, res: ServerResponse): void => {
    handle(req, res).catch(() => { if (!res.headersSent) res.writeHead(500, NO_STORE); res.end() })
  }
  // a request's head is read within the same time as a body, and that is looked after every second (Node
  // looks every 30 s by itself, which would let a head take that long)
  const server = createServer({ connectionsCheckingInterval: 1000 }, listener)
  server.headersTimeout = Math.max(1000, readTimeoutMs)
  // a port that cannot be had (taken, or none) is the start's error, not a fault thrown past it
  await new Promise<void>((ok, fail) => {
    server.once('error', fail)
    server.listen(opts.port ?? 0, opts.host ?? '127.0.0.1', () => { server.off('error', fail); ok() })
  })
  /** What ran out is removed: the front's rows and the library's. A fault of one part takes nothing of
   *  the other with it. */
  const sweep = async (): Promise<void> => {
    try { await front.sweep() } catch { /* the next minute tries again */ }
    await service.sweep().catch(() => undefined)
  }
  /**
   * The one place sweeping begins: the first sweep at once, and the timer for every minute after it.
   * Whoever starts the service calls it once the start is complete, and nothing sweeps before: a start
   * that fails has removed nothing, by its first sweep or by a tick of a timer that ran too early. A
   * second call begins nothing more.
   */
  let sweeping = false
  const beginSweeping = (): void => {
    if (sweeping) return
    sweeping = true
    void sweep()
    const timer = setInterval(() => { void sweep() }, SWEEP_EVERY_MS)
    timer.unref?.()
    server.on('close', () => clearInterval(timer))
  }
  const addr = server.address()
  return { server, port: typeof addr === 'object' && addr ? addr.port : (opts.port ?? 0), sweep, beginSweeping }
}
