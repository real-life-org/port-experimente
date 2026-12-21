// A device that answers for its own work: the rule as a small model
// (own-devices/OWN.md). Nothing here signs, seals or stores; a state is
// plain data and `apply` is the whole rule. One device is modelled, a
// second device of a person ("following") or its first ("main"); the phone,
// the friend and the mediator are what the steps bring in.
//
// What the device does not do here: it reaches no sister device. What it
// owes the sister is written as a debt and stays one.
//
// Every step gives the next state and what crossed a border in it:
//   answer   what the caller is told
//   wrote    the rows of the ONE write of the step (none: nothing durable changed; the run checks that against
//            the state itself)
//   handed   what was given out for the carrier, in order: a message, the phone's work, an acknowledgement, a release
//   called   the calls really made at the carrier (only the step `carry` makes one)
// A step that writes, writes all its rows or none; the model has no state
// between them. What is given out can be taken to the carrier once, by the
// step `carry`, which says what the carrier answered.

export type Role = 'main' | 'following'

/** One channel of a relationship: the own key documents for it are sealed to, the peer's key, and what the
 *  phone says of it. `released`: the phone has finished the encounter this channel came from, so it may carry
 *  messages (decided 20 Dec). `keyHeld`: the own key is still held; a key let go opens nothing any more.
 *  A label names one channel for good: it is never used for another (the model takes that as given). */
export interface Channel { label: string, ownKey: string, peerKey: string, open: boolean, released: boolean, ready: boolean, keyHeld: boolean }
/** A relationship: its channels in the phone's order; the one that leads is the open one. */
export interface Rel { id: string, blocked: boolean, channels: Channel[] }
/** A contact: its id, earlier ids, and its relationships in the phone's order. */
export interface Contact { id: string, aliases: string[], rels: string[] }
/** The contact stock, whole: what the phone says at one revision, for one admission and generation. */
export interface Stock { admission: string, generation: number, rev: number, contacts: Contact[], rels: Rel[] }

/** What was picked up at the mediator, as far as the rule needs it. `toKey`: the own key it is sealed to;
 *  `fromKey`: the peer the check of the document found (the model has no seal: this stands for its result). */
export type Doc =
  | { kind: 'message', digest: string, toKey: string, fromKey: string, mid: string, body: string, sentAt?: number }
  | { kind: 'ack', digest: string, toKey: string, fromKey: string, ref: string }
  | { kind: 'other', digest: string, toKey: string, fromKey: string }

/** The bounds the model has, in small numbers so that a case can reach them. Days are whole numbers on the one
 *  clock. `life`: how long after it was written a message is taken, and how long after it was made a send is
 *  handed out. `ack`: how long after a message was taken its acknowledgement is still given out. `kept`: how
 *  many originals the device keeps for another to decide. `text`: the characters of a message's text. `rows`:
 *  what one write may cost where the work is done in pieces, set before any run: the rows it writes, the entries of
 *  the register of keys it brings in, and its head (the largest single unit seen, a message taken, costs 12). */
export const LIMITS = { life: 30, ack: 30, kept: 3, text: 4096, rows: 14 } as const

export type Step =
  | { t: 'open', as: { installation: string, admission: string, generation: number, role: Role } | null }
  | { t: 'stock', stock: Stock }
  | { t: 'send', act: string, contact: string, text: string, again?: string }
  | { t: 'fetch', fetch: string, doc: Doc }
  | { t: 'released', fetch: string, digest: string, answer: 'released' | 'not_found' | 'lost' }
  | { t: 'read', act: string, lines: string[] }
  | { t: 'act', name: string }
  | { t: 'resume' }
  | { t: 'work' }
  | { t: 'carry', hand: Hand, n: number, answer: 'took' | 'refused' | 'lost' }
  | { t: 'report', hand: Hand, n: number, status: 'delivered' | 'failed' }
  | { t: 'restart' }
  | { t: 'clock', to: number }

/** A send of this device. `retry`: whether it is still handed out, and why not. A finding is another matter
 *  (an entry): a send that was stopped keeps its stop when its acknowledgement comes after all. `back` and
 *  `target` are the send's own way back: the key its acknowledgement comes in on and the key it must come from.
 *  Whether the device can still open what comes in on `back` is not the send's to know: it stands once, in the
 *  device's register of its own keys. `again`: the send was made again for an earlier one that was stopped.
 *  `attempts` counts what was given out, each of which may have reached the carrier; `took`: the attempts the
 *  carrier is known to have taken; `report`: what the carrier said of the latest attempt it reported on (no
 *  finding). */
export interface Send { kind: 'message' | 'work', act: string, contact: string, digest: string, mid: string, label: string, back: string, target: string, at: number, attempts: number, retry: 'running' | 'ended: delivered' | `stopped: ${string}`, again?: string, took?: number[], report?: { n: number, status: string } }
/** One own key as the device knows it: the channel it stood for when a stock last named it, the peer's key, and
 *  whether the key is still held. The register outlives the stock: a relationship that is gone from the stock
 *  does not say its key was let go; only a stock that names the key and says so does, and then for good. */
export interface OwnKey { own: string, peer: string, label: string, held: boolean }
export type Entry =
  | { kind: 'sent', place: number, act: string, digest: string, mid: string, label: string, text: string }
  | { kind: 'got', place: number, digest: string, mid: string, label: string, text: string, original: string }
  | { kind: 'read', place: number, act: string, lines: string[], asked: string[] }
  | { kind: 'finding', place: number, ref: string, act: string, quittance: string, label: string, by: string, proof: Proof }
  | { kind: 'fact', place: number, ref: string, quittance: string, label: string, by: string, proof: Proof }
/** What an acknowledgement was checked against, taken from the one check that passed. `key` and `peer`: the key
 *  it came in on and the key it came from, as checked. `of`: for a finding, the send's own binding it was held
 *  to (the key it gave as its way back, the key it went to); for a fact there is none. `stock`: the revision in
 *  place at the check, the admission and generation of the device that checked, and the day of the check. */
export interface Proof { key: string, peer: string, of?: { back: string, target: string }, stock: number | null, admission: string, generation: number, at: number }

export interface State {
  /** the installation, written once; null: an empty store */
  install: { installation: string, admission: string, generation: number, role: Role } | null
  /** the holder is open over the store (lost at a restart; not durable) */
  open: boolean
  /** an opening found the store not to be this installation's: nothing more happens on it */
  halted: string | null
  stock: Stock | null
  sends: Send[]
  /** completions of receiving: channel label and message id (`pair`), with the digest of the body */
  done: Array<{ key: string, body: string }>
  /** every document digest that got an outcome, with the outcome (a list: a digest is any text) */
  seen: Array<{ digest: string, outcome: string }>
  /** channels on which this device took and showed a message itself */
  earned: string[]
  /** delivery acknowledgements this device owes: the document and the key it goes to */
  owed: Array<{ digest: string, to: string, given: number, at: number, sent?: boolean }>
  entries: Entry[]
  contents: string[]
  /** releases at the mediator that are owed, by pickup and document; `handed`: how often given out */
  tasks: Array<{ fetch: string, digest: string, handed: number }>
  /** originals kept for another to decide, by pickup */
  held: Array<{ fetch: string, doc: Doc, why: 'no ground' | 'not released' | 'the phone\'s' }>
  /** the first own place the sister has not been told (nothing tells her here) */
  toldTo: number
  /** documents seen to be the phone's work, by digest: every pickup of one is kept for the phone, whatever a
   *  later stock says of its key */
  phones: string[]
  /** the device's own keys, as stocks named them */
  keys: OwnKey[]
  /** what was given out and not yet taken to the carrier: each can be carried once. Not durable: after a restart
   *  these are gone, and what is still owed is given out anew. A giving out is told from every other by the duty
   *  it is for and its number, which is counted durably with the duty (the attempt of a send, the giving out of
   *  an acknowledgement or of a release): an order from before a restart is never taken for a new one */
  offers: Offer[]
  /** the day it is: the one clock of the model. It is the world's and not the device's: no step writes it, and
   *  it runs on while the holder is down */
  now: number
  /** releases whose answer came, by pickup and document: the same pickup brought in again owes no release */
  answered: Array<{ fetch: string, digest: string }>
  /** stocks in place whose work is still to be done, oldest first (only where the work is done in pieces) */
  pending: Transition[]
  /** sends the person made while the device was being brought up to date: kept, oldest first, and made by the
   *  device itself when it is up to date, by the checks of that day. `at`: the day the person made it (its life
   *  counts from there). `ended`: it was not sent, and why; it stays, to be shown */
  orders: Array<{ act: string, contact: string, text: string, again?: string, at: number, ended?: string }>
  /** every stock that came into place, in order: its revision, the day, and a mark of its content. What a stock
   *  left behind does not say this once a later stock is in place and its work is done */
  placed: Array<{ rev: number, at: number, stock: string }>
  /** the round a resume is making, where it goes in pieces: what it has still to look at. Not durable: after a
   *  restart a resume starts its round anew */
  tour: { left: Duty[], part: boolean } | null
}
/** A stock that is in place and whose work for what the device has is not done yet: its revision, the day it
 *  came into place, the stock itself, and how far the work is. The work goes in three phases, each unit by unit:
 *  the register of own keys (a channel of the stock), the stops (a send of the device), what is kept (an
 *  original, by its place among those still kept). `i` is the next unit of the phase. */
export interface Transition { rev: number, at: number, stock: Stock, phase: 'keys' | 'stops' | 'kept', i: number }
/** one thing a resume looks at, in the round it is making */
export type Duty = { k: 'send', act: string } | { k: 'ack', digest: string, to: string } | { k: 'task', fetch: string, digest: string }
/** one giving out of a thing for the carrier */
export type Offer = Hand & { n: number }

export const empty = (): State => ({ install: null, open: false, halted: null, stock: null, sends: [], done: [], seen: [], earned: [], owed: [], entries: [], contents: [], tasks: [], held: [], toldTo: 0, phones: [], keys: [], offers: [], now: 0, answered: [], pending: [], placed: [], orders: [], tour: null })
/** what of a state is durable: all of it but whether the holder is open */
export const durable = (st: State): string => JSON.stringify({ ...st, open: undefined, offers: undefined, now: undefined, tour: undefined })

/** The checks of the rule, each of which a run can take away to see which case then fails, and how. */
export interface Checks {
  role: boolean          // a following device refuses the phone's acts
  opening: boolean       // a store is opened only as the installation it is
  released: boolean      // nothing is sent on, and nothing shown from, a channel that is not released
  blocked: boolean       // nothing is sent to, and nothing shown from, a blocked contact
  life: boolean          // a message past its life is not taken, and a send past its life is not handed out
  room: boolean          // an original for which there is no room is not kept, and its pickup is not released
  ready: boolean         // nothing is sent on a channel that is not ready
  again: boolean         // a send is made again only for one that was stopped and is not known to be delivered
  wait: boolean          // while the work on a stock is not done, what may depend on it waits
  queue: boolean         // a send that comes while an earlier one is kept is kept behind it
  own: boolean           // a piece of that work goes by the stock and the day of its own stock, not by today's
  slot: boolean          // the place among what is kept moves on only past an original that stays
  ahead: boolean         // a new stock is held to the keys the stocks still in work will have let go
  last: boolean          // just before the carrier is called, what was given out is held once more to what is owed
  monotone: boolean      // a stock is taken only as a later revision
  whole: boolean         // a stock with a gap is not taken
  stop: boolean          // a stock ends the retries of a send whose channel ended, whose contact is gone or blocked
  end: boolean           // a finding ends the retries of its send
  peer: boolean          // a document counts only from the peer of the channel it came in on
  body: boolean          // a message id that was completed is not taken again with another body
  task: boolean          // an answer ends only the release it answers: this pickup and this document
}
export const ALL: Checks = { role: true, opening: true, released: true, blocked: true, life: true, room: true, ready: true, again: true, wait: true, queue: true, own: true, slot: true, ahead: true, last: true, monotone: true, whole: true, stop: true, end: true, peer: true, body: true, task: true }

/** One thing handed to the carrier. `doc`: the digest of the document (for a release: of the document the pickup
 *  brought); `to`: the key it goes to (for a release: the pickup it releases). */
export interface Hand { what: 'message' | 'work' | 'ack' | 'release', doc: string, to: string }
export const showOffer = (h: Offer): string => `${showHand(h)}, giving out ${h.n}`
export const showHand = (h: Hand): string => (h.what === 'release' ? `release of pickup ${h.to} (${h.doc})` : h.what === 'ack' ? `ack for ${h.doc} → ${h.to}` : `${h.what} ${h.doc} → ${h.to}`)
/** `handed`: what the device gave out for the carrier. `called`: the calls really made at the carrier (only a
 *  step that makes one has it). */
export interface Out { answer: string, wrote: string[], handed: Hand[], called?: Offer[] }
const out = (answer: string, wrote: string[] = [], handed: Hand[] = [], called?: Offer[]): Out => ({ answer, wrote, handed, ...(called ? { called } : {}) })
const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x))
/** a stand-in for a digest: the model needs equal for equal and different for different, nothing more */
export const dig = (...parts: Array<string | number>): string => 'd' + JSON.stringify(parts)
/** a channel and a message id as one key: two different pairs never give the same */
export const pair = (label: string, mid: string): string => JSON.stringify([label, mid])

// ── reading the stock ───────────────────────────────────────────────────

const contactOf = (s: Stock, id: string): Contact | undefined => s.contacts.find((c) => c.id === id || c.aliases.includes(id))
const relOf = (s: Stock, id: string): Rel | undefined => s.rels.find((r) => r.id === id)
/** the channel that leads a relationship: its open one (the phone keeps one open) */
const lead = (r: Rel): Channel | undefined => r.channels.find((c) => c.open)
function channelOfKey (s: Stock | null, ownKey: string): { rel: Rel, ch: Channel } | undefined {
  for (const rel of s?.rels ?? []) for (const ch of rel.channels) if (ch.ownKey === ownKey) return { rel, ch }
  return undefined
}
const channelOfLabel = (s: Stock | null, label: string): { rel: Rel, ch: Channel } | undefined => {
  for (const rel of s?.rels ?? []) for (const ch of rel.channels) if (ch.label === label) return { rel, ch }
  return undefined
}

/** The one choice of a channel for a send, the same on every device: through the contact's relationships in the
 *  phone's order, the first whose leading channel is not blocked, released for messages and ready. Ready: the
 *  stock says so, or this device took a message on exactly this channel. Without one, the reason in this order:
 *  unknown contact, no channel, blocked, not released, not ready. */
export function choose (st: State, contact: string, checks: Checks = ALL): { ok: true, rel: Rel, ch: Channel } | { ok: false, why: string } {
  const s = st.stock
  const c = s ? contactOf(s, contact) : undefined
  if (!s || !c) return { ok: false, why: 'unknown-contact' }
  const leads = c.rels.map((id) => relOf(s, id)).filter((r): r is Rel => r !== undefined).map((rel) => ({ rel, ch: lead(rel) })).filter((x): x is { rel: Rel, ch: Channel } => x.ch !== undefined)
  if (!leads.length) return { ok: false, why: 'no-channel' }
  const free = leads.filter((x) => !checks.blocked || !x.rel.blocked)
  if (!free.length) return { ok: false, why: 'blocked' }
  const let_ = free.filter((x) => !checks.released || x.ch.released)
  if (!let_.length) return { ok: false, why: 'not-released' }
  const ready = let_.find((x) => !checks.ready || x.ch.ready || st.earned.includes(x.ch.label))
  return ready ? { ok: true, ...ready } : { ok: false, why: 'not-ready' }
}

/** why a stock is not whole, or null: every relationship a contact names is there, and every relationship has
 *  its channels with all they say */
export function gap (s: Stock): string | null {
  for (const c of s.contacts) for (const id of c.rels) if (!relOf(s, id)) return `contact ${c.id} names a relationship that is not in the stock`
  // a channel that is open leads a relationship of some contact: one that belongs to no contact could neither be
  // chosen nor be told to have ended
  // within a stock a label, an own key and a peer key each stand for one channel
  for (const k of ['label', 'ownKey', 'peerKey'] as const) {
    const seen = new Set<string>()
    for (const r of s.rels) for (const ch of r.channels) { if (seen.has(ch[k])) return `${k} ${ch[k]} stands for two channels`; seen.add(ch[k]) }
  }
  // an open channel has its key: one that could send and never be answered is no channel (a bound of the
  // model's input; whether the phone can make such a stock is not known)
  for (const r of s.rels) for (const ch of r.channels) if (ch.open && ch.keyHeld === false) return `channel ${ch.label} is open and its key is not held`
  for (const r of s.rels) if (r.channels.some((ch) => ch.open) && !s.contacts.some((c) => c.rels.includes(r.id))) return `relationship ${r.id} has an open channel and belongs to no contact`
  for (const r of s.rels) for (const ch of r.channels) for (const k of ['label', 'ownKey', 'peerKey', 'open', 'released', 'ready', 'keyHeld'] as const) if ((ch as any)[k] === undefined) return `channel of ${r.id} lacks ${k}`
  return null
}
/** the content of a stock, with nothing that depends on how it was written down */
const canon = (x: unknown): unknown => (Array.isArray(x) ? x.map(canon) : x && typeof x === 'object' ? Object.fromEntries(Object.keys(x as object).sort().map((k) => [k, canon((x as any)[k])])) : x)
export const same = (a: Stock, b: Stock): boolean => JSON.stringify(canon(a)) === JSON.stringify(canon(b))
/** a mark of a stock's content: equal for the same content, however it was written down */
export const markOf = (s: Stock): string => dig('stock', JSON.stringify(canon(s)))

/** every try made for the same first send as `one`: the first, and each send made again for one of them */
function triesOf (st: State, one: Send): Send[] {
  const tries = [one]
  for (let grew = true; grew;) {
    grew = false
    for (const x of st.sends) {
      if (tries.includes(x)) continue
      if ((x.again !== undefined && tries.some((t) => t.act === x.again)) || tries.some((t) => t.again === x.act)) { tries.push(x); grew = true }
    }
  }
  return tries
}

/** the two times, each said once: a message or a send is past its life on the day after `life` days from its
 *  day; an acknowledgement is past its time on the day after `ack` days from the day its message was taken */
const pastLife = (now: number, from: number): boolean => now > from + LIMITS.life
const pastAck = (now: number, from: number): boolean => now > from + LIMITS.ack

// ── the rule ────────────────────────────────────────────────────────────

/** the acts a following device has (R1); a main device has every act */
const FOLLOWING = new Set(['send', 'read', 'stock', 'fetch', 'released', 'resume', 'carry', 'report', 'work'])

/** One own key as a channel of a stock says it, brought into a register: known from now on with the channel and
 *  the peer the stock gives it; a key the stock says was let go is let go, for good. Returns the row of that, if
 *  the key was held before. The one way a register changes: for a piece of the work, and for looking ahead. */
function enterKey (keys: OwnKey[], ch: Channel): string | null {
  const k = keys.find((x) => x.own === ch.ownKey)
  if (!k) { keys.push({ own: ch.ownKey, peer: ch.peerKey, label: ch.label, held: ch.keyHeld }); return null }
  k.peer = ch.peerKey; k.label = ch.label
  if (k.held && !ch.keyHeld) { k.held = false; return `key ${k.own} let go` }
  return null
}
/** why a stock ends a running send, or null: the send's channel counts only as a channel of the send's contact
 *  (an earlier id is that contact) */
function stopWhy (s: Stock, x: Send): string | null {
  const at = channelOfLabel(s, x.label)
  const c = contactOf(s, x.contact)
  return !c ? 'the contact is gone' : !at || !at.ch.open || !c.rels.includes(at.rel.id) ? 'the channel has ended' : at.rel.blocked ? 'blocked' : null
}
const channelsOf = (s: Stock): Channel[] => s.rels.flatMap((r) => r.channels)
/** work on a stock is still to be done: what the person is shown as "being brought up to date" */
export const syncing = (st: State): boolean => st.pending.length > 0 || st.orders.some((o) => o.ended === undefined)
/** the same, said of one conversation: every conversation shows it while the device is being brought up to date
 *  (which of them the work will touch is not known before the work is done) */
export function syncingIn (st: State, contact: string): boolean {
  const c = st.stock ? contactOf(st.stock, contact) : undefined
  if (!st.stock || !c) return false
  // while work on a stock is left, which conversation it will touch is not known: every one says so; with only
  // sends kept, the conversations they are for are known, by the ids the contacts have now
  return st.pending.length > 0 || st.orders.some((o) => o.ended === undefined && contactOf(st.stock as Stock, o.contact) === c)
}

/** that the carrier took one giving out, written: with the send its attempt, with the acknowledgement that it
 *  is not owed any more (the other givings out of it are void from here on: if it comes to be owed again, that
 *  is a new giving out, and an older order does not stand for it); for a release there is nothing to write */
function noted (st: State, h: Offer): string[] {
  const wrote: string[] = []
  if (h.what === 'message' || h.what === 'work') { const x = st.sends.find((y) => y.kind === h.what && y.digest === h.doc); if (x) { x.took = [...(x.took ?? []), h.n]; wrote.push(`send ${x.act} carried attempt ${h.n}`) } }
  if (h.what === 'ack') {
    const o = st.owed.find((y) => y.digest === h.doc && y.to === h.to)
    if (o) { o.sent = true; wrote.push(`ack for ${o.digest} carried`) }
    st.offers = st.offers.filter((x) => !(x.what === 'ack' && x.doc === h.doc && x.to === h.to))
  }
  return wrote
}
/** The note of a call the carrier took, written apart from the call: for a call whose note was not written with
 *  it. This is no step: nothing that comes to the device from outside can ask for it. Only the holder that made
 *  the call, and still knows it did, writes it (own-fate.ts), before it does anything else. It makes no call. */
export function noteTaken (before: State, taken: Offer): { state: State, out: Out } {
  const st = clone(before)
  const h = clone(taken)
  if (st.halted !== null) return { state: st, out: out(`halted: ${st.halted}`) }
  if (!st.open || st.install === null) return { state: st, out: out('not open') }
  if (h.what === 'release') return { state: st, out: out('nothing to note') }
  if (h.what === 'ack') {
    const o = st.owed.find((y) => y.digest === h.doc && y.to === h.to)
    if (!o || h.n < 1 || h.n > o.given) return { state: st, out: out('no such giving out') }
    if (o.sent) return { state: st, out: out('noted before') }
    return { state: st, out: out('noted', noted(st, h)) }
  }
  const x = st.sends.find((y) => y.kind === h.what && y.digest === h.doc && y.target === h.to)
  if (!x || h.n < 1 || h.n > x.attempts) return { state: st, out: out('no such giving out') }
  if ((x.took ?? []).includes(h.n)) return { state: st, out: out('noted before') }
  return { state: st, out: out('noted', noted(st, h)) }
}

/** `pieces`: the work a stock leaves for what the device has is done in pieces, by the step `work`, and a resume
 *  goes through what it has to look at one thing at a time. Without it a stock does all its work in its own
 *  step and a resume makes its whole round at once: the same rule, the same units, in the same order. */
export function apply (before: State, step: Step, checks: Checks = ALL, pieces = false): { state: State, out: Out } {
  const st = clone(before)
  // whatever a step gives out can be carried once, as long as the holder stays open
  /** the number of the latest giving out of what a hand names, as it is counted with its duty */
  const number = (h: Hand): number => (h.what === 'ack' ? st.owed.find((o) => o.digest === h.doc && o.to === h.to)?.given
    : h.what === 'release' ? st.tasks.find((t) => t.fetch === h.to && t.digest === h.doc)?.handed
      : st.sends.find((x) => x.kind === h.what && x.digest === h.doc)?.attempts) ?? 0
  const done = (o: Out): { state: State, out: Out } => { if (st.open) st.offers.push(...o.handed.map((h) => ({ ...clone(h), n: number(h) }))); else { st.offers = []; st.tour = null } return { state: st, out: o } }
  /** the next own place: entries are numbered without a gap */
  const place = (): number => st.entries.length + 1
  /** a content is written once: a row only where it was not there */
  const content = (hash: string): string[] => { if (st.contents.includes(hash)) return []; st.contents.push(hash); return [`content ${hash}`] }

  // the clock is the world's: it moves whatever the device does, also while it is down or halted, and never back
  if (step.t === 'clock') { if (!Number.isSafeInteger(step.to) || step.to < st.now) return { state: st, out: out('refused: the clock goes on in whole days and not back') }; st.now = step.to; return { state: st, out: out(`day ${st.now}`) } }
  // a store that was found not to be this installation's: nothing more, whoever asks, a restart too
  if (st.halted !== null && checks.opening) { st.open = false; return done(out(`halted: ${st.halted}`)) }
  if (step.t === 'restart') { st.open = false; return done(out('down')) }

  if (step.t === 'open') {
    // the head of the store is read first; nothing else has happened
    const want = step.as
    if (st.install === null) {
      if (want === null) return done(out('refused: an empty store and no installation to make'))
      st.install = { ...want }; st.open = true
      return done(out('made', [`installation ${want.installation} of ${want.admission}/${want.generation} as ${want.role}`]))
    }
    const miss = want === null ? 'a device\'s store, opened as a single holder'
      : want.installation !== st.install.installation ? 'another installation'
        : want.admission !== st.install.admission || want.generation !== st.install.generation ? 'another admission'
          : want.role !== st.install.role ? 'another role' : null
    if (miss && checks.opening) { st.halted = miss; st.open = false; return done(out(`halted: ${miss}`, [`halt: ${miss}`])) }
    st.open = true
    return done(out('opened'))
  }

  if (!st.open || st.install === null) return done(out('not open'))
  const me = st.install.installation
  const following = st.install.role === 'following'

  type Why = 'no ground' | 'not released' | 'the phone\'s'
  type Examined = Out & { stays?: Why }
  /** What a document comes to on the stock in place. `again`: it is a kept original looked at again, not a pickup:
   *  no release is owed for it, nothing is handed out for it here, and where it is still to be kept the answer
   *  says so (`stays`) and nothing is written. */
  /** the stock and the day a decision goes by: those in place, or, for a piece of work on a stock, those of
   *  that stock */
  let view: { stock: Stock, day: number } | null = null
  const vStock = (): Stock | null => (view ? view.stock : st.stock)
  const vDay = (): number => (view ? view.day : st.now)
  const examine = (fetch: string, doc: Doc, again: boolean): Examined => {
    // one release for one pickup of one document: the same pickup brought in again is the same task, given out again
    const owe = (): { row: string[], hand: Hand[] } => {
      if (again) return { row: [], hand: [] }          // looked at again: no second pickup, so no release of its own
      // the release of this pickup was answered: the same pickup brought in again owes none
      if (st.answered.some((x) => x.fetch === fetch && x.digest === doc.digest)) return { row: [], hand: [] }
      let t = st.tasks.find((x) => x.fetch === fetch && x.digest === doc.digest)
      if (t) t.handed++; else { t = { fetch, digest: doc.digest, handed: 1 }; st.tasks.push(t) }
      return { row: [`task release ${fetch} given out ${t.handed}`], hand: [{ what: 'release', doc: doc.digest, to: fetch }] }
    }
    const ackTo = (to: string): Hand => ({ what: 'ack', doc: doc.digest, to })
    // the same pickup of a document that is kept: kept once; its answer again, and its release given out again.
    // This comes before everything else: what another pickup of the same document has meanwhile come to does not
    // change what this pickup is.
    const kept = again ? undefined : st.held.find((h) => h.fetch === fetch && h.doc.digest === doc.digest)
    if (kept) { const r = owe(); return out(`held: ${kept.why}`, r.row, r.hand) }
    const had = st.seen.find((x) => x.digest === doc.digest)
    if (had) {
      // a document that had its outcome: its own way of repeating, and this pickup is released too
      // the document came again, so its acknowledgement may not have arrived: it is owed again, also where the
      // carrier had taken it, and given out once more
      // (only while its time runs: past that, a repeated document gets no acknowledgement any more)
      const owedAgain = again ? undefined : st.owed.find((o) => o.digest === doc.digest && !pastAck(st.now, o.at))
      const more: string[] = []
      if (owedAgain) { if (owedAgain.sent) { owedAgain.sent = false; more.push(`ack for ${doc.digest} owed again`) } owedAgain.given++; more.push(`ack for ${doc.digest} given out ${owedAgain.given}`) }
      const r = owe()
      return out(`duplicate of: ${had.outcome}`, [...more, ...r.row], again ? [] : [...(owedAgain ? [ackTo(owedAgain.to)] : []), ...r.hand])
    }
    // an acknowledgement that the decision of a kept original comes to owe is not handed out by it (a stock
    // hands nothing out): it is owed, and goes out with what is owed at a resume, or with a pickup that
    // repeats the document
    const settle = (answer: string, wrote: string[], handed: Hand[] = []): Examined => { st.seen.push({ digest: doc.digest, outcome: answer }); const r = owe(); return out(answer, [...wrote, `outcome of ${doc.digest}`, ...r.row], again ? [] : [...handed, ...r.hand]) }
    /** `phone`: the document is seen to be the phone's work; that is written with the keeping, so not where there
     *  is no room to keep it */
    const keep = (why: Why, phone?: string): Examined => {
      const mark = (): string[] => { if (phone === undefined || st.phones.includes(phone)) return []; st.phones.push(phone); return [`the phone's work: ${phone}`] }
      if (again) return { ...out(`held: ${why}`, mark()), stays: why }
      // kept for another to decide: the original, where it came in and the release, in one write; no
      // acknowledgement, and no outcome for the document, so that it can be looked at again
      // no room for one more original: it is not kept, and so its pickup is not released; it stays at the
      // mediator, with no outcome and no acknowledgement, and the same pickup can be brought in again
      if (checks.room && st.held.length >= LIMITS.kept) return out('left at the mediator: no room to keep it')
      st.held.push({ fetch, doc: clone(doc), why })
      const more = mark()
      const r = owe()
      return out(`held: ${why}`, [`held ${fetch} ${doc.digest}`, `debt to the phone: ${doc.digest}`, ...more, ...r.row], r.hand)
    }

    // a document that was seen to be the phone's work is the phone's, for every pickup of it and for good
    if (st.phones.includes(doc.digest)) return keep('the phone\'s')
    // first the ground: the key, whether it still opens, and who the document is from
    const at = channelOfKey(vStock(), doc.toKey)
    const ownKey = st.keys.find((k) => k.own === doc.toKey)
    // An acknowledgement of a send of this device is held to the send: the key the send gave as its way back
    // and the key it went to then. The peer the key has today does not shut it out (a stock may have given the
    // key another peer since). This is for the acknowledgement of that send only: no message and no other
    // document of an earlier peer is taken.
    // The send an acknowledgement names is looked for once, among the messages of this device (the phone's
    // work has no way back), and that one send is what the exception and the finding both go by.
    const named = doc.kind === 'ack' ? st.sends.find((x) => x.kind === 'message' && x.digest === doc.ref) : undefined
    const ofOwnSend = named !== undefined && named.back === doc.toKey && named.target === doc.fromKey
    if (!at) {
      // no channel of the stock in place: a key the device knows from an earlier stock is a ground too, for an
      // acknowledgement and for nothing else (no message is taken on it, and nothing is sent again)
      if (!ownKey) return keep('no ground')
      if (!ownKey.held) return settle('unopened: the key was let go', [])
      // What is no acknowledgement is kept, whoever it is from: the stock in place does not name the channel, so
      // it cannot say that the sender is not its peer (a later stock may name the key with exactly that peer),
      // and a refusal would be for good.
      if (doc.kind !== 'ack') return keep('no ground')
      if (checks.peer && !ofOwnSend && doc.fromKey !== ownKey.peer) return settle('refused: not from the peer of this channel', [])
    } else {
      if (!at.ch.keyHeld) return settle('unopened: the key was let go', [])
      if (checks.peer && !ofOwnSend && doc.fromKey !== at.ch.peerKey) return settle('refused: not from the peer of this channel', [])
    }
    if (doc.kind === 'other') return keep('the phone\'s', doc.digest)
    /** the label the document came in under: the channel's, or the one the key stood for when a stock last named it */
    const label = at ? at.ch.label : ownKey!.label

    if (doc.kind === 'ack') {
      // an acknowledgement fits a send of this device where it names the send, comes in on the key the send gave
      // as its way back and comes from the key the send went to; a retired channel is no hindrance
      const mine = named
      const fits = mine && (!checks.peer || ofOwnSend)
      const p = place()
      if (!mine || !fits) {
        // checked, and no send of this device it fits: kept as what it is, with its original; whose send it
        // acknowledges stays open
        st.entries.push({ kind: 'fact', place: p, ref: doc.ref, quittance: doc.digest, label, by: me, proof: { key: doc.toKey, peer: doc.fromKey, stock: vStock()?.rev ?? null, admission: st.install!.admission, generation: st.install!.generation, at: st.now } })
        return settle('a fact without a send of this device', [`entry ${p} fact`, ...content(doc.digest), `debt to the sister from ${st.toldTo + 1}`])
      }
      st.entries.push({ kind: 'finding', place: p, ref: doc.ref, act: mine.act, quittance: doc.digest, label: mine.label, by: me, proof: { key: doc.toKey, peer: doc.fromKey, of: { back: mine.back, target: mine.target }, stock: vStock()?.rev ?? null, admission: st.install!.admission, generation: st.install!.generation, at: st.now } })
      // a send that runs ends here; one that was stopped keeps its stop, and the finding stands beside it
      const ends = mine.retry === 'running' && checks.end
      if (ends) mine.retry = 'ended: delivered'
      // the other tries made for the same first send have nothing more to do: one that still runs is stopped
      // here, with that reason; delivered is the one that was acknowledged, and no other
      const others: string[] = []
      if (checks.end) for (const t of triesOf(st, mine)) if (t !== mine && t.retry === 'running') { t.retry = 'stopped: another try was delivered'; others.push(`send ${t.act} stopped: another try was delivered`) }
      return settle('delivered', [`entry ${p} finding`, ...content(doc.digest), ...(ends ? [`send ${mine.act} ended: delivered`] : []), ...others, `debt to the sister from ${st.toldTo + 1}`])
    }

    if (!at) return keep('no ground')                  // (not reached: without a channel only an acknowledgement gets here)
    // a message: the channel it came in on, whether that may carry messages yet, then the message, then the block
    if (!at.ch.open) return settle('refused: the channel has ended', [])
    if (!at.ch.released && checks.released) return keep('not released')
    // the time, checked here and nowhere else, for a pickup and for a kept original alike: on the day the
    // message can first be taken (the day of the pickup, or the day the stock that lets it be taken is taken)
    if (checks.life && pastLife(vDay(), doc.sentAt ?? 0)) return settle('refused: the message is past its life', [])
    const key = pair(at.ch.label, doc.mid)
    const known = st.done.find((x) => x.key === key)?.body
    const ack = (): string[] => { st.owed.push({ digest: doc.digest, to: doc.fromKey, given: again ? 0 : 1, at: vDay() }); return [`ack owed for ${doc.digest}`] }
    if (known !== undefined) {
      if (known !== dig('body', doc.body) && checks.body) return settle('refused: the same message id with another body', [])
      return settle('known: acknowledged anew, no second line', ack(), [ackTo(doc.fromKey)])
    }
    st.done.push({ key, body: dig('body', doc.body) })
    if (at.rel.blocked && checks.blocked) return settle('taken, not shown: blocked', [`done ${key}`, ...ack()], [ackTo(doc.fromKey)])
    const first = !st.earned.includes(at.ch.label)
    if (first) st.earned.push(at.ch.label)
    const p = place(), text = dig('text', doc.body)
    st.entries.push({ kind: 'got', place: p, digest: doc.digest, mid: doc.mid, label: at.ch.label, text, original: doc.digest })
    return settle('taken', [`done ${key}`, `entry ${p} got`, ...content(text), ...content(doc.digest), ...ack(), ...(first ? [`earned ${at.ch.label}`] : []), `debt to the sister from ${st.toldTo + 1}`], [ackTo(doc.fromKey)])
  }

  /** how many units a phase of the work on a stock has, as things stand */
  /** the sends a stock can stop: the messages, in the order they were made. While work is left no message is
   *  made, so this list stands still under the work; the phone's work, which a main device goes on doing, is not
   *  in it and so cannot keep the work from getting on */
  const messages = (): Send[] => st.sends.filter((x) => x.kind === 'message')
  const units = (tr: Transition): number => (tr.phase === 'keys' ? channelsOf(tr.stock).length : tr.phase === 'stops' ? messages().length : st.held.length)
  /** brings a transition to its next unit: past the phases that have none left. False: nothing is left of it. */
  const settle = (tr: Transition): boolean => {
    while (tr.i >= units(tr)) { if (tr.phase === 'kept') return false; tr.phase = tr.phase === 'keys' ? 'stops' : 'kept'; tr.i = 0 }
    return true
  }
  /** One unit of the work on the oldest stock that has work left: by that stock and its day. Each unit sees
   *  what the units before it wrote. With the last unit the stock's work is done, in the same write. */
  const piece = (): { rows: string[], progress: string[] } => {
    const tr = st.pending[0] as Transition
    // Where the work of this stock stands was written when there was more to do: the stocks before it have done
    // their work since, and what it pointed at may be gone. So the place is looked for anew. If nothing is left
    // for this stock, the piece is its closing and touches nothing else: one such stock to a piece.
    if (!settle(tr)) { st.pending.shift(); return { rows: [], progress: [`work on stock ${tr.rev} done`] } }
    const was = { phase: tr.phase, i: tr.i }
    const S = checks.own ? tr.stock : st.stock as Stock
    const rows: string[] = []
    if (tr.phase === 'keys') {
      const row = enterKey(st.keys, channelsOf(tr.stock)[tr.i] as Channel)
      if (row) rows.push(row)
      tr.i++
    } else if (tr.phase === 'stops') {
      // every send it ends is ended with its reason: a later stock cannot bring the reason back or take it away
      const x = messages()[tr.i] as Send
      const why = x.retry === 'running' ? stopWhy(S, x) : null
      if (why && checks.stop) { x.retry = `stopped: ${why}`; rows.push(`send ${x.act} stopped: ${why}`) }
      tr.i++
    } else {
      // What the stock decides for what is kept is decided once, by the same checks as a pickup, by this stock
      // and the day it came into place: the time of the piece changes nothing, and no later stock changes it.
      // The kept originals are gone through in the order they were kept. One that now has an outcome (or whose
      // document got one through another pickup) is settled and is no longer kept; one that is still to be kept
      // stays, with its reason as it now is. An acknowledgement this comes to owe goes out later.
      const h = st.held[tr.i] as State['held'][number]
      view = { stock: S, day: checks.own ? tr.at : st.now }
      const r = examine(h.fetch, h.doc, true)
      view = null
      if (r.stays) {
        rows.push(...r.wrote)
        if (r.stays !== h.why) { h.why = r.stays; rows.push(`held ${h.fetch} ${h.doc.digest}: ${r.stays}`) }
        tr.i++
      } else {
        // the place stays: the original after this one has moved up into it
        st.held.splice(tr.i, 1)
        rows.push(...r.wrote, `held ${h.fetch} ${h.doc.digest} done`, `debt to the phone ended: ${h.fetch} ${h.doc.digest}`)
        if (!checks.slot) tr.i++
      }
    }
    // where the work stands is written with the unit; where a kept original went, the place it had is the next
    // one's, and that the original is gone says how far the work is
    if (settle(tr)) return { rows, progress: tr.phase === was.phase && tr.i === was.i ? [] : [`work on stock ${tr.rev} at ${tr.phase} ${tr.i}`] }
    st.pending.shift()
    return { rows, progress: [`work on stock ${tr.rev} done`] }
  }
  /** while the work on a stock is not done, what may depend on it waits: a pickup (it could come before an older
   *  original, and an acknowledgement before a stop), every send (the work can change which channel is ready, and
   *  would stop a new send for a block that is gone), and messages on their way to the carrier */
  const busy = (): boolean => checks.wait && st.pending.length > 0

  // R1: the role, before anything is prepared and before any journal is read
  if (following && checks.role && !FOLLOWING.has(step.t)) return done(out('following-device'))
  if (step.t === 'act') {
    // an act of another kind does the phone's work: here it stands for any of them, with one visible effect
    // (an act of this name that is no work of the phone's is another act: a message can be given any act id)
    const had = st.sends.find((x) => x.act === `phone-work ${step.name}`)
    if (had) return done(out(had.kind === 'work' ? 'same act' : 'refused: the act stands for another send'))
    // a send that is kept has its act from the moment it is kept, and keeps it when it ends unsent
    if (st.orders.some((x) => x.act === `phone-work ${step.name}`)) return done(out('refused: the act stands for another send'))
    st.sends.push({ kind: 'work', act: `phone-work ${step.name}`, contact: '', digest: dig('work', step.name), mid: '', label: '', back: '', target: 'the-peer', at: st.now, attempts: 1, retry: 'running' })
    return done(out('done', [`send phone-work ${step.name}`], [{ what: 'work', doc: dig('work', step.name), to: 'the-peer' }]))
  }

  if (step.t === 'stock') {
    const s = step.stock
    if (s.admission !== st.install.admission || s.generation !== st.install.generation) return done(out('refused: another admission or generation'))
    if (checks.whole) { const g = gap(s); if (g) return done(out(`incomplete: ${g}`)) }
    if (st.stock && checks.monotone) {
      // an older revision: whether it ever came into place is read from what was written when it did, with its
      // content (a later stock in place says nothing of that)
      if (s.rev < st.stock.rev) { const was = st.placed.find((x) => x.rev === s.rev); return done(out(!was ? 'older: it never came into place' : was.stock === markOf(s) ? `older: it was in place from day ${was.at}` : 'conflict')) }
      if (s.rev === st.stock.rev) return done(out(same(s, st.stock) ? 'same' : 'conflict'))
    }
    // a bound of the model's input, not a check of the rule: the phone does not take back that an encounter is
    // finished (what a device would do with a send that runs on such a channel is not decided)
    for (const r of st.stock?.rels ?? []) for (const c of r.channels) if (c.released && channelOfLabel(s, c.label)?.ch.released === false) return done(out('refused: a release is taken back'))
    // A key this device knows to be let go is not held again: a stock that says so contradicts what was written,
    // and is not taken; the stock in place stands. The register this is held to is the written one with the key
    // entries the stocks still in work have not brought in yet, in their order: only the keys are looked ahead
    // at, nothing else of that work.
    const keysAhead = clone(st.keys)
    if (checks.ahead) for (const [n, tr] of st.pending.entries()) for (const ch of channelsOf(tr.stock).slice(n === 0 && tr.phase === 'keys' ? tr.i : n === 0 ? Infinity : 0)) enterKey(keysAhead, ch)
    for (const k of keysAhead) if (!k.held && channelOfKey(s, k.own)?.ch.keyHeld) return done(out(`refused: the key ${k.own} was let go and the stock holds it again`))
    // The stock comes into place, and that is all that is one write for certain. What it means for what the
    // device has (its register of keys, its running sends, what it keeps) is work that follows, unit by unit, by
    // this stock and the day it came into place, whatever comes after.
    st.stock = clone(s)
    st.placed.push({ rev: s.rev, at: st.now, stock: markOf(s) })
    const wrote = [`stock ${s.rev}`]
    const tr: Transition = { rev: s.rev, at: st.now, stock: clone(s), phase: 'keys', i: 0 }
    if (settle(tr)) { st.pending.push(tr); if (pieces) wrote.push(`work on stock ${tr.rev} to do`) }
    // without pieces the work is done here, in the stock's own step
    if (!pieces) while (st.pending.length) wrote.push(...piece().rows)
    return done(out('applied', [...new Set(wrote)]))
  }

  /** A send is made, as things stand: the text within its bound, within its life from the day `at`, the checks of
   *  a send made again, the one choice of a channel. It writes all of the send or nothing. */
  const make = (x: { act: string, contact: string, text: string, again?: string }, at: number): Out => {
    if ([...x.text].length > LIMITS.text) return (out('refused: the text is too long'))
    if (checks.life && pastLife(st.now, at)) return (out('refused: past its life'))
    if (x.again !== undefined && checks.again) {
      // Made again for an earlier send: the same text to the same contact (by the ids the contact has today),
      // and only when nothing of the earlier tries still runs and none of them is known to be delivered. The
      // friend may have got an earlier one and then gets both; that is what the mark on the new send says.
      const old = st.sends.find((y) => y.kind === 'message' && y.act === x.again)
      if (!old) return (out('refused: no such send to make again'))
      const tries = triesOf(st, old)
      if (tries.some((t) => st.entries.some((e) => e.kind === 'finding' && e.ref === t.digest))) return (out('refused: it was delivered'))
      if (tries.some((t) => t.retry === 'running')) return (out('refused: it is still running'))
      const whom = st.stock ? contactOf(st.stock, old.contact) : undefined
      if (!whom || whom !== (st.stock ? contactOf(st.stock, x.contact) : undefined)) return (out('refused: not the contact of the send to make again'))
      const first = st.entries.find((e) => e.kind === 'sent' && e.act === old.act)
      if (!first || first.kind !== 'sent' || first.text !== dig('text', x.text)) return (out('refused: not the text of the send to make again'))
    }
    const c = choose(st, x.contact, checks)
    if (!c.ok) return (out(`refused: ${c.why}`))
    const mid = dig('mid', x.act), digest = dig('message', x.act, c.ch.peerKey)
    st.sends.push({ kind: 'message', act: x.act, contact: x.contact, digest, mid, label: c.ch.label, back: c.ch.ownKey, target: c.ch.peerKey, at, attempts: 1, retry: 'running', ...(x.again !== undefined ? { again: x.again } : {}) })
    const p = place(), text = dig('text', x.text)
    st.entries.push({ kind: 'sent', place: p, act: x.act, digest, mid, label: c.ch.label, text })
    return (out('sent', [x.again !== undefined ? `send ${x.act} again for ${x.again}` : `send ${x.act}`, `entry ${p} sent`, ...content(text), `debt to the sister from ${st.toldTo + 1}`], [{ what: 'message', doc: digest, to: c.ch.peerKey }]))
  }

  if (step.t === 'work') {
    if (st.pending.length) { const p = piece(); return done(out('worked', [...p.rows, ...p.progress])) }
    // With the work on the stocks done, the sends the person made meanwhile are made, one to a piece, oldest
    // first: each by the checks of the day of the piece, as if it were sent now, but with its life counted from
    // the day the person made it. One that may not be sent ends with the reason, and stays to be shown.
    const o = st.orders.find((x) => x.ended === undefined)
    if (!o) return done(out('nothing to do'))
    const r = make(o, o.at)
    if (r.answer === 'sent') { st.orders.splice(st.orders.indexOf(o), 1); return done(out('worked', [`order ${o.act} sent`, ...r.wrote], r.handed)) }
    o.ended = r.answer.replace(/^refused: /, 'not sent: ')
    return done(out('worked', [`order ${o.act} ${o.ended}`]))
  }

  if (step.t === 'send') {
    // the same act again is the same send only with what it was made with: the contact, the text, and what it
    // was made again for; that holds for a send that is kept as for one that was made
    const was = st.sends.find((x) => x.act === step.act)
    if (was) {
      const e = st.entries.find((y) => y.kind === 'sent' && y.act === step.act)
      return done(out(was.kind === 'message' && was.contact === step.contact && was.again === step.again && e?.kind === 'sent' && e.text === dig('text', step.text) ? 'same act' : 'refused: the act stands for another send'))
    }
    const ord = st.orders.find((x) => x.act === step.act)
    if (ord) return done(out(ord.contact === step.contact && ord.text === step.text && ord.again === step.again ? 'same act' : 'refused: the act stands for another send'))
    // While the device is being brought up to date the send is not made, and it is not lost: it is kept, with the
    // day, and made by the device itself afterwards. A send that comes while an earlier one is still kept is kept
    // behind it, so that none overtakes another.
    if (busy() || (checks.queue && st.orders.some((x) => x.ended === undefined))) {
      if ([...step.text].length > LIMITS.text) return done(out('refused: the text is too long'))
      st.orders.push({ act: step.act, contact: step.contact, text: step.text, ...(step.again !== undefined ? { again: step.again } : {}), at: st.now })
      return done(out('kept: it is sent when the device is up to date', [`order ${step.act}`]))
    }
    return done(make(step, st.now))
  }

  if (step.t === 'read') {
    const marked = st.entries.find((e) => e.kind === 'read' && e.act === step.act)
    // the same act again is the same mark only with the lines it was asked for then, as a set: all of them and
    // no other (what it was asked for is kept beside what it marked)
    const set = (xs: string[]): string => JSON.stringify([...new Set(xs)].sort())
    if (marked?.kind === 'read') return done(out(set(marked.asked) === set(step.lines) ? 'same act' : 'refused: the act stands for another mark'))
    const lines = step.lines.filter((l) => st.entries.some((e) => e.kind === 'got' && e.digest === l))
    if (!lines.length) return done(out('nothing to mark'))
    const p = place()
    st.entries.push({ kind: 'read', place: p, act: step.act, lines, asked: [...step.lines] })
    return done(out('marked', [`entry ${p} read`, `debt to the sister from ${st.toldTo + 1}`]))
  }

  if (step.t === 'released') {
    // an answer belongs to one release: this pickup and this document
    const i = st.tasks.findIndex((t) => t.fetch === step.fetch && (!checks.task || t.digest === step.digest))
    // (a release that was answered is told from one that was never owed: by what was written with the answer)
    if (i < 0) return done(out(st.answered.some((x) => x.fetch === step.fetch && x.digest === step.digest) ? 'released before' : 'no such release'))
    if (step.answer === 'lost') return done(out('still owed'))
    const [t] = st.tasks.splice(i, 1) as [State['tasks'][number]]
    st.answered.push({ fetch: t.fetch, digest: t.digest })
    return done(out('released', [`task release ${step.fetch} done`]))
  }

  /** Whether what a hand names is still owed by this device, as the state stands now: null, or why not. The one
   *  check for what a resume gives out and for the call at the carrier. It chooses nothing: a send keeps the
   *  channel and the key it was made with, an acknowledgement goes to the key it is owed to. A block does not
   *  stand in the way of an acknowledgement that is owed; it stops a send, and that is the send's own stop. */
  const owes = (h: Hand): string | null => {
    if (h.what === 'message' || h.what === 'work') {
      const x = st.sends.find((y) => y.kind === h.what && y.digest === h.doc && y.target === h.to)
      if (!x) return 'no such send'
      if (x.kind === 'work' && following && checks.role) return 'following-device'
      if (x.retry !== 'running') return `the send is ${x.retry}`
      return checks.life && x.kind === 'message' && pastLife(st.now, x.at) ? 'the message is past its life' : null
    }
    if (h.what === 'ack') {
      const o = st.owed.find((y) => y.digest === h.doc && y.to === h.to)
      if (!o) return 'no such acknowledgement is owed'
      if (o.sent) return 'the carrier has taken the acknowledgement'
      return pastAck(st.now, o.at) ? 'the acknowledgement is past its time' : null
    }
    return st.tasks.some((t) => t.fetch === h.to && t.digest === h.doc) ? null : 'the release was answered'
  }

  if (step.t === 'resume') {
    const wrote: string[] = [], handed: Hand[] = []
    // One thing a resume looks at, and only the device's own, each only if it is still owed, by the one check:
    // a send (one that is past its life is stopped here, with that reason, and is not handed out any more; one
    // that runs is given out), an acknowledgement it owes and the carrier has not taken, a release that has no
    // answer. While the work on a stock is not done a message is left alone, stop and all: that is asked when
    // the message is looked at, not when the round begins, so a stock that comes into place in the middle of a
    // round holds back what the round has still to look at. Returns whether it left a message alone.
    const look = (d: Duty): boolean => {
      if (d.k === 'send') {
        const x = st.sends.find((y) => y.act === d.act)
        if (!x) return false
        if (x.kind === 'message' && busy()) return true
        if (checks.life && x.kind === 'message' && x.retry === 'running' && pastLife(st.now, x.at)) { x.retry = 'stopped: past its life'; wrote.push(`send ${x.act} stopped: past its life`); return false }
        const h: Hand = { what: x.kind, doc: x.digest, to: x.target }
        if (owes(h) === null) { x.attempts++; wrote.push(`send ${x.act} attempt ${x.attempts}`); handed.push(h) }
      } else if (d.k === 'ack') {
        const o = st.owed.find((y) => y.digest === d.digest && y.to === d.to)
        const h: Hand = { what: 'ack', doc: d.digest, to: d.to }
        if (o && owes(h) === null) { o.given++; wrote.push(`ack for ${o.digest} given out ${o.given}`); handed.push(h) }
      } else {
        const t = st.tasks.find((y) => y.fetch === d.fetch && y.digest === d.digest)
        const h: Hand = { what: 'release', doc: d.digest, to: d.fetch }
        if (t && owes(h) === null) { t.handed++; wrote.push(`task release ${t.fetch} given out ${t.handed}`); handed.push(h) }
      }
      return false
    }
    // the round: the sends first (those past their life before the others, as they stand), then acknowledgements,
    // then releases
    const late = (x: Send): boolean => checks.life && x.kind === 'message' && x.retry === 'running' && pastLife(st.now, x.at)
    const round = (): Duty[] => [
      ...[...st.sends.filter(late), ...st.sends.filter((x) => !late(x))].map((x): Duty => ({ k: 'send', act: x.act })),
      ...st.owed.map((o): Duty => ({ k: 'ack', digest: o.digest, to: o.to })),
      ...st.tasks.map((t): Duty => ({ k: 'task', fetch: t.fetch, digest: t.digest })),
    ]
    const said = (part: boolean): string => (part ? 'resumed in part: the messages wait for the work on the stock' : 'resumed')
    if (!pieces) { let part = false; for (const d of round()) part = look(d) || part; return done(out(said(part), wrote, handed)) }
    // in pieces: one thing at a time, through what was there when the round began; that a message was left
    // alone is remembered to the end of the round; a resume after a restart begins its round anew
    if (!st.tour) st.tour = { left: round(), part: false }
    const d = st.tour.left.shift()
    if (d && look(d)) st.tour.part = true
    if (st.tour.left.length) return done(out('resumed: more to look at', wrote, handed))
    const part = st.tour.part
    st.tour = null
    return done(out(said(part), wrote, handed))
  }

  if (step.t === 'carry') {
    // One giving out is taken to the carrier, once: the one named, by what it is for and its number. What was
    // given out before the holder went down is not there any more, and a later giving out of the same thing is
    // another. Just before the call it is held once more to what is owed now: a stop, a finding, a halt, an
    // answered release, or the carrier having taken the acknowledgement since, means no call is made.
    if (step.hand.what === 'message' && busy()) return done(out('busy'))
    const i = st.offers.findIndex((h) => h.what === step.hand.what && h.doc === step.hand.doc && h.to === step.hand.to && h.n === step.n)
    if (i < 0) return done(out('no such offer'))
    const [h] = st.offers.splice(i, 1) as [Offer]
    const why = checks.last ? owes(h) : null
    if (why) return done(out(`not carried: ${why}`))
    // the call is made; what the carrier says is what the caller knows of it
    if (step.answer === 'refused') return done(out('refused by the carrier', [], [], [h]))
    if (step.answer === 'lost') return done(out('not known whether the carrier took it', [], [], [h]))
    const wrote = noted(st, h)
    return done(out('took', wrote, [], [h]))
  }

  if (step.t === 'report') {
    // What the carrier says of one attempt it took: noted with the send, and nothing more. It is no finding, ends
    // no retry and has no place; only the friend's acknowledgement does that. The send keeps one report, the
    // last one of the highest attempt reported on; a report of an older attempt is not kept.
    const x = st.sends.find((y) => y.kind === step.hand.what && y.digest === step.hand.doc && y.target === step.hand.to)
    if (!x || !(x.took ?? []).includes(step.n)) return done(out('no such attempt'))
    if (x.report && x.report.n > step.n) return done(out('ignored: a report of an older attempt'))
    if (x.report && x.report.n === step.n && x.report.status === step.status) return done(out('noted'))
    x.report = { n: step.n, status: step.status }
    return done(out('noted', [`send ${x.act} attempt ${step.n} reported: ${step.status}`]))
  }

  // step.t === 'fetch': one pickup, one outcome, with what it rests on written in the same step; then, and only
  // then, the release of this pickup is given out for the first time
  if (busy()) return done(out('busy'))
  return done(examine(step.fetch, step.doc, false))
}

// ── the views ───────────────────────────────────────────────────────────

export interface Line { way: 'out' | 'in', id: string, text: string, read?: boolean, delivered?: boolean, retry?: string, again?: string }

/** The conversation with a contact as the stock in place has it: a function of the entries, the sends and the
 *  stock, and of nothing kept for it. A line received is one per channel and message id; a line sent is one per
 *  act. */
/** what is shown of a send's retry: while the work on a stock is not done, a send that is written as running may
 *  be about to be stopped, and is shown as being checked, not as running */
const shown = (st: State, retry: string | undefined): string | undefined => (retry === 'running' && st.pending.length > 0 ? 'being checked' : retry)

export function conversation (st: State, contact: string): Line[] {
  const c = st.stock ? contactOf(st.stock, contact) : undefined
  if (!st.stock || !c) return []
  const labels = new Set(c.rels.flatMap((id) => relOf(st.stock as Stock, id)?.channels.map((ch) => ch.label) ?? []))
  const read = new Set(st.entries.flatMap((e) => (e.kind === 'read' ? e.lines : [])))
  const found = new Set(st.entries.flatMap((e) => (e.kind === 'finding' ? [e.ref] : [])))
  const lines: Line[] = []
  for (const e of st.entries) {
    if (e.kind === 'got' && labels.has(e.label)) lines.push({ way: 'in', id: pair(e.label, e.mid), text: e.text, read: read.has(e.digest) })
    if (e.kind === 'sent' && labels.has(e.label)) lines.push({ way: 'out', id: e.act, text: e.text, delivered: found.has(e.digest), retry: shown(st, st.sends.find((s) => s.act === e.act)?.retry), ...(st.sends.find((s) => s.act === e.act)?.again !== undefined ? { again: st.sends.find((s) => s.act === e.act)!.again } : {}) })
  }
  // sends that are kept come last, as the person made them; one that was not sent stays, with the reason
  for (const o of st.orders) if (contactOf(st.stock, o.contact) === c) lines.push({ way: 'out', id: o.act, text: dig('text', o.text), delivered: false, retry: o.ended ?? 'kept: to be sent', ...(o.again !== undefined ? { again: o.again } : {}) })
  return lines
}

/** Every send of this device by what it was bound to when it was made, whatever the stock in place says of
 *  its contact or channel: a send to a contact that is gone is still here, with its stop and its finding. */
export function sent (st: State): Array<{ act: string, contact: string, label: string, target: string, delivered: boolean, retry: string, again?: string, carried?: number[], reported?: string }> {
  const found = new Set(st.entries.flatMap((e) => (e.kind === 'finding' ? [e.ref] : [])))
  return st.sends.filter((s) => s.kind === 'message').map((s) => ({ act: s.act, contact: s.contact, label: s.label, target: s.target, delivered: found.has(s.digest), retry: shown(st, s.retry) as string, ...(s.again !== undefined ? { again: s.again } : {}), ...(s.took?.length ? { carried: s.took } : {}), ...(s.report ? { reported: s.report.status } : {}) }))
}

/** Every send that is kept or ended unsent, by its act, whatever the stock in place says of its contact: the
 *  contact it was made for, its text, the day the person made it, and how it stands. One whose contact is gone
 *  from the stock is in no conversation, and is still here. */
export function keptSends (st: State): Array<{ act: string, contact: string, text: string, at: number, state: string, again?: string }> {
  return st.orders.map((o) => ({ act: o.act, contact: o.contact, text: dig('text', o.text), at: o.at, state: o.ended ?? 'kept: to be sent', ...(o.again !== undefined ? { again: o.again } : {}) }))
}
