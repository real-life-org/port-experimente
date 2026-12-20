// Traces of the rule in rule.ts: for each case worth pinning, the shortest
// schedule the full walk finds, written out step by step until nothing is
// left to do, with what every device then shows. A trace is data
// (traces/*.json): another implementation of the rule replays the steps and
// compares. `build` recomputes them; the test fails when a file is stale.
import { DEVICES, groupsOf, rule, start, type Device, type Event, type Pair, type Person, type Setup, type Side, type State, type Tuple } from './rule'
import { walk } from './enumerate'

/** `after`: what the device the step acted on (for a sync, the one that received) shows then, and what each person still owes */
export type Step = Event & { effect: boolean, after: { relationships: Tuple[][], stillOwed: Record<Person, Pair[]>, heads?: Tuple[] } }
/** `readOnce`: a probe is read when fetched and never again; `noProvenHead`: only admitted pairs hit */
export type Control = 'readOnce' | 'noProvenHead' | 'noReprobe'
/** `heads` and `closed` (per person: the pairs that rest and the pairs that lapsed) are there for a start carried over or acknowledgements apart */
/** `left` (per person: the tuples of the relationships it departed) is there once someone departed */
export type Shown = { relationships: Record<Device, Tuple[][]>, candidates: Record<Person, Record<Tuple, Tuple[]>>, stillOwed: Record<Person, Pair[]>, heads?: Record<Person, Tuple[]>, closed?: Record<Person, { dormant: Pair[], lapsed: Pair[] }>, left?: Record<Person, Tuple[]> }
export type Trace = {
  name: string
  shows: string
  setup: Setup
  steps: Step[]
  expect: Shown
  /** the same steps under a control run (steps that cannot happen there are left out), where its outcome differs */
  control?: { without: Control, relationships: Record<Device, Tuple[][]> }
}

const shown = (setup: Setup, s: State): Shown => {
  const r = rule(setup)
  return {
    relationships: Object.fromEntries(DEVICES.map((d) => [d, groupsOf(s.devices[d])])) as Shown['relationships'],
    candidates: { a: sorted(s.people.a.candidates), b: sorted(s.people.b.candidates) },
    stillOwed: { a: r.outstanding(s, 'a'), b: r.outstanding(s, 'b') },
    ...(extended(setup) ? {
      heads: { a: r.heads(s.devices.a1, s.people.a.acknowledged), b: r.heads(s.devices.b1, s.people.b.acknowledged) },
      closed: { a: { dormant: s.people.a.dormant, lapsed: s.people.a.lapsed }, b: { dormant: s.people.b.dormant, lapsed: s.people.b.lapsed } },
    } : {}),
    ...(s.people.a.left.length + s.people.b.left.length ? { left: { a: s.people.a.left, b: s.people.b.left } } : {}),
  }
}
const extended = (setup: Setup): boolean => setup.begin !== undefined || setup.ackApart === true
const sorted = <V>(o: Record<string, V>): Record<string, V> => Object.fromEntries(Object.entries(o).sort(([a], [b]) => a.localeCompare(b)))

/** Replay steps from the start. `lenient`: a step that cannot happen is left out (for the control run); otherwise it throws. */
export function replay (setup: Setup, steps: Event[], lenient = false): { state: State, steps: Step[] } {
  const r = rule(setup), done: Step[] = []
  let cur = start(setup)
  for (const raw of steps) {
    const e = Object.fromEntries(Object.entries(raw).filter(([k]) => k !== 'effect' && k !== 'after')) as Event
    if (lenient && !r.possible(cur, e)) continue
    const n = r.apply(cur, e), on = cur = n.state
    const at: Device = 'sync' in e ? e.to : 'on' in e ? e.on : `${'upgrade' in e ? e.upgrade : 'tick' in e ? e.tick : e.of}1`, dev = on.devices[at]
    done.push({ ...e, effect: n.effect, after: { relationships: groupsOf(dev), stillOwed: { a: r.outstanding(on, 'a'), b: r.outstanding(on, 'b') }, ...(extended(setup) ? { heads: r.heads(dev, on.people[at[0] as Person].acknowledged) } : {}) } })
  }
  return { state: cur, steps: done }
}

/** The whole trace of a schedule: its steps, then everything that brings it to rest. */
function traceOf (name: string, shows: string, setup: Setup, schedule: Event[], without?: Control): Trace {
  const r = rule(setup), head = replay(setup, schedule), tail = r.settle(head.state)
  const steps = replay(setup, [...schedule, ...tail.events]).steps
  const t: Trace = { name, shows, setup, steps, expect: shown(setup, tail.state) }
  if (without) {
    const c = { ...setup, [without]: true }, cr = rule(c)
    t.control = { without, relationships: shown(c, cr.settle(replay(c, steps, true).state).state).relationships }
  }
  return t
}

/** two tuples united on one device of each person, its sibling a holds the first only; then a third tuple, opened by that sibling */
const STALE: Event[] = [
  { open: 't1', on: 'a1' }, { open: 't1', on: 'b1' }, { sync: 'a1', to: 'a2' }, { fetchProbe: 't1', on: 'a1' }, { fetchProbe: 't1', on: 'b1' },
  { open: 't2', on: 'a1' }, { open: 't2', on: 'b1' }, { fetchProbe: 't2', on: 'a1' }, { fetchProbe: 't2', on: 'b1' },
  { fetchMapping: 't1+t2', on: 'a1' }, { fetchMapping: 't1+t2', on: 'b1' },
  { open: 't3', on: 'a2' }, { open: 't3', on: 'b1' },
]

export function build (): Trace[] {
  const setup: Setup = { tuples: ['t1', 't2'] }, r = rule(setup)
  const pick: Record<string, Event[]> = {}
  const idle = (s: State, ...ds: Device[]): boolean => ds.every((d) => s.devices[d].tuples.length === 0)
  const lists = (s: State, p: Person, t: Tuple, c: Tuple): boolean => (s.people[p].candidates[t] ?? []).includes(c)
  const take = (k: string, schedule: Event[]): void => { if (!(k in pick)) pick[k] = schedule }

  walk(setup, (schedule, s, label) => {
    const one = label === 'both relations give 1, devices show 1111', two = label === 'both relations give 2, devices show 2222'
    if (one && idle(s, 'a2', 'b2') && lists(s, 'a', 't2', 't1') && lists(s, 'b', 't2', 't1')) take('again', schedule)
    if (one && idle(s, 'a2', 'b2') && lists(s, 'a', 't2', 't1') && lists(s, 'b', 't1', 't2')) take('crossed', schedule)
    if (two && idle(s, 'b2') && s.people.a.candidates.t2?.length === 0 && lists(s, 'b', 't2', 't1') && s.devices.a1.tuples.join() === 't1' && s.devices.a2.tuples.join() === 't2') take('apart', schedule)
    if (one && !('readAgain' in pick)) {
      const c = { ...setup, readOnce: true }, end = rule(c).settle(replay(c, [...schedule, ...r.settle(s).events], true).state).state
      if (DEVICES.every((d) => groupsOf(end.devices[d]).length === 2)) take('readAgain', schedule)
    }
    if (one && !('cannotVerify' in pick)) {
      for (const e of r.events(s, false)) if ('fetchMapping' in e && !r.apply(s, e).effect) { take('cannotVerify', [...schedule, e]); break }
    }
  })

  return [
    traceOf('met-again', 'Two people who share a tuple meet again, one device each. Both proofs cross; one contact.', setup, pick.again as Event[]),
    traceOf('met-again-older-ranks-higher', 'The schedule of met-again with the first tuple ranking above the second: one relationship, and its head is the older tuple, on both sides. The rank is not the order in which the tuples came about.', { ...setup, rank: ['t2', 't1'] }, pick.again as Event[]),
    traceOf('crossed-opening', 'The two people open the two tuples in opposite order (each scans the other at once). Neither probe lists the other tuple where the receiver looks first; the pair is admitted the other way round. One contact.', setup, pick.crossed as Event[]),
    traceOf('two-devices-apart', 'One person opens the second tuple on a device that has not heard of the first. Its relation does not hold the pair; it stays two relationships on both sides, also after everything is synced.', setup, pick.apart as Event[]),
    traceOf('probe-read-again', 'A device fetches a probe before it holds the other tuple; the tuple arrives later by sync. Reading the kept probe again gives the hit. Read once, the two people end with two relationships although both relations hold the pair.', setup, pick.readAgain as Event[], 'readOnce'),
    traceOf('mapping-not-verifiable', 'A mapping reaches a device that cannot verify it. Nothing changes and nothing is acknowledged; the sender keeps owing it until a device that can verify fetches it.', setup, pick.cannotVerify as Event[]),
    // three tuples, written by hand (the full walk covers two)
    traceOf('joined-by-a-third', 'Each person opened its first two tuples on two devices that had not synced, so neither admits that pair. Both then open a third tuple on a device that knows the two. Both admit each of them with the third; the chain of the two pairs makes one relationship of all three.', { tuples: ['t1', 't2', 't3'] }, [
      { open: 't1', on: 'a1' }, { open: 't1', on: 'b1' }, { open: 't2', on: 'a2' }, { open: 't2', on: 'b2' },
      { sync: 'a2', to: 'a1' }, { sync: 'b2', to: 'b1' }, { open: 't3', on: 'a1' }, { open: 't3', on: 'b1' },
    ]),
    traceOf('stale-device', 'A device that knows the first tuple but not that its sibling united it with a second meets the same person again. It lists the first tuple; the other person lists the head of its relationship, the second. No pair is admitted by both. After its sibling\'s sync the device reads the kept probe again: the second tuple is its head now and the proven pair of the first two joins it to its candidate, so it hits. One relationship of all three. Without the proven head the third tuple stays a relationship of its own on every device, although each opening device knew the other person.', { tuples: ['t1', 't2', 't3'] }, STALE, 'noProvenHead'),
    traceOf('stale-device-other-rank', 'The same schedule as stale-device with the first tuple ranking above the second: the head of the other person\'s relationship is then the first tuple, both list it, and the pair is admitted by both. One relationship, with or without the proven head.', { tuples: ['t1', 't2', 't3'], rank: ['t2', 't1', 't3'] }, STALE),
    traceOf('head-changed-before-the-answer', 'As stale-device, with a fourth tuple. The device with the older state hits on the proven head t2 and its person owes the mapping over t2+t3. Before the answer comes back, the sibling unites t2 with a fourth tuple of higher rank and syncs: t2 is no head any more. The answer over t2+t3 is still verified, because the pair is already owed; the hit decided. One relationship of all four on both sides.', { tuples: ['t1', 't2', 't3', 't4'] }, [
      ...STALE, { sync: 'a1', to: 'a2' }, { fetchProbe: 't3', on: 'a2' },
      { open: 't4', on: 'a1' }, { open: 't4', on: 'b1' }, { fetchProbe: 't4', on: 'a1' }, { fetchProbe: 't4', on: 'b1' },
      { fetchMapping: 't2+t4', on: 'a1' }, { fetchMapping: 't2+t4', on: 'b1' }, { sync: 'a1', to: 'a2' },
      { fetchMapping: 't2+t3', on: 'b1' }, { fetchMapping: 't2+t3', on: 'a2' },
    ]),
    traceOf('proven-by-the-acknowledgement', 'Person b opens its tuples in the other order and its second device holds t2 alone, so it lists t2 as the only candidate of t3 before its first device has verified the mapping over t1+t2. Device a2 holds t1 and t2 united and reads the probe on t3: t2 is its head, but the pair t1+t2 is not proven yet, no hit. When b verifies the mapping over t1+t2, the acknowledgement makes the pair proven and a2 reads the kept probe again: person a owes the mapping over t2+t3 from that step on, without a sync or a fetch in between.', { tuples: ['t1', 't2', 't3'] }, [
      { open: 't1', on: 'a1' }, { sync: 'a1', to: 'a2' }, { open: 't2', on: 'a1' },
      { open: 't2', on: 'b1' }, { sync: 'b1', to: 'b2' }, { open: 't1', on: 'b1' },
      { fetchProbe: 't1', on: 'a1' }, { fetchProbe: 't2', on: 'b1' }, { fetchMapping: 't1+t2', on: 'a1' },
      { open: 't3', on: 'a2' }, { open: 't3', on: 'b2' }, { sync: 'a1', to: 'a2' },
      { fetchProbe: 't3', on: 'a2' }, { fetchMapping: 't1+t2', on: 'b1' },
    ]),
    traceOf('settled-by-a-path', 'Three tuples, one device each, all open before anything is read. Person a owes three mappings. Once the pairs t1+t2 and t2+t3 are verified and acknowledged both ways, the mapping over t1+t3 is no longer owed: the other side holds the two tuples in one relationship already.', { tuples: ['t1', 't2', 't3'], single: true }, [
      { open: 't1', on: 'a1' }, { open: 't1', on: 'b1' }, { open: 't2', on: 'a1' }, { open: 't2', on: 'b1' }, { open: 't3', on: 'a1' }, { open: 't3', on: 'b1' },
      { fetchProbe: 't2', on: 'a1' }, { fetchProbe: 't3', on: 'a1' },
      { fetchMapping: 't1+t2', on: 'b1' }, { fetchMapping: 't2+t3', on: 'b1' }, { fetchMapping: 't1+t2', on: 'a1' }, { fetchMapping: 't2+t3', on: 'a1' },
    ]),
    traceOf('fresh-ones-first', 'Two people share a tuple and meet twice more before anything is read. The two fresh tuples are joined first, by the pair of them; only then the mappings that join them to the old tuple arrive. A relationship of two tuples is joined with the old one: one relationship of all three.', { tuples: ['t1', 't2', 't3'], single: true }, [
      { open: 't1', on: 'a1' }, { open: 't1', on: 'b1' }, { fetchProbe: 't1', on: 'a1' }, { fetchProbe: 't1', on: 'b1' },
      { open: 't2', on: 'a1' }, { open: 't2', on: 'b1' }, { open: 't3', on: 'a1' }, { open: 't3', on: 'b1' },
      { fetchProbe: 't3', on: 'a1' }, { fetchProbe: 't3', on: 'b1' },
      { fetchMapping: 't2+t3', on: 'a1' }, { fetchMapping: 't2+t3', on: 'b1' },
    ]),
    ...carriedOver(),
    ...departures(),
  ]
}

/** a chain of two on both sides, the counterpart's probe on the later tuple still kept */
const CHAIN: Side = { chains: [['p', 'x']], candidates: { p: [], x: ['p'] }, kept: ['x'] }
const CLOSED: Event[] = [
  { upgrade: 'a' }, { upgrade: 'b' }, { fetchMapping: 'p+x', on: 'b1' }, { fetchMapping: 'p+x', on: 'a1' },
  { fetchAck: 'p+x', on: 'a1' }, { dropAck: 'p+x', on: 'b1' }, { tick: 'b' },
]
/** all four tuples open and the probes read before any mapping; then the two older and the two newer tuples are united, each pair on both sides */
const GROWN: Event[] = [
  ...(['t1', 't2', 't3', 't4'] as const).flatMap((t): Event[] => [{ open: t, on: 'a1' }, { open: t, on: 'b1' }]),
  ...(['t2', 't4'] as const).flatMap((t): Event[] => [{ fetchProbe: t, on: 'a1' }, { fetchProbe: t, on: 'b1' }]),
  ...(['t1+t2', 't3+t4'] as const).flatMap((p): Event[] => [{ fetchMapping: p, on: 'a1' }, { fetchMapping: p, on: 'b1' }]),
]

/** What an earlier version left behind, a lost acknowledgement, time: written by hand, one device per person. */
function carriedOver (): Trace[] {
  const closed: Setup = { tuples: ['p', 'x'], rank: ['x', 'p'], single: true, ackApart: true, begin: { a: CHAIN, b: CHAIN } }
  const three = (rank: Tuple[]): Setup => ({
    tuples: ['p', 't', 'x'], rank, single: true, ackApart: true,
    begin: {
      a: { chains: [['p', 'x'], ['t']], candidates: { p: [], t: ['p'], x: ['p'] }, kept: ['t', 'x'] },
      b: { chains: [['p', 'x'], ['t']], candidates: { p: [], t: ['x'], x: ['p'] }, kept: ['t', 'x'] },
    },
  })
  const proving: Event[] = [{ upgrade: 'a' }, { upgrade: 'b' }, { fetchMapping: 'p+x', on: 'b1' }, { fetchMapping: 'p+x', on: 'a1' }, { fetchAck: 'p+x', on: 'b1' }, { fetchAck: 'p+x', on: 'a1' }]
  const long: Side = { chains: [['p', 'x', 'y'], ['z']], candidates: { p: [], x: ['p'], y: ['x'], z: ['y'] }, kept: ['z'], found: { 'y+z': 'z' } }
  const apart: Side = { chains: [['p'], ['x']], candidates: { p: [], x: ['p'] }, kept: ['x'] }
  return [
    traceOf('chain-acknowledgement-lost', 'Both people chained x onto p under the earlier version; p ranks higher. After both upgrade, each sends its mapping over the chained pair and each verifies the other\'s. One acknowledgement arrives, the other is lost, and the time passes. Both hold p as the head: to have verified the counterpart\'s mapping is enough for the head. The mapping of the person whose acknowledgement was lost rests.', closed, CLOSED),
    traceOf('chain-acknowledgement-late', 'The schedule of chain-acknowledgement-lost, and then a sign of life: the resting mapping is sent once more, verified again and acknowledged. Nothing rests, nothing is owed, the head is as before.', closed, [...CLOSED, { wake: 'p+x', of: 'b' }, { fetchMapping: 'p+x', on: 'a1' }]),
    traceOf('chain-acknowledged-before-the-answer', 'Both chained p, q and x; p ranks highest, and the head of the chain is x. The probe kept on x names p, so after the upgrade each owes a mapping over p and x, a pair the earlier version did not chain. One person\'s mapping is verified and its acknowledgement arrives before the other\'s mapping does. From that step both name p as the head: the one because it verified the pair, the other because its mapping over two tuples of its relationship was acknowledged.', { tuples: ['p', 'q', 'x'], rank: ['q', 'x', 'p'], single: true, ackApart: true, begin: { a: { chains: [['p', 'q', 'x']], candidates: { p: [], q: ['p'], x: ['p', 'q'] }, kept: ['x'] }, b: { chains: [['p', 'q', 'x']], candidates: { p: [], q: ['p'], x: ['p', 'q'] }, kept: ['x'] } } }, [
      { upgrade: 'a' }, { upgrade: 'b' }, { fetchMapping: 'p+x', on: 'b1' }, { fetchAck: 'p+x', on: 'a1' },
    ]),
    traceOf('heads-apart-until-a-sign-of-life', 'Both chained x onto p; p ranks higher. One person\'s mapping is verified, its acknowledgement is lost, and for both the time passes before the other mapping is fetched. Both mappings rest, and the two name different heads: the one that verified names p, the other still the head of the chain. Nothing more is sent. A sign of life sends the resting mapping of the one that verified once more; from the step that verifies it both name p.', closed, [
      { upgrade: 'a' }, { upgrade: 'b' }, { fetchMapping: 'p+x', on: 'b1' }, { dropAck: 'p+x', on: 'a1' }, { tick: 'a' }, { tick: 'b' }, { wake: 'p+x', of: 'b' },
    ]),
    traceOf('lapsed-on-both-sides', 'Two people hold two tuples apart and each kept the other\'s probe. Each upgrades and has a hit, and for each the time passes before its mapping is fetched: both pairs lapse, with nothing verified anywhere. A sign of life sends one of the mappings once more; it is verified and answered. One relationship on both sides.', { tuples: ['p', 'x'], single: true, ackApart: true, begin: { a: apart, b: apart } }, [
      { upgrade: 'a' }, { tick: 'a' }, { upgrade: 'b' }, { tick: 'b' }, { wake: 'p+x', of: 'a' },
    ]),
    traceOf('lapsed-and-a-new-probe', 'One person upgrades, has a hit on the probe it kept, and its mapping lapses against a counterpart that does not understand it. The counterpart upgrades later and keeps no probe any more, so it has no hit; its upgrade sends its probe once more. That probe has just arrived when it hits: the lapsed pair comes back, without a sign of life and without a new meeting. One relationship on both sides.', { tuples: ['p', 'x'], single: true, ackApart: true, begin: { a: apart, b: { chains: [['p'], ['x']], candidates: { p: [], x: ['p'] } } } }, [
      { upgrade: 'a' }, { fetchMapping: 'p+x', on: 'b1' }, { tick: 'a' }, { upgrade: 'b' },
    ]),
    traceOf('chain-keys-gone-on-one-side', 'Both chained p, x and y; one person has since dropped the keys of p and x. Both opened z and had a hit on y under the earlier version, not yet chained. After the upgrade the pair of y and z is united on both sides. The person without the keys owes nothing over its two old pairs and cannot verify the counterpart\'s mappings over them; those rest when the time passes. One relationship of all four on both sides, and its head is y, the highest of the two tuples a fact stands for, though p and x rank higher.', { tuples: ['p', 'x', 'y', 'z'], rank: ['z', 'y', 'x', 'p'], single: true, ackApart: true, begin: { a: { ...long, gone: ['p', 'x'] }, b: long } }, [
      { upgrade: 'a' }, { upgrade: 'b' }, { fetchMapping: 'p+x', on: 'a1' }, { fetchMapping: 'x+y', on: 'a1' },
      { fetchMapping: 'y+z', on: 'a1' }, { fetchMapping: 'y+z', on: 'b1' }, { fetchAck: 'y+z', on: 'a1' }, { fetchAck: 'y+z', on: 'b1' }, { tick: 'b' },
    ]),
    traceOf('upgraded-after-the-pause', 'Two people hold two tuples apart; each kept the other\'s probe on the later one. One upgrades and has a hit; its mapping reaches a counterpart that does not understand it, and the time passes: the pair lapses. Then the counterpart upgrades, without a new meeting. Its mapping is the first proof over the pair: it is verified, the lapsed pair comes back and is answered. One relationship on both sides.', { tuples: ['p', 'x'], single: true, ackApart: true, begin: { a: apart, b: apart } }, [
      { upgrade: 'a' }, { fetchMapping: 'p+x', on: 'b1' }, { tick: 'a' }, { upgrade: 'b' },
    ]),
    traceOf('proven-head-carried-over', 'Both chained x onto p; x ranks higher. A third tuple t stands apart. One person lists p as its candidate of t; the other\'s kept probe on t names x, the head, as a probe repeated under the earlier version does. No pair of t is admitted by both. The chained pair proves nothing; once its two mappings are verified and acknowledged it is proven, and at the step that brings the acknowledgement the kept probe hits on the head x: one mapping more is owed and the relationships are as before. Then the answer unites all three. Without the proven head t stays apart.', three(['t', 'p', 'x']), proving, 'noProvenHead'),
    traceOf('proven-head-carried-over-other-rank', 'The schedule of proven-head-carried-over with p ranking above x. Once the chained pair has a fact, the head is p: x, which the one probe names, is no head and gives no hit. The other person\'s kept probe names p, its head now, and the proven pair joins it to its candidate x: the hit is on the other side. One relationship of all three.', three(['t', 'x', 'p']), proving, 'noProvenHead'),
    traceOf('two-grown-relationships', 'Four tuples, all open before anything is united. The two older ones are united and the two newer ones, on both sides: two relationships of two tuples each. Then one mapping that joins them is verified, first by one person. One relationship of all four on both sides, the head the tuple of the highest rank.', { tuples: ['t1', 't2', 't3', 't4'], single: true }, [...GROWN, { fetchMapping: 't1+t4', on: 'a1' }, { fetchMapping: 't1+t4', on: 'b1' }]),
    traceOf('crossed-before-the-upgrade', 'Under the earlier version the two people opened two tuples in opposite order; it did not admit the pair, and no probe is kept. Each upgrade sends the probe of the tuple that was opened with a candidate once more. Read by the rule, it hits: one relationship. Without the new probe nothing happens and it stays two relationships on both sides.', { tuples: ['x', 'y'], single: true, begin: { a: { chains: [['x'], ['y']], candidates: { x: [], y: ['x'] } }, b: { chains: [['x'], ['y']], candidates: { x: ['y'], y: [] } } } }, [{ upgrade: 'a' }, { upgrade: 'b' }], 'noReprobe'),
  ]
}

/** A person departs a relationship: written by hand, one device per person (the control run has two). */
function departures (): Trace[] {
  const two: Setup = { tuples: ['t1', 't2'], single: true }, three: Setup = { tuples: ['t1', 't2', 't3'], single: true }
  const chain: Setup = { tuples: ['p', 'x'], rank: ['x', 'p'], single: true, ackApart: true, begin: { a: CHAIN, b: CHAIN } }
  return [
    traceOf('departed-and-met-again', 'Two people share a tuple; one departs the relationship. They meet again. The one that left holds the new tuple alone, a new contact; its probe lists nothing. The other still holds the old tuple and lists it, which nobody there holds any more: no hit on either side. It keeps two relationships, one of them with nobody behind it.', two, [
      { open: 't1', on: 'a1' }, { open: 't1', on: 'b1' }, { fetchProbe: 't1', on: 'a1' }, { fetchProbe: 't1', on: 'b1' },
      { depart: 't1', on: 'a1' }, { open: 't2', on: 'a1' }, { open: 't2', on: 'b1' },
    ]),
    traceOf('departed-with-a-mapping-under-way', 'A person has a hit and owes its mapping over the two tuples, which it still holds apart; before the counterpart fetches the mapping it departs the older tuple. The pair is gone here with everything that named it. The mapping was under way: the counterpart fetches it once, verifies it, unites the two tuples and owes its answer, which nobody will take. When the time has passed its mapping rests. One relationship there, one tuple here.', two, [
      { open: 't1', on: 'a1' }, { open: 't1', on: 'b1' }, { open: 't2', on: 'a1' }, { open: 't2', on: 'b1' }, { fetchProbe: 't2', on: 'a1' },
      { depart: 't1', on: 'a1' }, { fetchMapping: 't1+t2', on: 'b1' }, { tick: 'b' },
    ]),
    traceOf('departed-after-uniting', 'Two tuples united on both sides, every mapping acknowledged. One person departs the relationship: both tuples leave it, and it holds nothing. The counterpart holds what it held. They meet a third time: a new contact for the one that left, a second relationship for the other.', three, [
      { open: 't1', on: 'a1' }, { open: 't1', on: 'b1' }, { open: 't2', on: 'a1' }, { open: 't2', on: 'b1' }, { fetchProbe: 't2', on: 'a1' }, { fetchProbe: 't2', on: 'b1' },
      { fetchMapping: 't1+t2', on: 'b1' }, { fetchMapping: 't1+t2', on: 'a1' },
      { depart: 't2', on: 'a1' }, { open: 't3', on: 'a1' }, { open: 't3', on: 'b1' },
    ]),
    traceOf('departed-before-the-answer-left', 'The counterpart of departed-with-a-mapping-under-way, and the other outcome of that race. A person verifies the counterpart\'s mapping over two tuples, unites them and owes its answer; then it departs the relationship. Its answer had not gone out: it is gone with the departure. The counterpart, which had not united the two, keeps them apart, with its own mapping acknowledged and nothing owed.', { ...two, ackApart: true }, [
      { open: 't1', on: 'a1' }, { open: 't1', on: 'b1' }, { open: 't2', on: 'a1' }, { open: 't2', on: 'b1' }, { fetchProbe: 't2', on: 'a1' },
      { fetchMapping: 't1+t2', on: 'b1' }, { fetchAck: 't1+t2', on: 'a1' }, { depart: 't1', on: 'b1' }, { lose: 't1+t2', of: 'b' },
    ]),
    traceOf('departed-after-the-answer-left', 'The schedule of departed-before-the-answer-left up to the departure; here the answer was under way already. The counterpart fetches it, verifies it and unites the two tuples: one relationship there, with nobody behind it, and nothing owed.', { ...two, ackApart: true }, [
      { open: 't1', on: 'a1' }, { open: 't1', on: 'b1' }, { open: 't2', on: 'a1' }, { open: 't2', on: 'b1' }, { fetchProbe: 't2', on: 'a1' },
      { fetchMapping: 't1+t2', on: 'b1' }, { fetchAck: 't1+t2', on: 'a1' }, { depart: 't1', on: 'b1' }, { fetchMapping: 't1+t2', on: 'a1' },
    ]),
    traceOf('departed-the-tuple-between', 'Three tuples. The counterpart has united the first and the second by this person\'s mapping; this person still holds all three apart and owes two more mappings that would join the third through the second. It departs the second. The counterpart fetches the mapping that was under way and holds all three in one relationship, its own mappings resting once the time has passed; here the first and the third stay two relationships: a join made through a tuple that then left is not made on the side that left it. (A later tuple that each of the two is joined to would join them again.)', three, [
      { open: 't1', on: 'a1' }, { open: 't2', on: 'a1' }, { open: 't3', on: 'a1' }, { open: 't1', on: 'b1' }, { open: 't2', on: 'b1' },
      { fetchProbe: 't2', on: 'a1' }, { fetchMapping: 't1+t2', on: 'b1' }, { open: 't3', on: 'b1' }, { fetchProbe: 't3', on: 'a1' },
      { depart: 't2', on: 'a1' }, { fetchMapping: 't2+t3', on: 'b1' }, { tick: 'b' },
    ]),
    traceOf('departed-a-chain-carried-over', 'Both chained x onto p under the earlier version and both upgraded; each owes its mapping over the chained pair. One person departs the relationship before anything is fetched: the whole chain leaves it. Its mapping was under way and is fetched once; the counterpart verifies it and keeps its chain, with its own mapping owed until the time has passed, then resting.', chain, [
      { upgrade: 'a' }, { upgrade: 'b' }, { depart: 'x', on: 'a1' }, { fetchMapping: 'p+x', on: 'b1' }, { tick: 'b' },
    ]),
    traceOf('departure-undone-by-a-sibling', 'The control run for two devices (`additive`): a departure that is no fact of the person. A device departs the one relationship and forgets its tuple; its sibling, which was away, still holds it, and the next sync brings it back. Syncing that only adds up cannot carry a departure.', { tuples: ['t1'], additive: true }, [
      { open: 't1', on: 'a1' }, { open: 't1', on: 'b1' }, { sync: 'a1', to: 'a2' }, { depart: 't1', on: 'a1' }, { sync: 'a2', to: 'a1' },
    ]),
  ]
}
