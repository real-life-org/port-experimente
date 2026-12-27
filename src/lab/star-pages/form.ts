// A star in pages of fixed size (src/lab/star-pages/PAGES.md): the form of one version of one page.
// Sealing, the key of one direction and the blinding of an anchor are the library's (@real-life/trust-protocol
// 0.52.0: `seal`, `unseal`, `starKeyOf`, `blindAnchor`). The page itself is not a document type of the library: its
// body and its checks are built here.
import { createHmac } from 'node:crypto'
import { digestBytes, jcs, seal, unseal, type Envelope } from 'rltp-recognition'
// the star's own functions are not among the package's entry points
import { blindAnchor, starKeyOf } from '../../../node_modules/rltp-recognition/dist/star.js'

export const SLOTS = 32          // places on a page, always all filled
export const START_BITS = 3      // a star starts with 2^3 pages
export const OVER_PLACES = 4     // places for the versions a version replaces, always all filled
export const MAX_BITS = 16       // no page name is longer
export const BODY_TYPE = 'star-page@1'
export const DOC_TYPE = 'https://real-life.org/trust-tasks/spec/star-page/0.1'

/** what both sides of a pair hold */
export interface Pair { shared: Uint8Array, sender: string, recipient: string, recipientKeyAgreement: string }
/** what only the sender holds for this pair, the same on each of its devices: derived from its seed and the pair */
export type Own = Uint8Array
export interface PageBody { type: string, page: string, salt: string, blinded: string[], over: string[] }
export interface Version { id: string, body: PageBody, document: Record<string, unknown> }

export const utf8 = (s: string): Uint8Array => new TextEncoder().encode(s)
export const hmac = (key: Uint8Array, msg: string): Uint8Array => new Uint8Array(createHmac('sha256', key).update(msg).digest())
export const u = (b: Uint8Array): string => 'u' + Buffer.from(b).toString('base64url')
const ID = /^sha256:[A-Za-z0-9_-]{20,90}$/, U = /^u[A-Za-z0-9_-]{43}$/, PAGE = /^[01]+-*$/
/** a page name as it travels: always of one length, whatever the depth of the page */
const written = (page: string): string => page.padEnd(MAX_BITS, '-')
const read = (page: string): string => page.replace(/-+$/, '')
export const ascending = (xs: readonly string[]): boolean => xs.every((x, i) => i === 0 || xs[i - 1]! < x)

export const ownOf = (seed: Uint8Array, pair: Pick<Pair, 'sender' | 'recipient'>): Own => hmac(seed, 'star-page/own/' + pair.sender + '/' + pair.recipient)
/** the first `bits` bits of where an anchor lies for this pair */
export function placeOf (placeKey: Uint8Array, anchor: string, bits = MAX_BITS): string {
  const h = hmac(placeKey, anchor); let s = ''
  for (let i = 0; i < bits; i++) s += (h[i >> 3]! >> (7 - (i & 7))) & 1
  return s
}
export const placeKeyOf = (own: Own): Uint8Array => hmac(own, 'place')
export const overlap = (p: string, q: string): boolean => p.startsWith(q) || q.startsWith(p)
/** do the pages in `by` cover all of `page`? */
export function covers (by: readonly string[], page: string): boolean {
  if (by.some((q) => page.startsWith(q))) return true
  if (page.length >= MAX_BITS || !by.some((q) => q.startsWith(page))) return false
  return covers(by, page + '0') && covers(by, page + '1')
}
const idOf = async (body: PageBody): Promise<string> => 'sha256:' + await digestBytes(utf8(jcs(body)))
const macOf = (k: Uint8Array, body: PageBody): string => u(hmac(k, jcs(body)))

/** falsified forms: `fillFromPair` the fillers come from what the recipient holds too; `deviceTag` the name of the
 *  device goes into the salt */
export interface FormWrong { fillFromPair?: boolean, deviceTag?: string }

/** One version of a page for one pair. Salt, fillers and with them the id follow from the page, its anchors and the
 *  versions it replaces alone, under keys only the sender's devices hold: the same state gives the same document. */
export async function buildVersion (pair: Pair, own: Own, page: string, anchors: readonly string[], over: readonly string[], wrong: FormWrong = {}): Promise<Version> {
  if (anchors.length > SLOTS || over.length > OVER_PLACES || new Set(anchors).size !== anchors.length || new Set(over).size !== over.length) throw new Error(`star-pages: more than a version holds (${anchors.length} anchors, ${over.length} to replace, or one twice)`)
  const salt = u(hmac(own, 'salt/' + jcs([page, [...anchors].sort(), [...over].sort()]) + (wrong.deviceTag ?? '')))
  const k = await starKeyOf(pair.shared, pair.sender, pair.recipient, salt)
  const fillKey = wrong.fillFromPair ? k : hmac(own, 'fill/' + salt)
  const blinded = await Promise.all(anchors.map((a) => blindAnchor(k, a)))
  for (let i = 0; blinded.length < SLOTS; i++) blinded.push(await blindAnchor(fillKey, 'fill/' + i))
  const named = [...over]
  for (let i = 0; named.length < OVER_PLACES; i++) named.push('sha256:' + await digestBytes(hmac(own, 'over/' + salt + '/' + i)))
  const body: PageBody = { type: BODY_TYPE, page: written(page), salt, blinded: blinded.sort(), over: named.sort() }
  return { id: await idOf(body), body, document: await documentOf(pair, body) }
}
/** the document of a body, with the proof that it is the contact's (also of a body no sender would build: for tests) */
export async function documentOf (pair: Pair, body: { salt: string }, type = DOC_TYPE): Promise<Record<string, unknown>> {
  const k = await starKeyOf(pair.shared, pair.sender, pair.recipient, body.salt)
  return { type, issuer: pair.sender, recipient: pair.recipient, payload: { body, proof: { mac: macOf(k, body as PageBody) } } }
}
export const sealVersion = (pair: Pair, v: Version): Promise<Envelope> => seal(v.document as never, pair.recipientKeyAgreement)

export type Checked = { ok: true, id: string, body: PageBody, k: Uint8Array } | { ok: false, reason: 'unreadable' | 'malformed' | 'not-from-the-contact' | 'unsupported' }
export const strings = (x: unknown): x is string[] => Array.isArray(x) && x.every((v) => typeof v === 'string')
export const only = (o: unknown, keys: readonly string[]): o is Record<string, unknown> => typeof o === 'object' && o !== null && !Array.isArray(o) && Object.keys(o).sort().join() === [...keys].sort().join()

/** Opens and checks what arrived for this pair. Never throws; `unsupported` is said only of a document that is the
 *  contact's and whose envelope is in order. */
export async function checkVersion (pair: Pair, xPriv: CryptoKey, envelope: unknown): Promise<Checked> {
  let doc: unknown
  try { const opened = await unseal(envelope as Envelope, xPriv); if (opened.error !== undefined) return { ok: false, reason: 'unreadable' }; doc = opened.document } catch { return { ok: false, reason: 'unreadable' } }
  if (!only(doc, ['type', 'issuer', 'recipient', 'payload']) || !only(doc.payload, ['body', 'proof']) || !only(doc.payload.proof, ['mac'])) return { ok: false, reason: 'malformed' }
  const body = doc.payload.body as Record<string, unknown>, mac = doc.payload.proof.mac
  if (typeof body !== 'object' || body === null || typeof body.salt !== 'string' || !U.test(body.salt) || typeof mac !== 'string') return { ok: false, reason: 'malformed' }
  if (doc.issuer !== pair.sender || doc.recipient !== pair.recipient) return { ok: false, reason: 'not-from-the-contact' }
  const k = await starKeyOf(pair.shared, pair.sender, pair.recipient, body.salt)
  let canonical: string
  try { canonical = jcs(body) } catch { return { ok: false, reason: 'malformed' } }
  if (u(hmac(k, canonical)) !== mac) return { ok: false, reason: 'not-from-the-contact' }
  if (doc.type !== DOC_TYPE || body.type !== BODY_TYPE) return { ok: false, reason: 'unsupported' }
  const { page, blinded, over } = body
  if (!only(body, ['type', 'page', 'salt', 'blinded', 'over']) || typeof page !== 'string' || page.length !== MAX_BITS || !PAGE.test(page) || read(page).length < START_BITS ||
    !strings(blinded) || blinded.length !== SLOTS || !blinded.every((v) => U.test(v)) || !ascending(blinded) ||
    !strings(over) || over.length !== OVER_PLACES || !over.every((v) => ID.test(v)) || !ascending(over)) return { ok: false, reason: 'malformed' }
  const checked: PageBody = { type: BODY_TYPE, page, salt: body.salt, blinded: [...blinded], over: [...over] }
  return { ok: true, id: await idOf(checked), body: { ...checked, page: read(page) }, k }
}
/** the receiver's reading of one blinded value: is this anchor on the version? */
export const blind = blindAnchor
