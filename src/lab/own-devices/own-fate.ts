// A write and what became of it (own-devices/OWN.md, rule 13). The rule of
// own-rule.ts says what a step comes to; here a step that writes is an
// attempt at the store, and an attempt has a fate:
//   written             the write is in the store and the holder has the answer
//   failed              nothing is in the store, and the holder knows it
//   lost, written       the write is in the store, and the answer did not come
//   lost, not written   nothing is in the store, and the answer did not come
// In the last two the holder sees the same. It does not find out by doing the
// step again: it reads the head of the store for the write it tried. Until it
// has done so it does nothing else.
//
// The store has a head: a number that goes up by one with every write, and
// the mark of the write that made it (the head it was planned on, its step
// with all its input, and all it would leave in the store). A plan fits the
// device it was made on and no other: the head, and what the holder had in
// its head.
//
// The device is used through `attempt` (and `runAll`), one step after the
// other. `late` and `foreign` are for the checks alone: a plan that comes to
// the store after other steps, and a write by another holder, which the
// model does not have.
//
// Each attempt is kept apart as: the head it started from, the step that was
// asked for, the write that was really tried with its input, the whole plan
// (what it would leave in the store, at which head, what it would answer and
// give out), for a piece of work the unit it stood at and the stock next in
// line, whether it was really written, and what the holder was told.
import { ALL, apply, dig, durable, noteTaken, type Checks, type Offer, type Out, type State, type Step, type Transition } from './own-rule'
import { unitOf } from './own-run'

export type Fate = 'written' | 'failed' | 'lost, written' | 'lost, not written'
export const FATES: Fate[] = ['written', 'failed', 'lost, written', 'lost, not written']

/** What this layer holds to, each of which a run can take away to see what then goes wrong. */
export interface Guards {
  head: boolean      // a plan is written only on the device it was made on
  receipt: boolean   // a write counts as the one that was tried only by its mark, not by the head having moved
  lock: boolean      // while a write is not cleared, the holder does nothing else
  quiet: boolean     // what a plan would have given out is not given out when its answer did not come
  once: boolean      // a call whose note is missing is not made again: only the note is written
}
export const GUARDS: Guards = { head: true, receipt: true, lock: true, quiet: true, once: true }

/** what a holder has in its head beside what is given out: whether it is open, and where a resume's round stands */
interface Mind { open: boolean, tour: State['tour'] }
/** A write the holder has no answer for (or, with `known`, knows to have failed while the call it belongs to
 *  was made). Not durable: a holder that goes down has forgotten it. `note`: the giving out the carrier took in
 *  the same step, whose note may be missing. `mind`: what the holder has in its head if the write is there, and
 *  if it is not. */
export interface Unsure { from: number, id: string, known: boolean, note?: Offer, mind: { written: Mind, not: Mind } }
/** `life`: which life of the holder this is; it goes up when the holder goes down (not durable knowledge of the
 *  store: it only tells one holder from the next) */
export interface Device { st: State, head: number, receipt: string | null, unsure: Unsure | null, life: number }
export type Do = Step | { t: 'clear' }
/** a write that is tried: a step, or the note of a call (which is no step: only a clearing writes it) */
export type Write = Step | { t: 'note', taken: Offer }
interface Plan { from: number, mind: string, id: string, write: Write, state: State, out: Out }
/** where a piece of work stood before it was tried: the stock, the phase and place, the unit, and the stock that
 *  is next in line */
export type Unit = { rev: number, phase: Transition['phase'], i: number, unit: string | null, next: number | null } | { order: string }
/** One step at the device, as it went. `did`: what was asked for. `write`: what was planned (null: the holder
 *  did not get to plan). `plan`: what the rule made of it: what it would answer and give out, the durable state
 *  it would leave, and the head that would then stand. `fate`: null where the plan writes nothing, so nothing
 *  was tried at the store. `committed`: the write is in the store. `saw`: what the holder was told and what it
 *  gave out. `head`: the head after the step. */
export interface Attempt { from: number, id: string | null, did: Do, write: Write | null, plan: { out: Out, state: string, head: number } | null, unit: Unit | null, fate: Fate | null, committed: boolean, saw: Out, head: number }

const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x))
export const device = (st: State): Device => ({ st: clone(st), head: 0, receipt: null, unsure: null, life: 0 })
const sameOffer = (a: Offer, b: Offer): boolean => a.what === b.what && a.doc === b.doc && a.to === b.to && a.n === b.n
/** what the holder has in its head, as one mark: a plan made with another is void */
const mindOf = (dev: Device): string => JSON.stringify([dev.life, dev.st.open, dev.st.offers, dev.st.now, dev.st.tour])
/** what a step is: nothing else comes in at the device */
const STEPS = new Set(['open', 'stock', 'send', 'fetch', 'released', 'read', 'act', 'resume', 'work', 'carry', 'report', 'restart', 'clock'])

function plan (dev: Device, write: Write, checks: Checks, pieces: boolean): Plan {
  const r = write.t === 'note' ? noteTaken(dev.st, write.taken) : apply(dev.st, clone(write), checks, pieces)
  return { from: dev.head, mind: mindOf(dev), id: dig('write', dev.head, JSON.stringify(write), durable(r.state)), write: clone(write), state: r.state, out: r.out }
}
/** A plan is written: only on the device it was made on. Null: the head has moved, or the holder has done
 *  something since; the plan is void. */
function commit (dev: Device, p: Plan, guards: Guards): Device | null {
  if (guards.head && (dev.head !== p.from || mindOf(dev) !== p.mind)) return null
  return { ...dev, st: clone(p.state), head: dev.head + 1, receipt: p.id }
}

const told = (answer: string, called?: Offer[]): Out => ({ answer, wrote: [], handed: [], ...(called ? { called } : {}) })
/** (with no stock in work a piece is for the oldest send that is kept: its act) */
const unitBefore = (st: State): Unit | null => { const t = st.pending[0]; if (t) return { rev: t.rev, phase: t.phase, i: t.i, unit: unitOf(st), next: st.pending[1]?.rev ?? null }; const o = st.orders.find((x) => x.ended === undefined); return o ? { order: o.act } : null }

/** One step at the device with the fate its write has, if it writes. */
export function attempt (dev: Device, did: Do, fate: Fate = 'written', guards: Guards = GUARDS, checks: Checks = ALL, pieces = true): { dev: Device, a: Attempt } {
  if (did.t === 'clear') return clear(dev, fate, guards, checks, pieces)
  // only what a step is comes in here: the note of a call is the holder's own, written by a clearing, and
  // anything else that is no step is no pickup either
  if (!STEPS.has((did as { t: string }).t)) return { dev, a: { from: dev.head, id: null, did: clone(did), write: null, plan: null, unit: null, fate: null, committed: false, saw: told('refused: no step'), head: dev.head } }
  // the world's clock and the holder going down are not the holder's doing: nothing keeps them from happening
  if (dev.unsure && guards.lock && did.t !== 'restart' && did.t !== 'clock') return { dev, a: { from: dev.head, id: null, did: clone(did), write: null, plan: null, unit: null, fate: null, committed: false, saw: told('unsure: a write is to be cleared first'), head: dev.head } }
  return settle(did.t === 'restart' ? { ...dev, unsure: null, life: dev.life + 1 } : dev, did, plan(dev, did, checks, pieces), fate, guards)
}

/** a plan comes to the store, with its fate */
function settle (dev: Device, did: Do, p: Plan, fate: Fate, guards: Guards): { dev: Device, a: Attempt } {
  // What is kept of the attempt and what the holder is told are copies of their own: nothing the caller does
  // with an answer reaches what the holder knows or what the record holds. (A plan that writes nothing leaves the
  // head where it is.)
  const writes = p.out.wrote.length > 0
  const a = { from: dev.head, id: p.id, did: clone(did), write: clone(p.write), plan: { out: clone(p.out), state: durable(p.state), head: dev.head + (writes ? 1 : 0) }, unit: p.write.t === 'work' ? unitBefore(dev.st) : null }
  if (!writes) return { dev: { ...dev, st: p.state }, a: { ...a, fate: null, committed: false, saw: clone(p.out), head: dev.head } }
  if (fate === 'written') {
    const next = commit(dev, p, guards) as Device
    return { dev: next, a: { ...a, fate, committed: true, saw: clone(p.out), head: next.head } }
  }
  // No answer, or a failure. What the holder has in its head: it is open as it was, a round stands where it
  // stood, and what the step used up before the write is used up (a giving out that was taken to the carrier);
  // nothing new is given out. One thing the holder does whatever becomes of the write: where it found the store
  // not to be its own, it closes, and with that what was given out is gone.
  const closes = dev.st.open && !p.state.open
  const before: Mind = closes ? { open: false, tour: null } : { open: dev.st.open, tour: clone(dev.st.tour) }
  let offers = closes ? [] : dev.st.offers.filter((o) => p.state.offers.some((x) => sameOffer(o, x)))
  if (!guards.quiet && fate !== 'failed') offers = clone(p.state.offers)
  const committed = fate === 'lost, written'
  const st: State = { ...clone(committed ? p.state : dev.st), open: before.open, tour: before.tour, offers, now: dev.st.now }
  // a call the carrier took is made, whatever becomes of its note
  const taken = p.write.t === 'carry' && p.write.answer === 'took' ? p.out.called?.[0] : p.write.t === 'note' ? p.write.taken : undefined
  const note = taken ? clone(taken) : undefined
  const mind = { written: { open: p.state.open, tour: clone(p.state.tour) }, not: before }
  const unsure: Unsure | null = fate === 'failed' ? (note ? { from: dev.head, id: p.id, known: true, note, mind } : dev.unsure) : { from: dev.head, id: p.id, known: false, ...(note ? { note } : {}), mind }
  const saw = fate === 'failed' ? told(note && p.write.t === 'carry' ? 'the carrier took it; the note is not written' : 'failed: nothing was written', p.out.called && clone(p.out.called)) : told('not known whether it was written', p.out.called && clone(p.out.called))
  return { dev: { ...dev, st, head: dev.head + (committed ? 1 : 0), receipt: committed ? p.id : dev.receipt, unsure }, a: { ...a, fate, committed, saw, head: dev.head + (committed ? 1 : 0) } }
}

/** The holder reads the head for the write it has no answer for. It is there if the head carries its mark; then
 *  the holder goes on from what was written (open or not as the write leaves it), and gives out nothing of the
 *  plan (what is owed is given out anew when it is next looked at, as a new giving out). It is not there
 *  otherwise; then the step may be done anew, on the device as it now is. A call that was made stays made: where
 *  its note is not there, the note alone is written, as a write of its own with a fate of its own. Reading the
 *  head has no fate here: it gives what is there. */
function clear (dev: Device, fate: Fate, guards: Guards, checks: Checks, pieces: boolean): { dev: Device, a: Attempt } {
  const u = dev.unsure
  const base = { from: dev.head, id: null, did: { t: 'clear' as const }, write: null, plan: null, unit: null, fate: null, committed: false }
  if (!u) return { dev, a: { ...base, saw: told('nothing to clear'), head: dev.head } }
  const written = !u.known && (guards.receipt ? dev.receipt === u.id : dev.head > u.from)
  const withMind = (m: Mind): Device => ({ ...dev, st: { ...dev.st, open: m.open, tour: clone(m.tour) }, unsure: null })
  if (written) return { dev: withMind(u.mind.written), a: { ...base, saw: told('cleared: it was written'), head: dev.head } }
  const free = withMind(u.mind.not)
  if (!u.note) return { dev: free, a: { ...base, saw: told('cleared: it was not written'), head: dev.head } }
  const say = (r: { dev: Device, a: Attempt }, how: string): { dev: Device, a: Attempt } => ({ dev: r.dev, a: { ...r.a, did: { t: 'clear' }, saw: { ...r.a.saw, answer: `cleared: it was not written; ${how}${r.a.saw.answer}` } } })
  // (the fault `once` guards against: the whole step again, and with it the call)
  if (!guards.once) return say(settle(free, { t: 'clear' }, plan({ ...free, st: { ...free.st, offers: [...free.st.offers, clone(u.note)] } }, { t: 'carry', hand: { what: u.note.what, doc: u.note.doc, to: u.note.to }, n: u.note.n, answer: 'took' }, checks, pieces), fate, { ...guards, head: false }), '')
  // the note's own write may fail or lose its answer: then it is the note that is to be cleared, and the giving
  // out it is for stays with it
  return say(settle(free, { t: 'clear' }, plan(free, { t: 'note', taken: u.note }, checks, pieces), fate, guards), 'the note: ')
}

/** A run of steps at a device, each with its fate (`written` where none is named). */
export function runAll (steps: Array<Do | { do: Do, fate: Fate }>, start: Device, guards: Guards = GUARDS, checks: Checks = ALL): { dev: Device, as: Attempt[] } {
  let dev = start
  const as: Attempt[] = []
  for (const s of steps) {
    const [did, fate] = 'do' in s ? [s.do, s.fate] : [s, 'written' as Fate]
    const r = attempt(dev, did, fate, guards, checks)
    as.push(r.a); dev = r.dev
  }
  return { dev, as }
}

/** For the checks alone: a step is planned, then other steps are done at the device, and only then the plan
 *  comes to the store. `void`: the plan did not fit any more and was dropped (nothing of it written or given
 *  out); the step was then planned anew on the device as it stood, and `a` is that attempt. */
export function late (dev: Device, did: Step, between: Do[], guards: Guards = GUARDS, checks: Checks = ALL): { dev: Device, a: Attempt, void: boolean } {
  if (dev.unsure) throw new Error('late: the holder has a write to clear')
  const p = plan(dev, did, checks, true)
  if (!p.out.wrote.length) throw new Error('late: the plan writes nothing')
  const unit = did.t === 'work' ? unitBefore(dev.st) : null
  const now = runAll(between, dev, guards, checks).dev
  const next = commit(now, p, guards)
  if (next === null) return { ...attempt(now, did, 'written', guards, checks), void: true }
  return { dev: next, a: { from: now.head, id: p.id, did: clone(did), write: p.write, plan: { out: clone(p.out), state: durable(p.state), head: now.head + 1 }, unit, fate: 'written', committed: true, saw: clone(p.out), head: next.head }, void: false }
}
/** For the checks alone, and beyond the model, which has one holder: another holder writes on the same store.
 *  Only the store changes: its content, its head and the mark in it. */
export function foreign (dev: Device, did: Step, checks: Checks = ALL): Device {
  const p = plan({ ...dev, unsure: null }, did, checks, true)
  if (!p.out.wrote.length) throw new Error('foreign: the step writes nothing')
  return { ...dev, st: { ...clone(p.state), open: dev.st.open, tour: clone(dev.st.tour), offers: clone(dev.st.offers), now: dev.st.now }, head: dev.head + 1, receipt: p.id }
}
