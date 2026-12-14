// own-devices, sizes: everything a device deposits for its sister is small
// enough to travel, however much the two hold (own-devices/CUSTODY.md,
// "Sizes"). The carrier's stand-in lets an item that is too large fall and
// says nothing, as the mediator's leg was measured to
// (trust-protocol `binding/README.md`).
import { describe, expect, test } from 'vitest'
import { Carrier, NAME_MAX, READ_MAX, Station, TEXT_MAX, entryOf, hashOf, sizeOf, type Envelope, type Item } from '../src/lab/own-devices/custody'
import { entryReads, problems, problemsAtRest, settle, step, world } from '../src/lab/own-devices/custody-run'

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
    // two numbers: the word's size grows with their digits and with nothing else
    const word = (n: number): number => sizeOf({ id: 'have:T', kind: 'have', body: { n, env: n } })
    expect([word(0), word(300), word(1000), word(Number.MAX_SAFE_INTEGER)]).toEqual([52, 56, 58, 82])
    // the list this word replaces: the hashes of what the phone holds
    const list = (n: number): number => sizeOf({ id: 'have:T', kind: 'have', body: { n: N, bytes: Object.keys(w.T.disk.read().bytes).sort().slice(0, n) } })
    // each further hash adds 24 bytes; the largest list that still travels names this many envelopes
    const each = (list(N) - list(1)) / (N - 1)
    expect([each, Math.floor((Carrier.ITEM - list(1)) / each) + 1]).toEqual([24, 2728])
  }, 300_000)

  test('an entry has a largest size: every name in it is bounded and so is its text; the largest entry of each kind that a device or the run still reads is below the bound, and one field longer is read by neither', () => {
    const name = 'x'.repeat(NAME_MAX), text = '\u0001'.repeat(TEXT_MAX), n = Number.MAX_SAFE_INTEGER
    const base = { id: `L.${n}`, writer: 'L', n, hash: name }
    const largest: Record<string, any> = {
      picked: base,
      delivered: { ...base, delivered: true },
      sent: { ...base, sent: { act: name, contact: name, text, at: 1_800_000_000_000, digest: name, mid: name } },
      got: { ...base, got: { mid: name, digest: name, contact: name, text, at: 1_800_000_000_000 } },
      read: { ...base, hash: '', read: { mids: Array.from({ length: READ_MAX }, (_, i) => String(i).padStart(NAME_MAX, '0')) } },
    }
    for (const [kind, body] of Object.entries(largest)) expect([kind, entryOf(body) !== null, entryReads(body)]).toEqual([kind, true, true])
    // (the text is written as six bytes a character: no text of 4096 code points is larger as JSON)
    const sizes = Object.fromEntries(Object.entries(largest).map(([kind, body]) => [kind, sizeOf({ id: body.id, kind: 'entry', body })]))
    expect(sizes).toEqual({ picked: 185, delivered: 202, sent: 25_098, got: 25_024, read: 33_639 })
    expect(Math.max(...Object.values(sizes))).toBeLessThan(Carrier.ITEM)
    // with names of characters that are written as six bytes each, the worst there is, the kinds with one text
    // still fit; an entry `read` at its bounds does not, and is cut by its size where it is written (below)
    const worst = '\u0001'.repeat(NAME_MAX)
    const heavy = { ...base, hash: worst, sent: { act: worst, contact: worst, text, at: 1_800_000_000_000, digest: worst, mid: worst } }
    expect([entryOf(heavy) !== null, entryReads(heavy), sizeOf({ id: heavy.id, kind: 'entry', body: heavy }) < Carrier.ITEM]).toEqual([true, true, true])
    // one more than the bound, field by field
    const long = 'x'.repeat(NAME_MAX + 1)
    for (const [what, body] of [
      ['hash', { ...base, hash: long }],
      ['act', { ...base, sent: { ...largest.sent.sent, act: long } }], ['contact', { ...base, sent: { ...largest.sent.sent, contact: long } }],
      ['digest', { ...base, got: { ...largest.got.got, digest: long } }], ['mid', { ...base, got: { ...largest.got.got, mid: long } }],
      ['text', { ...base, got: { ...largest.got.got, text: text + 'a' } }], ['text of two-unit characters', { ...base, sent: { ...largest.sent.sent, text: '😀'.repeat(TEXT_MAX + 1) } }],
      ['an id among those read', { ...base, hash: '', read: { mids: [long] } }], ['one line too many', { ...base, hash: '', read: { mids: Array.from({ length: READ_MAX + 1 }, (_, i) => `m${i}`) } }],
      ['a place that is no whole number a device can count to', { ...base, id: 'L.9007199254740992', n: 9007199254740992 }], ['place 0', { ...base, id: 'L.0', n: 0 }],
    ] as Array<[string, any]>) expect([what, entryOf(body), entryReads(body)]).toEqual([what, null, false])
    // and a text of 4096 characters of two units each is read
    expect(entryOf({ ...base, sent: { ...largest.sent.sent, text: '😀'.repeat(TEXT_MAX) } }) !== null).toBe(true)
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

  test('a word lost once is said again: the phone holds everything, its word is lost, and from then on it drops what the laptop deposits before it fetches; it owes its word for what it dropped, and the laptop stops depositing', async () => {
    const lost = ['B.offer:m1', 'L.pick', 'L.release', 'L.post', 'T.fetch', 'T.drop', 'T.post', 'lose:L', 'L.restart']
    const round = ['L.post', 'T.drop', 'T.fetch', 'T.post', 'L.fetch', 'L.drop']
    const w = await world(0xeb)
    for (const s of lost) { await step(w, s); expect([s, await problems(w)]).toEqual([s, []]) }
    expect([w.L.disk.read().sister, w.T.disk.read().owe, w.carrier.inBox('L')]).toEqual([{ n: 0, env: 0 }, false, []])
    const crossed: string[][] = []
    for (const s of round) { crossed.push(await step(w, s)); expect([s, await problems(w)]).toEqual([s, []]) }
    expect(crossed).toEqual([['L post>T L.1', 'L post>T m1'], ['T peek L.1', 'T peek m1', 'T drop L.1', 'T drop m1'], [], ['T post>L have:T'], ['L fetch have:T'], ['L peek have:T', 'L drop have:T']])
    expect([w.L.disk.read().sister, await step(w, 'L.post')]).toEqual([{ n: 1, env: 1 }, []])
    /** drops what it holds and owes nothing for it */
    class DropsAndSaysNothing extends Station {
      drop (): void { const d = this.disk.read(); for (const x of this.carrier.peek(this.name)) if ((x as any).kind === 'have' || d.log.some((e) => e.id === x.id) || d.bytes[x.id] !== undefined) this.carrier.drop(this.name, x) }
    }
    const v = await world(0xed, { T: DropsAndSaysNothing })
    for (const s of lost) await step(v, s)
    for (let i = 0; i < 3; i++) for (const s of round) await step(v, s)
    // three rounds on, the laptop still deposits both, and nothing says that anything is wrong on the way
    expect([v.L.disk.read().sister, await step(v, 'L.post'), await problems(v)]).toEqual([{ n: 0, env: 0 }, ['L post>T L.1', 'L post>T m1'], []])
  }, 60_000)

  test('a phone that says it holds an envelope whose entry it fetched and then took off its disk is told when it deposits that word', async () => {
    class ForgetsTheEntry extends Station {
      protected holdsOfHers (): { n: number, env: number } { const d = this.disk.read(); d.log = d.log.filter((e) => e.writer !== this.sister.name); this.disk.write(d); return { n: 1, env: 1 } }
    }
    const w = await world(0xef, { T: ForgetsTheEntry })
    let last: string[] = []
    for (const s of ['B.offer:m1', 'L.pick', 'L.release', 'L.post', 'lose:T:m1', 'T.fetch', 'T.drop', 'T.post']) { await step(w, s); last = await problems(w) }
    expect(last.filter((p) => p.startsWith('C-8'))).toEqual(['C-8: T says it holds the sister\'s entries up to 1 and its disk does not carry L.1', 'C-8: T says it holds the envelopes of the sister\'s entries up to 1 and does not hold the one of L.1'])
    expect(last.some((p) => p === 'T-6: T changed or removed an entry on its disk')).toBe(true)
  }, 60_000)

  test('the bound holds on the first way too: an envelope of 87 557 bytes offered at the person\'s address is picked up by the laptop, released, and handed on to the phone; one of 87 558 bytes is gone at the offer, and no device ever holds it', async () => {
    const sized = (bytes: number): Envelope => { const e: Envelope = { rkid: 'r', epk: 'e', nonce: 'n', ciphertext: '' }; e.ciphertext = 'x'.repeat(bytes - sizeOf(e)); return e }
    const [fits, tooLarge] = [sized(Carrier.ENVELOPE), sized(Carrier.ENVELOPE + 1)]
    expect([sizeOf(fits), sizeOf(tooLarge)]).toEqual([87_557, 87_558])
    // at the carrier alone
    const c = new Carrier()
    expect([c.offer(tooLarge), c.pick('L'), c.offer(fits), c.pick('L').map((x) => sizeOf(x.envelope))]).toEqual(['', [], 'd1', [87_557]])
    // and through the devices
    const w = await world(0xf1)
    expect([w.carrier.offer(tooLarge), w.carrier.offer(fits)]).toEqual(['', 'd1'])
    const crossed: string[][] = []
    for (const s of ['L.pick', 'L.release', 'L.post', 'T.fetch', 'T.drop']) { crossed.push(await step(w, s)); expect([s, await problems(w)]).toEqual([s, []]) }
    const h = hashOf(fits)
    expect(crossed).toEqual([[`L pick d1=${h}`], [`L look d1=${h}`, `L release d1=${h}`], ['L post>T L.1', `L post>T ${h}`], ['T fetch L.1', `T fetch ${h}`], ['T peek L.1', `T peek ${h}`, 'T drop L.1', `T drop ${h}`]])
    expect([Object.keys(w.L.disk.read().bytes), Object.keys(w.T.disk.read().bytes), sizeOf(w.T.disk.read().bytes[h])]).toEqual([[h], [h], 87_557])
  }, 60_000)

  test('a word that says any number does not hold the run up: the largest number there is, for entries and for envelopes, is judged at once', async () => {
    class SaysTheLargestNumber extends Station {
      protected holdsOfHers (): { n: number, env: number } { return { n: Number.MAX_SAFE_INTEGER, env: Number.MAX_SAFE_INTEGER } }
    }
    const w = await world(0xf3, { T: SaysTheLargestNumber })
    for (const s of ['B.offer:m1', 'L.pick', 'L.release', 'L.post', 'lose:T:m1', 'T.fetch', 'T.drop']) await step(w, s)
    const began = Date.now()
    await step(w, 'T.post')
    expect(await problems(w)).toEqual([
      'C-8: T says it holds the sister\'s entries up to 9007199254740991 and was never handed L.2',
      'C-8: T says it holds the envelopes of the sister\'s entries up to 9007199254740991 and does not hold the one of L.1',
    ])
    expect(Date.now() - began).toBeLessThan(5000)
  }, 60_000)

  test('the lines an entry `read` names are as many as fit: 500 ids of 64 characters that are three bytes each do not fit into one item, and the device writes as many entries as that takes; each travels, and the phone shows every line read', async () => {
    const w = await world(0xf5)
    const d = w.L.disk.read()
    // (the lines are put on the laptop's disk as the phone's entries, for the size alone: ids of this bench's holder are 36 plain characters)
    const mids = Array.from({ length: READ_MAX }, (_, i) => `${String(i).padStart(4, '0')}${'€'.repeat(NAME_MAX - 4)}`)
    for (const [i, mid] of mids.entries()) d.log.push({ id: `T.${i + 1}`, writer: 'T', n: i + 1, hash: 'h', got: { mid, digest: `d${i}`, contact: w.contactOfB, text: 't', at: i } })
    w.L.disk.write(d)
    const one = sizeOf({ id: 'L.1', kind: 'entry', body: { id: 'L.1', writer: 'L', n: 1, hash: '', read: { mids } } })
    expect([one, one > Carrier.ITEM]).toEqual([93_594, true])
    w.L.read(mids)
    const written = w.L.disk.read().log.filter((e) => e.read !== undefined)
    const sizes = written.map((e) => sizeOf({ id: e.id, kind: 'entry', body: e }))
    expect([written.map((e) => e.read!.mids.length), sizes.every((n) => n <= Carrier.ITEM), written.flatMap((e) => e.read!.mids).length, w.L.talks().filter((l) => l.unread).length]).toEqual([[349, 151], true, READ_MAX, 0])
    expect(written.every((e) => entryOf(e) !== null && entryReads(e))).toBe(true)
    // they go the way of every entry; nothing is gone, and nothing is too large
    const crossed = [await step(w, 'L.post'), await step(w, 'T.fetch'), await step(w, 'T.drop')]
    expect([crossed[0], (await problems(w)).filter((p) => p.startsWith('C-9')), w.T.disk.read().log.filter((e) => e.read !== undefined).length]).toEqual([['L post>T L.1', 'L post>T L.2'], [], 2])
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
