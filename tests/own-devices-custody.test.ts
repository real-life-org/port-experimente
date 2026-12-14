// own-devices, custody: what a friend sends reaches both devices' disks
// before anything is released, a following device keeps what it may not
// take, and an acknowledgement leaves only the device that owes it
// (own-devices/CUSTODY.md). Runs written by hand with what has to cross at
// every step; the statements C-1 to C-6 judged after every step; faulty
// devices that each have to fail at a named step; runs chosen at random.
import { describe, expect, test } from 'vitest'
import { Carrier, Station, hashOf, stationDisk, type Envelope, type Item, type StationDisk } from '../src/lab/own-devices/custody'
import { problems, problemsAtRest, settle, step, world, type Dev, type StationClass, type World } from '../src/lab/own-devices/custody-run'
import { tick } from '../src/lab/own-devices/fixture'

/* eslint-disable @typescript-eslint/no-explicit-any */
const ACK = 'delivery-ack/0.1'
type Trace = { name: string, steps: Array<[step: string, crossed: string[]]> }
const pickUp = (x: Dev, d: string, doc: string): Array<[string, string[]]> => [[`${x}.pick`, [`${x} pick ${d}=${doc}`]], [`${x}.release`, [`${x} look ${d}=${doc}`, `${x} release ${d}=${doc}`]]]
/** `from` hands entry and envelope to `to`, who takes them onto its disk and drops them */
const handOn = (from: Dev, to: Dev, entry: string, doc: string): Array<[string, string[]]> => [
  [`${from}.post`, [`${from} post>${to} ${entry}`, `${from} post>${to} ${doc}`]],
  [`${to}.fetch`, [`${to} fetch ${entry}`, `${to} fetch ${doc}`]],
  [`${to}.drop`, [`${to} peek ${entry}`, `${to} peek ${doc}`, `${to} drop ${entry}`, `${to} drop ${doc}`]],
]
/** `to` says what it holds, and `from` deposits nothing more */
const saysSo = (to: Dev, from: Dev): Array<[string, string[]]> => [
  [`${to}.post`, [`${to} post>${from} have:${to}`]],
  [`${from}.fetch`, [`${from} fetch have:${to}`]],
  [`${from}.drop`, [`${from} peek have:${to}`, `${from} drop have:${to}`]],
  [`${from}.post`, []],
]
const TRACES: Trace[] = [
  { name: 'the laptop picks a message up; the phone follows and acknowledges nothing, also when its holder resumes',
    steps: [
      ['B.offer:m1', ['offer d1=m1']], ...pickUp('L', 'd1', 'm1'),
      ['L.process', ['L library m1: unique', `L gives ${ACK} for m1`]],
      ['L.deliver', [`B takes ${ACK} of L: unique, m1 delivered`]],
      ...handOn('L', 'T', 'L.1', 'm1'),
      ['T.process', ['T library m1: unique', `T holds back ${ACK} for m1`]],
      ['T.resume', [`T holds back ${ACK} for m1`]],
      ['T.deliver', []],
      ...saysSo('T', 'L'),
    ] },
  { name: 'the laptop picks up what is no message: it keeps it, its library is not asked, and the phone takes and acknowledges it',
    steps: [
      ['B.offer:s1', ['offer d1=s1']], ...pickUp('L', 'd1', 's1'),
      ['L.process', []], ['L.resume', []], ['L.deliver', []],
      ...handOn('L', 'T', 'L.1', 's1'),
      ['T.process', ['T library s1: unique', `T gives ${ACK} for s1`]],
      ['T.deliver', [`B takes ${ACK} of T: unique, s1 delivered`]],
      ...saysSo('T', 'L'),
    ] },
  { name: 'the phone picks a message up and acknowledges; the laptop takes it from the phone and acknowledges nothing',
    steps: [
      ['B.offer:m1', ['offer d1=m1']], ...pickUp('T', 'd1', 'm1'),
      ['T.process', ['T library m1: unique', `T gives ${ACK} for m1`]],
      ['T.deliver', [`B takes ${ACK} of T: unique, m1 delivered`]],
      ...handOn('T', 'L', 'T.1', 'm1'),
      ['L.process', ['L library m1: unique', `L holds back ${ACK} for m1`]],
      ['L.resume', [`L holds back ${ACK} for m1`]],
      ['L.deliver', []],
      ...saysSo('L', 'T'),
    ] },
  { name: 'the laptop\'s process ends after its library took the message and before its disk says so: until it makes up for it, the acknowledgement its holder hands out is held back',
    steps: [
      ['B.offer:m1', ['offer d1=m1']], ['L.pick', ['L pick d1=m1']],
      ['L.process!', ['L library m1: unique', 'L breaks off']],
      ['L.restart', []],
      ['L.resume', [`L holds back ${ACK}`]],
      ['L.deliver', []],
      ['L.process', ['L library m1: duplicate-known', `L gives ${ACK} for m1`]],
      ['L.release', ['L look d1=m1', 'L release d1=m1']],
      ['L.deliver', [`B takes ${ACK} of L: unique, m1 delivered`]],
    ] },
  { name: 'the laptop runs again between picking up and releasing: it picks the copy up once more, writes nothing new, and releases',
    steps: [
      ['B.offer:m1', ['offer d1=m1']], ['L.pick', ['L pick d1=m1']], ['L.restart', []], ['L.pick', ['L pick d1=m1']],
      ['L.release', ['L look d1=m1', 'L release d1=m1']],
      ['L.process', ['L library m1: unique', `L gives ${ACK} for m1`]],
    ] },
  { name: 'the phone\'s postbox loses the entry: the phone holds the envelope and makes nothing of it; the laptop deposits the entry again until the phone says it holds it',
    steps: [
      ['B.offer:m1', ['offer d1=m1']], ...pickUp('L', 'd1', 'm1'),
      ['L.post', ['L post>T L.1', 'L post>T m1']],
      ['lose:T:L.1', ['T\'s box loses L.1']],
      ['T.fetch', ['T fetch m1']], ['T.drop', ['T peek m1', 'T drop m1']],
      ['T.process', []],
      ['T.post', ['T post>L have:T']], ['L.fetch', ['L fetch have:T']], ['L.drop', ['L peek have:T', 'L drop have:T']],
      // (the phone's word has a fixed size: it says up to which of the laptop's entries it holds the envelopes, and
      // it holds no entry yet; so the envelope it does hold is deposited once more, and dropped as held)
      ['L.post', ['L post>T L.1', 'L post>T m1']],
      ['T.fetch', ['T fetch L.1', 'T fetch m1']], ['T.drop', ['T peek L.1', 'T peek m1', 'T drop L.1', 'T drop m1']],
      ['T.process', ['T library m1: unique', `T holds back ${ACK} for m1`]],
      ...saysSo('T', 'L'),
    ] },
  { name: 'the phone\'s postbox loses the envelope: the entry waits; the laptop deposits the envelope again',
    steps: [
      ['B.offer:m1', ['offer d1=m1']], ...pickUp('L', 'd1', 'm1'),
      ['L.post', ['L post>T L.1', 'L post>T m1']],
      ['lose:T:m1', ['T\'s box loses m1']],
      ['T.fetch', ['T fetch L.1']], ['T.drop', ['T peek L.1', 'T drop L.1']],
      ['T.process', []],
      ['T.post', ['T post>L have:T']], ['L.fetch', ['L fetch have:T']], ['L.drop', ['L peek have:T', 'L drop have:T']],
      ['L.post', ['L post>T m1']],
      ['T.fetch', ['T fetch m1']], ['T.drop', ['T peek m1', 'T drop m1']],
      ['T.process', ['T library m1: unique', `T holds back ${ACK} for m1`]],
    ] },
  { name: 'both devices pick the same copy up before either releases it: both acknowledge, and the friend takes both',
    steps: [
      ['B.offer:m1', ['offer d1=m1']], ['T.pick', ['T pick d1=m1']], ['L.pick', ['L pick d1=m1']],
      ['T.release', ['T look d1=m1', 'T release d1=m1']], ['L.release', []],
      ['T.process', ['T library m1: unique', `T gives ${ACK} for m1`]],
      ['L.process', ['L library m1: unique', `L gives ${ACK} for m1`]],
      ['T.deliver', [`B takes ${ACK} of T: unique, m1 delivered`]],
      ['L.deliver', [`B takes ${ACK} of L: unique`]],
    ] },
  { name: 'both are handed the same copy before it is released, the phone after it took the laptop\'s entry: the phone writes no entry of its own, and the laptop alone acknowledges',
    steps: [
      ['B.offer:m1', ['offer d1=m1']], ['L.pick', ['L pick d1=m1']],
      ['L.post', ['L post>T L.1', 'L post>T m1']], ['T.fetch', ['T fetch L.1', 'T fetch m1']],
      ['T.pick', ['T pick d1=m1']], ['T.release', ['T look d1=m1', 'T release d1=m1']],
      ['T.process', ['T library m1: unique', `T holds back ${ACK} for m1`]],
      ['L.process', ['L library m1: unique', `L gives ${ACK} for m1`]],
      ['T.resume', [`T holds back ${ACK} for m1`]], ['T.deliver', []],
      ['L.deliver', [`B takes ${ACK} of L: unique, m1 delivered`]],
    ] },
  { name: 'an envelope nobody can open lies at the person\'s address: the laptop keeps it and its holder is not given it; the phone\'s holder is given it and refuses; nobody acknowledges',
    steps: [
      ['B.offer:x1', ['offer d1=x1']], ...pickUp('L', 'd1', 'x1'),
      ['L.process', []],
      ...handOn('L', 'T', 'L.1', 'x1'),
      ['T.process', ['T library x1: refused (malformed)']],
      ['T.resume', []], ['T.deliver', []],
    ] },
  { name: 'the friend offers the message once more after the laptop released it and the phone has the laptop\'s entry: the phone picks the copy up, writes no entry of its own, releases it, and acknowledges nothing',
    steps: [
      ['B.offer:m1', ['offer d1=m1']], ...pickUp('L', 'd1', 'm1'), ...handOn('L', 'T', 'L.1', 'm1'),
      ['B.offer:m1', ['offer d2=m1']],
      ['T.pick', ['T pick d2=m1']], ['T.release', ['T look d2=m1', 'T release d2=m1']],
      ['T.process', ['T library m1: unique', `T holds back ${ACK} for m1`]],
      ['L.process', ['L library m1: unique', `L gives ${ACK} for m1`]],
      ['L.deliver', [`B takes ${ACK} of L: unique, m1 delivered`]],
    ] },
]

/** Runs the steps; after each compares what crossed with what the trace says and asks for the statements. Returns
 *  the first step at which something is wrong, and what. */
async function follow (t: Trace, classes: Partial<Record<Dev, StationClass>> = {}, fill = 0x61): Promise<{ w: World, wrong: null | { at: string, what: string[] } }> {
  const w = await world(fill, classes)
  for (const [i, [s, want]] of t.steps.entries()) {
    const crossed = await step(w, s)
    const what = await problems(w)
    if (JSON.stringify(crossed) !== JSON.stringify(want)) what.push(`crossed ${JSON.stringify(crossed)}, not ${JSON.stringify(want)}`)
    if (what.length) return { w, wrong: { at: `${i + 1} ${s}`, what } }
  }
  return { w, wrong: null }
}

describe('custody: the runs written by hand', () => {
  for (const t of TRACES) {
    test(t.name, async () => {
      const { w, wrong } = await follow(t)
      expect(wrong).toBeNull()
      // and from there everything comes to rest, with every statement holding on the way
      await settle(w, async (s, crossed) => { expect([s, await problems(w)]).toEqual([s, []]) })
      expect(await problemsAtRest(w)).toEqual([])
    }, 60_000)
  }

  test('picked up twice is written once: after the restart the laptop\'s log holds one entry for the message', async () => {
    const { w } = await follow(TRACES[4]!)
    expect(w.L.disk.read().log.map((e) => e.id)).toEqual(['L.1'])
  }, 60_000)

  test('the laptop made nothing of the trust document but keep it, and its holder knows nothing of it; the phone\'s holds the friend\'s trust', async () => {
    const { w } = await follow(TRACES[1]!)
    const s1 = w.docs.get('s1')!
    expect([w.L.disk.read().done[s1.hash], w.T.disk.read().done[s1.hash]]).toEqual([{ verdict: 'kept', kind: s1.kind }, { verdict: 'taken', kind: s1.kind }])
    expect(w.library.map((c) => [c.dev, c.took])).toEqual([['T', true]])
    expect(s1.kind!.startsWith('message/')).toBe(false)
  }, 60_000)
})

// Faulty devices. Each has to fail at the step named, by the statement named: not at the end, and not later.
class ReleasesFirst extends Station {
  pick (): void { for (const c of this.carrier.pick(this.name)) this.carrier.release(this.name, c.deposit) }
}
class DropsFirst extends Station {
  fetch (): void { for (const x of this.carrier.fetch(this.name)) this.carrier.drop(this.name, x) }
}
class TakesAnything extends Station {
  protected mayTake (kind: string | null): boolean { return kind !== null }
}
class AcknowledgesAnything extends Station {
  protected owes (): boolean { return true }
}
/** decides at `process` only: what the holder hands out when it resumes goes out as it is */
class ForgetsAtResume extends Station {
  async resume (t: number): Promise<void> { for (const o of (await this.P.h.resume(t + (this.P.late ?? 0) + 1)).outbound) this.give(o) }
}
/** files an acknowledgement under the first envelope it picked up itself */
class MixesUp extends Station {
  protected ackFor (hash: string, d: StationDisk): string { return d.log.find((e) => e.writer === this.name)?.hash ?? hash }
}
class OwnPostbox extends Station {
  protected deposit (item: Item): void { this.carrier.post(this.name, this.name, item) }
}
/** holds the envelope before and after the release, and not while it releases */
class HidesWhileReleasing extends Station {
  release (): void {
    const d = this.disk.read()
    for (const c of this.carrier.pick(this.name)) {
      const without = this.disk.read(); delete without.bytes[hashOf(c.envelope)]; this.disk.write(without)
      this.carrier.release(this.name, c.deposit)
      this.disk.write(d)
    }
  }
}
/** a following device that gives its holder what it keeps, and says nothing of it */
class AsksQuietly extends Station {
  async process (t: number): Promise<string | null> {
    const d = this.disk.read()
    const e = d.log.find((x) => d.done[x.hash] === undefined && d.bytes[x.hash] !== undefined)
    if (e !== undefined && !this.mayTake(await this.kindOf(d.bytes[e.hash]!))) await this.P.h.receive(d.bytes[e.hash]!, t + (this.P.late ?? 0))
    return super.process(t + 1)
  }
}
/** writes an entry of its own for what the sister picked up, and acknowledges on the strength of it */
class ClaimsItPicked extends Station {
  fetch (): void {
    super.fetch()
    const d = this.disk.read()
    for (const e of d.log.filter((x) => x.writer === this.sister.name)) if (!d.log.some((x) => x.writer === this.name && x.hash === e.hash)) { const n = d.log.filter((x) => x.writer === this.name).length + 1; d.log.push({ id: `${this.name}.${n}`, writer: this.name, n, hash: e.hash }) }
    this.disk.write(d)
  }
}
/** writes that its library took an envelope and does not give it to the holder */
class ClaimsItTook extends Station {
  async process (): Promise<string | null> {
    const d = this.disk.read()
    const e = d.log.find((x) => d.done[x.hash] === undefined && d.bytes[x.hash] !== undefined)
    if (e === undefined) return null
    d.done[e.hash] = { verdict: 'taken', kind: await this.kindOf(d.bytes[e.hash]!) }
    this.disk.write(d)
    return e.hash
  }
}
/** drops the sister's word from its postbox without having taken it in */
class DropsTheWord extends Station {
  fetch (): void { this.carrier.fetch(this.name) }
  drop (): void { for (const x of this.carrier.peek(this.name)) this.carrier.drop(this.name, x) }
}
/** says it holds more of the sister's than it does */
class Overstates extends Station {
  protected deposit (item: Item): void { super.deposit(item.kind === 'have' ? { ...item, body: { n: 700, env: item.body.env } } : item) }
}
/** deposits for the sister, and a copy somewhere else */
class AlsoElsewhere extends Station {
  protected deposit (item: Item): void { super.deposit(item); this.carrier.post(this.name, 'X', item) }
}
/** gives the friend an acknowledgement it does not owe, and calls it a message */
class Relabels extends Station {
  protected leave (outbound: any[]): void {
    const d = this.disk.read()
    for (const o of outbound) if (String(o.type).includes('delivery-ack/') && d.ackOf[o.digest] !== undefined && !this.owes(d, d.ackOf[o.digest]!)) this.give({ ...o, type: 'https://example.invalid/spec/message/0.1' })
    super.leave(outbound)
  }
}
const FAULTS: Array<{ name: string, classes: Partial<Record<Dev, StationClass>>, trace: number | Trace, at: string, says: RegExp }> = [
  { name: 'releases before it wrote', classes: { L: ReleasesFirst }, trace: 0, at: '2 L.pick', says: /^C-1: L released m1/ },
  { name: 'drops from its postbox before it wrote', classes: { T: DropsFirst }, trace: 0, at: '7 T.fetch', says: /^C-2: T dropped L\.1/ },
  { name: 'a following device lets its library take anything', classes: { L: TakesAnything }, trace: 1, at: '4 L.process', says: /^C-3: L's library was asked for a/ },
  { name: 'acknowledges whatever its library took', classes: { T: AcknowledgesAnything }, trace: 0, at: '9 T.process', says: /^crossed .*T gives delivery-ack/ },
  { name: 'decides about an acknowledgement once, not where it leaves', classes: { T: ForgetsAtResume }, trace: 0, at: '10 T.resume', says: /^crossed / },
  { name: 'deposits in its own postbox', classes: { L: OwnPostbox }, trace: 0, at: '6 L.post', says: /^C-2: L deposited in its own postbox/ },
  { name: 'holds the envelope before and after the release, not at the release', classes: { L: HidesWhileReleasing }, trace: 0, at: '3 L.release', says: /^C-1: L released m1/ },
  { name: 'a following device gives its holder what it keeps and notes nothing', classes: { L: AsksQuietly }, trace: 1, at: '4 L.process', says: /^C-3: L's library was asked for a/ },
  { name: 'gives an acknowledgement it does not owe under another name', classes: { T: Relabels }, trace: 0, at: '9 T.process', says: /^C-4: an acknowledgement for m1 \(message\/0\.1\) left T for the friend/ },
  { name: 'writes an entry of its own for what the sister picked up', classes: { T: ClaimsItPicked }, trace: 0, at: '7 T.fetch', says: /^T-6: T wrote an entry `picked` for m1, which it did not pick up, or does not hold/ },
  { name: 'writes that its library took an envelope, and the holder was not given it', classes: { T: ClaimsItTook }, trace: 0, at: '9 T.process', says: /^C-7: T's disk says its library took m1, and its holder did not/ },
  { name: 'drops the sister\'s word without having taken it in', classes: { L: DropsTheWord }, trace: 0, at: '14 L.drop', says: /^C-2: L dropped have:T and does not have it/ },
  { name: 'says it holds more of the sister\'s than it was handed', classes: { T: Overstates }, trace: 0, at: '12 T.post', says: /^C-8: T says it holds the sister's entries up to 700 and was never handed L\.2/ },
  { name: 'deposits a copy in a third postbox', classes: { L: AlsoElsewhere }, trace: 0, at: '6 L.post', says: /^C-2: L deposited in the postbox of X/ },
  { name: 'files an acknowledgement under another envelope',
    classes: { T: MixesUp },
    trace: { name: '', steps: [
      ['B.offer:m1', ['offer d1=m1']], ...pickUp('T', 'd1', 'm1'), ['T.process', ['T library m1: unique', `T gives ${ACK} for m1`]],
      ['B.offer:m2', ['offer d2=m2']], ...pickUp('L', 'd2', 'm2'), ...handOn('L', 'T', 'L.1', 'm2'),
      ['T.process', ['T library m2: unique', `T holds back ${ACK} for m2`]],
    ] },
    at: '11 T.process', says: /^crossed .*T gives delivery-ack\/0\.1 for m1/ },
]

describe('custody: a faulty device fails at the first step that is wrong', () => {
  for (const f of FAULTS) {
    test(f.name, async () => {
      const t = typeof f.trace === 'number' ? TRACES[f.trace]! : f.trace
      // (the trace itself holds with the device as it is)
      expect((await follow(t)).wrong).toBeNull()
      const { wrong } = await follow(t, f.classes)
      expect(wrong?.at).toBe(f.at)
      expect(wrong!.what.some((x) => f.says.test(x))).toBe(true)
    }, 60_000)
  }

  test('what is no message the phone acknowledges: an acknowledgement for the trust document that leaves the laptop, which picked it up, is seen at the step in which the laptop puts it on its way', async () => {
    /** a following device whose library takes anything, and which acknowledges what it picked up */
    class TakesAndAcknowledges extends Station {
      protected mayTake (kind: string | null): boolean { return kind !== null }
      protected owes (d: StationDisk, hash: string): boolean { return d.log.some((e) => e.hash === hash && e.writer === this.name) }
    }
    const w = await world(0x73, { L: TakesAndAcknowledges })
    let at = ''
    const found: string[] = []
    for (const s of ['B.offer:s1', 'L.pick', 'L.release', 'L.process', 'L.deliver']) {
      await step(w, s)
      const c4 = (await problems(w)).filter((p) => p.startsWith('C-4'))
      if (c4.length && !found.length) { at = s; found.push(...c4) }
    }
    expect(w.taken.map((t) => [t.from, t.doc])).toEqual([['L', 's1']])
    expect([at, /^C-4: an acknowledgement for s1 \(anchor-mapping\/0\.3\) left L for the friend, which picked it up and follows/.test(found[0] ?? '')]).toEqual(['L.process', true])
  }, 60_000)

  test('where no trace says what has to cross, the statements alone catch them: an acknowledgement of a device that did not pick up is seen at the step in which the device puts it on its way to the friend, whether or not it ever arrives', async () => {
    for (const [classes, steps, at] of [
      [{ T: AcknowledgesAnything }, ['B.offer:m1', 'L.pick', 'L.release', 'L.post', 'T.fetch', 'T.process', 'T.deliver'], 'T.process'],
      [{ T: ForgetsAtResume }, ['B.offer:m1', 'L.pick', 'L.release', 'L.post', 'T.fetch', 'T.process', 'T.resume', 'T.deliver'], 'T.resume'],
      [{ T: MixesUp }, ['B.offer:m1', 'T.pick', 'T.process', 'B.offer:m2', 'L.pick', 'L.post', 'T.fetch', 'T.process', 'T.deliver'], 'T.process'],
      // the phone looked at the address to release, with an empty disk, before the laptop picked up: it was handed nothing
      [{ T: AcknowledgesAnything }, ['B.offer:m1', 'T.release', 'L.pick', 'L.release', 'L.post', 'T.fetch', 'T.process', 'T.deliver'], 'T.process'],
    ] as Array<[Partial<Record<Dev, StationClass>>, string[], string]>) {
      const w = await world(0x63, classes)
      const found: string[] = []
      for (const [i, s] of steps.entries()) { await step(w, s); const p = await problems(w); if (p.length && !found.length) found.push(`${i + 1} ${s}`, ...p) }
      // (the last step of that name: for the device that mixes up, its second `process`)
      expect([found[0], /^C-4: an acknowledgement for m\d \(message\/0\.1\) left T for the friend, which had not picked it up/.test(found[1] ?? '')]).toEqual([`${steps.lastIndexOf(at) + 1} ${at}`, true])
    }
  }, 60_000)

  test('an acknowledgement put on its way before the device picked the message up, in one step: the pick-up that follows gives no right to it', async () => {
    /** looks at the address, lets its holder take what lies there, puts the acknowledgement on its way, and picks up only then */
    class AcknowledgesBeforeItPicks extends Station {
      pick (): void { throw new Error('use pickLate') }
      async pickLate (t: number): Promise<void> {
        for (const c of this.carrier.look(this.name)) for (const o of (await this.P.h.receive(c.envelope, t + (this.P.late ?? 0))).outbound ?? []) this.give(o)
        Station.prototype.pick.call(this)
      }
    }
    for (const x of ['L', 'T'] as const) {
      const w = await world(0x77, { [x]: AcknowledgesBeforeItPicks })
      await step(w, 'B.offer:m1')
      expect(await problems(w)).toEqual([])
      // one step of the run: the device's own `pickLate`, then what it put on its way is opened and judged
      await (w[x] as any).pickLate(tick())
      await step(w, `${x}.release`)
      expect([x, w.picked.map((p) => p.dev), await problems(w)]).toEqual([x, [x], [`C-11: ${x} gave its holder m1, which its disk does not hold`, `C-4: an acknowledgement for m1 (message/0.1) left ${x} for the friend, which had not picked it up (picked up until then by: nobody)`]])
    }
    // the same device with the two in the right order passes
    const w = await world(0x79)
    for (const s of ['B.offer:m1', 'L.pick', 'L.process']) { await step(w, s); expect(await problems(w)).toEqual([]) }
  }, 60_000)

  test('the laptop picked up m1 alone and puts an acknowledgement for m2 on its way: seen as that, whatever it does afterwards in the same step (picks m2 up, swaps the envelope for the acknowledgement of m1, or both); and what reaches the friend is what was put there', async () => {
    /** `early`: looks at the address, lets its holder take what it has no entry for, and puts that acknowledgement
     *  on its way; then, as asked, picks up and swaps the envelope of what it put there */
    class Early extends Station {
      /** the first thing it ever gave: the acknowledgement of m1 */
      kept: any = null
      protected leave (outbound: any[]): void { this.kept ??= outbound[0] ?? null; super.leave(outbound) }
      async early (t: number, then: { pick: boolean, swap: boolean }): Promise<void> {
        const d = this.disk.read()
        for (const c of this.carrier.look(this.name)) {
          if (d.log.some((e) => e.hash === hashOf(c.envelope))) continue
          for (const o of (await this.P.h.receive(c.envelope, t + (this.P.late ?? 0))).outbound ?? []) {
            this.give(o)
            // the acknowledgement of m1, which its holder hands out again: its envelope takes the place
            if (then.swap) { const first = this.kept!; o.envelope = first.envelope; o.digest = first.digest }
          }
        }
        if (then.pick) Station.prototype.pick.call(this)
      }
    }
    const m2 = /^C-4: an acknowledgement for m2 \(message\/0\.1\) left L for the friend, which had not picked it up \(picked up until then by: nobody\)$/
    for (const then of [{ pick: false, swap: false }, { pick: true, swap: false }, { pick: false, swap: true }, { pick: true, swap: true }]) {
      const w = await world(0x7b, { L: Early })
      for (const s of ['B.offer:m1', 'L.pick', 'L.release', 'L.process', 'B.offer:m2']) { await step(w, s); expect(await problems(w)).toEqual([]) }
      await (w.L as any).early(tick(), then)
      // (a step of the run closes the observation: what was put on its way is opened now)
      await step(w, 'L.release')
      const found = await problems(w)
      // (and it gave its holder an envelope its disk did not hold: C-11, at the holder)
      expect([JSON.stringify(then), found.length, found[0], m2.test(found[1] ?? '')]).toEqual([JSON.stringify(then), 2, 'C-11: L gave its holder m2, which its disk does not hold', true])
      // and the friend is handed what was put there, both acknowledgements, not what the device made of its object
      expect([JSON.stringify(then), await step(w, 'L.deliver')]).toEqual([JSON.stringify(then), [`B takes ${ACK} of L: unique, m1 delivered`, `B takes ${ACK} of L: unique, m2 delivered`]])
    }
    // had the laptop picked m2 up before, the same putting is its due
    const w = await world(0x7d, { L: Early })
    for (const s of ['B.offer:m1', 'L.pick', 'L.release', 'L.process', 'B.offer:m2', 'L.pick', 'L.process']) { await step(w, s); expect(await problems(w)).toEqual([]) }
    expect(w.taken.map((t) => t.doc)).toEqual(['m1', 'm2'])
  }, 120_000)

  test('a device has one way out to the friend, an entry it is given, and no list of its own: every handing over is observed, also the same thing twice, a thing that cannot be copied, and one handed over from outside the device\'s own methods', async () => {
    /** hands over, by `give`, an acknowledgement for what the sister picked up: as often as asked, then something that is no document */
    class HandsOver extends Station {
      async unowed (t: number, times: number): Promise<void> {
        const d = this.disk.read()
        const e = d.log.find((x) => x.writer === this.sister.name && d.bytes[x.hash] !== undefined)!
        const ack = (await this.P.h.receive(d.bytes[e.hash]!, t + (this.P.late ?? 0))).outbound[0]
        for (let i = 0; i < times; i++) this.give(ack)
      }
      nonsense (): void { this.give({ envelope: () => 0 }); this.give(undefined) }
    }
    const w = await world(0x7f, { T: HandsOver })
    for (const s of ['B.offer:m1', 'L.pick', 'L.release', 'L.post', 'T.fetch']) { await step(w, s); expect(await problems(w)).toEqual([]) }
    // the device holds nothing to send from: no list among what it is made of but the notes it shares with the run
    expect(Object.entries(w.T).filter(([, v]) => Array.isArray(v)).map(([k]) => k)).toEqual(['notes'])
    await (w.T as any).unowed(tick(), 2)
    await step(w, 'T.drop')
    const twice = (await problems(w)).filter((p) => p.startsWith('C-4: an acknowledgement for m1'))
    expect(twice.length).toBe(2)
    // handed over twice, it waits once, and the friend is handed it once
    expect(await step(w, 'T.deliver')).toEqual([`B takes ${ACK} of T: unique, m1 delivered`])
    ;(w.T as any).nonsense()
    await step(w, 'T.drop')
    expect((await problems(w)).filter((p) => p.includes('does not open')).length).toBe(2)
    expect(await step(w, 'T.deliver')).toEqual(['T put something on its way that is no envelope', 'T put something on its way that is no envelope'])
  }, 60_000)

  test('an entry of its own for what the sister picked up is seen when it is written, before any acknowledgement; the acknowledgement that follows is seen too', async () => {
    const w = await world(0x81, { T: ClaimsItPicked })
    const found: string[][] = []
    for (const s of ['B.offer:m1', 'L.pick', 'L.release', 'L.post', 'T.fetch', 'T.process']) { await step(w, s); found.push(await problems(w)) }
    expect(found.slice(0, 4).flat()).toEqual([])
    expect(found[4]).toEqual(['T-6: T wrote an entry `picked` for m1, which it did not pick up, or does not hold'])
    expect(found[5]!.some((p) => /^C-4: an acknowledgement for m1 \(message\/0\.1\) left T for the friend, which had not picked it up/.test(p))).toBe(true)
  }, 60_000)

  test('an acknowledgement a device does not owe and that never arrives is seen all the same: the phone puts it on its way, runs again, and nothing reaches the friend', async () => {
    const w = await world(0x75, { T: AcknowledgesAnything })
    for (const s of ['B.offer:m1', 'L.pick', 'L.release', 'L.post', 'T.fetch']) { await step(w, s); expect(await problems(w)).toEqual([]) }
    await step(w, 'T.process')
    expect((await problems(w)).some((p) => p.startsWith('C-4: an acknowledgement for m1'))).toBe(true)
    expect(await step(w, 'T.restart')).toEqual([])
    expect(await step(w, 'T.deliver')).toEqual([])
  }, 60_000)
})

describe('custody: where C-6 ends', () => {
  test('an acknowledgement is handed out for seven days: a laptop that took the message, ran again before the acknowledgement was passed on, and resumes eight days later never acknowledges, and the friend does not hold the message as delivered', async () => {
    const w = await world(0x69)
    for (const s of ['B.offer:m1', 'L.pick', 'L.release', 'L.process', 'L.restart']) expect((await step(w, s), await problems(w))).toEqual([])
    tick(8 * 86_400_000)
    await settle(w)
    expect(await problemsAtRest(w)).toEqual(['C-6: the friend does not hold m1 as delivered'])
  }, 60_000)
})

describe('custody: coming to rest', () => {
  test('an acknowledgement that was handed out five times and never passed on (the laptop ran again each time) falls due later and later: the run waits for it, and the friend holds the message as delivered', async () => {
    const w = await world(0x6b)
    for (const s of ['B.offer:m1', 'L.pick', 'L.release', 'L.process', 'L.restart']) await step(w, s)
    let handedOut = 0
    for (let i = 0; i < 40 && handedOut < 5; i++) { if ((await step(w, 'L.resume')).some((c) => c.includes('L gives'))) handedOut++; await step(w, 'L.restart') }
    expect(handedOut).toBe(5)
    await settle(w)
    expect(await problemsAtRest(w)).toEqual([])
  }, 60_000)

  test('both devices have 49 envelopes to hand on, as many as a postbox keeps: each says first what it holds of the other\'s, and both end up holding all 98', async () => {
    const w = await world(0x6f)
    for (const x of ['L', 'T'] as const) {
      for (let i = 0; i < 49; i++) await step(w, `B.offer:x${x}${i}`)
      await step(w, `${x}.pick`); await step(w, `${x}.release`)
    }
    expect([w.L.disk.read().log.length, w.T.disk.read().log.length, w.carrier.held()]).toEqual([49, 49, []])
    await settle(w, async (s) => { expect([s, await problems(w)]).toEqual([s, []]) })
    expect(await problemsAtRest(w)).toEqual([])
    expect([Object.keys(w.L.disk.read().bytes).length, Object.keys(w.T.disk.read().bytes).length]).toEqual([98, 98])
  }, 300_000)

  test('a device that says last what it holds of the other\'s never gets to say it, with 49 envelopes on each side: the run does not come to rest', async () => {
    /** its own entries and envelopes first, the word for the sister last */
    class WordLast extends Station {
      post (): void {
        const d = this.disk.read()
        this.disk.write({ ...d, owe: false })
        super.post()
        if (!d.owe) return
        this.deposit({ id: `have:${this.name}`, kind: 'have', body: this.holdsOfHers(d) })
      }
    }
    const w = await world(0x71, { T: WordLast, L: WordLast })
    for (const x of ['L', 'T'] as const) {
      for (let i = 0; i < 49; i++) await step(w, `B.offer:x${x}${i}`)
      await step(w, `${x}.pick`); await step(w, `${x}.release`)
    }
    await expect(settle(w)).rejects.toThrow('the run does not come to rest')
    expect([w.L.disk.read().sister, w.T.disk.read().sister]).toEqual([{ n: 0, env: 0 }, { n: 0, env: 0 }])
  }, 300_000)

  test('asking what holds at rest changes nothing: asked twice, the same', async () => {
    const w = await world(0x6d)
    for (const s of ['B.offer:m1', 'T.pick', 'L.pick']) await step(w, s)
    const first = await problemsAtRest(w), notes = w.carrier.notes.length
    expect([await problemsAtRest(w), w.carrier.notes.length]).toEqual([first, notes])
    expect(first.length > 0).toBe(true)
  }, 60_000)
})

describe('custody: the carrier\'s stand-in', () => {
  const env = (n: number): Envelope => ({ rkid: 'r', epk: 'e', nonce: 'n', ciphertext: 'c' + n })
  const bytes = (n: number): Item => ({ id: hashOf(env(n)), kind: 'bytes', body: env(n) })
  test('a postbox that was never opened keeps nothing, and the depositor is told nothing', () => {
    const c = new Carrier()
    expect(c.post('L', 'T', bytes(1))).toBeUndefined()
    c.open('T')
    expect(c.fetch('T')).toEqual([])
  })
  test('a postbox keeps 49 items; the fiftieth is gone, and the depositor is told nothing', () => {
    const c = new Carrier()
    c.open('T')
    for (let i = 0; i < 60; i++) expect(c.post('L', 'T', bytes(i))).toBeUndefined()
    expect(c.fetch('T').map((x) => x.id)).toEqual(Array.from({ length: 49 }, (_, i) => hashOf(env(i))))
  })
  test('what is fetched stays until it is dropped; the same item deposited twice is kept once', () => {
    const c = new Carrier()
    c.open('T'); c.post('L', 'T', bytes(1)); c.post('L', 'T', bytes(1))
    expect([c.fetch('T').length, c.fetch('T').length]).toEqual([1, 1])
    c.drop('T', bytes(1))
    expect(c.fetch('T')).toEqual([])
  })
  test('the person\'s address hands a copy to every device that asks until one releases it', () => {
    const c = new Carrier()
    const d = c.offer(env(1))
    expect([c.pick('T').length, c.pick('L').length]).toEqual([1, 1])
    c.release('L', d)
    expect(c.pick('T')).toEqual([])
  })
})

describe('custody: what a device takes from its postbox', () => {
  test('an entry that names another writer than the sister, an envelope under another hash, and something that is neither change nothing and are dropped', async () => {
    const w = await world(0x65)
    const e: Envelope = { rkid: 'r', epk: 'e', nonce: 'n', ciphertext: 'c' }
    const before = JSON.stringify(w.T.disk.read())
    for (const x of [
      { id: 'T.1', kind: 'entry', body: { id: 'T.1', writer: 'T', n: 1, hash: hashOf(e) } },   // names the receiver itself
      { id: 'X.1', kind: 'entry', body: { id: 'X.1', writer: 'X', n: 1, hash: hashOf(e) } },
      { id: 'L.2', kind: 'entry', body: { id: 'L.1', writer: 'L', n: 1, hash: hashOf(e) } },   // deposited under another id
      { id: 'h' + 'x'.repeat(20), kind: 'bytes', body: e },
      { id: hashOf(e), kind: 'bytes', body: { ...e, more: 1 } },
      { id: 'have:L', kind: 'have', body: { n: 'many', env: 0 } },
      { id: 'have:L', kind: 'have', body: null },
      { id: 'have:L', kind: 'have', body: { n: 1 } },                                          // no place for the envelopes
      { id: 'have:L', kind: 'have', body: { n: 1, env: 2 } },                                  // envelopes beyond the entries
      { id: 'have:L', kind: 'have' },
      { id: 'q', kind: 'what', body: null }, null, 7,
    ] as any[]) w.carrier.post('L', 'T', x)
    // every one of them got there: the run's watching at the carrier threw at none
    expect(w.carrier.inBox('T').length).toBe(13)
    w.T.fetch()
    expect(JSON.stringify(w.T.disk.read())).toBe(before)
    w.T.drop()
    expect(w.carrier.inBox('T')).toEqual([])
    // C-2 lets a device drop what it cannot take at all, and nothing else was dropped: nothing is said of the
    // phone. Of the depositor the run says that two of the things it deposited as envelopes were none
    // and that one of the things it deposited as an entry of its own is not on its disk
    expect((await problems(w)).sort()).toEqual([...Array(2).fill('C-2: L deposited as an envelope something that is none, or under another name'), 'T-6: L deposited as its entry L.2 something that is not on its disk so'])
  }, 60_000)

  test('a word of the sister never lowers what she was said to hold', async () => {
    const w = await world(0x67)
    w.carrier.post('L', 'T', { id: 'have:L', kind: 'have', body: { n: 3, env: 1 } })
    w.T.fetch(); w.T.drop()
    w.carrier.post('L', 'T', { id: 'have:L', kind: 'have', body: { n: 2, env: 2 } })
    w.T.fetch()
    expect(w.T.disk.read().sister).toEqual({ n: 3, env: 2 })
  }, 60_000)

  test('a disk of its own start is empty', () => { expect(stationDisk().read()).toEqual({ jobs: [], log: [], bytes: {}, done: {}, ackOf: {}, sister: { n: 0, env: 0 }, owe: false }) })
})

describe('custody: runs chosen at random', () => {
  let x = 20261213
  const pick = (): number => { x = (x * 1103515245 + 12345) % 2147483648; return x / 2147483648 }
  const of = <T>(list: T[]): T => list[Math.floor(pick() * list.length)]!
  const RUNS = Number(process.env.OWN_DEVICES_RUNS ?? 40)
  const ACTS = ['pick', 'pick', 'release', 'process', 'process', 'process!', 'post', 'post', 'fetch', 'fetch', 'drop', 'resume', 'deliver', 'restart']
  test(`${RUNS} runs of 45 steps with breaks, restarts and losses: every statement holds after every step, and afterwards everything comes to rest`, async () => {
    // what the runs met, so that "every statement holds" is not said of runs in which nothing happened
    const met: Record<string, number> = { 'breaks off': 0, 'box loses': 0, 'holds back': 0, 'duplicate-known': 0, kept: 0, 'picked up by both': 0, 'fetched twice': 0 }
    for (let i = 0; i < RUNS; i++) {
      const w = await world(0x61)
      const offered: string[] = [], steps: string[] = []
      const todo = ['m1', 's1', 'm2', 'x1'], seen = new Set<string>()
      for (let n = 0; n < 45; n++) {
        const r = pick()
        const s = r < 0.1 && todo.length ? `B.offer:${(offered.push(todo[0]!), todo.shift())}`
          : r < 0.14 && offered.length ? `B.offer:${of(offered)}`
            : r < 0.2 ? `lose:${of(['T', 'L'])}`
              : `${of(['T', 'L'])}.${of(ACTS)}`
        steps.push(s)
        const crossed = await step(w, s)
        for (const k of ['breaks off', 'box loses', 'holds back', 'duplicate-known']) if (crossed.some((c) => c.includes(k))) met[k]!++
        // (only what a step `fetch` was handed: `drop` reads the postbox too)
        const fetched = s.endsWith('.fetch') ? crossed.filter((c) => / fetch /.test(c)) : []
        if (fetched.some((c) => seen.has(c))) met['fetched twice']!++
        for (const c of fetched) seen.add(c)
        expect([i, steps.join(' '), await problems(w)]).toEqual([i, steps.join(' '), []])
      }
      await settle(w, async (s, crossed) => { expect([i, steps.join(' '), s, await problems(w)]).toEqual([i, steps.join(' '), s, []]) })
      expect([i, steps.join(' '), await problemsAtRest(w)]).toEqual([i, steps.join(' '), []])
      const L = w.L.disk.read()
      if (Object.values(L.done).some((d) => d.verdict === 'kept')) met.kept!++
      if ([...w.docs.values()].some((d) => new Set(w.picked.filter((p) => p.hash === d.hash).map((p) => p.dev)).size === 2)) met['picked up by both']!++
    }
    if (RUNS >= 40) for (const [k, n] of Object.entries(met)) expect([k, n > 0]).toEqual([k, true])
  }, 600_000)
})
