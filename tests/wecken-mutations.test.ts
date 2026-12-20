import { expect, test } from 'vitest'
import { walk } from '../src/lab/wecken/enumerate'
import { MUTANTS, WALK_BLIND } from '../src/lab/wecken/mutants'
import type { Mutation } from '../src/lab/wecken/rule'
import { SETUPS } from '../src/lab/wecken/setups'

// Every faulty player of mutants.ts, walked in its setup: the walk must find it, with the words it says there, or the
// mutant is named in WALK_BLIND with the reason (and a trace catches it, tests/wecken-traces.test.ts).
test.each(Object.keys(MUTANTS) as Mutation[])('mutation %s: the walk finds it, or says why it cannot', (m) => {
  const { setup, walk: words } = MUTANTS[m], problems = walk({ ...SETUPS[setup], mutate: m }).problems
  if (m in WALK_BLIND) { expect(words).toBeUndefined(); expect(problems).toEqual([]) } else expect(problems).toContain(words)
}, 600_000)
