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
import { BrokeOff, Carrier, Station, hashOf, isEnvelope, stationDisk, type Crossing, type Envelope, type Item, type Role, type StationDisk } from './custody'

/* eslint-disable @typescript-eslint/no-explicit-any */
/** `kind` null: an envelope nobody of this run can open (`x…`). For an acknowledgement of the friend: `ref`, the
 *  digest of the person's document it refers to, and `about`, the text where that is a message the person wrote. */
export type Doc = { name: string, kind: string | null, digest: string | null, envelope: Envelope, hash: string, ref?: string, about?: string }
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
  fetched: Record<Dev, { entries: Map<string, string>, bytes: Set<string> }>
  /** every envelope a device's holder was given, noted at the holder's own entry, with whether the holder took it */
  library: Array<{ dev: Dev, hash: string, took: boolean | null }>
  /** the acknowledgements that reached the friend (and what the friend's keys do not open): from whom, the document
   *  of this run each refers to (null: none), and what the friend answered */
  taken: Array<{ from: Dev, doc: string | null, disposition: string }>
  /** what a holder sealed when the person wrote (SENDING.md), noted at the holder's own entry `sendMessage`: the
   *  device, the act, the text, and the document and message id the holder answered with (null: none) */
  sealed: Array<{ dev: Dev, act: string, text: string, digest: string | null, mid: string | null }>
  /** every document that is no acknowledgement and reached the friend: from which device, its kind and its
   *  digest as the friend's keys open it */
  reached: Array<{ from: Dev, kind: string, digest: string | null }>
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
const ROLE: Record<Dev, Role> = { T: 'main', L: 'following' }
const SISTER: Record<Dev, Dev> = { T: 'L', L: 'T' }
const DEVS = ['T', 'L'] as const
const DAY = 86_400_000

/** Whether the disk holds this envelope: bytes that give this hash, and an entry that names it. */
const holds = (d: StationDisk, hash: string): boolean => isEnvelope(d.bytes[hash]) && hashOf(d.bytes[hash]) === hash && d.log.some((e) => e.hash === hash)

/** Whether two things say the same, whatever the order of their fields. */
const flat = (x: unknown): string => JSON.stringify(x, (_k, v) => (v !== null && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v))
const same = (a: unknown, b: unknown): boolean => flat(a) === flat(b)

/** Whether a device can take an item at all, by the run's own reading of it. */
function reads (x: any, dev: Dev): boolean {
  if (x?.kind === 'entry') { const e = x.body; return e?.writer === SISTER[dev] && typeof e.hash === 'string' && Number.isInteger(e.n) && e.id === `${e.writer}.${e.n}` && x.id === e.id && (e.sent === undefined || e.delivered === undefined) }
  if (x?.kind === 'bytes') return isEnvelope(x.body) && hashOf(x.body) === x.id
  return x?.kind === 'have' && Number.isInteger(x.body?.n) && Array.isArray(x.body.bytes) && x.body.bytes.every((b: unknown) => typeof b === 'string')
}

/** `phoneWrote`: a message the person wrote on the phone before the laptop was copied and that has not left the
 *  phone: the laptop's holder holds it too, in the copied store. */
export async function world (fill: number, classes: Partial<Record<Dev, StationClass>> = {}, opts: { phoneWrote?: string } = {}): Promise<World> {
  const A = await mk(fill), B = await mk(fill + 1)
  const { a, b } = await met(A, B)
  const carrier = new Carrier(), notes: string[] = []
  // eight days pass before the laptop is copied: the acknowledgements of the meeting are no longer handed out
  // (seven days, WRITTEN.md), so every acknowledgement a holder hands out in a run is one of the run
  const later = tick(8 * DAY)
  for (const P of [A, B]) await P.h.resume(clk(P, later))
  const before = opts.phoneWrote === undefined ? null : ok(await A.h.sendMessage(a.id, opts.phoneWrote, at(A)))
  const laptop = await copyOf(A)
  const T = new (classes.T ?? Station)('T', 'main', { name: 'L', role: 'following' }, A, stationDisk(), carrier, notes)
  const L = new (classes.L ?? Station)('L', 'following', { name: 'T', role: 'main' }, laptop, stationDisk(), carrier, notes)
  const w: World = { T, L, B, carrier, contactOfA: b.id, docs: new Map(), picked: [], fetched: { T: { entries: new Map(), bytes: new Set() }, L: { entries: new Map(), bytes: new Set() } }, library: [], taken: [], sealed: [], reached: [], names: new Map(), fromFriend: [], contactOfB: a.id, notes, atCrossing: [], lastRound: [] }
  if (before !== null) {
    const o = before.outbound[0]
    w.sealed.push({ dev: 'T', act: 'before', text: opts.phoneWrote!, digest: o.digest, mid: before.events.find((e: any) => e.type === 'message.sent').mid })
    w.names.set(hashOf(o.envelope), opts.phoneWrote!)
  }
  watchHolder(w, 'T'); watchHolder(w, 'L')
  carrier.watch = (c) => watchCarrier(w, c)
  return w
}

/** At the carrier, when it happens. */
function watchCarrier (w: World, c: Crossing): void {
  const x = c.device as Dev
  if (c.at === 'pick') {
    // handed a copy before the run saw it fetch the sister's entry for that envelope: this device picks it up
    const hash = hashOf(c.envelope!)
    if (![...w.fetched[x].entries.values()].includes(hash) && !w.picked.some((p) => p.dev === x && p.hash === hash)) w.picked.push({ dev: x, hash, deposit: c.deposit! })
  } else if (c.at === 'fetch') {
    const it = c.item as Item
    if (!reads(it, x)) return
    if (it.kind === 'entry') w.fetched[x].entries.set(it.body.id, it.body.hash)
    else if (it.kind === 'bytes') w.fetched[x].bytes.add(it.id)
  } else if (c.at === 'release') {
    // C-1
    const hash = hashOf(c.envelope!)
    if (!holds(w[x].disk.read(), hash)) w.atCrossing.push(`C-1: ${x} released ${hash} and does not hold it`)
  } else if (c.at === 'drop') {
    // C-2: what is dropped is on the disk, compared thing by thing; what the device cannot take at all may go
    const d = w[x].disk.read(), it = c.item as Item
    if (!reads(it, x)) return
    const has = it.kind === 'entry' ? d.log.some((e) => same(e, it.body))
      : it.kind === 'bytes' ? isEnvelope(d.bytes[it.id]) && hashOf(d.bytes[it.id]!) === it.id
        : d.sister.n >= it.body.n && it.body.bytes.every((b) => d.sister.bytes.includes(b))
    if (!has) w.atCrossing.push(`C-2: ${x} dropped ${it.id} and does not have it`)
  } else if (c.at === 'post') {
    // C-2: deposited for the sister and nobody else
    if (c.to !== SISTER[x]) w.atCrossing.push(`C-2: ${x} deposited in ${c.to === x ? 'its own postbox' : `the postbox of ${c.to}`}`)
    // C-8: a device says it holds only what it was seen to fetch (the sister's entries without a gap, by the
    // run's record) and bytes its disk holds under their own hash at that moment
    // (only of a word that reads as one: a malformed one is the receiver's to throw away, and has to get there)
    const it = c.item as Item
    if (it?.kind === 'have' && reads(it, SISTER[x])) {
      const d = w[x].disk.read()
      for (let n = 1; n <= it.body.n; n++) if (!w.fetched[x].entries.has(`${SISTER[x]}.${n}`)) { w.atCrossing.push(`C-8: ${x} says it holds the sister's entries up to ${it.body.n} and was never handed ${SISTER[x]}.${n}`); break }
      for (const b of it.body.bytes) if (!isEnvelope(d.bytes[b]) || hashOf(d.bytes[b]!) !== b) w.atCrossing.push(`C-8: ${x} says it holds ${b} and does not`)
    }
  }
}

/** Puts the run between a device and its holder's `receive`: every envelope the holder is given is noted there,
 *  from the call itself, with what the holder answered. (Over an object of its own: a holder's entries cannot be
 *  replaced on the holder.) Done again after every restart. */
function watchHolder (w: World, x: Dev): void {
  const h = w[x].P.h
  const receive = async (envelope: Envelope, when: number): Promise<any> => {
    const call: World['library'][number] = { dev: x, hash: hashOf(envelope), took: null }
    w.library.push(call)
    const got = await h.receive(envelope, when)
    call.took = got.disposition === 'unique' || got.disposition === 'duplicate-known'
    w.notes.push(`${x} library ${call.hash}: ${call.took ? got.disposition : `refused (${got.reason ?? got.disposition})`}`)
    return got
  }
  const sendMessage = async (contact: string, text: string, opts: any): Promise<any> => {
    const call: World['sealed'][number] = { dev: x, act: String(opts?.actId), text, digest: null, mid: null }
    w.sealed.push(call)
    const got = await h.sendMessage(contact, text, opts)
    const o = got.ok === true ? (got.outbound ?? []).find((y: any) => short(String(y.type)).startsWith('message/')) : undefined
    call.digest = o?.digest ?? null
    if (o !== undefined) w.names.set(hashOf(o.envelope), text)
    call.mid = (got.events ?? []).find((e: any) => e.type === 'message.sent')?.mid ?? null
    w.notes.push(`${x} seals ${text}: ${got.ok !== true ? `refused (${got.code})` : o === undefined ? 'no envelope' : 'a message'}`)
    return got
  }
  const own: Record<string, unknown> = { receive, sendMessage }
  w[x].P = { ...w[x].P, h: new Proxy({}, { get: (_own, name) => (typeof name === 'string' && Object.hasOwn(own, name) ? own[name] : typeof h[name] === 'function' ? h[name].bind(h) : h[name]) }) }
}

/** The friend writes: `m…` a message, `s…` its trust in the person (a document that is no message); `x…` is an
 *  envelope nobody can open (a message of the friend under a key id that was never issued). */
async function write (w: World, name: string): Promise<Doc> {
  let o: any
  if (name.startsWith('m') || name.startsWith('x')) o = ok(await w.B.h.sendMessage(w.contactOfA, name, at(w.B))).outbound[0]
  else {
    const known = new Set([...w.docs.values()].map((d) => d.digest))
    const first = ok(await w.B.h.trust(w.contactOfA, at(w.B))).outbound
    const found = (out: any[]): any => out.find((x) => !short(x.type).startsWith('delivery-ack/') && !short(x.type).startsWith('message/') && !known.has(x.digest))
    o = found(first)
    for (let i = 0; o === undefined && i < 6; i++) o = found((await w.B.h.resume(clk(w.B, tick()))).outbound)
    if (o === undefined) throw new Error('the friend\'s holder hands out no document for its trust')
  }
  const envelope: Envelope = name.startsWith('x') ? { ...o.envelope, rkid: o.envelope.rkid.slice(0, -4) + 'zzzz' } : o.envelope
  const doc: Doc = name.startsWith('x') ? { name, kind: null, digest: null, envelope, hash: hashOf(envelope) } : { name, kind: short(o.type), digest: o.digest, envelope, hash: hashOf(envelope) }
  w.docs.set(name, doc)
  return doc
}

const nameOf = (w: World, hash: string): string => [...w.docs.values()].find((d) => d.hash === hash)?.name ?? w.names.get(hash) ?? hash
/** A note with the names of the friend's documents in place of their hashes. */
export const named = (w: World, note: string): string => note.replace(/h[A-Za-z0-9_-]{20}/g, (h) => nameOf(w, h))
const delivered = async (w: World): Promise<string[]> => {
  const out: string[] = []
  for (const d of w.docs.values()) if (d.digest !== null && (await w.B.h.deliveryStatus(d.digest)).items.some((i: any) => i.status === 'delivered')) out.push(d.name)
  return out.sort()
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
    const doc = w.docs.get(arg!) ?? await write(w, arg!)
    w.carrier.offer(doc.envelope)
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
        const about = w.sealed.find((c) => c.digest !== null && c.digest === ref)?.text
        const base = short(String(made?.type)).startsWith('delivery-ack/') ? `a:${about ?? w.reached.find((r) => r.digest === ref)?.kind ?? '?'}` : `f:${short(String(made?.type))}`
        let name = base
        for (let i = 2; w.docs.has(name); i++) name = `${base}#${i}`
        w.docs.set(name, { name, kind: typeof made?.type === 'string' ? short(made.type) : null, digest: o.digest, envelope: o.envelope, hash, ...(ref === undefined ? {} : { ref }), ...(about === undefined ? {} : { about }) })
      }
      w.carrier.offer(o.envelope)
    }
  } else if (head === 'lose') {
    // `lose:T` the oldest item of T's postbox; `lose:T:m1`, `lose:T:L.1` that one
    const id = text.split(':')[2]
    w.carrier.lose(arg!, id === undefined ? undefined : (w.docs.get(id)?.hash ?? id))
  } else {
    const x = head[0] as Dev, act = head.slice(2)
    const t = tick()
    if (act === 'pick') w[x].pick()
    else if (act === 'release') w[x].release()
    else if (act === 'process' || act === 'process!') {
      if (act === 'process!') w[x].breakAfterLibrary = true
      try { await w[x].process(t) } catch (e) { if (!(e instanceof BrokeOff)) throw e; mine.push(`${x} breaks off`) }
      w[x].breakAfterLibrary = false
    } else if (act === 'resume') await w[x].resume(tick(resumeAfter))
    else if (act === 'write') w[x].write(w.contactOfB, arg!, `act-${arg}`, clk(w[x].P, t))
    else if (act === 'send' || act === 'send!') {
      if (act === 'send!') w[x].breakAfterLibrary = true
      try { await w[x].send(t) } catch (e) { if (!(e instanceof BrokeOff)) throw e; mine.push(`${x} breaks off`) }
      w[x].breakAfterLibrary = false
    } else if (act === 'record') await w[x].record()
    else if (act === 'post') w[x].post()
    else if (act === 'fetch') w[x].fetch()
    else if (act === 'drop') w[x].drop()
    else if (act === 'restart') { w[x] = await w[x].again(); watchHolder(w, x) } else if (act === 'deliver') {
      // what the device put on its way to the friend reaches the friend
      for (const o of w[x].toFriend.splice(0)) {
        const was = await delivered(w)
        const got = await w.B.h.receive(o.envelope, clk(w.B, tick()))
        const now = (await delivered(w)).filter((n) => !was.includes(n))
        const disposition = got.disposition === 'unique' || got.disposition === 'duplicate-known' ? got.disposition : `refused (${got.reason ?? got.disposition})`
        const { kind, refersTo, digest } = await opened(w, o.envelope)
        if (kind === null || kind.startsWith('delivery-ack/')) w.taken.push({ from: x, doc: refersTo, disposition })
        if (kind !== null && !kind.startsWith('delivery-ack/')) w.reached.push({ from: x, kind, digest })
        w.fromFriend.push(...(got.outbound ?? []))
        mine.push(`B takes ${kind ?? 'what it cannot open'} of ${x}: ${disposition}${now.length ? `, ${now.join(' ')} delivered` : ''}`)
      }
    } else throw new Error(`unknown step: ${text}`)
  }
  return [...w.carrier.notes.slice(fromCarrier), ...w.notes.slice(from), ...mine].map((n) => named(w, n))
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
    if (t.doc === null) { out.push(`C-4: something reached the friend from ${t.from} that is an acknowledgement of no document of this run, or does not open (${t.disposition})`); continue }
    const doc = w.docs.get(t.doc)!
    const pickers = [...new Set(w.picked.filter((p) => p.hash === doc.hash).map((p) => p.dev))]
    // a message: from a device that picked it up. Anything else: from the main device and no other, whichever
    // picked it up (a following device keeps it and takes nothing, so it has nothing to acknowledge)
    const may = doc.kind !== null && doc.kind.startsWith('message/') ? pickers.includes(t.from) : ROLE[t.from] === 'main' && pickers.length > 0
    if (!may) out.push(`C-4: an acknowledgement for ${t.doc} (${doc.kind}) reached the friend from ${t.from}, which ${pickers.includes(t.from) ? 'picked it up and follows: the main device acknowledges what is no message' : 'did not pick it up'} (picked up by: ${pickers.join(', ') || 'nobody'})`)
  }
  // S-1: a message that reaches the friend from a device is one that device's holder sealed for the person
  for (const r of w.reached) if (r.kind.startsWith('message/') && !w.sealed.some((c) => c.dev === r.from && c.digest !== null && c.digest === r.digest)) out.push(`S-1: a message reached the friend from ${r.from} that ${r.from}'s holder did not seal in this run`)
  // S-1: and nothing but messages and acknowledgements reaches the friend from a following device
  for (const r of w.reached) if (ROLE[r.from] === 'following' && !r.kind.startsWith('message/')) out.push(`S-1: a ${r.kind} reached the friend from ${r.from}, which follows`)
  // S-2: one act, one document; and the friend holds what the person wrote once
  const texts = [...new Set(w.sealed.map((c) => c.text))]
  for (const text of texts) if (new Set(w.sealed.filter((c) => c.text === text && c.digest !== null).map((c) => c.digest)).size > 1) out.push(`S-2: ${text} was sealed as more than one document`)
  const inbox = (await w.B.h.inbox()).map((m: any) => m.text)
  for (const text of texts) if (inbox.filter((t: string) => t === text).length > 1) out.push(`S-2: the friend holds ${text} more than once`)
  // S-3: a device shows only what the person wrote, under its writer; and "delivered" only where the writer's
  // holder took the friend's acknowledgement for it
  for (const x of DEVS) {
    for (const line of w[x].shows()) {
      if (line.mid === null) continue
      const c = w.sealed.find((k) => k.mid === line.mid && k.digest !== null && k.act !== 'before')
      if (c === undefined || c.text !== line.text || c.dev !== line.by) { out.push(`S-3: ${x} shows a line (${line.text}, by ${line.by}) that no holder sealed so`); continue }
      const acked = [...w.docs.values()].some((d) => d.about === c.text && w.library.some((k) => k.dev === c.dev && k.hash === d.hash && k.took === true))
      if (line.status === 'delivered' && !acked) out.push(`S-3: ${x} shows ${line.text} as delivered, and ${c.dev}'s holder took no acknowledgement for it`)
    }
  }
  // C-7: what a disk says its library took, the holder was given and took
  for (const x of DEVS) {
    for (const [hash, done] of Object.entries(w[x].disk.read().done)) {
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
    for (const x of DEVS) if (!holds(w[x].disk.read(), doc.hash)) out.push(`C-5: ${x} does not hold ${doc.name}`)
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
    else if (doc.kind !== null && !atPhone.some((c) => c.took === true)) out.push(`C-5: the phone's holder did not take ${doc.name}`)
    // the laptop's holder took it where it is a message
    if (doc.kind?.startsWith('message/') && !w.library.some((c) => c.dev === 'L' && c.hash === doc.hash && c.took === true)) out.push(`C-5: the laptop's holder did not take ${doc.name}`)
    if (doc.kind !== null && !got.includes(doc.name)) out.push(`C-6: the friend does not hold ${doc.name} as delivered`)
  }
  if (w.carrier.held().length) out.push(`C-5: the person's address still holds ${w.carrier.held().join(' ')}`)
  for (const x of DEVS) if (w.carrier.inBox(x).length) out.push(`C-5: ${x}'s postbox still holds ${w.carrier.inBox(x).join(' ')}`)
  // S-4: what the person wrote and a holder sealed, the friend holds once, the writer's holder holds as delivered,
  // and both devices show it so
  const inbox = (await w.B.h.inbox()).map((m: any) => m.text)
  for (const c of w.sealed.filter((k) => k.digest !== null && k.act !== 'before').filter((k, i, all) => all.findIndex((y) => y.digest === k.digest) === i)) {
    if (inbox.filter((t: string) => t === c.text).length !== 1) out.push(`S-4: the friend does not hold ${c.text} once`)
    if (!(await w[c.dev].P.h.deliveryStatus(c.digest)).items.some((i: any) => i.status === 'delivered')) out.push(`S-4: the holder of ${c.dev} does not hold ${c.text} as delivered`)
    for (const x of DEVS) {
      const lines = w[x].shows().filter((l) => l.mid === c.mid)
      if (lines.length !== 1 || lines[0]!.status !== 'delivered' || lines[0]!.text !== c.text || lines[0]!.by !== c.dev) out.push(`S-4: ${x} does not show ${c.text} once, by ${c.dev}, delivered (${JSON.stringify(lines)})`)
    }
  }
  for (const x of DEVS) for (const l of w[x].shows()) if (l.status === 'waiting') out.push(`S-4: ${x} still holds ${l.text} unsealed`)
  // and nobody deposits any more: in the last round of `settle` nothing crossed at the carrier
  if (w.lastRound.length) out.push(`C-5: in the last round something still crossed at the carrier (${w.lastRound.join(', ')})`)
  return out
}

/** The steps that bring everything to rest when nothing breaks and nothing is lost, in rounds, until a round
 *  changes nothing and nothing crosses at the carrier in it. While the friend does not hold every document as
 *  delivered, a quiet round is not the end: an acknowledgement falls due later and later (WRITTEN.md), so the
 *  clock is moved on by twelve hours and the rounds go on, for eight days in all. */
export async function settle (w: World, check: (step: string, crossed: string[]) => Promise<void> = async () => {}): Promise<void> {
  const ROUND = ['send', 'pick', 'release', 'post', 'fetch', 'drop', 'process', 'process', 'process', 'record', 'resume', 'deliver']
  const state = async (): Promise<string> => JSON.stringify([w.T.disk.read(), w.L.disk.read(), w.carrier.held(), w.carrier.inBox('T'), w.carrier.inBox('L'), await delivered(w)])
  const wanted = (): number => [...w.docs.values()].filter((d) => d.kind !== null && !d.kind.startsWith('delivery-ack/')).length
  const shown = (): string => JSON.stringify([w.T.shows(), w.L.shows()])
  /** every message a holder sealed is shown as delivered on both devices */
  const allShown = (): boolean => w.sealed.filter((c) => c.digest !== null && c.act !== 'before').every((c) => DEVS.every((x) => w[x].shows().some((l) => l.mid === c.mid && l.status === 'delivered')))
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
