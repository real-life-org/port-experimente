# A person in many logs: the device that manages is lost

`MANY.md` removes a device with the control key of every log, which the device that manages holds. This bench asks
what happens when that device is the one that is gone: lost and silent, lost and in other hands, or gone with all
the others. The measure is that nobody has to be met again.

Files: `recover.ts` (the recovery, and what a lost device in other hands tries), `side.ts` (the rule set, one level
added), `many.ts` (the person; her directory now lists her logs), `log-foundation/rules.ts` (one rule added).
Tests: `tests/log-recover.test.ts` (24 per way, 3 on the rule set alone), one more in `tests/log-foundation.test.ts`.
Keys are names; the bench has no signatures and no encryption.

## What is added

- **A root key in every log.** The genesis of a log names it beside the control key. Only the root key changes the
  control keys (`control {drop, add}`), and it writes nothing else. It is made from the person's secret of
  recovery, as the founder key of her directory is, and it is a different one in every log.
- **No device holds the secret.** It is used when the managing moves, and at no other time.
- **Beside a change of the control, the change has it.** A change of the keys counts only if its control key was
  added before it and every change that drops that control key stands after it.
- **The directory lists the logs.** A device that opens a log writes a setting with the log's genesis. A manager
  acts in the logs its directory lists and whose control key it holds, and in no other.
- **One step for every change: the manager brings each listed log in line with the directory** (`settle`). It
  reads what stands in the log (the control keys, the keys in use) and writes what is missing for it to say what
  the directory says: the keys of the devices that stand, or the one shared key of the directory's epoch. A
  removal and a recovery are a change of the directory and this step; a recovery does it with the secret, and so
  also where another device holds the control key. Nothing is worked out from how far the directory has moved.
  It reads the control keys from the log: one the manager does not hold is dropped with the root key, whenever
  it turns up, so the step can be taken again. A manager that made control keys of its own says so in its
  directory, in one entry for the step (every control key it holds, by log). A manager whose replica of a log is
  behind drops by that name what its replica does not show: such a key counts for nothing the manager has not
  seen (HANDOVER.md, "A device goes on with what it has of a log").
- **No key has two of the three places** (root, control, in use): an entry that would give it a second has no
  effect, whichever of the two entries comes first.
- **In the directory, an admission that has another of the same device before it replaces that one.** So the
  founder key gives a device that stays the right to manage, and takes it from a device that hands it over.
  Admissions beside each other still never add up.

The rule set of a log now has the three levels of the devices' rule set: root key and founder key, control key and
the device that manages, keys in use and the devices that write.

## What the tests hold

| | a key per device | one shared key |
|---|---|---|
| The managing device is lost; a device that stays takes over | 3 entries in the directory, 2 in every log | 4 in the directory, 2 in every log |
| It manages by its directory, and removes a device; all has reached all | the removal is in effect, the removed device writes without effect | the same |
| A second recovery by the same device removes another device | 1 entry in every log, the control key as it was | the same |
| A recovery that changes nothing | writes nothing, finds every listed log | the same |
| A log listed late, after the directory has moved on twice | brought in line by what stands in it: one entry, and only the keys that should be are in use | the same |
| A ninth device | recovers as any other: nothing bounds the number (`tests/log-bound.test.ts`) | refused before anything is written |
| A log it did not know of when it took over | out of its hands: a removal writes nothing there. Once its directory lists the log, it takes it over with the secret (2 entries, and 1 in the directory) | the same |
| After it, a device that stays writes before it has anything of it | in effect | no effect (written with the old key, beside the change); written again once it has the change |
| It has the log, not the directory, and writes | in effect | in effect: the change carried the new key for it |
| The lost device, with all of it, writes | no effect | no effect |
| The new manager removes a device | as before: 1 entry in every log | the same |
| The lost device changes the keys beside the recovery, with the control key it held | no effect, whatever arrives first | the same |
| It changed the keys before the recovery knew of it | stands; the recovery sets the keys in use to the devices that stay | the same |
| It tries to replace the control key, with the control key it held or a key in use | no effect | the same |
| All devices are lost; a new device starts from what a store holds of the directory | 5 entries in the directory (three devices), 2 in every log; every log found | 6 and 2 |
| The store is behind by a log | that log is not found and nothing changes there: the lost devices' keys stay in use | the same |
| The managing moves while the old device is there | 3 entries in the directory, 1 in every log; the old device writes on, manages no more and changes no keys | the same |
| A log opened after the recovery | has a control key of the new manager | the same |
| Keys the other sides of two of her logs have in common | none | none |

Rules and ways that are wrong on purpose fail where they should:

- **no root key** (the genesis names a control key only): the recovery changes nothing. The lost device keeps its
  key in use in every log, no device can be removed again, and every relation would have to be made anew.
- **beside a change of the control counts**: the lost device changes the keys with its old control key after the
  recovery, on a state without it. Its own key is in use for good, and it can do so again whenever it likes.
- **one root key for all logs**: the other sides of two of her logs see the same key.

A limit, held as a test: **a device that held the secret is not got rid of.** It replaces the control key beside
the recovery with the same root key; both changes are in effect, and its keys count.

## What follows

1. **A log needs a key above the control key, and that key must not be on a device.** With the control key only
   on the managing device, losing that device ends the person's say in every log.
2. **For the control keys the change has to win over what stands beside it.** A key in other hands writes beside
   whatever it likes, for as long as it likes: "beside" is what the writer says it had. The cost on the honest
   side is small: a change of the keys the old manager wrote beside the move is written again by the new one.
   The same holds for a lost device's own entries beside its removal, with a larger cost (`MANY.md`, what
   follows, 3).
3. **Taking over costs two entries per log, moving the managing one.** With 300 logs: 600 or 300 small entries,
   written by one device.
4. **The directory at a store decides what a recovery from nothing finds.** A log that was opened and not yet
   listed there is lost to the person: she does not know of it. Its other side still has it, with the lost
   devices' keys in use.
5. **A device that opens a log names two keys it does not hold**: the control key and the root key. It needs
   their public halves without the secret, a different pair for every log: a stock in the directory, or a
   derivation that works on public keys.
6. **A log that turns up after a recovery needs the secret again.** A device that did not know of the recovery
   names the old manager's control key in a log it opens. The new manager can do nothing there until its
   directory lists the log, and then only with the root key.
7. **Both ways of standing in a log go through the same steps.** A shared key costs one more entry in the
   directory.

## A log whose listing fell

`tests/log-keep.test.ts` (5 per way). A removes C; C does not know, opens a log and writes there; B takes the log
from C and writes there too; then B has the removal. C's listing has fallen with all C wrote in the directory.

- **Without more** the log is in no directory. The manager writes nothing there, C goes on writing with effect,
  and B's work is in a log nobody manages.
- **A device that stays and holds the log lists it anew** (`keep`): one entry in the directory, written by a
  device that stands. The manager, once it has the listing, brings the log in line as any other: one entry.
- **What stays of the removed device's work there is decided by what the manager has when it acts.** If it acts
  without the log, its change stands beside all C wrote there, and all of it falls. If it takes the log first,
  what C wrote up to then stands before the change and stays; what C writes after does not count. That is the rule
  of 24 Dec 2026 as it is ("what the removing device had before it stays"), in a log the manager learns of late.
- **The work of the device that stays**: with a key per device it is in effect either way. With a shared key it
  falls if the manager acts without the log, and is written again; it stays if the manager took the log first.
- **The removed device lists the log again itself**: beside its removal, no effect.

Not modelled: which of the two the manager should do is for the person to say (to keep a relation the removed
device made, or only what the others did in it); a manager that is gone for good (then the secret takes the log
over, as above, once a directory lists it).

## Limits

- **A log a device opened and listed beside its own removal is not in the directory.** The listing has no effect,
  like all the device wrote there. The manager does not act in that log, and the removed device keeps its key
  in it. What a device that stays can do about it: "A log whose listing fell", above.

- Two recoveries beside each other (the secret used on two new devices that do not know of each other) are not
  modelled. By the rule set both control keys would stand.
- A store that is behind by a removal or by a change of the shared key is not modelled, only one that is behind
  by a log.
- How a device gets a log's entries when all devices are lost (from the other side, from a store) is not
  modelled: the new device is handed all that was written.
- The root key of a log is used with the secret at hand. What that asks of the person (words, a second device,
  a few people who vouch) is not looked at.
- No signatures, no encryption, no cost in bytes or time.
