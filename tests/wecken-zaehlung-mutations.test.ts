import { expect, test } from 'vitest'
import type { ClaimMutation } from '../src/lab/wecken-zaehlung/attack'
import { checkEqual, checkRightsWithoutKey, checkUndetermined, type Mutation } from '../src/lab/wecken-zaehlung/checks'

// (d) A faulty attacker that sees the truth, and a faulty oracle that takes the attacker's guesses as the truth: each
// must turn the check "equal counts land at the reference" red.
test.each(['peek', 'trustAttacker'] as Mutation[])('mutation %s turns a check red', (m) => {
  expect(checkEqual(m).length).toBeGreaterThan(0)
}, 120_000)

// Faulty readings of a verdict where the evidence is missing: each must turn the counter-test red.
test.each(['zeroIsExcluded', 'sampledIsCertain'] as ClaimMutation[])('mutation %s turns the undetermined counter-test red', (m) => {
  expect(checkUndetermined(m).length).toBeGreaterThan(0)
}, 60_000)

test('mutation unopenedIsRefused turns the part 2 counter-test red', () => {
  expect(checkRightsWithoutKey('unopenedIsRefused').length).toBeGreaterThan(0)
})
