// own-devices, the pairing: the hand-over by itself (own-devices/pairing.ts),
// apart from the rule and the runs. What a code, a greeting, an answer, a
// package and a report have to be for either device to act on them, and
// what stands on each device after every step.
import { createHash } from 'node:crypto'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { CODE_LIFE_MS, PACKAGE_MAX, Giver, Taker, bundleProblem, comparison, giverDisk, readCodeText, takerDisk, type Bound, type Bundle, type Clock, type Sealed } from '../src/lab/own-devices/pairing'

const NOW = Date.parse('2026-12-11T10:00:00Z')
const at = (t: number): Clock => () => t
const now = at(NOW)
const bundle = (seed = 'c2VlZC1B', as = 'Ada'): Bundle => ({ seed, as, state: { contacts: ['Bea'] }, log: [{ id: 'T.login' }], applied: ['T.login'], app: { lines: 2 }, head: 'T.login' })
type Pair = { T: Giver, L: Taker, tDisk: ReturnType<typeof giverDisk>, lDisk: ReturnType<typeof takerDisk> }
/** a phone and a new device, each over its own disk */
function pair (o: { seed?: string | null, main?: boolean } = {}): Pair {
  const tDisk = giverDisk(), lDisk = takerDisk(o.seed ?? null)
  return { T: new Giver(tDisk, { main: o.main ?? true }), L: new Taker(lDisk), tDisk, lDisk }
}
const shownBy = async (L: Taker, t = now): Promise<string> => { const s = await L.show(t); if (s.outcome !== 'shown') throw new Error(s.outcome); return s.text }
/** from the shown code to the released attempt: the device is bound to the phone, both show the value */
async function released (p: Pair, t = now): Promise<{ id: string, text: string, value: string }> {
  const text = await shownBy(p.L, t)
  const id = (await p.T.scan(text, t, true)).id!
  const heard = await p.L.hear(p.T.greet(id), t)
  if (heard.outcome !== 'heard') throw new Error(heard.outcome)
  const b = await p.T.bound(heard.answer, t)
  if (b.outcome !== 'bound') throw new Error(b.outcome)
  p.T.release(id, t)
  return { id, text, value: b.value }
}
/** up to the package on its way */
async function upTo (p: Pair, b = bundle(), t = now): Promise<{ id: string, sealed: Sealed, text: string }> {
  const r = await released(p, t)
  p.T.admit(r.id); await p.T.pack(r.id, async () => b)
  const sent = p.T.send(r.id, t)
  if (sent.outcome !== 'sent') throw new Error(sent.outcome)
  return { id: r.id, sealed: sent.sealed, text: r.text }
}
afterEach(() => { vi.restoreAllMocks() })

describe('pairing, the hand-over: the whole way', () => {
  test('shown, scanned, greeted, bound, released, admitted, packed, sent, taken, confirmed, reported: each device shows each stage and writes once per step, and the new device holds what the phone packed', async () => {
    const p = pair(), b = bundle()
    const wrote = (): number[] => [p.tDisk.writes, p.lDisk.writes]
    const text = await shownBy(p.L)
    expect([wrote(), p.L.stands()]).toMatchObject([[0, 1], { bound: false, asks: null, active: null }])
    const scan = await p.T.scan(text, now, true), id = scan.id!
    expect([scan.outcome, p.T.shows()[id], await p.T.value(id), wrote()]).toEqual(['read', 'scanned', null, [1, 1]])
    const heard = await p.L.hear(p.T.greet(id), now) as { outcome: string, answer: Bound }
    expect([heard.outcome, p.L.stands().bound, wrote()]).toEqual(['heard', true, [1, 2]])
    const b0 = await p.T.bound(heard.answer, now) as { outcome: string, value: string }
    // one value on both devices, of six digits
    expect([b0.outcome, /^\d{3} \d{3}$/.test(b0.value), await p.L.value(), await p.T.value(id), p.T.shows()[id], wrote()]).toEqual(['bound', true, b0.value, b0.value, 'compare', [2, 2]])
    expect([p.T.release(id, now), p.T.shows()[id], wrote()]).toEqual(['released', 'released', [3, 2]])
    expect([p.T.admit(id), p.T.shows()[id], wrote()]).toEqual(['noted', 'prepared', [4, 2]])
    expect([await p.T.pack(id, async () => b), p.T.shows()[id], wrote()]).toEqual(['packed', 'prepared', [5, 2]])
    const sent = p.T.send(id, now)
    expect([sent.outcome, p.T.shows()[id], wrote()]).toEqual(['sent', 'handed over, outcome unknown', [6, 2]])
    expect([(await p.L.take((sent as { sealed: Sealed }).sealed, now)).outcome, wrote()]).toEqual(['taken', [6, 3]])
    // the new device asks as whom, with the value the phone shows, and holds nothing as its own yet
    expect([await p.L.asks(), p.L.stands().active, p.L.bundle()]).toEqual([{ as: 'Ada', value: b0.value }, null, null])
    expect(p.L.confirmed()).toBe(null)
    expect([p.L.confirm().outcome, p.L.stands().active, p.L.bundle(), wrote()]).toEqual(['confirmed', 'Ada', b, [6, 4]])
    // what a device needs to see that the log it was handed admits it: the attempt, and its key from the code
    expect(p.L.confirmed()).toEqual({ id, device: readCodeText(text)!.device, bundle: b })
    expect([await p.T.learn(await p.L.report()), p.T.shows()[id], wrote()]).toEqual(['confirmed', 'confirmed on the new device', [7, 4]])
    // the device's key of the code is the one the phone names
    expect(p.T.deviceKey(id)).toBe(readCodeText(text)!.device)
  })
  test('the value: from the code as it was shown and the phone\'s key, each of them; two fixed pairs', async () => {
    expect([await comparison('rltp-pair:AAAA', 'k1'), await comparison('rltp-pair:AAAB', 'k1'), await comparison('rltp-pair:AAAA', 'k2')]).toEqual(['375 738', '995 929', '601 863'])
  })
})

describe('pairing, the hand-over: one attempt, one package', () => {
  test('a code scanned twice is one attempt with one key; packing twice gives the package that stands, also when what would be packed changed; sending again sends it again', async () => {
    const p = pair(), text = await shownBy(p.L)
    const a = await p.T.scan(text, now, true), firstGreeting = p.T.greet(a.id!)
    const b = await p.T.scan(text, now, true)
    expect([b.id, Object.keys(p.T.shows()).length, p.T.greet(b.id!), p.tDisk.writes]).toEqual([a.id, 1, firstGreeting, 1])
    const id = a.id!
    await p.T.bound((await p.L.hear(p.T.greet(id), now) as { answer: Bound }).answer, now); p.T.release(id, now); p.T.admit(id)
    await p.T.pack(id, async () => bundle('c2VlZC1B', 'Ada'))
    const first = p.T.send(id, now) as { sealed: Sealed }
    expect(await p.T.pack(id, async () => bundle('c2VlZC1B', 'Ada, later'))).toBe('packed')
    expect((p.T.send(id, now) as { sealed: Sealed }).sealed).toEqual(first.sealed)
    await p.L.take(first.sealed, now)
    expect((await p.L.asks())!.as).toBe('Ada')
  })
  test('two packings at once give one package, the one that stood first, whichever of the two that is: the other finds it and leaves it, and every later packing and sending gives it', async () => {
    for (const firstDone of ['one', 'two'] as const) {
      const p = pair(), r = await released(p)
      p.T.admit(r.id)
      // both are under way before either reading is given; the readings are given in the order under test
      const give: Record<string, () => void> = {}
      const reading = (as: string) => () => new Promise<Bundle>((ok) => { give[as] = () => ok(bundle('c2VlZC1B', as)) })
      const packing = { one: p.T.pack(r.id, reading('one')), two: p.T.pack(r.id, reading('two')) }
      const later = firstDone === 'one' ? 'two' : 'one'
      give[firstDone]!()
      expect([firstDone, await packing[firstDone], p.tDisk.writes]).toEqual([firstDone, 'packed', 5])
      const sealed = (p.T.send(r.id, now) as { sealed: Sealed }).sealed
      give[later]!()
      expect([firstDone, await packing[later], await p.T.pack(r.id, async () => bundle('c2VlZC1B', 'three')), p.tDisk.writes]).toEqual([firstDone, 'packed', 'packed', 6])
      expect((p.T.send(r.id, now) as { sealed: Sealed }).sealed).toEqual(sealed)
      await p.L.take(sealed, now)
      expect((await p.L.asks())!.as).toBe(firstDone)
    }
  })
  test('two greetings at once bind the device once, to the one that stood first, whichever that is: both answers carry that key under the device\'s signature, and only that phone is bound', async () => {
    for (const firstDone of ['a', 'b'] as const) {
      const p = pair(), e = pair(), text = await shownBy(p.L)
      const phones = { a: p.T, b: e.T }, ids = { a: (await p.T.scan(text, now, true)).id!, b: (await e.T.scan(text, now, true)).id! }
      const later = firstDone === 'a' ? 'b' : 'a', laterKey = phones[later].greet(ids[later])!.key
      // the signing for the later one's key waits until the first greeting stands
      let open: () => void = () => {}
      const gate = new Promise<void>((ok) => { open = ok })
      const sign = globalThis.crypto.subtle.sign.bind(globalThis.crypto.subtle)
      vi.spyOn(globalThis.crypto.subtle, 'sign').mockImplementation(async (...args: Parameters<typeof sign>) => { if (new TextDecoder().decode(args[2] as Uint8Array).endsWith(laterKey)) await gate; return sign(...args) })
      const hearing = { a: p.L.hear(phones.a.greet(ids.a), now), b: p.L.hear(phones.b.greet(ids.b), now) }
      const first = await hearing[firstDone] as { outcome: string, answer: Bound }
      open()
      const second = await hearing[later] as { outcome: string, answer: Bound }
      vi.restoreAllMocks()
      const firstKey = phones[firstDone].greet(ids[firstDone])!.key
      expect([firstDone, first.outcome, first.answer.key, second.outcome, second.answer?.key, p.lDisk.writes]).toEqual([firstDone, 'heard', firstKey, 'another', firstKey, 2])
      expect([(await phones[firstDone].bound(second.answer, now)).outcome, (await phones[later].bound(second.answer, now)).outcome, (await phones[later].bound(first.answer, now)).outcome]).toEqual(['bound', 'another-phone', 'another-phone'])
    }
  })
  test('what is packed is the phone\'s own copy of one reading: changing what was read, while the packing waits, changes nothing', async () => {
    const p = pair(), r = await released(p), b = bundle()
    p.T.admit(r.id)
    const packing = p.T.pack(r.id, async () => b)
    await Promise.resolve(); await Promise.resolve()
    b.as = 'changed'; (b.state as { contacts: string[] }).contacts.push('Eve')
    await packing
    await p.L.take((p.T.send(r.id, now) as { sealed: Sealed }).sealed, now)
    p.L.confirm()
    expect(p.L.bundle()).toEqual(bundle())
  })
  test('what was read is read once: a member that answers differently the second time is asked once, and the first answer is what arrives', async () => {
    const p = pair(), r = await released(p)
    p.T.admit(r.id)
    let asked = 0
    const b = Object.defineProperty({ ...bundle() }, 'as', { enumerable: true, get: () => ++asked === 1 ? 'Ada' : 'Eve' })
    expect(await p.T.pack(r.id, async () => b)).toBe('packed')
    await p.L.take((p.T.send(r.id, now) as { sealed: Sealed }).sealed, now)
    expect([asked, (await p.L.asks())!.as]).toEqual([1, 'Ada'])
  })
  test('what is packed is what arrives: a bundle of everything JSON keeps arrives as it was, and one with anything JSON would change is no bundle', async () => {
    const rich = { ...bundle(), state: { n: [0, -1.5, 1e21], t: [true, false, null], s: ['', 'ü\u0000\ud83d\ude00', '\ud800'], o: { '': {}, __proto__x: [], nested: [[{ a: [] }]] } }, log: [{ id: 'a', body: { k: null } }, 'x', 3], app: [] }
    const p = pair(), r = await released(p)
    p.T.admit(r.id)
    expect([bundleProblem(rich), await p.T.pack(r.id, async () => rich)]).toEqual([null, 'packed'])
    await p.L.take((p.T.send(r.id, now) as { sealed: Sealed }).sealed, now)
    p.L.confirm()
    expect(p.L.bundle()).toStrictEqual(rich)
    const gap: unknown[] = [1, 2, 3]; delete gap[1]
    const named: unknown[] & { extra?: number } = [1]; named.extra = 1
    class Own { a = 1 }
    const lossy: Array<[string, unknown]> = [['a Map', new Map([['a', 1]])], ['a Set', new Set([1])], ['a Date', new Date(NOW)], ['undefined', undefined], ['NaN', NaN], ['infinity', Infinity], ['minus zero', -0], ['a bigint', 1n],
      ['a gap', gap], ['an array with a name', named], ['bytes', new Uint8Array(2)], ['a function', () => 1], ['a symbol', Symbol('s')]]
    for (const [what, value] of lossy) {
      for (const [where, b] of [['app', { ...bundle(), app: { deep: [value] } }], ['state', { ...bundle(), state: { deep: { value } } }], ['log', { ...bundle(), log: [{ value }] }]] as const) {
        expect([what, where, bundleProblem(b) !== null]).toEqual([what, where, true])
        const q = pair(), s = await released(q)
        q.T.admit(s.id)
        expect([what, where, await q.T.pack(s.id, async () => b), q.T.send(s.id, now).outcome, q.T.shows()[s.id]]).toEqual([what, where, 'not-a-bundle', 'not-packed', 'prepared'])
      }
    }
    // what the phone's own copy already leaves out is no bundle as it is handed in; the copy is one, and it is the copy that arrives
    for (const [what, value, copy] of [['an instance', new Own(), { a: 1 }], ['a member under a symbol', { a: 1, [Symbol('s')]: 1 }, { a: 1 }], ['a hidden member', Object.defineProperty({ a: 1 }, 'h', { value: 1 }), { a: 1 }]] as const) {
      const q = pair(), s = await released(q)
      q.T.admit(s.id)
      expect([what, bundleProblem({ ...bundle(), app: value }) !== null, await q.T.pack(s.id, async () => ({ ...bundle(), app: value }))]).toEqual([what, true, 'packed'])
      await q.L.take((q.T.send(s.id, now) as { sealed: Sealed }).sealed, now); q.L.confirm()
      expect([what, q.L.bundle()]).toStrictEqual([what, { ...bundle(), app: copy }])
    }
    // a gap and a name in one array, which count like an array without either: no bundle, and nothing of it handed over
    const both: unknown[] & { extra?: number } = [1, 2, 3]; delete both[1]; both.extra = 1
    for (const b of [{ ...bundle(), app: both }, { ...bundle(), state: { deep: [both] } }]) {
      const q = pair(), s = await released(q)
      q.T.admit(s.id)
      expect([bundleProblem(b) !== null, await q.T.pack(s.id, async () => b), q.T.send(s.id, now).outcome, q.T.shows()[s.id]]).toEqual([true, 'not-a-bundle', 'not-packed', 'prepared'])
      // the attempt is open for another packing
      expect([await q.T.pack(s.id, async () => bundle()), q.T.send(s.id, now).outcome]).toEqual(['packed', 'sent'])
    }
    let deep: unknown = 1
    for (let i = 0; i < 5000; i++) deep = [deep]
    expect(bundleProblem({ ...bundle(), app: deep })).not.toBe(null)
    expect(bundleProblem({ ...bundle(), get app (): unknown { throw new Error('getter') } })).not.toBe(null)
  })
  test('a package the new device would not take for its size is not packed: the largest that fits is packed and taken as it was, one character more is too large and leaves the attempt to be packed again', async () => {
    // sealed content of n bytes travels as ceil((n + 16) * 4 / 3) characters; the bundle's text without `app` is measured
    const frame = JSON.stringify({ ...bundle(), app: '', id: 'x'.repeat(16) }).length
    const fits = Math.floor(PACKAGE_MAX * 3 / 4) - 16 - frame
    const p = pair(), r = await released(p)
    expect(r.id.length).toBe(16)
    p.T.admit(r.id)
    expect([await p.T.pack(r.id, async () => ({ ...bundle(), app: 'x'.repeat(fits + 1) })), p.T.send(r.id, now).outcome, p.T.shows()[r.id]]).toEqual(['too-large', 'not-packed', 'prepared'])
    expect(await p.T.pack(r.id, async () => ({ ...bundle(), app: 'x'.repeat(fits) }))).toBe('packed')
    const sealed = (p.T.send(r.id, now) as { sealed: Sealed }).sealed
    expect([sealed.ct.length, (await p.L.take(sealed, now)).outcome]).toEqual([PACKAGE_MAX, 'taken'])
    p.L.confirm()
    expect((p.L.bundle()!.app as string).length).toBe(fits)
  }, 120_000)
  test('an attempt forgotten and its code scanned again is a new attempt: a step that waited through that writes nothing into it', async () => {
    const p = pair(), r = await released(p)
    p.T.admit(r.id)
    let go: () => void = () => {}
    const packing = p.T.pack(r.id, () => new Promise<Bundle>((ok) => { go = () => ok(bundle()) }))
    p.T.forget(r.id)
    expect((await p.T.scan(r.text, now, true)).outcome).toBe('read')
    go()
    expect([await packing, p.T.shows()[r.id]]).toEqual(['unknown', 'scanned'])
    // and a report for the forgotten attempt restores nothing
    const q = pair(), s = await upTo(q)
    await q.L.take(s.sealed, now); q.L.confirm()
    const report = await q.L.report()
    q.T.forget(s.id)
    expect([await q.T.learn(report), q.T.shows()]).toEqual(['refused', {}])
  })
  test('the new device takes a package once: the same package again is `already`, before and after the confirmation, and writes nothing', async () => {
    const p = pair(), r = await upTo(p)
    expect((await p.L.take(r.sealed, now)).outcome).toBe('taken')
    const writes = p.lDisk.writes
    expect([(await p.L.take(r.sealed, now)).outcome, p.lDisk.writes]).toEqual(['already', writes])
    p.L.confirm()
    expect([(await p.L.take(r.sealed, now)).outcome, p.lDisk.writes]).toEqual(['already', writes + 1])
  })
  test('the steps of the phone in another order do nothing: not released before the device is bound, not admitted before the release, not packed before admitted, not sent before packed', async () => {
    const p = pair(), text = await shownBy(p.L)
    const id = (await p.T.scan(text, now, true)).id!
    expect([p.T.release(id, now), p.T.admit(id), await p.T.pack(id, async () => bundle()), p.T.send(id, now).outcome, p.T.shows()[id]]).toEqual(['not-bound', 'not-released', 'not-admitted', 'not-packed', 'scanned'])
    await p.T.bound((await p.L.hear(p.T.greet(id), now) as { answer: Bound }).answer, now)
    expect([p.T.admit(id), await p.T.pack(id, async () => bundle()), p.T.send(id, now).outcome]).toEqual(['not-released', 'not-admitted', 'not-packed'])
    p.T.release(id, now)
    expect([await p.T.pack(id, async () => bundle()), p.T.send(id, now).outcome]).toEqual(['not-admitted', 'not-packed'])
    expect([p.T.release('nobody', now), p.T.admit('nobody'), await p.T.pack('nobody', async () => bundle()), p.T.send('nobody', now).outcome, p.T.greet('nobody')]).toEqual(['unknown', 'unknown', 'unknown', 'unknown', null])
  })
  test('what is no bundle is not packed, and a reading that fails is an outcome: the attempt stays admitted', async () => {
    for (const [what, read] of [['not-a-bundle', async () => ({ ...bundle(), extra: 1 })], ['not-a-bundle', async () => ({ ...bundle(), applied: [1] })], ['not-a-bundle', async () => null], ['failed', async () => { throw new Error('store') }]] as const) {
      const p = pair(), r = await released(p)
      p.T.admit(r.id)
      expect([await p.T.pack(r.id, read as () => Promise<unknown>), p.T.send(r.id, now).outcome]).toEqual([what, 'not-packed'])
    }
    const b = bundle() as Record<string, unknown>
    for (const k of Object.keys(b)) { const { [k]: _gone, ...rest } = b; expect([k, bundleProblem(rest) !== null]).toEqual([k, true]) }
    expect(bundleProblem(b)).toBe(null)
  })
})

describe('pairing, the hand-over: time', () => {
  const LAST = at(NOW + CODE_LIFE_MS - 1), OVER = at(NOW + CODE_LIFE_MS)
  test('a code holds for two minutes: one millisecond before its end every step is taken, at its end none is', async () => {
    // the scan
    { const text = await shownBy(pair().L); expect([(await pair().T.scan(text, LAST, true)).outcome, (await pair().T.scan(text, OVER, true)).outcome]).toEqual(['read', 'expired']) }
    // the greeting, the answer and the release
    { const p = pair(), text = await shownBy(p.L), id = (await p.T.scan(text, now, true)).id!
      expect((await p.L.hear(p.T.greet(id), OVER)).outcome).toBe('expired')
      const heard = await p.L.hear(p.T.greet(id), LAST) as { outcome: string, answer: Bound }
      expect([heard.outcome, (await p.T.bound(heard.answer, OVER)).outcome, p.T.shows()[id]]).toEqual(['heard', 'expired', 'scanned'])
      expect([(await p.T.bound(heard.answer, LAST)).outcome, p.T.release(id, OVER), p.T.shows()[id], p.T.release(id, LAST)]).toEqual(['bound', 'expired', 'compare', 'released']) }
    // the sending: a package not yet sent stays; one that was sent may be sent again
    { const p = pair(), r = await released(p)
      p.T.admit(r.id); await p.T.pack(r.id, async () => bundle())
      expect([p.T.send(r.id, OVER).outcome, p.T.shows()[r.id], p.T.send(r.id, LAST).outcome, p.T.send(r.id, OVER).outcome]).toEqual(['not-sent', 'prepared', 'sent', 'sent']) }
    // the taking
    { const p = pair(), r = await upTo(p); expect([(await p.L.take(r.sealed, OVER)).outcome, p.L.stands().asks, (await p.L.take(r.sealed, LAST)).outcome]).toEqual(['expired', null, 'taken']) }
  })
  test('the clock is read where it is decided: a code that runs out while the package is being opened is not taken', async () => {
    const p = pair(), r = await upTo(p)
    let t = NOW
    const decrypt = globalThis.crypto.subtle.decrypt.bind(globalThis.crypto.subtle)
    vi.spyOn(globalThis.crypto.subtle, 'decrypt').mockImplementation(async (...args: Parameters<typeof decrypt>) => { const out = await decrypt(...args); t = NOW + CODE_LIFE_MS; return out })
    expect([(await p.L.take(r.sealed, () => t)).outcome, p.L.stands().asks, p.L.stands().code !== null]).toEqual(['expired', null, true])
  })
  test('a new code ends the one shown before: a package for the earlier code is not for this code', async () => {
    const p = pair(), r = await upTo(p)
    await shownBy(p.L, at(NOW + 1000))
    expect([(await p.L.take(r.sealed, at(NOW + 1000))).outcome, p.L.stands().bound]).toEqual(['not-for-this-code', false])
  })
  test('a code shown while a package is taken does not undo it: the device waits for the human', async () => {
    const p = pair(), r = await upTo(p)
    const [taken, shown] = await Promise.all([p.L.take(r.sealed, now), p.L.show(now)])
    // whichever came first: either the package stands and no code was shown, or the code was replaced and the package is not for it
    expect([[taken.outcome, shown.outcome], p.L.stands().asks !== null && p.L.stands().code !== null]).toEqual([taken.outcome === 'taken' ? ['taken', 'waits-for-the-human'] : ['no-code', 'shown'], false])
  })
})

describe('pairing, the hand-over: who can do what with a code', () => {
  test('a code read by a stranger opens nothing: the package of the phone is unreadable on any other device, also one made to show the same id and bound to the phone\'s key', async () => {
    const p = pair(), r = await upTo(p)
    const other = pair(), text = await shownBy(other.L)
    const disk = other.lDisk.read()
    disk.code!.id = r.id; disk.code!.bound = p.T.greet(r.id)!.key
    other.lDisk.write(disk)
    expect([(await other.L.take(r.sealed, now)).outcome, text === r.text]).toEqual(['unreadable', false])
  })
  test('who saw the code and the greeting cannot make a package the device takes: the device opens only under the key it is bound to, and the stranger does not hold that key', async () => {
    const p = pair(), r = await released(p)
    // the stranger's phone scans the same code, and seals what it likes to the key in it, for the same attempt
    const e = pair(), eid = (await e.T.scan(r.text, now, true)).id!
    const disk = e.tDisk.read()
    disk.attempts[eid]!.stage = 'admitted'
    e.tDisk.write(disk)
    await e.T.pack(eid, async () => bundle('c2VlZC1F', 'Ada'))
    const forged = (e.T.send(eid, now) as { sealed: Sealed }).sealed
    expect([forged.to, (await p.L.take(forged, now)).outcome, p.L.stands().asks]).toEqual([r.id, 'unreadable', null])
    // the phone's own package is still taken
    p.T.admit(r.id); await p.T.pack(r.id, async () => bundle())
    expect((await p.L.take((p.T.send(r.id, now) as { sealed: Sealed }).sealed, now)).outcome).toBe('taken')
  })
  test('a stranger\'s greeting that comes first: the device is bound to the stranger, the phone gets an answer for another key and shows no value, releases nothing and packs nothing', async () => {
    const p = pair(), e = pair(), text = await shownBy(p.L)
    const id = (await p.T.scan(text, now, true)).id!, eid = (await e.T.scan(text, now, true)).id!
    const first = await p.L.hear(e.T.greet(eid), now) as { outcome: string, answer: Bound }
    const mine = await p.L.hear(p.T.greet(id), now) as { outcome: string, answer: Bound }
    expect([first.outcome, mine.outcome, mine.answer.key]).toEqual(['heard', 'another', e.T.greet(eid)!.key])
    expect([(await p.T.bound(mine.answer, now)).outcome, await p.T.value(id), p.T.release(id, now), p.T.admit(id), await p.T.pack(id, async () => bundle()), p.T.shows()[id]]).toEqual(['another-phone', null, 'not-bound', 'not-released', 'not-admitted', 'scanned'])
    // the stranger's own package is taken; the device asks, with a value no phone of the person shows; declined, nothing of it stays
    await e.T.bound(first.answer, now); e.T.release(eid, now); e.T.admit(eid); await e.T.pack(eid, async () => bundle('c2VlZC1F', 'Eve'))
    expect((await p.L.take((e.T.send(eid, now) as { sealed: Sealed }).sealed, now)).outcome).toBe('taken')
    expect([(await p.L.asks())!.as, p.L.stands().active]).toEqual(['Eve', null])
    expect([p.L.decline(), p.L.stands()]).toEqual(['declined', { code: null, bound: false, asks: null, active: null, seed: null }])
    expect((await p.L.show(now)).outcome).toBe('shown')
  })
  test('a stranger who makes the device show the very six digits the phone would show gains nothing: the phone, not bound, shows none', async () => {
    const p = pair(), text = await shownBy(p.L), id = (await p.T.scan(text, now, true)).id!
    const would = await comparison(text, p.T.greet(id)!.key)
    // ground: a key whose value with this code is the phone's (any 32 bytes are a key)
    const digits = (key: string): string => { const h = createHash('sha256').update(`rltp pairing bench, value\n${text}\n${key}`).digest(); return String(((h[0]! << 16) | (h[1]! << 8) | h[2]!) % 1_000_000).padStart(6, '0').replace(/^(\d{3})/, '$1 ') }
    let ground = ''
    for (let i = 0; ground === '' && i < 30_000_000; i++) { const k = createHash('sha256').update(`try ${i}`).digest().toString('base64url'); if (digits(k) === would) ground = k }
    expect(ground).not.toBe('')
    const first = await p.L.hear({ to: id, key: ground }, now) as { outcome: string, answer: Bound }
    expect([first.outcome, await p.L.value()]).toEqual(['heard', would])
    const mine = await p.L.hear(p.T.greet(id), now) as { answer: Bound }
    expect([(await p.T.bound(mine.answer, now)).outcome, (await p.T.bound(first.answer, now)).outcome, await p.T.value(id), p.T.release(id, now)]).toEqual(['another-phone', 'another-phone', null, 'not-bound'])
  }, 120_000)
  test('the answer has to be the device\'s, for this attempt and this key: one signed by another device, one the device signed for another attempt, one whose key or signature was changed and one without a signature do not bind the phone', async () => {
    const p = pair(), other = pair(), text = await shownBy(p.L), id = (await p.T.scan(text, now, true)).id!
    const mine = p.T.greet(id)!.key
    const real = (await p.L.hear(p.T.greet(id), now) as { answer: Bound }).answer
    // another device signs the phone's key for this attempt's id
    const otherText = await shownBy(other.L), oid = readCodeText(otherText)!.id
    const foreign = (await other.L.hear({ to: oid, key: mine }, now) as { answer: Bound }).answer
    // this device's own key signs, for a given attempt id: only the id that is signed differs between the two
    const device = await globalThis.crypto.subtle.importKey('pkcs8', Buffer.from(p.lDisk.read().code!.device, 'base64url'), { name: 'Ed25519' }, false, ['sign'])
    const signedFor = async (of: string): Promise<string> => Buffer.from(await globalThis.crypto.subtle.sign({ name: 'Ed25519' }, device, new TextEncoder().encode(`rltp pairing bench, bound\n${of}\n${mine}`))).toString('base64url')
    const anotherKey = other.T.greet((await other.T.scan(text, now, true)).id!)!.key
    const bad: Array<[string, unknown]> = [['another device', { ...foreign, of: id }], ['another attempt', { of: id, key: mine, sig: await signedFor(oid) }], ['changed signature', { ...real, sig: real.sig.slice(0, -2) + (real.sig.endsWith('AA') ? 'BB' : 'AA') }],
      ['changed key', { ...real, key: anotherKey }], ['no signature', { of: id, key: real.key }], ['nothing', null]]
    for (const [what, answer] of bad) expect([what, (await p.T.bound(answer, now)).outcome, await p.T.value(id), p.T.shows()[id]]).toEqual([what, 'not-an-answer', null, 'scanned'])
    // the same signing, for this attempt's id, binds: as the device's own answer does
    expect([(await p.T.bound({ of: id, key: mine, sig: await signedFor(id) }, now)).outcome, (await p.T.bound(real, now)).outcome]).toEqual(['bound', 'bound'])
  })
  test('a package whose content was changed is unreadable, and one for another attempt is not for this code', async () => {
    for (const part of ['iv', 'ct'] as const) {
      const p = pair(), r = await upTo(p)
      const bytes = Buffer.from(r.sealed[part], 'base64url'); bytes[0]! ^= 1
      expect([part, (await p.L.take({ ...r.sealed, [part]: bytes.toString('base64url') }, now)).outcome, p.L.stands().asks]).toEqual([part, 'unreadable', null])
    }
    const p = pair(), r = await upTo(p)
    expect((await p.L.take({ ...r.sealed, to: 'another' }, now)).outcome).toBe('not-for-this-code')
  })
  test('a package before any greeting is not taken: the device is bound to no phone', async () => {
    const p = pair(), e = pair(), text = await shownBy(p.L), eid = (await e.T.scan(text, now, true)).id!
    const disk = e.tDisk.read()
    disk.attempts[eid]!.stage = 'admitted'
    e.tDisk.write(disk)
    await e.T.pack(eid, async () => bundle())
    expect([(await p.L.take((e.T.send(eid, now) as { sealed: Sealed }).sealed, now)).outcome, await p.L.value()]).toEqual(['not-bound', null])
  })
  test('words typed on the new device: a package with the same seed is taken, one with another seed is not, and the typed seed stays through a decline', async () => {
    const same = pair({ seed: 'c2VlZC1B' }), r = await upTo(same, bundle('c2VlZC1B'))
    expect((await same.L.take(r.sealed, now)).outcome).toBe('taken')
    expect([same.L.decline(), same.L.stands().seed]).toEqual(['declined', 'c2VlZC1B'])
    const other = pair({ seed: 'c2VlZC1Y' }), q = await upTo(other, bundle('c2VlZC1B'))
    expect([(await other.L.take(q.sealed, now)).outcome, other.L.stands()]).toMatchObject(['other-seed', { asks: null, seed: 'c2VlZC1Y', bound: true }])
  })
  test('the phone scans only as the main device and only freshly unlocked, and writes nothing otherwise; a code whose keys are no keys is no code; a device that is paired shows no code', async () => {
    const text = await shownBy(pair().L)
    const p = pair({ main: false })
    expect([(await p.T.scan(text, now, true)).outcome, p.tDisk.writes]).toEqual(['not-main', 0])
    const q = pair()
    expect([(await q.T.scan(text, now, false)).outcome, q.tDisk.writes, q.T.shows()]).toEqual(['locked', 0, {}])
    expect((await q.T.scan(text, now, true)).outcome).toBe('read')
    // well written, and its keys are not keys of 32 bytes
    const c = readCodeText(text)!
    const short = 'rltp-pair:' + Buffer.from(JSON.stringify([c.id, 'AAAA', c.device, c.expires])).toString('base64url')
    expect([readCodeText(short), (await pair().T.scan(short, now, true)).outcome]).toEqual([null, 'not-a-code'])
    // well written, of 32 bytes, and a key no key agrees with: no code at the scan, before anything is written; no greeting at the device
    for (const low of [new Uint8Array(32), Uint8Array.from({ length: 32 }, (_, i) => i === 0 ? 1 : 0)]) {
      const box = Buffer.from(low).toString('base64url')
      const weak = 'rltp-pair:' + Buffer.from(JSON.stringify([c.id, box, c.device, c.expires])).toString('base64url')
      const w = pair(), d = pair(), dText = await shownBy(d.L)
      expect([readCodeText(weak) !== null, (await w.T.scan(weak, now, true)).outcome, w.tDisk.writes, w.T.shows()]).toEqual([true, 'not-a-code', 0, {}])
      expect([(await d.L.hear({ to: readCodeText(dText)!.id, key: box }, now)).outcome, d.L.stands().bound, d.lDisk.writes]).toEqual(['not-a-greeting', false, 1])
    }
    const s = pair(), r = await upTo(s)
    await s.L.take(r.sealed, now)
    expect((await s.L.show(now)).outcome).toBe('waits-for-the-human')
    s.L.confirm()
    expect((await s.L.show(now)).outcome).toBe('active')
  })
  test('the report: only who opened the package can make it; a changed one, one for another attempt and none are refused; one that is right and comes before the package left is refused too', async () => {
    const p = pair(), r = await upTo(p)
    await p.L.take(r.sealed, now)
    expect(await p.L.report()).toBe(null)          // nothing confirmed, nothing to report
    p.L.confirm()
    const report = (await p.L.report())!
    for (const bad of [{ ...report, proof: report.proof.slice(0, -2) + (report.proof.endsWith('AA') ? 'BB' : 'AA') }, { ...report, of: 'another' }, { of: report.of }, null, 'report', 7]) expect(await p.T.learn(bad)).toBe('refused')
    expect(p.T.shows()[r.id]).toBe('handed over, outcome unknown')
    expect([await p.T.learn(report), await p.T.learn(report), p.T.shows()[r.id]]).toEqual(['confirmed', 'confirmed', 'confirmed on the new device'])
    // packed and not sent: the package reaches the device by another way, the device confirms and reports rightly
    const q = pair(), s = await released(q)
    q.T.admit(s.id); await q.T.pack(s.id, async () => bundle())
    await q.L.take(q.tDisk.read().attempts[s.id]!.sealed, now); q.L.confirm()
    const early = (await q.L.report())!
    expect([await q.T.learn(early), q.T.shows()[s.id]]).toEqual(['refused', 'prepared'])
    q.T.send(s.id, now)
    expect(await q.T.learn(early)).toBe('confirmed')
  })
})

describe('pairing, the hand-over: nothing handed in makes it throw', () => {
  const JUNK: unknown[] = [undefined, null, 0, -1, NaN, '', 'x', 'rltp-pair:', 'rltp-pair:!!!', 'rltp-pair:' + Buffer.from('{}').toString('base64url'), 'rltp-pair:' + Buffer.from('[1,2,3,4]').toString('base64url'),
    'rltp-pair:' + Buffer.from('["a","b","c","d"]').toString('base64url'), 'rltp-pair:' + Buffer.from('["a","b","c",1,2]').toString('base64url'), [], {}, { to: 1 }, { to: 'a', key: {} }, { to: '__proto__', key: 'a' },
    { to: 'a', iv: 'c', ct: 'd' }, { to: 'a', iv: '!', ct: 'd' }, 'rltp-pair:' + 'A'.repeat(2000), () => 1, Symbol('s'), new Date(), { get to () { throw new Error('getter') } }]
  test('twenty-five inputs that are no code, no greeting, no answer, no package and no report: every entry answers with an outcome and writes nothing', async () => {
    const p = pair(), r = await released(p)
    void r
    const q = pair()
    await shownBy(q.L)
    const writes = (): number[] => [p.tDisk.writes, p.lDisk.writes, q.tDisk.writes, q.lDisk.writes]
    const before = writes()
    expect(JUNK.length).toBe(25)
    for (const x of JUNK) {
      expect(readCodeText(x)).toBe(null)
      expect((await p.T.scan(x, now, true)).outcome).toBe('not-a-code')
      expect(['not-a-greeting', 'no-code']).toContain((await q.L.hear(x, now)).outcome)
      expect(['not-an-answer', 'unknown']).toContain((await p.T.bound(x, now)).outcome)
      expect(['not-a-package', 'not-for-this-code', 'not-bound', 'unreadable']).toContain((await q.L.take(x, now)).outcome)
      expect(await p.T.learn(x)).toBe('refused')
    }
    expect(writes()).toEqual(before)
  })
  test('a code is one text: the same four values written another way are no code', async () => {
    const text = await shownBy(pair().L), c = readCodeText(text)!
    const loose = 'rltp-pair:' + Buffer.from(JSON.stringify([c.id, c.box, c.device, c.expires], null, 1)).toString('base64url')
    expect([readCodeText(loose), (await pair().T.scan(loose, now, true)).outcome]).toEqual([null, 'not-a-code'])
  })
})
