// Removing a contact on one device beside meeting the same person again on another (src/lab/log-many/REMEET.md).
import { describe, expect, test } from 'vitest'
import type { Person } from '../src/lab/log-many/state'
import { carried, opened, shown, stateOf } from '../src/lab/log-many/result'
import { SEED, benAfter, bothWrite, laptopAfter, libraryRemovesOnlyTheOld, phoneAfter, scene, sceneRanked, tuplesOf, writes, type Ranking, type Scene } from '../src/lab/log-many/remeet'

/* eslint-disable @typescript-eslint/no-explicit-any */

const RANKINGS: Ranking[] = ['the old leads', 'the new leads']
const ranked = async (r: Ranking): Promise<Scene> => { const s = await sceneRanked(r); if (s === null) throw new Error(`undetermined: no run in which ${r}`); return s }
const holder = (x: Person | string): Person => { if (typeof x === 'string') throw new Error('the library refuses the state: ' + x); return x }
const labels = async (A: Person): Promise<string[]> => tuplesOf(await stateOf(A)).map((t) => t.label)

describe('the laptop removes Ben, the phone meets Ben again; the recognition has run when the phone hears of the removal', () => {
  test.each(RANKINGS)('%s: one relationship holds both tuples on both sides, and the removal reached the old one only', async (r) => {
    const s = await ranked(r)
    const [mine, bens] = [tuplesOf(await stateOf(s.P)), tuplesOf(await stateOf(s.B))]
    expect(new Set(mine.map((t) => t.rel)).size).toBe(1)
    expect(new Set(bens.map((t) => t.rel)).size).toBe(1)
    expect(s.removal.tuples).toEqual([s.old.mine])
    // where the old tuple leads, each side refuses exactly one probe, under the library's rule for an arrival on
    // a tuple that does not lead; nothing else is refused
    const probe = (to: string): unknown => ({ to, type: 'continuity-probe/0.1', ref: 'RLTP-TRU-6240' })
    expect(s.refused).toEqual(r === 'the old leads' ? [probe('Ben'), probe('phone')] : [])
    expect(await labels(s.L)).toEqual([])
    const inUse = r === 'the old leads' ? [s.old.mine, s.old.bens] : [s.fresh.mine, s.fresh.bens]
    expect([...mine, ...bens].filter((t) => t.inUse).map((t) => t.label).sort()).toEqual(inUse.sort())
  }, 120_000)

  test.each(RANKINGS)('%s: before the removal is applied, the phone and Ben write to each other', async (r) => {
    const s = await ranked(r)
    expect(await bothWrite(s.W, s.P, s.B)).toMatchObject({ outcome: 'yes' })
  }, 120_000)

  test.each(RANKINGS)('%s: the library\'s own removal cannot take the old tuple alone', async (r) => {
    const s = await ranked(r)
    expect(await libraryRemovesOnlyTheOld(s)).toEqual({ outcome: 'no', why: 'the act names a relationship, and the relationship holds both tuples: both left' })
  }, 120_000)

  test.each(RANKINGS)('%s: with the old tuple taken out, the phone holds the new one in use and the library\'s checks hold', async (r) => {
    const s = await ranked(r)
    const P2 = holder(await phoneAfter(s))
    expect(tuplesOf(await stateOf(P2)).map((t) => [t.label, t.inUse])).toEqual([[s.fresh.mine, true]])
    expect((await P2.h.contacts()).length).toBe(1)
    // Ben's holder was told nothing and stands as before
    expect((await labels(s.B)).sort()).toEqual([s.old.bens, s.fresh.bens].sort())
  }, 120_000)

  test('the new leads: the phone and Ben write to each other', async () => {
    const s = await ranked('the new leads')
    expect(await bothWrite(s.W, holder(await phoneAfter(s)), s.B)).toMatchObject({ outcome: 'yes' })
  }, 120_000)

  test('the old leads: Ben gets the person\'s messages, the person does not get Ben\'s', async () => {
    const s = await ranked('the old leads')
    const P2 = holder(await phoneAfter(s))
    const got = await bothWrite(s.W, P2, s.B)
    expect(got.outcome).toBe('no')
    expect(got.why).toMatch(/^the person does not get Ben's message \([1-9]\d* failed\)$/)
    expect(got.out).toMatchObject({ sent: true, taken: true })
    expect(got.back).toMatchObject({ sent: true, taken: false })
    expect(got.back!.failed).toBeGreaterThan(0)
    // taking the person's message on the tuple set aside does not move Ben to it
    expect(tuplesOf(await stateOf(s.B)).filter((t) => t.inUse).map((t) => t.label)).toEqual([s.old.bens])
    // and it stays so: a second round is no better
    const again = await bothWrite(s.W, P2, s.B)
    expect(again.out).toMatchObject({ sent: true, taken: true })
    expect(again.back).toMatchObject({ sent: true, taken: false })
    expect(again.back!.failed).toBeGreaterThan(0)
  }, 120_000)

  test('the old leads: once Ben\'s holder lets go of its old tuple too, both write to each other', async () => {
    const s = await ranked('the old leads')
    const P2 = holder(await phoneAfter(s)), B2 = holder(await benAfter(s))
    expect(tuplesOf(await stateOf(B2)).map((t) => [t.label, t.inUse])).toEqual([[s.fresh.bens, true]])
    expect(await bothWrite(s.W, P2, B2)).toMatchObject({ outcome: 'yes' })
  }, 120_000)

  test.each(RANKINGS)('%s: the laptop takes Ben over from the phone, keeps its removal, and stands as the phone does', async (r) => {
    const s = await ranked(r)
    const P2 = holder(await phoneAfter(s)), L2 = holder(await laptopAfter(s))
    expect(await labels(L2)).toEqual([s.fresh.mine])
    const c = (await P2.h.contacts())[0].id
    expect(await shown(L2, c)).not.toBeNull()
    expect(await shown(L2, c)).toEqual(await shown(P2, c))
    // and the laptop is as well off toward Ben as the phone is: Ben gets its message in both rankings; Ben's
    // message, sent, reaches it only where the new tuple leads
    const got = await bothWrite(s.W, L2, s.B)
    expect(got.outcome).toBe(r === 'the new leads' ? 'yes' : 'no')
    expect(got.out).toMatchObject({ sent: true, taken: true })
    expect(got.back).toMatchObject({ sent: true, taken: r === 'the new leads' })
    expect(got.back!.failed > 0).toBe(r === 'the old leads')
  }, 120_000)

  test('wrong on purpose: a laptop that forgets its removal holds the old tuple again', async () => {
    const s = await ranked('the new leads')
    const L2 = holder(await laptopAfter(s, { forgetsItsRemoval: true }))
    expect((await labels(L2)).sort()).toEqual([s.old.mine, s.fresh.mine].sort())
  }, 120_000)

  test('wrong on purpose: the register goes on naming the old tuple, or the new one stays set aside', async () => {
    const s = await ranked('the old leads')
    expect(await phoneAfter(s, { registerKeeps: true })).toMatch(/invariants broken/)
    expect(await phoneAfter(s, { staysAside: true })).toMatch(/invariants broken/)
  }, 120_000)

  test('wrong on purpose: the new tuple goes and the old one stays', async () => {
    const s = await ranked('the new leads')
    const P2 = holder(await phoneAfter(s, { takesTheOther: true }))
    expect(await labels(P2)).toEqual([s.old.mine])
    // the mirror of the old tuple leading: Ben takes the person's message, Ben's is sent and does not arrive
    const got = await bothWrite(s.W, P2, s.B)
    expect(got.outcome).toBe('no')
    expect(got.out).toMatchObject({ sent: true, taken: true })
    expect(got.back).toMatchObject({ sent: true, taken: false })
    expect(got.back!.failed).toBeGreaterThan(0)
  }, 120_000)
})

describe('the phone hears of the removal before the recognition has run', () => {
  test('the phone holds two relationships, the library\'s own removal takes the old one, and Ben is left with two contacts', async () => {
    const s = await scene({ early: true })
    expect(s.ranking).toBeNull()
    expect(s.held.length).toBeGreaterThan(0)
    expect(new Set(tuplesOf(await stateOf(s.P)).map((t) => t.rel)).size).toBe(2)
    expect(await libraryRemovesOnlyTheOld(s)).toMatchObject({ outcome: 'yes' })
    // the same on the phone itself; then what was held back arrives
    const old = tuplesOf(await stateOf(s.P)).find((t) => t.label === s.old.mine)!
    const c = (await s.P.h.contacts()).find((x: any) => x.relationships.some((r: any) => r.id === old.rel)).id
    expect((await s.P.h.depart(c, { when: s.W.tick(), actId: 'remove-old', relationshipId: old.rel })).ok).not.toBe(false)
    const route = (from: Person): readonly Person[] => from === s.B ? [s.P] : [s.B]
    for (const from of [s.P, s.B]) await carried(s.W, { from, docs: [...s.held.filter((h) => h.from === from).map((h) => h.doc), ...(await from.h.resume(s.W.tick())).outbound] }, route, [s.P, s.B])
    expect(await labels(s.P)).toEqual([s.fresh.mine])
    // Ben never recognised the two as one: he holds the person twice, as after any removal he is not told of
    const bens = tuplesOf(await stateOf(s.B))
    expect(bens.map((t) => t.inUse)).toEqual([true, true])
    expect(new Set(bens.map((t) => t.rel)).size).toBe(2)
    const contacts = await s.B.h.contacts()
    expect(contacts.length).toBe(2)
    const of = (label: string): string => contacts.find((x: any) => x.relationships.some((r: any) => r.id === bens.find((t) => t.label === label)!.rel)).id
    const mine = (await s.P.h.contacts())[0].id
    // (a holder that refuses to send is told apart from a message that does not arrive)
    expect(await writes(s.W, s.P, s.B, 'no such contact', 'to nobody')).toMatchObject({ sent: false, taken: false })
    expect(await writes(s.W, s.P, s.B, mine, 'to Ben')).toMatchObject({ sent: true, taken: true })
    expect(await writes(s.W, s.B, s.P, of(s.fresh.bens), 'from Ben, new')).toMatchObject({ sent: true, taken: true })
    // sent, and not delivered: the phone no longer holds that connection
    const lost = await writes(s.W, s.B, s.P, of(s.old.bens), 'from Ben, old')
    expect(lost).toMatchObject({ sent: true, taken: false })
    expect(lost.steps.some((x) => x.to === 'phone' && x.disposition === 'failed')).toBe(true)
  }, 120_000)
})

test('the scene is built on copies: opening a holder on a state changes nothing in it', async () => {
  const s = await scene()
  const st = await stateOf(s.P), before = JSON.stringify(st)
  await opened(SEED, 'phone', st)
  holder(await phoneAfter(s))
  expect(JSON.stringify(st)).toBe(before)
  expect(JSON.stringify(await stateOf(s.P))).toBe(before)
}, 120_000)
