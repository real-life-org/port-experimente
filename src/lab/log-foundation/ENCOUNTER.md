# An encounter on several devices of one person, with real holders

Bench: [`encounter.ts`](encounter.ts), run by
[`tests/log-encounter.test.ts`](../../../tests/log-encounter.test.ts)
(13 tests). It stands on the foundation, the exchange and the rule set of
devices ([FOUNDATION.md](FOUNDATION.md)) and uses the published library
(`rltp-context` = `@real-life/trust-protocol` 0.51.0) unchanged.

## What it is for

A person meets a friend on one device. The person's other devices are to
hold the same relationship: same contact, same keys, able to write. The
library has no import and no export of a relationship, and copying one
device's holder state to another is not the design: every device is
independent, and what the devices share is the person's log.

The bench tries one way to get there by the log alone, **replaying**:

- the person's log carries what the person did (`act`: found, show, scan,
  decide, message, depart; each with a seed and a time) and every document
  a device took in (`took`: the envelope is the entry's one content, with
  the time);
- every device, the acting one included, applies an entry by the same
  routine: it runs the library's own act under the entry's seed (the
  library's entropy is a port), at the entry's time, with the entry's id as
  the act id, and then lets the library issue what follows, under a seed
  derived from the entry's id;
- what a device would send for another device's entry stays in the house.

Nothing is written into a holder's store from outside.

The bench answers whether this works, and where it stops. It does not say
that this is the way to build it: the other way, a device attesting to the
others what it holds, needs entry points the library does not have and is
not run here.

## The world of the bench

- A person: one seed, a founder key, two devices (`dev-1` may write and
  manage, `dev-2` may write). Each device has its own replica of the
  person's log, its own empty store, its own holder over the person's seed,
  and its own replica of the lineage log of the person's community.
- A friend: one real holder.
- Devices exchange through the gate of the rule set (`mayServe`), entries
  first, then contents. Documents between a device and the friend are
  handed over by the test; there is no mediator.
- Time is a counter the test advances.

## What it shows, and the run that shows it

| What | Run |
| --- | --- |
| The person scans on the first device. The second device, whose holder was empty, gets the log in pages of one and applies it: its **whole holder state equals** the first one's, entry by entry the library gave the same verdict, the friend refused nothing. The person then writes on the second device; the friend takes it; the answer shows on both, and the states are equal again. | `the person scans on the first device …` |
| The same with the other role: the person shows, takes the friend's request in, and answers it. | `the person shows on the first device …` |
| A key the person did not admit gets no entry. The seeds and the envelopes are in the log, so this is what keeps them with the person's devices. | `a key the person did not admit …` |
| Entries without their envelopes: a device applies up to the first document it does not have, also when a later one is there, and goes on when it has it. | `entries without their envelopes …` |
| What a device wrote after the person removed it is not applied; neither is an `act` without a seed or a `took` without exactly one content. | `what a device wrote after the person removed it …` |
| A device that forgot what it had applied applies the log again: no act runs twice, every document is known, the contact stays. Afterwards the state differs from before only in how often a receipt was answered. | `a device that forgot …` |
| The friend's message reaches both devices from the carrier before they hear of each other: two entries, and each device shows the message once. A device that has the entry writes no second one. | `the friend's message reaches both devices …` |
| The person removes the contact on the second device: the first applies the entry and has no contact either. | `the person removes the contact …` |

Each of these fails when the bench is made to do the step wrong: 24
falsifications of `encounter.ts` and of the two kinds in `rules.ts`, all
noticed by a failing test.

### What the second device must do, shown by doing it wrong

| Wrong | What happens |
| --- | --- |
| Its own entropy instead of the entry's seed | Another contact id; all 15 documents of the friend are refused (`malformed`); it cannot write (`not-ready`). |
| Only the documents, not the acts | No contact; all documents refused. |
| Its own time instead of the entry's | Same contact, and it can write. But the friend's receipts do not fit what the device would have sent, the holder state differs, and the contact shows as `outgoing` where the first device shows `mutual`. |
| Scanning the same card itself | Another contact; the friend refuses the request (`consumed-challenge`). A card is for one scan. |

## The limit: two devices act at the same time

`each of two devices meets a friend before it hears of the other …`

Each device meets one friend; then they exchange logs; a third, empty
device applies the merged log in its order. What holds on all three:

- both contacts, under the same ids;
- every document that carries the relationship (credentials, continuity
  probe, stars) is taken;
- a message to either friend is taken by that friend.

What does not hold:

- the holder states are no longer equal, not between the two devices and
  not with the third;
- every device refuses receipts (`delivery-ack`) that belong to the other
  device's encounter (10 of 33 entries on each of the two): what the
  replaying holder would have sent is not what the acting holder sent, so
  the receipt names a document it does not know;
- one device shows a contact as `outgoing` that the other two show as
  `mutual`. In 12 of 12 runs it was `dev-2`, which applied the other
  encounter's entries after later ones of its own. The cause inside the
  library was not looked for.

So replaying gives the same holder only where the devices apply the same
entries from the same state, which is a history without concurrency. The
library's acts depend on the holder's state and on time, not only on the
seed. With concurrent acts the relationship itself arrives (same keys, the
friend takes messages from every device), the bookkeeping of deliveries
does not, and what a device shows can differ. Whether that can be closed
(for example by keeping receipts out of what is replayed, or by rebuilding
a holder in log order) is not run here.

## Numbers

One run each, on the bench's in-memory store.

- One encounter (scanning): 17 entries, 2 acts and 15 documents taken in,
  of them 10 receipts. The envelopes are 43 915 characters of a replica of
  50 191.
- Applying these 17 entries on an empty holder: under one second, together
  with the encounter itself.

## Assumptions of the bench that are not decided

1. **The seed of every act is in the person's log**, and with it every
   device that has the log can derive what the act derived. Who has the log
   and the person's seed has all of it anyway; a key without admission gets
   nothing through the gate.
2. **Every document taken in is an entry**, receipts included: two thirds
   of the entries of an encounter are receipts.
3. **All devices run a library that behaves exactly alike** for the same
   entry, state and time. Nothing here checks what happens when they do
   not; the wrong runs above show the kind of failure.
4. **Every device has the person's seed.** A device without it cannot be
   run with this library (a holder is made from the seed).
5. **Founding is replayed** like any act. Admitting a device is the
   founder key's entry in the rule set; the library's own device register
   (`addDevice`) is not used.
6. **Who sends:** the device that wrote the entry. If it fails before
   sending, another device has what it would send (held back), and nothing
   here says when it may send it.

## What it leaves out

- A device that acts **without the person's seed** (not possible with the
  library as it is).
- **Key change** on one side, with an old mapping and a restart: not run.
- **Merging contacts**, and the return of a device that was away for a
  long time: not run. Removing a contact is run only without concurrency.
- A real restart (a new holder over the same store): the bench only
  forgets what it had applied.
- The carrier, addresses, and what an operator sees: there is no service
  in this bench.
- Receiving as in [RECEIVE.md](RECEIVE.md) (who releases at the mediator,
  who acknowledges) is not joined with this bench.
