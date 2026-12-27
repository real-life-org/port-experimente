# Accepting a request on one device beside declining it on another

Bench: `answer.ts`, runs in `tests/log-answer.test.ts` (15 runs). A model over the log of a relation
(`log-foundation/graph.ts`, `side.ts`): no holder of the library writes or sends here.

## The question

Somebody scanned the person's card; the request is on both her devices, which have not heard of each other for a
while. On the phone she accepts, and the confirmation goes out. On the laptop she declines. Then the devices hear
of each other.

Decided as a direction (rltp#27, reading A): the acceptance holds. What the person has told another human, her
other device does not take back in silence. `ENCOUNTER.md` had the other reading (the decision that stands first
in the log holds) and named its limit: what went out cannot be called back.

"Once it went out" cannot be built: the log does not know what was sent, and a device that stops just before
sending leaves the same state as one that stops just after. Proposed by a review, not confirmed by the author:
the acceptance holds from the moment it is kept together with its answer document and released for sending. That
is what is modelled here.

## What is written

| Entry | Says |
|---|---|
| `asked` {request} | a device took the request in |
| `accepted` {request}, the answer document as its one content | the person accepts. Writing the entry is the release: nothing is sent before the entry and its document are kept |
| `declined` {request} | the person declines |
| `takeover` {accepted} | a device takes over the sending of an acceptance whose writer's key was dropped; it counts only if the dropping stands before it |

## How it is read

- A decision counts only if an `asked` of its request stands before it.
- An acceptance counts unless a declining in effect, or another acceptance that counts, stands before it: the
  device knew, and the person had decided.
- Where an acceptance counts, the request is accepted, whatever was declined beside it or after it. The way back
  is to remove the contact.
- Otherwise a declining has it; otherwise the request is open.
- First of all it counts who may write (rltp#17): an entry beside a change that drops its writer's key has no
  effect.
- A device sends the document of an acceptance that counts if it wrote the acceptance, until the acknowledgement
  is held down. No other device sends for it. What a device sends is read from its replica alone.
- Once the writer's key is dropped, the sending is with the writer of the first `takeover` that has the dropping
  before it; once that key is dropped, with the next in the same way. Until there is one, with no device.

## What was found

| Question | Outcome |
|---|---|
| The phone accepts, the laptop declines, apart; then they meet. Is the request accepted on both, whichever stands first in the log? | yes, in both orders; the phone alone sends its document; the same on a device started again |
| The same read by the order of the log alone (wrong on purpose) | no: declined where the declining stands first, though the document went out |
| Before they meet | each holds what it decided; the laptop sends nothing |
| Declined, then accepted on a device that has the declining | declined; nothing is sent |
| Accepted, then declined on a device that has the acceptance | accepted |
| Accepted twice on devices that knew | one acceptance, one document |
| Both accept apart | accepted; every device shows the same first acceptance; each sends its own document, so two may reach the other person |
| A decision for a request no device took in, or taken in only afterwards | says nothing |
| Is the entry with its document enough to send again after a restart? | yes: the same document from a copy of the replica. With the acknowledgement held down, nothing |
| A device has the entry and not its document | undetermined: it knows the decision and cannot send |
| Does another device send for the one that accepted? | no |
| The accepting device's key is dropped afterwards | the request stays accepted; the sending is with no device (`unsent`) until another writes `takeover`, then that one sends the same document. A `takeover` while the key is in use, or for another acceptance, says nothing |
| A `takeover` written while the key was in use, or beside its dropping; then the key is dropped | it says nothing later either: nobody sends until a device takes over that has the dropping |
| Two devices that each have the dropping take over, apart | named as a limit: until they hear of each other both send, the same document (the other person cannot tell it from a carrier that delivers twice); after that the first in the order of the log sends. "Only one device sends" holds between devices that have heard of each other, not at every moment |
| The device that took over is dropped too | nobody sends (`unsent`) until the next takes over, having that dropping; an earlier `takeover` of a third device does not count for it |
| The phone accepts beside a change that drops its key, the laptop declines | declined on both; nothing is to send. Until they meet the phone would send: the document may have gone out |

## What follows

- The rule needs no knowledge of what was sent. It needs the acceptance and its answer document kept in one
  step, before anything is sent, and the document kept as long as it may be sent again.
- Two acceptances apart mean two documents. `ENCOUNTER.md` (double confirmations) has what the other person's
  software makes of that.
- One case stays in which the other person can hold a contact the person does not: the accepting device is
  removed beside its acceptance. That is the order of rltp#17 and is not changed here.
- A device that was removed after it accepted leaves the sending open. Whether and when another device takes it
  over is not decided; the entry for it is here.

## Not modelled

- The library: the request, the answer document and the prompt are the holder's; here they are names and texts.
- What the laptop shows the person when her declining did not hold.
- The request arriving on one device only, and a card shown on one device (`ENCOUNTER.md`).
- Time: nothing here ends a request that is never answered.

## Falsified

28 changes to `answer.ts` and `side.ts`, each alone, each turns at least one run red. They are listed in the pull
request.
