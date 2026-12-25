// A device that was admitted after a log was opened, or while the manager was not done, comes to write there
// without the device that manages (src/lab/log-many). With a key per device: the way of logs only her own devices read.
import { describe, expect, test } from 'vitest'
import { write, type Entry, type Replica } from '../src/lab/log-foundation/graph'
import { admit, bring, deviceKey, judgedById, keyOf, note, open, otherSide, person, remove, settle, syncDirectory, syncLog, tell, type Person } from '../src/lab/log-many/many'
import { side, type Wrong } from '../src/lab/log-many/side'

const [A, B, C, D] = ['device A', 'device B', 'device C', 'device D'] as [string, string, string, string]
const reversed = <T>(s: T[]): T[] => [...s].reverse()
const effectOf = (p: Person, i: number, id: string, wrong?: Wrong): string => judgedById(otherSide(p, i), wrong)[id] as string
const both = (p: Person, i: number, id: string): string[] => [undefined, reversed].map((seq) => judgedById(otherSide(p, i, seq))[id] as string)
const level = (p: Person, a: string, b: string): void => { syncDirectory(p, a, b); p.logs.forEach((_, i) => syncLog(p, i, a, b)) }
const NOT = 'no effect: its key was not in use at this place'

describe('a device comes to write in a log, a key per device', () => {
  test('the manager admits a device and gets through half of the logs, then is gone for good: a device that stays lets it in to the rest', () => {
    const p = person('a key per device', [A, B, C], 6)
    admit(p, D)
    expect(settle(p, { logs: [0, 1, 2] }).written).toBe(3)
    level(p, A, B); level(p, B, D)
    // from here on A is not heard of again
    const early = note(p, D, 0, 'here'), late = note(p, D, 5, 'not yet')
    expect(effectOf(p, 0, early.id)).toBe('in effect')
    expect(effectOf(p, 5, late.id)).toBe(NOT)
    expect(bring(p, B)).toBe(3)
    expect(bring(p, B)).toBe(0)
    level(p, B, D)
    for (const i of [3, 4, 5]) expect(both(p, i, note(p, D, i, 'now').id)).toEqual(['in effect', 'in effect'])
    // what it wrote before it was let in stays without effect
    expect(effectOf(p, 5, late.id)).toBe(NOT)
    // the step that fails where only the control key lets a device in: D waits for A
    const w: Wrong = 'only the control key lets a device in'
    expect(effectOf(p, 5, note(p, D, 5, 'again').id, w)).toBe(NOT)
  })
  test('a device opens a log without the net while the manager admits another: the new device writes there once the opener has its directory', () => {
    const p = person('a key per device', [A, B, C], 1)
    admit(p, D); settle(p)
    const i = open(p, B)
    expect(side(p.logs[i]!.at[B] as Replica).keys).toEqual([A, B, C].map((d) => deviceKey(i, d)).sort())
    // B hears of D from D itself; A is gone
    level(p, A, D)
    expect(bring(p, B)).toBe(0)
    level(p, B, D)
    expect(effectOf(p, i, note(p, D, i, 'too early').id)).toBe(NOT)
    expect(bring(p, B)).toBe(1)
    level(p, B, D)
    expect(both(p, i, note(p, D, i, 'in').id)).toEqual(['in effect', 'in effect'])
    // the device lets itself in nowhere: it has no key in use to write with
    const q = person('a key per device', [A, B, C], 1)
    admit(q, D); level(q, A, D)
    expect(bring(q, D)).toBe(0)
  })
  test('a removed device lets nobody in: after its removal, and beside it', () => {
    const p = person('a key per device', [A, B, C], 2)
    // beside: C does not have its removal and lets in a key of its own
    remove(p, C)
    const own = 'key:0:hidden'
    const beside = write(p.logs[0]!.at[C] as Replica, keyOf(p, C, 0), 'enter', { add: [own] })
    const with1 = write(p.logs[0]!.at[C] as Replica, own, 'note', { text: 'still here' })
    p.logs[0]!.sent.push(beside, with1)
    expect(both(p, 0, beside.id)).toEqual(Array(2).fill('no effect: beside a change that drops its key'))
    expect(both(p, 0, with1.id)).toEqual([NOT, NOT])
    // after: it has its removal
    level(p, A, B); tell(p, 1, B, C)
    const after = write(p.logs[1]!.at[C] as Replica, keyOf(p, C, 1), 'enter', { add: ['key:1:hidden'] })
    p.logs[1]!.sent.push(after)
    expect(effectOf(p, 1, after.id)).toBe(NOT)
    // the step that fails where what stands beside a change of the keys counts
    expect(effectOf(p, 0, with1.id, 'beside a change of the keys counts')).toBe('in effect')
  })
  test('a key a device let in before its removal goes with the removal, if no device stands for it in the directory', () => {
    const p = person('a key per device', [A, B, C], 1)
    const own = 'key:0:hidden'
    const let1 = write(p.logs[0]!.at[C] as Replica, keyOf(p, C, 0), 'enter', { add: [own] })
    p.logs[0]!.sent.push(let1)
    syncLog(p, 0, C, A)
    expect(effectOf(p, 0, let1.id)).toBe('in effect')
    remove(p, C)
    expect(side(otherSide(p, 0)).keys).toEqual([deviceKey(0, A), deviceKey(0, B)])
    const late = write(p.logs[0]!.at[C] as Replica, own, 'note', { text: 'through the back door' })
    p.logs[0]!.sent.push(late)
    expect(both(p, 0, late.id)).toEqual(Array(2).fill('no effect: beside a change that drops its key'))
  })
  test('a device that does not know of a removal lets the removed device in: the removal has dropped its key there already, and it does not come back', () => {
    const p = person('a key per device', [A, B, C], 2)
    admit(p, D)
    level(p, A, B); level(p, A, D)
    // nobody has let D in anywhere; the manager removes it. One entry in every log all the same
    remove(p, D)
    expect(p.written.logs).toBe(2)
    expect(settle(p).written).toBe(0)
    // B has the admission and not the removal. In log 1 it has the drop, and lets nobody in there; in log 0 it
    // has not, and its entry stands beside the drop
    syncLog(p, 1, A, B)
    expect(bring(p, B)).toBe(1)
    // an entry after the drop all the same, as a device with other code would write it
    const after = write(p.logs[1]!.at[B] as Replica, keyOf(p, B, 1), 'enter', { add: [deviceKey(1, D)] })
    p.logs[1]!.sent.push(after)
    for (const i of [0, 1]) {
      syncLog(p, i, B, D)
      const e = note(p, D, i, 'back')
      expect(both(p, i, e.id)).toEqual([NOT, NOT])
      for (const seq of [undefined, reversed]) expect(side(otherSide(p, i, seq)).keys).toEqual([A, B, C].map((d) => deviceKey(i, d)).sort())
    }
    // the way that is wrong on purpose: the removal drops only keys that are in use
    const q = person('a key per device', [A, B, C], 1, 'drops only keys in use')
    admit(q, D); level(q, A, B); level(q, A, D)
    remove(q, D)
    expect(q.written.logs).toBe(0)
    bring(q, B); syncLog(q, 0, B, D)
    // the step that fails: the removed device writes with effect
    expect(effectOf(q, 0, note(q, D, 0, 'back').id)).toBe('in effect')
  })
  test('an entry that lets a key in has a form: names, none of them the root key or a control key; the control key lets nobody in this way', () => {
    const p = person('a key per device', [A, B, C], 1)
    const l = p.logs[0]!
    const r = otherSide(p, 0)
    const k = keyOf(p, B, 0)
    const said = (writer: string, kind: string, body: unknown): string => { const e = write(r, writer, kind, body); return judgedById(r)[e.id] as string }
    for (const body of [null, {}, { add: 'x' }, { add: [] }, { add: [''] }, { add: ['x', 'x'] }, { add: [l.root] }, { add: [l.control] }, { add: ['x'], drop: [keyOf(p, A, 0)] }]) expect(said(k, 'enter', body)).toBe('no effect: not the form of its kind')
    expect(said(l.control, 'enter', { add: ['x'] })).toBe(NOT)
    expect(said(k, 'enter', { add: ['x'] })).toBe('in effect')
    expect(said('x', 'note', { text: 'in' })).toBe('in effect')
  })
})

describe('a device comes to write in a log, one shared key', () => {
  test('nobody is let in by an entry: the log says which way it goes, not the names of the keys', () => {
    const p = person('one shared key', [A, B, C], 2)
    expect(bring(p, B)).toBe(0)
    // an entry written all the same, with the shared key: no effect on the other side, nor has the key it names
    const l = p.logs[0]!
    const e = write(l.at[B] as Replica, keyOf(p, B, 0), 'enter', { add: ['key:0:extra'] })
    const with1 = write(l.at[B] as Replica, 'key:0:extra', 'note', { text: 'in' })
    l.sent.push(e, with1)
    expect(both(p, 0, e.id)).toEqual(Array(2).fill('no effect: this log lets no key in by an entry'))
    expect(both(p, 0, with1.id)).toEqual([NOT, NOT])
    // a device whose name makes its own key and the shared key the same text
    const q = person('one shared key', [A, 'epoch0', C], 1)
    expect(deviceKey(0, 'epoch0')).toBe(keyOf(q, 'epoch0', 0))
    expect(bring(q, 'epoch0')).toBe(0)
  })
})

describe('the bound of this bench', () => {
  test.each(['a key per device', 'one shared key'] as const)('a ninth device is refused before anything is written, and there is room again once a device is removed, %s', (way) => {
    const eight = ['d1', 'd2', 'd3', 'd4', 'd5', 'd6', 'd7', 'd8']
    const p = person(way, eight, 1)
    const before = { entries: Object.keys(p.dir.d1!.accepted).length, devices: [...p.devices], written: { ...p.written } }
    expect(() => admit(p, 'd9')).toThrow('no more devices than that')
    expect({ entries: Object.keys(p.dir.d1!.accepted).length, devices: p.devices, written: p.written }).toEqual(before)
    remove(p, 'd8')
    admit(p, 'd9')
    expect(settle(p).written).toBe(way === 'a key per device' ? 1 : 0)
    remove(p, 'd9')
  })
})
