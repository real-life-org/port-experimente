// @ts-nocheck
// What the friend gets when two devices of a person acknowledge one document, with real holders
// (src/lab/log-foundation/ENCOUNTER.md, "Two devices acknowledge one document").
import { describe, expect, test } from 'vitest'
import { copy, genesis, replica, write } from '../src/lab/log-foundation/graph'
import { catchUp, fetchContents } from '../src/lab/log-foundation/exchange'
import { devices, mayServe } from '../src/lab/log-foundation/rules'
import { act, applyOpen, device, engine, short, take, verdicts } from '../src/lab/log-foundation/encounter'

let clock = Date.parse('2026-10-15T09:00:00Z')
const tick = () => (clock += 10_000)
let seeds = 260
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
const ackOf = (out) => { const a = out.filter((o) => short(o.type) === 'delivery-ack/0.1'); expect(a.length).toBe(1); return a[0] }
const bytes = (o) => JSON.stringify(o.envelope)
/** the friend's holder takes one document: what it says of it, what it tells the friend's app, and how many
 *  entries it keeps more than before to know documents again */
async function friendTakes (w, o) {
  const before = Object.keys((await w.B.read()).effects).length
  const r = await w.B.h.receive(o.envelope, tick())
  return { disposition: r.disposition, told: (r.events ?? []).map((e) => e.type), kept: Object.keys((await w.B.read()).effects).length - before }
}
/** two devices take the same message in, apart, and each acknowledges */
async function twoAcknowledge (o = {}) {
  const w = await met(false)
  w.two.fromDocument = w.three.fromDocument = o.fromDocument === true
  const m = await w.says('m1')
  if (o.otherSecret) w.three.seed = `${w.three.seed}|another`     // (only what the bench derives from here on)
  if (o.sameTime) { const t = tick() + 5000; w.two.clock = () => t; w.three.clock = () => t }
  const a = await take(w.two, m.envelope, m.type), b = await take(w.three, m.envelope, m.type)
  expect([a.disposition, b.disposition]).toEqual(['unique', 'unique'])
  const x = ackOf(a.outbound), y = ackOf(b.outbound)
  return { w, x, y, first: await friendTakes(w, x), second: await friendTakes(w, y) }
}
const NEW = { disposition: 'unique', told: ['delivery.status'], kept: 1 }

describe('two devices acknowledge one document', () => {
  test('one device, and the carrier delivers the message twice, by the way a document takes in the bench (`take`): the device knows the envelope from its log, makes no second entry and acknowledges once. One document arrives at the friend', async () => {
    const w = await met(false)
    const m = await w.says('m1')
    const first = await take(w.two, m.envelope, m.type)
    const again = await take(w.two, m.envelope, m.type)
    expect([first.disposition, again.disposition, again.outbound]).toEqual(['unique', 'in the log', []])
    const arrive = first.outbound.filter((o) => short(o.type) === 'delivery-ack/0.1')
    expect(arrive.length).toBe(1)
    expect(await friendTakes(w, arrive[0])).toEqual(NEW)
  }, 120_000)

  test('a comparison apart from that way: the holder alone, asked twice with one envelope (a device without the log before its holder). It acknowledges twice, in two envelopes; the friend\'s holder knows the second for the first (`duplicate-known`), keeps nothing more and tells the app nothing. Two documents arrive at the friend', async () => {
    const w = await met(false)
    const m = await w.says('m1')
    const first = ackOf((await take(w.two, m.envelope, m.type)).outbound)
    expect(await friendTakes(w, first)).toEqual(NEW)
    const again = ackOf((await w.two.e.h.receive(m.envelope, tick())).outbound ?? [])
    expect(bytes(again)).not.toBe(bytes(first))
    expect(await friendTakes(w, again)).toEqual({ disposition: 'duplicate-known', told: [], kept: 0 })
  }, 120_000)

  test('two devices, as the bench stands: two acknowledgements that are two documents. The friend\'s holder takes both as new and keeps an entry for each; the friend\'s app is told once. So the person behind the app sees nothing; software on the friend\'s side gets two arrivals where one device gives one, and two new documents where a holder asked twice gives one new and one known', async () => {
    const r = await twoAcknowledge()
    expect(bytes(r.x)).not.toBe(bytes(r.y))
    expect([r.first, r.second]).toEqual([NEW, { disposition: 'unique', told: [], kept: 1 }])
  }, 120_000)

  test('tried: the acknowledgement is made from the document alone (what the library draws comes from the document and a secret of the person, and both devices take the same time). The two devices then make the same envelope, byte for byte, and the friend\'s holder knows the second for the first. Two documents still arrive, where one device gives one. Either half alone does not do it', async () => {
    const both = await twoAcknowledge({ fromDocument: true, sameTime: true })
    expect(bytes(both.x)).toBe(bytes(both.y))
    expect([both.first, both.second]).toEqual([NEW, { disposition: 'duplicate-known', told: [], kept: 0 }])
    for (const half of [{ fromDocument: true }, { sameTime: true }]) {
      const r = await twoAcknowledge(half)
      expect(bytes(r.x), JSON.stringify(half)).not.toBe(bytes(r.y))
      expect([r.first, r.second], JSON.stringify(half)).toEqual([NEW, { disposition: 'unique', told: [], kept: 1 }])
    }
    // (and the two devices, once they have met, hold the same, without either starting over)
    await sync(both.w.two, both.w.three); await sync(both.w.three, both.w.two)
    expect([await same(both.w.two, both.w.three), both.w.two.restarted + both.w.three.restarted]).toEqual([true, 0])
  }, 240_000)

  test('the secret counts: with the same document and the same time, a holder whose secret is another (as another person\'s is, or that of someone who only knows the document) draws something else, so what the library draws cannot be told from the document alone', async () => {
    const r = await twoAcknowledge({ fromDocument: true, sameTime: true, otherSecret: true })
    expect(bytes(r.x)).not.toBe(bytes(r.y))
    expect([r.first, r.second]).toEqual([NEW, { disposition: 'unique', told: [], kept: 1 }])
  }, 120_000)

  test('named as a limit: with the acknowledgement made from the document, the friend\'s side still gets one envelope twice, where one device gives it once. Whether that tells two devices is undetermined here: a carrier that delivers one envelope twice gives the same picture, to the byte and in what the holder says', async () => {
    const both = await twoAcknowledge({ fromDocument: true, sameTime: true })
    const again = await friendTakes(both.w, both.x)             // the carrier delivers the first envelope twice
    expect([bytes(both.x) === bytes(both.y), again]).toEqual([true, { disposition: 'duplicate-known', told: [], kept: 0 }])
  }, 120_000)
})
