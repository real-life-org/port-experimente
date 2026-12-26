import { describe, expect, test } from 'vitest'
import { allAsleep, answerRanOut, behind, keeperNewPhone, keeperSees, large, lateKeeper, removedIsTold, noteGone, oneAnswers, postSees, removedKeeper, renewed, saysKept, spoiled, stranger, twoPhones } from '../src/lab/find-copy/cases'
import { Owner, PIECE, type Way } from '../src/lab/find-copy/keepers'

// FIND.md: every device is gone, and the copy lies with contacts. Does a new phone find it?
const BACK = 'the copy is back'
const WAYS: Way[] = ['pickup', 'note', 'remember']
const SERVED = ['pickup', 'note'] as const
const LONG = 60_000

describe.each(WAYS)('the copy lies with three contacts, found by: %s', way => {
  test('one keeper is awake, two sleep: the copy is back', () => {
    expect(oneAnswers(way)).toEqual({ [BACK]: 'yes', 'hours until then': way === 'remember' ? 0 : 6 })
  })
  test('the keeper has a new phone: what he kept came along, or the phone hears nothing and cannot tell why', () => {
    expect(keeperNewPhone(way, true)).toEqual({ [BACK]: 'yes' })
    expect(keeperNewPhone(way, false)).toEqual({ [BACK]: 'undetermined' })
  })
  test('she met her keepers again before the loss', () => {
    expect(renewed(way)).toEqual({ [BACK]: 'yes' })
  })
  test('a removed keeper who kept his copy does no harm, silent or with his old copy', () => {
    expect(removedKeeper(way, true)).toEqual({ [BACK]: 'yes' })
    expect(removedKeeper(way, false)).toEqual({ [BACK]: 'yes' })
  })
  test('a keeper is behind: beside a newer one it does not show; alone, the phone has a whole copy and cannot tell that it is old', () => {
    expect(behind(way, false)).toEqual({ [BACK]: 'yes', 'the phone has a whole copy': 'yes', 'and it is the last one': 'yes' })
    expect(behind(way, true)).toEqual({ [BACK]: 'no', 'the phone has a whole copy': 'yes', 'and it is the last one': 'no' })
  })
  test('a new keeper first fetches after eight days: the word that made him one is said again, and he keeps the copy', () => {
    expect(lateKeeper(way, 6)).toEqual({ 'he keeps the copy': 'yes', 'pieces he has': 64 })
    expect(lateKeeper(way, 8)).toEqual({ 'he keeps the copy': 'yes', 'pieces he has': 64 })
  })
  test('the app says "kept" only on the word of the keeper', () => {
    expect(saysKept(way)).toEqual({ 'laid at the service, the keeper asleep': 'undetermined', 'the keeper has answered': 'yes', 'the keeper was removed': 'no' })
  })
})

describe.each(SERVED)('over the mailbox service, found by: %s', way => {
  test('all sleep for eight days: the phone asks again, and the copy is back', () => {
    expect(allAsleep(way)).toEqual({ [BACK]: 'yes' })
  })
  test('without asking again the request has run out, and nothing comes', () => {
    expect(allAsleep(way, { repeat: false })).toEqual({ [BACK]: 'undetermined' })
  })
  test('the answer ran out before the phone fetched: it asks again, says what it has, and the copy is back', () => {
    expect(answerRanOut(way)).toEqual({ 'the copy is back after eight days': 'undetermined', 'and after it asked again': 'yes', 'times the keeper woke for that': 1 })
  })
  test('the same with more pieces than the service takes at once', () => {
    expect(answerRanOut(way, 150 * PIECE)).toEqual({ 'the copy is back after eight days': 'undetermined', 'and after it asked again': 'yes', 'times the keeper woke for that': 2 })
  }, LONG)
  test('rubbish under the names of the pieces is not taken', () => {
    expect(spoiled(way)).toEqual({ [BACK]: 'yes' })
    // (the rubbish also lies over the list of the pieces: the phone has no list any more)
    expect(spoiled(way, { checked: false })).toEqual({ [BACK]: 'undetermined' })
  })
  test('no value of the protocol connects her keepers at the service; one connection does', () => {
    const seen = postSees(way)
    expect(seen['a value connects her relations to two keepers']).toBe('no')
    expect(seen['a value connects the addresses two keepers are asked at']).toBe('no')
    expect(seen['named limit: one connection asks two keepers']).toBe('yes')
  })
})

describe('found by an address that comes from the secret (pickup)', () => {
  test('the address a keeper is asked at is not connected with his relation to her, but he fetches both on one connection', () => {
    const seen = postSees('pickup')
    expect(seen['a value connects the address a keeper is asked at with his relation to her']).toBe('no')
    expect(seen['named limit: one connection fetches both of these']).toBe('yes')
  })
  test('one sender for all requests connects the addresses of her keepers', () => {
    expect(postSees('pickup', { freshSender: false })['a value connects the addresses two keepers are asked at']).toBe('yes')
  })
  test('a new keeper at the address of a removed one: the removed one takes the request, and nothing comes', () => {
    expect(removedKeeper('pickup', true, { freshSlot: false })).toEqual({ [BACK]: 'undetermined' })
  })
  test('asking again, the phone tells a removed keeper nothing of what came from another', () => {
    expect(removedIsTold()).toEqual({ 'requests the removed keeper fetched': 2, 'names of pieces he never had, told to him': 0, 'the copy is back': 'yes' })
  }, LONG)
  test('if it tells every keeper all it has, the removed one learns the names of new pieces', () => {
    const told = removedIsTold({ ownHave: false })
    expect(told['requests the removed keeper fetched']).toBe(2)
    expect(told['names of pieces he never had, told to him']).toBeGreaterThan(0)
    expect(told['the copy is back']).toBe('yes')
  }, LONG)
  test('a stranger at the address is handed nothing and cannot keep the phone out', () => {
    expect(stranger()).toEqual({ 'the stranger is handed the sealed copy': 'no', 'pieces he was handed': 0, 'the copy is back all the same': 'yes' })
  })
  test('without the signature the stranger is handed the sealed copy, and its size', () => {
    expect(stranger({ signed: false })).toEqual({ 'the stranger is handed the sealed copy': 'yes', 'pieces he was handed': 64, 'the copy is back all the same': 'yes' })
  })
  test('two new phones at once both have the copy', () => {
    expect(twoPhones('pickup')).toEqual({ 'the first has the copy': 'yes', 'the second has the copy': 'yes' })
  })
})

describe('found by a note at a small service', () => {
  test('the relations were renewed and the note was not written anew: the phone asks at dead addresses', () => {
    expect(renewed('note', { rewrite: false })).toEqual({ [BACK]: 'undetermined' })
  })
  test('the place of the note has run out: there is nobody to ask', () => {
    expect(noteGone()).toEqual({ [BACK]: 'undetermined', 'keepers it could ask': 0 })
  })
  test('two new phones at once share the address of the relation: one of them has the copy', () => {
    expect(twoPhones('note')).toEqual({ 'the first has the copy': 'yes', 'the second has the copy': 'undetermined' })
  })
})

describe('what a keeper sees, and what it costs', () => {
  const RELATION = 35_000
  test('the number of pieces shows a step, not the size', () => {
    expect(keeperSees([50 * RELATION, 60 * RELATION])).toEqual({ pieces: [64, 64], tellsThemApart: 'no' })
    expect(keeperSees([50 * RELATION, 150 * RELATION])).toEqual({ pieces: [64, 128], tellsThemApart: 'yes' })
  }, LONG)
  test('without the steps he tells 50 relations from 60', () => {
    expect(keeperSees([50 * RELATION, 60 * RELATION], { steps: false })).toEqual({ pieces: [31, 36], tellsThemApart: 'yes' })
  }, LONG)
  test('every piece has one length; a text that sealing would lengthen is not taken by the bench', () => {
    const owner = new Owner('Anna', 'a secret', 'pickup')
    owner.grow('Some words and 123 digits '.repeat(5000))
    expect(new Set(owner.current.map(p => p.body.length)).size).toBe(1)
    expect(() => owner.grow('she said "no"\n')).toThrow()
    expect(() => owner.grow('für')).toThrow()
  })
  test('a copy of 10.5 MB: the limit of the service makes a keeper wake twice to have it, and twice to hand it back', () => {
    expect(large(10_500_000)).toEqual({ pieces: 192, megabytes: 11.5, wakesToKeep: 2, wakesToHandBack: 2, back: 'yes' })
  }, LONG)
})
