// @ts-nocheck
// What the one who runs the carrier can tell of a person with several devices and several relations
// (src/lab/log-many/OPERATOR.md).
import { describe, expect, test } from 'vitest'
import { astray, byField, bySize, byTime, byWhatFollows, cost, devicesCounted, ONE_SIZE, run, worth } from '../src/lab/log-many/operator'

const SEEDS = [7, 8, 9]
/** every run is checked as a whole: each fetch brought exactly what was deposited at its address since the fetch
 *  before it */
const go = (seed, ways, o) => { const w = run(seed, ways, o); expect(astray(w.seen)).toEqual([]); return w }
const o = { persons: 40, devices: 2, relations: 3, periods: 48 }
const ALL = { held: 120, right: 120, are: 120 }, NONE = { held: 0, right: 0, are: 120 }
const BEST = { fetch: 'each address at its own time', origin: 'none in common', forward: 'one of one size per period' }
const read = (w) => ({ field: worth(w, byField(w.seen)), time: worth(w, byTime(w.seen, w.periods)), size: worth(w, bySize(w.seen)) })
const APART = { fetch: 'each address at its own time', origin: 'none in common' }

describe('what the one who runs the carrier can tell', () => {
  test('forty persons, two devices and three relations each, two days. Each of three things lets the operator put all relations of every person together, without one wrong pair, and each by a reading of its own: requests that come from one place (by a field), a device that fetches all its addresses in one go (by time), a device that passes on at once what it took, as large as it is (by size). Take one away and its reading holds nothing; the other two are untouched', () => {
    for (const seed of SEEDS) for (const fetch of ['all in one go', 'each address at its own time']) for (const origin of ['one per device', 'none in common']) for (const forward of ['at once, as large as it is', 'one of one size per period']) {
      const w = go(seed, { fetch, origin, forward }, o)
      expect(read(w), `${seed} ${fetch} | ${origin} | ${forward}`).toEqual({
        field: origin === 'one per device' ? ALL : NONE,
        time: fetch === 'all in one go' ? ALL : NONE,
        size: forward === 'at once, as large as it is' ? ALL : NONE,
      })
    }
  }, 120_000)

  test('with all three taken away (each address fetched at a time of its own, nothing in common in where requests come from, one document of one size per period on every line between devices) none of the three readings holds a pair. Read more loosely (a minute instead of two seconds, a tenth of the periods instead of half; one match in size instead of two), the operator holds pairs, and they are right no more often than pairs drawn blindly', () => {
    for (const seed of SEEDS) {
      const w = go(seed, BEST, o)
      expect(read(w), String(seed)).toEqual({ field: NONE, time: NONE, size: NONE })
      const loose = worth(w, byTime(w.seen, w.periods, 60, 0.1))
      const relations = o.persons * o.relations, blind = ALL.are / (relations * (relations - 1) / 2)
      expect(loose.held, String(seed)).toBeGreaterThan(0)
      expect(loose.right / loose.held, String(seed)).toBeLessThanOrEqual(blind)
      expect(worth(w, bySize(w.seen, 5, 1)), String(seed)).toEqual(NONE)
    }
  }, 120_000)

  test('passing on taken apart, with the other two taken away. At once, but every document of one size: the size says nothing, and the operator puts all relations of every person together by what follows a fetch in time alone. As large as it is, but at a time of its own within the next hour: nothing follows at once, and the operator puts them together by size alone, read over an hour (three matches instead of two: with two, a few pairs that are not come in). Only one size and a time of its own together leave both readings with nothing', () => {
    const readings = (w) => ({ follows: worth(w, byWhatFollows(w.seen)), sizeAtOnce: worth(w, bySize(w.seen)), sizeInAnHour: worth(w, bySize(w.seen, 3600, 3)) })
    for (const seed of SEEDS) {
      expect(readings(go(seed, { ...APART, forward: 'at once, as large as it is' }, o)), String(seed)).toEqual({ follows: ALL, sizeAtOnce: ALL, sizeInAnHour: ALL })
      expect(readings(go(seed, { ...APART, forward: 'at once, one size' }, o)), String(seed)).toEqual({ follows: ALL, sizeAtOnce: NONE, sizeInAnHour: NONE })
      expect(readings(go(seed, { ...APART, forward: 'later, as large as it is' }, o)), String(seed)).toEqual({ follows: NONE, sizeAtOnce: NONE, sizeInAnHour: ALL })
      expect(readings(go(seed, { ...APART, forward: 'one of one size per period' }, o)), String(seed)).toEqual({ follows: NONE, sizeAtOnce: NONE, sizeInAnHour: NONE })
    }
  }, 120_000)

  test('the counter-check: with all three taken away and an identifier of the device carried in the clear on every fetch, the reading by a field puts all relations of every person together again', () => {
    for (const seed of SEEDS) {
      const w = go(seed, { ...BEST, wrong: 'a shared identifier' }, o)
      expect(read(w), String(seed)).toEqual({ field: ALL, time: NONE, size: NONE })
    }
  }, 120_000)

  test('named as a limit: the operator counts the devices. Every device fetches every address, so the number of fetches at an address in a period is the number of the person\'s devices, with all three taken away too', () => {
    for (const seed of SEEDS) {
      const w = go(seed, BEST, { ...o, devices: (p) => 1 + p % 3 })
      const counted = devicesCounted(w.seen, w.periods)
      for (const p of w.persons) for (const a of p.relations) expect(counted[a]).toBe(p.devices)
    }
  }, 120_000)

  test('what it costs, measured for one person with two devices and 300 relations of which three in ten get a message in an hour: fetching each address on its own is as many fetches as in one go, and each is a request of its own. Passing on in one size carries only if a device deposits enough per period: with one document an hour what was taken piles up on the device; with sixteen no document waited more than an hour during the run, for about 1.1 times the bytes; what was taken in the last hour is still waiting when the run ends', () => {
    const one = { persons: 1, devices: 2, relations: 300, periods: 48 }
    const plain = go(7, { fetch: 'all in one go', origin: 'one per device', forward: 'at once, as large as it is' }, one)
    const few = go(7, BEST, one), enough = go(7, BEST, { ...one, perPeriod: 16 })
    expect(cost(plain)).toEqual({ fetches: 7224, origins: 24, passedOn: 1098, bytes: 1379688 })
    expect([plain.left, plain.late]).toEqual([0, 0])
    expect(cost(few)).toEqual({ fetches: 7224, origins: 7224, passedOn: 24, bytes: 24 * ONE_SIZE })
    expect([few.left, few.late]).toEqual([4418659, 46])
    expect(cost(enough)).toEqual({ fetches: 7224, origins: 7224, passedOn: 384, bytes: 384 * ONE_SIZE })
    // (the longest wait in hours begun, measured up to the end of the run: for what is still waiting then it is the
    // wait so far, not the time until it is passed on, which the run does not show)
    expect([enough.late, enough.left]).toEqual([1, 40072])
    expect(Math.round(10 * cost(enough).bytes / cost(plain).bytes) / 10).toBe(1.1)
    // (and the operator reads as little from sixteen as from one)
    expect(read(go(7, BEST, { ...o, perPeriod: 16 }))).toEqual({ field: NONE, time: NONE, size: NONE })
  }, 120_000)
})
