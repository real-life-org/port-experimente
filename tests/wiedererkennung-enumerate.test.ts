import { expect, test } from 'vitest'
import { draw, endOf, walk, walkCarried, walkDeparture } from '../src/lab/wiedererkennung/enumerate'
import { rule, start, type Setup, type Side } from '../src/lab/wiedererkennung/rule'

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
  ['both chained x onto p', carried(['p', 'x'], CHAIN, CHAIN, ['x', 'p']), 771, { 'a: px head p | b: px head p': 762 }],
  ['one chained, the other holds the two apart', carried(['p', 'x'], CHAIN, APART, ['x', 'p']), 771, { 'a: px head p | b: px head p': 762 }],
  ['two apart, each kept the other\'s probe', carried(['p', 'x'], APART, APART), 771, { 'a: px head x | b: px head x': 762 }],
  ['two apart, no probe kept', carried(['p', 'x'], BARE, BARE), 3402, { 'a: px head x | b: px head x': 3397 }],
  ['opened in opposite order, no probe kept', carried(['x', 'y'], { chains: [['x'], ['y']], candidates: { x: [], y: ['x'] } }, { chains: [['x'], ['y']], candidates: { x: ['y'], y: [] } }), 3396, { 'a: xy head y | b: xy head y': 3391 }],
] as const)('carried over, %s: with every sign of life given, every schedule ends in one relationship with one head and nothing owed', (_name, setup, states, revived) => {
  const o = walkCarried(setup as Setup)
  expect(o.problems).toEqual([])
  expect([o.states, o.revived]).toEqual([states, revived])
}, 240_000)

// Without a sign of life the same schedules also end where the two name different heads while both mappings rest:
// ends the walk names, not ends it forbids. How many states come to each of them is not pinned: bringing a state to rest
// delivers in a fixed order, and the order can decide whether a mapping is sent again before its acknowledgement
// arrives, which is a proof like the first and brings the receiver's own resting mapping back.
test('carried over, both chained: at rest without a sign of life the two can name different heads', () => {
  const o = walkCarried(carried(['p', 'x'], CHAIN, CHAIN, ['x', 'p']))
  expect(o.atRest['a: px head p rests p+x | b: px head x rests p+x']).toBeGreaterThan(0)
  expect(o.atRest['a: px head x rests p+x | b: px head p rests p+x']).toBeGreaterThan(0)
  expect(o.atRest['a: px head p | b: px head p']).toBeGreaterThan(0)
  // and no end at rest has the two holding different relationships here: the chain joins the tuples on both sides
  expect(Object.keys(o.atRest).every((l) => l.startsWith('a: px ') && l.includes('| b: px '))).toBe(true)
}, 240_000)

// Keys gone on one side: the walk does not ask for more than the keys allow. One relationship and one head on both
// sides; the two mappings nobody can verify stay with the person that has the keys, owed or resting.
test('carried over, keys of two chained tuples gone on one side: one relationship, the mappings over them never verified', () => {
  const o = walkCarried(carried(['p', 'x', 'y', 'z'], { ...LONG, gone: ['p', 'x'] }, LONG, ['z', 'y', 'x', 'p']))
  expect(o.problems).toEqual([])
  expect([o.states, o.revived]).toEqual([7839, { 'a: pxyz head y | b: pxyz head y owes p+x x+y': 1001, 'a: pxyz head y | b: pxyz head y rests p+x x+y': 6817 }])
}, 240_000)

// The time passing twice for each person, and two signs of life: what a first rest left behind must not outlive the second.
test('carried over, two apart with the probes kept, two ticks and two signs of life each: the same end, nothing wrong', () => {
  const o = walkCarried(carried(['p', 'x'], APART, APART), { ticks: 2, drops: 1, wakes: 2 })
  expect(o.problems).toEqual([])
  expect(Object.keys(o.revived)).toEqual(['a: px head x | b: px head x'])
}, 240_000)

// The schedule the walk files under an end is the whole way there: replayed from the start, step by step and with
// nothing added, it gives that end, and every step of it has an effect. For every end of every start above.
test.each([
  ['both chained', carried(['p', 'x'], CHAIN, CHAIN, ['x', 'p'])],
  ['one chained, one apart', carried(['p', 'x'], CHAIN, APART, ['x', 'p'])],
  ['apart, probes kept', carried(['p', 'x'], APART, APART)],
  ['apart, none kept', carried(['p', 'x'], BARE, BARE)],
  ['keys gone on one side', carried(['p', 'x', 'y', 'z'], { ...LONG, gone: ['p', 'x'] }, LONG, ['z', 'y', 'x', 'p'])],
] as const)('carried over, %s: the schedule filed under each end replays to that end', (_name, setup) => {
  const o = walkCarried(setup as Setup), r = rule(setup as Setup)
  expect(Object.keys(o.first).sort()).toEqual([...Object.keys(o.atRest), ...Object.keys(o.revived).map((l) => `revived: ${l}`)].sort())
  for (const [label, schedule] of Object.entries(o.first)) {
    let s = start(setup as Setup)
    for (const e of schedule) { expect(r.possible(s, e)).toBe(true); const n = r.apply(s, e); expect([label, e, n.effect]).toEqual([label, e, true]); s = n.state }
    expect(endOf(setup as Setup, s)).toBe(label.replace(/^revived: /, ''))
  }
}, 240_000)

// The case the review named: the end with head p on both sides is not reached by the two upgrades alone.
test('carried over, both chained: the schedule to the end with one head holds the deliveries, not the upgrades alone', () => {
  const setup = carried(['p', 'x'], CHAIN, CHAIN, ['x', 'p']), o = walkCarried(setup), r = rule(setup)
  const schedule = o.first['a: px head p | b: px head p'] as NonNullable<typeof o.first[string]>
  expect(schedule.slice(0, 2)).toEqual([{ upgrade: 'a' }, { upgrade: 'b' }])
  expect(schedule.filter((e) => 'fetchMapping' in e).length).toBe(2)
  expect(schedule.filter((e) => 'fetchAck' in e).length).toBe(2)
  let s = start(setup)
  for (const e of schedule.slice(0, 2)) s = r.apply(s, e).state
  expect(endOf(setup, s)).toBe('a: px head x owes p+x | b: px head x owes p+x')
})

// A relationship departs (R15), one device per person: every schedule of the walk, and each person may depart one of
// its relationships at any moment. What is checked in the walk itself (enumerate.ts, `walkDeparture`): a departure
// changes nothing of what the person keeps and nothing on the counterpart's devices; nothing a person holds names a
// tuple it left; at rest, once the time has passed for what cannot be delivered, nothing is still owed.
test('departures, two tuples: nothing a person keeps moves, nothing names a tuple that left, nothing stays owed; the two agree on the tuples neither left', () => {
  const o = walkDeparture({ tuples: ['t1', 't2'], single: true })
  expect(o.problems).toEqual([])
  expect([o.states, o.judged, Object.keys(o.ends).length]).toEqual([932, 618, 23])
  expect(o.apart).toEqual({})
  // both left everything; one left everything; one left the older tuple and the counterpart's mapping rests
  expect(o.ends).toMatchObject({ 'a: - left t1t2 | b: - left t1t2': 3, 'a: - left t1t2 | b: t1t2': 26, 'a: t2 left t1 | b: t1t2 rests t1+t2': 38 })
}, 240_000)

test('departures, three tuples: the same; the two differ on tuples neither left only where one departed the tuple through which the other had joined them', () => {
  const o = walkDeparture({ tuples: ['t1', 't2', 't3'], single: true })
  expect(o.problems).toEqual([])
  expect([o.states, o.judged, Object.keys(o.ends).length]).toEqual([387403, 307803, 223])
  expect(o.apart).toEqual({
    'a: t1 t3 left t2 | b: t1t2t3 rests t1+t2 t2+t3': 320,
    'a: t1 t2 left t3 | b: t1t2t3 rests t1+t3 t2+t3': 284,
    'a: t1t2t3 rests t1+t2 t2+t3 | b: t1 t3 left t2': 320,
    'a: t1t2t3 rests t1+t3 t2+t3 | b: t1 t2 left t3': 284,
  })
}, 900_000)

test('departures from a chain carried over: the chain leaves whole, the counterpart keeps its own, and its mapping rests where it could not be answered', () => {
  const o = walkDeparture({ tuples: ['p', 'x'], rank: ['x', 'p'], single: true, ackApart: true, begin: { a: CHAIN, b: CHAIN } })
  expect(o.problems).toEqual([])
  expect(o.states).toBe(40)
  expect(o.ends).toEqual({ 'a: - left px | b: px rests p+x': 4, 'a: px rests p+x | b: - left px': 4, 'a: - left px | b: px': 6, 'a: px | b: - left px': 6, 'a: - left px | b: - left px': 4 })
  expect(o.apart).toEqual({})
}, 240_000)

test('a departure with two devices per person is in the model only as the control run: without it the event cannot happen', () => {
  const two = rule({ tuples: ['t1'] }), ctl = rule({ tuples: ['t1'], additive: true })
  let s = start()
  for (const e of [{ open: 't1', on: 'a1' }, { open: 't1', on: 'b1' }] as const) s = two.apply(s, e).state
  expect([two.possible(s, { depart: 't1', on: 'a1' }), ctl.possible(s, { depart: 't1', on: 'a1' }), rule({ tuples: ['t1'], single: true }).possible(s, { depart: 't1', on: 'a1' })]).toEqual([false, true, true])
})

// The checks of the walk are checks: a rule that leaves something behind is found.
test('the walk with departures finds a rule that forgets too little', () => {
  const setup = { tuples: ['t1', 't2'], single: true } as const
  const r = rule({ ...setup, tuples: [...setup.tuples] })
  let s = start()
  for (const e of [{ open: 't1', on: 'a1' }, { open: 't1', on: 'b1' }, { open: 't2', on: 'a1' }, { open: 't2', on: 'b1' }, { fetchProbe: 't2', on: 'a1' }, { depart: 't1', on: 'a1' }] as const) s = r.apply(s, e).state
  expect(r.named(s, 'a')).toEqual(['t2'])
  // the same state with the owed pair left in place names the tuple that left
  const kept = { ...s, devices: { ...s.devices, a1: { ...s.devices.a1, owed: ['t1+t2'] } } }
  expect(r.named(kept, 'a')).toEqual(['t1', 't2'])
})
