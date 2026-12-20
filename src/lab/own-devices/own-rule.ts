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
//   wrote    the rows of the ONE write of the step (none: nothing was written)
//   handed   what was handed to the carrier, in order
// A step that writes, writes all its rows or none; the model has no state
// between them.

export type Role = 'main' | 'following'

/** One channel of a relationship: the own key documents for it are sealed to, the peer's key, and what the
 *  phone says of it. `released`: the phone has finished the encounter this channel came from, so it may carry
 *  messages (decided 20 Dec). `keyHeld`: the own key is still held; a key let go opens nothing any more. */
export interface Channel { label: string, ownKey: string, peerKey: string, open: boolean, released: boolean, ready: boolean, keyHeld: boolean }
/** A relationship: its channels in the phone's order; the one that leads is the open one. */
export interface Rel { id: string, blocked: boolean, channels: Channel[] }
/** A contact: its id, earlier ids, and its relationships in the phone's order. */
export interface Contact { id: string, aliases: string[], rels: string[] }
/** The contact stock, whole: what the phone says at one revision, for one admission and generation. */
export interface Stock { admission: string, generation: number, rev: number, contacts: Contact[], rels: Rel[] }

/** What was picked up at the mediator, as far as the rule needs it. `toKey`: the own key it is sealed to. */
export type Doc =
  | { kind: 'message', digest: string, toKey: string, fromKey: string, mid: string, body: string }
  | { kind: 'ack', digest: string, toKey: string, fromKey: string, ref: string }
  | { kind: 'other', digest: string, toKey: string, fromKey: string }

export type Step =
  | { t: 'open', as: { installation: string, admission: string, generation: number, role: Role } | null }
  | { t: 'stock', stock: Stock }
  | { t: 'send', act: string, contact: string, text: string }
  | { t: 'fetch', fetch: string, doc: Doc }
  | { t: 'released', fetch: string, answer: 'released' | 'not_found' | 'lost' }
  | { t: 'read', act: string, lines: string[] }
  | { t: 'act', name: string }
  | { t: 'resume' }
  | { t: 'restart' }

export interface Send { act: string, contact: string, digest: string, mid: string, label: string, target: string, attempts: number, retry: 'running' | 'ended: delivered' | `stopped: ${string}` }
export type Entry =
  | { kind: 'sent', place: number, act: string, digest: string, mid: string, label: string, text: string }
  | { kind: 'got', place: number, digest: string, mid: string, label: string, text: string, original: string }
  | { kind: 'read', place: number, act: string, lines: string[] }
  | { kind: 'finding', place: number, ref: string, quittance: string, label: string, by: string }

export interface State {
  /** the installation, written once; null: an empty store */
  install: { installation: string, admission: string, generation: number, role: Role } | null
  /** the holder is open over the store (lost at a restart) */
  open: boolean
  /** an opening found the store not to be this installation's: nothing more happens */
  halted: string | null
  stock: Stock | null
  sends: Send[]
  /** completions of receiving: channel label and message id, with the digest of the body */
  done: Record<string, string>
  /** every document digest that got an outcome, with the outcome */
  seen: Record<string, string>
  /** channels on which this device took a message itself */
  earned: string[]
  /** delivery acknowledgements this device owes: the document, the key it goes to, how often handed out */
  owed: Array<{ digest: string, to: string, handed: number }>
  entries: Entry[]
  contents: string[]
  /** releases at the mediator that are owed, by fetch */
  tasks: Array<{ fetch: string, digest: string }>
  /** originals kept for another to decide, by fetch */
  held: Array<{ fetch: string, doc: Doc, why: 'no ground' | 'not released' | 'the phone\'s' }>
  /** the first own place the sister has not been told (nothing tells her here) */
  toldTo: number
  /** work a stock left to do, worked off at the next resume */
  follow: string[]
}

export const empty = (): State => ({ install: null, open: false, halted: null, stock: null, sends: [], done: {}, seen: {}, earned: [], owed: [], entries: [], contents: [], tasks: [], held: [], toldTo: 0, follow: [] })

/** The checks of the rule, each of which a run can take away to see which case then fails. */
export interface Checks { role: boolean, opening: boolean, released: boolean, blocked: boolean, monotone: boolean, whole: boolean, stop: boolean }
export const ALL: Checks = { role: true, opening: true, released: true, blocked: true, monotone: true, whole: true, stop: true }

export interface Out { answer: string, wrote: string[], handed: string[] }
const out = (answer: string, wrote: string[] = [], handed: string[] = []): Out => ({ answer, wrote, handed })
const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x))
/** a stand-in for a digest: the model needs equal for equal, nothing more */
export const dig = (...parts: Array<string | number>): string => 'd(' + parts.join('|') + ')'

// ── reading the stock ───────────────────────────────────────────────────

const contactOf = (s: Stock, id: string): Contact | undefined => s.contacts.find((c) => c.id === id || c.aliases.includes(id))
const relOf = (s: Stock, id: string): Rel | undefined => s.rels.find((r) => r.id === id)
/** the channel that leads a relationship: its open one (the phone keeps one open) */
const lead = (r: Rel): Channel | undefined => r.channels.find((c) => c.open)
/** where a key belongs: the relationship and channel that hold `ownKey` */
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
 *  stock says so, or this device took a message on exactly this channel. Without one, the reason in a fixed
 *  order. */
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
  const ready = let_.find((x) => x.ch.ready || st.earned.includes(x.ch.label))
  return ready ? { ok: true, ...ready } : { ok: false, why: 'not-ready' }
}

/** why a stock is not whole, or null: every relationship a contact names is there, and every relationship has
 *  its channels with all they say */
export function gap (s: Stock): string | null {
  for (const c of s.contacts) for (const id of c.rels) if (!relOf(s, id)) return `contact ${c.id} names a relationship that is not in the stock`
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
  /** a release at the mediator is owed for this pickup */
  const owe = (fetch: string, digest: string): string => { st.tasks.push({ fetch, digest }); return `task release ${fetch}` }

  if (step.t === 'restart') { st.open = false; return done(out('down')) }

  if (step.t === 'open') {
    // the head of the store is read first; nothing else has happened
    if (st.halted && checks.opening) return done(out(`halted: ${st.halted}`))
    const want = step.as
    if (st.install === null) {
      if (want === null) return done(out('halted: an empty store and no installation to make'))
      st.install = { ...want }; st.open = true
      return done(out('made', [`installation ${want.installation} of ${want.admission}/${want.generation} as ${want.role}`]))
    }
    const miss = want === null ? 'a device\'s store, opened as a single holder'
      : want.installation !== st.install.installation ? 'another installation'
        : want.admission !== st.install.admission || want.generation !== st.install.generation ? 'another admission'
          : want.role !== st.install.role ? 'another role' : null
    if (miss && checks.opening) { st.halted = miss; return done(out(`halted: ${miss}`)) }
    st.open = true
    return done(out('opened'))
  }

  if (!st.open || st.install === null) return done(out('not open'))
  const following = st.install.role === 'following'

  // R1: the role, before anything is prepared and before any journal is read
  if (following && checks.role && !FOLLOWING.has(step.t)) return done(out('following-device'))
  if (step.t === 'act') {
    // the act of another kind does the phone's work: here it stands for any of them, with one visible effect
    st.sends.push({ act: `phone-work ${step.name}`, contact: '-', digest: dig('work', step.name), mid: '-', label: '-', target: 'the-peer', attempts: 1, retry: 'running' })
    return done(out('done', [`send phone-work ${step.name}`], [`${step.name} → the-peer`]))
  }

  if (step.t === 'stock') {
    const s = step.stock
    if (s.admission !== st.install.admission || s.generation !== st.install.generation) return done(out('refused: another admission or generation'))
    if (checks.whole) { const g = gap(s); if (g) return done(out(`incomplete: ${g}`)) }
    if (st.stock && checks.monotone) {
      if (s.rev < st.stock.rev) return done(out('older'))
      if (s.rev === st.stock.rev) return done(out(same(s, st.stock) ? 'same' : 'conflict'))
    }
    st.stock = clone(s)
    // what the new stock means for what is the device's own is work of its own, done at the next resume
    st.follow = ['stops', 'held']
    return done(out('applied', [`stock ${s.rev}`, 'follow stops, held']))
  }

  if (step.t === 'send') {
    if (st.sends.some((x) => x.act === step.act)) return done(out('same act'))
    const c = choose(st, step.contact, checks)
    if (!c.ok) return done(out(`refused: ${c.why}`))
    const mid = dig('mid', step.act), digest = dig('message', step.act, c.ch.peerKey)
    st.sends.push({ act: step.act, contact: step.contact, digest, mid, label: c.ch.label, target: c.ch.peerKey, attempts: 1, retry: 'running' })
    const p = place(), text = dig('text', step.text)
    st.entries.push({ kind: 'sent', place: p, act: step.act, digest, mid, label: c.ch.label, text })
    if (!st.contents.includes(text)) st.contents.push(text)
    return done(out('sent', [`send ${step.act}`, `entry ${p} sent`, `content ${text}`, `debt to the sister from ${st.toldTo + 1}`], [`message ${digest} → ${c.ch.peerKey}`]))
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
    const i = st.tasks.findIndex((t) => t.fetch === step.fetch)
    if (i < 0) return done(out('no such task'))
    if (step.answer === 'lost') return done(out('still owed'))
    st.tasks.splice(i, 1)
    return done(out('released', [`task release ${step.fetch} done`]))
  }

  if (step.t === 'resume') {
    const wrote: string[] = [], handed: string[] = []
    if (st.follow.includes('stops') && st.stock) {
      for (const s of st.sends) {
        if (s.retry !== 'running' || s.label === '-') continue
        const at = channelOfLabel(st.stock, s.label)
        const why = !contactOf(st.stock, s.contact) ? 'the contact is gone' : !at || !at.ch.open ? 'the channel has ended' : at.rel.blocked ? 'blocked' : null
        if (why && checks.stop) { s.retry = `stopped: ${why}`; wrote.push(`send ${s.act} stopped: ${why}`) }
      }
    }
    st.follow = []
    // only the device's own: its running sends, the acknowledgements it owes, the releases it owes
    for (const s of st.sends) if (s.retry === 'running') { s.attempts++; wrote.push(`send ${s.act} attempt ${s.attempts}`); handed.push(`${s.label === '-' ? s.act.replace('phone-work ', '') : `message ${s.digest}`} → ${s.target}`) }
    for (const o of st.owed) { o.handed++; handed.push(`ack for ${o.digest} → ${o.to}`) }
    for (const t of st.tasks) handed.push(`release ${t.fetch}`)
    return done(out('resumed', wrote, handed))
  }

  // step.t === 'fetch': one pickup, one outcome, with what it rests on written in the same step
  const { fetch, doc } = step
  if (st.seen[doc.digest] !== undefined) {
    // a document that had its outcome: its own way of repeating, and this pickup is released too
    const owedAgain = st.owed.find((o) => o.digest === doc.digest)
    return done(out(`duplicate of: ${st.seen[doc.digest]}`, [owe(fetch, doc.digest)], owedAgain ? [`ack for ${doc.digest} → ${owedAgain.to}`] : []))
  }
  const settle = (answer: string, wrote: string[], handed: string[] = []): { state: State, out: Out } => { st.seen[doc.digest] = answer; return done(out(answer, [...wrote, owe(fetch, doc.digest)], handed)) }
  const keep = (why: 'no ground' | 'not released' | 'the phone\'s'): { state: State, out: Out } => {
    // kept for another to decide: the original, where it came in, and the release, in one write; no acknowledgement
    st.held.push({ fetch, doc, why })
    return done(out(`held: ${why}`, [`held ${fetch} ${doc.digest}`, owe(fetch, doc.digest), `debt to the phone: ${doc.digest}`]))
  }

  const at = channelOfKey(st.stock, doc.toKey)
  if (!at) return keep('no ground')
  if (!at.ch.keyHeld) return settle('unopened: the key was let go', [])
  if (doc.kind === 'other') return keep('the phone\'s')

  if (doc.kind === 'ack') {
    const mine = st.sends.find((s) => s.digest === doc.ref && s.label === at.ch.label)
    if (!mine) return settle('a fact without a send of this device', [`fact ${doc.ref}`])
    const p = place()
    st.entries.push({ kind: 'finding', place: p, ref: doc.ref, quittance: doc.digest, label: at.ch.label, by: st.install.installation })
    if (!st.contents.includes(doc.digest)) st.contents.push(doc.digest)
    // a send that runs ends here; one that was stopped keeps its stop, and the finding stands beside it
    const ends = mine.retry === 'running'
    if (ends) mine.retry = 'ended: delivered'
    return settle('delivered', [`entry ${p} finding`, `content ${doc.digest}`, ...(ends ? [`send ${mine.act} ended: delivered`] : []), `debt to the sister from ${st.toldTo + 1}`])
  }

  // a message: first where it comes in and whether that may carry messages, then the message itself
  if (!at.ch.open) return settle('refused: the channel has ended', [])
  if (at.rel.blocked && checks.blocked) {
    st.done[`${at.ch.label}|${doc.mid}`] = dig('body', doc.body)
    st.owed.push({ digest: doc.digest, to: doc.fromKey, handed: 1 })
    return settle('taken, not shown: blocked', [`done ${at.ch.label}|${doc.mid}`, `ack owed for ${doc.digest}`], [`ack for ${doc.digest} → ${doc.fromKey}`])
  }
  if (!at.ch.released && checks.released) return keep('not released')
  const known = st.done[`${at.ch.label}|${doc.mid}`]
  if (known !== undefined) {
    if (known !== dig('body', doc.body)) return settle('refused: the same message id with another body', [])
    st.owed.push({ digest: doc.digest, to: doc.fromKey, handed: 1 })
    return settle('known: acknowledged anew, no second line', [`ack owed for ${doc.digest}`], [`ack for ${doc.digest} → ${doc.fromKey}`])
  }
  st.done[`${at.ch.label}|${doc.mid}`] = dig('body', doc.body)
  st.owed.push({ digest: doc.digest, to: doc.fromKey, handed: 1 })
  const first = !st.earned.includes(at.ch.label)
  if (first) st.earned.push(at.ch.label)
  const p = place(), text = dig('text', doc.body)
  st.entries.push({ kind: 'got', place: p, digest: doc.digest, mid: doc.mid, label: at.ch.label, text, original: doc.digest })
  for (const c of [text, doc.digest]) if (!st.contents.includes(c)) st.contents.push(c)
  return settle('taken', [`done ${at.ch.label}|${doc.mid}`, `entry ${p} got`, `content ${text}`, `content ${doc.digest}`, `ack owed for ${doc.digest}`, ...(first ? [`earned ${at.ch.label}`] : []), `debt to the sister from ${st.toldTo + 1}`], [`ack for ${doc.digest} → ${doc.fromKey}`])
}

// ── the view ────────────────────────────────────────────────────────────

export interface Line { way: 'out' | 'in', id: string, text: string, read?: boolean, delivered?: boolean, retry?: string }

/** The conversation with a contact: a function of the entries, the sends and the stock, and of nothing kept
 *  for it. A line received is one per channel and message id; a line sent is one per act. */
export function conversation (st: State, contact: string): Line[] {
  const c = st.stock ? contactOf(st.stock, contact) : undefined
  if (!st.stock || !c) return []
  const labels = new Set(c.rels.flatMap((id) => relOf(st.stock as Stock, id)?.channels.map((ch) => ch.label) ?? []))
  const read = new Set(st.entries.flatMap((e) => (e.kind === 'read' ? e.lines : [])))
  const found = new Set(st.entries.flatMap((e) => (e.kind === 'finding' ? [e.ref] : [])))
  const lines: Line[] = []
  for (const e of st.entries) {
    if (e.kind === 'got' && labels.has(e.label)) lines.push({ way: 'in', id: `${e.label}|${e.mid}`, text: e.text, read: read.has(e.digest) })
    if (e.kind === 'sent' && labels.has(e.label)) lines.push({ way: 'out', id: e.act, text: e.text, delivered: found.has(e.digest), retry: st.sends.find((s) => s.act === e.act)?.retry })
  }
  return lines
}
