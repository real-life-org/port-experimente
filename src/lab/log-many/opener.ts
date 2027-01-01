// The device that opened a relationship is removed (OPENER.md). Decided (rltp#17, rltp#21 point 4): what a removed
// device wrote without its removal before it does not count; a relationship it opened stays if another device
// had got it, and is gone with the device otherwise. Here with the log of the relation under the rule set of
// side.ts (a key per device) and real holders of the library: which entries count is read off the log, and a
// holder is then opened on what counts.
//   `held` {contact}   what a device's holder holds of the relationship, after an act or after taking it over;
//                      the holder's state is the entry's one content
// and the entries of answer.ts for a request the person accepted (`asked`, `accepted`, `takeover`, `acked`): the
// `accepted` entry holds the answer as the accepting holder kept it in its outbox (`Answer`).
// What a holder has ready to send is not copied from another device's state: it is brought in line with the log.
import { order, take, takeContent, write, type Replica } from '../log-foundation/graph'
import { FELL, side } from './side'
import { decision, sends } from './answer'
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
  /** a device has the answer in its outbox, whether or not the sending is its own */
  takesWhatIsOwedAnyway?: boolean
  /** a device that is not the sender keeps the answer its outbox already had */
  keepsWhatItHad?: boolean
  /** the sender's outbox item is put anew from the log though its holder has one */
  putsItAnew?: boolean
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

/** The answer an acceptance holds: the document's digest and the outbox item as the accepting holder kept it
 *  (the envelope as handed out, the recipient, the thread). Written by the device that accepts. */
export interface Answer { digest: string, item: any }
export const answerText = (digest: string, item: unknown): string => text({ digest, item })

/**
 * A holder's state brought in line with the log, for one device:
 *  - the relationship as the log has it is put (`takeOver` of result.ts), without what is owed for it;
 *  - the answer of every acceptance that counts is in the outbox exactly where the sending is this device's by
 *    the log (`sends` of answer.ts): put there if it is missing (a device that just became the sender, on
 *    whatever state the last `held` shows), taken out if it is there and the sending is another's or done (a
 *    device that was relieved, or whose answer was acknowledged elsewhere). An answer the device already holds
 *    is left as its holder has it, with its own count of attempts.
 *  - Everything else the device owes stays as it is.
 * `base` is the device's own state as it stands. The reason where the log does not say enough.
 */
export function inLine (device: string, base: State, r: Replica, contact: string, request?: string, wrong: Wrong = {}): State | string {
  const rel = relationshipOf(r, contact, wrong)
  if (rel.stands === 'no') return 'no: the log has no relationship with this contact'
  if (rel.stands === 'undetermined') return 'undetermined: the entry is here and the state it names is not'
  const state = takeOver(base, rel.state as State, contact, { withoutOwed: true }).state
  if (request === undefined) return state
  const mine = sends(r, request, device)
  // (an answer whose document is not here stops every device, whether or not the sending is its own: it cannot
  // tell which item of its outbox the acceptance means)
  const wanted = new Set(mine === 'undetermined' ? [] : mine.documents)
  for (const a of decision(r, request).accepted) {
    const t = r.contents[a.content[0] as string]
    if (typeof t !== 'string') return 'undetermined: the answer document is not here'
    const { digest, item } = JSON.parse(t) as Answer
    const has = Object.hasOwn(state.outbox, digest)
    if (wanted.has(t) || wrong.takesWhatIsOwedAnyway === true) { if (!has || wrong.putsItAnew === true) state.outbox[digest] = structuredClone(item) }
    else if (has && wrong.keepsWhatItHad !== true) delete state.outbox[digest]
  }
  return state
}

/** the holder of a device opened on its state in line with the log; the reason where there is none to open */
export async function holderFor (seed: number, device: string, base: State, r: Replica, contact: string, request?: string, wrong: Wrong = {}): Promise<Person | string> {
  const state = inLine(device, base, r, contact, request, wrong)
  return typeof state === 'string' ? state : await opened(seed, device, state)
}
