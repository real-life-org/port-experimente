// A star in pages: what a round costs on this machine (src/lab/star-pages/MEASURE.md). Runs only with MEASURE=1:
//   MEASURE=1 npx vitest run tests/star-pages-measure.test.ts
// It prints times; the only things it asserts are counts.
import { expect, test } from 'vitest'
import { Receiver } from '../src/lab/star-pages/receiver'
import { Device, type Outgoing } from '../src/lab/star-pages/sender'
import { anchor, receiverFor, seedOf, sizeOf } from '../src/lab/star-pages/run'

const ms = async <T>(f: () => Promise<T>): Promise<[T, number]> => { const t = performance.now(); const v = await f(); return [v, performance.now() - t] }
const median = (xs: number[]): number => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]!

test.runIf(process.env.MEASURE === '1').each([30, 100, 300])('a person with %i contacts', async (n) => {
  const device = new Device(seedOf(1)), contacts = Array.from({ length: n }, (_, i) => anchor(i)), receivers: { to: string, receiver: Receiver }[] = []
  for (let i = 0; i < n; i++) { const { pair, receiver } = await receiverFor(1, i + 1); device.addPair(pair); receivers.push({ to: pair.recipient, receiver }) }
  for (const a of contacts) device.admit(a)
  const round = async (): Promise<Outgoing[][]> => { const out: Outgoing[][] = []; for (const r of receivers) out.push(await device.issue(r.to)); return out }
  const [first, tFirst] = await ms(round)
  const pages = first.map((o) => o.length)
  // the first receiver takes its star and looks for every contact it could know (here: all of them)
  const [, tTake] = await ms(async () => { for (const o of first[0]!) await receivers[0]!.receiver.take(o.envelope) })
  const [, tShow] = await ms(() => receivers[0]!.receiver.shows(contacts))
  device.admit(anchor(900_001))
  const [admit, tAdmit] = await ms(round)
  device.remove(contacts[7]!)
  const [remove, tRemove] = await ms(round)
  const one = admit[0]![0]!
  const [, tTakeOne] = await ms(() => receivers[0]!.receiver.take(one.envelope))
  const [, tShowOne] = await ms(() => receivers[0]!.receiver.shows(contacts))
  const docs = (r: Outgoing[][]): number => r.reduce((s, o) => s + o.length, 0)
  console.log([
    `${n} contacts, ${n} pairs`,
    `  pages per contact at the first delivery: ${Math.min(...pages)} to ${Math.max(...pages)}, median ${median(pages)}`,
    `  first delivery to all: ${docs(first)} documents, ${(docs(first) * sizeOf(one) / 1e6).toFixed(2)} MB sealed (not packed for the wire), ${tFirst.toFixed(0)} ms`,
    `  admit one: ${docs(admit)} documents, ${tAdmit.toFixed(0)} ms; remove one: ${docs(remove)} documents, ${tRemove.toFixed(0)} ms`,
    `  receiver: takes its first star (${first[0]!.length} pages) in ${tTake.toFixed(1)} ms, looks for ${n} anchors on it in ${tShow.toFixed(1)} ms`,
    `  receiver: takes one changed page in ${tTakeOne.toFixed(2)} ms, looks for ${n} anchors on all pages again in ${tShowOne.toFixed(1)} ms`,
  ].join('\n'))
  expect(docs(admit)).toBeGreaterThanOrEqual(n)
  expect(docs(remove)).toBe(n)
}, 600_000)
