// What a device hands on of a log only the person's own devices read (src/lab/log-many): nothing to a device its
// directory does not have as standing, nor to one whose key the log has dropped.
import { describe, expect, test } from 'vitest'
import type { Replica } from '../src/lab/log-foundation/graph'
import { admit, note, person, remove, serves, settle, syncDirectory, syncLog, type Person, type Way } from '../src/lab/log-many/many'

const WAYS: Way[] = ['a key per device', 'one shared key']
const [A, B, C, D] = ['device A', 'device B', 'device C', 'device D'] as [string, string, string, string]
const has = (p: Person, device: string, i: number): number => Object.keys((p.logs[i]!.at[device] as Replica).accepted).length

describe.each(WAYS)('handing on a log of her own, %s', (way) => {
  const shared = way === 'one shared key'
  test('a removed device gets nothing more from a device that has the removal; what it wrote still reaches the others', () => {
    const p = person(way, [A, B, C], 1)
    remove(p, C)
    syncDirectory(p, A, B); syncLog(p, 0, A, B)
    note(p, B, 0, 'among us')
    const mine = note(p, C, 0, 'not yet told')
    const before = has(p, C, 0)
    syncLog(p, 0, B, C)
    expect(has(p, C, 0)).toBe(before)
    expect((p.logs[0]!.at[B] as Replica).accepted[mine.id]).toBeDefined()
    expect(serves(p, B, C, 0)).toBe(false)
    expect(serves(p, B, 'a stranger', 0)).toBe(false)
    // the step that fails without the gate: the removed device has the note
    syncLog(p, 0, B, C, { open: true })
    expect(has(p, C, 0)).toBe(before + 2)
  })
  test('whatever a device is called, one that stands is handed the log after a removal', () => {
    // with a shared key the log names no device: a device called like a key of the log is no key of it
    const p = person(way, [A, 'epoch0', C], 1)
    remove(p, C)
    syncDirectory(p, A, 'epoch0'); syncLog(p, 0, A, 'epoch0')
    const told = note(p, A, 0, 'after the removal')
    syncLog(p, 0, A, 'epoch0')
    expect(serves(p, A, 'epoch0', 0)).toBe(true)
    expect((p.logs[0]!.at.epoch0 as Replica).accepted[told.id]).toBeDefined()
  })
  test('a device that is behind with its directory and with the log hands on to the removed device: it does not know', () => {
    const p = person(way, [A, B, C], 1)
    remove(p, C)
    note(p, B, 0, 'among us')
    const before = has(p, C, 0)
    syncLog(p, 0, B, C)
    expect(has(p, C, 0)).toBe(before + 1)
  })
  test('the removal arrives between two pages of an answer: the rest is not handed on', () => {
    const p = person(way, [A, B, C], 1)
    for (const t of ['one', 'two', 'three']) note(p, A, 0, t)
    let done = false
    const before = has(p, C, 0)
    syncLog(p, 0, C, A, { limit: 1, between: (n) => { if (n === 0 && !done) { done = true; remove(p, C) } } })
    expect(has(p, C, 0)).toBe(before + 1)
  })
  test('the directory has the removal, the log has no change yet: not handed on', () => {
    const p = person(way, [A, B, C], 2)
    // (the manager got through log 0 only)
    remove(p, C, undefined, [0])
    syncDirectory(p, A, B)
    note(p, B, 1, 'among us')
    const before = has(p, C, 1)
    syncLog(p, 1, B, C)
    expect(has(p, C, 1)).toBe(before)
  })
  test('the log has the change, the directory is behind: with a key per device not handed on; with a shared key it is, the log names no device', () => {
    const p = person(way, [A, B, C], 1)
    remove(p, C)
    syncLog(p, 0, A, B)
    note(p, B, 0, 'among us')
    const before = has(p, C, 0)
    syncLog(p, 0, B, C)
    expect(has(p, C, 0)).toBe(shared ? before + 2 : before)
  })
  test('a device that was admitted and has no key in use in the log yet is handed the log', () => {
    const p = person(way, [A, B, C], 1)
    note(p, A, 0, 'before you came')
    admit(p, D)
    syncDirectory(p, A, B); syncLog(p, 0, A, B)
    expect(settle(p, { logs: [] }).written).toBe(0)
    syncLog(p, 0, B, D)
    expect(has(p, D, 0)).toBe(2)
  })
})
