# What the log costs as it grows

A bench beside the foundation (`../log-foundation/FOUNDATION.md`). The foundation works every answer out anew from
all entries: that is right for showing what holds, and it says nothing of cost. This bench asks what the same
answers cost when the log is long and has many writers, and what an index that is kept while entries come in
changes. It fixes no format and is no part of a library.

Tests: `tests/log-cost.test.ts` (26). The table below: `MEASURE=1 pnpm vitest run tests/log-cost.test.ts -t "the table"`.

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
   the length of the log; in strands the numbers kept per entry do not grow with the number of contacts.

## Measured

One run each, Node 24.21, one laptop, wall time. No signatures, no storage, no network: only the work on the
graph. Replicas for the foundation's columns are filled without the checks of `take`.

One strand, every entry names all heads its writer had seen:

| entries | writers | lanes | foundation: heads (once per new entry) | one "before" | one page of 50 | index: build all | per entry | one page of 50 | clock numbers |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1,000 | 5 | 5 | 0.9 ms | 0.5 ms | 3.4 ms | 6 ms | 6.2 µs | 0.96 ms | 4,991 |
| 10,000 | 5 | 5 | 6.6 ms | 5.2 ms | 25.8 ms | 36 ms | 3.6 µs | 0.30 ms | 49,991 |
| 100,000 | 5 | 5 | 176.7 ms | 54.0 ms | 284.9 ms | 151 ms | 1.5 µs | 0.23 ms | 499,991 |
| 10,112 | 500 | 512 | 7.4 ms | 3.2 ms | 20.7 ms | 51 ms | 5.0 µs | 0.76 ms | 4,886,901 |
| 101,113 | 500 | 638 | 160.8 ms | 64.9 ms | 591.7 ms | 793 ms | 7.8 µs | 1.41 ms | 57,544,525 |
| 20,232 | 1,500 | 1,540 | 16.4 ms | 5.3 ms | 74.1 ms | 213 ms | 10.5 µs | 2.79 ms | 28,502,550 |

A personal log in strands, 4 devices; two entries in a thousand are entries of the devices' strand:

| entries | contacts | one index over all: lanes | its clock numbers | index per strand: clock numbers | build |
|---:|---:|---:|---:|---:|---:|
| 20,041 | 30 | 130 | 2,517,900 | 167,744 | 153 ms |
| 20,404 | 300 | 961 | 16,252,451 | 648,422 | 361 ms |
| 102,204 | 300 | 974 | 95,024,638 | 3,670,902 | 2,175 ms |

## What follows

1. **The foundation as written does not carry a long log.** At 100,000 entries every new entry costs a pass for
   the heads (about 0.17 s), every "before" a walk over the ancestors, every page of an answer a pass and a sort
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
   at 100,000 entries. The same amount in strands with an index per strand: 3.7 million. Both are small. One index
   over a log in strands is the costly case (95 million): every device opens a lane in every strand. So strands
   need their own index and an explicit tie to the devices' strand, and an entry of the devices' strand that is to
   stand after the strands must name their heads: with 300 contacts that is ten entries each time.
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
