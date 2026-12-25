// Two rule sets on the one foundation (log-foundation/FOUNDATION.md): the
// devices of a person, and a group of members. A rule set says what an entry
// that the foundation accepted comes to. The foundation orders; rights are
// judged here, and by what stands BEFORE an entry in the log (its ancestors),
// never by where the one order happens to put two entries that neither saw
// the other.
//
// One log has one rule set, and the genesis says which: a log that begins
// with `person` is judged by `devices` and by nothing else, one that begins
// with `group` by `group` and by nothing else.
//
// Both are small stand-ins. The group rule set is no copy of the library's
// group log (`access`); it has what is needed to show that the foundation
// and the exchange carry a second rule set unchanged.
import { closure, order, type Entry, type Replica } from './graph'
import type { Gate } from './exchange'

export interface Judged { id: string, kind: string, writer: string, effect: 'in effect' | 'structure only' | `no effect: ${string}`, note?: string }

/** the ancestors of an entry, itself not among them */
const before = (r: Replica, e: Entry): Set<string> => closure(r, e.prev)
const rootOf = (r: Replica, kind: string): Entry => {
  const root = r.accepted[r.log] as Entry
  if (root.kind !== kind) throw new Error(`this log begins with "${root.kind}" and is not judged as "${kind}"`)
  return root
}

/** puts a member under a name, whatever the name: a device or a field may be called what every object has (`__proto__`) */
const put = <T>(o: Record<string, T>, k: string, v: T): void => { Object.defineProperty(o, k, { value: v, enumerable: true, writable: true, configurable: true }) }
const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x)
/** whether an entry's body has the form its kind asks for */
/** A time the library takes (its `checkWhen`, 0.51.0): a safe integer, not negative. */
const isTime = (x: unknown): boolean => Number.isSafeInteger(x) && (x as number) >= 0
/** The acts of a person the bench replays (encounter.ts), each with the fields it needs and the values it allows. */
const str = (x: unknown): boolean => typeof x === 'string' && x.length > 0
function actForm (b: Record<string, unknown>): boolean {
  switch (b.act) {
    case 'found': case 'show': return str(b.name)
    case 'scan': return str(b.name) && isObj(b.card)
    case 'decide': return str(b.prompt) && (b.choice === 'accept' || b.choice === 'decline')
    case 'message': return str(b.contact) && str(b.text)
    case 'depart': return str(b.contact)
    case 'merge': return Array.isArray(b.contacts) && b.contacts.length >= 2 && b.contacts.every(str)
    default: return false
  }
}
const texts = (x: unknown): boolean => Array.isArray(x) && x.every(str) && new Set(x).size === x.length
const carried = (b: Record<string, unknown>): boolean => (b.from === undefined && b.fromFormed === undefined) || (str(b.from) && str(b.fromFormed))
function wellFormed (e: Entry): boolean {
  const b = e.body
  switch (e.kind) {
    case 'admit': return isObj(b) && typeof b.device === 'string' && Array.isArray(b.caps) && b.caps.every((c) => c === 'write' || c === 'manage')
    case 'remove': return isObj(b) && typeof b.device === 'string'
    // (a setting says what it sets the field to: a value that is left out is no setting; null, false and 0 are values)
    case 'set': return isObj(b) && typeof b.field === 'string' && Object.hasOwn(b, 'value') && b.value !== undefined
    case 'received': return isObj(b) && typeof b.doc === 'string' && isObj(b.via) && typeof b.via.domain === 'string' && typeof b.via.nonce === 'string' && typeof b.tuple === 'string' && (b.outcome === 'taken' || b.outcome === 'hidden: blocked') && Number.isInteger(b.day) && e.content.length === 1
    // (the one content an entry of this kind names is the original it speaks of: the entry is bound to it by its digest)
    case 'acked': return isObj(b) && typeof b.doc === 'string'
    // (replaying a person's acts on its devices, log-foundation/ENCOUNTER.md)
    case 'act': return isObj(b) && typeof b.seed === 'string' && isTime(b.when) && actForm(b)
    case 'took': return isObj(b) && typeof b.type === 'string' && isTime(b.when) && e.content.length === 1
    // (a device gives up a document whose content is gone: it names the entry, and has no content of its own)
    case 'gone': return isObj(b) && str(b.entry) && isTime(b.when) && e.content.length === 0
    // (what is kept for a later identifier of a relationship, log-foundation/KEEPS.md: the tuple by its label and
    // the entry it was formed at, the anchors as they stood, the tuple an identifier is carried over from where
    // there is one (by its label and the entry it was formed at, both or neither; for the person's own also the
    // kept entry it goes on from), and the identifier's log as the one content)
    case 'opened': return isObj(b) && str(b.tuple) && str(b.formed) && str(b.own) && str(b.peer) && carried(b) && (b.from === undefined ? b.on === undefined : str(b.on)) && isTime(b.when) && e.content.length === 1
    case 'heard': return isObj(b) && str(b.tuple) && str(b.formed) && str(b.peer) && carried(b) && isTime(b.when) && e.content.length === 1
    // (a decision a device held down about the identifiers of one side of one tuple: the kept entries it had
    // before it, and either the one it takes, with the identifier and the full head of its log, or that it leaves
    // the matter open; the earlier decisions it replaces. No content.)
    case 'settled': return isObj(b) && (b.side === 'own' || b.side === 'peer') && str(b.tuple) && str(b.formed) && texts(b.candidates) && texts(b.replaces) && isTime(b.when) && e.content.length === 0 &&
      (b.result === 'taken' ? str(b.taken) && str(b.did) && str(b.head) : b.result === 'open' && b.taken === undefined && b.did === undefined && b.head === undefined)
    case 'member.add': return isObj(b) && typeof b.member === 'string'
    default: return true
  }
}
const founderOf = (root: Entry): string => { const b = root.body; if (!isObj(b) || typeof b.founder !== 'string') throw new Error('the genesis names no founder'); return b.founder }

// ── the devices of a person ──────────────────────────────────────────────

export type Cap = 'write' | 'manage'
export interface DevicesView {
  /** each admitted device key, with what it may do, whether an entry removed it, and whether two admissions of
   *  it stand beside one another */
  devices: Record<string, { caps: Cap[], removed: boolean, disputed: boolean }>
  /** the settings as they stand: per field, the entry of greatest rank among those in effect */
  settings: Record<string, { value: unknown, by: string }>
  /** what devices took in from outside and decided, in the one order: the entries of kind `received` in effect
   *  (what such an entry says is read by receive.ts) */
  received: Entry[]
  /** the acknowledgements devices held down as sent: the entries of kind `acked` in effect */
  acked: Entry[]
  /** what the person did and took in, to be applied by every device in this order: the entries of kind `act` and
   *  `took` in effect (read by encounter.ts) */
  replay: Entry[]
  /** the entries of kind `took` a device gave up (`gone`), in the one order: they are applied by nobody. What they
   *  say of the document (its kind, the time, the name of its content) is still there to read. */
  given: Entry[]
  /** what devices held down for a later identifier of a relationship: the entries of kind `opened` (this person's
   *  own opening for a tuple) and `heard` (the other side's) in effect (read by keeps.ts) */
  kept: Entry[]
  /** the decisions devices held down about such identifiers: the entries of kind `settled` in effect (read by
   *  keeps.ts; this rule set does not read what they say) */
  settled: Entry[]
  /** the entries that have no effect because they were written beside the removal of their writer, in the one
   *  order: what they say counts for nothing, what they carry (a friend's original, say) is still there to read */
  fallen: Entry[]
  judged: Judged[]
}
interface Admission { id: string, device: string, caps: Cap[], by: string }

/** The rule set of a person's own devices. Kinds: `person` (the genesis: it names the founder key), `admit`
 *  {device, caps}, `remove` {device}, `set` {field, value}, `received` (a document a device took in, with what it
 *  decided, and its original as the one content: any device that may write), `acked` (an acknowledgement a device
 *  sent for a document: any device that may write), `act` and `took` (what the person did and took in, for the
 *  other devices to apply: any device that may write), `gone` {entry} (a device gives up a document taken in whose
 *  content is gone: any device that may write), `opened` and `heard` (an identifier's log for a tuple, the
 *  person's own or the other side's: any device that may write), `settled` (a decision about such identifiers:
 *  any device that may write), `join`.
 *
 *  - The founder key is no device. It admits and removes, and does nothing else; it cannot be admitted, and it
 *    cannot be removed.
 *  - Who manages: the founder key, and a device the founder key admitted with `manage`. A device cannot pass
 *    `manage` on: an admission by a device gives `write` at most. (Decided 24 Nov: the main device couples and
 *    removes.)
 *  - A device acts only under an admission that stands before the entry. Two admissions of one device of which
 *    neither stands before the other never add up: the device has what both give. An admission that has another
 *    of the same device before it replaces that one.
 *  - An entry of a removed device that comes after the removal has no effect. One written beside the removal
 *    (neither stands before the other) has none either: the removal has it (decided 24 Dec 2026). A removal
 *    written beside the removal of its writer stands, and is marked. One written before the removal (the removal
 *    comes after it) is simply in effect.
 *  - The right to manage comes from the founder key alone: what a device's admission of another says changes
 *    nothing about it.
 *  - A `join` brings heads together and has no effect of its own, whoever wrote it. */
export function devices (r: Replica): DevicesView {
  // Twice: first for the removals in effect, then for all else with those known. Whether a removal is in effect
  // hangs on what stands before it alone (the right to manage comes from the founder key, and a removal beside
  // the removal of its writer stands), so the first reading has them as they are.
  const first = read(r, null).removals
  const second = read(r, first)
  // (what the second reading is built on: it has the removals the first one had)
  if (first.length !== second.removals.length || first.some((x, i) => x.id !== (second.removals[i] as Removal).id)) throw new Error('the removals in effect are not the same in both readings')
  return second.view
}
interface Removal { id: string, device: string }
function read (r: Replica, known: Removal[] | null): { view: DevicesView, removals: Removal[] } {
  const founder = founderOf(rootOf(r, 'person'))
  const admissions: Admission[] = []
  const removals: Removal[] = []
  const settings: Record<string, { value: unknown, by: string }> = {}
  const received: Entry[] = []
  const acked: Entry[] = []
  const replay: Entry[] = []
  const gone = new Set<string>()
  const kept: Entry[] = []
  const settled: Entry[] = []
  const fallen: Entry[] = []
  const judged: Judged[] = []
  /** of the admissions of one device, those no later one of them replaces: an admission that has another before it
   *  stands in its place (so the founder key can give a device `manage`, or take it away); admissions beside each
   *  other all stand, and the device has what all of them give */
  const standing = (of: Admission[]): Admission[] => of.filter((a) => !of.some((x) => x !== a && before(r, r.accepted[x.id] as Entry).has(a.id)))
  /** what admissions give: to write, what all of them give; to manage, what all of the founder key's give, if
   *  there is one (a device neither gives that right nor takes it) */
  const capsOf = (all: Admission[]): Cap[] => {
    const mine = standing(all)
    const founders = standing(all.filter((a) => a.by === founder))
    return [...(mine.length && mine.every((a) => a.caps.includes('write')) ? ['write'] : []), ...(founders.length && founders.every((a) => a.caps.includes('manage')) ? ['manage'] : [])] as Cap[]
  }
  /** what a key may do at an entry: by the admissions and removals that stand before the entry */
  const capsAt = (key: string, e: Entry): { caps: Cap[], removedBefore: boolean } => {
    if (key === founder) return { caps: ['manage'], removedBefore: false }
    const b = before(r, e)
    const mine = admissions.filter((a) => a.device === key && b.has(a.id))
    const removedBefore = removals.some((x) => x.device === key && b.has(x.id))
    return { caps: capsOf(mine), removedBefore }
  }
  for (const e of order(r)) {
    const say = (effect: Judged['effect']): void => { judged.push({ id: e.id, kind: e.kind, writer: e.writer, effect }) }
    if (e.id === r.log) { say('in effect'); continue }
    if (e.kind === 'join') { say('structure only'); continue }
    if (!['admit', 'remove', 'set', 'received', 'acked', 'act', 'took', 'gone', 'opened', 'heard', 'settled'].includes(e.kind)) { say('no effect: a kind this rule set does not know'); continue }
    const { caps, removedBefore } = capsAt(e.writer, e)
    if (removedBefore) { say('no effect: its writer was removed before it'); continue }
    // Beside the removal of its writer (neither stands before the other): the removal has it. A removal itself
    // stands. Asked last, of an entry that would otherwise be in effect: only such an entry has fallen.
    const beside = (): boolean => {
      if (known === null || e.kind === 'remove') return false
      const b = before(r, e)
      if (!known.some((x) => x.device === e.writer && !b.has(x.id) && !before(r, r.accepted[x.id] as Entry).has(e.id))) return false
      fallen.push(e); say('no effect: written beside the removal of its writer')
      return true
    }
    const need: Cap = ['set', 'received', 'acked', 'act', 'took', 'gone', 'opened', 'heard', 'settled'].includes(e.kind) ? 'write' : 'manage'
    if (!caps.includes(need)) { say(`no effect: its writer may not ${need} at this place`); continue }
    // what an act says is read only where it has the form of its kind: anything else has no effect, and does not
    // stand in the way of reading the rest of the log
    if (!wellFormed(e)) { say('no effect: not the form of its kind'); continue }
    if (e.kind === 'admit') {
      const b = e.body as { device: string, caps: Cap[] }
      if (b.device === founder) { say('no effect: the founder key is no device'); continue }
      if (e.writer !== founder && b.caps.includes('manage')) { say('no effect: a device does not pass on the right to manage'); continue }
      if (beside()) continue
      admissions.push({ id: e.id, device: b.device, caps: b.caps, by: e.writer }); say('in effect'); continue
    }
    if (e.kind === 'remove') {
      const device = (e.body as { device: string }).device
      if (device === founder) { say('no effect: the founder key is no device'); continue }
      removals.push({ id: e.id, device }); say('in effect'); continue
    }
    if (beside()) continue
    if (e.kind === 'received') { received.push(e); say('in effect'); continue }
    if (e.kind === 'acked') { acked.push(e); say('in effect'); continue }
    if (e.kind === 'act' || e.kind === 'took') { replay.push(e); say('in effect'); continue }
    if (e.kind === 'gone') {
      // (it speaks of a document a device took in, and of one its writer had seen: the entry stands before it)
      const named = (e.body as { entry: string }).entry
      if (r.accepted[named]?.kind !== 'took' || !before(r, e).has(named)) { say('no effect: names no document taken in before it'); continue }
      gone.add(named); say('in effect'); continue
    }
    if (e.kind === 'opened' || e.kind === 'heard') { kept.push(e); say('in effect'); continue }
    if (e.kind === 'settled') { settled.push(e); say('in effect'); continue }
    const b = e.body as { field: string, value: unknown }
    put(settings, b.field, { value: b.value, by: e.id })
    say('in effect')
  }
  // An entry in effect whose writer was removed by an entry that neither stands before it nor after it: written
  // beside the removal. (Marked once all removals are known: the one order may put the removal on either side.)
  for (const j of judged) {
    if (j.effect !== 'in effect' || j.id === r.log) continue
    const e = r.accepted[j.id] as Entry
    const b = before(r, e)
    if (removals.some((x) => x.device === e.writer && x.id !== e.id && !b.has(x.id) && !before(r, r.accepted[x.id] as Entry).has(e.id))) j.note = 'written beside the removal of its writer'
  }
  // A document given up is applied by nobody: it leaves the line, wherever the giving up stands in the one order.
  const given = replay.filter((e) => gone.has(e.id))
  for (const e of given) {
    replay.splice(replay.indexOf(e), 1)
    const j = judged.find((x) => x.id === e.id) as Judged
    j.effect = 'no effect: given up, its content is gone'
  }
  const view: DevicesView['devices'] = {}
  for (const a of admissions) {
    const all = admissions.filter((x) => x.device === a.device)
    put(view, a.device, {
      caps: capsOf(all),
      removed: removals.some((x) => x.device === a.device),
      disputed: all.some((x) => all.some((y) => x !== y && !before(r, r.accepted[x.id] as Entry).has(y.id) && !before(r, r.accepted[y.id] as Entry).has(x.id))),
    })
  }
  return { view: { devices: view, settings, received, acked, replay, given, kept, settled, fallen, judged }, removals }
}

// ── a group of members ───────────────────────────────────────────────────

export interface GroupView { members: string[], judged: Judged[] }
/** A group: `group` (the genesis: the founding member), `member.add` {member}, `member.leave`, `join`. A member
 *  adds a member if it was a member by what stands before the entry. Leaving is for good in this stand-in: who
 *  left is no member again, and adding it after its leave has no effect. (An addition written beside the leave,
 *  neither before the other, is in effect as an act and changes nothing either: the leave holds.) */
export function group (r: Replica): GroupView {
  const root = rootOf(r, 'group')
  const adds: Array<{ id: string, member: string }> = [{ id: root.id, member: founderOf(root) }]
  const leaves: Array<{ id: string, member: string }> = []
  const judged: Judged[] = []
  const memberAt = (key: string, e: Entry): boolean => { const b = before(r, e); return adds.some((a) => a.member === key && (a.id === r.log || b.has(a.id))) && !leaves.some((l) => l.member === key && b.has(l.id)) }
  for (const e of order(r)) {
    const say = (effect: Judged['effect']): void => { judged.push({ id: e.id, kind: e.kind, writer: e.writer, effect }) }
    if (e.id === r.log) { say('in effect'); continue }
    if (e.kind === 'join') { say('structure only'); continue }
    if (!['member.add', 'member.leave'].includes(e.kind)) { say('no effect: a kind this rule set does not know'); continue }
    if (!memberAt(e.writer, e)) { say('no effect: its writer was no member at this place'); continue }
    if (!wellFormed(e)) { say('no effect: not the form of its kind'); continue }
    if (e.kind === 'member.add' && leaves.some((l) => l.member === (e.body as { member: string }).member && before(r, e).has(l.id))) { say('no effect: this member left before it'); continue }
    if (e.kind === 'member.add') { adds.push({ id: e.id, member: (e.body as { member: string }).member }); say('in effect'); continue }
    leaves.push({ id: e.id, member: e.writer }); say('in effect')
  }
  const members = [...new Set(adds.map((a) => a.member))].filter((m) => !leaves.some((l) => l.member === m)).sort()
  return { members, judged }
}

/** what a log comes to, by the one rule set its genesis names */
export function judge (r: Replica): Judged[] {
  const kind = (r.accepted[r.log] as Entry).kind
  if (kind === 'person') return devices(r).judged
  if (kind === 'group') return group(r).judged
  throw new Error(`no rule set for a log that begins with "${kind}"`)
}

// ── whom a replica may hand entries to ───────────────────────────────────

/** Whom a replica of a person's log may hand entries and contents to: the devices its own view has as admitted
 *  and not removed, and nobody else: not a friend, not a member of a group, not a device that is not admitted,
 *  not the founder key (which is no device). For a log that is no person's there is no such list here. */
export function reach (r: Replica): string[] {
  if ((r.accepted[r.log] as Entry).kind !== 'person') return []
  const v = devices(r)
  return Object.entries(v.devices).filter(([, d]) => !d.removed).map(([key]) => key).sort()
}
/** the gate of a person's log, asked for every page, every repair and every content */
export const mayServe: Gate = (giver, to) => reach(giver).includes(to)
