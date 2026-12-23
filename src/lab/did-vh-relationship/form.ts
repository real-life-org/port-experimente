// A did:vh for every relationship: what can be fixed now, and what it costs
// (did-vh-relationship/FORM.md). Run against the did-log of the published
// library (`rltp-context` = @real-life/trust-protocol 0.51.0), unchanged.
//
// Every observation ends in one of three outcomes: `yes`, `no`, or
// `undetermined` (this bench cannot tell, and says why). An observation never
// throws: what goes wrong inside is `undetermined`, with the error.
import { createHash, createPrivateKey, createPublicKey, sign } from 'node:crypto'
import { create, deactivate, keyHash, multikey, rotate, toJsonl, verify, scidVh, vh, webvh, type Entry, type Signer } from 'rltp-context/did-log'
// `append` writes any entry and checks nothing ("for the tests of rules", not in the entry point). The bench uses
// it for continuations the exported writers do not write, and says so at each place.
import { append } from '../../../node_modules/rltp-context/dist/did-log/log.js'

/* eslint-disable @typescript-eslint/no-explicit-any */

export type Outcome = 'yes' | 'no' | 'undetermined'
export interface Observed { outcome: Outcome, why: string, numbers?: Record<string, number | string> }
const yes = (why: string, numbers?: Observed['numbers']): Observed => ({ outcome: 'yes', why, numbers })
const no = (why: string, numbers?: Observed['numbers']): Observed => ({ outcome: 'no', why, numbers })
const open = (why: string): Observed => ({ outcome: 'undetermined', why })
/** Runs an observation so that it always ends in an outcome. */
export async function observe (f: () => Promise<Observed>): Promise<Observed> {
  try { return await f() } catch (e) { return open('the run itself failed: ' + (e instanceof Error ? e.message : String(e)).slice(0, 200)) }
}

/** An Ed25519 key from a name (the bench's stand-in for a key derived from the person's seed and a label). */
export function key (name: string): Signer { return keyOfSeed(createHash('sha256').update(name).digest()) }
/** An Ed25519 key from 32 bytes. */
export function keyOfSeed (seed: Uint8Array): Signer {
  const priv = createPrivateKey({ key: Buffer.concat([Buffer.from('302e020100300506032b657004220420', 'hex'), Buffer.from(seed)]), format: 'der', type: 'pkcs8' })
  const publicKey = new Uint8Array(createPublicKey(priv).export({ format: 'der', type: 'spki' }).subarray(12))
  return { publicKey, sign: async (bytes: Uint8Array) => new Uint8Array(sign(null, bytes, priv)) }
}
export const anchorOf = (k: Signer): string => 'did:key:' + multikey(k.publicKey)

export const NOW = new Date('2026-12-23T12:00:00Z')
const T = (min: number): string => new Date(Date.parse('2026-12-23T10:00:00Z') + min * 60_000).toISOString().replace('.000Z', 'Z')
const check = (log: unknown, did?: string, profile = vh): Promise<any> => verify(log, { profile, now: NOW, did })

/** The form the bench proposes for a relationship's identifier: the first entry of a did:vh with ONE update key,
 *  no commitment to a next key, that key also the document's one key. `wrong.commit`: with a commitment. */
export function open1 (k: Signer, time = T(0), wrong: { commit?: Signer } = {}): Promise<Entry[]> {
  return create({ profile: vh, updateKey: k, next: wrong.commit ? [wrong.commit.publicKey] : [], authKey: k.publicKey, time })
}

/** One attempt to write a log and have the reader take it. Three ends, never mixed: `accepted` (the reader takes
 *  it; the caller still has to look at what it says), `refused` (a rule of the reader refuses it, with the rule's
 *  words), `failed` (anything else: the bench cannot tell). An exported writer checks what it wrote with the same
 *  reader and throws the reader's refusal; only that message counts as `refused`, every other throw is `failed`. */
type Attempt = { kind: 'accepted', res: any } | { kind: 'refused', reason: string } | { kind: 'failed', why: string }
const WRITER_REFUSAL = /the written log does not verify: invalid at entry \d+: (.+)$/
/** The reader reports an exception while it processes an entry (a crypto call that rejects, say) as `invalid`
 *  with this reason. That is no rule refusing: it is `failed`, on both paths (reading, and a writer's own check). */
const NOT_A_RULE = /^entry cannot be processed$/
type Reader = (log: unknown, did?: string, profile?: any) => Promise<any>
export async function attempt (write: () => Promise<Entry[]>, did?: string, profile = vh, read: Reader = check): Promise<Attempt> {
  const ruled = (reason: string): Attempt => NOT_A_RULE.test(reason) ? { kind: 'failed', why: 'the reader could not process the entry (no rule refused it): ' + reason } : { kind: 'refused', reason }
  let log: Entry[]
  try { log = await write() } catch (e) {
    const m = WRITER_REFUSAL.exec(e instanceof Error ? e.message : '')
    return m ? ruled(m[1]!) : { kind: 'failed', why: 'could not be written: ' + (e instanceof Error ? e.message : String(e)).slice(0, 120) }
  }
  let res: any
  try { res = await read(log, did, profile) } catch (e) { return { kind: 'failed', why: 'the reader threw: ' + (e instanceof Error ? e.message : String(e)).slice(0, 120) } }
  if (res?.ok === true) return { kind: 'accepted', res }
  return res?.ok === false && res.kind === 'invalid' && typeof res.reason === 'string' ? ruled(res.reason) : { kind: 'failed', why: 'the reader gave no verdict on a rule: ' + JSON.stringify(res).slice(0, 120) }
}
const same = (x: unknown, y: unknown): boolean => JSON.stringify(x) === JSON.stringify(y)
const didOfLog = (log: Entry[]): string => (log[0] as any).state.id
const docOf = (log: Entry[]): any => (log.at(-1) as any).state

// ── 1. Can the form be fixed without deciding who may write a change? ──

/** After the proposed first entry, is every way still open in which a later decision could let a change be
 *  written? Tried: the same key changes the document's key; the update key is handed to another key; several
 *  update keys; a commitment to a next key is turned on; the identifier is deactivated. */
export async function laterWaysStayOpen (wrong: { commit?: boolean, noSecondEntry?: boolean } = {}): Promise<Observed> {
  const a = key('a'), b = key('b'), c = key('c')
  const [A, B] = [multikey(a.publicKey), multikey(b.publicKey)]
  const g = await open1(a, T(0), wrong.commit ? { commit: c } : {})
  const first = await check(g)
  if (!first.ok) return open('the first entry does not verify: ' + first.reason)
  const hashB = await keyHash(B)
  // each way: how the second entry is written, and what the reader must then say of the second version
  const ways: Array<{ name: string, write: () => Promise<Entry[]>, effect: (h: any) => boolean }> = [
    { name: 'same key, new document key (exported writer)',
      write: () => rotate(g, { profile: vh, signer: a, next: [], authKey: b.publicKey, time: T(5) }),
      effect: (h) => h.doc.verificationMethod.length === 1 && h.doc.verificationMethod[0].publicKeyMultibase === B && same(h.updateKeys, [A]) },
    { name: 'hand the update key to another key (rule-test writer)',
      write: () => wrong.noSecondEntry ? Promise.resolve(g) : append(g, { parameters: { updateKeys: [B], nextKeyHashes: [] }, state: docOf(g), signer: a, time: T(5) }),
      effect: (h) => same(h.updateKeys, [B]) },
    { name: 'several update keys (rule-test writer)',
      write: () => append(g, { parameters: { updateKeys: [A, B], nextKeyHashes: [] }, state: docOf(g), signer: a, time: T(5) }),
      effect: (h) => same(h.updateKeys, [A, B]) },
    { name: 'turn a commitment on (rule-test writer)',
      write: () => append(g, { parameters: { updateKeys: [A], nextKeyHashes: [hashB] }, state: docOf(g), signer: a, time: T(5) }),
      effect: (h) => same(h.nextKeyHashes, [hashB]) && same(h.updateKeys, [A]) },
    { name: 'deactivate (exported writer)',
      write: () => deactivate(g, { profile: vh, signer: a, time: T(5) }),
      effect: (h) => h.deactivated === true },
  ]
  const closed: string[] = [], unclear: string[] = []
  for (const w of ways) {
    const t = await attempt(w.write, first.did)
    if (t.kind === 'failed') unclear.push(`${w.name}: ${t.why}`)
    else if (t.kind === 'refused') closed.push(`${w.name}: ${t.reason.slice(0, 90)}`)
    else if (t.res.did !== first.did || t.res.versions.length !== 2 || t.res.head.versionNumber !== 2) unclear.push(`${w.name}: the reader took a log that has no second version of this identifier`)
    else if (!w.effect(t.res.head)) unclear.push(`${w.name}: the second version does not say what this way writes`)
  }
  if (unclear.length > 0) return open('not shown either way: ' + unclear.join(' | '))
  return closed.length === 0 ? yes(`all ${ways.length} ways tried verify as the same identifier, and its second version says what each wrote (no other way was tried)`) : no('closed after this first entry: ' + closed.join(' | '))
}

/** Does a first entry WITH a commitment already decide who writes the next one? (Then that form could not be
 *  fixed without the decision.) */
export async function commitmentDecides (wrong: { othersFail?: boolean } = {}): Promise<Observed> {
  const a = key('a'), b = key('b'), c = key('c')
  const B = multikey(b.publicKey)
  const g = await open1(a, T(0), { commit: b })
  const did = didOfLog(g)
  // two tries per key: it names itself the update key; it names the committed key and signs itself
  const tries = (signer: Signer, fail = false): Array<() => Promise<Entry[]>> => [multikey(signer.publicKey), B].map((named) => async () => {
    if (fail) throw new Error('made to fail before writing')
    return append(g, { parameters: { updateKeys: [named], nextKeyHashes: [] }, state: docOf(g), signer, time: T(5) })
  })
  const committed = await attempt(tries(b)[0]!, did)
  if (committed.kind !== 'accepted' || committed.res.head.versionNumber !== 2 || !same(committed.res.head.updateKeys, [B])) return open('the committed key could not write the second entry')
  const reasons: string[] = []
  for (const [name, signer] of [['the key of the first entry', a], ['a third key', c]] as Array<[string, Signer]>) {
    for (const t of tries(signer, wrong.othersFail)) {
      const r = await attempt(t, did)
      if (r.kind === 'accepted') return no(`${name} wrote the second entry though it was not committed to`)
      if (r.kind === 'failed') return open(`${name}: no rule refused the try, it did not run: ${r.why}`)
      reasons.push(r.reason)
    }
  }
  return yes('only the key the first entry committed to writes the second; the reader refuses the key of the first entry and a third key: ' + [...new Set(reasons)].join(' / '))
}

/** Two devices hold the same update key (the same seed). Each writes a second entry. Do both logs verify as the
 *  same identifier? (Then two valid continuations exist, and nothing in the log picks one.) */
export async function twoContinuations (wrong: { sameEntry?: boolean } = {}): Promise<Observed> {
  const a = key('a')
  const g = await open1(a)
  const one = await rotate(g, { profile: vh, signer: a, next: [], authKey: key('device 1').publicKey, time: T(5) })
  const two = await rotate(g, { profile: vh, signer: a, next: [], authKey: key(wrong.sameEntry ? 'device 1' : 'device 2').publicKey, time: T(5) })
  const [c1, c2] = [await check(one), await check(two)]
  if (!c1.ok || !c2.ok) return open('one of the two does not verify')
  if (c1.head.versionNumber !== 2 || c2.head.versionNumber !== 2) return open('one of the two has no second entry')
  if (c1.did !== c2.did) return open('the two are not the same identifier')
  return c1.head.versionId !== c2.head.versionId
    ? yes(`both verify as ${c1.did.slice(0, 20)}… with different second entries; \`verify\` takes each`)
    : no('the two second entries are the same entry')
}

// ── 2. What the identifier is bound to ──

/** The same keys, opened in another second: another identifier? */
export async function otherSecondOtherDid (wrong: { sameSecond?: boolean } = {}): Promise<Observed> {
  const [g1, g2] = [await open1(key('a'), T(0)), await open1(key('a'), wrong.sameSecond ? T(0) : '2026-12-23T10:00:01Z')]
  if (!(await check(g1)).ok || !(await check(g2)).ok) return open('one of the two does not verify')
  return didOfLog(g1) !== didOfLog(g2) ? yes(`${didOfLog(g1).slice(8, 20)}… and ${didOfLog(g2).slice(8, 20)}…`) : no('the same identifier')
}
/** The same key and the same second, written twice (as a second device with the same seed would): the same
 *  entry, byte for byte? (Then a device need not be handed the entry, only the second.) */
export async function sameSecondSameEntry (wrong: { otherKey?: boolean } = {}): Promise<Observed> {
  const [g1, g2] = [await open1(key('a')), await open1(key(wrong.otherKey ? 'b' : 'a'))]
  if (!(await check(g1)).ok || !(await check(g2)).ok) return open('one of the two does not verify')
  return toJsonl(g1) === toJsonl(g2) ? yes(`${toJsonl(g1).length} bytes, equal`) : no('the entries differ')
}
/** Is one log, with the same keys and time, the same identifier under did:vh, did:scid:vh and did:webvh? */
export async function oneLogThreeMethods (): Promise<Observed> {
  const a = key('a')
  const mk = (profile: any): Promise<Entry[]> => create({ profile, updateKey: a, next: [], authKey: a.publicKey, time: T(0) })
  const logs = { 'did:vh': await mk(vh), 'did:scid:vh': await mk(scidVh), 'did:webvh': await mk(webvh('example.org')) }
  const scids = Object.values(logs).map((l) => (l[0] as any).parameters.scid)
  const profiles: Record<string, any> = { 'did:vh': vh, 'did:scid:vh': scidVh, 'did:webvh': webvh('example.org') }
  let cross = false, own = true
  for (const [w, log] of Object.entries(logs)) for (const [r, profile] of Object.entries(profiles)) {
    const t = await attempt(async () => log, undefined, profile)
    if (t.kind === 'failed') return open(`${w} read as ${r}: ${t.why}`)
    if (w === r) own &&= t.kind === 'accepted'; else cross ||= t.kind === 'accepted'
  }
  if (!own) return open('a log does not verify under its own method')
  if (new Set(scids).size === 1 && cross) return yes('one SCID, and a log written as one verifies as another')
  if (new Set(scids).size === 3 && !cross) return no('three different SCIDs; a log written under one method verifies under neither of the other two (six directions)')
  return open(`SCIDs: ${new Set(scids).size} different; cross-verification: ${cross}`)
}

// ── 3. Moving an existing relationship ──

/** An existing relationship has a did:key anchor. If the new identifier's first entry is written with THAT key,
 *  does the entry itself show, to anyone who holds the old anchor, that the anchor's key opened it? */
export async function oldAnchorOpensNew (wrong: { otherKey?: boolean, otherDocumentKey?: boolean } = {}): Promise<Observed> {
  const old = key('the pair anchor of an existing tuple')
  const g = wrong.otherDocumentKey
    ? await create({ profile: vh, updateKey: old, next: [], authKey: key('someone else').publicKey, time: T(0) })
    : await open1(wrong.otherKey ? key('someone else') : old)
  const c = await check(g)
  if (!c.ok) return open('does not verify')
  if (docOf(g).verificationMethod.length !== 1 || docOf(g).verificationMethod[0].publicKeyMultibase !== multikey(old.publicKey)) return no('the document does not name the old anchor\'s key as its one key')
  const vm = (g[0] as any).proof[0].verificationMethod as string
  const anchor = anchorOf(old)
  return vm === `${anchor}#${anchor.slice('did:key:'.length)}` && c.head.updateKeys.length === 1 && c.head.updateKeys[0] === anchor.slice('did:key:'.length)
    ? yes('the first entry is signed under the old anchor, and that key is its one update key and the document\'s one key')
    : no('the first entry is not signed under the old anchor')
}

// ── 4. What the document can carry ──

/** Can the document carry the relationship's receiving key (key agreement) beside the signing key? Three things
 *  are told apart: whether the format takes such a document, whether the reader judges the key in it, and whether
 *  the exported writers write and continue it. */
export async function documentCarriesReceivingKey (wrong: { interrupted?: boolean } = {}, read: typeof attempt = attempt): Promise<Observed> {
  const a = key('a')
  const g = await open1(a)
  const did = didOfLog(g)
  const withKa = (mb: string): any => ({ ...docOf(g), verificationMethod: [...docOf(g).verificationMethod, { id: `${did}#key-agreement-1`, type: 'Multikey', controller: did, publicKeyMultibase: mb }], keyAgreement: [`${did}#key-agreement-1`] })
  const second = (mb: string): Promise<Entry[]> => append(g, { parameters: {}, state: withKa(mb), signer: a, time: T(5) })
  const good = await read(() => second('z6LSbysY2xFMRpGMhb7tFTLMpeuPRaqaWM1yECx2AtzE3KCc'), did)
  if (good.kind === 'failed') return open('whether the format takes a second verification method was not shown: ' + good.why)
  if (good.kind === 'refused') return no('the format refuses a second verification method: ' + good.reason)
  if (good.res.head.versionNumber !== 2 || good.res.head.doc.verificationMethod.length !== 2) return open('the reader took a log without the second verification method')
  const bad = await read(() => second('bad'), did)
  if (bad.kind === 'failed') return open('whether the reader judges the key was not shown: ' + bad.why)
  const judged = bad.kind === 'refused'
  // the exported writer: its own stated refusal counts, any other throw does not
  let change: string
  try {
    if (wrong.interrupted) throw new Error('interrupted')
    const next = await rotate(good.res.log, { profile: vh, signer: a, next: [], authKey: key('b').publicKey, time: T(9) })
    const r = await read(async () => next, did)
    if (r.kind !== 'accepted' || r.res.head.versionNumber !== 3) return open('`rotate` wrote a continuation the reader does not take as version 3')
    change = 'continues it with a new document key'
  } catch (e) {
    const m = /^rotate: (cannot change the authentication key: .+)$/.exec(e instanceof Error ? e.message : '')
    if (!m) return open('whether `rotate` continues such a log was not shown: ' + (e instanceof Error ? e.message : String(e)).slice(0, 120))
    change = 'refuses to change the document key of it: ' + m[1]!.slice(0, 120)
  }
  if (judged && change.startsWith('continues')) return yes('format, reader and exported writer')
  return open(`the format takes it in a second entry (written with the rule-test writer); the reader ${judged ? 'judges' : 'does not judge'} the key (it takes the text "bad" as one: ${!judged}); the exported writers cannot write it, and \`rotate\` ${change}`)
}

// ── 5. Sizes and times ──

/** What one identifier costs: bytes of the first entry and of a later one, and the time to write and to verify. */
export async function costs (relationships = 300, wrong: { oneBad?: boolean } = {}): Promise<Observed> {
  const a = key('a')
  const g = await open1(a)
  let log = g
  for (let i = 1; i <= 9; i++) log = await rotate(log, { profile: vh, signer: a, next: [], authKey: key('k' + i).publicKey, time: T(5 * i) })
  const first = toJsonl(g).length, each = Math.round((toJsonl(log).length - first) / 9)
  const t0 = performance.now()
  const all: Entry[][] = []
  for (let i = 0; i < relationships; i++) all.push(await open1(key('rel' + i)))
  if (wrong.oneBad) all[7] = [{ ...(all[7]![0] as any), versionTime: '2026-12-23T10:00:01Z' }]
  const t1 = performance.now()
  let bad = 0
  for (const one of all) if (!(await check(one)).ok) bad++
  const t2 = performance.now()
  if (bad > 0 || new Set(all.map(didOfLog)).size !== relationships) return open(`${bad} of ${relationships} first entries do not verify, or two are the same`)
  const t2b = performance.now()
  const long = await check(log)
  const t3 = performance.now()
  if (!long.ok || long.versions.length !== 10) return open('the log of 10 entries does not verify as 10 versions')
  return yes('measured', {
    'bytes, first entry': first,
    'bytes, each later entry': each,
    [`bytes, ${relationships} relationships, both sides, first entries only`]: relationships * 2 * first,
    [`ms to write ${relationships} first entries`]: Math.round(t1 - t0),
    [`ms to verify ${relationships} first entries`]: Math.round(t2 - t1),
    'ms to verify one log of 10 entries': Math.round((t3 - t2b) * 10) / 10,
    'characters of the identifier': didOfLog(g).length,
    'characters of a did:key anchor': anchorOf(a).length,
  })
}
/** Does the reader take the identifier with no entry at all (an empty log), where it takes it with the first
 *  entry? Only that comparison is run: no signature is checked by the identifier alone here. (That the identifier
 *  names a hash of the first entry and no key is how the method builds it, not something this run shows.) */
export async function identifierAloneGivesKey (): Promise<Observed> {
  const g = await open1(key('a'))
  const did = didOfLog(g)
  const alone = await attempt(async () => [], did)
  const withEntry = await attempt(async () => g, did)
  if (withEntry.kind !== 'accepted') return open('not even the first entry verifies as this identifier')
  if (alone.kind === 'accepted') return yes('the reader takes the identifier without an entry')
  if (alone.kind === 'failed') return open(alone.why)
  return no(`the reader takes the identifier with its first entry and refuses it with an empty log: ${alone.reason}`)
}

/** Must a card carry the whole first entry (about 1.1 kB) for the reader to have it? Tried: the card carries only
 *  what the reader cannot work out, the key, the second and the signature, and the reader writes the first entry
 *  again from them (the form is fixed, so everything else follows). */
export async function cardCanStayShort (wrong: { otherSecond?: boolean, interrupted?: boolean } = {}, a: Signer = key('a'), second = T(0), read: Reader = check): Promise<Observed> {
  const g = await open1(a, second)
  const onCard = { key: multikey(a.publicKey), second, signature: (g[0] as any).proof[0].proofValue as string }
  // the reader: no private key; its "signer" answers the signature from the card
  const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'
  // base58btc: every leading '1' is a leading zero byte (a signature may begin with one)
  const unbase58 = (t: string): Uint8Array => { let n = 0n; for (const ch of t) n = n * 58n + BigInt(B58.indexOf(ch)); const out: number[] = []; while (n > 0n) { out.unshift(Number(n % 256n)); n /= 256n } for (const ch of t) { if (ch !== '1') break; out.unshift(0) } return Uint8Array.from(out) }
  const { rawOfMultikey } = await import('rltp-context/did-log')
  const reader: Signer = { publicKey: rawOfMultikey(onCard.key) as Uint8Array, sign: async () => { if (wrong.interrupted) throw new Error('interrupted'); return unbase58(onCard.signature.slice(1)) } }
  // writing the entry again: the writer checks it with the reader's rules; only that refusal is a no
  let again: Entry[] = []
  const rebuilt = await attempt(async () => { again = await open1(reader, wrong.otherSecond ? '2026-12-23T10:01:00Z' : onCard.second); return [] as Entry[] })
  if (rebuilt.kind === 'refused' && again.length === 0) return no('the entry the reader writes from the card does not verify: ' + rebuilt.reason.slice(0, 100))
  if (again.length === 0) return open('the reader could not write the entry again, and no rule said why: ' + (rebuilt.kind === 'failed' ? rebuilt.why : 'no entry'))
  const extra = onCard.second.length + onCard.signature.length
  if (toJsonl(again) !== toJsonl(g)) return no('the entry the reader writes is another one')
  // the writer checked the entry at the entry's own time; the reader checks it by its own clock, as the identifier the card stands for
  const taken = await attempt(async () => again, didOfLog(g), vh, read)
  if (taken.kind === 'failed') return open(taken.why)
  if (taken.kind === 'refused') return no('the reader writes the same entry and then refuses it: ' + taken.reason)
  return taken.res.head.versionNumber === 1 && taken.res.head.updateKeys[0] === onCard.key
    ? yes('the reader writes the same first entry, byte for byte, and it verifies', { 'bytes of the signature': unbase58(onCard.signature.slice(1)).length, 'characters on the card beside the key': extra, 'characters of the whole first entry': toJsonl(g).length })
    : open('the reader took something else than the first entry of this key')
}

// ── 6. The founding second need not be "now" ───────────────────────────

/** A first entry dated at the moment the relationship arose, long ago: does a reader take it today? (Then the
 *  second need not be the moment of the move.) `aheadSec`: dated that many seconds ahead of the reader's clock
 *  instead. The reader's default tolerance is 300 seconds: up to that it takes a time ahead. */
export async function pastSecondVerifies (wrong: { aheadSec?: number } = {}): Promise<Observed> {
  const a = key('a')
  const time = wrong.aheadSec === undefined ? '2025-03-01T09:30:00Z' : new Date(NOW.getTime() + wrong.aheadSec * 1000).toISOString().replace('.000Z', 'Z')
  const t = await attempt(() => open1(a, time))
  if (t.kind === 'failed') return open(t.why)
  return t.kind === 'accepted' ? yes(`a first entry dated ${time} verifies on ${NOW.toISOString()}`) : no(`dated ${time}: ${t.reason.slice(0, 120)}`)
}
/** The same instant written as another text ("+00:00" for "Z"): another identifier? (Then the second is a text
 *  that must be kept exactly, not an instant.) `wrong.sameText`: the same text. */
export async function sameInstantOtherTextOtherDid (wrong: { sameText?: boolean } = {}): Promise<Observed> {
  const a = key('a')
  const g1 = await open1(a, '2026-12-23T10:00:00Z')
  let g2: Entry[]
  try { g2 = await open1(a, wrong.sameText ? '2026-12-23T10:00:00Z' : '2026-12-23T10:00:00+00:00') } catch (e) { return open('the writer does not take the other text: ' + (e as Error).message.slice(0, 100)) }
  if (!(await check(g2)).ok) return open('the entry with the other text does not verify')
  return didOfLog(g1) !== didOfLog(g2) ? yes('two valid identifiers for one key and one instant') : no('the same identifier')
}

// ── 7. What the form does decide ───────────────────────────────────────

/** Could a later rule say: "the first change is written by a rescue key alone, without the key of the first
 *  entry"? Tried after the proposed first entry: a key the log does not name writes the second entry and makes
 *  itself the update key. `wrong.committed`: the first entry committed to that key (then it can). */
export async function firstChangeWithoutFirstKey (wrong: { committed?: boolean } = {}): Promise<Observed> {
  const a = key('a'), rescue = key('rescue')
  const g = await open1(a, T(0), wrong.committed ? { commit: rescue } : {})
  const did = didOfLog(g)
  const R = multikey(rescue.publicKey)
  const t = await attempt(() => append(g, { parameters: { updateKeys: [R], nextKeyHashes: [] }, state: docOf(g), signer: rescue, time: T(5) }), did)
  if (t.kind === 'failed') return open(t.why)
  if (t.kind === 'refused') return no('only the key of the first entry can write the second: ' + t.reason.slice(0, 100))
  return t.res.head.versionNumber === 2 && same(t.res.head.updateKeys, [R]) ? yes('a key the first entry committed to writes the first change without the first key') : open('the reader took a log without that change')
}
