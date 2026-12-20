// Traces of the rule in rule.ts: for each case worth pinning, the shortest
// schedule the walk finds to a state with no wake job pending, written out
// step by step with the effect of each step (frame written, right spent,
// request sent, to whom, with which queue id) and the state at rest. A trace
// is data (traces/*.json): an implementation replays the steps and compares.
// `build` recomputes them; the test fails when a file is stale. Every
// faulty player (mutants.ts) must fail one of them: where no named trace
// catches a mutant, `build` adds the shortest one that does.
import { keyOf, walk } from './enumerate'
import { MUTANTS } from './mutants'
import { SETUPS, type Name } from './setups'
import { events, start, step, type Event, type Frame, type Mutation, type Request, type Setup, type State } from './rule'

export type Effect = { frame?: Omit<Frame, 'fate'>, spent?: string, request?: Omit<Request, 'answers' | 'at'>, ended?: 'without effect' }
/** `status`: after the step, per outbox entry (output>mailbox), whether its receipt came: what delivery holds */
export type Step = Event & { effect: Effect, status: Record<string, 'open' | 'receipt'> }
export type Rest = { requests: Request[], spent: State['spent'], frames: Frame[], receipts: string[] }
export type Trace = { name: string, shows: string, setup: Setup, steps: Step[], rest: Rest }

const effectOf = (prev: State, next: State, e: Event): Effect => {
  const f = next.frames[prev.frames.length], sp = Object.keys(next.spent).find((x) => !(x in prev.spent)), r = next.requests[prev.requests.length]
  const out: Effect = {}
  if (f) { const { fate: _, ...frame } = f; out.frame = frame }
  if (sp) out.spent = `${sp} by ${next.spent[sp]?.qid}`
  if (r) { const { answers: _a, at: _b, ...req } = r; out.request = req }
  if (('mark' in e || 'ask' in e) && !sp && !r && !next.jobs.some((j) => j.qid === ('mark' in e ? e.mark : e.ask))) out.ended = 'without effect'
  return out
}
const statusOf = (s: State): Step['status'] => Object.fromEntries(s.outbox.map((x) => [`${x.out}>${x.to}`, x.receipt ? 'receipt' : 'open']))
export const restOf = (s: State): Rest => ({ requests: s.requests, spent: s.spent, frames: s.frames, receipts: s.outbox.filter((x) => x.receipt).map((x) => `${x.out}>${x.to}`) })

/** Replay steps from the start; a step that cannot happen throws. */
export function replay (setup: Setup, steps: Event[]): { state: State, steps: Step[] } {
  let cur = start(setup)
  const done: Step[] = []
  for (const raw of steps) {
    const e = Object.fromEntries(Object.entries(raw).filter(([k]) => k !== 'effect' && k !== 'status')) as Event
    const n = step(setup, cur, e)
    if (!n) throw new Error(`cannot happen: ${JSON.stringify(e)}`)
    done.push({ ...e, effect: effectOf(cur, n, e), status: statusOf(n) }); cur = n
  }
  return { state: cur, steps: done }
}

const at = (xs: Event[], k: string, from = 0): number => xs.findIndex((e, i) => i >= from && k in e)
const req = (s: State, n: number, qid?: string): boolean => s.requests.length === n && (qid === undefined || s.requests[0]?.qid === qid)
type Case = { name: string, shows: string, setup: Name, want: (x: Event[], s: State) => boolean, by?: Event[] }
export const CASES: Case[] = [
  { name: 'message-asks-once', setup: 'message', shows: 'A message, written once in a lasting session: one request, at the mediator of the deposit, over that session, for the queue id of the bytes written. The mediator accepts it; the mail is stored, so it is a candidate for a ring (flow C decides).', want: (x, s) => req(s, 1) && s.requests[0]?.at === 'candidate' && s.frames.length === 1 },
  { name: 'request-ahead-of-the-mail', setup: 'message', shows: 'The request is accepted before the mail is stored: it is held, and becomes a candidate when the mail is stored.', want: (x, s) => req(s, 1) && s.requests[0]?.at === 'candidate when stored' && s.frames.length === 1 },
  { name: 'mail-dropped', setup: 'message', shows: 'The mediator drops the mail (over its limit). The sender cannot tell and asks all the same, once; the held request lapses after 120 s.', want: (x, s) => req(s, 1) && s.requests[0]?.at === 'lapsed' && s.frames[0]?.fate === 'dropped' },
  { name: 'mail-collected-before-the-request', setup: 'message', shows: 'The recipient collects the mail before the request is evaluated: one request, no candidate.', want: (x, s) => req(s, 1) && s.requests[0]?.at === 'none' },
  { name: 'resent-after-the-request', setup: 'message', shows: 'The outbox sends the message again after the request, packed anew under a new queue id: no new right, no second request.', want: (x, s) => req(s, 1, 'q1') && s.frames.length === 2, by: [{ act: 0 }, { connect: 'M' }, { write: 0 }, { mark: 'q1' }, { ask: 'q1' }, { write: 0 }, { mark: 'q2' }] },
  { name: 'two-writes-before-the-mark', setup: 'message', shows: 'Two sendings of the same message were prepared at once; both frames are written before either marks. The second marks first and asks; the first finds the right spent. One request.', want: (x, s) => req(s, 1, 'q2') && s.crashes === 0 && s.markFailed.length === 0 && at(x, 'write', at(x, 'write') + 1) < at(x, 'mark') },
  { name: 'restart-before-the-mark', setup: 'message', shows: 'The process ends after the frame is written and before the mark. The right is not spent and outlives the restart: the outbox sends again, and that frame asks. One request, for the new queue id.', want: (x, s) => req(s, 1, 'q2') && s.crashes === 1 && at(x, 'crash') < at(x, 'mark') },
  { name: 'restart-between-mark-and-request', setup: 'message', shows: 'The process ends after the mark and before the request. The right is spent: the outbox sends again and nothing asks. The restart cost one wake, never a second one.', want: (x, s) => req(s, 0) && Object.keys(s.spent).length === 1 && at(x, 'mark') < at(x, 'crash') && at(x, 'write', at(x, 'crash')) > 0 && at(x, 'end') < 0 },
  { name: 'restart-after-the-request', setup: 'message', shows: 'The process ends after the request; the outbox sends again after the restart. No second request.', want: (x, s) => req(s, 1, 'q1') && at(x, 'ask') < at(x, 'crash') && at(x, 'write', at(x, 'crash')) > 0 && at(x, 'end') < 0 },
  { name: 'mark-fails', setup: 'message', shows: 'Writing the mark fails: nothing is spent and nothing asks for that frame. The outbox then sends the message again, and that frame asks. One request.', want: (x, s) => req(s, 1, 'q2') && s.markFailed.length === 1 && at(x, 'markFails') < at(x, 'write', at(x, 'write') + 1), by: [{ act: 0 }, { connect: 'M' }, { write: 0 }, { markFails: 'q1' }, { write: 0 }, { mark: 'q2' }, { ask: 'q2' }] },
  { name: 'session-ends-between-mark-and-request', setup: 'message', shows: 'The session ends between the mark and the request, and no new one opens: the request is dropped. The right is spent.', want: (x, s) => req(s, 0) && s.crashes === 0 && s.frames.length === 1 && Object.keys(s.spent).length === 1 && at(x, 'mark') < at(x, 'end') && at(x, 'connect', at(x, 'end')) < 0 },
  { name: 'session-ends-before-the-mark', setup: 'message', shows: 'The session ends after the write and before the mark: nothing is spent. In a new session to the same mediator the outbox sends again, and that frame asks, over the new session.', want: (x, s) => req(s, 1, 'q2') && s.crashes === 0 && s.markFailed.length === 0 && s.frames[0]?.gen === 1 && s.requests[0]?.gen === 2 },
  { name: 'session-ends-after-the-mark', setup: 'message', shows: 'The session ends between the mark and the request: the request is dropped, not sent over the new session. The right is spent; the resend asks nothing.', want: (x, s) => req(s, 0) && s.crashes === 0 && Object.keys(s.spent).length === 1 && at(x, 'mark') < at(x, 'end') && at(x, 'write', at(x, 'end')) > 0 },
  { name: 'delivered-with-no-answer', setup: 'message', shows: 'The request is never answered. Delivery goes on as without it: after the request the message is collected and its receipt arrives.', want: (x, s) => req(s, 1) && s.requests[0]?.answers.length === 0 && s.outbox.every((e) => e.receipt) && at(x, 'ask') < at(x, 'receipt'), by: [{ act: 0 }, { connect: 'M' }, { write: 0 }, { mark: 'q1' }, { ask: 'q1' }, { verdict: 0, ok: true }, { store: 'q1' }, { collect: 'b1' }, { receipt: 0 }] },
  { name: 'refused-for-its-proof', setup: 'answers', shows: 'The mediator refuses the request (its proof); it never reaches the evaluation. The refusal arrives twice. After it the receipt arrives as without the request.', want: (x, s) => req(s, 1) && s.requests[0]?.at === 'refused' && s.requests[0]?.answers.length === 2 && s.outbox.every((e) => e.receipt) && at(x, 'answer') < at(x, 'receipt'), by: [{ act: 0 }, { connect: 'M' }, { write: 0 }, { mark: 'q1' }, { ask: 'q1' }, { verdict: 0, ok: false }, { answer: 0 }, { answer: 0 }, { store: 'q1' }, { collect: 'b1' }, { receipt: 0 }] },
  { name: 'answered-twice', setup: 'answers', shows: 'The request is accepted and its answer `{}` arrives twice. Nothing follows: the receipt arrives after both.', want: (x, s) => req(s, 1) && s.requests[0]?.answers.join() === '{},{}' && s.outbox.every((e) => e.receipt) && at(x, 'answer', at(x, 'answer') + 1) < at(x, 'receipt'), by: [{ act: 0 }, { connect: 'M' }, { write: 0 }, { mark: 'q1' }, { ask: 'q1' }, { verdict: 0, ok: true }, { answer: 0 }, { answer: 0 }, { store: 'q1' }, { collect: 'b1' }, { receipt: 0 }] },
  { name: 'one-mailbox-refused', setup: 'twoFull', shows: 'Two mailboxes. The request for the first is refused; the second mailbox is written to, its request accepted, and both receipts arrive. A refusal holds no delivery back.', want: (x, s) => s.requests.some((r) => r.at === 'refused') && s.outbox.every((e) => e.receipt) && at(x, 'verdict') < at(x, 'write', at(x, 'write') + 1), by: [{ act: 0 }, { connect: 'M' }, { write: 0 }, { mark: 'q1' }, { ask: 'q1' }, { verdict: 0, ok: false }, { answer: 0 }, { write: 1 }, { mark: 'q2' }, { ask: 'q2' }, { verdict: 1, ok: true }, { store: 'q1' }, { store: 'q2' }, { collect: 'b1' }, { collect: 'b2' }, { receipt: 0 }, { receipt: 1 }] },
  { name: 'acceptance-refused-issue-delivered', setup: 'acceptFull', shows: 'The request for the acceptance is refused before the issue is written; the issue is written and both receipts arrive.', want: (x, s) => s.requests[0]?.at === 'refused' && s.outbox.every((e) => e.receipt) && at(x, 'verdict') < at(x, 'write', at(x, 'write') + 1), by: [{ act: 0 }, { connect: 'M' }, { write: 0 }, { mark: 'q1' }, { ask: 'q1' }, { verdict: 0, ok: false }, { answer: 0 }, { write: 1 }, { store: 'q1' }, { store: 'q2' }, { collect: 'b1' }, { receipt: 0 }, { receipt: 1 }] },
  { name: 'two-mailboxes', setup: 'two', shows: 'The recipient has two devices with a mailbox each: one right per mailbox, two requests, each naming its own mailbox and the queue id of the frame written to it.', want: (x, s) => s.requests.length === 2 },
  { name: 'guest-at-a-foreign-mediator', setup: 'guest', shows: 'The recipient lives at a foreign mediator (Keyring); the sender deposits as a guest. The request goes to that mediator over the guest session, never to the home mediator.', want: (x, s) => req(s, 1) && s.requests[0]?.m === 'K' },
  { name: 'receipt-and-profile', setup: 'nonwaking', shows: 'A receipt and a profile change are written. Neither wakes: no right, no request.', want: (x, s) => s.frames.length === 2 && new Set(s.frames.map((f) => f.out)).size === 2 },
  { name: 'trust-and-a-reissue', setup: 'trust', shows: 'Trust given opens a duty for the relationship; the mapping comes when the duty is done. Later the same mapping is issued again without a human act. The act asks once; the re-issue asks nothing.', want: (x, s) => req(s, 1) && new Set(s.frames.map((f) => f.out)).size === 2, by: [{ act: 0 }, { issue: 'b1' }, { connect: 'M' }, { write: 0 }, { mark: 'q1' }, { ask: 'q1' }, { act: 1 }, { write: 1 }] },
  { name: 'trust-taken-back-before-the-mapping', setup: 'trust', shows: 'Trust given and taken back before its duty is done: no mapping is issued, nothing asks.', want: (x, s) => req(s, 0) && s.acted.includes(0) && at(x, 'revoke') >= 0 && !s.outs.some((o) => o.act === 0) },
  { name: 'counter-document-later', setup: 'confirm', shows: 'A verification is confirmed before the thread is known; its document comes about when the bundle arrives. The right holds from the act and asks for that document.', want: (x, s) => req(s, 1) && at(x, 'act') < at(x, 'thread') },
  // written by hand (`by`), here and above: the order shown leads to the same state as a shorter one, so the walk keeps that
  { name: 'counter-restart-before-the-thread', setup: 'confirm', shows: 'The process ends after the confirmation and before the thread arrives. The right outlives the restart and asks once the document is written.', want: (x, s) => req(s, 1) && s.crashes === 1, by: [{ act: 0 }, { crash: true }, { thread: true }, { connect: 'M' }, { write: 0 }, { mark: 'q1' }, { ask: 'q1' }] },
  { name: 'counter-bundle-twice', setup: 'confirm', shows: 'The bundle arrives twice; the second arrival is known and issues no second document (engine.ts:1482-1489). One document, one request.', want: (x, s) => req(s, 1) && s.crashes === 0 && s.threads === 2 && s.outs.length === 1 && s.frames.length === 1 },
  { name: 'counter-document-resent', setup: 'confirm', shows: 'The counter document is sent again (a technical resend, a new queue id). No new right, no second request.', want: (x, s) => req(s, 1, 'q1') && s.crashes === 0 && s.frames.length === 2 && at(x, 'ask') < at(x, 'write', at(x, 'write') + 1), by: [{ act: 0 }, { thread: true }, { connect: 'M' }, { write: 0 }, { mark: 'q1' }, { ask: 'q1' }, { write: 0 }, { mark: 'q2' }] },
  { name: 'contact-request', setup: 'propose', shows: 'A contact request answering a valid invitation: one request (D1).', want: (x, s) => req(s, 1) },
  { name: 'contact-request-past-its-code', setup: 'propose', shows: 'The code the request answers passes its end (`_exp`) after the act and before the write: no request (D1). Delivery is the same.', want: (x, s) => req(s, 0) && s.clock >= 1 && s.frames.length === 1 && s.crashes === 0 && at(x, 'act') < at(x, 'expire') && at(x, 'expire') < at(x, 'write') },
  { name: 'contact-request-deadline-after-the-mark', setup: 'propose', shows: 'The code passes its end between the mark and the request: the request is dropped (D1, checked again right before the send). The right is spent.', want: (x, s) => req(s, 0) && s.crashes === 0 && s.frames.length === 1 && Object.keys(s.spent).length === 1 && at(x, 'mark') < at(x, 'expire') },
  { name: 'acceptance-tolerance-after-the-mark', setup: 'accept', shows: 'The tolerance after the end of the invitation passes between the mark and the request: the request is dropped (D1). The right is spent.', want: (x, s) => req(s, 0) && s.crashes === 0 && s.clock === 2 && Object.keys(s.spent).length === 1 && at(x, 'mark') < at(x, 'expire', at(x, 'expire') + 1) },
  { name: 'acceptance-within-the-tolerance', setup: 'accept', shows: 'The own invitation passes its end after the acceptance; within the 60 s tolerance the acceptance still asks (D1, acts.ts proposalValidUntil).', want: (x, s) => req(s, 1) && s.clock === 1 && at(x, 'expire') < at(x, 'mark') },
  { name: 'acceptance-past-the-tolerance', setup: 'accept', shows: 'The tolerance after the end of the invitation passes too before the mark: nothing is spent, no request (D1). Compare acceptance-tolerance-after-the-mark, where it passes after the mark.', want: (x, s) => req(s, 0) && s.clock === 2 && s.crashes === 0 && !Object.keys(s.spent).length && s.frames.some((f) => f.out === 'accept0') && at(x, 'expire', at(x, 'expire') + 1) < at(x, 'mark') },
  { name: 'acceptance-batch-interrupted', setup: 'accept', shows: 'An acceptance yields the acceptance and the issue; the acceptance carries the right. The process ends after the acceptance is written and before its mark, mid-batch. After the restart the outbox sends both again; the acceptance asks once.', want: (x, s) => req(s, 1) && s.frames[0]?.out === 'accept0' && at(x, 'write') < at(x, 'crash') && at(x, 'crash') < at(x, 'mark') && at(x, 'end') < 0 && s.frames.some((f) => f.out === 'issue0') },
]

/** Whether a player with the fault `mutate` fails the trace: a step it cannot take, another step, another end, or work
 *  still open at the end. */
export function fails (t: Trace, mutate: Mutation): boolean {
  try {
    const run = replay({ ...t.setup, mutate }, t.steps as Event[])
    // at the end of the trace the player must be at rest too: a job still open is a fault (Astra 27)
    return JSON.stringify(run.steps) !== JSON.stringify(t.steps) || JSON.stringify(restOf(run.state)) !== JSON.stringify(t.rest) || run.state.jobs.length > 0
  } catch { return true }
}
/** The shortest schedule on which the rule and the mutant differ in what a trace shows, then the rule's own work to its
 *  end. Breadth first over pairs of states; null if they never differ where a trace can see it. */
function catcher (setup: Setup, mutate: Mutation): Event[] | null {
  const bad = { ...setup, mutate }, first = start(setup), seen = new Set([keyOf(first) + keyOf(first)])
  const todo: [State, State, Event[]][] = [[first, first, []]]
  const view = (p: State, n: State, e: Event): string => JSON.stringify([effectOf(p, n, e), statusOf(n), restOf(n)])
  for (let i = 0; i < todo.length; i++) {
    const [c, d, x] = todo[i] as [State, State, Event[]]
    for (const e of events(setup, c)) {
      const c2 = step(setup, c, e)
      if (!c2) continue
      const d2 = step(bad, d, e)
      if (!d2 || view(c, c2, e) !== view(d, d2, e) || (!c2.jobs.length && d2.jobs.length > 0)) {
        const out = [...x, e]
        for (let cur = c2; cur.jobs.length;) {
          const j = cur.jobs[0] as State['jobs'][number], f: Event = j.stage === 'mark' ? { mark: j.qid } : { ask: j.qid }
          out.push(f); cur = step(setup, cur, f) as State
        }
        return out
      }
      const k = keyOf(c2) + keyOf(d2)
      if (!seen.has(k)) { seen.add(k); todo.push([c2, d2, [...x, e]]) }
    }
  }
  return null
}

export function build (): Trace[] {
  const out: Trace[] = []
  for (const name of [...new Set(CASES.map((c) => c.setup))]) {
    const cases = CASES.filter((c) => c.setup === name), setup = SETUPS[name], pick: Record<string, Event[]> = {}
    walk(setup, (x, s) => { for (const c of cases) if (!(c.name in pick) && c.want(x, s)) pick[c.name] = x })
    for (const c of cases) {
      const x = c.by ?? pick[c.name]
      if (!x) throw new Error(`no schedule for ${c.name}`)
      const run = replay(setup, x)
      if (!c.want(x, run.state) || run.state.jobs.length) throw new Error(`${c.name} does not end as it says`)
      out.push({ name: c.name, shows: c.shows, setup, steps: run.steps, rest: restOf(run.state) })
    }
  }
  for (const [m, { setup, fault }] of Object.entries(MUTANTS) as [Mutation, typeof MUTANTS[Mutation]][]) {
    if (out.some((t) => fails(t, m))) continue
    const x = catcher(SETUPS[setup], m)
    if (!x) continue
    const run = replay(SETUPS[setup], x), t: Trace = { name: `catches-${m}`, shows: `The shortest schedule a player fails that ${fault}.`, setup: SETUPS[setup], steps: run.steps, rest: restOf(run.state) }
    if (!fails(t, m)) throw new Error(`catches-${m} does not catch it`)
    out.push(t)
  }
  return out
}
