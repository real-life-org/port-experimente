// Receiving from the other party of a relation, on the log of that relation (rule set side.ts), by several
// devices of one person that act without asking each other (RELATION.md). What log-foundation/receive.ts shows on
// one log of the person under the devices' rule set, here on a log per relation: a device is known there by its
// key, it is removed there by a change of the keys, and "the change has it" is what lets an entry fall.
//
// Run for logs with a key per device only. With one shared key the log does not say which device took a document
// in, and who acknowledges cannot be read from it.
import { randomBytes } from 'node:crypto'
import { contentId, copy, has, order, takeContent, type Entry, type Replica } from '../log-foundation/graph'
import { fetchContents } from '../log-foundation/exchange'
import { lineKey, lineOfTuple, SILENCE, type Doc, type Receipt, type Via } from '../log-foundation/receive'
import { deviceKey, directoryOf, put, serves, syncLog, table, under, type Log, type Person } from './many'
import { FELL, side } from './side'

/** `received`, `acked`: the entries of these kinds in effect, in the one order. `fallen`: the `received` that
 *  would be in effect but for a change beside them that drops their key. `blocked`: what the last `block` in
 *  effect says, in the one order (so every device with the same entries says the same). */
export interface RelationView { received: Entry[], acked: Entry[], fallen: Entry[], blocked: boolean, keys: string[], dropped: string[], lines: Record<string, Line>, contested: Entry[], fallenLines: Entry[], sent: Entry[], fallenSent: Entry[] }
/** A line the other party may send on, as the log says: the tuple it is for, whether it is open, and the key
 *  that first said so. */
export interface Line { via: Via, tuple: string, open: boolean, by: string }
/** rules of reading that are wrong on purpose */
export type WrongRead = 'a fallen entry decides' | 'a later entry moves a line'
export function relation (r: Replica, wrong?: WrongRead): RelationView {
  const v = side(r)
  const effect = new Map(v.judged.map((j) => [j.id, j.effect as string]))
  const all = order(r)
  const counts = (e: Entry): boolean => effect.get(e.id) === 'in effect' || (wrong === 'a fallen entry decides' && effect.get(e.id) === FELL)
  const blocks = all.filter((e) => e.kind === 'block' && counts(e))
  // A line is for the tuple the first entry in effect, in the one order, gives it. A later entry for the same
  // tuple opens or closes it. A later entry that gives it another tuple says nothing (`contested`): decisions
  // in the log name the line, and what they name does not change under them.
  const lines = table<Line>()
  const contested: Entry[] = []
  for (const e of all) {
    if (e.kind !== 'line' || !counts(e)) continue
    const b = e.body as { via: Via, tuple: string, open: boolean }
    const had = under(lines, lineKey(b.via))
    if (had === undefined || wrong === 'a later entry moves a line') lines[lineKey(b.via)] = { via: copy(b.via), tuple: b.tuple, open: b.open, by: had?.by ?? e.writer }
    else if (had.tuple === b.tuple) had.open = b.open
    else contested.push(e)
  }
  const sent = all.filter((e) => e.kind === 'sent' && counts(e))
  const msgOf = (e: Entry): string => (e.body as { msg: string }).msg
  return {
    sent,
    // (a `sent` that fell, for a message the log has no `sent` in effect for)
    fallenSent: wrong === 'a fallen entry decides' ? [] : all.filter((e) => e.kind === 'sent' && effect.get(e.id) === FELL && !sent.some((x) => msgOf(x) === msgOf(e))),
    lines,
    contested,
    fallenLines: wrong === 'a fallen entry decides' ? [] : all.filter((e) => e.kind === 'line' && effect.get(e.id) === FELL && under(lines, lineKey((e.body as { via: Via }).via)) === undefined),
    received: all.filter((e) => e.kind === 'received' && counts(e)),
    acked: all.filter((e) => e.kind === 'acked' && counts(e)),
    fallen: wrong === 'a fallen entry decides' ? [] : all.filter((e) => e.kind === 'received' && effect.get(e.id) === FELL),
    blocked: blocks.length > 0 && (blocks[blocks.length - 1] as Entry).body !== null && ((blocks[blocks.length - 1] as Entry).body as { on: boolean }).on,
    keys: v.keys,
    dropped: v.dropped,
  }
}

/** The world: one person, one of her logs as the log of a relation, the other party of it (the friend), and a
 *  mediator that keeps what the friend sent on a line until a device releases it. A friend whose document the
 *  mediator took does not send it again. `owes`: per device, the releases it still owes at the mediator (what
 *  only the device has). */
export interface World {
  p: Person
  i: number
  waiting: Record<string, Doc[]>
  friend: Record<string, { via: Via, status: 'accepted' | 'delivered', acks: Array<{ via: Via, from: string }> }>
  owes: Record<string, Array<{ line: string, doc: string }>>
  /** per device, the lines it can vouch for by itself and the tuple of each (what its own holder has of the
   *  encounter). A device that opens a line knows it; whether the other devices do is given to the bench. */
  knows: Record<string, Record<string, string>>
  /** what the other party got from the person: per message its text and how often it arrived. The other party
   *  takes a message once, by its id. */
  got: Record<string, { text: string, arrived: number }>
  /** per device, the messages it knows went out from it (what only the device has) */
  out: Record<string, string[]>
  day: number
}
/** What the bench can be made to do wrong, each to show what then breaks. */
export interface Wrong { sendsFirst?: boolean, nobodySendsInPlace?: boolean, takesAFallenMessageOnItsWord?: boolean, aNewIdWhenSentAgain?: boolean, tupleFromCaller?: string, adoptsFallenLine?: boolean, finishesOnlyOnAnOpenLine?: boolean, releaseFirst?: boolean, redecide?: boolean, ackOnTupleLine?: boolean, anyoneAcks?: boolean, takesAnewWithoutOriginal?: boolean, byTheDirectoryAlone?: boolean, read?: WrongRead }

export function world (p: Person, i: number): World {
  if (p.way !== 'a key per device') throw new Error('receiving is run on a log with a key per device: with one shared key the log does not say which device took a document in')
  if (p.logs[i] === undefined) throw new Error('no such log')
  return { p, i, waiting: table(), friend: table(), owes: table(), knows: table(), got: table(), out: table(), day: 0 }
}
/** An id nothing else has: a document of the other party, or a message of the person. Not a count kept by the
 *  world: a world made anew over a log that already holds messages would count from the start and give a new
 *  message the id of an old one. Only sending the same message again uses its id again. */
const fresh = (kind: 'm' | 'o'): string => `${kind}:${randomBytes(12).toString('hex')}`
const log = (w: World): Log => w.p.logs[w.i] as Log
const at = (w: World, device: string): Replica => log(w).at[device] as Replica
const receiptOf = (e: Entry): Receipt => e.body as Receipt
const originalOf = (e: Entry): string => e.content[0] as string
const sameLine = (a: Via, b: Via): boolean => lineKey(a) === lineKey(b)

/** Whether a device may take in and acknowledge now. Two things, both by what the device itself has: its
 *  directory has it as a device that stands and may write, and by its replica of the log its key is in use
 *  there. A device that has heard of its removal in the directory stops before the log says so; a device whose
 *  key the log does not have yet (admitted, not let in) takes nothing in, for its entry would have no effect. */
export function stands (w: World, device: string, wrong: Wrong = {}): boolean {
  const dir = w.p.dir[device]
  const mine = dir === undefined ? undefined : under(directoryOf(dir).devices, device)
  if (mine === undefined || mine.removed || !mine.caps.includes('write')) return false
  if (wrong.byTheDirectoryAlone === true) return true
  // (a device that has nothing of the log, as after a recovery that left the log missing, does not stand there)
  const r = log(w).at[device]
  return r !== undefined && relation(r).keys.includes(deviceKey(w.i, device))
}

/** the friend sends on a line: the mediator takes the document, and from then on the friend does not send again */
export function friendSends (w: World, text: string, via: Via): Doc {
  const doc = { id: fresh('m'), text }
  ;(w.waiting[lineKey(via)] ??= []).push(doc)
  w.friend[doc.id] = { via: copy(via), status: 'accepted', acks: [] }
  return doc
}

/** the device can vouch for this line by itself: it is for this tuple */
export function learns (w: World, device: string, tuple: string, via: Via = lineOfTuple(tuple)): void { (w.knows[device] ??= table<string>())[lineKey(via)] = tuple }

export type Said = 'said' | 'no standing' | 'not said: the entry would have no effect' | 'not said: the line is for another tuple' | 'no line'
/** writes a `line` entry: asked of the rule set on a copy first, written only if it says what it is meant to */
function sayLine (w: World, device: string, via: Via, tuple: string, open: boolean): Said {
  const key = deviceKey(w.i, device)
  const trial = copy(at(w, device))
  const e = put(trial, key, 'line', { via: copy(via), tuple, open })
  const v = relation(trial)
  if (v.contested.some((x) => x.id === e.id)) return 'not said: the line is for another tuple'
  const now = under(v.lines, lineKey(via))
  if (now === undefined || now.tuple !== tuple || now.open !== open) return 'not said: the entry would have no effect'
  const l = log(w)
  l.sent.push(put(at(w, device), key, 'line', { via: copy(via), tuple, open }, l))
  return 'said'
}
/** A device that stands says in the log that the other party may send on a line, for a tuple. It knows the line
 *  by itself from then on. */
export function opens (w: World, device: string, tuple: string, via: Via = lineOfTuple(tuple), wrong: Wrong = {}): Said {
  if (!stands(w, device, wrong)) return 'no standing'
  const said = sayLine(w, device, via, tuple, true)
  if (said === 'said') learns(w, device, tuple, via)
  return said
}
/** A device that stands closes a line the log has: documents on it are no longer taken in. */
export function closes (w: World, device: string, via: Via, wrong: Wrong = {}): Said {
  if (!stands(w, device, wrong)) return 'no standing'
  const line = under(relation(at(w, device)).lines, lineKey(via))
  return line === undefined ? 'no line' : sayLine(w, device, via, line.tuple, false)
}
/** What became of a line only fallen entries name, at this device: `said anew` (the device can vouch for the line
 *  by itself and held it down under its own key, with the tuple it knows), `not known here` (it cannot: what a
 *  removed device said beside its removal is not taken on its word). */
export type LineAnew = 'said anew' | 'not known here'
export function linesAnew (w: World, device: string, wrong: Wrong = {}): Record<string, LineAnew> {
  const out = table<LineAnew>()
  if (!stands(w, device, wrong)) return out
  for (const e of relation(at(w, device)).fallenLines) {
    const b = e.body as { via: Via, tuple: string }
    const k = lineKey(b.via)
    if (out[k] === 'said anew') continue
    const tuple = under(w.knows[device] ?? table<string>(), k) ?? (wrong.adoptsFallenLine === true ? b.tuple : undefined)
    out[k] = tuple !== undefined && sayLine(w, device, b.via, tuple, true) === 'said' ? 'said anew' : 'not known here'
  }
  return out
}
/** What a device shows of the lines: those the log has, and those only fallen entries name. */
export function linesShown (w: World, device: string): Array<{ via: Via, tuple: string, state: 'open' | 'closed' | 'fell: to say anew' | 'fell: not known here' }> {
  const v = relation(at(w, device))
  const known = w.knows[device] ?? table<string>()
  const fell = new Map<string, { via: Via, tuple: string }>()
  for (const e of v.fallenLines) { const b = e.body as { via: Via, tuple: string }; if (!fell.has(lineKey(b.via))) fell.set(lineKey(b.via), b) }
  return [
    ...Object.values(v.lines).map((l) => ({ via: l.via, tuple: l.tuple, state: l.open ? 'open' as const : 'closed' as const })),
    ...[...fell].map(([k, b]) => { const mine = under(known, k); return mine === undefined ? { via: b.via, tuple: b.tuple, state: 'fell: not known here' as const } : { via: b.via, tuple: mine, state: 'fell: to say anew' as const } }),
  ]
}

/** The tuple of a document the log has a decision in effect for. `now`: the tuple the log gives the document's
 *  line now, the same on every device with the same entries; this is the one to read. `said`: what the decision
 *  recorded, which is what the deciding device's log gave the line at that moment. The two differ where two
 *  devices gave one line to two tuples without asking each other and one took a document in before it heard of
 *  the other's entry. `now` is undefined where the log has no line for it any more (the line fell). */
export function tupleOf (w: World, device: string, doc: string): { now: string | undefined, said: string[] } | undefined {
  const v = relation(at(w, device))
  const es = v.received.filter((e) => receiptOf(e).doc === doc)
  if (es.length === 0) return undefined
  return { now: under(v.lines, lineKey(receiptOf(es[0] as Entry).via))?.tuple, said: [...new Set(es.map((e) => receiptOf(e).tuple))] }
}

export type Picked = 'no line' | 'line closed' | 'nothing waits' | 'held down' | 'known' | 'down' | 'no standing' | 'not held: the entry would have no effect'

/** Holds a new decision for a document down. The one place a new decision is written, so the one place that asks
 *  whether the other party may send on the line: only on a line the device's log has now, open, and for the tuple
 *  the log names (lines only fallen entries name are said anew first, where the device can vouch for them). The
 *  entry is asked of the rule set on a copy first and written only if it would be in effect. */
type Held = 'held' | 'no line' | 'line closed' | 'no effect'
function hold (w: World, device: string, doc: string, via: Via, text: string, wrong: Wrong = {}): Held {
  linesAnew(w, device, wrong)
  const v = relation(at(w, device), wrong.read)
  const line = under(v.lines, lineKey(via))
  if (wrong.tupleFromCaller === undefined) { if (line === undefined) return 'no line'; if (!line.open) return 'line closed' }
  const receipt: Receipt = { doc, via: copy(via), tuple: wrong.tupleFromCaller ?? (line as Line).tuple, outcome: v.blocked ? 'hidden: blocked' : 'taken', day: w.day }
  const key = deviceKey(w.i, device)
  const trial = copy(at(w, device))
  const e = put(trial, key, 'received', receipt, undefined, [text])
  if (!relation(trial).received.some((x) => x.id === e.id)) return 'no effect'
  const l = log(w)
  l.sent.push(put(at(w, device), key, 'received', receipt, l, [text]))
  return 'held'
}

/** A device picks up what waits on a line. Whether the other party may send there, and for which tuple, is what
 *  the device's log says now: on a line the log does not have, or has closed, the device takes nothing in, owes
 *  nothing and says nothing; the document stays where it waits. Then, in this order: it decides by what its log
 *  says now; it writes the entry with the original as its content; only then it owes the release. `stop`: the device goes down there.
 *  A document the log has a decision for gets no second entry from a device that has that decision; the device
 *  makes sure of the original before it owes the release. */
export function pickUp (w: World, device: string, via: Via, opts: { stop?: 'before the entry' | 'after the entry', wrong?: Wrong } = {}): Picked {
  const doc = (w.waiting[lineKey(via)] ?? [])[0]
  if (!doc) return 'nothing waits'
  if (!stands(w, device, opts.wrong) || log(w).at[device] === undefined) return 'no standing'
  // A document the log has a decision in effect for, with this original and on this line, is the device's to
  // finish (make sure of the original, release) whatever became of the line since: the line is asked for a new
  // decision only. For that it is asked here, before anything else happens: on a line the log does not have, a
  // device does nothing at all.
  const decided = opts.wrong?.finishesOnlyOnAnOpenLine !== true && relation(at(w, device)).received.some((e) => receiptOf(e).doc === doc.id && originalOf(e) === contentId(doc.text) && sameLine(receiptOf(e).via, via))
  if (!decided) {
    linesAnew(w, device, opts.wrong)
    const line = under(relation(at(w, device), opts.wrong?.read).lines, lineKey(via))
    if (opts.wrong?.tupleFromCaller === undefined) { if (line === undefined) return 'no line'; if (!line.open) return 'line closed' }
  }
  if (opts.wrong?.releaseFirst === true) release1(w, lineKey(via), doc.id)
  if (opts.stop === 'before the entry') return 'down'
  const r = at(w, device)
  const v = relation(r)
  const original = contentId(doc.text)
  const known = v.received.some((e) => receiptOf(e).doc === doc.id && originalOf(e) === original && sameLine(receiptOf(e).via, via))
  if (known) takeContent(r, original, doc.text)
  else if (hold(w, device, doc.id, via, doc.text, opts.wrong) !== 'held') return 'not held: the entry would have no effect'
  if (opts.stop === 'after the entry') return 'down'
  const owes = (w.owes[device] ??= [])
  if (opts.wrong?.releaseFirst !== true && !owes.some((o) => o.line === lineKey(via) && o.doc === doc.id)) owes.push({ line: lineKey(via), doc: doc.id })
  return known ? 'known' : 'held down'
}
const release1 = (w: World, line: string, doc: string): boolean => { const had = (w.waiting[line] ?? []).some((x) => x.id === doc); w.waiting[line] = (w.waiting[line] ?? []).filter((x) => x.id !== doc); return had }

/** The device releases at the mediator what it picked up and held down. Whether it may is asked again now: a
 *  device that has heard of its removal since releases nothing. Its decision may have fallen since (written
 *  beside the change that dropped its key): it releases only a document its log has a decision in effect for.
 *  How many documents the mediator let go of on this call. */
export function release (w: World, device: string, wrong: Wrong = {}): number {
  const owed = w.owes[device] ?? []
  w.owes[device] = []
  if (!stands(w, device, wrong)) return 0
  takeAnew(w, device, wrong)
  const v = relation(at(w, device), wrong.read)
  return owed.filter((o) => v.received.some((e) => receiptOf(e).doc === o.doc) && release1(w, o.line, o.doc)).length
}

/** What became of a document a fallen entry names, at this device: `taken anew` (the device has the original and
 *  held down its own decision), `decided` (the log has a decision in effect for it already), `no original here`
 *  (the device has the entry and not what it speaks of: it holds nothing down and says nothing to the friend),
 *  `no line here` (the line the entry names is none the device's log has open: the device keeps the original,
 *  holds nothing down and says nothing to the friend; asked again once the log has the line, it takes it anew). */
export type Anew = 'taken anew' | 'decided' | 'no original here' | 'no line here'

/** A device that stands takes in anew what fallen entries carry. A `received` written beside the change that
 *  dropped its writer's key decides nothing, and the original it names is still the friend's. For each such
 *  entry the device has the original of, and whose document the log has no decision for, it holds down its own
 *  decision, by what its log says now: on the line the entry names, if the log has that line open, and for the
 *  tuple the log gives the line, not the one the fallen entry names. Nothing is released: the
 *  mediator may have let go already. Per document what became of it. */
export function takeAnew (w: World, device: string, wrong: Wrong = {}): Record<string, Anew> {
  const out = table<Anew>()
  if (!stands(w, device, wrong)) return out
  for (const e of relation(at(w, device)).fallen) {
    const r = at(w, device)
    const v = relation(r)
    const rc = receiptOf(e)
    // (what this call took anew stays said so, also where a second fallen entry names the same document)
    if (out[rc.doc] === 'taken anew') continue
    if (v.received.some((x) => receiptOf(x).doc === rc.doc)) { out[rc.doc] = 'decided'; continue }
    const text = r.contents[originalOf(e)]
    if (text === undefined && wrong.takesAnewWithoutOriginal !== true) { out[rc.doc] = 'no original here'; continue }
    // (wrong on purpose: a decision for a document the device cannot show, under a text that stands in for it)
    const held = hold(w, device, rc.doc, rc.via, text ?? `(the original of ${rc.doc})`, wrong)
    if (held === 'held') out[rc.doc] = 'taken anew'
    else if (held !== 'no effect') out[rc.doc] = 'no line here'
  }
  return out
}

export interface Owed { doc: string, via: Via, for: string }
/** The acknowledgements a device owes now, from its replica alone: for every document the log has a decision in
 *  effect for and no acknowledgement in effect; by the device that took it in (where two did, the first in the
 *  one order); or by another device, if the key of the one that took it in was dropped or it took nothing in
 *  for `SILENCE` days. Each with the line the document came in on, and only for a document whose original the
 *  device has. A device that does not stand owes nothing. */
export function owedAcks (w: World, device: string, wrong: Wrong = {}): Owed[] {
  if (!stands(w, device, wrong)) return []
  const r = at(w, device)
  const v = relation(r, wrong.read)
  const mine = deviceKey(w.i, device)
  const lastWrote = (key: string): number => Math.max(-Infinity, ...v.received.filter((e) => e.writer === key).map((e) => receiptOf(e).day))
  const done = new Set(v.acked.map((e) => (e.body as { doc: string }).doc))
  const out: Owed[] = []
  const seen = new Set<string>()
  for (const e of v.received) {
    const rc = receiptOf(e)
    if (seen.has(rc.doc)) continue
    seen.add(rc.doc)
    if (done.has(rc.doc) || !has(r.contents, originalOf(e))) continue
    const inPlace = e.writer !== mine && ((v.dropped.includes(e.writer) && !v.keys.includes(e.writer)) || w.day - lastWrote(e.writer) > SILENCE)
    if (e.writer === mine || inPlace || wrong.anyoneAcks === true) out.push({ doc: rc.doc, via: rc.via, for: e.writer })
  }
  return out
}

/** A device sends the acknowledgements it owes and holds each down as sent, so that no device owes it again. The
 *  friend takes an acknowledgement only on the line it sent the document on (both parts); the first that arrives
 *  there makes the document delivered. `stop`: the device goes down after sending and before holding down. */
export function acknowledge (w: World, device: string, opts: { wrong?: Wrong, stop?: 'after sending' } = {}): Array<{ doc: string, via: Via }> {
  const sent: Array<{ doc: string, via: Via }> = []
  const l = log(w)
  for (const o of owedAcks(w, device, opts.wrong)) {
    const rc = receiptOf(relation(at(w, device), opts.wrong?.read).received.find((e) => receiptOf(e).doc === o.doc) as Entry)
    const via = opts.wrong?.ackOnTupleLine === true ? lineOfTuple(rc.tuple) : copy(o.via)
    const f = w.friend[o.doc]
    if (f) { f.acks.push({ via, from: device }); if (sameLine(via, f.via)) f.status = 'delivered' }
    sent.push({ doc: o.doc, via })
    if (opts.stop !== 'after sending') l.sent.push(put(at(w, device), deviceKey(w.i, device), 'acked', { doc: o.doc }, l))
  }
  return sent
}

/** the person blocks the other party on a device, or no longer: an entry in the log of the relation */
export function block (w: World, device: string, on: boolean): Entry {
  const l = log(w)
  const e = put(at(w, device), deviceKey(w.i, device), 'block', { on }, l)
  l.sent.push(e)
  return e
}

/** What a device shows of what came in. Per document the log has a decision in effect for: shown or hidden, by
 *  the decisions and not by what the device would decide today; where two devices decided differently, a
 *  document one of them showed stays shown (an assumption of the bench). `text`: the original, or null while the
 *  device has the decision and not the original.
 *
 *  `open`: documents only fallen entries name. `no original here`: the device knows that something came and
 *  cannot say what, nor that the friend will be told; `to take anew`: it has the original and has not yet held
 *  its own decision down; `no line here`: it has the original, and its log has no open line for it (a line it
 *  can vouch for and has not yet said anew counts as there). */
export type OpenState = 'to take anew' | 'no original here' | 'no line here'
export function shows (w: World, device: string, wrong: Wrong = {}): { docs: Array<{ doc: string, text: string | null, shown: boolean, decidedBy: string[] }>, open: Array<{ doc: string, state: OpenState }> } {
  const r = at(w, device)
  const v = relation(r, wrong.read)
  const byDoc = new Map<string, Entry[]>()
  for (const e of v.received) byDoc.set(receiptOf(e).doc, [...(byDoc.get(receiptOf(e).doc) ?? []), e])
  const docs = [...byDoc].map(([doc, es]) => ({
    doc,
    text: es.map((e) => r.contents[originalOf(e)]).find((t) => t !== undefined) ?? null,
    shown: wrong.redecide === true ? !v.blocked : es.some((e) => receiptOf(e).outcome === 'taken'),
    decidedBy: es.map((e) => e.writer),
  }))
  const open = new Map<string, OpenState>()
  const lineThere = (via: Via): boolean => under(v.lines, lineKey(via))?.open === true || (under(v.lines, lineKey(via)) === undefined && under(w.knows[device] ?? table<string>(), lineKey(via)) !== undefined && v.fallenLines.some((x) => lineKey((x.body as { via: Via }).via) === lineKey(via)))
  for (const e of v.fallen) {
    const doc = receiptOf(e).doc
    if (byDoc.has(doc) || open.get(doc) === 'to take anew') continue
    open.set(doc, !has(r.contents, originalOf(e)) ? 'no original here' : lineThere(receiptOf(e).via) ? 'to take anew' : 'no line here')
  }
  return { docs, open: [...open].map(([doc, state]) => ({ doc, state })) }
}

/* What the person writes to the other party. */

const msgOf = (e: Entry): string => (e.body as { msg: string }).msg
/** a message goes out to the other party, who takes it once by its id; the device knows it went */
function goesOut (w: World, device: string, msg: string, text: string): void {
  const had = w.got[msg]
  if (had === undefined) w.got[msg] = { text, arrived: 1 }; else had.arrived++
  const mine = (w.out[device] ??= [])
  if (!mine.includes(msg)) mine.push(msg)
}
/** holds a `sent` down under the device's key: asked of the rule set on a copy first */
function holdSent (w: World, device: string, msg: string, tuple: string, text: string): boolean {
  const key = deviceKey(w.i, device)
  const trial = copy(at(w, device))
  const e = put(trial, key, 'sent', { msg, tuple }, undefined, [text])
  if (!relation(trial).sent.some((x) => x.id === e.id)) return false
  const l = log(w)
  l.sent.push(put(at(w, device), key, 'sent', { msg, tuple }, l, [text]))
  return true
}
export type Wrote = 'sent' | 'down' | 'no standing' | 'not held: the entry would have no effect'
/** The person writes to the other party on a device. In this order: the device holds the message down with its
 *  text; only then it goes out. `stop`: the device goes down there. */
export function writes (w: World, device: string, text: string, tuple: string, opts: { stop?: 'after the entry' | 'after sending', wrong?: Wrong } = {}): { msg: string, outcome: Wrote } {
  const msg = fresh('o')
  if (!stands(w, device, opts.wrong)) return { msg, outcome: 'no standing' }
  if (opts.wrong?.sendsFirst === true) { goesOut(w, device, msg, text); if (opts.stop === 'after sending') return { msg, outcome: 'down' } }
  if (!holdSent(w, device, msg, tuple, text)) return { msg, outcome: 'not held: the entry would have no effect' }
  if (opts.stop === 'after the entry') return { msg, outcome: 'down' }
  if (opts.wrong?.sendsFirst !== true) goesOut(w, device, msg, text)
  return { msg, outcome: 'sent' }
}
/** A device sends what the log has a `sent` in effect for and it does not know to have gone out, under the same
 *  id: the other party takes it once. Its own entries (it was down before sending, or no longer knows), and in
 *  place of a device whose key was dropped: the log does not say whether that device's message went out, and
 *  the entry stood before the removal, so it is the person's word. What a device that still stands wrote is that
 *  device's to send. A device that does not stand sends nothing. Which messages went out on this call. */
export function resumes (w: World, device: string, wrong: Wrong = {}): string[] {
  if (!stands(w, device, wrong)) return []
  const r = at(w, device)
  const v = relation(r)
  const done = w.out[device] ?? []
  const went: string[] = []
  for (const e of v.sent) {
    const inPlace = wrong.nobodySendsInPlace !== true && v.dropped.includes(e.writer) && !v.keys.includes(e.writer)
    if ((e.writer !== deviceKey(w.i, device) && !inPlace) || done.includes(msgOf(e)) || went.includes(msgOf(e))) continue
    const text = r.contents[e.content[0] as string]
    if (text === undefined) continue
    goesOut(w, device, msgOf(e), text); went.push(msgOf(e))
  }
  // (wrong on purpose: what a removed device wrote beside its removal goes out on its word)
  if (wrong.takesAFallenMessageOnItsWord === true) for (const e of v.fallenSent) { const m = sendsAgain(w, device, msgOf(e), wrong); if (m === 'sent again') went.push(msgOf(e)) }
  return went
}
/** What a device shows of what the person wrote. `sent`: per message the log has a `sent` in effect for, its text
 *  (null while the device has the entry and not the text). `open`: messages only fallen entries name, written on
 *  a device beside its removal. The device cannot tell whether such a message reached the other party; it shows
 *  it as that (`may have gone out`), or as `no text here` where it has the entry and not the text. */
export function wrote (w: World, device: string): { sent: Array<{ msg: string, text: string | null, by: string[] }>, open: Array<{ msg: string, text: string | null, state: 'may have gone out' | 'no text here' }> } {
  const r = at(w, device)
  const v = relation(r)
  const textOf = (es: Entry[]): string | null => es.map((e) => r.contents[e.content[0] as string]).find((t) => t !== undefined) ?? null
  const group = (es: Entry[]): Map<string, Entry[]> => { const m = new Map<string, Entry[]>(); for (const e of es) m.set(msgOf(e), [...(m.get(msgOf(e)) ?? []), e]); return m }
  return {
    sent: [...group(v.sent)].map(([msg, es]) => ({ msg, text: textOf(es), by: es.map((e) => e.writer) })),
    open: [...group(v.fallenSent)].map(([msg, es]) => { const text = textOf(es); return { msg, text, state: text === null ? 'no text here' as const : 'may have gone out' as const } }),
  }
}
export type Again = 'sent again' | 'not open' | 'no text here' | 'no standing' | 'not held: the entry would have no effect'
/** The person, on a device that stands, sends a message again that only fallen entries name: the device holds it
 *  down under its own key with the same id and the text it has, and it goes out. The other party, who may have
 *  it already, takes it once. Nothing does this by itself: what a removed device wrote beside its removal is
 *  not sent on its word. */
export function sendsAgain (w: World, device: string, msg: string, wrong: Wrong = {}): Again {
  if (!stands(w, device, wrong)) return 'no standing'
  const r = at(w, device)
  const fell = relation(r).fallenSent.filter((e) => msgOf(e) === msg)
  if (fell.length === 0) return 'not open'
  const text = fell.map((e) => r.contents[e.content[0] as string]).find((t) => t !== undefined)
  if (text === undefined) return 'no text here'
  const id = wrong.aNewIdWhenSentAgain === true ? fresh('o') : msg
  // (under a new id the fallen entry would stay open: the bench then writes both, to show the two arrivals only)
  if (!holdSent(w, device, id, (fell[0] as Entry).body !== null ? ((fell[0] as Entry).body as { tuple: string }).tuple : '', text)) return 'not held: the entry would have no effect'
  goesOut(w, device, id, text)
  return 'sent again'
}

/** Two devices bring the log of the relation level, each handing on what the gate lets it, the entries first and
 *  then the originals (`originals: false`: the entries alone arrive). `open`: past the gate, as a removed device
 *  comes by the log from a device with other code. */
export function level (w: World, a: string, b: string, o: { originals?: boolean, open?: boolean } = {}): void {
  syncLog(w.p, w.i, a, b, o.open === true ? { open: true } : {})
  if (o.originals === false) return
  for (const [from, to] of [[a, b], [b, a]] as Array<[string, string]>) {
    fetchContents(at(w, to), at(w, from), o.open === true ? undefined : { as: to, gate: () => serves(w.p, from, to, w.i) })
  }
}
