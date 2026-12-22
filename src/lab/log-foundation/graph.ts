// The foundation under a log that several writers keep (log-foundation/
// FOUNDATION.md): entries with predecessors, what a replica accepts and what
// it holds back, heads, and one order that is the same on every replica.
//
// This part orders and nothing else. It knows no member, no device and no
// right: whether an entry has an effect is the rule set's to say (rules.ts).
// An entry's id stands for a digest of all of it; the form of an entry (its
// bytes, its signature) is not modelled and not fixed here.
import { createHash } from 'node:crypto'
import { types } from 'node:util'

/** the most predecessors one entry names */
export const PREV_MAX = 32

/** One entry. `log`: the genesis it belongs to. `prev`: the heads its writer held when writing, sorted. `content`:
 *  digests of contents that travel beside the entry, under their digest. */
export interface Entry { id: string, log: string, prev: string[], writer: string, kind: string, body: unknown, content: string[] }

/** One replica of one log: what it accepted, what it holds back because a predecessor is missing, and the contents
 *  it has. Plain data. */
export interface Replica { log: string, accepted: Record<string, Entry>, held: Record<string, Entry>, contents: Record<string, string> }

/** how deep an entry may be nested (a stand-in bound: deeper is refused, not worked through) */
export const DEPTH_MAX = 64

// ── the one boundary: what comes in from outside ─────────────────────────
//
// Whatever a caller hands in (a body to write, an entry to take, a genesis, a request) is read exactly once, here,
// and built anew as this module's own plain data. Everything after that (the check of the form, the id, what a
// replica keeps, what is handed back) works on that one copy and never looks at what was handed in again. So there
// is no second reading that could come out differently from the first.

const NOT = Symbol('not plain data')
const SPECIAL = [types.isDate, types.isRegExp, types.isNativeError, types.isBoxedPrimitive, types.isMap, types.isSet, types.isWeakMap, types.isWeakSet, types.isPromise, types.isAnyArrayBuffer, types.isArrayBufferView, types.isArgumentsObject, types.isGeneratorObject, types.isModuleNamespaceObject, types.isExternal]
/** Builds the own form of a value, or throws `NOT`. It reads own properties by their descriptors: no getter runs,
 *  no `toJSON` is called, nothing of the value is serialized. */
function build (x: unknown, depth: number): unknown {
  if (x === null || typeof x === 'boolean' || typeof x === 'string') return x
  if (typeof x === 'number') { if (!Number.isFinite(x) || Object.is(x, -0)) throw NOT; return x }
  if (typeof x !== 'object' || depth > DEPTH_MAX) throw NOT
  // A proxy answers as it likes each time it is asked, and a value that occurs at two places is asked twice: it
  // is no plain data, whatever it shows. Nor is an object of a built-in kind that is more than its members (a
  // date, a map, a boxed text), whatever prototype it was given. Of anything else, reading runs no foreign code.
  if (types.isProxy(x) || SPECIAL.some((is) => is(x))) throw NOT
  const list = Array.isArray(x)
  const proto = Object.getPrototypeOf(x)
  if (list ? proto !== Array.prototype : proto !== Object.prototype && proto !== null) throw NOT
  const members: Array<[string, unknown]> = []
  let length = -1
  for (const k of Reflect.ownKeys(x)) {
    if (typeof k !== 'string') throw NOT
    const d = Object.getOwnPropertyDescriptor(x, k)
    // a member is a value that is there: no getter, no setter
    if (d === undefined || !('value' in d)) throw NOT
    if (list && k === 'length') { length = d.value as number; continue }
    // a member that does not show when the value is listed is hidden: it could be read by one and missed by another
    if (d.enumerable !== true) throw NOT
    members.push([k, build(d.value, depth + 1)])
  }
  if (!list) return Object.fromEntries(members)
  // a list has its places from 0 on, each filled, and nothing beside them
  if (members.length !== length || members.some(([k], i) => k !== String(i))) throw NOT
  return members.map(([, v]) => v)
}
/** The own form of a value: a new copy that shares nothing with it, or `undefined` if it is not plain data.
 *
 *  Plain data: null, true and false, text, finite numbers other than the negative zero (which reads back as zero),
 *  lists without holes and with nothing but their places, objects with nothing but their own, visible, named
 *  members that are values. Not: undefined, a function, a symbol, a big integer, a date, an instance of a class,
 *  a member behind a getter, a hidden member (a hidden `toJSON` among them), a member named by a symbol, a proxy,
 *  anything nested deeper than `DEPTH_MAX`. What is plain is told by what a value is made of: an object with no
 *  prototype or the plain one and nothing but visible members is plain data, however it was made.
 *
 *  `depth`: how deep the value already stands in what it is part of (a body stands one deep in its entry).
 *
 *  (`undefined` is not plain data, so it can stand for "refused".) */
export function owned<T> (x: T, depth = 0): T | undefined {
  try { return build(x, depth) as T } catch { return undefined }
}
export const plain = (x: unknown): boolean => owned(x) !== undefined
const must = <T>(x: T, what: string, depth = 0): T => { const o = owned(x, depth); if (o === undefined) throw new Error(`${what}: plain data is asked for; this would not survive being written down`); return o }

const canon = (x: unknown): unknown => (Array.isArray(x) ? x.map(canon) : x && typeof x === 'object' ? Object.fromEntries(Object.keys(x as object).sort().map((k) => [k, canon((x as Record<string, unknown>)[k])])) : x)
/** the digest of what is already in the own form (never of anything as it was handed in) */
const digestOwn = (x: unknown): string => createHash('sha256').update(JSON.stringify(canon(x))).digest('hex').slice(0, 20)
export const contentId = (text: string): string => { if (typeof text !== 'string') throw new Error('a content is a text'); return 'c:' + digestOwn(text) }
/** the id of an entry that is in the own form */
const idOwn = (e: Omit<Entry, 'id'>): string => 'e:' + digestOwn([e.log, e.prev, e.writer, e.kind, e.body, e.content])
/** The id an entry has by what is in it. What is handed in is read once, like anything else; nothing of it runs. */
export const idOf = (handed: Omit<Entry, 'id'>): string => { const e = must(handed, 'id'); if (typeof e !== 'object' || e === null) throw new Error('id: plain data is asked for'); return idOwn(e) }

/** frozen all the way down: what a replica has cannot be changed through anything that hands it out (the order,
 *  a view, a page before it is copied): a change throws. Only ever applied to the own form. */
function sealed<T> (x: T): T {
  if (x !== null && typeof x === 'object' && !Object.isFrozen(x)) { for (const v of Object.values(x as object)) sealed(v); Object.freeze(x) }
  return x
}
/** the members an entry has, and no other: a member beyond them would not be in its id */
const MEMBERS = ['body', 'content', 'id', 'kind', 'log', 'prev', 'writer']
const strings = (v: unknown): v is string[] => Array.isArray(v) && v.every((y) => typeof y === 'string')
/** What is handed in, as an entry: its own form, sealed, if it has every member of an entry, each of its kind, and
 *  no other. `undefined` otherwise. The one way an entry gets into a replica. */
function entryOf (handed: unknown): Entry | undefined {
  const x = owned(handed) as Record<string, unknown> | undefined
  if (typeof x !== 'object' || x === null || Array.isArray(x)) return undefined
  if (['id', 'log', 'writer', 'kind'].some((k) => typeof x[k] !== 'string') || !strings(x.prev) || !strings(x.content) || JSON.stringify(Object.keys(x).sort()) !== JSON.stringify(MEMBERS)) return undefined
  return sealed(x as unknown as Entry)
}

/** the first entry of a log; its id is the log's name */
export function genesis (writer: string, kind: string, body: unknown): Entry {
  if (typeof writer !== 'string' || typeof kind !== 'string') throw new Error('genesis: a writer and a kind are texts')
  const e = { log: '', prev: [] as string[], writer, kind, body: must(body, 'genesis', 1), content: [] as string[] }
  const id = idOwn(e)
  return { ...e, id, log: id }
}
const isMap = (x: unknown): boolean => typeof x === 'object' && x !== null && !Array.isArray(x)
/** (asked of own data only: plain data that merely has members of these names is not taken for a replica) */
const isReplica = (x: unknown): x is Replica => isMap(x) && typeof (x as Replica).log === 'string' && isMap((x as Replica).accepted) && isMap((x as Replica).held) && isMap((x as Replica).contents) && Object.keys(x as object).length === 4
/** A copy that shares nothing with what it was made of, built like everything that comes in (plain data only). A
 *  copy of a replica is a replica: the entries it keeps are sealed like the original's. A copy of an entry is the
 *  caller's own and can be changed. */
export const copy = <T>(x: T): T => {
  // (the bound on nesting is the entry's: in a replica an entry stands two deep, and that is not counted against it.
  // What is copied is read once like anything else: whether it is a replica is asked of the copy.)
  const c = must(x, 'copy', -2)
  if (isReplica(c)) { for (const e of Object.values(c.accepted)) sealed(e); for (const e of Object.values(c.held)) sealed(e) }
  return c
}
/** A replica that begins with a genesis. It keeps its own copy of every entry: nothing a caller does to an entry
 *  it handed in or got back reaches what the replica has. */
export function replica (g: Entry): Replica {
  const e = entryOf(g)
  if (e === undefined || e.prev.length || e.content.length || e.log !== e.id || idOwn({ ...e, log: '' }) !== e.id) throw new Error('replica: this is no genesis')
  return { log: e.id, accepted: { [e.id]: e }, held: {}, contents: {} }
}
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
export function take (r: Replica, handed: Entry): Taken {
  // what is handed in may be anything: read once, into the own form; from here on only that copy is looked at
  const e = entryOf(handed)
  if (e === undefined) return 'refused: not an entry'
  if (e.log !== r.log) return 'refused: another log'
  // the genesis handed in again: the one this replica has, or not this log's
  if (!e.prev.length) return JSON.stringify(canon(e)) === JSON.stringify(canon(r.accepted[r.log])) ? 'duplicate' : 'refused: no predecessor'
  if (idOwn(e) !== e.id) return 'refused: the id is not the digest of the entry'
  if (e.prev.length > PREV_MAX) return `refused: more than ${PREV_MAX} predecessors`
  if (e.prev.some((p, i) => i > 0 && (e.prev[i - 1] as string) >= p)) return 'refused: the predecessors are not sorted and distinct'
  if (has(r.accepted, e.id)) return 'duplicate'
  const missing = e.prev.filter((p) => !has(r.accepted, p))
  if (missing.length) { r.held[e.id] = e; return `held: missing ${missing.join(' ')}` }
  r.accepted[e.id] = e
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
  // (all that is handed in is read once, before the replica is touched: a write that is refused leaves it as it was)
  if (typeof writer !== 'string' || typeof kind !== 'string') throw new Error('write: a writer and a kind are texts')
  const own = must(body, 'write', 1)
  const ts = owned(texts)
  if (!strings(ts)) throw new Error('write: a content is a text')
  const prev = heads(r)
  if (prev.length > PREV_MAX) throw new Error(`write: ${prev.length} heads, and an entry names at most ${PREV_MAX}: join first`)
  const e0 = { log: r.log, prev, writer, kind, body: own, content: ts.map(contentId).sort() }
  const e = { ...e0, id: idOwn(e0) }
  if (take(r, e) !== 'accepted') throw new Error('write: an own entry was not accepted')
  for (const t of ts) r.contents[contentId(t)] = t
  // (handed back: a copy of what the replica keeps, the caller's own)
  return copy(r.accepted[e.id] as Entry)
}
/** Entries that bring heads together until an entry can name them all. A join says nothing but that its writer
 *  had seen these heads. */
export function join (r: Replica, writer: string): Entry[] {
  if (typeof writer !== 'string') throw new Error('join: a writer is a text')
  const made: Entry[] = []
  for (let hs = heads(r); hs.length > PREV_MAX; hs = heads(r)) {
    const e0 = { log: r.log, prev: hs.slice(0, PREV_MAX), writer, kind: 'join', body: null, content: [] as string[] }
    const e = { ...e0, id: idOwn(e0) }
    if (take(r, e) !== 'accepted') throw new Error('join: an own entry was not accepted')
    made.push(copy(r.accepted[e.id] as Entry))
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
  if (typeof name !== 'string' || typeof text !== 'string' || contentId(text) !== name) return false
  r.contents[name] = text
  return true
}
/** A replica has all of what it knows of: nothing held back, and every content its entries name, each being what
 *  its name says. Two replicas with the same heads can differ in this. */
export const whole = (r: Replica): boolean => Object.keys(r.held).length === 0 && missingContents(r).length === 0 && Object.entries(r.contents).every(([name, text]) => typeof text === 'string' && contentId(text) === name)
