# A refused write, and 181 days

Status: a test bench, not a specification. It adds two disturbances to the
run of [what a friend sends](CUSTODY.md), [what the person
writes](SENDING.md) and [one conversation on both
devices](CONVERSATION.md) (`custody.ts`, `custody-run.ts`); its tests are
`tests/own-devices-edges.test.ts`. Over the published library
(`@real-life/trust-protocol` 0.42.0). Nothing here is in the library or in
an application; the rules are this bench's and no contract for the
library.

The last section is the result of the whole bench for the message case
between two devices of one person.

## What is added to the run

| Step | Effect |
|---|---|
| `X.<step>~full` | the disk of device X refuses the next write: the disk is as it was, and the device is told by an error. The run notes `X: the disk refuses the write`, or `X: no write was tried` where the step wrote nothing |
| `time:181d` | 181 days pass (the step takes no fewer). The carrier lets go of everything at the person's address and in both postboxes, each thing noted as it goes (`expire d1=m1`, `T's box expires L.1`); the holders' windows close |
| `B.resume` | (as before) the friend's holder resumes; after the time passed it gives up what was never acknowledged |

The device is unchanged. It keeps nothing in memory between two steps, so
a write that is refused ends the step, and what the step did until then is
all that happened.

The run reads a device's disk from its own copy, taken at the disk at
every write, and never through the device. Where a disk refuses a write,
the run takes back what it noted the device was handed in that step: the
device holds none of it, and writes down later only what it is handed
again.

## A refused write

Every step writes to its disk at most once. What a step did before its
write, where the write is refused:

| Step | Before the write | After the refusal |
|---|---|---|
| `write` | nothing | the text is not kept; the step ends with the error, and the person has to be told |
| `send` | the holder sealed the message under the act | nothing left the device in that step, the job waits; the next `send` has the same document under the same act and gives it. On the phone the holder's own repetition can go out at a `resume` in between: the envelope then leaves twice, the friend takes it once, and one line shows |
| `pick` | the carrier handed copies over | nothing is released (a release asks the disk); the copies lie at the address. The device did not pick them up: where it gets an envelope from its sister afterwards, the acknowledgement is not its to give |
| `process` | the holder took or refused the envelope, or the device kept it from the holder | nothing is written down of that and nothing left; the next `process` does the same again. Where the holder took the envelope it answers `duplicate-known` then, and an acknowledgement the device owes leaves then |
| `take` | nothing | the holder's inbox is as it was |
| `record` | nothing | the message stays "sent" |
| `read` | the human looked | the lines stay unread |
| `fetch` | the carrier showed the items | nothing is dropped (a drop asks the disk); the items lie in the postbox. The device knows nothing of an entry it was shown: an envelope it picks up afterwards it picked up itself |
| `post`, a word owed | the word is deposited | the disk still says the word is owed and nothing else was deposited; the next `post` deposits the word again and the rest |
| `drop`, a word newly owed | the carrier showed the items | nothing is dropped; the next `drop` writes down that the word is owed, and drops |

`release`, `restart`, `resume` and `deliver` write nothing to the disk.

**E-1.** After a refused write the device's disk is as it was, no
statement of the three pages is broken, the same step taken again does
what it owed, and the run comes to the same rest as without the refusal.

Breaks E-1: a device that goes on after the refusal with what it believes
it wrote. The run objects where such a device shows, releases or has
taken out of the inbox what its disk does not carry (T-5, C-1, T-4, T-1,
T-2). At `process` the run objects to nothing: the envelope is on the disk
before the holder is asked, and an acknowledgement that leaves before the
disk says "taken" is the one the next `process` would give.

## 181 days

The library's holder refuses an envelope it is given 181 days after it
was made (`stale-issuance`), gives a message of its own up when no
acknowledgement came, and hands out no acknowledgement it owed from
before. The carrier stands for a mediator that keeps seven days.

Six runs, each to rest:

| Run | At rest |
|---|---|
| The whole exchange up to the laptop's deposit for the phone, which took no step; then the time passes | the nine items in the phone's postbox are gone. The laptop deposits them again, because the phone never said it holds them. The phone's holder refuses the friend's message as too old; the phone shows the laptop's line as delivered and the friend's line as read, from the laptop's entries. The friend had the acknowledgement before |
| The laptop's acknowledgement was lost with its process; then the time passes | the laptop's holder hands no acknowledgement out any more. The friend's holder shows the message as failed. Both devices show it, read. Nobody holds it as delivered |
| A message lies at the person's address and no device comes | it is gone. No device holds or shows it, no holder was given it, the friend's holder shows it as failed |
| The same, and the friend offers the envelope again | both devices pick it up and hold it, both holders refuse it, no device shows it |
| The laptop picked a message up and deposited it; the phone's holder took it in time, and the phone held its acknowledgement back; the laptop's holder is given it after the time passed | the laptop's holder refuses it; both devices show it, from the phone's entry; the friend's holder shows it as failed |
| The laptop picked a message up and gave it to no holder before the time passed | both disks hold the envelope, both holders refuse it, no device shows it, the friend's holder shows it as failed |

What is asked at rest, by device and by envelope:

- C-5 asks, as before, that both disks hold every envelope; not one the
  carrier let go before a disk held it and that was not offered again
  (C-10). It does not ask a device's holder to have taken an envelope that
  it was given after the run moved the clock and refused as too old.
- C-6 does not ask the friend to hold as delivered what its holder gave
  up after the run moved the clock, where an acknowledgement for it left a
  device, or where the holder of no device that may acknowledge it took
  it (for a message: a device that picked it up). A device that may
  acknowledge, whose holder took the message, and that let no
  acknowledgement out is not excused (a test runs one).
- T-3 asks that a message is in no conversation where no holder took it
  and the holder of each device was given it after the run moved the clock
  and refused it as too old; any other message of the friend's shows once
  on both devices, as before.
- **C-10.** What the carrier let go before a disk held it, and what was
  not offered again, is nobody's: no device holds or shows it, no holder
  was given it, and the friend does not hold it as delivered. Breaks C-10:
  a device that kept in memory an envelope its disk refused and writes it
  down after the carrier let the envelope go. (Such a write is objected
  to when it happens, T-6, whether or not the envelope is offered again:
  the device was not handed what it writes.)
- C-8 asks, of a word a device deposits, that the sister's entries it
  says it holds stand on its disk at that moment, and no longer only that
  it was seen to fetch them. Breaks it: the device that goes on from
  memory, saying it holds an entry it was shown at a `fetch` whose write
  its disk refused.
- T-6 asks, of an envelope a device writes to its disk, that the device
  was handed it and still has it from that handing: picked up, fetched,
  or handed out by its holder at a sealing. That its holder sealed it in
  a step whose write the disk refused is no ground; the next `send` hands
  it out again. Breaks it: the device that goes on from memory, writing
  the sealed envelope down at a later `fetch`.
- **C-11.** A device gives its holder only an envelope its disk holds,
  with an entry. Asked at the holder, when the envelope is given. Breaks
  C-11: the same device, giving its holder the envelope it kept in memory;
  also where it breaks off before it writes anything.

What a holder held as delivered, and what lay in the friend's inbox, is
noted by the run after every step, and counts once the run moved the
clock on after it was noted: a holder forgets a document after its
lifetime, and the run's statements about a delivery do not. Otherwise the
holders are asked as they stand (two tests take the message out of the
friend's inbox after the exchange, without a jump and with one before the
message was written, and S-4 says so).

## How it was checked

`tests/own-devices-edges.test.ts`, 24 tests:

- the whole exchange of [CONVERSATION.md](CONVERSATION.md), 23 steps, once
  for each of its 21 device steps with that step's write refused: the disk
  is compared before and after, every statement is asked after every
  step, the step is taken again, the exchange is finished and brought to
  rest, and both devices show what they show without the refusal. Eleven
  of the steps tried a write; a step never wrote twice;
- what the person sees after a refused `write`, `record` and `read`; a
  refused write in `send` and in `process`, with what left the device;
  `post` with a word owed, and `drop` with a word newly owed; on the
  phone, a `send` refused and the holder's repetition going out before the
  next; a `fetch` refused and the envelope picked up afterwards; a `pick`
  refused and the envelope got from the sister afterwards, with a phone
  that acknowledges it all the same (C-4 objects);
- the same exchange with a device that goes on from memory, once for each
  of the eleven steps: where the run objects first, and that it objects to
  nothing at the four `process` steps; and the run that breaks C-10;
- the six runs with 181 days; a device that lets no acknowledgement out
  (C-6 objects after the time passed); the device that goes on from
  memory, with the envelope offered again before and after it writes,
  and breaking off between its holder and its disk (C-11);
  and S-4 without a jump and with a jump before the message.

The five test files of the three pages run over the changed run. Two
expectations in `own-devices-custody.test.ts` name C-11 in addition (the
faulty devices there give their holder an envelope their disk does not
hold), and one in `own-devices-bounds.test.ts` names both halves of C-8
(the faulty phone there took the entry off its disk).

## What this does not show

- **The holder's own store is never refused.** Only the device's disk
  beside it is. What the library does when its store cannot be written is
  the library's and was not run.
- **A refusal is one write.** A disk that stays full for many steps, or
  that takes part of a write, is not run.
- **Telling the person.** That a text was not kept reaches the caller as
  an error; what an application shows then is not here.
- **The window itself.** The runs jump 181 days at once; where between
  eight days and 181 a holder begins to refuse was not measured here (the
  library says 180 days).
- **A device that gave an acknowledgement out once and never again.**
  After the time passed C-6 is content when one acknowledgement for the
  message left a device; whether the device handed it out again each time
  it was due is not asked.
- **A device that is slow.** A device that picked a message up and gives
  it to its holder only after the time passed owes nothing here; that it
  could have given it in time is not asked.
- **When a holder refused.** The run notes that a refusal came after the
  clock was moved, not how old the envelope was at that moment.
- **The friend after the time.** Its holder shows a message as failed
  that the person has read. Nothing tells the friend, and nothing in this
  bench repairs it.
- Every order of steps within bounds, a count of what a loss costs, and a
  rule that says step by step what is owed: after the step into the
  library.

## Result: the message case between two devices of one person

The question was whether one conversation with a friend can be kept on two
devices of one person, over the library as it is and a carrier that hands
every envelope out once, with one postbox per device at the carrier for
what the devices hand each other.

**It can, under these conditions, each run here:**

1. A device writes an envelope and its entry to its disk before it
   releases the envelope at the carrier, and deposits both for the sister
   until the sister says she holds them
   ([CUSTODY.md](CUSTODY.md)).
2. The sister fetches again and again, and says what she holds in a word
   of fixed size (how far her entries of the other reach, and how far
   their envelopes). A word lost, an item lost, a postbox emptied by time:
   further rounds make up for it, once her word comes back (CUSTODY.md,
   "Sizes"; this page).
3. A message the person writes is on the disk before the holder is
   asked, and is sealed under one act however often the step is taken;
   the other device shows it from the writer's entry and never sends it
   ([SENDING.md](SENDING.md)).
4. An acknowledgement leaves the device that picked the envelope up at
   the person's address, and no other.
5. The conversation is shown from the disk alone, a line per message id,
   read where an entry of either device says so
   ([CONVERSATION.md](CONVERSATION.md)).
6. Every item a device deposits fits the carrier's bound at any length of
   history; a text is at most 4096 characters, an entry `read` names at
   most 500 lines and is cut by its size.

**The postbox per device carries the handover.** It needs no more from the
carrier than the mediator was measured to give
(trust-protocol `binding/README.md`): 49 documents per sender, seven days,
an envelope of up to 87 557 bytes, silence about what it lets fall. The
conditions are the two above, and those of [CUSTODY.md](CUSTODY.md): the
writer keeps its copy and deposits it until the sister said she holds it;
the sister fetches again; after finitely many losses her word comes back;
and a device deposits its word before its own entries, so that two full
postboxes cannot keep each other from ever hearing. Before an envelope is
released at the person's address both devices can pick it up, and both
then acknowledge it; the friend takes the second as known.

**What the library has to bring, found here:**

- A message the person wrote after the store was copied exists in the
  writer's holder alone. The other device's holder does not know it and
  refuses the friend's acknowledgement for it
  ([WRITTEN.md](WRITTEN.md)). The bench carries the
  line in an entry of its own; in the library the second holder has to
  learn of the act.
- A holder hands an acknowledgement out when it takes the message, and
  again when it resumes and the acknowledgement is due, for seven days. It
  is in no store the device controls: lost with the process and not
  resumed in time, it never reaches the friend, whose holder then shows a
  read message as failed (this page).
- The holder of a following device acts as if it were the only one: it
  hands out acknowledgements and messages from the copied store, and the
  bench holds them back at the device's way out. A role that does not
  act has to be in the library (CUSTODY.md).
- The text of a received message lies twice, in the holder's store and
  in the bench's entry; the holder keeps no conversation
  (CONVERSATION.md).
- An envelope given to a holder too late is refused. Where no holder took
  it in time it shows nowhere, though both devices hold it; where the
  sister's holder took it in time, the device shows it from her entry
  (this page).

**Open, to be decided before the library step:** whether the sister's
entry is enough for a device to show a received line before its own
holder took the envelope. After 181 days it is the only ground the phone
has (this page, first run).

**Not shown by the bench as a whole:** a real mediator in the loop (its
bounds were measured apart); a device that is lost with the only copy;
more than two devices, a friend with two devices, groups; signatures on
the entries; every order of steps within bounds.
