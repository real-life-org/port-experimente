// The checks that hold the study honest. Each returns the problems it saw, in words; none of them judges how strong the
// linking is (that is the study's number), only that the machinery measures what it claims to.
//
// (a) the small examples come out exactly; (b) a deliberately leaking variant is linked nearly completely; (c) worlds
// in which all counts are equal land at the reference; (d) a mutant attacker that sees the truth and a mutant oracle
// that takes the attacker's guesses as the truth each turn a check red (tests/wecken-zaehlung-mutations.test.ts).
// Part 2: the counts of rights per contact, read by opening what the contact holds.
import { claimOf, enumeratePoll, enumerateWake, peeking, posteriorWake, samplePoll, sampleWake, undetermined, WakeTally, type ClaimMutation, type Verdict, type WakeMutation } from './attack'
import { judge, rates, score, type OracleMutation } from './oracle'
import { maxOf, rng } from './rng'
import { run, S, scenarios, type Count } from './rights'
import { collect, line, pollKnowledge, runWake, wakeKnowledge, WAKE } from './study'
import { equalPollWorld, equalWakeWorld, wakeWorld, type Truth, type WakeObservation } from './world'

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
/** a share without a basis makes any comparison with it fail */
const num = (x: number | null): number => (x === null ? NaN : x)

/** (b) Positive control: a token that names the relationship's handle. Every account that redeemed is pinned. */
export function checkLeak (m?: Mutation): string[] {
  const p = { ...WAKE, persons: 20, tag: 'handle' as const, humanShare: 1, supply: 1, rateMedian: 3 }
  let right = 0, wrong = 0, best = 0, ref = 0
  for (const seed of SEEDS) {
    const w = wakeWorld(p, seed), v = attackerFor(m, () => sampleWake(w.obs, wakeKnowledge(p), seed, 120, 40, 2), w.truth, seed), j = judge(v, w.truth, seed, oracleMutation(m))
    right += num(j.real.linkedRight) / SEEDS.length; wrong += (j.real.linkedWrong ?? 0) / SEEDS.length; best += num(j.real.best) / SEEDS.length; ref += num(j.ref.best) / SEEDS.length
  }
  const out: string[] = []
  if (!(right >= 0.9)) out.push(`leaking variant: only ${(100 * right).toFixed(0)} % of true pairs linked`)
  if (wrong > 0.02) out.push(`leaking variant: ${(100 * wrong).toFixed(0)} % of linked pairs wrong`)
  if (!(best - ref >= 0.8)) out.push(`leaking variant: forced choice ${(100 * best).toFixed(0)} % against ${(100 * ref).toFixed(0)} % reference`)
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
      best += num(j.real.best) / SEEDS.length; ref += num(j.ref.best) / SEEDS.length; linked += num(j.real.linkedRight) / SEEDS.length
    }
    if (!(Math.abs(best - ref) <= 0.1)) out.push(`${x.name}, equal counts: forced choice ${(100 * best).toFixed(0)} % against ${(100 * ref).toFixed(0)} % reference`)
    if (!(linked <= 0.01)) out.push(`${x.name}, equal counts: ${(100 * linked).toFixed(0)} % of true pairs linked`)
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

// ---------------------------------------------------------------- review of #254: one class each

const maxDiff = (a: Verdict, b: Verdict): number => { let d = 0; for (let i = 0; i < a.q.length; i++) d = Math.max(d, Math.abs((a.q[i] as number) - (b.q[i] as number))); return d }

/** The exact reference and the sampler get the same inputs and the same named assignments. Accounts named at one
 *  target come out together with certainty, accounts named at two targets never together; on small tagged worlds the
 *  sampler agrees with the reference. */
export function checkPins (mutate?: WakeMutation): string[] {
  const out: string[] = []
  const p = { ...WAKE, persons: 2, accounts: { kind: 'fixed' as const, k: 2 }, foreign: 0, tag: 'handle' as const }
  const w = wakeWorld(p, 1), v = posteriorWake(w.obs, wakeKnowledge(p), mutate), at = new Map(w.obs.tagged.map((t) => [t.account, t.target]))
  if (at.size < 2) out.push('generated case: fewer than two named accounts, nothing to check')
  for (const [a, ta] of at) for (const [b, tb] of at) {
    if (a >= b) continue
    const q = v.q[a * v.n + b] as number
    if (ta === tb && q !== 1) out.push(`generated case: accounts ${a} and ${b} named at one target, reference gives ${q.toFixed(5)}`)
    if (ta !== tb && q !== 0) out.push(`generated case: accounts ${a} and ${b} named at two targets, reference gives ${q.toFixed(5)}`)
  }
  const obs: WakeObservation = { kind: 'wake', deposits: [[1, 1, 1]], wakes: [[1, 1]], tagged: [{ target: 0, account: 0 }, { target: 1, account: 1 }] }
  const e = posteriorWake(obs, { wakeChance: 0.5, extraPerWindow: 0.1 }, mutate)
  if (e.q[0 * 3 + 1] !== 0) out.push(`explicit: accounts named at two targets, reference gives ${(e.q[1] as number).toFixed(5)}`)
  for (const seed of [1, 2, 3, 4]) {
    const t = { ...WAKE, persons: 3, accounts: { kind: 'fixed' as const, k: 3 }, foreign: 0, tag: 'handle' as const }
    const x = wakeWorld(t, seed), d = maxDiff(posteriorWake(x.obs, wakeKnowledge(t), mutate), sampleWake(x.obs, wakeKnowledge(t), seed + 100))
    if (!(d <= 0.08)) out.push(`tagged world, seed ${seed}: sampler and reference differ by ${d.toFixed(2)}`)
  }
  return out
}

/** Every valid edge of the model is modelled, not refused: no deposit wakes (p = 0), no call at all, nothing unseen
 *  with every deposit waking (exact, against the enumeration), and a world with no supply in the study. */
export function checkEdges (mutate?: WakeMutation): string[] {
  const out: string[] = []
  const zero = posteriorWake({ kind: 'wake', deposits: [[1, 1]], wakes: [[0, 0]], tagged: [] }, { wakeChance: 0, extraPerWindow: 0.1 }, mutate)
  if (zero.basis !== 'probable' || zero.q[1] !== 0.5) out.push(`p = 0, no calls: basis ${zero.basis}, pair ${zero.q[1]}, want probable and 0.5`)
  const calls = posteriorWake({ kind: 'wake', deposits: [[1, 1]], wakes: [[2, 0]], tagged: [] }, { wakeChance: 0, extraPerWindow: 0.1 }, mutate)
  if (calls.basis !== 'probable') out.push('p = 0, calls from the unseen part: no basis')
  const none = posteriorWake({ kind: 'wake', deposits: [[3, 0, 2]], wakes: [[0, 0]], tagged: [] }, { wakeChance: 0.5, extraPerWindow: 0.1 }, mutate)
  if (none.basis !== 'probable') out.push('no call at all: no basis')
  const closed = posteriorWake({ kind: 'wake', deposits: [[1, 1, 3, 3]], wakes: [[2, 6]], tagged: [] }, { wakeChance: 1, extraPerWindow: 0 }, mutate), exact = enumerateWake([1, 1, 3, 3], [2, 6])
  if (closed.basis !== 'probable' || maxDiff(closed, exact) !== 0) out.push('p = 1 with nothing unseen: the reference differs from the enumeration')
  const s = sampleWake({ kind: 'wake', deposits: [[1, 2, 0, 4]], wakes: [[1, 0]], tagged: [] }, { wakeChance: 0, extraPerWindow: 0.5 }, 9)
  const r = posteriorWake({ kind: 'wake', deposits: [[1, 2, 0, 4]], wakes: [[1, 0]], tagged: [] }, { wakeChance: 0, extraPerWindow: 0.5 }, mutate)
  if (r.basis !== 'probable' || !(maxDiff(s, r) <= 0.08)) out.push('p = 0: sampler and reference differ')
  if (!mutate) {
    const row = runWake({ ...WAKE, persons: 2, accounts: { kind: 'fixed', k: 2 }, supply: 0 }, [1, 2, 3])
    if (row.undetermined !== 0) out.push(`no supply: ${row.undetermined} of 3 seeds without a basis`)
  }
  return out
}

/** Without a basis, a share is null and its cell "—", never 0 %. */
export function checkNoBasis (mutate?: 'zeroWithoutBasis'): string[] {
  const out: string[] = [], truth: Truth = { personOf: [0, 0, 1, 1] }
  const j = judge(undetermined(4, 'test'), truth, 1, mutate)
  for (const [k, v] of Object.entries(j.real)) if (v !== null) out.push(`a verdict without a basis gives ${k} = ${v}`)
  const nothingLinked: Verdict = { n: 4, q: new Float64Array(16), best: new Int32Array([1, 0, 3, 2]), basis: 'probable' }
  if (rates(score(nothingLinked, truth), mutate).linkedWrong !== null) out.push('no pair called linked, yet a share of wrong links')
  const row = collect([1, 2], () => ({ v: undetermined(4, 'test'), truth, method: 'test' }))
  const cells = line('x', row).split('|').slice(-6, -1)
  if (cells.some((c) => c.includes('%'))) out.push(`a row without a basis prints ${cells.join('|')}`)
  return out
}

/** Maxima over large lists by a loop: 2^17 weights, and the exact reference over 17 accounts and 2 targets. */
export function checkLarge (mutate?: 'spreadMax'): string[] {
  const out: string[] = [], xs = new Float64Array(1 << 17)
  for (let i = 0; i < xs.length; i++) xs[i] = -i
  xs[77777] = 5
  if (maxOf(xs) !== 5) out.push('maxOf over 2^17 values is wrong')
  try {
    const obs: WakeObservation = { kind: 'wake', deposits: [Array.from({ length: 17 }, (_, i) => 1 + (i % 3))], wakes: [[6, 9]], tagged: [] }
    const v = posteriorWake(obs, { wakeChance: 0.5, extraPerWindow: 0.2 }, mutate)
    if (v.basis !== 'probable') out.push(`17 accounts on 2 targets: basis ${v.basis} (${v.why ?? ''})`)
  } catch (e) { out.push(`17 accounts on 2 targets: ${(e as Error).name}`) }
  return out
}

/** What is counted is possible under the declared model; what only helped the search is not. An impossible draw slipped
 *  in at the count changes neither the counted draws nor the pairs; with no possible draw, or a chain without one,
 *  there is no basis; and on small closed worlds, where most states are impossible, the counted draws follow the exact
 *  posterior. */
export function checkDraws (mutate?: 'countImpossible'): string[] {
  const out: string[] = [], m = mutate ? { mutate } : {}
  const obs: WakeObservation = { kind: 'wake', deposits: [[1, 1, 3, 3]], wakes: [[2, 6]], tagged: [] }, k = { wakeChance: 1, extraPerWindow: 0 }
  const good = [0, 0, 1, 1], goodA = [[2, 6]], bad = [0, 1, 0, 1], badA = [[4, 4]]
  const t = new WakeTally(obs, k, mutate)
  if (!t.add(good, goodA)) out.push('a possible draw is not counted')
  const kept = t.kept, pairs = t.pairs
  if (t.add(bad, badA) || t.kept !== kept || t.pairs !== pairs) out.push('an impossible draw changes the count')
  if (t.drawn !== 2) out.push('the impossible draw is not reported as drawn')
  t.endChain()
  const v = t.verdict(rng(1))
  if (v.basis !== 'probable' || v.q[0 * 4 + 1] !== 1 || v.q[0 * 4 + 2] !== 0) out.push('an impossible draw changes the probabilities')
  const two = new WakeTally(obs, k, mutate)
  two.add(good, goodA); two.endChain(); two.add(bad, badA); two.endChain()
  if (two.verdict(rng(1)).basis !== 'none') out.push('a chain without a possible draw passes for agreement')
  const never = sampleWake({ kind: 'wake', deposits: [[1, 1]], wakes: [[5, 5]], tagged: [] }, k, 3, 60, 20, 2, m)
  if (never.basis !== 'none' || never.kept !== 0) out.push(`nothing possible: basis ${never.basis}, ${never.kept} draws counted`)
  for (const windows of [1, 2]) for (const seed of [1, 2, 3, 4]) {
    const p = { ...WAKE, persons: 3, accounts: { kind: 'fixed' as const, k: 3 }, humanShare: 1, supply: 1, misuse: 0, foreign: 0, windows }
    const w = wakeWorld(p, seed), s = sampleWake(w.obs, wakeKnowledge(p), seed + 100, 3000, 300, 8, m)
    if (s.basis === 'none') { out.push(`closed small world, ${windows} windows, seed ${seed}: ${s.why}`); continue }
    const d = maxDiff(s, posteriorWake(w.obs, wakeKnowledge(p)))
    if (!(d <= 0.08)) out.push(`closed small world, ${windows} windows, seed ${seed}: sampler and reference differ by ${d.toFixed(2)}`)
  }
  return out
}

/** A sampled row whose chains remember where they began is undetermined, with the reason; so is one whose check
 *  cannot be made or is too coarse. A chain that never moves is made by giving each run its start as its verdict. */
export function checkMixing (mutate?: 'ignoreStart'): string[] {
  const out: string[] = [], n = 40, truth: Truth = { personOf: Array.from({ length: n }, (_, i) => Math.floor(i / 2)) }
  // the forced choice right for the first `hits` people, wrong for the others
  const guess = (hits: number): Verdict => ({ n, q: new Float64Array(n * n), best: Int32Array.from({ length: n }, (_, i) => (i < 2 * hits ? i ^ 1 : (i + 2) % n)), basis: 'probable' })
  const row = (a: (s: number) => Verdict, again: (s: number) => Verdict, fromTruth: Verdict): ReturnType<typeof collect> => collect([1, 2, 3, 4, 5, 6, 7, 8], (s) => ({ v: a(s), truth, method: 'test', check: { again: again(s), fromTruth } }), mutate)
  const want = (name: string, r: ReturnType<typeof collect>, why: string): void => {
    if (r.undetermined !== 8 || !r.why.includes(why) || r.real.best !== null) out.push(`${name}: the row still prints a result`)
  }
  const near = (s: number): Verdict => guess(1 + s % 2), far = (s: number): Verdict => guess(2 - s % 2)
  want('stuck chains', row(near, far, guess(20)), 'chains do not mix (forced choice)')
  want('stuck chains that all repeat one start', row(() => guess(1), () => guess(1), guess(20)), 'chains do not mix (forced choice)')
  want('a check without a basis', row(near, far, undetermined(n, 'test')), 'chains do not mix (forced choice)')
  want('a check drowned in noise', row(() => guess(0), () => guess(10), guess(5)), 'mixing not settled, the check is too coarse (forced choice)')
  // the same forced choice everywhere, but the chains begun at the truth link the pairs of one more person
  const links = (hits: number): Verdict => { const v = guess(5); for (let i = 0; i < 2 * hits; i++) v.q[i * n + (i ^ 1)] = 1; return v }
  want('only the linked pairs differ', row(() => links(0), () => links(0), links(1)), 'chains do not mix (linked pairs)')
  if (row(near, far, guess(1)).undetermined !== 0) out.push('chains that agree within the bound: the row is undetermined')
  return out
}
