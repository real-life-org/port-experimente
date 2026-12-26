# Two devices of one member in today's group log

A bench over the library's own group log (`group.ts`, runs in `tests/log-group.test.ts`). Groups stay on today's
group log for now. A member stands there with one key, and every device of the person derives it. So when two
devices of a person write at the same time, one key writes beside itself. The question is whether the log
carries that, and what the other members read from it.

Nothing of the group log is modelled. Entries are signed, taken in, read and exchanged by the functions of
`access` in `@real-life/trust-protocol` 0.51.0 (`opUnsigned`, `signEnvelope`, `admit`, `materialize`, `intake`,
`pageOf`, `forwards`, `noteUnavailable`, `stillWanted`). The bench adds two things the library has no word for:

- a **device**: a replica of its own together with the member's key. Two devices of a person are two replicas
  with the same key. A second device starts from all the first one holds;
- the reading **beside itself**: two accepted entries of one author, neither of which stands before the other.

Three answers where something is read: `yes`, `no`, `undetermined`. Whether a person is a member is
`undetermined` while entries wait in the replica (one may be a leave or an admission). Whether a log shows
entries of a member beside each other is `undetermined` where no two accepted entries of the member stand beside
each other and an entry of the member waits.

## What the log carries

| Both devices, neither knowing the other's entry | What every replica comes to |
|---|---|
| admit two people | both admissions count, both people are members; the next entry of either device stands after both |
| admit the same person, each with documents of its own | one member, both admissions count, the smaller id names the admission |
| admit the same person with the same documents from the same place | one entry (the same id); the second arrival is a duplicate |
| the same, from two places | both count beside each other. Written after the other, the second does not count |
| leave | from the same place one entry; from two places both stand; the person is out |

Thirty-three devices of one member that each admit one person give thirty-three heads. The next entry names
thirty-two of them and is taken in.

Forty plays with a phone and a laptop of the founder and one device each of two other members, who admit people
and ask each other in a random order: three replicas that take the entries in three random orders come to the
same members, verdicts and heads, and hold nothing back. In some plays the two devices wrote beside each other,
in others not.

## Where two devices change what happens

**One device left, the other does not know yet.** The laptop goes on admitting people. Its entries stand beside
the leave, so they count: the people it admits are members on every replica, and the person who admitted them is
not. This lasts until the laptop takes the leave in; from then on what it writes is held back (`ineligible`) on
its own replica and on the others. With one device this does not come about: after its own leave the device
stands after it. (A member who writes at an old place on purpose gets the same result; that is a property of the
log as it is, not of devices. Two devices bring it about without anyone meaning to.)

**The only member leaves on the phone while the laptop admits someone.** The group is dissolved. The admission
counts, and the admitted person is no member.

**An entry of one device does not reach the other by being passed on.** Who takes an entry in passes it to the
members it invited or was invited by, and never back to the contact it came from. Both devices of a person are
one contact. The laptop gets the phone's entry when it asks a contact for what it lacks: the answer carries it,
and both devices stand the same. An answer of five pages does the same: the laptop takes every page.

**A request for a missing parent is answered by the device that lacks it.** A contact holds an entry of the
laptop whose parent did not arrive, and asks the person for the parent by name. If the laptop answers, the parent
arrives and both entries are taken in. If the phone answers, it does not hold the parent; the contact notes that
this contact lacks it and does not ask that contact for it by name again. Later entries of the laptop are held
back as well, and no request goes out for them. What heals it is a request for everything the contact lacks,
answered by the laptop. Until then the contact cannot say whether the person is a member.

## What the members read

Every member holds the log. When two devices of a member wrote apart, every member who holds both entries reads
them as entries of one member beside each other, and which entries they are. The sign stays in the log.

It is a sign, not proof of two devices. An entry names at most thirty-two heads (`PREV_MAX`). A device that
writes on a log with more heads than that names the first thirty-two in the order of their ids, and its own last
entry may be the one left out. Run with one device per member, each of whom admits one person from the same
place, after which the member whose entry sorts last takes all the others in and writes again:

| Members, each with one device | Heads before it writes | Its own last entry among those it names | Its entries beside each other |
|---|---|---|---|
| 32 | 32 | yes | no |
| 33 | 33 | no | yes |

Below that the sign does not come from one device: in forty plays in which every member has one device and the
log never has more than three heads, no log shows a member beside itself, in any order of arrival. A member who
writes at an old place on purpose leaves the same sign.

The log names one member. Nothing in an entry tells the devices apart: the author is the member's key and so is
the one signature. An entry of a device the person has removed is therefore taken in like any other; the removal
is written in the person's own log, and the group log has no entry for it.

## What follows

1. Today's group log carries two devices of a member that write at the same time. No change to it is needed for
   that.
2. Members of a group can see entries of one member beside each other. While the log has no more than
   thirty-two heads, an honest member with one device does not leave that sign, so it points to a second device
   (or to a member who wrote at an old place on purpose); with more heads it says nothing. It never says which
   devices. (The member key is one per group, so the sign does not reach across groups; that is not run here.)
   Devices are meant to be invisible to contacts; here they are not always. Two ways keep the sign
   rare, neither removes it: a device asks for what it lacks before it writes in a group, and the devices of a
   person tell each other their group entries. Whether the sign is acceptable while groups stay on this log is a
   question for the person who decides.
3. A device has to get the entries of the person's other devices from somewhere, because the group does not send
   them back. Either it asks a contact of the group before it writes and at intervals, or the devices carry their
   group entries to each other.
4. A leave has to reach the person's other devices before they write in the group again. While it has not, they
   admit people into a group the person has left.
5. A request for a parent by name should be answered by a device that holds it, or the asking side should not
   take "this contact lacks it" from one device as an answer for the person. Which device of a person answers a
   request is decided where reception is built.
6. A removed device can write in every group of the person, as long as groups stay on this log.

## Not modelled

- The holder: how a device comes to hold a group at all, the prompt of an invitation on two devices, the welcome.
  The library's own baseline has these as rows M1 to M8 (`lib/test/multi-device-baseline.test.mjs`), seven of
  them red.
- Delivery: whether an entry sent to a person reaches one device or all of them.
- Reading and writing group content, and the content key.
- A member who writes beside itself on purpose.

## Falsified

Nineteen changes to `group.ts`, each of which turns at least one run red: what stands before an entry read from
the direct parents only; beside itself for any author; beside read in one direction; never `undetermined` in
either reading; any waiting entry counted for the member; a waiting entry read before the accepted ones; nothing
noted after a last page; a page not taken as an answer; a request that names nothing it has; an entry written at
the genesis; an entry not taken in by its own device; the source forgotten when passing on; an arrival taken as an
answer; the reserve read at another time; the request read for another contact; only the first page of an answer taken; an own entry written as if a
contact had sent it; what is held back left out of how a replica stands.
