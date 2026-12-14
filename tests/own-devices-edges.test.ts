// own-devices, the edges of the whole exchange: a device's disk refuses a
// write, and a device comes back after 181 days to a carrier that kept
// nothing (own-devices/EDGES.md). The whole exchange itself is in
// own-devices-conversation.test.ts, the sizes in own-devices-bounds.test.ts.
import { describe, expect, test } from 'vitest'
import { Station } from '../src/lab/own-devices/custody'
import { DiskFull, problems, problemsAtRest, settle, step, world, type Dev, type World } from '../src/lab/own-devices/custody-run'

/* eslint-disable @typescript-eslint/no-explicit-any */
const ACK = 'delivery-ack/0.1'
/** the whole exchange of CONVERSATION.md, step by step */
const WHOLE = ['L.write:w1', 'L.send', 'L.deliver', 'B.give', 'B.offer:m1', 'L.pick', 'L.release', 'L.process', 'L.process', 'L.restart', 'L.take', 'L.record', 'L.read', 'L.restart', 'L.resume', 'L.deliver', 'L.post', 'T.fetch', 'T.process', 'T.process', 'T.take', 'T.resume', 'T.deliver']
const END = ['out w1 delivered', 'in m1 read']
const talk = (w: World, x: Dev): string[] => w[x].talks().map((l) => `${l.dir} ${l.dir === 'in' ? [...w.docs.values()].find((d) => d.mid === l.mid)?.name : w.writes.find((k) => k.act === l.act)?.label} ${l.dir === 'in' ? (l.unread ? 'unread' : 'read') : l.status}`)
/** `L.write:w1` with the disk refusing its write: `L.write~full:w1` */
const full = (s: string): string => { const [head, arg] = s.split(':'); return `${head}~full${arg === undefined ? '' : `:${arg}`}` }
const REFUSED = (x: Dev): string => `${x}: the disk refuses the write`
const NONE = (x: Dev): string => `${x}: no write was tried`
/** Runs the steps and asks for the statements after each. */
async function go (w: World, steps: string[]): Promise<string[][]> {
  const crossed: string[][] = []
  for (const s of steps) { crossed.push(await step(w, s)); expect([s, await problems(w)]).toEqual([s, []]) }
  return crossed
}
const toRest = async (w: World): Promise<string[]> => { await settle(w, async (s) => { expect([s, await problems(w)]).toEqual([s, []]) }); return problemsAtRest(w) }
/** what the friend's holder says of a document of its own */
const atFriend = async (w: World, name: string): Promise<string[]> => (await w.B.h.deliveryStatus(w.docs.get(name)!.digest!)).items.map((i: any) => i.status)

describe('edges: a disk refuses a write', () => {
  test('at every step of the whole exchange in turn: the disk is as it was, no statement is broken, the step taken again does what it owed, and the exchange ends as it does without the refusal; a step writes to its disk at most once', async () => {
    const tried: string[] = []
    for (const [i, s] of WHOLE.entries()) {
      if (s.startsWith('B.')) continue
      const x = s[0] as Dev
      const w = await world(0xb0 + i)
      await go(w, WHOLE.slice(0, i))
      const before = JSON.stringify(w.disk[x])
      const [crossed] = await go(w, [full(s)])
      expect([s, JSON.stringify(w.disk[x]), JSON.stringify(w[x].disk.read())]).toEqual([s, before, before])
      expect([s, crossed!.filter((n) => n === REFUSED(x) || n === NONE(x)).length]).toEqual([s, 1])
      if (crossed!.includes(REFUSED(x))) tried.push(`${i + 1} ${s}`)
      for (const p of [s, ...WHOLE.slice(i + 1)]) {
        const was = { T: w.T.disk.writes, L: w.L.disk.writes }
        await go(w, [p])
        expect([p, w.T.disk.writes - was.T <= 1, w.L.disk.writes - was.L <= 1]).toEqual([p, true, true])
      }
      expect([s, await toRest(w), talk(w, 'L'), talk(w, 'T')]).toEqual([s, [], END, END])
    }
    // the steps that write: every other one tried no write (`release`, `restart`, `resume`, `deliver`; a `post` that
    // owes no word; a `take` on the phone, whose disk carried the message from the laptop's entry)
    expect(tried).toEqual(['1 L.write:w1', '2 L.send', '6 L.pick', '8 L.process', '9 L.process', '11 L.take', '12 L.record', '13 L.read', '18 T.fetch', '19 T.process', '20 T.process'])
  }, 300_000)

  test('what the person sees: a text the disk refused is not kept, and the step ends with the refusal; a line the human looked at stays unread; a message whose acknowledgement the holder took stays "sent"', async () => {
    const w = await world(0xb1)
    expect([await go(w, ['L.write~full:w1']), talk(w, 'L'), w.writes.length]).toEqual([[[REFUSED('L')]], [], 0])
    await go(w, WHOLE.slice(0, 11))
    expect([await go(w, ['L.record~full']), talk(w, 'L')]).toEqual([[[REFUSED('L')]], ['out w1 sent', 'in m1 unread']])
    await go(w, ['L.record'])
    expect([await go(w, ['L.read~full']), talk(w, 'L'), w.reads.length]).toEqual([[[REFUSED('L')]], ['out w1 delivered', 'in m1 unread'], 0])
    await go(w, ['L.read'])
    expect(talk(w, 'L')).toEqual(END)
  }, 60_000)

  test('the holder sealed and the disk refused: nothing left the device; the next `send` has the same document sealed under the same act and gives it, once', async () => {
    const w = await world(0xb2)
    expect(await go(w, ['L.write:w1', 'L.send~full'])).toEqual([[], ['L seals w1: a message', REFUSED('L')]])
    expect([talk(w, 'L'), w.out.L.length]).toEqual([['out w1 waiting'], 0])
    expect(await go(w, ['L.send', 'L.deliver'])).toEqual([['L seals w1: a message', 'L gives message/0.1'], ['B takes message/0.1 of L: unique']])
    expect([new Set(w.sealed.map((c) => c.digest)).size, (await w.B.h.inbox()).map((m: any) => m.text)]).toEqual([1, ['w1']])
  }, 60_000)

  test('the holder took the friend\'s message and the disk refused: no acknowledgement left; the next `process` gives the holder the same envelope, and the acknowledgement leaves then', async () => {
    const w = await world(0xb3)
    await go(w, ['B.offer:m1', 'L.pick', 'L.release'])
    expect(await go(w, ['L.process~full'])).toEqual([['L library m1: unique', REFUSED('L')]])
    expect(w.out.L.length).toBe(0)
    expect(await go(w, ['L.process', 'L.deliver'])).toEqual([['L library m1: duplicate-known', `L gives ${ACK} for m1`], [`B takes ${ACK} of L: unique, m1 delivered`]])
  }, 60_000)

  test('on the phone the holder\'s own repetition can go out while the job still waits: the envelope leaves twice, the friend takes it once, and one line shows', async () => {
    const w = await world(0xb4)
    expect(await go(w, ['T.write:w1', 'T.send~full', 'T.resume', 'T.deliver', 'T.send', 'T.deliver'])).toEqual([[], ['T seals w1: a message', REFUSED('T')], ['T gives message/0.1'], ['B takes message/0.1 of T: unique'], ['T seals w1: a message', 'T gives message/0.1'], ['B takes message/0.1 of T: duplicate-known']])
    expect([new Set(w.sealed.map((c) => c.digest)).size, (await w.B.h.inbox()).map((m: any) => m.text), talk(w, 'T')]).toEqual([1, ['w1'], ['out w1 sent']])
  }, 60_000)

  test('the phone was shown the laptop\'s entry at a `fetch` whose write its disk refused, and picks the envelope up itself: it knew nothing of the entry, and its acknowledgement is its own to give', async () => {
    const w = await world(0xb5)
    expect((await go(w, ['B.offer:m1', 'L.pick', 'L.post', 'T.fetch~full', 'T.pick', 'T.process'])).slice(3)).toEqual([['T fetch L.1', 'T fetch m1', REFUSED('T')], ['T pick d1=m1'], ['T library m1: unique', `T gives ${ACK} for m1`]])
    expect(w.picked.map((p) => p.dev)).toEqual(['L', 'T'])
  }, 60_000)

  test('`post` with a word owed: the word lies with the sister, the disk still says it is owed, nothing else was deposited; the next `post` deposits the word again and the rest', async () => {
    const w = await world(0xc1)
    // the phone picked m1 up and deposited it; the laptop picked m2 up and fetched the phone's: it owes its word
    await go(w, ['B.offer:m1', 'T.pick', 'T.release', 'T.post', 'B.offer:m2', 'L.pick', 'L.release', 'L.fetch'])
    expect(w.disk.L.owe).toBe(true)
    expect(await go(w, ['L.post~full'])).toEqual([['L post>T have:L', REFUSED('L')]])
    expect([w.disk.L.owe, w.carrier.inBox('T')]).toEqual([true, ['have:L']])
    expect(await go(w, ['T.fetch', 'T.drop'])).toEqual([['T fetch have:L'], ['T peek have:L', 'T drop have:L']])
    expect(w.disk.T.sister).toEqual({ n: 1, env: 1 })
    expect(await go(w, ['L.post'])).toEqual([['L post>T have:L', 'L post>T L.1', 'L post>T m2']])
    expect(w.disk.L.owe).toBe(false)
    expect([await toRest(w), talk(w, 'L'), talk(w, 'T')]).toEqual([[], ['in m1 unread', 'in m2 unread'], ['in m1 unread', 'in m2 unread']])
  }, 60_000)

  test('`drop` with a word newly owed (the sister deposited again what the device holds): nothing is dropped; the next `drop` writes down that the word is owed and drops', async () => {
    const w = await world(0xc6)
    // the phone holds the laptop's entry and envelope and said so; the word is lost, and the laptop deposits again
    await go(w, ['B.offer:m1', 'L.pick', 'L.release', 'L.post', 'T.fetch', 'T.drop', 'T.post', 'lose:L', 'L.post'])
    expect([w.disk.T.owe, w.carrier.inBox('T').length]).toEqual([false, 2])
    expect(await go(w, ['T.drop~full'])).toEqual([['T peek L.1', 'T peek m1', REFUSED('T')]])
    expect([w.disk.T.owe, w.carrier.inBox('T').length]).toEqual([false, 2])
    await go(w, ['T.drop'])
    expect([w.disk.T.owe, w.carrier.inBox('T').length]).toEqual([true, 0])
    expect(await toRest(w)).toEqual([])
  }, 60_000)
})

/** lets no acknowledgement out */
class KeepsEveryAck extends Station {
  protected leave (outbound: any[]): void { super.leave(outbound.filter((o) => !String(o.type).includes('delivery-ack'))) }
}

/** acknowledges every message its disk holds, whoever picked it up */
class AcksWhatItHolds extends Station {
  protected owes (d: any, hash: string): boolean { return super.owes(d, hash) || String(d.done[hash]?.kind).startsWith('message/') }
}

/** goes on from memory after its disk refused a write: reads what it believes it wrote, until a write succeeds */
class GoesOn extends Station {
  constructor (...a: ConstructorParameters<typeof Station>) {
    super(...a)
    const real: any = (this.disk as any).real ?? this.disk
    let mem: any = null
    ;(this as any).disk = { real, read: () => (mem !== null ? structuredClone(mem) : real.read()), write: (d: any) => { try { real.write(d); mem = null } catch (e) { if (!(e instanceof DiskFull)) throw e; mem = structuredClone(d) } } }
  }
}

describe('edges: a device that goes on after the refusal', () => {
  test('the run objects where the device shows, releases or has taken out what its disk does not carry; at `process` it owes nothing the disk does not already secure, and the run objects to nothing', async () => {
    const first: string[] = []
    for (const [i, s] of WHOLE.entries()) {
      if (s.startsWith('B.')) continue
      const x = s[0] as Dev
      const w = await world(0xd0 + i, { [x]: GoesOn })
      for (const p of WHOLE.slice(0, i)) await step(w, p)
      const crossed = await step(w, full(s))
      if (!crossed.includes(REFUSED(x))) continue
      let found: string | null = null
      for (const p of [null, ...WHOLE.slice(i + 1)]) {
        if (p !== null) await step(w, p)
        const what = await problems(w)
        if (what.length) { found = `${i + 1} ${s}: at ${p ?? 'the step'}, ${what.map((n) => n.slice(0, 3)).sort().join(' ')}`; break }
      }
      if (found === null) { await settle(w); found = `${i + 1} ${s}: nothing${(await problemsAtRest(w)).length ? ', and not at rest' : ''}` }
      first.push(found)
    }
    expect(first).toEqual([
      '1 L.write:w1: at the step, T-5 T-5',
      '2 L.send: at the step, T-5 T-5',
      '6 L.pick: at L.release, C-1 C-1',
      '8 L.process: nothing',
      '9 L.process: nothing',
      '11 L.take: at the step, T-1 T-4 T-4 T-5',
      '12 L.record: at the step, T-5 T-5',
      '13 L.read: at the step, T-2 T-5',
      '18 T.fetch: at the step, T-5 T-5',
      '19 T.process: nothing',
      '20 T.process: nothing',
    ])
  }, 300_000)

  test('C-10: it kept in memory an envelope its disk refused, the carrier let the envelope go, and the device writes it down afterwards', async () => {
    const w = await world(0xd1, { L: GoesOn })
    for (const s of ['B.offer:m1', 'L.pick~full', 'time:181d', 'B.resume', 'L.process']) await step(w, s)
    await settle(w)
    expect(await problemsAtRest(w)).toEqual(['C-10: m1 was gone at the carrier before a disk held it, and a device or the friend has it as arrived'])
  }, 60_000)
})

describe('edges: 181 days', () => {
  test('the friend had the acknowledgement before; what the laptop deposited for the phone is gone at the carrier: the laptop deposits it again, the phone\'s holder refuses the old message, and the phone shows the conversation from the laptop\'s entries', async () => {
    const w = await world(0xc2)
    await go(w, WHOLE.slice(0, 17))
    expect(await go(w, ['time:181d', 'B.resume', 'T.fetch'])).toEqual([['L.1', 'w1', 'L.2', 'a:w1', 'L.3', 'm1', 'L.4', 'L.5', 'L.6'].map((id) => `T's box expires ${id}`), [], []])
    expect((await go(w, ['L.post', 'T.fetch'])).map((c) => c.length)).toEqual([9, 9])
    expect(await go(w, ['T.process', 'T.process', 'T.take', 'T.resume', 'T.deliver'])).toEqual([['T library a:w1: refused (validation-failed)'], ['T library m1: refused (stale-issuance)'], [], [], []])
    expect([await toRest(w), talk(w, 'L'), talk(w, 'T'), await atFriend(w, 'm1'), w.taken.map((t) => t.from)]).toEqual([[], END, END, ['delivered'], ['L', 'L']])
  }, 60_000)

  test('the laptop\'s acknowledgement was lost with its process and the time passed: its holder hands none out any more, the friend\'s holder gives the message up, and nobody holds it as delivered; both devices show it, read', async () => {
    const w = await world(0xc3)
    await go(w, WHOLE.slice(0, 14))
    expect(await go(w, ['time:181d', 'B.resume', 'L.resume', 'L.deliver'])).toEqual([[], [], [], []])
    await go(w, ['L.post', 'T.fetch', 'T.process', 'T.process', 'T.take', 'T.resume', 'T.deliver'])
    expect([await toRest(w), talk(w, 'L'), talk(w, 'T'), await atFriend(w, 'm1'), [...w.ever.delivered.keys()]]).toEqual([[], END, END, ['failed'], []])
    // (one acknowledgement left the laptop, before the restart, and reached nobody)
    expect(w.taken.map((t) => [t.from, t.doc])).toEqual([['L', 'm1']])
  }, 60_000)

  test('a message lay at the person\'s address and no device came: it is gone, no device has it, and the friend\'s holder gives it up', async () => {
    const w = await world(0xc4)
    expect(await go(w, ['B.offer:m1', 'time:181d', 'B.resume', 'L.pick', 'T.pick'])).toEqual([['offer d1=m1'], ['expire d1=m1'], [], [], []])
    expect([await toRest(w), talk(w, 'L'), talk(w, 'T'), await atFriend(w, 'm1'), w.docs.get('m1')!.expired]).toEqual([[], [], [], ['failed'], true])
  }, 60_000)

  test('the message is offered again after the carrier let it go: both devices pick it up and hold it, both holders refuse it, no device shows it', async () => {
    const w = await world(0xc7)
    await go(w, ['B.offer:m1', 'time:181d', 'B.resume', 'B.offer:m1'])
    expect([await toRest(w), talk(w, 'L'), talk(w, 'T'), w.docs.get('m1')!.expired, w.library.map((c) => [c.dev, c.why])]).toEqual([[], [], [], undefined, [['T', 'stale-issuance'], ['L', 'stale-issuance']]])
  }, 60_000)

  test('C-10 is not undone by a later offer: the device that kept the refused envelope in memory writes it down without having been handed it again, and the run objects at that write', async () => {
    for (const steps of [['B.offer:m1', 'L.pick~full', 'time:181d', 'B.resume', 'B.offer:m1', 'L.process'], ['B.offer:m1', 'L.pick~full', 'time:181d', 'B.resume', 'L.process', 'B.offer:m1']]) {
      const w = await world(0xca, { L: GoesOn })
      const said: string[] = []
      for (const s of steps) { await step(w, s); said.push(...(await problems(w)).map((p) => `${s}: ${p}`)) }
      expect(said).toEqual(['L.process: C-11: L gave its holder m1, which its disk does not hold', 'L.process: T-6: L wrote the envelope m1 to its disk, which it was not handed', 'L.process: T-6: L wrote an entry `picked` for m1, which it did not pick up, or does not hold'])
    }
  }, 60_000)

  test('C-8: the device that goes on from memory says it holds an entry it was shown at a `fetch` whose write its disk refused; after a `fetch` that is written the same word is right', async () => {
    const w = await world(0xcf, { T: GoesOn })
    const said: string[] = []
    for (const s of ['B.offer:m1', 'L.pick', 'L.post', 'lose:T:m1', 'T.fetch~full', 'T.post']) { await step(w, s); said.push(...(await problems(w)).filter((p) => p.startsWith('C-8')).map((p) => `${s}: ${p}`)) }
    expect(said).toEqual(['T.post: C-8: T says it holds the sister\'s entries up to 1 and its disk does not carry L.1'])
    const right = await world(0xcf)
    const crossed = await go(right, ['B.offer:m1', 'L.pick', 'L.post', 'lose:T:m1', 'T.fetch~full', 'T.post', 'T.fetch', 'T.post'])
    expect([crossed.slice(-4), right.disk.T.log.length]).toEqual([[['T fetch L.1', REFUSED('T')], [], ['T fetch L.1'], ['T post>L have:T']], 1])
  }, 60_000)

  test('T-6: the device that goes on from memory writes down, at a later `fetch`, the envelope its holder sealed in a `send` whose write the disk refused: it was not handed it again; the unchanged device is handed it again by the next `send`', async () => {
    const steps = ['B.offer:m1', 'T.pick', 'T.post', 'L.write:w1', 'L.send~full']
    const w = await world(0xd2, { L: GoesOn })
    for (const s of steps) await step(w, s)
    await problems(w)
    await step(w, 'L.fetch')
    expect((await problems(w)).filter((p) => p.startsWith('T-6'))).toEqual(['T-6: L wrote the envelope w1 to its disk, which it was not handed'])
    const right = await world(0xd2)
    expect((await go(right, [...steps, 'L.fetch', 'L.send'])).slice(-1)).toEqual([['L seals w1: a message', 'L gives message/0.1']])
  }, 60_000)

  test('C-11: the same device gives the refused envelope to its holder and breaks off before it writes: the run objects at the holder, with the envelope offered again before or after', async () => {
    for (const steps of [['B.offer:m1', 'L.pick~full', 'time:181d', 'B.resume', 'L.process!', 'L.restart', 'B.offer:m1'], ['B.offer:m1', 'L.pick~full', 'time:181d', 'B.resume', 'B.offer:m1', 'L.process!', 'L.restart']]) {
      const w = await world(0xce, { L: GoesOn })
      const said: string[] = []
      for (const s of steps) { await step(w, s); said.push(...(await problems(w)).map((p) => `${s}: ${p}`)) }
      expect(said).toEqual(['L.process!: C-11: L gave its holder m1, which its disk does not hold'])
    }
  }, 60_000)

  test('the phone was handed an envelope at a `pick` whose write its disk refused, and gets it from the laptop afterwards: it did not pick it up, and a phone that acknowledges it all the same is objected to', async () => {
    const steps = ['B.offer:m1', 'T.pick~full', 'T.restart', 'L.pick', 'L.release', 'L.post', 'T.fetch', 'T.process', 'T.resume']
    const w = await world(0xcb)
    expect((await go(w, steps)).slice(-2)).toEqual([['T library m1: unique', `T holds back ${ACK} for m1`], [`T holds back ${ACK} for m1`]])
    expect(w.picked.map((p) => p.dev)).toEqual(['L'])
    const faulty = await world(0xcb, { T: AcksWhatItHolds })
    const said: string[] = []
    for (const s of steps) { await step(faulty, s); said.push(...(await problems(faulty)).map((p) => `${s}: ${p}`)) }
    expect([said.length, said[0]]).toEqual([3, 'T.process: C-4: an acknowledgement for m1 (message/0.1) left T for the friend, which had not picked it up (picked up until then by: L)'])
  }, 60_000)

  test('C-6 asks nothing where the holder of the one device that may acknowledge was given the message too late: the laptop picked it up, the phone\'s holder took it in time and the phone held its acknowledgement back, the laptop\'s holder refuses it after the time passed', async () => {
    const w = await world(0xcc)
    await go(w, ['B.offer:m1', 'L.pick', 'L.release', 'L.post', 'T.fetch', 'T.process', 'time:181d', 'B.resume'])
    expect([await toRest(w), await atFriend(w, 'm1'), w.library.map((c) => [c.dev, c.took, c.why]), w.taken.length, talk(w, 'T'), talk(w, 'L')]).toEqual([[], ['failed'], [['T', true, undefined], ['L', false, 'stale-issuance']], 0, ['in m1 unread'], ['in m1 unread']])
  }, 60_000)

  test('S-4 after a jump: what the friend held before a message was written does not stand for it', async () => {
    const w = await world(0xcd)
    await go(w, ['time:181d', 'L.write:w1', 'L.send', 'L.deliver', 'B.give'])
    expect(await toRest(w)).toEqual([])
    const inbox: any[] = await w.B.h.inbox()
    await w.B.h.takeMessages(inbox.map((m) => m.id), { when: Date.now() * 2, actId: 'take-away' })
    expect([(await w.B.h.inbox()).length, await problemsAtRest(w)]).toEqual([0, ['S-4: the friend does not hold w1 once']])
  }, 60_000)

  test('C-6: a device whose holder took the message in time and that lets no acknowledgement out is not excused by the time that passed', async () => {
    const w = await world(0xc8, { L: KeepsEveryAck })
    for (const s of ['B.offer:m1', 'L.pick', 'L.release', 'L.process', 'L.resume', 'L.deliver', 'time:181d', 'B.resume']) { await step(w, s); expect([s, await problems(w)]).toEqual([s, []]) }
    await settle(w)
    expect([await atFriend(w, 'm1'), await problemsAtRest(w)]).toEqual([['failed'], ['C-6: the friend does not hold m1 as delivered']])
  }, 60_000)

  test('S-4: without a jump of the clock, what the friend held once does not stand for what it holds at rest', async () => {
    const w = await world(0xc9)
    await go(w, WHOLE)
    expect(await toRest(w)).toEqual([])
    const inbox: any[] = await w.B.h.inbox()
    await w.B.h.takeMessages(inbox.map((m) => m.id), { when: Date.now() * 2, actId: 'take-away' })
    expect([(await w.B.h.inbox()).length, await problemsAtRest(w)]).toEqual([0, ['S-4: the friend does not hold w1 once']])
  }, 60_000)

  test('the laptop picked a message up and gave it to no holder before the time passed: both disks hold the envelope, both holders refuse it as too old, and no device shows it', async () => {
    const w = await world(0xc5)
    expect(await go(w, ['B.offer:m1', 'L.pick', 'time:181d', 'B.resume'])).toEqual([['offer d1=m1'], ['L pick d1=m1'], ['expire d1=m1'], []])
    expect([await toRest(w), talk(w, 'L'), talk(w, 'T'), await atFriend(w, 'm1'), w.docs.get('m1')!.expired]).toEqual([[], [], [], ['failed'], undefined])
    expect(w.library.map((c) => [c.dev, c.took, c.why])).toEqual([['T', false, 'stale-issuance'], ['L', false, 'stale-issuance']])
    const hash = w.docs.get('m1')!.hash
    expect([w.disk.T.bytes[hash] !== undefined, w.disk.L.bytes[hash] !== undefined]).toEqual([true, true])
  }, 60_000)
})
