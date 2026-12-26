# Removing a contact on one device beside meeting the same person again on another

Bench: `remeet.ts`, runs in `tests/log-remeet.test.ts` (18 runs). Real holders of `@real-life/trust-protocol`
0.52.0 on all three sides: the person's phone and laptop are two holders on copies of one state, Ben is a third.

The same 18 runs were run once against 0.53.0 (the alias moved, a row key given to the test format) and came out
the same. That run is not part of the repository: the bench of `state.ts` reads row names, which 0.53.0 no longer
shows.

## The question

The person has two devices that have not heard of each other for a while. On the laptop the person removes the
contact Ben. On the phone the person meets Ben again and scans his card. Then the devices hear of each other.

Decided as a direction (rltp#25, reading A): the removal reaches what the laptop had before it, the new encounter
stays. `TUPLES.md` showed that with a model of the tuples. The model says nothing about the library: after a
second encounter the library recognises the two tuples as one relationship and puts one of them in use, and it
may be the old one. The question here: with the real library, in both rankings, do the person and Ben write to
each other again in both directions?

## How

- `scene`: the phone meets Ben; the laptop is opened on a copy of the phone's state and removes Ben with the
  library's own act; the phone meets Ben again and the documents are carried until nothing moves.
- The removal crosses as what it came to (`RESULT.md`), not as the act: `removedBy` reads from the laptop's state
  before and after which tuples it reached.
- The library ranks the two tuples by values no run chooses (read in its source, not run here: by the smaller of a
  tuple's two anchors, compared as text; the tuple with the larger one leads; age plays no part). `sceneRanked` builds scenes until the ranking asked
  for comes up; a run that never sees it fails as undetermined.
- `withoutTuples` takes the named tuples out of a relationship that keeps another one. The library has no act for
  that, so the bench does it on the state: the head moves by the library's own `lead`, the register forgets the
  tuple and its pairs as the library's `departed` does for a relationship that leaves. Every state made this way
  is opened by a holder with the library's invariants on (`stands`); a state it refuses is reported with the
  reason.
- `bothWrite`: the person writes to Ben, Ben writes to the person, each through the holders' own sending and
  taking. `yes` only if each message is in the other side's inbox.

## What was found

| Question | Outcome |
|---|---|
| After the second encounter: one relationship with both tuples on each side, one tuple in use, the same on both sides? | yes, in both rankings. Where the old tuple leads, each side refuses exactly one `continuity-probe`, under the rule the library names for an arrival on a tuple that does not lead (`RLTP-TRU-6240`); nothing else is refused (the run has who refused, the kind and the rule of every refusal). Not shown by a run here, told by the session that builds the recognition after looking into it: it is a repeated probe, overtaken by the mapping; the first one was already taken, and nothing is lost |
| Did the laptop's removal reach the old tuple only? | yes: it names one tuple, the one of the first encounter |
| Before the removal is applied: do the phone and Ben write to each other? | yes, in both rankings |
| Can the library's own removal take the old tuple and keep the new one, once the recognition has run? | **no**, in both rankings: the act names a relationship, the relationship holds both tuples, both leave. Ben is no contact any more (reading B) |
| With the old tuple taken out by the bench: does the phone hold the new tuple in use, and do the library's checks hold? | yes, in both rankings. Ben's holder is told nothing and holds both tuples as before |
| **The new tuple leads:** do the person and Ben write to each other? | yes |
| **The old tuple leads:** do the person and Ben write to each other? | **no**: Ben gets the person's message (he takes it on the tuple he set aside), the person does not get Ben's. Ben's holder goes on sending on the old tuple, which the phone no longer holds; taking a message on the other tuple does not move it. A second round is no better |
| The same, once Ben's holder lets go of its old tuple too | yes |
| The laptop takes Ben over from the phone and keeps its own removal: does it stand as the phone does? | yes, in both rankings: it holds the new tuple only, shows Ben as the phone does, and is as well off toward Ben as the phone: Ben gets its message in both rankings; Ben's message, sent, arrives where the new tuple leads and fails to be delivered where the old leads (each direction is checked by itself) |
| The same with a laptop that forgets its removal when it takes over (wrong on purpose) | no: it holds the old tuple again |
| The register goes on naming the old tuple; or the new tuple stays set aside (wrong on purpose) | no: the library refuses the state (`invariants broken`) |
| The new tuple goes and the old one stays (wrong on purpose) | no: one tuple, the old one. The mirror of the old tuple leading: Ben takes the person's message on the tuple he set aside; Ben's message, sent on the new one, does not arrive |
| **The phone hears of the removal before the recognition has run** (it holds two relationships): can the library's own removal take the old one? | yes: the act names the old relationship. The person and Ben write to each other on the new one. Ben never recognises the two as one and holds the person twice; what he writes to the old one is sent and does not arrive, as after any removal today |

## What follows

1. Reading A is not reached by the library as it is. Once the two tuples are one relationship, its removal takes
   both. It needs a removal that names tuples, moves the head to what is left and makes the register forget
   the tuples that went. The bench does these three things on the state and the library's own checks accept the
   result.
2. That alone is enough only where the new tuple leads. Where the old one leads, the other person's device has
   to stop using its old tuple, and nothing tells it to: the removal sends nothing. Until then what the other
   person writes is lost without either side being told (the phone's holder refuses the documents).
3. Which case a person gets is decided by the library's rank, not by anything the person did.
4. The order in which the phone hears of things changes what the other person holds: one contact with a dead
   leading tuple (the recognition ran first), or two contacts of which one is dead (the removal came first).

Three ways to close the gap in 2, none of them tried here beyond the run "once Ben's holder lets go":

- the removal tells the other device that the tuple ended (today it tells nothing; whether a removal tells the
  other person anything is an open question for the author);
- a device that takes a message on a tuple it set aside, and whose leading tuple gets no receipts, moves its head
  by itself;
- the removal leaves the keys of a tuple that was united with a newer one in place for receiving, and only the
  contact's data goes. Then nothing of the old tuple is removed while it leads.

## Not shown

- More than two tuples in the relationship (a third encounter): `withoutTuples` refuses, because the rank among
  the tuples left is the library's.
- The removal and the second encounter on the same tuple at the same time is not a case: the second encounter
  always makes a new tuple.
- What the person sees of Ben after the removal reached the phone (name, trust given, messages of the old
  contact): the bench takes out the tuple and leaves the contact's entry as the phone has it.
- Ben with two devices.
- What Ben's holder shows for the messages that do not arrive.
- `takeOver` in `result.ts` was extended for this bench: a contact's names include the relationships united into
  its own, and the register's pairs are taken over. Nothing else of a united relationship
  was looked at.

## Falsified

Each of these changes was made alone and made at least one run fail (`tests/log-remeet.test.ts`); the list is in
the pull request.
