// From facts to a holder that stands (src/lab/log-many/DERIVE.md).
import { describe, expect, test } from 'vitest'
import { copy, order, take, type Replica } from '../src/lab/log-foundation/graph'
import { person, world, type Person, type World } from '../src/lab/log-many/state'
import { carried, opened, shown, stateOf, type Step } from '../src/lab/log-many/result'
import { afterLoss, arrivedFor, broken, classDuty, factLog, factsOf, heard, issuedAgrees, issuedSince, lost, record, standing, standingHolder, withFacts, type Wrong } from '../src/lab/log-many/derive'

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
const clone = <T>(v: T): T => structuredClone(v)
