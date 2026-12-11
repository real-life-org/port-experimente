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
