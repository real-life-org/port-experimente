# Waking, flow A: notes

The rule and what pins it: `WAKING.md`. Here: what the walk counts, what
building it found, and what stays open.

## Counts

| Setup | What | States | Transitions | At rest | Requests at rest (0 / 1 / 2) |
|---|---|---|---|---|---|
| `message` | a message, one mailbox at the home mediator, the whole world | 35 068 | 141 208 | 20 680 | 2 276 / 18 404 / 0 |
| `answers` | the same, two answers per request, no restart, no failed mark | 15 646 | 53 988 | 7 346 | 510 / 6 836 / 0 |
| `guest` | a message to a mailbox at a foreign mediator, the whole world | 35 068 | 141 208 | 20 680 | 2 276 / 18 404 / 0 |
| `propose` | a contact request; the code it answers may pass its end | 108 412 | 507 388 | 64 144 | 8 932 / 55 212 / 0 |
| `two` | a message to two mailboxes, the sender alone | 478 072 | 1 598 070 | 94 280 | 4 196 / 20 892 / 69 192 |
| `nonwaking` | a receipt and a profile change | 186 | 333 | 186 | 186 / 0 / 0 |
| `trust` | trust given (duty, mapping, or taken back) and a re-issue of its mapping | 1 300 | 2 578 | 976 | 436 / 540 / 0 |
| `confirm` | a confirmation whose document comes with the bundle, which may arrive twice; resends | 1 132 | 3 088 | 508 | 172 / 336 / 0 |
| `accept` | an acceptance: acceptance and issue in one batch; the invitation and the tolerance may pass | 29 752 | 89 030 | 12 420 | 3 312 / 9 108 / 0 |
| `twoFull` | two mailboxes, one write each, with verdict, storage and receipts | 62 746 | 217 249 | 53 206 | 376 / 4 230 / 48 600 |
| `acceptFull` | the acceptance batch, one write each, with verdict, storage and receipts | 5 718 | 19 121 | 4 908 | 588 / 4 320 / 0 |
| `twoActs` | two messages to the same mailbox: one right each | 983 | 1 678 | 631 | 55 / 144 / 432 |
| all | | 774 083 | 2 774 939 | 279 965 | |

No problem in any setup. 45 traces are exported (`traces/`): 24 picked by the walk, 10 written by hand, 11 found by the search for a faulty player (`catches-*`).

`walk.expected.json` pins them (`tests/wecken-walk.test.ts`). A state is
counted once; a transition is every event that can happen in a reached
state, also into a state seen before. At rest: no wake job pending, where the
oracle checks what must happen. `requests`: at rest, how many states hold
0, 1 or 2 requests.

## What the walk found while building

- **The mark checks the session too.** Checked only right before the send,
  a job of a frame whose session had ended (still pending, nothing ran it
  yet) spends the right, and the frame the outbox writes again in the new
  session finds it spent: no request, with nothing disturbing that frame.
  The check stands in one function (`holds`) that the mark and the send both
  call; mutation `markInDeadSession` is the other form, and the walk turns
  it red.
- **A second arrival of a bundle issues no second counter document.** An
  earlier note here read `ceremony.ts:653-711` alone and thought two arrivals
  could each issue it. The engine admits a document once
  (`engine.ts:1356-1358,1482-1489,2026-2036`): of two arrivals racing on one
  store, one is `unique` with the counter document, the other
  `duplicate-known` with an acknowledgement alone (Astra 24, run against the
  library); `test/encounter-ported.test.mjs:784-800` shows the same across a
  restart. The model now issues one document; a resend of it is a frame of
  its own (`counter-bundle-twice`, `counter-document-resent`).
- **What the oracle judges comes from the world, not from the rule's work**
  (Astra 24, 25). The frame to judge was first taken from the jobs the rule
  made, then from a note the rule wrote next to the job; Astra's variant
  `missing` suppressed both together and passed. Now the oracle reads facts
  of the world alone: the frame written, its session still open with the same
  generation, no failed mark for it (a world event, kept), the act in time,
  the right still open when it was written (the mark keeps how many frames
  were written when it was made). Read as "no earlier frame spent it", a
  stale job that spends the right after a later write went unjudged;
  mutation `markInDeadSession` showed it. From every state the rule's own
  work runs to its end with nothing else happening, and must end; the mark
  keeps the queue id that spent the right, which a request must name.
  Mutations `missing`, `noJobAfterFailedMark`, `stall`, `staleQid`.
- **A trace binds only if a wrong player fails it** (Astra 25). The traces
  let three faults through: no job for a resend after a failed mark (q2 was
  written before the failure), a send over a session that ended and was not
  reopened, and a send after a deadline. New traces catch each; a test
  replays them with the fault.
- **Z3 needs a second delivery to compare.** With every multi-output setup
  walking the sender alone, a delivery held back after a refusal went
  unseen. `twoFull` and `acceptFull` walk verdict, storage and receipts with
  two mailboxes and with the acceptance batch (mutation `heldAfterRefusal`).

- **Every mutant is a faulty player** (Astra 26). Three faulty players
  passed all 34 traces while the walk found them: a mark in a session that
  had ended, a mark after a deadline (the two tolerance traces were the same
  schedule), and a player that holds the next document of the act back
  until the answer. Closed by the build, not trace by trace: `mutants.ts`
  lists 30 mutants; each must fail an exported trace, and where no named one
  catches it, the export searches the shortest schedule on which it differs
  from the rule (`catches-*`). The rule's every new mark is also checked
  against the state it was made in. Two mutants are seen only by traces
  (`WALK_BLIND`): a counter document that never comes about when the thread
  was known, and a trust duty a restart drops. Both were "later" in Astra 26.

- **The oracle shares nothing with the rule** (Astra 27). It used the rule's
  list of waking acts, its deadlines and its key of a right; a player that
  gives a technical re-issue a right (`wakeReissue`) moved the judge with
  it, and a job left open at the end of a trace went unseen. Now the oracle
  has its own act list, bearer table, deadlines, key and event split, and a
  player with work still open at the end fails the trace. Six more mutants
  (`waitIssue`, `wakeReissue`, `knownCounterOnly`, `lostDutyRight`,
  `cachedMark`, `mailboxOnly`, with the setup `twoActs`).

## Open

- Decisions (a) and (c) are decided as D10 and D11 (Anton, 20 December 2026): `WAKING.md`, "Decided".
- Z4c (the gateway's removal deadline) is B's, an open promise.
