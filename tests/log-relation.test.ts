// Receiving on the log of a relation (src/lab/log-many/RELATION.md).
import { describe, expect, it } from 'vitest'
import { lineKey, lineOfTuple, SILENCE, type Via } from '../src/lab/log-foundation/receive'
import { admit, bring, deviceKey, directoryOf, judgedById, note, otherSide, person, put, remove, syncDirectory, tell, type Person } from '../src/lab/log-many/many'
import { recover, stored } from '../src/lab/log-many/recover'
import { open } from '../src/lab/log-many/many'
import { acknowledge, block, closes, friendSends, learns, level, linesAnew, linesShown, opens, owedAcks, pickUp, relation, release, resumes, sendsAgain, shows, stands, takeAnew, tupleOf as tuples, world, writes, wrote, type World } from '../src/lab/log-many/relation'
import { order, type Replica } from '../src/lab/log-foundation/graph'

const VIA: Via = { domain: 'line.example', nonce: 'n-1' }
const TUPLE = 't-1'
/** the line the friend sends on is in the log before anything comes: the manager said so, every device has it */
const lined = (w: World, devices: string[]): World => { expect(opens(w, devices[0]!, TUPLE, VIA)).toBe('said'); for (const d of devices.slice(1)) level(w, devices[0]!, d); return w }
const start = (logs = 1): { p: Person, w: World } => { const p = person('a key per device', ['A', 'B', 'C'], logs); return { p, w: lined(world(p, 0), ['A', 'B', 'C']) } }
const at = (w: World, d: string): Replica => w.p.logs[w.i]!.at[d] as Replica
const waits = (w: World): number => (w.waiting[lineKey(VIA)] ?? []).length
/** the manager removes C and B hears of it, in the directory and in the log */
const removeC = (w: World): void => { remove(w.p, 'C'); syncDirectory(w.p, 'A', 'B'); level(w, 'A', 'B') }
const entries = (p: Person): number[] => [...p.logs.map((l) => l.sent.length), Object.keys(p.dir.A!.accepted).length]

describe('a device takes a document in on the log of the relation', () => {
  it('holds its decision down with the original, releases, acknowledges on the line; the others take it over', () => {
    const { w } = start()
    const doc = friendSends(w, 'hello', VIA)
    expect(pickUp(w, 'B', VIA)).toBe('held down')
    expect(waits(w)).toBe(1)
    expect(release(w, 'B')).toBe(1)
    expect(waits(w)).toBe(0)
    expect(acknowledge(w, 'B')).toEqual([{ doc: doc.id, via: VIA }])
    expect(w.friend[doc.id]).toEqual({ via: VIA, status: 'delivered', acks: [{ via: VIA, from: 'B' }] })
    level(w, 'A', 'B')
    expect(shows(w, 'A')).toEqual({ docs: [{ doc: doc.id, text: 'hello', shown: true, decidedBy: [deviceKey(0, 'B')] }], open: [] })
    expect(owedAcks(w, 'A')).toEqual([])
    expect(acknowledge(w, 'B')).toEqual([])
  })
  it('writes in that log alone: no other log and not the directory', () => {
    const { p, w } = start(2)
    const before = entries(p)
    friendSends(w, 'hello', VIA)
    pickUp(w, 'B', VIA); release(w, 'B'); acknowledge(w, 'B')
    expect(entries(p)).toEqual([before[0]! + 2, before[1], before[2]])
  })
  it('a device that goes down before its entry has released nothing; released first, the document is lost', () => {
    const right = start().w
    friendSends(right, 'hello', VIA)
    expect(pickUp(right, 'B', VIA, { stop: 'before the entry' })).toBe('down')
    expect(waits(right)).toBe(1)
    expect(pickUp(right, 'A', VIA)).toBe('held down')
    const wrong = start().w
    friendSends(wrong, 'hello', VIA)
    pickUp(wrong, 'B', VIA, { stop: 'before the entry', wrong: { releaseFirst: true } })
    expect(waits(wrong)).toBe(0)
    expect(pickUp(wrong, 'A', VIA)).toBe('nothing waits')
  })
  it('a device that goes down after its entry picks up again without a second entry and then releases', () => {
    const { w } = start()
    friendSends(w, 'hello', VIA)
    expect(pickUp(w, 'B', VIA, { stop: 'after the entry' })).toBe('down')
    expect(release(w, 'B')).toBe(0)
    expect(pickUp(w, 'B', VIA)).toBe('known')
    expect(relation(at(w, 'B')).received).toHaveLength(1)
    expect(release(w, 'B')).toBe(1)
  })
  it('is run with a key per device only', () => {
    expect(() => world(person('one shared key', ['A', 'B'], 1), 0)).toThrow(/key per device/)
  })
})

describe('a device whose key the log does not have', () => {
  it('admitted and not let in: takes nothing in, the document waits; let in, it takes it', () => {
    const { p, w } = start()
    admit(p, 'D')
    syncDirectory(p, 'A', 'D'); level(w, 'A', 'D')
    friendSends(w, 'hello', VIA)
    expect(stands(w, 'D')).toBe(false)
    expect(pickUp(w, 'D', VIA)).toBe('no standing')
    // (asked a second time where it counts: by the directory alone the device would go on, and the entry is not written)
    expect(pickUp(w, 'D', VIA, { wrong: { byTheDirectoryAlone: true } })).toBe('not held: the entry would have no effect')
    expect(relation(at(w, 'D')).received).toEqual([])
    expect(waits(w)).toBe(1)
    syncDirectory(p, 'A', 'B'); bring(p, 'B'); level(w, 'B', 'D')
    expect(pickUp(w, 'D', VIA)).toBe('held down')
    expect(release(w, 'D')).toBe(1)
  })
  it('removed and it has heard, by the log: releases nothing of what it picked up; a device that stands takes the document', () => {
    const { p, w } = start()
    const doc = friendSends(w, 'hello', VIA)
    expect(pickUp(w, 'C', VIA)).toBe('held down')
    removeC(w)
    tell(p, 0, 'A', 'C')
    expect(stands(w, 'C')).toBe(false)
    // (asked a second time where it counts: by the directory alone the device would go on, but its decision
    // fell, and nothing is released on a decision without effect)
    const owed = [...w.owes.C!]
    expect(release(w, 'C', { byTheDirectoryAlone: true })).toBe(0)
    w.owes.C = owed
    expect(release(w, 'C')).toBe(0)
    expect(acknowledge(w, 'C')).toEqual([])
    expect(waits(w)).toBe(1)
    expect(pickUp(w, 'B', VIA)).toBe('held down')
    expect(release(w, 'B')).toBe(1)
    acknowledge(w, 'B')
    expect(w.friend[doc.id]!.acks).toEqual([{ via: VIA, from: 'B' }])
  })
})

describe('a removed device whose decision stands', () => {
  it('took the document in before its removal and has heard since: it releases nothing; a device that stays releases, without a second decision', () => {
    const { p, w } = start()
    friendSends(w, 'hello', VIA)
    pickUp(w, 'C', VIA)
    level(w, 'C', 'A')
    removeC(w)
    tell(p, 0, 'A', 'C')
    expect(relation(at(w, 'C')).received).toHaveLength(1)
    expect(release(w, 'C')).toBe(0)
    expect(waits(w)).toBe(1)
    expect(pickUp(w, 'B', VIA)).toBe('known')
    expect(relation(at(w, 'B')).received).toHaveLength(1)
    expect(release(w, 'B')).toBe(1)
  })
})

describe('two devices act in the same relation without asking each other', () => {
  it('both pick the same document up before either releases: one document, released once, one device owes the acknowledgement', () => {
    const { w } = start()
    const doc = friendSends(w, 'hello', VIA)
    expect(pickUp(w, 'A', VIA)).toBe('held down')
    expect(pickUp(w, 'B', VIA)).toBe('held down')
    expect(release(w, 'A') + release(w, 'B')).toBe(1)
    level(w, 'A', 'B')
    expect(shows(w, 'A')).toEqual(shows(w, 'B'))
    expect(shows(w, 'A').docs).toHaveLength(1)
    expect(shows(w, 'A').docs[0]!.decidedBy).toHaveLength(2)
    expect(owedAcks(w, 'A').length + owedAcks(w, 'B').length).toBe(1)
    acknowledge(w, 'A'); acknowledge(w, 'B')
    expect(w.friend[doc.id]!.acks).toHaveLength(1)
    // (wrong on purpose: whoever has the decision acknowledges)
    const y = start().w
    friendSends(y, 'hello', VIA)
    pickUp(y, 'A', VIA); level(y, 'A', 'B')
    expect(owedAcks(y, 'B')).toEqual([])
    expect(owedAcks(y, 'B', { anyoneAcks: true })).toHaveLength(1)
  })
  it('each acknowledges before they have heard of each other: the friend gets two acknowledgements (what the friend can tell from that is not shown here)', () => {
    const { w } = start()
    const doc = friendSends(w, 'hello', VIA)
    pickUp(w, 'A', VIA); pickUp(w, 'B', VIA)
    acknowledge(w, 'A'); acknowledge(w, 'B')
    expect(w.friend[doc.id]!.acks).toHaveLength(2)
    level(w, 'A', 'B')
    expect(owedAcks(w, 'A')).toEqual([])
    expect(owedAcks(w, 'B')).toEqual([])
  })
  it('one has blocked the friend, the other not yet heard: the document one of them showed stays shown, on both, whatever the order of arrival', () => {
    const { p, w } = start()
    const doc = friendSends(w, 'hello', VIA)
    block(w, 'A', true)
    pickUp(w, 'A', VIA); pickUp(w, 'B', VIA)
    expect(shows(w, 'A').docs[0]!.shown).toBe(false)
    expect(shows(w, 'B').docs[0]!.shown).toBe(true)
    level(w, 'A', 'B')
    expect(shows(w, 'A')).toEqual(shows(w, 'B'))
    expect(shows(w, 'A').docs).toEqual([expect.objectContaining({ doc: doc.id, shown: true })])
    // (wrong on purpose: decided anew by what the device knows today)
    expect(shows(w, 'A', { redecide: true }).docs[0]!.shown).toBe(false)
    const turned = relation(otherSide(p, 0, (s) => [...s].reverse()))
    expect(turned.received.map((e) => e.id)).toEqual(relation(at(w, 'A')).received.map((e) => e.id))
    expect(turned.blocked).toBe(true)
  })
  it('one blocks while the other lifts a block: every device says the same, whatever the order of arrival', () => {
    const { p, w } = start()
    block(w, 'A', true); level(w, 'A', 'B'); level(w, 'A', 'C')
    block(w, 'B', false); block(w, 'C', true)
    level(w, 'B', 'C'); level(w, 'A', 'B'); level(w, 'A', 'C')
    const said = ['A', 'B', 'C'].map((d) => relation(at(w, d)).blocked)
    expect(new Set(said).size).toBe(1)
    expect(relation(otherSide(p, 0, (s) => [...s].reverse())).blocked).toBe(said[0])
    // what is decided after both, on any device, holds
    block(w, 'A', false); level(w, 'A', 'B')
    expect(relation(at(w, 'B')).blocked).toBe(false)
  })
  it('a document that comes in after a block every device has is hidden on all of them', () => {
    const { w } = start()
    block(w, 'A', true); level(w, 'A', 'B')
    const doc = friendSends(w, 'hello', VIA)
    pickUp(w, 'B', VIA); level(w, 'A', 'B')
    expect(shows(w, 'A').docs).toEqual([expect.objectContaining({ doc: doc.id, shown: false, text: 'hello' })])
    block(w, 'A', false)
    expect(shows(w, 'A').docs[0]!.shown).toBe(false)
  })
})

describe('a device took a document in beside its removal', () => {
  /** C takes in, releases and (if asked) acknowledges; the manager removes C beside that; B gets what C wrote */
  const flow = (acks: boolean, originals: boolean): { w: World, doc: string } => {
    const { w } = start()
    const doc = friendSends(w, 'hello', VIA)
    pickUp(w, 'C', VIA); release(w, 'C')
    if (acks) acknowledge(w, 'C')
    removeC(w)
    level(w, 'C', 'B', { open: true, originals })
    return { w, doc: doc.id }
  }
  it('its decision has no effect; a device that stays and has the original takes the document in anew and acknowledges on the line it came on', () => {
    const { w, doc } = flow(false, true)
    expect(waits(w)).toBe(0)
    expect(relation(at(w, 'B')).received).toEqual([])
    expect(shows(w, 'B')).toEqual({ docs: [], open: [{ doc, state: 'to take anew' }] })
    expect(owedAcks(w, 'B')).toEqual([])
    expect(takeAnew(w, 'B')).toEqual({ [doc]: 'taken anew' })
    expect(shows(w, 'B')).toEqual({ docs: [{ doc, text: 'hello', shown: true, decidedBy: [deviceKey(0, 'B')] }], open: [] })
    expect(acknowledge(w, 'B')).toEqual([{ doc, via: VIA }])
    expect(w.friend[doc]).toEqual({ via: VIA, status: 'delivered', acks: [{ via: VIA, from: 'B' }] })
    // once: neither B nor A takes it a second time
    level(w, 'A', 'B')
    expect(takeAnew(w, 'A')).toEqual({ [doc]: 'decided' })
    expect(takeAnew(w, 'B')).toEqual({ [doc]: 'decided' })
    expect(relation(at(w, 'A')).received).toHaveLength(1)
    expect(owedAcks(w, 'A')).toEqual([])
  })
  it('an acknowledgement on the line of the tuple does not reach the friend', () => {
    expect(lineKey(lineOfTuple(TUPLE))).not.toBe(lineKey(VIA))
    const { w, doc } = flow(false, true)
    takeAnew(w, 'B')
    acknowledge(w, 'B', { wrong: { ackOnTupleLine: true } })
    expect(w.friend[doc]!.status).toBe('accepted')
  })
  it('what the removed device sent stays out: the friend then has two acknowledgements, both on the line', () => {
    const { w, doc } = flow(true, true)
    expect(w.friend[doc]!.status).toBe('delivered')
    takeAnew(w, 'B'); acknowledge(w, 'B')
    expect(w.friend[doc]!.acks).toEqual([{ via: VIA, from: 'C' }, { via: VIA, from: 'B' }])
  })
  it('the device that stays has the entry and not the original: it holds nothing down and tells the friend nothing', () => {
    const { w, doc } = flow(false, false)
    expect(takeAnew(w, 'B')).toEqual({ [doc]: 'no original here' })
    expect(shows(w, 'B')).toEqual({ docs: [], open: [{ doc, state: 'no original here' }] })
    expect(relation(at(w, 'B')).received).toEqual([])
    expect(acknowledge(w, 'B')).toEqual([])
    expect(w.friend[doc]).toEqual({ via: VIA, status: 'accepted', acks: [] })
    expect(waits(w)).toBe(0)
    // the original turns up later (the removed device hands it on): then, and only then, it is taken anew
    level(w, 'C', 'B', { open: true })
    expect(takeAnew(w, 'B')).toEqual({ [doc]: 'taken anew' })
    acknowledge(w, 'B')
    expect(w.friend[doc]!.status).toBe('delivered')
    expect(shows(w, 'B').docs[0]!.text).toBe('hello')
  })
  it('wrong on purpose: taken anew without the original, the friend is told of a delivery nobody can read', () => {
    const { w, doc } = flow(false, false)
    takeAnew(w, 'B', { takesAnewWithoutOriginal: true })
    acknowledge(w, 'B')
    expect(w.friend[doc]!.status).toBe('delivered')
    expect(shows(w, 'B').docs[0]!.text).not.toBe('hello')
  })
  it('no device that stays has anything of it: the log says nothing, the document is gone, the friend is told nothing', () => {
    const { w } = start()
    const doc = friendSends(w, 'hello', VIA)
    pickUp(w, 'C', VIA); release(w, 'C')
    removeC(w)
    expect(shows(w, 'B')).toEqual({ docs: [], open: [] })
    expect(takeAnew(w, 'B')).toEqual({})
    expect(waits(w)).toBe(0)
    expect(w.friend[doc.id]!.status).toBe('accepted')
  })
  it('a device had shown the document before it heard of the removal: the decision is withdrawn, and it takes the document in anew', () => {
    const { w } = start()
    const doc = friendSends(w, 'hello', VIA)
    pickUp(w, 'C', VIA); release(w, 'C')
    level(w, 'C', 'B')
    expect(shows(w, 'B').docs).toEqual([expect.objectContaining({ doc: doc.id, decidedBy: [deviceKey(0, 'C')] })])
    removeC(w)
    expect(shows(w, 'B')).toEqual({ docs: [], open: [{ doc: doc.id, state: 'to take anew' }] })
    // (wrong on purpose: a fallen entry still decides, and nobody owes the friend anything while C is not silent)
    expect(shows(w, 'B', { read: 'a fallen entry decides' }).docs).toHaveLength(1)
    block(w, 'B', true)
    expect(takeAnew(w, 'B')).toEqual({ [doc.id]: 'taken anew' })
    // decided by what the log says now, not by what the removed device decided
    expect(shows(w, 'B').docs).toEqual([{ doc: doc.id, text: 'hello', shown: false, decidedBy: [deviceKey(0, 'B')] }])
    level(w, 'A', 'B')
    expect(shows(w, 'A')).toEqual(shows(w, 'B'))
  })
  it('what the device took in before its removal stands; a device that stays acknowledges in its place', () => {
    const { w } = start()
    const doc = friendSends(w, 'hello', VIA)
    pickUp(w, 'C', VIA); release(w, 'C')
    level(w, 'C', 'A'); level(w, 'A', 'B')
    expect(owedAcks(w, 'B')).toEqual([])
    removeC(w)
    expect(shows(w, 'B')).toEqual({ docs: [{ doc: doc.id, text: 'hello', shown: true, decidedBy: [deviceKey(0, 'C')] }], open: [] })
    expect(takeAnew(w, 'B')).toEqual({})
    expect(owedAcks(w, 'B')).toEqual([{ doc: doc.id, via: VIA, for: deviceKey(0, 'C') }])
    acknowledge(w, 'B'); level(w, 'A', 'B')
    expect(owedAcks(w, 'A')).toEqual([])
    expect(w.friend[doc.id]!.acks).toEqual([{ via: VIA, from: 'B' }])
  })
  it('its "acknowledged" beside the removal has no effect either: the device that stays acknowledges again', () => {
    const { w } = start()
    const doc = friendSends(w, 'hello', VIA)
    pickUp(w, 'C', VIA); release(w, 'C')
    level(w, 'C', 'A'); level(w, 'A', 'B')
    acknowledge(w, 'C')
    removeC(w)
    level(w, 'C', 'B', { open: true })
    expect(relation(at(w, 'B')).acked).toEqual([])
    expect(acknowledge(w, 'B')).toEqual([{ doc: doc.id, via: VIA }])
    expect(w.friend[doc.id]!.acks).toHaveLength(2)
  })
})

describe('who acknowledges, and when another does', () => {
  it('a device that took in and then is silent: another acknowledges in its place after the days of silence, not before', () => {
    const { w } = start()
    const doc = friendSends(w, 'hello', VIA)
    pickUp(w, 'B', VIA); release(w, 'B'); level(w, 'A', 'B')
    w.day += SILENCE
    expect(owedAcks(w, 'A')).toEqual([])
    w.day += 1
    expect(acknowledge(w, 'A')).toEqual([{ doc: doc.id, via: VIA }])
    level(w, 'A', 'B')
    expect(owedAcks(w, 'B')).toEqual([])
  })
  it('a device that goes down between sending and holding down sends again: the friend gets two from one device', () => {
    const { w } = start()
    const doc = friendSends(w, 'hello', VIA)
    pickUp(w, 'B', VIA)
    acknowledge(w, 'B', { stop: 'after sending' }); acknowledge(w, 'B')
    expect(w.friend[doc.id]!.acks).toEqual([{ via: VIA, from: 'B' }, { via: VIA, from: 'B' }])
    expect(acknowledge(w, 'B')).toEqual([])
  })
  it('a device with the decision and not the original owes no acknowledgement and shows that something came', () => {
    const { w } = start()
    const doc = friendSends(w, 'hello', VIA)
    pickUp(w, 'B', VIA); release(w, 'B')
    level(w, 'A', 'B', { originals: false })
    w.day += SILENCE + 1
    expect(owedAcks(w, 'A')).toEqual([])
    expect(shows(w, 'A').docs).toEqual([{ doc: doc.id, text: null, shown: true, decidedBy: [deviceKey(0, 'B')] }])
  })
})

describe('the rule set of the log', () => {
  it('judges the kinds of receiving like a note: form, key in use, and the change has it', () => {
    const { p, w } = start()
    const l = p.logs[0]!
    const r = at(w, 'B')
    const bare = put(r, deviceKey(0, 'B'), 'received', { doc: 'm:9', via: VIA, tuple: TUPLE, outcome: 'taken', day: 0 }, l)
    const half = put(r, deviceKey(0, 'B'), 'received', { doc: 'm:9', via: { domain: 'x' }, tuple: TUPLE, outcome: 'taken', day: 0 }, l, ['t'])
    const day = put(r, deviceKey(0, 'B'), 'received', { doc: 'm:9', via: VIA, tuple: TUPLE, outcome: 'taken', day: 0.5 }, l, ['t'])
    const stranger = put(r, deviceKey(0, 'Z'), 'received', { doc: 'm:9', via: VIA, tuple: TUPLE, outcome: 'taken', day: 0 }, l, ['t'])
    const ack = put(r, deviceKey(0, 'B'), 'acked', { doc: 7 }, l)
    const blk = put(r, deviceKey(0, 'B'), 'block', { on: 'yes' }, l)
    const other = put(r, deviceKey(0, 'B'), 'took', { doc: 'm:9' }, l)
    const j = judgedById(r)
    for (const e of [bare, half, day, ack, blk]) expect(j[e.id]).toBe('no effect: not the form of its kind')
    expect(j[stranger.id]).toBe('no effect: its key was not in use at this place')
    expect(j[other.id]).toBe('no effect: a kind this rule set does not know')
    expect(relation(r)).toMatchObject({ received: [], acked: [], fallen: [], blocked: false })
    expect(order(r).length).toBe(9)
  })
  it('a block written beside the removal of its device has no effect; a note beside it falls as before', () => {
    const { p, w } = start()
    const b = block(w, 'C', true)
    const n = note(p, 'C', 0, 'a note')
    removeC(w)
    level(w, 'C', 'B', { open: true })
    const j = judgedById(at(w, 'B'))
    expect(j[b.id]).toBe('no effect: beside a change that drops its key')
    expect(j[n.id]).toBe('no effect: beside a change that drops its key')
    expect(relation(at(w, 'B')).blocked).toBe(false)
    expect(directoryOf(p.dir.B!).devices.C!.removed).toBe(true)
  })
})

describe('what a device is called decides nothing', () => {
  for (const name of ['B', 'constructor', '__proto__', 'toString', 'hasOwnProperty']) {
    it(`a device called ${name} takes in, goes down, picks up again, releases and acknowledges`, () => {
      const p = person('a key per device', ['A', name, 'C'], 1)
      const w = lined(world(p, 0), ['A', name, 'C'])
      const doc = friendSends(w, 'hello', VIA)
      expect(stands(w, name)).toBe(true)
      expect(pickUp(w, name, VIA, { stop: 'after the entry' })).toBe('down')
      expect(pickUp(w, name, VIA)).toBe('known')
      expect(release(w, name)).toBe(1)
      expect(acknowledge(w, name)).toEqual([{ doc: doc.id, via: VIA }])
      level(w, 'A', name)
      expect(shows(w, 'A').docs).toEqual([{ doc: doc.id, text: 'hello', shown: true, decidedBy: [deviceKey(0, name)] }])
      // and removed beside a second document, a device that stays takes that one in anew
      const two = friendSends(w, 'again', VIA)
      pickUp(w, name, VIA); release(w, name)
      remove(p, name); syncDirectory(p, 'A', 'C'); level(w, 'A', 'C'); level(w, name, 'C', { open: true })
      expect(takeAnew(w, 'C')).toEqual({ [two.id]: 'taken anew' })
      expect(Object.keys(takeAnew(w, 'C'))).toEqual([two.id])
    })
  }
})

describe('a device that has nothing of the log', () => {
  it('recovered from a directory that did not list the log: it does not stand there, takes nothing in, and the document waits', () => {
    const p = person('a key per device', ['A', 'B', 'C'], 1)
    const saved = stored(p, 'B')
    const i = open(p, 'C')
    const r = recover(p, { device: 'D', lost: ['A'], directory: saved })
    expect(r.missing).toEqual([i])
    const w = world(p, i)
    friendSends(w, 'hello', VIA)
    expect(stands(w, 'D')).toBe(false)
    expect(pickUp(w, 'D', VIA)).toBe('no standing')
    expect(pickUp(w, 'D', VIA, { wrong: { byTheDirectoryAlone: true } })).toBe('no standing')
    expect(release(w, 'D')).toBe(0)
    expect(takeAnew(w, 'D')).toEqual({})
    expect(owedAcks(w, 'D')).toEqual([])
    expect(waits(w)).toBe(1)
    expect(opens(w, 'C', TUPLE, VIA)).toBe('said')
    expect(pickUp(w, 'C', VIA)).toBe('held down')
  })
})

describe('two fallen entries name one document', () => {
  it('two devices took it in and both were removed beside that: the device that stays takes it anew once and says so; asked again, it is decided', () => {
    const { p, w } = start()
    const doc = friendSends(w, 'hello', VIA)
    pickUp(w, 'B', VIA); pickUp(w, 'C', VIA); release(w, 'C')
    remove(p, 'B'); remove(p, 'C')
    level(w, 'B', 'A', { open: true }); level(w, 'C', 'A', { open: true })
    expect(relation(at(w, 'A')).fallen).toHaveLength(2)
    expect(takeAnew(w, 'A')).toEqual({ [doc.id]: 'taken anew' })
    expect(relation(at(w, 'A')).received).toHaveLength(1)
    expect(takeAnew(w, 'A')).toEqual({ [doc.id]: 'decided' })
    expect(relation(at(w, 'A')).received).toHaveLength(1)
    expect(acknowledge(w, 'A')).toEqual([{ doc: doc.id, via: VIA }])
  })
})

describe('on which line the other party may send, and for which tuple, is what the log says', () => {
  const VIA2: Via = { domain: 'line.example', nonce: 'n-2' }
  const bare = (): World => world(person('a key per device', ['A', 'B', 'C'], 1), 0)
  const waitsOn = (w: World, via: Via): number => (w.waiting[lineKey(via)] ?? []).length
  const tupleOf = (w: World, d: string, doc: string): string | undefined => (relation(at(w, d)).received.find((e) => (e.body as { doc: string }).doc === doc)?.body as { tuple: string } | undefined)?.tuple

  it('a line the log does not have: nothing is taken in, nothing owed, the friend is told nothing, the document waits; once a device says the line, the document is taken in for the tuple the log names', () => {
    const w = bare()
    const doc = friendSends(w, 'hello', VIA)
    expect(pickUp(w, 'B', VIA)).toBe('no line')
    expect(relation(at(w, 'B')).received).toEqual([])
    expect(release(w, 'B')).toBe(0)
    expect(acknowledge(w, 'B')).toEqual([])
    expect(w.friend[doc.id]!.status).toBe('accepted')
    expect(waits(w)).toBe(1)
    expect(opens(w, 'B', TUPLE, VIA)).toBe('said')
    expect(linesShown(w, 'B')).toEqual([{ via: VIA, tuple: TUPLE, state: 'open' }])
    expect(pickUp(w, 'B', VIA)).toBe('held down')
    expect(tupleOf(w, 'B', doc.id)).toBe(TUPLE)
    expect(release(w, 'B')).toBe(1)
    expect(acknowledge(w, 'B')).toEqual([{ doc: doc.id, via: VIA }])
    expect(w.friend[doc.id]!.status).toBe('delivered')
  })
  it('run wrong on purpose, the tuple comes from the caller: a document on a line the log does not have is taken in', () => {
    const w = bare()
    friendSends(w, 'hello', VIA)
    expect(pickUp(w, 'B', VIA, { wrong: { tupleFromCaller: 't-9' } })).toBe('held down')
  })
  it('a device that has not got the line yet takes nothing in; the document waits and it takes it in once it has the entry', () => {
    const w = bare()
    expect(opens(w, 'A', TUPLE, VIA)).toBe('said')
    const doc = friendSends(w, 'hello', VIA)
    expect(pickUp(w, 'B', VIA)).toBe('no line')
    expect(waits(w)).toBe(1)
    level(w, 'A', 'B')
    expect(pickUp(w, 'B', VIA)).toBe('held down')
    expect(tupleOf(w, 'B', doc.id)).toBe(TUPLE)
  })
  it('a closed line: nothing more is taken in on it, on any device that has heard; what was decided before stays; opened again by another device, the waiting document is taken in', () => {
    const { w } = start()
    const first = friendSends(w, 'one', VIA)
    pickUp(w, 'B', VIA); release(w, 'B')
    expect(closes(w, 'A', VIA)).toBe('said')
    level(w, 'A', 'B')
    friendSends(w, 'two', VIA)
    expect(pickUp(w, 'B', VIA)).toBe('line closed')
    expect(pickUp(w, 'A', VIA)).toBe('line closed')
    expect(waits(w)).toBe(1)
    expect(shows(w, 'B').docs.map((d) => d.doc)).toEqual([first.id])
    expect(linesShown(w, 'B')).toEqual([{ via: VIA, tuple: TUPLE, state: 'closed' }])
    expect(opens(w, 'B', TUPLE, VIA)).toBe('said')
    expect(pickUp(w, 'B', VIA)).toBe('held down')
    expect(closes(w, 'B', VIA2)).toBe('no line')
  })
  it('two devices give one line to two tuples without asking each other: every device then has the line for the same tuple, the other entry says nothing, and a later try to move the line is not written', () => {
    const w = bare()
    expect(opens(w, 'A', 't-1', VIA)).toBe('said')
    expect(opens(w, 'B', 't-2', VIA)).toBe('said')
    level(w, 'A', 'B'); level(w, 'A', 'C'); level(w, 'B', 'C')
    const [a, b, c] = ['A', 'B', 'C'].map((d) => relation(at(w, d)))
    expect(a!.lines).toEqual(b!.lines)
    expect(a!.lines).toEqual(c!.lines)
    expect(a!.contested).toHaveLength(1)
    const tuple = a!.lines[lineKey(VIA)]!.tuple
    const before = order(at(w, 'C')).length
    expect(opens(w, 'C', tuple === 't-1' ? 't-2' : 't-1', VIA)).toBe('not said: the line is for another tuple')
    expect(order(at(w, 'C')).length).toBe(before)
    const doc = friendSends(w, 'hello', VIA)
    expect(pickUp(w, 'C', VIA)).toBe('held down')
    expect(tupleOf(w, 'C', doc.id)).toBe(tuple)
  })
  it('two devices give one line to two tuples and each takes a document in before it hears of the other: both decisions stay, each records what its log said then; read by the line, both documents are for the one tuple, the same on every device', () => {
    const w = bare()
    expect(opens(w, 'A', 't-1', VIA)).toBe('said')
    expect(opens(w, 'B', 't-2', VIA)).toBe('said')
    const one = friendSends(w, 'one', VIA)
    expect(pickUp(w, 'A', VIA)).toBe('held down'); expect(release(w, 'A')).toBe(1)
    const two = friendSends(w, 'two', VIA)
    expect(pickUp(w, 'B', VIA)).toBe('held down'); expect(release(w, 'B')).toBe(1)
    level(w, 'A', 'B'); level(w, 'A', 'C'); level(w, 'B', 'C')
    const line = relation(at(w, 'A')).lines[lineKey(VIA)]!.tuple
    for (const d of ['A', 'B', 'C']) {
      expect(relation(at(w, d)).received).toHaveLength(2)
      expect(tuples(w, d, one.id)).toEqual({ now: line, said: ['t-1'] })
      expect(tuples(w, d, two.id)).toEqual({ now: line, said: ['t-2'] })
    }
    // (both are acknowledged on the line they came on, each by the device that took it in)
    expect([...acknowledge(w, 'A'), ...acknowledge(w, 'B')].map((x) => x.doc).sort()).toEqual([one.id, two.id].sort())
    expect([w.friend[one.id]!.status, w.friend[two.id]!.status]).toEqual(['delivered', 'delivered'])
    expect(tuples(w, 'A', 'm:none')).toBeUndefined()
  })
  it('a device went down after its decision and the line was closed since: it picks up again as known, without a second decision, and releases; a new document on the closed line is still not taken in', () => {
    const run = (closed: boolean, wrong = {}): { picked: string, released: number, left: number, decisions: number, acked: number } => {
      const { w } = start()
      friendSends(w, 'hello', VIA)
      expect(pickUp(w, 'B', VIA, { stop: 'after the entry' })).toBe('down')
      if (closed) { expect(closes(w, 'A', VIA)).toBe('said'); level(w, 'A', 'B') }
      const picked = pickUp(w, 'B', VIA, { wrong })
      const released = release(w, 'B')
      return { picked, released, left: waits(w), decisions: relation(at(w, 'B')).received.length, acked: acknowledge(w, 'B').length }
    }
    const done = { picked: 'known', released: 1, left: 0, decisions: 1, acked: 1 }
    expect(run(false)).toEqual(done)
    expect(run(true)).toEqual(done)
    // (run wrong on purpose: the device finishes only on an open line; the friend is told, and a copy waits on)
    expect(run(true, { finishesOnlyOnAnOpenLine: true })).toEqual({ picked: 'line closed', released: 0, left: 1, decisions: 1, acked: 1 })
    const { w } = start()
    friendSends(w, 'one', VIA); pickUp(w, 'B', VIA, { stop: 'after the entry' })
    closes(w, 'A', VIA); level(w, 'A', 'B')
    pickUp(w, 'B', VIA); release(w, 'B')
    friendSends(w, 'two', VIA)
    expect(pickUp(w, 'B', VIA)).toBe('line closed')
    expect(relation(at(w, 'B')).received).toHaveLength(1)
  })
  it('run wrong on purpose, a later entry moves a line: the tuple a decided document reads as changes under the decision', () => {
    const moved = (read?: 'a later entry moves a line'): Array<string | undefined> => {
      const w = bare()
      opens(w, 'A', 't-1', VIA)
      const one = friendSends(w, 'one', VIA)
      pickUp(w, 'A', VIA, { wrong: { read } }); release(w, 'A', { read })
      // (a second entry for the same line with another tuple, as a device with other code writes it)
      const l = w.p.logs[0]!
      l.sent.push(put(at(w, 'A'), deviceKey(0, 'A'), 'line', { via: VIA, tuple: 't-2', open: true }, l))
      const two = friendSends(w, 'two', VIA)
      pickUp(w, 'A', VIA, { wrong: { read } })
      return [tupleOf(w, 'A', one.id), tupleOf(w, 'A', two.id), relation(at(w, 'A'), read).lines[lineKey(VIA)]!.tuple]
    }
    expect(moved()).toEqual(['t-1', 't-1', 't-1'])
    expect(moved('a later entry moves a line')).toEqual(['t-1', 't-2', 't-2'])
  })
  it('a line a device said before its removal stays', () => {
    const w = bare()
    expect(opens(w, 'C', 't-2', VIA2)).toBe('said')
    level(w, 'C', 'A')
    removeC(w)
    friendSends(w, 'hello', VIA2)
    expect(linesShown(w, 'B')).toEqual([{ via: VIA2, tuple: 't-2', state: 'open' }])
    expect(pickUp(w, 'B', VIA2)).toBe('held down')
  })

  /** C says a line beside its removal; B gets what C wrote */
  const beside = (): World => {
    const w = bare()
    expect(opens(w, 'C', 't-2', VIA2)).toBe('said')
    removeC(w)
    level(w, 'C', 'B', { open: true })
    return w
  }
  it('a line a device said beside its removal has no effect. A device that stays and cannot vouch for it does not take it on: a document on it is not taken in and waits', () => {
    const w = beside()
    expect(relation(at(w, 'B')).lines).toEqual({})
    expect(linesAnew(w, 'B')).toEqual({ [lineKey(VIA2)]: 'not known here' })
    expect(linesShown(w, 'B')).toEqual([{ via: VIA2, tuple: 't-2', state: 'fell: not known here' }])
    const doc = friendSends(w, 'hello', VIA2)
    expect(pickUp(w, 'B', VIA2)).toBe('no line')
    expect(waitsOn(w, VIA2)).toBe(1)
    expect(w.friend[doc.id]!.status).toBe('accepted')
    expect(relation(at(w, 'B')).received).toEqual([])
  })
  it('run wrong on purpose, a fallen line is taken on its word: the device that stays takes in what comes on a line only the removed device named', () => {
    const w = beside()
    friendSends(w, 'hello', VIA2)
    expect(pickUp(w, 'B', VIA2, { wrong: { adoptsFallenLine: true } })).toBe('held down')
  })
  it('a device that stays and can vouch for the line by itself says it anew under its own key, for the tuple it knows and not the one the fallen entry names; the document is taken in and acknowledged', () => {
    const w = beside()
    learns(w, 'B', 't-7', VIA2)
    expect(linesShown(w, 'B')).toEqual([{ via: VIA2, tuple: 't-7', state: 'fell: to say anew' }])
    const doc = friendSends(w, 'hello', VIA2)
    expect(pickUp(w, 'B', VIA2)).toBe('held down')
    expect(relation(at(w, 'B')).lines[lineKey(VIA2)]).toEqual({ via: VIA2, tuple: 't-7', open: true, by: deviceKey(0, 'B') })
    expect(tupleOf(w, 'B', doc.id)).toBe('t-7')
    expect(linesAnew(w, 'B')).toEqual({})
    release(w, 'B')
    expect(acknowledge(w, 'B')).toEqual([{ doc: doc.id, via: VIA2 }])
    expect(w.friend[doc.id]!.status).toBe('delivered')
  })
  it('a device took a document in on a line before it heard that the line fell: its decision stays, it is shown, and it acknowledges on that line; nothing more is taken in there', () => {
    const w = bare()
    expect(opens(w, 'C', 't-2', VIA2)).toBe('said')
    level(w, 'C', 'B')
    const doc = friendSends(w, 'one', VIA2)
    expect(pickUp(w, 'B', VIA2)).toBe('held down')
    // (the manager removes C without having C's line; B hears of it)
    remove(w.p, 'C'); syncDirectory(w.p, 'A', 'B'); level(w, 'A', 'B')
    expect(relation(at(w, 'B')).lines).toEqual({})
    expect(release(w, 'B')).toBe(1)
    expect(shows(w, 'B').docs.map((d) => [d.doc, d.shown])).toEqual([[doc.id, true]])
    expect(acknowledge(w, 'B')).toEqual([{ doc: doc.id, via: VIA2 }])
    expect(w.friend[doc.id]!.status).toBe('delivered')
    friendSends(w, 'two', VIA2)
    expect(pickUp(w, 'B', VIA2)).toBe('no line')
  })
  /** C says a line and takes a document in on it, both beside its removal; B gets what C wrote, with the original */
  const tookBeside = (): { w: World, doc: string } => {
    const w = bare()
    expect(opens(w, 'C', 't-2', VIA2)).toBe('said')
    const doc = friendSends(w, 'hello', VIA2)
    expect(pickUp(w, 'C', VIA2)).toBe('held down')
    removeC(w)
    level(w, 'C', 'B', { open: true })
    return { w, doc: doc.id }
  }
  it('line and decision both fell, and the device that stays cannot vouch for the line: it does not take the document anew, acknowledges nothing, keeps the original and shows it as without a line; the document still waits', () => {
    const { w, doc } = tookBeside()
    expect(linesShown(w, 'B')).toEqual([{ via: VIA2, tuple: 't-2', state: 'fell: not known here' }])
    expect(takeAnew(w, 'B')).toEqual({ [doc]: 'no line here' })
    expect(relation(at(w, 'B')).received).toEqual([])
    expect(owedAcks(w, 'B')).toEqual([])
    expect(acknowledge(w, 'B')).toEqual([])
    expect(w.friend[doc]!.status).toBe('accepted')
    expect(shows(w, 'B')).toEqual({ docs: [], open: [{ doc, state: 'no line here' }] })
    expect(waitsOn(w, VIA2)).toBe(1)
    // (once a device that stands says the line, the same call takes it anew, for the tuple the log now names)
    expect(opens(w, 'A', 't-5', VIA2)).toBe('said')
    level(w, 'A', 'B')
    expect(takeAnew(w, 'B')).toEqual({ [doc]: 'taken anew' })
    expect(tupleOf(w, 'B', doc)).toBe('t-5')
    expect(acknowledge(w, 'B')).toEqual([{ doc, via: VIA2 }])
  })
  it('line and decision both fell, and the device that stays can vouch for the line: it says the line anew and takes the document anew for the tuple it knows, not the one the fallen entries name', () => {
    const { w, doc } = tookBeside()
    learns(w, 'B', 't-7', VIA2)
    expect(shows(w, 'B').open).toEqual([{ doc, state: 'to take anew' }])
    expect(takeAnew(w, 'B')).toEqual({ [doc]: 'taken anew' })
    expect(relation(at(w, 'B')).lines[lineKey(VIA2)]!.tuple).toBe('t-7')
    expect(tupleOf(w, 'B', doc)).toBe('t-7')
    expect(acknowledge(w, 'B')).toEqual([{ doc, via: VIA2 }])
    expect(w.friend[doc]!.status).toBe('delivered')
  })
  it('a decision fell and its line is closed since: the device that stays does not take the document anew', () => {
    const { w } = start()
    const doc = friendSends(w, 'hello', VIA)
    pickUp(w, 'C', VIA); release(w, 'C')
    expect(closes(w, 'A', VIA)).toBe('said')
    removeC(w)
    level(w, 'C', 'B', { open: true })
    expect(takeAnew(w, 'B')).toEqual({ [doc.id]: 'no line here' })
    expect(acknowledge(w, 'B')).toEqual([])
    expect(shows(w, 'B').open).toEqual([{ doc: doc.id, state: 'no line here' }])
  })
  it('a decision in effect is acknowledged on the line it names, also if that line was closed after the decision: the friend sent while it was open and is told so', () => {
    const { w } = start()
    const doc = friendSends(w, 'hello', VIA)
    pickUp(w, 'B', VIA); release(w, 'B')
    expect(closes(w, 'A', VIA)).toBe('said')
    level(w, 'A', 'B')
    expect(owedAcks(w, 'B').map((o) => o.doc)).toEqual([doc.id])
    expect(acknowledge(w, 'B')).toEqual([{ doc: doc.id, via: VIA }])
    expect(w.friend[doc.id]!.status).toBe('delivered')
  })
  it('a device that does not stand says no line; an entry that is not the form of a line has no effect', () => {
    const { p, w } = start()
    removeC(w); tell(p, 0, 'A', 'C')
    expect(opens(w, 'C', 't-2', VIA2)).toBe('no standing')
    expect(closes(w, 'C', VIA)).toBe('no standing')
    const l = p.logs[0]!
    const r = at(w, 'B')
    const bad = [
      put(r, deviceKey(0, 'B'), 'line', { via: VIA2, tuple: '', open: true }, l),
      put(r, deviceKey(0, 'B'), 'line', { via: { domain: 'x' }, tuple: 't-2', open: true }, l),
      put(r, deviceKey(0, 'B'), 'line', { via: VIA2, tuple: 't-2' }, l),
      put(r, deviceKey(0, 'B'), 'line', { via: VIA2, tuple: 't-2', open: true }, l, ['text']),
    ]
    const j = judgedById(r)
    for (const e of bad) expect(j[e.id]).toBe('no effect: not the form of its kind')
    expect(Object.keys(relation(r).lines)).toEqual([lineKey(VIA)])
  })
})

describe('what the person wrote to the other party, and the device that wrote it is removed', () => {
  const B = deviceKey(0, 'B'), C = deviceKey(0, 'C')
  it('a device holds the message down, then it goes out; the other devices show it with its text', () => {
    const { w } = start()
    const m = writes(w, 'B', 'hi', TUPLE)
    expect(m.outcome).toBe('sent')
    expect(w.got[m.msg]).toEqual({ text: 'hi', arrived: 1 })
    level(w, 'A', 'B')
    expect(wrote(w, 'A')).toEqual({ sent: [{ msg: m.msg, text: 'hi', by: [B] }], open: [] })
    expect(resumes(w, 'B')).toEqual([])
  })
  it('a device goes down after its entry and before sending: nothing went out; back up it sends under the same id, once; no other device sends it', () => {
    const { w } = start()
    const m = writes(w, 'B', 'hi', TUPLE, { stop: 'after the entry' })
    expect(m.outcome).toBe('down')
    expect(w.got[m.msg]).toBeUndefined()
    level(w, 'A', 'B')
    expect(resumes(w, 'A')).toEqual([])
    expect(resumes(w, 'B')).toEqual([m.msg])
    expect(resumes(w, 'B')).toEqual([])
    expect(w.got[m.msg]).toEqual({ text: 'hi', arrived: 1 })
  })
  it('a device that no longer knows whether its message went out sends it again under the same id: the other party has it once', () => {
    const { w } = start()
    const m = writes(w, 'B', 'hi', TUPLE)
    w.out.B = []
    expect(resumes(w, 'B')).toEqual([m.msg])
    expect(w.got[m.msg]).toEqual({ text: 'hi', arrived: 2 })
    expect(Object.keys(w.got)).toEqual([m.msg])
  })
  it('run wrong on purpose, sent before it is held down: the device goes down in between and the other party has a message no log knows', () => {
    const { w } = start()
    const m = writes(w, 'B', 'hi', TUPLE, { stop: 'after sending', wrong: { sendsFirst: true } })
    expect(w.got[m.msg]).toEqual({ text: 'hi', arrived: 1 })
    expect(wrote(w, 'B')).toEqual({ sent: [], open: [] })
    expect(resumes(w, 'B')).toEqual([])
  })
  it('what a device wrote before its removal stays. The log does not say whether it went out: a device that stays sends it in place, once, under the same id, and the other party has it once', () => {
    for (const wentOut of [true, false]) {
      const { w } = start()
      const m = writes(w, 'C', 'hi', TUPLE, wentOut ? {} : { stop: 'after the entry' })
      level(w, 'C', 'A')
      removeC(w)
      expect(wrote(w, 'B')).toEqual({ sent: [{ msg: m.msg, text: 'hi', by: [C] }], open: [] })
      expect(resumes(w, 'B')).toEqual([m.msg])
      expect(resumes(w, 'B')).toEqual([])
      expect(w.got[m.msg]).toEqual({ text: 'hi', arrived: wentOut ? 2 : 1 })
      expect(Object.keys(w.got)).toEqual([m.msg])
      // (run wrong on purpose, nobody sends in place: a message the person wrote and the log shows as sent never arrives)
      if (!wentOut) { const x = start().w; const n = writes(x, 'C', 'hi', TUPLE, { stop: 'after the entry' }); level(x, 'C', 'A'); removeC(x); expect(resumes(x, 'B', { nobodySendsInPlace: true })).toEqual([]); expect(x.got[n.msg]).toBeUndefined() }
    }
  })
  it('a world made anew over a log that holds messages gives a new message an id of its own: an open message stays open, and two messages in effect stay two', () => {
    // (an open message, then a new one on a device that stays)
    const first = beside(false)
    const q = world(first.w.p, 0)
    expect(wrote(q, 'B').open.map((x) => x.msg)).toEqual([first.msg])
    const two = writes(q, 'B', 'two', TUPLE)
    expect(two.msg).not.toBe(first.msg)
    expect(wrote(q, 'B')).toEqual({ sent: [{ msg: two.msg, text: 'two', by: [B] }], open: [{ msg: first.msg, text: 'hi', state: 'may have gone out' }] })
    expect(sendsAgain(q, 'B', first.msg)).toBe('sent again')
    expect(Object.keys(q.got).sort()).toEqual([first.msg, two.msg].sort())
    expect(q.got[first.msg]!.text).toBe('hi')
    // (two messages in effect)
    const { p, w } = start()
    const a = writes(w, 'B', 'one', TUPLE)
    const b = writes(world(p, 0), 'B', 'two', TUPLE)
    expect(wrote(w, 'B').sent.map((x) => [x.msg, x.text])).toEqual([[a.msg, 'one'], [b.msg, 'two']])
    // (and what the other party sends)
    const d1 = friendSends(w, 'x', VIA), d2 = friendSends(world(p, 0), 'y', VIA)
    expect(d1.id).not.toBe(d2.id)
  })
  it('two devices each write their first message without asking each other: two messages with two ids, both shown on every device, and the other party has both', () => {
    const { w } = start()
    const a = writes(w, 'A', 'from A', TUPLE), b = writes(w, 'B', 'from B', TUPLE)
    expect(a.msg).not.toBe(b.msg)
    level(w, 'A', 'B'); level(w, 'A', 'C'); level(w, 'B', 'C')
    for (const d of ['A', 'B', 'C']) expect(wrote(w, d).sent.map((x) => [x.msg, x.text]).sort()).toEqual([[a.msg, 'from A'], [b.msg, 'from B']].sort())
    expect(Object.keys(w.got).sort()).toEqual([a.msg, b.msg].sort())
    expect([w.got[a.msg]!.arrived, w.got[b.msg]!.arrived]).toEqual([1, 1])
  })
  it('a message in effect whose text no device that stays has: it is shown as sent without a text, nobody sends it, and the other party has nothing; once a device has the text, it sends in place', () => {
    const { w } = start()
    const m = writes(w, 'C', 'hi', TUPLE, { stop: 'after the entry' })
    level(w, 'C', 'A', { originals: false })
    removeC(w)
    expect(wrote(w, 'B')).toEqual({ sent: [{ msg: m.msg, text: null, by: [C] }], open: [] })
    expect([resumes(w, 'A'), resumes(w, 'B')]).toEqual([[], []])
    expect(w.got).toEqual({})
    level(w, 'C', 'B', { open: true })
    expect(resumes(w, 'B')).toEqual([m.msg])
    expect(w.got[m.msg]).toEqual({ text: 'hi', arrived: 1 })
  })
  it('while the device that wrote a message stands, no other device sends it', () => {
    const { w } = start()
    writes(w, 'C', 'hi', TUPLE, { stop: 'after the entry' })
    level(w, 'C', 'B')
    expect(resumes(w, 'B')).toEqual([])
    expect(w.got).toEqual({})
  })

  /** C writes beside its removal (and the message goes out, or C goes down before); B gets what C wrote */
  const beside = (wentOut: boolean, originals = true): { w: World, msg: string } => {
    const { w } = start()
    const m = writes(w, 'C', 'hi', TUPLE, wentOut ? {} : { stop: 'after the entry' })
    removeC(w)
    level(w, 'C', 'B', { open: true, originals })
    return { w, msg: m.msg }
  }
  it('written beside the removal: the entry has no effect, and the message cannot be called back. The device that stays shows it as open, the same whether it went out or not, and sends nothing by itself', () => {
    const went = beside(true), stayed = beside(false)
    expect(went.w.got[went.msg]).toEqual({ text: 'hi', arrived: 1 })
    expect(stayed.w.got[stayed.msg]).toBeUndefined()
    for (const { w, msg } of [went, stayed]) {
      expect(wrote(w, 'B')).toEqual({ sent: [], open: [{ msg, text: 'hi', state: 'may have gone out' }] })
      expect(resumes(w, 'B')).toEqual([])
      expect(resumes(w, 'A')).toEqual([])
    }
    expect(went.w.got[went.msg]!.arrived).toBe(1)
    expect(stayed.w.got[stayed.msg]).toBeUndefined()
  })
  it('run wrong on purpose, a fallen message is sent on its word: what the removed device wrote and never sent goes out after its removal, without the person', () => {
    const { w, msg } = beside(false)
    expect(resumes(w, 'B', { takesAFallenMessageOnItsWord: true })).toEqual([msg])
    expect(w.got[msg]).toEqual({ text: 'hi', arrived: 1 })
  })
  it('the person sends it again on a device that stays: held down under that device\'s key with the same id; the other party has it once, whether it had it before or not', () => {
    for (const wentOut of [true, false]) {
      const { w, msg } = beside(wentOut)
      expect(sendsAgain(w, 'B', msg)).toBe('sent again')
      expect(w.got[msg]).toEqual({ text: 'hi', arrived: wentOut ? 2 : 1 })
      expect(Object.keys(w.got)).toEqual([msg])
      expect(wrote(w, 'B')).toEqual({ sent: [{ msg, text: 'hi', by: [B] }], open: [] })
      expect(sendsAgain(w, 'B', msg)).toBe('not open')
      level(w, 'A', 'B')
      expect(wrote(w, 'A')).toEqual(wrote(w, 'B'))
      expect(sendsAgain(w, 'A', msg)).toBe('not open')
    }
  })
  it('run wrong on purpose, a new id when sent again: the other party has the message twice', () => {
    const { w, msg } = beside(true)
    expect(sendsAgain(w, 'B', msg, { aNewIdWhenSentAgain: true })).toBe('sent again')
    expect(Object.keys(w.got)).toHaveLength(2)
  })
  it('the device that stays has the entry and not the text: it shows that something was written and cannot say what, and cannot send it again; with the text it can', () => {
    const { w, msg } = beside(true, false)
    expect(wrote(w, 'B')).toEqual({ sent: [], open: [{ msg, text: null, state: 'no text here' }] })
    expect(sendsAgain(w, 'B', msg)).toBe('no text here')
    level(w, 'C', 'B', { open: true })
    expect(sendsAgain(w, 'B', msg)).toBe('sent again')
  })
  it('a device that does not stand writes nothing, sends nothing and sends nothing again; an entry that is not the form of a sent message has no effect', () => {
    const { p, w } = start()
    const m = writes(w, 'C', 'early', TUPLE, { stop: 'after the entry' })
    level(w, 'C', 'A')
    removeC(w); tell(p, 0, 'A', 'C')
    expect(writes(w, 'C', 'hi', TUPLE).outcome).toBe('no standing')
    expect(resumes(w, 'C')).toEqual([])
    expect(sendsAgain(w, 'C', m.msg)).toBe('no standing')
    expect(w.got).toEqual({})
    level(w, 'A', 'B')
    const l = p.logs[0]!
    const r = at(w, 'B')
    const bad = [
      put(r, B, 'sent', { msg: 'o:9', tuple: TUPLE }, l),
      put(r, B, 'sent', { msg: '', tuple: TUPLE }, l, ['t']),
      put(r, B, 'sent', { msg: 'o:9' }, l, ['t']),
      put(r, B, 'sent', { msg: 'o:9', tuple: TUPLE }, l, ['t', 'u']),
    ]
    const j = judgedById(r)
    for (const e of bad) expect(j[e.id]).toBe('no effect: not the form of its kind')
    expect(wrote(w, 'B').sent.map((x) => x.msg)).toEqual([m.msg])
  })
})
