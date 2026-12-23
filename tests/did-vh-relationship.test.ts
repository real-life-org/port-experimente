// @ts-nocheck
// A did:vh for every relationship: what can be fixed now (src/lab/did-vh-relationship/FORM.md).
// Every observation has three outcomes; each test names the outcome found and, where one exists, a run made
// wrong on purpose that must end in another outcome.
import { describe, expect, test } from 'vitest'
import * as F from '../src/lab/did-vh-relationship/form'

const see = async (f) => { const r = await F.observe(f); return r }

describe('1. the form, without deciding who may write a change', () => {
  test('after a first entry with one update key and no commitment, every later way to let a change be written is still open: yes. With a commitment in the first entry: no', async () => {
    expect((await see(() => F.laterWaysStayOpen())).outcome).toBe('yes')
    const committed = await see(() => F.laterWaysStayOpen({ commit: true }))
    expect(committed.outcome).toBe('no')
    expect(committed.why).toMatch(/same key, new document key/)
  })
  test('a way whose second entry is missing is not counted as open: undetermined', async () => {
    const r = await see(() => F.laterWaysStayOpen({ noSecondEntry: true }))
    expect(r.outcome).toBe('undetermined')
    expect(r.why).toMatch(/hand the update key .* no second version/)
  })
  test('a first entry with a commitment already decides who writes the second: yes', async () => {
    const r = await see(() => F.commitmentDecides())
    expect(r.outcome).toBe('yes')
    expect(r.why).toMatch(/not committed to|authorized/)
  })
  test('tries of the other keys that fail before a rule is asked do not count as a refusal: undetermined', async () => {
    expect((await see(() => F.commitmentDecides({ othersFail: true }))).outcome).toBe('undetermined')
  })
  test('two devices with the same update key each write a second entry, and both logs verify as the same identifier: yes. (Made wrong: both write the same entry: no)', async () => {
    expect((await see(() => F.twoContinuations())).outcome).toBe('yes')
    expect((await see(() => F.twoContinuations({ sameEntry: true }))).outcome).toBe('no')
  })
})

describe('2. what the identifier is bound to', () => {
  test('the same keys opened in another second are another identifier: yes. (The same second: no)', async () => {
    expect((await see(() => F.otherSecondOtherDid())).outcome).toBe('yes')
    expect((await see(() => F.otherSecondOtherDid({ sameSecond: true }))).outcome).toBe('no')
  })
  test('the same key and second give the same first entry, byte for byte: yes. (Another key: no)', async () => {
    expect((await see(() => F.sameSecondSameEntry())).outcome).toBe('yes')
    expect((await see(() => F.sameSecondSameEntry({ otherKey: true }))).outcome).toBe('no')
  })
  test('one log is the same identifier under did:vh, did:scid:vh and did:webvh: no', async () => {
    expect(await see(() => F.oneLogThreeMethods())).toMatchObject({ outcome: 'no' })
  })
})

describe('3. moving an existing relationship', () => {
  test('a first entry written with the key of the existing did:key anchor shows that this anchor opened the new identifier: yes. (Written with another key: no)', async () => {
    expect((await see(() => F.oldAnchorOpensNew())).outcome).toBe('yes')
    expect((await see(() => F.oldAnchorOpensNew({ otherKey: true }))).outcome).toBe('no')
    expect((await see(() => F.oldAnchorOpensNew({ otherDocumentKey: true }))).outcome).toBe('no')
  })
})

describe('3b. the founding second', () => {
  test('a first entry dated when the relationship arose, long ago, verifies today: yes. Ahead of the reader\'s clock the reader takes up to 300 seconds: 300 yes, 301 no, a day no', async () => {
    expect((await see(() => F.pastSecondVerifies())).outcome).toBe('yes')
    expect((await see(() => F.pastSecondVerifies({ aheadSec: 300 }))).outcome).toBe('yes')
    const r = await see(() => F.pastSecondVerifies({ aheadSec: 301 }))
    expect(r.outcome).toBe('no'); expect(r.why).toMatch(/future/)
    expect((await see(() => F.pastSecondVerifies({ aheadSec: 86400 }))).outcome).toBe('no')
  })
})

describe('3c. what the form does decide', () => {
  test('after the proposed first entry, a rescue key writes the first change without the key of the first entry: no. (A first entry that committed to the rescue key: yes)', async () => {
    expect((await see(() => F.firstChangeWithoutFirstKey())).outcome).toBe('no')
    expect((await see(() => F.firstChangeWithoutFirstKey({ committed: true }))).outcome).toBe('yes')
  })
  test('the same instant written as another text is another identifier: yes. (The same text: no)', async () => {
    expect((await see(() => F.sameInstantOtherTextOtherDid())).outcome).toBe('yes')
    expect((await see(() => F.sameInstantOtherTextOtherDid({ sameText: true }))).outcome).toBe('no')
  })
})

describe('4. what the document can carry, and what a reader needs', () => {
  test('the document carries the receiving key beside the signing key: undetermined. The format takes it; the exported writers neither write nor continue it', async () => {
    const r = await see(() => F.documentCarriesReceivingKey())
    expect(r.outcome).toBe('undetermined')
    expect(r.why).toMatch(/the format takes it .* does not judge the key .* refuses to change the document key/)
  })
  test('the same when a try does not run: a reader without a verdict, or a writer that is interrupted, is undetermined for that reason, never a refusal', async () => {
    const noVerdict = async () => ({ kind: 'failed', why: 'the reader gave no verdict on a rule: {"ok":false,"kind":"unsupported"}' })
    const r1 = await see(() => F.documentCarriesReceivingKey({}, noVerdict))
    expect(r1.outcome).toBe('undetermined'); expect(r1.why).toMatch(/was not shown: .*unsupported/)
    let n = 0
    const secondFails = async (w, did) => ++n === 2 ? noVerdict() : F.attempt(w, did)
    const r2 = await see(() => F.documentCarriesReceivingKey({}, secondFails))
    expect(r2.outcome).toBe('undetermined'); expect(r2.why).toMatch(/whether the reader judges the key was not shown/)
    const r3 = await see(() => F.documentCarriesReceivingKey({ interrupted: true }))
    expect(r3.outcome).toBe('undetermined'); expect(r3.why).toMatch(/whether `rotate` continues such a log was not shown/)
  })
  test('the reader takes the identifier with no entry (an empty log), as it takes it with the first entry: no', async () => {
    const r = await see(() => F.identifierAloneGivesKey())
    expect(r.outcome).toBe('no'); expect(r.why).toMatch(/refuses it with an empty log: not a log/)
  })
})

describe('4b. the card', () => {
  test('a card that carries only the key, the second and the signature lets the reader write the first entry again and verify it: yes, about 110 characters beside the key instead of 1138. (Another second on the card: no)', async () => {
    const r = await see(() => F.cardCanStayShort())
    expect(r).toMatchObject({ outcome: 'yes', numbers: { 'characters of the whole first entry': 1138 } })
    expect(r.numbers['characters on the card beside the key']).toBeGreaterThan(104); expect(r.numbers['characters on the card beside the key']).toBeLessThan(113)
    const other = await see(() => F.cardCanStayShort({ otherSecond: true }))
    expect(other.outcome).toBe('no'); expect(other.why).toMatch(/signature does not verify/)
  })
  test('a card whose second lies ahead of the reader\'s clock: the reader writes the same entry and refuses it: no', async () => {
    const r = await see(() => F.cardCanStayShort({}, F.key('control'), '2026-12-24T12:00:00Z'))
    expect(r.outcome).toBe('no')
    expect(r.why).toMatch(/refuses it: .*future/)
  })
  test('a reader that is interrupted while writing the entry again: undetermined, not no', async () => {
    const r = await see(() => F.cardCanStayShort({ interrupted: true }))
    expect(r.outcome).toBe('undetermined'); expect(r.why).toMatch(/no rule said why/)
  })
  test('a reader that cannot process the entry it wrote again (a crypto call that fails): undetermined, not no', async () => {
    let n = 0
    const breaksOnce = async (log, did, profile) => ({ ok: false, kind: 'invalid', at: 0, reason: 'entry cannot be processed' })
    const r = await see(() => F.cardCanStayShort({}, F.key('a'), '2026-12-23T10:00:00Z', breaksOnce))
    expect(r.outcome).toBe('undetermined'); expect(r.why).toMatch(/could not process the entry/)
  })
  test('the same with a signature whose text begins with a zero byte (a vector found in review): yes, 64 bytes', async () => {
    const r = await see(() => F.cardCanStayShort({}, F.keyOfSeed(new Uint8Array(32).fill(1)), '2025-03-01T09:38:17Z'))
    expect(r).toMatchObject({ outcome: 'yes', numbers: { 'bytes of the signature': 64 } })
  })
})

describe('5. sizes and times', () => {
  test('one first entry is about 1.1 kB, a later entry of the same order; 300 relationships on both sides stay under 1 MB', async () => {
    const r = await see(() => F.costs(300))
    console.log(r.numbers)
    expect(r.outcome).toBe('yes')
    expect(r.numbers['bytes, first entry']).toBeGreaterThan(900); expect(r.numbers['bytes, first entry']).toBeLessThan(1400)
    expect(r.numbers['bytes, each later entry']).toBeLessThan(1600)
    expect(r.numbers['bytes, 300 relationships, both sides, first entries only']).toBeLessThan(1_000_000)
  }, 120_000)
})

test('a measurement over logs of which one does not verify is no measurement: undetermined', async () => {
  expect((await see(() => F.costs(20, { oneBad: true }))).outcome).toBe('undetermined')
})
test('an attempt ends as accepted, refused (a rule of the reader) or failed; a method version the reader does not support is failed, not refused', async () => {
  const g = await F.open1(F.key('a'))
  expect((await F.attempt(async () => g)).kind).toBe('accepted')
  expect(await F.attempt(async () => [{ ...g[0], versionTime: '2026-12-23T10:00:01Z' }])).toMatchObject({ kind: 'refused' })
  expect(await F.attempt(async () => [{ ...g[0], parameters: { ...g[0].parameters, method: 'did:vh:1.1' } }])).toMatchObject({ kind: 'failed' })
  expect(await F.attempt(async () => { throw new Error('no log') })).toMatchObject({ kind: 'failed' })
  // the reader reports an exception while processing as invalid "entry cannot be processed": failed on both paths
  expect(await F.attempt(async () => g, undefined, undefined, async () => ({ ok: false, kind: 'invalid', at: 0, reason: 'entry cannot be processed' }))).toMatchObject({ kind: 'failed' })
  expect(await F.attempt(async () => { throw new Error('create: the written log does not verify: invalid at entry 1: entry cannot be processed') })).toMatchObject({ kind: 'failed' })
  expect(await F.attempt(async () => { throw new Error('create: the written log does not verify: invalid at entry 1: signature does not verify') })).toMatchObject({ kind: 'refused', reason: 'signature does not verify' })
})
test('an observation whose run fails ends as undetermined, with the error, and does not throw', async () => {
  expect(await F.observe(async () => { throw new Error('broken') })).toEqual({ outcome: 'undetermined', why: 'the run itself failed: broken' })
})
