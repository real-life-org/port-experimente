// What a run of the rule (rule.ts) must end with, from its schedule alone.
//
// The walk (enumerate.ts) judges a state by what the schedule that reached it
// did: which device opened which tuple, and what that device held then. Who
// holds what is replayed here from the openings and the syncs, without the
// rule: an opening adds the tuple to the device that opens it, a sync hands
// the sibling every tuple the sending device holds. Nothing here reads the
// candidates the rule writes, its `admitted`, its grouping helper or any list
// of its state.
//
// From that, two bounds on the relationships every device shows at rest:
//
//   may    two tuples can be in one relationship only if a chain of pairs
//          joins them where each pair is founded: both people's opening
//          devices knew the other tuple of the pair (one opened later knowing
//          the earlier one, on each side, in whatever order), or, for the
//          proven head, a tuple whose opening device held, on each side, a
//          tuple of a relationship that is founded already joins that
//          relationship. A probe lists heads of the device that opened it,
//          and a hit needs the named tuple listed by the counterpart, so a
//          join outside these chains has no cause.
//   must   two tuples must be in one relationship if a chain of pairs joins
//          them where each pair is one that both people's opening devices
//          certainly listed: the opening device held the other tuple, and
//          that tuple ranked highest among the tuples the device held that
//          `may` puts with it, so it was a head whatever the device had
//          united by then.
//
// With two tuples the two bounds are the same, so the walk of two tuples is
// judged exactly. With three they leave a gap where the outcome depends on
// the order of deliveries (the proven head); the two people must then still
// agree, which the walk checks apart.
import type { Device, Event, Person, Setup, Tuple } from './rule'

export type Truth = {
  /** per person, the tuples it opened, in the order it opened them */
  opened: Record<Person, Tuple[]>
  /** per person and tuple it opened: the tuples the opening device held just before */
  heldAt: Record<Person, Record<Tuple, Tuple[]>>
  /** per device: the tuples it holds after the schedule */
  holds: Record<Device, Tuple[]>
}

const person = (d: Device): Person => d[0] as Person

/** The facts of a schedule: openings and syncs, replayed without the rule. A start carried over and departures are not
 *  in it: the walks that have them judge differently. */
export function replay (schedule: readonly Event[]): Truth {
  const holds: Record<Device, Set<Tuple>> = { a1: new Set(), a2: new Set(), b1: new Set(), b2: new Set() }
  const opened: Truth['opened'] = { a: [], b: [] }, heldAt: Truth['heldAt'] = { a: {}, b: {} }
  for (const e of schedule) {
    if ('open' in e) {
      const p = person(e.on)
      if (opened[p].includes(e.open)) throw new Error(`${p} opens ${e.open} twice`)
      heldAt[p][e.open] = [...holds[e.on]].sort()
      opened[p].push(e.open)
      holds[e.on].add(e.open)
    } else if ('sync' in e) {
      for (const t of holds[e.sync]) holds[e.to].add(t)
    } else if ('depart' in e || 'upgrade' in e) {
      throw new Error('the replay knows no departure and no start carried over')
    }
  }
  return { opened, heldAt, holds: Object.fromEntries(Object.entries(holds).map(([d, s]) => [d, [...s].sort()])) as Truth['holds'] }
}

/** A small union-find of its own: the oracle shares no grouping with the rule. */
class Classes {
  private up = new Map<Tuple, Tuple>()
  constructor (tuples: readonly Tuple[]) { for (const t of tuples) this.up.set(t, t) }
  find (t: Tuple): Tuple { let r = t; while (this.up.get(r) !== r) r = this.up.get(r) as Tuple; return r }
  join (x: Tuple, y: Tuple): boolean { const [a, b] = [this.find(x), this.find(y)]; if (a === b) return false; this.up.set(a, b); return true }
  same (x: Tuple, y: Tuple): boolean { return this.find(x) === this.find(y) }
  groups (): Tuple[][] {
    const out = new Map<Tuple, Tuple[]>()
    for (const t of [...this.up.keys()].sort()) out.set(this.find(t), [...(out.get(this.find(t)) ?? []), t])
    return [...out.values()].sort((g, h) => (g[0] as Tuple).localeCompare(h[0] as Tuple))
  }
}

/** `listed`: the pairs both people's opening devices certainly listed (each person owes its mapping over each). */
export type Bounds = { must: Tuple[][], may: Tuple[][], listed: Array<[Tuple, Tuple]> }

/** The two bounds, over the tuples both people opened. `noProvenHead`: the control run has no proven head, so `may`
 *  has only pairs both opening devices knew. */
export function bounds (setup: Setup, truth: Truth): Bounds {
  const rank = setup.rank ?? setup.tuples
  const both = setup.tuples.filter((t) => truth.opened.a.includes(t) && truth.opened.b.includes(t))
  const held = (p: Person, t: Tuple): Tuple[] => truth.heldAt[p][t] ?? []
  const knew = (p: Person, x: Tuple, y: Tuple): boolean => held(p, y).includes(x) || held(p, x).includes(y)

  const may = new Classes(both)
  for (const x of both) for (const y of both) if (x < y && knew('a', x, y) && knew('b', x, y)) may.join(x, y)
  if (!setup.noProvenHead) {
    for (let moved = true; moved;) {
      moved = false
      for (const t of both) {
        for (const g of may.groups()) {
          if (g.includes(t)) continue
          if (g.some((u) => held('a', t).includes(u)) && g.some((u) => held('b', t).includes(u))) moved = may.join(t, g[0] as Tuple) || moved
        }
      }
    }
  }

  /** tuples the opening device of `y` certainly listed: held, and the highest rank among what it held that may be with it */
  const listed = (p: Person, y: Tuple): Tuple[] => held(p, y).filter((x) => both.includes(x) &&
    held(p, y).filter((u) => both.includes(u) && may.same(u, x)).every((u) => rank.indexOf(u) <= rank.indexOf(x)))
  const lists = (p: Person, x: Tuple, y: Tuple): boolean => listed(p, y).includes(x) || listed(p, x).includes(y)
  const must = new Classes(both), listedByBoth: Array<[Tuple, Tuple]> = []
  for (const x of both) for (const y of both) if (x < y && lists('a', x, y) && lists('b', x, y)) { must.join(x, y); listedByBoth.push([x, y]) }
  return { must: must.groups(), may: may.groups(), listed: listedByBoth }
}

/** Where `shown` (the relationships of one device) breaks the bounds: a join `must` has that the device does not show,
 *  and a join the device shows that `may` does not have. Each named by its tuples. */
export function against (b: Bounds, shown: Tuple[][]): { missing: string[], unfounded: string[] } {
  const groupOf = (gs: Tuple[][], t: Tuple): number => gs.findIndex((g) => g.includes(t))
  const missing: string[] = [], unfounded: string[] = []
  for (const g of b.must) for (const t of g) if (groupOf(shown, t) !== groupOf(shown, g[0] as Tuple) || groupOf(shown, t) < 0) missing.push(`${g[0] as Tuple}+${t}`)
  for (const g of shown) for (const t of g) if (groupOf(b.may, t) < 0 || groupOf(b.may, t) !== groupOf(b.may, g[0] as Tuple)) unfounded.push(`${g[0] as Tuple}+${t}`)
  return { missing: missing.filter((x) => x.split('+')[0] !== x.split('+')[1]), unfounded: unfounded.filter((x) => x.split('+')[0] !== x.split('+')[1]) }
}

/** The tuple of a group that stands last in the setup's rank (the order of its record anchors, lowest first), by the
 *  oracle's own comparison. */
export function highestOf (setup: Setup, group: readonly Tuple[]): Tuple {
  const rank = setup.rank ?? setup.tuples
  return group.reduce((x, y) => (rank.indexOf(y) > rank.indexOf(x) ? y : x))
}
