// The history of a tuple as entries in the log of its relation (src/lab/log-many/TUPLES.md).
import { describe, expect, test } from 'vitest'
import { closure, copy, genesis, heads, order, PREV_MAX, replica, take, write, type Replica } from '../src/lab/log-foundation/graph'
import { side } from '../src/lab/log-many/side'
import { close, held, ofOne, owed, relationship, relationships, tuples } from '../src/lab/log-many/tuples'

/** the log of a relation: two devices, a key each */
const log = (name: string): Replica => replica(genesis('c', 'side', { control: 'c', root: `r-${name}`, keys: ['d1', 'd2'], enter: true }))
const hand = (to: Replica, from: Replica): void => { for (const e of order(from)) take(to, e) }
const meet = (x: Replica, y: Replica): void => { hand(x, y); hand(y, x) }
const formed = (r: Replica, device: string, tuple: string, other = `their-${tuple}`): string => write(r, device, 'formed', { tuple, own: `my-${tuple}`, other }).id
const says = (r: Replica, device: string, tuple: string, to: 'in use' | 'set aside'): string => write(r, device, 'state', { tuple, to }).id
const state = (r: Replica, o = {}): Record<string, string> => Object.fromEntries(tuples(r, o).map((t) => [t.label, t.state]))
/** a log as far as some heads reach */
const within = (r: Replica, hs: string[]): Replica => { const ids = closure(r, hs); return { ...r, accepted: Object.fromEntries(Object.entries(r.accepted).filter(([id]) => ids.has(id))), held: {} } }
/** a tuple as a removal names it: with the `formed` entries of it that this replica has */
const name = (r: Replica, label: string): { log: string, label: string, formed: string[] } => ({ log: r.log, label, formed: order(r).filter((e) => e.kind === 'formed' && (e.body as { tuple: string }).tuple === label).map((e) => e.id) })
const effect = (r: Replica, id: string): string | undefined => side(r).judged.find((j) => j.id === id)?.effect

describe('the history of a tuple in one log', () => {
  test('a tuple is formed and later set aside: the log has the entry it was formed at, both anchors as formed and every statement of its state with its entry. Read by what stood before an entry it is what it was then; read against now it is what it is now, at every entry', () => {
    const r = log('a')
    const f = formed(r, 'd1', 't1')
    const note = write(r, 'd1', 'note', { text: 'while in use' }).id
    const aside = says(r, 'd2', 't1', 'set aside')
    const later = write(r, 'd1', 'note', { text: 'afterwards' }).id
    expect(tuples(r)).toEqual([{ log: r.log, label: 't1', formed: [f], anchors: { own: 'my-t1', other: 'their-t1' }, said: [{ entry: f, to: 'in use' }, { entry: aside, to: 'set aside' }], removedBy: [], state: 'set aside' }])
    expect([f, note, aside, later].map((at) => state(r, { at }))).toEqual([{}, { t1: 'in use' }, { t1: 'in use' }, { t1: 'set aside' }])
    expect([note, later].map((at) => state(r, { at, wrong: 'read against now' }))).toEqual([{ t1: 'set aside' }, { t1: 'set aside' }])
  })

  test('two devices come to the same tuple apart and each writes that it was formed: one tuple, two entries, the anchors as both say. Where the two do not say the same anchors, the anchors are contested and no entry is taken for the other', () => {
    const one = log('a'); const two = copy(one)
    const f1 = formed(one, 'd1', 't1'), f2 = formed(two, 'd2', 't1')
    meet(one, two)
    for (const r of [one, two]) expect(tuples(r).map((t) => [t.label, [...t.formed].sort(), t.anchors, t.state])).toEqual([['t1', [f1, f2].sort(), { own: 'my-t1', other: 'their-t1' }, 'in use']])
    const x = log('b'); const y = copy(x)
    formed(x, 'd1', 't1'); formed(y, 'd2', 't1', 'another')
    meet(x, y)
    for (const r of [x, y]) expect(tuples(r).map((t) => [t.label, t.formed.length, t.anchors])).toEqual([['t1', 2, 'contested']])
  })

  test('two devices each meet the contact again, apart: two more tuples, both kept, each with its own history. Where the devices\' holders held the first tuple differently, its state is undetermined on every device, and stays so until a device that has both statements says it; the last statement in the order of the log would name one of the two, and no device said that knowing the other', () => {
    const one = log('a'); formed(one, 'd1', 't1')
    const two = copy(one)
    formed(one, 'd1', 't2'); says(one, 'd1', 't1', 'set aside')
    formed(two, 'd2', 't3'); says(two, 'd2', 't3', 'set aside'); says(two, 'd2', 't1', 'in use')
    meet(one, two)
    for (const r of [one, two]) {
      expect(state(r)).toEqual({ t1: 'undetermined', t2: 'in use', t3: 'set aside' })
      expect(['in use', 'set aside']).toContain(state(r, { wrong: 'the last statement in the order has it' }).t1)
    }
    says(one, 'd1', 't1', 'set aside'); hand(two, one)
    for (const r of [one, two]) expect(state(r)).toEqual({ t1: 'set aside', t2: 'in use', t3: 'set aside' })
  })

  test('a state for a tuple that nobody formed before it says nothing: the entry is kept and the tuple is read without it', () => {
    const one = log('a'); const two = copy(one)
    formed(one, 'd1', 't9')
    const early = says(two, 'd2', 't9', 'set aside')
    meet(one, two)
    expect(effect(one, early)).toBe('in effect')
    expect(state(one)).toEqual({ t9: 'in use' })
    expect(tuples(one)[0]!.said.length).toBe(1)
    expect(state(one, { wrong: 'a state for a tuple nobody formed counts' })).toEqual({ t9: 'undetermined' })
  })

  test('the person removes the contact: every tuple formed before the removal is removed, and its label, its anchors and its history stay in the log. Before the removal it reads as it was. A tuple formed after the removal is in use', () => {
    const r = log('a')
    const f1 = formed(r, 'd1', 't1'); formed(r, 'd1', 't2'); says(r, 'd1', 't1', 'set aside')
    const then = write(r, 'd2', 'note', { text: 'before' }).id
    const gone = write(r, 'd2', 'removed', {}).id
    expect(state(r)).toEqual({ t1: 'removed', t2: 'removed' })
    expect(tuples(r).map((t) => [t.label, t.anchors, t.said.length, t.removedBy])).toEqual([['t1', { own: 'my-t1', other: 'their-t1' }, 2, [gone]], ['t2', { own: 'my-t2', other: 'their-t2' }, 1, [gone]]])
    expect(tuples(r)[0]!.formed).toEqual([f1])
    expect(state(r, { at: then })).toEqual({ t1: 'set aside', t2: 'in use' })
    formed(r, 'd1', 't4')
    expect(state(r)).toEqual({ t1: 'removed', t2: 'removed', t4: 'in use' })
  })

  test('one device removes the contact and another meets the contact again, neither knowing of the other: the tuple stands (decided, rltp#25: the removal reaches what its device had before it). So does a tuple that one device formed before the removal and another beside it. Read the other way (wrong on purpose) the removal has both', () => {
    const one = log('a'); formed(one, 'd1', 't1')
    const two = copy(one)
    write(one, 'd1', 'removed', {})
    formed(two, 'd2', 't2'); formed(two, 'd2', 't1')
    meet(one, two)
    for (const r of [one, two]) {
      expect(state(r)).toEqual({ t1: 'in use', t2: 'in use' })
      expect(state(r, { wrong: 'a removal has what is formed beside it' })).toEqual({ t1: 'removed', t2: 'removed' })
    }
  })
})

describe('entries that have not the form of their kind', () => {
  test('a tuple without both anchors, a state that is neither in use nor set aside, a joining of a log to itself or without heads: each is kept and says nothing', () => {
    const r = log('a'); const other = log('b')
    const f1 = formed(r, 'd1', 't1')
    const bad = [
      write(r, 'd1', 'formed', { tuple: 't2', own: 'my-t2' }).id,
      write(r, 'd1', 'formed', { tuple: 't3', own: '', other: 'x' }).id,
      write(r, 'd1', 'state', { tuple: 't1', to: 'removed' }).id,
      write(r, 'd1', 'removed', { tuple: 't1' }).id,
      write(r, 'd1', 'removed', { tuples: [] }).id,
      write(r, 'd1', 'removed', { tuples: [{ log: r.log, formed: [f1] }] }).id,
      write(r, 'd1', 'removed', { tuples: [{ log: r.log, label: 7, formed: [f1] }] }).id,
      write(r, 'd1', 'removed', { tuples: [{ log: '', label: 't1', formed: [f1] }] }).id,
      write(r, 'd1', 'removed', { tuples: [{ log: r.log, label: 't1' }] }).id,
      write(r, 'd1', 'removed', { tuples: [{ log: r.log, label: 't1', formed: [] }] }).id,
      write(r, 'd1', 'removed', { tuples: [{ log: r.log, label: 't1', formed: [f1], also: true }] }).id,
      write(r, 'd1', 'removed', { tuples: [{ log: r.log, label: 't1', formed: [f1, f1] }] }).id,
      write(r, 'd1', 'removed', { tuples: [{ log: r.log, label: 't1', formed: [f1] }, { log: r.log, label: 't1', formed: [f1] }] }).id,
      write(r, 'd1', 'joined', { log: r.log, heads: [r.log] }).id,
      write(r, 'd1', 'joined', { log: other.log, heads: [] }).id,
    ]
    expect(bad.map((id) => effect(r, id))).toEqual(bad.map(() => 'no effect: not the form of its kind'))
    expect(state(r)).toEqual({ t1: 'in use' })
    expect(relationship({ [r.log]: r }, r.log)).toMatchObject({ logs: [r.log], whole: true })
  })
})

/** two logs with a tuple each, as two devices hold them */
function two (): { a: Replica, b: Replica, a2: Replica, b2: Replica } {
  const a = log('a'), b = log('b')
  formed(a, 'd1', 'ta'); formed(b, 'd1', 'tb')
  return { a, b, a2: copy(a), b2: copy(b) }
}
const labels = (logs: Record<string, Replica>, home: string, o = {}): string[] => relationship(logs, home, o).tuples.map((t) => `${t.label} ${t.state}`).sort()

describe('two contacts are one person: the tuples of two logs', () => {

  test('a device writes in one log that the tuples of the other belong to this relationship, up to the heads it names: from that entry on both tuples are tuples of one relationship, before it they were not. Whether an identifier may go from one to the other is read at the entry that would carry it; read against now, a carrying written too early turns good', () => {
    const { a, b } = two()
    const early = write(a, 'd1', 'note', { text: 'too early' }).id
    const join = write(a, 'd1', 'joined', { log: b.log, heads: heads(b) }).id
    const late = write(a, 'd1', 'note', { text: 'in time' }).id
    const logs = { [a.log]: a, [b.log]: b }
    expect(effect(a, join)).toBe('in effect')
    expect(labels(logs, a.log)).toEqual(['ta in use', 'tb in use'])
    expect(relationship(logs, a.log)).toMatchObject({ logs: [a.log, b.log], whole: true, missing: [] })
    expect(labels(logs, a.log, { at: early })).toEqual(['ta in use'])
    const ta = { log: a.log, label: 'ta' }, tb = { log: b.log, label: 'tb' }
    expect([early, join, late].map((at) => ofOne(logs, a.log, at, ta, tb))).toEqual(['no', 'no', 'yes'])
    expect(ofOne(logs, a.log, early, ta, tb, { wrong: 'read against now' })).toBe('yes')
    // (the other log, read alone, knows nothing of it)
    expect(labels(logs, b.log)).toEqual(['tb in use'])
  })

  test('a device that has not the other log, or has it not up to the heads named, says so: the relationship is not whole, and whether the two tuples are of one relationship is undetermined, not no', () => {
    const { a, b, b2 } = two()
    formed(b, 'd1', 'tb2')
    write(a, 'd1', 'joined', { log: b.log, heads: heads(b) })
    const late = write(a, 'd1', 'note', { text: 'later' }).id
    const ta = { log: a.log, label: 'ta' }, tb = { log: b.log, label: 'tb' }
    for (const logs of [{ [a.log]: a }, { [a.log]: a, [b.log]: b2 }]) {
      expect(relationship(logs, a.log)).toMatchObject({ whole: false, missing: [b.log] })
      expect(ofOne(logs, a.log, late, ta, tb)).toBe('undetermined')
      expect(relationships(logs).find((x) => x.logs.includes(a.log))?.whole).toBe(false)
    }
    hand(b2, b)
    expect(ofOne({ [a.log]: a, [b.log]: b2 }, a.log, late, ta, tb)).toBe('yes')
  })

  test('what is written in the other log beyond the heads named is not brought in: a tuple another device formed there, not knowing, is no tuple of the relationship until an entry names heads that have it. The step is taken again whenever more has arrived', () => {
    const { a, b, b2 } = two()
    write(a, 'd1', 'joined', { log: b.log, heads: heads(b) })
    formed(b2, 'd2', 'tb2'); hand(b, b2)
    const logs = { [a.log]: a, [b.log]: b }
    expect(labels(logs, a.log)).toEqual(['ta in use', 'tb in use'])
    expect(labels(logs, a.log, { wrong: 'what is beyond the heads is carried' })).toEqual(['ta in use', 'tb in use', 'tb2 in use'])
    write(a, 'd1', 'joined', { log: b.log, heads: heads(b) })
    expect(labels(logs, a.log)).toEqual(['ta in use', 'tb in use', 'tb2 in use'])
  })

  test('two devices join the two logs apart, each the other way: one relationship on both devices once they have met, with both tuples from either log, and the same log to go on in. A third log joined to one of them by another device is of the same relationship', () => {
    const { a, b, a2, b2 } = two()
    write(a, 'd1', 'joined', { log: b.log, heads: heads(b) })
    write(b2, 'd2', 'joined', { log: a2.log, heads: heads(a2) })
    expect(relationships({ [a.log]: a, [b.log]: b })).toEqual([{ home: a.log, logs: [a.log, b.log].sort(), whole: true }])
    expect(relationships({ [a.log]: a2, [b.log]: b2 })).toEqual([{ home: b.log, logs: [a.log, b.log].sort(), whole: true }])
    meet(a, a2); meet(b, b2)
    const first = [a.log, b.log].sort()[0]!
    for (const logs of [{ [a.log]: a, [b.log]: b }, { [a.log]: a2, [b.log]: b2 }]) {
      expect(relationships(logs)).toEqual([{ home: first, logs: [a.log, b.log].sort(), whole: true }])
      for (const home of [a.log, b.log]) expect(labels(logs, home)).toEqual(['ta in use', 'tb in use'])
    }
    const c = log('c'); formed(c, 'd2', 'tc')
    write(c, 'd2', 'joined', { log: b.log, heads: heads(b) })
    const all = { [a.log]: a, [b.log]: b, [c.log]: c }
    // (it goes on in the log no other names)
    expect(relationships(all)).toEqual([{ home: c.log, logs: [a.log, b.log, c.log].sort(), whole: true }])
    expect(labels(all, c.log)).toEqual(['ta in use', 'tb in use', 'tc in use'])
    // (and a log nobody joined is a relationship of its own)
    const d = log('d'); formed(d, 'd1', 'td')
    expect(relationships({ ...all, [d.log]: d }).map((x) => x.logs.length).sort()).toEqual([1, 3])
  })

  test('removing after joining: a removal in the log that brought the other in reaches the tuples of both. A removal written in the other log before the heads named reaches that log\'s tuples only', () => {
    const { a, b } = two()
    write(a, 'd1', 'joined', { log: b.log, heads: heads(b) })
    const between = write(a, 'd1', 'note', { text: 'joined, not removed' }).id
    write(a, 'd1', 'removed', {})
    const after = write(a, 'd1', 'note', { text: 'removed' }).id
    const logs = { [a.log]: a, [b.log]: b }
    expect(labels(logs, a.log)).toEqual(['ta removed', 'tb removed'])
    // (no identifier goes to a tuple of a contact that was removed, or from one)
    expect([between, after].map((at) => ofOne(logs, a.log, at, { log: a.log, label: 'ta' }, { log: b.log, label: 'tb' }))).toEqual(['yes', 'no'])
    expect(labels(logs, a.log, { wrong: 'a removal reaches only its own log' })).toEqual(['ta removed', 'tb in use'])
    const y = two()
    write(y.b, 'd1', 'removed', {})
    write(y.a, 'd1', 'joined', { log: y.b.log, heads: heads(y.b) })
    expect(labels({ [y.a.log]: y.a, [y.b.log]: y.b }, y.a.log)).toEqual(['ta in use', 'tb removed'])
  })

  test('a log that is named and not here can change the answer either way, so no answer is given without it: a third log had brought the second in and then the contact was removed there. With both tuples in sight but the third log missing, whether an identifier may go is undetermined; with it, no', () => {
    const { a, b } = two()
    const c = log('c'); formed(c, 'd2', 'tc')
    write(c, 'd2', 'joined', { log: b.log, heads: heads(b) }); write(c, 'd2', 'removed', {})
    write(a, 'd1', 'joined', { log: b.log, heads: heads(b) })
    write(a, 'd1', 'joined', { log: c.log, heads: heads(c) })
    const late = write(a, 'd1', 'note', { text: 'later' }).id
    const ta = { log: a.log, label: 'ta' }, tb = { log: b.log, label: 'tb' }
    const without = { [a.log]: a, [b.log]: b }
    expect(labels(without, a.log, { at: late })).toEqual(['ta in use', 'tb in use'])
    expect(relationship(without, a.log, { at: late })).toMatchObject({ whole: false, missing: [c.log] })
    expect(ofOne(without, a.log, late, ta, tb)).toBe('undetermined')
    const all = { ...without, [c.log]: c }
    expect(labels(all, a.log, { at: late })).toEqual(['ta in use', 'tb removed', 'tc removed'])
    expect(ofOne(all, a.log, late, ta, tb)).toBe('no')
  })

  test('a joining that lost its effect brings nothing in, in whichever order the logs are joined: on one branch of a third log a device brings the second log in, on another branch the device\'s key is dropped; a fourth log names the other branch. Read with both branches the joining has no effect, and the second log is no part of the relationship', () => {
    for (const swap of [false, true]) {
      const { a, b } = two()
      const c = log('c'); formed(c, 'd2', 'tc')
      const c2 = copy(c)
      const j = write(c, 'd1', 'joined', { log: b.log, heads: heads(b) }).id
      const first = heads(c)
      write(c2, 'c', 'keys', { drop: ['d1'], add: [] })
      const second = heads(c2)
      meet(c, c2)
      expect(effect(c, j)).toBe('no effect: beside a change that drops its key')
      const d = log('d'); formed(d, 'd2', 'td')
      write(d, 'd2', 'joined', { log: c.log, heads: second })
      const joins = [() => write(a, 'd1', 'joined', { log: c.log, heads: first }), () => write(a, 'd1', 'joined', { log: d.log, heads: heads(d) })]
      for (const f of swap ? joins.reverse() : joins) f()
      const late = write(a, 'd1', 'note', { text: 'later' }).id
      const logs = { [a.log]: a, [b.log]: b, [c.log]: c, [d.log]: d }
      expect(relationship(logs, a.log, { at: late }), String(swap)).toMatchObject({ whole: true, missing: [] })
      expect(labels(logs, a.log, { at: late }), String(swap)).toEqual(['ta in use', 'tc in use', 'td in use'])
      expect(ofOne(logs, a.log, late, { log: a.log, label: 'ta' }, { log: b.log, label: 'tb' }), String(swap)).toBe('no')
      // (with the first branch alone, as the device that joined first had it, the joining counts)
      expect(labels({ [a.log]: a, [b.log]: b, [c.log]: within(c, first), [d.log]: d }, a.log, { at: late }), String(swap)).toContain('tb in use')
    }
  })

  test('named as a limit: a joining whose effect hangs on what it brings in itself. A device brings the second log into the third; beside that its key is dropped there; and the second log names the third up to that drop. Read with the drop the joining has no effect, and then nothing brings the drop in. The reading does not come out the same twice: it is said not to be whole, and no answer is given', () => {
    const { a, b } = two()
    const c = log('c'); formed(c, 'd2', 'tc')
    const c2 = copy(c)
    write(c2, 'c', 'keys', { drop: ['d1'], add: [] })
    write(b, 'd2', 'joined', { log: c.log, heads: heads(c2) })
    write(c, 'd1', 'joined', { log: b.log, heads: heads(b) })
    const first = heads(c)
    meet(c, c2)
    write(a, 'd1', 'joined', { log: c.log, heads: first })
    const late = write(a, 'd1', 'note', { text: 'later' }).id
    const logs = { [a.log]: a, [b.log]: b, [c.log]: c }
    expect(relationship(logs, a.log, { at: late }).whole).toBe(false)
    expect(ofOne(logs, a.log, late, { log: a.log, label: 'ta' }, { log: b.log, label: 'tb' })).toBe('undetermined')
  })

  test('what a removal reached is read as the relationship was then, and a log that reading needs is needed still: a device brought a third log in, the contact was removed, and beside that the device\'s key was dropped, so the joining has no effect now and the third log is no part of the relationship. It had brought the second log in. Without the third log the answer is not whole and nothing is said; with it the second log\'s tuple was reached by the removal', () => {
    const { a, b } = two()
    const c = log('c'); write(c, 'd2', 'joined', { log: b.log, heads: heads(b) })
    const a2 = copy(a)
    const j = write(a, 'd1', 'joined', { log: c.log, heads: heads(c) }).id
    const gone = write(a, 'd2', 'removed', {}).id
    write(a2, 'c', 'keys', { drop: ['d1'], add: [] })
    meet(a, a2)
    expect([effect(a, j), effect(a, gone)]).toEqual(['no effect: beside a change that drops its key', 'in effect'])
    formed(a, 'd2', 'ta2'); write(a, 'd2', 'joined', { log: b.log, heads: heads(b) })
    const late = write(a, 'd2', 'note', { text: 'later' }).id
    const ta2 = { log: a.log, label: 'ta2' }, tb = { log: b.log, label: 'tb' }
    const without = { [a.log]: a, [b.log]: b }
    expect(relationship(without, a.log, { at: late })).toMatchObject({ logs: [a.log, b.log], whole: false, missing: [c.log] })
    expect(ofOne(without, a.log, late, ta2, tb)).toBe('undetermined')
    const all = { ...without, [c.log]: c }
    expect(relationship(all, a.log, { at: late })).toMatchObject({ logs: [a.log, b.log], whole: true, missing: [] })
    expect(labels(all, a.log, { at: late })).toEqual(['ta removed', 'ta2 in use', 'tb removed'])
    expect(ofOne(all, a.log, late, ta2, tb)).toBe('no')
  })

  test('named as a limit: a removal in a log that this relationship does not name is not seen. A third log had brought the second in and the contact was removed there; a device that knows nothing of the third log joins the second to the first. Nothing in the first or second log names the third, so the tuple reads as in use and the reading as whole', () => {
    const { a, b } = two()
    const c = log('c'); write(c, 'd2', 'joined', { log: b.log, heads: heads(b) }); write(c, 'd2', 'removed', {})
    write(a, 'd1', 'joined', { log: b.log, heads: heads(b) })
    const logs = { [a.log]: a, [b.log]: b, [c.log]: c }
    expect(relationship(logs, a.log)).toMatchObject({ whole: true, missing: [] })
    expect(labels(logs, a.log)).toEqual(['ta in use', 'tb in use'])
    expect(labels(logs, c.log)).toEqual(['tb removed'])
  })

  test('named as a limit: one device removes a contact and another joins that contact to a second one, neither knowing of the other. The joining names heads that have not the removal, so the tuple reads as in use in the joined relationship, on every device, until an entry names heads that have the removal; then that tuple is removed and the other stays', () => {
    const { a, b, b2 } = two()
    write(b2, 'd2', 'removed', {})
    write(a, 'd1', 'joined', { log: b.log, heads: heads(b) })
    hand(b, b2)
    const logs = { [a.log]: a, [b.log]: b }
    expect(labels(logs, a.log)).toEqual(['ta in use', 'tb in use'])
    expect(labels(logs, b.log)).toEqual(['tb removed'])
    write(a, 'd1', 'joined', { log: b.log, heads: heads(b) })
    expect(labels(logs, a.log)).toEqual(['ta in use', 'tb removed'])
  })
})

describe('a removal beside a joining: the device that has both writes it down by itself (rltp#26)', () => {
  const all = (...rs: Replica[]): Record<string, Replica> => Object.fromEntries(rs.map((r) => [r.log, r]))
  const read = (logs: Record<string, Replica>, home: string): string[] => labels(logs, home)
  /** one device removes the contact of the second log, another joins the second log to the first, apart */
  const apart = (): { a: Replica, b: Replica, b2: Replica } => {
    const { a, b, b2 } = two()
    write(b2, 'd2', 'removed', {})
    write(a, 'd1', 'joined', { log: b.log, heads: heads(b) })
    return { a, b, b2 }
  }

  test('two logs: until a device has both, the removed tuple reads as in use; the device that has both owes one entry, writes it without being asked, and then only the removed tuple is gone. Asked again it owes nothing', () => {
    const { a, b, b2 } = apart()
    expect(owed(all(a, b), 'd1')).toEqual([])
    hand(b, b2)
    const logs = all(a, b)
    expect(read(logs, a.log)).toEqual(['ta in use', 'tb in use'])
    expect(owed(logs, 'd1')).toEqual([{ home: a.log, log: b.log, heads: heads(b) }])
    // before anything is written the device already holds the tuple as removed
    expect((held(logs, 'd1') as any[])[0].tuples.map((t: any) => `${t.label} ${t.state}`).sort()).toEqual(['ta in use', 'tb removed'])
    expect(read(logs, a.log)).toEqual(['ta in use', 'tb in use'])
    expect(close(logs, 'd1')).toEqual({ written: [{ home: a.log, log: b.log, heads: heads(b) }], settled: true })
    expect(read(logs, a.log)).toEqual(['ta in use', 'tb removed'])
    expect(owed(logs, 'd1')).toEqual([])
    expect(close(logs, 'd1')).toEqual({ written: [], settled: true })
  })

  test('two devices close apart and then meet: both read the same, and neither owes anything more. An entry that changes nothing (a note in the second log) is not followed; a device that follows whenever a log has more (wrong on purpose) writes for it', () => {
    const { a, b, b2 } = apart()
    hand(b, b2)
    const a2 = copy(a), bb = copy(b)
    const one = all(a, b), other = all(a2, bb)
    expect(close(one, 'd1').written.length).toBe(1)
    expect(close(other, 'd2').written.length).toBe(1)
    meet(a, a2); meet(b, bb)
    for (const logs of [one, other]) {
      expect(read(logs, a.log)).toEqual(['ta in use', 'tb removed'])
      expect(owed(logs, 'd1')).toEqual([])
    }
    write(b, 'd1', 'note', { text: 'nothing of the relationship' })
    expect(owed(one, 'd1')).toEqual([])
    expect((owed(one, 'd1', 'whenever a log has more') as any[]).length).toBe(1)
  })

  test('three logs: the first and the third each brought the second in, and the contact was removed in the third. Reading the second log again does not find the removal; the third log is found because it names the second, and one entry in the home brings it in. Then the tuples the removal reached are gone and the first log\'s own tuple stays', () => {
    const { a, b } = two()
    const c = log('c'); formed(c, 'd2', 'tc')
    write(c, 'd2', 'joined', { log: b.log, heads: heads(b) }); write(c, 'd2', 'removed', {})
    write(a, 'd1', 'joined', { log: b.log, heads: heads(b) })
    const logs = all(a, b, c)
    const home = relationships(logs)[0]!.home
    expect(relationships(logs)).toEqual([{ home, logs: [a.log, b.log, c.log].sort(), whole: true }])
    expect(read(logs, a.log)).toEqual(['ta in use', 'tb in use'])
    // the second log again, to its heads: nothing new, so nothing is owed for it, and writing it changes nothing
    const again = all(copy(a), b, c)
    write(again[a.log]!, 'd1', 'joined', { log: b.log, heads: heads(b) })
    expect(read(again, a.log)).toEqual(['ta in use', 'tb in use'])
    // a device that follows only what its home names (wrong on purpose) owes nothing and keeps the tuple in use
    expect(owed(logs, 'd1', 'only the logs the home names')).toEqual([])
    const o = owed(logs, 'd1') as any[]
    expect(o.length).toBe(1)
    expect(close(logs, 'd1').settled).toBe(true)
    const after = relationships(logs)[0]!.home
    expect(read(logs, after).sort()).toEqual(['ta in use', 'tb removed', 'tc removed'])
    expect(owed(logs, 'd1')).toEqual([])
  })

  test('a log that is named is not here up to its heads: nothing is owed and nothing written, the answer is undetermined', () => {
    const { a, b, b2 } = apart()
    hand(b, b2)
    const short = within(b, [order(b)[0]!.id])
    const logs = all(a, short)
    expect(owed(logs, 'd1')).toBe('undetermined')
    const before = Object.keys(a.accepted).length
    expect(close(logs, 'd1')).toEqual({ written: [], settled: 'undetermined' })
    expect(Object.keys(a.accepted).length).toBe(before)
    expect(held(logs, 'd1')).toBe('undetermined')
    // the same where the log that is named is not here at all, and so nothing is there to try
    expect(owed(all(a), 'd1')).toBe('undetermined')
    expect(held(all(a), 'd1')).toBe('undetermined')
  })

  test('a tuple that another device formed again, not knowing of the removal: the removal reaches the entries its device had and not the other, so the tuple stands. The same for a removal that names its tuples, in one log and where the tuple is in a log that was brought in. A named removal that went by the label alone would have it', () => {
    for (const named of [false, true]) {
      // one log
      const one = log('a'); formed(one, 'd1', 't1')
      const other = copy(one)
      write(one, 'd1', 'removed', named ? { tuples: [name(one, 't1')] } : {})
      expect(state(one)).toEqual({ t1: 'removed' })
      const again = formed(other, 'd2', 't1')
      meet(one, other)
      for (const r of [one, other]) {
        expect(state(r)).toEqual({ t1: 'in use' })
        expect(tuples(r)[0]!.removedBy).toEqual([])
        // (were its own `formed` named too, it would be gone)
        const both = copy(r); write(both, 'd1', 'removed', { tuples: [name(both, 't1')] })
        expect(name(both, 't1').formed).toContain(again)
        expect(state(both)).toEqual({ t1: 'removed' })
      }
      // the tuple is in a log that was brought in
      const { a, b, b2 } = two()
      write(a, 'd1', 'joined', { log: b.log, heads: heads(b) })
      write(a, 'd1', 'removed', named ? { tuples: [name(a, 'ta'), name(b, 'tb')] } : {})
      expect(read(all(a, b), a.log)).toEqual(['ta removed', 'tb removed'])
      formed(b2, 'd2', 'tb'); meet(b, b2)
      // (not yet brought in: the relationship reads the second log as far as the heads named)
      expect(read(all(a, b), a.log)).toEqual(['ta removed', 'tb removed'])
      write(a, 'd2', 'joined', { log: b.log, heads: heads(b) })
      expect(read(all(a, b), a.log)).toEqual(['ta removed', 'tb in use'])
    }
  })

  test('a log of the relationship names heads of another that are not here, and the home names only heads that are: nothing is owed, nothing is written, and the home is as it was', () => {
    const [a, c] = [log('a'), log('c')].sort((x, y) => x.log < y.log ? -1 : 1) as [Replica, Replica]
    const b = log('b'); formed(a, 'd1', 'ta'); formed(b, 'd1', 'tb'); formed(c, 'd2', 'tc')
    write(a, 'd1', 'joined', { log: b.log, heads: heads(b) })
    const short = copy(b)
    write(b, 'd2', 'removed', {})
    write(c, 'd2', 'joined', { log: b.log, heads: heads(b) })
    const logs = all(a, short, c)
    expect(relationships(logs)).toEqual([{ home: a.log, logs: [a.log, b.log, c.log].sort(), whole: false }])
    expect(relationship(logs, a.log)).toMatchObject({ whole: true })
    const was = JSON.stringify(logs)
    expect(owed(logs, 'd1')).toBe('undetermined')
    expect(close(logs, 'd1')).toEqual({ written: [], settled: 'undetermined' })
    expect(held(logs, 'd1')).toBe('undetermined')
    expect(JSON.stringify(logs)).toBe(was)
    // with the second log up to those heads: one entry, and the removal there is found
    const full = all(a, b, c)
    expect(close(full, 'd1').settled).toBe(true)
    expect(read(full, a.log)).toEqual(['ta in use', 'tb removed', 'tc in use'])
  })

  test('a tuple of a log that was brought in is formed again there: with the same anchors or with others, the home owes an entry, and with others the device holds the anchors as contested. A note there owes nothing', () => {
    for (const other of [undefined, 'another']) {
      const { a, b } = two()
      write(a, 'd1', 'joined', { log: b.log, heads: heads(b) })
      const logs = all(a, b)
      write(b, 'd1', 'note', { text: 'nothing of the relationship' })
      expect(owed(logs, 'd1')).toEqual([])
      const again = formed(b, 'd2', 'tb', other)
      expect(owed(logs, 'd1')).toEqual([{ home: a.log, log: b.log, heads: heads(b) }])
      const h = held(logs, 'd1') as Array<{ tuples: Array<{ label: string, formed: string[], anchors: unknown }> }>
      const tb = h[0]!.tuples.find((t) => t.label === 'tb')!
      expect(tb.formed).toContain(again)
      expect(tb.anchors).toEqual(other === undefined ? { own: 'my-tb', other: 'their-tb' } : 'contested')
      expect(close(logs, 'd1')).toMatchObject({ settled: true, written: [{ log: b.log }] })
      expect(relationship(logs, a.log).tuples.find((t) => t.label === 'tb')!.anchors).toEqual(tb.anchors)
      expect(owed(logs, 'd1')).toEqual([])
    }
  })

  test('a home with more heads than an entry can name: where the other log has nothing new, nothing is owed and nothing breaks; where it has, the heads are joined first and the entry is written, no head left out', () => {
    const { a, b, b2 } = apart()
    const sides = Array.from({ length: PREV_MAX + 1 }, (_, i) => { const x = copy(a); write(x, 'd1', 'note', { text: `beside ${i}` }); return x })
    for (const x of sides) hand(a, x)
    expect(heads(a).length).toBe(PREV_MAX + 1)
    const logs = all(a, b)
    expect(owed(logs, 'd1')).toEqual([])
    expect(held(logs, 'd1')).toMatchObject([{ whole: true }])
    expect(heads(a).length).toBe(PREV_MAX + 1)
    hand(b, b2)
    const before = heads(a)
    expect(owed(logs, 'd1')).toEqual([{ home: a.log, log: b.log, heads: heads(b) }])
    expect(close(logs, 'd1').settled).toBe(true)
    expect(read(logs, a.log)).toEqual(['ta in use', 'tb removed'])
    expect(heads(a).length).toBe(1)
    const reached = closure(a, heads(a))
    expect(before.every((h) => reached.has(h))).toBe(true)
  })

  test('a removal that names the tuples it reached reaches those and no others, also where what the relationship was before it can no longer be read', () => {
    const { a, b } = two()
    write(a, 'd1', 'joined', { log: b.log, heads: heads(b) })
    const plain = copy(a), naming = copy(a)
    write(plain, 'd1', 'removed', {})
    write(naming, 'd1', 'removed', { tuples: [name(a, 'ta'), name(b, 'tb')] })
    expect(read(all(plain, b), a.log)).toEqual(['ta removed', 'tb removed'])
    expect(read(all(naming, b), a.log)).toEqual(['ta removed', 'tb removed'])
    // a name reaches an entry only as a `formed` of the tuple it names
    const crossed = copy(a); write(crossed, 'd1', 'removed', { tuples: [{ ...name(a, 'ta'), formed: name(b, 'tb').formed }, { ...name(b, 'tb'), label: 'ta' }] })
    expect(read(all(crossed, b), a.log)).toEqual(['ta in use', 'tb in use'])
    // naming one of them leaves the other
    const half = copy(a); write(half, 'd1', 'removed', { tuples: [name(b, 'tb')] })
    expect(read(all(half, b), a.log)).toEqual(['ta in use', 'tb removed'])
    // a tuple formed beside it is not named, and stands
    const beside = copy(a); formed(beside, 'd2', 'ta2'); hand(beside, naming)
    expect(read(all(beside, b), a.log)).toEqual(['ta removed', 'ta2 in use', 'tb removed'])
    // the case in which a plain removal needs a third log to say what it reached (above): the joining that had
    // brought the third log in has no effect now. Named, the answer is whole without that log
    const y = two()
    const c = log('c'); write(c, 'd2', 'joined', { log: y.b.log, heads: heads(y.b) })
    const y2 = copy(y.a)
    write(y.a, 'd1', 'joined', { log: c.log, heads: heads(c) })
    write(y.a, 'd2', 'removed', { tuples: [name(y.a, 'ta'), name(y.b, 'tb')] })
    write(y2, 'c', 'keys', { drop: ['d1'], add: [] })
    meet(y.a, y2)
    formed(y.a, 'd2', 'ta2'); write(y.a, 'd2', 'joined', { log: y.b.log, heads: heads(y.b) })
    expect(relationship(all(y.a, y.b), y.a.log)).toMatchObject({ whole: true, missing: [] })
    expect(read(all(y.a, y.b), y.a.log)).toEqual(['ta removed', 'ta2 in use', 'tb removed'])
  })
})

