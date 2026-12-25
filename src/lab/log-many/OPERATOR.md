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
seeds; 120 pairs of relations belong to one person.

| Run | Outcome |
|---|---|
| All eight combinations of the three things. | Each plain way lets the operator put **all** relations of every person together, with no wrong pair, by its own reading: one origin by a field, one go by time, passing on at once by size. Each reading holds nothing where its plain way is taken away, whatever the other two are. |
| All three taken away. | None of the three readings holds a pair. Read more loosely (a minute, a tenth of the periods), the operator holds pairs that are right no more often than pairs drawn blindly. |
| Counter-check: all three taken away, and an identifier of the device in the clear on every fetch. | The reading by a field puts everything together again. So the bench does see a shared identifier where there is one. |
| How many devices? | The operator counts them, with all three taken away too: every device fetches every address, so fetches per period at an address is the number of devices. |

So for the principle: no field of the model joins two relations, and that
is not enough. Whether the operator can join them hangs on three choices
outside the fields, and each one alone gives the whole answer away.

## What it costs

One person, two devices, 300 relations, two days (per device and day):

| | fetches | requests the carrier can tell apart | documents passed on | bytes passed on |
|---|---|---|---|---|
| plain | 7224 | 24 | 755 | 934 457 |
| the other way, one document a period | 7224 | 7224 | 24 | 98 304 |
| the other way, sixteen a period | 7224 | 7224 | 384 | 1 572 864 |

Fetching each address on its own is the same number of fetches; each is a
request of its own. Passing on in one size carries only if a device
deposits enough: with one document an hour what was taken piles up on the
device (over 2 MB after two days, the oldest 44 hours old); with sixteen
it is passed on within the next hour, for about 1.7 times the bytes of the
plain way. The amount is then fixed by the busiest hour one plans for,
not by what is written.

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
