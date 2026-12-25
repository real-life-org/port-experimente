# What the person's log keeps for a later identifier of a relationship

Bench: [`keeps.ts`](keeps.ts), run by
[`tests/log-keeps.test.ts`](../../../tests/log-keeps.test.ts) (182 tests: 91
for each of two versions of the library). It stands on the replaying of
[ENCOUNTER.md](ENCOUNTER.md) and on the form of
[FORM.md](../did-vh-relationship/FORM.md). The holders are those of the
published library, unchanged: `rltp-context` (0.51.0) and
`rltp-recognition` (0.52.0, with recognition on). The did-log is that of
0.51.0.

## What it is for

A relationship is to get an identifier with a log (a `did:vh`) later, after
several devices are built, and without anyone meeting again. The identifier
is opened by the key of the anchor the relationship has today. This bench
asks what the person's log has to keep until then, so that every device of
the person can take that step, and what breaks if something is not kept.

Nothing here is built into the library. The identifier stands **beside**
the anchor of a tuple and never in its place.

## Three things kept apart

The bench keeps three things apart and never reads one as another:

- **what was kept**: entries in the person's log that hold an identifier's
  log (`opened`, `heard`);
- **what a device reads of it**: derived from the log, and derivable again;
- **what was decided**: an entry of its own (`settled`).

### What a device notes

**A device notes its tuples as it runs the log on its holder.** After every
entry it looks at what the holder holds. For every tuple it keeps: the
label, the entry after which the holder held it (`formed`), both anchors as
formed, and every change since, each with the entry after which: the
relationship the tuple is in, and its state (`in use`, `set aside`: the
holder holds it and marks it deactivated, `removed`). It also keeps which
entries it ran, in order. A device made anew derives all of it again and
comes to the same.

**A device says how far it is.** Entries of the person's acts it has not
applied, entries it counted as applied without running them, entries whose
ancestors are missing, contents named by entries in effect and not here: a
device with none of these is *whole*. What a device says of a tuple **now**
holds for a whole device and for no other; a device that is behind says
`not judged`. Whole means: with what this device has. It does not say that
no other device wrote something this one has not got.

### What the log carries

Three kinds of entry, all an assumption of this bench, written by any device
that may write:

- `opened`: the person's own identifier for a tuple. It names the tuple by
  its label and the entry it was formed at, the anchors of both sides as
  formed, and has the identifier's log as its one content. Where the
  identifier is carried over, it names the tuple it was at, by label and
  forming, and the kept entry it goes on from.
- `heard`: the other side's identifier for a tuple, taken in by one device.
  The bench hands the text over; the library has no document for it yet.
- `settled`: a decision about the identifiers of one side of one tuple as
  formed (label and forming). It
  names the kept entries the device had before it (its candidates), and
  either the one it takes, with the identifier and the full head of its
  log, or that it leaves the matter open; and the earlier decisions it
  replaces. The bench writes decisions by hand. **No rule chooses.**

### How a kept entry is read: then, and now

**`then` is the verdict by what stood before the entry**, and nothing that
comes later changes it. The person's acts that stand before the entry (its
ancestors in the graph) must be one line, each standing before the next,
and must be exactly what this device ran first, in that order. Then what
the device noted up to there is what stood before the entry. Otherwise the device does not
judge: an act written beside the entry may have changed what an act before
it did, and nothing here separates the two.

| `then` | Meaning |
| --- | --- |
| `verified` | The entry names the tuple as this device formed it (same entry, same anchors), and the tuple was held before the entry. The log verifies. The document names the anchor of the tuple. A log of one entry was opened by that anchor. A log that is carried over is verified step by step: the tuple it comes from was formed and of the same relationship before the entry (asked as for the tuple itself: one verdict, whatever the device came to hold later); the log named that tuple just before; every key the log names at any entry, and the key that opened it, is an anchor of a tuple that was of this relationship before the entry; and the person's own goes on from a kept entry that stands before it, is for the tuple it comes from, is itself verified, and whose log is this log less its last entry. |
| `refused: …` | A rule refuses it, with the rule. An entry for a label under which no tuple was formed before the entry is refused, whatever the device came to hold later. |
| `not judged: …` | This device cannot tell: the content is not here, it has not applied or not run what stands before the entry, it did not run the acts before the entry first and in their order, those acts are not one line, the reader failed. |

**An identifier's log is read at the time its entry names**, never at the
reader's own clock: the same log and the same entries read the same
whenever they are read. (The reader refuses a log whose entry is more than
300 seconds ahead of that time. Which time rule is to hold is for a
profile. The time an entry names is what its device said: it shows neither
when the entry was really written nor that it is fresh, and it gives no
rank against a removal. The other side, which has no log, reads a text at
the time it is handed.)

`verified` says where a log comes from and what its document names. **It
does not say that anyone took the identifier up.**

**`now`** is what the device noted of the tuple last (`in use`, `set aside`,
`removed`, with the entry after which), or `not judged` on a device that is
not whole.

Three keys of an identifier's log are kept apart: the one that wrote the
first entry, the one that may write the next entry, and the one the
document names at each entry. The carry-over is written by the key that may
write; with the library's writer that stays the key the identifier was
opened with. **A log in which the right to write is handed on at any
entry, for good or for a while, is refused as outside what this bench
reads**, on both sides and by the other side. What is checked against the
relationship is therefore: the key that opened the log (which is the key
that may write, at every entry) and every key a document names. Nothing is
said of other fields of a text.

Nothing is chosen among kept entries. Several identifiers that are verified
for one tuple all stay. Whether an identifier is in dispute is read from the
logs themselves: two logs of one identifier that part (at some place both
have an entry, and not the same) are a dispute, whatever their lengths; a
log that is the beginning of another is none.

### How a decision is read

A decision `holds`, by what stood before it, when the tuple was held; it
names exactly the kept entries for that side of the tuple as formed that
stand before it (an entry that names another forming is no candidate and
stays readable as refused); what it replaces are earlier decisions on the same matter; and where it
takes one, that is one of its candidates, verified, with its identifier and
its full head. One *matter* is one side of one tuple as formed. The decisions that
hold and that no holding decision replaces are *standing*; the matter reads
`nothing decided`, `open`, `taken <identifier> <head>`, or `in dispute`
where the standing decisions do not say the same (also for two different
identifiers). Kept entries for the matter that no standing decision names
among its candidates are listed as unseen: written beside it or after it.
A decision or a kept entry written beside the removal of its writer has
no effect (decided 24 Dec 2026): nothing is kept or settled by it. Whether the other side took the same is always `not
known`: no document says so, and its own opening never does.

One act is added to the replaying: `merge` (two contacts into one).

## What it shows

Every observation ends in `yes`, `no` or `undetermined`. The outcomes are
the same for both versions of the library, except where the table says so.

| Question | Outcome |
| --- | --- |
| After an encounter on the first device, do the other two devices note, by the log alone, the same tuple: same label, formed at the same entry, same anchors on both sides, and the anchors the friend holds? | yes |
| The same when a device applies the log under its own entropy (wrong on purpose) | no: it notes another tuple |
| Can a device that only applied the log open the identifier under the tuple's anchor, and does the friend find it opened by the anchor it holds? What the holder stores is the same before and after. | yes |
| The same while the holder is made to store something (wrong on purpose) | undetermined: the run does not say the store was the same |
| The same written by another key of the person (wrong on purpose) | no: the friend holds no tuple for that key |
| Two devices open before they hear of each other, each at its own clock: do all devices then hold one identifier for the tuple? | **no**: two, both opened by the anchor, both verified; nothing in the log says which |
| The same with the second of the first entry given to both | yes: both write the same entry, byte for byte |
| Two openings reach the other side in either order, and a device of the person that has neither in either order: does everyone keep both? | yes: one after the first, both after the second, the same either way |
| The same when the other side keeps what came first (wrong on purpose) | no: what it keeps depends on the order |
| The same when the device gets both from the first it hears, or never hears the second in one order (wrong on purpose) | undetermined: not one after the first; no: what it reads depends on the order |
| The friend opens, one device takes it in: do the other two hold it by the log alone and find it opened by the anchor they noted? | yes |
| The same written by another key of the friend (wrong on purpose) | no: every device refuses it |
| The same on a device that founded and applied everything but the scan | undetermined: it never held the tuple (its library fails on the documents of the encounter) |
| The person meets the same friend again: is one of the two tuples in use, the same on all devices and mirrored at the friend? | yes. **Which one differs:** 0.51.0 sets the first aside. Under 0.52.0 it is the first in some runs and the second in others (the library ranks the two; the bench does not compute the rank). Both tuples are in one relationship, with different anchors on both sides; the friend has the same one in use and the same one set aside. |
| The same when the friend's tuple that is set aside is read as in use (wrong on purpose) | no |
| An identifier was opened for the tuple set aside. Can a device that only applied the log carry it over to the tuple in use, and does the friend read the identifier it knew, now naming the anchor of its tuple in use? | yes: the key of the tuple set aside writes the second entry |
| The same written by the key of the tuple in use (wrong on purpose) | no: `proof is not by an authorized key` (the writer's own check; nothing reaches the friend) |
| A new identifier opened for the tuple in use instead (wrong on purpose) | no: the friend reads another identifier than it knew |
| Two devices carry the same identifier over apart, and one of them goes on with a third entry: do every device, a device made anew and the other side keep both logs and read a dispute, in the orders tried (two for a device of the person, three for the other side), also when an old state comes again and after the other side is made again from its texts? | yes: two logs of two and of three entries that part after the first; also read as a dispute from those two alone; one line alone is none |
| The same with one head kept per identifier, or with only heads of one length counted as a dispute (wrong on purpose) | no: the dispute is not read |
| Two devices that have the same carry the identifier over apart, each writing the entry at the time the log itself gives (the second after its last entry): do both write the same entry, and do every device, a device made anew and the other side hold one line and read no dispute, in either order? | yes: the same entry, byte for byte, 1000 ms after the opening; two kept entries in the person's log, one head; the other side reads every text and keeps the one line under its tuple in use |
| The same with each device writing at its own clock (wrong on purpose) | no: two entries, two heads, a dispute |
| The same with the other side's clock ten minutes behind (wrong on purpose) | undetermined: it reads nothing, and the run says nothing of what it keeps |
| The opening lies ahead of the device's clock, which stands still (another device's clock was ahead). The device reads a carrying over at the time its entry will name before it writes it. Opening 299 seconds ahead: is the carrying over, 300 ahead, written and read? | yes |
| Opening 300 seconds ahead: the carrying over would lie 301 ahead | no: not written, the device's stock is as it was. **A time taken from the log can run ahead of every clock**: each carrying over adds a second |
| The same written without reading (wrong on purpose) | undetermined: the device holds an entry it refuses itself, for good |
| The identifier is carried over a second time, from the head of the first carrying over, to a third tuple of the relationship | yes: the key the identifier was opened with writes it; one line of three entries, one head; carrying over to the tuple it is at is not written |
| The same written by the key of the tuple the identifier is at (wrong on purpose) | no: `proof is not by an authorized key` |
| During a second encounter the device holds two tuples in two relationships for a while. The identifier is carried over before the two are united (forced), beside it, and after it. Is only the last verified, on every device and a device made anew, also after the contact is removed? | yes: the first two are refused and stay refused; a device that asks does not go on from one of them, and a log forced to go on from it is refused; the removal changes only what the tuple is now, on every device |
| The same read by what the device noted last (wrong on purpose) | no: the two written too early are read as verified |
| Can an identifier of one contact be carried over to another contact, before or after the person merged the two? | no: the device does not write it; the two tuples are not of one relationship |
| The same written by a device that does not ask (wrong on purpose) | no: every device refuses it, before and after the merge |
| The contact is removed while a device is away; that device opens once more and comes back. Do every device and a device made anew read the same, verified and refused as before the removal? | yes: the tuple is read as removed, with the entry that removed it; a log that was held down for the wrong side is still refused |
| The same without removing the contact (wrong on purpose) | undetermined: the holders still hold the tuple |
| After a second encounter and a removal, a device made anew lacks the content of one document and stops there. Does it say that it is not whole and say nothing of what the tuple is now, read what was written before the gap, and read what the others read once the content is here? | yes |
| The same when the device does not ask whether it is whole (wrong on purpose) | no: it says of a removed tuple that it is in use |
| Two contacts are merged on the second device: are both tuples noted as before, and is every kept entry read as before? | yes |
| The same when the person then meets one of the two again (wrong on purpose) | no: the tuples are not as they were |
| A mediator's declaration is filed under the mediator's anchor. With both identifiers kept beside the tuple: does a new holder over the store of a device that only applied the log still answer the introduction? | yes |
| The same with the identifier in the tuple in the anchor's place (wrong on purpose) | no: the library answers `no-declaration` |
| That it is this one reading: the same, and the declaration moved to stand under the identifier | yes: the answer goes out again. (This shows where the refusal comes from. It is no way to move a stock.) |
| Does a key the person did not admit get a kept entry, or the identifier's log when it asks for it by its name? | no entry and no log (yes to "it stays with the devices") |
| The same when nobody asks who it is (wrong on purpose) | no: it gets the entry and the log |
| Over the same kept entries (two openings for one tuple), a device takes the one, takes the other, leaves the matter open, or decides nothing. A late opening arrives, the contact is removed, a device is made anew. Do the kept entries read the same in all four runs, and do the runs still differ in what was decided, in either order of arrival? | yes: what was decided is read from the decision alone, with the identifier and the full head; the late opening is listed as unseen by it |
| The same looking only at the kept entries (wrong on purpose) | no: the four runs cannot be told apart |
| Two devices each take another of two identifiers of one tuple, apart. Is the matter read as in dispute, in either order; and after a decision that names the one it replaces, as taken, on every device and a device made anew? | yes; all three decisions stay |
| The same with a dispute looked for only among decisions on one identifier, or with a later decision that names nothing it replaces (wrong on purpose) | no: not read as a dispute; no: still in dispute |

How a device reads single entries is tested apart: an entry that names
another forming or other anchors than the device noted; a log held down for
the wrong side; a label the device has a key under and never held a tuple
of (a card shown and not scanned); an entry under a name every object has
(`constructor`); a document that names another key than the anchor, on
either side; a continued log without the tuple it comes from, from itself,
from another forming, from a tuple formed only later, a log that did not
name the tuple it is said to come from, a log opened by the anchor of a
tuple of another relationship or naming such an anchor at any entry (a
log taken to another contact and back, whose last step alone is in order:
refused by every device and by the other side, and not gone on from by a
device that asks), a log that goes on from nothing kept, from an entry for
another tuple or from another log; a log in which the right to write is
handed on, for good or for a while; a carry-over from a tuple formed only
beside the entry (the same before the device hears of that tuple, after,
and made anew); an entry that stands before the forming
of its tuple or after its removal; acts of the person written apart (not
judged); a device that ran the acts before an entry in another order; a
device that did not run an act, holds an entry without its ancestor, or
stopped before an act; a log read at the time its entry names (300 seconds
ahead is read, 301 refused, whenever it is read); a content that has not come over; a
content that is no log; an entry without the form of its kind,
of a key that was not admitted, or of a device that knows it was removed.
For decisions: another head than that of the entry taken; other candidates
than stood before it; taking what is not a candidate or not verified;
replacing what is no decision on the matter; a decision without the form
of its kind; one for a tuple never held; one read after the contact was
removed; one beside an entry that names another forming; one written
beside the removal of its writer.

One run puts all of it together: two friends, identifiers of both sides,
two openings apart, a second encounter with a carry-over, a decision, the
contacts merged, the contact removed while a device is away that opens once
more. At the end every device and a device made anew are whole and read the
same, every tuple as removed, nothing that was verified before is lost, and
the decision stands with the late opening listed as come after it.

## What follows for the build of several devices

These are what the runs need. They are requirements on what is kept, not a
format.

1. **Every device has to come to the same tuple: same label, same
   anchors.** The replaying gives that with a shared seed. With it, any
   device that holds the tuple can open its identifier.
2. **The history of a tuple is kept, or can be derived again: the entry
   it was formed at, both anchors as formed, and every change of its
   relationship and state with the entry after which.** A device reads an
   entry against what stood before that entry. Read against what stands
   now, a carry-over written too early turns valid when two tuples are
   united later, and a contact that was removed leaves nothing to read
   against. Here the history is derived by running the log; that carries
   only while the person's acts are one line. The verdict also needs a
   time to read the log at that does not move: here the time the entry
   names.
3. **The first entry of an identifier is written once and replicated**, or
   its second is given to everyone. Otherwise two devices that open apart
   make two identifiers for one tuple; both are valid, and the other side
   may hold both. Whether there are other ways is not looked at.
   The same holds for carrying over: written at a time the log itself gives,
   two devices that have the same write the same entry, and there is no
   dispute. Two devices that do not have the same (each knows a tuple the
   other does not) can still write entries that part; that case is not
   taken away by this.
4. **Labels of tuples that are set aside or removed stay known, and their
   keys derive.** Carrying an identifier over is written by the key of the
   key that may write the identifier's log, which is the key it was opened
   with; a second carry-over needs the key of the first tuple again. That
   a key can still sign says nothing about whether it should.
5. **A relationship, not a key, says where an identifier may go, and that
   holds for the whole log, not for its last step.** Holding the keys of
   two tuples is not enough to carry an identifier from one to the other:
   they must have been tuples of one relationship before the entry was
   written, also after two contacts were merged. A log that named the
   anchor of another contact at any entry carries that anchor to whoever
   reads it; the last step being in order does not make it good. So each
   step is kept with the entry it goes on from, and a reader of a whole
   text checks every key it names.
6. **The anchor stays where it is.** Declarations are filed under it and
   read under it. An identifier in its place loses them.
7. **Every log is kept whole, on both sides.** Keeping the first, or one
   per identifier, makes the result depend on the order of arrival or
   hides a dispute; so does comparing heads by their length. A dispute is
   read from the entries of the logs. (Here every carry-over keeps the
   whole log again; that the entries can be made again is what is needed,
   not this way of keeping them.)
8. **A second encounter is a second tuple, and which is in use is not the
   person's to say.** In 0.52.0 a rank decides. An identifier per tuple
   may then sit on the tuple set aside; an identifier per relationship
   needs the carry-over and a rule for when it is written.
9. **A decision is an entry of its own, with what it was made on.** The
   same kept entries are compatible with one identifier taken, the other
   taken, the matter left open, or nothing decided; only a decision tells
   them apart after a device is made anew. It has to name the device that
   made it, the matter (side, label and forming), the kept entries it had
   before it, the identifier and full head it takes, and the decisions it
   replaces. Decisions made apart are both kept. The matter is in dispute
   while standing decisions disagree. A decision replaces only those it
   names.
10. **A view says how far its device is.** A device that is behind shows
   the picture of an earlier time. What it says of a tuple now is only
   good with the statement that it applied everything it has.

## Limits

- **No rule chooses, and nothing is confirmed.** Decisions are written by
  hand, and only on the log as it stood when the device read its
  candidates: if an entry came in meanwhile, nothing is written and the
  device looks again. Which decision should be made, when, and by whom is open. Whether
  the other side took an identifier up is never known here: that needs a
  document of the other side that says so for this identifier and this
  head, and none exists.
- **`then` is judged only where the person's acts before the entry are one
  line** and the device ran exactly those first, in their order. Once two
  devices acted apart, that fork stands before everything written after
  it, and every later entry stays `not judged` for good, also where the
  two acts had nothing to do with each other. Two devices that ran such
  acts in another order may differ in which entries they judge. Judging
  there needs the acts before the entry run alone, in a defined order;
  what is needed for that (the entries and their contents) is in the log.
  The runs here are serial on purpose; they give no warrant for devices
  that act at the same time.
- **The other side's whole text has no steps to go by.** A device reads it
  by every key it names; it cannot say when each step was written.
- **A label that comes to stand for another tuple** (formed again after a
  removal, or with another anchor) is noticed and nothing is judged for it.
  No run with real holders reached it: an encounter after a removal makes
  a new label.
- **A state of keys that changes while the tuple stays as formed** cannot
  be named: an entry names a tuple by its forming and its anchors as
  formed. A change of a tuple's key on one side alone would need more.
- **A device that was removed and has not heard of it can open.** On every
  replica that has both entries its entry has no effect (decided 24 Dec
  2026), and nothing is kept for the tuple by it. The removed device
  itself is served nothing and does not learn of it. The identifier's log
  it opened is still there, and with one key per tuple shared by all
  devices nothing in that log tells this device from another: what the
  devices that stand do about such a log is not looked at.
- **A device without the person's seed is not run.** The replaying itself
  needs the seed ([ENCOUNTER.md](ENCOUNTER.md), assumption 4). What a
  device with another access to the keys could do is open.
- **A change of a tuple's key on one side alone is not run:** the library
  has no such act. A second encounter changes the anchors on both sides.
  A change of the community anchor (`rotateAnchor`) does not touch the
  anchors of a tuple (looked at, not a run of this bench).
- **No restart of a real holder.** A device made anew applies the log from
  the start with an empty holder; what the holder offers to send while it
  does, and offers again later, is held back as history; the other side's list is made again from
  the texts it kept.
- **Two devices that act before they hear of each other** do not come to
  the same holder ([ENCOUNTER.md](ENCOUNTER.md), "The limit"). Here one
  device at a time acts on the holder; only kept entries are written
  apart.
- The carry-over uses the library's exported writer: the key the
  identifier was opened with stays the one that may write, and the
  document names the other key. Handing the right to write over is not run here (FORM.md has
  it with the rule-test writer). Nothing says the other side accepts a
  carry-over.
- The other side is one holder with a list per tuple. A text is read
  against the tuples it holds when the text arrives; what it took then
  stays taken, with the tuple it was taken for and the time it was read
  at, and the list is made again from that, not by asking the holder once
  more. It has no log and no history beyond that.
- No carrier and no service: nothing is shown about what an operator sees.
  Kept entries and their contents stay with the admitted devices by the
  gate of the rule set. A carried-over identifier that reached the wrong
  contact would link two contexts; the runs refuse to write and to read
  one, and none is handed out.
- No profile for `did:vh` is agreed. A given second for the first entry is
  a value a profile could fix; it would be a technical constant and say
  nothing about when a relationship began.

## Numbers

One run each.

- The first entry of an identifier: about 1140 characters. A kept entry
  holds the whole log as its content.
- A carried-over log has two entries, about 2200 characters, and is kept
  whole beside the first one; every further carry-over is kept whole
  again. A tuple with both sides opened adds about 2300
  characters of content to the person's log; a carry-over adds about 2200
  more.
