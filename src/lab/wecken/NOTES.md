# Waking, flow A: notes

The rule and what pins it: `WAKING.md`. Here: what the walk counts, what
building it found, and what stays open.

## Counts

| Setup | What | States | Transitions | At rest |
|---|---|---|---|---|
| `single` | one account: switch-on, two toggles, a sweep, a delivery step | 4 256 | 10 050 | 34 |
| `answers` | one account: a loss, a doubled answer, a rate limit, a time-out, a login, a delivery step | 84 376 | 211 710 | 7 536 |
| `restart` | one account: a restart, a sweep | 8 210 | 16 087 | 106 |
| `overtaken` | one account: a toggle, two time-outs, a login; overtaking | 153 162 | 323 383 | 3 605 |
| `twoAccounts` | two accounts of one identity: a change of channel, the old token unregistered, an end of use, a toggle | 57 283 | 138 493 | 464 |
| `twoIds` | two identities: a deletion, a loss | 4 189 | 9 618 | 225 |
| `capacity` | two identities, three foreign handles: emptying, sweep, login | 2 025 | 4 500 | 34 |
| `endings` | two accounts: an end of use, a time-out, a login; overtaking, answers in any order | 53 672 | 164 741 | 648 |
| `endCrash` | two accounts: an end of use, a time-out, a restart | 28 456 | 63 347 | 395 |
| `forbidCrash` | one account: a toggle, a time-out, a restart | 11 894 | 22 899 | 268 |
| `rotateLogin` | one account: a change of channel, the old token unregistered, a login | 1 752 | 3 770 | 20 |
| `lostClear` | one account: a toggle, a time-out, a loss | 1 562 | 2 750 | 74 |
| `joined` | two accounts: a change of channel, a restart, a loss | 79 626 | 184 364 | 92 |
| all | | 490 463 | 1 155 712 | 13 501 |

No problem in any setup. 35 traces are exported (`traces-b1/`).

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
  sent no clearing; the set landed later. Under decision (d) the clearing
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
- **An uncertain order and a changed wanted state** (decision (d), Anton,
  20 December 2026): the installation sets or clears at once, not at the next
  login. So a login is owed to it only after a failure it cannot see end
  (a loss, a rate limit, a full token); the walk no longer gives every state
  a login before it checks the wanted state.
