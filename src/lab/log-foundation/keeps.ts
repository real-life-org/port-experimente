// What the person's log has to keep so that a relationship can later get an
// identifier with a log (a did:vh) without anyone meeting again
// (log-foundation/KEEPS.md). Run with real holders of the published library
// (0.51.0 and 0.52.0, both unchanged) and the did-log, on the replaying of
// encounter.ts.
//
// The identifier stands BESIDE the anchor of a tuple, never in its place.
// The bench writes nothing into a holder; the runs that do (the identifier
// put in the anchor's place) are wrong on purpose and run on a copy.
//
// Three things are kept apart (KEEPS.md):
//   what was kept      entries of kind `opened` (the person's own identifier
//                      for a tuple) and `heard` (the other side's), each with
//                      the identifier's log as its one content;
//   what a device reads derived from the log: the history of its tuples (the
//                      entry each was formed at, both anchors as formed, every
//                      change of relationship and state with its entry), how
//                      far the device is, and per kept entry a verdict by
//                      what stood BEFORE the entry (`then`) and what the tuple
//                      is now (`now`);
//   what was decided   entries of kind `settled`, written by hand: no rule
//                      chooses.
// All three kinds of entry are this bench's assumption.
//
// `verified` says where a log comes from and what its document names. It
// does not say that anyone took the identifier up: only a decision does, and
// whether the other side took it up is never known here.
//
// Every observation ends in `yes`, `no` or `undetermined`.
import { create, fromJsonl, rawOfMultikey, rotate, toJsonl, verify, vh, type Signer } from 'rltp-context/did-log'
import { closure, copy, genesis, heads, replica, write, type Entry, type Replica } from './graph'
import { catchUp, fetchContents } from './exchange'
import { devices, mayServe, type DevicesView } from './rules'
import { act, applyOpen, device, engine, short, take, LIBRARY, type Device, type Engine, type Library, type Wrong } from './encounter'
import { observe, type Observed } from '../did-vh-relationship/form'

/* eslint-disable @typescript-eslint/no-explicit-any */

const yes = (why: string, numbers?: Observed['numbers']): Observed => ({ outcome: 'yes', why, numbers })
const no = (why: string, numbers?: Observed['numbers']): Observed => ({ outcome: 'no', why, numbers })
const open = (why: string): Observed => ({ outcome: 'undetermined', why })
const same = (x: unknown, y: unknown): boolean => JSON.stringify(x) === JSON.stringify(y)
const keysOf = (lib: Library, seed: number): any => lib.seedKeys(new Uint8Array(64).fill(seed))
const DID_KEY = 'did:key:'
/** the second of a time, as the did-log writes it */
export const secondOf = (ms: number): string => new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z')
/** a map by a name that comes from an entry: no name finds anything the map was not given */
const byName = <T>(): Record<string, T> => Object.create(null) as Record<string, T>

// ── what a holder holds of a tuple, and what a device notes of it ────────

export interface Tuple { label: string, own: string, peer: string, deactivated: boolean, rel: string }
/** The tuples a holder holds now, read from what it stored; the own anchor is derived from the seed and the label. */
export async function tuplesOf (e: Engine, seed: number): Promise<Tuple[]> {
  const keys = keysOf(e.lib, seed)
  const out: Tuple[] = []
  for (const r of Object.values(((await e.read()).relationships ?? {}) as Record<string, any>)) {
    for (const t of r.tuples) out.push({ label: t.ownPairLabel, own: (await keys.anchorOf(t.ownPairLabel)).anchor, peer: t.counterpartAnchor, deactivated: t.deactivated === true, rel: r.id })
  }
  return out.sort((x, y) => x.label < y.label ? -1 : 1)
}
export type State = 'in use' | 'set aside' | 'removed'
/** One change a device noted of a tuple: after applying the entry `at`, the tuple was in this relationship and
 *  in this state (`set aside`: the holder holds it and marks it deactivated; `removed`: it holds it no more). */
export interface Step { at: string, rel: string, state: State }
/** What a device noted of one tuple. `formed`: the entry of the person's log after which the holder held it, and
 *  the anchors of both sides as they stood then. `steps`: every change since, each with the entry after which;
 *  `rel`, `state`, `removed` say the last of them once more. `again`: the entry at which the label came to stand
 *  for another tuple (formed a second time, or with another anchor): not modelled, and nothing is judged then. */
export interface Life { label: string, own: string, peer: string, formed: string, rel: string, state: State, removed?: string, steps: Step[], again?: string }
interface Notes { lives: Record<string, Life>, ran: string[] }
const notes = new WeakMap<Device, Notes>()
/** Lets a device note its tuples after every entry it runs on its holder, and which entries it ran, in order. */
export function track (d: Device, seed: number): Device {
  const n: Notes = { lives: byName<Life>(), ran: [] }
  notes.set(d, n)
  // (the device starts its holder over: what it noted of the old one is void, and it notes anew as it runs)
  d.over = () => { n.lives = byName<Life>(); n.ran = [] }
  d.seen = async (e: Entry) => {
    n.ran.push(e.id)
    const now = await tuplesOf(d.e, seed)
    for (const t of now) {
      const l = n.lives[t.label]
      const state: State = t.deactivated ? 'set aside' : 'in use'
      if (l === undefined) n.lives[t.label] = { label: t.label, own: t.own, peer: t.peer, formed: e.id, rel: t.rel, state, steps: [{ at: e.id, rel: t.rel, state }] }
      else if (l.state === 'removed' || l.own !== t.own || l.peer !== t.peer) l.again ??= e.id
      else if (l.rel !== t.rel || l.state !== state) { l.rel = t.rel; l.state = state; l.steps.push({ at: e.id, rel: t.rel, state }) }
    }
    for (const l of Object.values(n.lives)) {
      if (l.state !== 'removed' && !now.some((t) => t.label === l.label)) { l.state = 'removed'; l.removed = e.id; l.steps.push({ at: e.id, rel: l.rel, state: 'removed' }) }
    }
  }
  return d
}
/** what a device noted of its tuples, by label */
export const noted = (d: Device): Record<string, Life> => notes.get(d)?.lives ?? byName<Life>()
export const notedList = (d: Device): Life[] => Object.values(noted(d)).sort((x, y) => x.label < y.label ? -1 : 1)

/** How far a device is: how many entries it ran on its holder; which entries of the person's acts it has and has
 *  not applied (`open`); which it counted as applied without running them (`unrun`); entries it holds whose
 *  ancestors are missing (`held`), contents named by entries in effect and not here (`missing`). `whole`: nothing of that. What a
 *  device says of a tuple NOW holds for a device that is whole, and for no other. */
export interface Standing { ran: number, open: string[], unrun: string[], held: number, missing: number, whole: boolean }
export function standing (d: Device): Standing {
  const ran = new Set(notes.get(d)?.ran ?? [])
  const view = devices(d.r)
  const open = view.replay.filter((e) => !d.applied.includes(e.id)).map((e) => e.id)
  const unrun = d.applied.filter((id) => !ran.has(id))
  // (every entry in effect, of whatever kind; a content named by an entry without effect is not waited for: a
  // removed device could name one for ever)
  const named = new Set(view.judged.filter((j) => j.effect === 'in effect').flatMap((j) => (d.r.accepted[j.id] as Entry).content))
  const held = Object.keys(d.r.held).length, missing = [...named].filter((c) => !Object.hasOwn(d.r.contents, c)).length
  return { ran: ran.size, open, unrun, held, missing, whole: open.length === 0 && unrun.length === 0 && held === 0 && missing === 0 }
}

/** Where an entry stands among what the device ran: the person's acts that stand before the entry (its ancestors
 *  among the entries of kind `act` and `took` in effect) must be one line in the graph, each standing before the
 *  next, and must be exactly what this device ran first, in that order. Then what the device noted up to there is what stood
 *  before the entry (`cut`: how many it had run). Anything else: not told (an act written beside the entry may
 *  have changed what an act before it did, and nothing here separates the two). */
type Past = { ok: true, cut: number } | { ok: false, why: string }
function past (d: Device, e: Entry, view: DevicesView): Past {
  const n = notes.get(d)
  if (n === undefined) return { ok: false, why: 'this device notes nothing' }
  const before = closure(d.r, e.prev)
  const acts = view.replay.filter((x) => before.has(x.id))
  if (acts.some((x) => !d.applied.includes(x.id))) return { ok: false, why: 'this device has not applied all that stands before the entry' }
  if (acts.some((x) => !n.ran.includes(x.id))) return { ok: false, why: 'an act that stands before the entry was not run on this device' }
  for (let i = 1; i < acts.length; i++) if (!closure(d.r, (acts[i] as Entry).prev).has((acts[i - 1] as Entry).id)) return { ok: false, why: 'the acts that stand before the entry are not one line' }
  if (acts.some((x, i) => n.ran[i] !== x.id)) return { ok: false, why: 'this device did not run the acts that stand before the entry first and in their order' }
  return { ok: true, cut: acts.length }
}
/** what a device noted of a tuple after the first `cut` entries it ran; undefined: not formed by then */
function at (d: Device, l: Life, cut: number): Step | undefined {
  const ran = notes.get(d)?.ran ?? []
  let last: Step | undefined
  for (const s of l.steps) { const i = ran.indexOf(s.at); if (i >= 0 && i < cut) last = s }
  return last
}

/** the key of a label's anchor, as a signer: any holder of the seed has it for any label */
export async function signerOf (lib: Library, seed: number, label: string): Promise<Signer> {
  const keys = keysOf(lib, seed)
  const raw = rawOfMultikey((await keys.anchorOf(label)).anchor.slice(DID_KEY.length))
  if (raw === null) throw new Error('the anchor of this label is no Ed25519 key')
  return { publicKey: raw, sign: (bytes: Uint8Array) => keys.sign(label, bytes) }
}

// ── reading an identifier's log ──────────────────────────────────────────

/** What a reader makes of an identifier's log. Three keys, kept apart: `by`, the anchor whose key wrote the first
 *  entry; `may`, the anchor whose key may write the next entry (in what is read here always `by`: a log in which
 *  the right to write is handed on at any entry is refused); `named`, the key the document names at each
 *  version (`key`: at the last). `chain`: the full version id of every entry, in order (`head`: the last).
 *  `refused`: a rule of the reader refuses it. `unreadable`: anything else. */
export type Read = { kind: 'read', did: string, by: string, may: string, key: string, named: string[], versions: number, chain: string[], head: string } | { kind: 'refused', reason: string } | { kind: 'unreadable', why: string }
export async function read (text: unknown, now: Date): Promise<Read> {
  if (typeof text !== 'string') return { kind: 'unreadable', why: 'the content is not here' }
  let log: any[]
  try { log = fromJsonl(text) as any[] } catch { return { kind: 'refused', reason: 'not a log' } }
  let res: any
  try { res = await verify(log, { profile: vh, now }) } catch (e) { return { kind: 'unreadable', why: 'the reader threw: ' + (e instanceof Error ? e.message : String(e)).slice(0, 100) } }
  if (res?.ok !== true) {
    // (an exception while an entry is processed comes back as `invalid` with this reason: no rule refused it)
    if (res?.ok === false && res.kind === 'invalid' && typeof res.reason === 'string' && res.reason !== 'entry cannot be processed') return { kind: 'refused', reason: res.reason }
    return { kind: 'unreadable', why: 'the reader gave no verdict on a rule: ' + JSON.stringify(res).slice(0, 100) }
  }
  const one = (x: unknown): string | null => (Array.isArray(x) && x.length === 1 && typeof x[0] === 'string' ? DID_KEY + x[0] : null)
  const by = one(log[0]?.parameters?.updateKeys), may = one(res.head?.updateKeys)
  const named: Array<string | null> = (res.versions as any[]).map((v) => one((Array.isArray(v?.doc?.verificationMethod) ? v.doc.verificationMethod : [null, null]).map((m: any) => m?.publicKeyMultibase)))
  if (by === null) return { kind: 'refused', reason: 'the first entry has not exactly one key' }
  if (may === null) return { kind: 'refused', reason: 'not exactly one key may write the next entry' }
  // (the form this bench reads: the key that opened the log stays the one key that may write, at every entry.
  // A log that hands the right to write on, for a while or for good, is outside it, whoever it is handed to.)
  if ((res.versions as any[]).some((v) => one(v?.updateKeys) !== by)) return { kind: 'refused', reason: 'the right to write was handed on: outside what this bench reads' }
  if (named.length === 0 || named.some((k) => k === null)) return { kind: 'refused', reason: 'the document has not exactly one key' }
  const chain = (res.versions as any[]).map((v) => String(v.versionId))
  return { kind: 'read', did: res.did, by, may, key: named[named.length - 1] as string, named: named as string[], versions: chain.length, chain, head: chain[chain.length - 1] as string }
}

// ── writing into the person's log ────────────────────────────────────────

export type Written = { ok: true, entry: string, did: string, text: string } | { ok: false, why: string }
/** Is an entry this device just wrote in effect by the rule set? (One of a device that knows it was removed is not.) */
const inEffect = (d: Device, e: Entry): boolean => devices(d.r).judged.find((j) => j.id === e.id)?.effect === 'in effect'
const held = (d: Device, label: string): Life | string => {
  const l = noted(d)[label]
  return l === undefined ? 'this device never held a tuple of that label' : l.again !== undefined ? 'the label came to stand for another tuple on this device' : l.state === 'removed' ? 'the tuple was removed on this device' : l
}

/** A device opens the identifier of a tuple it holds: the first entry of a did:vh with one key, the key of the
 *  tuple's own anchor, written at `second` (the device's own clock where none is given), and held down in the
 *  person's log. `wrong.signLabel`: the key of another label writes it. */
export async function openTuple (d: Device, seed: number, label: string, o: { second?: string, wrong?: { signLabel?: string } } = {}): Promise<Written> {
  const l = held(d, label)
  if (typeof l === 'string') return { ok: false, why: l }
  const signer = await signerOf(d.e.lib, seed, o.wrong?.signLabel ?? label)
  const log = await create({ profile: vh, updateKey: signer, next: [], authKey: signer.publicKey, time: o.second ?? secondOf(d.clock()) })
  const text = toJsonl(log)
  const e = write(d.r, d.key, 'opened', { tuple: label, formed: l.formed, own: l.own, peer: l.peer, when: d.clock() }, [text])
  return inEffect(d, e) ? { ok: true, entry: e.id, did: (log[0] as any).state.id, text } : { ok: false, why: 'the entry has no effect' }
}

/** A device carries an identifier over to another tuple of the same relationship: it continues the log kept
 *  under `entry` (an opening, or an earlier carrying over: the log goes on from that head) so that the document
 *  names the other tuple's key. The key that may write the next entry writes it: the key of the tuple the
 *  identifier was opened for, which this writer never changes. The device goes on only from an entry it reads as
 *  verified. The entry names the tuple the identifier was at and the entry it goes on from.
 *  `wrong.signNew`: the other tuple's key writes it. `wrong.signAt`: the key of the tuple the identifier is at
 *  writes it. `wrong.anyRelationship`: the device does not ask whether the two tuples are of one relationship.
 *  `wrong.toItself`: nor whether the identifier is at that tuple already. `wrong.anyHead`: nor whether the
 *  entry it goes on from is verified.
 *  `o.time`: `'of the log'` writes the entry at the second after the last entry of the log it goes on from, a time
 *  every device reads from that log, in place of the device's own clock. The log written is then read at the
 *  time the entry will name, as every device will read it; what is not read then is not written.
 *  `wrong.unchecked`: it is written without that reading. */
export async function handOver (d: Device, seed: number, entry: string, to: string, wrong: { signNew?: boolean, signAt?: boolean, anyRelationship?: boolean, toItself?: boolean, anyHead?: boolean, unchecked?: boolean } = {}, o: { time?: 'of the log' } = {}): Promise<Written> {
  const kept = devices(d.r).kept.find((e) => e.id === entry && e.kind === 'opened')
  const text = kept === undefined ? undefined : d.r.contents[kept.content[0] as string]
  if (kept === undefined || typeof text !== 'string') return { ok: false, why: 'this device has no own opening under that entry' }
  const from = (kept.body as any).tuple as string
  if (from === to && !wrong.toItself) return { ok: false, why: 'the identifier is at that tuple already' }
  const [a, b] = [noted(d)[from], held(d, to)]
  if (a === undefined || typeof b === 'string') return { ok: false, why: typeof b === 'string' ? b : 'this device never held the tuple the identifier is at' }
  if (a.rel !== b.rel && !wrong.anyRelationship) return { ok: false, why: 'the two tuples are not of one relationship' }
  if (!wrong.anyHead && (await keptOn(d))[from]?.own.find((c) => c.entry === entry)?.then !== 'verified') return { ok: false, why: 'the entry to go on from is not verified on this device' }
  const time = d.clock()
  const r = await read(text, new Date(time))
  if (r.kind !== 'read') return { ok: false, why: 'the log under that entry is not read here' }
  const writer = wrong.signNew ? to : wrong.signAt ? from : notedList(d).find((x) => x.own === r.may)?.label
  if (writer === undefined) return { ok: false, why: 'this device noted no tuple whose key may write the next entry' }
  const next = await signerOf(d.e.lib, seed, to)
  let log: any[]
  try {
    const before = fromJsonl(text) as any[]
    const last = Date.parse(before[before.length - 1]?.versionTime)
    if (o.time === 'of the log' && !Number.isFinite(last)) return { ok: false, why: 'the last entry of the log names no time' }
    log = await rotate(before as any, { profile: vh, signer: await signerOf(d.e.lib, seed, writer), next: [], authKey: next.publicKey, time: secondOf(o.time === 'of the log' ? last + 1000 : time) })
  } catch (e) {
    const m = /the written log does not verify: invalid at entry \d+: (.+)$/.exec(e instanceof Error ? e.message : '')
    return { ok: false, why: m && m[1] !== 'entry cannot be processed' ? 'refused: ' + m[1] : 'not written: ' + (e instanceof Error ? e.message : String(e)).slice(0, 100) }
  }
  const out = toJsonl(log as any)
  const when = d.clock()
  if (o.time === 'of the log' && !wrong.unchecked) {
    const again = await read(out, new Date(when))
    if (again.kind !== 'read') return { ok: false, why: again.kind === 'refused' ? 'refused: ' + again.reason : 'not judged: ' + again.why }
  }
  const e = write(d.r, d.key, 'opened', { tuple: to, from, fromFormed: a.formed, on: entry, formed: b.formed, own: b.own, peer: b.peer, when }, [out])
  return inEffect(d, e) ? { ok: true, entry: e.id, did: log[0].state.id, text: out } : { ok: false, why: 'the entry has no effect' }
}

/** A device takes in the other side's identifier for a tuple and holds it down; `from`: the tuple it was carried
 *  over from. (The bench hands the text over; in the library it would arrive as a document in the tuple, and no
 *  such document exists yet.) */
export async function hear (d: Device, label: string, text: string, from?: string): Promise<Written> {
  const l = held(d, label)
  if (typeof l === 'string') return { ok: false, why: l }
  const f = from === undefined ? undefined : noted(d)[from]
  if (from !== undefined && f === undefined) return { ok: false, why: 'this device never held the tuple it is carried over from' }
  const e = write(d.r, d.key, 'heard', { tuple: label, formed: l.formed, peer: l.peer, when: d.clock(), ...(f === undefined ? {} : { from, fromFormed: f.formed }) }, [text])
  return inEffect(d, e) ? { ok: true, entry: e.id, did: '', text } : { ok: false, why: 'the entry has no effect' }
}

// ── what a device reads from what was kept ───────────────────────────────

/** One kept entry as a device reads it. `then`: the verdict by what stood BEFORE the entry, which nothing later
 *  changes.
 *  `verified`: the entry names the tuple as this device formed it (same entry, same anchors); the tuple was held
 *  before the entry; the log verifies, read at the time the entry names (never at the reader's own); the
 *  document names the anchor of the tuple. Not carried over: one entry, opened by that anchor. Carried over:
 *  the tuple it comes from was of the same relationship before the entry; the log named that tuple just before;
 *  EVERY key the log names, and the key that opened it, is an anchor of a tuple that was of this relationship
 *  before the entry; and, for the person's own, it goes on from a kept entry that stands before it, is for the
 *  tuple it comes from, is itself verified, and whose log is this log less its last entry. So a log is verified
 *  step by step, each step by what stood before it. Nothing more: not that anyone took it up.
 *  `refused: …`: a rule refuses it. `not judged: …`: this device cannot tell.
 *  `chain`: the full version id of every entry of the log (`head`: the last). `note`: what the rule set marks
 *  the entry with. */
export interface Claim { entry: string, by: string, formed: string, did: string | null, head: string | null, chain: string[], versions: number, then: string, note?: string }
/** `now`: what the device noted of the tuple last, with the entry after which (`at`); `never held`; or `not
 *  judged: …` where the device is not whole or the label came to stand for another tuple. */
export interface KeptOf { now: string, at?: string, own: Claim[], peer: Claim[] }
export type Kept = Record<string, KeptOf>
/** Wrong on purpose. `byNow`: an entry is read by what the device noted last, not by what stood before the
 *  entry. `noStanding`: what the device says of a tuple now does not ask whether the device is whole. */
export interface ReadWrong { byNow?: boolean, noStanding?: boolean }
/** what a device says of a tuple now */
function nowOf (l: Life | undefined, s: Standing, wrong: ReadWrong = {}): { now: string, at?: string } {
  if (!s.whole && !wrong.noStanding) return { now: `not judged: this device is not whole (${s.open.length} not applied, ${s.unrun.length} not run, ${s.held} held, ${s.missing} contents missing)` }
  if (l === undefined) return { now: 'never held' }
  if (l.again !== undefined) return { now: 'not judged: the label came to stand for another tuple on this device' }
  return { now: l.state, at: (l.steps[l.steps.length - 1] as Step).at }
}
/** The tuple an entry names, as this device noted it, and what stood before the entry; or why not. Asked in this
 *  order: what stood before the entry first, so that an entry for a label no tuple was formed under by then gets
 *  one verdict, whatever the device came to hold later. */
function placed (d: Device, e: Entry, view: DevicesView, wrong: ReadWrong = {}): { l: Life, cut: number, then: Step } | string {
  const b = e.body as any
  const l = noted(d)[b.tuple]
  if (l?.again !== undefined) return 'not judged: the label came to stand for another tuple on this device'
  const p = wrong.byNow ? { ok: true as const, cut: Infinity } : past(d, e, view)
  if (!p.ok) return 'not judged: ' + p.why
  const then = l === undefined ? undefined : at(d, l, p.cut)
  if (l === undefined || then === undefined) return 'refused: no tuple was formed under that label before the entry'
  if (b.formed !== l.formed) return 'refused: the entry names another forming of the tuple than this device noted'
  if (then.state === 'removed') return 'refused: the tuple was removed before the entry'
  return { l, cut: p.cut, then }
}

/** What a device has of the identifiers of its tuples: every kept entry in effect, read against what the device
 *  noted before the entry. Nothing is chosen: all that is verified stays. */
export async function keptOn (d: Device, wrong: ReadWrong = {}): Promise<Kept> {
  const hist = noted(d)
  const view = devices(d.r)
  const s = standing(d)
  const out = byName<KeptOf>()
  const read1 = byName<Claim>()                         // every kept entry read so far, by its name (they come in the order of the log)
  for (const e of view.kept) {
    const b = e.body as any
    const of = (out[b.tuple] ??= { ...nowOf(hist[b.tuple], s, wrong), own: [], peer: [] })
    const note = view.judged.find((j) => j.id === e.id)?.note
    const side = e.kind === 'opened' ? 'own' : 'peer'
    let r: Read | undefined
    const say = (then: string): void => {
      const ok = r?.kind === 'read' ? r : undefined
      const c: Claim = { entry: e.id, by: e.writer, formed: b.formed, did: ok?.did ?? null, head: ok?.head ?? null, chain: ok?.chain ?? [], versions: ok?.versions ?? 0, then, ...(note ? { note } : {}) }
      of[side].push(c); read1[e.id] = c
    }
    const p = placed(d, e, view, wrong)
    if (typeof p === 'string') { say(p); continue }
    const { l, cut, then } = p
    if (side === 'own' && b.own !== l.own) { say('refused: the entry names another own anchor than the tuple was formed with'); continue }
    if (b.peer !== l.peer) { say('refused: the entry names another anchor of the other side than the tuple was formed with'); continue }
    r = await read(d.r.contents[e.content[0] as string], new Date(b.when))
    if (r.kind === 'unreadable') { say('not judged: ' + r.why); continue }
    if (r.kind === 'refused') { say('refused: ' + r.reason); continue }
    if (b.from !== undefined) {
      // (asked as for the tuple itself: what stood before the entry first, whatever the device came to hold later)
      const f = hist[b.from]
      if (f?.again !== undefined) { say('not judged: the label it is carried over from came to stand for another tuple on this device'); continue }
      const fthen = f === undefined ? undefined : at(d, f, cut)
      if (f === undefined || fthen === undefined) { say('refused: the tuple it is carried over from was not formed before the entry'); continue }
      if (b.fromFormed !== f.formed) { say('refused: the entry names another forming of the tuple it is carried over from than this device noted'); continue }
      if (b.from === b.tuple) { say('refused: carried over to the tuple it was at'); continue }
      if (fthen.rel !== then.rel) { say('refused: the two tuples were not of one relationship before the entry'); continue }
      if (r.versions < 2) { say('refused: nothing was carried over'); continue }
      if (r.named[r.versions - 2] !== f[side]) { say('refused: the log did not name the tuple it is said to be carried over from'); continue }
      const ours = new Set(Object.values(hist).filter((x) => x.again === undefined && at(d, x, cut)?.rel === then.rel).map((x) => x[side]))
      if (!ours.has(r.by)) { say('refused: not opened by the anchor of a tuple that was of this relationship before the entry'); continue }
      if (r.named.some((k) => !ours.has(k))) { say('refused: the log names a key that is no anchor of a tuple that was of this relationship before the entry'); continue }
      if (side === 'own') {
        const prior = view.kept.find((k) => k.id === b.on && k.kind === 'opened'), c = read1[b.on]
        if (prior === undefined || c === undefined || !closure(d.r, e.prev).has(prior.id)) { say('refused: it goes on from what is no kept entry before it'); continue }
        if ((prior.body as any).tuple !== b.from || (prior.body as any).formed !== b.fromFormed) { say('refused: the entry it goes on from is not for the tuple it is carried over from'); continue }
        if (c.then.startsWith('not judged')) { say('not judged: the entry it goes on from is not judged here'); continue }
        if (c.then !== 'verified') { say('refused: it goes on from an entry that is not verified'); continue }
        if (!same(c.chain, r.chain.slice(0, -1))) { say('refused: its log is not the log of the entry it goes on from and one entry more'); continue }
      }
    } else {
      if (r.versions !== 1) { say('not judged: a continued log that names no tuple it is carried over from'); continue }
      if (r.by !== l[side]) { say('refused: not opened by the anchor of the tuple the entry names'); continue }
    }
    if (r.key !== l[side]) { say('refused: the document names another key than the tuple\'s anchor'); continue }
    say('verified')
  }
  for (const of of Object.values(out)) { of.own.sort((x, y) => x.entry < y.entry ? -1 : 1); of.peer.sort((x, y) => x.entry < y.entry ? -1 : 1) }
  return out
}
/** the identifiers among claims that are verified */
export const verifiedDids = (cs: Claim[]): string[] => [...new Set(cs.filter((c) => c.then === 'verified').map((c) => c.did as string))].sort()
/** whether two logs of one identifier part: at some place both have an entry, and not the same */
const part = (x: string[], y: string[]): boolean => x.some((id, i) => i < y.length && y[i] !== id)
/** The heads of each verified identifier, from the logs themselves: a log that is the beginning of another is no
 *  head. An identifier is in dispute where two of its logs part, whatever their lengths: two entries after one
 *  state, and nothing here says which holds. Pass the claims of every tuple of one side: an identifier carried
 *  over is kept under more than one. `wrong.byDid` (on purpose): one head per identifier, the last read.
 *  `wrong.byLength` (on purpose): in dispute only where two heads are of the same length. */
export function headsOf (cs: Claim[], wrong: { byDid?: boolean, byLength?: boolean } = {}): Record<string, { heads: string[], disputed: boolean }> {
  const chains = byName<string[][]>()
  for (const c of cs.filter((x) => x.then === 'verified')) {
    const l = (chains[c.did as string] ??= [])
    if (wrong.byDid) { l.length = 0; l.push(c.chain); continue }
    if (!l.some((x) => same(x, c.chain))) l.push(c.chain)
  }
  const out = byName<{ heads: string[], disputed: boolean }>()
  for (const [did, l] of Object.entries(chains)) {
    const tops = l.filter((x) => !l.some((y) => y.length > x.length && !part(x, y)))
    const disputed = wrong.byLength ? new Set(tops.map((x) => x.length)).size < tops.length : l.some((x) => l.some((y) => part(x, y)))
    out[did] = { heads: tops.map((x) => x[x.length - 1] as string).sort(), disputed }
  }
  return out
}
/** the claims of one side over all tuples */
export const allOf = (k: Kept, side: 'own' | 'peer'): Claim[] => Object.values(k).flatMap((of) => of[side])

// ── decisions ────────────────────────────────────────────────────────────

/** A device holds down a decision about the identifiers of one side of one tuple: it takes the log kept under
 *  one entry (`take`), or leaves the matter open. The entry names every kept entry for that side of the tuple
 *  the device has (its candidates), the identifier and the full head of what it takes, and the earlier decisions
 *  it replaces. It is written only on the log as it stood when the candidates were read. The bench writes
 *  decisions by hand: no rule chooses. `wrong`: a head, or candidates, that are
 *  not those. */
export async function settle (d: Device, side: 'own' | 'peer', label: string, o: { take?: string, replaces?: string[], wrong?: { head?: string, candidates?: string[] } } = {}): Promise<Written> {
  const l = held(d, label)
  if (typeof l === 'string') return { ok: false, why: l }
  // (the entry is written after what was read: if the log moved meanwhile, the candidates are not those the
  // decision was made on, and nothing is written)
  const cut = heads(d.r)
  const claims = ((await keptOn(d))[label]?.[side] ?? []).filter((x) => x.formed === l.formed)
  if (!same(heads(d.r), cut)) return { ok: false, why: 'the log changed while the decision was made: look again' }
  const c = claims.find((x) => x.entry === o.take)
  if (o.take !== undefined && (c === undefined || c.then !== 'verified')) return { ok: false, why: 'this device has no verified entry of that side under that name' }
  const body = { side, tuple: label, formed: l.formed, candidates: o.wrong?.candidates ?? claims.map((x) => x.entry), replaces: o.replaces ?? [], when: d.clock(), ...(c === undefined ? { result: 'open' } : { result: 'taken', taken: c.entry, did: c.did, head: o.wrong?.head ?? c.head }) }
  const e = write(d.r, d.key, 'settled', body)
  return inEffect(d, e) ? { ok: true, entry: e.id, did: c?.did ?? '', text: '' } : { ok: false, why: 'the entry has no effect' }
}
/** One decision as a device reads it. `then`: `holds`, by what stood before it: the tuple was held; the entry
 *  names exactly the kept entries for that side of the tuple that stand before it; what it replaces are earlier
 *  decisions on the same matter; and where it takes one, that is one of its candidates, verified, with the
 *  identifier and the full head named. `refused: …`, `not judged: …` as for kept entries. */
export interface Decision { entry: string, by: string, result: string, taken?: string, did?: string, head?: string, replaces: string[], then: string, note?: string }
/** One matter: one side of one tuple as formed (label and forming). `standing`: the decisions that hold and that no decision that holds
 *  replaces. `outcome`: `nothing decided`; `open`; `taken <identifier> <head>`; `in dispute` where the standing
 *  decisions do not say the same; `not judged` where a decision is not judged. `unseen`: kept entries for the
 *  matter that no standing decision names among its candidates (written beside it or after it). `otherSide`: whether the other side took the same: not known
 *  (no document says so; its own opening never does). */
export interface Matter { now: string, at?: string, decisions: Decision[], standing: string[], outcome: string, unseen: string[], otherSide: 'not known' }
export type Settled = Record<string, Matter>
export const matter = (side: 'own' | 'peer', label: string, formed: string): string => JSON.stringify([side, label, formed])
/** What a device has of decisions. `wrong.byDid` (on purpose): a dispute is looked for only among decisions on
 *  one identifier. */
export async function settledOn (d: Device, wrong: { byDid?: boolean } = {}): Promise<Settled> {
  const view = devices(d.r)
  const kept = await keptOn(d)
  const s = standing(d)
  const out = byName<Matter>()
  const names = (e: Entry, b: any): boolean => (e.body as any).tuple === b.tuple && (e.body as any).formed === b.formed
  const sideOf = (e: Entry): string => (e.kind === 'opened' ? 'own' : 'peer')
  for (const e of view.settled) {
    const b = e.body as any
    const l = noted(d)[b.tuple]
    const m = (out[matter(b.side, b.tuple, b.formed)] ??= { ...(l !== undefined && l.formed !== b.formed ? { now: 'not judged: another forming than this device noted' } : nowOf(l, s)), decisions: [], standing: [], outcome: '', unseen: [], otherSide: 'not known' })
    const note = view.judged.find((j) => j.id === e.id)?.note
    const say = (then: string): void => { m.decisions.push({ entry: e.id, by: e.writer, result: b.result, ...(b.result === 'taken' ? { taken: b.taken, did: b.did, head: b.head } : {}), replaces: [...b.replaces].sort(), then, ...(note ? { note } : {}) }) }
    const p = placed(d, e, view)
    if (typeof p === 'string') { say(p); continue }
    const before = closure(d.r, e.prev)
    const had = view.kept.filter((k) => before.has(k.id) && sideOf(k) === b.side && names(k, b)).map((k) => k.id).sort()
    if (!same(had, [...b.candidates].sort())) { say('refused: it does not name the kept entries that stood before it'); continue }
    if ((b.replaces as string[]).some((id) => !before.has(id) || !view.settled.some((x) => x.id === id && (x.body as any).side === b.side && names(x, b)))) { say('refused: it replaces what is no earlier decision on the same matter'); continue }
    if (b.result === 'taken') {
      if (!(b.candidates as string[]).includes(b.taken)) { say('refused: it takes what is not among its candidates'); continue }
      const c = kept[b.tuple]?.[b.side as 'own' | 'peer'].find((x) => x.entry === b.taken)
      if (c === undefined || c.then.startsWith('not judged')) { say('not judged: the entry it takes is not judged here'); continue }
      if (c.then !== 'verified') { say('refused: it takes an entry that is not verified'); continue }
      if (c.did !== b.did || c.head !== b.head) { say('refused: the identifier or the head it names is not that of the entry it takes'); continue }
    }
    say('holds')
  }
  for (const [name, m] of Object.entries(out)) {
    m.decisions.sort((x, y) => x.entry < y.entry ? -1 : 1)
    const holds = m.decisions.filter((x) => x.then === 'holds')
    const stand = holds.filter((x) => !holds.some((y) => y.replaces.includes(x.entry)))
    m.standing = stand.map((x) => x.entry)
    const said = [...new Set(stand.map((x) => x.result === 'taken' ? `taken ${x.did} ${x.head}` : 'open'))].sort()
    const apart = wrong.byDid ? stand.some((x) => stand.some((y) => x.did !== undefined && x.did === y.did && x.head !== y.head)) : said.length > 1
    m.outcome = m.decisions.some((x) => x.then.startsWith('not judged')) ? 'not judged: a decision on the matter is not judged here' : stand.length === 0 ? 'nothing decided' : apart ? 'in dispute' : said[0] as string
    const seen = new Set(view.settled.filter((e) => m.standing.includes(e.id)).flatMap((e) => (e.body as any).candidates as string[]))
    const [side, label, formed] = JSON.parse(name) as [string, string, string]
    m.unseen = view.kept.filter((k) => sideOf(k) === side && names(k, { tuple: label, formed }) && !seen.has(k.id)).map((k) => k.id).sort()
  }
  return out
}

// ── the other side ───────────────────────────────────────────────────────

/** What the other side (one holder, no log shared with the person) reads of an identifier handed to it, against
 *  the tuples it holds now: the tuple whose counterpart anchor opened it, and the tuple whose counterpart anchor
 *  the document names; both must be of one relationship, and every key the log names at any entry must be a
 *  counterpart anchor of a tuple of that relationship. (One holder has no history here: it reads by what it
 *  holds when the text arrives.) */
export type FriendRead = { ok: true, opened: string, names: string, did: string, head: string, chain: string[], versions: number, at: number } | { ok: false, why: string }
export async function friendReads (B: Engine, seedB: number, text: string, now: Date): Promise<FriendRead> {
  const r = await read(text, now)
  if (r.kind !== 'read') return { ok: false, why: r.kind === 'refused' ? 'refused: ' + r.reason : 'not judged: ' + r.why }
  const ts = await tuplesOf(B, seedB)
  const [from, to] = [ts.find((x) => x.peer === r.by), ts.find((x) => x.peer === r.key)]
  if (from === undefined) return { ok: false, why: 'refused: no tuple here whose counterpart anchor opened this' }
  if (to === undefined) return { ok: false, why: 'refused: no tuple here whose counterpart anchor the document names' }
  if (from.rel !== to.rel) return { ok: false, why: 'refused: the two tuples are not of one relationship' }
  const theirs = new Set(ts.filter((x) => x.rel === to.rel).map((x) => x.peer))
  if (r.named.some((k) => !theirs.has(k))) return { ok: false, why: 'refused: the log names a key that is no counterpart anchor of a tuple of this relationship' }
  return { ok: true, opened: from.label, names: to.label, did: r.did, head: r.head, chain: r.chain, versions: r.versions, at: now.getTime() }
}
/** What the other side keeps: per tuple the document names, every log it took, by its head, with the text, the
 *  tuple it took it for and the time it read it at. A text is checked against the tuples the holder holds when it
 *  ARRIVES (`friendReads`); what was taken then stays taken, also after the holder let the tuple go. So the list
 *  is made again (`again`, a restart) from what was kept with each text, not by asking the holder once more: the
 *  text is read again at the time it was taken, and kept under the tuple it was taken for. `disputed`: the
 *  identifiers of which two kept logs part, whatever tuple they are kept under. `firstWins` (wrong on purpose):
 *  only what came first for a tuple. */
export class Heard {
  readonly taken: Array<{ text: string, names: string, at: number }> = []
  private readonly by = byName<Array<{ did: string, head: string, chain: string[] }>>()
  constructor (private readonly wrong: { firstWins?: boolean } = {}) {}
  get texts (): string[] { return this.taken.map((x) => x.text) }
  put (r: FriendRead, text: string): void {
    if (!r.ok) return
    const l = (this.by[r.names] ??= [])
    if (l.some((x) => x.head === r.head) || (this.wrong.firstWins && l.length > 0)) return
    l.push({ did: r.did, head: r.head, chain: r.chain }); this.taken.push({ text, names: r.names, at: r.at })
  }
  /** the list made again from what was kept */
  async again (): Promise<Heard> {
    const h = new Heard(this.wrong)
    for (const x of this.taken) {
      const r = await read(x.text, new Date(x.at))
      if (r.kind === 'read') h.put({ ok: true, opened: '', names: x.names, did: r.did, head: r.head, chain: r.chain, versions: r.versions, at: x.at }, x.text)
    }
    return h
  }
  view (): Record<string, string[]> { return Object.fromEntries(Object.entries(this.by).map(([k, v]) => [k, v.map((x) => `${x.did} ${x.head}`).sort()])) }
  disputed (): string[] {
    const all = Object.values(this.by).flat()
    return [...new Set(all.filter((x) => all.some((y) => x.did === y.did && part(x.chain, y.chain))).map((x) => x.did))].sort()
  }
}

// ── the world of the bench ───────────────────────────────────────────────

export interface World { lib: Library, tick: () => number, now: () => Date, seed: () => number, n: () => number }
export function world (lib: Library = LIBRARY): World {
  let clock = Date.parse('2026-10-15T09:00:00Z'), seeds = 60, acts = 0
  return { lib, tick: () => (clock += 10_000), now: () => new Date(clock), seed: () => ++seeds, n: () => ++acts }
}
export interface Person { seed: number, one: Device, two: Device, three: Device }
/** a person with three devices admitted, each with its own replica of the person's log and its own empty holder */
export async function person (W: World): Promise<Person> {
  const seed = W.seed()
  const base = replica(genesis('founder', 'person', { founder: 'founder' }))
  write(base, 'founder', 'admit', { device: 'dev-1', caps: ['write', 'manage'] })
  write(base, 'founder', 'admit', { device: 'dev-2', caps: ['write'] })
  write(base, 'founder', 'admit', { device: 'dev-3', caps: ['write'] })
  const [one, two, three] = await Promise.all(['dev-1', 'dev-2', 'dev-3'].map(async (k) => track(await device(k, copy(base), seed, W.tick, W.lib), seed)))
  return { seed, one: one as Device, two: two as Device, three: three as Device }
}
/** A device made anew: an empty holder that applies a copy of a log from the start (the device's own where none
 *  is given), and notes its tuples as it goes. Nothing goes out. */
export async function anew (W: World, d: Device, seed: number, r: Replica = d.r): Promise<Device> {
  const fresh = track(await device(d.key, copy(r), seed, W.tick, W.lib), seed)
  await applyOpen(fresh)
  // (what the replaying made is history: held back, and not this device's to send when the holder offers it again)
  fresh.withheld.push(...fresh.sent.splice(0))
  for (const k of fresh.mine.keys()) fresh.mine.set(k, false)
  return fresh
}
export interface Other { seed: number, e: Engine, name: string }
/** another person: one real holder, founded */
export async function other (W: World, name: string): Promise<Other> {
  const seed = W.seed()
  const e = await engine(seed, W.lib)
  await e.h.foundPersonalCommunity({ name }, { when: W.tick(), actId: 'found' })
  return { seed, e, name }
}
/** one device catches up from another through the gate, entries then contents, and applies */
export async function sync (to: Device, from: Device, wrong: Wrong = {}): Promise<any[]> {
  const party = { as: to.key, gate: mayServe }
  for (let i = 0; i < 2; i++) { catchUp(to.r, from.r, 50, [], party); fetchContents(to.r, from.r, party) }
  return applyOpen(to, wrong)
}
/** carries between a device and the holders of other persons until nothing moves: what the device sends goes to
 *  the one it is for (the first that does not fail on it); a holder accepts a request it is asked. Returns what
 *  none of them took. */
async function carry (W: World, d: Device, others: Other[], out: any[], each?: () => Promise<void>): Promise<string[]> {
  const refused: string[] = []
  for (let round = 0; round < 30 && out.length; round++) {
    const back: any[] = []
    for (const o of out) {
      let got: any
      for (const B of others) { got = await B.e.h.receive(o.envelope, W.tick()); if (got.disposition !== 'failed') break }
      if (!['unique', 'duplicate-known'].includes(got.disposition)) refused.push(`${short(o.type)} ${got.disposition} ${got.reason ?? ''}`)
      back.push(...(got.outbound ?? []))
    }
    for (const B of others) {
      const p = (await B.e.h.prompts()).find((x: any) => x.kind === 'encounter-confirm')
      if (p) back.push(...(await B.e.h.decide(p.id, 'accept', { when: W.tick(), actId: 'decide-' + W.n() })).outbound)
      back.push(...(await B.e.h.resume(W.tick())).outbound)
    }
    out = []
    for (const o of back) { out.push(...(await take(d, o.envelope, o.type)).outbound); await each?.() }
  }
  return refused
}
const cardOf = (r: any): unknown => r.events.find((e: any) => e.type === 'encounter.shown').card
/** a device of the person scans the other's card, and both come to hold each other; `known`: the others the
 *  device may still owe documents to; `each`: called after the scan and after every document the device takes in */
export async function meets (W: World, d: Device, B: Other, known: Other[] = [], each?: () => Promise<void>): Promise<string[]> {
  const shown = await B.e.h.show({ when: W.tick(), actId: 'show-' + W.n(), name: B.name })
  const sc = await act(d, { act: 'scan', card: cardOf(shown), name: 'Al' })
  await each?.()
  return carry(W, d, [B, ...known], sc.outbound, each)
}
/** two holders outside the person meet */
async function meetPlain (W: World, A: Other, B: Other): Promise<void> {
  const shown = await B.e.h.show({ when: W.tick(), actId: 'show-' + W.n(), name: B.name })
  let out: any[] = (await A.e.h.scan(cardOf(shown), { when: W.tick(), actId: 'scan-' + W.n(), name: A.name })).outbound
  for (let round = 0; round < 30 && out.length; round++) {
    const back: any[] = []
    for (const o of out) {
      back.push(...((await B.e.h.receive(o.envelope, W.tick())).outbound ?? []))
      const p = (await B.e.h.prompts()).find((x: any) => x.kind === 'encounter-confirm')
      if (p) back.push(...(await B.e.h.decide(p.id, 'accept', { when: W.tick(), actId: 'decide-' + W.n() })).outbound)
    }
    back.push(...(await B.e.h.resume(W.tick())).outbound); out = []
    for (const o of back) out.push(...((await A.e.h.receive(o.envelope, W.tick())).outbound ?? []))
    out.push(...(await A.e.h.resume(W.tick())).outbound)
  }
}
/** the person founds on the first device and meets a friend there; the other two devices get the log */
export async function met (W: World, wrongTwo: Wrong = {}): Promise<{ P: Person, B: Other } | string> {
  const P = await person(W), B = await other(W, 'Bea')
  await act(P.one, { act: 'found', name: 'Al' })
  const refused = await meets(W, P.one, B)
  if (refused.length) return 'the friend did not take: ' + refused.join(', ')
  await sync(P.two, P.one, wrongTwo)
  await sync(P.three, P.one)
  return { P, B }
}
/** the other side opens the identifier of one of its tuples */
export async function friendOpens (W: World, B: Other, label: string, signLabel = label, second = secondOf(W.tick())): Promise<string> {
  const signer = await signerOf(W.lib, B.seed, signLabel)
  return toJsonl(await create({ profile: vh, updateKey: signer, next: [], authKey: signer.publicKey, time: second }))
}
/** the other side's tuple that mirrors one of the person's */
export const mirror = async (B: Other, l: Life): Promise<Tuple | undefined> => (await tuplesOf(B.e, B.seed)).find((x) => x.peer === l.own && x.own === l.peer)
const all = (P: Person): Device[] => [P.one, P.two, P.three]
const views = (_W: World, ds: Device[]): Promise<Kept[]> => Promise.all(ds.map((d) => keptOn(d)))
const allSame = (xs: unknown[]): boolean => xs.every((x) => same(x, xs[0]))
/** another label this holder has a key under (to write with the wrong key on purpose) */
const otherLabel = async (e: Engine, not: string): Promise<string> => {
  const l = ((await e.read()).register?.labels as string[] ?? []).find((x) => x !== not)
  if (l === undefined) throw new Error('the holder has no other label')
  return l
}
const one = (d: Device): Life | undefined => { const l = notedList(d); return l.length === 1 ? l[0] : undefined }
const verdictsOf = (cs: Claim[] | undefined): string => cs?.map((c) => c.then).join(',') || 'nothing'

// ── 1. Does every device note the same tuple? ──

/** After an encounter on the first device, do the other devices, by the log alone, note the same tuple: the same
 *  label, formed at the same entry, with the same anchors on both sides, and are these the anchors the friend
 *  holds? `wrong.ownEntropy`: the second device applies the log under its own entropy. */
export async function everyDeviceNotesTheTuple (W: World, wrong: { ownEntropy?: boolean } = {}): Promise<Observed> {
  const m = await met(W, wrong.ownEntropy ? { ownEntropy: true } : {})
  if (typeof m === 'string') return open(m)
  const { P, B } = m
  const l = one(P.one)
  if (l === undefined) return open(`the first device noted ${notedList(P.one).length} tuples; one was expected`)
  if (await mirror(B, l) === undefined) return open('the friend does not hold the two anchors the other way round')
  const lists = all(P).map(notedList)
  if (!allSame(lists)) return no(`the devices do not note the same tuple: labels ${lists.map((t) => t.map((x) => x.label.slice(5, 13)).join('+') || 'none').join(' / ')}`)
  // the entry the tuple is noted as formed at: one of the person's log, and one that a holder was handed
  const at = all(P).map((d) => d.r.accepted[l.formed])
  if (at.some((e) => e === undefined || (e.kind !== 'act' && e.kind !== 'took'))) return open(`the tuple is noted as formed at an entry that is no act and no taking in of the person's log: ${at.map((e) => e?.kind ?? 'none').join(' / ')}`)
  return yes(`all three devices note one tuple with the same label, formed at the same entry (${at[0]!.kind}), with the same anchors on both sides; the friend holds the same two anchors`)
}

// ── 2. Can any device open the identifier, and does the other side read it? ──

/** A device that never acted (it only applied the log) opens the identifier of the tuple under the tuple's own
 *  anchor. Does the friend find it opened by the anchor it holds for the person, with nothing else to go by?
 *  `wrong.otherKey`: the key of another label of the person writes the entry. `wrong.touch`: the holder is made
 *  to store something meanwhile. */
export async function anyDeviceOpens (W: World, wrong: { otherKey?: boolean, touch?: boolean } = {}): Promise<Observed> {
  const m = await met(W)
  if (typeof m === 'string') return open(m)
  const { P, B } = m
  const l = one(P.two)
  if (l === undefined) return open('the second device noted no tuple')
  const before = await P.two.e.read()
  const w = await openTuple(P.two, P.seed, l.label, wrong.otherKey ? { wrong: { signLabel: await otherLabel(P.two.e, l.label) } } : {})
  if (!w.ok) return open('the second device could not open: ' + w.why)
  if (wrong.touch) await P.two.e.h.rename((await P.two.e.h.contacts())[0].id, 'x', { when: W.tick(), actId: 'touch' })
  if (!same(before, await P.two.e.read())) return open('what the holder stores is not what it stored before the opening')
  const got = await friendReads(B.e, B.seed, w.text, W.now())
  if (!got.ok) return got.why.startsWith('refused') ? no('the friend does not take it: ' + got.why) : open('the friend cannot tell: ' + got.why)
  const tb = await mirror(B, l)
  if (got.did !== w.did || tb === undefined || got.opened !== tb.label || got.names !== tb.label) return open('the friend read another identifier or another tuple than was written for')
  const mine = (await keptOn(P.two))[l.label]
  if (mine === undefined || !same(verifiedDids(mine.own), [w.did])) return open('the device that opened does not read its own entry as verified')
  return yes('a device that only applied the log opens the identifier under the tuple\'s anchor; the friend finds it opened by the anchor it holds for the person; what the holder stores is the same before and after', { characters: w.text.length })
}

// ── 3. Two devices open before they hear of each other ──

/** The first and the second device each open the identifier of the same tuple before they hear of each other. Do
 *  all devices then hold ONE identifier for the tuple? `second`: both write the first entry at this given second
 *  (as a profile could fix it); without it each takes its own clock. */
export async function openedApartOneIdentifier (W: World, o: { second?: string } = {}): Promise<Observed> {
  const m = await met(W)
  if (typeof m === 'string') return open(m)
  const { P } = m
  const l = one(P.one)
  if (l === undefined) return open('no tuple')
  const a = await openTuple(P.one, P.seed, l.label, { second: o.second })
  const b = await openTuple(P.two, P.seed, l.label, { second: o.second })
  if (!a.ok || !b.ok) return open('a device could not open')
  await sync(P.one, P.two); await sync(P.two, P.one); await sync(P.three, P.one)
  const v = await views(W, all(P))
  if (!allSame(v)) return open('the devices do not read the same from the same log')
  const of = v[0]![l.label]
  if (of === undefined || of.own.length !== 2 || of.own.some((c) => c.then !== 'verified')) return open('not both openings are verified: ' + verdictsOf(of?.own))
  const dids = verifiedDids(of.own)
  if (dids.length === 1) return same(dids, [a.did]) && a.text === b.text ? yes('both devices wrote the same first entry, byte for byte, and every device holds one identifier for the tuple') : open('one identifier, but not the one written')
  return no('every device holds two identifiers for the one tuple, both opened by its anchor and both verified; nothing in the log says which', { identifiers: dids.length })
}

/** Two openings for one tuple reach the other side in either order, and a device of the person that has neither
 *  gets them in either order. Does everyone keep both, whatever the order, and one after the first of them?
 *  `wrong.firstWins`: the other side keeps only what came first. `wrong.bothAtOnce`: the device gets both from
 *  the first it hears. `wrong.oneOrderShort`: in the second order the device never hears the second.
 *  `wrong.friendLate`: the other side does not keep the first when it comes. */
export async function bothKeptInEitherOrder (W: World, wrong: { firstWins?: boolean, bothAtOnce?: boolean, oneOrderShort?: boolean, friendLate?: boolean } = {}): Promise<Observed> {
  const m = await met(W)
  if (typeof m === 'string') return open(m)
  const { P, B } = m
  const l = one(P.one)
  if (l === undefined) return open('no tuple')
  const start = copy(P.three.r)
  const a = await openTuple(P.one, P.seed, l.label), b = await openTuple(P.two, P.seed, l.label)
  if (!a.ok || !b.ok || a.did === b.did) return open('the two devices did not write two identifiers')
  // the other side, once in each order
  const friend: Array<Record<string, string[]>> = []
  for (const order of [[a, b], [b, a]]) {
    const h = new Heard(wrong)
    for (const w of order) {
      const got = await friendReads(B.e, B.seed, w.text, W.now())
      if (!got.ok) return open('the friend did not take an opening: ' + got.why)
      if (!(wrong.friendLate && w === order[0])) h.put(got, w.text)
      if (w === order[0] && !same(Object.values(h.view()), [[`${w.did} ${got.head}`]])) return open('after the first of the two, the other side does not keep that one and nothing else')
    }
    friend.push(h.view())
  }
  // a device of the person that has neither: from the first then the second, and the other way round
  const ends: Kept[] = []
  for (const order of [[P.one, P.two], [P.two, P.one]]) {
    const d = await anew(W, P.three, P.seed, start)
    if (wrong.bothAtOnce) await sync(order[0] as Device, order[1] as Device)
    await sync(d, order[0] as Device)
    const mid = verifiedDids((await keptOn(d))[l.label]?.own ?? [])
    if (mid.length !== 1) return open(`after the first of the two, the device holds ${mid.length} identifiers`)
    if (!(wrong.oneOrderShort && ends.length === 1)) await sync(d, order[1] as Device)
    ends.push(await keptOn(d))
  }
  if (!same(ends[0], ends[1])) return no('what a device of the person reads depends on the order it got the two openings in')
  if (!same(verifiedDids(ends[0]![l.label]?.own ?? []), [a.did, b.did].sort())) return open('the device of the person does not hold both openings')
  if (!same(friend[0], friend[1])) return no(`what the other side keeps depends on the order: ${Object.values(friend[0]!)[0]!.length} and ${Object.values(friend[1]!)[0]!.length} kept, and not the same`)
  return Object.values(friend[0]!)[0]!.length === 2 ? yes('the other side keeps both identifiers in either order; a device of the person holds one after the first and both after the second, the same in either order') : open('the other side keeps the same in both orders, but not both')
}

// ── 4. The other side's identifier ──

/** The friend opens the identifier of its tuple; the first device takes it in. Do the other devices, by the log
 *  alone, hold it and find it opened by the anchor THEY noted for the friend? `wrong.otherKey`: another key of
 *  the friend wrote it. `wrong.noScan`: the third device applied everything but the person's scan. */
export async function peerOpeningReachesEveryDevice (W: World, wrong: { otherKey?: boolean, noScan?: boolean } = {}): Promise<Observed> {
  const P = await person(W), B = await other(W, 'Bea')
  await act(P.one, { act: 'found', name: 'Al' })
  if ((await meets(W, P.one, B)).length) return open('the friend did not take the encounter')
  const l = one(P.one)
  const tb = l === undefined ? undefined : await mirror(B, l)
  if (l === undefined || tb === undefined) return open('no tuple')
  const text = await friendOpens(W, B, tb.label, wrong.otherKey ? await otherLabel(B.e, tb.label) : tb.label)
  const h = await hear(P.one, l.label, text)
  if (!h.ok) return open('the first device could not hold it down: ' + h.why)
  await sync(P.two, P.one); await sync(P.three, P.two, wrong.noScan ? { skip: (e) => e.kind === 'act' && (e.body as any).act === 'scan' } : {})
  const verdicts = (await views(W, all(P))).map((k) => verdictsOf(k[l.label]?.peer))
  if (verdicts.every((v) => v === 'verified')) return yes('all three devices hold the friend\'s identifier and find it opened by the anchor they noted for the friend')
  if (verdicts.every((v) => v.startsWith('refused'))) return no('every device refuses it: ' + verdicts[0])
  const failed = Object.values(P.three.results).filter((r: any) => r?.disposition === 'failed').length
  const founded = (await P.three.e.read()).register?.community != null
  return open(`the devices do not all come to a verdict: ${verdicts.join(' / ')}${wrong.noScan ? `; the third device ${founded ? 'founded' : 'did not found'}, did not scan, and its library failed on ${failed} documents` : ''}`)
}

// ── 5. A second encounter with the same person ──

/** the person met a friend, and meets the same friend again on the first device; all devices have the log */
async function metTwice (W: World): Promise<{ P: Person, B: Other, first: Life, second: Life } | string> {
  const m = await met(W)
  if (typeof m === 'string') return m
  const { P, B } = m
  const label = one(P.one)?.label
  if (label === undefined) return 'no tuple'
  if ((await meets(W, P.one, B)).length) return 'the friend did not take the second encounter'
  await sync(P.two, P.one); await sync(P.three, P.two)
  if (!allSame(all(P).map(notedList))) return 'the devices do not note the same tuples after the second encounter'
  const ls = notedList(P.one)
  const [first, second] = [ls.find((x) => x.label === label), ls.find((x) => x.label !== label)]
  if (ls.length !== 2 || first === undefined || second === undefined) return `after the second encounter the devices note ${ls.length} tuples; two were expected`
  if (second.own === first.own || second.peer === first.peer) return 'the second encounter did not bring new anchors on both sides'
  return { P, B, first, second }
}

/** The person meets the same friend again. Which tuple is then in use, and is it the same on every device and
 *  on the friend's side? (`yes` with the tuple in `numbers`; the bench does not say which it should be.)
 *  `wrong.friendKeepsBoth`: the friend's tuple that is set aside is read as in use. */
export async function secondEncounterOneTupleInUse (W: World, wrong: { friendKeepsBoth?: boolean } = {}): Promise<Observed> {
  const m = await metTwice(W)
  if (typeof m === 'string') return open(m)
  const { B, first, second } = m
  if (first.rel !== second.rel) return open('the two tuples are not noted in one relationship')
  const used = [first, second].filter((l) => l.state === 'in use')
  const aside = [first, second].filter((l) => l.state === 'set aside')
  if (used.length !== 1 || aside.length !== 1) return open(`${used.length} of the two tuples are in use and ${aside.length} set aside`)
  const [tu, ta] = [await mirror(B, used[0] as Life), await mirror(B, aside[0] as Life)]
  if (tu === undefined || ta === undefined) return open('the friend does not hold both tuples the other way round')
  if (wrong.friendKeepsBoth) ta.deactivated = false
  if (tu.rel !== ta.rel) return no('the friend\'s side does not have the two tuples in one relationship')
  if (tu.deactivated || !ta.deactivated) return no(`the friend\'s side does not have the same one in use and the other set aside: ${[tu, ta].filter((t) => !t.deactivated).length} in use`)
  return yes('two tuples in one relationship, with different anchors on both sides; one is in use and one set aside, the same on all three devices; the friend has both the other way round in one relationship, the same one in use and the same one set aside', { inUse: used[0] === first ? 'the first' : 'the second', library: W.lib.version })
}

/** After a second encounter, an identifier was opened for the tuple that is set aside. Can a device that only
 *  applied the log carry it over to the tuple in use, and does the friend read the identifier it knew, now naming
 *  the anchor of its tuple in use? `wrong.signNew`: the key of the tuple in use writes the change.
 *  `wrong.freshInstead`: the device opens a new identifier for the tuple in use instead. */
export async function carriedOverToTheTupleInUse (W: World, wrong: { signNew?: boolean, freshInstead?: boolean } = {}): Promise<Observed> {
  const m = await metTwice(W)
  if (typeof m === 'string') return open(m)
  const { P, B, first, second } = m
  const [aside, used] = first.state === 'set aside' ? [first, second] : [second, first]
  if (aside.state !== 'set aside' || used.state !== 'in use') return open('not one tuple set aside and one in use')
  const w = await openTuple(P.one, P.seed, aside.label)
  if (!w.ok) return open('could not open: ' + w.why)
  const knew = await friendReads(B.e, B.seed, w.text, W.now())
  if (!knew.ok) return open('the friend did not take the opening: ' + knew.why)
  await sync(P.two, P.one)                              // the second device has the opening by the log alone
  const h = wrong.freshInstead ? await openTuple(P.two, P.seed, used.label) : await handOver(P.two, P.seed, w.entry, used.label, wrong)
  if (!h.ok) return h.why.startsWith('refused') ? no('the change is refused where it is written: ' + h.why) : open('the change could not be written: ' + h.why)
  const got = await friendReads(B.e, B.seed, h.text, W.now())
  if (!got.ok) return open('the friend did not take the log: ' + got.why)
  const tb = await mirror(B, used)
  if (tb === undefined || tb.deactivated || got.names !== tb.label) return open('the document does not name the anchor the friend holds in its tuple in use')
  if (got.did !== knew.did) return no('the friend reads another identifier than it knew')
  if (got.opened !== knew.opened || got.versions !== 2) return open('the friend does not read a second entry of the log it knew')
  await sync(P.one, P.two); await sync(P.three, P.one)
  const v = await views(W, all(P))
  const verdicts = v.map((k) => k[used.label]?.own.map((c) => `${c.then} v${c.versions}`).join(',') ?? 'nothing')
  if (!allSame(v) || !verdicts.every((x) => x === 'verified v2')) return open('not every device reads the continued log as verified: ' + verdicts.join(' / '))
  return yes('the key of the tuple set aside writes a second entry that names the key of the tuple in use; the friend reads the identifier it knew, now naming the anchor of its tuple in use; all three devices read it as verified', { characters: h.text.length })
}

/** The person knows two friends. Can an identifier opened for the tuple with one be carried over to the tuple
 *  with the other? `merged`: after the person merged the two contacts. `wrong.anyRelationship`: the writing
 *  device does not ask whether the two tuples are of one relationship. */
export async function carriedOverToAnotherContact (W: World, o: { merged?: boolean, wrong?: { anyRelationship?: boolean } } = {}): Promise<Observed> {
  const P = await person(W), B = await other(W, 'Bea'), C = await other(W, 'Cem')
  await act(P.one, { act: 'found', name: 'Al' })
  const r = [...await meets(W, P.one, B), ...await meets(W, P.one, C, [B])]
  if (r.length) return open('a friend did not take the encounter: ' + r.join(', '))
  if (o.merged) {
    const cs = await P.one.e.h.contacts()
    const merged = await act(P.one, { act: 'merge', contacts: cs.map((c: any) => c.id) })
    if (merged.result?.ok !== true || (await P.one.e.h.contacts()).length !== 1) return open('the two contacts were not merged')
  }
  const ls = notedList(P.one)
  const [lb, lc] = [ls[0], ls[1]]
  if (ls.length !== 2 || lb === undefined || lc === undefined) return open(`the first device noted ${ls.length} tuples; two were expected`)
  const w = await openTuple(P.one, P.seed, lb.label)
  if (!w.ok) return open('could not open')
  const h = await handOver(P.one, P.seed, w.entry, lc.label, o.wrong)
  await sync(P.two, P.one); await sync(P.three, P.two)
  const verdicts = (await views(W, all(P))).map((k) => verdictsOf(k[lc.label]?.own))
  if (!h.ok) return h.why === 'the two tuples are not of one relationship' && verdicts.every((v) => v === 'nothing') ? no('the device does not write it: ' + h.why) : open('not written, for another reason: ' + h.why)
  if (verdicts.every((v) => v === 'refused: the two tuples were not of one relationship before the entry')) return no('written, and every device refuses it: the two tuples were not of one relationship before the entry')
  return verdicts.every((v) => v === 'verified') ? yes('an identifier of one contact is carried over to another contact and read as verified') : open('the devices do not agree: ' + verdicts.join(' / '))
}

/** Two devices carry the same identifier over, each before it hears of the other: two second entries of one log;
 *  and one of the two goes on with a third. Does everyone keep every log, read the identifier as in dispute
 *  (also from the second entry of the one and the third of the other alone, and not from one line alone), the
 *  same in either order, after being made anew, and when an old state is handed in again?
 *  `wrong.byDid`: one head per identifier is kept. `wrong.byLength`: only heads of one length are a dispute. */
export async function twoContinuationsStayApart (W: World, wrong: { byDid?: boolean, byLength?: boolean } = {}): Promise<Observed> {
  const m = await metTwice(W)
  if (typeof m === 'string') return open(m)
  const { P, B, first, second } = m
  const [aside, used] = first.state === 'set aside' ? [first, second] : [second, first]
  const w = await openTuple(P.one, P.seed, aside.label)
  if (!w.ok) return open('could not open')
  await sync(P.two, P.one); await sync(P.three, P.one)
  const start = copy(P.three.r)
  const a = await handOver(P.one, P.seed, w.entry, used.label), b = await handOver(P.two, P.seed, w.entry, used.label)
  if (!a.ok || !b.ok) return open('a device could not carry over')
  if (a.did !== b.did || a.text === b.text) return open('the two devices did not write two continuations of one identifier')
  const b3 = await handOver(P.two, P.seed, b.entry, aside.label)       // the second device goes on from its own head
  if (!b3.ok) return open('the second device could not go on from its own head: ' + b3.why)
  // a device of the person that has only the opening: from the one then the other, and the other way round
  const ends: Kept[] = []
  for (const order of [[P.one, P.two], [P.two, P.one]]) {
    const d = await anew(W, P.three, P.seed, start)
    await sync(d, order[0] as Device); await sync(d, order[1] as Device)
    ends.push(await keptOn(d))
  }
  if (!same(ends[0], ends[1])) return no('what a device of the person reads depends on the order it got the continuations in')
  await sync(P.three, P.two); await sync(P.three, P.one); await sync(P.one, P.three); await sync(P.two, P.three)
  const again = await anew(W, P.three, P.seed)
  const v = await views(W, [...all(P), again])
  if (!allSame([...v, ends[0]])) return no('the devices, or a device made anew, do not read the same')
  const own = allOf(v[0] as Kept, 'own')
  const whole = headsOf(own, wrong)[a.did]
  const twoOnly = headsOf(own.filter((c) => c.entry === a.entry || c.entry === b3.entry), wrong)[a.did]
  const oneLine = headsOf(own.filter((c) => c.entry !== a.entry), wrong)[a.did]
  // the other side: the opening, then the continuations in either order, then the opening and one of them again
  const friend: Array<Record<string, string[]>> = []
  for (const order of [[w, a, b, b3], [w, b, b3, a], [b3, a, w, b]]) {
    const h = new Heard()
    for (const x of [...order, w, order[1] as typeof w]) h.put(await friendReads(B.e, B.seed, x.text, W.now()), x.text)
    const restarted = await h.again()
    if (!same([h.view(), h.disputed()], [restarted.view(), restarted.disputed()])) return no('the other side does not come to the same from the texts it kept')
    friend.push({ ...h.view(), 'in dispute': h.disputed() })
  }
  if (!allSame(friend)) return no('what the other side keeps depends on the order')
  const say = (x: typeof whole): string => `${x?.heads.length ?? 0} head(s), in dispute ${x?.disputed ?? false}`
  // all kept logs; the second entry of the one and the third of the other alone; one line alone; the other side
  const reads = [say(whole), say(twoOnly), say(oneLine), `the other side: ${same(friend[0]!['in dispute'], [a.did])}`]
  if (!same(reads, ['2 head(s), in dispute true', '2 head(s), in dispute true', '1 head(s), in dispute false', 'the other side: true'])) return no(`the devices do not read two heads in dispute: ${reads.join(' / ')}`)
  const [tu, ta] = [await mirror(B, used), await mirror(B, aside)]
  if (tu === undefined || ta === undefined || friend[0]![tu.label]?.length !== 2 || friend[0]![ta.label]?.length !== 2) return open('the other side does not keep every log under the tuple its document names')
  return yes('one identifier, two logs that part after the first entry, of two and of three entries: every device, a device made anew, and the other side keep both by their full version ids, in any order, and read the identifier as in dispute; one line alone is no dispute; handing an old state in again changes nothing', { heads: 2 })
}

/** Two devices that have the same carry the same identifier over apart, each writing the entry at the time the
 *  log itself gives (the second after its last entry). Do both write the same entry, byte for byte, so that every
 *  device, a device made anew and the other side hold one line and read no dispute, in either order?
 *  `wrong.ownClock`: each device writes at its own clock. `wrong.friendBehind`: the other side's clock is ten
 *  minutes behind, and it reads nothing. */
export async function carriedOverApartOneLine (W: World, wrong: { ownClock?: boolean, friendBehind?: boolean } = {}): Promise<Observed> {
  const m = await metTwice(W)
  if (typeof m === 'string') return open(m)
  const { P, B, first, second } = m
  const [aside, used] = first.state === 'set aside' ? [first, second] : [second, first]
  const w = await openTuple(P.one, P.seed, aside.label)
  if (!w.ok) return open('could not open')
  await sync(P.two, P.one); await sync(P.three, P.one)
  const o = wrong.ownClock ? {} : { time: 'of the log' as const }
  const a = await handOver(P.one, P.seed, w.entry, used.label, {}, o), b = await handOver(P.two, P.seed, w.entry, used.label, {}, o)
  if (!a.ok || !b.ok) return open('a device could not carry over: ' + [a, b].map((x) => x.ok ? 'ok' : x.why).join(' / '))
  if (a.entry === b.entry) return open('the two devices wrote one entry in the person\'s log; two were expected, one of each')
  await sync(P.three, P.two); await sync(P.three, P.one); await sync(P.one, P.three); await sync(P.two, P.three)
  const again = await anew(W, P.three, P.seed)
  const v = await views(W, [...all(P), again])
  if (!allSame(v)) return open('the devices, or a device made anew, do not read the same')
  const own = allOf(v[0] as Kept, 'own')
  const kept = own.filter((c) => c.entry === a.entry || c.entry === b.entry)
  if (kept.length !== 2 || kept.some((c) => c.then !== 'verified')) return open('not both carryings over are verified: ' + verdictsOf(kept))
  const heads = headsOf(own)[a.did]
  // the other side: the opening and both texts, in either order. Every text has to be read; a text it refuses says
  // nothing of what it would keep
  const tu = await mirror(B, used)
  if (tu === undefined) return open('the other side holds no tuple that mirrors the one in use')
  const mine = await read(a.text, W.now())
  if (mine.kind !== 'read') return open('the device does not read what it wrote')
  const at = wrong.friendBehind ? new Date(W.now().getTime() - 600_000) : W.now()
  const friend: Array<Record<string, string[]>> = []
  for (const order of [[w, a, b], [b, a, w]]) {
    const h = new Heard()
    for (const x of order) {
      const fr = await friendReads(B.e, B.seed, x.text, at)
      if (!fr.ok) return open('the other side did not read a text: ' + fr.why)
      if (x !== w && (fr.versions !== 2 || fr.names !== tu.label || (a.text === b.text && fr.head !== mine.head))) return open('the other side read a carrying over as something else than two entries with the head written, for its tuple in use')
      h.put(fr, x.text)
    }
    // (by tuple, whichever was heard of first)
    friend.push({ ...Object.fromEntries(Object.entries(h.view()).sort(([x], [y]) => x < y ? -1 : 1)), 'in dispute': h.disputed() })
  }
  if (!allSame(friend)) return open('what the other side keeps depends on the order')
  // the times the two entries of the line name: the second is the second after the first
  const times = (fromJsonl(a.text) as any[]).map((x) => Date.parse(x.versionTime))
  const numbers = { heads: heads?.heads.length ?? 0, ms: (times[1] as number) - (times[0] as number) }
  const line = friend[0]![tu.label] ?? []
  const wroteSame = a.text === b.text
  if (!wroteSame || heads?.disputed !== false || heads.heads.length !== 1 || friend[0]!['in dispute']!.length !== 0) return no(`the two devices wrote ${wroteSame ? 'the same' : 'different'} entries; the devices read ${heads?.heads.length ?? 0} head(s), in dispute ${heads?.disputed ?? false}; the other side reads ${friend[0]!['in dispute']!.length} identifier(s) in dispute`, numbers)
  if (!same(line, [`${mine.did} ${mine.head}`])) return open('the other side does not keep the one line under its tuple in use')
  if (times.length !== 2 || numbers.ms !== 1000) return no(`the second entry is not written at the second after the first: ${numbers.ms} ms`, numbers)
  return yes('both devices wrote the same entry, byte for byte, at the second after the opening; every device, a device made anew and the other side hold one line of two entries and read no dispute, in either order', numbers)
}

/** The time the log gives may lie ahead of the device's own clock (the opening was written by a device whose clock
 *  was ahead). A device writes a carrying over only if it reads it at the time its entry names. `ahead`: how many
 *  seconds the opening lies ahead of the device's clock, which stands still. 299: the carrying over lies 300
 *  ahead and is read. 300: it lies 301 ahead; is it left unwritten, the stock as it was?
 *  `wrong.unchecked`: the device writes without reading. */
export async function carriedOverOnlyIfRead (W: World, ahead: number, wrong: { unchecked?: boolean } = {}): Promise<Observed> {
  const m = await metTwice(W)
  if (typeof m === 'string') return open(m)
  const { P, first, second } = m
  const [aside, used] = first.state === 'set aside' ? [first, second] : [second, first]
  const T = Math.ceil(P.one.clock() / 1000) * 1000
  P.one.clock = () => T
  const w = await openTuple(P.one, P.seed, aside.label, { second: secondOf(T + ahead * 1000) })
  if (!w.ok) return open('could not open')
  const opened = (await keptOn(P.one))[aside.label]?.own.find((c) => c.entry === w.entry)?.then
  if (opened !== 'verified') return open('the opening is not read on the device that wrote it: ' + opened)
  const before = JSON.stringify(P.one.r)
  const a = await handOver(P.one, P.seed, w.entry, used.label, wrong, { time: 'of the log' })
  const numbers = { ahead: ahead + 1 }
  if (!a.ok) return JSON.stringify(P.one.r) === before ? no(`not written: ${a.why}; the device's stock is as it was`, numbers) : open('not written, and the stock is not as it was')
  const then = (await keptOn(P.one))[used.label]?.own.find((c) => c.entry === a.entry)?.then
  return then === 'verified' ? yes('written, and read as verified by the device that wrote it', numbers) : open(`the device wrote an entry it does not read: ${then}`)
}

// ── 5b. What stood before an entry, not what stands now ──

/** During a second encounter there is a while in which the device holds two tuples in two relationships, before
 *  a document unites them. An identifier of the first tuple is carried over to the second three times: before
 *  that document (forced: a device that asks does not write it), beside it (by a device that has not got it),
 *  and after it. Is only the last verified, on every device and a device made anew, and does that stay so when
 *  the contact is removed afterwards? `wrong.byNow`: entries are read by what the device noted last;
 *  `wrong.byNowOnceRemoved`: only once the contact is removed. `wrong.neverAsks`: no device asks before it
 *  writes. `wrong.tooEarly`: the third is written before the uniting too. */
export async function carriedOverAroundTheUniting (W: World, wrong: { byNow?: boolean, neverAsks?: boolean, tooEarly?: boolean, byNowOnceRemoved?: boolean } = {}): Promise<Observed> {
  const m = await met(W)
  if (typeof m === 'string') return open(m)
  const { P, B } = m
  const l = one(P.one)
  if (l === undefined) return open('no tuple')
  const w = await openTuple(P.one, P.seed, l.label)
  if (!w.ok) return open('could not open')
  await sync(P.two, P.one); await sync(P.three, P.one)
  let asked: Written | undefined, before: Written | undefined, beside: Written | undefined, early: Written | undefined, to: string | undefined
  const refused = await meets(W, P.one, B, [], async () => {
    const ls = notedList(P.one)
    if (asked !== undefined || !w.ok || ls.length !== 2 || ls[0]!.rel === ls[1]!.rel || ls.some((x) => x.state !== 'in use')) return
    to = (ls.find((x) => x.label !== l.label) as Life).label
    asked = await handOver(P.one, P.seed, w.entry, to, wrong.neverAsks ? { anyRelationship: true } : {})
    before = await handOver(P.one, P.seed, w.entry, to, { anyRelationship: true })
    await sync(P.two, P.one)
    beside = await handOver(P.two, P.seed, w.entry, to, { anyRelationship: true })
    if (wrong.tooEarly) early = await handOver(P.two, P.seed, w.entry, to, { anyRelationship: true })
  })
  if (refused.length) return open('the friend did not take the second encounter')
  if (asked === undefined || before === undefined || beside === undefined || to === undefined) return open('the device never held two tuples in two relationships during the second encounter')
  if (asked.ok || asked.why !== 'the two tuples are not of one relationship') return open('a device that asks wrote the carrying over before the two tuples were of one relationship')
  if (!before.ok || !beside.ok) return open('the forced carrying over could not be written')
  await sync(P.one, P.two); await sync(P.two, P.one); await sync(P.three, P.one)
  const ls = notedList(P.three)
  if (ls.length !== 2 || ls[0]!.rel !== ls[1]!.rel) return open('after the second encounter the two tuples are not noted in one relationship')
  const after = early ?? await handOver(P.three, P.seed, w.entry, to)
  if (!after.ok) return open('after the uniting the carrying over could not be written: ' + after.why)
  // going on from the carrying over that was written too early: not written by a device that asks; forced, refused
  const on = await handOver(P.three, P.seed, before.entry, l.label)
  const forced = await handOver(P.three, P.seed, before.entry, l.label, { anyHead: true })
  if (on.ok || on.why !== 'the entry to go on from is not verified on this device' || !forced.ok) return open('a device went on from an entry it does not read as verified, or the forced going on could not be written')
  await sync(P.one, P.three); await sync(P.two, P.three)
  const NOT = 'refused: the two tuples were not of one relationship before the entry'
  const three = [before.entry, beside.entry, after.entry]
  const want = [`${three[0]} ${NOT}`, `${three[1]} ${NOT}`, `${three[2]} verified`].sort()
  const got = async (how: ReadWrong = wrong): Promise<string[][]> => (await Promise.all([...all(P), await anew(W, P.three, P.seed)].map((d) => keptOn(d, how)))).map((k) => (k[to as string]?.own ?? []).map((c) => `${c.entry} ${c.then}`).sort())
  const first = await got()
  if (first.some((x) => same(x, three.map((e) => e + ' verified').sort()))) return no('a carrying over written before, and one written beside, the uniting of the two tuples is read as verified once they are united')
  const back = (await Promise.all([...all(P), await anew(W, P.three, P.seed)].map((d) => keptOn(d, wrong)))).map((k) => k[l.label]?.own.find((c) => c.entry === forced.entry)?.then)
  if (!back.every((x) => x === 'refused: it goes on from an entry that is not verified')) return no('a log that goes on from a carrying over written too early is not refused on every device: ' + back[0])
  if (!first.every((x) => same(x, want))) return open('the devices do not read the three entries as expected: ' + first[0]!.map((x) => x.slice(x.indexOf(' ') + 1, x.indexOf(' ') + 12)).join(' / '))
  const gone = await act(P.two, { act: 'depart', contact: (await P.two.e.h.contacts())[0].id })
  if (gone.result?.ok !== true) return open('the contact could not be removed')
  await sync(P.one, P.two); await sync(P.three, P.two)
  if (!(await got(wrong.byNowOnceRemoved ? { byNow: true } : wrong)).every((x) => same(x, want))) return no('removing the contact afterwards changes how the three entries are read')
  const departed = devices(P.two.r).replay.find((e) => (e.body as any).act === 'depart')?.id
  const now = (await views(W, [...all(P), await anew(W, P.three, P.seed)])).map((k) => `${k[to as string]?.now} ${k[to as string]?.at === departed}`)
  return now.every((x) => x === 'removed true') ? yes('carried over before the uniting and beside it: refused, and it stays refused; after it: verified; the same on every device and a device made anew; removing the contact afterwards changes only what the tuple is now') : open('after the removal not every device reads the tuple as removed, by the entry that removed it: ' + now.join(' / '))
}

/** An identifier is carried over a second time, from the head of the first carrying over, to a third tuple of the
 *  relationship. Does the key that may write (the one the identifier was opened with) write it, does everyone
 *  read one line of three entries, and is carrying over to the tuple it is at not written?
 *  `wrong.signAt`: the key of the tuple the identifier is at writes it. `wrong.toItself`: the device does not
 *  ask whether the identifier is at the tuple already. `wrong.apart`: the first device carries it over once more
 *  too, before it hears of the second. */
export async function carriedOverAgain (W: World, wrong: { signAt?: boolean, toItself?: boolean, apart?: boolean } = {}): Promise<Observed> {
  const m = await metTwice(W)
  if (typeof m === 'string') return open(m)
  const { P, B, first, second } = m
  if ((await meets(W, P.one, B)).length) return open('the friend did not take the third encounter')
  await sync(P.two, P.one); await sync(P.three, P.two)
  const ls = notedList(P.one)
  const third = ls.find((x) => x.label !== first.label && x.label !== second.label)
  if (ls.length !== 3 || third === undefined || new Set(ls.map((x) => x.rel)).size !== 1 || ls.some((x) => x.state === 'removed')) return open(`after the third encounter the device notes ${ls.length} tuples; three of one relationship were expected`)
  const w = await openTuple(P.one, P.seed, first.label)
  const h1 = w.ok ? await handOver(P.one, P.seed, w.entry, second.label) : w
  if (!w.ok || !h1.ok) return open('could not open and carry over once')
  await sync(P.two, P.one)
  const self = await handOver(P.two, P.seed, h1.entry, second.label, wrong.toItself ? { toItself: true } : {})
  if (self.ok || self.why !== 'the identifier is at that tuple already') return open('carrying over to the tuple the identifier is at was written, or not written for another reason')
  const h2 = await handOver(P.two, P.seed, h1.entry, third.label, wrong.signAt ? { signAt: true } : {})
  if (wrong.apart && !(await handOver(P.one, P.seed, h1.entry, third.label)).ok) return open('the first device could not carry over apart')
  if (!h2.ok) return h2.why.startsWith('refused') ? no('the second carrying over is refused where it is written: ' + h2.why) : open('the second carrying over could not be written: ' + h2.why)
  const tb = await mirror(B, third)
  const got = await friendReads(B.e, B.seed, h2.text, W.now())
  if (!got.ok || tb === undefined || got.names !== tb.label || got.did !== w.did || got.versions !== 3) return open('the friend does not read the third entry of the identifier, naming the anchor of its third tuple')
  await sync(P.one, P.two); await sync(P.three, P.one); await sync(P.two, P.one)
  const v = await views(W, all(P))
  const c = v[0]![third.label]?.own ?? []
  if (!allSame(v) || c.length !== (wrong.apart ? 2 : 1) || c.some((x) => x.then !== 'verified' || x.versions !== 3)) return open('not every device reads the third entry as verified: ' + verdictsOf(c))
  const heads = headsOf(allOf(v[0] as Kept, 'own'))[w.did]
  if (heads === undefined || heads.heads.length !== 1 || heads.disputed) return no('one line of three entries is read as more than one head, or as in dispute')
  return yes('the key the identifier was opened with writes the third entry too; the friend reads it, naming the anchor of its third tuple; every device reads one line of three entries, one head, no dispute; carrying over to the tuple the identifier is at is not written')
}

// ── 6. The contact is removed, and a device that was away comes back ──

/** Both sides opened, and one device held down a log of the person for the wrong side (refused). The third
 *  device is away. The person removes the contact on the second device. The third device, not knowing, opens
 *  once more, and comes back. Does every device, and a device made anew from the log after the removal, read
 *  the same: the tuple removed and by which entry, everything verified as before, the refused entry still
 *  refused? `wrong.notRemoved`: the contact is not removed. `wrong.anotherEntry`: the run expects the tuple
 *  to be read as removed by another entry than the one that removed it. */
export async function removedContactLeavesTheRecord (W: World, wrong: { notRemoved?: boolean, anotherEntry?: boolean } = {}): Promise<Observed> {
  const m = await met(W)
  if (typeof m === 'string') return open(m)
  const { P, B } = m
  const l = one(P.one)
  const tb = l === undefined ? undefined : await mirror(B, l)
  if (l === undefined || tb === undefined) return open('no tuple')
  const w = await openTuple(P.one, P.seed, l.label)
  const h = await hear(P.one, l.label, await friendOpens(W, B, tb.label))
  const bad = w.ok ? await hear(P.one, l.label, w.text) : w            // the person's own log, held down as the friend's
  if (!w.ok || !h.ok || !bad.ok) return open('could not open or hear')
  await sync(P.two, P.one); await sync(P.three, P.one)
  const before = (await keptOn(P.one))[l.label]
  const peerBefore = before?.peer.map((c) => c.then).sort()
  if (!same(peerBefore, ['refused: not opened by the anchor of the tuple the entry names', 'verified'])) return open('before the removal the two logs held down as the friend\'s are not read as one verified and one refused')
  const gone = wrong.notRemoved ? undefined : await act(P.two, { act: 'depart', contact: (await P.two.e.h.contacts())[0].id })
  if (gone !== undefined && gone.result?.ok !== true) return open('the contact could not be removed: ' + gone.result?.code)
  const departed = wrong.anotherEntry ? l.formed : devices(P.two.r).replay.find((e) => (e.body as any).act === 'depart')?.id
  await sync(P.one, P.two)
  const late = await openTuple(P.three, P.seed, l.label)
  if (!late.ok) return open('the device that was away could not open: ' + late.why)
  await sync(P.three, P.two); await sync(P.one, P.three); await sync(P.two, P.three)
  const holding = await Promise.all(all(P).map((d) => tuplesOf(d.e, P.seed)))
  if (holding.some((x) => x.length !== 0)) return open(`a holder still holds the tuple: ${holding.map((x) => x.length).join(' / ')}`)
  const again = await anew(W, P.one, P.seed)             // has the whole log from the start: the removal was in it before it noted anything
  const v = await views(W, [...all(P), again])
  if (!allSame(v)) return no('the devices, or a device made anew, do not read the same after the device came back')
  const of = v[0]![l.label]
  if (of === undefined || of.now !== (wrong.notRemoved ? 'in use' : 'removed') || of.at !== (wrong.notRemoved ? l.formed : departed)) return no('the kept entries are not read as those of a tuple that was removed, with the entry that removed it')
  if (!same(verifiedDids(of.own), [w.did, late.did].sort())) return no('the person\'s own openings are not all verified: ' + verdictsOf(of.own))
  if (!same(of.peer.map((c) => c.then).sort(), peerBefore)) return no('the logs held down as the friend\'s are not read as before the removal: ' + verdictsOf(of.peer))
  return yes('no holder holds the tuple; every device and a device made anew read the same: the tuple removed, and by which entry; both own openings and the friend\'s verified against the anchors noted when the tuple was formed; the log held down for the wrong side still refused')
}

// ── 6b. A device that is behind ──

/** The person meets a friend a second time and removes the contact. A device made anew from that log lacks the
 *  content of one document of the second encounter, so it stops there. Does it say that it is not whole, and say
 *  nothing of what the tuple is now, while it still reads what was written before as verified; and once the
 *  content is here, does it read what the other devices read? `wrong.noStanding`: it does not ask whether it is
 *  whole. `wrong.contentHere`: the content is not missing. */
export async function behindIsTold (W: World, wrong: { noStanding?: boolean, contentHere?: boolean } = {}): Promise<Observed> {
  const m = await met(W)
  if (typeof m === 'string') return open(m)
  const { P, B } = m
  const l = one(P.one)
  if (l === undefined) return open('no tuple')
  const w = await openTuple(P.one, P.seed, l.label)
  if (!w.ok) return open('could not open')
  const mark = devices(P.one.r).replay.length
  if ((await meets(W, P.one, B)).length) return open('the friend did not take the second encounter')
  const gone = await act(P.one, { act: 'depart', contact: (await P.one.e.h.contacts())[0].id })
  if (gone.result?.ok !== true) return open('the contact could not be removed')
  const full = (await keptOn(P.one))[l.label]
  if (full?.now !== 'removed' || !standing(P.one).whole) return open('the device that did it all does not read the tuple as removed')
  const r = copy(P.one.r)
  const doc = devices(r).replay.slice(mark).find((e) => e.kind === 'took')
  if (doc === undefined) return open('the second encounter took in no document')
  if (!wrong.contentHere) delete r.contents[doc.content[0] as string]
  const d = await anew(W, P.three, P.seed, r)
  const s = standing(d)
  const of = (await keptOn(d, wrong))[l.label]
  if (s.whole || s.open.length === 0) return open('the device made anew is whole although a content is missing')
  if (notedList(d).every((x) => x.state === 'removed')) return open('the device that is behind noted the removal all the same')
  if (of === undefined || !same(of.own.map((c) => c.then), ['verified'])) return open('the device that is behind does not read the opening, written before the gap, as verified')
  if (!of.now.startsWith('not judged')) return no(`the device that is behind says of a tuple that was removed: ${of.now}`)
  await sync(d, P.one)
  return standing(d).whole && same(await keptOn(d), await keptOn(P.one)) ? yes('the device that is behind says that it is not whole and says nothing of what the tuple is now; what was written before the gap it reads as verified; once the content is here it reads what the other devices read', { notApplied: s.open.length }) : open('once the content is here the device does not read what the others read')
}

// ── 7. Two contacts are merged ──

/** The person met two friends, both tuples have identifiers of both sides, and the person merges the two contacts
 *  on the second device. Do all devices note both tuples as before, each still in its own relationship, and read
 *  everything kept exactly as before? `wrong.meetAgain`: after merging, the person meets one of the two again. */
export async function mergedContactsKeepTheirTuples (W: World, wrong: { meetAgain?: boolean } = {}): Promise<Observed> {
  const P = await person(W), B = await other(W, 'Bea'), C = await other(W, 'Cem')
  await act(P.one, { act: 'found', name: 'Al' })
  const r = [...await meets(W, P.one, B), ...await meets(W, P.one, C, [B])]
  if (r.length) return open('a friend did not take the encounter: ' + r.join(', '))
  const ls = notedList(P.one)
  if (ls.length !== 2 || ls[0]!.rel === ls[1]!.rel) return open(`the first device noted ${ls.length} tuples; two in two relationships were expected`)
  for (const l of ls) {
    const w = await openTuple(P.one, P.seed, l.label)
    let text: string | undefined
    for (const X of [B, C]) { const tx = await mirror(X, l); if (tx) text = await friendOpens(W, X, tx.label) }
    if (!w.ok || text === undefined || !(await hear(P.one, l.label, text)).ok) return open('could not open or hear')
  }
  await sync(P.two, P.one); await sync(P.three, P.one)
  const before = { noted: copy(notedList(P.one)), kept: await keptOn(P.one) }
  const cs = await P.two.e.h.contacts()
  if (cs.length !== 2) return open(`the second device holds ${cs.length} contacts; two were expected`)
  const merged = await act(P.two, { act: 'merge', contacts: cs.map((c: any) => c.id) })
  if (merged.result?.ok !== true) return open('the library did not merge: ' + merged.result?.code)
  if (wrong.meetAgain && (await meets(W, P.two, B, [C])).length) return open('the friend did not take the second encounter')
  await sync(P.one, P.two); await sync(P.three, P.two)
  const contacts = await Promise.all(all(P).map((d) => d.e.h.contacts()))
  if (contacts.some((c) => c.length !== 1)) return open(`not every device holds one contact after merging: ${contacts.map((c) => c.length).join(' / ')}`)
  if (!all(P).every((d) => same(notedList(d), before.noted))) return no('after merging, the devices do not all note the two tuples as they were')
  const v = await views(W, all(P))
  return allSame(v) && same(v[0], before.kept) ? yes('one contact on every device; both tuples are noted as before, each in its own relationship, and every kept entry is read as before the merge, the same on all three') : no('after merging, not every kept entry is read as before')
}

// ── 8. A mediator's declaration, filed under the counterpart's anchor ──

/** a holder over a store that is there already (the person's seed, the platform's entropy) */
async function holderOver (lib: Library, store: any, seed: number): Promise<any> {
  const state = (await store.read()).state
  let lineage: any
  const real = (): any => (lineage ??= lib.memoryLog(state.register.community.genesis))
  const log = { head: async () => real().head(), at: async (g: number) => real().at(g), append: async (e: any, o: any) => real().append(e, o) }
  return lib.createHolder({ store, keys: keysOf(lib, seed), entropy: lib.randomEntropy(), log }, { modules: [], invariants: true })
}

/** A mediator the person knows introduces someone; the library files the mediator's declaration under the
 *  mediator's anchor and reads it under the counterpart anchor of the tuple when the person answers. With the
 *  identifiers of both sides kept beside the tuple: does the answer still go out? Asked of a new holder over a
 *  copy of the store of a device that only applied the log, so that the wrong runs differ in one thing.
 *  `wrong.replace`: in that copy the identifier stands in the tuple in the anchor's place.
 *  `wrong.replace === 'and move the filing'`: and the declaration is filed under the identifier, no longer under
 *  the anchor (to show that the refusal is that one reading; no way to move a stock is meant by it). */
export async function mediatorDeclarationStillFound (W: World, wrong: { replace?: boolean | 'and move the filing' } = {}): Promise<Observed> {
  const P = await person(W), M = await other(W, 'Med'), T = await other(W, 'Tee')
  await act(P.one, { act: 'found', name: 'Al' })
  if ((await meets(W, P.one, M)).length) return open('the mediator did not take the encounter')
  await meetPlain(W, T, M)
  const cs = await M.e.h.contacts()
  const [p, t] = [cs.find((c: any) => c.displayName === 'Al'), cs.find((c: any) => c.displayName === 'Tee')]
  if (!p || !t) return open('the mediator does not hold both contacts')
  const intro = await M.e.h.introduce(p.id, t.id, { when: W.tick(), actId: 'introduce', label: 'Tee' })
  if (intro.ok !== true) return open('the mediator could not introduce: ' + intro.code)
  // what the mediator sends is for the person or for the target: the target is tried first
  let fromM: any[] = intro.outbound
  for (let round = 0; round < 30 && fromM.length; round++) {
    const toM: any[] = []
    for (const o of fromM) {
      const got = await T.e.h.receive(o.envelope, W.tick())
      if (got.disposition === 'failed') toM.push(...(await take(P.one, o.envelope, o.type)).outbound); else toM.push(...(got.outbound ?? []))
    }
    toM.push(...(await T.e.h.resume(W.tick())).outbound)
    fromM = []
    for (const o of toM) fromM.push(...((await M.e.h.receive(o.envelope, W.tick())).outbound ?? []))
    fromM.push(...(await M.e.h.resume(W.tick())).outbound)
  }
  const l = one(P.one)
  const tm = l === undefined ? undefined : await mirror(M, l)
  if (l === undefined || tm === undefined) return open('no tuple between the person and the mediator')
  const w = await openTuple(P.one, P.seed, l.label)
  const h = await hear(P.one, l.label, await friendOpens(W, M, tm.label))
  if (!w.ok || !h.ok) return open('could not open or hear')
  await sync(P.two, P.one)
  const kept = (await keptOn(P.two))[l.label]
  const peerDid = kept?.peer[0]?.then === 'verified' ? kept.peer[0].did : null
  if (peerDid === null || !same(verifiedDids(kept!.own), [w.did])) return open('the second device does not hold both identifiers as verified')
  const state = copy(((await P.two.e.store.read()) as any).state)
  const filed = Object.keys(state.encounter?.declarations ?? {})
  if (filed.length !== 1 || !filed[0]!.startsWith(l.peer + ' ')) return open('the second device holds no declaration filed under the mediator\'s anchor')
  const prompt = (await P.two.e.h.prompts()).find((x: any) => x.kind === 'introduction')
  if (prompt === undefined) return open('the second device is not asked about the introduction')
  if (wrong.replace) {
    for (const r of Object.values(state.relationships as Record<string, any>)) for (const x of r.tuples) if (x.counterpartAnchor === l.peer) x.counterpartAnchor = peerDid
    if (wrong.replace === 'and move the filing') { const k = filed[0] as string; state.encounter.declarations = { [peerDid + k.slice(l.peer.length)]: state.encounter.declarations[k] } }
  }
  let r: any
  try {
    const store = new W.lib.InMemoryStore()
    await store.commit(null, state)
    r = await (await holderOver(W.lib, store, P.seed)).decide(prompt.id, 'accept', { when: W.tick(), actId: 'answer' })
  } catch (e) { return open('the library does not run on this store: ' + (e instanceof Error ? e.message : String(e)).slice(0, 140)) }
  const sent = r?.ok === true && (r.outbound ?? []).some((o: any) => short(o.type) === 'introduction-request/0.1')
  if (sent) return yes(wrong.replace ? 'the answer goes out also with the identifier in the anchor\'s place' : 'with both identifiers kept beside the tuple, a new holder over the store of a device that only applied the log answers the introduction, and the request goes out')
  return r?.ok === false ? no(`the answer does not go out: ${r.code}`) : open('the library accepted the answer and sent no request')
}

// ── 9. Who gets the kept entries ──

/** Does a key the person did not admit get a kept entry, or its content when it asks for it by its name?
 *  `wrong.noGate`: nobody asks who it is. */
export async function keptStaysWithTheDevices (W: World, wrong: { noGate?: boolean } = {}): Promise<Observed> {
  const m = await met(W)
  if (typeof m === 'string') return open(m)
  const { P } = m
  const l = one(P.one)
  if (l === undefined) return open('no tuple')
  const w = await openTuple(P.one, P.seed, l.label)
  if (!w.ok) return open('could not open')
  const party = wrong.noGate ? undefined : { as: 'stranger', gate: mayServe }
  // asked for the entries
  const fresh: Replica = replica(P.one.r.accepted[P.one.r.log] as Entry)
  catchUp(fresh, P.one.r, 50, [], party)
  const entries = Object.values(fresh.accepted).filter((e) => e.kind === 'opened').length
  // asked for the content by its name: a replica that has the entries (however it came by them) and no content
  const knows: Replica = { ...copy(P.one.r), contents: {} }
  const contents = fetchContents(knows, P.one.r, party)
  const hasIt = typeof knows.contents[(P.one.r.accepted[w.entry] as Entry).content[0] as string] === 'string'
  // (the same asked by an admitted device, so that "none" is not for want of anything to give)
  const dev: Replica = { ...copy(P.one.r), contents: {} }
  fetchContents(dev, P.one.r, { as: 'dev-3', gate: mayServe })
  if (dev.contents[(P.one.r.accepted[w.entry] as Entry).content[0] as string] !== w.text) return open('an admitted device does not get the identifier\'s log either')
  if (entries === 0 && contents === 0 && !hasIt) return yes('a key the person did not admit gets no kept entry, and not the identifier\'s log when it asks for it by its name')
  return no(`a key the person did not admit got ${entries} kept entries and ${contents} contents, the identifier's log ${hasIt ? 'among them' : 'not among them'}`)
}

export { observe }

// ── 10. Decisions ──

/** Two openings for one tuple, on every device. In four runs over the same kept entries, a device takes the
 *  one, takes the other, leaves the matter open, or decides nothing. Then, in either order, a late opening of a
 *  device that was away arrives and the contact is removed, and a device is made anew from that log. Do the kept
 *  entries read the same in all runs, and do the four runs still differ in what was decided, the same in either
 *  order? `wrong.claimsOnly`: only the kept entries are looked at. `wrong.oneOrderShort`: in one order the
 *  late opening never arrives. */
export async function sameEvidenceOtherDecisions (W: World, wrong: { claimsOnly?: boolean, oneOrderShort?: boolean } = {}): Promise<Observed> {
  const m = await met(W)
  if (typeof m === 'string') return open(m)
  const { P } = m
  const l = one(P.one)
  if (l === undefined) return open('no tuple')
  const a = await openTuple(P.one, P.seed, l.label), b = await openTuple(P.two, P.seed, l.label)
  if (!a.ok || !b.ok || a.did === b.did) return open('the two devices did not write two identifiers')
  await sync(P.one, P.two); await sync(P.two, P.one); await sync(P.three, P.one)
  const base = copy(P.one.r)
  const away = await anew(W, P.three, P.seed, copy(base))
  const late = await openTuple(away, P.seed, l.label)
  if (!late.ok) return open('the device that was away could not open')
  const headOf = async (entry: string): Promise<string> => { const c = (await keptOn(P.one))[l.label]?.own.find((x) => x.entry === entry); return `taken ${c?.did} ${c?.head}` }
  const pictures: Array<{ claims: string[], said: string }> = []
  for (const choice of ['the one', 'the other', 'open', 'nothing'] as const) {
    const d1 = await anew(W, P.one, P.seed, copy(base))
    const made = choice === 'nothing' ? undefined : await settle(d1, 'own', l.label, choice === 'open' ? {} : { take: choice === 'the one' ? a.entry : b.entry })
    if (made !== undefined && !made.ok) return open('the decision could not be held down: ' + made.why)
    const d2 = await anew(W, P.two, P.seed, copy(base))
    await sync(d2, d1)
    const gone = await act(d2, { act: 'depart', contact: (await d2.e.h.contacts())[0].id })
    if (gone.result?.ok !== true) return open('the contact could not be removed')
    const two: string[] = []
    for (const order of [[d2, away], [away, d2]]) {
      const d3 = await anew(W, P.three, P.seed, copy(base))
      await sync(d3, order[0] as Device)
      if (!(wrong.oneOrderShort && order[1] === away)) await sync(d3, order[1] as Device)
      const again = await anew(W, P.three, P.seed, d3.r)
      const k = (await keptOn(again))[l.label]
      const mt = (await settledOn(again))[matter('own', l.label, l.formed)]
      if (k?.now !== 'removed') return open('the device made anew does not read the tuple as removed')
      if (mt !== undefined && (mt.decisions.length !== 1 || mt.decisions[0]!.entry !== (made as Written & { ok: true }).entry || !same(mt.unseen, wrong.oneOrderShort && order[1] === away ? [] : [late.entry]))) return open('the device made anew does not read the one decision, with the late opening as come after it')
      two.push(JSON.stringify({ claims: k.own.map((c) => `${c.entry} ${c.then}`), said: wrong.claimsOnly ? '' : mt === undefined ? 'nothing decided' : mt.outcome }))
    }
    if (two[0] !== two[1]) return no('what the device made anew reads depends on the order the decision and the late opening came in')
    pictures.push(JSON.parse(two[0] as string))
  }
  if (!allSame(pictures.map((p) => p.claims)) || pictures[0]!.claims.length !== 3 || pictures[0]!.claims.some((c) => !c.endsWith(' verified'))) return open('the kept entries do not read the same, three verified openings, in all four runs')
  const said = pictures.map((p) => p.said)
  if (new Set(said).size !== 4) return no(`over the same kept entries, the four runs cannot be told apart: ${new Set(said).size} of 4 differ`)
  return same(said, [await headOf(a.entry), await headOf(b.entry), 'open', 'nothing decided']) ? yes('the kept entries read the same in all four runs; what was decided is read from the decision alone: the one taken, the other taken, left open, nothing decided; the same in either order, after the removal, on a device made anew, with the late opening noted as come after the decision') : open('the four runs differ, but not as decided: ' + said.map((x) => x.slice(0, 12)).join(' / '))
}

/** Two devices each take another of two identifiers of one tuple, before they hear of each other. Does every
 *  device read the matter as in dispute, in either order; and after one device, having both, takes the other
 *  and names the decision it replaces: as taken, on every device and a device made anew?
 *  `wrong.byDid`: a dispute is looked for only among decisions on one identifier. `wrong.namesNothing`: the
 *  later decision names nothing it replaces. */
export async function twoDecisionsStayApart (W: World, wrong: { byDid?: boolean, namesNothing?: boolean } = {}): Promise<Observed> {
  const m = await met(W)
  if (typeof m === 'string') return open(m)
  const { P } = m
  const l = one(P.one)
  if (l === undefined) return open('no tuple')
  const a = await openTuple(P.one, P.seed, l.label), b = await openTuple(P.two, P.seed, l.label)
  if (!a.ok || !b.ok || a.did === b.did) return open('the two devices did not write two identifiers')
  await sync(P.one, P.two); await sync(P.two, P.one); await sync(P.three, P.one)
  const start = copy(P.three.r)
  const da = await settle(P.one, 'own', l.label, { take: a.entry }), db = await settle(P.two, 'own', l.label, { take: b.entry })
  if (!da.ok || !db.ok) return open('a decision could not be held down')
  const name = matter('own', l.label, l.formed)
  const ends: Array<Matter | undefined> = []
  for (const order of [[P.one, P.two], [P.two, P.one]]) {
    const d = await anew(W, P.three, P.seed, start)
    await sync(d, order[0] as Device); await sync(d, order[1] as Device)
    ends.push((await settledOn(d, wrong))[name])
  }
  if (!same(ends[0], ends[1])) return no('what a device reads of the two decisions depends on the order')
  if (ends[0] === undefined || !same(ends[0].standing, [da.entry, db.entry].sort())) return open('the device does not read both decisions as standing')
  if (ends[0].outcome !== 'in dispute') return no(`two devices took two identifiers for the one tuple, and a device reads the matter as: ${ends[0].outcome.slice(0, 5)}`)
  await sync(P.one, P.two)
  const fix = await settle(P.one, 'own', l.label, { take: b.entry, replaces: wrong.namesNothing ? [] : [da.entry] })
  if (!fix.ok) return open('the later decision could not be held down: ' + fix.why)
  await sync(P.three, P.two); await sync(P.three, P.one); await sync(P.two, P.three)
  const v = await Promise.all([...all(P), await anew(W, P.three, P.seed)].map(async (d) => (await settledOn(d, wrong))[name]))
  if (!allSame(v) || v[0] === undefined) return no('the devices, or a device made anew, do not read the same of the decisions')
  if (v[0].outcome === 'in dispute') return no('after the later decision the matter is still read as in dispute')
  return same(v[0].standing, [db.entry, fix.entry].sort()) && v[0].outcome === `taken ${b.did} ${(await keptOn(P.one))[l.label]?.own.find((c) => c.entry === b.entry)?.head}` && v[0].decisions.length === 3 ? yes('two decisions for two identifiers of one tuple are read as in dispute, in either order; after a decision that names the one it replaces, every device and a device made anew read the other as taken; all three decisions stay') : open('the matter is not read as the other taken: ' + v[0].outcome.slice(0, 12))
}

