// Traces of the rule in rule.ts: for each case worth pinning, the shortest
// schedule the walk finds to a state with no wake job pending, written out
// step by step with the effect of each step (frame written, right spent,
// request sent, to whom, with which queue id) and the state at rest. A trace
// is data (traces/*.json): an implementation replays the steps and compares.
// `build` recomputes them; the test fails when a file is stale.
import { walk } from './enumerate'
import { SETUPS, type Name } from './setups'
import { start, step, type Event, type Frame, type Request, type Setup, type State } from './rule'

export type Effect = { frame?: Omit<Frame, 'fate'>, spent?: string, request?: Omit<Request, 'answers' | 'at'>, ended?: 'without effect' }
export type Step = Event & { effect: Effect }
export type Rest = { requests: Request[], spent: string[], frames: Frame[], receipts: string[] }
export type Trace = { name: string, shows: string, setup: Setup, steps: Step[], rest: Rest }

const effectOf = (prev: State, next: State, e: Event): Effect => {
  const f = next.frames[prev.frames.length], sp = next.spent.find((x) => !prev.spent.includes(x)), r = next.requests[prev.requests.length]
  const out: Effect = {}
  if (f) { const { fate: _, ...frame } = f; out.frame = frame }
  if (sp) out.spent = sp
  if (r) { const { answers: _a, at: _b, ...req } = r; out.request = req }
  if (('mark' in e || 'ask' in e) && !sp && !r && !next.jobs.some((j) => j.qid === ('mark' in e ? e.mark : e.ask))) out.ended = 'without effect'
  return out
}
export const restOf = (s: State): Rest => ({ requests: s.requests, spent: s.spent, frames: s.frames, receipts: s.outbox.filter((x) => x.receipt).map((x) => `${x.out}>${x.to}`) })

/** Replay steps from the start; a step that cannot happen throws. */
export function replay (setup: Setup, steps: Event[]): { state: State, steps: Step[] } {
  let cur = start(setup)
  const done: Step[] = []
  for (const raw of steps) {
    const e = Object.fromEntries(Object.entries(raw).filter(([k]) => k !== 'effect')) as Event
    const n = step(setup, cur, e)
    if (!n) throw new Error(`cannot happen: ${JSON.stringify(e)}`)
    done.push({ ...e, effect: effectOf(cur, n, e) }); cur = n
  }
  return { state: cur, steps: done }
}

const at = (xs: Event[], k: string, from = 0): number => xs.findIndex((e, i) => i >= from && k in e)
const req = (s: State, n: number, qid?: string): boolean => s.requests.length === n && (qid === undefined || s.requests[0]?.qid === qid)
type Case = { name: string, shows: string, setup: Name, want: (x: Event[], s: State) => boolean, by?: Event[] }
export const CASES: Case[] = [
  { name: 'message-asks-once', setup: 'message', shows: 'A message, written once in a lasting session: one request, at the mediator of the deposit, over that session, for the queue id of the bytes written. The mail is stored; the mediator rings.', want: (x, s) => req(s, 1) && s.requests[0]?.at === 'rung' && s.frames.length === 1 },
  { name: 'request-ahead-of-the-mail', setup: 'message', shows: 'The request reaches the mediator before the mail is stored: it is held, and rings when the mail is stored.', want: (x, s) => req(s, 1) && s.requests[0]?.at === 'rung when stored' && s.frames.length === 1 },
  { name: 'mail-dropped', setup: 'message', shows: 'The mediator drops the mail (over its limit). The sender cannot tell and asks all the same, once; the held request lapses after 120 s.', want: (x, s) => req(s, 1) && s.requests[0]?.at === 'lapsed' && s.frames[0]?.fate === 'dropped' },
  { name: 'mail-collected-before-the-request', setup: 'message', shows: 'The recipient collects the mail before the request arrives: one request, nothing rings.', want: (x, s) => req(s, 1) && s.requests[0]?.at === 'none' },
  { name: 'resent-after-the-request', setup: 'message', shows: 'The outbox sends the message again after the request, packed anew under a new queue id: no new right, no second request.', want: (x, s) => req(s, 1, 'q1') && s.frames.length === 2, by: [{ act: 0 }, { connect: 'M' }, { write: 0 }, { mark: 'q1' }, { ask: 'q1' }, { write: 0 }, { mark: 'q2' }] },
  { name: 'two-writes-before-the-mark', setup: 'message', shows: 'Two sendings of the same message were prepared at once; both frames are written before either marks. The second marks first and asks; the first finds the right spent. One request.', want: (x, s) => req(s, 1, 'q2') && s.crashes === 0 && s.markFails === 0 && at(x, 'write', at(x, 'write') + 1) < at(x, 'mark') },
  { name: 'restart-before-the-mark', setup: 'message', shows: 'The process ends after the frame is written and before the mark. The right is not spent and outlives the restart: the outbox sends again, and that frame asks. One request, for the new queue id.', want: (x, s) => req(s, 1, 'q2') && s.crashes === 1 && at(x, 'crash') < at(x, 'mark') },
  { name: 'restart-between-mark-and-request', setup: 'message', shows: 'The process ends after the mark and before the request. The right is spent: the outbox sends again and nothing asks. The restart cost one wake, never a second one.', want: (x, s) => req(s, 0) && s.spent.length === 1 && at(x, 'mark') < at(x, 'crash') && at(x, 'write', at(x, 'crash')) > 0 && at(x, 'end') < 0 },
  { name: 'restart-after-the-request', setup: 'message', shows: 'The process ends after the request; the outbox sends again after the restart. No second request.', want: (x, s) => req(s, 1, 'q1') && at(x, 'ask') < at(x, 'crash') && at(x, 'write', at(x, 'crash')) > 0 && at(x, 'end') < 0 },
  { name: 'mark-fails', setup: 'message', shows: 'Writing the mark fails: nothing is spent and nothing asks for that frame. The next sending of the message asks. One request.', want: (x, s) => req(s, 1, 'q2') && s.markFails === 1 },
  { name: 'session-ends-before-the-mark', setup: 'message', shows: 'The session ends after the write and before the mark: nothing is spent. In a new session to the same mediator the outbox sends again, and that frame asks, over the new session.', want: (x, s) => req(s, 1, 'q2') && s.crashes === 0 && s.markFails === 0 && s.frames[0]?.gen === 1 && s.requests[0]?.gen === 2 },
  { name: 'session-ends-after-the-mark', setup: 'message', shows: 'The session ends between the mark and the request: the request is dropped, not sent over the new session. The right is spent; the resend asks nothing.', want: (x, s) => req(s, 0) && s.crashes === 0 && s.spent.length === 1 && at(x, 'mark') < at(x, 'end') && at(x, 'write', at(x, 'end')) > 0 },
  { name: 'delivered-with-no-answer', setup: 'message', shows: 'The request is never answered. Delivery goes on as without it: the message is collected and its receipt arrives.', want: (x, s) => req(s, 1) && s.requests[0]?.answers.length === 0 && s.outbox.every((e) => e.receipt) },
  { name: 'refused-then-answered', setup: 'answers', shows: 'The request is refused and then answered `{}`, late. Nothing follows from either: the receipt arrives as without them.', want: (x, s) => req(s, 1) && s.requests[0]?.answers.join() === 'refused,{}' && s.outbox.every((e) => e.receipt) },
  { name: 'answered-twice', setup: 'answers', shows: 'The same answer arrives twice. Nothing follows.', want: (x, s) => req(s, 1) && s.requests[0]?.answers.join() === '{},{}' && s.outbox.every((e) => e.receipt) },
  { name: 'two-mailboxes', setup: 'two', shows: 'The recipient has two devices with a mailbox each: one right per mailbox, two requests, each naming its own mailbox and the queue id of the frame written to it.', want: (x, s) => s.requests.length === 2 },
  { name: 'guest-at-a-foreign-mediator', setup: 'guest', shows: 'The recipient lives at a foreign mediator (Keyring); the sender deposits as a guest. The request goes to that mediator over the guest session, never to the home mediator.', want: (x, s) => req(s, 1) && s.requests[0]?.m === 'K' },
  { name: 'receipt-and-profile', setup: 'nonwaking', shows: 'A receipt and a profile change are written. Neither wakes: no right, no request.', want: (x, s) => s.frames.length === 2 && new Set(s.frames.map((f) => f.out)).size === 2 },
  { name: 'trust-and-a-reissue', setup: 'trust', shows: 'Trust given and, later, the same anchor mapping issued again without a human act. The act asks once; the re-issue asks nothing.', want: (x, s) => req(s, 1) && new Set(s.frames.map((f) => f.out)).size === 2 },
  { name: 'counter-document-later', setup: 'confirm', shows: 'A verification is confirmed before the thread is known; its document comes about when the bundle arrives. The right holds from the act and asks for that document.', want: (x, s) => req(s, 1) && at(x, 'act') < at(x, 'thread') },
  // written by hand (`by`): a restart before or after the act is the same state, so the walk keeps the other order
  { name: 'counter-restart-before-the-thread', setup: 'confirm', shows: 'The process ends after the confirmation and before the thread arrives. The right outlives the restart and asks once the document is written.', want: (x, s) => req(s, 1) && s.crashes === 1, by: [{ act: 0 }, { crash: true }, { thread: true }, { connect: 'M' }, { write: 0 }, { mark: 'q1' }, { ask: 'q1' }] },
  { name: 'counter-bundle-twice', setup: 'confirm', shows: 'The bundle arrives twice and the counter document is issued twice. One act, one right: one request.', want: (x, s) => req(s, 1) && s.crashes === 0 && new Set(s.frames.map((f) => f.out)).size === 2 },
  { name: 'contact-request', setup: 'propose', shows: 'A contact request answering a valid invitation: one request (D1).', want: (x, s) => req(s, 1) },
  { name: 'contact-request-after-the-invitation-ended', setup: 'propose', shows: 'The invitation the request answers ends before it is written: no request (D1). Delivery is the same.', want: (x, s) => req(s, 0) && !s.invite && s.frames.length === 1 && s.crashes === 0 && at(x, 'inviteEnds') < at(x, 'write') },
  { name: 'acceptance-batch-interrupted', setup: 'accept', shows: 'An acceptance yields the acceptance and the issue; the acceptance carries the right. The process ends after the acceptance is written and before its mark, mid-batch. After the restart the outbox sends both again; the acceptance asks once.', want: (x, s) => req(s, 1) && s.frames[0]?.out === 'accept0' && at(x, 'write') < at(x, 'crash') && at(x, 'crash') < at(x, 'mark') && at(x, 'end') < 0 && s.frames.some((f) => f.out === 'issue0') },
]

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
  return out
}
