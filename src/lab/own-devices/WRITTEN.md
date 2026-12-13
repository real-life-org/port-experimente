# A message the person writes, on one of two devices

Status: a measurement of the published library
(`@real-life/trust-protocol` 0.42.0) as it is, not a rule and not a
specification. Each statement is a test
(`tests/own-devices-written.test.ts`), nine in all. Nothing here is in the library or in
an application.

It belongs to the bench of [one message](MESSAGES.md) on two devices, which
left out what the person writes, and comes before the bench of the whole
exchange: the laptop writes while the phone is off, the friend answers, the
laptop picks the answer up and runs again, the phone catches up.

The second device is the stand-in of that bench: a holder over the same
seed and a copy of the phone's store.

## What the library does

**The message is the writing device's alone.** `sendMessage` on the laptop
gives one document and the event `message.sent` with the message id and the
document's digest. The laptop's outbox holds it; the phone's holder has no
record of it and shows no delivery status for it.

**One act, one document.** The same act (`actId`) a second time gives the
same document and the same message id, and the outbox holds one entry. Six
days later, unacknowledged, still. On the eighth day the holder shows the
message as failed; the act is still answered with its message id, and no
envelope comes with it.

**After the process ended.** A new holder over the same store shows the
message as submitted and hands the same document out again once 30 seconds
have passed since it was written, not before.

**The friend's acknowledgement reaches the wrong device.** The phone
refuses the acknowledgement of the laptop's message (`failed`,
`validation-failed`) and writes nothing. Handed to the laptop afterwards it
is taken, and the laptop shows the message as delivered and offers it no
more; a third time the laptop answers that it knows it. The phone still
shows nothing.

**Two devices, two acknowledgements.** When both devices take the friend's
answer, each makes an acknowledgement of its own (the digests differ). The
friend takes both as new and holds one delivery record, delivered.

**An acknowledgement held back falls due again.** A device that takes a
document and does not pass its acknowledgement on is handed the same
acknowledgement again by its holder: at the first resume 30 seconds or
more after the document was taken, then after twice the wait before (60,
120 seconds, and so on), counted from the resume that handed it out. A
resume between two due moments hands out nothing. This goes on for seven
days since the document was taken; from exactly seven days on the holder
hands it out no more. A process that ended and runs again keeps the same
moments. Whoever decides that a device does not acknowledge has to decide
it wherever the holder hands something out, for those seven days, not
once.

**The kind is not on the outside.** The envelope of a message and the
envelope of an acknowledgement have the same four fields (`rkid`, `epk`,
`nonce`, `ciphertext`). A device cannot sort what it picked up by kind
without opening it, and the holder opens only by taking (`receive`). Below
the holder the package exports the opening by itself (`unseal`,
`receiveByAgreement`), which returns the document and writes no state; it
is not the holder's acceptance, and it is not run here.

**Sizes.** The longest text is 4096 code points. Its envelope, as JSON, is
22 712 bytes for four-byte characters and 33 634 bytes for `U+0001`, which
canonical JSON writes as six characters. Both are taken by the friend.

## What follows for two devices (derived, not measured here)

- What the laptop wrote reaches the phone only through the log of the
  person's own devices: the library gives the phone nothing to take it
  from.
- An acknowledgement the phone picks up for the laptop's message has to be
  kept and handed to the laptop; the phone cannot check it. To show
  "delivered" on the phone the library has to check a friend's
  acknowledgement for a message a sister device sent.
- A break between the library's sending and the device's own record of it
  heals by repeating the act, inside the seven days in which the act still
  gives the document.
- The rule "a device acknowledges only what it picked up itself" has to
  stand at the one place where documents leave for the friend.
- A device that may take only some kinds of document needs a way to open
  an envelope and name its kind without anything else happening. The
  holder has no such entry; the package's opening below it is the
  candidate.

## What this does not show

- A real carrier: [what the mediator keeps for a device that is
  off](https://github.com/real-life-org/trust-protocol/pull/294) is
  measured there.
- Any rule for two devices. The first one, for what a friend sends, is in
  [kept on both devices](CUSTODY.md); whether one conversation shows the
  same on both is a later cut.
- Groups, more than two devices, a friend with two devices.
