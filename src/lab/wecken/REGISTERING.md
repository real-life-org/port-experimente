# Waking, flow B1: registering and changing

Flow B1 of the wake model (A asking, `WAKING.md`; B1 registering and
changing, this page; B2 deleting and restarting; C receiving and showing).
A small model, not the library and not a norm: `register.ts` is the rule,
`register-walk.ts` walks every schedule of the setups in
`register-setups.ts` and holds the oracle, `register-traces.ts` writes the
traces under `traces-b1/`. It rests on the decisions in
`rltp/design/push-wecken/modell-wecken-2026-12-19.md` (D1-D11, rules E1-E5,
L1-L3, never N1-N8, promises Z1-Z5) and on what trust-protocol
`binding/README.md` ("Waking, part 2") measured at mediator v0.66.0 and
the gateway at `a29632a`. It is built as A is, unchanged.

## What is modelled

**Actors.** One installation: its push channel (the token `tok`; `chan`,
whether the OS still holds it), its controller `C`, its identities and
their accounts, all at our mediator `M`. The gateway: handles per token,
each with a controller, an allowlist and whether it is gone. The mediator:
one `wake/set` entry per account. The network: orders under way, answers
under way. A foreign controller `F` with handles on our token (setup
`capacity`); its handles allow a foreign mediator `K`.

**The installation keeps apart** what it wants (derived from the world:
notifications allowed, the token, the accounts in use, the identities
alive), what it knows (durable: its handle per identity `mine`, handles to
empty `old`, per target what it sent and what is confirmed `known`, the
orders whose outcome is unknown `open`, the handles a login still owes a
probe `probe`), and what is under way (lost in a restart: prepared orders
`ready`, the order under way per target `fly`, targets that wait for a
reason to try again `wait`). A probe outlives a restart since B2: a gateway
restart, a login, and a restart of the process before the probe went out
left the lost handle unfound (`FORGETTING.md`). A target is a registration (`r:<identity>`), a
handle's allowlist (`g:<handle>`) or an account's entry (`m:<account>`).

**Events.** The world: notifications forbidden or allowed (`forbid`,
`allow`), the channel changes (`rotate`), an account stops being used
(`end`, L2), an identity is deleted with or without network (`del`), a
login (`login`), a restart (`crash`), a delivery step (`post`, Z3). The
services: an order takes effect (`land`) or is rate-limited (`busy`); an
order or an answer is lost (`lose`); an answer comes twice (`dup`); the
gateway sweeps a handle whose TTL has passed (`sweep`); the push service
reports a handle's old token permanently unregistered and the gateway drops
that handle (`unreg`); the foreign controller empties a handle (`foreign`);
the installation hears an answer (`reply`). The installation's
own: `send` (the first prepared order) and `timeout`.

**Effects, not inputs.** Registering, provisioning, setting and clearing
are effects of the rule: after every step it prepares the orders the rule
below asks for (`plan`). Preparing, sending, taking effect and the answer
are separate steps. One order per target is under way at a time. A prepared
order no longer wanted is dropped right before the send (Bauregel 3).

### Confirming by order numbers (Astra 30; also the proposal for the library)

For each allowlist and each account entry (not for registrations, which are
not idempotent):

**State, durable.** `n`, the number of the newest order sent to the target,
counted per target; `v`, its value; `ok`, whether that order is confirmed;
`from`, the lowest number that may still confirm; and the set of orders
sent whose outcome is unknown (`open`, with number and value). They outlive
a restart.

**Rules.**

1. Each order sent gets the next number of its target. The newest order is
   unconfirmed until its answer comes.
2. An answer takes its order out of `open`. It confirms only if it belongs
   to the newest number and that number is not below `from`. The answer to
   an older number never confirms anything.
3. An older order that answers it took effect with another value than the
   newest one may have landed after the newest. Then the target is no
   longer confirmed, and no order sent so far may confirm it (`from` moves
   past the newest). A new order follows.
4. The installation sends a new order when the wanted value differs from
   the value of the newest order: at once, also while an earlier order is
   uncertain (D12, Anton, 20 December 2026). It also sends one when the
   newest order is unconfirmed and nothing is under way, unless the target
   waits. A target waits after its newest order timed out or was
   rate-limited, until the next reason: an answer for the target, a change
   of the wanted value, a login or a restart.
5. A target is confirmed when its newest order is confirmed with the
   wanted value. Older orders still unknown were sent before it, and so
   timed out before it was sent: it has overwritten them once. Once the
   newest order has confirmed the wanted value, they cause no further work
   and stay in `open`, so their late answer is recognised (rule 3). The
   newest order itself, when it timed out unconfirmed, is tried again at
   the next reason (rule 4), a login included.
6. At every login each handle is probed once (E4: the probe is a
   provision). "Unknown handle", the one proof of loss, retires the handle
   and the installation registers anew. The retired handle is kept to be
   emptied, tried again at every login, since an older gateway snapshot can
   bring it back (B2, Astra 34).

**What must never happen.** An older answer confirms; a confirmation
survives an older answer of another value; the newest value differs from
the wanted one with nothing prepared or under way; a lost order makes work
at every later login.

**Its limit (E5, N4), open; a decision is pending (Anton).** An older order
that lands after the newest one, with another value, and whose answer is
lost, leaves the target wrong, and the installation does not know it. No
login repairs it: a login probes handles, not account entries, and order
numbers kept by the installation alone cannot see a write whose answer
never comes. A late clearing can leave an allowed account empty (E1); a
late set can leave an ended account wakeable (L2), or a forbidden one set
at the mediator while the gateway refuses (D3). Closing it needs something
the installation does not have yet: a check of the services' state, a
generation kept by the service, a freshness bound the services enforce, or
a repeated re-assertion. The oracle names such a target from the services'
own record (the write that stands landed after a newer one, differs from
it, and its answer was lost) as an open limit (`limits` in the walk's
outcome), neither kept nor broken; setup `lateLost`, trace
`late-clearing-lost-stays-wrong`.

**What the services check today** (for that decision):
- The mediator (v0.66.0) checks a `wake/set`'s age only with trust-task
  verification `enforce`: a set issued 600 s before was refused with
  `e.p.expired` there, and taken in `warn`, the default and production
  setting (measured, trust-protocol `binding/README.md`, `proof.set.expired`;
  `live-wake-probe.mjs:214`). `wake/set` itself keeps no generation
  (`set.rs`).
- The gateway (`a29632a`) refuses every authenticated `push/*`, including
  `push/provision`, whose `issuedAt` is more than 5 minutes old or more than
  60 s ahead, and keeps a replay record for that window (source
  `src/intake.rs:109-116`, `acceptance_window`, `FreshnessPolicy::consequential`;
  `src/replay.rs`). A provision that re-applies the stored allowlist is
  answered without the replay record (`src/api.rs:451`). Neither keeps a
  generation: within the window, two provisions can still overtake each
  other.

A deletion with network sends every possible deregistration at once and
erases the identity in the same step; it waits for nothing (D7, N8).

## The world, as measured

| What the model does | Evidence |
|---|---|
| Every registration makes a new handle; a token holds 4 live handles across controllers; emptied handles count until swept. | `limit.token` (judged); source `store.rs`; the 4 is a configurable default |
| There is no deletion operation; a sweep drops a handle with an empty list, never provisioned or emptied, once its own TTL has passed. A provisioned handle stays. | `life.sweep` (judged, two sweep periods); the rest from the source (`store.rs:608-615`, the TTL checked per handle) |
| The TTL counts from registration (default 3600 s, sweep every 60 s); here each such handle may go at any moment. | `life.sweep`; time as a distribution |
| A push service answering that a token is permanently unregistered makes the gateway drop the handle it rang, provisioned or not; here a handle on an old token after a channel change. | source `api.rs:604-611`; not measured (the echo sender never answers so) |
| A provision of an unknown handle is `taskFailed` "unknown handle"; a rate limit is `taskFailed` too. | `judgeHeld`; README "the code alone is not enough" |
| The existence probe is a provision and can restore an allowlist. | `restart.*`, B3 |
| A rotated channel leaves the old handle at the gateway. | `chan.rotate` (observed) |
| `wake/set` keeps no generation; the later write wins; one handle per account. | B3b "A late `wake/set` after the clear" (observed) |
| `wakeCapable: true` says nothing about the gateway holding the handle; MG learns no refusal in the production profile (D9). | source `set.rs`; C1, B1 |
| Anyone holding the token can register handles on it (open mode). | `open.foreign` (judged) |

## The bounds

Each setup is walked whole within its bounds (`register-setups.ts`):

| Setup | Part (Astra 28, section 6) | Bounds |
|---|---|---|
| `single` | one account | two toggles of notifications, one sweep, one delivery step |
| `answers` | one account | one loss, one rate limit, one time-out, one login |
| `twoLogins` | one account | one loss, one time-out, two logins; FIFO |
| `doubled` | one account | one doubled answer, one time-out, one login |
| `busyPost` | one account | one rate limit, one login, one restart, one delivery step |
| `restart` | one account | one restart, one sweep |
| `overtaken` | one account | one toggle, two time-outs, one login; orders overtake each other |
| `toggleBack` | one account | two toggles, one time-out; orders overtake each other, answers in any order |
| `lateLost` | one account | two toggles, one time-out, one loss; orders overtake each other (meets the open limit) |
| `crashOvertake` | one account | one toggle, one restart; orders overtake each other |
| `forbidCrash` | one account | one toggle, one time-out, one restart; FIFO |
| `rotateLogin` | one account | one change of channel, one handle's old token unregistered, one login, one delivery step; FIFO |
| `lostClear` | one account | one toggle, one time-out, one loss; FIFO |
| `twoAccounts` | two accounts of one identity | one change of channel, one handle's old token unregistered, one account ends, one toggle; FIFO |
| `endings` | two accounts of one identity | one account ends, one time-out; orders overtake each other, answers in any order |
| `endCrash` | two accounts of one identity | one account ends, one time-out, one restart; FIFO |
| `twoIds` | two identities | one deletion (with or without network), one loss; FIFO |
| `capacity` | capacity | three foreign handles on the token, one emptied by `F`, one sweep, one login; FIFO |
| `joined` | the joining variant | two accounts, one change of channel, one restart, one loss; FIFO |

FIFO: orders take effect in the order sent; otherwise any order may
overtake any other. Answers come back in the order given, except in
`endings`; any may be lost. Time-outs, logins and toggles are bounded per
setup as named; the check of the work to its end lifts the bounds on
time-outs and logins.

## What must hold

**Never**, checked at every transition before equal states are merged:

- a handle of ours allows another mediator than ours (N5);
- an account holds the handle of another identity (D5);
- the channel is given up while another identity uses it (L1);
- the deletion waits (N8), or, with network, leaves a possible
  deregistration unsent: a clearing for every account of the identity and
  an emptying for every live handle of it that allows anything (Z4b);
- an order is sent that the wanted state, derived from the world at that
  moment, does not ask for (E5): a set only of the identity's own handle on
  the current token while it wants waking and the account is in use; a
  clearing only where it does not; a provision for our mediator only of the
  identity's handle on the current token while it wants waking; an emptying
  never of a live handle on the current token of an identity that wants
  waking; a registration only while it does.

**Z3, in every state:** every event of the world, made by the oracle itself
and not taken from the rule, can happen exactly when it can without the
wake path, and leaves the world as it would there; every other event leaves
it as it is. A failed registration never holds a login,
a delivery step or a deletion back.

**The work ends, from every state**, checked twice:

- with the installation's own steps alone (an answer still waiting is
  lost): it must end; endless repetition or a stuck order is reported. And
  then every account entry and allowlist of a living identity that is not
  wanted, where something is or was set, has had a clearing sent last
  (D12: at once, not at a later login);
- with services that reliably succeed (orders in order, no loss): the
  wanted state must hold. A login is given first only while a failure the
  installation cannot see end is owed one: an order or answer lost, a
  time-out whose message is gone, a rate limit or a full token heard. A real
  login with nothing under way settles what is owed; so there is one login
  per failure, never one as a gift (Astra 29, 30). For
  each identity that wants waking: exactly one live handle on the current
  token allowing our mediator, set at every account in use and at no other,
  every other handle of it empty or gone. For each that does not (D3:
  notifications forbidden, derived in part; L2: no account in use): nothing
  set, nothing allowed. Unless the token is full (capacity), or a target
  of the identity was written by an order that landed after a newer one and
  whose answer was lost (E5's limit, from the services' own record).

The oracle shares no code or table with the rule: it has its own word on
who wants waking, which identity a handle belongs to (the model's note on
the handle, `for`), and which events are the world's; it makes the world's
events itself, in the walk and in the Z3 check. From the rule it takes only
`start`, `step`, and `events` for the events of the wake path.

## N4 and E5: what holds and what does not

N4, decided by Anton (20 December 2026): after a confirmed remote
deregistration our service no longer wakes for this identity, unless an
order sent before it, or a service state rolled back, brings the entry
back; such a wake has no effect on the device (N7). B1 checks the first
half as it can be checked: no order sent after the change asks for an entry
(E5, above), and the wanted state holds once the work ends. The trace
`deregistration-overtaken` shows the exception: two orders that timed out
land after the confirmed clearing, and the account can be rung again;
`deregistration-overtaken-repaired` shows the late answers bringing the
clearing back. If the late answers are lost, nothing repairs it: that is the
open limit above. A rolled back gateway is B2's. Wakes handed over before the deregistration are C's.

## Mutations: faulty players

The start mutants of Astra 28 that B1 can show (18 of 20), nine from
Astra 29, three from Astra 30, five from Astra 31 and three against the
confirmation by order numbers (`oldConfirms`, `forgetOpen`, `sameNumber`),
in `mutants.ts` (`MUTANTS_B`); `busyMeansConfirmed` is Astra's narrower
form (a rate-limited provision taken as confirmed). Each is walked in its
setup and must be reported with the words named there
(`tests/wecken-b1.test.ts`), or be named in `WALK_BLIND_B` with the reason;
each must fail an exported trace (a step it cannot take, another step,
another end, or own work still open at the end). Where no named trace
catches one, the export searches the shortest schedule on which it differs
from the rule and writes it as `traces-b1/catches-<mutant>.json`.

Today: 38 mutants. The walk reports 33; `WALK_BLIND_B` names five with the
reason: `skipOldProbe`, `replayLost`, `skipEmptyProbe`, `busyMedCrash`, and,
since B2 made the probe a login owes durable, `busyMeansConfirmed`. In
each the services end the same; a trace shows the order sent or missing.
All 38 fail an exported trace, 26 a named one, 12 only a generated one
(`catches-busyMeansConfirmed`, `catches-busyMedCrash`, `catches-forgetOpen`, `catches-ignoreAfterLoss`, `catches-noFromGateway`, `catches-replayLost`, `catches-skipEmptyProbe`, `catches-skipOldProbe`, `catches-trustTimeout`, `catches-waitAfterBusy`, `catches-waitForProbeAfterRotation`, `catches-waitOtherLogin`).

`guestSet` and `restoreDeviceState` need guest accounts and devices: B2,
`FORGETTING.md`.

**The list is open.** A mutant found later is added to `mutants.ts`; the
export then finds a trace that catches it, or the mutant is named with the
reason it cannot be caught.

## Traces

Each is the shortest schedule the walk finds to a state with the case's
outcome and the installation's own work at rest. Twenty start from a
schedule written by hand and then run on with services that succeed (those
with `by` in `register-traces.ts`: the set-up done, then the change the
case is about, or the exact order of a review's counter-example), because
the order they show leads to the same state as a shorter one, which the
walk keeps. `deregistration-overtaken-repaired` runs on from
`deregistration-overtaken`. `build` replays them all and checks that they
end as they say; where a trace claims an order of events (the overtaking
traces), its condition checks that order too, so another schedule with the
same end does not pass (#244). Every step carries its effect (orders prepared, sent,
dropped before the send; the service's result) and what C gets after it
(`reach`); each trace also names the orders prepared at the start
(`begin`).

- `traces-b1/allowed-again-before-the-old-answer.json`
- `traces-b1/answer-lost-then-login.json`
- `traces-b1/answer-twice.json`
- `traces-b1/answers-reversed-after-overtaking.json`
- `traces-b1/catches-busyMeansConfirmed.json`
- `traces-b1/catches-busyMedCrash.json`
- `traces-b1/catches-forgetOpen.json`
- `traces-b1/catches-ignoreAfterLoss.json`
- `traces-b1/catches-noFromGateway.json`
- `traces-b1/catches-replayLost.json`
- `traces-b1/catches-skipEmptyProbe.json`
- `traces-b1/catches-skipOldProbe.json`
- `traces-b1/catches-trustTimeout.json`
- `traces-b1/catches-waitAfterBusy.json`
- `traces-b1/catches-waitForProbeAfterRotation.json`
- `traces-b1/catches-waitOtherLogin.json`
- `traces-b1/change-interrupted-after-the-first-set.json`
- `traces-b1/change-interrupted-after-the-provision.json`
- `traces-b1/change-interrupted-after-the-registration.json`
- `traces-b1/channel-change.json`
- `traces-b1/deleted-while-the-other-awaits-an-answer.json`
- `traces-b1/deregistration-overtaken-repaired.json`
- `traces-b1/deregistration-overtaken.json`
- `traces-b1/end-restart-before-the-correction.json`
- `traces-b1/fifth-registration-refused.json`
- `traces-b1/first-switch-on.json`
- `traces-b1/forbid-late-set-no-restart.json`
- `traces-b1/forbid-restart-before-the-correction.json`
- `traces-b1/forbidden-and-allowed-before-the-send.json`
- `traces-b1/forbidden-swept-allowed-again.json`
- `traces-b1/handle-swept-before-the-provision.json`
- `traces-b1/identity-deleted-with-network.json`
- `traces-b1/identity-deleted-without-network.json`
- `traces-b1/late-clearing-lost-stays-wrong.json`
- `traces-b1/mail-moves-before-waking-is-set-up.json`
- `traces-b1/notifications-forbidden.json`
- `traces-b1/one-relationship-ends.json`
- `traces-b1/place-freed-by-emptying-and-sweep.json`
- `traces-b1/prepared-orders-dropped-after-the-change.json`
- `traces-b1/rate-limited.json`
- `traces-b1/registration-prepared-before-the-change.json`
- `traces-b1/restart-after-the-registration-was-sent.json`
- `traces-b1/two-accounts-share-one-handle.json`
- `traces-b1/two-identities-two-handles.json`

## What flow B1 hands to C

After every step, per account (`reach` in the traces): the handle the
mediator holds, whether the gateway allows a ring for our mediator, refuses
it, or does not know the handle, and whether the handle's token is the
current one; our live handles no account names (`others`: an old handle
still allowed can be rung by whoever holds it); and how many live handles
of other controllers sit on our token (they can ring us; open mode, `open.foreign`). A possible ring is no
arrival: whether the push service hands it on and the device shows
anything is C's.

## What B1 leaves out

(B2 takes up the first three; `FORGETTING.md`.)

- Deleting beyond one identity of two: the order of deregistrations, a
  deletion inventory retried later, Z4c (the gateway's removal deadline,
  an open promise; `identity-deleted-without-network` shows what stays).
- The gateway's store: restart with or without it, an older snapshot,
  loss found by the probe after a restart (B2).
- Addresses and devices: invitations, guest accounts, the last use of an
  address, reinstalling, restoring, a further or a lost device (B2).
- `wakeCapable: false` deleting an entry when the gateway does not
  resolve; our gateway resolves.
- More than the bounds above; three identities or three accounts; two
  channel changes; orders overtaking each other where FIFO is set.
- The ring, the push service and the device (C).
