import { describe, expect, test } from 'vitest'
import { behind, brokenOff, contentsBrokenOff, cost, holders, listedOnly, managerMoved, ranOut, removedDevice, removedWithContent, twoPhones, untouched, type Behind } from '../src/lab/blind-holder/recovery-cases'
import type { Seen } from '../src/lab/blind-holder/cases'
import { linkedByTime, type When } from '../src/lab/blind-holder/timing'
import type { Way } from '../src/lab/log-many/many'

// RECOVERY.md: what a new phone finds and what it can do, when every device is gone.
const WAYS: Way[] = ['a key per device', 'one shared key']
const ON = 'it goes on in every log, nobody is met again'
const OUT = 'no device of before counts any more'
const STANDS = 'what was written since stands'
const good = { [ON]: 'yes', [OUT]: 'yes' }
const LONG = 60_000

describe.each(WAYS)('a new phone and a store, %s', way => {
  const rows: Array<[Behind, Record<string, Seen>, Record<string, Seen>]> = [
    // behind by          | it writes at once                 | it hears the other side first
    ['nothing', good as Record<string, Seen>, good as Record<string, Seen>],
    ['a log', { [ON]: 'no', [OUT]: 'no', [STANDS]: 'yes' }, { [ON]: 'no', [OUT]: 'no', [STANDS]: 'yes' }],
    // (with a shared key: the bench names keys by their number, and the two that were made beside each other have the same)
    ['a removal', good as Record<string, Seen>, { [ON]: 'yes', [OUT]: way === 'one shared key' ? 'no' : 'yes' }],
    ['an admission', good as Record<string, Seen>, good as Record<string, Seen>],
    ['a note', { ...good, [STANDS]: 'no' } as Record<string, Seen>, { ...good, [STANDS]: 'yes' } as Record<string, Seen>]
  ]
  test.each(rows)('the store is behind by: %s', (what, atOnce, heard) => {
    expect(behind(way, what)).toEqual(atOnce)
    expect(behind(way, what, true)).toEqual(heard)
  }, LONG)
  test.each(rows)('without a recovery the devices count, after: %s', what => {
    const all = ['device M', 'device A', 'device B']
    // (with a shared key a device that stays counts again once it has the change: ../src/lab/log-many/MANY.md)
    const left = way === 'one shared key' ? all.slice(0, 1) : all.slice(0, 2)
    expect(untouched(way, what)).toEqual({
      counted: what === 'a removal' ? left : what === 'an admission' ? [...all, 'device C'] : all,
      stood: what === 'a log' || what === 'a note' ? true : undefined
    })
  }, LONG)
  test('the store does not know that the managing moved, and the old manager is in other hands', () => {
    const [BESIDE, LATER, GOES] = ['what the old manager did beside the recovery is without effect', 'the old manager changes no keys afterwards', 'the new phone goes on']
    expect(managerMoved(way)).toEqual({ [BESIDE!]: 'no', [LATER!]: 'no', [GOES!]: 'yes' })
    expect(managerMoved(way, { heard: true })).toEqual({ [BESIDE!]: 'yes', [LATER!]: 'yes', [GOES!]: 'yes' })
    // it writes at once, and once more with the secret when the other side has handed it the log
    expect(managerMoved(way, { again: true })).toEqual({ [BESIDE!]: 'no', [LATER!]: 'yes', [GOES!]: 'yes' })
  }, LONG)
  test('one holder and two', () => {
    expect(holders(way)).toEqual({
      'two holders, each behind in another way: one of them alone has all': 'no',
      'two holders, each behind in another way: all is found': 'yes',
      'one holder serves an old state: the phone notices': 'undetermined',
      'two holders, one serves an old state: all is found': 'yes',
      'one holder, gone: anything is found': 'no',
      'two holders, one gone: all is found': 'yes'
    })
  }, LONG)
  test('the saving breaks off anywhere', () => {
    expect(Object.values(brokenOff(way))).toEqual(['yes', 'yes'])
    expect(Object.values(brokenOff(way, { logFirst: false }))).toEqual(['no', 'yes'])
  }, LONG)
  test('a log that is listed and was not found is missing, and comes from nowhere else', () => {
    expect(listedOnly(way)).toEqual({ logsFound: 0, recovered: 0, missing: 1 })
  }, LONG)
  test('the first place has run out', () => { expect(Object.values(ranOut(way))).toEqual(['no']) }, LONG)
  test('two new phones', () => {
    expect(twoPhones(way)).toEqual({ 'each goes on': 'yes', 'either knows of the other': 'no', 'they bring their directories level': 'no' })
  }, LONG)
  describe('a removed device that did the saving, deletes its part and points elsewhere', () => {
    const [READS, FINDS] = ['the removed device reads nothing written since', 'the new phone finds everything']
    test('with the rules', () => { expect(removedDevice(way)).toEqual({ [READS!]: 'yes', [FINDS!]: 'yes', ...good }) }, LONG)
    test('without a new place it reads on', () => { expect(removedDevice(way, { move: false })[READS!]).toBe('no') }, LONG)
    test.each([['pointer', { pointer: false }, false], ['carrying all over', { carry: false }, false], ['reading the old place first', { readFirst: false }, false], ['following every pointer', {}, true]] as const)('without %s the phone does not find everything', (_, rules, onlyFirst) => {
      expect(removedDevice(way, rules, onlyFirst)).toEqual({ [READS!]: 'yes', [FINDS!]: 'no' })
    }, LONG)
  })
})

test('300 logs come back, and what that is in size', () => {
  const c = cost('a key per device', 300, 23_000)
  // measured against the person, not against what the store says it wrote
  expect(c.lacking).toBe(0)
  expect(c.found).toBe(300)
  expect(c.stored).toBeGreaterThan(7_000_000)
  expect(c.stored).toBeLessThan(8_500_000)
  expect(c.oneMore).toBeLessThan(400)
  // a removal writes all of it once more
  expect(c.carried).toBeGreaterThan(c.stored * 0.95)
}, LONG)

test('300 logs whose texts are contents of the logs come back', () => {
  const c = cost('a key per device', 300, 5_000, 'contents')
  expect(c.lacking).toBe(0)
  expect(c.found).toBe(300)
  // all the text is there, and more than with the texts beside the logs: every text has its entries
  expect(c.stored).toBeGreaterThan(cost('a key per device', 300, 5_000).stored)
  expect(c.carried).toBeGreaterThan(c.stored * 0.95)
}, LONG)

describe('contents of the logs', () => {
  const [TOGETHER, TOLD, ALL] = ['no entry is found without what it names', 'the phone counts what is missing rightly', 'unbroken, all is found']
  test('the saving breaks off anywhere', () => {
    const c = contentsBrokenOff()
    expect(c.named).toBeGreaterThan(0)
    expect(c.seen).toEqual({ [TOGETHER!]: 'yes', [TOLD!]: 'yes', [ALL!]: 'yes' })
  }, LONG)
  test('entries before what they name: broken off, an entry stands without it', () => {
    expect(contentsBrokenOff({ contentFirst: false }).seen).toEqual({ [TOGETHER!]: 'no', [TOLD!]: 'yes', [ALL!]: 'yes' })
  }, LONG)
  const [ENTRY, CONTENT, TELLS, SHOWS, SENDS] = ['the entry is found', 'its content is found', 'the phone can tell that a content is missing', 'the new phone shows the text', 'it sends the message under its id']
  test('a content only the removed device had, which then deletes it', () => {
    expect(removedWithContent()).toEqual({ [ENTRY!]: 'yes', [CONTENT!]: 'yes', [TELLS!]: 'no', [SHOWS!]: 'yes', [SENDS!]: 'yes' })
  }, LONG)
  test('without reading the old place first it is lost, and the entry is not', () => {
    expect(removedWithContent({ readFirst: false })).toEqual({ [ENTRY!]: 'yes', [CONTENT!]: 'no', [TELLS!]: 'yes', [SHOWS!]: 'no', [SENDS!]: 'no' })
  }, LONG)
})

describe('one operator for mailboxes and stores: does time connect an address with a store?', () => {
  const right = (at: When, perDay: number, days: number): number => linkedByTime(at, { persons: 100, relations: 30, days, perDay, seed: 's' }).right
  test('a message a day in every relation', () => {
    expect(right('at once', 1, 7)).toBeGreaterThan(0.99)
    const [week, month] = [right('hourly, if needed', 1, 7), right('hourly, if needed', 1, 30)]
    expect(week).toBeGreaterThan(0.05)
    expect(week).toBeLessThan(0.2)
    expect(month).toBeGreaterThan(0.95)
  }, LONG)
  test('a message in ten days', () => { expect(right('hourly, if needed', 0.1, 30)).toBeGreaterThan(0.85) }, LONG)
  // (so by construction: every store is written to in every hour, and the model has nothing left to tell them apart)
  test('written every hour whether needed or not: a guess', () => {
    for (const [perDay, days] of [[1, 7], [1, 30], [0.1, 30]] as const) expect(right('hourly, always', perDay, days)).toBeCloseTo(0.01, 6)
  }, LONG)
})
