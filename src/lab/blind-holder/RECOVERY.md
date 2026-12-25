# Every device is gone: a new phone and a blind holder

Status: experiment, 25 December 2026. Nothing here is a decision or a part of
the protocol. The question: does a person with 300 relations get all of them
back from a holder that knows nothing about her, with her secret of recovery
alone, and without meeting anybody again?

Answer of the model: yes, all that the store had. What it did not have yet
decides the rest. Most of it does no harm; two things do, see "A store that
is behind".

Code: `store.ts` (the store, the new phone), `recovery-cases.ts` (the cases),
`timing.ts` (what time tells the operator). The holder: `HOLDER.md`. The person,
her logs and the recovery itself: `../log-many` (`RECOVER.md`), used as they
are. Test: `tests/blind-holder-recovery.test.ts`.

## The store

- Directory, logs and texts lie as sealed entries at one place. The first
  place comes from the secret of recovery. The devices are handed the place
  and its keys, not the secret.
- What the entries of a log name as their contents (the original of a
  document taken in, the text of a message held down) is saved with them,
  before every entry. `lacks` names a content the phone did not find,
  whichever device has it, and the phone counts by itself the contents its
  found entries name and it did not find (`withoutContent`). The directory
  of the bench has no contents. Run with `../log-many/relation.ts` in
  `tests/blind-holder-contents.test.ts`; broken off, and with a removed
  device, in `tests/blind-holder-recovery.test.ts`.
- To the store, the new phone is a member that was away for long: when a
  device is removed the store goes on at a new place, and the old place says
  where, sealed to the secret of recovery.

Eight rules, each with a run that takes it out and fails:

| Rule | Without it |
|---|---|
| After a removal the store goes on at a new place | the removed device reads on |
| The old place points to the new one | the phone stops at the old state |
| Who removes writes all there is at the new place | the removed device deletes what it had uploaded, and it is lost |
| It first reads the old place and takes over what it does not have itself | what the removed device had saved and nobody else had seen is lost when that device deletes it |
| The phone follows every pointer | a removed device points elsewhere first, and the phone goes there |
| A log is written before the directory lists it | the saving breaks off, and a log is listed that is not there |
| Contents are saved with the entries that name them | a message comes back without its text, and is not sent |
| Contents are written before the entries that name them | the saving breaks off, and an entry stands without what it names |

The fourth rule holds for contents too: one that only the removed device had and
had saved goes over to the new place. Without it the entry is found, its text is
not; the phone can tell that it is missing.

What was found is compared with a record of the person that does not come from
the store: every entry of the directory and of every log, every message in its
order (`lacks`). A log that was not found is missing, though the bench has it
for the other side (`goOn` hides it from `recover`).

Where each observation comes from:

| Observation | Read from | Control |
|---|---|---|
| What the phone finds | the holder's entries, opened with the secret of recovery | the record above; with no log replica made the tests fail |
| It goes on; no old device counts | all that was written in a log, judged as the other side does | the same without a recovery: the devices count, and what was written since stands (`untouched`) |
| The removed device reads nothing new | the holder's entries at the place it knows | without a new place it reads on |
| An entry stands without its content | what was written in the logs, against what was found, at every place the saving can break off | contents written last; the phone's own count (`withoutContent`) agrees at every place |
| Sizes | the entries that lie at the holder | |
| Who holds a control key, for the phone's first change | the bench's own record, not the log | none: a new phone holds none in any case |
| Time | a simulation; no holder, no device | see there |

## A store that is behind

All devices are lost, and the phone takes every device it finds as lost. It
writes at once, or it hears the other side of a log first and takes from it
what the store did not have.

| The store does not know of | At once | The other side heard first |
|---|---|---|
| nothing | all go on, no old device counts | the same |
| a new log | that relation is not found; the old devices keep their keys in it | the same |
| a removed device | no harm: it is removed again | the same (*) |
| a device that came in | no harm: what let it in stands beside the recovery and falls | the same |
| a note | **the other side has read it, and it loses its effect** | it stands |
| the managing having moved | **the old manager keeps its control key and changes keys for good** | it is out |

(*) With one shared key an old device counts on. The bench names shared keys by
a number, and the two made beside each other have the same. It shows what must not
be done: two keys made apart must never be taken for one.

The case of the manager needs a device that managed, is in other hands and was
made manager after the last saving. The phone that wrote at once sees the second
control key as soon as the other side hands it the log. It can then drop it, but
only with the secret (run). `settle` in `../log-many` does not do so by itself.

So the order matters: hear first where the other side can be reached. Waiting for
one that is away is no answer, since the lost devices count there for as long.

## Holders

| | One holder | Two holders |
|---|---|---|
| Serves an old state | not noticed (undetermined) | all is found |
| Gone | nothing is found | all is found |
| Each behind in another way, neither has all | | all is found |

- A backup file is a store that is behind by the time since it was made.
- **If the first place runs out, nothing is found**, however new the last one
  is. Every place of the chain has to be kept alive.
- Two new phones that do not know of each other both go on. Neither directory
  has the other, and neither serves the other. Not solved here.

## Size and time

300 logs, one holder in memory, laptop, three runs each. No network. Texts of up
to 1,000 characters. Either they lie beside the logs, with an id, or they are
contents of the logs: every second one the person's own (one entry), the others
taken in and acknowledged (two entries).

| Text per relation | Texts are | Stored | Entries at the holder | Saving | Reading | Going on (600 changes) |
|---|---|---|---|---|---|---|
| 23,000 characters | beside the logs | 8.0 MB | 135 | 0.5 to 1.2 s | 0.1 s | 0.2 to 0.3 s |
| 23,000 characters | contents | 10.5 MB | 176 | 0.6 to 0.8 s | 0.3 s | 0.5 to 0.6 s |
| 50,000 characters | beside the logs | 17.3 MB | 290 | 1.0 s | 0.1 s | 0.1 s |
| 50,000 characters | contents | 22.7 MB | 380 | 1.3 to 1.4 s | 0.5 to 0.6 s | 1.3 to 1.4 s |

So the entries add about a third. The entries of the bench carry no signature, and
what is taken in is a bare text and not a signed document: both would add more.

One more short message is an entry of 251 bytes beside the logs, of 457 as a
content with its entry. A removal writes everything once more.
Rewriting only what the removed device uploaded would be less; not run.

## What time tells the operator

One operator runs mailboxes and stores. No value connects them. A simulation:
100 persons, 30 relations each; for every mailbox address the operator guesses
the store. Guessing blindly is right in 1 of 100.

| The device writes to the store | 1 message a day, 7 days | 1 a day, 30 days | 1 in ten days, 30 days |
|---|---|---|---|
| at once | 100 % | 100 % | 100 % |
| every hour, if there is anything new | 10 % | 100 % | 93 % |
| every hour, always, the same size | 1 % | 1 % | 1 % |

The last row is no finding: with every store written to every hour the model has
nothing left to tell them apart. It says what the rule has to achieve.

**Writing to the store when a message comes gives the operator the relations of
a person**: all addresses that lead to one store. Collecting for an hour only
delays it. Writing at fixed times whether needed or not would prevent it, and a
phone that sleeps cannot do that. The other way is that mailbox and store have
different operators; then the two have to work together. Not simulated.

## Limits

- Keys of the logs are names, as in `../log-many`; only the holder's checks and
  the sealing are real.
- Sealing to the secret of recovery is modelled with a key both sides have.
- The pointer needs room in the share of who writes it (`HOLDER.md`, posts leave
  room). Here the holder's limit is out of reach.
- What the removed device deletes before the others go on at the new place is lost
  if nobody else had it. What it left there goes over too, junk included; the
  rules of the logs decide what counts.
- A place has eight keys, one per device that ever wrote there.
- In the simulation messages come evenly over the day and independently of each
  other. Fetching and arriving are one moment. That a device
  fetches from many addresses at once already tells the operator of the mailboxes
  something, with or without a store. Not looked at.
- That what the other side wrote comes back is not run: the logs here are the
  person's own side, and the texts come from her store.
