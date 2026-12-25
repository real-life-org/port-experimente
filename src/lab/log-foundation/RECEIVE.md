# Receiving from a friend on several devices of one person

A test bench on the foundation of [FOUNDATION.md](FOUNDATION.md)
(`receive.ts`, tests in `tests/log-receive.test.ts`). It fixes no format
and changes nothing in the library.

## What it is for

Several devices of one person pick up at the same addresses. What one of
them takes in must look the same on all of them, and what the person owes
the friend for it (an acknowledgement) must not fall away with a device.

Decided on 22 Dec, and what this bench is held to:

1. The device that takes a document in holds down what it decided, and the
   other devices take the decision over. They do not decide anew.
2. First hold down, then act: the entry with the original is written
   before anything goes out.
3. The device releases the document at the mediator once it has held it
   down, without waiting for a second device. That bound is named.
4. Only the device that took the document in acknowledges. Another does
   so in its place when that device was removed or has been silent for
   long.
5. The line a document came in on stands in the entry (`via`), so that
   another device can acknowledge on the right way back.

## The world of the bench

One friend, a mediator that keeps what the friend sent until a device
releases it, two lines between the friend and the person, three devices.
**A friend whose document the mediator took does not send it again**
(shown at the library, 22 Dec): what is lost after that is lost.

A document is one sending of the friend and has a name of its own (a
stand-in for the id a message carries): two sendings of the same text are
two documents.

A device's entry of kind `received` says: the document, the line it came
in on (both parts: origin and nonce), the tuple it was for, what the
device decided (`taken`, or `hidden: blocked`) and the day. The original
is the one content of the entry, under its digest: an entry without it,
or with two, is none. An entry of kind `acked` says that an
acknowledgement for a document was sent. What a device still owes the
mediator (a release) is its own and in no entry.

## What it promises, and the run that shows it

| Promise | Shown by | The wrong run |
|---|---|---|
| Decide, hold down, then release. A device that goes down before the entry has written nothing and the document still waits; one that goes down after the entry has it, and the document waits for its release; picked up again, there is no second entry. | a device stopped at both places, then picking up again; what the entry says, field by field | released before anything is held down, and the device goes down: no device has anything, the mediator has nothing, the friend never hears |
| A release is owed only by a device that has both the decision and the original. A device that has another's decision and not yet its original makes sure of the original before it releases. | B holds down and is lost; A has the entry alone, shows that something came and not what, picks up, has the original, releases | released without the original: the mediator has nothing, no device has the text |
| An entry the rule set would not count is no decision: it is not written, nothing is released on it, and the document waits. | a day that is no whole number: refused, the replica as it was, the document still at the mediator; then a day that is one | — |
| A device that by its own log may not write takes nothing in, releases nothing and acknowledges nothing; the document waits for a device that stands. That is asked again at the release: a device that has heard of its removal since it picked up does not release. A document picked up more than once is owed one release. | a device removed that has heard; one admitted without the right to write; one never admitted; one called `constructor`; B then takes the document in and acknowledges | — |
| The other devices take the decision over: a message one device took in is shown on all, also on a device that learned of a block before it learned of the message. | A takes in; B blocks without having seen it; C gets everything through B alone; both orders, pages of 1, 2 and 50 | C decides anew by the block it knows: it hides what A shows |
| Two devices that had not heard of one another take the same document in and decide differently: both decisions stand, every device shows the same, and one acknowledgement is owed, by the device whose entry comes first in the one order. | one before the block, one under it, whichever of the two; with either entry first | — |
| Two sendings of the same text are two documents: each has its entry and is acknowledged on its own line. | the same text on both lines | — |
| Only the device that took a document in acknowledges, on the line the document came in on, and once: it holds the acknowledgement down, and from then on no device owes it, whatever happens to that device later. | one acknowledgement at the friend; none more after removal and after any time | every device acknowledges: the friend gets three and can count the devices; an acknowledgement that is not counted as done is sent again |
| A device is lost after the release and before the acknowledgement. If another device had its entry, that device acknowledges in its place once the lost one is removed, or after the time of silence (counted from the last day the lost device took something in), on the line the document came in on, for everything the lost device left unacknowledged; the friend, who never sent again, has it delivered. | A lost, B removes it and acknowledges; the same with silence, with two documents taken in on two days: one day before the time and one day after | the acknowledgement goes to the line of the tuple the document was for: the friend does not take it |
| A line is both of its parts, everywhere: where the mediator keeps what waits, where a device picks up, where the friend takes an acknowledgement. Two lines that share a nonce or an origin are two lines. | an acknowledgement on a line that shares one part with the right one, both ways; a document waiting on a line beside one that shares a part with it | — |
| An acknowledgement says that the person has the document. A device that has the decision of a lost device and not the original owes none, and the friend is told nothing. | A lost and removed, B has its entry alone: nothing owed, nothing sent, the friend stays at "accepted" | acknowledged all the same: the friend has it delivered and no device has the text |
| If no other device had the entry, nothing is rescued, and nothing says it was. | A lost before any exchange: the others have no entry, owe nothing, show nothing; the friend stays at "accepted" | — |
| A removed device that has heard owes and sends nothing; a stranger gets neither the entry nor the original. | — | — |

40 changes that make `receive.ts` wrong were tried against the tests one
by one (a second entry for a known document; a known document released
without its original; the original lost when a device goes down after the
entry; a device that may not write and takes in or still owes; a line
taken for its nonce or its origin alone; the day always 0; a hidden
document never acknowledged; an acknowledgement without the original; only
the first owed acknowledgement; shown by the first or the last decision
alone; never, at once, or a day early in another's place; silence counted
from the first day; the acknowledgement on the tuple's line; decide anew;
always "taken"; an acknowledgement not held down, or owed again; the same
text as the same document; and others): each fails at least one test.

Two independent readings before the review ran changes of their own
against the tests as they then were (eleven, then twenty-one); five were
not found each time, and four, then three cases were wrong. What they
found is closed here, and their changes are among the 40.

## Assumptions of the bench that are not decided

- **Shown once, shown.** Where two devices decided differently about one
  document, a document that one device showed stays shown.
- **An acknowledgement that was sent is held down in the log** (`acked`),
  so that the debt ends for every device. Decided is who acknowledges;
  how a device knows that it is done is this bench's. Without it every
  device that acts in another's place would send again whenever asked.
- **More than one acknowledgement, in four windows.** A device that
  goes down after sending and before holding down sends once more when it
  is back. A device that hears of a removal (or sees the silence) before
  it hears of another's `acked` sends too. And devices that pick the same
  document up before any has released it each acknowledge, if they do so
  before they hear of one another: the friend then has as many as there
  were such devices, and can count them. And a device that acknowledged
  and held that down beside its removal: the entry falls, and a device
  that stands acknowledges once more (the friend has two). The first is
  the one that counts. Whether that is to be narrowed is open.
- **Any device that may write ends the debt** by its `acked`, also for a
  document it did not take in. What an admitted device holds down is
  believed.
- **Who took a document in, where two did:** the one whose entry comes
  first in the one order.
- **The time of silence** is a stand-in number (14 days), and "silent"
  is read from the day of a device's last `received` entry.
- **A block still acknowledges.** A document taken in under a block is
  held down as hidden and acknowledged like any other, as the library
  does today.
- **A line is origin and nonce together.**

## The bound that is named (decision 3)

"Held down" means at once on the device that took the document in, and on
the others only after an exchange. A device that is lost in between takes
the document with it: the mediator has released it and the friend does
not send again. The bench shows that case and does not rescue it.

A device that was removed and has not heard takes a document in and
releases it. Its entry stands beside the removal and has no effect
(decided 24 Dec 2026): it decides nothing, nothing is shown and nothing is
acknowledged by it. The entry still carries the friend's original. A
device that stands and gets the entry with its content takes the document
in as its own (`takeFallen`): it holds down its own decision, by what it
knows now, shows the document and acknowledges. It takes the line and the
tuple from the entry; that the original was sent there is the original's
to show, and the bench, having no sealed messages, takes the entry's
word. If no device gets the entry, it is the case above.

Only an entry that would count otherwise is taken from: not one of a
device that might not write, not one without the form of its kind. And a
device that owes a release on a decision that has fallen since first
takes the document in as its own, and releases on that; where it cannot
(it has the entry and not the original), it releases nothing and the
document waits at the mediator.

## What it leaves out

- **The friend's side** beyond "accepted" and "delivered", and anything
  the friend sees of devices except the number of acknowledgements.
- **The carrier.** A line is a name. No address, no session, nothing an
  operator sees.
- **Sending**, kept sends, a send not yet handed over.
- **Documents other than messages** (a key change, an encounter), and a
  document a device can take in and not judge.
- **A decision that needs a key** only some devices hold.
- **Time** beyond the day in the entry: the life of a message, the time
  an acknowledgement is owed.
- **A device of the person that writes what is not so.** What an admitted
  device holds down is believed: an entry that names another original for
  a document is a decision of its own and is not checked against the
  friend's sending by a device that never saw it. A device that picks the
  document up holds down its own entry with the original that came; which
  of two originals named for one document is shown is not settled here.
- **Whether a removed device can still pick up at the mediator at all.**
- **The library.** Nothing here is run against it.
