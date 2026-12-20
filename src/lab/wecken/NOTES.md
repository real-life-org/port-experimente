# Waking, flow A: notes

The rule and what pins it: `WAKING.md`. Here: what the walk counts, what
building it found, and what stays open.

## Counts

| Setup | What | States | Transitions | At rest | Requests at rest (0 / 1 / 2) |
|---|---|---|---|---|---|
| `message` | a message, one mailbox at the home mediator, the whole world | 34 134 | 138 951 | 19 858 | 1 678 / 18 180 / 0 |
| `answers` | the same, two answers per request, no restart, no failed mark | 23 482 | 83 878 | 11 338 | 418 / 10 920 / 0 |
| `guest` | a message to a mailbox at a foreign mediator, the whole world | 34 134 | 138 951 | 19 858 | 1 678 / 18 180 / 0 |
| `propose` | a contact request; its invitation may end | 78 050 | 353 465 | 43 622 | 6 092 / 37 530 / 0 |
| `two` | a message to two mailboxes, the sender alone | 82 548 | 228 740 | 9 476 | 1 776 / 3 396 / 4 304 |
| `nonwaking` | a receipt and a profile change | 186 | 333 | 186 | 186 / 0 / 0 |
| `trust` | trust given and a re-issue of its mapping | 522 | 965 | 322 | 222 / 100 / 0 |
| `confirm` | a confirmation whose document comes with the bundle, which may arrive twice | 830 | 1 717 | 334 | 198 / 136 / 0 |
| `accept` | an acceptance: acceptance and issue in one batch | 11 640 | 29 842 | 3 670 | 2 182 / 1 488 / 0 |
| all | | 265 526 | 976 842 | 108 664 | |

No problem in any setup. 25 traces are exported (`traces/`), 23 picked by the walk and 2 written by hand.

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
- **A second arrival of a bundle issues the counter document again.** In
  `ceremony.ts:653-711` the counter document is prepared from the snapshot
  (`r.counterPending`) and issued in `apply` without reading the pending flag
  again, so two arrivals prepared on the same snapshot could each issue it.
  Read from the code, not run. The model lets the second arrival issue it
  again; with one right per act it asks once (`counter-bundle-twice`).

- **What a request is checked against is the whole state it was sent
  from** (#229, loop review of #228). The S3 property compared only the
  session's generation; a send over a session that had ended (same
  generation, no longer open) passed. And S2 was held only through N2, so the
  mark-after-request order showed only after a restart. Now every request
  just sent is checked against the state before it: the session open with
  the frame's generation, the right already spent, the invitation valid.
  Mutation `askWhenDown` passed the earlier oracle; `askBeforeMark` was red
  there only through N2 after a restart. Both now have their own words.
  The other properties compare whole values (mailbox, mediator, the stripped
  state in Z3).

## Open

- Whether an acceptance of a contact request wakes is read from the brief
  ("shared-connect batch"), not from S1's list; the model treats it as the
  answer to a contact request under D1.
- The right of a contact request is checked against the invitation at the
  mark and right before the send, not only at the act (Bauregel 2). Derived
  from D1 "while the own invitation holds".
- That an unspent right still holds after a restart (the resend asks) is
  derived from S1 ("outlives intermediate states"); S2 would also allow
  losing it.
- Z4c (the gateway's removal deadline) is B's, an open promise.
