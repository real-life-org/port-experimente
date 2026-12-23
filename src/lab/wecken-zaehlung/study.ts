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
export interface Row { real: Rates, ref: Rates, accounts: number, seeds: number, undetermined: number, method: string, counted: Record<keyof Rates, number> }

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

export function collect (seeds: readonly number[], one: (seed: number) => { v: Verdict, truth: Truth, method: string }): Row {
  const real: Rates[] = [], ref: Rates[] = [], methods = new Set<string>()
  let accounts = 0, undetermined = 0
  for (const seed of seeds) {
    const { v, truth, method } = one(seed)
    methods.add(method); accounts += v.n
    if (v.basis === 'none') { undetermined++; continue }
    const j = judge(v, truth, seed + 2)
    real.push(j.real); ref.push(j.ref)
  }
  return { real: mean(real), ref: mean(ref), accounts: accounts / seeds.length, seeds: seeds.length, undetermined, method: [...methods].join(' / '), counted: counted(real) }
}

/** Small worlds (at most 50 000 assignments) get the exact posterior, larger ones the sampler. */
export function runWake (p: WakeParams, seeds: readonly number[], sweeps = 600, chains = 4): Row {
  return collect(seeds, (seed) => {
    const w = wakeWorld(p, seed), n = (w.obs.deposits[0] as readonly number[]).length, small = n * Math.log(w.targets) <= Math.log(50_000)
    const v = small ? posteriorWake(w.obs, wakeKnowledge(p)) : sampleWake(w.obs, wakeKnowledge(p), seed + 1, sweeps, Math.floor(sweeps / 3), chains)
    return { v, truth: w.truth, method: small ? 'exact posterior' : `sampler ${chains}×${sweeps}` }
  })
}

export function runPoll (p: PollParams, seeds: readonly number[], sweeps = 300, chains = 4): Row {
  return collect(seeds, (seed) => {
    const w = pollWorld(p, seed)
    return { v: samplePoll(w.obs, pollKnowledge(p), seed + 1, sweeps, Math.floor(sweeps / 3), chains), truth: w.truth, method: `sampler ${chains}×${sweeps}` }
  })
}

const pct = (x: number): string => `${(100 * x).toFixed(x > 0 && x < 0.01 ? 1 : 0)} %`

export const HEAD = '| variant | seeds (undetermined) | attacker | accounts | linked, right | linked, wrong | excluded, wrong | accounts covered | forced choice right |\n|---|---:|---|---:|---:|---:|---:|---:|---:|'
/** One table line. A share without a basis is "—", never 0 %; a share that only some seeds could give names how
 *  many, as [k of m]. */
export function line (name: string, r: Row): string {
  const one = (x: number | null): string => (x === null ? '—' : pct(x))
  const cell = (k: keyof Rates): string => {
    const determined = r.seeds - r.undetermined, c = r.counted[k]
    if (r.real[k] === null) return '—'
    return `${one(r.real[k])} (${one(r.ref[k])})${c < determined ? ` [${c} of ${determined}]` : ''}`
  }
  return `| ${name} | ${r.seeds} (${r.undetermined}) | ${r.method} | ${Math.round(r.accounts)} | ${cell('linkedRight')} | ${cell('linkedWrong')} | ${cell('excludedWrong')} | ${cell('covered')} | ${cell('best')} |`
}

// ---------------------------------------------------------------- the tables of the README


const range = (a: number, b: number): number[] => Array.from({ length: b - a }, (_, i) => a + i)

export function wakeTable (log: (s: string) => void = () => {}): string {
  const rows: [string, WakeParams, number[], number?, number?][] = [
    ['default: 40 people, about 8 accounts each (uneven), one count per account and target over 4 weeks', WAKE, range(1, 9)],
    ['the same, counted per week (4 windows)', { ...WAKE, windows: 4 }, range(1, 9)],
    ['every human act finds a token (supply 1)', { ...WAKE, supply: 1 }, range(1, 9)],
    ['nothing unseen: no abuse, no contacts at other mediators', { ...WAKE, misuse: 0, foreign: 0 }, range(1, 9)],
    ['closed: every deposit wakes, nothing unseen (1)', { ...WAKE, humanShare: 1, supply: 1, misuse: 0, foreign: 0 }, range(1, 9)],
    ['closed, per week (1)', { ...WAKE, humanShare: 1, supply: 1, misuse: 0, foreign: 0, windows: 4 }, range(1, 9)],
    ['2 accounts each', { ...WAKE, accounts: { kind: 'fixed', k: 2 } }, range(1, 9)],
    ['5 people', { ...WAKE, persons: 5 }, range(1, 9)],
    ['2 people with 2 accounts, closed (exact)', { ...WAKE, persons: 2, accounts: { kind: 'fixed', k: 2 }, humanShare: 1, supply: 1, misuse: 0, foreign: 0 }, range(1, 41)],
    ['2 people with 2 accounts, default rates (exact)', { ...WAKE, persons: 2, accounts: { kind: 'fixed', k: 2 } }, range(1, 41)],
    ['160 people', { ...WAKE, persons: 160 }, range(1, 3), 300, 2],
    ['wrong variant: the token names the relationship handle', { ...WAKE, tag: 'handle' }, range(1, 9)],
  ]
  const out = [HEAD]
  for (const [name, p, seeds, sweeps, chains] of rows) { out.push(line(name, runWake(p, seeds, sweeps, chains))); log(name) }
  return out.join('\n')
}

export function pollTable (log: (s: string) => void = () => {}): string {
  const rows: [string, PollParams, number[], number?][] = [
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
  const out = [HEAD]
  for (const [name, p, seeds, sweeps] of rows) { out.push(line(name, runPoll(p, seeds, sweeps))); log(name) }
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
