// A star as a full list and a supplement that adds and strikes (src/lab/star-delta/COMPARE.md): the two documents.
// A base is the whole list of one pair, filled up to a step. A supplement names one base and says all that differs
// from it: what is added and what is struck. It is never a step from the supplement before: whoever holds the base
// and the newest supplement holds the list. Sealing, the key of a direction and the blinding are the library's, as
// in star-pages; pair, own key and the proof are those of star-pages/form.ts.
import { digestBytes, jcs, seal, unseal, type Envelope } from 'rltp-recognition'
import { blindAnchor, starKeyOf } from '../../../node_modules/rltp-recognition/dist/star.js'
import { ascending, documentOf, hmac, only, strings, u, utf8, type Own, type Pair } from '../star-pages/form'

export const STEP = 256          // a base is filled up to a multiple of this
export const ADDS = 32           // places for what a supplement adds, always all filled
export const STRIKES = 32        // places for what a supplement strikes, always all filled
export const OVER_PLACES = 4     // places for the versions a version replaces, always all filled
export const BASE_TYPE = 'star-base@1'
export const SUPPLEMENT_TYPE = 'star-supplement@1'
export const DOC_TYPE = 'https://real-life.org/trust-tasks/spec/star-delta/0.1'

export interface BaseBody { type: typeof BASE_TYPE, salt: string, blinded: string[], over: string[] }
export interface SupplementBody { type: typeof SUPPLEMENT_TYPE, salt: string, base: string, added: string[], struck: string[], over: string[] }
export type Body = BaseBody | SupplementBody
export interface Version { id: string, body: Body, document: Record<string, unknown> }
/** falsified forms: `strikesOutside` the strikes that strike nothing are values the base does not hold */
export interface FormWrong { strikesOutside?: boolean }

const ID = /^sha256:[A-Za-z0-9_-]{20,90}$/, U = /^u[A-Za-z0-9_-]{43}$/
const idOf = async (body: Body): Promise<string> => 'sha256:' + await digestBytes(utf8(jcs(body)))
const baseSalt = (own: Own, anchors: readonly string[], over: readonly string[]): string => u(hmac(own, 'salt/base/' + jcs([[...anchors].sort(), [...over].sort()])))
const overOf = async (own: Own, salt: string, over: readonly string[]): Promise<string[]> => {
  const named = [...over]
  for (let i = 0; named.length < OVER_PLACES; i++) named.push('sha256:' + await digestBytes(hmac(own, 'over/' + salt + '/' + i)))
  return named.sort()
}
/** how long the base of a list is: room for the list and for as many fillers as a supplement may have to strike */
export const baseLength = (n: number): number => Math.ceil((n + STRIKES) / STEP) * STEP
/** Named limit: a base is one document, and a document of the library carries 65,536 bytes. A list beyond this
 *  many contacts has no base here (the library's star travels in chunks; chunks are not built in this bench). */
export const MAX_BASE = 5 * STEP
export const MAX_LIST = MAX_BASE - STRIKES
const fillerOf = (own: Own, salt: string, i: number): Promise<string> => blindAnchor(hmac(own, 'fill/' + salt), 'fill/' + i)

/** The whole list for one pair. Salt, fillers and with them the id follow from the anchors and what it replaces
 *  alone, under keys only the sender's devices hold: the same state gives the same document. */
export async function buildBase (pair: Pair, own: Own, anchors: readonly string[], over: readonly string[]): Promise<Version> {
  if (over.length > OVER_PLACES || new Set(anchors).size !== anchors.length || new Set(over).size !== over.length) throw new Error('star-delta: more than a base holds, or one twice')
  if (anchors.length > MAX_LIST) throw new Error('star-delta: more contacts than a base holds')
  const salt = baseSalt(own, anchors, over), k = await starKeyOf(pair.shared, pair.sender, pair.recipient, salt)
  const blinded = await Promise.all(anchors.map((a) => blindAnchor(k, a)))
  for (let i = 0, n = baseLength(anchors.length); blinded.length < n; i++) blinded.push(await fillerOf(own, salt, i))
  const body: BaseBody = { type: BASE_TYPE, salt, blinded: blinded.sort(), over: await overOf(own, salt, over) }
  return { id: await idOf(body), body, document: await documentOf(pair, body, DOC_TYPE) }
}
/** What differs from a base, all of it: `anchors` is the list now, `base` the anchors and what the base replaced (its
 *  salt and its fillers follow from them). Null where the difference does not fit: a new base is due. A strike that
 *  strikes nothing names a filler of the base, the same fillers as long as they are needed: the receiver cannot
 *  tell them from an entry. */
export async function buildSupplement (pair: Pair, own: Own, base: { id: string, anchors: readonly string[], over: readonly string[] }, anchors: readonly string[], over: readonly string[], wrong: FormWrong = {}): Promise<Version | null> {
  const adds = anchors.filter((a) => !base.anchors.includes(a)).sort(), strikes = base.anchors.filter((a) => !anchors.includes(a)).sort()
  if (adds.length > ADDS || strikes.length > STRIKES) return null
  if (over.length > OVER_PLACES || new Set(over).size !== over.length) throw new Error('star-delta: more than a supplement holds, or one twice')
  const bSalt = baseSalt(own, base.anchors, base.over), kBase = await starKeyOf(pair.shared, pair.sender, pair.recipient, bSalt)
  const salt = u(hmac(own, 'salt/supplement/' + jcs([base.id, adds, strikes, [...over].sort()])))
  const k = await starKeyOf(pair.shared, pair.sender, pair.recipient, salt)
  const added = await Promise.all(adds.map((a) => blindAnchor(k, a)))
  for (let i = 0; added.length < ADDS; i++) added.push(await blindAnchor(hmac(own, 'fill/' + salt), 'fill/' + i))
  const struck = await Promise.all(strikes.map((a) => blindAnchor(kBase, a)))
  for (let i = 0; struck.length < STRIKES; i++) struck.push(wrong.strikesOutside ? await blindAnchor(hmac(own, 'strike/' + salt), 'fill/' + i) : await fillerOf(own, bSalt, i))
  const body: SupplementBody = { type: SUPPLEMENT_TYPE, salt, base: base.id, added: added.sort(), struck: struck.sort(), over: await overOf(own, salt, over) }
  return { id: await idOf(body), body, document: await documentOf(pair, body, DOC_TYPE) }
}
export const sealVersion = (pair: Pair, v: Version): Promise<Envelope> => seal(v.document as never, pair.recipientKeyAgreement)

export type Checked = { ok: true, id: string, body: Body, k: Uint8Array } | { ok: false, reason: 'unreadable' | 'malformed' | 'not-from-the-contact' | 'unsupported' }
const values = (x: unknown, n: (len: number) => boolean, form: RegExp): x is string[] => strings(x) && n(x.length) && x.every((v) => form.test(v)) && ascending(x)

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
  if (doc.type !== DOC_TYPE || (body.type !== BASE_TYPE && body.type !== SUPPLEMENT_TYPE)) return { ok: false, reason: 'unsupported' }
  const over = body.over
  if (!values(over, (n) => n === OVER_PLACES, ID)) return { ok: false, reason: 'malformed' }
  if (body.type === BASE_TYPE) {
    if (!only(body, ['type', 'salt', 'blinded', 'over']) || !values(body.blinded, (n) => n > 0 && n % STEP === 0, U)) return { ok: false, reason: 'malformed' }
    const checked: BaseBody = { type: BASE_TYPE, salt: body.salt, blinded: [...body.blinded], over: [...over] }
    return { ok: true, id: await idOf(checked), body: checked, k }
  }
  if (!only(body, ['type', 'salt', 'base', 'added', 'struck', 'over']) || typeof body.base !== 'string' || !ID.test(body.base) ||
    !values(body.added, (n) => n === ADDS, U) || !values(body.struck, (n) => n === STRIKES, U)) return { ok: false, reason: 'malformed' }
  const checked: SupplementBody = { type: SUPPLEMENT_TYPE, salt: body.salt, base: body.base, added: [...body.added], struck: [...body.struck], over: [...over] }
  return { ok: true, id: await idOf(checked), body: checked, k }
}
export const blind = blindAnchor
