// Replaying a person's acts on her devices (log-foundation/ENCOUNTER.md) when there is a log per relation and not
// one log for everything (src/lab/log-many/STRANDS.md). Each log orders its own entries. Nothing orders an entry
// of one log against an entry of another. A device that gets the logs one after the other applies them in an
// order the acting device never had. The question: does the holder of the library come out the same?
//
// Real holders of the published library, unchanged. The logs here are plain graphs: who may write is not asked
// (side.ts and RELATION.md ask that); only the order of applying is.
import { randomBytes } from 'node:crypto'
import { contentId, copy, genesis, order, replica, take as takeEntry, takeContent, write, type Entry, type Replica } from '../log-foundation/graph'
import { device as holderDevice, run, short, type Act, type Device as HolderDevice } from '../log-foundation/encounter'

/* eslint-disable @typescript-eslint/no-explicit-any */

/** the log of what concerns the person as a whole */
export const PERSONAL = 'personal'
/** A device: its holder, its own replica of every log it has, and what it applied, in the order it did. */
export interface Device { key: string, d: HolderDevice, logs: Record<string, Replica>, applied: string[], sent: any[], withheld: any[], count: number }
/** the first entry of a log is the same for every device of the person */
const begin = (seed: number, name: string): Entry => genesis(`person:${seed}`, 'strand', { name })

export async function device (key: string, seed: number, clock: () => number): Promise<Device> {
  const logs: Record<string, Replica> = Object.create(null)
  logs[PERSONAL] = replica(begin(seed, PERSONAL))
  return { key, d: await holderDevice(key, logs[PERSONAL] as Replica, seed, clock), logs, applied: [], sent: [], withheld: [], count: 0 }
}
const logOf = (dev: Device, seed: number, name: string): Replica => (dev.logs[name] ??= replica(begin(seed, name)))

/** applies one entry of one log on the device's holder; what the library wants sent */
async function apply (dev: Device, name: string, e: Entry, mine: boolean): Promise<any[]> {
  // (the routine of the foundation, with the log the entry stands in as the device's log for this one call)
  const out = await run({ ...dev.d, r: dev.logs[name] as Replica, results: dev.d.results } as HolderDevice, e, {})
  dev.applied.push(e.id)
  ;(mine ? dev.sent : dev.withheld).push(...out)
  return mine ? out : []
}

/** The person acts on this device: the act is held down in the log named, with a fresh seed, the device's time and
 *  the device's count (how many entries it has written, over all its logs), and applied. */
export async function act (dev: Device, name: string, a: Act): Promise<{ result: any, outbound: any[] }> {
  const e = write(logOf(dev, dev.d.seed, name), dev.key, 'act', { ...a, seed: randomBytes(32).toString('hex'), when: dev.d.clock(), nth: ++dev.count })
  const outbound = await apply(dev, name, e, true)
  return { result: dev.d.results[e.id], outbound }
}
/** A document reaches this device: held down in the log named, with the envelope as the entry's content, and
 *  applied. */
export async function took (dev: Device, name: string, envelope: any, type: string): Promise<{ disposition: string, outbound: any[] }> {
  const e = write(logOf(dev, dev.d.seed, name), dev.key, 'took', { type: short(type), when: dev.d.clock(), nth: ++dev.count }, [JSON.stringify(envelope)])
  const outbound = await apply(dev, name, e, true)
  return { disposition: dev.d.results[e.id]?.disposition, outbound }
}

/** how a device that has the logs applies them: one log after the other in the order given, all entries by the
 *  time they carry, all entries by the count the writing device gave them, or by the time with the count deciding
 *  between entries of the same time */
export type Sequence = string[] | 'by the time of the entries' | 'by the count of the device' | 'by the time, and by the count where the time is the same'

/** A device with an empty holder gets logs of another, whole (all of them, or those named in `has`), and applies
 *  them. Nothing goes out. */
export async function replay (to: Device, from: Device, sequence: Sequence, has: string[] = Object.keys(from.logs)): Promise<void> {
  for (const [name, r] of Object.entries(from.logs)) {
    if (!has.includes(name)) continue
    const mine = logOf(to, to.d.seed, name)
    for (const e of order(r)) if (e.prev.length) takeEntry(mine, copy(e))
    for (const [c, text] of Object.entries(r.contents)) takeContent(mine, c, text)
  }
  const all = Object.entries(to.logs).flatMap(([name, r]) => order(r).filter((e) => e.prev.length > 0).map((e) => ({ name, e })))
  // (an explicit sequence names each log the device has exactly once; checked on the names, not on a count of entries)
  if (Array.isArray(sequence)) {
    const names = Object.keys(to.logs)
    if (new Set(sequence).size !== sequence.length || sequence.length !== names.length || names.some((n) => !sequence.includes(n))) throw new Error('the sequence names every log the device has once')
  }
  // (entries with the same time keep the order they have here: log after log)
  const by = (field: 'when' | 'nth') => [...all].sort((x, y) => (x.e.body as any)[field] - (y.e.body as any)[field])
  const both = (): typeof all => [...all].sort((x, y) => ((x.e.body as any).when - (y.e.body as any).when) || ((x.e.body as any).nth - (y.e.body as any).nth))
  const line = sequence === 'by the time, and by the count where the time is the same' ? both() : sequence === 'by the time of the entries' ? by('when') : sequence === 'by the count of the device' ? by('nth') : sequence.flatMap((name) => all.filter((x) => x.name === name))
  for (const { name, e } of line) if (!to.applied.includes(e.id)) await apply(to, name, e, false)
}

/* A holder for each relation: the other way to have no order between logs. Each relation's holder gets the
   founding and then only the entries of its own log. */

/** A device that keeps one holder for each log of a relation. The personal log holds the founding only. */
export interface Split { key: string, seed: number, clock: () => number, logs: Record<string, Replica>, holders: Record<string, HolderDevice>, order: string[], wrong?: SplitWrong }
/** run wrong on purpose, to see that a test notices */
export type SplitWrong = 'a holder begins without the founding'
export function split (key: string, seed: number, clock: () => number, wrong?: SplitWrong): Split {
  const logs: Record<string, Replica> = Object.create(null)
  logs[PERSONAL] = replica(begin(seed, PERSONAL))
  return { key, seed, clock, logs, holders: Object.create(null), order: [], wrong }
}
const entries = (r: Replica): Entry[] => order(r).filter((e) => e.prev.length > 0)
/** the holder of a relation; a new one first applies what the personal log holds */
async function holderOf (dev: Split, name: string): Promise<HolderDevice> {
  const had = dev.holders[name]
  if (had !== undefined) return had
  const r = (dev.logs[name] ??= replica(begin(dev.seed, name)))
  const h = await holderDevice(`${dev.key}/${name}`, r, dev.seed, dev.clock)
  if (dev.wrong !== 'a holder begins without the founding') for (const e of entries(dev.logs[PERSONAL] as Replica)) await run({ ...h, r: dev.logs[PERSONAL] as Replica } as HolderDevice, e, {})
  dev.holders[name] = h
  dev.order.push(name)
  return h
}
/** The person acts on a device with a holder for each relation. An act in the personal log is held down only: it
 *  reaches a holder when that holder begins. After the first holder began, an act in the personal log is not
 *  tried here. */
export async function actIn (dev: Split, name: string, a: Act): Promise<{ result: any, outbound: any[] }> {
  const body = { ...a, seed: randomBytes(32).toString('hex'), when: dev.clock() }
  if (name === PERSONAL) {
    if (dev.order.length > 0) throw new Error('not tried: an act in the personal log after a holder of a relation began')
    write(dev.logs[PERSONAL] as Replica, dev.key, 'act', body)
    return { result: undefined, outbound: [] }
  }
  const h = await holderOf(dev, name)
  const e = write(h.r, dev.key, 'act', body)
  const outbound = await run(h, e, {})
  return { result: h.results[e.id], outbound }
}
export async function tookIn (dev: Split, name: string, envelope: any, type: string): Promise<{ disposition: string, outbound: any[] }> {
  const h = await holderOf(dev, name)
  const e = write(h.r, dev.key, 'took', { type: short(type), when: dev.clock() }, [JSON.stringify(envelope)])
  const outbound = await run(h, e, {})
  return { disposition: h.results[e.id]?.disposition, outbound }
}
/** A device with no holder yet gets the logs of another, whole, and builds the holders of the relations in the
 *  order given. Nothing goes out. */
export async function replayIn (to: Split, from: Split, sequence: string[]): Promise<void> {
  const names = Object.keys(from.logs).filter((n) => n !== PERSONAL)
  if (sequence.length !== names.length || names.some((n) => !sequence.includes(n))) throw new Error('the sequence names every log of a relation once')
  for (const [name, r] of Object.entries(from.logs)) {
    const mine = (to.logs[name] ??= replica(begin(to.seed, name)))
    for (const e of entries(r)) takeEntry(mine, copy(e))
    for (const [c, text] of Object.entries(r.contents)) takeContent(mine, c, text)
  }
  for (const name of sequence) { const h = await holderOf(to, name); for (const e of entries(h.r)) await run(h, e, {}) }
}

/** what a holder has stored, as a whole */
export const stateOf = async (dev: Device): Promise<any> => dev.d.e.read()
/** what the holder of one relation has stored */
export const stateIn = async (dev: Split, name: string): Promise<any> => (dev.holders[name] as HolderDevice).e.read()
/** where two holder states differ, as paths */
export function differences (a: any, b: any, path = 'state', out: string[] = []): string[] {
  if (JSON.stringify(a) === JSON.stringify(b)) return out
  if (a && b && typeof a === 'object' && typeof b === 'object' && !Array.isArray(a) && !Array.isArray(b)) { for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) differences(a[k], b[k], `${path}.${k}`, out) } else out.push(path)
  return out
}
export { contentId }
