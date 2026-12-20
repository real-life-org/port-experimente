# The contact stock of a second device

Status: a test bench, not a specification. Over the published library
(`@real-life/trust-protocol` 0.51.0, here `rltp-context`). The stand-in is
`context.ts`, its tests are `tests/own-devices-context.test.ts` and
`tests/own-devices-context-bounds.test.ts`. Nothing
here is in the library or in an application; the rule of the bench is no
contract for the library.

## What it is for

The earlier benches of this folder started a person's second device as a
copy of the phone's whole store ([SECOND-HOLDER.md](SECOND-HOLDER.md),
[PAIRING.md](PAIRING.md)). A copy goes stale: the phone goes on meeting
people and changing channels, and nothing said how the laptop learns of it.
Putting a fresh copy of the whole state over the laptop's would take away
what the laptop did itself.

This bench asks the other way round: how little of the phone's state does
a laptop need for messages, if it starts from an **empty holder over the
same seed** and keeps what it does as its own? And where does that stop
carrying?

It answers the first for the runs it makes. It does **not** show that the
stock is complete; the last two sections say where it was found not to be.

## The parts a message needs

Five parts of the phone's state. Each was taken away in turn, and the
library's answer noted:

| Part | Without it |
|---|---|
| `contacts` | the send is refused, `unknown-contact` |
| `relationships` | the send is refused, `no-own-channel` |
| `addresses` | the send is refused, `no-own-channel` |
| `messages.ready` | the send is refused, `not-ready` |
| `entryOrder` | the holder stops on its invariant (an entry is live and not in `entryOrder.heads`) |

With the five, a laptop that starts empty writes to the friend, takes the
friend's acknowledgement (`delivered`) and reads the friend's messages,
also after its holder was opened anew. All 32 subsets were run through the
same four stages (out, in, out after a restart, in after a restart): only
the whole passes all four; each of the other 31 stops at the first send,
with one of the four answers of the table. An error of any other kind
fails the test and does not count as "needed".

These are five whole slices of the state as the holder keeps it, about
23 000 characters of JSON for each contact (23 691, 47 315, 71 145 for one,
two and three contacts), nearly all of it the relationship (68 997 of
71 145). It says nothing about the smallest set of *fields* a message
needs; a relationship carries much that a message does not read.

Taking every other part of the phone's state as well, a message still
went both ways. No more was compared there.

## The stock, and the rule of the bench

The stock of the bench is the five parts and the phone's blocks
(`messages.blocked`; see "A block" below). `Laptop.take(stock)` puts a
stock in place of the one before, whole, and opens the holder anew. A
stock carries a revision, the phone's commit sequence when it was read.

- A later revision is applied.
- An older revision does nothing (`older`).
- The same revision with the same content does nothing (`same`); with
  other content it is a conflict and does nothing (`conflict`). Content is
  compared with the stock last taken, with the order of members left out.
- A stock that lacks one of its parts is not taken (`incomplete`),
  whatever its revision.
- Readiness the laptop earned itself stays for that channel as long as
  the new stock holds the channel open (see "Readiness").

Everything outside the stock stays as the laptop has it. The revision in
place and the stock last taken (with the readiness the phone held in it)
are noted beside the store, in a second write after the store's; what the
laptop earned itself is the difference between its store and that note.

## What the laptop wrote

In the run with a contact that was ready and not blocked: sending one
message, taking its acknowledgement, reading one message and resuming
changed `commitSeq`, `lastWhen`, `acts`, `outbox`, `effects`,
`messages.rates`, `messages.records`, `messages.inbox`, and no part of the
stock. That is what this run wrote, not a border of the state: readiness
is written by the laptop too (below).

No order of the phone is copied with the stock. A send the phone has open
is not in the laptop's outbox; an acknowledgement the phone still owes is
not handed out by the laptop; the laptop's `resume` gives the one
acknowledgement it owes itself and nothing else.

## What the phone does after pairing

**It meets someone new.** Until the next stock the laptop refuses to write
to that contact (`unknown-contact`), and a message of that contact given to
the laptop ends `failed (malformed)`: nothing is shown and no
acknowledgement goes back. After the next stock both ways go, and the
older contact works as before.

**It rotates its anchor.** No part of the stock changes (the `register`
does, which is not of it). The laptop goes on with the stock it has.

**It meets a friend a second time** (here a friend it met after pairing).
The phone then holds one contact under its first id, with the id of the
second meeting as an alias, and one relationship in which the first
channel is retired and a new one is open and leads. Four parts of the
stock change (`contacts`, `relationships`, `addresses`, `messages.ready`).

- With the stock from before, the laptop's send goes to the key of the
  first channel and the friend refuses it (`failed`, `validation-failed`);
  the friend's message to the laptop ends `failed (malformed)`.
- With the new stock the laptop writes under either id, and both
  envelopes go to the key of the new channel. The friend's messages are
  read.
- A message that reached the friend before the second meeting: its
  acknowledgement and the new stock were given to the laptop in both
  orders. Both end the same: the acknowledgement is taken, the message is
  `delivered`; after a restart and the older stock offered again
  (`older`), the next send goes to the key of the new channel.

**A send that was under way over the first channel.** The friend refuses
it when it comes (`validation-failed`). At the laptop it stays in the
outbox as `submitted`. When it is due, the laptop hands the same message
out again, to the key of the first channel, as its second attempt, and
the friend refuses it again. No second order arises, and nothing sends the
text over the new channel. (For one device this loss is
trust-protocol#209.)

**An older stock comes again.** By the rule it does nothing. Put in place
by force, it breaks the exchange again (`validation-failed`).

## Where the stock does not carry as the bench cuts it

**A block.** The phone blocks a contact. With the five parts alone the
laptop writes to that contact and shows its messages. With the phone's
blocks in the stock it refuses to write (`blocked`) and shows nothing; it
takes the envelope and acknowledges it, as the phone does. So the blocks
belong to the stock, and a block reaches the laptop with the next stock
and not before.

**Readiness.** `messages.ready` is not the phone's alone. On a channel
the stock does not hold as ready, the laptop takes the friend's message
and from then on holds the channel as ready and can write. A later stock
in which the phone still does not hold it as ready would take that away.
The bench's rule keeps what the laptop earned for exactly that channel
while the stock holds the channel open, and drops it when the channel is
retired; it is not passed on to the channel that follows. Whether the
phone alone should decide readiness is not decided here.

**A stock read in the middle of an encounter.** The phone has scanned a
card and the other side has not answered. A laptop that takes the stock
of that moment and resumes makes trust documents of its own out of it
(`star`, `group-star`) and writes the relationship and its outbox. Nothing
of the phone was copied; the laptop did the phone's work from the phone's
stock. An empty outbox does not keep a second device from acting: that
needs a role in the holder.

**Retired is not lost.** After the second meeting the phone still holds
the first channel's key, and the laptop takes a late acknowledgement for a
message it sent there. A hundred days later the phone has let the key go.
With that stock the same acknowledgement cannot be opened at the laptop
(`failed`, `decryption-failed`), and the message stays `submitted`.

## Further runs

States of the phone the runs above did not reach, and what the laptop
keeps about the stock in place (`tests/own-devices-context-bounds.test.ts`).

**A stock read right after the phone scanned a card.** The contact is in
it and its channel is not ready: the phone and the laptop both refuse to
write (`not-ready`). The ceremony then ends between the phone and the new
contact, outside the laptop's stock. With the stock from before, the
laptop takes the new contact's first message, holds the channel as ready
from then on and writes. The run does not show an encounter the phone
refuses, and the stock says nothing of whether the phone has finished
meeting the contact.

**A block and a second meeting with the same person.** Two ids, one
relationship, the block on it as before. With that stock the laptop
refuses to write under either id; a message of the friend is taken and
acknowledged, raises nothing and adds nothing to the inbox.

**A blocked contact merged with another.** One contact, two relationships,
both blocked. Under either id the phone and the laptop refuse to write,
and a message of either person raises nothing on either device.

**The phone lets a contact go.** With the next stock the laptop refuses to
write to it (`unknown-contact`) and a message of it ends `failed`
(`validation-failed`). A send the laptop had open for it stays
`submitted` and is handed out again when due, to the key it was made for.

**Two contacts merged, and the chosen relationship let go.** Under either
id the laptop writes to the key the phone writes to. The phone then lets
the chosen relationship go: its key for the contact changes without any
meeting. The laptop keeps writing to the old key until the next stock,
then to the new one.

**A second meeting, moment by moment.** The stock, the phone and the
friend were kept after every step: the scan, the friend taking the
bundle, the friend's acceptance, and every document either side took
after that, acknowledgements included, once in the order the documents
came and once with the phone's first. For each moment, one laptop with
that stock wrote to a copy of the friend of that moment: it went, at
every moment. Another laptop with that stock and a copy of the phone of
that moment were given, at the same time, a message the friend of that
moment wrote, one for each contact the friend then held: the laptop's
answer was the phone's, every time. With the phone's documents first
there are moments in which the phone has retired the first channel and
the friend still writes on it; both devices refuse that message
(`validation-failed`), and a refusal occurred only for an envelope to the
key of a channel the stock of that moment holds as retired.

**The old key let go, both orders from one send.** The acknowledgement
for a message sent over the first channel goes to a key the phone still
holds after the second meeting and has let go a hundred days later. Two
laptops branch from the same disk. Acknowledgement, then the stock:
`delivered`. The stock, then the acknowledgement: it cannot be opened
(`decryption-failed`) and the message stays `submitted`. After a restart
from the disk each still holds the send in its outbox with its digest and
the key it was made for, and an older stock does nothing. Whether a
device keeps a proof of the delivery that another device could check is
not asked here.

**The carrier.** Shown and scanned with a carrier offer, the phone's view
of the relationship names its carrier nonce (generation 1) and the
friend's delivery hints. A laptop with the stock has neither. With the
phone's `register` and `encounter` records as well it has both. So the
six parts do not carry what a device needs to reach the carrier; the
hints here are made up, and no carrier is in the run.

**A send prepared before a stock with a block.** The laptop's
`sendMessage` is stopped at its write; the stock with the block is put in
place; the write then meets the store as the stock left it (`conflict`),
the holder decides anew, and the send ends `blocked` with nothing in the
outbox.

**What the laptop keeps about the stock in place.**

- A stock that lacks any one of its six parts is not taken, at a later,
  the same and an earlier revision, and neither the store nor the note
  changes.
- A new laptop object over the same store and note has the revision in
  place and the comparison with the stock last taken again, and readiness
  the laptop earned before stays over a later stock. (The seed and the
  lineage log come from outside; nothing here ends a process.)
- The store is written and the note is not (the bench stops between its
  two writes). Offered the same two stocks again, the laptop does nothing
  with the old one and takes the new one again; its state and its note
  are then those of a laptop on the same disk that was not interrupted
  (the store's own version token apart).
- **That is not safe.** With the store ahead of the note, a stock from
  between the two is taken as new and puts the laptop back. In the run a
  block that was already in the laptop's store is gone after it, and the
  laptop writes to the blocked contact again. Two writes cannot hold
  this; the stock, what it is compared with, the bound and what the
  laptop earned have to stand in one write.

## What the library needs

- **An export of the contact stock and an entry that takes it.** Here the
  bench reads the phone's store and writes the laptop's store beside the
  laptop's holder, which the holder's invariants never see as a step. In
  the library it is one reading at a commit of the phone, and at the
  laptop one act that checks the whole stock before it is in place.
- **A stock of fields, not of slices.** What a message reads of a
  relationship, the order of channels, the resolution of earlier ids, the
  blocks, the retired keys, and for the carrier the relationship's nonce
  and hints, which the bench does not reach.
- **A device's own parts apart from the stock**, in the state and where
  the state is kept, with a rule for the one part both write (readiness).
- **The revision with the stock, in one write**, together with what the
  stock is compared with, what the laptop earned itself, the admission and
  the bound of entries it belongs to. With two writes a stock from
  between them undoes a block ("Further runs").
- **When a contact is released for messages.** A laptop with the stock of
  the scan takes the new contact's first message and holds the channel as
  ready (in the run the phone went on and finished the encounter; a
  refusal by the phone was not tried). The stock has to say from when a relationship and
  its channel are admitted for messages; what the laptop takes itself may
  add readiness to an admitted channel and nothing else.
- **The proof of a delivery, kept.** Whether a late acknowledgement can
  still be opened depends on the order in which it and a stock arrive.
  What was checked once has to be kept with its origin, so that both
  devices can show the same.
- **A role.** A holder on a second device must not do the phone's work
  from the phone's stock.
- **An answer for a document the laptop cannot open yet.** A message of a
  contact or over a channel the laptop does not hold ends
  `failed (malformed)`, as a broken document does. "The ground is missing"
  needs an outcome of its own.
- **A send whose channel was retired says so.** Today it is repeated to
  the old key until it gives up.

## How it was checked

`npx vitest run tests/own-devices-context.test.ts
tests/own-devices-context-bounds.test.ts` (32 tests, about a minute and
a half). The assertions were written from runs: where the library
refuses, the code or reason it gave is asserted; where an envelope is said
to go over a channel, its receiver key is compared with the key the phone
holds for that channel.

## What this does not show

- **That the stock is complete.** It is not: the carrier's nonce and the
  delivery hints are outside it ("Further runs"). Not tried: an encounter
  the phone refuses after the laptop took the stock; a contact let go
  while the laptop has taken a message of it that the phone has not.
- **The carrier itself.** The run shows what the holder's view names of a
  carrier (a nonce and made-up hints). Envelopes are handed from holder to
  holder; no mediator, no registration, no reachability.
- **Other acts than messages.**
- **The phone's side of what the laptop does.** Nothing of the laptop's
  goes back to the phone here ([CUSTODY.md](CUSTODY.md),
  [SENDING.md](SENDING.md)).
- **A stock with gaps in its content, and a stock arriving in pieces.**
  A stock that lacks a whole part is refused ("Further runs"); a part
  that is there and lacks an entry is not tried.
- **Independence of the lineage log.** The bench gives both devices of a
  person the same log.
- **Rates.** Each device counts its own; two counts are no common bound.
- **Every order of steps.** The orders tried are the ones named.
