// The bridge: the login with the Web of Trust app, handed on as OpenID Connect to one client (an
// identity provider such as Authentik, which takes the bridge as a source). Node only.
//
//   browser ─▶ client ─▶ /authorize ─▶ the page (QR code / button) ─▶ the app confirms
//   browser ◀─ client ◀─ redirect with a code ◀─ the library handed a login out
//             client ─▶ /token (code, its secret, the PKCE proof) ─▶ ID token and access token
//             client ─▶ /userinfo (access token) ─▶ sub, name, preferred_username, picture
//
// Inside it is the demo's login (http.ts: the wallet's exchanges, the attempts, their binding to a
// browser); this file is the front that says what a login is good for. It checks no token of a person, no
// log and no window: a login is what `collect` and `redeem` of the library handed out, and nothing else
// makes a code.
//
// What holds:
//   - One request of the client is one transaction, and it ends once: with the first login one of its
//     attempts brings (the page may renew its QR code, so there may be several), with the person giving
//     it up, or with its time. The end and the code are written in one step; a later login of another
//     attempt of the same transaction changes nothing and makes no second code.
//   - A transaction belongs to the browser that began it (a cookie of its own, its hash in the row), and
//     every attempt belongs to its transaction from before the browser hears of the attempt.
//   - A request names one of the client's registered addresses (a client reached under several names
//     has one for each), and everything that comes of the request goes to that one and nowhere else: its
//     code, its faults, its being given up. The code is good for 60 seconds and for one exchange, by the
//     client with its secret, the `redirect_uri` the code was sent to and the PKCE proof (S256,
//     required). A wrong secret or a wrong proof uses nothing up and ends nothing. A second exchange of a
//     code with the right proof is refused, and the access token of the first is good no more, for as long
//     as that token would have lived; an ID token already handed out stays valid until it runs out, and
//     what the client made of it is the client's. A code and its access token are one row, so the
//     exchange, the refusal and the end of the token are each one step on that row.
//   - The browser that began a transaction can be led on to the client again while the code is neither
//     exchanged nor run out (the one answer that leads it on may get lost): the code is then replaced by a
//     new one in one step. There is never more than one code that is good, and its time is the first one's.
//   - A transaction and a code belong to the registration they were made under (the client's id and its
//     address, as a generation kept in the store): after a change of either what was begun before makes no
//     code and no token, also where the earlier registration is set again. Every judgement is one step
//     that reads the registration's row in its own transaction (`step`): a process that still runs under
//     an earlier registration decides nothing.
//   - What was seen run out stays run out, written where it was seen: a code at its exchange or where the
//     browser asks to be led on again, an access token at /userinfo, a transaction where an attempt is
//     begun for it, where it is given up and where a login comes for it. A clock that goes back brings
//     none of them back. Seeing and writing are one step: nothing is answered that the store does not hold.
//   - Two scopes are known, `openid` and `profile`; a request is granted those of them it asks for. Name,
//     user name and picture are given with `profile` only.
//   - No more requests are begun in one window of ten minutes than the bridge is told to take (`limit`);
//     the windows are fixed, so up to twice that many may be open across the edge of two. A request of the
//     client makes a row, so their number is bounded where they are made. A clock that went back begins a
//     new window.
//   - `sub` is the person's DID as the library handed it out, in the ID token and at /userinfo alike.
//     The bridge gives no identifier of its own. Name and picture go along where the person gave them
//     and the client asked for `profile`.
//   - What the bridge keeps: rows of a transaction, a code and an access token (codes and tokens only as
//     hashes), each with its end, swept with the service's rows. About a person it keeps nothing beyond
//     what the library keeps.
//
// Not there, and said so to the client: `auth_time` (the library does not hand out when a login was
// admitted), hence `max_age` and `prompt=login` are refused; `prompt=none` is `login_required`; there is
// no session at the bridge, every login goes through the app once.

import { createHash, createPrivateKey, createPublicKey, createSign, timingSafeEqual, type KeyObject } from 'node:crypto'
import type { IncomingMessage, Server, ServerResponse } from 'node:http'
import type { LoginStore, RowWrites } from 'rltp-login/login-service'
import { serveWith, type Front, type Handed, type ServeOptions, type Tools } from './http'
import { pageOf } from './page'

/** how long a request of the client waits for the person, a code for its exchange, an access token for
 *  its use, in ms */
export const BRIDGE_TIMES = Object.freeze({ transaction: 10 * 60_000, code: 60_000, token: 5 * 60_000 })
const TX = '__Host-t_'
const TOKEN = /^[A-Za-z0-9_-]{1,64}$/
/** a code and an access token: the transaction's name, then 32 random bytes */
const NAMED = /^([A-Za-z0-9_-]{1,64})\.([A-Za-z0-9_-]{44})$/
/** RFC 7636: a code challenge and a verifier are 43 to 128 unreserved characters */
const PKCE = /^[A-Za-z0-9._~-]{43,128}$/
/** the S256 challenge of any verifier: 32 bytes in base64url (the last character carries four bits) */
const CHALLENGE = /^[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048]$/
/** how many requests of the client are begun in one window of ten minutes, unless the bridge is told
 *  otherwise. The windows are fixed, one after the other: across the edge of two, up to twice as many
 *  requests may be open at once */
export const BRIDGE_LIMIT = 2000
const STATE_MAX = 1024
/** How often the bridge says what it did, where it did anything: counts by kind and nothing else. The
 *  bridge keeps no record of a request (no identifier, no address, no time of its own): an operator sees
 *  that logins come through or fail, and which kind of refusal there was, not who or from where */
export const COUNT_EVERY_MS = 10 * 60_000
/** how many addresses a client may be registered with */
const REDIRECTS_MAX = 8
/** the scopes the bridge knows: `openid` (the identifier) and `profile` (name, user name, picture). A request
 *  is granted those of them it asks for, and nothing beyond */
const SCOPES = ['openid', 'profile'] as const

export interface BridgeConfig {
  /** the one client: its id, its secret, and the addresses a code may go to (one at least; a client
   *  that is reached under several names has one for each). A request names one of them, and everything
   *  that comes of that request goes to that one */
  clientId: string
  clientSecret: string
  redirectUris: readonly string[]
  /** the RSA key the ID tokens are signed with (PKCS #8, PEM); only its public part is served */
  signingKeyPem: string
  /** the rows of the bridge live in the service's store */
  store: LoginStore
  /** the name the page shows */
  name?: string
  /** how many requests are begun within `BRIDGE_TIMES.transaction` (default `BRIDGE_LIMIT`) */
  limit?: number
  /** where the counts go (default: one line to stdout). See `COUNT_EVERY_MS` */
  report?: (line: string) => void
}

const sha = (text: string): string => createHash('sha256').update(text).digest('base64url')
const rowOf = (kind: 'tx' | 'attempt' | 'code', id: string): string => `bridge/${kind}/${id}`
/** the row that counts the requests begun in the running window (it has no end: no sweep takes it) */
const STARTED = 'bridge/started'
const b64u = (o: unknown): string => Buffer.from(JSON.stringify(o)).toString('base64url')
const same = (a: string, b: string): boolean => timingSafeEqual(createHash('sha256').update(a).digest(), createHash('sha256').update(b).digest())

/**
 * The user name a client may make an account under, as a proposal: the name the person gave in a plain
 * form, with a piece of the identifier (ten hex digits of its hash), so that two people of one name
 * seldom collide; without a name a neutral one from the identifier. Lower case, digits and hyphens, at
 * most 43 characters. A collision is the client's to settle: an account is found by `sub`, never by this
 * name. The piece of the identifier tells the client nothing new: it gets the identifier as `sub`.
 */
export function usernameOf (did: string, name?: string): string {
  const piece = createHash('sha256').update(did).digest('hex').slice(0, 10)
  const plain = (name ?? '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 32).replace(/-+$/, '')
  return plain === '' ? `wot-${piece}` : `${plain}-${piece}`
}

/** under which registration a row was made: its generation (`registrationOf`). A row of another
 *  generation is nobody's any more, also where the registration it was made under comes back */
type Asked = { gen: number }
/** `redirect`: the registered address the request named; its answers go there and nowhere else. A row
 *  written while a client had one address only carries none (`addressOf`) */
type Tx = Asked & { redirect?: string, binding: string, scope: string, state: string | null, nonce: string | null, challenge: string, expires: number, status: 'open' | 'done' | 'denied' | 'expired' }
/** The code of a transaction and the access token its exchange gave, in one row, named after the
 *  transaction: `code` is the hash of the code that is good now, `expires` the row's end (the code's, then
 *  the token's), `token` the hash of the access token once the code was exchanged. A code and an access
 *  token are written `<transaction>.<random>`: each names its row, so a step on it needs no look before */
type Code = Asked & { redirect?: string, code: string, scope: string, did: string, name: string | null, picture: string | null, nonce: string | null, challenge: string, codeExpires: number, expires: number, token: string | null, tokenExpires: number | null, revoked: boolean }
const isRow = <T>(v: unknown): v is T => typeof v === 'object' && v !== null && !Array.isArray(v)

/** The claims a client gets of a person, by the one rule for both places they are given at. */
function claimsOf (p: { scope: string, did: string, name: string | null, picture: string | null }): Record<string, string> {
  // without `profile` a client gets the identifier and nothing of the person's profile
  if (!p.scope.split(' ').includes('profile')) return { sub: p.did }
  return { sub: p.did, preferred_username: usernameOf(p.did, p.name ?? undefined), ...(p.name !== null ? { name: p.name } : {}), ...(p.picture !== null ? { picture: p.picture } : {}) }
}

/** What a bridge is told, checked: the caller's error throws, before anything is written or listens. */
function checked (cfg: BridgeConfig): { key: KeyObject, limit: number } {
  for (const [what, value] of [['clientId', cfg.clientId], ['clientSecret', cfg.clientSecret]] as const) {
    if (typeof value !== 'string' || value === '') throw new TypeError(`bridge: ${what} is missing`)
  }
  if (!Array.isArray(cfg.redirectUris) || cfg.redirectUris.length < 1 || cfg.redirectUris.length > REDIRECTS_MAX) throw new TypeError(`bridge: redirectUris holds 1 to ${REDIRECTS_MAX} addresses`)
  if (new Set(cfg.redirectUris).size !== cfg.redirectUris.length) throw new TypeError('bridge: redirectUris names an address twice')
  for (const uri of cfg.redirectUris) {
    if (typeof uri !== 'string' || uri === '') throw new TypeError('bridge: redirectUri is missing')
    // An address is sent to browsers as it is written here (in a `Location` header and to the page), so it
    // is taken only where that writing is the one a URL parser writes itself: then there is one reading of
    // it. That leaves out what a parser would have to mend or write anew (`https:host/cb`, a host in
    // capitals or outside ASCII, a port that is the default, a space, a backslash, a missing path), and with
    // it everything a header cannot carry. No `#` at all, also no empty fragment: what an answer adds would
    // land behind it
    let back: URL
    try { back = new URL(uri) } catch { throw new TypeError('bridge: redirectUri is an https address without a fragment') }
    if (back.protocol !== 'https:' || uri.includes('#')) throw new TypeError('bridge: redirectUri is an https address without a fragment')
    if (back.href !== uri) throw new TypeError(`bridge: redirectUri is an https address without a fragment, written as a URL parser writes it: ${back.href}`)
    // what an answer adds must not be there already: an answer would say two things at once
    for (const name of ['code', 'state', 'error', 'error_description', 'error_uri', 'iss']) if (back.searchParams.has(name)) throw new TypeError(`bridge: redirectUri carries the parameter ${name}, which an answer sets`)
  }
  const key = signingKeyOf(cfg.signingKeyPem)
  const limit = cfg.limit ?? BRIDGE_LIMIT
  if (!Number.isSafeInteger(limit) || limit < 1) throw new TypeError('bridge: limit is a count')
  return { key, limit }
}

/** what a step decides: the rows to write, and what it answers */
interface Decided<T> { write?: RowWrites, result: T }

/** The bridge's front over the shared login (http.ts `Front`). `registered` gives the generation of the
 *  registration it runs under (`registrationOf`), once that is written: whatever judges waits for it. */
export function bridgeFront (cfg: BridgeConfig, t: Tools, registered: Promise<number>): Front {
  const { store } = cfg
  const { key, limit } = checked(cfg)
  /**
   * Every judgement of the bridge is one step: a transaction over the rows it names and the registration's
   * row, decided at the time of its own run. What is seen and what is written of it are one, so nothing is
   * answered that the store does not hold; a store that fails rejects, and the caller answers a fault. Where
   * the store holds another registration than the one this process runs under (a second process was started
   * with another client or address), nothing is decided and nothing written: the step answers `stale`.
   */
  const step = async <T>(keys: readonly string[], stale: T, decide: (rows: ReadonlyMap<string, unknown>, at: number, own: { asked: Asked, theirs: (row: Asked) => boolean }) => Decided<T>): Promise<T> => {
    const gen = await registered
    const own = { asked: { gen }, theirs: (row: Asked): boolean => row.gen === gen }
    let last = stale
    await store.transact([REGISTRATION, ...keys], (rows): RowWrites => {
      const now = rows.get(REGISTRATION)
      if (!isRow<{ gen: number }>(now) || now.gen !== gen) { last = stale; return {} }
      const decided = decide(rows, t.now(), own)
      last = decided.result
      return decided.write ?? {}
    })
    return last
  }
  /** whether the store holds the registration this process runs under, as committed now. For what writes
   *  nothing; a step judges by itself */
  const current = async (): Promise<boolean> => {
    const gen = await registered
    const now = await store.read(REGISTRATION)
    return isRow<{ gen: number }>(now) && now.gen === gen
  }
  const jwk = createPublicKey(key).export({ format: 'jwk' }) as { n: string, e: string }
  const kid = sha(`${jwk.n}.${jwk.e}`).slice(0, 16)
  // what happened, by kind, since the last report; in memory only
  const counts = new Map<string, number>()
  const count = (what: string): void => { counts.set(what, (counts.get(what) ?? 0) + 1) }
  /** The one place a refusal is counted: where it is answered. `where` is the endpoint, `why` its error.
   *  Every answer of the bridge's own endpoints that is no success goes through here (`oauth`, and the
   *  refusals of /authorize and of the page's posts), so none is left out of the counts. */
  const refused = (where: string, why: string): void => count(`${where} refused: ${why}`)
  let reported = t.now()
  const report = cfg.report ?? ((line: string): void => { console.log(line) })
  const page = pageOf({ name: cfg.name ?? 'Anmelden mit Web of Trust', tag: 'Anmeldung', asked: true })
  const issuer = t.publicOrigin

  const sign = (claims: Record<string, unknown>): string => {
    const input = `${b64u({ alg: 'RS256', typ: 'JWT', kid })}.${b64u(claims)}`
    return `${input}.${createSign('RSA-SHA256').update(input).sign(key).toString('base64url')}`
  }
  /**
   * The address a row's answers go to. A row names it; one written while a client had one address only
   * names none, and means that one: such a row is of a generation whose registration is one address, and
   * where it is still of the generation of now (`theirs`), that address is the one registered now. Null
   * where a row names none and more than one is registered: no such row can be of this generation.
   */
  const addressOf = (row: { redirect?: string }): string | null =>
    typeof row.redirect === 'string' ? row.redirect : cfg.redirectUris.length === 1 ? cfg.redirectUris[0]! : null
  /** the address the browser is sent back to the client with: the registered one the request named, as
   *  it was registered, character for character, with what is added after it (the registered query is not
   *  written anew: a client may compare it as text) */
  const backWith = (to: string, params: Record<string, string | null>): string => {
    const added = Object.entries(params).filter((e): e is [string, string] => e[1] !== null).map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&')
    // the query begins at the first `?`: none yet, an empty one or one that ends with `&` takes what is
    // added as it is, any other after an `&`
    const at = to.indexOf('?')
    const join = at < 0 ? '?' : at === to.length - 1 || to.endsWith('&') ? '' : '&'
    return `${to}${join}${added}`
  }
  /** the hash of the secret this browser holds for a transaction, or null */
  const heldFor = (req: IncomingMessage, id: string): string | null => {
    if (!TOKEN.test(id)) return null
    const secret = t.cookieOf(req, TX + id)
    return secret === null || !TOKEN.test(secret) ? null : sha(secret)
  }
  /** One step on a transaction that this browser began and that is open: where it is seen run out, that is
   *  its end from then on; with `deny` it ends as given up. Answers its state, or null where there is none
   *  such. */
  const onOpen = async (req: IncomingMessage, id: string, deny: boolean): Promise<{ state: string | null, redirect: string } | null> => {
    const binding = heldFor(req, id)
    if (binding === null) return null
    const txKey = rowOf('tx', id)
    return step<{ state: string | null, redirect: string } | null>([txKey], null, (rows, at, { theirs }) => {
      const tx = rows.get(txKey)
      if (!isRow<Tx>(tx) || !theirs(tx) || tx.binding !== binding || tx.status !== 'open') return { result: null }
      const redirect = addressOf(tx)
      if (redirect === null) return { result: null }
      if (tx.expires <= at) return { write: { [txKey]: { ...tx, status: 'expired' } }, result: null }
      return { ...(deny ? { write: { [txKey]: { ...tx, status: 'denied' } } } : {}), result: { state: tx.state, redirect } }
    })
  }
  const oauth = (res: ServerResponse, where: 'token' | 'userinfo', status: number, error: string, more: Record<string, string> = {}): void => {
    refused(where, error)
    t.send(res, status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', Pragma: 'no-cache', ...more }, JSON.stringify({ error }))
  }

  // ── /authorize ──────────────────────────────────────────────────────────
  const authorize = async (res: ServerResponse, q: URLSearchParams): Promise<void> => {
    const one = (name: string): string | null => (q.getAll(name).length === 1 ? q.get(name) : null)
    // who asks and where the answer goes are checked first, and a fault of either stays here: nothing is
    // sent to an address that is not the registered one
    const foreign = (why: 'not the client' | 'registration changed'): void => { refused('authorize', why); t.html(res, 400, '<!doctype html><html lang="de"><meta charset="utf-8"><title>Anmeldung nicht möglich</title><p>Diese Anmeldung kann hier nicht begonnen werden: Die Anfrage kommt nicht von der eingetragenen Stelle.</p>', t.NO_STORE) }
    // (the address is one of the registered ones, as text: nothing is mended or read anew here)
    const to = one('redirect_uri')
    if (one('client_id') !== cfg.clientId || to === null || !cfg.redirectUris.includes(to)) { foreign('not the client'); return }
    // and the address is the registered one only while the store holds this registration: before anything
    // is sent there, whatever the answer. Where the store cannot say, nothing is sent there either
    let registeredNow: boolean
    const unavailable = (): void => { refused('authorize', 'store fault'); t.html(res, 503, '<!doctype html><html lang="de"><meta charset="utf-8"><title>Anmeldung nicht möglich</title><p>Die Anmeldung ist gerade nicht möglich. Versuche es gleich noch einmal.</p>', t.NO_STORE) }
    try { registeredNow = await current() } catch { unavailable(); return }
    if (!registeredNow) { foreign('registration changed'); return }
    const state = q.has('state') ? one('state') : null
    const refuse = (error: string): void => { refused('authorize', error); t.send(res, 303, { Location: backWith(to, { error, state: state !== null && state.length <= STATE_MAX ? state : null }), ...t.NO_STORE }) }
    if (q.has('state') && (state === null || state.length > STATE_MAX)) { refuse('invalid_request'); return }
    if (one('response_type') !== 'code') { refuse('unsupported_response_type'); return }
    const wanted = (one('scope') ?? '').split(' ')
    if (!wanted.includes('openid')) { refuse('invalid_scope'); return }
    const scope = SCOPES.filter((name) => wanted.includes(name)).join(' ')
    const challenge = one('code_challenge')
    if (one('code_challenge_method') !== 'S256' || challenge === null || !CHALLENGE.test(challenge)) { refuse('invalid_request'); return }
    const nonce = q.has('nonce') ? one('nonce') : null
    if (q.has('nonce') && (nonce === null || nonce === '' || nonce.length > STATE_MAX)) { refuse('invalid_request'); return }
    if (q.getAll('prompt').length > 1) { refuse('invalid_request'); return }
    const prompt = (one('prompt') ?? '').split(' ').filter(Boolean)
    if (prompt.includes('none')) { refuse('login_required'); return }
    // no time of the login can be told: a client that needs one is told so
    if (prompt.includes('login') || q.has('max_age')) { refuse('invalid_request'); return }
    if (q.has('request') || q.has('request_uri')) { refuse(q.has('request') ? 'request_not_supported' : 'request_uri_not_supported'); return }

    const id = t.fresh(), secret = t.fresh()
    // counted and begun in one step: no more requests are begun in the time one may wait than the limit
    const txKey = rowOf('tx', id)
    let began: 'begun' | 'full' | 'stale' | 'failed'
    try {
      began = await step<'begun' | 'full' | 'stale'>([STARTED, txKey], 'stale', (rows, at, { asked, theirs }) => {
        const before = rows.get(STARTED)
        const window = isRow<{ from: number, n: number }>(before) && typeof before.from === 'number' && typeof before.n === 'number' && at >= before.from && at < before.from + BRIDGE_TIMES.transaction ? before : { from: at, n: 0 }
        if (window.n >= limit) return { result: 'full' }
        const tx: Tx = { ...asked, redirect: to, binding: sha(secret), scope, state, nonce, challenge, expires: at + BRIDGE_TIMES.transaction, status: 'open' }
        return { write: { [STARTED]: { from: window.from, n: window.n + 1 }, [txKey]: tx }, result: 'begun' }
      })
    } catch { began = 'failed' }
    // the store holds another registration by now: this address is the registered one no more
    if (began === 'stale') { foreign('registration changed'); return }
    // the client is known and its address was the registered one a moment ago: a fault of the store is
    // told there, with the state
    // (where the store still holds this registration: asked again, because the fault came after the look)
    if (began === 'failed') {
      let still = false
      try { still = await current() } catch { /* the store cannot say */ }
      if (still) refuse('server_error'); else unavailable()
      return
    }
    if (began === 'full') { refuse('temporarily_unavailable'); return }
    count('authorize begun')
    t.send(res, 303, { Location: `/?t=${id}`, ...t.NO_STORE, 'Set-Cookie': [t.cookie(TX + id, secret, BRIDGE_TIMES.transaction / 1000)] })
  }

  // ── a login of one of a transaction's attempts ──────────────────────────
  /** The one step that ends a transaction with a login: the code's row and the end, together, where the
   *  transaction is open at the time of the step. Answers the code, or null. */
  const finish = async (id: string, handed: Handed): Promise<{ code: string, state: string | null, redirect: string } | null> => {
    const code = `${id}.${t.fresh()}${t.fresh()}`
    const txKey = rowOf('tx', id), codeKey = rowOf('code', id)
    const ended = await step<{ state: string | null, redirect: string } | null>([txKey, codeKey], null, (rows, at, { asked, theirs }) => {
      const tx = rows.get(txKey)
      if (!isRow<Tx>(tx) || !theirs(tx) || tx.status !== 'open' || rows.has(codeKey)) return { result: null }
      const redirect = addressOf(tx)
      if (redirect === null) return { result: null }
      // a transaction seen run out is ended for good
      if (tx.expires <= at) return { write: { [txKey]: { ...tx, status: 'expired' } }, result: null }
      const row: Code = { ...asked, redirect, code: sha(code), scope: tx.scope, did: handed.did, name: handed.name ?? null, picture: handed.picture ?? null, nonce: tx.nonce, challenge: tx.challenge, codeExpires: at + BRIDGE_TIMES.code, expires: at + BRIDGE_TIMES.code, token: null, tokenExpires: null, revoked: false }
      return { write: { [txKey]: { ...tx, status: 'done' }, [codeKey]: row }, result: { state: tx.state, redirect } }
    })
    return ended ? { code, state: ended.state, redirect: ended.redirect } : null
  }

  /**
   * The browser that began a transaction asks again after its login made the code (the answer that led it
   * on to the client may not have arrived): while the code is neither exchanged nor run out, it is replaced
   * by a new one, in one step, and the browser is led on with that. There is still one code that is good,
   * its time is the first one's, and no code is ever kept as it is. Answers the address, or null.
   * Only the page's own asking is led on: a request another site made this browser send is not.
   */
  const resume = async (req: IncomingMessage, id: string): Promise<string | null> => {
    const from = req.headers['sec-fetch-site']
    if (from !== undefined && from !== 'same-origin') return null
    const binding = heldFor(req, id)
    if (binding === null) return null
    const txKey = rowOf('tx', id), codeKey = rowOf('code', id)
    // a page asks every other second: while the transaction has made no code, a look says so without a
    // step. (Only "not yet" is taken from the look; everything else is judged in the step)
    const seen = await store.read(txKey)
    if (!isRow<Tx>(seen) || seen.status !== 'done') return null
    const code = `${id}.${t.fresh()}${t.fresh()}`
    const led = await step<{ state: string | null, redirect: string } | null>([txKey, codeKey], null, (rows, at, { theirs }) => {
      const tx = rows.get(txKey), row = rows.get(codeKey)
      if (!isRow<Tx>(tx) || !theirs(tx) || tx.binding !== binding || tx.status !== 'done') return { result: null }
      if (!isRow<Code>(row) || !theirs(row) || row.token !== null) return { result: null }
      const redirect = addressOf(row)
      if (redirect === null) return { result: null }
      // a code seen run out is gone for good
      if (row.codeExpires <= at) return { write: { [codeKey]: null }, result: null }
      // whichever code was good before (two askings may overlap): this one is good from now, and no other
      return { write: { [codeKey]: { ...row, code: sha(code) } }, result: { state: tx.state, redirect } }
    })
    return led === null ? null : backWith(led.redirect, { code, state: led.state })
  }

  // ── /token ──────────────────────────────────────────────────────────────
  const token = async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    if ((req.headers['content-type'] ?? '').split(';')[0]!.trim().toLowerCase() !== 'application/x-www-form-urlencoded') { oauth(res, 'token', 400, 'invalid_request'); return }
    // the client, by client_secret_basic. RFC 6749 (2.3.1) form-encodes both parts before the base64;
    // clients in the field (Authentik among them) send them as they are. Both readings are taken, each
    // compared whole: what is sent as it is, and what is sent form-encoded
    const basic = /^[Bb][Aa][Ss][Ii][Cc] ([A-Za-z0-9+/=]+)$/.exec(req.headers.authorization ?? '')
    let known = false
    if (basic) {
      const [id, ...rest] = Buffer.from(basic[1]!, 'base64').toString('utf8').split(':')
      const secret = rest.join(':')
      const formDecoded = (text: string): string | null => { try { return decodeURIComponent(text.replace(/\+/g, ' ')) } catch { return null } }
      const plain = same(id ?? '', cfg.clientId) && same(secret, cfg.clientSecret)
      const coded = same(formDecoded(id ?? '') ?? '', cfg.clientId) && same(formDecoded(secret) ?? '', cfg.clientSecret)
      known = rest.length > 0 && (plain || coded)
    }
    if (!known) { oauth(res, 'token', 401, 'invalid_client', { 'WWW-Authenticate': 'Basic realm="token"' }); return }
    const body = await t.bodyOf(req, 8192)
    if ('error' in body) { res.on('finish', () => req.destroy()); oauth(res, 'token', body.error, 'invalid_request', { Connection: 'close' }); return }
    const form = new URLSearchParams(body.text)
    const one = (name: string): string | null => (form.getAll(name).length === 1 ? form.get(name) : null)
    if (one('grant_type') !== 'authorization_code') { oauth(res, 'token', 400, 'unsupported_grant_type'); return }
    const code = one('code'), verifier = one('code_verifier')
    const named = NAMED.exec(code ?? '')
    if (code === null || named === null || verifier === null || !PKCE.test(verifier)) { oauth(res, 'token', 400, 'invalid_grant'); return }
    const redirect = one('redirect_uri')

    const codeKey = rowOf('code', named[1]!)
    // the access token names the row it belongs to as the code did, then 32 random bytes of its own
    const access = `${named[1]}.${t.fresh()}${t.fresh()}`
    // one step on the code's row: the exchange, or the refusal, or the end of a token given before
    const row = await step<Code | null>([codeKey], null, (rows, at, { asked, theirs }) => {
      const row = rows.get(codeKey)
      // a code that is not the one good now (never made, or replaced for a browser that asked again) is none
      if (!isRow<Code>(row) || !theirs(row) || !same(row.code, sha(code))) return { result: null }
      // the address is the one this code was sent to (RFC 6749, 4.1.3), not any of the registered ones
      if (addressOf(row) !== redirect) return { result: null }
      // the proof for this very code comes first: a wrong one uses nothing up and ends nothing
      if (sha256u(verifier) !== row.challenge) return { result: null }
      // exchanged before: refused, and the access token of the first exchange is good no more
      if (row.token !== null) return { ...(row.revoked ? {} : { write: { [codeKey]: { ...row, revoked: true } } }), result: null }
      // a code seen run out is gone for good: a clock that goes back does not bring it back
      if (row.codeExpires <= at) return { write: { [codeKey]: null }, result: null }
      const tokenExpires = at + BRIDGE_TIMES.token
      return { write: { [codeKey]: { ...row, token: sha(access), tokenExpires, expires: tokenExpires } }, result: row }
    })
    if (row === null) { oauth(res, 'token', 400, 'invalid_grant'); return }
    count('token given')
    const iat = Math.floor(t.now() / 1000)
    const idToken = sign({ iss: issuer, aud: cfg.clientId, iat, exp: iat + BRIDGE_TIMES.token / 1000, ...(row.nonce !== null ? { nonce: row.nonce } : {}), ...claimsOf(row) })
    // the scope that was granted is said, whatever was asked (RFC 6749, 5.1): the client may have asked for more
    t.send(res, 200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', Pragma: 'no-cache' }, JSON.stringify({ access_token: access, token_type: 'Bearer', expires_in: BRIDGE_TIMES.token / 1000, scope: row.scope, id_token: idToken }))
  }

  // ── /userinfo ───────────────────────────────────────────────────────────
  const userinfo = async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const bearer = /^[Bb][Ee][Aa][Rr][Ee][Rr] ([A-Za-z0-9_-]{1,64})\.([A-Za-z0-9_-]{44})$/.exec(req.headers.authorization ?? '')
    const refuse = (): void => oauth(res, 'userinfo', 401, 'invalid_token', { 'WWW-Authenticate': 'Bearer error="invalid_token"' })
    if (!bearer) { refuse(); return }
    const codeKey = rowOf('code', bearer[1]!)
    // one step, also here: a token seen after its time is ended in its row before that is answered
    const claims = await step<Record<string, string> | null>([codeKey], null, (rows, at, { asked, theirs }) => {
      const row = rows.get(codeKey)
      if (!isRow<Code>(row) || !theirs(row) || row.token === null || !same(row.token, sha(`${bearer[1]}.${bearer[2]}`)) || row.revoked || row.tokenExpires === null) return { result: null }
      if (row.tokenExpires <= at) return { write: { [codeKey]: { ...row, revoked: true } }, result: null }
      return { result: claimsOf(row) }
    })
    if (claims === null) { refuse(); return }
    count('userinfo given')
    t.send(res, 200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', Pragma: 'no-cache' }, JSON.stringify(claims))
  }

  const discovery = JSON.stringify({
    issuer,
    authorization_endpoint: `${issuer}/authorize`,
    token_endpoint: `${issuer}/token`,
    userinfo_endpoint: `${issuer}/userinfo`,
    jwks_uri: `${issuer}/jwks`,
    response_types_supported: ['code'],
    response_modes_supported: ['query'],
    grant_types_supported: ['authorization_code'],
    subject_types_supported: ['public'],
    id_token_signing_alg_values_supported: ['RS256'],
    token_endpoint_auth_methods_supported: ['client_secret_basic'],
    code_challenge_methods_supported: ['S256'],
    scopes_supported: [...SCOPES],
    claims_supported: ['sub', 'name', 'preferred_username', 'picture', 'iss', 'aud', 'iat', 'exp', 'nonce'],
    request_parameter_supported: false,
    request_uri_parameter_supported: false,
  })
  const jwks = JSON.stringify({ keys: [{ kty: 'RSA', use: 'sig', alg: 'RS256', kid, n: jwk.n, e: jwk.e }] })
  const open = { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }

  return {
    page: (_req, res) => t.html(res, 200, page, t.NO_STORE),
    // an attempt is begun for a transaction this browser holds, and for nothing else
    begin: async (req, res, form) => {
      const id = form.get('t') ?? ''
      if (await onOpen(req, id, false) === null) { refused('attempt', 'over'); t.json(res, 409, { error: 'over' }); return 'refused' }
      return { belongs: id }
    },
    // The attempt is linked to its transaction in one step with the look whether that one is still open
    // (it may have been given up, or run out, while the library made the attempt): where it is not, no
    // link is written and the shared part gives the attempt up and tells the page
    began: async (attempt, belongs) => {
      if (belongs === null || !TOKEN.test(belongs)) return false
      const key = rowOf('attempt', attempt), txKey = rowOf('tx', belongs)
      return step<boolean>([key, txKey], false, (rows, at, { theirs }) => {
        const tx = rows.get(txKey)
        if (!isRow<Tx>(tx) || !theirs(tx) || tx.status !== 'open') return { result: false }
        if (tx.expires <= at) return { write: { [txKey]: { ...tx, status: 'expired' } }, result: false }
        // the attempt's link lives as long as a login of it may still be taken
        return { write: { [key]: { tx: belongs, expires: at + BRIDGE_TIMES.transaction + 11 * 60_000 } }, result: true }
      })
    },
    // a login is taken out of the library only by the process of the registration that stands: one that
    // was replaced would use it up and could make nothing of it
    mayTake: () => current().catch(() => false),
    // no session here. Where the page names its transaction and that one made its code already, the
    // browser is led on again (the answer that did it the first time may not have arrived); else the
    // shared part goes on and asks the library for the attempt
    status: async (req, res, url) => {
      const location = await resume(req, url.searchParams.get('t') ?? '')
      if (location === null) return false
      t.json(res, 200, { weiter: location })
      return true
    },
    login: async (res, handed, attempt, way, clear) => {
      // The library handed the login out: it cannot be taken a second time. Where the store fails now,
      // the transaction is as it was (or its end is not known), so the browser is not told that it ended:
      // it goes on at the page, which begins another attempt or, if the code was written after all, is led on
      let tx: string | null = null
      let done: { code: string, state: string | null, redirect: string } | null | 'failed' = 'failed'
      try {
        const link = await store.read(rowOf('attempt', attempt))
        tx = isRow<{ tx: string }>(link) && typeof link.tx === 'string' && TOKEN.test(link.tx) ? link.tx : null
        done = tx === null ? null : await finish(tx, handed)
      } catch { done = 'failed' }
      count(done === 'failed' ? 'login: store fault' : done === null ? 'login: request over' : 'login: code made')
      if (done === null || done === 'failed') {
        // nothing goes to the client from here. On the same device the browser leaves the address with the
        // code, for the page of its transaction where that is known
        if (way === 'redeem') t.send(res, 303, { Location: tx === null ? '/?zurueck=offen' : `/?t=${tx}&zurueck=offen`, ...t.NO_STORE, 'Set-Cookie': [clear] })
        else t.json(res, 200, done === null ? { over: true } : {}, { 'Set-Cookie': [clear] })
        return
      }
      const location = backWith(done.redirect, { code: done.code, state: done.state })
      // the browser goes on to the client by a navigation: at once on the same device, by the page's own
      // step where the page asked. The transaction's cookie is left to run out: if this answer does not
      // arrive whole, the browser asks again with it and is led on again (`resume`)
      if (way === 'redeem') t.send(res, 303, { Location: location, ...t.NO_STORE, 'Set-Cookie': [clear] })
      else t.json(res, 200, { weiter: location }, { 'Set-Cookie': [clear] })
    },
    other: async (req, res, url) => {
      const path = url.pathname
      if (req.method === 'GET' && path === '/.well-known/openid-configuration') { t.send(res, 200, open, discovery); return true }
      if (req.method === 'GET' && path === '/jwks') { t.send(res, 200, open, jwks); return true }
      if (path === '/authorize') {
        if (req.method === 'GET') { await authorize(res, url.searchParams); return true }
        if (req.method !== 'POST' || (req.headers['content-type'] ?? '').split(';')[0]!.trim().toLowerCase() !== 'application/x-www-form-urlencoded') { refused('authorize', 'method'); t.send(res, 405, { Allow: 'GET, POST', ...t.NO_STORE }); return true }
        const body = await t.bodyOf(req, 8192)
        if ('error' in body) { refused('authorize', 'body'); res.on('finish', () => req.destroy()); t.send(res, body.error, { Connection: 'close', ...t.NO_STORE }); return true }
        await authorize(res, new URLSearchParams(body.text))
        return true
      }
      if (path === '/token') {
        if (req.method !== 'POST') { refused('token', 'method'); t.send(res, 405, { Allow: 'POST', ...t.NO_STORE }); return true }
        await token(req, res)
        return true
      }
      if (path === '/userinfo') {
        if (req.method !== 'GET' && req.method !== 'POST') { refused('userinfo', 'method'); t.send(res, 405, { Allow: 'GET, POST', ...t.NO_STORE }); return true }
        await userinfo(req, res)
        return true
      }
      if (req.method === 'POST' && path === '/abbrechen-anmeldung') {
        const form = await t.ownPost(req, res)
        if (form === null) { refused('giving up', 'forbidden'); t.json(res, 403, { error: 'forbidden' }); return true }
        const id = form.get('t') ?? ''
        const denied = await onOpen(req, id, true)
        if (denied === null) { refused('giving up', 'over'); t.json(res, 409, { error: 'over' }); return true }
        count('request given up')
        t.json(res, 200, { weiter: backWith(denied.redirect, { error: 'access_denied', state: denied.state }) }, { 'Set-Cookie': [t.cookie(TX + id, '', 0)] })
        return true
      }
      return false
    },
    sweep: async () => {
      // the rows first. Only the process of the registration that stands sweeps: one that was replaced
      // has no say about the rows of now. (The store's sweep is a step of its own, so the look and the
      // sweep are two: a process replaced between them sweeps once more, by its own clock.)
      await current().then((is) => (is ? store.sweep('bridge/', t.now()) : 0)).catch(() => undefined)
      // then the counts, where there are any and the time is up: kinds in a fixed order, then forgotten.
      // Whoever takes the line may fail: that takes nothing else with it
      if (counts.size > 0 && t.now() - reported >= COUNT_EVERY_MS) {
        const line = `Brücke, letzte ${Math.round((t.now() - reported) / 60_000)} min: ${[...counts].sort(([a], [b]) => (a < b ? -1 : 1)).map(([what, n]) => `${what} ${n}`).join(', ')}`
        counts.clear()
        reported = t.now()
        try { report(line) } catch { /* the counts of this time are lost, the bridge goes on */ }
      }
    },
  }
}

/** The key the ID tokens are signed with, from its PEM: an RSA key of at least 2048 bits, or the caller's
 *  error. */
export function signingKeyOf (pem: string): KeyObject {
  let key: KeyObject
  try { key = createPrivateKey(pem) } catch { throw new TypeError('bridge: the signing key is no private key') }
  if (key.asymmetricKeyType !== 'rsa' || (key.asymmetricKeyDetails?.modulusLength ?? 0) < 2048) throw new TypeError('bridge: the signing key is an RSA key of at least 2048 bits')
  return key
}

/** the S256 challenge of a verifier (RFC 7636, 4.2) */
const sha256u = (verifier: string): string => createHash('sha256').update(verifier, 'ascii').digest('base64url')

const REGISTRATION = 'bridge/registration'

/**
 * The generation of the registration the bridge runs under: kept in the store with the client's id and
 * its addresses, the same after a restart with both unchanged, and one more with every change of either
 * (an address added or taken away is a change).
 * Rows of a transaction and a code carry the generation they were made under, so what was begun under an
 * earlier registration makes nothing, also where that registration is set again later. A process that
 * still runs under an earlier generation decides nothing any more: every step of the bridge reads this
 * row in its own transaction (`step`).
 */
export async function registrationOf (store: LoginStore, cfg: Pick<BridgeConfig, 'clientId' | 'redirectUris'>): Promise<number> {
  // the addresses as a set: their order says nothing
  const redirects = [...cfg.redirectUris].sort()
  let gen = 0
  await store.transact([REGISTRATION], (rows): RowWrites => {
    const row = rows.get(REGISTRATION)
    const before = isRow<{ client: string, redirects?: unknown, redirect?: unknown, gen: number }>(row) && Number.isSafeInteger(row.gen) ? row : null
    // what stood before, read as a set whichever way it was written: a list, or (by a bridge that knew
    // one address) the one. The generation says which client and which addresses, not how they are kept
    const stood: unknown[] | null = before === null ? null : Array.isArray(before.redirects) ? before.redirects : typeof before.redirect === 'string' ? [before.redirect] : null
    const same = before !== null && stood !== null && before.client === cfg.clientId && stood.length === redirects.length && stood.every((uri, n) => uri === redirects[n])
    gen = before && same ? before.gen : (before?.gen ?? 0) + 1
    // written in the one form of now also where the generation stays
    return before && same && Array.isArray(before.redirects) ? {} : { [REGISTRATION]: { client: cfg.clientId, redirects, gen } }
  })
  return gen
}

/** Start the bridge over an opened service. Port 0 picks a free one. The registration is written last,
 *  once everything the bridge is told is checked and it listens: a start that fails before that changes
 *  nothing in the store, and so ends nothing of a process that runs. (Where the store's answer to that
 *  last write is lost, the start fails although the registration may stand.) A request that arrives
 *  before the registration is written waits for it. */
export async function serveBridge (opts: ServeOptions, cfg: BridgeConfig): Promise<{ server: Server, port: number, sweep: () => Promise<void> }> {
  checked(cfg)
  let written!: (gen: number) => void, failed!: (why: unknown) => void
  const registered = new Promise<number>((ok, fail) => { written = ok; failed = fail })
  registered.catch(() => undefined)
  const served = await serveWith(opts, (tools) => bridgeFront(cfg, tools, registered))
  try { written(await registrationOf(cfg.store, cfg)) } catch (e) {
    // what waited for the registration is answered a fault, then the listener ends
    failed(e)
    await new Promise<void>((done) => setImmediate(done))
    await new Promise<void>((done) => { served.server.close(() => done()); served.server.closeAllConnections() })
    throw e
  }
  // the start is complete: sweeping begins here, the first sweep and the timer together. Not before: a
  // start that fails has removed nothing
  served.beginSweeping()
  return { server: served.server, port: served.port, sweep: served.sweep }
}
