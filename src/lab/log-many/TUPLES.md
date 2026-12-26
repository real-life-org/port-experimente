# The history of a tuple as entries

A model over the logs of `side.ts` (`tuples.ts`, runs in `tests/log-tuples.test.ts`). Until now the bench derived
the history of a tuple by running the person's acts again on a holder (`../log-foundation/KEEPS.md`); that
carries only while her acts are one line. Here the history is written down, in the log of the relation, and read
by what stands before an entry. No library, no keys: a tuple is a label and two anchors, as texts.

## What is written

Four kinds, by any key in use, judged like a note (`SAYS` in `side.ts`):

| Kind | Says |
|---|---|
| `formed` {tuple, own, other} | the tuple came to be: its label and both anchors as formed |
| `state` {tuple, to} | what the writing device's holder holds it as: `in use` or `set aside` |
| `removed` {} or {tuples} | the person removed the contact; with `tuples` it names the tuples it reached (a log, a label and the `formed` entries of the tuple that the device had, each) |
| `joined` {log, heads} | the tuples of another log of hers, up to these heads, belong to this relationship from here on |

Which tuple is in use after a second encounter is not the person's to say; the library ranks. So the bench does
not derive it: a device writes down what its holder holds.

## How it is read

Everything is read at an entry (`at`: by what stands before it) or by all a replica has. A state is `in use`,
`set aside`, `removed` or `undetermined`.

- **One tuple, however many entries.** Two devices that come to the same tuple apart write two `formed`; they
  are one tuple. If the two do not name the same anchors, the anchors are `contested`.
- **The state** is what the last statements say: those that have no other statement of the tuple after them. A
  `formed` says `in use`. Where two last statements disagree (two devices' holders held the tuple differently,
  apart), the state is `undetermined` until a device that has both writes one. The last statement in the order
  of the log would name one of them, and no device said that knowing the other.
- **A `state` for a tuple nobody formed before it** says nothing.
- **Removing the contact** reaches every tuple the relationship had before that entry. The label, the anchors
  and the history of a removed tuple stay in the log and are read as before. A tuple formed after the removal is
  in use.
- **A removal that names its tuples** reaches the `formed` entries it names, each only as an entry of the tuple
  it is named with, and no others. A tuple that another device formed again, not knowing of the removal, has a
  `formed` the removal does not name, and stands: the same as with a plain removal (rltp#25), in one log and in
  a log that was brought in. What the relationship was before it need not be read again: in the case below in which a plain removal needs a third log to say what it reached, the
  named one is whole without it.
- **A tuple formed beside the removal** (one device removes, another meets the contact again, neither knowing)
  stands. Decided as a direction (rltp#25): an act reaches what its device had before it. Read the other way
  (wrong on purpose) the removal has it. With the real library: `REMEET.md`.
- **Entries that have not the form of their kind** are kept and say nothing.

## Two contacts are one person

A `joined` in one log names another log and the heads it is taken up to, the same shape as a log that goes on in
a new one (`AUTHORITY.md`). From that entry on the tuples of both logs are tuples of one relationship; before it
they were not.

| Case | Result |
|---|---|
| Read at an entry before the joining | the other log's tuples are not of this relationship; an identifier may not go from one to the other (`ofOne`: `no`) |
| The same, read against now (wrong on purpose) | `yes`: a carrying written too early turns good |
| The device has not the other log, or not up to the heads named | the relationship is not whole; `ofOne` is `undetermined`, not `no` |
| Both tuples are in sight, and a third log that is named is not here | `undetermined` too, not `yes`: the missing log may hold a removal that reaches one of them (with it: `no`) |
| A joining that lost its effect (its writer's key was dropped beside it, on a branch another log names) | brings nothing in, in whichever order the logs were joined |
| A tuple formed in the other log beyond the heads named | not brought in, until an entry names heads that have it; the step is taken again whenever more has arrived |
| Two devices join the two logs apart, each the other way | one relationship on both devices once they have met, the same tuples from either log, and the same log to go on in |
| A third log joined to one of them by another device | of the same relationship; it goes on in the log no other names, or, where there is none or more than one, in the one with the lowest id |
| Removing after joining | reaches the tuples of both logs |
| A removal in the other log, before the heads named | reaches that log's tuples only |
| No identifier for a removed contact | `ofOne` is `no` after the removal, `yes` between joining and removing |

**A limit, held as a run:** one device removes a contact and another joins that contact to a second one, neither
knowing of the other. The joining names heads that have not the removal, so the tuple reads as in use in the
joined relationship, on every device, until an entry names heads that have the removal; then that tuple is
removed and the other stays.

**How far each log is read** is not gathered step by step. Whether a joining is in effect is judged by all its
own log is read with, and that grows when another joining reaches the same log by other heads. So the whole is
read again from the home log, with the effects as they came out, until it comes out the same twice; only
joinings in effect at the end bring a log in.

**What a removal reached** is read as the relationship was then, with the joinings in effect then. A log that
reading needs is needed still, though it may be no part of the relationship now: without it the answer is not
whole.

**A second limit, held as a run:** a joining whose effect hangs on what it brings in itself (it brings in a log
that names the drop of its own writer's key). Such a reading never comes out the same twice; it is said not to
be whole, and no answer is given.

**A third limit, held as a run:** a removal in a log that this relationship does not name is not seen. A joining
is written in the log that takes the other in, not in the other; so if a third log had taken the second in and
the contact was removed there, a device that joins the second log to the first without knowing the third reads
the tuple as in use, and the reading as whole.

## A removal beside a joining: the device that has both writes it down

Decided as a direction (rltp#26): only the removed connection goes, and by itself. One device removes a contact,
another joins that contact to a second one, apart. `owed` says what a device that has the logs has still to
write, `close` writes it, `held` reads as if it had been written.

| Question | Outcome |
|---|---|
| Two logs. Before a device has both: is anything owed? | no |
| The device that has both: what does it owe, and what is read after it wrote? | one `joined` in the home, naming the heads it has of the other log. After it only the removed tuple is gone. Asked again it owes nothing |
| Does the device hold the tuple as removed before it has written? | yes (`held`): from the moment it has the removal |
| Two devices close apart and then meet | both read the same; neither owes anything more (two entries were written, one each) |
| An entry that changes nothing of the relationship (a note in the other log) | nothing is owed. A device that follows whenever a log has more (wrong on purpose) writes for it |
| Three logs: the first and the third each brought the second in, the contact was removed in the third | reading the second log again finds nothing. The third log is found because it names the second (`relationships` goes by whichever log names which, as the person's directory lets a device do); one entry brings it in. Then the third log's tuple and the second's are removed, the first's stays |
| The same on a device that follows only what its home names (wrong on purpose) | nothing owed; the removed tuple stays in use |
| A log that is named is not here up to its heads, or not at all | undetermined: nothing owed, nothing written, nothing held |
| The home names only heads that are here; another log of the relationship names heads of the same log that are not | undetermined too, and the home is as it was: every entry is tried on a copy, and a trial that is not whole is not written |
| A tuple of a log that was brought in is formed again there, with the same anchors or with others | one entry is owed. With other anchors the device holds the anchors as `contested`, before it wrote and after |
| The home has more heads than an entry can name (33 entries beside one another) | where the other log has nothing new: nothing owed, nothing breaks. Where it has: the heads are joined first (`join`, which says nothing), then the entry is written; no head is left out |

The third limit below (a removal in a log this relationship does not name) is closed by this for a device that
has the third log. A device that has not, reads as before.

## What follows

- With the history as entries, what a tuple was at any entry is read from the log, on every device the same,
  also where two devices acted apart. Nothing is derived from the order in which entries arrive.
- A device has to write the state its holder holds after every act that changes it, and again after it took in
  another device's statement that disagrees. Until then the state reads `undetermined`.
- Joining is a step that is taken again, like bringing a log in line after a removal: one entry does not cover
  what another device writes in the other log afterwards.
- What a person is shown between a removal on one device and a joining on another is `held`: the removed
  connection is gone as soon as the device has the removal.
- A removal should name its tuples. Then it says the same on every device whatever was joined beside it, and
  the library's removal can take one connection out of a relationship that holds two (`REMEET.md`).

## Not modelled

- The library: no holder writes these entries here, and no run checks that what a holder holds is what the log
  says.
- That the other log is one of the person's own (her directory lists it) and that she holds its keys.
- Which log the devices write in after a joining: only the follow-up entries of `close` are written in the log
  `relationships` names.
- Two devices that close apart each write an entry; nothing here keeps the second from being written.
- More than one relationship owing at once, and a home that changes while a device closes.
- An identifier and its carrying over (`opened`, `heard`, `settled` in `KEEPS.md`); only the question they ask
  of the history (`ofOne`).

## Falsified

28 changes, each turns at least one run red. In `tuples.ts`: anchors never contested; disagreeing statements
read as in use; a `formed` says nothing of the state; a removal reaches what was formed after it; a tuple is
removed when one of its `formed` is reached; a tuple beside the removal always or never removed; removed tuples
dropped from the list; a missing log not said; a log behind its heads read as far as it is; a joining not
followed further; a joining judged by what had come in when it was met; read once and not until it comes out the same; a reading
that does not settle counted as whole; what a removal needed and has not, not said; removed tuples count for `ofOne`; not whole read as `no`; not whole asked
only when a tuple is not found; a tuple not found read as `yes`;
joined logs stay apart; the home is the lowest id; the home is the first unnamed; behind its heads counted as
whole; the effect judged by all the log has. In `side.ts`: a `formed` without anchors, a `state` that says
anything, a log joined to itself, a joining without heads. Five readings wrong on purpose are switches of the
model (`Wrong`) and fail in the runs that name them.

For the removal beside a joining and the removal that names its tuples: 29 further changes to `tuples.ts` and
`side.ts`, each turns at least one run red. They are listed in the pull request.
