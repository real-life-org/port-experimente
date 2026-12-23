import { describe, expect, test } from 'vitest'
import { HABITS, known, law, logRatio, MINUTES, partner, phoneSends, SETTINGS, timing, WINDOWS, type Habit, type Law, type Sends } from '../src/lab/mediator-senden/study'
import { contacts, type Setting } from '../src/lab/mediator-verteilung/study'
import { int, logFact, rng } from '../src/lab/wecken-zaehlung/rng'

const cases = HABITS.flatMap(([n, h]) => WINDOWS.map(([w, m]): [string, Habit, number] => [`${n}, ${w}`, h, m]))

const poissonLaw = (m: number, k: number): number => Math.exp(k * Math.log(m) - m - logFact(k))
/** The chance of x and y messages in one window from two accounts of one phone, by way of the ratio. */
const joint = (l: Law, x: number, y: number): number => Math.exp(logRatio(l, x, y)) * poissonLaw(l.shared + l.alone, x) * poissonLaw(l.shared + l.alone, y)

describe('the law of a window', () => {
  test('its chances sum to 1 and to the chances of one account alone', () => {
    for (const [name, h, m] of cases) {
      const l = law(h, m)
      for (const x of [0, 1, 2, 6]) { let row = 0; for (let y = 0; y < 60; y++) row += joint(l, x, y); expect(row / poissonLaw(l.shared + l.alone, x), `${name}, ${x}`).toBeCloseTo(1, 9) }
    }
  })
  test('it equals the drawn windows, by the number of messages', () => {
    for (const [name, h, m] of cases) {
      const days = 20_000, n = days * MINUTES / m, [a, b] = phoneSends(rng(11), h, m, days, 2) as [Sends, Sends], l = law(h, m), seen = new Map<string, number>()
      for (const w of new Set([...a.keys(), ...b.keys()])) { const k = `${a.get(w) ?? 0} ${b.get(w) ?? 0}`; seen.set(k, (seen.get(k) ?? 0) + 1) }
      for (let x = 0; x < 8; x++) for (let y = x ? 0 : 1; y < 8; y++) { const p = joint(l, x, y); expect(Math.abs((seen.get(`${x} ${y}`) ?? 0) - n * p), `${name}: ${x} and ${y}`).toBeLessThan(5 * Math.sqrt(n * p) + 3) }
    }
  })
  test('how often counts, not only whether: many messages in the same window speak for one phone, one against many against it', () => {
    const l = law(HABITS[2]![1], MINUTES)
    expect(logRatio(l, 12, 12)).toBeGreaterThan(1); expect(logRatio(l, 1, 12)).toBeLessThan(-1)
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
    const [own, mine] = phoneSends(r, h, m, days, 2) as [Sends, Sends], others = [mine, ...Array.from({ length: 6 }, () => phoneSends(r, h, m, days, 1)[0] as Sends), new Map() as Sends]
    const lr = others.map((o) => { let x = 1; for (let w = 0; w < n; w++) { const a = own.get(w) ?? 0, b = o.get(w) ?? 0; let same = 0; for (let k = 0; k <= Math.min(a, b); k++) same += poissonLaw(l.shared, k) * poissonLaw(l.alone, a - k) * poissonLaw(l.alone, b - k); x *= same / (poissonLaw(l.shared + l.alone, a) * poissonLaw(l.shared + l.alone, b)) } return x })
    const sum = lr.reduce((a, b) => a + b, 0)
    partner(own, others, h, m, days).forEach((p, i) => expect(p).toBeCloseTo((lr[i] as number) / sum, 10))
  })
  /** Mean over all candidates of (q - y)^2 and of q(1 - q): equal if the probabilities come true. In standard errors. */
  const off = (h: Habit, m: number, believes: Habit): number => {
    const d: number[] = []
    for (let seed = 1; seed <= 1500; seed++) {
      const r = rng(seed), at = int(r, 9), [own, mine] = phoneSends(r, h, m, 28, 2) as [Sends, Sends]
      const q = partner(own, Array.from({ length: 9 }, (_, j) => (j === at ? mine : phoneSends(r, h, m, 28, 1)[0] as Sends)), believes, m, 28)
      d.push(q.reduce((s, x, j) => s + (x - (j === at ? 1 : 0)) ** 2 - x * (1 - x), 0))
    }
    const mean = d.reduce((a, b) => a + b, 0) / d.length
    return mean / Math.sqrt(d.reduce((a, x) => a + (x - mean) ** 2, 0) / (d.length - 1) / d.length)
  }
  const one = HABITS[1]![1]
  test.each([['one a day, by the minute', one, 1], ['one a day, by the hour', one, 60], ['with messages to all, by the hour', HABITS[3]![1], 60], ['five a day, by the day', HABITS[2]![1], MINUTES]] as const)('its probabilities come true: %s', (_, h, m) => {
    expect(Math.abs(off(h, m, h))).toBeLessThan(4)
  }, 30_000)
  test('those of an operator that believes in messages to all where there are none do not', () => {
    expect(off(one, 60, { ...one, toAll: 1 / 7 })).toBeGreaterThan(4)
  }, 30_000)
  test('counter-test: many messages seen to the minute are linked, and without any common session nothing is', () => {
    expect(timing(HABITS[2]![1], 1, 28, 29, 40).sure.says).toBe('linked')
    // the partner drawn from a phone of its own: the choice falls back to chance
    const h = HABITS[2]![1]
    let hits = 0
    for (let seed = 1; seed <= 300; seed++) {
      const r = rng(seed), one = (): Sends => phoneSends(r, h, 1, 28, 1)[0] as Sends, p = partner(one(), Array.from({ length: 10 }, one), h, 1, 28)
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
