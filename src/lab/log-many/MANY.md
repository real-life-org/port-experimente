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
line with the directory, by what stands in the log (`settle`). Tests: `tests/log-many.test.ts` (20 per way). Keys are names; the bench has no signatures and no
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
| What the removed device wrote before the removal (the removal has it before it) | in effect | in effect |
| What it wrote beside the removal, and all it writes without taking the removal | no effect, whatever arrives first | no effect, whatever arrives first |
| What it writes after it has the removal | no effect | no effect |
| It tries to change the keys itself | no effect: it holds no control key | no effect: it holds no control key |
| The other side, whatever arrives first | the same | the same |
| Two changes of the keys written beside each other | both in effect: both new keys in use, the old one not | the same |
| A device that stays has the change in a log, not yet the directory, and writes | in effect | in effect: the change carried the new key for it |
| It has the directory, not yet the change in the log, and writes | in effect | no effect: written with the old key, beside the change. It writes the note again once the change has come |
| A device that stays wrote three notes beside the removal | in effect | all three fall; written again, 3 more entries; the other side, if it had them first, sees them fall and come again |
| What a change of the keys carries | nothing | eight sealed texts, however many devices; none comes again in another log; none opens for the removed device |
| The log shows more than one device | yes: three keys in use | undetermined, until two devices write different entries beside each other: then yes (one key beside itself). Two that write the same from the same state write one entry, and nothing shows |
| What the removal looks like to the other side | a key goes, none comes | a key goes, one comes |

Three rules and two ways of a device that are wrong on purpose fail where they should:

- **a key in use changes the keys** (no control key): a removed device that changed the keys beside its removal
  keeps a key of its own in use, and what it writes after the removal is in effect, for good. With a shared key
  this is the rule one would write first: every device holds the same key, so none can be told from another.
  Hence the control key.
- **beside a change of the keys counts** (the rule of this bench until 24 Dec 2026): a removed device that never
  takes the removal writes on, and every entry counts, for as long as it likes. "Beside" is what the writer
  says it had.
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
   device writes, each small. Until such an entry has reached a log's other side, the removed device's
   entries count there; once it has, only those the removal has before it.
2. **A shared key needs a second key per log that the plain devices do not hold.** Without it the removed device
   is as good as the others. This is the same split as "the main device couples and removes".
3. **Beside a change that drops its key an entry has no effect** (decided 24 Dec 2026). That is what makes a
   removal hold against a device that stays away. The price depends on the way:
   - with a key per device it falls on the removed device alone; the devices that stay lose nothing;
   - with a shared key it falls on every device: what a device that stays wrote with the old key before it had
     the change falls too, because the log does not tell it from the removed device's work. It writes those
     notes again once it has the change (one entry each), and it must keep what it wrote to be able to. The
     other side, if it had the notes before the change, sees them fall and come again.
4. **With a shared key a device goes on at once if the change carries the key and it writes by its own
   replica.** Without either it loses for good what it writes between the two arrivals (the two ways wrong on
   purpose). The cost: eight sealed texts in every change of the keys, and a bound of eight devices in this
   bench. The fixed number is what keeps the other side from counting the devices.
5. **A shared key hides the devices until two of them write different entries beside each other.** Then the log
   shows one key writing beside itself, which one device does not do. It never shows how many there are, nor
   which one wrote. Two changes of the keys written beside each other show as two keys in use at once.
6. **Writing beside itself is the normal case with a shared key**, not a fault of the writer. A rule set that
   takes it for a fault does not fit.

## A device comes to write in a log without the device that manages

`tests/log-enter.test.ts` (9), with a key per device: the way of a log only her own devices read. The manager
admits a device with one entry in the directory and brings it in with one entry in every log (`settle`). If only
it could do that, a device already admitted would wait for it in every log the manager has not reached: it broke
off, or another device opened the log without knowing of the admission. So:

- **A key in use lets keys in** (`enter {add}`), and drops nothing. The genesis of the log says whether it
  takes such entries (`enter: true`); a log with a shared key does not, whatever the keys are called. A device that stays and has the directory
  brings in whom the directory admits (`bring`), one entry per log. A device does not let itself in: it has no
  key in use to write with. It takes the log from some device anyway, and that device lets it in.
- **Beside a change that drops its writer's key the entry lets nobody in**, like any entry. A removed device
  lets nobody in, after its removal or beside it.
- **A key that was dropped does not come back this way.** The removal drops the key of the removed device in
  every listed log, also where it is not in use (once). A device that does not know of the removal and lets the
  removed device in changes nothing, whether its entry stands beside the drop or after it.
- **A key a device let in before its removal** goes with the removal if no device stands for it in the
  directory: `settle` reads the keys in use and drops what the directory does not say.
- The control key still is the only one that drops.

Wrong on purpose, each failing at its step: **only the control key lets a device in** (the device waits for
the manager, for good if it is gone); **the removal drops only keys in use** (the removed device is let in by a
device that is behind, and writes with effect).

Not looked at: a log the manager's directory does not list when it removes a device (it drops nothing there;
`RECOVER.md`, limits); how a device's key in a log is tied to its admission in the directory (keys are names
here: `key:<log>:device:<device>`, `deviceKey`); the bound of eight devices with a shared key (a ninth is refused before anything is written).

## How many devices

`tests/log-bound.test.ts` (23). With a key per device nothing bounds the number of devices: a change of the keys
carries no sealed text. Shown with up to forty: every device writes in every log; to admit a device or to remove
one costs one entry in the directory and one in every log, of the same size with three devices and with forty; a
device admitted as the twelfth is brought in by the others where the manager did not get to; a recovery takes
every log over.

An entry names at most 32 predecessors. Devices that wrote beside each other leave a head each, and with more
than 32 heads the next writer joins them first (`put`, the one place this bench writes; a join says nothing of its
own and goes out with what is sent). So with more than 32 devices that wrote beside each other, the next entry in
that log, or in the directory, costs one entry more for every 31 heads past 32. Shown with 33 and 40 for a note,
a removal and a recovery, and in the directory. What a step is said to cost is counted where it is
written, joins and all (`counted`): with 32, 33 and 64 heads the number said is the number the directory or the
log grew by.

With a shared key a change carries eight sealed texts whatever the number of devices, and a ninth device is
refused before anything is written. The bound is asked of the devices the acting device's directory has: an
admission and a recovery that do not know of each other can bring nine together, and then the manager brings no
log in line until one is removed. Which of the two gives way is not modelled.

## What a device hands on of such a log

`tests/log-gate.test.ts` (7 per way). The devices' gate of `log-foundation` knows the directory alone. A log of a
relation that only her own devices read went from device to device without one. Now a device hands a log on
(`serves`, asked at every page of an answer) only

- to a device its own directory has as standing, and
- with a key per device, not to one whose key in this log was dropped and is out of use, by its own replica.

So a removed device gets nothing more from a device that has the removal, by either of the two: the directory
with the removal and a log the manager has not reached, or the log with the change and a directory that is
behind (with a shared key the log names no device, and only the directory counts). A removal that arrives between
two pages ends the answer. A device that was admitted and has no key in use yet is handed the log; it is let in
then. What the removed device wrote still reaches the others, and is judged there.

A device that is behind with both hands on: it does not know. Tests that ask what a removed device does once it
has its removal bring it the entries past the gate (`tell`): from a device with other code, or from the log's
other side.

What a device is called decides nothing (`tests/log-names.test.ts`, 5 per way and one): the key of a device and a
shared key differ by the form of their names, and one run over every operation (admit, bring in, settle, remove,
a log opened beside a removal and listed anew, the exchange with its gate, a note written again, a recovery) gives
the same with plain names and with names that look like keys.

Not in this bench: repairs and contents of such a log (the exchange asks the same gate for them; `log-many` has
no entry with a content), and a carrier in between.

## A note written again is the same note

`tests/log-again.test.ts` (17). The entry a device writes again names the note it is written for (`again`), and
who reads the log (`lines` in `side.ts`) takes it for that note:

- **It stands for the note it names only if that note stands before it, fell beside a change that dropped its
  key, and says the same.** Otherwise it is a note of its own. Each of the three is needed: without the first,
  what a line stands for changes when the named note arrives later; without the second, a note in effect is read
  once where two were written; without the third, an answer given to one text stands under another.
- **Only a note that counts, or would but for the change beside it, is followed.** What the removed device
  writes with a key that is not in use stands for nothing, also when it names a note that fell and that a
  staying device writes again. A note that has not the form of its kind (a text, and at most the note it is
  written for) has no effect, and the notes beside it are read.
- **The other side tells its user once.** It had the three notes, saw them fall and come again: three lines, each
  standing for the note it had, in the order written. An answer it gave meanwhile stands, by the id it had then.
- **A note that falls twice** (written again beside a second removal) stands for the first, through both.
- **Two entries written for one note** (two devices, different states) are read once.
- **Between the fall and the coming again nothing is read**, and whether the note will stand is `undetermined`.
- **A device that names nothing** (wrong on purpose): the other side reads three new notes, tells its user twice,
  and its answer stays open for good.
- With a key per device a device that stays writes nothing again. A note the removed device wrote beside its
  removal may be taken up by a device that stays, with the same text; that is the staying device's own word.

The cost is one id in each entry written again. It shows the other side nothing of the devices that the fall
and the coming again did not show already: any holder of a key in use can write for a note that fell.

## Limits

- Removing the device that manages, and going on when it is lost: `RECOVER.md`.
- The other side of a log does not write; a relation has two sides.
- No signatures, no encryption, no cost in bytes or time. `log-cost` measures an index; this bench counts entries.
- A note that fell and is never written again (its device does not come back) stays open on the other side:
  `undetermined`, for good. The log does not say whether anybody will write it again.
- Answers are not entries here: the other side does not write in this log. `stands` asks by an id, as an answer
  in another log would carry it.
- The sealing is a stand-in: what real sealed texts show by their size or form is not looked at.
