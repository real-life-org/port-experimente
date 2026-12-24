// What the log costs as it grows (log-cost/COST.md): an index that is kept
// while entries come in, beside the foundation (log-foundation/graph.ts),
// which works every answer out anew from all entries.
//
// The index answers what the foundation answers (heads, heights, "is this
// entry before that one", a page of what an asker lacks) and counts the
// steps it takes. It decides nothing: it sits behind `take`, and is handed
// entries whose predecessors it already has.
import { copy, type Entry } from '../log-foundation/graph'
import { type Ask, type Page } from '../log-foundation/exchange'

/** One entry as the index keeps it. `lane`, `seq`: its place in a chain of entries of one writer, each after the
 *  one before. `clock`: for every lane, how far this entry's ancestors (itself included) reach in it; a lane beyond
 *  its length stands at 0. */
export interface Node { e: Entry, height: number, lane: number, seq: number, clock: Int32Array }

/** `ids[lane][seq - 1]`: the entries of a lane in their order. `open`: the lanes a writer has. `steps`: what the
 *  index has looked at so far, one for every number of a clock and every entry it touched. */
export interface Index { nodes: Map<string, Node>, heads: Set<string>, ids: string[][], open: Map<string, number[]>, steps: number, wrong?: Wrong }
/** an index that is wrong on purpose, for the runs that must fail: it keeps one lane per writer whatever the writer
 *  had seen */
export type Wrong = 'one lane per writer'

export const index = (wrong?: Wrong): Index => ({ nodes: new Map(), heads: new Set(), ids: [], open: new Map(), steps: 0, ...(wrong ? { wrong } : {}) })

const at = (c: Int32Array, lane: number): number => (lane < c.length ? c[lane] as number : 0)
/** the furthest of several clocks, lane by lane, `lanes` long */
export function furthest (ix: { steps: number }, clocks: Int32Array[], lanes: number): Int32Array {
  const m = new Int32Array(lanes)
  for (const c of clocks) { ix.steps += c.length; for (let i = 0; i < c.length; i++) if ((c[i] as number) > (m[i] as number)) m[i] = c[i] as number }
  return m
}

/** An entry comes in. `prev`: those of its predecessors this index keeps (a strand's index keeps only the
 *  strand's). `more`: clocks of this index that the entry is also after, by a way that does not run through `prev`.
 *  `false`, and nothing kept, if a predecessor is not here or the entry already is. */
export function add (ix: Index, e: Entry, prev: string[] = e.prev, more: Int32Array[] = []): boolean {
  if (ix.nodes.has(e.id)) return false
  const before = prev.map((p) => ix.nodes.get(p))
  if (before.some((n) => n === undefined)) return false
  const ns = before as Node[]
  let clock = furthest(ix, [...ns.map((n) => n.clock), ...more], ix.ids.length)
  // a lane of this writer whose last entry is among the ancestors goes on; otherwise the writer wrote beside its
  // own last entry (two devices under one name, or a strand begun anew), and a lane opens
  const mine = ix.open.get(e.writer) ?? []
  ix.steps += mine.length
  let lane = ix.wrong === 'one lane per writer' ? mine[0] : mine.find((l) => at(clock, l) === (ix.ids[l] as string[]).length)
  // (a clock is exactly as long as there are lanes when its entry comes in: nothing is kept beyond what is counted)
  if (lane === undefined) { lane = ix.ids.length; ix.ids.push([]); ix.open.set(e.writer, [...mine, lane]); const longer = new Int32Array(lane + 1); longer.set(clock); clock = longer; ix.steps += lane + 1 }
  const seq = (ix.ids[lane] as string[]).push(e.id)
  clock[lane] = seq
  ix.nodes.set(e.id, { e, height: ns.length ? 1 + Math.max(...ns.map((n) => n.height)) : 0, lane, seq, clock })
  for (const p of prev) ix.heads.delete(p)
  ix.heads.add(e.id)
  ix.steps += 1 + prev.length
  return true
}

/** whether one entry is an ancestor of another: one number of one clock */
export function before (ix: Index, older: string, younger: string): boolean {
  const a = ix.nodes.get(older), b = ix.nodes.get(younger)
  ix.steps += 1
  return a !== undefined && b !== undefined && older !== younger && at(b.clock, a.lane) >= a.seq
}

export const headsOf = (ix: Index): string[] => [...ix.heads].sort()

const later = (ah: number, aid: string, bh: number, bid: string): boolean => ah > bh || (ah === bh && aid > bid)

/** One page of what an asker lacks by its heads, in the foundation's one order (by height, then by id), behind the
 *  entry `after`. Nothing is kept between two pages, and no page looks at what the asker already has: in every lane
 *  the place to go on from is found by halving, and the lanes are then read side by side. (Asking by name, `want`
 *  and `only`, is the repair of the exchange and is not measured here.) */
export function page (ix: Index, asked: Ask, limit: number): Page {
  // (the foundation's check of a page's size, before anything is looked at)
  if (!(limit === Infinity || (Number.isInteger(limit) && limit > 0))) throw new Error('a page has a whole number of entries, at least one')
  const lanes = ix.ids.length
  const known = furthest(ix, asked.have.map((h) => ix.nodes.get(h)).filter((n) => n !== undefined).map((n) => (n as Node).clock), lanes)
  const cur = asked.after === undefined ? undefined : ix.nodes.get(asked.after)
  // (the foundation starts over when the place to go on from is not among what the asker lacks)
  const from = cur !== undefined && at(known, cur.lane) < cur.seq ? cur : undefined
  // a heap of the lanes, each standing at its next entry
  const heap: Array<{ lane: number, i: number, n: Node }> = []
  const less = (a: { n: Node }, b: { n: Node }): boolean => later(b.n.height, b.n.e.id, a.n.height, a.n.e.id)
  const push = (x: { lane: number, i: number, n: Node }): void => {
    heap.push(x)
    for (let k = heap.length - 1; k > 0;) { const up = (k - 1) >> 1; ix.steps++; if (!less(heap[k] as { n: Node }, heap[up] as { n: Node })) break; [heap[k], heap[up]] = [heap[up] as typeof x, heap[k] as typeof x]; k = up }
  }
  const pop = (): { lane: number, i: number, n: Node } => {
    const top = heap[0] as { lane: number, i: number, n: Node }
    const last = heap.pop() as typeof top
    if (heap.length) {
      heap[0] = last
      for (let k = 0; ;) {
        const l = 2 * k + 1, r = l + 1
        let m = k
        ix.steps++
        if (l < heap.length && less(heap[l] as typeof top, heap[m] as typeof top)) m = l
        if (r < heap.length && less(heap[r] as typeof top, heap[m] as typeof top)) m = r
        if (m === k) break
        [heap[k], heap[m]] = [heap[m] as typeof top, heap[k] as typeof top]; k = m
      }
    }
    return top
  }
  for (let lane = 0; lane < lanes; lane++) {
    const ids = ix.ids[lane] as string[]
    let lo = at(known, lane), hi = ids.length
    if (from !== undefined) {
      // along a lane the height only grows: the first entry behind the place to go on from
      while (lo < hi) { const mid = (lo + hi) >> 1; const n = ix.nodes.get(ids[mid] as string) as Node; ix.steps++; if (later(n.height, n.e.id, from.height, from.e.id)) hi = mid; else lo = mid + 1 }
    }
    ix.steps++
    if (lo < ids.length) push({ lane, i: lo, n: ix.nodes.get(ids[lo] as string) as Node })
  }
  // (copies, as the foundation hands out: what the asker does with a page does not reach the index)
  const entries: Entry[] = []
  while (heap.length && entries.length < limit) {
    const x = pop()
    entries.push(copy(x.n.e))
    const ids = ix.ids[x.lane] as string[]
    if (x.i + 1 < ids.length) push({ lane: x.lane, i: x.i + 1, n: ix.nodes.get(ids[x.i + 1] as string) as Node })
  }
  return heap.length ? { entries, next: (entries.at(-1) as Entry).id, heads: headsOf(ix) } : { entries, heads: headsOf(ix) }
}

/** The numbers all clocks hold together, four bytes each: every clock has a buffer of its own, exactly as long as
 *  the clock. What the entries, the maps and the lists of the index take beside them is not counted. */
export const numbers = (ix: Index): number => { let n = 0; for (const x of ix.nodes.values()) n += x.clock.length; return n }

// ── a log in strands ─────────────────────────────────────────────────────
//
// One index per strand, and beside it what ties a strand to the strand of the devices: for every entry of a
// strand how far it had seen the devices' strand, and for every entry of the devices' strand how far it had seen
// each strand it named. So a clock is as long as its own strand has lanes, whatever the number of strands.

export const DEVICES = 'devices'
/** the strand an entry belongs to: named in its body; the devices' strand otherwise */
export const strandOf = (e: Entry): string => { const s = (e.body as { strand?: unknown } | null)?.strand; return typeof s === 'string' ? s : DEVICES }

/** `seen`: entry of a strand → clock of the devices' strand. `tips`: entry of the devices' strand → strand →
 *  clock of that strand. */
export interface Strands { of: Map<string, Index>, where: Map<string, string>, seen: Map<string, Int32Array>, tips: Map<string, Map<string, Int32Array>>, steps: number }
export const strands = (): Strands => ({ of: new Map([[DEVICES, index()]]), where: new Map(), seen: new Map(), tips: new Map(), steps: 0 })

/** An entry comes in. An entry of a strand names predecessors in its strand and in the devices' strand; an entry of
 *  the devices' strand names predecessors there and, to say how far it had seen them, in any strand. `false` if a
 *  predecessor is not here, or if an entry of a strand names another strand (bringing two strands together is not
 *  modelled). */
export function addS (sx: Strands, e: Entry): boolean {
  const s = strandOf(e)
  if (sx.where.has(e.id) || e.prev.some((p) => !sx.where.has(p))) return false
  const dev = sx.of.get(DEVICES) as Index
  const own = e.prev.filter((p) => sx.where.get(p) === s)
  const other = e.prev.filter((p) => sx.where.get(p) !== s)
  if (s !== DEVICES) {
    if (other.some((p) => sx.where.get(p) !== DEVICES)) return false
    const ix = sx.of.get(s) ?? index()
    sx.of.set(s, ix)
    // after a device entry it is also after all that entry had seen of this strand
    const viaDevices = other.map((p) => sx.tips.get(p)?.get(s)).filter((c) => c !== undefined) as Int32Array[]
    add(ix, e, own, viaDevices)
    sx.seen.set(e.id, furthest(sx, [...own.map((p) => sx.seen.get(p) as Int32Array), ...other.map((p) => (dev.nodes.get(p) as Node).clock)], dev.ids.length))
  } else {
    // after an entry of a strand it is also after all that entry had seen of the devices
    add(dev, e, own, other.map((p) => sx.seen.get(p) as Int32Array))
    // what it had seen of the strands: what the device entries before it had seen (those it names, and the last
    // of every lane that the strand entries it names had seen), and the strand entries it names themselves
    const from = new Set(own)
    for (const p of other) { const seen = sx.seen.get(p) as Int32Array; sx.steps += seen.length; for (let l = 0; l < seen.length; l++) if ((seen[l] as number) > 0) from.add((dev.ids[l] as string[])[(seen[l] as number) - 1] as string) }
    const tips = new Map<string, Int32Array>()
    const reach = (c: string, clock: Int32Array): void => {
      const lanes = (sx.of.get(c) as Index).ids.length
      const m = tips.get(c)
      tips.set(c, m === undefined || m.length < lanes ? furthest(sx, m === undefined ? [clock] : [m, clock], lanes) : furthest(sx, [m, clock], m.length))
    }
    for (const p of from) for (const [c, clock] of sx.tips.get(p) ?? []) reach(c, clock)
    for (const p of other) { const c = sx.where.get(p) as string; reach(c, ((sx.of.get(c) as Index).nodes.get(p) as Node).clock) }
    sx.tips.set(e.id, tips)
  }
  sx.where.set(e.id, s)
  return true
}

/** Whether one entry is an ancestor of another. Answered within a strand and between a strand and the devices'
 *  strand; between two other strands it is `undefined`: the index does not know, and nothing judged here asks. */
export function beforeS (sx: Strands, older: string, younger: string): boolean | undefined {
  const a = sx.where.get(older), b = sx.where.get(younger)
  if (a === undefined || b === undefined || older === younger) return false
  sx.steps++
  if (a === b) return before(sx.of.get(a) as Index, older, younger)
  const n = ((sx.of.get(a) as Index).nodes.get(older) as Node)
  if (b === DEVICES) { const c = sx.tips.get(younger)?.get(a); return c !== undefined && at(c, n.lane) >= n.seq }
  if (a === DEVICES) return at(sx.seen.get(younger) as Int32Array, n.lane) >= n.seq
  return undefined
}

export const stepsS = (sx: Strands): number => sx.steps + [...sx.of.values()].reduce((n, ix) => n + ix.steps, 0)
/** the numbers a log in strands keeps, by whose entries keep them. An entry of a contact's strand keeps its clock
 *  in its strand's index and what it had seen of the devices' strand; an entry of the devices' strand (the genesis
 *  is one) keeps its clock in that strand's index and what it had seen of every strand. With each, how many
 *  entries share them. */
export function numbersS (sx: Strands): { contacts: number, devices: number, all: number, contactEntries: number, deviceEntries: number } {
  const dev = sx.of.get(DEVICES) as Index
  const own = numbers(dev)
  const clocks = [...sx.of.values()].reduce((n, ix) => n + numbers(ix), 0)
  const seen = [...sx.seen.values()].reduce((n, c) => n + c.length, 0)
  const tips = [...sx.tips.values()].reduce((n, m) => n + [...m.values()].reduce((k, c) => k + c.length, 0), 0)
  const contacts = clocks - own + seen, devices = tips + own
  return { contacts, devices, all: clocks + seen + tips, contactEntries: sx.where.size - dev.nodes.size, deviceEntries: dev.nodes.size }
}
