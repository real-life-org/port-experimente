import { readdirSync, readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { MUTANTS_B2, WALK_BLIND_B2 } from '../src/lab/wecken/mutants'
import { type Event, type MutationB2 } from '../src/lab/wecken/register'
import { buildB2 } from '../src/lab/wecken/register-forget'
import { SETUPS_B2, type NameB2 } from '../src/lab/wecken/register-setups'
import { fails, replay, restOf, type Trace } from '../src/lab/wecken/register-traces'
import { walk } from '../src/lab/wecken/register-walk'

// Flow B2, deleting and restarting (src/lab/wecken/register.ts, SETUPS_B2): a check of a model, not of the library.
// Built as B1 is (tests/wecken-b1.test.ts). Counts, open limits and traces are pinned.
const expected = JSON.parse(readFileSync(new URL('../src/lab/wecken/forget-walk.expected.json', import.meta.url), 'utf8')) as Record<string, unknown>
const dir = new URL('../src/lab/wecken/traces-b2/', import.meta.url)
const files = readdirSync(dir).filter((f) => f.endsWith('.json')).sort()
const traces = files.map((f) => JSON.parse(readFileSync(new URL(f, dir), 'utf8')) as Trace)

test.each(Object.keys(SETUPS_B2) as NameB2[])('setup %s: every schedule keeps flow B2', (name) => {
  const o = walk(SETUPS_B2[name])
  expect(o.problems).toEqual([])
  expect(o).toEqual(expected[name])
}, 600_000)

test.each(Object.keys(MUTANTS_B2) as MutationB2[])('mutation %s: the walk finds it, or says why it cannot', (m) => {
  const { setup, walk: words } = MUTANTS_B2[m], problems = walk({ ...SETUPS_B2[setup], mutate: m }).problems
  if (m in WALK_BLIND_B2) { expect(words).toBeUndefined(); expect(problems).toEqual([]) } else expect(problems).toContain(words)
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
  const fresh = (JSON.parse(JSON.stringify(buildB2())) as Trace[]).sort((x, y) => x.name.localeCompare(y.name))
  expect([...traces].sort((x, y) => x.name.localeCompare(y.name))).toEqual(fresh)
}, 600_000)

test('the page names every trace, and only traces that exist', () => {
  const page = readFileSync(new URL('../src/lab/wecken/FORGETTING.md', import.meta.url), 'utf8')
  const named = [...new Set([...page.matchAll(/traces-b2\/([A-Za-z0-9-]+\.json)/g)].map((m) => m[1] as string))].sort()
  expect(named).toEqual(files)
})

// N4 (Anton, 20 December 2026): after the deregistration took effect, an entry comes back only through an order sent
// before it, or a gateway state rolled back; C is told the identity is gone on the device (N7).
test('the limit of N4: only an order sent before the deletion, or an older gateway state, brings an entry back', () => {
  const t = traces.find((x) => x.name === 'late-set-after-the-deletion') as Trace, del = t.steps.findIndex((s) => 'del' in s)
  const sentAfter = t.steps.slice(del + 1).flatMap((s) => s.effect.sent ?? [])
  const cleared = t.steps.findIndex((s, i) => i > del && 'land' in s && !s.reach.accounts.a1?.set)
  const back = t.steps.findIndex((s, i) => i > cleared && !!s.reach.accounts.a1?.set)
  expect(sentAfter).toEqual([])
  expect(cleared).toBeGreaterThan(del)
  expect(back).toBeGreaterThan(cleared)
  expect(t.steps[back]?.reach.deleted).toEqual(['i1'])
  const g = traces.find((x) => x.name === 'older-snapshot-after-the-deletion') as Trace, r = g.steps.findIndex((s) => 'restart' in s)
  expect(g.steps.slice(g.steps.findIndex((s) => 'del' in s) + 1).flatMap((s) => s.effect.sent ?? [])).toEqual([])
  // the last identity gone, the channel was given up: the handle's channel is an old one
  expect(g.steps[r - 1]?.reach.others).toEqual([{ h: 'h1', allow: '', channel: 'old' }])
  expect(g.steps[r]?.reach.others).toEqual([{ h: 'h1', allow: 'M', channel: 'old' }])
})

test.each(Object.keys(MUTANTS_B2) as MutationB2[])('a player that %s fails an exported trace', (m) => {
  expect(traces.some((t) => fails(t, m))).toBe(true)
})
