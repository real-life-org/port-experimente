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
| `removed` {} | the person removed the contact |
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
- **A tuple formed beside the removal** (one device removes, another meets the contact again, neither knowing):
  the bench reads it both ways, `the tuple stands` or `the removal has it`. The log holds what either needs.
  Which it is, is a decision about what a person sees and is not taken here.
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

## What follows

- With the history as entries, what a tuple was at any entry is read from the log, on every device the same,
  also where two devices acted apart. Nothing is derived from the order in which entries arrive.
- A device has to write the state its holder holds after every act that changes it, and again after it took in
  another device's statement that disagrees. Until then the state reads `undetermined`.
- Joining is a step that is taken again, like bringing a log in line after a removal: one entry does not cover
  what another device writes in the other log afterwards.
- Two questions touch what a person sees and are not decided by the bench: whether a tuple formed beside the
  removal of the contact stands; and what a person is shown between a removal on one device and a joining on
  another.

## Not modelled

- The library: no holder writes these entries here, and no run checks that what a holder holds is what the log
  says.
- That the other log is one of the person's own (her directory lists it) and that she holds its keys.
- Which log the devices write in after a joining; `relationships` names the log to go on in, no run writes there
  by that rule.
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
