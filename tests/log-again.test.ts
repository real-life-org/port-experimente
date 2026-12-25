// A note that fell beside a change of the keys and was written again (src/lab/log-many): does the other side
// read it as the same note, and what becomes of an answer it gave meanwhile.
import { describe, expect, test } from 'vitest'
import { write, type Entry, type Replica } from '../src/lab/log-foundation/graph'
import { again, judgedById, keyOf, note, otherSide, person, remove, syncDirectory, syncLog, type Person } from '../src/lab/log-many/many'
import { lines, stands, type WrongRead } from '../src/lab/log-many/side'

const [A, B, C, D] = ['device A', 'device B', 'device C', 'device D'] as [string, string, string, string]
const reversed = <T>(s: T[]): T[] => [...s].reverse()

/** the other side as one who reads: it tells its user of a note once, by what the note stands for */
const reader = (): { told: string[], read: (r: Replica, wrong?: WrongRead) => void } => {
  const told: string[] = []
  return { told, read: (r, wrong) => { for (const l of lines(r, wrong)) if (!told.includes(l.as)) told.push(l.as) } }
}
/** device B wrote three notes with the shared key beside the removal of C */
const fallen = (): { p: Person, early: Entry[] } => {
  const p = person('one shared key', [A, B, C], 1)
  remove(p, C)
  return { p, early: ['one', 'two', 'three'].map((t) => note(p, B, 0, t)) }
}
const only = (ids: string[]) => (sent: Entry[]): Entry[] => sent.filter((e) => ids.includes(e.id))
const without = (ids: string[]) => (sent: Entry[]): Entry[] => sent.filter((e) => !ids.includes(e.id))

describe('a note written again, one shared key', () => {
  test('the other side had the notes first: they fall, come again as the same notes, and it tells its user once', () => {
    const { p, early } = fallen()
    const ids = early.map((e) => e.id)
    const o = reader()
    o.read(otherSide(p, 0, only(ids)))
    expect(o.told).toEqual(ids)
    // the change arrives: nothing is read, and whether the note it answered will stand is not known
    const between = otherSide(p, 0)
    expect(lines(between)).toEqual([])
    expect(stands(between, ids[1] as string)).toBe('undetermined')
    syncLog(p, 0, A, B)
    const anew = again(p, B, 0)
    for (const seq of [undefined, reversed]) {
      const r = otherSide(p, 0, seq)
      expect(lines(r)).toEqual(early.map((e, n) => ({ as: e.id, id: (anew[n] as Entry).id, text: ['one', 'two', 'three'][n] })))
      // the answer it gave to the second note, by the id it had then, and by the id of the new entry
      expect(stands(r, ids[1] as string)).toBe('yes')
      expect(stands(r, (anew[1] as Entry).id)).toBe('yes')
    }
    o.read(otherSide(p, 0))
    expect(o.told).toEqual(ids)
  })
  test('a device that names nothing when it writes again: the other side reads three new notes, and its answer hangs', () => {
    const { p, early } = fallen()
    const ids = early.map((e) => e.id)
    const o = reader()
    o.read(otherSide(p, 0, only(ids)))
    syncLog(p, 0, A, B)
    const anew = again(p, B, 0, 'again names nothing')
    const r = otherSide(p, 0)
    // the steps that fail: the notes are not the ones it had, it tells its user twice, the answer stays open for good
    expect(lines(r).map((l) => l.as)).toEqual(anew.map((e) => e.id))
    o.read(r)
    expect(o.told.length).toBe(6)
    expect(stands(r, ids[1] as string)).toBe('undetermined')
  })
  test('the other side never had the notes that fell alone: it reads each once, by the note that fell', () => {
    const { p, early } = fallen()
    syncLog(p, 0, A, B)
    again(p, B, 0)
    const o = reader()
    o.read(otherSide(p, 0))
    expect(o.told).toEqual(early.map((e) => e.id))
  })
  test('a note falls twice: written again beside a second removal, it still stands for the first', () => {
    const p = person('one shared key', [A, B, C, D], 1)
    remove(p, C)
    const first = note(p, B, 0, 'kept')
    syncLog(p, 0, A, B)
    // the manager removes D; B has neither the directory nor the change and writes again with the key it has
    remove(p, D)
    const second = again(p, B, 0)[0] as Entry
    expect(lines(otherSide(p, 0))).toEqual([])
    syncDirectory(p, A, B); syncLog(p, 0, A, B)
    const third = again(p, B, 0)[0] as Entry
    expect((third.body as { again: string }).again).toBe(second.id)
    for (const seq of [undefined, reversed]) {
      const r = otherSide(p, 0, seq)
      expect(lines(r)).toEqual([{ as: first.id, id: third.id, text: 'kept' }])
      for (const id of [first.id, second.id, third.id]) expect(stands(r, id)).toBe('yes')
    }
  })
  test('two entries name the same note that fell: it is read once', () => {
    const { p, early } = fallen()
    syncLog(p, 0, A, B)
    const x = early[0] as Entry
    // from the same state the two would write one and the same entry; A has a note more
    note(p, A, 0, 'meanwhile')
    const byA = note(p, A, 0, 'one', keyOf(p, A, 0), x.id)
    const byB = again(p, B, 0)[0] as Entry
    expect(byB.id).not.toBe(byA.id)
    for (const seq of [undefined, reversed]) {
      const r = otherSide(p, 0, seq)
      expect(lines(r).filter((l) => l.as === x.id).length).toBe(1)
      expect(lines(r).map((l) => l.text).sort()).toEqual(['meanwhile', 'one', 'three', 'two'])
      for (const id of [x.id, byA.id, byB.id]) expect(stands(r, id)).toBe('yes')
    }
  })
  test('an entry stands for a note only if that note fell, stands before it and says the same', () => {
    const { p, early } = fallen()
    syncLog(p, 0, A, B)
    const x = early[0] as Entry
    const key = keyOf(p, A, 0)
    const other = note(p, A, 0, 'something else', key, x.id)
    const good = note(p, A, 0, 'in effect', key)
    const onGood = note(p, A, 0, 'in effect', key, good.id)
    const r = otherSide(p, 0)
    expect(lines(r)).toEqual([
      { as: other.id, id: other.id, text: 'something else' },
      { as: good.id, id: good.id, text: 'in effect' },
      { as: onGood.id, id: onGood.id, text: 'in effect' },
    ])
    expect(stands(r, x.id)).toBe('undetermined')
    // the rule that takes the entry on its word: an answer to the first note now stands under another text
    const w = lines(r, 'again on its word')
    expect(w.find((l) => l.as === x.id)?.text).toBe('something else')
    expect(w.some((l) => l.id === onGood.id)).toBe(false)
  })
  test('an entry that names a note it did not have before it is a note of its own, whether the other side has that note or not', () => {
    const { p, early } = fallen()
    const y = early[1] as Entry
    // A has not had B's notes and names one of them all the same
    const blind = note(p, A, 0, 'two', keyOf(p, A, 0), y.id)
    for (const seq of [without([y.id]), undefined, reversed]) expect(lines(otherSide(p, 0, seq)).find((l) => l.id === blind.id)?.as).toBe(blind.id)
  })
  test('the removed device names a note that fell, with a key that is not in use: its entry does not stand, before and after the note is written again', () => {
    const { p, early } = fallen()
    const x = early[0] as Entry
    syncDirectory(p, A, C); syncLog(p, 0, A, C); syncLog(p, 0, B, C)
    const theirs = note(p, C, 0, 'one', keyOf(p, C, 0), x.id)
    expect(judgedById(otherSide(p, 0))[theirs.id]).toBe('no effect: its key was not in use at this place')
    expect(stands(otherSide(p, 0), theirs.id)).toBe('no')
    syncLog(p, 0, A, B)
    again(p, B, 0)
    const r = otherSide(p, 0)
    expect(stands(r, x.id)).toBe('yes')
    expect(stands(r, theirs.id)).toBe('no')
    // an entry written for it does not stand either
    const onTheirs = note(p, C, 0, 'one', keyOf(p, C, 0), theirs.id)
    expect(stands(otherSide(p, 0), onTheirs.id)).toBe('no')
  })
  test.each([[null], [{}], [{ text: 7 }], [{ text: 'ok', again: 7 }], [{ text: 'ok', again: '' }], ['ok'], [['ok']]])('a note that has not the form of its kind (%j) has no effect, does not stand, and the notes beside it are read', (body) => {
    const p = person('one shared key', [A, B, C], 1)
    const key = keyOf(p, A, 0)
    const before = note(p, A, 0, 'before')
    const r = otherSide(p, 0)
    const bad = write(r, key, 'note', body)
    const after = write(r, key, 'note', { text: 'after', again: bad.id })
    expect(judgedById(r)[bad.id]).toBe('no effect: not the form of its kind')
    expect(lines(r)).toEqual([{ as: before.id, id: before.id, text: 'before' }, { as: after.id, id: after.id, text: 'after' }])
    expect(lines(r, 'again on its word').map((l) => l.id)).toEqual([before.id, after.id])
    expect(stands(r, bad.id)).toBe('no')
    expect(stands(r, after.id)).toBe('yes')
  })
  test('what will not stand: a note of a key that was not in use, an entry that is no note, an id the replica has not', () => {
    const p = person('one shared key', [A, B, C], 1)
    remove(p, C)
    syncDirectory(p, A, C); syncLog(p, 0, A, C)
    const after = note(p, C, 0, 'after the removal')
    const r = otherSide(p, 0)
    expect(stands(r, after.id)).toBe('no')
    expect(stands(r, r.log)).toBe('no')
    expect(stands(r, 'no such entry')).toBe('no')
  })
})

describe('a note written again, a key per device', () => {
  test('a device that stays loses nothing and writes nothing again; the removed device\'s note beside the removal may still be taken up by one that stays', () => {
    const p = person('a key per device', [A, B, C], 1)
    const lost = note(p, C, 0, 'not yet told')
    remove(p, C)
    const kept = note(p, B, 0, 'mine')
    syncLog(p, 0, A, B); syncLog(p, 0, B, C)
    expect(again(p, B, 0)).toEqual([])
    expect(lines(otherSide(p, 0))).toEqual([{ as: kept.id, id: kept.id, text: 'mine' }])
    expect(stands(otherSide(p, 0), lost.id)).toBe('undetermined')
    const taken = note(p, B, 0, 'not yet told', keyOf(p, B, 0), lost.id)
    expect(lines(otherSide(p, 0)).map((l) => [l.as, l.id])).toEqual([[kept.id, kept.id], [lost.id, taken.id]])
  })
})
