// Which polling plan hides from daily counts which accounts share a phone, and what it costs in delay and polls.
import { type Verdict } from '../wecken-zaehlung/attack'
import { rates, score } from '../wecken-zaehlung/oracle'
import { int, rng, shuffle } from '../wecken-zaehlung/rng'
import type { Truth } from '../wecken-zaehlung/world'
import { evidence, groups, partner, type Counts } from './attack'
import { LIFE, phone, pollsOf, SLOTS, type Day, type Life, type Plan, type Poll } from './device'

/** Fixed before any number was seen; the reasons are in the README. */
export const LIMIT = 0.05, WORLDS = 100, PHONES = 6, EACH = 3, STRANGERS = 299

export interface Finding { mean: number, chance: number, half: number, says: 'linked' | 'not linked' | 'undetermined' }
/** The verdict of one measure, from one value per world. `half`: three standard errors of the mean, at least 3 / worlds
 *  (what a rate never seen in that many worlds can still be). Mutation `noBand` forgets the band. */
export function finding (xs: readonly (number | null)[], chance: number, mutate?: 'noBand'): Finding {
  const m = xs.length
  if (m < 2 || xs.some((x) => x === null || !Number.isFinite(x))) return { mean: NaN, chance, half: NaN, says: 'undetermined' }
  const v = xs as readonly number[], mean = v.reduce((a, b) => a + b, 0) / m
  const half = mutate === 'noBand' ? 0 : Math.max(3 / m, 3 * Math.sqrt(v.reduce((s, x) => s + (x - mean) ** 2, 0) / (m - 1) / m))
  const over = mean - chance
  return { mean, chance, half, says: over - half > 0 ? 'linked' : over + half <= LIMIT ? 'not linked' : 'undetermined' }
}

const countsOf = (r: ReturnType<typeof rng>, plan: Plan, l: Life, days: readonly Day[]): number[] => days.map((d) => pollsOf(r, plan, l, d).length)

/** PHONES phones with EACH accounts, labels shuffled. */
export function groupWorld (plan: Plan, l: Life, days: number, seed: number): { counts: Counts, truth: Truth } {
  const r = rng(seed), order = shuffle(r, Array.from({ length: PHONES * EACH }, (_, i) => i)), counts: number[][] = [], personOf: number[] = []
  for (let p = 0; p < PHONES; p++) {
    const ds = phone(r, l, days)
    for (let a = 0; a < EACH; a++) { const at = order[p * EACH + a] as number; counts[at] = countsOf(r, plan, l, ds); personOf[at] = p }
  }
  return { counts, truth: { personOf } }
}

/** One world of the crowd: whether the forced choice hits the partner `at` (ties share the hit) and whether it is
 *  linked at 0.95. Null without a basis, never a miss. */
export function hitOf (p: readonly number[] | null, at: number): { choice: number | null, sure: number | null } {
  if (!p) return { choice: null, sure: null }
  const near = Math.max(...p) * (1 - 1e-9), own = p[at] as number
  return { choice: own >= near ? 1 / p.filter((x) => x >= near).length : 0, sure: own >= 0.95 ? 1 : 0 }
}

export interface Leak { choice: Finding, pairs: Finding, crowd: Finding, crowdSure: Finding }
export function leak (plan: Plan, l: Life, days: number, worlds = WORLDS): Leak {
  const ev = evidence(plan, l), choice: (number | null)[] = [], pairs: (number | null)[] = [], crowd: (number | null)[] = [], sure: (number | null)[] = []
  for (let seed = 1; seed <= worlds; seed++) {
    const w = groupWorld(plan, l, days, seed), v: Verdict = groups(w.counts, EACH, plan, l, ev), s = v.basis === 'none' ? null : rates(score(v, w.truth))
    choice.push(s && s.best); pairs.push(s && s.linkedRight)
    // account 0 and one more on the same phone, among accounts of STRANGERS - 1 other phones
    const r = rng(seed + 1_000_000), mine = phone(r, l, days), at = int(r, STRANGERS), one = (): number[] => countsOf(r, plan, l, phone(r, l, days))
    const p = hitOf(partner([countsOf(r, plan, l, mine), ...Array.from({ length: STRANGERS }, (_, j) => (j === at ? countsOf(r, plan, l, mine) : one()))], plan, l, ev), at)
    crowd.push(p.choice); sure.push(p.sure)
  }
  return { choice: finding(choice, (EACH - 1) / (PHONES * EACH - 1)), pairs: finding(pairs, 0), crowd: finding(crowd, 1 / STRANGERS), crowdSure: finding(sure, 0) }
}

/** Bytes of one poll, out and in: a fetch with nothing waiting, with a valid token and with a full sign-in; measured
 *  in trust-protocol, binding/README.md, "Looking for mail without collecting it" (23 December 2026). */
export const BYTES = { token: 536 + 347, signIn: 3556 + 1795 }

export interface Cost { median: number, p95: number, in15: number, in60: number, polls: number, runs: Record<number, number> }
/** How many of a day's runs make a poll for at least one of the accounts. */
export const runsWithPoll = (accounts: readonly (readonly Poll[])[]): number => new Set(accounts.flat().map((p) => p.run)).size
/** Delay from a message's arrival (any minute, phone on or off) to the next poll of its account, in minutes. */
export function cost (plan: Plan, l: Life, phones = 400, days = 56): Cost {
  const delays: number[] = [], runs: Record<number, number> = { 10: 0, 300: 0 }
  let polls = 0
  for (let x = 0; x < phones; x++) {
    // the same phones for every plan
    const ds = phone(rng(x + 1), l, days), r = rng(x + 2_000_000), one = (upTo = days): Poll[][] => ds.slice(0, upTo).map((d) => pollsOf(r, plan, l, d))
    const mine = one().flatMap((d, i) => d.map((p) => i * SLOTS + p.slot))
    polls += mine.length
    for (let m = 0, i = 0; m < days - 14; m++) {
      // one message at a random moment of each day but the last two weeks; a poll falls at the end of its quarter hour
      const t = (m + r.next()) * SLOTS
      while (i < mine.length && (mine[i] as number) + 1 <= t) i++
      delays.push(i < mine.length ? ((mine[i] as number) + 1 - t) * 15 : Infinity)
    }
    // runs that have a poll to make: over the first week
    for (const n of [10, 300]) { const week = Array.from({ length: n }, () => one(7)); for (let d = 0; d < 7; d++) runs[n] = (runs[n] as number) + runsWithPoll(week.map((w) => w[d] as Poll[])) / phones / 7 }
  }
  delays.sort((a, b) => a - b)
  const at = (q: number): number => delays[Math.floor(q * delays.length)] as number, within = (m: number): number => delays.filter((d) => d <= m).length / delays.length
  return { median: at(0.5), p95: at(0.95), in15: within(15), in60: within(60), polls: polls / phones / days, runs }
}

// ---------------------------------------------------------------- the tables of the README

const pick = (perDay: string, share: number, opens: 'all' | 'plan' = 'plan'): [string, Plan] => [`A: each run asks a random ${perDay} of the accounts`, { kind: 'pick', share, opens }]
const fixed = (perDay: number, own: boolean, opens: 'all' | 'plan' = 'plan'): Plan => ({ kind: 'fixed', perDay, own, opens })
const C = (n: number): [string, Plan] => [`C: ${n} a day per account, at its own random times`, fixed(n, true)]
export const PLANS: [string, Plan][] = [
  ['today: every run asks every account', { kind: 'all', opens: 'all' }],
  pick('half', 1 / 2), pick('eighth', 1 / 8), pick('32nd', 1 / 32),
  ['B: 24 a day per account, same times for all', fixed(24, false)], ['B: 8 a day per account, same times for all', fixed(8, false)],
  C(24), C(8), C(2),
  ['A, an eighth, but opening the app asks all', { kind: 'pick', share: 1 / 8, opens: 'all' }],
  ['C, 8 a day, but opening the app asks all', fixed(8, true, 'all')],
]
const noDays = { offStart: 0 }, alike = { grants: [0.6], opens: [8] }
/** What gives the accounts away: the same plans in lives without some of the shared causes. */
export const LIVES: [string, Plan, Life][] = ([['A, an eighth', PLANS[2]![1]], ['C, 8 a day', PLANS[7]![1]]] as [string, Plan][]).flatMap(([n, p]): [string, Plan, Life][] => [
  [`${n}: no whole days off`, p, { ...LIFE, ...noDays }],
  [`${n}: no nights off`, p, { ...LIFE, night: 0 }],
  [`${n}: neither`, p, { ...LIFE, ...noDays, night: 0 }],
  [`${n}: neither, and all phones alike`, p, { ...LIFE, ...noDays, night: 0, ...alike }],
])

const pct = (x: number): string => `${(100 * x).toFixed(x > 0 && x < 0.1 ? 1 : 0)} %`
const cell = (f: Finding): string => (Number.isNaN(f.mean) ? 'undetermined: no basis' : `${pct(f.mean)} ±${(100 * f.half).toFixed(1)} **${f.says}**`)
export const LEAK_HEAD = '| plan | observed | small world: forced choice right (chance 12 %) | small world: true pairs linked at 0.95 | one partner among 299: forced choice right (chance 0.3 %) | one partner among 299: linked at 0.95 |\n|---|---|---:|---:|---:|---:|'
export function leakLine (name: string, plan: Plan, l: Life, weeks: number): string {
  const x = leak(plan, l, weeks * 7)
  return `| ${name} | ${weeks} weeks | ${cell(x.choice)} | ${cell(x.pairs)} | ${cell(x.crowd)} | ${cell(x.crowdSure)} |`
}
const time = (m: number): string => (m === Infinity ? 'over 14 days' : m < 90 ? `${Math.round(m)} min` : `${(m / 60).toFixed(1)} h`)
const mb = (b: number): string => (b / 1e6).toFixed(b < 1e6 ? 2 : 1)
export function costTable (): string {
  return ['| plan | delay, median | delay, 95th percentile | within 15 min | within 60 min | polls per account and day | 10 accounts: polls / runs with a poll a day | 300 accounts: polls / runs with a poll a day | 300 accounts, MB a day: valid token / full sign-in each time |', '|---|---:|---:|---:|---:|---:|---:|---:|---:|',
    ...PLANS.map(([name, plan]) => {
      const c = cost(plan, LIFE), n = (k: number): string => `${Math.round(k * c.polls)} / ${Math.round(c.runs[k] as number)}`
      return `| ${name} | ${time(c.median)} | ${time(c.p95)} | ${pct(c.in15)} | ${pct(c.in60)} | ${c.polls.toFixed(1)} | ${n(10)} | ${n(300)} | ${mb(300 * c.polls * BYTES.token)} / ${mb(300 * c.polls * BYTES.signIn)} |`
    })].join('\n')
}
