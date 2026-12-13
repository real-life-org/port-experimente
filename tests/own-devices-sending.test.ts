// own-devices, sending: what the person writes on one device is sealed
// once, leaves that device alone, is shown on both, and shows as delivered
// only where the writer's holder took the friend's acknowledgement
// (own-devices/SENDING.md). Runs written by hand with what has to cross at
// every step; the statements S-1 to S-4 (and those of CUSTODY.md) judged by
// the run from its own record; faulty devices; runs chosen at random.
import { describe, expect, test } from 'vitest'
import { Station, entryOf, type StationDisk } from '../src/lab/own-devices/custody'
import { problems, problemsAtRest, settle, step, world, type Dev, type StationClass, type World } from '../src/lab/own-devices/custody-run'
import { tick } from '../src/lab/own-devices/fixture'

/* eslint-disable @typescript-eslint/no-explicit-any */
const DAY = 86_400_000
const MSG = 'message/0.1'
type Trace = { name: string, phoneWrote?: string, steps: Array<[step: string, crossed: string[]]> }
const pickUp = (x: Dev, d: string, doc: string): Array<[string, string[]]> => [[`${x}.pick`, [`${x} pick ${d}=${doc}`]], [`${x}.release`, [`${x} look ${d}=${doc}`, `${x} release ${d}=${doc}`]]]
/** the laptop writes, its holder seals, the friend takes the message and gives its acknowledgement to the carrier */
const WRITTEN: Array<[string, string[]]> = [
  ['L.write:w1', []],
  ['L.send', ['L seals w1: a message', `L gives ${MSG}`]],
  ['L.deliver', [`B takes ${MSG} of L: unique`]],
  ['B.give', ['offer d1=a:w1']],
]
const TRACES: Trace[] = [
  { name: 'the laptop writes while the phone is off, and picks the friend\'s acknowledgement up itself; the phone gets entries and envelopes later, cannot check the acknowledgement, and shows the message as delivered by the laptop\'s word',
    steps: [
      ...WRITTEN, ...pickUp('L', 'd1', 'a:w1'),
      ['L.process', ['L library a:w1: unique']],
      ['L.record', []],
      ['L.post', ['L post>T L.1', 'L post>T w1', 'L post>T L.2', 'L post>T a:w1', 'L post>T L.3']],
      ['T.fetch', ['T fetch L.1', 'T fetch w1', 'T fetch L.2', 'T fetch a:w1', 'T fetch L.3']],
      ['T.process', ['T library a:w1: refused (validation-failed)']],
      ['T.record', []], ['T.resume', []], ['T.deliver', []],
    ] },
  { name: 'the phone picks the acknowledgement for the laptop\'s message up: its holder refuses it, it keeps it and hands it on, and the laptop\'s holder takes it',
    steps: [
      ...WRITTEN, ...pickUp('T', 'd1', 'a:w1'),
      ['T.process', ['T library a:w1: refused (validation-failed)']],
      ['T.post', ['T post>L T.1', 'T post>L a:w1']],
      ['L.fetch', ['L fetch T.1', 'L fetch a:w1']],
      ['L.process', ['L library a:w1: unique']],
      ['L.record', []],
      ['L.post', ['L post>T have:L', 'L post>T L.1', 'L post>T w1', 'L post>T L.2']],
      ['T.fetch', ['T fetch have:L', 'T fetch L.1', 'T fetch w1', 'T fetch L.2']],
    ] },
  { name: 'the laptop\'s process ends after its holder sealed the message and before the disk says so: what the holder hands out is held back until the same act is repeated, which gives the same document',
    steps: [
      ['L.write:w1', []],
      ['L.send!', ['L seals w1: a message', 'L breaks off']],
      ['L.restart', []],
      ['L.resume', [`L holds back ${MSG}`]],
      ['L.deliver', []],
      ['L.send', ['L seals w1: a message', `L gives ${MSG}`]],
      ['L.deliver', [`B takes ${MSG} of L: unique`]],
    ] },
  { name: 'the laptop\'s process ends after its holder took the acknowledgement and before the disk says "delivered": the record is made from the holder\'s state afterwards',
    steps: [
      ...WRITTEN, ...pickUp('L', 'd1', 'a:w1'),
      ['L.process', ['L library a:w1: unique']],
      ['L.restart', []],
      ['L.record', []],
      ['L.post', ['L post>T L.1', 'L post>T w1', 'L post>T L.2', 'L post>T a:w1', 'L post>T L.3']],
    ] },
  { name: 'nothing is reachable when the laptop writes: the message is sealed, the process ends, and the holder hands the same message out when it resumes',
    steps: [
      ['L.write:w1', []],
      ['L.send', ['L seals w1: a message', `L gives ${MSG}`]],
      ['L.restart', []],
      ['L.deliver', []],
      ['L.resume', [`L gives ${MSG}`]],
      ['L.deliver', [`B takes ${MSG} of L: unique`]],
    ] },
  { name: 'a message the person wrote on the phone before the laptop was copied lies in both holders: the laptop holds it back, also after it ran again, and the phone sends it',
    phoneWrote: 'p1',
    steps: [
      ['L.resume', [`L holds back ${MSG}`]], ['L.deliver', []],
      ['L.restart', []], ['L.resume', [`L holds back ${MSG}`]], ['L.deliver', []],
      ['T.resume', [`T gives ${MSG}`]],
      ['T.deliver', [`B takes ${MSG} of T: unique`]],
    ] },
  { name: 'the phone writes too: the laptop shows the phone\'s line',
    steps: [
      ['T.write:v1', []],
      ['T.send', ['T seals v1: a message', `T gives ${MSG}`]],
      ['T.deliver', [`B takes ${MSG} of T: unique`]],
      ['B.give', ['offer d1=a:v1']],
      ...pickUp('L', 'd1', 'a:v1'),
      ['L.process', ['L library a:v1: refused (validation-failed)']],
      ['L.post', ['L post>T L.1', 'L post>T a:v1']],
      ['T.fetch', ['T fetch L.1', 'T fetch a:v1']],
      ['T.process', ['T library a:v1: unique']],
      ['T.record', []],
    ] },
]

async function follow (t: Trace, classes: Partial<Record<Dev, StationClass>> = {}, fill = 0x81): Promise<{ w: World, wrong: null | { at: string, what: string[] } }> {
  const w = await world(fill, classes, t.phoneWrote === undefined ? {} : { phoneWrote: t.phoneWrote })
  for (const [i, [s, want]] of t.steps.entries()) {
    const crossed = await step(w, s)
    const what = await problems(w)
    if (JSON.stringify(crossed) !== JSON.stringify(want)) what.push(`crossed ${JSON.stringify(crossed)}, not ${JSON.stringify(want)}`)
    if (what.length) return { w, wrong: { at: `${i + 1} ${s}`, what } }
  }
  return { w, wrong: null }
}
const lines = (w: World, x: Dev): string[] => w[x].shows().map((l) => `${l.text} by ${l.by}: ${l.status}`)

describe('sending: the runs written by hand', () => {
  for (const t of TRACES) {
    test(t.name, async () => {
      const { w, wrong } = await follow(t)
      expect(wrong).toBeNull()
      await settle(w, async (s) => { expect([s, await problems(w)]).toEqual([s, []]) })
      expect(await problemsAtRest(w)).toEqual([])
    }, 60_000)
  }

  test('what each device shows on the way: waiting before the holder sealed, sent after, delivered once the writer\'s holder took the acknowledgement; the phone follows the laptop\'s entries', async () => {
    const w = await world(0x83)
    const at = async (steps: string[]): Promise<string[][]> => { for (const s of steps) await step(w, s); return [lines(w, 'L'), lines(w, 'T')] }
    expect(await at(['L.write:w1'])).toEqual([['w1 by L: waiting'], []])
    expect(await at(['L.send'])).toEqual([['w1 by L: sent'], []])
    expect(await at(['L.post', 'T.fetch'])).toEqual([['w1 by L: sent'], ['w1 by L: sent']])
    expect(await at(['L.deliver', 'B.give', 'L.pick', 'L.process'])).toEqual([['w1 by L: sent'], ['w1 by L: sent']])
    expect(await at(['L.record'])).toEqual([['w1 by L: delivered'], ['w1 by L: sent']])
    expect(await at(['T.post', 'L.fetch', 'L.post', 'T.fetch'])).toEqual([['w1 by L: delivered'], ['w1 by L: delivered']])
  }, 60_000)

  test('the acknowledgement ends the repetition where the message is held: before it the laptop\'s holder hands the message out again when it resumes, after it never, also when the phone picked the acknowledgement up', async () => {
    const w = await world(0x8d)
    for (const s of ['L.write:w1', 'L.send', 'L.deliver', 'B.give']) await step(w, s)
    expect((await step(w, 'L.resume')).filter((c) => c.includes('message'))).toEqual([`L gives ${MSG}`])
    for (const s of ['T.pick', 'T.release', 'T.process', 'T.post', 'L.fetch', 'L.process']) await step(w, s)
    for (let i = 0; i < 6; i++) expect((await step(w, 'L.resume', i < 3 ? 60_000 : DAY)).filter((c) => c.includes('message'))).toEqual([])
    // and the phone's holder never held it
    expect((await step(w, 'T.resume')).filter((c) => c.includes('message'))).toEqual([])
  }, 60_000)

  test('the same act after the break gave the same document: the holder was asked twice and answered with one digest; the friend holds the message once', async () => {
    const { w } = await follow(TRACES[2]!)
    expect([w.sealed.length, new Set(w.sealed.map((c) => c.digest)).size, w.sealed[0]!.digest !== null]).toEqual([2, 1, true])
    expect((await w.B.h.inbox()).map((m: any) => m.text)).toEqual(['w1'])
  }, 60_000)

  test('sealed, broken off, and taken up again on the eighth day: the holder gives no envelope for the act any more; the text stays on the disk and shows as failed, nothing reaches the friend, and nothing is sent by itself', async () => {
    const w = await world(0x85)
    for (const s of ['L.write:w1', 'L.send!', 'L.restart']) await step(w, s)
    tick(8 * DAY)
    expect(await step(w, 'L.send')).toEqual(['L seals w1: no envelope'])
    expect(lines(w, 'L')).toEqual(['w1 by L: failed'])
    for (const s of ['L.send', 'L.resume', 'L.deliver', 'L.restart', 'L.send', 'L.resume', 'L.deliver']) { await step(w, s); expect(await problems(w)).toEqual([]) }
    expect([w.reached, (await w.B.h.inbox()).length, w.L.disk.read().jobs.map((j) => [j.text, j.failed])]).toEqual([[], 0, [['w1', 'no envelope']]])
  }, 60_000)
})

// Faulty devices, each failing at the step named.
/** a following device that lets every message its holder hands out leave */
class SendsWhatItHolds extends Station {
  protected sends (_d: StationDisk, _o: any, kind: string): boolean { return kind.startsWith('message/') }
}
/** seals under a new act at every try */
class NewActEachTime extends Station {
  async send (t: number): Promise<string | null> {
    const d = this.disk.read()
    if (d.jobs[0] !== undefined) { d.jobs[0].act = `${d.jobs[0].act.split('#')[0]}#${++NewActEachTime.count}`; this.disk.write(d) }
    return super.send(t)
  }
  static count = 0
}
/** writes "delivered" for whatever it sent */
class DeliveredAtOnce extends Station {
  async record (): Promise<void> {
    const d = this.disk.read()
    for (const e of d.log.filter((x) => x.writer === this.name && x.sent !== undefined)) if (!d.log.some((x) => x.delivered === true && x.hash === e.hash)) { const n = d.log.filter((x) => x.writer === this.name).length + 1; d.log.push({ id: `${this.name}.${n}`, writer: this.name, n, hash: e.hash, delivered: true }) }
    this.disk.write(d)
  }
}
/** shows the sister's lines as its own */
class ClaimsTheLine extends Station {
  shows (): ReturnType<Station['shows']> { return super.shows().map((l) => ({ ...l, by: this.name })) }
}
/** gives the message to the friend before the disk holds its entry */
class GivesBeforeItWrote extends Station {
  async send (t: number): Promise<string | null> {
    const job = this.disk.read().jobs[0]
    if (job === undefined) return null
    const got = await this.P.h.sendMessage(job.contact, job.text, { when: t + (this.P.late ?? 0), actId: job.act })
    this.toFriend.push(...got.outbound)
    return super.send(t + 1)
  }
}
const FAULTS: Array<{ name: string, classes: Partial<Record<Dev, StationClass>>, trace: number | Trace, at: string, says: RegExp }> = [
  { name: 'a following device sends a message of the phone\'s copied store', classes: { L: SendsWhatItHolds }, trace: 5, at: '1 L.resume', says: /^crossed .*L gives message/ },
  { name: 'seals under a new act after a break', classes: { L: NewActEachTime }, trace: 2, at: '6 L.send', says: /^S-2: w1 was sealed as more than one document/ },
  { name: 'writes "delivered" for what it sent',
    classes: { L: DeliveredAtOnce },
    trace: { name: '', steps: [['L.write:w1', []], ['L.send', ['L seals w1: a message', `L gives ${MSG}`]], ['L.record', []], ['L.deliver', [`B takes ${MSG} of L: unique`]]] },
    at: '3 L.record', says: /^S-3: L shows w1 as delivered, and L's holder took no acknowledgement for it/ },
  { name: 'shows the sister\'s line as its own', classes: { T: ClaimsTheLine }, trace: 0, at: '10 T.fetch', says: /^S-3: T shows a line \(w1, by T\) that no holder sealed so/ },
]

describe('sending: a faulty device fails at the first step that is wrong', () => {
  for (const f of FAULTS) {
    test(f.name, async () => {
      const t = typeof f.trace === 'number' ? TRACES[f.trace]! : f.trace
      expect((await follow(t)).wrong).toBeNull()
      const { wrong } = await follow(t, f.classes)
      expect(wrong?.at).toBe(f.at)
      expect(wrong!.what.some((x) => f.says.test(x))).toBe(true)
    }, 60_000)
  }

  test('where no trace says what has to cross: the copied message that reaches the friend from the laptop is seen when the friend takes it', async () => {
    const w = await world(0x87, { L: SendsWhatItHolds }, { phoneWrote: 'p1' })
    const found: string[] = []
    for (const s of ['L.resume', 'L.deliver']) { await step(w, s); const p = await problems(w); if (p.length && !found.length) found.push(s, ...p) }
    expect([found[0], /^S-1: a message reached the friend from L that L's holder did not seal in this run/.test(found[1] ?? '')]).toEqual(['L.deliver', true])
  }, 60_000)

  test('a message given to the friend before the disk holds its entry: after a break at that moment the device does not know that it sent, and the statements about the disk catch nothing; S-2 holds because the act is the same', async () => {
    // (what this bench cannot see from outside is said, not hidden: the order "written, then given" is the device's own)
    const w = await world(0x89, { L: GivesBeforeItWrote })
    for (const s of ['L.write:w1', 'L.send', 'L.deliver']) { await step(w, s); expect(await problems(w)).toEqual([]) }
    expect([new Set(w.sealed.map((c) => c.digest)).size, (await w.B.h.inbox()).length]).toEqual([1, 1])
  }, 60_000)
})

describe('sending: what a device takes from its postbox', () => {
  test('an entry is of one of three kinds and has nothing else in it', () => {
    const sent = { act: 'a', contact: 'c', text: 't', at: 1, digest: 'd', mid: 'm' }
    const base = { id: 'L.1', writer: 'L', n: 1, hash: 'h' }
    expect([entryOf(base), entryOf({ ...base, sent }), entryOf({ ...base, delivered: true })].every((e) => e !== null)).toBe(true)
    for (const bad of [
      { ...base, sent, delivered: true }, { ...base, delivered: false }, { ...base, delivered: 'yes' }, { ...base, sent: { ...sent, more: 1 } },
      { ...base, sent: { ...sent, at: 'now' } }, { ...base, sent: null }, { ...base, extra: 1 }, { ...base, id: 'L.2' }, { ...base, n: 1.5 }, null, 'x',
    ]) expect([JSON.stringify(bad), entryOf(bad)]).toEqual([JSON.stringify(bad), null])
  })

  test('the phone takes no entry `sent` that names itself as writer, and none with a writer that is not the laptop', async () => {
    const w = await world(0x8b)
    const sent = { act: 'a', contact: 'c', text: 'not mine', at: 1, digest: 'd', mid: 'm' }
    const before = JSON.stringify(w.T.disk.read())
    for (const writer of ['T', 'X']) w.carrier.post('L', 'T', { id: `${writer}.1`, kind: 'entry', body: { id: `${writer}.1`, writer, n: 1, hash: 'h', sent } })
    w.T.fetch(); w.T.drop()
    expect([JSON.stringify(w.T.disk.read()), lines(w, 'T'), await problems(w)]).toEqual([before, [], []])
  }, 60_000)
})

describe('sending: runs chosen at random', () => {
  let x = 20261214
  const pick = (): number => { x = (x * 1103515245 + 12345) % 2147483648; return x / 2147483648 }
  const of = <T>(list: T[]): T => list[Math.floor(pick() * list.length)]!
  const RUNS = Number(process.env.OWN_DEVICES_RUNS ?? 40)
  const ACTS = ['pick', 'release', 'process', 'process', 'process!', 'post', 'post', 'fetch', 'fetch', 'drop', 'resume', 'deliver', 'deliver', 'restart', 'send', 'send', 'send!', 'record']
  test(`${RUNS} runs of 60 steps: both devices write, the friend writes, with breaks, restarts and losses; every statement holds after every step, and afterwards everything comes to rest`, async () => {
    const met: Record<string, number> = { 'breaks off': 0, 'box loses': 0, 'holds back message': 0, 'refused (validation-failed)': 0, 'sealed twice': 0 }
    for (let i = 0; i < RUNS; i++) {
      const w = await world(0x81)
      const steps: string[] = []
      const toWrite = ['L.write:w1', 'T.write:v1', 'L.write:w2'], toOffer = ['m1', 's1']
      for (let n = 0; n < 60; n++) {
        const r = pick()
        const s = r < 0.08 && toWrite.length ? toWrite.shift()!
          : r < 0.12 && toOffer.length ? `B.offer:${toOffer.shift()}`
            : r < 0.2 ? 'B.give'
              : r < 0.25 ? `lose:${of(['T', 'L'])}`
                : `${of(['T', 'L'])}.${of(ACTS)}`
        steps.push(s)
        const crossed = await step(w, s)
        for (const k of ['breaks off', 'box loses', 'holds back message', 'refused (validation-failed)']) if (crossed.some((c) => c.includes(k))) met[k]!++
        expect([i, steps.join(' '), await problems(w)]).toEqual([i, steps.join(' '), []])
      }
      await settle(w, async (s) => { expect([i, steps.join(' '), s, await problems(w)]).toEqual([i, steps.join(' '), s, []]) })
      expect([i, steps.join(' '), await problemsAtRest(w)]).toEqual([i, steps.join(' '), []])
      if (w.sealed.length > new Set(w.sealed.map((c) => c.digest)).size) met['sealed twice']!++
    }
    if (RUNS >= 40) for (const [k, n] of Object.entries(met)) expect([k, n > 0]).toEqual([k, true])
  }, 900_000)
})
