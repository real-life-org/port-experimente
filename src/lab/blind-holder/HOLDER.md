# A write check at a blind holder

Status: experiment, 25 December 2026. Nothing here is a decision or a part of
the protocol. The question: can a party that keeps a group's sealed entries
refuse strangers and removed members **without knowing the members**?

Answer of the model: yes. Of six ways, one passes every case: after every
removal the group works at a **new place**, and at a place every member has a
write key and a share of its own (`place-shares`). As built here the holder can
still read the **number** of members from a length, and a removal costs too much
in a large group: see "What a removal shows and costs".

Code: `holder.ts` (what the holder checks), `group.ts` (the members' side),
`cases.ts` (the cases). Test: `tests/blind-holder.test.ts`.

## The holder

It keeps sealed entries at places. For each place it knows public keys and
nothing else. Four rules, each with a run that takes it out and fails:

| Rule | Without it |
|---|---|
| A write is signed by a key of the place | a stranger who knows the place writes |
| The limit counts per key, not per place | one member fills the place for all |
| An entry is deleted only by who shows the cap whose hash came with it | a member deletes what others wrote |
| A change of the lock builds on the lock that stands | with `keeper`, a change that was used before is shown again and brings an old lock back |

One assumption, with no run without it: opening a place costs a ticket. It is
meant to bound what a stranger can open.

## The six ways

| Way | Who may write | What a removal does at the holder |
|---|---|---|
| `shared` | one key, from the group's secret | whoever holds the key names the next one |
| `keeper` | one key, from the group's secret | the founder alone names the next one |
| `view-1` | a list of keys, one per member | the next list, signed by one who stands in both |
| `view-2` | the same | signed by two who stand in both |
| `place` | one key, from the group's secret | nothing; the group opens a new place |
| `place-shares` | eight keys, whoever is in the group; one per member | nothing; the group opens a new place |

`view-*` is the shape of the service class `view` (Access §7.3).

## Results

Four members. Alice removes Bob; Carol was away for long and has only the
holder. Two sides that act at once run in every order of their requests. The
outcomes are yes, no and undetermined.

| Observation | `shared` | `keeper` | `view-1` | `view-2` | `place` | `place-shares` |
|---|---|---|---|---|---|---|
| A stranger is refused | yes | yes | yes | yes | yes | yes |
| Bob fills the place: the others go on | yes | yes | yes | yes | **no** | yes |
| Bob changes the lock first: the others go on | **no** | yes | **no** | yes | yes | yes |
| Bob deletes: what was there stays | yes | yes | yes | yes | yes | yes |
| Any member alone can remove any other | yes | **no** | yes | **no** | yes | yes |
| Alice and Bob remove each other: both are out | **no** | **no** | **no** | **no** | yes | yes |
| Nothing the holder saw is in two groups of one person | yes | yes | yes | yes | yes | yes |

Why the others fail:

- **A lock that is changed in place has a first one.** With `shared` and
  `view-1` Bob can be that first one and lock everybody out. Asking for a
  second signature (`view-2`) or a keeper prevents it and makes a member wait
  for somebody.
- **The holder becomes the one who orders.** When two remove each other, the
  request that reaches the holder first stands and the other is refused, so
  the holder's order decides who is a member. This is so whether the group is
  told before the change or after.
- **A place with one key for all can be filled by one.** With `place` Bob uses
  up the limit, and the word of where the group went no longer fits in. Carol
  does not find the way.

With a new place nothing is handed over: two removals make two places, and
the next member who reads both makes the one without either.

## What the holder sees (`place-shares`)

- Per place: eight keys, how many of them write, when, and how much; who
  shows the place's name to read.
- The number of members, by the length of the word of a removal (next section).
- Not: that two places belong to one group. No value is in both. Time and network address can
  still tell, above all when one device reads both places in one session.
- A ticket shown for two places connects them. The model uses each ticket
  once. That the issuer does not recognize its own tickets needs blind
  issuance (for instance Privacy Pass, RFC 9576 to 9578). **Not modelled.**

## What a removal shows and costs

One entry at the old place tells of the removal (`told`; names of equal length):

| Members before | Bytes | Keys listed |
|---|---|---|
| 4 | 1,984 | 8 |
| 8 | 4,856 | 8 |
| 100 | 176,896 | 100 |
| 500 | 3,286,496 | 500 |

Every member who stays gets the new roster sealed for itself, and the roster has
every member in it. So the entry grows with the square of the number of members,
and its length gives the number away, also where the list of keys is padded to
eight. Two changes would help, neither is run: the roster once, under the new
secret, with only that secret sealed to each member; and lengths filled up to a
few steps.

## The same for all ways

- **An old state is not noticed from one holder alone.** Carol reads what is
  there and nothing says that something is missing (undetermined). With a
  second holder she learns of the removal.
- **One holder that is gone** leaves who was away without a way to the new
  place, though the others have every entry. With two holders they go on.

## Limits

- Four members, one removal at a time or two at once. Who was removed reads
  that and stops; leaving by oneself is not modelled. No admission of new
  members: the spare keys of a place, or a new place, are two ways to do it,
  neither is run.
- A group of more than eight shows its size, unless places are padded in
  steps.
- To open a place a member needs a ticket in hand, also when it is alone.
- The old place stays open for Bob until it runs out. What he leaves there is
  sealed under a secret he shares with the others; whether a statement of his
  still counts is for the group's rules, not for the holder.
- History lies at several places. The cost of reading many places is not
  measured, nor anything about time. Of sizes only the word of a removal is.
- Sealing to a member is modelled with a key both sides have. Which removal is
  valid is taken as given; the group's log decides that.
