# From facts to a holder that stands

`RESULT.md` showed that a second device takes over what an act changed, not the act. This bench asks what is
still missing after that: two devices change different things apart, each takes the other's facts, and then the
holder of the library has to stand: its own checks hold, nothing is owed that nobody sends, nothing is sent that
the friend refuses, and the next real act goes through.

Real holders of the library (`rltp-recognition`), opened on real state. The log of facts is the bench's
(`log-foundation/graph.ts`). Code: `derive.ts`, runs: `tests/log-derive.test.ts` (17 runs).

## What a device writes down

After an act the device reads off its holder what changed (`factsOf`) and writes it as **one entry**:

| fact | what it says |
|---|---|
| `name:<contact>` | the name the person gave |
| `class:<contact>:<class>` | what she set a class to; trust is `anchorMapping` set to `on` |
| `blocked:<relationship>` | whether she blocked it |
| `profile` | her profile with its revision |
| `gone:<contact>` | she removed the contact |
| `out:<relationship>:<tuple>` | the mapping the device issued for the friend: its count and the document |

What each fact is now is what its last entry in the order of the log says (`standing`), the same on every device.

## What a device does with the facts of the other

`withFacts` puts each fact into the holder's state where what it names is there, then runs the library's own
rules over the step from the state before to the state with the facts (`followClasses`, and the rule of the
profile, 6455). `standingHolder` opens a holder on the result and removes, with the library's own removal, the
contacts the log says are gone.

## What the runs show

**1. Three kinds of state, not one.** Facts are taken over. What follows from them is worked out on each device,
because it stood on no device: the phone changed the profile and had no class on, the laptop turned the class on
and had no profile, and neither owed Bea anything. After they hear of each other both owe her the profile. A
device that puts the facts and works nothing out fails the library's check (`[owed]`: on, not out, not owed), and
Bea never hears of the profile.

**2. What a device issued is a fact.** The laptop gives trust and issues the mapping at count 1. If the phone
takes only "trust is on", the library's rule opens the duty there as well, the phone issues its own mapping at
count 1, and Bea refuses it (`RLTP-TRU-6270`: same count, another document). The phone then holds as issued what
Bea never took, and the library's checks on either device see nothing wrong. With the issued document as a fact
the phone holds the laptop's mapping as out, owes nothing, and Bea refuses nothing. The phone hands out no
mapping at all: the runs look at every document a device hands out for Bea (with the act, when its holder is
opened on the facts, when asked again) and at every one that reaches her, a copy she knows already included.

**3. The facts of an act arrive together.** The class and the issued document are one entry. Written one by one,
a device that has the first without the second issues again (finding 2).

**4. A fact that names what is gone changes nothing.** The phone removed Bea, the laptop blocked her. The block
stays in the log; on the phone it names no relationship and is not put (put anyway, the library's check
`[messages]` fails). The laptop removes her with the library's removal, which takes the block with it. Both
devices go on acting.

**5. Who sends a duty that followed, where the document carries no count of its own device.** For the profile
both devices send. Bea takes the second as a repeat: same revision, same body. The bench records this as what
happens today, not as the rule to build.

## Named limit: both devices issue apart

Both give trust before they hear of each other. Each issues a mapping at count 1; the two differ only in the
time of issue. Bea takes the one that arrives first and refuses the other. Taking the facts does not mend it: the
device whose document was refused still holds it as issued (`issuedAgrees` says `no`). What Bea shows is right
here, because the content is the same. It will not be where the content differs. A build has to settle it: one
device per relationship issues, or the count is taken from the log and the later of two issues again above it.

`issuedAgrees` has three outcomes: `yes` (every device holds as issued what the friend took), `no` (a device
holds as issued, at a count the friend has reached, another document), `undetermined` (the friend has not
reached the count yet). Documents are compared by what they hold, not by the order of their fields.

## Checked the wrong way round

Each rule was falsified once and at least one run turned red (30 falsifications): the six kinds of fact not read
off the act; the first entry of a fact standing instead of the last; the issued document ignored, put at an
equal count, the duty opened beside it; no duty opened at all; a block put whatever it names, not reported, never
put; nothing following; name, class, profile not put; the profile duty missing, opened beside the class duty,
opened with the class off, opened without a new revision; removed contacts staying; the four ways to get
`issuedAgrees` wrong; the first hand-out of an opened holder dropped; the facts of an act written one by one; documents compared
field order and all. A run of its own shows that a copy handed out by the device that took the facts over is
seen.

## Not shown here

- Issued documents other than the mapping (the profile, receipts) are not written as facts; finding 5 is why it
  did not hurt in these runs.
- A receipt that arrives before the outgoing document is known, the loss of the state that is not in the log,
  and the removal of the device that founded a relationship after another device went on: no run yet.
- Two devices taking over apart after a removal: `ANSWER.md`.
- One friend, one relationship, two devices.
