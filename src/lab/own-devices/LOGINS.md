# A login made on the phone, used on the laptop

Status: a test bench, not a specification. The rule is a small model
(`login-rule.ts`) that gives what is seen after each step of a run; eleven
runs are recorded as data (`traces-login/`), and the published library
(`@real-life/trust-protocol` 0.42.0: the real holder, its login service and
its verifier) follows them step by step (`login-run.ts`,
`tests/own-devices-login.test.ts`). The rule is not enumerated here; that
is the next cut. Nothing here is in the library or in an application.

The first cut of this bench is [one message, two devices](MESSAGES.md).

## What it is for

A person logged in at a service on the phone and has an account there. The
person opens the same service on the laptop and is in the same account.

With the library as it is, that does not happen by itself. The keys of the
person's identifier toward a service follow from the seed and the service.
The identifier does not: its log's first entry carries the second it was
written in. Two devices that each write one, in different seconds, hold the
same keys and two identifiers; a service that keeps an account per
identifier then keeps two (`../anmeldung-log/NOTES.md`). So the identifier has to travel from the
device that wrote it to the other one. This page says what travels, what
the receiving device checks, and what is left when it does not arrive in
time.

## Who does what

A has a phone (T) and a laptop (L): one seed, two stores, a holder on each.
S is a service with its own DID log. Behind it is a small application that
keeps one account per identifier it was handed, and a session per browser.
Each device has its own browser; the login runs on the same device (the
browser follows the link and comes back with a code).

Three things are observed apart and never taken for one another: which
identifier a device holds; which identifier the service accepted; in which
account a browser has a session.

| Step | Effect |
|---|---|
| `S.start:X` | the service made an attempt for the browser on X: a link |
| `X.open` | X read the link and checked the signed request and the service's log; X shows the request |
| `X.confirm` | X's decision stands in its store: at a first login the identifier it wrote, else the one it holds. Nothing is sent |
| `X.note` | the entry `login` stands in X's log, for an identifier X holds and no entry carries that X wrote or applied |
| `X.send` | X's answer is on its way |
| `S.receive:X` | the service accepted the answer. No session yet |
| `X.redeem` | the browser on X came back with the code: the application puts the identifier to an account and gives a session; with a code that ran out, nothing |
| `code.expires` | 61 seconds pass: more than a code lives |
| `X.stop` | X's process ended after the decision, before the answer left |
| `X.restart` | X runs again, with a new holder over its store and the device from what it keeps (its log, what it applied, the human's words), and writes a missing entry `login` from its state |
| `learn:X>Y` | Y knows every entry X knows; nothing is applied |
| `Y.apply:e` | Y judged the entry `e`: it took the identifier over, held it already, or holds another one and keeps that as a finding |
| `T.gone` | the phone is gone |
| `L.remove` | the human removes the phone on the laptop; the laptop names the phone's newest entry it holds, or says that it holds none |
| `L.recover` | the human says on the laptop that there is no other device any more |

Time is part of the rule. Every step takes two seconds, and the laptop's
clock is 13 seconds ahead (in the run `same-second`: no step takes time,
and the clocks agree). A code lives 60 seconds from the acceptance of its
answer, an attempt is open at the service for 300 seconds, and a device
acts on a request for 280. The library is run at the same times, and a run
the rule does not take is not begun.

`confirm`, `note`, `send` and `S.receive` are four steps, and `redeem` a
fifth: between them lie the cases this bench is about. The identifier
exists and the log does not say so. The laptop knows it and the service has
never seen it. The service accepted it and nobody has a session.

## What travels, and what the laptop checks

One entry `login` per service: the service's DID, the head of the service's
log as the writer held it, the log of the writer's identifier and its key
counter.

The library has no entry point through which a device takes over what a
sister device holds, and the rules of its own slice (`login/state`) are not
reachable through the package. The bench stands in with a narrow adapter
(`login-adopt.ts`). What it checks is the requirement for that entry point:

1. **The service is the one the device verified itself.** The device
   fetches the service's log at the service's own address and verifies it
   (`verifyService`). Out of reach, or answering with a log that is not
   the service's: the entry waits, nothing is judged, and the entries after
   it are applied all the same.
2. **The service's head travels as a hint only.** The head written is the
   one the device verified. The sister's is compared and reported, never
   written: an entry cannot move a head, and cannot lock the device out of
   the service.
3. **The identifier's log verifies**, by the rule a service reads it by
   (`verify`, did:vh). An entry that is the device's own (4) and ahead of
   the device's clock by more than a verifier takes, five minutes, waits:
   the clock is behind, the entry is not wrong. Anyone else's entry from
   the future is refused at once.
4. **Its first entry is the one the device writes itself.** The device
   writes the entry again, as the holder does at a first login: with the
   keys it derives for the verified service from its seed, at the time the
   entry names, in the writing the entry gives it (the holder writes `Z`;
   `+00:00` is taken too). The two are compared member for member. So a sister can
   hand over only what this device would have written in another second,
   and what its holder can sign under.
5. **Only the first state**: one log entry, key counter 0. Anything more is
   `unsupported`, said only once the first entry is the device's own.
6. **An identifier held is never replaced.** Nothing held: the identifier
   is taken over. The same one: nothing is written. Another one: nothing is
   written, and the device keeps the finding.
7. **One commit against the version that was read.** On a conflict the
   state is read again and everything is decided again.

Nothing in an entry makes the adapter throw. A key provider or a store
that fails is no verdict on the entry: the failure is passed on, and the
entry stays open.

## What holds

Each statement names the runs that pin it. They are runs written by hand,
not every order.

L-1. **One account.** A laptop that applied the phone's entry before it
logs in answers under the phone's identifier: the service accepted one
identifier of A, the application keeps one account, and every browser that
redeemed is in it (`laptop-follows`). That holds also when the service has
never seen the phone: the laptop is the first to come with the identifier
the phone wrote (`laptop-first-at-the-service`).

L-2. **Three counts.** The identifiers on the devices, the identifiers the
service accepted and the accounts of the application are counted apart. The
application keeps as many accounts as different identifiers were redeemed.

| Run | on the devices | accepted | accounts |
|---|---|---|---|
| `same-second` | 1 | 1 | 1 |
| `two-identifiers-one-answer` | 2 | 1 | 1 |
| `accepted-not-redeemed` | 1 | 1 | 0 |
| `two-accounts-both-directions` | 2 | 2 | 2 |

Two devices that each write an identifier in the same second write the same
one (`same-second`).

L-3. **The rest: two accounts.** Both devices wrote an identifier before
either applied the other's entry, in different seconds, and both redeemed.
Each device stays in its account. A device that learned and judged the
other's entry shows that there is a second identifier for this service;
both show it only where each learned from the other
(`two-accounts-both-directions`). Nothing is chosen for the person.

L-4. **A hint cannot move a head.** An entry with a head of the service
that is not the service's changes nothing the laptop holds of the service,
and the laptop logs in at the real service afterwards (`false-head-hint`).
A laptop whose state holds such a head refuses the real service
(`service-newer`); the test "why it is never written" puts one there.

L-5. **A break heals, once.** After `confirm` without `note` the device
holds an identifier its log does not name. When it runs again it writes the
entry from its state, which holds all of it; the person starts the login
again, and the device answers under the identifier it kept
(`break-and-restart`). A second restart writes nothing more, two calls at
once write one entry, and a device that took an identifier over writes no
entry of its own. A learned entry that only names the identifier, or the
device itself as its writer, does not stand for the device's own: it may
not carry the log.

L-6. **Loss.** If the phone is lost before the laptop learned its entry,
the laptop holds nothing for the service. After the human removed the
phone, a first login there would write a new identifier and open a second
account: the laptop does that only after the human said that there is no
other device (`lost-before-the-laptop-learned`). The phone's account is out
of reach then: the only copy of its identifier's log went with the phone.
If the laptop learned the entry before, it is in the phone's account, and
no word is asked for (`lost-after-the-laptop-learned`). An answer on its
way arrives also when the phone is gone: the service then holds an
identifier that no device the person has left holds
(`lost-with-the-answer-on-its-way`).

L-7. **The hint.** When the human removes the phone, the laptop names the
phone's newest entry it holds, or says that it holds none. With one entry
of the phone, as in these runs, that is this entry or nothing; which of
several it names is the first cut's.

## What the library needs

- **An entry point "take over a sister device's login"**, with the checks
  above, inside the library: there it is one act of the engine, under the
  rules of the slice (`admit`, `goesOn`), and not a second writer on the
  holder's store as here.
- **A confirmation that can be told "only under an identifier held".** The
  bench asks the state and then calls `confirm`: two steps. Whether a
  confirmation may write a new identifier belongs into the one step that
  writes it.
- **The decision and its entry in one write.** As with a message in the
  first cut: a process that ends between the two leaves a state the log
  does not describe. Here the state holds everything the entry needs, so a
  restart can write it; a device that is lost in between cannot.
- **An entry that is early is not an entry that is wrong**, and a key
  provider that fails is neither. The bench lets both stay open: it
  verifies the log at a clock that is not behind the log's own time and
  asks "too early" apart, of an entry that is the device's own; a failure
  of the provider is passed on. The library's entry point needs the same
  three answers: taken, not taken, not now.

## How it was checked

- The stored traces are the rule's, and the library follows each of the
  eleven step by step. After every step the run reads: each device's store
  (the identifier held), the request it shows, its entries and the open
  ones, its finding; the answers held by the transport; the service's open
  attempts (it serves their request) and the identifiers its verifier
  holds, asked for every identifier a device ever held (an identifier no
  device held would not be seen); the application's accounts and sessions;
  the hint as the device gave it.
- The decision, the answer and the acceptance are three moments of one
  call of the library: the device's store lets the run stand right after
  the commit landed, and the transport holds the answer until the run
  delivers it.
- The adapter, apart from the runs (`tests/own-devices-login-adopt.test.ts`):
  a hint that fails one check (a foreign key at each of the three places,
  and a second update key beside the device's own; a log that does not
  verify; a log with a key change; a key counter above 0; an identifier
  held, the same and another; a conflict between reading and commit; a
  service out of reach, one that answers with another log, a deactivated
  one; a false head; a clock behind, with the device's own entry and with
  another's; a key provider that fails; twenty inputs that are no hint).
  After the take-over the laptop logs in at the service under the
  identifier.
- Time (`tests/own-devices-login.test.ts`): a code redeemed 58 seconds
  after the acceptance and 60 seconds after it, an attempt nobody answers
  until the service closes it, and eleven step lists that are no run.
- Each of twenty-two faults turns a test red: the first entry not compared;
  the sister's head written; an identifier held replaced; a second commit
  for an identifier held already; no first-state check; a conflict taken
  for a write; a deactivated service taken; a service's invalid log judged
  instead of waited for; a log not verified; the entry written again at a
  restart; an entry that only names the identifier counted as the device's
  own; no word asked after a removal; the finding not kept; an entry that
  waits counted as applied; a waiting entry holding up the next; a failing
  key provider taken for a verdict; an early entry taken; any early entry
  left waiting; in the rule, a session for a code that ran out, an attempt
  that stays open, a device that acts on a request at any time; a run that
  begins what the rule refuses.

## What this does not show

- **Every order.** The runs are written by hand. The enumeration, with the
  service changing its key, loss at every place and the browser's states,
  is the next cut. The rule as it is cannot say: two attempts of one device
  at once; a phone removed while it still runs; a break between running
  again and the missing entry; the last 20 seconds of a request, where
  the two clocks decide (`login-rule.ts`, at its head).
- **A key change**, of the service or of the person's identifier. Only an
  identifier in its first state is taken over.
- **Recovery from the words without a device.** The identifier's log is
  nowhere then; the laptop writes a new one. That belongs to the backup.
- **The log of the personal group.** The log here is in memory, unsealed,
  unsigned; `learn` is a step, not a transport. The key check makes an
  entry useless to anyone without the seed; who may write entries is not
  decided here.
- **The other path of a login** (a QR code shown to another device), a
  cancellation, a service that was deactivated while a request was open,
  the bridge and a real service.
- **More than one service, more than two devices.**
- What an operator does with two accounts of one person.
