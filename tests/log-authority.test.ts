// A log gets a root key that does not come from the secret of its first one (src/lab/log-many/AUTHORITY.md).
import { describe, expect, test } from 'vitest'
import { copy, genesis, order, replica, take, write, type Replica } from '../src/lab/log-foundation/graph'
import { side } from '../src/lab/log-many/side'
import { authority, carried, commit, continued, hers, rid, rootAt, type Rule } from '../src/lab/log-many/authority'

const RULES: Rule[] = ['both stand', 'the first in the order', 'the last in the order', 'the first taken in']
/** the keys who has the old secret can use: the root key made from it, and a device's key */
const OLD = ['r', 'a']
const start = (next?: string): Replica => replica(genesis('c', 'side', next === undefined ? { control: 'c', root: 'r', keys: ['a', 'b'] } : { control: 'c', root: 'r', keys: ['a', 'b'], next }))
/** all one replica has reaches the other, in the order it stands there */
const hand = (to: Replica, from: Replica): void => { for (const e of order(from)) take(to, e) }
const meet = (x: Replica, y: Replica): void => { hand(x, y); hand(y, x) }
/** a log with three notes, and a copy of it as someone else holds it from then on */
function begun (next?: string): { mine: Replica, theirs: Replica } {
  const mine = start(next)
  for (const t of ['one', 'two', 'three']) write(mine, 'a', 'note', { text: t })
  return { mine, theirs: copy(mine) }
}

describe('a change written in the log, on the word of the root key', () => {
  test('nobody writes beside it: under each of the four rules the new key is root and the old one no more. What the old key wrote before the change was written by the root, what it writes after it or beside it was not', () => {
    for (const rule of RULES) {
      const { mine } = begun()
      const early = copy(mine)
      const before = write(mine, 'r', 'control', { drop: [], add: ['c2'] })
      const change = write(mine, 'r', 'root', { to: 'n' })
      const after = write(mine, 'r', 'control', { drop: [], add: ['c3'] })
      const beside = write(early, 'r', 'control', { drop: [], add: ['c4'] })
      write(early, 'n', 'root', { to: 'm' })                     // (the new key, on a state where it is not root yet)
      hand(mine, early)
      expect(authority(mine, rule), rule).toEqual({ roots: ['n'], changes: [change.id], was: ['r'], contested: false })
      expect([before.id, after.id, beside.id].map((id) => rootAt(mine, rule, id)), rule).toEqual([true, false, false])
      expect(rootAt(mine, rule, write(mine, 'n', 'control', { drop: [], add: ['c5'] }).id), rule).toBe(true)
      // (a key that was root does not come back)
      write(mine, 'n', 'root', { to: 'r' })
      expect(authority(mine, rule).roots, rule).toEqual(['n'])
      expect(rid([mine], rule, OLD), rule).toBe('yes')
    }
  })

  test('who has the old secret writes a change of its own, later, on a state from before the owner\'s: under none of the four rules is the old secret rid of. Both stand: its key is root beside the owner\'s. The first in the order: its entry stands lower in the log and has it, the owner\'s change is undone. The last in the order: it writes on until its entry stands higher. The first taken in: every replica keeps to what reached it first, and no entry brings two replicas to say the same', () => {
    const made = (): { mine: Replica, theirs: Replica, change: string, other: string } => {
      const { mine } = begun()
      const theirs = replica(mine.accepted[mine.log]!)          // (the state it writes on: the genesis alone)
      const change = write(mine, 'r', 'root', { to: 'n' }).id
      const other = write(theirs, 'r', 'root', { to: 'x' }).id
      return { mine, theirs, change, other }
    }
    {
      const w = made(); meet(w.mine, w.theirs)
      expect(authority(w.mine, 'both stand')).toEqual({ roots: ['n', 'x'], changes: [w.other, w.change], was: ['r'], contested: false })
      expect(rid([w.mine, w.theirs], 'both stand', [...OLD, 'x'])).toBe('no')
    }
    {
      const w = made(); meet(w.mine, w.theirs)
      expect(authority(w.mine, 'the first in the order')).toEqual({ roots: ['x'], changes: [w.other], was: ['r'], contested: false })
      expect(rid([w.mine, w.theirs], 'the first in the order', [...OLD, 'x'])).toBe('no')
    }
    {
      const w = made(); meet(w.mine, w.theirs)
      // (as it stands the owner's is the last; and the old secret can always write a later one)
      expect(rid([w.mine, w.theirs], 'the last in the order', [...OLD, 'x', 'y'])).toBe('yes')
      const late = replica(w.mine.accepted[w.mine.log]!)
      for (let i = 0; i < 6; i++) write(late, 'a', 'note', { text: `pad ${i}` })
      const y = write(late, 'r', 'root', { to: 'y' }).id
      meet(w.mine, late); hand(w.theirs, w.mine)
      expect(authority(w.mine, 'the last in the order')).toEqual({ roots: ['y'], changes: [y], was: ['r'], contested: false })
      expect(rid([w.mine, w.theirs], 'the last in the order', [...OLD, 'x', 'y'])).toBe('no')
    }
    {
      const w = made(); meet(w.mine, w.theirs)
      expect([authority(w.mine, 'the first taken in').roots, authority(w.theirs, 'the first taken in').roots]).toEqual([['n'], ['x']])
      expect(rid([w.mine, w.theirs], 'the first taken in', [...OLD, 'x'])).toBe('undetermined')
      // (a device that starts from what the other one holds takes its order over; one that is handed the entries
      // in the log's order gets the lower one first, which is the old secret's)
      const fresh = replica(w.mine.accepted[w.mine.log]!); hand(fresh, w.mine)
      expect(authority(fresh, 'the first taken in').roots).toEqual(['x'])
      expect(authority(copy(w.mine), 'the first taken in').roots).toEqual(['n'])
    }
  })

  test('one after the other is not beside: the old root key writes a second change that has the first before it. Its place was taken where it wrote, and under each of the four rules only the first change counts', () => {
    for (const rule of RULES) {
      const { mine } = begun()
      const change = write(mine, 'r', 'root', { to: 'n' }).id
      write(mine, 'a', 'note', { text: 'between' })
      write(mine, 'r', 'root', { to: 'x' })
      expect(authority(mine, rule), rule).toEqual({ roots: ['n'], changes: [change], was: ['r'], contested: false })
    }
  })
})

describe('one reading, whatever the shape of the log', () => {
  /** small logs written by chance: three replicas write root changes, notes and committed changes apart and meet */
  function byChance (seed: number, next?: string): Replica[] {
    let x = seed * 2654435761 % 4294967296
    const rnd = (n: number): number => { x = (x * 1664525 + 1013904223) % 4294967296; return Math.floor(x / 4294967296 * n) }
    const rs = [start(next), start(next), start(next)]
    const keys = ['r', 'n', 'x', 'z', 'n2']
    for (let step = 0; step < 14; step++) {
      const r = rs[rnd(3)]!
      const k = keys[rnd(keys.length)]!, to = keys[rnd(keys.length)]!
      const what = rnd(4)
      try {
        if (what === 0) meet(r, rs[rnd(3)]!)
        else if (what === 1) write(r, 'a', 'note', { text: `s${step}` })
        else if (next === undefined) write(r, k, 'root', { to })
        else write(r, to, 'root', rnd(2) ? { to, next: commit(keys[rnd(keys.length)]!) } : { to })
      } catch { /* the same entry twice */ }
    }
    return rs
  }
  test('over 300 logs written by chance and every way: no key is root and was root at once, unless the log is contested; who is root does not depend on the order in which the entries arrive (but for the first taken in, which is that order); and an entry written at the end by a key is the root\'s exactly if the key is among the roots', () => {
    let seen = 0
    for (let seed = 1; seed <= 300; seed++) {
      for (const way of [...RULES, 'committed'] as const) {
        const rs = byChance(seed, way === 'committed' ? commit('n') : undefined)
        const whole = copy(rs[0]!); hand(whole, rs[1]!); hand(whole, rs[2]!)
        const other = copy(rs[2]!); hand(other, rs[1]!); hand(other, rs[0]!)
        const a = authority(whole, way)
        if (!a.contested) expect(a.roots.filter((k) => a.was.includes(k)), `${seed} ${way}`).toEqual([])
        expect(a.roots.length, `${seed} ${way}`).toBeGreaterThan(0)
        // (committed, a place has one change that fits it unless the log is contested: then there is one root)
        if (way === 'committed' && !a.contested) expect(a.roots.length, `${seed} ${way}`).toBe(1)
        if (way !== 'the first taken in') expect(authority(other, way), `${seed} ${way}`).toEqual(a)
        if (a.changes.length > 1) seen++
        for (const k of ['r', 'n', 'x', 'z', 'n2']) {
          const end = copy(whole)
          expect(rootAt(end, way, write(end, k, 'control', { drop: [], add: ['c9'] }).id), `${seed} ${way} ${k}`).toBe(a.roots.includes(k))
        }
      }
    }
    expect(seen).toBeGreaterThan(200)
  }, 120_000)

  test('a chain of four changes, one after the other: the last key is root, under every rule, and committed', () => {
    for (const rule of RULES) {
      const { mine } = begun()
      for (const [k, to] of [['r', 'n'], ['n', 'z'], ['z', 'q'], ['q', 'p']] as const) write(mine, k, 'root', { to })
      expect([authority(mine, rule).roots, authority(mine, rule).was], rule).toEqual([['p'], ['n', 'q', 'r', 'z']])
    }
    const { mine } = begun(commit('n'))
    for (const [to, next] of [['n', 'z'], ['z', 'q'], ['q', 'p'], ['p', 'o']] as const) write(mine, to, 'root', { to, next: commit(next) })
    expect([authority(mine, 'committed').roots, authority(mine, 'committed').was]).toEqual([['p'], ['n', 'q', 'r', 'z']])
  })

  test('a change of a root key to itself changes nothing, for the key of the genesis and for a key a change made root: the key is root still, nothing more was root, and what it writes afterwards is the root\'s', () => {
    for (const rule of RULES) {
      const { mine } = begun()
      write(mine, 'r', 'root', { to: 'r' })
      expect(authority(mine, rule), rule).toEqual({ roots: ['r'], changes: [], was: [], contested: false })
      const change = write(mine, 'r', 'root', { to: 'n' }).id
      write(mine, 'n', 'root', { to: 'n' })
      expect(authority(mine, rule), rule).toEqual({ roots: ['n'], changes: [change], was: ['r'], contested: false })
      expect(rootAt(mine, rule, write(mine, 'n', 'control', { drop: [], add: ['c6'] }).id), rule).toBe(true)
    }
  })

  test('named as a limit of both stand: three devices change apart, `r → n → x → z`, `r → x → z → n` and `r → z → n → x`. Each alone ends at one key. Together the same changes made on different branches follow each other in a circle that nothing leaves; then every key of the circle is root, in every order of arrival, there is no log without a root, and who holds these keys is not rid of', () => {
    const lines = [['r', 'n', 'x', 'z'], ['r', 'x', 'z', 'n'], ['r', 'z', 'n', 'x']]
    const made = lines.map((line, i) => { const r = start(); write(r, 'a', 'note', { text: `branch ${i}` }); for (let k = 0; k + 1 < line.length; k++) write(r, line[k]!, 'root', { to: line[k + 1]! }); return r })
    expect(made.map((r) => authority(r, 'both stand').roots)).toEqual([['z'], ['n'], ['x']])
    for (const o of [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]]) {
      const whole = start(); for (const i of o) hand(whole, made[i]!)
      const a = authority(whole, 'both stand')
      expect([a.roots, a.was, a.changes.length, a.contested], o.join()).toEqual([['n', 'x', 'z'], ['r'], 9, false])
      expect(rid([whole], 'both stand', ['r', 'n', 'x', 'z']), o.join()).toBe('no')
      expect(['r', 'n', 'x', 'z'].map((k) => { const end = copy(whole); return rootAt(end, 'both stand', write(end, k, 'control', { drop: [], add: ['c9'] }).id) }), o.join()).toEqual([false, true, true, true])
    }
    // (a circle that a change leads out of is no end: one device goes on from `z` to `q`, and only `q` is root)
    const on = copy(made[0]!); write(on, 'z', 'root', { to: 'q' })
    const whole = start(); for (const r of [made[1]!, on, made[2]!]) hand(whole, r)
    expect([authority(whole, 'both stand').roots, authority(whole, 'both stand').was]).toEqual([['q'], ['n', 'r', 'x', 'z']])
  })

  test('two different changes are two, whatever the keys are called: `r → p → a|a` on one branch and `r → p|a|a → a → q` on another, both stand. The first branch ends at its own key, which stays root beside `q`, and who holds it is not rid of; the same with names that have no such sign in them', () => {
    for (const [one, two, end] of [['p', 'p|a|a', 'a|a'], ['p', 'p-a-a', 'a-a']] as const) {
      const { mine, theirs } = begun()
      write(mine, 'r', 'root', { to: one }); write(mine, one, 'root', { to: end })
      write(theirs, 'r', 'root', { to: two }); write(theirs, two, 'root', { to: 'a' }); write(theirs, 'a', 'root', { to: 'q' })
      meet(mine, theirs)
      expect(authority(mine, 'both stand').roots, end).toEqual([end, 'q'].sort())
      const last = copy(mine)
      expect(rootAt(last, 'both stand', write(last, end, 'control', { drop: [], add: ['c9'] }).id), end).toBe(true)
      expect(rid([mine, theirs], 'both stand', ['r', end]), end).toBe('no')
    }
  })

  test('two branches lead to one key (`r → n → z` and, apart, `r → x → z`), both stand: only `z` is root, in whichever order the branches are written and arrive, and what `x` or `n` writes afterwards is not the root\'s', () => {
    for (const swap of [false, true]) {
      const { mine, theirs } = begun()
      const [p, q] = swap ? [theirs, mine] : [mine, theirs]
      write(p, 'r', 'root', { to: 'n' }); write(p, 'n', 'root', { to: 'z' })
      write(q, 'a', 'note', { text: 'apart' }); write(q, 'r', 'root', { to: 'x' }); write(q, 'x', 'root', { to: 'z' })
      meet(mine, theirs)
      for (const r of [mine, theirs]) {
        expect(authority(r, 'both stand').roots).toEqual(['z'])
        expect(authority(r, 'both stand').was).toEqual(['n', 'r', 'x'])
        expect(['x', 'n', 'z'].map((k) => { const end = copy(r); return rootAt(end, 'both stand', write(end, k, 'note', { text: 'later' }).id) })).toEqual([false, false, true])
      }
    }
  })

  test('named as a limit of both stand: two different changes make one key root apart (`n → z` and `x → z`), and the key hands on where it knows of one of them only (`z → q`). The other change made it root beside that, and nothing follows it: `z` is root still, beside `q`. Only an entry that is the same change is read together with another', () => {
    const { mine, theirs } = begun()
    write(mine, 'r', 'root', { to: 'n' }); write(mine, 'n', 'root', { to: 'z' }); write(mine, 'z', 'root', { to: 'q' })
    write(theirs, 'r', 'root', { to: 'x' }); write(theirs, 'x', 'root', { to: 'z' })
    meet(mine, theirs)
    for (const r of [mine, theirs]) expect([authority(r, 'both stand').roots, authority(r, 'both stand').was]).toEqual([['q', 'z'], ['n', 'r', 'x']])
  })
})

describe('a change the genesis has committed to', () => {
  test('the genesis names the digest of the next root key, and that key comes from nothing the old secret gives: only the entry written with it counts. Who has the old secret writes with every key it has, before the owner\'s change, beside it and after it: nothing of it counts, on every replica and in whatever order it arrives. The old secret is rid of', () => {
    const { mine, theirs } = begun(commit('n'))
    const tries: string[] = []
    for (const k of [...OLD, 'x']) for (const to of ['x', 'r', 'n', k]) { try { tries.push(write(theirs, k, 'root', { to, next: commit('z') }).id) } catch { /* the same entry twice */ } }
    // (until the owner changes, the old key is root, and nobody else can change it)
    expect(authority(theirs, 'committed')).toEqual({ roots: ['r'], changes: [], was: [], contested: false })
    expect(rid([theirs], 'committed', [...OLD, 'x'])).toBe('no')
    const change = write(mine, 'n', 'root', { to: 'n', next: commit('n2') }).id
    const fresh = replica(mine.accepted[mine.log]!); hand(fresh, theirs); hand(fresh, mine)
    meet(mine, theirs)
    // (after the change the new key is known by its name; who has it not still cannot write with it)
    for (const k of [...OLD, 'x']) for (const to of ['x', 'n']) tries.push(write(theirs, k, 'root', { to, next: commit('z') }).id)
    const late = write(theirs, 'r', 'control', { drop: [], add: ['c9'] }).id
    hand(mine, theirs); hand(fresh, theirs)
    for (const r of [mine, theirs, fresh]) {
      expect(authority(r, 'committed')).toEqual({ roots: ['n'], changes: [change], was: ['r'], contested: false })
      expect(tries.concat(late).map((id) => rootAt(r, 'committed', id)).some((x) => x)).toBe(false)
    }
    expect(rid([mine, theirs, fresh], 'committed', [...OLD, 'x'])).toBe('yes')
    // (`undetermined` is said of the replicas as they stand: one that is behind says so until the change reaches it)
    const behind = replica(mine.accepted[mine.log]!)
    expect(rid([mine, behind], 'committed', [...OLD, 'x'])).toBe('undetermined')
    hand(behind, mine)
    expect(rid([mine, behind], 'committed', [...OLD, 'x'])).toBe('yes')
    // (and the next change is the next committed key's)
    const second = write(mine, 'n2', 'root', { to: 'n2' }).id
    expect(authority(mine, 'committed')).toEqual({ roots: ['n2'], changes: [change, second], was: ['n', 'r'], contested: false })
  })

  test('two devices make the same committed change apart, on different states: the two entries name one key and commit to the same next, so they are one change and nothing is contested. One change that follows either entry follows the change: after it only the next key is root and what the key before it writes is not the root\'s, whether the devices met before the next change was written or only after it', () => {
    for (const metBefore of [true, false]) {
      const { mine, theirs } = begun(commit('n'))
      write(theirs, 'b', 'note', { text: 'apart' })
      const one = write(mine, 'n', 'root', { to: 'n', next: commit('n2') }).id
      const two = write(theirs, 'n', 'root', { to: 'n', next: commit('n2') }).id
      expect(one).not.toBe(two)
      if (metBefore) {
        meet(mine, theirs)
        expect(authority(mine, 'committed')).toEqual({ roots: ['n'], changes: [one, two].sort(), was: ['r'], contested: false })
      }
      const second = write(mine, 'n2', 'root', { to: 'n2' }).id
      meet(mine, theirs)
      for (const r of [mine, theirs]) {
        const a = authority(r, 'committed')
        expect({ ...a, changes: [...a.changes].sort() }, String(metBefore)).toEqual({ roots: ['n2'], changes: [one, two, second].sort(), was: ['n', 'r'], contested: false })
        const end = copy(r)
        expect([write(end, 'n', 'control', { drop: [], add: ['c7'] }).id, write(end, 'n2', 'control', { drop: [], add: ['c8'] }).id].map((id) => rootAt(end, 'committed', id)), String(metBefore)).toEqual([false, true])
      }
      expect(rid([mine, theirs], 'committed', [...OLD, 'n']), String(metBefore)).toBe('yes')
    }
  })

  test('the same on the word of the root key: two devices write `r → n` apart, one of them goes on to `n → z`, and they meet only then. Under every rule only `z` is root', () => {
    for (const rule of RULES) {
      const { mine, theirs } = begun()
      write(theirs, 'b', 'note', { text: 'apart' })
      write(mine, 'r', 'root', { to: 'n' }); write(theirs, 'r', 'root', { to: 'n' })
      write(mine, 'n', 'root', { to: 'z' })
      meet(mine, theirs)
      for (const r of [mine, theirs]) {
        expect([authority(r, rule).roots, authority(r, rule).was], rule).toEqual([['z'], ['n', 'r']])
        const end = copy(r)
        expect(rootAt(end, rule, write(end, 'n', 'control', { drop: [], add: ['c7'] }).id), rule).toBe(false)
      }
    }
  })

  test('no circle where the genesis commits: three devices try the three lines apart. The place of the genesis is fitted by one key only, so every line begins with `n`; lines that commit to different next keys make the log contested, and that is said. A line that commits back to a key that was root (`n → x → z`, then to `n` again) ends there: the key does not come back, and one root stands', () => {
    const lines = [['n', 'x', 'z', 'n'], ['n', 'z', 'x', 'n'], ['n', 'x', 'z', 'n']]
    const made = lines.map((line, i) => { const r = start(commit('n')); write(r, 'a', 'note', { text: `branch ${i}` }); for (let k = 0; k + 1 < line.length; k++) write(r, line[k]!, 'root', { to: line[k]!, next: commit(line[k + 1]!) }); write(r, 'n', 'root', { to: 'n', next: commit('q') }); return r })
    expect(made.map((r) => authority(r, 'committed')).map((a) => [a.roots, a.contested])).toEqual([[['z'], false], [['x'], false], [['z'], false]])
    // (the same line on two devices is one line)
    const same = start(commit('n')); hand(same, made[0]!); hand(same, made[2]!)
    expect([authority(same, 'committed').roots, authority(same, 'committed').contested]).toEqual([['z'], false])
    // (two different lines: contested, never without a root, never rid of)
    for (const o of [[0, 1, 2], [1, 0, 2], [2, 1, 0]]) {
      const whole = start(commit('n')); for (const i of o) hand(whole, made[i]!)
      const a = authority(whole, 'committed')
      expect([a.contested, a.roots.length > 0], o.join()).toEqual([true, true])
      expect(rid([whole], 'committed', []), o.join()).toBe('no')
    }
  })

  test('named as a limit: the key the genesis commits to is made from the old secret too, as every key of a person is while one secret lies on every device. Then who has the old secret has that key: it changes beside the owner and commits to a key of its own, and the log is contested; or it changes first. The commitment alone gives nothing', () => {
    const held = [...OLD, 'n', 'x']
    const { mine, theirs } = begun(commit('n'))
    write(mine, 'n', 'root', { to: 'n', next: commit('n2') })
    write(theirs, 'n', 'root', { to: 'n', next: commit('x') })
    meet(mine, theirs)
    expect(authority(mine, 'committed').contested).toBe(true)
    expect(rid([mine, theirs], 'committed', held)).toBe('no')
    const first = begun(commit('n'))
    write(first.theirs, 'n', 'root', { to: 'n', next: commit('x') })
    write(first.theirs, 'x', 'root', { to: 'x' })
    hand(first.mine, first.theirs)
    expect(authority(first.mine, 'committed').roots).toEqual(['x'])
  })

  test('a log whose genesis commits to nothing gets no commitment later: no entry counts as a change, and a commitment written on the word of the old root key is a change on its word, with all that was shown of those', () => {
    const { mine } = begun()
    write(mine, 'r', 'root', { to: 'r', next: commit('n') })
    write(mine, 'n', 'root', { to: 'n' })
    expect(authority(mine, 'committed')).toEqual({ roots: ['r'], changes: [], was: [], contested: false })
  })
})

describe('the log goes on in a new log', () => {
  test('the new genesis names the old log and the heads it goes on from, and a root key of a new secret. All that stood up to these heads is carried, each entry with the id it has; nothing is written again. What who has the old secret writes in the old log afterwards is not carried, and in the new log none of its keys is root. A device that has not all of the old log up to the heads says nothing yet', () => {
    const { mine, theirs } = begun()
    const upTo = order(mine).map((e) => e.id)
    const next = continued(mine, { by: 'r', root: 'n', control: 'c', keys: ['a', 'b'] })
    write(theirs, 'r', 'control', { drop: ['c'], add: ['c9'] }); write(theirs, 'r', 'root', { to: 'x' }); write(theirs, 'a', 'note', { text: 'late' })
    hand(mine, theirs)
    expect(order(mine).length).toBe(upTo.length + 3)
    expect(carried(mine, next)?.map((e) => e.id)).toEqual(upTo)
    expect(RULES.map((rule) => rid([next], rule, [...OLD, 'x']))).toEqual(['yes', 'yes', 'yes', 'yes'])
    // (the new log is a log like any: its keys write, its control key changes them)
    const note = write(next, 'b', 'note', { text: 'on' })
    expect(side(next).judged.find((j) => j.id === note.id)?.effect).toBe('in effect')
    expect(side(next).control).toEqual(['c'])
    const behind = replica(mine.accepted[mine.log]!)
    expect(carried(behind, next)).toBe(undefined)
    expect(() => carried(next, next)).toThrow()
  })

  test('which continuation is hers: who has the old secret continues the log as well, and so may anyone who reads it. A reader that has her new directory (found with the new secret) knows: the one listed. A reader with the logs alone does not, whatever it has seen: `undetermined` for every continuation written with the old root key, `no` for a stranger\'s. With a genesis that commits to the next root key, the logs alone say it', () => {
    const { mine } = begun()
    const own = continued(mine, { by: 'r', root: 'n', control: 'c', keys: ['a', 'b'] })
    const other = continued(mine, { by: 'r', root: 'x', control: 'cx', keys: ['a'] })
    const stranger = continued(mine, { by: 's', root: 's2', control: 'cs', keys: ['s3'] })
    const elsewhere = continued(replica(genesis('c', 'side', { control: 'c', root: 'r', keys: ['a'] })), { by: 'r', root: 'n', control: 'c', keys: ['a', 'b'] })
    const all = [own, other, stranger, elsewhere]
    for (const rule of RULES) {
      expect(hers(mine, all, rule, { listed: [own.log] }), rule).toEqual({ [own.log]: 'yes', [other.log]: 'no', [stranger.log]: 'no', [elsewhere.log]: 'no' })
      expect(hers(mine, all, rule), rule).toEqual({ [own.log]: 'undetermined', [other.log]: 'undetermined', [stranger.log]: 'no', [elsewhere.log]: 'no' })
      expect(hers(mine, [own], rule), rule).toEqual({ [own.log]: 'undetermined' })
    }
    const c = begun(commit('n'))
    const own2 = continued(c.mine, { by: 'n', root: 'n', control: 'c', keys: ['a', 'b'] })
    const other2 = continued(c.mine, { by: 'r', root: 'x', control: 'cx', keys: ['a'] })
    const other3 = continued(c.mine, { by: 'x', root: 'x', control: 'cx', keys: ['a'] })
    // (her root key named in a genesis that another key wrote, with a control key of the writer's)
    const other4 = continued(c.mine, { by: 'r', root: 'n', control: 'cx', keys: ['a'] })
    expect(hers(c.mine, [own2, other2, other3, other4], 'committed')).toEqual({ [own2.log]: 'yes', [other2.log]: 'no', [other3.log]: 'no', [other4.log]: 'no' })
    // (who wrote a continuation is weighed by the same way as who is root: a genesis that commits to nothing has
    // no change under `committed`, so the old key is root at the heads and another key is not)
    const plain = begun()
    write(plain.mine, 'r', 'root', { to: 'x' })
    const byOld = continued(plain.mine, { by: 'r', root: 'n', control: 'c', keys: ['a'] })
    const byOther = continued(plain.mine, { by: 'x', root: 'n', control: 'c', keys: ['b'] })
    expect(authority(plain.mine, 'committed').roots).toEqual(['r'])
    expect(hers(plain.mine, [byOld, byOther], 'committed')).toEqual({ [byOld.log]: 'undetermined', [byOther.log]: 'no' })
    expect(authority(plain.mine, 'both stand').roots).toEqual(['x'])
    expect(hers(plain.mine, [byOld, byOther], 'both stand')).toEqual({ [byOld.log]: 'no', [byOther.log]: 'undetermined' })
    // (who wrote a continuation is weighed at the heads it names, not by the old log as it stands now: the key
    // that was root there is weighed though it handed on afterwards, the key that came after it is not)
    const moved = begun()
    const atOld = continued(moved.mine, { by: 'r', root: 'n', control: 'c', keys: ['a'] })
    const tooEarly = continued(moved.mine, { by: 'x', root: 'n', control: 'c', keys: ['b'] })
    write(moved.mine, 'r', 'root', { to: 'x' })
    const atNew = continued(moved.mine, { by: 'x', root: 'n', control: 'c', keys: ['a', 'b'] })
    for (const rule of RULES) expect(hers(moved.mine, [atOld, tooEarly, atNew], rule), rule).toEqual({ [atOld.log]: 'undetermined', [tooEarly.log]: 'no', [atNew.log]: 'undetermined' })
    // (a genesis that names the old log without heads continues nothing, and the one beside it is still judged)
    const bad = replica(genesis('n', 'side', { control: 'c', root: 'n', keys: ['a'], from: { log: c.mine.log } }))
    expect(hers(c.mine, [bad, own2], 'committed')).toEqual({ [bad.log]: 'no', [own2.log]: 'yes' })
    expect(() => carried(c.mine, bad)).toThrow()
    // (two replicas of one continuation are one continuation)
    expect(hers(c.mine, [own2, copy(own2)], 'committed')).toEqual({ [own2.log]: 'yes' })
    // (and the limit of the commitment again: the committed key continued twice)
    const twice = continued(c.mine, { by: 'n', root: 'n', control: 'c2', keys: ['a'] })
    expect(hers(c.mine, [own2, twice], 'committed')).toEqual({ [own2.log]: 'undetermined', [twice.log]: 'undetermined' })
  })

  test('what it costs, for a person with 300 logs of 40 entries each: one genesis for every log and one for the directory, 301 entries, and none of the 12 000 entries written again; every reference to an entry holds', () => {
    let written = 1, again = 0, held = 0
    for (let i = 0; i < 300; i++) {
      const r = replica(genesis('c', 'side', { control: 'c', root: `r${i}`, keys: ['a', 'b'] }))
      const first = write(r, 'a', 'note', { text: 'first' })
      for (let k = 0; k < 38; k++) write(r, k % 2 ? 'a' : 'b', 'note', { text: `n${k}`, again: first.id })
      const before = order(r).map((e) => e.id)
      const next = continued(r, { by: `r${i}`, root: `n${i}`, control: 'c', keys: ['a', 'b'] })
      written += Object.keys(next.accepted).length
      const c = carried(r, next) ?? []
      again += c.filter((e, k) => e.id !== before[k]).length
      held += c.length
    }
    expect([written, again, held]).toEqual([301, 0, 12000])
  })
})
