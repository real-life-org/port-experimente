// What the entries of a log name as their contents goes into the store with them (src/lab/blind-holder/RECOVERY.md),
// run across both benches: a message held down in the log of a relation (src/lab/log-many/RELATION.md), every
// device gone, a new phone with nothing but the secret of recovery.
import { describe, expect, test } from 'vitest'
import { Holder } from '../src/lab/blind-holder/holder'
import { fetchAll, goOn, lacks, Store, type StoreRules } from '../src/lab/blind-holder/store'
import { deviceKey, person } from '../src/lab/log-many/many'
import { friendSends, level, opens, pickUp, release, resumes, shows, world, writes, wrote } from '../src/lab/log-many/relation'

const SECRET = 'the secret of recovery'
const VIA = { domain: 'line.example', nonce: 'n-1' }
/** A writes "hello" and goes down before it is sent, takes a document in, and saves; then every device is gone */
function lost (rules: Partial<StoreRules> = {}) {
  const hs = [new Holder({ limit: 100_000 })]
  const p = person('a key per device', ['M', 'A', 'B'], 1)
  const store = new Store(p, hs, SECRET, rules)
  const w = world(p, 0)
  expect(opens(w, 'A', 't-1', VIA)).toBe('said')
  const m = writes(w, 'A', 'hello', 't-1', { stop: 'after the entry' })
  const doc = friendSends(w, 'from the friend', VIA)
  expect(pickUp(w, 'A', VIA)).toBe('held down'); release(w, 'A')
  level(w, 'A', 'M')
  store.save('A')
  const found = fetchAll(SECRET, hs)
  return { p, store, msg: m.msg, doc: doc.id, found }
}

describe('a new phone, and a message that was held down and never sent', () => {
  test('the store has the text with the entry: nothing is lacking, the new phone shows the message and the document with their texts, and sends the message in place of the device that is gone, under its id', () => {
    const { p, store, msg, doc, found } = lost()
    expect(lacks(p, store, 'A', found)).toEqual([])
    expect(found.withoutContent).toBe(0)
    goOn(p, found, 'N')
    const w = world(p, 0)
    expect(wrote(w, 'N')).toEqual({ sent: [{ msg, text: 'hello', by: [deviceKey(0, 'A')] }], open: [] })
    expect(shows(w, 'N').docs.map((d) => [d.doc, d.text])).toEqual([[doc, 'from the friend']])
    expect(resumes(w, 'N')).toEqual([msg])
    expect(w.got[msg]).toEqual({ text: 'hello', arrived: 1 })
  })
  test('run wrong on purpose, the contents are not saved: the store is told to lack them, the new phone shows a message without a text and sends nothing', () => {
    const { p, store, msg, found } = lost({ contents: false })
    expect(lacks(p, store, 'A', found).filter((x) => x.startsWith('content '))).toHaveLength(2)
    // (the phone can tell by itself: two found entries name a content it did not find)
    expect(found.withoutContent).toBe(2)
    goOn(p, found, 'N')
    const w = world(p, 0)
    expect(wrote(w, 'N').sent).toEqual([{ msg, text: null, by: [deviceKey(0, 'A')] }])
    expect(resumes(w, 'N')).toEqual([])
    expect(w.got).toEqual({})
  })
  test('the saving device has the entries and not their contents, another device has them: the store is told to lack them, and the phone can tell', () => {
    const hs = [new Holder({ limit: 100_000 })]
    const p = person('a key per device', ['M', 'A', 'B'], 1)
    const store = new Store(p, hs, SECRET)
    const w = world(p, 0)
    opens(w, 'A', 't-1', VIA)
    writes(w, 'A', 'hello', 't-1', { stop: 'after the entry' })
    level(w, 'A', 'M', { originals: false })
    store.save('M')
    const found = fetchAll(SECRET, hs)
    expect(lacks(p, store, 'M', found).filter((x) => x.startsWith('content '))).toHaveLength(1)
    expect(found.withoutContent).toBe(1)
  })
})
