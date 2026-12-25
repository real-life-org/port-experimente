// An encounter on several devices of one person, with real holders of the
// published library (log-foundation/ENCOUNTER.md; `rltp-context` =
// @real-life/trust-protocol 0.51.0), on the foundation, the exchange and the
// rule set of devices.
//
// The question: can a second device of a person come to hold the same
// relationship as the first WITHOUT a copy of the first one's holder state?
//
// The way tried here: the person's log carries what the person did (`act`:
// found, show, scan, decide; each with a seed and a time) and what a device
// took in (`took`: the envelope as the entry's content, with the time). Every
// device, the acting one included, applies an entry by the same routine: it
// runs the library's own act, under the entry's seed (the library's entropy
// is a port), at the entry's time, with the entry's id as the act id; then
// it lets the library issue what follows, under a seed derived from the
// entry's id. What a device would send for another device's entry stays in
// the house.
//
// Nothing of the library is changed, and nothing is written into a holder's
// store from outside.
import { createHash, randomBytes } from 'node:crypto'
import { createHolder, randomEntropy, seedKeys } from 'rltp-context'
import { InMemoryStore, memoryLog } from 'rltp-context/testing'
import { contentId, copy, has, order, takeContent, write, type Entry, type Replica } from './graph'
import { devices } from './rules'

/* eslint-disable @typescript-eslint/no-explicit-any */

/** The library's entropy for one act: every value is derived from a seed, the purpose and a running number. */
function streamOf (seed: string): any {
  const n = new Map<string, number>()
  const draw = (purpose: string, len: number): Uint8Array => {
    const i = n.get(purpose) ?? 0; n.set(purpose, i + 1)
    const out = new Uint8Array(len)
    for (let off = 0, block = 0; off < len; block++) {
      const h = createHash('sha256').update(`${seed}|${purpose}|${i}|${block}`).digest()
      out.set(h.subarray(0, Math.min(h.length, len - off)), off); off += h.length
    }
    return out
  }
  return {
    bytes: draw,
    id: (purpose: string): string => {
      const b = draw(purpose, 16); b[6] = ((b[6] as number) & 0x0f) | 0x40; b[8] = ((b[8] as number) & 0x3f) | 0x80
      const x = Buffer.from(b).toString('hex')
      return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20)}`
    },
  }
}
export const short = (type: string): string => type.slice(type.lastIndexOf('/spec/') + 6)

/** What the bench can be made to do wrong, each to show what then breaks. */
export interface Wrong {
  ownEntropy?: boolean
  ownTime?: boolean
  skipActs?: boolean
  /** applies every entry of the two kinds, also one the rule set gives no effect (to show that no entry, whatever
   *  it holds, stops the line) */
  anyForm?: boolean
  /** the device goes on with the holder it has when an entry it ran has fallen */
  keepFallen?: boolean
  /** leaves out the entries this picks: they count as applied and are not run */
  skip?: (e: Entry) => boolean
}

/** A real holder of the library over an own, empty store, with the seed of a person. Its entropy can be put under
 *  a seed for the length of one call. `log`: the lineage log of the person's community, this holder's own replica
 *  of it, there once the community is founded. */
export interface Engine { h: any, store: InMemoryStore, under: <T>(seed: string, run: () => Promise<T>) => Promise<T>, read: () => Promise<any>, lib: Library }
/** The library a holder is made of: the published one this bench was written against, or a later version handed
 *  in (KEEPS.md runs both). */
export interface Library { version: string, createHolder: any, randomEntropy: any, seedKeys: any, InMemoryStore: any, memoryLog: any }
export const LIBRARY: Library = { version: '0.51.0', createHolder, randomEntropy, seedKeys, InMemoryStore, memoryLog }
export async function engine (personSeed: number, lib: Library = LIBRARY): Promise<Engine> {
  const { createHolder, randomEntropy, seedKeys, InMemoryStore, memoryLog } = lib
  const store = new InMemoryStore()
  const platform = randomEntropy()
  let current: any = platform
  const entropy = { bytes: (p: any, len: number) => current.bytes(p, len), id: (p: any) => current.id(p) }
  const read = async (): Promise<any> => ((await store.read()) as any).state
  let lineage: any
  const real = async (): Promise<any> => (lineage ??= memoryLog((await read()).register.community.genesis))
  const log = { head: async () => (await real()).head(), at: async (g: number) => (await real()).at(g), append: async (e: any, o: any) => (await real()).append(e, o) }
  const h = await createHolder({ store, keys: seedKeys(new Uint8Array(64).fill(personSeed)), entropy, log } as any, { modules: [], invariants: true } as any)
  const under = async <T>(s: string, run: () => Promise<T>): Promise<T> => { current = streamOf(s); try { return await run() } finally { current = platform } }
  return { h, store, under, read, lib }
}

export type Act =
  | { act: 'found', name: string }
  | { act: 'show', name: string }
  | { act: 'scan', card: unknown, name: string }
  | { act: 'decide', prompt: string, choice: 'accept' | 'decline' }
  | { act: 'message', contact: string, text: string }
  | { act: 'depart', contact: string }
  | { act: 'merge', contacts: string[] }

/** One device of a person: its key in the person's log, its replica of that log, its own holder, and what is the
 *  device's own: which entries it has applied, what the library returned for each, and what it would have sent
 *  for an entry of another device and keeps in the house. */
export interface Device {
  key: string
  r: Replica
  e: Engine
  /** the person's seed: a holder is made of it, and made again when the device starts its holder over */
  seed: number
  /** how often the device started its holder over, because an entry it had run counts no more */
  restarted: number
  /** called when the device starts its holder over: what was noted of the old holder is void */
  over?: () => void
  applied: string[]
  /** the entries the device had run before it started its holder over: what running them again makes goes out to
   *  nobody (kept across calls and across further starts) */
  history?: Set<string>
  results: Record<string, any>
  withheld: any[]
  /** the entry that stops the line: its content has not come over yet (undefined: nothing waits) */
  waits?: string
  /** what went out from this device: the documents that are its to send */
  sent: any[]
  /** whose a document is to send, by its envelope: this device's (true) or another's (false). Decided where the
   *  document first appears, by who wrote the entry it follows from, and kept: when the library offers the document
   *  again (it does, while no receipt has come), it goes the same way. The device's own, and it must last. */
  mine: Map<string, boolean>
  clock: () => number
  /** the device starts its holder over also where an entry that came later stands before one it has run, so that
   *  its holder is always the log run in its order (tried in ENCOUNTER.md, "Two devices act apart") */
  inOrder?: boolean
  /** what the library draws while it takes a document in comes from the document and a secret of the person (here
   *  the person's seed), not from the entry: two devices that take the same document in at the same time then make
   *  the same acknowledgement (tried in ENCOUNTER.md, "Two devices acknowledge one document") */
  fromDocument?: boolean
  /** called after every entry the device applied (KEEPS.md: what a device notes of its tuples as the log goes) */
  seen?: (e: Entry) => Promise<void>
}
export async function device (key: string, r: Replica, personSeed: number, clock: () => number, lib: Library = LIBRARY): Promise<Device> {
  return { key, r, e: await engine(personSeed, lib), seed: personSeed, restarted: 0, applied: [], results: {}, withheld: [], sent: [], mine: new Map(), clock }
}

/** Runs one entry on a device's holder: the act or the taking, then what the library issues by itself. */
export async function run (d: Device, e: Entry, wrong: Wrong): Promise<any[]> {
  // (read so that no body, whatever it is, makes this routine itself throw)
  const b = (typeof e.body === 'object' && e.body !== null ? e.body : {}) as any
  const when = wrong.ownTime ? d.clock() : b.when
  const o = { when, actId: e.id }
  const seeded = <T>(seed: string, f: () => Promise<T>): Promise<T> => (wrong.ownEntropy ? f() : d.e.under(seed, f))
  let r: any
  try {
    if (e.kind === 'took') {
      // (a content that is no envelope is a document the library would not take, not an error of the device)
      let envelope: unknown
      try { envelope = JSON.parse(d.r.contents[e.content[0] as string] as string) } catch { envelope = undefined }
      r = envelope === undefined ? { disposition: 'failed', reason: 'not an envelope' } : await seeded('took|' + (d.fromDocument === true ? createHash('sha256').update(`${d.seed}|${e.content[0] as string}`).digest('hex') : e.id), () => d.e.h.receive(envelope, when))
    } else if (b.act === 'found') r = await seeded(b.seed, () => d.e.h.foundPersonalCommunity({ name: b.name }, o))
    else if (b.act === 'show') r = await seeded(b.seed, () => d.e.h.show({ ...o, name: b.name }))
    else if (b.act === 'scan') r = await seeded(b.seed, () => d.e.h.scan(b.card, { ...o, name: b.name }))
    else if (b.act === 'message') r = await seeded(b.seed, () => d.e.h.sendMessage(b.contact, b.text, o))
    else if (b.act === 'depart') r = await seeded(b.seed, () => d.e.h.depart(b.contact, o))
    else if (b.act === 'merge') r = await seeded(b.seed, () => d.e.h.merge(b.contacts, o))
    // (the request the person answered is named in the entry: no other request stands in for it)
    else r = await seeded(b.seed, () => d.e.h.decide(b.prompt, b.choice, o))
  } catch (err) {
    // an entry the library throws on (seen: a seed used a second time) is refused on every device alike, and does
    // not stop the entries after it
    r = { ok: false, code: 'not run: ' + (err instanceof Error ? err.name : 'error'), outbound: [] }
  }
  if (typeof r !== 'object' || r === null) r = { ok: false, code: 'not run: no result', outbound: [] }
  d.results[e.id] = r
  // (what follows is under the same rule: whatever the library throws on does not stop the line)
  let more: any = { outbound: [] }
  try { more = await seeded('follows|' + e.id, () => d.e.h.resume(when)) } catch (err) { d.results[e.id] = { ...r, reason: `${r.reason ?? ''} (what follows not run: ${err instanceof Error ? err.name : 'error'})`.trim() } }
  return [...(Array.isArray(r?.outbound) ? r.outbound : []), ...(Array.isArray(more?.outbound) ? more.outbound : [])]
}

/** A device with an empty holder that applies the whole log in the order of the entries' times (tried for the limit
 *  in ENCOUNTER.md). Nothing goes out. */
export async function rebuilt (d: Device, personSeed: number): Promise<Device> {
  const fresh = await device(d.key, d.r, personSeed, d.clock, d.e.lib)
  await applyOpen(fresh, {}, true)
  fresh.withheld.push(...fresh.sent.splice(0))
  for (const k of fresh.mine.keys()) fresh.mine.set(k, false)
  return fresh
}

/** Applies what the device's log has and the device has not applied yet, in the order of the log. An entry whose
 *  content has not come over yet stops the line (nothing after it is applied before it). Returns what goes out:
 *  the documents that are this device's to send (those that first followed from an entry it wrote itself), also
 *  when the library offers one again later, while another device's entry is applied.
 *
 *  An entry the device ran can come to count no more: its writer was removed beside it, or was let in by a device
 *  that was removed beside that admission. A holder takes nothing
 *  back. The device then starts its holder over, empty, and runs the log as it now counts, in order. What that
 *  makes for entries it had run before is history: it goes out to nobody a second time. The device keeps which
 *  entries those are (`history`), for good: the line can stop behind a start over (a content is missing) and go on
 *  in a later call, and the device can start over again. */
export async function applyOpen (d: Device, wrong: Wrong = {}, byTime = false): Promise<any[]> {
  const out: any[] = []
  const view = devices(d.r)
  const replay = wrong.anyForm ? order(d.r).filter((e) => e.kind === 'act' || e.kind === 'took') : view.replay
  const history = (d.history ??= new Set<string>())
  // (asked of the replay itself: an entry also counts no more when the admission of its writer fell)
  const counts = new Set(replay.map((e) => e.id))
  // (tried for two devices that act apart, ENCOUNTER.md: an entry that counts and was not run stands before one
  // that was run; the device then starts over too, and runs the log in its order)
  const ran = new Set(d.applied)
  const last = replay.reduce((at, e, i) => (ran.has(e.id) ? i : at), -1)
  const behind = d.inOrder === true && replay.some((e, i) => i < last && !ran.has(e.id))
  if (!wrong.anyForm && !wrong.keepFallen && (d.applied.some((id) => !counts.has(id)) || behind)) {
    for (const id of d.applied) history.add(id)
    d.e = await engine(d.seed, d.e.lib)
    d.applied = []
    d.results = {}
    d.restarted++
    d.over?.()
  }
  // (tried for the limit in ENCOUNTER.md: the order of the entries' times instead of the order of the log)
  if (byTime) replay.sort((x, y) => (x.body as any).when - (y.body as any).when)
  d.waits = undefined
  for (const e of replay) {
    if (d.applied.includes(e.id)) continue
    if (wrong.skipActs && e.kind === 'act' && e.writer !== d.key) { d.applied.push(e.id); continue }
    if (wrong.skip?.(e)) { d.applied.push(e.id); continue }
    if (e.kind === 'took' && typeof e.content[0] === 'string' && !has(d.r.contents, e.content[0])) { d.waits = e.id; break }
    const sent = await run(d, e, wrong)
    d.applied.push(e.id)
    await d.seen?.(e)
    for (const o of sent) {
      const name = JSON.stringify(o?.envelope)
      if (!d.mine.has(name)) d.mine.set(name, e.writer === d.key && !history.has(e.id))
      if (d.mine.get(name) === true && !history.has(e.id)) { out.push(o); d.sent.push(o) } else d.withheld.push(o)
    }
  }
  return out
}

/** Would an entry of this device be without effect, by the rule set, as the device's log stands? Asked on a copy
 *  before anything is written: an entry that would not count (the device was removed, the entry has not the form of
 *  its kind) is not written, and the caller gets a final refusal, not a result that waits. */
function withoutEffect (d: Device, kind: string, body: Record<string, unknown>, contents: string[]): string | undefined {
  const trial = copy(d.r)
  const e = write(trial, d.key, kind, body, contents)
  const effect = devices(trial).judged.find((j) => j.id === e.id)?.effect
  return effect === 'in effect' ? undefined : (effect ?? 'no effect')
}

/** The person acts on this device: the act is held down first, with a fresh seed and the device's time, and then
 *  applied like any entry. Returns the library's result and what goes out; where an earlier entry still waits for
 *  its content, a result that says so (`waiting`, with that entry) instead; where the entry would have no effect
 *  (the device was removed, the act lacks what it needs), nothing is written and the refusal is final. */
export async function act (d: Device, a: Act): Promise<{ result: any, outbound: any[] }> {
  const body = { ...a, seed: randomBytes(32).toString('hex'), when: d.clock() }
  const no = withoutEffect(d, 'act', body, [])
  if (no !== undefined) return { result: { ok: false, code: no, outbound: [] }, outbound: [] }
  const e = write(d.r, d.key, 'act', body)
  const outbound = await applyOpen(d)
  // (held down, but not run yet: an earlier document's content is missing; the act runs when it is here)
  return { result: d.results[e.id] ?? { ok: false, code: 'waiting', waitsFor: d.waits, entry: e.id, outbound: [] }, outbound }
}

/** A document reaches this device from the carrier. It is held down as an entry, with the envelope as the entry's
 *  content, and then applied like any entry. An envelope the log already has (by its digest) gets no second
 *  entry. Returns what the library made of it and what goes out. */
export async function take (d: Device, envelope: any, type: string): Promise<{ disposition: string, outbound: any[] }> {
  const text = JSON.stringify(envelope)
  const name = contentId(text)
  const body = { type: short(type), when: d.clock() }
  // (first: would an entry of this device count at all? A removed device takes nothing in, known document or not)
  const no = withoutEffect(d, 'took', body, [text])
  if (no !== undefined) return { disposition: no, outbound: [] }
  if (devices(d.r).replay.some((e) => e.kind === 'took' && e.content[0] === name)) {
    // (the entry of another device can be here before its content: the document itself is the content)
    if (!has(d.r.contents, name)) takeContent(d.r, name, text)
    return { disposition: 'in the log', outbound: await applyOpen(d) }
  }
  const e = write(d.r, d.key, 'took', body, [text])
  const outbound = await applyOpen(d)
  // (what the device made of it, a refusal included; it waits only where an earlier content is really missing)
  return { disposition: d.applied.includes(e.id) ? verdicts(d)[e.id] as string : `waiting for ${d.waits}`, outbound }
}

/** The person gives up a document on this device: the content of an entry of kind `took` is not here and is not
 *  expected any more (the only copy went with a device). The device holds that down (`gone`), and the entry then
 *  counts for no device: the line goes on behind it. Not where the device has the content, and not for anything
 *  but a document that counts. The document itself is not shut out: where it comes again, `take` and `retake`
 *  take it in as a new entry, at the end of the line. */
export async function giveUp (d: Device, entry: string): Promise<{ result: 'given up' | 'the content is here' | 'no document that counts' | `no effect: ${string}`, outbound: any[] }> {
  const e = devices(d.r).replay.find((x) => x.id === entry && x.kind === 'took')
  if (e === undefined) return { result: 'no document that counts', outbound: [] }
  if (has(d.r.contents, e.content[0] as string)) return { result: 'the content is here', outbound: [] }
  const body = { entry, when: d.clock() }
  const no = withoutEffect(d, 'gone', body, [])
  if (no !== undefined) return { result: no as `no effect: ${string}`, outbound: [] }
  write(d.r, d.key, 'gone', body)
  return { result: 'given up', outbound: await applyOpen(d) }
}

/** What the device can tell the person about documents that were given up and have not come again: the entry, the
 *  kind of document and the time it was taken in. The entry does not say from whom. */
export function lost (d: Device): Array<{ entry: string, type: string, when: number }> {
  const view = devices(d.r)
  return view.given.filter((e) => !view.replay.some((x) => x.kind === 'took' && x.content[0] === e.content[0]))
    .map((e) => ({ entry: e.id, type: (e.body as { type: string }).type, when: (e.body as { when: number }).when }))
}

/** A device takes in again what fallen entries carry: a `took` written beside the removal of its writer counts no
 *  more, and the document it carries is still the friend's. The same for a `took` that was given up, where its
 *  content has come after all. For each such entry whose content the device has and
 *  that no entry in effect carries, the device holds down its own `took` and applies it. Returns how many. */
export async function retake (d: Device): Promise<{ taken: number, outbound: any[] }> {
  let taken = 0
  const outbound: any[] = []
  const view = devices(d.r)
  for (const e of [...view.fallen, ...view.given]) {
    const name = e.content[0]
    if (e.kind !== 'took' || typeof name !== 'string' || !has(d.r.contents, name)) continue
    if (devices(d.r).replay.some((x) => x.kind === 'took' && x.content[0] === name)) continue
    const body = { type: (e.body as { type: string }).type, when: d.clock() }
    if (withoutEffect(d, 'took', body, [d.r.contents[name] as string]) !== undefined) continue
    write(d.r, d.key, 'took', body, [d.r.contents[name] as string])
    taken++
    outbound.push(...await applyOpen(d))
  }
  return { taken, outbound }
}

/** What the library made of every entry on this device, by entry: the disposition of a taken document, or whether
 *  an act went through. Two devices that applied the same log the same way agree on this. */
export function verdicts (d: Device): Record<string, string> {
  const out: Record<string, string> = {}
  for (const id of d.applied) { const r = d.results[id]; out[id] = r === undefined ? 'skipped' : (r.disposition ?? (r.ok === false ? `refused: ${r.code}` : 'done')) + (r.reason ? ' ' + r.reason : '') }
  return out
}
