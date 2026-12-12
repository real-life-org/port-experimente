# One message, two devices of one person

Status: a test bench, not a specification. The rule is a small model
(`rule.ts`); every state it can reach is checked
(`tests/own-devices-rule.test.ts`), and the published library
(`@real-life/trust-protocol` 0.42.0, the real holder, state codec 8) follows
it step by step under a device written for this bench
(`device.ts`, `lib-run.ts`, `tests/own-devices.test.ts`). Nothing here is in
the library or in an application.

The second cut of this bench is [a login made on the phone, used on the
laptop](LOGINS.md).

## What it is for

A person has a phone and a laptop. A friend writes one message. The phone
gets it and takes it over; the laptop catches up later. This page says what
has to travel between the two devices so that the laptop shows the message
once, read or unread as the person left it, and what is missing on the
laptop when the phone is lost.

The second device is a stand-in: a holder over the same seed and a copy of
the first device's store, its clock 13 seconds ahead. The library has no
enrolment of a device; that is a later step.

## Who does what

A has a phone (T) and a laptop (L); B is a friend with one device. The
carrier holds one copy of the message at A's address until a device
releases it; until then either device may take it.

Every step has one effect, and after every step the run reads what is
there:

| Step | Effect |
|---|---|
| `B.issue` | B wrote the message; it waits at B |
| `carrier.store` | the carrier took a copy from B |
| `B.reissue` | B offers the same message once more (once per run, only while B took no acknowledgement) |
| `X.accept` | X took the copy, its library took the message, and the entry `received` stands in X's log |
| `X.accept!` | the same, broken off before the entry (break a) |
| `X.release` | the carrier deleted the copy X took |
| `T.ack` | the phone's delivery acknowledgement left the phone |
| `X.confirm` | B took X's delivery acknowledgement; the phone's arrives also when the phone is gone meanwhile |
| `X.take.note` | the entry `taken` stands in X's log, open |
| `X.take:e` | X applied the taken entry `e`: one line in the conversation, the inbox empty |
| `X.line!:e`, `X.clear:e` | the same in two steps, broken off after the line (break b), then finished |
| `T.read.note` | the human read on the phone: the entry `read` stands in its log, open |
| `X.apply:e` | X applied the entry `e` |
| `learn:X>Y` | Y knows every entry X knows; nothing is applied |
| `T.gone` | the phone is gone |
| `L.remove` | the human removes the phone on the laptop; the laptop shows the hint |
| `L.issue`, `B.accept` | the human answers from the laptop; B took the answer |

`release` and `confirm` are two different acknowledgements, to two different
parties, in either order. `X.take:e` has two effects (the line, the empty
inbox); `X.line!:e` and `X.clear:e` are the same entry with the device
looked at in between. B offers a second time at most once in a run; the
library offers an unacknowledged message again at every attempt that falls
due.

Three kinds of entry travel between the devices:

- `received`: the envelope a device's library took. A sister device runs
  the library's own reception on it and checks for itself.
- `taken`: the application moved these messages from the inbox into the
  conversation. This is not reading: the application does it with the
  conversation closed.
- `read`: the human read the conversation up to a place.

## What holds

Compared after every step, between the rule and the library: whether the
carrier holds a copy; for each device whether its library took the message,
whether its log holds the envelope, the inbox, the lines of the
conversation, how many are unread, and the entries it has not applied; the
acknowledgements B took; the hint.

M-1. **One conversation.** Once the phone took the message over, a laptop
that learned all the phone knows and applied it shows the phone's line and
the phone's read mark. The laptop can be ahead of the phone: it takes over
by itself a message the phone only took (`traces/laptop-ahead.json`).

M-2. **Taken over is not read.** Applying `taken` sets no read mark: a
laptop that applied `taken` and no `read` shows the line unread, where it
holds the message. Where it does not (the phone's accept broke off before
its entry), it shows no line
(`traces/the-hint-names-a-time-too-late.json`).

M-3. **Read stays read.** No step lifts a read mark or removes a line. A
message a device took over does not come back into its inbox when the
carrier brings it again. One exception: a device that learned and applied
`taken` before its own library took the message, and whose first accept
breaks off (break a), has the message in its inbox until the application's
next take-over. A message that reaches a device after the device
applied `taken` and `read` for it goes into the conversation at once, read.
*Pinned by:* the tests "read stays read" and "the mark before the message".

M-4. **Reading does not reach ahead.** A message that stands behind the
read mark in the conversation is unread, on both devices.
*Pinned by:* the test "reading does not reach ahead".

M-5. **A break heals.** After break b the device shows one line, a filled
inbox and an open entry; when it continues that entry (`X.clear:e`), it
shows the same line, an empty inbox and the entry done
(`traces/break-after-the-line.json`). After break a the entry `received`
is missing; when the carrier brings the envelope again, the library
answers `duplicate-known` (the run checks the answer: `unique` for the
first envelope, `duplicate-known` for every later one), and the entry is
written (`traces/break-before-the-entry.json`).

M-6. **Where the message is after the phone is gone.** At the moment the
phone goes, the run notes: whether the laptop holds the envelope (its
library took it, or its log holds it); whether the carrier holds a copy;
whether a copy waits at the friend; whether the friend may still offer
(it took no acknowledgement and has not offered a second time); whether an
acknowledgement of the phone is on its way to the friend. When nothing
more can happen:

- the message is on the laptop if the laptop held it, the carrier held a
  copy, one waited at the friend, or the friend might still offer and no
  acknowledgement of the phone was on its way;
- if only a further offer of the friend could bring it and an
  acknowledgement of the phone was on its way, the order decides: the
  acknowledgement first, and the friend offers nothing more
  (`traces/lost-the-acknowledgement-arrives-first.json`); the offer first,
  and the laptop takes it (`traces/lost-the-friend-offers-first.json`);
- otherwise it is missing for good.

*Pinned by:* every end of the enumeration;
`traces/lost-after-the-release.json`,
`traces/lost-while-the-carrier-holds-a-copy.json`,
`traces/lost-and-the-friend-offers-again.json`,
`traces/lost-after-two-offers.json` (the friend does not show the message
as delivered, and it is lost all the same: here because the rule lets the
friend offer twice; with the library, because every offer can end the same
way).

M-7. **The hint.** When the human removes the lost phone, the laptop names
the phone's newest entry it holds, or says that it never synced. A message
missing on the laptop was taken by the phone after that entry was written.
The statement runs in this direction only: what the phone did after that
entry *can* be missing.

M-7 has one counter-case, and it is the finding of this bench: after break
a the phone holds a message that its log does not. If nothing brings the
envelope again, the phone writes later entries, the laptop learns them, and
the hint names a time after the message was taken
(`traces/the-hint-names-a-time-too-late.json`). Taking a message and
writing its entry have to be one write. A layer above the library cannot do
that; the library can.

M-8. **No lock.** After the phone is removed the laptop answers the friend,
and the answer is in the friend's inbox. The rule removes the phone only
when nothing else can happen; that the laptop answers also with the
phone's entries still unapplied is the test "no lock, also early".

M-9. **The friend sees one delivery.** However many devices of A took the
message, B shows it as delivered once the first acknowledgement arrived,
and takes a second device's acknowledgement without complaint.

## How it was checked

- The rule reaches 1 963 626 states; each is visited once (about two
  minutes). From every state a run can end. Of the 53 232 ends, 185 have
  the message missing on the laptop.
- The library follows the fifteen traces under `traces/` step by step.
- The library follows 60 runs chosen at random from the rule's steps (942
  steps, 50 of the runs with a break), compared after every step.
  `OWN_DEVICES_RUNS` sets another number.
- The run reads the holders and the application's stores: the library's
  answer to every envelope, its inbox, the lines by message id, the read
  mark, the open entries, the acknowledgements B took and B's one delivery
  record, the answer in B's inbox. The hint is computed from the entries
  the laptop holds, by their writer's order.
- Each of five faults put into `device.ts` (no entry after
  `duplicate-known`; no take-over on arrival; a break that does not break;
  a read that marks everything; no acknowledgement from a sister's entry)
  turns a test red.

## What this does not show

- **The log of the personal group.** The log here is in memory, unsealed,
  unsigned; `learn` is a step, not a transport. Who may write an entry is
  not decided here.
- **Both directions in every order.** The enumeration lets the laptop learn
  from the phone and not the reverse; with both, the states do not fit one
  run. `traces/both-directions.json` runs one case of it.
- **The real carrier.** The model is one address with one copy that either
  device may take. Measured at the mediator
  (`trust-protocol/binding/README.md`): with today's binding two devices
  compete for the socket; one acknowledgement stayed pending; that nothing
  is delivered again after the deletion was observed for a window only.
- **A laptop that catches up late.** A device checks a passed-on envelope
  against its own clock. More than 180 days after the message was written
  the library refuses it (`stale-issuance`): the laptop holds the envelope,
  the entry stays open, the message never shows. *Pinned by:* the test
  "past the acceptance window". M-1, M-6 and M-7 hold inside that window.
- **A message sorted before the read mark.** The read mark is a place in
  the conversation, as in the application; a message that arrives later and
  sorts before it counts as read. Not run here.
- **Messages the person writes**, and their delivery status on the sister
  device; **acknowledgements shared between the devices**. What the library
  does with them is measured in [a message the person writes](WRITTEN.md).
- Whether entry and effect survive a process ending on a persistent store.
- Groups; more than two devices; a friend with two devices; the
  application's database (conversation and read mark here are a small view
  made after it).
