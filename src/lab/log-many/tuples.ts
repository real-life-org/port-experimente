// The history of a tuple as entries in the log of its relation, not as something a device derives by running the
// person's acts again (which carries only while her acts are one line). Four kinds, written by any key in use
// (side.ts, `SAYS`):
//   `formed` {tuple, own, other}  the tuple came to be: its label and both anchors as formed
//   `state` {tuple, to}           what the writing device's holder holds it as: `in use` or `set aside`
//   `removed` {} or {tuples}      the person removed the contact; with `tuples` it names the tuples it reached,
//                                 each with the `formed` entries of it that the device had
//   `joined` {log, heads}         the tuples of another log of hers, up to these heads, belong to this
//                                 relationship from here on (two contacts are one person)
// Everything is read by what stands before an entry (`at`), or by all a replica has. Each answer about a tuple's
// state is `in use`, `set aside`, `removed` or `undetermined`; each answer across logs says whether it is whole.
import { closure, copy, heads, join, order, write, type Entry, type Replica } from '../log-foundation/graph'
import { side } from './side'

export type State = 'in use' | 'set aside' | 'removed' | 'undetermined'
/** a reading that is wrong on purpose */
export type Wrong = 'read against now' | 'the last statement in the order has it' | 'a state for a tuple nobody formed counts' | 'a removal reaches only its own log' | 'what is beyond the heads is carried' | 'a removal has what is formed beside it'
export interface Reading { at?: string, wrong?: Wrong }

/** `formed`: the entries that say the tuple came to be (two devices that come to the same tuple write two).
 *  `anchors`: as formed, or `contested` if the entries do not say the same. `said`: every statement of its state,
 *  in the order of the log, with its entry. `removedBy`: the removals that reach it. */
export interface Tuple { log: string, label: string, formed: string[], anchors: { own: string, other: string } | 'contested', said: Array<{ entry: string, to: 'in use' | 'set aside' }>, removedBy: string[], state: State }
/** `logs`: the logs the relationship is read from, the home first. `whole`: every log that is named was there up
 *  to the heads named. `missing`: the logs that were not. */
export interface Relationship { tuples: Tuple[], logs: string[], whole: boolean, missing: string[] }

type Logs = Record<string, Replica>
type Formed = Entry & { body: { tuple: string, own: string, other: string } }
type Joined = Entry & { body: { log: string, heads: string[] } }
/** a tuple as a removal names it: the `formed` entries of it that the removing device had */
export interface Named { log: string, label: string, formed: string[] }

const within = (r: Replica, ids: Set<string>): Replica => ({ ...r, accepted: Object.fromEntries(Object.entries(r.accepted).filter(([id]) => ids.has(id))), held: {} })
/** the entries in effect of a log as far as `ids` reach, in the order of the log; judged by these entries alone */
function inEffect (r: Replica, ids: Set<string>): Entry[] {
  const v = within(r, ids)
  const effect = new Map(side(v).judged.map((j) => [j.id, j.effect]))
  return order(v).filter((e) => effect.get(e.id) === 'in effect')
}

/** What a relationship is read from: for every log, how far. The home log as far as `ids`; every log a `joined`
 *  in effect names, up to the heads it names, and so on. A log that is named twice is read as far as both reach.
 *
 *  Whether a `joined` is in effect is judged by all its own log is read with, and that may grow when another
 *  joining reaches the same log by other heads (there its writer's key may be dropped beside it). So nothing is
 *  added step by step and kept: the whole is read again from the home, with the effects as they came out, until
 *  it comes out the same twice. Only joinings in effect at the end bring a log in or say that one is missing.
 *  `settled`: it did come out the same (joinings whose effect hangs on what they themselves bring in need not). */
function collect (logs: Logs, home: string, ids: Set<string>, wrong?: Wrong): { views: Map<string, Set<string>>, whole: boolean, missing: string[] } {
  const same = (a: Map<string, Set<string>>, b: Map<string, Set<string>>): boolean => a.size === b.size && [...a].every(([k, v]) => b.get(k)?.size === v.size && [...v].every((id) => (b.get(k) as Set<string>).has(id)))
  let views = new Map<string, Set<string>>([[home, new Set(ids)]])
  let missing = new Set<string>()
  let settled = false
  for (let round = 0; round < 64 && !settled; round++) {
    const next = new Map<string, Set<string>>([[home, new Set(ids)]])
    const gone = new Set<string>()
    const todo = [home]; const done = new Set<string>()
    while (todo.length > 0) {
      const log = todo.shift() as string
      if (done.has(log)) continue
      done.add(log)
      // judged by all the reading before this one had of the log (in the first, by what has come in so far)
      const by = views.get(log) ?? next.get(log) as Set<string>
      for (const e of inEffect(logs[log] as Replica, by)) {
        if (e.kind !== 'joined') continue
        const j = e as Joined
        const other = logs[j.body.log]
        if (other === undefined || j.body.heads.some((h) => other.accepted[h] === undefined)) { gone.add(j.body.log); continue }
        const reach = wrong === 'what is beyond the heads is carried' ? new Set(Object.keys(other.accepted)) : closure(other, j.body.heads)
        const had = next.get(j.body.log) ?? new Set<string>()
        for (const id of reach) had.add(id)
        next.set(j.body.log, had)
        todo.push(j.body.log)
      }
    }
    settled = same(views, next) && gone.size === missing.size && [...gone].every((x) => missing.has(x))
    views = next; missing = gone
  }
  return { views, whole: missing.size === 0 && settled, missing: [...missing].sort() }
}

/** The tuples of a relationship, by what stands before the entry `at` of the home log, or by all it has.
 *
 *  - A tuple is the label a `formed` names, in the log it is written in. Two `formed` with one label are one tuple.
 *  - Its state is what the statements say that have no other statement of the tuple after them: a `formed` says
 *    `in use`, a `state` says what it names. A `state` counts only if a `formed` of its tuple stands before it.
 *    Where these last statements do not say the same, the state is `undetermined`: two devices' holders held it
 *    differently, and only a statement written after both says which it is.
 *  - A `removed` reaches every tuple of the relationship as it was read before that entry: the tuples of its own
 *    log formed before it, and those of every log a `joined` before it had brought in. A tuple is `removed` when
 *    every `formed` of it is reached. Its label, its anchors and its history stay.
 *  - A `removed` that names tuples reaches the `formed` entries it names of those, where they are tuples of the
 *    relationship as it is read, and no others: what the relationship was before it need not be read again. A
 *    `formed` of the same label that the device did not have is not reached, as with a plain removal.
 *  - A `formed` beside a `removed` of its own log: the tuple stands (decided, rltp#25: an act reaches what the
 *    device had before it).
 *  - A `removed` in a log that was brought in reaches that log's tuples only.
 *  - What the relationship was before a `removed` is read as it was then, with the joinings in effect then; a log
 *    that reading needs and that is not here makes the answer not whole. */
export function relationship (logs: Logs, home: string, o: Reading = {}): Relationship {
  const r = logs[home]
  if (r === undefined) throw new Error('the home log is not here')
  const all = (x: Replica): Set<string> => new Set(Object.keys(x.accepted))
  const start = o.at === undefined || o.wrong === 'read against now' ? all(r) : closure(r, (r.accepted[o.at] as Entry).prev)
  const c = collect(logs, home, start, o.wrong)
  const out: Tuple[] = []
  let whole = c.whole
  const missing = new Set(c.missing)
  const reached = new Map<string, string[]>()          // a `formed` entry → the removals that reach it
  const reach = (formed: string, by: string): void => { reached.set(formed, [...(reached.get(formed) ?? []), by]) }
  const named: Array<{ by: string, tuples: Named[] }> = []
  for (const [log, ids] of c.views) {
    const x = logs[log] as Replica
    const eff = inEffect(x, ids)
    const before = new Map(eff.map((e) => [e.id, closure(x, e.prev)]))
    const formed = eff.filter((e) => e.kind === 'formed') as Formed[]
    for (const label of [...new Set(formed.map((f) => f.body.tuple))]) {
      const mine = formed.filter((f) => f.body.tuple === label)
      const same = mine.every((f) => f.body.own === mine[0]!.body.own && f.body.other === mine[0]!.body.other)
      const states = eff.filter((e) => e.kind === 'state' && (e.body as { tuple: string }).tuple === label && (o.wrong === 'a state for a tuple nobody formed counts' || mine.some((f) => (before.get(e.id) as Set<string>).has(f.id))))
      const said = [...mine.map((f) => ({ entry: f.id, to: 'in use' as const })), ...states.map((e) => ({ entry: e.id, to: (e.body as { to: 'in use' | 'set aside' }).to }))]
      said.sort((a, b) => eff.findIndex((e) => e.id === a.entry) - eff.findIndex((e) => e.id === b.entry))
      const last = o.wrong === 'the last statement in the order has it' ? said.slice(-1) : said.filter((s) => !said.some((t) => t.entry !== s.entry && (before.get(t.entry) as Set<string>).has(s.entry)))
      const state: State = new Set(last.map((s) => s.to)).size === 1 ? last[0]!.to : 'undetermined'
      out.push({ log, label, formed: mine.map((f) => f.id), anchors: same ? { own: mine[0]!.body.own, other: mine[0]!.body.other } : 'contested', said, removedBy: [], state })
    }
    for (const e of eff) {
      if (e.kind !== 'removed') continue
      const names = (e.body as { tuples?: Named[] } | null)?.tuples
      if (Array.isArray(names)) { named.push({ by: e.id, tuples: names }); continue }
      // all the relationship was before the removal, read from its own log
      // (what the relationship was then is a reading of its own: a log it needs and has not makes the whole
      // answer not whole, though that log may be no part of the relationship as it is now)
      const past = collect(logs, log, closure(x, e.prev), o.wrong)
      if (o.wrong !== 'a removal reaches only its own log' && !past.whole) { whole = false; for (const m of past.missing) missing.add(m) }
      const then = o.wrong === 'a removal reaches only its own log' ? new Map([[log, closure(x, e.prev)]]) : past.views
      for (const [l, seen] of then) for (const f of inEffect(logs[l] as Replica, seen)) if (f.kind === 'formed') reach(f.id, e.id)
      if (o.wrong === 'a removal has what is formed beside it') for (const f of formed) if (!(before.get(f.id) as Set<string>).has(e.id) && !(before.get(e.id) as Set<string>).has(f.id)) reach(f.id, e.id)
    }
  }
  for (const n of named) for (const t of out) for (const x of n.tuples) if (x.log === t.log && x.label === t.label) for (const f of t.formed) if (x.formed.includes(f)) reach(f, n.by)
  for (const t of out) {
    if (!t.formed.every((f) => reached.has(f))) continue
    t.removedBy = [...new Set(t.formed.flatMap((f) => reached.get(f) as string[]))].sort()
    t.state = 'removed'
  }
  return { tuples: out, logs: [...c.views.keys()], whole, missing: [...missing].sort() }
}

/** the tuples of one log, read alone */
export const tuples = (r: Replica, o: Reading = {}): Tuple[] => relationship({ [r.log]: r }, r.log, o).tuples.filter((t) => t.log === r.log)

/** Whether two tuples were tuples of one relationship before the entry `at` of the home log, neither removed:
 *  what an identifier needs to go from one to the other. `undetermined` whenever a log that is named was not
 *  there up to its heads, whatever is seen of the two: what is missing can change either answer. */
export function ofOne (logs: Logs, home: string, at: string, a: { log: string, label: string }, b: { log: string, label: string }, o: Omit<Reading, 'at'> = {}): 'yes' | 'no' | 'undetermined' {
  const rel = relationship(logs, home, { ...o, at })
  const find = (t: { log: string, label: string }): Tuple | undefined => rel.tuples.find((x) => x.log === t.log && x.label === t.label)
  const x = find(a), y = find(b)
  // (a log that is named and not here may bring the other tuple in, or a removal that reaches one of the two)
  if (!rel.whole) return 'undetermined'
  return x !== undefined && y !== undefined && x.state !== 'removed' && y.state !== 'removed' ? 'yes' : 'no'
}

/** The relationships a person has, by all her logs as they stand: logs that a `joined` in effect connects are one
 *  relationship, whichever names which. `home`: the log it goes on in: the one no other log of the relationship
 *  names; where there is none or more than one (two devices joined apart, each the other way), the one with the
 *  lowest id. The same on every device that has the same entries. `whole`: every named log is here up to its heads. */
export function relationships (logs: Logs): Array<{ home: string, logs: string[], whole: boolean }> {
  const ids = Object.keys(logs).sort()
  const group = new Map(ids.map((id) => [id, id]))
  const top = (id: string): string => { let x = id; while (group.get(x) !== x) x = group.get(x) as string; return x }
  const named = new Set<string>(); const broken = new Set<string>()
  for (const id of ids) {
    const r = logs[id] as Replica
    for (const e of inEffect(r, new Set(Object.keys(r.accepted)))) {
      if (e.kind !== 'joined') continue
      const j = e as Joined
      const other = logs[j.body.log]
      if (other === undefined) { broken.add(id); continue }
      if (j.body.heads.some((h) => other.accepted[h] === undefined)) broken.add(id)
      named.add(j.body.log)
      const a = top(id), b = top(j.body.log)
      if (a !== b) group.set(a > b ? a : b, a > b ? b : a)
    }
  }
  const out: Array<{ home: string, logs: string[], whole: boolean }> = []
  for (const t of [...new Set(ids.map(top))].sort()) {
    const mine = ids.filter((id) => top(id) === t)
    const free = mine.filter((id) => !named.has(id))
    out.push({ home: free.length === 1 ? free[0]! : mine[0]!, logs: mine, whole: !mine.some((id) => broken.has(id)) })
  }
  return out
}

/** What a device that has these logs has still to write down, by itself and without asking: for every relationship,
 *  the logs of it that its home does not read as far as the device has them, where reading them that far changes
 *  what the relationship is (a tuple more, another state, a removal that reaches a tuple). One `joined` each,
 *  in the home, naming the heads the device has. A log is of the relationship whichever log names which
 *  (`relationships`): a removal in a log that names one of ours is found by that, not by anything our logs say.
 *  Nothing is owed for entries that change nothing (a tuple formed again, or with other anchors, is a change).
 *  `undetermined`: a log that is named, by the home or by any log of the relationship, is not here up to its
 *  heads; then nothing is owed and nothing is written, because what is missing can change the answer. A home
 *  with more heads than an entry can name has them joined first (`join`, which says nothing).
 *  `wrong`: `whenever a log has more` owes an entry for every log the home does not read to its heads;
 *  `only the logs the home names` does not look for logs that name ours. */
export type Closing = 'whenever a log has more' | 'only the logs the home names'
export interface Owed { home: string, log: string, heads: string[] }
const told = (r: Relationship): string => JSON.stringify([r.whole, r.missing, r.tuples.map((t) => [t.log, t.label, t.state, t.removedBy, [...t.formed].sort()]).sort()])
export function owed (logs: Logs, device: string, wrong?: Closing): Owed[] | 'undetermined' {
  const out: Owed[] = []
  for (const g of relationships(logs)) {
    const mine: Logs = { ...logs, [g.home]: copy(logs[g.home] as Replica) }
    const first = relationship(mine, g.home)
    if (!first.whole) return 'undetermined'
    const named = new Set(first.logs)
    for (const log of g.logs) {
      if (log === g.home || (wrong === 'only the logs the home names' && !named.has(log))) continue
      const hs = heads(logs[log] as Replica)
      const before = relationship(mine, g.home)
      const trial: Logs = { ...mine, [g.home]: copy(mine[g.home] as Replica) }
      join(trial[g.home] as Replica, device)
      write(trial[g.home] as Replica, device, 'joined', { log, heads: hs })
      const after = relationship(trial, g.home)
      if (!after.whole) return 'undetermined'
      const more = wrong === 'whenever a log has more' ? (collectOf(mine, g.home).get(log)?.size ?? 0) < Object.keys((logs[log] as Replica).accepted).length : told(after) !== told(before)
      if (!more) continue
      mine[g.home] = trial[g.home] as Replica
      out.push({ home: g.home, log, heads: hs })
    }
  }
  return out
}
const collectOf = (logs: Logs, home: string): Map<string, Set<string>> => collect(logs, home, new Set(Object.keys((logs[home] as Replica).accepted))).views

/** The device writes what it owes, and looks again, until nothing is owed. `settled`: it came to that. Whether
 *  anything is missing is found by `owed` before the first entry is written. */
export function close (logs: Logs, device: string, wrong?: Closing): { written: Owed[], settled: boolean | 'undetermined' } {
  const written: Owed[] = []
  for (let round = 0; round < 8; round++) {
    const o = owed(logs, device, wrong)
    if (o === 'undetermined') return { written, settled: 'undetermined' }
    if (o.length === 0) return { written, settled: true }
    for (const x of o) { join(logs[x.home] as Replica, device); write(logs[x.home] as Replica, device, 'joined', { log: x.log, heads: x.heads }); written.push(x) }
  }
  return { written, settled: false }
}

/** What a device holds a relationship to be before it has written anything: read as if it had closed. A tuple it
 *  knows to be removed is removed for it from the moment it has the removal, not from the moment it writes. */
export function held (logs: Logs, device: string): Array<{ home: string, tuples: Tuple[], whole: boolean }> | 'undetermined' {
  const mine: Logs = Object.fromEntries(Object.entries(logs).map(([id, r]) => [id, copy(r)]))
  if (close(mine, device).settled !== true) return 'undetermined'
  return relationships(mine).map((g) => { const r = relationship(mine, g.home); return { home: g.home, tuples: r.tuples, whole: r.whole } })
}
