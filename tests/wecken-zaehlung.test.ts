import { expect, test } from 'vitest'
import { checkDraws, checkEdges, checkEqual, checkExamples, checkLarge, checkLeak, checkMixing, checkNoBasis, checkPins, checkRights, checkRightsWithoutKey, checkSampler, checkUndetermined } from '../src/lab/wecken-zaehlung/checks'
import { gateway, open, TOKEN_LEN } from '../src/lab/wecken-zaehlung/rights'

// The study's machinery (src/lab/wecken-zaehlung/README.md). How strongly counts link accounts is a number of the
// study, not a test; these hold that the numbers mean what they say.

test('(a) the worked examples come out exactly', () => {
  expect(checkExamples()).toEqual([])
})

test('the wake sampler agrees with the exact enumeration on small worlds', () => {
  expect(checkSampler()).toEqual([])
}, 120_000)

test('(b) a token naming the relationship handle is linked nearly completely', () => {
  expect(checkLeak()).toEqual([])
}, 120_000)

test('(c) worlds with all counts equal land at the reference', () => {
  expect(checkEqual()).toEqual([])
}, 120_000)

test('part 2: rights per contact, and the counter-runs', () => {
  expect(checkRights().problems).toEqual([])
}, 60_000)

test('the gateway reading never throws on broken input', () => {
  const g = gateway(), keys = new Map([[1, new Uint8Array(32)]])
  const broken = [new Uint8Array(0), new Uint8Array(32 + 12 + TOKEN_LEN + 16), new Uint8Array(32 + 12 + TOKEN_LEN + 16).fill(255), new Uint8Array(500)]
  for (const b of broken) expect(open(g, b, keys, 1).ok).toBe(false)
})

test('where the evidence is missing, every pair is undetermined (nothing fits, over the limit, a sampled 0)', () => {
  expect(checkUndetermined()).toEqual([])
}, 60_000)

test('part 2 without the gateway key: every count is undetermined, never 0', () => {
  expect(checkRightsWithoutKey()).toEqual([])
})

// Review of #254: each class with its counter-test; the mutations are in tests/wecken-zaehlung-mutations.test.ts.
test('the exact reference and the sampler use the same named assignments', () => {
  expect(checkPins()).toEqual([])
}, 120_000)

test('valid edges are modelled: no deposit wakes, no call, nothing unseen', () => {
  expect(checkEdges()).toEqual([])
}, 120_000)

test('without a basis a share is "—", never 0 %', () => {
  expect(checkNoBasis()).toEqual([])
})

test('maxima by a loop: 2^17 values, 17 accounts on 2 targets', () => {
  expect(checkLarge()).toEqual([])
}, 120_000)

test('only draws possible under the model are counted', () => {
  expect(checkDraws()).toEqual([])
}, 120_000)

test('a row whose chains remember where they began is undetermined', () => {
  expect(checkMixing()).toEqual([])
})
