# A second holder over the same seed

Status: a measurement, not a specification, and a part of what is to be
measured. Fifteen scenarios run against the published library
(`@real-life/trust-protocol` 0.42.0), each six times; the result is data (`second-holder.expected.json`), and the statements below are tests
(`tests/own-devices-second-holder.test.ts`). Nothing here is in the library
or in an application.

It belongs to the bench of [one message](MESSAGES.md) and [one
login](LOGINS.md) on two devices, and comes before the pairing of a second
device.

## What it is for

The library says never to give one seed to two stores. Pairing a laptop
will do exactly that: the laptop gets the phone's seed and a copy of the
phone's store. This measures what such a laptop gives out by itself, before
any rule about it is written: when the library resumes, and when a document
of a friend arrives. The first slice in the library is to make the laptop a
device that follows (it reads, answers messages and logs in). What a human
does on it can be locked in an application; what leaves without a human
cannot. That list is what this page is for.

## How it is measured

A phone (T) and a friend (B) met. The phone is brought to a state: at rest,
or with something open (a document produced and not yet given to the
carrier; a document delivered and not yet acknowledged; a question that
waits for the person). The store is copied to a laptop (L) whose clock is
13 seconds ahead. Then something happens, everything is delivered until
nothing moves, and five more days are observed, one step of the clock per
day. Every scenario runs six times:

| Run | |
|---|---|
| `one` | no laptop: the measure |
| `alone` | the laptop runs and the phone is off |
| `both` | both run and both get every envelope for the person's address, the phone first |
| `both-L` | the same, the laptop first |
| `pick-T` | both run; an envelope for the person's address is picked up by one device only, the phone |
| `pick-L` | the same, by the laptop |

The carrier is a stand-in. What a real one does lies between these runs: it
hands an envelope to whoever asks first, and to the other device too unless
the first acknowledged it.

During a run every delivery is kept by itself: who sent which document to
whom, on which day, and what the receiver made of it (taken as new, taken
as known, refused and why). The stored data is condensed: per sender and
kind the verdicts that occurred, without their order, and for every
refusal at the friend the delivery of the same kind from the sister device
that came last before it; that a refused document answers the sister's is
read from receiver and kind.

Where an envelope comes from is said only as far as it was seen. Of an
envelope of the laptop the run says whether it is, field for field, one the
phone sent in that run (the fields are compared by name: a copied store can
hand them out in another order). Where none of the phone's matches, the run
does not say whether the laptop copied it with the store or made it; with
the phone off there is nothing to compare with, and nothing is said. Two
envelopes that differ can carry the same document; the receiver then says
"known".

At the end, two things about the friend are compared with the run with one
device: what it shows (contacts with verification, trust and name; groups
with their phase and the numbers of members and of pending; the number of
relationships; the inbox; the kinds of open questions) and the number of
things it still holds to send (duties and outbox entries). Not compared: revisions, counters, who the members
are, what it holds as evidence.

## What it shows

Each statement is a test, and is said of these fifteen scenarios.

**The laptop alone.** With the phone off, no delivery is refused, and the
friend shows what it does with one device and holds as many things to send: the laptop delivers
what the phone had in its hand, answers, accepts and confirms.

**What the friend shows is the same in every run.** What it holds is not:
where both devices issued an invitation and both get every envelope, the
friend held two invitations, accepted twice, and is left with another
number of things to send. It is one member of one group.

**Acknowledgements.** Every acknowledgement of a device of the person that
reached the friend, the friend answered as "new" or "known", never with a
refusal. What an acknowledgement settles has a section of its own below.

**Which envelopes of the laptop are the phone's very ones.** Where both get
every envelope: of acknowledgements, some; of nothing else. Where the phone
alone picks up: also the message and the prelude request the phone had
produced and not handed over before the copy; the laptop sends them from
the copied store, and the friend answers "known". For every other envelope
of the laptop the origin is open.

**Both get every envelope: where both devices produce one document each
for one cause, of six kinds the friend takes the one of the device served
first and refuses the other one's**, whichever device that is. With the
phone first the laptop's are refused, with the laptop first the phone's.
This is said of the conflicts seen in these scenarios, not as a rule per
kind of document: after its refused continuity probe a device's next probe
is taken.

| Kind | The second device's document at the friend | In the five days after |
|---|---|---|
| `star` | refused, RLTP-TRU-5150 | sent again every day |
| `group-star` | refused, RLTP-TRU-5150 | sent again every day |
| `anchor-mapping` (trust) | refused, RLTP-TRU-6270 | sent again every day |
| `membership-prelude-reply` | refused, RLTP-MT-3965 | sent again every day |
| `x-access-page` (a page of a group's log) | refused | sent again every day |
| `continuity-probe` | refused, RLTP-TRU-6700 | |

A profile, an invitation and a welcome are taken from both devices.

**Both get every envelope: a device refuses the friend's answer to its
sister's document**, in either order: the laptop an acknowledgement, a page
of the group's log, a request for the log, a welcome and an acceptance; the
phone an acknowledgement and an acceptance. After the person accepted an
invitation, or confirmed an encounter, on one device, the other one still
holds the question, is not a member, and holds the contact as not
confirmed: three scenarios end with the two devices showing different
things.

**One device picks up: the other one never hears.** The device that does
not pick up sends what it holds open again on each of the five days: a
message, a profile and a prelude request, which the friend takes as known,
and a trust document and a group star, which the friend refuses. Seven
scenarios end with the two devices showing different things, among them the
plain ones: the friend writes, trusts, sets a profile.

## What an acknowledgement settles

Every document that is no acknowledgement and was sent after the copy is
followed to its end: who sent it; what each device that knows it as sent
holds of its delivery; who took it; which acknowledgements for it a sender
took, in the order they arrived, and whether each marked the document as
delivered there; which device sent it again on how many of the five days.
What an acknowledgement is for is kept where it is produced (it comes of
taking that document); what it marks is read from what its receiver marked
when it took it. A document taken before the copy is not followed, and of
an acknowledgement produced before the copy the run does not see what it is
for.

**No acknowledgement marked another document than the one it is for.**
Every one a device took, and whose origin the run saw, marked exactly its
document or no document. A document is held as delivered only by a device
that took an acknowledgement for it from someone who took the document.

**The friend's documents.** Every one ends as delivered at the friend and
is not sent again in the five days after, in every run: one acknowledgement
of one device settles it.

- Where both devices get every envelope and both took the document, the
  acknowledgement of the device served first marks it; the second device's
  is taken as new and marks no document.
- Where only one of them took it (the other refused it, as an answer to its
  sister's document), that device's acknowledgement marks it, also where it
  is served second.
- Where one device picks up, that device alone took the document: the
  friend holds it as delivered, and the other device never had it.

**The person's documents.** The device that still holds a document as
submitted at the end is the one that sent it again, on each of the five
days (a continuity probe apart). That is so for a document the friend
refused; for a profile the friend took, where the acknowledgement went to
the device that picks up; and for a document both devices hold (the phone
produced it before the copy) where one device picks up: the one that gets
the acknowledgement holds it as delivered, the other as submitted. Where
both get the acknowledgement, both hold it as delivered.

So in these runs an acknowledgement settled a delivery at the one device
that took it, and the sister device held what it held before.

## What follows for a device that follows

This list is a part: it rests on the fifteen scenarios, and the ones named
under "What this does not show" can add to it.

Measured:

- To an acknowledgement of it that reached the friend, the friend never
  answered with a refusal, and it never marked another document than the
  one it was for. Where it was the second for a document both devices
  took, it marked no document; what else it may change at the friend is
  not compared.
- An acknowledgement of one device ends the delivery for both: in the five
  days after it the friend did not send the document again, whether or not
  the other device had it.
- Where both devices produced one of the six kinds for one cause, the
  friend took one and refused the other, and the refused device repeated
  five of them daily. Which of the two was refused followed the order of
  arrival, not which device is the phone.
- What the carrier brings does not make the two devices agree: with every
  envelope to both, a device refuses the answers to its sister's documents;
  with one device picking up, the other hears nothing.

Derived from that, as the design this bench goes on with (not measured
here):

- A device that follows holds back what it would produce by itself, apart
  from acknowledgements, and messages as the first cut has them
  ([one message, two devices](MESSAGES.md)).
- It may acknowledge only what it also hands on: what it took and
  acknowledged, the phone gets from nobody else. That is the first cut's
  rule (the entry `received` in the log of the person's own devices), and
  it has to hold for every kind of document a device that follows takes.
- What the friend acknowledged to one device, the other one has to learn
  from the log too, or it sends its copy again every day.
- Held back, not dropped: in the runs with the phone off the laptop is the
  one that sends them. A laptop that takes over after both ran for a while
  is not measured.
- A decision made on the phone reaches the laptop through the log of the
  person's own devices and by no other way.

## What this does not show

- **Passes of the library that were not driven one by one:** which of
  `class-on`, `reissue-mapping`, `profile`, `merge`, `rotation`,
  `continuity`, `intro-ack`, the star and group-star reconciliation and
  the expiry of encounter questions send something after a copy, or change
  only local state. A second `encounter-credential-delivery` and what it
  does to the relationship at the friend (the card scenario lets one
  device confirm).
- **The encounter the application uses** (shared-connect), the vouching and
  the introduction, a change of an anchor, a merge of two contacts.
- **Two acts of the person, one on each device.** Here the person acts on
  one device at a time; the earlier measurement against 0.19.0 has the
  two-act cases (`../alltag/NOTES.md`).
- **A real carrier.** What the mediator does with two devices at one
  address is measured in `trust-protocol#207`.
- **More than five days**, more than one friend, a group with a third
  member, a device that changes its role.
- **Which field of the copied state causes which document.** The copy is
  the whole store. A rule per field is the next step, with the pairing.
