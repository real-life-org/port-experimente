# The contact stock of a second device

Status: a test bench, not a specification. Over the published library
(`@real-life/trust-protocol` 0.51.0, here `rltp-context`). The stand-in is
`context.ts`, its tests are `tests/own-devices-context.test.ts`. Nothing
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
a laptop need, if it starts from an **empty holder over the same seed** and
keeps everything it does as its own? And does that hold when the phone
meets someone new, rotates its anchor, or gets a new channel to a friend?

## The stock

Five parts of the phone's state, the contact stock:

| Part | Without it (the library's answer) |
|---|---|
| `contacts` | the send is refused, `unknown-contact` |
| `relationships` | the send is refused, `no-own-channel` |
| `addresses` | the send is refused, `no-own-channel` |
| `messages.ready` | the send is refused, `not-ready` |
| `entryOrder` | the holder stops on its invariant (an entry is live and not in `entryOrder.heads`) |

With these five, a laptop that starts empty writes to the friend, takes
the friend's acknowledgement (`delivered`) and reads the friend's messages,
also after a restart. Of the 32 subsets of the five, only the whole does
that. Every other part of the phone's state was left out, and taking all
of them as well changed nothing: `register`, `groups`, `encounter`,
`profile`, `duties`, `effects`, `outbox`, `acts`, `rotations`, `joining`,
`sharedConnect`, `prompts`, `logins`, `messages.records`, `messages.rates`,
`messages.blocked`.

The stock is about 23 000 characters for each contact (23 691, 47 315,
71 145 for one, two and three contacts), and the relationship is nearly
all of it (68 997 of 71 145).

## What the laptop writes

Sending one message, taking its acknowledgement, reading one message and
resuming changed these parts of the laptop's state and no others:
`commitSeq`, `lastWhen`, `acts`, `outbox`, `effects`, `messages.rates`,
`messages.records`, `messages.inbox`. None of the five parts of the stock
changed. The border runs through `messages`: `ready` is the phone's, the
rest is each device's own.

Since nothing of the phone's outbox, duties or effects is on the laptop,
the laptop hands out nothing of the phone's: a send the phone has open is
not in its outbox, and its `resume` gives acknowledgements for what it took
itself and nothing else. The earlier benches had to hold the copy's
outgoing documents back at the device's way out; here there are none.

## The rule of the bench

`Laptop.take(stock)` puts a stock in place of the one before, whole, and
opens the holder anew. A stock carries a revision, the phone's commit
sequence when it was read.

- A later revision is applied.
- An older revision does nothing (`older`).
- The same revision with the same content does nothing (`same`); with
  other content it is a conflict and does nothing (`conflict`).

Everything outside the five parts stays as the laptop has it.

## What the phone does after pairing

**It meets someone new.** Until the next stock the laptop refuses to write
to that contact (`unknown-contact`), and a message of that contact given to
the laptop ends `failed (malformed)`: nothing is shown and no
acknowledgement goes back. After the next stock both ways go, and the
older contact works as before.

**It rotates its anchor.** No part of the stock changes (the `register`
does, which is not of it). The laptop goes on with the stock it has.

**It meets a friend a second time.** The relationship gets a new channel
and the old one is retired; the phone holds the friend under a new contact
id. Four parts of the stock change (`contacts`, `relationships`,
`addresses`, `messages.ready`).

- With the stock from before, the laptop's send is refused by the friend
  (`failed`, `validation-failed`), and the friend's message to the laptop
  ends `failed (malformed)`.
- With the new stock both ways go.
- A message the laptop sent over the old channel that had not reached the
  friend is refused by the friend when it comes (`validation-failed`). It
  stays in the laptop's outbox, undelivered; nothing sends it anew. (For
  one device this loss is trust-protocol#209.)
- A message that reached the friend before the second meeting: its
  acknowledgement and the new stock were given to the laptop in both
  orders. Both end the same: the acknowledgement is taken, the message is
  `delivered`, the next send goes over the new channel.

**An older stock comes again.** By the rule it does nothing, and the
exchange goes on. Put in place by force, it breaks the exchange again
(`validation-failed`): a stock in place never goes back to an earlier
revision.

## What the library needs

- **An export of the contact stock and an entry that takes it.** Here the
  bench reads the phone's store and writes the laptop's store beside the
  laptop's holder. In the library it is one reading at a commit of the
  phone, and at the laptop one act that checks the whole stock before it
  is in place.
- **A device's own parts apart from the stock**, in the state and where
  the state is kept. The five parts are replaced whole while the outbox,
  the effects, the journal and the records of what was received go on.
  `messages` has to be cut: `ready` to the stock, the rest to the device.
- **The revision in the stock and at the laptop.** The bench keeps the
  revision in place beside the store, in memory. It has to stand with the
  stock, in one write.
- **An answer for a document the laptop cannot open.** A message of a
  contact the laptop does not know yet, or over a channel it does not hold
  yet, ends `failed (malformed)` today, the same as a broken document.
  "The ground is missing" needs an outcome of its own, so that the device
  can keep the envelope, ask for the next stock and try again.
- **A send whose channel was retired stays open and says so.** After the
  new stock the laptop still holds the undelivered message for a channel
  that is gone. Nothing here tells the person.

## How it was checked

`npx vitest run tests/own-devices-context.test.ts` (12 tests, about ten
seconds). The assertions were written from a run: where the library
refuses, the code or reason it gave is asserted, and the list of parts the
laptop writes is asserted as a whole. The five parts were found by trying
every subset, each with a send, its acknowledgement, a message back, a
restart and the same again.

## What this does not show

- **The carrier.** No document here goes over a mediator; envelopes are
  handed from holder to holder. Whether the laptop needs more than the
  five parts to reach the carrier (the `register` holds carrier entries,
  empty in this bench) is not shown.
- **Other acts than messages.** Trust, groups, encounters, logins and the
  profile are not tried on the laptop; the parts they need are not among
  the five.
- **The phone's side of what the laptop does.** Nothing of the laptop's
  goes back to the phone here: no entry for a sent or received message, no
  acknowledgement fact. That is the exchange between the devices
  ([CUSTODY.md](CUSTODY.md), [SENDING.md](SENDING.md)).
- **Blocking.** `messages.blocked` was empty. A contact the phone blocked
  is not tried.
- **Rates.** Each device counts its own; two counts are no common bound.
- **Every order of steps.** The orders tried are the ones named; nothing is
  enumerated.
- **A stock that is not whole.** The bench puts a stock in place in one
  write; a stock arriving in pieces is not tried.
