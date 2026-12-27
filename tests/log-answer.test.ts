// Accepting a request on one device beside declining it on another (src/lab/log-many/ANSWER.md).
import { describe, expect, test } from 'vitest'
import { contentId, copy, genesis, order, replica, take, takeContent, write, type Replica } from '../src/lab/log-foundation/graph'
import { side } from '../src/lab/log-many/side'
import { decision, sends, unsent, type Wrong } from '../src/lab/log-many/answer'

/** the log of a relation: phone (d1) and laptop (d2), a key each; `c` changes the keys */
const log = (name: string): Replica => replica(genesis('c', 'side', { control: 'c', root: `r-${name}`, keys: ['d1', 'd2'], enter: true }))
/** entries and the documents they name */
const hand = (to: Replica, from: Replica): void => { for (const e of order(from)) take(to, e); for (const [name, text] of Object.entries(from.contents)) takeContent(to, name, text) }
const meet = (x: Replica, y: Replica): void => { hand(x, y); hand(y, x) }
const effect = (r: Replica, id: string): string | undefined => side(r).judged.find((j) => j.id === id)?.effect
const doc = (request: string, by: string): string => `answer to ${request} by ${by}`
const accept = (r: Replica, device: string, request: string): string => write(r, device, 'accepted', { request }, [doc(request, device)]).id
const decline = (r: Replica, device: string, request: string): string => write(r, device, 'declined', { request }).id
const stands = (r: Replica, request: string, wrong?: Wrong): string => decision(r, request, wrong).stands
const out = (r: Replica, request: string, device: string, wrong?: Wrong): unknown => { const s = sends(r, request, device, wrong); return s === 'undetermined' ? s : s.documents }

/** the request is on both devices; the phone accepts and the laptop declines, apart; then they meet. The order of
 *  the two in the log follows from their ids, so requests are tried until the one asked for comes up. */
function apart (first: 'accepted' | 'declined'): { phone: Replica, laptop: Replica, q: string, a: string, d: string } {
  for (let i = 0; i < 64; i++) {
    const q = `request-${i}`
    const phone = log('a'); write(phone, 'd1', 'asked', { request: q })
    const laptop = copy(phone)
    const a = accept(phone, 'd1', q), d = decline(laptop, 'd2', q)
    meet(phone, laptop)
    const ids = order(phone).map((e) => e.id)
    if ((ids.indexOf(a) < ids.indexOf(d)) === (first === 'accepted')) return { phone, laptop, q, a, d }
  }
  throw new Error(`undetermined: no request in 64 puts the ${first} entry first`)
}

describe('the phone accepts and the laptop declines, apart', () => {
  test.each(['accepted', 'declined'] as const)('%s first in the log: the request is accepted on both devices, the phone alone sends its document, and the same after either is started again', (first) => {
    const { phone, laptop, q, a } = apart(first)
    for (const r of [phone, laptop, copy(phone), copy(laptop)]) {
      expect(stands(r, q)).toBe('accepted')
      expect(decision(r, q).accepted.map((e) => e.id)).toEqual([a])
      expect(out(r, q, 'd1')).toEqual([doc(q, 'd1')])
      expect(out(r, q, 'd2')).toEqual([])
    }
  })
  test('read by the order of the log alone (wrong on purpose), the declining has it where it stands first, though the document went out', () => {
    const s = apart('declined')
    expect(stands(s.phone, s.q, 'the first decision in the order has it')).toBe('declined')
    expect(stands(s.phone, s.q)).toBe('accepted')
    const t = apart('accepted')
    expect(stands(t.phone, t.q, 'the first decision in the order has it')).toBe('accepted')
  })
  test('before the devices meet, each holds what it decided, and the laptop sends nothing', () => {
    const q = 'q'
    const phone = log('a'); write(phone, 'd1', 'asked', { request: q })
    const laptop = copy(phone)
    accept(phone, 'd1', q); decline(laptop, 'd2', q)
    expect([stands(phone, q), stands(laptop, q)]).toEqual(['accepted', 'declined'])
    expect([out(phone, q, 'd1'), out(laptop, q, 'd2'), out(laptop, q, 'd1')]).toEqual([[doc(q, 'd1')], [], []])
  })
})

describe('one decision after the other, on a device that knew', () => {
  test('declined, and then accepted on a device that has the declining: no acceptance, nothing is sent. Read the other way (wrong on purpose) it is accepted', () => {
    const r = log('a'); write(r, 'd1', 'asked', { request: 'q' })
    decline(r, 'd2', 'q'); accept(r, 'd1', 'q')
    expect(stands(r, 'q')).toBe('declined')
    expect(out(r, 'q', 'd1')).toEqual([])
    expect(stands(r, 'q', 'an acceptance that knew of a declining counts')).toBe('accepted')
  })
  test('accepted, and then declined on a device that has the acceptance: it stays accepted (the way back is to remove the contact). Read the other way (wrong on purpose) the declining takes it back', () => {
    const r = log('a'); write(r, 'd1', 'asked', { request: 'q' })
    accept(r, 'd1', 'q'); decline(r, 'd2', 'q')
    expect(stands(r, 'q')).toBe('accepted')
    expect(out(r, 'q', 'd1')).toEqual([doc('q', 'd1')])
    expect(stands(r, 'q', 'a declining after the acceptance takes it back')).toBe('declined')
    // beside each other the same wrong reading leaves it accepted: only a declining that knew is meant
    const s = apart('accepted')
    expect(stands(s.phone, s.q, 'a declining after the acceptance takes it back')).toBe('accepted')
  })
  test('accepted twice on devices that knew: one acceptance, one document', () => {
    const r = log('a'); write(r, 'd1', 'asked', { request: 'q' })
    const a = accept(r, 'd1', 'q'); accept(r, 'd2', 'q')
    expect(decision(r, 'q').accepted.map((e) => e.id)).toEqual([a])
    expect([out(r, 'q', 'd1'), out(r, 'q', 'd2')]).toEqual([[doc('q', 'd1')], []])
  })
  test('a decision for a request no device took in says nothing; read the other way (wrong on purpose) it counts. Another request is not touched', () => {
    const r = log('a'); write(r, 'd1', 'asked', { request: 'other' })
    accept(r, 'd1', 'q')
    expect(stands(r, 'q')).toBe('not asked')
    expect(out(r, 'q', 'd1')).toEqual([])
    expect(stands(r, 'q', 'a decision without the request counts')).toBe('accepted')
    expect(stands(r, 'other')).toBe('open')
    // the request comes in after the decision: the decision still says nothing, the request is open
    write(r, 'd2', 'asked', { request: 'q' })
    expect(stands(r, 'q')).toBe('open')
    expect(out(r, 'q', 'd1')).toEqual([])
  })
})

describe('both devices accept, apart', () => {
  test('accepted; every device shows the same first acceptance; each device sends its own document, so two may reach the other person', () => {
    const phone = log('a'); write(phone, 'd1', 'asked', { request: 'q' })
    const laptop = copy(phone)
    const a1 = accept(phone, 'd1', 'q'), a2 = accept(laptop, 'd2', 'q')
    meet(phone, laptop)
    for (const r of [phone, laptop]) {
      expect(stands(r, 'q')).toBe('accepted')
      expect(decision(r, 'q').accepted.map((e) => e.id).sort()).toEqual([a1, a2].sort())
      expect(decision(r, 'q').accepted[0]!.id).toBe(decision(phone, 'q').accepted[0]!.id)
      expect([out(r, 'q', 'd1'), out(r, 'q', 'd2')]).toEqual([[doc('q', 'd1')], [doc('q', 'd2')]])
    }
  })
})

describe('sending', () => {
  test('the entry with its document is the release: a device started again from its replica sends the same document; once the acknowledgement is held down, nothing. A device that has the entry and not the document cannot say', () => {
    const r = log('a'); write(r, 'd1', 'asked', { request: 'q' })
    const a = accept(r, 'd1', 'q')
    expect(out(copy(r), 'q', 'd1')).toEqual(out(r, 'q', 'd1'))
    expect(out(r, 'q', 'd1')).toEqual([doc('q', 'd1')])
    // the entries alone reach another replica: it knows the decision and not the document
    const bare = log('a'); for (const e of order(r)) take(bare, e)
    expect(stands(bare, 'q')).toBe('accepted')
    expect(out(bare, 'q', 'd1')).toBe('undetermined')
    expect(out(bare, 'q', 'd2')).toEqual([])
    write(r, 'd1', 'acked', { doc: contentId(doc('q', 'd1')) })
    expect(out(r, 'q', 'd1')).toEqual([])
    expect(decision(r, 'q').accepted.map((e) => e.id)).toEqual([a])
  })
  test('no other device sends for the one that accepted; a device that does (wrong on purpose) sends the phone\'s document from the laptop', () => {
    const r = log('a'); write(r, 'd1', 'asked', { request: 'q' })
    accept(r, 'd1', 'q')
    expect(out(r, 'q', 'd2')).toEqual([])
    expect(out(r, 'q', 'd2', 'any device sends')).toEqual([doc('q', 'd1')])
  })
  test('the accepting device\'s key is dropped afterwards: the request stays accepted and the sending is with no device, until another takes it over and sends the same document. Taking over while the key is in use says nothing', () => {
    const r = log('a'); write(r, 'd1', 'asked', { request: 'q' })
    const a = accept(r, 'd1', 'q')
    const early = copy(r); write(early, 'd2', 'takeover', { accepted: a })
    expect([out(early, 'q', 'd1'), out(early, 'q', 'd2')]).toEqual([[doc('q', 'd1')], []])
    expect(out(early, 'q', 'd2', 'taking over needs no dropped key')).toEqual([doc('q', 'd1')])
    expect(unsent(r, 'q')).toEqual([])
    write(r, 'd1', 'asked', { request: 'p' }); const other = accept(r, 'd1', 'p')
    write(r, 'c', 'keys', { drop: ['d1'], add: [] })
    expect(effect(r, a)).toBe('in effect')
    // taking over the acceptance of another request does not take this one over
    write(r, 'd2', 'takeover', { accepted: other })
    expect([out(r, 'p', 'd2'), out(r, 'q', 'd2')]).toEqual([[doc('p', 'd1')], []])
    expect(stands(r, 'q')).toBe('accepted')
    expect([out(r, 'q', 'd1'), out(r, 'q', 'd2')]).toEqual([[], []])
    expect(unsent(r, 'q')).toEqual([a])
    write(r, 'd2', 'takeover', { accepted: a })
    expect([out(r, 'q', 'd1'), out(r, 'q', 'd2')]).toEqual([[], [doc('q', 'd1')]])
    expect(unsent(r, 'q')).toEqual([])
  })
  test('a taking over written while the key was in use, or beside its dropping, says nothing later either: once the key is dropped nobody sends until a device takes over that has the dropping. And where the device that took over is dropped too, nobody sends until the next takes over', () => {
    const r = replica(genesis('c', 'side', { control: 'c', root: 'r-three', keys: ['d1', 'd2', 'd3'], enter: true }))
    write(r, 'd1', 'asked', { request: 'q' })
    const a = accept(r, 'd1', 'q')
    write(r, 'd2', 'takeover', { accepted: a })
    const beside = copy(r); write(beside, 'd3', 'takeover', { accepted: a })
    write(r, 'c', 'keys', { drop: ['d1'], add: [] })
    meet(r, beside)
    const all = (x: Replica): unknown[] => ['d1', 'd2', 'd3'].map((d) => out(x, 'q', d))
    expect(all(r)).toEqual([[], [], []])
    expect(unsent(r, 'q')).toEqual([a])
    expect(out(r, 'q', 'd2', 'taking over needs no dropped key')).toEqual([doc('q', 'd1')])
    // the laptop takes over, having the dropping
    write(r, 'd2', 'takeover', { accepted: a })
    expect(all(r)).toEqual([[], [doc('q', 'd1')], []])
    expect(unsent(r, 'q')).toEqual([])
    // the laptop is dropped: a taking over of the third device from before that does not count for it
    write(r, 'c', 'keys', { drop: ['d2'], add: [] })
    expect(stands(r, 'q')).toBe('accepted')
    expect(all(r)).toEqual([[], [], []])
    expect(unsent(r, 'q')).toEqual([a])
    write(r, 'd3', 'takeover', { accepted: a })
    expect(all(r)).toEqual([[], [], [doc('q', 'd1')]])
    expect(unsent(r, 'q')).toEqual([])
    // named as a limit: two devices that each have the dropping take over apart. Until they hear of each other
    // both send, the same document; after that the first in the order of the log does
    const x = replica(genesis('c', 'side', { control: 'c', root: 'r-apart', keys: ['d1', 'd2', 'd3'], enter: true }))
    write(x, 'd1', 'asked', { request: 'q' }); const ax = accept(x, 'd1', 'q')
    write(x, 'c', 'keys', { drop: ['d1'], add: [] })
    const y = copy(x)
    const t2 = write(x, 'd2', 'takeover', { accepted: ax }).id, t3 = write(y, 'd3', 'takeover', { accepted: ax }).id
    expect([out(x, 'q', 'd2'), out(y, 'q', 'd3')]).toEqual([[doc('q', 'd1')], [doc('q', 'd1')]])
    meet(x, y)
    expect(all(x)).toEqual(all(y))
    const ids = order(x).map((e) => e.id), first = ids.indexOf(t2) < ids.indexOf(t3) ? 'd2' : 'd3'
    expect(all(x)).toEqual(['d1', 'd2', 'd3'].map((d) => d === first ? [doc('q', 'd1')] : []))
    expect(unsent(x, 'q')).toEqual([])
    // with the acknowledgement held down nothing is left to send, also once nobody would send
    const done = copy(r); write(done, 'd3', 'acked', { doc: contentId(doc('q', 'd1')) }); write(done, 'c', 'keys', { drop: ['d3'], add: [] })
    write(r, 'c', 'keys', { drop: ['d3'], add: [] })
    expect([unsent(r, 'q'), unsent(done, 'q')]).toEqual([[a], []])
  })
})

describe('first of all: who may write (rltp#17)', () => {
  test('the phone accepts beside a change that drops its key: the acceptance has no effect, the laptop\'s declining has it, and nothing is to send, though the document may have gone out', () => {
    const phone = log('a'); write(phone, 'd1', 'asked', { request: 'q' })
    const laptop = copy(phone)
    const a = accept(phone, 'd1', 'q')
    write(laptop, 'c', 'keys', { drop: ['d1'], add: [] }); decline(laptop, 'd2', 'q')
    // until they meet the phone would send
    expect(out(phone, 'q', 'd1')).toEqual([doc('q', 'd1')])
    meet(phone, laptop)
    for (const r of [phone, laptop]) {
      expect(effect(r, a)).toBe('no effect: beside a change that drops its key')
      expect(stands(r, 'q')).toBe('declined')
      expect([out(r, 'q', 'd1'), out(r, 'q', 'd2')]).toEqual([[], []])
      expect(unsent(r, 'q')).toEqual([])
    }
  })
})

describe('entries that have not the form of their kind', () => {
  test('an acceptance without its document or with two, a declining with a document, a request without a name, a taking over that names nothing: each is kept and says nothing', () => {
    const r = log('a'); write(r, 'd1', 'asked', { request: 'q' })
    const bad = [
      write(r, 'd1', 'accepted', { request: 'q' }).id,
      write(r, 'd1', 'accepted', { request: 'q' }, ['one', 'two']).id,
      write(r, 'd1', 'accepted', { request: '' }, ['one']).id,
      write(r, 'd1', 'accepted', { request: 'q', more: 1 }, ['one']).id,
      write(r, 'd1', 'declined', { request: 'q' }, ['one']).id,
      write(r, 'd1', 'declined', { request: 7 }).id,
      write(r, 'd1', 'asked', {}).id,
      write(r, 'd1', 'asked', { request: 'x' }, ['one']).id,
      write(r, 'd1', 'takeover', { accepted: '' }).id,
      write(r, 'd1', 'takeover', { accepted: 'x' }, ['one']).id,
    ]
    expect(bad.map((id) => effect(r, id))).toEqual(bad.map(() => 'no effect: not the form of its kind'))
    expect(stands(r, 'q')).toBe('open')
    expect(stands(r, 'x')).toBe('not asked')
  })
})
