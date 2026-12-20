// own-devices, the contact stock: a second device that starts from an empty
// holder and is given named parts of the phone's state, instead of a copy of
// the phone's store (own-devices/CONTEXT.md). Over the published library
// 0.51.0. What is asserted here was first seen in a run and is written down
// as it was seen; where the library refuses, the reason it gave is part of
// the assertion. The last group holds the runs that mark where the stock as
// the bench cuts it does not carry.
import { describe, expect, test } from 'vitest'
import { Laptop, NEEDED, OTHER, OWN, STOCK, at, clone, copyOf, differs, ev, exchange, get, met, mk, ok, settle, short, stockOf, tick, warm, went, type Exchange } from '../src/lab/own-devices/context'

/* eslint-disable @typescript-eslint/no-explicit-any */
let fills = 100
/** a phone and a friend who met and wrote each other once */
async function pair (): Promise<{ P: any, F: any, cF: string, cP: string }> {
  const P = await mk(++fills), F = await mk(++fills)
  const { a: cF, b: cP } = await met(P, F)
  await warm(P, cF, F, cP)
  return { P, F, cF, cP }
}
const isAck = (o: any): boolean => short(o.type).startsWith('delivery-ack/')
/** what an exchange came to, in one word and its reason */
const outcome = (x: Exchange): string => (x.sent === false ? `refused: ${x.refusal}` : went(x) ? 'went' : `receiver ${x.receiver} (${x.reason})`)
/** The outcome of a trial that may end in a refusal by the library or in its invariant. Anything else that
 *  is thrown is a failure of the bench and is thrown on: it must not read as "this part is needed". */
async function trial (f: () => Promise<Exchange>): Promise<string> {
  try { return outcome(await f()) } catch (e: any) {
    const text = String(e?.message ?? e)
    if (/invariants broken/.test(text)) return `invariant: ${text.replace(/^.*?invariants broken[^:]*: /, '').slice(0, 160)}`
    throw e
  }
}
/** the phone's one living relationship with the friend, and its open channel */
const channelOf = (st: any): { rel: any, open: any, retired: any[] } => {
  const rel = Object.values(st.relationships).find((r: any) => r.chainedInto === null) as any
  return { rel, open: rel.tuples.find((t: any) => !t.deactivated), retired: rel.tuples.filter((t: any) => t.deactivated) }
}

describe('the contact stock: the parts a message needs', () => {
  test('a laptop that starts empty and takes the stock exchanges messages with the friend, both ways, and a restart of its holder changes nothing', async () => {
    const { P, F, cF, cP } = await pair()
    const L = await Laptop.start(P.fill)
    expect(await L.take(await stockOf(P))).toBe('applied')
    expect(outcome(await exchange(L, cF, F, 'from the laptop'))).toBe('went')
    expect(outcome(await exchange(F, cP, L, 'to whoever picks it up'))).toBe('went')
    await L.reopen()
    expect(outcome(await exchange(L, cF, F, 'after a restart'))).toBe('went')
    expect(outcome(await exchange(F, cP, L, 'after a restart, back'))).toBe('went')
  }, 60_000)

  test('each needed part: without it the laptop cannot write to the friend, for the reason the library gives', async () => {
    const { P, F, cF } = await pair()
    const why: Record<string, string> = {}
    for (const part of NEEDED) {
      const L = await Laptop.start(P.fill)
      why[part] = await trial(async () => { await L.take(await stockOf(P, NEEDED.filter((p) => p !== part)), { trial: true }); return exchange(L, cF, await copyOf(F), 'x') })
    }
    expect(why).toEqual({
      contacts: 'refused: unknown-contact',
      relationships: 'refused: no-own-channel',
      addresses: 'refused: no-own-channel',
      'messages.ready': 'refused: not-ready',
      entryOrder: expect.stringMatching(/^invariant: .*is live but not in entryOrder\.heads/),
    })
  }, 60_000)

  test('of the 32 subsets of the needed parts only the whole goes both ways, also after a restart; every other one ends at the first send, in a refusal of the library or in its invariant', async () => {
    const { P, F, cF, cP } = await pair()
    const ends: Record<string, string> = {}
    for (let m = 0; m < 32; m++) {
      const parts = NEEDED.filter((_, i) => m & (1 << i))
      const L = await Laptop.start(P.fill)
      const Fc = await copyOf(F)
      const stages: Array<[string, () => Promise<Exchange>]> = [
        ['out', async () => { await L.take(await stockOf(P, parts), { trial: true }); return exchange(L, cF, Fc, 'out') }],
        ['in', () => exchange(Fc, cP, L, 'in')],
        ['out after a restart', async () => { await L.reopen(); return exchange(L, cF, Fc, 'out again') }],
        ['in after a restart', () => exchange(Fc, cP, L, 'in again')],
      ]
      let end = 'went'
      for (const [name, run] of stages) { const o = await trial(run); if (o !== 'went') { end = `${name}: ${o}`; break } }
      ends[parts.join('+') || '(none)'] = end
    }
    const whole = NEEDED.join('+')
    expect(ends[whole]).toBe('went')
    const others = Object.entries(ends).filter(([k]) => k !== whole)
    expect(others).toHaveLength(31)
    for (const [subset, end] of others) expect(end, subset).toMatch(/^out: (refused: (unknown-contact|no-own-channel|not-ready)|invariant: .*entryOrder\.heads)/)
  }, 120_000)

  test('the size of the needed parts: about 23 000 characters for each contact, nearly all of it the relationship', async () => {
    const P = await mk(++fills)
    const sizes: number[] = []; let rel = 0
    for (let n = 1; n <= 3; n++) {
      const F = await mk(++fills)
      const { a, b } = await met(P, F)
      await warm(P, a, F, b)
      const stock = await stockOf(P, NEEDED)
      sizes.push(JSON.stringify(stock.parts).length); rel = JSON.stringify(stock.parts.relationships).length
    }
    const [one, two, three] = sizes as [number, number, number]
    for (const d of [two - one, three - two]) { expect(d).toBeGreaterThan(20_000); expect(d).toBeLessThan(27_000) }
    expect(rel / three).toBeGreaterThan(0.9)
    console.info(`sizes for 1, 2, 3 contacts: ${sizes.join(', ')} characters; relationships ${rel} of ${three}`)
  }, 120_000)

  test('with every other part of the phone\'s state taken as well, a message still goes both ways (no more is said: the laptop then holds the phone\'s orders too)', async () => {
    const { P, F, cF, cP } = await pair()
    const L = await Laptop.start(P.fill)
    await L.take(await stockOf(P, [...STOCK, ...OTHER]))
    expect(outcome(await exchange(L, cF, await copyOf(F), 'with everything'))).toBe('went')
    expect(outcome(await exchange(await copyOf(F), cP, L, 'with everything, back'))).toBe('went')
  }, 60_000)

  test('what the laptop wrote in this run (a contact that was ready and not blocked): its own parts, and no part of the stock', async () => {
    const { P, F, cF, cP } = await pair()
    const L = await Laptop.start(P.fill)
    await L.take(await stockOf(P))
    const before = await L.read()
    expect(outcome(await exchange(L, cF, F, 'one out'))).toBe('went')
    expect(outcome(await exchange(F, cP, L, 'one in'))).toBe('went')
    await L.h.resume(tick())
    const after = await L.read()
    expect(differs(before, after)).toEqual([...OWN].sort())
    for (const part of STOCK) expect(JSON.stringify(get(after, part)), part).toBe(JSON.stringify(get(before, part)))
  }, 60_000)

  test('no order of the phone is copied: its open send is not in the laptop\'s outbox, an acknowledgement the phone owes is not handed out by the laptop, and the laptop\'s resume gives its own acknowledgement again and nothing else', async () => {
    const { P, F, cF, cP } = await pair()
    const open = ok(await P.h.sendMessage(cF, 'the phone\'s, not yet delivered', at()))          // stays in the phone's outbox
    const toPhone = ok(await F.h.sendMessage(cP, 'taken by the phone', at()))
    const phoneAck = (await P.h.receive(toPhone.outbound[0].envelope, tick())).outbound.find(isAck)   // owed by the phone, not delivered
    expect(phoneAck).toBeDefined()
    const L = await Laptop.start(P.fill)
    await L.take(await stockOf(P))
    expect(Object.keys((await L.read()).outbox)).toEqual([])
    const inn = await exchange(F, cP, L, 'taken by the laptop')
    expect(outcome(inn)).toBe('went')
    const own = (inn.out ?? []).filter(isAck)
    expect(own).toHaveLength(1)
    const again = (await L.h.resume(tick() + 60_000)).outbound
    expect(again.map((o: any) => short(o.type))).toEqual([short(own[0].type)])
    expect(again[0].envelope.rkid).toBe(own[0].envelope.rkid)
    expect(JSON.stringify(again[0].envelope)).not.toBe(JSON.stringify(phoneAck.envelope))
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
    expect(outcome(await exchange(L, cG, G, 'too early'))).toBe('refused: unknown-contact')
    const early = await exchange(await copyOf(G), cPg, L, 'to a laptop that does not know G')
    expect([early.receiver, early.reason, early.shown, early.ack]).toEqual(['failed', 'malformed', false, undefined])
    expect(await L.take(await stockOf(P))).toBe('applied')
    expect(outcome(await exchange(L, cG, G, 'now'))).toBe('went')
    expect(outcome(await exchange(G, cPg, L, 'now, back'))).toBe('went')
    expect(outcome(await exchange(L, cF, F, 'the older contact'))).toBe('went')
    expect(outcome(await exchange(F, cP, L, 'the older contact, back'))).toBe('went')
  }, 60_000)

  test('the phone rotates its anchor: no part of the stock changes (the register does, which is not of it), and the laptop goes on', async () => {
    const { P, F, cF, cP } = await pair()
    const L = await Laptop.start(P.fill)
    const s0 = await stockOf(P)
    const reg0 = clone((await P.read()).register)
    await L.take(s0)
    await settle([P, F], ok(await P.h.rotateAnchor(at())).outbound)
    const s1 = await stockOf(P)
    expect(STOCK.filter((p) => JSON.stringify(s0.parts[p]) !== JSON.stringify(s1.parts[p]))).toEqual([])
    expect(JSON.stringify((await P.read()).register)).not.toBe(JSON.stringify(reg0))
    expect(outcome(await exchange(L, cF, F, 'with the stock from before'))).toBe('went')
    expect(outcome(await exchange(F, cP, L, 'with the stock from before, back'))).toBe('went')
    expect(await L.take(s1)).toBe('applied')                               // a later revision with the same content
    expect(outcome(await exchange(L, cF, F, 'with the new stock'))).toBe('went')
    expect(outcome(await exchange(F, cP, L, 'with the new stock, back'))).toBe('went')
  }, 60_000)

  test('a second meeting with a friend the phone met after pairing: one contact under its first id with the new id as an alias, one relationship with the old channel retired and a new one open; with the stock from before the laptop neither writes nor reads, with the new one it writes over the new channel under either id', async () => {
    const P = await mk(++fills), F = await mk(++fills)
    const L = await Laptop.start(P.fill)
    await L.take(await stockOf(P))                                         // paired before the phone knew the friend
    const { a: cF, b: cP } = await met(P, F)
    await warm(P, cF, F, cP)
    const s0 = await stockOf(P)
    expect(await L.take(s0)).toBe('applied')
    expect(outcome(await exchange(L, cF, F, 'over the first channel'))).toBe('went')
    const first = channelOf(await P.read()).open
    const again = await met(P, F)
    const st = await P.read()
    // what the phone holds after the second meeting settled
    expect(again.a).not.toBe(cF)
    expect(Object.keys(st.contacts)).toEqual([cF])
    expect(st.contacts[cF].aliases).toEqual([again.a])
    const ch = channelOf(st)
    expect(ch.retired.map((t: any) => t.ownPairLabel)).toEqual([first.ownPairLabel])
    expect(ch.open.ownPairLabel).not.toBe(first.ownPairLabel)
    expect(ch.rel.activeHead).toBe(ch.open.ownPairLabel)
    const s1 = await stockOf(P)
    expect(STOCK.filter((p) => JSON.stringify(s0.parts[p]) !== JSON.stringify(s1.parts[p]))).toEqual(['contacts', 'relationships', 'addresses', 'messages.ready'])
    // with the stock from before
    const out = await exchange(L, cF, await copyOf(F), 'with the stock from before')
    expect([out.sent, out.envelope.rkid, out.receiver, out.reason, out.shown]).toEqual([true, first.counterpartKeyAgreement, 'failed', 'validation-failed', false])
    const inn = await exchange(await copyOf(F), again.b, L, 'to the stock from before')
    expect([inn.receiver, inn.reason, inn.shown]).toEqual(['failed', 'malformed', false])
    // with the new stock: both ids name the one contact, and the envelope goes to the key of the new channel
    expect(await L.take(s1)).toBe('applied')
    for (const id of [cF, again.a]) {
      const x = await exchange(L, id, F, 'with the new stock')
      expect(outcome(x), id).toBe('went')
      expect(x.envelope.rkid, id).toBe(ch.open.counterpartKeyAgreement)
    }
    expect(outcome(await exchange(F, again.b, L, 'with the new stock, back'))).toBe('went')
  }, 60_000)

  test('a send under way over the old channel when the friend is met again: the friend refuses it; it stays in the laptop\'s outbox as submitted, and when it is due the laptop hands out the same message again to the old channel\'s key, as its second attempt, and makes no other', async () => {
    const { P, F, cF } = await pair()
    const L = await Laptop.start(P.fill)
    await L.take(await stockOf(P))
    const first = channelOf(await P.read()).open
    const under = ok(await L.h.sendMessage(cF, 'sent over the old channel, not yet delivered', at()))
    const digest = ev(under, 'message.sent')[0].digest
    await met(P, F)
    const late = await F.h.receive(under.outbound[0].envelope, tick())
    expect([late.disposition, late.reason, ev(late, 'message.received').length]).toEqual(['failed', 'validation-failed', 0])
    expect(await L.take(await stockOf(P))).toBe('applied')
    const before = (await L.h.deliveryStatus(digest)).items[0]
    expect([before.status, before.attempt]).toEqual(['submitted', 1])
    expect(Object.keys((await L.read()).outbox)).toEqual([digest])
    const due = (await L.h.resume(before.nextAttemptAt + 1)).outbound
    expect(due.map((o: any) => [short(o.type), o.envelope.rkid])).toEqual([['message/0.1', first.counterpartKeyAgreement]])
    const after = (await L.h.deliveryStatus(digest)).items[0]
    expect([after.status, after.attempt]).toEqual(['submitted', 2])
    expect(Object.keys((await L.read()).outbox)).toEqual([digest])           // the one order, no second
    const again = await F.h.receive(due[0].envelope, tick())
    expect([again.disposition, again.reason]).toEqual(['failed', 'validation-failed'])
  }, 60_000)

  test('an older stock does nothing; put in place by force it breaks the exchange again, which is what the rule prevents', async () => {
    const { P, F, cF } = await pair()
    const L = await Laptop.start(P.fill)
    const s0 = await stockOf(P)
    await L.take(s0)
    await met(P, F)
    const s1 = await stockOf(P)
    await L.take(s1)
    expect(await L.take(s0)).toBe('older')
    expect(outcome(await exchange(L, cF, await copyOf(F), 'after an older stock came again'))).toBe('went')
    expect(await L.take(s1)).toBe('same')
    expect(await L.take({ rev: s1.rev, parts: Object.fromEntries(Object.entries(s1.parts).reverse()) })).toBe('same')   // the order of members is no difference
    expect(await L.take({ rev: s1.rev, parts: { ...s1.parts, contacts: {} } })).toBe('conflict')
    expect(outcome(await exchange(L, cF, await copyOf(F), 'after a conflicting stock of the same revision'))).toBe('went')
    expect(await L.take(s0, { force: true })).toBe('applied')
    const broken = await exchange(L, cF, await copyOf(F), 'with the older stock forced in')
    expect([broken.receiver, broken.reason]).toEqual(['failed', 'validation-failed'])
  }, 60_000)

  test('a message delivered over the old channel: its acknowledgement and the new stock in either order end the same, delivered; after a restart and the older stock offered again the next send goes to the key of the new channel', async () => {
    const ends: any[] = []
    for (const order of ['acknowledgement first', 'stock first']) {
      const { P, F, cF } = await pair()
      const L = await Laptop.start(P.fill)
      const s0 = await stockOf(P)
      await L.take(s0)
      const sent = ok(await L.h.sendMessage(cF, 'delivered over the old channel', at()))
      const digest = ev(sent, 'message.sent')[0].digest
      const g = await F.h.receive(sent.outbound[0].envelope, tick())
      expect(g.disposition).toBe('unique')
      const ack = g.outbound.find(isAck)
      const again = await met(P, F)
      const s1 = await stockOf(P)
      const steps: string[] = []
      const takeAck = async (): Promise<void> => { steps.push('ack ' + (await L.h.receive(ack.envelope, tick())).disposition) }
      const takeStock = async (): Promise<void> => { steps.push('stock ' + await L.take(s1)) }
      if (order === 'acknowledgement first') { await takeAck(); await takeStock() } else { await takeStock(); await takeAck() }
      await L.reopen()
      const older = await L.take(s0)
      const status = (await L.h.deliveryStatus(digest)).items?.[0]?.status
      const next = await exchange(L, again.a, F, 'over the new channel')
      const idle = (await L.h.resume(tick())).outbound.filter((o: any) => !isAck(o)).length
      ends.push({ steps: steps.sort(), older, status, next: outcome(next), toNewKey: next.envelope.rkid === channelOf(await P.read()).open.counterpartKeyAgreement, idle })
    }
    expect(ends[0]).toEqual({ steps: ['ack unique', 'stock applied'], older: 'older', status: 'delivered', next: 'went', toNewKey: true, idle: 0 })
    expect(ends[1]).toEqual(ends[0])
  }, 60_000)
})

describe('the contact stock: where it does not carry as the bench cuts it', () => {
  test('a block: with the needed parts alone the laptop writes to a contact the phone blocked and shows its message; with the phone\'s blocks in the stock it refuses to write and shows nothing, and it still acknowledges, as the phone does', async () => {
    const { P, F, cF, cP } = await pair()
    ok(await P.h.block(cF, at()))
    expect((await P.h.sendMessage(cF, 'x', at())).code).toBe('blocked')
    const fromBlocked = ok(await F.h.sendMessage(cP, 'from the blocked contact', at())).outbound[0].envelope
    const atPhone = await (await copyOf(P)).h.receive(fromBlocked, tick())
    expect([atPhone.disposition, ev(atPhone, 'message.received').length, atPhone.outbound.filter(isAck).length]).toEqual(['unique', 0, 1])

    const bare = await Laptop.start(P.fill)
    await bare.take(await stockOf(P, NEEDED), { trial: true })
    expect((await bare.h.sendMessage(cF, 'x', at())).ok).toBe(true)
    const shown = await bare.h.receive(fromBlocked, tick())
    expect([shown.disposition, ev(shown, 'message.received').length]).toEqual(['unique', 1])

    const L = await Laptop.start(P.fill)
    await L.take(await stockOf(P))
    expect((await L.h.sendMessage(cF, 'x', at())).code).toBe('blocked')
    const quiet = await L.h.receive(fromBlocked, tick())
    expect([quiet.disposition, ev(quiet, 'message.received').length, quiet.outbound.filter(isAck).length]).toEqual(['unique', 0, 1])
  }, 60_000)

  test('readiness is written by the laptop too: on a channel the stock does not hold as ready it takes the friend\'s message and can write from then on; the bench keeps that for this channel over later stocks and drops it when the channel is retired', async () => {
    const { P, F, cF, cP } = await pair()
    // a stock in which the channel is not yet ready (made here: the phone's own readiness is taken out)
    const unready = async (): Promise<any> => { const s = await stockOf(P); return { rev: s.rev, parts: { ...s.parts, 'messages.ready': [] } } }
    const L = await Laptop.start(P.fill)
    await L.take(await unready())
    expect((await L.h.sendMessage(cF, 'x', at())).code).toBe('not-ready')
    expect(outcome(await exchange(F, cP, L, 'the first message on this channel, taken by the laptop'))).toBe('went')
    const label = channelOf(await P.read()).open.ownPairLabel
    expect((await L.read()).messages.ready).toEqual([label])                // a part of the stock, written by the laptop
    expect(outcome(await exchange(L, cF, F, 'now ready'))).toBe('went')
    ok(await P.h.setProfile({ name: 'P' }, at()))                           // the phone moves on, so that its next stock is a later one
    expect(await L.take(await unready())).toBe('applied')
    expect((await L.read()).messages.ready).toEqual([label])                // kept: earned here, and the channel is still open
    expect(outcome(await exchange(L, cF, F, 'still ready after a later stock'))).toBe('went')
    await met(P, F)
    expect(await L.take(await unready())).toBe('applied')
    expect((await L.read()).messages.ready).toEqual([])                     // the channel is retired: not passed on to the new one
    expect((await L.h.sendMessage(cF, 'x', at())).code).toBe('not-ready')
  }, 60_000)

  test('a stock read in the middle of an encounter: the laptop\'s resume makes trust documents of its own out of it (star, group-star) and writes the relationship; nothing of the phone was copied, the laptop did the phone\'s work', async () => {
    const { P } = await pair()
    const G = await mk(++fills)
    const shown = ok(await G.h.show(at({ name: 'G' })))
    ok(await P.h.scan(ev(shown, 'encounter.shown')[0].card, at({ name: 'P' })))   // the bundle is not delivered yet
    const L = await Laptop.start(P.fill)
    await L.take(await stockOf(P))
    const before = await L.read()
    const made = (await L.h.resume(tick())).outbound
    expect(made.map((o: any) => short(o.type))).toEqual(['star/0.2', 'group-star/0.1'])
    const changed = differs(before, await L.read())
    expect(changed).toContain('relationships')
    expect(changed).toContain('outbox')
  }, 60_000)

  test('retired is not lost: while the phone holds the old channel\'s key the laptop takes a late acknowledgement for it; once the phone has let the key go (100 days later) and the laptop has that stock, the same acknowledgement cannot be opened and the message stays submitted', async () => {
    const run = async (days: number): Promise<any> => {
      const { P, F, cF } = await pair()
      const L = await Laptop.start(P.fill)
      await L.take(await stockOf(P))
      const sent = ok(await L.h.sendMessage(cF, 'delivered over the old channel', at()))
      const ack = (await F.h.receive(sent.outbound[0].envelope, tick())).outbound.find(isAck)
      await met(P, F)
      const held = Object.keys((await P.read()).addresses.keys).length
      if (days) { await P.h.tick(tick(days * 86_400_000)); await P.h.resume(tick()) }
      const st = await P.read()
      await L.take(await stockOf(P))
      const got = await L.h.receive(ack.envelope, tick())
      return { keysLetGo: held - Object.keys(st.addresses.keys).length, tombstones: st.addresses.tombstones.length, ack: got.disposition, reason: got.reason, status: (await L.h.deliveryStatus(ev(sent, 'message.sent')[0].digest)).items[0].status }
    }
    expect(await run(0)).toEqual({ keysLetGo: 0, tombstones: 0, ack: 'unique', reason: undefined, status: 'delivered' })
    expect(await run(100)).toEqual({ keysLetGo: 1, tombstones: 1, ack: 'failed', reason: 'decryption-failed', status: 'submitted' })
  }, 60_000)
})
