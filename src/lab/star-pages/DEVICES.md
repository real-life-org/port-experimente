# A star in pages: two and three devices of the sender

Second part of the bench in `PAGES.md`. The sender has several devices with the same seed. Each admits and removes
contacts and issues versions from what it knows. A device **learns** what another knows (in the target design: it
reads the other's entries in a log); this flows in one direction at a time. Two devices have **met** when each has
learned from the other. No document carries a counter or a name of a device.

Run: `npx vitest run tests/star-pages-devices.test.ts`

## What a device learns from another

- the list: per anchor the higher count of admitting and removing;
- every version either has issued, with its page, its anchors and what it replaced;
- the pages as the finer of the two (a page one of them has split is split);
- per page what either stood at, without what one of these versions replaced;
- what either was told to name again.

A page then stands at one version, or at several: the next version replaces them all, and two devices that have
met issue the same document for it.

## What this needs from the log

Annotated by the session that designs several devices (2026-12-26); assumptions, nothing built:

- the versions a device has issued, per relationship (page, anchors, what each replaced);
- **what the receiver told a device**: "name this version again" and "I hold a version you do not know". A second
  device learns it only if it is an entry in the log of the relationship, like an acknowledgement;
- the note "I do not know this version" as an entry of each device, written with its key (the name of the device
  stays in the private log);
- the number of devices the person has now. A device that was removed does not count; a restored device has an old
  directory and counts too few, which is the limit "believes it is the only one".

## Observations

| Observation | Outcome |
|---|---|
| Two devices that have not met each admit a contact: the receiver shows what either knows, in both orders of arrival | yes |
| Told of the other's version, a device that knows of other devices waits | yes |
| Two devices that have met issue the same document for the same list; the receiver takes the second as a copy and tells nothing | yes |
| A device that is behind meets the one that issued: neither issues anything | yes |
| What one was told to name again, the other names too, with the same document | yes |
| One device splits a page, the other changes the page from before the split: after they met, both halves replace it | yes |
| One device learns from the other and the other learns nothing: the first replaces both versions; the second's next version stands beside until it has learned too | yes |
| 2 and 3 devices, any order of 28 steps (contacts come and go on any device, devices meet in pairs or one learns from another, any envelope arrives at any time and again, receiver and first device backed up and restored; 80 generated orders each), then all meet and everything arrives: the receiver shows their one list, and never holds a version beside versions that replace it | yes |
| 2 and 3 devices that only admit and never meet (40 generated orders each): the receiver shows what any of them knows | yes |
| A device that is behind does not bring back a contact another device removed | **no, named limit**: it stays in the union until the devices have met and one version replaces both |
| A device restored from a backup that knows of the other: the receiver keeps what the other sent | yes |
| The same, but the device believes it is the only one | **no, named limit**: it replaces what the other sent; after the two have met the receiver shows the list again |
| A device issues a version and is restored before it meets another: the version, which no device remembers, is replaced | yes, once every device has looked (see below) |
| That version arrives late, after the devices have met: one settling ends at one version and the list | yes |
| The note of such a version is part of a device's backup: the same devices and fresh ones restored from it end alike | yes |
| The list of two devices follows the rule decided for the library (a removal acts on what the device had before it) | **no, limit of this bench**: the list is joined by a count per anchor as a stand-in. In the target design the list follows from the connections in the logs of the relationships; the pages do not depend on how it is joined |
| A device that issued a version is lost or removed: the version is replaced | undetermined, not built: the rule counts the devices the person has now, and without that it waits for ever |
| Acknowledgements; "issued" and "owes delivery" as two facts; a device that is added | undetermined, not built |

Falsified forms seen to fail: the name of the device goes into the version (two documents for one list, and the
receiver reports them); a version the receiver still holds is not named again; a version names nothing it replaces;
the receiver never tells.

## What this part changed in the proposal

**A version no device remembers.** A device issues a version, it arrives, and the device is restored from a backup
before it has met another. The receiver holds the version; every device is told of it, knows of other devices and
waits for the one that issued it. None did, as far as any of them knows. The generated orders found this (it did not
come to an end). The rule here: a device notes a version it was told of and does not know; when devices meet they
join their notes, and each that does not know it either says so. When every device of the person has said so, the
pages it lies on replace it. Being level with the log is not enough for this: a device that issued the version and
has not passed the entry on looks the same as one that forgot it.
