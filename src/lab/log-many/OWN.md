# A receipt for what another device of the person sent

The person has a phone and a laptop. The laptop writes Bea a note. Bea gives one receipt for it, and that receipt
reaches the phone, not the laptop. Then the laptop is gone. Does the phone come to know that Bea has the note,
and if there is no receipt, can the note still be handed to Bea again?

Real holders of the library (0.52.0), with its stock of the person's own devices (`takeOwn`, `ownSent`,
experimental there). Code: `own.ts`, runs: `tests/log-own.test.ts`.

Every question has three answers. `receiptFor(holder, device, act)`: `yes`, the stock holds Bea's receipt for
what that device sent by that act; `undetermined`, the stock knows it and has no receipt for it; `no`, it does
not know it. The stock keeps a row for each device and act. Laptop and tablet each write a note by an act of the
same name and only the laptop's reaches Bea: `yes` for the laptop's, `undetermined` for the tablet's.

## The receipt comes first

The phone has admitted the laptop. Bea's receipt arrives before the phone knows anything of the note.

- The phone takes the receipt (`unique`) and keeps it. It still answers `no`: it does not know the act.
- The phone is opened anew over what it stored. The receipt is still there.
- The laptop's sent record arrives: `undetermined`. The record alone does not settle it.
- The original envelope arrives: `yes`. Bea did nothing more, and the laptop was never asked again.
- In the other order (sent record and original first, receipt last) the answer is `undetermined`, then `yes`.
- The phone made no outbox item of the laptop's note. `arrivedFor`, which reads the outbox, says `no` for the
  same document. A holder that reads only its outbox does not see this delivery.

A phone that has not admitted the laptop refuses the receipt (`failed`) and keeps nothing of it. With the sent
record and the original later it knows the note and not that Bea has it: `undetermined`.

## How long an early receipt is kept

The sent record comes 29 days after the receipt: `yes`. It comes 31 days after: `undetermined`. The phone then
does not know that Bea has the note, although she gave her receipt, and it does not come to know: handed the
original again, Bea knows the note (`duplicate-known`) and gives the same receipt as before, which the phone
knows too (`duplicate-known`). The answer stays `undetermined`, also after the phone is opened anew. (Where the
phone never saw the first receipt, the repetition helps: below.)

## The rows format cannot store the early receipt

On the rows format of 0.52.0 the holder throws when it takes the early receipt (the row key is too long). The
admission is kept, the receipt is not. The runs above therefore use the one-value store. This is an observation
about 0.52.0, not a rule.

## No receipt

The laptop is gone and the phone has the sent record and the original, no receipt: `undetermined`.

- The original is in the phone's stock, byte for byte, under the hash of the envelope.
- The holder does not send it by itself: asked every day for 31 days, it hands out nothing with this digest.
- Handed to Bea again by the caller: if she never had the note she takes it (`unique`); if she had it and her
  receipt was lost she answers `duplicate-known`. In both cases she gives a receipt, the phone takes it, and
  the answer is `yes`. Bea has the note once.

So the repetition is possible and harmless, and nobody does it unless the app does.

## The receiving side after a loss

Bea's note reached the phone and the phone's receipt was lost on the way. When Bea sends the note again, the
phone gives the receipt again, Bea takes it (`delivered`), and the phone shows the note once. The same holds when
the phone meanwhile lost what is not in the log (what it owed and had ready, `lost` of `derive.ts`).

## Checked

Ten runs. Thirteen falsifications of `own.ts` each turn at least one run red: the three answers of `receiptFor`
(four ways), asking by the act or the device alone, `original` (two ways), a reopening that loses the kept receipts or the kept envelopes, a sent record
that names another envelope or another act, and an admission the device signs itself.

## Not shown

- The receipt and the stock on the rows format: 0.52.0 cannot store it.
- Who hands the original out again, and when. The library does not; the runs do it by hand.
- More than one receipt for the same document, and a receipt for a note to a contact that was removed.
- The time of 30 days is what 0.52.0 does; whether it is right is an open question.
