// The week of the background probe (src/lab/hintergrund-android/week/): the reading of the two logs, the plan and the
// sender. The logs here are made by hand, entry by entry, as the app and the sender write them.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { delays, judgeWeek, linesOf, percentile, reportOf, within, type Entry } from '../src/lab/hintergrund-android/week/judge'
import { planOf } from '../src/lab/hintergrund-android/week/plan'

const MIN = 60_000, T0 = Date.UTC(2026, 11, 28, 10), at = (min: number) => T0 + min * MIN

/** Two accounts, a sender and an app whose clock is `off` ms ahead of the sender's. */
function world(off = 0) {
  const sent: Entry[] = [{ kind: 'up', at: T0 }], device: Entry[] = [{ kind: 'system', scene: 'week', at: T0 + off, system: { android: '16', sdk: 36, flavor: 'f', build: 'b', webview: 'w', emulator: true } }, { kind: 'week-start', at: T0 + off }]
  let runs = 0
  const w = {
    sent, device,
    store(n: number, account: number, min: number) { sent.push({ kind: 'stored', n, account, id: `m${n}`, from: at(min) - 50, to: at(min) }) },
    /** One run. `counts`: account to the number the mediator said; `fresh`: what the notification told of. */
    run(min: number, counts: Record<number, number>, o: { fresh?: Record<number, number>, told?: object, opened?: Record<number, string[]>, end?: boolean, boot?: number, rx?: [number, number], step?: number } = {}) {
      const run = `r${runs++}`, clock = off + (o.step ?? 0), t = at(min) + clock, e = (kind: string, x: object, ms: number) => device.push({ kind, scene: 'week', run, at: t + ms, up: min * MIN + ms, ...x })
      e('start', { cause: o.opened ? 'opened' : 'job', env: { zoneMin: 60, boot: o.boot ?? 1 }, cost: { rx: o.rx?.[0] ?? 0 } }, 0)
      for (const [a, count] of Object.entries(counts)) e('visit', { account: Number(a), outcome: 'yes', step: 'done', count, asked: t + 1000, answered: t + 1100, server: Math.floor((t + 1050 - clock) / 1000), ...(o.opened ? { released: o.opened[Number(a)] ?? [] } : {}) }, 1100)
      if (o.fresh) e('notified', { outcome: 'yes', postedAt: t + 1500, fresh: o.fresh, ...o.told }, 1500)
      if (o.end !== false) { e('cost', { cost: { rx: o.rx?.[1] ?? 10 } }, 1600); e('end', { why: 'all steps made' }, 1600) }
    },
    read: (over: object = {}) => judgeWeek({ week: { begun: T0, hours: 1, accounts: ['a', 'b'], plan: [] }, sent: { entries: sent, unreadable: 0 }, device: { entries: device, unreadable: 0 }, ...over }),
    outcomes: () => Object.fromEntries(w.read().messages.map((m) => [m.id, m.outcome])),
  }
  return w
}

/** A delay is right to half a second, the grain of the mediator's clock. */
const near = (ms: number) => ({ asymmetricMatch: (x: unknown) => typeof x === 'number' && Math.abs(x - ms) <= 500, toString: () => `about ${ms}` })

describe('background week: what became of each message', () => {
  it('told in the background, opened first, still waiting', () => {
    const w = world()
    w.store(0, 0, 1); w.run(10, { 0: 1, 1: 0 }, { fresh: { 0: 1 } })
    w.store(1, 1, 12); w.run(13, { 0: 1, 1: 1 }, { opened: { 0: ['m0'], 1: ['m1'] } })
    w.run(20, { 0: 0, 1: 0 }); w.store(2, 0, 30)
    expect(w.outcomes()).toEqual({ m0: 'told', m1: 'opened', m2: 'waiting' })
    expect(w.read().messages[0]!.delayMs).toEqual(near(9 * MIN + 1500))
    expect(w.read().contradictions).toEqual([])
  })
  it('only the first notification counts, and a message told of before is not told again by a later one', () => {
    const w = world()
    w.store(0, 0, 1); w.run(5, { 0: 1, 1: 0 }, { fresh: { 0: 1 } }); w.store(1, 0, 6); w.run(20, { 0: 2, 1: 0 }, { fresh: { 0: 2 } })
    expect(w.read().messages.map((m) => m.delayMs)).toEqual([near(4 * MIN + 1500), near(14 * MIN + 1500)])
  })
  it('a notification about another account tells nothing about this one', () => {
    const w = world()
    w.store(0, 0, 1); w.store(1, 1, 1); w.run(5, { 0: 1, 1: 1 }, { fresh: { 1: 1 } })
    expect(w.outcomes()).toEqual({ m0: 'undetermined', m1: 'told' })
  })
  it('a visit that failed says nothing: the message waits for the next', () => {
    const w = world()
    w.store(0, 0, 1); w.run(5, { 1: 0 }); w.run(20, { 0: 1, 1: 0 }, { fresh: { 0: 1 } })
    expect(w.read().messages[0]).toMatchObject({ outcome: 'told', delayMs: near(19 * MIN + 1500) })
    expect(w.read().jobs).toMatchObject({ runs: 2, whole: 1, part: 1, none: 0 })
  })
  it('a notification the system refused is none, and the message still waits', () => {
    const w = world()
    w.store(0, 0, 1); w.run(5, { 0: 1, 1: 0 }, { fresh: { 0: 1 }, told: { outcome: 'no', why: 'notifications are not allowed' } })
    expect(w.read().messages[0]).toMatchObject({ outcome: 'waiting', why: 'seen, not told: notifications are not allowed' })
  })
  it('a run that ended before it could tell leaves it to the next one', () => {
    const w = world()
    w.store(0, 0, 1); w.run(5, { 0: 1, 1: 0 }, { end: false }); w.run(20, { 0: 1, 1: 0 }, { fresh: { 0: 1 } })
    expect(w.read().messages[0]).toMatchObject({ outcome: 'told', delayMs: near(19 * MIN + 1500) })
    expect(w.read().jobs.unended).toBe(1)
  })
  it('a count that does not fit the deposits proves nothing, too low or too high', () => {
    for (const count of [0, 2]) {
      const w = world()
      w.store(0, 0, 1); w.run(5, { 0: count, 1: 0 }, count ? { fresh: { 0: count } } : {})
      expect(w.outcomes(), `count ${count}`).toEqual({ m0: 'undetermined' })
      expect(w.read().contradictions).toHaveLength(1)
    }
  })
  it('a deposit without proof may be among those counted, and then only the sure ones are told', () => {
    const w = world()
    w.store(0, 0, 1); w.sent.push({ kind: 'unproven', n: 1, account: 0, from: at(2), to: at(2) }); w.run(5, { 0: 2, 1: 0 }, { fresh: { 0: 2 } })
    expect(w.outcomes()).toEqual({ m0: 'told' })
    expect(w.read().contradictions).toEqual([])
  })
  it('with a deposit without proof, a message stored while the question was under way is not taken for the counted one', () => {
    const w = world()
    w.store(0, 0, 1); w.sent.push({ kind: 'unproven', n: 1, account: 0, from: at(2), to: at(2) }, { kind: 'stored', n: 2, account: 0, id: 'm2', from: at(5) + 1000, to: at(5) + 1050 }); w.run(5, { 0: 2, 1: 0 }, { fresh: { 0: 2 } })
    expect(w.outcomes()).toEqual({ m0: 'told', m2: 'waiting' })
  })
  it('a message stored after a visit cannot be among those it counted', () => {
    const w = world()
    w.store(0, 0, 1); w.run(5, { 0: 2, 1: 0 }, { fresh: { 0: 2 } }); w.store(1, 0, 30)
    expect(w.outcomes()).toEqual({ m0: 'undetermined', m1: 'waiting' })
  })
  it('where the clock of the device was set in between, nothing is a contradiction that this explains', () => {
    const w = world()
    w.run(1, { 0: 0, 1: 0 }); w.run(2, { 0: 0, 1: 0 }); w.store(0, 0, 5.1); w.run(5, { 0: 0, 1: 0 }, { step: 20_000 }); w.run(20, { 0: 1, 1: 0 }, { fresh: { 0: 1 } })
    expect(w.read().contradictions).toEqual([])
    expect(w.outcomes()).toEqual({ m0: 'told' })
  })
  it('a message stored while the question was under way counts as seen only where the count says so', () => {
    for (const [count, outcome] of [[1, 'waiting'], [2, 'told']] as const) {
      const w = world()
      w.store(0, 0, 1); w.sent.push({ kind: 'stored', n: 1, account: 0, id: 'm1', from: at(5) + 1000, to: at(5) + 1050 }); w.run(5, { 0: count, 1: 0 }, { fresh: { 0: count } })
      expect(w.outcomes(), `count ${count}`).toEqual({ m0: 'told', m1: outcome })
    }
  })
  it('the clocks are set against each other by what the mediator said', () => {
    for (const off of [90_000, -90_000]) {
      const w = world(off)
      w.store(0, 0, 1); w.run(5, { 0: 1, 1: 0 }, { fresh: { 0: 1 } }); w.run(9, { 0: 1, 1: 0 })
      expect(Math.abs(w.read().clock.offsetMs - off)).toBeLessThanOrEqual(500)
      expect(Math.abs(w.read().messages[0]!.delayMs! - (4 * MIN + 1500))).toBeLessThanOrEqual(500)
      expect(w.read().contradictions).toEqual([])
    }
  })
  it('what was before this week does not belong to it', () => {
    const w = world(), old = world()
    old.store(0, 0, 1); old.run(5, { 0: 1, 1: 0 }, { fresh: { 0: 1 } })
    expect(w.read({ device: { entries: [...old.device, ...w.device], unreadable: 0 } }).jobs.runs).toBe(0)
  })
})

describe('background week: the figures', () => {
  it('a message that was not told stays in the denominator, and an undetermined one does not', () => {
    const w = world()
    w.store(0, 0, 1); w.run(10, { 0: 1, 1: 0 }, { fresh: { 0: 1 } }); w.store(1, 1, 40)
    const { messages } = w.read()
    expect(within(messages).map((x) => x.told)).toEqual([0, 1, 1, 1, 1])
    expect(percentile(delays(messages), 0.5)).toEqual(near(9 * MIN + 1500))
    expect(percentile(delays(messages), 0.95)).toBe(Infinity)
    expect(reportOf(w.read())).toContain('95th percentile not reached; within 5 min 0/2, 15 min 1/2')
    expect(delays([{ ...messages[0]!, outcome: 'undetermined' }])).toEqual([])
  })
  it('gaps between looks go to day and night by the hour on the device', () => {
    const w = world()
    w.run(0, { 0: 0, 1: 0 }); w.run(15, { 0: 0, 1: 0 }); w.run(12 * 60 + 15, { 0: 0, 1: 0 })   // 23:15 on the device
    expect(w.read().jobs.gaps).toEqual([{ ms: 15 * MIN, night: false }, { ms: 720 * MIN, night: true }])
  })
  it('a week in which the job never started is a result, one without a start is none', () => {
    const w = world()
    w.store(0, 0, 1)
    expect(w.read()).toMatchObject({ started: true, jobs: { runs: 0 }, messages: [{ outcome: 'waiting' }] })
    expect(reportOf(w.read())).toContain('Looks by the job: 0')
    expect(reportOf(w.read({ device: { entries: [], unreadable: 0 } }))).toContain('nothing can be said about it')
  })
  it('bytes are counted over the whole time, without the step in which a counter was set back', () => {
    const w = world()
    w.run(1, { 0: 0, 1: 0 }, { rx: [100, 400] }); w.run(16, { 0: 0, 1: 0 }, { rx: [900, 50] })
    expect(w.read().cost.rx).toEqual({ sum: 800, back: 1, known: true })
    expect(reportOf(w.read())).toContain('received 0.4 kB')
  })
  it('an unreadable line is counted, one cut off at the end is not', () => {
    expect(linesOf('{"kind":"a"}\n{"ki\n{"kind":"b"}\n')).toEqual({ entries: [{ kind: 'a' }, { kind: 'b' }], unreadable: 1 })
    expect(linesOf('{"kind":"a"}\n{"ki')).toEqual({ entries: [{ kind: 'a' }], unreadable: 0 })
    const w = world()
    expect(reportOf(w.read({ device: { entries: w.device, unreadable: 2 } }))).toContain('NOT WHOLE: 2 lines of the app')
  })
})

describe('background week: the plan and the sender', () => {
  it('draws messages for the whole time and every account', () => {
    let x = 1
    const p = planOf({ from: T0, hours: 168, meanMin: 120, accounts: 10, random: () => (x = (x * 48271) % 2147483647) / 2147483647 })
    expect(p.length).toBeGreaterThan(55); expect(p.length).toBeLessThan(115)
    expect(new Set(p.map((m) => m.account)).size).toBe(10)
    expect(p.every((m, i) => m.n === i && m.at >= (p[i - 1]?.at ?? T0) && m.at < T0 + 168 * 60 * MIN)).toBe(true)
    expect(() => planOf({ from: T0, hours: 1, meanMin: 0, accounts: 1, random: Math.random })).toThrow()
  })
  it('sends nothing late, says what it could not prove, and sends nothing twice', () => {
    const dir = mkdtempSync(join(tmpdir(), 'week-')), send = fileURLToPath(new URL('../src/lab/hintergrund-android/week/send.mjs', import.meta.url))
    try {
      const now = Date.now()
      // no mediator has this DID: what is due now cannot be proven stored
      writeFileSync(join(dir, 'week.json'), JSON.stringify({ mediatorDid: 'did:peer:2.x', senderBase: 'http://127.0.0.1:1', accounts: ['did:key:x'], plan: [{ n: 0, at: now - 120_000, account: 0 }, { n: 1, at: now, account: 0 }] }))
      const run = () => { execFileSync(process.execPath, [send, dir], { timeout: 20_000 }); return linesOf(readFileSync(join(dir, 'sent.jsonl'), 'utf8')).entries.map((e) => [e.kind, e.n]) }
      expect(run()).toEqual([['up', undefined], ['missed', 0], ['unproven', 1], ['through', undefined]])
      expect(run().slice(4)).toEqual([['up', undefined], ['through', undefined]])
    } finally { rmSync(dir, { recursive: true, force: true }) }
  }, 30_000)
})
