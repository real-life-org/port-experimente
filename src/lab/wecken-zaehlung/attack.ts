// The attacker: the shared operator of mediator and gateway. It gets an observation (counts only) and what it is
// declared to know about how the world works (rates, never the truth), and says for every pair of accounts how likely
// they belong to the same person. Nothing in this file imports the truth; the one mutant that sees it gets it as an
// explicit argument, so the test can show that the checks catch it.
import { logFact, maxOf, minOf, rng, type Rng } from './rng'
import type { PollObservation, Truth, WakeObservation } from './world'

/** What the attacker concluded. `q[i * n + j]`: its probability that accounts i and j belong to the same person.
 *  `best[i]`: its forced choice of a partner for account i (-1 if it has none to give). `basis` says what the numbers
 *  rest on: `certain` (every assignment that fits was counted: 1 and 0 are proofs), `probable` (a probability, exact
 *  or sampled: never a proof that a pair is apart), `none` (nothing could be concluded, `why` says why). `consistent`
 *  and `of`: for the exact enumerators, how many assignments fit the observation and how many there were. */
export interface Verdict {
  readonly n: number
  readonly q: Float64Array
  readonly best: Int32Array
  readonly basis: 'certain' | 'probable' | 'none'
  readonly why?: string
  readonly consistent?: number
  readonly of?: number
  /** for the samplers: draws taken, and how many of them were possible under the model and counted */
  readonly drawn?: number
  readonly kept?: number
}

/** The most assignments an exact enumeration walks; above it the verdict is undetermined, never a guess. */
export const ENUMERATION_LIMIT = 2_000_000

/** A verdict that says nothing: every pair undetermined, no forced choice. */
export const undetermined = (n: number, why: string, counted?: { consistent: number, of: number }): Verdict =>
  ({ n, q: new Float64Array(n * n), best: new Int32Array(n).fill(-1), basis: 'none', why, ...(counted ?? {}) })

export type Claim = 'linked' | 'excluded' | 'undetermined'
/** Faulty readings of a verdict, each caught by a test: `zeroIsExcluded` reads a verdict with no basis as certain;
 *  `sampledIsCertain` reads a probability of 0 as a proof that a pair is apart. */
export type ClaimMutation = 'zeroIsExcluded' | 'sampledIsCertain'

/** The one place a verdict becomes a claim about a pair. Certain: linked at 1, excluded at 0. Probable: linked from
 *  0.95, never excluded (a pair the sampler never drew together is not shown apart). None: undetermined. */
export function claimOf (v: Verdict, i: number, j: number, mutate?: ClaimMutation): Claim {
  let basis = v.basis
  if (mutate === 'zeroIsExcluded' && basis === 'none') basis = 'certain'
  if (mutate === 'sampledIsCertain' && basis === 'probable') basis = 'certain'
  if (basis === 'none') return 'undetermined'
  const q = v.q[i * v.n + j] as number
  if (basis === 'certain') return q === 1 ? 'linked' : q === 0 ? 'excluded' : 'undetermined'
  return q >= 0.95 ? 'linked' : 'undetermined'
}

/** The forced choice: the partner with the highest probability, ties broken at random (never by label order). */
export function bestPartners (n: number, q: Float64Array, r: Rng): Int32Array {
  const best = new Int32Array(n).fill(-1)
  for (let i = 0; i < n; i++) {
    let top = -Infinity, ties = 0
    for (let j = 0; j < n; j++) {
      if (j === i) continue
      const v = q[i * n + j] as number
      if (v > top + 1e-12) { top = v; best[i] = j; ties = 1 } else if (Math.abs(v - top) <= 1e-12 && r.next() * ++ties < 1) best[i] = j
    }
  }
  return best
}

// ---------------------------------------------------------------- exact enumeration, small worlds

/** Wake tokens, one window. Every assignment of accounts to targets (targets are distinguishable at the gateway). It
 *  agrees with the observation when no target counts more redemptions than its accounts had deposits, up to
 *  `foreign` redemptions in all from a source the mediator does not see (abuse, another mediator). With `sizes`, the
 *  attacker also knows how many accounts each target has. */
export function enumerateWake (deposits: readonly number[], wakes: readonly number[], foreign = 0, sizes?: readonly number[]): Verdict {
  const n = deposits.length, T = wakes.length, q = new Float64Array(n * n), z = new Array<number>(n).fill(0)
  if (n * Math.log(Math.max(T, 1)) > Math.log(ENUMERATION_LIMIT)) return undetermined(n, `${T}^${n} assignments, over the enumeration limit`)
  let consistent = 0, of = 0
  const visit = (i: number): void => {
    if (i === n) {
      of++
      const sum = new Array<number>(T).fill(0), cnt = new Array<number>(T).fill(0)
      z.forEach((t, j) => { sum[t] = (sum[t] as number) + (deposits[j] as number); cnt[t] = (cnt[t] as number) + 1 })
      if (sizes && sizes.some((s, t) => cnt[t] !== s)) return
      let short = 0
      for (let t = 0; t < T; t++) short += Math.max(0, (wakes[t] as number) - (sum[t] as number))
      if (short > foreign) return
      consistent++
      for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) if (a !== b && z[a] === z[b]) q[a * n + b] = (q[a * n + b] as number) + 1
      return
    }
    for (let t = 0; t < T; t++) { z[i] = t; visit(i + 1) }
  }
  visit(0)
  if (consistent === 0) return undetermined(n, 'no assignment fits the counts', { consistent, of })
  for (let i = 0; i < q.length; i++) q[i] = (q[i] as number) / consistent
  return { n, q, best: bestPartners(n, q, rng(n * 7919 + T)), basis: 'certain', consistent, of }
}

/** Polling, one window. Every way to group the accounts into devices of the given sizes (the groups themselves carry
 *  no name). It agrees with the observation when the counts within each group differ by at most `tolerance`, since a
 *  device polls all its accounts in every run. */
export function enumeratePoll (polls: readonly number[], sizes: readonly number[], tolerance = 0): Verdict {
  const n = polls.length, q = new Float64Array(n * n), groups: number[][] = sizes.map(() => [])
  if (sizes.reduce((a, b) => a + b, 0) !== n) return undetermined(n, 'the group sizes do not add up to the accounts')
  if (n > 14) return undetermined(n, `${n} accounts, over the enumeration limit`)
  let consistent = 0, of = 0
  // canonical: each account goes into a group; groups of equal size are filled in order so that no grouping is
  // counted twice (the first empty group of a size is the only one an account may open)
  const visit = (i: number): void => {
    if (i === n) {
      if (groups.some((g, x) => g.length !== sizes[x])) return
      of++
      const ok = groups.every((g) => { const c = g.map((j) => polls[j] as number); return maxOf(c) - minOf(c) <= tolerance })
      if (!ok) return
      consistent++
      for (const g of groups) for (const a of g) for (const b of g) if (a !== b) q[a * n + b] = (q[a * n + b] as number) + 1
      return
    }
    const openedSize = new Set<number>()
    groups.forEach((g, x) => {
      const s = sizes[x] as number
      if (g.length >= s) return
      if (g.length === 0) { if (openedSize.has(s)) return; openedSize.add(s) }
      g.push(i); visit(i + 1); g.pop()
    })
  }
  visit(0)
  if (consistent === 0) return undetermined(n, 'no grouping fits the counts', { consistent, of })
  for (let i = 0; i < q.length; i++) q[i] = (q[i] as number) / consistent
  return { n, q, best: bestPartners(n, q, rng(n * 104729)), basis: 'certain', consistent, of }
}

// ---------------------------------------------------------------- estimators, large worlds

/** What the wake attacker is declared to know: the chance that a deposit ends in a counted redemption, and the expected
 *  redemptions per target and window that come from nowhere it sees (abuse and contacts at other mediators). This is
 *  the worst case: an operator that knows the rates of the world exactly. */
export interface WakeKnowledge { wakeChance: number, extraPerWindow: number }

/** log P(count = c | deposits A): Binomial(A, p) plus Poisson(mu), memoised; -Infinity where impossible. Every valid
 *  edge is modelled, not refused: p = 0 (no deposit wakes, all counts come from the Poisson part), p = 1 (every
 *  deposit wakes), mu = 0 (nothing unseen), A = 0 and c = 0. */
export function wakeLogLik (p: number, mu: number, mutate?: WakeMutation): (c: number, A: number) => number {
  const memo = new Map<number, number>()
  /** log Binomial(x; A, p), with the degenerate cases exact */
  const lbin = (x: number, A: number): number => {
    if (p <= 0) return mutate === 'zeroChanceImpossible' ? NaN : x === 0 ? 0 : -Infinity
    if (p >= 1) return x === A ? 0 : -Infinity
    return logFact(A) - logFact(x) - logFact(A - x) + x * Math.log(p) + (A - x) * Math.log1p(-p)
  }
  /** log Poisson(y; mu) */
  const lpois = (y: number): number => (mu <= 0 ? (y === 0 ? 0 : -Infinity) : -mu + y * Math.log(mu) - logFact(y))
  return (c, A) => {
    const key = c * 1_000_003 + A, hit = memo.get(key)
    if (hit !== undefined) return hit
    const terms: number[] = []
    for (let x = 0; x <= Math.min(c, A); x++) { const t = lbin(x, A) + lpois(c - x); if (t > -Infinity) terms.push(t) }
    const m = maxOf(terms), v = m === -Infinity ? -Infinity : m + Math.log(terms.reduce((s, t) => s + Math.exp(t - m), 0))
    memo.set(key, v)
    return v
  }
}

/** Faulty versions of the exact reference, each caught by a test: `ignorePins` drops the assignments the observation
 *  names; `zeroChanceImpossible` treats a wake chance of 0 as an impossible observation (the old fault). */
export type WakeMutation = 'ignorePins' | 'zeroChanceImpossible'

/** The assignments the observation itself names (redemptions that carry the relationship handle): account → target.
 *  The one place both the exact reference and the sampler read them. `conflict` when one account is named at two
 *  targets. */
export function pinsOf (obs: WakeObservation): { pinned: Int32Array, conflict: boolean } {
  const n = (obs.deposits[0] as readonly number[]).length, pinned = new Int32Array(n).fill(-1)
  let conflict = false
  for (const t of obs.tagged) {
    const was = pinned[t.account] as number
    if (was >= 0 && was !== t.target) conflict = true
    pinned[t.account] = t.target
  }
  return { pinned, conflict }
}

/** The exact posterior of the same model as `sampleWake`, with the same inputs and the same named assignments, by
 *  weighing every assignment: for small worlds, to check the sampler against. */
export function posteriorWake (obs: WakeObservation, k: WakeKnowledge, mutate?: WakeMutation | 'spreadMax'): Verdict {
  const W = obs.deposits.length, n = (obs.deposits[0] as readonly number[]).length, T = (obs.wakes[0] as readonly number[]).length
  const { pinned, conflict } = pinsOf(obs)
  if (conflict) return undetermined(n, 'an account is named at two targets')
  if (mutate === 'ignorePins') pinned.fill(-1)
  let free = 0
  for (let j = 0; j < n; j++) if ((pinned[j] as number) < 0) free++
  if (free * Math.log(Math.max(T, 1)) > Math.log(ENUMERATION_LIMIT)) return undetermined(n, `${T}^${free} assignments, over the enumeration limit`)
  const ll = wakeLogLik(k.wakeChance, k.extraPerWindow, mutate === 'spreadMax' ? undefined : mutate), z = new Array<number>(n).fill(0), q = new Float64Array(n * n)
  const ws: number[] = [], zs: number[][] = []
  const visit = (i: number): void => {
    if (i === n) {
      let w = 0
      for (let x = 0; x < W; x++) {
        const A = new Array<number>(T).fill(0)
        z.forEach((t, j) => { A[t] = (A[t] as number) + ((obs.deposits[x] as readonly number[])[j] as number) })
        for (let t = 0; t < T; t++) w += ll((obs.wakes[x] as readonly number[])[t] as number, A[t] as number)
      }
      ws.push(w); zs.push([...z])
      return
    }
    const pin = pinned[i] as number
    if (pin >= 0) { z[i] = pin; visit(i + 1); return }
    for (let t = 0; t < T; t++) { z[i] = t; visit(i + 1) }
  }
  visit(0)
  const top = mutate === 'spreadMax' ? Math.max(...ws) : maxOf(ws)
  if (!(top > -Infinity)) return undetermined(n, 'no assignment is possible under the model')
  let tot = 0
  ws.forEach((w, a) => {
    const e = Math.exp(w - top), za = zs[a] as number[]
    tot += e
    for (let x = 0; x < n; x++) for (let y = 0; y < n; y++) if (x !== y && za[x] === za[y]) q[x * n + y] = (q[x * n + y] as number) + e
  })
  for (let i = 0; i < q.length; i++) q[i] = (q[i] as number) / tot
  return { n, q, best: bestPartners(n, q, rng(n * 31 + T)), basis: 'probable' }
}

const bump = (A: Int32Array[], w: number, t: number, d: number): void => { const row = A[w] as Int32Array; row[t] = (row[t] as number) + d }

/** Penalties per missing or surplus deposit, loosest first; draws are taken at the last. */
export const LADDER: readonly number[] = [0.05, 0.1, 0.2, 0.4, 0.8, 1.5, 2, 2.5, 3, 3.4, 3.8, 4.2, 4.6, 5]

/** `ladder`: the penalties of the replicas where the model rules states out. `start`: every chain
 *  begins at this assignment; for diagnosis only (does a chain forget where it began?), never for a result. */
export interface SampleOptions { ladder: readonly number[], start?: ArrayLike<number>, mutate?: 'countImpossible' }

/** The one place where a sampler's draw becomes a count. A draw is counted only if it is possible under the declared
 *  model, read from the model itself (`wakeLogLik`, no penalty, no temperature); the penalties that help the search
 *  never reach here. Every chain weighs the same, and every chain must have counted something: otherwise the one chain
 *  that did would pass for agreement among all. Mutation `countImpossible`: a faulty tally that counts every draw. */
export class WakeTally {
  readonly #n: number
  readonly #T: number
  readonly #W: number
  readonly #ll: (c: number, A: number) => number
  readonly #cnt: (w: number, t: number) => number
  readonly #mutate: 'countImpossible' | undefined
  readonly #q: Float64Array
  #chain: { kept: number, q: Float64Array }
  #empty = 0
  #chains = 0
  drawn = 0
  kept = 0
  constructor (obs: WakeObservation, k: WakeKnowledge, mutate?: 'countImpossible') {
    this.#n = (obs.deposits[0] as readonly number[]).length
    this.#T = (obs.wakes[0] as readonly number[]).length
    this.#W = obs.deposits.length
    this.#ll = wakeLogLik(k.wakeChance, k.extraPerWindow)
    this.#cnt = (w, t) => (obs.wakes[w] as readonly number[])[t] as number
    this.#mutate = mutate
    this.#q = new Float64Array(this.#n * this.#n)
    this.#chain = this.#fresh()
  }

  #fresh (): { kept: number, q: Float64Array } { return { kept: 0, q: new Float64Array(this.#n * this.#n) } }

  /** the sum of all pair counts of the running chain, for the counter-test */
  get pairs (): number { return this.#chain.q.reduce((s, x) => s + x, 0) }

  /** whether the assignment with these target sums is possible under the model */
  possible (A: readonly ArrayLike<number>[]): boolean {
    for (let w = 0; w < this.#W; w++) for (let t = 0; t < this.#T; t++) if (!(this.#ll(this.#cnt(w, t), (A[w] as ArrayLike<number>)[t] as number) > -Infinity)) return false
    return true
  }

  /** offer one draw: assignment z with its target sums A; returns whether it was counted */
  add (z: ArrayLike<number>, A: readonly ArrayLike<number>[]): boolean {
    this.drawn++
    if (this.#mutate !== 'countImpossible' && !this.possible(A)) return false
    this.kept++
    const c = this.#chain, q = c.q
    c.kept++
    const n = this.#n, by: number[][] = Array.from({ length: this.#T }, () => [])
    for (let j = 0; j < n; j++) (by[z[j] as number] as number[]).push(j)
    for (const g of by) for (const a of g) for (const b of g) if (a !== b) q[a * n + b] = (q[a * n + b] as number) + 1
    return true
  }

  endChain (): void {
    const c = this.#chain
    this.#chains++
    if (c.kept === 0) this.#empty++
    else {
      for (let i = 0; i < c.q.length; i++) this.#q[i] = (this.#q[i] as number) + (c.q[i] as number) / c.kept
    }
    this.#chain = this.#fresh()
  }

  verdict (r: Rng): Verdict {
    const n = this.#n, { drawn, kept } = this
    if (this.#chains === 0 || this.#empty > 0) return { ...undetermined(n, kept === 0 ? 'no draw was possible under the model' : 'a chain found no possible state'), drawn, kept }
    const q = this.#q.map((x) => x / this.#chains)
    return { n, q, best: bestPartners(n, q, r), basis: 'probable', drawn, kept }
  }
}

/** Posterior sampling over the assignment of accounts to targets. Each target's count in each window is taken as
 *  Binomial(deposits of its accounts, wakeChance) plus Poisson(extraPerWindow). Prior: every account equally likely at
 *  every target. Redemptions that name an account (the wrong variant) pin that account to its target.
 *
 *  Moves: single-account Gibbs steps and Metropolis swaps of two accounts (a swap keeps sums when deposits match, which
 *  single steps cannot do where counts are tight). Where the model rules nothing out, burn-in anneals the
 *  unexplained-redemption rate from a loose value down to the declared one; where it rules states out, replica exchange
 *  over the penalties of LADDER. What is counted decides `WakeTally`. Several chains from random starts weigh the same, so a chain stuck in one mode cannot
 *  make a pair look certain on its own. This is an estimator, not the exact posterior; on small worlds the tests compare it
 *  with `posteriorWake`. */
export function sampleWake (obs: WakeObservation, k: WakeKnowledge, seed: number, sweeps = 600, burn = 200, chains = 4, given: Partial<SampleOptions> = {}): Verdict {
  const o: SampleOptions = { ladder: LADDER, ...given }
  const r = rng(seed), W = obs.deposits.length, n = (obs.deposits[0] as readonly number[]).length, T = (obs.wakes[0] as readonly number[]).length
  const p = k.wakeChance, mu = k.extraPerWindow, { pinned, conflict } = pinsOf(obs)
  if (conflict) return undetermined(n, 'an account is named at two targets')
  // Search aids; what is counted, WakeTally decides on the declared model alone.
  // (1) The model rules nothing out (0 < p < 1 and mu > 0): burn-in anneals the unseen rate down to the declared one.
  // (2) It rules states out: a chain may pass through them at a penalty per missing or surplus deposit. One replica
  // runs at each penalty of the ladder and neighbours exchange states (replica exchange), so the loose replicas carry
  // the strict one from one exact fit to another. On possible states every replica's density is the declared model's,
  // so the possible states among the strict replica's draws follow the exact posterior.
  const strict = mu <= 0 || p >= 1, LEVELS = 16, mu0 = Math.max(10 * mu, 3), model = wakeLogLik(p, mu)
  type LL = (c: number, A: number) => number
  type LLt = (w: number, t: number, a: number) => number
  const relaxed = (penalty: number): LL => (c, A) => {
    const v = model(c, A)
    if (v > -Infinity) return v
    const near = model(c, c)
    return (near > -Infinity ? near : 0) - penalty * Math.max(1, Math.abs(c - A))
  }
  const annealed: LL[] = strict ? [] : Array.from({ length: LEVELS }, (_, l) => wakeLogLik(p, l === LEVELS - 1 ? mu : mu * (mu0 / mu) ** (1 - l / (LEVELS - 1))))
  const ladder: LL[] = o.ladder.map(relaxed)
  const dep = (w: number, j: number): number => (obs.deposits[w] as readonly number[])[j] as number
  const cnt = (w: number, t: number): number => (obs.wakes[w] as readonly number[])[t] as number
  const free: number[] = []
  for (let j = 0; j < n; j++) if ((pinned[j] as number) < 0) free.push(j)
  const logw = new Float64Array(T), tally = new WakeTally(obs, k, o.mutate)
  interface State { z: Int32Array, A: Int32Array[] }
  const begin = (): State => {
    const z = new Int32Array(n), A = Array.from({ length: W }, () => new Int32Array(T))
    for (let j = 0; j < n; j++) {
      z[j] = (pinned[j] as number) >= 0 ? pinned[j] as number : o.start ? o.start[j] as number : Math.floor(r.next() * T)
      for (let w = 0; w < W; w++) bump(A, w, z[j] as number, dep(w, j))
    }
    return { z, A }
  }
  // log densities as dense rows [window][target][deposits], filled on demand
  const most = maxOf(obs.deposits.map((row) => row.reduce((x, y) => x + y, 0))) + 1
  type Rows = Float64Array[][]
  const rowsOf = (): Rows => Array.from({ length: W }, () => Array.from({ length: T }, () => new Float64Array(most).fill(NaN)))
  const dense = (f: LL): LLt => { const rows = rowsOf(); return (w, t, a) => { const row = (rows[w] as Float64Array[])[t] as Float64Array, hit = row[a] as number; return hit === hit ? hit : (row[a] = f(cnt(w, t), a)) } }
  const sweep = ({ z, A }: State, ll: LLt): void => {
    const move = (j: number, from: number, to: number): void => { for (let w = 0; w < W; w++) { bump(A, w, from, -dep(w, j)); bump(A, w, to, dep(w, j)) } }
    for (const j of free) {
      const cur = z[j] as number
      for (let w = 0; w < W; w++) bump(A, w, cur, -dep(w, j))
      let m = -Infinity
      for (let t = 0; t < T; t++) {
        let v = 0
        for (let w = 0; w < W; w++) { const a = (A[w] as Int32Array)[t] as number; v += ll(w, t, a + dep(w, j)) - ll(w, t, a) }
        logw[t] = v; if (v > m) m = v
      }
      let tot = 0
      for (let t = 0; t < T; t++) { const v = (logw[t] as number) - m; logw[t] = v < -45 ? 0 : Math.exp(v); tot += logw[t] as number }
      let u = r.next() * tot, pick = T - 1
      for (let t = 0; t < T; t++) { u -= logw[t] as number; if (u <= 0) { pick = t; break } }
      z[j] = pick
      for (let w = 0; w < W; w++) bump(A, w, pick, dep(w, j))
    }
    for (let x = 0; x < free.length; x++) {
      const i = free[Math.floor(r.next() * free.length)] as number, j = free[Math.floor(r.next() * free.length)] as number
      const a = z[i] as number, b = z[j] as number
      if (a === b) continue
      let d = 0
      for (let w = 0; w < W; w++) {
        const Aa = (A[w] as Int32Array)[a] as number, Ab = (A[w] as Int32Array)[b] as number, diff = dep(w, j) - dep(w, i)
        d += ll(w, a, Aa + diff) - ll(w, a, Aa) + ll(w, b, Ab - diff) - ll(w, b, Ab)
      }
      if (d >= 0 || r.next() < Math.exp(d)) { move(i, a, b); move(j, b, a); z[i] = b; z[j] = a }
    }
  }
  const density = ({ A }: State, ll: LLt): number => { let v = 0; for (let w = 0; w < W; w++) for (let t = 0; t < T; t++) v += ll(w, t, (A[w] as Int32Array)[t] as number); return v }
  const loose = annealed.map(dense), rungs = strict ? ladder.map(dense) : []
  for (let ch = 0; ch < chains; ch++) {
    const reps = Array.from({ length: strict ? ladder.length : 1 }, begin), top = reps.length - 1
    // a constructed start: cool one state down the ladder, up to ten times, until it is possible; each replica takes
    // the state as it passes. The truth plays no part. Not for a given start, which the replicas must keep.
    if (strict && !o.start) for (let tries = 0; tries < 10; tries++) {
      const x = begin()
      for (let s = 0; s < burn; s++) {
        const l = Math.floor(s / burn * ladder.length)
        sweep(x, rungs[l] as LLt)
        if (s === burn - 1 || Math.floor((s + 1) / burn * ladder.length) > l) reps[l] = { z: x.z.slice(), A: x.A.map((row) => row.slice()) }
      }
      if (tally.possible(x.A)) break
    }
    for (let s = 0; s < sweeps; s++) {
      if (!strict) sweep(reps[0] as State, loose[s < burn ? Math.min(LEVELS - 1, Math.floor(s / burn * LEVELS)) : LEVELS - 1] as LLt)
      else {
        reps.forEach((x, l) => sweep(x, rungs[l] as LLt))
        for (let l = s % 2; l < top; l += 2) {
          const x = reps[l] as State, y = reps[l + 1] as State, lx = rungs[l] as LLt, ly = rungs[l + 1] as LLt
          const d = density(y, lx) + density(x, ly) - density(x, lx) - density(y, ly)
          if (d >= 0 || r.next() < Math.exp(d)) { reps[l] = y; reps[l + 1] = x }
        }
      }
      if (s >= burn && (s - burn) % 2 === 0) { const x = reps[top] as State; tally.add(x.z, x.A) }
    }
    tally.endChain()
  }
  return tally.verdict(r)
}

/** What the poll attacker is declared to know: the chance that an account is left out of a run, and how many accounts
 *  a person has on average (for its prior on how many people there are). */
export interface PollKnowledge { skip: number, accountsPerPerson: number }

/** Posterior sampling over groupings of accounts into devices (a Dirichlet-process mixture, collapsed Gibbs). All
 *  accounts of one person see the same runs R, so each count is about Normal(mean of its group, count * skip): only
 *  left-out polls tell them apart. Group means have a broad Normal prior fitted to all counts; the concentration is set
 *  so that the expected number of groups is accounts / accountsPerPerson. Several chains are pooled. Every account
 *  begins alone; `start` (group labels) is for the mixing check only. */
export function samplePoll (obs: PollObservation, k: PollKnowledge, seed: number, sweeps = 300, burn = 100, chains = 4, start?: ArrayLike<number>): Verdict {
  const c = obs.polls, n = c.length, r = rng(seed), q = new Float64Array(n * n)
  const m0 = c.reduce((s, x) => s + x, 0) / n, s0 = Math.max(1, c.reduce((s, x) => s + (x - m0) ** 2, 0) / n)
  const v = c.map((x) => Math.max(0.25, x * k.skip / (1 - k.skip) + 0.25))
  const want = Math.max(1, n / Math.max(1, k.accountsPerPerson))
  let alpha = 1
  for (let lo = 1e-3, hi = 1e4, it = 0; it < 60; it++) { alpha = Math.sqrt(lo * hi); if (alpha * Math.log(1 + n / alpha) < want) lo = alpha; else hi = alpha }
  let samples = 0
  for (let ch = 0; ch < chains; ch++) {
    // each group: precision-weighted sums for the conjugate Normal posterior of its mean
    const g = new Int32Array(n), size: number[] = [], sw: number[] = [], swx: number[] = [], freeIds: number[] = []
    const open = (): number => { const id = freeIds.pop(); if (id !== undefined) return id; size.push(0); sw.push(0); swx.push(0); return size.length - 1 }
    const add = (j: number, id: number): void => { size[id] = (size[id] as number) + 1; sw[id] = (sw[id] as number) + 1 / (v[j] as number); swx[id] = (swx[id] as number) + (c[j] as number) / (v[j] as number) }
    const del = (j: number, id: number): void => { size[id] = (size[id] as number) - 1; sw[id] = (sw[id] as number) - 1 / (v[j] as number); swx[id] = (swx[id] as number) - (c[j] as number) / (v[j] as number); if (size[id] === 0) { sw[id] = 0; swx[id] = 0; freeIds.push(id) } }
    const ids0 = new Map<number, number>()
    for (let j = 0; j < n; j++) {
      const label = start ? start[j] as number : j, id = ids0.get(label) ?? open()
      ids0.set(label, id); g[j] = id; add(j, id)
    }
    const ids: number[] = [], lw: number[] = []
    const logPred = (j: number, prec: number, mean: number): number => { const var_ = 1 / prec + (v[j] as number); return -0.5 * Math.log(2 * Math.PI * var_) - 0.5 * ((c[j] as number) - mean) ** 2 / var_ }
    for (let s = 0; s < sweeps; s++) {
      for (let j = 0; j < n; j++) {
        del(j, g[j] as number)
        ids.length = 0; lw.length = 0
        let m = -Infinity
        for (let id = 0; id < size.length; id++) {
          if ((size[id] as number) === 0) continue
          const prec = 1 / s0 + (sw[id] as number), mean = (m0 / s0 + (swx[id] as number)) / prec
          const x = Math.log(size[id] as number) + logPred(j, prec, mean)
          ids.push(id); lw.push(x); if (x > m) m = x
        }
        const xNew = Math.log(alpha) + logPred(j, 1 / s0, m0)
        ids.push(-1); lw.push(xNew); if (xNew > m) m = xNew
        let tot = 0
        for (let x = 0; x < lw.length; x++) { lw[x] = Math.exp((lw[x] as number) - m); tot += lw[x] as number }
        let u = r.next() * tot, pick = ids[ids.length - 1] as number
        for (let x = 0; x < lw.length; x++) { u -= lw[x] as number; if (u <= 0) { pick = ids[x] as number; break } }
        if (pick === -1) pick = open()
        g[j] = pick; add(j, pick)
      }
      if (s >= burn) {
        samples++
        const by = new Map<number, number[]>()
        for (let j = 0; j < n; j++) { const l = by.get(g[j] as number); if (l) l.push(j); else by.set(g[j] as number, [j]) }
        for (const l of by.values()) for (const a of l) for (const b of l) if (a !== b) q[a * n + b] = (q[a * n + b] as number) + 1
      }
    }
  }
  for (let i = 0; i < q.length; i++) q[i] = (q[i] as number) / samples
  // a Normal density is positive everywhere: every draw is possible under this model and counted
  return { n, q, best: bestPartners(n, q, r), basis: 'probable', drawn: samples, kept: samples }
}

// ---------------------------------------------------------------- the faulty attacker

/** Mutant: an attacker that sees the truth. Every check that says "the attacker learned nothing" must turn red. */
export function peeking (truth: Truth, seed: number): Verdict {
  const n = truth.personOf.length, q = new Float64Array(n * n)
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (i !== j && truth.personOf[i] === truth.personOf[j]) q[i * n + j] = 1
  return { n, q, best: bestPartners(n, q, rng(seed)), basis: 'certain' }
}
