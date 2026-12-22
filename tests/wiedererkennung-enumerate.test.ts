import { expect, test } from 'vitest'
import { draw, endAfterDeparture, endOf, walk, walkCarried, walkDeparture } from '../src/lab/wiedererkennung/enumerate'
import { rule, start, type Event, type Setup, type Side, type State } from '../src/lab/wiedererkennung/rule'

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
  expect(r.problems).toEqual(['a device does not show a join both relations hold', 'a device does not show a join the schedule founds', 'a mapping the schedule says is owed was not fetched and acknowledged'])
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
// its relationships at any moment. A mapping the person still owed over a pair with an end that left is delivered once
// more or never went out: both branches. What is checked in the walk itself (enumerate.ts, `walkDeparture`), each
// departure against the state before it: exactly the relationship named leaves; nothing the person keeps moves;
// nothing of the counterpart changes; nothing a person holds names a tuple it left; at rest, once the time has passed
// for what cannot be delivered, nothing is still owed.
test('departures, two tuples, no time passing before rest: the checks hold, and the two group the tuples both still hold alike', () => {
  const o = walkDeparture({ tuples: ['t1', 't2'], single: true })
  expect(o.problems).toEqual([])
  expect([o.states, o.judged, Object.keys(o.ends).length]).toEqual([948, 634, 25])
  expect(o.apart).toEqual({})
  // both left everything; one left everything after uniting; one left the older tuple and the counterpart's mapping rests
  expect(o.ends).toMatchObject({ 'a: - left t1t2 | b: - left t1t2': 3, 'a: - left t1t2 | b: t1t2': 26, 'a: t2 left t1 | b: t1t2 rests t1+t2': 38 })
  // the two outcomes of one race: b united the two by a's mapping, owes its answer and departs. The answer arrives
  // (a holds one relationship) or never went out (a keeps two)
  expect(o.ends).toMatchObject({ 'a: t1t2 | b: - left t1t2': 26, 'a: t1 t2 | b: - left t1t2': 6 })
}, 240_000)

test('departures, two tuples, with the time passing, an acknowledgement lost and a sign of life at any moment: the checks hold', () => {
  const o = walkDeparture({ tuples: ['t1', 't2'], single: true, ackApart: true }, { ticks: 1, drops: 1, wakes: 1 })
  expect(o.problems).toEqual([])
  expect([o.states, o.judged, Object.keys(o.ends).length]).toEqual([56790, 21204, 29])
  expect(o.apart).toEqual({})
}, 600_000)

test('departures, three tuples, no time passing before rest: the checks hold; the two group tuples both still hold differently only where one departed the tuple through which the other had joined them', () => {
  const o = walkDeparture({ tuples: ['t1', 't2', 't3'], single: true })
  expect(o.problems).toEqual([])
  expect([o.states, o.judged, Object.keys(o.ends).length]).toEqual([468744, 388788, 307])
  expect(o.apart).toEqual({
    'a: t1 t3 left t2 | b: t1t2t3 rests t1+t2 t2+t3': 320,
    'a: t1 t2 left t3 | b: t1t2t3 rests t1+t3 t2+t3': 284,
    'a: t1t2t3 rests t1+t2 t2+t3 | b: t1 t3 left t2': 320,
    'a: t1t2t3 rests t1+t3 t2+t3 | b: t1 t2 left t3': 284,
  })
}, 900_000)

// That statement is about schedules in which no mapping rests before everything is delivered. With the time passing
// on the way the two can differ after a departure for a reason that is not the departure: a mapping that rests (R14).
test('with the time passing on the way, the two can differ after a departure that had nothing to do with it', () => {
  const setup = { tuples: ['x', 'y', 'z'], single: true, ackApart: true }
  const r = rule(setup)
  let s = start()
  // b unites x and y by a's mapping; b's answer is not fetched before the time passes for b: it rests. a opens and departs z
  for (const e of [
    { open: 'x', on: 'a1' }, { open: 'x', on: 'b1' }, { open: 'y', on: 'a1' }, { open: 'y', on: 'b1' }, { fetchProbe: 'y', on: 'a1' },
    { fetchMapping: 'x+y', on: 'b1' }, { fetchAck: 'x+y', on: 'a1' }, { tick: 'b' },
    { open: 'z', on: 'a1' }, { open: 'z', on: 'b1' }, { depart: 'z', on: 'a1' },
  ] as const) s = r.apply(s, e).state
  // (b also had a hit on a's probe on z, which names y; a no longer holds z, so that mapping rests too once the time has passed again)
  s = r.settle(r.apply(r.settle(s).state, { tick: 'b' }).state).state
  expect(endAfterDeparture(setup, s)).toBe('a: x y left z | b: xy z rests x+y y+z')
  expect([r.outstanding(s, 'a'), r.outstanding(s, 'b')]).toEqual([[], []])
})

test('departures from a chain carried over: the chain leaves whole, the counterpart keeps its own, and its mapping rests where it could not be answered', () => {
  const chain = { tuples: ['p', 'x'], rank: ['x', 'p'], single: true, ackApart: true, begin: { a: CHAIN, b: CHAIN } }
  const o = walkDeparture(chain)
  expect(o.problems).toEqual([])
  expect(o.states).toBe(44)
  expect(Object.keys(o.ends).sort()).toEqual(['a: - left px | b: - left px', 'a: - left px | b: px', 'a: - left px | b: px rests p+x', 'a: px | b: - left px', 'a: px rests p+x | b: - left px'].sort())
  expect(o.apart).toEqual({})
  const timed = walkDeparture(chain, { ticks: 1, drops: 1, wakes: 1 })
  expect([timed.problems, timed.states, timed.apart]).toEqual([[], 1857, {}])
}, 240_000)

test('a departure with two devices per person is in the model only as the control run: without it the event cannot happen', () => {
  const two = rule({ tuples: ['t1'] }), ctl = rule({ tuples: ['t1'], additive: true })
  let s = start()
  for (const e of [{ open: 't1', on: 'a1' }, { open: 't1', on: 'b1' }] as const) s = two.apply(s, e).state
  expect([two.possible(s, { depart: 't1', on: 'a1' }), ctl.possible(s, { depart: 't1', on: 'a1' }), rule({ tuples: ['t1'], single: true }).possible(s, { depart: 't1', on: 'a1' })]).toEqual([false, true, true])
})

// The checks of the walk are checks: a rule that departs wrongly is found by the walk, each by the check that names
// what it did. The wrong rules are the right one with something put back or taken after a departure.
type Apply = ReturnType<typeof rule>['apply']
const wrong = (after: (before: State, to: State, e: { depart: string, on: 'a1' | 'b1' }) => void) => (apply: Apply): Apply => (s, e) => {
  const r = apply(s, e)
  if ('depart' in e) { const n = JSON.parse(JSON.stringify(r.state)) as State; after(s, n, e as { depart: string, on: 'a1' | 'b1' }); return { state: n, effect: true } }
  return r
}
test.each([
  ['keeps what was acknowledged', { ackApart: true }, {}, wrong((b, n, e) => { n.people[e.on[0] as 'a' | 'b'].acknowledged = b.people[e.on[0] as 'a' | 'b'].acknowledged }), 'a person names a tuple it left'],
  ['keeps what rests and what was woken', { ackApart: true }, { ticks: 1, wakes: 1 }, wrong((b, n, e) => { const p = e.on[0] as 'a' | 'b'; n.people[p].dormant = b.people[p].dormant; n.people[p].lapsed = b.people[p].lapsed; n.people[p].awake = b.people[p].awake }), 'a person names a tuple it left'],
  ['takes every relationship of the device', {}, {}, wrong((_b, n, e) => { const p = e.on[0] as 'a' | 'b'; n.people[p].left = [...new Set([...n.people[p].left, ...n.devices[e.on].tuples])].sort(); n.devices[e.on].tuples = []; n.devices[e.on].probes = []; n.devices[e.on].owed = []; n.devices[e.on].united = []; n.devices[e.on].via = {}; n.people[p].waiting = []; n.people[p].acknowledged = [] }), 'a departure took other tuples than those of the relationship named'],
  ['takes the probes that wait for the counterpart', {}, {}, wrong((_b, n, e) => { n.people[e.on[0] === 'a' ? 'b' : 'a'].waiting = [] }), 'a departure changed something of the counterpart'],
  ['takes a probe kept on a tuple that stays', {}, {}, wrong((_b, n, e) => { n.devices[e.on].probes = [] }), 'a departure moved something of the person that stays: a tuple, a relationship, a head, a pair, a probe'],
] as const)('the walk with departures finds a rule that %s', (_name, more, budget, wrap, problem) => {
  const o = walkDeparture({ tuples: ['t1', 't2'], single: true, ...more }, budget, wrap)
  expect(o.problems).toContain(problem)
}, 600_000)

// The checks of the walks are checks: a rule that does something wrong is found, each by the check that names what it
// did. The wrong rules are the right one with one step wrapped (`wrap`); the right rule passes the same walk.
type Rule = ReturnType<typeof rule>
/** a source of draws that gives the same schedules in every run */
const seeded = (seed: number) => () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32)

/** A rule that, after each of its steps that leaves a state with `when`, changes that state with `change`: a wrong rule
 *  made of the right one by one wrapped step (the walks bring a state to rest by the rule's own steps). */
const afterEachStep = (when: (s: State) => boolean, change: (s: State) => void) => (r: Rule): Rule => ({
  ...r,
  apply: (s, e) => {
    const n = r.apply(s, e)
    if (!when(n.state)) return n
    const state = JSON.parse(JSON.stringify(n.state)) as State
    change(state)
    return { ...n, state }
  },
})
const upgraded = (s: State): boolean => !s.people.a.old && !s.people.b.old

// (c) Every opening writes no candidates. The rule's own promise (the joins its candidates give) is then empty and
// kept; what the schedule founds is not.
const noCandidates = (r: Rule): Rule => ({
  ...r,
  apply: (s, e) => {
    const n = r.apply(s, e)
    if (!('open' in e)) return n
    const state = JSON.parse(JSON.stringify(n.state)) as State
    state.people[e.on[0] as 'a' | 'b'].candidates[e.open] = []
    return { ...n, state }
  },
})
test('a rule whose openings write no candidates is found by what the schedule founds', () => {
  const two = walk({ tuples: ['t1', 't2'] }, undefined, noCandidates)
  expect(two.problems).toContain('a device does not show a join the schedule founds')
  expect(two.problems).not.toContain('a device does not show a join both relations hold')
  const three = draw({ tuples: ['t1', 't2', 't3'] }, 300, { random: seeded(1), wrap: noCandidates })
  expect(three.problems).toContain('a device does not show a join the schedule founds')
  expect(draw({ tuples: ['t1', 't2', 't3'] }, 300, { random: seeded(1) }).problems).toEqual([])
}, 240_000)

// (d) At rest, where nothing was united, the rule unites tuples on every device: on all four alike, so the two people
// agree. A join no opening device founded.
const joinsAtRest = (pairs: string[]) => afterEachStep(
  (s) => Object.values(s.devices).every((d) => d.united.length === 0 && d.owed.length === 0 && d.tuples.length === pairs.length + 1) && s.people.a.waiting.length + s.people.b.waiting.length === 0,
  (s) => { for (const d of Object.values(s.devices)) d.united = [...pairs] },
)
test('a rule that unites tuples nothing founded is found, also where the two people agree', () => {
  const two = walk({ tuples: ['t1', 't2'] }, undefined, joinsAtRest(['t1+t2']))
  expect(two.problems).toEqual(['a device shows a join the schedule does not found'])
  const three = draw({ tuples: ['t1', 't2', 't3'] }, 300, { random: seeded(1), wrap: joinsAtRest(['t1+t2', 't1+t3']) })
  expect(three.problems).toContain('a device shows a join the schedule does not found')
}, 240_000)

// (e) A key that is gone excuses the pairs that need it, not the run: with only the key of z gone on a, a rule that
// splits the intact chain x-y on a is found.
const X_Y_Z: Side = { chains: [['x', 'y'], ['z']], candidates: { x: [], y: [], z: [] } }
const splitsTheChain = afterEachStep(upgraded, (s) => { s.devices.a1.legacy = []; s.devices.a1.united = [] })
test.each([[[]], [['z']]] as const)('a chain split on one side is found where the keys gone are %j', (gone) => {
  const setup: Setup = { tuples: ['x', 'y', 'z'], single: true, begin: { a: { ...X_Y_Z, gone: [...gone] }, b: X_Y_Z } }
  expect(walkCarried(setup, { ticks: 0, drops: 0, wakes: 0 }).problems).toEqual([])
  const wrong = walkCarried(setup, { ticks: 0, drops: 0, wakes: 0 }, splitsTheChain).problems
  expect(wrong.some((p) => p.startsWith('a chain carried over is not one relationship on its own side'))).toBe(true)
  expect(wrong.some((p) => p.startsWith('with every sign of life given, the two people hold different relationships'))).toBe(true)
}, 240_000)

// (f) A departure that drops what is under way: the mappings the person still owed over a pair with an end that left.
test('a departure that drops the mappings under way is found by the walk, not only by the number of states', () => {
  const o = walkDeparture({ tuples: ['t1', 't2'], single: true }, {}, wrong((_b, n, e) => { n.people[e.on[0] as 'a' | 'b'].late = {} }))
  expect(o.problems).toContain('a departure did not keep under way the mappings the person still owed over a pair with an end that left')
  expect(o.problems).toContain('a departure took from the counterpart a mapping it could fetch before')
}, 240_000)

// A rule that grants itself the key exception: it splits a relationship on a and marks the key of x as gone, although
// the setup gave every key. Which keys are gone is taken from the setup, never from a device.
const XY_APART: Side = { chains: [['x'], ['y']], candidates: { x: [], y: ['x'] }, kept: ['y'] }
const splitsAndClaimsAKeyGone = afterEachStep(upgraded, (s) => { s.devices.a1.united = []; s.devices.a1.gone = ['x'] })
test('a rule that marks a key gone the setup did not let go does not escape the checks', () => {
  const setup: Setup = { tuples: ['x', 'y'], single: true, begin: { a: XY_APART, b: XY_APART } }
  expect(walkCarried(setup, { ticks: 0, drops: 0, wakes: 0 }).problems).toEqual([])
  const wrong = walkCarried(setup, { ticks: 0, drops: 0, wakes: 0 }, splitsAndClaimsAKeyGone).problems
  expect(wrong.some((p) => p.startsWith('a device holds other keys as gone than the setup let go'))).toBe(true)
  expect(wrong.some((p) => p.startsWith('with every sign of life given, the two people hold different relationships'))).toBe(true)
}, 240_000)

// A key really gone on a excuses only what a cannot do. b holds both keys of the chain x-y and owes its mapping over
// it; a can never verify it (that needs the key of x), so nothing can settle it: b keeps owing it, or it rests. A rule
// that drops b's debt is found. With all keys the debt is settled by a's acknowledgement and nothing is owed at the
// end: the two cases are told apart by the setup's keys, not by where the rule filed the pair.
const dropsTheDebtOfB = afterEachStep(upgraded, (s) => { s.devices.b1.owed = [] })
test('with a key gone on one side, the other side is still held to the mapping it owes', () => {
  const chain = (gone: string[]): Setup => ({ tuples: ['x', 'y'], single: true, begin: { a: { chains: [['x', 'y']], candidates: {}, gone }, b: { chains: [['x', 'y']], candidates: {} } } })
  const right = walkCarried(chain(['x']), { ticks: 0, drops: 0, wakes: 0 })
  expect([right.problems, Object.keys(right.revived)]).toEqual([[], ['a: xy head y | b: xy head y owes x+y']])
  const wrong = walkCarried(chain(['x']), { ticks: 0, drops: 0, wakes: 0 }, dropsTheDebtOfB).problems
  expect(wrong.some((p) => p.startsWith('a mapping the other side cannot verify is no longer owed or resting'))).toBe(true)
  // with all keys the mapping is verified and acknowledged: the same walk ends with nothing owed, and that is right
  const whole = walkCarried(chain([]), { ticks: 0, drops: 0, wakes: 0 })
  expect([whole.problems, Object.keys(whole.revived)]).toEqual([[], ['a: xy head y | b: xy head y']])
}, 240_000)

// A rule with its rank comparison turned round: the head of a relationship is its tuple of the lowest rank. The
// grouping is the same; the head is not. The wrapped rule is the rule over the reversed rank, which is exactly that.
const rankTurnedRound = (setup: Setup) => (): Rule => rule({ ...setup, rank: [...(setup.rank ?? setup.tuples)].reverse() })
test('a rule that names the wrong head is found: by the head the schedule\'s order gives', () => {
  const single: Setup = { tuples: ['t1', 't2'], single: true }
  expect(walk(single).problems).toEqual([])
  expect(walk(single, undefined, rankTurnedRound(single)).problems).toEqual(['a device names as head a tuple that is not the highest-ranked of its relationship'])
  const two: Setup = { tuples: ['t1', 't2'] }
  expect(walk(two, undefined, rankTurnedRound(two)).problems).toContain('a device names as head a tuple that is not the highest-ranked of its relationship')
  const three: Setup = { tuples: ['t1', 't2', 't3'] }
  expect(draw(three, 300, { random: seeded(1), wrap: rankTurnedRound(three) }).problems).toContain('a device names as head a tuple that is not the highest-ranked of its relationship')
  const apart: Setup = { tuples: ['p', 'x'], single: true, ackApart: true, begin: { a: APART, b: APART } }
  expect(walkCarried(apart).problems).toEqual([])
  expect(walkCarried(apart, undefined, rankTurnedRound(apart)).problems.some((p) => p.startsWith('with every sign of life given, a relationship does not have the head the setup gives it'))).toBe(true)
}, 600_000)

// Round 83 of the review: the oracle takes from the rule only what can be observed (the complete list of heads, the
// behaviour on waking), and the expectation from the setup and the schedule.
const CHAIN_X_GONE_ON_A: Setup = { tuples: ['x', 'y'], single: true, begin: { a: { chains: [['x', 'y']], candidates: {}, gone: ['x'] }, b: { chains: [['x', 'y']], candidates: {} } } }
const NO_BUDGET = { ticks: 0, drops: 0, wakes: 0 }

// B forgets the mapping it owes and files the pair as lapsed instead: the label "rests" is not taken for the debt. A
// pair that rests must be owed again once a sign of life wakes it.
test('a debt filed as resting that does not come back when woken is found', () => {
  expect(walkCarried(CHAIN_X_GONE_ON_A, NO_BUDGET).problems).toEqual([])
  const wrong = walkCarried(CHAIN_X_GONE_ON_A, NO_BUDGET, afterEachStep(upgraded, (s) => { s.devices.b1.owed = []; s.people.b.lapsed = ['x+y'] })).problems
  expect(wrong.some((p) => p.startsWith('a resting mapping is not owed again when a sign of life wakes it'))).toBe(true)
}, 240_000)

// Only a lacks the key of x; b names x instead of the chain's head y. The head the setup gives is checked on every
// device, also on the side that holds all keys.
const namesXOnTheWholeSide = (r: Rule): Rule => ({ ...r, heads: (d, ack) => (d.gone.length === 0 && d.tuples.length === 2 ? ['x'] : r.heads(d, ack)) })
test('a wrong head of a chain carried over is found on the side that holds all keys', () => {
  const wrong = walkCarried(CHAIN_X_GONE_ON_A, NO_BUDGET, namesXOnTheWholeSide).problems
  expect(wrong.some((p) => p.startsWith('with every sign of life given, a relationship does not have the head the setup gives it'))).toBe(true)
}, 240_000)

// A device names, for one relationship, the right head and another one too. The complete list is read.
test('a second head named for one relationship is found: the complete list of heads is read', () => {
  const single: Setup = { tuples: ['t1', 't2'], single: true }
  const extra = (r: Rule): Rule => ({ ...r, heads: (d, ack) => { const h = r.heads(d, ack); return h.length === 1 && d.tuples.length === 2 ? [...h, 't1'].sort() : h } })
  expect(draw(single, 60, { random: seeded(1) }).problems).toEqual([])
  expect(draw(single, 60, { random: seeded(1), wrap: extra }).problems).toContain('a device names as head a tuple that is not the highest-ranked of its relationship')
}, 240_000)

// A rule whose steps never bring a state to rest: a sync that always has an effect. The walk bounds the steps and says
// so instead of hanging.
test('a run that never comes to rest is reported, not waited for', () => {
  const single: Setup = { tuples: ['t1', 't2'], single: true }
  const restless = (r: Rule): Rule => ({
    ...r,
    events: function * (s, openings) { yield * r.events(s, openings); yield { sync: 'a1', to: 'a2' } },
    apply: (s, e) => ('sync' in e && !r.possible(s, e) ? { state: s, effect: true } : r.apply(s, e)),
  })
  expect(walk(single, undefined, restless).problems).toContain('the run did not come to rest')
  expect(walk(single).problems).toEqual([])
}, 240_000)

// Round 84 of the review: the oracle keeps its own book of what is owed and binds each debt to a concrete shipment it
// saw fetched and acknowledged; and it executes the inputs the schedule says are due itself, reporting a refusal there.
const CHAIN_XY: Setup = { tuples: ['x', 'y'], single: true, begin: { a: { chains: [['x', 'y']], candidates: {} }, b: { chains: [['x', 'y']], candidates: {} } } }

// Both people drop the debt their chain gave them right after the second upgrade: no mapping is ever fetched, and the
// end looks the same as the right one.
test('debts dropped by both after the upgrades are found by the book: no shipment fulfilled them', () => {
  const right = walkCarried(CHAIN_XY, NO_BUDGET)
  expect(right.problems).toEqual([])
  const wrong = walkCarried(CHAIN_XY, NO_BUDGET, afterEachStep(upgraded, (s) => { s.devices.a1.owed = []; s.devices.b1.owed = [] })).problems
  expect(wrong.some((p) => p.startsWith("with every sign of life given, a mapping the setup says is owed was not fetched and acknowledged (a's mapping over x+y, b's mapping over x+y)"))).toBe(true)
}, 240_000)

// Only b drops its debt, all keys there: a's mapping stays unanswered, and b's was never sent. Both are reported.
test('only b drops its debt, all keys there: reported', () => {
  const wrong = walkCarried(CHAIN_XY, NO_BUDGET, afterEachStep(upgraded, (s) => { s.devices.b1.owed = [] })).problems
  expect(wrong.some((p) => p.startsWith('with every sign of life given and all keys there, a mapping is still owed or rests'))).toBe(true)
  expect(wrong.some((p) => p.includes("b's mapping over x+y"))).toBe(true)
}, 240_000)

// The rule refuses every sign of life, and says the resting pair is owed anyway. The walk gives the sign of life the
// script says is due (the debt rests: the time passed after it arose) and reports the refusal at that step.
test('a sign of life the script says is due and the rule refuses is reported, whatever the rule says is owed', () => {
  const setup: Setup = { ...CHAIN_X_GONE_ON_A }
  expect(walkCarried(setup, { ticks: 1, drops: 0, wakes: 0 }).problems).toEqual([])
  const refuses = (r: Rule): Rule => ({
    ...r,
    possible: (s, e) => !('wake' in e) && r.possible(s, e),
    outstanding: (s, p) => (p === 'b' && s.people.b.dormant.includes('x+y') ? ['x+y'] : r.outstanding(s, p)),
  })
  expect(walkCarried(setup, { ticks: 1, drops: 0, wakes: 0 }, refuses).problems).toContain('a due sign of life was refused: b for x+y')
}, 240_000)

// The rule refuses b's upgrade once a upgraded (one order of the two upgrades vanishes), or every upgrade of b (no end
// is reached at all). The upgrades are the schedule's to give; a refusal is reported at that step.
test('an upgrade the schedule says is due and the rule refuses is reported, and a walk that judges nothing says so', () => {
  const after = walkCarried(CHAIN_XY, NO_BUDGET, (r) => ({ ...r, possible: (s, e) => !('upgrade' in e && e.upgrade === 'b' && !s.people.a.old) && r.possible(s, e) })).problems
  expect(after).toContain("the upgrade of b was refused after a's")
  const never = walkCarried(CHAIN_XY, NO_BUDGET, (r) => ({ ...r, possible: (s, e) => !('upgrade' in e && e.upgrade === 'b') && r.possible(s, e) })).problems
  expect(never).toEqual(expect.arrayContaining(['the upgrade of b was refused', 'no end was judged']))
}, 240_000)

// `expected` is the rule's own promise (the joins its candidates give), not the verdict: a rule that promises nothing
// but behaves rightly is judged by the schedule and its book, and passes.
test('the rule\'s own promise is not the verdict: an empty promise with the right behaviour passes', () => {
  const single: Setup = { tuples: ['t1', 't2'], single: true }
  expect(draw(single, 20, { random: seeded(1), wrap: (r) => ({ ...r, expected: () => [] }) }).problems).toEqual([])
})

// Round 85 of the review, the ledger built anew: a shipment is a fetch the receiving device booked and an acknowledgement
// by a step that gives one; a debt that cannot be verified is one notion, for the book and for what stays owed; a due
// input that changes nothing is reported; the walk gives the signs of life the book says are due; a fresh probe makes no
// sign of life due; and the tuple a carried mapping travels on is the setup's.

// At a fetch of a mapping only the sender is given its acknowledgement; the receiver books nothing. With the
// acknowledgement apart, the rule gives it in the step of the fetch, so that none is ever fetched.
test.each([
  ['the sender is acknowledged and the receiver books nothing', false, 'onlyAck'],
  ['the acknowledgement apart is given without being fetched', true, 'immediate'],
] as const)('an acknowledgement without its shipment is found: %s', (_name, ackApart, mode) => {
  const setup: Setup = { ...CHAIN_XY, ackApart }
  expect(walkCarried(setup, NO_BUDGET).problems).toEqual([])
  const wrong = walkCarried(setup, NO_BUDGET, (r) => ({
    ...r,
    apply: (s, e) => {
      if (!('fetchMapping' in e)) return r.apply(s, e)
      if (mode === 'immediate') return rule({ ...setup, ackApart: false }).apply(s, e)
      const n = JSON.parse(JSON.stringify(s)) as State, p = e.on[0] === 'a' ? 'b' : 'a'
      n.people[p].acknowledged.push(e.fetchMapping)
      return { state: n, effect: true }
    },
  })).problems
  expect(wrong.some((p) => p.includes('acknowledged by a step that gives no acknowledgement'))).toBe(true)
  if (mode === 'onlyAck') expect(wrong.some((p) => p.startsWith('with every sign of life given, a mapping the setup says is owed was not fetched and acknowledged'))).toBe(true)
}, 240_000)

// The same state by a wrong step: while an acknowledgement is on its way to the sender, a fetch of the same mapping
// again gives the sender the state a fetch of that acknowledgement would give. Every state it reaches is one a right
// step reaches too, so no path the ends are judged by holds the step: it is found at the step itself. (On one device
// only: given on both, the wrong step is on a path of its own and the ends show it without this.)
test.each([
  ['walk', { tuples: ['x', 'y'], single: true, ackApart: true } as Setup],
  ['walkCarried', { ...CHAIN_XY, ackApart: true } as Setup],
] as const)('an acknowledgement given by a step that reaches a known state is found: %s', (which, setup) => {
  let given = 0
  const wrap = (r: ReturnType<typeof rule>): ReturnType<typeof rule> => ({
    ...r,
    apply: (s, e) => {
      if (!('fetchMapping' in e)) return r.apply(s, e)
      const sender = e.on[0] === 'a' ? 'b' : 'a', ack = { fetchAck: e.fetchMapping, on: `${sender}1` } as Event
      const right = r.apply(s, e)
      // (only a fetch that changes nothing: the wrong step adds no state of its own to the walk)
      if (e.on !== 'b1' || right.effect || !s.people[sender].ackWaiting.includes(e.fetchMapping) || !r.possible(s, ack)) return right
      given++
      return r.apply(s, ack)
    },
  })
  const run = (w?: typeof wrap): string[] => (which === 'walk' ? walk(setup, undefined, w) : walkCarried(setup, NO_BUDGET, w)).problems
  expect(run()).toEqual([])
  const wrong = run(wrap)
  expect(given).toBeGreaterThan(0)
  expect(wrong.some((p) => p.includes('acknowledged by a step that gives no acknowledgement'))).toBe(true)
}, 240_000)

// A was left z–x–y, B x–z–y, both without the key of z. A owes x+y; B has no ground to verify it. The right rule keeps
// A's debt (owed or resting) and passes; a rule that drops it at A's upgrade is found.
test('a debt the other side has no ground to verify stays owed: the right rule passes, a rule that drops it is found', () => {
  const setup: Setup = { single: true, tuples: ['x', 'y', 'z'], begin: { a: { chains: [['z', 'x', 'y']], gone: ['z'], candidates: {} }, b: { chains: [['x', 'z', 'y']], gone: ['z'], candidates: {} } } }
  expect(walkCarried(setup, NO_BUDGET).problems).toEqual([])
  const drops = (r: Rule): Rule => ({ ...r, apply: (s, e) => { const n = r.apply(s, e); if ('upgrade' in e && e.upgrade === 'a') n.state.devices.a1.owed = []; return n } })
  const wrong = walkCarried(setup, NO_BUDGET, drops).problems
  expect(wrong.some((p) => p.startsWith('a mapping the other side cannot verify is no longer owed or resting'))).toBe(true)
}, 240_000)

// The opening of the one tuple on a2 is taken and changes nothing: fewer ends are reached, in silence.
test('a due opening that changes nothing is reported at its step', () => {
  const right = walk({ tuples: ['x'] })
  expect(right.problems).toEqual([])
  const mute = walk({ tuples: ['x'] }, undefined, (r) => ({ ...r, apply: (s, e) => ('open' in e && e.on === 'a2' ? { state: s, effect: false } : r.apply(s, e)) }))
  expect(mute.problems).toContain('a due input had no effect: {"open":"x","on":"a2"}')
  expect(mute.judged).toBeLessThan(right.judged)
}, 240_000)

// A earlier had a hit on p+x. The time passes, then the probe on x arrives fresh: the pair is owed again by itself, and
// the right rule refuses a sign of life for it. The book demands none.
test('after a fresh probe no sign of life is due: the right rule, which refuses one, passes', async () => {
  const { setup } = (await import('../src/lab/wiedererkennung/traces/lapsed-and-a-new-probe.json')).default as unknown as { setup: Setup }
  const found = JSON.parse(JSON.stringify(setup)) as Setup
  ;(found.begin as Record<'a' | 'b', Side>).a.found = { 'p+x': 'x' }
  expect(walkCarried(setup, { ticks: 1, drops: 0, wakes: 1 }).problems).toEqual([])
  expect(walkCarried(found, { ticks: 1, drops: 0, wakes: 1 }).problems).toEqual([])
}, 240_000)

// B's resting debt is kept where the rule's lists do not show it while A is old; the sign of life the book says is due
// is taken and does nothing. The walk gives that sign of life itself.
test('a resting debt kept out of the lists: the sign of life the book says is due is given, and that it does nothing is reported', () => {
  const side: Side = { chains: [['x', 'y']], candidates: {} }
  const setup: Setup = { tuples: ['x', 'y'], single: true, begin: { a: { ...side, gone: ['x'] }, b: side } }
  type Hidden = State & { sleepingB?: string[] }
  const decode = (s: Hidden): State => { if (!s.sleepingB) return s; const t = JSON.parse(JSON.stringify(s)) as Hidden; t.people.b.dormant = t.sleepingB as string[]; delete t.sleepingB; return t }
  const encode = (s: State): Hidden => { if (!s.people.a.old || !s.people.b.dormant.length) return s; const t = JSON.parse(JSON.stringify(s)) as Hidden; t.sleepingB = t.people.b.dormant; t.people.b.dormant = []; return t }
  let given = 0
  const hides = (r: Rule): Rule => ({
    ...r,
    possible: (s, e) => r.possible(decode(s), e),
    events: (s, openings) => r.events(decode(s), openings),
    outstanding: (s, p) => r.outstanding(decode(s), p),
    apply: (s, e) => {
      if ('wake' in e && s.people.a.old) { given++; if ((s as Hidden).sleepingB) return { state: s, effect: false } }
      const n = r.apply(decode(s), e)
      return { ...n, state: encode(n.state) }
    },
  })
  expect(walkCarried(setup, { ticks: 1, drops: 0, wakes: 1 }).problems).toEqual([])
  const wrong = walkCarried(setup, { ticks: 1, drops: 0, wakes: 1 }, hides).problems
  expect(given).toBeGreaterThan(0)
  expect(wrong).toContain('a due input had no effect: {"wake":"x+y","of":"b"}')
}, 240_000)

// The chain x–y gives y as the tuple the mapping over x+y travels on. A departure that leaves it under way on x is
// found by the setup's tuple, whatever the rule says it travels on.
test('a mapping under way after a departure on the wrong tuple is found by the tuple the setup gives', () => {
  expect(walkDeparture(CHAIN_XY).problems).toEqual([])
  const wrong = walkDeparture(CHAIN_XY, {}, (apply) => (s, e) => {
    const n = apply(s, e)
    if (!('depart' in e)) return n
    const state = JSON.parse(JSON.stringify(n.state)) as State, p = e.on[0] as 'a' | 'b'
    for (const x of Object.keys(state.people[p].late)) if (!(x in s.people[p].late)) state.people[p].late[x] = x.split('+').find((t) => t !== state.people[p].late[x]) as string
    return { ...n, state }
  }).problems
  expect(wrong).toContain('a mapping under way after a departure travels on another tuple than the one its debt was founded on')
}, 240_000)

// Two encounters, fixed inputs, the acknowledgement apart, both orders in which B opens. Nothing is read from the rule
// but the state after each step: at the fetch of a mapping the receiving device holds the pair united and the sender
// has no acknowledgement yet, only one on its way; the sender holds it after fetching that. A rule whose receiver
// books nothing fails at the first fetch of a mapping (step 9).
function twoEncounters (r: Rule, setup: Setup, first: 'x' | 'y'): void {
  let s = start(setup), i = 0
  const step = (e: Parameters<Rule['apply']>[1]): void => { i++; const n = r.apply(s, e); expect(n.effect, `effect at step ${i}`).toBe(true); s = n.state }
  for (const [on, open] of [['a1', 'x'], ['a1', 'y'], ['b1', first], ['b1', first === 'x' ? 'y' : 'x']] as const) step({ open, on })
  for (const on of ['a1', 'b1'] as const) for (const fetchProbe of ['x', 'y']) step({ fetchProbe, on })
  for (const [on, p] of [['a1', 'b'], ['b1', 'a']] as const) {
    step({ fetchMapping: 'x+y', on })
    expect(s.devices[on].united, `the receiver booked it, step ${i}`).toEqual(['x+y'])
    expect([s.people[p].acknowledged, s.people[p].ackWaiting]).toEqual([[], ['x+y']])
    step({ fetchAck: 'x+y', on: `${p}1` })
    expect(s.people[p].acknowledged).toEqual(['x+y'])
  }
  for (const on of ['a1', 'b1'] as const) {
    expect(relationshipsOf(s, on)).toEqual([['x', 'y']])
    expect(r.heads(s.devices[on], s.people[on[0] as 'a' | 'b'].acknowledged)).toEqual(['y'])
  }
}
const relationshipsOf = (s: State, d: 'a1' | 'b1'): string[][] => { const dev = s.devices[d]; return dev.united.includes('x+y') ? [[...dev.tuples].sort()] : dev.tuples.map((t) => [t]) }
test.each(['x', 'y'] as const)('two encounters, B opens %s first: the receiver books the mapping before the sender has its acknowledgement; a rule whose receiver books nothing fails at step 9', (first) => {
  const setup: Setup = { tuples: ['x', 'y'], single: true, ackApart: true }
  const right = rule(setup)
  twoEncounters(right, setup, first)
  const booksNothing: Rule = { ...right, apply: (s, e) => { const n = right.apply(s, e); if (!('fetchMapping' in e)) return n; const state = JSON.parse(JSON.stringify(n.state)) as State; state.devices[e.on].united = []; return { ...n, state } } }
  expect(() => twoEncounters(booksNothing, setup, first)).toThrow(/the receiver booked it, step 9/)
})

// An acknowledgement takes a pair out of its rest, also where it comes in the step of the fetch (no acknowledgement
// apart): the time passed for A, a sign of life sent its mapping once more, B verified it. A rule that leaves the pair
// filed as resting after that is found: it rests, and no sign of life makes it owed again.
test('a pair acknowledged in the step of the fetch rests no more; a rule that leaves it resting is found', () => {
  const budget = { ticks: 1, drops: 0, wakes: 1 }
  expect(walkCarried(CHAIN_XY, budget).problems).toEqual([])
  const staysResting = (r: Rule): Rule => ({
    ...r,
    apply: (s, e) => {
      const n = r.apply(s, e)
      if (!('fetchMapping' in e)) return n
      const p = e.on[0] === 'a' ? 'b' : 'a'
      if (!s.people[p].dormant.includes(e.fetchMapping) || !n.state.people[p].acknowledged.includes(e.fetchMapping)) return n
      const state = JSON.parse(JSON.stringify(n.state)) as State
      state.people[p].dormant = [e.fetchMapping]
      return { ...n, state }
    },
  })
  const wrong = walkCarried(CHAIN_XY, budget, staysResting).problems
  expect(wrong.some((p) => p.startsWith('with every sign of life given and all keys there, a mapping is still owed or rests'))).toBe(true)
}, 240_000)
