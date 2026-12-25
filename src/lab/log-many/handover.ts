// A device takes another in: how the directory and the logs get from the one to the other through a carrier that
// keeps little and says little (src/lab/log-many/HANDOVER.md). The carrier here has the bounds of the mediator
// that runs: so many documents waiting from one sender for one recipient, for so long, gone once acknowledged, so
// many named by one acknowledgement, and nothing kept for an address that was never opened. It does not tell a
// sender that a deposit was refused.
//
// No signatures, no encryption, no network: counts of documents and what each side has, not seconds.
import { order, replica, take, type Entry, type Replica } from '../log-foundation/graph'
import { side } from './side'
import { admit, deviceKey, listedAt, settle, type Log, type Person } from './many'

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
const queue = (c: Carrier, from: string, to: string): Doc[] => (c.waiting[`${from}>${to}`] ??= [])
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
  c.waiting[`${from}>${to}`] = queue(c, from, to).filter((d) => !ids.includes(d.id))
  return true
}

/** ways of handing over that are wrong on purpose. `no window`: all is deposited at once. `an answer per log`: a
 *  document for every log, as the exchange of one log after the other gives, and no window. `lets in after
 *  handing over`: the logs go out as they are, and the entries that let the new device in are written then.
 *  `deposits before the other opened`: the giver starts before the new device has opened its address. */
export type Wrong = 'no window' | 'an answer per log' | 'lets in after handing over' | 'deposits before the other opened'
type Item = { dir: Entry } | { log: string, entry: Entry }
export interface Handover { p: Person, c: Carrier, giver: string, taker: string, wrong?: Wrong, docs: Item[][], packed: Set<string>, sent: number, confirmed: number, movedAt: number, got: Set<number>, waits: Record<string, Entry[]>, recent: number[], laid: number }

const sizeOf = (x: unknown): number => JSON.stringify(x).length
/** What the giver has and has not packed yet goes into documents: the directory first, then log by log in the
 *  order asked for, each whole before the next begins. A document is full at `DOC` bytes; with `an answer per
 *  log` a new one begins with every log. */
function pack (h: Handover): void {
  const { p, giver } = h
  const items: Array<{ item: Item, cut: boolean }> = []
  for (const e of order(p.dir[giver] as Replica)) if (e.prev.length && !h.packed.has(e.id)) { items.push({ item: { dir: e }, cut: false }); h.packed.add(e.id) }
  const rest = p.logs.map((_, i) => i).filter((i) => !h.recent.includes(i))
  for (const i of [...h.recent, ...rest]) {
    const l = p.logs[i] as Log
    const r = l.at[giver]
    if (r === undefined) continue
    let first = true
    for (const e of order(r)) if (!h.packed.has(e.id)) { items.push({ item: { log: l.id, entry: e }, cut: first && h.wrong === 'an answer per log' }); h.packed.add(e.id); first = false }
  }
  let doc: Item[] = [], bytes = 2
  for (const { item, cut } of items) {
    const n = sizeOf(item) + 1
    if (n + 2 > DOC) throw new Error('an entry does not fit a document')
    if (doc.length && (cut || bytes + n > DOC)) { h.docs.push(doc); doc = []; bytes = 2 }
    doc.push(item); bytes += n
  }
  if (doc.length) h.docs.push(doc)
}

/** The device that manages takes a device in. At the pairing (not modelled: a code, a value to compare, the
 *  secret) the new device gets the genesis of the directory and opens its address. Then the giver lets it in:
 *  one entry in the directory and one in every log, written on the giver, before anything goes out. Then it packs.
 *  `recent`: the logs to hand over first. */
export function takeIn (p: Person, taker: string, c: Carrier, o: { recent?: number[], wrong?: Wrong } = {}): Handover {
  const giver = p.manager
  admit(p, taker)
  // (the model's `admit` hands the new device the genesis of every log; here it has none until it arrives)
  for (const l of p.logs) delete l.at[taker]
  opens(c, giver)
  if (o.wrong !== 'deposits before the other opened') opens(c, taker)
  const h: Handover = { p, c, giver, taker, wrong: o.wrong, docs: [], packed: new Set(), sent: 0, confirmed: 0, movedAt: c.now, got: new Set(), waits: {}, recent: o.recent ?? [], laid: 0 }
  if (o.wrong !== 'lets in after handing over') p.written.logs += settle(p).written
  pack(h)
  if (o.wrong === 'lets in after handing over') { p.written.logs += settle(p).written; pack(h) }
  return h
}
/** the giver wrote something after the handing over began: it goes to the end of the stream */
export const more = (h: Handover): void => { pack(h) }

/** The giver's turn: it reads what the taker confirmed, and deposits as far as the window lets it. If nothing
 *  was confirmed for as long as the carrier keeps a document, it lays out again from what was confirmed: it goes
 *  by what the taker has, not by what it sent. Returns how many it deposited. */
export function gives (h: Handover): number {
  const { c, giver, taker } = h
  const acks = collect(c, giver, taker)
  for (const a of acks) {
    const upTo = (a.body as { upTo: number }).upTo
    if (upTo > h.confirmed) { h.confirmed = upTo; h.movedAt = c.now }
  }
  if (acks.length) acknowledge(c, giver, taker, acks.map((a) => a.id))
  if (h.confirmed < h.sent && c.now - h.movedAt > c.keeps) { h.sent = h.confirmed; h.movedAt = c.now; h.laid++ }
  const window = h.wrong === 'no window' || h.wrong === 'an answer per log' ? Infinity : WINDOW
  let n = 0
  for (; h.sent < h.docs.length && h.sent - h.confirmed < window; h.sent++, n++) {
    const items = h.docs[h.sent] as Item[]
    deposit(c, giver, taker, { n: h.sent, items }, h.wrong === 'an answer per log' ? sizeOf(items) : DOC)
  }
  return n
}

/** The taker's turn: it collects, takes in what it can in whatever order it comes, acknowledges in parts the
 *  carrier accepts, and tells the giver how far it has the stream without a gap. Returns how many it collected. */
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
    deposit(c, taker, giver, { upTo }, 64)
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
