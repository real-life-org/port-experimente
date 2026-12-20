import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { walk } from '../src/lab/wecken/enumerate'
import { SETUPS, type Name } from '../src/lab/wecken/setups'

// Every schedule of each setup (src/lab/wecken/enumerate.ts over rule.ts): a
// check of a model, not of the library. What must never happen is checked at
// every transition, Z3 in every state, what must happen in every state with
// no wake job pending. The counts are pinned in walk.expected.json.
const expected = JSON.parse(readFileSync(new URL('../src/lab/wecken/walk.expected.json', import.meta.url), 'utf8')) as Record<string, unknown>

test.each(Object.keys(SETUPS) as Name[])('setup %s: every schedule keeps flow A', (name) => {
  const o = walk(SETUPS[name])
  expect(o.problems).toEqual([])
  expect(o).toEqual(expected[name])
}, 600_000)

// The request is an effect the rule makes, not an event of the world: where an act wakes, states at rest hold one
// (mutation `never` turns the walk red, tests/wecken-mutations.test.ts); where none does, no state holds one.
test('the oracle is not met by asking nothing: requests are there where the rule makes them', () => {
  for (const name of ['message', 'two', 'propose'] as Name[]) expect(Object.keys((expected[name] as { requests: object }).requests)).toContain('1')
  expect(walk({ ...SETUPS.nonwaking }).requests).toEqual({ 0: (expected.nonwaking as { atRest: number }).atRest })
}, 600_000)
