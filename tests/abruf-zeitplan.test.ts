import { expect, test } from 'vitest'
import { evidence, groups, partner } from '../src/lab/abruf-zeitplan/attack'
import { dayLaw, LIFE, makeUpLater, offShare, phone, pollsOf, readBack, typesOf, type Day, type Life, type Plan } from '../src/lab/abruf-zeitplan/device'
import { cost, EACH, finding, groupWorld, hitOf, leak, PLANS, runsWithPoll } from '../src/lab/abruf-zeitplan/study'
import { rng } from '../src/lab/wecken-zaehlung/rng'

const TODAY = PLANS[0]![1], C8 = PLANS[7]![1], ALIKE = { ...LIFE, grants: [0.6], opens: [8], night: 0 }

test('counter-test: without a counter-measure the linking is found', () => {
  const x = leak(TODAY, LIFE, 28, 20)
  expect([x.choice.says, x.pairs.says, x.crowd.says, x.crowdSure.says]).toEqual(['linked', 'linked', 'linked', 'linked'])
  expect(x.choice.mean).toBeGreaterThan(0.95)
  expect(x.crowd.mean).toBeGreaterThan(0.9)
}, 120_000)

// Brier score of a true posterior: the mean of (q - y)^2 equals the mean of q (1 - q). `told`: the plan the operator
// believes in. Returns the gap in standard errors; one value per world, pairs of a world hang together.
function miscalibration (plan: Plan, told: Plan, life = LIFE, toldLife = LIFE, worlds = 120): number {
  const ev = evidence(told, toldLife), gaps: number[] = []
  for (let seed = 1; seed <= worlds; seed++) {
    // three of the phones, for speed
    const w = groupWorld(plan, life, 28, 500 + seed), at = w.truth.personOf.flatMap((p, i) => (p < 3 ? [i] : []))
    const v = groups(at.map((i) => w.counts[i]!), EACH, told, toldLife, ev)
    if (v.basis === 'none') return Infinity
    let g = 0
    for (let i = 0; i < at.length; i++) for (let j = 0; j < i; j++) { const q = v.q[i * v.n + j]!, y = w.truth.personOf[at[i]!] === w.truth.personOf[at[j]!] ? 1 : 0; g += (q - y) ** 2 - q * (1 - q) }
    gaps.push(g)
  }
  const m = gaps.reduce((a, b) => a + b, 0) / worlds, sd = Math.sqrt(gaps.reduce((s, x) => s + (x - m) ** 2, 0) / (worlds - 1) / worlds)
  return m === 0 ? 0 : Math.abs(m) / sd
}
test.each(PLANS)('the operator knows the plan: its probabilities come true, %s', (_, plan) => {
  // phones that all run alike give little away, so there the probabilities lie between 0 and 1
  for (const life of [LIFE, ALIKE]) expect(miscalibration(plan, plan, life, life)).toBeLessThan(4)
}, 120_000)
test('mutant: an operator that believes in another plan or another life is caught', () => {
  expect(miscalibration(PLANS[2]![1], TODAY, ALIKE, ALIKE)).toBeGreaterThan(4)
  expect(miscalibration(C8, C8, { ...ALIKE, night: 1 }, ALIKE)).toBeGreaterThan(4)
}, 120_000)

test.each(PLANS)('the stated law of a day is the drawn one, %s', (_, plan) => {
  // one type of phone at a time, 4000 days on: every count's share within 5 standard errors, and none impossible
  for (const night of [0, 1]) {
    const life = { ...LIFE, grants: [0.3], opens: [4], night, offStart: 0 }, law = dayLaw(plan, life, typesOf(life)[0]!), r = rng(11), days = phone(r, life, 4000), seen = new Map<number, number>()
    for (const d of days) { const c = pollsOf(r, plan, life, d).length; seen.set(c, (seen.get(c) ?? 0) + 1) }
    let sum = 0
    law.chance.forEach((row, c) => {
      const p = row.reduce((s, x, h) => s + x * law.weight[h]!, 0)
      sum += p
      expect(Math.abs((seen.get(c) ?? 0) / 4000 - p)).toBeLessThan(5 * Math.sqrt(p * (1 - p) / 4000) + 1 / 4000)
    })
    expect(sum).toBeCloseTo(1, 6)
  }
})

test('the exact posterior equals the sum over every split written out', () => {
  const { counts } = groupWorld(C8, LIFE, 28, 3), six = counts.slice(0, 6), ev = evidence(C8, LIFE), v = groups(six, 3, C8, LIFE, ev)
  let all = 0, together = 0
  for (let b = 1; b < 6; b++) for (let c = b + 1; c < 6; c++) {
    const g = [0, b, c], rest = [1, 2, 3, 4, 5].filter((i) => !g.includes(i)), p = Math.exp(ev(g.map((i) => six[i]!)) + ev(rest.map((i) => six[i]!)) - ev([six[0]!]) * 6)
    all += p; if (b === 1) together += p
  }
  expect(v.q[0 * 6 + 1]).toBeCloseTo(together / all, 9)
})

test('counts that say nothing leave every pair at chance; impossible ones leave no verdict', () => {
  const same = Array.from({ length: 9 }, () => new Array<number>(28).fill(8)), v = groups(same, 3, C8, LIFE)
  for (let j = 1; j < 9; j++) expect(v.q[j]).toBeCloseTo(2 / 8, 9)
  const twelve = [[9, 9], [8, 8], [8, 8]]
  expect(groups(twelve, 3, C8, LIFE).basis).toBe('none')
  expect(partner(twelve, C8, LIFE)).toBeNull()
})

// Days made by hand, each possible for some phone but far too rare to be drawn, and a random source that likes extremes.
const rare = (r: ReturnType<typeof rng>, night: boolean): Day => {
  if (r.next() < 0.2) return null
  const [from, to] = night ? [32, 84] : [0, 96], few = r.next(), slots = Array.from({ length: to - from }, (_, i) => from + i).filter(() => r.next() < few ** 3), opens = Math.floor(41 * r.next() ** 2)
  return [...slots.map((slot) => ({ slot, open: false })), ...Array.from({ length: opens }, () => ({ slot: from + Math.floor((to - from) * r.next()), open: true }))].sort((a, b) => a.slot - b.slot)
}
const LIVES: Life[] = [LIFE, { ...LIFE, grants: [0.01, 0.99], opens: [0.1, 30], skip: 0.001 }]
test.each(PLANS)('what a phone can do never has chance 0, however rare: %s', (_, plan) => {
  for (const life of LIVES) {
    const ev = evidence(plan, life), r = rng(77), extreme = { next: () => { const u = r.next(); return u < 0.3 ? 0 : u > 0.7 ? 1 - 2 ** -32 : r.next() } }
    for (let i = 0; i < 25; i++) {
      const days = Array.from({ length: 5 }, () => rare(r, i % 2 === 0)), accounts = [r, extreme, extreme].map((x) => days.map((d) => pollsOf(x, plan, life, d).length))
      for (const g of [accounts.slice(0, 1), accounts.slice(0, 2), accounts]) expect(Number.isFinite(ev(g)), JSON.stringify(g)).toBe(true)
      expect(groups(accounts, 3, plan, life, ev).basis).toBe('probable')
      const p = partner(accounts, plan, life, ev)
      expect(p!.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 9)
    }
  }
}, 120_000)
test.each(PLANS)('any observation at all gives finite numbers or no verdict: %s', (_, plan) => {
  const ev = evidence(plan, LIFE), r = rng(78), odd = [-1, 0.5, 150, 199, 200, 1e9, NaN], seen = { yes: 0, no: 0 }
  for (let i = 0; i < 60; i++) {
    const counts = Array.from({ length: 6 }, () => Array.from({ length: 3 }, () => (i % 3 === 0 && r.next() < 0.1 ? odd[Math.floor(r.next() * odd.length)]! : Math.floor(r.next() ** 2 * (i % 2 ? 6 : 40)))))
    const x = ev(counts.slice(0, 3)), v = groups(counts, 3, plan, LIFE, ev), p = partner(counts, plan, LIFE, ev), alone = counts.every((c) => Number.isFinite(ev([c])))
    expect(x === -Infinity || Number.isFinite(x)).toBe(true)
    expect(v.basis === 'none' || v.q.every((q) => Number.isFinite(q) && q <= 1 + 1e-9)).toBe(true)
    if (p) { expect(alone).toBe(true); expect(p.every(Number.isFinite)).toBe(true) }
    if (!alone) expect([p, v.basis]).toEqual([null, 'none'])
    for (const f of [finding([hitOf(p, 1).choice, 0, 1], 0.1), finding([hitOf(p, 1).sure, 0, 1], 0)]) expect(Number.isFinite(f.mean)).toBe(p !== null)
    p ? seen.yes++ : seen.no++
  }
  expect(seen.no).toBeGreaterThan(0)
}, 60_000)
test('the two cases of the review, plan B with 24 a day', () => {
  const plan = PLANS[4]![1], ev = evidence(plan, LIFE)
  expect(pollsOf(rng(1), plan, LIFE, [{ slot: 3, open: false }])).toHaveLength(1)
  expect(Number.isFinite(ev([[1]]))).toBe(true)
  for (const c of [1, 24]) {
    for (const p of partner([[c], [c], [c]], plan, LIFE)!) expect(p).toBeCloseTo(0.5, 9)
    expect(groups(Array.from({ length: 6 }, () => [c]), 3, plan, LIFE).q[1]).toBeCloseTo(2 / 5, 9)
  }
  const p = partner([[24], [24], [25]], plan, LIFE)
  expect(p).toBeNull()
  expect(hitOf(p, 0)).toEqual({ choice: null, sure: null })
  expect(finding([hitOf(p, 0).choice, ...new Array<number>(99).fill(1)], 0.1).says).toBe('undetermined')
  expect(finding([NaN, ...new Array<number>(99).fill(0)], 0).says).toBe('undetermined')
  expect(offShare({ ...LIFE, offStart: 0, offStay: 1 })).toBe(0)
})
test('products of small chances and the capped rest of the openings are neither rounded away nor made up', () => {
  // three accounts under today's plan: a full day, two of them left out of all 136 runs, about 0.02^272
  expect(Number.isFinite(evidence(TODAY, LIFE)([[0], [0], [136]]))).toBe(true)
  // 136 polls need 96 runs and at least 40 openings; at 4 a day that is e^-4 * sum of 4^o / o! from 40 on
  const life = { ...LIFE, grants: [0.9], opens: [4], night: 0, offStart: 0 }
  let term = Math.exp(-4), rest = 0
  for (let o = 1; o < 80; o++) { term *= 4 / o; if (o >= 40) rest += term }
  expect(evidence(TODAY, life)([[136]])).toBeCloseTo(Math.log(rest) + 96 * Math.log(0.9) + 136 * Math.log(0.98), 6)
})
test('runs are counted by run, not by quarter hour', () => {
  const day = [{ slot: 5, open: false }, { slot: 5, open: true }, { slot: 90, open: false }], life = { ...LIFE, skip: 0 }
  const today = pollsOf(rng(1), TODAY, life, day), late = pollsOf(rng(1), PLANS[5]![1], life, day.slice(2))
  expect([today.length, runsWithPoll([today, today])]).toEqual([3, 3])
  expect([late.length, runsWithPoll([late, late])]).toEqual([8, 1])
})

test('three outcomes, fixed limits; forgetting the band is caught', () => {
  const noisy = [0, 1, 0, 0, 1, 0, 0, 0, 0, 0], sure = new Array<number>(100).fill(0.5), never = new Array<number>(100).fill(0)
  expect(finding(sure, 0.1).says).toBe('linked')
  expect(finding(never, 0).says).toBe('not linked')
  expect(finding(noisy, 0.1).says).toBe('undetermined')
  expect(finding(never.slice(0, 20), 0).says).toBe('undetermined')
  expect(finding([...sure, null], 0.1).says).toBe('undetermined')
  expect(finding(noisy, 0.1, 'noBand').says).not.toBe('undetermined')
})

test('making up missed polls on later days hides nothing from daily counts', () => {
  const r = rng(5), days = phone(r, { ...LIFE, offStart: 0.2 }, 200), onTime = days.map((d) => pollsOf(r, C8, LIFE, d).length), made = makeUpLater(onTime, days.map((d) => !!d?.length), 8)
  expect(made).not.toEqual(onTime)
  expect(readBack(made, 8)).toEqual(onTime)
})

test('delay: asking everything at every run is the fastest, fewer polls are slower', () => {
  const [a, b, c] = [TODAY, C8, PLANS[8]![1]].map((p) => cost(p, LIFE, 60, 28))
  expect(a!.median).toBeLessThan(b!.median); expect(b!.median).toBeLessThan(c!.median)
  expect(b!.polls).toBeLessThanOrEqual(8)
}, 60_000)
