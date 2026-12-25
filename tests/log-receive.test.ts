// Receiving from a friend on several devices of one person (src/lab/log-foundation/RECEIVE.md).
import { describe, expect, test } from 'vitest'
import { contentId, copy, genesis, order, replica, take, whole, write, type Replica } from '../src/lab/log-foundation/graph'
import { catchUp, fetchContents, type Party } from '../src/lab/log-foundation/exchange'
import { devices, judge, mayServe } from '../src/lab/log-foundation/rules'
import { acknowledge, friendSends, lineKey, lineOfTuple, owedAcks, pickUp, release, shows, SILENCE, type Device, type Receipt, type Via, type World, type Wrong, takeFallen } from '../src/lab/log-foundation/receive'

// two tuples of the relationship with the friend, each with its line; a document for t1 can come in on the line of t2
const L1: Via = lineOfTuple('t1')
const L2: Via = lineOfTuple('t2')
const party = (as: string): Party => ({ as, gate: mayServe })

/** three devices of one person; dev-B is the one that manages */
function world (): World {
  const base = replica(genesis('founder', 'person', { founder: 'founder' }))
  for (const [device, caps] of [['dev-A', ['write']], ['dev-B', ['write', 'manage']], ['dev-C', ['write']]] as const) write(base, 'founder', 'admit', { device, caps })
  const dev = (key: string): Device => ({ key, r: copy(base), owes: [] })
  return { waiting: {}, friend: {}, devices: { 'dev-A': dev('dev-A'), 'dev-B': dev('dev-B'), 'dev-C': dev('dev-C') }, day: 0, sent: 0 }
}
const R = (w: World, key: string): Replica => w.devices[key]!.r
/** one device catches up from another: entries, then contents; through the gate */
const sync = (w: World, to: string, from: string, limit = 50): void => {
  catchUp(R(w, to), R(w, from), limit, [], party(to))
  fetchContents(R(w, to), R(w, from), party(to))
}
/** the entries alone: the originals have not come over yet */
const entriesOnly = (w: World, to: string, from: string): void => { catchUp(R(w, to), R(w, from), 50, [], party(to)) }
const lose = (w: World, key: string): void => { delete w.devices[key] }
const view = (w: World, key: string, wrong: Wrong = {}) => shows(w, key, wrong).map((s) => [s.text, s.shown, s.decidedBy])
const receipts = (w: World, key: string): Receipt[] => devices(R(w, key)).received.map((e) => e.body as Receipt)
const block = (w: World, key: string): void => { write(R(w, key), key, 'set', { field: 'blocked:friend', value: true }) }

describe('a device takes a document in', () => {
  test('in this order: decide, hold down the entry with the original, then release; a device that goes down before the entry has written nothing and the document still waits; one that goes down after the entry has it, and the document still waits for a release', () => {
    for (const stop of ['before the entry', 'after the entry'] as const) {
      const w = world()
      w.day = 5
      const doc = friendSends(w, 'hello', L2)
      expect(pickUp(w, 'dev-A', L2, 't1', { stop })).toBe('down')
      expect(w.waiting[lineKey(L2)]).toEqual([doc])
      expect(receipts(w, 'dev-A')).toHaveLength(stop === 'after the entry' ? 1 : 0)
      expect(w.devices['dev-A']!.owes).toEqual([])
      // what a device has when it goes down after the entry is the entry with its original, whole
      if (stop === 'after the entry') expect([R(w, 'dev-A').contents[contentId('hello')], whole(R(w, 'dev-A'))]).toEqual(['hello', true])
      // the device comes up again and picks up again: no second entry
      expect(pickUp(w, 'dev-A', L2, 't1')).toBe(stop === 'after the entry' ? 'known' : 'held down')
      // what the entry says: the document, the line it came in on (not the line of the tuple), the tuple, the decision, the day; and its original is its one content
      expect(receipts(w, 'dev-A')).toEqual([{ doc: doc.id, via: L2, tuple: 't1', outcome: 'taken', day: 5 }])
      expect(devices(R(w, 'dev-A')).received[0]!.content).toEqual([contentId('hello')])
      expect(release(w, 'dev-A')).toBe(1)
      expect(w.waiting[lineKey(L2)]).toEqual([])
      expect(view(w, 'dev-A')).toEqual([['hello', true, ['dev-A']]])
    }
  })
  test('the wrong run: released before anything is held down, and the device goes down: the mediator has nothing, no device has anything, and the friend, who does not send again, never hears', () => {
    const w = world()
    const doc = friendSends(w, 'hello', L2)
    expect(pickUp(w, 'dev-A', L2, 't1', { stop: 'before the entry', wrong: { releaseFirst: true } })).toBe('down')
    expect(w.waiting[lineKey(L2)]).toEqual([])
    for (const k of ['dev-A', 'dev-B', 'dev-C']) expect(pickUp(w, k, L2, 't1')).toBe('nothing waits')
    expect([receipts(w, 'dev-A'), w.friend[doc.id]!.status]).toEqual([[], 'accepted'])
  })
  test('a device that has the decision of another and not yet the original, and picks the document up itself: it makes sure of the original before it releases; released without it, the original is gone from the mediator and no device has it', () => {
    const start = (): World => {
      const w = world()
      friendSends(w, 'hello', L2)
      expect(pickUp(w, 'dev-B', L2, 't1', { stop: 'after the entry' })).toBe('down')
      entriesOnly(w, 'dev-A', 'dev-B')
      lose(w, 'dev-B')
      // A has the decision and shows that something came, and not what
      expect([whole(R(w, 'dev-A')), view(w, 'dev-A')]).toEqual([false, [[null, true, ['dev-B']]]])
      return w
    }
    const w = start()
    expect(pickUp(w, 'dev-A', L2, 't1')).toBe('known')
    expect(receipts(w, 'dev-A')).toHaveLength(1)
    expect([whole(R(w, 'dev-A')), w.devices['dev-A']!.owes.length]).toEqual([true, 1])
    release(w, 'dev-A')
    expect([w.waiting[lineKey(L2)], view(w, 'dev-A')]).toEqual([[], [['hello', true, ['dev-B']]]])
    // wrong on purpose
    const bad = start()
    pickUp(bad, 'dev-A', L2, 't1', { wrong: { releaseWithoutOriginal: true } }); release(bad, 'dev-A')
    expect([bad.waiting[lineKey(L2)], whole(R(bad, 'dev-A')), view(bad, 'dev-A')]).toEqual([[], false, [[null, true, ['dev-B']]]])
  })
  test('an entry the rule set would not count is no decision: it is not written, nothing is released on it, and the document waits until a device holds down one that counts', () => {
    const w = world()
    const doc = friendSends(w, 'hello', L2)
    w.day = 1.5                                                               // (a day is a whole number)
    const before = copy(R(w, 'dev-A'))
    expect(pickUp(w, 'dev-A', L2, 't1')).toBe('not held: the entry would have no effect')
    expect([R(w, 'dev-A'), release(w, 'dev-A'), w.waiting[lineKey(L2)], acknowledge(w, 'dev-A'), w.friend[doc.id]!.status]).toEqual([before, 0, [doc], [], 'accepted'])
    w.day = 1
    expect(pickUp(w, 'dev-A', L2, 't1')).toBe('held down')
    expect([release(w, 'dev-A'), w.waiting[lineKey(L2)], acknowledge(w, 'dev-A').length, w.friend[doc.id]!.status]).toEqual([1, [], 1, 'delivered'])
  })
  test('a device that was removed and has heard of it takes nothing in: no entry, no release, and the document waits for a device that stands', () => {
    const w = world()
    const doc = friendSends(w, 'hello', L2)
    write(R(w, 'dev-B'), 'dev-B', 'remove', { device: 'dev-A' })
    catchUp(R(w, 'dev-A'), R(w, 'dev-B'))                                    // A hears of its removal (handed to it by any way)
    const before = copy(R(w, 'dev-A'))
    expect(pickUp(w, 'dev-A', L2, 't1')).toBe('no standing')
    expect([R(w, 'dev-A'), release(w, 'dev-A'), w.waiting[lineKey(L2)]]).toEqual([before, 0, [doc]])
    expect(pickUp(w, 'dev-B', L2, 't1')).toBe('held down')
    release(w, 'dev-B')
    expect(acknowledge(w, 'dev-B')).toEqual([{ doc: doc.id, via: L2 }])
    expect(w.friend[doc.id]!.status).toBe('delivered')
  })
  test('a device that hears of its removal after it picked up and before it released releases nothing: the document waits, and a device that stands takes it in and acknowledges', () => {
    const w = world()
    const doc = friendSends(w, 'hello', L2)
    expect(pickUp(w, 'dev-A', L2, 't1')).toBe('held down')
    write(R(w, 'dev-B'), 'dev-B', 'remove', { device: 'dev-A' })
    catchUp(R(w, 'dev-A'), R(w, 'dev-B'))                                    // A hears
    expect([release(w, 'dev-A'), w.waiting[lineKey(L2)], w.devices['dev-A']!.owes]).toEqual([0, [doc], []])
    lose(w, 'dev-A')
    expect(pickUp(w, 'dev-B', L2, 't1')).toBe('held down')
    expect([release(w, 'dev-B'), acknowledge(w, 'dev-B').length, w.friend[doc.id]!.status, view(w, 'dev-B')]).toEqual([1, 1, 'delivered', [['hello', true, ['dev-B']]]])
  })
  test('a document picked up twice before it is released is owed one release', () => {
    const w = world()
    friendSends(w, 'hello', L2)
    expect([pickUp(w, 'dev-A', L2, 't1'), pickUp(w, 'dev-A', L2, 't1'), pickUp(w, 'dev-A', L2, 't1')]).toEqual(['held down', 'known', 'known'])
    expect([w.devices['dev-A']!.owes, receipts(w, 'dev-A').length]).toEqual([[{ line: lineKey(L2), doc: 'm:1' }], 1])
    expect([release(w, 'dev-A'), release(w, 'dev-A'), w.waiting[lineKey(L2)]]).toEqual([1, 0, []])
  })
  test('a device that was removed and has not heard takes a document in and releases it: its entry beside the removal has no effect (decided 24 Dec 2026); a device that stands and gets it takes the original from it, holds down its own decision, shows the document and acknowledges', () => {
    const w = world()
    const doc = friendSends(w, 'hello', L2)
    write(R(w, 'dev-B'), 'dev-B', 'remove', { device: 'dev-A' })
    expect(pickUp(w, 'dev-A', L2, 't1')).toBe('held down')
    expect(release(w, 'dev-A')).toBe(1)
    sync(w, 'dev-B', 'dev-A')
    expect(judge(R(w, 'dev-B')).find((j) => j.kind === 'received')).toMatchObject({ effect: 'no effect: written beside the removal of its writer' })
    // nothing is decided, nothing is shown, nothing is owed: the mediator has let go, and the friend does not send again
    expect(view(w, 'dev-B')).toEqual([])
    expect(acknowledge(w, 'dev-B')).toEqual([])
    expect(w.friend[doc.id]!.status).toBe('accepted')
    // the entry carries the friend's original: the device takes that in as its own
    expect(takeFallen(w, 'dev-B')).toBe(1)
    expect(view(w, 'dev-B')).toEqual([['hello', true, ['dev-B']]])
    expect(receipts(w, 'dev-B')).toEqual([{ doc: doc.id, via: L2, tuple: 't1', outcome: 'taken', day: 0 }])
    expect(takeFallen(w, 'dev-B')).toBe(0)
    expect(acknowledge(w, 'dev-B')).toEqual([{ doc: doc.id, via: L2 }])
    expect(w.friend[doc.id]!.status).toBe('delivered')
    // a second device that stands takes over the decision, and nothing twice
    sync(w, 'dev-C', 'dev-B')
    expect(takeFallen(w, 'dev-C')).toBe(0)
    expect(view(w, 'dev-C')).toEqual([['hello', true, ['dev-B']]])
    expect(acknowledge(w, 'dev-C')).toEqual([])
  })
  test('a fallen entry without its original gives nothing to take; the removed device itself takes nothing; a device that blocks the friend hides what it takes from one', () => {
    const w = world()
    friendSends(w, 'hello', L2)
    write(R(w, 'dev-B'), 'dev-B', 'remove', { device: 'dev-A' })
    pickUp(w, 'dev-A', L2, 't1')
    // the entries reach B without the content
    catchUp(R(w, 'dev-B'), R(w, 'dev-A'), 50, [], party('dev-B'))
    expect(takeFallen(w, 'dev-B')).toBe(0)
    expect(takeFallen(w, 'dev-A')).toBe(0)
    sync(w, 'dev-B', 'dev-A')
    // the removed device hears of its removal: its own entry has fallen for it too, and it may not write another
    for (const e of order(R(w, 'dev-B'))) take(R(w, 'dev-A'), e)
    expect(devices(R(w, 'dev-A')).fallen.length).toBe(1)
    expect(takeFallen(w, 'dev-A')).toBe(0)
    expect(receipts(w, 'dev-A')).toEqual([])
    block(w, 'dev-B')
    expect(takeFallen(w, 'dev-B')).toBe(1)
    expect(view(w, 'dev-B')).toEqual([['hello', false, ['dev-B']]])
  })
  test('what a device takes from fallen entries: nothing from a device that might not write, nothing from an entry without the form of its kind, and a good entry after such a one all the same', () => {
    const w = world()
    // dev-A may not write any more (the founder key admitted it anew, without the right)
    write(R(w, 'dev-A'), 'founder', 'admit', { device: 'dev-A', caps: [] })
    sync(w, 'dev-B', 'dev-A'); sync(w, 'dev-C', 'dev-A')
    write(R(w, 'dev-A'), 'dev-A', 'received', { doc: 'm:0', via: L2, tuple: 't1', outcome: 'taken', day: 0 }, ['not its to take'])
    // dev-C writes one without the form, then takes a document in as it should
    write(R(w, 'dev-C'), 'dev-C', 'received', { doc: 'm:x' }, ['no form'])
    const doc = friendSends(w, 'hello', L2)
    expect(pickUp(w, 'dev-C', L2, 't1')).toBe('held down')
    // beside all of it dev-B removes both
    write(R(w, 'dev-B'), 'dev-B', 'remove', { device: 'dev-A' })
    write(R(w, 'dev-B'), 'dev-B', 'remove', { device: 'dev-C' })
    sync(w, 'dev-B', 'dev-A'); sync(w, 'dev-B', 'dev-C')
    expect(devices(R(w, 'dev-B')).fallen.map((e) => [e.writer, (e.body as Receipt).doc])).toEqual([['dev-C', doc.id]])
    expect(takeFallen(w, 'dev-B')).toBe(1)
    expect(receipts(w, 'dev-B').map((x) => x.doc)).toEqual([doc.id])
  })
  test('a device owes a release on another\'s decision, and that decision falls before it releases: it takes the document in as its own first, and releases on that', () => {
    const w = world()
    const doc = friendSends(w, 'hello', L2)
    expect(pickUp(w, 'dev-A', L2, 't1')).toBe('held down')
    sync(w, 'dev-C', 'dev-A')
    expect(pickUp(w, 'dev-C', L2, 't1')).toBe('known')
    write(R(w, 'dev-B'), 'dev-B', 'remove', { device: 'dev-A' })
    sync(w, 'dev-C', 'dev-B')
    expect(receipts(w, 'dev-C')).toEqual([])
    expect(release(w, 'dev-C')).toBe(1)
    expect(devices(R(w, 'dev-C')).received.map((e) => [e.writer, (e.body as Receipt).doc])).toEqual([['dev-C', doc.id]])
    expect(view(w, 'dev-C')).toEqual([['hello', true, ['dev-C']]])
  })
  test('the same, and the device has the fallen entry without its original: nothing is released, and the document waits at the mediator', () => {
    const w = world()
    friendSends(w, 'hello', L2)
    expect(pickUp(w, 'dev-A', L2, 't1')).toBe('held down')
    sync(w, 'dev-C', 'dev-A')
    expect(pickUp(w, 'dev-C', L2, 't1')).toBe('known')
    write(R(w, 'dev-B'), 'dev-B', 'remove', { device: 'dev-A' })
    sync(w, 'dev-C', 'dev-B')
    delete R(w, 'dev-C').contents[contentId('hello')]
    expect(release(w, 'dev-C')).toBe(0)
    expect(w.waiting[lineKey(L2)]!.length).toBe(1)
    // it picks the document up itself then, and releases
    expect(pickUp(w, 'dev-C', L2, 't1')).toBe('held down')
    expect(release(w, 'dev-C')).toBe(1)
  })
  test('a fourth window for more than one acknowledgement: a device acknowledged and held that down beside its removal; the entry falls, and a device that stands acknowledges once more', () => {
    const w = world()
    const doc = friendSends(w, 'hello', L2)
    expect(pickUp(w, 'dev-A', L2, 't1')).toBe('held down')
    release(w, 'dev-A')
    sync(w, 'dev-B', 'dev-A')
    write(R(w, 'dev-B'), 'dev-B', 'remove', { device: 'dev-A' })
    expect(acknowledge(w, 'dev-A')).toEqual([{ doc: doc.id, via: L2 }])
    sync(w, 'dev-B', 'dev-A')
    expect(devices(R(w, 'dev-B')).fallen.map((e) => e.kind)).toEqual(['acked'])
    expect(view(w, 'dev-B')).toEqual([['hello', true, ['dev-A']]])
    expect(acknowledge(w, 'dev-B')).toEqual([{ doc: doc.id, via: L2 }])
    expect([w.friend[doc.id]!.status, w.friend[doc.id]!.acks.map((x) => x.from)]).toEqual(['delivered', ['dev-A', 'dev-B']])
    sync(w, 'dev-C', 'dev-B')
    expect(acknowledge(w, 'dev-C')).toEqual([])
    expect(acknowledge(w, 'dev-B')).toEqual([])
  })
  test('an entry that names another original for a document is no decision about what waits: a device that picks the document up holds down its own, with the original that came', () => {
    const w = world()
    const doc = friendSends(w, 'hello', L2)
    write(R(w, 'dev-A'), 'dev-A', 'received', { doc: doc.id, via: L2, tuple: 't1', outcome: 'taken', day: 0 }, ['something else'])
    expect(pickUp(w, 'dev-A', L2, 't1')).toBe('held down')
    expect(devices(R(w, 'dev-A')).received.map((e) => e.content[0]).sort()).toEqual([contentId('hello'), contentId('something else')].sort())
    expect(release(w, 'dev-A')).toBe(1)
  })
  test('two sendings of the same text on two lines are two documents: each has its entry and is acknowledged on its own line; the text is kept once', () => {
    const w = world()
    const one = friendSends(w, 'hello', L1), two = friendSends(w, 'hello', L2)
    expect([pickUp(w, 'dev-A', L1, 't1'), pickUp(w, 'dev-A', L2, 't1')]).toEqual(['held down', 'held down'])
    release(w, 'dev-A')
    expect(receipts(w, 'dev-A').map((r) => [r.doc, r.via])).toEqual(expect.arrayContaining([[one.id, L1], [two.id, L2]]))
    expect(Object.keys(R(w, 'dev-A').contents)).toEqual([contentId('hello')])
    expect(acknowledge(w, 'dev-A')).toHaveLength(2)
    expect([w.friend[one.id], w.friend[two.id]]).toEqual([{ via: L1, status: 'delivered', acks: [{ via: L1, from: 'dev-A' }] }, { via: L2, status: 'delivered', acks: [{ via: L2, from: 'dev-A' }] }])
    expect(view(w, 'dev-A')).toHaveLength(2)
  })
})

describe('the other devices take the decision over', () => {
  test('A takes a message in; B, which has not seen it, blocks the friend; C gets everything through B alone, in either order and in pages of any size: all three show the message, as A decided, and C does not decide anew by the block it knows', () => {
    for (const limit of [1, 2, 50]) {
      for (const blockFirst of [true, false]) {
        const w = world()
        friendSends(w, 'hello', L2)
        pickUp(w, 'dev-A', L2, 't1'); release(w, 'dev-A')
        if (blockFirst) { block(w, 'dev-B'); sync(w, 'dev-C', 'dev-B', limit); sync(w, 'dev-B', 'dev-A', limit) } else { sync(w, 'dev-B', 'dev-A', limit); block(w, 'dev-B') }
        // (twice: a round during which nothing moved brings all; the second shows that nothing is left)
        sync(w, 'dev-C', 'dev-B', limit); sync(w, 'dev-A', 'dev-B', limit)
        const at = `${limit}/${blockFirst}`
        for (const k of ['dev-A', 'dev-B', 'dev-C']) {
          expect(view(w, k), `${at} ${k}`).toEqual([['hello', true, ['dev-A']]])
          expect(whole(R(w, k)), `${at} ${k}`).toBe(true)
          expect(devices(R(w, k)).settings['blocked:friend']!.value, `${at} ${k}`).toBe(true)
        }
        // wrong on purpose: C decides anew by what it knows today
        expect(view(w, 'dev-C', { redecide: true }), at).toEqual([['hello', false, ['dev-A']]])
      }
    }
  })
  test('the same document taken in by two devices that had not heard of one another, one before the block and one under it, whichever of the two: both decisions stand in the log, every device shows the same, and what one device showed stays shown (an assumption of the bench, not decided)', () => {
    const firstDecisions = new Set<string>()
    // (`later`: the device that is free writes two settings first, so that its entry stands higher and the hidden
    // one comes first in the one order; both ways must occur)
    for (const later of [false, true]) {
      for (const [free, blocker] of [['dev-A', 'dev-B'], ['dev-B', 'dev-A']] as const) {
        const w = world()
        friendSends(w, 'hello', L2)
        if (later) for (const field of ['x', 'y']) write(R(w, free), free, 'set', { field, value: 1 })
        pickUp(w, free, L2, 't1')                                              // not released yet
        block(w, blocker)
        expect(pickUp(w, blocker, L2, 't1')).toBe('held down')
        expect(view(w, blocker)).toEqual([['hello', false, [blocker]]])
        // (both had picked it up; the mediator lets go of it once)
        expect([release(w, free), release(w, blocker), w.waiting[lineKey(L2)]]).toEqual([1, 0, []])
        for (const [to, from] of [['dev-B', 'dev-A'], ['dev-A', 'dev-B'], ['dev-C', 'dev-A']] as const) sync(w, to, from)
        const seen = new Set(['dev-A', 'dev-B', 'dev-C'].map((k) => JSON.stringify(shows(w, k).map((s) => [s.text, s.shown, [...s.decidedBy].sort()]))))
        expect([...seen]).toEqual([JSON.stringify([['hello', true, ['dev-A', 'dev-B']]])])
        firstDecisions.add(receipts(w, 'dev-C')[0]!.outcome)
        // one acknowledgement is owed, by the device whose entry comes first, and by no other
        expect(['dev-A', 'dev-B', 'dev-C'].flatMap((k) => owedAcks(w, k).map(() => k))).toEqual([devices(R(w, 'dev-C')).received[0]!.writer])
      }
    }
    expect([...firstDecisions].sort()).toEqual(['hidden: blocked', 'taken'])
  })
  test('a document taken in under a block is held down as hidden, on every device, and acknowledged like any other (an assumption of the bench: as the library does today)', () => {
    const w = world()
    const doc = friendSends(w, 'hello', L2)
    block(w, 'dev-A')
    pickUp(w, 'dev-A', L2, 't1'); release(w, 'dev-A')
    sync(w, 'dev-B', 'dev-A')
    expect(receipts(w, 'dev-B')[0]!.outcome).toBe('hidden: blocked')
    expect([view(w, 'dev-A'), view(w, 'dev-B')]).toEqual([[['hello', false, ['dev-A']]], [['hello', false, ['dev-A']]]])
    expect(acknowledge(w, 'dev-A')).toEqual([{ doc: doc.id, via: L2 }])
    expect(w.friend[doc.id]!.status).toBe('delivered')
  })
})

describe('the acknowledgement', () => {
  /** the friend sent on L2 a message for t1; A took it in and released it; B has A's entry if `copied` */
  function taken (copied: boolean) {
    const w = world()
    const doc = friendSends(w, 'hello', L2)
    pickUp(w, 'dev-A', L2, 't1')
    if (copied) sync(w, 'dev-B', 'dev-A')
    release(w, 'dev-A')
    return { w, doc }
  }
  test('only the device that took the document in acknowledges, on the line it came in on, and once: it holds the acknowledgement down, and from then on no device owes it', () => {
    const { w, doc } = taken(true)
    sync(w, 'dev-C', 'dev-B')
    expect([owedAcks(w, 'dev-B'), owedAcks(w, 'dev-C')]).toEqual([[], []])
    expect(acknowledge(w, 'dev-A')).toEqual([{ doc: doc.id, via: L2 }])
    expect(w.friend[doc.id]).toEqual({ via: L2, status: 'delivered', acks: [{ via: L2, from: 'dev-A' }] })
    expect(acknowledge(w, 'dev-A')).toEqual([])
    // the others, once they have A's entries, owe nothing either: not after A is removed, not after any time
    sync(w, 'dev-B', 'dev-A'); sync(w, 'dev-C', 'dev-B')
    write(R(w, 'dev-B'), 'dev-B', 'remove', { device: 'dev-A' }); sync(w, 'dev-C', 'dev-B')
    w.day = 10 * SILENCE
    expect([acknowledge(w, 'dev-B'), acknowledge(w, 'dev-C'), w.friend[doc.id]!.acks.length]).toEqual([[], [], 1])
    // wrong on purpose: an acknowledgement that was sent is not counted as done: the same device sends it again
    expect(acknowledge(w, 'dev-C', { wrong: { neverDone: true } })).toHaveLength(1)
    // wrong on purpose: every device acknowledges: the friend gets three and can count
    const again = taken(true)
    sync(again.w, 'dev-C', 'dev-B')
    for (const k of ['dev-A', 'dev-B', 'dev-C']) acknowledge(again.w, k, { wrong: { anyoneAcks: true, neverDone: true } })
    expect(again.w.friend[again.doc.id]!.acks).toHaveLength(3)
  })
  test('a device that goes down after sending the acknowledgement and before holding it down sends it once more when it is back: the friend has two, and the second changes nothing', () => {
    const { w, doc } = taken(true)
    expect(acknowledge(w, 'dev-A', { stop: 'after sending' })).toHaveLength(1)
    expect(devices(R(w, 'dev-A')).acked).toEqual([])
    expect(acknowledge(w, 'dev-A')).toHaveLength(1)
    expect([w.friend[doc.id]!.status, w.friend[doc.id]!.acks.length, devices(R(w, 'dev-A')).acked.length, acknowledge(w, 'dev-A')]).toEqual(['delivered', 2, 1, []])
  })
  test('A is lost after the release and before the acknowledgement, and B had taken the entry over: once A is removed, B acknowledges in its place, on the line the document came in on (not the line of the tuple it was for), and the friend, who never sent again, has it delivered', () => {
    const { w, doc } = taken(true)
    lose(w, 'dev-A')
    expect([w.waiting[lineKey(L2)], w.friend[doc.id]!.status, owedAcks(w, 'dev-B')]).toEqual([[], 'accepted', []])
    write(R(w, 'dev-B'), 'dev-B', 'remove', { device: 'dev-A' })
    expect(owedAcks(w, 'dev-B')).toEqual([{ doc: doc.id, via: L2, for: 'dev-A' }])
    // C hears of the removal before it hears of B's acknowledgement: it owes it too (the one more that is named)
    sync(w, 'dev-C', 'dev-B')
    expect(owedAcks(w, 'dev-C')).toEqual([{ doc: doc.id, via: L2, for: 'dev-A' }])
    expect(acknowledge(w, 'dev-B')).toEqual([{ doc: doc.id, via: L2 }])
    expect(w.friend[doc.id]).toEqual({ via: L2, status: 'delivered', acks: [{ via: L2, from: 'dev-B' }] })
    expect(view(w, 'dev-B')).toEqual([['hello', true, ['dev-A']]])
    // once C has B's entry it owes nothing: the friend has one acknowledgement
    sync(w, 'dev-C', 'dev-B')
    expect([acknowledge(w, 'dev-C'), w.friend[doc.id]!.acks.length]).toEqual([[], 1])
    // wrong on purpose: the acknowledgement goes to the line of the tuple
    const bad = taken(true)
    lose(bad.w, 'dev-A')
    write(R(bad.w, 'dev-B'), 'dev-B', 'remove', { device: 'dev-A' })
    expect(acknowledge(bad.w, 'dev-B', { wrong: { ackOnTupleLine: true } })).toEqual([{ doc: bad.doc.id, via: L1 }])
    expect(bad.w.friend[bad.doc.id]!.status).toBe('accepted')
  })
  test('a line is both of its parts, where a device picks up and where the friend takes an acknowledgement: two lines that share a nonce, or an origin, are two lines', () => {
    // the friend: an acknowledgement on a line that shares one part with the right one is not taken (the tuple's own line is L1)
    for (const mixed of [{ domain: L2.domain, nonce: L1.nonce }, { domain: L1.domain, nonce: L2.nonce }] as Via[]) {
      const w = world()
      const doc = friendSends(w, 'hello', mixed)
      pickUp(w, 'dev-A', mixed, 't1'); release(w, 'dev-A')
      expect(acknowledge(w, 'dev-A', { wrong: { ackOnTupleLine: true, neverDone: true } })).toEqual([{ doc: doc.id, via: L1 }])
      expect(w.friend[doc.id]!.status, lineKey(mixed)).toBe('accepted')
      acknowledge(w, 'dev-A', { wrong: { neverDone: true } })
      expect(w.friend[doc.id]!.status, lineKey(mixed)).toBe('delivered')
    }
    // the mediator and the device: what waits on one line is not picked up on another that shares a part with it
    for (const other of [{ domain: 'another origin', nonce: L2.nonce }, { domain: L2.domain, nonce: 'another nonce' }] as Via[]) {
      const w = world()
      const one = friendSends(w, 'one', L2), two = friendSends(w, 'two', other)
      expect(pickUp(w, 'dev-A', other, 't1')).toBe('held down')
      release(w, 'dev-A')
      expect([receipts(w, 'dev-A').map((r) => [r.doc, r.via]), w.waiting[lineKey(L2)], w.waiting[lineKey(other)]]).toEqual([[[two.id, other]], [one], []])
      acknowledge(w, 'dev-A')
      expect([w.friend[one.id]!.status, w.friend[two.id]!.status]).toEqual(['accepted', 'delivered'])
    }
  })
  test('a device goes down after sending and before holding down, with two acknowledgements owed: none is held down, and both are sent once more', () => {
    const w = world()
    const one = friendSends(w, 'one', L1), two = friendSends(w, 'two', L2)
    pickUp(w, 'dev-A', L1, 't1'); pickUp(w, 'dev-A', L2, 't1'); release(w, 'dev-A')
    expect(acknowledge(w, 'dev-A', { stop: 'after sending' })).toHaveLength(2)
    expect(devices(R(w, 'dev-A')).acked).toEqual([])
    expect(acknowledge(w, 'dev-A')).toHaveLength(2)
    expect([w.friend[one.id]!.acks.length, w.friend[two.id]!.acks.length, devices(R(w, 'dev-A')).acked.length]).toEqual([2, 2, 2])
  })
  test('all three devices pick a document up before any has released it, and each acknowledges before it hears of the others: the friend has three acknowledgements and can count; after an exchange none owes anything (the window that is named)', () => {
    const w = world()
    const doc = friendSends(w, 'hello', L2)
    for (const k of ['dev-A', 'dev-B', 'dev-C']) expect(pickUp(w, k, L2, 't1')).toBe('held down')
    for (const k of ['dev-A', 'dev-B', 'dev-C']) { release(w, k); acknowledge(w, k) }
    expect(w.friend[doc.id]!.acks).toHaveLength(3)
    for (let i = 0; i < 2; i++) for (const [to, from] of [['dev-B', 'dev-A'], ['dev-C', 'dev-B'], ['dev-A', 'dev-C'], ['dev-B', 'dev-A']] as const) sync(w, to, from)
    expect(['dev-A', 'dev-B', 'dev-C'].map((k) => [owedAcks(w, k), view(w, k).length])).toEqual([[[], 1], [[], 1], [[], 1]])
    expect(new Set(['dev-A', 'dev-B', 'dev-C'].map((k) => JSON.stringify([Object.keys(R(w, k).accepted).sort(), Object.keys(R(w, k).contents).sort(), shows(w, k)]))).size).toBe(1)
  })
  test('a device that may not write takes nothing in and acknowledges nothing: one admitted without the right to write, one never admitted, one called by a name every object has', () => {
    const w = world()
    write(R(w, 'dev-A'), 'founder', 'admit', { device: 'dev-D', caps: [] })
    for (const key of ['dev-D', 'dev-X', 'constructor']) w.devices[key] = { key, r: copy(R(w, 'dev-A')), owes: [] }
    const doc = friendSends(w, 'hello', L2)
    for (const key of ['dev-D', 'dev-X', 'constructor']) {
      const before = copy(R(w, key))
      expect(pickUp(w, key, L2, 't1'), key).toBe('no standing')
      expect([R(w, key), release(w, key), w.waiting[lineKey(L2)]], key).toEqual([before, 0, [doc]])
    }
    // A takes it in and is removed: B acknowledges in its place; the three that may not write, with the same log, do not
    pickUp(w, 'dev-A', L2, 't1'); release(w, 'dev-A')
    sync(w, 'dev-B', 'dev-A')
    write(R(w, 'dev-B'), 'dev-B', 'remove', { device: 'dev-A' })
    for (const key of ['dev-D', 'dev-X', 'constructor']) { w.devices[key]!.r = copy(R(w, 'dev-B')); expect([owedAcks(w, key), acknowledge(w, key)], key).toEqual([[], []]) }
    expect(acknowledge(w, 'dev-B')).toHaveLength(1)
    expect(w.friend[doc.id]!.acks.map((a) => a.from)).toEqual(['dev-B'])
  })
  test('an acknowledgement says that the person has the document: a device that has the decision of a lost device and not the original owes none, and the friend is told nothing; acknowledged all the same, the friend has it delivered and no device has the text', () => {
    const start = (): World => {
      const w = world()
      friendSends(w, 'hello', L2)
      pickUp(w, 'dev-A', L2, 't1')
      entriesOnly(w, 'dev-B', 'dev-A')
      release(w, 'dev-A')
      lose(w, 'dev-A')
      write(R(w, 'dev-B'), 'dev-B', 'remove', { device: 'dev-A' })
      return w
    }
    const w = start()
    expect([owedAcks(w, 'dev-B'), acknowledge(w, 'dev-B'), view(w, 'dev-B')]).toEqual([[], [], [[null, true, ['dev-A']]]])
    expect(Object.values(w.friend)[0]!.status).toBe('accepted')
    // wrong on purpose
    const bad = start()
    expect(acknowledge(bad, 'dev-B', { wrong: { ackWithoutOriginal: true } })).toHaveLength(1)
    expect([Object.values(bad.friend)[0]!.status, view(bad, 'dev-B')[0]![0]]).toEqual(['delivered', null])
  })
  test('A is not removed and only silent: another device acknowledges in its place after the time of silence, counted from the last day A wrote, not before; and then everything A left unacknowledged', () => {
    const w = world()
    w.day = 5
    const one = friendSends(w, 'one', L2)
    pickUp(w, 'dev-A', L2, 't1'); release(w, 'dev-A')
    w.day = 9
    const two = friendSends(w, 'two', L1)
    pickUp(w, 'dev-A', L1, 't1'); release(w, 'dev-A')
    expect(receipts(w, 'dev-A').map((r) => r.day).sort()).toEqual([5, 9])
    sync(w, 'dev-B', 'dev-A')
    lose(w, 'dev-A')
    // 14 days after the first, and not yet 14 after the last
    for (const day of [5 + SILENCE + 1, 9 + SILENCE]) { w.day = day; expect(owedAcks(w, 'dev-B'), String(day)).toEqual([]) }
    w.day = 9 + SILENCE + 1
    expect(acknowledge(w, 'dev-B')).toEqual(expect.arrayContaining([{ doc: one.id, via: L2 }, { doc: two.id, via: L1 }]))
    expect([w.friend[one.id]!.status, w.friend[two.id]!.status, acknowledge(w, 'dev-B')]).toEqual(['delivered', 'delivered', []])
  })
  test('A is lost after the release and before any other device had the entry: nothing is rescued, and nothing says it was: the mediator has released it, B and C have no entry, owe no acknowledgement and show nothing, and the friend stays at "accepted"', () => {
    const { w, doc } = taken(false)
    lose(w, 'dev-A')
    write(R(w, 'dev-B'), 'dev-B', 'remove', { device: 'dev-A' })
    sync(w, 'dev-C', 'dev-B')
    for (const k of ['dev-B', 'dev-C']) {
      expect(pickUp(w, k, L2, 't1'), k).toBe('nothing waits')
      expect([receipts(w, k), owedAcks(w, k), view(w, k), acknowledge(w, k)], k).toEqual([[], [], [], []])
    }
    expect(w.friend[doc.id]).toEqual({ via: L2, status: 'accepted', acks: [] })
  })
  test('an entry of kind "received" or "acked" that has not its form has no effect: no line, nothing owed, nothing done, and the rest stays readable; an entry without its original is none', () => {
    const { w, doc } = taken(true)
    const r = R(w, 'dev-A')
    const good = { doc: 'd', via: L2, tuple: 't1', outcome: 'taken', day: 0 }
    for (const body of [null, { doc: 'd' }, { ...good, via: { domain: 'x' } }, { ...good, outcome: 'shown to everyone' }, { ...good, day: 'today' }]) write(r, 'dev-A', 'received', body, ['a text'])
    write(r, 'dev-A', 'received', good)                                         // no original
    write(r, 'dev-A', 'received', good, ['one text', 'another'])                // two
    for (const body of [null, {}, { doc: 5 }]) write(r, 'dev-A', 'acked', body)
    write(r, 'founder', 'acked', { doc: doc.id })                               // the founder key is no device
    write(r, 'dev-X', 'acked', { doc: doc.id })                                 // nor is a key that was never admitted
    expect(devices(r).received).toHaveLength(1)
    expect(devices(r).acked).toHaveLength(0)
    expect(devices(r).judged.filter((j) => j.effect === 'no effect: not the form of its kind')).toHaveLength(10)
    expect(owedAcks(w, 'dev-A')).toEqual([{ doc: doc.id, via: L2, for: 'dev-A' }])
    expect(view(w, 'dev-A')).toEqual([['hello', true, ['dev-A']]])
  })
  test('a removed device that has heard owes and sends nothing, whatever it took in; a stranger gets neither the entry nor the original', () => {
    const { w, doc } = taken(true)
    write(R(w, 'dev-B'), 'dev-B', 'remove', { device: 'dev-A' })
    sync(w, 'dev-A', 'dev-B')                                                    // A is refused by B, which has the removal
    expect(devices(R(w, 'dev-A')).devices['dev-A']!.removed).toBe(false)         // A has not heard
    expect(owedAcks(w, 'dev-A')).toHaveLength(1)
    // once A has the removal (handed to it by any way), it owes nothing more
    catchUp(R(w, 'dev-A'), R(w, 'dev-B'))
    expect([owedAcks(w, 'dev-A'), acknowledge(w, 'dev-A'), w.friend[doc.id]!.status]).toEqual([[], [], 'accepted'])
    // B does, in its place
    expect(acknowledge(w, 'dev-B')).toHaveLength(1)
    expect(w.friend[doc.id]!.acks.map((a) => a.from)).toEqual(['dev-B'])
    const stranger = replica(R(w, 'dev-B').accepted[R(w, 'dev-B').log]!)
    expect(catchUp(stranger, R(w, 'dev-B'), 50, [], party('dev-X')).refused).toBe(1)
    expect(fetchContents(stranger, R(w, 'dev-B'), party('dev-X'))).toBe(0)
  })
})
