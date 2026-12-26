# A star in pages: what a round costs

Measured with the bench of `PAGES.md` on a laptop (Node 22.20.0, one run, times in the bench's own sender and
receiver, not in the library and not in the app):

`MEASURE=1 npx vitest run tests/star-pages-measure.test.ts`

One person with n contacts and a pair with each. Sizes are sealed envelopes as JSON, not packed for the wire.

| | 30 contacts | 100 contacts | 300 contacts |
|---|---:|---:|---:|
| Pages per contact at the first delivery | 8 | 8 | 12 to 16, median 15 |
| First delivery to all: documents | 240 | 800 | 4,352 |
| First delivery to all: size | 0.73 MB | 2.42 MB | 13.18 MB |
| First delivery to all: time | 1.2 s | 3.7 s | 17.4 s |
| Admit one contact, to all: documents | 30 | 100 | 315 |
| Admit one contact, to all: time | 0.13 s | 0.56 s | 2.8 s |
| Remove one contact, to all: documents | 30 | 100 | 300 |
| Remove one contact, to all: time | 0.13 s | 0.54 s | 2.9 s |
| Receiver takes its first star | 14 ms | 11 ms | 30 ms |
| Receiver looks for n anchors on all pages it holds | 22 ms | 74 ms | 630 ms |
| Receiver takes one changed page | 1.7 ms | 1.9 ms | 8.9 ms |

Observations:

| Observation | Outcome |
|---|---|
| A change travels as one document per contact (two where a page splits: 15 of 300 here) | yes |
| The sender's time for a round grows faster than the number of contacts | yes: it places every contact for every pair (n times n keyed hashes) and seals n documents; 2.8 s at 300. A sender that keeps the place of each contact per pair would save the first part. Not built |
| The receiver's time to look for the contacts it knows grows with pages times anchors | yes: 630 ms for 300 anchors on 15 pages, because this bench looks on every page again. Only the changed page has a new key; looking there alone is 300 keyed hashes, as for a whole list today. Not built |
| These times hold in the library or in the app | undetermined: nothing here runs there |
