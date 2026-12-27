// From facts to a holder that stands (DERIVE.md). A second device does not run an act again and does not copy
// whole entries of the state: it takes over the facts an act changed, each with what its device had before it,
// and then works out what follows from all the facts together, with the library's own rules. What follows is not
// taken over from anybody: no device wrote it down, because on no device the facts had met.
//
// Real holders of the library; the log of facts is the bench's (log-foundation/graph.ts).
import { classOnId, entryOf, followClasses, onFor, profileDutyId, stateViolations } from 'rltp-recognition/internal'
import { genesis, order, replica, take, write, type Entry, type Replica } from '../log-foundation/graph'
import { opened, stateOf, type State } from './result'
import type { Person, World } from './state'

/* eslint-disable @typescript-eslint/no-explicit-any */

const clone = <T>(v: T): T => structuredClone(v)
/** a value as text, whatever order its fields were put in */
const canon = (v: unknown): string => JSON.stringify(v, (_k, x) => (x !== null && typeof x === 'object' && !Array.isArray(x)) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a < b ? -1 : 1)) : x)
const same = (a: unknown, b: unknown): boolean => canon(a) === canon(b)

/** One thing two devices can change apart from each other, and what it is now.
 *  `name:<contact>` the name the person gave · `class:<contact>:<class>` what she set a class to (trust is the
 *  class `anchorMapping` set to `on`) · `blocked:<relationship>` whether she blocked it · `profile` her profile
 *  with its revision · `gone:<contact>` she removed the contact (the relationships it had on that device) */
export interface Fact { fact: string, value: unknown }

/** the facts an act changed, read off the holder's state before and after it */
export function factsOf (before: State, after: State): Fact[] {
  const out: Fact[] = []
  for (const [id, c] of Object.entries<any>(after.contacts ?? {})) {
    const was = before.contacts?.[id]
    if (!same(was?.petname, c.petname)) out.push({ fact: `name:${id}`, value: c.petname ?? null })
    for (const [cls, v] of Object.entries(c.settings ?? {})) if (was?.settings?.[cls] !== v) out.push({ fact: `class:${id}:${cls}`, value: v })
  }
  for (const [id, c] of Object.entries<any>(before.contacts ?? {})) if (!Object.hasOwn(after.contacts ?? {}, id)) out.push({ fact: `gone:${id}`, value: { relationships: [...c.relIds] } })
  const b0: string[] = before.messages?.blocked ?? [], b1: string[] = after.messages?.blocked ?? []
  for (const r of b1) if (!b0.includes(r)) out.push({ fact: `blocked:${r}`, value: true })
  for (const r of b0) if (!b1.includes(r) && Object.hasOwn(after.relationships ?? {}, r)) out.push({ fact: `blocked:${r}`, value: false })
  if (!same(before.profile, after.profile)) out.push({ fact: 'profile', value: clone(after.profile) })
  for (const [id, r] of Object.entries<any>(after.relationships ?? {})) {
    for (const t of r.tuples) {
      const was = before.relationships?.[id]?.tuples.find((x: any) => x.ownPairLabel === t.ownPairLabel)
      if (!same(was?.mappingOut, t.mappingOut)) out.push({ fact: `out:${id}:${t.ownPairLabel}`, value: clone(t.mappingOut) })
    }
  }
  return out
}

/** the log of the person's facts, one replica per device */
export const factLog = (): Replica => replica(genesis('person', 'facts', {}))
/** a device writes down the facts an act of its holder changed, all in one entry: none of them arrives without
 *  the others (a class turned on never without the document issued for it) */
export const record = (log: Replica, device: string, facts: readonly Fact[]): string => write(log, device, 'changed', { facts: [...facts] }).id
/** two devices hear of each other */
export const heard = (x: Replica, y: Replica): void => { for (const e of order(y)) take(x, e); for (const e of order(x)) take(y, e) }

/** What each fact is, by all the log has: what the last entry of the fact in the order of the log says. Where
 *  two devices changed the same fact apart, that is the later of the two in the order (the same on every device). `by`: the device that wrote it; `entry`: where. */
export function standing (log: Replica): Map<string, { value: unknown, by: string, entry: string }> {
  const all = order(log).filter((e) => e.kind === 'changed')
  const said = (e: Entry): Fact[] => (e.body as { facts: Fact[] }).facts
  const out = new Map<string, { value: unknown, by: string, entry: string }>()
  // (the order of the log puts an entry after all it had before it: the last entry of a fact in the order is it)
  for (const e of all) for (const f of said(e)) out.set(f.fact, { value: f.value, by: e.writer, entry: e.id })
  return out
}

/** a reading that is wrong on purpose */
export interface Wrong {
  /** nothing is worked out from the facts together: they are put, and that is all */
  nothingFollows?: boolean
  /** a fact is put whether or not what it names is there */
  whateverItNames?: boolean
  /** what a device issued is its own affair: the other device issues the document again, by its own count */
  eachIssuesItsOwn?: boolean
}

/**
 * A holder's state with the facts of the log put into it, and what follows from them.
 *  - A fact is put where what it names is there: a name and a class on a contact the state has, a block on a
 *    relationship it has. A fact that names what is gone stays in the log and changes nothing (`without`).
 *  - `gone`: the contacts the log says were removed and the state still has; the device removes them with the
 *    library's own removal (`standingHolder`), which takes what hangs on them.
 *  - Then the library's own rules are run over the step from the state as it was to the state with the facts.
 *    A class that is on now and was not, with something to send, opens a duty (`followClasses`). A profile at
 *    another revision than before opens a duty on every relationship its class is on for (the rule of the
 *    library's act that sets the profile, 6455). These duties stood in no device's state.
 */
export function withFacts (state: State, log: Replica, wrong: Wrong = {}): { state: State, gone: string[], without: string[], followed: string[] } {
  const s = clone(state)
  const gone: string[] = [], without: string[] = [], issued = new Set<string>()
  for (const [fact, { value }] of standing(log)) {
    const [kind, a = ''] = fact.split(':') as [string, string]
    const b = fact.slice(kind.length + a.length + 2)
    if (kind === 'out') {
      if (wrong.eachIssuesItsOwn) continue
      const t = s.relationships[a]?.tuples.find((x: any) => x.ownPairLabel === b)
      if (t === undefined) { without.push(fact); continue }
      if (BigInt((value as any).rev) > BigInt(t.mappingOut.rev)) { t.mappingOut = clone(value); issued.add(a) }
      continue
    }
    if (kind === 'profile') { s.profile = clone(value); continue }
    if (kind === 'gone') { if (Object.hasOwn(s.contacts, a)) gone.push(a); continue }
    if (kind === 'blocked') {
      const there = Object.hasOwn(s.relationships, a)
      if (!there && !wrong.whateverItNames) { without.push(fact); continue }
      const set = new Set<string>(s.messages.blocked)
      if (value === true) set.add(a); else set.delete(a)
      s.messages.blocked = [...set].sort()
      continue
    }
    const c = s.contacts[a]
    if (c === undefined) { without.push(fact); continue }
    if (kind === 'name') { if (value === null) delete c.petname; else c.petname = value }
    if (kind === 'class') c.settings[b] = value
  }
  if (wrong.nothingFollows) return { state: s, gone, without, followed: [] }
  const f = followClasses(state as any, s as any)
  const next: State = clone(f.state)
  next.duties = { ...next.duties }
  const followed: string[] = []
  for (const d of f.duties) {
    // the document a class turned on owes is out already where the device that turned it on issued it
    if (d.id === classOnId('anchorMapping', (d as any).relId) && issued.has((d as any).relId)) continue
    next.duties[d.id] = clone(d); followed.push(d.id)
  }
  if (next.profile.revision !== state.profile.revision && next.profile.body !== null) {
    for (const id of Object.keys(next.relationships).sort()) {
      const r = next.relationships[id]
      if (!onFor(next as any, r, 'profile') || Object.hasOwn(next.duties, classOnId('profile', id))) continue
      const d = { kind: 'profile', v: 1, id: profileDutyId(id), contactId: (entryOf(next as any, r) as any).id, relId: id, rev: next.profile.revision }
      next.duties[d.id] = d; followed.push(d.id)
    }
  }
  return { state: next, gone, without, followed }
}

/** what the library's own checks say of a state, without waiting for the next act */
export const broken = (state: State): string[] => stateViolations(state as any).map((v: any) => `[${v.invariant}] ${v.detail}`)

/** The device's holder after it took the facts of the log: opened on the state with the facts, then every
 *  contact the log says is gone is removed with the library's removal. `first`: what the holder handed out when
 *  it was opened. The reason where the library refuses. */
export async function standingHolder (W: World, seed: number, A: Person, log: Replica, wrong: Wrong = {}): Promise<{ holder: Person, without: string[], followed: string[], first: any[] } | string> {
  const w = withFacts(await stateOf(A), log, wrong)
  try {
    const X = await opened(seed, A.name, w.state)
    // (the library checks its invariants on the first thing it does; what that hands out is the device's to send)
    const first: any[] = (await X.h.resume(W.tick())).outbound ?? []
    for (const c of w.gone) { const r = await X.h.depart(c, { when: W.tick(), actId: `gone-${c}-${W.n()}` }); if (r.ok === false) return `the library refuses the removal: ${r.code}` }
    return { holder: X, without: w.without, followed: w.followed, first }
  } catch (e: any) { return String(e.message) }
}

/** Do the person's devices and the friend agree on the mapping that is out? `yes`: every device holds as issued
 *  what the friend holds as arrived. `no`: a device holds as issued, at a count the friend has reached, another
 *  document than the friend took. `undetermined`: the friend has not reached the count of a device yet (the
 *  document may still be on its way). */
export function issuedAgrees (devices: readonly State[], friend: State): 'yes' | 'no' | 'undetermined' {
  const there = Object.values<any>(friend.relationships).flatMap((r) => r.tuples.map((t: any) => t.mappingIn))
  let open = false
  for (const d of devices) {
    for (const r of Object.values<any>(d.relationships)) {
      for (const t of r.tuples) {
        if (t.mappingOut.body === null) continue
        if (there.some((m: any) => same(m.body, t.mappingOut.body))) continue
        if (there.some((m: any) => BigInt(m.rev) >= BigInt(t.mappingOut.rev))) return 'no'
        open = true
      }
    }
  }
  return open ? 'undetermined' : 'yes'
}

/** the id of the duty that delivers a class on a relationship, as the library names it */
export const classDuty = (cls: string, relationship: string): string => classOnId(cls as any, relationship)
export type { Entry }
