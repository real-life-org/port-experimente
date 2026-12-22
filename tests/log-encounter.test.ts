// @ts-nocheck
// An encounter on several devices of one person, with real holders of the published library
// (src/lab/log-foundation/ENCOUNTER.md).
import { describe, expect, test } from 'vitest'
import { copy, genesis, replica, takeContent, whole, write } from '../src/lab/log-foundation/graph'
import { catchUp, fetchContents } from '../src/lab/log-foundation/exchange'
import { devices, mayServe } from '../src/lab/log-foundation/rules'
import { act, applyOpen, device, engine, short, take, verdicts } from '../src/lab/log-foundation/encounter'

let clock = Date.parse('2026-10-15T09:00:00Z')
const tick = () => (clock += 10_000)
let seeds = 20
const party = (as) => ({ as, gate: mayServe })

/** a person with two devices admitted, each with its own replica of the person's log and its own empty holder */
async function person () {
  const seed = ++seeds
  const base = replica(genesis('founder', 'person', { founder: 'founder' }))
  write(base, 'founder', 'admit', { device: 'dev-1', caps: ['write', 'manage'] })
  write(base, 'founder', 'admit', { device: 'dev-2', caps: ['write'] })
  return { seed, base, one: await device('dev-1', copy(base), seed, tick), two: await device('dev-2', copy(base), seed, tick) }
}
/** a friend: one real holder, founded */
async function friend () {
  const e = await engine(++seeds)
  await e.h.foundPersonalCommunity({ name: 'Bea' }, { when: tick(), actId: 'found' })
  return e
}
/** one device catches up from another through the gate, entries then contents, and applies */
async function sync (to, from, limit = 50, wrong = {}) {
  for (let i = 0; i < 2; i++) { catchUp(to.r, from.r, limit, [], party(to.key)); fetchContents(to.r, from.r, party(to.key)) }
  return applyOpen(to, wrong)
}
let acts = 0
/** carries between a device and the friend until nothing moves; the friend accepts a request it is asked */
async function carry (d, B, toB) {
  const seen = []
  for (let round = 0; round < 30 && toB.length; round++) {
    const toA = []
    for (const o of toB) {
      const got = await B.h.receive(o.envelope, tick())
      seen.push(`friend: ${short(o.type)} ${got.disposition}${got.reason ? ' ' + got.reason : ''}`)
      toA.push(...(got.outbound ?? []))
      const p = (await B.h.prompts()).find((x) => x.kind === 'encounter-confirm')
      if (p) toA.push(...(await B.h.decide(p.id, 'accept', { when: tick(), actId: 'b-decide-' + (++acts) })).outbound)
    }
    toA.push(...(await B.h.resume(tick())).outbound)
    toB = []
    for (const o of toA) toB.push(...(await take(d, o.envelope, o.type)).outbound)
  }
  return seen
}
const cardOf = (r) => r.events.find((e) => e.type === 'encounter.shown').card
const refusals = (seen) => seen.filter((s) => !/ (unique|duplicate-known)$/.test(s))
/** where two holder states differ, as paths */
function differences (a, b, path = 'state', out = []) {
  if (JSON.stringify(a) === JSON.stringify(b)) return out
  if (a && b && typeof a === 'object' && typeof b === 'object' && !Array.isArray(a) && !Array.isArray(b)) { for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) differences(a[k], b[k], path + '.' + k, out) } else out.push(path)
  return out
}
/** the first device founds and meets the friend as the one who scans */
async function scanned () {
  const P = await person(), B = await friend()
  await act(P.one, { act: 'found', name: 'Al' })
  const shown = await B.h.show({ when: tick(), actId: 'b-show-' + (++acts), name: 'Bea' })
  const sc = await act(P.one, { act: 'scan', card: cardOf(shown), name: 'Al' })
  const seen = await carry(P.one, B, sc.outbound)
  return { P, B, seen }
}
/** the person writes on one device (an act in the log), the friend takes it and answers, the device takes the
 *  answer in; the other device hears of all of it by the log alone */
async function talks (d, B, other) {
  const m = await act(d, { act: 'message', contact: (await d.e.h.contacts())[0].id, text: 'hello from ' + d.key })
  const there = []
  // (with the message the library sends again what it has no receipt for yet: the friend knows those)
  for (const o of m.outbound) { const r = await B.h.receive(o.envelope, tick()); if (r.disposition !== 'duplicate-known') there.push(r.disposition) }
  const back = await B.h.sendMessage((await B.h.contacts())[0].id, 'back', { when: tick(), actId: 'msg-' + (++acts) })
  const here = []
  for (const o of back.outbound) here.push((await take(d, o.envelope, o.type)).disposition)
  await sync(other, d)
  return { sent: m.result.ok, there, here, inbox: [(await d.e.h.inbox()).length, (await other.e.h.inbox()).length], differences: differences(await d.e.read(), await other.e.read()) }
}
const talked = { sent: true, there: ['unique'], here: ['unique'], inbox: [1, 1], differences: [] }

describe('a second device, from an empty holder, by the log alone', () => {
  test('the person scans on the first device; the second device, whose holder was empty, gets the log through the gate and applies it: its whole holder state equals the first one\'s, the friend refused nothing, and when the person then writes on the second device, the friend takes it, and the answer shows on both', async () => {
    const { P, B, seen } = await scanned()
    expect(refusals(seen)).toEqual([])
    expect((await P.two.e.read()).register?.community ?? null).toBe(null)      // empty: not even founded
    for (const limit of [1]) await sync(P.two, P.one, limit)
    expect(whole(P.two.r)).toBe(true)
    expect(verdicts(P.two)).toEqual(verdicts(P.one))
    expect(differences(await P.one.e.read(), await P.two.e.read())).toEqual([])
    const [c1, c2] = [await P.one.e.h.contacts(), await P.two.e.h.contacts()]
    expect([c1.length, c2[0].id, c2[0].verification]).toEqual([1, c1[0].id, 'mutual'])
    // what the second device would have sent stays in the house
    expect(P.two.withheld.length).toBeGreaterThan(0)
    // what the log carries for one encounter
    const replay = devices(P.one.r).replay, took = replay.filter((e) => e.kind === 'took')
    const bytes = took.reduce((n, e) => n + P.one.r.contents[e.content[0]].length, 0)
    console.log(`one encounter, scanning: ${replay.length} entries (${replay.length - took.length} acts, ${took.length} documents taken in, of them ${took.filter((e) => e.body.type === 'delivery-ack/0.1').length} receipts), envelopes ${bytes} characters, the whole replica ${JSON.stringify(P.one.r).length}`)
    expect([replay.length, took.length]).toEqual([17, 15])
    expect(await talks(P.two, B, P.one)).toEqual(talked)
  }, 120_000)

  test('the person shows on the first device and answers the request there: the second device applies the log and holds the same, and can write', async () => {
    const P = await person(), B = await friend()
    await act(P.one, { act: 'found', name: 'Al' })
    const shown = await act(P.one, { act: 'show', name: 'Al' })
    const sc = await B.h.scan(cardOf(shown.result), { when: tick(), actId: 'b-scan', name: 'Bea' })
    let toB = []
    for (const o of sc.outbound) toB.push(...(await take(P.one, o.envelope, o.type)).outbound)
    const decided = await act(P.one, { act: 'decide', choice: 'accept' })
    expect(decided.result.ok).toBe(true)
    const seen = await carry(P.one, B, [...toB, ...decided.outbound])
    expect(refusals(seen)).toEqual([])
    await sync(P.two, P.one)
    expect(verdicts(P.two)).toEqual(verdicts(P.one))
    expect(differences(await P.one.e.read(), await P.two.e.read())).toEqual([])
    expect((await P.two.e.h.contacts())[0].verification).toBe('mutual')
    expect(await talks(P.two, B, P.one)).toEqual(talked)
  }, 120_000)
})

const count = (xs) => xs.reduce((m, x) => ({ ...m, [x]: (m[x] ?? 0) + 1 }), {})
const names = async (d) => (await d.e.h.contacts()).map((c) => `${c.displayName} ${c.verification}`).sort()
/** a message written on the holder directly (outside the log), to see whether the friend takes it */
async function reaches (d, F, contactId) {
  const sent = await d.e.h.sendMessage(contactId, 'x', { when: tick(), actId: 'probe-' + (++acts) })
  const got = []
  for (const o of sent.outbound ?? []) { const r = await F.h.receive(o.envelope, tick()); got.push(r.disposition) }
  return sent.ok ? got : [sent.code]
}
const fill = (to, from) => { for (let i = 0; i < 2; i++) { catchUp(to.r, from.r, 50, [], party(to.key)); fetchContents(to.r, from.r, party(to.key)) } }

describe('what the second device must do, each shown by a run that does it wrong', () => {
  test('with its own entropy instead of the entry\'s seed the second device derives another contact, takes none of the friend\'s documents and cannot write', async () => {
    const { P, B } = await scanned()
    fill(P.two, P.one); await applyOpen(P.two, { ownEntropy: true })
    const [c1, c2] = [await P.one.e.h.contacts(), await P.two.e.h.contacts()]
    expect(c2.length).toBe(1)
    expect(c2[0].id).not.toBe(c1[0].id)
    expect(c2[0].verification).toBe('outgoing')
    expect(count(devices(P.two.r).replay.filter((e) => e.kind === 'took').map((e) => verdicts(P.two)[e.id]))).toEqual({ 'failed malformed': 15 })
    expect(await reaches(P.two, B, c2[0].id)).toEqual(['not-ready'])
  }, 120_000)

  test('without the acts (only what was taken in) the second device has no contact and takes no document', async () => {
    const { P } = await scanned()
    fill(P.two, P.one); await applyOpen(P.two, { skipActs: true })
    expect(await P.two.e.h.contacts()).toEqual([])
    expect(count(Object.values(verdicts(P.two)))).toEqual({ skipped: 2, 'failed malformed': 15 })
  }, 120_000)

  test('at its own time instead of the entry\'s the second device has the same contact and can write, but its holder is not the first one\'s: the receipts do not fit what it would have sent, and the contact does not show as confirmed', async () => {
    const { P, B } = await scanned()
    fill(P.two, P.one); await applyOpen(P.two, { ownTime: true })
    const [c1, c2] = [await P.one.e.h.contacts(), await P.two.e.h.contacts()]
    expect([c2[0].id, c1[0].verification, c2[0].verification]).toEqual([c1[0].id, 'mutual', 'outgoing'])
    const failed = devices(P.two.r).replay.filter((e) => verdicts(P.two)[e.id].startsWith('failed'))
    expect(failed.length).toBeGreaterThan(0)
    expect([...new Set(failed.map((e) => e.body.type))]).toEqual(['delivery-ack/0.1'])
    expect(differences(await P.one.e.read(), await P.two.e.read()).length).toBeGreaterThan(0)
    expect(await reaches(P.two, B, c2[0].id)).toEqual(['unique'])
  }, 120_000)

  test('scanning the same card again on the second device (instead of applying the first one\'s entry) makes another contact, and the friend refuses it: the card is used up', async () => {
    const P = await person(), B = await friend()
    await act(P.one, { act: 'found', name: 'Al' }); await sync(P.two, P.one)
    const shown = await B.h.show({ when: tick(), actId: 'b-show-' + (++acts), name: 'Bea' })
    const s1 = await act(P.one, { act: 'scan', card: cardOf(shown), name: 'Al' })
    expect(refusals(await carry(P.one, B, s1.outbound))).toEqual([])
    const other = { ...P.two, r: copy(P.two.r) }             // (kept apart: this device does not hear of the first scan)
    const s2 = await act(other, { act: 'scan', card: cardOf(shown), name: 'Al' })
    const seen = await carry(other, B, s2.outbound)
    expect(seen.filter((x) => x.includes('encounter-bundle'))[0]).toBe('friend: encounter-bundle/0.1 failed consumed-challenge')
    expect((await other.e.h.contacts())[0].id).not.toBe((await P.one.e.h.contacts())[0].id)
    expect((await other.e.h.contacts())[0].verification).toBe('outgoing')
    expect((await B.h.contacts()).length).toBe(1)
  }, 120_000)
})

describe('who gets the log, and applying it more than once', () => {
  test('a key the person did not admit gets no entry: the seeds and the envelopes stay with the person\'s devices', async () => {
    const { P } = await scanned()
    const stranger = replica(P.one.r.accepted[P.one.r.log])
    const rounds = catchUp(stranger, P.one.r, 50, [], party('dev-9'))
    expect(Object.keys(stranger.accepted).length).toBe(1)
    expect(rounds.refused ?? rounds[0]?.refused).toBeTruthy()
  })

  test('entries without their envelopes: the device applies up to the first document it does not have yet, and goes on when it has it', async () => {
    const { P } = await scanned()
    catchUp(P.two.r, P.one.r, 50, [], party('dev-2'))
    expect(whole(P.two.r)).toBe(false)
    // (a later document is there already: it is not applied before the earlier ones)
    const last = devices(P.one.r).replay.at(-3)
    expect(takeContent(P.two.r, last.content[0], P.one.r.contents[last.content[0]])).toBe(true)
    await applyOpen(P.two)
    expect(P.two.applied.length).toBe(2)                      // founding and scanning; the first document stops the line
    fetchContents(P.two.r, P.one.r, party('dev-2'))
    await applyOpen(P.two)
    expect(P.two.applied.length).toBe(17)
    expect(differences(await P.one.e.read(), await P.two.e.read())).toEqual([])
  }, 120_000)

  test('what a device wrote after the person removed it is not applied, nor an entry without the form of its kind', async () => {
    const { P } = await scanned()
    await sync(P.two, P.one)
    const applied = P.one.applied.length
    write(P.one.r, 'founder', 'remove', { device: 'dev-2' })
    P.two.r = copy(P.one.r)                                   // (the removed device has seen its removal; the gate gives it nothing any more)
    const late = write(P.two.r, 'dev-2', 'act', { act: 'depart', contact: (await P.two.e.h.contacts())[0].id, seed: 'aa', when: tick() })
    const formless = [
      write(P.one.r, 'dev-1', 'act', { act: 'depart', contact: (await P.one.e.h.contacts())[0].id, when: tick() }),             // no seed
      write(P.one.r, 'dev-1', 'took', { type: 'x', when: tick() }),                                                             // no envelope
      write(P.one.r, 'dev-1', 'took', { type: 'x', when: tick() }, ['{}', '{}x']),                                               // two
    ]
    catchUp(P.one.r, P.two.r, 50, [], party('dev-1')); await applyOpen(P.one)
    expect(P.one.r.accepted[late.id]).toBeTruthy()
    expect(P.one.applied.length).toBe(applied)
    expect(devices(P.one.r).judged.filter((j) => [late.id, ...formless.map((e) => e.id)].includes(j.id)).map((j) => j.effect.slice(0, 9))).toEqual(['no effect', 'no effect', 'no effect', 'no effect'])
    expect(await names(P.one)).toEqual(['Bea mutual'])
  }, 120_000)

  test('a device that forgot what it had applied applies the log again: no act runs twice, every document is known, the contact stays', async () => {
    const { P, B } = await scanned()
    await sync(P.two, P.one)
    const before = await P.two.e.read()
    P.two.applied = []; P.two.results = {}
    await applyOpen(P.two)
    const v = devices(P.two.r).replay.map((e) => `${e.kind}: ${verdicts(P.two)[e.id]}`)
    expect(count(v)).toEqual({ 'act: done': 2, 'took: duplicate-known': 15 })
    const after = await P.two.e.read()
    expect(after.register).toEqual(before.register)
    expect(await names(P.two)).toEqual(['Bea mutual'])
    // what differs afterwards is only how often a receipt was answered
    expect(differences(before, after).filter((x) => !/^state\.(commitSeq$|effects\.[^.]+\.ack\.)/.test(x))).toEqual([])
    expect(await reaches(P.two, B, (await P.two.e.h.contacts())[0].id)).toEqual(['unique'])
  }, 120_000)

  test('the friend\'s message reaches both devices from the carrier before they hear of each other: two entries, each device shows the message once', async () => {
    const { P, B } = await scanned()
    await sync(P.two, P.one)
    const back = await B.h.sendMessage((await B.h.contacts())[0].id, 'to both', { when: tick(), actId: 'bm' + (++acts) })
    expect(back.outbound.length).toBe(1)
    const o = back.outbound[0]
    expect([(await take(P.one, o.envelope, o.type)).disposition, (await take(P.two, o.envelope, o.type)).disposition]).toEqual(['unique', 'unique'])
    await sync(P.two, P.one); await sync(P.one, P.two)
    const twice = devices(P.one.r).replay.filter((e) => e.body.type === short(o.type))
    expect(twice.length).toBe(2)
    for (const d of [P.one, P.two]) {
      expect(twice.map((e) => verdicts(d)[e.id]).sort()).toEqual(['duplicate-known', 'unique'])
      expect((await d.e.h.inbox()).length).toBe(1)
    }
    // a device that has the entry already writes no second one
    expect((await take(P.two, o.envelope, o.type)).disposition).toBe('in the log')
    expect(devices(P.two.r).replay.filter((e) => e.body.type === short(o.type)).length).toBe(2)
  }, 120_000)

  test('the person removes the contact on the second device: the first device applies the entry and has no contact either', async () => {
    const { P } = await scanned()
    await sync(P.two, P.one)
    const gone = await act(P.two, { act: 'depart', contact: (await P.two.e.h.contacts())[0].id })
    expect(gone.result.ok).toBe(true)
    await sync(P.one, P.two)
    expect([await names(P.one), await names(P.two)]).toEqual([[], []])
    expect(verdicts(P.one)).toEqual(verdicts(P.two))
  }, 120_000)
})

/** two devices of one person meet one friend each before they hear of each other; then they exchange, and a third
 *  device, empty, applies the whole log in its order */
async function both () {
  const P = await person(), B = await friend(), C = await friend()
  await act(P.one, { act: 'found', name: 'Al' })
  await sync(P.two, P.one)
  const sb = await B.h.show({ when: tick(), actId: 'b-show-' + (++acts), name: 'Bea' })
  const sc = await C.h.show({ when: tick(), actId: 'c-show-' + (++acts), name: 'Cy' })
  const o1 = await act(P.one, { act: 'scan', card: cardOf(sb), name: 'Al' })
  const o2 = await act(P.two, { act: 'scan', card: cardOf(sc), name: 'Al' })
  const seen = [...await carry(P.one, B, o1.outbound), ...await carry(P.two, C, o2.outbound)]
  await sync(P.two, P.one); await sync(P.one, P.two)
  const three = await device('dev-2', copy(P.one.r), P.seed, tick)
  await applyOpen(three)
  return { P, B, C, three, seen }
}

describe('the limit: two devices act at the same time', () => {
  test('each of two devices meets a friend before it hears of the other: afterwards every device has both contacts under the same ids and reaches both friends, and every document but the receipts is taken everywhere; but the holders are no longer the same, receipts for the other device\'s encounter are refused, and one device shows a contact as not confirmed that the other shows as confirmed', async () => {
    const { P, B, C, three, seen } = await both()
    expect(refusals(seen)).toEqual([])
    const all = [P.one, P.two, three]
    const ids = await Promise.all(all.map(async (d) => (await d.e.h.contacts()).map((c) => `${c.displayName} ${c.id}`).sort()))
    expect(ids[0].length).toBe(2)
    expect(ids[1]).toEqual(ids[0]); expect(ids[2]).toEqual(ids[0])
    const replay = devices(P.one.r).replay
    for (const d of all) {
      const v = verdicts(d)
      // the documents that carry the relationship are taken on every device
      expect(replay.filter((e) => e.kind === 'act' || e.body.type !== 'delivery-ack/0.1').map((e) => v[e.id]).filter((x) => x.startsWith('failed') || x.startsWith('refused'))).toEqual([])
      for (const [F, name] of [[B, 'Bea'], [C, 'Cy']]) expect(await reaches(d, F, (await d.e.h.contacts()).find((c) => c.displayName === name).id)).toEqual(['unique'])
    }
    // what does not hold
    const failed = (d) => replay.filter((e) => verdicts(d)[e.id].startsWith('failed'))
    for (const d of all) expect(failed(d).length).toBeGreaterThan(0)
    expect(failed(P.one).every((e) => e.writer === 'dev-2')).toBe(true)        // each refuses receipts of the other's encounter
    expect(failed(P.two).every((e) => e.writer === 'dev-1')).toBe(true)
    expect(differences(await P.one.e.read(), await P.two.e.read()).length).toBeGreaterThan(0)
    expect(differences(await P.one.e.read(), await three.e.read()).length).toBeGreaterThan(0)
    const shown = await Promise.all(all.map(names))
    console.log(`two devices at the same time: receipts refused on dev-1 ${failed(P.one).length}, dev-2 ${failed(P.two).length}, a third device in log order ${failed(three).length} of ${replay.length} entries; shown: dev-1 ${shown[0].join(', ')} | dev-2 ${shown[1].join(', ')} | third ${shown[2].join(', ')}`)
    expect(shown[0]).toEqual(['Bea mutual', 'Cy mutual'])
    expect(shown[1]).toEqual(['Bea outgoing', 'Cy mutual'])
  }, 120_000)
})
