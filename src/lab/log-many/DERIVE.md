# From facts to a holder that stands

`RESULT.md` showed that a second device takes over what an act changed, not the act. This bench asks what is
still missing after that: two devices change different things apart, each takes the other's facts, and then the
holder of the library has to stand: its own checks hold, nothing is owed that nobody sends, nothing is sent that
the friend refuses, and the next real act goes through.

Real holders of the library (`rltp-recognition`), opened on real state. The log of facts is the bench's
(`log-foundation/graph.ts`). Code: `derive.ts`, runs: `tests/log-derive.test.ts` (31 runs).

## What a device writes down

After an act the device reads off its holder what changed (`factsOf`) and writes it as **one entry**:

| fact | what it says |
|---|---|
| `name:<contact>` | the name the person gave |
| `class:<contact>:<class>` | what she set a class to; trust is `anchorMapping` set to `on` |
| `blocked:<relationship>` | whether she blocked it, and the connections the relationship had on that device |
| `profile` | her profile with its revision |
| `gone:<contact>` | she removed the contact: the relationships and connections it had on that device |
| `out:<relationship>:<tuple>` | the mapping the device issued for the friend: its count and the document |

What each fact is now is what its last entry in the order of the log says (`standing`), the same on every device.
An issued document goes by its count first: the highest count stands, and among entries at that count the last
in the order. Two different documents at that count, written without knowledge of each other, are `apart`.

## What a device does with the facts of the other

`withFacts` puts each fact into the holder's state where what it names is there, then runs the library's own
rules over the step from the state before to the state with the facts (`followClasses`, and the rule of the
profile, 6455). `standingHolder` opens a holder on the result and removes, with the library's own removal, the
contacts the log says are gone.

## What the runs show

**1. Three kinds of state, not one.** Facts are taken over. What follows from them is worked out on each device,
because it stood on no device: the phone changed the profile and had no class on, the laptop turned the class on
and had no profile, and neither owed Bea anything. After they hear of each other both owe her the profile. A
device that puts the facts and works nothing out fails the library's check (`[owed]`: on, not out, not owed), and
Bea never hears of the profile.

**2. What a device issued is a fact.** The laptop gives trust and issues the mapping at count 1. If the phone
takes only "trust is on", the library's rule opens the duty there as well, the phone issues its own mapping at
count 1, and Bea refuses it (`RLTP-TRU-6270`: same count, another document). The phone then holds as issued what
Bea never took, and the library's checks on either device see nothing wrong. With the issued document as a fact
the phone holds the laptop's mapping as out, owes nothing, and Bea refuses nothing. The phone hands out no
mapping at all: the runs look at every document a device hands out for Bea (with the act, when its holder is
opened on the facts, when asked again) and at every one that reaches her, a copy she knows already included.

**3. The facts of an act arrive together.** The class and the issued document are one entry. Written one by one,
a device that has the first without the second issues again (finding 2).

**4. A fact that names what is gone changes nothing.** The phone removed Bea, the laptop blocked her. The block
stays in the log; on the phone it names no relationship and is not put (put anyway, the library's check
`[messages]` fails). The laptop removes her with the library's removal, which takes the block with it. Both
devices go on acting.

**5. Who sends a duty that followed, where the document carries no count of its own device.** For the profile
both devices send. Bea takes the second as a repeat: same revision, same body. The bench records this as what
happens today, not as the rule to build.

## Both devices issue apart: one issues again

Both give trust before they hear of each other. Each issues a mapping at count 1; the two differ only in the
time of issue. Bea takes the one that arrives first and refuses the other (`RLTP-TRU-6270`). That much is done
before the devices can know.

When they hear of each other, the log has two documents at one count, apart. The device whose document stands
opens the library's duty again, and the library issues at count 2; Bea takes that whichever of the two she had.
The other device takes the standing document over its own and waits. Once the first has written down count 2,
both hold it, and `issuedAgrees` says `yes`.

Two conditions keep that from running away. A device that is above the count already has issued again and has
not written it down yet: taking the same facts once more opens no duty, leaves the count and leaves the new
document ready to send. And the duty opens only where the class is on for the relationship now: a device that
took its trust back in the meantime owes no mapping (opened anyway, the library's check 6410 fails).

Three wrong readings, each with a run:

- **None issues again.** The devices agree with each other on the document that stands. They agree with Bea only
  where that one happened to arrive first.
- **Both issue again.** Two documents at count 2, and Bea refuses one again.
- **The superseded mapping stays ready to send.** A mapping Bea refused stays in the outbox of its device and is
  sent again whenever its time comes, round after round. A device whose mapping another document takes the place of (the other
  device's, or its own at the next count) takes it out of its outbox. Other documents ready for Bea stay: a note
  written before goes out and arrives.

## The profile changed apart, with a third device and a second friend

The same rule carries the profile. A phone, a laptop and a tablet; Bea gets the profile, Cy does not. Phone and
laptop change the profile before they hear of each other: two profiles under revision 1 with different names.
The profile is a fact with a count like the issued mapping: the highest revision has it, and at one revision the
last in the order, `apart` where the content differs.

Bea takes the one that arrives first. The other she refuses: as other content under her revision
(`RLTP-TRU-6270`), or, where revision 2 reached her before it, as an older revision (`RLTP-TRU-6460`). When the
devices hear of each other, the device whose profile stands puts it out under revision 2. The other device takes
the standing profile and waits. The tablet, which is below the contested revision, takes neither of the two: what
it took it would send, and Bea would refuse it. Once revision 2 is written down, both take that and send it; Bea
takes it, the content she has. Then nothing follows and nothing goes out, round after round; the three devices and Bea hold
the same profile at revision 2 (`profileAgrees`: `yes`), each device goes on writing to Bea, and Cy is as she
was: no document, no change.

- **None puts it out again.** The devices agree on the profile that stands; Bea shows it only where that one
  happened to arrive first (`profileAgrees`: `no` otherwise).
A device that waits may still hold an older profile that never reached Bea, with its repetition due. It sends
nothing of it while it waits: what it has ready of the profile leaves the outbox. (Kept ready, the repetition
goes out after the conflict is known and Bea refuses it, `RLTP-TRU-6460`.) All three end with the next revision.

- **A device below the contested revision takes it.** The tablet sends revision 1 after the conflict was known,
  and Bea refuses it (`RLTP-TRU-6460`).
- **Both put it out again.** No harm here, unlike the mapping: both put out the content that stands, under the
  same revision, and Bea takes it from both. It costs a second document; that is all the rule saves.

`profileAgrees` says `undetermined` while the friend and a device are at different revisions, and where a device
holds no connection with the friend: a device that removed Bea has nothing to compare, and the two that agree do
not speak for it. A contradiction on one device stands whatever the others have. The same holds for
`issuedAgrees` (run: the laptop removes Cy).

## A second friend: what gives way on one connection stays ready on the other

The phone trusts Bea and Cy, the laptop trusts Bea; what the phone sent Cy is lost on the way, so its mapping for
Cy is in the outbox only. Whichever document stands for Bea, the phone clears the mapping it had ready on the
connection to Bea and keeps the one for Cy; Cy takes it when its time comes, and the devices agree with each
friend. `issuedAgrees` compares each connection of a device with the friend's end of that connection.

- **What gives way is cleared on every connection.** The phone holds as issued for Cy what it will never send;
  Cy never hears of the trust, and the library's checks find nothing.

## Removing and blocking beside meeting the same person again

Phone and laptop hold Ben, and Cy, whom the person blocked before the log of facts began. Apart from each other
the laptop removes Ben, or blocks him, or both, and the phone meets Ben again; before it hears of the laptop it
writes Ben a note that is not carried yet. Three scenes each: the library put the old connection in use, or the
new one, or the two are not recognised as one yet when the phone hears (the documents of the recognition are held
back). Real holders on all sides; `REMEET.md` has the removal without the log of facts.

A removal and a block say which connections they reached: the labels the relationship had on the acting device.
That is what decides, not the name of the contact or of the relationship (rltp#25, rltp#26: an act reaches what
its device had before it).

**The removal.** Where the contact has nothing but the connections named, it goes by the library's own removal.
Where its relationship keeps a connection the removal does not name, only the named ones go (`withoutTuples`;
the library has no act for it). In all three scenes the phone keeps Ben on the new connection, the library's
checks hold, the note written before goes out and Ben has it, a note written after is taken and its receipt
comes back, and taking the same facts again or opening anew changes nothing. The laptop, taking Ben over from
the phone as the phone had him, ends with the new connection only.

Where the old connection leads on Ben's side, two things do not arrive, and nothing tells either side: Ben's
note to the person (`REMEET.md`), and the person's trust given after: Ben's holder refuses the mapping on the
connection it set aside (`RLTP-TRU-6240`). A note of the person's does arrive there.

Where the note written before went out on the connection that is gone now (the old one led, or the two were not
recognised as one), Ben has it, but the phone refuses his receipt: the note stays in the outbox and never counts
as arrived. The library's own removal of a whole contact leaves such a note in the same way.

**What was decided goes by connection.** A block and an unblocking are read per connection, and for each
connection the last decision in the order of the log has it, under whatever relationship it was written. Run: the
phone blocks Ben as it met him again, before the two encounters are recognised as one; the older relationship
takes the new one in; the person unblocks him. The block stands in the log under the relationship that was taken
in, the unblocking under the one that took it in. Taking the whole log again leaves Ben open, the phone writes to
him and Cy stays blocked. (The library keeps the relationship that was taken in as a shell without connections,
and keeps it in its list of what is blocked; the contact is what shows and decides.) WRONG, a decision counts
under the name it was written under: taking the log again blocks Ben, and no unblocking the person can do is
ever read.

**Checked in every run of this group:** a holder that took the log holds what the log says. Taking the whole log
once more changes neither who is there, on which connections, who is blocked, nor the profile (`settled`).

**Observed, not solved: a name and trust under a contact a union took in.** The phone names the newer contact
and gives it trust before the two are recognised as one. The library carries both over to the contact that
stays. The log has them under the contact that is no more: a device taking the log finds no one to put them on
and reports them (`without`). On the phone nothing is lost. A device that comes to hold Ben without having been
there does not get the name or the class from the log. Facts about a contact would have to be written by
connection, as the issued mapping is, or be written again under the contact that stays.

**Two removals of one contact.** The phone took the laptop's removal, kept Ben on the new connection, and the
person removes him there too. Both removals count: the log names both connections as removed (a later removal
does not take the place of an earlier one), and a device whose state is from before either keeps neither,
whether it held Ben on the old connection only or on both. WRONG, only the later removal counts: that device
keeps Ben on the connection the person removed first.

- **The removal takes the contact with all it has now** (reading B). Ben, whom the person just met again, is
  gone from the phone.

**The block.** The phone that takes the laptop's block holds Ben as a phone that blocked him itself does: the
relationship the new connection is united with is blocked (the library's rule for a union, Message Tasks 6030),
whichever connection leads, and also where the union comes after the phone heard. It refuses to write to Ben,
shows nothing of what Ben writes, and still does so when opened anew. The note written before it heard of the
block goes out: it was out of the person's hands. When the laptop, which knows of nothing but its own block,
takes it back, the phone is open again in both directions. Cy, of whom the log says nothing, stays blocked
throughout.

**Both.** The laptop blocks Ben and then removes him. The old connection goes with its block; the new one stays
and is open, as after the same three acts on one device (block, remove, meet again). The same whether the phone
hears of both at once or of the block first and of the removal later, and in all three scenes.

- **A block goes by the name of its relationship.** The relationship of the first encounter keeps its name when
  it takes the second in. So the new connection is blocked where the two were recognised as one before the phone
  heard, and open where they were not: the outcome hangs on an order no person chose.

Assumption of the session, not decided: a block reaches the relationship that holds a connection it names, and
ends for a relationship once every connection it named there is removed. The other reading (a block follows the
person through a removal) is not run.

**A note that waits for a contact the other device removed.** The phone wrote Ben and Cy a note each; both were
lost on the way and their repetition is due. The laptop removed Ben. The phone takes the removal with the
library's own removal, and the waiting note for Ben leaves with the next repetition all the same: Ben takes it,
and his receipt finds no connection on the phone. The note for Cy is untouched. The library's removal does not
take a waiting note back, and this bench adds no rule that does; whether it should is not decided here.

## A device loses what is not in the log

The outbox, the duties and what the holder waits for are not facts. A laptop that gave trust, issued the mapping
and lost its outbox before the mapping reached Bea goes on as if nothing had happened: the library's checks hold
(the mapping counts as out), nothing is sent however often the holder is asked, and Bea never hears of the trust.
`issuedAgrees` stays `undetermined`: for all the devices know the document is on its way.

After such a loss the device owes again everything a class that is on delivers (`afterLoss`: the library's rule,
run from all classes off). The library issues the mapping at the next count, Bea takes it, the laptop writes the
count down and the phone follows without sending. The device cannot tell whether the lost document had arrived;
where it had, Bea takes the next count all the same and refuses nothing. For a mapping the device owes again only
what it issued itself or what nobody issued: a document another device issued is that device's to deliver. The
profile is owed again the same way, and Bea shows it.

`issuedAgrees` has three outcomes: `yes` (every device holds as issued what the friend took), `no` (a device
holds as issued, at a count the friend has reached, another document), `undetermined` (the friend has not
reached the count yet). Documents are compared by what they hold, not by the order of their fields.

## A receipt reaches the device that did not send

The phone writes Bea a note. Bea takes it, and her receipt reaches the laptop only. The laptop refuses the
receipt and keeps nothing of it: its outbox is as it was and its state names the note nowhere (`arrivedFor`,
which looks at the outbox, says `no`). The phone has sent and has
no receipt (`undetermined`). When the note's time comes the phone sends it again; Bea knows it, answers with a
receipt again, and the phone knows (`yes`). Bea has the note once.

So in this set-up a receipt that goes astray costs one more sending by the device that sent and one more
receipt from the friend's device, and nothing from the person on either side. It does not carry over: if the
phone were gone before that, the laptop would have neither the note nor the receipt.

That is the set-up of this bench, not the limit of the library. The laptop here is a holder on a copy of the
phone's state and is not admitted as a device to the person's own log. With that admission (`own-log`) the
library holds a checked receipt that arrives early and matches it when the entry of the sending arrives, without
the friend's device acting again (review, 27.12., own run; on the row store of 0.52.0 that run fails on a key
length, which 0.53.0 changes). No run of this bench shows that yet.

## Checked the wrong way round

Each rule was falsified once and at least one run turned red (94 falsifications). Taking facts over: the six
kinds of fact not read off the act; the first entry of a fact standing instead of the last; the issued document
ignored; the duty opened beside it; no duty opened at all; a block put whatever it names, not reported, never
put; nothing following; name, class, profile not put; the profile duty missing, opened beside the class duty,
opened with the class off, opened without a new revision; removed contacts staying; the four ways to get
`issuedAgrees` wrong; documents compared field order and all; the first hand-out of an opened holder dropped; the
facts of an act written one by one. Which document stands: the last in the order whatever its count; never
apart; apart though one knew the other; apart though the documents are the same; a document at the same count
never taken over. Issuing again: none, both, the device that gave way, though above the count, though the class is off; the superseded mapping kept ready;
documents of any kind cleared with it; cleared on every connection. Writing down: what was issued since not written; what the log has
written again. Loss: what was owed and ready kept; nothing owed after it; the other device's mapping owed too;
its own not owed. Receipts: a document the device does not know counted as on its way; sent counted as arrived; arrival never
known. The profile: the last in the order whatever its revision; none, both, the device that gave way putting it
out again, though above the revision; its own kept ready when put out again and when given way; never taken at
the same revision, always taken; put out again under the same revision; not written down, written down again; a device below the contested
revision taking it, nobody taking it, no higher revision taken.
Agreement with a friend: any end of the friend compared; a device with nothing to compare passed over; no
device counted as agreement; the seven ways to get `profileAgrees` wrong. Removal and block beside meeting again: the connections reached not written down, for a removal, a block and
an unblocking; a block under another name standing whatever came after; only the later of two removals counting; the removal taking the contact always, never taking a whole relationship, leaving the named
connections, not removing a contact that is gone; a block that names nothing not reported; what the log does
not speak of opened; a block staying though its connections were removed, an unblocking blocking, a block never
put, never taken back, read by what the relationship has now only, by the name of its relationship always, and
not by its name where that reading is asked for. A run of its own shows that a copy handed out by the device that took the facts over is seen.

## Not shown here

- Receipts are not written as facts.
- A device that issued again after a loss, while the other device issued apart: the rule above for documents
  apart covers the counts, no run shows the two together.
- That a document arrived is not a fact: after a loss a device issues again though the first had arrived.
- A device that takes over a note another device sent, with the receipt already gone astray: no run. Sent notes
  on a second device are in `RELATION.md`.
- The removal of the device that founded a relationship after another device went on: the devices of this bench
  share one secret and are not admitted to the person's own log, so no run shows it. The change of authority
  over a log is in `AUTHORITY.md`; that the remaining device's holder still works is not shown anywhere.
- A removal that reaches one relationship of a contact wholly and another in part: the bench stops with an
  error; no run has such a contact.
- A third encounter (a relationship that would keep two connections), Ben with two devices, and what the
  other person is told of a removal: as in `REMEET.md`.
- The facts here are in one log. A removal that reaches a united relationship through the logs of the
  relationships and the person's directory is in `TUPLES.md`, as a model.
- After a loss, which connection of a relationship the standing mapping belongs to: the rule looks at any
  connection of the relationship. A relationship with two connections (met again) is not run here.
- The profile changed apart for a friend who gets it on two connections, and a profile changed again while the
  repair is under way: no run.
- A note that was handed out and not delivered is lost with the outbox: it is no fact here, and no rule of this
  bench brings it back (review, 27.12., own run).
- Two devices taking over apart after a removal: `ANSWER.md`.
- One relationship per friend; three devices and two friends at most.
