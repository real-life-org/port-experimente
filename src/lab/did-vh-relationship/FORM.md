# A did:vh for every relationship: what can be fixed now

Bench: [`form.ts`](form.ts), run by
[`tests/did-vh-relationship.test.ts`](../../../tests/did-vh-relationship.test.ts)
(24 tests), against the did-log of the published library
(`rltp-context` = `@real-life/trust-protocol` 0.51.0), unchanged. No holder
is run: this bench is about the identifier and its log alone.

## What it is for

Today a relationship is anchored in `did:key` identifiers: the identifier
is the key, so the key cannot change. The agreed target is a `did:vh` per
relationship or context, an identifier with a log. The question here is
narrow: can the *form* be fixed now (every relationship carries a did:vh,
one device, no key change yet), without first deciding who may write a key
change, and what does that form cost?

## Three outcomes

Every observation ends in `yes`, `no` or `undetermined` (the bench cannot
tell, and says why). An observation never throws. Where a run can be made
wrong on purpose, the test does so and expects another outcome.

A `yes` needs the effect, not only a log the reader takes: where an entry is said to be written, the reader's
second version must say what was written. A `no` needs a rule of the reader that refuses, with its words. A try
that does not run (a writer that throws for another reason, a method version the reader does not support, an entry the reader reports as one it "cannot process") is
neither: the observation ends `undetermined`. Timings are reported only for logs that verified.

## The form tried

The first entry of a did:vh (`method` `did:vh:1.0`) with exactly one update
key, **no commitment to a next key** (`nextKeyHashes: []`), no witnesses,
and a document with that one key.

## What was observed

| Question | Outcome | Run |
| --- | --- | --- |
| After this first entry, are these five ways to let a change be written still open? (The same key changes the document's key; the update key is handed to another key; several update keys; a commitment is turned on; deactivation.) | **yes**, for the second entry of each of the five. No other way was tried | `laterWaysStayOpen` |
| The same with a commitment in the first entry | **no**: the key that wrote the first entry can no longer write the second | `laterWaysStayOpen({ commit })` |
| Does a first entry with a commitment to one key already decide who writes the second? | **yes**: only the committed key | `commitmentDecides` |
| Could a later rule let a rescue key write the first change without the key of the first entry? | **no**: after this first entry only its key can write the second. (A first entry that committed to the rescue key: yes.) So the form does decide one thing: whoever holds the first key can write the first change | `firstChangeWithoutFirstKey` |
| Two devices with the same update key each write a second entry: do both logs verify as the same identifier? | **yes**, each on its own. Nothing in the log picks one; what a holder would take is not run | `twoContinuations` |
| The same keys opened in another second: another identifier? | **yes** | `otherSecondOtherDid` |
| The same instant written as another text (`+00:00` for `Z`): another identifier? | **yes**: the second is a text to be kept exactly | `sameInstantOtherTextOtherDid` |
| The same key and the same text of the second: the same first entry, byte for byte? | **yes** | `sameSecondSameEntry` |
| Is one log the same identifier under did:vh, did:scid:vh and did:webvh? | **no**: three SCIDs; a log written under one verifies under neither of the others (six directions) | `oneLogThreeMethods` |
| A first entry written with the key of an existing did:key anchor: does it show that this anchor opened the new identifier? | **yes**: the entry's proof is under that did:key, and the key is its one update key and the document's one key. It does not show that this is the only identifier that anchor opened: the same key with another second opens another | `oldAnchorOpensNew` |
| A first entry dated long ago: does a reader take it today? | **yes**. Ahead of its clock the reader takes up to 300 seconds, its default tolerance, which the bench does not change: 300 seconds ahead yes, 301 no, a day no. The reader checks only that the time is not too far ahead; it confirms no founding in the past | `pastSecondVerifies` |
| Can the document carry the receiving key (key agreement) beside the signing key? | **undetermined**: the format takes it in a second entry (rule-test writer); the reader does not judge the key (it takes the text `bad` as one); the exported writers cannot write it, and `rotate` refuses to change the document key of such a log | `documentCarriesReceivingKey` |
| Does the reader take the identifier with no entry at all (an empty log), where it takes it with the first entry? | **no**: "not a log". Only this comparison is run; no signature is checked by the identifier alone. (That the identifier names a hash of the first entry and no key is how the method builds it) | `identifierAloneGivesKey` |
| Does a card with only the key, the second and the signature let the reader write the first entry again and verify it? | **yes**, about 110 characters beside the key instead of 1138 (also for a signature that begins with a zero byte) | `cardCanStayShort` |

## Numbers

One run, on this machine.

- First entry: 1138 bytes as a JSON line. Each later entry: about 1060.
- 300 relationships, both sides, first entries only: about 0.68 MB.
- Writing 300 first entries (300 keys): about 0.5 s. Verifying them: about 0.3 s.
  Verifying one log of 10 entries: about 5 ms.
- The identifier has 53 characters; a did:key anchor has 56.

## What it leaves out

- What the library's signature check does with a did:vh where it expects a did:key is not run here; the
  check compares the expected identifier, so the same key under another identifier does not pass.
- No holder and no trust document is run. What the library's trust layer
  binds to `did:key` is counted in the design sketch, not run here.
- Whether a peer on a library without did:vh tolerates the move (mixed
  operation) is not run: the library has no sender for such a document.
- Key changes with several devices, and what a counterpart does with two
  continuations, are not decided here; the bench only shows that they
  arise.
- `did:vh` is an editor's draft. Nothing here says that the method string
  `did:vh:1.0` or the entry format is final.
- Three continuations in `laterWaysStayOpen` and the document in
  `documentCarriesReceivingKey` are written with `append`, which the
  library keeps out of its entry point "for the tests of rules". They show
  what the format takes, not what the library can write today.
