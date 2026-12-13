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
| `read` | the human reads the conversation here: an entry `read` names the message ids of the friend's lines that stood there unread |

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

Both kinds of entry travel by the rules of CUSTODY.md. A phone that gets
the laptop's entries shows the friend's line from the entry `got`, with
the laptop's word for its text, before its own holder took the envelope;
the envelope lies on its disk, and its holder takes it afterwards.

## What holds

The statements of CUSTODY.md and SENDING.md hold on. Added, judged by the
run from its own record: what the friend wrote is noted when the friend
writes (the message id and the text; a message is known by its message
id, two may say the same); what a holder is told to take out of its inbox
is noted at the holder's own entry (`takeMessages`), with the disk as it
is at that moment; that the human reads is noted by the run when the step
is taken, with the lines the device showed then.

T-1. **A line of the friend's is a message the friend wrote.** With its
text, from that contact, under its message id, once on a device; and one
that a holder of the person took (this device's, or the sister's).

T-2. **Read is what the human saw.** A line of the friend's shows as read
on a device only if the human read the conversation, on either device,
while that line stood there. What the human read on a device stays read
on that device.

T-3. **At rest both devices show one conversation.** The same lines in the
same order, each read or unread on both, every message the friend gave to
the carrier once; and no holder's inbox holds anything. What was written
on a device and has no message id (not sealed, or given up before it was)
is that device's alone.

T-4. **On the disk before out of the inbox.** What a device has its holder
take out of the inbox, its disk carries as an entry `got` at that moment.

## How it was checked

- The whole exchange as one run written by hand, 22 steps with what has to
  cross at each, then brought to rest; what each device shows on the way;
  that the friend holds the laptop's message once, that one document was
  sealed for it, and that every acknowledgement for the answer left the
  laptop, which had picked it up.
- Six more runs by hand: the phone picks up, takes over and the human
  reads there; a break after the disk carries the message and before the
  inbox is emptied; both devices take a message over before either has the
  other's entry; two messages of the friend that say the same, read after
  the first; a message written first that arrives last; the human reads
  on the phone what the laptop took over.
- Five faulty devices. Failing at a named step: one that empties the inbox
  before the disk carries the message; one that counts as read whatever it
  takes over; one that takes what was read for a place in the
  conversation; one that writes down another text than the friend wrote.
  Failing at rest: a phone that counts only what was read on itself.
- An entry `got` and an entry `read` as a device takes them from its
  postbox: the device's reading and the run's own give one answer for each
  of 19 examples.
- 40 runs of 70 steps chosen at random: the friend writes four messages
  (two say the same, one arrives late), both devices write, the human
  reads on either, breaks, restarts, losses. Every statement after every
  step, then at rest. The test fails unless the runs met a break, a loss,
  a taking over, a reading on each device, a message both devices wrote an
  entry `got` for, and a run that ends with something unread.

## What this does not show

- **A device that catches up after the library's acceptance window** (180
  days): its holder refuses the envelope, and the line it shows then is
  the sister's entry alone. A full disk, the size bound, a device that is
  lost, every order within bounds: the next cut.
- **A device believes a sister's entry.** A line shown from an entry `got`
  before the device's own holder took the envelope has the sister's word
  for its text; the run sees a wrong one (T-1), the device cannot until
  its holder takes the envelope, and this bench does not compare the two
  on the device.
- **A device that goes round its holder.** The run stands at the holder's
  entries the device is given; a device that makes a holder of its own
  over the store is not what is tested.
- **More than one contact**, a conversation's name, replies to a line,
  deleting, the order of lines beyond time and message id.
- Signatures: the log is unsigned.
