// Waking, flow A: when a sender asks the mediator to wake a recipient, and
// when never. A small model, not the library: a state is plain data and
// `step` is the whole rule. The walk (enumerate.ts) runs every schedule of a
// small setup; the traces (traces/*.json) are written from it.
//
// One sending installation (Astra 23: one entitled installation per act;
// replication to further sender devices gives no new right, an open edge of
// N2). Its mediator sessions, its outbox and its durable mark of spent rights
// are modelled; the mediators of the deposits stand as the source and the
// measurements show them (binding/README.md, "Waking"), not as wished.
//
// The words:
//
//   act       a human act (message, trust given, verification confirmed,
//             contact request or its acceptance) or a non-waking output
//             (receipt, profile, a technical re-issue). An act yields outputs.
//   bearer    the output of a waking act that carries its right (S1).
//   right     one per waking act and recipient mailbox, from the act on; it
//             outlives restarts and intermediate states (S1) until spent.
//   frame     one packing of an output, written to a mailbox in a session;
//             its queue id names exactly these bytes. A resend is a new frame.
//   mark      the durable note that a right is spent, with the queue id that
//             spent it, written before the request is sent (S2). One step.
//   request   `messaging/wake/request` for that queue id, sent at the mediator
//             of the deposit over the session the frame went over (S3).
//
// The request is an effect of the rule: a written bearer frame leaves a job,
// the job marks and then asks. Answers to a request change nothing the
// delivery holds (S4).

export type Kind = 'message' | 'trust' | 'reissue' | 'receipt' | 'profile' | 'confirm' | 'propose' | 'accept'
/** S1: the acts that wake. `propose` and `accept` under D1, each to its own deadline (`clock`). */
export const WAKING: readonly Kind[] = ['message', 'trust', 'confirm', 'propose', 'accept']
export const INVITED: readonly Kind[] = ['propose', 'accept']
/** Mutations of the rule, each a faulty player (mutants.ts): the walk or a trace must catch every one. */
export type Mutation = 'never' | 'twice' | 'wrongQid' | 'swapTargets' | 'newSession' | 'askBeforeMark' | 'markInDeadSession' | 'markWhenDown'
  | 'markLate' | 'homeMediator' | 'askWhenDown' | 'staleQid' | 'missing' | 'noJobAfterFailedMark' | 'stall' | 'askLate' | 'acceptIssue'
  | 'answerStatus' | 'trustRestart' | 'knownThread' | 'knownCounter' | 'lostTrust' | 'wakeReissue' | 'knownCounterOnly' | 'lostDutyRight'
  | 'cachedMark' | 'mailboxOnly' | HoldBack
/** Faulty players that hold a write back on the wake path (Z3, N3). */
export type HoldBack = 'waitAnswer' | 'heldAfterRefusal' | 'waitSibling' | 'waitAfterRefusal' | 'waitOther' | 'waitNew' | 'waitBatch' | 'noRetryAfterRefusal'
  | 'waitIssue'
const unanswered = (r: Request): boolean => r.answers.length === 0, refused = (r: Request): boolean => r.answers.includes('refused')
const HOLD: Record<HoldBack, (s: State, en: Entry, m: string) => boolean> = {
  waitAnswer: (s, en, m) => s.requests.some((r) => r.m === m && unanswered(r)),
  heldAfterRefusal: (s) => s.requests.some((r) => r.at === 'refused'),
  waitSibling: (s, en) => !en.writes && s.requests.some((r) => r.act === outOf(s, en.out).act && unanswered(r)),
  waitAfterRefusal: (s, en) => en.writes > 0 && s.requests.some(refused),
  waitOther: (s, en) => s.requests.some((r) => r.to !== en.to && unanswered(r)),
  waitNew: (s, en) => !en.writes && s.requests.some(unanswered),
  waitBatch: (s, en) => s.requests.some((r) => r.to === en.to && unanswered(r) && frameOf(s, r.qid).out !== en.out),
  noRetryAfterRefusal: (s, en) => s.requests.some((r) => r.to === en.to && refused(r)),
  waitIssue: (s, en) => en.out.startsWith('issue') && s.requests.some(unanswered),
}
/** `to`: the recipient's mailboxes and the mediator each lives at; `wake: false` takes the whole wake path away (Z3) */
export type Setup = { acts: Kind[], to: Record<string, string>, limit?: Partial<typeof LIMIT>, wake?: false, mutate?: Mutation }
/** The bounds of the walk: writes per outbox entry, sessions per mediator, what the world may do once; `fates: 0` leaves
 *  the frames in flight (no storing, dropping, collecting, receipts, lapsing), for setups about the sender alone. */
export const LIMIT = { writes: 2, sessions: 2, crashes: 1, markFails: 1, answers: 1, threads: 2, fates: 1 }
export const HOME = 'M'
export const limits = (setup: Setup): typeof LIMIT => ({ ...LIMIT, ...setup.limit })

export type Out = { id: string, act: number, bears: boolean, to?: string }
export type Entry = { out: string, to: string, writes: number, receipt: boolean }
export type Fate = 'flight' | 'stored' | 'dropped' | 'collected'
export type Frame = { qid: string, out: string, to: string, m: string, gen: number, fate: Fate }
/** `at`, what the mediator does with it, the handover to flow C: `sent`; `refused` (proof, never evaluated); accepted
 *  and then a `candidate` for evaluation (the mail is stored), `held` (not stored yet), `candidate when stored`,
 *  `lapsed` (held 120 s, nothing stored) or `none` (already collected). Answers follow the verdict. */
export type At = 'sent' | 'refused' | 'candidate' | 'held' | 'candidate when stored' | 'lapsed' | 'none'
export type Request = { act: number, to: string, qid: string, m: string, gen: number, at: At, answers: string[] }
/** `clock`: only under `cachedMark`, the deadline as it stood at the write */
export type Job = { qid: string, stage: 'mark' | 'ask', clock?: number }
/** a spent right: the queue id that spent it, and how many frames were written then */
export type Spent = { qid: string, written: number }
export type State = {
  acted: number[], threads: number, duties: string[], outs: Out[], outbox: Entry[], frames: Frame[]
  /** D1: 0 before the code's `_exp`, 1 within the 60 s tolerance after it, 2 past both */
  sessions: Record<string, { gen: number, up: boolean }>, crashes: number, clock: number
  // the wake path: durable spent rights (with the queue id that spent each), volatile jobs, requests, failed marks
  spent: Record<string, Spent>, jobs: Job[], requests: Request[]
  /** a world event, kept as a fact: the frames whose mark failed to be written */
  markFailed: string[]
}
export type Event =
  | { act: number } | { thread: true } | { issue: string } | { revoke: true } | { connect: string } | { end: string } | { crash: true } | { expire: true }
  | { write: number } | { store: string } | { drop: string } | { collect: string } | { receipt: number }
  | { mark: string } | { ask: string } | { markFails: string } | { verdict: number, ok: boolean } | { answer: number } | { lapse: number }

export const mediators = (setup: Setup): string[] => [...new Set(Object.values(setup.to))].sort()
export const start = (setup: Setup): State => ({
  acted: [], threads: 0, duties: [], outs: [], outbox: [], frames: [], sessions: Object.fromEntries(mediators(setup).map((m) => [m, { gen: 0, up: false }])),
  crashes: 0, clock: 0, spent: {}, jobs: [], requests: [], markFailed: [],
})
export const rightOf = (act: number, to: string): string => `${act}>${to}`
export const kindOf = (setup: Setup, act: number): Kind => setup.acts[act] as Kind
/** D1, the app's deadlines (acts.ts): a proposal while its code holds (`_exp`), an acceptance up to 60 s after it */
export const inTime = (k: Kind, clock: number): boolean => k === 'propose' ? clock === 0 : k === 'accept' ? clock <= 1 : true
const frameOf = (s: State, qid: string): Frame => s.frames.find((f) => f.qid === qid) as Frame
const outOf = (s: State, id: string): Out => s.outs.find((o) => o.id === id) as Out

/** What an act yields at once. Trust opens a duty per relationship (here: per mailbox) and its mapping comes when the duty
 *  is done (trust/duties.ts:141-155, trust/mapping.ts:545-559). A counter-confirmation's document exists once the thread
 *  is known (ceremony.ts:550-577, 653-711). An acceptance yields acceptance and issue (shared-connect-flow.ts:237-255). */
function outputs (setup: Setup, s: State, i: number): Out[] {
  const k = kindOf(setup, i)
  if (k === 'trust') { s.duties = Object.keys(setup.to); return [] }
  if (k === 'confirm') return s.threads > 0 && setup.mutate !== 'knownThread' ? [{ id: `counter${i}`, act: i, bears: setup.mutate !== 'knownCounter' && setup.mutate !== 'knownCounterOnly' }] : []
  if (k === 'accept') { const swap = setup.mutate === 'acceptIssue'; return [{ id: `accept${i}`, act: i, bears: !swap }, { id: `issue${i}`, act: i, bears: swap }] }
  return [{ id: `${k}${i}`, act: i, bears: WAKING.includes(k) || (k === 'reissue' && setup.mutate === 'wakeReissue') }]
}
const emit = (setup: Setup, s: State, outs: Out[]): void => {
  for (const o of outs) { s.outs.push(o); for (const to of o.to ? [o.to] : Object.keys(setup.to)) s.outbox.push({ out: o.id, to, writes: 0, receipt: false }) }
}

/** The one check before spending and again right before sending (S3, D1): the frame's session is still open and the one
 *  it went over, and an invited act is still in time. */
function holds (setup: Setup, s: State, f: Frame, at: 'mark' | 'ask'): boolean {
  const ses = s.sessions[f.m] as State['sessions'][string], mut = setup.mutate
  const session = (ses.up || (at === 'ask' ? mut === 'askWhenDown' : mut === 'markWhenDown')) && (mut === 'newSession' || ses.gen === f.gen)
  const timely = inTime(kindOf(setup, outOf(s, f.out).act), s.clock) || (at === 'ask' ? mut === 'askLate' : mut === 'markLate')
  return timely && (session || (at === 'mark' && mut === 'markInDeadSession'))
}
/** The mediator's evaluation of an accepted request (source: rule 2, arming up to 120 s), as far as A sees it: stored and
 *  not collected is a candidate; not stored yet (or dropped: it cannot tell) is held; collected is nothing. */
function evaluate (s: State, m: string, qid: string): At {
  const f = s.frames.find((x) => x.qid === qid && x.m === m)
  return !f || f.fate === 'collected' ? 'none' : f.fate === 'stored' ? 'candidate' : 'held'
}

const copy = (s: State): State => ({
  ...s, acted: [...s.acted], duties: [...s.duties], outs: [...s.outs], outbox: s.outbox.map((x) => ({ ...x })), frames: s.frames.map((x) => ({ ...x })),
  sessions: Object.fromEntries(Object.entries(s.sessions).map(([k, v]) => [k, { ...v }])), spent: Object.fromEntries(Object.entries(s.spent).map(([k, v]) => [k, { ...v }])), jobs: s.jobs.map((x) => ({ ...x })),
  requests: s.requests.map((x) => ({ ...x, answers: [...x.answers] })), markFailed: [...s.markFailed],
})

/** The rule: the state after `e`, or null where `e` cannot happen. */
export function step (setup: Setup, prev: State, e: Event): State | null {
  const s = copy(prev), mut = setup.mutate, LIMIT = limits(setup), wake = setup.wake !== false
  const job = (qid: string, stage: Job['stage']): Job | undefined => s.jobs.find((j) => j.qid === qid && j.stage === stage)
  const dropJob = (qid: string): void => { s.jobs = s.jobs.filter((j) => j.qid !== qid) }
  if ('act' in e) {
    if (s.acted.includes(e.act) || e.act >= setup.acts.length || !inTime(kindOf(setup, e.act), s.clock)) return null
    s.acted.push(e.act); emit(setup, s, outputs(setup, s, e.act))
  } else if ('thread' in e) {
    if (!setup.acts.includes('confirm') || s.threads >= LIMIT.threads) return null
    s.threads++
    // the bundle arrives: a record waiting for its thread issues its document; a second arrival is known and issues none
    for (const i of s.acted) if (kindOf(setup, i) === 'confirm' && !s.outs.some((o) => o.act === i)) emit(setup, s, [{ id: `counter${i}`, act: i, bears: mut !== 'knownCounter' }])
  } else if ('issue' in e) {
    if (!s.duties.includes(e.issue)) return null
    s.duties = s.duties.filter((d) => d !== e.issue)
    const i = s.acted.find((a) => kindOf(setup, a) === 'trust') as number
    emit(setup, s, [{ id: `trust${i}>${e.issue}`, act: i, bears: !(mut === 'lostDutyRight' && s.crashes), to: e.issue }])
  } else if ('revoke' in e) {
    if (!s.duties.length) return null
    s.duties = []                    // trust taken back before the mapping is issued: no mapping, nothing to ask for
  } else if ('connect' in e) {
    const ses = s.sessions[e.connect]
    if (!ses || ses.up || ses.gen >= LIMIT.sessions) return null
    ses.gen++; ses.up = true
  } else if ('end' in e) {
    const ses = s.sessions[e.end]
    if (!ses?.up) return null
    ses.up = false
  } else if ('crash' in e) {
    if (s.crashes >= LIMIT.crashes) return null
    s.crashes++; s.jobs = []
    if (mut === 'trustRestart') s.duties = []
    for (const ses of Object.values(s.sessions)) ses.up = false
  } else if ('expire' in e) {
    if (s.clock >= 2 || !setup.acts.some((k) => INVITED.includes(k))) return null
    s.clock++
  } else if ('write' in e) {
    const en = s.outbox[e.write]
    if (!en || en.receipt || en.writes >= LIMIT.writes) return null
    const m = setup.to[en.to] as string, ses = s.sessions[m] as State['sessions'][string]
    if (!ses.up || (mut && mut in HOLD && HOLD[mut as HoldBack](s, en, m))) return null
    const qid = `q${s.frames.length + 1}`, o = outOf(s, en.out)
    en.writes++
    s.frames.push({ qid, out: en.out, to: en.to, m, gen: ses.gen, fate: 'flight' })
    // `missing` (Astra 24/25): a resend makes no job; `noJobAfterFailedMark`: none once a mark failed
    if (wake && o.bears && (mut !== 'missing' || en.writes === 1) && (mut !== 'noJobAfterFailedMark' || !s.markFailed.length)
      && (mut !== 'lostTrust' || !s.crashes || kindOf(setup, o.act) !== 'trust')) s.jobs.push({ qid, stage: mut === 'askBeforeMark' ? 'ask' : 'mark', ...(mut === 'cachedMark' ? { clock: s.clock } : {}) })
  } else if ('store' in e || 'drop' in e) {
    const f = s.frames.find((x) => x.qid === ('store' in e ? e.store : e.drop))
    if (!f || f.fate !== 'flight') return null
    f.fate = 'store' in e ? 'stored' : 'dropped'
    if (f.fate === 'stored') for (const r of s.requests) if (r.qid === f.qid && r.m === f.m && r.at === 'held') r.at = 'candidate when stored'
  } else if ('collect' in e) {
    const fs = s.frames.filter((f) => f.to === e.collect && f.fate === 'stored')
    if (!fs.length) return null
    for (const f of fs) f.fate = 'collected'
  } else if ('receipt' in e) {
    const en = s.outbox[e.receipt]
    if (!en || en.receipt || !s.frames.some((f) => f.out === en.out && f.to === en.to && f.fate === 'collected')) return null
    en.receipt = true
  } else if ('mark' in e) {
    if (!job(e.mark, 'mark')) return null
    const f = frameOf(s, e.mark), right = mut === 'mailboxOnly' ? `0>${f.to}` : rightOf(outOf(s, f.out).act, f.to), at = (job(e.mark, 'mark') as Job).clock
    if (mut === 'askBeforeMark') { if (!(right in s.spent)) s.spent[right] = { qid: e.mark, written: s.frames.length }; dropJob(e.mark); return s }
    // one step: check, spend (Bauregel 1); a frame whose session ended or whose right is spent spends nothing
    if (!holds(setup, at === undefined ? s : { ...s, clock: at }, f, 'mark') || (mut !== 'twice' && right in s.spent)) { dropJob(e.mark); return s }
    s.spent[right] = { qid: e.mark, written: s.frames.length }
    ;(job(e.mark, 'mark') as Job).stage = 'ask'
  } else if ('ask' in e) {
    if (!job(e.ask, 'ask') || (mut === 'stall' && s.requests.length)) return null
    const f = frameOf(s, e.ask), o = outOf(s, f.out)
    dropJob(e.ask)
    if (mut === 'askBeforeMark' && rightOf(o.act, f.to) in s.spent) return s
    // the last check, with no pause before the send (Bauregel 3)
    if (mut === 'never' || !holds(setup, s, f, 'ask')) return s
    const others = Object.keys(setup.to).filter((t) => t !== f.to)
    const to = mut === 'swapTargets' && others.length ? others[0] as string : f.to
    const qid = mut === 'wrongQid' ? `q${s.frames.length + 1}` : mut === 'staleQid' ? (s.frames.find((x) => x.out === f.out && x.to === f.to) as Frame).qid : f.qid
    // `homeMediator`: the request goes to the home mediator, whose sessions the setup does not walk
    const m = mut === 'homeMediator' ? HOME : f.m, gen = s.sessions[m]?.gen ?? 0
    s.requests.push({ act: o.act, to, qid, m, gen, at: 'sent', answers: [] })
    if (mut === 'askBeforeMark') s.jobs.push({ qid: e.ask, stage: 'mark' })   // the mark only after the send
  } else if ('markFails' in e) {
    if (!job(e.markFails, 'mark') || s.markFailed.length >= LIMIT.markFails || mut === 'askBeforeMark') return null
    s.markFailed.push(e.markFails); dropJob(e.markFails)
  } else if ('verdict' in e) {
    const r = s.requests[e.verdict]
    if (!r || r.at !== 'sent') return null
    r.at = e.ok ? evaluate(s, r.m, r.qid) : 'refused'     // a refusal (proof) never reaches the evaluation
  } else if ('answer' in e) {
    const r = s.requests[e.answer]
    if (!r || r.at === 'sent' || r.answers.length >= LIMIT.answers) return null
    r.answers.push(r.at === 'refused' ? 'refused' : '{}')   // kept for a local diagnosis; nothing reads it (S4)
    if (mut === 'answerStatus' && s.outbox[0]) s.outbox[0].receipt = true
  } else if ('lapse' in e) {
    const r = s.requests[e.lapse]
    if (!r || r.at !== 'held') return null
    r.at = 'lapsed'                  // 120 s passed with nothing stored under the id
  }
  return s
}

/** Every event worth trying in `s`; `step` decides which can happen. The same list with and without the wake path. */
export function * events (setup: Setup, s: State): Generator<Event> {
  const fates = limits(setup).fates > 0
  for (let i = 0; i < setup.acts.length; i++) if (!s.acted.includes(i)) yield { act: i }
  if (setup.acts.includes('confirm')) yield { thread: true }
  for (const d of s.duties) yield { issue: d }
  if (s.duties.length) yield { revoke: true }
  for (const m of mediators(setup)) yield s.sessions[m]?.up ? { end: m } : { connect: m }
  yield { crash: true }; yield { expire: true }
  for (let i = 0; i < s.outbox.length; i++) if (!s.outbox[i]?.receipt) { yield { write: i }; if (fates) yield { receipt: i } }
  if (fates) for (const f of s.frames) if (f.fate === 'flight') { yield { store: f.qid }; yield { drop: f.qid } }
  if (fates) for (const to of Object.keys(setup.to)) yield { collect: to }
  for (const j of s.jobs) { yield j.stage === 'mark' ? { mark: j.qid } : { ask: j.qid }; yield { markFails: j.qid } }
  for (let i = 0; i < s.requests.length; i++) { yield { verdict: i, ok: true }; yield { verdict: i, ok: false }; yield { answer: i }; if (fates) yield { lapse: i } }
}
