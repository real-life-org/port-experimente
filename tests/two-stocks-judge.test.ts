import { gzipSync } from 'node:zlib'
import { describe, expect, test } from 'vitest'
import { asText, judge, ofRequests, sharedText, type Received } from '../src/lab/two-stocks/judge'

// STOCKS.md: the rule that judges, without a server. The runs at the real server: two-stocks-pws.test.ts.
const b64 = (v: object): string => Buffer.from(JSON.stringify(v)).toString('base64url')
interface Parts { path?: string; key?: string; root?: string; cap?: object; other?: string; body?: unknown; raw?: string; auth?: string; created?: string }
let n = 0
/** A request as the client library makes it. What is not given is of its own in every request. */
function request (p: Parts = {}): Received {
  const own = `own${String(++n).padStart(20, '0')}`
  const headers: Array<[string, string]> = [
    ['Host', 'store.example'], ['Date', 'Sat, 26 Dec 2026 10:00:00 GMT'],
    ['Authorization', p.auth ?? `Signature keyId="${p.key ?? `did:key:${own}`}",headers="host",signature="${own}s",created="${p.created ?? '1798324635'}",expires="1798325235"`],
    ['Capability-Invocation', `zcap id="${p.root ?? 'urn:zcap:root:all'}",action="PUT"${p.cap === undefined ? '' : `,capability="${gzipSync(JSON.stringify(p.cap)).toString('base64url')}"`}`]
  ]
  if (p.other !== undefined) headers.push(['X-Other', p.other])
  const body = p.raw ?? JSON.stringify(p.body ?? { b: `${own}body` })
  return { method: 'PUT', path: p.path ?? `/space/${own}a/frames/${own}b`, headers, body: new TextEncoder().encode(body), at: 1, address: '::1', port: 1 }
}
const stock = (...p: Parts[]) => ofRequests(p.map(request))
const MARK = 'the-same-in-two-stocks'

describe('the rule', () => {
  test('a name three stocks have says nothing; if the third could not be read, it is not theirs alone either', () => {
    const named = (): Parts => ({ body: { name: MARK } })
    expect(judge(stock(named()), stock(named()), [stock(named())], 'value').seen).toBe('no')
    const v = judge(stock(named()), stock(named()), [stock({ raw: '{"name": not json' })], 'value')
    expect(v.seen).toBe('undetermined')
    expect(v.why).toBe('something of the others could not be read')
    expect(v.links).toEqual([])
    expect(v.unsure).toEqual([{ value: MARK, places: ['body name'] }])
  })
  test('the same for a number in the body: three bodies of one length, the third unreadable', () => {
    const body = (n: string): Parts => ({ raw: `{"name":"mark","n":${n}}` })
    const [a, b] = [stock(body('7')), stock(body('7'))]
    for (const kind of ['value', 'shape'] as const) expect(judge(a, b, [stock(body('7'))], kind).seen).toBe('no')
    const shape = judge(a, b, [stock(body('?'))], 'shape')
    expect(shape.seen).toBe('undetermined')
    expect(shape.links).toEqual([])
    expect(shape.unsure).toEqual([{ value: '7', places: ['body n'] }])
    const value = judge(a, b, [stock(body('?'))], 'value')
    expect(value.seen).toBe('undetermined')
    expect(value.links).toEqual([])
    // a third that can be read and has another name and number: theirs alone
    expect(judge(a, b, [stock({ body: { name: 'other', n: 8 } })], 'shape').links).toContainEqual({ value: '7', places: ['body n'] })
    expect(judge(a, b, [stock({ body: { name: 'other', n: 8 } })], 'value').seen).toBe('yes')
  })
  test('what is measured from outside counts beside an unreadable body: a length only the two have', () => {
    const long = (): Parts => ({ raw: `{"name":"${'x'.repeat(40)}"}` })
    const v = judge(stock(long()), stock(long()), [stock({ raw: '{"name": ?' })], 'shape')
    expect(v.seen).toBe('yes')
    expect(v.links.map(l => l.places)).toContainEqual(['size of an object'])
  })
  test('nothing in common', () => { expect(judge(stock({}), stock({}), [stock({})], 'value')).toEqual({ seen: 'no', links: [], narrows: [] }) })
  // wherever a value stands, it is found, and the place is named
  test.each<[string, (mark: string) => Parts]>([
    ['path: space id', mark => ({ path: `/space/${mark}/frames/x` })],
    ['path: collection id', mark => ({ path: `/space/x/${mark}/x` })],
    ['path: object id', mark => ({ path: `/space/x/frames/${mark}` })],
    ['path: more', mark => ({ path: `/space/x/frames/x/${mark}` })],
    ['path: ?cursor', mark => ({ path: `/space/x/frames/x?cursor=${mark}` })],
    ['header authorization keyId', mark => ({ key: `did:key:${mark}#${mark}` })],
    ['header authorization token', mark => ({ auth: `Bearer ${mark}` })],
    ['header capability-invocation id: space id', mark => ({ root: `urn:zcap:root:${encodeURIComponent(`http://store.example/space/${mark}/`)}` })],
    ['header capability-invocation capability > controller', mark => ({ cap: { controller: `did:key:${mark}` } })],
    ['header capability-invocation capability > proof verificationMethod', mark => ({ cap: { proof: { verificationMethod: `did:key:a#${mark}` } } })],
    ['header capability-invocation capability > expires', mark => ({ cap: { expires: mark } })],
    ['header x-other', mark => ({ other: mark })],
    ['body name', mark => ({ body: { name: mark } })],
    ['body list to', mark => ({ body: { list: [{ to: 'x' }, { to: mark }] } })],
    ['body b > by', mark => ({ body: { b: b64({ by: mark }) } })],
    ['body b > c > by', mark => ({ body: { b: b64({ c: b64({ by: mark }) }) } })]
  ])('a value at "%s"', (place, make) => {
    // the others send the same with a value of their own, so only the value can link
    const p = make(MARK); const others = [make('somebody-else-altogether'), make('and-a-third-person-here')]
    const v = judge(stock(p), stock(p), others.map(o => stock(o)), 'value')
    expect(v.links).toEqual([{ value: MARK, places: [place] }])
    expect(v.seen).toBe('yes')
    // the look that knows no fields finds it too
    const texts = [p, p, ...others].map(x => asText(request(x)))
    expect(sharedText(texts[0]!, texts[1]!, texts.slice(2)).some(t => t.includes(MARK))).toBe(true)
  })
  test('the same value at two places', () => {
    const v = judge(stock({ body: { name: MARK } }), stock({ other: MARK }), [stock({})], 'value')
    expect(v.links).toEqual([{ value: MARK, places: ['body name', 'header x-other'] }])
  })
  test('a name with a counter: the name links, at whatever count', () => {
    const v = judge(stock({ path: '/space/x/f/alice-phone-000001' }), stock({ path: '/space/x/f/alice-phone-000007' }), [stock({ path: '/space/x/f/bob-phone-000001' })], 'value')
    expect(v.links).toEqual([{ value: 'alice-phone', places: ['path: object id, name'] }])
  })
  test('what every stock has says nothing, what some have leaves it undetermined', () => {
    const [has, not] = [{ other: MARK }, { other: 'something-else' }]
    expect(judge(stock(has), stock(has), [stock(has), stock(has)], 'value').seen).toBe('no')
    const some = judge(stock(has), stock(has), [stock(has), stock(not)], 'value')
    expect([some.seen, some.links, some.narrows]).toEqual(['undetermined', [], [{ value: MARK, places: ['header x-other'] }]])
  })
  test('undetermined: nothing received, nobody to compare with, not readable', () => {
    expect(judge([], stock({}), [stock({})], 'value')).toMatchObject({ seen: 'undetermined', why: 'nothing was received for one of the two' })
    expect(judge(stock({}), stock({}), [], 'value')).toMatchObject({ seen: 'undetermined', why: 'there is no other stock to compare with' })
    for (const p of [{ raw: 'not json' }, { auth: 'Signature keyId=broken' }]) expect(judge(stock(p), stock({}), [stock({})], 'value')).toMatchObject({ seen: 'undetermined', why: 'something could not be read' })
    // a link that was found stands, whatever else could not be read
    expect(judge(stock({ raw: 'not json', other: MARK }), stock({ other: MARK }), [stock({})], 'value').seen).toBe('yes')
  })
  test('a size says something only at its place', () => {
    const body = (n: number) => ({ body: { b: 'x'.repeat(n) } })
    expect(judge(stock(body(50)), stock(body(50)), [stock(body(60), body(1))], 'shape').links.map(l => l.places)).toEqual([['size of an object'], ['number of objects'], ['bytes in all']])
    expect(judge(stock(body(50)), stock(body(51)), [stock(body(60), body(1))], 'shape').links.map(l => l.places)).toEqual([['number of objects']])
    expect(judge(stock({ body: { a: 7 } }), stock({ body: { bb: 7 } }), [stock(body(9), body(9))], 'shape').links.some(l => l.value === '7')).toBe(false)
  })
  test('the time of a request is not judged', () => {
    const v = judge(stock({ created: '1700000001' }), stock({ created: '1700000001' }), [stock({ created: '1700000002' })], 'value')
    expect(v.seen).toBe('no')
  })
})
