# A second device, paired by a code

Status: a test bench, not a specification, in two parts: the hand-over by
itself (`pairing.ts`, `tests/own-devices-pairing-handover.test.ts`), and
the rule with its runs against the hand-over and the library (`pair-rule.ts`,
`pair-run.ts`, `traces-pair/`, `tests/own-devices-pair.test.ts`), and
every state the rule reaches within bounds, with runs chosen at random
(`tests/own-devices-pair-rule.test.ts`). Nothing here is in the library or
in an application.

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

## The rule, and the device that comes of it

`pair-rule.ts` is the hand-over as plain data, with what happens beside it:
the phone takes messages and logs in, the friend invites, the person gives
trust; and with the device that comes of it. Seventeen runs are written by
hand (`traces-pair/*.json`): for every step what came of it, what crossed a
border and what is seen afterwards. `pair-run.ts` takes the same steps
against the hand-over above and the published library (0.42.0): the phone
is a real holder that met a friend, the service is the library's login
service. After every step the three are compared.

**The new device starts from everything the phone holds**: the seed, the
holder's state, the log of the person's devices with what was applied, the
conversation and the read mark, read at one moment (`Device.everything`).
Before, it is over a seed of its own; afterwards its holder runs over the
seed it was handed. A device begins only where the log it is handed says
that its key was admitted by its attempt; the phone writes that entry
(`admitted`) before it packs.

What the runs show:

- **It is the person's device.** It shows the phone's conversation (each
  line with its text and time) and read mark, takes the next message,
  writes to the friend, and logs in at the service under the identifier the
  phone holds: one account. That it took, took over and read a message
  reaches the phone by the log; what it wrote to the friend has no entry
  here.
- **Before the yes it is none.** Woken before the code, when bound, with
  the package taken, after its process ended, after the code ran out and
  after the human said no, its holder hands nothing out and takes none of
  the envelopes the friend wrote, and it starts from nothing. What it asks
  the human, with the package taken, is the name in that package and the
  value it shows.
- **A following device.** A holder over a copy of the phone's state acts
  for the person by itself ([measured](SECOND-HOLDER.md)). Here the phone
  had given trust: the laptop's holder hands out an `anchor-mapping` of
  its own when it wakes. `follow.ts` is the stand-in for what the library
  has to do: of what the holder hands out, only acknowledgements and
  messages go to the carrier, and every other document is held back (the
  run checks that each document the holder handed out is the one given or
  the one held back); and of the holder's entries only those named open
  are reached (receive, wake, the inbox, write a message to a contact, log
  in, read). Showing a card, scanning one, trusting, founding a group,
  changing the profile and deciding a question that came with the state
  answer `locked`: the holder is not called, nothing is written and
  nothing leaves. Three things are apart here: what the holder does inside
  when an open entry is used (a whole holder's, also on a following
  device), what it hands out (sorted), and what the friend takes.
- **A stranger's phone**, first or second at the code: as in the hand-over
  above, now against the whole way. The person's phone, not bound, shows no
  value, and no package leaves it.
- **A code ends by the clock of the device that shows it, and each device
  decides by its own.** The new device's clock is thirteen seconds ahead
  here: it answers a first word 119 seconds after it showed the code and
  none at 120; the phone releases at 132 and does nothing for the first
  time at 133. A phone that reads the code in between gets no answer, so
  nothing follows from it. Only the step `time` moves these clocks, in the
  rule and in the run. The holders' next attempts are due by the same
  time. The friend's clock is its own; no code and no attempt goes by it.
- **Every step twice, and the process of either device ended and run again
  at several places of the hand-over** (one run, each place once): one
  attempt, one package, one device.
- **A start that broke off.** The start is two writes: the holder's store,
  then the device. Where the process ends between them, nothing of it is a
  device; the process that runs again takes the start up before anything
  else and says what came of it. The run counts the writes that make a
  person's holder of the store: one at the start that broke off, none at
  the restart, none at a later start. A start can break off only where one
  is under way: something confirmed that admits the device, and the store
  not written yet.
- **A message the phone takes, takes over and reads after it packed**
  reaches the laptop by the log: it learns the three entries, applies them
  and shows what the phone shows.

Findings:

- **An envelope taken without its entry is missing on the laptop.** After
  it packed, the phone's library takes a message and the process ends
  before the entry `received` is written. The phone takes the message over
  and the human reads it. The laptop learns `taken` and `read` and has no
  message for them, until it picks the message up itself. This is the
  finding of [one message on two devices](MESSAGES.md) again: taking an
  envelope and writing its entry have to be one write.
- **Paired before the first login, two accounts**, where both then log in
  for the first time before either learned from the other: each writes its
  own identifier. The named rest of [the logins](LOGINS.md), reachable by
  an ordinary pairing.
- **A login the phone noted only after it packed gives two entries for one
  identifier.** The laptop holds the identifier with the state and no
  entry for it, and writes one at its own login; the phone writes its own
  later. One account; each finds the other's entry the same.
- **Nothing tells the laptop that the phone's document was taken.** Its
  holder offers its own again whenever the next attempt is due: 30 seconds
  after the first, then after twice as long each time, at most six hours,
  until seven days after the first. The following device holds it back every time; the run
  has it at 30 and at 90 seconds and one second before the seven days are
  over, and not in the seconds before each and not after.
- **The laptop acknowledges again what the phone acknowledged.** A holder
  keeps an acknowledgement as not sent (nothing in this bench reports a
  sending to it) and offers it again when it is woken and the next attempt
  is due by its own clock: 30 seconds after the taking, then after twice
  as long each time, at most six hours, and from seven days after the
  taking no more. The state the laptop is handed carries these attempts,
  so the laptop offers the acknowledgement of a message the phone took as
  well, by its own clock. Where the process that took a message ended
  before the acknowledgement reached the carrier, this later offer is the
  one that makes the friend hold the message as delivered.
- **The phone's holder answers an invitation before the human is asked**
  (`membership-prelude-reply`). What a following device's holder does with
  an invitation is not run here.
- **The place of a message in the conversation is a time in whole
  seconds**, and the read mark of this bench is such a time: lines with the
  same time fall under the mark together. No run here has two such lines;
  the friend writes no two messages in the same second.

## Every state within bounds

`edges` gives, for a state, every step that can be taken within bounds; the
enumeration visits every state that can be reached, in ten passes (one run
does not hold them all):

| Pass | States |
|---|---|
| a message, and one step that breaks off; the carrier holds the message for both devices | 234995 |
| the same, with a carrier that hands a message out once | 17717 |
| a message, and each process ends once | 39024 |
| a message, and a time | 41857 |
| a message and a login of the phone, around the packing | 69226 |
| paired already: a message, two steps that break off, a time | 58911 |
| paired already: a message, a conversation read again, one step that breaks off | 24177 |
| a login on each device, two steps that break off, each process ends once, a time | 23385 |
| a stranger's phone, two codes, the human says no once, two times | 51783 |
| trust and an invitation, a message to the friend from each device, a time | 1290 |

All but the first, where a message is in them, are with a carrier that
hands a message out once: to the first device that takes it, and to no
other. A `time` is 61 seconds; no other length is enumerated.

**A step that breaks off** (`!`) is a process that ended in the middle of
the step. The device does not run afterwards, and takes its next step
after it runs again. In the run against the library a process that ends
closes its holder, and whether a device runs is read from there. These are the write boundaries: an envelope taken
without its entry (`T.accept!`), an entry `taken` or `read` written and not
applied (`X.take!`, `X.read!`), a login without its entry (`X.login!`), and
the start between its two writes (`L.start!`). The phone packs before and
after each of its own; the laptop's are after the pairing.

What holds in every state:

1. The new device is a device only after the human's yes, from what the
   person's phone handed it. (That its store is written once is counted at
   the store in the hand-written run; the rule only has that it is written.)
2. What it holds to ask about or took is a package a phone gave on its
   way: that phone's one package of that attempt.
3. A phone releases only after its own key came back from the new device;
   a package and what is on its way agree with what the phone shows.
4. The phone shows `confirmed` only for the attempt the human confirmed.
5. The entry `admitted` stands in the phone's log from the moment the
   device stands as admitted.
6. What a device holds hangs together (the inbox and the conversation are
   of messages its library took; an acknowledgement is for one of them).
7. The friend has a message as delivered only where a device took it.
8. An account is an identifier a device holds; a session lies in the
   account of its device's identifier.

From one state to the next:

9. A package stays what it was packed as.
10. The new device begins with what the confirmed package holds. (In the
    rule this is how the start is made; the run against the library is
    what shows that a real store is taken over whole.)
11. A step of the hand-over that did not do what it was for changes nothing
    on the device that took it.
16. Each fact of the new device comes of the one step that is for it; none
    is taken back but a package by the human's no, and a package held is
    not replaced by another.
17. A step of the hand-over that says it was done, was done, for the
    attempt it names.

**What follows by itself, and what that rests on.** A state rests where
nothing follows by itself: what is left is the human's, a process's end,
the friend's, a stranger's or time's to do. "By itself" rests on four
things outside the devices, and the rule names them: the two devices reach
each other (learning entries, and the answer, the package and the report
of the hand-over); the carrier has the message for the device that asks; a
process that ended is run again, and a holder is woken; the application
starts the device once the human said yes. From every state, the steps
that follow by themselves lead, alone and without ever going round in a
circle, to a state that rests. Where both devices run there:

12. After the yes the device runs, and the phone knows of the yes.
13. Both know and applied every entry ever written. Where the carrier holds
    every message for both, both took every message. Where it hands a
    message out once, both hold every message whose entry was written; a
    message a process took and ended before the entry stays on the device
    that took it (or on both, where the laptop was handed it with the
    phone's state), and nothing brings it to the other.
14. Apart from such a message, the laptop shows what the phone shows, and
    both show what was done: a line for every message an entry took over,
    the read mark where the last `read` put it.
15. They hold one identifier and there is one account; or each wrote its
    own, and where both have a session there are two.

So the finding above is a state that rests, with a carrier that forgets:
that is why taking an envelope and writing its entry have to be one write.

Seven changes built into the rule, one at a time: six each break one of
these (packing again; releasing unbound; a `read` that is applied and does
not move the mark; a package that counts as confirmed when taken; a start
from a package not confirmed; admitting without the entry). The seventh,
taking a package of a phone the device is not bound to, cannot come about
in the rule, where a phone that is not bound packs nothing; the
hand-over's own tests have it.

**What only the hand-written runs show**, and no pass: that a waking
before the yes hands nothing out and picks nothing up; what crosses a
border at a step; that a closed entry does not reach the holder; the
seconds a code and an attempt end on; the invitation's answer; that the
friend holds what the laptop wrote.

**Runs chosen at random.** Sixty runs of up to seventy steps (more with
`OWN_DEVICES_RUNS`), from the same `edges` with wider bounds than any pass
(two codes, two messages, logins, a stranger, three times, two steps that
break off, each process ending once, a carrier that holds), are taken
against the hand-over and the library and compared after every step.
Every third leans towards the stranger's phone, every third towards a
start that breaks off and a first login on each device after the packing.
The test asks that enough of them got somewhere: a paired device, a
stranger's package held, an envelope first taken without its entry, two
steps that broke off, two accounts, a message and a login on both devices,
a process that ended, a start that broke off. They found two things the
hand-written runs had not: the order in which a waking holder hands out
documents and acknowledgements, and that a document held back is offered
again on the retry policy and not once a day.

## What the library needs

- An entry "hand a device everything" and an entry "take it", with these
  checks, in the library: here they are a stand-in beside the holder, and
  the two disks are the bench's.
- What is packed has to be one reading of everything the device holds: the
  holder's state, the log of the person's devices with what was applied,
  what the application keeps (the conversation, the read mark). Today
  these live in three places. The bench reads the state, copies the rest
  without waiting, and reads the state again; in the library it should be
  one store.
- A following device as a mode of the holder: which entries it has, and
  what it sends by itself. Here both are a wrapper around a whole holder,
  which still believes it sent what was held back.
- The start of the new device as one write: the holder's state and where
  the device began from. Here they are two.
- The library at this version has entries named `addDevice`, `revokeDevice`,
  `deviceKey`, `handOver` and `mayHandOver`. This bench does not use them
  and says nothing about them; they are to be read before the entry for
  pairing is built.

## How it was checked

The hand-over, `tests/own-devices-pairing-handover.test.ts`, twenty-nine tests:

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

The rule and the runs, `tests/own-devices-pair.test.ts`, sixty-nine tests:

- the seventeen stored runs are the rule's, and the hand-over with the
  library behind it shows the same after every step: the outcome, what
  crossed and what is seen. The outcomes and what is seen in the stored
  runs come from the rule; the run against the library is the independent
  side;
- what the runs say, read from the stored data: the paired device equals
  the phone; six wakings and five starts before the yes give nothing; the
  following device, with what it holds back right before and on the
  seconds its attempts are due and end; a process that ended between an
  entry and its applying; the stranger; each device's end to the second, and
  eleven messages that do not move it; an acknowledgement right before
  and on the second it is due again, and right before and on the second
  seven days are over, on the phone and on the copy; the
  start that broke off; the findings;
- a step is read once (`parse`), and the rule and the run are given what
  was read: thirty-six texts that look like steps and are none; a run of a
  thousand million seconds, the longest there is, and one second more;
- twenty-six faults, one at a time, each found at the step named: six of a
  caller (another phone's first word handed over, the answer lost, the
  answer to an earlier attempt handed over, the package changed, a package
  that says it is for another attempt, the report changed) and twenty of a
  part (the store written only at the restart; a restart that finds a log
  that does not admit the device; the device asks under another
  name; asks with another value than it shows; binds to every first word;
  the phone shows a value unbound; releases unbound; a package taken after
  the end; packed again; a device before the yes; the entry admits another
  key; the log handed over admits no key; a line with another text; a read
  mark a little later; the conversation left out; what was applied left
  out; the following device gives everything; holds back what its holder
  did not hand out; closes nothing; closes and writes all the same);
- beside the run: a message that arrives while the phone reads everything
  is in the state and in the log, or in neither; a device begins only
  where the log admits its key by its attempt, and once; every entry of
  the holder that is not named open is closed and does not reach the
  holder (the list of the library at this version is in the test); the
  sorting.

What crosses a border is noted where it crosses, from the arguments and
the result of that call, and compared at every step: a code by its text, a
first word and an answer by the key in it, a package by its sealed
content. What is seen says the place that was asked and what was found
there: a line with its text and time, an entry with what it says, the
value the new device shows by the key it is bound to. An acknowledgement
is named where it is for a message the friend wrote in the run, also when
a holder offers it again. Those for
anything else (the documents of the meeting, the friend's own documents)
pass to the friend unnamed: an empty list of what crossed does not say
that nothing reached the carrier.

## What this does not show

- **Every order beyond the bounds.** A second message, and a message
  together with a login on both devices, are in the random runs only; two
  ends of one process by `stop` are in none.
- **A real carrier.** The two of the rule (it holds a message for both
  devices for good; it hands it out once) are its ends. The run against
  the library has the first only.
- **A device over a stranger's identity.** Where the human says yes to a
  stranger's package, the run stops following the new device.
- **The friend's side of a following device** beyond one message and one
  acknowledgement, and what a following device does in a group.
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
