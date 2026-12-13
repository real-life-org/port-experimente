# What a friend sends, kept on both devices

Status: a test bench, not a specification. A device written for this bench
(`custody.ts`) runs over the published library
(`@real-life/trust-protocol` 0.42.0) and a stand-in for the carrier; runs
written by hand, faulty devices and runs chosen at random check it
(`custody-run.ts`, `tests/own-devices-custody.test.ts`). Nothing here is in
the library or in an application. The rules are this bench's rules over
the library as it is, not a contract for it; the entries are helpers and
can be replaced.

It follows [what the library does with a message the person
writes](WRITTEN.md) and [what the mediator keeps for a device that is
off](https://github.com/real-life-org/trust-protocol/blob/main/binding/README.md).
The next cuts add what the person writes and the conversation.

## What it is for

A person has a phone and a laptop. The laptop follows: it reads and
answers messages, and everything else stays on the phone. A friend sends
something to the person's address, and the carrier gives it out once.
Whichever device picks it up, both have to end up holding it, the phone has
to be the one that acts on what is no message, the friend has to get its
acknowledgement, and none of that may depend on a process not ending in
the wrong moment or on the carrier keeping what was deposited.

## Who does what

The phone (T) is the main device, the laptop (L) follows: a holder over
the same seed and a copy of the phone's store. B is a friend with one
device.

The **carrier** here keeps, at the person's address, a copy of every
deposit and hands it to every device that asks until one releases it. Per
device it keeps a postbox, once that device opened it: at most 49 items.
What is deposited beyond that, or for a device that never opened, is gone,
and the depositor is told nothing. That is what was measured at the
mediator; a rule may not rest on "deposited".

A **device** is its holder's store and a disk of its own, and nothing
else: every step reads the disk anew, and a device that runs again is a new
holder over the same store with the same disk. Its steps, each with at
most one write to the disk (in `process` the library writes its store
first; the break between the two is one of the runs):

| Step | Effect |
|---|---|
| `pick` | every envelope at the person's address that no entry of its log names is written to the disk: the bytes and an entry `picked` |
| `release` | the copies whose envelope the disk holds, with an entry, are released at the carrier |
| `process` | one held envelope is opened below the holder to read its kind; if the device's role allows the kind, its library takes it; what came of it is written to the disk |
| `resume` | the holder resumes; what it hands out goes the same way out as after `process` |
| `post` | its own entries and the envelopes it picked up are deposited for the sister, unless she said she holds them; and what it holds of hers, where it owes that word |
| `fetch` | what lies in its postbox is written to the disk |
| `drop` | what the disk has is dropped from the postbox |

An entry `picked` says who picked an envelope up, and names it by a hash
over its four fields. It says nothing of what a library made of it: that
is each device's own and does not travel. The envelope travels apart from
the entry, unchanged.

## What holds

Judged by the run, never from what a device says of itself: a release and
a drop at the moment the carrier is told, from the device's disk as it
then is; a call of a library at the holder's own entry, where the run
stands between device and holder; what reaches the friend by opening it
with the friend's keys.

C-1. **Written before released.** A device releases a copy at the person's
address only when its disk holds the envelope and an entry for it.

C-2. **Written before dropped; deposited for the sister.** A device drops
from its postbox only what its disk has, and deposits in the sister's
postbox, never in its own.

C-3. **A following device's library takes messages and acknowledgements
only.** What else the laptop picks up it keeps and hands on, also what it
cannot open. The kind is read by opening the envelope below the holder
(`receiveByAgreement`), which writes nothing. The phone's library is given
every envelope.

C-4. **Who acknowledges.** An acknowledgement that reaches the friend is
from a device that picked the document up at the person's address itself;
or from the main device, for a document the following device picked up and
only kept. The run opens everything that reaches the friend with the
friend's keys: whether it is an acknowledgement and which document it
names is read there, not from what the device called it. Two devices that
both picked a copy up before either released it both acknowledge.

C-5. **At rest both hold everything.** When nothing breaks or is lost any
more and every step was taken until none changes anything: every document
the friend offered is on both disks with an entry, each device made
something of it, the phone's library took it, the carrier holds nothing,
and neither device deposits anything more.

C-6. **At rest the friend holds every document as delivered**, where the
device that owes the acknowledgement passes it on within seven days of
taking the document. The holder hands an acknowledgement out for seven
days and no longer; a laptop that took a message, ran again before the
acknowledgement was passed on and resumes on the eighth day never
acknowledges (a test pins that).

The rule behind C-4 stands at one place, the device's way out to the
friend, and is asked there for everything the holder hands out, also when
it resumes: the holder hands a held-back acknowledgement out again for
seven days. An acknowledgement of whose envelope the disk knows nothing is
held back. After a break between the library's taking and the disk's
record that is the case until the device makes up for it (the library
answers that it knows the envelope and hands the acknowledgement out
again).

Depositing is repeated under a stable name until the sister says she holds
the thing; it takes effect once. So a postbox that loses an item, keeps
nothing, or is never emptied changes when the sister has it, not whether.

## How it was checked

- Nine runs written by hand, each with what has to cross at every step (at
  the carrier, at a holder, at a device's way out, at the friend); after
  each, the run is brought to rest and C-5 and C-6 asked. Among them: the
  laptop picks up a message; the laptop picks up what is no message; the
  phone picks up; a break after the library took and before the disk says
  so; a restart between picking up and releasing; the postbox loses the
  entry; it loses the envelope; both pick up before either releases; the
  friend offers again after the release.
- Ten faulty devices, each of which has to fail at a named step: one that
  releases before it wrote, one that holds the envelope before and after
  the release and not at it, one that drops before it wrote, a following
  device whose library takes anything, one that gives its holder what it
  keeps and notes nothing, one that acknowledges whatever its library
  took, one that decides about an acknowledgement at `process` and not
  when its holder resumes, one that files an acknowledgement under another
  envelope, one that gives the friend an acknowledgement it does not owe
  under another name, one that deposits in its own postbox. Three of them
  are also caught without a trace, by C-4 alone, at the step where the
  friend takes the acknowledgement.
- 40 runs of 45 steps chosen at random (`OWN_DEVICES_RUNS` sets another
  number): three documents, offered also a second time, steps of both
  devices in any order, breaks, restarts, losses. C-1 to C-4 after every
  step, then C-5 and C-6. The test fails unless the runs met a break, a
  loss, a held-back acknowledgement, an envelope the library already knew,
  something kept on the laptop, a copy picked up by both and an item
  fetched twice.
- What a device takes from its postbox: an entry that names another writer
  than the sister, an envelope under another hash and things that are
  neither change nothing.

## What this does not show

- **What the person writes**, the friend's acknowledgement for it, and the
  conversation on both devices: the next cuts.
- **A device that is lost.** A laptop that picked up, released and is gone
  before it deposited has the only copy. Where a copy still lies when a
  device goes is not counted here.
- **The holder of a following device still acts inside.** It resumes over
  the phone's copied store and believes it sent what this bench holds
  back. A role that works before a duty is prepared has to be in the
  library.
- **Acknowledgements from before the laptop was copied.** The bench starts
  eight days after the two met, so none is handed out any more; a phone
  that owes one at the moment of pairing is not run.
- **A full disk**, a document at the size bound, a device that catches up
  after 180 days, every order of steps within bounds: a later cut.
- **Signatures, sealing, who may write an entry.** The log here is
  unsigned and unsealed; a device believes an entry that names its sister
  as writer.
- A real carrier, groups, more than two devices, a friend with two
  devices.
