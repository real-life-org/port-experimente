// Scenarios for the model of model.ts: the cases the probe of Trust 6a
// needed rules of their own for with several devices, and the counter-runs
// of three design reviews of 24 November. A measurement of the model, not
// of the library.
//
// What a scenario reports is read against its script: the scenario writes
// down every encounter as it calls `meet` (who met whom, on which devices,
// the tuple that came about and its secret). A device's relationships are
// shown by whom they hold, in the words of the script: `b#2` is the second
// tuple this person has with b, `own#1` a tuple between two of its own
// devices. Whether a proof was delivered is read from the carrier (what was
// handed in, fetched and booked), not from the sender's own mark.
import { randomInt } from 'node:crypto'
import { Carrier, STEP, device, forge, headOf, image, meet, readable, receive, send, share, tag, type Device, type Doc, type End, type Side } from './model'

export type Row = Record<string, string | number | boolean>

/** The steps of the model a scenario takes. A test hands in a wrapped step (a model that does something wrong) to see
 *  the checks fail; the scenarios take the model as it is unless told otherwise. */
export type Steps = { meet: typeof meet, send: typeof send, receive: typeof receive, share: typeof share }
export const MODEL: Steps = { meet, send, receive, share }

/** An encounter as the script counts it: its own number, the persons and devices, and what the step answered. `id` is
 *  the tuple it made: only an answer nobody gave before, booked on both devices at once; otherwise none. */
type Encounter = { n: number, answered: string, id: string | undefined, ends: Record<Side, { person: string, device: Device }>, key: string | undefined, knew: Record<Side, string[]> }

/** What happened in a scenario, written down when it happens: the persons behind the devices, and every encounter. */
export class Script {
  readonly encounters: Encounter[] = []
  private who = new Map<Device, string>()
  /** per device, the tuples the script says it holds: those of its encounters, and what syncs handed it */
  private held = new Map<Device, Set<string>>()
  /** every document handed to the carrier, with the side it was handed in for, in order */
  private readonly puts: Array<{ to: Side, doc: Doc }> = []
  constructor (readonly m: Steps = MODEL) {}
  /** The carrier of the scenario: the script writes down every document handed in and for which side, as it is
   *  handed in. */
  carrier (): Carrier {
    const c = new Carrier(), put = c.put.bind(c)
    c.put = (to: Side, doc: Doc): void => { this.puts.push({ to, doc }); put(to, doc) }
    return c
  }
  /** a device of `person`; `of`: a further device of the person `of` belongs to */
  device (name: string, person: string, of?: Device): Device { return this.adopt(device(name, of), person) }
  /** a device that came about otherwise (restored from an image of `like`: it holds what `like` held then) */
  adopt (d: Device, person: string, like?: Device): Device { this.who.set(d, person); this.held.set(d, new Set(like ? this.held.get(like) : [])); return d }
  private holds (d: Device): Set<string> { const h = this.held.get(d); if (!h) throw new Error(`device ${d.name} is not in the script`); return h }
  /** A sync of one device to another of its person: the model's `share`, written down; the second then holds what the
   *  first held. */
  share (from: Device, to: Device): void { this.m.share(from, to); for (const t of this.holds(from)) this.holds(to).add(t) }
  personOf (d: Device): string { const p = this.who.get(d); if (p === undefined) throw new Error(`device ${d.name} is not in the script`); return p }
  /** An encounter: the model's `meet`, written down as it is called, under the script's own number. The script does
   *  not learn which encounter happened from the step it judges: it counts it, and takes the step's answer as the
   *  tuple of this encounter only if no encounter was answered with it before and both devices hold an end of it right
   *  after. The secret is taken from the first device then. An answer that is no new tuple leaves the encounter
   *  without one; every device that should hold it then misses it. */
  meet (d1: Device, d2: Device, c: Carrier): string {
    const knew = { a: [...this.holds(d1)].sort(), b: [...this.holds(d2)].sort() }
    const answered = this.m.meet(d1, d2, c)
    // both ends, and everything the two must share: the same name, the same secret, the two sides
    const [ea, eb] = [d1.ends.get(`${answered}/a`), d2.ends.get(`${answered}/b`)]
    const fresh = !this.encounters.some((e) => e.answered === answered) && ea !== undefined && eb !== undefined &&
      ea.id === answered && eb.id === answered && ea.side === 'a' && eb.side === 'b' && typeof ea.key === 'string' && ea.key.length > 0 && ea.key === eb.key
    this.encounters.push({ n: this.encounters.length + 1, answered, id: fresh ? answered : undefined, ends: { a: { person: this.personOf(d1), device: d1 }, b: { person: this.personOf(d2), device: d2 } }, key: fresh ? ea?.key : undefined, knew })
    if (fresh) { this.holds(d1).add(answered); this.holds(d2).add(answered) }
    return answered
  }
  private encounter (id: string): Encounter | undefined { return this.encounters.find((e) => e.id !== undefined && e.id === id) }
  private otherIn (person: string, e: Encounter): string | undefined { return e.ends.a.person === person ? e.ends.b.person : e.ends.b.person === person ? e.ends.a.person : undefined }
  /** the encounters of `person` with `other`, in the order the script counted them, whether they made a tuple or not */
  meetings (person: string, other: string): Encounter[] { return this.encounters.filter((e) => this.otherIn(person, e) === other) }
  /** the side `person` holds in the tuple `id`; both, for a tuple between two of its own devices */
  sidesOf (person: string, id: string): Side[] { const e = this.encounter(id); return e ? (['a', 'b'] as const).filter((s) => e.ends[s].person === person) : [] }
  /** the person on the other end of `id`, seen from `person` (the person itself for a tuple between its own devices) */
  counterpart (person: string, id: string): string | undefined { const e = this.encounter(id); return e ? this.otherIn(person, e) : undefined }
  /** the tuples `person` has with `other`, in the order they came about */
  between (person: string, other: string): string[] { return this.meetings(person, other).flatMap((e) => (e.id === undefined ? [] : [e.id])) }
  /** the tuples the script gives `person` */
  tuplesOf (person: string): string[] { return this.encounters.filter((e) => e.id !== undefined && this.otherIn(person, e) !== undefined).map((e) => e.id as string) }
  /** encounters of `person` that made no new tuple, in the words of the script */
  private unmade (person: string): string[] {
    return this.encounters.filter((e) => e.id === undefined && this.otherIn(person, e) !== undefined).map((e) => {
      const q = this.otherIn(person, e) as string
      return `the encounter ${this.meetings(person, q).indexOf(e) + 1} of ${person} with ${q} made no new tuple`
    })
  }
  /** a tuple in the words of the script, seen from `person`: `b#2`, `own#1`; `?` for one the script does not have */
  label (person: string, id: string): string {
    const e = this.encounter(id), q = e ? this.otherIn(person, e) : undefined
    if (!e || q === undefined) return '?'
    return `${q === person ? 'own' : q}#${this.meetings(person, q).indexOf(e) + 1}`
  }

  /** The relationships a device shows, grouped by the oracle's own union-find from the unions the device holds. */
  groups (dev: Device): string[][] {
    const ids = [...new Set([...dev.ends.values()].map((e) => e.id))], up = new Map(ids.map((k) => [k, k]))
    const find = (k: string): string => (up.get(k) === k ? k : find(up.get(k) as string))
    for (const p of dev.united) { const [x, y] = p.split('|') as [string, string]; if (up.has(x) && up.has(y)) up.set(find(x), find(y)) }
    const out = new Map<string, string[]>()
    for (const k of ids) out.set(find(k), [...(out.get(find(k)) ?? []), k])
    return [...out.values()]
  }
  /** What a device shows, in the words of the script: `b#1 b#2 | c#1`. */
  shows (dev: Device): string {
    const p = this.personOf(dev)
    return this.groups(dev).map((g) => g.map((id) => this.label(p, id)).sort().join(' ')).sort().join(' | ') || '-'
  }
  /** Where a device departs from one relationship per person met, holding every tuple met with it: tuples it misses or
   *  holds without the script, relationships that hold tuples of two people, a person whose tuples it keeps apart. */
  deviations (dev: Device): string[] {
    const p = this.personOf(dev), gs = this.groups(dev), out: string[] = []
    const held = gs.flat(), want = this.tuplesOf(p)
    out.push(...this.unmade(p))
    for (const id of want) if (!held.includes(id)) out.push(`misses ${this.label(p, id)}`)
    for (const id of held) if (!want.includes(id)) out.push(`holds ${this.label(p, id)}, which the script does not give it`)
    for (const g of gs) {
      const people = [...new Set(g.map((id) => this.counterpart(p, id) ?? '?'))].sort()
      if (people.length > 1) out.push(`joins ${g.map((id) => this.label(p, id)).sort().join(' ')}`)
    }
    for (const q of new Set(want.map((id) => this.counterpart(p, id) as string))) {
      if (q === p) continue
      const of = this.between(p, q).filter((id) => held.includes(id)), apart = new Set(of.map((id) => gs.findIndex((g) => g.includes(id))))
      if (apart.size > 1) out.push(`keeps ${of.map((id) => this.label(p, id)).sort().join(' ')} apart`)
    }
    return out
  }

  /** The tuple the device of `person` that opened `id` certainly listed as a candidate of it among the tuples with the
   *  same counterpart: of the tuples with that counterpart the device held then (by the script), the one of the
   *  largest name. A relationship holds tuples of one counterpart only, so whatever the device had united, that tuple
   *  was the head of its relationship (the model's head is the largest name). None if it held none. */
  private listed (person: string, id: string): string | undefined {
    const e = this.encounter(id), q = this.counterpart(person, id)
    if (!e || q === undefined || q === person) return undefined
    const side = (['a', 'b'] as const).find((s) => e.ends[s].person === person) as Side
    return e.knew[side].filter((t) => this.counterpart(person, t) === q).sort().pop()
  }
  /** Whether the script says `person` admits the pair: one of the two was certainly listed when the other was opened. */
  private admits (person: string, x: string, y: string): boolean { return this.listed(person, y) === x || this.listed(person, x) === y }

  /** Whether `person` proved to `other` that its tuples with `other` are one person. What has to be proven comes from
   *  the script: every pair both persons admit by the script must be proven, each by its own mapping; and the proofs
   *  must join all tuples of the two (a pair the model admits otherwise, by a head the script cannot be sure of, may
   *  stand in for the rest: the model's claim is one relationship, not every pair). What was proven comes from the
   *  carrier alone: a mapping of `person` over the pair, with the value under both secrets, that the carrier took in,
   *  handed out and saw booked. The devices' own lists of what is owed or united are not read. */
  unproven (person: string, other: string, c: Carrier): string[] {
    const ts = this.between(person, other), up = new Map(ts.map((t) => [t, t]))
    const find = (t: string): string => (up.get(t) === t ? t : find(up.get(t) as string))
    const out = this.unmade(person).filter((x) => x.includes(` with ${other} `))
    for (const x of ts) {
      for (const on of ts) {
        if (x >= on) continue
        const [kx, kon, sx, son] = [this.encounter(x)?.key, this.encounter(on)?.key, this.sidesOf(person, x)[0], this.sidesOf(person, on)[0]]
        if (kx === undefined || kon === undefined || sx === undefined || son === undefined) continue
        const value = tag('map', { id: x, key: kx }, sx, { id: on, key: kon }, son)
        // one concrete shipment: the mapping with that value, handed in for the other side on `on`, under an id that no
        // document of other content carries (else fetching and booking that id says nothing about this one), fetched
        // and booked by that id
        const same = (d: Doc, e: Doc): boolean => d.kind === e.kind && d.on === e.on && d.from === e.from && JSON.stringify(d.tags) === JSON.stringify(e.tags)
        const mine = this.puts.filter(({ to, doc }) => doc.kind === 'map' && doc.on === on && doc.from === son && to !== son && doc.tags.length === 1 && doc.tags[0] === value)
        const shared = mine.filter(({ doc }) => this.puts.some((q) => q.doc.id === doc.id && !same(q.doc, doc)))
        if (shared.length) out.push(`two different documents carry the id of ${person}'s mapping over ${[this.label(person, x), this.label(person, on)].sort().join('+')}`)
        const delivered = mine.some(({ doc }) => !shared.some((q) => q.doc === doc) && c.log.includes(doc) && c.fetched.has(doc.id) && c.acked.has(doc.id))
        if (delivered) up.set(find(x), find(on))
        else if (this.admits(person, x, on) && this.admits(other, x, on)) out.push(`${person} did not prove ${[this.label(person, x), this.label(person, on)].sort().join('+')}, which both admit`)
      }
    }
    const parts = new Map<string, string[]>()
    for (const t of ts) parts.set(find(t), [...(parts.get(find(t)) ?? []), this.label(person, t)])
    if (parts.size > 1) out.push(`${person} proved ${[...parts.values()].map((g) => g.sort().join(' ')).sort().join(' | ')}`)
    return out
  }
}

const settle = (w: Script, c: Carrier, devs: Device[]): void => { for (const d of devs) w.m.receive(d, c) }
/** The person's devices sync with each other. */
const sync = (w: Script, devs: Device[]): void => { for (const x of devs) for (const y of devs) if (x !== y) w.share(x, y) }
/** Every device fetches what waits; then every device sends what its person owes and all fetch, `n` times. Returns the documents sent. */
const run = (w: Script, c: Carrier, devs: Device[], n = 3): number => { let docs = 0; settle(w, c, devs); for (let i = 0; i < n; i++) { for (const d of devs) docs += w.m.send(d, c); settle(w, c, devs) } return docs }
/** `dev` gets `n` contacts, each with one device, all settled; the persons are named `${prefix}1` and on. */
function knows (w: Script, dev: Device, n: number, c: Carrier, prefix = 'o'): Device[] {
  const out: Device[] = []
  for (let i = 0; i < n; i++) { const o = w.device(`other-${i}`, `${prefix}${i + 1}`); w.meet(dev, o, c); settle(w, c, [dev, o]); out.push(o) }
  return out
}
const endOf = (dev: Device, id: string): End => [...dev.ends.values()].find((e) => e.id === id) as End
const together = (w: Script, dev: Device, ...ids: string[]): boolean => w.groups(dev).some((g) => ids.every((id) => g.includes(id)))
const each = (w: Script, devs: Device[]): string => devs.map((d) => `${d.name}: ${w.shows(d)}`).join('; ')
const none = (xs: string[]): string => xs.join('; ') || 'none'

/** Two people who never met; both have other contacts. */
function strangers (m: Steps): Row {
  const w = new Script(m), c = w.carrier(), [a, x] = [w.device('a', 'a'), w.device('x', 'x')]
  knows(w, a, 5, c); knows(w, x, 3, c, 'p')
  const before = c.log.length
  const t = w.meet(a, x, c); const later = run(w, c, [a, x])
  const docs = c.log.slice(before)
  return {
    'a shows': w.shows(a),
    'the stranger shows': w.shows(x),
    'values the stranger got from a (a holds 5 other contacts)': docs.filter((d) => d.from === 'a').reduce((n, d) => n + d.tags.length, 0),
    'of them the stranger can read': docs.filter((d) => d.from === 'a').reduce((n, d) => n + readable(x, d), 0),
    'documents on other tuples than the fresh one': docs.filter((d) => d.on !== t).length,
    'documents after the two probes': later,
  }
}

/** Two people with a relationship meet again, one device each. */
export function again (m: Steps = MODEL): Row {
  const w = new Script(m), c = w.carrier(), [a, b] = [w.device('a', 'a'), w.device('b', 'b')]
  knows(w, a, 4, c)
  w.meet(a, b, c); run(w, c, [a, b])
  const before = c.log.length
  w.meet(a, b, c); settle(w, c, [a, b])
  const afterProbes = { a: w.shows(a), b: w.shows(b), off: none([...w.deviations(a), ...w.deviations(b)]) }
  run(w, c, [a, b])
  return {
    'after the two probes arrived, a shows': afterProbes.a,
    'and b shows': afterProbes.b,
    'where either departs from the script then': afterProbes.off,
    'documents in all (two probes, then each side\'s own proof for the pair)': c.log.length - before,
    'where the proofs the other side fetched and booked do not join the tuples of the two': none([...w.unproven('a', 'b', c), ...w.unproven('b', 'a', c)]),
    // read again after the exchange: a row cannot be right by having been read early
    'after the exchange a shows': w.shows(a),
    'and b then shows': w.shows(b),
    'where either departs from the script at the end': none([...w.deviations(a), ...w.deviations(b)]),
    'acts of the users': 0,
  }
}

/** A has a phone and a laptop; the laptop meets B again. `synced`: whether the laptop knows the relationship the phone made. */
function ownDevices (m: Steps, synced: boolean): Row {
  const w = new Script(m), c = w.carrier(), phone = w.device('phone', 'a'), laptop = w.device('laptop', 'a', phone), b = w.device('b', 'b')
  w.meet(phone, b, c); run(w, c, [phone, b])
  if (synced) sync(w, [phone, laptop])
  w.meet(laptop, b, c); run(w, c, [laptop, b])
  const first = { laptop: w.shows(laptop), b: w.shows(b) }
  sync(w, [phone, laptop])
  const docs = run(w, c, [phone, laptop, b]); sync(w, [phone, laptop])
  return {
    'right after the encounter the laptop shows': first.laptop,
    'and b shows': first.b,
    'documents after a\'s devices synced': docs,
    'then the phone shows': w.shows(phone),
    'the laptop': w.shows(laptop),
    'and b': w.shows(b),
    'another meeting was needed': false,
  }
}

/** Both have two devices; A's phone meets B's phone while A's laptop meets B's laptop, all four apart. */
function crossed (m: Steps): Row {
  const w = new Script(m), c = w.carrier(), a1 = w.device('a1', 'a'), a2 = w.device('a2', 'a', a1), b1 = w.device('b1', 'b'), b2 = w.device('b2', 'b', b1)
  w.meet(a1, b1, c); w.meet(a2, b2, c); run(w, c, [a1, a2, b1, b2])
  sync(w, [a1, a2]); run(w, c, [a1, a2, b1, b2]); sync(w, [a1, a2])
  const half = [each(w, [a1, a2]), each(w, [b1, b2])]
  sync(w, [b1, b2]); run(w, c, [a1, a2, b1, b2]); sync(w, [a1, a2]); sync(w, [b1, b2])
  return {
    'after a\'s devices synced and sent, a shows': half[0] as string,
    'b\'s devices, not synced yet, show': half[1] as string,
    'after b\'s devices synced too, a shows': each(w, [a1, a2]),
    'and b': each(w, [b1, b2]),
    'another meeting was needed': false,
  }
}

/** A's phone and laptop, apart, each meet a different person. */
function twoStrangersApart (m: Steps): Row {
  const w = new Script(m), c = w.carrier(), phone = w.device('phone', 'a'), laptop = w.device('laptop', 'a', phone), x = w.device('x', 'x'), y = w.device('y', 'y')
  w.meet(phone, x, c); w.meet(laptop, y, c); run(w, c, [phone, laptop, x, y])
  sync(w, [phone, laptop])
  // five rounds; each sending of each device kept apart, with the person each document goes to (by the tuple it is on)
  const sendings: Array<{ by: string, to: string[], values: number[] }> = []
  settle(w, c, [phone, laptop, x, y])
  for (let i = 0; i < 5; i++) {
    for (const d of [phone, laptop, x, y]) {
      const from = c.log.length
      w.m.send(d, c)
      const docs = c.log.slice(from)
      sendings.push({ by: w.personOf(d), to: docs.map((doc) => w.counterpart(w.personOf(d), doc.on) ?? '?'), values: docs.map((doc) => doc.tags.length) })
    }
    settle(w, c, [phone, laptop, x, y])
  }
  const ofA = sendings.filter((s) => s.by === 'a'), late = c.log.filter((d) => d.kind === 'map')
  const distinct = (xs: number[]): string => [...new Set(xs)].sort().join(' ')
  return {
    'a shows': each(w, [phone, laptop]),
    'documents in each sending of a device of a': distinct(ofA.map((s) => s.to.length)),
    'they all go to one of the two strangers': new Set(ofA.flatMap((s) => s.to)).size === 1 && ['x', 'y'].includes(ofA[0]?.to[0] ?? ''),
    'values in each': distinct(ofA.flatMap((s) => s.values)),
    'documents the strangers send': sendings.filter((s) => s.by !== 'a').reduce((n, s) => n + s.to.length, 0),
    'of them the stranger can read': late.reduce((n, d) => n + readable(x, d) + readable(y, d), 0),
    'the stranger acknowledges it': late.some((d) => c.acked.has(d.id)),
  }
}

/** A re-encounter where one side's own proof is lost on the way; the device that sent it is gone, its sibling sends it again. */
function lost (m: Steps): Row {
  const w = new Script(m), c = w.carrier(), a1 = w.device('a1', 'a'), a2 = w.device('a2', 'a', a1), b = w.device('b', 'b')
  w.meet(a1, b, c); run(w, c, [a1, b]); sync(w, [a1, a2])
  w.meet(a1, b, c); settle(w, c, [a1, b])
  c.drop = 1; w.m.send(a1, c); settle(w, c, [b])           // a1's own proof for the pair is lost
  w.share(a1, a2)                                        // a2 learns what a owes; a1 is gone
  const again = w.m.send(a2, c); settle(w, c, [b]); w.m.send(a2, c)
  return {
    'documents the sibling sends for it': again,
    'where the proofs b fetched and booked do not join a\'s tuples with b afterwards': none(w.unproven('a', 'b', c)),
    'a shows': w.shows(a2),
    'b shows': w.shows(b),
  }
}

/** A device fetches the other side's documents, unites, and is lost before it shares it. */
function fetchedAndLost (m: Steps): Row {
  const w = new Script(m), c = w.carrier(), a1 = w.device('a1', 'a'), a2 = w.device('a2', 'a', a1), b = w.device('b', 'b')
  w.meet(a1, b, c); run(w, c, [a1, b]); sync(w, [a1, a2])
  w.meet(a2, b, c); w.share(a2, a1)
  run(w, c, [a1, b])                                       // a1 does all the receiving and sending for a; then a1 is gone
  const stuck = [w.shows(a2), w.shows(b)]
  run(w, c, [a2, b])
  const still = w.shows(a2)
  const t3 = w.meet(a2, b, c); run(w, c, [a2, b])
  const [t1, t2] = w.between('a', 'b') as [string, string]
  return {
    'a\'s remaining device shows': stuck[0] as string,
    'and b shows': stuck[1] as string,
    'after both sent all they owe, a shows': still,
    // which of the two the third joins is the head, the larger of two random names: named by what holds either way
    'after the next encounter a keeps b#1 and b#2 apart': !together(w, a2, t1, t2),
    'and b#3 joins one of them': together(w, a2, t1, t3) || together(w, a2, t2, t3),
    'and a holds nothing else': JSON.stringify(w.groups(a2).flat().sort()) === JSON.stringify([t1, t2, t3].sort()),
  }
}

/** A device of B fetches A's proof for a pair of which it holds one tuple only. */
function unreadable (m: Steps): Row {
  // A's proof travels on the tuple of the larger name; only when that is the
  // first tuple does it reach b2, which holds the first tuple only. Tuple
  // names are random, so draw until that holds.
  for (;;) {
    const w = new Script(m), c = w.carrier(), a1 = w.device('a1', 'a'), a2 = w.device('a2', 'a', a1), b1 = w.device('b1', 'b'), b2 = w.device('b2', 'b', b1)
    const t1 = w.meet(a1, b1, c); run(w, c, [a1, b1]); w.share(b1, b2)   // b2 knows the first tuple
    const t2 = w.meet(a2, b1, c)                             // a2 has not heard of it; b1 opens the second knowing the first
    if (t1 < t2) continue
    settle(w, c, [a2]); sync(w, [a1, a2])                    // b1's probe reached a2 before a2 held the first tuple
    const from = c.log.length
    w.m.send(a1, c)
    const proof = c.log.slice(from).filter((d) => d.on === t1)
    const holdsSecond = endOf(b2, t2) !== undefined, canRead = proof.reduce((n, d) => n + readable(b2, d), 0)
    settle(w, c, [b2])
    const fetched = proof.length > 0 && proof.every((d) => c.fetched.has(d.id))
    const before = w.shows(a1)
    sync(w, [b1, b2]); run(w, c, [a1, a2, b1, b2]); sync(w, [a1, a2]); sync(w, [b1, b2])
    return {
      'a\'s proof is on the first tuple, which b2 fetches': fetched,
      'b2 holds the second tuple when it fetches': holdsSecond,
      'values of the proof b2 can read when it fetches': canRead,
      'before b\'s devices synced, a shows': before,
      'afterwards a shows': each(w, [a1, a2]),
      'and b': each(w, [b1, b2]),
    }
  }
}

/** B, who shares a tuple with A, hands in a value on a tuple of A with someone else. */
function onAForeignTuple (m: Steps): Row {
  const w = new Script(m), c = w.carrier(), [a, b, y] = [w.device('a', 'a'), w.device('b', 'b'), w.device('y', 'y')]
  const x = w.meet(a, b, c), t = w.meet(a, y, c); settle(w, c, [a, b, y])
  forge(c, 'probe', endOf(b, x), { id: t, from: endOf(y, t).side }); forge(c, 'map', endOf(b, x), { id: t, from: endOf(y, t).side }); w.m.receive(a, c)
  return { 'a counts the other person as b': together(w, a, x, t), 'a shows': w.shows(a) }
}

/** A's phone and laptop know B and C; then the two devices scan each other. */
function ownDevicesScan (m: Steps): Row {
  const w = new Script(m), c = w.carrier(), phone = w.device('phone', 'a'), laptop = w.device('laptop', 'a', phone), b = w.device('b', 'b'), d = w.device('c', 'c')
  const tb = w.meet(phone, b, c), tc = w.meet(phone, d, c); run(w, c, [phone, b, d]); sync(w, [phone, laptop])
  w.meet(phone, laptop, c); run(w, c, [phone, laptop]); sync(w, [phone, laptop]); run(w, c, [phone, laptop, b, d])
  return { 'the phone shows': w.shows(phone), 'b and c fell into one': together(w, phone, tb, tc) }
}

/** Someone copied one end of a tuple of B's relationship with A and meets A
 *  as a new contact. `which`: the head of the relationship, or a tuple
 *  behind it. `way`: the value stands on the fresh tuple or on the old one. */
function copied (m: Steps, which: 'the head' | 'an older tuple', way: 'on the fresh tuple' | 'on the old tuple'): Row {
  const w = new Script(m), c = w.carrier(), [a, b, thief] = [w.device('a', 'a'), w.device('b', 'b'), w.device('thief', 'thief')]
  const t1 = w.meet(a, b, c); run(w, c, [a, b]); const t2 = w.meet(a, b, c); run(w, c, [a, b])
  const h = headOf(a, t1), old = h === t1 ? t2 : t1
  const stolen = { ...endOf(b, which === 'the head' ? h : old) }
  const t = w.meet(a, thief, c), mine = endOf(thief, t)
  for (const kind of ['probe', 'map'] as const) {
    if (way === 'on the fresh tuple') forge(c, kind, stolen, { id: t, from: mine.side, key: mine.key })
    else forge(c, kind, mine, { id: stolen.id, from: stolen.side, key: stolen.key })
  }
  run(w, c, [a, thief])
  return { 'a counts the newcomer as b': together(w, a, t1, t), 'a shows': w.shows(a) }
}

/** The third review's case: a tuple is no head on A's phone any more; A's
 *  laptop never heard of it and meets someone who holds a copy of B's end
 *  of it. Then A's devices sync. */
function copiedAndApart (m: Steps): Row {
  for (let i = 0; i < 200; i++) {
    const w = new Script(m), c = w.carrier(), phone = w.device('phone', 'a'), laptop = w.device('laptop', 'a', phone), b = w.device('b', 'b'), thief = w.device('thief', 'thief')
    const x = w.meet(phone, b, c); run(w, c, [phone, b]); const h = w.meet(phone, b, c); run(w, c, [phone, b])
    if (headOf(phone, x) === x) continue
    const stolen = { ...endOf(b, x) }
    const y = w.meet(laptop, thief, c), mine = endOf(thief, y)
    sync(w, [phone, laptop])
    for (const kind of ['probe', 'map'] as const) { forge(c, kind, stolen, { id: y, from: mine.side, key: mine.key }); forge(c, kind, mine, { id: x, from: stolen.side, key: stolen.key }) }
    run(w, c, [phone, laptop, thief]); sync(w, [phone, laptop])
    return { 'a counts the newcomer as b': together(w, phone, x, y) || together(w, phone, h, y), 'a shows': w.shows(phone) }
  }
  return { 'the case did not come up in 200 draws': true }
}

/** Three tuples of A and B. B's second device made the third knowing the first but not the second. */
function threeTuples (m: Steps): Row {
  const w = new Script(m), c = w.carrier(), a = w.device('a', 'a'), b1 = w.device('b1', 'b'), b2 = w.device('b2', 'b', b1)
  w.meet(a, b1, c); run(w, c, [a, b1]); w.share(b1, b2)
  w.meet(a, b1, c); w.meet(a, b2, c); settle(w, c, [a])
  const before = w.shows(a)
  run(w, c, [a, b1, b2]); sync(w, [b1, b2]); run(w, c, [a, b1, b2]); sync(w, [b1, b2])
  return {
    'after the probes, before b\'s devices synced, a shows': before,
    'at the end a shows': w.shows(a),
    'and b': each(w, [b1, b2]),
  }
}

/** B lost everything and meets A with a new device (the same person, a device that knows nothing of before). */
function dataLoss (m: Steps): Row {
  const w = new Script(m), c = w.carrier(), [a, b, bNew] = [w.device('a', 'a'), w.device('b', 'b'), w.device('b-new', 'b')]
  w.meet(a, b, c); run(w, c, [a, b])
  w.meet(a, bNew, c); run(w, c, [a, bNew])
  return { 'a shows': w.shows(a), 'b\'s new device shows': w.shows(bNew) }
}

/** A, with one device, is restored from an image taken before its second
 *  tuple with B, and then meets B again. `head`: which of the two tuples B
 *  holds as the head, the one A still has or the one A lost. */
function restored (m: Steps, head: 'kept' | 'lost'): Row {
  for (let i = 0; i < 200; i++) {
    const w = new Script(m), c = w.carrier(), a = w.device('a', 'a'), b = w.device('b', 'b')
    const t1 = w.meet(a, b, c); run(w, c, [a, b])
    const old = w.adopt(image(a), 'a', a)
    w.meet(a, b, c); run(w, c, [a, b])
    if ((headOf(b, t1) === t1) !== (head === 'kept')) continue
    w.meet(old, b, c); run(w, c, [old, b])
    const first = [w.shows(old), w.shows(b)]
    w.meet(old, b, c); run(w, c, [old, b])
    return { 'after the restore and one encounter, a shows': first[0] as string, 'and b shows': first[1] as string, 'after one more encounter b shows': w.shows(b) }
  }
  return { 'the case did not come up in 200 draws': true }
}

/** Three people with 3, 3 and 2 devices; encounters, deliveries, syncs of single pairs of devices and sendings in
 *  random order, nothing lost; then everything sent, delivered and synced. Judged against the script, per device: one
 *  relationship per person met, holding every tuple met with it and no other; and per two persons, from the carrier,
 *  proofs that join all tuples of the two, each way. */
export function randomSchedules (runs: number, m: Steps = MODEL): Row {
  let wrong = 0, mixed = 0, open = 0
  for (let r = 0; r < runs; r++) {
    const w = new Script(m), c = w.carrier()
    const a = [w.device('a1', 'a')]; a.push(w.device('a2', 'a', a[0]), w.device('a3', 'a', a[0]))
    const b = [w.device('b1', 'b')]; b.push(w.device('b2', 'b', b[0]), w.device('b3', 'b', b[0]))
    const x = [w.device('x1', 'x')]; x.push(w.device('x2', 'x', x[0]))
    const people = [a, b, x], all = [...a, ...b, ...x]
    const pick = <T>(xs: T[]): T => xs[randomInt(xs.length)] as T
    for (let i = 0; i < 16; i++) {
      const k = randomInt(4)
      if (k === 0) { const p = pick(people), q = pick(people.filter((o) => o !== p)); w.meet(pick(p), pick(q), c) } else if (k === 1) w.m.receive(pick(all), c)
      else if (k === 2) { const p = pick(people), d1 = pick(p), d2 = pick(p.filter((o) => o !== d1)); w.share(d1, d2) } else w.m.send(pick(all), c)
    }
    for (let i = 0; i < 4; i++) { for (const p of people) sync(w, p); run(w, c, all, 1) }
    for (const p of people) sync(w, p)
    for (const d of all) {
      const off = w.deviations(d)
      if (off.length) wrong++
      mixed += off.filter((o) => o.startsWith('joins ')).length
    }
    const names = people.map((p) => w.personOf(p[0] as Device))
    for (const p of names) for (const q of names) if (p !== q) open += w.unproven(p, q, c).length
  }
  return {
    runs,
    'devices that do not show one contact per person met, holding every tuple met with it': wrong,
    'contacts that hold tuples of two people': mixed,
    'persons whose proofs, fetched and booked by a person they met, do not join their tuples with that person': open,
  }
}

/** What one encounter costs someone with many contacts. */
function cost (m: Steps, n: number): Row {
  const w = new Script(m), c = w.carrier(), [a, x] = [w.device('a', 'a'), w.device('x', 'x')]
  knows(w, a, n, c)
  const before = c.log.length
  const t = w.meet(a, x, c); run(w, c, [a, x])
  const docs = c.log.slice(before)
  return { 'values a sends on the fresh tuple': docs.filter((d) => d.on === t && d.from === 'a').reduce((s, d) => s + d.tags.length, 0), 'documents on other tuples': docs.filter((d) => d.on !== t).length, 'step of the filling': STEP }
}

export const measure = (m: Steps = MODEL): Record<string, Row> => ({
  'two strangers meet': strangers(m),
  'two who know each other meet again': again(m),
  'a\'s laptop, which knows the relationship, meets b again': ownDevices(m, true),
  'a\'s laptop, which has not heard of the relationship yet, meets b again': ownDevices(m, false),
  'both have two devices and meet crosswise, all four apart': crossed(m),
  'a\'s two devices, apart, each meet someone else': twoStrangersApart(m),
  'a proof is lost on the way': lost(m),
  'a device fetches, unites and is lost before it shares it': fetchedAndLost(m),
  'a device fetches a proof it cannot read': unreadable(m),
  'a contact hands in a value on a tuple that is not its own': onAForeignTuple(m),
  'a\'s own devices scan each other': ownDevicesScan(m),
  'a copied key of the head of a relationship': copied(m, 'the head', 'on the fresh tuple'),
  'a copied key of an older tuple, the value on the fresh tuple': copied(m, 'an older tuple', 'on the fresh tuple'),
  'a copied key of an older tuple, the value on the old tuple': copied(m, 'an older tuple', 'on the old tuple'),
  'a copied key of a tuple that is no head any more, met by a device that never heard of it': copiedAndApart(m),
  'three tuples, the third made by a device that knew only the first': threeTuples(m),
  'b lost everything': dataLoss(m),
  'a is restored from an image older than its second tuple with b; b\'s head is the tuple a kept': restored(m, 'kept'),
  'the same; b\'s head is the tuple a lost': restored(m, 'lost'),
  'random schedules': randomSchedules(60, m),
  'cost with 300 contacts': cost(m, 300),
})
