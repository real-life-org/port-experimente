import { readdirSync, readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { MUTANTS_B, WALK_BLIND_B } from '../src/lab/wecken/mutants'
import { start, step, type Event, type MutationB1 as MutationB, type Order, type State } from '../src/lab/wecken/register'
import { SETUPS_B, type NameB } from '../src/lab/wecken/register-setups'
import { build, CASES, fails, replay, restOf, type Trace } from '../src/lab/wecken/register-traces'
import { own, reliable, walk } from '../src/lab/wecken/register-walk'

// Flow B1, registering and changing (src/lab/wecken/register.ts): a check of a model, not of the library. What must
// never happen is checked at every transition, Z3 and the work to its end in every state. Counts and traces are pinned.
const expected = JSON.parse(readFileSync(new URL('../src/lab/wecken/register-walk.expected.json', import.meta.url), 'utf8')) as Record<string, unknown>
const dir = new URL('../src/lab/wecken/traces-b1/', import.meta.url)
const files = readdirSync(dir).filter((f) => f.endsWith('.json')).sort()
const traces = files.map((f) => JSON.parse(readFileSync(new URL(f, dir), 'utf8')) as Trace)

test.each(Object.keys(SETUPS_B) as NameB[])('setup %s: every schedule keeps flow B1', (name) => {
  const o = walk(SETUPS_B[name])
  expect(o.problems).toEqual([])
  expect(o).toEqual(expected[name])
}, 600_000)

// Every faulty player, walked in its setup: the walk finds it with the words it says there, or it is named in
// WALK_BLIND_B with the reason.
test.each(Object.keys(MUTANTS_B) as MutationB[])('mutation %s: the walk finds it, or says why it cannot', (m) => {
  const { setup, walk: words } = MUTANTS_B[m], problems = walk({ ...SETUPS_B[setup], mutate: m }).problems
  if (m in WALK_BLIND_B) { expect(words).toBeUndefined(); expect(problems).toEqual([]) } else expect(problems).toContain(words)
}, 600_000)

test.each(traces.map((t) => [t.name, t] as const))('trace %s replays to what it expects, at rest', (_name, t) => {
  const run = replay(t.setup, t.steps as Event[])
  expect(run.trail[0]?.ready).toEqual(t.begin)
  expect(run.steps).toEqual(t.steps)
  expect(restOf(run.state)).toEqual(t.rest)
  expect(run.state.ready).toEqual([])
  expect(run.state.fly).toEqual({})
})

test('the trace files are what the walk gives today', () => {
  const fresh = (JSON.parse(JSON.stringify(build())) as Trace[]).sort((x, y) => x.name.localeCompare(y.name))
  expect([...traces].sort((x, y) => x.name.localeCompare(y.name))).toEqual(fresh)
}, 600_000)

test('the page names every trace, and only traces that exist', () => {
  const page = readFileSync(new URL('../src/lab/wecken/REGISTERING.md', import.meta.url), 'utf8')
  const named = [...new Set([...page.matchAll(/traces-b1\/([A-Za-z0-9-]+\.json)/g)].map((m) => m[1] as string))].sort()
  expect(named).toEqual(files)
})

// N4 (Anton, 20 December 2026): after a confirmed deregistration a ring is possible again only through an order sent
// before it; the trace shows that, and the one after it shows the repair.
test('the limit of N4: only orders sent before the deregistration bring the entry back', () => {
  const t = traces.find((x) => x.name === 'deregistration-overtaken') as Trace, forbid = t.steps.findIndex((s) => 'forbid' in s)
  const back = t.steps.findIndex((s, i) => i > forbid && s.reach.accounts.a1?.gateway === 'allows' && !!s.reach.accounts.a1.set)
  const sentAfter = t.steps.slice(forbid).flatMap((s) => s.effect.sent ?? []).filter((x) => x.v !== '')
  expect(back).toBeGreaterThan(forbid)
  expect(sentAfter).toEqual([])
  expect((traces.find((x) => x.name === 'deregistration-overtaken-repaired') as Trace).rest.med).toEqual({ a1: '' })
})

// A trace binds only if a wrong player fails it.
test.each(Object.keys(MUTANTS_B) as MutationB[])('a player that %s fails an exported trace', (m) => {
  expect(traces.some((t) => fails(t, m))).toBe(true)
})

// Astra 31, D12: two accounts set up; notifications forbidden; the clearing of a1 lost and timed out; allowed again;
// a1 ends before the set goes out. The wait of a1 was for another value: the clearing goes out at once, no login needed.
test('a change of the wanted value ends a wait (D12)', () => {
  const setup = { ids: { i1: ['a1', 'a2'] }, fifo: true as const, limit: { toggles: 2, losses: 1, timeouts: 1, ends: 1 } }
  const go = (s: State, e: Event): State => step(setup, s, e) as State
  let s = reliable(setup, start(setup)) as State
  s = go(s, { forbid: true })
  while (s.ready[0]) s = go(s, { send: s.ready[0].o })
  const clear = s.net.find((x) => x.t === 'm:a1') as Order
  s = go(go(s, { lose: clear.o }), { timeout: 'm:a1' })
  s = go(go(s, { allow: true }), { end: 'a1' })
  const done = own(setup, s) as State
  expect(done.net.some((x) => x.t === 'm:a1' && x.v === '')).toBe(true)
})

// #244: the two overtaking traces claim an order of events, not only an end. Another schedule with the same end (the
// one an earlier build exported) must fail the case's own condition.
test.each([
  ['allowed-again-before-the-old-answer', [{ send: 1 }, { land: 1 }, { reply: 1 }, { send: 1 }, { timeout: 'm:a1' }, { forbid: true }, { send: 2 }, { send: 3 }, { land: 3 }, { reply: 3 }, { allow: true }, { land: 1 }, { reply: 1 }, { send: 2 }, { send: 3 }, { land: 2 }, { land: 3 }, { reply: 2 }, { reply: 3 }]],
  ['late-clearing-lost-stays-wrong', [{ send: 1 }, { land: 1 }, { reply: 1 }, { send: 1 }, { land: 1 }, { reply: 1 }, { send: 2 }, { forbid: true }, { land: 2 }, { send: 3 }, { allow: true }, { reply: 2 }, { timeout: 'm:a1' }, { send: 4 }, { land: 4 }, { land: 3 }, { reply: 4 }, { lose: 3 }]],
] as [string, Event[]][])('trace %s holds its order: another schedule with the same end fails', (name, other) => {
  const c = CASES.find((x) => x.name === name) as (typeof CASES)[number], t = traces.find((x) => x.name === name) as Trace
  const alt = replay(SETUPS_B[c.setup], other)
  expect(restOf(alt.state).med).toEqual(t.rest.med)                         // the same end
  expect(c.want?.(other, alt.state)).toBe(false)                            // but not the order claimed
  const claimed = t.steps.map(({ effect: _e, reach: _r, ...e }) => e as Event)
  expect(c.want?.(claimed, replay(SETUPS_B[c.setup], claimed).state)).toBe(true)
})
