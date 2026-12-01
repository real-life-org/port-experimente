import { createHash } from 'node:crypto'
import { expect, test } from 'vitest'
import { base58, edFromSeed, jcs, sha, type KeyPair } from 'rltp-lib'
import { actorOf, check, CONTEXT, entry, invite, proofBy, type Entry, type Obj } from '../src/lab/gruppenlog-as2/eintrag'
import { GroupLog, materialize, type State } from '../src/lab/gruppenlog-as2/log'

const keyOf = (label: string): Promise<KeyPair> => edFromSeed(new Uint8Array(createHash('sha256').update(`gruppenlog-as2 test key: ${label}`).digest()))
const T = '2026-12-01T10:00:00Z'

/** A small world: Alice founds, and every later step names what it builds on. */
async function world () {
  const [alice, bob, carol, mallory] = await Promise.all(['alice', 'bob', 'carol', 'mallory'].map(keyOf)) as [KeyPair, KeyPair, KeyPair, KeyPair]
  const genesis = await entry(alice, { type: 'Create', object: { type: 'Group', name: 'Wandergruppe' }, prev: [] }, T)
  const g = genesis.id
  const admit = async (by: KeyPair, who: KeyPair, prev: Entry[]): Promise<Entry> =>
    entry(who, { type: 'Accept', object: await invite(by, actorOf(who), g, T), context: g, prev: prev.map((e) => e.id) }, T)
  const leave = (who: KeyPair, prev: Entry[]): Promise<Entry> => entry(who, { type: 'Leave', object: g, context: g, prev: prev.map((e) => e.id) }, T)
  const itemId = (by: KeyPair, name: string): string => `${actorOf(by).slice(0, -6)}/items/${name}`
  const create = (by: KeyPair, name: string, fields: Obj, prev: Entry[]): Promise<Entry> => entry(by, { type: 'Create', object: { id: itemId(by, name), type: 'Event', ...fields }, context: g, prev: prev.map((e) => e.id) }, T)
  const update = (by: KeyPair, id: string, fields: Obj, prev: Entry[]): Promise<Entry> => entry(by, { type: 'Update', object: { id, ...fields }, context: g, prev: prev.map((e) => e.id) }, T)
  return { alice, bob, carol, mallory, genesis, g, admit, leave, create, update, itemId }
}
async function stateOf (entries: Entry[]): Promise<State> {
  const log = new GroupLog()
  for (const e of entries) expect(await log.add(e)).toMatchObject({ ok: true })
  return log.state()
}
const names = (w: Awaited<ReturnType<typeof world>>, s: State): string[] =>
  s.members.map((m) => ({ [actorOf(w.alice)]: 'alice', [actorOf(w.bob)]: 'bob', [actorOf(w.carol)]: 'carol', [actorOf(w.mallory)]: 'mallory' })[m] as string).sort()

test('the three operations: admission, leave, and a change of an item, as activities', async () => {
  const w = await world()
  const addBob = await w.admit(w.alice, w.bob, [w.genesis])
  const addCarol = await w.admit(w.bob, w.carol, [addBob])
  const hike = await w.create(w.alice, 'wanderung', { name: 'Wanderung', startTime: '2026-12-06T09:00:00Z' }, [addCarol])
  const moved = await w.update(w.carol, w.itemId(w.alice, 'wanderung'), { startTime: '2026-12-07T09:00:00Z' }, [hike])
  const bobLeaves = await w.leave(w.bob, [moved])
  const s = await stateOf([w.genesis, addBob, addCarol, hike, moved, bobLeaves])
  expect(s.name).toBe('Wandergruppe')
  expect(names(w, s)).toEqual(['alice', 'carol'])
  expect(s.items).toHaveLength(1)
  expect(s.items[0]!.fields).toEqual({ name: 'Wanderung', startTime: '2026-12-07T09:00:00Z' })
  expect(s.refused).toEqual([]); expect(s.held).toEqual([])
  // the entry is an Activity Streams activity with one integrity proof by the DID its id names
  expect(addBob).toMatchObject({ type: 'Accept', actor: actorOf(w.bob), object: { type: 'Invite', actor: actorOf(w.alice), object: actorOf(w.bob), target: w.g } })
  expect(addBob.id.startsWith(`${actorOf(w.bob).slice(0, -6)}/log/z`)).toBe(true)
})

test('at the same time: two admissions of one person make one member, a leave beats an admission, and nobody rejoins', async () => {
  const w = await world()
  const addBob = await w.admit(w.alice, w.bob, [w.genesis])
  // Alice and Bob each admit Carol without knowing of the other
  const c1 = await w.admit(w.alice, w.carol, [addBob])
  const c2 = await w.admit(w.bob, w.carol, [addBob])
  let s = await stateOf([w.genesis, addBob, c1, c2])
  expect(names(w, s)).toEqual(['alice', 'bob', 'carol']); expect(s.refused).toEqual([])
  // Carol leaves on one branch; the other admission, not after the leave, does not bring her back
  const carolLeaves = await w.leave(w.carol, [c1])
  s = await stateOf([w.genesis, addBob, c1, c2, carolLeaves])
  expect(names(w, s)).toEqual(['alice', 'bob'])
  // an admission after her leave is refused
  const again = await w.admit(w.alice, w.carol, [carolLeaves, c2])
  s = await stateOf([w.genesis, addBob, c1, c2, carolLeaves, again])
  expect(names(w, s)).toEqual(['alice', 'bob'])
  expect(s.refused).toEqual([{ id: again.id, reason: 'whoever left does not rejoin' }])
})

test('an item changed by two members without a network: different fields both hold, the same field has one answer for everyone', async () => {
  const w = await world()
  const addBob = await w.admit(w.alice, w.bob, [w.genesis])
  const hike = await w.create(w.alice, 'wanderung', { name: 'Wanderung', startTime: '2026-12-06T09:00:00Z' }, [addBob])
  const id = w.itemId(w.alice, 'wanderung')
  const a = await w.update(w.alice, id, { name: 'Wanderung am See' }, [hike])
  const b = await w.update(w.bob, id, { startTime: '2026-12-06T10:00:00Z' }, [hike])
  let s = await stateOf([w.genesis, addBob, hike, a, b])
  expect(s.items[0]!.fields).toEqual({ name: 'Wanderung am See', startTime: '2026-12-06T10:00:00Z' })
  // the same field, at the same time: the entry with the larger id is later in the order of the log
  const a2 = await w.update(w.alice, id, { content: 'von Alice' }, [a, b])
  const b2 = await w.update(w.bob, id, { content: 'von Bob' }, [a, b])
  s = await stateOf([w.genesis, addBob, hike, a, b, a2, b2])
  expect(s.items[0]!.fields.content).toBe(a2.id < b2.id ? 'von Bob' : 'von Alice')
  // a change that builds on both settles it
  const a3 = await w.update(w.alice, id, { content: 'gemeinsam' }, [a2, b2])
  s = await stateOf([w.genesis, addBob, hike, a, b, a2, b2, a3])
  expect(s.items[0]!.fields.content).toBe('gemeinsam')
})

test('position decides: who was a member where the entry stands', async () => {
  const w = await world()
  const addBob = await w.admit(w.alice, w.bob, [w.genesis])
  const bobLeaves = await w.leave(w.bob, [addBob])
  // Bob writes on what he saw before he left: it counts at its position (lib DEVIATION D4: the risk is named, not disposed)
  const early = await w.create(w.bob, 'vorher', { name: 'vorher' }, [addBob])
  // Bob writes after his own leave: refused
  const late = await w.create(w.bob, 'nachher', { name: 'nachher' }, [bobLeaves])
  // Mallory was never admitted; her invitation of Carol counts for nothing, nor does Carol's entry after it
  const byMallory = await w.admit(w.mallory, w.carol, [addBob])
  const carolWrites = await w.create(w.carol, 'gast', { name: 'gast' }, [byMallory])
  // Alice changes Bob's item on a branch that does not hold its creation: the change does not count
  const blind = await w.update(w.alice, w.itemId(w.bob, 'vorher'), { name: 'blind' }, [bobLeaves])
  const s = await stateOf([w.genesis, addBob, bobLeaves, early, late, byMallory, carolWrites, blind])
  expect(names(w, s)).toEqual(['alice'])
  expect(s.items.map((i) => i.fields.name)).toEqual(['vorher'])
  expect(s.refused.map((r) => r.reason).sort()).toEqual([
    'the author was not a member at this position',
    'the author was not a member at this position',
    'the inviter was not a member at this position',
    'the item is not created in what this entry builds on',
  ])
})

test('every order of arrival gives the same state, and an entry waits for what it builds on', async () => {
  const w = await world()
  const addBob = await w.admit(w.alice, w.bob, [w.genesis])
  const c1 = await w.admit(w.alice, w.carol, [addBob])
  const c2 = await w.admit(w.bob, w.carol, [addBob])
  const hike = await w.create(w.carol, 'wanderung', { name: 'Wanderung' }, [c1])
  const u1 = await w.update(w.bob, w.itemId(w.carol, 'wanderung'), { name: 'Tour' }, [hike, c2])
  const u2 = await w.update(w.alice, w.itemId(w.carol, 'wanderung'), { name: 'Runde' }, [hike])
  const bobLeaves = await w.leave(w.bob, [u1])
  const all = [w.genesis, addBob, c1, c2, hike, u1, u2, bobLeaves]
  const want = JSON.stringify(materialize(all, w.g))
  // all 40320 orders of the eight entries, through the pure function
  const seen = new Set<string>()
  const permute = (rest: Entry[], done: Entry[]): void => {
    if (rest.length === 0) { seen.add(JSON.stringify(materialize(done, w.g))); return }
    rest.forEach((e, i) => permute([...rest.slice(0, i), ...rest.slice(i + 1)], [...done, e]))
  }
  permute(all, [])
  expect(seen.size).toBe(1); expect([...seen][0]).toBe(want)
  // arriving one by one in reverse: everything is held until the genesis is there, and no prefix shows a member the full set does not have
  const log = new GroupLog()
  const full = new Set(materialize(all, w.g).members.concat(actorOf(w.bob)))   // Bob is a member until his leave arrives
  for (const e of [...all].reverse()) {
    await log.add(e)
    const s = log.state()
    for (const m of s.members) expect(full.has(m)).toBe(true)
    if (e !== w.genesis) { expect(s.members).toEqual([]); expect(s.held.length).toBe(log.entries.length) }
  }
  expect(JSON.stringify(log.state())).toBe(want)
  // a missing entry in the middle holds what is built on it and nothing else
  const s = materialize(all.filter((e) => e !== hike), w.g)
  expect(s.held.sort()).toEqual([u1.id, u2.id, bobLeaves.id].sort())
  expect(names(w, s)).toEqual(['alice', 'bob', 'carol'])
})

test('broken entries end in a result, never in a throw; an unknown type is unsupported, not invalid', async () => {
  const w = await world()
  const addBob = await w.admit(w.alice, w.bob, [w.genesis])
  const resign = async (e: Obj, k: KeyPair): Promise<Obj> => ({ ...e, proof: await proofBy(k, e, T) as any })
  const cyclic: any = {}; cyclic.self = cyclic
  const deep = (n: number): any => n === 0 ? 'x' : [deep(n - 1)]
  const cases: Array<[string, unknown, string]> = [
    ['null', null, 'invalid'], ['a string', 'x', 'invalid'], ['a list', [], 'invalid'], ['a cycle', cyclic, 'invalid'],
    ['an extra member', { ...addBob, to: 'x' }, 'invalid'],
    ['a changed object', { ...addBob, object: { ...(addBob.object as Obj), target: 'ap://x' } }, 'invalid'],
    ['a changed prev', { ...addBob, prev: [] }, 'invalid'],
    ['no proof', (({ proof: _, ...r }) => r)(addBob), 'invalid'],
    ['a proof list', { ...addBob, proof: [addBob.proof] }, 'invalid'],
    ['a proof by someone else', await resign(addBob, w.mallory), 'invalid'],
    ['a bit of the signature', { ...addBob, proof: { ...(addBob.proof as Obj), proofValue: (addBob.proof as any).proofValue.replace(/.$/, (c: string) => c === '1' ? '2' : '1') } }, 'invalid'],
    ['an id that is not the digest of the entry', await (async () => { const { proof: _, ...r } = addBob; return resign({ ...r, id: w.genesis.id.replace(actorOf(w.alice).slice(0, -6), actorOf(w.bob).slice(0, -6)) }, w.bob) })(), 'invalid'],
    ['an invitation for someone else', await entry(w.carol, { type: 'Accept', object: addBob.object as Obj, context: w.g, prev: [w.g] }, T), 'invalid'],
    ['an invitation into another group', await entry(w.bob, { type: 'Accept', object: await invite(w.alice, actorOf(w.bob), addBob.id, T), context: w.g, prev: [w.g] }, T), 'invalid'],
    ['a second genesis shape with prev', await entry(w.alice, { type: 'Create', object: { type: 'Group', name: 'x' }, prev: [w.g] }, T), 'invalid'],
    ['nested too deeply', await entry(w.alice, { type: 'Create', object: { id: w.itemId(w.alice, 'x'), type: 'Note', name: deep(20) }, context: w.g, prev: [w.g] }, T), 'invalid'],
    ['a type the log does not know', await entry(w.alice, { type: 'Like', object: w.g, context: w.g, prev: [w.g] }, T), 'unsupported'],
    ['an unknown type with a bad proof', { ...await entry(w.alice, { type: 'Like', object: w.g, context: w.g, prev: [w.g] }, T), prev: [addBob.id] }, 'invalid'],
  ]
  const log = new GroupLog(); await log.add(w.genesis)
  for (const [name, raw, kind] of cases) {
    const c = await check(raw)
    expect([name, c.ok ? 'ok' : c.kind]).toEqual([name, kind])
    expect((await log.add(raw)).ok).toBe(false)
  }
  expect(log.entries).toHaveLength(1)
  // an entry of another group is not taken into this log, and what is kept cannot be changed from outside
  const other = await entry(w.bob, { type: 'Create', object: { type: 'Group', name: 'andere' }, prev: [] }, T)
  expect(await log.add(other)).toMatchObject({ ok: false, kind: 'other-group' })
  expect(() => { (log.entries[0] as any).type = 'Leave' }).toThrow()
  expect(await log.add(w.genesis)).toMatchObject({ ok: true, known: true })
})

test('no shape of input makes the check throw: every member removed, and every member replaced by junk, in an entry and in its invitation', async () => {
  const w = await world()
  const addBob = await w.admit(w.alice, w.bob, [w.genesis])
  const hike = await w.create(w.alice, 'wanderung', { name: 'Wanderung' }, [addBob])
  const junk: unknown[] = [undefined, null, 0, '', 'x', [], {}, [[]], { id: 1 }, true]
  let n = 0
  const tryIt = async (doc: unknown): Promise<void> => {
    n++
    const c = await check(doc)   // a throw fails the test
    expect(c.ok).toBe(false)
    expect((await new GroupLog().add(doc)).ok).toBe(false)
  }
  for (const e of [w.genesis, addBob, hike] as Obj[]) {
    for (const k of Object.keys(e)) {
      const { [k]: _, ...rest } = e
      await tryIt(rest)
      for (const j of junk) if (JSON.stringify(j) !== JSON.stringify(e[k])) await tryIt({ ...e, [k]: j })
    }
  }
  // the same inside the embedded invitation (the entry's own proof no longer fits, so the entry is invalid either way; it must not throw)
  const inv = addBob.object as Obj
  for (const k of Object.keys(inv)) {
    const { [k]: _, ...rest } = inv
    await tryIt({ ...addBob, object: rest })
    for (const j of junk) await tryIt({ ...addBob, object: { ...inv, [k]: j } })
  }
  // and with an entry signed over the damaged invitation, so that the check reaches the invitation
  for (const k of Object.keys(inv)) {
    const { [k]: _, ...rest } = inv
    for (const damaged of [rest, ...junk.map((j) => ({ ...inv, [k]: j }))]) {
      let e: unknown
      try { e = await entry(w.bob, { type: 'Accept', object: damaged as any, context: w.g, prev: [w.g] }, T) } catch { continue }   // the writer may refuse to write it
      await tryIt(e)
    }
  }
  expect(n).toBeGreaterThan(300)
})

test('a DID of the right form without an Ed25519 key in it is invalid, not a throw', async () => {
  // `did:key:z6Mk` and 44 base58 characters, which do not decode to an Ed25519 multikey
  const did = 'did:key:z6Mk' + '1'.repeat(44)
  const core = { '@context': CONTEXT, type: 'Create', object: { type: 'Group', name: 'x' }, prev: [], actor: `ap://${did}/actor` }
  const d = await sha(new TextEncoder().encode(jcs(core)))
  const mh = new Uint8Array(34); mh[0] = 0x12; mh[1] = 0x20; mh.set(d, 2)
  const doc = { ...core, id: `ap://${did}/log/z${base58(mh)}`, proof: { type: 'DataIntegrityProof', cryptosuite: 'eddsa-jcs-2022', created: T, verificationMethod: `${did}#${did.slice(8)}`, proofPurpose: 'assertionMethod', proofValue: 'z' + base58(new Uint8Array(64)) } }
  expect(await check(doc)).toMatchObject({ ok: false, kind: 'invalid' })
  expect((await new GroupLog().add(doc)).ok).toBe(false)
  // the same DID as the author of an invitation, and as the invitee
  const w = await world()
  const inv = await invite(w.alice, actorOf(w.bob), w.g, T)
  for (const o of [{ ...inv, actor: `ap://${did}/actor`, id: String(inv.id).replace(/did:key:[^/]+/, did) }, { ...inv, object: `ap://${did}/actor` }]) {
    expect((await check(await entry(w.bob, { type: 'Accept', object: o as any, context: w.g, prev: [w.g] }, T))).ok).toBe(false)
  }
})

test('what a writer returns is its own: changing one document changes no other, and not what the check compares with', async () => {
  const w = await world()
  const a = await w.admit(w.alice, w.bob, [w.genesis])
  for (const x of [a['@context'], (a.object as Obj)['@context'], CONTEXT] as any[]) {
    try { x.push('https://example.com/other') } catch { /* frozen is as good */ }
    try { x[2].prev['@id'] = 'https://example.com/prev' } catch { /* frozen is as good */ }
  }
  // entries written before and after are untouched and still check
  expect((await check(w.genesis)).ok).toBe(true)
  const b = await w.admit(w.alice, w.carol, [w.genesis])
  expect((await check(b)).ok).toBe(true)
  expect(jcs(b['@context'])).toBe(jcs(w.genesis['@context']))
})
