import { describe, expect, test } from 'vitest'
import { HABITS, known, law, MINUTES, partner, phoneSends, SETTINGS, timing, WINDOWS, type Habit } from '../src/lab/mediator-senden/study'
import { contacts, type Setting } from '../src/lab/mediator-verteilung/study'
import { int, rng } from '../src/lab/wecken-zaehlung/rng'

const cases = HABITS.flatMap(([n, h]) => WINDOWS.map(([w, m]): [string, Habit, number] => [`${n}, ${w}`, h, m]))

describe('the law of a window', () => {
  test('its chances sum to 1, are all positive, and two accounts of one phone go together more often than strangers', () => {
    for (const [name, h, m] of cases) {
      const l = law(h, m)
      expect(l.p11 + 2 * l.p10 + l.p00, name).toBeCloseTo(1, 12); expect(l.p11 + l.p10, name).toBeCloseTo(l.p1, 12); expect(l.p1 + l.p0, name).toBeCloseTo(1, 12)
      expect(Math.min(l.p11, l.p10, l.p00, l.p1, l.p0), name).toBeGreaterThan(0); expect(l.p11, name).toBeGreaterThan(l.p1 ** 2)
    }
  })
  test('it equals the drawn windows', () => {
    for (const [name, h, m] of cases) {
      const days = 40_000, r = rng(11), n = days * MINUTES / m, [a, b] = phoneSends(r, h, m, days, 2) as [Set<number>, Set<number>], l = law(h, m)
      let both = 0
      for (const w of a) if (b.has(w)) both++
      const near = (seen: number, p: number, what: string): void => { expect(Math.abs(seen - n * p), `${name}: ${what}`).toBeLessThan(5 * Math.sqrt(n * p * (1 - p)) + 1) }
      near(both, l.p11, 'both'); near(a.size - both, l.p10, 'one'); near(b.size - both, l.p10, 'the other'); near(a.size, l.p1, 'any')
    }
  })
  test('habits and windows without a meaning are refused', () => {
    const h = HABITS[1]![1]
    for (const bad of [{ ...h, sessions: 0 }, { ...h, each: 0 }, { ...h, each: 1 }, { ...h, toAll: -1 }, { ...h, each: NaN }]) expect(() => law(bad, 60)).toThrow()
    for (const w of [0, -1, 7.5 * 1.1, 2000, NaN]) expect(() => law(h, w)).toThrow()
  })
})

describe('the operator', () => {
  test('its probabilities equal the product over all windows, written out', () => {
    const h: Habit = { sessions: 6, each: 0.3, toAll: 0.5 }, m = 60, days = 10, l = law(h, m), r = rng(3), n = days * MINUTES / m
    const [own, mine] = phoneSends(r, h, m, days, 2) as [Set<number>, Set<number>], others = [mine, ...Array.from({ length: 6 }, () => phoneSends(r, h, m, days, 1)[0] as Set<number>), new Set<number>()]
    const lr = others.map((o) => { let x = 1; for (let w = 0; w < n; w++) { const a = own.has(w), b = o.has(w); x *= (a && b ? l.p11 : a || b ? l.p10 : l.p00) / ((a ? l.p1 : l.p0) * (b ? l.p1 : l.p0)) } return x })
    const sum = lr.reduce((a, b) => a + b, 0)
    partner(own, others, h, m, days).forEach((p, i) => expect(p).toBeCloseTo((lr[i] as number) / sum, 10))
  })
  /** Mean over all candidates of (q - y)^2 and of q(1 - q): equal if the probabilities come true. In standard errors. */
  const off = (h: Habit, m: number, believes: Habit): number => {
    const d: number[] = []
    for (let seed = 1; seed <= 1500; seed++) {
      const r = rng(seed), at = int(r, 9), [own, mine] = phoneSends(r, h, m, 28, 2) as [Set<number>, Set<number>]
      const q = partner(own, Array.from({ length: 9 }, (_, j) => (j === at ? mine : phoneSends(r, h, m, 28, 1)[0] as Set<number>)), believes, m, 28)
      d.push(q.reduce((s, x, j) => s + (x - (j === at ? 1 : 0)) ** 2 - x * (1 - x), 0))
    }
    const mean = d.reduce((a, b) => a + b, 0) / d.length
    return mean / Math.sqrt(d.reduce((a, x) => a + (x - mean) ** 2, 0) / (d.length - 1) / d.length)
  }
  test('its probabilities come true; those of an operator that believes in messages to all where there are none do not', () => {
    const [, , , mixed] = HABITS.map(([, h]) => h) as [Habit, Habit, Habit, Habit], one = HABITS[1]![1]
    for (const [h, m] of [[one, 1], [one, 60], [mixed, 60], [HABITS[2]![1], MINUTES]] as const) expect(Math.abs(off(h, m, h))).toBeLessThan(4)
    expect(off(one, 60, { ...one, toAll: 1 / 7 })).toBeGreaterThan(4)
  })
  test('counter-test: many messages seen to the minute are linked, and without any common session nothing is', () => {
    expect(timing(HABITS[2]![1], 1, 28, 29, 40).sure.says).toBe('linked')
    // the partner drawn from a phone of its own: the choice falls back to chance
    const h = HABITS[2]![1]
    let hits = 0
    for (let seed = 1; seed <= 300; seed++) {
      const r = rng(seed), one = (): Set<number> => phoneSends(r, h, 1, 28, 1)[0] as Set<number>, p = partner(one(), Array.from({ length: 10 }, one), h, 1, 28)
      if (p[0] === p.reduce((a, b) => Math.max(a, b))) hits++
    }
    expect(hits / 300).toBeLessThan(0.1 + 4 * Math.sqrt(0.09 / 300))
  })
})

describe('the contact graph', () => {
  const g: [number, number][] = [[0, 1], [1, 2], [2, 3], [3, 4], [5, 6], [0, 2], [4, 6]]
  test('by hand: a chain where the operator hosts only one person', () => {
    const chain: [number, number][] = [[0, 1], [1, 2], [2, 3]]
    let seen = 0
    for (let seed = 1; seed < 400; seed++) {
      // people in order draw one number each: person p is hosted if it is below 0.25
      const r = rng(seed), hosted = [0, 1, 2, 3].filter(() => r.next() < 0.25)
      if (hosted.length !== 1 || hosted[0] !== 1) continue
      seen++
      const s: Setting = { policy: 'home', weights: [0.25, 0.75], view: [0] }
      // 1 is hosted with both contacts; 0 sends its only account there, 2 one of two, 3 none
      expect(known(s, 'linked', chain, 4, rng(seed))).toEqual({ hosted: 1, foreign: (1 + 0.5 + 0) / 3, largest: 3 / 4 })
      expect(known(s, 'apart', chain, 4, rng(seed))).toEqual({ hosted: 1, foreign: (1 + 0.5 + 0) / 3, largest: 0 })
    }
    expect(seen).toBeGreaterThan(10)
  })
  test('one operator sees everything either way; linking senders never shows it less', () => {
    expect(known({ policy: 'home', weights: [1], view: [0] }, 'apart', g, 7, rng(1))).toMatchObject({ hosted: 1, largest: 1 })
    for (const [name, s] of SETTINGS) for (let seed = 1; seed < 30; seed++) {
      const a = known(s, 'apart', g, 7, rng(seed)), b = known(s, 'linked', g, 7, rng(seed))
      expect(b.largest, name).toBeGreaterThanOrEqual(a.largest)
      if (!Number.isNaN(a.hosted)) expect(b.hosted, name).toBeGreaterThanOrEqual(a.hosted)
    }
  })
  test('in a large graph the shares are the exact ones', () => {
    const people = 3000, n = 40, graph = contacts(rng(2), people, n, 'random')
    for (const p of [0.1, 0.5, 0.9]) {
      const home = known({ policy: 'home', weights: [p, 1 - p], view: [0] }, 'linked', graph, people, rng(3))
      expect(home.hosted).toBe(1); expect(Math.abs(home.foreign - p)).toBeLessThan(0.03)
      const lot = known({ policy: 'lot', weights: [p, 1 - p], view: [0] }, 'linked', graph, people, rng(3))
      expect(Math.abs(lot.hosted - (1 - (1 - p) ** 2))).toBeLessThan(0.02)
    }
  })
})
