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
its top (its label, its address, the other side's anchor and key). An entry names a contact only by structure:

- a segment of its key is one of the names, or ends in one after a colon (a duty is keyed by its kind and whom it
  is for);
- or a reference field of its value, before or after the call, holds one. The reference fields are listed in
  `REFERENCES`: `acts` `events[].contactId` and `events[].relationshipId`, `effects` `ack.recipient.contactId`,
  `outbox` `recipient.contactId`, `messages.inbox` `tuple`, `encounter.records` `relId`.

Nothing else in a value counts. A message's text, a card, or the list of members a relationship tells its
contact of may contain a name without the row being that contact's. Run: a message whose text contains another
contact's id, or is that id, writes the same rows with the same names as any other message. A found name is
certain. A name not found is not: the row may belong to the relationship in a way the list does not cover.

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
3. Five values of the holder are written when a relationship is formed or removed, and four of them list every
   relationship. Kept as one row each, they make forming a relationship cost in proportion to the number of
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

In the runs: rows read by their key alone (the message taken in names nobody), a name anywhere in a row's text
counted (a message that mentions another contact is taken for that contact's too), removed rows left out (nothing
goes with a removed contact), the row of an empty map taken as a value of the holder (giving trust writes one).

Twenty-nine changes to `state.ts`, each of which turns at least one run red: one counter only; no counters; a
contact named by its id alone; by its id and relationships without the tuples; names taken only after the call;
only before it; a row's value not read as it was before; not as it is after; any text of the value that is a name
counted; no name after a colon in a key; each of the five parts of `REFERENCES` dropped; maps known only by the
entries they have now; in "inside", values of the holder ignored; other contacts ignored; never `undetermined`;
any named entry counted as the contact's own; an entry counted for another contact only when it names that one
alone; calls read together with the first one winning; with only the last call; maps counted among the values of
the holder; sizes not in bytes; a round always quiet; a round quiet if any call wrote only counters; the resume
not measured; the rows not brought up to date.
