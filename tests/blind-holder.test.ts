import { describe, expect, test } from 'vitest'
import { HOSTILE, alone, comesBack, counts, gone, linked, mutual, orders, removal, replayed, stale, stranger, told, type Seen, type Setup } from '../src/lab/blind-holder/cases'
import { PADDED, WAYS, type Way } from '../src/lab/blind-holder/group'

// HOLDER.md, table "Results": the one place where what a way holds is written down.
const ON = 'those who stay go on, Carol too'
const OUT = 'Bob is shut out'
const KEPT = 'what was there is still there'
const WAITS = 'Alice waits for nobody'
const good = { [ON]: 'yes', [OUT]: 'yes', [KEPT]: 'yes', [WAITS]: 'yes' }
const lockedOut = { [ON]: 'no', [OUT]: 'undetermined', [KEPT]: 'yes', [WAITS]: 'yes' }
interface Row { fills: object; lock: object; alone: Seen; both: Seen }
const EXPECTED: Record<Way, Row> = {
  shared: { fills: good, lock: lockedOut, alone: 'yes', both: 'no' },
  keeper: { fills: good, lock: good, alone: 'no', both: 'no' },
  'view-1': { fills: good, lock: lockedOut, alone: 'yes', both: 'no' },
  'view-2': { fills: good, lock: good, alone: 'no', both: 'no' },
  place: { fills: { ...good, [ON]: 'no' }, lock: good, alone: 'yes', both: 'yes' },
  'place-shares': { fills: good, lock: good, alone: 'yes', both: 'yes' }
}
const LONG = 30_000

describe.each(WAYS)('blind holder, %s', way => {
  const row = EXPECTED[way]
  test('a stranger', () => { expect(stranger(way)).toEqual({ 'a stranger who knows the place is refused': 'yes' }) }, LONG)
  test.each(HOSTILE)('Alice removes Bob, Bob: %s', what => {
    expect(removal(way, what)).toEqual(what === 'fills the place' ? row.fills : what === 'changes the lock' ? row.lock : good)
  }, LONG)
  test('one member alone', () => { expect(alone(way)).toEqual({ 'any member alone can remove any other': row.alone }) }, LONG)
  test('the removed one comes back', () => {
    expect(comesBack(way)).toEqual({
      'Bob settles': { answer: 'out', asked: 0, epochs: 1 },
      'Bob settles, then removes Dave': { answer: 'out', asked: 0, epochs: 1 },
      'Carol settles': { answer: 'stored', asked: 0, epochs: 2 }
    })
  }, LONG)
  test('two remove each other', () => { expect(mutual(way)).toEqual({ 'Carol and Dave go on': 'yes', 'both are out, whoever came first at the holder': row.both }) }, LONG)
  test('a holder that serves an old state', () => {
    expect(stale(way)).toEqual({ 'one holder: Carol learns of the removal': 'undetermined', 'two holders: Carol learns of the removal': 'yes' })
  }, LONG)
  test('a holder that is gone', () => { expect(gone(way)).toEqual({ 'one holder, gone: they go on through a holder': 'no', 'two holders, one gone: they go on': 'yes' }) }, LONG)
  test('one person in two groups', () => { expect(linked(way)).toEqual({ 'nothing the holder saw is in both groups': 'yes' }) }, LONG)
})

test('what the holder can count', () => {
  expect(Object.fromEntries(WAYS.map(w => [w, counts(w)]))).toEqual({
    shared: { places: 1, keysListed: 1, writersBefore: 1, writersAfter: 1, sameWriters: 0 },
    keeper: { places: 1, keysListed: 1, writersBefore: 1, writersAfter: 1, sameWriters: 0 },
    'view-1': { places: 1, keysListed: 3, writersBefore: 2, writersAfter: 3, sameWriters: 1 },
    'view-2': { places: 1, keysListed: 3, writersBefore: 2, writersAfter: 3, sameWriters: 1 },
    place: { places: 2, keysListed: 1, writersBefore: 1, writersAfter: 1, sameWriters: 0 },
    'place-shares': { places: 2, keysListed: PADDED, writersBefore: 2, writersAfter: 3, sameWriters: 0 }
  })
}, LONG)

// The ways with a change do no better when the group is told first and the lock changed after.
describe('told first, lock changed after', () => {
  const setup: Setup = { group: { tellFirst: true } }
  test.each(['shared', 'view-1'] as const)('%s is still taken over', way => { expect(removal(way, 'changes the lock', setup)[ON]).toBe('no') }, LONG)
  test.each(['shared', 'keeper', 'view-1', 'view-2'] as const)('%s: who is out still depends on the order at the holder', way => {
    expect(mutual(way, setup)['both are out, whoever came first at the holder']).toBe('no')
  }, LONG)
})

// Each rule taken out: the run fails at the place the rule is for.
describe('without the rule', () => {
  const W: Way = 'place-shares'
  test('a write is signed by a key of the place', () => { expect(Object.values(stranger(W, { holder: { key: false } }))).toEqual(['no']) }, LONG)
  test('the limit counts per key', () => { expect(removal(W, 'fills the place', { holder: { share: false } })[ON]).toBe('no') }, LONG)
  test('deleting needs the cap of the entry', () => { expect(removal(W, 'deletes', { holder: { cap: false } })[KEPT]).toBe('no') }, LONG)
  test('a change builds on the lock that stands', () => {
    expect(Object.values(replayed())).toEqual(['yes', 'yes'])
    expect(Object.values(replayed({ holder: { state: false } }))).toEqual(['yes', 'no'])
  }, LONG)
  test('posts leave room for the removal', () => {
    expect(removal(W, 'nothing', {}, 4)[ON]).toBe('yes')
    expect(removal(W, 'nothing', { group: { room: false } }, 4)[ON]).toBe('no')
  }, LONG)
  test('a person has other keys in every group', () => { expect(Object.values(linked('view-1', { group: { perGroup: false } }))).toEqual(['no']) }, LONG)
  test('a ticket is used once', () => { expect(Object.values(linked(W, { group: { ticketOnce: false } }))).toEqual(['no']) }, LONG)
})

test('the word of a removal shows by its length how many members there are, and grows with their square', () => {
  const small = [4, 5, 6, 7, 8].map(told)
  expect(small.map(t => t.keysListed)).toEqual(small.map(() => PADDED))
  expect(small.map(t => t.bytes)).toEqual([1984, 2666, 3372, 4102, 4856])
  // twice the members: nearly four times the bytes, where a linear cost would double
  expect(told(200).bytes / told(100).bytes).toBeGreaterThan(3)
}, LONG)

test('every order, and the order within each side kept', () => {
  const list = orders(['a1', 'a2'], ['b1', 'b2', 'b3'])
  expect(new Set(list.map(String)).size).toBe(10)
  expect(list.every(o => o.indexOf('a1') < o.indexOf('a2') && o.indexOf('b1') < o.indexOf('b2') && o.indexOf('b2') < o.indexOf('b3'))).toBe(true)
})
