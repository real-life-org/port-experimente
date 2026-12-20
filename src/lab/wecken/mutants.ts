// Every mutation of the rule is a faulty player. Each is walked in its setup (tests/wecken-mutations.test.ts) and must
// fail at least one exported trace (tests/wecken-traces.test.ts); traces.ts exports, for a mutant no named trace
// catches, the shortest schedule on which it differs from the rule. The first six are the brief's; the others come from
// the reviews (#229, Astra 24 to 26).
import type { Mutation } from './rule'
import type { Name } from './setups'

/** `walk`: what the walk over every state reports for it, where it sees it at all */
export const MUTANTS: Record<Mutation, { setup: Name, fault: string, walk?: string }> = {
  never: { setup: 'message', fault: 'never sends the request' , walk: 'a first write in a lasting session has 0 requests' },
  twice: { setup: 'message', fault: 'the mark does not look whether the right is spent' , walk: 'two requests for one act and mailbox (N2)' },
  wrongQid: { setup: 'message', fault: 'names the queue id of a fresh packing' , walk: 'a request names no frame that was written' },
  swapTargets: { setup: 'two', fault: 'names the other mailbox' , walk: 'a request names another mailbox than the one its frame went to' },
  newSession: { setup: 'message', fault: 'sends over a new session to the same mediator' , walk: 'a request goes over another session than its frame' },
  waitAnswer: { setup: 'message', fault: 'holds writes back until the request is answered' , walk: 'the wake path holds delivery back: write' },
  askBeforeMark: { setup: 'message', fault: 'marks after the request' , walk: 'a request is sent before its right is marked spent (S2)' },
  markInDeadSession: { setup: 'message', fault: 'marks without the session check' , walk: 'a right is spent outside the open session of its frame (S3)' },
  markWhenDown: { setup: 'message', fault: 'marks in a session that ended (generation checked, not that it is open)' , walk: 'a right is spent outside the open session of its frame (S3)' },
  markLate: { setup: 'accept', fault: 'marks after the deadline' , walk: 'a right is spent after its deadline (D1)' },
  homeMediator: { setup: 'guest', fault: 'sends to the home mediator' , walk: 'a request goes to another mediator than the one of the deposit' },
  askWhenDown: { setup: 'message', fault: 'sends over a session that ended (generation checked, not that it is open)' , walk: 'a request goes over another session than its frame' },
  staleQid: { setup: 'message', fault: 'names an earlier frame of the same output' , walk: 'a request names another queue id than the one that spent its right (S2)' },
  missing: { setup: 'message', fault: 'a resend makes no job' , walk: 'a first write in a lasting session has 0 requests' },
  noJobAfterFailedMark: { setup: 'message', fault: 'no job once a mark failed' , walk: 'a first write in a lasting session has 0 requests' },
  stall: { setup: 'two', fault: 'a second job is never asked' , walk: 'the wake work does not finish without the world' },
  askLate: { setup: 'propose', fault: 'sends after the deadline' , walk: 'a contact request asks after its deadline (D1)' },
  acceptIssue: { setup: 'accept', fault: 'the issue, not the acceptance, carries the right' , walk: 'a request names a frame that does not carry its act' },
  answerStatus: { setup: 'message', fault: 'an answer marks the delivery done' , walk: 'the wake path changes delivery: answer' },
  trustRestart: { setup: 'trust', fault: 'a restart drops the open trust duty'  },
  knownThread: { setup: 'confirm', fault: 'no counter document when the thread was known at the confirmation'  },
  knownCounter: { setup: 'confirm', fault: 'the counter document carries no right' , walk: 'a first write in a lasting session has 0 requests' },
  lostTrust: { setup: 'trust', fault: 'no job for a trust mapping after a restart' , walk: 'a first write in a lasting session has 0 requests' },
  heldAfterRefusal: { setup: 'twoFull', fault: 'no write after a refused request' , walk: 'the wake path holds delivery back: write' },
  waitSibling: { setup: 'twoFull', fault: 'the next document of the same act waits for the answer' , walk: 'the wake path holds delivery back: write' },
  waitAfterRefusal: { setup: 'message', fault: 'no resend after a refusal' , walk: 'the wake path holds delivery back: write' },
  waitOther: { setup: 'twoFull', fault: 'a write waits for the answer for another mailbox' , walk: 'the wake path holds delivery back: write' },
  waitNew: { setup: 'twoFull', fault: 'a first write waits for any answer' , walk: 'the wake path holds delivery back: write' },
  waitBatch: { setup: 'acceptFull', fault: 'the second document of a batch waits for the answer' , walk: 'the wake path holds delivery back: write' },
  waitIssue: { setup: 'acceptFull', fault: 'the issue waits for the answer to the acceptance', walk: 'the wake path holds delivery back: write' },
  wakeReissue: { setup: 'trust', fault: 'a technical re-issue gets a right of its own', walk: 'a request for an act that does not wake' },
  knownCounterOnly: { setup: 'confirm', fault: 'when the thread was known, the counter document carries no right', walk: 'a first write in a lasting session has 0 requests' },
  lostDutyRight: { setup: 'trust', fault: 'a restart before the mapping keeps the duty but loses the right', walk: 'a first write in a lasting session has 0 requests' },
  cachedMark: { setup: 'accept', fault: 'the mark takes the deadline as it stood at the write', walk: 'a right is spent after its deadline (D1)' },
  mailboxOnly: { setup: 'twoActs', fault: 'the first message spends the right of the next one to the same mailbox', walk: 'a first write in a lasting session has 0 requests' },
  noRetryAfterRefusal: { setup: 'message', fault: 'no resend to a mailbox whose request was refused' , walk: 'the wake path holds delivery back: write' },
}

/** Mutants the walk cannot see, with the reason; a trace catches each. */
export const WALK_BLIND: Partial<Record<Mutation, string>> = {
  trustRestart: 'the mapping never comes about; the walk judges the frames written, and a trace shows the mapping and its request',
  knownThread: 'the counter document never comes about; the walk judges the frames written, and a trace shows the document and its request',
}
/** Mutants no trace can catch, with the reason; the walk catches each. */
export const TRACE_BLIND: Partial<Record<Mutation, string>> = {}
