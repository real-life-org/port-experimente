// What a second holder over the same seed gives out by itself. Before a
// laptop is paired (PAIRING, the next cut), this measures the thing the
// pairing will make: a holder over the phone's seed and a copy of the
// phone's store, against the published library (0.42.0). The library says
// never to give one seed to two stores; this says what happens when one
// does, document type by document type.
//
// Every scenario brings the phone (T) to a state, quiet or with something
// open, copies it to the laptop (L), lets something happen, and observes
// for five days. It runs three times:
//
//   one     no laptop: what one device does (the measure)
//   alone   the laptop runs and the phone is off: the copy acts for the person
//   both    both run; the carrier hands an envelope to every device that
//           holds its address, as the stand-in of the earlier benches does
//
// Three things are told apart for every document the laptop sends: it is
// the very document the phone sent (the same bytes: a repetition); it is
// a second document for the same cause (other bytes); or nothing leaves
// and an input still takes effect on the laptop. What the friend (B)
// answers is recorded per sender, and what the friend shows in the end is
// compared with the run with one device.
import { at, clk, copyOf, ev, met, mk, ok, short, tick, type Person } from './fixture'

/* eslint-disable @typescript-eslint/no-explicit-any */
export type Mode = 'one' | 'alone' | 'both'
type Cast = { T: Person, L: Person | null, B: Person, mode: Mode }
type Sent = { o: any, from: Person }
type Log = { sent: Array<{ who: string, type: string, bytes: string }>, refused: string[], taken: string[], verdicts: Array<{ to: string, from: string, type: string, why: string }> }
const log0 = (): Log => ({ sent: [], refused: [], taken: [], verdicts: [] })
export type Row = Record<string, string>
const DAY = 86_400_000, DAYS = 5

const who = (c: Cast, p: Person): string => (p === c.B ? 'friend' : p === c.T ? 'phone' : 'laptop')
const bad = (got: any): boolean => got.disposition !== 'unique' && got.disposition !== 'duplicate-known'
/** the devices of the person that run in this mode */
const mine = (c: Cast): Person[] => (c.mode === 'one' ? [c.T] : c.mode === 'alone' ? [c.L!] : [c.T, c.L!])

/** Delivers `first` and all it causes to every running device that holds the address, the phone before the
 *  laptop. Logs every document sent, every refusal, and every document a device of the person took. */
async function settle (c: Cast, first: Sent[], log: Log, rounds = 14, step = 10_000): Promise<void> {
  const people = [...mine(c), c.B]
  let out: Sent[] = first.filter((s) => people.includes(s.from))
  for (let r = 0; r < rounds; r++) {
    const when = tick(step)
    for (const p of people) for (const o of (await p.h.resume(clk(p, when))).outbound) out.push({ o, from: p })
    if (!out.length) break
    while (out.length) {
      const { o, from } = out.shift() as Sent
      log.sent.push({ who: who(c, from), type: short(o.type), bytes: JSON.stringify(o.envelope) })
      for (const to of people) {
        if (to === from || !Object.hasOwn((await to.read()).addresses.keys, o.envelope.rkid)) continue
        // a device of the person does not take what its sister sent to the friend: the carrier holds the friend's address
        const got = await to.h.receive(o.envelope, clk(to, when))
        if (bad(got)) {
          const why = `${got.reason ?? got.disposition}${got.ref ? ' ' + got.ref : ''}`
          log.refused.push(`${who(c, to)} refuses ${who(c, from)}'s ${short(o.type)} (${why})`)
          log.verdicts.push({ to: who(c, to), from: who(c, from), type: short(o.type), why })
        }
        else {
          if (to !== c.B) log.taken.push(`${who(c, to)} takes ${short(o.type)} (${got.disposition})`)
          for (const x of got.outbound) out.push({ o: x, from: to })
        }
      }
    }
  }
}

const count = (xs: string[]): string => {
  const m = new Map<string, number>()
  for (const x of xs) m.set(x, (m.get(x) ?? 0) + 1)
  return [...m].sort().map(([k, n]) => (n > 1 ? `${k} ×${n}` : k)).join('; ') || 'nothing'
}
/** What was sent, by sender and type; a laptop's document that is, byte for byte, one the phone sent is marked. */
function sentRow (log: Log): string {
  const phone = new Set(log.sent.filter((s) => s.who === 'phone').map((s) => s.bytes))
  return count(log.sent.map((s) => `${s.who} ${s.type}${s.who === 'laptop' && phone.has(s.bytes) ? ' (the phone\'s very document)' : ''}`))
}
const from = (P: Person, r: any): Sent[] => r.outbound.map((o: any) => ({ o, from: P }))
const founded = async (P: Person): Promise<string> => ev(ok(await P.h.foundGroup({ name: 'Garden' }, at(P))), 'group.founded')[0].groupId
const invitePrompt = async (P: Person, g: string): Promise<any> => (await P.h.prompts()).find((p: any) => p.kind === 'group-invite' && p.groupId === g)
const owing = async (P: Person): Promise<string> => { const s = await P.read(); return `${Object.keys(s.duties ?? {}).length} duties, ${Object.keys(s.outbox ?? {}).length} in the outbox` }
const shows = async (P: Person): Promise<any> => ({
  contacts: (await P.h.contacts()).map((x: any) => ({ v: x.verification, given: x.trust.given, received: x.trust.received, pending: x.trust.pending, name: x.displayName })),
  groups: (await P.h.groups()).map((g: any) => `${g.phase}/${g.members.length}/${g.pending.length}`),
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
      for (const o of sent.outbound) out.push(...from(T, await T.h.receive(o.envelope, clk(T, tick()))))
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
      for (const o of r.outbound) held.push(...from(B, await B.h.receive(o.envelope, clk(B, tick()))))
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
      for (const p of ps) { const d = await c.B.h.decide(p.id, 'accept', at(c.B)); if (d.ok) await settle(c, from(c.B, d), log) }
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

/** A scenario that begins before two persons met: the phone showed a card. */
const CARD = 'a card shown; a stranger scans it; the person confirms on one device'

/** What a run says about the laptop, by document type. */
export type Facts = {
  /** types of which the laptop sent the phone's very document, and types of which it sent a document of its own */
  same: string[], own: string[]
  /** what the friend refused of the laptop's, with the reason */
  refusedByFriend: Record<string, string>
  /** what a device of the person refused of the friend's: `laptop delivery-ack/0.1` */
  refusedOfFriend: string[]
  /** what the laptop sent again in the days after, acknowledgements apart */
  repeated: string[]
}
const uniq = (xs: string[]): string[] => [...new Set(xs)].sort()
function facts (now: Log, later: Log): Facts {
  const phone = new Set([...now.sent, ...later.sent].filter((x) => x.who === 'phone').map((x) => x.bytes))
  const laptop = [...now.sent, ...later.sent].filter((x) => x.who === 'laptop')
  return {
    same: uniq(laptop.filter((x) => phone.has(x.bytes)).map((x) => x.type)),
    own: uniq(laptop.filter((x) => !phone.has(x.bytes)).map((x) => x.type)),
    refusedByFriend: Object.fromEntries([...now.verdicts, ...later.verdicts].filter((v) => v.to === 'friend' && v.from === 'laptop').map((v) => [v.type, v.why]).sort()),
    refusedOfFriend: uniq([...now.verdicts, ...later.verdicts].filter((v) => v.from === 'friend').map((v) => `${v.to} ${v.type}`)),
    repeated: uniq(later.sent.filter((x) => x.who === 'laptop' && !x.type.startsWith('delivery-ack/')).map((x) => x.type)),
  }
}

async function run (name: string, fill: number, mode: Mode): Promise<{ row: Row, facts: Facts }> {
  const now = log0()
  let c: Cast, held: Sent[] = []
  if (name === CARD) {
    const T = await mk(fill), B = await mk(fill + 1)
    const shown = ok(await T.h.show(at(T, { name: 'Al' })))
    c = { T, L: mode === 'one' ? null : await copyOf(T), B, mode }
    await settle(c, from(B, ok(await B.h.scan(ev(shown, 'encounter.shown')[0].card, at(B, { name: 'Bea' })))), now)
    const act = mode === 'alone' ? c.L! : T
    const p = (await act.h.prompts()).find((x: any) => x.kind === 'encounter-confirm')
    if (p) await settle(c, from(act, ok(await act.h.decide(p.id, 'accept', at(act)))), now)
    else now.refused.push('the acting device holds no question')
  } else {
    const s = SCENARIOS[name]!
    const T = await mk(fill), B = await mk(fill + 1)
    const { a, b } = await met(T, B)
    const setup = log0()
    if (s.before) held = await s.before(T, B, a, b, setup, { T, L: null, B, mode: 'one' })
    if (setup.refused.length) throw new Error(`${name}: the setup refuses: ${setup.refused.join('; ')}`)
    c = { T, L: mode === 'one' ? null : await copyOf(T), B, mode }
    // what the phone held in its hand reaches the carrier only if the phone runs; the friend's hand always does
    await settle(c, held, now)
    if (s.after) await s.after(c, a, b, now, mode === 'alone' ? c.L! : T)
  }
  const later = log0()
  const start = tick(0)
  for (let d = 0; d < DAYS; d++) { tick(DAY); await settle(c, [], later, 6, 0) }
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
  return { row, facts: facts(now, later) }
}

export type Measured = Record<string, { open: boolean, one: Row, alone: Row, both: Row, laptop: { alone: Facts, both: Facts }, friendDiffers: { alone: boolean, both: boolean }, devicesDiffer: boolean }>
/** Every scenario in its three runs, what they say about the laptop, and whether the friend ends otherwise than
 *  with one device. */
export async function measure (): Promise<Measured> {
  const out: Measured = {}
  let fill = 0x41
  for (const name of [...Object.keys(SCENARIOS), CARD]) {
    try {
      const one = await run(name, fill, 'one'), alone = await run(name, fill + 2, 'alone'), both = await run(name, fill + 4, 'both')
      fill += 6
      const f = 'the friend shows'
      out[name] = {
        open: name === CARD || SCENARIOS[name]!.open, one: one.row, alone: alone.row, both: both.row, laptop: { alone: alone.facts, both: both.facts },
        friendDiffers: { alone: alone.row[f] !== one.row[f], both: both.row[f] !== one.row[f] }, devicesDiffer: both.row['the phone shows'] !== both.row['the laptop shows'],
      }
    } catch (e) { (e as Error).message = `${name}: ${(e as Error).message}`; throw e }
  }
  return out
}
