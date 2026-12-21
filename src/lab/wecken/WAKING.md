# Waking, flow A: asking for a wake

Flow A of three (A asking, B registering and deleting, C receiving and
showing). Flow B1, registering and changing, is on its own page:
`REGISTERING.md`. A small model, not the library and not a norm: `rule.ts` is the
rule, `enumerate.ts` walks every schedule of the setups in `setups.ts`,
`traces.ts` writes the traces under `traces/`. The model is the oracle.
It rests on the decisions in `rltp/design/push-wecken/modell-wecken-2026-12-19.md`
(version 3 with D10 and D11: D1-D11, rules S1-S4, never N1-N8, promises Z1-Z5) and on what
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
not); restarts; the trust duties still open; where the clock stands against
the deadlines of D1 (before a code's `_exp`, within the 60 s tolerance after
it, past both). On the wake path:
the spent rights, the wake jobs of the running process, the requests sent
(act, mailbox, queue id, mediator, session, what the mediator does with it,
answers), failed marks.

**Events.** The world: a human or non-waking act; the bundle of a verification
arriving (its thread); a trust duty done (`issue`) or trust taken back before
(`revoke`); a session opened or ended; a restart; the clock passing a code's
end and then the tolerance (`expire`); an outbox entry written (a new packing,
a new queue id each time); the mediator storing or dropping a frame; the
recipient collecting; a receipt; a failed mark; the mediator's verdict on a
request (accepted or refused); an answer that follows the verdict (`{}` or the
refusal; once, twice, late or never); a held request lapsing after 120 s. The
rule's own steps: `mark` and `ask`. From every state the walk also runs them
to their end with nothing else happening.

Bounds: two writes per outbox entry, two sessions per mediator, one restart,
one failed mark, one answer per request (two in the setup `answers`), two
arrivals of a bundle. The setups with two outputs or two mailboxes (`two`,
`nonwaking`, `trust`, `confirm`, `accept`) walk the sender alone: frames stay
in flight, no answers, no failed mark, and one write per entry where the
case needs no resend (`setups.ts`). `message`, `guest`, `propose` and
`answers` walk the whole world of one mailbox. `twoFull` and `acceptFull`
walk two outputs or two mailboxes with the verdict, storage and receipts,
one write each and one session, so that Z3 sees a second delivery held back.

## The rule

| Statement | In the rule | Pinned by |
|---|---|---|
| S1: only a human act wakes: a message, trust given, a verification confirmed, a contact request (D1). Receipts, profile changes, technical re-issues never. | `WAKING`, the bearer flag of an output | traces `receipt-and-profile`, `trust-and-a-reissue`; the walk: a request for an act that does not wake |
| S1: the right comes about at the act and outlives intermediate states and restarts until it is spent. | a right exists from the act; only the durable mark spends it | traces `counter-document-later`, `counter-restart-before-the-thread`, `restart-before-the-mark`, `trust-taken-back-before-the-mapping`; mutations `missing`, `noJobAfterFailedMark` |
| S2: at most one request per act and mailbox; the mark is durable before the request; a restart costs at most one wake, never a second request. | `mark`: check and spend in one step; `ask` only after it | the walk: N2, and every request just sent finds its right spent; mutations `twice`, `askBeforeMark`, `stall`; traces `restart-between-mark-and-request`, `restart-after-the-request`, `two-writes-before-the-mark` |
| S2: the request names the queue id of exactly the bytes written; a repacking or a resend opens no new right. | the job carries the frame's queue id | mutations `wrongQid`, `staleQid`; trace `resent-after-the-request` |
| S3: the request goes to the mediator of the deposit, over the session the frame went over; if that session ended, the request is dropped, also when a new session to the same mediator is open. | `holds`: same mediator, same session, checked at the mark and again right before the send | mutations `newSession`, `askWhenDown`, `markWhenDown`, `homeMediator`, `markInDeadSession`; traces `session-ends-before-the-mark`, `session-ends-after-the-mark`, `session-ends-between-mark-and-request`, `guest-at-a-foreign-mediator` |
| S4: nothing follows from an answer, its absence, a refusal, a late or a doubled one; the wake path holds no delivery back and changes no status. | answers are kept for diagnosis only | Z3 in every state, also with two mailboxes and with the acceptance batch (`twoFull`, `acceptFull`); mutations `waitAnswer`, `heldAfterRefusal`; traces `delivered-with-no-answer`, `refused-for-its-proof`, `answered-twice`, `one-mailbox-refused`, `acceptance-refused-issue-delivered` |
| D1: a contact request wakes while the code it answers holds (`_exp`); an acceptance while the own invitation holds, with the app's 60 s tolerance (`proposalValidUntil`, App `acts.ts:62-66,89-96,274-280`). The sender checks only what it knows; a block or a refusal by the recipient is the mediator's access list or flow C. | `inTime`, read at the act, at the mark and before the send | the walk: a contact request asks after its deadline; traces `contact-request-past-its-code`, `contact-request-deadline-after-the-mark`, `acceptance-within-the-tolerance`, `acceptance-past-the-tolerance`, `acceptance-tolerance-after-the-mark`; mutations `askLate`, `markLate` |

**Which document carries the right.** Each act has exactly one bearer:

| Act | Outputs | Bearer | Where |
|---|---|---|---|
| message | the message | the message | |
| trust given | a duty per live relationship (here: per mailbox); the anchor mapping when the duty is done; nothing if trust is taken back before | the mapping of this act on that relationship; a later re-issue of the same mapping is an output without a right | lib `trust/duties.ts:141-155` (`followClasses`), `trust/mapping.ts:545-559` (`issueDuty`), App `acts.ts:321-347` |
| verification confirmed (counter-step) | the counter document, once the thread is known; a second arrival of the bundle is known and issues none | the counter document; a resend of it is a new frame without a right | lib `encounter/ceremony.ts:550-577` (`counterPending`), `653-711`; one output on a doubled arrival: `engine.ts:1356-1358,1482-1489,2026-2036`, `test/encounter-ported.test.mjs:784-800` |
| contact request (responder) | the propose | the propose | lib `shared-connect-holder.ts:16-17` |
| acceptance of a contact request (inviter) | the acceptance and the inviter's issue, one batch | the acceptance, the first of the batch; the issue carries none | lib `shared-connect-flow.ts:237-255` (`result([accept, issueMine])`, line 250); sent outside the holder's outbox, again from the view's outbox after a restart, `shared-connect-holder.ts:35-37` |

## The world, as measured

| What the model does | Evidence |
|---|---|
| A frame written may be stored, dropped (over the per-sender limit) or already collected; the sender sees none of it and asks all the same. | `binding/README.md` "Tests and probes": 60 held as `accepted`, 49 handed; `e.p.limits.queue.peer` names no deposit |
| The queue id is the hash of the inner bytes written; a new packing is a new id. | judged `qid.*`; "A repacked message is a new id" |
| A request before its mail is held up to 120 s and rings when the mail is stored; then it lapses. | source `request.rs` arming, `mod.rs` (`MAX_ARMED`), upstream test, not measured here |
| Collected mail rings nothing. | source rule 2, upstream test |
| A request is first checked (proof, parties, expiry) and refused or accepted; only an accepted one is evaluated. Stored is not yet rung: handle, block, an online device, mail already handed out, and the budget (ids marked rung before it) all decide in C. 10 a day and 30 an hour are not measured. | judged `proof.request.*`; source `request.rs:92-148`, rules 1-7, `mod.rs:52-62` |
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
- a request sent before its right is marked spent, or naming another queue id
  than the one that spent it (S2);
- a right spent outside the open session of its frame (S3), or after its
  deadline (D1): every new mark is checked against the state it was made in;
- a request for an act that does not wake;
- a contact request or acceptance that asks after its deadline (D1).

Always, in every state where no wake job is pending: a bearer frame written
while its right was open, with nothing since (no restart, no end of its
session, no failed mark, no deadline passed), has exactly one request for its
act and mailbox. So the oracle is not met by asking nothing. The frames to
judge come from facts of the world alone (the frame written, its session
still open with the same generation, no failed mark for it, the act in time,
the right still open when it was written), never from the jobs the rule made;
and from every state the rule's own work (mark, ask) is run to its end with
nothing else happening: it must end, and then this is checked.

Z3, in every state: every event of the world can happen exactly when it can
without the wake path, and leaves delivery (outputs, outbox, frames and their
fate, sessions, receipts) as it would there; the rule's own steps, failed
marks, answers and lapses leave delivery as it is. Status and receipts come
from delivery alone, so a request never makes anything "delivered" (N6) and
nothing waits on it (N3).

## Mutations: faulty players

Every mutation of the rule is a faulty player, listed once in `mutants.ts`
with the setup it is walked in and its fault: the six of the brief, and
those from the reviews (#229, Astra 24 to 27), among them the ways a player
can hold delivery back on the wake path. For each:

- the walk over every state of its setup must report it, with the words
  `mutants.ts` names (`tests/wecken-mutations.test.ts`), or it is named in
  `WALK_BLIND` with the reason;
- a player with that fault must fail at least one exported trace (a step it
  cannot take, another step, or another end; `tests/wecken-traces.test.ts`),
  or it is named in `TRACE_BLIND` with the reason.

Where no named trace catches a mutant, the export searches pairs of states
of the rule and the mutant, breadth first, for the shortest schedule on
which they differ in what a trace shows, runs the rule's own work to its
end, and writes it as `traces/catches-<mutant>.json`.

Today: 36 mutants. All 36 fail an exported trace: 24 a named trace, 12 only
a generated one (11 traces `catches-*`; `waitOther` fails `catches-waitSibling`);
`TRACE_BLIND` is empty. The walk reports 34; `WALK_BLIND` names two,
`trustRestart` and `knownThread`: the document never comes about, and the walk
judges only the frames written. A trace shows the document and its request.

A player is also at fault if work is still open at the end of a trace: a job
the rule would have finished. The oracle shares no code or table with the
rule: it has its own word on which acts wake, which output carries the right,
the D1 deadlines, the key of a right and which events are on the wake path,
and takes from the rule only what is under test (`start`, `step`, `events`).

**The list is open.** A list of faulty players is never complete. A mutant
found later, in the work on flows B and C or when the library is built, is
added to `mutants.ts`; the export then finds a trace that catches it, or the
mutant is named with the reason it cannot be caught.

## Traces

Each is the shortest schedule the walk finds to a state with the case's
outcome and no wake job pending. Ten are written by hand, because the order they show leads to the same
state as a shorter one: a resend after the request
(`resent-after-the-request`, `counter-document-resent`), a resend after a
failed mark (`mark-fails`), a re-issue after the original
(`trust-and-a-reissue`), a restart after the confirmation
(`counter-restart-before-the-thread`), and the five answer traces, where the
receipt must come after the request (`delivered-with-no-answer`,
`refused-for-its-proof`, `answered-twice`, `one-mailbox-refused`,
`acceptance-refused-issue-delivered`). `build` replays them and checks that
they end as they say, order included.

A trace binds only if a wrong player fails it: see "Mutations: faulty players" above. Every step carries its effect: the frame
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
- `traces/session-ends-between-mark-and-request.json`
- `traces/session-ends-before-the-mark.json`
- `traces/session-ends-after-the-mark.json`
- `traces/delivered-with-no-answer.json`
- `traces/refused-for-its-proof.json`
- `traces/one-mailbox-refused.json`
- `traces/acceptance-refused-issue-delivered.json`
- `traces/answered-twice.json`
- `traces/two-mailboxes.json`
- `traces/guest-at-a-foreign-mediator.json`
- `traces/receipt-and-profile.json`
- `traces/trust-and-a-reissue.json`
- `traces/trust-taken-back-before-the-mapping.json`
- `traces/counter-document-later.json`
- `traces/counter-restart-before-the-thread.json`
- `traces/counter-bundle-twice.json`
- `traces/counter-document-resent.json`
- `traces/contact-request.json`
- `traces/contact-request-past-its-code.json`
- `traces/contact-request-deadline-after-the-mark.json`
- `traces/acceptance-within-the-tolerance.json`
- `traces/acceptance-past-the-tolerance.json`
- `traces/acceptance-tolerance-after-the-mark.json`
- `traces/catches-cachedMark.json`
- `traces/catches-knownCounterOnly.json`
- `traces/catches-knownThread.json`
- `traces/catches-lostDutyRight.json`
- `traces/catches-lostTrust.json`
- `traces/catches-mailboxOnly.json`
- `traces/catches-markWhenDown.json`
- `traces/catches-trustRestart.json`
- `traces/catches-waitAfterRefusal.json`
- `traces/catches-waitIssue.json`
- `traces/catches-waitSibling.json`
- `traces/acceptance-batch-interrupted.json`

## What flow A hands to C

Per request: the mailbox, the queue id, the mediator and the mediator's
verdict (`at` in the traces): `refused` (proof, parties or expiry; never
evaluated), or accepted and then a `candidate` for a ring (the mail is
stored), `held` (not stored yet, or dropped, which it cannot tell from not
yet), `candidate when stored`, `lapsed` (held 120 s, nothing stored) or
`none` (already collected). A candidate is not a ring: whether the ids are
marked rung and a ring goes out (handle, block, online device, budget, 15 s,
the gateway) and what the device shows is C's. B supplies whether the
addressee has a handle.

## What an implementation needs to replay the traces

The traces bind the library (trust-protocol `AGENTS.md`). To replay them it
needs: stable ids for an act and for a recipient mailbox; the write of a frame
and the spending of a right as steps it can observe, with the queue id of
the bytes written; sessions it can open and end on both sending paths (the
outbox and shared-connect); a way to inject the mediator's verdict and
answers. Each step of a trace carries the status of every outbox entry
after it (`status`), so a delivery held back by the wake path shows at the
step it happens; in the answer traces the receipt comes after the request.

## Decided

- **D10: the acceptance of a contact request wakes** (Anton, 20 December
  2026). The acceptance goes from the inviter to the side that sent the
  contact request, and wakes it there; the deadline is the inviter's own
  invitation, with the app's 60 s tolerance. The model had read it so from the brief: `accept` in `WAKING`.
- **D11: an unspent right outlives a restart** (Anton, 20 December 2026). A
  frame resent after a restart before the mark asks: that is the first
  request, late, not a repetition (`restart-before-the-mark`). A right
  already spent stays spent (S2).
- **N4, its reach** (Anton, 20 December 2026): after a confirmed remote
  deregistration our service no longer wakes for this identity, unless an
  order sent before it, or a service state rolled back, brings the entry
  back; such a wake has no effect on the device (N7). Flow B1 shows the
  first half (`REGISTERING.md`, trace `deregistration-overtaken`); the
  rolled-back gateway is B2's.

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
