// own-devices, the pairing: the hand-over by itself (own-devices/pairing.ts),
// apart from the rule and the runs. What a code, a greeting, a package and a
// report have to be for either device to act on them, and what stands on
// each device after every step.
import { describe, expect, test } from 'vitest'
import { CODE_LIFE_MS, Giver, Taker, comparison, giverDisk, readCodeText, takerDisk, type Bundle, type Sealed } from '../src/lab/own-devices/pairing'

const NOW = Date.parse('2026-12-11T10:00:00Z')
const bundle = (seed = 'c2VlZC1B', as = 'Ada'): Bundle => ({ seed, as, state: { contacts: ['Bea'] }, log: [{ id: 'T.login' }], applied: ['T.login'], app: { lines: 2 }, head: 'T.login' })
/** a phone and a new device, each over its own disk */
function pair (o: { seed?: string | null, main?: boolean } = {}): { T: Giver, L: Taker, tDisk: ReturnType<typeof giverDisk>, lDisk: ReturnType<typeof takerDisk> } {
  const tDisk = giverDisk(), lDisk = takerDisk(o.seed ?? null)
  return { T: new Giver(tDisk, { main: o.main ?? true }), L: new Taker(lDisk), tDisk, lDisk }
}
/** from the shown code to the package on its way */
async function upTo (p: ReturnType<typeof pair>, b = bundle(), now = NOW): Promise<{ id: string, sealed: Sealed, text: string }> {
  const shown = await p.L.show(now)
  if (shown.outcome !== 'shown') throw new Error(shown.outcome)
  const id = p.T.scan(shown.text, now, true).id!
  await p.L.hear((await p.T.greet(id))!.greeting, now)
  p.T.release(id, now); p.T.admit(id); await p.T.pack(id, async () => b)
  const sent = p.T.send(id, now)
  if (sent.outcome !== 'sent') throw new Error(sent.outcome)
  return { id, sealed: sent.sealed, text: shown.text }
}

describe('pairing, the hand-over: the whole way', () => {
  test('shown, scanned, greeted, released, admitted, packed, sent, taken, confirmed, reported: each device shows each stage, and the new device holds what the phone packed', async () => {
    const p = pair(), b = bundle()
    const shown = await p.L.show(NOW)
    expect(shown.outcome).toBe('shown')
    const text = (shown as { text: string }).text
    expect(p.L.stands()).toMatchObject({ heard: false, asks: null, active: null })
    const scan = p.T.scan(text, NOW, true)
    expect([scan.outcome, p.T.shows()[scan.id!]]).toEqual(['read', 'scanned'])
    const id = scan.id!, greeted = (await p.T.greet(id))!
    const heard = await p.L.hear(greeted.greeting, NOW)
    // one value on both devices, of six digits
    expect([heard.outcome, (heard as { value: string }).value, /^\d{3} \d{3}$/.test(greeted.value), await p.L.value()]).toEqual(['heard', greeted.value, true, greeted.value])
    expect([p.T.release(id, NOW), p.T.shows()[id]]).toEqual(['released', 'released'])
    expect([p.T.admit(id), p.T.shows()[id]]).toEqual(['noted', 'prepared'])
    expect([await p.T.pack(id, async () => b), p.T.shows()[id]]).toEqual(['packed', 'prepared'])
    const sent = p.T.send(id, NOW)
    expect([sent.outcome, p.T.shows()[id]]).toEqual(['sent', 'handed over, outcome unknown'])
    expect((await p.L.take((sent as { sealed: Sealed }).sealed, NOW)).outcome).toBe('taken')
    // the new device asks as whom, and holds nothing as its own yet
    expect([p.L.asks(), p.L.stands().active, p.L.bundle()]).toEqual(['Ada', null, null])
    const confirmed = p.L.confirm()
    expect([confirmed.outcome, p.L.stands().active, p.L.bundle()]).toEqual(['confirmed', 'Ada', b])
    expect([await p.T.learn(await p.L.report()), p.T.shows()[id]]).toEqual(['confirmed', 'confirmed on the new device'])
    // the device's key of the code is the one the phone names
    expect(p.T.deviceKey(id)).toBe(readCodeText(text)!.device)
  })
  test('what stands is written in one write per step: the phone six, the new device four (shown, heard, taken, confirmed)', async () => {
    const p = pair()
    await upTo(p)
    expect(p.tDisk.writes).toBe(5)   // read, released, admitted, packed, sent
    const before = p.lDisk.writes
    expect(before).toBe(2)           // shown, heard
    const q = pair(), r = await upTo(q)
    await q.L.take(r.sealed, NOW); q.L.confirm()
    expect(q.lDisk.writes).toBe(4)
    await q.T.learn(await q.L.report())
    expect(q.tDisk.writes).toBe(6)
  })
})

describe('pairing, the hand-over: one attempt, one package', () => {
  test('a code scanned twice is one attempt with one number; packing twice gives the package that stands, also when what would be packed changed; sending again sends it again', async () => {
    const p = pair(), shown = await p.L.show(NOW) as { text: string }
    const a = p.T.scan(shown.text, NOW, true), b = p.T.scan(shown.text, NOW, true)
    expect([a.id, Object.keys(p.T.shows()).length]).toEqual([b.id, 1])
    const id = a.id!, g1 = (await p.T.greet(id))!, g2 = (await p.T.greet(id))!
    expect(g1).toEqual(g2)
    await p.L.hear(g1.greeting, NOW); p.T.release(id, NOW); p.T.admit(id)
    await p.T.pack(id, async () => bundle('c2VlZC1B', 'Ada'))
    const first = p.T.send(id, NOW) as { sealed: Sealed }
    expect(await p.T.pack(id, async () => bundle('c2VlZC1B', 'Ada, later'))).toBe('packed')
    const again = p.T.send(id, NOW) as { sealed: Sealed }
    expect(again.sealed).toEqual(first.sealed)
    await p.L.take(again.sealed, NOW)
    expect(p.L.asks()).toBe('Ada')
  })
  test('the new device takes a package once: the same package again is `already`, before and after the confirmation, and writes nothing', async () => {
    const p = pair(), r = await upTo(p)
    expect((await p.L.take(r.sealed, NOW)).outcome).toBe('taken')
    const writes = p.lDisk.writes
    expect((await p.L.take(r.sealed, NOW)).outcome).toBe('already')
    p.L.confirm()
    expect([(await p.L.take(r.sealed, NOW)).outcome, p.lDisk.writes]).toEqual(['already', writes + 1])
  })
  test('the steps of the phone in another order do nothing: not admitted before the release, not packed before admitted, not sent before packed', async () => {
    const p = pair(), shown = await p.L.show(NOW) as { text: string }
    const id = p.T.scan(shown.text, NOW, true).id!
    expect([p.T.admit(id), await p.T.pack(id, async () => bundle()), p.T.send(id, NOW).outcome, p.T.shows()[id]]).toEqual(['not-released', 'not-admitted', 'not-packed', 'scanned'])
    p.T.release(id, NOW)
    expect([await p.T.pack(id, async () => bundle()), p.T.send(id, NOW).outcome]).toEqual(['not-admitted', 'not-packed'])
    expect([p.T.release('nobody', NOW), p.T.admit('nobody'), await p.T.pack('nobody', async () => bundle()), p.T.send('nobody', NOW).outcome, await p.T.greet('nobody')]).toEqual(['unknown', 'unknown', 'unknown', 'unknown', null])
  })
})

describe('pairing, the hand-over: time', () => {
  test('a code holds for two minutes: one millisecond before its end every step is taken, at its end none is', async () => {
    const LAST = NOW + CODE_LIFE_MS - 1, OVER = NOW + CODE_LIFE_MS
    // the scan
    { const p = pair(), s = await p.L.show(NOW) as { text: string }; expect([p.T.scan(s.text, LAST, true).outcome, pair().T.scan(s.text, OVER, true).outcome]).toEqual(['read', 'expired']) }
    // the greeting and the release
    { const p = pair(), s = await p.L.show(NOW) as { text: string }, id = p.T.scan(s.text, NOW, true).id!, g = (await p.T.greet(id))!.greeting
      expect([(await p.L.hear(g, OVER)).outcome, p.T.release(id, OVER), p.T.shows()[id]]).toEqual(['expired', 'expired', 'scanned'])
      expect([(await p.L.hear(g, LAST)).outcome, p.T.release(id, LAST)]).toEqual(['heard', 'released']) }
    // the sending: a package not yet sent stays; one that was sent may be sent again
    { const p = pair(), s = await p.L.show(NOW) as { text: string }, id = p.T.scan(s.text, NOW, true).id!
      await p.L.hear((await p.T.greet(id))!.greeting, NOW); p.T.release(id, NOW); p.T.admit(id); await p.T.pack(id, async () => bundle())
      expect([p.T.send(id, OVER).outcome, p.T.shows()[id]]).toEqual(['not-sent', 'prepared'])
      expect(p.T.send(id, LAST).outcome).toBe('sent')
      expect(p.T.send(id, OVER).outcome).toBe('sent') }
    // the taking
    { const p = pair(), r = await upTo(p); expect([(await p.L.take(r.sealed, OVER)).outcome, p.L.stands().asks]).toEqual(['expired', null]) }
    { const p = pair(), r = await upTo(p); expect((await p.L.take(r.sealed, LAST)).outcome).toBe('taken') }
  })
  test('a new code ends the one shown before: a package for the earlier code is not for this code', async () => {
    const p = pair(), r = await upTo(p)
    expect((await p.L.show(NOW + 1000)).outcome).toBe('shown')
    expect([(await p.L.take(r.sealed, NOW + 1000)).outcome, p.L.stands().heard]).toEqual(['not-for-this-code', false])
  })
})

describe('pairing, the hand-over: who can do what with a code', () => {
  test('a code read by a stranger opens nothing: a package sealed to it is unreadable on another device, also one that shows a code with the same id', async () => {
    const p = pair(), r = await upTo(p)
    // the stranger knows the code's text and builds a device around the same id
    const other = pair(), shown = await other.L.show(NOW) as { text: string }
    const disk = other.lDisk.read()
    disk.code!.id = r.id; disk.code!.heard = 'anything'
    other.lDisk.write(disk)
    expect([(await other.L.take(r.sealed, NOW)).outcome, shown.text === r.text]).toEqual(['unreadable', false])
  })
  test('a package that was changed is unreadable: any of its three parts, and its attempt', async () => {
    for (const part of ['epk', 'iv', 'ct'] as const) {
      const p = pair(), r = await upTo(p)
      const bytes = Buffer.from(r.sealed[part], 'base64url'); bytes[bytes.length - 1]! ^= 1
      expect([part, (await p.L.take({ ...r.sealed, [part]: bytes.toString('base64url') }, NOW)).outcome, p.L.stands().asks]).toEqual([part, 'unreadable', null])
    }
    const p = pair(), r = await upTo(p)
    expect((await p.L.take({ ...r.sealed, to: 'another' }, NOW)).outcome).toBe('not-for-this-code')
  })
  test('two phones scan one code: the new device shows the value of the phone it heard first and takes only that phone\'s package; the other phone\'s value is another one and its package is not taken', async () => {
    const p = pair(), other = pair()
    const shown = await p.L.show(NOW) as { text: string }
    const id = p.T.scan(shown.text, NOW, true).id!, eid = other.T.scan(shown.text, NOW, true).id!
    const mine = (await p.T.greet(id))!, theirs = (await other.T.greet(eid))!
    expect(mine.value).not.toBe(theirs.value)
    // the stranger's phone is heard first
    expect([(await p.L.hear(theirs.greeting, NOW)).outcome, (await p.L.hear(mine.greeting, NOW)).outcome, await p.L.value()]).toEqual(['heard', 'another', theirs.value])
    // the human sees two values that differ and does not release; if the phone packs all the same, its package is not taken
    p.T.release(id, NOW); p.T.admit(id); await p.T.pack(id, async () => bundle('c2VlZC1B', 'Ada'))
    expect((await p.L.take((p.T.send(id, NOW) as { sealed: Sealed }).sealed, NOW)).outcome).toBe('not-greeted')
    // the stranger's package is taken, and the device asks as whom: the human declines, and nothing of it stays
    other.T.release(eid, NOW); other.T.admit(eid); await other.T.pack(eid, async () => bundle('c2VlZC1F', 'Eve'))
    expect((await p.L.take((other.T.send(eid, NOW) as { sealed: Sealed }).sealed, NOW)).outcome).toBe('taken')
    expect([p.L.asks(), p.L.stands().active]).toEqual(['Eve', null])
    expect([p.L.decline(), p.L.stands()]).toEqual(['declined', { code: null, heard: false, asks: null, active: null, seed: null }])
    // and a new code can be shown
    expect((await p.L.show(NOW)).outcome).toBe('shown')
  })
  test('a package without the greeting is not taken: the device shows no value it could have been compared with', async () => {
    const p = pair(), shown = await p.L.show(NOW) as { text: string }
    const id = p.T.scan(shown.text, NOW, true).id!
    p.T.release(id, NOW); p.T.admit(id); await p.T.pack(id, async () => bundle())
    expect([(await p.L.take((p.T.send(id, NOW) as { sealed: Sealed }).sealed, NOW)).outcome, await p.L.value()]).toEqual(['not-greeted', null])
  })
  test('words typed on the new device: a package with the same seed is taken, one with another seed is not, and the typed seed stays through a decline', async () => {
    const same = pair({ seed: 'c2VlZC1B' }), r = await upTo(same, bundle('c2VlZC1B'))
    expect((await same.L.take(r.sealed, NOW)).outcome).toBe('taken')
    expect([same.L.decline(), same.L.stands().seed]).toEqual(['declined', 'c2VlZC1B'])
    const other = pair({ seed: 'c2VlZC1Y' }), q = await upTo(other, bundle('c2VlZC1B'))
    expect([(await other.L.take(q.sealed, NOW)).outcome, other.L.stands()]).toMatchObject(['other-seed', { asks: null, seed: 'c2VlZC1Y', heard: true }])
  })
  test('the phone scans only as the main device and only freshly unlocked; a device that is paired shows no code', async () => {
    const p = pair({ main: false }), shown = await p.L.show(NOW) as { text: string }
    expect(p.T.scan(shown.text, NOW, true).outcome).toBe('not-main')
    expect([pair().T.scan(shown.text, NOW, false).outcome, Object.keys(p.T.shows())]).toEqual(['locked', []])
    const q = pair(), r = await upTo(q)
    await q.L.take(r.sealed, NOW)
    expect((await q.L.show(NOW)).outcome).toBe('waits-for-the-human')
    q.L.confirm()
    expect((await q.L.show(NOW)).outcome).toBe('active')
  })
  test('the report: only who opened the package can make it; a report for another attempt, a changed one, one before the package left and no report at all are refused and change nothing', async () => {
    const p = pair(), r = await upTo(p)
    await p.L.take(r.sealed, NOW)
    expect(await p.L.report()).toBe(null)          // nothing confirmed, nothing to report
    p.L.confirm()
    const report = (await p.L.report())!
    for (const bad of [{ ...report, proof: report.proof.slice(0, -2) + 'AA' }, { ...report, of: 'another' }, { of: report.of }, null, 'report', 7]) expect(await p.T.learn(bad)).toBe('refused')
    expect(p.T.shows()[r.id]).toBe('handed over, outcome unknown')
    // a phone that packed and did not send holds the attempt as prepared, whatever arrives
    const q = pair(), s = await q.L.show(NOW) as { text: string }, id = q.T.scan(s.text, NOW, true).id!
    await q.L.hear((await q.T.greet(id))!.greeting, NOW); q.T.release(id, NOW); q.T.admit(id); await q.T.pack(id, async () => bundle())
    expect([await q.T.learn({ of: id, proof: report.proof }), q.T.shows()[id]]).toEqual(['refused', 'prepared'])
    expect([await p.T.learn(report), await p.T.learn(report), p.T.shows()[r.id]]).toEqual(['confirmed', 'confirmed', 'confirmed on the new device'])
  })
})

describe('pairing, the hand-over: nothing handed in makes it throw', () => {
  const JUNK: unknown[] = [undefined, null, 0, -1, NaN, '', 'x', 'rltp-pair:', 'rltp-pair:!!!', 'rltp-pair:' + Buffer.from('{}').toString('base64url'), 'rltp-pair:' + Buffer.from('[1,2,3,4]').toString('base64url'),
    'rltp-pair:' + Buffer.from('["a","b","c","d"]').toString('base64url'), 'rltp-pair:' + Buffer.from('["a","b","c",1,2]').toString('base64url'), [], {}, { to: 1 }, { to: 'a', nonce: {} }, { to: '__proto__', nonce: 'a' },
    { to: 'a', epk: 'b', iv: 'c', ct: 'd' }, { to: 'a', epk: '!', iv: 'c', ct: 'd' }, 'rltp-pair:' + 'A'.repeat(2000), () => 1, Symbol('s'), new Date(), { get to () { throw new Error('getter') } }]
  test('twenty-five inputs that are no code, no greeting, no package and no report: every entry answers with an outcome and writes nothing', async () => {
    const p = pair()
    await p.L.show(NOW)
    const [tw, lw] = [p.tDisk.writes, p.lDisk.writes]
    expect(JUNK.length).toBe(25)
    for (const x of JUNK) {
      expect(readCodeText(x)).toBe(null)
      expect(p.T.scan(x, NOW, true).outcome).toBe('not-a-code')
      expect(['not-a-greeting', 'no-code']).toContain((await p.L.hear(x, NOW)).outcome)
      expect(['not-a-package', 'not-for-this-code', 'unreadable']).toContain((await p.L.take(x, NOW)).outcome)
      expect(await p.T.learn(x)).toBe('refused')
    }
    expect([p.tDisk.writes, p.lDisk.writes]).toEqual([tw, lw])
  })
  test('a code is one text: the same four values written another way are no code', async () => {
    const p = pair(), shown = await p.L.show(NOW) as { text: string }
    const c = readCodeText(shown.text)!
    const loose = 'rltp-pair:' + Buffer.from(JSON.stringify([c.id, c.box, c.device, c.expires], null, 1)).toString('base64url')
    expect([readCodeText(loose), p.T.scan(loose, NOW, true).outcome]).toEqual([null, 'not-a-code'])
    // and the value follows from the text that was shown
    expect(await comparison(shown.text, 'n')).not.toBe(await comparison(shown.text, 'm'))
  })
})
