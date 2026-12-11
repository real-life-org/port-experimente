# A second holder over the same seed

Status: a measurement, not a specification. Fifteen scenarios run against
the published library (`@real-life/trust-protocol` 0.42.0); the result is
data (`second-holder.expected.json`), and the statements below are tests
(`tests/own-devices-second-holder.test.ts`). Nothing here is in the library
or in an application.

It belongs to the bench of [one message](MESSAGES.md) and [one
login](LOGINS.md) on two devices, and comes before the pairing of a second
device.

## What it is for

The library says never to give one seed to two stores. Pairing a laptop
will do exactly that: the laptop gets the phone's seed and a copy of the
phone's store. This measures what such a laptop gives out by itself, before
any rule about it is written: when the library resumes, and when a document
of a friend arrives. The first slice in the library is to make the laptop a
device that follows (it reads, answers messages and logs in). What a human
does on it can be locked in an application; what leaves without a human
cannot. That list is what this page is for.

## How it is measured

A phone (T) and a friend (B) met. The phone is brought to a state: at rest,
or with something open (a document produced and not yet given to the
carrier; a document delivered and not yet acknowledged; a question that
waits for the person). The store is copied to a laptop (L) whose clock is
13 seconds ahead. Then something happens, everything is delivered until
nothing moves, and five more days are observed, one step of the clock per
day. Every scenario runs three times:

| Run | |
|---|---|
| one | no laptop: the measure |
| alone | the laptop runs and the phone is off |
| both | both run; the carrier hands an envelope to every device that holds its address, the phone first |

For every document the laptop sends, the run says whether it is, byte for
byte, a document the phone sent, or a document of the laptop's own. What
each side refuses is recorded with its reason. What the friend shows in the
end (contacts with verification and trust, groups, inbox, open questions)
is compared with the run with one device.

## What it shows

**The copy alone is a whole device.** With the phone off, nothing is
refused in any scenario, and the friend ends as with one device: the laptop
delivers what the phone had in its hand, answers, accepts and confirms.

**With both running the friend ends as with one device, in every
scenario.** No second document had a second effect at the friend. Where
both devices issued an invitation, the friend held two and accepted both,
and is one member of one group.

**The only document of the phone the laptop sends again is an
acknowledgement.** Everything else the laptop produces is a document of its
own for the same cause.

**Of those the friend refuses six kinds and takes four.**

| The laptop's own document | At the friend | Afterwards |
|---|---|---|
| `star` | refused, RLTP-TRU-5150 | sent again every day |
| `group-star` | refused, RLTP-TRU-5150 | sent again every day |
| `anchor-mapping` (trust) | refused, RLTP-TRU-6270 | sent again every day |
| `membership-prelude-reply` | refused, RLTP-MT-3965 | sent again every day |
| `x-access-page` (a page of a group's log) | refused | sent again every day |
| `continuity-probe` | refused, RLTP-TRU-6700 | |
| `delivery-ack` | taken | |
| `profile` | taken | |
| `membership-invite` | taken: the friend holds two invitations | |
| `x-membership-welcome` | taken | |

**A device refuses the friend's answer to its sister's document.** The
laptop refuses an acknowledgement, a page of the group's log, a request for
the log, a welcome and an acceptance that answer what the phone sent; the phone refuses an
acknowledgement and an acceptance that answer what the laptop sent. So
after the person accepted an invitation, or confirmed an encounter, on the
phone, the laptop does not show it: it still holds the question, is not a
member, and holds the contact as not confirmed. Three scenarios end with
the two devices showing different things.

## What follows for a device that follows

Measured, not yet a rule:

- It may acknowledge. Its acknowledgement for a document both devices took
  is the phone's very document.
- It may write and take messages (the first cut).
- Everything else it would produce by itself has to be held back: the star
  and the group star, the trust document, the answer to a prelude, a page
  of a group's log, the continuity probe; and the three the friend takes
  (profile, invitation, welcome), because a second one is a second act of
  the person. Held back, not dropped: where the phone is off for good, the
  laptop is the one that has to send them (the run `alone`).
- It does not learn from the carrier what the phone decided. A decision of
  the phone reaches it only through the log of the person's own devices;
  the friend's answers to the phone's documents are refused on the laptop.
  That is the first cut's finding again, for every kind of document.

## What this does not show

- **The encounter the application uses** (shared-connect), the vouching and
  the introduction, a change of an anchor, a merge of two contacts. The
  scenarios are those of the earlier measurement against 0.19.0
  (`../alltag/NOTES.md`), with the phone at rest and with something open.
- **Two acts of the person, one on each device.** Here the person acts on
  one device at a time; the earlier measurement has the two-act cases.
- **A real carrier.** The stand-in hands an envelope to every device that
  holds its address; what the mediator does with two devices at one address
  is measured in `trust-protocol#207`.
- **More than five days**, more than one friend, a group with a third
  member.
- **Which field of the copied state causes which document.** The copy is
  the whole store. A rule per field is the next step, with the pairing.
