# An encounter on several devices of one person, with real holders

Bench: [`encounter.ts`](encounter.ts), run by
[`tests/log-encounter.test.ts`](../../../tests/log-encounter.test.ts)
(33 tests). It stands on the foundation, the exchange and the rule set of
devices ([FOUNDATION.md](FOUNDATION.md)) and uses the published library
(`rltp-context` = `@real-life/trust-protocol` 0.51.0) unchanged.

## What it is for

A person meets a friend on one device. The person's other devices are to
hold the same relationship: same contact, same keys, able to write. The
library has no import and no export of a relationship, and copying one
device's holder state to another is not the design: every device is
independent, and what the devices share is the person's log.

The bench tries one way to get there by the log alone, **replaying**:

- the person's log carries what the person did (`act`: found, show, scan,
  decide, message, depart, merge; each with a seed and a time, a decision with the
  request it answers) and every document
  a device took in (`took`: the envelope is the entry's one content, with
  the time);
- every device, the acting one included, applies an entry by the same
  routine: it runs the library's own act under the entry's seed (the
  library's entropy is a port), at the entry's time, with the entry's id as
  the act id, and then lets the library issue what follows, under a seed
  derived from the entry's id;
- a document is one device's to send: the device that wrote the entry it
  first followed from. Every other device holds it back, also when the
  library offers it again later.

Nothing is written into a holder's store from outside.

The bench answers whether this works, and where it stops. It does not say
that this is the way to build it: the other way, a device attesting to the
others what it holds, needs entry points the library does not have and is
not run here.

## The world of the bench

- A person: one seed, a founder key, three devices (`dev-1` may write and
  manage, `dev-2` and `dev-3` may write). Each device has its own replica of the
  person's log, its own empty store, its own holder over the person's seed,
  and its own replica of the lineage log of the person's community.
- A friend: one real holder.
- Devices exchange through the gate of the rule set (`mayServe`), entries
  first, then contents. Documents between a device and the friend are
  handed over by the test; there is no mediator.
- Time is a counter the test advances.

## What it shows, and the run that shows it

"The same holder state" means: what the two holders have stored
(`store.read().state`) is equal, compared as a whole. What a holder keeps
outside of it (the running engine, caches) is not compared.

| What | Run |
| --- | --- |
| The person scans on the first device. The second device, whose holder was empty, gets the log in pages of one and applies it: its stored holder state **equals** the first one's, entry by entry the library gave the same verdict, the friend refused nothing and holds the person under the name given. Nothing goes out from the second device, and what it holds back is, envelope by envelope, **what the first device sent**. The person then writes on the second device: the friend has that text, the answer shows on both devices with its text, the other device sends nothing, and the states are equal again. | `the person scans on the first device …` |
| The same with the other role: the person shows, takes the friend's request in, and accepts it. | `the person shows on the first device and answers …` |
| The person declines instead: the second device holds the same, and no one has a confirmed contact. | `the person shows on the first device and declines …` |
| **A decision is for the request it names.** Two devices decline the same request before they hear of each other, and a new request comes in on the first: the second device's decision is refused there and does not answer the new request, which stays open until the person answers it. | `two devices decline the same request …` |
| A key the person did not admit gets no entry. The seeds and the envelopes are in the log, so this is what keeps them with the person's devices. (Asking for a content by its name is the foundation's matter and not run again here.) | `a key the person did not admit …` |
| Entries without their envelopes: a device applies up to the first document it does not have, also when a later one is there, and goes on when it has it. | `entries without their envelopes …` |
| The entry of another device is here before its envelope, and the envelope itself comes from the carrier: no second entry; the document is the missing content, and the device goes on. | `the entry of another device is here before its envelope …` |
| What a device wrote after the person removed it is not applied; neither is an `act` without a seed or a `took` without exactly one content. | `what a device wrote after the person removed it …` |
| An entry of the two kinds is in effect and is nothing else (no setting, no reception). An act the bench does not know has no effect. A content that is no envelope counts as a refused document and stops nothing after it. | `an entry of the two kinds is in effect …` |
| **No entry stops the line, whatever it holds.** An act without what it needs (a decision without its request or with another answer than accept or decline, a message without contact or text, a removal without contact, a scan without a card, no name, a time the library does not take) has no effect by the rule set. An act the library refuses, or throws on (seen: a seed used a second time), is refused on every device alike. Neither stops what follows, also when the log is applied again. | `entries an admitted device wrote without what their act needs …` |
| The same as a property: 160 entries of both kinds, deformed at random (fields missing or replaced by odd values, bodies that are no objects, contents that are no envelopes, too many or none; the test shows that each way of deforming was taken). Applying never throws, the valid act after them runs, a second device comes to the same verdicts and the same stored state, and applying again changes no act's answer. Run twice: as the rule set reads the entries (none reaches the library that it throws on), and, wrong on purpose, with every entry applied whatever its form (the library throws on more than fifty; the line goes on). So the line does not depend on the rule set having caught an entry. | `entries deformed at random, …` (both) |
| **Whose a document is to send stays so.** Hours later the library offers documents again that have no receipt yet. The replaying device then acts itself: nothing it holds back for the other device goes out. The acting device sends its own again, also while it applies an entry of the other device. | `whose a document is to send stays so …` |
| An act or a document on a device that was removed, or an act without what it needs, is refused for good: asked on a copy first, nothing is written, and the answer does not say that it waits. | `an act or a document on a device that was removed …` |
| A removed device that gets a document whose entry it has without the content takes nothing: the refusal is final and the content is not put in. | `a removed device that gets a document …` |
| The library throws on a document: the one who handed it in hears the refusal, not that it waits. | `the library throws on a document …` |
| The person acts while an earlier document's envelope is missing: the act is held down, and the answer says that it waits and for which entry. When the envelope is here, it runs. | `the person acts while an earlier document's envelope is missing …` |
| A device that forgot what it had applied applies the log again: the library runs no act a second time (same act id), every document is known, the contact stays, it can write. Afterwards its state differs from before only in a counter of commits, in how often a receipt was answered and in when the next answer is due. | `a device that forgot what it had applied applies the log again …` |
| The same after a decision, accepted or declined, on the deciding device and on the other: every act answers as it did the first time. | `a device that forgot … applies a decision (accept / decline) again …` |
| The friend's message reaches both devices from the carrier before they hear of each other: two entries, and each device shows the message once. A device that has the entry writes no second one and sends nothing again. | `the friend's message reaches both devices …` |
| The person removes the contact on the second device: the first applies the entry and has no contact either. (Nothing is said about the friend's side.) | `the person removes the contact …` |

Each of these fails when the bench is made to do the step wrong: 69
falsifications of `encounter.ts` and of the two kinds in `rules.ts`
(19 of them from an independent review), all noticed by a failing test.

### What the second device must do, shown by doing it wrong

| Wrong | What happens |
| --- | --- |
| Its own entropy instead of the entry's seed | Another contact id; all 15 documents of the friend are refused (`malformed`); it cannot write (`not-ready`). |
| Only the documents, not the acts | No contact; all documents refused. |
| Its own time instead of the entry's | Same contact, and it can write. But the friend's receipts do not fit what the device would have sent, the holder state differs, and the contact shows as `outgoing` where the first device shows `mutual`. |
| Scanning the same card itself | Another contact; the friend refuses the request (`consumed-challenge`). A card is for one scan. |

## The limit: two devices act before they hear of each other

The first device meets one friend; the second device, which does not know
of it, meets another; then they exchange logs. A third device, empty, gets
the log from the first and applies it in the order of the log.

**Minutes apart** (`minutes apart: …`):

- every device has both contacts, under the same ids, and both friends
  take a message from every device;
- no two of the three holders are the same;
- each device refuses receipts (`delivery-ack`) of the other device's
  encounter, and nothing else (6 on the first, 10 on the second, of 33
  entries; on the third some of both, the number differs with the order);
- the second device shows the first friend as `outgoing`, where the first
  device shows `mutual`. The third shows one or the other, depending on
  the order of the log.

**A day apart** (`a day apart: …`): the second device **does not get the
first contact at all**. The first scan is refused on it
(`stale-issuance`), and with it all 15 documents of that encounter.

Two causes, both in how the library works, not in the log (traced by the
independent review in the library's `engine.js`, `encounter/ceremony.js`
and `receive.js`; this bench shows their effects, not the causes):

1. **The library's time does not go back.** An act runs at the later of
   the time given and the latest time the holder has seen
   (`engine.js`: `Math.max(when, state.lastWhen)`). A device that applies
   an older entry after newer ones runs it late: minutes late, the proof
   of the encounter is taken in but not counted (hence `outgoing`); a day
   late, the card is no longer valid.
2. **What a device sends depends on the holder's state at that moment.**
   A receipt names the digest of the document it answers. A device that
   replays the act from another state than the acting device had produces
   another document, so the receipt names one it does not know.

**Tried** (`tried, … apart: …`): an empty holder that applies the whole log
in the order of the entries' times. In both cases it has both contacts
confirmed, both friends take its messages, and two such holders are the
same. That removes cause 1 in these runs. Cause 2 stays: it refuses the 6
receipts of the encounter it applies from another state. And it leans on
the devices' clocks, which nothing here checks.

**Tried, a holder per relation** (`tried, … apart, a holder per relation: …`): an empty device keeps one
holder for each friend and applies to each only that friend's entries, and the founding. Which relation an entry
belongs to is read here from the device that wrote it (each met one friend); with a log per relation it would be
the log the entry stands in. Minutes apart and a day apart alike: both contacts are confirmed, under the ids the
acting devices have; nothing is refused, receipts included; the holder of a relation is the same whichever
relation was built first; both friends take its messages. Both causes fall away, because within one relation the
entries are one line again: its time does not go back, and every entry is applied from the state the acting
device had. One holder for both, over the same log, still refuses (the control in the same test).

What this does not show: two devices that act apart **in the same relation** (run below, "Two devices act apart
in one relation"); anything that needs more than one relation at once (recognising a friend met before, merging two contacts); and whether
the library can keep its state per relation. The bench only runs several holders side by side.

So replaying gives the same holder where the devices apply the same
entries from the same state at times that do not go back; a history
without concurrency does that. With two devices acting independently it
does not, and how far it falls short depends on timing: from refused
receipts and a differing display up to a missing contact. Replacing a
holder by one rebuilt in the order of the log is run for one relation
below; rebuilding in time order after each exchange is not run here.

## Two devices act apart in one relation

Two devices of the person have the same log and the same holder, and then
each acts without hearing of the other; afterwards they exchange their
entries (`tests/log-apart.test.ts`, one friend, real holders). Each run
is made twice. **Going on**: a device applies what comes over behind what
it has run, as everywhere above. **Starting over** (`inOrder` on the
device, tried here, not decided): where an entry that counts comes to
stand before one the device has run, the device starts its holder over
and runs the log in its order, as it already does when an entry it ran
counts no more. Its holder is then always the log run in order.

| Run | Going on | Starting over |
|---|---|---|
| Both write a message. Each takes another document in. Both take the same document in. One writes, the other takes a document in. | The person sees the same messages on both devices, the friend refuses nothing and has each message once, both devices write on. The two holders differ, and differ from a holder that runs the log from the start. | The same for the person and the friend. The holders are the same, and the same as a holder that runs the log from the start. One device starts over, once. |
| The person accepts the friend's request on one device and declines on the other. | The two devices show the contact differently for good: confirmed on one, not on the other. | Both show the same. The decision that stands first in the log holds, the other is refused (`unknown-prompt`); which one stands first is arbitrary (both orders run). No device asks the person anything. |
| The person accepts on both. | One contact, confirmed on both sides. | The same; the second acceptance in the log is refused. |
| The card is shown on one device, the friend's request reaches another that has not heard of the card. | That device refuses the document and has no request, until the friend, who has no receipt, offers the document again. The holders differ. | Card first in the log: the request is on both devices at once. Document first: refused on both, and on both when the friend offers it again. Then the person answers on the device that had refused, and the contact is confirmed on both sides. |
| The person removes the contact on one device and writes to it on the other. | The contact is gone on both, the message has gone out. | The same. |

What this shows for a contact with two continuations (assumption A15 of
the E3 sketch: the person is not asked to choose): with starting over,
the log decides, every device follows, and nothing is put before the
person. Without it the devices can disagree for good. Starting over does
not come free: see the receipt among the limits.

Limits, each run:

- **What went out cannot be called back.** Where the declining stands
  first, the acceptance has gone out all the same: the friend has the
  contact as confirmed, the person's devices do not. The order of the log
  says nothing of time and nothing of what went out. A rule that lets an
  acceptance that went out hold is not tried here.
- **Removing a contact sends nothing** in this version of the library:
  the friend keeps the contact and the message written beside the removal.
- **A receipt can fail to fit** (`named as a limit of starting over: …`).
  A holder makes a document from the state it has, and takes no time that
  lies before the last one it has seen. Both write; the friend takes both
  messages and acknowledges each. Going on: the device that wrote later
  ran the earlier message behind its own, has it in another form than the
  one that went out, and refuses the receipt for it; the writing device
  takes it. The two devices disagree. Starting over: where the log has the
  two messages in the order of their times, both receipts are taken on
  both devices. Where the log has them against their times (the order of
  entries written beside each other is arbitrary), the device that starts
  over makes its own message anew in another form, and the receipt for it
  is refused on both devices alike: the message is with the friend and
  stays without a receipt for the person. A log that puts entries written
  beside each other in the order of their times is not run here; it is one
  of the three ways named in `log-many/STRANDS.md`.
- **While a device waits behind a start over, its holder is the new,
  shorter one** (`named as the price of starting over at once: …`). The
  device had shown a message; an entry of the other device comes to stand
  before it, without its content; the device starts over and waits. Until
  the content is here it shows no message, then both. That the holders
  are the same holds for a line run to its end. Keeping the old holder
  until the new one has run through is not tried here.
- A document sent from a holder that is then started over is handed over
  once (`a start over that stops at a missing content: …`): the device
  keeps which entries it had run, across calls and across further starts,
  so that a line that stops behind a start over and goes on later (the
  content comes, or the entry is given up) hands nothing over as new a
  second time. Every exchange in these runs checks that. The library's
  own next attempt for a document without a receipt is another matter and
  goes out as before. The friend took every later document of both
  devices. Seen beside it and
  not followed up: where both devices answer a request, the friend refuses
  the second `continuity-probe` (`validation-failed`), going on or starting
  over alike.

Not run: more than two devices acting apart, more than one exchange
between acts, a device that starts over while it has documents it has not
sent yet, and what starting over costs with a long log (it runs the whole
log of that holder; with a holder per relation, the log of that relation).

## Two devices acknowledge one document

Two devices fetch the same message before either has heard of the other,
and each acknowledges it (`RECEIVE.md` names the time windows). What does
the friend get? (`tests/log-acks.test.ts`, real holders on both sides.)

| Run | Documents that arrive at the friend | What the friend's holder says | What the friend's app is told |
|---|---|---|---|
| One device; the carrier delivers the message twice, taken in the way of the bench (`take`). The device knows the envelope from its log and acknowledges once. | 1 | new | once |
| Apart from that way: a holder alone, asked twice with one envelope. It acknowledges twice, in two envelopes. | 2 | new, then `duplicate-known`; nothing more is kept | once |
| Two devices, as the bench stands: two acknowledgements that are two documents. | 2 | new, and new again; an entry is kept for each | once |
| Tried: the acknowledgement is made from the document alone. What the library draws while it takes the document in comes from the document and a secret of the person (`fromDocument`), and both devices take the same time. The two envelopes are the same, byte for byte. | 2 | new, then `duplicate-known`; nothing more is kept | once |
| Either half alone (the same draws with different times; the same time with different draws). | 2 | new, and new again | once |

Can the friend's side tell two devices from one?

- The person behind the app: no, in every run. The app is told once.
- Software on the friend's side, as the bench stands: yes. Two documents
  arrive where one device gives one, and both are new to the holder.
- With the acknowledgement made from the document: undetermined. Two
  documents still arrive, so the number of arrivals differs from one
  device. But the second is the first again, to the byte and in what the
  holder says, and that is also what a carrier gives that delivers one
  envelope twice (`named as a limit: …`). The bench cannot say how often
  a carrier does that, so it cannot say what the second arrival tells.

With the acknowledgement made from the document, the two devices also
hold the same once they have met, without either starting over.

What the tried way needs and the bench does not build:

- **A time both devices take without asking each other.** The bench gives
  both the same clock value. The library takes the time of taking in as an
  argument; the document's own time is known only once it is opened. A
  time from the document would need a change in the library.
- **The secret.** What the library draws must not follow from the
  envelope alone, or whoever saw the envelope could draw the same. The
  bench mixes in the person's seed; no run here shows what happens without
  it.

- Not run: what the carrier's operator sees of two fetches and two
  deposits (that is the operator's run), more than two devices, and an
  acknowledgement that goes out after the devices have met (the second
  device then knows the document and, on the log of the relation, does not
  acknowledge again: `log-many/RELATION.md`).

## Two more limits, without any concurrency

- **An entry with a time that is ahead moves the holder's time forward
  for good** (`named as a limit, without any concurrency: …`, with its
  control). A device the person admitted writes an entry, here a document
  that is no envelope, with a time a day ahead. The rule set takes the
  time (it is a time the library takes), the library's time follows it and
  does not go back. The card the person shows next is then from a day
  ahead: the friend cannot scan it, and the person is not asked. The bench
  does not bound an entry's time by anything; what would (the time of the
  entries before it, the device's own clock) is not tried.
- **A content that never comes holds everything after it**
  (`named as a limit: a content that never comes …`). The order is kept on
  purpose: nothing is applied before a document that precedes it. So the
  bench presupposes that a copy of every content stays within reach of
  every device. Until then the device waits, also for the person's own
  acts on it. What ends the waiting when the copy is gone for good is in
  "A content that is gone for good" below.

## A content that is gone for good

The only copy of a document can go with a device: the device took it in,
its entry reached the others, the content did not, and the device is lost.
The rule tried here (`tests/log-gone.test.ts`; an assumption of the bench,
not decided): a device that may write gives the entry up. It holds down
an entry of kind `gone` that names the `took`, with a time and no content.
The `took` then counts for no device: it leaves the line (the rule set
lists it under `given`), and what stands behind it runs. A giving up is an
entry like any other: one written beside the removal of its writer falls.
The document is not shut out. Where its content comes after all, a device
takes it in again as a new entry at the end of the line, the same way as
for an entry that fell (`retake`).

Who gives up, and when, is not settled here. In the bench it is the person
on a device (`giveUp`); whether a device may do it by itself is open.

| Run | Outcome |
|---|---|
| The only copy went with a lost device; a device that stays gives the entry up. | The line goes on on every device that stays, what the person did meanwhile runs, the devices hold the same state, no holder starts over. Each device can say that a document was lost, of which kind and when taken in. It cannot say from whom: the entry does not name the sender. |
| Giving up without ground. | Refused on the device where it has the content, where the entry is no document that counts, where the device was removed. In the log, a `gone` that names an act, names an entry its writer had not seen, carries a content, has no time, or comes from a key that may not write has no effect; the line still waits. |
| The same envelope comes again from the carrier. | Taken in as a new entry at the end; every device shows the message at the place its own time gives it; nothing is told as lost. |
| The device with the copy was only away. | It had run the document. It sees the giving up, starts its holder over without the entry, and takes the document in again at the end. All three devices then hold the same state and show the message. A giving up that was wrong costs one start over on the device that had the copy. |
| A giving up beside the removal of its writer. | It falls; the document counts again and the line waits again, until a device that stays gives it up. |
| Does the document come again by itself? | Undetermined from the person's side: it hangs on the receipt. Where the lost device had not acknowledged the document, the friend's holder offers it again and a device that stays takes it in. Where the receipt went out, the friend's holder offers nothing more. |

Limits, each run:

- **Nothing tells the friend.** Where the lost device had acknowledged the
  document, the friend's holder has a receipt for a document none of the
  person's devices has. The bench has no document that takes a receipt
  back, and none that asks for a document again.
- **The log does not see that a document came again in a new envelope.**
  The friend's holder seals a document anew when it offers it again, so
  the content has another name. The message is shown, and the log still
  tells the old entry as lost. (An entry of kind `took` names the kind of
  document and the time, not the document. Whether an entry that names the
  document, as on the log of a relation in `log-many/RELATION.md`, closes
  this is not run here.)
- **With concurrency the order can differ** (`named as a limit, with
  concurrency: …`). A device that stays went on behind a giving up; the
  giving up then falls, and the content comes after all. That device runs
  the document behind what it did meanwhile, a device that runs the same
  log from the start runs it before, and the two holder states differ. The
  messages shown are the same. This is the limit named above for every
  entry that arrives beside others; the giving up adds one more way into
  it and no way out.
- **A replica that lacks a given-up content is still not whole** by the
  foundation's measure (`whole`): it goes on asking for the content, which
  is what brings it in when a copy turns up.

## An entry a device ran counts no more

Decided 24 Dec 2026: what a device wrote beside its removal has no effect.
An act or a taking in of that device may have been run by the others
before the removal reached them, and a holder takes nothing back.

- **The device starts its holder over**: empty, and it runs the log as it
  now counts, in order. It is then where a device made anew from the same
  log is (states compared), and what it had sent goes out to nobody a
  second time. Run wrong on purpose (`keepFallen`), the device shows a
  message that a device made anew does not.
- **The friend's document is still in the fallen entry.** A device that
  stands holds down its own `took` for it (`retake`) and has the message
  again; the others take that entry over.
- **The same where an entry is not itself beside a removal**: its writer
  was let in by a device that was removed beside that admission. The
  admission falls, the writer never stood, and what it wrote counts no
  more. A document that device took in is not in a fallen entry and is not
  taken again: it is lost to the person unless the friend sends it anew.
- **A contact the removed device removed is there again** on every device:
  the removal of the contact was that device's act, and counts no more.

The cost is a whole run of the log on every device that had applied such
an entry, once per removal that reaches it this way. What the other side
saw meanwhile (a document sent on an act that fell) stays with it: that
is not looked at.

## Numbers

One run each, on the bench's in-memory store.

- One encounter (scanning): 17 entries in the person's log besides the
  genesis and the admissions: 2 acts and 15 documents taken in, of them 10
  receipts. The envelopes are about 43 900 characters of a replica of about
  50 200.
- No time is measured.

## Assumptions of the bench that are not decided

1. **The seed of every act is in the person's log**, and with it every
   device that has the log and the person's seed can derive what the act
   derived.
2. **Every document taken in is an entry**, receipts included (10 of the
   17 entries of an encounter). A `took` entry holds no decision of the
   receiving device and no line of arrival: it is not the reception that
   was decided ([RECEIVE.md](RECEIVE.md)) and does not replace it.
3. **All devices run a library that behaves exactly alike** for the same
   entry, state and time. Nothing here checks what happens when they do
   not; the wrong runs above show the kind of failure.
4. **Every device has the person's seed.** The bench makes each holder
   from it (`seedKeys`). Whether a device with another provider of keys
   could take part is not tried.
5. **Founding is replayed** like any act. Admitting a device is the
   founder key's entry in the rule set; the library's own device register
   (`addDevice`) is not used, and nothing here says who couples a device.
6. **Who sends:** the device that wrote the entry a document first
   followed from, also when the library offers the document again. Each
   device remembers this by the envelope, outside the log, and that memory
   must last (it survives "forgetting what was applied" in the tests; a
   device that lost it is not run). Another device holds back the same
   envelopes (shown without concurrency); nothing here says when it may
   send them in the first one's place.

## What it leaves out

- A device that acts **without the person's seed**: not tried.
- **Key change** on one side, with an old mapping and a restart: not run.
- **Merging contacts**, and the return of a device that was away for a
  long time: not run. Removing a contact is run only without concurrency.
- A real restart (a new holder over the same store): the bench only
  forgets what it had applied.
- More than two devices acting, and more than three devices.
- The carrier, addresses, and what an operator sees: there is no service
  in this bench, so nothing is shown about what an operator can link.
- Receiving as in [RECEIVE.md](RECEIVE.md) (who releases at the mediator,
  who acknowledges) is not joined with this bench.
