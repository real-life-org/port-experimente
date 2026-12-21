# A device that answers for its own work

Status: a model, not a specification and not the library. `own-rule.ts`
is the rule, `own-cases.ts` the cases as data, `own-run.ts` the run with
its record and the verdict; `tests/own-devices-own.test.ts` judges the
record. The record below is written from a run by `write-own.ts`, not by
hand.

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

## The rule

1. **Role before anything is prepared.** A following device sends
   messages, marks them read, takes a stock, takes what it fetched and
   works off its own tasks. Any other act answers `following-device`.
   The role is looked at once more just before a hand-over: a following
   device hands out none of the phone's work, however it came to stand
   in its store.
2. **Opening.** The installation is written once. A store that is a
   device's is never opened as a single holder, nor as another
   installation, admission, generation or role. An opening that finds
   that halts: the halt is written, the holder is closed if it was open,
   and every step after it answers with the halt, a right opening and a
   restart too. An
   empty store with no installation to make is refused, not halted.
3. **A stock** is taken whole, only as a later revision of the same
   admission and generation; the same revision with other content is a
   conflict. The stock that comes into place ends every running send of
   the device whose contact is gone, whose channel has ended or whose
   contact is blocked, with that reason: it is ended for everything that
   goes out from that moment on, and the stop is written by the work the
   stock leaves (rule 12; in the stock's own step where it does its work
   at once). A channel counts for a
   send only as a channel of the send's contact. A later stock does not
   bring such a send back: the person sends anew. A relationship with an
   open channel that belongs to no contact is a gap, and so is a label,
   an own key or a peer key that stands for two channels of one stock.
4. **A send** goes to the first of the contact's relationships, in the
   phone's order, whose leading channel is not blocked, released for
   messages and ready; ready is what the stock says or a message this
   device took and showed on exactly that channel. What the device earned
   so stays when a later stock still does not say "ready", and is never
   passed on to another channel. A send keeps the channel it was made on,
   the key it went to and the key it gave as its way back; a send to an
   earlier id of a contact is a send to that contact.
5. **Every pickup has one outcome**, written with what it rests on, and
   the release of the pickup is given out after that write and not
   before; the one exception is an original that would have to be kept
   and for which there is no room (see 11): it gets no outcome and no
   release, and its pickup can be brought in again. The checks, in this
   order:
   1. the key the document is sealed to is in the stock, or it is a key
      the device knows from an earlier stock (then only an
      acknowledgement goes on), or it is kept (no ground);
      (for the acknowledgement of a send of this device the peer that
      counts in check 3 is the one the send went to: see 7)
   2. the key is still held, or it stays unopened;
   3. the document is from the peer of that channel, or it is refused;
   4. a document that is neither a message nor an acknowledgement is the
      phone's and is kept for it;
   5. a message on a channel that has ended is refused;
   6. a message on a channel that is not released is kept and not
      acknowledged, blocked or not;
      (then the time: a message past its life is refused, see 11)
   7. a message id that was completed is compared: the same body is
      acknowledged anew without a line, another body is refused, under a
      block too;
   8. a first message of a blocked contact is completed and acknowledged
      and not shown, and does not become a line when the block is lifted;
   9. otherwise it is taken: completion, entry, text, original and the
      acknowledgement owed in one write.
   A document that had its outcome repeats it; that pickup is released
   too. The same pickup of a document that is kept is kept once: its
   answer again and its release given out again, also after a later
   stock and also when another pickup of the same document was taken
   meanwhile.
   **What a stock decides for what is kept is decided by the stock and
   the day it came into place**, once, by the same checks as a pickup,
   and written by the work the stock leaves (rule 12; with the stock,
   where it does its work at once); no second pickup is made for it. The kept originals are gone
   through in the order they were kept. One that now has an outcome
   (taken, taken and not shown, refused, unopened, a finding, or the
   outcome another pickup of the same document came to) is settled in
   the write of its unit and is no longer kept; the duty to the phone for it ends
   there. One that is still to be kept stays, with its reason as it now
   is. A document has one outcome, for every pickup of it; no later
   stock changes it, and the time of the next resume changes nothing:
   a block in effect when a kept message can first be taken completes
   it and owes its acknowledgement, and it never becomes a line. A block
   while the channel is not yet released decides nothing. That a
   relationship is absent from a stock proves nothing. A stock hands
   nothing out: an acknowledgement it comes to owe is owed from then on
   and goes out with what is owed, at a resume or with a pickup that
   repeats the document, as long as its time runs (see 11). **What was seen to be the phone's work is the phone's**, for
   every pickup of that document and whatever a later stock says of its
   key.
6. **A finding** is written where an acknowledgement names a send of
   this device, comes in on the key that send gave as its way back and
   comes from the key it went to. It has a place of its own and ends the
   send if it still runs. An acknowledgement that fits no send of this
   device is kept as a fact with its original and a place of its own;
   whose send it acknowledges stays open.
7. **A stop is not "not delivered".** A stopped send is no longer handed
   out; a late acknowledgement is still a finding, and the stop stays
   beside it. For that the device keeps a register of its own keys
   beyond the stock: every key a stock named, with the channel and the
   peer the stock gave it, and whether it is held. That a relationship
   is gone from the stock does not say its key was let go. Only a stock
   that names the key and says so does, in its write and for good; what
   then comes in on it stays unopened, and a later stock that holds the
   key again contradicts what the device wrote and is not taken. A key
   the device knows and that is no channel of the stock in place takes
   an acknowledgement and nothing else: no new message is taken on it
   and no send is handed out again for it. What comes in on it and is no
   acknowledgement is kept, whoever it is from: the stock in place does
   not name the channel and so cannot say who its peer is, and a later
   stock decides. Acknowledgements the device
   already owes still go to the peer they are owed to. This holds for
   every own key, with or without a send of the device on it.
   An acknowledgement of a send of this device is held to the send:
   the key the send gave as its way back and the key it went to then.
   The peer a stock has given that key since does not shut it out; for
   every other document the peer of today counts.
   **Sending again.** What was stopped is sent again only when the
   person says so: the same text to the same contact (by the ids the
   contact has today), as a send of its own on the channel that now
   leads, marked as made again for the earlier one, since the friend may
   get both. Of all the tries made for one first send, one runs at a
   time, and once any of them is known to be delivered none is made
   again; a try that still runs when another is delivered is stopped
   with that reason, and delivered is the one that was acknowledged.
   Another text, or another contact, is an ordinary new send.
   (What the person is shown before saying so, and whether one try at a
   time is right, are questions to the person who decides; see below.)
8. **A release** is a task: owed and first given out with the write of
   the pickup, given out again at every resume, ended by "released" or
   "not found" for this pickup and this document, kept by an answer that
   was lost. An answer for another document ends nothing. The same
   pickup of the same document brought in again is the same task; another
   pickup of that document is another.
9. **Giving out is not the call at the carrier.** What a step gives out
   (a message, an acknowledgement, a release) can be taken to the
   carrier once. A giving out is told from every other by what it is
   for and its number, which is counted with the duty: the attempt of a
   send, the giving out of an acknowledgement, the giving out of a
   release. An order names its giving out; an older order is not taken
   for a later giving out of the same thing, and what was given out
   before the holder went down cannot be carried at all: what is still
   owed is given out anew. Just before the call the device holds the
   order once more to what it owes now, by the one check that also
   decides what a resume gives out: the holder open and not halted, the
   role, and the duty of that kind still open (the send still running,
   the acknowledgement owed and not taken by the carrier, the release
   not answered). A stop, a finding, a halt or an answered release that
   came in between means no call is made. Nothing is chosen anew at the
   call: a send keeps its channel and key, and an acknowledgement that
   is owed goes to its peer also under a block and after the channel is
   gone. Each giving out is counted before any call, so that the device
   never says "never sent" of what may have reached the carrier.
   That the carrier took a send is written, by attempt, and that it
   took an acknowledgement; for a release nothing is written at the
   call, and only the mediator's answer ends the task.
   An acknowledgement the carrier took is not given out again, and its
   other givings out are void; a pickup that repeats its document makes
   it owed again as a new giving out, as long as its time runs (that the document came again says
   the acknowledgement may not have arrived). A release that was
   answered stays answered: the same pickup brought in again owes none.
   What the carrier reports of an attempt it took (a delivery too) is
   no finding: it ends no retry and has no place. The send keeps one
   report, the last one of the highest attempt reported on; a report of
   an older attempt is not kept.
10. **What a finding was checked against** stands with it: the key it
    came in on and the key it came from, for a finding the send's own
    way back and target it was held to, the revision of the stock in
    place at the check, and the admission and generation of the device
    that checked. A fact has what was checked of it and no send.
11. **Time and room.** There is one clock, counted in days; it is the
    world's, moves while the device is down, and no step writes it. A
    message is taken within its life, counted from the day it was
    written, and the time is checked at one place, for a pickup and for
    a kept original alike: on the day the message can first be taken.
    For a kept message that is the day the stock that lets it be taken
    is taken; if that stock comes after the message's life, the message
    is refused then, with no line and no acknowledgement, and if it
    comes in time nothing that happens later takes the message back. A
    send is handed out within its life, counted from the day it was
    made: after that what was given out is not taken to the carrier,
    and the next resume stops the send, if it still runs, with that reason; an
    acknowledgement that comes after all is still a finding. An owed
    acknowledgement is given out for a time after its message was
    taken, and not after; a repeated document then gets none. The
    device keeps so many originals and no more: one for which there is
    no room is not kept, has no outcome, no acknowledgement and no
    release, and so stays at the mediator, to be brought in again. The
    text of a message the person sends is bounded, in Unicode code points;
    a message that comes in is not held to that bound here.
12. **The work a stock leaves, in pieces.** A stock coming into place
    is one write: the stock, and that its work is to do, with the day it
    came into place. What it means for what the device has is work that
    follows, one unit to a write: first the register of own keys (a
    channel of the stock), then the stops (a send of the device), then
    what is kept (an original, in the order it was kept). A unit goes by
    the stock it belongs to and by the day that stock came into place,
    and sees what the units before it wrote; where the work stands is
    written with the unit, and the last unit ends the work in its own
    write. A stock for which the stocks before it leave nothing to do
    (what it would have decided is gone) is closed by a piece of its
    own, which touches nothing else: one such stock to a piece. So the
    oldest stock decides first and by itself: a stock that
    comes into place behind it does not change what it decides, and
    neither does the day a piece is done (the day of the check that a
    finding carries is the day of the piece). A further stock can come
    into place while work is left; it is held to the keys the stocks in
    work will have let go, and to nothing else of their work.
    While work is left, what may depend on it waits and writes nothing:
    every pickup (an acknowledgement too), a message on its way to the
    carrier (the order for it is not used up), and of a resume the whole
    part that is for messages, the stop of a send past its life too.
    A send the person makes meanwhile is not made (the work can change
    which channel is ready, and would stop a new send for a block that
    is gone since) and is not lost: it is kept, in one write, with the
    day, and nothing is given out for it. When no work on a stock is
    left the device makes the kept sends itself, one to a piece, oldest
    first, each by the checks of that day as if it were sent then, but
    with its life counted from the day the person made it. One that may
    not be made then (the contact blocked or gone, no channel ready,
    past its life, the checks of a send made again) ends with the
    reason and stays, to be shown. While a send is kept, a send that
    comes is kept behind it, so that none is made before an earlier
    one. That is an order of making, not of what reaches the carrier:
    the calls are free, and a send whose first giving out was lost goes
    out with a later round. Pickups do not wait for kept sends (what
    they bring is knowledge the kept send is then held to). A kept send
    has its act from the moment it is kept and keeps it when it ends
    unsent: no other send and no work of the phone's can take it. A text that is too long is turned away at
    once. The same act with the same input is the same kept send. What does not
    depend on it goes on: acknowledgements and releases that are owed,
    answers to releases, reports, the mark of reading for the lines that
    are there, the clock, a restart, and on a main device the phone's
    work (the stops go through the messages only, so that work cannot
    hold them up). A resume, too, looks at one thing in a write, through
    what was there when its round began; whether a message must be left
    alone, and whether a send is past its life, is asked when the round
    comes to it.
    Done in its own step or in pieces, the work comes to the same: that
    is what the stock doing all its work at once, as in the cases above,
    stands for.
13. **A write and what became of it.** A step that writes is an
    attempt at the store, and the store has a head: a number that goes
    up by one with every write, and the mark of the write that made it
    (the head it was planned on, the step with all its input, and all
    it would leave in the store). A plan fits the device it was made on
    and no other: the head, and what the holder had in its head (which
    life of the holder it is, whether it is open, what was given out,
    the day, where a round stood). With one of them
    changed it is not written, nothing it would have given out is given
    out, and the step is planned anew. An attempt is written and answered;
    or it fails and the holder knows it (nothing is written, nothing is
    given out); or its answer does not come, and then it is there or it
    is not, and the holder sees the same in both. The holder does not
    find out by doing the step again: it reads the head for the mark of
    the write it tried, and until it has done so it does nothing else
    (the clock and a restart are not its doing; what comes in meanwhile,
    a report too, has to come again). Found, it goes on from what was
    written, open or closed as the write leaves it, and gives out
    nothing of the plan: what is still
    owed is given out anew when it is next looked at, as a new giving
    out with a new number, so a number that was counted and never given
    out can never be carried. Not found, the step may be done anew, on
    the head as it now is and by the checks of that day. A call at the
    carrier that was made stays made whatever becomes of its note: the
    call is never made again to find out; the note alone is written, as
    a write of its own with a fate of its own. That note is no step:
    nothing that comes to the device from outside can ask for it; only
    the holder that made the call and still knows it did writes it, and
    before anything else, so that nothing can come between a call and
    its note. What the holder is told is a copy: nothing done with an
    answer changes what the holder knows of its call. Nothing that is
    no step comes in at the device at all. A holder that finds the store not to be its own closes
    whatever becomes of the write of the halt, and what it had given
    out is gone. A holder that went down
    has forgotten the write it was unsure of, and the call; then what
    was written says what is there. The same act with the same input is
    the same send or the same mark (`same act`), and with other input
    it is refused: for a send the contact, the text and what it was
    made again for; for a mark the lines it was asked for, as a set,
    all of them and no other (they are kept beside the lines it
    marked); an act of the phone's work and a send do not stand for one
    another, whatever the act is called; a stock of the revision in place says `same` or `conflict` as
    before, and one that is older says whether it ever came into
    place, with its day, from what was written when it did; an answer to a release says `released before`
    where that was written, and `no such release` where none was owed;
    a pickup that the mediator brings again is a second pickup, and a
    piece of work or a resume simply goes on from where the store
    stands.
14. **The views.** The conversation with a contact is a function of the
   entries, the sends, the sends that are kept, the stock in place and
   whether work on a stock is left. Every send of the device
   can be read by what it was bound to when it was made, also when its
   contact is gone. Whether the device is being brought up to date is
   a view too: work on a stock is left, or a send is kept. While work
   on a stock is left, every conversation of a contact the stock has
   says so as well (which of them the work will touch is not known
   before it is done), and a send that is written as running is shown
   as being checked, not as running. With only sends kept, the
   conversations they are for say so, by the ids the contacts have
   now, and no other. A kept send stands last in its conversation as
   kept, and what is taken already is there to be read. A kept send
   that was not made stays in its conversation with the reason. The
   kept sends are a view of their own too, by act, with the contact,
   the text, the day and how each stands, whatever the stock says of
   the contact: one whose contact is gone is in no conversation and is
   still there.

## How it is checked

A case has a start and steps. For every step, the start's too, the case
names the answer, the rows of the one write and what is handed to the
carrier, whole and in order. The record keeps, beside what the rule gave
out, what changed in the durable state at each step, read from the state
before and after. The verdict is made from the record and the case, asks
the rule nothing, and holds the record to more than the expectations,
whatever a case expects:

- the record follows the case: each line is the step at its place, with
  its whole input;
- what a step says it wrote is what changed in the durable state, row
  for row. The rows come from comparing the state before and after;
  where a part has no row of its own (the register of own keys follows
  the stock), the record works out what the part must be and a
  difference is a change no row names;
- a stock that is taken ends every running send whose contact is gone,
  whose channel has ended or whose contact is blocked. The verdict works
  that out by itself, from the stock and the channel the send went on
  (the one that had the key it was handed to when it was sent), and
  the change of state must show the stop;
- after an acknowledgement was answered `delivered`, or a stock ended a
  send, no later step hands that message out;
- the clock is followed from the record: no message goes out, given
  out or called, after the life of its send, and no acknowledgement
  after its time; no more originals are kept than there is room for;
  and a release is given out only for a pickup whose document is kept
  or has an outcome;
- a document gets one outcome; an acknowledgement goes out only for a
  document whose outcome is that it was taken or was known, so not for
  one that is kept, refused or unopened; a kept original goes only when
  its document has an outcome, and after a whole step no document that
  has an outcome is still kept. Keeping and outcomes are read from
  the state, not from what a step answers. This does not say that every
  acknowledgement is due, nor that an outcome is the right one: that is
  what the cases fix;
- the carrier is called only with what was given out since the holder
  was opened, once for each giving out, and not with a message that was
  delivered or stopped since, an acknowledgement for a document that was
  not taken or known, or a release whose answer came;
- every transition a case says it is about is carried by exactly one of
  its steps.

The cases written for a stock that does its work in its own step are
also run with the work in pieces, by the same rule: after every stock
one piece at a time until none is left, and every resume one thing at a
time. Each step, made of its pieces, is then held to the case as it is
written, by the same verdict, and the durable end is the same. With the
holder going down and being opened again after any one piece of a
stock's work, what is
compared is less: the durable end, and what holds between the pieces
(what was given out before a restart is gone, so a later step that
would carry it answers otherwise, and rightly).
Between the pieces the record is held to more: what must wait got
"busy" and wrote nothing; a send was kept with its one row, or turned
away, and never made; a piece with no stock in work made the oldest
kept send or ended it, made no other send, stopped none and changed
nothing of what is kept; no kept send was left at the end; no message went out while work on a stock was left; each
piece moved the work on by its one unit to the unit that follows. Of
what a piece changes these things are held to its unit: a send it
stops is the send it stood at; an original that goes, a document that
gets its outcome and a kept original whose reason changes are the one
it stood at; a piece for a key stops nothing, lets nothing go, gives no
outcome and changes no reason. (Other changes a piece might make by
mistake are for the cases to catch: each step, made of its pieces, is
held to the case as written.) A stock for which the stocks before it
left nothing to do is closed by a piece of its own that touches nothing
else. No write cost more than a write may. That cost is the rows
of the write, the entries of the register of keys it brought in or
changed, and its head; the budget (`LIMITS.rows`) was set before the
runs and is 14, the most seen is 12 (a message taken, as a piece), and
the stock that does its work at once costs more. And no work was left
at the end. Five cases are written in pieces, with things
asked of the device in between. For those the verdict lets a stock's
stops be written by its pieces, each once, in the phase that is for
them, forbids everything that goes out from the moment the stock is in
place, and counts a kept message's time by the day its stock came into
place. While a stock is in work, a document that just got its outcome
may still have a further original waiting for its piece; with the work
on that stock done, none may. A resume's round is followed step by
step: whether a send is past its life is asked when it is looked at, so
a stop in a step of the round is for a send that runs and is past its
life on the day of that step; a send that was past its life when the
round began and still runs when the round ends was stopped in it, once
(it does not run any more if its acknowledgement came, a stock stopped
it or another try of it was delivered in the meantime), unless a stock
came into place during the round; and a resume stops nothing else. A release goes out only for a pickup that owes one,
by pickup and document. The day an acknowledgement is owed from is the
day its message could first be taken, and the day a check carries is
the day it was made.

The stock in work after a piece is the same one or, where its work is
done, the one that was next in line before the piece: that is named
before the piece and not read from what stands there afterwards.

Writes and their fates are checked apart from the cases' expectations,
over every case run in pieces. With every write written, the device is
the rule, step for step. Then, at every step of every case that writes,
each other fate is put in. Failed, or lost and not written: nothing
durable changed, the head did not move, nothing new can be carried; the
holder is told so or reads it; the step done anew is the step as it
was, and the rest of the run is the run as it was, answer for answer,
to the same durable end. Lost and written: the holder is told what it
is told when the write is not there; before it has read the head, the
steps tried are turned away and change nothing (the step itself, a
resume, a piece of work, an opening, a pickup, and a report of every
attempt the carrier took; the clock and a restart are not turned away);
reading finds the write; what is durable is what the step wrote, the
head is the head, and the holder is open or closed and its round stands
as the write leaves it; none of what the plan would have given out can
be carried, and a round later still does not give out that number. A call that was made is in the record once, whatever
the fate of its note and of the note's own write. For a piece of work,
the stock, the place, the unit and the stock next in line are kept
with the attempt before it is tried, and in five cases what stands
after the clearing is held to them. An attempt is kept whole: the head
it started from, what was asked, the write that was tried (for a
clearing that writes a note: the note), what the plan would leave in
the store and at which head, whether it was written, and what the
holder was told.
Single runs fix the rest of rule 13: the same act with other input
(each part of the input by itself), the older stock after a later one,
the answered release, the report, the opening and the wrong opening in
every fate, the holder that goes down before a note is there, that a
note cannot be asked for from outside nor changed through the answer
of its call, and a plan held to its device (a
send planned, a stock that blocks written first: the plan is void, and
planned anew the send is refused and leaves no trace; in the other
order the send is bound and the stock stops it; a giving out used up
without a write, the clock moved, or the holder gone down and opened
again makes an older plan void too). Each of the five
things this layer holds to can be taken away, and for each a run then
shows the damage: an old plan written over a newer stock; a write of
another taken for the write that was tried; a step done before the
write is cleared; an order for a send that is not in the store; the
carrier called twice with one giving out.

The verdict follows the kept sends from the inputs: a send is kept
only while the device is not up to date and made at once only when it
is; a piece with no stock in work is for the oldest kept send; the
sends the state shows as made in a step are exactly those the step
stands for, with the contact, the key, what it was made again for and
the day the person made it and the text the person gave; and none is
made past its life. A kept send in the state is the send that was
made, whole, and nothing of it changes afterwards but that it ended.
A message that was made, at once or by a piece, has exactly one new
line, and that line names the send: its document, its message id and
its channel (the conversation finds a delivery by the line, the list
of sends by the send; they must name the same document).
Why a kept send ended unsent is fixed by the cases, not worked out by
the verdict.

Which cases there are, which transitions each carries, and the sequence
of the whole run with exactly what it gives out for the carrier are fixed in
the test, apart from the cases: a page
written anew cannot make one of them go.

The words of a case (`about`, the text of a transition) are what the
author meant; what is checked is the observation at the step. Each check
of the rule can be taken away; for each, one case then fails at a named
step, in a named field, with a named value.

## The record

<!-- record -->

### whole

Meant (the author's words, not checked): a following device from an empty store: made, a stock, a send, its acknowledgement, a message, the mark as read, a restart.

Verdict of the record: every step as expected, the start's too, and every transition named by one step.

| Step | Done | Answer | Wrote in its one write | Given out for the carrier, in order | Called at the carrier | The write is the change of state | Carries |
|---|---|---|---|---|---|---|---|
| step 0 | open as inst-L of adm-1/1 (following) | made | installation inst-L of adm-1/1 as following | nothing |  | yes | made |
| step 1 | stock 1: contacts c-F→r-F; r-F [pair/1 own-1/peer-1 open] | applied | stock 1 | nothing |  | yes |  |
| step 2 | send a1 to c-F: "hi" | sent | send a1; entry 1 sent; content d["text","hi"]; debt to the sister from 1 | message d["message","a1","peer-1"] → peer-1 |  | yes | send |
| step 3 | fetch f1: ack d["ack","a1",1] for own-1 from peer-1 naming d["message","a1","peer-1"] | delivered | entry 2 finding; content d["ack","a1",1]; send a1 ended: delivered; debt to the sister from 1; outcome of d["ack","a1",1]; task release f1 given out 1 | release of pickup f1 (d["ack","a1",1]) |  | yes | finding |
| step 4 | fetch f2: message d["doc","m1","hello",1,1] for own-1 from peer-1 (m1: "hello") | taken | done ["pair/1","m1"]; entry 3 got; content d["text","hello"]; content d["doc","m1","hello",1,1]; ack owed for d["doc","m1","hello",1,1]; earned pair/1; debt to the sister from 1; outcome of d["doc","m1","hello",1,1]; task release f2 given out 1 | ack for d["doc","m1","hello",1,1] → peer-1; release of pickup f2 (d["doc","m1","hello",1,1]) |  | yes | taken |
| step 5 | the release of f1 d["ack","a1",1] is answered: released | released | task release f1 done | nothing |  | yes |  |
| step 6 | the release of f2 d["doc","m1","hello",1,1] is answered: lost | still owed | nothing | nothing |  | yes | lost |
| step 7 | the release of f2 d["ack","a1",1] is answered: not_found | no such release | nothing | nothing |  | yes | other |
| step 8 | read a2: d["doc","m1","hello",1,1] | marked | entry 4 read; debt to the sister from 1 | nothing |  | yes |  |
| step 9 | restart | down | nothing | nothing |  | yes |  |
| step 10 | send a3 to c-F: "x" | not open | nothing | nothing |  | yes |  |
| step 11 | open as inst-L of adm-1/1 (following) | opened | nothing | nothing |  | yes |  |
| step 12 | resume | resumed | ack for d["doc","m1","hello",1,1] given out 2; task release f2 given out 2 | ack for d["doc","m1","hello",1,1] → peer-1; release of pickup f2 (d["doc","m1","hello",1,1]) |  | yes | again |
| step 13 | the release of f2 d["doc","m1","hello",1,1] is answered: not_found | released | task release f2 done | nothing |  | yes | notFound |

Transitions the case must carry (checked: a step of the case names each; the text is what is meant by it):

- `made`: the installation is written once
- `send`: the send, its entry and its content stand in one write, and one message goes to the channel's key
- `finding`: the finding has a place of its own, ends the send, and the release of its pickup is given out after the write
- `taken`: completion, entry, text, original and the acknowledgement owed stand in one write; then the acknowledgement and the release go out
- `lost`: a release without an answer stays owed
- `other`: an answer for another document ends nothing
- `again`: after the restart the device hands out the acknowledgement it owes and the release it owes; the send that was delivered is not handed out again
- `notFound`: not found ends the release as released does

### two-sends

Meant (the author's words, not checked): two sends are open and one is acknowledged: after a restart exactly the other is handed out again.

Verdict of the record: every step as expected, the start's too, and every transition named by one step.

| Step | Done | Answer | Wrote in its one write | Given out for the carrier, in order | Called at the carrier | The write is the change of state | Carries |
|---|---|---|---|---|---|---|---|
| start 0 | open as inst-L of adm-1/1 (following) | made | installation inst-L of adm-1/1 as following | nothing |  | yes |  |
| start 1 | stock 1: contacts c-F→r-F; r-F [pair/1 own-1/peer-1 open] | applied | stock 1 | nothing |  | yes |  |
| start 2 | send a1 to c-F: "hi" | sent | send a1; entry 1 sent; content d["text","hi"]; debt to the sister from 1 | message d["message","a1","peer-1"] → peer-1 |  | yes |  |
| start 3 | send a2 to c-F: "ho" | sent | send a2; entry 2 sent; content d["text","ho"]; debt to the sister from 1 | message d["message","a2","peer-1"] → peer-1 |  | yes |  |
| start 4 | fetch f1: ack d["ack","a1",1] for own-1 from peer-1 naming d["message","a1","peer-1"] | delivered | entry 3 finding; content d["ack","a1",1]; send a1 ended: delivered; debt to the sister from 1; outcome of d["ack","a1",1]; task release f1 given out 1 | release of pickup f1 (d["ack","a1",1]) |  | yes |  |
| start 5 | the release of f1 d["ack","a1",1] is answered: released | released | task release f1 done | nothing |  | yes |  |
| start 6 | restart | down | nothing | nothing |  | yes |  |
| start 7 | open as inst-L of adm-1/1 (following) | opened | nothing | nothing |  | yes |  |
| step 0 | resume | resumed | send a2 attempt 2 | message d["message","a2","peer-1"] → peer-1 |  | yes | one |

Transitions the case must carry (checked: a step of the case names each; the text is what is meant by it):

- `one`: the acknowledged send is not handed out, the open one is

### role

Meant (the author's words, not checked): a following device is asked for an act that is the phone's.

Verdict of the record: every step as expected, the start's too, and every transition named by one step.

| Step | Done | Answer | Wrote in its one write | Given out for the carrier, in order | Called at the carrier | The write is the change of state | Carries |
|---|---|---|---|---|---|---|---|
| start 0 | open as inst-L of adm-1/1 (following) | made | installation inst-L of adm-1/1 as following | nothing |  | yes |  |
| start 1 | stock 1: contacts c-F→r-F; r-F [pair/1 own-1/peer-1 open] | applied | stock 1 | nothing |  | yes |  |
| step 0 | act trust | following-device | nothing | nothing |  | yes | refused |
| step 1 | resume | resumed | nothing | nothing |  | yes | quiet |
| step 2 | act trust | following-device | nothing | nothing |  | yes | again |

Transitions the case must carry (checked: a step of the case names each; the text is what is meant by it):

- `refused`: the act is refused before anything is written or handed out
- `quiet`: and nothing of it comes at the next resume
- `again`: asked again, it is refused for the role, not answered as an act that was done

### not-released

Meant (the author's words, not checked): a contact the phone has scanned and not finished meeting, and the same contact blocked as well.

Verdict of the record: every step as expected, the start's too, and every transition named by one step.

| Step | Done | Answer | Wrote in its one write | Given out for the carrier, in order | Called at the carrier | The write is the change of state | Carries |
|---|---|---|---|---|---|---|---|
| start 0 | open as inst-L of adm-1/1 (following) | made | installation inst-L of adm-1/1 as following | nothing |  | yes |  |
| start 1 | stock 1: contacts c-F→r-F; r-F [pair/1 own-1/peer-1 open not released] | applied | stock 1 | nothing |  | yes |  |
| step 0 | send a1 to c-F: "hi" | refused: not-released | nothing | nothing |  | yes | noSend |
| step 1 | fetch f1: message d["doc","m1","hello",1,1] for own-1 from peer-1 (m1: "hello") | held: not released | held f1 d["doc","m1","hello",1,1]; debt to the phone: d["doc","m1","hello",1,1]; task release f1 given out 1 | release of pickup f1 (d["doc","m1","hello",1,1]) |  | yes | kept |
| step 2 | stock 2: contacts c-F→r-F; r-F blocked [pair/1 own-1/peer-1 open not released] | applied | stock 2 | nothing |  | yes |  |
| step 3 | fetch f2: message d["doc","m2","again",1,1] for own-1 from peer-1 (m2: "again") | held: not released | held f2 d["doc","m2","again",1,1]; debt to the phone: d["doc","m2","again",1,1]; task release f2 given out 1 | release of pickup f2 (d["doc","m2","again",1,1]) |  | yes | keptBlocked |

Transitions the case must carry (checked: a step of the case names each; the text is what is meant by it):

- `noSend`: no send to a channel that is not released
- `kept`: its message is kept and not shown, and no acknowledgement goes out
- `keptBlocked`: blocked as well, it is kept all the same: no acknowledgement for a fresh scan

### no-ground

Meant (the author's words, not checked): a message to a key the stock does not hold, and a document that is the phone's to decide.

Verdict of the record: every step as expected, the start's too, and every transition named by one step.

| Step | Done | Answer | Wrote in its one write | Given out for the carrier, in order | Called at the carrier | The write is the change of state | Carries |
|---|---|---|---|---|---|---|---|
| start 0 | open as inst-L of adm-1/1 (following) | made | installation inst-L of adm-1/1 as following | nothing |  | yes |  |
| start 1 | stock 1: contacts c-F→r-F; r-F [pair/1 own-1/peer-1 open] | applied | stock 1 | nothing |  | yes |  |
| step 0 | fetch f1: message d["doc","m9","who",9,9] for own-9 from peer-9 (m9: "who") | held: no ground | held f1 d["doc","m9","who",9,9]; debt to the phone: d["doc","m9","who",9,9]; task release f1 given out 1 | release of pickup f1 (d["doc","m9","who",9,9]) |  | yes | kept |
| step 1 | fetch f2: other d(star) for own-1 from peer-1 | held: the phone's | held f2 d(star); debt to the phone: d(star); the phone's work: d(star); task release f2 given out 1 | release of pickup f2 (d(star)) |  | yes | phones |

Transitions the case must carry (checked: a step of the case names each; the text is what is meant by it):

- `kept`: kept, not refused
- `phones`: the phone's work is kept for the phone

### blocked

Meant (the author's words, not checked): a contact the phone blocked.

Verdict of the record: every step as expected, the start's too, and every transition named by one step.

| Step | Done | Answer | Wrote in its one write | Given out for the carrier, in order | Called at the carrier | The write is the change of state | Carries |
|---|---|---|---|---|---|---|---|
| start 0 | open as inst-L of adm-1/1 (following) | made | installation inst-L of adm-1/1 as following | nothing |  | yes |  |
| start 1 | stock 1: contacts c-F→r-F; r-F blocked [pair/1 own-1/peer-1 open] | applied | stock 1 | nothing |  | yes |  |
| step 0 | send a1 to c-F: "hi" | refused: blocked | nothing | nothing |  | yes | noSend |
| step 1 | fetch f1: message d["doc","m1","hello",1,1] for own-1 from peer-1 (m1: "hello") | taken, not shown: blocked | done ["pair/1","m1"]; ack owed for d["doc","m1","hello",1,1]; outcome of d["doc","m1","hello",1,1]; task release f1 given out 1 | ack for d["doc","m1","hello",1,1] → peer-1; release of pickup f1 (d["doc","m1","hello",1,1]) |  | yes | quiet |
| step 2 | fetch f2: message d(m1 again) for own-1 from peer-1 (m1: "hello") | known: acknowledged anew, no second line | ack owed for d(m1 again); outcome of d(m1 again); task release f2 given out 1 | ack for d(m1 again) → peer-1; release of pickup f2 (d(m1 again)) |  | yes | same |
| step 3 | fetch f3: message d["doc","m1","another body",1,1] for own-1 from peer-1 (m1: "another body") | refused: the same message id with another body | outcome of d["doc","m1","another body",1,1]; task release f3 given out 1 | release of pickup f3 (d["doc","m1","another body",1,1]) |  | yes | other |
| step 4 | stock 2: contacts c-F→r-F; r-F [pair/1 own-1/peer-1 open] | applied | stock 2 | nothing |  | yes |  |
| step 5 | fetch f4: message d(m1 a third time) for own-1 from peer-1 (m1: "hello") | known: acknowledged anew, no second line | ack owed for d(m1 a third time); outcome of d(m1 a third time); task release f4 given out 1 | ack for d(m1 a third time) → peer-1; release of pickup f4 (d(m1 a third time)) |  | yes | after |

Transitions the case must carry (checked: a step of the case names each; the text is what is meant by it):

- `noSend`: no send to a blocked contact
- `quiet`: its message is completed and acknowledged, and no entry is written
- `same`: the same message in a new document: acknowledged anew, no line
- `other`: the same message id with another body is refused, under the block too
- `after`: after the block is lifted the completed message does not become a line

### peer

Meant (the author's words, not checked): documents that come in on a channel's key from someone who is not its peer, and an acknowledgement that names a send it does not fit.

Verdict of the record: every step as expected, the start's too, and every transition named by one step.

| Step | Done | Answer | Wrote in its one write | Given out for the carrier, in order | Called at the carrier | The write is the change of state | Carries |
|---|---|---|---|---|---|---|---|
| start 0 | open as inst-L of adm-1/1 (following) | made | installation inst-L of adm-1/1 as following | nothing |  | yes |  |
| start 1 | stock 1: contacts c-F→r-F, c-G→r-G; r-F [pair/1 own-1/peer-1 open], r-G [pair/2 own-2/peer-2 open] | applied | stock 1 | nothing |  | yes |  |
| start 2 | send a1 to c-F: "hi" | sent | send a1; entry 1 sent; content d["text","hi"]; debt to the sister from 1 | message d["message","a1","peer-1"] → peer-1 |  | yes |  |
| step 0 | fetch f1: message d["doc","m1","hello",1,2] for own-1 from peer-2 (m1: "hello") | refused: not from the peer of this channel | outcome of d["doc","m1","hello",1,2]; task release f1 given out 1 | release of pickup f1 (d["doc","m1","hello",1,2]) |  | yes | message |
| step 1 | fetch f2: ack d(ack by G) for own-2 from peer-2 naming d["message","a1","peer-1"] | a fact without a send of this device | entry 2 fact; content d(ack by G); debt to the sister from 1; outcome of d(ack by G); task release f2 given out 1 | release of pickup f2 (d(ack by G)) |  | yes | ack |
| step 2 | fetch f3: ack d(ack of the sister's) for own-1 from peer-1 naming d(a send of the sister) | a fact without a send of this device | entry 3 fact; content d(ack of the sister's); debt to the sister from 1; outcome of d(ack of the sister's); task release f3 given out 1 | release of pickup f3 (d(ack of the sister's)) |  | yes | fact |
| step 3 | resume | resumed | send a1 attempt 2; task release f1 given out 2; task release f2 given out 2; task release f3 given out 2 | message d["message","a1","peer-1"] → peer-1; release of pickup f1 (d["doc","m1","hello",1,2]); release of pickup f2 (d(ack by G)); release of pickup f3 (d(ack of the sister's)) |  | yes | still |

Transitions the case must carry (checked: a step of the case names each; the text is what is meant by it):

- `message`: a message from another peer is refused: no line, no acknowledgement, no readiness
- `ack`: an acknowledgement from another peer for a send of this device is no finding
- `fact`: an acknowledgement from the peer for a send this device did not make is kept as a fact with a place of its own
- `still`: and the send is still open and is handed out again

### opening

Meant (the author's words, not checked): a store that is a device's is opened as something else after a restart.

Verdict of the record: every step as expected, the start's too, and every transition named by one step.

| Step | Done | Answer | Wrote in its one write | Given out for the carrier, in order | Called at the carrier | The write is the change of state | Carries |
|---|---|---|---|---|---|---|---|
| start 0 | open as inst-L of adm-1/1 (following) | made | installation inst-L of adm-1/1 as following | nothing |  | yes |  |
| start 1 | stock 1: contacts c-F→r-F; r-F [pair/1 own-1/peer-1 open] | applied | stock 1 | nothing |  | yes |  |
| start 2 | restart | down | nothing | nothing |  | yes |  |
| step 0 | open as a single holder | halted: a device's store, opened as a single holder | halt: a device's store, opened as a single holder | nothing |  | yes | single |
| step 1 | open as inst-L of adm-1/1 (following) | halted: a device's store, opened as a single holder | nothing | nothing |  | yes | halted |
| step 2 | send a1 to c-F: "hi" | halted: a device's store, opened as a single holder | nothing | nothing |  | yes |  |

Transitions the case must carry (checked: a step of the case names each; the text is what is meant by it):

- `single`: never as a single holder
- `halted`: and nothing happens on it after the halt, also when it is then opened rightly

### halt-open

Meant (the author's words, not checked): the same wrong opening while the holder is open and a send is running.

Verdict of the record: every step as expected, the start's too, and every transition named by one step.

| Step | Done | Answer | Wrote in its one write | Given out for the carrier, in order | Called at the carrier | The write is the change of state | Carries |
|---|---|---|---|---|---|---|---|
| start 0 | open as inst-L of adm-1/1 (following) | made | installation inst-L of adm-1/1 as following | nothing |  | yes |  |
| start 1 | stock 1: contacts c-F→r-F; r-F [pair/1 own-1/peer-1 open] | applied | stock 1 | nothing |  | yes |  |
| start 2 | send a1 to c-F: "hi" | sent | send a1; entry 1 sent; content d["text","hi"]; debt to the sister from 1 | message d["message","a1","peer-1"] → peer-1 |  | yes |  |
| step 0 | open as inst-other of adm-1/1 (following) | halted: another installation | halt: another installation | nothing |  | yes | halt |
| step 1 | send a2 to c-F: "x" | halted: another installation | nothing | nothing |  | yes | nothing |
| step 2 | resume | halted: another installation | nothing | nothing |  | yes | quiet |

Transitions the case must carry (checked: a step of the case names each; the text is what is meant by it):

- `halt`: the wrong opening halts
- `nothing`: no send after it
- `quiet`: and the running send is not handed out again

### empty

Meant (the author's words, not checked): an empty store and no installation to make.

Verdict of the record: every step as expected, the start's too, and every transition named by one step.

| Step | Done | Answer | Wrote in its one write | Given out for the carrier, in order | Called at the carrier | The write is the change of state | Carries |
|---|---|---|---|---|---|---|---|
| step 0 | open as a single holder | refused: an empty store and no installation to make | nothing | nothing |  | yes | refused |
| step 1 | open as inst-L of adm-1/1 (following) | made | installation inst-L of adm-1/1 as following | nothing |  | yes | then |

Transitions the case must carry (checked: a step of the case names each; the text is what is meant by it):

- `refused`: nothing is made and nothing is halted
- `then`: and the store can still be made

### stock

Meant (the author's words, not checked): stocks that are not the next one.

Verdict of the record: every step as expected, the start's too, and every transition named by one step.

| Step | Done | Answer | Wrote in its one write | Given out for the carrier, in order | Called at the carrier | The write is the change of state | Carries |
|---|---|---|---|---|---|---|---|
| start 0 | open as inst-L of adm-1/1 (following) | made | installation inst-L of adm-1/1 as following | nothing |  | yes |  |
| start 1 | stock 5: contacts c-F→r-F; r-F [pair/1 own-1/peer-1 open] | applied | stock 5 | nothing |  | yes |  |
| step 0 | stock 4: contacts c-F→r-F; r-F blocked [pair/1 own-1/peer-1 open] | older: it never came into place | nothing | nothing |  | yes | older |
| step 1 | stock 5: contacts c-F→r-F; r-F [pair/1 own-1/peer-1 open] | same | nothing | nothing |  | yes |  |
| step 2 | stock 5: contacts c-F→r-F; r-F blocked [pair/1 own-1/peer-1 open] | conflict | nothing | nothing |  | yes | conflict |
| step 3 | stock 6: contacts c-F→r-F+r-G; r-F [pair/1 own-1/peer-1 open] | incomplete: contact c-F names a relationship that is not in the stock | nothing | nothing |  | yes | gap |
| step 4 | send a1 to c-F: "hi" | sent | send a1; entry 1 sent; content d["text","hi"]; debt to the sister from 1 | message d["message","a1","peer-1"] → peer-1 |  | yes | stands |

Transitions the case must carry (checked: a step of the case names each; the text is what is meant by it):

- `older`: an older stock does nothing
- `conflict`: the same revision with other content is a conflict
- `gap`: a stock with a gap is not taken
- `stands`: and the stock in place still stands: the contact is not blocked

### stop

Meant (the author's words, not checked): a send is open when the phone's next stock retires its channel.

Verdict of the record: every step as expected, the start's too, and every transition named by one step.

| Step | Done | Answer | Wrote in its one write | Given out for the carrier, in order | Called at the carrier | The write is the change of state | Carries |
|---|---|---|---|---|---|---|---|
| start 0 | open as inst-L of adm-1/1 (following) | made | installation inst-L of adm-1/1 as following | nothing |  | yes |  |
| start 1 | stock 1: contacts c-F→r-F; r-F [pair/1 own-1/peer-1 open] | applied | stock 1 | nothing |  | yes |  |
| start 2 | send a1 to c-F: "hi" | sent | send a1; entry 1 sent; content d["text","hi"]; debt to the sister from 1 | message d["message","a1","peer-1"] → peer-1 |  | yes |  |
| step 0 | stock 2: contacts c-F→r-F; r-F [pair/1 own-1/peer-1 ended, pair/2 own-2/peer-2 open] | applied | stock 2; send a1 stopped: the channel has ended | nothing |  | yes | stopped |
| step 1 | resume | resumed | nothing | nothing |  | yes | quiet |
| step 2 | fetch f1: ack d["ack","a1",1] for own-1 from peer-1 naming d["message","a1","peer-1"] | delivered | entry 2 finding; content d["ack","a1",1]; debt to the sister from 1; outcome of d["ack","a1",1]; task release f1 given out 1 | release of pickup f1 (d["ack","a1",1]) |  | yes | late |
| step 3 | send a2 to c-F: "again" | sent | send a2; entry 3 sent; content d["text","again"]; debt to the sister from 1 | message d["message","a2","peer-2"] → peer-2 |  | yes | anew |

Transitions the case must carry (checked: a step of the case names each; the text is what is meant by it):

- `stopped`: the stock ends the send in the same write, with its reason
- `quiet`: it is not handed out again
- `late`: a late acknowledgement is still a finding, and the stop stays
- `anew`: a new send of the person goes to the new channel's key

### stop-block

Meant (the author's words, not checked): a send is open when the phone blocks the contact, and the block is lifted again before the device resumes.

Verdict of the record: every step as expected, the start's too, and every transition named by one step.

| Step | Done | Answer | Wrote in its one write | Given out for the carrier, in order | Called at the carrier | The write is the change of state | Carries |
|---|---|---|---|---|---|---|---|
| start 0 | open as inst-L of adm-1/1 (following) | made | installation inst-L of adm-1/1 as following | nothing |  | yes |  |
| start 1 | stock 1: contacts c-F→r-F; r-F [pair/1 own-1/peer-1 open] | applied | stock 1 | nothing |  | yes |  |
| start 2 | send a1 to c-F: "hi" | sent | send a1; entry 1 sent; content d["text","hi"]; debt to the sister from 1 | message d["message","a1","peer-1"] → peer-1 |  | yes |  |
| step 0 | stock 2: contacts c-F→r-F; r-F blocked [pair/1 own-1/peer-1 open] | applied | stock 2; send a1 stopped: blocked | nothing |  | yes | stopped |
| step 1 | stock 3: contacts c-F→r-F; r-F [pair/1 own-1/peer-1 open] | applied | stock 3 | nothing |  | yes | stays |
| step 2 | resume | resumed | nothing | nothing |  | yes | quiet |
| step 3 | send a2 to c-F: "again" | sent | send a2; entry 2 sent; content d["text","again"]; debt to the sister from 1 | message d["message","a2","peer-1"] → peer-1 |  | yes | anew |

Transitions the case must carry (checked: a step of the case names each; the text is what is meant by it):

- `stopped`: the block ends the send
- `stays`: lifting the block does not bring the send back
- `quiet`: it is not handed out again
- `anew`: a new send of the person goes out

### stop-gone

Meant (the author's words, not checked): a send is open when the phone lets the contact go.

Verdict of the record: every step as expected, the start's too, and every transition named by one step.

| Step | Done | Answer | Wrote in its one write | Given out for the carrier, in order | Called at the carrier | The write is the change of state | Carries |
|---|---|---|---|---|---|---|---|
| start 0 | open as inst-L of adm-1/1 (following) | made | installation inst-L of adm-1/1 as following | nothing |  | yes |  |
| start 1 | stock 1: contacts c-F→r-F; r-F [pair/1 own-1/peer-1 open] | applied | stock 1 | nothing |  | yes |  |
| start 2 | send a1 to c-F: "hi" | sent | send a1; entry 1 sent; content d["text","hi"]; debt to the sister from 1 | message d["message","a1","peer-1"] → peer-1 |  | yes |  |
| step 0 | stock 2: contacts none; r-F [pair/1 own-1/peer-1 ended] | applied | stock 2; send a1 stopped: the contact is gone | nothing |  | yes | stopped |
| step 1 | fetch f1: ack d["ack","a1",1] for own-1 from peer-1 naming d["message","a1","peer-1"] | delivered | entry 2 finding; content d["ack","a1",1]; debt to the sister from 1; outcome of d["ack","a1",1]; task release f1 given out 1 | release of pickup f1 (d["ack","a1",1]) |  | yes | late |

Transitions the case must carry (checked: a step of the case names each; the text is what is meant by it):

- `stopped`: the stock ends the send
- `late`: a late acknowledgement on the key the device still holds is a finding

### main

Meant (the author's words, not checked): the first device of a person does the phone's work, once per act, and is not opened as a following device.

Verdict of the record: every step as expected, the start's too, and every transition named by one step.

| Step | Done | Answer | Wrote in its one write | Given out for the carrier, in order | Called at the carrier | The write is the change of state | Carries |
|---|---|---|---|---|---|---|---|
| start 0 | open as inst-P of adm-1/1 (main) | made | installation inst-P of adm-1/1 as main | nothing |  | yes |  |
| start 1 | stock 1: contacts c-F→r-F; r-F [pair/1 own-1/peer-1 open] | applied | stock 1 | nothing |  | yes |  |
| step 0 | act trust | done | send phone-work trust | work d["work","trust"] → the-peer |  | yes | done |
| step 1 | act trust | same act | nothing | nothing |  | yes | once |
| step 2 | resume | resumed | send phone-work trust attempt 2 | work d["work","trust"] → the-peer |  | yes | again |
| step 3 | open as inst-P of adm-1/1 (following) | halted: another role | halt: another role | nothing |  | yes | role |

Transitions the case must carry (checked: a step of the case names each; the text is what is meant by it):

- `done`: a main device does the act the following device refuses
- `once`: the same act again does nothing
- `again`: its work runs and is handed out again at a resume
- `role`: the store of a main device is not opened as a following one

### no-stock

Meant (the author's words, not checked): a device that was made and has no stock yet, across a restart.

Verdict of the record: every step as expected, the start's too, and every transition named by one step.

| Step | Done | Answer | Wrote in its one write | Given out for the carrier, in order | Called at the carrier | The write is the change of state | Carries |
|---|---|---|---|---|---|---|---|
| start 0 | open as inst-L of adm-1/1 (following) | made | installation inst-L of adm-1/1 as following | nothing |  | yes |  |
| step 0 | restart | down | nothing | nothing |  | yes |  |
| step 1 | open as inst-L of adm-1/1 (following) | opened | nothing | nothing |  | yes |  |
| step 2 | send a1 to c-F: "hi" | refused: unknown-contact | nothing | nothing |  | yes | noContact |
| step 3 | fetch f1: message d["doc","m1","hello",1,1] for own-1 from peer-1 (m1: "hello") | held: no ground | held f1 d["doc","m1","hello",1,1]; debt to the phone: d["doc","m1","hello",1,1]; task release f1 given out 1 | release of pickup f1 (d["doc","m1","hello",1,1]) |  | yes | kept |
| step 4 | stock 1: contacts c-F→r-F; r-F [pair/1 own-1/peer-1 open] | applied | stock 1; done ["pair/1","m1"]; entry 1 got; content d["text","hello"]; content d["doc","m1","hello",1,1]; ack owed for d["doc","m1","hello",1,1]; earned pair/1; debt to the sister from 1; outcome of d["doc","m1","hello",1,1]; held f1 d["doc","m1","hello",1,1] done; debt to the phone ended: f1 d["doc","m1","hello",1,1] | nothing |  | yes | taken |
| step 5 | fetch f1: message d["doc","m1","hello",1,1] for own-1 from peer-1 (m1: "hello") | duplicate of: taken | ack for d["doc","m1","hello",1,1] given out 1; task release f1 given out 2 | ack for d["doc","m1","hello",1,1] → peer-1; release of pickup f1 (d["doc","m1","hello",1,1]) |  | yes | repeat |
| step 6 | resume | resumed | ack for d["doc","m1","hello",1,1] given out 2; task release f1 given out 3 | ack for d["doc","m1","hello",1,1] → peer-1; release of pickup f1 (d["doc","m1","hello",1,1]) |  | yes | out |

Transitions the case must carry (checked: a step of the case names each; the text is what is meant by it):

- `noContact`: without a stock there is no contact to send to
- `kept`: a message that comes in is kept: there is no ground for it
- `taken`: the first stock gives it its ground and decides it in the same write: taken, and no longer kept; no second pickup
- `repeat`: the pickup that brought it, brought in again, is the duplicate of that
- `out`: the acknowledgement owed goes out at the next resume

### two-rels

Meant (the author's words, not checked): a contact with two relationships, the first of which is not ready at first.

Verdict of the record: every step as expected, the start's too, and every transition named by one step.

| Step | Done | Answer | Wrote in its one write | Given out for the carrier, in order | Called at the carrier | The write is the change of state | Carries |
|---|---|---|---|---|---|---|---|
| start 0 | open as inst-L of adm-1/1 (following) | made | installation inst-L of adm-1/1 as following | nothing |  | yes |  |
| start 1 | stock 1: contacts c-F→r-1+r-2; r-1 [pair/1 own-1/peer-1 open not ready], r-2 [pair/2 own-2/peer-2 open] | applied | stock 1 | nothing |  | yes |  |
| step 0 | send a1 to c-F: "hi" | sent | send a1; entry 1 sent; content d["text","hi"]; debt to the sister from 1 | message d["message","a1","peer-2"] → peer-2 |  | yes | second |
| step 1 | stock 2: contacts c-F→r-1+r-2; r-1 [pair/1 own-1/peer-1 open], r-2 [pair/2 own-2/peer-2 open] | applied | stock 2 | nothing |  | yes |  |
| step 2 | send a2 to c-F: "ho" | sent | send a2; entry 2 sent; content d["text","ho"]; debt to the sister from 1 | message d["message","a2","peer-1"] → peer-1 |  | yes | first |
| step 3 | resume | resumed | send a1 attempt 2; send a2 attempt 2 | message d["message","a1","peer-2"] → peer-2; message d["message","a2","peer-1"] → peer-1 |  | yes | both |
| step 4 | fetch f1: ack d["ack","a1",2] for own-2 from peer-2 naming d["message","a1","peer-2"] | delivered | entry 3 finding; content d["ack","a1",2]; send a1 ended: delivered; debt to the sister from 1; outcome of d["ack","a1",2]; task release f1 given out 1 | release of pickup f1 (d["ack","a1",2]) |  | yes | back |

Transitions the case must carry (checked: a step of the case names each; the text is what is meant by it):

- `second`: the send goes to the first relationship that is ready, here the second
- `first`: once the first is ready a new send goes there, in the phone's order
- `both`: the earlier send stays on its channel and both run
- `back`: its acknowledgement comes in on the second channel's key and is a finding

### earned

Meant (the author's words, not checked): a channel the stock does not call ready: the device earns readiness by taking a message on it, for that channel only.

Verdict of the record: every step as expected, the start's too, and every transition named by one step.

| Step | Done | Answer | Wrote in its one write | Given out for the carrier, in order | Called at the carrier | The write is the change of state | Carries |
|---|---|---|---|---|---|---|---|
| start 0 | open as inst-L of adm-1/1 (following) | made | installation inst-L of adm-1/1 as following | nothing |  | yes |  |
| start 1 | stock 1: contacts c-F→r-F; r-F [pair/1 own-1/peer-1 open not ready] | applied | stock 1 | nothing |  | yes |  |
| step 0 | send a1 to c-F: "hi" | refused: not-ready | nothing | nothing |  | yes | notYet |
| step 1 | fetch f1: message d["doc","m1","hello",1,1] for own-1 from peer-1 (m1: "hello") | taken | done ["pair/1","m1"]; entry 1 got; content d["text","hello"]; content d["doc","m1","hello",1,1]; ack owed for d["doc","m1","hello",1,1]; earned pair/1; debt to the sister from 1; outcome of d["doc","m1","hello",1,1]; task release f1 given out 1 | ack for d["doc","m1","hello",1,1] → peer-1; release of pickup f1 (d["doc","m1","hello",1,1]) |  | yes | earns |
| step 2 | send a1 to c-F: "hi" | sent | send a1; entry 2 sent; content d["text","hi"]; debt to the sister from 1 | message d["message","a1","peer-1"] → peer-1 |  | yes | now |
| step 3 | stock 2: contacts c-F→r-F; r-F [pair/1 own-1/peer-1 open not ready] | applied | stock 2 | nothing |  | yes |  |
| step 4 | send a2 to c-F: "ho" | sent | send a2; entry 3 sent; content d["text","ho"]; debt to the sister from 1 | message d["message","a2","peer-1"] → peer-1 |  | yes | stays |
| step 5 | stock 3: contacts c-F→r-F; r-F [pair/1 own-1/peer-1 ended not ready, pair/3 own-3/peer-3 open not ready] | applied | stock 3; send a1 stopped: the channel has ended; send a2 stopped: the channel has ended | nothing |  | yes | newHead |
| step 6 | send a3 to c-F: "hu" | refused: not-ready | nothing | nothing |  | yes | notPassed |

Transitions the case must carry (checked: a step of the case names each; the text is what is meant by it):

- `notYet`: no send on a channel that is not ready
- `earns`: a message taken on it makes it ready for this device
- `now`: then the send goes
- `stays`: a later stock that still does not call it ready takes nothing away
- `newHead`: a new leading channel ends the sends on the old one
- `notPassed`: and what was earned on the old channel is not passed on to the new one

### union

Meant (the author's words, not checked): two contacts become one: the second is now an earlier id of the first.

Verdict of the record: every step as expected, the start's too, and every transition named by one step.

| Step | Done | Answer | Wrote in its one write | Given out for the carrier, in order | Called at the carrier | The write is the change of state | Carries |
|---|---|---|---|---|---|---|---|
| start 0 | open as inst-L of adm-1/1 (following) | made | installation inst-L of adm-1/1 as following | nothing |  | yes |  |
| start 1 | stock 1: contacts c-F→r-F, c-G→r-G; r-F [pair/1 own-1/peer-1 open], r-G [pair/2 own-2/peer-2 open] | applied | stock 1 | nothing |  | yes |  |
| start 2 | send a1 to c-G: "hi" | sent | send a1; entry 1 sent; content d["text","hi"]; debt to the sister from 1 | message d["message","a1","peer-2"] → peer-2 |  | yes |  |
| step 0 | stock 2: contacts c-F (earlier c-G)→r-F+r-G; r-F [pair/1 own-1/peer-1 open], r-G [pair/2 own-2/peer-2 open] | applied | stock 2 | nothing |  | yes | kept |
| step 1 | resume | resumed | send a1 attempt 2 | message d["message","a1","peer-2"] → peer-2 |  | yes | runs |
| step 2 | send a2 to c-G: "ho" | sent | send a2; entry 2 sent; content d["text","ho"]; debt to the sister from 1 | message d["message","a2","peer-1"] → peer-1 |  | yes | alias |
| step 3 | fetch f1: message d["doc","m1","hello",2,2] for own-2 from peer-2 (m1: "hello") | taken | done ["pair/2","m1"]; entry 3 got; content d["text","hello"]; content d["doc","m1","hello",2,2]; ack owed for d["doc","m1","hello",2,2]; earned pair/2; debt to the sister from 1; outcome of d["doc","m1","hello",2,2]; task release f1 given out 1 | ack for d["doc","m1","hello",2,2] → peer-2; release of pickup f1 (d["doc","m1","hello",2,2]) |  | yes | line |
| step 4 | stock 3: contacts c-F (earlier c-G)→r-F; r-F [pair/1 own-1/peer-1 open], r-G [pair/2 own-2/peer-2 ended] | applied | stock 3; send a1 stopped: the channel has ended | nothing |  | yes | detached |
| step 5 | fetch f2: ack d["ack","a1",2] for own-2 from peer-2 naming d["message","a1","peer-2"] | delivered | entry 4 finding; content d["ack","a1",2]; debt to the sister from 1; outcome of d["ack","a1",2]; task release f2 given out 1 | release of pickup f2 (d["ack","a1",2]) |  | yes | late |

Transitions the case must carry (checked: a step of the case names each; the text is what is meant by it):

- `kept`: a send to the contact that became an earlier id is not stopped
- `runs`: and runs on its channel
- `alias`: a send to the earlier id goes to the one contact, by the phone's order of its relationships
- `line`: a message on the second relationship's channel is taken
- `detached`: when the second relationship is no longer the contact's, the send on it is stopped
- `late`: and its late acknowledgement is still a finding

### rel-gone

Meant (the author's words, not checked): a contact keeps one of its two relationships; the other is gone from the stock with its channel.

Verdict of the record: every step as expected, the start's too, and every transition named by one step.

| Step | Done | Answer | Wrote in its one write | Given out for the carrier, in order | Called at the carrier | The write is the change of state | Carries |
|---|---|---|---|---|---|---|---|
| start 0 | open as inst-L of adm-1/1 (following) | made | installation inst-L of adm-1/1 as following | nothing |  | yes |  |
| start 1 | stock 1: contacts c-F→r-1+r-2; r-1 [pair/1 own-1/peer-1 open], r-2 [pair/2 own-2/peer-2 open] | applied | stock 1 | nothing |  | yes |  |
| start 2 | send a1 to c-F: "hi" | sent | send a1; entry 1 sent; content d["text","hi"]; debt to the sister from 1 | message d["message","a1","peer-1"] → peer-1 |  | yes |  |
| step 0 | stock 2: contacts c-F→r-2; r-2 [pair/2 own-2/peer-2 open] | applied | stock 2; send a1 stopped: the channel has ended | nothing |  | yes | stopped |
| step 1 | send a2 to c-F: "ho" | sent | send a2; entry 2 sent; content d["text","ho"]; debt to the sister from 1 | message d["message","a2","peer-2"] → peer-2 |  | yes | other |
| step 2 | fetch f1: message d["doc","m1","hello",1,1] for own-1 from peer-1 (m1: "hello") | held: no ground | held f1 d["doc","m1","hello",1,1]; debt to the phone: d["doc","m1","hello",1,1]; task release f1 given out 1 | release of pickup f1 (d["doc","m1","hello",1,1]) |  | yes | noMessage |
| step 3 | restart | down | nothing | nothing |  | yes |  |
| step 4 | open as inst-L of adm-1/1 (following) | opened | nothing | nothing |  | yes |  |
| step 5 | fetch f2: ack d["ack","a1",1] for own-1 from peer-1 naming d["message","a1","peer-1"] | delivered | entry 3 finding; content d["ack","a1",1]; debt to the sister from 1; outcome of d["ack","a1",1]; task release f2 given out 1 | release of pickup f2 (d["ack","a1",1]) |  | yes | late |
| step 6 | resume | resumed | send a2 attempt 2; task release f1 given out 2; task release f2 given out 2 | message d["message","a2","peer-2"] → peer-2; release of pickup f1 (d["doc","m1","hello",1,1]); release of pickup f2 (d["ack","a1",1]) |  | yes | quiet |

Transitions the case must carry (checked: a step of the case names each; the text is what is meant by it):

- `stopped`: the send on the relationship that is gone is stopped
- `other`: a new send goes on the relationship that is left
- `noMessage`: a message on the key that is gone is kept: a send's way back takes no message
- `late`: a late acknowledgement on the send's own way back is a finding, across a restart, and the stop stays
- `quiet`: the stopped send is not handed out again

### key-gone

Meant (the author's words, not checked): the phone lets the key of an ended channel go, and then the relationship is gone from the stock.

Verdict of the record: every step as expected, the start's too, and every transition named by one step.

| Step | Done | Answer | Wrote in its one write | Given out for the carrier, in order | Called at the carrier | The write is the change of state | Carries |
|---|---|---|---|---|---|---|---|
| start 0 | open as inst-L of adm-1/1 (following) | made | installation inst-L of adm-1/1 as following | nothing |  | yes |  |
| start 1 | stock 1: contacts c-F→r-1+r-2; r-1 [pair/1 own-1/peer-1 open], r-2 [pair/2 own-2/peer-2 open] | applied | stock 1 | nothing |  | yes |  |
| start 2 | send a1 to c-F: "hi" | sent | send a1; entry 1 sent; content d["text","hi"]; debt to the sister from 1 | message d["message","a1","peer-1"] → peer-1 |  | yes |  |
| step 0 | stock 2: contacts c-F→r-1+r-2; r-1 [pair/1 own-1/peer-1 ended key let go], r-2 [pair/2 own-2/peer-2 open] | applied | stock 2; key own-1 let go; send a1 stopped: the channel has ended | nothing |  | yes | letGo |
| step 1 | stock 3: contacts c-F→r-2; r-2 [pair/2 own-2/peer-2 open] | applied | stock 3 | nothing |  | yes | stays |
| step 2 | fetch f1: ack d["ack","a1",1] for own-1 from peer-1 naming d["message","a1","peer-1"] | unopened: the key was let go | outcome of d["ack","a1",1]; task release f1 given out 1 | release of pickup f1 (d["ack","a1",1]) |  | yes | unopened |

Transitions the case must carry (checked: a step of the case names each; the text is what is meant by it):

- `letGo`: a stock that names the key and says it was let go writes that, in the same write as the stop
- `stays`: a later stock without the relationship does not bring it back
- `unopened`: the late acknowledgement cannot be opened: no finding

### scan

Meant (the author's words, not checked): a message from a contact the phone is still meeting is kept; the phone finishes the encounter; the device takes the kept message without a second pickup.

Verdict of the record: every step as expected, the start's too, and every transition named by one step.

| Step | Done | Answer | Wrote in its one write | Given out for the carrier, in order | Called at the carrier | The write is the change of state | Carries |
|---|---|---|---|---|---|---|---|
| start 0 | open as inst-L of adm-1/1 (following) | made | installation inst-L of adm-1/1 as following | nothing |  | yes |  |
| start 1 | stock 1: contacts c-F→r-F; r-F [pair/1 own-1/peer-1 open not released] | applied | stock 1 | nothing |  | yes |  |
| start 2 | fetch f1: message d["doc","m1","hello",1,1] for own-1 from peer-1 (m1: "hello") | held: not released | held f1 d["doc","m1","hello",1,1]; debt to the phone: d["doc","m1","hello",1,1]; task release f1 given out 1 | release of pickup f1 (d["doc","m1","hello",1,1]) |  | yes |  |
| step 0 | stock 2: contacts c-F→r-F; r-F [pair/1 own-1/peer-1 open] | applied | stock 2; done ["pair/1","m1"]; entry 1 got; content d["text","hello"]; content d["doc","m1","hello",1,1]; ack owed for d["doc","m1","hello",1,1]; earned pair/1; debt to the sister from 1; outcome of d["doc","m1","hello",1,1]; held f1 d["doc","m1","hello",1,1] done; debt to the phone ended: f1 d["doc","m1","hello",1,1] | nothing |  | yes | taken |
| step 1 | resume | resumed | ack for d["doc","m1","hello",1,1] given out 1; task release f1 given out 2 | ack for d["doc","m1","hello",1,1] → peer-1; release of pickup f1 (d["doc","m1","hello",1,1]) |  | yes | out |
| step 2 | resume | resumed | ack for d["doc","m1","hello",1,1] given out 2; task release f1 given out 3 | ack for d["doc","m1","hello",1,1] → peer-1; release of pickup f1 (d["doc","m1","hello",1,1]) |  | yes | once |
| step 3 | fetch f1: message d["doc","m1","hello",1,1] for own-1 from peer-1 (m1: "hello") | duplicate of: taken | ack for d["doc","m1","hello",1,1] given out 3; task release f1 given out 4 | ack for d["doc","m1","hello",1,1] → peer-1; release of pickup f1 (d["doc","m1","hello",1,1]) |  | yes | repeat |
| step 4 | fetch f2: message d(m1 again) for own-1 from peer-1 (m1: "hello") | known: acknowledged anew, no second line | ack owed for d(m1 again); outcome of d(m1 again); task release f2 given out 1 | ack for d(m1 again) → peer-1; release of pickup f2 (d(m1 again)) |  | yes | known |

Transitions the case must carry (checked: a step of the case names each; the text is what is meant by it):

- `taken`: the stock that releases the channel decides the kept message in its write: completion, entry, the acknowledgement owed and its end as a kept original
- `out`: the acknowledgement goes out at the next resume
- `once`: a further resume takes nothing again
- `repeat`: the same pickup brought in again is the duplicate of what was taken
- `known`: the same message in a new document is acknowledged anew, without a second line

### scan-refused

Meant (the author's words, not checked): a message from a contact the phone is still meeting is kept; the encounter does not come about and the channel ends.

Verdict of the record: every step as expected, the start's too, and every transition named by one step.

| Step | Done | Answer | Wrote in its one write | Given out for the carrier, in order | Called at the carrier | The write is the change of state | Carries |
|---|---|---|---|---|---|---|---|
| start 0 | open as inst-L of adm-1/1 (following) | made | installation inst-L of adm-1/1 as following | nothing |  | yes |  |
| start 1 | stock 1: contacts c-F→r-F; r-F [pair/1 own-1/peer-1 open not released] | applied | stock 1 | nothing |  | yes |  |
| start 2 | fetch f1: message d["doc","m1","hello",1,1] for own-1 from peer-1 (m1: "hello") | held: not released | held f1 d["doc","m1","hello",1,1]; debt to the phone: d["doc","m1","hello",1,1]; task release f1 given out 1 | release of pickup f1 (d["doc","m1","hello",1,1]) |  | yes |  |
| step 0 | stock 2: contacts c-F→r-F; r-F [pair/1 own-1/peer-1 ended not released] | applied | stock 2; outcome of d["doc","m1","hello",1,1]; held f1 d["doc","m1","hello",1,1] done; debt to the phone ended: f1 d["doc","m1","hello",1,1] | nothing |  | yes | refused |
| step 1 | resume | resumed | task release f1 given out 2 | release of pickup f1 (d["doc","m1","hello",1,1]) |  | yes | quiet |
| step 2 | fetch f1: message d["doc","m1","hello",1,1] for own-1 from peer-1 (m1: "hello") | duplicate of: refused: the channel has ended | task release f1 given out 3 | release of pickup f1 (d["doc","m1","hello",1,1]) |  | yes | stays |

Transitions the case must carry (checked: a step of the case names each; the text is what is meant by it):

- `refused`: the stock that ends the channel refuses the kept message for good in its write: no line, no acknowledgement owed, and it is no longer kept
- `quiet`: nothing of it goes out but the release of its pickup
- `stays`: the same pickup brought in again is the duplicate of that refusal

### kept-stays

Meant (the author's words, not checked): two kept originals, one without ground and one that is the phone's, through two stocks.

Verdict of the record: every step as expected, the start's too, and every transition named by one step.

| Step | Done | Answer | Wrote in its one write | Given out for the carrier, in order | Called at the carrier | The write is the change of state | Carries |
|---|---|---|---|---|---|---|---|
| start 0 | open as inst-L of adm-1/1 (following) | made | installation inst-L of adm-1/1 as following | nothing |  | yes |  |
| start 1 | stock 1: contacts c-F→r-F; r-F [pair/1 own-1/peer-1 open] | applied | stock 1 | nothing |  | yes |  |
| start 2 | fetch f1: message d["doc","m9","who",9,9] for own-9 from peer-9 (m9: "who") | held: no ground | held f1 d["doc","m9","who",9,9]; debt to the phone: d["doc","m9","who",9,9]; task release f1 given out 1 | release of pickup f1 (d["doc","m9","who",9,9]) |  | yes |  |
| start 3 | fetch f2: other d(star) for own-1 from peer-1 | held: the phone's | held f2 d(star); debt to the phone: d(star); the phone's work: d(star); task release f2 given out 1 | release of pickup f2 (d(star)) |  | yes |  |
| step 0 | stock 2: contacts c-F→r-F; r-F [pair/1 own-1/peer-1 open] | applied | stock 2 | nothing |  | yes | stay |
| step 1 | stock 3: contacts c-F→r-F, c-H→r-H; r-F [pair/1 own-1/peer-1 open], r-H [pair/9 own-9/peer-9 open] | applied | stock 3; done ["pair/9","m9"]; entry 1 got; content d["text","who"]; content d["doc","m9","who",9,9]; ack owed for d["doc","m9","who",9,9]; earned pair/9; debt to the sister from 1; outcome of d["doc","m9","who",9,9]; held f1 d["doc","m9","who",9,9] done; debt to the phone ended: f1 d["doc","m9","who",9,9] | nothing |  | yes | ground |
| step 2 | resume | resumed | ack for d["doc","m9","who",9,9] given out 1; task release f1 given out 2; task release f2 given out 2 | ack for d["doc","m9","who",9,9] → peer-9; release of pickup f1 (d["doc","m9","who",9,9]); release of pickup f2 (d(star)) |  | yes | out |

Transitions the case must carry (checked: a step of the case names each; the text is what is meant by it):

- `stay`: a stock that gives no ground changes nothing: both stay kept
- `ground`: a stock that holds the key gives the first its ground and takes it in its write; the phone's stays the phone's
- `out`: the acknowledgement goes out at the next resume, with the releases of both pickups

### again

Meant (the author's words, not checked): the person sends again what was stopped: only then, with a mark that the friend may get it twice, and not once it is known to be delivered.

Verdict of the record: every step as expected, the start's too, and every transition named by one step.

| Step | Done | Answer | Wrote in its one write | Given out for the carrier, in order | Called at the carrier | The write is the change of state | Carries |
|---|---|---|---|---|---|---|---|
| start 0 | open as inst-L of adm-1/1 (following) | made | installation inst-L of adm-1/1 as following | nothing |  | yes |  |
| start 1 | stock 1: contacts c-F→r-F; r-F [pair/1 own-1/peer-1 open] | applied | stock 1 | nothing |  | yes |  |
| start 2 | send a1 to c-F: "hi" | sent | send a1; entry 1 sent; content d["text","hi"]; debt to the sister from 1 | message d["message","a1","peer-1"] → peer-1 |  | yes |  |
| step 0 | send a2 to c-F: "hi", again for a1 | refused: it is still running | nothing | nothing |  | yes | running |
| step 1 | stock 2: contacts c-F→r-F; r-F [pair/1 own-1/peer-1 ended, pair/2 own-2/peer-2 open] | applied | stock 2; send a1 stopped: the channel has ended | nothing |  | yes |  |
| step 2 | send a2 to c-F: "hi", again for a1 | sent | send a2 again for a1; entry 2 sent; debt to the sister from 1 | message d["message","a2","peer-2"] → peer-2 |  | yes | anew |
| step 3 | fetch f1: ack d["ack","a1",1] for own-1 from peer-1 naming d["message","a1","peer-1"] | delivered | entry 3 finding; content d["ack","a1",1]; send a2 stopped: another try was delivered; debt to the sister from 1; outcome of d["ack","a1",1]; task release f1 given out 1 | release of pickup f1 (d["ack","a1",1]) |  | yes | both |
| step 4 | send a3 to c-F: "hi", again for a1 | refused: it was delivered | nothing | nothing |  | yes | enough |
| step 5 | send a4 to c-F: "hi", again for a9 | refused: no such send to make again | nothing | nothing |  | yes | none |

Transitions the case must carry (checked: a step of the case names each; the text is what is meant by it):

- `running`: a send that still runs is not made again
- `anew`: once it is stopped, it is made again as a send of its own on the channel that now leads, marked as made again
- `both`: the late acknowledgement of the first is still a finding for the first, and the try that still runs is stopped: there is nothing more to deliver
- `enough`: what is known to be delivered is not made again
- `none`: and there is nothing to make again for an act that was no send

### stop-restart

Meant (the author's words, not checked): a send is open when the phone blocks the contact; the device goes down, the block is lifted while it is down, and the acknowledgement comes late.

Verdict of the record: every step as expected, the start's too, and every transition named by one step.

| Step | Done | Answer | Wrote in its one write | Given out for the carrier, in order | Called at the carrier | The write is the change of state | Carries |
|---|---|---|---|---|---|---|---|
| start 0 | open as inst-L of adm-1/1 (following) | made | installation inst-L of adm-1/1 as following | nothing |  | yes |  |
| start 1 | stock 1: contacts c-F→r-F; r-F [pair/1 own-1/peer-1 open] | applied | stock 1 | nothing |  | yes |  |
| start 2 | send a1 to c-F: "hi" | sent | send a1; entry 1 sent; content d["text","hi"]; debt to the sister from 1 | message d["message","a1","peer-1"] → peer-1 |  | yes |  |
| step 0 | stock 2: contacts c-F→r-F; r-F blocked [pair/1 own-1/peer-1 open] | applied | stock 2; send a1 stopped: blocked | nothing |  | yes | stopped |
| step 1 | restart | down | nothing | nothing |  | yes |  |
| step 2 | open as inst-L of adm-1/1 (following) | opened | nothing | nothing |  | yes |  |
| step 3 | stock 3: contacts c-F→r-F; r-F [pair/1 own-1/peer-1 open] | applied | stock 3 | nothing |  | yes | stays |
| step 4 | resume | resumed | nothing | nothing |  | yes | quiet |
| step 5 | fetch f1: ack d["ack","a1",1] for own-1 from peer-1 naming d["message","a1","peer-1"] | delivered | entry 2 finding; content d["ack","a1",1]; debt to the sister from 1; outcome of d["ack","a1",1]; task release f1 given out 1 | release of pickup f1 (d["ack","a1",1]) |  | yes | late |
| step 6 | send a2 to c-F: "again" | sent | send a2; entry 3 sent; content d["text","again"]; debt to the sister from 1 | message d["message","a2","peer-1"] → peer-1 |  | yes | anew |

Transitions the case must carry (checked: a step of the case names each; the text is what is meant by it):

- `stopped`: the block ends the send
- `stays`: after the restart, the stock that lifts the block does not bring the send back
- `quiet`: the resume hands out nothing of it
- `late`: the late acknowledgement is a finding, and the reason of the stop stays
- `anew`: a new send of the person goes out

### carry

Meant (the author's words, not checked): what the device gives out is taken to the carrier as a step of its own, and things happen in between: another giving out, a block, a finding, a restart, the answer to a release.

Verdict of the record: every step as expected, the start's too, and every transition named by one step.

| Step | Done | Answer | Wrote in its one write | Given out for the carrier, in order | Called at the carrier | The write is the change of state | Carries |
|---|---|---|---|---|---|---|---|
| start 0 | open as inst-L of adm-1/1 (following) | made | installation inst-L of adm-1/1 as following | nothing |  | yes |  |
| start 1 | stock 1: contacts c-F→r-F; r-F [pair/1 own-1/peer-1 open] | applied | stock 1 | nothing |  | yes |  |
| start 2 | send a1 to c-F: "hi" | sent | send a1; entry 1 sent; content d["text","hi"]; debt to the sister from 1 | message d["message","a1","peer-1"] → peer-1 |  | yes |  |
| step 0 | the device is to take message d["message","a1","peer-1"] → peer-1, giving out 1 to the carrier; if it makes the call, the carrier answers: took | took | send a1 carried attempt 1 | nothing | message d["message","a1","peer-1"] → peer-1, giving out 1 | yes | took |
| step 1 | the device is to take message d["message","a1","peer-1"] → peer-1, giving out 1 to the carrier; if it makes the call, the carrier answers: took | no such offer | nothing | nothing | no call | yes | once |
| step 2 | resume | resumed | send a1 attempt 2 | message d["message","a1","peer-1"] → peer-1 |  | yes |  |
| step 3 | the device is to take message d["message","a1","peer-1"] → peer-1, giving out 1 to the carrier; if it makes the call, the carrier answers: took | no such offer | nothing | nothing | no call | yes |  |
| step 4 | the device is to take message d["message","a1","peer-1"] → peer-1, giving out 2 to the carrier; if it makes the call, the carrier answers: took | took | send a1 carried attempt 2 | nothing | message d["message","a1","peer-1"] → peer-1, giving out 2 | yes | second |
| step 5 | resume | resumed | send a1 attempt 3 | message d["message","a1","peer-1"] → peer-1 |  | yes |  |
| step 6 | stock 2: contacts c-F→r-F; r-F blocked [pair/1 own-1/peer-1 open] | applied | stock 2; send a1 stopped: blocked | nothing |  | yes |  |
| step 7 | the device is to take message d["message","a1","peer-1"] → peer-1, giving out 3 to the carrier; if it makes the call, the carrier answers: took | not carried: the send is stopped: blocked | nothing | nothing | no call | yes | stopped |
| step 8 | the carrier reports of message d["message","a1","peer-1"] → peer-1, giving out 2: delivered | noted | send a1 attempt 2 reported: delivered | nothing |  | yes | report |
| step 9 | fetch f1: ack d["ack","a1",1] for own-1 from peer-1 naming d["message","a1","peer-1"] | delivered | entry 2 finding; content d["ack","a1",1]; debt to the sister from 1; outcome of d["ack","a1",1]; task release f1 given out 1 | release of pickup f1 (d["ack","a1",1]) |  | yes | finding |
| step 10 | the device is to take release of pickup f1 (d["ack","a1",1]), giving out 1 to the carrier; if it makes the call, the carrier answers: lost | not known whether the carrier took it | nothing | nothing | release of pickup f1 (d["ack","a1",1]), giving out 1 | yes | lost |
| step 11 | resume | resumed | task release f1 given out 2 | release of pickup f1 (d["ack","a1",1]) |  | yes |  |
| step 12 | restart | down | nothing | nothing |  | yes |  |
| step 13 | open as inst-L of adm-1/1 (following) | opened | nothing | nothing |  | yes |  |
| step 14 | resume | resumed | task release f1 given out 3 | release of pickup f1 (d["ack","a1",1]) |  | yes |  |
| step 15 | the device is to take release of pickup f1 (d["ack","a1",1]), giving out 2 to the carrier; if it makes the call, the carrier answers: took | no such offer | nothing | nothing | no call | yes | gone |
| step 16 | the device is to take release of pickup f1 (d["ack","a1",1]), giving out 3 to the carrier; if it makes the call, the carrier answers: took | took | nothing | nothing | release of pickup f1 (d["ack","a1",1]), giving out 3 | yes | anew |
| step 17 | resume | resumed | task release f1 given out 4 | release of pickup f1 (d["ack","a1",1]) |  | yes |  |
| step 18 | the release of f1 d["ack","a1",1] is answered: released | released | task release f1 done | nothing |  | yes |  |
| step 19 | the device is to take release of pickup f1 (d["ack","a1",1]), giving out 4 to the carrier; if it makes the call, the carrier answers: took | not carried: the release was answered | nothing | nothing | no call | yes | answered |
| step 20 | fetch f1: ack d["ack","a1",1] for own-1 from peer-1 naming d["message","a1","peer-1"] | duplicate of: delivered | nothing | nothing |  | yes | quiet |

Transitions the case must carry (checked: a step of the case names each; the text is what is meant by it):

- `took`: the carrier takes the first attempt, and that is written
- `once`: a giving out is carried once
- `second`: the second attempt is another giving out: the order for the first does not use it up
- `stopped`: a block that comes after the third attempt was given out: no call is made
- `report`: the carrier's report of a delivery is noted for the attempt it is of and is no finding
- `finding`: the friend's acknowledgement is the finding, with what it was checked against
- `lost`: a call whose answer is lost is a call that was made
- `gone`: what was given out before the holder went down cannot be carried, also after the same thing was given out anew
- `anew`: the new giving out can
- `answered`: a release that was answered is not taken to the carrier any more
- `quiet`: and the same pickup brought in again owes no release

### carry-ack

Meant (the author's words, not checked): an acknowledgement the device owes, after the relationship is gone from the stock.

Verdict of the record: every step as expected, the start's too, and every transition named by one step.

| Step | Done | Answer | Wrote in its one write | Given out for the carrier, in order | Called at the carrier | The write is the change of state | Carries |
|---|---|---|---|---|---|---|---|
| start 0 | open as inst-L of adm-1/1 (following) | made | installation inst-L of adm-1/1 as following | nothing |  | yes |  |
| start 1 | stock 1: contacts c-F→r-F; r-F [pair/1 own-1/peer-1 open] | applied | stock 1 | nothing |  | yes |  |
| start 2 | fetch f1: message d["doc","m1","hello",1,1] for own-1 from peer-1 (m1: "hello") | taken | done ["pair/1","m1"]; entry 1 got; content d["text","hello"]; content d["doc","m1","hello",1,1]; ack owed for d["doc","m1","hello",1,1]; earned pair/1; debt to the sister from 1; outcome of d["doc","m1","hello",1,1]; task release f1 given out 1 | ack for d["doc","m1","hello",1,1] → peer-1; release of pickup f1 (d["doc","m1","hello",1,1]) |  | yes |  |
| start 3 | resume | resumed | ack for d["doc","m1","hello",1,1] given out 2; task release f1 given out 2 | ack for d["doc","m1","hello",1,1] → peer-1; release of pickup f1 (d["doc","m1","hello",1,1]) |  | yes |  |
| step 0 | stock 2: contacts none;  | applied | stock 2 | nothing |  | yes |  |
| step 1 | the device is to take ack for d["doc","m1","hello",1,1] → peer-1, giving out 1 to the carrier; if it makes the call, the carrier answers: took | took | ack for d["doc","m1","hello",1,1] carried | nothing | ack for d["doc","m1","hello",1,1] → peer-1, giving out 1 | yes | owed |
| step 2 | the device is to take ack for d["doc","m1","hello",1,1] → peer-1, giving out 2 to the carrier; if it makes the call, the carrier answers: took | no such offer | nothing | nothing | no call | yes | void |
| step 3 | resume | resumed | task release f1 given out 3 | release of pickup f1 (d["doc","m1","hello",1,1]) |  | yes | quiet |
| step 4 | fetch f2: message d["doc","m1","hello",1,1] for own-1 from peer-1 (m1: "hello") | duplicate of: taken | ack for d["doc","m1","hello",1,1] owed again; ack for d["doc","m1","hello",1,1] given out 3; task release f2 given out 1 | ack for d["doc","m1","hello",1,1] → peer-1; release of pickup f2 (d["doc","m1","hello",1,1]) |  | yes | again |
| step 5 | the device is to take ack for d["doc","m1","hello",1,1] → peer-1, giving out 3 to the carrier; if it makes the call, the carrier answers: lost | not known whether the carrier took it | nothing | nothing | ack for d["doc","m1","hello",1,1] → peer-1, giving out 3 | yes | lost |
| step 6 | resume | resumed | ack for d["doc","m1","hello",1,1] given out 4; task release f1 given out 4; task release f2 given out 2 | ack for d["doc","m1","hello",1,1] → peer-1; release of pickup f1 (d["doc","m1","hello",1,1]); release of pickup f2 (d["doc","m1","hello",1,1]) |  | yes | resumed |

Transitions the case must carry (checked: a step of the case names each; the text is what is meant by it):

- `owed`: what is owed still goes to the peer it is owed to: the carrier is called, and that it took it is written
- `void`: once the carrier took it, the other givings out of the same acknowledgement are void
- `quiet`: and it is not given out again at a resume
- `again`: a pickup that repeats the document makes it owed again and gives it out again
- `lost`: a call for that whose answer is lost leaves it owed
- `resumed`: so that the next resume gives it out again

### time

Meant (the author's words, not checked): a send that is not acknowledged while the days pass.

Verdict of the record: every step as expected, the start's too, and every transition named by one step.

| Step | Done | Answer | Wrote in its one write | Given out for the carrier, in order | Called at the carrier | The write is the change of state | Carries |
|---|---|---|---|---|---|---|---|
| start 0 | open as inst-L of adm-1/1 (following) | made | installation inst-L of adm-1/1 as following | nothing |  | yes |  |
| start 1 | stock 1: contacts c-F→r-F; r-F [pair/1 own-1/peer-1 open] | applied | stock 1 | nothing |  | yes |  |
| start 2 | send a1 to c-F: "hi" | sent | send a1; entry 1 sent; content d["text","hi"]; debt to the sister from 1 | message d["message","a1","peer-1"] → peer-1 |  | yes |  |
| step 0 | the clock goes to day 30 | day 30 | nothing | nothing |  | yes |  |
| step 1 | resume | resumed | send a1 attempt 2 | message d["message","a1","peer-1"] → peer-1 |  | yes | inTime |
| step 2 | the clock goes to day 31 | day 31 | nothing | nothing |  | yes |  |
| step 3 | the device is to take message d["message","a1","peer-1"] → peer-1, giving out 2 to the carrier; if it makes the call, the carrier answers: took | not carried: the message is past its life | nothing | nothing | no call | yes | late |
| step 4 | resume | resumed | send a1 stopped: past its life | nothing |  | yes | stopped |
| step 5 | fetch f1: ack d["ack","a1",1] for own-1 from peer-1 naming d["message","a1","peer-1"] | delivered | entry 2 finding; content d["ack","a1",1]; debt to the sister from 1; outcome of d["ack","a1",1]; task release f1 given out 1 | release of pickup f1 (d["ack","a1",1]) |  | yes | finding |

Transitions the case must carry (checked: a step of the case names each; the text is what is meant by it):

- `inTime`: on the last day of its life the send is still given out
- `late`: the day after, what was given out is not taken to the carrier
- `stopped`: and the next resume stops the send, with that reason
- `finding`: an acknowledgement that comes after all is still a finding

### time-kept

Meant (the author's words, not checked): a message from a contact the phone is still meeting is kept, and the stock that finishes the encounter comes after the message's life.

Verdict of the record: every step as expected, the start's too, and every transition named by one step.

| Step | Done | Answer | Wrote in its one write | Given out for the carrier, in order | Called at the carrier | The write is the change of state | Carries |
|---|---|---|---|---|---|---|---|
| start 0 | open as inst-L of adm-1/1 (following) | made | installation inst-L of adm-1/1 as following | nothing |  | yes |  |
| start 1 | stock 1: contacts c-F→r-F; r-F [pair/1 own-1/peer-1 open not released] | applied | stock 1 | nothing |  | yes |  |
| start 2 | fetch f1: message d["doc","m1","hello",1,1] for own-1 from peer-1 (m1: "hello") | held: not released | held f1 d["doc","m1","hello",1,1]; debt to the phone: d["doc","m1","hello",1,1]; task release f1 given out 1 | release of pickup f1 (d["doc","m1","hello",1,1]) |  | yes |  |
| step 0 | the clock goes to day 31 | day 31 | nothing | nothing |  | yes |  |
| step 1 | stock 2: contacts c-F→r-F; r-F [pair/1 own-1/peer-1 open] | applied | stock 2; outcome of d["doc","m1","hello",1,1]; held f1 d["doc","m1","hello",1,1] done; debt to the phone ended: f1 d["doc","m1","hello",1,1] | nothing |  | yes | tooLate |
| step 2 | resume | resumed | task release f1 given out 2 | release of pickup f1 (d["doc","m1","hello",1,1]) |  | yes | quiet |
| step 3 | fetch f2: message d["doc","m2","new",1,1] for own-1 from peer-1 (m2: "new") | taken | done ["pair/1","m2"]; entry 1 got; content d["text","new"]; content d["doc","m2","new",1,1]; ack owed for d["doc","m2","new",1,1]; earned pair/1; debt to the sister from 1; outcome of d["doc","m2","new",1,1]; task release f2 given out 1 | ack for d["doc","m2","new",1,1] → peer-1; release of pickup f2 (d["doc","m2","new",1,1]) |  | yes | fresh |

Transitions the case must carry (checked: a step of the case names each; the text is what is meant by it):

- `tooLate`: the stock that would let it be taken is taken too late: the kept message is refused in that write, with no line and no acknowledgement
- `quiet`: nothing of it goes out but the release of its pickup
- `fresh`: a message written since is taken

### time-ack

Meant (the author's words, not checked): an acknowledgement the device owes, while the days pass.

Verdict of the record: every step as expected, the start's too, and every transition named by one step.

| Step | Done | Answer | Wrote in its one write | Given out for the carrier, in order | Called at the carrier | The write is the change of state | Carries |
|---|---|---|---|---|---|---|---|
| start 0 | open as inst-L of adm-1/1 (following) | made | installation inst-L of adm-1/1 as following | nothing |  | yes |  |
| start 1 | stock 1: contacts c-F→r-F; r-F [pair/1 own-1/peer-1 open] | applied | stock 1 | nothing |  | yes |  |
| start 2 | fetch f1: message d["doc","m1","hello",1,1] for own-1 from peer-1 (m1: "hello") | taken | done ["pair/1","m1"]; entry 1 got; content d["text","hello"]; content d["doc","m1","hello",1,1]; ack owed for d["doc","m1","hello",1,1]; earned pair/1; debt to the sister from 1; outcome of d["doc","m1","hello",1,1]; task release f1 given out 1 | ack for d["doc","m1","hello",1,1] → peer-1; release of pickup f1 (d["doc","m1","hello",1,1]) |  | yes |  |
| step 0 | the clock goes to day 30 | day 30 | nothing | nothing |  | yes |  |
| step 1 | resume | resumed | ack for d["doc","m1","hello",1,1] given out 2; task release f1 given out 2 | ack for d["doc","m1","hello",1,1] → peer-1; release of pickup f1 (d["doc","m1","hello",1,1]) |  | yes | inTime |
| step 2 | the clock goes to day 31 | day 31 | nothing | nothing |  | yes |  |
| step 3 | the device is to take ack for d["doc","m1","hello",1,1] → peer-1, giving out 2 to the carrier; if it makes the call, the carrier answers: took | not carried: the acknowledgement is past its time | nothing | nothing | no call | yes | late |
| step 4 | resume | resumed | task release f1 given out 3 | release of pickup f1 (d["doc","m1","hello",1,1]) |  | yes | quiet |
| step 5 | fetch f2: message d["doc","m1","hello",1,1] for own-1 from peer-1 (m1: "hello") | duplicate of: taken | task release f2 given out 1 | release of pickup f2 (d["doc","m1","hello",1,1]) |  | yes | over |

Transitions the case must carry (checked: a step of the case names each; the text is what is meant by it):

- `inTime`: on the last day of its time it is still given out
- `late`: the day after, what was given out is not taken to the carrier
- `quiet`: and it is not given out any more; the release still is
- `over`: the document coming again then gets no acknowledgement

### room

Meant (the author's words, not checked): three originals are kept, which is all the device has room for, and a fourth comes.

Verdict of the record: every step as expected, the start's too, and every transition named by one step.

| Step | Done | Answer | Wrote in its one write | Given out for the carrier, in order | Called at the carrier | The write is the change of state | Carries |
|---|---|---|---|---|---|---|---|
| start 0 | open as inst-L of adm-1/1 (following) | made | installation inst-L of adm-1/1 as following | nothing |  | yes |  |
| start 1 | stock 1: contacts c-F→r-F; r-F [pair/1 own-1/peer-1 open not released] | applied | stock 1 | nothing |  | yes |  |
| start 2 | fetch f1: message d["doc","k1","kept 1",1,1] for own-1 from peer-1 (k1: "kept 1") | held: not released | held f1 d["doc","k1","kept 1",1,1]; debt to the phone: d["doc","k1","kept 1",1,1]; task release f1 given out 1 | release of pickup f1 (d["doc","k1","kept 1",1,1]) |  | yes |  |
| start 3 | fetch f2: message d["doc","k2","kept 2",1,1] for own-1 from peer-1 (k2: "kept 2") | held: not released | held f2 d["doc","k2","kept 2",1,1]; debt to the phone: d["doc","k2","kept 2",1,1]; task release f2 given out 1 | release of pickup f2 (d["doc","k2","kept 2",1,1]) |  | yes |  |
| start 4 | fetch f3: message d["doc","k3","kept 3",1,1] for own-1 from peer-1 (k3: "kept 3") | held: not released | held f3 d["doc","k3","kept 3",1,1]; debt to the phone: d["doc","k3","kept 3",1,1]; task release f3 given out 1 | release of pickup f3 (d["doc","k3","kept 3",1,1]) |  | yes |  |
| step 0 | fetch f4: message d["doc","k4","kept 4",1,1] for own-1 from peer-1 (k4: "kept 4") | left at the mediator: no room to keep it | nothing | nothing |  | yes | full |
| step 1 | fetch f1: message d["doc","k1","kept 1",1,1] for own-1 from peer-1 (k1: "kept 1") | held: not released | task release f1 given out 2 | release of pickup f1 (d["doc","k1","kept 1",1,1]) |  | yes | same |
| step 2 | stock 2: contacts c-F→r-F; r-F [pair/1 own-1/peer-1 open] | applied | stock 2; done ["pair/1","k1"]; entry 1 got; content d["text","kept 1"]; content d["doc","k1","kept 1",1,1]; ack owed for d["doc","k1","kept 1",1,1]; earned pair/1; debt to the sister from 1; outcome of d["doc","k1","kept 1",1,1]; held f1 d["doc","k1","kept 1",1,1] done; debt to the phone ended: f1 d["doc","k1","kept 1",1,1]; done ["pair/1","k2"]; entry 2 got; content d["text","kept 2"]; content d["doc","k2","kept 2",1,1]; ack owed for d["doc","k2","kept 2",1,1]; outcome of d["doc","k2","kept 2",1,1]; held f2 d["doc","k2","kept 2",1,1] done; debt to the phone ended: f2 d["doc","k2","kept 2",1,1]; done ["pair/1","k3"]; entry 3 got; content d["text","kept 3"]; content d["doc","k3","kept 3",1,1]; ack owed for d["doc","k3","kept 3",1,1]; outcome of d["doc","k3","kept 3",1,1]; held f3 d["doc","k3","kept 3",1,1] done; debt to the phone ended: f3 d["doc","k3","kept 3",1,1] | nothing |  | yes | freed |
| step 3 | fetch f4: message d["doc","k4","kept 4",1,1] for own-1 from peer-1 (k4: "kept 4") | taken | done ["pair/1","k4"]; entry 4 got; content d["text","kept 4"]; content d["doc","k4","kept 4",1,1]; ack owed for d["doc","k4","kept 4",1,1]; debt to the sister from 1; outcome of d["doc","k4","kept 4",1,1]; task release f4 given out 1 | ack for d["doc","k4","kept 4",1,1] → peer-1; release of pickup f4 (d["doc","k4","kept 4",1,1]) |  | yes | room |

Transitions the case must carry (checked: a step of the case names each; the text is what is meant by it):

- `full`: the fourth is not kept: no outcome, no acknowledgement, and no release, so it stays at the mediator
- `same`: a pickup that is kept already is still the kept one
- `freed`: the stock that finishes the encounter takes the three and makes room
- `room`: the fourth, brought in again, is taken

### pieces

Meant (the author's words, not checked): two messages are kept; the stock that lets them be taken comes into place, and its work is done in pieces while other things are asked of the device.

Verdict of the record: every step as expected, the start's too, and every transition named by one step.

| Step | Done | Answer | Wrote in its one write | Given out for the carrier, in order | Called at the carrier | The write is the change of state | Carries |
|---|---|---|---|---|---|---|---|
| start 0 | open as inst-L of adm-1/1 (following) | made | installation inst-L of adm-1/1 as following | nothing |  | yes |  |
| start 1 | stock 1: contacts c-F→r-F; r-F [pair/1 own-1/peer-1 open not released] | applied | stock 1; work on stock 1 to do | nothing |  | yes |  |
| start 2 | one piece of the work a stock left | worked | work on stock 1 done | nothing |  | yes |  |
| start 3 | fetch f1: message d["doc","k1","kept 1",1,1] for own-1 from peer-1 (k1: "kept 1") | held: not released | held f1 d["doc","k1","kept 1",1,1]; debt to the phone: d["doc","k1","kept 1",1,1]; task release f1 given out 1 | release of pickup f1 (d["doc","k1","kept 1",1,1]) |  | yes |  |
| start 4 | fetch f2: message d["doc","k2","kept 2",1,1] for own-1 from peer-1 (k2: "kept 2") | held: not released | held f2 d["doc","k2","kept 2",1,1]; debt to the phone: d["doc","k2","kept 2",1,1]; task release f2 given out 1 | release of pickup f2 (d["doc","k2","kept 2",1,1]) |  | yes |  |
| step 0 | stock 2: contacts c-F→r-F; r-F [pair/1 own-1/peer-1 open] | applied | stock 2; work on stock 2 to do | nothing |  | yes | placed |
| step 1 | fetch f3: message d["doc","k3","kept 3",1,1] for own-1 from peer-1 (k3: "kept 3") | busy | nothing | nothing |  | yes | waits |
| step 2 | send a1 to c-F: "hi" | kept: it is sent when the device is up to date | order a1 | nothing |  | yes | kept |
| step 3 | one piece of the work a stock left | worked | work on stock 2 at kept 0 | nothing |  | yes |  |
| step 4 | one piece of the work a stock left | worked | done ["pair/1","k1"]; entry 1 got; content d["text","kept 1"]; content d["doc","k1","kept 1",1,1]; ack owed for d["doc","k1","kept 1",1,1]; earned pair/1; debt to the sister from 1; outcome of d["doc","k1","kept 1",1,1]; held f1 d["doc","k1","kept 1",1,1] done; debt to the phone ended: f1 d["doc","k1","kept 1",1,1] | nothing |  | yes | first |
| step 5 | read r1: d["doc","k1","kept 1",1,1], d["doc","k2","kept 2",1,1] | marked | entry 2 read; debt to the sister from 1 | nothing |  | yes | visible |
| step 6 | resume | resumed: more to look at | ack for d["doc","k1","kept 1",1,1] given out 1 | ack for d["doc","k1","kept 1",1,1] → peer-1 |  | yes | ackGoes |
| step 7 | resume | resumed: more to look at | task release f1 given out 2 | release of pickup f1 (d["doc","k1","kept 1",1,1]) |  | yes |  |
| step 8 | resume | resumed | task release f2 given out 2 | release of pickup f2 (d["doc","k2","kept 2",1,1]) |  | yes | part |
| step 9 | one piece of the work a stock left | worked | done ["pair/1","k2"]; entry 3 got; content d["text","kept 2"]; content d["doc","k2","kept 2",1,1]; ack owed for d["doc","k2","kept 2",1,1]; debt to the sister from 1; outcome of d["doc","k2","kept 2",1,1]; held f2 d["doc","k2","kept 2",1,1] done; debt to the phone ended: f2 d["doc","k2","kept 2",1,1]; work on stock 2 done | nothing |  | yes | second |
| step 10 | one piece of the work a stock left | worked | order a1 sent; send a1; entry 4 sent; content d["text","hi"]; debt to the sister from 1 | message d["message","a1","peer-1"] → peer-1 |  | yes | sentLater |
| step 11 | fetch f3: message d["doc","k3","kept 3",1,1] for own-1 from peer-1 (k3: "kept 3") | taken | done ["pair/1","k3"]; entry 5 got; content d["text","kept 3"]; content d["doc","k3","kept 3",1,1]; ack owed for d["doc","k3","kept 3",1,1]; debt to the sister from 1; outcome of d["doc","k3","kept 3",1,1]; task release f3 given out 1 | ack for d["doc","k3","kept 3",1,1] → peer-1; release of pickup f3 (d["doc","k3","kept 3",1,1]) |  | yes | goes |

Transitions the case must carry (checked: a step of the case names each; the text is what is meant by it):

- `placed`: the stock comes into place in a write of its own, with its work left to do
- `waits`: a pickup waits while that work is not done
- `kept`: a send is not made and not lost: it is kept
- `sentLater`: with the work done the device makes the kept send itself, on the channel the kept message has made ready
- `first`: a piece takes the first kept message; its place among the kept is the next one's
- `visible`: what is taken is there to be read at once: the mark of reading takes the line that is there and not the one still kept
- `ackGoes`: what is owed for it goes out while the work goes on, one thing of the round at a time
- `part`: the round ends whole: it had no message to leave alone
- `second`: the last piece takes the second and ends the work, in one write
- `goes`: then the pickup that waited is taken

### pieces-order

Meant (the author's words, not checked): a message is kept; a stock releases the channel and blocks the contact, and the next stock lifts the block before any piece of work is done.

Verdict of the record: every step as expected, the start's too, and every transition named by one step.

| Step | Done | Answer | Wrote in its one write | Given out for the carrier, in order | Called at the carrier | The write is the change of state | Carries |
|---|---|---|---|---|---|---|---|
| start 0 | open as inst-L of adm-1/1 (following) | made | installation inst-L of adm-1/1 as following | nothing |  | yes |  |
| start 1 | stock 1: contacts c-F→r-F; r-F [pair/1 own-1/peer-1 open not released] | applied | stock 1; work on stock 1 to do | nothing |  | yes |  |
| start 2 | one piece of the work a stock left | worked | work on stock 1 done | nothing |  | yes |  |
| start 3 | fetch f1: message d["doc","m1","hello",1,1] for own-1 from peer-1 (m1: "hello") | held: not released | held f1 d["doc","m1","hello",1,1]; debt to the phone: d["doc","m1","hello",1,1]; task release f1 given out 1 | release of pickup f1 (d["doc","m1","hello",1,1]) |  | yes |  |
| step 0 | stock 2: contacts c-F→r-F; r-F blocked [pair/1 own-1/peer-1 open] | applied | stock 2; work on stock 2 to do | nothing |  | yes |  |
| step 1 | stock 3: contacts c-F→r-F; r-F [pair/1 own-1/peer-1 open] | applied | stock 3; work on stock 3 to do | nothing |  | yes | queued |
| step 2 | one piece of the work a stock left | worked | work on stock 2 at kept 0 | nothing |  | yes |  |
| step 3 | one piece of the work a stock left | worked | done ["pair/1","m1"]; ack owed for d["doc","m1","hello",1,1]; outcome of d["doc","m1","hello",1,1]; held f1 d["doc","m1","hello",1,1] done; debt to the phone ended: f1 d["doc","m1","hello",1,1]; work on stock 2 done | nothing |  | yes | byItsOwn |
| step 4 | one piece of the work a stock left | worked | work on stock 3 done | nothing |  | yes |  |
| step 5 | fetch f2: message d(m1 again) for own-1 from peer-1 (m1: "hello") | known: acknowledged anew, no second line | ack owed for d(m1 again); outcome of d(m1 again); task release f2 given out 1 | ack for d(m1 again) → peer-1; release of pickup f2 (d(m1 again)) |  | yes | noLine |

Transitions the case must carry (checked: a step of the case names each; the text is what is meant by it):

- `queued`: the second stock comes into place while the work of the first is not done, and stands behind it
- `byItsOwn`: the piece for the kept message goes by the stock it belongs to: completed and acknowledged under the block, never a line
- `noLine`: the message coming again under the stock that lifted the block is known and gets no line

### pieces-stop

Meant (the author's words, not checked): a send runs; a stock blocks the contact, the acknowledgement of the send arrives and the next stock lifts the block, all before any piece of work is done.

Verdict of the record: every step as expected, the start's too, and every transition named by one step.

| Step | Done | Answer | Wrote in its one write | Given out for the carrier, in order | Called at the carrier | The write is the change of state | Carries |
|---|---|---|---|---|---|---|---|
| start 0 | open as inst-L of adm-1/1 (following) | made | installation inst-L of adm-1/1 as following | nothing |  | yes |  |
| start 1 | stock 1: contacts c-F→r-F; r-F [pair/1 own-1/peer-1 open] | applied | stock 1; work on stock 1 to do | nothing |  | yes |  |
| start 2 | one piece of the work a stock left | worked | work on stock 1 done | nothing |  | yes |  |
| start 3 | send a1 to c-F: "hi" | sent | send a1; entry 1 sent; content d["text","hi"]; debt to the sister from 1 | message d["message","a1","peer-1"] → peer-1 |  | yes |  |
| step 0 | stock 2: contacts c-F→r-F; r-F blocked [pair/1 own-1/peer-1 open] | applied | stock 2; work on stock 2 to do | nothing |  | yes |  |
| step 1 | fetch f1: ack d["ack","a1",1] for own-1 from peer-1 naming d["message","a1","peer-1"] | busy | nothing | nothing |  | yes | waits |
| step 2 | the device is to take message d["message","a1","peer-1"] → peer-1, giving out 1 to the carrier; if it makes the call, the carrier answers: took | busy | nothing | nothing | no call | yes | held |
| step 3 | stock 3: contacts c-F→r-F; r-F [pair/1 own-1/peer-1 open] | applied | stock 3; work on stock 3 to do | nothing |  | yes |  |
| step 4 | one piece of the work a stock left | worked | work on stock 2 at stops 0 | nothing |  | yes |  |
| step 5 | one piece of the work a stock left | worked | send a1 stopped: blocked; work on stock 2 done | nothing |  | yes | stopped |
| step 6 | one piece of the work a stock left | worked | work on stock 3 at stops 0 | nothing |  | yes |  |
| step 7 | one piece of the work a stock left | worked | work on stock 3 done | nothing |  | yes |  |
| step 8 | the device is to take message d["message","a1","peer-1"] → peer-1, giving out 1 to the carrier; if it makes the call, the carrier answers: took | not carried: the send is stopped: blocked | nothing | nothing | no call | yes | later |
| step 9 | fetch f1: ack d["ack","a1",1] for own-1 from peer-1 naming d["message","a1","peer-1"] | delivered | entry 2 finding; content d["ack","a1",1]; debt to the sister from 1; outcome of d["ack","a1",1]; task release f1 given out 1 | release of pickup f1 (d["ack","a1",1]) |  | yes | finding |

Transitions the case must carry (checked: a step of the case names each; the text is what is meant by it):

- `waits`: the acknowledgement waits: it could come before the stop that is due
- `held`: the message that was given out is not taken to the carrier, and the order for it is not used up
- `stopped`: the piece for the send writes the stop of the stock that blocked, though the block is lifted since
- `later`: the order that waited is now refused for the stop
- `finding`: and the acknowledgement, picked up again, is a finding beside the stop

### pieces-keys

Meant (the author's words, not checked): a stock says a key was let go, the next stock leaves its relationship out, and a third holds the key again, all before any piece of work is done.

Verdict of the record: every step as expected, the start's too, and every transition named by one step.

| Step | Done | Answer | Wrote in its one write | Given out for the carrier, in order | Called at the carrier | The write is the change of state | Carries |
|---|---|---|---|---|---|---|---|
| start 0 | open as inst-L of adm-1/1 (following) | made | installation inst-L of adm-1/1 as following | nothing |  | yes |  |
| start 1 | stock 1: contacts c-F→r-1+r-2; r-1 [pair/1 own-1/peer-1 open], r-2 [pair/2 own-2/peer-2 open] | applied | stock 1; work on stock 1 to do | nothing |  | yes |  |
| start 2 | one piece of the work a stock left | worked | work on stock 1 at keys 1 | nothing |  | yes |  |
| start 3 | one piece of the work a stock left | worked | work on stock 1 done | nothing |  | yes |  |
| step 0 | stock 2: contacts c-F→r-1+r-2; r-1 [pair/1 own-1/peer-1 ended key let go], r-2 [pair/2 own-2/peer-2 open] | applied | stock 2; work on stock 2 to do | nothing |  | yes |  |
| step 1 | stock 3: contacts c-F→r-2; r-2 [pair/2 own-2/peer-2 open] | applied | stock 3; work on stock 3 to do | nothing |  | yes |  |
| step 2 | stock 4: contacts c-F→r-1+r-2; r-1 [pair/1 own-1/peer-1 ended], r-2 [pair/2 own-2/peer-2 open] | refused: the key own-1 was let go and the stock holds it again | nothing | nothing |  | yes | ahead |
| step 3 | one piece of the work a stock left | worked | key own-1 let go; work on stock 2 at keys 1 | nothing |  | yes | letGo |
| step 4 | one piece of the work a stock left | worked | work on stock 2 done | nothing |  | yes |  |
| step 5 | one piece of the work a stock left | worked | work on stock 3 done | nothing |  | yes |  |
| step 6 | one piece of the work a stock left | nothing to do | nothing | nothing |  | yes |  |

Transitions the case must carry (checked: a step of the case names each; the text is what is meant by it):

- `ahead`: the third stock is held to the key the first will have let go, though no piece has written that yet: it is not taken, and the stocks in work stand as they were
- `letGo`: the piece for that key then writes that it was let go

### kept-send

Meant (the author's words, not checked): the person sends while the device is being brought up to date: the sends are kept and the device makes them itself afterwards, in their order, by the checks of that day.

Verdict of the record: every step as expected, the start's too, and every transition named by one step.

| Step | Done | Answer | Wrote in its one write | Given out for the carrier, in order | Called at the carrier | The write is the change of state | Carries |
|---|---|---|---|---|---|---|---|
| start 0 | open as inst-L of adm-1/1 (following) | made | installation inst-L of adm-1/1 as following | nothing |  | yes |  |
| start 1 | stock 1: contacts c-F→r-F; r-F [pair/1 own-1/peer-1 open] | applied | stock 1; work on stock 1 to do | nothing |  | yes |  |
| start 2 | one piece of the work a stock left | worked | work on stock 1 done | nothing |  | yes |  |
| start 3 | send a1 to c-F: "hi" | sent | send a1; entry 1 sent; content d["text","hi"]; debt to the sister from 1 | message d["message","a1","peer-1"] → peer-1 |  | yes |  |
| step 0 | stock 2: contacts c-F→r-F; r-F blocked [pair/1 own-1/peer-1 open] | applied | stock 2; work on stock 2 to do | nothing |  | yes |  |
| step 1 | send b1 to c-F: "ho" | kept: it is sent when the device is up to date | order b1 | nothing |  | yes | kept |
| step 2 | send b1 to c-F: "ho" | same act | nothing | nothing |  | yes | same |
| step 3 | send b1 to c-F: "other words" | refused: the act stands for another send | nothing | nothing |  | yes |  |
| step 4 | one piece of the work a stock left | worked | work on stock 2 at stops 0 | nothing |  | yes |  |
| step 5 | one piece of the work a stock left | worked | send a1 stopped: blocked; work on stock 2 done | nothing |  | yes |  |
| step 6 | send c1 to c-F: "later" | kept: it is sent when the device is up to date | order c1 | nothing |  | yes | behind |
| step 7 | one piece of the work a stock left | worked | order b1 not sent: blocked | nothing |  | yes | ended |
| step 8 | stock 3: contacts c-F→r-F; r-F [pair/1 own-1/peer-1 open] | applied | stock 3; work on stock 3 to do | nothing |  | yes |  |
| step 9 | one piece of the work a stock left | worked | work on stock 3 at stops 0 | nothing |  | yes |  |
| step 10 | one piece of the work a stock left | worked | work on stock 3 done | nothing |  | yes |  |
| step 11 | one piece of the work a stock left | worked | order c1 sent; send c1; entry 2 sent; content d["text","later"]; debt to the sister from 1 | message d["message","c1","peer-1"] → peer-1 |  | yes | sent |
| step 12 | one piece of the work a stock left | nothing to do | nothing | nothing |  | yes | done |

Transitions the case must carry (checked: a step of the case names each; the text is what is meant by it):

- `kept`: a send made while work on a stock is left is kept, with one row and nothing given out
- `same`: the same act with the same input is the same send, kept once
- `behind`: a send that comes when the work on the stock is done and an earlier send is still kept is kept behind it
- `ended`: a kept send that may not be made when its turn comes ends with the reason and stays to be shown: the stock that blocks is in place
- `sent`: a kept send whose turn comes after the block is lifted is made, and its message given out
- `done`: then nothing is left to do

### A check taken away

For each check: the case that then fails, the first step that differs, and what is seen there instead. "Also": later observations of the same run in which the unallowed effect itself shows.

| Without | Case | First step that differs | Field | Seen there | Expected there | Also | Other cases that fail |
|---|---|---|---|---|---|---|---|
| role | role | step 0 | answer | done | following-device | step 0 handed: work d["work","trust"] → the-peer / step 1 handed: work d["work","trust"] → the-peer | none |
| opening | opening | step 0 | answer | opened | halted: a device's store, opened as a single holder |  | halt-open, main |
| released | not-released | step 0 | answer | sent | refused: not-released | step 1 answer: taken / step 1 handed: ack for d["doc","m1","hello",1,1] → peer-1; release of pickup f1 (d["doc","m1","hello",1,1]) | scan, scan-refused, time-kept, room, pieces, pieces-order |
| blocked | blocked | step 0 | answer | sent | refused: blocked | step 1 answer: taken | pieces-order, kept-send |
| ready | earned | step 0 | answer | sent | refused: not-ready |  | two-rels |
| again | again | step 0 | answer | sent | refused: it is still running |  | none |
| last | carry | step 7 | answer | took | not carried: the send is stopped: blocked | step 7 called: message d["message","a1","peer-1"] → peer-1 | time, time-ack, pieces-stop |
| life | time | step 3 | answer | took | not carried: the message is past its life | step 3 called: message d["message","a1","peer-1"] → peer-1 | time-kept |
| room | room | step 0 | answer | held: not released | left at the mediator: no room to keep it |  | none |
| wait | pieces | step 1 | answer | taken | busy |  | pieces-stop, kept-send |
| queue | kept-send | step 6 | answer | refused: blocked | kept: it is sent when the device is up to date |  | none |
| own | pieces-order | step 3 | wrote | done ["pair/1","m1"]; entry 1 got; content d["text","hello"]; content d["doc","m1","hello",1,1]; ack owed for d["doc","m1","hello",1,1]; earned pair/1; debt to the sister from 1; outcome of d["doc","m1","hello",1,1]; held f1 d["doc","m1","hello",1,1] done; debt to the phone ended: f1 d["doc","m1","hello",1,1]; work on stock 2 done | done ["pair/1","m1"]; ack owed for d["doc","m1","hello",1,1]; outcome of d["doc","m1","hello",1,1]; held f1 d["doc","m1","hello",1,1] done; debt to the phone ended: f1 d["doc","m1","hello",1,1]; work on stock 2 done |  | pieces-stop |
| slot | room | step 2 | wrote | stock 2; done ["pair/1","k1"]; entry 1 got; content d["text","kept 1"]; content d["doc","k1","kept 1",1,1]; ack owed for d["doc","k1","kept 1",1,1]; earned pair/1; debt to the sister from 1; outcome of d["doc","k1","kept 1",1,1]; held f1 d["doc","k1","kept 1",1,1] done; debt to the phone ended: f1 d["doc","k1","kept 1",1,1]; done ["pair/1","k3"]; entry 2 got; content d["text","kept 3"]; content d["doc","k3","kept 3",1,1]; ack owed for d["doc","k3","kept 3",1,1]; outcome of d["doc","k3","kept 3",1,1]; held f3 d["doc","k3","kept 3",1,1] done; debt to the phone ended: f3 d["doc","k3","kept 3",1,1] | stock 2; done ["pair/1","k1"]; entry 1 got; content d["text","kept 1"]; content d["doc","k1","kept 1",1,1]; ack owed for d["doc","k1","kept 1",1,1]; earned pair/1; debt to the sister from 1; outcome of d["doc","k1","kept 1",1,1]; held f1 d["doc","k1","kept 1",1,1] done; debt to the phone ended: f1 d["doc","k1","kept 1",1,1]; done ["pair/1","k2"]; entry 2 got; content d["text","kept 2"]; content d["doc","k2","kept 2",1,1]; ack owed for d["doc","k2","kept 2",1,1]; outcome of d["doc","k2","kept 2",1,1]; held f2 d["doc","k2","kept 2",1,1] done; debt to the phone ended: f2 d["doc","k2","kept 2",1,1]; done ["pair/1","k3"]; entry 3 got; content d["text","kept 3"]; content d["doc","k3","kept 3",1,1]; ack owed for d["doc","k3","kept 3",1,1]; outcome of d["doc","k3","kept 3",1,1]; held f3 d["doc","k3","kept 3",1,1] done; debt to the phone ended: f3 d["doc","k3","kept 3",1,1] |  | pieces |
| ahead | pieces-keys | step 2 | answer | applied | refused: the key own-1 was let go and the stock holds it again |  | none |
| monotone | stock | step 0 | answer | applied | older: it never came into place |  | none |
| whole | stock | step 3 | answer | applied | incomplete: contact c-F names a relationship that is not in the stock |  | none |
| stop | stop | step 0 | wrote | stock 2 | stock 2; send a1 stopped: the channel has ended | step 1 handed: message d["message","a1","peer-1"] → peer-1 | stop-block, stop-gone, earned, union, rel-gone, key-gone, again, stop-restart, carry, pieces-stop, kept-send |
| end | whole | step 3 | wrote | entry 2 finding; content d["ack","a1",1]; debt to the sister from 1; outcome of d["ack","a1",1]; task release f1 given out 1 | entry 2 finding; content d["ack","a1",1]; send a1 ended: delivered; debt to the sister from 1; outcome of d["ack","a1",1]; task release f1 given out 1 | step 12 handed: message d["message","a1","peer-1"] → peer-1; ack for d["doc","m1","hello",1,1] → peer-1; release of pickup f2 (d["doc","m1","hello",1,1]) | two-sends, two-rels, again |
| peer | peer | step 0 | answer | taken | refused: not from the peer of this channel | step 1 answer: delivered | none |
| body | blocked | step 3 | answer | known: acknowledged anew, no second line | refused: the same message id with another body |  | none |
| task | whole | step 7 | answer | released | no such release |  | none |

<!-- /record -->

## The whole run against the published library

`own-lib.ts` tries the case `whole` step by step against the published
library (`rltp-context`, @real-life/trust-protocol 0.51.0), with real
holders: a phone and a friend who met and wrote each other once, and a
laptop holder over the phone's seed with a store of its own. The library
has none of what the model adds for a second device: no installation with
a role and no import of a contact stock. The bench of
[CONTEXT.md](CONTEXT.md) writes the phone's contact stock into the
laptop's store from outside; that is the bench's doing and is marked so.

For each step chosen observations of the model are looked for at the
library: the answer, what the holder gives out for the carrier in order
(no carrier takes it), and those rows of the write that the state shows.
The calls the bench makes at the holders in the steps of the case are
noted where the holder's method returns, and the commits of the laptop's
store with the parts they changed (a commit therefore stands before the
call that made it; the preparation and the checks on a copy of the
friend are not in the list). The bench names each message digest when
the send event and what was given out agree on it. For the laptop's send
it also checks that the holder was asked for the model's contact and
text under the act of the step, and that the state holds the send under
that act. At reception it checks the inbox line against the send event's
message id, the expected text and the receiving side's contact. For the
message received by the laptop it also checks the completion record
against the stored body. A name is given once. Which message an
acknowledgement of the laptop is for is found apart from where it came
out: a copy of the friend is given it, must read the digest it was given
out under, and the message that then reads as delivered there is the
one. The two keys are those of the one channel, read from the stock in
place before anything is sent. The verdict of a step:

- **fulfilled**: every observation the step asks for was made and is the
  same;
- **differs**: an observation was made and is another;
- **not executable there**: the library has no way to do the step or a
  part of it; what was seen of it is named. A measurement that was left
  out is not in this column.

<!-- lib -->

| Step | Done in the model | At the library | Verdict | Seen and the same | Seen and another | No way there |
|---|---|---|---|---|---|---|
| 0 | open as inst-L of adm-1/1 (following) | bench: createHolder over an empty store, with the phone's seed → a holder | not executable there |  |  | answer: made; wrote: installation inst-L of adm-1/1 as following |
| 1 | stock 1: contacts c-F→r-F; r-F [pair/1 own-1/peer-1 open] | laptop store: commit → changed: addresses, contacts, entryOrder, messages.ready, relationships; bench: the phone's stock written into the laptop's store, the holder opened anew → applied | not executable there |  |  | answer: applied; wrote: stock 1 |
| 2 | send a1 to c-F: "hi" | laptop store: commit → changed: acts, commitSeq, lastWhen, outbox; laptop: sendMessage → ok, 1 outbound | not executable there (4 of 7 seen) | answer: sent; handed: message d["message","a1","peer-1"] → peer-1; wrote: send a1; kept: the holder was asked to send "hi" to c-F |  | wrote: entry 1 sent; wrote: content d["text","hi"]; wrote: debt to the sister from 1 |
| 3 | fetch f1: ack d["ack","a1",1] for own-1 from peer-1 naming d["message","a1","peer-1"] | friend: receive → unique, events: message.received, 1 outbound; friend: inbox → 2 item(s); laptop store: commit → changed: commitSeq, effects, lastWhen, outbox; laptop: receive → unique, events: delivery.status delivered, 0 outbound; laptop: deliveryStatus → 1 item(s): delivered | not executable there (5 of 11 seen) | answer: delivered; handed: nothing; wrote: send a1 ended: delivered; kept: the friend took d["message","a1","peer-1"] with the text the model sent and acknowledged it to own-1; kept: a trace of the document d["ack","a1",1] is kept |  | handed: release of pickup f1 (d["ack","a1",1]); wrote: entry 2 finding; wrote: content d["ack","a1",1]; wrote: debt to the sister from 1; wrote: outcome of d["ack","a1",1]; wrote: task release f1 given out 1 |
| 4 | fetch f2: message d["doc","m1","hello",1,1] for own-1 from peer-1 (m1: "hello") | friend: sendMessage → ok, 1 outbound; laptop store: commit → changed: commitSeq, effects, lastWhen, messages.inbox, messages.rates, messages.records; laptop: receive → unique, events: message.received, 1 outbound; laptop: inbox → 1 item(s); bench: a copy of the friend is given the acknowledgement → unique | not executable there (5 of 13 seen) | answer: taken; handed: ack for d["doc","m1","hello",1,1] → peer-1; wrote: done ["pair/1","m1"]; wrote: ack owed for d["doc","m1","hello",1,1]; kept: a trace of the document d["doc","m1","hello",1,1] is kept |  | handed: release of pickup f2 (d["doc","m1","hello",1,1]); wrote: entry 3 got; wrote: content d["text","hello"]; wrote: content d["doc","m1","hello",1,1]; wrote: earned pair/1; wrote: debt to the sister from 1; wrote: outcome of d["doc","m1","hello",1,1]; wrote: task release f2 given out 1 |
| 5 | the release of f1 d["ack","a1",1] is answered: released | nothing to call | not executable there |  |  | answer: released; wrote: task release f1 done |
| 6 | the release of f2 d["doc","m1","hello",1,1] is answered: lost | nothing to call | not executable there |  |  | answer: still owed |
| 7 | the release of f2 d["ack","a1",1] is answered: not_found | nothing to call | not executable there |  |  | answer: no such release |
| 8 | read a2: d["doc","m1","hello",1,1] | nothing to call | not executable there |  |  | answer: marked; wrote: entry 4 read; wrote: debt to the sister from 1 |
| 9 | restart | laptop: close → done | fulfilled | answer: down |  |  |
| 10 | send a3 to c-F: "x" | laptop: sendMessage → threw: the holder was closed | fulfilled | answer: not open; handed: nothing; kept: the holder was asked to send "x" to c-F; kept: nothing was written while the holder was down |  |  |
| 11 | open as inst-L of adm-1/1 (following) | bench: createHolder over the same store → a holder; laptop: inbox → 1 item(s); laptop: deliveryStatus → 1 item(s): delivered | fulfilled | answer: opened; kept: the send d["message","a1","peer-1"] still reads as delivered; kept: the line of d["doc","m1","hello",1,1] is in the inbox once, as it was taken; kept: the acknowledgement owed for d["doc","m1","hello",1,1] is still owed |  |  |
| 12 | resume | laptop store: commit → changed: commitSeq, effects, lastWhen; laptop: resume → 1 outbound; bench: a copy of the friend is given the acknowledgement → unique | not executable there (3 of 5 seen) | answer: resumed; handed: ack for d["doc","m1","hello",1,1] → peer-1; wrote: ack for d["doc","m1","hello",1,1] given out 2 |  | handed: release of pickup f2 (d["doc","m1","hello",1,1]); wrote: task release f2 given out 2 |
| 13 | the release of f2 d["doc","m1","hello",1,1] is answered: not_found | nothing to call | not executable there |  |  | answer: released; wrote: task release f2 done |

Why there is no way, as the bench has it:

- the library has no installation, admission or role: a holder opens over an empty store as what it is
- the library has no import of a contact stock; the bench wrote the laptop's store from outside (CONTEXT.md)
- the library keeps no numbered entries of the device's own (a line in the inbox or a record in the outbox has no place)
- the library has no separate store of contents by their digest like the model's (the inbox holds the body of a message under the digest of its document)
- the library has no debt to a sister device in the form the model has
- the holder knows no pickup and no release; the mediator's answer is the adapter's
- the holder keeps a trace of each document it worked on, which names no outcome such as "delivered" or "taken"; the trace itself is looked for
- the library holds readiness as one list, and the stock in place said "ready" already: what the device earned itself cannot be told apart here
- the library has no mark of reading over lines that stay; taking messages removes them from the inbox

Held to the library's record by itself: no message of the device was handed out after it was answered "delivered" in the steps of this run.

<!-- /lib -->

What this says and does not say: in this run, where the library can run
a step, each observation that was looked at is as the model says; the
table names them one by one. That the delivered message is not given
out again holds for what the holder gave out up to and including the
one resume of the run. What the model adds for a second device
(installation and role, the stock as an import, entries with places,
the model's own store of contents by digest, findings, the release as a
task, the mark of reading, the debt to the sister) is not there to be
compared; the inbox does hold the body of a message under the digest of
its document. The opening at step 11 is the
library's plain opening: no installation and no role is checked in it.
The blocks, the stops, the kept documents and the wrong openings are
other cases and are not tried here. A second run gives the same record in the
model's names; the real keys, ids and digests differ from run to run.

## What the model leaves out

- **The sister.** No entry, content or finding reaches another device.
- **More of time.** The numbers are small stand-ins (`LIMITS`), not the
  library's. Nothing falls due at a time of its own, and nothing is
  cleaned up by a run of its own: what is past its time shows when a
  step looks at it. A kept original the device cannot open has no time
  the device can read, and the model gives it no keeping time of its
  own; only the room bounds it. How long the debt to the sister lasts,
  and the days at which an acknowledgement's effect and that debt end
  apart from one another, need the sister and are not here.
- **More of bounds.** The room is a number of originals, and a text a
  number of characters. No size in bytes of a document, a write or the
  store, and no limit of rows in one write: the model's rows are no
  measure of storage. No write that breaks off between its rows.
- **More of the work in pieces.** The waiting is coarse: while any work on a stock
  is left, every pickup and every send waits. A library may let through
  what cannot depend on the work that is left, if it comes to the same.
  A send made meanwhile is kept and made by the device afterwards
  (decided 21 Dec); how many sends are kept has no bound here, a kept
  send cannot be taken back, and one that ended unsent is never
  cleaned up. A stream of new stocks can keep a kept send waiting
  until its life is over. Where a line that was not sent stands among
  the others, and whether a block that came and went before its turn
  should ask the person again, is not decided. A document
  still at the mediator can run out of its life while the device waits.
  The rows counted are the model's and no measure of bytes; a unit that
  is too large for any write is not in the model. Stocks must come in
  their order: a stock that was skipped cannot be seen from the one
  after it, and what it would have decided is then decided otherwise;
  that the phone gives every stock, or what proves it, is taken as
  given. Stocks that reopen an ended channel or bring another peer for
  a key are taken as they come; whether the phone can make them is not
  known, and what was decided before stays.
- **More of writes that fail.** The model has one holder and one
  thread: two writes that really meet at one head, a plan prepared
  against a head that then moves under it in the store, and an import
  in pages with local work in between are the store's to show, with
  the model as what must come out. The mark of the last write is kept
  in the head, one mark: that is enough for one holder that clears a
  write before it does anything else, and not for more: the device is
  used one step after the other, and reading the head always gives
  what is there (a reading that fails is not in the model). What comes
  in while a write is not cleared is turned away and not kept: that it
  comes again is taken as given. The stocks
  that came into place are written down one by one and never cleaned
  up. After a holder went down with a call made and no note, the
  carrier may be given the same thing again; that the carrier and the
  friend bear that is taken as given. The cases with fates are not run
  against the library.
- **What stays kept.** The phone taking over a kept original (its own
  work, or a message the device has no ground for) is not in the model:
  such an original stays kept and the duty to the phone stays. For an
  original the device settles itself, the model ends the duty to the
  phone in that write; with a second party that can take the same
  original over, when the duty ends and who wins is still to be said. A kept
  document asks for no newer stock by itself. What is kept is counted
  by pickup and document (the same document picked up twice takes two
  places); it has no bound of size or time, and an encounter that runs out is not
  told from one that is still open.
- **Sending again, what is not decided.** Fixed here as the model has
  it, and open as decisions: that nothing is sent again once a try is
  known to be delivered; when the person is told that the friend may get
  it twice (the model only marks the new send afterwards); that one try
  runs at a time and a try that was stopped can itself be made again;
  that after a block is lifted the same channel will do; that a try
  still running is stopped when another try is delivered.
- **More of the carrier.** The model has the call and its three
  answers, and a report. It has no carrier that takes a thing and loses
  it later, no order among calls, and no time at which an attempt is
  due (a send is given out at every resume within its life). That the carrier, once it took an acknowledgement, answers for it,
  and that a repeated document opens the debt again, are how the model
  has it and are not decided beyond it. The answer to a release is tied
  to its pickup and document; the
  mediator, installation and admission it belongs to are fixed and not
  modelled. The whole run (`whole`) has no calls: its answers to releases
  come without one, as before this step.
- **Stores that are neither empty nor a device's.** No older stock of
  the library, no damaged head, no proof kept apart from the store.
  Whether a halt may ever be lifted is not decided here; in the model it
  stays.
- **What the model takes as given of a stock.** One open channel leads a
  relationship, and a label names one channel for good, across stocks,
  with both its keys (a stock that keeps a label and changes a key under
  it is not caught: the stop of a send follows the label);
  `gap` does not check these two. Within one stock a label, an own key
  and a peer key each stand for one channel; that is checked. A stock in which a channel is no longer released
  that was released in the stock just before it is not taken in at all (`refused: a release is
  taken back`): whether the phone can do that, and what a running send
  then does, is not decided. A channel that was gone from the stock and
  comes back unreleased is not caught by this. An open channel whose key is not held
  is not taken in (a gap): whether the phone can make such a stock is
  not known. Whether a first message of a blocked contact shows that
  the channel is ready (here it does not) is open.
- **A fixed reading mark.** `read` marks the lines it names that the
  device has; it is no mark up to a place.
- **More about contacts.** A contact with two relationships, an earlier
  id and a union of two contacts are cases now. Not in the model: a
  relationship that moves from one contact to another that is not its
  union, and a contact that is split again.
- **How long an own key is kept.** The model keeps a key in its register
  until a stock says it was let go. How the device learns of a key let
  go for a relationship that is no longer in the stock, and whether a
  key is given up by time, is not in the model.
- **The published library** beyond the whole run: the other cases are
  not run against it yet.
