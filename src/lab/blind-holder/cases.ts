// The cases of HOLDER.md. Every case with two sides runs in every order of
// their requests. An observation has three outcomes; over the orders, one "no"
// makes it a no, and one undetermined without a no leaves it undetermined.
import { Group, type GroupRules, type Member, type Step, type Way } from './group'
import { Holder, SHARE, changeInput, hash, key, stateOf, writeInput, type Auth, type HolderRules } from './holder'

export type Seen = 'yes' | 'no' | 'undetermined'
export interface Setup { readonly holder?: Partial<HolderRules>; readonly group?: Partial<GroupRules> }
const NAMES = ['alice', 'bob', 'carol', 'dave'] as const
const when = (b: boolean): Seen => b ? 'yes' : 'no'
const all = (list: readonly Seen[]): Seen => list.includes('no') ? 'no' : list.includes('undetermined') || list.length === 0 ? 'undetermined' : 'yes'

/** Every order of two lists that keeps the order within each. */
export function orders<T> (a: readonly T[], b: readonly T[]): T[][] {
  if (a.length === 0) return [[...b]]
  if (b.length === 0) return [[...a]]
  return [...orders(a.slice(1), b).map(r => [a[0]!, ...r]), ...orders(a, b.slice(1)).map(r => [b[0]!, ...r])]
}

function start (way: Way, setup: Setup, holders = 1): { group: Group; holders: Holder[]; m: (n: string) => Member } {
  const hs = Array.from({ length: holders }, () => new Holder(setup.holder))
  const group = new Group('garden', way, hs, NAMES, setup.group)
  return { group, holders: hs, m: n => group.member(n) }
}

/** Those who stay come back one after the other, twice, and then each writes something the others must find. */
function goesOn (stay: readonly Member[]): Seen {
  for (let round = 0; round < 2; round++) for (const m of stay) m.settle()
  for (const m of stay) if (m.post(`after ${m.name}`) !== 'stored') return 'no'
  for (const m of stay) m.sync()
  return when(stay.every(m => stay.every(o => m.posts.has(`after ${o.name}`))))
}

/** Can `out` leave anything where those who stay now work? Undetermined where they have no such place. */
function shutOut (out: Member, stay: Member): Seen {
  const at = stay.current()
  if (at === undefined || at.roster.includes(out.name)) return 'undetermined'
  const holder = out.group.holders[0]!
  const keys = [out.viewKey, ...out.epochs.flatMap(e => [key(e.own ?? hash('write', e.secret)), key(hash('write', e.secret))])]
  return when(keys.every((k, i) => {
    const id = hash('late', out.name, String(i))
    return holder.write(at.place, { id, sealed: '00', cap: '' }, { pub: k.pub, sig: k.sign(writeInput(at.place, id)) }) !== 'stored'
  }))
}

export function stranger (way: Way, setup: Setup = {}): Record<string, Seen> {
  const { holders, m } = start(way, setup)
  const place = m('alice').current()!.place
  const k = key(hash('stranger'))
  const answer = holders[0]!.write(place, { id: 'x', sealed: '00', cap: '' }, { pub: k.pub, sig: k.sign(writeInput(place, 'x')) })
  return { 'a stranger who knows the place is refused': when(answer !== 'stored') }
}

/** A keeper changes the lock twice. Then somebody shows the holder the first change again, as it was signed: the key
 *  that signs is the same, and the lock it names is one a removed member can open. */
export function replayed (setup: Setup = {}): Record<string, Seen> {
  const holder = new Holder(setup.holder)
  const turn = key(hash('the keeper'))
  const locks = ['first', 'second', 'third'].map((n): Auth => ({ kind: 'turning', pub: key(hash('lock', n)).pub, turn: turn.pub }))
  const place = hash('a place')
  holder.issue('t')
  holder.open(place, locks[0]!, 't')
  const change = (n: number): string => {
    const from = stateOf(locks[n - 1]!)
    return holder.change(place, from, locks[n]!, [{ pub: turn.pub, sig: turn.sign(changeInput(place, from, locks[n]!)) }])
  }
  const went = change(1) === 'stored' && change(2) === 'stored'
  change(1)
  return { 'the two changes are taken': when(went), 'the lock of the second change stands': when(stateOf(holder.read(place)!.auth) === stateOf(locks[2]!)) }
}

export type Hostile = 'nothing' | 'fills the place' | 'changes the lock' | 'deletes'
export const HOSTILE: readonly Hostile[] = ['nothing', 'fills the place', 'changes the lock', 'deletes']

function hostile (bob: Member, what: Hostile): Step[] {
  const at = bob.epochs[0]!
  const holder = bob.group.holders[0]!
  switch (what) {
    case 'nothing': return []
    case 'fills the place': return Array.from({ length: SHARE + 1 }, (_, i) => () => bob.put(at, { t: 'post', by: 'bob', text: `noise ${i}` }))
    // the lock alone, without telling the group: a new list or key at the holder that leaves the others out
    case 'changes the lock': return [() => bob.takesOver()]
    case 'deletes': return [() => { for (const e of holder.read(at.place)?.entries ?? []) holder.remove(at.place, e.id, bob.capOf(e.id), bob.writeKey(at).pub); return 'stored' }]
  }
}

/** Alice removes Bob while Bob does something at the holder. Carol was away for long and has only the holder. */
export function removal (way: Way, what: Hostile, setup: Setup = {}, before = 1): Record<string, Seen> {
  const on: Seen[] = []; const out: Seen[] = []; const kept: Seen[] = []; const done: Seen[] = []
  const shape = start(way, setup)
  const count = [shape.m('alice').remove(['bob']).length, hostile(shape.m('bob'), what).length] as const
  const ticks = orders(Array<'a' | 'b'>(count[0]).fill('a'), Array<'a' | 'b'>(count[1]).fill('b'))
  for (const order of ticks) {
    const { m, holders } = start(way, setup)
    for (let i = 0; i < before; i++) m('alice').post(`before ${i}`)
    m('carol').online = false
    const steps = { a: m('alice').remove(['bob']), b: hostile(m('bob'), what) }
    const next = { a: 0, b: 0 }
    const answers: string[] = []
    for (const who of order) { const r = steps[who][next[who]++]!(); if (who === 'a') answers.push(r) }
    done.push(answers.includes('waits') ? 'no' : 'yes')
    const place = m('alice').epochs[0]!.place
    m('dave').sync()
    kept.push(when((holders[0]!.read(place)?.entries.length ?? 0) > 0 && m('dave').posts.has('before 0')))
    m('carol').online = true
    on.push(goesOn([m('carol'), m('dave'), m('alice')]))
    out.push(shutOut(m('bob'), m('alice')))
  }
  return { 'those who stay go on, Carol too': all(on), 'Bob is shut out': all(out), 'what was there is still there': all(kept), 'Alice waits for nobody': all(done) }
}

/** Everybody else is away. Whoever it is, one member can remove another and be done. */
export function alone (way: Way, setup: Setup = {}): Record<string, Seen> {
  const list: Seen[] = []
  for (const by of NAMES) for (const target of NAMES) {
    if (by === target) continue
    const { m } = start(way, setup)
    for (const n of NAMES) m(n).online = n === by
    list.push(when(m(by).remove([target]).map(s => s()).every(a => a === 'stored')))
  }
  return { 'any member alone can remove any other': all(list) }
}

/** Bob was removed and comes back; Carol comes back in a run of her own. Bob asks the holder for nothing but to read. */
export function comesBack (way: Way): Record<string, unknown> {
  const run = (name: string, act: (m: Member) => string): { answer: string; asked: number; epochs: number } => {
    const { m, holders } = start(way, {})
    for (const s of m('alice').remove(['bob'])) s()
    const asked = (): number => holders[0]!.seen.filter(s => s.op !== 'read').length
    const before = asked()
    const answer = act(m(name))
    return { answer, asked: asked() - before, epochs: m(name).epochs.length }
  }
  return {
    'Bob settles': run('bob', b => b.settle()),
    'Bob settles, then removes Dave': run('bob', b => { b.settle(); return b.remove(['dave']).map(s => s()).join() }),
    'Carol settles': run('carol', c => c.settle())
  }
}

/** Alice and Bob remove each other at the same time. Decided for groups: both are out. */
export function mutual (way: Way, setup: Setup = {}): Record<string, Seen> {
  const on: Seen[] = []; const both: Seen[] = []
  for (const order of orders<'a' | 'b'>(['a', 'a'], ['b', 'b'])) {
    const { m } = start(way, setup)
    const steps = { a: m('alice').remove(['bob']), b: m('bob').remove(['alice']) }
    const next = { a: 0, b: 0 }
    for (const who of order) steps[who][next[who]++]!()
    on.push(goesOn([m('carol'), m('dave')]))
    both.push(m('carol').current() === undefined ? 'undetermined'
      : when(!m('carol').current()!.roster.some(n => n === 'alice' || n === 'bob') && shutOut(m('alice'), m('carol')) === 'yes' && shutOut(m('bob'), m('carol')) === 'yes'))
  }
  return { 'Carol and Dave go on': all(on), 'both are out, whoever came first at the holder': all(both) }
}

/** The holder answers Carol with what it had before the removal. */
export function stale (way: Way, setup: Setup = {}): Record<string, Seen> {
  const run = (holders: number): { knows: boolean } => {
    const { m, holders: hs } = start(way, setup, holders)
    m('alice').post('before')
    for (const s of m('alice').remove(['bob'])) s()
    hs[0]!.stale = 1
    m('carol').sync()
    return { knows: m('carol').removed.has('bob') }
  }
  // Nothing in what she reads tells her that something is missing: neither yes nor no can be said.
  return { 'one holder: Carol learns of the removal': run(1).knows ? 'yes' : 'undetermined', 'two holders: Carol learns of the removal': when(run(2).knows) }
}

/** A holder is gone after the removal; Carol was away and knows only the places. */
export function gone (way: Way, setup: Setup = {}): Record<string, Seen> {
  const run = (holders: number): Seen => {
    const { m, holders: hs } = start(way, setup, holders)
    m('alice').post('before')
    for (const s of m('alice').remove(['bob'])) s()
    hs[0]!.gone = true
    return goesOn([m('carol'), m('dave'), m('alice')])
  }
  return { 'one holder, gone: they go on through a holder': run(1), 'two holders, one gone: they go on': run(2) }
}

/** The same person in two groups at one holder: does any value turn up in both? */
export function linked (way: Way, setup: Setup = {}): Record<string, Seen> {
  const holder = new Holder(setup.holder)
  const values: Array<Set<string>> = []
  for (const name of ['garden', 'choir']) {
    const from = holder.seen.length
    const others = NAMES.slice(1).map(n => `${name}-${n}`)
    const group = new Group(name, way, [holder], ['alice', ...others], setup.group)
    group.member('alice').post('hello')
    for (const o of others) group.member(o).post('hello')
    for (const s of group.member('alice').remove([others[0]!])) s()
    values.push(new Set(holder.seen.slice(from).flatMap(s => s.values)))
  }
  return { 'nothing the holder saw is in both groups': when(![...values[0]!].some(v => values[1]!.has(v))) }
}

/** What the holder can count, in a group of four with one removal: Bob and Carol wrote before it, the three who stay after it. */
export function counts (way: Way): { places: number; keysListed: number; writersBefore: number; writersAfter: number; sameWriters: number } {
  const { m, holders } = start(way, {})
  const h = holders[0]!
  for (const n of ['bob', 'carol']) m(n).post(`one ${n}`)
  const cut = h.seen.length
  for (const s of m('alice').remove(['bob'])) s()
  const announced = h.seen.length
  for (const n of ['carol', 'dave']) m(n).sync()
  for (const n of ['alice', 'carol', 'dave']) m(n).post(`two ${n}`)
  const writers = (from: number, to?: number): Set<string> => new Set(h.seen.slice(from, to).filter(s => s.op === 'write').map(s => s.values[3]!))
  const before = writers(0, cut); const after = writers(announced)
  const auth = h.read(m('alice').epochs[0]!.place)!.auth
  return { places: new Set(h.seen.filter(s => s.op === 'open').map(s => s.place)).size, keysListed: auth.kind === 'turning' ? 1 : auth.keys.length, writersBefore: before.size, writersAfter: after.size, sameWriters: [...after].filter(w => before.has(w)).length }
}

/** What the word of a removal shows by its length, in a group of `members` whose names are equally long: the bytes of the
 *  one entry left at the old place, and the keys listed there. */
export function told (members: number): { bytes: number; keysListed: number } {
  const h = new Holder()
  const names = Array.from({ length: members }, (_, i) => String(i).padStart(3, '0'))
  const m = new Group('garden', 'place-shares', [h], names).member(names[0]!)
  const place = m.epochs[0]!.place
  for (const s of m.remove([names[1]!])) if (s() !== 'stored') throw new Error('the removal did not get through')
  const { auth, entries } = h.read(place)!
  if (auth.kind !== 'fixed' || entries.length !== 1) throw new Error('one entry at a place with a fixed list was expected')
  return { bytes: entries[0]!.sealed.length / 2, keysListed: auth.keys.length }
}
