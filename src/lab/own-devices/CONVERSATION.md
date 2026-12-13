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

The conversation a device shows is judged against what the run knows that
device was handed: what its own holder took and showed in its inbox, what
it had its holder take out, what it fetched of the sister's entries, what
the person wrote on it. Never against the other device's conversation:
two devices that are wrong in the same way do not make each other right.

T-1. **The friend's lines are what the device was handed of the friend's.**
A line of the friend's is a message the friend wrote, with its text, from
that contact, under its message id, once on a device; this device's holder
took it, or the device fetched the sister's entry `got` for it; and it
stands at a time the device was given for it (by its holder's inbox, or by
such an entry). What a device had its holder take out of the inbox, and
what it fetched an entry `got` for, it shows.

T-2. **Read is what the human saw.** A line of the friend's shows as read
on a device only if the human read the conversation, on either device,
while that line stood there. What the human read on a device stays read
there; so does what the device fetched the sister's entry `read` for, also
after it ran again.

T-3. **At rest both devices show one conversation.** The same lines in the
same order, each read or unread on both, every message the friend's side
gave to the carrier once (by whichever step; the run notes the offer at
the carrier); and no holder's inbox holds anything. What was written on a
device and has no message id (not sealed, or given up before it was) is
that device's alone.

T-4. **On the disk before out of the inbox.** For every message a device
has its holder take out of the inbox, its disk carries at that moment an
entry `got` with that message's id, digest, contact and text, and under
the name that entry gives, the envelope whose document has that digest.

T-5. **The person's lines, and the order.** The person's lines in the
conversation are those the device shows of what the person wrote
(SENDING.md judges them there), each at the time the person wrote; a
device shows the sister's writing once it fetched her entry `sent`. What
has a message id stands in the order of its time, then of its message id;
what has none stands last.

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
- Ten faulty devices. Failing at a named step: one that empties the inbox
  before the disk carries the message; one that swaps, while the inbox is
  emptied, which entry belongs to which of two messages that say the same;
  one that counts as read whatever it takes over; one that takes what was
  read for a place in the conversation; one that writes down another text
  than the friend wrote; a phone that counts only what was read on itself;
  one that forgets what the sister read when it runs again; two devices
  that hide the person's lines and turn the friend's round, both in the
  same way; devices that hide the friend's lines; one that deposits as an
  envelope something that is none.
- An entry `got` and an entry `read` as a device takes them from its
  postbox: 20 examples, each with what is expected of it, and the device's
  reading, the run's own reading and what the device does all give that.
  A reading of more lines than an entry may name is written as several
  entries, each of which the sister takes.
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
- **What the run knows of a conversation is what the device was handed**,
  not what an application would have to show: a status is judged by the
  statements of SENDING.md, and nothing here says how fast a line has to
  appear after its entry is on the disk.
- **A device that goes round its holder.** The run stands at the holder's
  entries the device is given; a device that makes a holder of its own
  over the store is not what is tested.
- **More than one contact**, a conversation's name, replies to a line,
  deleting, the order of lines beyond time and message id.
- Signatures: the log is unsigned.
