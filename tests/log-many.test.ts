// Removing a device when a person stands in many logs (src/lab/log-many). Both ways her devices may stand there
// go through the same steps; where they differ, the test says so.
import { describe, expect, test } from 'vitest'
import { order, take, write, type Replica } from '../src/lab/log-foundation/graph'
import { FOUNDER, again, judgedById, keyOf, note, otherSide, person, remove, syncDirectory, syncLog, tell, usurp, SLOTS, type Person, type Way } from '../src/lab/log-many/many'
import { shows, side, type Wrong } from '../src/lab/log-many/side'

const WAYS: Way[] = ['a key per device', 'one shared key']
const [A, B, C] = ['device A', 'device B', 'device C'] as [string, string, string]
const reversed = <T>(s: T[]): T[] => [...s].reverse()
const effectOf = (p: Person, i: number, id: string, wrong?: Wrong): string => judgedById(otherSide(p, i), wrong)[id] as string

describe.each(WAYS)('a device is removed, %s', (way) => {
  test('before the removal every device writes, and it is in effect', () => {
    const p = person(way, [A, B, C], 2)
    const ids = [A, B, C].map((d) => { const e = note(p, d, 0, `from ${d}`); syncLog(p, 0, d, A); syncLog(p, 0, A, B); syncLog(p, 0, A, C); return e.id })
    for (const id of ids) expect(effectOf(p, 0, id)).toBe('in effect')
  })
  test('the removal is one entry in every log, and one or two in the directory', () => {
    const p = person(way, [A, B, C], 300)
    remove(p, C)
    expect(p.written.logs).toBe(300)
    expect(p.written.directory).toBe(way === 'a key per device' ? 1 : 2)
    for (const i of [0, 150, 299]) expect(side(otherSide(p, i)).keys).toEqual(way === 'a key per device' ? [keyOf(p, A, i), keyOf(p, B, i)].sort() : [keyOf(p, A, i)])
  })
  test('what the removed device wrote before the removal stays; what it wrote beside it has no effect, whatever arrives first; what it writes after it has none', () => {
    const p = person(way, [A, B, C], 3)
    const before = note(p, C, 1, 'seen by the manager')
    syncLog(p, 1, C, A)
    const beside = note(p, C, 1, 'not yet told')
    remove(p, C)
    for (const o of [otherSide(p, 1), otherSide(p, 1, reversed)]) {
      expect(judgedById(o)[before.id]).toBe('in effect')
      expect(judgedById(o)[beside.id]).toBe('no effect: beside a change that drops its key')
    }
    tell(p, 2, A, C)
    const after = note(p, C, 2, 'told, and writing on')
    expect(effectOf(p, 2, after.id)).toBe('no effect: its key was not in use at this place')
    // it holds no key in use: it writes nothing again
    tell(p, 1, A, C)
    expect(again(p, C, 1)).toEqual([])
  })
  test('a removed device that never takes the removal writes without effect, as long as it likes', () => {
    const p = person(way, [A, B, C], 1)
    remove(p, C)
    const on = [1, 2, 3, 4, 5].map((n) => note(p, C, 0, `still here ${n}`))
    for (const o of [otherSide(p, 0), otherSide(p, 0, reversed)]) for (const e of on) expect(judgedById(o)[e.id]).toBe('no effect: beside a change that drops its key')
  })
  test('wrong on purpose, beside a change of the keys counts: a removed device that never takes the removal writes on for good', () => {
    const w: Wrong = 'beside a change of the keys counts'
    const p = person(way, [A, B, C], 1)
    remove(p, C)
    const on = [1, 2, 3, 4, 5].map((n) => note(p, C, 0, `still here ${n}`))
    // the step that fails: after the removal, what the removed device writes is not in effect
    for (const e of on) expect(effectOf(p, 0, e.id, w)).toBe('in effect (beside a change that drops its key)')
  })
  test('a device that stays and wrote beside the removal: with a key per device its notes count; with a shared key they fall, and it writes them again once it has the change', () => {
    const p = person(way, [A, B, C], 1)
    remove(p, C)
    const early = ['one', 'two', 'three'].map((t) => note(p, B, 0, t))
    const fell = way === 'one shared key'
    for (const e of early) expect(effectOf(p, 0, e.id)).toBe(fell ? 'no effect: beside a change that drops its key' : 'in effect')
    // the other side, while it has the notes and not yet the change, has them in effect: with a shared key it sees them fall
    const ids = early.map((e) => e.id)
    expect(Object.values(judgedById(otherSide(p, 0, (sent) => sent.filter((e) => ids.includes(e.id))))).filter((x) => x === 'in effect').length).toBe(4)
    // before it has the change it does not know, and writes nothing again
    expect(again(p, B, 0)).toEqual([])
    syncLog(p, 0, A, B)
    const anew = again(p, B, 0)
    expect(anew.length).toBe(fell ? 3 : 0)
    for (const e of anew) expect(effectOf(p, 0, e.id)).toBe('in effect')
    expect(again(p, B, 0)).toEqual([])
    // what the other side has in effect: each note once, in the order written
    for (const seq of [undefined, reversed]) {
      const o = otherSide(p, 0, seq)
      const inEffect = new Set(side(o).judged.filter((j) => j.kind === 'note' && j.effect === 'in effect').map((j) => j.id))
      expect(order(o).filter((e) => inEffect.has(e.id)).map((e) => (e.body as { text: string }).text)).toEqual(['one', 'two', 'three'])
    }
  })
  test('the removed device is not served the directory any more', () => {
    const p = person(way, [A, B, C], 1)
    const key = keyOf(p, C, 0)
    remove(p, C)
    syncDirectory(p, A, C)
    expect(keyOf(p, C, 0)).toBe(key)
    expect(Object.keys((p.dir[C] as { accepted: object }).accepted).length).toBeLessThan(Object.keys((p.dir[A] as { accepted: object }).accepted).length)
  })
  test('the removed device cannot change the keys: it holds no control key', () => {
    const p = person(way, [A, B, C], 1)
    const grab = usurp(p, C, 0)
    remove(p, C)
    tell(p, 0, A, C)
    const later = note(p, C, 0, 'with a key of my own', `key:0:own:${C}`)
    expect(effectOf(p, 0, grab.id)).toBe('no effect: only the control key changes the keys')
    expect(effectOf(p, 0, later.id)).toBe('no effect: its key was not in use at this place')
  })
  test('wrong on purpose, a key in use changes the keys: the removed device stays for good', () => {
    const w: Wrong = 'a key in use changes the keys'
    const p = person(way, [A, B, C], 1)
    const grab = usurp(p, C, 0)
    remove(p, C, w)
    tell(p, 0, A, C)
    const later = note(p, C, 0, 'with a key of my own', `key:0:own:${C}`)
    expect(effectOf(p, 0, grab.id, w)).toBe('in effect')
    // the step that fails: after the removal, what the removed device writes is not in effect
    expect(effectOf(p, 0, later.id, w)).toBe('in effect')
    expect(side(otherSide(p, 0), w).keys).toContain(`key:0:own:${C}`)
  })
  test('the other side comes to the same whatever arrives first', () => {
    const p = person(way, [A, B, C], 1)
    note(p, B, 0, 'one'); const beside = note(p, C, 0, 'two')
    remove(p, C)
    syncLog(p, 0, A, B); syncDirectory(p, A, B)
    note(p, B, 0, 'three')
    const one = otherSide(p, 0), other = otherSide(p, 0, reversed)
    expect(Object.keys(other.held)).toEqual([])
    expect(judgedById(other)).toEqual(judgedById(one))
    // wrong on purpose, by arrival: the two do not agree, and the entry beside the removal is where
    expect(judgedById(other, 'by arrival')).not.toEqual(judgedById(one, 'by arrival'))
    expect(judgedById(one, 'by arrival')[beside.id]).not.toBe(judgedById(other, 'by arrival')[beside.id])
  })
  test('a device that stays has the change in a log before the directory: it writes on, with the key the change carries for it', () => {
    const p = person(way, [A, B, C], 1)
    remove(p, C)
    syncLog(p, 0, A, B)
    const early = note(p, B, 0, 'the log came first')
    expect(effectOf(p, 0, early.id)).toBe('in effect')
    syncDirectory(p, A, B); syncLog(p, 0, A, B)
    expect(effectOf(p, 0, early.id)).toBe('in effect')
    expect(judgedById(p.logs[0]!.at[A] as Replica)[early.id]).toBe('in effect')
    expect(effectOf(p, 0, note(p, B, 0, 'the directory came').id)).toBe('in effect')
  })
  test('wrong on purpose, the change carries no key: with a shared key what the device writes then is lost for good', () => {
    const p = person(way, [A, B, C], 1, 'no sealed key')
    remove(p, C)
    syncLog(p, 0, A, B)
    // with a key of its own it writes on; with a shared key it has only the old one, after the change that dropped it
    const early = note(p, B, 0, 'the log came first')
    const lost = way === 'a key per device' ? 'in effect' : 'no effect: its key was not in use at this place'
    expect(effectOf(p, 0, early.id)).toBe(lost)
    syncDirectory(p, A, B); syncLog(p, 0, A, B)
    // everything has reached everyone: the early entry is judged as before; only what is written now counts
    expect(effectOf(p, 0, early.id)).toBe(lost)
    expect(judgedById(p.logs[0]!.at[A] as Replica)[early.id]).toBe(lost)
    expect(effectOf(p, 0, note(p, B, 0, 'the directory came').id)).toBe('in effect')
  })
  test('a device that stays has the directory before the change in a log: it writes with the key in use in its own replica, and with a shared key once more when the change has come', () => {
    const p = person(way, [A, B, C], 1)
    remove(p, C)
    syncDirectory(p, A, B)
    // with a shared key that is the old one: the entry stands beside the change, as any entry written apart does
    const early = note(p, B, 0, 'the directory came first')
    const beside = way === 'a key per device' ? 'in effect' : 'no effect: beside a change that drops its key'
    expect(effectOf(p, 0, early.id)).toBe(beside)
    syncLog(p, 0, A, B)
    expect(effectOf(p, 0, early.id)).toBe(beside)
    expect(judgedById(p.logs[0]!.at[A] as Replica)[early.id]).toBe(beside)
    expect(effectOf(p, 0, note(p, B, 0, 'the change came').id)).toBe('in effect')
    // and with a shared key it writes the early one again
    expect(again(p, B, 0).map((e) => effectOf(p, 0, e.id))).toEqual(way === 'a key per device' ? [] : ['in effect'])
  })
  test('wrong on purpose, the device writes with the newest key of its directory: with a shared key the entry is lost for good', () => {
    const p = person(way, [A, B, C], 1, 'by the directory')
    remove(p, C)
    syncDirectory(p, A, B)
    // the change that brings the new key in does not stand before the entry
    const early = note(p, B, 0, 'the directory came first')
    const lost = way === 'a key per device' ? 'in effect' : 'no effect: its key was not in use at this place'
    expect(effectOf(p, 0, early.id)).toBe(lost)
    syncLog(p, 0, A, B)
    expect(effectOf(p, 0, early.id)).toBe(lost)
    expect(judgedById(p.logs[0]!.at[A] as Replica)[early.id]).toBe(lost)
    expect(effectOf(p, 0, note(p, B, 0, 'the change came').id)).toBe('in effect')
  })
  test('what a change of the keys carries: as many sealed texts whatever the devices, none of them twice, none for the removed device', () => {
    const sealedOf = (p: Person, i: number): string[] | undefined => (order(otherSide(p, i)).find((e) => e.kind === 'keys') as { body: { sealed?: string[] } }).body.sealed
    const three = person(way, [A, B, C], 2), five = person(way, [A, B, C, 'device D', 'device E'], 2)
    remove(three, C); remove(five, C)
    if (way === 'a key per device') { expect(sealedOf(three, 0)).toBeUndefined(); return }
    expect([sealedOf(three, 0)!.length, sealedOf(five, 0)!.length]).toEqual([SLOTS, SLOTS])
    // nothing of one log's texts comes again in another log, or with other devices
    const all = [sealedOf(three, 0)!, sealedOf(three, 1)!, sealedOf(five, 0)!, sealedOf(five, 1)!].flat()
    expect(new Set(all).size).toBe(all.length)
    // the removed device has the change and holds no key that is in use: it writes with the old one
    const old = keyOf(three, C, 0)
    tell(three, 0, A, C)
    expect(keyOf(three, C, 0)).toBe(old)
    expect(side(otherSide(three, 0)).keys).not.toContain(old)
    // and a device that stays holds the new one from the change alone
    syncLog(three, 0, A, B)
    expect(side(otherSide(three, 0)).keys).toEqual([keyOf(three, B, 0)])
    expect(() => person(way, Array.from({ length: SLOTS + 1 }, (_, n) => `device ${n}`), 1)).toThrow(/no more devices/)
  })
  test('who gets the new key is read from the directory, not from a list handed in', () => {
    expect(() => person(way, [A, B, B, C], 1)).toThrow(/twice/)
    expect(() => person(way, [A, FOUNDER, C], 1)).toThrow(/founder/)
    // the list handed in is changed afterwards: B stays admitted in the directory and gets the new key all the same
    const list = [A, B, C]
    const p = person(way, list, 1)
    list.splice(1, 1)
    p.devices.splice(1, 1)
    remove(p, C)
    syncLog(p, 0, A, B)
    expect(effectOf(p, 0, note(p, B, 0, 'still here').id)).toBe('in effect')
  })
  test('an entry of kind keys without effect and without form stops nothing: the next note counts', () => {
    const p = person(way, [A, B, C], 1)
    const l = p.logs[0] as Person['logs'][number]
    const odd = write(l.at[A] as Replica, 'unknown', 'keys', null)
    l.sent.push(odd)
    expect(effectOf(p, 0, odd.id)).toBe('no effect: only the control key changes the keys')
    expect(effectOf(p, 0, note(p, A, 0, 'on').id)).toBe('in effect')
    // nor does a change without effect hand out a key: one of an unknown writer that carries a text for B
    remove(p, C)
    syncLog(p, 0, A, B)
    const key = keyOf(p, B, 0)
    l.sent.push(write(l.at[B] as Replica, 'unknown', 'keys', { drop: [key], add: ['key:0:from nobody'], sealed: ['whatever'] }))
    expect(keyOf(p, B, 0)).toBe(key)
    expect(effectOf(p, 0, note(p, B, 0, 'on').id)).toBe('in effect')
  })
  test('two changes of the keys beside each other are both in effect, whatever arrives first', () => {
    // (written by hand with the control key: two devices that manage, neither having seen the other)
    const p = person(way, [A, B, C], 1)
    const l = p.logs[0] as Person['logs'][number]
    const old = keyOf(p, A, 0)
    const one = write(l.at[A] as Replica, l.control, 'keys', { drop: [old], add: ['key:0:one'] })
    const two = write(l.at[B] as Replica, l.control, 'keys', { drop: [old], add: ['key:0:two'] })
    l.sent.push(one, two)
    // (with a key per device the two changes drop A's own key: past the gate, to see the rule alone)
    syncLog(p, 0, A, B, { open: true })
    const withOne = note(p, A, 0, 'on with one', 'key:0:one'), withTwo = note(p, A, 0, 'on with two', 'key:0:two'), withOld = note(p, A, 0, 'on with the old', old)
    for (const r of [otherSide(p, 0), otherSide(p, 0, reversed)]) {
      const j = judgedById(r)
      expect([j[one.id], j[two.id], j[withOne.id], j[withTwo.id]]).toEqual(['in effect', 'in effect', 'in effect', 'in effect'])
      expect(j[withOld.id]).toBe('no effect: its key was not in use at this place')
      expect(side(r).keys.filter((k) => k === old || k.endsWith(':one') || k.endsWith(':two'))).toEqual(['key:0:one', 'key:0:two'])
    }
    // both new keys are in use at once, and the log shows it; a later change that drops both does not take that back
    const l0 = p.logs[0] as Person['logs'][number]
    expect(shows(otherSide(p, 0)).keysAtOnce).toBe(way === 'a key per device' ? 4 : 2)
    syncLog(p, 0, A, B)
    const sent = l0.sent.length
    l0.sent.push(write(l0.at[A] as Replica, l0.control, 'keys', { drop: ['key:0:one', 'key:0:two'], add: ['key:0:three'] }))
    for (const r of [otherSide(p, 0), otherSide(p, 0, reversed)]) {
      expect(side(r).keys.filter((k) => k.endsWith(':one') || k.endsWith(':two') || k.endsWith(':three'))).toEqual(['key:0:three'])
      expect(shows(r).keysAtOnce).toBe(way === 'a key per device' ? 4 : 2)
    }
    l0.sent.length = sent
    // wrong on purpose, the first change has it: in one sequence that is one, in the other the other
    const w: Wrong = 'the first change has it'
    const first = judgedById(otherSide(p, 0), w), last = judgedById(otherSide(p, 0, reversed), w)
    expect([first[one.id], first[two.id]]).toEqual(['in effect', 'no effect: its key was changed already'])
    expect([last[one.id], last[two.id]]).toEqual(['no effect: its key was changed already', 'in effect'])
    expect(first[withTwo.id]).not.toBe(last[withTwo.id])
  })
  test('two keys were in use at once where a note has both changes before it, also after one is dropped again', () => {
    const p = person(way, [A, B, C], 1)
    const l = p.logs[0] as Person['logs'][number]
    const base = way === 'a key per device' ? 3 : 1
    const old = keyOf(p, A, 0)
    const toOne = write(l.at[A] as Replica, l.control, 'keys', { drop: [old], add: ['key:0:one'] })
    const toTwo = write(l.at[B] as Replica, l.control, 'keys', { drop: [old], add: ['key:0:two'] })
    // B drops its new key again, not knowing of the other change
    const back = write(l.at[B] as Replica, l.control, 'keys', { drop: ['key:0:two'], add: [] })
    // A has the other change, not yet its dropping, and writes a note with both changes before it
    expect(take(l.at[A] as Replica, toTwo)).toBe('accepted')
    const both = write(l.at[A] as Replica, 'key:0:one', 'note', { text: 'both before me' })
    expect(both.prev).toEqual([toOne.id, toTwo.id].sort())
    expect(shows(l.at[A] as Replica).keysAtOnce).toBe(base + 1)
    expect(take(l.at[A] as Replica, back)).toBe('accepted')
    // now one of them is in use, and the note still shows the place where both were
    expect(side(l.at[A] as Replica).keys.filter((k) => k.endsWith(':one') || k.endsWith(':two'))).toEqual(['key:0:one'])
    expect(shows(l.at[A] as Replica).keysAtOnce).toBe(base + 1)
    expect(shows(l.at[A] as Replica).moreThanOneDevice).toBe('yes')
  })
  test('what the other side sees of her devices', () => {
    const p = person(way, [A, B, C], 3)
    // log 0: one device writes; log 1: two write without having seen each other; log 2: a removal
    note(p, A, 0, 'alone'); note(p, A, 0, 'again')
    note(p, A, 1, 'here'); note(p, B, 1, 'and here')
    const quiet = shows(otherSide(p, 0)), atOnce = shows(otherSide(p, 1))
    if (way === 'a key per device') {
      expect(quiet).toEqual({ keysAtOnce: 3, sameKeyBeside: false, moreThanOneDevice: 'yes' })
      expect(atOnce.moreThanOneDevice).toBe('yes')
    } else {
      expect(quiet).toEqual({ keysAtOnce: 1, sameKeyBeside: false, moreThanOneDevice: 'undetermined' })
      // two devices that write at once show as one key writing beside itself
      expect(atOnce).toEqual({ keysAtOnce: 1, sameKeyBeside: true, moreThanOneDevice: 'yes' })
    }
    // two devices that write the same from the same state write one entry: nothing shows
    if (way === 'one shared key') {
      const q = person(way, [A, B, C], 1)
      const x = note(q, A, 0, 'ok'), y = note(q, B, 0, 'ok')
      expect(y.id).toBe(x.id)
      expect(shows(otherSide(q, 0))).toEqual({ keysAtOnce: 1, sameKeyBeside: false, moreThanOneDevice: 'undetermined' })
    }
    remove(p, C)
    const change = order(otherSide(p, 2)).find((e) => e.kind === 'keys') as { body: { drop: string[], add: string[] } }
    // a key per device: a key goes and none comes, a device was removed. A shared key: one goes and one comes
    expect([change.body.drop.length, change.body.add.length]).toEqual(way === 'a key per device' ? [1, 0] : [1, 1])
    expect(shows(otherSide(p, 2)).keysAtOnce).toBe(way === 'a key per device' ? 3 : 1)
  })
})
