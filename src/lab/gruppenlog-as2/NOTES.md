# Group log entries as activities, and the view chain as a did:vh

As of 1 December 2026. A bench for three questions about a group that
decides in a branching log of signed entries (RLTP Access, section 3):

1. Can the entries be written as Activity Streams 2.0 activities, and does
   the log's reading of them hold in every order of arrival?
2. Does a Fediverse library take such an entry?
3. Can the group's view chain (Access 7.3) be written as a VH log, so that
   the group has a `did:vh`?

Nothing here is a format proposal. The term IRI for `prev` is a placeholder.

## What is built

- `eintrag.ts`: an entry is an activity with one member Activity Streams
  does not have, `prev` (the ids of the entries it builds on), declared in
  an inline context. It is a portable object in the sense of FEP-ef61: its
  id is `ap://<author's did:key>/log/<digest>`, the digest a base58btc
  multihash of the JCS form without `id` and `proof`, and it carries one
  FEP-8b32 proof (`eddsa-jcs-2022`) by that DID. `check` reads one entry on
  its own and ends in `ok`, `invalid` or `unsupported`; no input makes it
  throw.
- `log.ts`: the log is a set of checked entries, the state a pure function
  of the set. For membership, the rules of stage 1 of the group log as the
  library reads them: an entry counts where its author was a member by the
  entries it builds on; a `Leave` defeats every admission of the same
  person that is not after it; nobody rejoins. For content, rules the
  bench adds, which the library does not have: any member changes an item, and
  per field the last change in the order of the log holds (an entry after
  everything it builds on; among entries free at the same time, the smaller
  id first).
- `sichten.ts`: the view chain as a did:vh, written and resolved with
  `@interop/did-method-webvh` 5.22.0. A view is a log entry; its DID
  document lists the members' keys in `assertionMethod`; the members are
  the witnesses, the quorum `m` is the threshold; any member writes the
  next entry. A view names a set of identities: a member listed twice is
  one, in the document, the witness list and the quorum. `Witness` is a
  member's side of it: it signs the accepted
  log plus one verified entry, as a witness of the view before, and one
  entry per predecessor. It holds one history: a log is compared with the
  accepted one and taken over in one step after it has verified, and a
  signature is refused when the accepted log changed while it was made. `viewProblem` is the signing rule of Access 7.3
  (RLTP-ACC-7180, 7190) for comparison.

| Operation | Activity |
|---|---|
| founding | `Create` of a `Group`, no `prev`; its id names the group |
| admission | `Accept` by the invitee, embedding the inviter's signed `Invite` (the FEP-8b32 pattern of a signed activity with an embedded signed object) |
| leaving | `Leave` of the group |
| new item | `Create` of a `Note`, `Event` or `Place` |
| change of an item | `Update` naming the item and the changed fields |

## Results

**1. The log reads activities.** `tests/gruppenlog-as2.test.ts`: the three
operations give the expected members and item; two admissions of one person
at the same time make one member; a leave beats an admission that is not
after it; two members changing different fields of an item without a
network both hold, and the same field has one answer for everyone; an entry
by someone who had left counts only where it builds on entries before the
leave. For one set of eight entries, all 40,320 orders of arrival give the same state,
and an entry is held while an entry it builds on is missing. Each rule was
seen red by mutation.

**2. Fedify 2.4.6 takes the entries.**
`tests/gruppenlog-as2-fedify.test.ts`, without a network:

- `verifyPortableObjectProof` verifies every kind of entry and the embedded
  invitation, and refuses the same changed entries the bench refuses.
  `prev` is protected although it is not an Activity Streams term:
  `eddsa-jcs-2022` signs the JSON as given.
- It reads an entry as the activity it is (`Accept`, `Leave`, with actor,
  object and context).
- **An entry signed by two members is refused**
  (`verificationMethodMismatch`): under FEP-ef61 every proof is by the DID
  of the id. A decision of several members is therefore not one portable
  object with several proofs. Fedify accepts two proofs by the same DID;
  taking exactly one proof per entry is the bench's rule.
- **An entry does not survive being read and written back by Fedify.** It
  writes every `ap://` id as `ap+ef61://`, which FEP-ef61 treats as the
  same id; the value differs, so the proof no longer verifies. The values
  of an entry have to stay as signed. The JSON formatting may change: the
  proof is over the canonical form (JCS).

**3. The view chain is a did:vh.**
`tests/gruppenlog-as2-sichten.test.ts`:

- A chain of views resolves as the group's DID; the document lists the
  members, the threshold is the quorum.
- **The signatures need not come at the same time.** A proposed view
  counts once enough witnesses of the view before it have signed; until
  then a resolver answers the view before, with a warning. Nothing is
  redone when the last signature arrives.
- The witness list that governs an entry is the list of the entry before
  it, as in Access 7.3 ("`m` of the previous view").
- **Wider than Access 7.3 in two places.** A member a view removes may sign
  that view, and a view may shrink below the quorum it must satisfy; 7.3
  refuses both (signers are listed in both views; RLTP-ACC-7190). A
  specialization would have to add these rules; the log format does not
  carry them.
- **Two proposals on the same view.** A witness signs one entry per
  predecessor. With a quorum of more than half, any two quorums share a
  member, so at most one proposal counts **as long as every member refuses
  a second signature on the same predecessor**; until a third member
  signs, the chain stands. That refusal is the witness's own memory: here
  a running `Witness` holds it, and nothing carries it across a restart or
  to a second device of the same member. A test makes two fully signed
  successors of one view with fresh instances of the same keys. The log
  format counts signatures; it does not check this. With a quorum of one,
  two members can each write a view on the same predecessor, and each log
  resolves on its own, under the same DID and version number, with
  different documents: a reader holding one log cannot tell. So a did:vh
  for a group needs members that keep that memory and a quorum of more
  than half, or readers that compare copies.
- `signWitnessProofEntry` of the library refuses a did:vh log in 5.22.0
  ("'did:vh:1.0' is not a supported method version"); the witness here is
  built from `resolveDIDFromLog` and `createWitnessProof`.

## Not built, not shown

Removal by others, rules other than "any member", key epochs and
encryption, several devices per member, decisions of several members (see
result 2), items changed in long text at the same time, and the step from
the log to the view chain (which view a group proposes when, and what a
service does with it). The bench reads Activity Streams as JSON with fixed
contexts; it does no JSON-LD processing.
