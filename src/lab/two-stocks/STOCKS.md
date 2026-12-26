# Two stocks of one person at one operator

Status: experiment, 26 December 2026. Nothing here is a decision or a part of
the protocol. The question (case T11, never run so far): can an existing store
hold two stocks of the same person without the operator being able to tell,
from what the protocol gives him, that they belong together?

| Store | As it is meant to be used | With all an adapter can do |
|---|---|---|
| PWS (`was-teaching-server` 0.42.2, the real server, in process) | **linked** | **not linked** by any value; by size and number only while every object fits one step of 4096 bytes and the others have as many objects |
| Data Rooms | not executable here | not executable here |

What the operator can infer from network address and time is a limit with a
name, not judged here; see "Network and time".

Code: `judge.ts` (takes a request apart, judges), `pws.ts` (the server, the
adapter, the runs). Tests: `tests/two-stocks-judge.test.ts`,
`tests/two-stocks-pws.test.ts`. The second needs Node 24 and is skipped below,
as `tests/pws.test.ts` is.

## What is run

Alice has two stocks, Bob, Carol, Dave and Erin one each, all at one server.
For each stock: a space and a collection are opened, objects written, read back
through the changes feed, a second device is let in by a grant and reads too,
and the client asks for its spaces. In every run everything written is read back
by both.

The calls are those of `src/candidates/pws`. The candidate itself is not run: it
opens a server of its own for its one group.

The two stocks of Alice are made to have something in common: the same document
goes into both, and both have five objects. The runs ask whether that can be hidden, not
how often it happens.

**As it is meant to be used** is put together from three sources. From the
service: one key per person and per device, a title for the space, a grant that
ends a month after it was made. From the candidate: object ids `<device>-<number>`, and
who wrote a frame beside the seal. Ours: the shared document is sealed once
and stored twice. The first alone is enough to link: row `key` below.

## What the server gets

Everything is noted at the socket, before the server's own code sees it.

| Request | What stands in it |
|---|---|
| `HEAD /`, `GET /service` | nothing about anybody; not signed |
| `POST /spaces/` | the key of the caller (`controller`, `keyId`), the title |
| `POST /space/<id>/` | the space, the collection, `keyId` |
| `PUT /space/<id>/frames/<object>` | the space, the object, `keyId`, the sealed frame, its hash and its size |
| `POST /space/<id>/frames/query` | the space, `keyId`, how far the feed was read |
| the same, second device | besides, the grant: who gave it (key), to whom (key), until when |
| `GET /spaces/` | `keyId`; the answer names **every space of this key** |

There is no session, no cookie and no account beside the key. On disk the key
stands in every space, collection and object (`controller`, `createdBy`).

## How it is judged

One rule: what both stocks have and no other has links them (**yes**). What
every stock has says nothing. What some of the others have too makes the
group smaller: **undetermined**. The same if there is nobody to compare with, or
if one of the others has something that could not be read where the value
or the number could stand too; a length measured from outside counts all the same. Values count wherever they stand, sizes and numbers only
at their place. What is packed in base64 is unpacked, as the server could do.

A second look knows no fields: it searches the raw text for stretches only
the two have in common. It finds nothing in the adapter run, and something in
every run in which a value links.

## Outcomes at PWS

| | Values received | Values on disk | Sizes and numbers | The server lists both together |
|---|---|---|---|---|
| As it is meant to be used, Alice's two | yes | yes | yes | yes |
| The same, Bob and Carol | no | no | no | no |
| With the adapter, Alice's two | no | no | no | no |
| The same, Bob and Carol | no | no | no | no |

As it is meant to be used, these values link: the person's key, the device's
key, the title, the device's name, the key beside the seal, the sealed document
(and its hash), and the end of the grant.

The adapter follows ten rules. Each is taken out alone, and the judgement then
says yes, at this place:

| Rule | Without it, what links |
|---|---|
| `key`: a key and a client per stock | the key: `keyId`, `controller`, on disk `createdBy`; and the server lists both spaces together |
| `space`: a space per stock | the space id, in every address (and the key: a space has one controller) |
| `deviceKey`: a second device has a key per stock | that key: `keyId`, and `controller` in the grant |
| `expiry`: a grant ends at the end of a day | the second at which both end, if both were given in one go |
| `title`: every space has the same title | the title |
| `ids`: objects are named at random | the device's name in the object id |
| `writer`: who wrote stands inside the seal | the device's name and its key in the body |
| `sealing`: what goes into both is sealed for each | the same bytes, and their hash |
| `size`: objects are filled up to 4096 bytes | the length of the one document |
| `count`: the number is filled up to 8 | the number of objects, the bytes in all, the position in the feed |

What it costs in the runs: 44 KB per stock instead of 3 to 11 KB, and a key per
stock to keep.

## What the adapter cannot do

- **Filling up leaves the step to be seen.** An object is filled up to a
  multiple of 4096 bytes. If Alice alone keeps a document of 5000 characters
  in both stocks, all six stocks having eight objects, the size of that object
  and the bytes in all link her two stocks. Hidden is the size within a step,
  not the step.
- **Sizes and numbers are hidden only among others who have as many.** With
  sixteen objects in both stocks of Alice and eight in all others, the number links
  them. If Bob has sixteen too, it is undetermined.
- A size is a weaker sign than a key: if Bob and Carol keep the same leaflet
  and nothing is filled up, the judgement says yes for two different persons.
- **A token per person links.** The server can ask for a token before it opens a
  space. With its own check, one token for everybody, nothing links. With a token per
  person (its hook for a check of the operator's) the token links Alice's stocks at the
  opening, with all ten rules kept. An operator who hands out accounts can link.
- If objects are named by the kind of phone, and one other has the same kind: undetermined.

## Network and time

Noted, not judged:

- With a key and a client per stock, two stocks served one after the other by the
  same process came over **the same connection** (seen with Bob and Carol, who
  share a process only in the bench). A person's two stocks would do the same unless
  the app keeps connections apart. The adapter here does not.
- Address: all runs come from one machine. The time of each request is in the
  signature, the `Date` header and on disk.

## Data Rooms: not executable

Missing on this machine:

- the services: the `vtc`, `vta` and `pnm` programs are not there, and nor is the build
  directory they came from;
- `/tmp/vdr`, with the room (`e16/room.json`) and the admitted members; it lay in
  memory and went with a reboot;
- in this repository, the WebAssembly of the member (`src/candidates/datarooms/pkg`
  has only the types; it is not checked in).

What it takes: build the services (noted at the last build: 49 and 27 and 18
minutes, 7 GB), provision them, put the WebAssembly in place, and then a
bench with **two rooms**; so far there was one room, shared by all runs. The VTI
source also has a smaller host, `room-host`; not tried.

From reading the VTI source (`6c57452a`), **not run**, what a bench would have to
look at:

- Every request carries the DID of who acts and her credentials for the room. A room
  for which the host does not learn who acts (`private`) is refused by the host:
  the proof it needs is not settled.
- A room is opened with an `ownerDid`, and the VTC looks up whether that DID
  is a member of its community. An owner with two rooms would need two
  memberships.
- The client library makes a DID (`did:key`) at will, and one per room looks possible.

## Not checked

- Values that belong together without being equal: a key derived from another,
  a title in the same style.
- How the requests are spread: how often each stock is read, in what order.
- What all have in common because they use one program here (`user-agent`, the names
  of fields). An operator with several kinds of client can tell those apart.
- That the second device of a stock belongs to it: the grant says so openly.
- Other persons as readers of a stock, the export of a space, copies on
  another server, attachments, deleting.
- The size of a request for the feed: it depends on a mark the server makes itself.
- Other servers of the same kind, and later versions than the one pinned here.
