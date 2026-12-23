// The world generator. It draws people, their relationship accounts and what happens over a period, and hands out two
// separate things: the truth (which account belongs to whom), which only the oracle gets, and the observation, which is
// all a shared operator of mediator and gateway sees: counts, nothing else. No times, no network addresses, no sizes.
//
// Account and target labels in an observation are shuffled, so a label's position says nothing about its owner.
import { binomial, lognormal, poisson, rng, shuffle, type Rng } from './rng'

/** How many relationship accounts a person has. */
export type Spread =
  | { kind: 'fixed', k: number }
  | { kind: 'uneven', median: number, sigma: number, max: number }

export function drawAccounts (r: Rng, s: Spread): number {
  if (s.kind === 'fixed') return s.k
  return Math.min(s.max, Math.max(1, Math.round(lognormal(r, s.median, s.sigma))))
}

/** The truth: for each account label, the person it belongs to. Only the generator writes it, only the oracle reads it. */
export interface Truth {
  readonly personOf: readonly number[]
}

// ---------------------------------------------------------------- wake tokens

export interface WakeParams {
  persons: number
  accounts: Spread
  /** length of the observed period */
  weeks: number
  /** the period cut into this many equal count windows; 1 = one count per account and target for the whole period */
  windows: number
  /** deposits per account and week: lognormal, most contacts quiet, a few busy */
  rateMedian: number
  rateSigma: number
  /** share of deposits that are human acts and may wake; the rest is technical post (receipts, re-issues) */
  humanShare: number
  /** chance that the contact holds a valid token when it makes a human act */
  supply: number
  /** redemptions with no deposit behind them (abuse), expected per target over the period */
  misuse: number
  /** share of a person's contacts whose mailbox sits at another mediator: the gateway sees their redemptions, the
   *  shared mediator not their deposits */
  foreign: number
  /** chance that a redemption is not counted on its own (the operator records calls after throttling, not
   *  redemptions); 0 = every redemption counted, which is what a gateway checking for double spends holds anyway */
  merge: number
  /** 'handle': deliberately wrong variant. The token carries a serial per contact that the shared operator also files
   *  the contact's deposits under (a relationship handle). Positive control: the operator must link nearly all. */
  tag: 'none' | 'handle'
}

export interface WakeObservation {
  readonly kind: 'wake'
  /** [window][account label]: deposits the mediator stored in each account */
  readonly deposits: readonly (readonly number[])[]
  /** [window][target label]: redemptions (or calls) the gateway counted for each wake target */
  readonly wakes: readonly (readonly number[])[]
  /** only with tag 'handle': redemptions that name the account they belong to */
  readonly tagged: readonly { target: number, account: number }[]
}

/** `targetOf`: the true target of each account, for the oracle's side only (diagnosis of the sampler). */
export interface WakeWorld { truth: Truth, obs: WakeObservation, targets: number, targetOf: number[] }

export function wakeWorld (p: WakeParams, seed: number): WakeWorld {
  const r = rng(seed), W = p.windows, perWindow = p.weeks / W
  const accounts: { person: number, deps: number[], wakes: number[] }[] = []
  const wakes: number[][] = Array.from({ length: W }, () => new Array<number>(p.persons).fill(0))
  const tagged: { person: number, acc: number }[] = []
  for (let person = 0; person < p.persons; person++) {
    const k = drawAccounts(r, p.accounts)
    for (let c = 0; c < k; c++) {
      const rate = lognormal(r, p.rateMedian, p.rateSigma), foreign = r.next() < p.foreign
      const deps: number[] = [], ws: number[] = []
      for (let w = 0; w < W; w++) {
        const d = poisson(r, rate * perWindow), human = binomial(r, d, p.humanShare)
        const redeemed = binomial(r, human, p.supply), counted = binomial(r, redeemed, 1 - p.merge)
        deps.push(d)
        ws.push(counted)
        ;(wakes[w] as number[])[person] = ((wakes[w] as number[])[person] as number) + counted
      }
      if (!foreign) {
        accounts.push({ person, deps, wakes: ws })
        if (p.tag === 'handle' && ws.some((x) => x > 0)) tagged.push({ person, acc: accounts.length - 1 })
      }
    }
    for (let w = 0; w < W; w++) (wakes[w] as number[])[person] = ((wakes[w] as number[])[person] as number) + poisson(r, p.misuse / W)
  }
  // shuffle labels: accLabel[i] = label of the i-th account drawn, tgtLabel[person] = label of the person's target
  const accLabel = shuffle(r, accounts.map((_, i) => i)), tgtLabel = shuffle(r, Array.from({ length: p.persons }, (_, i) => i))
  const personOf = new Array<number>(accounts.length), deposits = Array.from({ length: W }, () => new Array<number>(accounts.length))
  accounts.forEach((a, i) => {
    const l = accLabel[i] as number
    personOf[l] = a.person
    for (let w = 0; w < W; w++) (deposits[w] as number[])[l] = a.deps[w] as number
  })
  const wakesL = wakes.map((row) => { const o = new Array<number>(row.length); row.forEach((x, person) => { o[tgtLabel[person] as number] = x }); return o })
  return {
    truth: { personOf },
    obs: { kind: 'wake', deposits, wakes: wakesL, tagged: tagged.map((t) => ({ target: tgtLabel[t.person] as number, account: accLabel[t.acc] as number })) },
    targets: p.persons,
    targetOf: personOf.map((x) => tgtLabel[x] as number),
  }
}

// ---------------------------------------------------------------- polling by the device

export interface PollParams {
  persons: number
  accounts: Spread
  days: number
  /** 'open': the app polls when opened; 'periodic': a background run every quarter hour, as often as the OS allows,
   *  plus the opens */
  mode: 'open' | 'periodic'
  /** app opens per device and day: lognormal */
  opensMedian: number
  opensSigma: number
  /** share of persons with a second device; every device polls all accounts of its person */
  secondDevice: number
  /** chance that a whole run fails (no account polled) */
  runFail: number
  /** chance that one account is left out of an otherwise good run (partial abort) */
  skip: number
  /** periodic runs the OS grants per device: a share drawn uniformly between these bounds of 96 a day */
  grantedMin: number
  grantedMax: number
}

export interface PollObservation {
  readonly kind: 'poll'
  /** [account label]: polls the mediator answered for each account over the period */
  readonly polls: readonly number[]
}

export interface PollWorld { truth: Truth, obs: PollObservation }

export function pollWorld (p: PollParams, seed: number): PollWorld {
  const r = rng(seed), accounts: { person: number, polls: number }[] = []
  for (let person = 0; person < p.persons; person++) {
    const k = drawAccounts(r, p.accounts), devices = r.next() < p.secondDevice ? 2 : 1, runs: number[] = []
    for (let d = 0; d < devices; d++) {
      let n = poisson(r, lognormal(r, p.opensMedian, p.opensSigma) * p.days)
      if (p.mode === 'periodic') n += binomial(r, 96 * p.days, p.grantedMin + (p.grantedMax - p.grantedMin) * r.next())
      runs.push(binomial(r, n, 1 - p.runFail))
    }
    for (let c = 0; c < k; c++) accounts.push({ person, polls: runs.reduce((s, n) => s + binomial(r, n, 1 - p.skip), 0) })
  }
  const label = shuffle(r, accounts.map((_, i) => i)), personOf = new Array<number>(accounts.length), polls = new Array<number>(accounts.length)
  accounts.forEach((a, i) => { const l = label[i] as number; personOf[l] = a.person; polls[l] = a.polls })
  return { truth: { personOf }, obs: { kind: 'poll', polls } }
}

// ---------------------------------------------------------------- worlds in which counts carry nothing

/** Every account the same deposits, every target the same redemptions, every person the same number of accounts. */
export function equalWakeWorld (persons: number, k: number, deposits: number, wakes: number, seed: number): WakeWorld {
  const r = rng(seed), n = persons * k, personOf = shuffle(r, Array.from({ length: n }, (_, i) => Math.floor(i / k)))
  return {
    truth: { personOf },
    obs: { kind: 'wake', deposits: [new Array<number>(n).fill(deposits)], wakes: [new Array<number>(persons).fill(wakes)], tagged: [] },
    targets: persons,
    targetOf: [...personOf],
  }
}

export function equalPollWorld (persons: number, k: number, polls: number, seed: number): PollWorld {
  const r = rng(seed), n = persons * k
  return { truth: { personOf: shuffle(r, Array.from({ length: n }, (_, i) => Math.floor(i / k))) }, obs: { kind: 'poll', polls: new Array<number>(n).fill(polls) } }
}

/** A random relabelling of the truth with the same group sizes: the reference an attacker who learned nothing scores. */
export function shuffledTruth (t: Truth, seed: number): Truth {
  return { personOf: shuffle(rng(seed ^ 0x5bd1e995), [...t.personOf]) }
}

