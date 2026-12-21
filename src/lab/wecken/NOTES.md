# Waking, flow A: notes

The rule and what pins it: `WAKING.md`. Here: what the walk counts, what
building it found, and what stays open.

## Counts

| Setup | What | States | Transitions | At rest |
|---|---|---|---|---|
| `single` | one account: switch-on, two toggles, a sweep, a delivery step | 9 302 | 19 687 | 202 |
| `answers` | one account: a loss, a rate limit, a time-out, a login | 21 675 | 31 836 | 2 034 |
| `doubled` | one account: a doubled answer, a time-out, a login | 4 861 | 8 376 | 586 |
| `busyPost` | one account: a rate limit, a login, a restart, a delivery step | 62 738 | 139 235 | 6 720 |
| `restart` | one account: a restart, a sweep | 12 813 | 22 285 | 493 |
| `overtaken` | one account: a toggle, two time-outs, a login; overtaking | 169 587 | 313 389 | 7 636 |
| `twoAccounts` | two accounts of one identity: a change of channel, an old token unregistered, an end of use, a toggle | 56 677 | 124 626 | 1 255 |
| `twoIds` | two identities: a deletion, a loss | 9 284 | 17 675 | 687 |
| `capacity` | two identities, three foreign handles: emptying, sweep, login | 16 101 | 28 511 | 631 |
| `endings` | two accounts: an end of use, a time-out; overtaking, answers in any order | 8 589 | 18 993 | 519 |
| `endCrash` | two accounts: an end of use, a time-out, a restart | 32 652 | 67 722 | 1 111 |
| `forbidCrash` | one account: a toggle, a time-out, a restart | 8 579 | 15 088 | 401 |
| `toggleBack` | one account: two toggles, a time-out; overtaking | 12 872 | 21 755 | 369 |
| `crashOvertake` | one account: a toggle, a restart; overtaking | 15 350 | 26 424 | 533 |
| `rotateLogin` | one account: a change of channel, an old token unregistered, a login, a delivery step | 5 398 | 12 923 | 226 |
| `lostClear` | one account: a toggle, a time-out, a loss | 1 743 | 2 599 | 110 |
| `joined` | two accounts: a change of channel, a restart, a loss | 84 074 | 164 531 | 761 |
| all | | 532 295 | 1 035 655 | 24 274 |

No problem in any setup. 38 traces are exported (`traces-b1/`).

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
