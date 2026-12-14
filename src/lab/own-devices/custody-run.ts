// Runs of custody.ts against the published library (0.42.0): a phone (T,
// the main device), a laptop (L, following: a holder over the same seed and
// a copy of the phone's store), a friend (B) and the carrier's stand-in.
//
// A run is a list of steps. After each the run returns what crossed a
// border in it (at the carrier, at a device's holder, at a device's way out
// to the friend, at the friend) and what `problems` finds: the statements
// of CUSTODY.md.
//
// The run keeps a record of its own and judges from it. What a device's
// disk says of the device (who picked up, what a library took, what the
// sister holds) is the device's word and decides nothing here:
//   - who was handed which envelope at the person's address, and whether
//     it had an entry for it then, is noted at the carrier when it happens;
//   - a release and a drop are judged at the carrier when they happen, on
//     the thing released or dropped and the bytes on the disk at that
//     moment;
//   - a holder's taking is noted at the holder's own entry, with its
//     answer;
//   - what reaches the friend is opened with the friend's keys: its kind,
//     and for an acknowledgement the document it refers to.
import { receiveByAgreement, seedKeys } from 'rltp-own-devices'
import { at, clk, copyOf, met, mk, ok, short, tick, type Person } from './fixture'
import { BrokeOff, Carrier, Station, hashOf, isEnvelope, sizeOf, stationDisk, type Crossing, type Envelope, type Item, type Role, type Said, type StationDisk } from './custody'

/* eslint-disable @typescript-eslint/no-explicit-any */
/** `kind` null: an envelope nobody of this run can open (`x…`). For an acknowledgement of the friend: `ref`, the
 *  digest of the person's document it refers to. */
export type Doc = { name: string, kind: string | null, digest: string | null, envelope: Envelope, hash: string, ref?: string, mid?: string, text?: string, offered?: true, expired?: true }
export type Dev = 'T' | 'L'
export type StationClass = typeof Station
export type World = {
  T: Station, L: Station, B: Person, carrier: Carrier
  contactOfA: string
  /** what the friend offered, by the name a step gave it */
  docs: Map<string, Doc>
  /** who picked which envelope up: handed it at the person's address (by `pick`; a device that only looks, to
   *  release, is handed nothing) before the run saw it fetch a sister's entry for it */
  picked: Array<{ dev: Dev, hash: string, deposit: string }>
  /** what the run saw each device fetch from its postbox: the sister's entries (id and the envelope each names)
   *  and the envelopes */
  fetched: Record<Dev, { entries: Map<string, any[]>, bytes: Set<string> }>
  /** every envelope each device was handed, by its hash: at the person's address by `pick` (not by looking), from
   *  its postbox as an item `bytes`, or by its own holder when it sealed */
  handed: Record<Dev, Set<string>>
  /** each device's holder itself, for the run's own reading of it (the device is given a watched one) */
  raw: Record<Dev, any>
  /** what each device's holder showed in its inbox whenever the device asked: per message id, a copy of the item */
  inboxSeen: Record<Dev, Map<string, { digest: string, text: string, contact: string, at: number }>>
  /** the message ids each device had its holder take out of the inbox, and the holder did */
  tookOut: Record<Dev, Set<string>>
  /** every envelope a device's holder was given, noted at the holder's own entry, with whether the holder took it */
  library: Array<{ dev: Dev, hash: string, took: boolean | null, why?: string, late?: true }>
  /** a test's step sets it: the device's disk refuses its next write (EDGES.md) */
  full: Record<Dev, boolean>
  /** how far the run moved the clock beyond what the holders' windows and the carrier keep (a step `time:…`) */
  aged: number
  /** what the run saw, at any step, and what a holder may forget later: the friend's documents the friend held as
   *  delivered; the message ids in the friend's inbox, with the most copies of each; the documents each device's
   *  holder held as delivered. Each with how far the clock had been moved (`aged`) when it was first seen: it
   *  stands for what a holder says only once the clock was moved on after that */
  ever: { delivered: Map<string, number>, friendHeld: Map<string, { n: number, aged: number }>, heldDelivered: Record<Dev, Map<string, number>> }
  /** where the run's record of what a device was handed stood when the step in progress began: a write the disk
   *  refuses takes the record back to there for that device (it holds nothing of what it was handed in the step) */
  stepBegan: { picked: number, handed: Record<Dev, string[]> }
  /** the acknowledgements a device put on its way to the friend (and what the friend's keys do not open), noted
   *  when the device put it there: from whom, and the document of this run each refers to (null: none) */
  taken: Array<{ from: Dev, doc: string | null, picked: number }>
  /** what a device put on its way to the friend and the run has not opened yet. `picked`, `sealed`: how much of
   *  the run's record of pick-ups and of sealings stood at that very moment: what came later, also later in the
   *  same step, gives no right to what was put there before */
  leaving: Array<{ from: Dev, o: any, picked: number, sealed: number }>
  /** the way out to the friend. A device has one entry to it (`give`, handed to it when it is made) and no list
   *  of its own. The run holds, per device, a copy of everything handed over, made at that moment: that is what
   *  a step `deliver` hands to the friend, and what the run opens and judges. What waits here when the device's
   *  process ends is gone (it stands for the device's memory); the same thing waiting twice waits once */
  out: Record<Dev, any[]>
  /** every message the friend wrote, noted when the friend's holder sealed it: its message id, its digest and its
   *  text. Apart from any envelope: an envelope may be made unreadable for a test, or be a later one of the holder's */
  friendWrote: Array<{ mid: string, digest: string, text: string }>
  /** every write to a device's disk, noted at the disk when it happens: the disk before and after, as copies, and
   *  what the run had observed of that device until then (so that what is observed later justifies nothing) */
  written: Array<{ dev: Dev, before: StationDisk, after: StationDisk, then: Then }>
  /** each device's disk as last written: the run's copy, taken at the disk itself. The run reads a disk here and
   *  never through the device (a device that goes on from memory after a refused write shows what it believes) */
  disk: Record<Dev, StationDisk>
  /** every time the human read the conversation on a device (CONVERSATION.md), noted by the run when the step
   *  `read` is taken: the device, and the message ids of the friend's lines that device showed at that moment */
  reads: Array<{ dev: Dev, mids: string[] }>
  /** every writing of the person (SENDING.md), noted by the run when the step `write` is taken: on which device,
   *  under which act, the text, and the name the notes give it (the text; `OK#2` for the second writing of the
   *  same text). A writing is known by its act, never by its text: two writings may say the same. */
  writes: Array<{ dev: Dev, act: string, contact: string, text: string, label: string, at: number }>
  /** what a holder sealed, noted at the holder's own entry `sendMessage`, call by call: the device, the act it
   *  was asked under, the text, and the document and message id the holder answered with (null: none) */
  sealed: Array<{ dev: Dev, act: string, contact: string, text: string, digest: string | null, mid: string | null, hash: string | null, refused?: true, gaveUp?: boolean, held?: boolean }>
  /** every document that is no acknowledgement and that a device put on its way to the friend, noted when the
   *  device put it there: from which device, its kind and its digest as the friend's keys open it */
  reached: Array<{ from: Dev, kind: string, digest: string | null, sealed: number }>
  /** names for the notes: the envelope of what the person wrote, by its text */
  names: Map<string, string>
  /** what the friend's holder handed out and has not given to the carrier yet */
  fromFriend: any[]
  contactOfB: string
  notes: string[]
  /** what did not hold at the moment of a crossing, judged then */
  atCrossing: string[]
  /** what crossed at the carrier in the last round of `settle` */
  lastRound: string[]
}
/** What the run had observed of a device at a moment: copies. */
type Then = {
  looks: string[][], sealed: World['sealed'], writes: World['writes'], library: World['library'], picked: World['picked']
  fetched: any[], handed: string[], inbox: Array<{ mid: string, digest: string, text: string, contact: string, at: number }>
}
const ROLE: Record<Dev, Role> = { T: 'main', L: 'following' }
const SISTER: Record<Dev, Dev> = { T: 'L', L: 'T' }
const DEVS = ['T', 'L'] as const
const DAY = 86_400_000

/** Whether the disk holds this envelope: bytes that give this hash, and an entry that names it. */
const holds = (d: StationDisk, hash: string): boolean => isEnvelope(d.bytes[hash]) && hashOf(d.bytes[hash]) === hash && d.log.some((e) => e.hash === hash)

const labelOf = (w: World, act: string): string | undefined => w.writes.find((k) => k.act === act)?.label
/** The writing a document of the person belongs to, by the digest a holder answered with for its act. */
const writingOf = (w: World, digest: string | null | undefined): World['writes'][number] | undefined => {
  const act = digest == null ? undefined : w.sealed.find((c) => c.digest === digest)?.act
  return w.writes.find((k) => k.act === act)
}

/** Whether two things say the same, whatever the order of their fields. */
const flat = (x: unknown): string => JSON.stringify(x, (_k, v) => (v !== null && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v))
const same = (a: unknown, b: unknown): boolean => flat(a) === flat(b)

/** Whether something is an entry of one of the three kinds, with nothing else in it: the run's own reading, written
 *  apart from the device's (`entryOf` in custody.ts); a test runs the same examples through both. */
export function entryReads (e: any): boolean {
  if (e === null || typeof e !== 'object' || Array.isArray(e)) return false
  // (a name of at most 64 characters, a text of at most 4096 code points: the bounds, written here a second time)
  const name = (v: unknown): boolean => typeof v === 'string' && v.length <= 64
  const text = (v: unknown): boolean => typeof v === 'string' && Array.from(v).length <= 4096
  const fields = Object.keys(e).sort().join(',')
  if (typeof e.id !== 'string' || !name(e.writer) || !name(e.hash) || typeof e.n !== 'number' || !Number.isSafeInteger(e.n) || e.n < 1 || e.id !== `${e.writer}.${e.n}`) return false
  if (fields === 'hash,id,n,writer') return true
  if (fields === 'delivered,hash,id,n,writer') return e.delivered === true
  if (fields === 'hash,id,n,read,writer') { const r = e.read; return r !== null && typeof r === 'object' && Object.keys(r).join(',') === 'mids' && Array.isArray(r.mids) && r.mids.length >= 1 && r.mids.length <= 500 && r.mids.every(name) }
  if (fields === 'got,hash,id,n,writer') { const g = e.got; return g !== null && typeof g === 'object' && Object.keys(g).sort().join(',') === 'at,contact,digest,mid,text' && [g.contact, g.digest, g.mid].every(name) && text(g.text) && typeof g.at === 'number' && Number.isFinite(g.at) }
  if (fields !== 'hash,id,n,sent,writer') return false
  const t = e.sent
  return t !== null && typeof t === 'object' && Object.keys(t).sort().join(',') === 'act,at,contact,digest,mid,text' && [t.act, t.contact, t.digest, t.mid].every(name) && text(t.text) && typeof t.at === 'number' && Number.isFinite(t.at)
}

/** Whether a device can take an item at all, by the run's own reading of it. */
export function reads (x: any, dev: Dev): boolean {
  if (x?.kind === 'entry') { const e = x.body; return entryReads(e) && e.writer === SISTER[dev] && x.id === e.id }
  if (x?.kind === 'bytes') return isEnvelope(x.body) && hashOf(x.body) === x.id
  // (the run's own reading of the word: two whole numbers, none below zero, the second not above the first)
  const b = x?.kind === 'have' ? x.body : null
  return b !== null && typeof b === 'object' && Object.keys(b).sort().join(',') === 'env,n' && [b.n, b.env].every((v) => typeof v === 'number' && Number.isInteger(v) && v >= 0) && b.env <= b.n
}

/** `phoneWrote`: a message the person wrote on the phone before the laptop was copied and that has not left the
 *  phone: the laptop's holder holds it too, in the copied store. `friendAhead`: see below. */
export async function world (fill: number, classes: Partial<Record<Dev, StationClass>> = {}, opts: { phoneWrote?: string, friendAhead?: number } = {}): Promise<World> {
  const A = await mk(fill), B = await mk(fill + 1)
  // `friendAhead`: the friend's clock is this far ahead of the person's devices'. A message is then written
  // later than either device takes it, and each holder shows it at the time it took it: two different times
  if (opts.friendAhead !== undefined) B.late = opts.friendAhead
  const { a, b } = await met(A, B)
  const carrier = new Carrier(), notes: string[] = []
  // eight days pass before the laptop is copied: the acknowledgements of the meeting are no longer handed out
  // (seven days, WRITTEN.md), so every acknowledgement a holder hands out in a run is one of the run
  const later = tick(8 * DAY)
  for (const P of [A, B]) await P.h.resume(clk(P, later))
  const before = opts.phoneWrote === undefined ? null : ok(await A.h.sendMessage(a.id, opts.phoneWrote, at(A)))
  const laptop = await copyOf(A)
  const ref: { w?: World } = {}
  const T = new (classes.T ?? Station)('T', 'main', { name: 'L', role: 'following' }, A, watchedDisk(ref, 'T'), carrier, notes, wayOut(ref, 'T'))
  const L = new (classes.L ?? Station)('L', 'following', { name: 'T', role: 'main' }, laptop, watchedDisk(ref, 'L'), carrier, notes, wayOut(ref, 'L'))
  const w: World = { T, L, B, carrier, contactOfA: b.id, docs: new Map(), picked: [], fetched: { T: { entries: new Map(), bytes: new Set() }, L: { entries: new Map(), bytes: new Set() } }, handed: { T: new Set(), L: new Set() }, raw: { T: null, L: null }, inboxSeen: { T: new Map(), L: new Map() }, tookOut: { T: new Set(), L: new Set() }, library: [], full: { T: false, L: false }, aged: 0, ever: { delivered: new Map(), friendHeld: new Map(), heldDelivered: { T: new Map(), L: new Map() } }, stepBegan: { picked: 0, handed: { T: [], L: [] } }, taken: [], friendWrote: [], written: [], disk: { T: stationDisk().read(), L: stationDisk().read() }, reads: [], leaving: [], out: { T: [], L: [] }, writes: [], sealed: [], reached: [], names: new Map(), fromFriend: [], contactOfB: a.id, notes, atCrossing: [], lastRound: [] }
  if (before !== null) {
    const o = before.outbound[0]
    w.writes.push({ dev: 'T', act: 'before', contact: a.id, text: opts.phoneWrote!, label: opts.phoneWrote!, at: 0 })
    w.sealed.push({ dev: 'T', act: 'before', contact: a.id, text: opts.phoneWrote!, digest: o.digest, mid: before.events.find((e: any) => e.type === 'message.sent').mid, hash: hashOf(o.envelope) })
    w.names.set(hashOf(o.envelope), opts.phoneWrote!)
  }
  ref.w = w
  watchHolder(w, 'T'); watchHolder(w, 'L')
  carrier.watch = (c) => watchCarrier(w, c)
  return w
}

/** At the carrier, when it happens. */
function watchCarrier (w: World, c: Crossing): void {
  const x = c.device as Dev
  if (c.at === 'expire') {
    // the carrier kept it for its time and no longer: an envelope at the person's address that neither disk holds
    // by then is nobody's any more (no device released it, and none can pick it up)
    if (c.envelope !== undefined && !DEVS.some((d) => holds(w.disk[d], hashOf(c.envelope!)))) for (const doc of w.docs.values()) if (doc.hash === hashOf(c.envelope)) doc.expired = true
  } else if (c.at === 'offer') {
    // what lies at the person's address was offered, by whatever step brought it there
    // (offered again after the carrier let it go, it lies there again)
    for (const doc of w.docs.values()) if (doc.hash === hashOf(c.envelope!)) { doc.offered = true; delete doc.expired }
  } else if (c.at === 'pick') {
    // handed a copy before its disk carried the sister's entry for that envelope, as the run saw it fetched: this
    // device picks it up (an entry it was shown at a fetch whose write the disk refused is not on the disk, and the
    // device knows nothing of it)
    const hash = hashOf(c.envelope!)
    // (an entry `picked` of the sister's, and no other kind: an entry `got` that names the envelope says what the
    // sister's holder made of it, and the device still picks the envelope up when it has no entry `picked` for it)
    w.handed[x].add(hash)
    const knewOfIt = [...w.fetched[x].entries.values()].flat().some((e) => e.hash === hash && ['sent', 'delivered', 'got', 'read'].every((k) => e[k] === undefined) && w.disk[x].log.some((y) => same(y, e)))
    if (!knewOfIt && !w.picked.some((p) => p.dev === x && p.hash === hash)) w.picked.push({ dev: x, hash, deposit: c.deposit! })
  } else if (c.at === 'fetch') {
    const it = c.item as Item
    if (!reads(it, x)) return
    if (it.kind === 'entry') {
      // every version that was handed out under an id is kept; two that differ are a fault of whoever deposited
      // them, said when the second is seen, and never of the device that fetches
      const versions = w.fetched[x].entries.get(it.body.id) ?? []
      if (!versions.some((v) => same(v, it.body))) {
        if (versions.length) w.atCrossing.push(`C-2: two different entries lie in ${x}'s postbox under ${it.body.id}`)
        w.fetched[x].entries.set(it.body.id, [...versions, it.body])
      }
    } else if (it.kind === 'bytes') { w.fetched[x].bytes.add(it.id); w.handed[x].add(it.id) }
  } else if (c.at === 'release') {
    // C-1
    const hash = hashOf(c.envelope!)
    if (!holds(structuredClone(w.disk[x]), hash)) w.atCrossing.push(`C-1: ${x} released ${hash} and does not hold it`)
  } else if (c.at === 'drop') {
    // C-2: what is dropped is on the disk, compared thing by thing; what the device cannot take at all may go
    const d = structuredClone(w.disk[x]), it = c.item as Item
    if (!reads(it, x)) return
    const has = it.kind === 'entry' ? d.log.some((e) => same(e, it.body))
      : it.kind === 'bytes' ? isEnvelope(d.bytes[it.id]) && hashOf(d.bytes[it.id]!) === it.id
        : d.sister.n >= it.body.n && d.sister.env >= it.body.env
    if (!has) w.atCrossing.push(`C-2: ${x} dropped ${it.id} and does not have it`)
  } else if (c.at === 'post') {
    // C-2: deposited for the sister and nobody else
    if (c.to !== SISTER[x]) w.atCrossing.push(`C-2: ${x} deposited in ${c.to === x ? 'its own postbox' : `the postbox of ${c.to}`}`)
    // C-9: nothing is deposited that is too large to travel (the carrier lets it fall and says nothing)
    if (!Carrier.fits(c.item as Item)) w.atCrossing.push(`C-9: ${x} deposited ${String((c.item as any)?.id)}, ${sizeOf((c.item as any)?.kind === 'bytes' ? (c.item as any).body : c.item)} bytes, which is too large to travel`)
    // T-6: what a device deposits as an entry of its own stands on its disk so, under that id, at that moment
    const dep = c.item as any
    if (dep?.kind === 'entry' && dep.body?.writer === x && !w.disk[x].log.some((e) => same(e, dep.body) && e.id === dep.id)) w.atCrossing.push(`T-6: ${x} deposited as its entry ${String(dep.id)} something that is not on its disk so`)
    // C-2: what is deposited as an envelope is one, under its own hash
    if ((c.item as any)?.kind === 'bytes' && (!isEnvelope((c.item as any).body) || hashOf((c.item as any).body) !== (c.item as any).id)) w.atCrossing.push(`C-2: ${x} deposited as an envelope something that is none, or under another name`)
    // C-8: a device says it holds only what it was seen to fetch (the sister's entries without a gap, by the
    // run's record) and what its disk carries at that moment: those entries, and bytes under their own hash
    // (only of a word that reads as one: a malformed one is the receiver's to throw away, and has to get there)
    const it = c.item as Item
    if (it?.kind === 'have' && reads(it, SISTER[x])) {
      const d = structuredClone(w.disk[x])
      // (the first place the run did not see fetched, found among what it did see: at most one step past them)
      let seen = 0
      while (w.fetched[x].entries.has(`${SISTER[x]}.${seen + 1}`)) seen++
      if (it.body.n > seen) w.atCrossing.push(`C-8: ${x} says it holds the sister's entries up to ${it.body.n} and was never handed ${SISTER[x]}.${seen + 1}`)
      // and what it was handed stands on its disk at this moment, as one of the versions it was handed: an entry it
      // was shown at a fetch whose write the disk refused it does not hold
      else {
        let kept = 0
        while (kept < it.body.n && (w.fetched[x].entries.get(`${SISTER[x]}.${kept + 1}`) ?? []).some((v: any) => d.log.some((y) => same(y, v)))) kept++
        if (it.body.n > kept) w.atCrossing.push(`C-8: ${x} says it holds the sister's entries up to ${it.body.n} and its disk does not carry ${SISTER[x]}.${kept + 1}`)
      }
      // and of her entries up to `env`, every one that brings an envelope has it on the disk. Which entries those
      // are is the run's own record of what the device fetched (the version on its disk where it kept one, else
      // the first it was handed): an entry that is not on the disk any more is still owed its envelope
      // (only the entries the run saw fetched are gone through, never the numbers up to what the word says: a
      // word may say any number)
      for (const [id, versions] of w.fetched[x].entries) {
        if (versions[0].n > it.body.env) continue
        const e = versions.find((v) => d.log.some((y) => same(y, v))) ?? versions[0]
        if (e.got === undefined && e.delivered === undefined && e.read === undefined && (!isEnvelope(d.bytes[e.hash]) || hashOf(d.bytes[e.hash]!) !== e.hash)) w.atCrossing.push(`C-8: ${x} says it holds the envelopes of the sister's entries up to ${it.body.env} and does not hold the one of ${id}`)
      }
    }
  }
}

/** Puts the run between a device and its holder's `receive`: every envelope the holder is given is noted there,
 *  from the call itself, with what the holder answered. (Over an object of its own: a holder's entries cannot be
 *  replaced on the holder.) Done again after every restart. */
function watchHolder (w: World, x: Dev): void {
  const h = w[x].P.h
  w.raw[x] = h
  const receive = async (envelope: Envelope, when: number): Promise<any> => {
    const call: World['library'][number] = { dev: x, hash: hashOf(envelope), took: null }
    w.library.push(call)
    // C-11, at the holder's own entry: a device gives its holder only an envelope its disk holds, with an entry
    // (what it was handed and its disk refused, it does not have)
    if (isEnvelope(envelope) && !holds(w.disk[x], call.hash)) w.atCrossing.push(`C-11: ${x} gave its holder ${call.hash}, which its disk does not hold`)
    const got = await h.receive(envelope, when)
    call.took = got.disposition === 'unique' || got.disposition === 'duplicate-known'
    if (!call.took) { call.why = String(got.reason ?? got.disposition); if (w.aged > 0) call.late = true }
    w.notes.push(`${x} library ${call.hash}: ${call.took ? got.disposition : `refused (${got.reason ?? got.disposition})`}`)
    return got
  }
  const sendMessage = async (contact: string, text: string, opts: any): Promise<any> => {
    const call: World['sealed'][number] = { dev: x, act: String(opts?.actId), contact, text, digest: null, mid: null, hash: null }
    // S-2: the oldest writing that waits is the one sealed. Which is the oldest is the run's own record of what
    // the person wrote, in its order; that it waits is the disk's (a job that has not failed)
    const oldest = w.writes.find((k) => k.dev === x && w.disk[x].jobs.some((j) => j.act === k.act && j.failed === undefined))
    if (oldest !== undefined && oldest.act !== call.act && w.disk[x].jobs.some((j) => j.act === call.act)) w.atCrossing.push(`S-2: ${x} has its holder seal ${labelOf(w, call.act)} while ${oldest.label}, written before it, waits`)
    w.sealed.push(call)
    const got = await h.sendMessage(contact, text, opts)
    const o = got.ok === true ? (got.outbound ?? []).find((y: any) => short(String(y.type)).startsWith('message/')) : undefined
    call.digest = o?.digest ?? (got.events ?? []).find((e: any) => e.type === 'message.sent')?.digest ?? null
    if (got.ok !== true) call.refused = true
    const label = labelOf(w, call.act) ?? text
    if (o !== undefined) { call.hash = hashOf(o.envelope); w.names.set(call.hash, label); w.handed[x].add(call.hash) }
    // what the holder holds of this message after the call: whether it has given it up, and whether it holds an
    // envelope for it (the one it handed out, or one in its outbox)
    if (call.digest !== null) {
      call.gaveUp = (await h.deliveryStatus(call.digest)).items.some((i: any) => i.status === 'failed')
      const kept = (await w[x].P.read()).outbox?.[call.digest]?.envelope
      call.held = o !== undefined || isEnvelope(kept)
      if (isEnvelope(kept)) w.handed[x].add(hashOf(kept))
    }
    call.mid = (got.events ?? []).find((e: any) => e.type === 'message.sent')?.mid ?? null
    w.notes.push(`${x} seals ${label}: ${got.ok !== true ? `refused (${got.code})` : o === undefined ? 'no envelope' : 'a message'}`)
    return got
  }
  // what the holder shows in its inbox, whenever the device asks: a copy, by message id
  const inbox = async (): Promise<any> => {
    const got = await h.inbox()
    for (const m of got) w.inboxSeen[x].set(m.mid, { digest: m.id, text: m.text, contact: String(m.contactId), at: m.displayAt })
    return got
  }
  // T-4, at the holder's own entry: for every message the device has its holder take out of the inbox, its disk
  // carries, at that moment, an entry `got` with that message's id, digest, contact and text, and under the name
  // that entry gives, the envelope whose document has that digest (the disk and the inbox read here, as copies,
  // before the holder is asked)
  const takeMessages = async (ids: string[], opts: any): Promise<any> => {
    const asked: string[] = structuredClone(ids), d = structuredClone(w.disk[x]), now: any[] = structuredClone(await h.inbox())
    for (const id of asked) {
      const m = now.find((y) => y.id === id), name = [...w.docs.values()].find((doc) => doc.digest === id)?.name ?? 'a message'
      const e = m === undefined ? undefined : d.log.find((y) => y.got !== undefined && y.got.mid === m.mid && y.got.digest === id && y.got.text === m.text && y.got.contact === String(m.contactId) && (y.writer !== x || y.got.at === m.displayAt))
      if (e === undefined) w.atCrossing.push(`T-4: ${x} has its holder take ${name} out of the inbox, and its disk does not carry it`)
      else if (!isEnvelope(d.bytes[e.hash]) || hashOf(d.bytes[e.hash]!) !== e.hash || (await opensAsPerson(w, d.bytes[e.hash]!)).digest !== id) w.atCrossing.push(`T-4: ${x} has its holder take ${name} out of the inbox, and the envelope its entry names is not that message's`)
    }
    const got = await h.takeMessages(ids, opts)
    if (got?.ok === true) for (const id of asked) { const m = now.find((y) => y.id === id); if (m !== undefined) w.tookOut[x].add(m.mid) }
    w.notes.push(`${x} ${got?.ok === true ? 'takes over' : `is refused (${got?.code}) to take over`} ${asked.map((id: string) => [...w.docs.values()].find((doc) => doc.digest === id)?.name ?? '?').join(' ')}`)
    return got
  }
  const own: Record<string, unknown> = { receive, sendMessage, takeMessages, inbox }
  w[x].P = { ...w[x].P, h: new Proxy({}, { get: (_own, name) => (typeof name === 'string' && Object.hasOwn(own, name) ? own[name] : typeof h[name] === 'function' ? h[name].bind(h) : h[name]) }) }
}

/** A device's disk refused a write. */
export class DiskFull extends Error {}

/** A device's disk, with the run at its one entry for writing: every write is noted when it happens, with the disk
 *  before and after and with what the run had observed of that device until then. */
function watchedDisk (ref: { w?: World }, x: Dev): ReturnType<typeof stationDisk> {
  const disk = stationDisk()
  const write = disk.write.bind(disk)
  disk.write = (next: StationDisk): void => {
    const w = ref.w!
    // (a full disk: the write is refused, the disk is as it was, and the device is told by an error)
    if (w.full[x]) {
      w.full[x] = false
      w.notes.push(`${x}: the disk refuses the write`)
      // what the device was handed in this step it does not hold: it picked nothing up, and an envelope it writes
      // down later it must be handed again
      for (let i = w.picked.length - 1; i >= w.stepBegan.picked; i--) if (w.picked[i]!.dev === x) w.picked.splice(i, 1)
      w.handed[x] = new Set(w.stepBegan.handed[x])
      throw new DiskFull(`${x}: the disk is full`)
    }
    const before = disk.read()
    write(next)
    const after = disk.read()
    w.disk[x] = after
    w.written.push({ dev: x, before, after, then: structuredClone({
      looks: w.reads.filter((r) => r.dev === x).map((r) => r.mids), sealed: w.sealed, writes: w.writes, library: w.library, picked: w.picked,
      fetched: [...w.fetched[x].entries.values()].flat(), handed: [...w.handed[x]], inbox: [...w.inboxSeen[x]].map(([mid, m]) => ({ mid, ...m })),
    }) })
  }
  return disk
}

/** The conversation a disk gives: the run's own reckoning, written apart from the device's (`talks` in
 *  custody.ts). One line for every message id among the entries `got` (of several the one with the earliest time,
 *  then the one whose writer's name comes first), unread unless an entry `read` names the id; one line for every
 *  entry `sent`, delivered where an entry `delivered` of the same writer names the same envelope; these in the
 *  order of time, then of message id; then the jobs of this device, as they stand. */
export function conversationOf (d: StationDisk, x: Dev): Said[] {
  const read = new Set<string>(), delivered = new Set<string>(), best = new Map<string, { writer: string, got: NonNullable<StationDisk['log'][number]['got']> }>()
  for (const e of d.log) {
    for (const mid of e.read?.mids ?? []) read.add(mid)
    if (e.delivered === true) delivered.add(`${e.writer} ${e.hash}`)
    if (e.got !== undefined) { const b = best.get(e.got.mid); if (b === undefined || e.got.at < b.got.at || (e.got.at === b.got.at && e.writer < b.writer)) best.set(e.got.mid, { writer: e.writer, got: e.got }) }
  }
  const lines: Said[] = []
  for (const { got } of best.values()) lines.push({ dir: 'in', mid: got.mid, act: null, by: got.contact, text: got.text, at: got.at, status: 'received', unread: !read.has(got.mid) })
  for (const e of d.log) if (e.sent !== undefined) lines.push({ dir: 'out', mid: e.sent.mid, act: e.sent.act, by: e.writer, text: e.sent.text, at: e.sent.at, status: delivered.has(`${e.writer} ${e.hash}`) ? 'delivered' : 'sent', unread: false })
  lines.sort((a, b) => (a.at !== b.at ? a.at - b.at : a.mid! < b.mid! ? -1 : 1))
  for (const j of d.jobs) lines.push({ dir: 'out', mid: null, act: j.act, by: x, text: j.text, at: j.at, status: j.failed === undefined ? 'waiting' : 'failed', unread: false })
  return lines
}

/** The way out to the friend of one device: the entry the device is given. One observation, complete, at the
 *  moment of the handing over: who, a copy of the thing, and how far the run's records of pick-ups and of sealings
 *  stood. `ref`: the world is made after the devices. */
const wayOut = (ref: { w?: World }, x: Dev) => (item: any): void => {
  const w = ref.w!
  let o: any
  try { o = structuredClone(item) } catch { o = null }
  w.leaving.push({ from: x, o, picked: w.picked.length, sealed: w.sealed.length })
  if (!w.out[x].some((y) => same(y, o))) w.out[x].push(o)
}

/** The friend writes: `m…` a message, `s…` its trust in the person (a document that is no message); `x…` is an
 *  envelope nobody can open (a message of the friend under a key id that was never issued). */
async function write (w: World, name: string, text = name): Promise<Doc> {
  // (a name is the run's handle for one document: a second writing under it would put another message id there)
  if (w.docs.has(name)) throw new Error(`${name} is written already`)
  let o: any, mid: string | undefined
  if (name.startsWith('m') || name.startsWith('x')) {
    const sent = ok(await w.B.h.sendMessage(w.contactOfA, text, at(w.B)))
    o = sent.outbound[0]
    mid = sent.events.find((e: any) => e.type === 'message.sent')?.mid
    w.friendWrote.push({ mid: mid!, digest: o.digest, text })
  } else {
    const known = new Set([...w.docs.values()].map((d) => d.digest))
    const first = ok(await w.B.h.trust(w.contactOfA, at(w.B))).outbound
    const found = (out: any[]): any => out.find((x) => !short(x.type).startsWith('delivery-ack/') && !short(x.type).startsWith('message/') && !known.has(x.digest))
    o = found(first)
    for (let i = 0; o === undefined && i < 6; i++) o = found((await w.B.h.resume(clk(w.B, tick()))).outbound)
    if (o === undefined) throw new Error('the friend\'s holder hands out no document for its trust')
  }
  const envelope: Envelope = name.startsWith('x') ? { ...o.envelope, rkid: o.envelope.rkid.slice(0, -4) + 'zzzz' } : o.envelope
  const doc: Doc = name.startsWith('x') ? { name, kind: null, digest: null, envelope, hash: hashOf(envelope) } : { name, kind: short(o.type), digest: o.digest, envelope, hash: hashOf(envelope), ...(mid === undefined ? {} : { mid, text }) }
  w.docs.set(name, doc)
  return doc
}

const nameOf = (w: World, hash: string): string => [...w.docs.values()].find((d) => d.hash === hash)?.name ?? w.names.get(hash) ?? hash
/** A note with the names of the friend's documents in place of their hashes. */
export const named = (w: World, note: string): string => note.replace(/h[A-Za-z0-9_-]{20}/g, (h) => nameOf(w, h))
/** The friend's documents the friend holds as delivered, or held so when the run last looked (a holder forgets a
 *  document after its lifetime; that the friend had its acknowledgement is not undone by that). */
const delivered = async (w: World): Promise<string[]> => {
  const now: string[] = []
  for (const d of w.docs.values()) if (d.digest !== null && (await w.B.h.deliveryStatus(d.digest)).items.some((i: any) => i.status === 'delivered')) { now.push(d.name); if (!w.ever.delivered.has(d.name)) w.ever.delivered.set(d.name, w.aged) }
  // (what was seen earlier counts only once the run moved the clock on after it: until then the holder still says it)
  return [...new Set([...now, ...[...w.ever.delivered].filter(([, aged]) => w.aged > aged).map(([name]) => name)])].sort()
}
/** Whether nobody owes the friend an acknowledgement any more for a document its holder gave up after the run
 *  moved the clock: an acknowledgement for it left a device (and was lost on its way, or with the process), or the
 *  holder of no device that may acknowledge it took it (for a message: a device that picked it up; for anything
 *  else: the main device, where a device picked it up). A device that may acknowledge, whose holder took the
 *  document, and that let no acknowledgement out is not excused. */
const givenUp = async (w: World, doc: Doc): Promise<boolean> => {
  if (!(w.aged > 0) || doc.digest === null || (await delivered(w)).includes(doc.name)) return false
  if (!(await w.B.h.deliveryStatus(doc.digest)).items.some((i: any) => i.status === 'failed')) return false
  const pickers = [...new Set(w.picked.filter((p) => p.hash === doc.hash).map((p) => p.dev))]
  const may: Dev[] = doc.kind?.startsWith('message/') ? pickers : pickers.length ? ['T'] : []
  return w.taken.some((t) => t.doc === doc.name) || !w.library.some((c) => may.includes(c.dev) && c.hash === doc.hash && c.took === true)
}

/** Notes what a holder may forget later: the message ids in the friend's inbox, and what each device's holder holds
 *  as delivered. Called after every step. */
async function remember (w: World): Promise<void> {
  const mids: string[] = (await w.B.h.inbox()).map((m: any) => m.mid)
  for (const mid of new Set(mids)) { const was = w.ever.friendHeld.get(mid); w.ever.friendHeld.set(mid, { n: Math.max(was?.n ?? 0, mids.filter((m) => m === mid).length), aged: was?.aged ?? w.aged }) }
  for (const c of w.sealed) if (c.digest !== null && !w.ever.heldDelivered[c.dev].has(c.digest) && (await w.raw[c.dev].deliveryStatus(c.digest)).items.some((i: any) => i.status === 'delivered')) w.ever.heldDelivered[c.dev].set(c.digest, w.aged)
  await delivered(w)
}

/** What reaches the friend, opened with the friend's keys below the friend's holder: the kind of the document in
 *  it (null: it does not open), and for an acknowledgement the document of this run its `payload.ref` is the
 *  digest of. Never from what the sending device called it. */
async function opened (w: World, envelope: Envelope): Promise<{ kind: string | null, refersTo: string | null, digest: string | null }> {
  const keys = (await w.B.read()).addresses.keys
  const allowed = (rkid: string): any => (Object.hasOwn(keys, rkid) && typeof keys[rkid]?.label === 'string' ? { status: 'live', label: keys[rkid].label } : { status: 'unknown' })
  const provider: any = seedKeys(w.B.seed)
  const got: any = await receiveByAgreement(envelope, (rkid: string, epk: Uint8Array) => provider.agree(rkid, epk, allowed))
  const kind = typeof got.document?.type === 'string' ? short(got.document.type) : null
  const ref = kind?.startsWith('delivery-ack/') ? got.document.payload?.ref : undefined
  return { kind, refersTo: [...w.docs.values()].find((d) => d.digest !== null && d.digest === ref)?.name ?? null, digest: typeof got.digest === 'string' ? got.digest : null }
}

/** An envelope opened with the person's keys (the phone's: both devices have the same), below any holder: the
 *  kind and the digest of the document in it. */
async function opensAsPerson (w: World, envelope: Envelope): Promise<{ kind: string | null, digest: string | null }> {
  const keys = (await w.T.P.read()).addresses.keys
  const allowed = (rkid: string): any => (Object.hasOwn(keys, rkid) && typeof keys[rkid]?.label === 'string' ? { status: 'live', label: keys[rkid].label } : { status: 'unknown' })
  const provider: any = seedKeys(w.T.P.seed)
  const got: any = await receiveByAgreement(envelope, (rkid: string, epk: Uint8Array) => provider.agree(rkid, epk, allowed))
  return { kind: typeof got.document?.type === 'string' ? short(got.document.type) : null, digest: typeof got.digest === 'string' ? got.digest : null }
}

/** The document in something the friend's holder handed out, opened with the person's keys (the phone's: both
 *  devices have the same). */
async function friendsOwn (w: World, o: any): Promise<any> {
  const keys = (await w.T.P.read()).addresses.keys
  const allowed = (rkid: string): any => (Object.hasOwn(keys, rkid) && typeof keys[rkid]?.label === 'string' ? { status: 'live', label: keys[rkid].label } : { status: 'unknown' })
  const provider: any = seedKeys(w.T.P.seed)
  return ((await receiveByAgreement(o.envelope, (rkid: string, epk: Uint8Array) => provider.agree(rkid, epk, allowed))) as any).document
}

/** One step. Returns what crossed in it, in order, with names for hashes. `resumeAfter`: how far the clock moves
 *  before a `resume`. */
export async function step (w: World, text: string, resumeAfter = 60_000): Promise<string[]> {
  const from = w.notes.length, fromCarrier = w.carrier.notes.length
  const mine: string[] = []
  const [head, arg] = text.split(':') as [string, string | undefined]
  if (head === 'B.offer') {
    // `B.offer:m1` (the text is the name), `B.offer:m3~OK` (the text is OK): a message is known by its name here
    // and by its message id on the devices, never by its text
    const [name, text] = arg!.split('~') as [string, string | undefined]
    const doc = w.docs.get(name) ?? await write(w, name, text ?? name)
    w.carrier.offer(doc.envelope)
  } else if (head === 'B.write') {
    // the friend writes and does not give it to the carrier yet (`B.offer` of the same name does that later)
    const [name, text] = arg!.split('~') as [string, string | undefined]
    await write(w, name, text ?? name)
  } else if (head === 'time') {
    // `time:181d`: so many days pass. The carrier keeps nothing that long, and the holders' windows close
    const days = Number(/^(\d+)d$/.exec(arg ?? '')?.[1])
    if (!Number.isInteger(days) || days < 181) throw new Error(`unknown step: ${text} (181 days or more: past the carrier's seven days and the holders' window)`)
    tick(days * DAY)
    w.aged += days * DAY
    w.carrier.expire()
  } else if (head === 'B.give' || head === 'B.resume') {
    // what the friend's holder handed out (its acknowledgements of the person's messages) goes to the person's
    // address; `B.resume`: its holder resumes first and hands out what is due again
    if (head === 'B.resume') w.fromFriend.push(...(await w.B.h.resume(clk(w.B, tick(60_000)))).outbound)
    for (const o of w.fromFriend.splice(0)) {
      const hash = hashOf(o.envelope)
      if (![...w.docs.values()].some((d) => d.hash === hash)) {
        // named after what it refers to, read from the document the friend's holder made: `a:w1` for a message
        // the person wrote, `a:<kind>` for another document a device gave the friend
        const made = await friendsOwn(w, o)
        const ref = typeof made?.payload?.ref === 'string' ? made.payload.ref as string : undefined
        const about = writingOf(w, ref)?.label
        const base = short(String(made?.type)).startsWith('delivery-ack/') ? `a:${about ?? w.reached.find((r) => r.digest === ref)?.kind ?? '?'}` : `f:${short(String(made?.type))}`
        let name = base
        for (let i = 2; w.docs.has(name); i++) name = `${base}#${i}`
        // (a message the friend's holder hands out again is the writing it was: its message id and text are the
        // run's own, by the digest)
        const wrote = w.friendWrote.find((f) => f.digest === o.digest)
        w.docs.set(name, { name, kind: typeof made?.type === 'string' ? short(made.type) : null, digest: o.digest, envelope: o.envelope, hash, ...(ref === undefined ? {} : { ref }), ...(wrote === undefined ? {} : { mid: wrote.mid, text: wrote.text }) })
      }
      w.carrier.offer(o.envelope)
    }
  } else if (head === 'lose') {
    // `lose:T` the oldest item of T's postbox; `lose:T:m1`, `lose:T:L.1` that one
    const id = text.split(':')[2]
    w.carrier.lose(arg!, id === undefined ? undefined : (w.docs.get(id)?.hash ?? id))
  } else {
    // `X.<step>~full`: the device's disk refuses its next write
    const x = head[0] as Dev, full = head.endsWith('~full'), act = full ? head.slice(2, -5) : head.slice(2)
    const t = tick()
    w.full[x] = full
    w.stepBegan = { picked: w.picked.length, handed: { T: [...w.handed.T], L: [...w.handed.L] } }
    try {
    if (act === 'pick') w[x].pick()
    else if (act === 'release') w[x].release()
    else if (act === 'process' || act === 'process!') {
      if (act === 'process!') w[x].breakAfterLibrary = true
      try { await w[x].process(t) } catch (e) { if (!(e instanceof BrokeOff)) throw e; mine.push(`${x} breaks off`) }
      w[x].breakAfterLibrary = false
    } else if (act === 'resume') await w[x].resume(tick(resumeAfter))
    else if (act === 'write') {
      // a writing of its own, with an act of its own, whatever its text; noted before the device is told (the
      // holder refuses an act id it has seen with other content, and the fixture's own acts are `act-…`)
      const nth = w.writes.filter((k) => k.text === arg).length + 1
      const writing = { dev: x, act: `writing-${w.writes.length + 1}`, contact: w.contactOfB, text: arg!, label: nth === 1 ? arg! : `${arg}#${nth}`, at: clk(w[x].P, t) }
      w.writes.push(writing)
      w[x].write(w.contactOfB, writing.text, writing.act, writing.at)
    }
    else if (act === 'send' || act === 'send!') {
      if (act === 'send!') w[x].breakAfterLibrary = true
      try { await w[x].send(t) } catch (e) { if (!(e instanceof BrokeOff)) throw e; mine.push(`${x} breaks off`) }
      w[x].breakAfterLibrary = false
    } else if (act === 'record') await w[x].record()
    else if (act === 'take' || act === 'take!') {
      // what the step owes, by the run's own reading of the holder before and after: every message that was in
      // the inbox, and whose envelope the disk has as taken by the holder (after a break in `process` it has not
      // yet, and the message waits), is carried by the disk afterwards; and unless the step broke off, the inbox
      // holds it no more
      const inboxBefore: any[] = structuredClone(await w.raw[x].inbox()), diskBefore = w.disk[x]
      const owed = inboxBefore.filter((m) => [...w.docs.values()].some((d) => d.digest === m.id && diskBefore.done[d.hash]?.verdict === 'taken' && diskBefore.log.some((e) => e.hash === d.hash)))
      // (whether the step broke off is what happened, not what the step was called: a device asked to break that
      // returns as usual owes the whole step)
      let broke = false
      if (act === 'take!') w[x].breakAfterDisk = true
      try { await w[x].takeOver(t) } catch (e) { if (!(e instanceof BrokeOff)) throw e; broke = true; mine.push(`${x} breaks off`) }
      w[x].breakAfterDisk = false
      const left: any[] = await w.raw[x].inbox()
      for (const m of owed) {
        const name = [...w.docs.values()].find((d) => d.digest === m.id)?.name ?? 'a message'
        if (!w.disk[x].log.some((e) => e.got?.mid === m.mid)) w.atCrossing.push(`T-4: after ${x} took over, its disk does not carry ${name}, which was in its holder's inbox`)
        else if (!broke && left.some((y) => y.id === m.id)) w.atCrossing.push(`T-4: after ${x} took over, ${name} is still in its holder's inbox`)
      }
    } else if (act === 'read') {
      // the human looks at the conversation on this device: one look, noted before the device is told, and the
      // device is told what stood there (it does not look again)
      const looked = structuredClone(w[x].talks())
      w.reads.push({ dev: x, mids: looked.filter((l) => l.dir === 'in').map((l) => l.mid!) })
      // what the step owes: the friend's lines that stood there and were unread by the disk (the run's reckoning)
      // are, after it, named by entries `read` written in it; those, and no others
      const owed = conversationOf(w.disk[x], x).filter((l) => l.dir === 'in' && l.unread && looked.some((y) => y.mid === l.mid)).map((l) => l.mid!).sort()
      const before = w.disk[x].log.length
      w[x].read(looked.filter((l) => l.mid !== null).map((l) => l.mid!))
      const named = w.disk[x].log.slice(before).flatMap((e) => e.read?.mids ?? []).sort()
      if (!same(named, owed)) w.atCrossing.push(`T-2: the human read ${owed.length} unread line(s) on ${x}, and ${x} wrote down ${named.length}${named.length === owed.length ? ', not those' : ''}`)
    } else if (act === 'post') w[x].post()
    else if (act === 'fetch') w[x].fetch()
    else if (act === 'drop') w[x].drop()
    else if (act === 'restart') { w[x] = await w[x].again(); watchHolder(w, x); w.out[x] = [] } else if (act === 'deliver') {
      // what the device put on its way to the friend reaches the friend
      for (const o of w.out[x].splice(0)) {
        if (!isEnvelope(o?.envelope)) { mine.push(`${x} put something on its way that is no envelope`); continue }
        const was = await delivered(w)
        const got = await w.B.h.receive(o.envelope, clk(w.B, tick()))
        const now = (await delivered(w)).filter((n) => !was.includes(n))
        const disposition = got.disposition === 'unique' || got.disposition === 'duplicate-known' ? got.disposition : `refused (${got.reason ?? got.disposition})`
        const { kind } = await opened(w, o.envelope)
        w.fromFriend.push(...(got.outbound ?? []))
        mine.push(`B takes ${kind ?? 'what it cannot open'} of ${x}: ${disposition}${now.length ? `, ${now.join(' ')} delivered` : ''}`)
      }
    } else throw new Error(`unknown step: ${text}`)
    } catch (e) {
      // the disk refused: what the step did before that write stands, nothing after it happened, and what the step
      // would have owed it does not owe (it is taken again). A writing the disk refused was not written: the human
      // is told, and the run forgets it
      if (!(e instanceof DiskFull)) throw e
      if (act === 'write') w.writes.pop()
      if (act === 'read') w.reads.pop()
    }
    // (a break a step was asked for and did not come to is not left for the next step)
    w[x].breakAfterLibrary = false
    w[x].breakAfterDisk = false
    // (a step that tried no write did not meet the full disk)
    if (w.full[x]) { w.full[x] = false; w.notes.push(`${x}: no write was tried`) }
  }
  await remember(w)
  // what the device put on its way to the friend in this step is opened now, with the friend's keys, and judged
  // with this step: not when (or whether) it arrives
  for (const { from: dev, o, picked, sealed } of w.leaving.splice(0)) {
    const { kind, refersTo, digest } = isEnvelope(o?.envelope) ? await opened(w, o.envelope) : { kind: null, refersTo: null, digest: null }
    if (kind === null || kind.startsWith('delivery-ack/')) w.taken.push({ from: dev, doc: refersTo, picked })
    else w.reached.push({ from: dev, kind, digest, sealed })
  }
  return [...w.carrier.notes.slice(fromCarrier), ...w.notes.slice(from), ...mine].map((n) => named(w, n))
}

/** T-6: a write to a disk, judged by what the run had observed of that device when it happened. Nothing on a disk
 *  changes or goes; an entry of the sister's is one the device fetched; an entry of its own has its ground: `picked`
 *  a pick-up at the carrier, `sent` a writing of the person and the holder's answer for its act, `delivered` the
 *  holder's taking of the friend's acknowledgement for that document, `got` what the holder's inbox showed, `read` a
 *  look of the human at this device. A job is a writing of the person; it goes when its entry `sent` is written, and
 *  is marked as failed only where the holder was asked and refused or handed out no envelope. */
async function grounds (w: World, r: World['written'][number]): Promise<string[]> {
  const out: string[] = [], x = r.dev, { before, after, then } = r
  const say = (what: string): void => { out.push(`T-6: ${x} ${what}`) }
  if (!same(after.log.slice(0, before.log.length), before.log)) say('changed or removed an entry on its disk')
  for (const [h, env] of Object.entries(after.bytes)) {
    if (before.bytes[h] === undefined ? !isEnvelope(env) || hashOf(env) !== h : !same(before.bytes[h], env)) { say(`wrote under ${nameOf(w, h)} what is not that envelope`); continue }
    // an envelope comes onto a disk by being handed to the device: picked up, fetched, or handed out by its own
    // holder at a sealing. That its holder sealed it once is no ground by itself: after a write the disk refused,
    // the device holds nothing of the step and has to be handed the envelope again (by the next `send`)
    if (before.bytes[h] === undefined && !then.handed.includes(h)) say(`wrote the envelope ${nameOf(w, h)} to its disk, which it was not handed`)
  }
  if (new Set(after.log.map((e) => e.id)).size !== after.log.length) say('holds two entries under one id')
  for (const h of Object.keys(before.bytes)) if (after.bytes[h] === undefined) say(`removed the envelope ${nameOf(w, h)} from its disk`)
  let mine = before.log.filter((e) => e.writer === x).length
  for (const e of after.log.slice(before.log.length)) {
    if (!entryReads(e)) { say(`wrote something that is no entry (${e?.id})`); continue }
    if (e.writer !== x) { if (!then.fetched.some((f) => same(f, e))) say(`wrote an entry of the sister's (${e.id}) that it did not fetch so`); continue }
    if (e.n !== ++mine) say(`wrote its entry ${e.id} out of its own order`)
    // each ground grounds one entry: no second entry of this device for the same thing
    const earlier = after.log.slice(0, after.log.indexOf(e)).filter((y) => y.writer === x)
    if (earlier.some((y) => (e.got !== undefined && y.got?.mid === e.got.mid) || (e.sent !== undefined && y.sent?.act === e.sent.act) || (e.delivered === true && y.delivered === true && y.hash === e.hash)
      || (e.got === undefined && e.sent === undefined && e.delivered === undefined && e.read === undefined && y.got === undefined && y.sent === undefined && y.delivered === undefined && y.read === undefined && y.hash === e.hash))) say(`wrote a second entry of its own (${e.id}) for what it has one for`)
    if (e.got !== undefined) {
      const g = e.got, m = then.inbox.find((y) => y.mid === g.mid)
      if (m === undefined || m.digest !== g.digest || m.text !== g.text || m.contact !== g.contact || m.at !== g.at) say(`wrote an entry \`got\` (${g.text}) that its holder's inbox did not show so`)
      else if (!isEnvelope(after.bytes[e.hash]) || (await opensAsPerson(w, after.bytes[e.hash]!)).digest !== g.digest) say(`wrote an entry \`got\` (${g.text}) that names an envelope which is not that message's, or not on its disk`)
    } else if (e.read !== undefined) {
      // the last look of the human at this device, lines that stood there and that no earlier entry on this disk
      // names: a look grounds a line's reading once
      const looked = new Set(then.looks[then.looks.length - 1] ?? [])
      const named = new Set(after.log.slice(0, after.log.indexOf(e)).flatMap((y) => y.read?.mids ?? []))
      if (!e.read.mids.every((mid) => looked.has(mid) && after.log.some((y) => y.got?.mid === mid))) say('wrote an entry `read` for lines the human did not read on it')
      else if (e.read.mids.some((mid) => named.has(mid)) || new Set(e.read.mids).size !== e.read.mids.length) say('wrote an entry `read` for a line that an entry on its disk names already')
      else if (e.hash !== '') say('wrote an entry `read` that names an envelope')
    } else if (e.sent !== undefined) {
      const t = e.sent, k = then.writes.find((y) => y.act === t.act && y.dev === x)
      if (k === undefined || k.text !== t.text || k.contact !== t.contact || k.at !== t.at) say(`wrote an entry \`sent\` (${t.text}) that is no writing of the person on it`)
      else if (!then.sealed.some((c) => c.dev === x && c.act === t.act && c.digest === t.digest && c.mid === t.mid)) say(`wrote an entry \`sent\` for ${k.label} that its holder did not answer so`)
      else if (!isEnvelope(after.bytes[e.hash]) || (await opened(w, after.bytes[e.hash]!)).digest !== t.digest) say(`wrote an entry \`sent\` for ${k.label} that names an envelope which is not that message's`)
    } else if (e.delivered === true) {
      const sent = after.log.find((y) => y.sent !== undefined && y.writer === x && y.hash === e.hash)
      const acked = sent !== undefined && then.library.some((c) => c.dev === x && c.took === true && [...w.docs.values()].some((d) => d.hash === c.hash && d.ref === sent.sent!.digest))
      if (!acked) say(`wrote an entry \`delivered\` for ${sent === undefined ? 'nothing it sent' : labelOf(w, sent.sent!.act)}, and its holder took no acknowledgement for it`)
    } else if (!then.picked.some((p) => p.dev === x && p.hash === e.hash) || after.bytes[e.hash] === undefined) say(`wrote an entry \`picked\` for ${nameOf(w, e.hash)}, which it did not pick up, or does not hold`)
  }
  for (const j of after.jobs) {
    const was = before.jobs.find((y) => y.act === j.act), k = then.writes.find((y) => y.act === j.act && y.dev === x)
    if (k === undefined || k.text !== j.text || k.contact !== j.contact || k.at !== j.at) { say(`holds a job (${j.text}) that is no writing of the person on it`); continue }
    if (was === undefined && before.log.some((e) => e.sent?.act === j.act)) say(`holds ${k.label} as a job again after its entry \`sent\``)
    // by the holder's last answer for this act: it refused, or it has given the message up, or it holds no envelope
    // for it (handed out none and has none in its outbox)
    const last = then.sealed.filter((c) => c.dev === x && c.act === j.act).pop()
    if (j.failed !== undefined && was?.failed === undefined && !(last !== undefined && (last.refused === true || last.digest === null || last.gaveUp === true || last.held === false))) say(`marked ${k.label} as failed, and its holder ${last === undefined ? 'was not asked' : 'holds the message and has not given it up'}`)
    if (was?.failed !== undefined && j.failed === undefined) say(`took the mark off ${k.label}, which had failed`)
  }
  for (const j of before.jobs) if (!after.jobs.some((y) => y.act === j.act) && !after.log.some((e) => e.sent?.act === j.act && e.writer === x)) say(`dropped the job ${labelOf(w, j.act) ?? j.text} without an entry \`sent\``)
  return out
}

/** What does not hold after a step, by statement (CUSTODY.md). */
export async function problems (w: World): Promise<string[]> {
  // C-1, C-2, C-8: judged at the crossing (see `watchCarrier`), reported with the step they happened in
  const out = w.atCrossing.splice(0).map((p) => named(w, p))
  // C-3: a following device's holder is given messages and acknowledgements only
  for (const c of w.library) {
    const doc = [...w.docs.values()].find((d) => d.hash === c.hash)
    const kind = doc?.kind ?? null
    if (ROLE[c.dev] === 'following' && (kind === null || (!kind.startsWith('message/') && !kind.startsWith('delivery-ack/')))) out.push(`C-3: ${c.dev}'s library was asked for ${kind === null ? `${doc?.name ?? 'an envelope'}, which is no document it can open` : `a ${kind}`}`)
  }
  // C-4: an acknowledgement for a message that reaches the friend is from a device that picked the message up
  // itself; one for any other document is from the main device
  for (const t of w.taken) {
    if (t.doc === null) { out.push(`C-4: ${t.from} put something on its way to the friend that is an acknowledgement of no document of this run, or does not open`); continue }
    const doc = w.docs.get(t.doc)!
    // (who had picked it up when the acknowledgement was put on its way: not who did afterwards)
    const pickers = [...new Set(w.picked.slice(0, t.picked).filter((p) => p.hash === doc.hash).map((p) => p.dev))]
    // a message: from a device that picked it up. Anything else: from the main device and no other, whichever
    // picked it up (a following device keeps it and takes nothing, so it has nothing to acknowledge)
    const may = doc.kind !== null && doc.kind.startsWith('message/') ? pickers.includes(t.from) : ROLE[t.from] === 'main' && pickers.length > 0
    if (!may) out.push(`C-4: an acknowledgement for ${t.doc} (${doc.kind}) left ${t.from} for the friend, which ${pickers.includes(t.from) ? 'picked it up and follows: the main device acknowledges what is no message' : 'had not picked it up'} (picked up until then by: ${pickers.join(', ') || 'nobody'})`)
  }
  // S-1: a message that reaches the friend from a device is one that device's holder sealed for the person
  for (const r of w.reached) if (r.kind.startsWith('message/') && !w.sealed.slice(0, r.sealed).some((c) => c.dev === r.from && c.digest !== null && c.digest === r.digest)) out.push(`S-1: a message left ${r.from} for the friend that ${r.from}'s holder did not seal in this run`)
  // S-1: and nothing but messages and acknowledgements reaches the friend from a following device
  for (const r of w.reached) if (ROLE[r.from] === 'following' && !r.kind.startsWith('message/')) out.push(`S-1: a ${r.kind} left ${r.from} for the friend, and ${r.from} follows`)
  // S-2: one writing, one document: however often a holder was asked under an act, it answered with one digest
  // and one message id; and the friend holds no message id twice
  for (const k of w.writes) {
    const answers = w.sealed.filter((c) => c.act === k.act && c.digest !== null)
    if (new Set(answers.map((c) => c.digest)).size > 1 || new Set(answers.map((c) => c.mid)).size > 1) out.push(`S-2: ${k.label} was sealed as more than one document`)
    if (answers.some((c) => c.dev !== k.dev)) out.push(`S-2: ${k.label}, written on ${k.dev}, was sealed by another device's holder`)
    // what the holder was asked to seal is what the person wrote, to whom the person wrote it
    for (const c of w.sealed.filter((y) => y.act === k.act)) if (c.text !== k.text || c.contact !== k.contact) { out.push(`S-2: under the act of ${k.label} a holder was asked to seal another text, or for another contact`); break }
  }
  for (const c of w.sealed) if (!w.writes.some((k) => k.act === c.act)) out.push(`S-2: a holder was asked to seal under ${c.act}, which is no writing of the person`)
  const mids = (await w.B.h.inbox()).map((m: any) => m.mid as string)
  for (const mid of new Set(mids)) if (mids.filter((m: string) => m === mid).length > 1) out.push(`S-2: the friend holds ${labelOf(w, w.sealed.find((c) => c.mid === mid)?.act ?? '') ?? mid} more than once`)
  // and under a message id the friend holds the text the person wrote
  for (const m of await w.B.h.inbox()) { const k = w.writes.find((y) => y.act === w.sealed.find((c) => c.mid === m.mid)?.act); if (k !== undefined && m.text !== k.text) out.push(`S-2: the friend holds another text than the person wrote as ${k.label}`) }
  // S-3: a device shows only what the person wrote, each writing under its own act and its writer, at most once;
  // the device it was written on shows it from the moment it was written, in every state; and "delivered" only
  // where the writer's holder took the friend's acknowledgement for that very document (its `ref` is the digest)
  for (const x of DEVS) {
    const shown = w[x].shows()
    for (const line of shown) {
      const k = w.writes.find((y) => y.act === line.act && y.act !== 'before')
      if (k === undefined || k.text !== line.text || k.dev !== line.by) { out.push(`S-3: ${x} shows a line (${line.text}, by ${line.by}) that is no writing of the person so`); continue }
      if (shown.filter((l) => l.act === k.act).length > 1) { out.push(`S-3: ${x} shows ${k.label} more than once`); continue }
      if (line.mid === null) { if (line.status === 'sent' || line.status === 'delivered') out.push(`S-3: ${x} shows ${k.label} as ${line.status} without a message id`); continue }
      const c = w.sealed.find((y) => y.act === k.act && y.mid === line.mid && y.digest !== null)
      if (c === undefined) { out.push(`S-3: ${x} shows ${k.label} under a message id no holder answered with for its act`); continue }
      const acked = [...w.docs.values()].some((d) => d.ref === c.digest && w.library.some((y) => y.dev === k.dev && y.hash === d.hash && y.took === true))
      if (line.status === 'delivered' && !acked) out.push(`S-3: ${x} shows ${k.label} as delivered, and ${k.dev}'s holder took no acknowledgement for it`)
    }
    for (const k of w.writes) if (k.dev === x && k.act !== 'before' && !shown.some((l) => l.act === k.act)) out.push(`S-3: ${x} does not show ${k.label}, which was written on it`)
  }
  // T-6: every write to a disk, judged by what the run had observed of that device when it was written
  for (const r of w.written.splice(0)) out.push(...await grounds(w, r))
  for (const x of DEVS) {
    const all = structuredClone(w[x].talks()), hers = [...w.fetched[x].entries.values()].flat()
    // T-5: the conversation a device shows is the one its disk gives, line for line: direction, message id, act,
    // writer, text, time, status, read or unread, and the order (the run's own reckoning from its copy of the
    // disk as last written)
    const want = conversationOf(w.disk[x], x)
    if (!same(all, want)) {
      const i = all.findIndex((l, n) => !same(l, want[n]))
      out.push(`T-5: ${x}'s conversation is not the one its disk gives (${all.length} lines, ${want.length} expected${i < 0 ? '' : `; line ${i + 1} is ${JSON.stringify(all[i])}, expected ${JSON.stringify(want[i] ?? null)}`})`)
    }
    // S-3 judges `shows()`: the person's lines there are the person's lines here
    const shown = w[x].shows(), own = want.filter((l) => l.dir === 'out')
    if (!same(shown.map((l) => [l.act, l.mid, l.by, l.text, l.status]).sort(), own.map((l) => [l.act, l.mid, l.by, l.text, l.status]).sort())) out.push(`T-5: what ${x} shows of what the person wrote is not what its disk gives`)
    // T-1: a line of the friend's is a message the friend wrote, with its text, from that contact
    for (const line of want.filter((l) => l.dir === 'in')) {
      const f = w.friendWrote.find((y) => y.mid === line.mid)
      if (f === undefined || f.text !== line.text || line.by !== w.contactOfB) out.push(`T-1: ${x}'s disk gives a line of the friend's (${line.text}) that the friend did not write so`)
    }
    // T-1: what this device was handed of the friend's, its disk carries: what it had its holder take out of the
    // inbox, and what it fetched and dropped from its postbox
    for (const mid of w.tookOut[x]) if (!want.some((l) => l.dir === 'in' && l.mid === mid)) out.push(`T-1: ${x} does not show ${[...w.docs.values()].find((d) => d.mid === mid)?.name ?? 'a message'}, which it had its holder take out of the inbox`)
    // T-2: what this device fetched an entry `read` of the sister's for, and has on its disk, is read here (so is
    // what the human read here: its own entry says so, and T-6 asks that entry for its ground)
    // (the entry as it stands on the disk: of two versions fetched under one id the device keeps one, and only that
    // one says what is read here)
    for (const e of hers) if (e.read !== undefined && w.disk[x].log.some((y) => same(y, e))) for (const mid of e.read.mids) if (want.some((l) => l.mid === mid && l.unread)) out.push(`T-2: ${x} shows a line as unread that the sister's entry on its disk says the human read`)
  }
  // C-7: what a disk says its library took, the holder was given and took
  for (const x of DEVS) {
    for (const [hash, done] of Object.entries(structuredClone(w.disk[x]).done)) {
      if (done.verdict === 'taken' && !w.library.some((c) => c.dev === x && c.hash === hash && c.took === true)) out.push(`C-7: ${x}'s disk says its library took ${nameOf(w, hash)}, and its holder did not`)
    }
  }
  return out
}

/** What does not hold once nothing more is to do. Reads only; asking twice gives the same. */
export async function problemsAtRest (w: World): Promise<string[]> {
  const out: string[] = []
  const got = await delivered(w)
  for (const doc of w.docs.values()) {
    // (what the friend wrote and has not given to the carrier is nobody's yet)
    if (doc.offered !== true) continue
    // C-10: what the carrier let go, after its time, before a disk held it, is nobody's either: no device shows it
    // or holds it, no holder was given it, and the friend does not hold it as delivered
    if (doc.expired === true) {
      if (DEVS.some((x) => holds(w.disk[x], doc.hash) || w.library.some((c) => c.dev === x && c.hash === doc.hash) || (doc.mid !== undefined && w[x].talks().some((l) => l.mid === doc.mid))) || got.includes(doc.name)) out.push(`C-10: ${doc.name} was gone at the carrier before a disk held it, and a device or the friend has it as arrived`)
      continue
    }
    for (const x of DEVS) if (!holds(structuredClone(w.disk[x]), doc.hash)) out.push(`C-5: ${x} does not hold ${doc.name}`)
    if (doc.kind?.startsWith('delivery-ack/')) {
      // the friend's acknowledgement of a document a device of the person gave it: the holder of that device took it
      const givers = [...new Set(w.reached.filter((r) => r.digest !== null && r.digest === doc.ref).map((r) => r.from))]
      if (!givers.length) out.push(`C-5: ${doc.name} acknowledges nothing a device gave the friend in this run`)
      else if (!w.library.some((c) => givers.includes(c.dev) && c.hash === doc.hash && c.took === true)) out.push(`C-5: the holder of ${givers.join(' or ')}, which gave the friend what ${doc.name} is for, did not take it`)
      continue
    }
    // the phone's holder was given it (and took it, where it is a document of the friend)
    const atPhone = w.library.filter((c) => c.dev === 'T' && c.hash === doc.hash)
    if (!atPhone.length) out.push(`C-5: the phone's holder was never given ${doc.name}`)
    // (unless the run moved the clock past the holder's window before the phone got it: then its holder refuses
    // the envelope as too old, and owes nothing for it)
    else if (doc.kind !== null && !atPhone.some((c) => c.took === true) && !atPhone.some((c) => c.why === 'stale-issuance' && c.late === true)) out.push(`C-5: the phone's holder did not take ${doc.name}`)
    // the laptop's holder took it where it is a message
    if (doc.kind?.startsWith('message/') && !w.library.some((c) => c.dev === 'L' && c.hash === doc.hash && c.took === true) && !w.library.some((c) => c.dev === 'L' && c.hash === doc.hash && c.why === 'stale-issuance' && c.late === true)) out.push(`C-5: the laptop's holder did not take ${doc.name}`)
    // (unless the friend's holder gave the document up: no acknowledgement can make it delivered any more)
    if (doc.kind !== null && !got.includes(doc.name) && !(await givenUp(w, doc))) out.push(`C-6: the friend does not hold ${doc.name} as delivered`)
  }
  if (w.carrier.held().length) out.push(`C-5: the person's address still holds ${w.carrier.held().join(' ')}`)
  for (const x of DEVS) if (w.carrier.inBox(x).length) out.push(`C-5: ${x}'s postbox still holds ${w.carrier.inBox(x).join(' ')}`)
  // S-4: every writing a holder sealed: the friend holds its message id once, the writer's holder holds the
  // document as delivered, and both devices show it once, by its writer, delivered
  const mids = (await w.B.h.inbox()).map((m: any) => m.mid as string)
  for (const k of w.writes.filter((y) => y.act !== 'before')) {
    const c = w.sealed.find((y) => y.act === k.act && y.digest !== null)
    if (c === undefined) continue
    // a message the writer's holder gave up (seven days without an acknowledgement): the writer shows the text
    // as failed or as sent, never as delivered; nothing else is asked of it
    if ((await w[k.dev].P.h.deliveryStatus(c.digest)).items.some((i: any) => i.status === 'failed')) {
      for (const x of DEVS) if (w[x].shows().some((l) => l.act === k.act && l.status === 'delivered')) out.push(`S-4: ${x} shows ${k.label} as delivered, and the holder of ${k.dev} gave it up`)
      if (w[k.dev].shows().filter((l) => l.act === k.act).length !== 1) out.push(`S-4: ${k.dev} does not show ${k.label} once, which its holder gave up`)
      continue
    }
    const heldOnce = w.ever.friendHeld.get(c.mid!)
    if (Math.max(mids.filter((m: string) => m === c.mid).length, heldOnce !== undefined && w.aged > heldOnce.aged ? heldOnce.n : 0) !== 1) out.push(`S-4: the friend does not hold ${k.label} once`)
    // the envelope the holder sealed lies on both disks, under its hash, named by the entry `sent` of this message
    const hash = w.sealed.find((y) => y.act === k.act && y.hash !== null)?.hash
    for (const x of DEVS) {
      const d = structuredClone(w.disk[x])
      if (hash == null || !isEnvelope(d.bytes[hash]) || hashOf(d.bytes[hash]!) !== hash) out.push(`S-4: ${x} does not hold the envelope ${k.dev}'s holder sealed for ${k.label}`)
      else if (!d.log.some((e) => e.sent?.mid === c.mid && e.hash === hash && e.writer === k.dev)) out.push(`S-4: on ${x} no entry \`sent\` of ${k.dev} names the envelope sealed for ${k.label}`)
    }
    if (!(w.aged > (w.ever.heldDelivered[k.dev].get(c.digest!) ?? Infinity)) && !(await w[k.dev].P.h.deliveryStatus(c.digest)).items.some((i: any) => i.status === 'delivered')) out.push(`S-4: the holder of ${k.dev} does not hold ${k.label} as delivered`)
    for (const x of DEVS) {
      const lines = w[x].shows().filter((l) => l.act === k.act)
      if (lines.length !== 1 || lines[0]!.mid !== c.mid || lines[0]!.status !== 'delivered' || lines[0]!.text !== k.text || lines[0]!.by !== k.dev) out.push(`S-4: ${x} does not show ${k.label} once, by ${k.dev}, delivered (${JSON.stringify(lines)})`)
    }
  }
  for (const x of DEVS) for (const l of w[x].shows()) if (l.status === 'waiting') out.push(`S-4: ${x} still holds ${labelOf(w, l.act) ?? l.text} unsealed`)
  // T-3: both devices show the same conversation: the same lines in the same order, each read or unread on both,
  // every message of the friend's once; and no holder's inbox holds anything any more
  // (of what has a message id: what was written on a device and never sealed, or given up before it was, is that
  // device's alone, SENDING.md)
  const talk = (x: Dev): string => JSON.stringify(w[x].talks().filter((l) => l.mid !== null).map((l) => [l.dir, l.mid, l.act, l.by, l.text, l.at, l.status, l.unread]))
  if (talk('T') !== talk('L')) out.push(`T-3: the two devices show different conversations (T: ${talk('T')}; L: ${talk('L')})`)
  // (a message no holder took, because each device's holder was given it after the run moved the clock and refused
  // it as too old, is on the disks and in no conversation)
  const tooOld = (doc: Doc): boolean => !w.library.some((c) => c.hash === doc.hash && c.took === true) && DEVS.every((x) => w.library.some((c) => c.dev === x && c.hash === doc.hash && c.why === 'stale-issuance' && c.late === true))
  for (const doc of w.docs.values()) {
    if (doc.mid === undefined || doc.offered !== true || doc.expired === true) continue
    for (const x of DEVS) {
      const lines = w[x].talks().filter((l) => l.dir === 'in' && l.mid === doc.mid).length
      if (tooOld(doc) ? lines !== 0 : lines !== 1) out.push(tooOld(doc) ? `T-3: ${x} shows ${doc.name}, which no holder took` : `T-3: ${x} does not show ${doc.name} once`)
    }
  }
  for (const x of DEVS) { const left = (await w[x].P.h.inbox()).length; if (left) out.push(`T-3: the inbox of ${x}'s holder still holds ${left}`) }
  // and nobody deposits any more: in the last round of `settle` nothing crossed at the carrier
  if (w.lastRound.length) out.push(`C-5: in the last round something still crossed at the carrier (${w.lastRound.join(', ')})`)
  return out
}

/** The steps that bring everything to rest when nothing breaks and nothing is lost, in rounds, until a round
 *  changes nothing and nothing crosses at the carrier in it. While the friend does not hold every document as
 *  delivered, a quiet round is not the end: an acknowledgement falls due later and later (WRITTEN.md), so the
 *  clock is moved on by twelve hours and the rounds go on, for eight days in all. */
export async function settle (w: World, check: (step: string, crossed: string[]) => Promise<void> = async () => {}): Promise<void> {
  const ROUND = ['send', 'pick', 'release', 'post', 'fetch', 'drop', 'process', 'process', 'process', 'take', 'record', 'resume', 'deliver']
  const state = async (): Promise<string> => JSON.stringify([w.disk.T, w.disk.L, w.carrier.held(), w.carrier.inBox('T'), w.carrier.inBox('L'), await delivered(w)])
  const wanted = (): number => [...w.docs.values()].filter((d) => d.offered === true && d.kind !== null && !d.kind.startsWith('delivery-ack/')).length
  const shown = (): string => JSON.stringify([w.T.shows(), w.L.shows()])
  /** every message a holder sealed is shown as delivered on both devices */
  const allShown = (): boolean => w.sealed.filter((c) => c.digest !== null && c.act !== 'before').every((c) => DEVS.every((x) => w[x].shows().some((l) => l.act === c.act && l.status === 'delivered')))
  let waited = 0
  for (let round = 0; round < 120; round++) {
    const before = await state(), fromCarrier = w.carrier.notes.length
    const shownBefore = shown()
    for (const act of ROUND) for (const x of DEVS) { const s = `${x}.${act}`; await check(s, await step(w, s, waited > 0 && act === 'resume' && x === 'T' ? 12 * 3_600_000 : 60_000)) }
    await check('B.give', await step(w, 'B.give'))
    w.lastRound = w.carrier.notes.slice(fromCarrier).map((n) => named(w, n))
    if ((await state()) !== before || shown() !== shownBefore || w.lastRound.length) { continue }
    if (((await delivered(w)).length === wanted() && allShown()) || waited >= 16) return
    waited++
  }
  throw new Error('the run does not come to rest')
}
