// From facts to a holder that stands (src/lab/log-many/DERIVE.md).
import { describe, expect, test } from 'vitest'
import { copy, order, take, type Replica } from '../src/lab/log-foundation/graph'
import { person, world, type Person, type World } from '../src/lab/log-many/state'
import { carried, opened, shown, stateOf, takeOver, type Step } from '../src/lab/log-many/result'
import { afterLoss, arrivedFor, broken, classDuty, factLog, factsOf, heard, issuedAgrees, issuedSince, lost, profileAgrees, record, standing, standingHolder, withFacts, type Wrong } from '../src/lab/log-many/derive'

/* eslint-disable @typescript-eslint/no-explicit-any */

const SEED = 1
type Dev = 'phone' | 'laptop'
interface Scene { W: World, o: (id: string) => any, P: Person, L: Person, B: Person, bea: string, rel: string, logs: Record<Dev, Replica>, issued: Record<Dev, any[]> }

/** the phone holds Bea; the laptop is a holder with the same secret on a copy of the phone's state; each device
 *  has the log of facts */
async function scene (): Promise<Scene> {
  const W = world()
  const o = (id: string): any => ({ when: W.tick(), actId: id + '-' + W.n() })
  const P = await person(W, SEED, 'phone'), B = await person(W, 2, 'Bea')
  const card = (await B.h.show({ ...o('show'), name: 'Bea' })).events.find((e: any) => e.type === 'encounter.shown').card
  const steps = await carried(W, { from: P, docs: (await P.h.scan(card, { ...o('scan'), name: 'Al' })).outbound }, (from) => from === P ? [B] : [P], [P, B])
  expect(steps.filter((s) => s.disposition === 'failed' || s.to === 'nobody')).toEqual([])
  const c = (await P.h.contacts())[0]
  const L = await opened(SEED, 'laptop', await stateOf(P))
  const phone = factLog()
  return { W, o, P, L, B, bea: c.id, rel: c.relationships[0].id, logs: { phone, laptop: copy(phone) }, issued: { phone: [], laptop: [] } }
}
/** A device acts. What the act owes the friend is issued with it, and the device writes down, in one entry, the
 *  facts the act changed, what it issued among them. */
async function acts (s: Scene, A: Person, run: (h: any) => Promise<any>): Promise<string[]> {
  const before = await stateOf(A)
  const r = await run(A.h)
  expect(r.ok).not.toBe(false)
  s.issued[A.name as Dev].push(...(r.outbound ?? []), ...((await A.h.resume(s.W.tick())).outbound ?? []))
  const facts = factsOf(before, await stateOf(A))
  record(s.logs[A.name as Dev], A.name, facts)
  return facts.map((f) => f.fact.split(':')[0] as string).sort()
}
interface Both { P: Person, L: Person, first: Record<Dev, any[]>, followed: Record<Dev, string[]>, without: Record<Dev, string[]> }
/** both devices after they heard of each other and took the facts */
async function both (s: Scene, wrong: Wrong = {}): Promise<Both> {
  heard(s.logs.phone, s.logs.laptop)
  const p = await standingHolder(s.W, SEED, s.P, s.logs.phone, wrong), l = await standingHolder(s.W, SEED, s.L, s.logs.laptop, wrong)
  if (typeof p === 'string') throw new Error('phone: ' + p)
  if (typeof l === 'string') throw new Error('laptop: ' + l)
  return { P: p.holder, L: l.holder, first: { phone: p.first, laptop: l.first }, followed: { phone: p.followed, laptop: l.followed }, without: { phone: p.without, laptop: l.without } }
}
/** Everything the devices have for Bea is carried to her, the named device's first: what each issued with its
 *  acts, what its holder handed out when it took the facts, and what it hands out when asked again. `took`: the
 *  kinds of document Bea took from each device; `refused`: what she refused, with the rule; `sent`: every kind
 *  of document a device handed out for her or that reached her from it, whatever she made of it (a second copy
 *  she knows already counts; receipts of delivery do not). */
async function carriedOut (s: Scene, d: Both, first: Dev = 'laptop', more: Partial<Record<Dev, any[]>> = {}): Promise<{ took: Record<Dev, string[]>, refused: string[], sent: Record<Dev, string[]> }> {
  const took: Record<Dev, string[]> = { phone: [], laptop: [] }, refused = new Set<string>()
  const sent: Record<Dev, string[]> = { phone: [], laptop: [] }
  const kind = (t: string): string => t.slice(t.lastIndexOf('/spec/') + 1).replace(/^spec\//, '')
  for (const name of (first === 'laptop' ? ['laptop', 'phone'] : ['phone', 'laptop']) as Dev[]) {
    const X = name === 'phone' ? d.P : d.L
    const docs = [...s.issued[name], ...d.first[name], ...(more[name] ?? []), ...((await X.h.resume(s.W.tick())).outbound ?? [])]
    const kinds = new Set<string>(docs.map((x: any) => kind(String(x.type))))
    const steps = await carried(s.W, { from: X, docs }, (from) => from === X ? [s.B] : [X], [X, s.B])
    for (const x of steps.filter((x) => x.to === 'Bea' && !x.type.startsWith('delivery-ack'))) {
      if (x.disposition === 'unique') took[name].push(x.type)
      if (x.disposition === 'failed') refused.add(`${name}: ${x.type} ${x.ref}`)
      kinds.add(x.type)
    }
    sent[name] = [...kinds].filter((k) => !k.startsWith('delivery-ack')).sort()
  }
  return { took, refused: [...refused].sort(), sent }
}
/** a real act on the holder: it writes to Bea and Bea takes it */
async function writesTo (s: Scene, A: Person, text: string): Promise<{ sent: boolean, taken: boolean }> {
  const c = (await A.h.contacts())[0]?.id
  const m = await A.h.sendMessage(c, text, s.o('write'))
  if (m.ok === false) return { sent: false, taken: false }
  await carried(s.W, { from: A, docs: m.outbound ?? [] }, (from) => from === A ? [s.B] : [A], [A, s.B])
  return { sent: true, taken: (await s.B.h.inbox()).some((x: any) => x.text === text) }
}
const agrees = async (s: Scene, d: Both): Promise<string> => issuedAgrees([await stateOf(d.P), await stateOf(d.L)], await stateOf(s.B))
const beas = async (s: Scene): Promise<any> => (await s.B.h.contacts())[0]

describe('a name beside trust: two facts of one contact, changed apart', () => {
  for (const trusting of ['laptop', 'phone'] as Dev[]) {
    test(`the ${trusting} gives Bea trust, the other device renames her: both stay on both devices, only the ${trusting} issues, Bea refuses nothing`, async () => {
      const s = await scene()
      const [T, R] = trusting === 'laptop' ? [s.L, s.P] : [s.P, s.L]
      expect(await acts(s, R, (h) => h.rename(s.bea, 'Bea B.', s.o('rename')))).toEqual(['name'])
      expect(await acts(s, T, (h) => h.trust(s.bea, s.o('trust')))).toEqual(['class', 'out'])
      const d = await both(s)
      expect(d.followed).toEqual({ phone: [], laptop: [] })
      // before anything reached Bea, nobody can say whether she has what the devices hold as issued
      expect(await agrees(s, d)).toBe('undetermined')
      const out = await carriedOut(s, d)
      expect(out.took[trusting]).toEqual(['anchor-mapping/0.3'])
      expect(out.took[R.name as Dev]).toEqual([])
      expect(out.refused).toEqual([])
      // the device that took the facts over hands out nothing for Bea, not a copy either
      expect(out.sent[trusting]).toEqual(['anchor-mapping/0.3'])
      expect(out.sent[R.name as Dev]).toEqual([])
      expect(await agrees(s, d)).toBe('yes')
      expect((await beas(s)).trust.received).toBe(true)
      for (const X of [d.P, d.L]) expect(broken(await stateOf(X))).toEqual([])
      expect(await shown(d.P, s.bea)).toEqual(await shown(d.L, s.bea))
      expect((await shown(d.P, s.bea) as any).petname).toBe('Bea B.')
      expect(await writesTo(s, d.P, 'from the phone')).toEqual({ sent: true, taken: true })
      expect(await writesTo(s, d.L, 'from the laptop')).toEqual({ sent: true, taken: true })
    }, 120_000)
  }

  test('a copy of the issued mapping handed out by the device that took it over is seen, though Bea knows it already', async () => {
    const s = await scene()
    await acts(s, s.P, (h) => h.rename(s.bea, 'Bea B.', s.o('rename')))
    await acts(s, s.L, (h) => h.trust(s.bea, s.o('trust')))
    const d = await both(s)
    const copyOf = s.issued.laptop.filter((x: any) => String(x.type).includes('anchor-mapping'))
    expect(copyOf.length).toBe(1)
    const out = await carriedOut(s, d, 'laptop', { phone: copyOf })
    expect(out.took.phone).toEqual([])
    expect(out.refused).toEqual([])
    expect(out.sent.phone).toEqual(['anchor-mapping/0.3'])
  }, 120_000)

  test('the comparison with the friend does not hang on the order of a document\'s fields', async () => {
    const s = await scene()
    await acts(s, s.L, (h) => h.trust(s.bea, s.o('trust')))
    const d = await both(s)
    await carriedOut(s, d)
    const bea = await stateOf(s.B)
    const turned = (v: any): any => Array.isArray(v) ? v.map(turned) : (v !== null && typeof v === 'object') ? Object.fromEntries(Object.entries(v).reverse().map(([k, x]) => [k, turned(x)])) : v
    for (const r of Object.values<any>(bea.relationships)) for (const t of r.tuples) t.mappingIn.body = turned(t.mappingIn.body)
    expect(issuedAgrees([await stateOf(d.P), await stateOf(d.L)], bea)).toBe('yes')
  }, 120_000)

  test('WRONG, each device issues its own: the phone issues the mapping again under the same count, Bea refuses it, and the phone holds as issued what Bea never took', async () => {
    const s = await scene()
    await acts(s, s.P, (h) => h.rename(s.bea, 'Bea B.', s.o('rename')))
    await acts(s, s.L, (h) => h.trust(s.bea, s.o('trust')))
    const d = await both(s, { eachIssuesItsOwn: true })
    expect(d.followed).toEqual({ phone: [classDuty('anchorMapping', s.rel)], laptop: [] })
    const out = await carriedOut(s, d)
    expect(out.refused).toEqual(['phone: anchor-mapping/0.3 RLTP-TRU-6270'])
    expect(await agrees(s, d)).toBe('no')
    // the library's own checks see nothing of it: each device is sound by itself
    for (const X of [d.P, d.L]) expect(broken(await stateOf(X))).toEqual([])
  }, 120_000)

  test('taking the facts again opens nothing and hands out nothing, and the holder opened anew stands', async () => {
    const s = await scene()
    await acts(s, s.P, (h) => h.rename(s.bea, 'Bea B.', s.o('rename')))
    await acts(s, s.L, (h) => h.trust(s.bea, s.o('trust')))
    const d = await both(s)
    await carriedOut(s, d)
    for (const [X, log] of [[d.P, s.logs.phone], [d.L, s.logs.laptop]] as [Person, Replica][]) {
      const before = await stateOf(X)
      const again = await standingHolder(s.W, SEED, X, log)
      if (typeof again === 'string') throw new Error(again)
      expect(again.followed).toEqual([])
      expect(again.first.filter((x: any) => !String(x.type).includes('delivery-ack'))).toEqual([])
      expect(await shown(again.holder, s.bea)).toEqual(await shown(X, s.bea))
      expect((await stateOf(again.holder)).relationships).toEqual(before.relationships)
      expect(broken(await stateOf(again.holder))).toEqual([])
    }
  }, 120_000)
})

describe('one fact changed more than once', () => {
  test('the laptop renames Bea after it heard of the phone\'s name: the later name stands on both, whoever hears first', async () => {
    const s = await scene()
    await acts(s, s.P, (h) => h.rename(s.bea, 'first', s.o('rename')))
    heard(s.logs.phone, s.logs.laptop)
    await acts(s, s.L, (h) => h.rename(s.bea, 'second', s.o('rename')))
    const d = await both(s)
    expect(standing(s.logs.phone).get(`name:${s.bea}`)).toMatchObject({ value: 'second', by: 'laptop' })
    for (const X of [d.P, d.L]) expect((await shown(X, s.bea) as any).petname).toBe('second')
  }, 120_000)

  test('both rename her apart: one of the two names stands, the same on both devices', async () => {
    const s = await scene()
    await acts(s, s.P, (h) => h.rename(s.bea, 'by phone', s.o('rename')))
    await acts(s, s.L, (h) => h.rename(s.bea, 'by laptop', s.o('rename')))
    const d = await both(s)
    const name = (await shown(d.P, s.bea) as any).petname
    expect(['by phone', 'by laptop']).toContain(name)
    expect((await shown(d.L, s.bea) as any).petname).toBe(name)
    expect(standing(s.logs.phone).get(`name:${s.bea}`)).toEqual(standing(s.logs.laptop).get(`name:${s.bea}`))
  }, 120_000)

  test('the facts of an act arrive together: with the first entry of the laptop\'s trust the phone has the class and the issued document, and owes nothing', async () => {
    const s = await scene()
    await acts(s, s.L, (h) => h.trust(s.bea, s.o('trust')))
    const entries = order(s.logs.laptop).filter((e) => e.kind === 'changed')
    take(s.logs.phone, entries[0] as any)
    const w = withFacts(await stateOf(s.P), s.logs.phone)
    expect(w.state.contacts[s.bea].settings.anchorMapping).toBe('on')
    expect(w.state.relationships[s.rel].tuples[0].mappingOut).toEqual((await stateOf(s.L)).relationships[s.rel].tuples[0].mappingOut)
    expect(w.followed).toEqual([])
    expect(broken(w.state)).toEqual([])
  }, 120_000)
})

describe('a new profile beside turning the profile on for Bea: what is owed follows from the two facts together', () => {
  const run = async (): Promise<Scene> => {
    const s = await scene()
    expect(await acts(s, s.P, (h) => h.setProfile({ name: 'New' }, s.o('profile')))).toEqual(['profile'])
    expect(await acts(s, s.L, (h) => h.setClass(s.bea, 'profile', 'on', s.o('class')))).toEqual(['class'])
    return s
  }
  test('neither device owed Bea a profile before they heard of each other; after, each owes it, sends it, and Bea shows the new name', async () => {
    const s = await run()
    expect(Object.keys((await stateOf(s.P)).duties)).toEqual([])
    expect(Object.keys((await stateOf(s.L)).duties)).toEqual([])
    const d = await both(s)
    // the duty stood in no device's state: the phone had no class on, the laptop no profile
    expect(d.followed).toEqual({ phone: [classDuty('profile', s.rel)], laptop: [`profile:${s.rel}`] })
    for (const X of [d.P, d.L]) expect(broken(await stateOf(X))).toEqual([])
    // the holder hands the profile out as soon as it is opened on the facts
    const kinds = (docs: any[]): string[] => docs.map((x) => String(x.type)).filter((t) => t.includes('/profile/'))
    expect([kinds(d.first.phone).length, kinds(d.first.laptop).length]).toEqual([1, 1])
    const out = await carriedOut(s, d)
    // both devices send it: the same profile at the same revision, which Bea takes as a repeat
    expect(out).toEqual({ took: { phone: ['profile/0.1'], laptop: ['profile/0.1'] }, refused: [], sent: { phone: ['profile/0.1'], laptop: ['profile/0.1'] } })
    expect((await beas(s)).displayName).toBe('New')
    for (const X of [d.P, d.L]) expect(Object.keys((await stateOf(X)).duties)).toEqual([])
    // taking the facts again owes nothing anew
    for (const [X, log] of [[d.P, s.logs.phone], [d.L, s.logs.laptop]] as [Person, Replica][]) expect(withFacts(await stateOf(X), log).followed).toEqual([])
    expect(await writesTo(s, d.P, 'from the phone')).toEqual({ sent: true, taken: true })
    expect(await writesTo(s, d.L, 'from the laptop')).toEqual({ sent: true, taken: true })
  }, 120_000)

  test('the phone does both, the laptop takes both: one duty follows on the laptop, not two, and Bea takes its profile as a repeat', async () => {
    const s = await scene()
    await acts(s, s.P, (h) => h.setProfile({ name: 'New' }, s.o('profile')))
    await acts(s, s.P, (h) => h.setClass(s.bea, 'profile', 'on', s.o('class')))
    const d = await both(s)
    expect(d.followed).toEqual({ phone: [], laptop: [classDuty('profile', s.rel)] })
    expect(await carriedOut(s, d, 'phone')).toMatchObject({ took: { phone: ['profile/0.1'], laptop: ['profile/0.1'] }, refused: [] })
    expect((await beas(s)).displayName).toBe('New')
    for (const X of [d.P, d.L]) expect(broken(await stateOf(X))).toEqual([])
  }, 120_000)

  test('a new profile alone, the class off for Bea: nothing follows on the other device and Bea hears nothing', async () => {
    const s = await scene()
    await acts(s, s.P, (h) => h.setProfile({ name: 'New' }, s.o('profile')))
    const d = await both(s)
    expect(d.followed).toEqual({ phone: [], laptop: [] })
    expect(await carriedOut(s, d)).toEqual({ took: { phone: [], laptop: [] }, refused: [], sent: { phone: [], laptop: [] } })
    expect((await stateOf(d.L)).profile).toEqual((await stateOf(d.P)).profile)
    for (const X of [d.P, d.L]) expect(broken(await stateOf(X))).toEqual([])
  }, 120_000)

  test('WRONG, the facts are put and nothing follows: the library\'s checks find a profile that is on, not out and not owed, on both devices; Bea never hears of it', async () => {
    const s = await run()
    heard(s.logs.phone, s.logs.laptop)
    for (const [X, log] of [[s.P, s.logs.phone], [s.L, s.logs.laptop]] as [Person, Replica][]) {
      const w = withFacts(await stateOf(X), log, { nothingFollows: true })
      expect(w.followed).toEqual([])
      expect(broken(w.state)).toEqual([expect.stringMatching(/^\[owed\] .*the profile class is on for it, nothing is out there and no duty owes it/)])
    }
  }, 120_000)
})

describe('removing Bea beside blocking her', () => {
  const run = async (): Promise<Scene> => {
    const s = await scene()
    expect(await acts(s, s.P, (h) => h.depart(s.bea, s.o('remove')))).toEqual(['gone'])
    expect(await acts(s, s.L, (h) => h.block(s.bea, s.o('block')))).toEqual(['blocked'])
    return s
  }
  test('Bea is gone on both devices, the block names nothing any more and stays in the log only, and each device goes on acting', async () => {
    const s = await run()
    const d = await both(s)
    expect(d.without).toEqual({ phone: [`blocked:${s.rel}`], laptop: [] })
    for (const X of [d.P, d.L]) {
      expect(await X.h.contacts()).toEqual([])
      const st = await stateOf(X)
      expect(st.messages.blocked).toEqual([])
      expect(broken(st)).toEqual([])
      expect((await X.h.setProfile({ name: 'after' }, s.o('after'))).ok).not.toBe(false)
    }
    expect([...standing(s.logs.phone).keys()].map((f) => f.split(':')[0]).sort()).toEqual(['blocked', 'gone'])
  }, 120_000)

  test('WRONG, a fact is put whatever it names: the phone blocks a relationship it does not have, and the library\'s checks find it', async () => {
    const s = await run()
    heard(s.logs.phone, s.logs.laptop)
    const w = withFacts(await stateOf(s.P), s.logs.phone, { whateverItNames: true })
    expect(broken(w.state)).toEqual([expect.stringMatching(/^\[messages\] .*names no relationship/)])
    expect(w.without).toEqual([])
  }, 120_000)
})

/** each device writes down what it issued since, forgets what it handed over, and the two hear of each other again */
async function round (s: Scene, d: Both, wrong: Wrong = {}): Promise<Both> {
  for (const [X, name] of [[d.P, 'phone'], [d.L, 'laptop']] as [Person, Dev][]) {
    const facts = issuedSince(s.logs[name], await stateOf(X))
    if (facts.length > 0) record(s.logs[name], name, facts)
    s.issued[name] = []
  }
  s.P = d.P; s.L = d.L
  return await both(s, wrong)
}
/** What the devices hand out and what Bea refuses in each of several rounds of asking, time going on between
 *  them: one entry per round. */
async function later (s: Scene, d: Both, rounds = 5): Promise<Array<{ sent: Record<Dev, string[]>, refused: string[] }>> {
  const out: Array<{ sent: Record<Dev, string[]>, refused: string[] }> = []
  for (let i = 0; i < rounds; i++) { const o = await carriedOut(s, d); out.push({ sent: o.sent, refused: o.refused }) }
  return out
}
const QUIET = { refused: [], sent: { phone: [], laptop: [] } }
const countOf = async (X: Person, rel: string): Promise<string> => (await stateOf(X)).relationships[rel].tuples[0].mappingOut.rev

describe('which issued document stands', () => {
  const doc = (rev: string, body: unknown): any => [{ fact: 'out:r:t', value: { rev, body, underAnchor: null } }]
  const at = (log: Replica): any => standing(log).get('out:r:t')
  test('the highest count, though a lower one was written after it', () => {
    const log = factLog()
    record(log, 'phone', doc('2', { a: 1 })); record(log, 'laptop', doc('1', { a: 2 }))
    expect(at(log)).toMatchObject({ value: { rev: '2' }, by: 'phone', apart: false })
  })
  test('two at one count, one written knowing the other: the later, and they are not apart', () => {
    const log = factLog()
    record(log, 'phone', doc('1', { a: 1 })); record(log, 'laptop', doc('1', { a: 2 }))
    expect(at(log)).toMatchObject({ value: { body: { a: 2 } }, by: 'laptop', apart: false })
  })
  test('two at one count, written apart: apart where the documents differ, not where they are the same', () => {
    for (const [other, apart] of [[{ a: 2 }, true], [{ a: 1 }, false]] as [unknown, boolean][]) {
      const x = factLog(), y = copy(x)
      record(x, 'phone', doc('1', { a: 1 })); record(y, 'laptop', doc('1', other))
      heard(x, y)
      expect(at(x)).toEqual(at(y))
      expect(at(x).apart).toBe(apart)
    }
  })
})

describe('trust given on both devices apart: one of them issues again above the count', () => {
  const apart = async (): Promise<{ s: Scene, by: Dev }> => {
    const s = await scene()
    expect(await acts(s, s.P, (h) => h.trust(s.bea, s.o('trust')))).toEqual(['class', 'out'])
    expect(await acts(s, s.L, (h) => h.trust(s.bea, s.o('trust')))).toEqual(['class', 'out'])
    heard(s.logs.phone, s.logs.laptop)
    const at = [...standing(s.logs.phone)].find(([f]) => f.startsWith('out:'))?.[1]
    expect(at?.apart).toBe(true)
    expect([...standing(s.logs.laptop)].find(([f]) => f.startsWith('out:'))?.[1]).toEqual(at)
    return { s, by: at?.by as Dev }
  }
  for (const first of ['laptop', 'phone'] as Dev[]) {
    test(`Bea takes the ${first}'s, which came first, and refuses the other; the device whose document stands in the log issues at the next count, Bea takes that, and all three agree`, async () => {
      const { s, by } = await apart()
      const other: Dev = by === 'laptop' ? 'phone' : 'laptop'
      // each device has a note for Bea ready that has not gone out yet: it is not what gives way
      for (const X of [s.P, s.L]) expect((await X.h.sendMessage(s.bea, 'note from the ' + X.name, s.o('write'))).ok).not.toBe(false)
      const d = await both(s)
      expect(d.followed[by]).toEqual([classDuty('anchorMapping', s.rel)])
      expect(d.followed[other]).toEqual([])
      // the other device holds the document that stands in place of its own
      const stands: any = [...standing(s.logs.phone)].find(([f]) => f.startsWith('out:'))?.[1].value
      expect((await stateOf(other === 'phone' ? d.P : d.L)).relationships[s.rel].tuples[0].mappingOut).toEqual(stands)
      const out = await carriedOut(s, d, first)
      // the two documents of count 1 were out before the devices heard of each other: one of them is refused
      expect(out.refused).toEqual([`${first === 'laptop' ? 'phone' : 'laptop'}: anchor-mapping/0.3 RLTP-TRU-6270`])
      expect([await countOf(by === 'phone' ? d.P : d.L, s.rel), await countOf(by === 'phone' ? d.L : d.P, s.rel)]).toEqual(['2', '1'])
      // taking the same facts again, before the new count is written down, changes nothing: the count stays, the
      // new document stays ready where it has not arrived, no duty opens
      const B = by === 'phone' ? d.P : d.L
      const ready = async (X: Person): Promise<string[]> => Object.entries<any>((await stateOf(X)).outbox).filter(([, o]) => String(o.type).includes('anchor-mapping')).map(([id]) => id).sort()
      const [was, wasReady] = [await countOf(B, s.rel), await ready(B)]
      const once = await standingHolder(s.W, SEED, B, s.logs[by])
      if (typeof once === 'string') throw new Error(once)
      expect(once.followed).toEqual([])
      expect([await countOf(once.holder, s.rel), await ready(once.holder)]).toEqual([was, wasReady])
      expect(was).toBe('2')
      const e = await round(s, d)
      expect(e.followed).toEqual({ phone: [], laptop: [] })
      // nothing of it goes out any more, however often the devices are asked
      expect(await later(s, e)).toEqual([QUIET, QUIET, QUIET, QUIET, QUIET])
      expect((await s.B.h.inbox()).map((x: any) => x.text).sort()).toEqual(['note from the laptop', 'note from the phone'])
      expect([await countOf(e.P, s.rel), await countOf(e.L, s.rel)]).toEqual(['2', '2'])
      expect(await agrees(s, e)).toBe('yes')
      expect((await beas(s)).trust.received).toBe(true)
      for (const X of [e.P, e.L]) expect(broken(await stateOf(X))).toEqual([])
      expect([...standing(s.logs.phone)].find(([f]) => f.startsWith('out:'))?.[1]).toMatchObject({ by, apart: false })
      expect(await writesTo(s, e.P, 'from the phone')).toEqual({ sent: true, taken: true })
      expect(await writesTo(s, e.L, 'from the laptop')).toEqual({ sent: true, taken: true })
    }, 120_000)

    test(`WRONG, none issues again (the ${first}'s came first): the devices agree with each other on the document that stands, and with Bea only where that happened to arrive first`, async () => {
      const { s, by } = await apart()
      const d = await both(s, { noneIssuesAgain: true })
      expect(d.followed).toEqual({ phone: [], laptop: [] })
      await carriedOut(s, d, first)
      const e = await round(s, d, { noneIssuesAgain: true })
      expect(await agrees(s, e)).toBe(first === by ? 'yes' : 'no')
      for (const X of [e.P, e.L]) expect(broken(await stateOf(X))).toEqual([])
    }, 120_000)
  }

  test('WRONG, the device that gave way keeps its own document ready: it goes on sending what Bea refuses', async () => {
    const { s, by } = await apart()
    const other: Dev = by === 'laptop' ? 'phone' : 'laptop'
    const d = await both(s, { keepsItsOwnReady: true })
    // Bea takes the document that stands first, so that the other device's is the one she refuses
    await carriedOut(s, d, by)
    const e = await round(s, d, { keepsItsOwnReady: true })
    // not once: in round after round, whenever the document's time comes
    const out = await later(s, e, 12)
    const again = out.filter((r) => r.sent[other].includes('anchor-mapping/0.3') && r.refused.includes(`${other}: anchor-mapping/0.3 RLTP-TRU-6270`))
    expect(again.length).toBeGreaterThanOrEqual(2)
    for (const r of out) expect(r.sent[by]).toEqual([])
  }, 120_000)

  test('the device that would issue again took its trust back in the meantime: it owes no mapping and the library\'s checks hold', async () => {
    const { s, by } = await apart()
    const X = by === 'phone' ? s.P : s.L
    expect(await acts(s, X, (h) => h.setClass(s.bea, 'anchorMapping', 'off', s.o('off')))).toContain('class')
    const w = withFacts(await stateOf(X), s.logs[by], {}, by)
    expect(w.followed).toEqual([])
    expect(broken(w.state)).toEqual([])
    const wrong = withFacts(await stateOf(X), s.logs[by], { againThoughOff: true }, by)
    expect(wrong.followed).toEqual([classDuty('anchorMapping', s.rel)])
    expect(broken(wrong.state)).toEqual([expect.stringMatching(/the class anchorMapping is off/)])
  }, 120_000)

  test('WRONG, both issue again: two documents at count 2, Bea refuses one of them again', async () => {
    const { s } = await apart()
    const d = await both(s, { bothIssueAgain: true })
    expect(d.followed).toEqual({ phone: [classDuty('anchorMapping', s.rel)], laptop: [classDuty('anchorMapping', s.rel)] })
    const out = await carriedOut(s, d)
    expect(out.refused).toEqual(['phone: anchor-mapping/0.3 RLTP-TRU-6270'])
    expect(await agrees(s, d)).toBe('no')
  }, 120_000)
})

describe('a device loses what is not in the log: what it owed and what it had ready to send', () => {
  /** the laptop gives trust, issues, writes it down, and loses its outbox before anything reached Bea */
  const run = async (): Promise<Scene> => {
    const s = await scene()
    await acts(s, s.L, (h) => h.trust(s.bea, s.o('trust')))
    s.issued.laptop = []
    return s
  }
  test('WRONG, it goes on as it is: the library\'s checks hold, it sends nothing whenever asked, and Bea never hears of the trust', async () => {
    const s = await run()
    s.L = await opened(SEED, 'laptop', lost(await stateOf(s.L)))
    expect(broken(await stateOf(s.L))).toEqual([])
    const d = await both(s)
    const out = await carriedOut(s, d)
    expect(out.sent).toEqual({ phone: [], laptop: [] })
    expect((await carriedOut(s, d)).sent).toEqual({ phone: [], laptop: [] })
    expect((await beas(s)).trust.received).toBe(false)
    // nobody can tell: for all the devices know the document is on its way
    expect(await agrees(s, d)).toBe('undetermined')
  }, 120_000)

  test('it owes again what is on: it issues the mapping at the next count, Bea takes it, the phone follows and sends nothing', async () => {
    const s = await run()
    const w = afterLoss(lost(await stateOf(s.L)), s.logs.laptop, 'laptop')
    expect(w.owed).toEqual([classDuty('anchorMapping', s.rel)])
    s.L = await opened(SEED, 'laptop', w.state)
    const d = await both(s)
    const out = await carriedOut(s, d)
    expect(out).toEqual({ took: { phone: [], laptop: ['anchor-mapping/0.3'] }, refused: [], sent: { phone: [], laptop: ['anchor-mapping/0.3'] } })
    expect((await beas(s)).trust.received).toBe(true)
    const e = await round(s, await round(s, d))
    expect(e.followed).toEqual({ phone: [], laptop: [] })
    expect([await countOf(e.P, s.rel), await countOf(e.L, s.rel)]).toEqual(['2', '2'])
    expect(await agrees(s, e)).toBe('yes')
    for (const X of [e.P, e.L]) expect(broken(await stateOf(X))).toEqual([])
    // every count is written down once, by the device that issued it: the phone holds the document and writes nothing
    const written = order(s.logs.phone).filter((x) => x.kind === 'changed').flatMap((x: any) => x.body.facts.filter((f: any) => f.fact.startsWith('out:')).map((f: any) => `${x.writer} ${f.value.rev}`))
    expect(written).toEqual(['laptop 1', 'laptop 2'])
  }, 120_000)

  test('the loss comes after Bea took the document: the laptop cannot tell and issues again, Bea takes the next count and refuses nothing', async () => {
    const s = await scene()
    await acts(s, s.L, (h) => h.trust(s.bea, s.o('trust')))
    const d0 = await both(s)
    expect((await carriedOut(s, d0)).took.laptop).toEqual(['anchor-mapping/0.3'])
    s.P = d0.P; s.issued = { phone: [], laptop: [] }
    const w = afterLoss(lost(await stateOf(d0.L)), s.logs.laptop, 'laptop')
    expect(w.owed).toEqual([classDuty('anchorMapping', s.rel)])
    s.L = await opened(SEED, 'laptop', w.state)
    const d = await both(s)
    expect(await carriedOut(s, d)).toMatchObject({ took: { phone: [], laptop: ['anchor-mapping/0.3'] }, refused: [] })
    const e = await round(s, d)
    expect([await countOf(e.P, s.rel), await countOf(e.L, s.rel)]).toEqual(['2', '2'])
    expect(await agrees(s, e)).toBe('yes')
  }, 120_000)

  test('the phone, which holds the laptop\'s document as out, loses its own: it owes no mapping, that one is the laptop\'s to deliver', async () => {
    const s = await scene()
    await acts(s, s.L, (h) => h.trust(s.bea, s.o('trust')))
    const d = await both(s)
    const w = afterLoss(lost(await stateOf(d.P)), s.logs.phone, 'phone')
    expect(w.owed).toEqual([])
    expect(broken(w.state)).toEqual([])
    // and the laptop, asked the same, owes it
    expect(afterLoss(lost(await stateOf(d.L)), s.logs.laptop, 'laptop').owed).toEqual([classDuty('anchorMapping', s.rel)])
  }, 120_000)

  test('with the profile on for Bea and sent to nobody yet: after the loss the phone owes the profile again and Bea shows it', async () => {
    const s = await scene()
    await acts(s, s.P, (h) => h.setProfile({ name: 'New' }, s.o('profile')))
    await acts(s, s.P, (h) => h.setClass(s.bea, 'profile', 'on', s.o('class')))
    s.issued.phone = []
    const gone = lost(await stateOf(s.P))
    expect(broken(gone)).toEqual([])
    const w = afterLoss(gone, s.logs.phone, 'phone')
    expect(w.owed).toEqual([classDuty('profile', s.rel)])
    s.P = await opened(SEED, 'phone', w.state)
    const out = (await s.P.h.resume(s.W.tick())).outbound ?? []
    await carried(s.W, { from: s.P, docs: out }, (from) => from === s.P ? [s.B] : [s.P], [s.P, s.B])
    expect((await beas(s)).displayName).toBe('New')
    expect(broken(await stateOf(s.P))).toEqual([])
  }, 120_000)
})
describe('a receipt reaches the device that did not send', () => {
  const messages = (st: any): string[] => Object.entries<any>(st.outbox).filter(([, o]) => String(o.type).includes('/message/')).map(([id]) => id)
  test('the laptop refuses it and keeps nothing of it; the phone does not know its note arrived, sends it again when its time comes, and knows then; Bea has the note once', async () => {
    const s = await scene()
    const m = await s.P.h.sendMessage(s.bea, 'a note', s.o('write'))
    const [id] = messages(await stateOf(s.P)) as [string]
    const before = await stateOf(s.L)
    // Bea takes this very note, and the one receipt she answers it with is handed to the laptop and to nobody else
    const note = (m.outbound ?? []).filter((x: any) => String(x.type).includes('/message/'))
    expect(note.length).toBe(1)
    const took = await s.B.h.receive(note[0].envelope, s.W.tick())
    expect(took.disposition).toBe('unique')
    const receipts = (took.outbound ?? []).filter((x: any) => String(x.type).includes('/delivery-ack/'))
    expect(receipts.length).toBe(1)
    const atLaptop = await s.L.h.receive(receipts[0].envelope, s.W.tick())
    expect(atLaptop.disposition).toBe('failed')
    // (the same receipt, handed to the phone instead, is taken: it is the laptop that cannot place it)
    const twin = await opened(SEED, 'phone', await stateOf(s.P))
    expect((await twin.h.receive(receipts[0].envelope, s.W.tick())).disposition).toBe('unique')
    expect(arrivedFor(await stateOf(twin), id)).toBe('yes')
    const after = await stateOf(s.L)
    // nothing of it: its outbox is as it was, and its state names the note nowhere (the phone's does)
    expect(after.outbox).toEqual(before.outbox)
    expect(JSON.stringify(after).includes(id)).toBe(false)
    expect(JSON.stringify(await stateOf(s.P)).includes(id)).toBe(true)
    expect(arrivedFor(after, id)).toBe('no')
    expect(arrivedFor(await stateOf(s.P), id)).toBe('undetermined')
    expect((await s.B.h.inbox()).filter((x: any) => x.text === 'a note').length).toBe(1)
    // the phone asks again until the note's time has come
    let again: any[] = []
    for (let i = 0; i < 12 && again.length === 0; i++) again = ((await s.P.h.resume(s.W.tick())).outbound ?? []).filter((x: any) => String(x.type).includes('/message/'))
    expect(again.length).toBe(1)
    const second = await carried(s.W, { from: s.P, docs: again }, (from) => from === s.P ? [s.B] : [s.P], [s.P, s.B])
    expect(second.filter((x) => x.to === 'Bea' && x.type.startsWith('message')).map((x) => x.disposition)).toEqual(['duplicate-known'])
    expect(arrivedFor(await stateOf(s.P), id)).toBe('yes')
    expect((await s.B.h.inbox()).filter((x: any) => x.text === 'a note').length).toBe(1)
    expect(broken(await stateOf(s.P))).toEqual([])
    expect(broken(await stateOf(s.L))).toEqual([])
  }, 120_000)
})
/** A person with several devices and several friends. The first device met every friend; the others are holders
 *  with the same secret on a copy of its state. Each device has the log of facts. */
interface Device { name: string, X: Person, log: Replica, issued: any[], first: any[] }
interface House { W: World, o: (id: string) => any, devices: Device[], friends: Person[], contact: Record<string, string>, rel: Record<string, string> }
async function house (deviceNames: string[], friendNames: string[], before: (h: any, contact: Record<string, string>, o: (id: string) => any) => Promise<void> = async () => {}): Promise<House> {
  const W = world()
  const o = (id: string): any => ({ when: W.tick(), actId: id + '-' + W.n() })
  const P = await person(W, SEED, deviceNames[0] as string)
  const friends: Person[] = [], contact: Record<string, string> = {}, rel: Record<string, string> = {}
  for (const [i, name] of friendNames.entries()) {
    const F = await person(W, 2 + i, name)
    const card = (await F.h.show({ ...o('show'), name })).events.find((e: any) => e.type === 'encounter.shown').card
    const steps = await carried(W, { from: P, docs: (await P.h.scan(card, { ...o('scan'), name: 'Al' })).outbound }, (from) => from === P ? [F, ...friends] : [P], [P, F, ...friends])
    expect(steps.filter((x) => x.disposition === 'failed' || x.to === 'nobody')).toEqual([])
    const c = (await P.h.contacts()).find((x: any) => !Object.values(contact).includes(x.id))
    contact[name] = c.id; rel[name] = c.relationships[0].id
    friends.push(F)
  }
  await before(P.h, contact, o)
  const settled = [...((await P.h.resume(W.tick())).outbound ?? [])]
  await carried(W, { from: P, docs: settled }, (from) => from === P ? friends : [P], [P, ...friends])
  const log = factLog()
  const devices: Device[] = [{ name: P.name, X: P, log, issued: [], first: [] }]
  for (const name of deviceNames.slice(1)) devices.push({ name, X: await opened(SEED, name, await stateOf(P)), log: copy(log), issued: [], first: [] })
  return { W, o, devices, friends, contact, rel }
}
const dev = (H: House, name: string): Device => H.devices.find((d) => d.name === name) as Device
/** a device acts, issues what the act owes, and writes down in one entry the facts the act changed */
async function does (H: House, d: Device, run: (h: any) => Promise<any>): Promise<void> {
  const before = await stateOf(d.X)
  const r = await run(d.X.h)
  expect(r.ok).not.toBe(false)
  d.issued.push(...(r.outbound ?? []), ...((await d.X.h.resume(H.W.tick())).outbound ?? []))
  record(d.log, d.name, factsOf(before, await stateOf(d.X)))
}
/** every device hears of every other and takes the facts; what its holder hands out when opened is kept */
async function meetAll (H: House, wrong: Wrong = {}): Promise<Record<string, string[]>> {
  for (const a of H.devices) for (const b of H.devices) if (a !== b) heard(a.log, b.log)
  const followed: Record<string, string[]> = {}
  for (const d of H.devices) {
    const r = await standingHolder(H.W, SEED, d.X, d.log, wrong)
    if (typeof r === 'string') throw new Error(`${d.name}: ${r}`)
    d.X = r.holder; d.first = r.first; followed[d.name] = r.followed
  }
  return followed
}
/** Everything a device has for its friends is carried, each document to the friend whose connection it is sealed
 *  to, the named device's first. Per device and friend: the kinds of document that reached her and what she made
 *  of each (receipts of delivery left out). */
async function carryAll (H: House, firstName?: string): Promise<Record<string, string[]>> {
  const out: Record<string, string[]> = {}
  const order = firstName === undefined ? H.devices : [dev(H, firstName), ...H.devices.filter((d) => d.name !== firstName)]
  for (const d of order) {
    const ends = new Map<string, Person>()
    for (const F of H.friends) for (const r of Object.values<any>((await stateOf(F)).relationships)) for (const t of r.tuples) ends.set(t.rkid, F)
    const docs = [...d.issued, ...d.first, ...((await d.X.h.resume(H.W.tick())).outbound ?? [])]
    d.issued = []; d.first = []
    const steps = await carried(H.W, { from: d.X, docs }, (from, doc) => from === d.X ? [ends.get(doc.envelope.rkid)].filter((x): x is Person => x !== undefined) : [d.X], [d.X, ...H.friends])
    out[d.name] = steps.filter((x) => x.to !== d.name && !x.type.startsWith('delivery-ack')).map((x) => `${x.to}: ${x.type} ${x.disposition}${x.ref ? ' ' + x.ref : ''}`)
  }
  return out
}
/** each device writes down what it put out since, then all meet again */
async function again (H: House, wrong: Wrong = {}): Promise<Record<string, string[]>> {
  for (const d of H.devices) { const facts = issuedSince(d.log, await stateOf(d.X)); if (facts.length > 0) record(d.log, d.name, facts) }
  return await meetAll(H, wrong)
}
const states = async (H: House): Promise<any[]> => await Promise.all(H.devices.map(async (d) => await stateOf(d.X)))
const sees = async (F: Person): Promise<unknown> => (await F.h.contacts())[0]?.profile ?? null

describe('the profile changed on two devices apart, with a third device and a second friend', () => {
  /** phone, laptop and tablet; Bea gets the profile, Cy does not. Phone and laptop change the profile apart. */
  const apart = async (): Promise<{ H: House, by: string, other: string, chosen: string }> => {
    const H = await house(['phone', 'laptop', 'tablet'], ['Bea', 'Cy'], async (h, contact, o) => { expect((await h.setClass(contact.Bea, 'profile', 'on', o('on'))).ok).not.toBe(false) })
    await does(H, dev(H, 'phone'), (h) => h.setProfile({ name: 'by phone' }, H.o('profile')))
    await does(H, dev(H, 'laptop'), (h) => h.setProfile({ name: 'by laptop' }, H.o('profile')))
    for (const a of H.devices) for (const b of H.devices) if (a !== b) heard(a.log, b.log)
    const at: any = standing(dev(H, 'tablet').log).get('profile')
    expect(at).toMatchObject({ apart: true, value: { revision: '1' } })
    for (const d of H.devices) expect(standing(d.log).get('profile')).toEqual(at)
    return { H, by: at.by, other: at.by === 'phone' ? 'laptop' : 'phone', chosen: at.value.body.name }
  }
  for (const first of ['phone', 'laptop']) {
    test(`Bea takes the ${first}'s profile first and refuses the other; the device whose profile stands puts it out under the next revision, all three devices and Bea end with it, the repair ends, and Cy hears nothing`, async () => {
      const { H, by, other, chosen } = await apart()
      const [Bea, Cy] = H.friends as [Person, Person]
      const cyBefore = (await stateOf(Cy)).relationships
      const followed = await meetAll(H)
      // only the device whose profile stands owes it anew. The tablet, which is below the contested revision,
      // takes neither of the two and waits for the next
      expect(followed[by]).toEqual([`profile:${H.rel.Bea}`])
      expect(followed[other]).toEqual([])
      expect(followed.tablet).toEqual([])
      expect((await states(H)).map((s) => [s.profile.revision, s.profile.body?.name ?? null])).toEqual(H.devices.map((d) => d.name === by ? ['2', chosen] : d.name === 'tablet' ? ['0', null] : ['1', chosen]))
      // reading the log again before anything is written down changes nothing: the device that is above the
      // revision of the log stays there
      for (const d of H.devices) expect(withFacts(await stateOf(d.X), d.log, {}, d.name).state.profile).toEqual((await stateOf(d.X)).profile)
      // Bea has not heard yet, Cy never will, and somebody the person never met has nothing to compare
      expect(profileAgrees(await states(H), await stateOf(Bea))).toBe('undetermined')
      expect(profileAgrees(await states(H), await stateOf(await person(H.W, 9, 'Dee')))).toBe('undetermined')
      expect(issuedAgrees(await states(H), await stateOf(Cy))).toBe('undetermined')
      expect([issuedAgrees([], await stateOf(Bea)), profileAgrees([], await stateOf(Bea))]).toEqual(['undetermined', 'undetermined'])
      const one = await carryAll(H, first)
      // the two profiles of revision 1 were out before the devices heard of each other: Bea refuses the second,
      // as another body under her revision, or, where revision 2 reached her before it, as an older revision
      expect(one[first]).toContain('Bea: profile/0.1 unique')
      expect((one[first === 'phone' ? 'laptop' : 'phone'] as string[])[0]).toBe(`Bea: profile/0.1 failed ${first === by ? 'RLTP-TRU-6460' : 'RLTP-TRU-6270'}`)
      expect(one[by]).toContain('Bea: profile/0.1 unique')
      // nothing from the tablet in this round: it has no profile to send
      expect(one.tablet).toEqual([])
      expect(Object.values(one).flat().filter((x) => x.startsWith('Cy:') && x.includes('profile'))).toEqual([])
      expect(await sees(Bea)).toEqual({ revision: '2', name: chosen })
      // the device that put it out writes it down; the others take revision 2 and send it, which Bea knows
      expect(await again(H)).toEqual({ [by]: [], [other]: [`profile:${H.rel.Bea}`], tablet: [`profile:${H.rel.Bea}`] })
      const two = await carryAll(H)
      expect(Object.values(two).flat().filter((x) => x.includes('failed'))).toEqual([])
      // with revision 2 the tablet sends for the first time; Bea takes it, the content she has at that revision
      expect((two.tablet as string[]).filter((x) => x.includes('profile'))[0]).toBe('Bea: profile/0.1 unique')
      expect((await states(H)).map((s) => [s.profile.revision, s.profile.body.name])).toEqual(H.devices.map(() => ['2', chosen]))
      expect(profileAgrees(await states(H), await stateOf(Bea))).toBe('yes')
      expect(await sees(Bea)).toEqual({ revision: '2', name: chosen })
      // the repair ends: nothing follows any more, nothing goes out, round after round
      for (let i = 0; i < 4; i++) {
        expect(await again(H)).toEqual({ phone: [], laptop: [], tablet: [] })
        expect(Object.values(await carryAll(H)).flat()).toEqual([])
      }
      expect([...standing(dev(H, 'tablet').log)].find(([f]) => f === 'profile')?.[1]).toMatchObject({ by, apart: false, value: { revision: '2' } })
      // each profile that went out is in the log once: the two of revision 1 and the one of revision 2
      for (const d of H.devices) expect(order(d.log).filter((e) => e.kind === 'changed').flatMap((e: any) => e.body.facts.filter((f: any) => f.fact === 'profile').map((f: any) => `${e.writer as string} ${f.value.revision as string}`)).sort()).toEqual(['laptop 1', 'phone 1', `${by} 2`].sort())
      expect(profileAgrees(await states(H), await stateOf(Cy))).toBe('undetermined')
      for (const s of await states(H)) { expect(broken(s)).toEqual([]); expect(Object.keys(s.duties)).toEqual([]) }
      // Cy, for whom the profile is off, is as she was
      expect(await sees(Cy)).toBe(null)
      expect((await stateOf(Cy)).relationships).toEqual(cyBefore)
      // and each device goes on writing to Bea
      for (const d of H.devices) {
        const m = await d.X.h.sendMessage(H.contact.Bea, 'from the ' + d.name, H.o('write'))
        await carried(H.W, { from: d.X, docs: m.outbound ?? [] }, (from) => from === d.X ? [Bea] : [d.X], [d.X, Bea])
      }
      expect((await Bea.h.inbox()).map((x: any) => x.text).sort()).toEqual(['from the laptop', 'from the phone', 'from the tablet'])
      // a device that holds Bea no more has nothing to compare: the two that agree do not speak for it
      expect(profileAgrees(await states(H), await stateOf(Bea))).toBe('yes')
      expect((await dev(H, 'tablet').X.h.depart(H.contact.Bea, H.o('remove'))).ok).not.toBe(false)
      expect(broken(await stateOf(dev(H, 'tablet').X))).toEqual([])
      expect(profileAgrees(await states(H), await stateOf(Bea))).toBe('undetermined')
    }, 180_000)

    test(`WRONG, a device below the contested revision takes it (the ${first}'s came first): the tablet sends revision 1 after the conflict was known, and Bea refuses it`, async () => {
      const { H, chosen } = await apart()
      const followed = await meetAll(H, { takesWhatIsContested: true })
      expect(followed.tablet).toEqual([`profile:${H.rel.Bea}`])
      expect((await stateOf(dev(H, 'tablet').X)).profile).toMatchObject({ revision: '1', body: { name: chosen } })
      const one = await carryAll(H, first)
      expect((one.tablet as string[])[0]).toBe('Bea: profile/0.1 failed RLTP-TRU-6460')
    }, 180_000)

    test(`the tablet holds an older profile that never reached Bea (the ${first}'s came first): it waits and sends nothing of it, and all end with the next revision`, async () => {
      for (const wrong of [false, true]) {
        const H = await house(['phone', 'laptop', 'tablet'], ['Bea', 'Cy'], async (h, contact, o) => { expect((await h.setClass(contact.Bea, 'profile', 'on', o('on'))).ok).not.toBe(false) })
        const Bea = H.friends[0] as Person
        await does(H, dev(H, 'phone'), (h) => h.setProfile({ name: 'the first' }, H.o('profile')))
        await meetAll(H)
        expect((await states(H)).map((s) => s.profile.revision)).toEqual(['1', '1', '1'])
        // what the devices handed out of it is lost on the way; their holders still owe it
        for (const d of H.devices) { d.issued = []; d.first = [] }
        await does(H, dev(H, 'phone'), (h) => h.setProfile({ name: 'by phone' }, H.o('profile')))
        await does(H, dev(H, 'laptop'), (h) => h.setProfile({ name: 'by laptop' }, H.o('profile')))
        H.W.ahead(1_000_000)
        await meetAll(H, { waitsWithTheOldReady: wrong })
        expect((await stateOf(dev(H, 'tablet').X)).profile.revision).toBe('1')
        const one = await carryAll(H, first)
        if (wrong) {
          // WRONG, it keeps the old one ready: the repetition that is due goes out, and Bea refuses it
          expect(new Set(one.tablet)).toEqual(new Set(['Bea: profile/0.1 failed RLTP-TRU-6460']))
          continue
        }
        expect(one.tablet).toEqual([])
        await again(H)
        const two = await carryAll(H)
        expect(Object.values(two).flat().filter((x) => x.includes('failed'))).toEqual([])
        expect((await states(H)).map((s) => s.profile.revision)).toEqual(['3', '3', '3'])
        expect(profileAgrees(await states(H), await stateOf(Bea))).toBe('yes')
        for (const s of await states(H)) expect(broken(s)).toEqual([])
      }
    }, 240_000)

    test(`WRONG, none puts it out again (the ${first}'s came first): the two devices agree on the profile that stands, Bea shows it only where that one happened to arrive first, and the tablet never comes to a profile`, async () => {
      const { H, by, chosen } = await apart()
      const Bea = H.friends[0] as Person
      await meetAll(H, { noneIssuesAgain: true })
      await carryAll(H, first)
      for (let i = 0; i < 3; i++) { await again(H, { noneIssuesAgain: true }); await carryAll(H) }
      // (the tablet, below the contested revision, waits for a next one that never comes)
      expect((await states(H)).map((s) => [s.profile.revision, s.profile.body?.name ?? null])).toEqual([['1', chosen], ['1', chosen], ['0', null]])
      expect(profileAgrees(await states(H), await stateOf(Bea))).toBe(first === by ? 'undetermined' : 'no')
      // a contradiction on one device is not hidden by a device that has nothing to compare, whichever is asked first
      expect(profileAgrees([...await states(H)].reverse(), await stateOf(Bea))).toBe(first === by ? 'undetermined' : 'no')
      expect(profileAgrees((await states(H)).slice(0, 2), await stateOf(Bea))).toBe(first === by ? 'yes' : 'no')
      expect((await sees(Bea) as any).name).toBe('by ' + first)
      for (const s of await states(H)) expect(broken(s)).toEqual([])
    }, 180_000)
  }

  test('both put it out again: no harm with the profile, since both put out the content that stands under the same revision; it costs a second document, which is why one device does it', async () => {
    const { H, chosen } = await apart()
    const Bea = H.friends[0] as Person
    const followed = await meetAll(H, { bothIssueAgain: true })
    expect([followed.phone, followed.laptop]).toEqual([[`profile:${H.rel.Bea}`], [`profile:${H.rel.Bea}`]])
    expect((await states(H)).map((s) => [s.profile.revision, s.profile.body?.name ?? null])).toEqual([['2', chosen], ['2', chosen], ['0', null]])
    const one = await carryAll(H)
    // no second body under revision 2: Bea takes revision 2 from both
    expect(Object.values(one).flat().filter((x) => x.includes('RLTP-TRU-6270'))).toEqual([])
    // the tablet is behind Bea: not a disagreement, it has not caught up
    expect(profileAgrees(await states(H), await stateOf(Bea))).toBe('undetermined')
    expect([one.phone, one.laptop].map((x) => (x as string[]).filter((y) => y === 'Bea: profile/0.1 unique').length).sort()).toEqual([1, 2])
    await again(H, { bothIssueAgain: true }); await carryAll(H)
    expect(await again(H, { bothIssueAgain: true })).toEqual({ phone: [], laptop: [], tablet: [] })
    expect(Object.values(await carryAll(H)).flat()).toEqual([])
    expect(profileAgrees(await states(H), await stateOf(Bea))).toBe('yes')
    expect(await sees(Bea)).toEqual({ revision: '2', name: chosen })
    expect([...standing(dev(H, 'tablet').log)].find(([f]) => f === 'profile')?.[1]).toMatchObject({ apart: false, value: { revision: '2' } })
  }, 180_000)
})

describe('trust given to Bea on two devices apart, while the phone has a mapping ready for Cy', () => {
  /** the phone trusts Bea and Cy, the laptop trusts Bea; what the phone sent to Cy is lost on the way */
  const apart = async (wrong: Wrong = {}): Promise<{ H: House, Bea: Person, Cy: Person, ready: () => Promise<string[]> }> => {
    const H = await house(['phone', 'laptop'], ['Bea', 'Cy'])
    const [Bea, Cy] = H.friends as [Person, Person]
    await does(H, dev(H, 'phone'), (h) => h.trust(H.contact.Bea, H.o('trust')))
    await does(H, dev(H, 'phone'), (h) => h.trust(H.contact.Cy, H.o('trust')))
    await does(H, dev(H, 'laptop'), (h) => h.trust(H.contact.Bea, H.o('trust')))
    dev(H, 'phone').issued = dev(H, 'phone').issued.filter((o) => o.recipient.contactId !== H.contact.Cy)
    const ready = async (): Promise<string[]> => Object.values<any>((await stateOf(dev(H, 'phone').X)).outbox).filter((o) => o.type.includes('anchor-mapping')).map((o) => o.recipient.contactId === H.contact.Cy ? 'Cy' : 'Bea').sort()
    expect(await ready()).toEqual(['Bea', 'Cy'])
    await meetAll(H, wrong)
    return { H, Bea, Cy, ready }
  }
  test('whichever of the two stands for Bea, the phone clears what it had ready for Bea and keeps what it has ready for Cy; Cy takes it when its time comes, and all agree with each friend', async () => {
    const { H, Bea, Cy, ready } = await apart()
    expect((await ready()).filter((x) => x === 'Cy')).toEqual(['Cy'])
    const out: string[] = []
    for (let i = 0; i < 12; i++) { out.push(...Object.values(await carryAll(H)).flat()); await again(H) }
    expect(out.filter((x) => x.startsWith('Cy: anchor-mapping/0.3 unique')).length).toBe(1)
    expect(issuedAgrees(await states(H), await stateOf(Cy))).toBe('yes')
    expect(issuedAgrees(await states(H), await stateOf(Bea))).toBe('yes')
    expect((await Cy.h.contacts())[0].trust.received).toBe(true)
    for (const s of await states(H)) expect(broken(s)).toEqual([])
    // a device that holds Cy no more has nothing to compare: the phone, which agrees, does not speak for it
    expect((await dev(H, 'laptop').X.h.depart(H.contact.Cy, H.o('remove'))).ok).not.toBe(false)
    expect(broken(await stateOf(dev(H, 'laptop').X))).toEqual([])
    expect(issuedAgrees(await states(H), await stateOf(Cy))).toBe('undetermined')
    expect(issuedAgrees(await states(H), await stateOf(Bea))).toBe('yes')
  }, 240_000)
  test('WRONG, what gives way is cleared on every connection: the phone holds as issued for Cy what it will never send, and Cy never hears of the trust', async () => {
    const { H, Cy, ready } = await apart({ unreadyOnAnyConnection: true })
    expect(await ready()).not.toContain('Cy')
    const out: string[] = []
    for (let i = 0; i < 12; i++) { out.push(...Object.values(await carryAll(H)).flat()); await again(H, { unreadyOnAnyConnection: true }) }
    expect(out.filter((x) => x.startsWith('Cy:'))).toEqual([])
    expect(issuedAgrees(await states(H), await stateOf(Cy))).toBe('undetermined')
    expect((await Cy.h.contacts())[0].trust.received).not.toBe(true)
    for (const s of await states(H)) expect(broken(s)).toEqual([])
  }, 240_000)
})

/** Phone and laptop hold Ben, and Cy, whom the person blocked before the log of facts began. Apart from each
 *  other the laptop acts and the phone meets Ben again. */
interface Again { H: House, Ben: Person, first: any, ben: string, cy: string, old: string, fresh: string, leads: 'old' | 'new' | 'both', held: Array<{ from: Person, doc: any }>, kept: any[] }
type Want = 'the old leads' | 'the new leads' | 'not recognised yet'
async function metAgain (want: Want, laptopActs: Array<(h: any, ben: string, o: (id: string) => any) => Promise<any>>, tries = 24): Promise<Again> {
  for (let i = 0; i < tries; i++) {
    const H = await house(['phone', 'laptop'], ['Ben', 'Cy'], async (h, contact, o) => { expect((await h.block(contact.Cy, o('block'))).ok).not.toBe(false) })
    const Ben = H.friends[0] as Person, P = dev(H, 'phone'), ben = H.contact.Ben as string, cy = H.contact.Cy as string
    const old = (await stateOf(P.X)).relationships[H.rel.Ben as string].tuples[0].ownPairLabel as string
    for (const act of laptopActs) await does(H, dev(H, 'laptop'), (h) => act(h, ben, H.o))
    const before = await stateOf(P.X)
    const card = (await Ben.h.show({ ...H.o('show-again'), name: 'Ben' })).events.find((e: any) => e.type === 'encounter.shown').card
    const held: Again['held'] = []
    const route = (from: Person, doc: any): readonly Person[] => want === 'not recognised yet' && /continuity/.test(doc.type) ? (held.push({ from, doc }), []) : from === Ben ? [P.X] : [Ben]
    await carried(H.W, { from: P.X, docs: (await P.X.h.scan(card, { ...H.o('scan-again'), name: 'Al' })).outbound }, route, [P.X, Ben])
    // a note written on the phone before it hears of the laptop, and not carried yet
    const note = await P.X.h.sendMessage(ben, 'before', H.o('write'))
    expect(note.ok).not.toBe(false)
    record(P.log, P.name, factsOf(before, await stateOf(P.X)))
    const ts = Object.entries<any>((await stateOf(P.X)).relationships).filter(([id]) => id !== H.rel.Cy).flatMap(([, r]) => r.tuples)
    expect(ts.length).toBe(2)
    const o = ts.find((t) => t.ownPairLabel === old), n = ts.find((t) => t.ownPairLabel !== old)
    const leads = o.deactivated !== true && n.deactivated !== true ? 'both' : o.deactivated !== true ? 'old' : 'new'
    if ((want === 'not recognised yet' && leads === 'both') || (want === 'the old leads' && leads === 'old') || (want === 'the new leads' && leads === 'new')) return { H, Ben, first: before, ben, cy, old, fresh: n.ownPairLabel, leads, held, kept: note.outbound ?? [] }
  }
  throw new Error(`undetermined: the ranking "${want}" never came up in ${tries} scenes`)
}
/** the connections a device holds with Ben */
const tuplesHeld = async (X: Person, a: Again): Promise<string[]> => Object.entries<any>((await stateOf(X)).relationships).filter(([id]) => id !== a.H.rel.Cy).flatMap(([, r]) => r.tuples.map((t: any) => `${t.ownPairLabel as string}${t.deactivated === true ? ' aside' : ''}`)).sort()

/** a note from one holder to a contact of its, carried between the two; `acked`: the writer took the receipt */
async function note (W: World, from: Person, to: Person, contact: string, text: string): Promise<{ sent: boolean, code?: string, taken: boolean, acked: boolean }> {
  const m = await from.h.sendMessage(contact, text, { when: W.tick(), actId: 'note-' + W.n() })
  if (m.ok === false) return { sent: false, code: m.code, taken: false, acked: false }
  const steps = await carried(W, { from, docs: m.outbound ?? [] }, (x) => x === from ? [to] : [from], [from, to])
  return { sent: true, taken: (await to.h.inbox()).some((x: any) => x.text === text), acked: steps.some((x) => x.to === from.name && x.type.startsWith('delivery-ack') && x.disposition === 'unique') }
}
/** the phone hears of the laptop and takes the facts; what it had held back and what it hands out is carried */
async function phoneHears (a: Again, wrong: Wrong = {}, upTo?: number): Promise<{ X: Person, without: string[], steps: string[] }> {
  const P = dev(a.H, 'phone'), L = dev(a.H, 'laptop')
  const theirs = order(L.log).filter((e) => e.writer === 'laptop')
  for (const e of order(L.log)) if (upTo === undefined || e.writer !== 'laptop' || theirs.indexOf(e) < upTo) take(P.log, e)
  const r = await standingHolder(a.H.W, SEED, P.X, P.log, wrong)
  if (typeof r === 'string') throw new Error(r)
  P.X = r.holder
  const between = (from: Person): readonly Person[] => from === a.Ben ? [P.X] : [a.Ben]
  const steps: Step[] = []
  if (upTo === undefined) {
    steps.push(...await carried(a.H.W, { from: a.Ben, docs: a.held.filter((x) => x.from === a.Ben).map((x) => x.doc) }, between, [P.X, a.Ben]))
    let docs = [...r.first, ...a.kept, ...a.held.filter((x) => x.from !== a.Ben).map((x) => x.doc)]
    a.kept = []; a.held = []
    for (let i = 0; i < 6; i++) { steps.push(...await carried(a.H.W, { from: P.X, docs }, between, [P.X, a.Ben])); docs = (await P.X.h.resume(a.H.W.tick())).outbound ?? [] }
  }
  return { X: P.X, without: r.without, steps: steps.map((x) => `${x.to}: ${x.type} ${x.disposition}${x.ref ? ' ' + x.ref : ''}`) }
}
/** what a device holds as blocked of Ben: how many relationships, and each contact that stands for him. Cy, whom
 *  no fact of the log speaks of, is blocked as she was, whatever the device took. */
const blockedOf = async (X: Person, a: Again): Promise<{ relationships: number, contacts: boolean[] }> => {
  const st = await stateOf(X), all = await X.h.contacts()
  expect(st.messages.blocked).toContain(a.H.rel.Cy)
  expect(all.find((c: any) => c.id === a.cy)?.blocked).toBe(true)
  return { relationships: st.messages.blocked.length - 1, contacts: all.filter((c: any) => c.id !== a.cy).map((c: any) => c.blocked as boolean) }
}
/** A holder that took the log holds what the log says: taking the whole log once more changes nothing of what
 *  the facts speak of (who is there, on which connections, who is blocked, the profile), and removes no one. */
async function settled (X: Person, log: any): Promise<void> {
  const st = await stateOf(X), again = withFacts(st, log, {}, X.name)
  expect([again.gone, again.followed]).toEqual([[], []])
  expect([again.state.relationships, again.state.contacts, again.state.messages.blocked, again.state.profile]).toEqual([st.relationships, st.contacts, st.messages.blocked, st.profile])
}
const bens = async (X: Person, a: Again): Promise<any[]> => (await X.h.contacts()).filter((c: any) => c.id !== a.cy)
const WANTS: Want[] = ['the old leads', 'the new leads', 'not recognised yet']

describe('the laptop removes Ben while the phone meets him again: only the connection the removal reached goes', () => {
  for (const want of WANTS) {
    test(`${want}: the phone keeps the new connection and Ben, what it had ready goes out, it writes on, and taking the facts again changes nothing`, async () => {
      const a = await metAgain(want, [(h, ben, o) => h.depart(ben, o('remove'))])
      const had = await stateOf(dev(a.H, 'phone').X)
      expect([...standing(dev(a.H, 'laptop').log)].find(([f]) => f.startsWith('gone:'))?.[1].value).toMatchObject({ tuples: [a.old] })
      const { X, without, steps } = await phoneHears(a)
      expect(await tuplesHeld(X, a)).toEqual([a.fresh])
      expect(await blockedOf(X, a)).toEqual({ relationships: 0, contacts: [false] })
      expect(without).toEqual([])
      expect(broken(await stateOf(X))).toEqual([])
      // the note written before the phone heard was Ben's to get, and he gets it
      expect(steps).toContain('Ben: message/0.1 unique')
      expect((await a.Ben.h.inbox()).map((x: any) => x.text)).toEqual(['before'])
      // Where that note went out on the connection that is gone now, the phone refuses Ben's receipt for it and
      // goes on sending the note, which Ben knows. Where it went out on the one that stayed, the receipt is taken
      // (so that note never counts as arrived on the phone)
      const open = Object.values<any>((await stateOf(X)).outbox).filter((o) => o.type.includes('/message/') && !o.history.some((h: any) => h.status === 'delivered')).length
      expect([steps.includes('phone: delivery-ack/0.1 failed'), open]).toEqual(want === 'the new leads' ? [false, 0] : [true, 1])
      // taking the same facts once more, and opening anew, changes nothing
      const again = withFacts(await stateOf(X), dev(a.H, 'phone').log, {}, 'phone')
      expect([again.gone, again.without, again.followed]).toEqual([[], [], []])
      await settled(X, dev(a.H, 'phone').log)
      const once = await standingHolder(a.H.W, SEED, X, dev(a.H, 'phone').log)
      if (typeof once === 'string') throw new Error(once)
      expect(await tuplesHeld(once.holder, a)).toEqual([a.fresh])
      // the phone writes to Ben, Ben has it, and the phone learns that he has
      const me = (await bens(X, a))[0].id
      expect(await note(a.H.W, X, a.Ben, me, 'after')).toEqual({ sent: true, taken: true, acked: true })
      // an act of the person after it: trust, which Ben comes to hold where his holder takes it
      expect((await X.h.trust(me, a.H.o('trust'))).ok).not.toBe(false)
      const tr = await carried(a.H.W, { from: X, docs: (await X.h.resume(a.H.W.tick())).outbound ?? [] }, (from) => from === a.Ben ? [X] : [a.Ben], [X, a.Ben])
      // (where the old connection leads on Ben's side, his holder refuses what arrives on the one it set aside: the
      // gap REMEET.md names reaches the person's trust too, not only Ben's notes)
      expect(tr.filter((x) => x.type.startsWith('anchor-mapping')).map((x) => `${x.to}: ${x.disposition}${x.ref ? ' ' + x.ref : ''}`)[0]).toBe(want === 'the old leads' ? 'Ben: failed RLTP-TRU-6240' : 'Ben: unique')
      expect((await a.Ben.h.contacts()).some((c: any) => c.trust.received === true)).toBe(want !== 'the old leads')
      if (want === 'not recognised yet') return
      // Ben to the person: it arrives where Ben's holder sends on the connection that stayed. Where the old one
      // leads on his side nothing tells his holder, and his note does not arrive (REMEET.md, the open gap)
      const back = await note(a.H.W, a.Ben, X, (await a.Ben.h.contacts())[0].id, 'from Ben')
      expect([back.sent, back.taken]).toEqual([true, want === 'the new leads'])
      // the laptop takes Ben over from the phone as the phone had him, and its own removal holds for what it reached
      const L = dev(a.H, 'laptop')
      heard(L.log, dev(a.H, 'phone').log)
      const took = await opened(SEED, 'laptop', takeOver(await stateOf(L.X), had, a.ben).state)
      expect((await tuplesHeld(took, a)).length).toBe(2)
      const l = await standingHolder(a.H.W, SEED, took, L.log)
      if (typeof l === 'string') throw new Error(l)
      expect(await tuplesHeld(l.holder, a)).toEqual([a.fresh])
      expect(broken(await stateOf(l.holder))).toEqual([])
    }, 240_000)
  }
  for (const want of ['the old leads', 'the new leads'] as Want[]) {
    test(`WRONG, ${want}: the removal takes the contact with all it has now, and Ben, whom the person just met again, is gone from the phone`, async () => {
      const a = await metAgain(want, [(h, ben, o) => h.depart(ben, o('remove'))])
      const { X } = await phoneHears(a, { removalTakesTheContact: true })
      expect(await tuplesHeld(X, a)).toEqual([])
      expect(await bens(X, a)).toEqual([])
      expect(broken(await stateOf(X))).toEqual([])
    }, 240_000)
  }
})

describe('the laptop removes the old connection with Ben, then the phone removes the one it met him again on', () => {
  /** the phone took the laptop's removal, kept Ben on the new connection, and removes him now. A device whose
   *  state is from before either removal takes the whole log: from Ben on the old connection only, and from both */
  const twice = async (wrong: Wrong = {}): Promise<{ a: Again, lags: Person[] }> => {
    const a = await metAgain('the new leads', [(h, ben, o) => h.depart(ben, o('remove'))])
    const P = dev(a.H, 'phone'), both = await stateOf(P.X)
    const { X } = await phoneHears(a)
    expect(await tuplesHeld(X, a)).toEqual([a.fresh])
    const before = await stateOf(X), me = (await bens(X, a))[0].id
    expect(me).toBe(a.ben)
    expect((await X.h.depart(me, a.H.o('remove-the-rest'))).ok).not.toBe(false)
    record(P.log, 'phone', factsOf(before, await stateOf(X)))
    expect(await tuplesHeld(X, a)).toEqual([])
    const lags: Person[] = []
    for (const from of [a.first, both]) {
      const r = await standingHolder(a.H.W, SEED, await opened(SEED, 'phone', from), P.log, wrong)
      if (typeof r === 'string') throw new Error(r)
      lags.push(r.holder)
    }
    return { a, lags }
  }
  test('both removals count: the log names both connections as removed, and a device that lagged behind both keeps neither, whichever it held', async () => {
    const { a, lags } = await twice()
    const gone = [...standing(dev(a.H, 'phone').log)].filter(([f]) => f.startsWith('gone:'))
    expect(gone.map(([f]) => f)).toEqual([`gone:${a.ben}`])
    expect([...(gone[0]![1].value as any).tuples].sort()).toEqual([a.old, a.fresh].sort())
    for (const X of lags) {
      expect(await tuplesHeld(X, a)).toEqual([])
      expect(await bens(X, a)).toEqual([])
      expect(broken(await stateOf(X))).toEqual([])
      await settled(X, dev(a.H, 'phone').log)
    }
  }, 240_000)
  test('WRONG, only the later removal counts: the device that held Ben on the old connection keeps him, though the person removed that connection first', async () => {
    const { a, lags } = await twice({ theLastRemovalOnly: true })
    expect((await tuplesHeld(lags[0]!, a)).map((x) => x.split(' ')[0])).toEqual([a.old])
    expect((await bens(lags[0]!, a)).length).toBe(1)
    expect((await tuplesHeld(lags[1]!, a)).map((x) => x.split(' ')[0])).toEqual([a.old])
  }, 240_000)
})

describe('the laptop blocks Ben while the phone meets him again: the block covers the relationship the new connection is united with', () => {
  for (const want of WANTS) {
    test(`${want}: the phone holds Ben as blocked like a phone that blocked him itself, refuses to write, shows nothing of his, and the laptop's unblocking opens both again`, async () => {
      const a = await metAgain(want, [(h, ben, o) => h.block(ben, o('block'))])
      // a phone that does the laptop's act itself, on the state the phone had
      const twin = await opened(SEED, 'twin', await stateOf(dev(a.H, 'phone').X))
      expect((await twin.h.block(a.ben, a.H.o('block'))).ok).not.toBe(false)
      const { X, without, steps } = await phoneHears(a)
      expect(without).toEqual([])
      expect(broken(await stateOf(X))).toEqual([])
      await settled(X, dev(a.H, 'phone').log)
      // (where the two are not recognised as one yet, the twin was asked before the union and the phone after)
      if (want !== 'not recognised yet') expect((await stateOf(X)).messages.blocked).toEqual((await stateOf(twin)).messages.blocked)
      // once the two connections are one relationship, that one is blocked: one contact, blocked
      expect(await tuplesHeld(X, a)).toHaveLength(2)
      expect(await blockedOf(X, a)).toEqual({ relationships: 1, contacts: [true] })
      // the note written before the phone heard of the block was out of the person's hands and goes
      expect(steps).toContain('Ben: message/0.1 unique')
      const me = (await bens(X, a))[0].id, ben = (await a.Ben.h.contacts())[0].id
      expect(await note(a.H.W, X, a.Ben, me, 'after')).toMatchObject({ sent: false, code: 'blocked' })
      expect(await note(a.H.W, a.Ben, X, ben, 'from Ben')).toMatchObject({ sent: true, taken: false })
      // opened anew on the same facts: still blocked, and nothing of Ben's comes up
      const once = await standingHolder(a.H.W, SEED, X, dev(a.H, 'phone').log)
      if (typeof once === 'string') throw new Error(once)
      expect(await blockedOf(once.holder, a)).toEqual({ relationships: 1, contacts: [true] })
      expect(await once.holder.h.inbox()).toEqual([])
      // the laptop, which knows of nothing but its own block, takes it back
      await does(a.H, dev(a.H, 'laptop'), (h) => h.unblock(a.ben, a.H.o('unblock')))
      dev(a.H, 'phone').X = once.holder
      const open = await phoneHears(a)
      expect(await blockedOf(open.X, a)).toEqual({ relationships: 0, contacts: [false] })
      await settled(open.X, dev(a.H, 'phone').log)
      expect(await note(a.H.W, open.X, a.Ben, me, 'again')).toEqual({ sent: true, taken: true, acked: true })
      expect(await note(a.H.W, a.Ben, open.X, ben, 'from Ben again')).toMatchObject({ sent: true, taken: true })
    }, 240_000)
  }
})

describe('the phone blocks Ben as it met him again, before the two are recognised as one, and unblocks him after', () => {
  /** the block is written under the new relationship, which the older one takes in; the unblocking can only be
   *  written under the older one */
  const blockedThenOpen = async (): Promise<{ a: Again, me: string }> => {
    const a = await metAgain('not recognised yet', [])
    const P = dev(a.H, 'phone')
    const fresh = (await bens(P.X, a)).filter((c: any) => c.id !== a.ben)
    expect(fresh.length).toBe(1)
    await does(a.H, P, (h) => h.block(fresh[0].id, a.H.o('block-new')))
    const { X } = await phoneHears(a)
    expect(await tuplesHeld(X, a)).toHaveLength(2)
    // (the relationship that was taken in stays as a shell without connections, and the library keeps it in the
    // list of what is blocked, before and after the unblocking: the contact is what shows and what decides)
    expect((await blockedOf(X, a)).contacts).toEqual([true])
    const me = (await bens(X, a))[0].id
    await does(a.H, P, (h) => h.unblock(me, a.H.o('unblock')))
    expect(P.X).toBe(X)
    // as the phone stands: open, and it writes
    expect((await blockedOf(X, a)).contacts).toEqual([false])
    const keys = [...standing(P.log)].filter(([f]) => f.startsWith('blocked:')).map(([, v]) => (v.value as any).on)
    expect(keys.sort()).toEqual([false, true])
    return { a, me }
  }
  test('taking the whole log again leaves Ben open: the phone shows him unblocked and writes to him, before and after; Cy stays blocked', async () => {
    const { a, me } = await blockedThenOpen()
    const P = dev(a.H, 'phone')
    expect((await (await opened(SEED, 'phone', await stateOf(P.X))).h.sendMessage(me, 'as it stands', a.H.o('write-1'))).ok).not.toBe(false)
    await settled(P.X, P.log)
    const r = await standingHolder(a.H.W, SEED, P.X, P.log)
    if (typeof r === 'string') throw new Error(r)
    expect((await blockedOf(r.holder, a)).contacts).toEqual([false])
    expect((await stateOf(r.holder)).messages.blocked).toEqual((await stateOf(P.X)).messages.blocked)
    expect(broken(await stateOf(r.holder))).toEqual([])
    expect(await note(a.H.W, r.holder, a.Ben, me, 'after the log')).toMatchObject({ sent: true, taken: true })
  }, 240_000)
  test('WRONG, a decision counts under the name it was written under: taking the log again blocks Ben, whom the person unblocked, and no unblocking she can do is ever read', async () => {
    const { a, me } = await blockedThenOpen()
    const P = dev(a.H, 'phone')
    const r = await standingHolder(a.H.W, SEED, P.X, P.log, { aBlockUnderAnotherNameStands: true })
    if (typeof r === 'string') throw new Error(r)
    expect((await blockedOf(r.holder, a)).contacts).toEqual([true])
    expect(await note(a.H.W, r.holder, a.Ben, me, 'after the log')).toMatchObject({ sent: false, code: 'blocked' })
  }, 240_000)
})

describe('a name and trust given to Ben as the phone met him again, before the two are recognised as one', () => {
  test('observed: the library carries both over to the contact that stays; the log has them under the contact that was taken in, and a device taking the log finds no one to put them on', async () => {
    const a = await metAgain('not recognised yet', [])
    const P = dev(a.H, 'phone')
    const fresh = (await bens(P.X, a)).filter((c: any) => c.id !== a.ben)
    expect(fresh.length).toBe(1)
    await does(a.H, P, (h) => h.rename(fresh[0].id, 'Benno', a.H.o('rename-new')))
    await does(a.H, P, (h) => h.trust(fresh[0].id, a.H.o('trust-new')))
    const { X } = await phoneHears(a)
    // the running holder: one contact, under the older name, with the name and the class given to the newer
    const st = await stateOf(X), ben = st.contacts[a.ben]
    expect(Object.keys(st.contacts).sort()).toEqual([a.ben, a.cy].sort())
    expect([ben.petname, ben.settings.anchorMapping]).toEqual(['Benno', 'on'])
    // the log: both facts stand under the name of the contact that is no more
    const facts = [...standing(P.log)].map(([f]) => f)
    expect(facts).toContain(`name:${fresh[0].id as string}`)
    expect(facts.filter((f) => f.startsWith('name:') || f.startsWith('class:')).every((f) => f.split(':')[1] === fresh[0].id)).toBe(true)
    // taking the log again changes nothing on this phone and reports them as naming no one
    await settled(X, P.log)
    const again = withFacts(st, P.log, {}, 'phone')
    expect(again.without).toContain(`name:${fresh[0].id as string}`)
    expect(again.without).toContain(`class:${fresh[0].id as string}:anchorMapping`)
  }, 240_000)
})

describe('the laptop blocks Ben and then removes him, while the phone meets him again', () => {
  for (const want of WANTS) {
    for (const how of ['both at once', 'the block first, the removal later']) {
      test(`${want}, ${how}: the old connection goes with its block, the new one stays and is open, as after the same acts on one device`, async () => {
        const a = await metAgain(want, [(h, ben, o) => h.block(ben, o('block')), (h, ben, o) => h.depart(ben, o('remove'))])
        if (how !== 'both at once') {
          const first = await phoneHears(a, {}, 1)
          expect((await blockedOf(first.X, a)).relationships).toBe(1)
        }
        const { X } = await phoneHears(a)
        expect(await tuplesHeld(X, a)).toEqual([a.fresh])
        expect(await blockedOf(X, a)).toEqual({ relationships: 0, contacts: [false] })
        expect(broken(await stateOf(X))).toEqual([])
        await settled(X, dev(a.H, 'phone').log)
        expect(await note(a.H.W, X, a.Ben, (await bens(X, a))[0].id, 'after')).toEqual({ sent: true, taken: true, acked: true })
      }, 240_000)
    }
  }
  test('WRONG, a block goes by the name of its relationship: whether the new connection is blocked hangs on whether the two were recognised as one before the phone heard', async () => {
    const acts = [(h: any, ben: string, o: any) => h.block(ben, o('block')), (h: any, ben: string, o: any) => h.depart(ben, o('remove'))]
    const late = await metAgain('the new leads', acts), early = await metAgain('not recognised yet', acts)
    const l = await phoneHears(late, { blockByItsName: true }), e = await phoneHears(early, { blockByItsName: true })
    expect([await tuplesHeld(l.X, late), await tuplesHeld(e.X, early)]).toEqual([[late.fresh], [early.fresh]])
    expect([await blockedOf(l.X, late), await blockedOf(e.X, early)]).toEqual([{ relationships: 1, contacts: [true] }, { relationships: 0, contacts: [false] }])
  }, 240_000)
})
const clone = <T>(v: T): T => structuredClone(v)

describe('the laptop removed a contact the phone has a note waiting for', () => {
  test('the phone hears of it with the repetition of its notes due: the library\'s removal does not take the waiting note back, it leaves with the next repetition and Ben takes it; the note for Cy is untouched', async () => {
    const H = await house(['phone', 'laptop'], ['Ben', 'Cy'])
    const [Ben, Cy] = H.friends as [Person, Person], P = dev(H, 'phone')
    const ends = async (F: Person): Promise<string[]> => Object.values<any>((await stateOf(F)).relationships).flatMap((r) => r.tuples.map((t: any) => t.rkid as string))
    const bens = await ends(Ben), cys = await ends(Cy)
    // two notes handed out and lost on the way; the phone's holder owes their repetition
    for (const name of ['Ben', 'Cy']) expect((await P.X.h.sendMessage(H.contact[name], 'for ' + name, H.o('write'))).ok).not.toBe(false)
    await does(H, dev(H, 'laptop'), (h) => h.depart(H.contact.Ben, H.o('remove')))
    H.W.ahead(3_600_000)
    heard(P.log, dev(H, 'laptop').log)
    const r = await standingHolder(H.W, SEED, P.X, P.log)
    if (typeof r === 'string') throw new Error(r)
    expect((await r.holder.h.contacts()).map((c: any) => c.id)).toEqual([H.contact.Cy])
    // what the holder hands out from here on, the removal done
    const after: any[] = []
    for (let i = 0; i < 3; i++) { H.W.ahead(3_600_000); after.push(...((await r.holder.h.resume(H.W.tick())).outbound ?? [])) }
    const notesTo = (docs: any[], rkids: string[]): number => docs.filter((d: any) => rkids.includes(d.envelope.rkid) && String(d.type).includes('/message/')).length
    expect(notesTo(r.first, cys)).toBe(1)
    expect(notesTo([...r.first, ...after], bens)).toBeGreaterThan(0)
    expect(notesTo(after, bens)).toBeGreaterThan(0)
    const steps = await carried(H.W, { from: r.holder, docs: [...r.first, ...after] }, (from, doc) => from !== r.holder ? [r.holder] : bens.includes(doc.envelope.rkid) ? [Ben] : cys.includes(doc.envelope.rkid) ? [Cy] : [], [r.holder, Ben, Cy])
    expect((await Cy.h.inbox()).map((x: any) => x.text)).toEqual(['for Cy'])
    expect((await Ben.h.inbox()).map((x: any) => x.text)).toEqual(['for Ben'])
    // Ben's receipt finds no connection on the phone
    expect(steps.filter((x) => x.to === 'phone' && x.disposition === 'failed').length).toBeGreaterThan(0)
    expect(broken(await stateOf(r.holder))).toEqual([])
  }, 120_000)
})
