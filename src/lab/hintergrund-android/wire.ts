// What the probe does towards the mediator, over HTTP, with everything from outside handed in: the same functions run
// in the WebView (web/main.ts), on the laptop (laptop.mjs, the deposits) and in the tests over a simulated mediator.
//
// One identity, one sign-in, one token per account and run; nothing is kept (G1). Only a test mediator is ever asked,
// and its DID must be a did:peer:2: either the local one, whose DID names a loopback address and which is reached at a
// private address, or, for a week away from the laptop, one behind https whose DID names the very address given.

import { authenticateToMediator, didKey, jwk, multibase, pack, resolveMediator, unpack } from 'vti-didcomm-013'
import { decodeEnvelope } from 'vti-tsp-10'
import { ed25519, x25519 } from '@noble/curves/ed25519.js'

export interface Identity { did: string, kid: string, edSecret: Uint8Array, xSecret: Uint8Array, xPublic: Uint8Array }
export interface Mediator { did: string, restEndpoint: string, wsEndpoint?: string | null, authEndpoint: string, kid: string, x25519Pub: Uint8Array }
export interface Session { med: Mediator, token: string }
export type Fetch = (url: string, init: RequestInit) => Promise<Response>
/** `base`: the address the mediator is reached at; `now`: a clock in ms that does not stop while the device sleeps. */
export interface Io { mediatorDid: string, base: string, fetch: Fetch, now: () => number, deadlineMs: number, socket?: (url: string, protocols: string[]) => WebSocket }
export type Step = { outcome: 'yes' | 'no' | 'open', why?: string, code?: 'refused' | 'net' | 'foreign' | 'wrong-crypto' | 'no-mux' | 'no-grant' | 'scope', count?: number, ids?: string[], server?: number, attached?: boolean, carried?: boolean, notices?: string[], unknown?: number }

const PICKUP = 'https://didcomm.org/messagepickup/3.0/', STATUS = `${PICKUP}status`
const POLICY = { allowInsecure: true, allowPrivate: true }
const PAGE = 100

/** An answer of the mediator that says no. Everything else that goes wrong is "open". `problem`: the code of its DIDComm
 *  problem report, where the answer says that it is one. */
export class Refused extends Error { problem?: string }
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
    let j: { httpCode?: unknown, errorCode?: unknown, errorCodeStr?: unknown, message?: unknown, data?: unknown } | null = null
    try { j = JSON.parse(text) } catch { /* unreadable */ }
    if (!j || typeof j !== 'object' || j.httpCode !== res.status) throw new Error(`an unreadable answer (status ${res.status})`)
    if (res.status === 200 && j.errorCode === 0 && j.data && typeof j.data === 'object') return { answer: { data: j.data as Record<string, unknown> }, res: new Response(text, { status: 200 }) }
    const why = `status ${res.status}, ${String(j.errorCodeStr).replace(/[^\w.]/g, '').slice(0, 40)}`
    const no: Error & { problem?: string } = res.status >= 400 && res.status < 500 && typeof j.errorCode === 'number' && j.errorCode !== 0 ? new Refused(`the mediator refused: ${why}`) : new Error(`no success: ${why}`)
    if (j.errorCodeStr === 'DIDCommProblemReport' && typeof j.message === 'string') try { const { code } = JSON.parse(j.message) as { code?: unknown }; if (typeof code === 'string') no.problem = code } catch { /* no problem report */ }
    throw no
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

const mine = (id: Identity) => ({ kid: id.kid, privateJwk: jwk.privateJwk('X25519', id.xSecret, id.xPublic) })
const theirs = (med: Mediator) => ({ kid: med.kid, publicJwk: jwk.publicJwk('X25519', med.x25519Pub) })
export interface Message { id?: string, type?: string, thid?: string, created_time?: unknown, body?: Record<string, unknown>, attachments?: unknown }
/** A DIDComm message of `id` to the mediator, closed. */
export async function toMediator(med: Mediator, id: Identity, type: string, body: object): Promise<{ id: string, jwe: string }> {
  const t = Math.floor(Date.now() / 1000), message = { id: `urn:uuid:${crypto.randomUUID()}`, typ: 'application/didcomm-plain+json', type, from: id.did, to: [med.did], created_time: t, expires_time: t + 300, return_route: 'all', body }
  return { id: message.id, jwe: await pack({ message, sender: mine(id), recipient: theirs(med) }) as string }
}
/** A message of the mediator to `id`, opened; null where it is not shown to be the mediator's. */
export async function fromMediator(med: Mediator, id: Identity, text: string): Promise<Message | null> {
  const u = await unpack(text, mine(id), { publicJwk: theirs(med).publicJwk }) as { authenticated: boolean, message: Message }
  return u.authenticated ? u.message : null
}
/** Waits until everything that came on the connection so far has been read. What has not come yet, nobody here knows. */
export type Heard = () => Promise<void>
/** One request of Message Pickup 3.0, about the account `of`, and the answer that belongs to it. Answered or refused, it is
 *  given back only after what the connection said before it, within the same deadline. */
async function pickup(ask: Ask, s: Session, id: Identity, what: string, of: string, body: object = {}, heard?: Heard): Promise<Message | null> {
  try { return await asked(ask, s, id, what, of, body) } finally { await heard?.() }
}
async function asked(ask: Ask, s: Session, id: Identity, what: string, of: string, body: object): Promise<Message | null> {
  const q = await toMediator(s.med, id, `${PICKUP}${what}`, { ...body, ...(of === id.did ? {} : { recipient_did: of }) }), { answer } = await post(ask, s, '/inbound', 'application/json', q.jwe)
  const m = typeof answer.data.Ephemeral === 'string' ? await fromMediator(s.med, id, answer.data.Ephemeral) : null
  return m?.thid === q.id ? m : null
}

/** How many messages wait for `of` (the one who asks, unless it is another), by a `status-request`. */
export async function status(io: Io, s: Session, id: Identity, of = id.did, heard?: Heard): Promise<Step> {
  return inTime(io, s.med, async (ask) => {
    const m = await pickup(ask, s, id, 'status-request', of, {}, heard)
    if (m?.type !== STATUS) return { outcome: 'open', why: 'no status that answers this request' }
    const { recipient_did: who, message_count: count } = m.body ?? {}
    if (who !== of) return { outcome: 'no', code: 'foreign', why: 'a status of another account' }
    return typeof count === 'number' && Number.isSafeInteger(count) && count >= 0 ? { outcome: 'yes', count, ...(typeof m.created_time === 'number' ? { server: m.created_time } : {}) } : { outcome: 'open', why: 'a status without a count' }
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

/** Every step is noted once, when it has ended; what it gave where it is a yes, else null. */
const stepper = (note: (kind: string, step: Step) => void) => async (kind: string, work: () => Promise<Step>): Promise<Step | null> => {
  let r: Step
  try { r = await work() } catch (e) { r = e instanceof Refused ? { outcome: 'no', code: 'refused', why: reason(e) } : { outcome: 'open', why: reason(e), ...(e instanceof Unreached ? { code: 'net' } : {}) } }
  note(kind, r)
  return r.outcome === 'yes' ? r : null
}

/** One look at the account's mailbox. After a step that is no yes, nothing further is asked. */
export async function look(io: Io, seed: Uint8Array, note: (kind: string, step: Step) => void): Promise<void> {
  const step = stepper(note)
  let id!: Identity, s!: Session
  if (!await step('webcrypto', webCrypto)) return
  if (!await step('signin', async () => { id = identityOf(seed); s = await signIn(io, await mediatorAt(io, true), id); return { outcome: 'yes' } })) return
  if (!await step('status', () => status(io, s, id))) return
  await step('fetch', () => fetchIds(io, s, id))
}

// ── a pickup key of its own ──
// The device holds a key that is no key of the account. The account has signed a `muxGrant` for it (scope `pickup`), and
// the mediator answers for the account while the pickup key has a `didcomm-mux` connection open. The device asks and
// closes: it never acknowledges or deletes, and never opens `tsp-mux`, which hands over what waits unasked.

const utf8 = (b: Uint8Array) => new TextDecoder().decode(b)
const fromB64u = (t: string) => Uint8Array.from(atob(t.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0))
/** Who sent a stored message, as its envelope says in the clear, without opening it; null where that is no whole envelope,
 *  or names no DID. It is what the envelope says: only the one who opens it learns whether it is true. */
export function outerSender(text: string): string | null {
  try {
    const did = (v: unknown) => (typeof v === 'string' && /^did:[a-z0-9]+:[\w.:%-]+$/.test(v) ? v : null)
    if (!text.startsWith('{')) return did(decodeEnvelope(fromB64u(text)).envelope.sender)
    const jwe = JSON.parse(text) as Record<'protected' | 'iv' | 'ciphertext' | 'tag', string> & { recipients?: ({ header?: { kid?: unknown }, encrypted_key?: unknown } | null)[] }, { skid } = JSON.parse(utf8(fromB64u(jwe.protected))) as { skid?: unknown }
    const bytes = (v: unknown) => typeof v === 'string' && /^[\w-]+$/.test(v), to = (r: { header?: { kid?: unknown }, encrypted_key?: unknown } | null) => bytes(r?.encrypted_key) && typeof r?.header?.kid === 'string'
    if (![jwe.iv, jwe.ciphertext, jwe.tag].every(bytes) || !Array.isArray(jwe.recipients) || !jwe.recipients.length || !jwe.recipients.every(to)) return null
    return typeof skid === 'string' && /^[^#]+#[^#]+$/.test(skid) ? did(skid.split('#')[0]) : null
  } catch { return null }
}

/** What waits for `of`, as far as the mediator hands it over at once, by a `delivery-request`: the ids of the mail, and apart from it those of the mediator's own
 *  messages, told by the sender on the envelope. The messages stay at the mediator, which notes that it handed them over. */
export async function delivery(io: Io, s: Session, id: Identity, of: string, heard?: Heard): Promise<Step> {
  return inTime(io, s.med, async (ask) => {
    const m = await pickup(ask, s, id, 'delivery-request', of, { limit: PAGE }, heard)
    if (m?.type !== `${PICKUP}delivery` || !Array.isArray(m.attachments)) return { outcome: 'open', why: 'no delivery that answers this request' }
    if (m.body?.recipient_did !== of) return { outcome: 'no', code: 'foreign', why: 'a delivery of another account' }
    const ids: string[] = [], notices: string[] = []
    let unknown = 0
    for (const a of m.attachments as { id?: unknown, data?: { base64?: unknown } }[]) {
      const text = typeof a?.data?.base64 === 'string' ? utf8(fromB64u(a.data.base64)) : ''
      if (typeof a?.id !== 'string' || a.id !== await sha256(text) || ids.includes(a.id) || notices.includes(a.id)) return { outcome: 'open', why: 'a message whose id is not that of its text' }
      const from = outerSender(text)
      if (from === null) unknown++; else (from === s.med.did ? notices : ids).push(a.id)
    }
    return { outcome: 'yes', ids, notices, unknown }
  })
}

/** How long to wait, once the connection is ready, for the word that it carries the account. Without it the request
 *  is made all the same: only the mediator's refusal says that there is no grant. */
const ATTACH_MS = 3_000
const EVENT = { type: 'https://trusttasks.org/binding/didcomm/0.1/envelope', doc: 'https://trusttasks.org/spec/messaging/mux/event/0.1' }
/** The pickup key's connection. `didcomm` is offered as the second choice: a mediator without multiplexing picks it, so
 *  that it can be told from one that was not reached. The token goes along as a subprotocol; a page can set no header.
 *  All of it has one deadline by `io.now`. `stands`: the connection is open. `carries`: and it was said to carry the account
 *  with the scope `pickup` alone, never with another one, and not taken back. */
export async function openMux(io: Io, s: Session, id: Identity, of: string): Promise<{ step: Step, stands: () => boolean, carries: () => boolean, heard: Heard, close: () => void }> {
  const own = new URL(s.med.restEndpoint), url = new URL(s.med.wsEndpoint ?? `${s.med.restEndpoint.replace(/\/+$/, '').replace(/^http/, 'ws')}/ws`)
  if (url.host !== own.host) throw new Error('a request to another host')
  const until = io.now() + io.deadlineMs, late: Step = { outcome: 'open', why: `the connection was not ready within ${io.deadlineMs} ms` }
  const ws = (io.socket ?? ((u, p) => new WebSocket(u, p)))(io.base.replace(/^http/, 'ws') + url.pathname, [`bearer.${s.token}`, 'didcomm-mux', 'didcomm'])
  let timer: ReturnType<typeof setTimeout> | undefined, attachBy = 0, attached = false, spoiled = false, turn = Promise.resolve()
  const step = await new Promise<Step>((end) => {
    const done = (r: Step) => end(r.outcome !== 'open' && io.now() >= until ? late : r)
    timer = setTimeout(() => done(late), io.deadlineMs)
    ws.onopen = () => {
      if (ws.protocol === 'didcomm') done({ outcome: 'no', code: 'no-mux', why: 'the mediator carries no other account on a connection' })
      else if (ws.protocol !== 'didcomm-mux') done({ outcome: 'open', why: 'the mediator chose no known subprotocol' })
    }
    // a page is not told why a connection failed
    ws.onerror = ws.onclose = () => done({ outcome: 'open', why: 'the connection failed or was closed' })
    const heard = async (data: unknown) => {
      const m = typeof data === 'string' ? await fromMediator(s.med, id, data).catch(() => null) : null
      if (m?.type !== EVENT.type || m.body?.type !== EVENT.doc) return
      const { event, dids } = (m.body.payload ?? {}) as { event?: unknown, dids?: { did?: unknown, scope?: unknown }[] }, mine = Array.isArray(dids) ? dids.filter((d) => d?.did === of) : []
      if (event === 'ready' && !attachBy) {
        const ms = Math.min(ATTACH_MS, until - io.now())
        attachBy = io.now() + ms
        clearTimeout(timer); timer = setTimeout(() => done({ outcome: 'yes', attached: false }), ms)
      }
      if (event === 'detached' && mine.length) attached = false
      if (event !== 'attached' || !mine.length) return
      // what the connection may do is one thing for all of it: said otherwise once, before or after, it is not relied on again
      const sound = mine.length === 1 && JSON.stringify(mine[0]!.scope) === '["pickup"]'
      if (!sound) spoiled = true
      if (!attachBy) done({ outcome: 'open', why: 'the mediator said "attached" before "ready"' })
      else if (io.now() >= attachBy) done({ outcome: 'yes', attached: false })
      else if (!sound) done({ outcome: 'no', code: 'scope', why: 'the grant allows something else than pickup alone' })
      else { attached = true; done({ outcome: 'yes', attached: true }) }
    }
    // one after the other: opening one may take longer than opening the next
    ws.onmessage = ({ data }) => { turn = turn.then(() => heard(data)) }
  }).finally(() => clearTimeout(timer))
  const stands = () => ws.readyState === 1
  // what comes in while the earlier ones are opened has been received as well
  const heard = async () => { for (let last; last !== turn;) await (last = turn) }
  return { step, stands, carries: () => stands() && step.attached === true && attached && !spoiled, heard, close: () => ws.close() }
}

/** What the device says at the end of a look. "no-look": it could not find out; that is never "none". */
export type Says = 'mail' | 'none' | 'no-look'
/** One look at the mailbox of `of` with the pickup key of `seed`. `countAll` is the control made wrong on purpose: it
 *  takes the mediator's own messages for mail. */
export async function lookWithPickupKey(io: Io, seed: Uint8Array, of: string, countAll: boolean, note: (kind: string, step: Step | { outcome: 'yes', says: Says }) => void): Promise<void> {
  let says: Says = 'no-look', id!: Identity, s!: Session, mux: Awaited<ReturnType<typeof openMux>> | undefined
  const step = stepper(note)
  /** An answer counts only if the connection carries the account when it is there. The mediator refuses in the same words
   *  where the connection is gone; only while it stands is the refusal about the grant. */
  const granted = (work: () => Promise<Step>) => async (): Promise<Step> => {
    try {
      const r = await work()
      return r.outcome !== 'yes' ? r : mux!.carries() ? { ...r, carried: true } : { outcome: 'open', why: 'answered, but the connection was not shown to carry the account' }
    } catch (e) {
      if (!(e instanceof Refused) || e.problem !== 'e.p.authorization.did.session_mismatch') throw e
      return mux!.stands() ? { outcome: 'no', code: 'no-grant', why: 'the mediator does not let this key ask for the account' } : { outcome: 'open', why: 'refused, but the connection was gone' }
    }
  }
  try {
    if (!await step('webcrypto', webCrypto)) return
    if (!await step('signin', async () => { id = identityOf(seed); s = await signIn(io, await mediatorAt(io, true), id); return { outcome: 'yes' } })) return
    if (!await step('mux', async () => { mux = await openMux(io, s, id, of); return mux.step })) return
    const n = await step('status', granted(() => status(io, s, id, of, mux!.heard)))
    if (n?.count === 0) says = 'none'
    if (!n?.count) return
    const d = await step('delivery', granted(() => delivery(io, s, id, of, mux!.heard)))
    if (d?.ids!.length) says = 'mail'
    if (!d || says === 'mail' || d.unknown || d.notices!.length !== n.count || d.notices!.length >= PAGE) return
    // the mediator hands over only so many bytes at once, and says nothing of what it left out
    const again = await step('recount', granted(() => status(io, s, id, of, mux!.heard)))
    if (again?.count === n.count) says = countAll ? 'mail' : 'none'
  } finally { mux?.close(); note('says', { outcome: 'yes', says }) }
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
