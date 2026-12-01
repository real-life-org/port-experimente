import { createHash } from 'node:crypto'
import { expect, test } from 'vitest'
import { edFromSeed, type KeyPair } from 'rltp-lib'
import { signerFromExternalKey, type DIDLog } from '@interop/did-method-webvh'
import { createDID } from '@interop/did-method-webvh/vh'
import { platformSubtle } from 'rltp-lib'
import { didOf, found, propose, resolve, viewProblem, Witness, type Proofs, type Resolved, type View } from '../src/lab/gruppenlog-as2/sichten'

// The view chain of a group as a did:vh, with the members as witnesses of
// the log (@interop/did-method-webvh 5.22.0, /vh). What a service that only
// resolves the DID gets to see, and where that differs from Access 7.3.

const keyOf = (label: string): Promise<KeyPair> => edFromSeed(new Uint8Array(createHash('sha256').update(`gruppenlog-as2 test key: ${label}`).digest()))
const at = (day: number): string => new Date(Date.parse('2026-11-01T10:00:00Z') + day * 86_400_000).toISOString().replace(/\.\d{3}Z$/, 'Z')
const seen = async (log: DIDLog, proofs: Proofs): Promise<Resolved> => { const r = await resolve(log, proofs); if ('error' in r) throw new Error(r.error); return r }

/** Alice founds alone (m = 1), admits Bob and raises the quorum to 2, then Carol comes in: three views, three members, m = 2. */
async function three () {
  const [a, b, c, d] = await Promise.all(['alice', 'bob', 'carol', 'dave'].map(keyOf)) as [KeyPair, KeyPair, KeyPair, KeyPair]
  const [A, B, C, D] = [a, b, c, d].map(didOf) as [string, string, string, string]
  const w = { a: new Witness(a), b: new Witness(b), c: new Witness(c), d: new Witness(d) }
  const sign = async (who: Witness, cand: DIDLog, proofs: Proofs) => { const r = await who.sign(cand, proofs); if (!r.ok) throw new Error(r.reason); return r.proof }
  const proofs: Proofs = []
  const v1 = await found(a, { members: [A], m: 1 }, at(0))
  proofs.push(await sign(w.a, v1, proofs)); await w.a.accept(v1, proofs)
  const v2 = await propose(v1, a, { members: [A, B], m: 2 }, at(1), proofs)
  proofs.push(await sign(w.a, v2, proofs))
  for (const x of [w.a, w.b]) expect(await x.accept(v2, proofs)).toBe(true)
  const v3 = await propose(v2, b, { members: [A, B, C], m: 2 }, at(2), proofs)
  proofs.push(await sign(w.a, v3, proofs), await sign(w.b, v3, proofs))
  for (const x of [w.a, w.b, w.c]) expect(await x.accept(v3, proofs)).toBe(true)
  return { a, b, c, d, A, B, C, D, w, sign, proofs, v1, v2, v3 }
}

test('a chain of views resolves as the DID of the group: the document lists the members, the threshold is the quorum', async () => {
  const t = await three()
  const r = await seen(t.v3, t.proofs)
  expect(r.did).toMatch(/^did:vh:Qm/)
  expect(r).toMatchObject({ version: 3, members: [t.A, t.B, t.C].sort(), m: 2, warnings: [] })
  // every earlier view is still what the same log gives for its prefix
  expect(await seen(t.v1, t.proofs)).toMatchObject({ version: 1, members: [t.A], m: 1 })
  expect(await seen(t.v2, t.proofs)).toMatchObject({ version: 2, members: [t.A, t.B].sort(), m: 2 })
})

test('signatures arrive one after another: the view counts when the quorum is complete, and until then the service sees the view before', async () => {
  const t = await three()
  // Carol proposes Dave's admission while Alice and Bob are away
  const v4 = await propose(t.v3, t.c, { members: [t.A, t.B, t.C, t.D], m: 2 }, at(3), t.proofs)
  expect(await seen(v4, t.proofs)).toMatchObject({ version: 3, warnings: ['invalid-entries'] })
  // Carol signs her own proposal: one of two
  const p1 = await t.sign(t.w.c, v4, t.proofs)
  expect(await seen(v4, [...t.proofs, p1])).toMatchObject({ version: 3, members: [t.A, t.B, t.C].sort() })
  // days later Bob is back and signs: the view counts, with nothing redone
  const p2 = await t.sign(t.w.b, v4, t.proofs)
  expect(await seen(v4, [...t.proofs, p1, p2])).toMatchObject({ version: 4, members: [t.A, t.B, t.C, t.D].sort(), warnings: [] })
  // the same signature twice is one approval
  expect(await seen(v4, [...t.proofs, p1, p1])).toMatchObject({ version: 3 })
})

test('who may sign: the witnesses of the view before, and nobody else', async () => {
  const t = await three()
  const v4 = await propose(t.v3, t.a, { members: [t.A, t.B, t.C, t.D], m: 2 }, at(3), t.proofs)
  // Dave is in the new view only: the bench witness refuses, and a proof of his made anyway counts for nothing
  await t.w.d.accept(t.v3, t.proofs)
  expect(await t.w.d.sign(v4, t.proofs)).toEqual({ ok: false, reason: 'not a witness of this entry' })
  // an entry written by a key that is no member's is no entry
  await expect(propose(t.v3, t.d, { members: [t.A, t.D], m: 1 }, at(3), t.proofs)).rejects.toThrow()
  // a witness does not sign an entry the library does not verify: here, one whose document was changed after it was written
  const broken = structuredClone(v4); (broken[3] as any).state.assertionMethod = []
  const r = await t.w.c.sign(broken, t.proofs)
  expect(r.ok).toBe(false); expect(!r.ok && r.reason).toMatch(/^the candidate does not verify: /)
  // a witness signs only the accepted log plus one entry
  const v5 = await propose(v4, t.a, { members: [t.A, t.B, t.C, t.D], m: 3 }, at(4), [...t.proofs, await t.sign(t.w.a, v4, t.proofs), await t.sign(t.w.b, v4, t.proofs)])
  expect(await t.w.c.sign(v5, t.proofs)).toEqual({ ok: false, reason: 'not the accepted log plus one entry' })
})

test('where the VH log is wider than Access 7.3: whoever a view removes may sign it', async () => {
  const t = await three()
  // the view without Bob is signed by Bob himself and by Carol
  const next: View = { members: [t.A, t.C], m: 2 }
  const v4 = await propose(t.v3, t.c, next, at(3), t.proofs)
  const proofs = [...t.proofs, await t.sign(t.w.b, v4, t.proofs), await t.sign(t.w.c, v4, t.proofs)]
  expect(await seen(v4, proofs)).toMatchObject({ version: 4, members: [t.A, t.C].sort() })
  // Access 7.3 (RLTP-ACC-7180): the signers are listed in the previous view and in the new one
  const prev: View = { members: [t.A, t.B, t.C], m: 2 }
  expect(viewProblem(prev, next, [t.B, t.C])).toBe('a signer is not listed in both views')
  expect(viewProblem(prev, next, [t.A, t.C])).toBeNull()
  // and a view may not shrink below the quorum it must satisfy (7190); the VH log has no such rule
  expect(viewProblem(prev, { members: [t.A], m: 1 }, [t.A])).toBe('the view lists fewer identities than the quorum it must satisfy')
  // the log format takes such a view when two witnesses of the old view sign it, one of them the member it drops
  const u = await three()
  const alone = await propose(u.v3, u.a, { members: [u.A], m: 1 }, at(3), u.proofs)
  expect(await seen(alone, [...u.proofs, await u.sign(u.w.a, alone, u.proofs), await u.sign(u.w.b, alone, u.proofs)])).toMatchObject({ version: 4, members: [u.A], m: 1 })
})

test('two proposals on the same view: with a quorum of more than half at most one counts; a witness signs one of them', async () => {
  const t = await three()
  // Alice proposes to admit Dave, Bob at the same time proposes to remove Carol; each signs their own
  const x = await propose(t.v3, t.a, { members: [t.A, t.B, t.C, t.D], m: 2 }, at(3), t.proofs)
  const y = await propose(t.v3, t.b, { members: [t.A, t.B], m: 2 }, at(3), t.proofs)
  const px = [await t.sign(t.w.a, x, t.proofs)], py = [await t.sign(t.w.b, y, t.proofs)]
  // neither counts yet: the chain stands at view 3 for every reader
  expect(await seen(x, [...t.proofs, ...px])).toMatchObject({ version: 3 })
  expect(await seen(y, [...t.proofs, ...py])).toMatchObject({ version: 3 })
  // each proposer refuses the other's entry, having signed their own on the same view
  expect(await t.w.a.sign(y, t.proofs)).toEqual({ ok: false, reason: 'already signed another entry on this predecessor' })
  expect(await t.w.b.sign(x, t.proofs)).toEqual({ ok: false, reason: 'already signed another entry on this predecessor' })
  // Carol comes back and signs the first she sees; that one counts, the other never will
  px.push(await t.sign(t.w.c, x, t.proofs))
  expect(await t.w.c.sign(y, t.proofs)).toEqual({ ok: false, reason: 'already signed another entry on this predecessor' })
  expect(await seen(x, [...t.proofs, ...px])).toMatchObject({ version: 4, members: [t.A, t.B, t.C, t.D].sort() })
  expect(await seen(y, [...t.proofs, ...py])).toMatchObject({ version: 3 })
})

test('with a quorum of one, two members can each write a view on the same predecessor, and each log resolves on its own', async () => {
  const [a, b] = await Promise.all(['alice', 'bob'].map(keyOf)) as [KeyPair, KeyPair]
  const [A, B] = [didOf(a), didOf(b)]
  const wa = new Witness(a), wb = new Witness(b)
  const take = async (w: Witness, cand: DIDLog, p: Proofs) => { const r = await w.sign(cand, p); if (!r.ok) throw new Error(r.reason); return r.proof }
  const proofs: Proofs = []
  const v1 = await found(a, { members: [A], m: 1 }, at(0)); proofs.push(await take(wa, v1, proofs)); await wa.accept(v1, proofs)
  const v2 = await propose(v1, a, { members: [A, B], m: 1 }, at(1), proofs); proofs.push(await take(wa, v2, proofs))
  await wa.accept(v2, proofs); await wb.accept(v2, proofs)
  const [C, D] = await Promise.all(['carol', 'dave'].map(async (l) => didOf(await keyOf(l)))) as [string, string]
  const x = await propose(v2, a, { members: [A, B, C], m: 1 }, at(2), proofs)
  const y = await propose(v2, b, { members: [A, B, D], m: 1 }, at(2), proofs)
  const rx = await seen(x, [...proofs, await take(wa, x, proofs)])
  const ry = await seen(y, [...proofs, await take(wb, y, proofs)])
  // one DID, one version number, two documents: a reader who holds only one log cannot tell
  expect(rx.did).toBe(ry.did)
  expect([rx.version, ry.version]).toEqual([3, 3])
  expect(rx.members).not.toEqual(ry.members)
  expect(rx.warnings).toEqual([]); expect(ry.warnings).toEqual([])
})

test('a witness accepts one history: of two valid successors arriving at the same time, one is accepted', async () => {
  for (let round = 0; round < 4; round++) {
    const t = await three()
    // two valid fourth views on the third, each with a full quorum made by fresh witnesses (the equivocation of a quorum of two out of three)
    const fresh = async (k: KeyPair) => { const w = new Witness(k); await w.accept(t.v3, t.proofs); return w }
    const x = await propose(t.v3, t.a, { members: [t.A, t.B, t.C, t.D], m: 2 }, at(3), t.proofs)
    const y = await propose(t.v3, t.b, { members: [t.A, t.B], m: 2 }, at(3), t.proofs)
    const px = [...t.proofs, await t.sign(await fresh(t.a), x, t.proofs), await t.sign(await fresh(t.c), x, t.proofs)]
    const py = [...t.proofs, await t.sign(await fresh(t.b), y, t.proofs), await t.sign(await fresh(t.c), y, t.proofs)]
    const w = await fresh(t.d)
    const got = await Promise.all(round % 2 ? [w.accept(x, px), w.accept(y, py)] : [w.accept(y, py), w.accept(x, px)])
    expect(got.filter(Boolean)).toHaveLength(1)
    // and one after the other, in either order: the second is refused
    const v = await fresh(t.d)
    expect([await v.accept(x, px), await v.accept(y, py)]).toEqual([true, false])
    // what was accepted is what the witness goes on from: it signs a successor of that one only
    const kept = got[round % 2 ? 0 : 1] ? x : y, other = kept === x ? y : x
    const next = await propose(other, t.a, { members: [t.A, t.B], m: 2 }, at(4), other === x ? px : py).catch(() => null)
    if (next) expect((await w.sign(next, other === x ? px : py)).ok).toBe(false)
  }
}, 60_000)

test('while a witness signs, its accepted history can move on; the signature is then refused, not given for a stale predecessor', async () => {
  // Which of the two calls finishes first is the runtime's matter. The order is recorded, and judged afterwards:
  // a signature decided after the other history was accepted must be a refusal.
  let acceptedFirst = 0
  for (let round = 0; round < 12 && acceptedFirst < 2; round++) {
    const t = await three()
    const v4 = await propose(t.v3, t.a, { members: [t.A, t.B, t.C, t.D], m: 2 }, at(3), t.proofs)
    const p4 = [...t.proofs, await t.sign(t.w.a, v4, t.proofs), await t.sign(t.w.b, v4, t.proofs)]
    const other = await propose(t.v3, t.b, { members: [t.A, t.B], m: 2 }, at(3), t.proofs)
    const order: string[] = []
    // Carol is asked to sign `other` while she takes v4 as accepted
    const [signed, accepted] = await Promise.all([
      t.w.c.sign(other, t.proofs).then((r) => { order.push('sign'); return r }),
      t.w.c.accept(v4, p4).then((r) => { order.push('accept'); return r }),
    ])
    expect(accepted).toBe(true)
    if (order[0] === 'accept') { acceptedFirst++; expect(signed).toEqual({ ok: false, reason: 'the accepted log changed while signing' }) }
    else expect(signed.ok).toBe(true)
  }
  expect(acceptedFirst).toBeGreaterThan(0)   // the case was seen, else this test held nothing
}, 60_000)

test('nothing a witness is handed makes it throw', async () => {
  const t = await three()
  const junk: unknown[] = [undefined, null, 0, 'x', {}, [null], [{}], [{ versionId: 1 }], [...t.v3, null], [...t.v3, {}], [...t.v3, { versionId: 'x', parameters: null, state: null }]]
  for (const j of junk) {
    expect(await t.w.a.accept(j as any, t.proofs)).toBe(false)
    expect((await t.w.a.sign(j as any, t.proofs)).ok).toBe(false)
    expect(await t.w.a.accept(t.v3, j as any)).toBe(false)
    expect((await t.w.a.sign(t.v3, j as any)).ok).toBe(false)
    // nor the reader of the DID
    expect('error' in await resolve(j as any, t.proofs)).toBe(true)
  }
})

test('a view names a set of identities: a member listed twice is one member, in the document, the witness list and the quorum', async () => {
  const [a, b] = await Promise.all(['alice', 'bob'].map(keyOf)) as [KeyPair, KeyPair]
  const [A, B] = [didOf(a), didOf(b)]
  const prev: View = { members: [A, B], m: 2 }
  // three listed, two distinct: a quorum of three cannot be met, by the rule of Access and by the writer
  expect(viewProblem(prev, { members: [A, A, B], m: 3 }, [A, B])).toBe('m is not from 1 to the number of identities')
  expect(viewProblem(prev, { members: [A, A, B], m: 2 }, [A, B])).toBeNull()
  // a previous view listed twice has one identity: one signer cannot stand for a quorum of two
  expect(viewProblem({ members: [A, A], m: 2 }, { members: [A, B], m: 1 }, [A])).not.toBeNull()
  // a signer named twice is one signer
  expect(viewProblem(prev, { members: [A, B], m: 2 }, [A, A])).toBe('fewer signers than the quorum of the previous view')
  await expect(found(a, { members: [A, A], m: 2 }, at(0))).rejects.toThrow(/m is not from 1 to the number of identities/)
  for (const bad of [{ members: [], m: 1 }, { members: [A], m: 0 }, { members: [A], m: 1.5 }, { members: ['did:key:x'], m: 1 }, { members: [A, 7], m: 1 }] as any[]) {
    await expect(found(a, bad, at(0))).rejects.toThrow()
    expect(viewProblem(prev, bad, [A, B])).not.toBeNull()
  }
  // listed twice, written once
  const w = new Witness(a)
  const v1 = await found(a, { members: [A, A], m: 1 }, at(0))
  const p = await w.sign(v1, []); if (!p.ok) throw new Error(p.reason)
  expect(await seen(v1, [p.proof])).toMatchObject({ members: [A], m: 1 })
})

test('a first entry whose witness list is not a list of witnesses is refused by a witness, not thrown at', async () => {
  const [a] = await Promise.all(['alice'].map(keyOf)) as [KeyPair]
  const lists: unknown[] = [undefined, null, 1, 'x', {}, { witnesses: {} }, { witnesses: null }, { witnesses: [null] }, { witnesses: [1] }, { witnesses: [{}] }, { witnesses: [{ id: 1 }] }, { threshold: 1, witnesses: 'x' }]
  for (const witness of lists) {
    const r = await new Witness(a).sign([{ versionId: '1-invalid', parameters: { witness }, state: {} }] as any, [])
    expect(r).toEqual({ ok: false, reason: 'not a witness of this entry' })
  }
})

test('a did:vh that is not a view chain is not read as a group', async () => {
  const a = await keyOf('alice')
  const mk = didOf(a).slice(8)
  const signer = signerFromExternalKey({ publicKeyMultibase: mk, sign: async ({ data }) => new Uint8Array(await platformSubtle().sign('Ed25519', a.priv, data as BufferSource)) })
  // an ordinary did:vh of a person: one key for authentication, no witnesses
  const person = await createDID({ signer, updateKeys: [mk], verificationMethods: [{ type: 'Multikey', publicKeyMultibase: mk, purpose: 'authentication' } as any], created: at(0) })
  expect(await resolve(person.log, [])).toEqual({ error: 'the document does not list members' })
})
