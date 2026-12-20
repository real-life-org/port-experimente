# Waking, flow A: notes

The rule and what pins it: `WAKING.md`. Here: what the walk counts, what
building it found, and what stays open.

## Counts

| Setup | What | States | Transitions | At rest | Requests at rest (0 / 1 / 2) |
|---|---|---|---|---|---|
| `message` | a message, one mailbox at the home mediator, the whole world | 34 838 | 140 641 | 20 450 | 2 046 / 18 404 / 0 |
| `answers` | the same, two answers per request, no restart, no failed mark | 15 646 | 53 988 | 7 346 | 510 / 6 836 / 0 |
| `guest` | a message to a mailbox at a foreign mediator, the whole world | 34 838 | 140 641 | 20 450 | 2 046 / 18 404 / 0 |
| `propose` | a contact request; the code it answers may pass its end | 126 610 | 595 817 | 70 106 | 12 458 / 57 648 / 0 |
| `two` | a message to two mailboxes, the sender alone | 273 656 | 910 794 | 53 892 | 2 628 / 12 528 / 38 736 |
| `nonwaking` | a receipt and a profile change | 186 | 333 | 186 | 186 / 0 / 0 |
| `trust` | trust given (duty, mapping, or taken back) and a re-issue of its mapping | 1 132 | 2 278 | 844 | 412 / 432 / 0 |
| `confirm` | a confirmation whose document comes with the bundle, which may arrive twice; resends | 1 132 | 3 088 | 508 | 172 / 336 / 0 |
| `accept` | an acceptance: acceptance and issue in one batch; the invitation and the tolerance may pass | 24 468 | 71 974 | 9 780 | 3 204 / 6 576 / 0 |
| `twoFull` | two mailboxes, one write each, with verdict, storage and receipts | 41 996 | 145 279 | 35 556 | 276 / 2 880 / 32 400 |
| `acceptFull` | the acceptance batch, one write each, with verdict, storage and receipts | 4 338 | 14 248 | 3 568 | 598 / 2 970 / 0 |
| all | | 558 840 | 2 079 081 | 222 686 | |

No problem in any setup. 31 traces are exported (`traces/`), 23 picked by the walk and 8 written by hand.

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
  (Astra 24). Three gaps of one kind: the frame to judge was taken from the
  jobs the rule made (a resend that made no job was not judged), the check
  ran only where no job was pending (a job stuck for good was never judged),
  and a request was checked to name some frame of its output, not the one
  that spent the right. Now the frames to judge are noted at the write; from
  every state the rule's own work runs to its end with nothing else
  happening, and must end; and the mark keeps the queue id that spent the
  right, which a request must name. Mutations `firstWriteOnly`, `stall`,
  `staleQid`; Astra's variants of each passed the earlier oracle.
- **Z3 needs a second delivery to compare.** With every multi-output setup
  walking the sender alone, a delivery held back after a refusal went
  unseen. `twoFull` and `acceptFull` walk verdict, storage and receipts with
  two mailboxes and with the acceptance batch (mutation `heldAfterRefusal`).

## Open

- Decisions (a) and (c): `WAKING.md`, "Open decisions for Anton".
- Z4c (the gateway's removal deadline) is B's, an open promise.
