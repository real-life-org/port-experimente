// An entry of a group log written as an Activity Streams 2.0 activity: the
// form, the id, the proof, and the check of one entry on its own. What an
// entry means in the log (who was a member at its position) is log.ts.
//
// The entry is a portable object in the sense of FEP-ef61: its id is an
// 'ap' URI whose authority is the author's did:key, and it carries one
// FEP-8b32 integrity proof (eddsa-jcs-2022) by that DID. The one member
// Activity Streams does not have is `prev`, the ids of the entries this one
// builds on; it is declared in an inline context.
import { anchorOfEd, base58, edRawOfAnchor, fromBase58, jcs, platformSubtle, sha, type KeyPair } from 'rltp-lib'

export const AS = 'https://www.w3.org/ns/activitystreams'
export const DI = 'https://w3id.org/security/data-integrity/v2'
/** The term this bench adds. The IRI is a placeholder of the bench, not a published vocabulary. */
export const LOG_CONTEXT = { prev: { '@id': 'https://real-life-org.github.io/port-experimente/ns/group-log#prev', '@type': '@id', '@container': '@set' } } as const
const frozen = <T>(x: T): T => { if (typeof x === 'object' && x !== null) { Object.values(x).forEach(frozen); Object.freeze(x) } return x }
/** The context of every entry. Frozen; a document gets a copy of its own (`seal`). */
export const CONTEXT = frozen([AS, DI, structuredClone(LOG_CONTEXT)] as const)

export type Json = null | boolean | number | string | Json[] | { [k: string]: Json }
export type Obj = { [k: string]: Json }
export interface Proof { type: 'DataIntegrityProof', cryptosuite: 'eddsa-jcs-2022', created: string, verificationMethod: string, proofPurpose: 'assertionMethod', proofValue: string }

/** The activity types the log materializes; any other well-formed entry is `unsupported`. */
export const TYPES = Object.freeze(['Create', 'Accept', 'Leave', 'Update'] as const)
export type EntryType = typeof TYPES[number]
export interface Entry extends Obj { id: string, type: string, actor: string, prev: string[] }

export type Check<T> = { ok: true, value: T } | { ok: false, kind: 'invalid' | 'unsupported', reason: string }
const bad = (reason: string): { ok: false, kind: 'invalid', reason: string } => ({ ok: false, kind: 'invalid', reason })

const te = new TextEncoder()
const isObj = (x: unknown): x is Obj => typeof x === 'object' && x !== null && !Array.isArray(x)
const DID_KEY = /^did:key:z6Mk[1-9A-HJ-NP-Za-km-z]{44}$/
/** The Ed25519 public key of a did:key, or null: the one place that says which DIDs this log takes. */
const keyOfDid = (did: unknown): Uint8Array | null => typeof did === 'string' && DID_KEY.test(did) ? edRawOfAnchor(did) : null
/** The DID in an actor id `ap://<did:key>/actor`, or null. */
export const didOfActor = (actor: unknown): string | null => {
  if (typeof actor !== 'string' || !actor.startsWith('ap://') || !actor.endsWith('/actor')) return null
  const did = actor.slice(5, -6)
  return keyOfDid(did) !== null ? did : null
}
export const actorOf = (k: KeyPair): string => `ap://${anchorOfEd(k.pubRaw)}/actor`
/** `ap://<did>/<kind>/<name>`: the DID, or null when the id is not of that form. */
const authorityOf = (id: unknown, kind: string): { did: string, name: string } | null => {
  if (typeof id !== 'string') return null
  const m = /^ap:\/\/(did:key:z6Mk[1-9A-HJ-NP-Za-km-z]{44})\/([a-z]+)\/([A-Za-z0-9._-]{1,128})$/.exec(id)
  return m && m[2] === kind && keyOfDid(m[1]) !== null ? { did: m[1] as string, name: m[3] as string } : null
}

/** base58btc multihash (sha2-256) of the JCS form: the name of a document by its content. */
async function digestOf (doc: Obj): Promise<string> {
  const d = await sha(te.encode(jcs(doc)))
  const mh = new Uint8Array(34); mh[0] = 0x12; mh[1] = 0x20; mh.set(d, 2)
  return 'z' + base58(mh)
}
const without = (doc: Obj, ...keys: string[]): Obj => Object.fromEntries(Object.entries(doc).filter(([k]) => !keys.includes(k)))

/** eddsa-jcs-2022 (Data Integrity EdDSA Cryptosuites 1.0, 3.3): sha256(JCS(proof options)) then sha256(JCS(document)). */
async function hashData (doc: Obj, options: Obj): Promise<Uint8Array> {
  const cfg = doc['@context'] === undefined ? options : { '@context': doc['@context'], ...options }
  const [a, b] = await Promise.all([sha(te.encode(jcs(cfg))), sha(te.encode(jcs(doc)))])
  const out = new Uint8Array(64); out.set(a, 0); out.set(b, 32)
  return out
}
export async function proofBy (k: KeyPair, doc: Obj, created: string): Promise<Proof> {
  const did = anchorOfEd(k.pubRaw)
  const options = { type: 'DataIntegrityProof', cryptosuite: 'eddsa-jcs-2022', created, verificationMethod: `${did}#${did.slice(8)}`, proofPurpose: 'assertionMethod' } as const
  const sig = new Uint8Array(await platformSubtle().sign('Ed25519', k.priv, await hashData(without(doc, 'proof'), options) as BufferSource))
  return { ...options, proofValue: 'z' + base58(sig) }
}
/** The one proof of a document, valid and made by `did`: null, or the reason it is not. */
async function proofProblem (doc: Obj, did: string): Promise<string | null> {
  const p = doc.proof
  if (!isObj(p)) return 'proof is not one proof object'
  const keys = Object.keys(p).sort().join()
  if (keys !== 'created,cryptosuite,proofPurpose,proofValue,type,verificationMethod') return 'proof has other members'
  if (p.type !== 'DataIntegrityProof' || p.cryptosuite !== 'eddsa-jcs-2022' || p.proofPurpose !== 'assertionMethod') return 'proof is not an eddsa-jcs-2022 assertion proof'
  if (typeof p.created !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(p.created)) return 'proof.created is not a UTC time in whole seconds'
  if (p.verificationMethod !== `${did}#${did.slice(8)}`) return 'the proof is not by the DID the id names'
  const sig = typeof p.proofValue === 'string' && p.proofValue.startsWith('z') ? fromBase58(p.proofValue.slice(1)) : null
  if (!sig || sig.length !== 64) return 'proofValue is not a signature'
  const raw = keyOfDid(did)
  if (raw === null) return 'the DID has no Ed25519 key'
  const pub = await platformSubtle().importKey('raw', raw as BufferSource, 'Ed25519', false, ['verify'])
  const { proofValue: _, ...options } = p
  return await platformSubtle().verify('Ed25519', pub, sig as BufferSource, await hashData(without(doc, 'proof'), options) as BufferSource) ? null : 'the signature does not verify'
}

/** Name and sign a document: `id` is `ap://<author>/<kind>/<digest of the document without id and proof>`. */
async function seal (k: KeyPair, kind: string, body: Obj, created: string): Promise<Obj> {
  const core = { '@context': structuredClone(CONTEXT) as unknown as Json, ...body, actor: actorOf(k) }
  const doc = { ...core, id: `ap://${anchorOfEd(k.pubRaw)}/${kind}/${await digestOf(core)}` }
  return { ...doc, proof: await proofBy(k, doc, created) as unknown as Json }
}
/** Shared by entries and invitations: id form, content name, one proof by the id's DID, actor is that DID. */
async function sealProblem (doc: Obj, kind: string): Promise<string | null> {
  const a = authorityOf(doc.id, kind)
  if (!a) return `id is not ap://<did:key>/${kind}/<name>`
  if (doc.actor !== `ap://${a.did}/actor`) return 'actor is not the DID the id names'
  if (doc['@context'] === undefined || jcs(doc['@context']) !== jcs(CONTEXT)) return 'the context is not the one of this log'
  if (a.name !== await digestOf(without(doc, 'id', 'proof'))) return 'id is not the digest of the document'
  return proofProblem(doc, a.did)
}

const sorted = (ids: string[]): string[] => [...new Set(ids)].sort()
/** Write an entry: an activity by `k` that builds on `prev`. The genesis has no `context` and no `prev`. */
export async function entry (k: KeyPair, o: { type: string, object: Json, context?: string, prev: string[] }, created: string): Promise<Entry> {
  return await seal(k, 'log', { type: o.type, object: o.object, ...(o.context === undefined ? {} : { context: o.context }), prev: sorted(o.prev) }, created) as Entry
}
/** An invitation: signed by the inviter, not an entry of the log; it travels to the invitee, who embeds it in the `Accept`. */
export const invite = (inviter: KeyPair, invitee: string, group: string, created: string): Promise<Obj> =>
  seal(inviter, 'invites', { type: 'Invite', object: invitee, target: group }, created)

const MAX_DEPTH = 16
const depthOk = (x: unknown, d = 1): boolean => d <= MAX_DEPTH && (Array.isArray(x) ? x.every((y) => depthOk(y, d + 1)) : !isObj(x) || Object.values(x).every((y) => depthOk(y, d + 1)))
const ENTRY_KEYS = ['@context', 'id', 'type', 'actor', 'object', 'context', 'prev', 'proof']
const entryId = (id: unknown): id is string => authorityOf(id, 'log') !== null

/**
 * Check one entry on its own: form, name, proof, and for an `Accept` the
 * invitation it embeds. Nothing in the input makes this throw. A well-formed,
 * correctly signed entry of a type the log does not materialize is
 * `unsupported`, reported only when the rest holds.
 */
export async function check (raw: unknown): Promise<Check<Entry>> {
  let doc: Obj
  try { doc = JSON.parse(JSON.stringify(raw)) } catch { return bad('not JSON') }
  if (!isObj(doc)) return bad('not an object')
  if (!depthOk(doc)) return bad('nested too deeply')
  if (Object.keys(doc).some((k) => !ENTRY_KEYS.includes(k))) return bad('an entry has other members')
  if (typeof doc.type !== 'string' || !/^[A-Za-z][A-Za-z0-9]{0,63}$/.test(doc.type)) return bad('type is not a name')
  if (!Array.isArray(doc.prev) || !doc.prev.every(entryId)) return bad('prev is not a list of entry ids')
  if (jcs(doc.prev) !== jcs(sorted(doc.prev as string[]))) return bad('prev is not sorted and distinct')
  const genesis = doc.context === undefined
  if (genesis ? doc.prev.length !== 0 : !entryId(doc.context) || doc.prev.length === 0) return bad('only the first entry has no context and no prev')
  const p = await sealProblem(doc, 'log')
  if (p) return bad(p)
  const e = doc as Entry
  if (!TYPES.includes(e.type as EntryType)) return { ok: false, kind: 'unsupported', reason: `type ${e.type}` }
  const shape = await objectProblem(e, genesis)
  return shape ? bad(shape) : { ok: true, value: e }
}

/** The item fields this bench carries; an item's id is `ap://<creator>/items/<name>`. */
export const ITEM_TYPES: readonly string[] = Object.freeze(['Note', 'Event', 'Place'])
const ITEM_FIELDS = ['name', 'content', 'summary', 'startTime', 'endTime']
const fieldsOk = (o: Obj, allowed: string[]): boolean => Object.entries(o).every(([k, v]) => allowed.includes(k) || (ITEM_FIELDS.includes(k) && typeof v === 'string' && v.length <= 4096))

async function objectProblem (e: Entry, genesis: boolean): Promise<string | null> {
  const o = e.object
  if (genesis) return e.type === 'Create' && isObj(o) && o.type === 'Group' && typeof o.name === 'string' && Object.keys(o).length === 2 ? null : 'the first entry creates a Group with a name'
  if (e.type === 'Leave') return o === e.context ? null : 'a Leave names the group'
  if (e.type === 'Accept') {
    if (!isObj(o) || o.type !== 'Invite' || Object.keys(o).sort().join() !== '@context,actor,id,object,proof,target,type') return 'an Accept embeds an Invite'
    if (o.object !== e.actor) return 'the Invite is for someone else'
    if (o.target !== e.context) return 'the Invite is for another group'
    const p = await sealProblem(o, 'invites')
    return p ? `the Invite: ${p}` : null
  }
  if (!isObj(o)) return 'the object is not an object'
  const mine = authorityOf(o.id, 'items')
  if (!mine) return 'the object id is not ap://<did:key>/items/<name>'
  if (e.type === 'Create') return ITEM_TYPES.includes(o.type as string) && mine.did === didOfActor(e.actor) && fieldsOk(o, ['id', 'type']) ? null : 'a Create carries a new item of the author with known fields'
  return fieldsOk(o, ['id']) && Object.keys(o).length > 1 ? null : 'an Update names an item and the fields it changes'
}
