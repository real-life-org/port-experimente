// @ts-nocheck
// An encounter on several devices of one person, with real holders of the published library
// (src/lab/log-foundation/ENCOUNTER.md).
import { describe, expect, test } from 'vitest'
import { copy, genesis, replica, takeContent, whole, write } from '../src/lab/log-foundation/graph'
import { catchUp, fetchContents } from '../src/lab/log-foundation/exchange'
import { devices, mayServe } from '../src/lab/log-foundation/rules'
import { act, applyOpen, device, engine, rebuilt, retake, short, take, verdicts } from '../src/lab/log-foundation/encounter'

let clock = Date.parse('2026-10-15T09:00:00Z')
const tick = () => (clock += 10_000)
let seeds = 20
const party = (as) => ({ as, gate: mayServe })

/** a person with three devices admitted, each with its own replica of the person's log and its own empty holder */
async function person () {
  const seed = ++seeds
  const base = replica(genesis('founder', 'person', { founder: 'founder' }))
  write(base, 'founder', 'admit', { device: 'dev-1', caps: ['write', 'manage'] })
  write(base, 'founder', 'admit', { device: 'dev-2', caps: ['write'] })
  write(base, 'founder', 'admit', { device: 'dev-3', caps: ['write'] })
  const [one, two, three] = await Promise.all(['dev-1', 'dev-2', 'dev-3'].map((k) => device(k, copy(base), seed, tick)))
  return { seed, base, one, two, three }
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
/** the one request the device is asked about */
const asked = async (d) => { const ps = (await d.e.h.prompts()).filter((p) => p.kind === 'encounter-confirm'); expect(ps.length).toBe(1); return ps[0].id }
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
/** one device catches up from another and applies; returns what goes out that the device had not sent before
 *  (what it sends again, its own documents without a receipt yet, is its to send and not counted) */
async function news (to, from) {
  const before = new Set(to.sent.map((o) => JSON.stringify(o.envelope)))
  return (await sync(to, from)).filter((o) => !before.has(JSON.stringify(o.envelope)))
}
const envelopes = (xs) => xs.map((o) => JSON.stringify(o.envelope)).sort()
const texts = async (h) => (await h.inbox()).map((m) => m.text)
/** the person writes on one device (an act in the log), the friend takes it and answers, the device takes the
 *  answer in; the other device hears of all of it by the log alone and sends nothing */
async function talks (d, B, other) {
  const text = 'hello from ' + d.key + ' ' + (++acts), answer = 'back ' + acts
  const m = await act(d, { act: 'message', contact: (await d.e.h.contacts())[0].id, text })
  const there = []
  // (with the message the library sends again what it has no receipt for yet: the friend knows those)
  for (const o of m.outbound) { const r = await B.h.receive(o.envelope, tick()); if (r.disposition !== 'duplicate-known') there.push(`${short(o.type)} ${r.disposition}`) }
  const back = await B.h.sendMessage((await B.h.contacts())[0].id, answer, { when: tick(), actId: 'msg-' + (++acts) })
  const here = []
  for (const o of back.outbound) here.push((await take(d, o.envelope, o.type)).disposition)
  const otherSends = await news(other, d)
  expect({ sent: m.result.ok, there, here, friend: await texts(B.h), device: await texts(d.e.h), other: await texts(other.e.h), otherSends, differences: differences(await d.e.read(), await other.e.read()) })
    .toEqual({ sent: true, there: ['message/0.1 unique'], here: ['unique'], friend: [text], device: [answer], other: [answer], otherSends: [], differences: [] })
}
/** what the replaying device holds back is, envelope by envelope, what the acting device sent */
function sameAsSent (replaying, acting) {
  expect(replaying.sent).toEqual([])
  expect(replaying.withheld.length).toBeGreaterThan(0)
  expect(envelopes(replaying.withheld)).toEqual(envelopes(acting.sent))
}

describe('a second device, from an empty holder, by the log alone', () => {
  test('the person scans on the first device; the second device, whose holder was empty, gets the log through the gate and applies it: its whole holder state equals the first one\'s, the friend refused nothing, and when the person then writes on the second device, the friend takes it, and the answer shows on both', async () => {
    const { P, B, seen } = await scanned()
    expect(refusals(seen)).toEqual([])
    expect((await P.two.e.read()).register?.community ?? null).toBe(null)      // empty: not even founded
    expect(await sync(P.two, P.one, 1)).toEqual([])           // pages of one; nothing goes out from the second device
    expect(whole(P.two.r)).toBe(true)
    expect(verdicts(P.two)).toEqual(verdicts(P.one))
    expect(differences(await P.one.e.read(), await P.two.e.read())).toEqual([])
    const [c1, c2] = [await P.one.e.h.contacts(), await P.two.e.h.contacts()]
    expect([c1.length, c2[0].id, c2[0].verification]).toEqual([1, c1[0].id, 'mutual'])
    // what the second device would have sent stays in the house, and is what the first one sent
    sameAsSent(P.two, P.one)
    expect((await B.h.contacts()).map((c) => `${c.displayName} ${c.verification}`)).toEqual(['Al mutual'])
    // what the log carries for one encounter
    const replay = devices(P.one.r).replay, took = replay.filter((e) => e.kind === 'took')
    const bytes = took.reduce((n, e) => n + P.one.r.contents[e.content[0]].length, 0)
    console.log(`one encounter, scanning: ${replay.length} entries (${replay.length - took.length} acts, ${took.length} documents taken in, of them ${took.filter((e) => e.body.type === 'delivery-ack/0.1').length} receipts), envelopes ${bytes} characters, the whole replica ${JSON.stringify(P.one.r).length}`)
    expect([replay.length, took.length]).toEqual([17, 15])
    await talks(P.two, B, P.one)
  }, 120_000)

  test('the person shows on the first device and answers the request there: the second device applies the log and holds the same, and can write', async () => {
    const P = await person(), B = await friend()
    await act(P.one, { act: 'found', name: 'Al' })
    const shown = await act(P.one, { act: 'show', name: 'Al' })
    const sc = await B.h.scan(cardOf(shown.result), { when: tick(), actId: 'b-scan', name: 'Bea' })
    let toB = []
    for (const o of sc.outbound) toB.push(...(await take(P.one, o.envelope, o.type)).outbound)
    const decided = await act(P.one, { act: 'decide', prompt: await asked(P.one), choice: 'accept' })
    expect(decided.result.ok).toBe(true)
    const seen = await carry(P.one, B, [...toB, ...decided.outbound])
    expect(refusals(seen)).toEqual([])
    expect(await sync(P.two, P.one)).toEqual([])
    expect(verdicts(P.two)).toEqual(verdicts(P.one))
    expect(Object.values(verdicts(P.one)).filter((v) => v === 'unique').length).toBeGreaterThan(0)
    expect(differences(await P.one.e.read(), await P.two.e.read())).toEqual([])
    sameAsSent(P.two, P.one)
    expect([await names(P.one), await names(P.two)]).toEqual([['Bea mutual'], ['Bea mutual']])
    await talks(P.two, B, P.one)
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

describe('the other answer', () => {
  test('the person shows on the first device and declines the request: the second device applies the log, holds the same, and has no confirmed contact either', async () => {
    const P = await person(), B = await friend()
    await act(P.one, { act: 'found', name: 'Al' })
    const shown = await act(P.one, { act: 'show', name: 'Al' })
    const sc = await B.h.scan(cardOf(shown.result), { when: tick(), actId: 'b-scan', name: 'Bea' })
    for (const o of sc.outbound) await take(P.one, o.envelope, o.type)
    const decided = await act(P.one, { act: 'decide', prompt: await asked(P.one), choice: 'decline' })
    expect(decided.result.ok).toBe(true)
    await carry(P.one, B, decided.outbound)
    expect(await sync(P.two, P.one)).toEqual([])
    expect(verdicts(P.two)).toEqual(verdicts(P.one))
    expect(differences(await P.one.e.read(), await P.two.e.read())).toEqual([])
    expect([await names(P.one), await names(P.two)].flat().filter((n) => n.endsWith('mutual'))).toEqual([])
    expect((await B.h.contacts()).filter((c) => c.verification === 'mutual')).toEqual([])
  }, 120_000)
})

describe('a decision is for the request it names', () => {
  /** the person shows on the first device and the friend's request is taken in there */
  async function requested (P, F, who) {
    const shown = await act(P.one, { act: 'show', name: 'Al' })
    const sc = await F.h.scan(cardOf(shown.result), { when: tick(), actId: 'scan-' + (++acts), name: who })
    for (const o of sc.outbound) await take(P.one, o.envelope, o.type)
    return asked(P.one)
  }
  test('two devices decline the same request before they hear of each other, and a new request comes in on the first: the second device\'s decision does not answer the new request', async () => {
    const P = await person(), B = await friend(), C = await friend()
    await act(P.one, { act: 'found', name: 'Al' })
    const first = await requested(P, B, 'Bea')
    await sync(P.two, P.one)
    expect(await asked(P.two)).toBe(first)
    expect((await act(P.one, { act: 'decide', prompt: first, choice: 'decline' })).result.ok).toBe(true)
    expect((await act(P.two, { act: 'decide', prompt: first, choice: 'decline' })).result.ok).toBe(true)
    const second = await requested(P, C, 'Cy')
    expect(second).not.toBe(first)
    await sync(P.one, P.two)
    expect(await asked(P.one)).toBe(second)                    // still asked, and not answered by anyone
    const late = devices(P.one.r).replay.find((e) => e.writer === 'dev-2')
    expect(verdicts(P.one)[late.id]).toMatch(/^refused: /)
    expect((await act(P.one, { act: 'decide', prompt: second, choice: 'accept' })).result.ok).toBe(true)
    expect(await names(P.one)).toEqual(['Bea incoming', 'Cy mutual'])     // the declined one stays as it was; the new one is confirmed
  }, 120_000)

  for (const choice of ['accept', 'decline']) {
    test(`a device that forgot what it had applied applies a decision (${choice}) again: the verdict of every entry is what it was`, async () => {
      const P = await person(), B = await friend()
      await act(P.one, { act: 'found', name: 'Al' })
      const decided = await act(P.one, { act: 'decide', prompt: await requested(P, B, 'Bea'), choice })
      await carry(P.one, B, decided.outbound)
      await sync(P.two, P.one)
      for (const d of [P.one, P.two]) {
        const [before, shown] = [verdicts(d), await names(d)]
        expect(before[devices(d.r).replay.find((e) => e.body.act === 'decide').id]).toBe('done')
        d.applied = []; d.results = {}
        await applyOpen(d)
        const again = verdicts(d)
        // (a document taken in is known the second time; an act answers as it did)
        for (const e of devices(d.r).replay) expect([e.kind, again[e.id]]).toEqual([e.kind, e.kind === 'act' ? before[e.id] : before[e.id].replace(/^unique$/, 'duplicate-known')])
        expect(await names(d)).toEqual(shown)
      }
    }, 120_000)
  }
})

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

  test('an entry of the two kinds is in effect and is nothing else: no setting, no reception; an unknown act has no effect; a content that is no envelope is a refused document and stops nothing', async () => {
    const { P } = await scanned()
    const v = devices(P.one.r)
    expect(v.replay.length).toBe(17)
    expect(v.replay.map((e) => v.judged.find((j) => j.id === e.id).effect)).toEqual(Array(17).fill('in effect'))
    expect([v.received, v.acked, Object.keys(v.settings)]).toEqual([[], [], []])
    const unknown = write(P.one.r, 'dev-1', 'act', { act: 'rotate', name: 'x', seed: 'aa', when: tick() })
    const junk = write(P.one.r, 'dev-1', 'took', { type: 'x', when: tick() }, ['oops'])
    const after = await act(P.one, { act: 'message', contact: (await P.one.e.h.contacts())[0].id, text: 'still' })
    expect(devices(P.one.r).judged.find((j) => j.id === unknown.id).effect).toBe('no effect: not the form of its kind')
    expect(verdicts(P.one)[junk.id]).toBe('failed not an envelope')
    expect(after.result.ok).toBe(true)
    await sync(P.two, P.one)
    expect(verdicts(P.two)).toEqual(verdicts(P.one))
    expect(differences(await P.one.e.read(), await P.two.e.read())).toEqual([])
  }, 120_000)

  test('entries an admitted device wrote without what their act needs have no effect; one the library cannot run is refused on every device alike; neither stops what follows, also when the log is applied again', async () => {
    const { P } = await scanned()
    const contact = (await P.one.e.h.contacts())[0].id
    const w = (body) => write(P.one.r, 'dev-1', 'act', { seed: 'aa', when: tick(), ...body }).id
    const formless = [
      w({ act: 'decide', prompt: 'p', choice: 'maybe' }), w({ act: 'decide', choice: 'accept' }), w({ act: 'message' }), w({ act: 'message', contact }), w({ act: 'message', text: 'x' }),
      w({ act: 'message', contact, text: 7 }), w({ act: 'depart' }), w({ act: 'scan', name: 'Al', card: 'no card' }), w({ act: 'scan', card: {} }), w({ act: 'show' }), w({ act: 'found', name: '' }),
    ]
    const refused = [w({ act: 'scan', name: 'Al', card: { not: 'a card' } }), w({ act: 'decide', prompt: 'no such request', choice: 'accept' }), w({ act: 'message', contact: 'c-nobody', text: 'x' }), w({ act: 'depart', contact: 'c-nobody' })]
    const odd = ['null', '5', '[]', '"x"', '{}'].map((text) => write(P.one.r, 'dev-1', 'took', { type: 'x', when: tick() }, [text]).id)
    // times the library does not take, on both kinds
    formless.push(w({ act: 'show', name: 'Al', when: -1 }), w({ act: 'show', name: 'Al', when: 1e20 }), w({ act: 'show', name: 'Al', when: 1.5 }))
    formless.push(...[-1, 1e20].map((when) => write(P.one.r, 'dev-1', 'took', { type: 'x', when }, ['{}' + when]).id))
    // (a seed used a second time: the library throws, its pair label is not fresh; well-formed for the rule set,
    // run by no device)
    const [, thrown] = [w({ act: 'show', name: 'Al', seed: 'twice' }), w({ act: 'show', name: 'Al', seed: 'twice' })]
    const shown = await act(P.one, { act: 'show', name: 'Al' })
    expect(shown.result.ok).toBe(true)
    expect(verdicts(P.one)[thrown]).toBe('refused: not run: Error')
    expect(odd.map((id) => verdicts(P.one)[id])).toEqual(Array(5).fill('failed malformed'))
    const judged = devices(P.one.r).judged
    expect(formless.map((id) => judged.find((j) => j.id === id).effect)).toEqual(Array(formless.length).fill('no effect: not the form of its kind'))
    for (const id of refused) expect(verdicts(P.one)[id]).toMatch(/^refused: /)
    expect(formless.filter((id) => P.one.applied.includes(id))).toEqual([])
    await sync(P.two, P.one)
    expect(verdicts(P.two)).toEqual(verdicts(P.one))
    expect(differences(await P.one.e.read(), await P.two.e.read())).toEqual([])
    const before = verdicts(P.two)
    P.two.applied = []; P.two.results = {}
    await applyOpen(P.two)
    for (const e of devices(P.two.r).replay.filter((e) => e.kind === 'act')) expect(verdicts(P.two)[e.id]).toBe(before[e.id])
    expect(await names(P.two)).toEqual(['Bea mutual'])
  }, 120_000)

  // No entry stops the line, whatever it holds: entries of both kinds, deformed at random, written by an admitted
  // device. Run twice: as the rule set reads them, and (wrong on purpose) with every entry applied whatever its
  // form, so that the line does not depend on the rule set having caught the entry.
  for (const anyForm of [false, true]) {
    test(`entries deformed at random, ${anyForm ? 'applied whatever their form' : 'as the rule set reads them'}: applying never throws, the valid act after them runs, a second device comes to the same verdicts and the same state, and applying again changes no act's answer`, async () => {
      const { P } = await scanned()
      await sync(P.two, P.one)
      let x = anyForm ? 77 : 4242
      // (mulberry32: every bit usable)
      const rnd = (n) => { x = (x + 0x6D2B79F5) | 0; let t = Math.imul(x ^ (x >>> 15), 1 | x); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return (((t ^ (t >>> 14)) >>> 0) % n) }
      const pick = (xs) => xs[rnd(xs.length)]
      const contact = (await P.one.e.h.contacts())[0].id
      const card = devices(P.one.r).replay.find((e) => e.body.act === 'scan').body.card
      const odd = () => pick([-1, 0, 1e20, 1.5, 2 ** 53, null, true, '', ' ', 'x', '__proto__', 'constructor', 'x'.repeat(5000), {}, [], [1], { a: { b: [] } }, { __proto__: null, toString: 'x' }, contact, 'accept', 12, clock])
      const valid = () => pick([
        { act: 'found', name: 'Al' }, { act: 'show', name: 'Al' }, { act: 'scan', name: 'Al', card }, { act: 'scan', name: 'Al', card: { ...card, [pick(Object.keys(card))]: odd() } },
        { act: 'decide', prompt: 'p', choice: 'accept' }, { act: 'message', contact, text: 'x' }, { act: 'depart', contact: 'c-nobody' }, { type: 'message/0.1' },
      ])
      const made = { act: 0, took: 0, rejected: 0, removed: 0, replaced: 0, whole: 0 }
      for (let i = 0; i < 150; i++) {
        const body = { seed: 's' + rnd(40), when: tick(), ...valid() }
        for (let k = rnd(3); k > 0; k--) { const f = pick([...Object.keys(body), 'act', 'when', 'seed', 'name', 'card', 'prompt', 'choice', 'contact', 'text', 'type']); if (rnd(4) === 0) { delete body[f]; made.removed++ } else { body[f] = odd(); made.replaced++ } }
        const kind = body.act === undefined || rnd(5) === 0 ? 'took' : 'act'
        const contents = kind === 'took' ? [pick(['{}', 'null', '[]', 'x', JSON.stringify(body), '{"a":' + i + '}'])].concat(rnd(6) === 0 ? ['second' + i] : []).slice(rnd(8) === 0 ? 1 : 0) : rnd(10) === 0 ? ['stray' + i] : []
        const instead = rnd(12) === 0; if (instead) made.whole++
        try { write(P.one.r, 'dev-1', kind, instead ? odd() : body, contents); made[kind]++ } catch { made.rejected++ }   // (what the foundation does not take as an entry at all)
      }
      // (and bodies that are no object at all, on both kinds)
      for (const body of [null, 5, 'x', [], true]) for (const kind of ['act', 'took']) { try { write(P.one.r, 'dev-1', kind, body, kind === 'took' ? ['{}'] : []); made[kind]++ } catch { made.rejected++ } }
      expect(made.act).toBeGreaterThan(60); expect(made.took).toBeGreaterThan(20)
      for (const way of ['removed', 'replaced', 'whole']) expect([way, made[way] > 5]).toEqual([way, true])   // every way of deforming was taken
      const last = write(P.one.r, 'dev-1', 'act', { act: 'show', name: 'Al', seed: 'the last one', when: tick() })
      await applyOpen(P.one, { anyForm })
      expect(P.one.waits).toBe(undefined)
      expect(P.one.results[last.id].ok).toBe(true)
      expect(cardOf(P.one.results[last.id])).toBeTruthy()
      const v = verdicts(P.one)
      const tally = count(Object.values(v).map((s) => s.replace(/^(refused: not run: \w+|refused|failed|done|unique|duplicate-known).*$/s, '$1')))
      console.log(`deformed entries (${anyForm ? 'any form' : 'rule set'}): written ${made.act} acts and ${made.took} documents (fields removed ${made.removed}, replaced ${made.replaced}, whole body replaced ${made.whole}), ${made.rejected} not taken as entries; applied ${P.one.applied.length}: ${JSON.stringify(tally)}`)
      fill(P.two, P.one); await applyOpen(P.two, { anyForm })
      expect(verdicts(P.two)).toEqual(v)
      expect(differences(await P.one.e.read(), await P.two.e.read())).toEqual([])
      const acts = (anyForm ? Object.values(P.two.r.accepted) : devices(P.two.r).replay).filter((e) => e.kind === 'act').map((e) => e.id)
      P.two.applied = []; P.two.results = {}
      await applyOpen(P.two, { anyForm })
      for (const id of acts) expect([id, verdicts(P.two)[id]]).toEqual([id, v[id]])
      expect(await names(P.two)).toEqual(await names(P.one))
    }, 240_000)
  }

  test('whose a document is to send stays so when the library offers it again: hours later the replaying device acts itself, and nothing it holds back for the other device goes out; the acting device sends its own again', async () => {
    const { P } = await scanned()
    await sync(P.two, P.one)
    const [held, sentBefore] = [new Set(envelopes(P.two.withheld)), new Set(envelopes(P.one.sent))]
    const heldCount = P.two.withheld.length
    clock += 2 * 3600_000
    const on2 = await act(P.two, { act: 'show', name: 'Al' })
    expect(on2.result.ok).toBe(true)
    expect(P.two.withheld.length).toBeGreaterThan(heldCount)   // the library did offer documents again
    expect(envelopes(P.two.withheld.slice(heldCount)).filter((x) => !held.has(x))).toEqual([])
    expect(on2.outbound.filter((o) => held.has(JSON.stringify(o.envelope)))).toEqual([])
    expect(on2.outbound).toEqual([])
    const on1 = await act(P.one, { act: 'show', name: 'Al' })
    expect(on1.outbound.length).toBeGreaterThan(0)
    expect(envelopes(on1.outbound).filter((x) => !sentBefore.has(x))).toEqual([])
    // and while it applies the other device's entry, the library offers its own again: those are its to send
    const late = await sync(P.one, P.two)
    expect(envelopes(late).filter((x) => !sentBefore.has(x))).toEqual([])
  }, 120_000)

  test('a removed device that gets a document whose entry it has without the content takes nothing: the refusal is final and the content is not put in', async () => {
    const { P, B } = await scanned()
    await sync(P.two, P.one)
    const back = await B.h.sendMessage((await B.h.contacts())[0].id, 'once', { when: tick(), actId: 'bm' + (++acts) })
    await take(P.one, back.outbound[0].envelope, back.outbound[0].type)
    write(P.one.r, 'founder', 'remove', { device: 'dev-2' })
    for (const e of Object.values(P.one.r.accepted)) if (!P.two.r.accepted[e.id]) P.two.r = copy(P.one.r)   // (it has seen its removal)
    for (const k of Object.keys(P.two.r.contents)) if (k === devices(P.two.r).replay.at(-1).content[0]) delete P.two.r.contents[k]
    expect(whole(P.two.r)).toBe(false)
    expect(await take(P.two, back.outbound[0].envelope, back.outbound[0].type)).toEqual({ disposition: 'no effect: its writer was removed before it', outbound: [] })
    expect([whole(P.two.r), await texts(P.two.e.h)]).toEqual([false, []])
  }, 120_000)

  test('the library throws on a document: the one who handed it in hears the refusal, not that it waits', async () => {
    const { P, B } = await scanned()
    const back = await B.h.sendMessage((await B.h.contacts())[0].id, 'once', { when: tick(), actId: 'bm' + (++acts) })
    const real = P.one.e.h
    P.one.e.h = { ...real, receive: async () => { throw new TypeError('made to throw') } }
    const got = await take(P.one, back.outbound[0].envelope, back.outbound[0].type)
    P.one.e.h = real
    expect(got.disposition).toBe('refused: not run: TypeError')
    expect(P.one.waits).toBe(undefined)
  }, 120_000)

  test('named as a limit: a content that never comes holds everything after it. The device waits, also for its own acts, however often it applies; the order is kept on purpose', async () => {
    const { P, B } = await scanned()
    await sync(P.two, P.one)
    const back = await B.h.sendMessage((await B.h.contacts())[0].id, 'once', { when: tick(), actId: 'bm' + (++acts) })
    await take(P.one, back.outbound[0].envelope, back.outbound[0].type)
    catchUp(P.two.r, P.one.r, 50, [], party('dev-2'))
    const missing = devices(P.two.r).replay.at(-1).id
    for (let i = 0; i < 3; i++) {
      const r = await act(P.two, { act: 'show', name: 'Al' })
      await applyOpen(P.two)
      expect([r.result.code, r.result.waitsFor, P.two.waits]).toEqual(['waiting', missing, missing])
    }
  }, 120_000)

  test('an act or a document on a device that was removed, or an act without what it needs, is refused for good: nothing is written, and the answer does not say that it waits', async () => {
    const { P, B } = await scanned()
    await sync(P.two, P.one)
    const empty = await act(P.one, { act: 'show', name: '' })
    expect([empty.result.ok, empty.result.code, empty.outbound]).toEqual([false, 'no effect: not the form of its kind', []])
    write(P.one.r, 'founder', 'remove', { device: 'dev-2' })
    P.two.r = copy(P.one.r)                                   // (the removed device has seen its removal)
    const entries = Object.keys(P.two.r.accepted).length
    const shown = await act(P.two, { act: 'show', name: 'Al' })
    expect([shown.result.ok, shown.result.code, shown.outbound]).toEqual([false, 'no effect: its writer was removed before it', []])
    const back = await B.h.sendMessage((await B.h.contacts())[0].id, 'late', { when: tick(), actId: 'bm' + (++acts) })
    expect(await take(P.two, back.outbound[0].envelope, back.outbound[0].type)).toEqual({ disposition: 'no effect: its writer was removed before it', outbound: [] })
    expect([Object.keys(P.two.r.accepted).length, await texts(P.two.e.h)]).toEqual([entries, []])
  }, 120_000)

  test('the person acts while an earlier document\'s envelope is missing: the act is held down and the answer says that it waits and for which entry; when the envelope is here, it runs', async () => {
    const { P, B } = await scanned()
    await sync(P.two, P.one)
    const back = await B.h.sendMessage((await B.h.contacts())[0].id, 'once', { when: tick(), actId: 'bm' + (++acts) })
    const took = await take(P.one, back.outbound[0].envelope, back.outbound[0].type)
    expect(took.disposition).toBe('unique')
    catchUp(P.two.r, P.one.r, 50, [], party('dev-2'))         // the entry, not its content
    const missing = devices(P.two.r).replay.at(-1).id
    const shown = await act(P.two, { act: 'show', name: 'Al' })
    expect([shown.result.ok, shown.result.code, shown.result.waitsFor, shown.outbound]).toEqual([false, 'waiting', missing, []])
    expect(P.two.applied.includes(shown.result.entry)).toBe(false)
    fetchContents(P.two.r, P.one.r, party('dev-2'))
    await applyOpen(P.two)
    expect([P.two.waits, P.two.results[shown.result.entry].ok]).toEqual([undefined, true])
    expect(cardOf(P.two.results[shown.result.entry])).toBeTruthy()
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
    // what differs afterwards is only how often a receipt was answered, and when the next answer is due
    const changed = differences(before, after)
    expect(changed.length).toBeGreaterThan(1)
    expect(changed.filter((x) => !/^state\.(commitSeq|effects\.[^.]+\.ack\.(answers|answerDue))$/.test(x))).toEqual([])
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
    // a device that has the entry already writes no second one, and sends nothing again
    expect(await take(P.two, o.envelope, o.type)).toEqual({ disposition: 'in the log', outbound: [] })
    expect(devices(P.two.r).replay.filter((e) => e.body.type === short(o.type)).length).toBe(2)
  }, 120_000)

  test('the entry of another device is here before its envelope, and the envelope comes from the carrier: no second entry, the document is the missing content, and the device goes on', async () => {
    const { P, B } = await scanned()
    await sync(P.two, P.one)
    const back = await B.h.sendMessage((await B.h.contacts())[0].id, 'once', { when: tick(), actId: 'bm' + (++acts) })
    const o = back.outbound[0]
    await take(P.one, o.envelope, o.type)
    catchUp(P.two.r, P.one.r, 50, [], party('dev-2'))         // the entry, not its content
    await applyOpen(P.two)
    expect([whole(P.two.r), await texts(P.two.e.h)]).toEqual([false, []])
    expect(await take(P.two, o.envelope, o.type)).toEqual({ disposition: 'in the log', outbound: [] })
    expect([whole(P.two.r), await texts(P.two.e.h)]).toEqual([true, ['once']])
    expect(devices(P.two.r).replay.filter((e) => e.body.type === 'message/0.1').length).toBe(1)
    expect(differences(await P.one.e.read(), await P.two.e.read())).toEqual([])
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

/** two devices of one person meet one friend each before they hear of each other, the second `gap` after the
 *  first; then they exchange, and a third device, empty, gets the log from the first and applies it in its order */
async function both (gap) {
  const P = await person(), B = await friend(), C = await friend()
  await act(P.one, { act: 'found', name: 'Al' })
  await sync(P.two, P.one)
  const sb = await B.h.show({ when: tick(), actId: 'b-show-' + (++acts), name: 'Bea' })
  const o1 = await act(P.one, { act: 'scan', card: cardOf(sb), name: 'Al' })
  const seen = await carry(P.one, B, o1.outbound)
  clock += gap
  const sc = await C.h.show({ when: tick(), actId: 'c-show-' + (++acts), name: 'Cy' })
  const o2 = await act(P.two, { act: 'scan', card: cardOf(sc), name: 'Al' })
  seen.push(...await carry(P.two, C, o2.outbound))
  expect(refusals(seen)).toEqual([])
  expect([await names(P.one), await names(P.two)]).toEqual([['Bea mutual'], ['Cy mutual']])
  // the contact ids each acting device has, before it hears of the other
  const met = { Bea: await ids(P.one), Cy: await ids(P.two) }
  const sends = [await news(P.two, P.one), await news(P.one, P.two), await news(P.three, P.one)]
  expect(sends).toEqual([[], [], []])
  const replay = devices(P.one.r).replay
  expect([replay.length, devices(P.two.r).replay.length, devices(P.three.r).replay.length]).toEqual([33, 33, 33])
  /** by device: what the library made of the entries, counted by the kind of document and the device that wrote it */
  const made = (d) => count(replay.map((e) => `${e.writer} ${e.kind === 'act' ? e.body.act : e.body.type.split('/')[0]}: ${verdicts(d)[e.id]}`).filter((x) => !/: (unique|done|duplicate-known)$/.test(x)))
  return { P, B, C, replay, made, met }
}
const pairs = async (ds) => { const st = await Promise.all(ds.map((d) => d.e.read())); return [differences(st[0], st[1]).length > 0, differences(st[0], st[2]).length > 0, differences(st[1], st[2]).length > 0] }
const ids = async (d) => (await d.e.h.contacts()).map((c) => `${c.displayName} ${c.id}`).sort()

describe('the limit: two devices act before they hear of each other', () => {
  test('minutes apart: every device has both contacts under the same ids and reaches both friends; but no two holders are the same, each device refuses the receipts of the other one\'s encounter (and nothing else), and the device that applied the earlier encounter late shows that contact as not confirmed', async () => {
    const { P, B, C, replay, made } = await both(0)
    const all = [P.one, P.two, P.three]
    // before anything else is done on the holders
    expect(await pairs(all)).toEqual([true, true, true])
    expect(await ids(P.two)).toEqual(await ids(P.one)); expect(await ids(P.three)).toEqual(await ids(P.one))
    expect((await ids(P.one)).length).toBe(2)
    expect(made(P.one)).toEqual({ 'dev-2 delivery-ack: failed validation-failed': 6 })
    expect(made(P.two)).toEqual({ 'dev-1 delivery-ack: failed validation-failed': 10 })
    // the third, in the order of the log: receipts of both encounters, and only receipts (how many differs by the order)
    expect(Object.keys(made(P.three)).filter((k) => !/^dev-[12] delivery-ack: failed validation-failed$/.test(k))).toEqual([])
    expect(Object.keys(made(P.three)).length).toBeGreaterThan(0)
    for (const d of all) expect(replay.filter((e) => verdicts(d)[e.id] === 'unique').length).toBeGreaterThan(8)
    expect(await Promise.all([P.one, P.two].map(names))).toEqual([['Bea mutual', 'Cy mutual'], ['Bea outgoing', 'Cy mutual']])
    // (what the third shows for the first friend depends on the order of the log, which mixes the times of both
    // encounters: confirmed in some runs, not confirmed in others)
    expect([['Bea mutual', 'Cy mutual'], ['Bea outgoing', 'Cy mutual']]).toContainEqual(await names(P.three))
    console.log(`two devices, minutes apart: of ${replay.length} entries refused on dev-1 ${JSON.stringify(made(P.one))}, dev-2 ${JSON.stringify(made(P.two))}, a third in log order ${JSON.stringify(made(P.three))}`)
    // both friends take a message from every device (written on the holder directly: the holders differ anyway)
    for (const d of all) for (const [F, name] of [[B, 'Bea'], [C, 'Cy']]) expect(await reaches(d, F, (await d.e.h.contacts()).find((c) => c.displayName === name).id)).toEqual(['unique'])
  }, 120_000)

  test('a day apart: the device that met the second friend does not get the first contact at all. The library\'s time does not go back, so the first scan runs a day late on it and is refused, and with it every document of that encounter', async () => {
    const { P, made } = await both(24 * 3600_000)
    expect(await Promise.all([P.one, P.two].map(names))).toEqual([['Bea mutual', 'Cy mutual'], ['Cy mutual']])
    // (the third, in the order of the log, mixes the times of both encounters: what it shows for the first friend
    // depends on that order and is not asserted; the second friend is confirmed)
    expect(await names(P.three)).toContain('Cy mutual')
    console.log(`two devices, a day apart: the third device in log order shows ${(await names(P.three)).join(', ')}`)
    const m = made(P.two)
    expect(m['dev-1 scan: refused: stale-issuance']).toBe(1)
    expect(Object.entries(m).filter(([k]) => k.endsWith('failed malformed')).reduce((n, [, x]) => n + x, 0)).toBe(15)
    expect(Object.keys(m).filter((k) => !k.startsWith('dev-1 '))).toEqual([])
    expect(made(P.one)).toEqual({ 'dev-2 delivery-ack: failed validation-failed': 6 })
  }, 120_000)

  for (const ahead of [0, 24 * 3600_000]) {
    test(`named as a limit, without any concurrency: an entry of an admitted device with a time ${ahead ? 'a day ahead moves the time of the holder forward for good; the card the person shows next is from a day ahead, the friend cannot scan it, and the person is not asked' : 'that is not ahead (the control) leaves it as it is: the friend scans the card the person shows next, the request is taken, and the person is asked'}`, async () => {
      const P = await person(), B = await friend()
      await act(P.one, { act: 'found', name: 'Al' })
      const junk = write(P.one.r, 'dev-1', 'took', { type: 'x', when: clock + ahead }, ['no envelope'])
      await applyOpen(P.one)
      expect(verdicts(P.one)[junk.id]).toBe('failed not an envelope')
      const shown = await act(P.one, { act: 'show', name: 'Al' })
      const sc = await B.h.scan(cardOf(shown.result), { when: tick(), actId: 'b-scan', name: 'Bea' })
      const got = []
      if (!sc.ok) got.push(`the friend cannot scan the card: ${sc.code}`)
      for (const o of sc.outbound ?? []) got.push(`${short(o.type)} ${(await take(P.one, o.envelope, o.type)).disposition}`)
      const prompts = (await P.one.e.h.prompts()).filter((p) => p.kind === 'encounter-confirm').length
      expect([got, prompts]).toEqual(ahead ? [['the friend cannot scan the card: stale-issuance'], 0] : [['encounter-bundle/0.1 unique'], 1])
    }, 120_000)
  }

  for (const [label, gap] of [['minutes', 0], ['a day', 24 * 3600_000]]) {
    test(`tried, ${label} apart, a holder per relation: an empty device that keeps one holder for each friend and applies to each only that friend's entries (and the founding) has both contacts confirmed under the ids the acting devices have, refuses nothing, comes to the same in either order of the two, and both friends take its messages`, async () => {
      const { P, B, C, replay, met } = await both(gap)
      // which relation an entry belongs to: here by the device that wrote it (each met one friend). With a log per
      // relation that is the log the entry stands in.
      const of = (e) => e.kind === 'act' && e.body.act === 'found' ? 'both' : e.writer === 'dev-1' ? 'Bea' : 'Cy'
      const partitioned = async (order) => {
        const hs = {}
        for (const rel of order) {
          const d = await device('dev-4', P.three.r, P.seed, () => clock, P.three.e.lib)
          await applyOpen(d, { skip: (e) => of(e) !== 'both' && of(e) !== rel })
          hs[rel] = d
        }
        return hs
      }
      const [x, y] = [await partitioned(['Bea', 'Cy']), await partitioned(['Cy', 'Bea'])]
      for (const rel of ['Bea', 'Cy']) {
        const d = x[rel]
        const mine = replay.filter((e) => of(e) === 'both' || of(e) === rel)
        expect(await names(d)).toEqual([`${rel} mutual`])
        // nothing of its relation is refused, receipts included
        expect(mine.map((e) => verdicts(d)[e.id]).filter((v) => !/^(unique|done|duplicate-known)$/.test(v))).toEqual([])
        // the same holder whichever relation was built first
        expect(differences(await d.e.read(), await y[rel].e.read())).toEqual([])
        // the contact has the id the device that met this friend had before it heard of the other
        expect(met[rel].length).toBe(1)
        expect(await ids(d)).toEqual(met[rel])
      }
      for (const [F, rel] of [[B, 'Bea'], [C, 'Cy']]) expect(await reaches(x[rel], F, (await x[rel].e.h.contacts())[0].id)).toEqual(['unique'])
      // wrong on purpose, one holder for both relations, in the order of the log: it refuses receipts, or (a day
      // apart) does not confirm or get a contact; and two of them need not be the same
      const one = await device('dev-4', P.three.r, P.seed, () => clock, P.three.e.lib)
      await applyOpen(one)
      // (every entry was run and has a verdict; among them at least one the library says it refused or failed)
      const all = replay.map((e) => verdicts(one)[e.id])
      expect([replay.length, all.filter((v) => typeof v !== 'string' || v === 'skipped').length]).toEqual([33, 0])
      expect(Object.keys(one.results).length).toBe(33)
      expect(all.filter((v) => /^(failed |refused: )/.test(v)).length).toBeGreaterThan(0)
    }, 120_000)
  }

  for (const [label, gap] of [['minutes', 0], ['a day', 24 * 3600_000]]) {
    test(`tried, ${label} apart: an empty holder that applies the whole log in the order of the entries\' times has both contacts confirmed, twice the same; it still refuses receipts, those of the encounter it applies from another state than the acting device had`, async () => {
      const { P, B, C, made } = await both(gap)
      const [a, b] = [await rebuilt(P.two, P.seed), await rebuilt(P.three, P.seed)]
      expect([a.sent, b.sent]).toEqual([[], []])
      expect(await names(a)).toEqual(['Bea mutual', 'Cy mutual'])
      expect(differences(await a.e.read(), await b.e.read())).toEqual([])
      expect(made(a)).toEqual({ 'dev-2 delivery-ack: failed validation-failed': 6 })
      // (the first device applied in this order by itself in this run: the second friend's encounter came after all of its own)
      expect(differences(await a.e.read(), await P.one.e.read())).toEqual([])
      for (const [F, name] of [[B, 'Bea'], [C, 'Cy']]) expect(await reaches(a, F, (await a.e.h.contacts()).find((c) => c.displayName === name).id)).toEqual(['unique'])
    }, 120_000)
  }
})

describe('an entry a device ran comes to count no more: its writer was removed beside it (decided 24 Dec 2026)', () => {
  /** the friend's message reaches the second device, the first takes the entry over; on a branch without it the founder key removes the second device */
  async function fell () {
    const { P, B } = await scanned()
    await sync(P.two, P.one); await sync(P.three, P.one)
    const back = await B.h.sendMessage((await B.h.contacts())[0].id, 'once', { when: tick(), actId: 'bm' + (++acts) })
    const o = back.outbound[0]
    expect((await take(P.two, o.envelope, o.type)).disposition).toBe('unique')
    await sync(P.one, P.two)
    expect(await texts(P.one.e.h)).toEqual(['once'])
    write(P.three.r, 'founder', 'remove', { device: 'dev-2' })
    return { P, B, o }
  }
  test('the device starts its holder over and is where a device made anew from the same log is; nothing goes out again; the document comes back when a device that stands takes it from the fallen entry', async () => {
    const { P } = await fell()
    const sentBefore = P.one.sent.length
    expect(await sync(P.one, P.three)).toEqual([])
    expect(devices(P.one.r).fallen.map((e) => [e.writer, e.kind])).toEqual([['dev-2', 'took']])
    expect(P.one.restarted).toBe(1)
    expect(P.one.sent.length).toBe(sentBefore)
    const anew = await rebuilt(P.one, P.seed)
    expect(await texts(P.one.e.h)).toEqual([])
    expect(differences(await anew.e.read(), await P.one.e.read())).toEqual([])
    expect(verdicts(P.one)).toEqual(verdicts(anew))
    expect(await names(P.one)).toEqual(await names(anew))
    // applying again changes nothing: it does not start over a second time
    await applyOpen(P.one)
    expect(P.one.restarted).toBe(1)
    // the friend's document is still in the fallen entry
    expect((await retake(P.one)).taken).toBe(1)
    expect(await texts(P.one.e.h)).toEqual(['once'])
    expect((await retake(P.one)).taken).toBe(0)
    await sync(P.three, P.one)
    expect(await texts(P.three.e.h)).toEqual(['once'])
    expect((await retake(P.three)).taken).toBe(0)
    expect(differences(await P.three.e.read(), await P.one.e.read())).toEqual([])
    expect(P.three.restarted).toBe(0)
  }, 180_000)
  test('the same where the entry is not itself beside a removal: its writer was let in by a device that was removed beside that admission; the device starts over, and nothing goes out again', async () => {
    const { P, B } = await scanned()
    await sync(P.two, P.one)
    const branch = copy(P.two.r)
    write(P.one.r, 'dev-1', 'admit', { device: 'dev-4', caps: ['write'] })
    const four = await device('dev-4', copy(P.one.r), P.seed, tick)
    await applyOpen(four)
    const back = await B.h.sendMessage((await B.h.contacts())[0].id, 'once', { when: tick(), actId: 'bm' + (++acts) })
    expect((await take(four, back.outbound[0].envelope, back.outbound[0].type)).disposition).toBe('unique')
    await sync(P.two, four); await sync(P.one, four)
    expect([await texts(P.two.e.h), await texts(P.one.e.h)]).toEqual([['once'], ['once']])
    write(branch, 'founder', 'remove', { device: 'dev-1' })
    for (const d of [P.two, P.one]) {
      const sent = d.sent.length
      catchUp(d.r, branch)
      expect(await applyOpen(d)).toEqual([])
      const view = devices(d.r)
      expect(view.fallen.map((e) => [e.writer, e.kind])).toEqual([['dev-1', 'admit']])
      expect(view.replay.some((e) => e.writer === 'dev-4')).toBe(false)
      expect([d.restarted, d.sent.length, await texts(d.e.h)]).toEqual([1, sent, []])
      const anew = await rebuilt(d, P.seed)
      expect(differences(await anew.e.read(), await d.e.read())).toEqual([])
      expect(verdicts(d)).toEqual(verdicts(anew))
      // the document was taken in by a device that had no right to: it is not in a fallen entry, and nothing is taken again
      expect((await retake(d)).taken).toBe(0)
    }
  }, 180_000)
  test('wrong on purpose, the device keeps the holder it has: it shows what a device made anew from the same log does not', async () => {
    const { P } = await fell()
    await sync(P.one, P.three, 50, { keepFallen: true })
    const anew = await rebuilt(P.one, P.seed)
    // the step that fails: both are in the same place
    expect([await texts(P.one.e.h), await texts(anew.e.h)]).toEqual([['once'], []])
  }, 180_000)
  test('the person removed the contact on a device that was removed beside it: the removal of the contact counts no more, and every device has the contact again', async () => {
    const { P } = await scanned()
    await sync(P.two, P.one); await sync(P.three, P.one)
    const gone = await act(P.two, { act: 'depart', contact: (await P.two.e.h.contacts())[0].id })
    expect(gone.result.ok).toBe(true)
    await sync(P.one, P.two)
    expect(await names(P.one)).toEqual([])
    write(P.three.r, 'founder', 'remove', { device: 'dev-2' })
    await sync(P.one, P.three)
    const anew = await rebuilt(P.one, P.seed)
    expect([(await names(P.one)).length, (await names(anew)).length, (await names(P.three)).length]).toEqual([1, 1, 1])
    expect(differences(await anew.e.read(), await P.one.e.read())).toEqual([])
    expect(P.one.restarted).toBe(1)
  }, 180_000)
})
