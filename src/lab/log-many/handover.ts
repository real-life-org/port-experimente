// A device takes another in: how the directory and the logs get from the one to the other through a carrier that
// keeps little and says little (src/lab/log-many/HANDOVER.md). The carrier here has the bounds of the mediator
// that runs: so many documents waiting from one sender for one recipient, for so long, gone once acknowledged, so
// many named by one acknowledgement, and nothing kept for an address that was never opened. It does not tell a
// sender that a deposit was refused.
//
// No signatures, no encryption, no network: counts of documents and what each side has, not seconds.
import { order, replica, take, type Entry, type Replica } from '../log-foundation/graph'
import { side } from './side'
import { admit, deviceKey, listedAt, servesLog, settle, table, type Log, type Person } from './many'
import { mayServe } from '../log-foundation/rules'

export const DAY = 86_400_000
/** every document of the stream has this many bytes, whatever it carries */
export const DOC = 61_440
/** the giver has at most this many documents waiting that the taker has not confirmed */
export const WINDOW = 80

export interface Doc { id: number, from: string, to: string, bytes: number, body: unknown, at: number }
/** `seen`: what the one who runs the carrier can write down of every deposit it kept */
export interface Carrier { now: number, limit: number, keeps: number, most: number, opened: Set<string>, waiting: Record<string, Doc[]>, refused: number, nowhere: number, expired: number, peak: number, seen: Array<{ from: string, to: string, bytes: number }>, ids: number, sequence?: (docs: Doc[]) => Doc[] }

/** the bounds of the mediator that runs: 100 waiting from one sender for one recipient, 7 days, 100 per acknowledgement */
export const carrier = (o: Partial<Pick<Carrier, 'limit' | 'keeps' | 'most' | 'sequence'>> = {}): Carrier => ({ now: 0, limit: 100, keeps: 7 * DAY, most: 100, opened: new Set(), waiting: {}, refused: 0, nowhere: 0, expired: 0, peak: 0, seen: [], ids: 0, ...o })
/** The name of what waits from one sender for one recipient: the pair, whatever the two are called. The one place
 *  that says so, for depositing, collecting and acknowledging alike. */
export const pair = (from: string, to: string): string => JSON.stringify([from, to])
const queue = (c: Carrier, from: string, to: string): Doc[] => (c.waiting[pair(from, to)] ??= [])
function sweep (c: Carrier): void {
  for (const [k, q] of Object.entries(c.waiting)) {
    const kept = q.filter((d) => c.now - d.at <= c.keeps)
    c.expired += q.length - kept.length
    c.waiting[k] = kept
  }
}
export const pass = (c: Carrier, ms: number): void => { c.now += ms; sweep(c) }
export const opens = (c: Carrier, device: string): void => { c.opened.add(device) }
/** A deposit. The sender learns nothing: not that the recipient never opened, not that the bound was reached. */
export function deposit (c: Carrier, from: string, to: string, body: unknown, bytes: number): void {
  sweep(c)
  if (!c.opened.has(to)) { c.nowhere++; return }
  const q = queue(c, from, to)
  if (q.length >= c.limit) { c.refused++; return }
  q.push({ id: ++c.ids, from, to, bytes, body, at: c.now })
  c.peak = Math.max(c.peak, q.length)
  c.seen.push({ from, to, bytes })
}
/** what waits for a device from one sender, at most `most` at a time; it stays until acknowledged */
export function collect (c: Carrier, to: string, from: string): Doc[] {
  sweep(c)
  const first = queue(c, from, to).slice(0, c.most)
  return c.sequence ? c.sequence(first) : first
}
/** An acknowledgement that names more than `most` is refused as a whole, and all of it is handed again. */
export function acknowledge (c: Carrier, to: string, from: string, ids: number[]): boolean {
  if (ids.length > c.most) return false
  c.waiting[pair(from, to)] = queue(c, from, to).filter((d) => !ids.includes(d.id))
  return true
}

/** ways of handing over that are wrong on purpose. `no window`: all is deposited at once. `an answer per log`: a
 *  document for every log, as the exchange of one log after the other gives, and no window. `lets in after
 *  handing over`: the logs go out as they are, and the entries that let the new device in are written then.
 *  `deposits before the other opened`: the giver starts before the new device has opened its address. `hands on
 *  after a removal`: the giver does not ask again whether it still hands on to the taker. `one clock for the
 *  window`: the giver lays everything unconfirmed out again once the first of it is older than the carrier
 *  keeps a document. */
export type Wrong = 'no window' | 'an answer per log' | 'lets in after handing over' | 'deposits before the other opened' | 'hands on after a removal' | 'one clock for the window'
type Item = { dir: Entry } | { log: string, entry: Entry }
/** A document of the stream. `ready`: packed, and not at the carrier as far as the giver can know (never
 *  deposited, or deposited longer ago than the carrier keeps a document). `out`: deposited at `at` and not
 *  confirmed. `confirmed`: the taker said it has it. `times`: how often it was deposited. */
export interface Packed { items: Array<{ id: string, item: Item }>, state: 'ready' | 'out' | 'confirmed', at: number, times: number }
/** The stream, HANDOVER.md "The states of the stream". `where`: for every entry that is in a document, the
 *  document. `stuck`: per log (by its genesis; `directory` for the directory) the first entry that does not fit
 *  a document; it and what the giver has after it there are in no document. `stopped`: at its last turn the
 *  giver's directory did not have the taker as a device that stands. `withheld`: entries taken out of a document
 *  again because their log's keys no longer had the taker. `laid`: turns at which a document was found to have
 *  run out at the carrier. */
export interface Handover { p: Person, c: Carrier, giver: string, taker: string, wrong?: Wrong, docs: Packed[], where: Map<string, number>, got: Set<number>, waits: Record<string, Entry[]>, recent: number[], laid: number, stuck: Record<string, string>, stopped: boolean, withheld: number }
/** how many documents of the stream are in each state */
export const counts = (h: Handover): { ready: number, out: number, confirmed: number } => ({ ready: h.docs.filter((d) => d.state === 'ready').length, out: h.docs.filter((d) => d.state === 'out').length, confirmed: h.docs.filter((d) => d.state === 'confirmed').length })

const utf8 = new TextEncoder()
/** the bytes of a value as it goes out: its JSON text in UTF-8 */
export const sizeOf = (x: unknown): number => utf8.encode(JSON.stringify(x)).length
/** what a document is besides its items: the bytes of `{n, items: []}` with the largest number a stream has */
const HEAD = sizeOf({ n: Number.MAX_SAFE_INTEGER, items: [] })
/** whether an entry can go out at all: alone in a document, it is within `DOC` */
const fits = (item: Item): boolean => HEAD + sizeOf(item) <= DOC

/** What packing would do, and nothing done: the documents for what the giver has and is in no document yet (the
 *  directory first, then log by log in the order asked for, each whole before the next begins; a document is full
 *  at `DOC` bytes, counted as the whole document goes out; with `an answer per log` a new one begins with every
 *  log), and where it stops.
 *
 *  - An entry that does not fit a document alone cannot go out: it is left, with all the giver has after it in
 *    the same log (`stuck`).
 *  - A log whose keys, by the giver's replica, no longer have the taker is left as a whole, until they do. */
function plan (h: Handover): { docs: Array<Array<{ id: string, item: Item }>>, stuck: Record<string, string> } {
  const { p, giver, taker } = h
  const items: Array<{ id: string, item: Item, cut: boolean }> = []
  const stuck = table<string>()
  const collect = (where: string, entries: Entry[], make: (e: Entry) => Item): void => {
    let first = true
    for (const e of entries) {
      if (h.where.has(e.id)) continue
      const item = make(e)
      if (!fits(item)) { stuck[where] = e.id; return }
      items.push({ id: e.id, item, cut: first && where !== 'directory' && h.wrong === 'an answer per log' })
      first = false
    }
  }
  collect('directory', order(p.dir[giver] as Replica).filter((e) => e.prev.length > 0), (e) => ({ dir: e }))
  const rest = p.logs.map((_, i) => i).filter((i) => !h.recent.includes(i))
  for (const i of [...h.recent, ...rest]) {
    const l = p.logs[i] as Log
    const r = l.at[giver]
    if (r === undefined || (h.wrong !== 'hands on after a removal' && !servesLog(p, giver, taker, i))) continue
    collect(l.id, order(r), (e) => ({ log: l.id, entry: e }))
  }
  const docs: Array<Array<{ id: string, item: Item }>> = []
  let doc: Array<{ id: string, item: Item }> = [], bytes = HEAD
  for (const { id, item, cut } of items) {
    // (in the JSON text of a list every item after the first costs a comma)
    const n = sizeOf(item) + 1
    if (doc.length && (cut || bytes + n > DOC)) { docs.push(doc); doc = []; bytes = HEAD }
    doc.push({ id, item }); bytes += n
  }
  if (doc.length) docs.push(doc)
  return { docs, stuck }
}
/** packing: what `plan` says, taken over in one step */
function pack (h: Handover): void {
  const planned = plan(h)
  for (const items of planned.docs) {
    for (const it of items) h.where.set(it.id, h.docs.length)
    h.docs.push({ items, state: 'ready', at: 0, times: 0 })
  }
  h.stuck = planned.stuck
}

/** A copy of a person that shares nothing with her, with its tables by name as tables (a copy made by the
 *  platform gives plain objects, which have something under names nobody put there). */
function twin (p: Person): Person {
  const q = structuredClone(p)
  const tabled = <T>(o: Record<string, T>): Record<string, T> => Object.assign(table<T>(), o)
  q.dir = tabled(q.dir); q.wrote = tabled(q.wrote)
  for (const l of q.logs) { l.at = tabled(l.at); l.held = tabled(l.held) }
  return q
}
/** the steps of taking a device in, on the person handed in */
function begin (p: Person, taker: string, c: Carrier, o: { recent?: number[], wrong?: Wrong }): Handover {
  const giver = p.manager
  admit(p, taker)
  // (the model's `admit` hands the new device the genesis of every log; here it has none until it arrives)
  for (const l of p.logs) delete l.at[taker]
  opens(c, giver)
  if (o.wrong !== 'deposits before the other opened') opens(c, taker)
  const h: Handover = { p, c, giver, taker, wrong: o.wrong, docs: [], where: new Map(), got: new Set(), waits: table(), recent: o.recent ?? [], laid: 0, stuck: table(), stopped: false, withheld: 0 }
  if (o.wrong !== 'lets in after handing over') p.written.logs += settle(p).written
  pack(h)
  if (o.wrong === 'lets in after handing over') { p.written.logs += settle(p).written; pack(h) }
  return h
}

/** The device that manages takes a device in. At the pairing (not modelled: a code, a value to compare, the
 *  secret) the new device gets the genesis of the directory and opens its address. Then the giver lets it in:
 *  one entry in the directory and one in every log, written on the giver, before anything goes out. Then it packs.
 *  `recent`: the logs to hand over first.
 *
 *  All of it is done first on a copy of the person, with a carrier of its own. Only if every entry there, those
 *  the taking in writes included, is in a document, is it done on the person. Otherwise nobody is taken in, and
 *  the person, her directory and her logs are as they were. */
export function takeIn (p: Person, taker: string, c: Carrier, o: { recent?: number[], wrong?: Wrong } = {}): Handover {
  const trial = begin(twin(p), taker, carrier(), o)
  const [where] = Object.keys(trial.stuck)
  if (where !== undefined) throw new Error(`an entry does not fit a document (${where === 'directory' ? 'in the directory' : 'in a log'}): nobody is taken in`)
  return begin(p, taker, c, o)
}
/** The giver wrote something after the handing over began, or a log's keys have the taker again: what is in no
 *  document goes to the end of the stream. Where an entry does not fit a document, that log stops there for the
 *  new device (`stuck`, handed back), and the rest goes on. */
export const more = (h: Handover): Record<string, string> => { pack(h); return { ...h.stuck } }

/** The giver's turn, in this order, each step first worked out and then taken over as a whole:
 *
 *  1. It reads what the taker confirmed: those documents are `confirmed`.
 *  2. A document that is `out` for longer than the carrier keeps one is not there any more: it is `ready` again.
 *     Each document by its own time.
 *  3. It asks whether it still hands on to the taker, of its own directory as it stands now. If not, it deposits
 *     nothing (`stopped`). What already waits at the carrier is not the giver's to take back.
 *  4. It chooses the `ready` documents with the lowest numbers, as many as keep the documents that are `out` within
 *     the window. From each it takes out again the entries of a log whose keys no longer have the taker: they are
 *     in no document then, and are packed anew when the keys have the taker again. Every document is measured as
 *     it will go out; if one is over the size, nothing is deposited.
 *  5. It deposits them: each is `out` from now.
 *
 *  Returns how many it deposited. */
export function gives (h: Handover): number {
  const { c, giver, taker } = h
  const acks = collect(c, giver, taker)
  for (const a of acks) {
    const { upTo, also } = a.body as { upTo: number, also: number[] }
    h.docs.forEach((d, n) => { if (n < upTo || also.includes(n)) d.state = 'confirmed' })
  }
  if (acks.length) acknowledge(c, giver, taker, acks.map((a) => a.id))
  const old = (d: Packed): boolean => d.state === 'out' && c.now - d.at > c.keeps
  const ran = h.wrong === 'one clock for the window' ? (h.docs.some(old) ? h.docs.filter((d) => d.state === 'out') : []) : h.docs.filter(old)
  for (const d of ran) d.state = 'ready'
  if (ran.length) h.laid++
  if (!h.docs.some((d) => d.state === 'ready')) return 0
  h.stopped = h.wrong !== 'hands on after a removal' && !mayServe(h.p.dir[giver] as Replica, taker)
  if (h.stopped) return 0
  const window = h.wrong === 'no window' || h.wrong === 'an answer per log' ? Infinity : WINDOW
  let out = h.docs.filter((d) => d.state === 'out').length
  const chosen: number[] = []
  h.docs.forEach((d, n) => { if (d.state === 'ready' && out < window) { chosen.push(n); out++ } })
  const served = new Map<string, boolean>()
  const mayHave = (id: string): boolean => { if (!served.has(id)) served.set(id, h.wrong === 'hands on after a removal' || servesLog(h.p, giver, taker, h.p.logs.findIndex((l) => l.id === id))); return served.get(id) as boolean }
  const going = chosen.map((n) => {
    const d = h.docs[n] as Packed
    const items = d.items.filter((it) => 'dir' in it.item || mayHave(it.item.log))
    const body = { n, items: items.map((it) => it.item) }
    const bytes = sizeOf(body)
    if (bytes > DOC) throw new Error(`a document of ${bytes} bytes was packed, and one has at most ${DOC}`)
    return { d, items, body, bytes }
  })
  for (const g of going) {
    for (const it of g.d.items) if (!g.items.includes(it)) { h.where.delete(it.id); h.withheld++ }
    g.d.items = g.items
    g.d.state = 'out'; g.d.at = c.now; g.d.times++
    deposit(c, giver, taker, g.body, h.wrong === 'an answer per log' ? g.bytes : DOC)
  }
  return going.length
}

/** The taker's turn: it collects, takes in what it can in whatever order it comes, acknowledges in parts the
 *  carrier accepts, and tells the giver which documents it has: all below `upTo`, and `also` those. Returns how
 *  many it collected. */
export function takes (h: Handover): number {
  const { p, c, giver, taker } = h
  let all = 0
  for (;;) {
    const docs = collect(c, taker, giver)
    if (!docs.length) break
    all += docs.length
    for (const d of docs) {
      const { n, items } = d.body as { n: number, items: Item[] }
      h.got.add(n)
      for (const item of items) {
        if ('dir' in item) { take(p.dir[taker] as Replica, item.dir); continue }
        const l = p.logs.find((x) => x.id === item.log) as Log
        if (!item.entry.prev.length) {
          l.at[taker] ??= replica(item.entry)
          for (const w of h.waits[l.id] ?? []) take(l.at[taker] as Replica, w)
          delete h.waits[l.id]
        } else if (l.at[taker] === undefined) (h.waits[l.id] ??= []).push(item.entry)
        else take(l.at[taker] as Replica, item.entry)
      }
    }
    for (let k = 0; k < docs.length; k += c.most) if (!acknowledge(c, taker, giver, docs.slice(k, k + c.most).map((d) => d.id))) throw new Error('an acknowledgement was refused')
  }
  if (all) {
    let upTo = 0
    while (h.got.has(upTo)) upTo++
    const body = { upTo, also: [...h.got].filter((n) => n > upTo).sort((a, b) => a - b) }
    deposit(c, taker, giver, body, sizeOf(body))
  }
  return all
}

/** both are on until nothing moves: the number of turns */
export function runs (h: Handover, most = 1000): number {
  for (let n = 1; n <= most; n++) if (gives(h) + takes(h) === 0 && gives(h) === 0) return n
  throw new Error('the handing over does not come to an end')
}

/** Whether the new device can write in a log: it has the log without a gap, and its key is in use there. */
export function usable (h: Handover, i: number): boolean {
  const r = (h.p.logs[i] as Log).at[h.taker]
  return r !== undefined && Object.keys(r.held).length === 0 && side(r).keys.includes(deviceKey(i, h.taker))
}
/** what the new device can say of where it stands: how many logs its directory lists, how many of them it can use */
export function stands (h: Handover): { listed: number, usable: number } {
  const listed = listedAt(h.p, h.taker)
  return { listed: listed.size, usable: h.p.logs.filter((l, i) => listed.has(l.id) && usable(h, i)).length }
}
