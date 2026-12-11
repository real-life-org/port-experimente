// What a second holder over the same seed gives out by itself. Before a
// laptop is paired (PAIRING, the next cut), this measures the thing the
// pairing will make: a holder over the phone's seed and a copy of the
// phone's store, against the published library (0.42.0). The library says
// never to give one seed to two stores; this says what happens when one
// does, document type by document type.
//
// Every scenario brings the phone (T) to a state, quiet or with something
// open, copies it to the laptop (L), lets something happen, and observes
// for five days. It runs six times:
//
//   one       no laptop: what one device does (the measure)
//   alone     the laptop runs and the phone is off: the copy acts for the person
//   both      both run and both get every envelope for the person's address, the phone first
//   both-L    the same, the laptop first
//   pick-T    both run; an envelope for the person's address is picked up by one device only, the phone
//   pick-L    the same, by the laptop
//
// The carrier is a stand-in. What a real one does lies between these: it
// hands an envelope to whoever asks first, and to the other one too unless
// the first acknowledged it.
//
// During a run every delivery is kept by itself: who sent which document to
// whom, on which day, and what the receiver made of it (taken as new, taken
// as known, refused and why). What is stored is condensed: per sender and
// kind the verdicts that occurred, without their order. Of a document of
// the laptop the run says whether its envelope is, field for field, one the
// phone sent in that run. Where none of the phone's matches, the run does
// not say where the laptop has it from: copied with the store, or made. What the friend (B)
// shows in the end and what the friend still holds to send are compared
// with the run with one device.
import { at, clk, copyOf, ev, met, mk, ok, short, tick, type Person } from './fixture'

/* eslint-disable @typescript-eslint/no-explicit-any */
export type Mode = 'one' | 'alone' | 'both' | 'both-L' | 'pick-T' | 'pick-L'
export const MODES: Mode[] = ['one', 'alone', 'both', 'both-L', 'pick-T', 'pick-L']
type Cast = { T: Person, L: Person | null, B: Person, mode: Mode }
type Sent = { o: any, from: Person }
/** `deliveries`: every envelope handed to a device, with what the device made of it; `lost`: an envelope nobody
 *  running held the address of; `unsettled`: the rounds ran out while documents still moved */
type Log = {
  sent: Array<{ who: string, type: string, bytes: string, digest: string }>, refused: string[], taken: string[],
  /** `digest`: of the document delivered; `confirms`: for an acknowledgement, the documents the receiver marked as
   *  delivered when it took it */
  deliveries: Array<{ to: string, from: string, type: string, bytes: string, digest: string, verdict: string, confirms: string[] }>, lost: string[], unsettled: boolean,
  /** for an acknowledgement, by its digest: the document whose taking produced it, where the run saw that */
  ackFor: Map<string, string>,
}
const log0 = (ackFor = new Map<string, string>()): Log => ({ sent: [], refused: [], taken: [], deliveries: [], lost: [], unsettled: false, ackFor })
export type Row = Record<string, string>
const DAY = 86_400_000, DAYS = 5

/** An envelope as a text that is the same exactly when its fields are: the members of every object in the order of
 *  their names. (A copied store can hand an envelope's fields out in another order.) */
const same = (x: unknown): string => JSON.stringify(x, (_k, v) => (v !== null && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, v[k]])) : v))
const who = (c: Cast, p: Person): string => (p === c.B ? 'friend' : p === c.T ? 'phone' : 'laptop')
const bad = (got: any): boolean => got.disposition !== 'unique' && got.disposition !== 'duplicate-known'
/** the devices of the person that run in this mode, in the order the carrier serves them */
const mine = (c: Cast): Person[] => (c.mode === 'one' ? [c.T] : c.mode === 'alone' ? [c.L!] : c.mode === 'both' || c.mode === 'pick-T' ? [c.T, c.L!] : [c.L!, c.T])
/** an envelope for the person's address goes to one device only */
const picked = (c: Cast): boolean => c.mode === 'pick-T' || c.mode === 'pick-L'

/** Delivers `first` and all it causes to the running devices that hold the address, in the carrier's order; where
 *  the carrier lets one device pick up, to the first of them only. */
async function settle (c: Cast, first: Sent[], log: Log, rounds = 14, step = 10_000): Promise<void> {
  const people = [...mine(c), c.B]
  let out: Sent[] = first.filter((s) => people.includes(s.from))
  for (let r = 0; r < rounds; r++) {
    const when = tick(step)
    for (const p of people) for (const o of (await p.h.resume(clk(p, when))).outbound) out.push({ o, from: p })
    if (!out.length) return
    while (out.length) {
      const { o, from } = out.shift() as Sent
      const bytes = same(o.envelope)
      log.sent.push({ who: who(c, from), type: short(o.type), bytes, digest: o.digest })
      let holders: Person[] = []
      for (const to of people) if (to !== from && Object.hasOwn((await to.read()).addresses.keys, o.envelope.rkid)) holders.push(to)
      if (picked(c) && holders.length > 1) holders = holders.slice(0, 1)
      if (!holders.length) log.lost.push(`${who(c, from)} ${short(o.type)}`)
      for (const to of holders) {
        const got = await to.h.receive(o.envelope, clk(to, when))
        const verdict = bad(got) ? `refused: ${got.reason ?? got.disposition}${got.ref ? ' ' + got.ref : ''}` : got.disposition
        const confirms = bad(got) ? [] : ev(got, 'delivery.status').filter((e: any) => e.status === 'delivered').map((e: any) => e.digest as string)
        log.deliveries.push({ to: who(c, to), from: who(c, from), type: short(o.type), bytes, digest: o.digest, verdict, confirms })
        if (bad(got)) log.refused.push(`${who(c, to)} refuses ${who(c, from)}'s ${short(o.type)} (${verdict.slice(9)})`)
        else {
          if (to !== c.B) log.taken.push(`${who(c, to)} takes ${short(o.type)} (${got.disposition})`)
          for (const x of got.outbound) {
            // an acknowledgement that comes of taking this document is for this document
            if (short(x.type).startsWith('delivery-ack/') && !short(o.type).startsWith('delivery-ack/') && !log.ackFor.has(x.digest)) log.ackFor.set(x.digest, o.digest)
            out.push({ o: x, from: to })
          }
        }
      }
    }
  }
  log.unsettled = true
}

const count = (xs: string[]): string => {
  const m = new Map<string, number>()
  for (const x of xs) m.set(x, (m.get(x) ?? 0) + 1)
  return [...m].sort().map(([k, n]) => (n > 1 ? `${k} ×${n}` : k)).join('; ') || 'nothing'
}
/** What was sent, by sender and type; a laptop's envelope that is, field for field, one the phone sent is marked. */
function sentRow (log: Log): string {
  const phone = new Set(log.sent.filter((s) => s.who === 'phone').map((s) => s.bytes))
  return count(log.sent.map((s) => `${s.who} ${s.type}${s.who === 'laptop' && phone.has(s.bytes) ? ' (the phone\'s very envelope)' : ''}`))
}
const from = (P: Person, r: any): Sent[] => r.outbound.map((o: any) => ({ o, from: P }))
/** A delivery of the setup, by hand: what the receiver gives out stays in its hand. A refusal ends the scenario
 *  before the phone is copied. */
async function handed (to: Person, envelope: any): Promise<Sent[]> {
  const got = await to.h.receive(envelope, clk(to, tick()))
  if (bad(got)) throw new Error(`the setup's delivery is refused: ${got.reason ?? got.disposition}`)
  return from(to, got)
}
const founded = async (P: Person): Promise<string> => ev(ok(await P.h.foundGroup({ name: 'Garden' }, at(P))), 'group.founded')[0].groupId
const invitePrompt = async (P: Person, g: string): Promise<any> => (await P.h.prompts()).find((p: any) => p.kind === 'group-invite' && p.groupId === g)
const owing = async (P: Person): Promise<string> => { const s = await P.read(); return `${Object.keys(s.duties ?? {}).length} duties, ${Object.keys(s.outbox ?? {}).length} in the outbox` }
const shows = async (P: Person): Promise<any> => ({
  contacts: (await P.h.contacts()).map((x: any) => ({ v: x.verification, given: x.trust.given, received: x.trust.received, pending: x.trust.pending, name: x.displayName })),
  groups: (await P.h.groups()).map((g: any) => `${g.phase}/${g.members.length}/${g.pending.length}`),
  relationships: Object.keys((await P.read()).relationships ?? {}).length,
  inbox: (await P.h.inbox()).map((m: any) => m.text).sort(),
  prompts: (await P.h.prompts()).map((p: any) => p.kind).sort(),
})

/** A scenario: `before` brings the phone to its state and returns what the phone still holds in its hand (documents
 *  it produced and has not given to the carrier); the laptop is then copied; `after` is what happens next. `act`
 *  names the device that acts for the person in `after`: the phone, or the laptop where the phone is off. */
type Scenario = {
  open: boolean
  before?: (T: Person, B: Person, a: any, b: any, log: Log, quiet: Cast) => Promise<Sent[]>
  after?: (c: Cast, a: any, b: any, log: Log, act: Person) => Promise<void>
}
export const SCENARIOS: Record<string, Scenario> = {
  // ---- the phone is at rest when it is copied
  'at rest; nothing happens for a week': { open: false, after: async (c, _a, _b, log) => { tick(7 * DAY); await settle(c, [], log, 3, 0) } },
  'at rest; the friend writes a message': { open: false, after: async (c, _a, b, log) => { await settle(c, from(c.B, ok(await c.B.h.sendMessage(b.id, 'hello', at(c.B)))), log) } },
  'at rest; the friend trusts': { open: false, after: async (c, _a, b, log) => { await settle(c, from(c.B, ok(await c.B.h.trust(b.id, at(c.B)))), log) } },
  'at rest; the friend sets a profile': {
    open: false,
    before: async (_T, B, _a, b, log, quiet) => { await settle(quiet, from(B, ok(await B.h.setClass(b.id, 'profile', 'on', at(B)))), log); return [] },
    after: async (c, _a, _b, log) => { await settle(c, from(c.B, ok(await c.B.h.setProfile({ name: 'Bea B.' }, at(c.B)))), log) },
  },
  'at rest; the friend invites into a group; the person accepts on one device': {
    open: false,
    after: async (c, _a, b, log, act) => {
      const g = await founded(c.B)
      await settle(c, from(c.B, ok(await c.B.h.invite(g, b.id, at(c.B)))), log)
      const p = await invitePrompt(act, g)
      if (!p) { log.refused.push('the acting device holds no invitation'); return }
      await settle(c, from(act, ok(await act.h.decide(p.id, 'accept', at(act)))), log)
    },
  },
  'at rest in a group the person founded; the friend asks for its log': {
    open: false,
    before: async (T, B, a, _b, log, quiet) => {
      const g = await founded(T)
      await settle(quiet, from(T, ok(await T.h.invite(g, a.id, at(T)))), log)
      await settle(quiet, from(B, ok(await B.h.decide((await invitePrompt(B, g)).id, 'accept', at(B)))), log)
      return []
    },
    after: async (c, _a, _b, log) => {
      const g = (await c.B.h.groups())[0].id
      await settle(c, from(c.B, ok(await c.B.h.syncGroups({ when: clk(c.B, tick()), groupId: g }))), log)
    },
  },
  'at rest; the person writes a message on one device': { open: false, after: async (c, a, _b, log, act) => { await settle(c, from(act, ok(await act.h.sendMessage(a.id, 'hi', at(act)))), log) } },
  // ---- something is open on the phone when it is copied
  'a message written and not yet given to the carrier': { open: true, before: async (T, _B, a) => from(T, ok(await T.h.sendMessage(a.id, 'hi', at(T)))) },
  'a message taken from the friend, its acknowledgement not yet given to the carrier': {
    open: true,
    before: async (T, B, _a, b) => {
      const sent = ok(await B.h.sendMessage(b.id, 'hello', at(B)))
      const out: Sent[] = []
      for (const o of sent.outbound) out.push(...await handed(T, o.envelope))
      return out
    },
  },
  'trust given and not yet given to the carrier': { open: true, before: async (T, _B, a) => from(T, ok(await T.h.trust(a.id, at(T)))) },
  'trust given, delivered, not yet acknowledged': {
    open: true,
    before: async (T, B, a) => {
      const r = ok(await T.h.trust(a.id, at(T)))
      // the friend takes it; what the friend answers stays in the friend's hand
      const held: Sent[] = []
      for (const o of r.outbound) held.push(...await handed(B, o.envelope))
      return held
    },
  },
  'a profile set and not yet given to the carrier': {
    open: true,
    before: async (T, _B, a, _b, log, quiet) => {
      await settle(quiet, from(T, ok(await T.h.setClass(a.id, 'profile', 'on', at(T)))), log)
      return from(T, ok(await T.h.setProfile({ name: 'Ada' }, at(T))))
    },
  },
  'an invitation issued and not yet given to the carrier; the friend accepts': {
    open: true,
    before: async (T, _B, a) => from(T, ok(await T.h.invite(await founded(T), a.id, at(T)))),
    after: async (c, _a, _b, log) => {
      // (the phone's invitation first: the laptop's clock is ahead, so its invitation runs out later; the library
      // lists them by an id it draws)
      const ps = (await c.B.h.prompts()).filter((p: any) => p.kind === 'group-invite').sort((x: any, y: any) => Number(x.expiresAt) - Number(y.expiresAt))
      log.taken.push(`the friend holds ${ps.length} invitation(s)`)
      for (const p of ps) {
        const d = await c.B.h.decide(p.id, 'accept', at(c.B))
        if (d.ok) await settle(c, from(c.B, d), log)
        else log.taken.push(`the friend cannot accept an invitation it holds: ${d.code ?? d.reason ?? 'refused'}`)
      }
    },
  },
  'an invitation of the friend waits for the person; the person accepts on one device': {
    open: true,
    before: async (T, B, _a, b, log, quiet) => { await settle(quiet, from(B, ok(await B.h.invite(await founded(B), b.id, at(B)))), log); return [] },
    after: async (c, _a, _b, log, act) => {
      const p = (await act.h.prompts()).find((x: any) => x.kind === 'group-invite')
      if (!p) { log.refused.push('the acting device holds no invitation'); return }
      await settle(c, from(act, ok(await act.h.decide(p.id, 'accept', at(act)))), log)
    },
  },
}

/** The device the person acts on after the copy: the phone; the laptop where the phone is off or where the
 *  laptop is the one that picks up. */
const acting = (c: Cast): Person => (c.mode === 'alone' || c.mode === 'pick-L' ? c.L! : c.T)

/** A scenario that begins before two persons met: the phone showed a card. */
const CARD = 'a card shown; a stranger scans it; the person confirms on one device'

/** What a run says, read from its deliveries. `X Y` is a document of kind Y sent by X. */
export type Facts = {
  /** the kinds of which the laptop sent an envelope that is, field for field, one the phone sent in this run; and
   *  those of which it sent one that matches none the phone sent in this run (copied with the store, or made: the
   *  run cannot tell) */
  same: string[], unmatched: string[]
  /** what the friend made of every document of the person: `laptop star/0.2 (own): refused: … RLTP-TRU-5150` */
  atFriend: string[]
  /** every refusal at the friend of a document of one device, with the delivery of the same kind from the sister
   *  device that came last before it, in the order they arrived: `star/0.2: phone unique, then laptop refused` */
  conflicts: string[]
  /** what a device of the person refused of the friend's: `laptop delivery-ack/0.1` */
  refusedOfFriend: string[]
  /** per day after the scenario, what each device of the person sent, acknowledgements apart: `day 1: laptop star/0.2` */
  repeated: string[]
  /** Every acknowledgement a device took, by what it marked there against the document it is for: `its document`
   *  (exactly that one), `nothing` (no document newly marked as delivered), `another document`, or `origin not
   *  seen` (the run did not see what it is for: produced before the copy, or in the meeting). With sender, taker
   *  and the taker's verdict: `laptop to friend (unique): nothing`. */
  acks: string[]
  /** envelopes nobody took, and whether the run came to rest */
  lost: string[], unsettled: boolean
  /** every document that is no acknowledgement, at the end; documents that fared alike are one entry */
  documents: Fate[]
}
/** What became of a document: who sent it; what each device that knows it as sent holds of its delivery
 *  (`submitted`, `delivered`, …); who took it and who refused it; whose acknowledgement, taken by whom, marked it as
 *  delivered (`friend to phone`). Only documents sent after the copy are followed: one taken before it is not. */
export type Fate = {
  kind: string, senders: string[], held: Record<string, string>, takers: string[], refusers: string[], confirmed: string[]
  /** the acknowledgements for this document that a sender of it took, in the order they arrived: who sent each and
   *  whether the sender marked the document as delivered when it took it (`phone marked`, `laptop nothing`); the
   *  same line twice in a row is kept once */
  acknowledged: string[]
  /** per device that sent it, on how many of the days after it sent it again */
  again: Record<string, number>
}
const uniq = (xs: string[]): string[] => [...new Set(xs)].sort()
/** Read from the deliveries in the order they were made, before anything is condensed. */
function conflicts (deliveries: Log['deliveries']): string[] {
  const out: string[] = []
  deliveries.forEach((d, i) => {
    if (d.to !== 'friend' || d.from === 'friend' || !d.verdict.startsWith('refused')) return
    const sister = d.from === 'phone' ? 'laptop' : 'phone'
    const before = deliveries.slice(0, i).reverse().find((e) => e.to === 'friend' && e.from === sister && e.type === d.type)
    out.push(`${d.type}: ${before ? `${sister} ${before.verdict.startsWith('refused') ? 'refused' : before.verdict}` : `nothing of the ${sister}`}, then ${d.from} refused`)
  })
  return out
}
/** What became of every document that is no acknowledgement, read from the deliveries and, at the end, from what
 *  each device holds of the document's delivery. */
async function documents (c: Cast, now: Log, days: Log[]): Promise<Fate[]> {
  const logs = [now, ...days], sent = logs.flatMap((l) => l.sent), delivered = logs.flatMap((l) => l.deliveries)
  const out = new Map<string, Fate>()
  for (const digest of new Set(sent.filter((x) => !x.type.startsWith('delivery-ack/')).map((x) => x.digest))) {
    const held: Record<string, string> = {}
    for (const p of [...mine(c), c.B].sort((x, y) => (who(c, x) < who(c, y) ? -1 : 1))) { const item = (await p.h.deliveryStatus(digest)).items[0]; if (item) held[who(c, p)] = item.status }
    const fate: Fate = {
      kind: sent.find((x) => x.digest === digest)!.type,
      senders: uniq(sent.filter((x) => x.digest === digest).map((x) => x.who)),
      held,
      takers: uniq(delivered.filter((d) => d.digest === digest && !d.verdict.startsWith('refused')).map((d) => d.to)),
      refusers: uniq(delivered.filter((d) => d.digest === digest && d.verdict.startsWith('refused')).map((d) => d.to)),
      confirmed: uniq(delivered.filter((d) => d.confirms.includes(digest)).map((d) => `${d.from} to ${d.to}`)),
      acknowledged: delivered.filter((d) => d.type.startsWith('delivery-ack/') && !d.verdict.startsWith('refused') && now.ackFor.get(d.digest) === digest)
        .map((d) => `${d.from} ${d.confirms.includes(digest) ? 'marked' : 'nothing'}`).filter((x, i, xs) => x !== xs[i - 1]),
      again: Object.fromEntries(uniq(days.flatMap((l) => l.sent).filter((x) => x.digest === digest).map((x) => x.who)).map((w) => [w, days.filter((l) => l.sent.some((x) => x.digest === digest && x.who === w)).length])),
    }
    out.set(JSON.stringify(fate), fate)
  }
  return [...out.keys()].sort().map((k) => out.get(k)!)
}

function facts (now: Log, days: Log[]): Omit<Facts, 'documents'> {
  const logs = [now, ...days]
  const phone = new Set(logs.flatMap((l) => l.sent).filter((x) => x.who === 'phone').map((x) => x.bytes))
  const laptop = logs.flatMap((l) => l.sent).filter((x) => x.who === 'laptop')
  // (where the envelope is one the phone sent in this run, that is said; where none of the phone's matches, nothing
  // is said about where the laptop has it from: copied with the store, or made)
  const kind = (d: { from: string, bytes: string }): string => (d.from === 'laptop' && phone.has(d.bytes) ? ' (the phone\'s very envelope)' : '')
  return {
    same: uniq(laptop.filter((x) => phone.has(x.bytes)).map((x) => x.type)),
    unmatched: uniq(laptop.filter((x) => !phone.has(x.bytes)).map((x) => x.type)),
    atFriend: uniq(logs.flatMap((l) => l.deliveries).filter((d) => d.to === 'friend').map((d) => `${d.from} ${d.type}${kind(d)}: ${d.verdict}`)),
    conflicts: uniq(conflicts(logs.flatMap((l) => l.deliveries))),
    refusedOfFriend: uniq(logs.flatMap((l) => l.deliveries).filter((d) => d.from === 'friend' && d.verdict.startsWith('refused')).map((d) => `${d.to} ${d.type}`)),
    repeated: days.flatMap((l, i) => uniq(l.sent.filter((x) => x.who !== 'friend' && !x.type.startsWith('delivery-ack/')).map((x) => `day ${i + 1}: ${x.who} ${x.type}`))),
    acks: uniq(logs.flatMap((l) => l.deliveries).filter((d) => d.type.startsWith('delivery-ack/') && !d.verdict.startsWith('refused')).map((d) => {
      const is = now.ackFor.get(d.digest)
      const marks = is === undefined ? (d.confirms.length === 0 ? 'nothing' : 'origin not seen') : d.confirms.length === 0 ? 'nothing' : d.confirms.length === 1 && d.confirms[0] === is ? 'its document' : 'another document'
      return `${d.from} to ${d.to} (${d.verdict}): ${marks}`
    })),
    lost: uniq(logs.flatMap((l) => l.lost)), unsettled: logs.some((l) => l.unsettled),
  }
}

async function run (name: string, fill: number, mode: Mode): Promise<{ row: Row, facts: Facts }> {
  const ackFor = new Map<string, string>()
  const now = log0(ackFor)
  let c: Cast, held: Sent[] = []
  if (name === CARD) {
    const T = await mk(fill), B = await mk(fill + 1)
    const shown = ok(await T.h.show(at(T, { name: 'Al' })))
    c = { T, L: mode === 'one' ? null : await copyOf(T), B, mode }
    await settle(c, from(B, ok(await B.h.scan(ev(shown, 'encounter.shown')[0].card, at(B, { name: 'Bea' })))), now)
    const act = acting(c)
    const p = (await act.h.prompts()).find((x: any) => x.kind === 'encounter-confirm')
    if (p) await settle(c, from(act, ok(await act.h.decide(p.id, 'accept', at(act)))), now)
    else now.refused.push('the acting device holds no question')
  } else {
    const s = SCENARIOS[name]!
    const T = await mk(fill), B = await mk(fill + 1)
    const { a, b } = await met(T, B)
    const setup = log0(ackFor)
    if (s.before) held = await s.before(T, B, a, b, setup, { T, L: null, B, mode: 'one' })
    if (setup.refused.length) throw new Error(`${name}: the setup refuses: ${setup.refused.join('; ')}`)
    c = { T, L: mode === 'one' ? null : await copyOf(T), B, mode }
    // what the phone held in its hand reaches the carrier only if the phone runs; the friend's hand always does
    await settle(c, held, now)
    if (s.after) await s.after(c, a, b, now, acting(c))
  }
  const days: Log[] = []
  const start = tick(0)
  for (let d = 0; d < DAYS; d++) { tick(DAY); days.push(log0(ackFor)); await settle(c, [], days[d]!, 6, 0) }
  const later: Log = { ...log0(ackFor), sent: days.flatMap((l) => l.sent), refused: days.flatMap((l) => l.refused) }
  if (tick(0) - start !== DAYS * DAY) throw new Error(`observed ${(tick(0) - start) / DAY} days, not ${DAYS}`)
  const row: Row = {
    sent: sentRow(now),
    refused: count(now.refused),
    'taken by the person\'s devices': count(now.taken),
    [`sent in the ${DAYS} days after`]: sentRow(later),
    [`refused in the ${DAYS} days after`]: count(later.refused),
    'the friend shows': JSON.stringify(await shows(c.B)),
    'the friend still owes': await owing(c.B),
  }
  for (const P of mine(c)) { row[`the ${who(c, P)} shows`] = JSON.stringify(await shows(P)); row[`the ${who(c, P)} still owes`] = await owing(P) }
  return { row, facts: { ...facts(now, days), documents: await documents(c, now, days) } }
}

export type Measured = Record<string, { open: boolean, rows: Record<Mode, Row>, facts: Record<Mode, Facts>, friend: Record<Mode, { shows: boolean, owes: boolean }>, devicesDiffer: Mode[] }>
/** Every scenario in its six runs, what they say, and against the run with one device: whether the friend shows
 *  the same and still holds the same number of things to send; and in which runs the two devices show different
 *  things. */
export async function measure (): Promise<Measured> {
  const out: Measured = {}
  let fill = 0x41
  for (const name of [...Object.keys(SCENARIOS), CARD]) {
    try {
      const rows = {} as Record<Mode, Row>, fs = {} as Record<Mode, Facts>
      for (const mode of MODES) { const r = await run(name, fill, mode); fill += 2; rows[mode] = r.row; fs[mode] = r.facts }
      const friend = {} as Record<Mode, { shows: boolean, owes: boolean }>
      for (const mode of MODES) friend[mode] = { shows: rows[mode]['the friend shows'] === rows.one['the friend shows'], owes: rows[mode]['the friend still owes'] === rows.one['the friend still owes'] }
      out[name] = {
        open: name === CARD || SCENARIOS[name]!.open, rows, facts: fs, friend,
        devicesDiffer: MODES.filter((m) => rows[m]['the laptop shows'] !== undefined && rows[m]['the phone shows'] !== undefined && rows[m]['the phone shows'] !== rows[m]['the laptop shows']),
      }
    } catch (e) { (e as Error).message = `${name}: ${(e as Error).message}`; throw e }
  }
  return out
}
