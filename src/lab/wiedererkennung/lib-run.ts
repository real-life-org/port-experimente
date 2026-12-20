// @ts-nocheck
// The traces of the rule (traces/*.json), run against the published
// library instead of the model: what the library does with the same steps.
// A measurement, pinned in lib-run.expected.json; it says where the
// library stands against the rule, not what is right.
//
// The library has one device per holder, so only traces in which each
// person acts on one device can run; the others are reported as not
// runnable. How a step of a trace is done with the library:
//
//   open t on X       with `encounter-scan`: the first opening of t is a
//                     scan of the card the other person shows; the second
//                     is the bundle handed over and the encounter accepted.
//                     With `shared-connect` (the ceremony the app uses):
//                     the other person shows a link, X proposes, the other
//                     accepts, both issue; every document is carried at once
//                     but X's receipt of the other's issue, so X's tuple
//                     opens and the other's does not. The second opening is
//                     that receipt handed to the other, whose tuple opens
//                     then (../tuple-opening/OPENING.md, O6).
//   fetchProbe t on X X is handed the counterpart's continuity probe on t.
//   fetchMapping on X X is handed a continuity mapping of the counterpart.
//   sync              skipped (to a device that never acts).
//
// Probes and mappings are held back until a step asks for them (a mapping by
// the pair it is over, read from its sender's state; one over another pair
// stays held); every
// other document (acknowledgements, credentials, stars, profiles) is
// delivered at once, because the rule says nothing about them. A step that
// hands over a probe or a mapping counts as followed only if the library
// takes the document where the trace says it has an effect. After every
// step the contacts each person holds are compared with what the rule gives
// at that step, so a mapping that takes effect later than its step shows.
// Type
// checking is off: the library's results are read loosely here.
import { seedKeys, createHolder } from 'rltp-wiedererkennung'
import { InMemoryStore } from 'rltp-wiedererkennung/testing'
import { otherPerson, pairOf, relationships as groups, rule, start, type Device, type Event, type Person } from './rule'
import type { Trace } from './traces'

const PROBE = 'https://real-life.org/trust-tasks/spec/continuity-probe/0.1'
const MAPPING = 'https://real-life.org/trust-tasks/spec/continuity-mapping/0.1'
const BUNDLE = 'https://real-life.org/trust-tasks/spec/encounter-bundle/0.1'

/** What a person holds: its relationships as the tuples of each, the head of each in the same order, and the pairs it
 *  still owes a mapping over (a pair as the rule writes it, its two names joined by "+", which no name holds). Lists,
 *  not joined text: a name may hold a space. A tuple the run cannot name yet (nothing arrived on it) is "?". */
export type Holds = { relationships: string[][], heads: string[], owed: string[] }
/** `afterStep`: per step that is not a sync, the contacts each person holds then, as "a/b", in the library and by the rule;
 *  `differsAt`: the steps (counted from 1) after which the two differ.
 *  `holds`: the same per person in full, library and rule, after every step, a sync included. `holdsDifferAt`: the steps after which relationships, heads or
 *  owed pairs differ for either person. The run has one rank, the trace's: the holders' random values are drawn so that
 *  the record anchors of the tuples the library makes stand in that order (`draw`: which drawing did), and the rule's
 *  candidates, heads and owed pairs all come from the trace replayed under it. */
export type LibRun = {
  runnable: boolean, why?: string, draw?: number, notFollowed: string[], afterStep: Array<{ step: number, library: string, rule: string }>, differsAt: number[],
  holds: Array<{ step: number, library: Record<Person, Holds>, rule: Record<Person, Holds> }>, holdsDifferAt: number[],
  /** the same once everything still held was delivered and a round found nothing waiting any more (null where the
   *  rounds of delivery ran out before that: the run is not at rest); `sameAtRest`: whether the two agree there */
  atRest: { library: Record<Person, Holds>, rule: Record<Person, Holds> } | null, sameAtRest: boolean,
  contacts: { a: number, b: number }, expected: { a: number, b: number }, asExpected: boolean,
}

export type Ceremony = 'encounter-scan' | 'shared-connect'
const RELAYS = [{ kind: 'tsp-mediator', address: 'did:web:mediator.example' }]

/** The trace against the library, with the holders' random values drawn so that the tuples it makes rank as the trace
 *  says (R9: by their record anchors). The drawings are tried in a fixed order; the first that gives the rank is the run. */
export async function runOnLibrary (t: Trace, ceremony: Ceremony = 'shared-connect', rounds = 12): Promise<LibRun> {
  // the rank of the tuples the trace opens on both sides: only those get anchors
  const wanted = ranked(t)
  // nothing is replayed where the run cannot take the trace
  if (unsupported(t) !== undefined) return (await runOnce(t, ceremony, 1, rounds)).run
  for (let draw = 1; draw <= 200; draw++) {
    const r = await runOnce(t, ceremony, draw, rounds)
    if (!r.run.runnable) return r.run
    // a tuple the trace opens and the library did not: no rank to meet; the run says so and stands as it is
    const missing = wanted.filter((x) => !r.rank.includes(x))
    if (missing.length) return { ...r.run, draw, notFollowed: [...r.run.notFollowed, ...missing.map((x) => `tuple ${x}: opened on both sides in the trace, not in the library`)], asExpected: false }
    if (r.rank.length === wanted.length && r.rank.every((x, i) => x === wanted[i])) return { ...r.run, draw }
  }
  throw new Error(`no drawing gave the rank ${JSON.stringify(wanted)} for ${t.name}`)
}

type Kind = Event extends infer E ? (E extends unknown ? Exclude<keyof E, 'on' | 'to' | 'of'> : never) : never
/** How this run takes each kind of event the rule knows; `false`: it has no such step. A kind the rule gains must be
 *  entered here before this file compiles. */
const TAKES: Record<Kind, string | false> = {
  open: 'the person runs its side of the ceremony',
  fetchProbe: 'the probe waiting on the tuple is handed to the person',
  fetchMapping: 'the mapping waiting on the tuple it travels on is handed to the person',
  sync: 'nothing to hand over with one device per holder; what the library holds is compared',
  fetchAck: false,   // an acknowledgement is not held back apart from its mapping here
  dropAck: false,
  upgrade: false,   // both holders run one version of the library
  tick: false,   // no clock is moved
  wake: false,
  depart: false,   // the rule's departure (R15) is not in the published library
  lose: false,
}
const kindOf = (e: Event): Kind => (Object.keys(TAKES) as Kind[]).find((k) => k in e) as Kind
/** the device each person acts on (a sync is no act of the person); the first one where it acts on two */
function actingOn (t: Trace): Record<Person, Device> {
  const acting = { a: new Set<Device>(), b: new Set<Device>() }
  for (const s of t.steps) if (!('sync' in s) && 'on' in s) acting[s.on[0] as Person].add(s.on)
  return { a: [...acting.a][0] ?? 'a1', b: [...acting.b][0] ?? 'b1' }
}

/** The tuples whose rank a drawing has to meet, in that rank: those the trace opens on both sides. Only they get anchors
 *  in the library; a tuple the setup names and nobody opens, or one side opens alone, has no rank to meet. */
function ranked (t: Trace): string[] {
  const opens = (p: string): string[] => t.steps.flatMap((s) => ('open' in s && s.on[0] === p ? [s.open] : []))
  return (t.setup.rank ?? t.setup.tuples).filter((x) => opens('a').includes(x) && opens('b').includes(x))
}

/** Why a trace cannot run against the library, or undefined. Decided before anything is replayed, from the setup and
 *  from every step the trace takes: the same setup allows schedules this run can take and schedules it cannot. */
export function unsupported (t: Trace): string | undefined {
  // this run opens every tuple by a ceremony and hands over whole deliveries
  if (t.setup.begin || t.setup.ackApart) return 'the trace starts with what an earlier version left or delivers acknowledgements apart; this run has no such step'
  const at = t.steps.findIndex((s) => TAKES[kindOf(s)] === false)
  if (at >= 0) return `step ${at + 1} is a ${kindOf(t.steps[at] as Event)}; this run has no such step`
  const devices = { a: new Set<string>(), b: new Set<string>() }
  for (const s of t.steps) if (!('sync' in s) && 'on' in s) devices[s.on[0] as Person].add(s.on)
  if (devices.a.size > 1 || devices.b.size > 1) return 'a person acts on two devices; the library has one device per holder'
  // measured once by hand (RECOGNITION.md), not pinned: it would take minutes of every test run
  // the cost is in the tuples that must come out in the trace's rank: those both people open, not those the setup names
  if (ranked(t).length > 3) return 'four tuples: a drawing under which the tuples the library makes rank as the trace says comes up once in 24, and each try runs the whole trace'
  return undefined
}

async function runOnce (t: Trace, ceremony: Ceremony, draw: number, rounds: number): Promise<{ run: LibRun, rank: string[] }> {
  const device = actingOn(t), expected = { a: t.expect.relationships[device.a].length, b: t.expect.relationships[device.b].length }
  const why = unsupported(t)
  if (why !== undefined) return { rank: [], run: { runnable: false, why, notFollowed: [], afterStep: [], differsAt: [], holds: [], holdsDifferAt: [], atRest: null, sameAtRest: false, contacts: { a: 0, b: 0 }, expected, asExpected: false } }
  // the rule beside the library, step by step
  const model = rule(t.setup)
  let byRule = start()
  const afterStep: LibRun['afterStep'] = [], differsAt: number[] = []
  const ruleShows = (): string => `${groups(byRule.devices[device.a].tuples, byRule.devices[device.a].united).length}/${groups(byRule.devices[device.b].tuples, byRule.devices[device.b].united).length}`

  let clock = Date.parse('2026-10-15T09:00:00Z'), acts = 0
  const now = (): number => (clock += 10_000)
  const at = (extra = {}) => ({ when: now(), actId: 'run-' + (++acts), ...extra })
  // every random value of a holder from a fixed generator, so that a drawing makes the same anchors every time
  const drawn = (seed: number) => {
    let x = (seed * 2654435761) >>> 0
    const next = (): number => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x & 0xff }
    const bytes = (_purpose: string, n: number): Uint8Array => Uint8Array.from({ length: n }, next)
    const id = (): string => { const b = bytes('', 16); b[6] = ((b[6] as number) & 0x0f) | 0x40; b[8] = ((b[8] as number) & 0x3f) | 0x80; const h = [...b].map((v) => v.toString(16).padStart(2, '0')).join(''); return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}` }
    return { bytes, id }
  }
  const make = async (fill: number) => { const store = new InMemoryStore(); return { h: await createHolder({ store, keys: seedKeys(new Uint8Array(64).fill(fill)), entropy: drawn(fill) }, { modules: [], invariants: true }), store } }
  const P = { a: await make(draw * 2 - 1), b: await make(draw * 2) }
  const other = (p) => (p === 'a' ? 'b' : 'a')
  /** held back: probes and mappings, with the person they are for and the tuple they travel on; bundles by tuple */
  const held: Array<{ to: string, type: string, tuple: string | null, pair: string | null, envelope: unknown }> = []
  /** the address a document goes to (one per tuple and side) → the trace's tuple */
  const tupleOf = new Map<string, string>()
  const addressOf = (o: any): string => String(o.envelope?.rkid)
  let opening: string | null = null
  const tuplesOf = async (p: string): Promise<any[]> => Object.values((await P[p].h.snapshot()).state.relationships).flatMap((r: any) => r.tuples)
  /** The pair a mapping is over, read from the sender's state when it is sent: the tuple that issued it, and the
   *  tuple its body names as prior (the sender's anchor there, which the receiver holds as the counterpart's). */
  async function pairIn (from: string, o: any): Promise<string | null> {
    const issued = (await tuplesOf(from)).find((x) => x.continuityOut.sent.includes(o.digest))
    const prior = issued && (await tuplesOf(other(from))).find((x) => x.counterpartAnchor === issued.continuityOut.body?.prior)
    const next = issued && tupleOf.get(String(issued.rkid)), before = prior && tupleOf.get(String(prior.rkid))
    return next && before ? pairOf(before, next) : null
  }

  const nameOf = (t: any): string => tupleOf.get(String(t.rkid)) ?? '?'
  const byName = (xs: string[]): string[] => [...xs].sort()
  /** the record anchor of a tuple as the library made it: the smaller of its two pair anchors, each read where it is the counterpart's */
  async function recordAnchors (): Promise<Map<string, string>> {
    const seen = new Map<string, string[]>()
    for (const p of ['a', 'b']) for (const t of await tuplesOf(p)) seen.set(nameOf(t), [...(seen.get(nameOf(t)) ?? []), String(t.counterpartAnchor)])
    return new Map([...seen].filter(([, v]) => v.length === 2).map(([k, v]) => [k, v.sort()[0] as string]))
  }
  /** what the library holds for a person: its relationships with their tuples and active head, and the pairs a mapping is owed or stands over */
  async function libraryHolds (p: string): Promise<Holds> {
    const st = (await P[p].h.snapshot()).state as any
    const rels = (Object.values(st.relationships) as any[]).filter((r) => r.tuples.length > 0)
      .map((r) => ({ tuples: byName(r.tuples.map(nameOf)), head: nameOf(r.tuples.find((t: any) => t.ownPairLabel === r.activeHead) ?? {}) }))
      .sort((g, h) => String(g.tuples[0]).localeCompare(String(h.tuples[0])))
    const all = rels.length ? (Object.values(st.relationships) as any[]).flatMap((r) => r.tuples) : []
    const owed = new Set<string>()
    for (const d of Object.values(st.duties) as any[]) {
      if (d.kind !== 'continuity' || d.step !== 'mapping') continue
      const t = all.find((x) => x.ownPairLabel === d.tuple), o = t?.continuityOut
      const prior = all.find((x) => x.ownPairLabel === (o?.due?.prior ?? o?.chosen ?? o?.reported))
      if (t && prior) owed.add(pairOf(nameOf(t), nameOf(prior)))
    }
    return { relationships: rels.map((r) => r.tuples), heads: rels.map((r) => r.head), owed: byName([...owed]) }
  }
  /** what the rule gives for a person at this step: its relationships, the heads the rule names for them (R9) and what it still owes */
  function ruleHolds (p: Person): Holds {
    const dev = byRule.devices[device[p]], rels = groups(dev.tuples, dev.united), heads = model.heads(dev)
    const head = (g: string[]): string => heads.find((h) => g.includes(h)) ?? '?'
    return { relationships: rels, heads: rels.map(head), owed: byName(model.outstanding(byRule, p)) }
  }
  const holds: LibRun['holds'] = [], holdsDifferAt: number[] = []
  async function both (): Promise<{ library: Record<Person, Holds>, rule: Record<Person, Holds> }> {
    return { library: { a: await libraryHolds('a'), b: await libraryHolds('b') }, rule: { a: ruleHolds('a'), b: ruleHolds('b') } }
  }
  async function compare (step: number): Promise<void> {
    const now = await both()
    holds.push({ step, ...now })
    if (JSON.stringify(now.library) !== JSON.stringify(now.rule)) holdsDifferAt.push(step)
  }

  /** Take what a person sends: hold back probes, mappings and bundles, deliver the rest at once. */
  async function take (from: string, outbound: any[]): Promise<void> {
    for (const o of outbound ?? []) {
      if (!tupleOf.has(addressOf(o)) && opening) tupleOf.set(addressOf(o), opening)
      if (o.type === PROBE || o.type === MAPPING || o.type === BUNDLE) { held.push({ to: other(from), type: o.type, tuple: tupleOf.get(addressOf(o)) ?? null, pair: o.type === MAPPING ? await pairIn(from, o) : null, envelope: o.envelope }); continue }
      await hand(other(from), o.envelope)
    }
  }
  async function hand (to: string, envelope: unknown): Promise<any> {
    const got = await P[to].h.receive(envelope, now())
    await take(to, got.outbound)
    return got
  }
  /** let both libraries do what they do on their own */
  async function turn (): Promise<void> { for (const p of ['a', 'b']) await take(p, (await P[p].h.resume(now())).outbound) }
  // shared-connect: its documents travel outside the library's outbox, as events
  const messaging: Record<string, Record<string, string>> = {}        // enactment → person → the identity it speaks as
  const receipts = new Map<string, { to: string, from: string, id: string, doc: unknown }>()   // tuple → the receipt that opens it on the second side
  const kindOf = (doc: any): string => String(doc?.type ?? '').split('/spec/')[1] ?? ''
  /** Carry what `from` sends in the ceremony. The receipt of the issue that completed `from` is kept for the second opening of `tuple`. */
  async function carry (from: string, result: any, tuple: string): Promise<void> {
    await take(from, result.outbound)
    for (const e of (result.events ?? []).filter((x) => x.type === 'sharedconnect.send')) for (const doc of e.docs) {
      const completed = (result.events ?? []).some((x) => x.type === 'sharedconnect.complete')
      if (kindOf(doc) === 'vrc/relationships/issue/0.1#response' && completed && !receipts.has(tuple)) { receipts.set(tuple, { to: other(from), from, id: e.id, doc }); continue }
      const got = await P[other(from)].h.sharedConnectReceive(doc, messaging[e.id][from], now())
      const prompt = (await P[other(from)].h.prompts()).find((x) => x.kind === 'shared-connect-confirm')
      await carry(other(from), got, tuple)
      if (prompt) await carry(other(from), await P[other(from)].h.decide(prompt.id, 'accept', at()), tuple)
    }
  }
  /** a mapping is picked by the person it is for, the tuple it travels on and the pair it is over; another one stays held */
  const pull = (to: string, type: string, tuple?: string, pair?: string) => { const i = held.findIndex((d) => d.to === to && d.type === type && (tuple === undefined || d.tuple === tuple) && (pair === undefined || d.pair === pair)); return i < 0 ? null : held.splice(i, 1)[0] }

  const notFollowed: string[] = []
  const opened = new Set<string>()
  for (const [i, s] of t.steps.entries()) {
    const event = Object.fromEntries(Object.entries(s).filter(([k]) => k !== 'effect' && k !== 'after')) as Event
    const label = `step ${i + 1} ${JSON.stringify(event)}`
    // a mapping is picked by the tuple it travels on, which the rule knows before the step
    const mappingOn = 'fetchMapping' in s ? model.travelsOn(byRule, otherPerson(s.on[0] as Person), s.fetchMapping) : undefined
    byRule = model.apply(byRule, event).state
    // a sync is no act of the library; what both hold is still compared after it
    if ('sync' in s) { await compare(i + 1); continue }
    const me = s.on[0]
    await act()
    const library = `${(await P.a.h.contacts()).length}/${(await P.b.h.contacts()).length}`
    afterStep.push({ step: i + 1, library, rule: ruleShows() })
    if (library !== ruleShows()) differsAt.push(i + 1)
    await compare(i + 1)
    async function act (): Promise<void> {
    if ('open' in s) {
      opening = s.open
      if (ceremony === 'shared-connect' && !opened.has(s.open)) {
        const shown = await P[other(me)].h.sharedConnectShow({ relays: RELAYS, name: other(me) }, at())
        const link = shown.events.find((e) => e.type === 'sharedconnect.shown')
        const proposed = await P[me].h.sharedConnectPropose({ link: link.link, relays: RELAYS, channel: 'scan', name: me }, at())
        if (!proposed.ok) { notFollowed.push(`${label}: propose refused (${proposed.code})`); return }
        messaging[link.id] = { [other(me)]: link.did, [me]: proposed.events.find((e) => e.type === 'sharedconnect.proposed').did }
        await carry(me, proposed, s.open)
        if (!receipts.has(s.open)) notFollowed.push(`${label}: the ceremony did not complete on this side`)
        opened.add(s.open)
      } else if (ceremony === 'shared-connect') {
        const r = receipts.get(s.open)
        if (!r || r.to !== me) { notFollowed.push(`${label}: no receipt to open on`); return }
        await carry(me, await P[me].h.sharedConnectReceive(r.doc, messaging[r.id][r.from], now()), s.open)
      } else if (!opened.has(s.open)) {
        const shown = await P[other(me)].h.show(at({ name: other(me) }))
        const card = shown.events.find((e) => e.type === 'encounter.shown').card
        const scanned = await P[me].h.scan(card, at({ name: me }))
        if (!scanned.ok) notFollowed.push(`${label}: scan refused (${scanned.code})`)
        await take(me, scanned.outbound)
        opened.add(s.open)
      } else {
        const bundle = pull(me, BUNDLE, s.open)
        if (!bundle) { notFollowed.push(`${label}: no bundle to accept`); return }
        await hand(me, bundle.envelope)
        const prompt = (await P[me].h.prompts()).find((p) => p.kind === 'encounter-confirm')
        if (!prompt) { notFollowed.push(`${label}: no prompt after the bundle`); return }
        await take(me, (await P[me].h.decide(prompt.id, 'accept', at())).outbound)
      }
      await turn()
      // the tuple this opening made on this side: the one the run has no name for yet
      for (const t of await tuplesOf(me)) if (!tupleOf.has(String(t.rkid))) tupleOf.set(String(t.rkid), s.open)
      opening = null
      return
    }
    const doc = 'fetchProbe' in s ? pull(me, PROBE, s.fetchProbe) : pull(me, MAPPING, mappingOn, s.fetchMapping)
    if (!doc) {
      const waiting = [...new Set(held.filter((d) => d.to === me && d.type === MAPPING).map((d) => `${d.pair ?? 'an unread pair'} on ${d.tuple}`))]
      notFollowed.push(`${label}: the library has no such document waiting${'fetchMapping' in s && waiting.length ? ` (mappings waiting for ${me}: ${waiting.join(', ')})` : ''}`)
      return
    }
    const got = await hand(me, doc.envelope)
    // a step of the trace that has an effect must be taken by the library; one without effect must not
    const taken = got.disposition === 'unique'
    if (taken !== s.effect) notFollowed.push(`${label}: the library answered ${got.disposition}${got.reason ? ' (' + got.reason + ')' : ''}`)
    await turn()
    }
  }
  // to rest: deliver whatever is still held, and what that causes. At rest is a round that found nothing waiting; a run
  // that used up its rounds before one did is not at rest, and says so instead of giving a state in the middle
  let rested = false
  for (let round = 0; round <= rounds; round++) {
    await turn()
    if (!held.length) { rested = true; break }
    if (round === rounds) break
    for (const d of held.splice(0)) await hand(d.to, d.envelope)
  }
  if (!rested) notFollowed.push(`not at rest after ${rounds} rounds of delivery: ${held.length} documents still wait`)
  const contacts = { a: (await P.a.h.contacts()).length, b: (await P.b.h.contacts()).length }
  const atRest = rested ? await both() : null, sameAtRest = atRest !== null && JSON.stringify(atRest.library) === JSON.stringify(atRest.rule)
  // the rank the library's tuples have: by their record anchors, lowest first
  const anchors = await recordAnchors()
  const rank = [...anchors.keys()].sort((x, y) => ((anchors.get(x) as string) < (anchors.get(y) as string) ? -1 : 1))
  return { rank, run: { runnable: true, notFollowed, afterStep, differsAt, holds, holdsDifferAt, atRest, sameAtRest, contacts, expected, asExpected: notFollowed.length === 0 && differsAt.length === 0 && holdsDifferAt.length === 0 && sameAtRest && contacts.a === expected.a && contacts.b === expected.b } }
}
