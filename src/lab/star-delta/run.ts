// A star as base and supplement (src/lab/star-delta/COMPARE.md): sender devices, one receiver, and what travels
// between them. The same bench as star-pages/run.ts: nothing travels by itself.
import type { Pair } from '../star-pages/form'
import { pairFor, seedOf } from '../star-pages/run'
import { Receiver, type ReceiverWrong, type Report, type Taken } from './receiver'
import { Device, type Outgoing, type SenderWrong } from './sender'

export interface Run {
  devices: Device[], device: Device, receiver: Receiver, pair: Pair, to: string
  bag: Outgoing[], reports: Report[], taken: Taken[], told: number, moved: number, noted: boolean
}
export async function start (seed = 1, wrong: { sender?: SenderWrong, receiver?: ReceiverWrong } = {}, n = 1): Promise<Run> {
  const { pair, xPriv } = await pairFor(seed, 1)
  const devices = Array.from({ length: n }, (_, i) => new Device(seedOf(seed), wrong.sender, { others: n - 1, name: 'd' + i }))
  for (const d of devices) d.addPair(pair)
  return { devices, device: devices[0]!, receiver: new Receiver(pair, xPriv, wrong.receiver), pair, to: pair.recipient, bag: [], reports: [], taken: [], told: 0, moved: 0, noted: false }
}
export async function issue (R: Run, i?: number): Promise<Outgoing[]> {
  const out: Outgoing[] = []
  for (const d of i === undefined ? R.devices : [R.devices[i]!]) out.push(...await d.issue(R.to))
  R.bag.push(...out)
  return out
}
export function meet (R: Run): void {
  for (let round = 0; round < 2; round++) for (let i = 1; i < R.devices.length; i++) Device.meet(R.devices[i - 1]!, R.devices[i]!)
}
export async function deliver (R: Run, o: Outgoing): Promise<Taken> {
  const t = await R.receiver.take(o.envelope)
  R.taken.push(t)
  if (t.result !== 'failed' && t.report) { R.reports.push(t.report); R.told++ }
  return t
}
export function tell (R: Run): boolean {
  let changed = false
  const notes = (): string => R.devices.map((d) => d.notes(R.to).join()).join('|'), before = notes()
  for (const r of R.reports.splice(0)) { let moved = false; for (const d of R.devices) moved = d.hears(R.to, r) || moved; if (moved) { changed = true; R.moved++ } }
  R.noted = notes() !== before
  return changed
}
/** as star-pages `settle`: everything in the bag arrives in the order given until nothing moves */
export async function settle (R: Run, order: (bag: Outgoing[]) => Outgoing[] = (b) => b, again = true, meeting = true): Promise<{ quiet: boolean, rounds: number }> {
  for (let round = 1; round <= 8; round++) {
    if (meeting) meet(R)
    const out = await issue(R)
    for (const o of order(again ? [...R.bag] : R.bag.splice(0))) await deliver(R, o)
    if (!tell(R) && out.length === 0 && !(meeting && R.noted)) return { quiet: true, rounds: round }
  }
  return { quiet: false, rounds: 8 }
}
export async function agree (R: Run, pool: readonly string[], union = false): Promise<boolean> {
  const list = [...new Set((union ? R.devices : [R.device]).flatMap((d) => d.view(R.to)))].sort()
  return (await R.receiver.shows(pool)).join() === list.filter((a) => pool.includes(a)).join()
}
export const sizeOf = (o: Outgoing): number => JSON.stringify(o.envelope).length
