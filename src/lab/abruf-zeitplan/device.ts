// A phone over days, and when it polls each of its relationship accounts under a polling plan. The same rules twice:
// `phone` and `pollsOf` draw them, `dayLaw` states their probabilities. The attacker knows the second, exactly.
import { int, logFact, poisson, type Rng } from '../wecken-zaehlung/rng'

/** 'all': every run asks every account (the app today). 'pick': every run asks each account with chance `share`.
 *  'fixed': `perDay` polls are due per account and day, made at the next run, several at once if several are overdue;
 *  what is still open at midnight is dropped. Due times are the same for all accounts, or each account's own (`own`:
 *  drawn anew every day). `opens`: opening the app asks 'all' accounts on top, or is a run like any other ('plan'). */
export type Plan = { opens: 'all' | 'plan' } & (
  | { kind: 'all' }
  | { kind: 'pick', share: number }
  | { kind: 'fixed', perDay: number, own: boolean })

/** Assumptions, not measurements. A phone has one `grant`, one `opens` rate and one night habit for the whole time. */
export interface Life {
  /** share of the 96 quarter hours of a day in which the system grants a background run; one of these per phone */
  grants: readonly number[]
  /** openings of the app per day, one of these per phone */
  opens: readonly number[]
  /** share of phones switched off every night, from between 21:00 and 24:00 until between 6:00 and 8:15 */
  night: number
  /** whole days off: chance that one begins, chance that the next day is off too */
  offStart: number
  offStay: number
  /** chance that a run leaves one account out (partial abort). Not drawn for a 'fixed' plan, which would make
   *  the poll up at the next run: see the limits in the README */
  skip: number
}
export const LIFE: Life = { grants: [0.3, 0.5, 0.7, 0.9], opens: [4, 15], night: 0.4, offStart: 0.015, offStay: 0.5, skip: 0.02 }

export const SLOTS = 96, MAX_OPENS = 40
const DOWN = [84, 96], UP = [24, 33]
export interface Type { grant: number, opens: number, night: boolean, weight: number }
export const typesOf = (l: Life): Type[] => l.grants.flatMap((grant) => l.opens.flatMap((opens) => [true, false].map((night) =>
  ({ grant, opens, night, weight: (night ? l.night : 1 - l.night) / l.grants.length / l.opens.length })))).filter((t) => t.weight > 0)
export const offShare = (l: Life): number => (l.offStart > 0 ? l.offStart / (l.offStart + 1 - l.offStay) : 0)

/** A day's runs in order; null for a whole day off. */
export type Day = readonly { slot: number, open: boolean }[] | null

export function phone (r: Rng, l: Life, days: number): Day[] {
  const types = typesOf(l)
  let u = r.next(), t = types[types.length - 1] as Type, off = r.next() < offShare(l)
  for (const x of types) { u -= x.weight; if (u <= 0) { t = x; break } }
  return Array.from({ length: days }, (_, d) => {
    if (d > 0) off = r.next() < (off ? l.offStay : l.offStart)
    if (off) return null
    const [from, to] = t.night ? [UP[0]! + int(r, UP[1]! - UP[0]!), DOWN[0]! + int(r, DOWN[1]! - DOWN[0]!)] : [0, SLOTS], runs: { slot: number, open: boolean }[] = []
    for (let slot = from; slot < to; slot++) if (r.next() < t.grant) runs.push({ slot, open: false })
    for (let i = Math.min(MAX_OPENS, poisson(r, t.opens)); i > 0; i--) runs.push({ slot: from + int(r, to - from), open: true })
    return runs.sort((a, b) => a.slot - b.slot)
  })
}

/** A poll: the quarter hour, and which of the day's runs made it (several runs can share a quarter hour). */
export interface Poll { slot: number, run: number }
/** The polls of one account on one day. */
export function pollsOf (r: Rng, plan: Plan, l: Life, day: Day): Poll[] {
  if (!day) return []
  const out: Poll[] = [], due = plan.kind === 'fixed' ? Array.from({ length: plan.perDay }, (_, i) => SLOTS * (plan.own ? r.next() : (i + 0.5) / plan.perDay)).sort((a, b) => a - b) : []
  day.forEach(({ slot, open }, run) => {
    const poll = { slot, run }
    if (plan.kind === 'all') { if (r.next() >= l.skip) out.push(poll); return }
    if (open && plan.opens === 'all') out.push(poll)
    if (plan.kind === 'pick') { if (!(open && plan.opens === 'all') && r.next() < plan.share * (1 - l.skip)) out.push(poll) } else while (due.length && (due[0] as number) < slot + 1) { due.shift(); out.push(poll) }
  })
  return out
}

// ---------------------------------------------------------------- the same, as probabilities

const logBin = (k: number, n: number, p: number): number =>
  k < 0 || k > n || (p <= 0 && k > 0) || (p >= 1 && k < n) ? -Infinity : logFact(n) - logFact(k) - logFact(n - k) + (k ? k * Math.log(p) : 0) + (n - k ? (n - k) * Math.log(1 - p) : 0)
const bin = (k: number, n: number, p: number): number => Math.exp(logBin(k, n, p))
const opensLaw = (rate: number): number[] => {
  const p = Array.from({ length: MAX_OPENS + 1 }, (_, o) => Math.exp(o * Math.log(rate) - rate - logFact(o)))
  // the capped rest, summed term by term: 1 minus the others would round it to 0 or below
  for (let o = MAX_OPENS + 1; o < MAX_OPENS + 200; o++) p[MAX_OPENS] = (p[MAX_OPENS] as number) + Math.exp(o * Math.log(rate) - rate - logFact(o))
  return p
}

/** What a day on is like for a phone of this type, as far as the counts depend on it: `weight[h]` the chance of the
 *  hidden day h, `chance[c][h]` that an account is polled c times on it. Given h the accounts are independent. Every
 *  hidden day with a positive chance is kept, however small: what the phone can do is never impossible here. The
 *  logarithms serve where a product of small chances would round to 0. */
export interface DayLaw { weight: Float64Array, chance: Float64Array[], logWeight: Float64Array, logChance: Float64Array[] }

export function dayLaw (plan: Plan, l: Life, t: Type): DayLaw {
  const spans: [number, number][] = t.night
    ? Array.from({ length: UP[1]! - UP[0]! }, (_, a) => Array.from({ length: DOWN[1]! - DOWN[0]! }, (_, b): [number, number] => [UP[0]! + a, DOWN[0]! + b])).flat()
    : [[0, SLOTS]]
  const extra = plan.kind !== 'all' && plan.opens === 'all', opens = opensLaw(t.opens), hidden = new Map<number, number>()
  const put = (o: number, x: number, w: number): void => { const k = (extra ? o : 0) * 1000 + x; hidden.set(k, (hidden.get(k) ?? 0) + w / spans.length) }
  for (const [from, to] of spans) opens.forEach((po, o) => {
    if (plan.kind === 'fixed') {
      // x: quarter hours of the day gone by at the end of its last run; 0 if it had none
      let before = 0
      for (let s = from - 1; s < to; s++) {
        const upTo = (1 - t.grant) ** (to - 1 - s) * ((s - from + 1) / (to - from)) ** o
        put(o, s < from ? 0 : s + 1, po * (upTo - before)); before = upTo
      }
    // x: runs that ask by plan
    } else for (let g = 0; g <= to - from; g++) put(o, extra ? g : g + o, po * bin(g, to - from, t.grant))
  })
  const hs = [...hidden].filter(([, w]) => w > 0), top = plan.kind === 'fixed' ? plan.perDay : SLOTS + MAX_OPENS
  const logChance = Array.from({ length: top + MAX_OPENS + 1 }, (_, c) => Float64Array.from(hs, ([k]) => {
    const x = k % 1000, own = c - Math.floor(k / 1000)
    if (plan.kind === 'fixed') return plan.own ? logBin(own, plan.perDay, x / SLOTS) : own === Array.from({ length: plan.perDay }, (_, i) => SLOTS * (i + 0.5) / plan.perDay).filter((d) => d < x).length ? 0 : -Infinity
    return logBin(own, x, (plan.kind === 'pick' ? plan.share : 1) * (1 - l.skip))
  }))
  const weight = Float64Array.from(hs, ([, w]) => w)
  return { weight, chance: logChance.map((row) => row.map(Math.exp)), logWeight: weight.map(Math.log), logChance }
}

/** A 'fixed' plan that makes up missed polls on later days instead of dropping them: daily counts out of what was
 *  made on time each day. `on[d]`: whether the phone ran at all on day d. */
export function makeUpLater (onTime: readonly number[], on: readonly boolean[], perDay: number): number[] {
  let open = 0
  return onTime.map((b, d) => { const c = on[d] ? open + b : 0; open += perDay - c; return c })
}
/** What the operator reads back from those counts: exactly the polls made on time, so making up later hides nothing
 *  from daily counts. */
export function readBack (counts: readonly number[], perDay: number): number[] {
  let open = 0
  return counts.map((c) => { const b = Math.max(0, c - open); open += perDay - c; return b })
}
