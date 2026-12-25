# Receiving on the log of a relation

Bench: [`relation.ts`](relation.ts), run by
[`tests/log-relation.test.ts`](../../../tests/log-relation.test.ts) (67 tests).
It stands on the rule set of a log in which a person is a writer
([`side.ts`](side.ts), [MANY.md](MANY.md)) and on the person with a directory
and many logs ([`many.ts`](many.ts)).

## What it is for

[`log-foundation/RECEIVE.md`](../log-foundation/RECEIVE.md) shows receiving
from a friend on one log of the person, under the rule set of devices. With a
log per relation the same has to hold on that log: a device is known there by
its key, it is removed there by a change of the keys, and "beside a change
that drops its key an entry has no effect" is what lets a decision fall.

This is the first part of one flow per relation. The encounter (the replay of
the person's acts by real holders, `log-foundation/ENCOUNTER.md`) is not on
this log yet.

## The world of the bench

- One person with three devices `A` (manages), `B`, `C`, a directory and one
  or two logs; log 0 is the log of the relation. Run with **a key per
  device** only. With one shared key the log does not say which device took a
  document in, so who acknowledges cannot be read from it; that case is not
  run.
- The friend and a mediator, as in `receive.ts`: the mediator keeps what the
  friend sent on a line until a device releases it, and the friend does not
  send again.
- No signatures, no sealing, no real envelopes. Time is a day counter.

## What the rule set gained

Five kinds that any key in use writes, judged exactly like a note (`SAYS` in
`side.ts`): `received` (the document, the line, the tuple, the decision, the
day; the original is the entry's one content), `acked`, `block`, `line`
(the other party may send on this line, for this tuple; or no longer) and
`sent` (what the person wrote to the other party; the text is the entry's
one content). A kind
outside that table still has no effect.

A device **stands** in the relation if its own directory has it as a device
that may write *and* its key is in use by its own replica of the log. Either
alone is not enough. A device that has nothing of the log (recovered from a
directory that did not list it) does not stand there.

Every table of the bench by a name somebody chose is an object with nothing
inherited (`table` in `many.ts`); what a device is called decides nothing,
also if it is called `constructor` or `__proto__`.

## What it shows, and the run that shows it

| What | Run |
| --- | --- |
| A device holds its decision down with the original, then releases, then acknowledges on the line the document came on; the other devices take the decision over and owe nothing. It writes in that log alone. | `a device takes a document in …` |
| Going down before the entry loses nothing; releasing first loses the document. | same |
| A device that is admitted and not yet let in takes nothing in; let in by a device that stays, it does. | `a device whose key the log does not have` |
| A removed device that has heard releases nothing and acknowledges nothing: whether its decision fell or stands. A device that stays takes the document (a new decision, or none where one stands). | same, `a removed device whose decision stands` |
| **Two devices act without asking each other.** Both pick the same document up before either releases: one document shown, released once, and after they have met one of them owes the acknowledgement. If both acknowledge before they meet, the friend gets two. | `two devices act in the same relation …` |
| One device blocked the friend, the other had not heard: the document one of them showed stays shown, on every device, in any order of arrival. A block and its lifting written beside each other: every device says the same. | same |
| **A device took a document in beside its removal and released it.** Its decision has no effect. A device that stays and has the original takes the document in anew, by what the log says now, and acknowledges on the line the document came on. Once. | `a device took a document in beside its removal` |
| What the removed device sent stays out: the friend then has two acknowledgements. | same |
| The device that stays has the entry and **not the original**: it holds nothing down, shows that something came and cannot say what, and tells the friend nothing. If the original turns up, it takes the document in then. | same |
| No device that stays has anything of it: the log says nothing, the mediator has let go, the friend is told nothing. | same |
| A device had shown the document before it heard of the removal: the decision is withdrawn and it decides anew. | same |
| What the removed device took in *before* its removal stands; a device that stays acknowledges in its place. Its `acked` beside the removal has no effect, and the device that stays acknowledges again. | same |
| Two devices took a document in and both were removed beside that: the device that stays takes it in anew once and says so; asked again, it is decided. | `two fallen entries name one document` |
| A device called `constructor`, `__proto__`, `toString` or `hasOwnProperty` goes through the whole sequence like any other. | `what a device is called decides nothing`, `tests/log-names.test.ts` |
| A recovered device without the log takes nothing in; the document waits for one that stands. | `a device that has nothing of the log` |
| Another device acknowledges after the days of silence and not before; a device without the original owes none. | `who acknowledges, and when another does` |

## On which line the other party may send is what the log says

Before, the caller of the bench told a device which tuple a line belonged
to. Now a `line` entry says it, and a device takes a document in only on a
line its own replica has, open, and records the tuple the log names.

| What it shows | The run |
| --- | --- |
| A line the log does not have: the device takes nothing in, owes nothing, tells the friend nothing; the document waits. Once a device says the line, it is taken in for the tuple the log names. | `a line the log does not have` |
| A device that has not got the line entry yet takes nothing in; it does once it has it. | `a device that has not got the line yet` |
| A closed line takes nothing more in, on every device that has heard. What was decided before stays. Any device that stands opens it again. | `a closed line` |
| Two devices give one line to two tuples without asking each other: the first in the one order of the log holds, on every device; the other entry says nothing. A device does not write an entry that would move a line. | `two devices give one line to two tuples` |
| The same, and each device takes a document in before it hears of the other: both decisions stay. Each records the tuple its own log gave the line then (`said`). The tuple to read is the one the log gives the line now (`now`, `tupleOf`): one tuple for both documents, the same on every device. Both are acknowledged on the line. No document goes astray; what differs is a record, not a delivery. | `each takes a document in before it hears of the other` |
| A device went down after its decision and the line was closed since: it picks the document up again as known, without a second decision, and releases. The line is asked for a new decision only. | `a device went down after its decision and the line was closed since` |
| A line a device said before its removal stays. | `a line a device said before its removal stays` |
| A line a device said **beside** its removal has no effect, like every entry there. A device that stays does not take it on the removed device's word: a document on it is not taken in and waits. | `a line a device said beside its removal has no effect` |
| A device that stays and can vouch for that line by itself says it anew under its own key, for the tuple it knows and not the one the fallen entry names. | `a device that stays and can vouch for the line` |
| A device took a document in on a line before it heard that the line fell: its decision stays, the document is shown and acknowledged on that line. Nothing more is taken in there. | `a device took a document in on a line before it heard` |
| Line and decision both fell, and the device that stays cannot vouch for the line: it does not take the document anew, acknowledges nothing, keeps the original and shows it as without a line. Once the log has the line, it takes the document anew for the tuple the log names. | `line and decision both fell, and the device that stays cannot vouch` |
| The same, and it can vouch for the line: it says the line anew and takes the document anew for the tuple it knows. | `line and decision both fell, and the device that stays can vouch` |
| A decision fell and its line is closed since: not taken anew. | `a decision fell and its line is closed since` |
| A decision in effect is acknowledged on the line it names, also if that line was closed or fell after the decision. | `a decision in effect is acknowledged on the line it names`, `a device took a document in on a line before it heard` |
| A device that does not stand says no line; an entry that is not the form of a line has no effect. | `a device that does not stand says no line` |

That a document is read by the tuple the log gives its line now, and not by
the tuple its decision recorded, is an assumption of the bench. Both tuples
belong to this one relation (they stand in its log), so the rule does not
decide in which relation a document is shown; it decides which of the
relation's tuples it counts under.

Every new decision is written in one place (`hold`), whether a device picks
a document up or takes it anew after a fallen entry. That place asks the
log for the line and takes the tuple from it. An acknowledgement asks
nothing of the line: it answers a decision in effect, on the line that
decision names.

Whether a device can vouch for a line by itself is given to the bench
(`learns`): the device that said a line can, and for the others the test
says so. In the library that would be what the device's own holder has of
the tuple. The bench does not derive it.

## What the person wrote, and the device that wrote it is removed

A device holds a message down first and sends it then. The other party
takes a message once, by its id. The log does not say whether a message
went out: only the device that sent it knows.

| What it shows | The run |
| --- | --- |
| Held down, then out; the other devices show it with its text. | `a device holds the message down, then it goes out` |
| A device goes down between the two: nothing went out. Back up it sends under the same id, once. | `a device goes down after its entry and before sending` |
| A device that no longer knows whether its message went out sends it again: the other party has it once. | `a device that no longer knows` |
| While the device that wrote a message stands, no other device sends it. | `while the device that wrote a message stands` |
| What a device wrote **before** its removal stays. Since the log does not say whether it went out, a device that stays sends it in place, once, under the same id. | `what a device wrote before its removal stays` |
| Written **beside** the removal: the entry has no effect, and a message that went out cannot be called back. The device that stays shows it as open (`may have gone out`), the same whether it went out or not, and sends nothing by itself. | `written beside the removal` |
| The person sends such a message again on a device that stays: held down under that device's key, with the same id. The other party has it once, whether it had it before or not. | `the person sends it again on a device that stays` |
| The device that stays has the entry and not the text: it shows that something was written, cannot say what, and cannot send it again until it has the text. | `the device that stays has the entry and not the text` |
| A device that does not stand writes nothing and sends nothing; an entry that is not the form of a sent message has no effect. | `a device that does not stand writes nothing` |

| A message in effect whose text no device that stays has: shown as sent without a text, nobody sends it, the other party has nothing. Once a device has the text, it sends in place. | `a message in effect whose text no device that stays has` |
| A new message has an id of its own, a random value and not a count kept beside the log: also in a world made anew over a log that holds messages, and for two devices that write without asking each other. Only sending the same message again uses its id again. The documents of the other party likewise. | `a world made anew over a log that holds messages`, `two devices each write their first message` |

After a removal the person's devices and the other party can differ in two
ways, and both show. A message written beside the removal may be with the
other party and is not among what the person sent, until the person sends
it again. And a message written before the removal that never went out
stays unsent while no device that stays has both the entry and its text,
or has not yet taken its turn: the log shows it as sent, with or without
its text, and does not say that it arrived. An answer to either comes in
like any document.

## Rules made wrong on purpose

Each makes the named run fail.

| Wrong | What breaks |
| --- | --- |
| only a note falls beside a change of the keys | eight runs: the removed device's decisions and its block count |
| released before anything is held down | the document is lost |
| a device stands by its directory alone | an admitted device goes on; a removed one too |
| released without asking again whether the device stands | a removed device releases |
| released without a decision in effect | the same, on a fallen decision |
| taken anew although a decision stands | a second decision for one document |
| taken anew without the original | the friend is told of a delivery nobody can read |
| acknowledged without the original | the same, for a decision taken over |
| acknowledged on the line of the tuple | the friend stays without a delivery |
| nobody acknowledges in place of a removed device | the friend stays without a delivery |
| any block ever written counts | devices keep a block that was lifted |
| a fallen entry still decides | the withdrawn decision is still shown |
| a table by device name is a plain object | a device called `constructor` cannot take in; six runs |
| a device without a replica of the log is asked for its keys | the recovered device throws instead of standing back |
| a second fallen entry overwrites what the call said | "taken anew" is reported as "decided" |
| the tuple comes from the caller | a document on a line the log does not have is taken in |
| a later entry moves a line | the tuple a decided document reads as changes under the decision |
| a device finishes only on an open line | the friend is told of a delivery and a copy waits on at the mediator |
| a fallen line is taken on its word | the device that stays takes in what comes on a line only the removed device named |
| a closed line still takes in; closing says nothing | the document on the closed line is taken in |
| a line beside the removal stays | three runs: the removed device's line counts |
| said anew with the fallen entry's tuple | the removed device chooses the tuple |
| a new decision does not ask the log for its line | two runs: taken anew without a line, or for the fallen entry's tuple |
| sent before it is held down | the device goes down in between: the other party has a message no log knows |
| a fallen message is sent on its word | what the removed device wrote and never sent goes out after its removal, without the person |
| a new id when sent again | the other party has the message twice |
| nobody sends in place of a removed device | a message the log shows as sent never arrives |
| any device sends any message; a removed device still sends; the other party takes every arrival | three, one and three runs |
| the id of a message is a count kept by the world | an open message disappears behind a new one with its id; two messages become one |
| acknowledged only while the line is open | the friend who sent on an open line stays without a delivery |

## What it does not show

- **What the friend can tell from two acknowledgements.** They are counted
  here, nothing more. That needs real envelopes.
- **A document that is gone.** Where no device that stays has the original,
  the bench claims no rescue. It does not say what the person is told, nor
  whether the friend should be asked to send again: there is no such message.
- **Which of two decisions is shown** is an assumption carried over from
  `RECEIVE.md`: a document one device showed stays shown. A block beside its
  lifting is settled by the one order of the log, so it is the same
  everywhere; which of the two it is has no meaning beyond that.
- **A document that waits on a line nobody takes on.** The mediator keeps it
  for its seven days and then lets go; the friend is told nothing. The bench
  does not say what the person is shown beyond "a line fell, not known here".
- **How a device comes to vouch for a line by itself.** Given to the bench.
- **Which key may say a line.** Any key in use, like every other kind here.
  Whether saying a line should need more (the device that took part in the
  encounter) is not asked.
- **Whether the person should be asked** before a message written beside
  a removal is sent again, or shown it at all: the bench shows it as open
  and leaves the sending to the person. What the app shows is not decided
  here.
- **How often a message arrives.** Every device that stays sends once in
  place of a removed one; the other party takes it once. No entry says "went
  out", so the arrivals are not bounded by the log, only by the devices.
- **A device removed because it was taken.** What it wrote before the
  removal counts, as everything before a removal does.
- **One shared key**, the encounter on this log: not run here. What orders the entries of different logs
  is in [STRANDS.md](STRANDS.md).
