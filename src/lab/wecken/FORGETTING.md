# Waking, flow B2: deleting and restarting

Flow B2 of the wake model (A asking, `WAKING.md`; B1 registering and
changing, `REGISTERING.md`; B2 deleting and restarting, this page; C
receiving and showing). A small model, not the library and not a norm. B2
adds no second rule: it extends the rule of B1 (`register.ts`) with what
its setups ask for, walks it with B1's walk and oracle (`register-walk.ts`),
and writes its traces with B1's builder (`register-forget.ts`, under
`traces-b2/`). It rests on the decisions in
`rltp/design/push-wecken/modell-wecken-2026-12-19.md` (D1-D12, N4 and N8
decided) and on trust-protocol `binding/README.md`, "Waking, part 2".
What it changes in B1: `reach` gained the field `deleted` (below), which
B1's deletion traces now carry; the oracle now judges what stays of a
deleted identity, so `twoIds` meets Z4c and `identity-deleted-without-network`
is marked as ending there, and `two-identities-two-handles` no longer ends
in a deletion; the durable probe (below) grows `busyPost`.

## What B2 adds

**The gateway's store.** A setup with `store` gives the gateway a snapshot
on disk (`snap`). Writing it is a step of its own (`save`): it comes later
than the change and can fail, which here means it does not happen. A
gateway restart (`restart`) loads the snapshot: an older state comes back
without warning, and a handle the snapshot does not hold, or a gateway
without a store, loses the handle. The installation does not see a restart
(E4): the next login probes every handle, and "unknown handle" alone proves
the loss; a new handle is registered and set. The lost handle is not
forgotten: an older snapshot can bring it back, allowed (Astra 34). It stays
among the handles to empty, is tried again at every login, and is emptied
at a deletion.

**Addresses.** An invitation is an account of the identity at its
shared-connect DID: it holds the identity's handle until it expires, is
discarded or completes (`end`, L2). A guest account (`guests`) lives at a
foreign mediator `K`: the guest login made it; our handle is never set
there (L3); at the end of its use, or at a deletion with network, it is
removed (`messaging/account/remove/0.1`; source, not measured), the
removal confirmed by order numbers as B1 confirms every target. Whether it
is gone the installation reads from its own record, never from the foreign
mediator: a removal not confirmed is sent again at a deletion (Astra 34).
Relationships and addresses are apart (`rels`): an address ends with its
last relationship (`part`).

**Devices.** `before` puts what an earlier installation or another device
left at the start: the handle `d1` of another controller `D` on token 0,
allowed for our mediator.
- `reinstall`: the same device, reinstalled without deregistering; the
  account still names `d1`; the old token is dead, so the push service may
  report it and the gateway drop `d1`.
- `lost`: restored on a new device, the old one lost; its token lives on,
  so `d1` stays.
- `added`: a further device of the identity, with its own account `b1`
  holding `d1` (one mailbox per device, E1).

Device-bound push data is not in the identity's backup: the installation
starts knowing nothing of `d1`, and takes no account entry as known; it
sets or clears each.

**Deleting.** A deletion with network sends, in the step that erases the
identity, a clearing for every account at our mediator, an emptying for
every handle of the identity, the removal of each guest account, and, when
no other identity is left, gives up the push channel (Z4b, L1; giving up
the channel at the last identity is derived from Z4b and L1, confirmed as
that reading, not decided on its own). The installation makes the attempt;
the OS may fail it (`keep`), and then the channel stays. It waits
for nothing (D7, N8). It sends nothing else: no registration prepared
before. No order among these is required: a cleared account
is not rung, and an emptied handle refuses the ring; each alone ends the
wake. Without network nothing is sent.

## What stays: N4 and Z4c

The oracle says, for every identity deleted, what stays at the services
once the work has ended, and names it, neither kept nor broken:

- **Z4c, an open promise.** Deleted without network, or this very
  deregistration lost on the way (network alone guarantees nothing; an
  earlier loss at the same target does not count): the account entries,
  the allowed handle and the guest account stay. No service removes them
  within a named time (the gateway has no deletion and never sweeps an
  allowed handle; `binding/README.md`, B1).
- **N4's limit (Anton, 20 December 2026).** After the deregistration took
  effect, an entry comes back only through an order sent before it (it
  landed after the clearing) or a gateway state rolled back (a restart
  brought back a list a deregistration had emptied). Each only for its own
  cause and only while it stands: a restart that brought nothing back makes
  no N4 case, and a later write to the handle ends it (Astra 35). An
  emptying answered "unknown handle" emptied nothing: a handle a restart
  brings back after it is what the deletion could not deregister, Z4c
  (Astra 36). Together they make
  a ring possible again (`deregistration-undone-by-rollback-and-late-set`). Nobody is left to repair it. Such a ring has no effect
  on the device: the identity is gone there (N7). C gets that as
  `reach.deleted`.

Anything else that stays is broken: "a deregistration sent at the deletion
does not take effect (Z4b)".

The open limit of B1 (a late write whose answer is lost stays wrong) is
unchanged; Anton decides it, a PR of its own follows.

## The bounds

Each setup is walked whole within its bounds (`register-setups.ts`,
`SETUPS_B2`); FIFO and answers as in B1.

| Setup | Part (Astra 28, section 6) | Bounds | States | Open limits met |
|---|---|---|---|---|
| `order` | order | one deletion, with or without network; orders overtake each other | 758 | N4, Z4c |
| `orderCrash` | order | one change of channel (two handle generations), one deletion, one restart; FIFO | 23 054 | Z4c |
| `lastDelete` | order | two accounts; the last identity deleted, one loss, one dead token reported; FIFO | 1 929 | Z4c |
| `gatewayLost` | gateway | two accounts; one gateway restart without store, one login, one delivery step; FIFO | 1 026 | |
| `gatewayOlder` | gateway | a store; one snapshot written, one restart, one toggle, one login; FIFO | 12 728 | |
| `gatewayDelete` | gateway | a store; one snapshot written, one restart, one deletion; FIFO | 2 770 | N4, Z4c |
| `gatewaySwept` | gateway | a store; one snapshot, one restart, one toggle, one sweep, one login; FIFO (Astra 34) | 113 085 | |
| `twoLost` | gateway | two identities; one gateway restart without store, one login; FIFO (Astra 34) | 3 370 | |
| `rollbackLate` | order, gateway | two identities on one channel; one snapshot, one restart, one deletion; orders overtake each other (Astra 34) | 52 858 | N4, Z4c |
| `invitation` | addresses | an account and an invitation; one end, one time-out, one loss; FIFO | 2 693 | |
| `invitationRotate` | addresses | an account and an invitation; one change of channel, one rate limit, one time-out, one loss; FIFO (Astra 35) | 74 409 | |
| `guest` | addresses | an account and a guest account; one end, one deletion, one loss, one delivery step; FIFO | 19 668 | Z4c |
| `lastUse` | addresses | two addresses, three relationships; two ends of a relationship; FIFO | 282 | |
| `reinstall` | devices | the old installation's handle; one toggle, one dead token reported, one restart; FIFO | 2 152 | |
| `restore` | devices | restored, the old device lost; two accounts; one toggle, one end, one deletion; FIFO | 20 925 | Z4c |
| `added` | devices | a further device with its own account; one change of channel, one toggle; FIFO | 755 | |
| `joinedB2` | the joining variant | an account and a guest account; one gateway restart, one end, one restart, one login; FIFO | 167 631 | |

No problem in any setup. Counts of transitions and states at rest:
`forget-walk.expected.json` (`tests/wecken-b2.test.ts`). Overtaking with
a change of channel and a deletion together (166 083 states without a
time-out, more than the memory with one) is not walked; `orderCrash`
walks the two generations in order, `order` the overtaking.

## What must hold, in addition to B1

**Never**, at every transition:
- our handle is set at a foreign mediator (L3);
- an order of ours names another device's handle or account (D8);
- the last identity is deleted with network and the channel is not given
  up, not even attempted (Z4b);
- a deletion without network sends something (D7); a deletion with network
  sends more than deregistrations (Z4b);
- a deletion with network leaves a possible deregistration unsent,
  now with the guest accounts (Z4b);
- an order is sent that the wanted state does not ask for (E5), now with
  the last use of an address and the removal of a guest account; emptying a
  live handle is allowed where the gateway once answered it "unknown
  handle".

**The work ends, from every state**, as in B1, now also: a guest account
of a living identity no longer used is removed (L3); after a gateway
restart the login it is owed restores the wanted state; and for a deleted
identity nothing stays but what N4 and Z4c name. A login is given only for
the targets whose failure asks for it (a gateway restart: every gateway
target); everything else must hold without it (Astra 34). Each statement
names the targets it is about, so a rate limit on an old handle does not
cover a missing provision of the new one (Astra 35).

**Z3**: giving up the push channel is the wake path's; the gateway's
snapshot and the guest accounts are the services'. The world without the
wake path is the same, and the oracle moves that world itself, with its own
step of the world's events (Astra 34), not with the rule's `step`.

**The push service** reports a token unregistered only in answer to a push
(`api.rs:604-611`), so only for a handle that can be rung: never for an
emptied one.

## Mutations: faulty players

The two start mutants of Astra 28 left for B2, `guestSet` and
`restoreDeviceState` (`waitForDelete` and `eraseBeforeSend` are caught in
B1 already, setup `twoIds`), and one faulty player for each part B2 adds,
in `mutants.ts` (`MUTANTS_B2`):

| Mutant | Fault | Setup | The walk says |
|---|---|---|---|
| `guestSet` | sets our handle at a guest account | `guest` | our handle is set at a foreign mediator (L3) |
| `restoreDeviceState` | takes over the old device's controller, channel and handle | `restore` | an order names another device's handle or account (D8) |
| `keepGuest` | never removes a guest account | `guest` | a guest account stays at the foreign mediator after its last use (L3) |
| `firstUseEnds` | ends an address with its first relationship | `lastUse` | an order is sent that the wanted state does not ask for (E5) |
| `keepChannel` | does not give the channel up when the last identity is deleted with network | `lastDelete` | the last identity is deleted with network and the channel is kept (Z4b) |
| `freshAfterReinstall` | takes the account entries as empty after a reinstall | `reinstall` | a clearing is not sent at once (D12) |
| `timeoutMeansLost` | takes a provision that timed out as a lost handle | `invitation` | a superseded handle stays allowed |
| `guestLeftAtDelete` | leaves the guest account out at a deletion | `guest` | a deletion with network leaves a possible deregistration unsent (Z4b) |
| `probeLostInCrash` | drops the probe a login owes in a restart | `joinedB2` | an identity has 0 handles that can wake it (E1) |
| `forgetLostHandle` | forgets a handle answered "unknown handle" (B2 before Astra 34) | `gatewaySwept` | a handle stays allowed though waking is not wanted (D3) |
| `readGuestService` | reads at the foreign mediator whether the guest account is gone | `guest` | (blind, below) |
| `clearOnlyOwn` | clears at a deletion only the entries it set itself | `restore` | a deletion with network leaves a possible deregistration unsent (Z4b) |
| `dropAllProbesOnUnknown` | drops every owed probe on one "unknown handle" | `twoLost` | (blind, below) |
| `sleepWithGuest` | holds delivery back while a guest removal is under way | `guest` | the wake path holds the world back: post |
| `forgetSecondEnd` | misses the end of a relationship that is not the first of its address | `lastUse` | the world moves otherwise than the oracle reads it: part |
| `flushPendingRegister` | sends a prepared registration at a deletion | `order` | a deletion sends more than deregistrations (Z4b) |
| `deleteOfflineGuest` | sends the guest removal at a deletion without network | `guest` | a deletion without network sends something (D7) |
| `waitForInvitation` | holds every provision back while the invitation's entry is uncertain | `invitationRotate` | an identity has 0 handles that can wake it (E1) |

18 mutants. The walk finds 16; `WALK_BLIND_B2` names two with the reason:
`readGuestService` (the services end the same, since a removal not
confirmed is sent again) and `dropAllProbesOnUnknown` (the dropped probe is
of a handle the gateway still holds as wanted). Each fails an exported
trace: nine a named one, nine a generated one (`catches-*`, among them
`catches-readGuestService`, `catches-dropAllProbesOnUnknown` and
`catches-waitForInvitation`: the traces are what the library replays, so
each of these has its own). The two last are Astra's own forms (Astra 35). The last nine come from Astra 34; `forgetSecondEnd` was
green before the oracle moved the world itself, `waitForInvitation` before
the login given was narrowed to its own targets (seen red against the old
oracle, green there). The list is open.

**What the walk found while building.** A gateway restart, a login, and a
restart of the process before the login's probe went out: the probe was
volatile, the restart dropped it, and the lost handle stayed unfound until
the next login (a login was owed to the gateway restart, and it had come).
The probe a login owes is now durable (`probeLostInCrash` is the old rule;
`gateway-lost-login-then-restart`). This changes B1's rule: `busyPost`
holds 37 428 states now, not 36 264, and B1's `busyMeansConfirmed` (a
rate-limited provision taken as confirmed) is no longer seen by the walk:
the login owed to the rate limit probes the handle; its trace still
catches it (`WALK_BLIND_B`).

## Traces

Each is the shortest schedule the walk finds to a state with the case's
outcome and the installation's own work at rest, or a schedule written by
hand and run on with services that succeed (`by` in `register-forget.ts`),
as in B1; conditions check the order of events they claim.

- `traces-b2/a-further-device.json`
- `traces-b2/catches-clearOnlyOwn.json`
- `traces-b2/catches-deleteOfflineGuest.json`
- `traces-b2/catches-dropAllProbesOnUnknown.json`
- `traces-b2/catches-forgetLostHandle.json`
- `traces-b2/catches-forgetSecondEnd.json`
- `traces-b2/catches-readGuestService.json`
- `traces-b2/catches-sleepWithGuest.json`
- `traces-b2/catches-timeoutMeansLost.json`
- `traces-b2/catches-waitForInvitation.json`
- `traces-b2/channel-give-up-fails.json`
- `traces-b2/deleted-then-restarted.json`
- `traces-b2/deletion-after-the-channel-change.json`
- `traces-b2/deregistration-lost.json`
- `traces-b2/deregistration-undone-by-rollback-and-late-set.json`
- `traces-b2/first-of-two-relationships-ends.json`
- `traces-b2/gateway-lost-login-then-restart.json`
- `traces-b2/gateway-restart-without-store.json`
- `traces-b2/guest-account-never-holds-our-handle.json`
- `traces-b2/guest-account-removed-at-the-deletion.json`
- `traces-b2/guest-account-removed-at-the-end.json`
- `traces-b2/invitation-ends.json`
- `traces-b2/joined-restart-guest-end-and-crash.json`
- `traces-b2/last-identity-deleted-with-network.json`
- `traces-b2/last-identity-deleted-without-network.json`
- `traces-b2/last-relationship-ends.json`
- `traces-b2/older-snapshot-after-the-deletion.json`
- `traces-b2/older-snapshot-loaded.json`
- `traces-b2/reinstalled-old-token-dropped.json`
- `traces-b2/reinstalled-with-notifications-forbidden.json`
- `traces-b2/reinstalled.json`
- `traces-b2/restored-on-a-new-device.json`
- `traces-b2/snapshot-never-written.json`

## What flow B2 hands to C

As B1, after every step (`reach`), and in addition `deleted`: the
identities deleted on this device. A ring for one of their accounts, if the
mediator and the gateway still allow it (N4's limit, Z4c), reaches a device
where that identity is gone; it has no effect there (N7). An old device's
handle (`d1`) is not ours: it is in `rest.gw`, not in `reach.others`. A
gateway that lost a handle answers a ring for it "unknown handle"; the
mediator does not learn it in the production profile (D9).

## What B2 leaves out

- Left out on purpose: whether a deletion on one device deletes the
  identity on every device. That belongs to the multi-device strand. Here a
  deletion deregisters this device's accounts, handles and channel only;
  what another device does is its own (D8).
- Keyring's mediator (L3: its own case); a guest account's lifetime at the
  foreign mediator (not measured).
- Orders of an uninstalled installation still under way after the
  reinstall.
- The mediator's own store rolling back; only the gateway's is modelled.
- `wakeCapable: false` deleting an entry when the gateway does not resolve.
- More than the bounds above.
- The ring, the push service and the device (C).
