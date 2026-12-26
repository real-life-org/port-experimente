# A star in pages of fixed size

Test bench for a proposal, not for anything the library does. Today a holder sends its whole blinded contact list to
every contact whenever the list changes. The proposal: the list lies in pages of 32 places, and only the page that
changed travels. This bench builds the pages with the library's sealing and blinding and runs the rules of sender and
receiver. This part has **one sender device and one receiver**; two and three devices of one person follow in a
second part.

Run: `npx vitest run tests/star-pages.test.ts`

## The form

- A **page** has 32 places and is always full: what is no contact is a filler of the same form. A star starts with
  8 pages, named `000` to `111`.
- **Where a contact lies** follows from a keyed hash of its anchor, under a key per pair that only the sender's
  devices can derive. A page that runs over is split in two by the next bit and never joined again.
- A **version** of a page is one document per contact: the page name (written at one width), 32 blinded values in
  order, and four places for the versions it replaces (`over`), always all filled. Salt, fillers and the id follow
  from the page, its anchors and what it replaces alone. There is no counter and no name of a device.
- **Receiver:** holds the versions nobody replaced and remembers, for every version named in an `over`, which pages
  named it. One rule decides whether a version is replaced, held or arriving: the pages that named it cover its page.
  A page that was split is therefore replaced when both halves are there. It shows the union of what it holds and
  tells the sender what it holds on a page when that is more than one version or when a replaced version arrives.
  A version that waits for its other half is not told when that half's sibling arrives; it is told beside any other
  arrival, and when a copy of it arrives.
- **Sender:** issues a version when a page looks different from the version it issued last. `over` names what the
  page stands at. Told that the receiver still holds a version the sender knows as replaced, the next version names
  it again; told of a version it does not know (it was restored from a backup), the next version replaces it.

Code: `form.ts` (document, checks), `receiver.ts`, `sender.ts`, `run.ts` (what travels between them).

## Observations

| Observation | Outcome |
|---|---|
| A new contact gets eight documents of one length and finds exactly the contacts it knows | yes |
| Admitting and removing a contact each send one page, of the same length as every other document | yes |
| A page that returns to an earlier list is a new version, and the receiver ends at it | yes |
| The same state gives the same documents on a second device of the same seed | yes |
| The sealed bytes of the same document are the same | no: `seal` draws a fresh key; the receiver knows the version by its id |
| A page that runs over travels as its two halves; the old page counts until both are there | yes |
| The old page and the two halves end at the list in each of the six orders | yes |
| A page name of another depth changes the length of the document | no, with the name written at one width (it did by one byte before) |
| Any order of 24 steps (contacts come and go, issue, any envelope arrives at any time and again, both sides backed up and restored; 120 generated orders), then everything arrives: the receiver shows the sender's list | yes |
| In those orders the receiver never holds a version beside versions that replace it | yes |
| One device, nothing lost, in order: the sender is never told anything | yes |
| The receiver is restored and the old copies are gone: it is level again without a change on that page | **no, named limit**: nothing travels, so nothing tells. With the next change of the page one report and one more version bring it level |
| The receiver is restored to before a split: a change in one half brings both halves level | yes |
| The sender is restored: it sends again what it stands at, learns what the receiver holds and replaces it; every envelope arrives once; also after a split whose halves both arrived (nine pages before, eight after) | yes |
| The sender is restored while one half of a split is still on its way; every envelope arrives once | yes: the copy of the page from before the split is answered with the half held beside it |
| The receiver is restored to between the two halves and the copies are gone: a change in the half it has brings the other level too | yes: it tells the page it still waits on, and the other half names it again |
| Nothing is restored and every envelope arrives exactly once, in any order (60 generated orders): the receiver ends at the list | yes |
| More than 32 contacts on one place of 16 bits | **no, named limit**: nothing is sent and nothing changes (the bench throws); with 32 the page is sent |
| More versions to replace than a version has places for: a second version follows that replaces the first and the rest; both of the usual length; either order | yes |
| The receiver can tell a filler from a contact it does not know | no |
| Two contacts find a common contact on the same page | no: on the same page for 3 of 24 common contacts here, as chance has it with 8 pages |
| Nothing that arrives makes the receiver throw; what is not a version of the contact changes nothing (26 broken arrivals, each with its reason) | yes |
| The orders above with every envelope arriving again in every round stand for orders where each arrives once | no: checked apart, see the rows that say "arrives once" |
| Two and three devices of one person; a version the device does not know on a page above its own | undetermined, second part |
| How long the receiver remembers what was replaced, with a fixed bound per page | undetermined: it remembers everything here |
| The report from receiver to sender as a sealed document, and what its length shows | undetermined: it is a plain value here |
| Acknowledgement, retry and giving up; the transition from today's list | undetermined, not built |
| Time of a round to 300 contacts, effort of the receiver per page, effort of placing per pair | undetermined, not measured |

Each rule has a falsified form that a test sees fail: a version names nothing it replaces; the receiver forgets what
was replaced; the receiver never tells; a version the receiver still holds is not named again; a restored sender
stays quiet; the old page goes at its first half; fillers come from the pair's secret (the receiver then counts 246
of 256 values as fillers); one place key for all pairs (two contacts then see the same pages). Further rules were
broken by hand and seen red: the proof check, the order check, naming a page from before a split, not reporting a
version that waits for its other half.

## What the bench changed in the proposal

1. **Fillers under a key the receiver does not hold.** The sketch derived them from the pair's secret; the receiver
   could then count the contacts on every page.
2. **The page name at one width.** Otherwise the document of a page after a split is one byte longer.
3. **What a refused version names is replaced too.** When the second of two chained versions arrives first, the first
   is refused; without its `over` the versions only it names stay beside.
4. **A restored sender sends again what it stands at.** If its list equals the backup, nothing would travel
   otherwise, and the receiver would keep what the sender has forgotten.
5. **When a report counts.** A late answer to an old copy names no version the page stands at and changes nothing;
   without this every late copy draws a new version. A held version of a page from before a split is named again
   by every page below it.
6. **The same state gives the same version** also inside a chain: the version issued may be among those still to
   name.
7. **A version that waits for its other half is told** beside every arrival that is not that half's sibling, and
   when a copy of it arrives. Found by the review: a sender restored while one half was on its way ended one contact
   apart from the receiver with nothing left to tell, and a receiver restored to between the halves kept a removed
   contact.

## Named limits

- A restored receiver stays behind on a page until that page changes or a copy arrives late. Today any change brings
  the whole list.
- The receiver's memory of what was replaced grows by four ids with every version it takes.
