# The device that opened a relationship is removed

The phone met Bea and is then removed. Does the person still have the relationship? And if the phone had accepted
Bea's request and was removed before its answer reached her: who hands the answer out, and what does Bea get?

Decided: what a removed device wrote without its removal before it does not count (rltp#17). A relationship it
opened stays if another device had got it, and is gone with the device otherwise (rltp#21, point 4).

The log of the relation is the bench's, under the rule set of `side.ts` with a key per device; the holders are
real ones of the library (0.52.0). Which entries count is read off the log. A holder is then opened on what
counts. Code: `opener.ts`, runs: `tests/log-opener.test.ts`.

One kind is added to the rule set: `held` {contact}, with the holder's state as its one content. A device writes
it after an act and after taking the relationship over. It follows the rule of every entry a key in use writes.

*An assumption of this bench, not a decision:* a device that takes a relationship over writes its own `held`.
Without it nothing of that device would carry the relationship once the opener's entries fall.

## Reading

`relationshipOf(log, contact)`: the last `held` in effect for the contact, in the order of the log. `yes` with
the state; `no` if no `held` is in effect; `undetermined` if the entry is here and its state is not.

`holderFor(device, base, log, contact, request?)`: a holder opened on the device's own state with the
relationship as the log has it. What is owed for the relationship (the answer in the outbox) is taken only where
the sending is the device's own by the log (`sends` of `answer.ts`).

## The device that manages did not know the log

It removes the phone on the log's first entry, so the removal stands beside all the phone wrote.

**The laptop had got the relationship.** It took the log, opened its holder, wrote its `held`, and wrote Bea.
The phone, knowing nothing, wrote on.

- All five entries of the phone fall, also the one it wrote last. The laptop's two stay.
- The relationship stands by the laptop's entry, on every replica.
- The laptop writes Bea after the removal and she writes back; both notes arrive.
- A tablet that has only the log opens a holder on what counts and exchanges notes with Bea. She has one contact.
- Read wrongly (what fell counts), the phone's last entry has the relationship, with what the phone made of
  the contact after the laptop's work.

**No other device had got it.** Nothing in the log counts. The relationship is `no`, no holder is opened, a
device of the person has no contact and cannot write Bea. Read wrongly, a holder is opened on the removed phone's
entry and Bea takes its note: nothing but the rule ends the relationship. Shutting a device out by keys is not
part of this.

**The entries without the state they name:** `undetermined`, no holder.

## The device that manages had the log

What the phone wrote before the removal stays. The relationship stands by the phone's entry; a laptop that gets
the log only now takes it over and exchanges notes with Bea. What the phone writes after does not count.

## The phone accepted and is removed before its answer reached Bea

The acceptance holds the answer document as the phone's holder handed it out. The removal stands after it, so
the acceptance counts and its sending is with no device. Laptop and tablet each take it over.

**Apart.** By the log the sending is each one's own. Each opens its holder with what is owed, and the holder
offers the answer: byte for byte the document the acceptance holds and the phone's holder made. Bea takes the
first (`unique`), knows the second (`duplicate-known`), and gives a receipt for each. Each holder takes its
receipt and offers the answer no more. Bea has one contact; both devices exchange notes with her.

**They hear of each other first.** The sending is with one of them, the same on both replicas; not with the
other, not with the phone. The other's holder is opened without what is owed and offers nothing. (Opened wrongly
with what is owed, it offers the answer.) The one hands it out, takes Bea's receipt and writes it down; then the
sending is with none.

A device that has the entries and the state but not the answer document: `undetermined`, no holder.

**An answer of its own.** A device that took the relationship over holds no request: it cannot answer again. A
tablet opened on the phone's whole state can, and makes other bytes. Bea takes both answers as new and has one
contact; both devices' notes arrive.

## What two devices on one state do to the rest

Where two holders were opened on the same state and both go on, each issues what the person owes Bea by the
same counts. Bea takes the first device's star, group star and continuity probe and refuses the second's
(`RLTP-TRU-5150`, `RLTP-TRU-6700`). Seen in two runs: the two takers after they heard of each other, and the
tablet opened on the phone's whole state. The notes arrive all the same. Not seen where the two takers stayed
apart; why not is not looked at here.

Receipts for what the removed phone sent still reach the device that took over, and it refuses them: it has not
the phone's outbox. That is the subject of `OWN.md`.

## Checked

Seven runs. Eighteen falsifications of `opener.ts` and `side.ts` each turn at least one run red: which `held`
counts (six ways), the three answers, a holder opened though nothing stands, taking what is owed (three ways), a
missing answer document, contents not handed on, a state written for another contact, the form of `held` (two
ways), and the rule that an entry beside the removal of its key falls.

## Not shown

- Two devices that write `held` apart. Here they write one after the other; joining two states is `DERIVE.md`.
- A holder state in the log is the whole state of the device. What of it a relationship needs is `STATE.md`.
- Keys are names: nothing is signed or encrypted in the log. The removed phone still has the tuple's secret.
- Which of the two answers of its own Bea keeps, and what her holder does with the second.
- The manager acting in a log it learns of late (`RECOVER.md`, "A log whose listing fell").
