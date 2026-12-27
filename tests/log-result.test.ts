// Result, not act (src/lab/log-many/RESULT.md): a second device takes over what an act of the first came to,
// instead of running the act again on its own holder.
import { describe, expect, test } from 'vitest'
import { other, person, world, type Person, type World } from '../src/lab/log-many/state'
import { carried, differing, entriesOf, opened, shown, stateOf, takeOver, type Step, type Taking } from '../src/lab/log-many/result'

/* eslint-disable @typescript-eslint/no-explicit-any */

const SEED = 1
interface Scene { W: World, o: (id: string) => any, P: Person, L: Person, B: Person, C: Person, b: string, c: string, alOfB: string, alOfC: string }

/** who takes what: a document goes to the holders of the contact it is for, in the order given */
const router = (table: [Person, Record<string, Person[]>][]) => (from: Person, doc: any): readonly Person[] => table.find(([p]) => p === from)?.[1][doc.recipient.contactId] ?? []
const told = (steps: Step[]): string[] => steps.map((s) => `${s.to}: ${s.type} ${s.disposition}`)

/** the phone and the laptop of one person, the laptop opened on a copy of the phone's state; then, apart from
 *  each other, the phone meets Bea and the laptop meets Cy */
async function apart (): Promise<Scene> {
  const W = world()
  const o = (id: string): any => ({ when: W.tick(), actId: id + '-' + W.n() })
  const P = await person(W, SEED, 'phone'), B = await other(W, 2, 'Bea'), C = await other(W, 3, 'Cy')
  const L = await opened(SEED, 'laptop', await stateOf(P))
  const meet = async (A: Person, F: Person): Promise<[string, string]> => {
    const card = (await F.h.show({ ...o('show'), name: F.name })).events.find((e: any) => e.type === 'encounter.shown').card
    const scan = await A.h.scan(card, { ...o('scan'), name: 'Al' })
    const steps = await carried(W, { from: A, docs: scan.outbound }, (from) => from === A ? [F] : [A], [A, F])
    expect(steps.filter((s) => s.disposition === 'failed' || s.to === 'nobody')).toEqual([])
    const mine = (await A.h.contacts()).map((x: any) => x.id), theirs = (await F.h.contacts()).map((x: any) => x.id)
    expect([mine.length, theirs.length]).toEqual([1, 1])
    return [mine[0], theirs[0]]
  }
  const [b, alOfB] = await meet(P, B)
  const [c, alOfC] = await meet(L, C)
  // the two devices have not done the same number of things
  expect((await L.h.rename(c, 'Cy C.', o('rn-cy'))).ok).not.toBe(false)
  return { W, o, P, L, B, C, b, c, alOfB, alOfC }
}
/** the laptop after it took over Bea from the phone */
async function taken (s: Scene, how: Taking = {}): Promise<Person> {
  const mine = await stateOf(s.L), theirs = await stateOf(s.P)
  const before = JSON.stringify([mine, theirs])
  const next = takeOver(mine, theirs, s.b, how).state
  // taking over reads the two states and changes neither
  expect(JSON.stringify([mine, theirs])).toBe(before)
  return opened(SEED, 'laptop', next)
}

describe('two devices each met a friend, apart; one takes over the other\'s contact', () => {
  test('the laptop stands as the phone does for Bea, keeps Cy, and the library\'s own checks hold', async () => {
    const s = await apart()
    const L2 = await taken(s)
    expect(await shown(L2, s.b)).toEqual(await shown(s.P, s.b))
    expect(await shown(L2, s.b)).not.toBeNull()
    expect(await shown(L2, s.c)).toEqual(await shown(s.L, s.c))
    // every entry of Bea is as on the phone, but the numbers of the openings, which the laptop counts itself
    expect(differing(await stateOf(L2), await stateOf(s.P), s.b)).toEqual(['openings.led'])
    // left alone, the laptop offers again what the phone offers again (the library repeats its receipts for a
    // while), the same bytes, and beside it what it owes Cy
    const when = s.W.tick()
    const again = (X: Person, contact: string) => async (): Promise<string[]> => (await X.h.resume(when)).outbound.filter((d: any) => d.recipient.contactId === contact).map((d: any) => d.digest).sort()
    const fromLaptop = await again(L2, s.b)()
    expect(fromLaptop).toEqual(await again(s.P, s.b)())
    expect(fromLaptop.length).toBeGreaterThan(0)
  }, 30_000)

  test('the other way round too: the phone takes over Cy from the laptop', async () => {
    const s = await apart()
    const P2 = await opened(SEED, 'phone', takeOver(await stateOf(s.P), await stateOf(s.L), s.c).state)
    expect(await shown(P2, s.c)).toEqual(await shown(s.L, s.c))
    expect(await shown(P2, s.b)).toEqual(await shown(s.P, s.b))
    expect(differing(await stateOf(P2), await stateOf(s.L), s.c)).toEqual(['openings.led'])
  }, 30_000)

  test('the laptop writes to Bea, Bea takes it and her receipt fits; Bea writes, the laptop takes it', async () => {
    const s = await apart()
    const L2 = await taken(s)
    const route = router([[L2, { [s.b]: [s.B], [s.c]: [s.C] }], [s.B, { [s.alOfB]: [L2] }], [s.C, { [s.alOfC]: [L2] }]])
    const sent = await L2.h.sendMessage(s.b, 'from the laptop', s.o('m'))
    expect(sent.ok).not.toBe(false)
    // beside the message the library repeats receipts; nothing fails and nothing stays on the way
    const fine = (steps: Step[], first: string[]): void => {
      expect(told(steps).slice(0, 2)).toEqual(first)
      expect(steps.filter((x) => x.disposition === 'failed' || x.to === 'nobody')).toEqual([])
    }
    fine(await carried(s.W, { from: L2, docs: sent.outbound }, route, [L2, s.B, s.C]), ['Bea: message/0.1 unique', 'laptop: delivery-ack/0.1 unique'])
    const back = await s.B.h.sendMessage(s.alOfB, 'hello laptop', s.o('mb'))
    fine(await carried(s.W, { from: s.B, docs: back.outbound }, route, [L2, s.B, s.C]), ['laptop: message/0.1 unique', 'Bea: delivery-ack/0.1 unique'])
    // and its own contact still works
    const toCy = await L2.h.sendMessage(s.c, 'hello Cy', s.o('mc'))
    fine(await carried(s.W, { from: L2, docs: toCy.outbound }, route, [L2, s.B, s.C]), ['Cy: message/0.1 unique', 'laptop: delivery-ack/0.1 unique'])
  }, 30_000)
})

describe('what is taken over wrongly shows', () => {
  test('the numbers of the openings as the phone counted them: the library\'s check of the laptop fails', async () => {
    const s = await apart()
    const L2 = await taken(s, { foreignNumbers: true })
    await expect(L2.h.resume(s.W.tick())).rejects.toThrow(/openings/)
  }, 30_000)
  test('without the lists of the whole holder: the laptop does not stand as the phone does', async () => {
    const s = await apart()
    let seen: unknown
    try { const L2 = await taken(s, { noLists: true }); await L2.h.resume(s.W.tick()); seen = JSON.stringify(await shown(L2, s.b)) === JSON.stringify(await shown(s.P, s.b)) ? 'same' : 'differs' } catch (e: any) { seen = 'refused: ' + String(e.message).slice(0, 60) }
    expect(seen).toMatch(/^refused: shape at \$\.recognition\.anchors/)
  }, 30_000)
  test('without the relationship itself: refused', async () => {
    const s = await apart()
    let seen: unknown
    try { const L2 = await taken(s, { noRelationship: true }); await L2.h.resume(s.W.tick()); seen = JSON.stringify(await shown(L2, s.b)) === JSON.stringify(await shown(s.P, s.b)) ? 'same' : 'differs' } catch (e: any) { seen = 'refused: ' + String(e.message).slice(0, 60) }
    expect(seen).toMatch(/^refused: invariants broken/)
  }, 30_000)
})

describe('what is owed to the outside', () => {
  /** the phone wrote to Bea and the message has not gone out yet */
  async function pending (how: Taking): Promise<{ s: Scene, L2: Person, sent: any }> {
    const s = await apart()
    const sent = await s.P.h.sendMessage(s.b, 'from the phone', s.o('m'))
    return { s, L2: await taken(s, how), sent }
  }
  const forBea = (s: Scene, docs: any[]): any[] => docs.filter((d: any) => d.recipient.contactId === s.b && d.type.endsWith('/message/0.1'))
  test('taken over with what is owed: a day later the laptop offers the phone\'s message too, the same bytes; Bea takes it once, and her receipt fits on the laptop', async () => {
    const { s, L2, sent } = await pending({})
    // a day later on the clock all holders share
    s.W.ahead(86_400_000)
    const later = forBea(s, (await L2.h.resume(s.W.tick())).outbound)
    expect(later.map((d: any) => d.digest)).toEqual([sent.outbound[0].digest])
    const route = router([[L2, { [s.b]: [s.B] }], [s.P, { [s.b]: [s.B] }], [s.B, { [s.alOfB]: [L2, s.P] }]])
    const steps = await carried(s.W, { from: L2, docs: [...later, ...sent.outbound] }, route, [s.B])
    expect(told(steps).filter((x) => x.includes('message/0.1'))).toEqual(['Bea: message/0.1 unique', 'Bea: message/0.1 duplicate-known'])
    expect(told(steps)).toContain('laptop: delivery-ack/0.1 unique')
    expect(steps.filter((x) => x.disposition === 'failed')).toEqual([])
  }, 30_000)
  test('taken over without what is owed: the laptop offers nothing of the phone\'s, and Bea\'s receipt for the phone\'s message does not fit on the laptop', async () => {
    const { s, L2, sent } = await pending({ withoutOwed: true })
    s.W.ahead(86_400_000)
    expect(forBea(s, (await L2.h.resume(s.W.tick())).outbound)).toEqual([])
    const route = router([[s.P, { [s.b]: [s.B] }], [s.B, { [s.alOfB]: [L2] }]])
    const steps = told(await carried(s.W, { from: s.P, docs: sent.outbound }, route, [s.B]))
    expect(steps.slice(0, 2)).toEqual(['Bea: message/0.1 unique', 'laptop: delivery-ack/0.1 failed'])
  }, 30_000)
})

describe('both devices go on in the same relationship, apart', () => {
  test('each writes to Bea: what Bea makes of it, whose receipts fit where, and what a second taking over keeps', async () => {
    const s = await apart()
    const L2 = await taken(s)
    const p1 = await s.P.h.sendMessage(s.b, 'p1', s.o('p1')), l1 = await L2.h.sendMessage(s.b, 'l1', s.o('l1'))
    const route = router([[L2, { [s.b]: [s.B], [s.c]: [s.C] }], [s.P, { [s.b]: [s.B] }], [s.B, { [s.alOfB]: [s.P, L2] }], [s.C, { [s.alOfC]: [L2] }]])
    const steps = [...await carried(s.W, { from: s.P, docs: p1.outbound }, route, [s.B]), ...await carried(s.W, { from: L2, docs: l1.outbound }, route, [s.B])]
    // Bea takes both; her receipt for each fits on the device that wrote it (it is offered to the phone first)
    expect(told(steps).filter((x) => x.includes('unique'))).toEqual(['Bea: message/0.1 unique', 'phone: delivery-ack/0.1 unique', 'Bea: message/0.1 unique', 'laptop: delivery-ack/0.1 unique'])
    expect(steps.filter((x) => x.disposition === 'failed' && x.to === 'laptop')).toEqual([])
    const sP = await stateOf(s.P), sL = await stateOf(L2)
    // the two differ only in entries each has under a key of its own (the act, the document), not in an entry both hold
    const own = (st: any, kind: string): string[] => entriesOf(st, s.b).filter(([k]) => k === kind).map(([, key]) => key)
    expect(differing(sP, sL, s.b)).toEqual(['acts', 'openings.led', 'outbox'])
    for (const kind of ['acts', 'outbox']) expect(own(sP, kind).filter((k) => own(sL, kind).includes(k)).every((k) => JSON.stringify((sP as any)[kind][k]) === JSON.stringify((sL as any)[kind][k]))).toBe(true)
    // so a second taking over adds and loses nothing: the phone then holds both messages as sent
    const P3 = await opened(SEED, 'phone', takeOver(sP, sL, s.b).state)
    const sP3 = await stateOf(P3)
    for (const kind of ['acts', 'outbox']) expect(own(sP3, kind).sort()).toEqual([...new Set([...own(sP, kind), ...own(sL, kind)])].sort())
    // and each of them as its source has it, to the last step of its history: what the laptop holds as the laptop
    // has it (for an entry both hold that is the phone's too), the rest as the phone had it
    for (const kind of ['acts', 'outbox']) for (const k of own(sP3, kind)) expect([kind, k, JSON.stringify((sP3 as any)[kind][k])]).toEqual([kind, k, JSON.stringify(((own(sL, kind).includes(k) ? sL : sP) as any)[kind][k])])
    const sentOf = (st: any, digest: string): string[] => st.outbox[digest].history.map((h: any) => h.state ?? h.to ?? h.trias ?? JSON.stringify(h))
    expect(sentOf(sP3, l1.outbound[0].digest)).toEqual(sentOf(sL, l1.outbound[0].digest))
    expect(sentOf(sP3, l1.outbound[0].digest).length).toBeGreaterThan(1)
    // taking the same over once more changes nothing, the numbers of the openings included
    const again = takeOver(sP3, sL, s.b).state
    expect(JSON.stringify(again)).toBe(JSON.stringify(sP3))
    expect(JSON.stringify(takeOver(sP3, sL, s.b, { renumbers: true }).state)).not.toBe(JSON.stringify(sP3))
    const next = await P3.h.sendMessage(s.b, 'p2', s.o('p2'))
    const route3 = router([[P3, { [s.b]: [s.B] }], [s.B, { [s.alOfB]: [P3] }]])
    expect(told(await carried(s.W, { from: P3, docs: next.outbound }, route3, [s.B])).slice(0, 2)).toEqual(['Bea: message/0.1 unique', 'phone: delivery-ack/0.1 unique'])
  }, 30_000)

  test('the phone renames Bea, the laptop gives her trust: both change an entry both hold, and taking over whole entries loses the name', async () => {
    const s = await apart()
    const L2 = await taken(s)
    await s.P.h.rename(s.b, 'Bea B.', s.o('rn'))
    await L2.h.trust(s.b, s.o('tr'))
    const sP = await stateOf(s.P), sL = await stateOf(L2)
    expect(differing(sP, sL, s.b)).toEqual(['acts', 'contacts', 'duties', 'openings.led'])
    const contact = (st: any): any => ({ petname: st.contacts[s.b].petname, anchorMapping: st.contacts[s.b].settings.anchorMapping })
    expect(contact(sP)).toEqual({ petname: 'Bea B.', anchorMapping: 'default' })
    expect(contact(sL)).toEqual({ petname: undefined, anchorMapping: 'on' })
    // the phone takes over Bea again: the laptop's entry stands in place of its own, and the name is gone
    const P3 = await opened(SEED, 'phone', takeOver(sP, sL, s.b).state)
    expect(contact(await stateOf(P3))).toEqual({ petname: undefined, anchorMapping: 'on' })
  }, 30_000)
})
