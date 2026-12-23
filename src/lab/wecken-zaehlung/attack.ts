// The attacker: the shared operator of mediator and gateway. It gets an observation (counts only) and what it is
// declared to know about how the world works (rates, never the truth), and says for every pair of accounts how likely
// they belong to the same person. Nothing in this file imports the truth; the one mutant that sees it gets it as an
// explicit argument, so the test can show that the checks catch it.
import { logFact, rng, type Rng } from './rng'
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
function bestPartners (n: number, q: Float64Array, r: Rng): Int32Array {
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
      const ok = groups.every((g) => { const c = g.map((j) => polls[j] as number); return Math.max(...c) - Math.min(...c) <= tolerance })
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

/** log P(count = c | deposits A): Binomial(A, p) plus Poisson(mu), memoised. */
export function wakeLogLik (p: number, mu: number): (c: number, A: number) => number {
  const memo = new Map<number, number>(), lp = Math.log(p), l1p = p >= 1 ? 0 : Math.log1p(-p), lmu = Math.log(mu)
  return (c, A) => {
    const key = c * 1_000_003 + A, hit = memo.get(key)
    if (hit !== undefined) return hit
    const terms: number[] = []
    let m = -Infinity
    for (let x = 0; x <= Math.min(c, A); x++) {
      if (p >= 1 && x !== A) continue
      const t = logFact(A) - logFact(x) - logFact(A - x) + x * lp + (A - x) * l1p + (-mu + (c - x) * lmu - logFact(c - x))
      terms.push(t); if (t > m) m = t
    }
    const v = m === -Infinity ? -1e9 : m + Math.log(terms.reduce((s, t) => s + Math.exp(t - m), 0))
    memo.set(key, v)
    return v
  }
}

/** The exact posterior of the same model as `sampleWake`, by weighing every assignment: for small worlds, to check the
 *  sampler against. */
export function posteriorWake (obs: WakeObservation, k: WakeKnowledge): Verdict {
  const W = obs.deposits.length, n = (obs.deposits[0] as readonly number[]).length, T = (obs.wakes[0] as readonly number[]).length
  if (n * Math.log(Math.max(T, 1)) > Math.log(ENUMERATION_LIMIT)) return undetermined(n, `${T}^${n} assignments, over the enumeration limit`)
  const ll = wakeLogLik(k.wakeChance, Math.max(k.extraPerWindow, 1e-3)), z = new Array<number>(n).fill(0), q = new Float64Array(n * n)
  const all: { w: number, z: number[] }[] = []
  const visit = (i: number): void => {
    if (i === n) {
      let w = 0
      for (let x = 0; x < W; x++) {
        const A = new Array<number>(T).fill(0)
        z.forEach((t, j) => { A[t] = (A[t] as number) + ((obs.deposits[x] as readonly number[])[j] as number) })
        for (let t = 0; t < T; t++) w += ll((obs.wakes[x] as readonly number[])[t] as number, A[t] as number)
      }
      all.push({ w, z: [...z] })
      return
    }
    for (let t = 0; t < T; t++) { z[i] = t; visit(i + 1) }
  }
  visit(0)
  const top = Math.max(...all.map((a) => a.w))
  if (!(top > -1e8)) return undetermined(n, 'no assignment is possible under the model')
  let tot = 0
  for (const a of all) {
    const e = Math.exp(a.w - top)
    tot += e
    for (let x = 0; x < n; x++) for (let y = 0; y < n; y++) if (x !== y && a.z[x] === a.z[y]) q[x * n + y] = (q[x * n + y] as number) + e
  }
  for (let i = 0; i < q.length; i++) q[i] = (q[i] as number) / tot
  return { n, q, best: bestPartners(n, q, rng(n * 31 + T)), basis: 'probable' }
}

const bump = (A: Int32Array[], w: number, t: number, d: number): void => { const row = A[w] as Int32Array; row[t] = (row[t] as number) + d }

/** Posterior sampling over the assignment of accounts to targets. Each target's count in each window is taken as
 *  Binomial(deposits of its accounts, wakeChance) plus Poisson(extraPerWindow). Prior: every account equally likely at
 *  every target. Redemptions that name an account (the wrong variant) pin that account to its target.
 *
 *  Moves: single-account Gibbs steps and Metropolis swaps of two accounts (a swap keeps sums when deposits match, which
 *  single steps cannot do where counts are tight). Burn-in anneals the unexplained-redemption rate from a loose value
 *  down to the declared one. Several chains from random starts are pooled, so a chain stuck in one mode cannot make a
 *  pair look certain on its own. This is an estimator, not the exact posterior; on small worlds the tests compare it
 *  with `posteriorWake`. Where counts are tight (everything wakes, nothing unseen) single chains can stick in one of
 *  several exact fits, so the pooled weights of those fits are rough. */
export function sampleWake (obs: WakeObservation, k: WakeKnowledge, seed: number, sweeps = 600, burn = 200, chains = 4): Verdict {
  const r = rng(seed), W = obs.deposits.length, n = (obs.deposits[0] as readonly number[]).length, T = (obs.wakes[0] as readonly number[]).length
  const p = k.wakeChance, mu = Math.max(k.extraPerWindow, 1e-3)
  const LEVELS = 16, mu0 = Math.max(10 * mu, 3), lls = Array.from({ length: LEVELS }, (_, l) => wakeLogLik(p, mu * (mu0 / mu) ** (1 - l / (LEVELS - 1))))
  let ll = lls[0] as (c: number, A: number) => number
  const setLevel = (l: number): void => { ll = lls[l] as (c: number, A: number) => number }
  const pinned = new Int32Array(n).fill(-1)
  for (const t of obs.tagged) pinned[t.account] = t.target
  const dep = (w: number, j: number): number => (obs.deposits[w] as readonly number[])[j] as number
  const cnt = (w: number, t: number): number => (obs.wakes[w] as readonly number[])[t] as number
  const free: number[] = []
  for (let j = 0; j < n; j++) if ((pinned[j] as number) < 0) free.push(j)
  const q = new Float64Array(n * n), logw = new Float64Array(T)
  let samples = 0
  for (let ch = 0; ch < chains; ch++) {
    const z = new Int32Array(n), A = Array.from({ length: W }, () => new Int32Array(T))
    const move = (j: number, from: number, to: number): void => { for (let w = 0; w < W; w++) { bump(A, w, from, -dep(w, j)); bump(A, w, to, dep(w, j)) } }
    for (let j = 0; j < n; j++) {
      z[j] = (pinned[j] as number) >= 0 ? pinned[j] as number : Math.floor(r.next() * T)
      for (let w = 0; w < W; w++) bump(A, w, z[j] as number, dep(w, j))
    }
    for (let s = 0; s < sweeps; s++) {
      setLevel(s < burn ? Math.min(LEVELS - 1, Math.floor(s / burn * LEVELS)) : LEVELS - 1)
      for (const j of free) {
        const cur = z[j] as number
        for (let w = 0; w < W; w++) bump(A, w, cur, -dep(w, j))
        let m = -Infinity
        for (let t = 0; t < T; t++) {
          let v = 0
          for (let w = 0; w < W; w++) { const a = (A[w] as Int32Array)[t] as number; v += ll(cnt(w, t), a + dep(w, j)) - ll(cnt(w, t), a) }
          logw[t] = v; if (v > m) m = v
        }
        let tot = 0
        for (let t = 0; t < T; t++) { logw[t] = Math.exp((logw[t] as number) - m); tot += logw[t] as number }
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
          d += ll(cnt(w, a), Aa + diff) - ll(cnt(w, a), Aa) + ll(cnt(w, b), Ab - diff) - ll(cnt(w, b), Ab)
        }
        if (d >= 0 || r.next() < Math.exp(d)) { move(i, a, b); move(j, b, a); z[i] = b; z[j] = a }
      }
      if (s >= burn && (s - burn) % 2 === 0) {
        samples++
        const by: number[][] = Array.from({ length: T }, () => [])
        for (let j = 0; j < n; j++) (by[z[j] as number] as number[]).push(j)
        for (const g of by) for (const a of g) for (const b of g) if (a !== b) q[a * n + b] = (q[a * n + b] as number) + 1
      }
    }
  }
  for (let i = 0; i < q.length; i++) q[i] = (q[i] as number) / samples
  return { n, q, best: bestPartners(n, q, r), basis: 'probable' }
}

/** What the poll attacker is declared to know: the chance that an account is left out of a run, and how many accounts
 *  a person has on average (for its prior on how many people there are). */
export interface PollKnowledge { skip: number, accountsPerPerson: number }

/** Posterior sampling over groupings of accounts into devices (a Dirichlet-process mixture, collapsed Gibbs). All
 *  accounts of one person see the same runs R, so each count is about Normal(mean of its group, count * skip): only
 *  left-out polls tell them apart. Group means have a broad Normal prior fitted to all counts; the concentration is set
 *  so that the expected number of groups is accounts / accountsPerPerson. Several chains are pooled. */
export function samplePoll (obs: PollObservation, k: PollKnowledge, seed: number, sweeps = 300, burn = 100, chains = 4): Verdict {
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
    for (let j = 0; j < n; j++) { const id = open(); g[j] = id; add(j, id) }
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
  return { n, q, best: bestPartners(n, q, r), basis: 'probable' }
}

// ---------------------------------------------------------------- the faulty attacker

/** Mutant: an attacker that sees the truth. Every check that says "the attacker learned nothing" must turn red. */
export function peeking (truth: Truth, seed: number): Verdict {
  const n = truth.personOf.length, q = new Float64Array(n * n)
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (i !== j && truth.personOf[i] === truth.personOf[j]) q[i * n + j] = 1
  return { n, q, best: bestPartners(n, q, rng(seed)), basis: 'certain' }
}
