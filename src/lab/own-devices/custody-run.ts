// Runs of custody.ts against the published library (0.42.0): a phone (T,
// the main device), a laptop (L, following: a holder over the same seed and
// a copy of the phone's store), a friend (B) and the carrier's stand-in.
//
// A run is a list of steps. After each the run returns what crossed a
// border in it (at the carrier, at a device's library, at a device's way
// out to the friend, at the friend), as those places noted it from the very
// call, and what `problems` finds: the statements of CUSTODY.md, judged by
// the run from the disks, the carrier and the friend's holder, never from
// what a device says of itself.
import { receiveByAgreement, seedKeys } from 'rltp-own-devices'
import { at, clk, copyOf, met, mk, ok, short, tick, type Person } from './fixture'
import { BrokeOff, Carrier, Station, hashOf, stationDisk, type Envelope, type Role } from './custody'

/* eslint-disable @typescript-eslint/no-explicit-any */
export type Doc = { name: string, kind: string, digest: string, envelope: Envelope, hash: string }
export type Dev = 'T' | 'L'
export type StationClass = typeof Station
export type World = {
  T: Station, L: Station, B: Person, carrier: Carrier
  contactOfA: string
  /** what the friend wrote, by the name a step gave it */
  docs: Map<string, Doc>
  /** the acknowledgements that reached the friend: from whom, the document each names (read from the
   *  acknowledgement itself, opened with the friend's keys; null: none of this run), and what the friend answered */
  taken: Array<{ from: Dev, doc: string | null, disposition: string }>
  notes: string[]
  /** every time a device's holder was given an envelope, noted at the holder's own entry: the device and the envelope */
  libraryCalls: Array<{ dev: Dev, hash: string }>
  /** what did not hold at the moment of a release or a drop, judged then */
  atCrossing: string[]
}
const ROLE: Record<Dev, Role> = { T: 'main', L: 'following' }

export async function world (fill: number, classes: Partial<Record<Dev, StationClass>> = {}): Promise<World> {
  const A = await mk(fill), B = await mk(fill + 1)
  const { b } = await met(A, B)
  const carrier = new Carrier(), notes: string[] = []
  // eight days pass before the laptop is copied: the acknowledgements of the meeting are no longer handed out
  // (seven days, WRITTEN.md), so every acknowledgement a holder hands out in a run is one of the run
  const later = tick(8 * 86_400_000)
  for (const P of [A, B]) await P.h.resume(clk(P, later))
  const laptop = await copyOf(A)
  const T = new (classes.T ?? Station)('T', 'main', { name: 'L', role: 'following' }, A, stationDisk(), carrier, notes)
  const L = new (classes.L ?? Station)('L', 'following', { name: 'T', role: 'main' }, laptop, stationDisk(), carrier, notes)
  const w: World = { T, L, B, carrier, contactOfA: b.id, docs: new Map(), taken: [], notes, libraryCalls: [], atCrossing: [] }
  watchHolder(w, 'T'); watchHolder(w, 'L')
  // C-1, C-2 at the crossing itself: what the device's disk holds when the carrier is told to release or to drop
  carrier.watch = (note) => {
    let m = /^(\w) release d\d+=(\S+)$/.exec(note)
    if (m) { const d = w[m[1] as Dev].disk.read(); if (d.bytes[m[2]!] === undefined || !d.log.some((e) => e.hash === m![2])) w.atCrossing.push(`C-1: ${m[1]} released ${m[2]} and does not hold it`) }
    m = /^(\w) drop (\S+)$/.exec(note)
    if (m) {
      const d = w[m[1] as Dev].disk.read(), id = m[2]!
      const has = /^[TL]\.\d+$/.test(id) ? d.log.some((e) => e.id === id) : id.startsWith('have:') ? true : d.bytes[id] !== undefined
      if (!has) w.atCrossing.push(`C-2: ${m[1]} dropped ${id} and does not have it`)
    }
  }
  return w
}

/** Puts the run between a device and its holder's `receive`: every envelope the holder is given is noted there,
 *  from the call itself, with what the holder answered. (Over an object of its own: a holder's entries cannot be
 *  replaced on the holder.) Done again after every restart. */
function watchHolder (w: World, x: Dev): void {
  const h = w[x].P.h
  const receive = async (envelope: Envelope, when: number): Promise<any> => {
    const hash = hashOf(envelope)
    w.libraryCalls.push({ dev: x, hash })
    const got = await h.receive(envelope, when)
    const took = got.disposition === 'unique' || got.disposition === 'duplicate-known'
    w.notes.push(`${x} library ${hash}: ${took ? got.disposition : `refused (${got.reason ?? got.disposition})`}`)
    return got
  }
  w[x].P = { ...w[x].P, h: new Proxy({}, { get: (_own, name) => (name === 'receive' ? receive : typeof h[name] === 'function' ? h[name].bind(h) : h[name]) }) }
}

/** The friend writes: `m…` a message, `s…` its trust in the person (a document that is no message). */
async function write (w: World, name: string): Promise<Doc> {
  let o: any
  if (name.startsWith('m')) o = ok(await w.B.h.sendMessage(w.contactOfA, name, at(w.B))).outbound[0]
  else {
    const known = new Set([...w.docs.values()].map((d) => d.digest))
    const first = ok(await w.B.h.trust(w.contactOfA, at(w.B))).outbound
    const found = (out: any[]): any => out.find((x) => !short(x.type).startsWith('delivery-ack/') && !short(x.type).startsWith('message/') && !known.has(x.digest))
    o = found(first)
    for (let i = 0; o === undefined && i < 6; i++) o = found((await w.B.h.resume(clk(w.B, tick()))).outbound)
    if (o === undefined) throw new Error('the friend\'s holder hands out no document for its trust')
  }
  const doc: Doc = { name, kind: short(o.type), digest: o.digest, envelope: o.envelope, hash: hashOf(o.envelope) }
  w.docs.set(name, doc)
  return doc
}

const nameOf = (w: World, hash: string): string => [...w.docs.values()].find((d) => d.hash === hash)?.name ?? hash
/** A note with the names of the friend's documents in place of their hashes. */
export const named = (w: World, note: string): string => note.replace(/h[A-Za-z0-9_-]{20}/g, (h) => nameOf(w, h))
const delivered = async (w: World): Promise<string[]> => {
  const out: string[] = []
  for (const d of w.docs.values()) if ((await w.B.h.deliveryStatus(d.digest)).items.some((i: any) => i.status === 'delivered')) out.push(d.name)
  return out.sort()
}

/** What reaches the friend, opened with the friend's keys below the friend's holder: the kind of the document in
 *  it (null: it does not open), and the document of this run it names (searched for the digest of one the friend
 *  wrote). Never from what the sending device called it. */
async function opened (w: World, envelope: Envelope): Promise<{ kind: string | null, names: string | null }> {
  const keys = (await w.B.read()).addresses.keys
  const allowed = (rkid: string): any => (Object.hasOwn(keys, rkid) && typeof keys[rkid]?.label === 'string' ? { status: 'live', label: keys[rkid].label } : { status: 'unknown' })
  const provider: any = seedKeys(w.B.seed)
  const got: any = await receiveByAgreement(envelope, (rkid: string, epk: Uint8Array) => provider.agree(rkid, epk, allowed))
  const text = JSON.stringify(got.document ?? null)
  return { kind: typeof got.document?.type === 'string' ? short(got.document.type) : null, names: [...w.docs.values()].find((d) => text.includes(d.digest))?.name ?? null }
}

/** One step. Returns what crossed in it, in order, with names for hashes. */
export async function step (w: World, text: string): Promise<string[]> {
  const from = w.notes.length, fromCarrier = w.carrier.notes.length
  const mine: string[] = []
  const [head, arg] = text.split(':') as [string, string | undefined]
  if (head === 'B.offer') {
    const doc = w.docs.get(arg!) ?? await write(w, arg!)
    w.carrier.offer(doc.envelope)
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
    } else if (act === 'resume') await w[x].resume(tick(60_000))
    else if (act === 'post') w[x].post()
    else if (act === 'fetch') w[x].fetch()
    else if (act === 'drop') w[x].drop()
    else if (act === 'restart') { w[x] = await w[x].again(); watchHolder(w, x) }
    else if (act === 'deliver') {
      // what the device put on its way to the friend reaches the friend
      for (const o of w[x].toFriend.splice(0)) {
        const was = await delivered(w)
        const got = await w.B.h.receive(o.envelope, clk(w.B, tick()))
        const now = (await delivered(w)).filter((n) => !was.includes(n))
        const disposition = got.disposition === 'unique' || got.disposition === 'duplicate-known' ? got.disposition : `refused (${got.reason ?? got.disposition})`
        const { kind, names } = await opened(w, o.envelope)
        if (kind === null || kind.startsWith('delivery-ack/')) w.taken.push({ from: x, doc: names, disposition })
        mine.push(`B takes ${kind ?? 'what it cannot open'} of ${x}: ${disposition}${now.length ? `, ${now.join(' ')} delivered` : ''}`)
      }
    } else throw new Error(`unknown step: ${text}`)
  }
  return [...w.carrier.notes.slice(fromCarrier), ...w.notes.slice(from), ...mine].map((n) => named(w, n))
}

/** What does not hold after a step, by statement (CUSTODY.md). `crossed`: what crossed in that step. */
export async function problems (w: World, crossed: string[]): Promise<string[]> {
  const out: string[] = []
  const disk = { T: w.T.disk.read(), L: w.L.disk.read() }
  // C-1, C-2: judged at the crossing (see `world`), reported with the step they happened in
  out.push(...w.atCrossing.splice(0).map((p) => named(w, p)))
  // C-2: deposited for the sister, never for itself
  for (const c of crossed) { const m = /^(\w) post>(\w) /.exec(c); if (m && m[1] === m[2]) out.push(`C-2: ${m[1]} deposited in its own postbox`) }
  // C-3: a following device's library is asked for messages and acknowledgements only
  for (const c of w.libraryCalls) {
    const kind = [...w.docs.values()].find((d) => d.hash === c.hash)?.kind
    if (ROLE[c.dev] === 'following' && (kind === undefined || (!kind.startsWith('message/') && !kind.startsWith('delivery-ack/')))) out.push(`C-3: ${c.dev}'s library was asked for ${kind === undefined ? 'an envelope the friend did not write' : `a ${kind}`}`)
  }
  // C-4: an acknowledgement the friend takes is from a device that picked the document up itself; or from the
  // main device, for a document the following device picked up and none a following device takes
  for (const t of w.taken) {
    if (t.doc === null) { out.push(`C-4: an acknowledgement of ${t.from} reached the friend that names no document of this run (${t.disposition})`); continue }
    const doc = w.docs.get(t.doc)!
    const pickers = [...new Set([...disk.T.log, ...disk.L.log].filter((e) => e.hash === doc.hash).map((e) => e.writer))]
    const itself = pickers.includes(t.from)
    const forKept = ROLE[t.from] === 'main' && pickers.some((p) => ROLE[p as Dev] === 'following') && !doc.kind.startsWith('message/')
    if (!itself && !forKept) out.push(`C-4: an acknowledgement for ${t.doc} reached the friend from ${t.from}, which did not pick it up (picked up by: ${pickers.join(', ') || 'nobody'})`)
  }
  return out
}

/** What does not hold once nothing more is to do: every document the friend offered is on both disks with an
 *  entry, each device made something of each, the carrier holds nothing, and the friend holds each as delivered. */
export async function problemsAtRest (w: World): Promise<string[]> {
  const out: string[] = []
  const got = await delivered(w)
  for (const doc of w.docs.values()) {
    for (const x of ['T', 'L'] as const) {
      const d = w[x].disk.read()
      if (d.bytes[doc.hash] === undefined || !d.log.some((e) => e.hash === doc.hash)) out.push(`C-5: ${x} does not hold ${doc.name}`)
      else if (d.done[doc.hash] === undefined) out.push(`C-5: ${x} made nothing of ${doc.name}`)
    }
    const main = w.T.disk.read().done[doc.hash]?.verdict
    if (main !== undefined && main !== 'taken') out.push(`C-5: the main device did not take ${doc.name} (${main})`)
    if (!got.includes(doc.name)) out.push(`C-6: the friend does not hold ${doc.name} as delivered`)
  }
  if (w.carrier.held().length) out.push(`C-5: the person's address still holds ${w.carrier.held().join(' ')}`)
  for (const x of ['T', 'L'] as const) if (w.carrier.inBox(x).length) out.push(`C-5: ${x}'s postbox still holds ${w.carrier.inBox(x).join(' ')}`)
  // and nobody deposits any more: each device knows that the sister holds what it has
  for (const x of ['T', 'L'] as const) { const posted = await step(w, `${x}.post`); if (posted.length) out.push(`C-5: ${x} still deposits (${posted.join(', ')})`) }
  for (const x of ['T', 'L'] as const) { await step(w, `${x}.fetch`); await step(w, `${x}.drop`) }
  return out
}

/** The steps that bring everything to rest when nothing breaks and nothing is lost, repeated until a round changes nothing. */
export async function settle (w: World, check: (step: string, crossed: string[]) => Promise<void> = async () => {}): Promise<void> {
  const ROUND = ['pick', 'release', 'post', 'fetch', 'drop', 'process', 'process', 'process', 'resume', 'deliver']
  for (let round = 0; round < 12; round++) {
    const before = JSON.stringify([w.T.disk.read(), w.L.disk.read(), w.carrier.held(), w.carrier.inBox('T'), w.carrier.inBox('L'), await delivered(w)])
    for (const act of ROUND) for (const x of ['T', 'L'] as const) { const s = `${x}.${act}`; await check(s, await step(w, s)) }
    if (JSON.stringify([w.T.disk.read(), w.L.disk.read(), w.carrier.held(), w.carrier.inBox('T'), w.carrier.inBox('L'), await delivered(w)]) === before) return
  }
  throw new Error('the run does not come to rest')
}
