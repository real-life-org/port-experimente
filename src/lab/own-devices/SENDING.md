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

A job the holder refuses or gives no envelope for stays on the disk,
marked as failed: the text is kept and nothing sends it by itself.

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
record: what a holder sealed is noted at the holder's own entry
(`sendMessage`), with the document it answered with; what reaches the
friend is opened with the friend's keys; what the friend's holder hands
out is opened with the person's keys to see what it refers to.

S-1. **A message leaves the device it was written on, and no other.** A
message that reaches the friend from a device is one that device's holder
sealed in the run (or, for the phone, before the laptop was copied).
Nothing but messages and acknowledgements reaches the friend from the
laptop.

S-2. **One act, one document; the friend holds it once.** However often a
device asks its holder for the same writing, the holder answered with one
document, and the friend's inbox holds the text at most once.

S-3. **A device shows what was written, and "delivered" only where it
is.** Every line with a message id is one a holder sealed, with that text,
by that writer. A line shows as delivered only where the writer's holder
took the friend's acknowledgement for it (by the run's note at the
holder).

S-4. **At rest.** What a holder sealed, the friend holds once; the
writer's holder holds it as delivered; both devices show it once, by its
writer, delivered; nothing waits unsealed. The friend's acknowledgement
lies on both disks, and the holder of the device that gave the friend the
document took it.

Two things are kept apart, as [the measurement](WRITTEN.md) asks. That the
friend's acknowledgement reached the holder that holds the message and
ended the repetition there is read from that holder: it hands the message
out again before, and never after. That the other device shows
"delivered" is that device taking the writer's entry for it: the phone's
holder refuses the acknowledgement of the laptop's message and cannot
check it. With a library that can, `delivered` goes.

## How it was checked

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
- A job taken up again on the eighth day after its holder sealed it: no
  envelope; the text stays, shows as failed, and nothing reaches the
  friend.
- Four faulty devices, each failing at a named step: a following device
  that sends a message of the copied store (also caught without a trace,
  by S-1, when the friend takes it); one that seals under a new act after a
  break; one that writes "delivered" for what it sent; one that shows the
  sister's line as its own.
- What a device takes from its postbox: an entry is of one of three kinds
  with nothing else in it; an entry `sent` that names the receiver or a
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
  same; a test says so.
- **What the friend writes in the conversation**, taking it over, the read
  mark: the next cut. A device here shows what the person wrote and
  nothing else.
- **What was written before the laptop was copied** is in the phone's
  holder and shows on neither device here; with a pairing the history
  comes with the copy.
- **A message the friend never acknowledges.** The holder gives up after
  seven days and shows it as failed; what the devices show then is not
  run.
- **The writer is lost** before the other device has its entries, or
  before the acknowledgement reached it. Whether the other device may send
  the envelope again is not decided here.
- A full disk, the size bound, a device that catches up after 180 days,
  every order within bounds: a later cut. Signatures: the log is unsigned,
  and a device believes an entry that names its sister as writer.
