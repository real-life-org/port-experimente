// A star in pages of fixed size, two and three devices of the sender (src/lab/star-pages/DEVICES.md).
import { describe, expect, test } from 'vitest'
import type { ReceiverWrong } from '../src/lab/star-pages/receiver'
import { Device, type Outgoing, type SenderWrong } from '../src/lab/star-pages/sender'
import { agree, anchorsOn, deliver, issue, meet, random, seedOf, settle, shuffled, start, tell, type Run } from '../src/lab/star-pages/run'

type Wrong = { sender?: SenderWrong, receiver?: ReceiverWrong }
/** `n` devices that have met; page 010 holds `on` contacts and has arrived. `more`: further anchors on that page */
async function begun (n: number, on: number, wrong: Wrong = {}): Promise<{ R: Run, base: string[], more: string[], pool: string[] }> {
  const R = await start(1, wrong, n), pool = anchorsOn(R, '010', on + 8), base = pool.slice(0, on), more = pool.slice(on)
  for (const a of base) R.device.admit(a)
  meet(R)
  for (const o of await issue(R, 0)) await deliver(R, o)
  meet(R)
  R.bag.length = 0
  return { R, base, more, pool }
}
const heads010 = (R: Run): string[] => R.receiver.heads().filter((h) => h.page.startsWith('010')).map((h) => h.page).sort()

describe('two devices that have not met', () => {
  test('each admits a contact: the receiver shows what either knows, in both orders of arrival', async () => {
    for (const first of [0, 1]) {
      const { R, more, pool } = await begun(2, 20)
      R.devices[0]!.admit(more[0]!); R.devices[1]!.admit(more[1]!)
      const out = [...await issue(R, 0), ...await issue(R, 1)]
      expect(out.map((o) => o.page)).toEqual(['010', '010'])
      await deliver(R, out[first]!); await deliver(R, out[1 - first]!)
      expect(await agree(R, pool, true)).toBe(true)
      expect(heads010(R)).toEqual(['010', '010'])
      expect(R.told).toBe(1)
      // told of a version it does not know, a device with others waits: nothing changes until they have met
      expect(tell(R)).toBe(false)
      expect((await settle(R)).quiet).toBe(true)
      expect(await agree(R, pool)).toBe(true)
      expect(heads010(R)).toEqual(['010'])
    }
  })
  test('named limit: a device that is behind brings a removed contact back until one version replaces both', async () => {
    const { R, base, more, pool } = await begun(2, 20)
    R.devices[0]!.remove(base[0]!)
    for (const o of await issue(R, 0)) await deliver(R, o)
    expect(await R.receiver.shows(pool)).not.toContain(base[0]!)
    R.devices[1]!.admit(more[0]!)
    for (const o of await issue(R, 1)) await deliver(R, o)
    expect(await R.receiver.shows(pool)).toContain(base[0]!)
    expect((await settle(R)).quiet).toBe(true)
    expect(await R.receiver.shows(pool)).not.toContain(base[0]!)
    expect(await agree(R, pool)).toBe(true)
  })
  test('one splits a page, the other changes the page from before the split: after they met, both halves replace it', async () => {
    const { R, base, more, pool } = await begun(2, 32)
    R.devices[0]!.admit(more[0]!); R.devices[1]!.remove(base[0]!)
    const out = [...await issue(R, 0), ...await issue(R, 1)]
    expect(out.map((o) => o.page)).toEqual(['0100', '0101', '010'])
    for (const o of out) await deliver(R, o)
    expect(heads010(R)).toEqual(['010', '0100', '0101'])
    expect(await agree(R, pool, true)).toBe(true)
    expect(await R.receiver.shows(pool)).toContain(base[0]!)   // removed on one device, still on the halves of the other
    expect((await settle(R)).quiet).toBe(true)
    expect(heads010(R)).toEqual(['0100', '0101'])
    expect(await agree(R, pool)).toBe(true)
    expect(await R.receiver.shows(pool)).not.toContain(base[0]!)
    expect(R.unclean).toEqual([])
  })
})

describe('two devices that have met', () => {
  test('issue the same document for the same list, and the receiver takes the second as a copy', async () => {
    const { R, more } = await begun(2, 20)
    R.devices[0]!.admit(more[0]!)
    meet(R)
    const a = await issue(R, 0), b = await issue(R, 1)
    expect(a).toHaveLength(1)
    expect(b.map((o) => o.id)).toEqual(a.map((o) => o.id))
    expect((await deliver(R, a[0]!)).result).toBe('taken')
    expect((await deliver(R, b[0]!)).result).toBe('copy')
    expect(R.told).toBe(0)
  })
  test('a device that is behind meets the one that issued: neither issues anything, the page stands at the newer version', async () => {
    const { R, more, pool } = await begun(2, 20)
    R.devices[0]!.admit(more[0]!)
    for (const o of await issue(R, 0)) await deliver(R, o)
    R.devices[0]!.admit(more[1]!)
    for (const o of await issue(R, 0)) await deliver(R, o)
    meet(R)
    expect(await issue(R)).toEqual([])
    expect(await agree(R, pool)).toBe(true)
    expect(R.devices[1]!.view()).toContain(more[1]!)
  })
  test('falsified, the name of the device goes into the version: two documents for one list, and the receiver is told to the sender', async () => {
    const { R, more } = await begun(2, 20, { sender: { deviceTag: 'x' } })
    R.devices[0]!.admit(more[0]!)
    meet(R)
    const a = await issue(R, 0), b = await issue(R, 1)
    expect(b[0]!.id).not.toBe(a[0]!.id)
    await deliver(R, a[0]!); await deliver(R, b[0]!)
    expect(R.told).toBe(1)
  })
  /** the receiver is restored to an old version and the copies are gone; the first device changes the page and is told */
  async function toldToNameAgain (wrong: Wrong = {}): Promise<{ R: Run, pool: string[] }> {
    const { R, base, more, pool } = await begun(2, 20, wrong)
    const backup = R.receiver.backup()
    R.devices[0]!.remove(base[0]!)
    await settle(R)
    R.bag.length = 0
    R.receiver.restore(backup)
    R.devices[0]!.admit(more[0]!)
    for (const o of await issue(R, 0)) await deliver(R, o)
    return { R, pool }
  }
  test('what one was told to name again, the other names too', async () => {
    const { R, pool } = await toldToNameAgain()
    expect(tell(R)).toBe(true)                               // both hear it here; only the page of the first has moved
    meet(R)
    const a = await issue(R, 0), b = await issue(R, 1)
    expect(a).toHaveLength(1)
    expect(b.map((o) => o.id)).toEqual(a.map((o) => o.id))
    await deliver(R, a[0]!)
    expect(await agree(R, pool)).toBe(true)
  })
  test('falsified, a version the receiver still holds is not named again: the removed contact stays', async () => {
    const { R, pool } = await toldToNameAgain({ sender: { noRepair: true } })
    expect((await settle(R)).quiet).toBe(true)
    expect(await agree(R, pool)).toBe(false)
  })
})

describe('what flows in one direction only', () => {
  test('the first device learns what the second knows, the second nothing: the first replaces both versions, and the receiver ends at their list', async () => {
    const { R, more, pool } = await begun(2, 20)
    R.devices[0]!.admit(more[0]!); R.devices[1]!.admit(more[1]!)
    for (const o of [...await issue(R, 0), ...await issue(R, 1)]) await deliver(R, o)
    R.reports.length = 0
    R.devices[0]!.learn(R.devices[1]!)
    const joined = await issue(R, 0)
    expect(joined).toHaveLength(1)
    expect(await issue(R, 1)).toEqual([])
    await deliver(R, joined[0]!)
    expect(heads010(R)).toEqual(['010'])
    expect(await R.receiver.shows(pool)).toEqual(expect.arrayContaining([more[0]!, more[1]!]))
    // the second goes on from what it knows: its next version stands beside, until it has learned too
    R.devices[1]!.admit(more[2]!)
    for (const o of await issue(R, 1)) await deliver(R, o)
    expect(heads010(R)).toEqual(['010', '010'])
    expect(await agree(R, pool, true)).toBe(true)
    R.devices[1]!.learn(R.devices[0]!)
    for (const o of await issue(R, 1)) await deliver(R, o)
    expect(heads010(R)).toEqual(['010'])
    expect(await R.receiver.shows(pool)).toEqual(expect.arrayContaining([more[0]!, more[1]!, more[2]!]))
  })
})

describe('the list of two devices', () => {
  test('named limit of this bench: the list is joined by a count per anchor, not by what each removal had before it', async () => {
    // Both hold X. The first removes X, meets X again and removes X again; the second removes X and meets X again
    // without knowing of the first. By the rule decided for the library (a removal acts on what the device had
    // before it) the second's meeting stays. The count here gives the first the last word.
    const { R, base } = await begun(2, 20)
    const x = base[0]!, [a, b] = R.devices as [Device, Device]
    a.remove(x); a.admit(x); a.remove(x)
    b.remove(x); b.admit(x)
    meet(R)
    expect(a.view()).not.toContain(x)
    expect(b.view()).not.toContain(x)
  })
})

describe('a device restored from a backup beside another', () => {
  async function restored (alone: boolean): Promise<{ R: Run, pool: string[], more: string[] }> {
    const { R, more, pool } = await begun(2, 20)
    const backup = R.devices[1]!.backup()
    R.devices[0]!.admit(more[0]!); R.devices[0]!.admit(more[1]!)
    meet(R)
    for (const o of await issue(R, 0)) await deliver(R, o)
    R.bag.length = 0
    R.devices[1]!.restore(backup)
    R.devices[1]!.others = alone ? 0 : 1
    for (const o of await issue(R, 1)) await deliver(R, o)
    tell(R)
    for (const o of await issue(R, 1)) await deliver(R, o)
    return { R, pool, more }
  }
  test('it knows of the other: it waits, and the receiver keeps what the other sent', async () => {
    const { R, pool, more } = await restored(false)
    expect(await R.receiver.shows(pool)).toContain(more[0]!)
    expect((await settle(R)).quiet).toBe(true)
    expect(await agree(R, pool)).toBe(true)
    expect(R.devices[1]!.view()).toContain(more[0]!)
  })
  test('named limit: it believes it is the only one and replaces what the other sent, until they have met', async () => {
    const { R, pool, more } = await restored(true)
    expect(await R.receiver.shows(pool)).not.toContain(more[0]!)
    expect(await agree(R, pool, true)).toBe(false)
    R.devices[1]!.others = 1
    expect((await settle(R)).quiet).toBe(true)
    expect(await agree(R, pool)).toBe(true)
    expect(await R.receiver.shows(pool)).toContain(more[0]!)
  })
})

describe('a version no device remembers', () => {
  /** the first device issues a version and is restored before the second learns of it; both go on and meet */
  async function forgotten (): Promise<{ R: Run, pool: string[], late: Outgoing }> {
    const { R, more, pool } = await begun(2, 20)
    const [a, b] = R.devices as [Device, Device], backup = a.backup()
    a.admit(more[0]!)
    const late = (await issue(R, 0))[0]!
    a.restore(backup)
    for (const o of await issue(R, 0)) await deliver(R, o)
    b.admit(more[1]!)
    for (const o of await issue(R, 1)) await deliver(R, o)
    meet(R)
    return { R, pool, late }
  }
  test('it arrives late: one settling ends at one version and the list', async () => {
    const { R, pool } = await forgotten()
    const end = await settle(R)
    expect(end.quiet).toBe(true)
    expect(heads010(R)).toEqual(['010'])
    expect(await agree(R, pool)).toBe(true)
    expect(R.devices.map((d) => d.notes(R.to))).toEqual([[], []])
  })
  test('the note of it is part of a backup: devices restored from it, the same or fresh ones, end alike', async () => {
    for (const fresh of [false, true]) {
      const { R, pool, late } = await forgotten()
      await deliver(R, late)
      expect(tell(R)).toBe(false)
      expect(R.devices.map((d) => d.notes(R.to))).toEqual([[late.id], [late.id]])
      const backups = R.devices.map((d) => d.backup())
      if (fresh) { R.devices = R.devices.map((d) => { const n = new Device(seedOf(1), {}, { others: 1, name: d.name }); n.addPair(R.pair); return n }); R.device = R.devices[0]! }
      R.devices.forEach((d, i) => d.restore(backups[i]!))
      expect(R.devices.map((d) => d.notes(R.to)), 'fresh ' + fresh).toEqual([[late.id], [late.id]])
      R.bag.length = 0
      expect((await settle(R)).quiet).toBe(true)
      expect(heads010(R), 'fresh ' + fresh).toEqual(['010'])
      expect(await agree(R, pool), 'fresh ' + fresh).toBe(true)
    }
  })
})

describe('every order', () => {
  /** One page near its limit, six contacts that come and go on any device, devices meet in pairs or one learns from another, any envelope
   *  arrives at any time and again, receiver and first device backed up and restored. Then all meet and all arrives. */
  async function walk (seed: number, n: number, wrong: Wrong = {}, addsOnly = false): Promise<{ ok: boolean, why: string }> {
    const rnd = random(seed), { R, more, pool } = await begun(n, 27 + (seed % 5), wrong)
    let rb = R.receiver.backup(), db = R.devices[0]!.backup()
    const pick = <T>(xs: T[]): T => xs[Math.floor(rnd() * xs.length)]!, any = (): number => Math.floor(rnd() * n)
    for (let step = 0; step < 28; step++) {
      const r = rnd()
      if (r < 0.3) { const d = pick(R.devices), a = pick(more.slice(0, 6)); if (d.view().includes(a) && !addsOnly) d.remove(a); else d.admit(a) }
      else if (r < 0.5) await issue(R, any())
      else if (r < 0.75) { if (R.bag.length) await deliver(R, pick(R.bag)) }
      else if (r < 0.8) tell(R)
      else if (addsOnly) continue
      else if (r < 0.85) { const i = any(), j = any(); if (i !== j) Device.meet(R.devices[i]!, R.devices[j]!) }
      else if (r < 0.9) { const i = any(), j = any(); if (i !== j) R.devices[i]!.learn(R.devices[j]!) }    // one direction only
      else if (r < 0.925) rb = R.receiver.backup()
      else if (r < 0.95) R.receiver.restore(rb)
      else if (r < 0.975) db = R.devices[0]!.backup()
      else R.devices[0]!.restore(db)
    }
    const end = await settle(R, seed % 2 ? (b) => b : (b) => shuffled(b, rnd), true, !addsOnly)
    if (R.unclean.length) return { ok: false, why: 'held a version beside what replaces it' }
    if (!end.quiet) return { ok: false, why: 'never came to rest' }
    if (!addsOnly && new Set(R.devices.map((d) => d.view().join())).size !== 1) return { ok: false, why: 'the devices do not hold one list' }
    return (await agree(R, pool, addsOnly)) ? { ok: true, why: '' } : { ok: false, why: 'the receiver does not show the list' }
  }
  const SEEDS = Array.from({ length: 80 }, (_, i) => i + 1)
  test.each([2, 3])('%i devices: after they met and all arrived the receiver shows their list, and it never holds a version beside one that replaces it', async (n) => {
    for (const seed of SEEDS) expect(await walk(seed, n), 'seed ' + seed).toEqual({ ok: true, why: '' })
  }, 300_000)
  test.each([2, 3])('%i devices that only admit and never meet: the receiver shows what any of them knows', async (n) => {
    for (const seed of SEEDS.slice(0, 40)) expect(await walk(seed, n, {}, true), 'seed ' + seed).toEqual({ ok: true, why: '' })
  }, 300_000)
  test.each<[string, Wrong]>([
    ['a version names nothing it replaces', { sender: { namesNothing: true } }],
    ['the receiver never tells', { receiver: { silent: true } }],
  ])('falsified, %s: some order with two devices does not end at the list', async (_name, wrong) => {
    const failed: number[] = []
    for (const seed of SEEDS.slice(0, 40)) if (!(await walk(seed, 2, wrong)).ok) failed.push(seed)
    expect(failed.length).toBeGreaterThan(0)
  }, 300_000)
})
