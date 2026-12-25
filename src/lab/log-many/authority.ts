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
export function authority (r: Replica, way: Way): Authority {
  const g = (r.accepted[r.log] as Entry).body as { root?: string, next?: string }
  if (!isObj(g) || typeof g.root !== 'string' || g.root === '') throw new Error('this log names no root key')
  const all = order(r).filter(form)
  const arrived = Object.keys(r.accepted)
  const out: Authority = { roots: [], changes: [], was: [], contested: false }
  const been = new Set<string>([g.root])
  // a key is root by the changes that made it so (none for the key of the genesis); several changes that stand
  // beside each other and name one key are read together
  const todo: Array<{ key: string, by: string[], next?: string }> = [{ key: g.root, by: [], next: g.next }]
  while (todo.length > 0) {
    const at = todo.shift() as { key: string, by: string[], next?: string }
    const after = (e: Entry): boolean => at.by.length === 0 || at.by.some((id) => closure(r, e.prev).has(id))
    const fit = way === 'committed'
      ? all.filter((e) => at.next !== undefined && e.writer === e.body.to && commit(e.body.to) === at.next && after(e) && !been.has(e.body.to))
      : all.filter((e) => e.writer === at.key && after(e) && !been.has(e.body.to))
    // Only changes that stand beside each other are weighed by a rule. One that has another before it was written
    // when the key's place was taken already (on its word), or is read against what that one commits to.
    const beside = fit.filter((e) => !fit.some((x) => x.id !== e.id && closure(r, e.prev).has(x.id)))
    const chosen = way === 'committed' || way === 'both stand' ? beside : way === 'the first in the order' ? beside.slice(0, 1) : way === 'the last in the order' ? beside.slice(-1) : [...beside].sort((a, b) => arrived.indexOf(a.id) - arrived.indexOf(b.id)).slice(0, 1)
    if (chosen.length === 0) { out.roots.push(at.key); continue }
    out.was.push(at.key)
    for (const e of chosen) out.changes.push(e.id)
    // what comes next, by the key made root and (committed) by what it commits to
    const groups = new Map<string, { key: string, by: string[], next?: string }>()
    for (const e of chosen) {
      const name = way === 'committed' ? `${e.body.to}|${e.body.next ?? ''}` : e.body.to
      const group = groups.get(name) ?? { key: e.body.to, by: [], next: way === 'committed' ? e.body.next : undefined }
      group.by.push(e.id); groups.set(name, group)
    }
    if (way === 'committed' && groups.size > 1) out.contested = true
    for (const e of chosen) been.add(e.body.to)
    todo.push(...groups.values())
  }
  out.was = [...new Set(out.was)].sort()
  out.roots = [...new Set(out.roots)].sort()
  return out
}

/** Whether the entry's writer was root at the entry: the genesis names the key or a change in effect before the
 *  entry made it root, and every change in effect that takes the key's place stands after the entry. Beside
 *  such a change the change has it, as with every key in side.ts. */
export function rootAt (r: Replica, way: Way, id: string): boolean {
  const e = r.accepted[id] as Entry
  const g = (r.accepted[r.log] as Entry).body as { root: string }
  const a = authority(r, way)
  const changes = a.changes.map((c) => r.accepted[c] as Entry & { body: { to: string } })
  const before = closure(r, e.prev)
  if (e.writer !== g.root && !changes.some((c) => c.body.to === e.writer && before.has(c.id))) return false
  // the changes that took this key's place: on its word those it wrote; committed, those that came after it
  const took = way === 'committed'
    ? changes.filter((c) => c.body.to !== e.writer && (e.writer === g.root || changes.some((m) => m.body.to === e.writer && closure(r, c.prev).has(m.id))))
    : changes.filter((c) => c.writer === e.writer)
  return took.every((c) => closure(r, [c.id]).has(e.id))
}

/** Whether the old secret is rid of: `yes` if on every replica no root key that stands is one of `held` (the keys
 *  who has the old secret can use) and nothing is contested; `no` if on every replica one is; `undetermined` if
 *  the replicas say different things, and no entry will bring them to say the same. */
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
  if (from === undefined || from.log !== old.log) throw new Error('this log does not continue that one')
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
  const names = candidates.filter((c) => gen(c).body.from?.log === old.log)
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
    out[c.log] = authority(upTo, way === 'committed' ? 'both stand' : way).roots.includes(gen(c).writer) ? 'undetermined' : 'no'
  }
  return out
}
