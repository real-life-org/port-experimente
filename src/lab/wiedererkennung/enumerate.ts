// Every schedule, not a sample, of the rule in rule.ts: two people, two
// devices each. The two openings of a tuple are separate steps, each on a
// device of its person's choice; any device that holds a tuple may fetch
// what waits on it; own devices sync one way at a time, in any order.
// Every reachable state with all tuples open is brought to rest
// (everything synced, fetched and sent) and checked: the two people show the
// same relationships, nothing stays owed, and every device shows the
// relationships the schedule that reached the state founds (truth.ts: from
// who opened what on which device, not from what the rule wrote down).
import { DEVICES, groupsOf, relationships, rule, start, type Device, type Event, type Pair, type Person, type Setup, type Side, type State, type Tuple } from './rule'
import { against, bounds, highestOf, replay } from './truth'
import { carrierOf, describe as debtOf, dueInputs, entriesOf, open as openDebts, strayAcks, type Entry, type Step } from './ledger'

/** The rule as the walks use it; a test may hand in a wrapped one (a rule that does something wrong) to see the checks fail. */
export type Rule = ReturnType<typeof rule>
export type Wrap = (r: Rule) => Rule

/** candidates are keyed by tuple; the key of a state must not depend on the order they were written in */
const keyOf = (s: State): string => JSON.stringify(s, (_k, v: unknown) =>
  v !== null && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v as object).sort(([a], [b]) => a.localeCompare(b))) : v)

/** `states`: reached; `judged`: of them, those with every tuple open on both sides, which are brought to rest and checked */
export type Outcome = { states: number, judged: number, atRest: Record<string, number>, problems: string[] }

/** Brings `s` to rest the way the rule's `settle` does (the first event with an effect, in the order `events` gives,
 *  until none has one), but with a bound, so that a rule that never comes to rest is reported instead of hanging the
 *  walk. The bound: every step of it either adds a member to one of the finite lists of a state (per device its
 *  tuples, probes, and the pairs it united, owes, holds chained or knows a tuple for; per person its waiting probes,
 *  acknowledgements and those on their way), or takes away one that a step added before, or one a sign of life gave.
 *  With t tuples and t(t-1)/2 pairs that is at most 4(2t + 4·pairs) + 2(t + 6·pairs) members, each added and taken
 *  away at most once more than that; four times the sum is a bound the correct rule never comes near. */
export function restOf (setup: Setup, r: Rule, s: State): { state: State, events: Event[], steps: Step[], rested: boolean } {
  const t = setup.tuples.length, pairs = (t * (t - 1)) / 2, limit = 4 * (4 * (2 * t + 4 * pairs) + 2 * (t + 6 * pairs)) + 16
  const steps: Step[] = []
  let cur = s
  for (;;) {
    let moved = false
    for (const e of r.events(cur, false)) {
      const n = r.apply(cur, e)
      if (!n.effect) continue
      steps.push({ e, before: cur, after: n.state }); cur = n.state; moved = true; break
    }
    if (!moved || steps.length > limit) return { state: cur, events: steps.map((x) => x.e), steps, rested: !moved }
  }
}

/** The inputs the schedule says are due in `s` (ledger.ts), offered by the walk itself next to what the rule offers:
 *  a due input the rule refuses, or that changes nothing, is reported at that step. */
function withDue (setup: Setup, r: Rule, s: State, schedule: readonly Event[], offered: Event[], problems: Set<string>): Event[] {
  const out = [...offered], seen = new Set(offered.map((e) => JSON.stringify(e)))
  for (const e of dueInputs(setup, schedule)) {
    if (!r.possible(s, e)) { problems.add(`a due input was refused: ${JSON.stringify(e)}`); continue }
    // a due input the rule takes and that changes nothing is no input taken: the walk would pass over it in silence
    if (!r.apply(s, e).effect) problems.add(`a due input had no effect: ${JSON.stringify(e)}`)
    if (!seen.has(JSON.stringify(e))) { out.push(e); seen.add(JSON.stringify(e)) }
  }
  return out
}

/** Whether `named` (the complete list of heads a device names) is exactly one head per group, the one `want` gives. */
const headsAre = (named: readonly Tuple[], groups: readonly Tuple[][], want: (g: Tuple[]) => Tuple | undefined): boolean =>
  named.length === groups.length && groups.every((g) => { const here = named.filter((h) => g.includes(h)); return here.length === 1 && (want(g) === undefined || here[0] === want(g)) })

/** Whether the schedule opened every tuple on both sides: from the schedule, not from the rule's lists. */
const allOpened = (setup: Setup, schedule: readonly Event[]): boolean => {
  const opened = (p: Person): Tuple[] => schedule.flatMap((e) => ('open' in e && e.on[0] === p ? [e.open] : []))
  return setup.tuples.every((t) => opened('a').includes(t) && opened('b').includes(t))
}

function judge (setup: Setup, r: Rule, s: State, prefix: readonly Step[], atRest: Record<string, number>, problems: Set<string>): string {
  const schedule = prefix.map((x) => x.e)
  const settled = restOf(setup, r, s), rest = settled.state
  if (!settled.rested) problems.add('the run did not come to rest')
  const want = JSON.stringify(r.expected(rest))
  const shown = DEVICES.map((d) => relationships(rest.devices[d].tuples, rest.devices[d].united))
  const label = `both relations give ${r.expected(rest).length}, devices show ${shown.map((g) => g.length).join('')}`
  atRest[label] = (atRest[label] ?? 0) + 1
  // with one device per person the second devices hold nothing and are not compared
  const acting = setup.single ? [0, 2] : [0, 1, 2, 3]
  if (!setup.single && (JSON.stringify(shown[0]) !== JSON.stringify(shown[1]) || JSON.stringify(shown[2]) !== JSON.stringify(shown[3]))) problems.add('two devices of one person show different relationships at rest')
  // what the schedule founds, per device and per tuple: every tuple its person opened and no other, every join `must`
  // has, and no join `may` does not have (truth.ts)
  const truth = replay(schedule), b = bounds(setup, truth)
  for (const i of acting) {
    const d = DEVICES[i] as Device, p = d[0] as Person
    if (JSON.stringify([...rest.devices[d].tuples].sort()) !== JSON.stringify([...truth.opened[p]].sort())) problems.add('a device does not hold exactly the tuples its person opened')
    const off = against(b, shown[i] as Tuple[][])
    if (off.missing.length) problems.add('a device does not show a join the schedule founds')
    if (off.unfounded.length) problems.add('a device shows a join the schedule does not found')
    // the head, at rest only: here nothing is carried over, so a relationship of several is held together by pairs the
    // device verified, every tuple of it is an end of one, and the rule's statement makes the head its tuple of the
    // highest rank in the setup's order, at any moment. Judged at rest, where the walk also requires that nothing
    // stays owed; compared by the oracle's own reading of the order, against what the device names as its heads.
    // The complete list the device names is read: exactly one head per relationship, and no other.
    const named = r.heads(rest.devices[d], rest.people[p].acknowledged)
    if (!headsAre(named, shown[i] as Tuple[][], (g) => highestOf(setup, g))) problems.add('a device names as head a tuple that is not the highest-ranked of its relationship')
  }
  // and what the rule promises from the candidates it wrote: every join the two candidate relations give is shown; a
  // join beyond them comes from a proven head and must be the same on both sides
  const joins = (g: string[][], want: string[][]): boolean => want.every((w) => g.some((x) => w.every((t) => x.includes(t))))
  if (acting.some((i) => !joins(shown[i] as string[][], r.expected(rest)))) problems.add('a device does not show a join both relations hold')
  if (setup.noProvenHead && acting.some((i) => JSON.stringify(shown[i]) !== want)) problems.add('without the proven head, a device shows a join the relations do not hold')
  if (JSON.stringify(shown[0]) !== JSON.stringify(shown[2])) problems.add('the two people show different relationships at rest')
  if (r.outstanding(rest, 'a').length || r.outstanding(rest, 'b').length) problems.add('a mapping stays owed at rest')
  // the oracle's book: every pair both opening devices certainly listed is owed by each person, and at rest each such
  // debt was fulfilled by a concrete shipment the walk saw fetched by the other person and acknowledged
  if (openDebts(setup, entriesOf(b.listed, schedule), [...prefix, ...settled.steps]).length) problems.add('a mapping the schedule says is owed was not fetched and acknowledged')
  for (const x of strayAcks(setup, [...prefix, ...settled.steps])) problems.add(x)
  // a statement that does not read the candidates: one device per person, every tuple open on both sides, one relationship
  if (setup.single && acting.some((i) => (shown[i] as unknown[]).length !== 1)) problems.add('one device per person, and more than one relationship at rest')
  return label
}

/** Walk every reachable state. `found`, if given, is called with the schedule that first reached each state with all tuples open, and its label. */
export function walk (setup: Setup, found?: (schedule: Event[], state: State, label: string) => void, wrap?: Wrap): Outcome {
  const r = wrap ? wrap(rule(setup)) : rule(setup), first = start(setup)
  const seen = new Map<string, { from: string | null, by: Event | null, at: number }>([[keyOf(first), { from: null, by: null, at: 0 }]])
  const todo: State[] = [first], atRest: Record<string, number> = {}, problems = new Set<string>()
  /** the steps of the schedule that first reached the state of key `k`, with the states before and after each */
  const pathOf = (k: string): Step[] => {
    const out: Step[] = []
    for (let c = seen.get(k); c?.by; c = seen.get(c.from as string)) out.unshift({ e: c.by, before: todo[(seen.get(c.from as string) as { at: number }).at] as State, after: todo[c.at] as State })
    return out
  }
  // breadth first, so that the schedule recorded for a state is a shortest one
  for (let i = 0; i < todo.length; i++) {
    const s = todo[i] as State, k = keyOf(s), path = pathOf(k), schedule = path.map((x) => x.e)
    for (const e of withDue(setup, r, s, schedule, [...r.events(s, true)], problems)) {
      const n = r.apply(s, e)
      if (!n.effect) continue
      // judged at the step, before states are folded: a state reached before by a right step is not walked again,
      // so an acknowledgement this step may not give would not be on any path the ends are judged by
      for (const x of strayAcks(setup, [{ e, before: s, after: n.state }])) problems.add(x.replace(/ \(step 0: /, ' ('))
      const nk = keyOf(n.state)
      if (!seen.has(nk)) { seen.set(nk, { from: k, by: e, at: todo.length }); todo.push(n.state) }
    }
    if (!allOpened(setup, schedule)) continue
    const label = judge(setup, r, s, path, atRest, problems)
    if (found) found(schedule, s, label)
  }
  const judged = Object.values(atRest).reduce((n, x) => n + x, 0)
  if (judged === 0) problems.add('no end was judged')
  return { states: seen.size, judged, atRest, problems: [...problems].sort() }
}

/** Instead of every state: `n` random schedules (for three tuples, where the walk does not fit in memory). `random`: the
 *  source of the draws (a seeded one makes a run repeatable); `wrap`: as for `walk`. */
export function draw (setup: Setup, n: number, options: { random?: () => number, wrap?: Wrap } = {}): Outcome {
  const r = options.wrap ? options.wrap(rule(setup)) : rule(setup), random = options.random ?? Math.random
  const atRest: Record<string, number> = {}, problems = new Set<string>()
  for (let i = 0; i < n; i++) {
    let cur = start(setup)
    const path: Step[] = []
    for (let k = 0; k < 12 * setup.tuples.length || !allOpened(setup, path.map((x) => x.e)); k++) {
      const offered = withDue(setup, r, cur, path.map((x) => x.e), [...r.events(cur, true)], problems)
      const next = offered.map((e) => ({ e, to: r.apply(cur, e) })).filter((x) => x.to.effect)
      if (!next.length) break
      const chosen = next[Math.floor(random() * next.length)] as { e: Event, to: { state: State } }
      path.push({ e: chosen.e, before: cur, after: chosen.to.state }); cur = chosen.to.state
    }
    judge(setup, r, cur, path, atRest, problems)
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
 *  description, where no sign of life is missing, against what the setup's two sides found (not the rule's state): each
 *  side's chains one relationship on its side, every pair both sides' candidates admit joined, no join that no chain,
 *  candidate or earlier hit founds; per pair of tuples, the two people put them together or both keep them apart, and a
 *  relationship both hold alike has the same head on both; nothing owed or resting. A key that is gone excuses only the
 *  pairs with that tuple as an end, never the rest of the run. `wrap`: as for `walk`. */
/** What the two people hold in `s`, in the words the ends of `walkCarried` are named by. */
export function endOf (setup: Setup, s: State): string {
  const r = rule(setup)
  const side = (p: Person): string => {
    const d = s.devices[`${p}1`], me = s.people[p]
    return `${groupsOf(d).map((g) => g.join('')).join(' ')} head ${r.heads(d, me.acknowledged).join(' ')}${me.dormant.length ? ` rests ${me.dormant.join(' ')}` : ''}${me.lapsed.length ? ` lapsed ${me.lapsed.join(' ')}` : ''}${r.outstanding(s, p).length ? ` owes ${r.outstanding(s, p).join(' ')}` : ''}`
  }
  return `a: ${side('a')} | b: ${side('b')}`
}

export function walkCarried (setup: Setup, budget: Budget = { ticks: 1, drops: 1, wakes: 1 }, wrap?: Wrap): CarriedOutcome {
  const r = wrap ? wrap(rule(setup)) : rule(setup), people: Person[] = ['a', 'b']
  type Used = Record<Person, Budget>
  type Node = { s: State, used: Used }
  const first: Node = { s: start(setup), used: { a: { ticks: 0, drops: 0, wakes: 0 }, b: { ticks: 0, drops: 0, wakes: 0 } } }
  const key = (n: Node): string => keyOf(n.s) + JSON.stringify(n.used)
  const seen = new Map<string, { from: string | null, by: Event | null, at: number }>([[key(first), { from: null, by: null, at: 0 }]])
  const todo: Node[] = [first], atRest: Record<string, number> = {}, revived: Record<string, number> = {}, problems = new Set<string>(), shortest: Record<string, Event[]> = {}
  /** the steps of the schedule that first reached the node of key `k`, with the states before and after each */
  const pathOf = (k: string): Step[] => {
    const out: Step[] = []
    for (let c = seen.get(k); c?.by; c = seen.get(c.from as string)) out.unshift({ e: c.by, before: (todo[(seen.get(c.from as string) as { at: number }).at] as Node).s, after: (todo[c.at] as Node).s })
    return out
  }
  const spend = (u: Used, p: Person, what: keyof Budget): Used => ({ ...u, [p]: { ...u[p], [what]: u[p][what] + 1 } })
  /** `due`: per person the signs of life the book says are due here (`dueWakes`). The walk gives them itself, next to
   *  those for what the rule files as resting: a rule that keeps a resting debt where its lists do not show it is still
   *  given the sign of life the schedule calls for. */
  const next = function * (n: Node, due: Record<Person, Pair[]>): Generator<{ e: Event, used: Used }> {
    for (const e of r.events(n.s, false)) yield { e, used: n.used }
    for (const p of people) {
      yield { e: { upgrade: p }, used: n.used }
      if (n.used[p].ticks < budget.ticks) yield { e: { tick: p }, used: spend(n.used, p, 'ticks') }
      if (n.used[p].drops < budget.drops) for (const x of n.s.people[p].ackWaiting) yield { e: { dropAck: x, on: `${p}1` }, used: spend(n.used, p, 'drops') }
      if (n.used[p].wakes < budget.wakes) for (const x of [...new Set([...due[p], ...n.s.people[p].dormant, ...n.s.people[p].lapsed])]) yield { e: { wake: x, of: p }, used: spend(n.used, p, 'wakes') }
    }
  }
  const describe = (s: State): string => endOf(setup, s)
  /** every resting mapping woken and everything delivered, until a round moves nothing. The signs of life are those
   *  the script says are due (`dueWakes`: a debt of its book that rests by the schedule) and those the rule files as
   *  resting; one the script says is due and the rule refuses, or that changes nothing, is reported there. */
  const revive = (s: State, before: readonly Step[]): { state: State, events: Event[], steps: Step[] } => {
    const steps: Step[] = []
    let cur = s
    for (let round = 0; round < 8; round++) {
      const start = keyOf(cur)
      for (const p of people) {
        const due = dueWakes(p, [...before, ...steps])
        for (const x of [...new Set([...due, ...cur.people[p].dormant, ...cur.people[p].lapsed])]) {
          const wake: Event = { wake: x, of: p }
          if (!r.possible(cur, wake)) { if (due.includes(x)) problems.add(`a due sign of life was refused: ${p} for ${x}`); continue }
          const woken = r.apply(cur, wake)
          if (!woken.effect) { problems.add(`a due sign of life had no effect: ${p} for ${x}`); continue }
          const rest = restOf(setup, r, woken.state)
          if (!rest.rested) problems.add('the run did not come to rest')
          steps.push({ e: wake, before: cur, after: woken.state }, ...rest.steps); cur = rest.state
        }
      }
      if (keyOf(cur) === start) return { state: cur, events: steps.map((x) => x.e), steps }
    }
    problems.add('signs of life keep moving something after eight rounds')
    return { state: cur, events: steps.map((x) => x.e), steps }
  }
  // What the start founds, from the setup alone (the two sides as the earlier version left them), not from the rule's
  // state: each side's chains stay one relationship on its side; a pair both sides admit by the candidates the setup
  // gives must be joined; no relationship joins tuples that no chain, no candidate of either side and no hit of the
  // earlier version puts together.
  const begin = setup.begin as Record<Person, Side>
  const admits = (p: Person, x: Tuple, y: Tuple): boolean => (begin[p].candidates[x] ?? []).includes(y) || (begin[p].candidates[y] ?? []).includes(x)
  const chainPairs = (p: Person): Array<[Tuple, Tuple]> => begin[p].chains.flatMap((c) => c.slice(1).map((t, i) => [c[i] as Tuple, t] as [Tuple, Tuple]))
  const foundPairs = (p: Person): Array<[Tuple, Tuple]> => Object.keys(begin[p].found ?? {}).map((x) => x.split('+') as [Tuple, Tuple])
  const all = [...new Set(people.flatMap((p) => begin[p].chains.flat()))].sort()
  const together = (groups: Tuple[][], x: Tuple, y: Tuple): boolean => groups.some((g) => g.includes(x) && g.includes(y))
  /** the classes of `pairs` over `all`, by a small union-find of the walk's own */
  const classes = (pairs: Array<[Tuple, Tuple]>): Tuple[][] => {
    const up = new Map(all.map((t) => [t, t])), find = (t: Tuple): Tuple => (up.get(t) === t ? t : find(up.get(t) as Tuple))
    for (const [x, y] of pairs) up.set(find(x), find(y))
    const out = new Map<Tuple, Tuple[]>()
    for (const t of all) out.set(find(t), [...(out.get(find(t)) ?? []), t])
    return [...out.values()]
  }
  const founded = classes([...people.flatMap((p) => [...chainPairs(p), ...foundPairs(p)]), ...all.flatMap((x) => all.filter((y) => x < y && (admits('a', x, y) || admits('b', x, y))).map((y) => [x, y] as [Tuple, Tuple]))])
  /** Which keys are gone is a fact of the setup (the walk has no event that lets a key go), never read from a device:
   *  a rule cannot grant itself the exception. Per side: `goneOn(p)` are the tuples whose key `p` does not hold. */
  const goneOn = (p: Person): Tuple[] => [...(begin[p].gone ?? [])]
  const other = (p: Person): Person => (p === 'a' ? 'b' : 'a')
  const whole = (...ts: Tuple[]): boolean => ts.every((t) => people.every((p) => !goneOn(p).includes(t)))
  /** the debts the setup gives a person that the other side can never verify: its own chained and found pairs whose
   *  two keys it holds and of which the other side has lost an end. Nothing can settle them (an acknowledgement needs
   *  the other side to verify with that key, and so does every pair of a path through that tuple), so they stay owed
   *  or rest; dropping one is a rule that forgets what it still owes. */
  const unverifiable = (p: Person): Pair[] => [...chainPairs(p), ...foundPairs(p)]
    .filter(([x, y]) => !goneOn(p).includes(x) && !goneOn(p).includes(y) && (goneOn(other(p)).includes(x) || goneOn(other(p)).includes(y)))
    .map(([x, y]) => (x < y ? `${x}+${y}` : `${y}+${x}`))
  /** The oracle's book for a start carried over: each person owes its mapping over each of its own chained and found
   *  pairs whose two keys it holds, from its upgrade on (the setup says so: the earlier version left them). It cannot
   *  be fulfilled where the other side lacks a key of it, or where the other side has no reason to verify it (neither
   *  its candidates admit the pair nor did its earlier version chain it or hit on it). */
  const debts = (path: readonly Step[]): Entry[] => people.flatMap((p) => {
    const since = path.findIndex((x) => 'upgrade' in x.e && x.e.upgrade === p)
    return since < 0 ? [] : [...chainPairs(p), ...foundPairs(p)].filter(([x, y]) => !goneOn(p).includes(x) && !goneOn(p).includes(y))
      .map(([x, y]) => ({ from: p, pair: x < y ? `${x}+${y}` : `${y}+${x}`, since }))
  })
  const unfulfillable = (d: Entry): boolean => {
    const [x, y] = d.pair.split('+') as [Tuple, Tuple], o = other(d.from)
    const reason = admits(o, x, y) || [...chainPairs(o), ...foundPairs(o)].some(([u, v]) => (u === x && v === y) || (u === y && v === x))
    return goneOn(o).includes(x) || goneOn(o).includes(y) || !reason
  }
  /** the debts of the book whose mapping rests by the schedule: the person let the time pass after the debt arose and
   *  since then gave no sign of life for it and fetched no mapping of the other side over it (the counterpart's proof
   *  brings a resting pair back, R14), and no shipment fulfilled it. A sign of life for each is due. Not one over a
   *  pair for an end of which the person fetched a probe since: a probe that has just arrived can bring a pair that
   *  only ever had a hit back by itself, and which pairs those are is the rule's to say. For such a pair the book
   *  demands no sign of life and forbids none; that the debt is not lost is judged at the end, where it must be
   *  fulfilled, or be one that cannot be verified and still owed or resting. */
  const dueWakes = (p: Person, path: readonly Step[]): Pair[] => {
    const lastTick = path.reduce((at, x, i) => ('tick' in x.e && x.e.tick === p ? i : at), -1)
    if (lastTick < 0) return []
    const open = openDebts(setup, debts(path), path).filter((d) => d.from === p && d.since < lastTick)
    return [...new Set(open.map((d) => d.pair))].filter((pair) => !path.slice(lastTick).some((x) => ('wake' in x.e && x.e.wake === pair && x.e.of === p) || ('fetchMapping' in x.e && x.e.fetchMapping === pair && x.e.on[0] === p) || ('fetchProbe' in x.e && x.e.on[0] === p && pair.split('+').includes(x.e.fetchProbe))))
  }
  const judgeEnd = (end: State, endLabel: string, path: readonly Step[]): void => {
    const unpaid = openDebts(setup, debts(path), path, unfulfillable)
    if (unpaid.length) problems.add(`with every sign of life given, a mapping the setup says is owed was not fetched and acknowledged (${unpaid.map(debtOf).join(', ')}): ${endLabel}`)
    for (const x of strayAcks(setup, path)) problems.add(x)
    /** the debts of the book that no shipment fulfilled and that cannot be: per person the pairs it keeps owing */
    const kept = (p: Person): Pair[] => openDebts(setup, debts(path), path).filter((d) => d.from === p && unfulfillable(d)).map((d) => d.pair)
    const groups = (p: Person): Tuple[][] => groupsOf(end.devices[`${p}1`])
    for (const p of people) {
      if (JSON.stringify([...end.devices[`${p}1`].gone].sort()) !== JSON.stringify(goneOn(p).sort())) problems.add(`a device holds other keys as gone than the setup let go: ${endLabel}`)
      if (begin[p].chains.some((c) => c.some((t) => !together(groups(p), c[0] as Tuple, t)))) problems.add(`a chain carried over is not one relationship on its own side: ${endLabel}`)
      if (groups(p).some((g) => g.some((t) => !together(founded, g[0] as Tuple, t)))) problems.add(`a relationship joins tuples that nothing in the start founds: ${endLabel}`)
    }
    // every join both relations hold is there, whatever was lost on the way, where the keys of the pair are there
    const joint = classes(all.flatMap((x) => all.filter((y) => x < y && whole(x, y) && admits('a', x, y) && admits('b', x, y)).map((y) => [x, y] as [Tuple, Tuple])))
    if (people.some((p) => joint.some((g) => g.some((t) => !together(groups(p), g[0] as Tuple, t))))) problems.add(`with every sign of life given, a join both relations hold is missing: ${endLabel}`)
    // per pair of tuples whose keys both sides hold: the two people put them together or both keep them apart. A pair
    // with an end gone on one side is not compared: whether the two hold it together depends on a mapping one side
    // cannot make or verify. What each side can do alone is still checked (its chains above, its debts below).
    const pairs = all.flatMap((x) => all.filter((y) => x < y && whole(x, y)).map((y) => [x, y] as [Tuple, Tuple]))
    if (pairs.some(([x, y]) => together(groups('a'), x, y) !== together(groups('b'), x, y))) problems.add(`with every sign of life given, the two people hold different relationships: ${endLabel}`)
    // the head, on every device, read as the complete list it names: exactly one per relationship, and the one the
    // setup gives. Once every mapping that can be verified arrived (here, with every sign of life given), the pairs
    // proven on both sides are the pairs of a relationship whose keys both hold that a chain or an earlier hit of
    // either side, or the candidates of both, put together; the rule's statement makes the head the tuple of the
    // highest rank among their ends. Where a relationship has none (a key gone on one side leaves it unproven), the
    // head is the one its chain had, as the setup gives it, on every side, also the side that holds all keys.
    const proven = [...people.flatMap((p) => [...chainPairs(p), ...foundPairs(p)]), ...all.flatMap((x) => all.filter((y) => x < y && admits('a', x, y) && admits('b', x, y)).map((y) => [x, y] as [Tuple, Tuple]))]
      .filter(([x, y]) => whole(x, y))
    const headOfSetup = (p: Person) => (g: Tuple[]): Tuple | undefined => {
      if (whole(...g)) return highestOf(setup, g)
      const ends = g.filter((t) => proven.some(([x, y]) => (x === t || y === t) && g.includes(x) && g.includes(y)))
      if (ends.length) return highestOf(setup, ends)
      const chainHeads = begin[p].chains.filter((c) => c.length > 1 && g.includes(c[c.length - 1] as Tuple)).map((c) => c[c.length - 1] as Tuple)
      return chainHeads.length === 1 ? chainHeads[0] : chainHeads.length === 0 ? highestOf(setup, g) : undefined
    }
    for (const p of people) if (!headsAre(r.heads(end.devices[`${p}1`], end.people[p].acknowledged), groups(p), headOfSetup(p))) problems.add(`with every sign of life given, a relationship does not have the head the setup gives it: ${endLabel}`)
    for (const p of people) {
      const owes = [...r.outstanding(end, p), ...end.people[p].dormant, ...end.people[p].lapsed]
      // nothing owed or resting but a mapping the other side cannot verify: an end of it is gone there, or the other
      // side has no ground to verify it on (the same notion as for the book above, `unfulfillable`)
      if (owes.some((x) => !kept(p).includes(x) && (x.split('+') as Tuple[]).every((t) => !goneOn(other(p)).includes(t)))) problems.add(`with every sign of life given and all keys there, a mapping is still owed or rests: ${endLabel}`)
      // and the side that can make its mapping is still held to it: it keeps owing what the other side cannot verify
      if ([...unverifiable(p), ...kept(p)].some((x) => !owes.includes(x))) problems.add(`a mapping the other side cannot verify is no longer owed or resting: ${endLabel}`)
      // resting is not taken for owing: a pair filed as resting must be owed again once a sign of life wakes it
      for (const x of [...end.people[p].dormant, ...end.people[p].lapsed]) {
        // (one a sign of life woke already counts as woken; any other must take one)
        const wake: Event = { wake: x, of: p }, woken = end.people[p].awake.includes(x)
        if (!woken && !r.possible(end, wake)) { problems.add(`a resting mapping cannot be woken: ${endLabel}`); continue }
        if (!r.outstanding(woken ? end : r.apply(end, wake).state, p).includes(x)) problems.add(`a resting mapping is not owed again when a sign of life wakes it: ${endLabel}`)
      }
    }
  }
  for (let i = 0; i < todo.length; i++) {
    const n = todo[i] as Node, k = key(n), path = pathOf(k), schedule = path.map((x) => x.e)
    const upgraded = (p: Person): boolean => schedule.some((e) => 'upgrade' in e && e.upgrade === p)
    // the inputs the schedule says are due here, executed by the walk itself: each person's upgrade until it upgraded,
    // and a sign of life for each debt of the book that rests, within the budget. A refusal is reported at this step.
    const due: Record<Person, Pair[]> = { a: dueWakes('a', path), b: dueWakes('b', path) }
    for (const p of people) {
      if (!upgraded(p) && !r.possible(n.s, { upgrade: p })) problems.add(`the upgrade of ${p} was refused${upgraded(other(p)) ? ` after ${other(p)}'s` : ''}`)
      if (n.used[p].wakes < budget.wakes) for (const x of due[p]) if (!r.possible(n.s, { wake: x, of: p })) problems.add(`a due sign of life was refused: ${p} for ${x}`)
    }
    for (const { e, used } of next(n, due)) {
      if (!r.possible(n.s, e)) continue
      const to = r.apply(n.s, e)
      if (!to.effect) { if ('upgrade' in e || 'wake' in e) problems.add(`a due input had no effect: ${JSON.stringify(e)}`); continue }
      // (judged at the step, before states are folded, as in `walk`)
      for (const x of strayAcks(setup, [{ e, before: n.s, after: to.state }])) problems.add(x.replace(/ \(step 0: /, ' ('))
      const node = { s: to.state, used }, nk = key(node)
      if (!seen.has(nk)) { seen.set(nk, { from: k, by: e, at: todo.length }); todo.push(node) }
    }
    // in every state reached: only a pair that rests can have a sending permitted by a sign of life
    for (const p of people) if (n.s.people[p].awake.some((x) => !n.s.people[p].dormant.includes(x) && !n.s.people[p].lapsed.includes(x))) problems.add('a pair that does not rest has a sending permitted by a sign of life')
    // judged once both people upgraded, by the schedule that reached the state
    if (!people.every(upgraded)) continue
    const settled = restOf(setup, r, n.s), rest = settled.state, label = describe(rest)
    if (!settled.rested) problems.add('the run did not come to rest')
    if (!(label in atRest)) shortest[label] = [...schedule, ...settled.events]
    atRest[label] = (atRest[label] ?? 0) + 1
    const woken = revive(rest, [...path, ...settled.steps]), end = woken.state, endLabel = describe(end)
    if (!(endLabel in revived)) shortest[`revived: ${endLabel}`] = [...schedule, ...settled.events, ...woken.events]
    revived[endLabel] = (revived[endLabel] ?? 0) + 1
    judgeEnd(end, endLabel, [...path, ...settled.steps, ...woken.steps])
  }
  if (Object.keys(revived).length === 0) problems.add('no end was judged')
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
 *  what it was; every mapping it still owed over a pair with an end that left is under way (`late`), on the tuple it
 *  travelled on, and the counterpart can fetch each that it could fetch before; nothing of the counterpart changes, on
 *  its devices or in what is kept for the person. Checked in every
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
    const first = restOf(setup, r, s)
    if (!first.rested) problems.add('the run did not come to rest')
    let cur = first.state
    for (let round = 0; round < 4; round++) {
      let moved = false
      for (const p of people) {
        if (!r.possible(cur, { tick: p })) continue
        const next = restOf(setup, r, apply(cur, { tick: p }).state)
        if (!next.rested) problems.add('the run did not come to rest')
        cur = next.state; moved = true
      }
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
        // what is under way: every mapping the person still owed over a pair with an end that left is under way now, on the
        // tuple it travelled on, and what was under way before stays so; nothing else is. This compares the rule's own
        // bookkeeping before and after the departure (its promise, R15), not the schedule's: which hit caused a debt and
        // on which tuple it travels would have to be re-derived from the rule. The counterpart's view below is the check
        // that does not lean on it.
        const leaves = (x: Pair): boolean => x.split('+').some((t) => want.includes(t))
        // Which mappings: the rule's own list before the departure against its list after (its promise, R15). On which
        // tuple each travels is not taken from the rule: for a pair the setup gives the person (a chain, an earlier hit)
        // the setup names the tuple (`carrierOf`); for any other the script does not say which probe or mapping founded
        // the debt, and the oracle holds only that it is an end of the pair.
        const late = to.state.people[p].late
        const underWay = [...new Set([...Object.keys(n.s.people[p].late), ...r.outstanding(n.s, p).filter(leaves)])].sort()
        if (JSON.stringify(underWay) !== JSON.stringify(Object.keys(late).sort())) problems.add('a departure did not keep under way the mappings the person still owed over a pair with an end that left')
        for (const x of underWay) {
          if (x in n.s.people[p].late) { if (late[x] !== n.s.people[p].late[x]) problems.add('a departure moved a mapping that was under way to another tuple'); continue }
          const on = carrierOf(setup, p, x)
          if (on !== undefined ? late[x] !== on : !(x.split('+') as Tuple[]).includes(late[x] as Tuple)) problems.add('a mapping under way after a departure travels on another tuple than the one its debt was founded on')
        }
        // and as the counterpart sees it: each of those mappings it could fetch before, it can fetch after
        const fetchable = (s: State): string[] => underWay.flatMap((x) => [`${o}1`, `${o}2`].filter((d) => r.possible(s, { fetchMapping: x, on: d as Device })).map((d) => `${x} ${d}`))
        if (fetchable(n.s).some((x) => !fetchable(to.state).includes(x))) problems.add('a departure took from the counterpart a mapping it could fetch before')
      }
      // (judged at the step, before states are folded, as in `walk`)
      for (const x of strayAcks(setup, [{ e, before: n.s, after: to.state }])) problems.add(x.replace(/ \(step 0: /, ' ('))
      const node = { s: to.state, used }, nk = key(node)
      if (!seen.has(nk)) { seen.set(nk, { from: k, by: e }); todo.push(node) }
    }
    for (const p of people) if (r.named(n.s, p).some((t) => n.s.people[p].left.includes(t))) problems.add('a person names a tuple it left')
    // judged by the schedule that reached the state: every tuple opened by both (or carried over), both upgraded where
    // they started carried over, and a departure behind it
    const schedule = scheduleOf(k)
    const opened = (p: Person, t: Tuple): boolean => (setup.begin?.[p].chains.flat().includes(t) ?? false) || schedule.some((e) => 'open' in e && e.open === t && e.on[0] === p)
    const upgraded = (p: Person): boolean => setup.begin === undefined || schedule.some((e) => 'upgrade' in e && e.upgrade === p)
    if (!setup.tuples.every((t) => people.every((p) => opened(p, t))) || !people.every(upgraded) || !schedule.some((e) => 'depart' in e)) continue
    const end = rest(n.s), label = endAfterDeparture(setup, end)
    if (!(label in ends)) shortest[label] = schedule
    ends[label] = (ends[label] ?? 0) + 1
    if (people.some((p) => r.outstanding(end, p).length > 0)) problems.add(`a mapping is still owed at rest: ${label}`)
    for (const p of people) if (r.named(end, p).some((t) => end.people[p].left.includes(t))) problems.add('a person names a tuple it left, at rest')
    // the tuples both still hold: how each groups them
    const both = (t: string): boolean => end.devices.a1.tuples.includes(t) && end.devices.b1.tuples.includes(t)
    const among = (d: 'a1' | 'b1'): string => JSON.stringify(sortedGroups(groupsOf(end.devices[d]).map((g) => g.filter(both))))
    if (among('a1') !== among('b1')) apart[label] = (apart[label] ?? 0) + 1
  }
  const judged = Object.values(ends).reduce((x, y) => x + y, 0)
  if (judged === 0) problems.add('no end was judged')
  return { states: seen.size, judged, ends, problems: [...problems].sort(), first: shortest, apart }
}
