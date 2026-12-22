# Recognition across tuples, on several devices

Status: a trial of a way to write this down (November 2026), after one
adversarial review round and one security review of R10. The rule is `rule.ts`; every statement below
names what pins it. A statement nothing pins is listed under "Stated, not
pinned". `tests/wiedererkennung-traces.test.ts` fails when this page names
a trace that does not exist, or a trace exists that this page does not
name. That check does not show that a trace carries the sentence it is
named under; only reading does.

## What it is for

Two people who already share a tuple meet again; the ceremony opens a
fresh tuple. Recognition finds out, after the ceremony and without asking
anyone, that the two tuples belong to the same two people, and makes them
one **relationship**. Each person may use several devices that sync with
each other.

A relationship is not yet the contact entry an app shows: a relationship
can stand behind more than one entry until their anchors are comparable
(Trust inventory 2145). Entries are not in this model, and nothing here
promises what a contact list shows.

## What is promised

All three hold once every tuple is open on both sides and everything that
has an effect has been synced, fetched and sent.

P1. The tuples of two people fall into relationships by the pairs **both**
people hold in their relation (R3): a chain of such pairs joins its tuples
into one relationship, and every device ends with at least these joins. A
join beyond them comes from a proven head (R10) and is the same on both
sides. For two tuples there is none: one relationship exactly when both
people admit the pair.
*Pinned by:* for two tuples the full walk,
`tests/wiedererkennung-enumerate.test.ts` (58 865 states reached, the
57 472 with both tuples open on both sides judged, no deviation, in both
ranks); for a chain, `traces/joined-by-a-third.json`; that without R10
the joins are exactly those of the relations, the control `noProvenHead`.

P1a. With one device per person, every schedule ends with one
relationship. This statement does not read the candidates the rule wrote.
*Pinned by:* the full walk with one device each, two tuples (164 judged
states) and three (60 676).

P2. With several devices it can end with more than one relationship,
although every opening device knew the other person: a person opened two
tuples on two devices that had not synced in between
(`traces/two-devices-apart.json`; the 12 096 such states of the walk).
Among the four events of this model nothing joins such relationships
afterwards but another opening on a device that knows both.

P2a. A device that knows an earlier tuple, but not that its sibling united
it with a later one, opens a third; the two sides then list different
tuples of the same relationship. It still ends in one relationship, once
the device has synced (R10).
*Pinned by:* `traces/stale-device.json` and its `noProvenHead` outcome
(two relationships on every device).

P3. The devices of one person never end with different relationships, the
two people never end with different relationships, and no mapping stays
owed.
*Pinned by:* the full walk (its checks at rest).

## The four events

The model and the traces know two people with two devices each and four
events. A trace records for every event whether it had an effect: whether
anything changed in what any device or person holds, a newly kept probe
included.

- **open** a tuple on a device: that person's side of the ceremony. Each
  person opens a tuple once, on one device. A tuple comes about only after
  someone opened the one before it.
- **fetch a probe** on a tuple: possible once the counterpart opened the
  tuple, for a device that holds it. The probe is fetched once.
- **fetch a mapping** over a pair: possible while the counterpart owes its
  mapping over the pair (R8), for a device that holds the tuple the mapping
  travels on (R4, R6). Whether the device can verify it is R6 and R7.
- **sync** from a device to its sibling: the tuples it holds, the pairs it
  united, the probes it keeps and what it knows its person took on. What
  is a fact of the person (candidates, acknowledgements) is known to both
  devices at once.

## The rule

R1. **Candidates.** When a device opens a tuple, the **heads** that device
holds then are the tuple's candidates. They are fixed and are a fact of the
person. In the model both devices of the person know them from the opening
on, without a sync; how they reach a sibling device is not shown.
*Pinned by:* `expect.candidates` of every trace; that it is the heads and
not all tuples, by `traces/stale-device.json` (the other person lists t2
alone).

R2. **Probe.** The opener sends a probe on the tuple that lists its
candidates. One device of the counterpart that holds the tuple fetches it;
its siblings get it by sync.

R3. **Admitted pair.** A person admits a pair of tuples if, among its own
candidates, one was a candidate of the other, either way round. What the
counterpart's probe lists says which tuples to look at (R4), not whether
the pair is admitted.
*Pinned by:* `traces/crossed-opening.json` (admitted only the other way
round).

R4. **Hit.** A device that reads a probe on a tuple it holds, finds listed
another tuple it holds, and admits the pair, has a hit. A hit unites
nothing. The person then takes on its mapping over the pair, once: a later
hit on the same pair adds nothing. The mapping travels on the tuple the
probe came on.
*Pinned by:* `traces/met-again.json` (`after` of the probe steps: still
two relationships, the mapping owed).

R5. **Read again.** A device keeps the probes it fetched and reads them
again whenever what it holds grows or a pair becomes proven (R10).
*Pinned by:* `traces/probe-read-again.json` and its `readOnce` outcome; the
control walk `readOnce` (672 states end wrongly). The model also hands
fetched probes to sibling devices. That is not needed for P1 to P3: the
control walk `noForward` (kept and read again by the fetching device, not
handed on) ends without a deviation.

R6. **Mapping.** A device that holds both tuples of a pair and either
admits the pair or knows that its person took on its own mapping over it
(R10; whether that mapping was acknowledged since does not matter)
verifies the counterpart's mapping over it: it unites the two tuples,
acknowledges, and its person owes its own mapping over the pair, on the
tuple the mapping came on.
*Pinned by:* `traces/met-again.json` (`after` of the mapping steps).

R7. **Not verifiable.** A device that does not hold both tuples cannot
verify a mapping: nothing changes, nothing is acknowledged, and the sender
keeps owing it.
*Pinned by:* `traces/mapping-not-verifiable.json` (the step with
`"effect": false`: the device holds the tuple the mapping travels on, not
the other).

R8. **Owed until acknowledged or settled.** A mapping is taken on by the
person, not by a device. It is owed from then until the counterpart
acknowledged it, or until its two tuples are joined by other pairs each of
which the person verified and had its own mapping acknowledged for,
whenever that path completes.
*Pinned by:* `traces/settled-by-a-path.json` (the mapping over t1+t3
leaves `stillOwed` at the step that completes the path).

R9. **Relationships and head.** The relationships of a device are its
tuples grouped by the pairs it united. The head of a relationship is its
tuple of the highest rank. The rank is the order of the tuples' record
anchors; the record anchor of a tuple is the smaller, by the bytes of the
`did:key` string, of its two pair anchors.
*Pinned by:* `traces/met-again-older-ranks-higher.json` (the head is the
older tuple where it ranks higher; run against the library it shows the
library's head, the tuple appended last, beside it); the pair `traces/stale-device.json` and
`traces/stale-device-other-rank.json` (same steps, other rank: the other
person lists another tuple, and the pair that joins is another).

R10. **Proven head.** A pair is proven on a device if the device united it
and the person's own mapping over it was acknowledged. A device that reads
a kept probe also has a hit where the listed tuple is not admitted with the
probe's tuple, but is the head of its relationship on this device now and
a proven pair joins it directly (one pair, not a path) to one of the
person's own candidates of the probe's tuple. A listed tuple that is no
head never hits this way. The hit decides: the answer over the pair is
verified because the person took on the pair (R6), also if the head has
changed by then. The other person needs nothing but R3.
*Pinned by:* `traces/stale-device.json` (the hit at the probe step after
the sync; its `noProvenHead` outcome) and
`traces/head-changed-before-the-answer.json` (the answer verified after a
fourth tuple took the head); that the pair must be proven, and that the
acknowledgement is a cause to read again (R5),
`traces/proven-by-the-acknowledgement.json` (no hit at the probe step
while the acknowledgement is missing; the mapping owed at the step that
brings it); that no other trace ends differently without R10,
`tests/wiedererkennung-traces.test.ts`.

It is the head alone, not any tuple of a candidate's relationship: taking
any of them would let the copied key of a replaced tuple bring a new
contact into the relationship.

## Carried over from chaining, a lost acknowledgement, time

One device per person. The traces are written by hand; the walk at the end of this section found
three of them. Status: there to settle how the library is to be built
(trust-protocol#271); R11 to R14 are not part of the rule the library
implements today.

Three things are added to the four events, each off unless a trace asks.
A person may **begin** with what an earlier version left it, which chained
tuples instead of uniting them, and runs that version until it **upgrades**:
until then it keeps probes, reads none and understands no mapping. The
**acknowledgement** of a mapping is a delivery of its own (fetched, or
dropped). Time is one step, **tick**, and a sign of life is **wake**.

R11. **Two facts.** A pair carries two facts that are set and never taken
back: this side verified the counterpart's mapping over it, and this side's
own mapping over it was acknowledged. A path that settles a mapping (R8)
and a proven pair (R10) need both.

R12. **Chained pairs.** A pair an earlier version chained joins its tuples
into one relationship and proves nothing. After the upgrade the person owes
its mapping over it where it has the keys of both tuples. A tuple whose key
is gone stays a member; it is never an end of a mapping, and no mapping is
owed or verified over a pair it is in.
*Pinned by:* `traces/chain-keys-gone-on-one-side.json` (the two steps with
`"effect": false`; nothing owed by the person without the keys).

R13. **Head.** The head of a relationship is the tuple of the highest rank
among those that are an end of a pair of the relationship with at least one
of the two facts. A pair counts where both its tuples are in the
relationship, whether or not this side verified or chained it: an
acknowledgement over two tuples of one relationship is enough, one over
tuples of two relationships gives no head. Where no pair of it has a fact,
the head is the one the chain had. Without a start carried over this is R9.
*Pinned by:* `traces/chain-acknowledgement-lost.json` (one acknowledgement
never arrives; both name the same head, and it is not the chain's);
`traces/chain-acknowledged-before-the-answer.json` (an acknowledgement over
a pair that was neither verified nor chained here, before the counterpart's
mapping arrives: both name the same head from that step);
`traces/chain-keys-gone-on-one-side.json` (the head is not the highest tuple
of the relationship); `traces/two-grown-relationships.json` (two relationships of two tuples
joined; the other order, the other person verifying first and over another
pair, is replayed in `tests/wiedererkennung-traces.test.ts`).

R14. **Time.** When the time has passed, what a person still owes is no
longer sent: the pair rests. A sign of life from the counterpart sends its
mapping once more, and if the time passes again before it is sent, that
sending is over. A pair the person verified, or one an earlier version
chained, keeps its keys while it rests. A pair that only ever had a hit
(lapsed) has nothing kept for it and is sent again only while the keys are
there; the model drops no key, so it treats the two alike. A resting pair
comes back when the counterpart's mapping over it is verified, and a lapsed
one also when a probe that has just arrived hits it; a kept probe read
again does not bring it back. Back means: owed like any other pair from
that step on, with no sign of life needed, until the time passes again; a
sending a sign of life had permitted before is void then. An acknowledgement that arrives after
the time sets its fact.
*Pinned by:* `traces/chain-acknowledgement-late.json` (rests, woken, sent
once, acknowledged; that a sending the time overtakes is over, the test
`wake, then the time passes` in `tests/wiedererkennung-traces.test.ts`);
`traces/upgraded-after-the-pause.json` (lapsed, and back at the first
proof, without a new meeting); `traces/lapsed-and-a-new-probe.json` (back
at a probe that has just arrived, where the counterpart kept none);
`traces/lapsed-on-both-sides.json` (both lapsed, nothing verified anywhere:
a sign of life is enough); that the person that verifies owes its own resting
mapping from that step, and that a permission does not outlive the pair's
return, two tests in `tests/wiedererkennung-traces.test.ts`.

What a sign of life is, the model does not say; it is an event. Two things
follow for whoever builds it. Without one, two people can rest with
different heads (`traces/heads-apart-until-a-sign-of-life.json`), so a sign
of life must not depend on the two naming the same head: a document that is
authentic under a key of any tuple of the relationship has to count, also
where it is refused because that tuple is not the head. And every end the
walk below reaches needs at most signs of life, never a new meeting.

**The walk.** `walkCarried` in `enumerate.ts` takes every order of
deliveries and upgrades from a start carried over and lets, for each
person, the time pass once, one acknowledgement be lost and one sign of
life come. Every state with both people upgraded is brought to rest; then
every resting mapping is woken and delivered until nothing moves. Checked
there against what the start itself founds (its chains, its candidates,
the hits of the earlier version), not against the rule's state: each
side's chains one relationship on its side, every join both candidate
relations hold, no join nothing founds; per pair of tuples the two people
agree, every device names exactly one head per relationship and it is the
one the setup gives (the highest rank among the ends of the pairs both
sides can prove, else the chain's own head), nothing is owed and nothing
rests but what the other side cannot verify, and a pair that rests is
owed again when woken. Which keys are gone is
taken from the setup, never from a device. A key gone on one side excuses
only what that side cannot do: the pairs with that tuple as an end are not
compared between the two, and the side with the keys still owes (or rests)
each mapping over such a pair the other side can never verify.
*Pinned by:* `tests/wiedererkennung-enumerate.test.ts`: five starts (both
chained; one chained and one apart; apart with the probes kept; apart with
none kept; opened in opposite order), between 771 and 3 402 states each,
all ending in one relationship with one head; a sixth with the keys of two
chained tuples gone on one side (7 839 states: one relationship, the two
mappings nobody can verify owed or resting); one start again with two
ticks and two signs of life per person. At rest **without** signs of life
the same walk also reaches ends with different heads; the test pins that
they are there, not how many states come to each: the rest of a state can
depend on the order of delivery, because a mapping sent again before its
acknowledgement arrives is a proof like the first and brings the
receiver's own resting mapping back.

R10 over a start carried over: a chained pair is no proven pair until both
its facts stand.
*Pinned by:* `traces/proven-head-carried-over.json` (no hit before the
acknowledgement; one mapping more at that step, the relationships
unchanged; its `noProvenHead` outcome) and
`traces/proven-head-carried-over-other-rank.json` (the tuple the probe names
is no head: no hit there, the hit is on the other side).

An upgrade sends the probe once more on every head that has no kept probe
of the counterpart and was opened with a candidate.
*Pinned by:* `traces/crossed-before-the-upgrade.json` and its `noReprobe`
outcome (two relationships on both sides).

Not in the model: a restart between two steps
(a step is one commit here); keys dropped over time; the new probe where
only one direction would hit and that direction is not sent; a walk with
three tuples or with more than one tick per person; what a mapping names on
the wire (`entry` or `prior`). A person that upgrades between a mapping and
its acknowledgement is in the walk.

## A relationship departs

One device per person. Status: there to settle how the library is to be
built (trust-protocol#271); the library refuses a departure while it keeps
the register.

A fifth kind of step, **depart**: a person names one of its relationships
on a device, and that relationship leaves the person.

R15. **Departure.** The tuples of the relationship leave the person, all of
them. Its devices forget them and everything that names one of them: the
probes kept on them, every pair with such an end (united, owed, chained,
acknowledged, resting, woken) and the acknowledgements on their way. What a
tuple was opened with is history and stays as written: the candidates of a
tuple that remains may still name one that left. Such a name gives no hit
and no mapping, because both need the tuple held (R4, R6); a probe the
person sends from then on lists only tuples it holds (here a probe is sent
at an opening and lists the heads held then; an implementation that sends a
probe again later must leave out a candidate that left, which is its own
test and not this model's). Nothing else of the
person moves: no other relationship, no head, no pair of tuples that stay,
and nothing that rests is woken or ended by it. The counterpart is told
nothing and holds what it held.

A mapping the person still owed over a pair with an end that left has one
of two fates, and both happen. It was **under way** already: it arrives at
the counterpart once more, is verified like any other (R6) and answered to
nobody; the counterpart may unite two of its tuples by it and then owes an
answer no one takes, which rests when the time has passed (R14). Or it had
**not gone out**: it is gone with the departure, and the counterpart keeps
what it held.

What follows, and is meant:

- The person that left and its counterpart no longer hold the same. After a
  departure "the two people show the same relationships" (the walk without
  departures) is not promised. What holds instead, at every departure and
  against the state before it: exactly the relationship named leaves;
  nothing the person keeps moves; nothing of the counterpart changes. And
  in every state: nothing a person holds names a tuple it left; at rest
  nothing is still owed.
- Meeting again after the whole relationship left gives a new contact to
  the one that left. The counterpart lists its old tuple, which nobody
  there holds: no hit. It keeps the old relationship, with nobody behind
  it, beside the new one.
- A join the counterpart made **through a tuple that then left** is not
  made on the side that left it: where a person held three tuples apart and
  departs the one in the middle, the other two stay two relationships there
  while the counterpart holds all three as one. A later tuple that each of
  the two is joined to joins them again; within the three, nothing does.
- A departure does not undo what came before it. Where a mapping already
  rests (R14), the two differ after a departure as they did before it.

*Pinned by:* `traces/departed-and-met-again.json`,
`traces/departed-with-a-mapping-under-way.json`,
`traces/departed-before-the-answer-left.json` and
`traces/departed-after-the-answer-left.json` (the two fates, one schedule up
to the departure), `traces/departed-after-uniting.json`,
`traces/departed-the-tuple-between.json`,
`traces/departed-a-chain-carried-over.json`.

The walk with departures (`enumerate.ts`, `walkDeparture`; one device per
person, each person departing at most one relationship, at any moment, a
mapping under way delivered or lost) finds none of those statements broken:
over two tuples and over a chain carried over, also with the time passing,
an acknowledgement lost and a sign of life at any moment; over three tuples
with no time passing before rest. In that last walk the two group tuples
both still hold differently at exactly the ends of the tuple between. The
walk's checks are tested with rules that depart wrongly.

**Two devices.** A departure has to be a fact of the person that each of
its devices applies before it acts. Syncing that only adds up cannot carry
it: a sibling that was away brings the tuple back
(`traces/departure-undone-by-a-sibling.json`, the control run `additive`).
What a departure means on a sibling that groups the tuples differently (it
united the tuple with others the departing device holds apart, or the other
way round) is not decided here: the relationship could leave as the
departing device saw it, which can split a relationship on the sibling, or
as the larger of the two, which removes more than the user saw. The model
has departures with one device per person only.

Not in the model of a departure: a third person (the model has two; that
the relationships with others stay is the statement "nothing the person
keeps moves", and an implementation tests it with a third holder); a
departure by a person that still runs the earlier version; more than one
departure per person in the walk.

## Read by a second implementation

A session that was given this page, the format of the traces and their
steps without results wrote the rule in Rust, without the model and the
library. Its output equals the traces at every step (eleven of the first thirteen traces, 198
steps; one of the traces was written after its program, and
`fresh-ones-first` after the reading). It listed where
the page left it to decide; the section on the four events and the words
"own candidates", "took on" and "one pair, not a path" above come from
that list.

## Stated, not pinned

- R6 says a device must **admit** the pair, or know that its person took
  on its own mapping over it at some time, to verify a mapping. In this
  model an honest mapping only ever comes over a pair for which that holds,
  so no schedule reaches a refusal for that reason, and a rule without the
  check passes every trace and walk. Pinning it needs a mapping handed in
  from outside.
- That R10 holds against the copied key of a replaced tuple is argued, not
  modelled: the model has no forged mapping. The argument: such a tuple is
  no head, so a probe naming it has no hit, and no mapping over it is owed.
- R10 answers a probe that names a head where R3 alone would stay silent.
  Whoever knows the anchor of a tuple that is a head today learns from the
  mapping that it belongs to the relationship of the tuple the probe came
  on. A tuple that is no head any more gives no such answer.
- In the model candidates and acknowledgements are facts of the person at
  once; how they reach a sibling device is not shown.
- Three tuples with two devices each: four traces and a random draw
  (`enumerate.ts`, `draw`, 300 schedules in the test), no full walk. Four
  tuples: one trace.
- What a probe and a mapping are on the wire, and that a mapping proves the
  keys of both tuples: the model takes it as given.
- Tuple names are distinct, not empty and without `+`; the model refuses
  others.

## Not in the model

Contact entries and what an app shows; lost devices and restore; time
beyond the one step of R14 (retry, when a replaced tuple stops being
answered, when a key is dropped); what a union sends afterwards (profile, anchor mapping) and
whether the other side takes it; a tuple opened by one side only; a probe
in several parts fetched by two devices; relationships migrated from
Trust 0.31 beyond the traces of R12 to R14; the ceremony that opens a tuple.

## Against the library

`lib-run.ts` runs the same traces against the published library (0.40.3,
which implements Trust 0.31: chaining, one device per holder), under both
ceremonies that open a tuple: `shared-connect` 0.1, which the app uses, and
`encounter-scan`. `lib-run.expected.json` pins what it does
(`write-lib-run.ts` writes it). A measurement of where the library stands,
not a requirement on it.

After every step, and again once everything still held is delivered, it
compares what each person holds in the library with what the rule gives:
the number of contact entries, and in full the relationships with their
tuples, the head of each, and the pairs a mapping is still owed over.

A run has one rank, the trace's. The holders draw their random values from
a fixed generator, and the run takes the first drawing under which the
record anchors of the tuples the library makes stand in the trace's order
(R9), compared name by name for the tuples the trace opens on both sides.
The rule's candidates, heads and owed pairs are read from the rule's own
state after each step of the trace replayed under that rank, a sync
included; a tuple the trace opens and the library does not is reported.

The library is measured under its own name here (`rltp-wiedererkennung`);
the other test benches keep the version they document.

At rest the relationships and their heads are the same under both
ceremonies. Who owes a mapping, at a step and where a run ends with
mappings still owed, differs between them (`lib-run.expected.json`):

| Trace | Library |
|---|---|
| `met-again` | relationships and heads as the rule gives them at every step, one relationship on both sides at rest. Who still owes the mapping differs for the two mapping steps: the library has a chooser whose choice stands until it is answered, the rule has each side owe its own mapping until it is acknowledged |
| `met-again-older-ranks-higher` | one relationship on both sides, but its head is the fresh tuple, the one appended last; the rule gives the older tuple, which ranks higher |
| `crossed-opening` | issues no mapping: two contacts and two relationships on both sides at rest; the rule gives one relationship (R3: the library does not admit the pair the other way round) |
| `settled-by-a-path` (three tuples, one device each) | ends with one contact and one relationship on both sides, but not by the rule's steps: it chains, so on t3 it issues a mapping over t1+t3 where the rule asks for t2+t3; from there on it differs at every step and four steps are not followed |
| `fresh-ones-first` (three tuples, one device each; `traces/fresh-ones-first.json`) | ends with two contacts on both sides, and the two sides hold **different** relationships: one has t1+t3 and t2, the other t1+t2 and t3. Each still owes mappings that nothing will answer. The rule gives one relationship of all three. A fresh tuple is appended onto one prior, and a tuple already appended is no prior for the other pair |
| the eight traces with two devices of one person | not runnable |
| `two-grown-relationships` (four tuples, one device each) | not in the pinned run: a drawing with the trace's rank comes up once in 24. Run once by hand on 11 December 2026 under both ceremonies: one contact and one relationship of all four on both sides, but its head is t3 where the rule gives t4, and six steps are not followed (the mappings that join the two relationships and two late probes are refused) |
| the traces that start with what an earlier version left (`begin` in their setup) | not runnable: the run opens every tuple by a ceremony |

For `shared-connect`, each side opens its tuple when it has taken both the
other side's issue and the other side's receipt of its own
(`../tuple-opening/OPENING.md`); which side is first depends on the order
of delivery. The two sides therefore open two tuples in opposite order as
soon as the last receipts of two enactments arrive in the other order than
the ceremonies ran; `crossed-opening` is that schedule and needs no
scanning in both directions.

## Where this came from

The rules are the ones of the Trust 0.32 inventory for section 6a, with the
additions R5 and R10 for several devices (R5: decision of 18 October 2026,
confirmed 24 November; R10: decision of 24 November): R1 2300 and 6816,
R2 6660 and 6730, R3 6802 and 6960, R4 6800, 6804 and 6806, R6 6940 to
6975, R7 6945 and 6845.4, R8 6845, R9 2280.
