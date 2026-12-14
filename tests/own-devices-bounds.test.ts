// own-devices, sizes: everything a device deposits for its sister is small
// enough to travel, however much the two hold (own-devices/CUSTODY.md,
// "Sizes"). The carrier's stand-in lets an item that is too large fall and
// says nothing, as the mediator's leg was measured to
// (trust-protocol `binding/README.md`).
import { describe, expect, test } from 'vitest'
import { Carrier, READ_MAX, Station, hashOf, sizeOf, type Envelope, type Item } from '../src/lab/own-devices/custody'
import { problems, problemsAtRest, settle, step, world } from '../src/lab/own-devices/custody-run'

/* eslint-disable @typescript-eslint/no-explicit-any */
const env = (n: number): Envelope => ({ rkid: 'r', epk: 'e', nonce: 'n', ciphertext: `c${n}` })

describe('sizes: the carrier\'s stand-in', () => {
  test('an envelope travels up to 87 557 bytes and any other item up to 65 536; one byte more is gone, and the depositor is told nothing', () => {
    const c = new Carrier()
    c.open('T')
    const big = (bytes: number): Envelope => { const e = { rkid: 'r', epk: 'e', nonce: 'n', ciphertext: '' }; e.ciphertext = 'x'.repeat(bytes - sizeOf(e)); return e }
    const entry = (bytes: number): Item => { const i: any = { id: 'L.1', kind: 'entry', body: { id: 'L.1', writer: 'L', n: 1, hash: '' } }; i.body.hash = 'h'.repeat(bytes - sizeOf(i)); return i }
    const items: Array<[Item, boolean]> = [
      [{ id: hashOf(big(Carrier.ENVELOPE)), kind: 'bytes', body: big(Carrier.ENVELOPE) }, true],
      [{ id: hashOf(big(Carrier.ENVELOPE + 1)), kind: 'bytes', body: big(Carrier.ENVELOPE + 1) }, false],
      [entry(Carrier.ITEM), true], [entry(Carrier.ITEM + 1), false],
    ]
    expect(items.map(([i]) => sizeOf(i.kind === 'bytes' ? i.body : i))).toEqual([87_557, 87_558, 65_536, 65_537])
    for (const [item, kept] of items) {
      expect(c.post('L', 'T', item)).toBeUndefined()
      expect([Carrier.fits(item), c.fetch('T').some((x) => x.id === item.id && sizeOf(x) === sizeOf(item))]).toEqual([kept, kept])
      for (const x of c.fetch('T')) c.drop('T', x)
    }
  })
})

describe('sizes: what a device deposits', () => {
  test('the word of what a device holds of its sister\'s has one size, with 300 envelopes held as with none; a list of what is held grows by 24 bytes an envelope and would be too large to travel from the 2729th on', async () => {
    const w = await world(0xe1)
    const N = 300
    for (let i = 0; i < N; i++) w.carrier.offer(env(i))
    for (const s of ['L.pick', 'L.release']) await step(w, s)
    expect(w.L.disk.read().log.length).toBe(N)
    // every word that crosses, by its size: read at the carrier, from the item itself
    const words: number[] = []
    const watch = w.carrier.watch!
    w.carrier.watch = (c) => { if (c.at === 'post' && (c.item as any)?.kind === 'have') words.push(sizeOf(c.item)); watch(c) }
    for (let rounds = 0; w.L.disk.read().sister.env < N; rounds++) {
      if (rounds > 60) throw new Error('the envelopes do not get across')
      for (const s of ['L.post', 'T.fetch', 'T.drop', 'T.post', 'L.fetch', 'L.drop']) await step(w, s)
      expect(await problems(w)).toEqual([])
    }
    expect([Object.keys(w.T.disk.read().bytes).length, w.T.disk.read().log.length, w.L.disk.read().sister]).toEqual([N, N, { n: N, env: N }])
    expect([words.length > 10, Math.min(...words), Math.max(...words)]).toEqual([true, 54, 56])
    // the list this word replaces: the hashes of what the phone holds
    const list = (n: number): number => sizeOf({ id: 'have:T', kind: 'have', body: { n: N, bytes: Object.keys(w.T.disk.read().bytes).sort().slice(0, n) } })
    // each further hash adds 24 bytes; the largest list that still travels names this many envelopes
    const each = (list(N) - list(1)) / (N - 1)
    expect([each, Math.floor((Carrier.ITEM - list(1)) / each) + 1]).toEqual([24, 2728])
  }, 300_000)

  test('the largest entries a device writes are far below the bound: an entry `sent` and an entry `got` for the longest text there is, with every character written as six, and an entry `read` of as many lines as one may name, with ids of 36 characters', async () => {
    const text = '\u0001'.repeat(4096), mid = '0'.repeat(36), digest = `uEi${'A'.repeat(43)}`, contact = `c-uEi${'A'.repeat(43)}`, hash = hashOf(env(1))
    const entries: Array<[string, any]> = [
      ['sent', { id: 'L.99999', writer: 'L', n: 99999, hash, sent: { act: 'writing-99999', contact, text, at: 1_800_000_000_000, digest, mid } }],
      ['got', { id: 'L.99999', writer: 'L', n: 99999, hash, got: { mid, digest, contact, text, at: 1_800_000_000_000 } }],
      ['read', { id: 'L.99999', writer: 'L', n: 99999, hash: '', read: { mids: Array.from({ length: READ_MAX }, (_, i) => String(i).padStart(36, '0')) } }],
    ]
    const sizes = Object.fromEntries(entries.map(([kind, body]) => [kind, sizeOf({ id: body.id, kind: 'entry', body })]))
    expect(sizes).toEqual({ sent: 24_909, got: 24_886, read: 19_606 })
    expect(Object.values(sizes).every((n) => n < Carrier.ITEM / 2)).toBe(true)
  })

  test('the longest text there is goes the whole way: the friend writes 4096 characters that are written as six each; the laptop picks the message up, takes it over and hands it on; every item fits, and both devices show the text', async () => {
    const w = await world(0xe3)
    const long = '\u0001'.repeat(4096)
    const sizes: number[] = []
    const watch = w.carrier.watch!
    w.carrier.watch = (c) => { if (c.at === 'post') sizes.push(sizeOf((c.item as any).kind === 'bytes' ? (c.item as any).body : c.item)); watch(c) }
    for (const s of [`B.offer:m1~${long}`, 'L.pick', 'L.release', 'L.process', 'L.take', 'L.post', 'T.fetch']) { await step(w, s); expect([s.slice(0, 12), await problems(w)]).toEqual([s.slice(0, 12), []]) }
    await settle(w, async (s) => { expect([s, await problems(w)]).toEqual([s, []]) })
    expect(await problemsAtRest(w)).toEqual([])
    expect([w.T.talks().map((l) => l.text === long), w.L.talks().map((l) => l.text === long)]).toEqual([[true], [true]])
    // the envelope, as its own item, and the entry `got` that carries the text again
    expect([Math.max(...sizes) < Carrier.ITEM, sizes.filter((n) => n > 20_000).length >= 2, sizeOf(w.docs.get('m1')!.envelope)]).toEqual([true, true, 33_634])
  }, 120_000)

  test('the word says up to which entry the envelopes are held, and no further: a phone whose postbox lost an envelope says so, and the laptop deposits the envelope again; a phone that says it holds it is told at that step', async () => {
    const steps = ['B.offer:m1', 'L.pick', 'L.release', 'L.post', 'lose:T:m1', 'T.fetch', 'T.drop', 'T.post']
    const w = await world(0xe7)
    for (const s of steps) { await step(w, s); expect([s, await problems(w)]).toEqual([s, []]) }
    expect(w.carrier.fetch('L').map((x) => x.body)).toEqual([{ n: 1, env: 0 }])
    expect([await step(w, 'L.fetch'), await step(w, 'L.drop'), await step(w, 'L.post')]).toEqual([['L fetch have:T'], ['L peek have:T', 'L drop have:T'], ['L post>T m1']])
    /** says it holds the envelopes of every entry it holds */
    class SaysItHasThemAll extends Station {
      protected holdsOfHers (d: any): { n: number, env: number } { const h = super.holdsOfHers(d); return { n: h.n, env: h.n } }
    }
    const v = await world(0xe9, { T: SaysItHasThemAll })
    let last: string[] = []
    for (const s of steps) { await step(v, s); last = await problems(v) }
    expect(last).toEqual(['C-8: T says it holds the envelopes of the sister\'s entries up to 1 and does not hold the one of L.1'])
  }, 60_000)

  test('a device that deposits what is too large is told at that step, and the item is gone', async () => {
    /** says what it holds as a list of every envelope, as the word once was */
    class ListsWhatItHolds extends Station {
      protected deposit (item: Item): void { super.deposit(item.kind === 'have' ? { ...item, body: { ...item.body, bytes: Array.from({ length: 3000 }, (_, i) => hashOf(env(i))) } } as any : item) }
    }
    const w = await world(0xe5, { T: ListsWhatItHolds })
    for (const s of ['B.offer:m1', 'L.pick', 'L.post', 'T.fetch']) await step(w, s)
    expect(await problems(w)).toEqual([])
    expect(await step(w, 'T.post')).toEqual(['T post>L have:T (gone)'])
    expect((await problems(w)).filter((p) => p.startsWith('C-9'))).toEqual(['C-9: T deposited have:T, 72062 bytes, which is too large to travel'])
    expect(w.carrier.inBox('L')).toEqual([])
  }, 60_000)
})
