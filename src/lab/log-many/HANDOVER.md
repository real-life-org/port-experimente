# A device takes another in, through a carrier that keeps little

`handover.ts`, `tests/log-handover.test.ts` (61). The device that manages lets a new device in and hands it the
directory and every log, through a carrier with the bounds of the mediator that runs
(`web-of-trust/deploy/mediator/README.md`): 100 documents waiting from one sender for one recipient, 7 days, gone
once acknowledged, at most 100 named by one acknowledgement, nothing kept for an address that was never opened.
The carrier does not tell a sender that a deposit was refused. The first four tests hold the model of the carrier
to these.

With a key per device (the way of a log only the person's own devices read).

## The way that holds the bounds

1. **The giver lets the new device in before it hands anything over**: one entry in the directory, one in every
   log, written on the giver. A log that has arrived can be written in at once.
2. **One stream for all logs**, in documents of one size (61,440 bytes here): the directory first, then log by
   log, the ones asked for first, each whole before the next begins.
3. **A window**: the giver has at most 80 documents waiting that the taker has not confirmed.
4. **The taker acknowledges in parts** the carrier accepts and tells the giver how far it has the stream without
   a gap. It takes what comes in whatever order.
5. **The new device opens its address before the giver deposits.**
6. **If nothing was confirmed for as long as the carrier keeps a document, the giver lays out again** from what
   was confirmed. It goes by what the taker has, not by what it sent.

## What the tests hold

| Relations, characters each | Documents | of them the directory | Most waiting at once |
|---|---|---|---|
| 30 × 23,000 | 14 | 1 | 14 |
| 100 × 23,000 | 46 | 1 | 46 |
| 300 × 23,000 | 136 | 2 | 80 |
| 30 × 50,000 | 27 | 1 | 27 |
| 100 × 50,000 | 90 | 1 | 80 |
| 300 × 50,000 | 270 | 2 | 80 |

(17 entries per relation; the two sizes are what a second device needs of a contact in the library, measured
with one to three contacts, and one encounter with its originals in `log-foundation`. The tests run the first
four rows.)

- **Both on**: everything arrives, nothing is refused, nothing expires, and the new device writes in every log
  with effect. To let it in cost one entry in the directory and one in every log.
- **The first relation can be used after the directory and one more document**; the relations asked for first
  come first; the new device knows from the directory how many there are.
- **Another order of arrival** gives the same; what the giver writes meanwhile goes to the end of the stream.
- **The giver goes off in the middle**: what has arrived can be used; the rest comes when it is on again.
- **The taker goes off**: the giver lays out 80 and keeps the rest; nothing is refused.
- **The taker is off for more than seven days**: what waited is gone; the giver lays it out again; all arrives.
- **The giver is lost in the middle**: the new device takes over with what it has (`recover`, with the logs it
  holds) and knows from the directory how many relations it lacks. Nobody holds those: they are gone. It goes by
  its own replica of each log and takes nothing in from elsewhere: a note the giver wrote and never handed on is
  not there. A log it names and has nothing of is missing, not found.
- **In a missing log the lost device still writes with effect.** Nothing was written there. If the log turns up
  and is taken over (`adopt`), what the new device has of it when it writes the change stays, also what the lost
  device wrote in other hands; only what comes beside the change has no effect.
- **The manager's step reads the control keys from the log**, not from who is said to hold them: a control key
  it does not hold is dropped with the root key, whenever it turns up. The step can be taken again and then
  finds nothing to do.
- **What the one who runs the carrier sees**: documents of one size between two addresses, and their number.
  The number says how much, not how many relations: 100 relations and 50 of twice the size give the same.

## The states of the stream

An **entry** the giver has is in no document, or in exactly one. A **document** is `ready`, `out` or `confirmed`,
and has the time it was last deposited. Nothing else is kept: there is no count of what was sent and no clock
for the window. Every step is worked out first and taken over as a whole; a step that cannot be taken changes
nothing.

| What | When | Becomes |
| --- | --- | --- |
| entry, in no document | packing (`takeIn`, `more`); it fits a document, and its log's keys have the taker | in a new document at the end, `ready` |
| entry, in no document | it does not fit a document alone | stays; `stuck` names it; nothing after it in that log is packed |
| entry, in no document | its log's keys do not have the taker | stays, until they do; it was in no document, so it does not count as `withheld` |
| entry, in a document | the document is about to go out and its log's keys no longer have the taker | in no document (`withheld`) |
| document, `ready` | giver's turn; the directory has the taker; fewer than 80 are `out`; lowest number first | `out`, at now |
| document, `ready` | giver's turn; the directory does not have the taker | stays (`stopped`); nothing is deposited |
| document, `out` | the taker's word names it (`upTo`, `also`) | `confirmed` |
| document, `out` | out for longer than the carrier keeps a document (its own time) | `ready` |
| document, `confirmed` | anything | `confirmed` |
| taking in | any entry, those it would write included, fits no document (tried on a copy) | nobody is taken in; nothing is written |

What holds after every step, in any order of steps (`the steps of the stream in any order`: eight runs drawn by
lot with turns, pauses, notes, a log closed and opened again, and one with the new device removed on the way):

- at most 80 documents wait at the carrier, none twice, none refused, none larger than a document may be;
- an entry is in the document that is said to have it and in no other;
- what waits at the carrier is not `ready`;
- after a removal the giver deposits nothing;
- with both on and time enough, the new device has every entry the giver has, and can write in every log.

- **The new device is removed while it is taken in**: once the giver's directory has the removal it deposits
  nothing more. **What already waits at the carrier still reaches the removed device**, at most the window of
  80 documents: the giver cannot take it back.
- **Sizes are bytes as they go out** (the JSON text in UTF-8, of the whole document).
- **What waits is kept by the pair** of sender and recipient, whatever the two are called.

## A device goes on with what it has of a log

What a device has of a log says nothing of what was written there and has not reached it. Its directory may know
more: a manager that took logs over said so there, in one entry, with the control keys it made. The device that
goes on drops what stands in its replica and it does not hold, and by name every control key its directory names
for the log and its replica does not show. A key dropped so counts for nothing the device has not seen, whenever
those entries arrive. Each case is a test under `a device goes on with what it has of a log, after others managed
before it`; "found" there means: by all that was ever written, its control key alone stands, it writes with
effect, no lost device does (neither with a control key it held), and the step taken again writes nothing.

| The log | What the device has | Outcome |
| --- | --- | --- |
| nobody took over before | the log | found |
| another device took over before | a replica that shows it | found |
| another device took over before | the directory knows, the replica does not show it | found; that control key is dropped by name |
| opened after a taking over, by the device that took over | the log, handed over whole | found |
| opened between two takings over; and one opened before both | replicas that show neither | found; both control keys dropped by name |
| the device itself took over before | the log | found; nothing written where nothing changed |
| the earlier manager took over only some logs | both | found, each by what stands there |
| named, and the device has nothing of it; or not listed in its directory | nothing | missing; nothing written |
| another device took over before | neither the directory nor the replica knows | found by what it knows: **the earlier control key stands beside its own** until the step is taken again with those entries |

The last line is the limit: nothing tells a device what neither its directory nor its replica has. A rule made
wrong on purpose (`drops only the control keys it sees`) turns the third line into the last.

## Ways that are wrong on purpose

| Way | What happens |
|---|---|
| No window, the taker off | 300 relations: the carrier refuses every document past 100, the giver holds all as deposited, and with both on again nothing more comes until seven days have passed |
| An answer per log, the taker off | 300 answers, 100 kept, the rest refused without a word; and the count of the documents is the number of relations |
| Lets in after handing over | every relation is there and none can be used until the last documents |
| Deposits before the other opened | nothing is kept, and the giver holds it as deposited |
| Hands on after a removal | a note written after the removal reaches the removed device |
| One clock for the window | documents deposited later are deposited a second time while they still wait, and the carrier refuses |

## Limits

- No network and no clock of its own: counts of documents and turns, not seconds. No signatures, no encryption;
  the size of a document is the size of its entries as text.
- The pairing itself (a code, a value to compare, the secret) is not modelled: the new device starts with the
  genesis of the directory and an opened address.
- One giver. A log the giver does not hold (a third device opened it and was not heard of) is not in the stream;
  it comes from that device, which lets the new one in there (`tests/log-enter.test.ts`).
- The taker does not judge what it takes beyond the rule set of each log; a giver that withholds a log is not
  told apart from one that is slow.
- An entry larger than a document is not sent in parts: there is no such way here, and the log stops at it.
- A document that is too large for the recipient and is dropped there (measured at the mediator) is not
  modelled: every document here has the size that goes through.
- What the carrier can read from times, and from the addresses of the relations the new device opens afterwards,
  is not looked at here. (For devices in use: `OPERATOR.md`.)
