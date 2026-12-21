# Waking, flow A: notes

The rule and what pins it: `WAKING.md`. Here: what the walk counts, what
building it found, and what stays open.

## Counts

| Setup | What | States | Transitions | At rest | Open limits met |
|---|---|---|---|---|---|
| `single` | one account: switch-on, two toggles, a sweep, a delivery step | 9 620 | 19 636 | 526 |  |
| `answers` | one account: a loss, a rate limit, a time-out, a login | 11 109 | 18 830 | 1 024 |  |
| `twoLogins` | one account: a loss, a time-out, two logins | 2 555 | 4 606 | 189 |  |
| `doubled` | one account: a doubled answer, a time-out, a login | 3 048 | 5 517 | 379 |  |
| `busyPost` | one account: a rate limit, a login, a restart, a delivery step | 36 264 | 84 560 | 3 534 |  |
| `restart` | one account: a restart, a sweep | 9 443 | 16 639 | 483 |  |
| `overtaken` | one account: a toggle, two time-outs, a login; overtaking | 117 970 | 223 501 | 8 001 |  |
| `twoAccounts` | two accounts of one identity: a change of channel, an old token unregistered, an end of use, a toggle | 43 950 | 98 402 | 2 255 |  |
| `twoIds` | two identities: a deletion, a loss | 5 659 | 11 747 | 412 |  |
| `capacity` | two identities, three foreign handles: emptying, sweep, login | 2 955 | 6 164 | 116 |  |
| `endings` | two accounts: an end of use, a time-out; overtaking, answers in any order | 5 135 | 12 058 | 384 |  |
| `endCrash` | two accounts: an end of use, a time-out, a restart | 15 779 | 33 528 | 775 |  |
| `forbidCrash` | one account: a toggle, a time-out, a restart | 5 602 | 9 867 | 427 |  |
| `toggleBack` | one account: two toggles, a time-out; overtaking, answers in any order | 16 709 | 33 783 | 1 074 |  |
| `lateLost` | one account: two toggles, a time-out, a loss; overtaking (the open limit) | 33 188 | 65 402 | 1 386 | E5 |
| `crashOvertake` | one account: a toggle, a restart; overtaking | 12 921 | 22 724 | 743 |  |
| `rotateLogin` | one account: a change of channel, an old token unregistered, a login, a delivery step | 4 384 | 10 894 | 210 |  |
| `lostClear` | one account: a toggle, a time-out, a loss | 1 291 | 2 083 | 96 |  |
| `joined` | two accounts: a change of channel, a restart, a loss | 52 960 | 109 906 | 659 |  |
| all | | 390 542 | 789 847 | 22 673 | |

No problem in any setup; `lateLost` meets the open limit of E5. 44 traces are exported (`traces-b1/`).

`register-walk.expected.json` pins them (`tests/wecken-b1.test.ts`). At
rest: nothing prepared and nothing under way at the installation.

## What the walk found while building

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
  confirms, an older answer of another value takes the confirmation back,
  and a lost order causes no work at later logins. `park`, `redo`, `conf`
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
