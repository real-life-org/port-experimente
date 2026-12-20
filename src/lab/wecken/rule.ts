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
//   bearer    the one output of a waking act that carries its right (S1).
//   right     one per waking act and recipient mailbox, from the act on; it
//             outlives restarts and intermediate states (S1) until spent.
//   frame     one packing of an output, written to a mailbox in a session;
//             its queue id names exactly these bytes. A resend is a new frame.
//   mark      the durable note that a right is spent, written before the
//             request is sent (S2). One step: check, spend.
//   request   `messaging/wake/request` for one frame, sent at the mediator of
//             the deposit over the session the frame went over (S3).
//
// The request is an effect of the rule: a written bearer frame leaves a job,
// the job marks and then asks. The walk forces every job to its end.
// Answers to a request change nothing the delivery holds (S4).

export type Kind = 'message' | 'trust' | 'reissue' | 'receipt' | 'profile' | 'confirm' | 'propose' | 'accept'
/** S1: the acts that wake; the last two under D1, while the sender's own invitation (or the code it answers) holds */
export const WAKING: readonly Kind[] = ['message', 'trust', 'confirm', 'propose', 'accept']
export const INVITED: readonly Kind[] = ['propose', 'accept']
/** Mutations of the rule: each must turn the oracle red (tests/wecken-mutations.test.ts). */
export type Mutation = 'never' | 'twice' | 'wrongQid' | 'swapTargets' | 'newSession' | 'waitAnswer' | 'askBeforeMark' | 'markInDeadSession' | 'homeMediator' | 'askWhenDown'
/** `to`: the recipient's mailboxes and the mediator each lives at; `wake: false` takes the whole wake path away (Z3) */
export type Setup = { acts: Kind[], to: Record<string, string>, limit?: Partial<typeof LIMIT>, wake?: false, mutate?: Mutation }
/** The bounds of the walk: writes per outbox entry, sessions per mediator, what the world may do once; `fates: 0` leaves
 *  the frames in flight (no storing, dropping, collecting, receipts, lapsing), for setups about the sender alone. */
export const LIMIT = { writes: 2, sessions: 2, crashes: 1, markFails: 1, answers: 1, threads: 2, fates: 1 }
export const HOME = 'M'
export const limits = (setup: Setup): typeof LIMIT => ({ ...LIMIT, ...setup.limit })

export type Out = { id: string, act: number, bears: boolean }
export type Entry = { out: string, to: string, writes: number, receipt: boolean }
export type Fate = 'flight' | 'stored' | 'dropped' | 'collected'
export type Frame = { qid: string, out: string, to: string, m: string, gen: number, fate: Fate }
/** `at`: what the mediator does with it (source rules 1-2 and arming): the ring is handed to flow C */
export type Request = { act: number, to: string, qid: string, m: string, gen: number, at: 'rung' | 'held' | 'rung when stored' | 'lapsed' | 'none', answers: string[] }
export type Job = { qid: string, stage: 'mark' | 'ask' }
export type State = {
  acted: number[], threads: number, outs: Out[], outbox: Entry[], frames: Frame[]
  sessions: Record<string, { gen: number, up: boolean }>, crashes: number, invite: boolean
  // the wake path: durable spent rights, volatile jobs, the requests sent and how often a mark failed
  spent: string[], jobs: Job[], requests: Request[], markFails: number
  /** for the oracle only, never read by the rule: per frame, nothing disturbed it since its write, and its right was open then */
  ghost: Record<string, { clean: boolean, fresh: boolean }>
}
export type Event =
  | { act: number } | { thread: true } | { connect: string } | { end: string } | { crash: true } | { inviteEnds: true }
  | { write: number } | { store: string } | { drop: string } | { collect: string } | { receipt: number }
  | { mark: string } | { ask: string } | { markFails: string } | { answer: number, kind: '{}' | 'refused' } | { lapse: number }
/** Events that exist only on the wake path. */
export const WAKE_ONLY = ['mark', 'ask', 'markFails', 'answer', 'lapse'] as const

export const mediators = (setup: Setup): string[] => [...new Set(Object.values(setup.to))].sort()
export const start = (setup: Setup): State => ({
  acted: [], threads: 0, outs: [], outbox: [], frames: [], sessions: Object.fromEntries(mediators(setup).map((m) => [m, { gen: 0, up: false }])),
  crashes: 0, invite: true, spent: [], jobs: [], requests: [], markFails: 0, ghost: {},
})
const wakes = (setup: Setup): boolean => setup.wake !== false
export const rightOf = (act: number, to: string): string => `${act}>${to}`
export const kindOf = (setup: Setup, act: number): Kind => setup.acts[act] as Kind
const frameOf = (s: State, qid: string): Frame => s.frames.find((f) => f.qid === qid) as Frame
const outOf = (s: State, id: string): Out => s.outs.find((o) => o.id === id) as Out

/** What an act yields. A counter-confirmation's document exists only once the thread is known (ceremony.ts:550-577,
 *  653-711); an acceptance yields its acceptance and the inviter's issue (shared-connect-flow.ts:237-255). */
function outputs (setup: Setup, s: State, i: number): Out[] {
  const k = kindOf(setup, i)
  if (k === 'confirm') return s.threads > 0 ? [{ id: `counter${i}.1`, act: i, bears: true }] : []
  if (k === 'accept') return [{ id: `accept${i}`, act: i, bears: true }, { id: `issue${i}`, act: i, bears: false }]
  return [{ id: `${k}${i}`, act: i, bears: WAKING.includes(k) }]
}
const emit = (setup: Setup, s: State, outs: Out[]): void => {
  for (const o of outs) { s.outs.push(o); for (const to of Object.keys(setup.to)) s.outbox.push({ out: o.id, to, writes: 0, receipt: false }) }
}

/** The one check before spending and again right before sending (S3, D1): the frame's session is still the one it went
 *  over, and an invited act's invitation still holds. */
function holds (setup: Setup, s: State, f: Frame, at: 'mark' | 'ask'): boolean {
  const ses = s.sessions[f.m] as State['sessions'][string]
  const session = (ses.up || (at === 'ask' && setup.mutate === 'askWhenDown')) && (setup.mutate === 'newSession' || ses.gen === f.gen)
  const invited = !INVITED.includes(kindOf(setup, outOf(s, f.out).act)) || s.invite
  return invited && (session || (at === 'mark' && setup.mutate === 'markInDeadSession'))
}
/** The mediator's view of a request (source: rule 2, arming up to 120 s): stored and not collected rings; not stored yet
 *  (or never, if dropped: the mediator does not know) is held; collected rings nothing. The sender sees none of it. */
function classify (s: State, m: string, qid: string): Request['at'] {
  const f = s.frames.find((x) => x.qid === qid && x.m === m)
  return !f || f.fate === 'collected' ? 'none' : f.fate === 'stored' ? 'rung' : 'held'
}

const copy = (s: State): State => ({
  ...s, acted: [...s.acted], outs: [...s.outs], outbox: s.outbox.map((x) => ({ ...x })), frames: s.frames.map((x) => ({ ...x })),
  sessions: Object.fromEntries(Object.entries(s.sessions).map(([k, v]) => [k, { ...v }])), spent: [...s.spent], jobs: s.jobs.map((x) => ({ ...x })),
  requests: s.requests.map((x) => ({ ...x, answers: [...x.answers] })), ghost: Object.fromEntries(Object.entries(s.ghost).map(([k, v]) => [k, { ...v }])),
})

/** The rule: the state after `e`, or null where `e` cannot happen. */
export function step (setup: Setup, prev: State, e: Event): State | null {
  const s = copy(prev), mut = setup.mutate, LIMIT = limits(setup)
  const job = (qid: string, stage: Job['stage']): Job | undefined => s.jobs.find((j) => j.qid === qid && j.stage === stage)
  const dropJob = (qid: string): void => { s.jobs = s.jobs.filter((j) => j.qid !== qid) }
  if ('act' in e) {
    if (s.acted.includes(e.act) || e.act >= setup.acts.length) return null
    s.acted.push(e.act); emit(setup, s, outputs(setup, s, e.act))
  } else if ('thread' in e) {
    if (!setup.acts.includes('confirm') || s.threads >= LIMIT.threads) return null
    s.threads++
    // the bundle arrives: a confirmed record waiting for its thread issues its document; a second arrival issues it again
    for (const i of s.acted) if (kindOf(setup, i) === 'confirm') emit(setup, s, [{ id: `counter${i}.${s.outs.filter((o) => o.act === i).length + 1}`, act: i, bears: true }])
  } else if ('connect' in e) {
    const ses = s.sessions[e.connect]
    if (!ses || ses.up || ses.gen >= LIMIT.sessions) return null
    ses.gen++; ses.up = true
  } else if ('end' in e) {
    const ses = s.sessions[e.end]
    if (!ses?.up) return null
    ses.up = false
    for (const f of s.frames) if (f.m === e.end && s.ghost[f.qid]) (s.ghost[f.qid] as { clean: boolean }).clean = false
  } else if ('crash' in e) {
    if (s.crashes >= LIMIT.crashes) return null
    s.crashes++; s.jobs = []
    for (const ses of Object.values(s.sessions)) ses.up = false
    for (const g of Object.values(s.ghost)) g.clean = false
  } else if ('inviteEnds' in e) {
    if (!s.invite || !setup.acts.some((k) => INVITED.includes(k))) return null
    s.invite = false
    for (const f of s.frames) if (INVITED.includes(kindOf(setup, outOf(s, f.out).act)) && s.ghost[f.qid]) (s.ghost[f.qid] as { clean: boolean }).clean = false
  } else if ('write' in e) {
    const en = s.outbox[e.write]
    if (!en || en.receipt || en.writes >= LIMIT.writes) return null
    const m = setup.to[en.to] as string, ses = s.sessions[m] as State['sessions'][string]
    if (!ses.up || (mut === 'waitAnswer' && s.requests.some((r) => r.m === m && r.answers.length === 0))) return null
    const qid = `q${s.frames.length + 1}`, o = outOf(s, en.out)
    en.writes++
    s.frames.push({ qid, out: en.out, to: en.to, m, gen: ses.gen, fate: 'flight' })
    if (wakes(setup) && o.bears) {
      s.jobs.push({ qid, stage: mut === 'askBeforeMark' ? 'ask' : 'mark' })
      s.ghost[qid] = { clean: true, fresh: !s.spent.includes(rightOf(o.act, en.to)) && (!INVITED.includes(kindOf(setup, o.act)) || s.invite) }
    }
  } else if ('store' in e || 'drop' in e) {
    const f = s.frames.find((x) => x.qid === ('store' in e ? e.store : e.drop))
    if (!f || f.fate !== 'flight') return null
    f.fate = 'store' in e ? 'stored' : 'dropped'
    if (f.fate === 'stored') for (const r of s.requests) if (r.qid === f.qid && r.m === f.m && r.at === 'held') r.at = 'rung when stored'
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
    const f = frameOf(s, e.mark), right = rightOf(outOf(s, f.out).act, f.to)
    if (mut === 'askBeforeMark') { if (!s.spent.includes(right)) s.spent.push(right); dropJob(e.mark); return s }
    // one step: check, spend (Bauregel 1); a frame whose session ended or whose right is spent spends nothing
    if (!holds(setup, s, f, 'mark') || (mut !== 'twice' && s.spent.includes(right))) { dropJob(e.mark); return s }
    if (!s.spent.includes(right)) s.spent.push(right)
    ;(job(e.mark, 'mark') as Job).stage = 'ask'
  } else if ('ask' in e) {
    if (!job(e.ask, 'ask')) return null
    const f = frameOf(s, e.ask), o = outOf(s, f.out)
    dropJob(e.ask)
    if (mut === 'askBeforeMark' && s.spent.includes(rightOf(o.act, f.to))) return s
    // the last check, with no pause before the send (Bauregel 3)
    if (mut === 'never' || !holds(setup, s, f, 'ask')) return s
    const others = Object.keys(setup.to).filter((t) => t !== f.to)
    const to = mut === 'swapTargets' && others.length ? others[0] as string : f.to
    const qid = mut === 'wrongQid' ? `q${s.frames.length + 1}` : f.qid
    // `homeMediator`: the request goes to the home mediator, whose sessions the setup does not walk
    const m = mut === 'homeMediator' ? HOME : f.m, gen = s.sessions[m]?.gen ?? 0
    s.requests.push({ act: o.act, to, qid, m, gen, at: classify(s, m, qid), answers: [] })
    if (mut === 'askBeforeMark') s.jobs.push({ qid: e.ask, stage: 'mark' })   // the mark only after the send
  } else if ('markFails' in e) {
    if (!job(e.markFails, 'mark') || s.markFails >= LIMIT.markFails || mut === 'askBeforeMark') return null
    s.markFails++; dropJob(e.markFails)
    ;(s.ghost[e.markFails] as { clean: boolean }).clean = false
  } else if ('answer' in e) {
    const r = s.requests[e.answer]
    if (!r || r.answers.length >= LIMIT.answers) return null
    r.answers.push(e.kind)          // kept for a local diagnosis; nothing reads it (S4)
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
  for (const m of mediators(setup)) yield s.sessions[m]?.up ? { end: m } : { connect: m }
  yield { crash: true }
  if (s.invite) yield { inviteEnds: true }
  for (let i = 0; i < s.outbox.length; i++) if (!s.outbox[i]?.receipt) { yield { write: i }; if (fates) yield { receipt: i } }
  if (fates) for (const f of s.frames) if (f.fate === 'flight') { yield { store: f.qid }; yield { drop: f.qid } }
  if (fates) for (const to of Object.keys(setup.to)) yield { collect: to }
  for (const j of s.jobs) { yield j.stage === 'mark' ? { mark: j.qid } : { ask: j.qid }; yield { markFails: j.qid } }
  for (let i = 0; i < s.requests.length; i++) { yield { answer: i, kind: '{}' }; yield { answer: i, kind: 'refused' }; if (fates) yield { lapse: i } }
}
