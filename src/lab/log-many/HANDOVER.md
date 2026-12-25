# A device takes another in, through a carrier that keeps little

`handover.ts`, `tests/log-handover.test.ts` (22). The device that manages lets a new device in and hands it the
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
  holds) and knows from the directory how many relations it lacks. Nobody holds those: they are gone.
- **What the one who runs the carrier sees**: documents of one size between two addresses, and their number.
  The number says how much, not how many relations: 100 relations and 50 of twice the size give the same.

## Ways that are wrong on purpose

| Way | What happens |
|---|---|
| No window, the taker off | 300 relations: the carrier refuses every document past 100, the giver holds all as deposited, and with both on again nothing more comes until seven days have passed |
| An answer per log, the taker off | 300 answers, 100 kept, the rest refused without a word; and the count of the documents is the number of relations |
| Lets in after handing over | every relation is there and none can be used until the last documents |
| Deposits before the other opened | nothing is kept, and the giver holds it as deposited |

## Limits

- No network and no clock of its own: counts of documents and turns, not seconds. No signatures, no encryption;
  the size of a document is the size of its entries as text.
- The pairing itself (a code, a value to compare, the secret) is not modelled: the new device starts with the
  genesis of the directory and an opened address.
- One giver. A log the giver does not hold (a third device opened it and was not heard of) is not in the stream;
  it comes from that device, which lets the new one in there (`tests/log-enter.test.ts`).
- The taker does not judge what it takes beyond the rule set of each log; a giver that withholds a log is not
  told apart from one that is slow.
- A document that is too large for the recipient and is dropped there (measured at the mediator) is not
  modelled: every document here has the size that goes through.
- What the carrier can read from times, and from the addresses of the relations the new device opens afterwards,
  is not looked at.
