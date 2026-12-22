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

# Waking, flow B1: notes

The rule and what pins it: `REGISTERING.md`. Here: what the walk counts and
what building it found.

## Counts (B1)

| Setup | What | States | Transitions | At rest | Open limits met |
|---|---|---|---|---|---|
| `single` | one account: switch-on, two toggles, a sweep, a delivery step | 9 620 | 19 636 | 526 |  |
| `answers` | one account: a loss, a rate limit, a time-out, a login | 11 109 | 18 830 | 1 024 |  |
| `twoLogins` | one account: a loss, a time-out, two logins | 2 555 | 4 606 | 189 |  |
| `doubled` | one account: a doubled answer, a time-out, a login | 3 048 | 5 517 | 379 |  |
| `busyPost` | one account: a rate limit, a login, a restart, a delivery step | 37 428 | 87 476 | 3 566 |  |
| `restart` | one account: a restart, a sweep | 19 962 | 37 794 | 576 |  |
| `overtaken` | one account: a toggle, two time-outs, a login; overtaking | 117 970 | 223 501 | 8 001 |  |
| `twoAccounts` | two accounts of one identity: a change of channel, an old token unregistered, an end of use, a toggle | 27 672 | 55 958 | 1 305 |  |
| `twoIds` | two identities: a deletion, a loss | 6 250 | 12 573 | 447 | Z4c |
| `capacity` | two identities, three foreign handles: emptying, sweep, login | 4 323 | 8 727 | 164 |  |
| `endings` | two accounts: an end of use, a time-out; overtaking, answers in any order | 5 135 | 12 058 | 384 |  |
| `endCrash` | two accounts: an end of use, a time-out, a restart | 15 779 | 33 528 | 775 |  |
| `forbidCrash` | one account: a toggle, a time-out, a restart | 5 602 | 9 867 | 427 |  |
| `toggleBack` | one account: two toggles, a time-out; overtaking, answers in any order | 16 709 | 33 783 | 1 074 |  |
| `lateLost` | one account: two toggles, a time-out, a loss; overtaking (the open limit) | 33 188 | 65 402 | 1 386 | E5 |
| `crashOvertake` | one account: a toggle, a restart; overtaking | 12 921 | 22 724 | 743 |  |
| `rotateLogin` | one account: a change of channel, an old token unregistered, a login, a delivery step | 2 788 | 6 242 | 116 |  |
| `lostClear` | one account: a toggle, a time-out, a loss | 1 291 | 2 083 | 96 |  |
| `joined` | two accounts: a change of channel, a restart, a loss | 52 960 | 109 906 | 659 |  |
| all | | 386 310 | 770 211 | 21 837 | |

No problem in any setup; `lateLost` meets the open limit of E5, `twoIds` the open promise Z4c (judged since B2). `busyPost` grew in B2, when the probe a login owes became durable. 44 traces are exported (`traces-b1/`).

`register-walk.expected.json` pins them (`tests/wecken-b1.test.ts`). At
rest: nothing prepared and nothing under way at the installation.

## What the walk found while building (B1)

- **The state space grows with what is under way, not with time.** A first
  build let orders overtake each other everywhere, time out without bound
  and sent prepared orders in any order; one account with one toggle and one
  login passed 400 000 states. The installation now sends what it prepared
  in order, time-outs are bounded per setup, an id comes back once nothing
  can name it, and the setups where overtaking is not the case under study
  let orders land in the order sent (`fifo`). Overtaking is walked in
  `overtaken`, where it is the point.
- **An unconfirmed set must be cleared too.** When a set times out and
  notifications are then forbidden, the first build knew of nothing set and
  sent no clearing; the set landed later. Under D12 the clearing
  goes out at once; the set can still land after it
  (`deregistration-overtaken`), the limit of N4, and its late answer
  brings the clearing again.
- **Answers that come back the other way round lost a correction**
  (Astra 29). An earlier note here said overtaking answers add nothing;
  that was wrong. A set times out, the relationship ends, the clearing
  lands, the old set lands after it, and the set's late answer comes before
  the clearing's: the clearing's answer took away the doubt the set had
  just raised. And a restart right after such a late answer lost the doubt
  altogether. Now the doubt is durable, a late answer that contradicts takes
  the confirming power from the order under way, and only the answer to an
  order sent after the doubt confirms (`answers-reversed-after-overtaking`,
  `end-restart-before-the-correction`; setups `endings` with answers in any
  order, `endCrash`).
- **An uncertain order and a changed wanted state** (D12, Anton,
  20 December 2026): the installation sets or clears at once, not at the next
  login. So a login is owed to it only after a failure it cannot see end
  (a loss, a rate limit, a full token); the walk no longer gives every state
  a login before it checks the wanted state.
- **Confirming by order numbers** (Astra 30, the second round in a row with
  a break in matching answers to orders). A set timed out, notifications
  were forbidden, the clearing was confirmed, notifications were allowed
  again, and the old set's answer then confirmed the handle as set while
  the new set was parked: the mediator stayed empty, or, the other way
  round, an ended account stayed wakeable. Instead of mending `park` and
  `redo` once more, the confirmation now runs on numbers per target
  (`REGISTERING.md`, "Confirming by order numbers"): only the newest number
  confirms, and an older answer of another value takes the confirmation
  back. A login tries again the newest order of a target when it timed out
  unconfirmed; an older order of unknown outcome needs no further work once
  a newer order has confirmed the wanted value. `park`, `redo`, `conf`
  and `loose` are gone (`allowed-again-before-the-old-answer`).
- **The oracle gave a login for every earlier loss**, which let a player
  park a clearing until the next login (`parkWanted`). A login is now owed
  only for a failure the installation cannot see end, and a real login with
  nothing under way settles it; and the oracle checks that a clearing goes
  out at once (D12).
- **The number logic holds; the promise to repair at the next login did
  not** (Astra 31). A late clearing or set whose answer is lost leaves an
  account entry wrong for good: a login probes handles only. `REGISTERING.md`
  no longer promises a repair; the oracle names the case as an open limit
  (setup `lateLost`), and a decision is pending. Also: a change of the
  wanted value now ends a wait (a target waits for the value it waited
  with); the login owed to a failure is kept per target; the oracle's
  exception is narrowed to the write that stands, differs and whose answer
  was lost; a second copy of an answer changes nothing, also for a
  registration; D12 is checked for old handles too.

# Waking, flow B2: notes

The rule's additions, the counts per setup, the mutants and the traces:
`FORGETTING.md`. 17 setups, 500 093 states, no problem; the open limits
met are N4's (`order`, `gatewayDelete`, `rollbackLate`) and the open
promise Z4c (`order`, `orderCrash`, `lastDelete`, `gatewayDelete`,
`rollbackLate`, `guest`, `restore`). 33 traces (`traces-b2/`), 24 named, 9
generated.

- **A probe a login owes outlives a restart.** Found by the walk of the
  joining variant: a gateway restart, a login, a restart of the process
  before the probe went out; the lost handle stayed unfound until the next
  login. Mutant `probeLostInCrash`.
- **The last identity gives up the channel.** With network, a deletion
  that leaves no identity gives up the push channel too (Z4b, L1); the
  push service can then report the token, and the gateway drops what is
  left on it. Without network the channel stays (Z4c).
- **The open limit of B1 is unchanged** (a late write whose answer is lost);
  a decision of its own follows.
- **Astra 34.** A handle answered "unknown handle" came back from an older
  snapshot and was forgotten: it is now kept to be emptied. The installation
  read the foreign mediator's state for its guest account: it now reads its
  own record. The login the oracle gives was given for every target: now
  only for the target whose failure asks for it. The oracle moves the world
  itself. N4 and Z4c are named only for their own cause. The channel give-up
  can fail. The push service reports a token only for a handle it can ring.
  B1's counts change where a handle is answered "unknown handle"
  (`restart` 19 962, `capacity` 4 323) or emptied handles were reported
  (`twoAccounts` 27 672, `rotateLogin` 2 788).
- **Astra 35.** The login the oracle gives covered every gateway target of
  the identity; each statement now names its own targets, so a rate limit
  on the old handle no longer hides a missing provision of the new one
  (setup `invitationRotate`). N4 for a rollback holds only while the
  rolled-back list stands and only where a deregistration had emptied it.
  `waitForInvitation` and `dropAllProbesOnUnknown` are Astra's own forms
  now, each with its own exported trace. `twoIds` grows to 6 250 states.
