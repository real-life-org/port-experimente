// From facts to a holder that stands (DERIVE.md). A second device does not run an act again and does not copy
// whole entries of the state: it takes over the facts an act changed, each with what its device had before it,
// and then works out what follows from all the facts together, with the library's own rules. What follows is not
// taken over from anybody: no device wrote it down, because on no device the facts had met.
//
// Real holders of the library; the log of facts is the bench's (log-foundation/graph.ts).
import { ANCHOR_MAPPING_TYPE, classOnDuty, classOnId, entryOf, followClasses, onFor, profileDutyId, stateViolations } from 'rltp-recognition/internal'
import { closure, genesis, order, replica, take, write, type Entry, type Replica } from '../log-foundation/graph'
import { opened, stateOf, type State } from './result'
import { withoutTuples } from './remeet'
import type { Person, World } from './state'

/* eslint-disable @typescript-eslint/no-explicit-any */

const clone = <T>(v: T): T => structuredClone(v)
/** a value as text, whatever order its fields were put in */
const canon = (v: unknown): string => JSON.stringify(v, (_k, x) => (x !== null && typeof x === 'object' && !Array.isArray(x)) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a < b ? -1 : 1)) : x)
const same = (a: unknown, b: unknown): boolean => canon(a) === canon(b)

/** One thing two devices can change apart from each other, and what it is now.
 *  `name:<contact>` the name the person gave · `class:<contact>:<class>` what she set a class to (trust is the
 *  class `anchorMapping` set to `on`) · `blocked:<relationship>` whether she blocked it, and the connections the
 *  relationship had on that device then · `profile` her profile with its revision · `gone:<contact>` she removed
 *  the contact: the relationships and the connections it had on that device. A removal and a block reach the
 *  connections they name, as the device had them (rltp#25, rltp#26), and no connection made beside them. */
export interface Fact { fact: string, value: unknown }

/** the connections of a relationship, by the labels the person's devices share */
const labels = (r: any): string[] => (r?.tuples ?? []).map((t: any) => t.ownPairLabel as string)

/** the facts an act changed, read off the holder's state before and after it */
export function factsOf (before: State, after: State): Fact[] {
  const out: Fact[] = []
  for (const [id, c] of Object.entries<any>(after.contacts ?? {})) {
    const was = before.contacts?.[id]
    if (!same(was?.petname, c.petname)) out.push({ fact: `name:${id}`, value: c.petname ?? null })
    for (const [cls, v] of Object.entries(c.settings ?? {})) if (was?.settings?.[cls] !== v) out.push({ fact: `class:${id}:${cls}`, value: v })
  }
  for (const [id, c] of Object.entries<any>(before.contacts ?? {})) if (!Object.hasOwn(after.contacts ?? {}, id)) out.push({ fact: `gone:${id}`, value: { relationships: [...c.relIds], tuples: c.relIds.flatMap((r: string) => labels(before.relationships?.[r])) } })
  const b0: string[] = before.messages?.blocked ?? [], b1: string[] = after.messages?.blocked ?? []
  for (const r of b1) if (!b0.includes(r)) out.push({ fact: `blocked:${r}`, value: { on: true, tuples: labels(after.relationships?.[r]) } })
  for (const r of b0) if (!b1.includes(r) && Object.hasOwn(after.relationships ?? {}, r)) out.push({ fact: `blocked:${r}`, value: { on: false, tuples: labels(after.relationships?.[r]) } })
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

/** the type of the document that carries a profile */
const PROFILE_TYPE = 'https://real-life.org/trust-tasks/spec/profile/0.1'
/** the count a fact goes out under, where it has one: the count of an issued mapping, the revision of the profile */
const counted = (f: Fact): bigint | null => f.fact.startsWith('out:') ? BigInt((f.value as any).rev) : f.fact === 'profile' ? BigInt((f.value as any).revision) : null

/** What each fact is, by all the log has: what the last entry of the fact in the order of the log says. Where
 *  two devices changed the same fact apart, that is the later of the two in the order (the same on every device).
 *  What goes out to friends under a count goes by its count first: an issued mapping (`out:`) and the profile
 *  with its revision. The highest count has it, and among entries at that count the last in the order. `apart`:
 *  two devices put different content under that count without knowing of each other. `by`: the device that wrote
 *  it; `entry`: where.
 *  A removal is not taken back by a later one: `gone:<contact>` names every connection any removal of that
 *  contact reached, not those of the last removal only (the contact may have kept a connection the first did not
 *  name, and lost it to the second). */
export function standing (log: Replica, wrong: { theLastRemovalOnly?: boolean } = {}): Map<string, { value: unknown, by: string, entry: string, apart?: boolean }> {
  const all = order(log).filter((e) => e.kind === 'changed')
  const said = (e: Entry): Fact[] => (e.body as { facts: Fact[] }).facts
  const out = new Map<string, { value: unknown, by: string, entry: string, apart?: boolean }>()
  const top = new Map<string, Array<{ e: Entry, value: any }>>()
  // (the order of the log puts an entry after all it had before it: the last entry of a fact in the order is it)
  for (const e of all) {
    for (const f of said(e)) {
      const rev = counted(f)
      if (rev === null) {
        const was = out.get(f.fact)?.value as any
        const all = (k: string): string[] => [...new Set([...(was[k] ?? []), ...((f.value as any)[k] ?? [])])]
        const value = f.fact.startsWith('gone:') && was !== undefined && !wrong.theLastRemovalOnly ? { relationships: all('relationships'), tuples: all('tuples') } : f.value
        out.set(f.fact, { value, by: e.writer, entry: e.id }); continue
      }
      const had = top.get(f.fact) ?? [], at = had.length > 0 ? counted({ fact: f.fact, value: had[0]!.value }) as bigint : -1n
      if (rev > at) top.set(f.fact, [{ e, value: f.value }]); else if (rev === at) had.push({ e, value: f.value })
    }
  }
  for (const [fact, had] of top) {
    const last = had[had.length - 1]!
    const before = closure(log, last.e.prev)
    out.set(fact, { value: last.value, by: last.e.writer, entry: last.e.id, apart: had.some((x) => x.e.id !== last.e.id && !before.has(x.e.id) && !same(x.value.body, last.value.body)) })
  }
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
  /** two documents issued apart at one count are left as they are */
  noneIssuesAgain?: boolean
  /** of two documents issued apart, the device whose document does not stand issues again as well */
  bothIssueAgain?: boolean
  /** a mapping given way to is cleared from the outbox on every connection of the device */
  unreadyOnAnyConnection?: boolean
  /** a device below a revision that two devices put different content under takes it and sends it on */
  takesWhatIsContested?: boolean
  /** a device that waits below the contested revision keeps the profile it holds ready to send */
  waitsWithTheOldReady?: boolean
  /** a removal that reaches some connections of a relationship takes the whole contact (reading B of rltp#25) */
  removalTakesTheContact?: boolean
  /** of two removals of one contact only the later one counts: the connections the earlier one named come back */
  theLastRemovalOnly?: boolean
  /** decisions on a block count by the name they were written under: a block put on a relationship that was united
   *  into another since stands, whatever the person decided for that connection afterwards */
  aBlockUnderAnotherNameStands?: boolean
  /** a block goes by the name of the relationship it was put on, whatever connections that relationship has now */
  blockByItsName?: boolean
  /** the device issues again though the class is off by now */
  againThoughOff?: boolean
  /** a device whose mapping another document takes the place of keeps it ready to send */
  keepsItsOwnReady?: boolean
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
export function withFacts (state: State, log: Replica, wrong: Wrong = {}, device = ''): { state: State, gone: string[], without: string[], followed: string[] } {
  let s = clone(state)
  const gone: string[] = [], without: string[] = [], issued = new Set<string>()
  const again: Array<{ rel: string, contact: string }> = []
  // A document of this device that another takes the place of (the other device's, or its own at the next count)
  // will not be taken any more: it leaves the outbox. A mapping on the connection it was issued on, and no other;
  // the profile wherever it was going.
  const unready = (type: string, rkid?: string): void => {
    if (wrong.keepsItsOwnReady) return
    for (const [id, o] of Object.entries<any>(s.outbox)) {
      if (o.type === type && (rkid === undefined || wrong.unreadyOnAnyConnection === true || o.recipient?.rkid === rkid)) delete s.outbox[id]
    }
  }
  let profileAgain = false
  const removals: string[][] = [], blocks: Array<{ fact: string, rel: string, on: boolean, tuples: string[] }> = []
  for (const [fact, { value, by, apart }] of standing(log, wrong)) {
    const [kind, a = ''] = fact.split(':') as [string, string]
    const b = fact.slice(kind.length + a.length + 2)
    if (kind === 'out') {
      if (wrong.eachIssuesItsOwn) continue
      const t = s.relationships[a]?.tuples.find((x: any) => x.ownPairLabel === b)
      if (t === undefined) { without.push(fact); continue }
      const rev = BigInt((value as any).rev), own = BigInt(t.mappingOut.rev), theirs = !same((value as any).body, t.mappingOut.body)
      // issued apart at one count: the device whose document stands issues again above it, the other waits for
      // that. A device that is above that count already has done so and has not written it down yet: nothing more.
      if (apart === true && rev === own && !wrong.noneIssuesAgain && (by === device || wrong.bothIssueAgain === true)) { again.push({ rel: a, contact: (entryOf(s as any, s.relationships[a]) as any).id }); unready(ANCHOR_MAPPING_TYPE, t.rkid) }
      if (rev > own || (rev === own && theirs && by !== device)) {
        t.mappingOut = clone(value); issued.add(a)
        unready(ANCHOR_MAPPING_TYPE, t.rkid)
      }
      continue
    }
    if (kind === 'profile') {
      const rev = BigInt((value as any).revision), own = BigInt(s.profile.revision), theirs = !same((value as any).body, s.profile.body)
      // the same rule as for a mapping: changed apart under one revision, the device whose profile stands puts it
      // out again under the next revision; the other takes the standing one and waits
      if (apart === true && rev === own && !wrong.noneIssuesAgain && (by === device || wrong.bothIssueAgain === true)) { profileAgain = true; unready(PROFILE_TYPE) }
      // a device below that revision waits: what it took now it would send, and the friend, who has one of the
      // two already, would refuse it. It takes the next revision once that stands
      // (and what it still has ready of the profile it holds goes: Bea would refuse it as soon as she has either
      // of the two)
      if (apart === true && rev > own && !wrong.takesWhatIsContested) { if (!wrong.waitsWithTheOldReady) unready(PROFILE_TYPE); continue }
      if (rev > own || (rev === own && theirs && by !== device)) { s.profile = clone(value); unready(PROFILE_TYPE) }
      continue
    }
    if (kind === 'gone') { removals.push((value as any).tuples); continue }
    if (kind === 'blocked') { blocks.push({ fact, rel: a, on: (value as any).on, tuples: (value as any).tuples }); continue }
    const c = s.contacts[a]
    if (c === undefined) { without.push(fact); continue }
    if (kind === 'name') { if (value === null) delete c.petname; else c.petname = value }
    if (kind === 'class') c.settings[b] = value
  }
  // A removal reaches the connections it names. Where that is all a contact has, the contact goes, by the
  // library's own removal (`gone`). Where a relationship keeps a connection the removal does not name (made
  // beside it on another device), only the named ones go and the rest stays in use; the library has no act
  // for that, the bench does it on the state (`withoutTuples`, REMEET.md).
  const had = new Map<string, string[]>(Object.entries<any>(s.relationships).map(([id, r]) => [id, labels(r)]))
  for (const named of removals) {
    const reached = Object.entries<any>(s.relationships).filter(([, r]) => labels(r).some((l) => named.includes(l)))
    const whole = reached.filter(([, r]) => wrong.removalTakesTheContact === true || labels(r).every((l) => named.includes(l)))
    const owners = whole.map(([, r]) => (entryOf(s as any, r) as any).id as string)
    for (const [, r] of reached) if (!whole.some(([, w]) => w === r) && owners.includes((entryOf(s as any, r) as any).id)) throw new Error('a contact with one relationship that goes and one that keeps a connection is not handled')
    for (const c of owners) if (!gone.includes(c)) gone.push(c)
    if (whole.length < reached.length) s = withoutTuples(s, named)
  }
  // A block reaches the relationship that holds a connection it names: the one it was put on, or the one that
  // took it in (the library's rule for a union, Message Tasks 6030). A relationship whose named connections
  // were all removed is not blocked by it, as with the library's removal on one device.
  const set = new Set<string>(s.messages.blocked)
  for (const b of blocks) {
    if (wrong.blockByItsName === true || wrong.whateverItNames === true) {
      if (!Object.hasOwn(s.relationships, b.rel) && !wrong.whateverItNames) { without.push(b.fact); continue }
      if (b.on) set.add(b.rel); else set.delete(b.rel)
      continue
    }
    if (![...had.values()].some((ls) => b.tuples.some((l) => ls.includes(l)))) without.push(b.fact)
  }
  // What was decided goes by connection, and for each connection the last decision in the order of the log has
  // it, under whatever relationship it was written: a block put on a relationship that a union took in since can
  // only be taken back under the name of the one that took it in.
  const decided = new Map<string, boolean>()
  if (wrong.aBlockUnderAnotherNameStands === true) { for (const b of blocks) for (const l of b.tuples) decided.set(l, decided.get(l) === true || b.on) } else {
    for (const e of order(log)) if (e.kind === 'changed') for (const f of (e.body as { facts: Fact[] }).facts) if (f.fact.startsWith('blocked:')) for (const l of (f.value as any).tuples) decided.set(l, (f.value as any).on)
  }
  if (wrong.blockByItsName !== true && wrong.whateverItNames !== true) {
    for (const [id, r] of Object.entries<any>(s.relationships)) {
      if (!(had.get(id) ?? []).some((l) => decided.has(l))) continue
      if (labels(r).some((l) => decided.get(l) === true)) set.add(id); else set.delete(id)
    }
  }
  s.messages.blocked = [...set].sort()
  if (profileAgain) s.profile = { ...s.profile, revision: String(BigInt(s.profile.revision) + 1n) }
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
  for (const { rel, contact } of again) {
    // (only where the class is on for the relationship now: trust taken back since owes no mapping)
    if (!wrong.againThoughOff && !onFor(next as any, next.relationships[rel], 'anchorMapping')) continue
    for (const d of classOnDuty(next as any, contact, rel, 'anchorMapping')) { next.duties[d.id] = clone(d); followed.push(d.id) }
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
  const w = withFacts(await stateOf(A), log, wrong, A.name)
  try {
    const X = await opened(seed, A.name, w.state)
    // (the library checks its invariants on the first thing it does; what that hands out is the device's to send)
    const first: any[] = (await X.h.resume(W.tick())).outbound ?? []
    for (const c of w.gone) { const r = await X.h.depart(c, { when: W.tick(), actId: `gone-${c}-${W.n()}` }); if (r.ok === false) return `the library refuses the removal: ${r.code}` }
    return { holder: X, without: w.without, followed: w.followed, first }
  } catch (e: any) { return String(e.message) }
}

/** What the device put out and the log does not say yet: its mappings at a higher count than the log has, and
 *  its profile at a higher revision. The device writes them down (`record`) once its holder has issued. */
export function issuedSince (log: Replica, state: State): Fact[] {
  const has = standing(log), out: Fact[] = []
  const p = has.get('profile')
  if (state.profile.body !== null && p !== undefined && BigInt(state.profile.revision) > BigInt((p.value as any).revision)) out.push({ fact: 'profile', value: clone(state.profile) })
  for (const [id, r] of Object.entries<any>(state.relationships)) {
    for (const t of r.tuples) {
      const fact = `out:${id}:${t.ownPairLabel}`, at = has.get(fact)
      if (t.mappingOut.body !== null && (at === undefined || BigInt(t.mappingOut.rev) > BigInt((at.value as any).rev))) out.push({ fact, value: clone(t.mappingOut) })
    }
  }
  return out
}

/** the state of a holder that lost what is not in the log and not a fact: what it owed, what it had ready to
 *  send, what it was waiting for */
export function lost (state: State): State {
  const s = clone(state)
  for (const k of ['outbox', 'duties', 'effects']) s[k] = Array.isArray(s[k]) ? [] : {}
  return s
}
/** After such a loss the device cannot tell what of its own reached the friend. It owes again everything a class
 *  that is on delivers (the library's rule, run from all classes off), but for a mapping only where the document
 *  that stands in the log is its own or there is none: what another device issued is that device's to deliver. */
export function afterLoss (state: State, log: Replica, device: string): { state: State, owed: string[] } {
  const off = clone(state)
  for (const c of Object.values<any>(off.contacts)) for (const cls of Object.keys(c.settings)) c.settings[cls] = 'off'
  const has = standing(log), next = clone(state), owed: string[] = []
  next.duties = { ...next.duties }
  for (const d of followClasses(off as any, clone(state) as any).duties as any[]) {
    if (d.id === classOnId('anchorMapping', d.relId) && [...has].some(([fact, at]) => fact.startsWith(`out:${d.relId}:`) && at.by !== device)) continue
    next.duties[d.id] = clone(d); owed.push(d.id)
  }
  return { state: next, owed }
}

/** Do the person's devices and this friend agree on the mapping that is out between them? Compared is each
 *  connection of a device with the friend's end of the same connection, and no other. `yes`: every device holds
 *  as issued what the friend holds as arrived. `no`: a device holds as issued, at a count the friend has reached,
 *  another document than the friend took. `undetermined`: the friend has not reached the count of a device yet
 *  (the document may still be on its way), or a device has nothing to compare (it holds no mapping for a
 *  connection the friend has): one device that agrees does not speak for another. */
export function issuedAgrees (devices: readonly State[], friend: State): 'yes' | 'no' | 'undetermined' {
  const ends = Object.values<any>(friend.relationships).flatMap((r) => r.tuples)
  let open = devices.length === 0
  for (const d of devices) {
    let compared = 0
    for (const r of Object.values<any>(d.relationships)) {
      for (const t of r.tuples) {
        const there = ends.find((x: any) => x.counterpartKeyAgreement === t.rkid)?.mappingIn
        if (there === undefined || t.mappingOut.body === null) continue
        compared++
        if (same(there.body, t.mappingOut.body)) continue
        if (BigInt(there.rev) >= BigInt(t.mappingOut.rev)) return 'no'
        open = true
      }
    }
    if (compared === 0) open = true
  }
  return open ? 'undetermined' : 'yes'
}

/** Do the person's devices and this friend agree on her profile? `yes`: the friend holds the profile every device
 *  holds, at its revision. `no`: the friend holds, at the revision of a device, other content than the device.
 *  `undetermined`: the friend and a device are at different revisions (one of the two has not caught up yet), or
 *  a device holds no connection with the friend: one device that agrees does not speak for another. */
export function profileAgrees (devices: readonly State[], friend: State): 'yes' | 'no' | 'undetermined' {
  const ends = Object.values<any>(friend.relationships).flatMap((r) => r.tuples)
  let open = devices.length === 0
  for (const d of devices) {
    const mine = Object.values<any>(d.relationships).flatMap((r) => r.tuples).map((t: any) => ends.find((x: any) => x.counterpartKeyAgreement === t.rkid)?.profileIn).filter((x: any) => x !== undefined)
    if (mine.length === 0) open = true
    for (const there of mine) {
      if (there.rev !== d.profile.revision) { open = true; continue }
      // (neither has a profile at that revision: they agree)
      const { revision: _r, type: _t, ...held } = there.body ?? {}
      if (!same(there.body === null ? null : held, d.profile.body)) return 'no'
    }
  }
  return open ? 'undetermined' : 'yes'
}

/** Does this device's outbox know that the document it sent arrived? (The outbox only: a receipt the library
 *  holds for a device admitted to the person's own log is not looked at here.) `yes`: the friend's receipt reached it. `undetermined`:
 *  it sent the document and has no receipt (the document or the receipt may be on its way, or lost). `no`: the
 *  device does not know the document at all, so a receipt for it tells it nothing. */
export function arrivedFor (state: State, document: string): 'yes' | 'no' | 'undetermined' {
  const o = state.outbox?.[document]
  if (o === undefined) return 'no'
  return o.history.some((h: any) => h.status === 'delivered') ? 'yes' : 'undetermined'
}

/** the id of the duty that delivers a class on a relationship, as the library names it */
export const classDuty = (cls: string, relationship: string): string => classOnId(cls as any, relationship)
export type { Entry }
