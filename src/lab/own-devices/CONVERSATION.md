# One conversation on both devices

Status: a test bench, not a specification. It adds to the device and the
run of [what a friend sends, kept on both devices](CUSTODY.md) and [what
the person writes](SENDING.md) (`custody.ts`, `custody-run.ts`); its tests
are `tests/own-devices-conversation.test.ts`. Over the published library
(`@real-life/trust-protocol` 0.42.0). Nothing here is in the library or in
an application; the rules are this bench's and no contract for the
library, and the entries are helpers.

With this cut the bench runs the whole exchange it was begun for: the
person writes on the laptop while the phone is off; the friend answers; the
carrier hands the answer out once, and the laptop picks it up; the
laptop's process ends and runs again; the phone comes later and shows the
laptop's message once, as the person's, delivered, and the answer once,
read where the human read it; no message is sent twice, and no
acknowledgement leaves a device that did not pick the document up.

## What is added to the device

| Step | Effect |
|---|---|
| `take` | for every message in the holder's inbox that no entry `got` on the disk carries, an entry `got` is written (the message id, the document's digest, the contact, the text, the time the holder shows it at, and the name of the envelope it came in); then the holder takes out of its inbox what the disk carries |
| `read` | the human reads the conversation here; the device is told which lines stood on the screen, and entries `read` name the message ids of those of the friend's that were unread: at most 500 in an entry, as many entries as that takes, in one write |

A device shows the conversation from its disk alone: a line for every
message id among the entries `got`, a line for every entry `sent`, in the
order of their time and then of their message id, and last what was
written here and is not sealed. Where both devices wrote an entry `got`
for one message (each took it before it had the other's entry), the
earlier time counts, then the writer's name, so both show the line at the
same place. A line of the friend's is unread until an entry `read` of
either device names its message id.

An entry `read` names lines, not a place in the conversation. A message
the friend wrote early and that arrives late stands before lines the human
has read, and was never seen.

Both kinds of entry travel by the rules of CUSTODY.md, and neither brings
an envelope with it: an envelope is deposited with the entry that brought
it onto a disk (`picked`, `sent`), and only if it is there. A phone that
gets the laptop's entries shows the friend's line from the entry `got`,
with the laptop's word for its text, before its own holder took the
envelope, and also where the envelope has not reached it yet (a postbox
lost it); its holder takes the envelope when it is there.

## What holds

The statements of CUSTODY.md and SENDING.md hold on. Added, judged by the
run from its own record: what the friend wrote is noted when the friend
writes (the message id and the text; a message is known by its message
id, two may say the same); what a holder is told to take out of its inbox
is noted at the holder's own entry (`takeMessages`), with the disk as it
is at that moment; that the human reads is noted by the run when the step
is taken, with the lines the device showed then.

Two things are judged, and neither against the other device: two devices
that are wrong in the same way do not make each other right.

**What a disk holds has its ground.** The run stands at each device's one
entry for writing its disk, and notes every write when it happens, with
the disk before and after and with what it had observed of that device
until then (what is observed later justifies nothing).

**What a device shows is what its disk gives.** The run reckons the
conversation from its own copy of the disk as last written, by a reckoning
of its own, written apart from the device's, and compares it with what the
device shows, line for line, after every step.

T-6. **Every entry has its ground.** No entry of the log and no envelope on
a disk changes or goes (a job goes when it is sealed). An envelope comes
onto a disk by being handed to the device: picked up, fetched, or sealed
by its own holder; looking at the address hands nothing over. An entry of
the sister's is one the device fetched; what a device deposits as an entry
of its own stands on its disk so. A ground grounds one entry. An entry of
its own:
`picked`, a pick-up at the carrier; `sent`, a writing of the person on
this device and the holder's answer for its act; `delivered`, the holder's
taking of the friend's acknowledgement for that very document; `got`, what
the holder's inbox showed (message id, digest, contact, text, time), and
the envelope it names is that message's; `read`, the last look of the
human at the conversation on this device, with those lines standing there
and no entry on the disk naming them yet. A job is a writing of the
person; it goes when its entry `sent` is written, and is marked as failed
only by the holder's last answer for its act: it refused, or has given the
message up, or holds no envelope for it.

T-5. **The conversation is the disk's.** Line for line what the run
reckons: direction, message id, act, writer, text, time, status, read or
unread, and the order (what has a message id by its time, then by its
message id; what has none last). A line stands there from the write that
put its entry on the disk. Where two entries `got` give two times for one
message, the earlier counts; at one time, the entry of the writer whose
name comes first.

T-1. **The friend's lines are the friend's.** A line of the friend's that
a disk gives is a message the friend wrote, with its text, from that
contact. What a device had its holder take out of the inbox, it shows.

What a step owes is asked too, for the two steps of this cut: after the
human read on a device, the lines of the friend's that stood there unread
are named by entries `read` written in that step, those and no others
(T-2); after a device took over, every message that was in its holder's
inbox and whose envelope its disk has as taken is carried by the disk, and
is in the inbox no more unless the step broke off (T-4). The run reads the
holder itself for that, before and after.

T-2. **Read is what the human saw, where the device knows it.** By T-6 an
entry `read` of a device rests on a look of the human at that device; by
T-5 a line is read on a device exactly where an entry `read` on its disk
names it, its own or the sister's it fetched. So a device that has neither
shows the line unread, though the human read it on the other; and what it
fetched the sister's entry for stays read, also after it ran again.

T-3. **At rest both devices show one conversation.** The same lines in the
same order, each read or unread on both, every message the friend's side
gave to the carrier once (by whichever step; the run notes the offer at
the carrier, and a message by the friend's own record of what it wrote,
apart from any envelope); and no holder's inbox holds anything. What was
written on a device and has no message id (not sealed, or given up before
it was) is that device's alone.

T-4. **On the disk before out of the inbox.** For every message a device
has its holder take out of the inbox, its disk carries at that moment an
entry `got` with that message's id, digest, contact and text, and under
the name that entry gives, the envelope whose document has that digest.

What sets each statement off, and of whom a breach is said:

| | Asked when | Said of |
|---|---|---|
| T-1 | after every step, of what each disk gives | the device whose disk it is |
| T-2 | at a step `read` (what it owes), and after every step for what an entry `read` on the disk names | the device the human read on; the device on whose disk the entry stands, as it stands there |
| T-3 | at rest | both devices |
| T-4 | when a device has its holder empty the inbox, and after a step `take` (what it owes; the message may wait in the inbox only where the step did break off) | the device that takes over |
| T-5 | after every step | the device whose conversation it is |
| T-6 | at every write to a disk, and at every deposit of an entry | the device that writes; the device that deposits. Never the device that fetches: two versions under one id are said of the postbox |

## How it was checked

- The whole exchange as one run written by hand, 23 steps with what has to
  cross at each, then brought to rest; what each device shows on the way;
  that the friend holds the laptop's message once and that one document
  was sealed for it; that one message left the laptop and none the phone;
  and that the acknowledgement of the answer left the laptop alone, which
  had picked the answer up: twice, the first lost with the process, the
  second reaching the friend. In this run the phone takes no step until it
  comes; its postbox is open from the start. The laptop runs again twice,
  before and after the human reads.
- Six more runs by hand: the phone picks up, takes over and the human
  reads there; a break after the disk carries the message and before the
  inbox is emptied; both devices take a message over before either has the
  other's entry (both show it at the earlier of the two times; a tie goes
  to the writer whose name comes first); two messages of the friend that
  say the same, read after the first; a message written first that arrives
  last; the human reads on the phone what the laptop took over.
- After a loss in a postbox: the laptop's entry `picked` is lost, the
  phone is handed the copy at the address and acknowledges, as is its due;
  the envelope is lost, the phone shows the line from the laptop's entry,
  the human reads it there, and the phone deposits its entry and no
  envelope.
- Faulty devices, each failing at a named step. About what a step owes:
  one that does nothing when the human reads, one that writes down half of
  what was read, one that does not take over what is in the inbox. About
  what is deposited: one that deposits an entry `read` of its own that is
  not on its disk (the phone that fetches it is told nothing); two
  different entries under one id in a postbox are said of the postbox, not
  of the device that fetches. About what a disk may hold (T-6): one that
  writes a second entry `read` for a line already read; one that marks a
  job as failed on a retry although its holder holds the envelope; one
  that keeps an envelope it only looked at; one that seals the second
  writing first (S-2); one that writes an entry `read` for what it takes
  over, on
  the laptop and on a phone that fetched nothing while the human read on
  the laptop; one that writes down another text than the friend wrote; one
  that marks a writing as failed without asking its holder. About what is
  shown (T-5): one that takes what was read for a place in the
  conversation; a phone that counts only what was read on itself; one that
  forgets what the sister read when it runs again; one that hides a line
  from the write of its entry until it runs again; one that shows a line
  at the later of two times; two devices that hide the person's lines and
  turn the friend's round, both in the same way; two that show the right
  lines with the same wrong features (status, act, read); devices that
  hide the friend's lines. About the inbox (T-4): one that empties it
  before the disk carries the message; one that swaps, while it is
  emptied, which entry belongs to which of two messages that say the same.
  About the postbox: one that deposits as an envelope something that is
  none.
- With the friend's clock ahead of the devices', the two holders show one
  message at two times; both devices show the line at the earlier.
- An envelope made unreadable and the same message handed out again by the
  friend's holder, readable: the phone shows the line, and nothing is
  wrong.
- An entry `got` and an entry `read` as a device takes them from its
  postbox: 20 examples, each with what is expected of it, and the device's
  reading, the run's own reading and what the device does all give that.
  A reading of more lines than an entry may name is written as several
  entries; they go through the postbox, and the phone takes each (ids of
  9 characters; a bound in bytes is the next cut's).
- 40 runs of 70 steps chosen at random: the friend writes up to four
  messages (two say the same; one is written first and given to the
  carrier last, where the run comes to it), both devices write, the human
  reads on either, breaks, restarts, losses. Every statement after every
  step, then at rest. The test fails unless the runs, taken together, met
  a break, a loss, a taking over, a reading on each device, a message both
  devices wrote an entry `got` for, and a run that ends with something
  unread.

## What this does not show

- **A device that catches up after the library's acceptance window** (180
  days): its holder refuses the envelope, and the line it shows then is
  the sister's entry alone. A full disk, the size bound, a device that is
  lost, every order within bounds: the next cut.
- **A device believes a sister's entry.** A line shown from an entry `got`
  before the device's own holder took the envelope has the sister's word
  for its text; the run sees a wrong one (T-1), the device cannot until
  its holder takes the envelope, and this bench does not compare the two
  on the device. Between the entry and the envelope there can be any
  length of time, and a loss.
- **The text lies twice**, in the holder's store and in the entry `got`,
  and `take` opens the envelopes it holds again to find which one a message
  came in. Both are this bench's, over a library whose holder keeps no
  conversation; in the library the conversation belongs to the holder's
  state.
- **Whether the sister's word is enough to show a line.** The phone shows
  the friend's text from the laptop's entry `got` before its own holder
  checked the envelope. The run can see a contradiction; the phone can
  only trust the laptop then. Whether that trust is enough for showing
  has to be decided before this goes into the library.
- **What the other steps owe.** For `read` and `take` the run asks what
  the step had to do; for the steps of the cuts before it asks only that
  what was done had its ground, and that everything is there at rest. A
  device that leaves out a pick-up or a sealing and makes up for it later
  passes. The next cut needs a rule that says, step by step, what is owed,
  to run every order within bounds.
- **The run's reckoning of a conversation is this bench's rule**, as the
  device's is: both are written from the page, apart from each other, and
  a rule that is wrong on the page is wrong in both.
- **A device that goes round its holder.** The run stands at the holder's
  entries the device is given; a device that makes a holder of its own
  over the store is not what is tested.
- **More than one contact**, a conversation's name, replies to a line,
  deleting, the order of lines beyond time and message id.
- Signatures: the log is unsigned.
