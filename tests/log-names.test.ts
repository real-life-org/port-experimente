// What a device is called decides nothing (src/lab/log-many): one run over every operation, once with plain names
// and once with names that look like keys of a log, gives the same result.
import { describe, expect, test } from 'vitest'
import type { Replica } from '../src/lab/log-foundation/graph'
import { side } from '../src/lab/log-many/side'
import { recover, stored } from '../src/lab/log-many/recover'
import { admit, again, bring, deviceKey, keep, keyOf, listedAt, note, open, otherSide, person, remove, serves, settle, sharedKey, syncDirectory, syncLog, tell, type Person, type Way } from '../src/lab/log-many/many'

const WAYS: Way[] = ['a key per device', 'one shared key']
type Names = [string, string, string, string, string]
const PLAIN: Names = ['device A', 'device B', 'device C', 'device D', 'device E']
/** names that are, or were, the text of a key, a part of one, or of another writer of a log */
const LIKE_KEYS: Names[] = [
  ['epoch0', 'epoch1', 'epoch2', 'epoch3', 'epoch4'],
  ['epoch:0', 'epoch:1', 'epoch:2', 'epoch:3', 'epoch:4'],
  ['device:epoch:0', 'own:epoch:1', 'key:0:epoch:0', 'key:0:epoch:1', 'key:1:device:epoch:0'],
  ['control:0:epoch0', 'root:1:0', 'key:0:own:epoch0', '0', 'device:device:0'],
  // names every object has something under: a table by device name must not find what nobody put there
  ['constructor', '__proto__', 'toString', 'hasOwnProperty', 'valueOf']
]

/** every operation once: admit, bring, settle, note, remove, a log opened beside a removal and kept, the exchange
 *  with its gate, a note written again, and a recovery after the manager is lost */
function run (way: Way, [A, B, C, D, E]: Names): unknown {
  const out: unknown[] = []
  const p: Person = person(way, [A, B, C], 2)
  const everyone = (): string[] => p.devices
  const state = (): unknown => p.logs.map((l, i) => everyone().map((d) => {
    const r = l.at[d] as Replica | undefined
    if (r === undefined) return null
    const v = side(r)
    return { has: Object.keys(r.accepted).length, keys: v.keys.length, dropped: v.dropped.length, judged: v.judged.map((j) => j.effect + (j.note ?? '')).sort(), writes: v.keys.includes(keyOf(p, d, i)) }
  }))
  const gate = (): unknown => p.logs.map((_, i) => everyone().map((g) => everyone().map((t) => g === t || (p.logs[i]!.at[g] === undefined) ? null : serves(p, g, t, i))))
  const mark = (what: string, more?: unknown): void => { out.push([what, more, state(), gate(), everyone().map((d) => listedAt(p, d).size), { ...p.written }]) }

  for (const [i, d] of [[0, A], [0, B], [1, C]] as Array<[number, string]>) note(p, d, i, `first of ${everyone().indexOf(d)}`)
  for (const i of [0, 1]) { syncLog(p, i, A, B); syncLog(p, i, B, C); syncLog(p, i, A, B) }
  mark('written and exchanged')

  admit(p, D)
  syncDirectory(p, A, B)
  mark('admitted', [bring(p, B), settle(p)])
  for (const i of [0, 1]) { syncLog(p, i, B, D); syncLog(p, i, A, D); syncLog(p, i, A, B) }
  note(p, D, 0, 'the new device writes')
  syncLog(p, 0, D, A)
  mark('the new device is in')

  remove(p, C)
  const i = open(p, C)
  note(p, C, i, 'met on the road')
  const beside = note(p, C, 0, 'beside my removal')
  syncDirectory(p, C, B); syncLog(p, i, C, B); syncLog(p, 0, C, B)
  note(p, B, i, 'and I was there'); note(p, B, 0, 'beside it too')
  syncDirectory(p, A, B); syncDirectory(p, A, D)
  mark('removed, and a log opened beside it', side(p.logs[0]!.at[B] as Replica).judged.find((j) => j.id === beside.id)?.effect)

  for (const l of [0, 1, i]) { syncLog(p, l, B, C); syncLog(p, l, A, B); syncLog(p, l, B, D) }
  mark('exchanged past the gate', [keep(p, B, i), keep(p, B, i)])
  syncDirectory(p, A, B)
  mark('kept and settled', settle(p))
  for (const l of [0, 1, i]) { syncLog(p, l, A, B); syncLog(p, l, B, D); tell(p, l, B, C) }
  mark('written again', [again(p, B, 0).length, again(p, B, i).length, again(p, C, 0).length])
  for (const l of [0, 1, i]) syncLog(p, l, A, B)

  const r = recover(p, { device: E, lost: [A], directory: stored(p, B) })
  mark('recovered on a new device', [r.found.length, r.missing.length, r.written])
  syncDirectory(p, E, B); syncDirectory(p, E, D)
  for (const l of [0, 1, i]) { syncLog(p, l, E, B); syncLog(p, l, B, D) }
  note(p, B, 1, 'after the recovery'); note(p, D, i, 'and here')
  for (const l of [0, 1, i]) { syncLog(p, l, B, D); syncLog(p, l, B, E) }
  mark('on with the new manager', p.logs.map((_, l) => side(otherSide(p, l)).judged.map((j) => j.effect + (j.note ?? '')).sort()))
  return out
}

describe.each(WAYS)('what a device is called decides nothing, %s', (way) => {
  test.each(LIKE_KEYS)('devices called %s, %s, %s, %s, %s: every operation gives what plain names give', (...names) => {
    expect(run(way, names as Names)).toEqual(run(way, PLAIN))
  })
  test('the run does something at every step (else the comparison holds for nothing)', () => {
    const steps = run(way, PLAIN) as Array<[string, unknown, unknown, unknown, unknown, unknown]>
    expect(steps.map((s) => s[0])).toHaveLength(9)
    for (let n = 1; n < steps.length; n++) expect(JSON.stringify(steps[n]!.slice(2))).not.toBe(JSON.stringify(steps[n - 1]!.slice(2)))
  })
})

test('the key of a device and a shared key have no text in common, whatever the device is called', () => {
  const shared = new Set([0, 1, 2, 3].flatMap((i) => [0, 1, 2, 3].map((e) => sharedKey(i, e))))
  for (const names of [PLAIN, ...LIKE_KEYS]) for (const d of names) for (const i of [0, 1, 2, 3]) expect(shared.has(deviceKey(i, d))).toBe(false)
})
