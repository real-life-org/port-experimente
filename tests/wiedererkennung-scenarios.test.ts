import { expect, test } from 'vitest'
import { Carrier, meet, send, tag, type Device } from '../src/lab/wiedererkennung/model'
import { MODEL, Script, again, measure, randomSchedules, type Steps } from '../src/lab/wiedererkennung/scenarios'
import expected from '../src/lab/wiedererkennung/scenarios.expected.json'

// A measurement of a model (src/lab/wiedererkennung/model.ts), pinned so
// that a change of the rule shows what moved. Not a requirement. Names and
// secrets are drawn at random in every run; the facts measured do not
// depend on them, which the repetition checks. What a device shows is
// written in the words of the scenario's script (who met whom), not as a
// count.
test('recognition with the proof in the probe: what the rule gives with several devices, and in the counter-runs of its reviews', () => {
  for (let i = 0; i < 4; i++) expect(measure()).toEqual(expected)
}, 120_000)

// The checks are checks: a model that does something wrong is found, each by the row that names what it did. The
// wrong models are the right one with one step wrapped.

// (a) A unites the first tuple with b with a stranger's instead of with the second tuple with b. The number of a's
// contacts is the same as in the right run; who is in them is not.
const unitesAStranger = (): Steps => {
  let done = false
  return {
    ...MODEL,
    receive: (dev, c) => {
      MODEL.receive(dev, c)
      const pair = [...dev.united][0]
      if (dev.name !== 'a' || done || pair === undefined) return
      const [first] = pair.split('|') as [string], foreign = [...dev.ends.values()].find((e) => !pair.split('|').includes(e.id)) as { id: string }
      dev.united.delete(pair); dev.united.add([foreign.id, first].sort().join('|')); done = true
    },
  }
}
test('a union with a stranger at the same number of contacts is found: by who is in a contact', () => {
  const right = again(), wrong = again(unitesAStranger()), want = expected['two who know each other meet again']
  expect(right).toEqual(want)
  expect(right['where either departs from the script then']).toBe('none')
  expect(wrong['after the two probes arrived, a shows']).not.toBe(want['after the two probes arrived, a shows'])
  expect(wrong['where either departs from the script then']).toMatch(/^joins b#[12] o1#1; keeps b#1 b#2 apart$/)
})

// (b) The encounters with the third person are not booked: `meet` hands back a fresh name and leaves no end on either
// device. The script still has them, so the devices that should hold them are found.
const losesTheThirdPerson = (): Steps => {
  let n = 0
  return { ...MODEL, meet: (d1: Device, d2: Device, c) => (/^x[12]$/.test(d1.name) || /^x[12]$/.test(d2.name) ? `t-lost-${n++}` : meet(d1, d2, c)) }
}
test('encounters with a third person that are not booked are found: by the tuples the script says a device holds', () => {
  const right = randomSchedules(30), wrong = randomSchedules(30, losesTheThirdPerson())
  expect(right['devices that do not show one contact per person met, holding every tuple met with it']).toBe(0)
  expect(wrong['devices that do not show one contact per person met, holding every tuple met with it']).toBeGreaterThan(0)
}, 120_000)

// (g) A device marks every proof its person owes as done without sending it. The sender's mark says nothing is owed;
// the carrier has no proof that was taken in, handed out and booked.
const doneWithoutSending: Steps = { ...MODEL, send: (dev, c) => { for (const p of dev.owed) dev.done.add(p); return send(dev, c) } }
test('a proof marked done without being sent is found: by what the carrier took in, handed out and saw booked', () => {
  const right = again(), wrong = again(doneWithoutSending)
  expect(right['where the proofs the other side fetched and booked do not join the tuples of the two']).toBe('none')
  expect(wrong['where the proofs the other side fetched and booked do not join the tuples of the two']).toBe('a did not prove b#1+b#2, which both admit; a proved b#1 | b#2; b did not prove a#1+a#2, which both admit; b proved a#1 | a#2')
  expect(randomSchedules(30, doneWithoutSending)['persons whose proofs, fetched and booked by a person they met, do not join their tuples with that person']).toBeGreaterThan(0)
}, 120_000)

// A re-encounter vanishes: `meet` answers with the tuple the two persons already have and books nothing new. The
// script counts the encounter itself and does not take an old answer as a new tuple.
const answersAnOldTuple = (): Steps => {
  const first = new Map<string, string>()
  return {
    ...MODEL,
    meet: (d1: Device, d2: Device, c) => {
      const k = [d1.person, d2.person].sort().join('|'), old = first.get(k)
      if (old !== undefined) return old
      const id = meet(d1, d2, c); first.set(k, id); return id
    },
  }
}
test('a re-encounter that makes no new tuple is found: by the encounters the script counted', () => {
  const right = again(), wrong = again(answersAnOldTuple())
  expect(right['where either departs from the script then']).toBe('none')
  expect(wrong['where either departs from the script then']).toBe('the encounter 2 of a with b made no new tuple; the encounter 2 of b with a made no new tuple')
  expect(randomSchedules(30)['devices that do not show one contact per person met, holding every tuple met with it']).toBe(0)
  expect(randomSchedules(30, answersAnOldTuple())['devices that do not show one contact per person met, holding every tuple met with it']).toBeGreaterThan(0)
}, 120_000)

// Both mappings are lost on the way, and the sender then forgets what it owed and united. The devices' lists say
// nothing is owed; what has to be proven comes from the script, what was proven from the carrier, and what the devices
// show is read again after the exchange.
const losesTheMappingsAndForgets: Steps = {
  ...MODEL,
  send: (dev, c) => {
    const put = c.put.bind(c)
    c.put = (to, doc) => { if (doc.kind === 'map') c.drop++; put(to, doc) }
    try { return send(dev, c) } finally { c.put = put; dev.owed.clear(); dev.united.clear() }
  },
}
test('mappings lost on the way, with the sender forgetting them, are found: by the script and the carrier, read after the exchange', () => {
  const right = again(), wrong = again(losesTheMappingsAndForgets), want = expected['two who know each other meet again']
  expect(right).toEqual(want)
  expect(wrong['after the two probes arrived, a shows']).toBe(want['after the two probes arrived, a shows'])
  expect(wrong['where the proofs the other side fetched and booked do not join the tuples of the two']).toBe('a did not prove b#1+b#2, which both admit; a proved b#1 | b#2; b did not prove a#1+a#2, which both admit; b proved a#1 | a#2')
  expect(wrong['after the exchange a shows']).not.toBe(want['after the exchange a shows'])
}, 120_000)

// At the first contact with o1, the second device holds the fresh name but a secret of its own. An encounter made a
// tuple only if both ends hold the same: name, secret, the two sides.
const keyApart = (change: 'other key' | 'no end'): Steps => ({
  ...MODEL,
  meet: (d1: Device, d2: Device, c) => {
    const id = meet(d1, d2, c), end = d2.ends.get(`${id}/b`)
    if (d2.name === 'other-0' && end) { if (change === 'no end') d2.ends.delete(`${id}/b`); else d2.ends.set(`${id}/b`, { ...end, key: 'another secret' }) }
    return id
  },
})
test.each(['other key', 'no end'] as const)('an encounter whose second end holds %s is found: both ends are checked', (change) => {
  const wrong = again(keyApart(change))
  expect(wrong['where either departs from the script then']).toMatch(/^the encounter 1 of a with o1 made no new tuple/)
})

// Three encounters of a and b on one device each: the script admits b#1+b#2 on both sides, and the third with the
// head the opening device certainly listed (the larger name of the first two). A proof over that pair dropped is
// found, although the proofs that were delivered still join the three tuples.
function threeMet (third: 'with the head' | 'with the other'): string[] {
  const w = new Script(MODEL), c = w.carrier(), a = w.device('a', 'a'), b = w.device('b', 'b')
  const ids = [w.meet(a, b, c), w.meet(a, b, c), w.meet(a, b, c)] as [string, string, string]
  const head = [ids[0], ids[1]].sort()[1] as string, other = head === ids[0] ? ids[1] : ids[0]
  const deliver = (x: string, y: string): void => {
    const [p, on] = [x, y].sort() as [string, string], ex = a.ends.get(`${p}/a`), eon = a.ends.get(`${on}/a`), at = b.ends.get(`${on}/b`)
    if (!ex || !eon || !at) throw new Error('no end')
    const value = tag('map', ex, 'a', eon, 'a'), doc = { id: value, kind: 'map' as const, on, from: 'a' as const, tags: [value] }
    c.put('b', doc); c.fetch(at); c.acked.add(doc.id)
  }
  deliver(ids[0], ids[1]); deliver(ids[2], third === 'with the head' ? head : other)
  const missing = [w.label('a', ids[2]), w.label('a', head)].sort().join('+')
  return w.unproven('a', 'b', c).map((x) => x.replace(missing, '<third+head>'))
}
test('a pair both admit by the script whose proof is missing is found, also where the delivered proofs join the tuples', () => {
  expect(threeMet('with the head')).toEqual([])
  expect(threeMet('with the other')).toEqual(['a did not prove <third+head>, which both admit'])
})

// Both mappings are handed in under one document id, and the carrier loses only b's. Fetching and booking that id
// says nothing about b's mapping: a debt is fulfilled only by its own concrete shipment.
const P_ROW = 'where the proofs the other side fetched and booked do not join the tuples of the two'
const oneIdForBoth: Steps = {
  ...MODEL,
  send: (dev, c) => {
    const put = c.put
    c.put = (to, doc) => { if (doc.kind === 'map') { doc = { ...doc, id: 'one-id' }; if (doc.from === 'b') c.drop = 1 } put.call(c, to, doc) }
    try { return send(dev, c) } finally { c.put = put }
  },
}
test('two mappings under one document id, one of them lost, are found: a debt is fulfilled only by its own shipment', () => {
  const wrong = again(oneIdForBoth)[P_ROW] as string
  expect(again()[P_ROW]).toBe('none')
  expect(wrong).toContain("two different documents carry the id of b's mapping over a#1+a#2")
  expect(wrong).toContain('b did not prove a#1+a#2, which both admit')
})
