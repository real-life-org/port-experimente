// How many devices a person may have (src/lab/log-many). With a key per device nothing bounds the number: a change
// of the keys carries no sealed text, and what a step costs does not grow with the devices. With a shared key the
// change carries a fixed number of sealed texts, and that number is the bound.
import { describe, expect, test } from 'vitest'
import type { Replica } from '../src/lab/log-foundation/graph'
import { order } from '../src/lab/log-foundation/graph'
import { recover, stored } from '../src/lab/log-many/recover'
import { side } from '../src/lab/log-many/side'
import { SLOTS, admit, bring, judgedById, keyOf, note, otherSide, person, remove, settle, syncDirectory, syncLog, type Person } from '../src/lab/log-many/many'

const names = (n: number): string[] => Array.from({ length: n }, (_, k) => `device ${String(k).padStart(2, '0')}`)
/** (the note is written before the other side is asked: an argument, not an index of what is read) */
const effect = (p: Person, i: number, id: string): string | undefined => judgedById(otherSide(p, i))[id]
const size = (p: Person, i: number): number => order(otherSide(p, i)).reduce((sum, e) => sum + JSON.stringify(e.body).length, 0)

describe('a key per device: no bound on the devices', () => {
  const way = 'a key per device' as const
  test('twenty devices from the start, and three more admitted: each of them writes in every log, with effect', () => {
    const p = person(way, names(20), 3)
    for (const d of ['new 1', 'new 2', 'new 3']) admit(p, d)
    expect(settle(p)).toEqual({ changed: [0, 1, 2], written: 3 })
    const M = p.manager
    for (const d of p.devices) if (d !== M) { syncDirectory(p, M, d); for (const i of [0, 1, 2]) syncLog(p, i, M, d) }
    const said = p.devices.flatMap((d) => [0, 1, 2].map((i) => [i, note(p, d, i, `from ${d}`).id] as [number, string]))
    for (const [i, id] of said) expect(judgedById(otherSide(p, i))[id]).toBe('in effect')
    expect(said).toHaveLength(23 * 3)
    for (const i of [0, 1, 2]) expect(side(otherSide(p, i)).keys).toHaveLength(23)
  })
  test('what it costs to remove a device does not grow with the devices: one entry in the directory and one in every log, and the entry in the log names one key', () => {
    const cost = (n: number): { entries: Person['written'], bytes: number } => {
      const p = person(way, names(n), 2)
      const before = [size(p, 0), size(p, 1)]
      remove(p, p.devices[n - 1] as string)
      return { entries: { ...p.written }, bytes: size(p, 0) - (before[0] as number) + size(p, 1) - (before[1] as number) }
    }
    const [three, nine, forty] = [cost(3), cost(9), cost(40)]
    expect(three.entries).toEqual({ directory: 1, logs: 2 })
    expect(nine).toEqual(three)
    expect(forty).toEqual(three)
  })
  test('what it costs to admit a device does not grow with the devices either', () => {
    const cost = (n: number): Person['written'] => { const p = person(way, names(n), 2); admit(p, 'one more'); p.written.logs += settle(p).written; return { ...p.written } }
    expect([cost(3), cost(9), cost(40)]).toEqual(Array(3).fill({ directory: 1, logs: 2 }))
  })
  test('a device admitted as the twelfth, the manager gone after half of the logs: the others bring it in, and it writes in all of them', () => {
    const p = person(way, names(11), 20)
    const [M, B] = [p.manager, p.devices[1] as string]
    admit(p, 'the twelfth')
    const half = Array.from({ length: 10 }, (_, i) => i)
    expect(settle(p, { logs: half }).written).toBe(10)
    // the manager is gone for good; B has the directory with the admission
    syncDirectory(p, M, B)
    for (const i of half) syncLog(p, i, M, B)
    expect(bring(p, B)).toBe(10)
    for (let i = 0; i < 20; i++) syncLog(p, i, i < 10 ? M : B, 'the twelfth')
    const said = Array.from({ length: 20 }, (_, i) => note(p, 'the twelfth', i, 'here too').id)
    said.forEach((id, i) => expect(judgedById(otherSide(p, i))[id]).toBe('in effect'))
  })
  test('a removal among many: the removed device writes in no log any more, each of the others in every log', () => {
    const p = person(way, names(15), 2)
    const [M, gone] = [p.manager, p.devices[7] as string]
    remove(p, gone)
    for (const d of p.devices) if (d !== M && d !== gone) { syncDirectory(p, M, d); for (const i of [0, 1]) syncLog(p, i, M, d) }
    for (const i of [0, 1]) {
      expect(effect(p, i, note(p, gone, i, 'still here').id)).not.toBe('in effect')
      for (const d of p.devices) if (d !== gone) expect(effect(p, i, note(p, d, i, 'on').id)).toBe('in effect')
      expect(side(otherSide(p, i)).keys).toHaveLength(14)
    }
  })
  test('recovering with more devices than the shared key carries: the new device takes every log over, and the others go on', () => {
    const p = person(way, names(12), 2)
    const [M, B] = [p.manager, p.devices[1] as string]
    syncDirectory(p, M, B)
    const r = recover(p, { device: 'the new one', lost: [M], directory: stored(p, B) })
    expect([r.found.length, r.missing.length]).toEqual([2, 0])
    for (const i of [0, 1]) {
      syncLog(p, i, 'the new one', B)
      expect(effect(p, i, note(p, B, i, 'after').id)).toBe('in effect')
      expect(effect(p, i, note(p, M, i, 'lost and found by someone').id)).not.toBe('in effect')
      expect(side(otherSide(p, i)).keys).toContain(keyOf(p, 'the new one', i))
    }
  })
})

describe('one shared key: the sealed texts of a change are the bound', () => {
  const way = 'one shared key' as const
  test('no more devices than a change carries sealed texts: refused from the start, when one is admitted, and before anything is written', () => {
    expect(() => person(way, names(SLOTS + 1), 1)).toThrow('no more devices than that')
    const p = person(way, names(SLOTS), 1)
    const before = { entries: Object.keys((p.dir[p.manager] as Replica).accepted).length, devices: [...p.devices], written: { ...p.written } }
    expect(() => admit(p, 'a ninth')).toThrow('no more devices than that')
    expect({ entries: Object.keys((p.dir[p.manager] as Replica).accepted).length, devices: p.devices, written: p.written }).toEqual(before)
    remove(p, p.devices[SLOTS - 1] as string)
    admit(p, 'a ninth')
    remove(p, 'a ninth')
  })
  test('a change carries that many sealed texts with two devices and with eight: its size says nothing of their number', () => {
    const sealed = (n: number): number => { const p = person(way, names(n), 1); remove(p, p.devices[n - 1] as string); return (order(otherSide(p, 0)).find((e) => e.kind === 'keys') as { body: { sealed: string[] } }).body.sealed.length }
    expect([sealed(3), sealed(SLOTS)]).toEqual([SLOTS, SLOTS])
  })
})
