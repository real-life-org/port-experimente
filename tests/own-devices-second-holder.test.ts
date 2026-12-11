// own-devices, a second holder over the same seed: what it gives out by
// itself, measured against the published library and held as data
// (own-devices/SECOND-HOLDER.md). The statements below are read from the
// measurement, not from the stored file.
import { readFileSync, writeFileSync } from 'node:fs'
import { afterAll, afterEach, beforeAll, describe, expect, test } from 'vitest'
import { MODES, measure, type Fate, type Measured, type Mode } from '../src/lab/own-devices/second-holder'

const FILE = new URL('../src/lab/own-devices/second-holder.expected.json', import.meta.url)
/** `OWN_DEVICES_WRITE=1` writes the measurement to the stored file, once it ran to its end and every statement
 *  below held of it; nothing is compared with the old file then */
const writing = process.env.OWN_DEVICES_WRITE === '1'
let got: Measured = {}, failed = false, measured = false
const stored: Measured = writing ? {} : JSON.parse(readFileSync(FILE, 'utf8'))
beforeAll(async () => { got = await measure(); measured = true }, 600_000)
afterEach((ctx) => { if (ctx.task.result?.state === 'fail') failed = true })
// (only a measurement that ran to its end and of which every statement held replaces the stored one)
afterAll(() => { if (writing && measured && !failed && Object.keys(got).length > 0) writeFileSync(FILE, JSON.stringify(got, null, 2) + '\n') })
const all = <T>(f: (name: string, m: Measured[string]) => T[]): T[] => [...new Set(Object.entries(got).flatMap(([name, m]) => f(name, m)))].sort()

describe('a second holder over the same seed', () => {
  test.skipIf(writing)('the measurement is the stored one, field by field', () => {
    expect(Object.keys(got)).toEqual(Object.keys(stored))
    for (const [name, m] of Object.entries(got)) {
      const want = stored[name]!
      for (const mode of MODES) {
        for (const key of new Set([...Object.keys(m.rows[mode]), ...Object.keys(want.rows[mode])])) expect([name, mode, key, m.rows[mode][key]]).toEqual([name, mode, key, want.rows[mode][key]])
        expect([name, mode, m.facts[mode], m.friend[mode]]).toEqual([name, mode, want.facts[mode], want.friend[mode]])
      }
      expect([name, m.devicesDiffer, m.open]).toEqual([name, want.devicesDiffer, want.open])
    }
  })

  const SIX = ['anchor-mapping/0.3', 'continuity-probe/0.1', 'group-star/0.1', 'membership-prelude-reply/0.1', 'star/0.2', 'x-access-page/0.1']
  /** the kinds of `who`'s documents the friend refused in the runs `mode` */
  const refusedAtFriend = (mode: Mode, who: string): string[] => all((_n, m) => m.facts[mode].atFriend.filter((x) => x.startsWith(`${who} `) && x.includes(': refused')).map((x) => x.split(' ')[1]!.replace(/:$/, '')))
  /** per kind, on how many of the five days `who` sent it again in the runs `mode` */
  const again = (mode: Mode, who: string): Record<string, number[]> => {
    const out: Record<string, Set<number>> = {}
    for (const m of Object.values(got)) for (const x of m.facts[mode].repeated) { const [, day, w, kind] = /^day (\d): (\w+) (\S+)$/.exec(x)!; if (w === who) (out[kind!] ??= new Set()).add(Number(day)) }
    return Object.fromEntries(Object.entries(out).sort().map(([k, v]) => [k, [...v].sort()]))
  }
  const EVERY_DAY = [1, 2, 3, 4, 5]

  test('fifteen scenarios, seven with the phone at rest and eight with something open on it; every run comes to rest and no envelope is left without a taker', () => {
    expect([Object.values(got).filter((m) => !m.open).length, Object.values(got).filter((m) => m.open).length]).toEqual([7, 8])
    expect(all((name, m) => MODES.filter((mode) => m.facts[mode].unsettled || m.facts[mode].lost.length > 0).map((mode) => `${name}: ${mode}`))).toEqual([])
  })
  test('the laptop alone, the phone off, in these fifteen: no delivery is refused, and the friend shows what it does with one device and holds as many things to send', () => {
    expect(all((name, m) => (m.facts.alone.atFriend.some((x) => x.includes(': refused')) || m.facts.alone.refusedOfFriend.length > 0 || !m.friend.alone.shows || !m.friend.alone.owes ? [name] : []))).toEqual([])
  })
  test('in every run the friend shows what it shows with one device (contacts with verification, trust and name; groups with phase and the numbers of members and of pending; the number of relationships; the inbox; the kinds of open questions)', () => {
    expect(all((name, m) => MODES.filter((mode) => !m.friend[mode].shows).map((mode) => `${name}: ${mode}`))).toEqual([])
  })
  test('what the friend holds is not the same everywhere: where both devices issued an invitation and both get every envelope, the friend held two invitations, accepted twice and is left with another number of things to send', () => {
    expect(all((name, m) => MODES.filter((mode) => !m.friend[mode].owes).map((mode) => `${name}: ${mode}`))).toEqual([
      'an invitation issued and not yet given to the carrier; the friend accepts: both', 'an invitation issued and not yet given to the carrier; the friend accepts: both-L',
    ])
    const m = got['an invitation issued and not yet given to the carrier; the friend accepts']!
    expect([m.rows.one['taken by the person\'s devices']!.includes('the friend holds 1 invitation(s)'), m.rows.both['taken by the person\'s devices']!.includes('the friend holds 2 invitation(s)')]).toEqual([true, true])
  })
  test('every acknowledgement of a device of the person that reached the friend, the friend answered as new or as known, never with a refusal; acknowledgements reached it in every kind of run', () => {
    expect(all((_n, m) => MODES.flatMap((mode) => m.facts[mode].atFriend.filter((x) => x.includes(' delivery-ack/') && x.includes(': refused'))))).toEqual([])
    // (said of those that were delivered: where one device picks up, the other one may have none to send)
    for (const mode of MODES) expect([mode, all((_n, m) => m.facts[mode].atFriend.filter((x) => x.includes(' delivery-ack/'))).length > 0]).toEqual([mode, true])
    // of the laptop's, one that is the phone's very envelope and one that matches none of the phone's both occur
    expect(all((_n, m) => m.facts.both.atFriend.filter((x) => x.startsWith('laptop delivery-ack/0.1')))).toEqual(['laptop delivery-ack/0.1 (the phone\'s very envelope): duplicate-known', 'laptop delivery-ack/0.1: duplicate-known', 'laptop delivery-ack/0.1: unique'])
  })
  test('where an envelope comes from is said only as far as it was seen: the laptop sends the phone\'s very envelope of an acknowledgement, and where the phone alone picks up also of a message and a prelude request it had not handed over; with the phone off nothing is said', () => {
    const very = (mode: Mode): string[] => all((_n, m) => m.facts[mode].same)
    expect([very('alone'), very('both'), very('both-L'), very('pick-T'), very('pick-L')]).toEqual([[], ['delivery-ack/0.1'], ['delivery-ack/0.1'], ['delivery-ack/0.1', 'membership-prelude-request/0.1', 'message/0.1'], ['delivery-ack/0.1']])
    // with the phone off the run names no origin at all
    expect(all((_n, m) => m.facts.alone.atFriend.filter((x) => x.includes('very envelope')))).toEqual([])
    // field for field: the same envelope with its fields in another order is the same envelope
    const m = got['a message written and not yet given to the carrier']!
    expect(m.facts['pick-T'].atFriend.filter((x) => x.startsWith('laptop message/'))).toEqual(['laptop message/0.1 (the phone\'s very envelope): duplicate-known'])
  })
  test('both get every envelope: where both devices produce one of six kinds for one cause, the friend takes the one of the device served first and refuses the other one\'s, whichever device that is', () => {
    expect([refusedAtFriend('both', 'laptop'), refusedAtFriend('both', 'phone'), refusedAtFriend('both-L', 'phone'), refusedAtFriend('both-L', 'laptop')]).toEqual([SIX, [], SIX, []])
    // in the order the deliveries were made: every refusal follows a document of the same kind from the device
    // served first, which the friend took as new
    const seen = (mode: Mode): string[] => all((_n, m) => m.facts[mode].conflicts)
    expect([seen('both'), seen('both-L')]).toEqual([SIX.map((k) => `${k}: phone unique, then laptop refused`), SIX.map((k) => `${k}: laptop unique, then phone refused`)])
    // a profile, an invitation and a welcome are taken from both devices
    for (const kind of ['profile/0.1', 'membership-invite/0.2', 'x-membership-welcome/0.1']) for (const mode of ['both', 'both-L'] as const) {
      expect([kind, mode, all((_n, m) => m.facts[mode].atFriend.filter((x) => x.includes(` ${kind}`) && x.includes(': refused')))]).toEqual([kind, mode, []])
    }
    const why = all((_n, m) => m.facts.both.atFriend.filter((x) => x.includes(': refused')).map((x) => x.replace(/^laptop (\S+): refused: /, '$1: ')))
    expect(why).toEqual(['anchor-mapping/0.3: validation-failed RLTP-TRU-6270', 'continuity-probe/0.1: validation-failed RLTP-TRU-6700', 'group-star/0.1: validation-failed RLTP-TRU-5150',
      'membership-prelude-reply/0.1: validation-failed RLTP-MT-3965', 'star/0.2: validation-failed RLTP-TRU-5150', 'x-access-page/0.1: validation-failed'])
  })
  test('both get every envelope: the device whose document was refused sends it again on each of the five days after, for five of the six kinds', () => {
    const five = Object.fromEntries(SIX.filter((k) => !k.startsWith('continuity-probe')).map((k) => [k, EVERY_DAY]))
    expect([again('both', 'laptop'), again('both', 'phone'), again('both-L', 'phone'), again('both-L', 'laptop')]).toEqual([five, {}, five, {}])
  })
  test('both get every envelope: a device refuses the friend\'s answer to its sister\'s document, in either order', () => {
    const list = ['laptop delivery-ack/0.1', 'laptop membership-accept/0.2', 'laptop x-access-page/0.1', 'laptop x-access-sync/0.1', 'laptop x-membership-welcome/0.1', 'phone delivery-ack/0.1', 'phone membership-accept/0.2']
    expect([all((_n, m) => m.facts.both.refusedOfFriend), all((_n, m) => m.facts['both-L'].refusedOfFriend)]).toEqual([list, list])
  })
  test('one device picks up: the other one never hears of what was answered and sends what it holds open again on each of the five days; the friend takes a message, a profile and a prelude request as known and refuses a second trust document and group star', () => {
    const open = { 'anchor-mapping/0.3': EVERY_DAY, 'group-star/0.1': EVERY_DAY, 'membership-prelude-request/0.1': EVERY_DAY, 'message/0.1': EVERY_DAY, 'profile/0.1': EVERY_DAY }
    expect([again('pick-T', 'laptop'), again('pick-T', 'phone'), again('pick-L', 'phone'), again('pick-L', 'laptop')]).toEqual([open, {}, open, {}])
    expect([refusedAtFriend('pick-T', 'laptop'), refusedAtFriend('pick-L', 'phone')]).toEqual([['anchor-mapping/0.3', 'group-star/0.1'], ['anchor-mapping/0.3', 'group-star/0.1']])
    expect(all((_n, m) => m.facts['pick-T'].atFriend.filter((x) => /^laptop (message|membership-prelude-request)\//.test(x)))).toEqual(['laptop membership-prelude-request/0.1 (the phone\'s very envelope): duplicate-known', 'laptop message/0.1 (the phone\'s very envelope): duplicate-known'])
  })
  test('where the two devices end showing different things: after an acceptance or a confirmation on one device where both get every envelope; and in seven scenarios where one device picks up', () => {
    const three = ['a card shown; a stranger scans it; the person confirms on one device', 'an invitation of the friend waits for the person; the person accepts on one device', 'at rest; the friend invites into a group; the person accepts on one device']
    const seven = [...three, 'an invitation issued and not yet given to the carrier; the friend accepts', 'at rest; the friend sets a profile', 'at rest; the friend trusts', 'at rest; the friend writes a message'].sort()
    const differ = (mode: Mode): string[] => all((name, m) => (m.devicesDiffer.includes(mode) ? [name] : []))
    expect([differ('both'), differ('both-L'), differ('pick-T'), differ('pick-L')]).toEqual([three, three, seven, seven])
  })
})

describe('a second holder over the same seed: what an acknowledgement settles', () => {
  /** every document's fate in the runs `mode`, with its scenario */
  const fates = (mode: Mode): Array<Fate & { name: string }> => Object.entries(got).flatMap(([name, m]) => m.facts[mode].documents.map((f) => ({ ...f, name })))
  const friends = (f: Fate): boolean => f.senders.includes('friend')
  const order = (mode: Mode): [string, string] => (mode === 'both-L' ? ['laptop', 'phone'] : ['phone', 'laptop'])

  test('no acknowledgement marked another document than the one it is for: every one a device took marked exactly its document, or no document; of some the run did not see what they are for', () => {
    const marks = all((_n, m) => MODES.flatMap((mode) => m.facts[mode].acks.map((x) => x.slice(x.indexOf(': ') + 2))))
    expect(marks).toEqual(['its document', 'nothing', 'origin not seen'])
    // those whose origin was not seen come of the phone, from before the copy
    expect(all((_n, m) => MODES.flatMap((mode) => m.facts[mode].acks.filter((x) => x.endsWith('origin not seen'))))).toEqual(['phone to friend (unique): origin not seen'])
    // an acknowledgement taken as known marks nothing
    expect(all((_n, m) => MODES.flatMap((mode) => m.facts[mode].acks.filter((x) => x.includes('(duplicate-known)') && !x.endsWith(': nothing'))))).toEqual([])
  })
  test('a document is held as delivered only by a device that took an acknowledgement for it from someone who took the document', () => {
    for (const mode of MODES) for (const f of fates(mode)) for (const [holder, status] of Object.entries(f.held)) {
      if (status !== 'delivered') continue
      expect([mode, f.name, f.kind, holder, f.takers.some((t) => f.confirmed.includes(`${t} to ${holder}`) && f.acknowledged.includes(`${t} marked`))]).toEqual([mode, f.name, f.kind, holder, true])
    }
  })
  test('every document of the friend ends as delivered at the friend and is not sent again in the five days after, in every run; where one device picks up, that device alone took it', () => {
    for (const mode of MODES) expect([mode, fates(mode).filter(friends).filter((f) => f.held.friend !== 'delivered' || Object.keys(f.again).length > 0).map((f) => f.kind)]).toEqual([mode, []])
    const takers = (mode: Mode): string[] => [...new Set(fates(mode).filter(friends).map((f) => f.takers.join(' and ')))].sort()
    expect([takers('one'), takers('alone'), takers('pick-T'), takers('pick-L')]).toEqual([['phone'], ['laptop'], ['phone'], ['laptop']])
    expect([takers('both'), takers('both-L')]).toEqual([['laptop', 'laptop and phone', 'phone'], ['laptop', 'laptop and phone', 'phone']])
  })
  test('both get every envelope: of a document of the friend both devices took, the acknowledgement of the device served first marks it and no later one does; of one only one device took, that device\'s marks it, also where it is served second', () => {
    for (const mode of ['both', 'both-L'] as const) {
      const [first, second] = order(mode)
      for (const f of fates(mode).filter(friends)) {
        if (f.takers.length === 2) {
          expect([mode, f.name, f.kind, f.acknowledged.slice(0, 2), f.acknowledged.slice(1).some((x) => x.endsWith('marked'))]).toEqual([mode, f.name, f.kind, [`${first} marked`, `${second} nothing`], false])
        } else {
          // the other device refused it
          expect([mode, f.name, f.kind, f.refusers.length, f.acknowledged[0]]).toEqual([mode, f.name, f.kind, 1, `${f.takers[0]} marked`])
        }
      }
      // the case in which the device served second is the one whose acknowledgement marks occurs
      expect([mode, fates(mode).filter(friends).filter((f) => f.takers.length === 1 && f.takers[0] === second).length > 0]).toEqual([mode, true])
    }
  })
  test('a document both devices of the person hold: where both get the friend\'s acknowledgement, both hold it as delivered; where one picks up, the other holds it as submitted, and that device sends it again on each of the five days', () => {
    const shared = (mode: Mode): string[] => [...new Set(fates(mode).filter((f) => 'phone' in f.held && 'laptop' in f.held).map((f) => `${f.kind}: phone ${f.held.phone}, laptop ${f.held.laptop}, again ${JSON.stringify(f.again)}`))].sort()
    const kinds = ['membership-prelude-request/0.1', 'message/0.1']
    const both = kinds.map((k) => `${k}: phone delivered, laptop delivered, again {}`)
    expect([shared('both'), shared('both-L')]).toEqual([both, both])
    expect([shared('pick-T'), shared('pick-L')]).toEqual([kinds.map((k) => `${k}: phone delivered, laptop submitted, again {"laptop":5}`), kinds.map((k) => `${k}: phone submitted, laptop delivered, again {"phone":5}`)])
  })
  test('the device that still holds a document as submitted at the end is the one that sent it again, on each of the five days; only a continuity probe it did not send again; a device that holds a document as delivered did not', () => {
    for (const mode of MODES) for (const f of fates(mode)) for (const [holder, status] of Object.entries(f.held)) {
      const want = status === 'submitted' && !f.kind.startsWith('continuity-probe/') ? 5 : undefined
      expect([mode, f.name, f.kind, holder, status, f.again[holder]]).toEqual([mode, f.name, f.kind, holder, status, want])
    }
    // among them a document the friend took: its acknowledgement went to the device that picks up
    expect(fates('pick-T').filter((f) => f.takers.includes('friend') && f.held.laptop === 'submitted' && !('phone' in f.held)).map((f) => f.kind)).toEqual(['profile/0.1'])
  })
  test('an acknowledgement taken as new that marks no document comes from the device served second, where both get every envelope', () => {
    const idle = (mode: Mode): string[] => all((_n, m) => m.facts[mode].acks.filter((x) => x.includes('(unique): nothing')))
    expect([idle('one'), idle('alone'), idle('both'), idle('both-L'), idle('pick-T'), idle('pick-L')]).toEqual([[], [], ['laptop to friend (unique): nothing'], ['phone to friend (unique): nothing'], [], []])
  })
})
