# What orders the entries of different logs

Bench: `strands.ts`, tests `tests/log-strands.test.ts` (13 tests). Real holders of the published library
(`@real-life/trust-protocol` 0.51.0), unchanged, driven through the routine of `log-foundation/encounter.ts`.

## The question

`log-foundation/ENCOUNTER.md` shows that a second device which applies the person's log comes to the same holder
as the acting device, as long as nothing happens at the same time. There the person has one log, and the log is
the order.

With a log for each relation (`MANY.md`) each log orders its own entries. Nothing orders an entry of one log
against an entry of another. A device that gets the logs applies them in some order of its own. Does the holder
still come out the same?

The logs here are plain graphs. Who may write is not asked (`side.ts`, `RELATION.md` ask that). One device acts;
nothing happens at the same time.

## The run

The person founds (personal log), meets Bea (log `bea`), meets Cy (log `cy`), and talks with both in turns: a
message out and one back, twice each. Every act and every document taken in is an entry in the log of its
relation, with the device's time. An act carries a fresh seed in its entry; a document taken in carries none, the
routine of the foundation derives its seed from the entry's id. A second device with an empty holder gets the logs whole and
applies them. Compared: the whole stored state of the two holders, what each entry came to, and what the holder
shows for each contact.

Every observation has three outcomes: the same holder, another holder, or not determined (the second device did
not apply every entry the first did).

## One holder for all logs

| The second device applies | The relations interleave in time | All of Bea lies before Cy |
|---|---|---|
| all entries by their time | same | same |
| all entries by the count of the acting device | same | same |
| personal, `bea`, `cy` | **differs**: Cy shows as `outgoing`, every receipt of Cy is refused | same |
| personal, `cy`, `bea` | **differs**: Bea shows as `outgoing`; receipts refused in both logs | **differs**: Bea `outgoing` |
| `bea`, personal, `cy` | (not asserted) | **differs**, both contacts confirmed |
| only personal and `bea` | not determined | |

Where it differs, the second device can still write and the friend takes the message.

The cause is the one named in `ENCOUNTER.md`: the library's time does not go back, and what a device sends
depends on the holder's state at that moment. A log applied after another runs its older entries late and from
another state, so the documents the second device would have sent are not the ones the friend's receipts name.
What is new here: this needs no second acting device. One device, acting in two relations in turns, is enough,
because the logs no longer hold the order in which it acted.

### The time of the entries is not that order

The acting device's clock is set back between the two encounters. Its own holder goes on (the library raises the
time). A second device that sorts by the entries' time puts Cy's entries before Bea's later ones:

| The clock | By the time of the entries | By the time, the count between equal times | By the count of the device |
|---|---|---|---|
| goes on (the run above) | same | same | same |
| set back five minutes | **differs**: receipts of Cy refused | **differs**, the same way | same |
| set back two hours | **differs**: the scan is refused (`stale-issuance`), the second device has no contact Cy | **differs**, the same way | same |
| stands: every entry carries the same time (all clocks, the friends' too) | **differs** (in the holder's record of acts; both contacts confirmed) | same | same |

The count is a number the device raises with every entry it writes, over all its logs, and puts into the entry.
Entries with the same time are applied log after log: the time says nothing about them. A count that only decides
between equal times mends that case and no other.

## A holder for each relation

The other way to need no order between logs: every relation has its own holder, which gets the founding and then
only the entries of its own log (`ENCOUNTER.md` tried this with entries sorted by who wrote them; here the
entries stand in the log of the relation).

- The person scans, or the person shows a card and accepts. The card shown stands in the log of the relation
  that comes of it: that log begins with the card.
- A second device builds the holders in either order. Every holder is the same as on the acting device, nothing
  is refused, both contacts are confirmed, and both friends take what the second device writes.
- Run wrong on purpose (a holder begins without the founding), no holder is the same.
- Joining the two contacts is refused (`unknown-contact`): the holder of one relation does not know the other
  contact. What needs two relations at once does not run this way.

## What follows

With one log for each relation, something has to hold the order across logs, or the state has to be kept apart
by relation. Three ways, none chosen here:

1. **The entries' time.** Shown to work only where every entry has a later time than the one written before it.
   Fails without any fault of the user when the clock goes back, and when two entries carry the same time (a
   device writes several entries within a millisecond). The count as a rule between equal times mends the second
   and not the first.
2. **A count of the writing device in every entry.** Holds for one acting device, clock or not. The count in a
   log of a relation tells whoever reads that log how many entries the device wrote elsewhere in between. In logs
   only the person's own devices read, nobody else learns it. In a log others read it would say how active the
   person is in other relations.
3. **State by relation.** No order is needed, and nothing in one log speaks of another. The library keeps one
   state for a person today; recognising a friend met before and joining two contacts work across relations.

## Not shown

- Two devices of the person acting apart: not run, so not determined here. Each device has its own count; two
  counts are two lines, and nothing in them orders an entry of one device against an entry of the other. The
  limit of `ENCOUNTER.md` stands for every way named above.
- An explicit sequence names every log the device has exactly once; `replay` refuses any other before it applies
  anything.
- Whether the library can keep its state by relation. The bench runs several holders side by side.
- Recognising a friend met before, with a holder for each relation.
- An act in the personal log after a holder of a relation began (the bench refuses it as not tried).
- A card shown that nobody scans, and the log that began with it.
- Removing a contact, trust, groups.
- Who may write; lost contents; the carrier.
- No time is measured.

## Counter-checks

Each of these, put into `strands.ts` by hand, turns tests red: one log after the other silently sorted by time
(2), the count read as time (3), the time read as count (3), the count between equal times left out (1), the
check of the sequence's names left out (1), one holder behind the holders of the relations (2).
A holder without the founding is a switch of the bench with its own test.
