// Recognition of one person across several tuples, on several devices: the
// rule as a small model. Nothing here stores, sends or encrypts; a state is
// plain data and `apply` is the whole rule. It is written to be read by
// someone who implements the rule elsewhere, and it is what the traces
// under `traces/` were recorded from (traces.ts) and are checked against
// (tests/wiedererkennung-traces.test.ts).
//
// The words:
//
//   tuple       one pair of keys between two people, opened by one ceremony.
//               A person may hold several tuples with the same counterpart.
//   candidates  fixed when a device opens a tuple: the heads that device
//               held then. They are a fact of the person (both its devices
//               know them from the opening on) and never change.
//   probe       sent on a tuple at its opening: it lists the opener's
//               candidates of that tuple, blinded. Whoever holds a listed
//               tuple can tell.
//   admitted    a pair of tuples is admitted for a person if one was a
//               candidate of the other, either way round.
//   proven      a pair of tuples is proven on a device if the device united
//               it (it verified the counterpart's mapping over it) and the
//               person's own mapping over it was acknowledged.
//   hit         a device reads a probe on a tuple it holds, the probe lists
//               another tuple the device holds, and either the pair is
//               admitted, or the listed tuple is the head of its relationship
//               on this device now and a proven pair joins it directly to a
//               candidate of the probe's tuple (the proven head). A tuple
//               that is no head never hits this second way.
//               A hit unites nothing; the person then owes its mapping.
//   mapping     the proof over a pair of tuples, under the keys of both. A
//               device that holds both tuples and either admits the pair or
//               already owes its own mapping over it verifies it, unites the
//               two, acknowledges, and its person owes its own mapping over
//               the pair. Any other device cannot verify it: no
//               acknowledgement, the sender keeps owing it.
//   relationship  the tuples a device holds, grouped by the pairs it united.
//               The head of a relationship is its tuple of the highest rank.
//               (Not the contact entry an app shows: a relationship can
//               stand behind more than one entry for a while. Entries are
//               not in this model.)
//   rank        the order of the tuples' record anchors. The record anchor
//               of a tuple is the smaller, by the bytes of the did:key
//               string, of its two pair anchors; it has nothing to do with
//               the order in which the tuples came about.
//   sync        a device hands its sibling what it knows: tuples, united
//               pairs, what the person owes, and the probes it fetched.
//
// The rule that is there for several devices: a probe a device fetched is
// kept, and the device reads the probes it holds again whenever what it
// holds grows or a pair becomes proven. It also hands them to its sibling.
// Control runs take this apart: `readOnce` (a probe is read when it is
// fetched and never again, and is not handed on), `noForward` (kept and
// read again by the device that fetched it, but not handed on) and
// `noProvenHead` (only admitted pairs hit).
//
// Two things beyond the four events, both off unless the setup asks:
//
//   carried over   `begin`: the two people start with what an earlier
//               version left them, which chained tuples instead of uniting
//               them. A chain is kept as its tuples joined by legacy pairs:
//               they say which tuples belong together and prove nothing. A
//               tuple whose key is gone stays a member and is never an end
//               of a mapping. A person is `old` until it upgrades: an old
//               person keeps probes and neither reads them nor understands
//               a mapping.
//   apart       `ackApart`: the acknowledgement of a mapping is a delivery
//               of its own, which can be lost. A pair then carries two
//               facts that are no longer one: this side verified the
//               counterpart's mapping over it (`united`), and this side's
//               own mapping over it was acknowledged.
//
// With either, the head of a relationship is its tuple of the highest rank
// among those that are an end of a pair of the relationship this side
// verified or had its own mapping acknowledged for, one fact being enough;
// where no pair of it has either fact, the head is the one the chain had.
// A path that settles a mapping (R8) and a proven head (R10) need both facts.
// A pair counts for the head only where both its tuples are in the relationship.
// Time is one step, `tick`: what a person still owes then stops being sent.
// A sign of life from the counterpart (`wake`) sends it once more, and if the
// time passes again before it is sent, that sending is over. The model keeps
// two lists and treats them alike: a pair the person verified or carried
// over rests (`dormant`), and its keys are kept for it; a pair that only
// ever had a hit rests too (`lapsed`), and nothing is kept for it: it is
// sent again as long as the keys happen to be there. The model drops no key
// over time, so here the two differ in name only. Either comes back when the
// counterpart's mapping over it is verified, and a lapsed one also when a
// probe that has just arrived hits it; a kept probe read again does not. Back
// means owed like any other pair, at once and until the time passes again;
// what a sign of life had permitted before is void then.
//
// A departure (`depart`) is a person's act: it names a relationship on one of
// its devices, and the tuples of that relationship leave the person. Every
// device of the person forgets them, and with them everything that names one
// of them: the probes kept on them, every pair with such an end (united,
// owed, chained, acknowledged, resting, woken), the acknowledgements on their
// way. What a tuple was opened with is history and stays as written: the
// candidates of a tuple that remains may name one that left, and such a name
// gives no hit and no mapping (both need the tuple held). Nothing else of the
// person moves: no other relationship, no head, no other pair. The counterpart
// is told nothing. A mapping the person still owed over a pair with an end
// that left may have been under way already (`late`): it either arrives at the
// counterpart once more, verified like any other and answered to nobody, or it
// never left the person and is gone with the departure (`lose`). Both happen. The tuples that left are a fact of the person (`left`):
// each of its devices applies the departure before it acts, so a device that
// was away cannot bring them back. The control run `additive` takes that
// away: only the device that acted forgets, and a sync adds up as before.

export type Device = 'a1' | 'a2' | 'b1' | 'b2'
export type Person = 'a' | 'b'
export type Tuple = string
/** two tuples, the lower name first, joined by '+' */
export type Pair = string

export const DEVICES: readonly Device[] = ['a1', 'a2', 'b1', 'b2']
export const personOf = (d: Device): Person => d[0] as Person
export const otherPerson = (p: Person): Person => (p === 'a' ? 'b' : 'a')
export const siblingOf = (d: Device): Device => (d[0] + (d[1] === '1' ? '2' : '1')) as Device
export const pairOf = (x: Tuple, y: Tuple): Pair => (x < y ? `${x}+${y}` : `${y}+${x}`)
export const tuplesOf = (p: Pair): [Tuple, Tuple] => p.split('+') as [Tuple, Tuple]

export type DeviceState = {
  /** tuples this device holds */
  tuples: Tuple[]
  /** tuples on which it holds the counterpart's probe */
  probes: Tuple[]
  /** pairs it united */
  united: Pair[]
  /** pairs over which its person owes a mapping, as far as this device knows */
  owed: Pair[]
  /** per owed pair: the tuple its mapping travels on, the one on which the probe or mapping that caused it arrived */
  via: Record<Pair, Tuple>
  /** pairs an earlier version chained: they join their tuples into one relationship and prove nothing */
  legacy: Pair[]
  /** the head each chain of an earlier version had */
  fallback: Tuple[]
  /** tuples whose key is gone: members of their relationship, never the end of a mapping, never a head by a fact */
  gone: Tuple[]
}
export type PersonState = {
  /** tuples the person opened, on whichever device */
  opened: Tuple[]
  /** per opened tuple: the heads its opening device held then */
  candidates: Record<Tuple, Tuple[]>
  /** tuples on which the counterpart's probe waits at the carrier */
  waiting: Tuple[]
  /** pairs whose own mapping the counterpart verified and acknowledged */
  acknowledged: Pair[]
  /** `ackApart`: acknowledgements on their way to this person */
  ackWaiting: Pair[]
  /** pairs whose mapping rests after the time passed: verified or carried over, sent once more at a sign of life */
  dormant: Pair[]
  /** pairs that only had a hit when the time passed: closed, until the counterpart's mapping over them is verified */
  lapsed: Pair[]
  /** dormant pairs a sign of life woke: one more sending */
  awake: Pair[]
  /** pairs an earlier version had a hit on and did not chain */
  found: Pair[]
  /** runs the earlier version: keeps probes, reads none, understands no mapping */
  old: boolean
  /** tuples of the relationships the person departed: held by none of its devices any more */
  left: Tuple[]
  /** own mappings over a pair with an end that left, under way when the person departed, each with the tuple it travels on */
  late: Record<Pair, Tuple>
}
export type State = { devices: Record<Device, DeviceState>, people: Record<Person, PersonState> }

export type Event =
  | { open: Tuple, on: Device }
  | { fetchProbe: Tuple, on: Device }
  | { fetchMapping: Pair, on: Device }
  | { sync: Device, to: Device }
  | { fetchAck: Pair, on: Device }
  | { dropAck: Pair, on: Device }
  | { upgrade: Person }
  | { tick: Person }
  | { wake: Pair, of: Person }
  | { depart: Tuple, on: Device }
  | { lose: Pair, of: Person }

/** What one person starts with (`begin`), on its first device. */
export type Side = {
  /** the relationships the earlier version held, each as it chained them: oldest first, the last its head; a tuple alone is a chain of one */
  chains: Tuple[][]
  /** per tuple: the heads held when it was opened */
  candidates: Record<Tuple, Tuple[]>
  /** tuples whose key is gone */
  gone?: Tuple[]
  /** tuples on which the counterpart's probe is still kept */
  kept?: Tuple[]
  /** pairs the earlier version had a hit on and did not chain, each with the tuple the probe came on */
  found?: Record<Pair, Tuple>
}

export type Setup = {
  /** the tuples, in the order they come about */
  tuples: Tuple[]
  /** the tuples by rank, lowest first (the order of their record anchors); the default is the order they come about */
  rank?: Tuple[]
  /** control run: a probe is read by the device that fetched it, when it fetches it, and never again; it is not handed on */
  readOnce?: boolean
  /** control run: a probe stays with the device that fetched it, which reads it again when what it holds grows */
  noForward?: boolean
  /** one device per person: only a1 and b1 act, nothing is synced */
  single?: boolean
  /** control run: only admitted pairs hit and are verified; a listed tuple that is the head a proven pair joins to a candidate does not */
  noProvenHead?: boolean
  /** the two people start with what an earlier version left them, both `old`; needs `single` */
  begin?: Record<Person, Side>
  /** the acknowledgement of a mapping is a delivery of its own and can be lost */
  ackApart?: boolean
  /** control run: an upgrade sends no new probe */
  noReprobe?: boolean
  /** control run: a departure is no fact of the person; only the device that acted forgets, and a sync adds up */
  additive?: boolean
}

const add = <T>(xs: T[], x: T): T[] => (xs.includes(x) ? xs : [...xs, x].sort())
const union = <T>(xs: T[], ys: T[]): T[] => [...new Set([...xs, ...ys])].sort()
const sameSet = <T>(xs: T[], ys: T[]): boolean => xs.length === ys.length && xs.every((x) => ys.includes(x))
const within = <T>(xs: T[], ys: T[]): boolean => xs.every((x) => ys.includes(x))

const noPerson = (): PersonState => ({ opened: [], candidates: {}, waiting: [], acknowledged: [], ackWaiting: [], dormant: [], lapsed: [], awake: [], found: [], old: false, left: [], late: {} })
export const start = (setup?: Setup): State => {
  const s: State = {
    devices: Object.fromEntries(DEVICES.map((d) => [d, { tuples: [], probes: [], united: [], owed: [], via: {}, legacy: [], fallback: [], gone: [] }])) as unknown as State['devices'],
    people: { a: noPerson(), b: noPerson() },
  }
  for (const p of ['a', 'b'] as const) {
    const side = setup?.begin?.[p]
    if (!side) continue
    const dev = s.devices[`${p}1`], me = s.people[p]
    dev.tuples = side.chains.flat().sort(); dev.probes = [...(side.kept ?? [])].sort(); dev.gone = [...(side.gone ?? [])].sort()
    for (const chain of side.chains) {
      for (let i = 1; i < chain.length; i++) { const pair = pairOf(chain[i - 1] as Tuple, chain[i] as Tuple); dev.legacy = add(dev.legacy, pair); dev.via[pair] = chain[i] as Tuple }
      if (chain.length > 1) dev.fallback = add(dev.fallback, chain[chain.length - 1] as Tuple)
    }
    me.opened = [...dev.tuples]; me.old = true
    for (const t of dev.tuples) me.candidates[t] = [...(side.candidates[t] ?? [])].sort()
    for (const [pair, on] of Object.entries(side.found ?? {})) { me.found = add(me.found, pair); dev.via[pair] = on }
  }
  return s
}
const copy = (s: State): State => JSON.parse(JSON.stringify(s)) as State

/** The relationships of a device: its tuples, grouped by the pairs it united (only pairs whose two tuples it holds count). */
export function relationships (tuples: Tuple[], united: Pair[]): Tuple[][] {
  const group = new Map<Tuple, Tuple>(tuples.map((t) => [t, t]))
  const find = (t: Tuple): Tuple => { const g = group.get(t) as Tuple; return g === t ? t : find(g) }
  for (const p of united) { const [x, y] = tuplesOf(p); if (tuples.includes(x) && tuples.includes(y)) group.set(find(x), find(y)) }
  const out = new Map<Tuple, Tuple[]>()
  for (const t of [...tuples].sort()) out.set(find(t), [...(out.get(find(t)) ?? []), t])
  return [...out.values()].sort((g, h) => (g[0] as Tuple).localeCompare(h[0] as Tuple))
}

/** The relationships of a device, those an earlier version chained included. */
export const groupsOf = (d: DeviceState): Tuple[][] => relationships(d.tuples, union(d.united, d.legacy))

export function rule (setup: Setup) {
  if (setup.tuples.some((t) => t.includes('+') || t === '') || new Set(setup.tuples).size !== setup.tuples.length) throw new Error('tuple names must be distinct, not empty and without "+"')
  const rank = setup.rank ?? setup.tuples
  if (rank.length !== setup.tuples.length || !setup.tuples.every((t) => rank.includes(t))) throw new Error('rank must order exactly the tuples')
  if (setup.begin && !setup.single) throw new Error('a start carried over needs one device per person')
  if (setup.begin && !(['a', 'b'] as const).every((p) => setup.begin?.[p].chains.flat().every((t) => setup.tuples.includes(t)))) throw new Error('a start carried over holds a tuple the setup does not name')
  const forward = !setup.readOnce && !setup.noForward
  const higher = (x: Tuple, y: Tuple): Tuple => (rank.indexOf(x) > rank.indexOf(y) ? x : y)
  /** The head of every relationship of a device: the highest rank among the tuples that are an end of a pair of the
   *  relationship the device verified or its person had acknowledged (`ack`); where none is, the head the chain had.
   *  Without a start carried over every tuple of a relationship of several is such an end. */
  const heads = (d: DeviceState, ack: Pair[] = []): Tuple[] => {
    // a pair of the relationship with a fact: also one that is neither verified here nor chained, when its two tuples are
    // in the relationship already and the own mapping over it was acknowledged. The counterpart verified it there, so it
    // counts the same two tuples. A pair whose tuples are in two relationships gives no head by an acknowledgement.
    const facts = union(d.united, ack)
    return groupsOf(d).map((g) => {
      const ends = g.filter((t) => !d.gone.includes(t) && facts.some((p) => tuplesOf(p).includes(t) && tuplesOf(p).every((u) => g.includes(u))))
      return ends.length ? ends.reduce(higher) : g.find((t) => d.fallback.includes(t)) ?? g.reduce(higher)
    }).sort()
  }

  const admitted = (s: State, p: Person, x: Tuple, y: Tuple): boolean =>
    (s.people[p].candidates[x] ?? []).includes(y) || (s.people[p].candidates[y] ?? []).includes(x)
  /** `named`, read in a probe on `t`, is this device's head now and a proven pair joins it directly to a candidate of `t`.
   *  The key of a tuple that is no head any more opens nothing this way. */
  const provenHead = (s: State, d: Device, t: Tuple, named: Tuple): boolean => {
    if (setup.noProvenHead) return false
    const dev = s.devices[d], ack = s.people[personOf(d)].acknowledged
    return heads(dev, ack).includes(named) && (s.people[personOf(d)].candidates[t] ?? []).some((c) => dev.united.includes(pairOf(c, named)) && ack.includes(pairOf(c, named)))
  }

  /** A resting pair is owed again like any other: it rests no more, and what a sign of life permitted is void. Only a
   *  pair that rests can be awake. */
  const back = (me: PersonState, p: Pair): void => {
    me.lapsed = me.lapsed.filter((x) => x !== p); me.dormant = me.dormant.filter((x) => x !== p); me.awake = me.awake.filter((x) => x !== p)
  }
  /** The person owes its mapping over `p`; it travels on `on` unless the device already knows another tuple for it (one intent per pair). */
  const owe = (dev: DeviceState, p: Pair, on: Tuple): void => { dev.owed = add(dev.owed, p); if (!(p in dev.via)) dev.via[p] = on }

  /** A device reads probes it holds (all of them, or the one on `only`): every hit makes its person owe the mapping. */
  /** `fresh`: the tuple whose probe has just arrived. A hit of a probe that has just arrived brings a lapsed pair back;
   *  reading a kept probe again does not. */
  const read = (s: State, d: Device, only?: Tuple, fresh?: Tuple): void => {
    const me = personOf(d), dev = s.devices[d]
    if (s.people[me].old) return
    for (const t of dev.probes) {
      if ((only !== undefined && t !== only) || dev.gone.includes(t)) continue
      for (const named of s.people[otherPerson(me)].candidates[t] ?? []) {
        if (named !== t && dev.tuples.includes(named) && !dev.gone.includes(named) && (admitted(s, me, t, named) || provenHead(s, d, t, named))) {
          // back for good, until the time passes again: a permission for one sending it had as a resting pair is gone with it
          if (t === fresh && s.people[me].lapsed.includes(pairOf(t, named))) back(s.people[me], pairOf(t, named))
          owe(dev, pairOf(t, named), t)
        }
      }
    }
  }

  const both = (p: Person): [Device, Device] => [`${p}1` as Device, `${p}2` as Device]
  /** Pairs over which the person still owes a mapping: owed, not acknowledged, and not already settled by a path. A pair is
   *  settled by a path when its two tuples are joined by pairs each of which the person verified (united) and had its own
   *  mapping acknowledged for: the counterpart then holds the two tuples in one relationship already. */
  const outstanding = (s: State, p: Person): Pair[] => {
    const [d1, d2] = both(p), me = s.people[p], ack = me.acknowledged
    const proven = union(s.devices[d1].united, s.devices[d2].united).filter((x) => ack.includes(x))
    const joined = relationships(setup.tuples, proven)
    const closed = (x: Pair): boolean => (me.lapsed.includes(x) || me.dormant.includes(x)) && !me.awake.includes(x)
    return union(s.devices[d1].owed, s.devices[d2].owed).filter((x) => !ack.includes(x) && !closed(x) && !joined.some((g) => tuplesOf(x).every((t) => g.includes(t))))
  }
  /** the tuple a person's mapping over `x` travels on */
  const travelsOn = (s: State, p: Person, x: Pair): Tuple => { const [d1, d2] = both(p); return [s.devices[d1].via[x], s.devices[d2].via[x]].filter((t): t is Tuple => t !== undefined).sort()[0] as Tuple }

  /** Whether the event can happen in `s`. A mapping can be fetched by any device that holds the tuple it travels on; whether it then has an effect is `apply`'s. */
  function possible (s: State, e: Event): boolean {
    if (setup.single && ('sync' in e || ('on' in e && (e.on === 'a2' || e.on === 'b2')))) return false
    if ('upgrade' in e) return s.people[e.upgrade].old
    if ('tick' in e) return outstanding(s, e.tick).length > 0
    // with two devices per person a departure is in the model only as the control run: what it means on a sibling that
    // groups the tuples differently is not decided here
    if ('lose' in e) return e.lose in s.people[e.of].late
    if ('depart' in e) return (setup.single === true || setup.additive === true) && !s.people[personOf(e.on)].old && s.devices[e.on].tuples.includes(e.depart)
    if ('wake' in e) return (s.people[e.of].dormant.includes(e.wake) || s.people[e.of].lapsed.includes(e.wake)) && !s.people[e.of].awake.includes(e.wake)
    if ('fetchAck' in e) return s.people[personOf(e.on)].ackWaiting.includes(e.fetchAck)
    if ('dropAck' in e) return s.people[personOf(e.on)].ackWaiting.includes(e.dropAck)
    if ('open' in e) {
      const me = personOf(e.on), i = setup.tuples.indexOf(e.open)
      if (i < 0 || s.people[me].opened.includes(e.open)) return false
      // a tuple comes about only after the one before it: someone has opened that one
      return i === 0 || s.people.a.opened.includes(setup.tuples[i - 1] as Tuple) || s.people.b.opened.includes(setup.tuples[i - 1] as Tuple)
    }
    if ('fetchProbe' in e) return s.people[personOf(e.on)].waiting.includes(e.fetchProbe) && s.devices[e.on].tuples.includes(e.fetchProbe)
    if ('fetchMapping' in e) {
      const sender = otherPerson(personOf(e.on))
      // also one the sender no longer owes: it was under way when the sender departed an end of it
      if (e.fetchMapping in s.people[sender].late) return s.devices[e.on].tuples.includes(s.people[sender].late[e.fetchMapping] as Tuple)
      return outstanding(s, sender).includes(e.fetchMapping) && s.devices[e.on].tuples.includes(travelsOn(s, sender, e.fetchMapping))
    }
    if (e.to !== siblingOf(e.sync)) return false
    const from = s.devices[e.sync], to = s.devices[e.to]
    return !within(from.tuples, to.tuples) || !within(from.united, to.united) || !within(from.owed, to.owed) || (forward && !within(from.probes, to.probes))
  }

  /** The state after the event, and whether the event changed anything. */
  function apply (s: State, e: Event): { state: State, effect: boolean } {
    if (!possible(s, e)) throw new Error(`not possible here: ${JSON.stringify(e)}`)
    const n = copy(s)
    if ('open' in e) {
      const me = personOf(e.on), dev = n.devices[e.on]
      n.people[me].candidates[e.open] = heads(dev, n.people[me].acknowledged)
      n.people[me].opened = add(n.people[me].opened, e.open)
      dev.tuples = add(dev.tuples, e.open)
      // its probe leaves for the counterpart; one for a tuple the counterpart left waits for nobody
      if (!n.people[otherPerson(me)].left.includes(e.open)) n.people[otherPerson(me)].waiting = add(n.people[otherPerson(me)].waiting, e.open)
      if (!setup.readOnce) read(n, e.on)
      return { state: n, effect: true }
    }
    if ('fetchProbe' in e) {
      const me = personOf(e.on), dev = n.devices[e.on]
      n.people[me].waiting = n.people[me].waiting.filter((t) => t !== e.fetchProbe)
      dev.probes = add(dev.probes, e.fetchProbe)
      read(n, e.on, setup.readOnce ? e.fetchProbe : undefined, e.fetchProbe)
      return { state: n, effect: true }
    }
    if ('depart' in e) {
      const me = personOf(e.on), mine = n.people[me]
      const gone = groupsOf(s.devices[e.on]).find((g) => g.includes(e.depart)) as Tuple[]
      const ends = (p: Pair): boolean => tuplesOf(p).some((t) => gone.includes(t))
      // what the person still owed over a pair with such an end may be on its way already: it can arrive once more
      for (const p of outstanding(s, me)) if (ends(p)) mine.late[p] = travelsOn(s, me, p)
      mine.left = union(mine.left, gone)
      for (const d of setup.additive ? [e.on] : both(me)) {
        const dev = n.devices[d]
        dev.tuples = dev.tuples.filter((t) => !gone.includes(t)); dev.probes = dev.probes.filter((t) => !gone.includes(t))
        dev.gone = dev.gone.filter((t) => !gone.includes(t)); dev.fallback = dev.fallback.filter((t) => !gone.includes(t))
        dev.united = dev.united.filter((p) => !ends(p)); dev.owed = dev.owed.filter((p) => !ends(p)); dev.legacy = dev.legacy.filter((p) => !ends(p))
        dev.via = Object.fromEntries(Object.entries(dev.via).filter(([p]) => !ends(p)))
      }
      mine.waiting = mine.waiting.filter((t) => !gone.includes(t))
      for (const k of ['acknowledged', 'ackWaiting', 'dormant', 'lapsed', 'awake', 'found'] as const) mine[k] = mine[k].filter((p) => !ends(p))
      return { state: n, effect: true }
    }
    if ('lose' in e) { delete n.people[e.of].late[e.lose]; return { state: n, effect: true } }
    if ('fetchMapping' in e && e.fetchMapping in s.people[otherPerson(personOf(e.on))].late) {
      // a mapping of a person that has left an end of the pair: delivered once, verified like any other, answered to nobody
      const me = personOf(e.on), dev = n.devices[e.on], [x, y] = tuplesOf(e.fetchMapping), sender = n.people[otherPerson(me)]
      const on = sender.late[e.fetchMapping] as Tuple
      delete sender.late[e.fetchMapping]
      const owedHere = !setup.noProvenHead && dev.owed.includes(e.fetchMapping)
      if (n.people[me].old || !dev.tuples.includes(x) || !dev.tuples.includes(y) || dev.gone.includes(x) || dev.gone.includes(y) || !(admitted(s, me, x, y) || owedHere)) return { state: n, effect: true }
      dev.united = add(dev.united, e.fetchMapping)
      owe(dev, e.fetchMapping, on)
      back(n.people[me], e.fetchMapping)
      if (!setup.noProvenHead && !setup.readOnce) read(n, e.on)
      return { state: n, effect: true }
    }
    if ('fetchMapping' in e) {
      const me = personOf(e.on), dev = n.devices[e.on], [x, y] = tuplesOf(e.fetchMapping), sender = n.people[otherPerson(me)]
      // a mapping a sign of life woke is sent once: this was the sending, whatever comes of it
      const woken = sender.awake.includes(e.fetchMapping)
      sender.awake = sender.awake.filter((p) => p !== e.fetchMapping)
      // cannot verify: its person runs the earlier version, it does not hold both tuples, the key of one is gone, or its
      // person does not admit the pair. No acknowledgement, nothing changes.
      // a pair it already owes: the hit decided, and stands also if the head changed since
      const owedHere = !setup.noProvenHead && dev.owed.includes(e.fetchMapping)
      if (n.people[me].old || !dev.tuples.includes(x) || !dev.tuples.includes(y) || dev.gone.includes(x) || dev.gone.includes(y) || !(admitted(s, me, x, y) || owedHere)) return woken ? { state: n, effect: true } : { state: s, effect: false }
      dev.united = add(dev.united, e.fetchMapping)
      owe(dev, e.fetchMapping, travelsOn(s, otherPerson(me), e.fetchMapping))   // the answer travels on the tuple the mapping came on
      back(n.people[me], e.fetchMapping)   // the counterpart's proof brings a resting pair back, lapsed or dormant: its own mapping is owed again at once
      if (setup.ackApart) sender.ackWaiting = add(sender.ackWaiting, e.fetchMapping)
      else { sender.acknowledged = add(sender.acknowledged, e.fetchMapping); back(sender, e.fetchMapping) }   // as a fetched acknowledgement does: the fact is taken, the pair rests no more
      // a pair became proven or a head changed: a kept probe may hit now. On this device, which verified, and on the
      // counterpart's, whose acknowledgement just arrived (the model keeps it per person, so both its devices read again).
      if (!setup.noProvenHead && !setup.readOnce) for (const d of [e.on, ...both(otherPerson(me))]) read(n, d)
      // a mapping sent again while its acknowledgement is still on the way changes nothing
      return { state: n, effect: !setup.ackApart || JSON.stringify(n) !== JSON.stringify(s) }
    }
    if ('fetchAck' in e || 'dropAck' in e) {
      const me = n.people[personOf(e.on)], p = 'fetchAck' in e ? e.fetchAck : e.dropAck
      me.ackWaiting = me.ackWaiting.filter((x) => x !== p)
      if ('dropAck' in e) return { state: n, effect: true }
      // also after the time passed: the fact is taken, nothing is sent again
      me.acknowledged = add(me.acknowledged, p); back(me, p)
      if (!setup.noProvenHead && !setup.readOnce) for (const d of both(personOf(e.on))) read(n, d)   // a pair became proven, or a head changed
      return { state: n, effect: true }
    }
    if ('upgrade' in e) {
      const me = n.people[e.upgrade], other = n.people[otherPerson(e.upgrade)]
      me.old = false
      for (const d of both(e.upgrade)) {
        const dev = n.devices[d]
        // a chained pair is owed as a mapping where both keys are there; a hit of the earlier version on a pair it did not chain is owed too
        for (const p of [...dev.legacy, ...(d.endsWith('1') ? me.found : [])]) if (tuplesOf(p).every((t) => dev.tuples.includes(t) && !dev.gone.includes(t))) owe(dev, p, dev.via[p] as Tuple)
        // a head without a kept probe of the counterpart, opened with candidates: its probe goes out once more
        if (!setup.noReprobe) for (const h of heads(dev, me.acknowledged)) if (!dev.gone.includes(h) && !dev.probes.includes(h) && (me.candidates[h] ?? []).length && !other.left.includes(h)) other.waiting = add(other.waiting, h)
        if (!setup.readOnce) read(n, d)
      }
      return { state: n, effect: true }
    }
    if ('tick' in e) {
      const me = n.people[e.tick], [d1, d2] = both(e.tick)
      const stands = (p: Pair): boolean => [d1, d2].some((d) => n.devices[d].united.includes(p) || n.devices[d].legacy.includes(p))
      for (const p of outstanding(s, e.tick)) {
        // a mapping a sign of life woke and that was not sent in time: that one sending is over, the pair rests again
        me.awake = me.awake.filter((x) => x !== p)
        if (me.dormant.includes(p) || me.lapsed.includes(p)) continue
        if (stands(p)) me.dormant = add(me.dormant, p)
        else me.lapsed = add(me.lapsed, p)
      }
      return { state: n, effect: true }
    }
    if ('wake' in e) { n.people[e.of].awake = add(n.people[e.of].awake, e.wake); return { state: n, effect: true } }
    const from = n.devices[e.sync], to = n.devices[e.to]
    to.legacy = union(to.legacy, from.legacy); to.fallback = union(to.fallback, from.fallback); to.gone = union(to.gone, from.gone)
    to.tuples = union(to.tuples, from.tuples); to.united = union(to.united, from.united); to.owed = union(to.owed, from.owed)
    to.via = { ...from.via, ...to.via }
    if (forward) to.probes = union(to.probes, from.probes)
    if (!setup.readOnce) read(n, e.to)
    return { state: n, effect: true }
  }

  /** Every event possible in `s`. `openings`: the ceremonies too; without them, what is left to do once every tuple is open. */
  function * events (s: State, openings: boolean): Generator<Event> {
    for (const d of DEVICES) {
      const me = personOf(d)
      if (openings) for (const t of setup.tuples) if (possible(s, { open: t, on: d })) yield { open: t, on: d }
      for (const t of setup.tuples) if (possible(s, { fetchProbe: t, on: d })) yield { fetchProbe: t, on: d }
      for (const p of [...outstanding(s, otherPerson(me)), ...Object.keys(s.people[otherPerson(me)].late).sort()]) if (possible(s, { fetchMapping: p, on: d })) yield { fetchMapping: p, on: d }
      if (possible(s, { sync: d, to: siblingOf(d) })) yield { sync: d, to: siblingOf(d) }
      if (d.endsWith('1')) for (const p of s.people[me].ackWaiting) yield { fetchAck: p, on: d }
    }
  }

  /** The events that bring `s` to rest: everything synced, fetched and sent, in a fixed order. */
  function settle (s: State): { state: State, events: Event[] } {
    const done: Event[] = []
    let cur = s
    for (;;) {
      let moved = false
      for (const e of events(cur, false)) {
        const r = apply(cur, e)
        if (!r.effect) continue
        cur = r.state; done.push(e); moved = true; break
      }
      if (!moved) return { state: cur, events: done }
    }
  }

  /** What the two candidate relations give: the tuples grouped by the pairs both people admit. At rest every device shows
   *  at least these joins. A proven head adds joins that depend on the order things happened in; they are no function of
   *  the candidates, so the walk checks them as agreement of the two people and the traces pin the cases. */
  const expected = (s: State): Tuple[][] => {
    const joint: Pair[] = []
    for (const x of setup.tuples) for (const y of setup.tuples) if (x < y && admitted(s, 'a', x, y) && admitted(s, 'b', x, y)) joint.push(pairOf(x, y))
    return relationships(setup.tuples, joint)
  }
  const allOpen = (s: State): boolean => sameSet(s.people.a.opened, setup.tuples) && sameSet(s.people.b.opened, setup.tuples)

  /** Every tuple a person's devices and its lists still name, apart from what its tuples were opened with (history)
   *  and what it left: after a departure none of them is a tuple that left. */
  const named = (s: State, p: Person): Tuple[] => {
    const me = s.people[p], out = new Set<Tuple>()
    for (const d of both(p)) {
      const dev = s.devices[d]
      for (const t of [...dev.tuples, ...dev.probes, ...dev.gone, ...dev.fallback, ...Object.values(dev.via)]) out.add(t)
      for (const x of [...dev.united, ...dev.owed, ...dev.legacy, ...Object.keys(dev.via)]) for (const t of tuplesOf(x)) out.add(t)
    }
    for (const t of me.waiting) out.add(t)
    for (const x of [...me.acknowledged, ...me.ackWaiting, ...me.dormant, ...me.lapsed, ...me.awake, ...me.found]) for (const t of tuplesOf(x)) out.add(t)
    return [...out].sort()
  }

  return { possible, apply, events, settle, expected, outstanding, travelsOn, allOpen, heads, admitted, named }
}
