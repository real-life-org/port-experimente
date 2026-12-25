# What the one who runs the carrier can tell

A person has several devices and several relations, and one carrier. The
principle: the one who runs a service cannot put a person's relations
together. This bench asks what the operator of the carrier can read from
what it sees anyway, apart from any field of the protocol
(`operator.ts`, `tests/log-operator.test.ts`).

## The model

It is a model, not the mediator, and has no real holders.

- For every relation an address at the carrier: the friend deposits there,
  the person's devices fetch there. Between each two devices of a person a
  line in each direction, on which a device passes on what it took.
- The carrier notes every request: the time, deposit or fetch, the
  address, the bytes, and where the request came from as far as it sees.
- In a period (an hour) a friend writes on a relation with a chance of
  three in ten; every device fetches every address of the person once. The
  device whose fetch comes first takes the document and passes it on.

Three things are varied:

| | the plain way | the other way |
|---|---|---|
| when a device fetches | all its addresses in one go | each address at a time of its own |
| where its requests come from, as the carrier sees it | one place per device | nothing in common between two addresses |
| how it passes on what it took | at once, as large as it is | one document of one size per period on every line, at a time of its own, filled or empty |

The operator reads its notes three ways and names the addresses it holds
to be one person's: **by a field** (fetches that share an origin, or
anything carried in the clear), **by time** (two addresses asked for within
two seconds of each other in half of the periods), **by size** (a fetch
that brought bytes, and within five seconds a deposit elsewhere of that
size plus a fixed wrap, twice). The bench compares with what is so.

## What was run

Forty persons, two devices and three relations each, two days, three
seeds; 120 pairs of relations belong to one person. "Plain" is how a
device would do it without a thought; none of it is a field of the
protocol.

| Run | Outcome |
|---|---|
| All eight combinations of the three things. | Each plain way lets the operator put **all** relations of every person together, with no wrong pair, by its own reading: one origin by a field, one go by time, passing on at once by size. Each reading holds nothing where its plain way is taken away, whatever the other two are. |
| All three taken away. | None of the three readings holds a pair. Read more loosely (a minute, a tenth of the periods), the operator holds every pair there is, so it is right exactly as often as pairs drawn blindly. |
| Counter-check: all three taken away, and an identifier of the device in the clear on every fetch. | The reading by a field puts everything together again. So the bench does see a shared identifier where there is one. |
| How many devices? | The operator counts them, with all three taken away too: every device fetches every address, so fetches per period at an address is the number of devices. |

## Where each of the three stands

No field of the model joins two relations. What joins them lies outside
the fields, and the three are not of one kind:

| | what the operator uses | standing |
|---|---|---|
| requests from one place | the network address | **named limit** of the principle, not a breach (author, 22 Dec 2026: the principle holds for the protocol, the network level is a named limit) |
| all addresses fetched in one go | the time of requests | **named limit** (the same decision; 23 Dec 2026: a device may ask for its accounts together) |
| the number of devices | fetches per address | **named limit** (the same decisions; hiding devices is a goal, not the principle) |
| passing on between a person's devices | taken apart below | **new, not covered by a decision** |

Passing on, taken apart (`passing on taken apart …`), with the other two
taken away:

| how a device passes on | by what follows a fetch in time | by size |
|---|---|---|
| at once, as large as it is | all relations of every person | all |
| at once, every document of one size | all | nothing |
| at a time of its own within the next hour, as large as it is | nothing | all (read over an hour, three matches; with two, all and a few pairs that are not) |
| one document of one size per period, at a time of its own | nothing | nothing |

So passing on shows in two ways, and either alone is enough. One is a
pattern in time: a deposit that follows a fetch at once. That is of the
kind of the named limit. The other is the **size of the document a device
deposits**, which is something the protocol hands to the carrier: a
document between devices that is as large as what was taken says which
relation it came from, whenever it is sent. For the draft of the personal
log this means: documents between a person's devices have one size (or a
few fixed sizes), whatever they carry. That is a property of the design,
not of the network.

## What it costs

One person, two devices, 300 relations, two days (per device and day):

| | fetches | requests the carrier can tell apart | documents passed on | bytes passed on |
|---|---|---|---|---|
| plain | 7224 | 24 | 1098 | 1 379 688 |
| the other way, one document a period | 7224 | 7224 | 24 | 98 304 |
| the other way, sixteen a period | 7224 | 7224 | 384 | 1 572 864 |

Fetching each address on its own is the same number of fetches; each is a
request of its own. Passing on in one size carries only if a device
deposits enough: with one document an hour what was taken piles up on the
device (4.4 MB after two days, the oldest waiting for just over 45
hours); with sixteen no document waited more than an hour during the run,
for about 1.1 times the bytes of the plain way. The run ends after 48
hours: 40 072 bytes taken in its last hour were then still waiting, and
when they would be passed on the run does not say. The amount is then
fixed by the busiest hour one plans for, not by what is written.

Every run is checked as a whole (`astray`): each fetch brought exactly
what was deposited at its address since the fetch before it. What is
deposited waits at the carrier until it is fetched, across hours; the
model lets nothing expire.

## Limits

- **The three readings are three, not all.** "Holds nothing" is said of
  these readings at these thresholds and of the looser ones named above. A
  reading over weeks, or one that uses when a device is awake at all, is
  not tried.
- **How a device comes to have nothing in common** in where its requests
  come from is not modelled. The model only says what the operator can do
  if it sees one place per device, and that it then needs nothing else.
- **The number of devices shows.** Hiding it would need every person to
  fetch as if with a fixed number of devices; not tried.
- **Fetches are once per period per device.** A device that is woken, or
  fetches more often when the person is active, is not modelled.
- The friend's side is not looked at: every deposit of a friend comes from
  a place of its own.
- Taking a new device in (`HANDOVER.md`) and the addresses a new device
  opens afterwards are not looked at here.
- Sizes and the chance of three in ten are set, not measured.
