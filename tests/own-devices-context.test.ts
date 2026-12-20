// own-devices, the contact stock: a second device that starts from an empty
// holder and is given named parts of the phone's state, instead of a copy of
// the phone's store (own-devices/CONTEXT.md). Over the published library
// 0.51.0. What is asserted here was first seen in a run and is written down
// as it was seen; where the library is found to refuse, the reason it gave is
// part of the assertion.
import { describe, expect, test } from 'vitest'
import { Laptop, OTHER, OWN, STOCK, at, copyOf, differs, ev, exchange, get, met, mk, ok, settle, short, stockOf, tick, warm, went } from '../src/lab/own-devices/context'

/* eslint-disable @typescript-eslint/no-explicit-any */
let fills = 100
/** a phone and a friend who met and wrote each other once */
async function pair (): Promise<{ P: any, F: any, cF: string, cP: string }> {
  const P = await mk(++fills), F = await mk(++fills)
  const { a: cF, b: cP } = await met(P, F)
  await warm(P, cF, F, cP)
  return { P, F, cF, cP }
}
const said = async (f: () => Promise<any>): Promise<string> => { try { const x = await f(); return x.sent === false ? `refused: ${x.refusal}` : went(x) ? 'went' : `receiver ${x.receiver} (${x.reason})` } catch (e: any) { return `threw: ${String(e?.message ?? e)}` } }

describe('the contact stock: five parts of the phone\'s state', () => {
  test('a laptop that starts empty and takes the five parts exchanges messages with the friend, both ways, and its restart changes nothing', async () => {
    const { P, F, cF, cP } = await pair()
    const L = await Laptop.start(P.fill)
    expect(await L.take(await stockOf(P))).toBe('applied')
    expect(went(await exchange(L, cF, F, 'from the laptop'))).toBe(true)
    expect(went(await exchange(F, cP, L, 'to whoever picks it up'))).toBe(true)
    await L.reopen()
    expect(went(await exchange(L, cF, F, 'after a restart'))).toBe(true)
    expect(went(await exchange(F, cP, L, 'after a restart, back'))).toBe(true)
  }, 60_000)

  test('each part is needed: without it the laptop cannot write to the friend, for the reason the library gives', async () => {
    const { P, F, cF } = await pair()
    const why: Record<string, string> = {}
    for (const part of STOCK) {
      const L = await Laptop.start(P.fill)
      why[part] = await said(async () => { await L.take(await stockOf(P, STOCK.filter((p) => p !== part))); return exchange(L, cF, await copyOf(F), 'x') })
    }
    expect(why.contacts).toBe('refused: unknown-contact')
    expect(why.relationships).toBe('refused: no-own-channel')
    expect(why.addresses).toBe('refused: no-own-channel')
    expect(why['messages.ready']).toBe('refused: not-ready')
    expect(why.entryOrder).toMatch(/^threw: .*invariants broken.*entryOrder\.heads/)
  }, 60_000)

  test('of the 32 subsets of the five parts only the whole goes both ways, also after a restart', async () => {
    const { P, F, cF, cP } = await pair()
    const good: string[] = []
    for (let m = 0; m < 32; m++) {
      const parts = STOCK.filter((_, i) => m & (1 << i))
      try {
        const L = await Laptop.start(P.fill)
        await L.take(await stockOf(P, parts))
        const Fc = await copyOf(F)
        if (!went(await exchange(L, cF, Fc, 'out')) || !went(await exchange(Fc, cP, L, 'in'))) continue
        await L.reopen()
        if (went(await exchange(L, cF, Fc, 'out again')) && went(await exchange(Fc, cP, L, 'in again'))) good.push(parts.join('+'))
      } catch { /* a subset the holder cannot work on */ }
    }
    expect(good).toEqual([STOCK.join('+')])
  }, 120_000)

  test('the size of the stock: about 23 000 characters for each contact, nearly all of it the relationship', async () => {
    const P = await mk(++fills)
    const sizes: number[] = []; let rel = 0
    for (let n = 1; n <= 3; n++) {
      const F = await mk(++fills)
      const { a, b } = await met(P, F)
      await warm(P, a, F, b)
      const stock = await stockOf(P)
      sizes.push(JSON.stringify(stock.parts).length); rel = JSON.stringify(stock.parts.relationships).length
    }
    const [one, two, three] = sizes as [number, number, number]
    for (const d of [two - one, three - two]) { expect(d).toBeGreaterThan(20_000); expect(d).toBeLessThan(27_000) }
    expect(rel / three).toBeGreaterThan(0.9)
    console.info(`stock sizes for 1, 2, 3 contacts: ${sizes.join(', ')} characters; relationships ${rel} of ${three}`)
  }, 120_000)

  test('no other part is needed: with all of them from the phone as well, nothing goes that did not go with the five', async () => {
    const { P, F, cF, cP } = await pair()
    const L = await Laptop.start(P.fill)
    await L.take(await stockOf(P, [...STOCK, ...OTHER]))
    expect(went(await exchange(L, cF, await copyOf(F), 'with everything'))).toBe(true)
    expect(went(await exchange(await copyOf(F), cP, L, 'with everything, back'))).toBe(true)
  }, 60_000)

  test('what the laptop writes: its own parts, and none of the five', async () => {
    const { P, F, cF, cP } = await pair()
    const L = await Laptop.start(P.fill)
    await L.take(await stockOf(P))
    const before = await L.read()
    expect(went(await exchange(L, cF, F, 'one out'))).toBe(true)
    expect(went(await exchange(F, cP, L, 'one in'))).toBe(true)
    await L.h.resume(tick())
    const after = await L.read()
    expect(differs(before, after)).toEqual([...OWN].sort())
    for (const part of STOCK) expect(JSON.stringify(get(after, part)), part).toBe(JSON.stringify(get(before, part)))
  }, 60_000)

  test('the laptop hands out nothing of the phone\'s: a send the phone has open is not in its outbox, and its resume gives acknowledgements of its own only', async () => {
    const { P, F, cF, cP } = await pair()
    const open = ok(await P.h.sendMessage(cF, 'the phone\'s, not yet delivered', at()))   // stays in the phone's outbox
    const L = await Laptop.start(P.fill)
    await L.take(await stockOf(P))
    expect(Object.keys((await L.read()).outbox)).toEqual([])
    expect(went(await exchange(F, cP, L, 'one in'))).toBe(true)
    const again = (await L.h.resume(tick() + 60_000)).outbound
    expect(again.map((o: any) => short(o.type).split('/')[0]).filter((t: string) => t !== 'delivery-ack')).toEqual([])
    expect(again.some((o: any) => JSON.stringify(o.envelope) === JSON.stringify(open.outbound[0].envelope))).toBe(false)
  }, 60_000)
})

describe('the contact stock: what the phone does after pairing', () => {
  test('a contact the phone meets later: unknown to the laptop until the next stock, then both ways, and the older contact still works', async () => {
    const { P, F, cF, cP } = await pair()
    const L = await Laptop.start(P.fill)
    await L.take(await stockOf(P))
    const G = await mk(++fills)
    const { a: cG, b: cPg } = await met(P, G)
    await warm(P, cG, G, cPg)
    expect(await said(() => exchange(L, cG, G, 'too early'))).toBe('refused: unknown-contact')
    const early = await exchange(await copyOf(G), cPg, L, 'to a laptop that does not know G')
    expect([early.receiver, early.reason, early.shown, early.ack]).toEqual(['failed', 'malformed', false, undefined])
    expect(await L.take(await stockOf(P))).toBe('applied')
    expect(went(await exchange(L, cG, G, 'now'))).toBe(true)
    expect(went(await exchange(G, cPg, L, 'now, back'))).toBe(true)
    expect(went(await exchange(L, cF, F, 'the older contact'))).toBe(true)
    expect(went(await exchange(F, cP, L, 'the older contact, back'))).toBe(true)
  }, 60_000)

  test('the phone rotates its anchor: no part of the stock changes (the register does, which is not of it), and the laptop goes on', async () => {
    const { P, F, cF, cP } = await pair()
    const L = await Laptop.start(P.fill)
    const s0 = await stockOf(P)
    const reg0 = (await P.read()).register
    await L.take(s0)
    await settle([P, F], ok(await P.h.rotateAnchor(at())).outbound)
    const s1 = await stockOf(P)
    expect(STOCK.filter((p) => JSON.stringify(s0.parts[p]) !== JSON.stringify(s1.parts[p]))).toEqual([])
    expect(JSON.stringify((await P.read()).register)).not.toBe(JSON.stringify(reg0))
    expect(went(await exchange(L, cF, F, 'with the stock from before'))).toBe(true)
    expect(went(await exchange(F, cP, L, 'with the stock from before, back'))).toBe(true)
    expect(await L.take(s1)).toBe('applied')                               // a later revision with the same content
    expect(went(await exchange(L, cF, F, 'with the new stock'))).toBe(true)
    expect(went(await exchange(F, cP, L, 'with the new stock, back'))).toBe(true)
  }, 60_000)

  test('the phone and the friend meet a second time (a new channel, the old one retired): with the stock from before the laptop neither writes nor reads; with the new one both; a send under way over the old channel is refused by the friend and stays open at the laptop', async () => {
    const { P, F, cF } = await pair()
    const L = await Laptop.start(P.fill)
    const s0 = await stockOf(P)
    await L.take(s0)
    const under = ok(await L.h.sendMessage(cF, 'sent over the old channel, not yet delivered', at()))
    const again = await met(P, F)
    expect(again.a).not.toBe(cF)                                           // the phone holds the friend under a new contact id
    const s1 = await stockOf(P)
    expect(STOCK.filter((p) => JSON.stringify(s0.parts[p]) !== JSON.stringify(s1.parts[p]))).toEqual(['contacts', 'relationships', 'addresses', 'messages.ready'])
    const late = await F.h.receive(under.outbound[0].envelope, tick())
    expect([late.disposition, late.reason, ev(late, 'message.received').length]).toEqual(['failed', 'validation-failed', 0])
    const out = await exchange(L, cF, await copyOf(F), 'with the stock from before')
    expect([out.sent, out.receiver, out.reason, out.shown]).toEqual([true, 'failed', 'validation-failed', false])
    const inn = await exchange(await copyOf(F), again.b, L, 'to the stock from before')
    expect([inn.receiver, inn.reason, inn.shown]).toEqual(['failed', 'malformed', false])
    expect(await L.take(s1)).toBe('applied')
    expect(went(await exchange(L, again.a, F, 'with the new stock'))).toBe(true)
    expect(went(await exchange(F, again.b, L, 'with the new stock, back'))).toBe(true)
    // the send that was under way is still the laptop's, undelivered, and nothing sent it anew
    const st = (await L.h.deliveryStatus(ev(under, 'message.sent')[0].digest)).items?.[0]
    expect(st?.status).not.toBe('delivered')
    expect(Object.keys((await L.read()).outbox)).toContain(ev(under, 'message.sent')[0].digest)
  }, 60_000)

  test('an older stock does nothing; put in place by force it breaks the exchange again, which is what the rule prevents', async () => {
    const { P, F, cF } = await pair()
    const L = await Laptop.start(P.fill)
    const s0 = await stockOf(P)
    await L.take(s0)
    const again = await met(P, F)
    const s1 = await stockOf(P)
    await L.take(s1)
    expect(await L.take(s0)).toBe('older')
    expect(went(await exchange(L, again.a, await copyOf(F), 'after an older stock came again'))).toBe(true)
    expect(await L.take(s1)).toBe('same')
    expect(await L.take({ rev: s1.rev, parts: { ...s1.parts, contacts: {} } })).toBe('conflict')
    expect(went(await exchange(L, again.a, await copyOf(F), 'after a conflicting stock of the same revision'))).toBe(true)
    expect(await L.take(s0, { force: true })).toBe('applied')
    const broken = await exchange(L, cF, await copyOf(F), 'with the older stock forced in')
    expect([broken.receiver, broken.reason]).toEqual(['failed', 'validation-failed'])
  }, 60_000)

  test('a message delivered over the old channel: its acknowledgement and the new stock in either order end the same, delivered, and the next send goes over the new channel', async () => {
    const ends: any[] = []
    for (const order of ['acknowledgement first', 'stock first']) {
      const { P, F, cF } = await pair()
      const L = await Laptop.start(P.fill)
      await L.take(await stockOf(P))
      const sent = ok(await L.h.sendMessage(cF, 'delivered over the old channel', at()))
      const digest = ev(sent, 'message.sent')[0].digest
      const g = await F.h.receive(sent.outbound[0].envelope, tick())
      expect(g.disposition).toBe('unique')
      const ack = g.outbound.find((o: any) => short(o.type).startsWith('delivery-ack/'))
      const again = await met(P, F)
      const s1 = await stockOf(P)
      const steps: string[] = []
      const takeAck = async (): Promise<void> => { steps.push('ack ' + (await L.h.receive(ack.envelope, tick())).disposition) }
      const takeStock = async (): Promise<void> => { steps.push('stock ' + await L.take(s1)) }
      if (order === 'acknowledgement first') { await takeAck(); await takeStock() } else { await takeStock(); await takeAck() }
      const status = (await L.h.deliveryStatus(digest)).items?.[0]?.status
      const next = went(await exchange(L, again.a, F, 'over the new channel'))
      const idle = (await L.h.resume(tick())).outbound.filter((o: any) => !short(o.type).startsWith('delivery-ack/')).length
      ends.push({ steps: steps.sort(), status, next, idle })
    }
    expect(ends[0]).toEqual({ steps: ['ack unique', 'stock applied'], status: 'delivered', next: true, idle: 0 })
    expect(ends[1]).toEqual(ends[0])
  }, 60_000)
})
