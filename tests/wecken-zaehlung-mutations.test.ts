import { expect, test } from 'vitest'
import { checkEqual, type Mutation } from '../src/lab/wecken-zaehlung/checks'

// (d) A faulty attacker that sees the truth, and a faulty oracle that takes the attacker's guesses as the truth: each
// must turn the check "equal counts land at the reference" red.
test.each(['peek', 'trustAttacker'] as Mutation[])('mutation %s turns a check red', (m) => {
  expect(checkEqual(m).length).toBeGreaterThan(0)
}, 120_000)
