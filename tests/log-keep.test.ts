// A log a device opened beside its own removal (src/lab/log-many): its listing in the directory has no effect.
// A device that stays and holds the log lists it anew, and the manager then acts there as in any log.
import { describe, expect, test } from 'vitest'
import type { Replica } from '../src/lab/log-foundation/graph'
import { recover } from '../src/lab/log-many/recover'
import { again, judgedById, keep, listedAt, note, open, otherSide, person, remove, settle, syncDirectory, syncLog, tell, type Person, type Way } from '../src/lab/log-many/many'

const WAYS: Way[] = ['a key per device', 'one shared key']
const [A, B, C] = ['device A', 'device B', 'device C'] as [string, string, string]
const reversed = <T>(s: T[]): T[] => [...s].reverse()
const both = (p: Person, i: number, id: string): string[] => [undefined, reversed].map((seq) => judgedById(otherSide(p, i, seq))[id] as string)
const NOT = 'no effect: its key was not in use at this place'
const FELL = 'no effect: beside a change that drops its key'

/** A removes C. C does not know, opens a log, writes there; B takes the log and the listing from C and writes too.
 *  Then B has the removal. */
const opened = (way: Way): { p: Person, i: number, hello: string, mine: string } => {
  const p = person(way, [A, B, C], 1)
  remove(p, C)
  const i = open(p, C)
  const hello = note(p, C, i, 'met on the road').id
  syncDirectory(p, C, B); syncLog(p, i, C, B)
  expect(listedAt(p, B).has(p.logs[i]!.id)).toBe(true)
  const mine = note(p, B, i, 'and I was there').id
  syncDirectory(p, A, B)
  return { p, i, hello, mine }
}

describe.each(WAYS)('a log opened beside the removal of its opener, %s', (way) => {
  const shared = way === 'one shared key'
  test('as it stands without more: the log is in no directory, the manager writes nothing there, and the removed device goes on writing with effect', () => {
    const { p, i, mine } = opened(way)
    expect(listedAt(p, B).has(p.logs[i]!.id)).toBe(false)
    expect(settle(p)).toEqual({ changed: [], written: 0 })
    expect(both(p, i, mine)).toEqual(['in effect', 'in effect'])
    expect(both(p, i, note(p, C, i, 'still here').id)).toEqual(['in effect', 'in effect'])
  })
  test('a device that stays and holds the log lists it anew, and the manager acts there without having the log: all the removed device wrote there falls, and what the staying device wrote is in effect', () => {
    const { p, i, hello, mine } = opened(way)
    expect(keep(p, B, i)).toBe(true)
    expect(keep(p, B, i)).toBe(false)
    // the manager has not heard of it yet
    expect(settle(p)).toEqual({ changed: [], written: 0 })
    syncDirectory(p, A, B)
    expect(settle(p)).toEqual({ changed: [i], written: 1 })
    expect(settle(p)).toEqual({ changed: [], written: 0 })
    // what the opener wrote stands beside the change, like all it wrote beside its removal
    expect(both(p, i, hello)).toEqual([FELL, FELL])
    tell(p, i, A, C)
    expect(both(p, i, note(p, C, i, 'told, and writing on').id)).toEqual([NOT, NOT])
    // the device that stays: with a key of its own nothing of its work falls; with a shared key it writes it again
    expect(both(p, i, mine)).toEqual(shared ? [FELL, FELL] : ['in effect', 'in effect'])
    syncLog(p, i, A, B)
    const anew = again(p, B, i)
    expect(anew.length).toBe(shared ? 1 : 0)
    for (const e of anew) expect(both(p, i, e.id)).toEqual(['in effect', 'in effect'])
    expect(both(p, i, note(p, B, i, 'on we go').id)).toEqual(['in effect', 'in effect'])
  })
  test('the manager takes the log before it acts: what the removed device wrote there up to then stays, what it writes after does not', () => {
    const { p, i, hello, mine } = opened(way)
    keep(p, B, i)
    syncDirectory(p, A, B); syncLog(p, i, A, B)
    expect(settle(p)).toEqual({ changed: [i], written: 1 })
    expect(both(p, i, hello)).toEqual(['in effect', 'in effect'])
    expect(both(p, i, mine)).toEqual(['in effect', 'in effect'])
    // the removed device does not have the change: beside it; then it has it
    expect(both(p, i, note(p, C, i, 'not yet told').id)).toEqual([FELL, FELL])
    tell(p, i, A, C)
    expect(both(p, i, note(p, C, i, 'told').id)).toEqual([NOT, NOT])
    syncLog(p, i, A, B)
    expect(again(p, B, i)).toEqual([])
    expect(both(p, i, note(p, B, i, 'on we go').id)).toEqual(['in effect', 'in effect'])
  })
  test('the removed device lists the log again itself, beside its removal: no effect', () => {
    const { p, i } = opened(way)
    expect(keep(p, C, i)).toBe(false)
    // (it does not know of its removal, and by its own directory the log is listed: it has nothing to do)
    syncDirectory(p, A, C)
    // (the removed device is not served the directory: it still does not know)
    expect(listedAt(p, C).has(p.logs[i]!.id)).toBe(true)
    expect(listedAt(p, A).has(p.logs[i]!.id)).toBe(false)
    // a listing written all the same, by a device with other code, reaches the manager and changes nothing
    expect(keep(p, C, i, true)).toBe(true)
    syncDirectory(p, C, A)
    expect(listedAt(p, A).has(p.logs[i]!.id)).toBe(false)
    expect(settle(p)).toEqual({ changed: [], written: 0 })
  })
  test('a device lists only a log it holds and its directory does not list', () => {
    const p = person(way, [A, B, C], 1)
    expect(keep(p, B, 0)).toBe(false)
    const q = person(way, [A, B, C], 1)
    remove(q, C)
    const i = open(q, C)
    // B has nothing of the log but its genesis and was never told of it
    expect(keep(q, B, i)).toBe(false)
    expect((q.logs[i]!.at[B] as Replica).log).toBe(q.logs[i]!.id)
    // a device that has nothing of the log at all: a new device that took over from a directory without the log
    const { p: r, i: n } = opened(way)
    const taken = recover(r, { device: 'device D', lost: [A], directory: r.dir[A] as Replica })
    expect(taken.missing).toEqual([n])
    expect(r.logs[n]!.at['device D']).toBeUndefined()
    expect(keep(r, 'device D', n)).toBe(false)
  })
})
