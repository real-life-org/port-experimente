# A second device, paired by a code

Status: a test bench, not a specification, and its first part: the
hand-over by itself (`pairing.ts`, `tests/own-devices-pairing-handover.test.ts`).
The rule with its runs against the library, and the enumeration, are the
next parts. Nothing here is in the library or in an application.

It belongs to the bench of [one message](MESSAGES.md) and [one
login](LOGINS.md) on two devices. What the device that comes of it gives
out by itself is measured in [a second holder over the same
seed](SECOND-HOLDER.md).

## What it is for

A person has a phone with their identity and adds a laptop. Afterwards the
laptop is that identity's too. The person types no words.

## What is decided

Anton, 11 December 2026:

- **The code alone.** The phone hands everything over, the seed included,
  after it was freshly unlocked. No words on the new device.
- **The new device shows the code, the phone scans it.**
- **The phone releases, with a value to compare**, before anything leaves
  it: both devices show one short value, and the human releases on the
  phone.
- **The new device asks** ("You are now connected as … Right?") before it
  does anything.
- **After a break** the phone shows the attempt with where it stands; a new
  start is a new code.
- Pairing with nothing but the words is not part of this stage. A device
  on which the words were typed asks whether there is another device, and
  if so is paired by a code like any other.

## The hand-over

| Step | Who | What stands afterwards |
|---|---|---|
| show | new device | a code: the id of the attempt, a key drawn for this hand-over, a key for the device, the end of its time (two minutes). Nothing secret |
| scan | phone | the attempt as read, with a number the phone drew |
| greet, hear | phone, new device | the new device shows the value for that number; the phone shows the same |
| release | phone | the human compared the two values: released |
| admit | phone | the device stands as admitted (the entry in the log of the person's devices comes before) |
| pack | phone | the one package of the attempt: everything, read once, sealed to the key in the code |
| send | phone | on its way; again as often as asked |
| take | new device | the whole package and the end of the code, in one write. The device asks as whom |
| confirm or decline | new device | the identity's device; or nothing of the package |
| report, learn | new device, phone | the phone shows: confirmed on the new device |

What the phone shows of an attempt: scanned, released, prepared, handed
over with the outcome unknown, confirmed on the new device. "Handed over"
and "confirmed" are two things: without the report the phone does not know
whether the human said yes on the other device.

## What holds, and why it is built this way

**The code is not a secret.** Whoever photographs it cannot read what is
handed over: the package is sealed to a key whose private half never left
the new device. A package that was changed in any part is not opened.

**The release is on the phone, before the hand-over.** A confirmation on
the new device comes too late for a stranger's code: once the phone sealed
its seed to that code, the stranger can read it. So the phone shows a value
that follows from the code it scanned and a number it drew, the device
whose code it is shows the same value, and the human releases on the phone
only if the device in front of them shows it. A person who releases for a
device that is not theirs is not protected by this.

**The new device takes only the package of the phone whose value it
shows.** The package carries the phone's number. Where two phones scanned
one code, the device shows the value of the one it heard first and takes
only that one's package.

**The new device does nothing before the human said yes there.** A package
taken is asked about ("as …?"). Declined, nothing of it stays, and a new
code can be shown. This is what stands against a stranger's phone handing
its own identity to a person's laptop.

**One attempt, one package.** A code scanned twice is one attempt. Packing
twice gives the package that stands, also when what would be packed has
changed meanwhile; sending again sends that package. The new device takes
it once.

**Every step writes once.** On the phone: read, released, admitted, packed,
sent, confirmed. On the new device: shown, heard, taken, confirmed. A
process that ends between two steps finds what stood.

**A seed typed on the new device is not mixed with another.** A package
with the same seed is taken; one with another seed is not.

**Nothing handed in makes it throw.** A code, a greeting, a package and a
report that are none end in an outcome and write nothing.

## What the library needs

- An entry "hand a device everything" and an entry "take it", with these
  checks, in the library: here they are a stand-in beside the holder, and
  the two disks are the bench's.
- What is packed has to be one reading of everything the device holds: the
  holder's state, the log of the person's devices with what was applied,
  what the application keeps (the conversation, the read mark). Today
  these live in three places.

## How it was checked

`tests/own-devices-pairing-handover.test.ts`, sixteen tests: the whole way
with what each device shows at each stage and the number of writes; one
attempt and one package (a second scan, a second packing with other
content, a second sending, a second taking); every step one millisecond
before the end of the code and at its end; a package opened with another
device's key, changed in each part, addressed to another attempt; two
phones at one code; a package without a greeting; words typed with the same
and with another seed; a phone that is not the main device or not unlocked;
the report, forged, for another attempt, too early, and twice; twenty-five
inputs that are nothing.

## What this does not show

- **The rule and the runs.** What happens when the hand-over is interleaved
  with a message arriving or a login, where a process ends between any two
  steps, and what the paired device does afterwards against the library:
  the next part.
- **The way the package travels**, and a package in pieces. Here it is
  handed from one object to the other.
- **The comparison by a human.** The bench compares two strings.
- **The device's key as a writer** of the log of the person's devices. The
  new device draws it and the phone knows it; nothing signs with it yet.
- **A third device**, a connected device that pairs, handing the main role
  on, removing a device.
