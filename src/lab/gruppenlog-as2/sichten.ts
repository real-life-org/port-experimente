// The view chain of a group (Access 7.3) written as a VH log, that is, as a
// did:vh of the group: each view is one log entry whose DID document lists
// the keys of the current members, and the members are the witnesses of the
// log. Written and resolved with @interop/did-method-webvh (its /vh
// subpath); nothing here verifies a log itself.
//
// Mapping:
//   view.identities  -> `assertionMethod` of the DID document (the member's did:key, by reference)
//                       and `updateKeys` (any member may write the next entry)
//   view.m           -> `witness.threshold`, view.identities -> `witness.witnesses`
//   seq, prevView    -> the version number and the hash chain of the log
//   sigs             -> the witness proofs of the entry
// The log decides nothing: which view comes next is the group log's matter.
import { anchorOfEd, platformSubtle, type KeyPair } from 'rltp-lib'
import { createWitnessProof, signerFromExternalKey, WitnessThresholdError, type DIDLog, type WitnessProofFileEntry } from '@interop/did-method-webvh'
import { createDID, resolveDID, resolveDIDFromLog, updateDID } from '@interop/did-method-webvh/vh'

export interface View { members: string[], m: number }
export type Proofs = WitnessProofFileEntry[]

const did = (k: KeyPair): string => anchorOfEd(k.pubRaw)
const mk = (d: string): string => d.slice(8)
const signer = (k: KeyPair) => signerFromExternalKey({
  publicKeyMultibase: mk(did(k)),
  sign: async ({ data }) => new Uint8Array(await platformSubtle().sign('Ed25519', k.priv, data as BufferSource)),
})
const sorted = (xs: string[]): string[] => [...new Set(xs)].sort()
const documentOf = (id: string, v: View) => ({
  '@context': ['https://www.w3.org/ns/did/v1', 'https://w3id.org/security/multikey/v1'],
  id,
  assertionMethod: sorted(v.members).map((d) => `${d}#${mk(d)}`),
})
const parametersOf = (v: View) => ({
  updateKeys: sorted(v.members).map(mk),
  witness: { threshold: v.m, witnesses: sorted(v.members).map((id) => ({ id })) },
})

/** The first view: written by the founder. It needs the founder's own witness proof before it resolves. */
export async function found (founder: KeyPair, v: View, time: string): Promise<DIDLog> {
  return (await createDID({ signer: signer(founder), ...parametersOf(v), didDocument: documentOf('{DID}', v) as any, created: time })).log
}
/** Propose the next view: one member writes the entry. It counts once enough witnesses of the view before it have signed. */
export async function propose (log: DIDLog, by: KeyPair, v: View, time: string, proofs: Proofs): Promise<DIDLog> {
  const id = log[0]!.state.id as string
  return (await updateDID({ log, signer: signer(by), ...parametersOf(v), didDocument: documentOf(id, v) as any, updated: time, witnessProofs: proofs })).log
}
/**
 * A member as witness of the group's log. It holds the log it has accepted
 * and signs a proposed next entry when all of this holds:
 *   - the candidate is the accepted log plus exactly one entry;
 *   - the member is in the witness list that governs that entry (the list
 *     of the entry before it; for the first entry, its own);
 *   - the library verifies the candidate, apart from the threshold of the
 *     new entry, which is what the signature is for;
 *   - the member has not signed another entry on the same predecessor.
 * The library's own `signWitnessProofEntry` refuses a did:vh log in 5.22.0
 * ("'did:vh:1.0' is not a supported method version"), so the check is built
 * here from `resolveDIDFromLog` and `createWitnessProof`.
 */
export class Witness {
  #key: KeyPair
  #accepted: DIDLog = []
  #signed = new Map<string, string>()   // predecessor versionId ('' for the first entry) -> the versionId signed on it
  constructor (key: KeyPair) { this.#key = key }

  /**
   * Take a log as accepted: it must verify with the proofs given, and it must
   * continue what is accepted. The two histories are compared and the new one
   * taken over in one step, after the verification has finished: of two valid
   * logs that part ways, whichever is accepted first stays.
   */
  async accept (log: DIDLog, proofs: Proofs): Promise<boolean> {
    if (!isLog(log) || !Array.isArray(proofs)) return false
    const copy = structuredClone(log)
    try { await resolveDIDFromLog(structuredClone(copy), { witnessProofs: structuredClone(proofs) }) } catch { return false }
    const held = this.#accepted
    for (let i = 0; i < Math.min(held.length, copy.length); i++) if (held[i]!.versionId !== copy[i]!.versionId) return false
    if (copy.length > held.length) this.#accepted = copy
    return true
  }

  async sign (candidate: DIDLog, proofs: Proofs): Promise<{ ok: true, proof: WitnessProofFileEntry } | { ok: false, reason: string }> {
    if (!isLog(candidate) || !Array.isArray(proofs)) return { ok: false, reason: 'not a log with its proofs' }
    const cand = structuredClone(candidate)
    // the accepted log this decision is about; if another is accepted while this call waits, the call ends without a signature
    const accepted = this.#accepted
    const tip = accepted.length
    if (cand.length !== tip + 1 || accepted.some((e, i) => cand[i]!.versionId !== e.versionId)) return { ok: false, reason: 'not the accepted log plus one entry' }
    const entry = cand[tip]!
    const governing = (tip === 0 ? entry : [...accepted].reverse().find((e) => 'witness' in (e.parameters as object)))?.parameters as { witness?: { witnesses?: Array<{ id: string }> } } | undefined
    const me = did(this.#key)
    if (!governing?.witness?.witnesses?.some((w) => w.id === me)) return { ok: false, reason: 'not a witness of this entry' }
    try { await resolveDIDFromLog(structuredClone(cand), { witnessProofs: structuredClone(proofs) }) } catch (e) {
      if (!(e instanceof WitnessThresholdError) || e.versionNumber !== cand.length) return { ok: false, reason: `the candidate does not verify: ${(e as Error).message}` }
    }
    const made = await createWitnessProof(async (document, template) => ({ proof: await signer(this.#key).sign({ document: document as any, proof: template as any }) }), entry.versionId, `${me}#${mk(me)}`)
    // decided and recorded in one step, after the last await: still the same accepted log, and one signature per predecessor
    if (this.#accepted !== accepted) return { ok: false, reason: 'the accepted log changed while signing' }
    const prev = tip === 0 ? '' : accepted[tip - 1]!.versionId
    const before = this.#signed.get(prev)
    if (before !== undefined && before !== entry.versionId) return { ok: false, reason: 'already signed another entry on this predecessor' }
    this.#signed.set(prev, entry.versionId)
    return { ok: true, proof: { versionId: entry.versionId, proof: [made] } }
  }
}

/** A list of entries as far as a witness reads them itself: objects with a `versionId` string, `parameters` and `state`. */
const isLog = (x: unknown): x is DIDLog => Array.isArray(x) && x.every((e) =>
  typeof e === 'object' && e !== null && typeof (e as any).versionId === 'string' &&
  typeof (e as any).parameters === 'object' && (e as any).parameters !== null && typeof (e as any).state === 'object' && (e as any).state !== null)

export interface Resolved { did: string, version: number, members: string[], m: number, warnings: string[] }
/** What a service sees: the group's DID resolved from the log and the witness proofs it was given. */
export async function resolve (log: DIDLog, proofs: Proofs): Promise<Resolved | { error: string }> {
  if (!isLog(log) || log.length === 0 || typeof log[0]!.state.id !== 'string' || !Array.isArray(proofs)) return { error: 'not a log with its proofs' }
  const id = log[0]!.state.id as string
  const r = await resolveDID(id, { didLog: log.map((e) => JSON.stringify(e)).join('\n') + '\n', didWitness: proofs, network: 'none' })
  const meta = r.didResolutionMetadata as any
  if (meta.error !== undefined || !r.didDocument) return { error: `${meta.error}: ${meta.problemDetails?.detail ?? meta.message ?? ''}` }
  const doc = r.didDocument as any
  const md = r.didDocumentMetadata as any
  return {
    did: id,
    version: Number(String(md.versionId).split('-')[0]),
    members: (doc.assertionMethod as string[]).map((x) => x.split('#')[0] as string).sort(),
    m: md.witness?.threshold ?? 0,
    warnings: (meta.warnings ?? []).map((w: any) => w.code),
  }
}

/**
 * The rule of Access 7.3 for who signs a view (RLTP-ACC-7180, 7190): `m` of
 * the previous view, each signer listed in the previous and in the new view,
 * and the new view not smaller than the quorum it must satisfy. Null, or the
 * reason. This is the rule the VH log is compared with.
 */
export function viewProblem (prev: View, next: View, signers: string[]): string | null {
  const s = sorted(signers)
  if (next.m < 1 || next.m > next.members.length) return 'm is not from 1 to the number of identities'
  if (next.members.length < prev.m) return 'the view lists fewer identities than the quorum it must satisfy'
  const both = s.filter((x) => prev.members.includes(x) && next.members.includes(x))
  if (both.length !== s.length) return 'a signer is not listed in both views'
  return both.length >= prev.m ? null : 'fewer signers than the quorum of the previous view'
}
export const didOf = did
