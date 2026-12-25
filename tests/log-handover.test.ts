// A device takes another in through a carrier with the bounds of the mediator that runs (src/lab/log-many/
// handover.ts): what arrives, when the new device can write, what the carrier keeps and sees, and what goes wrong
// with the ways that are wrong on purpose.
import { describe, expect, test } from 'vitest'
import type { Replica } from '../src/lab/log-foundation/graph'
import { recover } from '../src/lab/log-many/recover'
import { DAY, DOC, WINDOW, acknowledge, carrier, collect, deposit, gives, more, opens, pass, runs, stands, takeIn, takes, usable, type Carrier, type Handover } from '../src/lab/log-many/handover'
import { judgedById, note, otherSide, person, type Person } from '../src/lab/log-many/many'

const [PHONE, TABLET, LAPTOP] = ['the phone', 'the tablet', 'the laptop'] as [string, string, string]
/** a person with so many relations, each with so many entries of so many characters in all, written by the phone */
function withRelations (n: number, chars = 2_000, entries = 4): Person {
  const p = person('a key per device', [PHONE, TABLET], n)
  const text = 'x'.repeat(Math.floor(chars / entries))
  for (let i = 0; i < n; i++) for (let k = 0; k < entries; k++) note(p, PHONE, i, `${k} ${text}`)
  return p
}
const waiting = (c: Carrier, from: string, to: string): number => (c.waiting[`${from}>${to}`] ?? []).length
/** the new device writes in a log and the other side of the log judges it (the note first, then the reading) */
const writes = (p: Person, i: number): string | undefined => { const id = note(p, LAPTOP, i, 'from the new device').id; return judgedById(otherSide(p, i))[id] }
const all = (h: Handover): boolean[] => h.p.logs.map((_, i) => usable(h, i))
/** the documents of a handing over that carry the directory, and those that carry logs */
const ofDirectory = (h: Handover): number => h.docs.filter((d) => d.some((it) => 'dir' in it)).length

describe('the carrier of this bench has the bounds of the mediator that runs', () => {
  test('one sender has at most 100 waiting for one recipient; the next is refused and the sender is not told', () => {
    const c = carrier()
    opens(c, 'b')
    for (let n = 0; n < 120; n++) expect(deposit(c, 'a', 'b', n, 10)).toBeUndefined()
    expect([waiting(c, 'a', 'b'), c.refused]).toEqual([100, 20])
    // another sender has its own count
    deposit(c, 'x', 'b', 0, 10)
    expect(waiting(c, 'x', 'b')).toBe(1)
  })
  test('nothing is kept for an address that was never opened', () => {
    const c = carrier()
    deposit(c, 'a', 'b', 0, 10)
    opens(c, 'b')
    expect([collect(c, 'b', 'a').length, c.nowhere]).toEqual([0, 1])
  })
  test('a document stays until it is acknowledged, and for seven days', () => {
    const c = carrier()
    opens(c, 'b')
    deposit(c, 'a', 'b', 'one', 10)
    expect(collect(c, 'b', 'a')).toHaveLength(1)
    expect(collect(c, 'b', 'a')).toHaveLength(1)
    pass(c, 7 * DAY)
    expect(collect(c, 'b', 'a')).toHaveLength(1)
    pass(c, 1)
    expect([collect(c, 'b', 'a').length, c.expired]).toEqual([0, 1])
    deposit(c, 'a', 'b', 'two', 10)
    expect(acknowledge(c, 'b', 'a', collect(c, 'b', 'a').map((d) => d.id))).toBe(true)
    expect(collect(c, 'b', 'a')).toHaveLength(0)
  })
  test('an acknowledgement that names more than 100 is refused as a whole', () => {
    const c = carrier({ limit: 1000, most: 100 })
    opens(c, 'b')
    for (let n = 0; n < 101; n++) deposit(c, 'a', 'b', n, 10)
    const ids = (c.waiting['a>b'] ?? []).map((d) => d.id)
    expect(acknowledge(c, 'b', 'a', ids)).toBe(false)
    expect(waiting(c, 'a', 'b')).toBe(101)
    expect(acknowledge(c, 'b', 'a', ids.slice(0, 100))).toBe(true)
    expect(waiting(c, 'a', 'b')).toBe(1)
  })
})

describe('the phone takes the laptop in, both on', () => {
  test.each([[30, 23_000], [100, 23_000], [300, 23_000], [30, 50_000]])('%i relations of %i characters each: all arrive, nothing is refused, never more than the window waits, and the laptop writes in every one', (n, chars) => {
    const p = withRelations(n, chars, 17)
    const c = carrier()
    const h = takeIn(p, LAPTOP, c)
    // to let the laptop in costs one entry in the directory and one in every log, written on the phone
    expect(p.written).toEqual({ directory: 1, logs: n })
    runs(h)
    expect(stands(h)).toEqual({ listed: n, usable: n })
    expect([c.refused, c.nowhere, c.expired]).toEqual([0, 0, 0])
    expect(c.peak).toBeLessThanOrEqual(WINDOW)
    expect(waiting(c, PHONE, LAPTOP) + waiting(c, LAPTOP, PHONE)).toBe(0)
    for (const i of [0, Math.floor(n / 2), n - 1]) expect(writes(p, i)).toBe('in effect')
    // the documents: as many as the bytes ask for, give or take the entries that do not fill one to the end
    const docs = c.seen.filter((s) => s.from === PHONE).length
    expect(docs).toBe(h.docs.length)
    expect(docs).toBeGreaterThanOrEqual(Math.ceil(n * chars / DOC))
    expect(docs).toBeLessThanOrEqual(Math.ceil(n * (chars + 17 * 600 + 1500) / DOC) + 1)
  }, 120_000)
  test('the first relation can be used after the directory and one more document, and the ones asked for first come first', () => {
    const p = withRelations(100, 23_000, 17)
    const c = carrier()
    const h = takeIn(p, LAPTOP, c, { recent: [77, 5] })
    const firstWith = (i: number): number => h.docs.findIndex((d) => d.some((it) => 'log' in it && it.log === p.logs[i]!.id))
    const lastWith = (i: number): number => h.docs.reduce((at, d, n) => d.some((it) => 'log' in it && it.log === p.logs[i]!.id) ? n : at, -1)
    const directory = ofDirectory(h) - 1
    expect(directory).toBe(0)
    expect(lastWith(77)).toBeLessThanOrEqual(directory + 1)
    expect(firstWith(5)).toBeGreaterThanOrEqual(lastWith(77))
    expect(firstWith(0)).toBeGreaterThanOrEqual(lastWith(5))
    // the carrier hands over two documents and no more: the laptop knows of all and writes in the first
    gives(h)
    const key = `${PHONE}>${LAPTOP}`
    const laid = c.waiting[key]!
    c.waiting[key] = laid.slice(0, 2)
    takes(h)
    c.waiting[key] = laid.slice(2)
    expect(usable(h, 77)).toBe(true)
    expect(writes(p, 77)).toBe('in effect')
    expect(stands(h).listed).toBe(100)
    expect(stands(h).usable).toBeLessThan(5)
  })
  test('what the carrier hands over in another order gives the same', () => {
    const p = withRelations(60, 23_000, 17)
    const c = carrier({ sequence: (d) => [...d].reverse() })
    const h = takeIn(p, LAPTOP, c)
    runs(h)
    expect(stands(h)).toEqual({ listed: 60, usable: 60 })
    expect(writes(p, 59)).toBe('in effect')
  })
  test('a carrier that hands over 100 at a time and takes 30 names per acknowledgement: the laptop acknowledges in parts', () => {
    const p = withRelations(100, 23_000, 17)
    const c = carrier({ most: 30 })
    const h = takeIn(p, LAPTOP, c)
    // (what waits is handed over whole, as the mediator does over an open connection)
    c.sequence = () => [...(c.waiting[`${PHONE}>${LAPTOP}`] ?? [])]
    runs(h)
    expect(stands(h)).toEqual({ listed: 100, usable: 100 })
    expect(waiting(c, PHONE, LAPTOP)).toBe(0)
  })
  test('what the phone writes while it hands over goes to the end of the stream and arrives', () => {
    const p = withRelations(40, 23_000, 17)
    const c = carrier()
    const h = takeIn(p, LAPTOP, c)
    gives(h); takes(h)
    const late = note(p, PHONE, 3, 'written meanwhile')
    more(h)
    runs(h)
    expect((p.logs[3]!.at[LAPTOP] as Replica).accepted[late.id]).toBeDefined()
  })
})

describe('what the one who runs the carrier sees', () => {
  test('documents of one size between two addresses, and not one per relation', () => {
    const p = withRelations(100, 23_000, 17)
    const c = carrier()
    runs(takeIn(p, LAPTOP, c))
    const out = c.seen.filter((s) => s.from === PHONE)
    expect(new Set(out.map((s) => s.bytes))).toEqual(new Set([DOC]))
    expect(new Set(c.seen.map((s) => `${s.from}>${s.to}`))).toEqual(new Set([`${PHONE}>${LAPTOP}`, `${LAPTOP}>${PHONE}`]))
    expect(out.length).not.toBe(100)
    // the same number of documents with half as many relations of twice the size: the count says how much, not how many
    const q = withRelations(50, 46_000, 34)
    const d = carrier()
    runs(takeIn(q, LAPTOP, d))
    expect(Math.abs(d.seen.filter((s) => s.from === PHONE).length - out.length)).toBeLessThanOrEqual(1)
  })
  test('wrong on purpose, an answer per log: the count of the documents is the number of relations', () => {
    const p = withRelations(100, 23_000, 17)
    // (a carrier without the bound, to look at the count alone)
    const c = carrier({ limit: 10_000 })
    const h = takeIn(p, LAPTOP, c, { wrong: 'an answer per log' })
    for (let n = 0; n < 50; n++) { gives(h); takes(h) }
    expect(c.seen.filter((s) => s.from === PHONE).length - ofDirectory(h)).toBe(100)
  })
})

describe('the handing over breaks off', () => {
  test('the phone goes off in the middle: what has arrived can be used, the rest comes when it is on again', () => {
    const p = withRelations(300, 23_000, 17)
    const c = carrier()
    const h = takeIn(p, LAPTOP, c)
    gives(h); takes(h)
    // the phone is off: the laptop takes what waits and has no more to take
    expect(takes(h)).toBe(0)
    const part = stands(h)
    expect(part.listed).toBe(300)
    expect(part.usable).toBeGreaterThan(100)
    expect(part.usable).toBeLessThan(300)
    expect(writes(p, all(h).indexOf(true))).toBe('in effect')
    pass(c, 3 * DAY)
    runs(h)
    expect(stands(h)).toEqual({ listed: 300, usable: 300 })
    expect([c.refused, c.expired]).toEqual([0, 0])
  }, 120_000)
  test('the laptop goes off: the phone lays out as many as the window and keeps the rest; nothing is refused', () => {
    const p = withRelations(300, 23_000, 17)
    const c = carrier()
    const h = takeIn(p, LAPTOP, c)
    for (let n = 0; n < 5; n++) gives(h)
    expect([waiting(c, PHONE, LAPTOP), c.refused, h.sent]).toEqual([WINDOW, 0, WINDOW])
    expect(h.docs.length).toBeGreaterThan(100)
    pass(c, 6 * DAY)
    runs(h)
    expect(stands(h)).toEqual({ listed: 300, usable: 300 })
    expect([c.refused, c.expired, h.laid]).toEqual([0, 0, 0])
  }, 120_000)
  test('the laptop is off for more than seven days: what waited is gone, the phone lays it out again, and all arrives', () => {
    const p = withRelations(300, 23_000, 17)
    const c = carrier()
    const h = takeIn(p, LAPTOP, c)
    gives(h)
    pass(c, 7 * DAY + 1)
    expect([waiting(c, PHONE, LAPTOP), c.expired]).toEqual([0, WINDOW])
    // the laptop is back and finds nothing; the phone, at its next turn, sees that nothing was confirmed for so long
    expect(takes(h)).toBe(0)
    expect(stands(h).usable).toBe(0)
    runs(h)
    expect(h.laid).toBe(1)
    expect(stands(h)).toEqual({ listed: 300, usable: 300 })
    expect(c.refused).toBe(0)
  }, 120_000)
  test('the phone is lost in the middle: the laptop takes over with what it has and knows how many relations it lacks; those are gone', () => {
    const p = withRelations(300, 23_000, 17)
    const c = carrier()
    const h = takeIn(p, LAPTOP, c)
    gives(h); takes(h)
    const { listed, usable: have } = stands(h)
    const held = all(h).flatMap((u, i) => u ? [i] : [])
    const r = recover(p, { device: LAPTOP, lost: [PHONE], logs: held })
    expect(r.found).toEqual(held)
    expect(r.missing).toHaveLength(listed - have)
    expect(p.manager).toBe(LAPTOP)
    const i = held[0] as number
    expect(writes(p, i)).toBe('in effect')
    expect(judgedById(otherSide(p, i))[note(p, PHONE, i, 'found by someone').id]).not.toBe('in effect')
    // nobody holds the others: the laptop has nothing of them, and the carrier keeps nothing for it
    pass(c, 30 * DAY)
    expect(takes(h)).toBe(0)
    expect(stands(h).usable).toBe(have)
  }, 120_000)
})

describe('ways of handing over that are wrong on purpose', () => {
  test('no window, the laptop off: the carrier refuses what is past its bound, the phone holds all as deposited, and the laptop waits seven days for the rest', () => {
    const p = withRelations(300, 23_000, 17)
    const c = carrier()
    const h = takeIn(p, LAPTOP, c, { wrong: 'no window' })
    gives(h)
    expect(h.sent).toBe(h.docs.length)
    expect(c.refused).toBe(h.docs.length - 100)
    // the laptop is back, both are on: nothing more comes
    for (let n = 0; n < 20; n++) { takes(h); gives(h) }
    const part = stands(h).usable
    expect(part).toBeLessThan(300)
    pass(c, 7 * DAY)
    for (let n = 0; n < 20; n++) { takes(h); gives(h) }
    expect(stands(h).usable).toBe(part)
    pass(c, 1)
    for (let n = 0; n < 20; n++) { gives(h); takes(h) }
    expect(stands(h).usable).toBeGreaterThan(part)
  }, 120_000)
  test('an answer per log, the laptop off: 300 answers, 100 kept, the rest refused without a word', () => {
    const p = withRelations(300, 2_000, 4)
    const c = carrier()
    const h = takeIn(p, LAPTOP, c, { wrong: 'an answer per log' })
    gives(h)
    expect(h.docs.length - ofDirectory(h)).toBe(300)
    expect([waiting(c, PHONE, LAPTOP), c.refused]).toEqual([100, h.docs.length - 100])
    expect(h.sent).toBe(h.docs.length)
    takes(h)
    expect(stands(h).usable).toBe(100 - ofDirectory(h))
  })
  test('lets in after handing over: every relation is there and none can be used until the last documents', () => {
    const p = withRelations(300, 23_000, 17)
    const c = carrier()
    const h = takeIn(p, LAPTOP, c, { wrong: 'lets in after handing over' })
    gives(h); takes(h)
    expect(h.p.logs.filter((l) => l.at[LAPTOP] !== undefined).length).toBeGreaterThan(100)
    expect(stands(h).usable).toBe(0)
    runs(h)
    expect(stands(h).usable).toBe(300)
  }, 120_000)
  test('deposits before the other opened: nothing is kept, and the phone holds it as deposited', () => {
    const p = withRelations(30, 2_000, 4)
    const c = carrier()
    const h = takeIn(p, LAPTOP, c, { wrong: 'deposits before the other opened' })
    gives(h)
    opens(c, LAPTOP)
    expect([takes(h), c.nowhere, h.sent]).toEqual([0, h.docs.length, h.docs.length])
    expect(stands(h)).toEqual({ listed: 0, usable: 0 })
  })
})
