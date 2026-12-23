// What spreading a person's relationship accounts over several mediator operators changes: how many of the person's
// contacts one operator can put together, and how much of the contact graph it can assemble. The assumptions about the
// operator are in the README; the main one: it links ALL accounts of one phone that it hosts.
import { rng, shuffle, type Rng } from '../wecken-zaehlung/rng'

/** 'home': a person keeps all accounts at one operator, drawn by `weights`. 'lot': every account is drawn on its own.
 *  'even': the accounts are dealt out in turn, so their numbers differ by at most one (equal weights only). */
export type Policy = 'home' | 'lot' | 'even'
/** `weights`: share of each operator, summing to 1. `view`: the operators that put their records together. */
export interface Setting { policy: Policy, weights: readonly number[], view: readonly number[] }

export function check (s: Setting): void {
  const sum = s.weights.reduce((a, b) => a + b, 0)
  if (!s.weights.length || s.weights.some((w) => !(w > 0)) || Math.abs(sum - 1) > 1e-9) throw new Error('weights must be positive and sum to 1')
  if (!s.view.length || new Set(s.view).size !== s.view.length || s.view.some((o) => !Number.isInteger(o) || o < 0 || o >= s.weights.length)) throw new Error('view must name different operators')
  if (s.policy === 'even' && s.weights.some((w) => Math.abs(w - (s.weights[0] as number)) > 1e-9)) throw new Error('even needs equal weights')
}

const draw = (r: Rng, weights: readonly number[]): number => {
  let u = r.next()
  for (let o = 0; o < weights.length; o++) { u -= weights[o] as number; if (u < 0) return o }
  return weights.length - 1
}
/** The operator of each of a person's `n` accounts. */
export function assign (r: Rng, s: Setting, n: number): number[] {
  if (s.policy === 'home') { const o = draw(r, s.weights); return Array.from({ length: n }, () => o) }
  if (s.policy === 'lot') return Array.from({ length: n }, () => draw(r, s.weights))
  const k = s.weights.length, order = shuffle(r, Array.from({ length: k }, (_, o) => o))
  return shuffle(r, Array.from({ length: n }, (_, i) => order[i % k] as number))
}

/** Exact: the expected share of the pairs of a person's `n` accounts that the view links. */
export function pairsLinked (s: Setting, n: number): number {
  check(s)
  if (!(Number.isInteger(n) && n >= 2)) throw new Error('a pair needs two accounts')
  const p = s.view.reduce((a, o) => a + (s.weights[o] as number), 0), k = s.weights.length, c = s.view.length
  if (s.policy === 'home') return p
  if (s.policy === 'lot') return p * p
  // m = c * q accounts for sure, plus X of the r left over: X is hypergeometric, E[X] = rc/k, E[X(X-1)] = r(r-1)c(c-1)/(k(k-1))
  const q = Math.floor(n / k), r = n % k, a = c * q, x = r * c / k, xx = k > 1 ? r * (r - 1) * c * (c - 1) / (k * (k - 1)) : 0
  return (a * (a - 1) + 2 * a * x + xx) / (n * (n - 1))
}

// ---------------------------------------------------------------- the contact graph

/** Who knows whom, as pairs of people. 'random': contacts by lot. 'circles': half of the contacts are the person's
 *  circle, in which everyone knows everyone; the rest by lot. Pairs that would repeat or join a person to itself are
 *  left out, so the average number of contacts is slightly below `n`. */
export function contacts (r: Rng, people: number, n: number, kind: 'random' | 'circles'): [number, number][] {
  const seen = new Set<number>(), out: [number, number][] = []
  const add = (a: number, b: number): void => {
    const key = Math.min(a, b) * people + Math.max(a, b)
    if (a === b || seen.has(key)) return
    seen.add(key); out.push([a, b])
  }
  const inner = kind === 'circles' ? Math.floor(n / 2) : 0
  if (inner) {
    const order = shuffle(r, Array.from({ length: people }, (_, i) => i))
    for (let from = 0; from < people; from += inner + 1) for (let i = from; i < Math.min(people, from + inner + 1); i++) for (let j = i + 1; j < Math.min(people, from + inner + 1); j++) add(order[i] as number, order[j] as number)
  }
  const stubs = shuffle(r, Array.from({ length: people * (n - inner) }, (_, i) => i % people))
  for (let i = 0; i + 1 < stubs.length; i += 2) add(stubs[i] as number, stubs[i + 1] as number)
  return out
}

export interface Seen { pairs: number, bundle: number, edges: number, largest: number }
/** One world. `pairs`: share of all pairs of accounts of one person that the view links. `bundle`: mean number of
 *  accounts it holds of a person of whom it holds any. `edges`: share of the relationships with both accounts in the
 *  view. `largest`: the largest set of people it can join by them, as a share of all. */
export function world (s: Setting, graph: readonly (readonly [number, number])[], people: number, r: Rng): Seen {
  check(s)
  const mine: number[][] = Array.from({ length: people }, () => [])
  graph.forEach(([a, b], e) => { mine[a]!.push(2 * e); mine[b]!.push(2 * e + 1) })
  const view = new Set(s.view), inView = new Uint8Array(2 * graph.length), held: number[] = []
  let linked = 0, all = 0
  for (const accounts of mine) {
    const at = assign(r, s, accounts.length)
    let m = 0
    accounts.forEach((x, i) => { if (view.has(at[i] as number)) { inView[x] = 1; m++ } })
    linked += m * (m - 1); all += accounts.length * (accounts.length - 1); held.push(m)
  }
  const up = Int32Array.from({ length: people }, (_, i) => i), size = new Int32Array(people).fill(1)
  const root = (x: number): number => { while (up[x] !== x) { up[x] = up[up[x] as number] as number; x = up[x] as number } return x }
  let both = 0, top = 0
  graph.forEach(([a, b], e) => {
    if (!inView[2 * e] || !inView[2 * e + 1]) return
    both++
    const x = root(a), y = root(b)
    if (x !== y) { up[x] = y; size[y] = (size[y] as number) + (size[x] as number) }
    top = Math.max(top, size[y] as number)
  })
  const some = held.filter((m) => m > 0)
  return { pairs: linked / all, bundle: some.reduce((a, b) => a + b, 0) / Math.max(1, some.length), edges: both / graph.length, largest: top / people }
}

// ---------------------------------------------------------------- the tables of the README

export const PEOPLE = 2000, WORLDS = 20, CONTACTS = [10, 40, 300]
const equal = (k: number): number[] => Array.from({ length: k }, () => 1 / k), one = [0], two = [0, 1]
export const SETTINGS: [string, Setting][] = [
  ['one operator for everybody', { policy: 'home', weights: [1], view: one }],
  ['3 operators, each person at one of them', { policy: 'home', weights: equal(3), view: one }],
  ...[2, 3, 5, 10, 20].map((k): [string, Setting] => [`${k} operators, accounts spread evenly`, { policy: 'even', weights: equal(k), view: one }]),
  ['5 operators, spread evenly, 2 of them put their records together', { policy: 'even', weights: equal(5), view: two }],
  ['10 operators, spread evenly, 2 of them put their records together', { policy: 'even', weights: equal(10), view: two }],
  ['5 operators, spread by lot, the largest gets 60 %', { policy: 'lot', weights: [0.6, 0.1, 0.1, 0.1, 0.1], view: one }],
]
const pct = (x: number): string => `${(100 * x).toFixed(x > 0 && x < 0.1 ? 1 : 0)} %`
export function table (n: number, people = PEOPLE, worlds = WORLDS): string {
  // every setting sees the same worlds; a graph is drawn once
  const seen = (kind: 'random' | 'circles'): Seen[][] => Array.from({ length: worlds }, (_, i) => {
    const graph = contacts(rng(1000 * n + i + 1), people, n, kind)
    return SETTINGS.map(([, s]) => world(s, graph, people, rng(1000 * n + i + 500_001)))
  })
  const random = seen('random'), circles = seen('circles')
  const lines = SETTINGS.map(([name, s], at) => {
    const of = (worlds: Seen[][], f: (x: Seen) => number): number[] => worlds.map((w) => f(w[at] as Seen)), mean = (v: number[]): number => v.reduce((a, x) => a + x, 0) / v.length
    const range = (worlds: Seen[][]): string => { const v = of(worlds, (x) => x.largest); return `${pct(mean(v))} (${pct(Math.min(...v))} to ${pct(Math.max(...v))})` }
    return `| ${name} | ${pct(pairsLinked(s, n))} | ${mean(of(random, (x) => x.bundle)).toFixed(1)} | ${pct(mean(of(random, (x) => x.edges)))} | ${range(random)} | ${range(circles)} |`
  })
  return ['| setting | pairs of a person\'s accounts linked | accounts held of a person it knows | relationships seen from both ends | largest set of people joined: contacts by lot | largest set of people joined: circles |', '|---|---:|---:|---:|---:|---:|', ...lines].join('\n')
}
