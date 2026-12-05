import { expect, test } from 'vitest'
import { resolveDIDFromLog as resolveWebvhFromLog, type DIDLog } from '@interop/did-method-webvh'
import { resolveDID as resolveVh } from '@interop/did-method-webvh/vh'
import { append, create, keyHash, multikey, toJsonl, verify, type Entry, type Profile } from '../src/lab/kennung-log/log'
import { vh, webvh } from '../src/lab/kennung-log/profiles'
import { at, keyOf, NOW } from '../src/lab/kennung-log/scenarios'

// While pre-rotation is active: who can write an entry after the first
// one? Asked of log.ts and of @interop/did-method-webvh, under did:vh and
// did:webvh. The question behind it: a device that holds no key the log
// committed to (the next key lies with a holder that is not there day to
// day) can write no later entry at all, not even one that changes the
// document only. (The first entry has no predecessor that commits.)

/** The last entry counts for the library: it resolves to that version
 *  without a warning. did:vh resolves a log with a broken later entry to
 *  the last valid one and warns; that is "not taken" here. */
const library = async (p: Profile, log: Entry[]): Promise<'taken' | 'not taken'> => {
  if (p === vh) {
    const r = await resolveVh(log[0]!.state.id as string, { didLog: toJsonl(log), network: 'none' })
    const m = r.didResolutionMetadata as { error?: unknown, warnings?: unknown }
    return !m.error && !m.warnings && r.didDocumentMetadata.versionId === log.at(-1)!.versionId ? 'taken' : 'not taken'
  }
  try { return (await resolveWebvhFromLog(structuredClone(log) as unknown as DIDLog)).meta.versionId === log.at(-1)!.versionId ? 'taken' : 'not taken' } catch { return 'not taken' }
}
const ours = async (p: Profile, log: Entry[]): Promise<'taken' | 'not taken'> => ((await verify(log, { profile: p, now: NOW })).ok ? 'taken' : 'not taken')

test('while pre-rotation is active every later entry is written by a committed key; of two committed keys either writes alone and can leave the other out', async () => {
  for (const p of [vh, webvh('example.com')]) {
    const [u0, u1, u2, d1, d2, a0] = await Promise.all(['u0', 'u1', 'u2', 'd1', 'd2', 'a0'].map((l) => keyOf(`bindung ${l}`))) as [Awaited<ReturnType<typeof keyOf>>, Awaited<ReturnType<typeof keyOf>>, Awaited<ReturnType<typeof keyOf>>, Awaited<ReturnType<typeof keyOf>>, Awaited<ReturnType<typeof keyOf>>, Awaited<ReturnType<typeof keyOf>>]
    const hashes = (...k: Uint8Array[]): Promise<string[]> => Promise.all(k.map((x) => keyHash(multikey(x))))
    const one = await create({ profile: p, updateKey: u0, next: [u1.pubRaw], authKey: a0.pubRaw, time: at(0) })
    const changed = { ...(one[0] as Entry).state, alsoKnownAs: ['urn:example:changed'] }
    const second = async (parameters: Record<string, unknown>, signer: typeof u0): Promise<Entry[]> => append(one, { parameters, state: changed, signer, time: at(1) })
    const two = await create({ profile: p, updateKey: u0, next: [u1.pubRaw, d1.pubRaw], authKey: a0.pubRaw, time: at(0) })
    const first = (two[0] as Entry).state
    // either of two committed keys writes alone and commits to its own next key alone ...
    const byDevice = await append(two, { parameters: { updateKeys: [multikey(d1.pubRaw)], nextKeyHashes: await hashes(d2.pubRaw) }, state: first, signer: d1, time: at(1) })
    const byHolder = await append(two, { parameters: { updateKeys: [multikey(u1.pubRaw)], nextKeyHashes: await hashes(u2.pubRaw) }, state: first, signer: u1, time: at(1) })
    // ... and the one left out cannot write the entry after that, whatever it names
    const leftOut = async (log: Entry[], out: typeof u0, outNext: typeof u0): Promise<Entry[]> => append(log, { parameters: { updateKeys: [multikey(out.pubRaw)], nextKeyHashes: await hashes(outNext.pubRaw) }, state: first, signer: out, time: at(2) })
    const cases: Array<[string, Entry[], 'taken' | 'not taken']> = [
      // the key that wrote the first entry is used up: it can write no second one, whatever it names
      ['the first entry\'s key names itself', await second({ updateKeys: [multikey(u0.pubRaw)], nextKeyHashes: await hashes(u1.pubRaw) }, u0), 'not taken'],
      ['the first entry\'s key names no keys', await second({}, u0), 'not taken'],
      // the committed key writes; a change of the document alone uses the binding up like any other entry
      ['the committed key changes the document and commits to a next key', await second({ updateKeys: [multikey(u1.pubRaw)], nextKeyHashes: await hashes(u2.pubRaw) }, u1), 'taken'],
      // a key may commit to itself again: whoever holds it can write every later entry
      ['the committed key commits to itself again', await second({ updateKeys: [multikey(u1.pubRaw)], nextKeyHashes: await hashes(u1.pubRaw) }, u1), 'taken'],
      // two committed keys are equals, in both directions
      ['the second of two committed keys writes and commits to its own next key alone', byDevice, 'taken'],
      ['the first of two committed keys writes and commits to its own next key alone', byHolder, 'taken'],
      ['after the second wrote alone, the first cannot write', await leftOut(byDevice, u1, u2), 'not taken'],
      ['after the first wrote alone, the second cannot write', await leftOut(byHolder, d1, d2), 'not taken'],
      ['after the second wrote alone, it writes on', await append(byDevice, { parameters: { updateKeys: [multikey(d2.pubRaw)], nextKeyHashes: await hashes(d1.pubRaw) }, state: first, signer: d2, time: at(2) }), 'taken'],
      // ... or carries the other one's commitment on, without holding that key
      ['one of two committed keys writes and carries the other\'s commitment on', await append(two, { parameters: { updateKeys: [multikey(d1.pubRaw)], nextKeyHashes: await hashes(u1.pubRaw, d2.pubRaw) }, state: first, signer: d1, time: at(1) }), 'taken'],
    ]
    for (const [name, log, want] of cases) expect([name, await ours(p, log), await library(p, log)]).toEqual([name, want, want])
  }
})
