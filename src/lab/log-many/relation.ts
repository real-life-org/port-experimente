// Receiving from the other party of a relation, on the log of that relation (rule set side.ts), by several
// devices of one person that act without asking each other (RELATION.md). What log-foundation/receive.ts shows on
// one log of the person under the devices' rule set, here on a log per relation: a device is known there by its
// key, it is removed there by a change of the keys, and "the change has it" is what lets an entry fall.
//
// Run for logs with a key per device only. With one shared key the log does not say which device took a document
// in, and who acknowledges cannot be read from it.
import { contentId, copy, has, order, takeContent, type Entry, type Replica } from '../log-foundation/graph'
import { fetchContents } from '../log-foundation/exchange'
import { lineKey, lineOfTuple, SILENCE, type Doc, type Receipt, type Via } from '../log-foundation/receive'
import { deviceKey, directoryOf, put, serves, syncLog, table, under, type Log, type Person } from './many'
import { FELL, side } from './side'

/** `received`, `acked`: the entries of these kinds in effect, in the one order. `fallen`: the `received` that
 *  would be in effect but for a change beside them that drops their key. `blocked`: what the last `block` in
 *  effect says, in the one order (so every device with the same entries says the same). */
export interface RelationView { received: Entry[], acked: Entry[], fallen: Entry[], blocked: boolean, keys: string[], dropped: string[] }
/** rules of reading that are wrong on purpose */
export type WrongRead = 'a fallen entry decides'
export function relation (r: Replica, wrong?: WrongRead): RelationView {
  const v = side(r)
  const effect = new Map(v.judged.map((j) => [j.id, j.effect as string]))
  const all = order(r)
  const counts = (e: Entry): boolean => effect.get(e.id) === 'in effect' || (wrong === 'a fallen entry decides' && effect.get(e.id) === FELL)
  const blocks = all.filter((e) => e.kind === 'block' && counts(e))
  return {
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
  day: number
  sent: number
}
/** What the bench can be made to do wrong, each to show what then breaks. */
export interface Wrong { releaseFirst?: boolean, redecide?: boolean, ackOnTupleLine?: boolean, anyoneAcks?: boolean, takesAnewWithoutOriginal?: boolean, byTheDirectoryAlone?: boolean, read?: WrongRead }

export function world (p: Person, i: number): World {
  if (p.way !== 'a key per device') throw new Error('receiving is run on a log with a key per device: with one shared key the log does not say which device took a document in')
  if (p.logs[i] === undefined) throw new Error('no such log')
  return { p, i, waiting: table(), friend: table(), owes: table(), day: 0, sent: 0 }
}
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
  const doc = { id: `m:${++w.sent}`, text }
  ;(w.waiting[lineKey(via)] ??= []).push(doc)
  w.friend[doc.id] = { via: copy(via), status: 'accepted', acks: [] }
  return doc
}

export type Picked = 'nothing waits' | 'held down' | 'known' | 'down' | 'no standing' | 'not held: the entry would have no effect'

/** holds a decision down: asked of the rule set on a copy first, written only if it would be in effect */
function hold (w: World, device: string, receipt: Receipt, text: string): boolean {
  const key = deviceKey(w.i, device)
  const trial = copy(at(w, device))
  const e = put(trial, key, 'received', receipt, undefined, [text])
  if (!relation(trial).received.some((x) => x.id === e.id)) return false
  const l = log(w)
  l.sent.push(put(at(w, device), key, 'received', receipt, l, [text]))
  return true
}

/** A device picks up what waits on a line. In this order: it decides by what its log says now; it writes the
 *  entry with the original as its content; only then it owes the release. `stop`: the device goes down there.
 *  A document the log has a decision for gets no second entry from a device that has that decision; the device
 *  makes sure of the original before it owes the release. */
export function pickUp (w: World, device: string, via: Via, tuple: string, opts: { stop?: 'before the entry' | 'after the entry', wrong?: Wrong } = {}): Picked {
  const doc = (w.waiting[lineKey(via)] ?? [])[0]
  if (!doc) return 'nothing waits'
  if (!stands(w, device, opts.wrong) || log(w).at[device] === undefined) return 'no standing'
  if (opts.wrong?.releaseFirst === true) release1(w, lineKey(via), doc.id)
  if (opts.stop === 'before the entry') return 'down'
  const r = at(w, device)
  const v = relation(r)
  const original = contentId(doc.text)
  const known = v.received.some((e) => receiptOf(e).doc === doc.id && originalOf(e) === original)
  if (known) takeContent(r, original, doc.text)
  else if (!hold(w, device, { doc: doc.id, via: copy(via), tuple, outcome: v.blocked ? 'hidden: blocked' : 'taken', day: w.day }, doc.text)) return 'not held: the entry would have no effect'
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
 *  (the device has the entry and not what it speaks of: it holds nothing down and says nothing to the friend). */
export type Anew = 'taken anew' | 'decided' | 'no original here'

/** A device that stands takes in anew what fallen entries carry. A `received` written beside the change that
 *  dropped its writer's key decides nothing, and the original it names is still the friend's. For each such
 *  entry the device has the original of, and whose document the log has no decision for, it holds down its own
 *  decision, by what its log says now, with the line and the tuple the entry names. Nothing is released: the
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
    const held = hold(w, device, { doc: rc.doc, via: copy(rc.via), tuple: rc.tuple, outcome: v.blocked ? 'hidden: blocked' : 'taken', day: w.day }, text ?? `(the original of ${rc.doc})`)
    if (held) out[rc.doc] = 'taken anew'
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
 *  its own decision down. */
export function shows (w: World, device: string, wrong: Wrong = {}): { docs: Array<{ doc: string, text: string | null, shown: boolean, decidedBy: string[] }>, open: Array<{ doc: string, state: 'to take anew' | 'no original here' }> } {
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
  const open = new Map<string, 'to take anew' | 'no original here'>()
  for (const e of v.fallen) {
    const doc = receiptOf(e).doc
    if (byDoc.has(doc) || open.get(doc) === 'to take anew') continue
    open.set(doc, has(r.contents, originalOf(e)) ? 'to take anew' : 'no original here')
  }
  return { docs, open: [...open].map(([doc, state]) => ({ doc, state })) }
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
