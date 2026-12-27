// A star in pages: what a round costs on this machine (src/lab/star-pages/MEASURE.md). Runs only with MEASURE=1:
//   MEASURE=1 npx vitest run tests/star-pages-measure.test.ts
// One person whose contacts are the n receivers: each gets the list of the n - 1 others. It prints times; what it
// asserts are counts and that what was timed did what it was timed for.
import { expect, test } from 'vitest'
import type { Receiver } from '../src/lab/star-pages/receiver'
import { Device, type Outgoing } from '../src/lab/star-pages/sender'
import { receiverFor, seedOf, sizeOf } from '../src/lab/star-pages/run'

const ms = async <T>(f: () => Promise<T>): Promise<[T, number]> => { const t = performance.now(); const v = await f(); return [v, performance.now() - t] }
const median = (xs: number[]): number => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]!
interface Contact { to: string, receiver: Receiver }

test.runIf(process.env.MEASURE === '1').each([30, 100, 300])('a person with %i contacts', async (n) => {
  const device = new Device(seedOf(1)), contacts: Contact[] = []
  const add = async (i: number): Promise<Contact> => { const { pair, receiver } = await receiverFor(1, i + 1); device.addPair(pair); device.admit(pair.recipient); return { to: pair.recipient, receiver } }
  for (let i = 0; i < n; i++) contacts.push(await add(i))
  const anchors = (): string[] => contacts.map((c) => c.to)
  const round = async (to: Contact[]): Promise<Outgoing[][]> => { const out: Outgoing[][] = []; for (const c of to) out.push(await device.issue(c.to)); return out }
  const docs = (r: Outgoing[][]): number => r.reduce((s, o) => s + o.length, 0)
  const others = (c: Contact): string[] => anchors().filter((a) => a !== c.to).sort()

  const [first, tFirst] = await ms(() => round(contacts))
  const pages = first.map((o) => o.length), me = contacts[0]!
  // the first contact takes its star and looks for every other contact of the person
  const [took, tTake] = await ms(async () => { const r = []; for (const o of first[0]!) r.push(await me.receiver.take(o.envelope)); return r })
  expect(took.map((t) => t.result)).toEqual(first[0]!.map(() => 'taken'))
  expect(me.receiver.heads()).toHaveLength(first[0]!.length)
  const [shown, tShow] = await ms(() => me.receiver.shows(anchors()))
  expect(shown).toEqual(others(me))

  // a new contact: its own first star, and one changed page (or the halves of a split) to each contact before it
  const before = [...contacts], [fresh, tPair] = await ms(() => add(n))
  contacts.push(fresh)
  const [own, tOwn] = await ms(() => round([fresh]))
  expect(own[0]!.map((o) => o.page).sort()).toEqual(device.pages(fresh.to))
  for (const o of own[0]!) expect((await fresh.receiver.take(o.envelope)).result).toBe('taken')
  expect(fresh.receiver.heads().map((h) => h.page)).toEqual(device.pages(fresh.to))
  expect(await fresh.receiver.shows(anchors())).toEqual(others(fresh))
  const [admit, tAdmit] = await ms(() => round(before))
  expect(admit.every((o) => o.length === 1 || o.length === 2)).toBe(true)
  const splits = admit.filter((o) => o.length === 2).length
  const [tookNew, tTakeNew] = await ms(async () => { const r = []; for (const o of admit[0]!) r.push(await me.receiver.take(o.envelope)); return r })
  expect(tookNew.map((t) => t.result)).toEqual(admit[0]!.map(() => 'taken'))
  const [shownNew, tShowNew] = await ms(() => me.receiver.shows(anchors()))
  expect(shownNew).toEqual(others(me))
  expect(shownNew).toContain(fresh.to)

  // a contact is removed: one changed page to each that stays
  const gone = contacts.splice(7, 1)[0]!
  device.remove(gone.to)
  const [remove, tRemove] = await ms(() => round(contacts))
  expect(remove.map((o) => o.length)).toEqual(contacts.map(() => 1))
  for (const o of remove[0]!) expect((await me.receiver.take(o.envelope)).result).toBe('taken')
  expect(await me.receiver.shows([...anchors(), gone.to])).toEqual(others(me))

  const size = sizeOf(first[0]![0]!)
  console.log([
    `${n} contacts, each a receiver of the list of the others`,
    `  pages per contact at the first delivery: ${Math.min(...pages)} to ${Math.max(...pages)}, median ${median(pages)}`,
    `  first delivery to all: ${docs(first)} documents, ${(docs(first) * size / 1e6).toFixed(2)} MB sealed (not packed for the wire), ${tFirst.toFixed(0)} ms`,
    `  a contact is admitted: its own first star ${docs(own)} documents, ${(tPair + tOwn).toFixed(0)} ms; to the ${before.length} before it ${docs(admit)} documents (${splits} with a split page, two documents), ${tAdmit.toFixed(0)} ms`,
    `  a contact is removed: ${docs(remove)} documents to the ${contacts.length} that stay, ${tRemove.toFixed(0)} ms`,
    `  receiver: takes its first star (${first[0]!.length} pages) in ${tTake.toFixed(1)} ms, looks for ${n} anchors on it in ${tShow.toFixed(1)} ms`,
    `  receiver: takes the change of an admission (${admit[0]!.length} document${admit[0]!.length > 1 ? 's, a split page' : ''}) in ${tTakeNew.toFixed(2)} ms, looks for ${n + 1} anchors on all pages again in ${tShowNew.toFixed(1)} ms`,
  ].join('\n'))
  expect(docs(admit)).toBe(before.length + splits)
}, 600_000)
