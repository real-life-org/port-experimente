# A star in pages: two and three devices of the sender

Second part of the bench in `PAGES.md`. The sender has several devices with the same seed. Each admits and removes
contacts and issues versions from what it knows; devices exchange what they know when they **meet** (in the target
design: through the person's log). No document carries a counter or a name of a device.

Run: `npx vitest run tests/star-pages-devices.test.ts`

## What a meeting gives both devices

- the list: per anchor the higher count of admitting and removing;
- every version either has issued, with its page, its anchors and what it replaced;
- the pages as the finer of the two (a page one of them has split is split);
- per page what either stood at, without what one of these versions replaced;
- what either was told to name again.

A page then stands at one version, or at several: the next version replaces them all, and both devices issue the
same document for it.

## Observations

| Observation | Outcome |
|---|---|
| Two devices that have not met each admit a contact: the receiver shows what either knows, in both orders of arrival | yes |
| Told of the other's version, a device that knows of other devices waits | yes |
| Two devices that have met issue the same document for the same list; the receiver takes the second as a copy and tells nothing | yes |
| A device that is behind meets the one that issued: neither issues anything | yes |
| What one was told to name again, the other names too, with the same document | yes |
| One device splits a page, the other changes the page from before the split: after they met, both halves replace it | yes |
| 2 and 3 devices, any order of 28 steps (contacts come and go on any device, devices meet in pairs, any envelope arrives at any time and again, receiver and first device backed up and restored; 80 generated orders each), then all meet and everything arrives: the receiver shows their one list, and never holds a version beside versions that replace it | yes |
| 2 and 3 devices that only admit and never meet (40 generated orders each): the receiver shows what any of them knows | yes |
| A device that is behind does not bring back a contact another device removed | **no, named limit**: it stays in the union until the devices have met and one version replaces both |
| A device restored from a backup that knows of the other: the receiver keeps what the other sent | yes |
| The same, but the device believes it is the only one | **no, named limit**: it replaces what the other sent; after the two have met the receiver shows the list again |
| A device issues a version and is restored before it meets another: the version, which no device remembers, is replaced | yes, once every device has looked (see below) |
| Acknowledgements; "issued" and "owes delivery" as two facts; a device that is added or removed | undetermined, not built |

Falsified forms seen to fail: the name of the device goes into the version (two documents for one list, and the
receiver reports them); a version the receiver still holds is not named again; a version names nothing it replaces;
the receiver never tells.

## What this part changed in the proposal

**A version no device remembers.** A device issues a version, it arrives, and the device is restored from a backup
before it has met another. The receiver holds the version; every device is told of it, knows of other devices and
waits for the one that issued it. None did, as far as any of them knows. The generated orders found this (it did not
come to an end). The rule here: a device notes a version it was told of and does not know; when devices meet they
join their notes, and when every device of the person has looked and none knows it, the pages it lies on replace
it. This needs the device to know how many devices there are, which the person's log gives in the target design.
