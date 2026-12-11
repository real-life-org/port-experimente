import { expect, test } from 'vitest'
import { draw, walk, walkCarried } from '../src/lab/wiedererkennung/enumerate'
import type { Setup, Side } from '../src/lab/wiedererkennung/rule'

// Every schedule of two people with two devices each and two tuples
// (src/lab/wiedererkennung/enumerate.ts, over the rule in rule.ts). A check
// of a model, not of the library. `states` are the states reached; `judged`
// those with both tuples open on both sides, which are brought to rest and
// checked.
test('two devices each: every schedule ends as the candidate relations say', () => {
  const r = walk({ tuples: ['t1', 't2'] })
  expect(r.problems).toEqual([])
  expect([r.states, r.judged]).toEqual([58865, 57472])
  expect(r.atRest).toEqual({ 'both relations give 1, devices show 1111': 45376, 'both relations give 2, devices show 2222': 12096 })
}, 240_000)

test('the other rank of the two tuples gives the same', () => {
  const r = walk({ tuples: ['t1', 't2'], rank: ['t2', 't1'] })
  expect(r.problems).toEqual([])
  expect(r.atRest).toEqual({ 'both relations give 1, devices show 1111': 45376, 'both relations give 2, devices show 2222': 12096 })
}, 240_000)

test('control: a probe read once, when it is fetched, and not handed on: some schedules end with two relationships although both relations hold the pair', () => {
  const r = walk({ tuples: ['t1', 't2'], readOnce: true })
  expect(r.states).toBe(35348)
  expect(r.atRest['both relations give 1, devices show 2222']).toBe(672)
  expect(r.problems).toEqual(['a device does not show a join both relations hold'])
}, 240_000)

test('control: a probe kept and read again by the device that fetched it, not handed on: no schedule ends wrongly', () => {
  const r = walk({ tuples: ['t1', 't2'], noForward: true })
  expect(r.states).toBe(31876)
  expect(r.problems).toEqual([])
}, 240_000)

// A statement that is not computed from the candidates the rule itself wrote.
test.each([[['t1', 't2'], 199, 164], [['t1', 't2', 't3'], 62755, 60676]] as const)('one device per person, tuples %j: every schedule ends with one relationship', (tuples, states, judged) => {
  const r = walk({ tuples: [...tuples], single: true })
  expect(r.problems).toEqual([])
  expect([r.states, r.judged]).toEqual([states, judged])
  expect(Object.keys(r.atRest)).toEqual(['both relations give 1, devices show 1010'])
}, 240_000)

test('three tuples, two devices each, drawn at random: the two people agree, nothing stays owed, every join of the candidate relations is there', () => {
  expect(draw({ tuples: ['t1', 't2', 't3'] }, 300).problems).toEqual([])
}, 240_000)

test('control: without the proven head, two tuples walk the same, and no device shows a join the relations do not hold', () => {
  const r = walk({ tuples: ['t1', 't2'], noProvenHead: true })
  expect(r.problems).toEqual([])
  expect([r.states, r.judged]).toEqual([58865, 57472])
  expect(r.atRest).toEqual({ 'both relations give 1, devices show 1111': 45376, 'both relations give 2, devices show 2222': 12096 })
}, 240_000)

test('control: without the proven head, three tuples drawn at random end exactly as the candidate relations say', () => {
  expect(draw({ tuples: ['t1', 't2', 't3'], noProvenHead: true }, 300).problems).toEqual([])
}, 240_000)

// Starts carried over from the earlier version, one device per person: every order of deliveries and upgrades, and for
// each person the time passing once, one acknowledgement lost and one sign of life. Each state reached with both
// upgraded is brought to rest, then every resting mapping is woken and delivered until nothing moves. What is pinned:
// the one end all schedules come to once no sign of life is missing, and that the walk finds nothing wrong.
const CHAIN: Side = { chains: [['p', 'x']], candidates: { p: [], x: ['p'] }, kept: ['x'] }
const APART: Side = { chains: [['p'], ['x']], candidates: { p: [], x: ['p'] }, kept: ['x'] }
const BARE: Side = { chains: [['p'], ['x']], candidates: { p: [], x: ['p'] } }
const LONG: Side = { chains: [['p', 'x', 'y'], ['z']], candidates: { p: [], x: ['p'], y: ['x'], z: ['y'] }, kept: ['z'], found: { 'y+z': 'z' } }
const carried = (tuples: string[], a: Side, b: Side, rank?: string[]): Setup => ({ tuples, ...(rank ? { rank } : {}), single: true, ackApart: true, begin: { a, b } })
test.each([
  ['both chained x onto p', carried(['p', 'x'], CHAIN, CHAIN, ['x', 'p']), 492, { 'a: px head p | b: px head p': 483 }],
  ['one chained, the other holds the two apart', carried(['p', 'x'], CHAIN, APART, ['x', 'p']), 690, { 'a: px head p | b: px head p': 681 }],
  ['two apart, each kept the other\'s probe', carried(['p', 'x'], APART, APART), 960, { 'a: px head x | b: px head x': 951 }],
  ['two apart, no probe kept', carried(['p', 'x'], BARE, BARE), 3087, { 'a: px head x | b: px head x': 3082 }],
  ['opened in opposite order, no probe kept', carried(['x', 'y'], { chains: [['x'], ['y']], candidates: { x: [], y: ['x'] } }, { chains: [['x'], ['y']], candidates: { x: ['y'], y: [] } }), 3081, { 'a: xy head y | b: xy head y': 3076 }],
] as const)('carried over, %s: with every sign of life given, every schedule ends in one relationship with one head and nothing owed', (_name, setup, states, revived) => {
  const o = walkCarried(setup as Setup)
  expect(o.problems).toEqual([])
  expect([o.states, o.revived]).toEqual([states, revived])
}, 240_000)

// Without a sign of life the same schedules also end where the two name different heads, or hold the tuples apart
// while a mapping rests: ends the walk names, not ends it forbids.
test('carried over, both chained: at rest without a sign of life the two can name different heads', () => {
  const o = walkCarried(carried(['p', 'x'], CHAIN, CHAIN, ['x', 'p']))
  expect(o.atRest['a: px head p rests p+x | b: px head x rests p+x']).toBe(4)
  expect(o.atRest['a: px head x rests p+x | b: px head p rests p+x']).toBe(4)
  expect(o.atRest['a: px head p | b: px head p']).toBe(324)
}, 240_000)

// Keys gone on one side: the walk does not ask for more than the keys allow. One relationship and one head on both
// sides; the two mappings nobody can verify stay with the person that has the keys, owed or resting.
test('carried over, keys of two chained tuples gone on one side: one relationship, the mappings over them never verified', () => {
  const o = walkCarried(carried(['p', 'x', 'y', 'z'], { ...LONG, gone: ['p', 'x'] }, LONG, ['z', 'y', 'x', 'p']))
  expect(o.problems).toEqual([])
  expect([o.states, o.revived]).toEqual([9239, { 'a: pxyz head y | b: pxyz head y owes p+x x+y': 1116, 'a: pxyz head y | b: pxyz head y rests p+x x+y': 8102 }])
}, 240_000)
