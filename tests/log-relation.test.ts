// Receiving on the log of a relation (src/lab/log-many/RELATION.md).
import { describe, expect, it } from 'vitest'
import { lineKey, lineOfTuple, SILENCE, type Via } from '../src/lab/log-foundation/receive'
import { admit, bring, deviceKey, directoryOf, judgedById, note, otherSide, person, put, remove, syncDirectory, tell, type Person } from '../src/lab/log-many/many'
import { recover, stored } from '../src/lab/log-many/recover'
import { open } from '../src/lab/log-many/many'
import { acknowledge, block, friendSends, level, owedAcks, pickUp, relation, release, shows, stands, takeAnew, world, type World } from '../src/lab/log-many/relation'
import { order, type Replica } from '../src/lab/log-foundation/graph'

const VIA: Via = { domain: 'line.example', nonce: 'n-1' }
const TUPLE = 't-1'
const start = (logs = 1): { p: Person, w: World } => { const p = person('a key per device', ['A', 'B', 'C'], logs); return { p, w: world(p, 0) } }
const at = (w: World, d: string): Replica => w.p.logs[w.i]!.at[d] as Replica
const waits = (w: World): number => (w.waiting[lineKey(VIA)] ?? []).length
/** the manager removes C and B hears of it, in the directory and in the log */
const removeC = (w: World): void => { remove(w.p, 'C'); syncDirectory(w.p, 'A', 'B'); level(w, 'A', 'B') }
const entries = (p: Person): number[] => [...p.logs.map((l) => l.sent.length), Object.keys(p.dir.A!.accepted).length]

describe('a device takes a document in on the log of the relation', () => {
  it('holds its decision down with the original, releases, acknowledges on the line; the others take it over', () => {
    const { w } = start()
    const doc = friendSends(w, 'hello', VIA)
    expect(pickUp(w, 'B', VIA, TUPLE)).toBe('held down')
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
    pickUp(w, 'B', VIA, TUPLE); release(w, 'B'); acknowledge(w, 'B')
    expect(entries(p)).toEqual([before[0]! + 2, before[1], before[2]])
  })
  it('a device that goes down before its entry has released nothing; released first, the document is lost', () => {
    const right = start().w
    friendSends(right, 'hello', VIA)
    expect(pickUp(right, 'B', VIA, TUPLE, { stop: 'before the entry' })).toBe('down')
    expect(waits(right)).toBe(1)
    expect(pickUp(right, 'A', VIA, TUPLE)).toBe('held down')
    const wrong = start().w
    friendSends(wrong, 'hello', VIA)
    pickUp(wrong, 'B', VIA, TUPLE, { stop: 'before the entry', wrong: { releaseFirst: true } })
    expect(waits(wrong)).toBe(0)
    expect(pickUp(wrong, 'A', VIA, TUPLE)).toBe('nothing waits')
  })
  it('a device that goes down after its entry picks up again without a second entry and then releases', () => {
    const { w } = start()
    friendSends(w, 'hello', VIA)
    expect(pickUp(w, 'B', VIA, TUPLE, { stop: 'after the entry' })).toBe('down')
    expect(release(w, 'B')).toBe(0)
    expect(pickUp(w, 'B', VIA, TUPLE)).toBe('known')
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
    expect(pickUp(w, 'D', VIA, TUPLE)).toBe('no standing')
    // (asked a second time where it counts: by the directory alone the device would go on, and the entry is not written)
    expect(pickUp(w, 'D', VIA, TUPLE, { wrong: { byTheDirectoryAlone: true } })).toBe('not held: the entry would have no effect')
    expect(relation(at(w, 'D')).received).toEqual([])
    expect(waits(w)).toBe(1)
    syncDirectory(p, 'A', 'B'); bring(p, 'B'); level(w, 'B', 'D')
    expect(pickUp(w, 'D', VIA, TUPLE)).toBe('held down')
    expect(release(w, 'D')).toBe(1)
  })
  it('removed and it has heard, by the log: releases nothing of what it picked up; a device that stands takes the document', () => {
    const { p, w } = start()
    const doc = friendSends(w, 'hello', VIA)
    expect(pickUp(w, 'C', VIA, TUPLE)).toBe('held down')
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
    expect(pickUp(w, 'B', VIA, TUPLE)).toBe('held down')
    expect(release(w, 'B')).toBe(1)
    acknowledge(w, 'B')
    expect(w.friend[doc.id]!.acks).toEqual([{ via: VIA, from: 'B' }])
  })
})

describe('a removed device whose decision stands', () => {
  it('took the document in before its removal and has heard since: it releases nothing; a device that stays releases, without a second decision', () => {
    const { p, w } = start()
    friendSends(w, 'hello', VIA)
    pickUp(w, 'C', VIA, TUPLE)
    level(w, 'C', 'A')
    removeC(w)
    tell(p, 0, 'A', 'C')
    expect(relation(at(w, 'C')).received).toHaveLength(1)
    expect(release(w, 'C')).toBe(0)
    expect(waits(w)).toBe(1)
    expect(pickUp(w, 'B', VIA, TUPLE)).toBe('known')
    expect(relation(at(w, 'B')).received).toHaveLength(1)
    expect(release(w, 'B')).toBe(1)
  })
})

describe('two devices act in the same relation without asking each other', () => {
  it('both pick the same document up before either releases: one document, released once, one device owes the acknowledgement', () => {
    const { w } = start()
    const doc = friendSends(w, 'hello', VIA)
    expect(pickUp(w, 'A', VIA, TUPLE)).toBe('held down')
    expect(pickUp(w, 'B', VIA, TUPLE)).toBe('held down')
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
    pickUp(y, 'A', VIA, TUPLE); level(y, 'A', 'B')
    expect(owedAcks(y, 'B')).toEqual([])
    expect(owedAcks(y, 'B', { anyoneAcks: true })).toHaveLength(1)
  })
  it('each acknowledges before they have heard of each other: the friend gets two acknowledgements (what the friend can tell from that is not shown here)', () => {
    const { w } = start()
    const doc = friendSends(w, 'hello', VIA)
    pickUp(w, 'A', VIA, TUPLE); pickUp(w, 'B', VIA, TUPLE)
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
    pickUp(w, 'A', VIA, TUPLE); pickUp(w, 'B', VIA, TUPLE)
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
    pickUp(w, 'B', VIA, TUPLE); level(w, 'A', 'B')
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
    pickUp(w, 'C', VIA, TUPLE); release(w, 'C')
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
    pickUp(w, 'C', VIA, TUPLE); release(w, 'C')
    removeC(w)
    expect(shows(w, 'B')).toEqual({ docs: [], open: [] })
    expect(takeAnew(w, 'B')).toEqual({})
    expect(waits(w)).toBe(0)
    expect(w.friend[doc.id]!.status).toBe('accepted')
  })
  it('a device had shown the document before it heard of the removal: the decision is withdrawn, and it takes the document in anew', () => {
    const { w } = start()
    const doc = friendSends(w, 'hello', VIA)
    pickUp(w, 'C', VIA, TUPLE); release(w, 'C')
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
    pickUp(w, 'C', VIA, TUPLE); release(w, 'C')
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
    pickUp(w, 'C', VIA, TUPLE); release(w, 'C')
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
    pickUp(w, 'B', VIA, TUPLE); release(w, 'B'); level(w, 'A', 'B')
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
    pickUp(w, 'B', VIA, TUPLE)
    acknowledge(w, 'B', { stop: 'after sending' }); acknowledge(w, 'B')
    expect(w.friend[doc.id]!.acks).toEqual([{ via: VIA, from: 'B' }, { via: VIA, from: 'B' }])
    expect(acknowledge(w, 'B')).toEqual([])
  })
  it('a device with the decision and not the original owes no acknowledgement and shows that something came', () => {
    const { w } = start()
    const doc = friendSends(w, 'hello', VIA)
    pickUp(w, 'B', VIA, TUPLE); release(w, 'B')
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
    expect(order(r).length).toBe(8)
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
      const w = world(p, 0)
      const doc = friendSends(w, 'hello', VIA)
      expect(stands(w, name)).toBe(true)
      expect(pickUp(w, name, VIA, TUPLE, { stop: 'after the entry' })).toBe('down')
      expect(pickUp(w, name, VIA, TUPLE)).toBe('known')
      expect(release(w, name)).toBe(1)
      expect(acknowledge(w, name)).toEqual([{ doc: doc.id, via: VIA }])
      level(w, 'A', name)
      expect(shows(w, 'A').docs).toEqual([{ doc: doc.id, text: 'hello', shown: true, decidedBy: [deviceKey(0, name)] }])
      // and removed beside a second document, a device that stays takes that one in anew
      const two = friendSends(w, 'again', VIA)
      pickUp(w, name, VIA, TUPLE); release(w, name)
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
    expect(pickUp(w, 'D', VIA, TUPLE)).toBe('no standing')
    expect(pickUp(w, 'D', VIA, TUPLE, { wrong: { byTheDirectoryAlone: true } })).toBe('no standing')
    expect(release(w, 'D')).toBe(0)
    expect(takeAnew(w, 'D')).toEqual({})
    expect(owedAcks(w, 'D')).toEqual([])
    expect(waits(w)).toBe(1)
    expect(pickUp(w, 'C', VIA, TUPLE)).toBe('held down')
  })
})

describe('two fallen entries name one document', () => {
  it('two devices took it in and both were removed beside that: the device that stays takes it anew once and says so; asked again, it is decided', () => {
    const { p, w } = start()
    const doc = friendSends(w, 'hello', VIA)
    pickUp(w, 'B', VIA, TUPLE); pickUp(w, 'C', VIA, TUPLE); release(w, 'C')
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
