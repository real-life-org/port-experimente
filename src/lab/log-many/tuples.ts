// The history of a tuple as entries in the log of its relation, not as something a device derives by running the
// person's acts again (which carries only while her acts are one line). Four kinds, written by any key in use
// (side.ts, `SAYS`):
//   `formed` {tuple, own, other}  the tuple came to be: its label and both anchors as formed
//   `state` {tuple, to}           what the writing device's holder holds it as: `in use` or `set aside`
//   `removed` {}                  the person removed the contact
//   `joined` {log, heads}         the tuples of another log of hers, up to these heads, belong to this
//                                 relationship from here on (two contacts are one person)
// Everything is read by what stands before an entry (`at`), or by all a replica has. Each answer about a tuple's
// state is `in use`, `set aside`, `removed` or `undetermined`; each answer across logs says whether it is whole.
import { closure, order, type Entry, type Replica } from '../log-foundation/graph'
import { side } from './side'

export type State = 'in use' | 'set aside' | 'removed' | 'undetermined'
/** a tuple formed beside the removal of the contact (neither entry stands before the other) */
export type Beside = 'the tuple stands' | 'the removal has it'
/** a reading that is wrong on purpose */
export type Wrong = 'read against now' | 'the last statement in the order has it' | 'a state for a tuple nobody formed counts' | 'a removal reaches only its own log' | 'what is beyond the heads is carried'
export interface Reading { at?: string, beside?: Beside, wrong?: Wrong }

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
 *  - A `formed` beside a `removed` of its own log: the tuple stands, or the removal has it (`beside`).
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
      // all the relationship was before the removal, read from its own log
      // (what the relationship was then is a reading of its own: a log it needs and has not makes the whole
      // answer not whole, though that log may be no part of the relationship as it is now)
      const past = collect(logs, log, closure(x, e.prev), o.wrong)
      if (o.wrong !== 'a removal reaches only its own log' && !past.whole) { whole = false; for (const m of past.missing) missing.add(m) }
      const then = o.wrong === 'a removal reaches only its own log' ? new Map([[log, closure(x, e.prev)]]) : past.views
      for (const [l, seen] of then) for (const f of inEffect(logs[l] as Replica, seen)) if (f.kind === 'formed') reach(f.id, e.id)
      if (o.beside === 'the removal has it') for (const f of formed) if (!(before.get(f.id) as Set<string>).has(e.id) && !(before.get(e.id) as Set<string>).has(f.id)) reach(f.id, e.id)
    }
  }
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
