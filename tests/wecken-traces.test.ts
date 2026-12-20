import { readdirSync, readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import type { Event } from '../src/lab/wecken/rule'
import { build, replay, restOf, type Trace } from '../src/lab/wecken/traces'

const dir = new URL('../src/lab/wecken/traces/', import.meta.url)
const files = readdirSync(dir).filter((f) => f.endsWith('.json')).sort()
const traces = files.map((f) => JSON.parse(readFileSync(new URL(f, dir), 'utf8')) as Trace)

// What another implementation does with a trace: replay the steps, compare every step's effect and the state at rest.
test.each(traces.map((t) => [t.name, t] as const))('trace %s replays to what it expects', (_name, t) => {
  const run = replay(t.setup, t.steps as Event[])
  expect(run.steps).toEqual(t.steps)
  expect(restOf(run.state)).toEqual(t.rest)
  expect(run.state.jobs).toEqual([])                       // no wake job pending at the end
})

test('the trace files are what the walk gives today', () => {
  const fresh = (JSON.parse(JSON.stringify(build())) as Trace[]).sort((x, y) => x.name.localeCompare(y.name))
  expect([...traces].sort((x, y) => x.name.localeCompare(y.name))).toEqual(fresh)
}, 600_000)

test('the page names every trace, and only traces that exist', () => {
  const page = readFileSync(new URL('../src/lab/wecken/WAKING.md', import.meta.url), 'utf8')
  const named = [...new Set([...page.matchAll(/traces\/([a-z-]+\.json)/g)].map((m) => m[1] as string))].sort()
  expect(named).toEqual(files)
})

// The two effects S2 is about, read off the traces: a restart between mark and request costs the request, and a
// restart before the mark does not.
test('a restart costs at most one wake: before the mark nothing is lost, after it the request is', () => {
  const get = (n: string): Trace => traces.find((t) => t.name === n) as Trace
  expect(get('restart-before-the-mark').rest.requests.map((r) => r.qid)).toEqual(['q2'])
  expect(get('restart-between-mark-and-request').rest.requests).toEqual([])
  expect(get('restart-between-mark-and-request').rest.spent).toEqual({ '0>b1': { qid: 'q1', written: 1 } })
})

// For an implementation that holds delivery back until an answer, the answer traces must show a receipt after the
// request: at the request the entry is still open, and it ends with its receipt.
test.each(['delivered-with-no-answer', 'refused-for-its-proof', 'answered-twice', 'one-mailbox-refused', 'acceptance-refused-issue-delivered'])('trace %s: the receipt comes after the request', (name) => {
  const t = traces.find((x) => x.name === name) as Trace, ask = t.steps.findIndex((s) => 'ask' in s)
  expect(Object.values((t.steps[ask] as Trace['steps'][number]).status)).not.toContain('receipt')
  expect(Object.values((t.steps[t.steps.length - 1] as Trace['steps'][number]).status).every((v) => v === 'receipt')).toBe(true)
})

// A trace binds only if a wrong player fails it. Each of these traces, replayed by a rule with one fault, gives
// another step or another end.
test.each([
  ['mark-fails', 'noJobAfterFailedMark'], ['session-ends-between-mark-and-request', 'askWhenDown'],
  ['contact-request-deadline-after-the-mark', 'askLate'], ['acceptance-tolerance-after-the-mark', 'askLate'],
] as const)('trace %s fails a player with the fault %s', (name, mutate) => {
  const t = traces.find((x) => x.name === name) as Trace
  let same = true
  try { const run = replay({ ...t.setup, mutate }, t.steps as Event[]); same = JSON.stringify(run.steps) === JSON.stringify(t.steps) && JSON.stringify(restOf(run.state)) === JSON.stringify(t.rest) } catch { same = false }
  expect(same).toBe(false)
  expect(() => replay(t.setup, t.steps as Event[])).not.toThrow()
})
