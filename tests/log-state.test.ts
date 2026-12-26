// What of a holder's state belongs to one relationship (src/lab/log-many/STATE.md).
import { describe, expect, test } from 'vitest'
import { acts, inside, measure, meet, other, person, quiet, reaches, round, settle, singles, sorted, together, world, type Call, type Person, type World, type Wrong } from '../src/lab/log-many/state'

interface Begun { W: World, A: Person, B: Person, C: Person, D: Person, all: Person[], b: string, c: string, d: string, o: (id: string) => { when: number, actId: string }, bOfA: string }
/** Al has met Bea, Cy and Di, and nothing is on its way */
async function begun (wrong?: Wrong): Promise<Begun> {
  const W = world()
  const A = await person(W, 11, 'Al')
  const [B, C, D] = [await other(W, 12, 'Bea'), await other(W, 13, 'Cy'), await other(W, 14, 'Di')]
  const all = [B, C, D]
  const b = await meet(W, A, B), c = await meet(W, A, C, [B]), d = await meet(W, A, D, [B, C])
  expect(await quiet(W, A, all)).toBe(true)
  expect(A.undelivered ?? []).toEqual([])
  if (wrong) A.wrong = wrong
  return { W, A, B, C, D, all, b, c, d, o: (id) => ({ when: W.tick(), actId: id }), bOfA: (await B.h.contacts())[0].id }
}
const of = (calls: Call[], what: string): Call[] => calls.filter((k) => k.what === what)
const one = (calls: Call[], what: string): Call => { const ks = of(calls, what); expect(ks).toHaveLength(1); return ks[0]! }
const counters = (k: Call): string[] => k.wrote.rows.filter((r) => r.kind === 'counter').map((r) => r.path[0]!).sort()
const named = (calls: Call[], part: string): string[] => [...new Set(calls.flatMap((k) => k.wrote.rows.filter((r) => r.path[0] === part).flatMap((r) => r.names)))].sort()

describe('what every commit writes', () => {
  test('the number of the commit and the highest time seen: both in every commit of a sent message, a received message and an encounter, and nothing else in a resume with nothing due', async () => {
    const { W, A, B, all, b, o, bOfA } = await begun()
    const idle = await measure(A, async () => { await A.h.resume(W.tick()) })
    expect(idle.commits).toBe(1)
    expect(idle.rows.map((r) => [r.path, r.kind])).toEqual([[['commitSeq'], 'counter'], [['lastWhen'], 'counter']])
    const E = await other(W, 15, 'Ed')
    const calls = [
      ...await acts(W, A, all, 'send', () => A.h.sendMessage(b, 'hello', o('m1'))),
      ...await reaches(W, A, all, await B.h.sendMessage(bOfA, 'hi', o('mb'))),
    ]
    const before = calls.length
    const shown = await E.h.show({ ...o('se'), name: 'Ed' })
    calls.push(...await acts(W, A, [...all, E], 'scan', () => A.h.scan(shown.events.find((x: any) => x.type === 'encounter.shown').card, { ...o('sc'), name: 'Al' })))
    expect(calls.length - before).toBeGreaterThan(20)
    for (const k of calls) {
      expect(k.wrote.commits).toBe(1)
      expect(counters(k)).toEqual(['commitSeq', 'lastWhen'])
    }
  }, 30_000)
})

describe('an act inside one relationship', () => {
  test('sending a message, taking one in, renaming the contact, giving trust: each writes the two counters and entries that name this contact, no value of the holder and no entry of another contact', async () => {
    const { W, A, B, all, b, o, bOfA } = await begun()
    const send = one(await acts(W, A, all, 'send', () => A.h.sendMessage(b, 'hello', o('m1'))), 'send')
    const take = one(await reaches(W, A, all, await B.h.sendMessage(bOfA, 'hi', o('mb'))), 'take message/0.1')
    const rename = one(await acts(W, A, all, 'rename', () => A.h.rename(b, 'Bea B.', o('rn'))), 'rename')
    const trust = one(await acts(W, A, all, 'trust', () => A.h.trust(b, o('t1'))), 'trust')
    for (const k of [send, take, rename, trust]) {
      const s = sorted(k.wrote, b)
      expect([k.what, s.single, s.others, s.unnamed]).toEqual([k.what, [], [], []])
      expect(s.own).toBeGreaterThan(0)
      expect(inside(k.wrote, b)).toBe('yes')
    }
    expect(send.wrote.rows.filter((r) => r.kind === 'entry').map((r) => r.path[0])).toEqual(['acts', 'outbox'])
    expect(take.wrote.rows.filter((r) => r.kind === 'entry').map((r) => r.path[0]).sort()).toEqual(['effects', 'messages.inbox', 'messages.rates', 'messages.records'])
    // the person has read the message: its entry in the inbox goes, and it named the contact in its text only
    const inbox = (await A.h.inbox())[0].id
    const read = await measure(A, async () => { await A.h.takeMessages([inbox], { when: W.tick() }) })
    expect(read.rows.filter((r) => r.path[0] === 'messages.inbox' && r.path.length === 2).map((r) => [r.gone, r.names])).toEqual([[true, [b]]])
    // the first entry of a map removes the row that said the map was empty
    expect(sorted(take.wrote, b).markers).toEqual(['messages.inbox', 'messages.rates', 'messages.records'])
    expect(take.wrote.rows.filter((r) => r.kind === 'marker').every((r) => r.gone)).toBe(true)
  }, 30_000)

  test('a message whose text names another contact is still this contact\'s: the same rows, the same names and the same answer as for any other text', async () => {
    const { W, A, B, all, b, c, o, bOfA } = await begun()
    const seen: unknown[] = []
    for (const [n, text] of ['hello', `note ${c} end`, c].entries()) {
      const take = one(await reaches(W, A, all, await B.h.sendMessage(bOfA, text, o('mb' + n))), 'take message/0.1')
      const entries = take.wrote.rows.filter((r) => r.kind === 'entry')
      expect((await A.h.inbox()).map((m: any) => m.text)).toContain(text)
      expect(entries.filter((r) => r.path[0] === 'messages.inbox').map((r) => r.names)).toEqual([[b]])
      expect(inside(take.wrote, b)).toBe('yes')
      seen.push(entries.map((r) => [r.path[0], r.names]))
    }
    expect(seen[1]).toEqual(seen[0])
    expect(seen[2]).toEqual(seen[0])
  }, 30_000)

  test('whatever the caller may choose freely is no reference: an act id, a name, a message text that is or contains another contact\'s id give the rows, the names and the answer of the plain run', async () => {
    const plain = await begun()
    const filled = await begun()
    const results: unknown[][] = []
    for (const [x, on] of [[plain, false], [filled, true]] as const) {
      const { W, A, B, all, b, c, o, bOfA } = x
      // the free text is the other contact's id, or ends in it after a colon
      const is = (n: string): string => on ? c : n
      const has = (n: string): string => on ? `${n}:${c}` : n
      const out: unknown[] = []
      const note = (k: Call): void => { out.push([k.what, k.wrote.rows.filter((r) => r.kind === 'entry').map((r) => [r.path[0], r.names.map((n) => n === b ? 'b' : n === c ? 'c' : 'another')]), inside(k.wrote, b)]) }
      note(one(await acts(W, A, all, 'send', () => A.h.sendMessage(b, is('hello'), o(is('send1')))), 'send'))
      note(one(await acts(W, A, all, 'send', () => A.h.sendMessage(b, has('hello'), o(has('send2')))), 'send'))
      note(one(await acts(W, A, all, 'rename', () => A.h.rename(b, is('Bea'), o(has('ren1')))), 'rename'))
      note(one(await acts(W, A, all, 'rename', () => A.h.rename(b, has('Bee'), o(has('ren2')))), 'rename'))
      note(one(await acts(W, A, all, 'trust', () => A.h.trust(b, o(has('trust')))), 'trust'))
      note(one(await reaches(W, A, all, await B.h.sendMessage(bOfA, is('hi'), o('mb1'))), 'take message/0.1'))
      note(one(await reaches(W, A, all, await B.h.sendMessage(bOfA, has('hi'), o('mb2'))), 'take message/0.1'))
      note(one(await acts(W, A, all, 'profile', () => A.h.setProfile({ name: has('Al K') }, o(has('prof')))), 'profile'))
      expect(A.undelivered ?? []).toEqual([])
      results.push(out)
    }
    expect(results[1]).toEqual(results[0])
    // and nothing in the plain run names anyone but this contact
    expect(JSON.stringify(results[0])).not.toContain('"c"')
    expect(JSON.stringify(results[0])).not.toContain('another')
  }, 60_000)

  test('the acknowledgement of a sent message: the entry that keeps its effect names no contact, so the bench cannot say whose it is', async () => {
    const { W, A, all, b, o } = await begun()
    const calls = await acts(W, A, all, 'send', () => A.h.sendMessage(b, 'hello', o('m1')))
    const ack = of(calls, 'take delivery-ack/0.1')[0]!
    const s = sorted(ack.wrote, b)
    expect([s.single, s.others, s.unnamed]).toEqual([[], [], ['effects']])
    expect(inside(ack.wrote, b)).toBe('undetermined')
  }, 30_000)
})

describe('values that stand once for the whole holder', () => {
  test('blocking a contact, setting the profile, showing the own card, taking in what the other side sends once both trust: each writes one', async () => {
    const { W, A, B, all, b, o, bOfA } = await begun()
    const single = (k: Call): string[] => sorted(k.wrote, b).single
    expect(single(one(await acts(W, A, all, 'block', () => A.h.block(b, o('bl'))), 'block'))).toEqual(['messages.blocked'])
    await acts(W, A, all, 'unblock', () => A.h.unblock(b, o('ub')))
    expect(single(one(await acts(W, A, all, 'profile', () => A.h.setProfile({ name: 'Al K.' }, o('pr'))), 'profile'))).toEqual(['profile'])
    expect(await quiet(W, A, all)).toBe(true)
    expect(single(one(await acts(W, A, all, 'show', () => A.h.show({ ...o('sh'), name: 'Al' })), 'show'))).toEqual(['register.labels'])
    const trusted = [...await acts(W, A, all, 'trust', () => A.h.trust(b, o('t1'))), ...await reaches(W, A, all, await B.h.trust(bOfA, o('tb'))), ...(await settle(W, A, all)).calls]
    expect(single(one(trusted, 'take anchor-mapping/0.3'))).toEqual(['entryOrder.nextPos'])
    for (const k of [...of(trusted, 'take anchor-mapping/0.3'), ...of(trusted, 'take star/0.2')]) expect(inside(k.wrote, b)).toBe(k.what === 'take star/0.2' ? 'yes' : 'no')
  }, 30_000)

  test('a relationship is formed: the scan writes four of them, the encounter as a whole five; a contact is removed: two', async () => {
    const { W, A, all, b, o } = await begun()
    const E = await other(W, 15, 'Ed')
    const before = (await A.h.contacts()).map((x: any) => x.id)
    const shown = await E.h.show({ ...o('se'), name: 'Ed' })
    const calls = await acts(W, A, [...all, E], 'scan', () => A.h.scan(shown.events.find((x: any) => x.type === 'encounter.shown').card, { ...o('sc'), name: 'Al' }))
    const e = (await A.h.contacts()).map((x: any) => x.id).find((id: string) => !before.includes(id))
    expect(sorted(one(calls, 'scan').wrote, e).single).toEqual(['entryOrder.heads', 'openings.count', 'recognition.register.facts', 'register.labels'])
    expect(sorted(together(calls), e).single).toEqual(['entryOrder.heads', 'messages.ready', 'openings.count', 'recognition.register.facts', 'register.labels'])
    expect(inside(one(calls, 'scan').wrote, e)).toBe('no')
    expect(sorted(one(calls, 'scan').wrote, e).own).toBeGreaterThan(0)
    expect(one(calls, 'scan').wrote.rows.filter((r) => r.path[0] === 'encounter.records').map((r) => r.names)).toEqual([[e]])
    // the entries an encounter writes under a key that is the relationship's: each names the new contact alone
    for (const kind of ['openings.led', 'recognition.anchors', 'addresses.keys', 'register.pairNonces']) {
      const named = calls.flatMap((k) => k.wrote.rows).filter((r) => r.path[0] === kind).map((r) => r.names.join(','))
      expect([kind, [...new Set(named)]]).toEqual([kind, [e]])
    }
    // a duty the scan opened is closed by a later call: read together, the row is gone
    const probes = (m: { rows: { path: string[], gone: boolean }[] }): boolean[] => m.rows.filter((r) => r.path[0] === 'duties' && r.path[1]?.startsWith('continuity:probe')).map((r) => r.gone)
    expect(probes(one(calls, 'scan').wrote)).toEqual([false])
    expect(probes(together(calls))).toEqual([true])
    expect(await quiet(W, A, [...all, E])).toBe(true)
    const gone = one(await acts(W, A, [...all, E], 'depart', () => A.h.depart(b, o('dp'))), 'depart')
    expect(sorted(gone.wrote, b).single).toEqual(['entryOrder.heads', 'recognition.register.facts'])
    // what goes with the contact: its entry and the entries of its relationship
    expect(gone.wrote.rows.filter((r) => r.gone).map((r) => r.path[0]).sort()).toEqual(expect.arrayContaining(['contacts', 'relationships']))
    expect(gone.wrote.rows.filter((r) => r.gone && r.path[0] === 'contacts').map((r) => r.path[1])).toEqual([b])
  }, 30_000)

  test('four of them grow with every contact, by 250 to 310 bytes together; the others keep their size', async () => {
    const W = world()
    const A = await person(W, 11, 'Al')
    const others: Person[] = []
    const sizes: Record<string, number>[] = []
    for (let k = 0; k < 9; k++) {
      const P = await other(W, 20 + k, 'P' + k)
      await meet(W, A, P, others)
      others.push(P)
      if (k === 2 || k === 8) { expect(await quiet(W, A, others)).toBe(true); sizes.push(await singles(A)) }
    }
    const [three, nine] = sizes as [Record<string, number>, Record<string, number>]
    // a map that is empty now and had entries before is no value of the holder
    expect(Object.keys(nine)).not.toContain('duties')
    const grew = Object.keys(nine).filter((part) => nine[part] !== three[part] && part !== 'commitSeq' && part !== 'lastWhen').sort()
    expect(grew).toEqual(['entryOrder.heads', 'messages.ready', 'recognition.register.facts', 'register.labels'])
    const perContact = grew.map((part) => (nine[part]! - three[part]!) / 6)
    for (const n of perContact) { expect(n).toBeGreaterThan(40); expect(n).toBeLessThan(130) }
    const sum = perContact.reduce((x, y) => x + y, 0)
    expect(sum).toBeGreaterThan(250)
    expect(sum).toBeLessThan(310)
  }, 60_000)
})

describe('acts that write in other relationships', () => {
  test('two people trust each other: what follows writes the relationship and an outgoing document of every other contact', async () => {
    const { W, A, B, all, b, c, d, o, bOfA } = await begun()
    const calls = [...await acts(W, A, all, 'trust', () => A.h.trust(b, o('t1'))), ...await reaches(W, A, all, await B.h.trust(bOfA, o('tb'))), ...(await settle(W, A, all)).calls]
    const resumes = of(calls, 'resume')
    expect(named(resumes, 'outbox')).toEqual([b, c, d].sort())
    expect(named(resumes, 'relationships')).toEqual([b, c, d].sort())
    // each relationship's row is that contact's alone, though it lists the anchors of the others it tells of
    const rel = calls.flatMap((k) => k.wrote.rows.filter((r) => r.path[0] === 'relationships'))
    expect(rel.length).toBeGreaterThan(3)
    for (const r of rel) expect(r.names).toHaveLength(1)
    expect(resumes.some((k) => inside(k.wrote, b) === 'no')).toBe(true)
  }, 30_000)

  test('two contacts are made one: the act writes entries of both', async () => {
    const { W, A, all, b, c, d, o } = await begun()
    const merge = one(await acts(W, A, all, 'merge', () => A.h.merge([c, d], o('mg'))), 'merge')
    expect(sorted(merge.wrote, c).single).toEqual([])
    expect(named([merge], 'contacts')).toEqual([c, d].sort())
    expect(named([merge], 'relationships')).toEqual([c, d].sort())
    expect(named([merge], 'relationships')).not.toContain(b)
    expect(inside(merge.wrote, c)).toBe('no')
    expect(sorted(merge.wrote, b).own).toBe(0)
    // the contact that stays loses one of its two relationships: the row that goes is still that contact's
    const kept = (await A.h.contacts()).map((x: any) => x.id).filter((id: string) => id !== b)
    expect(kept).toHaveLength(1)
    const rels = (await A.h.contact(kept[0])).relationships.map((r: any) => r.id)
    expect(rels).toHaveLength(2)
    const part = one(await acts(W, A, all, 'depart', () => A.h.depart(kept[0], { ...o('dp'), relationshipId: rels[1] })), 'depart')
    expect((await A.h.contacts()).map((x: any) => x.id)).toContain(kept[0])
    expect(part.wrote.rows.filter((r) => r.path[0] === 'relationships' && r.gone).map((r) => [r.path[1], r.names])).toEqual([[rels[1], [kept[0]]]])
  }, 30_000)
})

describe('the reading broken on purpose', () => {
  test('rows read by their key alone: the message taken in names nobody; a name anywhere in a row\'s text counted: a message that mentions another contact is taken for that contact\'s too; a name in any key counted: an act whose id ends in another contact\'s id is taken for that contact\'s too; removed rows left out: nothing goes with a removed contact; the row of an empty map taken as a value: giving trust writes a value of the holder', async () => {
    const byKey = await begun({ keyOnly: true })
    const take = one(await reaches(byKey.W, byKey.A, byKey.all, await byKey.B.h.sendMessage(byKey.bOfA, 'hi', byKey.o('mb'))), 'take message/0.1')
    expect(sorted(take.wrote, byKey.b).unnamed).toEqual(['effects', 'messages.inbox'])
    expect(inside(take.wrote, byKey.b)).toBe('undetermined')

    const kept = await begun({ noRemoved: true })
    const gone = one(await acts(kept.W, kept.A, kept.all, 'depart', () => kept.A.h.depart(kept.b, kept.o('dp'))), 'depart')
    expect(gone.wrote.rows.filter((r) => r.gone)).toEqual([])

    const loose = await begun({ anyText: true })
    const told = one(await reaches(loose.W, loose.A, loose.all, await loose.B.h.sendMessage(loose.bOfA, `note ${loose.c} end`, loose.o('mb'))), 'take message/0.1')
    expect(told.wrote.rows.filter((r) => r.path[0] === 'messages.inbox' && r.kind === 'entry').map((r) => r.names)).toEqual([[loose.b, loose.c].sort()])
    expect(inside(told.wrote, loose.b)).toBe('no')

    const keys = await begun({ anyKey: true })
    const sent = one(await acts(keys.W, keys.A, keys.all, 'send', () => keys.A.h.sendMessage(keys.b, 'hello', keys.o('send:' + keys.c))), 'send')
    expect(sent.wrote.rows.filter((r) => r.path[0] === 'acts').map((r) => r.names)).toEqual([[keys.b, keys.c].sort()])
    expect(inside(sent.wrote, keys.b)).toBe('no')

    const flat = await begun({ markersAsSingle: true })
    const trust = one(await acts(flat.W, flat.A, flat.all, 'trust', () => flat.A.h.trust(flat.b, flat.o('t1'))), 'trust')
    expect(sorted(trust.wrote, flat.b).single).toEqual(['duties'])
    expect(inside(trust.wrote, flat.b)).toBe('no')
  }, 30_000)
})

describe('quiet', () => {
  test('a round in which the holder still sends what an act left to do is not quiet; the rounds end in one that is', async () => {
    const { W, A, all, b, o } = await begun()
    expect((await A.h.trust(b, o('t1'))).ok).toBe(true)
    expect((await round(W, A, all)).quiet).toBe(false)
    const rest = await settle(W, A, all)
    expect(rest.quiet).toBe(true)
    expect((await round(W, A, all)).quiet).toBe(true)
  }, 30_000)

  test('a document nobody takes is noted, and a round that offers it again is not quiet', async () => {
    const { W, A, b, o } = await begun()
    await acts(W, A, [], 'send', () => A.h.sendMessage(b, 'hello', o('m1')))
    expect(A.undelivered).toEqual(['message/0.1'])
    // the holder offers it again later; such a round writes rows and is not quiet
    let again = 0
    for (let n = 0; n < 12; n++) {
      const before = A.undelivered!.length
      const r = await round(W, A, [])
      if (A.undelivered!.length === before) continue
      again++
      expect(r.quiet).toBe(false)
    }
    expect(again).toBeGreaterThan(0)
    expect(new Set(A.undelivered)).toEqual(new Set(['message/0.1']))
  }, 30_000)
})
