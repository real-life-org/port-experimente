// A person as a writer in a log that is not her directory: the log of a relation, of an app's data, of a group.
// One rule set for both ways her devices may stand there:
//   - one key per device (the other side sees the devices), or
//   - one key the devices share (the other side sees one writer).
// Either way the log's genesis names a control key and the keys in use, and only the control key changes the keys.
// Rights are judged by what stands before an entry, as in log-foundation/rules.ts. Keys are names here: the bench
// has no signatures, the writer of an entry is the key it was written with.
import { closure, order, type Entry, type Replica } from '../log-foundation/graph'
import type { Judged } from '../log-foundation/rules'

/** a rule that is wrong on purpose, to see the bench fail at the step it names */
export type Wrong = 'a key in use changes the keys' | 'by arrival' | 'the first change has it' | 'beside a change of the control counts' | 'beside a change of the keys counts' | 'only the control key lets a device in'

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x)
/** a note says a text, and may name the note it is written for */
const noteForm = (x: unknown): x is { text: string, again?: string } => isObj(x) && typeof x.text === 'string' && (x.again === undefined || (typeof x.again === 'string' && x.again !== ''))
/** what a device held down of a document it took in: the document, the line it came on (both parts), the tuple
 *  it was addressed to, what the device decided and on what day. The original is the entry's one content. */
const receivedForm = (b: unknown, e: Entry): boolean => isObj(b) && typeof b.doc === 'string' && isObj(b.via) && typeof b.via.domain === 'string' && typeof b.via.nonce === 'string' && typeof b.tuple === 'string' && (b.outcome === 'taken' || b.outcome === 'hidden: blocked') && Number.isInteger(b.day) && e.content.length === 1
/** The kinds any key in use writes, each with its form. One rule for all of them: the key was in use at the
 *  entry's place, and beside a change that drops the key the entry has no effect. */
export const SAYS: Record<string, (b: unknown, e: Entry) => boolean> = {
  note: (b) => noteForm(b),
  received: receivedForm,
  acked: (b, e) => isObj(b) && typeof b.doc === 'string' && e.content.length === 0,
  block: (b, e) => isObj(b) && typeof b.on === 'boolean' && e.content.length === 0,
  sent: (b, e) => isObj(b) && typeof b.msg === 'string' && b.msg !== '' && typeof b.tuple === 'string' && b.tuple !== '' && e.content.length === 1,
  // the history of a tuple (tuples.ts): it came to be, with both anchors as formed; what a device's holder holds
  // it as; the person removed the contact; the tuples of another log of hers belong to this relationship from here
  formed: (b, e) => isObj(b) && typeof b.tuple === 'string' && b.tuple !== '' && typeof b.own === 'string' && b.own !== '' && typeof b.other === 'string' && b.other !== '' && e.content.length === 0,
  state: (b, e) => isObj(b) && typeof b.tuple === 'string' && b.tuple !== '' && (b.to === 'in use' || b.to === 'set aside') && e.content.length === 0,
  // (plain, or naming the tuples it reached: a list, not empty, of a log, a label and the `formed` entries of the
  // tuple that the device had, each; no tuple twice)
  removed: (b, e) => isObj(b) && e.content.length === 0 && (Object.keys(b).length === 0 || (Object.keys(b).length === 1 && Array.isArray(b.tuples) && b.tuples.length > 0
    && b.tuples.every((t: unknown) => isObj(t) && Object.keys(t).length === 3 && typeof t.log === 'string' && t.log !== '' && typeof t.label === 'string' && t.label !== '' && names(t.formed) && t.formed.length > 0)
    && new Set(b.tuples.map((t: any) => JSON.stringify([t.log, t.label]))).size === b.tuples.length)),
  joined: (b, e) => isObj(b) && typeof b.log === 'string' && b.log !== '' && e.log !== b.log && names(b.heads) && b.heads.length > 0 && e.content.length === 0,
  // answering a request to become contacts (answer.ts): the request as a device took it in; the person accepts,
  // and the entry holds the one answer document as its content, so it is the release to send; she declines; a
  // device takes the sending over
  asked: (b, e) => isObj(b) && Object.keys(b).length === 1 && typeof b.request === 'string' && b.request !== '' && e.content.length === 0,
  accepted: (b, e) => isObj(b) && Object.keys(b).length === 1 && typeof b.request === 'string' && b.request !== '' && e.content.length === 1,
  declined: (b, e) => isObj(b) && Object.keys(b).length === 1 && typeof b.request === 'string' && b.request !== '' && e.content.length === 0,
  takeover: (b, e) => isObj(b) && Object.keys(b).length === 1 && typeof b.accepted === 'string' && b.accepted !== '' && e.content.length === 0,
  // what a device's holder holds of the relationship after an act or after taking it over (opener.ts): the
  // contact, and the holder's state as the entry's one content
  held: (b, e) => isObj(b) && Object.keys(b).length === 1 && typeof b.contact === 'string' && b.contact !== '' && e.content.length === 1,
  line: (b, e) => isObj(b) && isObj(b.via) && typeof b.via.domain === 'string' && typeof b.via.nonce === 'string' && typeof b.tuple === 'string' && b.tuple !== '' && typeof b.open === 'boolean' && e.content.length === 0,
}
const says = (kind: string): boolean => Object.hasOwn(SAYS, kind)
const names = (x: unknown): x is string[] => Array.isArray(x) && x.every((k) => typeof k === 'string' && k !== '') && new Set(x).size === x.length

/** `keys`: the keys in use by all the replica has. `control`: the control keys that stand, by the same.
 *  `dropped`: every key a change of the keys in effect dropped. */
export interface SideView { keys: string[], control: string[], judged: Judged[], dropped: string[] }

/** The rule set. Kinds: `side` (the genesis) {control, keys, root?, enter?}, `keys` {drop, add} (only a control key; it is
 *  no key in use and writes nothing else), `control` {drop, add} (only the root key, which writes nothing else),
 *  `note` {text, again?} (any key in use), `enter` {add} (any key in use), `join`. Five more kinds any key in
 *  use writes, under the rule of a note (`SAYS`): `received` (a document a device took in from the other party
 *  of a relation, with what it decided and the original as its one content), `acked` {doc} (an acknowledgement
 *  held down as sent), `block` {on} (the person blocks the other party, or no longer), `line` {via, tuple, open} (the other party may
 *  send on this line, for this tuple; or no longer), `sent` {msg, tuple} (what the person wrote to the other
 *  party, with the text as its one content).
 *  And four for the history of a tuple, read in tuples.ts: `formed`, `state`, `removed`, `joined`.
 *
 *  Three levels, as in the devices' rule set: the root key stands where the founder key stands there, a control
 *  key where the device that manages stands, the keys in use where the devices that write stand.
 *
 *  A `keys` may carry `sealed`: texts the rule set does not read (the new key, sealed to the devices that stay).
 *
 *  - A key is in use at an entry if it was added before the entry (by the genesis or a `keys` in effect) and no
 *    `keys` in effect that stands before the entry dropped it after that.
 *  - An entry written beside a `keys` in effect that drops its key (neither stands before the other) has no
 *    effect: the change has it (decided 24 Dec 2026). What stood before the change stays. Who wrote it and still
 *    holds a key in use writes it again, naming it (`again`); `lines` reads the two as one note.
 *  - In a log whose genesis says so (`enter: true`; the logs with a key per device), a key in use lets other keys
 *    in (`enter` {add}): so a device that stays brings a device in that the
 *    directory admits, in a log the device that manages has not reached. It drops nothing. Written beside a
 *    change that drops its writer's key it has no effect, like any entry. A key that a change of the keys dropped
 *    is not let in again, unless that change stands after the `enter` (then it is in use up to the change).
 *  - Two `keys` beside each other are both in effect: what either adds is in use, what either drops is dropped
 *    for all that comes after it.
 *  - A `control` in effect drops and adds control keys. A `keys` counts only if its control key was added before
 *    it and every `control` that drops that key stands after it: beside a change of the control, the change has
 *    it. (A key in other hands writes beside whatever it likes, for as long as it likes.) A control key that was
 *    dropped does not come back. Two `control` beside each other are both in effect.
 *  - No key has two of the three places. A `control` that adds a key the genesis has in use has no effect; a
 *    `keys` that adds the root key or a key any `control` in effect adds has none, wherever the two stand. */
export function side (r: Replica, wrong?: Wrong): SideView {
  const root = r.accepted[r.log] as Entry
  if (root.kind !== 'side') throw new Error(`this log begins with "${root.kind}" and is not judged as "side"`)
  const g = root.body as { control: string, keys: string[], root?: string, enter?: boolean }
  if (!isObj(g) || typeof g.control !== 'string' || !names(g.keys) || g.keys.includes(g.control)) throw new Error('a side names a control key and the keys in use, the control key not among them')
  if (g.root !== undefined && (typeof g.root !== 'string' || g.root === '' || g.root === g.control || g.keys.includes(g.root))) throw new Error('the root key of a side is a key of its own')
  if (g.enter !== undefined && typeof g.enter !== 'boolean') throw new Error('whether a side lets keys in by an entry is yes or no')
  let adds: Array<{ id: string, key: string }> = g.keys.map((key) => ({ id: r.log, key }))
  let drops: Array<{ id: string, key: string }> = []
  let judged: Judged[] = []
  // the control keys: who the genesis names, and what the root key made of it. A `control` depends on nothing but
  // its writer and its form, so all of them are read before anything else is judged.
  const controlForm = (e: Entry): boolean => { const b = e.body; return isObj(b) && names(b.drop) && names(b.add) && !b.add.some((k) => (b.drop as string[]).includes(k) || k === g.root || g.keys.includes(k)) }
  const cAdds: Array<{ id: string, key: string }> = [{ id: r.log, key: g.control }]
  const cDrops: Array<{ id: string, key: string }> = []
  for (const e of Object.values(r.accepted) as Entry[]) {
    if (e.id === r.log || e.kind !== 'control' || e.writer !== g.root || !controlForm(e)) continue
    const b = e.body as { drop: string[], add: string[] }
    for (const key of b.drop) cDrops.push({ id: e.id, key })
    for (const key of b.add) cAdds.push({ id: e.id, key })
  }
  /** whether a key is a control key at an entry: added before it, and no change that drops it stands before the
   *  entry or beside it (the wrong rule lets what stands beside such a change count) */
  const controls = (key: string, e: Entry, b: Set<string>): boolean => cAdds.some((a) => a.key === key && (a.id === r.log || b.has(a.id))) &&
    !cDrops.some((d) => d.key === key && (wrong === 'beside a change of the control counts' ? b.has(d.id) : !closure(r, [d.id]).has(e.id)))
  const arrived = Object.keys(r.accepted)
  // what stands before an entry; the wrong rule takes what arrived earlier instead
  const before = (e: Entry): Set<string> => wrong === 'by arrival' ? new Set(arrived.slice(0, arrived.indexOf(e.id))) : closure(r, e.prev)
  const inUse = (key: string, b: Set<string>): boolean => adds.some((a) => a.key === key && (a.id === r.log || b.has(a.id)) && !drops.some((d) => d.key === key && b.has(d.id) && (a.id === r.log || (wrong === 'by arrival' ? arrived.indexOf(a.id) < arrived.indexOf(d.id) : closure(r, [d.id]).has(a.id)))))
  // (the first change: the one that arrived first)
  const entries = wrong === 'by arrival' || wrong === 'the first change has it' ? arrived.map((id) => r.accepted[id] as Entry) : order(r)
  // Read twice: a `keys` depends on its control key and its form alone, so the first reading has every drop;
  // the second judges with them what a key in use lets in (a drop beside such an entry is known only then).
  let every: Array<{ id: string, key: string }> = []
  for (const reading of [1, 2]) {
   if (reading === 2) { every = drops; adds = g.keys.map((key) => ({ id: r.log, key })); drops = []; judged = [] }
   for (const e of entries) {
    const say = (effect: Judged['effect'], note?: string): void => { judged.push(note === undefined ? { id: e.id, kind: e.kind, writer: e.writer, effect } : { id: e.id, kind: e.kind, writer: e.writer, effect, note }) }
    if (e.id === r.log) { say('in effect'); continue }
    if (e.kind === 'join') { say('structure only'); continue }
    if (e.kind === 'control') { say(e.writer !== g.root ? 'no effect: only the root key changes the control' : controlForm(e) ? 'in effect' : 'no effect: not the form of its kind'); continue }
    const b = before(e)
    if (e.kind === 'keys') {
      const may = controls(e.writer, e, b) || (wrong === 'a key in use changes the keys' && inUse(e.writer, b))
      if (!may) { say(cAdds.some((a) => a.key === e.writer) ? 'no effect: its control key was replaced' : 'no effect: only the control key changes the keys'); continue }
      const body = e.body as { drop: string[], add: string[], sealed?: string[] }
      if (!isObj(body) || !names(body.drop) || !names(body.add) || (body.sealed !== undefined && !names(body.sealed)) || body.add.some((k) => k === g.root || cAdds.some((a) => a.key === k)) || body.add.some((k) => body.drop.includes(k))) { say('no effect: not the form of its kind'); continue }
      if (wrong === 'the first change has it' && body.drop.some((k) => drops.some((d) => d.key === k))) { say('no effect: its key was changed already'); continue }
      for (const key of body.drop) drops.push({ id: e.id, key })
      for (const key of body.add) adds.push({ id: e.id, key })
      say('in effect'); continue
    }
    if (e.kind === 'enter') {
      if (g.enter !== true) { say('no effect: this log lets no key in by an entry'); continue }
      if (wrong === 'only the control key lets a device in') { say('no effect: only the control key changes the keys'); continue }
      if (!inUse(e.writer, b)) { say('no effect: its key was not in use at this place'); continue }
      const body = e.body
      if (!isObj(body) || Object.keys(body).length !== 1 || !names(body.add) || body.add.length === 0 || body.add.some((k) => k === g.root || cAdds.some((a) => a.key === k))) { say('no effect: not the form of its kind'); continue }
      // (the change has it: beside a drop of its writer's key the entry lets nobody in)
      const beside = every.some((d) => d.key === e.writer && !b.has(d.id) && !closure(r, [d.id]).has(e.id))
      if (beside && wrong !== 'beside a change of the keys counts') { say('no effect: beside a change that drops its key'); continue }
      // (a key that was dropped does not come back this way: only a drop that has the entry before it leaves it)
      for (const key of body.add) if (!every.some((d) => d.key === key && !closure(r, [d.id]).has(e.id))) adds.push({ id: e.id, key })
      if (beside) say('in effect', 'beside a change that drops its key'); else say('in effect')
      continue
    }
    if (!says(e.kind)) { say('no effect: a kind this rule set does not know'); continue }
    if (!inUse(e.writer, b)) { say('no effect: its key was not in use at this place'); continue }
    if (!(SAYS[e.kind] as (b: unknown, e: Entry) => boolean)(e.body, e)) { say('no effect: not the form of its kind'); continue }
    say('in effect')
   }
  }
  // beside: a drop of the writer's key that neither stands before the entry nor after it
  if (wrong !== 'by arrival') {
    for (const j of judged) {
      if (!says(j.kind) || j.effect !== 'in effect') continue
      const b = closure(r, (r.accepted[j.id] as Entry).prev)
      if (!drops.some((d) => d.key === j.writer && !b.has(d.id) && !closure(r, [d.id]).has(j.id))) continue
      if (wrong === 'beside a change of the keys counts') j.note = 'beside a change that drops its key'
      else j.effect = 'no effect: beside a change that drops its key'
    }
  }
  const all = new Set(Object.keys(r.accepted))
  const keys = [...new Set(adds.map((a) => a.key))].filter((k) => inUse(k, all)).sort()
  const control = [...new Set(cAdds.map((a) => a.key))].filter((k) => !cDrops.some((d) => d.key === k)).sort()
  return { keys, control, judged, dropped: [...new Set(drops.map((d) => d.key))].sort() }
}

export type Outcome = 'yes' | 'no' | 'undetermined'

/** a rule of reading that is wrong on purpose */
export type WrongRead = 'again on its word'
export const FELL = 'no effect: beside a change that drops its key'

/** What who holds the log reads: the notes in effect, in the order of the log. `as` is the note a line stands for:
 *  the entry itself, or the note it names with `again`, and so on back to the first. An entry stands for the note
 *  it names only if that note stands before it, fell beside a change that dropped its key, and says the same.
 *  Otherwise it is a note of its own. An entry that has no effect for another reason (its key was not in use, it
 *  has not the form of a note) stands for nothing and is not followed. Of several lines that stand for one note the first is read. */
function reading (r: Replica, wrong?: WrongRead): { lines: Line[], first: (id: string) => string, effect: Map<string, string> } {
  const effect = new Map(side(r).judged.map((j) => [j.id, j.effect as string]))
  // only a note that counts, or would but for the change beside it, can be written for another; so can it be named
  const note = (id: string): { text: string, again?: string } | undefined => {
    const e = r.accepted[id]
    return e !== undefined && e.kind === 'note' && noteForm(e.body) && (effect.get(id) === 'in effect' || effect.get(id) === FELL) ? e.body : undefined
  }
  const first = (id: string): string => {
    const mine = note(id)
    if (mine?.again === undefined) return id
    const named = note(mine.again)
    if (named === undefined || !closure(r, (r.accepted[id] as Entry).prev).has(mine.again)) return id
    if (wrong !== 'again on its word' && (effect.get(mine.again) !== FELL || named.text !== mine.text)) return id
    return first(mine.again)
  }
  const lines: Line[] = []
  for (const e of order(r)) {
    if (e.kind !== 'note' || effect.get(e.id) !== 'in effect') continue
    const as = first(e.id)
    if (!lines.some((l) => l.as === as)) lines.push({ as, id: e.id, text: (e.body as { text: string }).text })
  }
  return { lines, first, effect }
}
export interface Line { as: string, id: string, text: string }
export const lines = (r: Replica, wrong?: WrongRead): Line[] => reading(r, wrong).lines

/** Whether the note an answer was given to stands, by the id the answer has (of the note as it was then, or of an
 *  entry written for it): `yes` if a line stands for the same note. `undetermined` if it fell beside a change
 *  that dropped its key and nothing stands for it: who wrote it may still write it again, and nobody can tell
 *  from the log whether it will. `no` otherwise: no note, not in this replica, or of a key that was not in use. */
export function stands (r: Replica, id: string): Outcome {
  const { lines, first, effect } = reading(r)
  const as = first(id)
  if (lines.some((l) => l.as === as)) return 'yes'
  return r.accepted[as]?.kind === 'note' && effect.get(as) === FELL ? 'undetermined' : 'no'
}

/** What the log shows of the person's devices to who holds it. `keysAtOnce`: the most keys in use at any place of
 *  the log: by all that stands before any entry, by all up to and with it, and by all the replica has (so two
 *  changes written beside each other count together, where an entry or the replica has both). With a key per
 *  device that is the devices. `sameKeyBeside`: whether two entries of one key stand beside each other, which one
 *  device does not write. Whether she has more than one device: `yes` if either shows it; otherwise `undetermined`
 *  (one key and one line may be one device or many that never wrote apart), never `no`.
 *
 *  Two devices that write the same with the same key from the same state write one and the same entry: nothing
 *  shows there. */
export function shows (r: Replica): { keysAtOnce: number, sameKeyBeside: boolean, moreThanOneDevice: Outcome } {
  const upTo = (ids: Set<string>): number => side({ ...r, accepted: Object.fromEntries([...ids].map((id) => [id, r.accepted[id] as Entry])) }).keys.length
  let keysAtOnce = upTo(new Set(Object.keys(r.accepted)))
  // every entry is a place: all that stands before it, and all up to and with it (a note or a join may be the
  // first to have two changes before it)
  for (const e of order(r)) keysAtOnce = Math.max(keysAtOnce, upTo(closure(r, [e.id])), e.prev.length > 1 ? upTo(closure(r, e.prev)) : 0)
  const notes = order(r).filter((e) => says(e.kind))
  const anc = new Map(notes.map((e) => [e.id, closure(r, e.prev)]))
  const sameKeyBeside = notes.some((a) => notes.some((c) => a.id < c.id && a.writer === c.writer && !(anc.get(a.id) as Set<string>).has(c.id) && !(anc.get(c.id) as Set<string>).has(a.id)))
  return { keysAtOnce, sameKeyBeside, moreThanOneDevice: keysAtOnce > 1 || sameKeyBeside ? 'yes' : 'undetermined' }
}
