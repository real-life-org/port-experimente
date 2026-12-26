# What of a holder's state belongs to one relationship

A bench over a real holder of `@real-life/trust-protocol` 0.52.0 (`state.ts`, runs in `tests/log-state.test.ts`).
With a log per relationship, what a device holds for one relationship should be readable and writable without
the rest. Whether the library can keep its state that way was an open question. The bench does not answer it by
reading code: it runs everyday acts and reads from the store which rows each one wrote.

The holder runs over the library's logical rows test format (`createLogicalHolder`): one row per entry of the
maps of the state, and one row for each value that stands once for the whole holder. This is a test format of
the library, marked experimental; a format an app ships may cut the state differently. Nothing of the library is
changed, and nothing is written into the store from outside.

## How it is read

Every call into the holder is measured on its own: an act, the taking in of one document, a resume. Where the
runs count them (a sent message, a received one, an encounter), each call made one commit. The rows a call wrote
are sorted:

| Kind | What it is |
|---|---|
| counter | `commitSeq` and `lastWhen`: the number of the commit and the highest time seen |
| value of the holder | any other row without a key: it stands once for the whole holder |
| marker | the row that says a map is empty: removed when the map's first entry comes, written when its last goes |
| entry | a row with a key, with the contacts it names |

A contact's names are its id, the ids of its relationships, and the texts a tuple of the relationship carries at
its top (its label, its address, the other side's anchor and key), as they were before the call and as they are
after it. So a relationship the call takes from a contact still names that contact. Run: a contact with two
relationships loses one, and the removed row is that contact's.

An entry names a contact only where the table `REFERENCES` says so for its kind of row. The table lists every
kind of row the holder writes:

| Kind of row | Where a reference stands |
|---|---|
| `contacts`, `relationships`, `messages.rates`, `messages.records`, `openings.led`, `recognition.anchors`, `addresses.keys`, `register.pairNonces` | the key as a whole |
| `duties` | the key after its last colon (a duty is keyed by its kind and whom it is for) |
| `acts` | `events[].contactId`, `events[].relationshipId` |
| `effects` | `ack.recipient.contactId` |
| `outbox` | `recipient.contactId` |
| `messages.inbox` | `tuple` |
| `encounter.records` | `relId` |
| `encounter.challenges` | nowhere |

A row of a kind the table does not list is refused: the measuring throws, and the run fails. No run writes
`groups` or `recognition.register.pairs`, so the table has no line for them. Nothing else counts.
The key of an `acts` row is the id the caller gave the act, so it is no reference; a message's text, a name, a
card or the list of members a relationship tells its contact of may contain a name without the row being that
contact's. Run: the id of the act, the name given to the contact, the text of a message and the name in the
profile are each filled with another contact's id, as a whole and after a colon; every call writes the same rows
with the same names and the same answer as with plain texts. A found name is certain. A name not found is not:
the row may belong to the relationship in a way the table does not cover.

What a person sends and none of the others takes is noted (`undelivered`), also what is still on its way when the
carrying gives up. A round is quiet only if every call in it wrote nothing but counters and nothing was noted.
Run: a message sent with nobody there is noted; the holder offers it again later, and each such round writes
rows. In the runs so far no round wrote only counters and left something untaken, so the second condition has
not yet decided a run.

So "did the call stay inside the relationship" has three answers. `no`: it wrote a value of the holder, or an
entry that names another contact. `undetermined`: neither, and it wrote an entry that names no contact. `yes`
otherwise.

## What was found

**Every commit writes the two counters.** A sent message, a received one and a whole encounter (more than twenty
calls): both counters in every commit. A resume with nothing due writes the two counters and nothing else.

**An act inside one relationship stays inside it.** Sending a message, taking one in, renaming the contact and
giving trust each write the counters and entries that name this contact: no value of the holder, no entry of
another contact, no entry without a name.

| Call | Entries written |
|---|---|
| send a message | `acts`, `outbox` |
| take a message in | `effects`, `messages.inbox`, `messages.rates`, `messages.records` |

**Undetermined.** Taking in the acknowledgement of a sent message writes an entry in `effects`, keyed by the
digest of the document, that names no contact.

**Values of the holder that everyday acts write**, beside the counters:

| Call | Value of the holder |
|---|---|
| block a contact | `messages.blocked` |
| set the profile | `profile` |
| show the own card | `register.labels` |
| take in the other side's anchor mapping (after both gave trust) | `entryOrder.nextPos` |
| scan a card | `entryOrder.heads`, `openings.count`, `recognition.register.facts`, `register.labels` |
| the encounter as a whole | those four and `messages.ready` |
| remove a contact | `entryOrder.heads`, `recognition.register.facts` |

**Four of them grow with every contact**: `entryOrder.heads`, `messages.ready`, `recognition.register.facts`,
`register.labels`. Between three and nine contacts each grows by 40 to 130 bytes per contact, together between
250 and 310 bytes. Every other value of the holder keeps its size. So forming or removing a relationship rewrites rows whose
size follows the number of contacts; an act inside a relationship does not. (By this growth the four rows
together are 75 to 95 KB at 300 contacts. That is a calculation, not a measurement.)

**Acts that write in other relationships.**

- Two people trust each other. What follows writes the relationship and an outgoing document of every other
  contact. Each of those rows names one contact.
- Two contacts are made one. The act writes the entries of both, and no value of the holder.

## What follows

1. In this cut, what an act inside a relationship writes is already that relationship's own. Nothing has to be
   moved for it.
2. The two counters are the holder's. A log per relationship that needs an order across logs can take them as
   the device's counter (`STRANDS.md`), or each relationship needs counters of its own. That is the first
   question for the strands that own the state.
3. Five values of the holder are written when a relationship is formed (`entryOrder.heads`, `messages.ready`,
   `openings.count`, `recognition.register.facts`, `register.labels`) and two when it is removed
   (`entryOrder.heads`, `recognition.register.facts`). Four of the five list every relationship. Kept as one row each, they make forming a relationship cost in proportion to the number of
   contacts, and they make two devices that form relationships apart write the same rows. Whether they can
   become entries per relationship is the second question.
4. Some acts are about several relationships by what they are: the documents that follow trust, making two
   contacts one, recognizing a person. No cut makes them stay inside one relationship; a log per relationship
   has to say where they are written.

## Not measured

- A second encounter with the same person, an introduction, groups, shared connect, login.
- Reading: which rows a call reads.
- Time: the bench counts rows and bytes, not seconds.
- A stock with hundreds of contacts.

## Falsified

In the runs: rows read by their key alone (the message taken in names nobody), any segment of a key and any
ending after a colon counted (an act whose id is another contact's id is taken for that contact's too), a name
anywhere in a row's text counted (a message that mentions another contact is taken for that contact's too),
removed rows left out (nothing goes with a removed contact), the row of an empty map taken as a value of the
holder (giving trust writes one).

Forty-three changes to `state.ts`, each of which turns at least one run red. They are listed in the pull
request.
