// The device that opened a relationship is removed (OPENER.md). Decided (rltp#17, rltp#21 point 4): what a removed
// device wrote without its removal before it does not count; a relationship it opened stays if another device
// had got it, and is gone with the device otherwise. Here with the log of the relation under the rule set of
// side.ts (a key per device) and real holders of the library: which entries count is read off the log, and a
// holder is then opened on what counts.
//   `held` {contact}   what a device's holder holds of the relationship, after an act or after taking it over;
//                      the holder's state is the entry's one content
// and the entries of answer.ts for a request the person accepted (`asked`, `accepted`, `takeover`, `acked`): the
// `accepted` entry holds the answer document as the holder handed it out.
import { order, take, takeContent, write, type Replica } from '../log-foundation/graph'
import { FELL, side } from './side'
import { sends } from './answer'
import { opened, takeOver, type State } from './result'
import type { Person } from './state'

/* eslint-disable @typescript-eslint/no-explicit-any */

export type Outcome = 'yes' | 'no' | 'undetermined'
/** a reading that is wrong on purpose */
export interface Wrong {
  /** an entry that fell beside the removal of its writer's key counts all the same */
  whatFellCounts?: boolean
  /** the first `held` in the order of the log has it, not the last */
  theFirstHasIt?: boolean
  /** a device takes what is owed for the relationship, whether or not the sending is its own */
  takesWhatIsOwedAnyway?: boolean
}

/** a value as text, whatever order its fields were put in */
export const text = (v: unknown): string => JSON.stringify(v, (_k, x) => (x !== null && typeof x === 'object' && !Array.isArray(x)) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a < b ? -1 : 1)) : x)

/** entries and the contents they name, from one replica to another */
export const hand = (to: Replica, from: Replica): void => { for (const e of order(from)) take(to, e); for (const [name, t] of Object.entries(from.contents)) takeContent(to, name, t) }
export const meet = (x: Replica, y: Replica): void => { hand(x, y); hand(y, x) }

/** a device writes down what its holder holds of the relationship */
export const holds = (r: Replica, device: string, contact: string, state: State): string => write(r, device, 'held', { contact }, [text(state)]).id

/** The relationship as the log has it: the last `held` in effect for the contact, in the order of the log.
 *  `yes`: it stands, with the state a holder is opened on. `no`: no `held` in effect (none written, or all of
 *  them fell with their writer's key). `undetermined`: the entry is here and its content is not. */
export function relationshipOf (r: Replica, contact: string, wrong: Wrong = {}): { stands: Outcome, by?: string, entry?: string, state?: State } {
  const effect = new Map(side(r).judged.map((j) => [j.id, j.effect as string]))
  const counts = (id: string): boolean => effect.get(id) === 'in effect' || (wrong.whatFellCounts === true && effect.get(id) === FELL)
  const all = order(r).filter((e) => e.kind === 'held' && (e.body as { contact: string }).contact === contact && counts(e.id))
  const e = wrong.theFirstHasIt === true ? all[0] : all[all.length - 1]
  if (e === undefined) return { stands: 'no' }
  const t = r.contents[e.content[0] as string]
  if (typeof t !== 'string') return { stands: 'undetermined', by: e.writer, entry: e.id }
  return { stands: 'yes', by: e.writer, entry: e.id, state: JSON.parse(t) as State }
}

/**
 * The holder of a device that has the log: opened on the device's own state (`base`) with the relationship as
 * the log has it. What is owed for the relationship (the answer document in the outbox) it takes only where the
 * sending is its own by the log (`sends` of answer.ts, for `request`); otherwise that stays with the device whose
 * it is. The reason where there is nothing to open a holder on.
 */
export async function holderFor (seed: number, device: string, base: State, r: Replica, contact: string, request?: string, wrong: Wrong = {}): Promise<Person | string> {
  const rel = relationshipOf(r, contact, wrong)
  if (rel.stands === 'no') return 'no: the log has no relationship with this contact'
  if (rel.stands === 'undetermined') return 'undetermined: the entry is here and the state it names is not'
  let mine = false
  if (request !== undefined) {
    const s = sends(r, request, device)
    if (s === 'undetermined') return 'undetermined: the answer document is not here'
    mine = s.documents.length > 0
  }
  return await opened(seed, device, takeOver(base, rel.state as State, contact, { withoutOwed: !(mine || wrong.takesWhatIsOwedAnyway === true) }).state)
}
