# A star in pages: what a round costs

Measured with the bench of `PAGES.md` on a laptop (Node 22.20.0, two runs, times in the bench's own sender and
receiver, not in the library and not in the app):

`MEASURE=1 npx vitest run tests/star-pages-measure.test.ts`

One person whose contacts are the n receivers: each gets the list of the n - 1 others (a receiver is not on its
own list). Then one contact is admitted, with a pair and a first star of its own, and one is removed. Sizes are sealed
envelopes as JSON, not packed for the wire. Every timed step is checked outside the timing: the pages were taken, the
receiver holds as many as were sent, and it finds exactly the other contacts, the new one included.

| | 30 contacts | 100 contacts | 300 contacts |
|---|---:|---:|---:|
| Pages per contact at the first delivery | 8 | 8 | 12 to 16, median 14 |
| First delivery to all: documents | 240 | 800 | 4,321 |
| First delivery to all: size | 0.73 MB | 2.42 MB | 13.09 MB |
| First delivery to all: time | 0.9 to 1.0 s | 2.3 to 2.5 s | 11 to 12 s |
| A contact is admitted: its own first star, documents | 8 | 8 | 14 |
| A contact is admitted: pair and first star, time | 30 ms | 25 to 31 ms | 36 to 43 ms |
| A contact is admitted: to the n before it, documents | 30 | 100 | 316 (16 of them get the two halves of a split page) |
| A contact is admitted: to the n before it, time | 0.10 to 0.11 s | 0.35 to 0.37 s | 1.3 s |
| A contact is removed: documents to the n that stay | 30 | 100 | 300 |
| A contact is removed: time | 0.10 s | 0.34 s | 1.2 to 1.3 s |
| Receiver takes its first star | 9 to 11 ms | 9 ms | 14 to 16 ms |
| Receiver looks for the person's contacts on all pages it holds | 15 to 18 ms | 50 to 54 ms | 290 to 320 ms |
| Receiver takes the changed page of an admission (one document) | 1.5 to 1.8 ms | 1.0 to 1.1 ms | 1.0 to 1.1 ms |

Times are the lower and the higher of two runs on the same laptop (its load was not controlled); counts and sizes were
the same in both.

Observations:

| Observation | Outcome |
|---|---|
| A change travels as one document per contact, two where a page splits for that contact (16 of 300 here) | yes |
| A new contact gets as many documents as the person has pages for it (8, at 300 contacts 14) | yes |
| The sender's time for a round grows faster than the number of contacts | yes: it places every contact for every pair (n times n keyed hashes) and seals n documents; 1.3 s at 300. A sender that keeps the place of each contact per pair would save the first part. Not built |
| The receiver's time to look for the contacts it knows grows with pages times anchors | yes: about 300 ms for 300 anchors on 15 pages, because this bench looks on every page again. Only the changed page has a new key; looking there alone is 300 keyed hashes, as for a whole list today. Not built |
| The receiver's time for the two halves of a split page | undetermined: the receiver measured got one document in both runs |
| These times hold in the library or in the app | undetermined: nothing here runs there |
