// The device that opened a relationship is removed (src/lab/log-many/OPENER.md).
import { describe, expect, test } from 'vitest'
import { copy, genesis, order, replica, take, takeContent, write, type Replica } from '../src/lab/log-foundation/graph'
import { FELL, side } from '../src/lab/log-many/side'
import { decision, sends, unsent } from '../src/lab/log-many/answer'
import { person, world, type Person, type World } from '../src/lab/log-many/state'
import { carried, opened, stateOf, type State } from '../src/lab/log-many/result'
import { answerText, hand, holderFor, holds, inLine, meet, relationshipOf, text } from '../src/lab/log-many/opener'

/* eslint-disable @typescript-eslint/no-explicit-any */

const ANSWER = 'encounter-credential-delivery', RECEIPT = 'delivery-ack'
const effect = (r: Replica, id: string): string | undefined => side(r).judged.find((j) => j.id === id)?.effect
/** the envelopes of the answers whose sending is the device's by the log, as text */
const sent = (r: Replica, request: string, device: string): unknown => { const s = sends(r, request, device); return s === 'undetermined' ? s : s.documents.map((d) => text(JSON.parse(d).item.envelope)) }

interface Scene {
  W: World, A: Person, Bea: Person
  /** the state of a device of the person that has no relationship yet */
  base: State
  /** the log of the relation as nobody has written in it, and as the phone has it */
  blank: Replica, phone: Replica
  contact: string, request: string
  /** documents other than notes and receipts that a receiver refused while notes were carried */
  refused: string[]
  o: (id: string) => any
}
/** The phone shows its card, Bea scans it, and the phone holds her request. The log of the relation has a key
 *  for each of the person's devices; `c` changes the keys. */
async function asked (): Promise<Scene> {
  const W = world()
  const o = (id: string): any => ({ when: W.tick(), actId: id + '-' + W.n() })
  const A = await person(W, 1, 'phone'), Bea = await person(W, 2, 'Bea')
  const base = await stateOf(A)
  const card = (await A.h.show({ ...o('show'), name: 'Al' })).events.find((e: any) => e.type === 'encounter.shown').card
  for (const d of (await Bea.h.scan(card, { ...o('scan'), name: 'Bea' })).outbound) {
    const got = await A.h.receive(d.envelope, W.tick())
    expect(got.disposition).toBe('unique')
    for (const x of got.outbound ?? []) expect((await Bea.h.receive(x.envelope, W.tick())).disposition).toBe('unique')
  }
  const p = (await A.h.prompts()).find((x: any) => x.kind === 'encounter-confirm')
  const blank = replica(genesis('c', 'side', { control: 'c', root: 'r-bea', keys: ['phone', 'laptop', 'tablet'], enter: true }))
  const phone = copy(blank)
  write(phone, 'phone', 'asked', { request: p.id })
  return { W, A, Bea, base, blank, phone, contact: p.contactId, request: p.id, refused: [], o }
}
/** the person accepts on the phone: the holder makes the answer, and the phone writes down the acceptance with
 *  the answer document, and what its holder holds. Nothing is handed to Bea. */
async function accepted (s: Scene): Promise<{ answer: any, entry: string }> {
  const dec = await s.A.h.decide(s.request, 'accept', s.o('decide'))
  const answer = dec.outbound.find((d: any) => String(d.type).includes(ANSWER))
  expect(dec.outbound.length).toBe(1)
  const state = await stateOf(s.A)
  expect(text(state.outbox[answer.digest].envelope)).toBe(text(answer.envelope))
  const entry = write(s.phone, 'phone', 'accepted', { request: s.request }, [answerText(answer.digest, state.outbox[answer.digest])]).id
  holds(s.phone, 'phone', s.contact, state)
  return { answer, entry }
}
/** the answer reaches Bea and her receipt the phone; the phone writes down what it holds then */
async function met (s: Scene): Promise<void> {
  const { answer } = await accepted(s)
  const steps = await carried(s.W, { from: s.A, docs: [answer] }, (from) => from === s.A ? [s.Bea] : [s.A], [s.A, s.Bea])
  expect(steps.filter((x) => x.disposition === 'failed' || x.to === 'nobody')).toEqual([])
  holds(s.phone, 'phone', s.contact, await stateOf(s.A))
}
/** the device that manages removes the phone, on what it has of the log */
const removesPhone = (has: Replica): Replica => { const m = copy(has); write(m, 'c', 'keys', { drop: ['phone'], add: [] }); return m }
/** A note from one holder to another, carried until nothing moves. `arrived`: the receiver took it, shows it,
 *  and the writer's holder has the receipt for it. Receipts for what the removed phone sent, which Bea's holder
 *  still offers and a device without the phone's outbox refuses, are not counted here (OWN.md, DERIVE.md). What
 *  else a receiver refused is kept in `refused`. */
async function note (s: Scene, from: Person, to: Person, contact: string, words: string): Promise<string> {
  const m = await from.h.sendMessage(contact, words, s.o('write'))
  if (m.ok === false) return 'refused: ' + String(m.code)
  const doc = m.outbound.find((x: any) => String(x.type).includes('/message/'))
  const steps = await carried(s.W, { from, docs: m.outbound ?? [] }, (f) => f === from ? [to] : [from], [from, to])
  const bad = steps.filter((x) => (x.disposition === 'failed' && !x.type.includes(RECEIPT)) || x.to === 'nobody')
  if (bad.some((x) => x.type.includes('/message/') || x.to === 'nobody')) return 'failed: ' + bad.map((x) => `${x.type} ${x.code ?? ''} ${x.ref ?? ''}`).join(', ')
  // what else the receiver refused on the way, beside the note
  for (const x of bad) { const told = `${x.to} refuses ${x.type} ${x.ref ?? x.code ?? ''}`; if (!s.refused.includes(told)) s.refused.push(told) }
  if (!(await to.h.inbox()).some((x: any) => x.text === words)) return 'not shown'
  return (await from.h.deliveryStatus(doc.digest)).items.some((i: any) => i.status === 'delivered') ? 'arrived' : 'no receipt'
}
const writesBea = async (s: Scene, P: Person, words: string): Promise<string> => await note(s, P, s.Bea, s.contact, words)
const beaWrites = async (s: Scene, P: Person, words: string): Promise<string> => await note(s, s.Bea, P, (await s.Bea.h.contacts())[0].id, words)
/** the acceptance whose sending the log still has open */
const unsentBefore = (r: Replica, request: string): string => decision(r, request).accepted[0]!.id
const must = (x: Person | string): Person => { if (typeof x === 'string') throw new Error(x); return x }

describe('the phone opened the relationship with Bea and is removed; the device that manages did not know the log', () => {
  test('the laptop had got the relationship and wrote Bea: the phone\'s entries fall, the laptop\'s stay, the relationship stands by the laptop, it goes on writing Bea and she it, and a tablet opened on what counts writes her too', async () => {
    const s = await asked()
    await met(s)
    const laptop = copy(s.phone)
    const L = must(await holderFor(1, 'laptop', s.base, laptop, s.contact))
    holds(laptop, 'laptop', s.contact, await stateOf(L))
    expect(await writesBea(s, L, 'from the laptop')).toBe('arrived')
    const mine = holds(laptop, 'laptop', s.contact, await stateOf(L))
    // the phone, which knows nothing of its removal, takes the laptop's entries and writes on
    hand(s.phone, laptop)
    const st = await stateOf(s.A); st.contacts[s.contact].petname = 'as the phone has it'
    const late = holds(s.phone, 'phone', s.contact, st)
    const manager = removesPhone(s.blank)
    for (const r of [s.phone, laptop]) meet(r, manager)
    meet(s.phone, laptop)
    for (const r of [laptop, manager, s.phone]) {
      const phoneWrote = order(r).filter((e) => e.writer === 'phone').map((e) => effect(r, e.id))
      expect(phoneWrote.length).toBe(5)
      expect(new Set(phoneWrote)).toEqual(new Set([FELL]))
      expect(order(r).filter((e) => e.writer === 'laptop').map((e) => effect(r, e.id))).toEqual(['in effect', 'in effect'])
      const rel = relationshipOf(r, s.contact)
      expect([rel.stands, rel.by, rel.entry]).toEqual(['yes', 'laptop', mine])
      expect(relationshipOf(r, 'another contact')).toEqual({ stands: 'no' })
      // WRONG: what fell counts. The phone's last entry has it, with what the phone made of the contact since.
      const wrong = relationshipOf(r, s.contact, { whatFellCounts: true })
      expect([wrong.by, wrong.entry, wrong.state?.contacts[s.contact].petname]).toEqual(['phone', late, 'as the phone has it'])
      // WRONG: the first entry has it
      expect(relationshipOf(r, s.contact, { theFirstHasIt: true }).entry).not.toBe(mine)
    }
    // the laptop goes on
    expect(await writesBea(s, L, 'after the removal')).toBe('arrived')
    expect(await beaWrites(s, L, 'back to you')).toBe('arrived')
    holds(laptop, 'laptop', s.contact, await stateOf(L))
    // a tablet that has the log and nothing else of the relationship
    const tablet = copy(laptop)
    const T = must(await holderFor(1, 'tablet', s.base, tablet, s.contact))
    expect((await T.h.contacts()).map((c: any) => c.id)).toEqual([s.contact])
    expect(await writesBea(s, T, 'from the tablet')).toBe('arrived')
    expect(await beaWrites(s, T, 'to the tablet')).toBe('arrived')
    expect((await s.Bea.h.contacts()).length).toBe(1)
    expect(s.refused).toEqual([])
  }, 120_000)

  test('no other device had got the relationship: nothing in the log counts, the relationship is gone, no holder is opened on it, and a device of the person cannot write Bea', async () => {
    const s = await asked()
    await met(s)
    const manager = removesPhone(s.blank)
    meet(s.phone, manager)
    const laptop = copy(manager)
    hand(laptop, s.phone)
    for (const r of [laptop, manager, s.phone]) {
      expect(new Set(order(r).filter((e) => e.writer === 'phone').map((e) => effect(r, e.id)))).toEqual(new Set([FELL]))
      expect(relationshipOf(r, s.contact)).toEqual({ stands: 'no' })
    }
    expect(await holderFor(1, 'laptop', s.base, laptop, s.contact)).toBe('no: the log has no relationship with this contact')
    const L = await opened(1, 'laptop', s.base)
    expect(await L.h.contacts()).toEqual([])
    const refused = await L.h.sendMessage(s.contact, 'hello', s.o('write')).then((m: any) => m.ok === false ? 'refused' : 'sent', () => 'refused')
    expect(refused).toBe('refused')
    // WRONG: what fell counts. A holder is opened on the removed phone's entry, and Bea takes what it writes:
    // nothing but the rule ends the relationship.
    const W = must(await holderFor(1, 'laptop', s.base, laptop, s.contact, undefined, { whatFellCounts: true }))
    expect(await writesBea(s, W, 'from a relationship that is gone')).toBe('arrived')
    expect(s.refused).toEqual([])
  }, 120_000)

  test('the laptop has the entries and not the state they name: undetermined, and no holder is opened', async () => {
    const s = await asked()
    await met(s)
    const laptop = copy(s.blank)
    for (const e of order(s.phone)) take(laptop, e)
    expect(relationshipOf(laptop, s.contact).stands).toBe('undetermined')
    expect(await holderFor(1, 'laptop', s.base, laptop, s.contact)).toBe('undetermined: the entry is here and the state it names is not')
    hand(laptop, s.phone)
    expect(relationshipOf(laptop, s.contact).stands).toBe('yes')
    // an entry that names no state is no `held`
    const bare = write(laptop, 'laptop', 'held', { contact: s.contact }).id
    expect(effect(laptop, bare)).toBe('no effect: not the form of its kind')
    expect(relationshipOf(laptop, s.contact).by).toBe('phone')
  }, 120_000)
})

describe('the device that manages had the log when it removed the phone', () => {
  test('what the phone wrote before stays: the relationship stands by the phone\'s entry, a laptop that gets the log only now takes it over and writes Bea; what the phone writes after does not count', async () => {
    const s = await asked()
    await met(s)
    const before = relationshipOf(s.phone, s.contact).entry
    const manager = removesPhone(s.phone)
    const st = await stateOf(s.A); st.contacts[s.contact].petname = 'as the phone has it'
    const late = holds(s.phone, 'phone', s.contact, st)
    meet(s.phone, manager)
    const laptop = copy(manager)
    expect(effect(laptop, late)).toBe(FELL)
    const rel = relationshipOf(laptop, s.contact)
    expect([rel.stands, rel.by, rel.entry]).toEqual(['yes', 'phone', before])
    const L = must(await holderFor(1, 'laptop', s.base, laptop, s.contact))
    expect(await writesBea(s, L, 'from the laptop')).toBe('arrived')
    expect(await beaWrites(s, L, 'back to you')).toBe('arrived')
    expect(s.refused).toEqual([])
  }, 120_000)
})

describe('the phone accepted Bea\'s request and is removed before its answer reached her', () => {
  /** laptop and tablet each have the log with the acceptance and the removal, and know nothing of each other */
  async function twoTakers (): Promise<{ s: Scene, answer: any, entry: string, laptop: Replica, tablet: Replica }> {
    const s = await asked()
    const { answer, entry } = await accepted(s)
    const manager = removesPhone(s.phone)
    const laptop = copy(manager), tablet = copy(manager)
    expect(effect(laptop, entry)).toBe('in effect')
    expect(unsent(laptop, s.request)).toEqual([entry])
    write(laptop, 'laptop', 'takeover', { accepted: entry })
    write(tablet, 'tablet', 'takeover', { accepted: entry })
    return { s, answer, entry, laptop, tablet }
  }
  /** what a holder hands out of the answer, over some time: the envelopes as text */
  async function offers (s: Scene, P: Person, answer: any): Promise<string[]> {
    const out: string[] = []
    for (let i = 0; i < 4; i++) { s.W.ahead(600_000 * 6 ** i); for (const d of (await P.h.resume(s.W.tick())).outbound ?? []) if (d.digest === answer.digest) out.push(text(d.envelope)) }
    return out
  }
  const receiptOf = async (s: Scene, envelope: any): Promise<{ disposition: string, receipt: any }> => {
    const got = await s.Bea.h.receive(envelope, s.W.tick())
    return { disposition: got.disposition, receipt: (got.outbound ?? []).find((x: any) => String(x.type).includes(RECEIPT)) }
  }

  test('two devices take the sending over apart: each hands Bea the very bytes the phone\'s holder made; she takes the first, knows the second, gives a receipt for each, and has one contact', async () => {
    const { s, answer, laptop, tablet } = await twoTakers()
    const original = text(answer.envelope)
    // a device that has the entries and the state, and not the answer document: undetermined, no holder
    const part = copy(s.blank)
    for (const e of order(laptop)) take(part, e)
    const state = relationshipOf(laptop, s.contact).entry as string
    takeContent(part, (laptop.accepted[state] as any).content[0], laptop.contents[(laptop.accepted[state] as any).content[0]] as string)
    expect(relationshipOf(part, s.contact).stands).toBe('yes')
    expect(sent(part, s.request, 'laptop')).toBe('undetermined')
    expect(await holderFor(1, 'laptop', s.base, part, s.contact, s.request)).toBe('undetermined: the answer document is not here')
    const holders: Person[] = []
    for (const [name, r] of [['laptop', laptop], ['tablet', tablet]] as Array<[string, Replica]>) {
      // by the log the sending is this device's, and the document is the one the acceptance holds
      expect(sent(r, s.request, name)).toEqual([original])
      const P = must(await holderFor(1, name, s.base, r, s.contact, s.request))
      const offered = await offers(s, P, answer)
      expect(offered.length).toBeGreaterThan(0)
      expect(new Set(offered)).toEqual(new Set([original]))
      holders.push(P)
    }
    const seen: string[] = []
    for (const P of holders) {
      const { disposition, receipt } = await receiptOf(s, JSON.parse(original))
      seen.push(disposition)
      expect((await P.h.receive(receipt.envelope, s.W.tick())).disposition).toBe('unique')
      // with the receipt the holder offers the answer no more
      expect(await offers(s, P, answer)).toEqual([])
    }
    expect(seen).toEqual(['unique', 'duplicate-known'])
    expect((await s.Bea.h.contacts()).length).toBe(1)
    // both go on with Bea
    expect(await writesBea(s, holders[0]!, 'from the laptop')).toBe('arrived')
    expect(await writesBea(s, holders[1]!, 'from the tablet')).toBe('arrived')
    expect(await beaWrites(s, holders[0]!, 'to the laptop')).toBe('arrived')
    expect(s.refused).toEqual([])
  }, 120_000)

  test('they hear of each other before either hands it out: the sending is with one of them, the other\'s holder offers nothing; after Bea\'s receipt it is with none', async () => {
    const { s, answer, entry, laptop, tablet } = await twoTakers()
    const original = text(answer.envelope)
    meet(laptop, tablet)
    const who = ['laptop', 'tablet'].filter((d) => (sent(laptop, s.request, d) as string[]).length > 0)
    expect(who.length).toBe(1)
    const one = who[0]!, other = one === 'laptop' ? 'tablet' : 'laptop'
    for (const r of [laptop, tablet]) { expect(sent(r, s.request, one)).toEqual([original]); expect(sent(r, s.request, other)).toEqual([]); expect(sent(r, s.request, 'phone')).toEqual([]) }
    // the other device with the entries and the state, and not the answer document: it cannot tell what of its
    // outbox the acceptance means, and opens no holder
    const part = copy(s.blank)
    for (const e of order(laptop)) take(part, e)
    const st = (laptop.accepted[relationshipOf(laptop, s.contact).entry as string] as any).content[0]
    takeContent(part, st, laptop.contents[st] as string)
    expect(sent(part, s.request, other)).toEqual([])
    expect(await holderFor(1, other, s.base, part, s.contact, s.request)).toBe('undetermined: the answer document is not here')
    const O = must(await holderFor(1, other, s.base, laptop, s.contact, s.request))
    expect(await offers(s, O, answer)).toEqual([])
    // WRONG: a device takes what is owed whether or not the sending is its own
    const wrong = must(await holderFor(1, other, s.base, laptop, s.contact, s.request, { takesWhatIsOwedAnyway: true }))
    expect((await offers(s, wrong, answer)).length).toBeGreaterThan(0)
    const S = must(await holderFor(1, one, s.base, laptop, s.contact, s.request))
    const offered = await offers(s, S, answer)
    expect(new Set(offered)).toEqual(new Set([original]))
    const { disposition, receipt } = await receiptOf(s, JSON.parse(offered[0]!))
    expect(disposition).toBe('unique')
    expect((await S.h.receive(receipt.envelope, s.W.tick())).disposition).toBe('unique')
    const r = one === 'laptop' ? laptop : tablet
    write(r, one, 'acked', { doc: (r.accepted[entry] as any).content[0] })
    holds(r, one, s.contact, await stateOf(S))
    meet(laptop, tablet)
    for (const x of [laptop, tablet]) { for (const d of ['phone', 'laptop', 'tablet']) expect(sent(x, s.request, d)).toEqual([]); expect(unsent(x, s.request)).toEqual([]) }
    // the other device opens its holder on what the log has now and writes Bea; so does the one
    const O2 = must(await holderFor(1, other, s.base, laptop, s.contact, s.request))
    expect(await offers(s, O2, answer)).toEqual([])
    expect(await writesBea(s, O2, 'from the other')).toBe('arrived')
    expect(s.refused).toEqual([])
    expect(await writesBea(s, S, 'from the one')).toBe('arrived')
    expect((await s.Bea.h.contacts()).length).toBe(1)
    // Two holders opened on one state each issue the person's star by the same count: Bea took the other's and
    // refuses the one's, of the same count. The notes arrive all the same.
    expect(s.refused.sort()).toEqual(['Bea refuses group-star/0.1 RLTP-TRU-5150', 'Bea refuses star/0.2 RLTP-TRU-5150'])
  }, 120_000)

  test('both had opened their holders before they heard of each other: the device that is relieved, opened again on its own state, offers the answer no more and keeps the note it has waiting; the other goes on with the answer as its holder has it; after the receipt none offers it', async () => {
    const { s, answer, laptop, tablet } = await twoTakers()
    const original = text(answer.envelope)
    const log: Record<string, Replica> = { laptop, tablet }, state: Record<string, State> = {}, waiting: Record<string, string> = {}
    for (const name of ['laptop', 'tablet']) {
      const P = must(await holderFor(1, name, s.base, log[name]!, s.contact, s.request))
      // (one attempt each, close together: a holder of 0.52.0 gives a document up seven days after its first attempt)
      s.W.ahead(600_000)
      expect(((await P.h.resume(s.W.tick())).outbound ?? []).filter((d: any) => d.digest === answer.digest).map((d: any) => text(d.envelope))).toEqual([original])
      // each also has a note of its own waiting for Bea
      const m = await P.h.sendMessage(s.contact, 'waiting on the ' + name, s.o('write'))
      expect(m.ok).not.toBe(false)
      waiting[name] = m.outbound.find((x: any) => String(x.type).includes('/message/')).digest
      state[name] = await stateOf(P)
      // (with what else its holder has ready for Bea)
      expect(Object.keys(state[name]!.outbox)).toEqual(expect.arrayContaining([answer.digest, waiting[name]]))
      expect(Object.keys(state[name]!.outbox).length).toBeGreaterThan(2)
    }
    meet(laptop, tablet)
    const one = ['laptop', 'tablet'].find((d) => (sent(laptop, s.request, d) as string[]).length > 0) as string, other = one === 'laptop' ? 'tablet' : 'laptop'
    expect(sent(laptop, s.request, other)).toEqual([])
    // the relieved device, on its own state
    const O = must(await holderFor(1, other, state[other]!, log[other]!, s.contact, s.request))
    // all it had ready stays, but the answer
    expect(Object.keys((await stateOf(O)).outbox).sort()).toEqual(Object.keys(state[other]!.outbox).filter((d) => d !== answer.digest).sort())
    expect(Object.keys((await stateOf(O)).outbox)).toContain(waiting[other])
    expect(await offers(s, O, answer)).toEqual([])
    // WRONG: it keeps what it had. The relieved device goes on offering the answer.
    const wrong = must(await holderFor(1, other, state[other]!, log[other]!, s.contact, s.request, { keepsWhatItHad: true }))
    expect((await offers(s, wrong, answer)).length).toBeGreaterThan(0)
    // the device whose sending it is keeps the answer as its holder has it, with the attempts it counted
    const kept = inLine(one, state[one]!, log[one]!, s.contact, s.request) as State
    expect(state[one]!.outbox[answer.digest].attempt).toBeGreaterThan(1)
    expect(kept.outbox[answer.digest]).toEqual(state[one]!.outbox[answer.digest])
    // WRONG: put anew from the log, the count of attempts starts over
    expect((inLine(one, state[one]!, log[one]!, s.contact, s.request, { putsItAnew: true }) as State).outbox[answer.digest].attempt).toBe(1)
    const S = must(await holderFor(1, one, state[one]!, log[one]!, s.contact, s.request))
    const offered = await offers(s, S, answer)
    expect(offered.length).toBeGreaterThan(0)
    expect(new Set(offered)).toEqual(new Set([original]))
    const { disposition, receipt } = await receiptOf(s, JSON.parse(offered[0]!))
    expect(disposition).toBe('unique')
    expect((await S.h.receive(receipt.envelope, s.W.tick())).disposition).toBe('unique')
    write(log[one]!, one, 'acked', { doc: (log[one]!.accepted[unsentBefore(log[one]!, s.request)] as any).content[0] })
    meet(laptop, tablet)
    // opened again after that, on their own states: neither offers the answer, each still has its note
    for (const [name, P] of [[one, S], [other, O]] as Array<[string, Person]>) {
      const again = must(await holderFor(1, name, await stateOf(P), log[name]!, s.contact, s.request))
      expect(await offers(s, again, answer)).toEqual([])
      expect(Object.keys((await stateOf(again)).outbox)).toContain(waiting[name])
    }
    expect((await s.Bea.h.contacts()).length).toBe(1)
  }, 120_000)

  test('the other device writes down what it holds, so the last state in the log has no answer ready: the device whose sending it is, opened on what the log has, offers the original all the same', async () => {
    const { s, answer, laptop, tablet } = await twoTakers()
    const original = text(answer.envelope)
    const log: Record<string, Replica> = { laptop, tablet }
    meet(laptop, tablet)
    const one = ['laptop', 'tablet'].find((d) => (sent(laptop, s.request, d) as string[]).length > 0) as string, other = one === 'laptop' ? 'tablet' : 'laptop'
    const O = must(await holderFor(1, other, s.base, log[other]!, s.contact, s.request))
    expect(Object.keys((await stateOf(O)).outbox)).toEqual([])
    const last = holds(log[other]!, other, s.contact, await stateOf(O))
    meet(laptop, tablet)
    for (const r of [laptop, tablet]) {
      expect(relationshipOf(r, s.contact).entry).toBe(last)
      expect(Object.keys(relationshipOf(r, s.contact).state!.outbox)).toEqual([])
      expect(sent(r, s.request, one)).toEqual([original])
    }
    const S = must(await holderFor(1, one, s.base, log[one]!, s.contact, s.request))
    const offered = await offers(s, S, answer)
    expect(offered.length).toBeGreaterThan(0)
    expect(new Set(offered)).toEqual(new Set([original]))
    const { disposition, receipt } = await receiptOf(s, JSON.parse(offered[0]!))
    expect(disposition).toBe('unique')
    expect((await S.h.receive(receipt.envelope, s.W.tick())).disposition).toBe('unique')
    expect(await offers(s, S, answer)).toEqual([])
    expect(await writesBea(s, S, 'from the one')).toBe('arrived')
  }, 120_000)

  test('an answer of its own, not the original: a device that took the relationship over holds no request to answer; a tablet opened on the phone\'s whole state makes other bytes, Bea takes both answers as new, has one contact, and both devices write her', async () => {
    const s = await asked()
    holds(s.phone, 'phone', s.contact, await stateOf(s.A))
    const took = must(await holderFor(1, 'tablet', s.base, copy(s.phone), s.contact))
    expect(await took.h.prompts()).toEqual([])
    const T = await opened(1, 'tablet', await stateOf(s.A))
    const { answer } = await accepted(s)
    const own = (await T.h.decide(s.request, 'accept', s.o('decide'))).outbound
    expect(own.map((d: any) => [String(d.type).includes(ANSWER), d.digest === answer.digest, text(d.envelope) === text(answer.envelope)])).toEqual([[true, false, false]])
    const seen: string[] = []
    for (const d of [answer, ...own]) seen.push((await s.Bea.h.receive(d.envelope, s.W.tick())).disposition)
    expect(seen).toEqual(['unique', 'unique'])
    expect((await s.Bea.h.contacts()).length).toBe(1)
    expect(await writesBea(s, T, 'from the tablet')).toBe('arrived')
    expect(await writesBea(s, s.A, 'from the phone')).toBe('arrived')
    expect(await beaWrites(s, T, 'to the tablet')).toBe('arrived')
    // two holders on one state each issue what the person owes Bea by the same counts: she took the tablet's and
    // refuses the phone's
    expect(s.refused.sort()).toEqual(['Bea refuses continuity-probe/0.1 RLTP-TRU-6700', 'Bea refuses group-star/0.1 RLTP-TRU-5150', 'Bea refuses star/0.2 RLTP-TRU-5150'])
  }, 120_000)
})
