// The device that manages is lost, or all devices are (src/lab/log-many/recover.ts). Both ways a person's devices
// may stand in her logs go through the same steps; where they differ, the test says so.
import { describe, expect, test } from 'vitest'
import { genesis, replica, write, type Replica } from '../src/lab/log-foundation/graph'
import { again, deviceKey, directoryOf, judgedById, keyOf, note, open, otherSide, person, remove, settle, sharedKey, syncDirectory, syncLog, tell, type Log, type Person, type Way } from '../src/lab/log-many/many'
import { adopt, recover, seenBy, seize, seizeControl, stored } from '../src/lab/log-many/recover'
import { side, type Wrong } from '../src/lab/log-many/side'

const WAYS: Way[] = ['a key per device', 'one shared key']
const [M, A, B, N] = ['device M', 'device A', 'device B', 'device N'] as [string, string, string, string]
const reversed = <T>(s: T[]): T[] => [...s].reverse()
const effectOf = (p: Person, i: number, id: string, wrong?: Wrong): string => judgedById(otherSide(p, i), wrong)[id] as string
const keysOf = (p: Person, i: number, wrong?: Wrong): string[] => side(otherSide(p, i), wrong).keys
const log = (p: Person, i: number): Log => p.logs[i] as Log

describe.each(WAYS)('the device that manages is lost, %s', (way) => {
  const shared = way === 'one shared key'
  const staying = (i: number, ...ds: string[]): string[] => shared ? [sharedKey(i, 1)] : ds.map((d) => deviceKey(i, d)).sort()

  test('a device that stays takes over with the secret: two entries in every log, and nobody is met again', () => {
    const p = person(way, [M, A, B], 300)
    const r = recover(p, { device: A, lost: [M] })
    expect(r.written).toEqual({ directory: shared ? 3 : 2, logs: 600 })
    expect(r.found.length).toBe(300)
    expect(r.missing).toEqual([])
    for (const i of [0, 150, 299]) {
      expect(keysOf(p, i)).toEqual(staying(i, A, B))
      expect(side(otherSide(p, i)).control).toEqual([`control:${i}:1:${A}`])
    }
  })
  test('after it every device that stays writes on, and the lost one does not', () => {
    const p = person(way, [M, A, B], 3)
    recover(p, { device: A, lost: [M] })
    // B has nothing of it yet
    const early = note(p, B, 0, 'not yet told')
    expect(effectOf(p, 0, early.id)).toBe(shared ? 'no effect: beside a change that drops its key' : 'in effect')
    syncLog(p, 0, A, B)
    expect(again(p, B, 0).map((e) => effectOf(p, 0, e.id))).toEqual(shared ? ['in effect'] : [])
    // B has the log, not the directory
    syncLog(p, 1, A, B)
    expect(effectOf(p, 1, note(p, B, 1, 'with the log').id)).toBe('in effect')
    expect(effectOf(p, 1, note(p, A, 1, 'the new manager').id)).toBe('in effect')
    // the lost device comes back and has all of it
    tell(p, 2, A, M)
    expect(effectOf(p, 2, note(p, M, 2, 'found in a drawer').id)).toBe('no effect: its key was not in use at this place')
  })
  test('the new manager removes a device as the old one did', () => {
    const p = person(way, [M, A, B], 4)
    recover(p, { device: A, lost: [M] })
    remove(p, B)
    expect(p.written.logs).toBe(4)
    for (const i of [0, 3]) expect(keysOf(p, i)).toEqual(shared ? [sharedKey(i, 2)] : [deviceKey(i, A)])
    tell(p, 0, A, B)
    expect(effectOf(p, 0, note(p, B, 0, 'told, and writing on').id)).toBe('no effect: its key was not in use at this place')
    expect(effectOf(p, 0, note(p, A, 0, 'alone now').id)).toBe('in effect')
  })
  test('the device that took over manages by its directory, and its removal of a device holds once all has reached all', () => {
    const p = person(way, [M, A, B], 2)
    expect(directoryOf(p.dir[A] as Replica).devices[A]?.caps).toEqual(['write'])
    recover(p, { device: A, lost: [M] })
    expect(directoryOf(p.dir[A] as Replica).devices[A]?.caps).toEqual(['write', 'manage'])
    remove(p, B)
    const dir = directoryOf(p.dir[A] as Replica)
    expect(dir.devices[B]?.removed).toBe(true)
    expect(dir.judged.filter((j) => j.kind === 'remove' || j.kind === 'set' || j.kind === 'admit').map((j) => j.effect).filter((x) => x !== 'in effect')).toEqual([])
    syncDirectory(p, A, B)
    syncDirectory(p, A, M)
    for (const i of [0, 1]) {
      tell(p, i, A, B)
      tell(p, i, A, M)
      expect(effectOf(p, i, note(p, B, i, 'told, and writing on').id)).toBe('no effect: its key was not in use at this place')
      expect(effectOf(p, i, note(p, M, i, 'the lost one').id)).toBe('no effect: its key was not in use at this place')
      expect(effectOf(p, i, note(p, A, i, 'alone now').id)).toBe('in effect')
      expect(keysOf(p, i)).toEqual(shared ? [sharedKey(i, 2)] : [deviceKey(i, A)])
    }
  })
  test('a log the device did not know of when it took over is out of its hands, until it turns up and is taken over too', () => {
    const p = person(way, [M, A, B, 'device C'], 2)
    const i = open(p, B)
    const hello = note(p, B, i, 'met on the road')
    const keys = keysOf(p, i)
    const r = recover(p, { device: A, lost: [M] })
    expect(r.found).toEqual([0, 1])
    expect(r.missing).toEqual([i])
    const sent = log(p, i).sent.length
    remove(p, 'device C')
    // nothing was written there, and the keys are as they were
    expect(p.written.logs).toBe(2)
    expect(log(p, i).sent.length).toBe(sent)
    expect(keysOf(p, i)).toEqual(keys)
    expect(side(otherSide(p, i)).control).toEqual([`control:${i}:${M}`])
    // B's directory reaches A: the log is listed now
    expect(syncDirectory(p, B, A)).toBe(true)
    expect(adopt(p)).toEqual({ changed: [i], written: 2 })
    expect(keysOf(p, i)).toEqual(shared ? [sharedKey(i, 2)] : [deviceKey(i, A), deviceKey(i, B)].sort())
    // (the manager took the log with the note in it: the change has the note before it)
    expect(effectOf(p, i, hello.id)).toBe('in effect')
    expect(effectOf(p, i, note(p, A, i, 'found it').id)).toBe('in effect')
    expect(adopt(p)).toEqual({ changed: [], written: 0 })
    remove(p, B)
    tell(p, i, A, B)
    expect(effectOf(p, i, note(p, B, i, 'told, and writing on').id)).toBe('no effect: its key was not in use at this place')
    expect(keysOf(p, i)).toEqual(shared ? [sharedKey(i, 3)] : [deviceKey(i, A)])
  })
  test('named as a limit: a log a device opened and listed beside its own removal is not in the directory; the entry is there without effect, and the removed device keeps its key in that log', () => {
    const p = person(way, [M, A, B], 1)
    const i = open(p, B)
    const hello = note(p, B, i, 'met on the road')
    const keys = keysOf(p, i)
    remove(p, B)
    expect(syncDirectory(p, B, M)).toBe(true)
    const dir = directoryOf(p.dir[M] as Replica)
    expect(dir.fallen.map((e) => [e.writer, e.kind, (e.body as { field: string, value: string }).field, (e.body as { value: string }).value])).toEqual([[B, 'set', `log:${i}`, log(p, i).id]])
    expect(settle(p)).toEqual({ changed: [], written: 0 })
    expect(adopt(p)).toEqual({ changed: [], written: 0 })
    expect(keysOf(p, i)).toEqual(keys)
    expect(effectOf(p, i, hello.id)).toBe('in effect')
    expect(effectOf(p, i, note(p, B, i, 'still writing here').id)).toBe('in effect')
  })
  test('wrong on purpose, no root key: nobody can take over, and the lost device stays in every log', () => {
    const p = person(way, [M, A, B], 2, 'no root key')
    const before = keysOf(p, 0)
    recover(p, { device: A, lost: [M] })
    const [control, keys] = log(p, 0).sent.slice(-2) as unknown as [{ id: string }, { id: string }]
    expect(effectOf(p, 0, control.id)).toBe('no effect: only the root key changes the control')
    expect(effectOf(p, 0, keys.id)).toBe('no effect: only the control key changes the keys')
    // the step that fails: after the recovery the lost device has no key in use
    expect(keysOf(p, 0)).toEqual(before)
    tell(p, 0, A, M)
    expect(effectOf(p, 0, note(p, M, 0, 'still here').id)).toBe('in effect')
  })
})

describe.each(WAYS)('the lost device is in other hands, %s', (way) => {
  const shared = way === 'one shared key'
  const staying = (i: number): string[] => shared ? [sharedKey(i, 1)] : [deviceKey(i, A), deviceKey(i, B)].sort()

  test('it changes the keys beside the recovery, with the control key it held: no effect, whatever arrives first', () => {
    const p = person(way, [M, A, B], 2)
    const old = log(p, 0).control
    recover(p, { device: A, lost: [M] })
    const grab = seize(p, M, 0, old)
    const later = note(p, M, 0, 'with a key of my own', grab.own)
    for (const o of [otherSide(p, 0), otherSide(p, 0, reversed)]) {
      const j = judgedById(o)
      expect(j[grab.change.id]).toBe('no effect: its control key was replaced')
      expect(j[later.id]).toBe('no effect: its key was not in use at this place')
      expect(side(o).keys).toEqual(staying(0))
    }
    expect(judgedById(otherSide(p, 0))).toEqual(judgedById(otherSide(p, 0, reversed)))
    // and once it has the recovery
    tell(p, 0, A, M)
    expect(effectOf(p, 0, seize(p, M, 0, old).change.id)).toBe('no effect: its control key was replaced')
  })
  test('it tries to replace the control key itself, with the control key it held or its key in use: no effect', () => {
    const p = person(way, [M, A, B], 1)
    const old = log(p, 0).control
    const byControl = seizeControl(p, M, 0, old)
    const byKey = seizeControl(p, M, 0, keyOf(p, M, 0))
    const grab = seize(p, M, 0, byControl.own)
    recover(p, { device: A, lost: [M] })
    for (const o of [otherSide(p, 0), otherSide(p, 0, reversed)]) {
      const j = judgedById(o)
      expect(j[byControl.change.id]).toBe('no effect: only the root key changes the control')
      expect(j[byKey.change.id]).toBe('no effect: only the root key changes the control')
      expect(j[grab.change.id]).toBe('no effect: only the control key changes the keys')
      expect(side(o).control).toEqual([`control:0:1:${A}`])
      expect(side(o).keys).toEqual(staying(0))
    }
  })
  test('it changed the keys before the recovery knew: that stands, and the recovery puts the keys right', () => {
    const p = person(way, [M, A, B], 2)
    const old = log(p, 0).control
    const grab = seize(p, M, 0, old)
    expect(keysOf(p, 0)).toEqual([grab.own])
    recover(p, { device: A, lost: [M] })
    expect(effectOf(p, 0, grab.change.id)).toBe('in effect')
    expect(keysOf(p, 0)).toEqual(staying(0))
    tell(p, 0, A, M)
    expect(effectOf(p, 0, note(p, M, 0, 'with a key of my own', grab.own).id)).toBe('no effect: its key was not in use at this place')
    syncLog(p, 0, A, B)
    expect(effectOf(p, 0, note(p, B, 0, 'writing on').id)).toBe('in effect')
    expect(effectOf(p, 0, note(p, A, 0, 'writing on too').id)).toBe('in effect')
  })
  test('wrong on purpose, beside a change of the control counts: the device in other hands stays for good', () => {
    const w: Wrong = 'beside a change of the control counts'
    const p = person(way, [M, A, B], 1)
    const old = log(p, 0).control
    recover(p, { device: A, lost: [M] })
    const grab = seize(p, M, 0, old)
    tell(p, 0, A, M)
    const later = note(p, M, 0, 'with a key of my own', grab.own)
    // the step that fails: what the lost device does with its old control key has no effect
    expect(effectOf(p, 0, grab.change.id, w)).toBe('in effect')
    expect(keysOf(p, 0, w)).toContain(grab.own)
    expect(effectOf(p, 0, later.id, w)).toBe('in effect')
    // and it can do so again whenever it likes: it writes beside the recovery as long as it wants to
    expect(effectOf(p, 0, later.id)).toBe('no effect: its key was not in use at this place')
  })
  test('a limit: a device that held the secret itself is not got rid of', () => {
    const p = person(way, [M, A, B], 1)
    recover(p, { device: A, lost: [M] })
    const up = seizeControl(p, M, 0)
    const grab = seize(p, M, 0, up.own)
    const later = note(p, M, 0, 'with a key of my own', grab.own)
    for (const o of [otherSide(p, 0), otherSide(p, 0, reversed)]) {
      const j = judgedById(o)
      expect(j[up.change.id]).toBe('in effect')
      expect(j[grab.change.id]).toBe('in effect')
      expect(j[later.id]).toBe('in effect')
      expect(side(o).control).toEqual([`control:0:1:${A}`, up.own].sort())
    }
  })
})

describe.each(WAYS)('all devices are lost, %s', (way) => {
  const shared = way === 'one shared key'
  const mine = (i: number): string[] => shared ? [sharedKey(i, 1)] : [deviceKey(i, N)]

  test('a new device goes on from what a store holds of the directory: every log found, two entries in each', () => {
    const p = person(way, [M, A, B], 300)
    const r = recover(p, { device: N, lost: [M, A, B], directory: stored(p, A) })
    expect(r.written).toEqual({ directory: shared ? 5 : 4, logs: 600 })
    expect(r.found.length).toBe(300)
    expect(r.missing).toEqual([])
    for (const i of [0, 150, 299]) expect(keysOf(p, i)).toEqual(mine(i))
    expect(keyOf(p, N, 7)).toBe(mine(7)[0])
    expect(effectOf(p, 7, note(p, N, 7, 'back again').id)).toBe('in effect')
    tell(p, 7, N, B)
    expect(effectOf(p, 7, note(p, B, 7, 'the old phone').id)).toBe('no effect: its key was not in use at this place')
  })
  test('a new device without a directory has nowhere to start', () => {
    const p = person(way, [M, A, B], 1)
    expect(() => recover(p, { device: N, lost: [M, A, B] })).toThrow('a new device needs a directory to start from')
  })
  test('the store is behind: a log opened since is not found, and nothing changes there', () => {
    const p = person(way, [M, A, B], 5)
    const held = stored(p, A)
    const i = open(p, B)
    const hello = note(p, B, i, 'met on the road')
    const keys = keysOf(p, i)
    const r = recover(p, { device: N, lost: [M, A, B], directory: held })
    expect(r.found).toEqual([0, 1, 2, 3, 4])
    expect(r.missing).toEqual([i])
    expect(log(p, i).at[N]).toBe(undefined)
    expect(effectOf(p, i, hello.id)).toBe('in effect')
    expect(keysOf(p, i)).toEqual(keys)
    expect(side(otherSide(p, i)).control).toEqual([`control:${i}:${M}`])
    expect(log(p, i).sent.length).toBe(1)
  })
  test('the store has the directory of the device that opened the log: it is found', () => {
    const p = person(way, [M, A, B], 5)
    const i = open(p, B)
    expect(syncDirectory(p, B, A)).toBe(true)
    const r = recover(p, { device: N, lost: [M, A, B], directory: stored(p, A) })
    expect(r.missing).toEqual([])
    expect(keysOf(p, i)).toEqual(mine(i))
    expect(effectOf(p, i, note(p, N, i, 'back again').id)).toBe('in effect')
  })
})

describe.each(WAYS)('around the recovery, %s', (way) => {
  const shared = way === 'one shared key'
  const count = (r: Replica): number => Object.keys(r.accepted).length
  test('a second recovery by the device that manages removes another device in the logs it holds: one entry in each, the control key as it was', () => {
    const p = person(way, [M, A, B], 3)
    recover(p, { device: B, lost: [M] })
    const control = side(otherSide(p, 0)).control
    const r = recover(p, { device: B, lost: [A] })
    expect(r.written).toEqual({ directory: shared ? 2 : 1, logs: 3 })
    expect(r.found).toEqual([0, 1, 2])
    expect(side(otherSide(p, 0)).control).toEqual(control)
    syncDirectory(p, B, A)
    for (const i of [0, 2]) {
      tell(p, i, B, A)
      expect(keysOf(p, i)).toEqual(shared ? [sharedKey(i, 2)] : [deviceKey(i, B)])
      expect(effectOf(p, i, note(p, A, i, 'told, and writing on').id)).toBe('no effect: its key was not in use at this place')
      expect(effectOf(p, i, note(p, B, i, 'alone now').id)).toBe('in effect')
    }
  })
  test('a recovery that changes nothing writes nothing, and finds every listed log', () => {
    const p = person(way, [M, A, B], 3)
    recover(p, { device: A, lost: [M] })
    const sent = p.logs.map((l) => l.sent.length)
    const dir = count(p.dir[A] as Replica)
    const r = recover(p, { device: A, lost: [] })
    expect(r).toEqual({ device: A, found: [0, 1, 2], missing: [], unresolved: [], written: { directory: 0, logs: 0 } })
    expect(p.logs.map((l) => l.sent.length)).toEqual(sent)
    expect(count(p.dir[A] as Replica)).toBe(dir)
  })
  test('a log that is listed late is brought in line by what stands in it, not by how far the directory has moved', () => {
    const p = person(way, [M, A, B], 1)
    const i = open(p, B)
    const first = keysOf(p, i)
    remove(p, A)
    // M does not know of the log: nothing there
    expect(keysOf(p, i)).toEqual(first)
    syncDirectory(p, B, M)
    remove(p, B)
    expect(keysOf(p, i)).toEqual(shared ? [sharedKey(i, 2)] : [deviceKey(i, M)])
    tell(p, i, M, A)
    tell(p, i, M, B)
    expect(effectOf(p, i, note(p, A, i, 'removed first').id)).toBe('no effect: its key was not in use at this place')
    expect(effectOf(p, i, note(p, B, i, 'removed second').id)).toBe('no effect: its key was not in use at this place')
    expect(effectOf(p, i, note(p, M, i, 'alone now').id)).toBe('in effect')
  })
  test('the manager brings a late log in line as soon as its directory lists it, without a removal and without the secret', () => {
    const p = person(way, [M, A, B], 1)
    const i = open(p, B)
    remove(p, A)
    expect(settle(p)).toEqual({ changed: [], written: 0 })
    syncDirectory(p, B, M)
    expect(settle(p)).toEqual({ changed: [i], written: 1 })
    expect(keysOf(p, i)).toEqual(shared ? [sharedKey(i, 1)] : [deviceKey(i, B), deviceKey(i, M)].sort())
    expect(settle(p)).toEqual({ changed: [], written: 0 })
  })
  test('what cannot be done is refused before anything is written: a ninth device, with a shared key', () => {
    const eight = [M, A, B, 'device D', 'device E', 'device F', 'device G', 'device H']
    const p = person(way, eight, 2)
    // (with a key per device nothing bounds the number: tests/log-bound.test.ts)
    if (!shared) { expect(recover(p, { device: N, lost: [], directory: stored(p, A) }).found).toEqual([0, 1]); return }
    const dirs = eight.map((d) => count(p.dir[d] as Replica))
    const sent = p.logs.map((l) => l.sent.length)
    expect(() => recover(p, { device: N, lost: [], directory: stored(p, A) })).toThrow('no more devices than that')
    expect(p.devices).toEqual(eight)
    expect(p.dir[N]).toBe(undefined)
    expect(p.manager).toBe(M)
    expect(eight.map((d) => count(p.dir[d] as Replica))).toEqual(dirs)
    expect(p.logs.map((l) => l.sent.length)).toEqual(sent)
    // in place of one of the eight it goes through
    expect(recover(p, { device: N, lost: [M], directory: stored(p, A) }).found).toEqual([0, 1])
    expect(directoryOf(p.dir[N] as Replica).devices[N]?.caps).toEqual(['write', 'manage'])
  })
  test('the managing moves to another device while the old one is there: one entry in every log', () => {
    const p = person(way, [M, A, B], 300)
    const old = log(p, 0).control
    const keys = keysOf(p, 0)
    const r = recover(p, { device: A, lost: [] })
    expect(r.written).toEqual({ directory: 2, logs: 300 })
    expect(keysOf(p, 0)).toEqual(keys)
    // the old manager writes on and manages no more, by the directory too
    expect(directoryOf(p.dir[A] as Replica).devices[M]?.caps).toEqual(['write'])
    expect(directoryOf(p.dir[A] as Replica).devices[A]?.caps).toEqual(['write', 'manage'])
    syncLog(p, 0, A, M)
    expect(effectOf(p, 0, note(p, M, 0, 'still a device').id)).toBe('in effect')
    expect(effectOf(p, 0, seize(p, M, 0, old).change.id)).toBe('no effect: its control key was replaced')
    remove(p, B)
    expect(keysOf(p, 1)).toEqual(way === 'one shared key' ? [sharedKey(1, 1)] : [deviceKey(1, A), deviceKey(1, M)].sort())
  })
  test('a log opened after the recovery has the new manager\'s control key, and the manager removes a device there too', () => {
    const p = person(way, [M, A, B], 1)
    recover(p, { device: A, lost: [M] })
    syncDirectory(p, A, B)
    const i = open(p, B)
    expect(side(otherSide(p, i)).control).toEqual([log(p, i).control])
    // (a key of the new manager, not one the lost device held)
    expect(log(p, i).control).toBe(`control:${i}:${A}`)
    syncDirectory(p, A, B)
    remove(p, B)
    expect(keysOf(p, i)).toEqual(way === 'one shared key' ? [sharedKey(i, 2)] : [deviceKey(i, A)])
  })
  test('no key the other side of one log sees comes again in another', () => {
    const p = person(way, [M, A, B], 4)
    remove(p, B)
    recover(p, { device: A, lost: [M] })
    for (let i = 0; i < 4; i++) for (let k = i + 1; k < 4; k++) expect(seenBy(p, i).filter((x) => seenBy(p, k).includes(x))).toEqual([])
    expect(seenBy(p, 0).length).toBeGreaterThan(4)
  })
  test('wrong on purpose, one root key for all logs: two of her logs have a key in common', () => {
    const p = person(way, [M, A, B], 2, 'one root key for all logs')
    recover(p, { device: A, lost: [M] })
    // the step that fails: nothing in common
    expect(seenBy(p, 0).filter((x) => seenBy(p, 1).includes(x))).toEqual([log(p, 0).root])
  })
})

describe('no key has two places in a log', () => {
  const start = (): Replica => replica(genesis('c', 'side', { control: 'c', root: 'r', keys: ['a', 'b'] }))
  const effect = (r: Replica, id: string): string => side(r).judged.find((j) => j.id === id)?.effect as string
  test('the root key makes no key in use a control key', () => {
    const r = start()
    const up = write(r, 'r', 'control', { drop: [], add: ['a'] })
    const grab = write(r, 'a', 'keys', { drop: ['b'], add: [] })
    expect(effect(r, up.id)).toBe('no effect: not the form of its kind')
    expect(effect(r, grab.id)).toBe('no effect: only the control key changes the keys')
    expect(side(r)).toMatchObject({ control: ['c'], keys: ['a', 'b'] })
  })
  test('a control key makes no control key a key in use, whichever of the two entries comes first', () => {
    const early = start()
    const added = write(early, 'r', 'control', { drop: [], add: ['c2'] })
    const use = write(early, 'c', 'keys', { drop: [], add: ['c2'] })
    expect(effect(early, added.id)).toBe('in effect')
    expect(effect(early, use.id)).toBe('no effect: not the form of its kind')
    const late = start()
    const first = write(late, 'c', 'keys', { drop: [], add: ['c2'] })
    expect(effect(late, first.id)).toBe('in effect')
    write(late, 'r', 'control', { drop: [], add: ['c2'] })
    expect(effect(late, first.id)).toBe('no effect: not the form of its kind')
    expect(side(late)).toMatchObject({ control: ['c', 'c2'], keys: ['a', 'b'] })
    for (const k of ['c', 'r']) { const x = start(); expect(effect(x, write(x, 'c', 'keys', { drop: [], add: [k] }).id)).toBe('no effect: not the form of its kind') }
  })
  test('a genesis that names one key in two places is no side', () => {
    for (const g of [{ control: 'c', root: 'r', keys: ['c'] }, { control: 'c', root: 'r', keys: ['r'] }, { control: 'c', root: 'c', keys: ['a'] }]) expect(() => side(replica(genesis('c', 'side', g)))).toThrow()
  })
})
