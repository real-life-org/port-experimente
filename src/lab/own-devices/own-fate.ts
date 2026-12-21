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
// the mark of the write that made it (its step with all its input, and the
// head it was planned on). A plan fits the head it was made on and no other.
//
// Each attempt is kept apart as: the head it started from, the step with its
// input, the whole plan, whether it was really written, and what the holder
// was told.
import { ALL, apply, dig, type Checks, type Offer, type Out, type State, type Step } from './own-rule'

export type Fate = 'written' | 'failed' | 'lost, written' | 'lost, not written'
export const FATES: Fate[] = ['written', 'failed', 'lost, written', 'lost, not written']

/** What this layer holds to, each of which a run can take away to see what then goes wrong. */
export interface Guards {
  head: boolean      // a plan is written only on the head it was made on
  receipt: boolean   // a write counts as the one that was tried only by its mark, not by the head having moved
  lock: boolean      // while a write is not cleared, the holder does nothing else
  quiet: boolean     // what a plan would have given out is not given out when its answer did not come
  once: boolean      // a call whose note is missing is not made again: only the note is written
}
export const GUARDS: Guards = { head: true, receipt: true, lock: true, quiet: true, once: true }

/** A write the holder has no answer for (or, with `known`, knows to have failed while the call it belongs to
 *  was made). Not durable: a holder that goes down has forgotten it. `note`: the giving out the carrier took in
 *  the same step, whose note may be missing. `tour`: where a resume's round stands if the write is there, and if
 *  it is not. */
export interface Unsure { from: number, id: string, known: boolean, note?: Offer, tour: { written: State['tour'], not: State['tour'] } }
export interface Device { st: State, head: number, receipt: string | null, unsure: Unsure | null }
export interface Plan { from: number, id: string, step: Step, state: State, out: Out }
export type Do = Step | { t: 'clear' }
/** One step at the device, as it went. `plan`: what the rule made of it (null: the holder did not get to plan).
 *  `fate`: null where the plan writes nothing, so nothing was tried at the store. `committed`: the write is in
 *  the store. `saw`: what the holder was told and what it gave out. `head`: the head after the step. */
export interface Attempt { from: number, id: string | null, did: Do, plan: Out | null, fate: Fate | null, committed: boolean, saw: Out, head: number }

const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x))
export const device = (st: State): Device => ({ st: clone(st), head: 0, receipt: null, unsure: null })
/** the durable part of one state with what a holder has in its head from another */
const mix = (durableOf: State, holderOf: State): State => ({ ...clone(durableOf), open: holderOf.open, offers: clone(holderOf.offers), now: holderOf.now, tour: clone(holderOf.tour) })
const sameOffer = (a: Offer, b: Offer): boolean => a.what === b.what && a.doc === b.doc && a.to === b.to && a.n === b.n

/** the plan of a step on the device as it stands: made on its head, and named by that head and the step */
export function plan (dev: Device, step: Step, checks: Checks = ALL, pieces = true): Plan {
  const r = apply(dev.st, clone(step), checks, pieces)
  return { from: dev.head, id: dig('write', dev.head, JSON.stringify(step)), step: clone(step), state: r.state, out: r.out }
}
/** A plan is written: only on the head it was made on. Null: the head has moved, and the plan is void (what it
 *  would have given out is not given out; the step is planned anew). */
export function commit (dev: Device, p: Plan, guards: Guards = GUARDS): Device | null {
  if (guards.head && dev.head !== p.from) return null
  return { ...dev, st: clone(p.state), head: dev.head + 1, receipt: p.id }
}

const told = (answer: string, called?: Offer[]): Out => ({ answer, wrote: [], handed: [], ...(called ? { called } : {}) })

/** One step at the device with the fate its write has, if it writes. */
export function attempt (dev: Device, did: Do, fate: Fate = 'written', guards: Guards = GUARDS, checks: Checks = ALL, pieces = true): { dev: Device, a: Attempt } {
  const none = (saw: Out, next: Device = dev): { dev: Device, a: Attempt } => ({ dev: next, a: { from: dev.head, id: null, did: clone(did), plan: null, fate: null, committed: false, saw, head: next.head } })
  if (did.t === 'clear') return clear(dev, fate, guards, checks, pieces)
  // the world's clock and the holder going down are not the holder's doing: nothing keeps them from happening
  if (dev.unsure && guards.lock && did.t !== 'restart' && did.t !== 'clock') return none(told('unsure: a write is to be cleared first'))
  const p = plan(dev, did, checks, pieces)
  const unsure = did.t === 'restart' ? null : dev.unsure
  if (!p.out.wrote.length) return { dev: { ...dev, st: p.state, unsure }, a: { from: dev.head, id: p.id, did: clone(did), plan: p.out, fate: null, committed: false, saw: p.out, head: dev.head } }
  if (fate === 'written') {
    const next = commit({ ...dev, unsure }, p, guards) as Device
    return { dev: next, a: { from: dev.head, id: p.id, did: clone(did), plan: p.out, fate, committed: true, saw: p.out, head: next.head } }
  }
  // No answer, or a failure: the holder has not what the plan would have put in its head. What the step used up
  // before the write is used up (a giving out that was taken to the carrier); nothing new is given out.
  const holder: State = { ...clone(dev.st), offers: dev.st.offers.filter((o) => p.state.offers.some((x) => sameOffer(o, x))) }
  if (!guards.quiet && fate !== 'failed') holder.offers = clone(p.state.offers)
  const committed = fate === 'lost, written'
  const st = mix(committed ? p.state : dev.st, holder)
  // a call the carrier took is made, whatever becomes of its note
  const note = did.t === 'carry' && did.answer === 'took' ? p.out.called?.[0] : undefined
  const tour = { written: clone(p.state.tour), not: clone(dev.st.tour) }
  const next: Device = { st, head: dev.head + (committed ? 1 : 0), receipt: committed ? p.id : dev.receipt, unsure: fate === 'failed' ? (note ? { from: dev.head, id: p.id, known: true, note, tour } : unsure) : { from: dev.head, id: p.id, known: false, ...(note ? { note } : {}), tour } }
  const saw = fate === 'failed' ? told(note ? 'the carrier took it; the note is not written' : 'failed: nothing was written', p.out.called) : told('not known whether it was written', p.out.called)
  return { dev: next, a: { from: dev.head, id: p.id, did: clone(did), plan: p.out, fate, committed, saw, head: next.head } }
}

/** The holder reads the head for the write it has no answer for. It is there if the head carries its mark; then
 *  the holder goes on from what was written, and gives out nothing of the plan (what is owed is given out anew
 *  when it is next looked at, as a new giving out). It is not there otherwise; then the step may be done anew,
 *  on the head as it now is. A call that was made stays made: where its note is not there, the note alone is
 *  written, as a write of its own with a fate of its own. */
function clear (dev: Device, fate: Fate, guards: Guards, checks: Checks, pieces: boolean): { dev: Device, a: Attempt } {
  const u = dev.unsure
  const base = { from: dev.head, id: null, did: { t: 'clear' as const }, plan: null, fate: null, committed: false }
  if (!u) return { dev, a: { ...base, saw: told('nothing to clear'), head: dev.head } }
  const written = !u.known && (guards.receipt ? dev.receipt === u.id : dev.head > u.from)
  if (written) return { dev: { ...dev, st: { ...dev.st, tour: clone(u.tour.written) }, unsure: null }, a: { ...base, saw: told('cleared: it was written'), head: dev.head } }
  const free: Device = { ...dev, st: { ...dev.st, tour: clone(u.tour.not) }, unsure: null }
  if (!u.note) return { dev: free, a: { ...base, saw: told('cleared: it was not written'), head: dev.head } }
  if (!guards.once) {
    // (the fault this guards against: the whole step again, and with it the call)
    const again = attempt({ ...free, st: { ...free.st, offers: [...free.st.offers, clone(u.note)] } }, { t: 'carry', hand: { what: u.note.what, doc: u.note.doc, to: u.note.to }, n: u.note.n, answer: 'took' }, fate, guards, checks, pieces)
    return { dev: again.dev, a: { ...again.a, did: { t: 'clear' }, saw: { ...again.a.saw, answer: `cleared: it was not written; ${again.a.saw.answer}` } } }
  }
  const n = attempt(free, { t: 'note', hand: { what: u.note.what, doc: u.note.doc, to: u.note.to }, n: u.note.n }, fate, guards, checks, pieces)
  // the note's own write may fail or lose its answer: then it is the note that is to be cleared, and the giving out
  // it is for stays with it
  const next: Device = n.a.fate === 'failed' ? { ...n.dev, unsure: { from: dev.head, id: n.a.id as string, known: true, note: u.note, tour: { written: clone(free.st.tour), not: clone(free.st.tour) } } }
    : n.dev.unsure ? { ...n.dev, unsure: { ...n.dev.unsure, note: u.note } } : n.dev
  return { dev: next, a: { ...n.a, did: { t: 'clear' }, saw: { ...n.a.saw, answer: `cleared: it was not written; the note: ${n.a.saw.answer}` } } }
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
