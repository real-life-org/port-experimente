// A receipt for what another device of the person sent (src/lab/log-many/OWN.md).
import { describe, expect, test } from 'vitest'
import { envelopeHash } from 'rltp-recognition/own-log'
import { person, world, type Person, type World } from '../src/lab/log-many/state'
import { carried, opened, stateOf } from '../src/lab/log-many/result'
import { arrivedFor, lost } from '../src/lab/log-many/derive'
import { SEED, admits, original, receiptFor, reopened, single, writes, type Admission, type Single } from '../src/lab/log-many/own'

/* eslint-disable @typescript-eslint/no-explicit-any */

const DAY = 86_400_000
interface Scene { W: World, T: Person, L: Person, B: Person, bea: string, a: Admission, out: any, record: any, key: string }
/** The phone met Bea and admits the laptop; the laptop, a holder on a copy of the phone's state, writes Bea a
 *  note. Nothing of it has reached anybody yet. */
async function scene (): Promise<Scene> {
  const W = world()
  const o = (id: string): any => ({ when: W.tick(), actId: id + '-' + W.n() })
  const T = await person(W, SEED, 'phone'), B = await person(W, 2, 'Bea')
  const card = (await B.h.show({ ...o('show'), name: 'Bea' })).events.find((e: any) => e.type === 'encounter.shown').card
  const steps = await carried(W, { from: T, docs: (await T.h.scan(card, { ...o('scan'), name: 'Al' })).outbound }, (from) => from === T ? [B] : [T], [T, B])
  expect(steps.filter((s) => s.disposition === 'failed' || s.to === 'nobody')).toEqual([])
  const bea = (await T.h.contacts())[0].id
  const a = await admits(W, T, 'laptop')
  const L = await opened(SEED, 'laptop', await stateOf(T))
  const { out, record } = await writes(W, L, a, bea, 'hello', 'writing-1')
  return { W, T, L, B, bea, a, out, record, key: await envelopeHash(out.envelope) }
}
/** the phone as a holder over the one-value store, on the state the phone has */
const phone = async (s: Scene): Promise<Single> => await single(SEED, 'phone', await stateOf(s.T))
/** Bea takes an envelope; her receipt, and what she made of the envelope */
async function beaTakes (s: Scene, envelope: any): Promise<{ disposition: string, receipt: any }> {
  const got = await s.B.h.receive(envelope, s.W.tick())
  return { disposition: got.disposition, receipt: (got.outbound ?? []).find((x: any) => String(x.type).includes('delivery-ack')) }
}
const outcomes = (r: any): string[] => [...r.detail.records, ...r.detail.envelopes].map((x: any) => x.outcome)
const acks = async (P: Single): Promise<number> => Object.keys((await P.read()).own.acks).length
const notes = async (B: Person): Promise<string[]> => (await B.h.inbox()).map((x: any) => x.text)

describe('the receipt reaches the phone before anything else of the laptop\'s note', () => {
  test('the phone has admitted the laptop: it takes the receipt and keeps it; the laptop is gone, the phone is opened anew, the sent record and the original arrive, and the stock says Bea has the note, without Bea doing anything more', async () => {
    const s = await scene()
    let P = await phone(s)
    expect(outcomes(await P.h.takeOwn({ records: [s.a.record] }, { when: s.W.tick() }))).toEqual(['kept'])
    const { disposition, receipt } = await beaTakes(s, s.out.envelope)
    expect(disposition).toBe('unique')
    // the one receipt Bea gives goes to the phone, which knows nothing of the note
    expect(await receiptFor(P, s.a.device, 'writing-1')).toBe('no')
    expect((await P.h.receive(receipt.envelope, s.W.tick())).disposition).toBe('unique')
    expect(await acks(P)).toBe(1)
    expect(await receiptFor(P, s.a.device, 'writing-1')).toBe('no')
    // the laptop is never asked again; the phone is opened anew over what it stored
    P = await reopened(P)
    expect(await acks(P)).toBe(1)
    expect(outcomes(await P.h.takeOwn({ records: [s.record] }, { when: s.W.tick() }))).toEqual(['kept'])
    // the sent record alone does not say it: the receipt names the envelope, and the phone has not got it yet
    expect(await receiptFor(P, s.a.device, 'writing-1')).toBe('undetermined')
    expect(outcomes(await P.h.takeOwn({ envelopes: [s.out.envelope] }, { when: s.W.tick() }))).toEqual(['kept'])
    expect(await receiptFor(P, s.a.device, 'writing-1')).toBe('yes')
    P = await reopened(P)
    expect(await receiptFor(P, s.a.device, 'writing-1')).toBe('yes')
    // the phone made no outbox item of the laptop's note: asked by the outbox, it does not know the document
    expect(arrivedFor(await P.read(), s.out.digest)).toBe('no')
    expect(await notes(s.B)).toEqual(['hello'])
    // and the phone goes on writing to Bea
    const m = await P.h.sendMessage(s.bea, 'from the phone', { when: s.W.tick(), actId: 'writing-2' })
    await carried(s.W, { from: P, docs: m.outbound ?? [] }, (from) => from === P ? [s.B] : [P], [P, s.B])
    expect(await notes(s.B)).toEqual(['hello', 'from the phone'])
  }, 120_000)

  test('the other order: sent record and original first, the receipt last, the phone opened anew between', async () => {
    const s = await scene()
    let P = await phone(s)
    expect(outcomes(await P.h.takeOwn({ records: [s.a.record, s.record], envelopes: [s.out.envelope] }, { when: s.W.tick() }))).toEqual(['kept', 'kept', 'kept'])
    expect(await receiptFor(P, s.a.device, 'writing-1')).toBe('undetermined')
    const { receipt } = await beaTakes(s, s.out.envelope)
    P = await reopened(P)
    expect((await P.h.receive(receipt.envelope, s.W.tick())).disposition).toBe('unique')
    expect(await receiptFor(P, s.a.device, 'writing-1')).toBe('yes')
  }, 120_000)

  test('the phone has not admitted the laptop: it refuses the receipt and keeps nothing of it; with the sent record and the original later, it knows the note and not that Bea has it', async () => {
    const s = await scene()
    const P = await phone(s)
    const { receipt } = await beaTakes(s, s.out.envelope)
    expect((await P.h.receive(receipt.envelope, s.W.tick())).disposition).toBe('failed')
    expect(await acks(P)).toBe(0)
    await P.h.takeOwn({ records: [s.a.record, s.record], envelopes: [s.out.envelope] }, { when: s.W.tick() })
    expect(await receiptFor(P, s.a.device, 'writing-1')).toBe('undetermined')
  }, 120_000)

  test('the sent record comes 29 days after the receipt: the receipt is found; 31 days after: it is not, and the phone does not know that Bea has the note', async () => {
    for (const [days, found] of [[29, 'yes'], [31, 'undetermined']] as Array<[number, string]>) {
      const s = await scene()
      const P = await phone(s)
      await P.h.takeOwn({ records: [s.a.record] }, { when: s.W.tick() })
      const { receipt } = await beaTakes(s, s.out.envelope)
      expect((await P.h.receive(receipt.envelope, s.W.tick())).disposition).toBe('unique')
      s.W.ahead(days * DAY)
      await P.h.resume(s.W.tick())
      await P.h.takeOwn({ records: [s.record], envelopes: [s.out.envelope] }, { when: s.W.tick() })
      expect([days, await receiptFor(P, s.a.device, 'writing-1')]).toEqual([days, found])
      if (days < 30) continue
      // Handing the original to Bea again does not help here: she knows the note and gives the receipt she gave
      // before, and the phone knows that receipt. It stays undetermined, also after the phone is opened anew.
      let Q = P
      const again = await beaTakes(s, original(await Q.read(), s.key))
      expect(again.disposition).toBe('duplicate-known')
      expect(again.receipt.digest).toBe(receipt.digest)
      expect((await Q.h.receive(again.receipt.envelope, s.W.tick())).disposition).toBe('duplicate-known')
      expect(await receiptFor(Q, s.a.device, 'writing-1')).toBe('undetermined')
      Q = await reopened(Q)
      expect(await receiptFor(Q, s.a.device, 'writing-1')).toBe('undetermined')
    }
  }, 120_000)

  test('laptop and tablet each write a note by an act of the same name, and only the laptop\'s reaches Bea: yes for the laptop\'s, undetermined for the tablet\'s, no for a device that wrote nothing', async () => {
    const s = await scene()
    const b = await admits(s.W, s.T, 'tablet')
    const Tab = await opened(SEED, 'tablet', await stateOf(s.T))
    const other = await writes(s.W, Tab, b, s.bea, 'from the tablet', 'writing-1')
    const P = await phone(s)
    expect(outcomes(await P.h.takeOwn({ records: [s.a.record, b.record, s.record, other.record], envelopes: [s.out.envelope, other.out.envelope] }, { when: s.W.tick() }))).toEqual(['kept', 'kept', 'kept', 'kept', 'kept', 'kept'])
    expect([await receiptFor(P, s.a.device, 'writing-1'), await receiptFor(P, b.device, 'writing-1')]).toEqual(['undetermined', 'undetermined'])
    const { receipt } = await beaTakes(s, s.out.envelope)
    expect((await P.h.receive(receipt.envelope, s.W.tick())).disposition).toBe('unique')
    expect([await receiptFor(P, s.a.device, 'writing-1'), await receiptFor(P, b.device, 'writing-1')]).toEqual(['yes', 'undetermined'])
    expect(await receiptFor(P, 'another device', 'writing-1')).toBe('no')
    expect(await receiptFor(P, s.a.device, 'writing-2')).toBe('no')
    expect(await notes(s.B)).toEqual(['hello'])
  }, 120_000)

  test('on the rows format of 0.52.0 the phone cannot store the early receipt: the holder throws, and the admission alone is kept', async () => {
    const s = await scene()
    const P = await opened(SEED, 'phone', await stateOf(s.T))
    expect(outcomes(await P.h.takeOwn({ records: [s.a.record] }, { when: s.W.tick() }))).toEqual(['kept'])
    const { receipt } = await beaTakes(s, s.out.envelope)
    await expect(P.h.receive(receipt.envelope, s.W.tick())).rejects.toThrow(/row key/)
  }, 120_000)
})

describe('no receipt: the laptop is gone and nobody knows whether Bea has the note', () => {
  for (const had of [false, true]) {
    test(`Bea ${had ? 'has the note, her receipt was lost' : 'never got the note'}: the original is in the phone's stock, byte for byte; the holder does not send it by itself; handed to Bea again, she has the note once and the phone comes to know`, async () => {
      const s = await scene()
      if (had) expect((await beaTakes(s, s.out.envelope)).disposition).toBe('unique')
      let P = await phone(s)
      await P.h.takeOwn({ records: [s.a.record, s.record], envelopes: [s.out.envelope] }, { when: s.W.tick() })
      P = await reopened(P)
      expect(await receiptFor(P, s.a.device, 'writing-1')).toBe('undetermined')
      // whenever the holder is asked, over a month: nothing of the laptop's note
      for (let i = 0; i < 31; i++) {
        s.W.ahead(DAY)
        expect(((await P.h.resume(s.W.tick())).outbound ?? []).filter((x: any) => x.digest === s.out.digest)).toEqual([])
      }
      const kept = original(await P.read(), s.key)
      expect(kept).toEqual(s.out.envelope)
      expect(original(await P.read(), 'another')).toBe(undefined)
      const again = await beaTakes(s, kept)
      expect(again.disposition).toBe(had ? 'duplicate-known' : 'unique')
      expect(await notes(s.B)).toEqual(['hello'])
      expect((await P.h.receive(again.receipt.envelope, s.W.tick())).disposition).toBe('unique')
      expect(await receiptFor(P, s.a.device, 'writing-1')).toBe('yes')
    }, 120_000)
  }
})

describe('the receiving side: a device that lost what is not in the log owes the receipt again', () => {
  for (const loses of [false, true]) {
    test(`Bea's note reached the phone, its receipt was lost on the way${loses ? ', and the phone lost what it owed and had ready' : ''}: when Bea sends the note again the phone gives the receipt again, Bea takes it, and the note is shown once`, async () => {
      const W = world()
      const o = (id: string): any => ({ when: W.tick(), actId: id + '-' + W.n() })
      let P = await person(W, SEED, 'phone')
      const B = await person(W, 2, 'Bea')
      const card = (await B.h.show({ ...o('show'), name: 'Bea' })).events.find((e: any) => e.type === 'encounter.shown').card
      await carried(W, { from: P, docs: (await P.h.scan(card, { ...o('scan'), name: 'Al' })).outbound }, (from) => from === P ? [B] : [P], [P, B])
      const m = await B.h.sendMessage((await B.h.contacts())[0].id, 'to you', o('write'))
      const doc = m.outbound.find((x: any) => String(x.type).includes('/message/'))
      const first = await P.h.receive(doc.envelope, W.tick())
      expect([first.disposition, first.outbound.filter((x: any) => x.type.includes('delivery-ack')).length]).toEqual(['unique', 1])
      if (loses) P = await opened(SEED, 'phone', lost(await stateOf(P)))
      const status = async (): Promise<string[]> => (await B.h.deliveryStatus(doc.digest)).items.map((i: any) => i.status)
      expect(await status()).not.toContain('delivered')
      const second = await P.h.receive(doc.envelope, W.tick())
      const receipt = second.outbound.find((x: any) => x.type.includes('delivery-ack'))
      expect(receipt).not.toBe(undefined)
      expect((await B.h.receive(receipt.envelope, W.tick())).disposition).toBe('unique')
      expect(await status()).toContain('delivered')
      expect((await P.h.inbox()).map((x: any) => x.text)).toEqual(['to you'])
    }, 120_000)
  }
})
