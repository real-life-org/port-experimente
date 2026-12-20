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
//   handed   what was handed to the carrier, in order: a message, the phone's work, an acknowledgement, a release
// A step that writes, writes all its rows or none; the model has no state
// between them. A hand-over is what the device gives out; whether the
// carrier took it is not in the model.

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
  | { kind: 'message', digest: string, toKey: string, fromKey: string, mid: string, body: string }
  | { kind: 'ack', digest: string, toKey: string, fromKey: string, ref: string }
  | { kind: 'other', digest: string, toKey: string, fromKey: string }

export type Step =
  | { t: 'open', as: { installation: string, admission: string, generation: number, role: Role } | null }
  | { t: 'stock', stock: Stock }
  | { t: 'send', act: string, contact: string, text: string }
  | { t: 'fetch', fetch: string, doc: Doc }
  | { t: 'released', fetch: string, digest: string, answer: 'released' | 'not_found' | 'lost' }
  | { t: 'read', act: string, lines: string[] }
  | { t: 'act', name: string }
  | { t: 'resume' }
  | { t: 'restart' }

/** A send of this device. `retry`: whether it is still handed out, and why not. A finding is another matter
 *  (an entry): a send that was stopped keeps its stop when its acknowledgement comes after all. `back`, `target`
 *  and `backHeld` are the send's own way back: the key its acknowledgement comes in on, the key it must come
 *  from, and whether the device can still open what comes in on that key (as the channel said when the send was made).
 *  The way back outlives the stock: a
 *  relationship that is gone from the stock does not say its key was let go; only a stock that names the key and
 *  says so does, and then for good (`backLetGo`: the device saw the key let go; a send made on a key that was
 *  not held then has no way back and saw nothing). */
export interface Send { kind: 'message' | 'work', act: string, contact: string, digest: string, mid: string, label: string, back: string, target: string, backHeld: boolean, backLetGo: boolean, attempts: number, retry: 'running' | 'ended: delivered' | `stopped: ${string}` }
export type Entry =
  | { kind: 'sent', place: number, act: string, digest: string, mid: string, label: string, text: string }
  | { kind: 'got', place: number, digest: string, mid: string, label: string, text: string, original: string }
  | { kind: 'read', place: number, act: string, lines: string[] }
  | { kind: 'finding', place: number, ref: string, act: string, quittance: string, label: string, by: string }
  | { kind: 'fact', place: number, ref: string, quittance: string, label: string, by: string }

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
  owed: Array<{ digest: string, to: string }>
  entries: Entry[]
  contents: string[]
  /** releases at the mediator that are owed, by pickup and document; `handed`: how often given out */
  tasks: Array<{ fetch: string, digest: string, handed: number }>
  /** originals kept for another to decide, by pickup. `final`: an outcome a stock proved for good while the
   *  original was kept (its key let go, its channel ended, not from the channel's peer); it holds whatever a
   *  later stock says or leaves out */
  held: Array<{ fetch: string, doc: Doc, why: 'no ground' | 'not released' | 'the phone\'s', final?: string }>
  /** the first own place the sister has not been told (nothing tells her here) */
  toldTo: number
  /** work a stock left to do and the model does not do yet: the kept originals are to be looked at again */
  follow: string[]
}

export const empty = (): State => ({ install: null, open: false, halted: null, stock: null, sends: [], done: [], seen: [], earned: [], owed: [], entries: [], contents: [], tasks: [], held: [], toldTo: 0, follow: [] })
/** what of a state is durable: all of it but whether the holder is open */
export const durable = (st: State): string => JSON.stringify({ ...st, open: undefined })

/** The checks of the rule, each of which a run can take away to see which case then fails, and how. */
export interface Checks {
  role: boolean          // a following device refuses the phone's acts
  opening: boolean       // a store is opened only as the installation it is
  released: boolean      // nothing is sent on, and nothing shown from, a channel that is not released
  blocked: boolean       // nothing is sent to, and nothing shown from, a blocked contact
  ready: boolean         // nothing is sent on a channel that is not ready
  monotone: boolean      // a stock is taken only as a later revision
  whole: boolean         // a stock with a gap is not taken
  stop: boolean          // a stock ends the retries of a send whose channel ended, whose contact is gone or blocked
  end: boolean           // a finding ends the retries of its send
  peer: boolean          // a document counts only from the peer of the channel it came in on
  body: boolean          // a message id that was completed is not taken again with another body
  task: boolean          // an answer ends only the release it answers: this pickup and this document
}
export const ALL: Checks = { role: true, opening: true, released: true, blocked: true, ready: true, monotone: true, whole: true, stop: true, end: true, peer: true, body: true, task: true }

/** One thing handed to the carrier. `doc`: the digest of the document (for a release: of the document the pickup
 *  brought); `to`: the key it goes to (for a release: the pickup it releases). */
export interface Hand { what: 'message' | 'work' | 'ack' | 'release', doc: string, to: string }
export const showHand = (h: Hand): string => (h.what === 'release' ? `release of pickup ${h.to} (${h.doc})` : h.what === 'ack' ? `ack for ${h.doc} → ${h.to}` : `${h.what} ${h.doc} → ${h.to}`)
export interface Out { answer: string, wrote: string[], handed: Hand[] }
const out = (answer: string, wrote: string[] = [], handed: Hand[] = []): Out => ({ answer, wrote, handed })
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
  for (const r of s.rels) if (r.channels.some((ch) => ch.open) && !s.contacts.some((c) => c.rels.includes(r.id))) return `relationship ${r.id} has an open channel and belongs to no contact`
  for (const r of s.rels) for (const ch of r.channels) for (const k of ['label', 'ownKey', 'peerKey', 'open', 'released', 'ready', 'keyHeld'] as const) if ((ch as any)[k] === undefined) return `channel of ${r.id} lacks ${k}`
  return null
}
/** the content of a stock, with nothing that depends on how it was written down */
const canon = (x: unknown): unknown => (Array.isArray(x) ? x.map(canon) : x && typeof x === 'object' ? Object.fromEntries(Object.keys(x as object).sort().map((k) => [k, canon((x as any)[k])])) : x)
export const same = (a: Stock, b: Stock): boolean => JSON.stringify(canon(a)) === JSON.stringify(canon(b))

// ── the rule ────────────────────────────────────────────────────────────

/** the acts a following device has (R1); a main device has every act */
const FOLLOWING = new Set(['send', 'read', 'stock', 'fetch', 'released', 'resume'])

export function apply (before: State, step: Step, checks: Checks = ALL): { state: State, out: Out } {
  const st = clone(before)
  const done = (o: Out): { state: State, out: Out } => ({ state: st, out: o })
  /** the next own place: entries are numbered without a gap */
  const place = (): number => st.entries.length + 1
  /** a content is written once: a row only where it was not there */
  const content = (hash: string): string[] => { if (st.contents.includes(hash)) return []; st.contents.push(hash); return [`content ${hash}`] }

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

  // R1: the role, before anything is prepared and before any journal is read
  if (following && checks.role && !FOLLOWING.has(step.t)) return done(out('following-device'))
  if (step.t === 'act') {
    // an act of another kind does the phone's work: here it stands for any of them, with one visible effect
    if (st.sends.some((x) => x.act === `phone-work ${step.name}`)) return done(out('same act'))
    st.sends.push({ kind: 'work', act: `phone-work ${step.name}`, contact: '', digest: dig('work', step.name), mid: '', label: '', back: '', target: 'the-peer', backHeld: false, backLetGo: false, attempts: 1, retry: 'running' })
    return done(out('done', [`send phone-work ${step.name}`], [{ what: 'work', doc: dig('work', step.name), to: 'the-peer' }]))
  }

  if (step.t === 'stock') {
    const s = step.stock
    if (s.admission !== st.install.admission || s.generation !== st.install.generation) return done(out('refused: another admission or generation'))
    if (checks.whole) { const g = gap(s); if (g) return done(out(`incomplete: ${g}`)) }
    if (st.stock && checks.monotone) {
      if (s.rev < st.stock.rev) return done(out('older'))
      if (s.rev === st.stock.rev) return done(out(same(s, st.stock) ? 'same' : 'conflict'))
    }
    // a bound of the model's input, not a check of the rule: the phone does not take back that an encounter is
    // finished (what a device would do with a send that runs on such a channel is not decided)
    for (const r of st.stock?.rels ?? []) for (const c of r.channels) if (c.released && channelOfLabel(s, c.label)?.ch.released === false) return done(out('refused: a release is taken back'))
    // a key this device knows to be let go (by the way back of one of its sends) is not held again: a stock that
    // says so contradicts what was written, and is not taken; the stock in place stands
    for (const x of st.sends) if (x.kind === 'message' && x.backLetGo && channelOfKey(s, x.back)?.ch.keyHeld) return done(out(`refused: the key ${x.back} was let go and the stock holds it again`))
    st.stock = clone(s)
    const wrote = [`stock ${s.rev}`]
    // With the stock in place, every send it ends is ended in the same write, with its reason: a later stock
    // cannot bring the reason back or take it away. (In the library this is bounded work after the activation.)
    for (const x of st.sends) {
      if (x.kind !== 'message') continue
      const at = channelOfLabel(s, x.label)
      if (x.retry === 'running') {
        // the send's channel counts only as a channel of the send's contact (an earlier id is that contact)
        const c = contactOf(s, x.contact)
        const why = !c ? 'the contact is gone' : !at || !at.ch.open || !c.rels.includes(at.rel.id) ? 'the channel has ended' : at.rel.blocked ? 'blocked' : null
        if (why && checks.stop) { x.retry = `stopped: ${why}`; wrote.push(`send ${x.act} stopped: ${why}`) }
      }
      // the way back: a stock that names the key and says it was let go ends it, for good
      const back = channelOfKey(s, x.back)
      if (x.backHeld && back && !back.ch.keyHeld) { x.backHeld = false; x.backLetGo = true; wrote.push(`send ${x.act} way back: the key was let go`) }
    }
    // What this stock decides for what is kept is written with it, so that the time of the next resume cannot
    // change it. Two things: an outcome the stock proves for good; and a block in effect while a kept message
    // may be taken, which completes the message here, so that it never becomes a line, also when the block is
    // lifted or the message comes again before the device resumes. What the phone's is, stays the phone's.
    for (const h of st.held) {
      if (h.why === 'the phone\'s' || h.final) continue
      const at = channelOfKey(s, h.doc.toKey)
      if (!at) continue
      const final = !at.ch.keyHeld ? 'unopened: the key was let go' : checks.peer && h.doc.fromKey !== at.ch.peerKey ? 'refused: not from the peer of this channel' : h.doc.kind === 'message' && !at.ch.open ? 'refused: the channel has ended' : null
      if (final) { h.final = final; wrote.push(`held ${h.fetch} ${h.doc.digest} final: ${final}`); continue }
      if (h.doc.kind === 'message' && at.ch.released && at.rel.blocked && checks.blocked) {
        const key = pair(at.ch.label, h.doc.mid)
        if (!st.done.some((x) => x.key === key)) { st.done.push({ key, body: dig('body', h.doc.body) }); wrote.push(`done ${key}`) }
      }
    }
    if (st.held.length && !st.follow.includes('held')) { st.follow.push('held'); wrote.push('follow held') }
    return done(out('applied', wrote))
  }

  if (step.t === 'send') {
    if (st.sends.some((x) => x.act === step.act)) return done(out('same act'))
    const c = choose(st, step.contact, checks)
    if (!c.ok) return done(out(`refused: ${c.why}`))
    const mid = dig('mid', step.act), digest = dig('message', step.act, c.ch.peerKey)
    st.sends.push({ kind: 'message', act: step.act, contact: step.contact, digest, mid, label: c.ch.label, back: c.ch.ownKey, target: c.ch.peerKey, backHeld: c.ch.keyHeld, backLetGo: false, attempts: 1, retry: 'running' })
    const p = place(), text = dig('text', step.text)
    st.entries.push({ kind: 'sent', place: p, act: step.act, digest, mid, label: c.ch.label, text })
    return done(out('sent', [`send ${step.act}`, `entry ${p} sent`, ...content(text), `debt to the sister from ${st.toldTo + 1}`], [{ what: 'message', doc: digest, to: c.ch.peerKey }]))
  }

  if (step.t === 'read') {
    if (st.entries.some((e) => e.kind === 'read' && e.act === step.act)) return done(out('same act'))
    const lines = step.lines.filter((l) => st.entries.some((e) => e.kind === 'got' && e.digest === l))
    if (!lines.length) return done(out('nothing to mark'))
    const p = place()
    st.entries.push({ kind: 'read', place: p, act: step.act, lines })
    return done(out('marked', [`entry ${p} read`, `debt to the sister from ${st.toldTo + 1}`]))
  }

  if (step.t === 'released') {
    // an answer belongs to one release: this pickup and this document
    const i = st.tasks.findIndex((t) => t.fetch === step.fetch && (!checks.task || t.digest === step.digest))
    if (i < 0) return done(out('no such release'))
    if (step.answer === 'lost') return done(out('still owed'))
    st.tasks.splice(i, 1)
    return done(out('released', [`task release ${step.fetch} done`]))
  }

  type Why = 'no ground' | 'not released' | 'the phone\'s'
  type Examined = Out & { stays?: Why }
  /** What a document comes to on the stock in place. `again`: it is a kept original looked at again, not a pickup:
   *  no release is owed for it, nothing is handed out for it here, and where it is still to be kept the answer
   *  says so (`stays`) and nothing is written. */
  const examine = (fetch: string, doc: Doc, again: boolean): Examined => {
    // one release for one pickup of one document: the same pickup brought in again is the same task, given out again
    const owe = (): { row: string[], hand: Hand[] } => {
      if (again) return { row: [], hand: [] }          // looked at again: no second pickup, so no release of its own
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
      const owedAgain = st.owed.find((o) => o.digest === doc.digest)
      const r = owe()
      return out(`duplicate of: ${had.outcome}`, r.row, again ? [] : [...(owedAgain ? [ackTo(owedAgain.to)] : []), ...r.hand])
    }
    // an acknowledgement that a re-examination comes to owe is not handed out by it: the resume it is part of
    // hands out everything that is owed, once
    const settle = (answer: string, wrote: string[], handed: Hand[] = []): Examined => { st.seen.push({ digest: doc.digest, outcome: answer }); const r = owe(); return out(answer, [...wrote, `outcome of ${doc.digest}`, ...r.row], again ? [] : [...handed, ...r.hand]) }
    const keep = (why: Why): Examined => {
      if (again) return { ...out(`held: ${why}`), stays: why }
      // kept for another to decide: the original, where it came in and the release, in one write; no
      // acknowledgement, and no outcome for the document, so that it can be looked at again
      st.held.push({ fetch, doc: clone(doc), why })
      const r = owe()
      return out(`held: ${why}`, [`held ${fetch} ${doc.digest}`, `debt to the phone: ${doc.digest}`, ...r.row], r.hand)
    }

    // first the ground: the key, whether it still opens, and who the document is from
    const at = channelOfKey(st.stock, doc.toKey)
    if (!at) {
      // no channel of the stock in place: the ways back of this device's own sends are a ground too, for their
      // acknowledgements and for nothing else (no message is taken on them, and nothing is sent again)
      const backs = st.sends.filter((x) => x.kind === 'message' && x.back === doc.toKey)
      if (!backs.length) return keep('no ground')
      if (!backs.some((x) => x.backHeld)) return settle('unopened: the key was let go', [])
      if (checks.peer && !backs.some((x) => x.target === doc.fromKey)) return settle('refused: not from the peer of this channel', [])
      if (doc.kind !== 'ack') return keep('no ground')
    } else {
      if (!at.ch.keyHeld) return settle('unopened: the key was let go', [])
      if (checks.peer && doc.fromKey !== at.ch.peerKey) return settle('refused: not from the peer of this channel', [])
    }
    if (doc.kind === 'other') return keep('the phone\'s')
    /** the label the document came in under: the channel's, or that of the send whose way back it used */
    const label = at ? at.ch.label : st.sends.find((x) => x.kind === 'message' && x.back === doc.toKey)!.label

    if (doc.kind === 'ack') {
      // an acknowledgement fits a send of this device where it names the send, comes in on the key the send gave
      // as its way back and comes from the key the send went to; a retired channel is no hindrance
      const mine = st.sends.find((s) => s.digest === doc.ref)
      // and the send itself has a way back: one made without a held key has none, whatever a later stock or
      // another send on the same key holds
      const fits = mine && mine.backHeld && (!checks.peer || (mine.back === doc.toKey && mine.target === doc.fromKey))
      const p = place()
      if (!mine || !fits) {
        // checked, and no send of this device it fits: kept as what it is, with its original; whose send it
        // acknowledges stays open
        st.entries.push({ kind: 'fact', place: p, ref: doc.ref, quittance: doc.digest, label, by: me })
        return settle(mine && !mine.backHeld ? 'a fact: the send it names has no way back' : 'a fact without a send of this device', [`entry ${p} fact`, ...content(doc.digest), `debt to the sister from ${st.toldTo + 1}`])
      }
      st.entries.push({ kind: 'finding', place: p, ref: doc.ref, act: mine.act, quittance: doc.digest, label: mine.label, by: me })
      // a send that runs ends here; one that was stopped keeps its stop, and the finding stands beside it
      const ends = mine.retry === 'running' && checks.end
      if (ends) mine.retry = 'ended: delivered'
      return settle('delivered', [`entry ${p} finding`, ...content(doc.digest), ...(ends ? [`send ${mine.act} ended: delivered`] : []), `debt to the sister from ${st.toldTo + 1}`])
    }

    if (!at) return keep('no ground')                  // (not reached: without a channel only an acknowledgement gets here)
    // a message: the channel it came in on, whether that may carry messages yet, then the message, then the block
    if (!at.ch.open) return settle('refused: the channel has ended', [])
    if (!at.ch.released && checks.released) return keep('not released')
    const key = pair(at.ch.label, doc.mid)
    const known = st.done.find((x) => x.key === key)?.body
    const ack = (): string[] => { st.owed.push({ digest: doc.digest, to: doc.fromKey }); return [`ack owed for ${doc.digest}`] }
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

  if (step.t === 'resume') {
    const wrote: string[] = [], handed: Hand[] = []
    // first the work a stock left: every kept original is looked at again on the stock in place, in the order
    // it was kept. What now has an outcome is settled once, with what the outcome rests on, and is no longer
    // kept; what is still to be kept stays, with its reason as it now is. This is no second pickup.
    if (st.follow.includes('held')) {
      for (const h of [...st.held]) {
        // what was seen to be the phone's work stays kept for the phone, whatever the stock now says of its key
        if (h.why === 'the phone\'s') continue
        let rows: string[]
        if (h.final && !st.seen.some((x) => x.digest === h.doc.digest)) {
          // an outcome a stock proved for good while the original was kept
          st.seen.push({ digest: h.doc.digest, outcome: h.final }); rows = [`outcome of ${h.doc.digest}`]
        } else {
          const r = examine(h.fetch, h.doc, true)
          if (r.stays) { if (r.stays !== h.why) { h.why = r.stays; wrote.push(`held ${h.fetch} ${h.doc.digest}: ${r.stays}`) } continue }
          rows = r.wrote
        }
        st.held.splice(st.held.indexOf(h), 1)
        wrote.push(...rows, `held ${h.fetch} ${h.doc.digest} done`, `debt to the phone ended: ${h.fetch} ${h.doc.digest}`)
      }
      st.follow = st.follow.filter((x) => x !== 'held'); wrote.push('follow held done')
    }
    // then only the device's own: its running sends, the acknowledgements it owes, the releases it owes
    for (const s of st.sends) if (s.retry === 'running') { s.attempts++; wrote.push(`send ${s.act} attempt ${s.attempts}`); handed.push({ what: s.kind, doc: s.digest, to: s.target }) }
    for (const o of st.owed) handed.push({ what: 'ack', doc: o.digest, to: o.to })
    for (const t of st.tasks) { t.handed++; wrote.push(`task release ${t.fetch} given out ${t.handed}`); handed.push({ what: 'release', doc: t.digest, to: t.fetch }) }
    return done(out('resumed', [...new Set(wrote)], handed))
  }

  // step.t === 'fetch': one pickup, one outcome, with what it rests on written in the same step; then, and only
  // then, the release of this pickup is given out for the first time
  return done(examine(step.fetch, step.doc, false))
}

// ── the views ───────────────────────────────────────────────────────────

export interface Line { way: 'out' | 'in', id: string, text: string, read?: boolean, delivered?: boolean, retry?: string }

/** The conversation with a contact as the stock in place has it: a function of the entries, the sends and the
 *  stock, and of nothing kept for it. A line received is one per channel and message id; a line sent is one per
 *  act. */
export function conversation (st: State, contact: string): Line[] {
  const c = st.stock ? contactOf(st.stock, contact) : undefined
  if (!st.stock || !c) return []
  const labels = new Set(c.rels.flatMap((id) => relOf(st.stock as Stock, id)?.channels.map((ch) => ch.label) ?? []))
  const read = new Set(st.entries.flatMap((e) => (e.kind === 'read' ? e.lines : [])))
  const found = new Set(st.entries.flatMap((e) => (e.kind === 'finding' ? [e.ref] : [])))
  const lines: Line[] = []
  for (const e of st.entries) {
    if (e.kind === 'got' && labels.has(e.label)) lines.push({ way: 'in', id: pair(e.label, e.mid), text: e.text, read: read.has(e.digest) })
    if (e.kind === 'sent' && labels.has(e.label)) lines.push({ way: 'out', id: e.act, text: e.text, delivered: found.has(e.digest), retry: st.sends.find((s) => s.act === e.act)?.retry })
  }
  return lines
}

/** Every send of this device by what it was bound to when it was made, whatever the stock in place says of
 *  its contact or channel: a send to a contact that is gone is still here, with its stop and its finding. */
export function sent (st: State): Array<{ act: string, contact: string, label: string, target: string, delivered: boolean, retry: string }> {
  const found = new Set(st.entries.flatMap((e) => (e.kind === 'finding' ? [e.ref] : [])))
  return st.sends.filter((s) => s.kind === 'message').map((s) => ({ act: s.act, contact: s.contact, label: s.label, target: s.target, delivered: found.has(s.digest), retry: s.retry }))
}
