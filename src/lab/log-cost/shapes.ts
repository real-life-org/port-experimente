// Logs of given shapes, made up for measuring (log-cost/COST.md). Every
// entry is a real entry of the foundation (its id is the digest of what is
// in it), listed with its predecessors before it. Who had seen what when
// writing is drawn from a seeded source: the same seed gives the same log.
import { genesis, idOf, PREV_MAX, type Entry } from '../log-foundation/graph'
import { DEVICES } from './index'

/** a source of numbers in [0, 1) that gives the same row for the same seed (mulberry32) */
export function seeded (seed: number): () => number {
  let a = seed >>> 0
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}

export interface Shape { genesis: Entry, entries: Entry[] }

const make = (log: string, prev: string[], writer: string, kind: string, body: unknown): Entry => {
  const e0 = { log, prev: [...prev].sort(), writer, kind, body, content: [] as string[] }
  return { ...e0, id: idOf(e0) }
}

/** `n` entries one after the other, by `writers` writers in turn */
export function line (n: number, writers = 1): Shape {
  const g = genesis('w0', 'person', { founder: 'w0' })
  const entries: Entry[] = []
  for (let i = 0, last = g.id; i < n; i++) { const e = make(g.id, [last], `w${i % writers}`, 'note', { i }); entries.push(e); last = e.id }
  return { genesis: g, entries }
}

/** What a writer had seen: the heads, per strand, of all it knows. */
type Seen = Map<string, Set<string>>
const headsIn = (m: Seen, s: string): Set<string> => { let h = m.get(s); if (h === undefined) { h = new Set(); m.set(s, h) } return h }
const copySeen = (m: Seen): Seen => new Map([...m].map(([s, h]) => [s, new Set(h)]))

export interface Mixed {
  /** how many write */
  writers: number
  /** how many entries, the joins not counted */
  entries: number
  /** how likely a writer has caught up with everything just before it writes */
  sync: number
  seed: number
  /** one writer that sees nothing of the others from this entry on to that one, and writes all the same */
  absent?: { from: number, to: number }
  /** how many names the writers write under: fewer than writers, and two of them share a name (two devices of one
   *  person that sign alike) */
  names?: number
}

/** One strand: every entry names all heads its writer had seen. With more heads than an entry may name, the writer
 *  first brings them together (join entries, as the foundation does). */
export function oneStrand (o: Mixed): Shape & { joins: number } {
  const rnd = seeded(o.seed)
  const g = genesis('w0', 'person', { founder: 'w0' })
  const all = new Set([g.id])
  const seen: Array<Set<string>> = Array.from({ length: o.writers }, () => new Set([g.id]))
  const entries: Entry[] = []
  let joins = 0
  const put = (w: number, kind: string, body: unknown, prev: string[]): void => {
    const e = make(g.id, prev, `w${w % (o.names ?? o.writers)}`, kind, body)
    entries.push(e)
    for (const p of prev) { all.delete(p); (seen[w] as Set<string>).delete(p) }
    all.add(e.id); (seen[w] as Set<string>).add(e.id)
  }
  for (let i = 0; i < o.entries; i++) {
    const away = o.absent !== undefined && i >= o.absent.from && i < o.absent.to
    const w = Math.floor(rnd() * o.writers)
    if (!(w === 0 && away) && rnd() < o.sync) seen[w] = new Set(all)
    for (let hs = [...(seen[w] as Set<string>)].sort(); hs.length > PREV_MAX; hs = [...(seen[w] as Set<string>)].sort()) { put(w, 'join', null, hs.slice(0, PREV_MAX)); joins++ }
    put(w, 'note', { i }, [...(seen[w] as Set<string>)])
  }
  return { genesis: g, entries, joins }
}

/** the most devices `inStrands` makes a log for */
export const DEVICES_MAX = PREV_MAX / 2

export interface Personal {
  devices: number
  contacts: number
  /** how many entries, those that only bind strands not counted */
  entries: number
  sync: number
  /** how likely an entry is one of the devices' strand (a device admitted, a setting): it names the heads of every
   *  strand its writer had seen */
  device: number
  seed: number
}

/** A log in strands: one strand per contact and the devices' strand. An entry of a contact's strand names the
 *  heads of that strand and of the devices' strand; an entry of the devices' strand names the heads of all strands,
 *  in as many entries as that takes. */
export function inStrands (o: Personal): Shape & { binds: number } {
  // an entry of a strand names the heads of its strand and of the devices' strand, each at most one per device:
  // with more than half of what an entry may name, an entry could not name them all
  if (!Number.isInteger(o.devices) || o.devices < 1 || o.devices > DEVICES_MAX) throw new Error(`a log in strands is made for 1 to ${DEVICES_MAX} devices`)
  const rnd = seeded(o.seed)
  const g = genesis('d0', 'person', { founder: 'd0' })
  const all: Seen = new Map([[DEVICES, new Set([g.id])]])
  let seen: Seen[] = Array.from({ length: o.devices }, () => copySeen(all))
  const entries: Entry[] = []
  let binds = 0
  const put = (d: number, strand: string, kind: string, body: Record<string, unknown>, prev: string[], own: string[]): Entry => {
    const e = make(g.id, prev, `d${d}`, kind, strand === DEVICES ? body : { ...body, strand })
    entries.push(e)
    for (const p of own) { headsIn(all, strand).delete(p); headsIn(seen[d] as Seen, strand).delete(p) }
    headsIn(all, strand).add(e.id); headsIn(seen[d] as Seen, strand).add(e.id)
    return e
  }
  for (let i = 0; i < o.entries; i++) {
    const d = Math.floor(rnd() * o.devices)
    if (rnd() < o.sync) seen = seen.map((s, k) => (k === d ? copySeen(all) : s))
    const mine = seen[d] as Seen
    if (rnd() < o.device) {
      // the heads of all strands, bound in entries of the devices' strand, each as full as an entry may be
      const tips = [...mine].filter(([s]) => s !== DEVICES).flatMap(([, h]) => [...h]).sort()
      for (let k = 0; ; k += PREV_MAX - o.devices) {
        const own = [...headsIn(mine, DEVICES)]
        const part = tips.slice(k, k + PREV_MAX - o.devices)
        const last = k + PREV_MAX - o.devices >= tips.length
        put(d, DEVICES, last ? 'setting' : 'bind', { i }, [...own, ...part], own)
        if (last) break
        binds++
      }
    } else {
      const strand = `c${Math.floor(rnd() * o.contacts)}`
      const own = [...headsIn(mine, strand)]
      put(d, strand, 'note', { i }, [...own, ...headsIn(mine, DEVICES)], own)
    }
  }
  return { genesis: g, entries, binds }
}
