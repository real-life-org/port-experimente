# A device that answers for its own work

Status: a model, not a specification and not the library. `own-rule.ts`
is the rule, `own-cases.ts` the cases as data, `own-run.ts` the run with
its record; `tests/own-devices-own.test.ts` judges the record. The table
below is written from the record by `write-own.ts`, not by hand.

## What it is for

The benches before this one found what a second device needs from the
phone ([CONTEXT.md](CONTEXT.md)) and what it owes at the mediator
(trust-protocol `binding/README.md`). This model says what such a device
does with it: one device, a second device of a person ("following") or the
first ("main"), with a store of its own. It is the target the library is
to be built against; where the published library does otherwise today, the
model is not wrong for that.

What the device does not do here: it reaches no sister device. What it
owes the sister is written as a debt and stays one.

## The rule, in ten lines

1. **Role before anything is prepared.** A following device sends
   messages, marks them read, takes a stock, takes what it fetched and
   works off its own tasks. Any other act answers `following-device`.
2. **Opening.** The installation is written once. A store that is a
   device's is never opened as a single holder, nor as another
   installation, admission or role; an opening that finds that halts, and
   nothing happens after it.
3. **A stock** is taken whole, only as a later revision of the same
   admission and generation; the same revision with other content is a
   conflict. What it means for the device's own is work of its own, done at
   the next resume.
4. **A send** goes to the first of the contact's relationships, in the
   phone's order, whose leading channel is not blocked, released for
   messages and ready; ready is what the stock says or a message this
   device took on exactly that channel.
5. **Every pickup has one outcome**, written with what it rests on and
   with the release that is then owed: taken; taken and not shown
   (blocked); known; a finding; kept for another to decide (no ground, not
   released, the phone's work); refused; unopened.
6. **Kept is not acknowledged.** A message on a channel that is not
   released, or to a key the stock does not hold, is kept and not shown.
7. **A finding** is written where an acknowledgement is checked against a
   send of this device, with a place of its own.
8. **A stop is not "not delivered".** A send whose channel ended, whose
   contact is gone or blocked is no longer handed out, with its reason; a
   late acknowledgement is still a finding.
9. **A release** is a task: owed from the write of the pickup, ended by
   "released" or "not found", kept by an answer that was lost.
10. **The conversation** is a function of the entries, the sends and the
    stock.

## The record

<!-- record -->

### whole: a following device from an empty store: made, a stock, a send, its acknowledgement, a message, the mark as read, a restart

Start: 0 step(s) before the record. Verdict of the record: as expected at every step.

| Step | Done | Answer | Wrote in its one write | Handed to the carrier | The case is about |
|---|---|---|---|---|---|
| 0 | open as inst-L (following) | made | installation inst-L of adm-1/1 as following | nothing | the installation is written once |
| 1 | stock 1 | applied | stock 1; follow stops, held | nothing |  |
| 2 | send a1 to c-F | sent | send a1; entry 1 sent; content d(text\|hi); debt to the sister from 1 | message d(message\|a1\|peer-1) → peer-1 | the send, its entry and its content stand in one write, and one message goes to the channel's key |
| 3 | fetch f1: ack d(ack\|a1) for own-1 | delivered | entry 2 finding; content d(ack\|a1); send a1 ended: delivered; debt to the sister from 1; task release f1 | nothing | the finding has a place of its own, ends the send, and stands with the release that is owed |
| 4 | fetch f2: message d(doc\|m1\|hello\|1) for own-1 | taken | done pair/1\|m1; entry 3 got; content d(text\|hello); content d(doc\|m1\|hello\|1); ack owed for d(doc\|m1\|hello\|1); earned pair/1; debt to the sister from 1; task release f2 | ack for d(doc\|m1\|hello\|1) → peer-1 | completion, entry, text, original, the acknowledgement owed and the release owed stand in one write |
| 5 | release of f1 answered released | released | task release f1 done | nothing |  |
| 6 | release of f2 answered lost | still owed | nothing | nothing | a release without an answer stays owed |
| 7 | read a2 | marked | entry 4 read; debt to the sister from 1 | nothing |  |
| 8 | restart | down | nothing | nothing |  |
| 9 | send a3 to c-F | not open | nothing | nothing |  |
| 10 | open as inst-L (following) | opened | nothing | nothing |  |
| 11 | resume | resumed | nothing | ack for d(doc\|m1\|hello\|1) → peer-1; release f2 | after the restart the device hands out the acknowledgement it owes and the release it owes; the send that was delivered is not handed out again |
| 12 | release of f2 answered not_found | released | task release f2 done | nothing | not found ends the task as released does |

### role: a following device is asked for an act that is the phone's

Start: 2 step(s) before the record. Verdict of the record: as expected at every step.

| Step | Done | Answer | Wrote in its one write | Handed to the carrier | The case is about |
|---|---|---|---|---|---|
| 0 | act trust | following-device | nothing | nothing | the act is refused before anything is written or handed out |
| 1 | resume | resumed | nothing | nothing | and nothing of it comes at the next resume |

### not-released: a contact the phone has scanned and not finished meeting

Start: 2 step(s) before the record. Verdict of the record: as expected at every step.

| Step | Done | Answer | Wrote in its one write | Handed to the carrier | The case is about |
|---|---|---|---|---|---|
| 0 | send a1 to c-F | refused: not-released | nothing | nothing | no send to a channel that is not released |
| 1 | fetch f1: message d(doc\|m1\|hello\|1) for own-1 | held: not released | held f1 d(doc\|m1\|hello\|1); task release f1; debt to the phone: d(doc\|m1\|hello\|1) | nothing | its message is kept and not shown, and no acknowledgement goes out |

### no-ground: a message to a key the stock does not hold, and a document that is the phone's to decide

Start: 2 step(s) before the record. Verdict of the record: as expected at every step.

| Step | Done | Answer | Wrote in its one write | Handed to the carrier | The case is about |
|---|---|---|---|---|---|
| 0 | fetch f1: message d(doc\|m9\|who\|9) for own-9 | held: no ground | held f1 d(doc\|m9\|who\|9); task release f1; debt to the phone: d(doc\|m9\|who\|9) | nothing | kept, not refused |
| 1 | fetch f2: other d(star) for own-1 | held: the phone's | held f2 d(star); task release f2; debt to the phone: d(star) | nothing | the phone's work is kept for the phone |

### blocked: a contact the phone blocked

Start: 2 step(s) before the record. Verdict of the record: as expected at every step.

| Step | Done | Answer | Wrote in its one write | Handed to the carrier | The case is about |
|---|---|---|---|---|---|
| 0 | send a1 to c-F | refused: blocked | nothing | nothing | no send to a blocked contact |
| 1 | fetch f1: message d(doc\|m1\|hello\|1) for own-1 | taken, not shown: blocked | done pair/1\|m1; ack owed for d(doc\|m1\|hello\|1); task release f1 | ack for d(doc\|m1\|hello\|1) → peer-1 | its message is completed and acknowledged, and no entry is written |

### opening: a store that is a device's is opened as something else

Start: 3 step(s) before the record. Verdict of the record: as expected at every step.

| Step | Done | Answer | Wrote in its one write | Handed to the carrier | The case is about |
|---|---|---|---|---|---|
| 0 | open as a single holder | halted: a device's store, opened as a single holder | nothing | nothing | never as a single holder |
| 1 | open as inst-L (following) | halted: a device's store, opened as a single holder | nothing | nothing |  |
| 2 | send a1 to c-F | not open | nothing | nothing | and nothing happens after the halt |

### stock: stocks that are not the next one

Start: 2 step(s) before the record. Verdict of the record: as expected at every step.

| Step | Done | Answer | Wrote in its one write | Handed to the carrier | The case is about |
|---|---|---|---|---|---|
| 0 | stock 4 | older | nothing | nothing | an older stock does nothing |
| 1 | stock 5 | same | nothing | nothing |  |
| 2 | stock 5 | conflict | nothing | nothing | the same revision with other content is a conflict |
| 3 | stock 6 | incomplete: contact c-F names a relationship that is not in the stock | nothing | nothing | a stock with a gap is not taken |
| 4 | send a1 to c-F | sent | send a1; entry 1 sent; content d(text\|hi); debt to the sister from 1 | message d(message\|a1\|peer-1) → peer-1 | and the stock in place still stands: the contact is not blocked |

### stop: a send is open when the phone's next stock retires its channel

Start: 3 step(s) before the record. Verdict of the record: as expected at every step.

| Step | Done | Answer | Wrote in its one write | Handed to the carrier | The case is about |
|---|---|---|---|---|---|
| 0 | stock 2 | applied | stock 2; follow stops, held | nothing |  |
| 1 | resume | resumed | send a1 stopped: the channel has ended | nothing | the send is stopped with its reason and is not handed out again |
| 2 | fetch f1: ack d(ack\|a1) for own-1 | delivered | entry 2 finding; content d(ack\|a1); debt to the sister from 1; task release f1 | nothing | a late acknowledgement is still a finding |
| 3 | send a2 to c-F | sent | send a2; entry 3 sent; content d(text\|again); debt to the sister from 1 | message d(message\|a2\|peer-2) → peer-2 | a new send of the person goes to the new channel's key |

### A check taken away

| Without | Case | First step that differs | Answer there |
|---|---|---|---|
| role | role | 0 | done |
| released | not-released | 0 | refused: not-ready |
| blocked | blocked | 0 | sent |
| opening | opening | 0 | opened |
| monotone | stock | 0 | applied |
| whole | stock | 3 | applied |
| stop | stop | 1 | resumed |

<!-- /record -->

## What the model leaves out

- **The sister.** No entry, content or finding reaches another device.
- **Time.** Nothing falls due and nothing expires; `resume` hands out
  whatever runs.
- **Bounds.** No limit of size or number, no full store, no write that
  breaks off between its rows, no unknown outcome of a write.
- **What a stock leaves to do for what is kept.** A stock notes that the
  kept originals are to be looked at again; the model does not yet do it.
- **The carrier's answer to a hand-over**, and a transport report.
- **Several relationships of one contact**, aliases, a union of contacts.
- **The published library.** No case is run against it yet; which cases
  it carries today and which it cannot run is the next step.
