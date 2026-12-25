// The cases of RECOVERY.md: every device is gone, and a new phone has the secret of recovery and a store.
// An observation is yes, no or undetermined.
import { take } from '../log-foundation/graph'
import { admit, directoryOf, judgedById, note, otherSide, open, person, put, remove, settle, syncDirectory, syncLog, type Log, type Person, type Way } from '../log-many/many'
import { recover, seize } from '../log-many/recover'
import { acknowledge, friendSends, level, opens, pickUp, release, resumes, world, writes, wrote, type World } from '../log-many/relation'
import { side } from '../log-many/side'
import type { Seen } from './cases'
import { unseal } from './group'
import { Holder, hash } from './holder'
import { Store, fetchAll, goOn, hear, lacks, type Found, type Item, type StoreRules } from './store'

const [M, A, B, C, N, N2] = ['device M', 'device A', 'device B', 'device C', 'device N', 'device N2'] as [string, string, string, string, string, string]
const SECRET = 'the secret of recovery'
const LATE = 'said after the removal'
const when = (b: boolean): Seen => b ? 'yes' : 'no'
const log = (p: Person, i: number): Log => p.logs[i]!
const counts = (p: Person, i: number, id: string): boolean => judgedById(otherSide(p, i))[id] === 'in effect'

interface Start { p: Person; store: Store; holders: Holder[] }
/** three devices, and a store that has everything */
export function start (way: Way, logs = 3, holders = 1, rules: Partial<StoreRules> = {}): Start {
  const hs = Array.from({ length: holders }, () => new Holder({ limit: 100_000 }))
  const p = person(way, [M, A, B], logs)
  const store = new Store(p, hs, SECRET, rules)
  store.save(M)
  return { p, store, holders: hs }
}

/** What the other sides say once the new phone has gone on: it writes with effect in every log, no device of before does. */
function after (p: Person, before: readonly string[]): Record<string, Seen> {
  const on = p.logs.every((_, i) => log(p, i).at[N] !== undefined && counts(p, i, note(p, N, i, 'back again').id))
  const out = p.logs.every((_, i) => before.every(d => !counts(p, i, note(p, d, i, `${d} writes on`).id)))
  return { 'it goes on in every log, nobody is met again': when(on), 'no device of before counts any more': when(out) }
}

export type Behind = 'nothing' | 'a log' | 'a removal' | 'an admission' | 'a note'
export const BEHIND: readonly Behind[] = ['nothing', 'a log', 'a removal', 'an admission', 'a note']
/** The store is behind by one thing that happened after the last saving. Then all devices are gone. */
export function behind (way: Way, what: Behind, heard = false): Record<string, Seen> {
  const { p, holders, before, unsaved } = happened(way, what)
  const found = fetchAll(SECRET, holders)
  if (heard) p.logs.forEach((_, i) => { hear(p, found, i) })
  goOn(p, found, N)
  const said: Record<string, Seen> = unsaved === undefined ? {} : { 'what was written since stands': when(counts(p, unsaved.i, unsaved.id)) }
  return { ...after(p, before), ...said }
}
/** The same without a recovery: which devices counted in every log, and whether what was written since stood. Without
 *  this a device that never counted would pass for one that is shut out. */
export function untouched (way: Way, what: Behind): { counted: string[]; stood: boolean | undefined } {
  const { p, before, unsaved } = happened(way, what)
  const stood = unsaved === undefined ? undefined : counts(p, unsaved.i, unsaved.id)
  return { counted: before.filter(d => p.logs.every((_, i) => counts(p, i, note(p, d, i, `${d} writes`).id))), stood }
}
function happened (way: Way, what: Behind): Start & { before: string[]; unsaved: { i: number; id: string } | undefined } {
  const s = start(way)
  const { p } = s
  const before = [M, A, B]
  let unsaved: { i: number; id: string } | undefined
  if (what === 'a log') { const i = open(p, M); unsaved = { i, id: note(p, M, i, 'just met').id } }
  if (what === 'a removal') remove(p, B)
  if (what === 'an admission') {
    admit(p, C); before.push(C)
    syncDirectory(p, M, C); settle(p)
    p.logs.forEach((_, i) => { syncLog(p, i, M, C) })
  }
  if (what === 'a note') unsaved = { i: 0, id: note(p, A, 0, 'the other side has read this').id }
  return { ...s, before, unsaved }
}

/** The managing moved from M to A (with the secret), the store does not know it, and A is in other hands. */
export function managerMoved (way: Way, o: { heard?: boolean; again?: boolean } = {}): Record<string, Seen> {
  const { p, holders } = start(way, 1)
  recover(p, { device: A, lost: [M] })
  const held = log(p, 0).control
  const found = fetchAll(SECRET, holders)
  if (o.heard === true) hear(p, found, 0)
  goOn(p, found, N)
  const early = seize(p, A, 0, held)
  // the other side hands the log over afterwards: is it seen, and what does it take?
  const at = log(p, 0).at[N]!
  for (const e of log(p, 0).sent) take(at, e)
  const seen = side(at).control.length > 1
  if (o.again === true && seen) log(p, 0).sent.push(put(at, log(p, 0).root, 'control', { drop: side(at).control.filter(c => c !== log(p, 0).control), add: [] }, log(p, 0)))
  settle(p)
  const own = `key:0:late:${device(A)}`
  const late = put(log(p, 0).at[A]!, held, 'keys', { drop: [], add: [own] }, log(p, 0))
  log(p, 0).sent.push(late)
  return {
    'what the old manager did beside the recovery is without effect': when(!counts(p, 0, early.change.id)),
    'the old manager changes no keys afterwards': when(!counts(p, 0, late.id)),
    'the new phone goes on': when(counts(p, 0, note(p, N, 0, 'back again').id))
  }
}
const device = (d: string): string => d.replace('device ', '')

/** Two holders of which one is behind, one holder that serves an old state, and one that is gone. */
export function holders (way: Way): Record<string, Seen> {
  const run = (n: number, spoil: (s: Start) => void): { s: Start; lacking: (hs?: readonly Holder[], device?: string) => number; found: Found } => {
    const s = start(way, 3, n)
    spoil(s)
    return { s, found: fetchAll(SECRET, s.holders), lacking: (hs = s.holders, device = M) => lacks(s.p, s.store, device, fetchAll(SECRET, hs)).length }
  }
  const newer = (s: Start, to: readonly Holder[]): void => { open(s.p, M); s.store.save(M, to) }
  // two devices that have not met since: M opens a log and reaches the first holder, A another and reaches the second
  const apart = run(2, s => { newer(s, [s.holders[0]!]); open(s.p, A); s.store.save(A, [s.holders[1]!]) })
  const alone = apart.s.holders.map(h => [M, A].some(d => apart.lacking([h], d) === 0))
  const together = [M, A].every(d => apart.lacking(apart.s.holders, d) === 0)
  const old = (n: number): ReturnType<typeof run> => run(n, s => { newer(s, s.holders); s.holders[0]!.stale = 1 })
  const gone = (n: number): ReturnType<typeof run> => run(n, s => { s.holders[0]!.gone = true })
  // nothing in what is read says that something is missing: with one holder neither yes nor no can be said
  return {
    'two holders, each behind in another way: one of them alone has all': when(alone.includes(true)),
    'two holders, each behind in another way: all is found': when(together),
    'one holder serves an old state: the phone notices': old(1).lacking() === 0 || old(1).found.waiting > 0 ? 'yes' : 'undetermined',
    'two holders, one serves an old state: all is found': when(old(2).lacking() === 0),
    'one holder, gone: anything is found': when(gone(1).found.dir !== undefined || gone(1).found.logs.size > 0),
    'two holders, one gone: all is found': when(gone(2).lacking() === 0)
  }
}

/** The saving breaks off after every possible entry: what is found hangs together. */
export function brokenOff (way: Way, rules: Partial<StoreRules> = {}): Record<string, Seen> {
  const h = new Holder({ limit: 100_000 })
  const p = person(way, [M, A, B], 4)
  const store = new Store(p, [h], SECRET, rules)
  store.save(M, [h], 1)
  const n = h.read(store.epochs[0]!.place)!.entries.length
  let together = true
  let last: string[] = []
  for (let cut = 1; cut <= n; cut++) {
    h.stale = cut
    const found = fetchAll(SECRET, [h])
    last = lacks(p, store, M, found)
    if (found.dir === undefined) continue
    const listed = Object.entries(directoryOf(found.dir).settings).filter(([f]) => f.startsWith('log:')).map(([, v]) => v.value as string)
    if (listed.some(id => !found.logs.has(id))) together = false
  }
  return { 'every log the directory lists is there': when(together), 'unbroken, all is found': when(last.length === 0) }
}

/** B is removed, the store goes on, and B does what it can with what it had. */
export function removedDevice (way: Way, rules: Partial<StoreRules> = {}, onlyFirst = false): Record<string, Seen> {
  const h = new Holder({ limit: 100_000 })
  const p = person(way, [M, A, B], 3)
  const store = new Store(p, [h], SECRET, rules)
  // B did the saving so far, also of a note and a message that M has not seen
  note(p, B, 0, 'M has not seen this')
  store.save(B)
  const had = store.epochs[0]!
  const uploaded = h.read(had.place)!.entries.map(e => e.id)
  // B points elsewhere before the removal reaches the holder: its pointer stands first
  store.misleads(B, had)
  remove(p, B)
  store.moveOn(M)
  const i = open(p, M)
  for (const text of ['ok', 'yes', 'ok', LATE]) store.say(log(p, i).id, text)
  store.save(M)
  for (const id of uploaded) h.remove(had.place, id, store.capOf(B, id), '')
  // all B can read: the places it knows, opened with what it holds, and where they lead without the secret of recovery
  const read = (h.read(had.place)?.entries ?? []).flatMap(e => (unseal(had.secret, e.sealed) ?? []) as Item[])
  const sees = read.some(x => x.t === 'text' && x.said.text === LATE)
  const found = fetchAll(SECRET, [h], onlyFirst)
  const whole = lacks(p, store, M, found).length === 0
  if (whole) goOn(p, found, N)
  return { 'the removed device reads nothing written since': when(!sees), 'the new phone finds everything': when(whole), ...(whole ? after(p, [M, A, B]) : {}) }
}

const VIA = { domain: 'line.example', nonce: 'n-1' }
const TUPLE = 't-1'
/** a log as the log of a relation, with a line the other side may send on */
function related (p: Person, i: number, device: string): World {
  const w = world(p, i)
  must(opens(w, device, TUPLE, VIA), 'said')
  return w
}
/** a message of the person, and one of the other side taken in, released and acknowledged: the text is a content of the log */
function writesIn (w: World, device: string, text: string): string { const m = writes(w, device, text, TUPLE); must(m.outcome, 'sent'); return m.msg }
function takesIn (w: World, device: string, text: string): void {
  friendSends(w, text, VIA)
  must(pickUp(w, device, VIA), 'held down')
  must(release(w, device), 1)
  must(acknowledge(w, device).length, 1)
}
function must (got: unknown, want: unknown): void { if (got !== want) throw new Error(`the case is not what it says: ${String(got)}, not ${String(want)}`) }

/** The saving breaks off after every possible entry, with contents in the logs. `named`: at how many of the places it
 *  broke off an entry was found that names a content (at none the observation would say nothing). */
export function contentsBrokenOff (rules: Partial<StoreRules> = {}): { named: number; seen: Record<string, Seen> } {
  const h = new Holder({ limit: 100_000 })
  const p = person('a key per device', [M, A, B], 2)
  const store = new Store(p, [h], SECRET, rules)
  p.logs.forEach((_, i) => { const w = related(p, i, M); writesIn(w, M, `mine ${i}`); takesIn(w, M, `theirs ${i}`) })
  store.save(M, [h], 1)
  const n = h.read(store.epochs[0]!.place)!.entries.length
  let [named, together, told, last] = [0, true, true, ['nothing was read']]
  for (let cut = 1; cut <= n; cut++) {
    h.stale = cut
    const found = fetchAll(SECRET, [h])
    // (told from what was written in the logs, and beside it what the phone says by itself)
    const pairs = p.logs.flatMap(l => l.sent.flatMap(e => found.logs.get(l.id)?.accepted[e.id] === undefined ? [] : e.content.map(c => ({ l, c }))))
    const without = pairs.filter(({ l, c }) => found.logs.get(l.id)!.contents[c] === undefined).length
    if (pairs.length > 0) named++
    if (without > 0) together = false
    if (without !== found.withoutContent) told = false
    last = lacks(p, store, M, found)
  }
  return { named, seen: { 'no entry is found without what it names': when(together), 'the phone counts what is missing rightly': when(told), 'unbroken, all is found': when(last.length === 0) } }
}

/** B alone has a content and has saved it; the others have the entry that names it. B is removed, the store goes on, and
 *  B deletes what it had uploaded. */
export function removedWithContent (rules: Partial<StoreRules> = {}): Record<string, Seen> {
  const h = new Holder({ limit: 100_000 })
  const p = person('a key per device', [M, A, B], 1)
  const store = new Store(p, [h], SECRET, rules)
  const w = related(p, 0, B)
  const msg = writes(w, B, 'only B has the text', TUPLE, { stop: 'after the entry' }).msg
  level(w, B, M, { originals: false })
  must(wrote(w, M).sent.map(s => s.text).join(), '')
  must(wrote(w, M).sent.length, 1)
  store.save(B)
  const had = store.epochs[0]!
  const uploaded = h.read(had.place)!.entries.map(e => e.id)
  remove(p, B)
  store.moveOn(M)
  for (const id of uploaded) must(h.remove(had.place, id, store.capOf(B, id), ''), 'stored')
  const found = fetchAll(SECRET, [h])
  const lacking = lacks(p, store, M, found)
  goOn(p, found, N)
  const now = world(p, 0)
  const shown = wrote(now, N).sent.find(s => s.msg === msg)
  return {
    'the entry is found': when(!lacking.some(x => !x.startsWith('content ')) && shown !== undefined),
    'its content is found': when(lacking.length === 0),
    'the phone can tell that a content is missing': when(found.withoutContent > 0),
    'the new phone shows the text': when(shown?.text === 'only B has the text'),
    'it sends the message under its id': when(resumes(now, N).includes(msg) && now.got[msg]?.text === 'only B has the text')
  }
}

/** The directory stands at the holder and a log it lists does not: the phone must not have it from anywhere else. */
export function listedOnly (way: Way): { logsFound: number; recovered: number; missing: number } {
  const h = new Holder({ limit: 100_000 })
  const p = person(way, [M, A, B], 1)
  const store = new Store(p, [h], SECRET, { logFirst: false })
  store.save(M, [h], 1)
  h.stale = Object.keys(p.dir[M]!.accepted).length
  const found = fetchAll(SECRET, [h])
  const r = goOn(p, found, N)
  return { logsFound: found.logs.size, recovered: r.found.length, missing: r.missing.length }
}

/** The first place has run out: nothing else leads to the later ones. */
export function ranOut (way: Way): Record<string, Seen> {
  const { p, store, holders: [h] } = start(way)
  remove(p, B)
  store.moveOn(M)
  h!.expire(store.epochs[0]!.place)
  return { 'the new phone finds anything': when(fetchAll(SECRET, [h!]).dir !== undefined) }
}

/** The secret is used on two new phones that do not know of each other. */
export function twoPhones (way: Way): Record<string, Seen> {
  const { p, holders: hs } = start(way)
  const [one, two] = [fetchAll(SECRET, hs), fetchAll(SECRET, hs)]
  goOn(p, one, N)
  goOn(p, two, N2)
  const both = p.logs.every((_, i) => [N, N2].every(d => counts(p, i, note(p, d, i, `${d} is back`).id)))
  const knows = directoryOf(p.dir[N]!).devices[N2] !== undefined || directoryOf(p.dir[N2]!).devices[N] !== undefined
  const level = syncDirectory(p, N, N2)
  return { 'each goes on': when(both), 'either knows of the other': when(knows), 'they bring their directories level': when(level) }
}

export interface Cost { logs: number; entries: number; stored: number; saveMs: number; readMs: number; goOnMs: number; found: number; lacking: number; oneMore: number; carried: number }
/** `length`: characters of text per log. `as`: the texts lie beside the logs, or they are contents of the logs, every
 *  second one the person's own and the others taken in, each with the entries that go with it (../log-many/relation.ts). */
export function cost (way: Way, logs: number, length: number, as: 'texts' | 'contents' = 'texts'): Cost {
  const h = new Holder({ limit: 100_000 })
  const p = person(way, [M, A, B], logs)
  const store = new Store(p, [h], SECRET)
  const textAt = (i: number, n: number): string => hash('text', String(i), String(n)).repeat(16).slice(0, Math.min(1000, length - n * 1000))
  const talk = (s: Store, q: Person): World[] => q.logs.flatMap((l, i) => {
    if (as === 'texts') { for (let n = 0; n * 1000 < length; n++) s.say(l.id, textAt(i, n)); return [] }
    const w = related(q, i, M)
    for (let n = 0; n * 1000 < length; n++) (n % 2 === 0 ? writesIn : takesIn)(w, M, textAt(i, n))
    return [w]
  })
  const worlds = talk(store, p)
  const clock = <T>(f: () => T): [number, T] => { const t = performance.now(); const r = f(); return [Math.round(performance.now() - t), r] }
  const [saveMs] = clock(() => { store.save(M) })
  // (sizes are read at the holder, not taken from what the store says it sent)
  const lies = (at: Holder, place: string): number => at.read(place)!.entries.reduce((n, e) => n + e.sealed.length / 2, 0)
  const place = store.epochs[0]!.place
  const stored = lies(h, place)
  const entries = h.read(place)!.entries.length
  const more = 'one more message of an ordinary length, some eighty characters or a little more.'
  if (as === 'texts') store.say(log(p, 0).id, more)
  else writesIn(worlds[0]!, M, more)
  store.save(M)
  const oneMore = lies(h, place) - stored
  const [readMs, found] = clock(() => fetchAll(SECRET, [h]))
  const lacking = lacks(p, store, M, found).length
  const [goOnMs, r] = clock(() => goOn(p, found, N))
  const { p: q, store: other } = ((): Start => { const x = person(way, [M, A, B], logs); const s = new Store(x, [new Holder({ limit: 100_000 })], SECRET); talk(s, x); s.save(M); return { p: x, store: s, holders: [] } })()
  remove(q, B)
  other.moveOn(M)
  return { logs, entries, stored, saveMs, readMs, goOnMs, found: r.found.length, lacking, oneMore, carried: lies(other.holders[0]!, other.epochs.at(-1)!.place) }
}
