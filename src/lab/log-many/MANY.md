# A person in many logs: removing a device

A person has a directory (her own log, judged by the devices' rule set of `log-foundation`) and stands as a
writer in many other logs: one per relation, per app, per group. This bench asks what it takes to remove one of
her devices, and what the other side of each log sees of her devices, in the two ways they may stand there:

- **a key per device**: every device has its own key in every log;
- **one shared key**: her devices write with one key per log, which the directory hands to them.

Both go through one rule set (`side.ts`): the log's genesis names a control key and the keys in use, and only the
control key changes the keys (`keys {drop, add}`). The control key is held by the device that manages (in the
directory: the device admitted with `manage`). Rights are judged by what stands before an entry.

Files: `side.ts` (the rule set, and what a log shows of the devices), `many.ts` (the person, her logs, the
removal). A removal is an entry in the directory and one step that brings every log the manager knows and holds in
line with the directory, by what stands in the log (`settle`). Tests: `tests/log-many.test.ts` (17 per way). Keys are names; the bench has no signatures and no
encryption, and "the directory hands out the shared key" is a setting `epoch` in the directory. Sealing a key to
a device is a text only who has the device's secret can make again.

With a shared key, two things keep a device that stays from losing what it writes:

- **The change of the keys carries the new key**, sealed to every device that stays, among texts for nobody:
  always eight in all, whatever the number of devices.
- **A device writes with a key it holds that is in use in its own replica of the log**, not with the newest its
  directory has.

## What the tests hold

| | a key per device | one shared key |
|---|---|---|
| Entries the removal costs | 1 in the directory, 1 in every log | 2 in the directory, 1 in every log |
| What the removed device wrote beside the removal | in effect, marked | in effect, marked |
| What it writes after it has the removal | no effect | no effect |
| It tries to change the keys itself | no effect: it holds no control key | no effect: it holds no control key |
| The other side, whatever arrives first | the same | the same |
| Two changes of the keys written beside each other | both in effect: both new keys in use, the old one not | the same |
| A device that stays has the change in a log, not yet the directory, and writes | in effect | in effect: the change carried the new key for it |
| It has the directory, not yet the change in the log, and writes | in effect | in effect, marked: written with the old key, which is in use in its replica; the entry stands beside the change |
| What a change of the keys carries | nothing | eight sealed texts, however many devices; none comes again in another log; none opens for the removed device |
| The log shows more than one device | yes: three keys in use | undetermined, until two devices write different entries beside each other: then yes (one key beside itself). Two that write the same from the same state write one entry, and nothing shows |
| What the removal looks like to the other side | a key goes, none comes | a key goes, one comes |

Three rules and two ways of a device that are wrong on purpose fail where they should:

- **a key in use changes the keys** (no control key): a removed device that changed the keys beside its removal
  keeps a key of its own in use, and what it writes after the removal is in effect, for good. With a shared key
  this is the rule one would write first: every device holds the same key, so none can be told from another.
  Hence the control key.
- **by arrival** (what arrived earlier counts as before): two replicas of the other side that took the same
  entries in a different sequence judge the entry beside the removal differently.
- **the change carries no key** (a device): a device that stays and has the change before the directory writes
  with the old key after the change that dropped it. No effect, also after everything has reached everyone.
- **by the directory** (a device writes with the newest key its directory has): with the directory before the
  change, the change that brings the key in does not stand before the entry. No effect, for good.
- **the first change has it** (of two changes of one key, the one that came first counts): the two replicas take
  different changes, and what is written with the other new key counts on one and not on the other.

## What follows

1. **Both ways cost the same number of entries**: one per log. With 300 logs that is 300 entries the managing
   device writes, each small. Until an entry has reached a log's other side, the removed device's entries there
   count (marked).
2. **A shared key needs a second key per log that the plain devices do not hold.** Without it the removed device
   is as good as the others. This is the same split as "the main device couples and removes".
3. **With a shared key nothing is lost and nobody waits, if the change carries the key and a device writes by
   its own replica.** Without either, a device that stays loses for good what it writes between the two arrivals
   (the two ways wrong on purpose). The cost: eight sealed texts in every change of the keys, and a bound of
   eight devices in this bench. The fixed number is what keeps the other side from counting the devices.
   What a device writes with the old key before it has the change stands beside the change, marked like the
   removed device's own work beside its removal: the log does not tell the two apart. A rule by which the
   change wins over all beside it would take both away, and the device that stays would have to write again.
4. **A shared key hides the devices until two of them write different entries beside each other.** Then the log
   shows one key writing beside itself, which one device does not do. It never shows how many there are, nor
   which one wrote. Two changes of the keys written beside each other show as two keys in use at once.
5. **Writing beside itself is the normal case with a shared key**, not a fault of the writer. A rule set that
   takes it for a fault does not fit.

## Limits

- Removing the device that manages, and going on when it is lost: `RECOVER.md`.
- The other side of a log does not write; a relation has two sides.
- No signatures, no encryption, no cost in bytes or time. `log-cost` measures an index; this bench counts entries.
- What holds for work written beside a removal is not decided here, as in `log-foundation`.
- The sealing is a stand-in: what real sealed texts show by their size or form is not looked at.
