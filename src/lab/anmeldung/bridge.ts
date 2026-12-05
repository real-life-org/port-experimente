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
//   - The code goes to the one registered `redirect_uri` and nowhere else, is good for 60 seconds and for
//     one exchange, by the client with its secret, the same `redirect_uri` and the PKCE proof (S256,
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
//     code and no token, also where the earlier registration is set again.
//   - What was seen run out stays run out, written where it was seen: a code at its exchange or where the
//     browser asks to be led on again, an access token at /userinfo, a transaction where an attempt is
//     begun for it, where it is given up and where a login comes for it. A clock that goes back brings
//     none of them back.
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
/** RFC 7636: a code challenge and a verifier are 43 to 128 unreserved characters */
const PKCE = /^[A-Za-z0-9._~-]{43,128}$/
/** the S256 challenge of any verifier: 32 bytes in base64url (the last character carries four bits) */
const CHALLENGE = /^[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048]$/
/** how many requests of the client are begun in one window of ten minutes, unless the bridge is told
 *  otherwise. The windows are fixed, one after the other: across the edge of two, up to twice as many
 *  requests may be open at once */
export const BRIDGE_LIMIT = 2000
const STATE_MAX = 1024
/** the scopes the bridge knows: `openid` (the identifier) and `profile` (name, user name, picture). A request
 *  is granted those of them it asks for, and nothing beyond */
const SCOPES = ['openid', 'profile'] as const

export interface BridgeConfig {
  /** the one client: its id, its secret, and the one address a code goes to */
  clientId: string
  clientSecret: string
  redirectUri: string
  /** the RSA key the ID tokens are signed with (PKCS #8, PEM); only its public part is served */
  signingKeyPem: string
  /** the rows of the bridge live in the service's store */
  store: LoginStore
  /** the name the page shows */
  name?: string
  /** how many requests are begun within `BRIDGE_TIMES.transaction` (default `BRIDGE_LIMIT`) */
  limit?: number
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
/** `code`: once done, the hash of the code that was made (the row its exchange is one step on) */
type Tx = Asked & { binding: string, scope: string, state: string | null, nonce: string | null, challenge: string, expires: number, status: 'open' | 'done' | 'denied' | 'expired', code?: string }
/** a code and the access token its exchange gave, in one row: `expires` is the row's end (the code's, then
 *  the token's), `token` the hash of the access token once the code was exchanged */
type Code = Asked & { scope: string, did: string, name: string | null, picture: string | null, nonce: string | null, challenge: string, codeExpires: number, expires: number, token: string | null, tokenExpires: number | null, revoked: boolean }
const isRow = <T>(v: unknown): v is T => typeof v === 'object' && v !== null && !Array.isArray(v)

/** The claims a client gets of a person, by the one rule for both places they are given at. */
function claimsOf (p: { scope: string, did: string, name: string | null, picture: string | null }): Record<string, string> {
  // without `profile` a client gets the identifier and nothing of the person's profile
  if (!p.scope.split(' ').includes('profile')) return { sub: p.did }
  return { sub: p.did, preferred_username: usernameOf(p.did, p.name ?? undefined), ...(p.name !== null ? { name: p.name } : {}), ...(p.picture !== null ? { picture: p.picture } : {}) }
}

/** The bridge's front over the shared login (http.ts `Front`). */
export function bridgeFront (cfg: BridgeConfig, t: Tools, gen: number): Front {
  const { store } = cfg
  for (const [what, value] of [['clientId', cfg.clientId], ['clientSecret', cfg.clientSecret], ['redirectUri', cfg.redirectUri]] as const) {
    if (typeof value !== 'string' || value === '') throw new TypeError(`bridge: ${what} is missing`)
  }
  const back = new URL(cfg.redirectUri)
  if (back.protocol !== 'https:' || back.hash !== '') throw new TypeError('bridge: redirectUri is an https address without a fragment')
  // what an answer adds must not be there already: an answer would say two things at once
  for (const name of ['code', 'state', 'error', 'error_description', 'error_uri', 'iss']) if (back.searchParams.has(name)) throw new TypeError(`bridge: redirectUri carries the parameter ${name}, which an answer sets`)
  const key = signingKeyOf(cfg.signingKeyPem)
  const limit = cfg.limit ?? BRIDGE_LIMIT
  if (!Number.isSafeInteger(limit) || limit < 1) throw new TypeError('bridge: limit is a count')
  const asked: Asked = { gen }
  const theirs = (row: Asked): boolean => row.gen === gen
  const jwk = createPublicKey(key).export({ format: 'jwk' }) as { n: string, e: string }
  const kid = sha(`${jwk.n}.${jwk.e}`).slice(0, 16)
  const page = pageOf({ name: cfg.name ?? 'Anmelden mit Web of Trust', tag: 'Anmeldung', asked: true })
  const issuer = t.publicOrigin

  const sign = (claims: Record<string, unknown>): string => {
    const input = `${b64u({ alg: 'RS256', typ: 'JWT', kid })}.${b64u(claims)}`
    return `${input}.${createSign('RSA-SHA256').update(input).sign(key).toString('base64url')}`
  }
  /** the address the browser is sent back to the client with: the registered one, with what is added */
  const backWith = (params: Record<string, string | null>): string => {
    const u = new URL(cfg.redirectUri)
    for (const [k, v] of Object.entries(params)) if (v !== null) u.searchParams.set(k, v)
    return u.href
  }
  /** the transaction of a request, where this browser began it and it is still open */
  const openTx = async (req: IncomingMessage, id: string): Promise<Tx | null> => {
    if (!TOKEN.test(id)) return null
    const secret = t.cookieOf(req, TX + id)
    if (secret === null || !TOKEN.test(secret)) return null
    const row = await store.read(rowOf('tx', id))
    if (!isRow<Tx>(row) || !theirs(row) || row.binding !== sha(secret) || row.status !== 'open') return null
    if (row.expires <= t.now()) { await runOut(rowOf('tx', id)).catch(() => undefined); return null }
    return row
  }
  /** What was seen run out is ended for good, in the row itself: a clock that goes back brings nothing
   *  back. For a transaction that is its status */
  const runOut = async (key: string): Promise<void> => {
    await store.transact([key], (rows): RowWrites => {
      const tx = rows.get(key)
      return isRow<Tx>(tx) && tx.status === 'open' ? { [key]: { ...tx, status: 'expired' } } : {}
    })
  }
  const oauth = (res: ServerResponse, status: number, error: string, more: Record<string, string> = {}): void =>
    t.send(res, status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', Pragma: 'no-cache', ...more }, JSON.stringify({ error }))

  // ── /authorize ──────────────────────────────────────────────────────────
  const authorize = async (res: ServerResponse, q: URLSearchParams): Promise<void> => {
    const one = (name: string): string | null => (q.getAll(name).length === 1 ? q.get(name) : null)
    // who asks and where the answer goes are checked first, and a fault of either stays here: nothing is
    // sent to an address that is not the registered one
    if (one('client_id') !== cfg.clientId || one('redirect_uri') !== cfg.redirectUri) {
      t.html(res, 400, '<!doctype html><html lang="de"><meta charset="utf-8"><title>Anmeldung nicht möglich</title><p>Diese Anmeldung kann hier nicht begonnen werden: Die Anfrage kommt nicht von der eingetragenen Stelle.</p>', t.NO_STORE)
      return
    }
    const state = q.has('state') ? one('state') : null
    const refuse = (error: string): void => t.send(res, 303, { Location: backWith({ error, state: state !== null && state.length <= STATE_MAX ? state : null }), ...t.NO_STORE })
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
    let begun = false, failed = false
    await store.transact([STARTED, rowOf('tx', id)], (rows): RowWrites => {
      begun = false
      const at = t.now()
      const before = rows.get(STARTED)
      const window = isRow<{ from: number, n: number }>(before) && typeof before.from === 'number' && typeof before.n === 'number' && at >= before.from && at < before.from + BRIDGE_TIMES.transaction ? before : { from: at, n: 0 }
      if (window.n >= limit) return {}
      begun = true
      const tx: Tx = { ...asked, binding: sha(secret), scope, state, nonce, challenge, expires: at + BRIDGE_TIMES.transaction, status: 'open' }
      return { [STARTED]: { from: window.from, n: window.n + 1 }, [rowOf('tx', id)]: tx }
    }).catch(() => { failed = true })
    // the client is known and its address checked: a fault of the store is told there, with the state
    if (failed) { refuse('server_error'); return }
    if (!begun) { refuse('temporarily_unavailable'); return }
    t.send(res, 303, { Location: `/?t=${id}`, ...t.NO_STORE, 'Set-Cookie': [t.cookie(TX + id, secret, BRIDGE_TIMES.transaction / 1000)] })
  }

  // ── a login of one of a transaction's attempts ──────────────────────────
  /** The one step that ends a transaction with a login: the code's row and the end, together, where the
   *  transaction is open at the time of the step. Answers the code, or null. */
  const finish = async (attempt: string, handed: Handed): Promise<{ code: string, state: string | null, tx: string } | null> => {
    const link = await store.read(rowOf('attempt', attempt))
    if (!isRow<{ tx: string }>(link) || typeof link.tx !== 'string') return null
    const code = t.fresh() + t.fresh()
    const txKey = rowOf('tx', link.tx), codeKey = rowOf('code', sha(code))
    let ended: { state: string | null } | null = null
    await store.transact([txKey, codeKey], (rows) => {
      ended = null
      const tx = rows.get(txKey)
      const at = t.now()
      if (!isRow<Tx>(tx) || !theirs(tx) || tx.status !== 'open' || rows.has(codeKey)) return {}
      // a transaction seen run out is ended for good
      if (tx.expires <= at) return { [txKey]: { ...tx, status: 'expired' } }
      const row: Code = { ...asked, scope: tx.scope, did: handed.did, name: handed.name ?? null, picture: handed.picture ?? null, nonce: tx.nonce, challenge: tx.challenge, codeExpires: at + BRIDGE_TIMES.code, expires: at + BRIDGE_TIMES.code, token: null, tokenExpires: null, revoked: false }
      ended = { state: tx.state }
      return { [txKey]: { ...tx, status: 'done', code: sha(code) }, [codeKey]: row }
    })
    const done = ended as { state: string | null } | null
    return done ? { code, state: done.state, tx: link.tx } : null
  }

  /**
   * The browser that began a transaction asks again after its login made the code (the answer that led it
   * on to the client may not have arrived): while the code is neither exchanged nor run out, it is replaced
   * by a new one, in one step, and the browser is led on with that. There is still one code that is good,
   * its time is the first one's, and no code is ever kept as it is. Answers the address, or null.
   */
  const resume = async (req: IncomingMessage, id: string): Promise<string | null> => {
    if (!TOKEN.test(id)) return null
    const secret = t.cookieOf(req, TX + id)
    if (secret === null || !TOKEN.test(secret)) return null
    const txKey = rowOf('tx', id)
    const seen = await store.read(txKey)
    if (!isRow<Tx>(seen) || !theirs(seen) || seen.binding !== sha(secret) || seen.status !== 'done' || typeof seen.code !== 'string') return null
    const code = t.fresh() + t.fresh()
    const oldKey = rowOf('code', seen.code), newKey = rowOf('code', sha(code))
    let state: string | null | undefined
    await store.transact([txKey, oldKey, newKey], (rows): RowWrites => {
      state = undefined
      const tx = rows.get(txKey), old = rows.get(oldKey)
      if (!isRow<Tx>(tx) || !theirs(tx) || tx.binding !== sha(secret) || tx.status !== 'done' || tx.code !== seen.code) return {}
      if (!isRow<Code>(old) || !theirs(old) || old.token !== null || rows.has(newKey)) return {}
      // a code seen run out is gone for good
      if (old.codeExpires <= t.now()) return { [oldKey]: null }
      state = tx.state
      return { [txKey]: { ...tx, code: sha(code) }, [oldKey]: null, [newKey]: old }
    })
    return state === undefined ? null : backWith({ code, state })
  }

  // ── /token ──────────────────────────────────────────────────────────────
  const token = async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    if ((req.headers['content-type'] ?? '').split(';')[0]!.trim().toLowerCase() !== 'application/x-www-form-urlencoded') { oauth(res, 400, 'invalid_request'); return }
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
    if (!known) { oauth(res, 401, 'invalid_client', { 'WWW-Authenticate': 'Basic realm="token"' }); return }
    const body = await t.bodyOf(req, 8192)
    if ('error' in body) { res.on('finish', () => req.destroy()); oauth(res, body.error, 'invalid_request', { Connection: 'close' }); return }
    const form = new URLSearchParams(body.text)
    const one = (name: string): string | null => (form.getAll(name).length === 1 ? form.get(name) : null)
    if (one('grant_type') !== 'authorization_code') { oauth(res, 400, 'unsupported_grant_type'); return }
    const code = one('code'), verifier = one('code_verifier')
    if (code === null || !TOKEN.test(code) || verifier === null || !PKCE.test(verifier) || one('redirect_uri') !== cfg.redirectUri) { oauth(res, 400, 'invalid_grant'); return }

    const codeHash = sha(code)
    const codeKey = rowOf('code', codeHash)
    // the access token names the row it belongs to (the code's hash, not the code), then 32 random bytes
    const access = `${codeHash}.${t.fresh()}${t.fresh()}`
    let given: Code | null = null
    // one step on the code's row: the exchange, or the refusal, or the end of a token given before
    await store.transact([codeKey], (rows) => {
      given = null
      const row = rows.get(codeKey)
      const at = t.now()
      if (!isRow<Code>(row) || !theirs(row)) return {}
      // the proof for this very code comes first: a wrong one uses nothing up and ends nothing
      if (sha256u(verifier) !== row.challenge) return {}
      // exchanged before: refused, and the access token of the first exchange is good no more
      if (row.token !== null) return row.revoked ? {} : { [codeKey]: { ...row, revoked: true } }
      // a code seen run out is gone for good: a clock that goes back does not bring it back
      if (row.codeExpires <= at) return { [codeKey]: null }
      given = row
      const tokenExpires = at + BRIDGE_TIMES.token
      return { [codeKey]: { ...row, token: sha(access), tokenExpires, expires: tokenExpires } }
    })
    const row = given as Code | null
    if (row === null) { oauth(res, 400, 'invalid_grant'); return }
    const iat = Math.floor(t.now() / 1000)
    const idToken = sign({ iss: issuer, aud: cfg.clientId, iat, exp: iat + BRIDGE_TIMES.token / 1000, ...(row.nonce !== null ? { nonce: row.nonce } : {}), ...claimsOf(row) })
    // the scope that was granted is said, whatever was asked (RFC 6749, 5.1): the client may have asked for more
    t.send(res, 200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', Pragma: 'no-cache' }, JSON.stringify({ access_token: access, token_type: 'Bearer', expires_in: BRIDGE_TIMES.token / 1000, scope: row.scope, id_token: idToken }))
  }

  // ── /userinfo ───────────────────────────────────────────────────────────
  const userinfo = async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const bearer = /^[Bb][Ee][Aa][Rr][Ee][Rr] ([A-Za-z0-9_-]{43})\.([A-Za-z0-9_-]{44})$/.exec(req.headers.authorization ?? '')
    const row = bearer ? await store.read(rowOf('code', bearer[1]!)) : undefined
    const known = bearer && isRow<Code>(row) && theirs(row) && row.token !== null && same(row.token, sha(`${bearer[1]}.${bearer[2]}`)) && !row.revoked && row.tokenExpires !== null
    const good = known && t.now() < row.tokenExpires!
    if (known && !good) {
      // a token seen run out is ended for good, like one whose code was exchanged twice
      const key = rowOf('code', bearer[1]!)
      await store.transact([key], (rows): RowWrites => {
        const now = rows.get(key)
        return isRow<Code>(now) && now.token === row.token && !now.revoked ? { [key]: { ...now, revoked: true } } : {}
      }).catch(() => undefined)
    }
    if (!good) { oauth(res, 401, 'invalid_token', { 'WWW-Authenticate': 'Bearer error="invalid_token"' }); return }
    t.send(res, 200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', Pragma: 'no-cache' }, JSON.stringify(claimsOf(row as Code)))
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
      if (await openTx(req, id) === null) { t.json(res, 409, { error: 'over' }); return 'refused' }
      return { belongs: id }
    },
    began: async (attempt, belongs) => {
      if (belongs === null) throw new Error('bridge: an attempt without a transaction')
      const key = rowOf('attempt', attempt)
      // the attempt's link lives as long as a login of it may still be taken
      await store.transact([key], () => ({ [key]: { tx: belongs, expires: t.now() + BRIDGE_TIMES.transaction + 11 * 60_000 } }))
    },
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
      // a fault of the store here comes after the library handed the login out: it cannot be taken again,
      // so the browser is told that this login ended (and, on the same device, leaves the address with the code)
      const done = await finish(attempt, handed).catch(() => null)
      if (done === null) {
        // the transaction ended otherwise meanwhile: nothing goes to the client from here
        if (way === 'redeem') t.send(res, 303, { Location: '/?zurueck=offen', ...t.NO_STORE, 'Set-Cookie': [clear] })
        else t.json(res, 200, { over: true }, { 'Set-Cookie': [clear] })
        return
      }
      const location = backWith({ code: done.code, state: done.state })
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
        if (req.method !== 'POST' || (req.headers['content-type'] ?? '').split(';')[0]!.trim().toLowerCase() !== 'application/x-www-form-urlencoded') { t.send(res, 405, { Allow: 'GET, POST', ...t.NO_STORE }); return true }
        const body = await t.bodyOf(req, 8192)
        if ('error' in body) { res.on('finish', () => req.destroy()); t.send(res, body.error, { Connection: 'close', ...t.NO_STORE }); return true }
        await authorize(res, new URLSearchParams(body.text))
        return true
      }
      if (path === '/token') {
        if (req.method !== 'POST') { t.send(res, 405, { Allow: 'POST', ...t.NO_STORE }); return true }
        await token(req, res)
        return true
      }
      if (path === '/userinfo') {
        if (req.method !== 'GET' && req.method !== 'POST') { t.send(res, 405, { Allow: 'GET, POST', ...t.NO_STORE }); return true }
        await userinfo(req, res)
        return true
      }
      if (req.method === 'POST' && path === '/abbrechen-anmeldung') {
        const form = await t.ownPost(req, res)
        if (form === null) { t.json(res, 403, { error: 'forbidden' }); return true }
        const id = form.get('t') ?? ''
        if (await openTx(req, id) === null) { t.json(res, 409, { error: 'over' }); return true }
        const key = rowOf('tx', id)
        let state: string | null | undefined
        await store.transact([key], (rows) => {
          state = undefined
          const tx = rows.get(key)
          if (!isRow<Tx>(tx) || !theirs(tx) || tx.status !== 'open') return {}
          if (tx.expires <= t.now()) return { [key]: { ...tx, status: 'expired' } }
          state = tx.state
          return { [key]: { ...tx, status: 'denied' } }
        })
        if (state === undefined) { t.json(res, 409, { error: 'over' }); return true }
        t.json(res, 200, { weiter: backWith({ error: 'access_denied', state }) }, { 'Set-Cookie': [t.cookie(TX + id, '', 0)] })
        return true
      }
      return false
    },
    sweep: () => { void store.sweep('bridge/', t.now()).catch(() => undefined) },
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
 * its address, the same after a restart with both unchanged, and one more with every change of either.
 * Rows of a transaction and a code carry the generation they were made under, so what was begun under an
 * earlier registration makes nothing, also where that registration is set again later.
 */
export async function registrationOf (store: LoginStore, cfg: Pick<BridgeConfig, 'clientId' | 'redirectUri'>): Promise<number> {
  let gen = 0
  await store.transact([REGISTRATION], (rows): RowWrites => {
    const row = rows.get(REGISTRATION)
    const before = isRow<{ client: string, redirect: string, gen: number }>(row) && Number.isSafeInteger(row.gen) ? row : null
    if (before && before.client === cfg.clientId && before.redirect === cfg.redirectUri) { gen = before.gen; return {} }
    gen = (before?.gen ?? 0) + 1
    return { [REGISTRATION]: { client: cfg.clientId, redirect: cfg.redirectUri, gen } }
  })
  return gen
}

/** Start the bridge over an opened service. Port 0 picks a free one. */
export async function serveBridge (opts: ServeOptions, cfg: BridgeConfig): Promise<{ server: Server, port: number }> {
  const gen = await registrationOf(cfg.store, cfg)
  return serveWith(opts, (tools) => bridgeFront(cfg, tools, gen))
}
