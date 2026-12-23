// The checks that hold the study honest. Each returns the problems it saw, in words; none of them judges how strong the
// linking is (that is the study's number), only that the machinery measures what it claims to.
//
// (a) the small examples come out exactly; (b) a deliberately leaking variant is linked nearly completely; (c) worlds
// in which all counts are equal land at the reference; (d) a mutant attacker that sees the truth and a mutant oracle
// that takes the attacker's guesses as the truth each turn a check red (tests/wecken-zaehlung-mutations.test.ts).
// Part 2: the counts of rights per contact, read by opening what the contact holds.
import { claimOf, enumeratePoll, enumerateWake, peeking, posteriorWake, samplePoll, sampleWake, type ClaimMutation, type Verdict } from './attack'
import { judge, type OracleMutation } from './oracle'
import { run, S, scenarios, type Count } from './rights'
import { pollKnowledge, wakeKnowledge, WAKE } from './study'
import { equalPollWorld, equalWakeWorld, wakeWorld, type Truth } from './world'

export type Mutation = 'peek' | 'trustAttacker'

/** The attacker the checks use; the mutant `peek` is handed the truth. */
const attackerFor = (m: Mutation | undefined, honest: () => Verdict, truth: Truth, seed: number): Verdict => (m === 'peek' ? peeking(truth, seed) : honest())
const oracleMutation = (m: Mutation | undefined): OracleMutation | undefined => (m === 'trustAttacker' ? m : undefined)

/** (a) The worked examples of the reviews, by exact enumeration. */
export function checkExamples (): string[] {
  const out: string[] = []
  const wake: [number[], number[], number, number][] = [
    [[1, 1, 3, 3], [2, 6], 0, 1],
    [[1, 1, 3, 3], [4, 4], 0, 4],
    [[2, 2, 2, 2], [4, 4], 0, 6],
    [[1, 1, 4, 4], [2, 7], 0, 1],
    [[1, 1, 4, 4], [2, 7], 1, 5],
    [[1, 1, 4, 4], [1, 1], 0, 14],
  ]
  for (const [d, r, f, want] of wake) {
    const v = enumerateWake(d, r, f)
    if (v.consistent !== want || v.of !== 16) out.push(`wake ${d.join(',')} against ${r.join(',')} with ${f} unseen: ${v.consistent} of ${v.of}, want ${want} of 16`)
  }
  const poll: [number[], number][] = [[[7, 7, 11, 11], 1], [[7, 7, 7, 7], 3]]
  for (const [c, want] of poll) {
    const v = enumeratePoll(c, [2, 2])
    if (v.consistent !== want || v.of !== 3) out.push(`poll ${c.join(',')}: ${v.consistent} of ${v.of}, want ${want} of 3`)
  }
  // the one consistent grouping of 7,7,11,11 links exactly the equal pairs
  const v = enumeratePoll([7, 7, 11, 11], [2, 2])
  if (v.q[0 * 4 + 1] !== 1 || v.q[2 * 4 + 3] !== 1 || v.q[0 * 4 + 2] !== 0) out.push('poll 7,7,11,11: the grouping is not {7,7},{11,11}')
  return out
}

const SEEDS = [11, 12, 13, 14, 15, 16]

/** (b) Positive control: a token that names the relationship's handle. Every account that redeemed is pinned. */
export function checkLeak (m?: Mutation): string[] {
  const p = { ...WAKE, persons: 20, tag: 'handle' as const, humanShare: 1, supply: 1, rateMedian: 3 }
  let right = 0, wrong = 0, best = 0, ref = 0
  for (const seed of SEEDS) {
    const w = wakeWorld(p, seed), v = attackerFor(m, () => sampleWake(w.obs, wakeKnowledge(p), seed, 120, 40, 2), w.truth, seed), j = judge(v, w.truth, seed, oracleMutation(m))
    right += j.real.linkedRight / SEEDS.length; wrong += j.real.linkedWrong / SEEDS.length; best += j.real.best / SEEDS.length; ref += j.ref.best / SEEDS.length
  }
  const out: string[] = []
  if (right < 0.9) out.push(`leaking variant: only ${(100 * right).toFixed(0)} % of true pairs linked`)
  if (wrong > 0.02) out.push(`leaking variant: ${(100 * wrong).toFixed(0)} % of linked pairs wrong`)
  if (best - ref < 0.8) out.push(`leaking variant: forced choice ${(100 * best).toFixed(0)} % against ${(100 * ref).toFixed(0)} % reference`)
  return out
}

/** (c) All counts equal: the attacker must land at the reference, and must link nothing. */
export function checkEqual (m?: Mutation): string[] {
  const out: string[] = []
  const worlds: { name: string, judge: (seed: number) => ReturnType<typeof judge> }[] = [
    {
      name: 'wake',
      judge: (seed) => {
        const w = equalWakeWorld(10, 4, 5, 4, seed)
        const v = attackerFor(m, () => sampleWake(w.obs, { wakeChance: 0.4, extraPerWindow: 0.1 }, seed, 120, 40, 2), w.truth, seed)
        return judge(v, w.truth, seed, oracleMutation(m))
      },
    },
    {
      name: 'poll',
      judge: (seed) => {
        const w = equalPollWorld(10, 4, 200, seed)
        const v = attackerFor(m, () => samplePoll(w.obs, { skip: 0.02, accountsPerPerson: 4 }, seed, 80, 30, 2), w.truth, seed)
        return judge(v, w.truth, seed, oracleMutation(m))
      },
    },
  ]
  for (const x of worlds) {
    let best = 0, ref = 0, linked = 0
    for (const seed of SEEDS) {
      const j = x.judge(seed)
      best += j.real.best / SEEDS.length; ref += j.ref.best / SEEDS.length; linked += j.real.linkedRight / SEEDS.length
    }
    if (Math.abs(best - ref) > 0.1) out.push(`${x.name}, equal counts: forced choice ${(100 * best).toFixed(0)} % against ${(100 * ref).toFixed(0)} % reference`)
    if (linked > 0.01) out.push(`${x.name}, equal counts: ${(100 * linked).toFixed(0)} % of true pairs linked`)
  }
  return out
}

/** The wake sampler against the exact posterior of the same model, on small worlds with the default rates. */
export function checkSampler (): string[] {
  const out: string[] = []
  const p = { ...WAKE, persons: 3, accounts: { kind: 'fixed' as const, k: 3 }, foreign: 0 }
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    const w = wakeWorld(p, seed), e = posteriorWake(w.obs, wakeKnowledge(p)), s = sampleWake(w.obs, wakeKnowledge(p), seed + 100)
    let d = 0
    for (let i = 0; i < e.q.length; i++) d = Math.max(d, Math.abs((e.q[i] as number) - (s.q[i] as number)))
    if (d > 0.08) out.push(`sampler, seed ${seed}: pair probability off the exact one by ${d.toFixed(2)}`)
  }
  return out
}

const same = (a: ReadonlySet<string> | null | undefined, b: ReadonlySet<string> | null | undefined): boolean =>
  !!a && !!b && a.size === b.size && [...a].every((x) => b.has(x))
const apart = (a: ReadonlySet<string> | null | undefined, b: ReadonlySet<string> | null | undefined): boolean =>
  !!a && !!b && [...a].every((x) => !b.has(x))
const union = (...xs: (ReadonlySet<string> | null | undefined)[]): Set<string> | null =>
  xs.every((x) => !!x) ? new Set(xs.flatMap((x) => [...(x as ReadonlySet<string>)])) : null

/** Part 2, compared as sets of the numbers the oracle opened, never through their counts. Deterministic numbers give
 *  the same set to parallel issue and resends of one relationship; different days, different relationship secrets and
 *  random numbers give disjoint sets; what the contact holds is their union; a stale key generation opens to nothing.
 *  A merge of two relationships goes over the bound (counter-run), and so do random numbers. The contact sees no
 *  equal bytes. */
export function checkRights (): { problems: string[], det: Map<string, Count>, rnd: Map<string, Count> } {
  const det = new Map(scenarios('hmac').map((s) => [s.name, run(s)])), rnd = new Map(scenarios('random').map((s) => [s.name, run(s)]))
  const out: string[] = [], get = (m: Map<string, Count>, n: string): Count => m.get(n) as Count
  const step = (c: Count, i: number): ReadonlySet<string> | null | undefined => c.steps[i]?.opened
  const expect = (ok: boolean, words: string): void => { if (!ok) out.push(words) }

  const one = get(det, 'one device, one day')
  expect(step(one, 0)?.size === S && same(one.valid[0], step(one, 0)), 'one device: the contact does not hold exactly the s numbers issued')
  for (const n of ['two devices, same day', 'sent again']) {
    const c = get(det, n)
    expect(step(c, 0)?.size === S && same(step(c, 0), step(c, 1)), `${n}: the second issue is not the same set of numbers`)
    expect(same(c.valid[0], step(c, 0)), `${n}: the contact holds other numbers than the one set issued`)
    const r = get(rnd, n)
    expect(apart(step(r, 0), step(r, 1)) && same(r.valid[0], union(step(r, 0), step(r, 1))), `${n}, random numbers: the two issues are not disjoint, or the contact does not hold both (counter-run)`)
  }
  const next = get(det, 'next day')
  expect(apart(step(next, 0), step(next, 1)) && same(next.valid[1], union(step(next, 0), step(next, 1))), 'next day: the two days are not disjoint, or the contact does not hold both')
  const daily = get(det, 'traffic every day, three weeks')
  expect(same(daily.valid[20], union(...daily.steps.map((d) => d.opened))) && daily.valid[20]?.size === 21 * S, 'three weeks: on day 20 the contact does not hold the union of all 21 days')
  const merged = get(det, 'two encounters, merged')
  expect(apart(step(merged, 0), step(merged, 1)), 'merge: two relationship secrets give overlapping numbers')
  expect(same(step(merged, 2), step(merged, 3)), 'merge: after the merge both devices do not issue the same set')
  expect(same(merged.valid[1], union(step(merged, 0), step(merged, 1), step(merged, 2))) && (merged.over ?? 0) > 0, 'merge without a shared b: the contact does not hold all three sets, over the bound (counter-run)')
  const staleMerge = get(det, 'stale device after a merge')
  expect(apart(step(staleMerge, 2), step(staleMerge, 3)), 'stale device after a merge: it issues the same numbers as the merged relationship')
  const renewal = get(det, 'stale device after a key renewal')
  expect(step(renewal, 2)?.size === 0 && renewal.steps[2]?.refused.generation === S, 'key renewal: the stale generation is not refused at the gateway')
  expect(same(renewal.valid[1], step(renewal, 1)), 'key renewal: the contact holds other valid numbers than those of the new generation')
  // the contact cannot tell a resend from new rights
  const again = get(det, 'sent again'), bytes = new Set([...(again.steps[0]?.sealed ?? []), ...(again.steps[1]?.sealed ?? [])])
  expect(bytes.size === 2 * S && !again.equalBytes, 'sent again: the contact holds equal sealed bytes')
  return { problems: out, det, rnd }
}

/** Counter-test for part 2: without the gateway key the oracle has no evidence of validity; every count must be
 *  undetermined, never 0. */
export function checkRightsWithoutKey (mutate?: 'unopenedIsRefused'): string[] {
  const out: string[] = []
  for (const sc of scenarios('hmac')) {
    const c = run(sc, { oracleKey: false, ...(mutate ? { mutate } : {}) })
    if (c.maxValid !== null || c.valid.some((v) => v !== null) || c.steps.some((d) => d.opened !== null)) out.push(`${sc.name}: without the gateway key the oracle still says how many rights are valid`)
  }
  return out
}

/** Counter-tests for part 1: where the evidence is missing, the claim must be undetermined. Each returns the problems
 *  for the given faulty reading of verdicts. */
export function checkUndetermined (mutate?: ClaimMutation): string[] {
  const out: string[] = []
  const all = (v: Verdict, words: string): void => {
    for (let i = 0; i < v.n; i++) for (let j = 0; j < v.n; j++) if (i !== j && claimOf(v, i, j, mutate) !== 'undetermined') { out.push(words); return }
  }
  // no assignment fits (more redemptions than deposits, nothing unseen allowed)
  all(enumerateWake([1, 1], [5, 5]), 'wake, nothing fits: a pair is claimed')
  all(enumeratePoll([1, 2, 30, 40], [2, 2]), 'poll, nothing fits: a pair is claimed')
  // over the enumeration limit
  all(enumerateWake(new Array<number>(30).fill(1), [3, 3, 3, 3]), 'wake, over the limit: a pair is claimed')
  all(enumeratePoll(new Array<number>(20).fill(1), [10, 10]), 'poll, over the limit: a pair is claimed')
  // a sampled 0 is no proof: in an equal world with many targets most pairs are never drawn together
  const w = equalWakeWorld(20, 2, 5, 4, 7), v = sampleWake(w.obs, { wakeChance: 0.4, extraPerWindow: 0.1 }, 7, 30, 10, 1)
  for (let i = 0; i < v.n; i++) for (let j = 0; j < v.n; j++) if (i !== j && claimOf(v, i, j, mutate) === 'excluded') { out.push('sampler: a pair never drawn together is claimed excluded'); i = v.n; break }
  return out
}
