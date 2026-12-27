// A star in pages (src/lab/star-pages/PAGES.md): one sender device, one receiver, and what travels between them.
// Nothing travels by itself: a test issues, delivers an envelope (again, late, out of order) and hands a report on.
import { createHash } from 'node:crypto'
import { pairContext } from 'rltp-recognition'
import type { Pair } from './form'
import { Receiver, type ReceiverWrong, type Report, type Taken } from './receiver'
import { Device, type Outgoing, type SenderWrong } from './sender'

export type Outcome = 'yes' | 'no' | 'undetermined'
export interface Run {
  /** the sender's devices; `device` is the first */
  devices: Device[], device: Device, receiver: Receiver, pair: Pair, to: string
  /** every envelope issued and not thrown away: each stays deliverable */
  bag: Outgoing[]
  reports: Report[]
  /** every arrival, as the receiver answered it */
  taken: Taken[]
  /** arrivals after which the receiver held a version beside versions that replace it */
  unclean: string[]
  told: number
  /** reports that changed what the device issues next */
  moved: number
  /** did the last `tell` leave a device with a new note of a version it does not know? */
  noted: boolean
}
export const anchor = (i: number): string => 'did:key:z6MkLabStarPages' + String(i).padStart(6, '0')
export const seedOf = (n: number): Uint8Array => new Uint8Array(32).fill(n)

/** a pair of the sender of `seed` with contact `n`, and the contact's key to open what arrives */
export async function pairFor (seed: number, n: number): Promise<{ pair: Pair, xPriv: CryptoKey }> {
  const nonce = new Uint8Array(createHash('sha256').update('star-pages/nonce/' + n).digest())
  const mine = await pairContext(seedOf(seed), nonce), theirs = await pairContext(new Uint8Array(createHash('sha256').update('star-pages/contact/' + n).digest()), nonce)
  const pair: Pair = { shared: new Uint8Array(createHash('sha256').update('star-pages/shared/' + seed + '/' + n).digest()), sender: mine.anchor, recipient: theirs.anchor, recipientKeyAgreement: theirs.keyAgreement }
  return { pair, xPriv: theirs.x.priv }
}
/** the receiver's side of a pair with the sender of `seed` */
export async function receiverFor (seed: number, n: number, wrong: ReceiverWrong = {}): Promise<{ pair: Pair, receiver: Receiver }> {
  const { pair, xPriv } = await pairFor(seed, n)
  return { pair, receiver: new Receiver(pair, xPriv, wrong) }
}
export async function start (seed = 1, wrong: { sender?: SenderWrong, receiver?: ReceiverWrong } = {}, n = 1): Promise<Run> {
  const { pair, receiver } = await receiverFor(seed, 1, wrong.receiver)
  const devices = Array.from({ length: n }, (_, i) => new Device(seedOf(seed), wrong.sender?.deviceTag ? { ...wrong.sender, deviceTag: 'd' + i } : wrong.sender, { others: n - 1, name: 'd' + i }))
  for (const d of devices) d.addPair(pair)
  return { devices, device: devices[0]!, receiver, pair, to: pair.recipient, bag: [], reports: [], taken: [], unclean: [], told: 0, moved: 0, noted: false }
}
/** device `i` issues what is due; `i` omitted: every device, one after the other */
export async function issue (R: Run, i?: number): Promise<Outgoing[]> {
  const out: Outgoing[] = []
  for (const d of i === undefined ? R.devices : [R.devices[i]!]) out.push(...await d.issue(R.to))
  R.bag.push(...out)
  return out
}
/** all devices of the sender meet, until each knows what every other knew */
export function meet (R: Run): void {
  for (let round = 0; round < 2; round++) for (let i = 1; i < R.devices.length; i++) Device.meet(R.devices[i - 1]!, R.devices[i]!)
}
export async function deliver (R: Run, o: Outgoing): Promise<Taken> {
  const t = await R.receiver.take(o.envelope)
  R.taken.push(t)
  if (R.receiver.unclean().length) R.unclean.push(o.id)
  if (t.result !== 'failed' && t.report) { R.reports.push(t.report); R.told++ }
  return t
}
/** hands every report to the device; whether one of them changed what it will issue */
export function tell (R: Run): boolean {
  let changed = false
  const notes = (): string => R.devices.map((d) => d.notes(R.to).join()).join('|'), before = notes()
  for (const r of R.reports.splice(0)) { let moved = false; for (const d of R.devices) moved = d.hears(R.to, r) || moved; if (moved) { changed = true; R.moved++ } }
  R.noted = notes() !== before
  return changed
}
/** Everything in the bag arrives, in the order given, until nothing moves. `quiet`: it came to rest. `again`: every
 *  envelope arrives in every round once more; without it each arrives once and leaves the bag. `meeting`: the
 *  sender's devices meet before each round. */
export async function settle (R: Run, order: (bag: Outgoing[]) => Outgoing[] = (b) => b, again = true, meeting = true): Promise<{ quiet: boolean, rounds: number }> {
  for (let round = 1; round <= 8; round++) {
    if (meeting) meet(R)
    const out = await issue(R)
    for (const o of order(again ? [...R.bag] : R.bag.splice(0))) await deliver(R, o)
    // a new note changes nothing yet; it does once the devices have learned of it, so another round is due
    if (!tell(R) && out.length === 0 && !(meeting && R.noted)) return { quiet: true, rounds: round }
  }
  return { quiet: false, rounds: 8 }
}
/** does the receiver find exactly the sender's contacts among `pool`? (`union`: those of any of its devices) */
export async function agree (R: Run, pool: readonly string[], union = false): Promise<boolean> {
  const list = [...new Set((union ? R.devices : [R.device]).flatMap((d) => d.view(R.to)))].sort()
  return (await R.receiver.shows(pool)).join() === list.filter((a) => pool.includes(a)).join()
}
/** `n` anchors that lie on `page` for this pair, from number `from` on */
export function anchorsOn (R: Run, page: string, n: number, from = 0): string[] {
  const found: string[] = []
  for (let i = from; found.length < n; i++) if (R.device.pageOf(R.to, anchor(i), page.length) === page) found.push(anchor(i))
  return found
}
export const sizeOf = (o: Outgoing): number => JSON.stringify(o.envelope).length
/** a small generator with a seed, so that a failing order can be run again */
export function random (seed: number): () => number {
  let a = seed >>> 0
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}
export function shuffled<T> (xs: T[], rnd: () => number): T[] {
  const a = [...xs]
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j]!, a[i]!] }
  return a
}
