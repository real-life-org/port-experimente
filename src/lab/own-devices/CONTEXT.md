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
place, the stock last taken and with it what the laptop earned are noted
beside the store, in a second write after the store's.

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

States of the phone the runs above did not reach
(`tests/own-devices-context-bounds.test.ts`).

**A stock read right after the phone scanned a card.** The contact is in
it and its channel is not ready: the phone and the laptop both refuse to
write (`not-ready`). The ceremony then ends between the phone and the new
contact. With the stock from before, the laptop takes the new contact's
first message, holds the channel as ready from then on and can write. So a
laptop can come to write to a contact on a stock in which the phone had
not finished meeting it.

**A block and a second meeting.** The block stays on the one relationship
through the union. With that stock the laptop refuses to write under
either id and shows nothing of the friend.

**The phone lets a contact go.** With the next stock the laptop refuses to
write to it (`unknown-contact`) and a message of it ends `failed`
(`validation-failed`). A send the laptop had open for it stays
`submitted` and is handed out again when due, to the key it was made for.

**Two contacts merged into one, with two relationships.** Under either id
the laptop writes to the key the phone writes to. The choice among
channels comes with the stock.

**A second meeting, moment by moment.** The stock was read after every
document the phone or the friend took while the two settled. At each of
these moments a laptop with that stock wrote to the friend as the friend
then stood, and took or refused the friend's message exactly as the phone
did at that moment. Where the phone retires the first channel before the
friend does, it refuses a message the friend still writes on it, and so
does the laptop; whether such a moment occurs depends on the order in
which the two settle.

**The old key let go, in both orders.** The late acknowledgement before
the stock: `delivered`. The stock before the acknowledgement: the
acknowledgement cannot be opened and the message stays `submitted`. Here
the order decides, and the device has no document that tells the two
apart afterwards. After the key was let go, an older stock that still
names it does nothing, and the key does not come back.

**What the laptop keeps about the stock in place.**

- A stock that lacks any one of its six parts is not taken, and the stock
  in place stays.
- After the process is lost the laptop starts from its disk alone: the
  revision in place, the comparison with the stock last taken and the
  readiness it earned are there again.
- The process is lost between the write of the store and the note beside
  it: the laptop comes back with the new stock in its store and the old
  revision in its note. It works with what is in the store, takes the
  same stock again when it is offered, and ends where it would have. The
  order of the two writes makes that harmless here; the other order would
  leave a laptop that believes it has a stock it does not have. One write
  for both is what the library needs.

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
- **The revision with the stock, in one write**, together with the
  admission and the bound of entries it belongs to.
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
tests/own-devices-context-bounds.test.ts` (27 tests, about a minute). The assertions were written from runs: where the library
refuses, the code or reason it gave is asserted; where an envelope is said
to go over a channel, its receiver key is compared with the key the phone
holds for that channel.

## What this does not show

- **That the stock is complete.** Not tried: a contact with several
  channels of which the chosen one changes without a second meeting; a
  union of two contacts of which one is blocked; a send prepared before a
  change of the stock and committed after it (the holder gives no way to
  stop between the two).
- **The carrier.** Envelopes are handed from holder to holder. The phone's
  state here holds no carrier entry, no nonce of a relationship at a
  carrier and no delivery hints, so what the laptop needs to reach the
  carrier cannot be shown in this bench.
- **Other acts than messages.**
- **The phone's side of what the laptop does.** Nothing of the laptop's
  goes back to the phone here ([CUSTODY.md](CUSTODY.md),
  [SENDING.md](SENDING.md)).
- **A stock that is not whole**, and a stock arriving in pieces.
- **Independence of the lineage log.** The bench gives both devices of a
  person the same log.
- **Rates.** Each device counts its own; two counts are no common bound.
- **Every order of steps.** The orders tried are the ones named.
