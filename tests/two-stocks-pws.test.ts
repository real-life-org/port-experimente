import { beforeAll, describe, expect, test } from 'vitest'
import type { Judged, Rules, Run, Setup } from '../src/lab/two-stocks/pws'

// STOCKS.md: two stocks of one person at a real PWS server. Only Node >= 24 (`was-teaching-server` and
// `@interop/was-client` ask for it), as in pws.test.ts; elsewhere skipped.
const d = describe.skipIf(Number(process.versions.node.split('.')[0]) < 24)
const LONG = 60_000
const places = (v: Judged['received']): string[] => [...new Set(v.links.flatMap(l => l.places))]
const values = (v: Judged['received']): string[] => v.links.map(l => l.value)
/** Alice has two stocks, Bob and Carol are two persons. */
const alice = (r: Run): Judged => r.judge('alice/1', 'alice/2')
const twoPersons = (r: Run): Judged => r.judge('bob', 'carol')
const seen = (j: Judged) => ({ received: j.received.seen, stored: j.stored.seen, shape: j.shape.seen, storedShape: j.storedShape.seen, listedTogether: j.listedTogether })
const NOTHING = { received: 'no', stored: 'no', shape: 'no', storedShape: 'no', listedTogether: 'no' }

d('two stocks of one person at one PWS server', () => {
  let go: (s?: Setup) => Promise<Run>
  let INTENDED: Rules
  beforeAll(async () => {
    const m = await import('../src/lab/two-stocks/pws')
    INTENDED = m.INTENDED
    go = async s => {
      const r = await m.run(s)
      // in every run: the store does its work, and nothing the server got or keeps was left out
      for (const x of r.stocks.values()) {
        expect([...x.read].sort()).toEqual([...x.wrote].sort())
        expect(x.deviceRead).toEqual(x.read)
        expect(x.listed).toContain(x.spaceId)
      }
      expect(r.elsewhere).toEqual(['store.json'])
      return r
    }
  }, LONG)

  test('as the service is meant to be used: linked', async () => {
    const r = await go({ base: INTENDED })
    expect(seen(alice(r))).toEqual({ received: 'yes', stored: 'yes', shape: 'yes', storedShape: 'yes', listedTogether: 'yes' })
    expect(places(alice(r).received)).toEqual(expect.arrayContaining(['body controller', 'header authorization keyId', 'body name', 'path: object id, name', 'body from', 'body b > by', 'body b > c', 'header capability-invocation capability > controller', 'header capability-invocation capability > expires']))
    expect(places(alice(r).stored)).toEqual(expect.arrayContaining(['file: space controller', 'file: space createdBy', 'file: collection createdBy', 'file: meta createdBy']))
    expect(alice(r).text.length).toBeGreaterThan(0)
    // two persons, the same way of use: not linked
    expect(seen(twoPersons(r))).toEqual(NOTHING)
  }, LONG)

  test('with all an adapter can do: nothing in common', async () => {
    const r = await go()
    expect(alice(r).received).toEqual({ seen: 'no', links: [], narrows: [] })
    expect(seen(alice(r))).toEqual(NOTHING)
    expect(alice(r).text).toEqual([])
    expect(seen(twoPersons(r))).toEqual(NOTHING)
    expect(r.unsigned).toBe(24) // two clients per stock, each looks for the service with two requests
    // network level, not judged: keys of their own, one process, one connection
    expect(r.sameConnection('bob', 'carol')).toBe(true)
  }, LONG)

  // each rule taken out alone, and where it shows
  test.each<[keyof Rules, Partial<Rules>, string[], string[]]>([
    ['key', { key: false }, ['header authorization keyId', 'body controller'], ['file: space controller', 'file: meta createdBy']],
    ['space', { space: false }, ['path: space id'], ['file: space id']],
    ['deviceKey', { deviceKey: false }, ['header authorization keyId', 'header capability-invocation capability > controller'], []],
    ['expiry', { expiry: false }, ['header capability-invocation capability > expires'], []],
    ['title', { title: false }, ['body name'], ['file: space name']],
    ['ids', { ids: 'device' }, ['path: object id, name'], ['file: r name, name']],
    ['writer', { writer: false }, ['body from', 'body b > by'], ['file: r from', 'file: r b > by']],
    ['sealing', { sealing: false }, ['body b', 'header digest'], ['file: r b']]
  ])('without the rule "%s": linked by a value', async (rule, rules, received, stored) => {
    const r = await go({ rules })
    expect(alice(r).received.seen).toBe('yes')
    expect(places(alice(r).received)).toEqual(expect.arrayContaining(received))
    expect(alice(r).stored.seen).toBe(stored.length > 0 ? 'yes' : 'no')
    expect(places(alice(r).stored)).toEqual(expect.arrayContaining(stored))
    expect(alice(r).text.length).toBeGreaterThan(0)
    expect(alice(r).listedTogether).toBe(rule === 'key' || rule === 'space' ? 'yes' : 'no')
    // nothing else shows: the places are those of this rule
    if (['deviceKey', 'expiry', 'title', 'writer', 'sealing'].includes(rule)) expect(places(alice(r).received).sort()).toEqual([...received].sort())
    expect(twoPersons(r).received.links).toEqual([])
    expect(twoPersons(r).stored.links).toEqual([])
  }, LONG)

  test('without the rule "size": the one document has a length of its own', async () => {
    const r = await go({ rules: { size: false } })
    expect(seen(alice(r))).toEqual({ ...NOTHING, shape: 'yes', storedShape: 'yes' })
    expect(places(alice(r).shape)).toEqual(['size of an object'])
    expect(places(alice(r).storedShape)).toEqual(['file: size of an object'])
    expect(twoPersons(r).shape.seen).toBe('no')
  }, LONG)
  test('without the rule "count": the same number of objects', async () => {
    const r = await go({ rules: { count: false } })
    expect(seen(alice(r))).toEqual({ ...NOTHING, shape: 'yes', storedShape: 'yes' })
    expect(places(alice(r).shape).sort()).toEqual(['body checkpoint > position', 'bytes in all', 'number of objects'])
    expect(twoPersons(r).shape.seen).toBe('no')
  }, LONG)

  describe('where filling up ends', () => {
    test('she alone has more than a step: the number tells again', async () => {
      const r = await go({ many: ['alice'] })
      expect(seen(alice(r))).toEqual({ ...NOTHING, shape: 'yes', storedShape: 'yes' })
      expect(alice(r).shape.links).toContainEqual({ value: '16', places: ['number of objects'] })
    }, LONG)
    test('she alone keeps a document of more than a step, the number of objects being the same for all: its size tells', async () => {
      const r = await go({ long: ['alice'] })
      expect(seen(alice(r))).toEqual({ ...NOTHING, shape: 'yes', storedShape: 'yes' })
      expect(places(alice(r).shape).sort()).toEqual(['bytes in all', 'size of an object'])
      expect(places(alice(r).storedShape)).toEqual(['file: size of an object'])
      // (the others are now the group of those who have less: what two of them share, not all share)
      expect(twoPersons(r).shape.seen).toBe('undetermined')
      expect(twoPersons(r).shape.links).toEqual([])
    }, LONG)
    test('one other has as many: undetermined', async () => {
      const r = await go({ many: ['alice', 'bob'] })
      expect(seen(alice(r))).toEqual({ ...NOTHING, shape: 'undetermined', storedShape: 'undetermined' })
    }, LONG)
    test('two persons keep the same leaflet: a size links them, and it is wrong', async () => {
      const r = await go({ rules: { size: false }, leaflet: ['bob', 'carol'] })
      expect(twoPersons(r).received.seen).toBe('no')
      expect(twoPersons(r).shape.seen).toBe('yes')
      expect(places(twoPersons(r).shape)).toEqual(['size of an object'])
    }, LONG)
  })
  test('objects named by the kind of phone, which one other has too: undetermined', async () => {
    const r = await go({ rules: { ids: 'model' } })
    expect(alice(r).received.seen).toBe('undetermined')
    expect(alice(r).received.narrows).toEqual([{ value: 'phone-a', places: ['header capability-invocation id: object id, name', 'path: object id, name'] }])
  }, LONG)

  test('a token to open a space: one for all says nothing, one per person links, and no adapter helps', async () => {
    const all = await go({ token: 'one for all' })
    expect(seen(alice(all))).toEqual(NOTHING)
    const each = await go({ token: 'one per person' })
    expect(alice(each).received.links).toEqual([{ value: 'token-of-alice', places: ['header authorization token'] }])
    expect(alice(each).stored.seen).toBe('no')
    expect(twoPersons(each).received.seen).toBe('no')
    expect(values(twoPersons(each).received)).toEqual([])
  }, LONG)
})
