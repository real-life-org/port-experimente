// Runs the cases of own-cases.ts against the rule of own-rule.ts and keeps a
// record of every step, the start's too: what was done, what was seen, what
// was expected, and what changed in the durable state (`rows`, read from the
// state before and after, not from what the rule says it wrote). The verdict
// is made from the record and the case (`judge`); nothing in it asks the rule.
// The page of OWN.md is written from the same record (write-own.ts).
//
// Beside the expectation of each step the verdict holds the record to things
// the expectations cannot bend:
//   - the record follows the case: every line is the step of the plan at its
//     place, with its whole input and its expectation;
//   - what a step says it wrote is what changed in the durable state, row for
//     row;
//   - a stock that is taken ends every running send whose contact is gone,
//     whose channel has ended or whose contact is blocked, worked out here
//     from the stock and from the channel the send went on (named by the stock
//     in place when it was sent), and the change of state
//     shows the stop;
//   - once an acknowledgement for a message was answered "delivered", or a
//     stock ended its send, no later step hands that message out;
//   - a document gets one outcome; an acknowledgement goes out only for a
//     document that was taken or was known, and a kept original goes only
//     when its document has an outcome (all read from the state);
//   - the carrier is called only with what was given out since the holder was
//     opened, once for each giving out, and not for what has ended since;
//   - every transition the case names is carried by exactly one of its steps.
import { ALL, apply, dig, durable, empty, LIMITS, markOf, showHand, showOffer, type Checks, type Hand, type Offer, type Out, type OwnKey, type State, type Step, type Stock, type Transition } from './own-rule'
import { type Case, type CaseStep, type Seen } from './own-cases'

/** `stops`: the sends that went from running to stopped in this step, read from the state as values (a row is
 *  text, and an act may be called anything). */
export interface Line { case: string, part: 'start' | 'step', step: number, did: Step, saw: Seen, expected: Seen, rows: string[], stops: Array<{ act: string, why: string }>, kept: Kept, took: Took[], the?: string, work?: Work, more?: More, made?: Made[] }
/** the messages a step made, read from the state: the act, the contact, the digest, the key it goes to, the day
 *  its life counts from, and what it was made again for */
export interface Made { act: string, contact: string, doc: string, to: string, at: number, again?: string, text: string | null }
/** where the work on stocks stood around a step, read from the state: the oldest stock in work before and after
 *  (null: none), how many originals were kept and how many sends there were, and how many stocks were in work */
export interface Work { before: Transition | null, after: Transition | null, held: [number, number], sends: number, waiting: number, unit: string | null, next: number | null, order: string | null, left: number }
/** more of what a step changed, as values from the state: the releases that came to be owed and those that were
 *  answered (pickup and document); the acknowledgements that came to be owed, with the day they are owed from;
 *  the days of the checks of the findings and facts that were written; and what the write costs (its rows, the
 *  entries of the register of keys it brought in or changed, and its head) */
export interface More { opened: Array<[string, string]>, closed: Array<[string, string]>, owedAt: Array<{ digest: string, at: number }>, proofAt: number[], cost: number }
export function more (b: State, a: State): More {
  const has = (xs: State['tasks'], t: State['tasks'][number]): boolean => xs.some((x) => x.fetch === t.fetch && x.digest === t.digest)
  const changed = rows(b, a).length
  const keys = a.keys.filter((k) => { const o = b.keys.find((x) => x.own === k.own); return !o || o.peer !== k.peer || o.label !== k.label || o.held !== k.held }).length
  return {
    opened: a.tasks.filter((t) => !has(b.tasks, t)).map((t) => [t.fetch, t.digest]),
    closed: b.tasks.filter((t) => !has(a.tasks, t)).map((t) => [t.fetch, t.digest]),
    owedAt: a.owed.filter((o) => !b.owed.some((x) => x.digest === o.digest && x.to === o.to)).map((o) => ({ digest: o.digest, at: o.at })),
    proofAt: a.entries.slice(b.entries.length).flatMap((e) => (e.kind === 'finding' || e.kind === 'fact' ? [e.proof.at] : [])),
    // (an answered release is two things in a write: the task that goes and the answer that is remembered; a
    // stock that comes into place is two as well: the stock, and that it came into place, with its day)
    cost: changed + keys ? changed + keys + (a.answered.length - b.answered.length) + (a.placed.length - b.placed.length) + 1 : 0,
  }
}
/** what the state shows the carrier took in a step, as values: an attempt of a send (by the digest of its message
 *  and the attempt's number), or an acknowledgement (by its document and the key it goes to) */
export type Took = { what: 'send', doc: string, n: number } | { what: 'ack', doc: string, to: string }
/** what a step did to what is kept and to the outcomes of documents, read from the state as values: the documents
 *  newly kept, the kept originals that are gone, and the outcomes documents got */
export interface Kept { added: string[], gone: string[], outcomes: Array<{ digest: string, outcome: string }>, reasons?: Array<[string, string, string]> }
export interface Fault { part: 'start' | 'step', step: number, what: string }
export interface Verdict { case: string, passed: boolean, faults: Fault[], first?: Fault, lines: Line[], end: State }

const copy = <T>(x: T): T => JSON.parse(JSON.stringify(x))
const eq = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b)
/** equal field for field, in whatever order the fields were written */
const same = (a: object, b: object): boolean => eq(Object.entries(a).sort(([x], [y]) => (x < y ? -1 : 1)), Object.entries(b).sort(([x], [y]) => (x < y ? -1 : 1)))
const seen = (o: Out): Seen => copy({ answer: o.answer, wrote: o.wrote, handed: o.handed, ...(o.called ? { called: o.called } : {}) })
const hands = (s: Seen): string => s.handed.map(showHand).join('; ')

/** what differs between what was seen and what was expected, first difference first */
export function differ (saw: Seen, expected: Seen): string | null {
  if (saw.answer !== expected.answer) return `the answer was "${saw.answer}", not "${expected.answer}"`
  if (!eq(saw.called ?? [], expected.called ?? [])) return `called the carrier with [${(saw.called ?? []).map(showOffer).join('; ')}], not [${(expected.called ?? []).map(showOffer).join('; ')}]`
  if (!eq(saw.wrote, expected.wrote)) return `wrote [${saw.wrote.join('; ')}], not [${expected.wrote.join('; ')}]`
  if (!eq(saw.handed, expected.handed)) return `handed [${hands(saw)}], not [${hands(expected)}]`
  return null
}

/** What changed in the durable state between two states, as rows, in no order that matters. Anything that was
 *  there and is gone is a row too (`GONE …`): the rule takes nothing away but a release that was answered and a kept original that was
 *  settled. */
export function rows (b: State, a: State): string[] {
  const r: string[] = []
  if (!eq(b.install, a.install)) r.push(a.install && !b.install ? `installation ${a.install.installation} of ${a.install.admission}/${a.install.generation} as ${a.install.role}` : 'GONE installation')
  if (b.halted !== a.halted) r.push(a.halted !== null && b.halted === null ? `halt: ${a.halted}` : 'GONE halt')
  if (!eq(b.stock, a.stock)) r.push(a.stock ? `stock ${a.stock.rev}` : 'GONE stock')
  for (const s of a.sends) {
    const o = b.sends.find((x) => x.act === s.act)
    if (!o) { r.push(s.again !== undefined ? `send ${s.act} again for ${s.again}` : `send ${s.act}`); continue }
    if (o.retry !== s.retry) r.push(`send ${s.act} ${s.retry}`)
    if (o.attempts !== s.attempts) r.push(`send ${s.act} attempt ${s.attempts}`)
    const was = o.took ?? [], is = s.took ?? []
    if (!eq(is.slice(0, was.length), was)) r.push(`GONE an attempt of send ${s.act} the carrier took`)
    for (const n of is.slice(was.length)) r.push(`send ${s.act} carried attempt ${n}`)
    if (!eq(o.report, s.report)) r.push(s.report ? `send ${s.act} attempt ${s.report.n} reported: ${s.report.status}` : `GONE the report of send ${s.act}`)
    if (!eq({ ...o, retry: 0, attempts: 0, took: 0, report: 0 }, { ...s, retry: 0, attempts: 0, took: 0, report: 0 })) r.push(`GONE the binding of send ${s.act}`)
  }
  for (const o of b.sends) if (!a.sends.some((x) => x.act === o.act)) r.push(`GONE send ${o.act}`)
  // A message that was made has its line: exactly one new entry of its act, and that entry names this send (its
  // document, its message id, its channel). The conversation finds a finding by the entry and the list of sends
  // finds it by the send: the two must name the same document. And no entry of a send comes without its send.
  const fresh = a.entries.slice(b.entries.length)
  for (const x of a.sends) {
    if (x.kind !== 'message' || b.sends.some((y) => y.act === x.act)) continue
    const mine = fresh.filter((e) => e.kind === 'sent' && e.act === x.act)
    const e = mine[0]
    if (mine.length !== 1 || e?.kind !== 'sent' || e.digest !== x.digest || e.mid !== x.mid || e.label !== x.label) r.push(`GONE or wrong: the entry of send ${x.act}`)
  }
  for (const e of fresh) if (e.kind === 'sent' && !a.sends.some((x) => x.kind === 'message' && x.act === e.act && !b.sends.some((y) => y.act === x.act))) r.push(`GONE or wrong: an entry of a send that was not made: ${e.act}`)
  b.entries.forEach((e, i) => { if (!eq(e, a.entries[i])) r.push(`GONE entry ${e.place}`) })
  const added = a.entries.slice(b.entries.length)
  for (const e of added) r.push(`entry ${e.place} ${e.kind}`)
  if (added.length) r.push(`debt to the sister from ${a.toldTo + 1}`)
  if (a.toldTo !== b.toldTo) r.push('GONE debt to the sister')
  const more = (what: string, was: string[], is: string[]): void => { for (const x of was) if (!is.includes(x)) r.push(`GONE ${what} ${x}`); for (const x of is) if (!was.includes(x)) r.push(`${what} ${x}`) }
  more('content', b.contents, a.contents)
  more('earned', b.earned, a.earned)
  more('the phone\'s work:', b.phones, a.phones)
  // The register of own keys, worked out here apart from the rule: what it must be after the step, from what it
  // was and from the stock, where the step took one. A key the stock names is known, with the channel and peer
  // the stock gives it; held stays held unless the stock says it was let go, and let go stays let go. Without a
  // new stock the register does not change. That it follows the stock has no row of its own (it is part of the
  // row of the stock); a key that goes from held to let go has its row; anything else is a change no row names.
  // Where the work is done in pieces, a stock coming into place does not touch the register; a piece of the
  // phase "keys" brings in the one channel it stands at.
  const due: OwnKey[] = b.keys.map((k) => ({ ...k }))
  const enter = (ch: { ownKey: string, peerKey: string, label: string, keyHeld: boolean }): void => {
    const k = due.find((x) => x.own === ch.ownKey)
    if (!k) due.push({ own: ch.ownKey, peer: ch.peerKey, label: ch.label, held: ch.keyHeld })
    else { k.peer = ch.peerKey; k.label = ch.label; k.held = k.held && ch.keyHeld }
  }
  const tb = b.pending[0]
  if (tb) {
    if (tb.phase === 'keys') {
      const ta = a.pending.find((x) => x.rev === tb.rev)
      const chans = tb.stock.rels.flatMap((rel) => rel.channels)
      for (const ch of chans.slice(tb.i, ta && ta.phase === 'keys' ? ta.i : chans.length)) enter(ch)
    }
  } else if (!eq(b.stock, a.stock) && !a.pending.length) for (const rel of a.stock?.rels ?? []) for (const ch of rel.channels) enter(ch)
  // the stocks whose work is still to be done: one more, one done, or one moved on
  for (const t of a.pending) { const o = b.pending.find((x) => x.rev === t.rev); if (!o) r.push(`work on stock ${t.rev} to do`); else if (o.phase !== t.phase || o.i !== t.i) r.push(`work on stock ${t.rev} at ${t.phase} ${t.i}`); if (o && (!eq(o.stock, t.stock) || o.at !== t.at)) r.push(`GONE or wrong: the stock or the day of the work on stock ${t.rev}`) }
  for (const o of b.pending) if (!a.pending.some((x) => x.rev === o.rev)) r.push(`work on stock ${o.rev} done`)
  if (!eq(a.pending.map((x) => x.rev), [...b.pending.map((x) => x.rev).filter((rev) => a.pending.some((x) => x.rev === rev)), ...a.pending.map((x) => x.rev).filter((rev) => !b.pending.some((x) => x.rev === rev))])) r.push('GONE or wrong: the order of the stocks in work')
  for (const k of b.keys) if (k.held && due.find((x) => x.own === k.own)?.held === false) r.push(`key ${k.own} let go`)
  if (!eq(a.keys, due)) r.push('GONE or wrong: the register of own keys')
  // and a stock that came into place may not hold again a key the register had as let go
  if (!eq(b.stock, a.stock)) for (const rel of a.stock?.rels ?? []) for (const ch of rel.channels) if (ch.keyHeld && b.keys.some((k) => k.own === ch.ownKey && !k.held)) r.push(`GONE or wrong: the stock in place holds the key ${ch.ownKey} that was let go`)
  // what is owed is compared whole: the document and the key the acknowledgement goes to
  b.owed.forEach((o, i) => {
    const now = a.owed[i]
    if (!now || now.digest !== o.digest || now.to !== o.to || now.given < o.given || now.at !== o.at) { r.push(`GONE ack owed for ${o.digest} to ${o.to}`); return }
    if (!o.sent && now.sent) r.push(`ack for ${o.digest} carried`)
    if (o.sent && !now.sent) r.push(`ack for ${o.digest} owed again`)
    for (let n = o.given + 1; n <= now.given; n++) r.push(`ack for ${o.digest} given out ${n}`)
  })
  for (const o of a.owed.slice(b.owed.length)) if (o.given > 1 || o.sent) r.push(`GONE or wrong: the new acknowledgement owed for ${o.digest}`)
  for (const o of a.owed.slice(b.owed.length)) r.push(`ack owed for ${o.digest}`)
  for (const [what, was, is] of [['done', b.done.map((x) => [x.key, x.body]), a.done.map((x) => [x.key, x.body])], ['outcome of', b.seen.map((x) => [x.digest, x.outcome]), a.seen.map((x) => [x.digest, x.outcome])]] as const) {
    was.forEach((x, i) => { if (!eq(x, is[i])) r.push(`GONE ${what} ${x[0]}`) })
    for (const x of is.slice(was.length)) r.push(`${what} ${x[0]}`)
  }
  // what is kept: by pickup and document. One that is gone was settled (the duty to the phone ends with it); one
  // that stays may have another reason; nothing else of it changes
  const heldIn = (xs: State['held'], h: State['held'][number]): State['held'][number] | undefined => xs.find((x) => x.fetch === h.fetch && x.doc.digest === h.doc.digest)
  for (const h of b.held) {
    const now = heldIn(a.held, h)
    if (!now) r.push(`held ${h.fetch} ${h.doc.digest} done`, `debt to the phone ended: ${h.fetch} ${h.doc.digest}`)
    else if (!eq(now.doc, h.doc)) r.push(`GONE the original of held ${h.fetch}`)
    else if (now.why !== h.why) r.push(`held ${h.fetch} ${h.doc.digest}: ${now.why}`)
  }
  for (const h of a.held) if (!heldIn(b.held, h)) r.push(`held ${h.fetch} ${h.doc.digest}`, `debt to the phone: ${h.doc.digest}`)
  // the order of what is kept is part of what is kept: it is the order in which a stock decides, and of two
  // bodies for one message id the first decided wins. Those that stay keep their order, and new ones come last.
  const id = (h: State['held'][number]): string => JSON.stringify([h.fetch, h.doc.digest])
  const stayed = b.held.filter((h) => heldIn(a.held, h)).map(id)
  if (!eq(a.held.map(id), [...stayed, ...a.held.filter((h) => !heldIn(b.held, h)).map(id)])) r.push('GONE the order of what is kept')
  for (const t of a.tasks) { const o = b.tasks.find((x) => x.fetch === t.fetch && x.digest === t.digest); if (!o || o.handed !== t.handed) r.push(`task release ${t.fetch} given out ${t.handed}`) }
  for (const o of b.tasks) if (!a.tasks.some((x) => x.fetch === o.fetch && x.digest === o.digest)) r.push(`task release ${o.fetch} done`)
  // a release that went is remembered as answered, and nothing else is
  const gone = b.tasks.filter((o) => !a.tasks.some((x) => x.fetch === o.fetch && x.digest === o.digest)).map((o) => ({ fetch: o.fetch, digest: o.digest }))
  if (!eq(a.answered, [...b.answered, ...gone])) r.push('GONE or wrong: the releases that were answered')
  // the sends that are kept: one more (last), one that was made (and is a send now), or one that ended unsent
  for (const o of a.orders) {
    const w = b.orders.find((x) => x.act === o.act)
    if (!w) r.push(`order ${o.act}`)
    // (one thing may come to a kept send: that it ended, and why; nothing else of it changes)
    else if (!eq({ ...w, ended: 0 }, { ...o, ended: 0 }) || (w.ended !== undefined && w.ended !== o.ended)) r.push(`GONE or wrong: the kept send ${o.act}`)
    else if (w.ended === undefined && o.ended !== undefined) r.push(`order ${o.act} ${o.ended}`)
    if (!w && (o.ended !== undefined || a.orders.at(-1) !== o)) r.push(`GONE or wrong: the new kept send ${o.act}`)
  }
  for (const w of b.orders) if (!a.orders.some((x) => x.act === w.act)) r.push(w.ended === undefined && w === b.orders.find((x) => x.ended === undefined) && a.sends.some((x) => x.act === w.act && x.kind === 'message' && x.contact === w.contact && x.at === w.at) && !b.sends.some((x) => x.act === w.act) ? `order ${w.act} sent` : `GONE the kept send ${w.act}`)
  if (!eq(a.orders.filter((o) => b.orders.some((x) => x.act === o.act)).map((o) => o.act), b.orders.filter((o) => a.orders.some((x) => x.act === o.act)).map((o) => o.act))) r.push('GONE or wrong: the order of the kept sends')
  // every stock that came into place is written down once, with its day and a mark of its content, and stays
  if (!eq(a.placed, !eq(b.stock, a.stock) && a.stock ? [...b.placed, { rev: a.stock.rev, at: a.now, stock: markOf(a.stock) }] : b.placed)) r.push('GONE or wrong: the stocks that came into place')
  if (!r.length && durable(b) !== durable(a)) r.push('GONE or changed: something no row names')
  return r
}

/** the sends that stand as stopped after a step and did not before, with the reason */
export function stops (b: State, a: State): Array<{ act: string, why: string }> {
  const out: Array<{ act: string, why: string }> = []
  for (const s of a.sends) {
    const o = b.sends.find((x) => x.act === s.act)
    if (s.retry.startsWith('stopped: ') && o?.retry !== s.retry) out.push({ act: s.act, why: s.retry.slice('stopped: '.length) })
  }
  return out
}

export function took (b: State, a: State): Took[] {
  const out: Took[] = []
  for (const s of a.sends) for (const n of (s.took ?? []).slice((b.sends.find((x) => x.act === s.act)?.took ?? []).length)) out.push({ what: 'send', doc: s.digest, n })
  for (const o of a.owed) if (o.sent && !b.owed.find((x) => x.digest === o.digest && x.to === o.to)?.sent) out.push({ what: 'ack', doc: o.digest, to: o.to })
  return out
}

export function kept (b: State, a: State): Kept {
  const has = (xs: State['held'], h: State['held'][number]): boolean => xs.some((x) => x.fetch === h.fetch && x.doc.digest === h.doc.digest)
  return {
    added: a.held.filter((h) => !has(b.held, h)).map((h) => h.doc.digest),
    gone: b.held.filter((h) => !has(a.held, h)).map((h) => h.doc.digest),
    // every outcome the step added, also one for a document that had one (the verdict takes that for a fault)
    outcomes: a.seen.slice(b.seen.length).map((x) => ({ digest: x.digest, outcome: x.outcome })),
    // the kept originals whose reason changed: pickup, document, the reason it now has
    reasons: a.held.flatMap((h): Array<[string, string, string]> => { const o = b.held.find((x) => x.fetch === h.fetch && x.doc.digest === h.doc.digest); return o && o.why !== h.why ? [[h.fetch, h.doc.digest, h.why]] : [] }),
  }
}

const plan = (c: Case): Array<{ part: 'start' | 'step', step: number, s: CaseStep }> => [...c.start.map((s, step) => ({ part: 'start' as const, step, s })), ...c.steps.map((s, step) => ({ part: 'step' as const, step, s }))]

/** The record of a case: every step applied, nothing judged. Inputs and expectations are copied into it. */
const line = (c: Case, part: 'start' | 'step', step: number, s: CaseStep, st: State, r: { state: State, out: Out }): Line => {
  const changed = rows(st, r.state)
  // a stock that is taken is the stock that was given: the state holds it as it came
  if (s.do.t === 'stock' && r.out.answer === 'applied' && !eq(r.state.stock, s.do.stock)) changed.push('GONE or wrong: the stock in place is not the stock that was taken')
  // a send that is kept is the send that was made: the state holds its whole input, and the day
  const d = s.do
  for (const o of r.state.orders) if (!st.orders.some((x) => x.act === o.act) && (d.t !== 'send' || !same(o, { act: d.act, contact: d.contact, text: d.text, ...(d.again !== undefined ? { again: d.again } : {}), at: st.now }))) changed.push(`GONE or wrong: the kept send ${o.act} is not the send that was made`)
  return { case: c.id, part, step, did: copy(s.do), saw: seen(r.out), expected: copy(s.see), rows: changed, stops: stops(st, r.state), kept: kept(st, r.state), took: took(st, r.state), ...(s.the ? { the: s.the } : {}), work: { before: copy(st.pending[0] ?? null), after: copy(r.state.pending[0] ?? null), held: [st.held.length, r.state.held.length], sends: st.sends.filter((x) => x.kind === 'message').length, waiting: st.pending.length, unit: unitOf(st), next: st.pending[1]?.rev ?? null, order: st.pending.length ? null : st.orders.find((o) => o.ended === undefined)?.act ?? null, left: r.state.orders.filter((o) => o.ended === undefined).length }, more: more(st, r.state), made: r.state.sends.filter((x) => x.kind === 'message' && !st.sends.some((y) => y.act === x.act)).map((x) => ({ act: x.act, contact: x.contact, doc: x.digest, to: x.target, at: x.at, ...(x.again !== undefined ? { again: x.again } : {}), text: ((e) => (e?.kind === 'sent' ? e.text : null))(r.state.entries.find((y) => y.kind === 'sent' && y.act === x.act)) })) }
}
/** the unit the oldest stock in work stands at: the own key of a channel, the act of a message, or the pickup and
 *  document of a kept original */
export function unitOf (st: State): string | null {
  const t = st.pending[0]
  if (!t) return null
  if (t.phase === 'keys') return t.stock.rels.flatMap((r) => r.channels)[t.i]?.ownKey ?? null
  if (t.phase === 'stops') return st.sends.filter((x) => x.kind === 'message')[t.i]?.act ?? null
  const h = st.held[t.i]
  return h ? JSON.stringify([h.fetch, h.doc.digest]) : null
}

/** The record of a case: every step applied, nothing judged. Inputs and expectations are copied into it. */
export function record (c: Case, checks: Checks = ALL): { lines: Line[], end: State } {
  let st = empty()
  const lines: Line[] = []
  for (const { part, step, s } of plan(c)) {
    const r = apply(st, copy(s.do), checks, c.pieces === true)
    lines.push(line(c, part, step, s, st, r))
    st = r.state
  }
  return { lines, end: st }
}

/** A case that was written for a stock doing all its work in its own step, run with the work in pieces: after
 *  every stock the step `work` until nothing is left, and a resume one thing at a time until its round is made.
 *  `raw` has every piece as a line of its own. `folded` has one line for each step of the case again, made of
 *  its pieces (the rows of the progress of the work left out), to be held to the case as it is written.
 *  `restartAfter`: the holder goes down and is opened again after that many pieces of work (counted over the
 *  whole run), to see that the work goes on from what was written. */
export function inPieces (c: Case, checks: Checks = ALL, restartAfter = -1): { raw: Line[], folded: Line[], end: State, pieces: number } {
  let st = empty()
  const raw: Line[] = [], folded: Line[] = []
  let pieces = 0
  const progress = (row: string): boolean => row.startsWith('work on stock ')
  for (const { part, step, s } of plan(c)) {
    const mine: Line[] = []
    const go = (did: Step): { state: State, out: Out } => { const r = apply(st, copy(did), checks, true); const l = line(c, part, step, { ...s, do: did }, st, r); mine.push(l); raw.push(l); st = r.state; return r }
    let r = go(s.do)
    if (s.do.t === 'stock') {
      // no more pieces than there are units: the channels of the stocks in work, and for each of them the messages
      // and what is kept
      const bound = st.pending.reduce((n, t) => n + t.stock.rels.flatMap((x) => x.channels).length + st.sends.length + st.held.length + 1, 0)
      for (let n = 0; st.pending.length; n++) {
        if (n >= bound) throw new Error(`the work on a stock was not done after ${bound} pieces (case ${c.id})`)
        go({ t: 'work' }); pieces++
        if (pieces === restartAfter && st.open && st.install) { go({ t: 'restart' }); go({ t: 'open', as: st.install }) }
      }
    }
    if (s.do.t === 'resume') {
      const bound = st.sends.length + st.owed.length + st.tasks.length + 1
      for (let n = 0; r.out.answer === 'resumed: more to look at'; n++) { if (n >= bound) throw new Error(`a resume did not end its round after ${bound} steps (case ${c.id})`); r = go({ t: 'resume' }) }
    }
    const first = mine[0] as Line, last = mine.at(-1) as Line
    const own = mine.filter((l) => l.did.t !== 'restart' && l.did.t !== 'open' || l === first)
    const uniq = (xs: string[]): string[] => [...new Set(xs)]
    folded.push({ ...first,
      saw: { answer: s.do.t === 'resume' ? last.saw.answer : first.saw.answer, wrote: uniq(own.flatMap((l) => l.saw.wrote).filter((x) => !progress(x))), handed: own.flatMap((l) => l.saw.handed), ...(first.saw.called ? { called: first.saw.called } : {}) },
      rows: uniq(own.flatMap((l) => l.rows).filter((x) => !progress(x))), stops: own.flatMap((l) => l.stops),
      kept: { added: own.flatMap((l) => l.kept.added), gone: own.flatMap((l) => l.kept.gone), outcomes: own.flatMap((l) => l.kept.outcomes), reasons: own.flatMap((l) => l.kept.reasons ?? []) }, took: own.flatMap((l) => l.took),
      more: { opened: own.flatMap((l) => l.more?.opened ?? []), closed: own.flatMap((l) => l.more?.closed ?? []), owedAt: own.flatMap((l) => l.more?.owedAt ?? []), proofAt: own.flatMap((l) => l.more?.proofAt ?? []), cost: own.reduce((n, l) => n + (l.more?.cost ?? 0), 0) } })
  }
  return { raw, folded, end: st, pieces }
}

/** What a run in pieces is held to between its pieces, from the record alone. While the work on a stock is not
 *  done: no pickup, no send and no message for the carrier gets anything but "busy", writes or gives out; no
 *  message goes out at all; and no send is stopped by anything but a piece. Each piece moves the work on by
 *  exactly its one unit, to the unit that follows. No write has more rows than a write may have. And in the
 *  end no work is left. */
export function between (raw: Line[]): string[] {
  const faults: string[] = []
  for (const [n, l] of raw.entries()) {
    const w = l.work as Work
    const where = `line ${n} (${l.did.t})`
    const cost = (l.more as More).cost
    if (cost > LIMITS.rows) faults.push(`${where}: a write that costs ${cost}, and a write may cost ${LIMITS.rows}`)
    if (w.held[1] - w.held[0] !== l.kept.added.length - l.kept.gone.length) faults.push(`${where}: what is kept went from ${w.held[0]} to ${w.held[1]}, and the record names ${l.kept.added.length} kept and ${l.kept.gone.length} gone`)
    if (w.waiting > 0) {
      const mustWait = l.did.t === 'fetch' || (l.did.t === 'carry' && l.did.hand.what === 'message')
      // a send is not made: it is kept, with one row and nothing given out, or it is turned away and writes nothing
      if (l.did.t === 'send' && !(l.saw.answer === 'not open' || l.saw.answer.startsWith('halted'))) {
        const keptIt = l.saw.answer.startsWith('kept: ') && eq(l.rows, [`order ${l.did.act}`])
        const turned = (l.saw.answer === 'same act' || l.saw.answer.startsWith('refused: ')) && !l.rows.length
        if (!(keptIt || turned) || l.saw.handed.length || (l.made ?? []).length) faults.push(`${where}: work on a stock was not done, and the send was neither kept nor turned away: ${l.saw.answer}`)
      }
      // (a holder that is not open, or is halted, says that first)
      const shut = l.saw.answer === 'not open' || l.saw.answer.startsWith('halted')
      if (mustWait && !shut && (l.saw.answer !== 'busy' || l.rows.length || l.saw.handed.length || (l.saw.called ?? []).length)) faults.push(`${where}: work on a stock was not done, and the step did not wait: ${l.saw.answer}`)
      for (const h of [...l.saw.handed, ...(l.saw.called ?? [])]) if (h.what === 'message') faults.push(`${where}: a message went out while work on a stock was not done`)
      if (l.did.t !== 'work' && l.stops.length) faults.push(`${where}: a send was stopped by a step that is no piece of the work, while work was not done`)
    }
    if (l.did.t === 'work' && l.saw.answer === 'worked') {
      const b = w.before
      if (!b) {
        // with no stock in work a piece makes the oldest send that is kept, or ends it: that one and nothing else
        if (w.order === null) { faults.push(`${where}: a piece of work with no stock in work and no send that is kept`); continue }
        const mine = l.rows.filter((x) => x.startsWith('order '))
        const sent = eq(mine, [`order ${w.order} sent`]), ended = mine.length === 1 && (mine[0] as string).startsWith(`order ${w.order} not sent: `)
        if (!sent && !ended) faults.push(`${where}: the piece stood at the kept send ${w.order} and wrote [${mine.join('; ')}]`)
        if (sent ? !eq((l.made ?? []).map((m) => m.act), [w.order]) || l.saw.handed.length !== 1 : (l.made ?? []).length > 0 || l.saw.handed.length > 0 || l.rows.length !== 1) faults.push(`${where}: the piece stood at the kept send ${w.order} and made or gave out something else`)
        if (l.stops.length || w.held[0] !== w.held[1] || l.kept.outcomes.length || l.kept.added.length || l.kept.gone.length || (l.kept.reasons ?? []).length) faults.push(`${where}: a piece for a kept send touched something else`)
        continue
      }
      // the stock in work after the piece is the same one, or, where its work is done, the one that was next in
      // line before the piece: named before, not read from what stands there afterwards
      const follows = w.after?.rev ?? null
      if (follows !== b.rev && follows !== w.next) faults.push(`${where}: after the piece the stock in work is ${follows ?? 'none'}, and it was ${b.rev} with ${w.next ?? 'none'} next`)
      // a stock for which nothing is left (the stocks before it did it): its piece is its closing, and touches nothing
      if (w.unit === null) {
        if ((w.after && w.after.rev === b.rev) || !eq(l.rows, [`work on stock ${b.rev} done`]) || l.stops.length || w.held[0] !== w.held[1] || l.kept.outcomes.length || (l.kept.reasons ?? []).length) faults.push(`${where}: nothing was left for stock ${b.rev}, and its piece did more than close its work`)
        continue
      }
      // the unit that follows: one on, or the same place where a kept original went; past the phases that are empty
      const size = (phase: Transition['phase']): number => (phase === 'keys' ? b.stock.rels.flatMap((r) => r.channels).length : phase === 'stops' ? w.sends : w.held[1])
      let next: { phase: Transition['phase'], i: number } | null = { phase: b.phase, i: b.phase === 'kept' && w.held[1] < w.held[0] ? b.i : b.i + 1 }
      while (next && next.i >= size(next.phase)) next = next.phase === 'kept' ? null : { phase: next.phase === 'keys' ? 'stops' : 'kept', i: 0 }
      const a = w.after && w.after.rev === b.rev ? { phase: w.after.phase, i: w.after.i } : null
      if (!eq(a, next)) faults.push(`${where}: the work on stock ${b.rev} stood at ${b.phase} ${b.i} and went to ${a ? `${a.phase} ${a.i}` : 'done'}, not to ${next ? `${next.phase} ${next.i}` : 'done'}`)
      if (b.phase !== 'kept' && w.held[0] !== w.held[1]) faults.push(`${where}: a piece that is not for what is kept changed what is kept`)
      if (b.phase !== 'stops' && l.stops.length) faults.push(`${where}: a piece that is not for the stops stopped a send`)
      // the piece is for the one unit it stood at: that send, that original, and no other
      if (b.phase === 'stops' && l.stops.some((x) => x.act !== w.unit)) faults.push(`${where}: the piece stood at the send ${w.unit} and stopped ${l.stops.map((x) => x.act).join(', ')}`)
      if (b.phase === 'kept') {
        const [f, d] = JSON.parse(w.unit ?? '["", ""]') as [string, string]
        if (l.kept.gone.some((x) => x !== d) || l.kept.gone.length > 1) faults.push(`${where}: the piece stood at the original of pickup ${f} and others went`)
        if (l.kept.gone.length === 1 && !l.rows.includes(`held ${f} ${d} done`)) faults.push(`${where}: the original of pickup ${f} went and its row is not written`)
        if (l.kept.outcomes.some((o) => o.digest !== d)) faults.push(`${where}: the piece stood at the original of pickup ${f} and another document got an outcome`)
        if ((l.kept.reasons ?? []).some(([rf, rd]) => rf !== f || rd !== d)) faults.push(`${where}: the piece stood at the original of pickup ${f} and the reason of another kept original changed`)
      }
      if (b.phase !== 'kept' && (l.kept.reasons ?? []).length) faults.push(`${where}: a piece that is not for what is kept changed the reason of a kept original`)
      if (b.phase !== 'kept' && l.kept.outcomes.length) faults.push(`${where}: a piece that is not for what is kept gave a document its outcome`)
    }
    if (l.did.t !== 'work' && l.did.t !== 'stock' && (l.kept.reasons ?? []).length) faults.push(`${where}: the reason of a kept original changed in a step that is neither a stock nor a piece of its work`)
    if (l.did.t !== 'work' && l.did.t !== 'send' && (l.made ?? []).length) faults.push(`${where}: a step that is neither a send nor a piece of work made a send`)
    if (l.did.t === 'work' && l.saw.answer === 'nothing to do' && w.order !== null) faults.push(`${where}: a send was kept and the step said there was nothing to do`)
    if (l.did.t === 'work' && l.saw.answer === 'nothing to do' && w.waiting > 0) faults.push(`${where}: there was work and the step said there was none`)
  }
  const last = raw.at(-1)
  if (last && (last.work as Work).after) faults.push('at the end work on a stock is left')
  if (last && (last.work as Work).left) faults.push('at the end a send that was kept is left')
  return faults
}

/** the label of the channel a send went on: the channel of the stock in place when it was sent that has the key
 *  the message was handed to (within a stock a key stands for one channel) */
function labelAt (s: Stock | null, target: string): string | undefined {
  for (const r of s?.rels ?? []) for (const ch of r.channels) if (ch.peerKey === target) return ch.label
  return undefined
}
/** why a stock ends a send made for `contact` on the channel `label`, or null: worked out from the stock alone.
 *  The channel is the one of that label (a label names one channel for good; another channel to the same peer
 *  key is another channel), and it counts only where its relationship is one of the contact's. */
function endedBy (s: Stock, contact: string, label: string | undefined): string | null {
  const c = s.contacts.find((x) => x.id === contact || x.aliases.includes(contact))
  if (!c) return 'the contact is gone'
  for (const r of s.rels) if (c.rels.includes(r.id)) for (const ch of r.channels) if (ch.label === label && ch.open) return r.blocked ? 'blocked' : null
  return 'the channel has ended'
}

/** The verdict from a record, in the order of the record. Nothing here asks the rule. */
export function judge (c: Case, lines: Line[]): Fault[] {
  const faults: Fault[] = []
  const p = plan(c)
  if (lines.length !== p.length) faults.push({ part: 'step', step: -1, what: `the record has ${lines.length} lines for ${p.length} steps` })
  let stock: Stock | null = null                                                        // the stock in place, by the record: the last one answered "applied"
  const running = new Map<string, { act: string, contact: string, label: string | undefined }>()   // a message's digest → its send
  const ended = new Map<string, string>()                                               // a message's digest → why it is not handed out any more
  const offered: Array<{ key: string, n: number }> = []                                 // given out since the holder was opened and not yet called
  const given = new Map<string, number>()                                               // a thing → how often it was given out, over the whole record
  const answered = new Set<string>()                                                    // releases whose answer came: pickup and document
 let round: { must: Set<string>, stock: boolean } | null = null                        // a resume's round: the sends it must stop, and whether a stock was in work during it
  const openPairs = new Set<string>()                                                   // the releases that are owed: pickup and document
  let clock = 0                                                                         // the day, by the record's clock steps
  const orders: Array<{ act: string, contact: string, again?: string, day: number, text: string }> = []   // the sends that are kept, by the record: oldest first, with the day the person made each
  let keptCount = 0
  const writtenAt = new Map<string, number>()                                           // a message's digest → the day it was written, from the pickup that brought it
  const madeAt = new Map<string, number>(), takenAt = new Map<string, number>()         // a message's digest → the day its send was made; a document's digest → the day it got its outcome
  const digestOf = new Map<string, string>()                                            // an act → the digest of its message
  const tries: Array<Set<string>> = []                                                  // the acts made for one first send
  const outcome = new Map<string, string>()                                             // a document's digest → the outcome it got, for good
  const keptOpen = new Map<string, number>()                                            // a document's digest → how many originals of it are kept
  const queue: Array<{ rev: number, at: number, due: Array<{ act: string, why: string }> }> = []   // stocks in work, by the record: the day each came into place, the stops each still owes
  /** the stops a step must show: exactly those that are due, each once, each with its row */
  const stopsOf = (at: { part: 'start' | 'step', step: number }, l: Line, due: Array<{ act: string, why: string }>, by: string): void => {
    const text = (x: { act: string, why: string }): string => `send ${x.act} stopped: ${x.why}`
    const same = (x: { act: string, why: string }, y: { act: string, why: string }): boolean => x.act === y.act && x.why === y.why
    for (const d of due) if (!l.stops.some((x) => same(x, d))) faults.push({ ...at, what: `${by} ends the send ${d.act} (${d.why}) and the durable state does not show the stop` })
    l.stops.forEach((x, i) => {
      if (!due.some((d) => same(d, x))) faults.push({ ...at, what: `the durable state shows a stop ${by} gives no reason for: ${text(x)}` })
      else if (l.stops.findIndex((y) => same(x, y)) !== i) faults.push({ ...at, what: `the durable state shows a stop more than once: ${text(x)}` })
      // and each stop was written: its row, made from the value, stands once among the rows of the change
      else if (l.rows.filter((row) => row === text(x)).length !== 1) faults.push({ ...at, what: `the stop is in the state and its row is not written once: ${text(x)}` })
    })
  }
  for (const [i, l] of lines.entries()) {
    const at = { part: l.part, step: l.step }
    // outcomes are taken from every line, also one that is out of its place: what the state showed, it showed
    for (const o of l.kept.outcomes) { if (outcome.has(o.digest)) faults.push({ ...at, what: `the document ${o.digest} got a second outcome` }); else outcome.set(o.digest, o.outcome) }
    for (const [f, d] of (l.more?.opened ?? [])) openPairs.add(JSON.stringify([f, d]))
    const want = p[i]
    if (!want || l.case !== c.id || l.part !== want.part || l.step !== want.step || !eq(l.did, want.s.do) || !eq(l.expected, want.s.see) || l.the !== want.s.the) { faults.push({ ...at, what: `line ${i} of the record is not ${want ? `${want.part} ${want.step}` : 'a step'} of the case "${c.id}" as the case has it` }); continue }
    const d = differ(l.saw, want.s.see)
    if (d) faults.push({ ...at, what: d })
    if (!eq([...l.saw.wrote].sort(), [...l.rows].sort())) faults.push({ ...at, what: `the step says it wrote [${l.saw.wrote.join('; ')}] and the durable state changed by [${l.rows.join('; ')}]` })
    // Outcomes, from the state: a document gets one, once. An acknowledgement goes out only for a document whose
    // outcome is that it was taken or was known: so not for one that is kept, refused or unopened. And a kept
    // original goes only when its document has an outcome.
    for (const h of l.saw.handed) {
      if (h.what !== 'ack') continue
      const o = outcome.get(h.doc)
      if (o === undefined) faults.push({ ...at, what: `an acknowledgement was handed out for a document that has no outcome: ${showHand(h)}` })
      else if (!/^(taken|known)/.test(o)) faults.push({ ...at, what: `an acknowledgement was handed out for a document whose outcome is "${o}": ${showHand(h)}` })
    }
    for (const d of l.kept.gone) if (!outcome.has(d)) faults.push({ ...at, what: `a kept original of ${d} is gone and the document has no outcome` })
    // and the other way: after a whole step no document is kept that has an outcome
    for (const d of l.kept.added) keptOpen.set(d, (keptOpen.get(d) ?? 0) + 1)
    for (const d of l.kept.gone) keptOpen.set(d, (keptOpen.get(d) ?? 0) - 1)
    // (while a stock is in work, a further original of a document that just got its outcome may still wait for
    // its piece; that is held to when the work is done)
    if (!queue.length) for (const [d, n] of keptOpen) if (n > 0 && outcome.has(d)) faults.push({ ...at, what: `the document ${d} has an outcome and an original of it is still kept` })
    // Time and room, from the inputs and the state alone. The clock is followed here. A message is neither given
    // out nor taken to the carrier after the life of its send; an acknowledgement neither after the time it has
    // from the day its document got its outcome. No more originals are kept than there is room for, and a
    // release is given out only for a pickup whose document is kept or has an outcome.
    // (the clock is taken from the step, not from the answer: whole days, never back)
    if (l.did.t === 'clock' && Number.isSafeInteger(l.did.to) && l.did.to >= clock) clock = l.did.to
    // a message is taken only within its life, by the day it was written and the day its outcome is written
    if (l.did.t === 'fetch' && l.did.doc.kind === 'message' && !writtenAt.has(l.did.doc.digest)) writtenAt.set(l.did.doc.digest, l.did.doc.sentAt ?? 0)
    // (a piece of work decides by the day its stock came into place, whenever the piece is done)
    const day = l.did.t === 'work' && queue.length ? (queue[0] as { at: number }).at : clock
    for (const o of l.kept.outcomes) if (/^(taken|known)/.test(o.outcome) && day > (writtenAt.get(o.digest) ?? day) + LIMITS.life) faults.push({ ...at, what: `the message ${o.digest} was taken past its life` })
    // a resume stops the sends that are past their life, each once, with that reason; and no other
    // A resume makes a round, in one step or in several, and looks at each send once. Whether a send is past its
    // life is asked when it is looked at: so a stop in a step of the round is for a send that runs and is past
    // its life on the day of that step, and nothing else is stopped by a resume. A send that was past its life
    // already when the round began is stopped in the round, once, unless a stock came into place during it (then
    // the messages are left alone).
    if (l.did.t === 'restart') round = null
    if (l.did.t === 'resume' && l.saw.answer.startsWith('resumed')) {
      if (!round) { round = { must: new Set(), stock: queue.length > 0 }; if (!queue.length) for (const [digest, s] of running) if (clock > (madeAt.get(digest) ?? clock) + LIMITS.life) round.must.add(s.act) }
      if (queue.length) round.stock = true
      for (const x of l.stops) {
        const digest = digestOf.get(x.act)
        const late = digest !== undefined && running.has(digest) && clock > (madeAt.get(digest) ?? clock) + LIMITS.life
        if (x.why !== 'past its life' || !late || queue.length) { faults.push({ ...at, what: `the durable state shows a stop the resume gives no reason for: send ${x.act} stopped: ${x.why}` }); continue }
        round.must.delete(x.act)
        running.delete(digest as string); ended.set(digest as string, 'stopped (past its life)')
        if (l.rows.filter((row) => row === `send ${x.act} stopped: past its life`).length !== 1) faults.push({ ...at, what: `the stop is in the state and its row is not written once: send ${x.act} stopped: past its life` })
      }
      if (l.saw.answer !== 'resumed: more to look at') {
        // (only for a send that still runs: one that was delivered, stopped by a stock or ended by another try's
        // finding in the meantime has nothing left to stop)
        if (!round.stock) for (const act of round.must) if (running.has(digestOf.get(act) ?? '')) faults.push({ ...at, what: `the send ${act} is past its life at this resume and the durable state does not show the stop once` })
        round = null
      }
    }
    // The messages this step made, from its input and what it gave out: a send that was made at once, or a piece
    // of work that made the oldest send that was kept (then by the input of that send and the day the person made
    // it). What the state shows as made must be exactly these.
    const news: Array<{ act: string, contact: string, again?: string, doc: string, to: string, day: number, text: string }> = []
    if (l.did.t === 'send' && l.saw.answer === 'sent') for (const h of l.saw.handed) if (h.what === 'message') news.push({ act: l.did.act, contact: l.did.contact, ...(l.did.again !== undefined ? { again: l.did.again } : {}), doc: h.doc, to: h.to, day: clock, text: dig('text', l.did.text) })
    if (l.did.t === 'send' && l.saw.answer.startsWith('kept: ')) {
      if (!queue.length && !orders.length) faults.push({ ...at, what: `the send ${l.did.act} was kept, and the device was up to date` })
      orders.push({ act: l.did.act, contact: l.did.contact, ...(l.did.again !== undefined ? { again: l.did.again } : {}), day: clock, text: dig('text', l.did.text) })
    }
    if (l.did.t === 'send' && l.saw.answer === 'sent' && (queue.length || orders.length)) faults.push({ ...at, what: `the send ${l.did.act} was made while the device was not up to date` })
    if (l.did.t === 'work' && l.saw.answer === 'worked' && !queue.length) {
      const o = orders.shift()
      if (!o) faults.push({ ...at, what: 'a piece of work, and the record shows neither a stock with work to do nor a send that is kept' })
      else {
        const msgs = l.saw.handed.filter((h) => h.what === 'message')
        const ended = l.rows.filter((x) => x.startsWith(`order ${o.act} not sent: `)).length === 1
        if (msgs.length === 1 && l.rows.includes(`order ${o.act} sent`)) news.push({ act: o.act, contact: o.contact, ...(o.again !== undefined ? { again: o.again } : {}), doc: msgs[0]!.doc, to: msgs[0]!.to, day: o.day, text: o.text })
        else if (!ended || msgs.length) faults.push({ ...at, what: `the piece was for the kept send ${o.act}, and it was neither made nor ended` })
        if (ended && clock <= o.day + LIMITS.life && l.rows.some((x) => x.endsWith('past its life'))) faults.push({ ...at, what: `the kept send ${o.act} ended as past its life within its life` })
        if (news.length && clock > o.day + LIMITS.life) faults.push({ ...at, what: `the kept send ${o.act} was made past its life` })
      }
    }
    if (!eq((l.made ?? []).map((m) => [m.act, m.contact, m.doc, m.to, m.at, m.again, m.text]), news.map((m) => [m.act, m.contact, m.doc, m.to, m.day, m.again, m.text]))) faults.push({ ...at, what: `the state shows the sends made as ${JSON.stringify(l.made ?? [])}, and the step stands for ${JSON.stringify(news)}` })
    for (const m of news) madeAt.set(m.doc, m.day)
    for (const o of l.kept.outcomes) if (!takenAt.has(o.digest)) takenAt.set(o.digest, day)
    for (const h of [...l.saw.handed, ...(l.saw.called ?? [])]) {
      if (h.what === 'message' && clock > (madeAt.get(h.doc) ?? clock) + LIMITS.life) faults.push({ ...at, what: `a message went out past the life of its send: ${showHand(h)}` })
      if (h.what === 'ack' && clock > (takenAt.get(h.doc) ?? clock) + LIMITS.ack) faults.push({ ...at, what: `an acknowledgement went out past its time: ${showHand(h)}` })
    }
    keptCount += l.kept.added.length - l.kept.gone.length
    if (keptCount > LIMITS.kept) faults.push({ ...at, what: `${keptCount} originals are kept, and there is room for ${LIMITS.kept}` })
    for (const h of [...l.saw.handed, ...(l.saw.called ?? [])]) if (h.what === 'release' && !openPairs.has(JSON.stringify([h.to, h.doc]))) faults.push({ ...at, what: `a release went out for a pickup that owes none: ${showHand(h)}` })
    for (const [f, d] of (l.more?.closed ?? [])) openPairs.delete(JSON.stringify([f, d]))
    // the day an acknowledgement is owed from is the day its message could first be taken; the day of a check is the day it was made
    for (const o of (l.more?.owedAt ?? [])) if (o.at !== day) faults.push({ ...at, what: `the acknowledgement for ${o.digest} is owed from day ${o.at}, and its message was taken by day ${day}` })
    for (const d of (l.more?.proofAt ?? [])) if (d !== clock) faults.push({ ...at, what: `a check carries day ${d}, and it was made on day ${clock}` })
    // Calls at the carrier, apart from what was given out. Every giving out is counted here, per thing, over the
    // whole record; a call is made only for a giving out since the holder was last opened, by its number, and
    // once; once the carrier took an acknowledgement, the other givings out of it are void. No message is taken
    // to the carrier after it was delivered or stopped, no acknowledgement for a document that was not taken or
    // known, no release after its answer came. And a step that asks for a call makes exactly that call, or
    // none where the device says it made none.
    if (l.did.t === 'restart' || l.saw.answer.startsWith('halted')) offered.length = 0
    const key = (h: Hand): string => JSON.stringify([h.what, h.doc, h.to])
    for (const h of l.saw.called ?? []) {
      const k = offered.findIndex((x) => x.key === key(h) && x.n === h.n)
      if (k < 0) faults.push({ ...at, what: `the carrier was called with what was not given out since the holder was opened, or was called before: ${showOffer(h)}` })
      else offered.splice(k, 1)
      if (h.what === 'message' && ended.has(h.doc)) faults.push({ ...at, what: `a message was taken to the carrier that was ${ended.get(h.doc)}: ${showHand(h)}` })
      if (h.what === 'ack' && !/^(taken|known)/.test(outcome.get(h.doc) ?? '')) faults.push({ ...at, what: `an acknowledgement was taken to the carrier for a document that was not taken or known: ${showHand(h)}` })
      if (h.what === 'release' && answered.has(JSON.stringify([h.to, h.doc]))) faults.push({ ...at, what: `a release was taken to the carrier after its answer came: ${showHand(h)}` })
      if (h.what === 'ack' && l.did.t === 'carry' && l.did.answer === 'took') for (let j = offered.length - 1; j >= 0; j--) if (offered[j]!.key === key(h)) offered.splice(j, 1)
    }
    if (l.did.t === 'carry') {
      const made = l.saw.called ?? []
      const asked: Offer = { ...l.did.hand, n: l.did.n }
      const none = l.saw.answer === 'busy' || l.saw.answer === 'no such offer' || l.saw.answer.startsWith('not carried: ') || l.saw.answer.startsWith('halted') || l.saw.answer === 'not open'
      // What the state shows the carrier took is exactly what this step asked for, where a call was made and
      // answered "took": this send and this attempt, or this acknowledgement; for a release nothing; and nothing
      // where no call was made or the carrier did not take it. And its row is written once.
      const due: Took[] = none || l.did.answer !== 'took' || l.did.hand.what === 'release' ? []
        : l.did.hand.what === 'ack' ? [{ what: 'ack', doc: l.did.hand.doc, to: l.did.hand.to }] : [{ what: 'send', doc: l.did.hand.doc, n: l.did.n }]
      if (!eq(l.took, due)) faults.push({ ...at, what: `the state shows the carrier took ${JSON.stringify(l.took)}, and this step stands for ${JSON.stringify(due)}` })
      const tookRows = l.rows.filter((row) => / carried( attempt \d+)?$/.test(row))
      if (tookRows.length !== due.length) faults.push({ ...at, what: `the change of state has ${tookRows.length} row(s) of something the carrier took [${tookRows.join('; ')}], and this step stands for ${due.length}` })
      if (none ? made.length !== 0 : !eq(made, [asked])) faults.push({ ...at, what: none ? `the device says it made no call and one was made: ${made.map(showOffer).join('; ')}` : `the step asks for one call with ${showOffer(asked)} and the calls made were [${made.map(showOffer).join('; ')}]` })
    } else {
      if ((l.saw.called ?? []).length) faults.push({ ...at, what: 'a step that is no hand-over called the carrier' })
      // and nothing is taken by the carrier in a step that is no hand-over
      if (l.took.length) faults.push({ ...at, what: `a step that is no hand-over shows the carrier took ${JSON.stringify(l.took)}` })
    }
    for (const h of l.saw.handed) { const n = (given.get(key(h)) ?? 0) + 1; given.set(key(h), n); offered.push({ key: key(h), n }) }
    if (l.did.t === 'released' && l.saw.answer === 'released') answered.add(JSON.stringify([l.did.fetch, l.did.digest]))
    for (const h of l.saw.handed) if (h.what === 'message' && ended.has(h.doc)) faults.push({ ...at, what: `a message was handed out that was ${ended.get(h.doc)}: ${showHand(h)}` })
    for (const m of news) {
      running.set(m.doc, { act: m.act, contact: m.contact, label: labelAt(stock, m.to) }); digestOf.set(m.act, m.doc)
      // the tries made for one first send, from the inputs: a send made again joins the tries of the one it names
      const fam = (m.again !== undefined ? tries.find((f) => f.has(m.again as string)) : undefined) ?? new Set<string>(m.again !== undefined ? [m.again] : [])
      fam.add(m.act); if (!tries.includes(fam)) tries.push(fam)
    }
    if (l.did.t === 'fetch' && l.did.doc.kind === 'ack' && l.saw.answer === 'delivered') {
      const ref = l.did.doc.ref
      ended.set(ref, 'delivered'); running.delete(ref)
      // the other tries of the same first send that still run are stopped by this finding, and the state shows it;
      // a try that was stopped before is not stopped again, and no other send is touched
      const act = [...digestOf].find(([, d]) => d === ref)?.[0]
      const due: Array<{ act: string, why: string }> = []
      for (const other of tries.find((f) => act !== undefined && f.has(act)) ?? []) {
        const d = digestOf.get(other)
        if (other === act || d === undefined || !running.has(d)) continue
        running.delete(d); ended.set(d, 'stopped (another try was delivered)'); due.push({ act: other, why: 'another try was delivered' })
      }
      for (const x of due) if (!l.stops.some((y) => y.act === x.act && y.why === x.why)) faults.push({ ...at, what: `the finding ends the try ${x.act} and the durable state does not show the stop` })
      for (const y of l.stops) if (!due.some((x) => x.act === y.act && x.why === y.why)) faults.push({ ...at, what: `the durable state shows a stop the finding gives no reason for: send ${y.act} stopped: ${y.why}` })
    }
    if (l.did.t === 'stock' && l.saw.answer === 'applied') {
      stock = l.did.stock
      const due: Array<{ act: string, why: string }> = []
      for (const [digest, s] of running) {
        const why = endedBy(l.did.stock, s.contact, s.label)
        if (!why) continue
        // from here on the send is ended for everything that goes out, whenever its stop is written
        running.delete(digest); ended.set(digest, `stopped (${why})`)
        due.push({ act: s.act, why })
      }
      // Where the stock leaves its work to pieces, the stops are written by them: each once, by the time the
      // work on this stock is done. Otherwise they stand in the stock's own step.
      if (l.rows.includes(`work on stock ${l.did.stock.rev} to do`)) queue.push({ rev: l.did.stock.rev, at: clock, due })
      else stopsOf(at, l, due, 'the stock')
    }
    if (l.did.t === 'work' && l.saw.answer === 'worked') {
      const tr = queue[0]
      // (with no stock in work the piece was for a send that is kept: held to that above)
      if (tr) {
        for (const x of l.stops) {
          const k = tr.due.findIndex((d) => d.act === x.act && d.why === x.why)
          if (k < 0) faults.push({ ...at, what: `the durable state shows a stop the stock in work gives no reason for: send ${x.act} stopped: ${x.why}` })
          else { tr.due.splice(k, 1); if (l.rows.filter((row) => row === `send ${x.act} stopped: ${x.why}`).length !== 1) faults.push({ ...at, what: `the stop is in the state and its row is not written once: send ${x.act} stopped: ${x.why}` }) }
        }
        // the stops are written in the phase that is for them: by its end none is owed any more
        const w = l.work
        const left = w && w.before && w.before.phase === 'stops' && !(w.after && w.after.rev === w.before.rev && w.after.phase === 'stops')
        if (left || l.rows.includes(`work on stock ${tr.rev} done`)) { for (const d of tr.due) faults.push({ ...at, what: `the work on stock ${tr.rev} is done, and the stop it owed is not written: send ${d.act} stopped: ${d.why}` }); tr.due.length = 0 }
        if (l.rows.includes(`work on stock ${tr.rev} done`)) {
          queue.shift()
          // with the work on a stock done, no document that has an outcome is still kept: each stock goes through all that is kept
          for (const [d, n] of keptOpen) if (n > 0 && outcome.has(d)) faults.push({ ...at, what: `the document ${d} has an outcome and an original of it is still kept` })
        }
      }
    }
  }
  if (queue.length) faults.push({ part: 'step', step: -1, what: `at the end of the record work on stock ${queue[0]!.rev} is left` })
  if (orders.length) faults.push({ part: 'step', step: -1, what: `at the end of the record the kept send ${orders[0]!.act} is left` })
  const carriers = p.filter((x) => x.part === 'step' && x.s.the).map((x) => x.s.the as string)
  for (const id of Object.keys(c.needs)) { const n = carriers.filter((x) => x === id).length; if (n !== 1) faults.push({ part: 'step', step: -1, what: n ? `${n} steps carry the transition "${id}"` : `no step carries the transition "${id}"` }) }
  for (const id of new Set(carriers)) if (!Object.hasOwn(c.needs, id)) faults.push({ part: 'step', step: -1, what: `a step names the transition "${id}", which the case does not need` })
  if (!Object.keys(c.needs).length) faults.push({ part: 'step', step: -1, what: 'the case names no transition it is about' })
  if (c.start.some((s) => s.the)) faults.push({ part: 'start', step: -1, what: 'a step of the start names a transition' })
  return faults
}

export function run (c: Case, checks: Checks = ALL): Verdict {
  const { lines, end } = record(c, checks)
  const faults = judge(c, lines)
  return { case: c.id, passed: faults.length === 0, faults, ...(faults[0] ? { first: faults[0] } : {}), lines, end }
}

export function describe (s: Step): string {
  switch (s.t) {
    case 'open': return s.as ? `open as ${s.as.installation} of ${s.as.admission}/${s.as.generation} (${s.as.role})` : 'open as a single holder'
    case 'stock': return `stock ${s.stock.rev}: contacts ${s.stock.contacts.map((c) => `${c.id}${c.aliases.length ? ` (earlier ${c.aliases.join(', ')})` : ''}→${c.rels.join('+')}`).join(', ') || 'none'}; ${s.stock.rels.map((r) => `${r.id}${r.blocked ? ' blocked' : ''} [${r.channels.map((c) => `${c.label} ${c.ownKey}/${c.peerKey} ${c.open ? 'open' : 'ended'}${c.released ? '' : ' not released'}${c.ready ? '' : ' not ready'}${c.keyHeld ? '' : ' key let go'}`).join(', ')}]`).join(', ')}`
    case 'send': return `send ${s.act} to ${s.contact}: "${s.text}"${s.again !== undefined ? `, again for ${s.again}` : ''}`
    case 'fetch': return `fetch ${s.fetch}: ${s.doc.kind} ${s.doc.digest} for ${s.doc.toKey} from ${s.doc.fromKey}${s.doc.kind === 'ack' ? ` naming ${s.doc.ref}` : s.doc.kind === 'message' ? ` (${s.doc.mid}: "${s.doc.body}")` : ''}`
    case 'released': return `the release of ${s.fetch} ${s.digest} is answered: ${s.answer}`
    case 'read': return `read ${s.act}: ${s.lines.join(', ')}`
    case 'act': return `act ${s.name}`
    case 'work': return 'one piece of the work a stock left'
    case 'clock': return `the clock goes to day ${s.to}`
    case 'carry': return `the device is to take ${showOffer({ ...s.hand, n: s.n })} to the carrier; if it makes the call, the carrier answers: ${s.answer}`
    case 'report': return `the carrier reports of ${showOffer({ ...s.hand, n: s.n })}: ${s.status}`
    default: return s.t
  }
}
