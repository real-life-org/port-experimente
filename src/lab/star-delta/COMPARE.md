# A star as base and supplement, beside the star in pages

A second form for the list a person sends each contact, built to be compared with `../star-pages/` on the same
sequences. Nothing here is in the library.

## The form

- **Base**: the whole list of one pair, blinded, filled up to a multiple of 256. It has room for 32 fillers beyond
  the list, so the step is passed at 224 contacts, not at 256.
- **Supplement**: names one base and says all that differs from it: 32 places for what is added, 32 for what is
  struck, always all filled. It is never a step from the supplement before. Whoever holds the base and the newest
  supplement holds the list.
- A strike that strikes nothing names a filler of the base.
- A difference of more than 32 additions or 32 strikes: a new base.
- A version names what it replaces and, in the places left, the versions just below. In a line of versions (one
  device, or devices that have met and issued since) up to three lost in a row do not leave an older one standing.
  Where the versions of several devices were joined, the places do not reach every branch.
- A copy of a version that is held beside others is answered with what stands beside it.
- Versions replace the versions they name (4 places), as in the pages. Two devices that send without knowing of each
  other stand side by side at the receiver; the receiver shows what either says.
- A supplement whose base is not there waits and replaces nothing. The receiver says which base it misses, and the
  sender sends it again.

The list of two devices and what they learn from each other are those of the pages bench, with one page.

## Observations

Each is a test in `tests/star-compare.test.ts` or `tests/star-delta.test.ts`. yes / no / undetermined.

| Observation | pages | base and supplement |
|---|---|---|
| A change sends one document of fixed length to each contact | yes, while no page runs over; a page that passes 32 contacts goes out as its two halves | yes, while the difference from the base fits (32 additions, 32 strikes); the 33rd of a kind sends the whole list to each |
| Removing costs as little as adding | yes | yes (same limit) |
| The removal is lost, nothing sends it again, changes follow elsewhere: the removed contact goes away | **no** (20 changes on another page, still shown) | **yes** with the next change, in a line of versions with the base there: at most three versions in a row lost, and the removal needed no new base |
| The same, more than three versions lost in a row, or the lost version joined the versions of two devices | no | no, until something the receiver says reaches the sender (it says it again at every arrival and every copy) |
| The same, and the lost removal was a new base | does not arise | no: the next supplements wait for the base, the removed contact stays until what the receiver says reaches the sender and the base is sent again |
| The receiver holds a version, the next is lost with what the receiver says, a third arrives: the receiver shows the list | **no** (a page names only what the device stands at; it could name more, not built) | **yes** (a supplement names the versions just below, in places that are filled anyway) |
| The last document is lost and nothing changes after it: the receiver shows the list | no | no |
| Two devices send before they know of each other: neither is refused | yes | yes |
| Two devices, one removes, the other removes and meets anew: the meeting stays | yes; no with one more removal on the first | the same (the list is joined by the same stand-in) |
| A receiver back from a backup agrees after one more change anywhere | no (only on that page) | yes, once what it says has reached the sender |
| A contact who knows nobody tells the removal of a contact that is in the base from an addition | no (two versions of a page share no value) | **yes** (it changes one strike; an addition changes none, and so does the removal of a contact added since the base) |
| What an operator counts at a new contact depends on the size of the list | yes (number of pages) | only by the step of the base, as today |
| An acknowledgement or a way to send again is needed for the last document | yes | yes |
| What the receiver remembers of replaced versions has a bound | no | no |
| A list of any length has a form | yes, up to 32 contacts on one place of 16 bits | no: a base is one document, 1,248 contacts at most (the library's star travels in chunks; not built here) |

Undetermined in both: what an operator reads from the documents of several accounts over time; a device that is
lost; reports and acknowledgements as documents of fixed length; the transition from today's list.

## Lengths in this bench

Sealed JSON before transport, `MEASURE=1 npx vitest run tests/star-compare.test.ts -t lengths`:

| | page | supplement | base |
|---|---|---|---|
| 100 contacts | 3,029 B | 5,106 B | 17,033 B |
| 300 contacts | 3,029 B | 5,106 B | 33,076 B |

Computed from these, per change to every contact:

| | today (whole list) | pages | base and supplement |
|---|---|---|---|
| 100 contacts | 1.70 MB | 0.30 MB (one page each; two where a page runs over) | 0.51 MB; a new base at the latest with the 33rd change of one kind: 1.70 MB then |
| 300 contacts | 9.92 MB | 0.91 MB | 1.53 MB; 9.92 MB then |
| first exchange with a new contact, 100 / 300 | 17 KB / 33 KB | 24 KB (8 pages) / 45 KB (15 pages) | 17 KB / 33 KB |

A supplement of 16 and 16 places would be about as long as a page and need a new base twice as often. Not built.

## What this does not show

- No acknowledgement, no retry, no log, no mediator, no app.
- The list of two devices is joined by a count per anchor: a stand-in in both benches, not the rule of the library.
- The strikes of a supplement let a contact count the removals from a base over time. Whether that is acceptable is
  a question for the person who decides, not a finding of the bench.
