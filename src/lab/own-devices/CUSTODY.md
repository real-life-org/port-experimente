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
[What the person writes](SENDING.md) and [the conversation on both
devices](CONVERSATION.md) are the next cuts, on the same device and run.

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
device it keeps a postbox, once that device opened it: at most 49 items,
an envelope of at most 87 557 bytes, any other item of at most 65 536.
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
| `post` | first, where it owes that word, what it holds of the sister's; then its own entries, each followed by the envelope it names, unless she said she holds them |
| `fetch` | what lies in its postbox is written to the disk |
| `drop` | what the disk has is dropped from the postbox |

An entry `picked` says who picked an envelope up, and names it by a hash
over its four fields. It says nothing of what a library made of it: that
is each device's own and does not travel. The envelope travels apart from
the entry, unchanged.

## What holds

The run keeps a record of its own and judges from it. What a device's disk
says of the device (who picked up, what its library took, what the sister
holds) is the device's word and decides nothing:

- who was handed which envelope at the person's address is noted at the
  carrier when it happens. A device that is handed one before the run saw
  it fetch the sister's entry for it picked it up. Looking at the address
  to release, and looking into the postbox to drop, hand nothing over: the
  carrier has an entry of its own for each;
- what a device fetched from its postbox is noted there, item by item;
- a release and a drop are judged at the carrier when they happen, on the
  thing released or dropped and on the bytes the disk holds at that
  moment (bytes under a hash count only if they give that hash);
- what a holder is given is noted at the holder's own entry, where the
  run stands between device and holder, with the holder's answer;
- every write to a device's disk is noted at the disk when it happens,
  with the disk before and after ([one conversation on both
  devices](CONVERSATION.md) judges every entry written by its ground);
- a device has one way out to the friend: an entry it is given when it is
  made, and no list of its own to send from. What it hands over there is
  one observation: the device, a copy of the thing made at that moment,
  and how far the run's records of pick-ups and of sealings stood. The copy is what the friend is handed and what
  the run opens with the friend's keys: its kind,
  and for an acknowledgement the document its `payload.ref` is the digest
  of. It is judged with that step, not when, or whether, it arrives, and
  by what stood when it was put there: a pick-up that follows, also later
  in the same step, gives no right to an acknowledgement put on its way
  before.

C-1. **Written before released.** A device releases a copy at the person's
address only when its disk holds the envelope and an entry for it.

C-2. **Written before dropped; deposited for the sister.** A device drops
from its postbox only what its disk has (an entry as it was deposited, an
envelope under its hash, a word of the sister it has taken in), and
deposits in the sister's postbox and no other. What it cannot take at
all (an entry of another writer, bytes under another hash, anything else)
it may drop.

C-8. **A device says it holds only what it holds.** The word it deposits
for the sister has a fixed size: up to which place it holds her entries
without a gap, and up to which place it holds the envelope of every one of
them that brings an envelope. The first only as far as the run saw it
fetch them and its disk carries them at that moment; the second only
where its disk holds those envelopes under their own hash.

C-9. **Nothing is deposited that is too large to travel.** The carrier
lets such an item fall and says nothing.

C-3. **A following device's library takes messages and acknowledgements
only.** What else the laptop picks up it keeps and hands on, also what it
cannot open. The kind is read by opening the envelope below the holder
(`receiveByAgreement`), which writes nothing. The phone's library is given
every envelope.

C-4. **Who acknowledges.** An acknowledgement for a message that a device
puts on its way to the friend is from a device that picked the message up
at the person's address itself. An acknowledgement for any other document is from the main
device and no other, whichever device picked it up: a following device
only keeps such a document. The run opens everything that reaches the friend with the
friend's keys: whether it is an acknowledgement and which document it
refers to is read there, not from what the device called it. Where both
devices are handed a copy of a message before it is released, both may
acknowledge and at least one does: both, where neither knew the other's
entry; the one that picked up first alone, where the other had taken its
entry already.

C-5. **At rest both hold everything.** When nothing breaks or is lost any
more and every step was taken until none changes anything: every envelope
the friend offered is on both disks with an entry, the phone's holder took
it (an envelope that does not open it was given, and refused), the
laptop's holder took it where it is a message, the carrier holds nothing,
and in the last round nothing crossed at the carrier. Asking for C-5
changes nothing.

C-7. **What a disk says its library took, the holder took.** (The disk is
the device's word; the holder's taking is the run's note.)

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
the thing; it takes effect once. So a postbox that loses items changes
when the sister has a thing, not whether, provided that after finitely
many losses the sister fetches again and her word comes back. The devices
must not cause the losses themselves: a postbox keeps 49 items, and a
device that deposited its own entries before its word for the sister would,
with 49 envelopes to hand on at each side, fill her postbox for ever and
never hear that anything arrived (a test runs both orders).

## Sizes

Measured on the mediator's leg between two devices: an envelope of up to
87 557 bytes is carried, a larger one is dropped by the receiving side and
the sender is not told. The carrier here does the same, also at the
person's address: that an envelope a device picks up fits through the
carrier is this bench's assumption about what comes in, kept by the
stand-in. What a device deposits:

- **An envelope**, as an item of its own, unchanged, as large as it came.
  An entry never carries an envelope. Measured in a run through a real
  holder: the envelope of a text of 4096 characters, each written as six
  bytes, is 33 634 bytes.
- **An entry.** Every name in an entry (an act, a contact, a digest, a
  message id, an envelope's hash) is at most 64 characters, a text at most
  4096 code points, the lines an entry `read` names at most 500, a place
  at most the largest whole number a device counts to. A device and the
  run read no entry beyond that. Built by hand at those bounds with names
  of plain characters, the largest entry of each kind is, as an item:
  `read` 33 639 bytes, `sent` 25 098, `got` 25 024, `delivered` 202,
  `picked` 185. A character may be several bytes: with names of the
  heaviest characters an entry with one text still fits, and an entry
  `read` of 500 lines does not (93 594 bytes with ids of 64 characters of
  three bytes). So a device closes an entry `read` when the next id would
  make it too large, as it does at 500, and writes another.
- **The word of what it holds of the sister's**: two numbers. 52 bytes
  when both are 0, 56 at 300, 58 at 1000, 82 at the largest number there
  is: it grows with their digits and with nothing else. It was a list of
  every envelope held first. With the hashes of this bench such a list
  grows by 24 bytes an envelope and names 2728 envelopes at most before it
  is too large to travel; from then on the sister would never again have
  heard that anything arrived, and both would have deposited for ever. The
  price of the two numbers: an envelope that arrived before its entry is
  deposited once more when the entry is.

A device that drops from its postbox an entry or an envelope it holds
already owes the sister its word for it. Without that a word lost once
was lost for good wherever the device dropped before it fetched.

(`tests/own-devices-bounds.test.ts`: the carrier's bounds to the byte, at
the postbox and at the person's address; the word's size while 300
envelopes cross; the largest entry of each kind, and one field longer;
the longest text the whole way; a word lost once; a device that says it
holds an envelope it does not, with its entry and without; a word that
says the largest number there is; an entry `read` cut by its size; the
bound on the first way, at both sizes; a device that deposits what is too
large.)

## How it was checked

- Eleven runs written by hand, each with what has to cross at every step (at
  the carrier, at a holder, at a device's way out, at the friend); after
  each, the run is brought to rest and C-5 and C-6 asked. Among them: the
  laptop picks up a message; the laptop picks up what is no message; the
  phone picks up; a break after the library took and before the disk says
  so; a restart between picking up and releasing; the postbox loses the
  entry; it loses the envelope; both pick up before either releases; both
  are handed the copy, the phone after it took the laptop's entry; an
  envelope that does not open; the friend offers again after the release.
- Fifteen faulty devices, each of which has to fail at a named step.
  About custody: one that releases before it wrote; one that holds the
  envelope before and after the release and not at it; one that drops
  before it wrote; one that drops the sister's word without taking it in;
  one that deposits in its own postbox; one that deposits a copy in a
  third; one that says it holds more of the sister's than it was handed.
  About the library: a following device whose library takes anything; one
  that gives its holder what it keeps and notes nothing; one that writes
  that its library took an envelope the holder was never given. About
  acknowledgements: one that acknowledges whatever its library took; one
  that decides at `process` and not when its holder resumes; one that
  files an acknowledgement under another envelope; one that gives the
  friend an acknowledgement it does not owe under another name; one that
  writes an entry of its own for what the sister picked up. Five runs are
  caught without a trace, by C-4 alone, at the step where the friend takes
  the acknowledgement; among them a phone that only looked at the address
  before the laptop picked up.
- Coming to rest: an acknowledgement handed out five times and never
  passed on falls due later and later; the run moves the clock on until it
  is due and does not take a quiet round for the end. Two devices with 49
  envelopes each to hand on end up holding all 98.
- 40 runs of 45 steps chosen at random (`OWN_DEVICES_RUNS` sets another
  number): three documents and an envelope that does not open, offered
  also a second time, steps of both
  devices in any order, breaks, restarts, losses. C-1 to C-4, C-7 and C-8
  after every step, then C-5 and C-6. The test fails unless the runs met a break, a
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
- **Every order of steps within bounds.** (A disk that refuses a write and
  a device that catches up after 181 days: [EDGES.md](EDGES.md).)
- **Signatures, sealing, who may write an entry.** The log here is
  unsigned and unsealed; a device believes an entry that names its sister
  as writer.
- A real carrier, groups, more than two devices, a friend with two
  devices.
