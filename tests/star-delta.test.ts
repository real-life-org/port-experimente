// A star as base and supplement (src/lab/star-delta/COMPARE.md).
import { describe, expect, test } from 'vitest'
import { anchor, random, shuffled } from '../src/lab/star-pages/run'
import { ADDS, STEP, STRIKES, baseLength } from '../src/lab/star-delta/form'
import { agree, deliver, issue, meet, settle, sizeOf, start, tell } from '../src/lab/star-delta/run'

const pool = (n: number): string[] => Array.from({ length: n }, (_, i) => anchor(i))

describe('one device', () => {
  test('a list goes out as a base, a change as a supplement of one length, whatever it adds or strikes', async () => {
    const R = await start(), P = pool(40)
    for (const a of P.slice(0, 10)) R.device.admit(a)
    const first = await issue(R)
    expect(first.map((o) => o.kind)).toEqual(['base'])
    for (const o of first) expect((await deliver(R, o)).result).toBe('taken')
    expect(await agree(R, P)).toBe(true)
    const sizes = new Set<number>()
    for (const change of [() => R.device.admit(P[10]!), () => R.device.remove(P[3]!), () => { R.device.admit(P[11]!); R.device.remove(P[4]!); R.device.remove(P[5]!) }, () => R.device.admit(P[3]!)]) {
      change()
      const out = await issue(R)
      expect(out.map((o) => o.kind)).toEqual(['supplement'])
      sizes.add(sizeOf(out[0]!))
      expect((await deliver(R, out[0]!)).result).toBe('taken')
      expect(await agree(R, P)).toBe(true)
      expect(R.receiver.heads()).toEqual([out[0]!.id])
    }
    expect(sizes.size).toBe(1)
    expect(await issue(R)).toEqual([])
  }, 300_000)

  test('a difference that does not fit a supplement: a new base, and the old one is let go', async () => {
    const R = await start(), P = pool(ADDS + 12)
    for (const a of P.slice(0, 5)) R.device.admit(a)
    await settle(R)
    for (const a of P.slice(5, 5 + ADDS)) R.device.admit(a)
    expect((await issue(R)).map((o) => o.kind)).toEqual(['supplement'])
    R.device.admit(P[5 + ADDS]!)
    expect((await issue(R)).map((o) => o.kind)).toEqual(['base'])
    expect((await settle(R)).quiet).toBe(true)
    expect(await agree(R, P)).toBe(true)
    expect(R.receiver.basesKept()).toBe(1)
    // and as many strikes
    for (const a of P.slice(0, STRIKES)) R.device.remove(a)
    expect((await issue(R)).map((o) => o.kind)).toEqual(['supplement'])
    R.device.remove(P[STRIKES]!)
    expect((await issue(R)).map((o) => o.kind)).toEqual(['base'])
    expect((await settle(R)).quiet).toBe(true)
    expect(await agree(R, P)).toBe(true)
  }, 300_000)

  test('the base has room for the fillers a supplement strikes: the step is passed at STEP - STRIKES contacts', () => {
    expect([baseLength(0), baseLength(STEP - STRIKES), baseLength(STEP - STRIKES + 1), baseLength(2 * STEP - STRIKES)]).toEqual([STEP, STEP, 2 * STEP, 2 * STEP])
  }, 300_000)

  test('every order, with copies: the receiver ends at the list, and never shows what no version said', async () => {
    for (let seed = 1; seed <= 30; seed++) {
      const rnd = random(seed), R = await start(), P = pool(60)
      for (let step = 0; step < 40; step++) {
        const a = P[Math.floor(rnd() * P.length)]!
        if (R.device.view().includes(a)) R.device.remove(a); else R.device.admit(a)
        if (rnd() < 0.6) await issue(R)
        if (rnd() < 0.5) { for (const o of shuffled(R.bag, rnd).slice(0, 3)) await deliver(R, o); if (rnd() < 0.7) tell(R) }
      }
      const end = await settle(R, (b) => shuffled(b, rnd))
      expect([seed, end.quiet, await agree(R, P)]).toEqual([seed, true, true])
      expect(R.receiver.heads().length).toBe(1)
    }
  }, 300_000)

  test('a supplement whose base did not arrive waits and shows nothing; the base is sent again and it is taken', async () => {
    const R = await start(), P = pool(8)
    R.device.admit(P[0]!)
    const [base] = await issue(R)
    R.device.admit(P[1]!)
    const [supplement] = await issue(R)
    const t = await deliver(R, supplement!)
    expect([t.result, t.result !== 'failed' && t.report?.missing]).toEqual(['waiting', base!.id])
    expect(await R.receiver.shows(P)).toEqual([])
    R.bag = []
    expect(tell(R)).toBe(true)
    const out = await issue(R)
    expect(out.map((o) => o.id)).toEqual([base!.id])
    await deliver(R, out[0]!)
    expect(await agree(R, P)).toBe(true)
    expect(R.receiver.heads()).toEqual([supplement!.id])
  }, 300_000)

  test('a receiver back from a backup, a sender back from a backup: one more change anywhere and they agree', async () => {
    const R = await start(), P = pool(80)
    for (const a of P.slice(0, 6)) R.device.admit(a)
    await settle(R)
    const kept = R.receiver.backup(), mine = R.device.backup()
    for (const a of P.slice(6, 6 + ADDS + 3)) { R.device.admit(a); await settle(R) }
    R.device.remove(P[1]!); await settle(R)
    R.receiver.restore(kept); R.bag = []
    expect(await agree(R, P)).toBe(false)
    R.device.admit(P[70]!)
    expect((await settle(R, (b) => b, false)).quiet).toBe(true)
    expect(await agree(R, P)).toBe(true)
    // the sender back at its backup: what it stands at goes out once more and replaces what it forgot
    R.device.restore(mine); R.bag = []
    expect((await settle(R, (b) => b, false)).quiet).toBe(true)
    expect(await agree(R, P)).toBe(true)
    expect(R.receiver.heads().length).toBe(1)
  }, 300_000)
})

describe('two and three devices', () => {
  test('both send before they know of each other: the receiver holds both and shows what either knows', async () => {
    const R = await start(1, {}, 2), P = pool(10)
    for (const d of R.devices) for (const a of P.slice(0, 4)) d.admit(a)
    await settle(R, (b) => b, true, false)
    expect(R.receiver.heads().length).toBe(1)                     // the same state gave the same base on both
    R.devices[0]!.admit(P[5]!); R.devices[1]!.remove(P[1]!)
    for (const o of await issue(R)) expect((await deliver(R, o)).result).toBe('taken')
    expect(R.receiver.heads().length).toBe(2)
    expect(await R.receiver.shows(P)).toEqual([P[0], P[1], P[2], P[3], P[5]])
    expect((await settle(R)).quiet).toBe(true)
    expect(await R.receiver.shows(P)).toEqual([P[0], P[2], P[3], P[5]])
    expect(R.receiver.heads().length).toBe(1)
  }, 300_000)

  test('every order with two and three devices that meet now and then: at rest the receiver shows the list', async () => {
    for (let seed = 1; seed <= 24; seed++) {
      const rnd = random(seed), n = 2 + (seed % 2), R = await start(seed, {}, n), P = pool(50)
      for (let step = 0; step < 36; step++) {
        const d = R.devices[Math.floor(rnd() * n)]!, a = P[Math.floor(rnd() * P.length)]!
        if (d.view().includes(a)) d.remove(a); else d.admit(a)
        if (rnd() < 0.5) await issue(R, Math.floor(rnd() * n))
        if (rnd() < 0.25) meet(R)
        if (rnd() < 0.5) { for (const o of shuffled(R.bag, rnd).slice(0, 3)) await deliver(R, o); if (rnd() < 0.7) tell(R) }
      }
      const end = await settle(R, (b) => shuffled(b, rnd))
      expect([seed, end.quiet, await agree(R, P)]).toEqual([seed, true, true])
      expect([seed, R.receiver.heads().length]).toEqual([seed, 1])
    }
  }, 300_000)

  test('two devices each with a new base: the receiver holds both until one version replaces them', async () => {
    const R = await start(1, {}, 2), P = pool(2 * ADDS + 20)
    for (const d of R.devices) d.admit(P[0]!)
    await settle(R, (b) => b, true, false)
    for (const a of P.slice(1, ADDS + 2)) R.devices[0]!.admit(a)
    for (const a of P.slice(ADDS + 2, 2 * ADDS + 4)) R.devices[1]!.admit(a)
    const out = await issue(R)
    expect(out.map((o) => o.kind)).toEqual(['base', 'base'])
    for (const o of out) await deliver(R, o)
    expect(R.receiver.heads().length).toBe(2)
    expect(await agree(R, P, true)).toBe(true)
    expect((await settle(R)).quiet).toBe(true)
    expect([await agree(R, P), R.receiver.heads().length, R.receiver.basesKept()]).toEqual([true, 1, 1])
  }, 300_000)
})

describe('each rule, left out', () => {
  type Wrong = NonNullable<Parameters<typeof start>[1]>
  /** a supplement arrives before its base; what the receiver says goes back; one issue more */
  async function lateBase (wrong: Wrong): Promise<boolean> {
    const R = await start(1, wrong), P = pool(4)
    R.device.admit(P[0]!); const [base] = await issue(R)
    R.device.admit(P[1]!); const [supplement] = await issue(R)
    await deliver(R, supplement!)
    const early = await R.receiver.shows(P)
    R.bag = []; tell(R)
    for (const o of await issue(R)) await deliver(R, o)
    return early.length === 0 && base !== undefined && await agree(R, P)
  }
  /** changes one after the other, all delivered: one version held, the list shown */
  async function inOrder (wrong: Wrong): Promise<boolean> {
    const R = await start(1, wrong), P = pool(6)
    for (const step of [() => R.device.admit(P[0]!), () => R.device.admit(P[1]!), () => R.device.remove(P[0]!)]) { step(); for (const o of await issue(R)) await deliver(R, o) }
    return R.receiver.heads().length === 1 && await agree(R, P)
  }
  /** the receiver goes back to a backup, then one change */
  async function receiverBack (wrong: Wrong): Promise<boolean> {
    const R = await start(1, wrong), P = pool(8)
    R.device.admit(P[0]!); R.device.admit(P[1]!); await settle(R)
    R.device.admit(P[2]!); await settle(R)
    const kept = R.receiver.backup()
    R.device.remove(P[0]!); await settle(R)
    R.device.remove(P[2]!); await settle(R)
    R.receiver.restore(kept); R.bag = []
    R.device.admit(P[3]!)
    await settle(R, (b) => b, false)
    return R.receiver.heads().length === 1 && await agree(R, P)
  }
  /** the sender goes back to a backup */
  async function senderBack (wrong: Wrong): Promise<boolean> {
    const R = await start(1, wrong), P = pool(8)
    R.device.admit(P[0]!); await settle(R)
    const kept = R.device.backup()
    R.device.admit(P[1]!); await settle(R)
    R.device.restore(kept); R.bag = []
    await settle(R, (b) => b, false)
    return await agree(R, P)
  }
  /** every strike of a supplement names a value of its base */
  async function strikesInBase (wrong: Wrong): Promise<boolean> {
    const R = await start(1, wrong), P = pool(4)
    R.device.admit(P[0]!); R.device.admit(P[1]!)
    const [base] = await issue(R); await deliver(R, base!)
    const { checkVersion } = await import('../src/lab/star-delta/form'), { pairFor } = await import('../src/lab/star-pages/run'), { pair, xPriv } = await pairFor(1, 1)
    const b = await checkVersion(pair, xPriv, base!.envelope)
    R.device.remove(P[0]!)
    const [s] = await issue(R); await deliver(R, s!)
    return b.ok && 'blinded' in b.body && R.receiver.struck()[0]!.every((v) => (b.body as { blinded: string[] }).blinded.includes(v))
  }
  const CASES: [string, (w: Wrong) => Promise<boolean>, Wrong][] = [
    ['a supplement without its base is taken', lateBase, { receiver: { showsWaiting: true } }],
    ['the receiver never tells', lateBase, { receiver: { silent: true } }],
    ['a base the receiver misses is not sent again', lateBase, { sender: { noBaseAgain: true } }],
    ['a version replaces nothing', inOrder, { sender: { namesNothing: true } }],
    ['a version the receiver still holds is not named again', receiverBack, { sender: { noRepair: true } }],
    ['a restored device does not send again what it stands at', senderBack, { sender: { quietAfterRestore: true } }],
    ['the strikes that strike nothing lie outside the base', strikesInBase, { sender: { strikesOutside: true } }],
  ]
  test.each(CASES)('%s: the run that holds with the rule does not hold without it', async (_, run, wrong) => {
    expect([await run({}), await run(wrong)]).toEqual([true, false])
  }, 300_000)
})
