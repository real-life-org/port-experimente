// @ts-nocheck
// Two devices of a person act apart in one relation, with real holders
// (src/lab/log-foundation/ENCOUNTER.md, "Two devices act apart in one relation").
import { describe, expect, test } from 'vitest'
import { copy, genesis, replica, write } from '../src/lab/log-foundation/graph'
import { catchUp, fetchContents } from '../src/lab/log-foundation/exchange'
import { devices, mayServe } from '../src/lab/log-foundation/rules'
import { act, applyOpen, device, engine, short, take, verdicts } from '../src/lab/log-foundation/encounter'

let clock = Date.parse('2026-10-15T09:00:00Z')
const tick = () => (clock += 10_000)
let seeds = 160
let acts = 0
const party = (as) => ({ as, gate: mayServe })
const texts = async (h) => (await h.inbox()).map((m) => m.text)
const cardOf = (r) => r.events.find((e) => e.type === 'encounter.shown').card
async function sync (to, from) {
  for (let i = 0; i < 2; i++) { catchUp(to.r, from.r, 50, [], party(to.key)); fetchContents(to.r, from.r, party(to.key)) }
  return applyOpen(to)
}
function differences (a, b, path = 'state', out = []) {
  if (JSON.stringify(a) === JSON.stringify(b)) return out
  if (a && b && typeof a === 'object' && typeof b === 'object' && !Array.isArray(a) && !Array.isArray(b)) { for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) differences(a[k], b[k], path + '.' + k, out) } else out.push(path)
  return out
}
const same = async (x, y) => differences(await x.e.read(), await y.e.read()).length === 0
async function carry (d, B, toB) {
  for (let round = 0; round < 30 && toB.length; round++) {
    const toA = []
    for (const o of toB) {
      const got = await B.h.receive(o.envelope, tick())
      toA.push(...(got.outbound ?? []))
      const p = (await B.h.prompts()).find((x) => x.kind === 'encounter-confirm')
      if (p) toA.push(...(await B.h.decide(p.id, 'accept', { when: tick(), actId: 'b-decide-' + (++acts) })).outbound)
    }
    toA.push(...(await B.h.resume(tick())).outbound)
    toB = []
    for (const o of toA) toB.push(...(await take(d, o.envelope, o.type)).outbound)
  }
}
async function met (inOrder, meet = true) {
  const seed = ++seeds
  const base = replica(genesis('founder', 'person', { founder: 'founder' }))
  for (const k of ['dev-1', 'dev-2', 'dev-3']) write(base, 'founder', 'admit', { device: k, caps: ['write'] })
  const [one, two, three] = await Promise.all(['dev-1', 'dev-2', 'dev-3'].map((k) => device(k, copy(base), seed, tick)))
  for (const d of [one, two, three]) d.inOrder = inOrder
  const B = await engine(++seeds)
  await B.h.foundPersonalCommunity({ name: 'Bea' }, { when: tick(), actId: 'found' })
  await act(one, { act: 'found', name: 'Al' })
  if (!meet) { await sync(two, one); await sync(three, one) }
  const toFriend0 = async (out) => { const seen = []; for (const o of out) { const r = await B.h.receive(o.envelope, tick()); if (r.disposition !== 'duplicate-known') seen.push(`${short(o.type)} ${r.disposition}${r.reason ? ' ' + r.reason : ''}`) } return seen }
  if (!meet) return { seed, one, two, three, B, toFriend: toFriend0, says: async () => undefined, contact: 'none' }
  const shown = await B.h.show({ when: tick(), actId: 'b-show-' + (++acts), name: 'Bea' })
  await carry(one, B, (await act(one, { act: 'scan', card: cardOf(shown), name: 'Al' })).outbound)
  await sync(two, one); await sync(three, one)
  const contact = (await one.e.h.contacts())[0].id
  const says = async (text) => (await B.h.sendMessage((await B.h.contacts())[0].id, text, { when: tick(), actId: 'bm' + (++acts) })).outbound.filter((o) => short(o.type) === 'message/0.1')[0]
  const acks = []
  const toFriend = async (out) => { const seen = []; for (const o of out) { const r = await B.h.receive(o.envelope, tick()); acks.push(...(r.outbound ?? [])); if (r.disposition !== 'duplicate-known') seen.push(`${short(o.type)} ${r.disposition}${r.reason ? ' ' + r.reason : ''}`) } return seen }
  return { seed, one, two, three, B, contact, says, toFriend, acks }
}
/** the two devices that acted apart hear of each other */
async function meetAgain (w) { await sync(w.two, w.three); await sync(w.three, w.two); await sync(w.two, w.three) }
/** a device with an empty holder runs the log the two devices now have, in its order */
async function fresh (w) { const d = await device('dev-1', copy(w.two.r), w.seed, tick); await applyOpen(d); return d }
const inOrderOfLog = (d) => { const order = devices(d.r).replay.map((e) => e.id); return JSON.stringify(d.applied.filter((id) => order.includes(id))) === JSON.stringify(order) }
const contacts = async (h) => (await h.contacts()).map((c) => c.verification)
const asked = async (d) => (await d.e.h.prompts()).filter((p) => p.kind === 'encounter-confirm').map((p) => p.id)
/** afterwards the person writes on each of the two devices, and the friend takes it */
async function bothStillWrite (w) {
  const out = []
  for (const d of [w.two, w.three]) {
    const m = await act(d, { act: 'message', contact: (await d.e.h.contacts())[0]?.id ?? 'none', text: 'after from ' + d.key })
    out.push((await w.toFriend(m.outbound)).filter((x) => x === 'message/0.1 unique').length)
    await sync(d === w.two ? w.three : w.two, d)
  }
  return out
}
/** the person shows on one device, the friend scans, the request reaches `at` */
async function requested (w, on, at) {
  const shown = await act(on, { act: 'show', name: 'Al' })
  const sc = await w.B.h.scan(cardOf(shown.result), { when: tick(), actId: 'b-scan-' + (++acts), name: 'Bea' })
  const seen = [], out = []
  for (const o of sc.outbound) { const r = await take(at, o.envelope, o.type); seen.push(`${short(o.type)} ${r.disposition}`); out.push(...r.outbound) }
  return { seen, out, card: shown.result.entry }
}
/** runs worlds until both orders of two entries written beside each other were seen (the one order of the log
 *  says nothing of time: which of the two stands first is arbitrary) */
async function bothOrders (make) {
  const seen = {}
  for (let n = 0; n < 40 && Object.keys(seen).length < 2; n++) { const x = await make(); seen[x.first] ??= x }
  expect(Object.keys(seen).length).toBe(2)
  return seen
}
const apart = {
  'both write': async (w) => {
    const a = await act(w.two, { act: 'message', contact: w.contact, text: 'from two' })
    const b = await act(w.three, { act: 'message', contact: w.contact, text: 'from three' })
    return { friendTook: [...await w.toFriend(a.outbound), ...await w.toFriend(b.outbound)], shown: [], friendShows: ['from two', 'from three'] }
  },
  'each takes another document': async (w) => {
    const m1 = await w.says('m1'), m2 = await w.says('m2')
    const a = await take(w.two, m1.envelope, m1.type), b = await take(w.three, m2.envelope, m2.type)
    expect([a.disposition, b.disposition]).toEqual(['unique', 'unique'])
    return { friendTook: [...await w.toFriend(a.outbound), ...await w.toFriend(b.outbound)], shown: ['m1', 'm2'], friendShows: [] }
  },
  'both take the same document': async (w) => {
    const m1 = await w.says('m1')
    const a = await take(w.two, m1.envelope, m1.type), b = await take(w.three, m1.envelope, m1.type)
    expect([a.disposition, b.disposition]).toEqual(['unique', 'unique'])
    return { friendTook: [...await w.toFriend(a.outbound), ...await w.toFriend(b.outbound)], shown: ['m1'], friendShows: [] }
  },
  'one writes, the other takes a document': async (w) => {
    const m1 = await w.says('m1')
    const a = await act(w.two, { act: 'message', contact: w.contact, text: 'from two' })
    const b = await take(w.three, m1.envelope, m1.type)
    return { friendTook: [...await w.toFriend(a.outbound), ...await w.toFriend(b.outbound)], shown: ['m1'], friendShows: ['from two'] }
  },
}

describe('two devices act apart in one relation', () => {
  for (const [name, run] of Object.entries(apart)) {
    test(`${name}: what the person and the friend see is the same either way (the same messages on both devices, the friend refuses nothing, both devices write on). The holders differ where each device goes on with what it has, and are the same, and the same as a holder that runs the log from the start, where a device starts over when an entry comes to stand before one it has run`, async () => {
      for (const inOrder of [false, true]) {
        const w = await met(inOrder)
        const seen = await run(w)
        expect(seen.friendTook.filter((x) => !x.endsWith(' unique')), String(inOrder)).toEqual([])
        await meetAgain(w)
        const f = await fresh(w)
        expect([await texts(w.two.e.h), await texts(w.three.e.h), await texts(f.e.h), (await texts(w.B.h))]).toEqual([seen.shown, seen.shown, seen.shown, seen.friendShows])
        expect([await same(w.two, w.three), await same(w.two, f), await same(w.three, f)].every((x) => x)).toBe(inOrder)
        expect([inOrderOfLog(w.two), inOrderOfLog(w.three)].every((x) => x)).toBe(inOrder)
        expect(w.two.restarted + w.three.restarted).toBe(inOrder ? 1 : 0)
        expect(await bothStillWrite(w)).toEqual([1, 1])
        expect(await same(w.two, w.three)).toBe(inOrder)
        // (what a device had sent before it started over went out once: the friend has each message once)
        expect(await texts(w.B.h)).toEqual([...seen.friendShows, 'after from dev-2', 'after from dev-3'])
      }
    }, 240_000)
  }

  test('the person accepts on one device and declines on the other, apart. Where each device goes on with what it has, the two show the contact differently for good. Where a device starts over, both show the same: the decision that stands first in the log holds, the other is refused. Named as a limit: where the declining holds, the acceptance has gone out all the same, and the friend has the contact as confirmed', async () => {
    const world = async (inOrder) => {
      const w = await met(inOrder, false)
      const rq = await requested(w, w.one, w.one)
      await w.toFriend(rq.out)
      await sync(w.two, w.one); await sync(w.three, w.one)
      const yes = await act(w.two, { act: 'decide', prompt: (await asked(w.two))[0], choice: 'accept' })
      const no = await act(w.three, { act: 'decide', prompt: (await asked(w.three))[0], choice: 'decline' })
      expect([yes.result.ok, no.result.ok]).toEqual([true, true])
      const [accepting, declining] = [w.two, w.three].map((x) => devices(x.r).replay.filter((e) => e.writer === x.key).at(-1).id)
      await w.toFriend(yes.outbound); await w.toFriend(no.outbound)
      await meetAgain(w)
      const rp = devices(w.two.r).replay.map((e) => e.id)
      return { w, first: rp.indexOf(accepting) < rp.indexOf(declining) ? 'the acceptance first' : 'the declining first' }
    }
    // each goes on with what it has
    const kept = (await world(false)).w
    expect([await contacts(kept.two.e.h), await contacts(kept.three.e.h), await contacts(kept.B.h)]).toEqual([['mutual'], ['incoming'], ['mutual']])
    expect(await same(kept.two, kept.three)).toBe(false)
    // a device starts over
    const seen = await bothOrders(() => world(true))
    const a = seen['the acceptance first'].w, d = seen['the declining first'].w
    expect([await contacts(a.two.e.h), await contacts(a.three.e.h), await contacts(a.B.h)]).toEqual([['mutual'], ['mutual'], ['mutual']])
    expect([await contacts(d.two.e.h), await contacts(d.three.e.h), await contacts(d.B.h)]).toEqual([['incoming'], ['incoming'], ['mutual']])
    for (const w of [a, d]) {
      expect([await same(w.two, w.three), await same(w.two, await fresh(w))]).toEqual([true, true])
      expect([await asked(w.two), await asked(w.three)]).toEqual([[], []])
      const v = devices(w.two.r).replay.filter((e) => e.kind === 'act' && e.body.act === 'decide').map((e) => verdicts(w.two)[e.id])
      expect(v).toEqual(['done', 'refused: unknown-prompt'])
      expect(await bothStillWrite(w)).toEqual([1, 1])
    }
  }, 600_000)

  test('the person accepts on both devices, apart: one contact, confirmed on both sides, either way; the second acceptance in the log is refused where a device starts over', async () => {
    for (const inOrder of [false, true]) {
      const w = await met(inOrder, false)
      const rq = await requested(w, w.one, w.one)
      await w.toFriend(rq.out)
      await sync(w.two, w.one); await sync(w.three, w.one)
      const a = await act(w.two, { act: 'decide', prompt: (await asked(w.two))[0], choice: 'accept' })
      const b = await act(w.three, { act: 'decide', prompt: (await asked(w.three))[0], choice: 'accept' })
      const friendTook = [...await w.toFriend(a.outbound), ...await w.toFriend(b.outbound)]
      expect(friendTook.filter((x) => x.startsWith('encounter-credential-delivery'))).toEqual(['encounter-credential-delivery/0.1 unique', 'encounter-credential-delivery/0.1 unique'])
      await meetAgain(w)
      expect([await contacts(w.two.e.h), await contacts(w.three.e.h), await contacts(w.B.h)]).toEqual([['mutual'], ['mutual'], ['mutual']])
      expect(await same(w.two, w.three)).toBe(inOrder)
      expect(await bothStillWrite(w)).toEqual([1, 1])
    }
  }, 240_000)

  test('the person shows the card on one device, and the friend\'s request reaches another that has not heard of the card: that device refuses the document. Where each goes on with what it has, it has the request only once the friend, who has no receipt, offers the document again. Where a device starts over, both orders of the log end with the request on both devices: with the card first at once, with the document first when the friend, who has no receipt, offers it again', async () => {
    const world = async (inOrder) => {
      const w = await met(inOrder, false)
      const rq = await requested(w, w.two, w.three)
      expect(rq.seen).toEqual(['encounter-bundle/0.1 failed malformed'])
      await meetAgain(w)
      const rp = devices(w.two.r).replay
      return { w, first: rp.findIndex((e) => e.kind === 'act' && e.body.act === 'show') < rp.findIndex((e) => e.kind === 'took') ? 'the card first' : 'the document first' }
    }
    const offersAgain = async (w) => { for (const o of (await w.B.h.resume(tick() + 60_000)).outbound) await take(w.two, o.envelope, o.type); await sync(w.three, w.two) }
    const kept = (await world(false)).w
    expect([(await asked(kept.two)).length, (await asked(kept.three)).length, await contacts(kept.three.e.h)]).toEqual([1, 0, []])
    await offersAgain(kept)
    expect([(await asked(kept.two)).length, (await asked(kept.three)).length, await contacts(kept.three.e.h), await same(kept.two, kept.three)]).toEqual([1, 1, ['incoming'], false])
    const seen = await bothOrders(() => world(true))
    const card = seen['the card first'].w, doc = seen['the document first'].w
    expect([(await asked(card.two)).length, (await asked(card.three)).length]).toEqual([1, 1])
    expect([(await asked(doc.two)).length, (await asked(doc.three)).length]).toEqual([0, 0])
    await offersAgain(doc)
    for (const w of [card, doc]) {
      expect([(await asked(w.two)).length, (await asked(w.three)).length, await contacts(w.two.e.h), await contacts(w.three.e.h)]).toEqual([1, 1, ['incoming'], ['incoming']])
      expect(await same(w.two, w.three)).toBe(true)
      // and the person answers on the device that had refused the document
      const yes = await act(w.three, { act: 'decide', prompt: (await asked(w.three))[0], choice: 'accept' })
      await carry(w.three, w.B, yes.outbound)
      await sync(w.two, w.three)
      expect([await contacts(w.two.e.h), await contacts(w.three.e.h), await contacts(w.B.h)]).toEqual([['mutual'], ['mutual'], ['mutual']])
    }
  }, 600_000)

  test('the person removes the contact on one device and writes to it on the other, apart: the contact is gone on both devices either way, and the message has gone out. The friend has the message and the contact: removing a contact sends nothing in this version of the library', async () => {
    for (const inOrder of [false, true]) {
      const w = await met(inOrder)
      const gone = await act(w.two, { act: 'depart', contact: w.contact })
      const m = await act(w.three, { act: 'message', contact: w.contact, text: 'from three' })
      expect([gone.result.ok, gone.outbound, m.result.ok]).toEqual([true, [], true])
      expect(await w.toFriend(m.outbound)).toEqual(['message/0.1 unique'])
      await meetAgain(w)
      expect([await contacts(w.two.e.h), await contacts(w.three.e.h), await contacts(w.B.h), await texts(w.B.h)]).toEqual([[], [], ['mutual'], ['from three']])
      expect(await same(w.two, w.three)).toBe(inOrder)
    }
  }, 240_000)

  test('named as a limit of starting over: both write, and the log puts the two messages against the order of their times. The device that starts over then holds its own message in another form than the one that went out: the friend\'s receipt for it is refused, on every device alike. With the log in the order of the times both receipts are taken. Going on, the device that wrote takes its receipt, and the device that wrote later refuses the receipt for the earlier message, whichever way the log has the two', async () => {
    const world = async (inOrder) => {
      const w = await met(inOrder)
      const a = await act(w.two, { act: 'message', contact: w.contact, text: 'from two' })
      const b = await act(w.three, { act: 'message', contact: w.contact, text: 'from three' })
      await w.toFriend(a.outbound)
      const forTwo = w.acks.splice(0)
      await w.toFriend(b.outbound)
      const forThree = w.acks.splice(0)
      expect([forTwo.map((o) => short(o.type)), forThree.map((o) => short(o.type))]).toEqual([['delivery-ack/0.1'], ['delivery-ack/0.1']])
      await meetAgain(w)
      const rp = devices(w.two.r).replay
      const first = rp.findIndex((e) => e.writer === 'dev-2' && e.body.act === 'message') < rp.findIndex((e) => e.writer === 'dev-3' && e.body.act === 'message') ? 'in the order of the times' : 'against the order of the times'
      // each receipt reaches the device that wrote the message
      const two = (await take(w.two, forTwo[0].envelope, forTwo[0].type)).disposition
      const three = (await take(w.three, forThree[0].envelope, forThree[0].type)).disposition
      await meetAgain(w)
      const receipts = (d) => devices(d.r).replay.slice(-2).map((e) => verdicts(d)[e.id]).sort()
      return { w, first, at: { two, three }, receipts: [receipts(w.two), receipts(w.three)], started: [w.two.restarted, w.three.restarted] }
    }
    const kept = await bothOrders(() => world(false))
    const seen = await bothOrders(() => world(true))
    const ok = ['unique', 'unique'], one = ['failed validation-failed', 'unique']
    // going on: the device that wrote later ran the earlier message behind its own, so against its time, whichever
    // way the log has the two; it has that message in another form, and refuses the receipt for it, alone
    expect([kept['in the order of the times'].at, kept['in the order of the times'].receipts]).toEqual([{ two: 'unique', three: 'unique' }, [ok, one]])
    expect([kept['against the order of the times'].at, kept['against the order of the times'].receipts]).toEqual([{ two: 'unique', three: 'unique' }, [ok, one]])
    // starting over: every device alike
    expect([seen['in the order of the times'].at, seen['in the order of the times'].receipts]).toEqual([{ two: 'unique', three: 'unique' }, [ok, ok]])
    expect([seen['against the order of the times'].at, seen['against the order of the times'].receipts]).toEqual([{ two: 'failed validation-failed', three: 'unique' }, [one, one]])
    for (const x of Object.values(seen)) expect(await same(x.w.two, x.w.three)).toBe(true)
    // (the friend has both messages either way)
    for (const x of [...Object.values(seen), ...Object.values(kept)]) expect(await texts(x.w.B.h)).toEqual(['from two', 'from three'])
  }, 600_000)
})
