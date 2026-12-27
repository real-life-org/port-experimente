// Accepting a request on one device beside declining it on another (ANSWER.md). Decided as a direction (rltp#27,
// reading A): what the person has told another human, her other device does not take back in silence. Here as
// entries in the log of the relation, read by what stands before what, not by running the person's acts again:
//   `asked` {request}     a device took the request in
//   `accepted` {request}  the person accepts; the entry holds the answer document as its one content. Writing it is
//                         the release: nothing is sent before the entry with its content is kept
//   `declined` {request}  the person declines
//   `takeover` {accepted}     a device takes over the sending of an acceptance whose writer's key was dropped
// Any key in use writes them (side.ts, `SAYS`). A model: no holder of the library writes or sends here.
import { closure, order, type Entry, type Replica } from '../log-foundation/graph'
import { side } from './side'

export type Outcome = 'yes' | 'no' | 'undetermined'
/** a reading that is wrong on purpose */
export type Wrong = 'the first decision in the order has it' | 'an acceptance that knew of a declining counts' | 'a declining after the acceptance takes it back' | 'any device sends' | 'taking over needs no dropped key' | 'a decision without the request counts'

/** `accepted`: the acceptances that count, in the order of the log; the first is the answer every device shows.
 *  More than one: two devices accepted apart, and each may have sent its own document. `declined`: the declinings
 *  in effect. `stands`: what holds for the request. */
export interface Decision { request: string, stands: 'accepted' | 'declined' | 'open' | 'not asked', accepted: Entry[], declined: Entry[] }

function read (r: Replica): { eff: Entry[], before: Map<string, Set<string>>, dropped: Set<string> } {
  const v = side(r)
  const effect = new Map(v.judged.map((j) => [j.id, j.effect]))
  const eff = order(r).filter((e) => effect.get(e.id) === 'in effect')
  return { eff, before: new Map(eff.map((e) => [e.id, closure(r, e.prev)])), dropped: new Set(v.dropped) }
}
const of = (e: Entry): string => (e.body as { request: string }).request

/**
 * What holds for a request, by all the replica has.
 *  - A decision counts only if an `asked` of its request stands before it.
 *  - An acceptance counts unless a declining in effect, or another acceptance that counts, stands before it: the
 *    device knew, and the person had decided.
 *  - Where an acceptance counts, the request is accepted, whatever was declined beside it or after it. The way
 *    back is to remove the contact.
 *  - Otherwise a declining in effect has it; otherwise the request is open.
 *  - An entry beside a change that drops its writer's key has no effect (side.ts): first of all it counts who may
 *    write.
 */
export function decision (r: Replica, request: string, wrong?: Wrong): Decision {
  const { eff, before } = read(r)
  const mine = eff.filter((e) => ['asked', 'accepted', 'declined'].includes(e.kind) && of(e) === request)
  const asked = mine.filter((e) => e.kind === 'asked')
  const known = (e: Entry): boolean => wrong === 'a decision without the request counts' || asked.some((a) => (before.get(e.id) as Set<string>).has(a.id))
  const declined = mine.filter((e) => e.kind === 'declined' && known(e))
  const accepted: Entry[] = []
  for (const e of mine) {
    if (e.kind !== 'accepted' || !known(e)) continue
    const b = before.get(e.id) as Set<string>
    if (wrong !== 'an acceptance that knew of a declining counts' && declined.some((d) => b.has(d.id))) continue
    if (accepted.some((a) => b.has(a.id))) continue
    accepted.push(e)
  }
  let stands: Decision['stands'] = accepted.length > 0 ? 'accepted' : declined.length > 0 ? 'declined' : asked.length > 0 ? 'open' : 'not asked'
  if (wrong === 'the first decision in the order has it') { const first = mine.find((e) => e.kind !== 'asked' && known(e)); if (first) stands = first.kind === 'accepted' ? 'accepted' : 'declined' }
  if (wrong === 'a declining after the acceptance takes it back' && accepted.length > 0 && declined.some((d) => accepted.every((a) => (before.get(d.id) as Set<string>).has(a.id)))) stands = 'declined'
  return { request, stands, accepted, declined }
}

/** Who sends for an acceptance, by all the replica has: its writer while the writer's key is in use. Once that key
 *  is dropped, the writer of the first `takeover` in effect for the acceptance that has the dropping before it (a
 *  `takeover` written while the key was in use says nothing, then and later); once that one's key is dropped, the
 *  next in the same way. `null`: the sending is with no device. */
function sender (x: { eff: Entry[], before: Map<string, Set<string>>, dropped: Set<string> }, a: Entry, wrong?: Wrong): string | null {
  const takeovers = x.eff.filter((e) => e.kind === 'takeover' && (e.body as { accepted: string }).accepted === a.id)
  if (wrong === 'taking over needs no dropped key' && takeovers.length > 0) return takeovers[0]!.writer
  let holder = a.writer
  while (x.dropped.has(holder)) {
    const drops = x.eff.filter((e) => e.kind === 'keys' && ((e.body as { drop?: string[] }).drop ?? []).includes(holder))
    const at = takeovers.findIndex((t) => drops.some((d) => (x.before.get(t.id) as Set<string>).has(d.id)))
    if (at < 0) return null
    // (a taking over is followed once)
    holder = takeovers.splice(at, 1)[0]!.writer
  }
  return holder
}

/** What a device has to send for a request, by its replica alone (so the same after it was started again): the
 *  answer document of every acceptance that counts and that is its own to send (`sender`), unless an
 *  acknowledgement of that document is held down (`acked`). No other device sends. `undetermined`: the entry is
 *  here and its document is not. */
export function sends (r: Replica, request: string, device: string, wrong?: Wrong): { documents: string[] } | 'undetermined' {
  const x = read(r)
  const d = decision(r, request, wrong)
  const acked = new Set(x.eff.filter((e) => e.kind === 'acked').map((e) => (e.body as { doc: string }).doc))
  const out: string[] = []
  for (const a of d.accepted) {
    if (wrong !== 'any device sends' && sender(x, a, wrong) !== device) continue
    const name = a.content[0] as string
    if (acked.has(name)) continue
    const text = r.contents[name]
    if (typeof text !== 'string') return 'undetermined'
    out.push(text)
  }
  return { documents: out }
}

/** Is the sending of an acceptance that counts with no device (its writer's key was dropped and none took over,
 *  or the one that took over was dropped too)? */
export function unsent (r: Replica, request: string): string[] {
  const x = read(r)
  const acked = new Set(x.eff.filter((e) => e.kind === 'acked').map((e) => (e.body as { doc: string }).doc))
  return decision(r, request).accepted.filter((a) => sender(x, a) === null && !acked.has(a.content[0] as string)).map((a) => a.id)
}
