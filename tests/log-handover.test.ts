// A device takes another in through a carrier with the bounds of the mediator that runs (src/lab/log-many/
// handover.ts): what arrives, when the new device can write, what the carrier keeps and sees, and what goes wrong
// with the ways that are wrong on purpose.
import { describe, expect, test } from 'vitest'
import type { Replica } from '../src/lab/log-foundation/graph'
import { side } from '../src/lab/log-many/side'
import { adopt, recover, seize } from '../src/lab/log-many/recover'
import { DAY, DOC, WINDOW, acknowledge, carrier, collect, counts, deposit, gives, more, opens, pair, pass, runs, sizeOf, stands, takeIn, takes, usable, type Carrier, type Handover } from '../src/lab/log-many/handover'
import { directoryOf, judgedById, note, open, otherSide, person, put, remove, settle, syncDirectory, tell, type Log, type Person } from '../src/lab/log-many/many'

const [PHONE, TABLET, LAPTOP] = ['the phone', 'the tablet', 'the laptop'] as [string, string, string]
/** a person with so many relations, each with so many entries of so many characters in all, written by the phone */
function withRelations (n: number, chars = 2_000, entries = 4): Person {
  const p = person('a key per device', [PHONE, TABLET], n)
  const text = 'x'.repeat(Math.floor(chars / entries))
  for (let i = 0; i < n; i++) for (let k = 0; k < entries; k++) note(p, PHONE, i, `${k} ${text}`)
  return p
}
const waiting = (c: Carrier, from: string, to: string): number => (c.waiting[pair(from, to)] ?? []).length
/** the new device writes in a log and the other side of the log judges it (the note first, then the reading) */
const writes = (p: Person, i: number): string | undefined => { const id = note(p, LAPTOP, i, 'from the new device').id; return judgedById(otherSide(p, i))[id] }
const all = (h: Handover): boolean[] => h.p.logs.map((_, i) => usable(h, i))
/** the documents of a handing over that carry the directory, and those that carry logs */
const ofDirectory = (h: Handover): number => h.docs.filter((d) => d.items.some((it) => 'dir' in it.item)).length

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
    const ids = (c.waiting[pair('a', 'b')] ?? []).map((d) => d.id)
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
    const firstWith = (i: number): number => h.docs.findIndex((d) => d.items.some(({ item: it }) => 'log' in it && it.log === p.logs[i]!.id))
    const lastWith = (i: number): number => h.docs.reduce((at, d, n) => d.items.some(({ item: it }) => 'log' in it && it.log === p.logs[i]!.id) ? n : at, -1)
    const directory = ofDirectory(h) - 1
    expect(directory).toBe(0)
    expect(lastWith(77)).toBeLessThanOrEqual(directory + 1)
    expect(firstWith(5)).toBeGreaterThanOrEqual(lastWith(77))
    expect(firstWith(0)).toBeGreaterThanOrEqual(lastWith(5))
    // the carrier hands over two documents and no more: the laptop knows of all and writes in the first
    gives(h)
    const key = pair(PHONE, LAPTOP)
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
    c.sequence = () => [...(c.waiting[pair(PHONE, LAPTOP)] ?? [])]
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
    expect([waiting(c, PHONE, LAPTOP), c.refused, counts(h).out]).toEqual([WINDOW, 0, WINDOW])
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
    expect(counts(h).out).toBe(h.docs.length)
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
    expect(counts(h).out).toBe(h.docs.length)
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
    expect([takes(h), c.nowhere, counts(h).out]).toEqual([0, h.docs.length, h.docs.length])
    expect(stands(h)).toEqual({ listed: 0, usable: 0 })
  })
})

/** whether the laptop has an entry of a log */
const has = (p: Person, i: number, id: string): boolean => (p.logs[i] as Log).at[LAPTOP]?.accepted[id] !== undefined

describe('the new device is removed while it is taken in', () => {
  test('after the handing over is through: what the phone writes then does not go to it', () => {
    const p = withRelations(3)
    const c = carrier()
    const h = takeIn(p, LAPTOP, c)
    runs(h)
    remove(p, LAPTOP)
    const late = note(p, PHONE, 0, 'after the removal')
    more(h)
    runs(h)
    expect([h.stopped, has(p, 0, late.id), waiting(c, PHONE, LAPTOP)]).toEqual([true, false, 0])
    // (wrong on purpose: the phone does not ask again, and the note arrives)
    const q = withRelations(3)
    const g = takeIn(q, LAPTOP, carrier(), { wrong: 'hands on after a removal' })
    runs(g)
    remove(q, LAPTOP)
    const told = note(q, PHONE, 0, 'after the removal')
    more(g); runs(g)
    expect(has(q, 0, told.id)).toBe(true)
  })
  test('in the middle: what waits at the carrier still reaches it, and that is all; laid out again after seven days, nothing goes out', () => {
    const p = withRelations(300, 23_000, 17)
    const c = carrier()
    const h = takeIn(p, LAPTOP, c)
    expect(gives(h)).toBe(WINDOW)
    remove(p, LAPTOP)
    // the phone cannot take back what it deposited: the carrier has no such call, and the laptop collects it
    expect(takes(h)).toBe(WINDOW)
    expect(gives(h)).toBe(0)
    expect(h.stopped).toBe(true)
    expect(takes(h)).toBe(0)
    pass(c, 8 * DAY)
    expect(gives(h)).toBe(0)
    expect(c.seen.filter((s) => s.from === PHONE)).toHaveLength(WINDOW)
  }, 120_000)
  /** the phone's control key drops the laptop's key in a log, and nothing in the directory says so */
  const dropIn = (p: Person, i: number): void => { const l = p.logs[i] as Log; l.sent.push(put(l.at[PHONE] as Replica, l.control, 'keys', { drop: [`key:${i}:device:${LAPTOP}`], add: [] }, l)) }
  test('a log whose keys no longer have the device, by the phone\'s replica: it is left out, the rest goes on; when the keys have it again, all of that log arrives', () => {
    const p = withRelations(3)
    const c = carrier()
    const h = takeIn(p, LAPTOP, c)
    runs(h)
    dropIn(p, 1)
    const kept = note(p, PHONE, 1, 'not for the laptop')
    const goes = note(p, PHONE, 2, 'for the laptop')
    more(h); runs(h)
    expect([has(p, 1, kept.id), has(p, 2, goes.id), h.stopped, h.where.has(kept.id)]).toEqual([false, true, false, false])
    // (left out when packing: its entries stood in no document, so none had to be taken out of one again)
    expect(h.withheld).toBe(0)
    // the directory still has the laptop: the manager brings the log in line again, and writes on
    settle(p)
    const later = note(p, PHONE, 1, 'for the laptop again')
    more(h); runs(h)
    expect([has(p, 1, kept.id), has(p, 1, later.id), usable(h, 1)]).toEqual([true, true, true])
    expect(counts(h)).toEqual({ ready: 0, out: 0, confirmed: h.docs.length })
  })
  test('the keys of a log drop the device after its entries were packed and before they go out: they are taken out of the document again, and come when the keys have it again', () => {
    const p = withRelations(3)
    const c = carrier()
    const h = takeIn(p, LAPTOP, c)
    dropIn(p, 1)
    runs(h)
    expect(h.withheld).toBeGreaterThan(0)
    expect([usable(h, 0), usable(h, 1), usable(h, 2)]).toEqual([true, false, true])
    expect((p.logs[1] as Log).at[LAPTOP]).toBeUndefined()
    settle(p)
    more(h); runs(h)
    expect(all(h)).toEqual([true, true, true])
    expect(Object.keys((p.logs[1] as Log).at[LAPTOP]!.accepted).sort()).toEqual(Object.keys((p.logs[1] as Log).at[PHONE]!.accepted).sort())
  })
})

describe('a document is counted in the bytes that go out', () => {
  test('text outside ASCII: no document that waits is larger than a document may be', () => {
    const p = person('a key per device', [PHONE, TABLET], 4)
    for (let i = 0; i < 4; i++) for (let k = 0; k < 6; k++) note(p, PHONE, i, `${k} ${'界'.repeat(7_000)}`)
    const c = carrier()
    const h = takeIn(p, LAPTOP, c)
    gives(h)
    const sizes = (c.waiting[pair(PHONE, LAPTOP)] ?? []).map((d) => sizeOf(d.body))
    expect(sizes.length).toBeGreaterThan(4)
    expect(Math.max(...sizes)).toBeLessThanOrEqual(DOC)
    runs(h)
    expect(stands(h)).toEqual({ listed: 4, usable: 4 })
  })
  test('an entry that does not fit a document: nobody is taken in, and nothing was written', () => {
    const p = withRelations(2)
    note(p, PHONE, 1, '界'.repeat(30_000))
    const before = Object.keys(p.dir[PHONE]!.accepted).length
    for (const again of [1, 2]) {
      expect(() => takeIn(p, LAPTOP, carrier()), `try ${again}`).toThrow(/does not fit a document/)
      expect([p.devices.includes(LAPTOP), Object.hasOwn(directoryOf(p.dir[PHONE]!).devices, LAPTOP), Object.keys(p.dir[PHONE]!.accepted).length]).toEqual([false, false, before])
    }
  })
  test('an entry the taking in itself would write does not fit (a device with a name of 70,000 characters): nobody is taken in, directory and logs are as they were', () => {
    const p = withRelations(2)
    const shape = (): unknown => [[...p.devices], Object.keys(p.dir), Object.keys(p.dir[PHONE]!.accepted).length, p.logs.map((l) => [l.sent.length, Object.keys(l.at), Object.keys(l.at[PHONE]!.accepted).length]), { ...p.written }]
    const before = shape()
    const c = carrier()
    expect(() => takeIn(p, 'x'.repeat(70_000), c)).toThrow(/does not fit a document/)
    expect(shape()).toEqual(before)
    expect([c.opened.size, c.seen.length]).toEqual([0, 0])
    // and a device with a name that fits is taken in after that as if nothing had been tried
    const h = takeIn(p, LAPTOP, c)
    runs(h)
    expect(stands(h)).toEqual({ listed: 2, usable: 2 })
  })
  test('such an entry written while the handing over runs: that log stops there for the new device, everything else arrives', () => {
    const p = withRelations(3)
    const c = carrier()
    const h = takeIn(p, LAPTOP, c)
    runs(h)
    const small = note(p, PHONE, 1, 'small, before')
    const large = note(p, PHONE, 1, '界'.repeat(30_000))
    const after = note(p, PHONE, 1, 'small, after')
    const other = note(p, PHONE, 2, 'in another log')
    expect(more(h)).toEqual({ [(p.logs[1] as Log).id]: large.id })
    runs(h)
    expect([small, large, after].map((e) => has(p, 1, e.id))).toEqual([true, false, false])
    expect(has(p, 2, other.id)).toBe(true)
    // asked again, the same is said, and what comes later elsewhere still goes out
    const later = note(p, PHONE, 0, 'later')
    expect(more(h)).toEqual({ [(p.logs[1] as Log).id]: large.id })
    runs(h)
    expect(has(p, 0, later.id)).toBe(true)
  })
})

describe('the time without progress', () => {
  test('begins when the first unconfirmed document goes out: a pause before the first turn lays nothing out twice', () => {
    const p = withRelations(300, 23_000, 17)
    const c = carrier()
    const h = takeIn(p, LAPTOP, c)
    pass(c, 7 * DAY + 1)
    gives(h); gives(h)
    expect([waiting(c, PHONE, LAPTOP), c.refused, h.laid]).toEqual([WINDOW, 0, 0])
  }, 120_000)
  test('the same after a pause before something more is written', () => {
    const p = withRelations(3)
    const c = carrier()
    const h = takeIn(p, LAPTOP, c)
    runs(h)
    pass(c, 30 * DAY)
    for (let k = 0; k < 200; k++) note(p, PHONE, k % 3, `${k} ${'x'.repeat(40_000)}`)
    more(h)
    gives(h); gives(h)
    expect([waiting(c, PHONE, LAPTOP), c.refused, h.laid]).toEqual([WINDOW, 0, 0])
  })
})

describe('every document has its own time', () => {
  /** the numbers of the documents that wait for the laptop, as the carrier has them */
  const numbers = (c: Carrier): number[] => (c.waiting[pair(PHONE, LAPTOP)] ?? []).map((d) => (d.body as { n: number }).n)
  const mixed = (wrong?: 'one clock for the window'): { c: Carrier, h: Handover, first: number } => {
    const p = withRelations(100, 23_000, 17)
    const c = carrier()
    const h = takeIn(p, LAPTOP, c, wrong === undefined ? {} : { wrong })
    const first = gives(h)
    pass(c, 6 * DAY)
    for (let k = 0; k < 200; k++) note(p, PHONE, k % 100, `${k} ${'x'.repeat(40_000)}`)
    more(h)
    gives(h)
    pass(c, 1.5 * DAY)
    return { c, h, first }
  }
  test('some deposited on day 0, more on day 6, nobody collects: on day 7.5 only what ran out is deposited again, nothing twice, nothing refused', () => {
    const { c, h, first } = mixed()
    expect(first).toBeLessThan(WINDOW)
    expect(numbers(c)).toHaveLength(WINDOW - first)
    expect(gives(h)).toBe(first)
    expect(numbers(c)).toHaveLength(WINDOW)
    expect(new Set(numbers(c)).size).toBe(WINDOW)
    expect([c.refused, counts(h).out]).toEqual([0, WINDOW])
    // and the laptop, back at last, gets all
    runs(h)
    pass(c, 8 * DAY); runs(h)
    expect(counts(h)).toEqual({ ready: 0, out: 0, confirmed: h.docs.length })
    expect(c.refused).toBe(0)
  }, 120_000)
  test('one document is lost at the carrier, the rest arrives: the laptop says which it has, and only the lost one is deposited again', () => {
    const p = withRelations(300, 23_000, 17)
    const c = carrier()
    const h = takeIn(p, LAPTOP, c)
    gives(h)
    c.waiting[pair(PHONE, LAPTOP)] = (c.waiting[pair(PHONE, LAPTOP)] ?? []).slice(1)
    expect(takes(h)).toBe(WINDOW - 1)
    gives(h)
    expect(counts(h).confirmed).toBe(WINDOW - 1)
    pass(c, 8 * DAY)
    const before = c.seen.filter((x) => x.from === PHONE).length
    gives(h)
    expect(h.docs[0]!.times).toBe(2)
    expect(h.docs.slice(1, WINDOW).every((d) => d.times === 1)).toBe(true)
    expect(c.seen.filter((x) => x.from === PHONE).length - before).toBeGreaterThan(0)
    runs(h)
    expect(stands(h)).toEqual({ listed: 300, usable: 300 })
  }, 120_000)
  test('wrong on purpose, one clock for the window: the later ones are deposited a second time while they still wait, and the carrier refuses', () => {
    const { c, h } = mixed('one clock for the window')
    gives(h)
    expect(new Set(numbers(c)).size).toBeLessThan(numbers(c).length)
    expect(c.refused).toBeGreaterThan(0)
  }, 120_000)
})

describe('what a device is called decides nothing in the handing over', () => {
  for (const [giver, taker] of [['constructor', '__proto__'], ['toString', 'constructor'], ['__proto__', 'hasOwnProperty']] as Array<[string, string]>) {
    test(`${giver} takes ${taker} in, is lost, and ${taker} goes on`, () => {
      const p = person('a key per device', [giver, 'valueOf'], 3)
      for (let i = 0; i < 3; i++) note(p, giver, i, `a note in ${i}`)
      const c = carrier()
      const h = takeIn(p, taker, c)
      runs(h)
      expect(stands(h)).toEqual({ listed: 3, usable: 3 })
      const r = recover(p, { device: taker, lost: [giver], logs: [0, 1, 2] })
      expect([r.found, r.missing]).toEqual([[0, 1, 2], []])
      const mine = note(p, taker, 0, 'from the new device')
      expect(judgedById(otherSide(p, 0))[mine.id]).toBe('in effect')
    })
  }
})

describe('what waits is kept by the pair of sender and recipient', () => {
  test('device names that contain the sign between them: the two directions stay apart', () => {
    const c = carrier()
    opens(c, 'a'); opens(c, 'a>a')
    deposit(c, 'a', 'a>a', 1, 10)
    expect([collect(c, 'a>a', 'a').length, collect(c, 'a', 'a>a').length]).toEqual([1, 0])
    const p = person('a key per device', ['a', 'b'], 2)
    note(p, 'a', 0, 'x')
    const h = takeIn(p, 'a>a', carrier())
    gives(h); takes(h)
    expect(() => takes(h)).not.toThrow()
    runs(h)
    expect(stands(h)).toEqual({ listed: 2, usable: 2 })
  })
})

describe('the giver is lost: what the new device goes on with', () => {
  test('only what it has: a note the phone wrote and never handed on is not taken from anywhere', () => {
    const p = withRelations(3)
    const c = carrier()
    const h = takeIn(p, LAPTOP, c)
    runs(h)
    const never = note(p, PHONE, 0, 'written and never handed on')
    const r = recover(p, { device: LAPTOP, lost: [PHONE], logs: [0, 1, 2] })
    expect(r.found).toEqual([0, 1, 2])
    expect(has(p, 0, never.id)).toBe(false)
    // (the other side of the log has it, and there it stands beside the change that dropped the phone's key)
    expect(judgedById(otherSide(p, 0))[never.id]).toBe('no effect: beside a change that drops its key')
  })
  test('a log named that the device has nothing of is missing, not found', () => {
    const p = withRelations(300, 23_000, 17)
    const h = takeIn(p, LAPTOP, carrier())
    gives(h); takes(h)
    const none = h.p.logs.findIndex((l) => l.at[LAPTOP] === undefined)
    expect(none).toBeGreaterThan(0)
    const r = recover(p, { device: LAPTOP, lost: [PHONE], logs: [0, none] })
    expect([r.found, r.missing.includes(none)]).toEqual([[0], true])
    expect((p.logs[none] as Log).at[LAPTOP]).toBeUndefined()
  }, 120_000)
  test('in a missing log the lost device still writes with effect; once the log is taken over, what it writes beside that has none', () => {
    const p = withRelations(2)
    const h = takeIn(p, LAPTOP, carrier())
    runs(h)
    const r = recover(p, { device: LAPTOP, lost: [PHONE], logs: [0] })
    expect([r.found, r.missing]).toEqual([[0], [1]])
    const between = note(p, PHONE, 1, 'in other hands, before the log is taken over')
    expect(judgedById(otherSide(p, 1))[between.id]).toBe('in effect')
    const inLine = note(p, PHONE, 0, 'in a log that was brought in line')
    expect(judgedById(otherSide(p, 0))[inLine.id]).toBe('no effect: beside a change that drops its key')
    // the log turns up (somebody hands it on, with all that was written there): the laptop takes it over
    expect(adopt(p).changed).toEqual([1])
    const j = judgedById(otherSide(p, 1))
    // what the laptop had when it wrote the change stands before it and stays; what comes beside it has no effect
    expect(j[between.id]).toBe('in effect')
    const after = note(p, PHONE, 1, 'after the log was taken over')
    expect(judgedById(otherSide(p, 1))[after.id]).toBe('no effect: beside a change that drops its key')
    expect(writes(p, 1)).toBe('in effect')
  })
})

describe('a device goes on with what it has of a log, after others managed before it', () => {
  const [M, A, B, C] = ['M', 'A', 'B', 'C'] as [string, string, string, string]
  /** the control keys that stand in a log by all that was ever written there */
  const stand = (p: Person, i: number): string[] => side(otherSide(p, i)).control
  /** the lost device, in other hands, changes the keys with a control key it held and writes: whether that counts */
  const stillWrites = (p: Person, device: string, i: number): boolean => {
    const l = p.logs[i] as Log
    if (l.at[device] === undefined) return false
    const key = Object.entries(l.held).filter(([, d]) => d === device).map(([k]) => k).pop()
    // (a device that never held a control key here writes with the key it has)
    const e = key === undefined ? note(p, device, i, 'in other hands') : note(p, device, i, 'in other hands', seize(p, device, i, key).own)
    return judgedById(otherSide(p, i))[e.id] === 'in effect'
  }
  /** B goes on alone with what it has of the named logs; afterwards, by all that was written: B's control key
   *  alone stands in each found log, B writes there, and no lost device does */
  const goesOn = (p: Person, lost: string[], logs: number[], found: number[], missing: number[] = []): void => {
    const r = recover(p, { device: B, lost, logs })
    expect([r.found, r.missing]).toEqual([found, missing])
    for (const i of found) {
      expect(stand(p, i), `log ${i}: control keys`).toEqual([(p.logs[i] as Log).control])
      expect((p.logs[i] as Log).held[(p.logs[i] as Log).control], `log ${i}: holder`).toBe(B)
      const mine = note(p, B, i, 'from B')
      expect(judgedById(otherSide(p, i))[mine.id], `log ${i}: B writes`).toBe('in effect')
      for (const d of lost) expect(stillWrites(p, d, i), `log ${i}: ${d} in other hands`).toBe(false)
    }
    // taken again, the step finds nothing to do in the found logs
    expect(settle(p, { secret: true, own: true, logs: found })).toEqual({ changed: [], written: 0 })
  }
  test('nobody took over before; B has the log as it is: found', () => {
    const p = person('a key per device', [M, A, B], 1)
    goesOn(p, [M, A], [0], [0])
  })
  test('A took over before, and B\'s replica shows it: found', () => {
    const p = person('a key per device', [M, A, B], 1)
    recover(p, { device: A, lost: [M] })
    syncDirectory(p, A, B); tell(p, 0, A, B)
    goesOn(p, [M, A], [0], [0])
  })
  test('A took over before, B\'s directory knows and its replica of the log does not show it: found, and A\'s control key is dropped by the name the directory has', () => {
    const p = person('a key per device', [M, A, B], 1)
    recover(p, { device: A, lost: [M] })
    syncDirectory(p, A, B)
    expect(Object.keys(p.logs[0]!.at[B]!.accepted)).toHaveLength(1)
    goesOn(p, [M, A], [0], [0])
    // (wrong on purpose: with the control keys of its replica alone, A's stands beside B's and A still changes the keys)
    const q = person('a key per device', [M, A, B], 1)
    recover(q, { device: A, lost: [M] })
    syncDirectory(q, A, B)
    recover(q, { device: B, lost: [], logs: [] })
    settle(q, { secret: true, own: true, logs: [0], wrong: 'drops only the control keys it sees' })
    expect(stand(q, 0)).toHaveLength(2)
    expect(stillWrites(q, A, 0)).toBe(true)
  })
  test('a log opened after the taking over, handed over whole (A took over from M, opened it, took B in): found', () => {
    const p = person('a key per device', [M, A], 1)
    recover(p, { device: A, lost: [M] })
    const i = open(p, A)
    note(p, A, i, 'in the new log')
    const h = takeIn(p, B, carrier())
    runs(h)
    expect([counts(h).confirmed, usable(h, 0), usable(h, i)]).toEqual([h.docs.length, true, true])
    goesOn(p, [M, A], [0, i], [0, i])
  })
  test('a log opened between two takings over, and one opened before both; B\'s replicas show neither taking over: both found', () => {
    const p = person('a key per device', [M, A, B, C], 1)
    recover(p, { device: A, lost: [M] })
    const i = open(p, A)
    syncDirectory(p, A, C); tell(p, 0, A, C); tell(p, i, A, C)
    recover(p, { device: C, lost: [A] })
    syncDirectory(p, C, B)
    expect(p.logs.map((l) => Object.keys(l.at[B]!.accepted).length)).toEqual([1, 1])
    goesOn(p, [M, A, C], [0, i], [0, i])
  })
  test('B itself took over before and loses the others now: found, and nothing is written where nothing changed', () => {
    const p = person('a key per device', [M, A, B], 2)
    recover(p, { device: B, lost: [M] })
    const control = p.logs.map((l) => l.control)
    goesOn(p, [M, A], [0, 1], [0, 1])
    expect(p.logs.map((l) => l.control)).toEqual(control)
  })
  test('A took over only one of two logs (the other was missing for it): both found for B, each by what stands there', () => {
    const p = person('a key per device', [M, A, B], 2)
    for (const i of [0, 1]) { tell(p, i, M, A); tell(p, i, M, B) }
    recover(p, { device: A, lost: [M], logs: [0] })
    syncDirectory(p, A, B)
    goesOn(p, [M, A], [0, 1], [0, 1])
  })
  test('a log B names and has nothing of, and one its directory does not list: missing; nothing is written there', () => {
    const p = person('a key per device', [M, A, B], 1)
    const i = open(p, A)
    const sent = p.logs[i]!.sent.length
    delete p.logs[0]!.at[B]
    goesOn(p, [M, A], [0, i], [], [0, i])
    expect(p.logs[i]!.sent.length).toBe(sent)
  })
  test('the limit: neither B\'s directory nor its replica knows of A\'s taking over: the log is found by what B knows, A\'s control key stands beside B\'s, and the step taken again with A\'s entries drops it', () => {
    const p = person('a key per device', [M, A, B], 1)
    recover(p, { device: A, lost: [M] })
    const r = recover(p, { device: B, lost: [M, A], logs: [0] })
    expect(r.found).toEqual([0])
    expect(stand(p, 0)).toHaveLength(2)
    expect(stillWrites(p, A, 0)).toBe(true)
    expect(adopt(p).changed).toEqual([0])
    expect(stand(p, 0)).toEqual([p.logs[0]!.control])
    expect(stillWrites(p, A, 0)).toBe(false)
    expect(adopt(p)).toEqual({ changed: [], written: 0 })
  })
})

describe('the steps of the stream in any order', () => {
  /** a generator of numbers that gives the same for the same seed */
  const dice = (seed: number) => (): number => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
  /** what holds after every step, whatever came before */
  const holds = (h: Handover, c: Carrier, at: string): void => {
    const q = c.waiting[pair(PHONE, LAPTOP)] ?? []
    const ns = q.map((d) => (d.body as { n: number }).n)
    expect([q.length <= WINDOW, c.refused, c.nowhere, new Set(ns).size === ns.length], at).toEqual([true, 0, 0, true])
    expect(Math.max(0, ...q.map((d) => sizeOf(d.body))), at).toBeLessThanOrEqual(DOC)
    expect(counts(h).out, at).toBeLessThanOrEqual(WINDOW)
    // an entry is in the document that is said to have it, and in no other
    const seen = new Map<string, number>()
    h.docs.forEach((d, n) => { for (const it of d.items) { expect(seen.has(it.id), at).toBe(false); seen.set(it.id, n) } })
    expect([...seen].sort(), at).toEqual([...h.where].sort())
    // what waits at the carrier is out or confirmed, never ready (the giver does not hold as gone what is there)
    for (const n of ns) expect((h.docs[n] as { state: string }).state, at).not.toBe('ready')
  }
  const rich: Array<{ docs: number, peak: number, laid: number, withheld: number }> = []
  for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
    test(`seed ${seed}: turns, pauses, notes, a log closed and opened again, in an order drawn by lot`, () => {
      const next = dice(seed)
      const p = withRelations(12, 60_000, 6)
      const c = carrier()
      const h = takeIn(p, LAPTOP, c)
      const closed = new Set<number>()
      for (let step = 0; step < 120; step++) {
        const x = next()
        const i = Math.floor(next() * p.logs.length)
        if (x < 0.30) gives(h)
        else if (x < 0.38) takes(h)
        else if (x < 0.52) pass(c, Math.floor(next() * 6 * DAY))
        else if (x < 0.85) { for (let k = 0; k < 8; k++) note(p, PHONE, (i + k) % p.logs.length, `${step}.${k} ${'y'.repeat(20_000 + Math.floor(next() * 35_000))}`); more(h) }
        else if (x < 0.92 && !closed.has(i)) { const l = p.logs[i] as Log; l.sent.push(put(l.at[PHONE] as Replica, l.control, 'keys', { drop: [`key:${i}:device:${LAPTOP}`], add: [] }, l)); closed.add(i) }
        else { settle(p); closed.clear(); more(h) }
        holds(h, c, `seed ${seed}, step ${step}`)
      }
      // to the end: every log opened again, both on, and as much time as it takes
      settle(p); more(h)
      for (let round = 0; round < 12 && counts(h).confirmed < h.docs.length; round++) { runs(h); holds(h, c, `seed ${seed}, round ${round}`); pass(c, 8 * DAY) }
      expect(counts(h)).toEqual({ ready: 0, out: 0, confirmed: h.docs.length })
      expect(h.stuck).toEqual({})
      p.logs.forEach((l, i) => expect(Object.keys(l.at[LAPTOP]!.accepted).sort(), `log ${i}`).toEqual(Object.keys(l.at[PHONE]!.accepted).sort()))
      expect(Object.keys(p.dir[LAPTOP]!.accepted).sort()).toEqual(Object.keys(p.dir[PHONE]!.accepted).sort())
      expect(stands(h)).toEqual({ listed: 12, usable: 12 })
      // (the run was one that fills the window and lets documents run out: else it would hold for little)
      rich.push({ docs: h.docs.length, peak: c.peak, laid: h.laid, withheld: h.withheld })
    }, 120_000)
  }
  test('the runs were such that the window was full, documents ran out and entries were taken out again, in most of them', () => {
    expect(rich).toHaveLength(8)
    expect(rich.filter((r) => r.peak === WINDOW).length).toBeGreaterThanOrEqual(5)
    expect(rich.filter((r) => r.laid > 0).length).toBeGreaterThanOrEqual(5)
    expect(rich.filter((r) => r.withheld > 0).length).toBeGreaterThanOrEqual(3)
  })
  test('seed 9, with the new device removed on the way: nothing is deposited after the removal, whatever follows', () => {
    const next = dice(9)
    const p = withRelations(12, 60_000, 6)
    const c = carrier()
    const h = takeIn(p, LAPTOP, c)
    let after: number | undefined
    for (let step = 0; step < 120; step++) {
      const x = next()
      if (step === 40) { remove(p, LAPTOP); after = c.seen.filter((s) => s.from === PHONE).length }
      if (x < 0.3) gives(h)
      else if (x < 0.5) takes(h)
      else if (x < 0.65) pass(c, Math.floor(next() * 4 * DAY))
      else { for (let k = 0; k < 8; k++) note(p, PHONE, Math.floor(next() * 12), `${step}.${k} ${'y'.repeat(20_000 + Math.floor(next() * 35_000))}`); more(h) }
      holds(h, c, `step ${step}`)
      if (after !== undefined) expect(c.seen.filter((s) => s.from === PHONE).length, `step ${step}`).toBe(after)
    }
    expect(h.stopped).toBe(true)
  }, 120_000)
})
