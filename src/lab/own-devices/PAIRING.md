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
| show | new device | a code: the id of the attempt, a key drawn for this hand-over, the device's key, the end of its time (two minutes). Nothing secret |
| scan | phone | the attempt as read, with a key the phone drew for it |
| greet, hear | phone, new device | the device is bound to the first phone key it hears for its code, and answers with that key under its signature |
| bound | phone | the answer carries this phone's key under the device's signature: the phone shows the value to compare; the device shows the same |
| release | phone | the human compared the two values: released |
| admit | phone | the device stands as admitted (the entry in the log of the person's devices comes before) |
| pack | phone | the one package of the attempt: everything, read once, sealed to the key in the code under the phone's key |
| send | phone | on its way; again as often as asked |
| take | new device | the whole package and the end of the code, in one write. The device asks as whom, with the value |
| confirm or decline | new device | the identity's device; or nothing of the package |
| report, learn | new device, phone | the phone shows: confirmed on the new device |

What the phone shows of an attempt: scanned, compare, released, prepared,
handed over with the outcome unknown, confirmed on the new device. "Handed
over" and "confirmed" are two things: without the report the phone does not
know whether the human said yes on the other device.

## What holds, and why it is built this way

**The code is not a secret.** Whoever photographs it cannot read what is
handed over: the package is sealed to a key whose private half never left
the new device.

**The phone seals to the key in the code it scanned; the device has to be
bound to the phone.** That the key in the code is the one of the device in
front of the camera is an assumption about what that device shows, and
nothing here checks it. Who releases for a code that is a stranger's, or
one that was passed on, hands the seed to whoever holds that code's key,
whatever the two displays show. The device cannot see the phone. So the phone's
first word names the key it will seal with; the device binds itself to the
first such key it hears and signs it with its key from the code; and the
phone goes on only when its own key comes back under that signature. From
then on the phone knows the device will open nothing but this phone's
package.

**The device opens only the package of the phone it is bound to.** A
package opens under the phone's key and the device's: who sealed it holds
the private half of the phone's key. Someone who saw the code and the
greeting, and seals what they like to the key in the code, does not: their
package is unreadable.

**One value on both devices.** It follows from the code as it was shown and
the phone's key. It lets the human see that their two devices are in the
same attempt. The binding to the phone's key does not rest on it: that is
the signed answer and the key the package opens under. The human releases
on the phone when the device shows it,
before anything leaves the phone: a confirmation on the new device would
come too late for a stranger's code. A person who releases for a device
that is not theirs is not protected by this.

**A stranger's phone that is heard first** binds the device to the
stranger. The person's phone then gets an answer for another key, shows no
value, and releases and packs nothing. That holds also where the stranger
chose a key that makes the device show the very six digits the phone would
have shown: six digits can be searched for, a signature over the phone's
own key cannot. The stranger's own package is taken by the device, which
asks as whom, with a value no phone of the person shows; declined, nothing
of it stays, and a new code can be shown. A stranger can make an attempt
fail this way; they cannot read it or take it over.

**The new device does nothing before the human said yes there.**

**One attempt, one package.** A code scanned twice is one attempt with one
key. Packing twice, or twice at once, gives one package, also when what
would be packed has changed meanwhile; what is packed is one reading.
Sending again sends that package. The new device takes it once. An attempt
that was forgotten and whose code is scanned again is a new attempt: a
step that waited through that writes nothing into it.

**Every step writes once, and decides on what is there at that moment.** A
step first finishes what it has to wait for, then reads the clock and the
disk, decides and writes. A code that runs out while a package is being
opened is not taken.

**A seed typed on the new device is not mixed with another.**

**The report** proves that its maker holds the key the two devices share
for it. That the package was opened and the human said yes follows from how
an honest new device goes, not from the proof.

**`packed` says that nothing is lost.** Once the phone's one package of an
attempt stands, the new device takes it by the rules it takes any package
by, and after the yes there it holds what the phone's copy of the reading
was. So a bundle is seven members holding nothing that JSON would change:
no number that is not finite, no minus zero, no gap and no named member in
an array, nothing that is not a plain object, an array, a string, a number,
true, false or null. One rule judges it on both devices, and one rule says
how large a package may be. The phone also reads its own text back and
compares it with its copy before the package stands. A reading that cannot
be handed over so, or is too large, is not packed, and the attempt stays
open for another packing.

**Of calls at once, what stood first counts.** Of two packings the first to
stand is the package, and every later packing and sending gives it. Of two
greetings the first to stand binds the device, and both answers carry that
key.

**Nothing handed in makes it throw.** A code, a greeting, an answer, a
package and a report that are none end in an outcome and write nothing; so
does a code whose keys are no keys or agree with no key on a secret (that
is found at the scan, before anything is written), a bundle that is none,
and a reading that fails.

## What the library needs

- An entry "hand a device everything" and an entry "take it", with these
  checks, in the library: here they are a stand-in beside the holder, and
  the two disks are the bench's.
- What is packed has to be one reading of everything the device holds: the
  holder's state, the log of the person's devices with what was applied,
  what the application keeps (the conversation, the read mark). Today
  these live in three places.

## How it was checked

`tests/own-devices-pairing-handover.test.ts`, twenty-nine tests:

- the whole way, with what each device shows and the one write of each
  step; two fixed values of the comparison;
- one attempt and one package: a second scan, a second packing with other
  content, two packings at once in either order of finishing, two
  greetings at once in either order, what was read changed while the packing
  waits, a member that answers differently when read again, a bundle of
  everything JSON keeps and bundles with each thing it does not, the
  largest package that fits and one character more, a
  forgotten attempt, a second sending, a second taking; the
  phone's steps in another order; what is no bundle;
- time: every step one millisecond before the end of the code and at its
  end; a code that runs out while the package is opened; a new code; a code
  shown while a package is taken;
- who can do what: a package on another device; a package sealed by someone
  who saw code and greeting; a stranger's greeting first; a stranger's key
  searched for until the device shows the phone's six digits; an answer
  signed by another device, signed by this device for another attempt,
  changed; a package with
  changed content, for another attempt, before any greeting; words typed
  with the same and with another seed; a phone that is not the main device
  or not unlocked; a code whose keys are no keys, and one whose key is
  well written and agrees with none; the report, changed, for
  another attempt, right and too early, twice;
- twenty-five inputs that are nothing, at every entry.

Sixteen faults built in, one at a time, each turning a test red: an answer
for another key taken; the signature not checked; the clock not read where
it is decided; a waiting step writing into a new attempt; a release before
the device is bound; another seed taken; the device binding to every
greeting; a report taken before the package left; the agreement of the
keys not tried at the scan; not tried at the greeting; a bundle not held
to what JSON keeps; what was read not copied; an array with a gap and a
name let through; the size not asked before the package stands; a greeting
that lost answered with no code; a later packing replacing the package.

## What this does not show

- **The rule and the runs.** What happens when the hand-over is interleaved
  with a message arriving or a login, where a process ends between any two
  steps, and what the paired device does afterwards against the library:
  the next part.
- **The way the package travels**, and a package in pieces. Here it is
  handed from one object to the other.
- **The comparison by a human.** The bench compares two strings.
- **A proof of the construction.** The binding (the phone's key in the
  greeting, the device's signature over it, the package opening only under
  both keys) is built from the platform's X25519, Ed25519, HKDF-SHA-256,
  AES-GCM and HMAC and is reasoned about on this page and tested against
  the cases named; it is not an analysed protocol. The library's entry
  should take an established one.
- **The device's key as a writer** of the log of the person's devices. The
  new device draws it with the code and signs its answer with it; the
  phone knows its public half. Its private half ends with the code, when a
  package is taken or a new code is shown. A device that is to sign with
  it later has to keep it through the taking; that is the library's entry.
- **A third device**, a connected device that pairs, handing the main role
  on, removing a device.
