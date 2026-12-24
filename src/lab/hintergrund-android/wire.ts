// What the probe does towards the mediator, over HTTP, with everything from outside handed in: the same functions run
// in the WebView (web/main.ts), on the laptop (laptop.mjs, the deposits) and in the tests over a simulated mediator.
//
// One identity, one sign-in, one token per account and run; nothing is kept (G1). Only a test mediator is ever asked,
// and its DID must be a did:peer:2: either the local one, whose DID names a loopback address and which is reached at a
// private address, or, for a week away from the laptop, one behind https whose DID names the very address given.

import { authenticateToMediator, didKey, jwk, multibase, pack, resolveMediator, unpack } from 'vti-didcomm-013'
import { ed25519, x25519 } from '@noble/curves/ed25519.js'

export interface Identity { did: string, kid: string, edSecret: Uint8Array, xSecret: Uint8Array, xPublic: Uint8Array }
export interface Mediator { did: string, restEndpoint: string, authEndpoint: string, kid: string, x25519Pub: Uint8Array }
export interface Session { med: Mediator, token: string }
export type Fetch = (url: string, init: RequestInit) => Promise<Response>
/** `base`: the address the mediator is reached at; `now`: a clock in ms that does not stop while the device sleeps. */
export interface Io { mediatorDid: string, base: string, fetch: Fetch, now: () => number, deadlineMs: number }
export type Step = { outcome: 'yes' | 'no' | 'open', why?: string, code?: 'refused' | 'net' | 'foreign' | 'wrong-crypto', count?: number, ids?: string[], server?: number }

const STATUS_REQ = 'https://didcomm.org/messagepickup/3.0/status-request', STATUS = 'https://didcomm.org/messagepickup/3.0/status'
const POLICY = { allowInsecure: true, allowPrivate: true }
const PAGE = 100

/** An answer of the mediator that says no. Everything else that goes wrong is "open". */
export class Refused extends Error {}
/** The mediator was not reached, or did not answer in time: code "net". */
export class Unreached extends Error {}

const agreementOf = (did: string) => {
  const doc = didKey.resolve(did).didDocument as { keyAgreement: (string | { id: string })[], verificationMethod: { id: string, publicKeyMultibase: string }[] }
  const ref = doc.keyAgreement[0]!, id = typeof ref === 'string' ? ref : ref.id
  return { kid: id, xPublic: multibase.decodeMultikey(doc.verificationMethod.find((m) => m.id === id)!.publicKeyMultibase).key }
}
/** The X25519 key of a did:key, read from the DID. */
export const encryptionKeyOf = (did: string): Uint8Array => agreementOf(did).xPublic

/** The account of a 32-byte seed: a did:key of its own. */
export function identityOf(seed: Uint8Array): Identity {
  const did = `did:key:${multibase.encodeMultikey(multibase.MULTICODEC.ED25519_PUB, ed25519.getPublicKey(seed))}`
  const xSecret = ed25519.utils.toMontgomerySecret(seed)
  return { did, kid: agreementOf(did).kid, edSecret: seed, xSecret, xPublic: x25519.getPublicKey(xSecret) }
}

/** The address the mediator is reached at: plain HTTP to a literal private IPv4 address. Loopback is refused for the
 *  device (`device`): what goes through `adb reverse` is not the traffic of the device's own network. */
export function assertAddress(base: string, device: boolean): void {
  const m = /^http:\/\/(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3}):\d{2,5}$/.exec(base)
  const [a, b] = m ? [Number(m[1]), Number(m[2])] : [-1, -1]
  const local = a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)
  if (!m || new URL(base).origin !== base || !(local || (!device && a === 127))) throw new Error('not an address of the local test mediator')
}

/** The mediator, read from its DID alone, without asking the network. */
export async function localMediator(did: string): Promise<Mediator> {
  if (!/^did:peer:2\./.test(did)) throw new Error('the mediator has no did:peer:2')
  const med = await resolveMediator(did, { netPolicy: POLICY }) as Mediator
  for (const u of [med.restEndpoint, med.authEndpoint]) if (!/^http:\/\/127\.0\.0\.1:\d+\//.test(u)) throw new Error('the DID does not name a local test mediator')
  return med
}

/** The mediator behind `io.base`, and no other: the local one over plain HTTP, or one over https whose DID names exactly
 *  that address. The one real people use is refused by name; its address must never get into a measurement. */
export async function mediatorAt(io: { mediatorDid: string, base: string }, device: boolean): Promise<Mediator> {
  if (!io.base.startsWith('https://')) { assertAddress(io.base, device); return localMediator(io.mediatorDid) }
  const u = new URL(io.base)
  if (u.origin !== io.base || u.hostname.replace(/\.+$/, '') === 'mediator.web-of-trust.de') throw new Error('not an address of a test mediator')
  if (!/^did:peer:2\./.test(io.mediatorDid)) throw new Error('the mediator has no did:peer:2')
  const med = await resolveMediator(io.mediatorDid, {}) as Mediator
  for (const e of [med.restEndpoint, med.authEndpoint]) if (new URL(e).origin !== io.base) throw new Error('the DID does not name this address')
  return med
}

/** Why something went wrong, for a log: no addresses, no text of the other side. */
export const reason = (e: unknown) => String((e as Error)?.message ?? e).replace(/\b(https?|did):\S+/g, '<…>').slice(0, 120)

type Answer = { data: Record<string, unknown> }
export type Ask = (url: string, init: RequestInit) => Promise<{ answer: Answer, res: Response }>

/** The one place where an answer counts. The address that was checked is the one that answers: a redirect is an error. `work` makes its requests with `ask` and reads the answers, unpacking
 *  included; what it gives counts only where all of it ended before the deadline by `io.now`, also where the timer is
 *  late. `Unreached` is said only where no answer of any kind came in the whole of it; one that came, and too late or
 *  not to its end, is another matter. An answer is a success only where HTTP status and body agree on it, and a no only where both say so. */
export async function inTime<T>(io: Io, med: Mediator, work: (ask: Ask) => Promise<T>): Promise<T> {
  const until = io.now() + io.deadlineMs, stop = new AbortController(), own = new URL(med.restEndpoint).origin
  let answered = false
  const failed = (why: string) => (answered ? new Error(`${why}, though the mediator had begun to answer`) : new Unreached(why)), late = () => failed(`no complete answer within ${io.deadlineMs} ms`)
  const ask: Ask = async (url, init) => {
    if (new URL(url).origin !== own) throw new Error('a request to another host')
    let res: Response, text: string
    try { res = await io.fetch(io.base + url.slice(own.length), { ...init, signal: stop.signal, redirect: 'error' }); answered = true; text = await res.text() } catch (e) { throw failed(reason(e)) }
    let j: { httpCode?: unknown, errorCode?: unknown, errorCodeStr?: unknown, data?: unknown } | null = null
    try { j = JSON.parse(text) } catch { /* unreadable */ }
    if (!j || typeof j !== 'object' || j.httpCode !== res.status) throw new Error(`an unreadable answer (status ${res.status})`)
    if (res.status === 200 && j.errorCode === 0 && j.data && typeof j.data === 'object') return { answer: { data: j.data as Record<string, unknown> }, res: new Response(text, { status: 200 }) }
    const why = `status ${res.status}, ${String(j.errorCodeStr).replace(/[^\w.]/g, '').slice(0, 40)}`
    throw res.status >= 400 && res.status < 500 && typeof j.errorCode === 'number' && j.errorCode !== 0 ? new Refused(`the mediator refused: ${why}`) : new Error(`no success: ${why}`)
  }
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const r = await Promise.race([work(ask), new Promise<never>((_, no) => { timer = setTimeout(() => no(late()), io.deadlineMs) })])
    if (io.now() >= until) throw late()
    return r
  } catch (e) {
    if (io.now() >= until) throw late()
    throw e
  } finally { clearTimeout(timer); stop.abort() }
}

export async function signIn(io: Io, med: Mediator, id: Identity): Promise<Session> {
  return inTime(io, med, async (ask) => {
    const a = await authenticateToMediator({ mediatorDid: med.did, clientDid: id.did, clientX25519Private: id.xSecret, clientX25519Public: id.xPublic, netPolicy: POLICY, fetch: async (url: string, init: RequestInit) => (await ask(url, init)).res })
    if (typeof a.accessToken !== 'string' || !a.accessToken) throw new Error('a sign-in without a token')
    return { med, token: a.accessToken }
  })
}
export const post = (ask: Ask, s: Session, path: string, type: string, body: BodyInit, method = 'POST') => ask(`${s.med.restEndpoint.replace(/\/+$/, '')}${path}`, { method, headers: { authorization: `Bearer ${s.token}`, 'content-type': type }, body })

/** How many messages wait, by a Message Pickup 3.0 `status-request`. */
export async function status(io: Io, s: Session, id: Identity): Promise<Step> {
  return inTime(io, s.med, async (ask) => {
    const t = Math.floor(Date.now() / 1000), mine = { kid: id.kid, privateJwk: jwk.privateJwk('X25519', id.xSecret, id.xPublic) }, theirs = { kid: s.med.kid, publicJwk: jwk.publicJwk('X25519', s.med.x25519Pub) }
    const message = { id: `urn:uuid:${crypto.randomUUID()}`, typ: 'application/didcomm-plain+json', type: STATUS_REQ, from: id.did, to: [s.med.did], created_time: t, expires_time: t + 300, return_route: 'all', body: {} }
    const { answer } = await post(ask, s, '/inbound', 'application/json', await pack({ message, sender: mine, recipient: theirs }))
    if (typeof answer.data.Ephemeral !== 'string') return { outcome: 'open', why: 'no status in the answer' }
    const u = await unpack(answer.data.Ephemeral, mine, { publicJwk: theirs.publicJwk }) as { authenticated: boolean, message: { type?: string, thid?: string, created_time?: unknown, body?: { recipient_did?: unknown, message_count?: unknown } } }
    if (!u.authenticated || u.message.type !== STATUS || u.message.thid !== message.id) return { outcome: 'open', why: 'no status that answers this request' }
    const { recipient_did: of, message_count: count } = u.message.body ?? {}
    if (of !== id.did) return { outcome: 'no', code: 'foreign', why: 'a status of another account' }
    return typeof count === 'number' && Number.isSafeInteger(count) && count >= 0 ? { outcome: 'yes', count, ...(typeof u.message.created_time === 'number' ? { server: u.message.created_time } : {}) } : { outcome: 'open', why: 'a status without a count' }
  })
}

const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('')
export const sha256 = async (text: string) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))

/** Which messages wait, by `/fetch` with `DoNotDelete`: nothing is collected, and no envelope is opened. A full page is
 *  no whole list, unless the caller takes page after page (`paged`). */
export async function fetchIds(io: Io, s: Session, id: Identity, paged = false): Promise<Step> {
  return inTime(io, s.med, async (ask) => {
    const { answer } = await post(ask, s, '/fetch', 'application/json', JSON.stringify({ limit: PAGE, delete_policy: 'DoNotDelete' }))
    const { success, get_errors: g, delete_errors: d } = answer.data as { success?: { msg_id?: unknown, to_address?: unknown, msg?: unknown }[], get_errors?: unknown[], delete_errors?: unknown[] }
    if (!Array.isArray(success) || g?.length || d?.length) return { outcome: 'open', why: 'no whole list' }
    if (success.length >= PAGE && !paged) return { outcome: 'open', why: 'a full page: more may wait' }
    const own = await sha256(id.did), ids: string[] = []
    for (const m of success) {
      if (m?.to_address !== own) return { outcome: 'no', code: 'foreign', why: 'a message of another account' }
      if (typeof m.msg !== 'string' || m.msg_id !== await sha256(m.msg) || ids.includes(m.msg_id)) return { outcome: 'open', why: 'a message whose id is not that of its text' }
      ids.push(m.msg_id)
    }
    return { outcome: 'yes', ids }
  })
}

/** WebCrypto works here: the SHA-256 of "abc" is the published one, and AES-GCM opens what it closed. */
async function webCrypto(): Promise<Step> {
  if (await sha256('abc') !== 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad') return { outcome: 'no', code: 'wrong-crypto', why: 'a wrong SHA-256' }
  const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']), iv = crypto.getRandomValues(new Uint8Array(12))
  const open = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode('abc')))
  return hex(open) === '616263' ? { outcome: 'yes' } : { outcome: 'no', code: 'wrong-crypto', why: 'AES-GCM did not give the text back' }
}

/** The account's first sign-in, which makes it known to the mediator: before that nothing can be deposited for it. */
export async function register(io: Io, seed: Uint8Array): Promise<{ outcome: 'yes', did: string } | (Step & { outcome: 'open' })> {
  try {
    const id = identityOf(seed)
    await signIn(io, await mediatorAt(io, true), id)
    return { outcome: 'yes', did: id.did }
  } catch (e) { return { outcome: 'open', why: reason(e), ...(e instanceof Unreached ? { code: 'net' } : {}) } }
}

/** One look at the account's mailbox. Every step is noted once, when it has ended; after one that is no yes, nothing
 *  further is asked. */
export async function look(io: Io, seed: Uint8Array, note: (kind: string, step: Step) => void): Promise<void> {
  const step = async (kind: string, work: () => Promise<Step>): Promise<boolean> => {
    let r: Step
    try { r = await work() } catch (e) { r = e instanceof Refused ? { outcome: 'no', code: 'refused', why: reason(e) } : { outcome: 'open', why: reason(e), ...(e instanceof Unreached ? { code: 'net' } : {}) } }
    note(kind, r)
    return r.outcome === 'yes'
  }
  let id!: Identity, s!: Session
  if (!await step('webcrypto', webCrypto)) return
  if (!await step('signin', async () => { id = identityOf(seed); s = await signIn(io, await mediatorAt(io, true), id); return { outcome: 'yes' } })) return
  if (!await step('status', () => status(io, s, id))) return
  await step('fetch', () => fetchIds(io, s, id))
}

/** What one visit to one mailbox gave. `step` is how far it came. The mediator made the count between
 *  `asked` and `answered` by `io.now`, and named the second of its own clock in between: `server`. */
export interface Visit { step: 'signin' | 'status' | 'fetch' | 'release' | 'done', outcome: Step['outcome'], why?: string, code?: Step['code'], asked?: number, answered?: number, count?: number, released?: string[], server?: number }

/** One visit of the week: how many messages wait, by the status alone, which touches none of them. With `collect`, as
 *  when the person asks for it, the account then takes its messages, page after page, and releases them itself. */
export async function visit(io: Io, seed: Uint8Array, collect: boolean): Promise<Visit> {
  const v: Visit = { step: 'signin', outcome: 'open' }
  const failed = (r: Step): Visit => ({ ...v, outcome: r.outcome, ...(r.why ? { why: r.why } : {}), ...(r.code ? { code: r.code } : {}) })
  try {
    const id = identityOf(seed), s = await signIn(io, await mediatorAt(io, true), id)
    v.step = 'status'
    const asked = io.now(), n = await status(io, s, id)
    if (n.outcome !== 'yes') return failed(n)
    Object.assign(v, { asked, answered: io.now(), count: n.count, ...(n.server === undefined ? {} : { server: n.server }) })
    for (let more = collect && n.count! > 0; more;) {
      v.step = 'fetch'
      const f = await fetchIds(io, s, id, true)
      if (f.outcome !== 'yes') return failed(f)
      const ids = f.ids!
      more = ids.length >= PAGE
      if (!ids.length) break
      v.step = 'release'
      const { answer } = await inTime(io, s.med, (ask) => post(ask, s, '/delete', 'application/json', JSON.stringify({ message_ids: ids }), 'DELETE'))
      const { success, errors } = answer.data as { success?: unknown[], errors?: unknown[] }
      const gone = ids.filter((x) => Array.isArray(success) && success.includes(x))
      v.released = [...v.released ?? [], ...gone]
      // without this a page that cannot be released would be asked for again and again
      if (errors?.length || gone.length !== ids.length) return failed({ outcome: 'open', why: 'not every message was released' })
    }
    return { ...v, step: 'done', outcome: 'yes' }
  } catch (e) { return failed(e instanceof Refused ? { outcome: 'no', code: 'refused', why: reason(e) } : { outcome: 'open', why: reason(e), ...(e instanceof Unreached ? { code: 'net' } : {}) }) }
}
