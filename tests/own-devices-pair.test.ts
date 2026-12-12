// own-devices, the pairing: the recorded traces are what the rule gives, and
// the hand-over of own-devices/pairing.ts with the published library behind
// it shows the same after every step, and the same crossing every border.
// Then the faults the run has to see, and the parts beside the run.
import { readdirSync, readFileSync } from 'node:fs'
import { isDeepStrictEqual } from 'node:util'
import { createHolder, seedKeys } from 'rltp-own-devices'
import { InMemoryStore } from 'rltp-own-devices/testing'
import { describe, expect, test } from 'vitest'
import { build, type Trace } from '../src/lab/own-devices/pair-traces'
import { runAgainstLibrary } from '../src/lab/own-devices/pair-run'
import { LOCKED, LONGEST, parse, run, seen, take, start } from '../src/lab/own-devices/pair-rule'
import { Device } from '../src/lab/own-devices/device'
import { CLOSED, OPEN, following, sorted } from '../src/lab/own-devices/follow'
import { at, met, mk, ok, tick, type Person } from '../src/lab/own-devices/fixture'
import { CASES } from './own-devices-pair-faults'

/* eslint-disable @typescript-eslint/no-explicit-any */
const dir = new URL('../src/lab/own-devices/traces-pair/', import.meta.url)
const stored: Trace[] = readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(new URL(f, dir), 'utf8')))
/** Compares step by step, and names the first step that differs. */
function same (steps: string[], got: unknown[], want: unknown[]): void {
  expect(got.length).toBe(want.length)
  for (let i = 0; i < steps.length; i++) expect({ step: `${i + 1} ${steps[i]}`, shows: got[i] }).toEqual({ step: `${i + 1} ${steps[i]}`, shows: want[i] })
}
const wanted = (t: Trace): Array<{ outcome: string, calls: string[], after: unknown }> => t.steps.map((s) => ({ outcome: s.outcome, calls: s.calls, after: s.after }))

describe('own-devices pairing: the traces', () => {
  test('the stored traces are the rule\'s', () => {
    expect(stored.map((t) => t.name).sort()).toEqual(build().map((t) => t.name).sort())
    for (const t of build()) {
      const kept = stored.find((s) => s.name === t.name)!
      expect([t.name, kept.shows]).toEqual([t.name, t.shows])
      same(t.steps.map((s) => s.step), kept.steps, t.steps)
    }
  })
  for (const t of stored) {
    test(`the hand-over and the library follow: ${t.name}`, async () => {
      const steps = t.steps.map((s) => s.step)
      same(steps, await runAgainstLibrary(steps), wanted(t))
    }, 60_000)
  }
})

describe('own-devices pairing: what the traces say', () => {
  const of = (name: string): Trace => stored.find((t) => t.name === name)!
  const after = (t: Trace, step: string, nth = 1): Trace['steps'][number] => t.steps.filter((s) => s.step === step)[nth - 1]!
  test('the paired device shows what the phone shows, answers and logs in under the phone\'s identifier: one account', () => {
    const t = of('paired-answers-and-logs-in'), begun = after(t, 'L.start').after, end = t.steps[t.steps.length - 1]!.after
    expect(begun.L.device).toEqual(begun.T.device)
    expect([begun.L.device!.lines, begun.L.device!.mark, begun.L.device!.ident]).toEqual([['m1'], 'm1', 'k1'])
    expect([end.B.heard, end.S, end.L.device, end.B.delivered]).toEqual([['L'], { accounts: ['k1'], sessions: { T: 'k1', L: 'k1' } }, end.T.device, ['m1', 'm2']])
  })
  test('before the yes the new device is none: every waking and every start gives nothing: before the code, bound, with the package taken, after a restart, after the code ran out, after the no; and it refuses what is the person\'s', () => {
    const t = of('nothing-before-the-yes'), i = t.steps.findIndex((s) => s.step === 'L.confirm')
    const before = t.steps.slice(0, i)
    expect(before.filter((s) => s.step === 'L.wake').map((s) => [s.outcome, s.calls])).toEqual(Array(6).fill(['nothing', []]))
    expect(before.filter((s) => s.step === 'L.start').map((s) => s.outcome)).toEqual(Array(5).fill('nothing'))
    expect(before.filter((s) => s.step === 'L.accept:m1').map((s) => s.outcome)).toEqual(['refused', 'refused'])
    expect(before.every((s) => s.after.L.device === null && s.after.L.active === null)).toBe(true)
    expect(t.steps.slice(i).map((s) => s.outcome)).toEqual(['confirmed', 'started', 'awake', 'duplicate-known'])
  })
  test('the following device: what its copy of the state would send is held back, and every closed entry answers locked', () => {
    const t = of('following-device')
    expect(after(t, 'L.wake').calls).toEqual(['L holds back anchor-mapping/0.3'])
    expect(after(t, 'T.wake').calls).toEqual(['T gives the carrier anchor-mapping/0.3'])
    // and it is held back again whenever the holder's next attempt is due: not at 29 seconds, at 30; not at 89, at 90; one second before seven days, and then no more
    expect(t.steps.filter((s) => s.step === 'L.wake').map((s) => s.calls.length)).toEqual([1, 0, 0, 1, 0, 1, 1, 0])
    expect(t.steps.filter((s) => s.step === 'T.wake').map((s) => s.calls.length)).toEqual([1, 0, 0, 0])
    expect(t.steps.filter((s) => s.step.startsWith('L.locked:')).map((s) => [s.step.slice(9), s.outcome, s.calls])).toEqual(LOCKED.map((c) => [c, 'locked', []]))
    // nothing the rule names goes from the laptop to the carrier in this run
    expect(t.steps.flatMap((s) => s.calls).filter((c) => c.startsWith('L gives') || c.startsWith('L acknowledges'))).toEqual([])
  })
  test('seven days after it was first offered a document held back is offered no more, by the rule and by the run: from one state, a waking one second before is offered and held back, a waking on the second is not', async () => {
    // (the last attempt before was at 90 seconds: without the end, the next would be due long before either waking)
    const upTo = [...of('following-device').steps.map((s) => s.step).slice(0, 15), 'time:30', 'L.wake', 'time:60', 'L.wake']
    for (const [last, calls] of [['time:604709', ['L holds back anchor-mapping/0.3']], ['time:604710', []]] as const) {
      const steps = [...upTo, last, 'L.wake'], rule = run(steps).slice(1), got = await runAgainstLibrary(steps)
      same(steps, got, rule.map((r) => ({ outcome: r.outcome, calls: r.calls, after: seen(r.state) })))
      expect([last, got.slice(-5).map((g) => g.calls)]).toEqual([last, [['L holds back anchor-mapping/0.3'], [], ['L holds back anchor-mapping/0.3'], [], calls]])
    }
  }, 60_000)
  test('a stranger heard first: the person\'s phone shows no value and nothing leaves it; a stranger heard second goes no further', () => {
    const first = of('stranger-first')
    expect(['T.bound:c1', 'T.release:c1', 'T.admit:c1', 'T.pack:c1', 'T.send:c1'].map((s) => after(first, s).outcome)).toEqual(['another-phone', 'not-bound', 'not-released', 'not-admitted', 'not-packed'])
    expect([after(first, 'T.send:c1').after.T, after(first, 'L.take:E.c1').after.L]).toMatchObject([{ shows: { c1: 'scanned' }, values: [] }, { asks: { as: 'Eve', of: 'E' }, value: 'E.c1', active: null, device: null }])
    expect(after(first, 'L.decline').after.L).toEqual({ runs: true, code: null, value: null, asks: null, active: null, imports: 0, device: null })
    const second = of('stranger-second')
    expect(['E.bound:c1', 'E.release:c1', 'E.admit:c1', 'E.pack:c1', 'E.send:c1', 'E.learn'].map((s) => after(second, s).outcome)).toEqual(['another-phone', 'not-bound', 'not-released', 'not-admitted', 'not-packed', 'refused'])
  })
  test('the code ends by the clock of the device that shows it: a phone that is behind reads it for thirteen seconds longer, and gets no answer', () => {
    const t = of('the-code-runs-out')
    expect([after(t, 'T.scan:c1').outcome, after(t, 'L.hear:T.c1').outcome, after(t, 'E.scan:c1').outcome, after(t, 'T.send:c2').outcome, after(t, 'L.take:T.c3').outcome, after(t, 'L.take:T.c3', 2).outcome]).toEqual(['read', 'expired', 'expired', 'not-sent', 'expired', 'expired'])
  })
  test('each device decides on its own end to the second, with messages in between: the new device at 119 and 120, the phone at 132 and 133', () => {
    const t = of('on-the-end')
    expect([after(t, 'L.hear:T.c1').outcome, after(t, 'L.hear:E.c1').outcome, after(t, 'T.release:c1').outcome, after(t, 'T.send:c1').outcome, after(t, 'T.scan:c2').outcome, after(t, 'E.scan:c2').outcome]).toEqual(['heard', 'expired', 'released', 'not-sent', 'read', 'expired'])
  })
  test('messages do not move the clock a code ends by: after 122 seconds and eleven messages the phone still reads the code, by the rule and by the run', async () => {
    const steps = ['L.show', 'time', 'time', ...Array.from({ length: 11 }, (_, i) => `B.issue:m${i + 1}`), 'T.scan:c1', 'time:10', 'T.scan:c1', 'time:1', 'E.scan:c1']
    const rule = run(steps).slice(1), got = await runAgainstLibrary(steps)
    same(steps, got, rule.map((r) => ({ outcome: r.outcome, calls: r.calls, after: seen(r.state) })))
    expect(got.slice(-5).map((g) => g.outcome)).toEqual(['read', '', 'read', '', 'expired'])
  }, 60_000)
  test('an acknowledgement is offered again when its next attempt is due by the holder\'s clock, and what the carrier is given then counts at the friend', () => {
    const t = of('acknowledged-again'), wakes = t.steps.filter((s) => s.step === 'T.wake').map((s) => s.calls)
    expect(wakes).toEqual([[], [], ['T acknowledges m1'], [], ['T acknowledges m1'], [], [], ['T acknowledges m2']])
    // the message whose taking broke off: not delivered at the friend until the phone woke when it was due
    expect([after(t, 'T.restart').after.B.delivered, after(t, 'T.wake', 7).after.B.delivered, after(t, 'T.wake', 8).after.B.delivered]).toEqual([['m1'], ['m1'], ['m1', 'm2']])
    const copy = of('the-copy-acknowledges-again')
    expect([copy.steps.filter((s) => s.step === 'L.wake').map((s) => s.calls), copy.steps.filter((s) => s.step === 'T.wake').map((s) => s.calls)]).toEqual([[[], [], ['L acknowledges m1'], []], [[], [], ['T acknowledges m1']]])
  })
  test('the two schedules of #194, by the rule and by the run: nothing at once and the acknowledgement after 61 seconds; after a taking that broke off, the acknowledgement and the delivery', async () => {
    for (const steps of [['B.issue:m1', 'T.accept:m1', 'T.wake', 'time:61', 'T.wake'], ['B.issue:m1', 'T.accept!:m1', 'T.restart', 'time:61', 'T.wake']]) {
      const rule = run(steps).slice(1), got = await runAgainstLibrary(steps)
      same(steps, got, rule.map((r) => ({ outcome: r.outcome, calls: r.calls, after: seen(r.state) })))
      expect([got.slice(-1)[0]!.calls, got.slice(-1)[0]!.after.B.delivered]).toEqual([['T acknowledges m1'], ['m1']])
    }
    const first = await runAgainstLibrary(['B.issue:m1', 'T.accept:m1', 'T.wake'])
    expect(first[2]!.calls).toEqual([])
  }, 60_000)
  test('seven days after the taking an acknowledgement is offered no more, by the rule and by the run: one second before, it is; on the second, not; also on the copy, by its own clock, and through a restart (#196)', async () => {
    const broke = ['B.issue:m1', 'T.accept!:m1', 'T.restart']
    const pairs = ['L.show', 'T.scan:c1', 'L.hear:T.c1', 'T.bound:c1', 'T.release:c1', 'T.admit:c1', 'T.pack:c1', 'T.send:c1', 'L.take:T.c1', 'L.confirm', 'L.start']
    const cases: Array<[string[], string[][], string[]]> = [
      [[...broke, 'time:604799', 'T.wake'], [['T acknowledges m1']], ['m1']],
      [[...broke, 'time:604800', 'T.wake', 'time', 'T.wake'], [[], []], []],
      // offered once at 30 seconds, and still over when the phone wakes after seven days
      [['B.issue:m1', 'T.accept:m1', 'time:30', 'T.wake', 'time:604770', 'T.stop', 'T.restart', 'T.wake'], [['T acknowledges m1'], []], ['m1']],
      // the copy, thirteen seconds ahead: its seven days are over thirteen seconds before the phone's
      [[...broke, ...pairs, 'time:604786', 'L.stop', 'L.restart', 'L.wake', 'T.wake'], [['L acknowledges m1'], ['T acknowledges m1']], ['m1']],
      [[...broke, ...pairs, 'time:604787', 'L.wake', 'T.wake'], [[], ['T acknowledges m1']], ['m1']],
    ]
    for (const [steps, wakes, delivered] of cases) {
      const rule = run(steps).slice(1), got = await runAgainstLibrary(steps)
      same(steps, got, rule.map((r) => ({ outcome: r.outcome, calls: r.calls, after: seen(r.state) })))
      expect([steps.join(' '), got.filter((_, i) => steps[i]!.endsWith('.wake')).map((g) => g.calls), got.slice(-1)[0]!.after.B.delivered]).toEqual([steps.join(' '), wakes, delivered])
    }
  }, 120_000)
  test('what the phone did after it packed reaches the laptop by the log; an envelope taken without its entry does not (the expected finding)', () => {
    const t = of('after-the-package'), end = t.steps[t.steps.length - 1]!.after
    expect([after(t, 'L.start').after.L.device!.lines, end.L.device]).toEqual([[], end.T.device])
    const lost = of('after-the-package-no-entry'), applied = after(lost, 'L.apply', 3).after
    expect([applied.T.device.lines, applied.T.device.unread, applied.L.device!.lines, applied.L.device!.open]).toEqual([['m1'], 0, [], []])
    // it shows the line once it picked the message up itself
    expect(lost.steps[lost.steps.length - 1]!.after.L.device!.lines).toEqual(['m1'])
  })
  test('paired before the first login: each device writes an identifier, two accounts (the named rest of LOGINS.md)', () => {
    const end = of('first-login-on-both').steps.slice(-1)[0]!
    expect([end.after.S.accounts, end.after.T.device.ident, end.after.L.device!.ident]).toEqual([['k1', 'k2'], 'k1', 'k2'])
  })
  test('a process that ended between writing an entry and applying it applies it once when it runs again: `taken` and `read`, on the phone and on the laptop (#198)', () => {
    const t = of('ends-at-a-write')
    const at = (step: string, nth: number): Trace['steps'][number]['after'] => after(t, step, nth).after
    // the entry stands and is open, and the device does not go on by itself; after the restart one `apply` does it, and a second finds nothing
    expect([at('T.take!', 1).T.device.open, at('T.take!', 1).T.device.lines, at('T.apply', 1).T.device.lines, at('T.apply', 1).T.device.open, after(t, 'T.apply', 2).outcome]).toEqual([['T.taken'], [], ['m1'], [], 'nothing to apply'])
    expect([at('T.read!', 1).T.device.unread, at('T.apply', 3).T.device.unread, at('T.apply', 3).T.device.mark, after(t, 'T.apply', 4).outcome]).toEqual([1, 0, 'm1', 'nothing to apply'])
    expect([at('L.take!', 1).L.device!.open, at('L.apply', 1).L.device!.lines, after(t, 'L.apply', 2).outcome, at('L.read!', 1).L.device!.unread, at('L.apply', 3).L.device!.mark, after(t, 'L.apply', 4).outcome]).toEqual([['L.taken'], ['m1', 'm2'], 'nothing to apply', 1, 'm2', 'nothing to apply'])
    // right after each, the process of that device does not run (in the run against the library: its holder is closed), and after the restart it does
    expect([at('T.take!', 1).T.runs, at('T.restart', 1).T.runs, at('T.read!', 1).T.runs, at('T.restart', 2).T.runs, at('L.take!', 1).L.runs, at('L.restart', 1).L.runs, at('L.read!', 1).L.runs, at('L.restart', 2).L.runs, at('L.read!', 1).T.runs]).toEqual([false, true, false, true, false, true, false, true, true])
    // a step with `!` is a process that ended: nothing is taken on that device before it runs again
    const s = (steps: string[]): ReturnType<typeof start> => run(steps).slice(-1)[0]!.state
    for (const [steps, next] of [[['B.issue:m1', 'T.accept:m1', 'T.take!'], 'T.apply'], [['B.issue:m1', 'T.accept!:m1'], 'T.take'], [['T.login!'], 'T.note']] as const) {
      expect(() => take(s([...steps]), next)).toThrow('T does not run')
      expect(() => take(s([...steps]), 'T.stop')).toThrow('T does not run')
      expect(take(s([...steps]), 'T.restart').state.T.running).toBe(true)
    }
    const end = t.steps[t.steps.length - 1]!.after
    expect([end.T.device, end.T.device.entries.length]).toEqual([end.L.device, 7])
  })
  test('messages are listed in the order they were written, by the rule and by the run: m2 before m10 (#199)', async () => {
    const steps = [...Array.from({ length: 10 }, (_, i) => `B.issue:m${i + 1}`), 'T.accept:m10', 'T.accept:m2', 'T.take', 'T.accept:m1', 'T.accept:m9', 'T.take']
    const rule = run(steps).slice(1), got = await runAgainstLibrary(steps)
    same(steps, got, rule.map((r) => ({ outcome: r.outcome, calls: r.calls, after: seen(r.state) })))
    expect([got[12]!.after.T.device.entries, got[15]!.after.T.device.lines, got[15]!.after.B.delivered]).toEqual([['T.received#2: received m2', 'T.received: received m10', 'T.taken: taken m2+m10'], ['m1', 'm2', 'm9', 'm10'], ['m1', 'm2', 'm9', 'm10']])
  }, 60_000)
  test('every step that breaks off leaves its device not running, by the rule and by the run, where its holder is closed; and running again after the restart (#200)', async () => {
    const paired = ['L.show', 'T.scan:c1', 'L.hear:T.c1', 'T.bound:c1', 'T.release:c1', 'T.admit:c1', 'T.pack:c1', 'T.send:c1', 'L.take:T.c1', 'L.confirm']
    for (const [steps, x] of [[['B.issue:m1', 'T.accept!:m1'], 'T'], [['B.issue:m1', 'T.accept:m1', 'T.take!'], 'T'], [['B.issue:m1', 'T.accept:m1', 'T.take', 'T.read!'], 'T'], [['T.login!'], 'T'], [[...paired, 'L.start!'], 'L'],
      [[...paired, 'L.start', 'B.issue:m1', 'L.accept:m1', 'L.take!'], 'L'], [[...paired, 'L.start', 'B.issue:m1', 'L.accept:m1', 'L.take', 'L.read!'], 'L'], [[...paired, 'L.start', 'L.login!'], 'L'], [['T.stop'], 'T'], [['L.stop'], 'L']] as const) {
      const all = [...steps, `${x}.restart`], rule = run(all).slice(1), got = await runAgainstLibrary(all)
      same(all, got, rule.map((r) => ({ outcome: r.outcome, calls: r.calls, after: seen(r.state) })))
      const before = got[got.length - 2]!.after, after = got[got.length - 1]!.after
      expect([all.join(' '), before[x].runs, after[x].runs, before[x === 'T' ? 'L' : 'T'].runs]).toEqual([all.join(' '), false, true, true])
    }
  }, 120_000)
  test('a start that broke off is taken up by the process that runs again, and the store is not written a second time', () => {
    const t = of('start-interrupted')
    // between the store and the device, nothing of it is a device; the restart starts it; what it took after that stays through the next start
    expect([after(t, 'L.start!').after.L.device, after(t, 'L.restart').after.L.device!.inbox, after(t, 'L.accept:m1').outcome, after(t, 'L.start').outcome, after(t, 'L.start').after.L.device!.inbox]).toEqual([null, [], 'unique', 'started', ['m1']])
    // the store is written from what was confirmed exactly once: at the start that broke off, and by no restart and no later start
    const i = t.steps.findIndex((s) => s.step === 'L.start!')
    expect([t.steps[i - 1]!.after.L.imports, t.steps[i]!.after.L.imports, [...new Set(t.steps.slice(i).map((s) => s.after.L.imports))], after(t, 'L.restart').outcome]).toEqual([0, 1, [1], 'started'])
  })
  test('a login noted after the package: two entries for one identifier, one account (a finding)', () => {
    const end = of('login-noted-after-the-package').steps.slice(-1)[0]!.after
    expect([end.S.accounts, end.T.device.entries.filter((e) => e.includes('login'))]).toEqual([['k1'], ['L.login: login k1', 'T.login: login k1']])
  })
  test('a step the rule does not take is refused: a device that does not run, a code never shown, a package not on its way, a stranger\'s identity', () => {
    const s = (steps: string[]): ReturnType<typeof start> => run(steps).slice(-1)[0]!.state
    expect(() => take(s(['T.stop']), 'T.scan:c1')).toThrow('T does not run')
    expect(() => take(s([]), 'T.scan:c1')).toThrow('never shown')
    expect(() => take(s(['L.show', 'T.scan:c1']), 'L.take:T.c1')).toThrow('no package on its way')
    expect(() => take(s([]), 'L.locked:show')).toThrow('does not run as a device')
    // a start can end in the middle only where one is under way, and once
    const confirmed = ['L.show', 'T.scan:c1', 'L.hear:T.c1', 'T.bound:c1', 'T.release:c1', 'T.admit:c1', 'T.pack:c1', 'T.send:c1', 'L.take:T.c1', 'L.confirm']
    expect(() => take(s([]), 'L.start!')).toThrow('no start to end in the middle')
    expect(() => take(s(confirmed.slice(0, -1)), 'L.start!')).toThrow('no start to end in the middle')
    expect(() => take(s([...confirmed, 'L.start']), 'L.start!')).toThrow('runs as a device already')
    expect(() => take(s([...confirmed, 'L.start!', 'L.restart', 'L.stop', 'L.restart']), 'L.start!')).toThrow('runs as a device already')
    expect(seen(s([...confirmed, 'L.start!'])).L).toMatchObject({ imports: 1, device: null })
    const stranger = ['L.show', 'E.scan:c1', 'L.hear:E.c1', 'E.bound:c1', 'E.release:c1', 'E.admit:c1', 'E.pack:c1', 'E.send:c1', 'L.take:E.c1', 'L.confirm']
    expect(seen(s(stranger)).L.active).toBe('E')
    expect(() => take(s(stranger), 'L.start')).toThrow('not followed')
  })
})

describe('own-devices pairing: a step is read once', () => {
  test('what is none of the forms is no step, whatever it looks like: a time with a device before it, a time that is no number, none or too long, an entry on the wrong device, a name that is none', () => {
    for (const text of ['T.time:bogus', 'T.time', 'L.time:5', 'time:', 'time:0', 'time:-1', 'time:1.5', 'time:1e3', 'time:bogus', 'time:1234567890', ' time', 'time ', 'T.start!', 'E.stop', 'E.wake', 'T.show', 'L.scan:c1', 'L.trust', 'T.locked:show', 'L.locked:receive', 'L.accept!:m1',
      'B.issue:m0', 'B.issue:1', 'T.scan:c0', 'T.scan:c', 'T.scan', 'T.learn:c1', 'L.take:T', 'L.take:L.c1', 'learn:T>T', 'learn:T>E', 'X.take', 'T.take:m1', '', 'T.', 'T.accept:m1:m2']) {
      expect(() => parse(text)).toThrow('not a step')
      expect(() => run([text])).toThrow('not a step')
    }
    expect([parse('time'), parse('time:1'), parse('L.take:T.c12'), parse('L.take'), parse('T.learn'), parse('learn:T>L')]).toEqual([
      { text: 'time', who: '', act: 'time', arg: '', seconds: 61 }, { text: 'time:1', who: '', act: 'time', arg: '', seconds: 1 }, { text: 'L.take:T.c12', who: 'L', act: 'handed', arg: 'c12', from: 'T' },
      { text: 'L.take', who: 'L', act: 'take', arg: '' }, { text: 'T.learn', who: 'T', act: 'report', arg: '' }, { text: 'learn:T>L', who: 'L', act: 'learn', arg: '', from: 'T' }])
  })
  test('a run lasts at most a thousand million seconds: every time in it is a whole number of milliseconds a device can write down, and a step that would pass it is refused before a clock moves', async () => {
    const long = ['time:999999999', 'L.show', 'T.scan:c1']
    expect(() => run([...long, 'time'])).toThrow('longer than a run may last')
    expect(run(['time:999999999', 'time:1']).slice(-1)[0]!.state.t).toBe(LONGEST)
    // at the far end the code is still one, and the two agree
    const rule = run(long).slice(1), got = await runAgainstLibrary(long)
    same(long, got, rule.map((r) => ({ outcome: r.outcome, calls: r.calls, after: seen(r.state) })))
    expect(got.map((g) => g.outcome)).toEqual(['', 'shown', 'read'])
  }, 60_000)
})

describe('own-devices pairing: faults the run has to see', () => {
  for (const c of CASES) {
    test(`${c.name}: at ${c.at}`, async () => {
      const t = stored.find((s) => s.name === c.trace)!, steps = t.steps.map((s) => s.step), want = wanted(t) as any[]
      const got = await runAgainstLibrary(steps, { before: c.tamper })
      const n = got.findIndex((g, i) => !isDeepStrictEqual(g, want[i]))
      const at = steps.map((s, i) => (s === c.at ? i : -1)).filter((i) => i >= 0)[(c.nth ?? 1) - 1]
      expect([c.name, n + 1, steps[n]]).toEqual([c.name, at! + 1, c.at])
      expect([c.name, c.wrong(got[n]!, want[n])]).toEqual([c.name, true])
    }, 60_000)
  }
})

describe('own-devices pairing: the parts beside the run', () => {
  const holderOver = async (seed: Uint8Array, store: InMemoryStore): Promise<any> => createHolder({ store, keys: seedKeys(seed) } as any, { modules: [], invariants: true } as any)
  /** a store whose reading takes its time: what was read is handed back once `open` is called */
  function slow (inner: InMemoryStore): { store: any, read: Promise<void>, open: () => void } {
    let open: () => void = () => {}, wasRead: () => void = () => {}
    const gate = new Promise<void>((ok) => { open = ok }), read = new Promise<void>((ok) => { wasRead = ok })
    let first = true
    return { store: { read: async () => { const v = await inner.read(); if (first) { first = false; wasRead(); await gate } return v }, commit: (v: any, n: any) => inner.commit(v, n) }, read, open }
  }
  test('everything is one moment: where a message is taken and its entry written while the phone reads its state, the reading is taken again; the device begun from it holds the message', async () => {
    const A = await mk(0x51), B = await mk(0x52), { b } = await met(A, B)
    const gated = slow(A.store)
    const T = new Device('T', { ...A, store: gated.store } as Person)
    T.noteAdmitted('key-of-L', 'attempt-1')
    const reading = T.everything()
    await gated.read
    // the state was read, without the message; now the message is taken and its entry written
    const doc = ok(await B.h.sendMessage(b.id, 'hello', at(B))).outbound[0]
    expect(await T.accept(doc, tick())).toMatchObject({ disposition: 'unique' })
    gated.open()
    const all = await reading
    expect([all.log.map((e) => e.id).sort(), all.applied]).toEqual([['T.admitted', 'T.received'], ['T.admitted', 'T.received']])
    expect((all.state as any).messages).toEqual(((await A.store.read()) as any).state.messages)
    // a device begun from it
    const store = new InMemoryStore()
    await store.commit(null, all.state as any)
    const P: Person = { h: await holderOver(A.seed, store), store, seed: A.seed, fill: A.fill, late: 13_000, read: async () => ((await store.read()) as any).state }
    const L = new Device('L', P)
    expect(L.begin(all, 'attempt-1', 'key-of-L')).toBe('begun')
    expect([(await P.h.inbox()).map((m: any) => m.text), L.open(), L.from]).toEqual([['hello'], [], 'attempt-1'])
  })
  test('a device begins only where the log it is handed admits its key by its attempt, and only once', async () => {
    const A = await mk(0x53)
    const T = new Device('T', A)
    expect([T.noteAdmitted('key-of-L', 'attempt-1')?.id, T.noteAdmitted('key-of-L', 'attempt-1'), T.noteAdmitted('key-of-L', 'attempt-2')?.id]).toEqual(['T.admitted', null, 'T.admitted#2'])
    const all = await T.everything()
    const fresh = async (): Promise<Device> => new Device('L', await mk(0x54))
    expect([(await fresh()).begin(all, 'attempt-1', 'another-key'), (await fresh()).begin(all, 'attempt-3', 'key-of-L'), (await fresh()).begin({ ...all, log: [] }, 'attempt-1', 'key-of-L')]).toEqual(['not-admitted', 'not-admitted', 'not-admitted'])
    const L = await fresh()
    expect([L.begin(all, 'attempt-2', 'key-of-L'), L.from, L.open(), [...L.entries.keys()]]).toEqual(['begun', 'attempt-2', [], ['T.admitted', 'T.admitted#2']])
    expect(() => L.begin(all, 'attempt-2', 'key-of-L')).toThrow('holds something already')
    // the device after its process ended keeps where it began from
    expect(L.again(L.P).from).toBe('attempt-2')
  })
  test('the following device: every entry of the holder that is not named open is closed, and a closed one does not reach the holder', async () => {
    const A = await mk(0x55), real = A.h
    // the holder with every entry counted
    const calls: string[] = []
    const h: any = Object.fromEntries(Object.keys(real).map((k) => [k, typeof real[k] === 'function' ? (...args: any[]) => { calls.push(k); return real[k](...args) } : real[k]]))
    const f = following(h)
    const entries = Object.keys(h).filter((k) => typeof h[k] === 'function').sort()
    for (const name of OPEN.filter((n) => n !== 'login')) expect([name, entries.includes(name)]).toEqual([name, true])
    const closed = entries.filter((k) => !(OPEN as readonly string[]).includes(k))
    // the entries of the library at this version that a following device does not reach
    expect(closed).toEqual(['act', 'addDevice', 'block', 'captureSentCard', 'counter', 'decide', 'depart', 'deviceKey', 'foundGroup', 'foundPersonalCommunity', 'groupProvenance', 'handOver', 'introduce', 'invite', 'leaveGroup', 'mayHandOver', 'merge', 'pauseTrust',
      'pendingJoins', 'pendingTransport', 'recover', 'replay', 'report', 'revokeDevice', 'rotateAnchor', 'scan', 'sendMessage', 'setClass', 'setGroupClass', 'setProfile', 'sharedConnect', 'sharedConnectBack', 'sharedConnectPropose', 'sharedConnectReadBack',
      'sharedConnectReceive', 'sharedConnectShow', 'show', 'snapshot', 'syncGroups', 'tick', 'trust', 'unblock', 'untrust', 'vouchFor'].filter((n) => !(OPEN as readonly string[]).includes(n)))
    const before = JSON.stringify(await A.store.read())
    for (const name of closed) expect([name, await f[name]({ name: 'x' }, at(A))]).toEqual([name, CLOSED])
    expect([JSON.stringify(await A.store.read()) === before, calls]).toEqual([true, []])
    // an open one is the holder's
    expect([await f.inbox(), (await f.contacts()).length, f.closed, calls]).toEqual([[], 0, h.closed, ['inbox', 'contacts']])
  })
  test('the sorting: acknowledgements and messages go to the carrier, everything else is held back, whatever it is called', () => {
    const o = (type: string): any => ({ type: `https://real-life.org/trust-tasks/spec/${type}` })
    const all = [o('delivery-ack/0.1'), o('message/0.1'), o('anchor-mapping/0.3'), o('star/0.2'), o('membership-accept/0.2'), o('message-like/0.1'), o('x-delivery-ack/0.1'), { type: 7 }, {}]
    expect([sorted(all).give, sorted(all).held]).toEqual([all.slice(0, 2), all.slice(2)])
  })
})
