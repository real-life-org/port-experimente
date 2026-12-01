import { expect, test } from 'vitest'
import { platformSubtle, type KeyPair } from 'rltp-lib'
import { createDID as createWebvh, deactivateDID as deactivateWebvh, deriveNextKeyHash, resolveDIDFromLog as resolveWebvhFromLog, signerFromExternalKey, updateDID as updateWebvh, type DIDLog } from '@interop/did-method-webvh'
import { createDID as createVh, deactivateDID as deactivateVh, resolveDID as resolveVh, updateDID as updateVh } from '@interop/did-method-webvh/vh'
import { deactivate, fromJsonl, multikey, toJsonl, verify, type Entry, type Profile } from '../src/lab/kennung-log/log'
import { scidVh, vh, webvh } from '../src/lab/kennung-log/profiles'
import { at, change, genesis, keyOf, tampered, threeEntries } from '../src/lab/kennung-log/scenarios'

// The cross-check against a second foreign implementation:
// @interop/did-method-webvh (Interop Alliance), pinned in package.json. It
// implements did:webvh 1.0 and, on its /vh subpath, the did:vh editor's
// draft. Everything here runs from memory: the did:vh resolver takes the log
// as `didLog`, the did:webvh one through `resolveDIDFromLog`.

const NOW = new Date()   // the library checks versionTime against the real clock; all test times are in the past
const mk = (k: KeyPair): string => multikey(k.pubRaw)
const signer = (k: KeyPair) => signerFromExternalKey({
  publicKeyMultibase: mk(k),
  sign: async ({ data }) => new Uint8Array(await platformSubtle().sign('Ed25519', k.priv, data as BufferSource)),
})
/** As a log travels: JSON Lines (the library's objects may carry `undefined` members, which JSON drops). */
const wire = (log: DIDLog): Entry[] => fromJsonl(log.map((e) => JSON.stringify(e)).join('\n')) as Entry[]

/** Resolve a did:vh log with the library, from memory, without a network. */
const vhResolve = (log: Entry[], o: { versionId?: string } = {}) =>
  resolveVh(log[0]!.state.id as string, { didLog: toJsonl(log), network: 'none', ...o })
/** Resolve a did:webvh log with the library, from memory: the head's versionId, or the reason it throws with. */
const webvhResolve = async (log: Entry[]): Promise<{ versionId?: string, deactivated?: boolean, doc?: unknown, error?: string }> => {
  try { const r = await resolveWebvhFromLog(structuredClone(log) as unknown as DIDLog); return { versionId: r.meta.versionId, deactivated: r.meta.deactivated, doc: r.doc } } catch (e) { return { error: (e as Error).message } }
}

test('a did:vh log written by log.ts resolves with the library, every version', async () => {
  const log = await threeEntries(vh)
  const head = log[2] as Entry
  const r = await vhResolve(log)
  expect(r.didResolutionMetadata.error).toBeUndefined()
  expect((r.didResolutionMetadata as any).warnings).toBeUndefined()
  expect(r.didDocumentMetadata.versionId).toBe(head.versionId)
  expect(r.didDocument).toEqual(head.state)
  for (const e of log) expect((await vhResolve(log, { versionId: e.versionId })).didDocumentMetadata.versionId).toBe(e.versionId)
})

test('a did:webvh log written by log.ts resolves with the library', async () => {
  for (const host of ['example.com', 'example.com%3A8443:dids:alice']) {
    const log = await threeEntries(webvh(host))
    const r = await webvhResolve(log)
    expect(r.error).toBeUndefined()
    expect(r.versionId).toBe(log[2]!.versionId)
  }
})

test('a log deactivated by log.ts is deactivated for the library, under did:vh and did:webvh', async () => {
  for (const profile of [vh, webvh('example.com')]) {
    const o2 = await change(await genesis(profile), 'owner', 1, 1)
    const log = await deactivate(o2.log, { signer: o2.next, time: at(2) })
    if (profile === vh) {
      const r = await vhResolve(log)
      expect(r.didResolutionMetadata.error).toBeUndefined()
      expect(r.didDocumentMetadata.deactivated).toBe(true)
      expect(r.didDocumentMetadata.versionId).toBe(log[3]!.versionId)
    } else {
      expect(await webvhResolve(log)).toMatchObject({ versionId: log[3]!.versionId, deactivated: true })
    }
  }
})

test('logs written by the library (pre-rotation, two key changes, deactivation) verify with log.ts, under did:vh and did:webvh', async () => {
  const [u0, u1, u2, a0, a1, a2] = await Promise.all(['u0', 'u1', 'u2', 'a0', 'a1', 'a2'].map((l) => keyOf(`did-method-webvh ${l}`))) as [KeyPair, KeyPair, KeyPair, KeyPair, KeyPair, KeyPair]
  const doc = (k: KeyPair) => ({
    '@context': ['https://www.w3.org/ns/did/v1', 'https://w3id.org/security/multikey/v1'],
    id: '{DID}',
    verificationMethod: [{ id: '{DID}#key-1', type: 'Multikey', controller: '{DID}', publicKeyMultibase: mk(k) }],
    authentication: ['{DID}#key-1'],
  })
  const flows: Array<[string, Profile, { create: typeof createVh, update: typeof updateVh, deactivate: typeof deactivateVh }, object]> = [
    ['did:vh', vh, { create: createVh, update: updateVh, deactivate: deactivateVh }, {}],
    ['did:webvh', webvh('example.com'), { create: createWebvh as any, update: updateWebvh as any, deactivate: deactivateWebvh as any }, { address: 'example.com' }],
  ]
  for (const [, profile, api, extra] of flows) {
    const created = await api.create({ ...extra, signer: signer(u0), updateKeys: [mk(u0)], nextKeyHashes: [await deriveNextKeyHash(mk(u1))], didDocument: doc(a0) as any, created: at(0) } as any)
    const did = created.did
    const withDid = (k: KeyPair) => JSON.parse(JSON.stringify(doc(k)).replaceAll('{DID}', did))
    const v2 = await api.update({ log: created.log, signer: signer(u1), updateKeys: [mk(u1)], nextKeyHashes: [await deriveNextKeyHash(mk(u2))], didDocument: withDid(a1), updated: at(1) })
    const v3 = await api.update({ log: v2.log, signer: signer(u2), updateKeys: [mk(u2)], nextKeyHashes: [], didDocument: withDid(a2), updated: at(2) })
    const v4 = await api.deactivate({ log: v3.log, signer: signer(u2) })
    for (const log of [created.log, v2.log, v3.log, v4.log].map(wire)) {
      const r = await verify(log, { profile, now: NOW, did })
      expect(r.ok ? r.head.versionId : r).toBe(log[log.length - 1]!.versionId)
    }
    const r = await verify(wire(v4.log), { profile, now: NOW })
    expect(r.ok && r.head.deactivated).toBe(true)
    expect(r.ok && r.versions.map((v) => v.versionNumber)).toEqual([1, 2, 3, 4])
  }
})

test('the first entry the library writes by default carries more than log.ts writes, and verifies', async () => {
  const [u0, a0] = await Promise.all([keyOf('did-method-webvh u0'), keyOf('did-method-webvh a0')]) as [KeyPair, KeyPair]
  const created = await createVh({ signer: signer(u0), updateKeys: [mk(u0)], verificationMethods: [{ type: 'Multikey', publicKeyMultibase: mk(a0), purpose: 'authentication' } as any], created: at(0) })
  const first = wire(created.log)[0] as Entry
  // log.ts writes only `method`, `scid`, `updateKeys` (and `nextKeyHashes`), no `controller`, and the method id `#key-1`.
  // The empty `witness` and `watchers` and `deactivated: false` are the defaults, so the two first entries mean the
  // same; their bytes and so their SCIDs differ.
  expect(Object.keys(first.parameters)).toEqual(['method', 'scid', 'updateKeys', 'nextKeyHashes', 'watchers', 'witness', 'deactivated'])
  expect(first.parameters).toMatchObject({ nextKeyHashes: [], watchers: [], witness: {}, deactivated: false })
  expect(Object.keys(first.state)).toEqual(['@context', 'id', 'controller', 'verificationMethod', 'authentication'])
  expect((first.state as any).verificationMethod[0].id).toBe(`${created.did}#${mk(a0).slice(-8)}`)
  const r = await verify([first], { profile: vh, now: NOW, did: created.did })
  expect(r.ok ? r.head.versionId : r).toBe(first.versionId)
})

test('tampered logs: what log.ts and the library each reject', async () => {
  for (const profile of [vh, webvh('example.com')]) {
    const cases = await tampered(profile)
    const disagree: string[] = []
    let both = 0
    for (const c of cases) {
      const mine = await verify(c.log, { profile, now: NOW })
      const last = c.log[c.log.length - 1]!.versionId
      const theyReject = profile === vh
        ? (await vhResolve(c.log, { versionId: last })).didResolutionMetadata.error !== undefined
        : (await webvhResolve(c.log)).error !== undefined
      if (!mine.ok && theyReject) both++
      else disagree.push(`${c.field} (entry ${c.entry}): log.ts ${mine.ok ? 'accepts' : 'rejects'}, the library ${theyReject ? 'rejects' : 'accepts'}`)
    }
    // The same five as with didwebvh-ts (tests/kennung-log-didwebvh-ts.test.ts), under both methods: log.ts takes the
    // prose literally (proof is a list holding one proof; an entry has the five properties); the library accepts a
    // proof set and a bare proof object, and an extra property in the first entry.
    expect({ cases: cases.length, both, disagree }).toEqual({
      cases: 42,
      both: 37,
      disagree: [
        'proof: the proof twice (entry 1): log.ts rejects, the library accepts',
        'proof: the proof twice (entry 2): log.ts rejects, the library accepts',
        'proof: an object, not a list (entry 1): log.ts rejects, the library accepts',
        'proof: an object, not a list (entry 2): log.ts rejects, the library accepts',
        'entry: an extra property (entry 1): log.ts rejects, the library accepts',
      ],
    })
  }
})

test('a did:vh log whose later entry is broken: the library answers the last valid entry with a warning, log.ts refuses the log', async () => {
  const log = structuredClone(await threeEntries(vh)); (log[1] as any).state.authentication = []
  const mine = await verify(log, { profile: vh, now: NOW })
  const theirs = await vhResolve(log)
  // With no version selector the library resolves to the last entry that verifies and names the rest in a warning;
  // asked for the head by versionId it answers invalidDid. log.ts has one answer for the log: invalid at the entry.
  expect(mine).toMatchObject({ ok: false, kind: 'invalid', at: 1 })
  expect(theirs.didResolutionMetadata.error).toBeUndefined()
  expect(theirs.didDocumentMetadata.versionId).toBe(log[0]!.versionId)
  expect((theirs.didResolutionMetadata as any).warnings.map((w: any) => w.code)).toEqual(['invalid-entries'])
  expect((await vhResolve(log, { versionId: log[2]!.versionId })).didResolutionMetadata.error).toBe('invalidDid')
  // The did:webvh entry point for a log in memory throws instead.
  const web = structuredClone(await threeEntries(webvh('example.com'))); (web[1] as any).state.authentication = []
  expect((await webvhResolve(web)).error).toMatch(/^Hash chain broken at /)
})

test('a did:scid:vh:1 log written by log.ts is not a did:vh identifier for the library', async () => {
  const log = (await genesis(scidVh)).log
  const r = await vhResolve(log)
  // No text defines did:scid:vh on the did:vh log; the profile in profiles.ts is an assumption of this bench.
  expect(r.didResolutionMetadata).toMatchObject({ error: 'invalidDid', message: 'did must be a valid did:vh identifier' })
})
