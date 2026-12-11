# A login made on the phone, used on the laptop

Status: a test bench, not a specification. The rule is a small model
(`login-rule.ts`): a state is plain data, and one function gives the effect
of a step and what came of it. Twenty-nine runs are recorded as data
(`traces-login/`). The rule is enumerated within bounds
(`tests/own-devices-login-rule.test.ts`), and the published library
(`@real-life/trust-protocol` 0.42.0: the real holder, its login service)
follows the recorded runs and runs chosen at random, step by step and
outcome by outcome (`login-run.ts`, `tests/own-devices-login.test.ts`).
Nothing here is in the library or in an application.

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

An attempt is a thing of its own, from its start to the session: `T.a1` is
the phone's first, `T.a2` its second, begun while the first is under way or
after it. Every step of an attempt names it, and the run holds link,
request, answer, reply and way back per attempt. A browser has a session or
none, whatever its attempts do.

A step can be taken as soon as it can be done, not only where it succeeds.
What came of it is its outcome, and the outcome is compared with the
library's like everything else.

| Step | Effect | Outcomes |
|---|---|---|
| `S.start:X.a` | the service made the attempt for the browser on X, signed under its head, and the browser has the link | `started` |
| `S.rotate` | the service changed its key: its log has one entry more, its head is the next | |
| `X.open:a` | X read the link and checked the signed request and the service's log | `shown`, `request-unavailable` (the service closed the attempt), `request-invalid` (signed under a head that is not the service's any more) |
| `X.confirm:a` | X's decision stands in its store: at a first login the identifier it wrote, else the one it holds; with it the head of the service the request was checked under. Nothing is sent | `decided`, `outside-window`, `recover-first` (nothing written, the request stays shown), `service-newer` (X holds a later head of the service than the request's) |
| `X.send:a` | X's answer is on its way | `sent`, `not-sent` (the request ran out since the decision) |
| `S.receive:X.a` | the answer arrived at the service. No session yet | `accepted`, `refused` (the attempt is not open any more) |
| `X.back:a` | X has the service's reply and gave the browser its way back | `code`, `nothing` |
| `X.redeem:a` | the browser on X came back with the code: the application puts the identifier to an account and gives a session | `session`, `nothing` (the code ran out) |
| `X.note` | the entry `login` stands in X's log, for an identifier X holds and no entry carries that X wrote or applied | `written` |
| `X.stop` | X's process ended: what the wallet showed is gone, a decision is never answered, a reply finds nobody | |
| `X.restart` | X's process runs again, with a new holder over its store and the device from what it keeps. Nothing else | |
| `learn:X>Y` | Y knows every entry X knows; nothing is applied | |
| `Y.apply:e` | Y judged the entry `e` | `adopted` (with the head of the service as Y verified it now), `same`, `other` (Y holds another identifier and keeps that as a finding); the last two write no head |
| `time` | 61 seconds pass (150 in the enumeration) | |
| `T.gone` | the phone is gone, with its browser. An answer on its way still arrives | |
| `L.remove` | the human removes the phone on the laptop; the laptop names the phone's newest entry it holds, or says that it holds none. The phone may still run: both go on learning, applying and sending | |
| `L.recover` | the human says on the laptop that there is no other device any more | |

**Time** passes in the step `time` and nowhere else. With 61 seconds, the
rule is exact against the library's limits on every clock (the laptop's is
13 seconds ahead; in runs marked `same` the clocks agree): a code lives 60
seconds from the acceptance, so one `time` ends it; an attempt is open for
300 seconds, so it is open after four `time` (244 seconds, 257 on the
laptop) and closed after five (305); a token lives 300 seconds from the
decision and never ends before its attempt. The enumeration takes 150
seconds: open after one `time` (150 and 163), closed after two (300). The
events are the same; what 150 seconds do not reach is two codes running out
one after the other within the life of one attempt. Two passes run with 61.

**The head of the service** is counted: 1 at first, 2 after a change of
its key. A device holds a head together with its identifier. Three heads
are observed apart: the service's (its log), each device's (its store), and
for every request the service serves the key that signed it. A device's
head is seen as its number only where the entry it holds at that height is
the one the service's log has there.

**Boundaries of the rule.** The service's start and the link in the browser
are one step. The wallet's holder begins one act at a time: between a
decision in the store and its answer leaving it opens no link and decides
nothing else (the library does not return from such an act while the commit
stands). What does not begin there goes on: the reply of an earlier answer
comes back, an entry is judged, the entry `login` is written. The browser
is not the wallet: it starts attempts and redeems codes also while the
wallet's process does not run. A link is opened once, unless the process
ended while its request was shown; a link opened again after its request
was decided is answered `request-decided` by the library and is no step
here. A code is redeemed once.

`confirm`, `note`, `send`, `S.receive` and `back` are five steps, and
`redeem` a sixth: between them lie the cases this bench is about. The
identifier exists and the log does not say so. The laptop knows it and the
service has never seen it. The service accepted it and nobody has a session.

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

Each statement is checked in every state the enumeration reaches and at
every step between two states (`tests/own-devices-login-rule.test.ts`), and
names the recorded runs that show it. The enumeration has bounds; they are
under "How it was checked".

L-1. **One account.** A laptop that took the phone's identifier over from
its entry before it logs in answers under that identifier, and where both
browsers redeemed: the service accepted one
identifier of A, the application keeps one account, and every browser that
redeemed is in it (`laptop-follows`). That holds also when the service has
never seen the phone: the laptop is the first to come with the identifier
the phone wrote (`laptop-first-at-the-service`). In every state: an
identifier a device holds is never replaced, and a device comes to one only
by its own decision or by taking a sister's over.

L-2. **Three counts.** The identifiers on the devices, the identifiers the
service accepted and the accounts of the application are counted apart. A
session lies in the account of the identifier its device holds; an account
is an identifier the service accepted; an accepted identifier is one a
device holds. Each count grows by its own step only: accepted by an answer
the service took, accounts and sessions by a code that held. What the
service accepted is observed per attempt: the identifier it wrote for that
attempt. The application keeps a session also of a browser that is gone
with its phone: the sessions it keeps and the browsers that are there are
observed apart.

| Run | on the devices | accepted | accounts |
|---|---|---|---|
| `same-second` | 1 | 1 | 1 |
| `two-identifiers-one-answer` | 2 | 1 | 1 |
| `accepted-not-redeemed` | 1 | 1 | 0 |
| `answer-after-the-attempt-closed`, `decided-not-sent` | 1 | 0 | 0 |
| `two-accounts-both-directions` | 2 | 2 | 2 |

Two devices that each write an identifier in the same second write the same
one (`same-second`).

L-3. **The rest: two accounts.** Two identifiers exist only where each
device wrote its own, and two accounts only where there are two
identifiers. Each device stays in its account. A device that judged the
other's entry and holds another identifier shows that there is a second
one; where a run rests with the phone still there, both show it
(`two-accounts-both-directions`). Nothing is chosen for the person.

The enumeration names one way into this rest that no run by hand had: **a
laptop that knows the phone's entry and has not judged it yet writes its
own identifier when the human confirms a login**, a second one unless it
writes in the phone's very second. Learning and applying are two steps, and
the confirmation does not look at what is open
(`judged-while-the-decision-stands`). See "What the library needs".

L-4. **A hint cannot move a head.** An entry with a head of the service
that is not the service's changes nothing the laptop holds of the service,
and the laptop logs in at the real service afterwards (`false-head-hint`).
A laptop whose state holds such a head refuses the real service
(`service-newer`); the test "why it is never written" puts one there.

L-5. **A break heals, once.** After `confirm` without `note` the device
holds an identifier its log does not name. When it runs again, the entry is
written from its state, which holds all of it, also when the process ends a
second time before that (`break-and-restart`, `break-twice`). A device
writes at most one entry, for the identifier it holds, and only where no
entry it wrote or took carries that identifier. A second restart writes
nothing more, two calls at once write one entry, and a device that took an
identifier over writes no entry of its own; nor does a device that found
its own identifier in a sister's entry, written in the same second
(`same-second-after-a-break`). A learned entry that only names
the identifier, or the device itself as its writer, does not stand for the
device's own: it may not carry the log.

L-6. **Loss and removal.** After the human removed the phone on the laptop,
a first login there would write a new identifier and open a second account:
(a second one where the phone's identifier was redeemed before, and the
laptop's is redeemed too): the laptop does that only after the human said
that there is no other device. Until then the confirmation changes nothing, and the request stays
shown (`lost-before-the-laptop-learned`). The word is asked for the
laptop's own first identifier only: a laptop that holds the phone's
identifier, or learns its entry after the removal, logs in under it and no
word is asked (`lost-after-the-laptop-learned`, `removed-while-it-runs`).
Removing locks nothing: while the phone runs, both go on learning, applying
and sending. An answer on its way arrives also when the phone is gone: the
service then holds an identifier that no device the person has left holds
(`lost-with-the-answer-on-its-way`).

L-7. **The hint.** When the human removes the phone, the laptop names the
phone's newest entry it holds at that moment, or says that it holds none,
also while the phone runs; nothing changes the hint afterwards. With one
entry of the phone, as here, that is this entry or nothing; which of
several it names is the first cut's.

L-8. **A step that fails gives nothing.** A link opened after the attempt
closed, a confirmation outside the window (the request is gone then) or
before the human's word (the request stays shown), an
answer that did not leave, an answer the service refused, a reply with no
way back, a code that ran out: none writes an identifier, none is accepted,
none opens an account (`opened-too-late`, `decided-not-sent`,
`answer-after-the-attempt-closed`, `accepted-not-redeemed`).

L-9. **An attempt is its own.** A second attempt of the same browser
changes nothing about the first: the answer for the first arrives after the
second began, its code gives the session, and that session stays when the
second attempt's code runs out (`two-attempts-at-once`). The reply for the
first comes back also while the decision of the second stands unsent
(`first-code-while-the-second-decision-stands`), and its code still gives
the session after the process ended with the second decision unanswered
(`stop-with-two-attempts`). A code gives a login once, to its attempt under
its binding.

L-10. **The key change of the service locks no device out.** Every request
signed under the service's head of now, in its time, on a device that is
there, whose wallet runs and is not between a decision and its answer, can
be opened and is shown, and shown it can be confirmed and is decided,
whether the device holds nothing, the earlier head or the later one (apart:
the laptop that waits for the human's word, L-6). After the change a device with its own
identifier and a device that took one over both come to a session by a
request signed after it, in the same account (`key-change-then-login`,
`key-change-then-laptop-follows`). This is said of steps that follow one
another and of the times the rule keeps: a change that falls between the
two fetches of one open, and the last seconds of a request (290 seconds
after its start the phone opens it, the laptop, 13 seconds ahead, answers
`request-invalid`), are tests beside the rule, not states of it. A device holds
a head exactly where it holds an identifier, never one past the service's,
and no head it holds falls. A head is written by two steps only: a decision
writes the head the request was checked under, a take-over the head the
device verified itself at that moment, which may be later than the phone's
(the entry's head stays a hint). `same` and `other` write none.

What the change costs is a request from before it. Signed before and not
yet opened, it does not open any more, though the service still serves it
(`signed-before-the-key-change`). Opened before, it can still be confirmed,
under the earlier head, and the service accepts the answer, as it accepts
an answer that was on its way (`opened-before-confirmed-after`,
`answer-across-the-key-change`); unless the device came to the later head
meanwhile, by another login or by taking the phone's identifier over: then
the request is refused as older than what the device holds, nothing is
written, and the person starts again (`later-head-meanwhile`,
`taken-over-while-a-request-is-shown`,
`two-earlier-requests-and-a-take-over`). In the rule the two refusals come
of a request from before the change and of nothing else. A code that came
of a request from before the change still gives its session after it.

### Where a run rests

A run rests where nothing follows by itself: what is left is chosen (a new
attempt, a process ending, the phone going, the human's words), or changes
nothing. From every state a run can come to rest. At rest, on every device
that is there, the process runs, the identifier is noted and every entry is
judged; and every attempt is over, with one exception: a request on the
laptop that waits for the human's word after the phone was removed stays
shown. Three things are said apart for each of the 46,982 states at rest.

**Who can use the phone's identifier.** The laptop holds it, or holds
another one (each device wrote its own), or holds none. It holds none only
where the phone went first: before its entry was written, or before the
laptop learned it. With the phone still there and holding an identifier,
the laptop always holds one.

**Which accounts there are.** None, one or two; two only with two
identifiers.

**Which browser has a session.** For each browser, one of four. It is gone
with its phone; the application may still keep its session then, and
nobody can use it. It is in the account of the identifier its device holds.
Its device holds an identifier and it has no session: it never tried, or
its attempts ended without one (the request ran out, the answer did not
leave or was refused, the process ended, the code ran out). Its device
holds nothing. The second and third hold for the phone as for the laptop: a
phone that is there, holds its identifier and has no session is at rest
too. A browser that is there can start another attempt.

## What the library needs

- **An entry point "take over a sister device's login"**, with the checks
  above, inside the library: there it is one act of the engine, under the
  rules of the slice (`admit`, `goesOn`), and not a second writer on the
  holder's store as here.
- **A confirmation that can be told "only under an identifier held".** The
  bench asks the state and then calls `confirm`: two steps. Whether a
  confirmation may write a new identifier belongs into the one step that
  writes it.
- **A first identifier that does not pass over an entry the device knows.**
  In the bench, learning an entry and applying it are two steps, and a
  confirmation between them writes the laptop's own identifier beside the
  phone's entry (L-3). In the library, the write of a first identifier has
  to ask again, in that write, whether a usable entry `login` for this
  service is known and not taken; fetching the service's log and checking
  keys need not happen inside the commit. An entry that cannot be judged
  yet (the service out of reach) needs an outcome of its own: neither
  "write a new identifier" nor "refuse".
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

- **The enumeration.** Thirteen passes over the rule, each visiting every
  state within its bounds once; every pass learns in both directions. A
  `time` is 150 seconds unless said.

  | Pass | attempts T/L | process ends T/L | states | at rest |
  |---|---|---|---|---|
  | one attempt and one end of the process each | 1/1 | 1/1 | 537,947 | 6,016 |
  | the same, with clocks that agree | 1/1 | 1/1 | 822,564 | 8,896 |
  | a time of 61 seconds | 1/1 | 0/0 | 153,568 | 1,504 |
  | two attempts of the phone | 2/1 | 0/0 | 1,025,890 | 4,854 |
  | two attempts of the laptop | 1/2 | 0/0 | 1,319,940 | 4,840 |
  | the phone's process ends twice | 1/1 | 2/0 | 285,700 | 4,512 |
  | the laptop's process ends twice | 1/1 | 0/2 | 336,286 | 4,512 |
  | the phone alone: two attempts, its process ends twice | 2/0 | 2/0 | 26,859 | 534 |
  | the phone alone: three attempts, 61 seconds | 3/0 | 0/0 | 223,042 | 424 |
  | key change: one attempt each | 1/1 | 0/0 | 307,554 | 7,104 |
  | key change: the phone alone, three attempts | 3/0 | 0/0 | 382,643 | 1,718 |
  | key change: two attempts of the laptop, the phone stays | 1/2 | 0/0 | 1,213,653 | 932 |
  | key change: one end of the process each, the phone stays | 1/1 | 1/1 | 449,038 | 1,136 |

  7.1 million states. Every outcome of every step occurs. About three and a
  half minutes on an idle machine. In the last four the service changes its
  key once; "the phone stays": it is neither lost nor removed (in the rule
  the two devices then differ in their names only, so two attempts of the
  phone would be the same pass; in the library the laptop's clock is still
  13 seconds ahead, which the rule's times keep clear of).
- **The library follows the recorded runs**, all twenty-nine, step by step.
  After every step the run says what came of it, as the library answered,
  and reads: each device's store (the identifier held), the requests it
  shows and the codes its browser holds, its entries and the open ones, its
  finding; the answers held by the transport, each named by the attempt
  the thing itself belongs to and the place it lies in (`a2: a1` where
  they differ; an entry with the identifier its log carries); the attempts whose request
  the service serves; for every attempt, the identifier the service
  accepted for it, read after every step from what the service wrote into
  its own store for that attempt (not from the answer sent to it, and not
  from what its verifier holds: that keeps a log also where the token was
  refused); the application's accounts and sessions, from what the service
  handed out; for each browser that is there, the account it is in; the
  hint. What the run keeps itself is
  the transport: an answer held, a reply held, a process or a phone that
  takes nothing any more. A process that ended is the bench's: the old
  holder is left standing and never used again.
- **The library follows 200 runs chosen at random** from the rule's steps
  (a fixed sequence; `OWN_DEVICES_RUNS` sets another number), with wider
  bounds than any pass: three attempts and two ends of the process per
  device, two key changes of the service, up to 70 steps, with 61 and with 150 seconds, with the laptop's
  clock ahead and with clocks that agree. They reach every outcome that is
  not a success.
- The decision, the answer, the acceptance and the way back are four
  moments of one call of the library: the device's store lets the run stand
  right after the commit landed, the transport holds the answer until the
  run delivers it, and the run holds the service's reply until the device
  takes it. The clock moves in `time` only.
- Time (`tests/own-devices-login.test.ts`): a code redeemed after 31
  further steps and after one `time` more; an attempt nobody answers, with
  61 and with 150 seconds; the last `time` an attempt is open in, on the
  laptop's clock, and each of the four steps one `time` later; twenty-six
  step lists that are no run (the run refuses them before it begins); a
  code under another attempt, under another binding, and a second time; a
  device asked three times for an entry it does not owe; a service that
  keeps another identifier at the third of three attempts (the observation
  stands in for it); what is seen before and after the phone went.
- **What crosses a border, at every step.** The rule says for each step
  what crosses which border, in its order (`crosses`): the link the holder
  is given and the request it is given to confirm; the request the human
  chose, also where the device then waits for a word; the entry a device
  hands to the take-over, and the sister it is told to remove; what a
  device asks the service for and is given (its log with its head, a
  request); the answer it posts, and where to; what the service is handed
  and hands back at a start, an answer, a code and a key change, with the
  attempt it marked as handed out; the reply a device takes, and which
  answer the service gave it to. The run notes the same where it happens:
  at the holder's own entry, in the transport, at the service's entry (from
  the arguments and the result of that very call, not from what the run
  meant to hand over) and from the device's own lists. It names every
  thing by the attempt it belongs to, found from the thing. The two lists
  are compared at every step of every run. Thirty-two faults of this kind
  (a thing of another attempt, a call made twice, a call left out) are one
  test: each differs first at the step that makes it, also where the
  outcome and everything seen afterwards are the same, and each with the
  words the run says of it there. They stand for a faulty
  service, a faulty caller of the service, a faulty device and a faulty
  transport, at the start, the open (also after a restart), the
  confirmation, the answer, the reply, the code, the entries and the key
  change (`tests/own-devices-login-swaps.ts`). What is shown is those
  thirty-two; for other faults of the kind the comparison is the same and
  nothing more is claimed. What it does not reach: what the library does
  inside a call; a hint changed while an entry is learned, where the
  identifier stays the same (the entry is seen with its identifier, not
  with its whole hint); the log a device is given is counted, its entries
  are not compared (the head a device then holds is, see above); what the
  human chose, what went to the take-over and who was removed are read
  from lists the bench's own device keeps. The order
  and number of the two fetches at an open, and the one at a take-over,
  are the library's of 0.42.0: another implementation that asks otherwise
  changes those lines of `crosses`, not the rule.
- The key change, asked of the holder and the service without the rule
  (the random runs take only steps the rule allows, so a lock too wide in
  the rule would not show there): a request signed before the change, on
  a device that holds nothing and on one that holds the earlier head; a
  request opened before and confirmed after; a device that came to the
  later head by a login and by a take-over; `same` and `other` after the
  change; a change between the two fetches of one open (the earlier
  request opens; where the laptop took the later head over in between, the
  open itself answers `service-newer`); a head of the right height that is
  not the service's entry.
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
- Faults built in, one at a time, each turning a test red. In the rule:
  an identifier held replaced; a session for a code that ran out; no word
  asked after a removal; a hint that names nothing; an answer accepted
  after the attempt closed; the finding not kept; a decision answered after
  the process ended; the same identifier across a `time`; a session and no
  account; an answer sent after the request ran out; a link opened after
  the attempt closed; a reply taken after the process ended; a phone that
  acts after it is gone; an attempt open one `time` longer. In the run: the
  clock moving in every step; an outcome not read; the newest attempt
  redeemed with any code of its browser; what was shown surviving the end
  of the process; the service's store not watched. In the rule again: the
  reply held back, or an entry not judged, while a decision stands; two
  identifiers written in one second. In the device: the request gone after `recover-first`.
  And the rule letting the wallet act between a decision and its answer:
  the library does not return from that act while the commit stands, and
  the random runs do not end. Around the key change: a request signed before it
  opening; a request turned down not served any more; an earlier request
  confirmed under a later head held; the window asked before the head; a
  decision writing the head of now; a take-over writing the first head;
  `same` writing a head; in the run, the signing key or the device's head
  not read. The faults of the first writing of this page
  (the take-over and its checks) are held by the adapter's tests as before.

## What this does not show

- **Past the bounds.** With a key change: a phone that is lost or removed
  beside two attempts or a process that ends (those passes keep the phone).
  Two attempts on both devices at once, a third
  attempt beside a laptop that logs in, a process that ends twice on both
  devices: the random runs go there, the enumeration does not. With 150
  seconds, two codes running out one after the other within the life of
  one attempt; the pass of the phone alone with 61 seconds has that, the
  passes with two devices do not. The last seconds of a request between
  two `time`, where the two clocks decide. A clock that runs backwards.
- **A key change of the person's identifier.** Only an identifier in its
  first state is taken over. The service changes its key once in the
  enumeration and up to twice in the random runs; a service that is
  deactivated, or whose log a device cannot reach, is not a step.
- **What the holder cannot begin at once.** The rule lets the wallet's
  holder open no link and decide nothing else between a decision and its
  answer; the bench stands there on purpose, the library passes through.
- **A cancellation**, a link opened twice, a code redeemed twice as steps
  of the rule (the last is a test beside it).
- **Recovery from the words without a device.** The identifier's log is
  nowhere then; the laptop writes a new one. That belongs to the backup.
- **The log of the personal group.** The log here is in memory, unsealed,
  unsigned; `learn` is a step, not a transport. The key check makes an
  entry useless to anyone without the seed; who may write entries is not
  decided here.
- **The other path of a login** (a QR code shown to another device), a
  service that was deactivated while a request was open, the bridge and a
  real service.
- **More than one service, more than two devices.**
- What an operator does with two accounts of one person.
