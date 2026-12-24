// The week of the background probe (src/lab/hintergrund-android/week/): the reading of the two logs, the plan and the
// sender. The logs here are made by hand, entry by entry, as the app and the sender write them.
import { execFile, execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { delays, judgeWeek, linesOf, percentile, reportOf, within, type Entry } from '../src/lab/hintergrund-android/week/judge'
import { planOf } from '../src/lab/hintergrund-android/week/plan'

const MIN = 60_000, T0 = Date.UTC(2026, 11, 28, 10)

/** Two accounts, a sender and an app. Minutes are the mediator's; the device counts from its own start, and its wall
 *  clock (`at`) says something else entirely. */
function world(trial = 'this', first = true) {
  let up0 = 5_000, boot = 1, runs = 0, medStep = 0
  const sent: Entry[] = [], device: Entry[] = [], sec = (ms: number) => Math.floor((T0 + ms + medStep) / 1000)
  const log = (ms: number, x: object) => device.push({ trial, up: up0 + ms, boot, at: 7 - device.length, ...x } as unknown as Entry), send = (x: object) => sent.push({ trial, at: 3 - sent.length, ...x } as unknown as Entry)
  send({ kind: 'up' })
  log(0, { kind: 'system', scene: 'week', run: 'made', system: { android: '16', sdk: 36, flavor: 'f', build: 'b', webview: 'w', emulator: true } })
  for (const account of [0, 1]) log(0, { kind: 'made', scene: 'week', run: 'made', outcome: 'yes', account, did: `${trial}-${account}` })
  log(0, { kind: 'week-start' })
  const w = {
    sent, device, send, sec, week: { trial, begun: T0, hours: 1, accounts: [`${trial}-0`, `${trial}-1`], plan: [] },
    /** From `min` on the device counts from a new start. */
    reboot(min: number) { boot++; up0 = -min * MIN + 1_000 },
    setMediator(ms: number) { medStep += ms },
    store(n: number, account: number, min: number, o: { after?: null } = {}) { send({ kind: 'trying', n, account }); send({ kind: 'stored', n, account, id: `m${n}`, before: sec(min * MIN - 50), after: sec(min * MIN), ...o }) },
    unproven(n: number, account: number) { send({ kind: 'trying', n, account }); send({ kind: 'unproven', n, account }) },
    /** One run. `counts`: account to the number the mediator said; `fresh`: what the notification told of. */
    run(min: number, counts: Record<number, number>, o: { fresh?: Record<number, number>, told?: object, opened?: Record<number, string[]>, end?: boolean, rx?: [number, number], server?: null, took?: number, step?: string, medMs?: number } = {}) {
      const run = `${trial}${runs++}`, t = min * MIN, took = o.took ?? 100, e = (kind: string, x: object, ms: number) => log(t + ms, { kind, scene: 'week', run, ...x })
      e('start', { cause: o.opened ? 'opened' : 'job', env: { zoneMin: 60 }, cost: { rx: o.rx?.[0] ?? 0 } }, 0)
      for (const [a, count] of Object.entries(counts)) e('visit', { account: Number(a), outcome: o.step ? 'open' : 'yes', step: o.step ?? 'done', count, asked: up0 + t + 1000, answered: up0 + t + 1000 + took, ...(o.server === null ? {} : { server: sec(t + 1000 + took / 2 + (Number(a) ? o.medMs ?? 0 : 0)) }), ...(o.opened ? { released: o.opened[Number(a)] ?? [] } : {}) }, 1000 + took)
      if (o.fresh) e('notified', { outcome: 'yes', postedAt: 1, fresh: o.fresh, ...o.told }, 1400 + took)
      if (o.end !== false) { e('cost', { cost: { rx: o.rx?.[1] ?? 10 } }, 1500 + took); e('end', { why: 'all steps made' }, 1500 + took) }
    },
    read: (over: object = {}) => judgeWeek({ week: w.week, sent: { entries: sent, unreadable: 0 }, device: { entries: device, unreadable: 0 }, ...over }),
    outcomes: () => Object.fromEntries(w.read().messages.map((m) => [m.id, m.outcome])),
  }
  // the job looks for the first time as soon as the week has started
  if (first) w.run(0, { 0: 0, 1: 0 })
  return w
}

/** A delay is never given too short, and at most three seconds too long. */
const near = (ms: number) => ({ asymmetricMatch: (x: unknown) => typeof x === 'number' && x >= ms && x <= ms + 3_000, toString: () => `about ${ms}` })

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
    w.store(0, 0, 1); w.store(1, 1, 1.1); w.run(5, { 0: 1, 1: 1 }, { fresh: { 1: 1 } })
    expect(w.outcomes()).toEqual({ m0: 'undetermined', m1: 'told' })
  })
  it('a visit that failed says nothing: the message waits for the next', () => {
    const w = world()
    w.store(0, 0, 1); w.run(5, { 1: 0 }); w.run(20, { 0: 1, 1: 0 }, { fresh: { 0: 1 } })
    expect(w.read().messages[0]).toMatchObject({ outcome: 'told', delayMs: near(19 * MIN + 1500) })
    expect(w.read().jobs).toMatchObject({ runs: 3, whole: 2, part: 1, none: 0 })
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
    w.store(0, 0, 1); w.unproven(1, 0); w.run(5, { 0: 2, 1: 0 }, { fresh: { 0: 2 } })
    expect(w.outcomes()).toEqual({ m0: 'told' })
    expect(w.read().contradictions).toEqual([])
  })
  it('with a deposit without proof, a message stored while the question was under way is not taken for the counted one', () => {
    const w = world()
    w.store(0, 0, 1); w.unproven(1, 0); w.store(2, 0, 5 + 1050 / MIN); w.run(5, { 0: 2, 1: 0 }, { fresh: { 0: 2 } })
    expect(w.outcomes()).toEqual({ m0: 'told', m2: 'waiting' })
  })
  it('a message stored after a visit cannot be among those it counted', () => {
    const w = world()
    w.store(0, 0, 1); w.run(5, { 0: 2, 1: 0 }, { fresh: { 0: 2 } }); w.store(1, 0, 30)
    expect(w.outcomes()).toEqual({ m0: 'undetermined', m1: 'waiting' })
  })
  it('a message stored while the question was under way counts as seen only where the count says so', () => {
    for (const [count, outcome] of [[1, 'waiting'], [2, 'told']] as const) {
      const w = world()
      w.store(0, 0, 1); w.store(1, 0, 5 + 1050 / MIN); w.run(5, { 0: count, 1: 0 }, { fresh: { 0: count } })
      expect(w.outcomes(), `count ${count}`).toEqual({ m0: 'told', m1: outcome })
    }
  })
  it('a delay is never given too short, wherever in its second each thing happened', () => {
    for (const a of [0, 100, 500, 950]) for (const b of [0, 100, 500, 900]) {
      const w = world()
      w.store(0, 0, 1 + a / MIN); w.run(5 + b / MIN, { 0: 1, 1: 0 }, { fresh: { 0: 1 } })
      expect(w.read().messages[0]!.delayMs, `${a} ${b}`).toEqual(near(4 * MIN + 1500 + b - a))
    }
  })
  it('a slow question may have counted long before the second it names', () => {
    const w = world()
    w.store(0, 0, 5 + 3 / 60); w.run(5, { 0: 0, 1: 0 }, { took: 8_000 }); w.run(20, { 0: 1, 1: 0 }, { fresh: { 0: 1 } })
    expect(w.read().contradictions).toEqual([])
    expect(w.outcomes()).toEqual({ m0: 'told' })
  })
  it('an attempt the sender never answered for may be among those counted', () => {
    const w = world()
    w.store(0, 0, 1); w.send({ kind: 'trying', n: 1, account: 0 }); w.run(5, { 0: 2, 1: 0 }, { fresh: { 0: 2 } })
    expect(w.outcomes()).toEqual({ m0: 'told' })
    expect(w.read()).toMatchObject({ contradictions: [], sender: { unproven: 1 } })
  })
  it('an attempt without proof excuses no count from before it', () => {
    const w = world()
    w.store(0, 0, 1); w.run(5, { 0: 2, 1: 0 }, { fresh: { 0: 2 } }); w.store(1, 1, 10); w.unproven(2, 0)
    expect(w.read().contradictions).toHaveLength(1)
  })
  it('where the end of a deposit is not known, a visit after it need not have counted it', () => {
    const w = world()
    w.store(0, 0, 1, { after: null }); w.run(5, { 0: 0, 1: 0 }); w.run(20, { 0: 1, 1: 0 }, { fresh: { 0: 1 } })
    expect(w.read()).toMatchObject({ contradictions: [], messages: [{ outcome: 'told', delayMs: near(19 * MIN + 1500) }] })
  })
  it('a visit in which the mediator named no time leaves open what it counted', () => {
    const w = world()
    w.store(0, 0, 1); w.run(5, { 0: 1, 1: 0 }, { fresh: { 0: 1 }, server: null }); w.run(20, { 0: 1, 1: 0 }, { end: false }); w.store(1, 0, 25); w.run(35, { 0: 2, 1: 0 }, { fresh: { 0: 2 } })
    expect(w.outcomes()).toEqual({ m0: 'undetermined', m1: 'told' })
  })
  it('across a restart of the device no delay is claimed, and after the first look since then it is again', () => {
    const w = world()
    w.store(0, 0, 5); w.reboot(8); w.run(10, { 0: 1, 1: 0 }, { fresh: { 0: 1 } }); w.store(1, 1, 12); w.run(20, { 0: 1, 1: 1 }, { fresh: { 1: 1 } })
    expect(w.read()).toMatchObject({ jumps: 0, boots: 2, messages: [{ outcome: 'undetermined', why: expect.stringContaining('since the device started') }, { outcome: 'told', delayMs: near(8 * MIN + 1500) }] })
    expect(w.read().messages[0]).not.toHaveProperty('delayMs')
    expect(w.read().jobs.gaps).toEqual([{ ms: 10 * MIN, night: false }])
    expect(w.read().coveredMs, 'the time across the restart is not counted').toBe(10 * MIN + 2 * 1600)
  })
  it('a look in the very second of the deposit is no look before it', () => {
    const w = world()
    w.store(0, 0, 1); w.reboot(2); w.setMediator(-122_000); w.run(3, { 0: 1 }, { fresh: { 0: 1 } })
    expect(w.read().messages).toMatchObject([{ outcome: 'undetermined' }])
  })
  it("where the mediator's clock was set, neither outcome nor delay is given", () => {
    for (const ms of [90_000, -90_000, 3_600_000]) {
      const w = world()
      w.store(0, 0, 1.1); w.setMediator(ms); w.run(2, { 0: 1, 1: 0 }, { fresh: { 0: 1 } })
      expect(w.read().jumps, String(ms)).toBeGreaterThan(0)
      expect(w.read()).toMatchObject({ messages: [{ outcome: 'undetermined' }] })
      expect(w.read().messages[0]).not.toHaveProperty('delayMs')
      expect(reportOf(w.read())).not.toContain('until told')
    }
    const w = world()
    w.store(0, 0, 1); w.setMediator(-90_000); w.store(1, 0, 2)
    expect(w.read().jumps).toBe(1)
    const back = world()
    back.setMediator(-3_600_000); back.reboot(8); back.run(10, { 0: 0, 1: 0 })
    expect(back.read().jumps, 'set back while the device restarted').toBe(1)
  })
  it('each answer counts for that, also of the second account in one look, and one hidden behind a slow answer', () => {
    const w = world()
    w.store(0, 1, 1); w.run(2, { 0: 0, 1: 1 }, { fresh: { 1: 1 }, medMs: 3_600_000 })
    expect(w.read()).toMatchObject({ jumps: 1, messages: [{ outcome: 'undetermined' }] })
    const slow = world()
    slow.run(1, { 0: 0, 1: 0 }, { took: 9_000 }); slow.setMediator(4_000); slow.run(2, { 0: 0, 1: 0 }, { took: 9_000 }); slow.run(3, { 0: 0, 1: 0 })
    expect(slow.read().jumps).toBeGreaterThan(0)
  })
  it('a visit that broke off while it released messages leaves open what became of the others', () => {
    for (const cut of ['release', 'no entry'] as const) {
      const w = world(), n = 101
      for (let i = 0; i < n; i++) w.store(i, 0, 1 + i / 100)
      w.run(5, cut === 'release' ? { 0: n, 1: 0 } : { 1: 0 }, { opened: { 0: Array.from({ length: 100 }, (_, i) => `m${i}`) }, step: cut === 'release' ? 'release' : undefined })
      w.store(n, 0, 30); w.store(n + 1, 1, 31)
      const of = w.outcomes(), all = Object.values(of)
      expect(all.filter((x) => x === 'opened')).toHaveLength(cut === 'release' ? 100 : 0)
      expect(all.filter((x) => x === 'undetermined')).toHaveLength(cut === 'release' ? 1 : 101)
      // what was stored later is not touched by that
      expect([of[`m${n}`], of[`m${n + 1}`]]).toEqual(['waiting', 'waiting'])
      w.run(40, { 0: 1, 1: 1 }, { fresh: { 0: 1, 1: 1 } })
      expect(w.outcomes()).toMatchObject({ m100: 'undetermined', [`m${n}`]: 'told', [`m${n + 1}`]: 'told' })
      expect(w.read().contradictions).toEqual([])
    }
  })
  it('a visit that failed before it released anything took nothing', () => {
    const w = world()
    w.store(0, 0, 1); w.run(5, { 0: 1, 1: 0 }, { opened: {}, step: 'fetch' })
    expect(w.outcomes()).toEqual({ m0: 'waiting' })
  })
  it('says how much shorter a delay can have been, from the answers themselves', () => {
    const w = world()
    w.store(0, 0, 1); w.run(5, { 0: 1, 1: 0 }, { fresh: { 0: 1 }, took: 8_000 })
    expect(w.read().widthMs).toBe(11_000)   // the question 8 s and a second, the deposit two
    expect(reportOf(w.read())).toContain('up to 11.0 s below')
  })
  it('two clocks that drift apart as clocks do are not taken for one that was set', () => {
    const w = world()
    for (let i = 0; i < 100; i++) { w.run(i * 1000, { 0: 0, 1: 0 }); w.setMediator(3000) }   // 50 ppm
    expect(w.read().jumps).toBe(0)
  })
  it('two weeks one after the other: each is read with its own folder, and with no other', () => {
    const a = world('a'), b = world('b')
    a.store(0, 0, 1); a.run(5, { 0: 1, 1: 0 }, { fresh: { 0: 1 } }); b.store(0, 0, 1); b.run(9, { 0: 1, 1: 0 }, { fresh: { 0: 1 } })
    const device = { entries: [...a.device, ...b.device], unreadable: 0 }
    expect(a.read({ device }).messages[0]).toMatchObject({ outcome: 'told', delayMs: near(4 * MIN + 1500) })
    expect(b.read({ device }).messages[0]).toMatchObject({ outcome: 'told', delayMs: near(8 * MIN + 1500) })
    expect(b.read({ device }).jobs.runs).toBe(2)
    expect(() => a.read({ device: { entries: b.device, unreadable: 0 } })).toThrow('not of this week')
    expect(() => a.read({ sent: { entries: b.sent, unreadable: 0 } })).toThrow('not of this week')
    expect(() => a.read({ week: { ...a.week, accounts: b.week.accounts } })).toThrow('account 0')
    expect(() => a.read({ week: { ...a.week, trial: undefined } })).toThrow('not of this week')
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
    w.run(15, { 0: 0, 1: 0 }); w.run(12 * 60 + 15, { 0: 0, 1: 0 })   // 23:15 on the device
    expect(w.read().jobs.gaps).toEqual([{ ms: expect.closeTo(15 * MIN, -4), night: false }, { ms: expect.closeTo(720 * MIN, -4), night: true }])
  })
  it('a week in which the job never started is a result, one without a start is none', () => {
    const w = world('this', false)
    w.store(0, 0, 1)
    expect(w.read()).toMatchObject({ jobs: { runs: 0 }, messages: [{ outcome: 'waiting' }] })
    expect(reportOf(w.read())).toContain('Looks by the job: 0')
    expect(() => w.read({ device: { entries: w.device.filter((e) => e.kind !== 'week-start'), unreadable: 0 } })).toThrow('not of this week')
  })
  it('bytes are counted over the whole time, without the step in which a counter was set back', () => {
    const w = world('this', false)
    w.run(1, { 0: 0, 1: 0 }, { rx: [100, 400] }); w.run(16, { 0: 0, 1: 0 }, { rx: [900, 50] })
    expect(w.read().cost.rx).toEqual({ sum: 800, back: 1, known: true })
    expect(reportOf(w.read())).toContain('received 0.4 kB')
  })
  it('reads the largest week there can be: 300 accounts, seven days', () => {
    const w = world('this', false), accounts = Array.from({ length: 300 }, (_, i) => `this-${i}`), none = Object.fromEntries(accounts.map((_, i) => [i, 0]))
    for (let i = 2; i < 300; i++) w.device.push({ ...w.device[1]!, account: i, did: accounts[i] })
    for (let i = 0; i < 672; i++) { if (i === 336) w.reboot(i * 15 - 5); w.run(i * 15, none); if (i % 8 === 0) w.store(i, i % 300, i * 15 + 1) }
    const r = w.read({ week: { ...w.week, accounts } })
    expect(r).toMatchObject({ jumps: 0, boots: 2, jobs: { runs: 672, whole: 672 } })
    expect(r.messages).toHaveLength(84)
  }, 20_000)
  it('an unreadable line is counted, one cut off at the end is not', () => {
    expect(linesOf('{"kind":"a"}\n{"ki\n{"kind":"b"}\n')).toEqual({ entries: [{ kind: 'a' }, { kind: 'b' }], unreadable: 1 })
    expect(linesOf('{"ki\n{"ki').unreadable).toBe(1)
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
    const ok = { from: T0, hours: 1, meanMin: 10, accounts: 1, random: Math.random }
    for (const bad of [{ meanMin: 0 }, { meanMin: 1e-9 }, { meanMin: NaN }, { meanMin: Infinity }, { hours: 0 }, { hours: NaN }, { hours: Infinity }, { hours: 1e6, meanMin: 1e6 }, { accounts: 0 }, { accounts: 1.5 }, { accounts: 301 }, { accounts: NaN }]) expect(() => planOf({ ...ok, ...bad }), JSON.stringify(bad)).toThrow()
    // gaps that round to nothing still come to an end
    expect(planOf({ ...ok, hours: 1e-5, meanMin: 1e-6 }).length).toBeLessThan(40)
  })

  /** A sender that is started for a folder; no mediator has this DID, so what is due cannot be proven stored. */
  const sender = (due: number[], before = '') => {
    const dir = mkdtempSync(join(tmpdir(), 'week-')), script = fileURLToPath(new URL('../src/lab/hintergrund-android/week/send.mjs', import.meta.url)), file = join(dir, 'sent.jsonl')
    writeFileSync(join(dir, 'week.json'), JSON.stringify({ trial: 't', mediatorDid: 'did:peer:2.x', senderBase: 'http://127.0.0.1:1', accounts: ['did:key:x'], plan: due.map((ms, n) => ({ n, at: Date.now() + ms, account: 0 })) }))
    if (before) writeFileSync(file, before)
    return { dir, file, script, lines: () => linesOf(readFileSync(file, 'utf8')), run: () => { execFileSync(process.execPath, [script, dir], { timeout: 20_000, stdio: 'pipe' }); return linesOf(readFileSync(file, 'utf8')).entries.map((e) => [e.kind, e.n]) }, done: () => rmSync(dir, { recursive: true, force: true }) }
  }
  const T = 5_000   // later than the process needs to start
  it('sends nothing late, writes an attempt before it is made, says what it could not prove, and sends nothing twice', () => {
    const s = sender([-120_000, T])
    try {
      expect(s.run()).toEqual([['up', undefined], ['missed', 0], ['trying', 1], ['unproven', 1], ['through', undefined]])
      expect(s.lines().entries.every((e) => e.trial === 't')).toBe(true)
      expect(s.run().slice(5)).toEqual([['up', undefined], ['through', undefined]])
    } finally { s.done() }
  }, 40_000)
  it('what came due while no sender ran is missed, however short that was', () => {
    const s = sender([-10])
    try { expect(s.run()).toEqual([['up', undefined], ['missed', 0], ['through', undefined]]) } finally { s.done() }
  }, 40_000)
  it('an attempt that was cut off is not made again, and a line cut off spoils no other', () => {
    const s = sender([T, T], '{"kind":"up","trial":"t"}\n{"kind":"trying","n":0,"account":0,"trial":"t"}\n{"kind":"stored","n":0,"id"')
    try {
      expect(s.run()).toEqual([['up', undefined], ['trying', 0], ['up', undefined], ['unproven', 0], ['trying', 1], ['unproven', 1], ['through', undefined]])
      expect(s.lines().unreadable).toBe(1)
    } finally { s.done() }
  }, 40_000)
  it('two senders started at once send once between them, also after one that was killed', async () => {
    const s = sender([T], '{"kind":"up","trial":"t"}\n')
    try {
      writeFileSync(join(s.dir, 'send.lock'), '')   // the file of a sender that is gone holds nobody back
      const go = () => new Promise<number>((r) => { execFile(process.execPath, [s.script, s.dir], (e) => r(e ? Number(e.code) : 0)) })
      expect((await Promise.all([go(), go(), go()])).sort()).toEqual([0, 2, 2])
      expect(s.lines().entries.map((e) => e.kind)).toEqual(['up', 'up', 'trying', 'unproven', 'through'])
    } finally { s.done() }
  }, 40_000)
  it('no sender for the log of another week, nor for one that was not started', () => {
    const s = sender([-10], '{"kind":"up","trial":"other"}\n')
    try {
      expect(() => s.run()).toThrow(/of another week/)
      writeFileSync(join(s.dir, 'week.json'), '{"trial":"t"}')
      expect(() => s.run()).toThrow(/no week that was started/)
    } finally { s.done() }
  }, 40_000)
})
