// A device takes over the login a sister device made at a service: the
// person's identifier toward that service, so that both devices are in one
// account. The library (0.42.0) has no entry for this; this is the stand-in,
// and what it checks is the requirement for that entry.
//
// The rules of the library's own slice (login/state: admit, goesOn) are not
// reachable through the package, so the adapter is narrow instead:
//
//   - only an identifier in its first state: one log entry, key counter 0;
//   - the service is the one this device verified itself, from the log it
//     fetched at the service's own address (`verifyService`). What a sister
//     says of the service's head is a hint: it is compared and reported, and
//     never written;
//   - the identifier's log verifies (`verify`, did:vh), and its first entry
//     is, member for member, the one this device writes itself for that
//     verified service at the entry's own time: the device writes it again
//     with the keys it derives from its seed (`create`, as the holder does
//     at a first login) and compares. So a sister can hand over only what
//     this device would have written, in another second, and what the
//     holder can sign under: one login key `<DID>#key-1`, not deactivated;
//   - one entry of the state is written, the one of this service, and only
//     where the device holds nothing for it. An identifier held is never
//     replaced: the same one is `same`, another one is `other`, a finding;
//   - an entry of the device's own that is early by the device's clock
//     waits: a clock that is behind is no fault of the entry;
//   - the write is one commit against the version that was read. On a
//     conflict the state is read again and everything is decided again.
//
// Nothing a sister hands in makes this throw: every input ends in a result.
// What the store or the key provider throw is theirs and is passed on:
// nothing was judged then, and the caller keeps the entry open.
import { create, loginKeys, multikey, verify, vh } from 'rltp-own-devices/did-log'
import { locate, serviceOf, verifyService, type Transport } from 'rltp-own-devices/login'
import { decodeState, encodeState } from 'rltp-own-devices/internal'

/* eslint-disable @typescript-eslint/no-explicit-any */
/** What travels between the devices for one service: its DID, the head the writer held (a hint), and the
 *  writer's identifier toward it (its log, its key counter). */
export type LoginHint = { service: string, head: { versions: number, versionId: string }, log: unknown[], index: number }

export type Adopted =
  /** the device holds the identifier now (`adopted`) or held it already (`same`); `headHint`: whether the
   *  sister's head of the service is the one this device verified */
  | { kind: 'adopted' | 'same', identifier: string, headHint: 'agrees' | 'differs' }
  /** the device holds another identifier for this service: nothing was written */
  | { kind: 'other', held: string, named: string }
  /** the service could not be fetched or verified now, or the device's clock is behind its own entry: nothing
   *  was judged, the entry waits */
  | { kind: 'waits', why: string }
  /** valid, and more than this adapter takes over (a log with a key change, a key counter above 0) */
  | { kind: 'unsupported', why: string }
  | { kind: 'refused', why: 'not-a-hint' | 'log-invalid' | 'not-own-keys' | 'service-deactivated' | 'service-moved' }

export interface AdoptPorts {
  /** the device's store, the one its holder commits to */
  store: { read: () => Promise<{ state: unknown, version: string | null }>, commit: (version: string | null, next: any) => Promise<{ ok: true, version: string } | { ok: false, reason: 'conflict' }> }
  /** the device's key provider (`seedKeys` of its seed) */
  keys: { loginLogKey?: (service: any, subjectMethod: string, role: 'update' | 'auth', index: number) => Promise<{ publicKey: Uint8Array, sign: (bytes: Uint8Array) => Promise<Uint8Array> }> }
  transport: Pick<Transport, 'get'>
  now: () => number
}

const METHOD = 'did:vh'
/** how far ahead of the verifier's clock a log entry may be (`verify` of did-log, its default), in ms */
const AHEAD_MS = 300_000
const ROUNDS = 8
const isObj = (x: unknown): x is Record<string, unknown> => x !== null && typeof x === 'object' && !Array.isArray(x)
/** JSON with the members of every object in the order of their names: two values are the same exactly when their texts are. */
const canon = (x: unknown): string => JSON.stringify(x, (_k, v) => (isObj(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, v[k]])) : v))

/** The hint as this module's own copy, or null where it is none. */
function read (hint: unknown): LoginHint | null {
  try {
    const h = structuredClone(hint)
    if (!isObj(h) || typeof h.service !== 'string' || !isObj(h.head) || typeof h.head.versions !== 'number' || typeof h.head.versionId !== 'string' ||
      !Array.isArray(h.log) || !Number.isSafeInteger(h.index) || (h.index as number) < 0) return null
    return h as unknown as LoginHint
  } catch { return null }
}

/** The login identifiers a state holds, as what travels: one hint per service. */
export function heldLogins (raw: unknown): LoginHint[] {
  if (raw === null) return []
  const services = decodeState(raw).logins.services
  return Object.keys(services).sort().map((scid) => {
    const s = services[scid]!
    return { service: s.did, head: { versions: s.versions, versionId: s.head }, log: structuredClone(s.identity.log) as unknown[], index: s.identity.index }
  })
}

/** The identifier a state holds for the service with this DID, or null. */
export function heldFor (raw: unknown, serviceDid: string): string | null {
  const hint = heldLogins(raw).find((h) => h.service === serviceDid)
  const id = (hint?.log[0] as any)?.state?.id
  return typeof id === 'string' ? id : null
}

/** The head of the service with this DID a state holds (how many entries of its log), or null. */
export function heldHeadFor (raw: unknown, serviceDid: string): number | null {
  return heldLogins(raw).find((h) => h.service === serviceDid)?.head.versions ?? null
}

export async function adopt (ports: AdoptPorts, hint: unknown): Promise<Adopted> {
  const h = read(hint)
  if (h === null) return { kind: 'refused', why: 'not-a-hint' }
  const when = new Date(ports.now())

  // the service, verified by this device from the log at the service's own address
  const where = locate(h.service)
  if ('error' in where) return { kind: 'refused', why: 'not-a-hint' }
  let fetched: unknown
  try { fetched = await ports.transport.get(where.logUrl, { maxBytes: 65536 }) } catch { return { kind: 'waits', why: 'service-unreachable' } }
  const text = isObj(fetched) && fetched.status === 200 && typeof fetched.text === 'string' ? fetched.text : null
  if (text === null) return { kind: 'waits', why: 'service-unreachable' }
  const checked = await verifyService(h.service, text, when)
  if (!checked.ok) return { kind: 'waits', why: `service-${checked.kind}` }
  const service = checked.service, facts = serviceOf(service)
  if (facts.deactivated) return { kind: 'refused', why: 'service-deactivated' }

  // the identifier's log, by the rule a service reads it by; at a clock that is not behind the log's own
  // times, so that "too early" is asked apart, below, and only of an entry that is the device's own
  const times = h.log.map((e) => (isObj(e) && typeof e.versionTime === 'string' ? Date.parse(e.versionTime) : NaN))
  const latest = times.every(Number.isFinite) && times.length > 0 ? Math.max(...times) : -Infinity
  let v: Awaited<ReturnType<typeof verify>>
  try { v = await verify(h.log, { profile: vh, now: new Date(Math.max(when.getTime(), latest)) }) } catch { return { kind: 'refused', why: 'log-invalid' } }
  if (!v.ok) return v.kind === 'unsupported' ? { kind: 'unsupported', why: v.reason } : { kind: 'refused', why: 'log-invalid' }

  // its first entry is the one this device writes itself, with its own keys, at that entry's time
  const key = ports.keys.loginLogKey
  if (typeof key !== 'function') throw new Error('adopt: the key provider has no loginLogKey')
  const [u0, u1, a0] = await Promise.all([key.call(ports.keys, service, METHOD, 'update', 0), key.call(ports.keys, service, METHOD, 'update', 1), key.call(ports.keys, service, METHOD, 'auth', 0)])
  const first = v.log[0] as { versionTime?: unknown }
  // (the time is one `verify` took; what throws here is the key provider's failure, and is passed on)
  const mine = await create({ profile: vh, updateKey: u0!, next: [u1!.publicKey], authKey: a0!.publicKey, time: String(first.versionTime) })
  if (canon(mine[0]) !== canon(first)) return { kind: 'refused', why: 'not-own-keys' }
  // the device's own entry, and ahead of its clock by more than a verifier takes: the clock is behind, the entry waits
  if (latest > when.getTime() + AHEAD_MS) return { kind: 'waits', why: 'clock-behind' }
  // said only now, where everything else holds: more than the first state is not taken over
  if (v.log.length !== 1 || h.index !== 0) return { kind: 'unsupported', why: 'only an identifier in its first state is taken over' }
  // what the holder asks of an identifier before it signs under it (login/holder `prepareAnswer`), asked here of
  // what is about to be written: a result that fails it is a defect of this module, not an answer
  const usable = loginKeys(v.head.doc)
  if (v.head.deactivated || usable.length !== 1 || usable[0]!.id !== `${v.did}#key-1` || multikey(usable[0]!.raw) !== multikey(a0!.publicKey)) throw new Error('adopt: the identifier compared is not one the holder signs under')

  const headHint = h.head.versions === facts.versions && h.head.versionId === facts.head ? 'agrees' as const : 'differs' as const
  for (let round = 0; round < ROUNDS; round++) {
    const snap = await ports.store.read()
    if (snap.state === null) throw new Error('adopt: the device has no state')
    const state = decodeState(snap.state)
    const held = Object.hasOwn(state.logins.services, facts.scid) ? state.logins.services[facts.scid]! : undefined
    if (held !== undefined) {
      if (held.did !== facts.did) return { kind: 'refused', why: 'service-moved' }
      const mine = (held.identity.log[0] as any)?.state?.id
      return mine === v.did ? { kind: 'same', identifier: v.did, headHint } : { kind: 'other', held: String(mine), named: v.did }
    }
    // the head written is the one this device verified, never the sister's
    const entry = { did: facts.did, versions: facts.versions, head: facts.head, identity: { log: structuredClone(v.log), index: 0 } }
    const services = { ...state.logins.services }
    Object.defineProperty(services, facts.scid, { value: entry, enumerable: true, writable: true, configurable: true })
    const next = JSON.parse(encodeState({ ...state, logins: { services } } as any))
    if ((await ports.store.commit(snap.version, next)).ok) return { kind: 'adopted', identifier: v.did, headHint }
  }
  throw new Error('adopt: the store conflicts on every round')
}
