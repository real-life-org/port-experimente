# Every device is gone, and the copy lies with contacts

Status: experiment, 26 December 2026. Nothing here is a decision or a part of
the protocol. The question: a person's app lays the sealed copy of all she
has with a few of her contacts, by itself. She loses every device. Does a new
phone find the copy with her secret of recovery alone?

Answer of the model: yes, in two ways, and without a service that stores
anything for long. It takes as long as it takes one keeper to open his app.
What the copy holds and what an old copy does: `../blind-holder/RECOVERY.md`;
here the copy is sealed pieces and nothing more.

Code: `post.ts` (the mailbox service: a document waits a week at most, 100
waiting documents of one sender for one address), `keepers.ts` (the person,
a keeper, the new phone), `cases.ts`. Test: `tests/find-copy.test.ts`.

## Three ways to find the keepers

| | `pickup` | `note` | `remember` |
|---|---|---|---|
| How the phone reaches a keeper | For every keeper there is an address at the mailbox service that comes from the secret. The keeper was handed it and fetches it. The phone writes its request there | A sealed note at a small service, at a place that comes from the secret, lists the relations to the keepers. The phone asks over these relations | She knows who keeps and meets him |
| What she needs | the secret | the secret | to know a keeper |
| Service | the mailbox service; it stores nothing for long | the mailbox service, and one that keeps the note | none |

Laying is the same in all three: pieces of one length over the relation to
the keeper, one batch at a time, and the keeper answers with what he has.
The word that makes a contact a keeper goes with every batch until he has
answered. A request says which pieces the phone has; the keeper sends the
rest, again if need be.

## What the runs show

| Case | `pickup` | `note` | `remember` |
|---|---|---|---|
| One keeper is awake, two sleep | back | back | back |
| All sleep for eight days, then one wakes | back | back | not run |
| The keeper answers, the phone fetches after eight days and asks again | back | back | not run |
| A new keeper first fetches after eight days | he keeps | he keeps | he keeps |
| The keeper has a new phone, what he kept came along | back | back | back |
| The keeper began anew | undetermined | undetermined | undetermined |
| She met her keepers again before the loss | back | back | back |
| A removed keeper kept his copy, a new one was taken | back | back | back |
| One keeper is behind, another is not | back | back | back |
| Only the keeper who is behind answers | whole, old, and the phone cannot tell | same | same |
| The note has run out | | undetermined, nobody to ask | |
| Two new phones at once | both have it | one has it | not run |

"Undetermined" is what the phone knows: nothing came, and a keeper who
sleeps cannot be told from one who is gone.

Eight rules, each with a run that takes it out and fails:

| Rule | Without it |
|---|---|
| The phone asks again before its request runs out | all sleep for more than a week, and nothing ever comes |
| `pickup`: a keeper answers only a request signed with the key from the secret | whoever knows the address is handed the sealed copy, and with it its size |
| `pickup`: the request to each keeper comes from an address of its own | the service connects the addresses of her keepers |
| `pickup`: a new keeper gets an address nobody had before | the removed keeper fetches the request first, and nothing comes |
| `note`: the note is written anew when a relation to a keeper is renewed | the phone asks at dead addresses |
| The phone takes a piece only if it is what its name says | a keeper's rubbish lies over the pieces of an honest one |
| Asking again, the phone tells a keeper the pieces that came from him | a removed keeper, who is asked too, learns how far the phone is and the names of pieces he never had |
| The number of pieces is filled up to a step | the keeper tells a person with 50 relations from one with 60 |

## What each party sees

**The mailbox service.** No value of the protocol connects her relations to
two keepers, the addresses two keepers are asked at, or (with `pickup`) the
address a keeper is asked at with his relation to her. Named limits, network
level: a keeper fetches the address he is asked at on the connection on which
he fetches all else, and the new phone asks all its keepers from one
connection. With `pickup` the phone writes to eight addresses, used or not.

A request that is repeated is as long as the list of pieces it names. The
service carried these pieces to the same address before and can count them
without the list.

**The service of the note.** One place, written when a keeper changes, read
once.

**A removed keeper.** He is asked as long as he fetches his address: that a
new phone asks, and when. Of what others handed over he is told nothing.

**A keeper.** That she chose him, how many pieces, and when they change. With
steps of 64 pieces (3.8 MB) he sees the step: 50 and 60 relations look the
same, 50 and 150 do not.

**The person's app.** "Kept" is said on the word of the keeper, not when the
pieces were handed to the service.

## What it costs

A copy of 10.5 MB (300 relations, `RECOVERY.md`) is 192 pieces, 11.5 MB at
each keeper. The service takes 100 waiting documents of one sender for one
address, so a keeper wakes twice until he has the copy, and twice until the
phone has it back from him. A keeper who sleeps for more than a week has
nothing of what was laid for him in that time; it is laid again.

## Not checked

- The copy of the bench is letters, digits and spaces: a character is a
  byte, and sealing lengthens none. A piece is filled up by characters; with
  other text the pieces would differ by a few bytes. A real copy has to be
  filled up by the bytes it is sealed from.
- No real service and no real phone: the limits of the mailbox service are
  the settings of the mediator that runs today; the largest document it
  takes was not measured, and a piece is 60,000 characters by assumption.
- What time tells the service that sees a message arrive and, soon after, a
  write to three relations: the same question as in `RECOVERY.md`, not run
  again.
- That the phone goes on in her relations with what it found, and what a
  removed device of her own can lay in the copy: `RECOVERY.md`.
- A keeper who is handed more than he wants to carry, and who pays for it.
- Two new phones that know nothing of each other: both have the copy with
  `pickup`; neither learns of the other.
- More than eight keepers in a life with `pickup`: there is no address left.
- A stranger with many sender addresses at one address of a keeper: the
  limit of the service counts per sender.
- Groups.
