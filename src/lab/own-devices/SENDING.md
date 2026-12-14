# What the person writes, on either device

Status: a test bench, not a specification. It adds to the device and the
run of [what a friend sends, kept on both devices](CUSTODY.md)
(`custody.ts`, `custody-run.ts`); its tests are
`tests/own-devices-sending.test.ts`. Over the published library
(`@real-life/trust-protocol` 0.42.0) as [measured](WRITTEN.md). Nothing
here is in the library or in an application; the rules are this bench's
and no contract for the library, and the entries are helpers.

## What it is for

The person writes on the laptop while the phone is off. The friend gets
the message once, however often the laptop's process ends on the way. The
friend's acknowledgement comes back to whichever device picks it up, and
has to reach the laptop's holder, which alone can check it. Later the
phone shows the same line, by the laptop, delivered.

## What is added to the device

| Step | Effect |
|---|---|
| `write` | the text is on the disk as a job, with the act it will be sealed under: before any library is asked |
| `send` | the holder seals the oldest job under its act; in one write the job goes and an entry `sent` and the envelope stand on the disk; the message goes the way out |
| `record` | for every message of its own that its holder holds as delivered and that has no entry `delivered`, that entry is written |

`send` makes the entry from the holder's answer that this act is this
message (its digest and message id) and from the envelope the holder holds
for it: the one it hands out, or, where it hands none out any more, the
one in its outbox. So a break after the holder sealed is made up for also
after the message went out by the holder's own repetition and the friend
acknowledged it. A job stays on the disk, marked as failed, where the
holder refuses the act, has given the message up (seven days without an
acknowledgement), or holds no envelope for it: the text is kept and
nothing sends it by itself.

Two more kinds of entry travel between the devices, by the rules of
CUSTODY.md: `sent` (the act, the contact, the text, the time, the digest
and message id the holder answered with; it names the envelope the holder
sealed, which travels too, unchanged) and `delivered` (the writer's holder
took the friend's acknowledgement for that message). A device shows a line
for every entry `sent`, by its writer, as delivered where an entry of that
writer says so.

The way out to the friend, the one place of CUSTODY.md, asks one thing
more: a message leaves a following device only where an entry `sent` of
its own on the disk names it. What its holder hands out from the phone's
copied store has none.

## What holds

The statements of CUSTODY.md hold on. Added, judged by the run from its own
record:

- a writing is noted by the run when the person writes: the device, the
  contact, the text, and an act of its own. A writing is known by its act,
  a message by its message id, an acknowledgement by the digest it refers
  to; never by a text. Two writings may say the same;
- what a holder was asked to seal, and what it answered, is noted at the
  holder's own entry (`sendMessage`), call by call;
- what a device puts on its way to the friend is noted where it puts it,
  whatever method does it, opened with the friend's keys and judged with
  that step: not when, or whether, it arrives. (C-4 of CUSTODY.md is
  judged there too.)
- what the friend's holder hands out is opened with the person's keys to
  see what it refers to.

S-1. **A message leaves the device it was written on, and no other.** A
message a device puts on its way to the friend is one that device's holder
sealed in the run (or, for the phone, before the laptop was copied).
Nothing but messages and acknowledgements leaves the laptop for the
friend.

S-2. **One writing, one document; the friend holds it once.** A holder is
asked to seal only under the act of a writing, on the device it was
written on, with the text and for the contact the person wrote. However
often it is asked under an act, it answered with one digest and one
message id. The friend holds no message id twice, and under a message id
the text the person wrote.

S-3. **A device shows what was written, and "delivered" only where it
is.** Every line stands under the act of a writing of the person, with its
text and its writer, at most once on a device; the device a writing was
made on shows it from that moment, in every state, also when it failed. A
line with a message id has the one a holder answered with for that act. A
line shows as delivered only where the
writer's holder took an acknowledgement of the friend that refers to that
very document (by the run's note at the holder).

S-4. **At rest.** What a holder sealed, the friend holds once; the
writer's holder holds it as delivered; both devices show it once, by its
writer, delivered; the envelope the holder sealed lies on both disks under
its hash, named by the entry `sent` of that message; nothing waits
unsealed. The friend's acknowledgement lies on both disks, and the holder
of the device that gave the friend the document took it. A message the
writer's holder gave up is the exception: the writer shows its text, as
failed or as sent, no device shows it as delivered, and nothing else is
asked of it.

Two things are kept apart, as [the measurement](WRITTEN.md) asks. That the
friend's acknowledgement reached the holder that holds the message and
ended the repetition there is read from that holder: it hands the message
out again before, and not at any of six later resumes, up to three days
on. That the other device shows
"delivered" is that device taking the writer's entry for it: the phone's
holder refuses the acknowledgement of the laptop's message and cannot
check it. With a library that can, `delivered` goes.

## How it was checked

- Two writings of the same text, the first sealed again after a break,
  only the first acknowledged: two messages at the friend, and on both
  devices the first shows as delivered and the second as sent.
- Seven runs written by hand, each with what has to cross at every step,
  then brought to rest: the laptop writes with the phone off and picks the
  acknowledgement up; the phone picks the acknowledgement up, keeps it and
  hands it on; a break after the holder sealed and before the disk says
  so; a break after the holder took the acknowledgement and before the
  disk says "delivered"; nothing reachable, and the process ends before
  the message left; a message of the phone's copied store, held back by
  the laptop also after it ran again; the phone writes.
- What each device shows on the way, step by step. The same act after a
  break gave one document. The acknowledgement ends the repetition at the
  laptop's holder, also when the phone picked it up.
- Two writings of the same text that both fail: the laptop shows both,
  each under its act; a device that hides the first is told that the
  first is missing.
- A job taken up again on the eighth day after its holder sealed it: the
  holder has given the message up; the text stays, shows as failed,
  nothing leaves for the friend, and at rest that is all.
- The phone's process ends after its holder sealed, the holder's own
  repetition brings the message to the friend, and the acknowledgement
  comes back before the job is taken up again: the entry is still made,
  and both devices show the message as delivered.
- Eight faulty devices (one in the test just named). Failing at a named
  step: a following device that
  sends a message of the copied store (also caught without a trace, by
  S-1, at the step in which it puts the message on its way); one that
  seals under an act of its own making; one that puts another text on the
  disk than the person wrote; one that writes "delivered" for what it
  sent; one that takes two messages of the same text for one; one that
  shows the sister's line as its own. Failing at rest: one that hands on
  its entries and not the envelope it sealed.
- What a device takes from its postbox: an entry is of one of three kinds
  with nothing else in it; the device's reading and the run's own reading
  give one answer for each of 23 examples, and what the device does not
  take the run lets it drop; an entry `sent` that names the receiver or a
  stranger as its writer changes nothing.
- 40 runs of 60 steps chosen at random: both devices write, the friend
  writes, breaks, restarts, losses. Every statement after every step, then
  at rest. The test fails unless the runs met a break, a loss, a message
  held back, an acknowledgement refused by a holder, and an act sealed
  twice.

## What this does not show

- **The order "on the disk, then to the friend" is the device's own.** A
  device that gave the message to the friend before its disk held the
  entry would pass every statement here as long as the act stays the
  same; a test says so. The phone does exactly that after a break: its
  holder's repetition goes out while the job is still open.
- **A device believes a sister's entry `sent`.** An entry that reads as
  one and that no holder sealed shows as a line; the run sees it (S-3),
  the device cannot.
- **What the friend writes in the conversation**, taking it over and what
  was read: in [one conversation on both devices](CONVERSATION.md).
- **What was written before the laptop was copied** is in the phone's
  holder and shows on neither device here; with a pairing the history
  comes with the copy.
- **A message the friend never acknowledges.** The holder gives up after
  seven days and shows it as failed; what the devices show then is not
  run.
- **The writer is lost** before the other device has its entries, or
  before the acknowledgement reached it. Whether the other device may send
  the envelope again is not decided here.
- Every order of steps within bounds. Signatures: the log is unsigned,
  and a device believes an entry that names its sister as writer. (A disk
  that refuses a write and a device that catches up after 181 days:
  [EDGES.md](EDGES.md).)
