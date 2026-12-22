// The foundation under a log that several writers keep (log-foundation/
// FOUNDATION.md): entries with predecessors, what a replica accepts and what
// it holds back, heads, and one order that is the same on every replica.
//
// This part orders and nothing else. It knows no member, no device and no
// right: whether an entry has an effect is the rule set's to say (rules.ts).
// An entry's id stands for a digest of all of it; the form of an entry (its
// bytes, its signature) is not modelled and not fixed here.
import { createHash } from 'node:crypto'

/** the most predecessors one entry names */
export const PREV_MAX = 32

/** One entry. `log`: the genesis it belongs to. `prev`: the heads its writer held when writing, sorted. `content`:
 *  digests of contents that travel beside the entry, under their digest. */
export interface Entry { id: string, log: string, prev: string[], writer: string, kind: string, body: unknown, content: string[] }

/** One replica of one log: what it accepted, what it holds back because a predecessor is missing, and the contents
 *  it has. Plain data. */
export interface Replica { log: string, accepted: Record<string, Entry>, held: Record<string, Entry>, contents: Record<string, string> }

const canon = (x: unknown): unknown => (Array.isArray(x) ? x.map(canon) : x && typeof x === 'object' ? Object.fromEntries(Object.keys(x as object).sort().map((k) => [k, canon((x as Record<string, unknown>)[k])])) : x)
export const digest = (x: unknown): string => createHash('sha256').update(JSON.stringify(canon(x))).digest('hex').slice(0, 20)
export const contentId = (text: string): string => 'c:' + digest(text)
export const idOf = (e: Omit<Entry, 'id'>): string => 'e:' + digest([e.log, e.prev, e.writer, e.kind, e.body, e.content])

/** the first entry of a log; its id is the log's name */
export function genesis (writer: string, kind: string, body: unknown): Entry {
  const e = { log: '', prev: [] as string[], writer, kind, body, content: [] as string[] }
  const id = idOf(e)
  return { ...e, id, log: id }
}
/** frozen all the way down: the one boundary of what a replica has. An entry a replica keeps cannot be changed
 *  through anything that hands it out (the order, a view, a page before it is copied): a change throws. */
function sealed<T> (x: T): T {
  if (x !== null && typeof x === 'object' && !Object.isFrozen(x)) { for (const v of Object.values(x as object)) sealed(v); Object.freeze(x) }
  return x
}
const isReplica = (x: unknown): x is Replica => typeof x === 'object' && x !== null && 'accepted' in x && 'held' in x && 'contents' in x && 'log' in x
/** A copy that shares nothing with what it was made of. A copy of a replica is a replica: the entries it keeps
 *  are sealed like the original's. A copy of an entry is the caller's own and can be changed. */
export const copy = <T>(x: T): T => {
  const c = JSON.parse(JSON.stringify(x)) as T
  if (isReplica(c)) { for (const e of Object.values(c.accepted)) sealed(e); for (const e of Object.values(c.held)) sealed(e) }
  return c
}
/** Plain data: what is the same after being written down and read again. Null, true and false, text, whole and
 *  broken numbers that are finite (and not the negative zero, which reads back as zero), lists of plain data
 *  without holes, and objects of plain data with nothing but their own named members. Not: a member that is
 *  undefined, a date, a function, a symbol, an instance of a class. Only plain data is an entry: a replica keeps
 *  a copy, and what does not survive copying would be one thing on the writer's replica and another on the next. */
export function plain (x: unknown, depth = 0): boolean {
  if (x === null || typeof x === 'boolean' || typeof x === 'string') return true
  if (typeof x === 'number') return Number.isFinite(x) && !Object.is(x, -0)
  if (typeof x !== 'object' || depth > DEPTH_MAX) return false
  if (Array.isArray(x)) { for (let i = 0; i < x.length; i++) if (!Object.hasOwn(x, i) || !plain(x[i], depth + 1)) return false; return Object.keys(x).length === x.length }
  const proto = Object.getPrototypeOf(x)
  if (proto !== Object.prototype && proto !== null) return false
  if (Object.getOwnPropertySymbols(x).length) return false
  return Object.values(x as object).every((v) => plain(v, depth + 1))
}
/** how deep an entry may be nested (a stand-in bound: deeper is refused, not worked through) */
export const DEPTH_MAX = 64
/** the members an entry has, and no other: a member beyond them would not be in its id */
const MEMBERS = ['body', 'content', 'id', 'kind', 'log', 'prev', 'writer']
/** the entry as a replica keeps it: its own copy, sealed */
const kept = (e: Entry): Entry => sealed(JSON.parse(JSON.stringify(e)) as Entry)
/** a replica keeps its own copy of every entry: nothing a caller does to an entry it handed in or got back reaches
 *  what the replica has */
export const replica = (g: Entry): Replica => ({ log: g.id, accepted: { [g.id]: kept(g) }, held: {}, contents: {} })
/** whether a replica has an entry under this name: its own, never a name every object has */
export const has = (m: Record<string, unknown>, id: string): boolean => Object.hasOwn(m, id)

/** the entries a replica accepted that no accepted entry names as a predecessor, sorted */
export function heads (r: Replica): string[] {
  const named = new Set<string>()
  for (const e of Object.values(r.accepted)) for (const p of e.prev) named.add(p)
  return Object.keys(r.accepted).filter((id) => !named.has(id)).sort()
}

/** The height of every accepted entry: the length of the longest way down to the genesis. Worked out once over
 *  the whole replica, in one pass per entry: no set of ancestors is kept per entry. */
export function heights (r: Replica): Map<string, number> {
  const h = new Map<string, number>()
  const todo = Object.keys(r.accepted)
  // an explicit stack: a long chain must not exhaust the call stack
  for (const start of todo) {
    if (h.has(start)) continue
    const stack = [start]
    while (stack.length) {
      const id = stack[stack.length - 1] as string
      const e = r.accepted[id] as Entry
      const open = e.prev.filter((p) => !h.has(p))
      if (open.length) { stack.push(...open); continue }
      h.set(id, e.prev.length ? 1 + Math.max(...e.prev.map((p) => h.get(p) as number)) : 0)
      stack.pop()
    }
  }
  return h
}

/** The one order of the accepted entries, the same on every replica that has the same entries: by height, then by
 *  id. An entry stands after all its ancestors. Among entries of which none is the other's ancestor the order is
 *  arbitrary and says nothing of the time they were written. */
export function order (r: Replica): Entry[] {
  const h = heights(r)
  return Object.values(r.accepted).sort((a, b) => (h.get(a.id) as number) - (h.get(b.id) as number) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
}

/** an entry and all its ancestors, among what was accepted */
export function closure (r: Replica, ids: string[]): Set<string> {
  const seen = new Set<string>()
  const stack = ids.filter((id) => has(r.accepted, id))
  while (stack.length) {
    const id = stack.pop() as string
    if (seen.has(id)) continue
    seen.add(id)
    stack.push(...(r.accepted[id] as Entry).prev)
  }
  return seen
}
export const isAncestor = (r: Replica, older: string, younger: string): boolean => older !== younger && closure(r, [younger]).has(older)

export type Taken = 'accepted' | 'duplicate' | `held: missing ${string}` | `refused: ${string}`

/** A replica takes an entry in. The form is checked first; an entry all of whose predecessors are accepted is
 *  accepted; one with a predecessor missing is held back, with nothing of it in effect. Accepting an entry lets
 *  go of every held entry that was waiting for it. The order of arrival decides nothing. */
export function take (r: Replica, e: Entry): Taken {
  // what is handed in may be anything: it is an entry only with every field of an entry, each of its kind
  const x = e as unknown as Record<string, unknown>
  const strings = (v: unknown): boolean => Array.isArray(v) && v.every((y) => typeof y === 'string')
  if (typeof e !== 'object' || e === null || !plain(e) || ['id', 'log', 'writer', 'kind'].some((k) => typeof x[k] !== 'string') || !strings(x.prev) || !strings(x.content) || JSON.stringify(Object.keys(x).sort()) !== JSON.stringify(MEMBERS)) return 'refused: not an entry'
  if (e.log !== r.log) return 'refused: another log'
  // the genesis handed in again: the one this replica has, or not this log's
  if (!e.prev.length) return JSON.stringify(canon(e)) === JSON.stringify(canon(r.accepted[r.log])) ? 'duplicate' : 'refused: no predecessor'
  if (idOf(e) !== e.id) return 'refused: the id is not the digest of the entry'
  if (e.prev.length > PREV_MAX) return `refused: more than ${PREV_MAX} predecessors`
  if (e.prev.some((p, i) => i > 0 && (e.prev[i - 1] as string) >= p)) return 'refused: the predecessors are not sorted and distinct'
  if (has(r.accepted, e.id)) return 'duplicate'
  const missing = e.prev.filter((p) => !has(r.accepted, p))
  if (missing.length) { r.held[e.id] = kept(e); return `held: missing ${missing.join(' ')}` }
  r.accepted[e.id] = kept(e)
  delete r.held[e.id]
  for (let moved = true; moved;) {
    moved = false
    for (const w of Object.values(r.held)) if (w.prev.every((p) => has(r.accepted, p))) { r.accepted[w.id] = w; delete r.held[w.id]; moved = true }
  }
  return 'accepted'
}

/** An entry a writer makes on its replica: it names every head the replica has. With more heads than an entry
 *  may name, the heads are first brought together (`join`): otherwise an entry would be written that does not
 *  come after something its writer had seen. */
export function write (r: Replica, writer: string, kind: string, body: unknown, texts: string[] = []): Entry {
  const prev = heads(r)
  if (prev.length > PREV_MAX) throw new Error(`write: ${prev.length} heads, and an entry names at most ${PREV_MAX}: join first`)
  if (texts.some((t) => typeof t !== 'string')) throw new Error('write: a content is a text')
  const content = texts.map(contentId).sort()
  const e0 = { log: r.log, prev, writer, kind, body, content }
  // (what is not plain data is refused before the replica is touched: the writer's replica stays as it was)
  if (!plain(e0)) throw new Error('write: an entry is plain data; this would not survive being written down')
  const e = { ...e0, id: idOf(e0) }
  if (take(r, e) !== 'accepted') throw new Error('write: an own entry was not accepted')
  for (const t of texts) r.contents[contentId(t)] = t
  return copy(e)
}
/** Entries that bring heads together until an entry can name them all. A join says nothing but that its writer
 *  had seen these heads. */
export function join (r: Replica, writer: string): Entry[] {
  const made: Entry[] = []
  for (let hs = heads(r); hs.length > PREV_MAX; hs = heads(r)) {
    const e0 = { log: r.log, prev: hs.slice(0, PREV_MAX), writer, kind: 'join', body: null, content: [] as string[] }
    const e = { ...e0, id: idOf(e0) }
    if (take(r, e) !== 'accepted') throw new Error('join: an own entry was not accepted')
    made.push(copy(e))
  }
  return made
}

/** the contents accepted entries name and the replica does not have */
export function missingContents (r: Replica): string[] {
  const want = new Set<string>()
  for (const e of Object.values(r.accepted)) for (const c of e.content) if (!has(r.contents, c)) want.add(c)
  return [...want].sort()
}
/** A replica takes a content in: only under the digest it has. A text that is not what its name says is refused. */
export function takeContent (r: Replica, name: string, text: string): boolean {
  if (typeof text !== 'string' || contentId(text) !== name) return false
  r.contents[name] = text
  return true
}
/** A replica has all of what it knows of: nothing held back, and every content its entries name, each being what
 *  its name says. Two replicas with the same heads can differ in this. */
export const whole = (r: Replica): boolean => Object.keys(r.held).length === 0 && missingContents(r).length === 0 && Object.entries(r.contents).every(([name, text]) => contentId(text) === name)
