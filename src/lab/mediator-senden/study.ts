// What the operator of a contact's mediator learns from messages SENT to it: can it link the sending accounts of one
// phone, and what does it know of the contact graph then? What each way of delivery shows it is in the README.
import { finding, hitOf, type Finding } from '../abruf-zeitplan/study'
import { assign, check, contacts, type Setting } from '../mediator-verteilung/study'
import { int, logFact, poisson, rng, type Rng } from '../wecken-zaehlung/rng'

// ---------------------------------------------------------------- linking by the times of sending

/** Assumptions, not measurements. A phone sends in `sessions` a day, at random moments of 16 waking hours; in each,
 *  every account sends one message with chance `each`. `toAll`: messages to all contacts at once, a day. */
export interface Habit { sessions: number, each: number, toAll: number }
export const MINUTES = 960

/** The messages of two accounts of ONE phone in one window of `window` minutes, exactly: sessions are a Poisson
 *  process, so the messages sent in sessions the two share (mean `shared`) and those of each alone (mean `alone`) are
 *  independent Poisson numbers. An account on its own sends a Poisson number with mean `shared` + `alone`. */
export interface Law { shared: number, alone: number }
export function law (h: Habit, window: number): Law {
  if (!(h.sessions > 0 && h.each > 0 && h.each < 1 && h.toAll >= 0 && window > 0 && Number.isInteger(MINUTES / window))) throw new Error('habit or window without a meaning')
  const w = window / MINUTES
  return { shared: (h.sessions * h.each ** 2 + h.toAll) * w, alone: h.sessions * h.each * (1 - h.each) * w }
}
/** log of P(x and y messages | one phone) / (P(x) P(y)) for one window. */
export function logRatio ({ shared, alone }: Law, x: number, y: number): number {
  const base = logFact(x) + logFact(y) - (x + y) * Math.log(shared + alone), terms: number[] = []
  for (let k = 0; k <= Math.min(x, y); k++) terms.push(base + (x + y - 2 * k) * Math.log(alone) + k * Math.log(shared) - logFact(x - k) - logFact(y - k) - logFact(k))
  const top = Math.max(...terms)
  return shared + top + Math.log(terms.reduce((a, t) => a + Math.exp(t - top), 0))
}

/** What the operator sees of one account: how many messages arrive in which window. Windows without any are left out. */
export type Sends = Map<number, number>
/** The accounts of one phone over `days`, drawn day by day. */
export function phoneSends (r: Rng, h: Habit, window: number, days: number, accounts: number): Sends[] {
  const out = Array.from({ length: accounts }, (): Sends => new Map()), n = MINUTES / window, add = (a: Sends, w: number): void => { a.set(w, (a.get(w) ?? 0) + 1) }
  for (let d = 0; d < days; d++) {
    for (let i = poisson(r, h.sessions); i > 0; i--) { const w = d * n + int(r, n); for (const a of out) if (r.next() < h.each) add(a, w) }
    for (let i = poisson(r, h.toAll); i > 0; i--) { const w = d * n + int(r, n); for (const a of out) add(a, w) }
  }
  return out
}

/** The operator's probabilities: which of `others` shares the phone of `own`, knowing that exactly one does, that all
 *  the rest are on phones of their own, and the habit. */
export function partner (own: Sends, others: readonly Sends[], h: Habit, window: number, days: number): number[] {
  const l = law(h, window), all = days * MINUTES / window, known = new Map<number, number>()
  const ratio = (x: number, y: number): number => { const at = x * 1000 + y; let v = known.get(at); if (v === undefined) known.set(at, v = logRatio(l, x, y)); return v }
  const score = others.map((o) => {
    let sum = 0, empty = all - own.size
    for (const [w, x] of own) sum += ratio(x, o.get(w) ?? 0)
    for (const [w, y] of o) if (!own.has(w)) { sum += ratio(0, y); empty-- }
    return sum + empty * ratio(0, 0)
  })
  const top = score.reduce((a, b) => Math.max(a, b), -Infinity), e = score.map((s) => Math.exp(s - top)), sum = e.reduce((a, b) => a + b, 0)
  return e.map((x) => x / sum)
}

export const WORLDS = 200
export function timing (h: Habit, window: number, days: number, others: number, worlds = WORLDS): { choice: Finding, sure: Finding } {
  const choice: (number | null)[] = [], sure: (number | null)[] = []
  for (let seed = 1; seed <= worlds; seed++) {
    const r = rng(seed), at = int(r, others), [own, mine] = phoneSends(r, h, window, days, 2) as [Sends, Sends]
    const p = hitOf(partner(own, Array.from({ length: others }, (_, j) => (j === at ? mine : phoneSends(r, h, window, days, 1)[0] as Sends)), h, window, days), at)
    choice.push(p.choice); sure.push(p.sure)
  }
  return { choice: finding(choice, 1 / others), sure: finding(sure, 0) }
}

// ---------------------------------------------------------------- the contact graph

/** Whether the operator can link the accounts of one phone that only send to it: all of them, or none. */
export type Senders = 'linked' | 'apart'
export interface Known { hosted: number, foreign: number, largest: number }
/** The view hosts some accounts and links those of one phone. It sees a relationship if it hosts either account.
 *  `hosted`, `foreign`: mean share of a person's contacts it puts together, of people of whom it hosts some account, and
 *  of people of whom it hosts none. `largest`: the largest set of people it joins, as a share of all. */
export function known (s: Setting, senders: Senders, graph: readonly (readonly [number, number])[], people: number, r: Rng): Known {
  check(s)
  const mine: number[][] = Array.from({ length: people }, () => []), view = new Set(s.view), at = new Uint8Array(2 * graph.length)
  graph.forEach(([a, b], e) => { mine[a]!.push(2 * e); mine[b]!.push(2 * e + 1) })
  for (const accounts of mine) { const o = assign(r, s, accounts.length); accounts.forEach((x, i) => { if (view.has(o[i] as number)) at[x] = 1 }) }
  const share: { hosted: number[], foreign: number[] } = { hosted: [], foreign: [] }
  for (const accounts of mine) {
    if (!accounts.length) continue
    const host = accounts.filter((x) => at[x]).length, send = accounts.filter((x) => !at[x] && at[x ^ 1]).length
    // apart: every sending account stands alone, so the most it has together is the hosted part, or a single one
    share[host ? 'hosted' : 'foreign'].push((senders === 'linked' ? host + send : host || Math.min(1, send)) / accounts.length)
  }
  const up = Int32Array.from({ length: people }, (_, i) => i), size = new Int32Array(people).fill(1)
  const root = (x: number): number => { while (up[x] !== x) { up[x] = up[up[x] as number] as number; x = up[x] as number } return x }
  let top = 0
  graph.forEach(([a, b], e) => {
    const n = (at[2 * e] as number) + (at[2 * e + 1] as number)
    if (senders === 'linked' ? n < 1 : n < 2) return
    const x = root(a), y = root(b)
    if (x !== y) { up[x] = y; size[y] = (size[y] as number) + (size[x] as number) }
    top = Math.max(top, size[y] as number)
  })
  const mean = (v: number[]): number => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : NaN)
  return { hosted: mean(share.hosted), foreign: mean(share.foreign), largest: top / people }
}

// ---------------------------------------------------------------- the tables of the README

const day = (each: number, toAll = 0): Habit => ({ sessions: 20, each, toAll })
export const HABITS: [string, Habit][] = [
  ['one message a week per contact', day(1 / 140)], ['one a day', day(1 / 20)], ['five a day', day(1 / 4)],
  ['one a day, and one a week to all contacts at once', day(1 / 20, 1 / 7)]]
export const WINDOWS: [string, number][] = [['at once, counted by the minute', 1], ['collected for an hour', 60], ['collected for a day', MINUTES]]
export const ROWS: [string, Habit, string, number, number][] = [...HABITS.flatMap(([n, h]) => WINDOWS.map(([w, m]): [string, Habit, string, number, number] => [n, h, w, m, 299])),
  ...WINDOWS.map(([w, m]): [string, Habit, string, number, number] => ['one a day', HABITS[1]![1], w, m, 29])]
const pct = (x: number): string => (Number.isNaN(x) ? 'none' : `${(100 * x).toFixed(x > 0 && x < 0.1 ? 1 : 0)} %`)
const cell = (f: Finding): string => (Number.isNaN(f.mean) ? 'undetermined: no basis' : `${pct(f.mean)} ±${(100 * f.half).toFixed(1)} **${f.says}**`)
export const TIMING_HEAD = '| habit | messages arrive | others to choose from (chance) | 4 weeks: forced choice right | 4 weeks: linked at 0.95 | 16 weeks: forced choice right | 16 weeks: linked at 0.95 |\n|---|---|---:|---:|---:|---:|---:|'
export function timingLine ([n, h, w, m, o]: (typeof ROWS)[number]): string {
  const a = timing(h, m, 28, o), b = timing(h, m, 112, o)
  return `| ${n} | ${w} | ${o} (${pct(1 / o)}) | ${cell(a.choice)} | ${cell(a.sure)} | ${cell(b.choice)} | ${cell(b.sure)} |`
}

export const PEOPLE = 2000, GRAPHS = 20, CONTACTS = 40
const equal = (k: number): number[] => Array.from({ length: k }, () => 1 / k)
export const SETTINGS: [string, Setting][] = [
  ['3 operators, each person at one of them', { policy: 'home', weights: equal(3), view: [0] }],
  ['10 operators, each person at one of them', { policy: 'home', weights: equal(10), view: [0] }],
  ['3 operators, accounts spread evenly', { policy: 'even', weights: equal(3), view: [0] }],
  ['10 operators, accounts spread evenly', { policy: 'even', weights: equal(10), view: [0] }],
  ['20 operators, accounts spread evenly', { policy: 'even', weights: equal(20), view: [0] }],
  // the second share stands for all who are not at the large operator: the view does not depend on how they split up
  ['one operator has 90 % of the people, the others run their own', { policy: 'home', weights: [0.9, 0.1], view: [0] }],
  ['one operator has 10 % of the people, the others run their own', { policy: 'home', weights: [0.1, 0.9], view: [0] }],
]
export function graphTable (people = PEOPLE, graphs = GRAPHS): string {
  const worlds = Array.from({ length: graphs }, (_, i) => contacts(rng(i + 1), people, CONTACTS, 'random'))
  return ['| setting | people it hosts: contacts put together, senders apart | senders linked | people it does not host: senders apart | senders linked | largest set of people joined: senders apart | senders linked |', '|---|---:|---:|---:|---:|---:|---:|',
    ...SETTINGS.map(([name, s]) => {
      const of = (x: Senders): Known[] => worlds.map((g, i) => known(s, x, g, people, rng(i + 500_001))), apart = of('apart'), linked = of('linked')
      const mean = (v: Known[], f: keyof Known): string => pct(v.reduce((a, k) => a + k[f], 0) / v.length)
      return `| ${name} | ${(['hosted', 'foreign', 'largest'] as const).map((f) => `${mean(apart, f)} | ${mean(linked, f)}`).join(' | ')} |`
    })].join('\n')
}
