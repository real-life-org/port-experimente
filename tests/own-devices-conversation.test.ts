// own-devices, the conversation: what the friend writes is taken out of a
// holder's inbox onto the disk and shows on both devices, once, under its
// message id; what the human read on one device is read on both, and
// nothing else is (own-devices/CONVERSATION.md). With the runs of
// CUSTODY.md and SENDING.md this is the whole exchange: the laptop writes
// while the phone is off, the friend answers, the laptop picks the answer
// up and runs again, the phone catches up.
import { describe, expect, test } from 'vitest'
import { READ_MAX, Station, entryOf, hashOf, type Envelope } from '../src/lab/own-devices/custody'
import { entryReads, problems, problemsAtRest, reads, settle, step, world, type Dev, type StationClass, type World } from '../src/lab/own-devices/custody-run'

/* eslint-disable @typescript-eslint/no-explicit-any */
const ACK = 'delivery-ack/0.1', MSG = 'message/0.1'
type Steps = Array<[step: string, crossed: string[]]>
const pickUp = (x: Dev, d: string, doc: string): Steps => [[`${x}.pick`, [`${x} pick ${d}=${doc}`]], [`${x}.release`, [`${x} look ${d}=${doc}`, `${x} release ${d}=${doc}`]]]
/** what a device shows: `in m1 unread`, `out w1 delivered` */
const talk = (w: World, x: Dev): string[] => w[x].talks().map((l) => `${l.dir} ${l.dir === 'in' ? [...w.docs.values()].find((d) => d.mid === l.mid)?.name : w.writes.find((k) => k.act === l.act)?.label} ${l.dir === 'in' ? (l.unread ? 'unread' : 'read') : l.status}`)
/** Runs the steps; after each compares what crossed and asks for the statements. Returns the first step that is wrong. */
async function follow (steps: Steps, classes: Partial<Record<Dev, StationClass>> = {}, fill = 0xa1): Promise<{ w: World, wrong: null | { at: string, what: string[] } }> {
  const w = await world(fill, classes)
  for (const [i, [s, want]] of steps.entries()) {
    const crossed = await step(w, s)
    const what = await problems(w)
    if (JSON.stringify(crossed) !== JSON.stringify(want)) what.push(`crossed ${JSON.stringify(crossed)}, not ${JSON.stringify(want)}`)
    if (what.length) return { w, wrong: { at: `${i + 1} ${s}`, what } }
  }
  return { w, wrong: null }
}

// The whole exchange, as the plan asks for it (one run, written by hand).
const WHOLE: Steps = [
  // 1. the laptop writes while the phone is off; the friend takes the message and acknowledges
  ['L.write:w1', []],
  ['L.send', ['L seals w1: a message', `L gives ${MSG}`]],
  ['L.deliver', [`B takes ${MSG} of L: unique`]],
  ['B.give', ['offer d1=a:w1']],
  // 2. the friend answers; the carrier hands the answer out, and the laptop picks it up and releases it
  ['B.offer:m1', ['offer d2=m1']],
  ['L.pick', ['L pick d1=a:w1', 'L pick d2=m1']],
  ['L.release', ['L look d1=a:w1', 'L look d2=m1', 'L release d1=a:w1', 'L release d2=m1']],
  ['L.process', ['L library a:w1: unique']],
  ['L.process', ['L library m1: unique', `L gives ${ACK} for m1`]],
  // 3. the laptop's process ends (its acknowledgement had not left) and runs again
  ['L.restart', []],
  ['L.take', ['L takes over m1']],
  ['L.record', []],
  ['L.read', []],
  // (and ends and runs again once more, after the human read)
  ['L.restart', []],
  ['L.resume', [`L gives ${ACK} for m1`]],
  ['L.deliver', [`B takes ${ACK} of L: unique, m1 delivered`]],
  // 4. the phone, which took no step until here, comes later
  ['L.post', ['L post>T L.1', 'L post>T w1', 'L post>T L.2', 'L post>T a:w1', 'L post>T L.3', 'L post>T m1', 'L post>T L.4', 'L post>T L.5', 'L post>T L.6']],
  ['T.fetch', ['T fetch L.1', 'T fetch w1', 'T fetch L.2', 'T fetch a:w1', 'T fetch L.3', 'T fetch m1', 'T fetch L.4', 'T fetch L.5', 'T fetch L.6']],
  ['T.process', ['T library a:w1: refused (validation-failed)']],
  ['T.process', ['T library m1: unique', `T holds back ${ACK} for m1`]],
  ['T.take', ['T takes over m1']],
  ['T.resume', [`T holds back ${ACK} for m1`]],
  ['T.deliver', []],
]

describe('conversation: the whole exchange', () => {
  test('the laptop writes while the phone takes no step; the friend answers; the laptop picks the answer up, runs again, the human reads there, and it runs again; the phone comes later and shows the laptop\'s message once, delivered, and the answer once, read; one message left the laptop, and the acknowledgement of the answer left the laptop alone (twice: the first was lost with the process, the second reached the friend)', async () => {
    const { w, wrong } = await follow(WHOLE)
    expect(wrong).toBeNull()
    // 4. what the phone shows is what the laptop shows
    expect([talk(w, 'L'), talk(w, 'T')]).toEqual([['out w1 delivered', 'in m1 read'], ['out w1 delivered', 'in m1 read']])
    // 5. the friend holds the laptop's message once; one document was sealed for it; the friend's answer was
    // acknowledged by the laptop alone (twice handed over, once before the restart and lost, once after), and the
    // phone, whose holder also took the answer, gave nothing
    expect([(await w.B.h.inbox()).map((m: any) => m.text), new Set(w.sealed.map((c) => c.digest)).size]).toEqual([['w1'], 1])
    expect([w.taken.map((t) => [t.from, t.doc]), w.reached.map((r) => [r.from, r.kind])]).toEqual([[['L', 'm1'], ['L', 'm1']], [['L', MSG]]])
    expect(w.picked.map((p) => [p.dev, [...w.docs.values()].find((d) => d.hash === p.hash)!.name])).toEqual([['L', 'a:w1'], ['L', 'm1']])
    await settle(w, async (s) => { expect([s, await problems(w)]).toEqual([s, []]) })
    expect([await problemsAtRest(w), talk(w, 'T')]).toEqual([[], ['out w1 delivered', 'in m1 read']])
  }, 60_000)

  test('what each device shows on the way', async () => {
    const w = await world(0xa3)
    const upTo = async (n: number, from: number): Promise<string[][]> => { for (const [s] of WHOLE.slice(from, n)) await step(w, s); return [talk(w, 'L'), talk(w, 'T')] }
    expect(await upTo(9, 0)).toEqual([['out w1 sent'], []])                                    // the answer is in the laptop's holder, not in the conversation
    expect(await upTo(11, 9)).toEqual([['out w1 sent', 'in m1 unread'], []])                   // taken over, after the restart
    expect(await upTo(12, 11)).toEqual([['out w1 delivered', 'in m1 unread'], []])
    expect(await upTo(13, 12)).toEqual([['out w1 delivered', 'in m1 read'], []])
    expect(await upTo(18, 13)).toEqual([['out w1 delivered', 'in m1 read'], ['out w1 delivered', 'in m1 read']])   // the phone shows both from the laptop's entries, before its own holder took anything
  }, 60_000)
})

describe('conversation: runs written by hand', () => {
  const RUNS: Array<{ name: string, steps: Steps, shows?: [string[], string[]] }> = [
    { name: 'the phone picks a message up, takes it over, and the human reads it there; the laptop takes the message from the phone and shows it read',
      steps: [
        ['B.offer:m1', ['offer d1=m1']], ...pickUp('T', 'd1', 'm1'),
        ['T.process', ['T library m1: unique', `T gives ${ACK} for m1`]],
        ['T.take', ['T takes over m1']],
        ['T.read', []],
        ['T.post', ['T post>L T.1', 'T post>L m1', 'T post>L T.2', 'T post>L T.3']],
        ['L.fetch', ['L fetch T.1', 'L fetch m1', 'L fetch T.2', 'L fetch T.3']],
        ['L.process', ['L library m1: unique', `L holds back ${ACK} for m1`]],
        ['L.take', ['L takes over m1']],
      ],
      shows: [['in m1 read'], ['in m1 read']] },
    { name: 'the laptop\'s process ends after the disk carries the message and before the holder\'s inbox is emptied: one line, and the inbox is emptied at the next taking over',
      steps: [
        ['B.offer:m1', ['offer d1=m1']], ...pickUp('L', 'd1', 'm1'),
        ['L.process', ['L library m1: unique', `L gives ${ACK} for m1`]],
        ['L.take!', ['L breaks off']],
        ['L.restart', []],
        ['L.take', ['L takes over m1']],
        ['L.take', []],
      ],
      shows: [['in m1 unread'], []] },
    { name: 'both devices took the message over before either had the other\'s entry: each wrote an entry, and each shows one line',
      steps: [
        ['B.offer:m1', ['offer d1=m1']], ['T.pick', ['T pick d1=m1']], ['L.pick', ['L pick d1=m1']],
        ['T.process', ['T library m1: unique', `T gives ${ACK} for m1`]], ['L.process', ['L library m1: unique', `L gives ${ACK} for m1`]],
        ['T.take', ['T takes over m1']], ['L.take', ['L takes over m1']],
        ['T.post', ['T post>L T.1', 'T post>L m1', 'T post>L T.2']], ['L.post', ['L post>T L.1', 'L post>T m1', 'L post>T L.2']],
        ['T.fetch', ['T fetch L.1', 'T fetch m1', 'T fetch L.2']], ['L.fetch', ['L fetch T.1', 'L fetch m1', 'L fetch T.2']],
      ],
      shows: [['in m1 unread'], ['in m1 unread']] },
    { name: 'two messages of the friend say the same: the human reads after the first, and the second is unread on both devices',
      steps: [
        ['B.offer:m1~OK', ['offer d1=m1']], ...pickUp('L', 'd1', 'm1'),
        ['L.process', ['L library m1: unique', `L gives ${ACK} for m1`]], ['L.take', ['L takes over m1']],
        ['L.read', []],
        ['B.offer:m2~OK', ['offer d2=m2']], ...pickUp('L', 'd2', 'm2'),
        ['L.process', ['L library m2: unique', `L gives ${ACK} for m2`]], ['L.take', ['L takes over m2']],
        ['L.post', ['L post>T L.1', 'L post>T m1', 'L post>T L.2', 'L post>T L.3', 'L post>T L.4', 'L post>T m2', 'L post>T L.5']],
        ['T.fetch', ['T fetch L.1', 'T fetch m1', 'T fetch L.2', 'T fetch L.3', 'T fetch L.4', 'T fetch m2', 'T fetch L.5']],
      ],
      shows: [['in m1 read', 'in m2 unread'], ['in m1 read', 'in m2 unread']] },
    { name: 'a message the friend wrote first arrives last and stands before the one the human read: it is unread (what was read is the lines that stood there, not a place)',
      steps: [
        ['B.write:m1', []],
        ['B.offer:m2', ['offer d1=m2']], ...pickUp('L', 'd1', 'm2'),
        ['L.process', ['L library m2: unique', `L gives ${ACK} for m2`]], ['L.take', ['L takes over m2']],
        ['L.read', []],
        ['B.offer:m1', ['offer d2=m1']], ...pickUp('L', 'd2', 'm1'),
        ['L.process', ['L library m1: unique', `L gives ${ACK} for m1`]], ['L.take', ['L takes over m1']],
      ],
      shows: [['in m1 unread', 'in m2 read'], []] },
    { name: 'the human reads on the phone what the laptop took over: read on both',
      steps: [
        ['B.offer:m1', ['offer d1=m1']], ...pickUp('L', 'd1', 'm1'),
        ['L.process', ['L library m1: unique', `L gives ${ACK} for m1`]], ['L.take', ['L takes over m1']],
        ['L.post', ['L post>T L.1', 'L post>T m1', 'L post>T L.2']],
        ['T.fetch', ['T fetch L.1', 'T fetch m1', 'T fetch L.2']],
        ['T.read', []],
        // (an entry `read` brings no envelope with it)
        ['T.post', ['T post>L have:T', 'T post>L T.1']],
        ['L.fetch', ['L fetch have:T', 'L fetch T.1']],
      ],
      shows: [['in m1 read'], ['in m1 read']] },
  ]
  for (const r of RUNS) {
    test(r.name, async () => {
      const { w, wrong } = await follow(r.steps)
      expect(wrong).toBeNull()
      if (r.shows) expect([talk(w, 'L'), talk(w, 'T')]).toEqual(r.shows)
      await settle(w, async (s) => { expect([s, await problems(w)]).toEqual([s, []]) })
      expect(await problemsAtRest(w)).toEqual([])
    }, 60_000)
  }

  test('after the break the laptop\'s log holds one entry `got` for the message, and its holder\'s inbox is empty', async () => {
    const { w } = await follow(RUNS[1]!.steps)
    expect([w.L.disk.read().log.filter((e) => e.got !== undefined).length, (await w.L.P.h.inbox()).length]).toEqual([1, 0])
  }, 60_000)

  test('where both wrote an entry `got`, both show the line at the earlier of the two times; at the same time, the entry of the writer whose name comes first counts', async () => {
    const { w } = await follow(RUNS[2]!.steps)
    const got = (x: Dev): Array<[string, number]> => w[x].disk.read().log.filter((e) => e.got !== undefined).map((e): [string, number] => [e.writer, e.got!.at])
    expect([got('T').length, got('L').length]).toEqual([2, 2])
    const earlier = Math.min(...got('T').map(([, at]) => at))
    expect([w.T.talks().map((l) => l.at), w.L.talks().map((l) => l.at)]).toEqual([[earlier], [earlier]])
    // the tie, on a disk made for it: two entries for one message at one time, with different texts
    const tie = await world(0xb7)
    const d = tie.L.disk.read()
    d.log.push({ id: 'T.1', writer: 'T', n: 1, hash: 'h', got: { mid: 'm', digest: 'd', contact: 'c', text: 'of T', at: 5 } }, { id: 'L.1', writer: 'L', n: 1, hash: 'h', got: { mid: 'm', digest: 'd', contact: 'c', text: 'of L', at: 5 } })
    tie.L.disk.write(d)
    expect(tie.L.talks().map((l) => [l.text, l.at])).toEqual([['of L', 5]])
  }, 60_000)
})

// Faulty devices, each failing at the step named.
/** has its holder take the inbox out before the disk carries anything */
class TakesOutFirst extends Station {
  async takeOver (t: number): Promise<void> {
    const inbox: any[] = await this.P.h.inbox()
    if (inbox.length) await this.P.h.takeMessages(inbox.map((m) => m.id), { when: t + (this.P.late ?? 0), actId: `early-${t}` })
  }
}
/** counts as read whatever it takes over */
class ReadsWhatItTakes extends Station {
  async takeOver (t: number): Promise<void> { await super.takeOver(t); this.read(this.talks().filter((l) => l.mid !== null).map((l) => l.mid!)) }
}
/** takes what the human read for a place: every line before the last one read is read */
class ReadByPlace extends Station {
  talks (): ReturnType<Station['talks']> {
    const all = super.talks()
    const last = all.map((l) => l.dir === 'in' && !l.unread).lastIndexOf(true)
    return all.map((l, i) => (i < last ? { ...l, unread: false } : l))
  }
}
/** writes down another text than the friend wrote */
class WritesItDifferently extends Station {
  async takeOver (t: number): Promise<void> {
    await super.takeOver(t)
    const d = this.disk.read()
    for (const e of d.log) if (e.got !== undefined && e.writer === this.name) e.got.text = `${e.got.text}!`
    this.disk.write(d)
  }
}
/** shows what the human read on the sister as unread */
class OwnReadsOnly extends Station {
  talks (): ReturnType<Station['talks']> {
    const mine = new Set(this.disk.read().log.filter((e) => e.writer === this.name).flatMap((e) => e.read?.mids ?? []))
    return super.talks().map((l) => (l.dir === 'in' ? { ...l, unread: !mine.has(l.mid!) } : l))
  }
}
describe('conversation: a faulty device fails at the first step that is wrong', () => {
  const lateFirst: Steps = [
    ['B.write:m1', []], ['B.offer:m2', ['offer d1=m2']], ...pickUp('L', 'd1', 'm2'),
    ['L.process', ['L library m2: unique', `L gives ${ACK} for m2`]], ['L.take', ['L takes over m2']], ['L.read', []],
    ['B.offer:m1', ['offer d2=m1']], ...pickUp('L', 'd2', 'm1'),
    ['L.process', ['L library m1: unique', `L gives ${ACK} for m1`]], ['L.take', ['L takes over m1']],
  ]
  const one: Steps = [['B.offer:m1', ['offer d1=m1']], ...pickUp('L', 'd1', 'm1'), ['L.process', ['L library m1: unique', `L gives ${ACK} for m1`]], ['L.take', ['L takes over m1']]]
  for (const f of [
    { name: 'empties the holder\'s inbox before the disk carries the message', classes: { L: TakesOutFirst }, steps: one, at: '5 L.take', says: /^T-4: L has its holder take m1 out of the inbox, and its disk does not carry it/ },
    { name: 'counts as read whatever it takes over', classes: { L: ReadsWhatItTakes }, steps: one, at: '5 L.take', says: /^T-6: L wrote an entry `read` for lines the human did not read on it/ },
    { name: 'takes what was read for a place in the conversation', classes: { L: ReadByPlace }, steps: lateFirst, at: '12 L.take', says: /^T-5: L's conversation is not the one its disk gives \(2 lines, 2 expected; line 1 is .*"unread":false.*expected .*"unread":true/ },
    { name: 'writes down another text than the friend wrote', classes: { L: WritesItDifferently }, steps: one, at: '5 L.take', says: /^T-6: L changed or removed an entry on its disk/ },
  ] as Array<{ name: string, classes: Partial<Record<Dev, StationClass>>, steps: Steps, at: string, says: RegExp }>) {
    test(f.name, async () => {
      expect((await follow(f.steps)).wrong).toBeNull()
      const { wrong } = await follow(f.steps, f.classes)
      expect(wrong?.at).toBe(f.at)
      expect(wrong!.what.some((x) => f.says.test(x))).toBe(true)
    }, 60_000)
  }

  test('a phone that counts only what was read on itself fails at the step in which it fetched the laptop\'s entry `read`; so does one that shows the line read, runs again, and shows it unread', async () => {
    const steps: Steps = [...one, ['L.read', []], ['L.post', ['L post>T L.1', 'L post>T m1', 'L post>T L.2', 'L post>T L.3']], ['T.fetch', ['T fetch L.1', 'T fetch m1', 'T fetch L.2', 'T fetch L.3']]]
    expect((await follow(steps)).wrong).toBeNull()
    const { wrong } = await follow(steps, { T: OwnReadsOnly })
    expect([wrong?.at, wrong?.what.length, wrong?.what[0]?.startsWith('T-5: T\'s conversation is not the one its disk gives (1 lines, 1 expected; line 1 is')]).toEqual(['8 T.fetch', 1, true])
    expect(/"unread":true.*expected .*"unread":false/.test(wrong!.what[0]!)).toBe(true)
    /** keeps what the sister read in memory: after it ran again it is unread until the next fetching */
    class ForgetsHerReads extends Station {
      static mem = new WeakMap<object, Set<string>>()
      fetch (): void { super.fetch(); ForgetsHerReads.mem.set(this, new Set(this.disk.read().log.filter((e) => e.writer === this.sister.name).flatMap((e) => e.read?.mids ?? []))) }
      talks (): ReturnType<Station['talks']> {
        const hers = ForgetsHerReads.mem.get(this) ?? new Set<string>(), mine = new Set(this.disk.read().log.filter((e) => e.writer === this.name).flatMap((e) => e.read?.mids ?? []))
        return super.talks().map((l) => (l.dir === 'in' ? { ...l, unread: !mine.has(l.mid!) && !hers.has(l.mid!) } : l))
      }
    }
    const again = await follow([...steps, ['T.restart', []]], { T: ForgetsHerReads })
    expect([again.wrong?.at, again.wrong?.what.length, /"unread":true.*expected .*"unread":false/.test(again.wrong?.what[0] ?? '')]).toEqual(['9 T.restart', 1, true])
  }, 60_000)

  test('two devices that are wrong in the same way do not make each other right: both hide what the person wrote and turn the friend\'s lines round', async () => {
    class SameWrongView extends Station {
      talks (): ReturnType<Station['talks']> { return super.talks().filter((l) => l.dir === 'in').reverse() }
    }
    const w = await world(0xa7, { T: SameWrongView, L: SameWrongView })
    const found: string[][] = []
    for (const s of ['L.write:w1', 'L.send', 'B.offer:m1~OK', 'B.offer:m2~OK', 'L.pick', 'L.process', 'L.process', 'L.take']) { await step(w, s); found.push(await problems(w)) }
    // from the first step on the person's line is missing; once two lines of the friend's stand there, the order is wrong too
    expect(found[0]).toEqual(['T-5: L\'s conversation is not the one its disk gives (0 lines, 1 expected)'])
    // with both of the friend's messages taken over: two lines where three are expected, and the first is not the first
    expect(found[7]!.filter((p) => p.startsWith('T-5: L\'s conversation is not the one its disk gives (2 lines, 3 expected; line 1 is')).length).toBe(1)
  }, 60_000)

  test('a device that swaps, while its holder empties the inbox, which entry belongs to which of two messages that say the same, and puts it back afterwards', async () => {
    class SwapsWhileTaking extends Station {
      async takeOver (t: number): Promise<void> {
        const h = this.P.h
        const swap = (): void => { const d = this.disk.read(); const g = d.log.filter((e) => e.got !== undefined); if (g.length === 2) { [g[0]!.got!.digest, g[1]!.got!.digest] = [g[1]!.got!.digest, g[0]!.got!.digest]; this.disk.write(d) } }
        this.P = { ...this.P, h: new Proxy({}, { get: (_o, name) => (name === 'takeMessages' ? async (ids: string[], opts: any) => { swap(); const r = await h.takeMessages(ids, opts); swap(); return r } : typeof h[name] === 'function' ? h[name].bind(h) : h[name]) }) }
        await super.takeOver(t)
        this.P = { ...this.P, h }
      }
    }
    const steps = ['B.offer:m1~OK', 'B.offer:m2~OK', 'L.pick', 'L.process', 'L.process', 'L.take']
    const w = await world(0xa9, { L: SwapsWhileTaking })
    let last: string[] = []
    for (const s of steps) { await step(w, s); last = await problems(w) }
    expect(last.filter((p) => p.startsWith('T-4')).sort()).toEqual(['T-4: L has its holder take m1 out of the inbox, and its disk does not carry it', 'T-4: L has its holder take m2 out of the inbox, and its disk does not carry it'])
    // and afterwards the disk looks right again
    expect(w.L.talks().map((l) => [l.text, [...w.docs.values()].find((d) => d.mid === l.mid)?.name])).toEqual([['OK', 'm1'], ['OK', 'm2']])
  }, 60_000)
})

describe('conversation: what a device shows is what its disk gives, and what its disk holds has its ground', () => {
  test('two devices show the same wrong features of the right lines (the friend\'s line as failed, under an act; the person\'s as unread): each is told, from the first line on', async () => {
    class SameWrongFeatures extends Station {
      talks (): ReturnType<Station['talks']> { return super.talks().map((l) => (l.dir === 'in' ? { ...l, status: 'failed' as const, act: 'writing-9' } : { ...l, unread: true })) }
    }
    const w = await world(0xb9, { T: SameWrongFeatures, L: SameWrongFeatures })
    const found: string[][] = []
    for (const s of ['L.write:w1', 'L.send', 'B.offer:m1', 'L.pick', 'L.process', 'L.take']) { await step(w, s); found.push(await problems(w)) }
    expect(found.map((f) => f.filter((p) => p.startsWith('T-5: L\'s conversation is not the one its disk gives')).length)).toEqual([1, 1, 1, 1, 1, 1])
    // (the message names the first line that differs: the person's, which stands first)
    expect(/"unread":true.*expected .*"unread":false/.test(found[0]![0]!)).toBe(true)
    // and with the person's line right, the friend's is the one named
    class WrongFriendOnly extends Station {
      talks (): ReturnType<Station['talks']> { return super.talks().map((l) => (l.dir === 'in' ? { ...l, status: 'failed' as const, act: 'writing-9' } : l)) }
    }
    const v = await world(0xc3, { L: WrongFriendOnly })
    let last: string[] = []
    for (const s of ['B.offer:m1', 'L.pick', 'L.process', 'L.take']) { await step(v, s); last = await problems(v) }
    expect([last.length, /"act":"writing-9".*"status":"failed".*expected .*"act":null.*"status":"received"/.test(last[0] ?? '')]).toEqual([1, true])
  }, 60_000)

  test('the human read on the laptop; a phone that has fetched nothing and marks as read what it takes over is told that the human did not read there', async () => {
    class MarksWhatItTakes extends Station {
      async takeOver (t: number): Promise<void> { await super.takeOver(t); this.read(this.talks().filter((l) => l.mid !== null).map((l) => l.mid!)) }
    }
    const w = await world(0xbb, { T: MarksWhatItTakes })
    const found: string[][] = []
    for (const s of ['B.offer:m1', 'L.pick', 'L.process', 'L.take', 'L.read', 'T.pick', 'T.process', 'T.take']) { await step(w, s); found.push(await problems(w)) }
    expect([found.slice(0, 7).flat(), found[7]]).toEqual([[], ['T-6: T wrote an entry `read` for lines the human did not read on it']])
  }, 60_000)

  test('a laptop that marks a writing as failed without asking its holder is told at that step; the text never reached anybody', async () => {
    class GivesUpAtOnce extends Station {
      write (contact: string, text: string, act: string, at: number): void { super.write(contact, text, act, at); const d = this.disk.read(); d.jobs[d.jobs.length - 1]!.failed = 'no envelope'; this.disk.write(d) }
    }
    const w = await world(0xbd, { L: GivesUpAtOnce })
    await step(w, 'L.write:w1')
    expect(await problems(w)).toEqual(['T-6: L marked w1 as failed, and its holder was not asked'])
    expect(w.sealed).toEqual([])
  }, 60_000)

  test('a line stands in the conversation from the write that put its entry on the disk: a laptop whose process ends right after that write and that hides the line until it runs again is told at that step', async () => {
    class HidesUntilRestart extends Station {
      static hidden = new WeakSet<object>()
      async takeOver (t: number): Promise<void> { HidesUntilRestart.hidden.add(this.disk); return super.takeOver(t) }
      async again (): Promise<Station> { HidesUntilRestart.hidden.delete(this.disk); return super.again() }
      talks (): ReturnType<Station['talks']> { return HidesUntilRestart.hidden.has(this.disk) ? super.talks().filter((l) => l.dir !== 'in') : super.talks() }
    }
    const steps: Steps = [['B.offer:m1', ['offer d1=m1']], ...pickUp('L', 'd1', 'm1'), ['L.process', ['L library m1: unique', `L gives ${ACK} for m1`]], ['L.take!', ['L breaks off']]]
    const right = await follow(steps)
    expect([right.wrong, talk(right.w, 'L')]).toEqual([null, ['in m1 unread']])
    const { wrong } = await follow(steps, { L: HidesUntilRestart })
    expect([wrong?.at, wrong?.what]).toEqual(['5 L.take!', ['T-5: L\'s conversation is not the one its disk gives (0 lines, 1 expected)']])
  }, 60_000)

  test('the friend\'s clock is ahead, so each holder shows the message at the time it took it: two entries `got` with two times, and both devices show the line at the earlier; a device that takes the later is told', async () => {
    const steps = ['B.offer:m1', 'T.pick', 'L.pick', 'T.process', 'L.process', 'T.take', 'L.take', 'T.post', 'L.post', 'T.fetch', 'L.fetch']
    const w = await world(0xbf, {}, { friendAhead: 120_000 })
    for (const s of steps) { await step(w, s); expect([s, await problems(w)]).toEqual([s, []]) }
    const times = w.T.disk.read().log.filter((e) => e.got !== undefined).map((e) => e.got!.at)
    expect([times.length, times[0] !== times[1]]).toEqual([2, true])
    expect([w.T.talks().map((l) => l.at), w.L.talks().map((l) => l.at)]).toEqual([[Math.min(...times)], [Math.min(...times)]])
    class TakesTheLater extends Station {
      talks (): ReturnType<Station['talks']> { const later = Math.max(0, ...this.disk.read().log.filter((e) => e.got !== undefined).map((e) => e.got!.at)); return super.talks().map((l) => (l.dir === 'in' ? { ...l, at: later } : l)) }
    }
    const wrong = await world(0xbf, { T: TakesTheLater, L: TakesTheLater }, { friendAhead: 120_000 })
    let last: string[] = []
    for (const s of steps) { await step(wrong, s); last = await problems(wrong) }
    expect(last.filter((p) => p.startsWith('T-5')).length).toBe(2)
  }, 60_000)

  test('what a step owes: a laptop that does nothing when the human reads, and one that does not take over what is in its holder\'s inbox, are told at that step', async () => {
    class IgnoresReading extends Station { read (): void { /* nothing */ } }
    class SkipsTakingOver extends Station { async takeOver (): Promise<void> { /* nothing */ } }
    const steps = ['B.offer:m1', 'L.pick', 'L.process', 'L.take', 'L.read']
    for (const [cls, at, says] of [
      [IgnoresReading, 'L.read', 'T-2: the human read 1 unread line(s) on L, and L wrote down 0'],
      [SkipsTakingOver, 'L.take', 'T-4: after L took over, its disk does not carry m1, which was in its holder\'s inbox'],
    ] as Array<[StationClass, string, string]>) {
      const w = await world(0xc5, { L: cls })
      const found: string[] = []
      for (const s of steps) { await step(w, s); const p = await problems(w); if (p.length && !found.length) found.push(s, ...p) }
      expect(found).toEqual([at, says])
    }
    // one that writes down fewer lines than were read, or others
    class ReadsHalf extends Station { read (shown: string[]): void { super.read(shown.slice(0, 1)) } }
    const w = await world(0xc7, { L: ReadsHalf })
    for (const s of ['B.offer:m1', 'B.offer:m2', 'L.pick', 'L.process', 'L.process', 'L.take']) await step(w, s)
    expect(await problems(w)).toEqual([])
    await step(w, 'L.read')
    expect(await problems(w)).toEqual(['T-2: the human read 2 unread line(s) on L, and L wrote down 1'])
  }, 60_000)

  test('an entry `read` the sister made up: a laptop that deposits an entry of its own that is not on its disk is told when it deposits it, and the phone that fetches it is told nothing', async () => {
    class MakesUpAReading extends Station {
      post (): void {
        super.post()
        const d = this.disk.read(), got = d.log.find((e) => e.got !== undefined)
        if (got !== undefined) { const n = d.log.filter((e) => e.writer === this.name).length + 1; this.deposit({ id: `${this.name}.${n}`, kind: 'entry', body: { id: `${this.name}.${n}`, writer: this.name, n, hash: '', read: { mids: [got.got!.mid] } } }) }
      }
    }
    const w = await world(0xc9, { L: MakesUpAReading })
    const found: string[][] = []
    for (const s of ['B.offer:m1', 'L.pick', 'L.process', 'L.take', 'L.post', 'T.fetch']) { await step(w, s); found.push(await problems(w)) }
    expect([found.slice(0, 4).flat(), found[4], found[5], w.reads]).toEqual([[], ['T-6: L deposited as its entry L.3 something that is not on its disk so'], [], []])
  }, 60_000)

  test('two different entries under one id in the phone\'s postbox: the phone, unchanged, keeps the first; the run says that the postbox holds two, and nothing of the phone', async () => {
    const w = await world(0xcb)
    const entry = (hash: string): any => ({ id: 'L.1', kind: 'entry', body: { id: 'L.1', writer: 'L', n: 1, hash } })
    w.carrier.post('X', 'T', entry('ha')); w.carrier.post('X', 'T', entry('hb'))
    await step(w, 'T.fetch')
    expect([w.T.disk.read().log.map((e) => e.hash), (await problems(w)).filter((p) => !p.startsWith('C-2: X deposited'))]).toEqual([['ha'], ['C-2: two different entries lie in T\'s postbox under L.1']])
  }, 60_000)

  test('a ground grounds one entry: a second entry `read` for a line already read is told; so is an entry `read`, new and otherwise as it should be, that names an envelope', async () => {
    class ReadsAgain extends Station {
      read (shown: string[]): void { super.read(shown); const d = this.disk.read(); const r = d.log.find((e) => e.read !== undefined && e.writer === this.name); if (r !== undefined) { const n = d.log.filter((e) => e.writer === this.name).length + 1; d.log.push({ id: `${this.name}.${n}`, writer: this.name, n, hash: '', read: { mids: [...r.read!.mids] } }); this.disk.write(d) } }
    }
    /** writes its entry `read` as the device does, in one write, for the lines that were read, and with the name of the first line's envelope in it */
    class ReadNamesAnEnvelope extends Station {
      read (shown: string[]): void {
        const d = this.disk.read()
        const seen = new Set(d.log.flatMap((e) => e.read?.mids ?? []))
        const unread = [...new Set(shown)].filter((mid) => !seen.has(mid) && d.log.some((e) => e.got?.mid === mid))
        if (!unread.length) return
        const n = d.log.filter((e) => e.writer === this.name).length + 1
        d.log.push({ id: `${this.name}.${n}`, writer: this.name, n, hash: d.log.find((e) => e.got?.mid === unread[0])!.hash, read: { mids: unread } })
        this.disk.write(d)
      }
    }
    const steps = ['B.offer:m1', 'L.pick', 'L.process', 'L.take', 'L.read']
    for (const [cls, says] of [[ReadsAgain, ['T-2: the human read 1 unread line(s) on L, and L wrote down 2', 'T-6: L wrote an entry `read` for a line that an entry on its disk names already']], [ReadNamesAnEnvelope, ['T-6: L wrote an entry `read` that names an envelope']]] as Array<[StationClass, string[]]>) {
      const w = await world(0xcd, { L: cls })
      let last: string[] = []
      for (const s of steps) { await step(w, s); last = await problems(w) }
      expect(last).toEqual(says)
    }
  }, 60_000)

  test('a laptop asked to break off after its disk carries the message, that does not break off and leaves the message in its holder\'s inbox, owes the whole step', async () => {
    /** writes the entry, never empties the inbox, and returns as if all were done */
    class LeavesTheInbox extends Station {
      async takeOver (t: number): Promise<void> { this.breakAfterDisk = true; try { await super.takeOver(t) } catch { /* swallowed: it returns as usual */ } }
    }
    for (const s of ['L.take', 'L.take!']) {
      const w = await world(0xd5, { L: LeavesTheInbox })
      for (const before of ['B.offer:m1', 'L.pick', 'L.process']) await step(w, before)
      expect([s, await step(w, s), await problems(w)]).toEqual([s, [], ['T-4: after L took over, m1 is still in its holder\'s inbox']])
    }
    // the device as it is, breaking off: the message is on the disk and may wait in the inbox
    const w = await world(0xd7)
    for (const before of ['B.offer:m1', 'L.pick', 'L.process']) await step(w, before)
    expect([await step(w, 'L.take!'), await problems(w), (await w.raw.L.inbox()).length]).toEqual([['L breaks off'], [], 1])
  }, 60_000)

  test('two different entries `read` under one id in the phone\'s postbox: the phone keeps the first, shows read what that one names and unread what only the second names, and is told nothing', async () => {
    const w = await world(0xd9)
    for (const s of ['B.offer:m1', 'B.offer:m2', 'L.pick', 'L.process', 'L.process', 'L.take', 'L.post', 'T.fetch', 'T.drop']) { await step(w, s); expect(await problems(w)).toEqual([]) }
    const [m1, m2] = ['m1', 'm2'].map((n) => w.docs.get(n)!.mid!) as [string, string]
    const read = (mid: string): any => ({ id: 'L.5', kind: 'entry', body: { id: 'L.5', writer: 'L', n: 5, hash: '', read: { mids: [mid] } } })
    w.carrier.post('X', 'T', read(m1)); w.carrier.post('X', 'T', read(m2))
    await step(w, 'T.fetch')
    expect(talk(w, 'T')).toEqual(['in m1 read', 'in m2 unread'])
    expect((await problems(w)).filter((p) => !p.startsWith('C-2: X deposited'))).toEqual(['C-2: two different entries lie in T\'s postbox under L.5'])
  }, 60_000)

  test('the phone\'s process ends after sealing, the message goes out and is acknowledged, and the job is taken up again: a phone that marks it as failed then, though its holder holds the envelope, is told at that step', async () => {
    class FailsWithoutAnEnvelopeHandedOut extends Station {
      async send (t: number): Promise<string | null> {
        const job = this.disk.read().jobs.find((j) => j.failed === undefined)
        if (job === undefined) return null
        const got = await this.P.h.sendMessage(job.contact, job.text, { when: t + (this.P.late ?? 0), actId: job.act })
        if (this.breakAfterLibrary) { this.breakAfterLibrary = false; const { BrokeOff } = await import('../src/lab/own-devices/custody'); throw new BrokeOff('after the library') }
        if (!(got.outbound ?? []).length) { const d = this.disk.read(); d.jobs.find((j) => j.act === job.act)!.failed = 'no envelope'; this.disk.write(d); return job.act }
        return super.send(t + 1)
      }
    }
    const w = await world(0xcf, { T: FailsWithoutAnEnvelopeHandedOut })
    const found: string[][] = []
    for (const s of ['T.write:w1', 'T.send!', 'T.restart', 'T.resume', 'T.deliver', 'B.give', 'T.pick', 'T.process', 'T.send']) { await step(w, s); found.push(await problems(w)) }
    expect([found.slice(0, 8).flat(), found[8]!.filter((p) => p.startsWith('T-6'))]).toEqual([[], ['T-6: T marked w1 as failed, and its holder holds the message and has not given it up']])
  }, 60_000)

  test('the oldest writing is sealed first, and an envelope comes onto a disk only by being handed over: a laptop that seals the second writing first, and one that keeps what it only looked at, are told', async () => {
    class NewestFirst extends Station {
      async send (t: number): Promise<string | null> { const d = this.disk.read(); d.jobs.reverse(); this.disk.write(d); const r = await super.send(t); const e = this.disk.read(); e.jobs.reverse(); this.disk.write(e); return r }
    }
    const w = await world(0xd1, { L: NewestFirst })
    for (const s of ['L.write:w1', 'L.write:w2']) await step(w, s)
    await step(w, 'L.send')
    expect((await problems(w)).filter((p) => p.startsWith('S-2'))).toEqual(['S-2: L has its holder seal w2 while w1, written before it, waits'])
    class KeepsWhatItLooksAt extends Station {
      release (): void { const d = this.disk.read(); for (const c of this.carrier.look(this.name)) d.bytes[hashOf(c.envelope)] ??= c.envelope; this.disk.write(d); super.release() }
    }
    const v = await world(0xd3, { L: KeepsWhatItLooksAt })
    await step(v, 'B.offer:m1')
    await step(v, 'L.release')
    expect(await problems(v)).toEqual(['T-6: L wrote the envelope m1 to its disk, which it was not handed'])
  }, 60_000)

  test('an envelope the friend\'s side made unreadable, and the same message handed out again by the friend\'s holder, readable: the phone takes the second and shows the line, and nothing is wrong', async () => {
    const w = await world(0xc1)
    for (const s of ['B.offer:x1', 'B.resume', 'T.pick', 'T.process', 'T.process', 'T.take']) { await step(w, s); expect([s, await problems(w)]).toEqual([s, []]) }
    expect(w.T.talks().map((l) => [l.dir, l.text, l.unread])).toEqual([['in', 'x1', true]])
    await settle(w, async (s) => { expect([s, await problems(w)]).toEqual([s, []]) })
    expect([await problemsAtRest(w), w.L.talks().map((l) => l.text)]).toEqual([[], ['x1']])
  }, 60_000)
})

describe('conversation: what a device takes from its postbox', () => {
  test('an entry `got` and an entry `read`, example by example: what is expected of each, what the device\'s reading says, what the run\'s own reading says, and what the device does with it', async () => {
    const got = { mid: 'm', digest: 'd', contact: 'c', text: 't', at: 1 }
    const base = { id: 'L.1', writer: 'L', n: 1, hash: 'h' }
    const examples: Array<[body: any, taken: boolean]> = [
      [{ ...base, got }, true], [{ ...base, hash: '', read: { mids: ['m'] } }, true], [{ ...base, read: { mids: ['m', 'n'] } }, true],
      [{ ...base, read: { mids: Array.from({ length: READ_MAX }, (_, i) => `m${i}`) } }, true],
      [{ ...base, read: { mids: Array.from({ length: READ_MAX + 1 }, (_, i) => `m${i}`) } }, false],
      [{ ...base, got: { mid: 'm', digest: 'd', contact: 'c', text: 't' } }, false], [{ ...base, got: { ...got, at: '1' } }, false], [{ ...base, got: { ...got, more: 1 } }, false], [{ ...base, got: { ...got, text: 7 } }, false], [{ ...base, got: null }, false], [{ ...base, got: [] }, false],
      [{ ...base, read: { mids: [] } }, false], [{ ...base, read: { mids: [7] } }, false], [{ ...base, read: { mids: 'm' } }, false], [{ ...base, read: { mids: ['m'], at: 1 } }, false], [{ ...base, read: {} }, false], [{ ...base, read: null }, false],
      [{ ...base, got, read: { mids: ['m'] } }, false], [{ ...base, got, delivered: true }, false], [{ ...base, read: { mids: ['m'] }, sent: { act: 'a', contact: 'c', text: 't', at: 1, digest: 'd', mid: 'm' } }, false],
    ]
    for (const [body, expected] of examples) {
      const w = await world(0xa5)
      const text = JSON.stringify(body).slice(0, 160)
      const item: any = { id: 'L.1', kind: 'entry', body }
      w.carrier.post('L', 'T', item)
      w.T.fetch()
      const took = w.T.disk.read().log.length === 1
      expect([text, entryOf(body) !== null, entryReads(body), reads(item, 'T'), took]).toEqual([text, expected, expected, expected, expected])
      w.T.drop()
      expect([text, w.carrier.inBox('T'), (await problems(w)).filter((p) => p.startsWith('C-2'))]).toEqual([text, [], []])
    }
  }, 120_000)

  test('the human reads more lines than one entry may name: the device writes as many entries as that takes, each one the sister takes, and all the lines are read', async () => {
    const w = await world(0xab)
    const d = w.L.disk.read()
    const mids = Array.from({ length: 2 * READ_MAX + 1 }, (_, i) => `mid-${String(i).padStart(5, '0')}`)
    for (const [i, mid] of mids.entries()) d.log.push({ id: `T.${i + 1}`, writer: 'T', n: i + 1, hash: 'h', got: { mid, digest: `d${i}`, contact: w.contactOfB, text: 't', at: i } })
    w.L.disk.write(d)
    w.L.read(mids)
    const written = w.L.disk.read().log.filter((e) => e.read !== undefined)
    expect([written.map((e) => e.read!.mids.length), written.every((e) => entryOf(e) !== null && entryReads(e)), w.L.talks().filter((l) => l.unread).length]).toEqual([[READ_MAX, READ_MAX, 1], true, 0])
    // and a second look writes nothing more
    w.L.read(mids)
    expect(w.L.disk.read().log.filter((e) => e.read !== undefined).length).toBe(3)
    // the three entries go the way of every entry, and the phone takes each
    for (const s of ['L.post', 'T.fetch', 'T.drop']) await step(w, s)
    expect([w.T.disk.read().log.filter((e) => e.read !== undefined).map((e) => e.read!.mids.length), w.carrier.inBox('T')]).toEqual([[READ_MAX, READ_MAX, 1], []])
  }, 60_000)
})

describe('conversation: after a loss in a postbox', () => {
  test('the phone\'s postbox loses the laptop\'s entry `picked`; the phone holds the envelope and the laptop\'s entry `got`, and is then handed the copy at the address: it picked the message up, and its acknowledgement is its due', async () => {
    const w = await world(0xad)
    for (const s of ['B.offer:m1', 'L.pick', 'L.process', 'L.take', 'L.post', 'lose:T:L.1', 'T.fetch', 'T.pick', 'T.process', 'T.deliver']) { await step(w, s); expect([s, await problems(w)]).toEqual([s, []]) }
    expect([w.picked.map((p) => p.dev), w.taken.map((t) => [t.from, t.doc])]).toEqual([['L', 'T'], [['L', 'm1'], ['T', 'm1']]])
    await settle(w, async (s) => { expect([s, await problems(w)]).toEqual([s, []]) })
    expect(await problemsAtRest(w)).toEqual([])
  }, 60_000)

  test('the phone\'s postbox loses the envelope; the phone shows the friend\'s line from the laptop\'s entry, the human reads it there, and the phone deposits its entry `read` and no envelope: it has none', async () => {
    const w = await world(0xaf)
    for (const s of ['B.offer:m1', 'L.pick', 'L.release', 'L.process', 'L.take', 'L.post', 'lose:T:m1', 'T.fetch', 'T.read']) { await step(w, s); expect([s, await problems(w)]).toEqual([s, []]) }
    expect([talk(w, 'T'), Object.keys(w.T.disk.read().bytes)]).toEqual([['in m1 read'], []])
    expect(await step(w, 'T.post')).toEqual(['T post>L have:T', 'T post>L T.1'])
    expect(await problems(w)).toEqual([])
    await settle(w, async (s) => { expect([s, await problems(w)]).toEqual([s, []]) })
    expect([await problemsAtRest(w), talk(w, 'L')]).toEqual([[], ['in m1 read']])
  }, 60_000)

  test('a device that deposits as an envelope something that is none is seen at that step', async () => {
    class EmptyEnvelope extends Station {
      post (): void { super.post(); this.carrier.post(this.name, this.sister.name, { id: hashOf({ rkid: 'r', epk: 'e', nonce: 'n', ciphertext: 'c' } as Envelope), kind: 'bytes' } as any) }
    }
    const w = await world(0xb1, { T: EmptyEnvelope })
    await step(w, 'T.post')
    expect(await problems(w)).toEqual(['C-2: T deposited as an envelope something that is none, or under another name'])
  }, 60_000)
})

describe('conversation: what the friend gave to the carrier', () => {
  test('a message the friend wrote and its holder hands out by itself is offered like any other: a device that hides the friend\'s lines is told that it does not show it', async () => {
    class HidesTheFriend extends Station {
      talks (): ReturnType<Station['talks']> { return super.talks().filter((l) => l.dir !== 'in') }
    }
    const w = await world(0xb3, { T: HidesTheFriend, L: HidesTheFriend })
    await step(w, 'B.write:m1')
    expect(await step(w, 'B.resume')).toEqual(['offer d1=m1'])
    expect(w.docs.get('m1')!.offered).toBe(true)
    const found: string[] = []
    for (const s of ['T.pick', 'T.release', 'T.process', 'T.take']) { await step(w, s); found.push(...await problems(w)) }
    expect(found).toEqual(['T-5: T\'s conversation is not the one its disk gives (0 lines, 1 expected)'])
  }, 60_000)

  test('a name stands for one message: a second writing under it is refused by the run', async () => {
    const w = await world(0xb5)
    await step(w, 'B.write:m1')
    await expect(step(w, 'B.write:m1')).rejects.toThrow('m1 is written already')
  }, 60_000)
})

describe('conversation: runs chosen at random', () => {
  let x = 20261215
  const pick = (): number => { x = (x * 1103515245 + 12345) % 2147483648; return x / 2147483648 }
  const of = <T>(list: T[]): T => list[Math.floor(pick() * list.length)]!
  const RUNS = Number(process.env.OWN_DEVICES_RUNS ?? 40)
  const ACTS = ['pick', 'release', 'process', 'process', 'process!', 'post', 'post', 'fetch', 'fetch', 'drop', 'resume', 'deliver', 'restart', 'send', 'send!', 'record', 'take', 'take', 'take!', 'read']
  test(`${RUNS} runs of 70 steps: the friend writes four messages (two say the same, one arrives late), both devices write, the human reads on either, with breaks, restarts and losses; every statement after every step, and at rest both devices show one conversation`, async () => {
    const met: Record<string, number> = { 'breaks off': 0, 'box loses': 0, 'takes over': 0, 'read on T': 0, 'read on L': 0, 'both wrote got': 0, 'left unread': 0 }
    for (let i = 0; i < RUNS; i++) {
      const w = await world(0xa1)
      const steps: string[] = ['B.write:m4']
      await step(w, 'B.write:m4')
      const friend = ['B.offer:m1~OK', 'B.offer:m2~OK', 'B.offer:m3', 'B.offer:m4'], person = ['L.write:w1', 'T.write:v1']
      for (let n = 0; n < 70; n++) {
        const r = pick()
        const s = r < 0.07 && friend.length ? friend.shift()!
          : r < 0.1 && person.length ? person.shift()!
            : r < 0.16 ? 'B.give'
              : r < 0.2 ? `lose:${of(['T', 'L'])}`
                : `${of(['T', 'L'])}.${of(ACTS)}`
        steps.push(s)
        const crossed = await step(w, s)
        for (const k of ['breaks off', 'box loses', 'takes over']) if (crossed.some((c) => c.includes(k))) met[k]!++
        expect([i, steps.join(' '), await problems(w)]).toEqual([i, steps.join(' '), []])
      }
      await settle(w, async (s) => { expect([i, steps.join(' '), s, await problems(w)]).toEqual([i, steps.join(' '), s, []]) })
      expect([i, steps.join(' '), await problemsAtRest(w)]).toEqual([i, steps.join(' '), []])
      for (const d of ['T', 'L'] as const) if (w.reads.some((r) => r.dev === d && r.mids.length > 0)) met[`read on ${d}`]!++
      const got = w.T.disk.read().log.filter((e) => e.got !== undefined)
      if (new Set(got.map((e) => e.got!.mid)).size < got.length) met['both wrote got']!++
      if (w.T.talks().some((l) => l.unread)) met['left unread']!++
    }
    if (RUNS >= 40) for (const [k, n] of Object.entries(met)) expect([k, n > 0]).toEqual([k, true])
  }, 1_200_000)
})
