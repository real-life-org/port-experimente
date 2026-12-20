# Waking, flow A: asking for a wake

Flow A of three (A asking, B registering and deleting, C receiving and
showing). A small model, not the library and not a norm: `rule.ts` is the
rule, `enumerate.ts` walks every schedule of the setups in `setups.ts`,
`traces.ts` writes the traces under `traces/`. The model is the oracle.
It rests on the decisions in `rltp/design/push-wecken/modell-wecken-2026-12-19.md`
(version 3: D1-D9, rules S1-S4, never N1-N8, promises Z1-Z5) and on what
trust-protocol `binding/README.md` ("Waking", "Waking, part 2") measured
at mediator v0.66.0 and the gateway at `a29632a`.

## What is modelled

One sending installation with one session per mediator, its outbox and a
durable note of spent rights; the recipient's mailboxes, one or two, at the
sender's home mediator `M` or at a foreign one `K`; the mediator of each
deposit as the source and the measurements show it.

**State.** The acts done; their outputs; the outbox (per output and mailbox:
how often written, whether the receipt came); the frames written (queue id,
output, mailbox, mediator, session, and their fate at the mediator: in
flight, stored, dropped, collected); per mediator the session (number, up or
not); restarts; whether the sender's own invitation holds. On the wake path:
the spent rights, the wake jobs of the running process, the requests sent
(act, mailbox, queue id, mediator, session, what the mediator does with it,
answers), failed marks.

**Events.** The world: a human or non-waking act; the bundle of a verification
arriving (its thread); a session opened or ended; a restart; the invitation
ending; an outbox entry written (a new packing, a new queue id each time); the
mediator storing or dropping a frame; the recipient collecting; a receipt;
a failed mark; an answer to a request (`{}` or a refusal; once, twice, late or
never); a held request lapsing after 120 s. The rule's own steps: `mark` and
`ask`. They are not offered to the world; every walk forces them to their end.

Bounds: two writes per outbox entry, two sessions per mediator, one restart,
one failed mark, one answer per request (two in the setup `answers`), two
arrivals of a bundle. The setups with two outputs or two mailboxes (`two`,
`nonwaking`, `trust`, `confirm`, `accept`) walk the sender alone: frames stay
in flight, no answers, no failed mark, and one write per entry where the
case needs no resend (`setups.ts`). `message`, `guest`, `propose` and
`answers` walk the whole world of one mailbox.

## The rule

| Statement | In the rule | Pinned by |
|---|---|---|
| S1: only a human act wakes: a message, trust given, a verification confirmed, a contact request (D1). Receipts, profile changes, technical re-issues never. | `WAKING`, the bearer flag of an output | traces `receipt-and-profile`, `trust-and-a-reissue`; the walk: a request for an act that does not wake |
| S1: the right comes about at the act and outlives intermediate states and restarts until it is spent. | a right exists from the act; only the durable mark spends it | traces `counter-document-later`, `counter-restart-before-the-thread`, `restart-before-the-mark` |
| S2: at most one request per act and mailbox; the mark is durable before the request; a restart costs at most one wake, never a second request. | `mark`: check and spend in one step; `ask` only after it | the walk: N2, and every request just sent finds its right spent; mutations `twice`, `askBeforeMark`; traces `restart-between-mark-and-request`, `restart-after-the-request`, `two-writes-before-the-mark` |
| S2: the request names the queue id of exactly the bytes written; a repacking or a resend opens no new right. | the job carries the frame's queue id | mutation `wrongQid`; trace `resent-after-the-request` |
| S3: the request goes to the mediator of the deposit, over the session the frame went over; if that session ended, the request is dropped, also when a new session to the same mediator is open. | `holds`: same mediator, same session, checked at the mark and again right before the send | mutations `newSession`, `askWhenDown`, `homeMediator`, `markInDeadSession`; traces `session-ends-before-the-mark`, `session-ends-after-the-mark`, `guest-at-a-foreign-mediator` |
| S4: nothing follows from an answer, its absence, a refusal, a late or a doubled one; the wake path holds no delivery back and changes no status. | answers are kept for diagnosis only | Z3 in every state; mutation `waitAnswer`; traces `delivered-with-no-answer`, `refused-then-answered`, `answered-twice` |
| D1: a contact request (and its acceptance) wakes while the sender's own invitation, or the code it answers, holds. The sender checks only what it knows; a block or a refusal by the recipient is the mediator's access list or flow C. | `holds` reads the invitation at the mark and before the send | the walk: a contact request asks after its invitation ended; trace `contact-request-after-the-invitation-ended` |

**Which document carries the right.** Each act has exactly one bearer:

| Act | Outputs | Bearer | Where |
|---|---|---|---|
| message | the message | the message | |
| trust given | the anchor mapping | the mapping of this act; a later re-issue of the same mapping is an output without a right | App `acts.ts:321-347`, lib `trust/mapping.ts:23-27,77-85,220-256` (Astra 10 §5) |
| verification confirmed (counter-step) | the counter document, once the thread is known; again on a second arrival of the bundle | every issue of the counter document of this record: one act, one right | lib `encounter/ceremony.ts:550-577` (`counterPending`), `653-711` (issued when the bundle arrives) |
| contact request (responder) | the propose | the propose | lib `shared-connect-holder.ts:16-17` |
| acceptance of a contact request (inviter) | the acceptance and the inviter's issue, one batch | the acceptance, the first of the batch; the issue carries none | lib `shared-connect-flow.ts:237-255` (`result([accept, issueMine])`, line 250); sent outside the holder's outbox, again from the view's outbox after a restart, `shared-connect-holder.ts:35-37` |

## The world, as measured

| What the model does | Evidence |
|---|---|
| A frame written may be stored, dropped (over the per-sender limit) or already collected; the sender sees none of it and asks all the same. | `binding/README.md` "Tests and probes": 60 held as `accepted`, 49 handed; `e.p.limits.queue.peer` names no deposit |
| The queue id is the hash of the inner bytes written; a new packing is a new id. | judged `qid.*`; "A repacked message is a new id" |
| A request before its mail is held up to 120 s and rings when the mail is stored; then it lapses. | source `request.rs` arming, `mod.rs` (`MAX_ARMED`), upstream test, not measured here |
| Collected mail rings nothing. | source rule 2, upstream test |
| The ids are marked rung before the budget is checked; the budget, the 15 s, the per-pair and per-hour limits and the gateway are flow C. 10 a day and 30 an hour are not measured. | source rules 6, 7; "A ring can be lost while its ids are spent" |
| An answer is `{}` or a refusal (`proofRequired`, `proofInvalid`, `identityMismatch`, `expired`). | judged `proof.request.*` |
| A guest deposits at the foreign mediator and asks it, in that session. | judged `guest.peer2`, `guest.didkey` |

## What must hold, over every schedule

Never, checked at every transition before equal states are merged (the
requests sent are part of the state):

- two requests for one act and mailbox (N2);
- a request that names no frame written, or a frame that does not carry its
  act, or a frame that went to another mailbox (Bauregel 23: the mailbox
  addressed and the mailbox the frame belongs to);
- a request to another mediator than the one of the deposit, or over another
  session than the frame's: a request just sent needs the session open, with
  the generation its frame went over (ending the session afterwards is
  allowed);
- a request sent before its right is marked spent (S2);
- a request for an act that does not wake;
- a contact request that asks after its invitation ended.

Always, in every state where no wake job is pending: a bearer frame written
while its right was open, with nothing since (no restart, no end of its
session, no failed mark, no end of the invitation), has exactly one request
for its act and mailbox. So the oracle is not met by asking nothing.

Z3, in every state: every event of the world can happen exactly when it can
without the wake path, and leaves delivery (outputs, outbox, frames and their
fate, sessions, receipts) as it would there; the rule's own steps, failed
marks, answers and lapses leave delivery as it is. Status and receipts come
from delivery alone, so a request never makes anything "delivered" (N6) and
nothing waits on it (N3).

## Mutations

Each breaks the rule at one place; `tests/wecken-mutations.test.ts` walks it
and expects the words the oracle says there. The first six are the mandatory ones of the brief.

| Mutation | What it breaks | The oracle says |
|---|---|---|
| `never` | the request is never sent | a first write in a lasting session has 0 requests |
| `twice` | the mark does not look whether the right is spent | two requests for one act and mailbox (N2) |
| `wrongQid` | the queue id of a fresh packing, not of the bytes written | a request names no frame that was written |
| `swapTargets` | the request names the other mailbox | a request names another mailbox than the one its frame went to |
| `newSession` | sent over a new session to the same mediator | a request goes over another session than its frame |
| `waitAnswer` | the outbox waits for the answer | the wake path holds delivery back: write |
| `askBeforeMark` | the mark after the request | a request is sent before its right is marked spent (S2) |
| `markInDeadSession` | the mark does not check the session | a first write in a lasting session has 0 requests |
| `homeMediator` | the request goes to the home mediator | a request goes to another mediator than the one of the deposit |
| `askWhenDown` | the send checks the session's generation, not that it is open | a request goes over another session than its frame |

## Traces

Each is the shortest schedule the walk finds to a state with the case's
outcome and no wake job pending. Two are written by hand, because the order
they show leads to the same state as a shorter one: a resend after the
request (`resent-after-the-request`), and a restart after the confirmation
(`counter-restart-before-the-thread`); `build` replays them and checks that
they end as they say. Every step carries its effect: the frame
written, the right spent, the request sent (mailbox, queue id, mediator,
session), or a wake job that ended without effect. At the end: the requests
with what the mediator did, the spent rights, the frames and their fate, the
receipts.

- `traces/message-asks-once.json`
- `traces/request-ahead-of-the-mail.json`
- `traces/mail-dropped.json`
- `traces/mail-collected-before-the-request.json`
- `traces/resent-after-the-request.json`
- `traces/two-writes-before-the-mark.json`
- `traces/restart-before-the-mark.json`
- `traces/restart-between-mark-and-request.json`
- `traces/restart-after-the-request.json`
- `traces/mark-fails.json`
- `traces/session-ends-before-the-mark.json`
- `traces/session-ends-after-the-mark.json`
- `traces/delivered-with-no-answer.json`
- `traces/refused-then-answered.json`
- `traces/answered-twice.json`
- `traces/two-mailboxes.json`
- `traces/guest-at-a-foreign-mediator.json`
- `traces/receipt-and-profile.json`
- `traces/trust-and-a-reissue.json`
- `traces/counter-document-later.json`
- `traces/counter-restart-before-the-thread.json`
- `traces/counter-bundle-twice.json`
- `traces/contact-request.json`
- `traces/contact-request-after-the-invitation-ended.json`
- `traces/acceptance-batch-interrupted.json`

## What flow A hands to C

Per request: the mailbox, the queue id, the mediator and what the mediator
does with it (`at` in the traces): `rung` (the mail was stored), `held` (not
stored yet, or dropped, which it cannot tell from not yet), `rung when stored`
(held, then the mail was stored), `lapsed` (held 120 s, nothing stored), or
`none` (already collected). "Rung" means the ids are marked rung; the budget
is checked after that (source rules 6, 7). Whether a ring then goes out (15 s per addressee, per
pair and per hour, the gateway, the push service, the device) and what the
device shows is C's. B supplies whether the addressee has a handle at all.

## What the model leaves out

- Further sending devices of the same person: replication gives no new
  right, but two devices each holding the act could each ask. Open edge of N2.
- Blocks and refusals by the recipient: the sender does not know them; the
  mediator's access list and flow C decide.
- The ring itself, its limits, the gateway, the device (C); handles and
  registration (B).
- Time beyond the 120 s of a held request and the invitation's end; mail
  older than 600 s.
- Signatures and proofs of the request; its document form.
- More than one restart, one failed mark and two writes per entry; three
  mailboxes; several acts at once in one setup.
