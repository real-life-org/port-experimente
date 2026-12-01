import { createHash } from 'node:crypto'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { edFromSeed, type KeyPair } from 'rltp-lib'
import { verifyPortableObjectProof } from '@fedify/fedify/sig'
import { Object as ASObject } from '@fedify/fedify/vocab'
import { actorOf, check, entry, invite, proofBy, type Entry, type Obj } from '../src/lab/gruppenlog-as2/eintrag'

// A Fediverse library reads the entries of the bench: Fedify 2.4.6, which
// implements FEP-8b32 (object integrity proofs) and FEP-ef61 (portable
// objects). Nothing is fetched: every key is a did:key, and the contexts the
// entries name are among those Fedify ships.

const keyOf = (label: string): Promise<KeyPair> => edFromSeed(new Uint8Array(createHash('sha256').update(`gruppenlog-as2 test key: ${label}`).digest()))
const T = '2026-12-01T10:00:00Z'
const asked: string[] = []
const realFetch = globalThis.fetch
beforeEach(() => { asked.length = 0; globalThis.fetch = (async (u: any) => { asked.push(String(u?.url ?? u)); throw new Error('no network in this test') }) as typeof fetch })
afterEach(() => { globalThis.fetch = realFetch })

async function two () {
  const [alice, bob] = await Promise.all(['alice', 'bob'].map(keyOf)) as [KeyPair, KeyPair]
  const genesis = await entry(alice, { type: 'Create', object: { type: 'Group', name: 'Wandergruppe' }, prev: [] }, T)
  const addBob = await entry(bob, { type: 'Accept', object: await invite(alice, actorOf(bob), genesis.id, T), context: genesis.id, prev: [genesis.id] }, T)
  const hike = await entry(alice, { type: 'Create', object: { id: `${actorOf(alice).slice(0, -6)}/items/wanderung`, type: 'Event', name: 'Wanderung' }, context: genesis.id, prev: [addBob.id] }, T)
  const moved = await entry(bob, { type: 'Update', object: { id: `${actorOf(alice).slice(0, -6)}/items/wanderung`, startTime: '2026-12-07T09:00:00Z' }, context: genesis.id, prev: [hike.id] }, T)
  const leave = await entry(bob, { type: 'Leave', object: genesis.id, context: genesis.id, prev: [moved.id] }, T)
  return { alice, bob, genesis, addBob, hike, moved, leave }
}

test('Fedify verifies every kind of entry, and the embedded invitation, as a portable object with an integrity proof, without a network', async () => {
  const w = await two()
  for (const e of [w.genesis, w.addBob, w.hike, w.moved, w.leave, w.addBob.object as Obj]) {
    const r = await verifyPortableObjectProof(e)
    expect(r.verified).toBe(true)
    expect(r.verified && r.keys).toHaveLength(1)
  }
  expect(asked).toEqual([])
})

test('Fedify and the bench refuse the same changed entries', async () => {
  const w = await two()
  const changed: Array<[string, Obj]> = [
    ['prev emptied', { ...w.addBob, prev: [] }],
    ['another prev', { ...w.moved, prev: [w.genesis.id] }],
    ['a changed field of the item', { ...w.moved, object: { ...(w.moved.object as Obj), startTime: '2027-01-01T09:00:00Z' } }],
    ['a proof by someone else', { ...w.leave, proof: await proofBy(w.alice, w.leave, T) as any }],
  ]
  for (const [name, doc] of changed) {
    const theirs = await verifyPortableObjectProof(doc)
    const mine = await check(doc)
    expect([name, theirs.verified, mine.ok]).toEqual([name, false, false])
  }
  // The term `prev` is not one of Activity Streams. It is protected all the same: eddsa-jcs-2022 signs the JSON as given.
})

test('one entry signed by two members is not a portable object for Fedify: every proof must be by the DID of the id', async () => {
  const w = await two()
  const both = { ...w.genesis, proof: [w.genesis.proof, await proofBy(w.bob, w.genesis, T)] }
  const r = await verifyPortableObjectProof(both as any)
  expect(r).toMatchObject({ verified: false, reason: { type: 'verificationMethodMismatch', proofIndex: 1 } })
  // two proofs by the same DID pass there; the bench takes exactly one proof (FEP-8b32: "SHOULD NOT contain more than one")
  const twice = { ...w.genesis, proof: [w.genesis.proof, w.genesis.proof] }
  expect((await verifyPortableObjectProof(twice as any)).verified).toBe(true)
  expect((await check(twice)).ok).toBe(false)
})

test('Fedify reads an entry as the activity it is: type, actor, object and context; what it writes back is not the signed JSON', async () => {
  const w = await two()
  const a: any = await ASObject.fromJsonLd(w.addBob)
  const plain = (u: URL | null): string | null => u === null ? null : decodeURIComponent(u.href).replace(/^ap\+ef61:/, 'ap:')
  expect(a.constructor.name).toBe('Accept')
  expect(plain(a.id)).toBe(w.addBob.id)
  expect(plain(a.actorId)).toBe(actorOf(w.bob))
  expect(plain(a.objectId)).toBe((w.addBob.object as Obj).id)
  const l: any = await ASObject.fromJsonLd(w.leave)
  expect(l.constructor.name).toBe('Leave'); expect(plain(l.objectId)).toBe(w.genesis.id)
  // Written back, the entry keeps `prev` (the inline context declares it), but every 'ap' id comes out under the
  // scheme `ap+ef61`. FEP-ef61 calls the two schemes equivalent; the bytes are not, so the proof no longer fits
  // the document: an entry travels as the JSON it was signed as.
  const back = await a.toJsonLd() as Obj
  expect((back.prev as string[]).map((x) => x.replace(/^ap\+ef61:/, 'ap:'))).toEqual(w.addBob.prev)
  expect(String(back.id).startsWith('ap+ef61://did:key:')).toBe(true)
  expect(await verifyPortableObjectProof(back)).toMatchObject({ verified: false, reason: { type: 'invalidProof' } })
  expect((await check(back)).ok).toBe(false)
  expect(asked).toEqual([])
})
