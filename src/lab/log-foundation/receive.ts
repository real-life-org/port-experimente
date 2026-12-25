// Receiving from a friend on several devices of one person (log-foundation/
// RECEIVE.md), on the foundation, the exchange and the rule set of devices.
//
// Decided 22 Dec: the device that takes a document in holds down what it
// decided, and the other devices take the decision over; it holds it down
// before anything goes out; it then releases the document at the mediator
// without waiting for a second device; only the device that took it in
// acknowledges, and another does so in its place when that device was
// removed or has been silent for long; the line a document came in on stands
// in the entry.
//
// The world here is small: one friend, a mediator that keeps what the friend
// sent until a device releases it, two lines between the friend and the
// person. A friend whose document the mediator took does not send it again.
import { contentId, copy, has, takeContent, write, type Entry, type Replica } from './graph'
import { devices, type DevicesView } from './rules'

/** the line a document came in on, as it stands in the entry: both parts together are the line */
export interface Via { domain: string, nonce: string }
/** A document the friend sent. `id`: the name of this sending, the friend's (a stand-in for the id a message
 *  carries): two sendings of the same text are two documents. */
export interface Doc { id: string, text: string }
/** what a `received` entry says: the document, the line, the tuple it was addressed to, what the device decided
 *  and on what day. The original is the one content of the entry. */
export interface Receipt { doc: string, via: Via, tuple: string, outcome: 'taken' | 'hidden: blocked', day: number }
/** a device: its replica and what only it has (the releases it still owes at the mediator) */
export interface Device { key: string, r: Replica, owes: Array<{ line: string, doc: string }> }
export interface World {
  /** what waits at the mediator, by the line (`lineKey`) */
  waiting: Record<string, Doc[]>
  /** the friend's side: per document the line it was sent on, whether an acknowledgement came, and every
   *  acknowledgement that arrived, with the line it arrived on */
  friend: Record<string, { via: Via, status: 'accepted' | 'delivered', acks: Array<{ via: Via, from: string }> }>
  devices: Record<string, Device>
  day: number
  /** how many documents the friend has sent (for their names) */
  sent: number
}
/** how long a device is silent before another acknowledges in its place (a stand-in number) */
export const SILENCE = 14
/** What the bench can be made to do wrong, each to show what then breaks. */
export interface Wrong { releaseFirst?: boolean, releaseWithoutOriginal?: boolean, redecide?: boolean, ackOnTupleLine?: boolean, anyoneAcks?: boolean, neverDone?: boolean, ackWithoutOriginal?: boolean }

const receiptOf = (e: Entry): Receipt => e.body as Receipt
const originalOf = (e: Entry): string => e.content[0] as string
const blockedIn = (v: DevicesView): boolean => v.settings['blocked:friend']?.value === true
/** A line is both of its parts, everywhere: where the mediator keeps what waits, where a device picks up, where
 *  the friend takes an acknowledgement. This is the one place that says what "the same line" is. */
export const lineKey = (via: Via): string => JSON.stringify([via.domain, via.nonce])
const sameLine = (a: Via, b: Via): boolean => lineKey(a) === lineKey(b)
/** Whether a device, by its own log, may take in and acknowledge now: admitted (under its own name, not a name
 *  every object has), not removed, and with the right to write. The one place that says so. */
const stands = (v: DevicesView, key: string): boolean => Object.hasOwn(v.devices, key) && !(v.devices[key] as DevicesView['devices'][string]).removed && (v.devices[key] as DevicesView['devices'][string]).caps.includes('write')

/** the friend sends on a line: the mediator takes the document, and from then on the friend does not send again */
export function friendSends (w: World, text: string, via: Via): Doc {
  const doc = { id: `m:${++w.sent}`, text }
  ;(w.waiting[lineKey(via)] ??= []).push(doc)
  w.friend[doc.id] = { via: copy(via), status: 'accepted', acks: [] }
  return doc
}

export type Picked = 'nothing waits' | 'held down' | 'known' | 'down' | 'no standing' | 'not held: the entry would have no effect'

/** A device picks up what waits on a line. In this order: it decides by what it knows now; it writes the entry
 *  with the original as its content; only then it owes the release. `stop`: the device goes down at that point.
 *
 *  - A device that by its own log may not write (not admitted, removed and it has heard, admitted without the
 *    right to write) takes nothing in: no entry, no release; the document waits for a device that stands.
 *  - A document the log already has a decision for gets no second entry. The device still makes sure of the
 *    original (the entry may have reached it without it) before it owes the release.
 *  - An entry that the rule set would not count is not written, and nothing is owed on it.
 *  - The release is owed only by a device that has both: an entry for the document in effect, and its original. */
export function pickUp (w: World, key: string, via: Via, tuple: string, opts: { stop?: 'before the entry' | 'after the entry', wrong?: Wrong } = {}): Picked {
  const d = w.devices[key] as Device
  const doc = (w.waiting[lineKey(via)] ?? [])[0]
  if (!doc) return 'nothing waits'
  const v = devices(d.r)
  if (!stands(v, key)) return 'no standing'
  if (opts.wrong?.releaseFirst) release1(w, lineKey(via), doc.id)       // (wrong on purpose: released before anything is held down)
  if (opts.stop === 'before the entry') return 'down'
  const original = contentId(doc.text)
  const known = v.received.some((e) => receiptOf(e).doc === doc.id && originalOf(e) === original)
  if (!known) {
    const receipt: Receipt = { doc: doc.id, via: copy(via), tuple, outcome: blockedIn(v) ? 'hidden: blocked' : 'taken', day: w.day }
    // That the entry will be in effect is asked of the rule set, on a copy, before anything is written: an entry
    // the rule set does not count (a day that is no whole number, say) is no decision, and nothing may be
    // released on it. The document then waits.
    const trial = copy(d.r)
    const e = write(trial, key, 'received', receipt, [doc.text])
    if (!devices(trial).received.some((x) => x.id === e.id)) return 'not held: the entry would have no effect'
    write(d.r, key, 'received', receipt, [doc.text])
  } else if (!opts.wrong?.releaseWithoutOriginal) takeContent(d.r, original, doc.text)
  if (opts.stop === 'after the entry') return 'down'
  // (by now the device has both: an entry for the document in effect, written or found, and its original)
  // (one release per document and line, however often the device picks it up before releasing)
  if (!opts.wrong?.releaseFirst && !d.owes.some((o) => o.line === lineKey(via) && o.doc === doc.id)) d.owes.push({ line: lineKey(via), doc: doc.id })
  return known ? 'known' : 'held down'
}
/** takes one document off a line at the mediator; whether it was still there */
const release1 = (w: World, line: string, doc: string): boolean => { const had = (w.waiting[line] ?? []).some((x) => x.id === doc); w.waiting[line] = (w.waiting[line] ?? []).filter((x) => x.id !== doc); return had }
/** The device releases at the mediator what it picked up and held down. Whether it may is asked again now, of its
 *  log as it is at this moment: a device that has heard of its removal since it picked up releases nothing, and
 *  what it took waits at the mediator for a device that stands. Returns how many documents the mediator let go
 *  of on this call. */
// (takeFallen is declared below)
export function release (w: World, key: string): number {
  const d = w.devices[key] as Device
  const owed = d.owes
  d.owes = []
  if (!stands(devices(d.r), key)) return 0
  // What it owed hung on a decision in its log. That is asked again as well: the decision may have fallen since
  // (written by a device beside its removal). The device then first takes in what fallen entries carry, and
  // releases only a document its log has a decision in effect for. Any other waits. (That it has the original
  // was made sure of when it picked the document up.)
  takeFallen(w, key)
  const v = devices(d.r)
  const decided = (doc: string): boolean => v.received.some((e) => receiptOf(e).doc === doc)
  // (counted is what the mediator still had: a document another device released before is released once)
  return owed.filter((o) => decided(o.doc) && release1(w, o.line, o.doc)).length
}

/** A device that stands takes in what entries without effect carry: a `received` written beside the removal of
 *  its writer decides nothing, and the original it names is still the friend's. For each such entry whose original
 *  the device has, and whose document the log has no decision for, the device holds down its own decision, by
 *  what it knows now, with the line and the tuple the entry names. (That the original was sent to that tuple on
 *  that line is the original's to show; the bench takes the entry's word, having no sealed messages.) Nothing is
 *  released: the mediator may have let go already. A device that may not write takes nothing: its entry would
 *  have no effect. Returns how many it took. */
export function takeFallen (w: World, key: string): number {
  const d = w.devices[key] as Device
  let took = 0
  for (const e of devices(d.r).fallen) {
    if (e.kind !== 'received' || e.content.length !== 1) continue
    const v = devices(d.r)
    const rc = receiptOf(e)
    const text = d.r.contents[originalOf(e)]
    if (text === undefined || v.received.some((x) => receiptOf(x).doc === rc.doc)) continue
    const receipt: Receipt = { doc: rc.doc, via: copy(rc.via), tuple: rc.tuple, outcome: blockedIn(v) ? 'hidden: blocked' : 'taken', day: w.day }
    const trial = copy(d.r)
    const mine = write(trial, key, 'received', receipt, [text])
    if (!devices(trial).received.some((x) => x.id === mine.id)) continue
    write(d.r, key, 'received', receipt, [text])
    took++
  }
  return took
}

export interface Owed { doc: string, via: Via, for: string }

/** The acknowledgements a device owes now, from its replica alone: for every document the log has a decision
 *  for and no acknowledgement held down as sent; by the device that took it in; or by another device, if the one
 *  that took it in was removed or took nothing in for `SILENCE` days (counted from the last day it did). Each
 *  with the line the document came in on, and only for a document whose original the device has. Where two devices took a document in, the first in the one order is
 *  the one that took it in. A device that may not write owes nothing. */
export function owedAcks (w: World, key: string, wrong: Wrong = {}): Owed[] {
  const d = w.devices[key] as Device
  const v = devices(d.r)
  if (!stands(v, key)) return []
  const lastWrote = (who: string): number => Math.max(-Infinity, ...v.received.filter((e) => e.writer === who).map((e) => receiptOf(e).day))
  const done = new Set(wrong.neverDone ? [] : v.acked.map((e) => (e.body as { doc: string }).doc))
  const out: Owed[] = []
  const seen = new Set<string>()
  for (const e of v.received) {
    const rc = receiptOf(e)
    if (seen.has(rc.doc)) continue
    seen.add(rc.doc)
    if (done.has(rc.doc)) continue
    // an acknowledgement says that the person has the document: a device that has the decision and not the
    // original does not owe it yet (if no device has the original, none is sent, and the friend is told nothing)
    if (!has(d.r.contents, originalOf(e)) && !wrong.ackWithoutOriginal) continue
    const mine = e.writer === key
    const inPlace = !mine && (v.devices[e.writer]?.removed === true || w.day - lastWrote(e.writer) > SILENCE)
    if (mine || inPlace || wrong.anyoneAcks) out.push({ doc: rc.doc, via: rc.via, for: e.writer })
  }
  return out
}
/** the tuple's own line, where a document addressed to a tuple would be expected if nothing said otherwise */
export const lineOfTuple = (tuple: string): Via => ({ domain: `origin-${tuple}`, nonce: `nonce-of-${tuple}` })

/** A device sends the acknowledgements it owes, and holds each down as sent (`acked`), so that no device owes it
 *  again. The friend takes an acknowledgement only on the line it sent the document on (both parts of the line);
 *  the first that arrives there makes the document delivered. `stop`: the device goes down after sending and
 *  before holding down. Returns what was sent. */
export function acknowledge (w: World, key: string, opts: { wrong?: Wrong, stop?: 'after sending' } = {}): Array<{ doc: string, via: Via }> {
  const d = w.devices[key] as Device
  const sent: Array<{ doc: string, via: Via }> = []
  for (const o of owedAcks(w, key, opts.wrong)) {
    const rc = receiptOf(devices(d.r).received.find((e) => receiptOf(e).doc === o.doc) as Entry)
    const via = opts.wrong?.ackOnTupleLine ? lineOfTuple(rc.tuple) : copy(o.via)
    const f = w.friend[o.doc]
    if (f) { f.acks.push({ via, from: key }); if (sameLine(via, f.via)) f.status = 'delivered' }
    sent.push({ doc: o.doc, via })
    if (opts.stop !== 'after sending') write(d.r, key, 'acked', { doc: o.doc })
  }
  return sent
}

/** What a device shows of what came in: per document, shown or hidden, by the decisions in its log and not by
 *  what the device would decide today. Where two devices decided differently, a document that one device showed
 *  stays shown (an assumption of this bench; not decided). `text`: the original, or null while the device has
 *  the decision and not yet the original (it then shows that something came, and not what). */
export function shows (w: World, key: string, wrong: Wrong = {}): Array<{ doc: string, text: string | null, shown: boolean, decidedBy: string[] }> {
  const d = w.devices[key] as Device
  const v = devices(d.r)
  const byDoc = new Map<string, Entry[]>()
  for (const e of v.received) byDoc.set(receiptOf(e).doc, [...(byDoc.get(receiptOf(e).doc) ?? []), e])
  return [...byDoc].map(([doc, es]) => ({
    doc,
    text: es.map((e) => d.r.contents[originalOf(e)]).find((t) => t !== undefined) ?? null,
    shown: wrong.redecide ? !blockedIn(v) : es.some((e) => receiptOf(e).outcome === 'taken'),
    decidedBy: es.map((e) => e.writer),
  }))
}
