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
empty `old`, the confirmed value per target `conf`, orders that timed out
`loose`), and what is under way (lost in a restart: prepared orders
`ready`, the order under way per target `fly`, parked values `park`,
targets to assert again `redo`). A target is a registration (`r:<identity>`),
a handle's allowlist (`g:<handle>`) or an account's entry (`m:<account>`).

**Events.** The world: notifications forbidden or allowed (`forbid`,
`allow`), the channel changes (`rotate`), an account stops being used
(`end`, L2), an identity is deleted with or without network (`del`), a
login (`login`), a restart (`crash`), a delivery step (`post`, Z3). The
services: an order takes effect (`land`) or is rate-limited (`busy`); an
order or an answer is lost (`lose`); an answer comes twice (`dup`); the
gateway sweeps (`sweep`); the foreign controller empties a handle
(`foreign`); the installation hears an answer (`reply`). The installation's
own: `send` (the first prepared order) and `timeout`.

**Effects, not inputs.** Registering, provisioning, setting and clearing
are effects of the rule: after every step it prepares an order for each
target whose known value is not the wanted one, or that is to be asserted
again, unless one is under way, prepared, or parked with that value
(`plan`). Preparing, sending, taking effect and the answer are separate
steps. One order per target is under way at a time. A prepared order no
longer wanted is dropped right before the send (Bauregel 3). Only the
answer to the order under way confirms; a late answer (an order that timed
out) confirms only what is still wanted with nothing under way, and
otherwise asks for the wanted value again. A timed-out order is parked
until the next login; at every login what is uncertain is asserted again
and every handle probed (E4: the probe is a provision). "Unknown handle"
is the only proof of loss; the installation then registers anew. A
deletion with network sends every possible deregistration at once and
erases the identity in the same step; it waits for nothing (D7, N8).

## The world, as measured

| What the model does | Evidence |
|---|---|
| Every registration makes a new handle; a token holds 4 live handles across controllers; emptied handles count until swept. | `limit.token` (judged); source `store.rs`; the 4 is a configurable default |
| A handle is never deleted; a sweep drops handles with an empty list, never provisioned or emptied. A provisioned handle stays. | `life.sweep` (judged, two sweep periods); the rest from the source (`store.rs` `sweep_unprovisioned`) |
| The TTL counts from registration (default 3600 s, sweep every 60 s); here a sweep may come at any moment. | `life.sweep`; time as a distribution |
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
| `answers` | one account | one loss, one doubled answer, one rate limit, one time-out, one login |
| `restart` | one account | one restart, one sweep |
| `overtaken` | one account | one toggle, two time-outs, one login; orders overtake each other |
| `twoAccounts` | two accounts of one identity | one change of channel, one account ends, one toggle; FIFO |
| `twoIds` | two identities | one deletion (with or without network), one loss; FIFO |
| `capacity` | capacity | three foreign handles on the token, one emptied by `F`, one sweep, one login; FIFO |
| `joined` | the joining variant | two accounts, one change of channel, one restart, one loss; FIFO |

FIFO: orders take effect in the order sent; otherwise any order may
overtake any other. Answers always come back in the order given; any may
be lost. Time-outs, logins and toggles are bounded per setup as named; the
check of the work to its end lifts these bounds.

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
  identity's handle on the current token while it wants waking; a
  registration only while it does.

**Z3, in every state:** every event of the world can happen exactly when it
can without the wake path, and leaves the world as it would there; every
other event leaves it as it is. A failed registration never holds a login,
a delivery step or a deletion back.

**The work ends, from every state**, checked twice:

- with the installation's own steps alone (an answer still waiting is
  lost): it must end; endless repetition or a stuck order is reported;
- with services that reliably succeed (orders in order, no loss), then a
  sweep and a login, and the same again: the wanted state must hold. For
  each identity that wants waking: exactly one live handle on the current
  token allowing our mediator, set at every account in use and at no other,
  every other handle of it empty or gone. For each that does not (D3:
  notifications forbidden, derived in part; L2: no account in use): nothing
  set, nothing allowed. Unless the token is full (capacity).

The oracle shares no code or table with the rule: it has its own word on
who wants waking, which identity a handle belongs to (the model's note on
the handle, `for`), and which events are the world's. From the rule it
takes only `start`, `step` and `events`.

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
clearing back. `set-under-way-when-forbidden` shows the same before any
clearing. If the late answers are lost, the next login repairs it. A rolled
back gateway is B2's. Wakes handed over before the deregistration are C's.

## Mutations: faulty players

The start mutants of Astra 28 that B1 can show, in `mutants.ts`
(`MUTANTS_B`): 18 of 20. Each is walked in its setup and must be reported
with the words named there (`tests/wecken-b1.test.ts`); each must fail an
exported trace (a step it cannot take, another step, another end, or own
work still open at the end). Where no named trace catches one, the export
searches the shortest schedule on which it differs from the rule and writes
it as `traces-b1/catches-<mutant>.json`.

Today: 18 mutants, the walk reports all 18 (`WALK_BLIND_B` is empty); all
18 fail an exported trace, 17 a named one, one only a generated one
(`catches-staleSet`).

For B2: `guestSet` (a guest login sets our handle at a foreign mediator)
and `restoreDeviceState` (a restored identity takes over the old device's
controller, channel and handle) need guest accounts and devices.

**The list is open.** A mutant found later is added to `mutants.ts`; the
export then finds a trace that catches it, or the mutant is named with the
reason it cannot be caught.

## Traces

Each is the shortest schedule the walk finds to a state with the case's
outcome and the installation's own work at rest. Ten start from a schedule
written by hand and then run on with services that succeed: the set-up
done, then one change (`notifications-forbidden`, `one-relationship-ends`,
`channel-change`, `identity-deleted-with-network`,
`identity-deleted-without-network`, `place-freed-by-emptying-and-sweep`,
`forbidden-swept-allowed-again`, the three `change-interrupted-*`), because
the order they show leads to the same state as a shorter one, which the
walk keeps. `deregistration-overtaken-repaired` runs on from
`deregistration-overtaken`. `build` replays them all and checks that they
end as they say. Every step carries its effect (orders prepared, sent,
dropped before the send; the service's result) and what C gets after it
(`reach`); each trace also names the orders prepared at the start
(`begin`).

- `traces-b1/answer-lost-then-login.json`
- `traces-b1/answer-twice.json`
- `traces-b1/catches-staleSet.json`
- `traces-b1/change-interrupted-after-the-first-set.json`
- `traces-b1/change-interrupted-after-the-provision.json`
- `traces-b1/change-interrupted-after-the-registration.json`
- `traces-b1/channel-change.json`
- `traces-b1/deleted-while-the-other-awaits-an-answer.json`
- `traces-b1/deregistration-overtaken-repaired.json`
- `traces-b1/deregistration-overtaken.json`
- `traces-b1/fifth-registration-refused.json`
- `traces-b1/first-switch-on.json`
- `traces-b1/forbidden-swept-allowed-again.json`
- `traces-b1/handle-swept-before-the-provision.json`
- `traces-b1/identity-deleted-with-network.json`
- `traces-b1/identity-deleted-without-network.json`
- `traces-b1/mail-moves-before-waking-is-set-up.json`
- `traces-b1/notifications-forbidden.json`
- `traces-b1/one-relationship-ends.json`
- `traces-b1/place-freed-by-emptying-and-sweep.json`
- `traces-b1/rate-limited.json`
- `traces-b1/restart-after-the-registration-was-sent.json`
- `traces-b1/set-under-way-when-forbidden.json`
- `traces-b1/two-accounts-share-one-handle.json`
- `traces-b1/two-identities-two-handles.json`

## What flow B1 hands to C

After every step, per account (`reach` in the traces): the handle the
mediator holds, whether the gateway allows a ring for our mediator, refuses
it, or does not know the handle, and whether the handle's token is the
current one; and how many live handles of other controllers sit on our
token (they can ring us; open mode, `open.foreign`). A possible ring is no
arrival: whether the push service hands it on and the device shows
anything is C's.

## What B1 leaves out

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
