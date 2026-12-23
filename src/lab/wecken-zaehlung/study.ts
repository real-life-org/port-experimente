// The study: worlds over many seeds and parameters, each judged by the oracle against the truth and the reference.
// The result is numbers, not passed or failed.
import { posteriorWake, samplePoll, sampleWake, type Verdict } from './attack'
import { judge, type Rates } from './oracle'
import { run as runRights, S, scenarios } from './rights'
import { pollWorld, wakeWorld, type PollParams, type Truth, type WakeParams } from './world'

/** Assumptions of this session, not measurements: a period of four weeks, most contacts quiet. */
export const WAKE: WakeParams = {
  persons: 40,
  accounts: { kind: 'uneven', median: 8, sigma: 0.8, max: 60 },
  weeks: 4,
  windows: 1,
  rateMedian: 1,
  rateSigma: 1.2,
  humanShare: 0.5,
  supply: 0.8,
  misuse: 0.25,
  foreign: 0.2,
  merge: 0,
  tag: 'none',
}

export const POLL: PollParams = {
  persons: 40,
  accounts: { kind: 'uneven', median: 8, sigma: 0.8, max: 60 },
  days: 28,
  mode: 'open',
  opensMedian: 8,
  opensSigma: 0.7,
  secondDevice: 0.3,
  runFail: 0.05,
  skip: 0.02,
  grantedMin: 0.3,
  grantedMax: 0.95,
}

/** What the attacker is told: the true rates of the world it looks at (worst case). */
export const wakeKnowledge = (p: WakeParams): { wakeChance: number, extraPerWindow: number } => {
  // expected redemptions per target from abuse and from contacts at other mediators, per window
  const k = p.accounts.kind === 'fixed' ? p.accounts.k : p.accounts.median * Math.exp(p.accounts.sigma ** 2 / 2)
  const rate = p.rateMedian * Math.exp(p.rateSigma ** 2 / 2), chance = p.humanShare * p.supply * (1 - p.merge)
  const foreign = k * p.foreign * rate * p.weeks * chance
  return { wakeChance: chance, extraPerWindow: (p.misuse + foreign) / p.windows }
}

export const pollKnowledge = (p: PollParams): { skip: number, accountsPerPerson: number } => ({
  skip: p.skip,
  accountsPerPerson: p.accounts.kind === 'fixed' ? p.accounts.k : p.accounts.median * Math.exp(p.accounts.sigma ** 2 / 2),
})

/** One row: means over the seeds whose verdict had a basis; `undetermined` counts the seeds whose verdict had none
 *  (left out of the means, shown in the table); `method` names how the attacker worked and with what budget. */
export interface Row { real: Rates, ref: Rates, accounts: number, seeds: number, undetermined: number, method: string, counted: Record<keyof Rates, number>, drawn: number, kept: number, why: string[], mixing: Mixing | null }

const KEYS = ['linkedRight', 'linkedWrong', 'excludedWrong', 'covered', 'best'] as const

/** Mean per share over the seeds where that share has a basis; null where none has. */
function mean (xs: Rates[]): Rates {
  const o: Rates = { linkedRight: null, linkedWrong: null, excludedWrong: null, covered: null, best: null }
  for (const k of KEYS) {
    const v = xs.map((x) => x[k]).filter((x): x is number => x !== null)
    o[k] = v.length ? v.reduce((s, x) => s + x, 0) / v.length : null
  }
  return o
}
const counted = (xs: Rates[]): Record<keyof Rates, number> =>
  Object.fromEntries(KEYS.map((k) => [k, xs.filter((x) => x[k] !== null).length])) as Record<keyof Rates, number>

/** The mixing check of a sampled row. Per world the attacker runs three times: twice from its own start with different
 *  random numbers, once with its chains begun at the true assignment. Chains that mixed have forgotten where they
 *  began, so the third must score like the first two. How far apart is chance is read from the first two alone: with s
 *  the spread of one run (from their differences) and m worlds, the gap between the true start and the mean of the two
 *  has standard error s * sqrt(1.5 / m), and the bound is three of those. A bound above COARSE could not see a gap that
 *  matters, so it settles nothing either. Both the forced choice and the share of linked pairs must pass, and both are
 *  printed. The run begun at the truth never enters a result. A pass
 *  is agreement of the means within an estimated bound, no proof of mixing: opposite gaps in two worlds can cancel. */
export interface Agreement { own: number | null, truth: number | null, bound: number | null, ok: boolean }
export interface Mixing { best: Agreement, linkedRight: Agreement, ok: boolean }
export const COARSE = 0.05

export function mixing (runs: readonly { a: Rates, b: Rates, truth: Rates }[]): Mixing {
  const of = (k: 'best' | 'linkedRight'): Agreement => {
    const xs = runs.map((x) => [x.a[k], x.b[k], x.truth[k]]), m = xs.length
    if (m === 0 || xs.some((x) => x.some((y) => y === null))) return { own: null, truth: null, bound: null, ok: false }
    const avg = (f: (x: number[]) => number): number => (xs as number[][]).reduce((s, x) => s + f(x), 0) / m
    const own = avg((x) => ((x[0] as number) + (x[1] as number)) / 2), truth = avg((x) => x[2] as number)
    const bound = 3 * Math.sqrt(avg((x) => ((x[0] as number) - (x[1] as number)) ** 2) / 2 * 1.5 / m)
    return { own, truth, bound, ok: bound <= COARSE && Math.abs(truth - own) <= bound + 1e-12 }
  }
  const best = of('best'), linkedRight = of('linkedRight')
  return { best, linkedRight, ok: best.ok && linkedRight.ok }
}

/** One world: the verdict, and for a sampler the two further runs of the mixing check. */
export interface One { v: Verdict, truth: Truth, method: string, check?: { again: Verdict, fromTruth: Verdict } }

/** Mutation `ignoreStart`: a faulty study that prints a row whose chains did not mix. */
export function collect (seeds: readonly number[], one: (seed: number) => One, mutate?: 'ignoreStart'): Row {
  const real: Rates[] = [], ref: Rates[] = [], methods = new Set<string>(), why = new Set<string>(), runs: { a: Rates, b: Rates, truth: Rates }[] = []
  let accounts = 0, undetermined = 0, drawn = 0, kept = 0
  for (const seed of seeds) {
    const { v, truth, method, check } = one(seed)
    methods.add(method); accounts += v.n; drawn += v.drawn ?? 0; kept += v.kept ?? 0
    if (v.basis === 'none') { undetermined++; why.add(v.why ?? 'no reason given'); continue }
    const j = judge(v, truth, seed + 2)
    real.push(j.real); ref.push(j.ref)
    if (check) runs.push({ a: j.real, b: judge(check.again, truth, seed + 2).real, truth: judge(check.fromTruth, truth, seed + 2).real })
  }
  const mix = runs.length ? mixing(runs) : null
  if (mix && !mix.ok && mutate !== 'ignoreStart') {
    for (const [name, x] of [['forced choice', mix.best], ['linked pairs', mix.linkedRight]] as const) {
      if (!x.ok) why.add(`${x.bound !== null && x.bound > COARSE ? 'mixing not settled, the check is too coarse' : 'chains do not mix'} (${name})`)
    }
    undetermined = seeds.length
    real.length = 0; ref.length = 0
  }
  return { real: mean(real), ref: mean(ref), accounts: accounts / seeds.length, seeds: seeds.length, undetermined, method: [...methods].join(' / '), counted: counted(real), drawn, kept, why: [...why], mixing: mix }
}

/** Small worlds (at most 50 000 assignments) get the exact posterior, larger ones the sampler. */
export function runWake (p: WakeParams, seeds: readonly number[], sweeps = 600, chains = 4): Row {
  return collect(seeds, (seed) => {
    const w = wakeWorld(p, seed), n = (w.obs.deposits[0] as readonly number[]).length, small = n * Math.log(w.targets) <= Math.log(50_000)
    const sample = (rnd: number, start?: readonly number[]): Verdict => sampleWake(w.obs, wakeKnowledge(p), rnd, sweeps, Math.floor(sweeps / 3), chains, start ? { start } : {})
    if (small) return { v: posteriorWake(w.obs, wakeKnowledge(p)), truth: w.truth, method: 'exact posterior' }
    const v = sample(seed + 1)
    return { ...(v.basis === 'none' ? {} : { check: { again: sample(seed + 50_001), fromTruth: sample(seed + 100_001, w.targetOf) } }), v, truth: w.truth, method: `sampler ${chains}×${sweeps}` }
  })
}

export function runPoll (p: PollParams, seeds: readonly number[], sweeps = 300, chains = 4): Row {
  return collect(seeds, (seed) => {
    const w = pollWorld(p, seed), sample = (rnd: number, start?: readonly number[]): Verdict => samplePoll(w.obs, pollKnowledge(p), rnd, sweeps, Math.floor(sweeps / 3), chains, start)
    return { v: sample(seed + 1), check: { again: sample(seed + 50_001), fromTruth: sample(seed + 100_001, w.truth.personOf) }, truth: w.truth, method: `sampler ${chains}×${sweeps}` }
  })
}

const pct = (x: number): string => `${(100 * x).toFixed(x > 0 && x < 0.01 ? 1 : 0)} %`

export const HEAD = '| variant | seeds (undetermined) | attacker | possible draws | mixing check, own / true start (bound): forced choice; linked, right | accounts | linked, right | linked, wrong | excluded, wrong | accounts covered | forced choice right |\n|---|---:|---|---:|---:|---:|---:|---:|---:|---:|---:|'
/** One table line. A share without a basis is "—", never 0 %; a share that only some seeds could give names how
 *  many, as [k of m]. */
const one = (x: number | null): string => (x === null ? '—' : pct(x))
const agree = (x: Agreement): string => x.bound === null ? '—' : `${(100 * (x.own as number)).toFixed(1)} / ${(100 * (x.truth as number)).toFixed(1)} (±${(100 * x.bound).toFixed(1)})`
const cells = (r: Row) => (k: keyof Rates): string => {
  const determined = r.seeds - r.undetermined, c = r.counted[k]
  if (r.real[k] === null) return '—'
  return `${one(r.real[k])} (${one(r.ref[k])})${c < determined ? ` [${c} of ${determined}]` : ''}`
}
export function line (name: string, r: Row): string {
  const cell = cells(r)
  return `| ${name} | ${r.seeds} (${r.undetermined}${r.why.length ? `: ${r.why.join('; ')}` : ''}) | ${r.method} | ${r.drawn ? `${r.kept} of ${r.drawn}` : 'exact'} | ${r.mixing ? `${agree(r.mixing.best)}; ${agree(r.mixing.linkedRight)}` : 'not needed'} | ${Math.round(r.accounts)} | ${cell('linkedRight')} | ${cell('linkedWrong')} | ${cell('excludedWrong')} | ${cell('covered')} | ${cell('best')} |`
}

// ---------------------------------------------------------------- the tables of the README

const range = (a: number, b: number): number[] => Array.from({ length: b - a }, (_, i) => a + i)

/** The rows of the wake table: name, world, seeds, sweeps, chains. */
export const WAKE_ROWS: [string, WakeParams, number[], number?, number?][] = [
  ['default: 40 people, about 8 accounts each (uneven), one count per account and target over 4 weeks', WAKE, range(1, 9)],
  ['the same, counted per week (4 windows)', { ...WAKE, windows: 4 }, range(1, 9)],
  ['every human act finds a token (supply 1)', { ...WAKE, supply: 1 }, range(1, 9)],
  ['nothing unseen: no abuse, no contacts at other mediators', { ...WAKE, misuse: 0, foreign: 0 }, range(1, 9)],
  ['closed: every deposit wakes, nothing unseen (1)', { ...WAKE, humanShare: 1, supply: 1, misuse: 0, foreign: 0 }, range(1, 5), 6000],
  ['closed, per week (1)', { ...WAKE, humanShare: 1, supply: 1, misuse: 0, foreign: 0, windows: 4 }, range(1, 3), 3000],
  ['2 accounts each', { ...WAKE, accounts: { kind: 'fixed', k: 2 } }, range(1, 9)],
  ['5 people', { ...WAKE, persons: 5 }, range(1, 65)],
  ['2 people with 2 accounts, closed (exact)', { ...WAKE, persons: 2, accounts: { kind: 'fixed', k: 2 }, humanShare: 1, supply: 1, misuse: 0, foreign: 0 }, range(1, 41)],
  ['2 people with 2 accounts, default rates (exact)', { ...WAKE, persons: 2, accounts: { kind: 'fixed', k: 2 } }, range(1, 41)],
  ['160 people', { ...WAKE, persons: 160 }, range(1, 3), 300, 2],
  ['wrong variant: the token names the relationship handle', { ...WAKE, tag: 'handle' }, range(1, 9)],
]

export const wakeRow = (i: number): string => { const [name, p, seeds, sweeps, chains] = WAKE_ROWS[i] as (typeof WAKE_ROWS)[number]; return line(name, runWake(p, seeds, sweeps, chains)) }

/** The rows of the poll table: name, world, seeds, sweeps. */
export const POLL_ROWS: [string, PollParams, number[], number?][] = [
  ['default: polls on opening the app, 40 people, about 8 accounts each, 28 days, 2 % of polls left out', POLL, range(1, 7)],
  ['periodic background runs (as many as the OS grants) plus opening', { ...POLL, mode: 'periodic' }, range(1, 7)],
  ['0.1 % of polls left out', { ...POLL, skip: 0.001 }, range(1, 7)],
  ['10 % of polls left out', { ...POLL, skip: 0.1 }, range(1, 7)],
  ['periodic, 10 % left out', { ...POLL, mode: 'periodic', skip: 0.1 }, range(1, 7)],
  ['nobody has a second device', { ...POLL, secondDevice: 0 }, range(1, 7)],
  ['2 accounts each', { ...POLL, accounts: { kind: 'fixed', k: 2 } }, range(1, 7)],
  ['10 people', { ...POLL, persons: 10 }, range(1, 7)],
  ['160 people', { ...POLL, persons: 160 }, range(1, 3), 150],
]

export const pollRow = (i: number): string => { const [name, p, seeds, sweeps] = POLL_ROWS[i] as (typeof POLL_ROWS)[number]; return line(name, runPoll(p, seeds, sweeps)) }

/** Small worlds the exact posterior can weigh in full: does a longer observation, counted week by week, link more? */
const SMALL = { ...WAKE, persons: 3, accounts: { kind: 'fixed' as const, k: 3 } }, CLOSED = { humanShare: 1, supply: 1, misuse: 0, foreign: 0 }
export function weeksTable (weeks: readonly number[] = [1, 2, 4, 8, 16, 32], seeds: readonly number[] = range(1, 61)): string {
  const out = ['| 3 people with 3 accounts each, exact posterior | weeks observed | count windows | linked, right | linked, wrong | forced choice right |', '|---|---:|---:|---:|---:|---:|']
  for (const [name, p] of [['usual rates', SMALL], ['usual rates, nothing unseen', { ...SMALL, misuse: 0, foreign: 0 }], ['closed', { ...SMALL, ...CLOSED }]] as const) {
    for (const split of [true, false]) for (const w of weeks) {
      if (!split && w === 1) continue
      const r = runWake({ ...p, weeks: w, windows: split ? w : 1 }, seeds), cell = cells(r)
      if (r.method !== 'exact posterior') throw new Error('this table is exact or nothing')
      out.push(`| ${name}, ${split ? 'counted per week' : 'one count for the whole time'} | ${w} | ${split ? w : 1} | ${cell('linkedRight')} | ${cell('linkedWrong')} | ${cell('best')} |`)
    }
  }
  return out.join('\n')
}

export function rightsTable (): string {
  const det = scenarios('hmac'), rnd = scenarios('random'), out = [`| case | deterministic numbers: distinct valid rights (bound) | random numbers: distinct valid rights (bound) | sealed tokens the contact holds, all different bytes |`, '|---|---:|---:|---:|']
  det.forEach((s, i) => {
    const a = runRights(s), b = runRights(rnd[i] as typeof s)
    const refused = Object.entries(a.refused).map(([k, v]) => `${v} refused (${k})`).join(', ')
    const cell = (c: typeof a): string => c.maxValid === null ? `undetermined (${c.why ?? ''})` : `${c.maxValid} (${c.bound})${(c.over ?? 0) > 0 ? ` **over by ${c.over}**` : ''}`
    out.push(`| ${s.name}: ${s.shows} | ${cell(a)}${refused ? `, ${refused}` : ''} | ${cell(b)} | ${a.maxHeldBytes}${a.equalBytes ? ' (some equal)' : ''} |`)
  })
  return out.join('\n') + `\n\ns = ${S} tokens per relationship and day of issue; valid to the end of the week two weeks after the week of issue.`
}
