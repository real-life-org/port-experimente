// A star in pages of fixed size, one sender device and one receiver (src/lab/star-pages/PAGES.md).
import { describe, expect, test } from 'vitest'
import { seal } from 'rltp-recognition'
import { blind, buildVersion, documentOf, ownOf, type Pair } from '../src/lab/star-pages/form'
import type { ReceiverWrong } from '../src/lab/star-pages/receiver'
import { Device, type Outgoing, type SenderWrong } from '../src/lab/star-pages/sender'
import { agree, anchor, anchorsOn, deliver, issue, random, receiverFor, seedOf, settle, shuffled, sizeOf, start, tell, type Run } from '../src/lab/star-pages/run'

type Wrong = { sender?: SenderWrong, receiver?: ReceiverWrong }
const all = (n: number, from = 0): string[] => Array.from({ length: n }, (_, i) => anchor(from + i))
/** ten contacts, first delivery arrived */
async function begun (wrong: Wrong = {}, contacts = 10): Promise<{ R: Run, pool: string[], first: Outgoing[] }> {
  const R = await start(1, wrong), pool = all(contacts)
  for (const a of pool) R.device.admit(a)
  const first = await issue(R)
  for (const o of first) await deliver(R, o)
  R.bag.length = 0
  return { R, pool, first }
}
/** page 010 holds exactly `n` contacts and has arrived; `more`: further anchors that lie on it */
async function onOnePage (n: number, wrong: Wrong = {}): Promise<{ R: Run, base: string[], more: string[], pool: string[] }> {
  const R = await start(1, wrong), on = anchorsOn(R, '010', n + 8), base = on.slice(0, n), more = on.slice(n)
  for (const a of base) R.device.admit(a)
  for (const o of await issue(R)) await deliver(R, o)
  R.bag.length = 0
  return { R, base, more, pool: on }
}

describe('what travels', () => {
  test('a new contact gets eight documents of one length and finds exactly the contacts it knows', async () => {
    const { R, pool, first } = await begun()
    expect(first.map((o) => o.page)).toEqual(['000', '001', '010', '011', '100', '101', '110', '111'])
    expect(new Set(first.map(sizeOf)).size).toBe(1)
    expect(await agree(R, [...pool, ...all(20, 500)])).toBe(true)
    expect(R.told).toBe(0)
  })
  test('admitting and removing a contact each send one page, of the same length as every other', async () => {
    const { R, pool, first } = await begun()
    const size = sizeOf(first[0]!), sent: Outgoing[] = []
    R.device.admit(anchor(77))
    sent.push(...await issue(R))
    expect(sent.map((o) => o.page)).toEqual([R.device.pageOf(R.to, anchor(77))])
    R.device.remove(pool[3]!)
    const second = await issue(R)
    expect(second.map((o) => o.page)).toEqual([R.device.pageOf(R.to, pool[3]!)])
    sent.push(...second)
    expect(sent.map(sizeOf)).toEqual([size, size])
    for (const o of sent) expect((await deliver(R, o)).result).toBe('taken')
    expect(await agree(R, [...pool, anchor(77)])).toBe(true)
    expect(R.told).toBe(0)
    expect(await issue(R)).toEqual([])
  })
  test('a page that returns to an earlier list is a new version, and the receiver ends at it', async () => {
    const { R, pool, first } = await begun()
    R.device.admit(anchor(77)); const a = await issue(R)
    R.device.remove(anchor(77)); const b = await issue(R)
    expect(b).toHaveLength(1)
    expect(first.map((o) => o.id)).not.toContain(b[0]!.id)
    for (const o of [...a, ...b]) await deliver(R, o)
    expect(await agree(R, [...pool, anchor(77)])).toBe(true)
  })
  test('the same state gives the same documents on a second device of the same seed; the sealed bytes differ', async () => {
    const { R, pool, first } = await begun()
    const twin = new Device(seedOf(1))
    twin.addPair(R.pair)
    for (const a of [...pool].reverse()) twin.admit(a)
    const again = await twin.issue(R.to)
    expect(again.map((o) => o.id)).toEqual(first.map((o) => o.id))
    expect((await R.receiver.take(again[2]!.envelope)).result).toBe('copy')
    expect(JSON.stringify(again[2]!.envelope) === JSON.stringify(first[2]!.envelope)).toBe(false)   // `seal` draws a fresh key
    const other = new Device(seedOf(2))
    other.addPair(R.pair)
    for (const a of pool) other.admit(a)
    expect((await other.issue(R.to)).map((o) => o.id).filter((id) => first.some((o) => o.id === id))).toEqual([])
  })
})

describe('a page that runs over', () => {
  test('is sent as its two halves; it counts until both are there and is gone after', async () => {
    const { R, base, more, pool } = await onOnePage(32)
    const old = R.receiver.heads().find((h) => h.page === '010')!.id
    R.device.admit(more[0]!)
    const halves = await issue(R)
    expect(halves.map((o) => o.page)).toEqual(['0100', '0101'])
    expect(R.device.pages(R.to)).toHaveLength(9)
    await deliver(R, halves[1]!)
    expect(R.receiver.heads().map((h) => h.id)).toContain(old)
    expect((await R.receiver.shows(pool)).filter((a) => base.includes(a))).toEqual([...base].sort())
    expect(R.told).toBe(0)
    await deliver(R, halves[0]!)
    expect(R.receiver.heads().map((h) => h.id)).not.toContain(old)
    expect(R.receiver.heads()).toHaveLength(9)
    expect(await agree(R, pool)).toBe(true)
    expect(R.told).toBe(0)
    expect(R.unclean).toEqual([])
  })
  test('falsified, the page goes at its first half: the receiver loses contacts on the way', async () => {
    const { R, base, more, pool } = await onOnePage(32, { receiver: { firstHalf: true } })
    R.device.admit(more[0]!)
    const halves = await issue(R)
    await deliver(R, halves[1]!)
    expect((await R.receiver.shows(pool)).filter((a) => base.includes(a)).length).toBeLessThan(32)
  })
  test('halves and the page before them in every order end at the list', async () => {
    for (const order of [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]]) {
      const R = await start(1), on = anchorsOn(R, '010', 33)
      for (const a of on.slice(0, 32)) R.device.admit(a)
      const page = (await issue(R)).filter((o) => o.page === '010')
      R.device.admit(on[32]!)
      const three = [...page, ...await issue(R)]
      expect(three.map((o) => o.page)).toEqual(['010', '0100', '0101'])
      for (const i of order) await deliver(R, three[i]!)
      expect(await agree(R, on), 'order ' + order.join()).toBe(true)
      expect(R.receiver.heads().map((h) => h.page), 'order ' + order.join()).toEqual(['0100', '0101'])
      expect(R.unclean).toEqual([])
    }
  })
  test('a page name of another length does not change the length of the document', async () => {
    const { R, more } = await onOnePage(32)
    R.device.admit(more[0]!)
    const halves = await issue(R)
    R.device.admit(anchorsOn(R, '000', 1, 900_000)[0]!)                   // a contact on a page that was never split
    const plain = (await issue(R)).find((o) => o.page.length === 3)
    expect(plain).toBeDefined()
    expect(sizeOf(halves[0]!)).toBe(sizeOf(plain!))
  })
})

describe('after a restore', () => {
  test('the receiver is restored and the copies are gone: it stays behind until the page changes, then one more version brings it level', async () => {
    const { R, base, more, pool } = await onOnePage(20)
    const backup = R.receiver.backup()
    R.device.remove(base[0]!); R.device.admit(more[0]!)
    await settle(R)
    R.device.admit(more[1]!)
    await settle(R)
    R.bag.length = 0
    R.receiver.restore(backup)
    expect((await settle(R)).quiet).toBe(true)
    expect(await agree(R, pool)).toBe(false)                 // named limit: nothing travels, nothing tells
    R.device.admit(more[2]!)
    expect((await settle(R)).quiet).toBe(true)
    expect(await agree(R, pool)).toBe(true)
    expect(R.moved).toBe(1)
    expect(R.unclean).toEqual([])
  })
  test('falsified, a version the receiver still holds is not named again: the removed contact stays', async () => {
    const { R, base, more, pool } = await onOnePage(20, { sender: { noRepair: true } })
    const backup = R.receiver.backup()
    R.device.remove(base[0]!)
    await settle(R)
    R.bag.length = 0
    R.receiver.restore(backup)
    R.device.admit(more[2]!)
    await settle(R)
    expect(await R.receiver.shows(pool)).toContain(base[0]!)
    expect(await agree(R, pool)).toBe(false)
  })
  test('the receiver is restored to before a split: a change in one half brings both halves level', async () => {
    const { R, base, more, pool } = await onOnePage(32)
    const backup = R.receiver.backup()
    R.device.admit(more[0]!)
    await settle(R)
    R.device.remove(base[0]!); R.device.remove(base[1]!)
    await settle(R)
    expect(R.device.pages(R.to)).toHaveLength(9)
    R.bag.length = 0
    R.receiver.restore(backup)
    R.device.admit(more[1]!)
    expect((await settle(R)).quiet).toBe(true)
    expect(await agree(R, pool)).toBe(true)
    expect(R.receiver.heads().map((h) => h.page).filter((p) => p.startsWith('010'))).toEqual(['0100', '0101'])
    expect(R.unclean).toEqual([])
  })
  test('the sender is restored: it sends again what it stands at, learns what the receiver holds and replaces it; every envelope arrives once', async () => {
    for (const split of [false, true]) {
      const { R, base, more, pool } = await onOnePage(split ? 32 : 20)
      const backup = R.device.backup()
      R.device.admit(more[0]!)
      await settle(R, undefined, false)
      R.device.remove(base[0]!)
      await settle(R, undefined, false)
      expect(R.device.pages(R.to), 'split ' + split).toHaveLength(split ? 9 : 8)
      expect(R.bag).toEqual([])
      R.device.restore(backup)
      expect(R.device.pages(R.to)).toHaveLength(8)
      expect((await settle(R, undefined, false)).quiet).toBe(true)
      expect(await agree(R, pool), 'split ' + split).toBe(true)
      expect(await R.receiver.shows(pool)).toContain(base[0]!)
      expect(R.receiver.heads()).toHaveLength(8)
      expect(R.unclean).toEqual([])
    }
  })
  test('the sender is restored while one half of a split is still on its way; every envelope arrives once', async () => {
    const { R, more, pool } = await onOnePage(32)
    const backup = R.device.backup()
    R.device.admit(more[0]!)
    const [left, right] = await issue(R)
    await deliver(R, left!)
    R.bag.length = 0
    R.device.restore(backup)
    for (const o of await issue(R)) await deliver(R, o)        // the page from before the split is still held: a copy
    await deliver(R, right!)                                    // the half that was on its way
    R.bag.length = 0
    expect((await settle(R, undefined, false)).quiet).toBe(true)
    expect(await agree(R, pool)).toBe(true)
    expect(await R.receiver.shows(pool)).not.toContain(more[0]!)
    expect(R.unclean).toEqual([])
  })
  test('the receiver is restored to between the two halves and the copies are gone: a change in the half it has brings the other level too', async () => {
    const { R, base, more, pool } = await onOnePage(32)
    R.device.admit(more[0]!)
    const [left, right] = await issue(R)
    await deliver(R, left!)
    const backup = R.receiver.backup()
    await deliver(R, right!)
    R.bag.length = 0
    R.receiver.restore(backup)
    const gone = base.find((a) => R.device.pageOf(R.to, a) === '0100')!
    R.device.remove(gone)
    expect((await settle(R, undefined, false)).quiet).toBe(true)
    expect(await R.receiver.shows(pool)).not.toContain(gone)
    expect(await agree(R, pool)).toBe(true)
    expect(R.receiver.heads().map((h) => h.page).filter((p) => p.startsWith('010'))).toEqual(['0100', '0101'])
    expect(R.unclean).toEqual([])
  })
  test('falsified, a restored sender stays quiet: the receiver keeps what the sender has forgotten', async () => {
    const { R, base, more, pool } = await onOnePage(20, { sender: { quietAfterRestore: true } })
    const backup = R.device.backup()
    R.device.admit(more[0]!); R.device.remove(base[0]!)
    await settle(R)
    R.bag.length = 0
    R.device.restore(backup)
    expect((await settle(R)).quiet).toBe(true)
    expect(await agree(R, pool)).toBe(false)
  })
})

describe('more versions to replace than a version has places for', () => {
  /** a receiver that has lost what it remembered takes six old versions of one page as if nobody had replaced them */
  async function sixBeside (): Promise<{ R: Run, pool: string[], chain: Outgoing[] }> {
    const { R, more, pool } = await onOnePage(20, { receiver: { forgets: true } })
    const old: Outgoing[] = []
    for (let i = 0; i < 6; i++) { R.device.admit(more[i]!); old.push(...await issue(R)) }
    for (const o of [...old].reverse()) await deliver(R, o)
    expect(R.receiver.heads().filter((h) => h.page === '010')).toHaveLength(6)
    expect(tell(R)).toBe(true)
    return { R, pool, chain: await issue(R) }
  }
  test('a second version follows that replaces the first and the rest; all are of one length', async () => {
    const { R, pool, chain } = await sixBeside()
    expect(chain.map((o) => o.page)).toEqual(['010', '010'])
    expect(new Set([...R.bag, ...chain].map(sizeOf)).size).toBe(1)
    for (const o of chain) await deliver(R, o)
    expect(R.receiver.heads().filter((h) => h.page === '010').map((h) => h.id)).toEqual([chain[1]!.id])
    expect(await agree(R, pool)).toBe(true)
  })
  test('the two arrive the other way round at a receiver that remembers: it ends at the second alone', async () => {
    const { R, pool, chain } = await sixBeside()
    const { receiver } = await receiverFor(1, 1)
    for (const o of [chain[1]!, chain[0]!, ...R.bag]) await receiver.take(o.envelope)
    expect(receiver.heads().filter((h) => h.page === '010').map((h) => h.id)).toEqual([chain[1]!.id])
    expect(receiver.unclean()).toEqual([])
    expect((await receiver.shows(pool)).join()).toBe(R.device.view(R.to).join())
  })
})

describe('every order', () => {
  /** One page near its limit, six contacts that come and go, both sides backed up and restored, every envelope
   *  deliverable at any time and more than once. After it everything arrives, oldest first or shuffled. */
  async function walk (seed: number, wrong: Wrong = {}): Promise<{ ok: boolean, why: string }> {
    const rnd = random(seed), { R, more, pool } = await onOnePage(28 + (seed % 4), wrong)
    let rb = R.receiver.backup(), db = R.device.backup()
    const pick = <T>(xs: T[]): T => xs[Math.floor(rnd() * xs.length)]!
    for (let step = 0; step < 24; step++) {
      const r = rnd()
      if (r < 0.3) { const a = pick(more.slice(0, 6)); if (R.device.view().includes(a)) R.device.remove(a); else R.device.admit(a) }
      else if (r < 0.5) await issue(R)
      else if (r < 0.8) { if (R.bag.length) await deliver(R, pick(R.bag)) }
      else if (r < 0.86) tell(R)
      else if (r < 0.89) rb = R.receiver.backup()
      else if (r < 0.92) R.receiver.restore(rb)
      else if (r < 0.95) db = R.device.backup()
      else R.device.restore(db)
    }
    const end = await settle(R, seed % 2 ? (b) => b : (b) => shuffled(b, rnd))
    if (R.unclean.length) return { ok: false, why: 'held a version beside what replaces it' }
    if (!end.quiet) return { ok: false, why: 'never came to rest' }
    return (await agree(R, pool)) ? { ok: true, why: '' } : { ok: false, why: 'the receiver does not show the list' }
  }
  const SEEDS = Array.from({ length: 120 }, (_, i) => i + 1)
  test('ends with the receiver showing the sender\'s list, and it never holds a version beside one that replaces it', async () => {
    for (const seed of SEEDS) expect(await walk(seed), 'seed ' + seed).toEqual({ ok: true, why: '' })
  }, 240_000)
  test.each<[string, Wrong]>([
    ['a version names nothing it replaces', { sender: { namesNothing: true } }],
    ['the receiver forgets what was replaced', { receiver: { forgets: true } }],
    ['the receiver never tells', { receiver: { silent: true } }],
  ])('falsified, %s: some order does not end at the list', async (_name, wrong) => {
    const failed: number[] = []
    for (const seed of SEEDS.slice(0, 40)) if (!(await walk(seed, wrong)).ok) failed.push(seed)
    expect(failed.length).toBeGreaterThan(0)
  }, 240_000)
  test('nothing is restored and every envelope arrives exactly once, in any order: the receiver ends at the list', async () => {
    for (const seed of SEEDS.slice(0, 60)) {
      const rnd = random(seed), { R, more, pool } = await onOnePage(29 + (seed % 4))
      for (let step = 0; step < 24; step++) {
        const r = rnd()
        if (r < 0.4) { const a = more[Math.floor(rnd() * 6)]!; if (R.device.view().includes(a)) R.device.remove(a); else R.device.admit(a) }
        else if (r < 0.65) await issue(R)
        else if (r < 0.9) { if (R.bag.length) await deliver(R, R.bag.splice(Math.floor(rnd() * R.bag.length), 1)[0]!) }
        else tell(R)
      }
      const end = await settle(R, (b) => shuffled(b, rnd), false)
      expect(end.quiet, 'seed ' + seed).toBe(true)
      expect(await agree(R, pool), 'seed ' + seed).toBe(true)
      expect(R.unclean).toEqual([])
    }
  }, 240_000)
  test('one device, nothing lost, in order: the sender is never told anything', async () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const rnd = random(seed), { R, more, pool } = await onOnePage(30)
      for (let step = 0; step < 20; step++) {
        const a = more[Math.floor(rnd() * 6)]!
        if (R.device.view().includes(a)) R.device.remove(a); else R.device.admit(a)
        if (rnd() < 0.6) for (const o of await issue(R)) await deliver(R, o)
      }
      for (const o of await issue(R)) await deliver(R, o)
      expect(R.told, 'seed ' + seed).toBe(0)
      expect(await agree(R, pool)).toBe(true)
    }
  })
})

describe('more contacts on one place than a page holds', () => {
  test('named limit: with 33 contacts on the same 16 bits nothing is sent and nothing changes; with 32 the page is sent', async () => {
    const { pair, receiver } = await receiverFor(1, 1)
    const device = new Device(seedOf(1), {}, { place: () => '0101010101010101' })
    device.addPair(pair)
    for (let i = 0; i < 33; i++) device.admit(anchor(i))
    await expect(device.issue(pair.recipient)).rejects.toThrow('more contacts on one place than a page holds')
    expect(device.pages(pair.recipient)).toHaveLength(8)
    device.remove(anchor(32))
    const out = await device.issue(pair.recipient)
    expect(out).toHaveLength(8)
    for (const o of out) expect((await receiver.take(o.envelope)).result).toBe('taken')
    expect(await receiver.shows(Array.from({ length: 33 }, (_, i) => anchor(i)))).toHaveLength(32)
  })
})

describe('what can be read', () => {
  test('the receiver cannot tell a filler from a contact it does not know; falsified, fillers from the pair\'s secret: it counts them', async () => {
    const fillers = (k: Uint8Array, i: number): Promise<string> => blind(k, 'fill/' + i)
    const { R } = await begun()
    expect(await R.receiver.countsAs(fillers)).toBe(0)
    const { R: F } = await begun({ sender: { fillFromPair: true } })
    expect(await F.receiver.countsAs(fillers)).toBe(8 * 32 - 10)
  })
  test('two contacts find a common contact on different pages; falsified, one place key for all: on the same', async () => {
    for (const [wrong, same] of [[{}, false], [{ onePlaceKey: true }, true]] as const) {
      const device = new Device(seedOf(1), wrong), pairs: Pair[] = [(await receiverFor(1, 1)).pair, (await receiverFor(1, 2)).pair]
      for (const p of pairs) device.addPair(p)
      const common = all(24), [x, y] = pairs.map((p) => common.map((a) => device.pageOf(p.recipient, a)))
      expect(x!.join() === y!.join()).toBe(same)
      if (!same) expect(x!.filter((p, i) => p === y![i]).length).toBeLessThan(12)
    }
  })
  test('nothing that arrives makes the receiver throw, and what is not a version of the contact changes nothing', async () => {
    const { R, first } = await begun()
    const good = first[0]!.envelope, before = JSON.stringify(R.receiver.heads()), remembered = R.receiver.remembered()
    const stranger = await start(9)
    stranger.device.admit(anchor(1))
    const foreign = (await issue(stranger))[0]!.envelope
    for (const b of [undefined, null, 7, 'x', [], {}, { ...good, ciphertext: 'AAAA' }, { ...good, nonce: good.nonce.slice(2) }, { ...good, epk: 5 }]) expect(await R.receiver.take(b)).toEqual({ result: 'failed', reason: 'unreadable' })
    expect(await R.receiver.take(foreign)).toEqual({ result: 'failed', reason: 'not-from-the-contact' })   // another sender's version for this receiver
    // sealed for this receiver, with the proof of the pair where the case says so
    R.device.admit(anchor(77))
    const v = await buildVersion(R.pair, ownOf(seedOf(1), R.pair), '010', [anchor(77)], [])
    const sealed = (doc: unknown): Promise<unknown> => seal(doc as never, R.pair.recipientKeyAgreement)
    const withBody = async (change: (b: any) => void, type?: string): Promise<unknown> => { const b = structuredClone(v.body); change(b); return sealed(await documentOf(R.pair, b, type)) }
    const cases: [string, unknown, string][] = [
      ['a list instead of a document', await sealed([1]), 'malformed'],
      ['a further field beside the payload', await sealed({ ...v.document, more: 1 }), 'malformed'],
      ['no proof', await sealed({ ...v.document, payload: { body: v.body } }), 'malformed'],
      ['the proof of another body', await sealed({ ...v.document, payload: { body: { ...v.body, page: '011'.padEnd(16, '-') }, proof: (v.document.payload as any).proof } }), 'not-from-the-contact'],
      ['another issuer', await sealed({ ...v.document, issuer: 'did:key:z6MkOther' }), 'not-from-the-contact'],
      ['a type it does not know, the contact\'s', await withBody(() => {}, 'https://real-life.org/trust-tasks/spec/star-page/9.9'), 'unsupported'],
      ['a body type it does not know, the contact\'s', await withBody((b) => { b.type = 'star-page@9' }), 'unsupported'],
      ['31 values', await withBody((b) => { b.blinded.pop() }), 'malformed'],
      ['33 values', await withBody((b) => { b.blinded.push('u' + 'z'.repeat(43)) }), 'malformed'],
      ['values not in order', await withBody((b) => { b.blinded.reverse() }), 'malformed'],
      ['a value twice', await withBody((b) => { b.blinded[1] = b.blinded[0] }), 'malformed'],
      ['three places for what it replaces', await withBody((b) => { b.over.pop() }), 'malformed'],
      ['a page name of another width', await withBody((b) => { b.page = '010' }), 'malformed'],
      ['a page name that is none', await withBody((b) => { b.page = '01-0'.padEnd(16, '-') }), 'malformed'],
      ['a page above the first pages', await withBody((b) => { b.page = '01'.padEnd(16, '-') }), 'malformed'],
      ['a further field in the body', await withBody((b) => { b.seq = 1 }), 'malformed'],
    ]
    for (const [name, envelope, reason] of cases) expect(await R.receiver.take(envelope), name).toEqual({ result: 'failed', reason })
    expect(JSON.stringify(R.receiver.heads())).toBe(before)
    expect(R.receiver.remembered()).toBe(remembered)
    expect((await R.receiver.take(await sealed(v.document))).result).toBe('taken')
  })
})
