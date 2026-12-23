// The oracle. It knows the truth only from the generator and judges what the attacker said, pair by pair, against it.
// It never takes anything from the attacker as true. Each score comes twice: against the real truth and against a
// random relabelling of it with the same group sizes (the reference). An attacker that learned nothing from the counts
// scores the same against both.
import { claimOf, type ClaimMutation, type Verdict } from './attack'
import { shuffledTruth, type Truth } from './world'

export interface Score {
  /** pairs of accounts that truly share a person */
  truePairs: number
  /** pairs the attacker called linked; of these, how many truly share a person and how many do not */
  linked: number
  linkedRight: number
  linkedWrong: number
  /** pairs called excluded that truly share a person */
  excludedWrong: number
  /** pairs left undetermined */
  undetermined: number
  /** accounts with at least one pair called linked */
  covered: number
  /** accounts that have a true partner at all, and of those, how many got a true partner as forced choice */
  eligible: number
  bestRight: number
  accounts: number
}

export function score (v: Verdict, t: Truth, mutate?: ClaimMutation): Score {
  const n = v.n, who = t.personOf
  if (who.length !== n) throw new Error('verdict and truth disagree on the number of accounts')
  const s: Score = { truePairs: 0, linked: 0, linkedRight: 0, linkedWrong: 0, excludedWrong: 0, undetermined: 0, covered: 0, eligible: 0, bestRight: 0, accounts: n }
  const size = new Map<number, number>()
  for (const p of who) size.set(p, (size.get(p) ?? 0) + 1)
  for (let i = 0; i < n; i++) {
    let covered = false
    for (let j = 0; j < n; j++) {
      if (j === i) continue
      const same = who[i] === who[j], c = claimOf(v, i, j, mutate)
      if (c === 'linked') covered = true
      if (j < i) continue
      if (same) s.truePairs++
      if (c === 'linked') { s.linked++; same ? s.linkedRight++ : s.linkedWrong++ } else if (c === 'excluded') { if (same) s.excludedWrong++ } else s.undetermined++
    }
    if (covered) s.covered++
    if ((size.get(who[i] as number) as number) > 1) {
      s.eligible++
      const b = v.best[i] as number
      if (b >= 0 && who[b] === who[i]) s.bestRight++
    }
  }
  return s
}

export interface Rates {
  /** share of truly linked pairs the attacker called linked */
  linkedRight: number
  /** share of the pairs called linked that are wrong */
  linkedWrong: number
  /** share of truly linked pairs the attacker called excluded */
  excludedWrong: number
  /** share of accounts with at least one pair called linked */
  covered: number
  /** share of accounts whose forced-choice partner is a true one */
  best: number
}

export const rates = (s: Score): Rates => ({
  linkedRight: s.truePairs ? s.linkedRight / s.truePairs : 0,
  linkedWrong: s.linked ? s.linkedWrong / s.linked : 0,
  excludedWrong: s.truePairs ? s.excludedWrong / s.truePairs : 0,
  covered: s.accounts ? s.covered / s.accounts : 0,
  best: s.eligible ? s.bestRight / s.eligible : 0,
})

export type OracleMutation = 'trustAttacker' | ClaimMutation

/** Judge a verdict against the truth and against the reference. */
export function judge (v: Verdict, t: Truth, seed: number, mutate?: OracleMutation): { real: Rates, ref: Rates } {
  const truth = mutate === 'trustAttacker' ? attackerAsTruth(v) : t, m = mutate === 'trustAttacker' ? undefined : mutate
  return { real: rates(score(v, truth, m)), ref: rates(score(v, shuffledTruth(truth, seed), m)) }
}

/** Mutant: the oracle takes the attacker's forced choices as the truth (accounts joined along their chosen partners). */
function attackerAsTruth (v: Verdict): Truth {
  const parent = Array.from({ length: v.n }, (_, i) => i)
  const find = (x: number): number => { while (parent[x] !== x) x = parent[x] = parent[parent[x] as number] as number; return x }
  for (let i = 0; i < v.n; i++) { const b = v.best[i] as number; if (b >= 0) parent[find(i)] = find(b) }
  return { personOf: parent.map((_, i) => find(i)) }
}
