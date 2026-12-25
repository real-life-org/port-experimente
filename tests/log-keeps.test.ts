// @ts-nocheck
// What the person's log keeps for a later identifier of a relationship (src/lab/log-foundation/KEEPS.md), with
// holders of two versions of the library.
import { describe, expect, test } from 'vitest'
import * as L52 from 'rltp-recognition'
import * as T52 from 'rltp-recognition/testing'
import { create, fromJsonl, rotate, toJsonl, vh } from 'rltp-context/did-log'
import { catchUp, fetchContents } from '../src/lab/log-foundation/exchange'
import { copy, take, takeContent, write } from '../src/lab/log-foundation/graph'
import { devices, mayServe } from '../src/lab/log-foundation/rules'
import { act, applyOpen, device, LIBRARY } from '../src/lab/log-foundation/encounter'
import * as K from '../src/lab/log-foundation/keeps'
// (the library's own writer of single entries, as did-vh-relationship/form.ts uses it: it can hand the right to write on)
import { append } from '../node_modules/rltp-context/dist/did-log/log.js'

const LIB52 = { version: '0.52.0', createHolder: L52.createHolder, randomEntropy: L52.randomEntropy, seedKeys: L52.seedKeys, InMemoryStore: T52.InMemoryStore, memoryLog: T52.memoryLog }
/** runs an observation and returns its outcome with its reason */
const run = async (f) => { const o = await K.observe(f); console.log(`${o.outcome}: ${o.why}${o.numbers ? ' ' + JSON.stringify(o.numbers) : ''}`); return o }
const T = 120_000
/** the time entries written by hand name: later than anything the runs write (an identifier's log is read at the time its entry names) */
const WHEN = Date.parse('2026-12-01T00:00:00Z')

for (const lib of [LIBRARY, LIB52]) describe(`library ${lib.version}`, () => {
  const W = () => K.world(lib)

  describe('the tuple an identifier is opened for', () => {
    test('after an encounter on the first device, all three devices note the same tuple by the log alone (label, entry it was formed at, both anchors), and the friend holds the same anchors: yes', async () => {
      expect((await run(() => K.everyDeviceNotesTheTuple(W()))).outcome).toBe('yes')
    }, T)
    test('wrong on purpose: a device that applies the log under its own entropy notes another tuple: no', async () => {
      const o = await run(() => K.everyDeviceNotesTheTuple(W(), { ownEntropy: true }))
      expect([o.outcome, /do not note the same tuple/.test(o.why)]).toEqual(['no', true])
    }, T)
  })

  describe('opening', () => {
    test('a device that only applied the log opens the identifier under the tuple\'s anchor; the friend finds it opened by the anchor it holds; what the holder stores is the same before and after: yes', async () => {
      const o = await run(() => K.anyDeviceOpens(W()))
      expect([o.outcome, o.numbers.characters > 1130 && o.numbers.characters < 1145]).toEqual(['yes', true])   // (a signature's text is a character shorter now and then)
    }, T)
    test('wrong on purpose: the holder stores something meanwhile; the run does not say the store was the same: undetermined', async () => {
      const o = await run(() => K.anyDeviceOpens(W(), { touch: true }))
      expect([o.outcome, /not what it stored before the opening/.test(o.why)]).toEqual(['undetermined', true])
    }, T)
    test('wrong on purpose: another key of the person writes the entry; the friend holds no tuple for that key: no', async () => {
      const o = await run(() => K.anyDeviceOpens(W(), { otherKey: true }))
      expect([o.outcome, /no tuple here whose counterpart anchor opened this/.test(o.why)]).toEqual(['no', true])
    }, T)
    test('two devices open before they hear of each other, each at its own clock: every device then holds two identifiers for the one tuple, and nothing says which: no', async () => {
      const o = await run(() => K.openedApartOneIdentifier(W()))
      expect([o.outcome, o.numbers.identifiers]).toEqual(['no', 2])
    }, T)
    test('the same with the second of the first entry given: both write the same entry byte for byte, one identifier: yes', async () => {
      expect((await run(() => K.openedApartOneIdentifier(W(), { second: '2026-01-01T00:00:00Z' }))).outcome).toBe('yes')
    }, T)
    test('two openings reach the other side in either order, and a device of the person that has neither in either order: one after the first, both after the second, the same either way: yes', async () => {
      expect((await run(() => K.bothKeptInEitherOrder(W()))).outcome).toBe('yes')
    }, T)
    test('wrong on purpose: the device gets both from the first it hears; the run does not say one after the first: undetermined', async () => {
      const o = await run(() => K.bothKeptInEitherOrder(W(), { bothAtOnce: true }))
      expect([o.outcome, /after the first of the two, the device holds 2 identifiers/.test(o.why)]).toEqual(['undetermined', true])
    }, T)
    test('wrong on purpose: in one order the device never hears the second; what it reads then depends on the order: no', async () => {
      const o = await run(() => K.bothKeptInEitherOrder(W(), { oneOrderShort: true }))
      expect([o.outcome, /what a device of the person reads depends on the order/.test(o.why)]).toEqual(['no', true])
    }, T)
    test('wrong on purpose: the other side does not keep the first when it comes; the run does not say what it kept after the first: undetermined', async () => {
      const o = await run(() => K.bothKeptInEitherOrder(W(), { friendLate: true }))
      expect([o.outcome, /after the first of the two, the other side does not keep that one/.test(o.why)]).toEqual(['undetermined', true])
    }, T)
    test('wrong on purpose: the other side keeps what came first; what it keeps then depends on the order: no', async () => {
      const o = await run(() => K.bothKeptInEitherOrder(W(), { firstWins: true }))
      expect([o.outcome, /what the other side keeps depends on the order/.test(o.why)]).toEqual(['no', true])
    }, T)
  })

  describe('the other side\'s identifier', () => {
    test('one device takes it in; the other two hold it by the log alone and find it opened by the anchor they noted: yes', async () => {
      expect((await run(() => K.peerOpeningReachesEveryDevice(W()))).outcome).toBe('yes')
    }, T)
    test('wrong on purpose: another key of the friend wrote it; every device refuses it: no', async () => {
      const o = await run(() => K.peerOpeningReachesEveryDevice(W(), { otherKey: true }))
      expect([o.outcome, /not opened by the anchor of the tuple the entry names/.test(o.why)]).toEqual(['no', true])
    }, T)
    test('a device that founded and applied everything but the scan never held the tuple (its library fails on the documents) and cannot tell: undetermined', async () => {
      const o = await run(() => K.peerOpeningReachesEveryDevice(W(), { noScan: true }))
      expect([o.outcome, /verified \/ verified \/ not judged: an act that stands before the entry was not run on this device; the third device founded, did not scan, and its library failed on \d+ documents/.test(o.why)]).toEqual(['undetermined', true])
    }, T)
  })

  describe('a second encounter with the same person', () => {
    test('two tuples in one relationship with different anchors on both sides; one is in use, the same on all devices and mirrored at the friend: yes', async () => {
      const o = await run(() => K.secondEncounterOneTupleInUse(W()))
      expect(o.outcome).toBe('yes')
      // 0.51.0 sets the first aside. 0.52.0 lets a rank decide: it is the first or the second.
      if (lib.version === '0.51.0') expect(o.numbers.inUse).toBe('the second'); else expect(['the first', 'the second']).toContain(o.numbers.inUse)
    }, T)
    test('wrong on purpose: the friend\'s tuple that is set aside is read as in use; the two sides do not have the same one set aside: no', async () => {
      const o = await run(() => K.secondEncounterOneTupleInUse(W(), { friendKeepsBoth: true }))
      expect([o.outcome, /does not have the same one in use and the other set aside: 2 in use/.test(o.why)]).toEqual(['no', true])
    }, T)
    test('the key of the tuple set aside carries its identifier over to the tuple in use, written on a device that only applied the log; the friend reads the identifier it knew: yes', async () => {
      const o = await run(() => K.carriedOverToTheTupleInUse(W()))
      expect([o.outcome, o.numbers.characters > 2180 && o.numbers.characters < 2210]).toEqual(['yes', true])
    }, T)
    test('wrong on purpose: the key of the tuple in use writes the change; the writer\'s own check refuses it: no', async () => {
      const o = await run(() => K.carriedOverToTheTupleInUse(W(), { signNew: true }))
      expect([o.outcome, /proof is not by an authorized key/.test(o.why)]).toEqual(['no', true])
    }, T)
    test('wrong on purpose: a new identifier is opened for the tuple in use instead; the friend reads another identifier than it knew: no', async () => {
      const o = await run(() => K.carriedOverToTheTupleInUse(W(), { freshInstead: true }))
      expect([o.outcome, /another identifier than it knew/.test(o.why)]).toEqual(['no', true])
    }, T)
    test('two devices carry the same identifier over apart, and one goes on: two logs of two and three entries that part; every device, a device made anew and the other side keep both and read a dispute, in any order, also when an old state comes again; one line alone is no dispute: yes', async () => {
      const o = await run(() => K.twoContinuationsStayApart(W()))
      expect([o.outcome, o.numbers.heads]).toEqual(['yes', 2])
    }, T)
    test('wrong on purpose: one head is kept per identifier; the dispute is not read: no', async () => {
      const o = await run(() => K.twoContinuationsStayApart(W(), { byDid: true }))
      expect([o.outcome, /do not read two heads in dispute: 1 head\(s\), in dispute false \/ 1 head\(s\), in dispute false \/ 1 head\(s\), in dispute false \/ the other side: true/.test(o.why)]).toEqual(['no', true])
    }, T)
    test('wrong on purpose: only heads of one length count as a dispute; two logs of two and of three entries that part are not read as one: no', async () => {
      const o = await run(() => K.twoContinuationsStayApart(W(), { byLength: true }))
      expect([o.outcome, /do not read two heads in dispute: 2 head\(s\), in dispute false \/ 2 head\(s\), in dispute false \/ 1 head\(s\), in dispute false \/ the other side: true/.test(o.why)]).toEqual(['no', true])
    }, T)
    test('two devices that have the same carry over apart at the time the log gives: the same entry, byte for byte, 1000 ms after the opening; one line, no dispute, on every device, a device made anew and the other side: yes', async () => {
      const o = await run(() => K.carriedOverApartOneLine(W()))
      expect([o.outcome, o.numbers.heads, o.numbers.ms]).toEqual(['yes', 1, 1000])
    }, T)
    test('wrong on purpose: each device writes at its own clock; two entries, two heads, a dispute: no', async () => {
      const o = await run(() => K.carriedOverApartOneLine(W(), { ownClock: true }))
      expect([o.outcome, o.numbers?.heads, /wrote different entries; the devices read 2 head\(s\), in dispute true; the other side reads 1 identifier\(s\) in dispute/.test(o.why)]).toEqual(['no', 2, true])
    }, T)
    test('wrong on purpose: the other side\'s clock is ten minutes behind and it reads nothing; the run says nothing of what it keeps: undetermined', async () => {
      const o = await run(() => K.carriedOverApartOneLine(W(), { friendBehind: true }))
      expect([o.outcome, /the other side did not read a text: refused: .*versionTime is in the future/.test(o.why)]).toEqual(['undetermined', true])
    }, T)
    test('the opening lies 299 seconds ahead of the device\'s clock: the carrying over lies 300 ahead, is written and read: yes', async () => {
      const o = await run(() => K.carriedOverOnlyIfRead(W(), 299))
      expect([o.outcome, o.numbers?.ahead]).toEqual(['yes', 300])
    }, T)
    test('the opening lies 300 seconds ahead: the carrying over would lie 301 ahead; it is not written, the stock is as it was: no', async () => {
      const o = await run(() => K.carriedOverOnlyIfRead(W(), 300))
      expect([o.outcome, o.numbers?.ahead, /not written: refused: .*versionTime is in the future; the device's stock is as it was/.test(o.why)]).toEqual(['no', 301, true])
    }, T)
    test('wrong on purpose: the device writes without reading; it holds an entry it refuses itself: undetermined', async () => {
      const o = await run(() => K.carriedOverOnlyIfRead(W(), 300, { unchecked: true }))
      expect([o.outcome, /the device wrote an entry it does not read: refused: .*versionTime is in the future/.test(o.why)]).toEqual(['undetermined', true])
    }, T)
    test('carried over a second time, from the head of the first, to a third tuple: the key the identifier was opened with writes it; one line of three entries; not written to the tuple it is at: yes', async () => {
      expect((await run(() => K.carriedOverAgain(W()))).outcome).toBe('yes')
    }, T)
    test('wrong on purpose: the device does not ask whether the identifier is at the tuple already; the run says it was written: undetermined', async () => {
      const o = await run(() => K.carriedOverAgain(W(), { toItself: true }))
      expect([o.outcome, /carrying over to the tuple the identifier is at was written/.test(o.why)]).toEqual(['undetermined', true])
    }, T)
    test('wrong on purpose: the first device carries the identifier over once more too, apart; it is not one line: no', async () => {
      const o = await run(() => K.carriedOverAgain(W(), { apart: true }))
      expect([o.outcome, /one line of three entries is read as more than one head, or as in dispute/.test(o.why)]).toEqual(['no', true])
    }, T)
    test('wrong on purpose: the key of the tuple the identifier is at writes the third entry; the writer\'s own check refuses it: no', async () => {
      const o = await run(() => K.carriedOverAgain(W(), { signAt: true }))
      expect([o.outcome, /the second carrying over is refused where it is written: refused: proof is not by an authorized key/.test(o.why)]).toEqual(['no', true])
    }, T)
  })

  describe('what stood before an entry, not what stands now', () => {
    test('wrong on purpose: no device asks before it writes; the run does not say a device that asks would not write: undetermined', async () => {
      const o = await run(() => K.carriedOverAroundTheUniting(W(), { neverAsks: true }))
      expect([o.outcome, /a device that asks wrote the carrying over before/.test(o.why)]).toEqual(['undetermined', true])
    }, T)
    test('wrong on purpose: the third carrying over is written before the uniting too; the three are not read as expected: undetermined', async () => {
      const o = await run(() => K.carriedOverAroundTheUniting(W(), { tooEarly: true }))
      expect([o.outcome, /do not read the three entries as expected/.test(o.why)]).toEqual(['undetermined', true])
    }, T)
    test('wrong on purpose: once the contact is removed, entries are read by what the device noted last; the removal changes how they are read: no', async () => {
      const o = await run(() => K.carriedOverAroundTheUniting(W(), { byNowOnceRemoved: true }))
      expect([o.outcome, /removing the contact afterwards changes how the three entries are read/.test(o.why)]).toEqual(['no', true])
    }, T)
    test('wrong on purpose: the content is not missing; the device is whole and the run says so: undetermined', async () => {
      const o = await run(() => K.behindIsTold(W(), { contentHere: true }))
      expect([o.outcome, /is whole although a content is missing/.test(o.why)]).toEqual(['undetermined', true])
    }, T)
    test('carried over before the two tuples were united, beside it, and after it: only the last is verified, on every device and a device made anew, and removing the contact later changes none of it: yes', async () => {
      expect((await run(() => K.carriedOverAroundTheUniting(W()))).outcome).toBe('yes')
    }, T)
    test('wrong on purpose: entries are read by what the device noted last; the two written too early are read as verified: no', async () => {
      const o = await run(() => K.carriedOverAroundTheUniting(W(), { byNow: true }))
      expect([o.outcome, /written before, and one written beside, the uniting of the two tuples is read as verified/.test(o.why)]).toEqual(['no', true])
    }, T)
    test('a device that lacks one content stops there: it says it is not whole and says nothing of what the tuple is now; what was written before it reads; with the content it reads what the others read: yes', async () => {
      const o = await run(() => K.behindIsTold(W()))
      expect([o.outcome, o.numbers.notApplied > 0]).toEqual(['yes', true])
    }, T)
    test('wrong on purpose: the device does not ask whether it is whole; it says of a removed tuple that it is in use: no', async () => {
      const o = await run(() => K.behindIsTold(W(), { noStanding: true }))
      expect([o.outcome, /says of a tuple that was removed: in use/.test(o.why)]).toEqual(['no', true])
    }, T)
  })

  describe('decisions', () => {
    test('over the same kept entries a device takes the one, the other, leaves it open, or decides nothing: the four runs read the same entries and differ in the decision, in either order, after a removal, made anew, with a late opening: yes', async () => {
      expect((await run(() => K.sameEvidenceOtherDecisions(W()))).outcome).toBe('yes')
    }, T)
    test('wrong on purpose: only the kept entries are looked at; the four runs cannot be told apart: no', async () => {
      const o = await run(() => K.sameEvidenceOtherDecisions(W(), { claimsOnly: true }))
      expect([o.outcome, /the four runs cannot be told apart: 1 of 4 differ/.test(o.why)]).toEqual(['no', true])
    }, T)
    test('wrong on purpose: in one order the late opening never arrives; what the device made anew reads depends on the order: no', async () => {
      const o = await run(() => K.sameEvidenceOtherDecisions(W(), { oneOrderShort: true }))
      expect([o.outcome, /depends on the order the decision and the late opening came in/.test(o.why)]).toEqual(['no', true])
    }, T)
    test('two devices take two identifiers of one tuple apart: in dispute, in either order; a later decision that names the one it replaces settles it on every device and a device made anew: yes', async () => {
      expect((await run(() => K.twoDecisionsStayApart(W()))).outcome).toBe('yes')
    }, T)
    test('wrong on purpose: a dispute is looked for only among decisions on one identifier; two identifiers for one tuple are not read as one: no', async () => {
      const o = await run(() => K.twoDecisionsStayApart(W(), { byDid: true }))
      expect([o.outcome, /a device reads the matter as: taken/.test(o.why)]).toEqual(['no', true])
    }, T)
    test('wrong on purpose: the later decision names nothing it replaces; the matter stays in dispute: no', async () => {
      const o = await run(() => K.twoDecisionsStayApart(W(), { namesNothing: true }))
      expect([o.outcome, /still read as in dispute/.test(o.why)]).toEqual(['no', true])
    }, T)
  })

  describe('an identifier does not move to another contact', () => {
    for (const merged of [false, true]) {
      test(`${merged ? 'after the two contacts were merged' : 'two contacts'}: the device does not write it: no`, async () => {
        const o = await run(() => K.carriedOverToAnotherContact(W(), { merged }))
        expect([o.outcome, /the device does not write it: the two tuples are not of one relationship/.test(o.why)]).toEqual(['no', true])
      }, T)
      test(`${merged ? 'after the two contacts were merged' : 'two contacts'}, wrong on purpose: a device writes it without asking; every device refuses it: no`, async () => {
        const o = await run(() => K.carriedOverToAnotherContact(W(), { merged, wrong: { anyRelationship: true } }))
        expect([o.outcome, /written, and every device refuses it/.test(o.why)]).toEqual(['no', true])
      }, T)
    }
  })

  describe('removing and merging', () => {
    test('the contact is removed while a device is away, and that device opens once more before it comes back: every device and a device made anew read the same, verified and refused as before the removal: yes', async () => {
      expect((await run(() => K.removedContactLeavesTheRecord(W()))).outcome).toBe('yes')
    }, T)
    test('wrong on purpose: the run expects another entry than the one that removed the tuple; the devices do not read that: no', async () => {
      const o = await run(() => K.removedContactLeavesTheRecord(W(), { anotherEntry: true }))
      expect([o.outcome, /not read as those of a tuple that was removed, with the entry that removed it/.test(o.why)]).toEqual(['no', true])
    }, T)
    test('wrong on purpose: the contact is not removed; the holders still hold the tuple, and the run says so: undetermined', async () => {
      const o = await run(() => K.removedContactLeavesTheRecord(W(), { notRemoved: true }))
      expect([o.outcome, /a holder still holds the tuple: 1 \/ 1 \/ 1/.test(o.why)]).toEqual(['undetermined', true])
    }, T)
    test('two contacts are merged on the second device: both tuples are noted as before and every kept entry is read as before: yes', async () => {
      expect((await run(() => K.mergedContactsKeepTheirTuples(W()))).outcome).toBe('yes')
    }, T)
    test('wrong on purpose: after merging, the person meets one of the two again; the tuples are not as they were: no', async () => {
      const o = await run(() => K.mergedContactsKeepTheirTuples(W(), { meetAgain: true }))
      expect([o.outcome, /do not all note the two tuples as they were/.test(o.why)]).toEqual(['no', true])
    }, T)
  })

  describe('a mediator\'s declaration, filed under the counterpart\'s anchor', () => {
    test('with both identifiers kept beside the tuple, a new holder over the store of a device that only applied the log answers the introduction: yes', async () => {
      expect((await run(() => K.mediatorDeclarationStillFound(W()))).outcome).toBe('yes')
    }, T)
    test('wrong on purpose: in that store the identifier stands in the tuple in the anchor\'s place; the library finds no declaration: no', async () => {
      const o = await run(() => K.mediatorDeclarationStillFound(W(), { replace: true }))
      expect([o.outcome, /no-declaration/.test(o.why)]).toEqual(['no', true])
    }, T)
    test('that it is this one reading: with the declaration moved to stand under the identifier, the answer goes out again: yes', async () => {
      const o = await run(() => K.mediatorDeclarationStillFound(W(), { replace: 'and move the filing' }))
      expect([o.outcome, /also with the identifier in the anchor's place/.test(o.why)]).toEqual(['yes', true])
    }, T)
  })

  describe('who gets what was kept', () => {
    test('a key the person did not admit gets no kept entry, and not the identifier\'s log when it asks for it by its name: yes', async () => {
      expect((await run(() => K.keptStaysWithTheDevices(W()))).outcome).toBe('yes')
    }, T)
    test('wrong on purpose: nobody asks who it is; it gets the entry and the log: no', async () => {
      const o = await run(() => K.keptStaysWithTheDevices(W(), { noGate: true }))
      expect([o.outcome, /got 1 kept entries and \d+ contents, the identifier's log among them/.test(o.why)]).toEqual(['no', true])
    }, T)
  })

  describe('how a device reads a kept entry', () => {
    /** a person who met a friend: the tuple as the first device noted it, and the friend's mirror of it */
    async function scene () {
      const w = W(), m = await K.met(w)
      const { P, B } = m
      const [t] = K.notedList(P.one)
      return { W: w, P, B, t, tb: await K.mirror(B, t) }
    }
    const of = async (d, W, label) => { const k = (await K.keptOn(d))[label]; return k === undefined ? undefined : { now: k.now, own: k.own.map((c) => c.then), peer: k.peer.map((c) => c.then) } }
    const body = (t, more = {}) => ({ tuple: t.label, formed: t.formed, own: t.own, peer: t.peer, when: WHEN, ...more })
    const heard = (t, more = {}) => ({ tuple: t.label, formed: t.formed, peer: t.peer, when: WHEN, ...more })

    test('an entry that names the tuple otherwise than the device noted it, or holds a log of the wrong side, is refused, each with its reason; a second device reads the same', async () => {
      const { W, P, B, t, tb } = await scene()
      const own = await K.openTuple(P.one, P.seed, t.label)
      const text = await K.friendOpens(W, B, tb.label)
      write(P.one.r, 'dev-1', 'opened', body(t, { own: t.peer }), [own.text])                  // another own anchor
      write(P.one.r, 'dev-1', 'opened', body(t, { peer: t.own }), [own.text])                  // another anchor of the other side
      write(P.one.r, 'dev-1', 'opened', body(t, { formed: P.one.r.log }), [own.text])          // another forming
      write(P.one.r, 'dev-1', 'opened', body(t), [text])                                       // the friend's log as the person's own
      write(P.one.r, 'dev-1', 'heard', heard(t, { peer: t.own }), [text])
      write(P.one.r, 'dev-1', 'heard', heard(t, { formed: P.one.r.log }), [text])
      write(P.one.r, 'dev-1', 'heard', heard(t), [own.text])                                   // the person's own log as the friend's
      write(P.one.r, 'dev-1', 'heard', heard(t), [text])
      const v = await of(P.one, W, t.label)
      expect({ ...v, own: v.own.sort(), peer: v.peer.sort() }).toEqual({ now: 'in use',
        own: ['refused: not opened by the anchor of the tuple the entry names', 'refused: the entry names another anchor of the other side than the tuple was formed with', 'refused: the entry names another forming of the tuple than this device noted', 'refused: the entry names another own anchor than the tuple was formed with', 'verified'],
        peer: ['refused: not opened by the anchor of the tuple the entry names', 'refused: the entry names another anchor of the other side than the tuple was formed with', 'refused: the entry names another forming of the tuple than this device noted', 'verified'] })
      await K.sync(P.two, P.one)
      expect(await K.keptOn(P.two)).toEqual(await K.keptOn(P.one))
    }, T)

    test('a label the device has a key under but never held a tuple of (a card shown and not scanned, any name at all) is not a tuple that was removed: refused, as no tuple was formed under it', async () => {
      const { W, P, B, t, tb } = await scene()
      await act(P.one, { act: 'show', name: 'Al' })
      const reserved = (await P.one.e.read()).register.labels.find((l) => l.startsWith('pair/') && K.noted(P.one)[l] === undefined)
      expect(typeof reserved).toBe('string')
      const text = await K.friendOpens(W, B, tb.label)
      const mine = toJsonl(await create({ profile: vh, updateKey: await K.signerOf(lib, P.seed, reserved), next: [], authKey: (await K.signerOf(lib, P.seed, reserved)).publicKey, time: K.secondOf(W.tick()) }))
      write(P.one.r, 'dev-1', 'heard', heard(t, { tuple: reserved }), [text])
      write(P.one.r, 'dev-1', 'opened', body(t, { tuple: reserved }), [mine])
      expect(await of(P.one, W, reserved)).toEqual({ now: 'never held', own: ['refused: no tuple was formed under that label before the entry'], peer: ['refused: no tuple was formed under that label before the entry'] })
      expect(await K.openTuple(P.one, P.seed, reserved)).toEqual({ ok: false, why: 'this device never held a tuple of that label' })
      expect(await K.hear(P.one, reserved, text)).toEqual({ ok: false, why: 'this device never held a tuple of that label' })
      // a device that is behind says nothing of that label either: not that it was never held
      const r = copy(P.one.r)
      delete r.contents[devices(r).replay.find((e) => e.kind === 'took').content[0]]
      const behind = await K.anew(W, P.three, P.seed, r)
      expect([K.standing(behind).whole, (await K.keptOn(behind))[reserved].now.slice(0, 36)]).toEqual([false, 'not judged: this device is not whole'])
    }, T)

    test('a device that lacks the content of any entry in effect (here a document taken in, `received`) is not whole and says nothing of what the tuple is now; with the content it does', async () => {
      const { W, P, t } = await scene()
      await K.openTuple(P.one, P.seed, t.label)
      const e = write(P.one.r, 'dev-1', 'received', { doc: 'd', via: { domain: 'x', nonce: 'n' }, tuple: t.label, outcome: 'taken', day: 0 }, ['a document'])
      expect(devices(P.one.r).judged.find((j) => j.id === e.id).effect).toBe('in effect')
      expect([K.standing(P.one).whole, (await K.keptOn(P.one))[t.label].now]).toEqual([true, 'in use'])
      const r = copy(P.one.r)
      delete r.contents[e.content[0]]
      const behind = await K.anew(W, P.three, P.seed, r)
      expect([K.standing(behind).missing, K.standing(behind).whole, (await K.keptOn(behind))[t.label].now.slice(0, 36)]).toEqual([1, false, 'not judged: this device is not whole'])
      expect(takeContent(behind.r, e.content[0], 'a document')).toBe(true)
      expect([K.standing(behind).whole, (await K.keptOn(behind))[t.label].now]).toEqual([true, 'in use'])
    }, T)

    test('what the other side took stays taken after it removed the contact: its list made again from what it kept is the same, and a text that arrives then is refused', async () => {
      const { W, P, B, t } = await scene()
      const a = await K.openTuple(P.one, P.seed, t.label), b = await K.openTuple(P.two, P.seed, t.label)
      const h = new K.Heard()
      h.put(await K.friendReads(B.e, B.seed, a.text, W.now()), a.text)
      expect(Object.values(h.view()).map((x) => x.length)).toEqual([1])
      expect(await B.e.h.depart((await B.e.h.contacts())[0].id, { when: W.tick(), actId: 'depart-' + W.n() })).toMatchObject({ ok: true })
      const again = await h.again()
      expect([again.view(), again.texts]).toEqual([h.view(), [a.text]])
      for (const text of [a.text, b.text]) expect((await K.friendReads(B.e, B.seed, text, W.now())).ok).toBe(false)
    }, T)

    test('a device made anew sends nothing of what the replaying made: after a new act only what that act made goes out', async () => {
      const { W, P } = await scene()
      const fresh = await K.anew(W, P.one, P.seed)
      const old = new Set(fresh.withheld.map((o) => JSON.stringify(o.envelope)))
      expect([fresh.sent.length, old.size > 0]).toEqual([0, true])
      const m = await act(fresh, { act: 'message', contact: (await fresh.e.h.contacts())[0].id, text: 'new' })
      // (the holder offers earlier envelopes again with the new one: those are not this device's to send)
      expect([m.result.ok, m.outbound.length, m.outbound.filter((o) => old.has(JSON.stringify(o.envelope))).length]).toEqual([true, 1, 0])
    }, T)

    test('an entry under a name every object has (constructor, __proto__) is read like any unknown label, and the entries before and after it are read', async () => {
      const { W, P, B, t, tb } = await scene()
      const text = await K.friendOpens(W, B, tb.label)
      await K.hear(P.one, t.label, text)
      for (const name of ['constructor', '__proto__', 'toString']) write(P.one.r, 'dev-1', 'heard', heard(t, { tuple: name }), [text])
      await K.openTuple(P.one, P.seed, t.label)
      const k = await K.keptOn(P.one)
      expect(Object.keys(k).sort()).toEqual(['__proto__', 'constructor', t.label, 'toString'].sort())
      expect(await of(P.one, W, 'constructor')).toEqual({ now: 'never held', own: [], peer: ['refused: no tuple was formed under that label before the entry'] })
      expect(await of(P.one, W, t.label)).toEqual({ now: 'in use', own: ['verified'], peer: ['verified'] })
    }, T)

    test('a log whose document names another key than the tuple\'s anchor is refused, on either side', async () => {
      const { W, P, B, t, tb } = await scene()
      const stray = async (seed, label, e) => {
        const [a, b] = [await K.signerOf(lib, seed, label), await K.signerOf(lib, seed, (await e.read()).register.labels.find((l) => l !== label))]
        return toJsonl(await create({ profile: vh, updateKey: a, next: [], authKey: b.publicKey, time: K.secondOf(W.tick()) }))
      }
      write(P.one.r, 'dev-1', 'opened', body(t), [await stray(P.seed, t.label, P.one.e)])
      write(P.one.r, 'dev-1', 'heard', heard(t), [await stray(B.seed, tb.label, B.e)])
      const refused = 'refused: the document names another key than the tuple\'s anchor'
      expect(await of(P.one, W, t.label)).toEqual({ now: 'in use', own: [refused], peer: [refused] })
    }, T)

    test('carried over: a continued log that names no tuple it comes from is not judged; one that names its own tuple, another forming of the tuple it comes from, or holds no second entry, is refused; or goes on from nothing kept, from an entry for another tuple or from another log, is refused; a `from` that is no text, or stands without the forming or without the entry it goes on from, gives the entry no effect', async () => {
      const { W, P, B, t } = await scene()
      expect(await K.meets(W, P.one, B)).toEqual([])
      const ls = K.notedList(P.one), aside = ls.find((l) => l.state === 'set aside'), used = ls.find((l) => l.state === 'in use')
      const apart = copy(P.one.r)                                                               // the log before the opening
      const w = await K.openTuple(P.one, P.seed, aside.label)
      const h = await K.handOver(P.one, P.seed, w.entry, used.label)
      expect(h.ok).toBe(true)
      const w2 = await K.openTuple(P.one, P.seed, aside.label)                                  // another identifier of the same tuple
      const from = { from: aside.label, fromFormed: aside.formed, on: w.entry }
      // no `from`; and, written after it beside the opening, one that goes on from the opening without standing after it
      for (const e of [write(apart, 'dev-1', 'opened', body(used), [h.text]), write(apart, 'dev-1', 'opened', body(used, from), [h.text])]) expect(take(P.one.r, e)).toBe('accepted')
      write(P.one.r, 'dev-1', 'opened', body(used, { from: used.label, fromFormed: used.formed, on: h.entry }), [h.text])   // from itself
      write(P.one.r, 'dev-1', 'opened', body(used, from), [w.text])                             // nothing carried over
      write(P.one.r, 'dev-1', 'opened', body(used, { ...from, fromFormed: used.formed }), [h.text])   // another forming of the tuple it comes from
      write(P.one.r, 'dev-1', 'opened', body(used, { ...from, from: 'pair/none', fromFormed: 'x' }), [h.text])   // from a tuple never held
      write(P.one.r, 'dev-1', 'opened', body(used, { ...from, on: 'e:none' }), [h.text])        // goes on from nothing kept
      write(P.one.r, 'dev-1', 'opened', body(used, { ...from, on: h.entry }), [h.text])         // goes on from an entry for another tuple
      write(P.one.r, 'dev-1', 'opened', body(used, { ...from, on: w2.entry }), [h.text])        // goes on from another log
      for (const more of [{ ...from, from: 7 }, { from: aside.label, on: w.entry }, { fromFormed: aside.formed, on: w.entry }, { from: aside.label, fromFormed: aside.formed }, { on: w.entry }]) {
        const noEffect = write(P.one.r, 'dev-1', 'opened', body(used, more), [h.text])
        expect(devices(P.one.r).judged.find((j) => j.id === noEffect.id).effect).toBe('no effect: not the form of its kind')
      }
      expect((await of(P.one, W, used.label)).own.sort()).toEqual([
        'not judged: a continued log that names no tuple it is carried over from',
        'refused: carried over to the tuple it was at',
        'refused: it goes on from what is no kept entry before it',
        'refused: it goes on from what is no kept entry before it',
        'refused: its log is not the log of the entry it goes on from and one entry more',
        'refused: nothing was carried over',
        'refused: the entry it goes on from is not for the tuple it is carried over from',
        'refused: the entry names another forming of the tuple it is carried over from than this device noted',
        'refused: the tuple it is carried over from was not formed before the entry',
        'verified'])
    }, T)

    test('an entry whose content has not come over is not judged; when it is here, it is verified', async () => {
      const { W, P, t } = await scene()
      const w = await K.openTuple(P.one, P.seed, t.label)
      const s = await K.settle(P.one, 'own', t.label, { take: w.entry })
      catchUp(P.two.r, P.one.r, 50, [], { as: 'dev-2', gate: mayServe })          // entries, no contents
      expect(await of(P.two, W, t.label)).toEqual({ now: 'not judged: this device is not whole (0 not applied, 0 not run, 0 held, 1 contents missing)', own: ['not judged: the content is not here'], peer: [] })
      const m = (await K.settledOn(P.two))[K.matter('own', t.label, t.formed)]
      expect([m.decisions.map((x) => [x.entry, x.then]), m.outcome]).toEqual([[[s.entry, 'not judged: the entry it takes is not judged here']], 'not judged: a decision on the matter is not judged here'])
      await K.sync(P.two, P.one)
      const k = (await K.keptOn(P.two))[t.label]
      expect([k.own[0].then, k.own[0].did]).toEqual(['verified', w.did])
    }, T)

    test('a first entry more than 300 seconds ahead of the reader is refused by the reader\'s rule; at 300 it is read', async () => {
      const { W, P, B, t, tb } = await scene()
      const now = W.now()
      const ahead = (sec) => K.friendOpens(W, B, tb.label, tb.label, K.secondOf(now.getTime() + sec * 1000))
      await K.hear(P.one, t.label, await ahead(1000))
      expect((await K.keptOn(P.one))[t.label].peer.map((c) => c.then.slice(0, 8))).toEqual(['refused:'])
      expect([(await K.read(await ahead(300), now)).kind, (await K.read(await ahead(301), now)).kind]).toEqual(['read', 'refused'])
    }, T)

    test('a content that is no log is refused; the entries after it are read', async () => {
      const { W, P, t } = await scene()
      write(P.one.r, 'dev-1', 'opened', body(t), ['no log'])
      await K.openTuple(P.one, P.seed, t.label)
      expect((await of(P.one, W, t.label)).own.sort()).toEqual(['refused: not a log', 'verified'])
    }, T)

    test('an entry without the form of its kind or of a key that was not admitted has no effect and is not read; a device that knows it was removed writes nothing that counts', async () => {
      const { W, P, t } = await scene()
      const w = await K.openTuple(P.one, P.seed, t.label)
      const { peer, ...noPeer } = body(t), { formed, ...noForming } = body(t)
      write(P.one.r, 'dev-1', 'opened', noPeer, [w.text])
      write(P.one.r, 'dev-1', 'opened', noForming, [w.text])
      write(P.one.r, 'dev-1', 'heard', heard(t), [])                                // no content
      write(P.one.r, 'stranger', 'opened', body(t), [w.text])
      write(P.one.r, 'founder', 'remove', { device: 'dev-3' })
      catchUp(P.three.r, P.one.r)                                  // (handed over past the gate: the device learns of its removal)
      expect(await K.openTuple(P.three, P.seed, t.label)).toEqual({ ok: false, why: 'the entry has no effect' })
      expect(await K.hear(P.three, t.label, w.text)).toEqual({ ok: false, why: 'the entry has no effect' })
      catchUp(P.one.r, P.three.r)
      expect(devices(P.one.r).kept.map((e) => e.id)).toEqual([w.entry])
      expect(await of(P.one, W, t.label)).toEqual({ now: 'in use', own: ['verified'], peer: [] })
    }, T)

    test('an act a device had applied falls (its writer was removed beside it): the device starts over, notes its tuples as a device made anew from the same log does, and is whole', async () => {
      const { W, P, t } = await scene()
      await K.sync(P.two, P.one); await K.sync(P.three, P.one)
      const gone = await act(P.three, { act: 'depart', contact: (await P.three.e.h.contacts())[0].id })
      expect(gone.result.ok).toBe(true)
      await K.sync(P.one, P.three)
      expect(K.noted(P.one)[t.label].state).toBe('removed')
      write(P.two.r, 'founder', 'remove', { device: 'dev-3' })
      await K.sync(P.one, P.two)
      expect(devices(P.one.r).fallen.map((e) => [e.writer, e.kind])).toEqual([['dev-3', 'act']])
      const fresh = await K.anew(W, P.one, P.seed)
      expect(K.noted(P.one)[t.label].state).toBe('in use')
      expect(K.notedList(P.one)).toEqual(K.notedList(fresh))
      expect([K.standing(P.one).whole, K.standing(P.one).ran, P.one.restarted]).toEqual([true, K.standing(fresh).ran, 1])
    }, T)

    test('a device that was removed and has not heard of it opens: on every replica that has both entries its entry has no effect, and nothing is kept for the tuple (decided 24 Dec 2026)', async () => {
      const { W, P, t } = await scene()
      write(P.one.r, 'founder', 'remove', { device: 'dev-3' })
      await K.sync(P.three, P.one)                                 // through the gate: a removed device is served nothing
      const late = await K.openTuple(P.three, P.seed, t.label)
      expect(late.ok).toBe(true)
      catchUp(P.one.r, P.three.r); fetchContents(P.one.r, P.three.r); await K.sync(P.two, P.one)   // (the removed device hands its entry and the content over)
      for (const d of [P.one, P.two]) {
        expect((await K.keptOn(d))[t.label]).toBe(undefined)
        expect(devices(d.r).fallen.map((e) => [e.writer, e.kind])).toEqual([['dev-3', 'opened']])
      }
      // an opening written BEFORE the removal of its writer is read like any other: no mark
      const s2 = await scene()
      const early = await K.openTuple(s2.P.three, s2.P.seed, s2.t.label)
      await K.sync(s2.P.one, s2.P.three); write(s2.P.one.r, 'founder', 'remove', { device: 'dev-3' })
      expect((await K.keptOn(s2.P.one))[s2.t.label].own.map((c) => [c.entry, c.then, c.note])).toEqual([[early.entry, 'verified', undefined]])
    }, T)

    test('a device does not open or hear for a tuple it never held, or for one it knows was removed', async () => {
      const { W, P, t } = await scene()
      const fresh = await K.person(W)
      expect(await K.openTuple(fresh.one, fresh.seed, t.label)).toEqual({ ok: false, why: 'this device never held a tuple of that label' })
      expect(await K.hear(fresh.one, t.label, 'x')).toEqual({ ok: false, why: 'this device never held a tuple of that label' })
      expect((await act(P.one, { act: 'depart', contact: (await P.one.e.h.contacts())[0].id })).result.ok).toBe(true)
      expect(await K.openTuple(P.one, P.seed, t.label)).toEqual({ ok: false, why: 'the tuple was removed on this device' })
      expect(await K.hear(P.one, t.label, 'x')).toEqual({ ok: false, why: 'the tuple was removed on this device' })
    }, T)

    test('carried over: a log that did not name the tuple it is said to come from just before, that was opened by the anchor of a tuple of another relationship, or that names such an anchor at any entry, is refused, also when its last step alone is in order; the other side refuses it too', async () => {
      const { W, P, B, t } = await scene()
      const C = await K.other(W, 'Cem')
      expect([...await K.meets(W, P.one, B), ...await K.meets(W, P.one, B), ...await K.meets(W, P.one, C, [B])]).toEqual([])
      const ls = K.notedList(P.one), rel = K.noted(P.one)[t.label].rel
      const [a, b, c] = [ls.find((l) => l.label === t.label), ...ls.filter((l) => l.rel === rel && l.label !== t.label)], cem = ls.find((l) => l.rel !== rel)
      expect([ls.length, typeof c?.label, typeof cem?.label]).toEqual([4, 'string', 'string'])
      const w = await K.openTuple(P.one, P.seed, a.label), h1 = await K.handOver(P.one, P.seed, w.entry, b.label), h2 = await K.handOver(P.one, P.seed, h1.entry, c.label)
      expect([h1.ok, h2.ok]).toEqual([true, true])
      write(P.one.r, 'dev-1', 'opened', body(c, { from: a.label, fromFormed: a.formed, on: w.entry }), [h2.text])     // it came from b, not from a
      // opened by the anchor of the tuple with Cem, then made to name b, then c: every step in the log is in order
      const key = (l) => K.signerOf(lib, P.seed, l.label)
      let log = await create({ profile: vh, updateKey: await key(cem), next: [], authKey: (await key(cem)).publicKey, time: K.secondOf(W.tick()) })
      for (const l of [b, c]) log = await rotate(log, { profile: vh, signer: await key(cem), next: [], authKey: (await key(l)).publicKey, time: K.secondOf(W.tick()) })
      write(P.one.r, 'dev-1', 'opened', body(c, { from: b.label, fromFormed: b.formed, on: h1.entry }), [toJsonl(log)])
      expect(fromJsonl(toJsonl(log)).length).toBe(3)
      // opened for a, made to name the tuple with Cem, then a again, then b: the last step alone is in order
      let through = fromJsonl(w.text)
      for (const l of [cem, a, b]) through = await rotate(through, { profile: vh, signer: await key(a), next: [], authKey: (await key(l)).publicKey, time: K.secondOf(W.tick()) })
      write(P.one.r, 'dev-1', 'opened', { ...body(b, { from: a.label, fromFormed: a.formed, on: w.entry }), when: W.tick() }, [toJsonl(through)])
      expect((await of(P.one, W, c.label)).own.sort()).toEqual(['refused: not opened by the anchor of a tuple that was of this relationship before the entry', 'refused: the log did not name the tuple it is said to be carried over from', 'verified'])
      expect((await of(P.one, W, b.label)).own.sort()).toEqual(['refused: the log names a key that is no anchor of a tuple that was of this relationship before the entry', 'verified'])
      expect(await K.friendReads(B.e, B.seed, toJsonl(through), W.now())).toEqual({ ok: false, why: 'refused: the log names a key that is no counterpart anchor of a tuple of this relationship' })
      // the same by the writers: forced to the tuple with Cem and back; a device that asks does not go on from there
      const w3 = await K.openTuple(P.one, P.seed, a.label)
      const out = await K.handOver(P.one, P.seed, w3.entry, cem.label, { anyRelationship: true })
      const home = await K.handOver(P.one, P.seed, out.entry, a.label, { anyRelationship: true, anyHead: true })
      expect([out.ok, home.ok]).toEqual([true, true])
      expect(await K.handOver(P.one, P.seed, home.entry, b.label)).toEqual({ ok: false, why: 'the entry to go on from is not verified on this device' })
      const on = await K.handOver(P.one, P.seed, home.entry, b.label, { anyHead: true })
      const k = await K.keptOn(P.one)
      expect([k[cem.label].own.find((x) => x.entry === out.entry).then, k[a.label].own.find((x) => x.entry === home.entry).then, k[b.label].own.find((x) => x.entry === on.entry).then]).toEqual([
        'refused: the two tuples were not of one relationship before the entry', 'refused: the two tuples were not of one relationship before the entry', 'refused: the log names a key that is no anchor of a tuple that was of this relationship before the entry'])
      expect((await K.settle(P.one, 'own', b.label, { take: on.entry })).ok).toBe(false)
    }, T)

    test('an entry that stands before the forming of its tuple, or after its removal, is refused', async () => {
      const w = W(), P = await K.person(w), B = await K.other(w, 'Bea')
      await act(P.one, { act: 'found', name: 'Al' })
      await K.sync(P.two, P.one)
      const early = copy(P.two.r)                                   // the log before the encounter
      expect(await K.meets(w, P.one, B)).toEqual([])
      const [t] = K.notedList(P.one)
      const o = await K.openTuple(P.one, P.seed, t.label)
      write(early, 'dev-2', 'opened', body(t), [o.text])            // names the tuple, and stands before the scan
      catchUp(P.one.r, early); fetchContents(P.one.r, early)
      expect((await of(P.one, w, t.label)).own.sort()).toEqual(['refused: no tuple was formed under that label before the entry', 'verified'])
      expect((await act(P.one, { act: 'depart', contact: (await P.one.e.h.contacts())[0].id })).result.ok).toBe(true)
      write(P.one.r, 'dev-1', 'opened', body(t), [o.text])
      const end = await of(P.one, w, t.label)
      expect({ ...end, own: end.own.sort() }).toEqual({ now: 'removed', own: ['refused: no tuple was formed under that label before the entry', 'refused: the tuple was removed before the entry', 'verified'], peer: [] })
    }, T)

    test('carried over from a tuple that was formed only beside the entry: refused, the same before the device hears of that tuple, after, and made anew, and a decision that takes it changes no outcome', async () => {
      const { W, P, B, t } = await scene()
      const o = await K.openTuple(P.one, P.seed, t.label)
      await K.sync(P.two, P.one)
      const early = copy(P.two.r)                                   // one tuple, and its opening
      expect(await K.meets(W, P.one, B)).toEqual([])
      const later = K.notedList(P.one).find((l) => l.label !== t.label)
      const h = await K.handOver(P.one, P.seed, o.entry, later.label)
      const back = await K.handOver(P.one, P.seed, h.entry, t.label)   // a log of three entries that names the first tuple again
      expect([h.ok, back.ok]).toEqual([true, true])
      // written on the second device, which has not heard of the second encounter, and taken there by a decision written by hand
      const first = await K.settle(P.two, 'own', t.label, { take: o.entry })
      const e = write(P.two.r, 'dev-2', 'opened', { ...body(t, { from: later.label, fromFormed: later.formed, on: o.entry }), when: W.tick() }, [back.text])
      const head = (await K.read(back.text, W.now())).head
      const by = write(P.two.r, 'dev-2', 'settled', { side: 'own', tuple: t.label, formed: t.formed, candidates: [o.entry, e.id], replaces: [], result: 'taken', taken: e.id, did: o.did, head, when: W.tick() })
      const NOT = 'refused: the tuple it is carried over from was not formed before the entry'
      const reads = async (d) => { const m = (await K.settledOn(d))[K.matter('own', t.label, t.formed)]; return [K.standing(d).whole, (await K.keptOn(d))[t.label].own.find((c) => c.entry === e.id).then, m.decisions.find((x) => x.entry === by.id).then, m.standing, m.outcome.startsWith(`taken ${o.did} `)] }
      // the same before the device hears of the second encounter, after, and made anew: nothing that came later changes it
      const before = await reads(P.two)
      expect(before).toEqual([true, NOT, 'refused: it takes an entry that is not verified', [first.entry], true])
      await K.sync(P.two, P.one)
      expect(K.noted(P.two)[later.label].formed).toBe(later.formed)
      expect(await reads(P.two)).toEqual(before)
      expect(await reads(await K.anew(W, P.two, P.seed))).toEqual(before)
    }, T)

    test('a log in which the right to write is handed on, for good or for a while, is outside what is read here: refused on both sides and by the other side, whoever it is handed to', async () => {
      const { W, P, B, t, tb } = await scene()
      const C = await K.other(W, 'Cem')
      expect([...await K.meets(W, P.one, B), ...await K.meets(W, P.one, C, [B])]).toEqual([])
      const ls = K.notedList(P.one), rel = K.noted(P.one)[t.label].rel
      const b = ls.find((l) => l.rel === rel && l.label !== t.label), cem = ls.find((l) => l.rel !== rel)
      const o = await K.openTuple(P.one, P.seed, t.label)
      const regular = await K.handOver(P.one, P.seed, o.entry, b.label)
      const key = (l) => K.signerOf(lib, P.seed, l.label), mk = (anchor) => anchor.slice('did:key:'.length)
      const doc = fromJsonl(regular.text)[1].state                 // the document of the regular carrying over
      // for good: the second entry hands the right to write to the anchor of the tuple with Cem
      const forGood = await append(fromJsonl(o.text), { parameters: { updateKeys: [mk(cem.own)], nextKeyHashes: [] }, state: doc, signer: await key(t), time: K.secondOf(W.tick()) })
      // for a while: and the third entry, written by that key, hands it back
      const forAWhile = await append(forGood, { parameters: { updateKeys: [mk(t.own)], nextKeyHashes: [] }, state: doc, signer: await key(cem), time: K.secondOf(W.tick()) })
      const OUT = 'refused: the right to write was handed on: outside what this bench reads'
      for (const log of [forGood, forAWhile]) {
        const text = toJsonl(log)
        expect(await K.read(text, W.now())).toEqual({ kind: 'refused', reason: OUT.slice('refused: '.length) })
        const e = write(P.one.r, 'dev-1', 'opened', { ...body(b, { from: t.label, fromFormed: t.formed, on: o.entry }), when: W.tick() }, [text])
        expect((await K.keptOn(P.one))[b.label].own.find((c) => c.entry === e.id).then).toBe(OUT)
        expect(await K.friendReads(B.e, B.seed, text, W.now())).toEqual({ ok: false, why: OUT })
        expect(await K.settle(P.one, 'own', b.label, { take: e.id })).toEqual({ ok: false, why: 'this device has no verified entry of that side under that name' })
      }
      // the other way round: the friend's log, with the right to write handed to the anchor the person holds for Cem
      const theirs = await K.friendOpens(W, B, tb.label)
      const handed = await append(fromJsonl(theirs), { parameters: { updateKeys: [mk(cem.peer)], nextKeyHashes: [] }, state: fromJsonl(theirs)[0].state, signer: await K.signerOf(lib, B.seed, tb.label), time: K.secondOf(W.tick()) })
      const h = await K.hear(P.one, t.label, toJsonl(handed))
      expect((await K.keptOn(P.one))[t.label].peer.find((c) => c.entry === h.entry).then).toBe(OUT)
      // (the regular carrying over is read)
      expect((await K.keptOn(P.one))[b.label].own.find((c) => c.entry === regular.entry).then).toBe('verified')
    }, T)

    test('a device that has an entry and not what stands before it, or that stopped before an act, says so and does not judge what stands after', async () => {
      const { W, P, B, t } = await scene()
      const o = await K.openTuple(P.one, P.seed, t.label)
      await K.sync(P.two, P.one); await K.sync(P.three, P.one)
      // entries and contents that are here and not applied yet: not whole
      await act(P.one, { act: 'show', name: 'Al' })
      catchUp(P.three.r, P.one.r, 50, [], { as: 'dev-3', gate: mayServe }); fetchContents(P.three.r, P.one.r, { as: 'dev-3', gate: mayServe })
      expect([K.standing(P.three).open.length, K.standing(P.three).missing, (await K.keptOn(P.three))[t.label].now]).toEqual([1, 0, 'not judged: this device is not whole (1 not applied, 0 not run, 0 held, 0 contents missing)'])
      // an entry whose ancestor did not come along is held, and the device is not whole
      const first = write(P.one.r, 'dev-1', 'set', { field: 'a', value: 1 }), second = write(P.one.r, 'dev-1', 'set', { field: 'a', value: 2 })
      expect(take(P.two.r, second)).toBe(`held: missing ${first.id}`)
      expect([K.standing(P.two).held, K.standing(P.two).whole, (await K.keptOn(P.two))[t.label].now]).toEqual([1, false, 'not judged: this device is not whole (0 not applied, 0 not run, 1 held, 0 contents missing)'])
      // a device that lacks the content of a document stops there: an entry written after it is not judged
      const mark = devices(P.one.r).replay.length
      expect(await K.meets(W, P.one, B)).toEqual([])
      const after = write(P.one.r, 'dev-1', 'opened', body(t), [o.text])
      const r = copy(P.one.r)
      delete r.contents[devices(r).replay.slice(mark).find((e) => e.kind === 'took').content[0]]
      const d = await K.anew(W, P.three, P.seed, r)
      expect(Object.fromEntries((await K.keptOn(d))[t.label].own.map((c) => [c.entry, c.then]))).toEqual({ [o.entry]: 'verified', [after.id]: 'not judged: this device has not applied all that stands before the entry' })
      expect((await K.keptOn(P.one))[t.label].own.map((c) => c.then)).toEqual(['verified', 'verified'])
    }, T)

    test('acts of the person written apart: an entry after both is not judged (the acts before it are not one line); a device that ran an act that does not stand before an entry ahead of one that does, does not judge it', async () => {
      const { W, P, t } = await scene()
      await act(P.one, { act: 'show', name: 'Al' })
      const mine = await K.openTuple(P.one, P.seed, t.label)       // after the first device's own act only
      await act(P.two, { act: 'show', name: 'Al' })
      await K.sync(P.three, P.two); await K.sync(P.three, P.one)   // the third device ran the second device's act first
      const both = await K.openTuple(P.three, P.seed, t.label)     // after both acts
      const k = (await K.keptOn(P.three))[t.label]
      expect(Object.fromEntries(k.own.map((c) => [c.entry, c.then]))).toEqual({
        [mine.entry]: 'not judged: this device did not run the acts that stand before the entry first and in their order',
        [both.entry]: 'not judged: the acts that stand before the entry are not one line' })
      expect((await K.keptOn(P.one))[t.label].own.map((c) => c.then)).toEqual(['verified'])
    }, T)

    test('an identifier\'s log is read at the time its entry names, not at the reader\'s: 300 seconds ahead of the entry is read, 301 refused, whenever it is read', async () => {
      const { W, P, B, t, tb } = await scene()
      const base = W.tick()
      const text = await K.friendOpens(W, B, tb.label, tb.label, K.secondOf(base))
      const near = write(P.one.r, 'dev-1', 'heard', { ...heard(t), when: base - 300_000 }, [text]), far = write(P.one.r, 'dev-1', 'heard', { ...heard(t), when: base - 301_000 }, [text])
      const reads = async () => Object.fromEntries((await K.keptOn(P.one))[t.label].peer.map((c) => [c.entry, c.then]))
      const first = await reads()
      expect(first).toEqual({ [near.id]: 'verified', [far.id]: 'refused: versionTime is in the future' })
      for (let i = 0; i < 100; i++) W.tick()                        // a quarter of an hour later
      expect(await reads()).toEqual(first)
      expect(K.keptOn.length).toBe(1)                              // (no time is handed to the reading)
    }, T)

    test('a device that ran the acts before an entry in another order than they stand does not judge it', async () => {
      const { W, P, t } = await scene()
      const o = await K.openTuple(P.one, P.seed, t.label)
      P.one.clock = () => 5                                         // the device's clock is set back before the founding
      expect((await act(P.one, { act: 'depart', contact: (await P.one.e.h.contacts())[0].id })).result.ok).toBe(true)
      const after = write(P.one.r, 'dev-1', 'opened', body(t), [o.text])
      expect(Object.fromEntries((await K.keptOn(P.one))[t.label].own.map((c) => [c.entry, c.then]))).toEqual({ [o.entry]: 'verified', [after.id]: 'refused: the tuple was removed before the entry' })
      // a device that applies the same log in the order of the entries' times runs the removal first
      const fresh = K.track(await device('dev-3', copy(P.one.r), P.seed, W.tick, lib), P.seed)
      await applyOpen(fresh, {}, true)
      const NOT = 'not judged: this device did not run the acts that stand before the entry first and in their order'
      expect([K.standing(fresh).whole, Object.fromEntries((await K.keptOn(fresh))[t.label].own.map((c) => [c.entry, c.then]))]).toEqual([true, { [o.entry]: NOT, [after.id]: NOT }])
    }, T)

    test('a device that counted an act as applied without running it says so, says nothing of what the tuple is now, and does not judge an entry that stands after that act', async () => {
      const { W, P, t } = await scene()
      const o = await K.openTuple(P.one, P.seed, t.label)
      expect((await act(P.one, { act: 'depart', contact: (await P.one.e.h.contacts())[0].id })).result.ok).toBe(true)
      const after = write(P.one.r, 'dev-1', 'opened', body(t), [o.text])
      await K.sync(P.three, P.one, { skip: (e) => e.kind === 'act' && e.body.act === 'depart' })
      const s = K.standing(P.three), k = (await K.keptOn(P.three))[t.label]
      expect([s.whole, s.unrun.length, s.open.length]).toEqual([false, 1, 0])
      expect(k.now).toMatch(/^not judged: this device is not whole \(0 not applied, 1 not run, 0 held, 0 contents missing\)$/)
      expect(Object.fromEntries(k.own.map((c) => [c.entry, c.then]))).toEqual({ [o.entry]: 'verified', [after.id]: 'not judged: an act that stands before the entry was not run on this device' })
      expect([K.standing(P.one).whole, (await K.keptOn(P.one))[t.label].now]).toEqual([true, 'removed'])
    }, T)
  })

  describe('how a device reads a decision', () => {
    async function scene () {
      const w = W(), m = await K.met(w)
      const { P } = m
      const [t] = K.notedList(P.one)
      const a = await K.openTuple(P.one, P.seed, t.label), b = await K.openTuple(P.one, P.seed, t.label)
      return { W: w, P, t, a, b, name: K.matter('own', t.label, t.formed) }
    }
    const said = async (d, W, name) => { const m = (await K.settledOn(d))[name]; return m === undefined ? undefined : { outcome: m.outcome.replace(/^taken .*/, 'taken'), then: m.decisions.map((x) => x.then).sort(), standing: m.standing.length, otherSide: m.otherSide, now: m.now } }
    const body = (t, more) => ({ side: 'own', tuple: t.label, formed: t.formed, replaces: [], when: WHEN, ...more })

    test('a decision is written only on the log its candidates were read from: an opening that comes in meanwhile makes the device look again; then it holds on a second device', async () => {
      const { W, P, t, a, name } = await scene()
      const late = await K.openTuple(P.two, P.seed, t.label)
      expect(late.ok).toBe(true)
      const going = K.settle(P.one, 'own', t.label, { take: a.entry })
      expect(take(P.one.r, P.two.r.accepted[late.entry])).toBe('accepted')        // arrives while the device reads
      expect(await going).toEqual({ ok: false, why: 'the log changed while the decision was made: look again' })
      expect((await K.settledOn(P.one))[name]).toBe(undefined)
      await K.sync(P.one, P.two)
      const s = await K.settle(P.one, 'own', t.label, { take: a.entry })
      expect(s.ok).toBe(true)
      await K.sync(P.two, P.one)
      expect((await said(P.two, W, name)).then).toEqual(['holds'])
    }, T)

    test('a decision that takes one of two openings holds, names the identifier and the full head, and is read the same on a second device; whether the other side took it is not known', async () => {
      const { W, P, t, a, b, name } = await scene()
      const s = await K.settle(P.one, 'own', t.label, { take: a.entry })
      expect(s.ok).toBe(true)
      const m = (await K.settledOn(P.one))[name]
      const head = (await K.keptOn(P.one))[t.label].own.find((c) => c.entry === a.entry).head
      expect(m).toEqual({ now: 'in use', at: t.formed, decisions: [{ entry: s.entry, by: 'dev-1', result: 'taken', taken: a.entry, did: a.did, head, replaces: [], then: 'holds' }], standing: [s.entry], outcome: `taken ${a.did} ${head}`, unseen: [], otherSide: 'not known' })
      expect(devices(P.one.r).settled.map((e) => e.body.candidates.slice().sort())).toEqual([[a.entry, b.entry].sort()])
      await K.sync(P.two, P.one)
      expect(await K.settledOn(P.two)).toEqual(await K.settledOn(P.one))
    }, T)

    test('a decision is refused, each with its reason: another head than that of the entry it takes; not the kept entries that stood before it; what it takes is not among them; what it takes is not verified; it replaces what is no decision on the matter', async () => {
      const cases = [
        [(x) => K.settle(x.P.one, 'own', x.t.label, { take: x.a.entry, wrong: { head: '1-none' } }), 'refused: the identifier or the head it names is not that of the entry it takes'],
        [(x) => K.settle(x.P.one, 'own', x.t.label, { take: x.a.entry, wrong: { candidates: [x.a.entry] } }), 'refused: it does not name the kept entries that stood before it'],
        [(x) => write(x.P.one.r, 'dev-1', 'settled', body(x.t, { candidates: [x.a.entry, x.b.entry], result: 'taken', taken: 'e:none', did: x.a.did, head: 'h' })), 'refused: it takes what is not among its candidates'],
        [(x) => { const bad = write(x.P.one.r, 'dev-1', 'opened', { tuple: x.t.label, formed: x.t.formed, own: x.t.own, peer: x.t.peer, when: WHEN }, ['no log']); return write(x.P.one.r, 'dev-1', 'settled', body(x.t, { candidates: [x.a.entry, x.b.entry, bad.id], result: 'taken', taken: bad.id, did: 'd', head: 'h' })) }, 'refused: it takes an entry that is not verified'],
        [(x) => write(x.P.one.r, 'dev-1', 'settled', body(x.t, { candidates: [x.a.entry, x.b.entry], result: 'open', replaces: [x.a.entry] })), 'refused: it replaces what is no earlier decision on the same matter'],
      ]
      for (const [make, why] of cases) {
        const x = await scene()
        await make(x)
        expect(await said(x.P.one, x.W, x.name)).toEqual({ outcome: 'nothing decided', then: [why], standing: 0, otherSide: 'not known', now: 'in use' })
      }
    }, T)

    test('a decision without the form of its kind has no effect; a decision for a tuple never held is not written, and one that names it is refused; a decision stays readable after the contact is removed', async () => {
      const { W, P, t, a, b, name } = await scene()
      for (const more of [{ candidates: [a.entry], result: 'taken' }, { candidates: [a.entry], result: 'open', head: 'h' }, { candidates: [a.entry, a.entry], result: 'open' }, { candidates: [a.entry], result: 'open', side: 'both' }, { candidates: 'x', result: 'open' }]) {
        const e = write(P.one.r, 'dev-1', 'settled', body(t, more))
        expect(devices(P.one.r).judged.find((j) => j.id === e.id).effect).toBe('no effect: not the form of its kind')
      }
      const withText = write(P.one.r, 'dev-1', 'settled', body(t, { candidates: [], result: 'open' }), ['x'])
      expect(devices(P.one.r).judged.find((j) => j.id === withText.id).effect).toBe('no effect: not the form of its kind')
      expect(await K.settle(P.one, 'own', 'pair/none', {})).toEqual({ ok: false, why: 'this device never held a tuple of that label' })
      expect(await K.settle(P.one, 'own', t.label, { take: 'e:none' })).toEqual({ ok: false, why: 'this device has no verified entry of that side under that name' })
      write(P.one.r, 'dev-1', 'settled', body(t, { tuple: 'constructor', candidates: [], result: 'open' }))
      expect(await said(P.one, W, K.matter('own', 'constructor', t.formed))).toEqual({ outcome: 'nothing decided', then: ['refused: no tuple was formed under that label before the entry'], standing: 0, otherSide: 'not known', now: 'never held' })
      const open = await K.settle(P.one, 'own', t.label, {})
      expect(open.ok).toBe(true)
      expect((await act(P.one, { act: 'depart', contact: (await P.one.e.h.contacts())[0].id })).result.ok).toBe(true)
      const late = write(P.one.r, 'dev-1', 'settled', body(t, { candidates: [a.entry, b.entry], result: 'open' }))
      const m = (await K.settledOn(P.one))[name]
      expect([m.now, m.outcome, m.standing, m.decisions.find((x) => x.entry === late.id).then]).toEqual(['removed', 'open', [open.entry], 'refused: the tuple was removed before the entry'])
    }, T)
    test('an entry that names another forming of the tuple stands in no decision\'s way: it is no candidate, it is not listed as unseen, and it stays readable as refused; made anew the same', async () => {
      const { W, P, t, a, b, name } = await scene()
      const stray = write(P.one.r, 'dev-1', 'opened', { tuple: t.label, formed: P.one.r.log, own: t.own, peer: t.peer, when: WHEN }, [a.text])
      const taken = await K.settle(P.one, 'own', t.label, { take: a.entry }), open = await K.settle(P.one, 'own', t.label, { replaces: [taken.entry] })
      expect([taken.ok, open.ok]).toEqual([true, true])
      for (const d of [P.one, await K.anew(W, P.one, P.seed)]) {
        const all = await K.settledOn(d)
        expect(Object.keys(all)).toEqual([name])
        expect([all[name].decisions.map((x) => x.then), all[name].standing, all[name].outcome, all[name].unseen]).toEqual([['holds', 'holds'], [open.entry], 'open', []])
        expect((await K.keptOn(d))[t.label].own.find((c) => c.entry === stray.id).then).toBe('refused: the entry names another forming of the tuple than this device noted')
      }
      expect(devices(P.one.r).settled.map((e) => e.body.candidates.slice().sort())).toEqual([[a.entry, b.entry].sort(), [a.entry, b.entry].sort()])
    }, T)

    test('a decision written beside the removal of its writer has no effect: nothing is settled by it (decided 24 Dec 2026)', async () => {
      const { W, P, t, a, name } = await scene()
      await K.sync(P.two, P.one); await K.sync(P.three, P.one)
      const s = await K.settle(P.two, 'own', t.label, { take: a.entry })
      await K.sync(P.one, P.two)
      const before = (await K.settledOn(P.one))[name]
      write(P.three.r, 'founder', 'remove', { device: 'dev-2' })   // on a branch that has not the decision
      catchUp(P.one.r, P.three.r)
      const after = (await K.settledOn(P.one))[name]
      expect([before.decisions.length, before.standing, after]).toEqual([1, [s.entry], undefined])
      expect(devices(P.one.r).fallen.map((e) => e.id)).toEqual([s.entry])
    }, T)
  })

  test('all of it in one run: two friends, identifiers of both sides, two openings apart, a second encounter with a carry-over, the contacts merged, a decision, the contact removed while a device is away that opens once more; at the end every device and a device made anew are whole and read the same, nothing verified before is lost, and the decision stands', async () => {
    const w = W(), P = await K.person(w), B = await K.other(w, 'Bea'), C = await K.other(w, 'Cem')
    await act(P.one, { act: 'found', name: 'Al' })
    expect([...await K.meets(w, P.one, B), ...await K.meets(w, P.one, C, [B])]).toEqual([])
    await K.sync(P.two, P.one); await K.sync(P.three, P.one)
    const mine = K.notedList(P.one)
    const withB = (await Promise.all(mine.map(async (l) => (await K.mirror(B, l)) ? l : undefined))).find(Boolean)
    const withC = mine.find((l) => l !== withB)
    // both sides open for both tuples; for the tuple with Bea, two devices open apart
    const o1 = await K.openTuple(P.one, P.seed, withB.label), o2 = await K.openTuple(P.two, P.seed, withB.label), o3 = await K.openTuple(P.one, P.seed, withC.label)
    await K.hear(P.one, withB.label, await K.friendOpens(w, B, (await K.mirror(B, withB)).label))
    await K.hear(P.two, withC.label, await K.friendOpens(w, C, (await K.mirror(C, withC)).label))
    await K.sync(P.one, P.two); await K.sync(P.two, P.one); await K.sync(P.three, P.two)
    // the person meets Bea again on the second device; the identifier of the tuple set aside is carried over on the first
    expect(await K.meets(w, P.two, B, [C])).toEqual([])
    await K.sync(P.one, P.two)
    const again = K.notedList(P.one).filter((l) => l.rel === K.noted(P.one)[withB.label].rel)
    const aside = again.find((l) => l.state === 'set aside'), used = again.find((l) => l.state === 'in use')
    const start = aside.label === withB.label ? o1 : await K.openTuple(P.one, P.seed, aside.label)
    const over = await K.handOver(P.one, P.seed, start.entry, used.label)
    expect(over.ok).toBe(true)
    // the first device takes the opening for the tuple with Cem
    const taken = await K.settle(P.one, 'own', withC.label, { take: o3.entry })
    expect(taken.ok).toBe(true)
    // the third device goes away here
    await K.sync(P.three, P.one)
    const then = await K.keptOn(P.three)
    // the contacts are merged on the first device, and the one contact removed on the second
    const cs = await P.one.e.h.contacts()
    expect((await act(P.one, { act: 'merge', contacts: cs.map((c) => c.id) })).result.ok).toBe(true)
    await K.sync(P.two, P.one)
    expect((await act(P.two, { act: 'depart', contact: (await P.two.e.h.contacts())[0].id })).result.ok).toBe(true)
    await K.sync(P.one, P.two)
    // the third device, not knowing, opens once more, and comes back
    const late = await K.openTuple(P.three, P.seed, withC.label)
    expect(late.ok).toBe(true)
    await K.sync(P.three, P.one); await K.sync(P.one, P.three); await K.sync(P.two, P.one)
    const anew = await K.anew(w, P.two, P.seed)
    const views = await Promise.all([P.one, P.two, P.three, anew].map((d) => K.keptOn(d)))
    for (const v of views) expect(v).toEqual(views[0])
    for (const d of [P.one, P.two, P.three, anew]) expect((await K.tuplesOf(d.e, P.seed)).length).toBe(0)
    // every tuple is read as removed, and every verdict of before stands (only the late opening is new)
    const verdicts = (k) => Object.fromEntries(Object.entries(k).map(([label, of]) => [label, [...of.own, ...of.peer].map((c) => `${c.entry} ${c.then}`).sort()]))
    const [before, after] = [verdicts(then), verdicts(views[0])]
    expect(Object.values(views[0]).map((of) => of.now)).toEqual(Object.keys(views[0]).map(() => 'removed'))
    for (const label of Object.keys(before)) expect(after[label].filter((x) => !x.startsWith(late.entry))).toEqual(before[label])
    expect(Object.values(after).flat().filter((x) => !x.endsWith(' verified'))).toEqual([])
    // (where the tuple of the first encounter stayed in use, as a rank may decide in 0.52.0, the identifier of the other
    // tuple was carried over to it and stands there too)
    expect(K.verifiedDids(views[0][withB.label].own).sort()).toEqual([...new Set([o1.did, o2.did, ...(used.label === withB.label ? [start.did] : [])])].sort())
    expect(K.verifiedDids(views[0][withC.label].own).sort()).toEqual([o3.did, late.did].sort())
    expect(views[0][used.label].own.some((c) => c.versions === 2 && c.did === start.did)).toBe(true)
    // the decision stands on every device, with the late opening as come after it; nothing else was decided
    const decided = await Promise.all([P.one, P.two, P.three, anew].map((d) => K.settledOn(d)))
    for (const v of decided) expect(v).toEqual(decided[0])
    expect(Object.keys(decided[0])).toEqual([K.matter('own', withC.label, withC.formed)])
    const m = decided[0][K.matter('own', withC.label, withC.formed)]
    expect([m.now, m.standing, m.outcome.startsWith(`taken ${o3.did} `), m.unseen]).toEqual(['removed', [taken.entry], true, [late.entry]])
    for (const d of [P.one, P.two, P.three, anew]) expect(K.standing(d).whole).toBe(true)
  }, T)
})
