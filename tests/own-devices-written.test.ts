// own-devices, a message the person writes on one of two devices: what the
// published library (0.42.0) does with it, statement by statement
// (own-devices/WRITTEN.md). A measurement of the library as it is, before a
// rule for two devices is written over it; nothing here is such a rule.
import { createHolder, seedKeys } from 'rltp-own-devices'
import { describe, expect, test } from 'vitest'
import { at, clk, ok, opts, short, tick, type Person } from '../src/lab/own-devices/fixture'
import { world } from '../src/lab/own-devices/lib-run'

/* eslint-disable @typescript-eslint/no-explicit-any */
const DAY = 86_400_000
/** the device after its process ended and runs again: a new holder over the same store */
const again = async (P: Person): Promise<Person> => ({ ...P, h: await createHolder({ store: P.store, keys: seedKeys(P.seed) } as any, { modules: [], invariants: true } as any) })
const isAck = (o: any): boolean => short(o.type).startsWith('delivery-ack/')
const status = async (P: Person, digest: string): Promise<string[]> => (await P.h.deliveryStatus(digest)).items.map((i: any) => i.status)
const messagesInOutbox = async (P: Person): Promise<number> => Object.values((await P.read()).outbox).filter((i: any) => short(i.type).startsWith('message/')).length
const version = async (P: Person): Promise<unknown> => ((await P.store.read()) as any).version
/** how often the holder hands out the document `digest` when it resumes at each of the moments `after` (ms, each counted from the one before) */
async function offers (P: Person, digest: string, after: number[]): Promise<number[]> {
  const out: number[] = []
  for (const ms of after) out.push((await P.h.resume(clk(P, tick(ms)))).outbound.filter((o: any) => o.digest === digest).length)
  return out
}

describe('a message written on one of two devices, against the library as it is', () => {
  test('written on the laptop: one document, held by the laptop alone; the phone knows nothing of it', async () => {
    const w = await world(0x41), T = w.T.P, L = w.L.P
    const sent = ok(await L.h.sendMessage(w.contactOfB, 'from the laptop', at(L)))
    expect(sent.outbound.map((o: any) => short(o.type))).toEqual(['message/0.1'])
    const said = sent.events.filter((e: any) => e.type === 'message.sent')
    expect([said.length, said[0].digest === sent.outbound[0].digest, typeof said[0].mid]).toEqual([1, true, 'string'])
    expect([await status(L, sent.outbound[0].digest), await status(T, sent.outbound[0].digest)]).toEqual([['submitted'], []])
    expect([await messagesInOutbox(L), await messagesInOutbox(T)]).toEqual([1, 0])
  }, 60_000)

  test('the same act a second time gives the same document: one entry in the outbox, the same message id; on the eighth day the message has failed, and the act is answered with its id and no envelope', async () => {
    const w = await world(0x43), L = w.L.P
    const act = opts(clk(L, tick()))
    const first = ok(await L.h.sendMessage(w.contactOfB, 'once', act))
    const second = ok(await L.h.sendMessage(w.contactOfB, 'once', { ...act, when: clk(L, tick()) }))
    const mid = (r: any): string => r.events.find((e: any) => e.type === 'message.sent').mid
    expect([second.outbound.length, second.outbound[0].digest === first.outbound[0].digest, mid(second) === mid(first)]).toEqual([1, true, true])
    expect(await messagesInOutbox(L)).toBe(1)
    // six days later, the message not acknowledged: still the same document. On the eighth day the act is
    // still answered as this message, no envelope comes with it, and the holder shows the message as failed
    const sixth = ok(await L.h.sendMessage(w.contactOfB, 'once', { ...act, when: clk(L, tick(6 * DAY)) }))
    expect([sixth.outbound.map((o: any) => o.digest === first.outbound[0].digest), mid(sixth) === mid(first)]).toEqual([[true], true])
    const eighth = ok(await L.h.sendMessage(w.contactOfB, 'once', { ...act, when: clk(L, tick(2 * DAY)) }))
    expect([eighth.outbound.length, mid(eighth) === mid(first), await messagesInOutbox(L), await status(L, first.outbound[0].digest)]).toEqual([0, true, 1, ['failed']])
  }, 60_000)

  test('the laptop runs again: the message is still submitted, and the holder offers it again once 30 seconds have passed since it was written, not before', async () => {
    const w = await world(0x45)
    let L = w.L.P
    const m = ok(await L.h.sendMessage(w.contactOfB, 'x', at(L))).outbound[0]
    L = await again(L)
    expect(await status(L, m.digest)).toEqual(['submitted'])
    // (the fixture's clock steps: 1 ms, then 10 s each)
    expect(await offers(L, m.digest, [1, 10_000, 10_000, 10_000])).toEqual([0, 0, 0, 1])
  }, 60_000)

  test('the friend\'s acknowledgement of the laptop\'s message, at the phone: refused, and the phone\'s store is not written; at the laptop afterwards: taken, delivered; a third time: known', async () => {
    const w = await world(0x47), T = w.T.P, L = w.L.P, B = w.B
    const m = ok(await L.h.sendMessage(w.contactOfB, 'x', at(L))).outbound[0]
    const got = await B.h.receive(m.envelope, clk(B, tick()))
    expect([got.disposition, got.outbound.map((o: any) => short(o.type))]).toEqual(['unique', ['delivery-ack/0.1']])
    const ack = got.outbound[0]
    const before = await version(T)
    const atPhone = await T.h.receive(ack.envelope, clk(T, tick()))
    expect([atPhone.disposition, atPhone.reason, (await version(T)) === before]).toEqual(['failed', 'validation-failed', true])
    expect([await status(L, m.digest), await status(T, m.digest)]).toEqual([['submitted'], []])
    expect((await L.h.receive(ack.envelope, clk(L, tick()))).disposition).toBe('unique')
    expect([await status(L, m.digest), await status(T, m.digest)]).toEqual([['delivered'], []])
    expect((await L.h.receive(ack.envelope, clk(L, tick()))).disposition).toBe('duplicate-known')
    // delivered, the laptop does not offer it again
    expect(await offers(L, m.digest, [60_000, DAY])).toEqual([0, 0])
  }, 60_000)

  test('the friend\'s answer, taken by both devices: each makes an acknowledgement of its own, and the friend takes both as new; it holds one delivery record', async () => {
    const w = await world(0x49), T = w.T.P, L = w.L.P, B = w.B
    const r = ok(await B.h.sendMessage(w.contactOfA, 'answer', at(B))).outbound[0]
    const atL = await L.h.receive(r.envelope, clk(L, tick()))
    const atT = await T.h.receive(r.envelope, clk(T, tick()))
    expect([atL.disposition, atT.disposition]).toEqual(['unique', 'unique'])
    const [ackL, ackT] = [atL.outbound.find(isAck), atT.outbound.find(isAck)]
    expect(ackL.digest === ackT.digest).toBe(false)
    expect((await B.h.receive(ackL.envelope, clk(B, tick()))).disposition).toBe('unique')
    expect(await status(B, r.digest)).toEqual(['delivered'])
    expect((await B.h.receive(ackT.envelope, clk(B, tick()))).disposition).toBe('unique')
    expect(await status(B, r.digest)).toEqual(['delivered'])
  }, 60_000)

  /** how often the holder hands the acknowledgement of the friend's answer out at each of the moments `at` (ms since the device took the answer); `restart`: the process ends and runs again before the moment of this index */
  async function ackAt (fill: number, at: number[], restart = -1): Promise<number[]> {
    const w = await world(fill), B = w.B
    let T = w.T.P
    const r = ok(await B.h.sendMessage(w.contactOfA, 'answer', opts(clk(B, tick())))).outbound[0]
    const t0 = tick()
    const ack = (await T.h.receive(r.envelope, clk(T, t0))).outbound.find(isAck)
    const out: number[] = []
    let now = t0
    for (const [i, x] of at.entries()) {
      if (i === restart) T = await again(T)
      tick(t0 + x - now); now = t0 + x
      out.push((await T.h.resume(clk(T, now))).outbound.filter((o: any) => o.digest === ack.digest).length)
    }
    return out
  }

  test('an acknowledgement that was not passed on falls due again: 30 seconds after the document was taken, then after twice the wait before, counted from the resume that handed it out; between two due moments a resume hands out nothing', async () => {
    expect(await ackAt(0x4b, [29_999, 30_000, 30_001, 89_999, 90_000, 90_001, 209_999, 210_000])).toEqual([0, 1, 0, 0, 1, 0, 0, 1])
    // handed out late (at 100 s instead of 90 s), the next wait of 120 s counts from there
    expect(await ackAt(0x53, [30_000, 100_000, 219_999, 220_000])).toEqual([1, 1, 0, 1])
    // also after the process ended and runs again
    expect(await ackAt(0x55, [30_000, 89_999, 90_000], 1)).toEqual([1, 0, 1])
  }, 60_000)

  test('it is handed out for seven days since the document was taken, and not from then on', async () => {
    expect(await ackAt(0x57, [DAY, 7 * DAY - 1])).toEqual([1, 1])
    expect(await ackAt(0x59, [7 * DAY])).toEqual([0])
    expect(await ackAt(0x5b, [6 * DAY, 7 * DAY, 8 * DAY])).toEqual([1, 0, 0])
  }, 60_000)

  test('from outside a message and an acknowledgement look the same: an envelope of four fields, none of them the kind', async () => {
    const w = await world(0x4d), T = w.T.P, B = w.B
    const r = ok(await B.h.sendMessage(w.contactOfA, 'answer', at(B))).outbound[0]
    const ack = (await T.h.receive(r.envelope, clk(T, tick()))).outbound.find(isAck)
    for (const e of [r.envelope, ack.envelope]) expect(Object.keys(e).sort()).toEqual(['ciphertext', 'epk', 'nonce', 'rkid'])
  }, 60_000)

  test('sizes: 4096 code points is the longest text; its envelope is 22 712 bytes for four-byte characters and 33 634 for U+0001, which is written as six', async () => {
    const w = await world(0x4f), L = w.L.P, B = w.B
    const sizes: number[] = []
    for (const ch of ['😀', '\u0001']) {
      const m = ok(await L.h.sendMessage(w.contactOfB, ch.repeat(4096), at(L))).outbound[0]
      sizes.push(JSON.stringify(m.envelope).length)
      expect((await B.h.receive(m.envelope, clk(B, tick()))).disposition).toBe('unique')
    }
    expect(sizes).toEqual([22_712, 33_634])
    expect((await L.h.sendMessage(w.contactOfB, '😀'.repeat(4097), at(L))).code).toBe('message-invalid')
  }, 60_000)
})
