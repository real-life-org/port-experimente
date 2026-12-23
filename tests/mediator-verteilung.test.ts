import { describe, expect, test } from 'vitest'
import { assign, check, contacts, pairsLinked, SETTINGS, world, type Setting } from '../src/lab/mediator-verteilung/study'
import { rng } from '../src/lab/wecken-zaehlung/rng'

const equal = (k: number): number[] => Array.from({ length: k }, () => 1 / k)

/** The share of linked pairs, by writing out every assignment with its probability. */
function writtenOut (s: Setting, n: number): number {
  const k = s.weights.length, view = new Set(s.view)
  let sum = 0, mass = 0
  for (let code = 0; code < k ** n; code++) {
    const at = Array.from({ length: n }, (_, i) => Math.floor(code / k ** i) % k), sizes = s.weights.map((_, o) => at.filter((x) => x === o).length)
    const w = s.policy === 'lot' ? at.reduce((a, o) => a * (s.weights[o] as number), 1)
      : s.policy === 'home' ? (at.every((o) => o === at[0]) ? s.weights[at[0] as number] as number : 0)
        // dealt out in turn from a random order and shuffled: every balanced assignment is equally likely
        : Math.max(...sizes) - Math.min(...sizes) <= 1 ? 1 : 0
    const m = at.filter((o) => view.has(o)).length
    sum += w * m * (m - 1) / (n * (n - 1)); mass += w
  }
  return sum / mass
}

describe('pairs linked', () => {
  test('the formula equals every assignment written out', () => {
    for (const n of [2, 3, 5, 7]) for (const k of [1, 2, 3, 4]) for (let c = 1; c <= k; c++) for (const policy of ['home', 'lot', 'even'] as const) {
      const s: Setting = { policy, weights: equal(k), view: Array.from({ length: c }, (_, i) => i) }
      expect(pairsLinked(s, n), `${policy} n=${n} k=${k} c=${c}`).toBeCloseTo(writtenOut(s, n), 10)
    }
    for (const policy of ['home', 'lot'] as const) for (const view of [[0], [1, 2]]) {
      const s: Setting = { policy, weights: [0.6, 0.3, 0.1], view }
      expect(pairsLinked(s, 5)).toBeCloseTo(writtenOut(s, 5), 10)
    }
  })
  test('the drawn worlds have it too, in every setting of the README', () => {
    const people = 4000, r0 = rng(5), graph = contacts(r0, people, 10, 'random')
    const degree = new Array<number>(people).fill(0)
    for (const [a, b] of graph) { degree[a]!++; degree[b]!++ }
    for (const [name, s] of SETTINGS) {
      const all = degree.reduce((x, d) => x + d * (d - 1), 0), want = degree.reduce((x, d) => x + (d > 1 ? d * (d - 1) * pairsLinked(s, d) : 0), 0) / all
      expect(Math.abs(world(s, graph, people, rng(7)).pairs - want), name).toBeLessThan(0.03)
    }
  })
  test('everything is linked by one operator, and by all operators together', () => {
    for (const policy of ['home', 'lot', 'even'] as const) {
      expect(pairsLinked({ policy, weights: [1], view: [0] }, 40)).toBeCloseTo(1, 12)
      expect(pairsLinked({ policy, weights: equal(4), view: [0, 1, 2, 3] }, 41)).toBeCloseTo(1, 12)
    }
  })
  test('no pair is linked once every account has an operator of its own', () => {
    expect(pairsLinked({ policy: 'even', weights: equal(40), view: [3] }, 40)).toBe(0)
    expect(pairsLinked({ policy: 'even', weights: equal(39), view: [3] }, 40)).toBeGreaterThan(0)
  })
})

describe('assignment', () => {
  test('even: the numbers differ by at most one; home: one operator only', () => {
    for (let seed = 1; seed < 50; seed++) {
      const at = assign(rng(seed), { policy: 'even', weights: equal(7), view: [0] }, 40), sizes = equal(7).map((_, o) => at.filter((x) => x === o).length)
      expect(Math.max(...sizes) - Math.min(...sizes)).toBe(1)
      expect(new Set(assign(rng(seed), { policy: 'home', weights: equal(7), view: [0] }, 40)).size).toBe(1)
    }
  })
  test('settings without a meaning are refused', () => {
    const bad: Setting[] = [
      { policy: 'lot', weights: [], view: [0] }, { policy: 'lot', weights: [0.5, 0.4], view: [0] }, { policy: 'lot', weights: [1, 0], view: [0] },
      { policy: 'lot', weights: [NaN, 1], view: [0] }, { policy: 'lot', weights: [1], view: [] }, { policy: 'lot', weights: [1], view: [1] },
      { policy: 'lot', weights: [0.5, 0.5], view: [0, 0] }, { policy: 'even', weights: [0.6, 0.4], view: [0] }]
    for (const s of bad) expect(() => check(s)).toThrow()
    expect(() => pairsLinked({ policy: 'lot', weights: [1], view: [0] }, 1)).toThrow()
  })
})

describe('contact graph', () => {
  test('no repeats, nobody knows themselves, close to n contacts', () => {
    for (const kind of ['random', 'circles'] as const) {
      const g = contacts(rng(3), 1000, 40, kind)
      expect(g.every(([a, b]) => a !== b)).toBe(true)
      expect(new Set(g.map(([a, b]) => `${Math.min(a, b)} ${Math.max(a, b)}`)).size).toBe(g.length)
      expect(2 * g.length / 1000).toBeGreaterThan(38); expect(2 * g.length / 1000).toBeLessThanOrEqual(40)
    }
  })
  test('the largest set equals a search written out', () => {
    // a chain of five people and a pair, everything in view; then the same with nothing seen from both ends
    const g: [number, number][] = [[0, 1], [1, 2], [2, 3], [3, 4], [5, 6]]
    expect(world({ policy: 'home', weights: [1], view: [0] }, g, 8, rng(1)).largest).toBe(5 / 8)
    const s: Setting = { policy: 'lot', weights: [0.5, 0.5], view: [0] }
    for (let seed = 1; seed < 200; seed++) {
      // the same draws once more, by hand
      const r = rng(seed), at = new Map<string, number>()
      for (let p = 0; p < 8; p++) { const mine = g.flatMap((e, i) => e.flatMap((q, end) => (q === p ? [`${i} ${end}`] : []))), o = assign(r, s, mine.length); mine.forEach((x, i) => at.set(x, o[i] as number)) }
      const seen = g.filter((_, i) => at.get(`${i} 0`) === 0 && at.get(`${i} 1`) === 0)
      let best = 0
      for (let p = 0; p < 8; p++) { const set = new Set([p]); for (let more = true; more;) { more = false; for (const [a, b] of seen) if (set.has(a) !== set.has(b)) { set.add(a); set.add(b); more = true } } if (set.size > 1) best = Math.max(best, set.size) }
      const w = world(s, g, 8, rng(seed))
      expect(w.largest).toBe(best / 8); expect(w.edges).toBe(seen.length / g.length)
    }
  })
})
