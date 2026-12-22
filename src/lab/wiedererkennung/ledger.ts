// The oracle's own book of the run: which debts arose (from the script: the setup and the schedule), which concrete
// shipment fulfilled each, and which inputs were due at a state. Nothing here decides by the rule's lists of what is
// owed or by which events the rule offers. What it reads from the rule is its answer to one concrete step: the state
// before and after a fetch of a mapping or of an acknowledgement, observed as the walk took it.
import type { Device, Event, Pair, Person, Setup, State, Tuple } from './rule'

/** One step of a run as the walk took it: the event, and the states before and after. */
export type Step = { e: Event, before: State, after: State }
/** A debt the script says arose: `from` owes its mapping over `pair` to the other person, from step `since` on (the
 *  index of the step that made it due; -1 for the start). */
export type Entry = { from: Person, pair: Pair, since: number }

const other = (p: Person): Person => (p === 'a' ? 'b' : 'a')
const pairOf = (x: Tuple, y: Tuple): Pair => (x < y ? `${x}+${y}` : `${y}+${x}`)
const keyOf = (from: Person, pair: Pair): string => `${from} ${pair}`

/** The mappings whose shipment the walk saw fetched and acknowledged, per direction and pair: a fetch of the mapping by
 *  a device of the other person, answered by the acknowledgement of that same shipment. Without `ackApart` the
 *  acknowledgement comes in the step of the fetch; with it, by a fetch of the acknowledgement on a device of the sender
 *  after that fetch and before the acknowledgement is lost (a fetch of the same mapping again, while its acknowledgement
 *  is on the way, is the same shipment: the model's mapping is the same bytes, and one acknowledgement answers it). Returns, per `from pair`, the
 *  index of the step at which it was fulfilled last. */
export function shipments (setup: Setup, steps: readonly Step[]): Map<string, number> {
  const out = new Map<string, number>()
  const acked = (s: State, from: Person, pair: Pair): boolean => s.people[from].acknowledged.includes(pair)
  steps.forEach(({ e, before, after }, i) => {
    if (!('fetchMapping' in e)) return
    const from = other(e.on[0] as Person), pair = e.fetchMapping, k = keyOf(from, pair)
    if (!acked(before, from, pair) && acked(after, from, pair)) { out.set(k, i); return }
    if (!setup.ackApart || !after.people[from].ackWaiting.includes(pair)) return
    for (let j = i + 1; j < steps.length; j++) {
      const f = steps[j] as Step
      if ('dropAck' in f.e && f.e.dropAck === pair && f.e.on[0] === from) return
      if ('fetchAck' in f.e && f.e.fetchAck === pair && f.e.on[0] === from && !acked(f.before, from, pair) && acked(f.after, from, pair)) { out.set(k, j); return }
    }
  })
  return out
}

/** The debts of `entries` that stand open at the end of `steps`: not fulfilled by a shipment after they arose, not
 *  `excused` (a debt the script says cannot be fulfilled), and not settled by a path (its two tuples joined by pairs
 *  whose shipments were fulfilled in both directions: the other side holds them in one relationship already, and
 *  nothing is sent for it). */
export function open (setup: Setup, entries: readonly Entry[], steps: readonly Step[], excused: (x: Entry) => boolean = () => false): Entry[] {
  const done = shipments(setup, steps)
  const both = [...done.keys()].map((k) => k.split(' ')[1] as Pair).filter((pair, i, all) => all.indexOf(pair) === i && done.has(keyOf('a', pair)) && done.has(keyOf('b', pair)))
  const up = new Map<Tuple, Tuple>(), find = (t: Tuple): Tuple => { const u = up.get(t) ?? t; return u === t ? t : find(u) }
  for (const pair of both) { const [x, y] = pair.split('+') as [Tuple, Tuple]; up.set(find(x), find(y)) }
  return entries.filter((x) => {
    const at = done.get(keyOf(x.from, x.pair))
    if (at !== undefined && at > x.since) return false
    if (excused(x)) return false
    const [p, q] = x.pair.split('+') as [Tuple, Tuple]
    return find(p) !== find(q)
  })
}
export const describe = (x: Entry): string => `${x.from}'s mapping over ${x.pair}`

/** The debts the schedule founds without the rule: for each pair `pairs` names (both people's opening devices certainly
 *  listed it, truth.ts), each person owes its mapping once both have opened the two tuples. */
export function entriesOf (pairs: ReadonlyArray<readonly [Tuple, Tuple]>, schedule: readonly Event[]): Entry[] {
  const lastOpen = (x: Tuple, y: Tuple): number => Math.max(...(['a', 'b'] as const).flatMap((p) => [x, y].map((t) => schedule.findIndex((e) => 'open' in e && e.open === t && e.on[0] === p))))
  return pairs.flatMap(([x, y]) => (['a', 'b'] as const).map((from) => ({ from, pair: pairOf(x, y), since: lastOpen(x, y) })))
}

/** The inputs the schedule says are due at its end, on devices that act: each person's opening of the next tuple (a
 *  tuple comes about after the one before it), and a sync where a device holds a tuple its sibling does not. */
export function dueInputs (setup: Setup, schedule: readonly Event[]): Event[] {
  const acting: Device[] = setup.single ? ['a1', 'b1'] : ['a1', 'a2', 'b1', 'b2']
  const holds: Record<Device, Set<Tuple>> = { a1: new Set(), a2: new Set(), b1: new Set(), b2: new Set() }
  const opened: Record<Person, Set<Tuple>> = { a: new Set(), b: new Set() }
  for (const e of schedule) {
    if ('open' in e) { holds[e.on].add(e.open); opened[e.on[0] as Person].add(e.open) }
    if ('sync' in e) for (const t of holds[e.sync]) holds[e.to].add(t)
  }
  const out: Event[] = []
  setup.tuples.forEach((t, i) => {
    const before = setup.tuples[i - 1]
    if (i > 0 && !opened.a.has(before as Tuple) && !opened.b.has(before as Tuple)) return
    for (const d of acting) if (!opened[d[0] as Person].has(t)) out.push({ open: t, on: d })
  })
  if (!setup.single) for (const d of acting) { const to = (d[0] + (d[1] === '1' ? '2' : '1')) as Device; if ([...holds[d]].some((t) => !holds[to].has(t))) out.push({ sync: d, to }) }
  return out
}
