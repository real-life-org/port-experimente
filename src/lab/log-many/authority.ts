// A log gets a root key that does not come from the secret its first root key came from: the secret was on every
// device, and one day it shall be on none. Three ways are read here, over the logs of side.ts:
//   - a change written in the log on the word of the root key that stands (`root` {to}), under four rules for two
//     changes that stand beside each other;
//   - a change the genesis has committed to: it names the digest of the next root key, and only an entry written
//     with that key counts (`root` {to, next?}, in the genesis `next`);
//   - the log is continued in a new log, whose genesis names the old log and the heads it goes on from.
// Keys are names, as in side.ts: who holds a key is said by the caller (`rid`). Nothing here changes side.ts: who
// is root is read apart, and `rootAt` says whether a key was root at an entry.
import { createHash } from 'node:crypto'
import { closure, genesis, heads, order, replica, type Entry, type Replica } from '../log-foundation/graph'

/** what stands when two changes of one root key are written beside each other */
export type Rule = 'both stand' | 'the first in the order' | 'the last in the order' | 'the first taken in'
export type Way = Rule | 'committed'
export type Outcome = 'yes' | 'no' | 'undetermined'

/** what a genesis commits to: the digest of the key's name (the bench has no keys, a name stands for one) */
export const commit = (key: string): string => createHash('sha256').update(`root|${key}`).digest('hex')

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x)
const fromForm = (x: unknown): x is { log: string, heads: string[] } => isObj(x) && typeof x.log === 'string' && Array.isArray(x.heads) && x.heads.length > 0 && x.heads.every((h) => typeof h === 'string')
const form = (e: Entry): e is Entry & { body: { to: string, next?: string } } => e.kind === 'root' && isObj(e.body) && typeof e.body.to === 'string' && e.body.to !== '' && (e.body.next === undefined || typeof e.body.next === 'string') && e.content.length === 0

/** `roots`: the root keys that stand, by all the replica has. `changes`: the `root` entries in effect. `was`: every
 *  key that was root and is no more. `contested`: under `committed`, the key the genesis committed to wrote two
 *  changes beside each other that commit to different next keys. */
export interface Authority { roots: string[], changes: string[], was: string[], contested: boolean }

/** Who is root.
 *
 *  On the word of the root key: a `root` {to} counts if its writer was root at its place: the genesis names it,
 *  or a change in effect that stands before the entry made it root. A key that was root does not come back.
 *  Where one root key wrote several such entries beside each other, the rule says which count: all of them, the
 *  first or the last in the one order of the log, or the one this replica took in first (which differs from
 *  replica to replica). One that has another of them before it does not count under any rule: its writer had
 *  seen the key's place taken.
 *
 *  Committed: the genesis names the digest of the next root key (`next`). A `root` {to, next?} counts if it is
 *  written with the key `to`, that key's digest is the commitment that stands at its place, and no other such
 *  entry stands before it; it commits to the key after it, or to none. The key that stands signs nothing here:
 *  holding it gives no say in what comes next. */
export function authority (r: Replica, way: Way): Authority { const a = read(r, way); return { roots: a.roots, changes: a.changes, was: a.was, contested: a.contested } }

type Change = Entry & { body: { to: string, next?: string } }
interface Read extends Authority { counted: Change[], follows: (c: Change) => Change[], firsts: Change[], last: (c: Change) => boolean }

/** One reading for all ways, and for `authority`, `rootAt` and `hers` alike. A place is what a change has to fit:
 *  on the word of a root key the key that writes it, committed the digest its key has to have. A place is held
 *  from the genesis, or from the changes in effect that lead to it, on whichever branch they stand; a change
 *  fits only if one of them stands before it. The changes that fit a place are read once, with all of them
 *  known. Read until nothing moves: which changes lead to a place depends on the changes before them. */
function read (r: Replica, way: Way): Read {
  const g = (r.accepted[r.log] as Entry).body as { root?: string, next?: string }
  if (!isObj(g) || typeof g.root !== 'string' || g.root === '') throw new Error('this log names no root key')
  const root = g.root
  const all = order(r).filter(form) as Change[]
  const arrived = Object.keys(r.accepted)
  const anc = new Map(all.map((e) => [e.id, closure(r, e.prev)]))
  const before = (e: Change, id: string): boolean => (anc.get(e.id) as Set<string>).has(id)
  const committed = way === 'committed'
  const start = committed ? g.next : root
  const fits = (e: Change, place: string): boolean => committed ? e.writer === e.body.to && commit(e.body.to) === place : e.writer === place && e.body.to !== e.writer
  const leadsTo = (e: Change): string | undefined => committed ? e.body.next : e.body.to
  let counted: Change[] = []
  /** The same change made more than once (by devices apart, on different pasts) is one change: the entries fit
   *  the same place, name the same key and lead to the same place. */
  const sameChange = (c: Change, x: Change): boolean => x.writer === c.writer && x.body.to === c.body.to && leadsTo(x) === leadsTo(c)
  let chosenAt = new Map<string, Change[]>()
  for (let round = 0; ; round++) {
    if (round > all.length + 2) throw new Error('the changes of this log do not settle')
    const places = new Map<string, string[]>()
    for (const c of counted) { const to = leadsTo(c); if (to !== undefined) places.set(to, [...(places.get(to) ?? []), c.id]) }
    if (start !== undefined && !places.has(start)) places.set(start, [])
    const next: Change[] = []
    chosenAt = new Map()
    for (const [place, by] of places) {
      // (a key that was root does not come back: not the key of the genesis, and no key that handed on before the
      // entry, by the entry's own past)
      const fresh = (e: Change): boolean => e.body.to !== root && !counted.some((x) => before(e, x.id) && (committed ? x.body.to === e.body.to : x.writer === e.body.to))
      const fit = all.filter((e) => fits(e, place) && (place === start || by.some((id) => before(e, id))) && fresh(e))
      // Only changes that stand beside each other are weighed by a rule. One that has another before it was written
      // when the place was taken already.
      const beside = fit.filter((e) => !fit.some((x) => x.id !== e.id && before(e, x.id)))
      // a rule picks a change, and with it every entry that is the same change
      const picked = committed || way === 'both stand' ? beside : way === 'the first in the order' ? beside.slice(0, 1) : way === 'the last in the order' ? beside.slice(-1) : [...beside].sort((a, b) => arrived.indexOf(a.id) - arrived.indexOf(b.id)).slice(0, 1)
      const chosen = beside.filter((e) => picked.some((x) => sameChange(x, e)))
      chosenAt.set(place, chosen)
      next.push(...chosen)
    }
    const same = next.length === counted.length && next.every((e) => counted.some((x) => x.id === e.id))
    counted = all.filter((e) => next.some((x) => x.id === e.id))
    if (same) break
  }
  /** the changes in effect that follow a change: they take the place it led to and have it, or an entry that is
   *  the same change, before them. So one change that follows any of these entries follows the change. */
  const follows = (c: Change): Change[] => {
    const to = leadsTo(c)
    if (to === undefined) return []
    const made = counted.filter((x) => sameChange(c, x))
    return (chosenAt.get(to) ?? []).filter((e) => made.some((x) => before(e, x.id)))
  }
  const firsts = start === undefined ? [] : chosenAt.get(start) ?? []
  // A key is root if the genesis made it so and no change is in effect, or a change made it so that nothing
  // follows. So the changes are the edges of a graph over the keys, each read by its own past, and the roots are
  // the keys an edge leads to and no edge leads on from. A key that handed on along one branch and was made root
  // again beside that, by another change, is root.
  const roots = new Set<string>(); const handed = new Set<string>()
  if (firsts.length === 0) roots.add(root); else handed.add(root)
  // The same change made on several branches is one change, so changes can follow each other in a circle that
  // no entry closes by itself (`n → x → z → n`, each step on another branch). A change is the last of its line
  // if every change that follows it, however far, is followed by it again: nothing leads on from there. That is
  // a change nothing follows, or a circle nothing leaves; every key of such a circle is root.
  // (the name of a change in this graph says exactly what `sameChange` compares, with nothing a key's name could imitate)
  const name = (c: Change): string => JSON.stringify([c.writer, c.body.to, leadsTo(c) ?? null])
  const onward = new Map<string, Set<string>>()
  for (const c of counted) { const to = onward.get(name(c)) ?? new Set<string>(); for (const e of follows(c)) to.add(name(e)); onward.set(name(c), to) }
  const reach = (from: string): Set<string> => { const seen = new Set<string>(); const todo = [...(onward.get(from) ?? [])]; while (todo.length > 0) { const x = todo.pop() as string; if (seen.has(x)) continue; seen.add(x); todo.push(...(onward.get(x) ?? [])) } return seen }
  const reached = new Map([...onward.keys()].map((k) => [k, reach(k)]))
  const last = (c: Change): boolean => [...(reached.get(name(c)) as Set<string>)].every((x) => (reached.get(x) as Set<string>).has(name(c)))
  for (const c of counted) (last(c) ? roots : handed).add(c.body.to)
  // contested: the changes that fit one place commit to different keys
  const contested = committed && [...chosenAt.values()].some((chosen) => new Set(chosen.map((e) => e.body.next ?? '')).size > 1)
  return { roots: [...roots].sort(), changes: counted.map((e) => e.id), was: [...handed].filter((k) => !roots.has(k)).sort(), contested, counted, follows, firsts, last }
}

/** Whether the entry's writer was root at the entry: the genesis names the key or a change in effect before the
 *  entry made it root, and every change in effect that follows from there stands after the entry. Beside
 *  such a change the change has it, as with every key in side.ts. Read from the same reading as `authority`. */
export function rootAt (r: Replica, way: Way, id: string): boolean {
  const e = r.accepted[id] as Entry
  const g = (r.accepted[r.log] as Entry).body as { root: string }
  const a = read(r, way)
  const before = closure(r, e.prev)
  const after = (c: Change): boolean => closure(r, [c.id]).has(e.id)
  // by the genesis: no first change, or every first change stands after the entry
  if (e.writer === g.root && a.firsts.every(after)) return true
  // by a change before the entry that nothing follows, or that only changes after the entry follow
  // (or that stands in a circle of changes nothing leaves: there nothing takes the key's place)
  return a.counted.some((c) => c.body.to === e.writer && before.has(c.id) && (a.follows(c).every(after) || (a.follows(c).length > 0 && a.last(c))))
}

/** Whether the old secret is rid of: `yes` if on every replica no root key that stands is one of `held` (the keys
 *  who has the old secret can use) and nothing is contested; `no` if on every replica one is; `undetermined` if
 *  the replicas say different things as they stand. (Whether an exchange brings them to say the same depends on
 *  the way: by the first taken in it does not; a replica that is merely behind comes to the same.) */
export function rid (replicas: Replica[], way: Way, held: string[]): Outcome {
  const each = replicas.map((r) => { const a = authority(r, way); return !a.contested && !a.roots.some((k) => held.includes(k)) })
  return each.every((x) => x) ? 'yes' : each.some((x) => x) ? 'undetermined' : 'no'
}

/** The log goes on in a new log. Its genesis is a `side` like any, and names the log it continues and the heads
 *  it goes on from (`from`); it is written with the root key of the old log (anyone who reads a log could name
 *  it otherwise). Nothing is copied: what stands in the old log up to these heads is read from there. */
export function continued (old: Replica, o: { by: string, root: string, control: string, keys: string[], next?: string, enter?: boolean }): Replica {
  const body: Record<string, unknown> = { control: o.control, keys: o.keys, root: o.root, from: { log: old.log, heads: heads(old) } }
  if (o.next !== undefined) body.next = o.next
  if (o.enter !== undefined) body.enter = o.enter
  return replica(genesis(o.by, 'side', body))
}

/** What a continuation carries of the old log: the entries up to the heads its genesis names, each with the id it
 *  has. `undefined` if this replica of the old log has not all of them: then nothing can be said yet. What was
 *  written in the old log beside these heads or after them is not carried, whoever wrote it. */
export function carried (old: Replica, next: Replica): Entry[] | undefined {
  const from = ((next.accepted[next.log] as Entry).body as { from?: { log: string, heads: string[] } }).from
  if (!fromForm(from) || from.log !== old.log) throw new Error('this log does not continue that one')
  if (from.heads.some((h) => old.accepted[h] === undefined)) return undefined
  const ids = closure(old, from.heads)
  return order(old).filter((e) => ids.has(e.id))
}

/** Whether a log that names the old one is the person's continuation of it, for a reader.
 *
 *  `listed`: the reader has the person's new directory (found with the new secret) and it lists her logs: the
 *  listed one is hers, another is not. Without it the reader has the logs alone:
 *  - the old genesis commits to a next root key: a continuation whose root key has that digest is hers, another
 *    is not; two that have it are `undetermined` (the new key itself continued twice);
 *  - no commitment: `no` if the genesis was not written with a root key of the old log that stood at the heads
 *    it names, `undetermined` otherwise, however many the reader has seen: who holds the old root key can write
 *    another at any time, and the logs do not say which is hers. */
export function hers (old: Replica, candidates: Replica[], way: Way, o: { listed?: string[] } = {}): Record<string, Outcome> {
  const out: Record<string, Outcome> = {}
  const g = (old.accepted[old.log] as Entry).body as { next?: string }
  const gen = (c: Replica): Entry & { body: { root: string, from?: { log: string, heads: string[] } } } => c.accepted[c.log] as Entry & { body: { root: string, from?: { log: string, heads: string[] } } }
  // (two replicas of one log are one continuation)
  candidates = candidates.filter((c, i) => candidates.findIndex((x) => x.log === c.log) === i)
  // (a genesis that names the old log and has not the form of a continuation continues nothing)
  const names = candidates.filter((c) => { const b = gen(c).body as unknown; return isObj(b) && typeof b.root === 'string' && fromForm(b.from) && b.from.log === old.log })
  for (const c of candidates) if (!names.includes(c)) out[c.log] = 'no'
  if (o.listed !== undefined) { for (const c of names) out[c.log] = o.listed.includes(c.log) ? 'yes' : 'no'; return out }
  if (way === 'committed' && g.next !== undefined) {
    const fit = names.filter((c) => commit(gen(c).body.root) === g.next && gen(c).writer === gen(c).body.root)
    for (const c of names) out[c.log] = !fit.includes(c) ? 'no' : fit.length === 1 ? 'yes' : 'undetermined'
    return out
  }
  for (const c of names) {
    const from = gen(c).body.from as { log: string, heads: string[] }
    if (from.heads.some((h) => old.accepted[h] === undefined)) { out[c.log] = 'undetermined'; continue }
    const ids = closure(old, from.heads)
    const upTo: Replica = { ...old, accepted: Object.fromEntries(Object.entries(old.accepted).filter(([id]) => ids.has(id))), held: {} }
    out[c.log] = authority(upTo, way).roots.includes(gen(c).writer) ? 'undetermined' : 'no'
  }
  return out
}
