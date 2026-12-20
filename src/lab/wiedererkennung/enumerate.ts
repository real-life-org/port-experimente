// Every schedule, not a sample, of the rule in rule.ts: two people, two
// devices each. The two openings of a tuple are separate steps, each on a
// device of its person's choice; any device that holds a tuple may fetch
// what waits on it; own devices sync one way at a time, in any order.
// Every reachable state with all tuples open is brought to rest
// (everything synced, fetched and sent) and checked: the two people show the
// same relationships, nothing stays owed, and every join the two people's
// candidate relations give is there.
import { DEVICES, groupsOf, relationships, rule, start, type Event, type Pair, type Person, type Setup, type State } from './rule'

/** candidates are keyed by tuple; the key of a state must not depend on the order they were written in */
const keyOf = (s: State): string => JSON.stringify(s, (_k, v: unknown) =>
  v !== null && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v as object).sort(([a], [b]) => a.localeCompare(b))) : v)

/** `states`: reached; `judged`: of them, those with every tuple open on both sides, which are brought to rest and checked */
export type Outcome = { states: number, judged: number, atRest: Record<string, number>, problems: string[] }

function judge (setup: Setup, r: ReturnType<typeof rule>, s: State, atRest: Record<string, number>, problems: Set<string>): string {
  const rest = r.settle(s).state
  const want = JSON.stringify(r.expected(rest))
  const shown = DEVICES.map((d) => relationships(rest.devices[d].tuples, rest.devices[d].united))
  const label = `both relations give ${r.expected(rest).length}, devices show ${shown.map((g) => g.length).join('')}`
  atRest[label] = (atRest[label] ?? 0) + 1
  // with one device per person the second devices hold nothing and are not compared
  const acting = setup.single ? [0, 2] : [0, 1, 2, 3]
  if (!setup.single && (JSON.stringify(shown[0]) !== JSON.stringify(shown[1]) || JSON.stringify(shown[2]) !== JSON.stringify(shown[3]))) problems.add('two devices of one person show different relationships at rest')
  // every join the two candidate relations give is shown; a join beyond them comes from a proven head and must be the same on both sides
  const joins = (g: string[][], want: string[][]): boolean => want.every((w) => g.some((x) => w.every((t) => x.includes(t))))
  if (acting.some((i) => !joins(shown[i] as string[][], r.expected(rest)))) problems.add('a device does not show a join both relations hold')
  if (setup.noProvenHead && acting.some((i) => JSON.stringify(shown[i]) !== want)) problems.add('without the proven head, a device shows a join the relations do not hold')
  if (JSON.stringify(shown[0]) !== JSON.stringify(shown[2])) problems.add('the two people show different relationships at rest')
  if (r.outstanding(rest, 'a').length || r.outstanding(rest, 'b').length) problems.add('a mapping stays owed at rest')
  // a statement that does not read the candidates: one device per person, every tuple open on both sides, one relationship
  if (setup.single && acting.some((i) => (shown[i] as unknown[]).length !== 1)) problems.add('one device per person, and more than one relationship at rest')
  return label
}

/** Walk every reachable state. `found`, if given, is called with the schedule that first reached each state with all tuples open, and its label. */
export function walk (setup: Setup, found?: (schedule: Event[], state: State, label: string) => void): Outcome {
  const r = rule(setup), first = start(setup)
  const seen = new Map<string, { from: string | null, by: Event | null }>([[keyOf(first), { from: null, by: null }]])
  const todo: State[] = [first], atRest: Record<string, number> = {}, problems = new Set<string>()
  const scheduleOf = (k: string): Event[] => { const out: Event[] = []; for (let c = seen.get(k); c?.by; c = seen.get(c.from as string)) out.unshift(c.by); return out }
  // breadth first, so that the schedule recorded for a state is a shortest one
  for (let i = 0; i < todo.length; i++) {
    const s = todo[i] as State, k = keyOf(s)
    for (const e of r.events(s, true)) {
      const n = r.apply(s, e)
      if (!n.effect) continue
      const nk = keyOf(n.state)
      if (!seen.has(nk)) { seen.set(nk, { from: k, by: e }); todo.push(n.state) }
    }
    if (!r.allOpen(s)) continue
    const label = judge(setup, r, s, atRest, problems)
    if (found) found(scheduleOf(k), s, label)
  }
  return { states: seen.size, judged: Object.values(atRest).reduce((n, x) => n + x, 0), atRest, problems: [...problems].sort() }
}

/** Instead of every state: `n` random schedules (for three tuples, where the walk does not fit in memory). */
export function draw (setup: Setup, n: number): Outcome {
  const r = rule(setup), atRest: Record<string, number> = {}, problems = new Set<string>()
  for (let i = 0; i < n; i++) {
    let cur = start(setup)
    for (let k = 0; k < 12 * setup.tuples.length || !r.allOpen(cur); k++) {
      const next = [...r.events(cur, true)].map((e) => r.apply(cur, e)).filter((x) => x.effect)
      if (!next.length) break
      cur = (next[Math.floor(Math.random() * next.length)] as { state: State }).state
    }
    judge(setup, r, cur, atRest, problems)
  }
  return { states: n, judged: n, atRest, problems: [...problems].sort() }
}

/** How often each person may do what no delivery does: let the time pass, lose an acknowledgement, give a sign of life. */
export type Budget = { ticks: number, drops: number, wakes: number }
export type CarriedOutcome = {
  states: number
  /** per end, the number of states that come to it: once everything that can be delivered is, and again once every
   *  resting mapping was woken and sent as often as it takes */
  atRest: Record<string, number>
  revived: Record<string, number>
  problems: string[]
  /** for each end, a whole schedule that comes to it from the start: a shortest one to a state, then the deliveries that
   *  bring that state to rest, and for an end under `revived: ` also the signs of life and the deliveries after them.
   *  Replayed from the start with nothing added, it gives the end it is filed under (`endOf`). */
  first: Record<string, Event[]>
}

/** Every schedule of a start carried over (rule.ts, `begin`), one device per person: deliveries in any order, each
 *  person upgrading when it does, and within `budget` the time passing, acknowledgements lost and signs of life. Every
 *  state reached with both people upgraded is brought to rest and described; then every resting mapping is woken and
 *  delivered until nothing rests that a sign of life can move, and described again. An end is what the two people hold
 *  (their relationships, heads, what rests, what lapsed, what is still owed). What must hold is checked at the second
 *  description, where no sign of life is missing: the same relationships and the same heads where both hold the keys of
 *  every tuple, and nothing owed that the counterpart could verify. */
/** What the two people hold in `s`, in the words the ends of `walkCarried` are named by. */
export function endOf (setup: Setup, s: State): string {
  const r = rule(setup)
  const side = (p: Person): string => {
    const d = s.devices[`${p}1`], me = s.people[p]
    return `${groupsOf(d).map((g) => g.join('')).join(' ')} head ${r.heads(d, me.acknowledged).join(' ')}${me.dormant.length ? ` rests ${me.dormant.join(' ')}` : ''}${me.lapsed.length ? ` lapsed ${me.lapsed.join(' ')}` : ''}${r.outstanding(s, p).length ? ` owes ${r.outstanding(s, p).join(' ')}` : ''}`
  }
  return `a: ${side('a')} | b: ${side('b')}`
}

export function walkCarried (setup: Setup, budget: Budget = { ticks: 1, drops: 1, wakes: 1 }): CarriedOutcome {
  const r = rule(setup), people: Person[] = ['a', 'b']
  type Used = Record<Person, Budget>
  type Node = { s: State, used: Used }
  const first: Node = { s: start(setup), used: { a: { ticks: 0, drops: 0, wakes: 0 }, b: { ticks: 0, drops: 0, wakes: 0 } } }
  const key = (n: Node): string => keyOf(n.s) + JSON.stringify(n.used)
  const seen = new Map<string, { from: string | null, by: Event | null }>([[key(first), { from: null, by: null }]])
  const todo: Node[] = [first], atRest: Record<string, number> = {}, revived: Record<string, number> = {}, problems = new Set<string>(), shortest: Record<string, Event[]> = {}
  const scheduleOf = (k: string): Event[] => { const out: Event[] = []; for (let c = seen.get(k); c?.by; c = seen.get(c.from as string)) out.unshift(c.by); return out }
  const spend = (u: Used, p: Person, what: keyof Budget): Used => ({ ...u, [p]: { ...u[p], [what]: u[p][what] + 1 } })
  const next = function * (n: Node): Generator<{ e: Event, used: Used }> {
    for (const e of r.events(n.s, false)) yield { e, used: n.used }
    for (const p of people) {
      yield { e: { upgrade: p }, used: n.used }
      if (n.used[p].ticks < budget.ticks) yield { e: { tick: p }, used: spend(n.used, p, 'ticks') }
      if (n.used[p].drops < budget.drops) for (const x of n.s.people[p].ackWaiting) yield { e: { dropAck: x, on: `${p}1` }, used: spend(n.used, p, 'drops') }
      if (n.used[p].wakes < budget.wakes) for (const x of [...n.s.people[p].dormant, ...n.s.people[p].lapsed]) yield { e: { wake: x, of: p }, used: spend(n.used, p, 'wakes') }
    }
  }
  const describe = (s: State): string => endOf(setup, s)
  /** every resting mapping woken and everything delivered, until a round moves nothing */
  const revive = (s: State): { state: State, events: Event[] } => {
    const events: Event[] = []
    let cur = s
    for (let round = 0; round < 8; round++) {
      const before = keyOf(cur)
      for (const p of people) {
        for (const x of [...cur.people[p].dormant, ...cur.people[p].lapsed]) {
          const wake: Event = { wake: x, of: p }
          if (!r.possible(cur, wake)) continue
          const rest = r.settle(r.apply(cur, wake).state)
          cur = rest.state; events.push(wake, ...rest.events)
        }
      }
      if (keyOf(cur) === before) return { state: cur, events }
    }
    problems.add('signs of life keep moving something after eight rounds')
    return { state: cur, events }
  }
  const wholeKeys = (s: State): boolean => people.every((p) => s.devices[`${p}1`].gone.length === 0)
  for (let i = 0; i < todo.length; i++) {
    const n = todo[i] as Node, k = key(n)
    for (const { e, used } of next(n)) {
      if (!r.possible(n.s, e)) continue
      const to = r.apply(n.s, e)
      if (!to.effect) continue
      const node = { s: to.state, used }, nk = key(node)
      if (!seen.has(nk)) { seen.set(nk, { from: k, by: e }); todo.push(node) }
    }
    // in every state reached: only a pair that rests can have a sending permitted by a sign of life
    for (const p of people) if (n.s.people[p].awake.some((x) => !n.s.people[p].dormant.includes(x) && !n.s.people[p].lapsed.includes(x))) problems.add('a pair that does not rest has a sending permitted by a sign of life')
    if (people.some((p) => n.s.people[p].old)) continue
    const settled = r.settle(n.s), rest = settled.state, label = describe(rest)
    if (!(label in atRest)) shortest[label] = [...scheduleOf(k), ...settled.events]
    atRest[label] = (atRest[label] ?? 0) + 1
    const woken = revive(rest), end = woken.state, endLabel = describe(end)
    if (!(endLabel in revived)) shortest[`revived: ${endLabel}`] = [...scheduleOf(k), ...settled.events, ...woken.events]
    revived[endLabel] = (revived[endLabel] ?? 0) + 1
    // every join both candidate relations hold is there, whatever was lost on the way, where both hold all keys
    const joins = (g: string[][], want: string[][]): boolean => want.every((w) => g.some((x) => w.every((t) => x.includes(t))))
    if (wholeKeys(end) && people.some((p) => !joins(groupsOf(end.devices[`${p}1`]), r.expected(end)))) problems.add(`with every sign of life given, a join both relations hold is missing: ${endLabel}`)
    if (wholeKeys(end)) {
      const [ga, gb] = [JSON.stringify(groupsOf(end.devices.a1)), JSON.stringify(groupsOf(end.devices.b1))]
      if (ga !== gb) problems.add(`with every sign of life given, the two people hold different relationships: ${endLabel}`)
      else if (JSON.stringify(r.heads(end.devices.a1, end.people.a.acknowledged)) !== JSON.stringify(r.heads(end.devices.b1, end.people.b.acknowledged))) problems.add(`with every sign of life given, the two people name different heads: ${endLabel}`)
      if (r.outstanding(end, 'a').length || r.outstanding(end, 'b').length || people.some((p) => end.people[p].dormant.length + end.people[p].lapsed.length > 0)) problems.add(`with every sign of life given and all keys there, a mapping is still owed or rests: ${endLabel}`)
    }
  }
  return { states: seen.size, atRest, revived, problems: [...problems].sort(), first: shortest }
}

export type DepartureOutcome = {
  states: number
  /** how many states were reached after a departure, with every tuple opened by both */
  judged: number
  /** per end (what the two people hold once everything that can be delivered is, and the time has passed for what cannot), the number of states that come to it */
  ends: Record<string, number>
  problems: string[]
  /** for each end, a shortest schedule to a state that comes to it */
  first: Record<string, Event[]>
  /** the ends at which the two hold the tuples neither left in different relationships: a departure can leave that */
  apart: Record<string, number>
}

/** What the two people hold in `s` after departures: per person the relationships of its first device and what it left. */
export function endAfterDeparture (setup: Setup, s: State): string {
  const r = rule(setup)
  const side = (p: Person): string => {
    const d = s.devices[`${p}1`], me = s.people[p]
    const rests = [...me.dormant, ...me.lapsed].sort()
    return `${groupsOf(d).map((g) => g.join('')).join(' ') || '-'}${me.left.length ? ` left ${me.left.join('')}` : ''}${rests.length ? ` rests ${rests.join(' ')}` : ''}${r.outstanding(s, p).length ? ` owes ${r.outstanding(s, p).join(' ')}` : ''}`
  }
  return `a: ${side('a')} | b: ${side('b')}`
}

/** How often each person may depart a relationship, and within a walk with departures let the time pass, lose an
 *  acknowledgement and give a sign of life. */
export type DepartureBudget = { departs: number, ticks: number, drops: number, wakes: number }

/** Every schedule of the rule with departures: the events of `walk`, each person upgrading when it does, and within
 *  `budget` each person departing a relationship of its device at any moment, the time passing, an acknowledgement
 *  lost, a sign of life. A mapping that was owed over a pair with an end that left is delivered once more or is lost:
 *  both branches are walked.
 *
 *  Checked at every departure, against the state before it: exactly the relationship that held the tuple named
 *  leaves; what the person holds of the tuples that stay (its relationships, their heads, what it owes, what rests) is
 *  what it was; nothing of the counterpart changes, on its devices or in what is kept for the person. Checked in every
 *  state: nothing a person holds names a tuple it left (what a tuple was opened with is history). Every state with all
 *  tuples opened, both upgraded and a departure behind it is brought to rest (everything delivered, then the time
 *  passing for what cannot be delivered) and described; there nothing is still owed.
 *
 *  The two need not hold the same afterwards. `apart` counts the ends at which they group the tuples both still hold
 *  differently; the tests pin them. `wrap`: for a test of these checks, a rule that departs wrongly. */
export function walkDeparture (setup: Setup, budget: Partial<DepartureBudget> = {}, wrap?: (apply: ReturnType<typeof rule>['apply']) => ReturnType<typeof rule>['apply']): DepartureOutcome {
  const r = rule(setup), people: Person[] = ['a', 'b']
  const apply = wrap ? wrap(r.apply) : r.apply
  const max: DepartureBudget = { departs: 1, ticks: 0, drops: 0, wakes: 0, ...budget }
  type Used = Record<Person, DepartureBudget>
  type Node = { s: State, used: Used }
  const none = (): DepartureBudget => ({ departs: 0, ticks: 0, drops: 0, wakes: 0 })
  const first: Node = { s: start(setup), used: { a: none(), b: none() } }
  const key = (n: Node): string => keyOf(n.s) + JSON.stringify(n.used)
  const seen = new Map<string, { from: string | null, by: Event | null }>([[key(first), { from: null, by: null }]])
  const todo: Node[] = [first], ends: Record<string, number> = {}, apart: Record<string, number> = {}, problems = new Set<string>(), shortest: Record<string, Event[]> = {}
  const scheduleOf = (k: string): Event[] => { const out: Event[] = []; for (let c = seen.get(k); c?.by; c = seen.get(c.from as string)) out.unshift(c.by); return out }
  const acting = (setup.single ? ['a1', 'b1'] : DEVICES) as readonly (typeof DEVICES)[number][]
  const spend = (u: Used, p: Person, what: keyof DepartureBudget): Used => ({ ...u, [p]: { ...u[p], [what]: u[p][what] + 1 } })
  const sortedGroups = (gs: string[][]): string[][] => gs.map((g) => [...g].sort()).filter((g) => g.length > 0).sort((x, y) => (x[0] as string).localeCompare(y[0] as string))
  /** what a person holds of the tuples in `keep`: per device its tuples, relationships and heads among them, the pairs of them it united, owes and
   *  holds chained, its kept probes; and of the person what it owes, what was acknowledged, what rests and what was woken */
  const held = (s: State, p: Person, keep: (t: string) => boolean): string => {
    const pairs = (xs: string[]): string[] => xs.filter((x) => x.split('+').every(keep))
    const me = s.people[p]
    return JSON.stringify([
      ...[`${p}1` as const, `${p}2` as const].map((d) => {
        const dev = s.devices[d]
        return [dev.tuples.filter(keep), sortedGroups(groupsOf(dev).filter((g) => g.every(keep))), r.heads(dev, me.acknowledged).filter(keep), pairs(dev.united), pairs(dev.owed), pairs(dev.legacy), dev.probes.filter(keep), dev.gone.filter(keep), dev.fallback.filter(keep), Object.entries(dev.via).filter(([x]) => x.split('+').every(keep)).sort()]
      }),
      pairs(r.outstanding(s, p)), pairs(me.acknowledged), pairs(me.ackWaiting), pairs(me.dormant), pairs(me.lapsed), pairs(me.awake), pairs(me.found), me.waiting.filter(keep), me.opened, me.candidates, me.old,
    ])
  }
  /** delivered, and then the time passing for both until nothing is owed that can still be delivered */
  const rest = (s: State): State => {
    let cur = r.settle(s).state
    for (let round = 0; round < 4; round++) {
      let moved = false
      for (const p of people) if (r.possible(cur, { tick: p })) { cur = r.settle(apply(cur, { tick: p }).state).state; moved = true }
      if (!moved) return cur
    }
    problems.add('the time passing keeps moving something after four rounds')
    return cur
  }
  for (let i = 0; i < todo.length; i++) {
    const n = todo[i] as Node, k = key(n)
    const next: Array<{ e: Event, used: Used }> = [...r.events(n.s, true)].map((e) => ({ e, used: n.used }))
    for (const p of people) {
      // (a start carried over: each person upgrades when it does)
      if (n.s.people[p].old) next.push({ e: { upgrade: p }, used: n.used })
      // a mapping that was owed when the person left an end of its pair never went out
      for (const x of Object.keys(n.s.people[p].late).sort()) next.push({ e: { lose: x, of: p }, used: n.used })
      if (n.used[p].ticks < max.ticks) next.push({ e: { tick: p }, used: spend(n.used, p, 'ticks') })
      if (n.used[p].drops < max.drops) for (const x of n.s.people[p].ackWaiting) next.push({ e: { dropAck: x, on: `${p}1` }, used: spend(n.used, p, 'drops') })
      if (n.used[p].wakes < max.wakes) for (const x of [...n.s.people[p].dormant, ...n.s.people[p].lapsed]) next.push({ e: { wake: x, of: p }, used: spend(n.used, p, 'wakes') })
    }
    for (const d of acting) {
      const p = d[0] as Person
      if (n.used[p].departs >= max.departs) continue
      // one departure per relationship of the device: named by its first tuple
      for (const g of groupsOf(n.s.devices[d])) next.push({ e: { depart: g[0] as string, on: d }, used: spend(n.used, p, 'departs') })
    }
    for (const { e, used } of next) {
      if (!r.possible(n.s, e)) continue
      const to = apply(n.s, e)
      if (!to.effect) continue
      if ('depart' in e) {
        const p = e.on[0] as Person, o = p === 'a' ? 'b' : 'a'
        // from the state before: the relationship of the device that holds the tuple named, whole, and nothing else
        const want = (groupsOf(n.s.devices[e.on]).find((g) => g.includes(e.depart)) as string[]).slice().sort()
        const gone = to.state.people[p].left.filter((t) => !n.s.people[p].left.includes(t)).sort()
        if (JSON.stringify(gone) !== JSON.stringify(want)) problems.add('a departure took other tuples than those of the relationship named')
        const stays = (t: string): boolean => !want.includes(t)
        if (held(n.s, p, stays) !== held(to.state, p, stays)) problems.add('a departure moved something of the person that stays: a tuple, a relationship, a head, a pair, a probe')
        if (JSON.stringify([n.s.devices[`${o}1`], n.s.devices[`${o}2`], n.s.people[o]]) !== JSON.stringify([to.state.devices[`${o}1`], to.state.devices[`${o}2`], to.state.people[o]])) problems.add('a departure changed something of the counterpart')
      }
      const node = { s: to.state, used }, nk = key(node)
      if (!seen.has(nk)) { seen.set(nk, { from: k, by: e }); todo.push(node) }
    }
    for (const p of people) if (r.named(n.s, p).some((t) => n.s.people[p].left.includes(t))) problems.add('a person names a tuple it left')
    if (!r.allOpen(n.s) || people.some((p) => n.s.people[p].old) || people.every((p) => n.s.people[p].left.length === 0)) continue
    const end = rest(n.s), label = endAfterDeparture(setup, end)
    if (!(label in ends)) shortest[label] = scheduleOf(k)
    ends[label] = (ends[label] ?? 0) + 1
    if (people.some((p) => r.outstanding(end, p).length > 0)) problems.add(`a mapping is still owed at rest: ${label}`)
    for (const p of people) if (r.named(end, p).some((t) => end.people[p].left.includes(t))) problems.add('a person names a tuple it left, at rest')
    // the tuples both still hold: how each groups them
    const both = (t: string): boolean => end.devices.a1.tuples.includes(t) && end.devices.b1.tuples.includes(t)
    const among = (d: 'a1' | 'b1'): string => JSON.stringify(sortedGroups(groupsOf(end.devices[d]).map((g) => g.filter(both))))
    if (among('a1') !== among('b1')) apart[label] = (apart[label] ?? 0) + 1
  }
  return { states: seen.size, judged: Object.values(ends).reduce((x, y) => x + y, 0), ends, problems: [...problems].sort(), first: shortest, apart }
}
