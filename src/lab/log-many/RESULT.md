# Result, not act: what a second device takes over

Bench: `result.ts`, runs in `tests/log-result.test.ts` (10 runs). Real holders of `@real-life/trust-protocol`
0.52.0 over the library's logical rows test format, unchanged.

## The question

`ENCOUNTER.md` and `STRANDS.md` let a second device run the first device's acts again on its own holder. That
comes to the same holder only while nothing happens at the same time: two devices that each meet a friend, apart
from each other, do not get there (receipts refused, a day apart one contact missing), because the library's time
does not go back and what a device sends depends on its state at that moment.

This bench tries the other way. The second device does not run the act. It takes over what the act came to: the
entries of the state that belong to the relationship. `STATE.md` showed that an act inside a relationship writes
only such entries and two counters; the table `REFERENCES` of `state.ts` says which entries are a contact's.

## How

A phone and a laptop of one person: the laptop is a holder with the same secret, opened on a copy of the phone's
state. Apart from each other the phone meets Bea and the laptop meets Cy; the laptop does one more act, so that
the two have not done the same number of things.

Taking over (`takeOver`) works on the state as the stock joins it and changes nothing of the library:

- every entry that is the contact's is put as it stands on the other device;
- the four values of the whole holder that list every relationship (`entryOrder.heads`, `messages.ready`,
  `register.labels`, `recognition.register.facts`) get what the other device has more for this contact;
- the two counters and every other value of the holder stay the device's own;
- the numbers under which a tuple opened (`openings.led`) count the openings of one holder: the device that takes
  over keeps the numbers it already has for a tuple and gives every further one a number of its own, so taking the
  same over twice changes nothing.

The holder is then opened on that state with the library's own checks on (`invariants`). Documents are carried by
the bench to the holders of the contact they name; a document offered to two devices of the person goes to the
first that does not fail on it.

The bench does the taking over itself. That a log entry can carry these results, and who may write it, is not
shown here.

## What was found

| Observation | Outcome |
|---|---|
| The laptop shows Bea as the phone does and keeps Cy; every entry of Bea is as on the phone, but the numbers of the openings | yes |
| The same the other way round (the phone takes over Cy) | yes |
| The laptop writes to Bea, Bea takes the message, her receipt fits on the laptop; Bea writes, the laptop takes it; Cy still works | yes |
| Left alone, the laptop repeats exactly the receipts the phone repeats, the same bytes | yes |
| Both devices then write to Bea apart: Bea takes both, each receipt fits on the device that wrote; the two states differ only in entries each holds under a key of its own (the act, the document); a second taking over adds them and loses nothing | yes |
| The phone renames Bea, the laptop gives her trust; then the phone takes over Bea again | **no**: the laptop's entry stands in place of the phone's, the name is gone |

So the case in which running the acts again fails (two devices, two friends, apart) holds when the result is
taken over. It holds because almost everything an act writes stands under a key of its own. It stops holding
where two devices change the same entry: taking over whole entries keeps one of the two. What a device takes over
has to say which fact it changes and what the device had before it, so that both changes stay; that is what an
entry of a log with its predecessors gives, and a copy of rows does not.

## What is owed to the outside

The phone writes to Bea, the message has not gone out, the laptop takes over.

| Taken over | What the laptop does a day later | Bea's receipt for the phone's message |
|---|---|---|
| with the outgoing documents, duties and effects | offers the phone's message too, the same bytes; Bea takes it once and knows the second as a repetition | fits on the laptop |
| without them | offers nothing of the phone's | **fails** on the laptop |

The library has one place for both things: the entry of an outgoing document is at once the fact that it was
sent (which a receipt needs) and the duty to offer it again. A second device needs the first without the second,
if a message not handed over is to stay with the device that wrote it. That cannot be expressed on this holder;
it is the first thing the library needs for several devices. Until then, taking over with what is owed sends the
same bytes twice, which the friend cannot tell from a carrier that delivers twice.

## What the library needs, from these runs

1. The numbers of the openings are a holder's own count. Taken as the other device counted them, the library's
   check fails on the next call (run). They have to be given anew on taking over, or stop being a count.
2. Four values of the holder list every relationship and have to be brought up to date on taking over; without
   them the holder does not open (run). As entries per relationship they would come with the relationship.
3. "Sent" and "owed" have to be two things (above).
4. A change to an entry both devices hold needs a rule per fact (the name, the settings), not per entry.

## Not shown

- A log: who may write, entries with predecessors, removal. The bench copies results between two states.
- A second device that was not opened on a copy of the first one's state.
- Two devices that meet the same person apart, making two contacts one, removing a contact.
- Profiles and stars, where two devices can give the same number to different contents.
- The carrier: which device a friend's document reaches first is set by the bench.
- Version 0.53.0 and the cut of rows that makes the four lists entries.

## Falsified

In the runs: the numbers of the openings taken as the other device counted them (the library's check fails);
the lists of the whole holder not brought up to date (the holder does not open); the relationship itself left out
(the library's check fails).

Sixteen changes to `result.ts`, each of which turns at least one run red. They are listed in the pull request.
