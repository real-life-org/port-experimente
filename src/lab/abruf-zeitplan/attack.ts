// The operator: it sees how often each account was polled on each day, and knows the polling plan, the rates and the
// habits (`dayLaw`), not the truth. Everything here is an exact posterior; there is no sampler and nothing to mix.
import { bestPartners, undetermined, type Verdict } from '../wecken-zaehlung/attack'
import { maxOf, rng } from '../wecken-zaehlung/rng'
import { dayLaw, offShare, typesOf, type Life, type Plan } from './device'

/** counts[account][day] */
export type Counts = readonly (readonly number[])[]
const logAdd = (a: number, b: number): number => (a < b ? logAdd(b, a) : b === -Infinity ? a : a + Math.log1p(Math.exp(b - a)))

/** log P(the daily counts of these accounts | they share one phone), over every type of phone, hidden day and
 *  sequence of days off. */
export function evidence (plan: Plan, l: Life): (group: Counts) => number {
  const types = typesOf(l).map((t) => ({ t, law: dayLaw(plan, l, t), memo: new Map<number, number>() })), off0 = offShare(l)
  return (group) => {
    const days = (group[0] as readonly number[]).length, day = new Array<number>(group.length)
    let all = -Infinity
    for (const { t, law, memo } of types) {
      if (memo.size > 1_000_000) memo.clear()
      let on = 1 - off0, off = off0, log = Math.log(t.weight)
      for (let d = 0; d < days; d++) {
        if (d > 0) { const o = on * l.offStart + off * l.offStay; on = on * (1 - l.offStart) + off * (1 - l.offStay); off = o }
        for (let i = 0; i < day.length; i++) day[i] = (group[i] as readonly number[])[d] as number
        day.sort((a, b) => a - b)
        const key = day.reduce((k, c) => k * 200 + c + 1, 0)
        let p = memo.get(key)
        if (p === undefined) {
          p = 0
          const rows = day.map((c) => law.chance[c])
          if (rows.every((x) => x)) for (let h = 0; h < law.weight.length; h++) { let w = law.weight[h] as number; for (const row of rows) w *= (row as Float64Array)[h] as number; p += w }
          memo.set(key, p)
        }
        on *= p
        if ((day[day.length - 1] as number) > 0) off = 0
        const s = on + off
        if (!(s > 0)) { log = -Infinity; break }
        on /= s; off /= s; log += Math.log(s)
      }
      all = logAdd(all, log)
    }
    return all
  }
}

/** Every account belongs to a phone with exactly k of them (the operator knows k): the exact chance of every pair,
 *  over every way to split the accounts, by dynamic programming over subsets. */
export function groups (counts: Counts, k: number, plan: Plan, l: Life, ev = evidence(plan, l)): Verdict {
  const n = counts.length, full = 2 ** n - 1
  if (n > 21 || n % k !== 0) return undetermined(n, `${n} accounts in groups of ${k}: not computed`)
  const w = new Map<number, number>(), pick = (at: number, set: number[]): void => {
    if (set.length === k) { w.set(set.reduce((m, i) => m | 1 << i, 0), ev(set.map((i) => counts[i] as readonly number[]))); return }
    for (let i = at; i < n; i++) pick(i + 1, [...set, i])
  }
  pick(0, [])
  const byLowest: [number, number][][] = Array.from({ length: n }, () => [])
  for (const [m, x] of w) if (x > -Infinity) (byLowest[31 - Math.clz32(m & -m)] as [number, number][]).push([m, x])
  // f[S]: log of the summed weight of every split of the set S
  const f = new Float64Array(full + 1).fill(-Infinity)
  f[0] = 0
  const size = (s: number): number => { let c = 0; for (; s; s &= s - 1) c++; return c }
  for (let s = 1; s <= full; s++) if (size(s) % k === 0) for (const [m, x] of byLowest[31 - Math.clz32(s & -s)] as [number, number][]) if ((m & s) === m && (f[s ^ m] as number) > -Infinity) f[s] = logAdd(f[s] as number, x + (f[s ^ m] as number))
  if (f[full] === -Infinity) return undetermined(n, 'no split of the accounts is possible under the model')
  const q = new Float64Array(n * n)
  for (const [m, x] of w) {
    const p = Math.exp(x + (f[full ^ m] as number) - (f[full] as number))
    if (p > 0) for (let i = 0; i < n; i++) if (m >> i & 1) for (let j = 0; j < n; j++) if (j !== i && m >> j & 1) q[i * n + j] = (q[i * n + j] as number) + p
  }
  return { n, q, best: bestPartners(n, q, rng(n)), basis: 'probable' }
}

/** Account 0 has exactly one partner among the others, which are otherwise all on phones of their own: the exact
 *  chance of each. Null if none is possible. */
export function partner (counts: Counts, plan: Plan, l: Life, ev = evidence(plan, l)): number[] | null {
  const [me, ...rest] = counts, x = rest.map((c) => ev([me as readonly number[], c]) - ev([c])), top = maxOf(x)
  if (!(top > -Infinity)) return null
  const p = x.map((v) => Math.exp(v - top)), sum = p.reduce((a, b) => a + b, 0)
  return p.map((v) => v / sum)
}
