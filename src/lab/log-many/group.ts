// Two devices of one member in today's group log (src/lab/log-many/GROUP.md). A member stands in a group with one
// key, and every device of the person derives it. Nothing here models the group log: the entries are written,
// taken in, read and exchanged by the library's own functions (`access` of @real-life/trust-protocol). The bench
// adds what the library has no word for: a device, which is a replica of its own together with the member's key,
// and the reading of whether entries of one member stand beside each other.
import { access, anchorOfEd, cardBody, diSignWith, digestDoc, edFromSeed, inviteCredentialBody, mkOfX, xFromSeed } from 'rltp-context'

const S = globalThis.crypto.subtle
const T = '2026-11-06T10:00:00Z'
const LATER = '2026-11-07T10:00:00Z'
const INVITE = 'https://real-life.org/trust-tasks/spec/membership-invite/0.2'
const ACCEPT = 'https://real-life.org/trust-tasks/spec/membership-accept/0.2'

export type Outcome = 'yes' | 'no' | 'undetermined'
export type Envelope = access.Envelope
export type GroupLog = access.GroupLog

/** a person in the group: the member key, which every device of the person has */
export interface Person { anchor: string, signer: access.EnvelopeSigner, card: (name: string) => Promise<unknown> }

export async function person (seed: number): Promise<Person> {
  const ed = await edFromSeed(Uint8Array.from({ length: 32 }, () => seed))
  const x = await xFromSeed(Uint8Array.from({ length: 32 }, () => seed + 1))
  const anchor = anchorOfEd(ed.pubRaw)
  const sign = async (bytes: Uint8Array): Promise<Uint8Array> => new Uint8Array(await S.sign({ name: 'Ed25519' }, ed.priv, bytes as BufferSource))
  return { anchor, signer: { signer: anchor, sign }, card: (name) => diSignWith(anchor, sign, cardBody({ anchor, keyAgreement: mkOfX(x.pubRaw) } as never, { name }) as never, T, S) }
}

export interface Group { did: string, digest: string, genesis: Envelope, founder: Person }

/** a group as its founder founds it */
export async function found (founder: Person, seed = 0x89): Promise<Group> {
  const key = await edFromSeed(Uint8Array.from({ length: 32 }, () => seed))
  const did = anchorOfEd(key.pubRaw)
  const groupKey = { signer: did, sign: async (b: Uint8Array) => new Uint8Array(await S.sign({ name: 'Ed25519' }, key.priv, b as BufferSource)) }
  const unsigned = await access.genesisUnsigned({ group: did, founder: founder.anchor, card: await founder.card('founder') as never, serviceIdentity: founder.anchor, contentKey: new Uint8Array(32) }, S)
  const genesis = await access.signGenesis(unsigned, groupKey, founder.signer, S)
  return { did, digest: await access.genesisDigestOf(genesis, S), genesis, founder }
}

/** A device: what it holds of the group, and the member whose key it writes with. Two devices of one person are
 *  two of these with the same `who`. `contact` is the name the others know the person by: what an entry from this
 *  device is booked under where it arrives. */
export interface Device { who: Person, contact: string, replica: access.Replica, clock: number }

export const device = (g: Group, who: Person, contact: string): Device => ({ who, contact, replica: { log: access.emptyLog(g.digest, g.genesis), repairs: {} }, clock: 1_000 })
/** a second device that starts from all the first one holds (the library never changes a log in place: each
 *  device goes on from here with replicas of its own) */
export const copyOf = (d: Device): Device => ({ ...d })

export const read = (log: GroupLog): Promise<access.Materialized> => access.materialize(log, S)

/** the invite and the accept of one admission (Membership 3.1, 3.2) */
export async function documents (g: Group, inviter: Person, invitee: Person): Promise<unknown> {
  const threadId = globalThis.crypto.randomUUID()
  const cred = inviteCredentialBody({ issuer: inviter.anchor, invitee: invitee.anchor, group: g.did, genesisDigest: g.digest, card: await inviter.card('inviter'), validFrom: T, validUntil: LATER, taskContext: threadId } as never)
  const invite = await diSignWith(inviter.anchor, inviter.signer.sign, cred as never, T, S)
  const ref = await digestDoc(invite as never, S)
  const accept = await diSignWith(invitee.anchor, invitee.signer.sign, { id: globalThis.crypto.randomUUID(), type: ACCEPT, issuer: invitee.anchor, recipient: inviter.anchor, threadId, issuedAt: T, payload: { accept: { group: g.did, subject: invitee.anchor, ref, card: await invitee.card('invitee'), candidacy: true } } } as never, T, S)
  return { invite: { id: globalThis.crypto.randomUUID(), type: INVITE, issuer: inviter.anchor, recipient: invitee.anchor, threadId, issuedAt: T, payload: { invite } }, accept, welcome: await digestDoc({ welcome: threadId } as never, S) }
}

/** The device writes an operation where it stands (the library's `opUnsigned`: at the heads it holds) and takes
 *  it in itself. What the own replica said to it is returned beside the entry. */
async function writes (d: Device, op: 'member.add' | 'member.leave', body: unknown): Promise<{ entry: Envelope, verdict: access.AdmitVerdict }> {
  const unsigned = access.opUnsigned(d.replica.log, await read(d.replica.log), op, d.who.anchor, body as never)
  const entry = await access.signEnvelope(unsigned, [d.who.signer], S)
  const r = await access.admit(d.replica.log, entry, { source: 'self', now: ++d.clock }, S)
  d.replica = { ...d.replica, log: r.log }
  return { entry, verdict: r.verdict }
}

/** the device admits a person; `docs` where the documents of the admission are given (the other device's) */
export const admits = async (d: Device, g: Group, invitee: Person, docs?: unknown): Promise<{ entry: Envelope, verdict: access.AdmitVerdict }> =>
  writes(d, 'member.add', { subject: invitee.anchor, admission: docs ?? await documents(g, d.who, invitee) })
export const leaves = (d: Device): Promise<{ entry: Envelope, verdict: access.AdmitVerdict }> => writes(d, 'member.leave', {})

/** Entries arrive at a device from a contact, as sent (not as the answer to a request). Returns what the library's
 *  intake says: the verdicts, what was applied, and the parents to ask that contact for. */
export async function arrive (to: Device, from: string, entries: readonly Envelope[]): Promise<access.Intake> {
  const i = await access.intake(to.replica, entries, { source: from, now: ++to.clock }, S)
  to.replica = i.replica
  return i
}

/** The device asks a contact for what it lacks, and one device of that contact answers from what it holds: the
 *  pages of `x-access-sync`, taken in as the library's membership layer does it. With `want`, parents are asked for
 *  by name, and what the last page did not bring is noted as lacking at that contact. `carried`: how many entries
 *  the answer brought; `applied`: which of them the device took in; `pages`: in how many pages. `bound`: the
 *  bytes a page may carry, where the library's own bound is not wanted. */
export async function asks (d: Device, contact: string, answering: GroupLog, want?: readonly string[], bound?: number): Promise<{ applied: string[], carried: number, pages: number }> {
  const applied: string[] = []
  let carried = 0
  let pages = 0
  const have = access.haveOf(await read(d.replica.log))
  let cursor: string | undefined
  for (;;) {
    const page = access.pageOf(answering, { have, ...(want ? { want } : {}), ...(cursor ? { cursor } : {}) }, bound)
    pages++
    const i = await access.intake(d.replica, page.entries, { source: contact, now: ++d.clock, answers: true }, S)
    d.replica = i.replica
    applied.push(...i.applied)
    carried += page.entries.length
    if (page.last) break
    cursor = page.next
  }
  if (want) d.replica = access.noteUnavailable(d.replica, contact, want)
  return { applied, carried, pages }
}

/** is the entry this device holds back kept from being dropped while its request runs (the library's repair reserve) */
export const reserved = (d: Device, held: string): boolean => access.protectedIds(d.replica, d.clock).has(held)

/** what the device would still ask that contact for by name */
export const stillAsks = (d: Device, contact: string): string[] => access.stillWanted(d.replica, contact, d.clock)

/** To which contacts a device passes on what it just accepted from `from`. The edges are the members it invited
 *  or was invited by. */
export const passesOn = async (d: Device, applied: readonly string[], edges: readonly access.Edge[], from: string | null): Promise<string[]> =>
  access.forwards(d.replica.log, await read(d.replica.log), applied, edges, from).map((f) => f.edge.contact).sort()

/** everything before an entry in the accepted set */
function before (log: GroupLog, id: string): Set<string> {
  const seen = new Set<string>()
  const open = [...(log.accepted[id]?.prev ?? [])]
  while (open.length) {
    const p = open.pop()!
    if (seen.has(p) || !Object.hasOwn(log.accepted, p)) continue
    seen.add(p)
    open.push(...log.accepted[p]!.prev)
  }
  return seen
}

/** The pairs of accepted entries of one author of which neither stands before the other. */
export function besideItself (log: GroupLog, author: string): [string, string][] {
  const own = Object.values(log.accepted).filter((e) => e.author === author).map((e) => e.id).sort()
  const pre = new Map(own.map((id) => [id, before(log, id)]))
  const pairs: [string, string][] = []
  for (const a of own) for (const b of own) if (a < b && !pre.get(a)!.has(b) && !pre.get(b)!.has(a)) pairs.push([a, b])
  return pairs
}

/** Does this log show entries of the member beside each other? `yes`: two accepted entries of the member stand
 *  beside each other. `undetermined`: none do, and an entry of the member waits here whose place is not known
 *  yet. `no` otherwise. Any member holds the log, so any member can read this. It is not proof of two devices: an
 *  entry names at most `PREV_MAX` heads, so one device that writes on more heads than that can leave its own last
 *  entry out (GROUP.md). */
export function besideOwn (log: GroupLog, author: string): Outcome {
  if (besideItself(log, author).length > 0) return 'yes'
  return Object.values(log.held).some((h) => h.env.author === author) ? 'undetermined' : 'no'
}

/** Is the person a member by this log? `undetermined` while entries wait here: one of them may be a leave or an
 *  admission that changes the answer once its parents arrive. */
export async function isMember (log: GroupLog, who: Person): Promise<Outcome> {
  if (Object.keys(log.held).length > 0) return 'undetermined'
  return (await read(log)).members.includes(who.anchor) ? 'yes' : 'no'
}

/** what a replica comes to, for comparing replicas */
export async function standing (log: GroupLog): Promise<{ members: string[], verdict: Record<string, string>, heads: string[], dissolved: boolean, held: string[] }> {
  const m = await read(log)
  return { members: m.members, verdict: m.verdict, heads: m.heads, dissolved: m.dissolved, held: Object.keys(log.held).sort() }
}
