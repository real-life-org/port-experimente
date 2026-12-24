# What the log costs as it grows

A bench beside the foundation (`../log-foundation/FOUNDATION.md`). The foundation works every answer out anew from
all entries: that is right for showing what holds, and it says nothing of cost. This bench asks what the same
answers cost when the log is long and has many writers, and what an index that is kept while entries come in
changes. It fixes no format and is no part of a library.

Tests: `tests/log-cost.test.ts` (31). The table below: `MEASURE=1 pnpm vitest run tests/log-cost.test.ts -t "the table"`.

## What is here

- `index.ts`: an index kept beside a replica. For every entry its height, and a clock: per lane, how far the
  entry's ancestors reach. A lane is a chain of entries of one writer, each after the one before; a writer that
  writes beside its own last entry opens another lane. With it: the heads without a pass over the log; "is this
  entry before that one" from one number; a page of what an asker lacks without looking at what it has.
- The same for a log in strands (`strands`, `addS`, `beforeS`): one index per strand, and what ties a strand to the
  strand of the devices. A clock is then as long as its own strand has lanes.
- `shapes.ts`: logs made up for measuring, from a seed. One strand with several writers that have each seen only
  part; a writer away for a while; two writers under one name; a personal log in strands (one per contact, and the
  devices' strand).

## What the tests hold

1. **The index answers what the foundation answers.** Heads, heights, "before" for every pair, and every page of
   an answer for several askers and page sizes, on logs with entries beside one another, with a writer beside its
   own last entry, with joins, and with the entries arriving in another order.
2. **In strands**: "before" within a strand, and between a strand and the devices' strand in both directions.
   Between two other strands the index answers `undefined`: it does not know, and says so.
3. **A check says when it was not asked.** A check has three outcomes: holds, fails (with the first case), not
   asked. A line has no two entries beside one another; the check of "before" on it is `not asked`, not passed.
4. **Wrong on purpose fails where named.** One lane per writer whatever the writer had seen: fails where two
   writers share a name, holds where they do not. What a device entry had seen of the strands dropped: fails at
   "strand before devices".
5. **Cost in steps** (counted, the same in every run): a new entry costs the same at 400 entries as at 1,600;
   "before" is one step where the foundation looks at every ancestor; a page costs by lanes and page size, not by
   the length of the log. In strands, what an entry of a contact's strand keeps does not grow with the number of
   contacts; what an entry of the devices' strand keeps does (it had seen every strand), and a test holds that
   too.
6. **The bounds are kept.** A page of no size or of half an entry is refused as the foundation refuses it, and a
   page is a copy. A log in strands is made for 1 to 16 devices (an entry names the heads of its strand and of the
   devices' strand, at most one per device each, and 32 in all); beyond that the generator refuses. An entry the
   index of the strands does not keep is an error in every run, never a smaller index.

## Measured

One run each, Node 24.21, one laptop, wall time. No signatures, no storage, no network: only the work on the
graph. Replicas for the foundation's columns are filled without the checks of `take`.

A number is one place of a clock, four bytes; every clock has a buffer exactly as long as itself (a test holds
that). The megabytes below are these buffers alone: what the entries, maps and lists of the index take beside
them is not counted.

One strand, every entry names all heads its writer had seen:

| entries | writers | lanes | foundation: heads (once per new entry) | one "before" | one page of 50 | index: build all | per entry | one page of 50 | clock numbers |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1,000 | 5 | 5 | 0.6 ms | 0.3 ms | 2.6 ms | 3 ms | 3.1 µs | 1.18 ms | 4,991 |
| 10,000 | 5 | 5 | 8.3 ms | 3.3 ms | 20.1 ms | 18 ms | 1.8 µs | 0.74 ms | 49,991 |
| 100,000 | 5 | 5 | 105.8 ms | 62.4 ms | 277.8 ms | 138 ms | 1.4 µs | 0.72 ms | 499,991 |
| 10,112 | 500 | 512 | 6.7 ms | 3.0 ms | 23.2 ms | 46 ms | 4.5 µs | 1.27 ms | 4,886,901 |
| 101,113 | 500 | 638 | 116.7 ms | 89.2 ms | 499.2 ms | 719 ms | 7.1 µs | 1.90 ms | 57,544,525 |
| 20,232 | 1,500 | 1,540 | 15.6 ms | 4.9 ms | 73.4 ms | 220 ms | 10.9 µs | 2.63 ms | 28,502,550 |

Both pages check their size and hand out copies of the entries.

A personal log in strands, 4 devices; two writes in a thousand are entries of the devices' strand, each bound to
the heads of all strands in as many entries as that takes:

The numbers of the device entries are their own clocks in the devices' strand (the genesis among them) and what
each had seen of every strand; the numbers of the contact entries are their clocks in their strands and what each
had seen of the devices' strand.

| entries | of them in the devices' strand | contacts | one index over all: lanes | its clock numbers | index per strand: numbers of the contact entries | numbers of the device entries | build |
|---:|---:|---:|---:|---:|---:|---:|---:|
| 20,041 | 82 | 30 | 130 | 2,517,900 | 157,609 | 10,135 | 104 ms |
| 20,404 | 445 | 300 | 961 | 16,252,451 | 154,281 | 494,141 | 420 ms |
| 102,204 | 2,425 | 300 | 974 | 95,024,638 | 792,841 | 2,878,061 | 2,292 ms |

## What follows

1. **The foundation as written does not carry a long log.** At 100,000 entries every new entry costs a pass for
   the heads (about 0.1 s), every "before" a walk over the ancestors, every page of an answer a pass and a sort
   (0.3 to 0.6 s). Catching up 100,000 entries in pages of 50 is 2,000 pages: by these numbers ten to twenty
   minutes of the giver's work (reckoned, not run). None of this is a property of the log; it is how the bench
   asks.
2. **An index kept alongside takes the growth out.** A new entry costs microseconds, a page a few milliseconds,
   whatever the length. The whole index of 100,000 entries is built in under a second.
3. **What grows instead is the number of lanes.** A clock holds one number per lane. Five writers and 100,000
   entries: 2 MB. 500 writers and 100,000 entries: 57.5 million numbers, 230 MB. 1,500 writers: 114 MB at 20,000
   entries already. Clocks kept whole per entry do not carry a group of many hundred members with several devices
   each; that needs clocks kept only at intervals, or only where they change. Not built here.
4. **For a personal log, strands are not what makes it cheap.** One strand and five writers: 0.5 million numbers
   at 100,000 entries. The same amount in strands with an index per strand: 0.8 million for the entries of the
   contacts' strands, about 8 per entry whatever the number of contacts, and 2.9 million for the 2,425 entries of
   the devices' strand, each of which keeps how far it had seen every one of 300 strands. Both are small (2 MB
   and 15 MB). One index over a log in strands is the costly case (95 million, 380 MB): every device opens a lane
   in every strand. So strands need their own index and an explicit tie to the devices' strand; an entry of the
   devices' strand that is to stand after the strands must name their heads (with 300 contacts and 4 devices,
   about a dozen entries each time), and what it keeps grows with the contacts.
5. **A join can break a lane.** 638 lanes for 500 writers: a join names the first 32 heads, and its writer's own
   last entry need not be among them. A join should name its writer's last entry first.
6. **500 heads at once** take 16 joins before one entry can name what is left.

## Limits

- Times are one run on one machine and move by a factor of two between runs; the steps and numbers do not.
- What an entry does (the rule sets, `../log-foundation/rules.ts`, `keeps.ts`) is not measured. Judging is where
  strands may save most: reading one contact's history without the others. That is the next measurement.
- Held entries are the replica's; the index is handed entries whose predecessors it has.
- A page by name (`want`, `only`, the repair of the exchange) is not in the index.
- Bringing two strands together is not modelled; "before" between two contacts' strands is not answered.
- The shapes are made up. How much writers see of one another (`sync`) is a guess, not an observation.
