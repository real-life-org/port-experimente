// own-devices, the login: the recorded traces are what the rule gives, and
// the published library, under the device of own-devices/device.ts and the
// take-over of own-devices/login-adopt.ts, shows the same after every step.
// Then what the rule does not hold.
import { readdirSync, readFileSync } from 'node:fs'
import { isDeepStrictEqual } from 'node:util'
import { describe, expect, test } from 'vitest'
import { build, type Trace } from '../src/lab/own-devices/login-traces'
import { COARSE, edges, run, seen, start, type Bounds } from '../src/lab/own-devices/login-rule'
import { headSeen, logIn, runAgainstLibrary, world } from '../src/lab/own-devices/login-run'
import { heldFor, heldHeadFor } from '../src/lab/own-devices/login-adopt'

const dir = new URL('../src/lab/own-devices/traces-login/', import.meta.url)
const stored: Trace[] = readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(new URL(f, dir), 'utf8')))
/** Compares step by step, the outcome and what is seen, and names the first step that differs. */
function same (steps: string[], got: unknown[], want: unknown[]): void {
  expect(got.length).toBe(want.length)
  for (let i = 0; i < steps.length; i++) expect({ step: `${i + 1} ${steps[i]}`, shows: got[i] }).toEqual({ step: `${i + 1} ${steps[i]}`, shows: want[i] })
}
/** The first step at which two runs differ (counted from 1), or 0. */
function firstDifference (got: unknown[], want: unknown[]): number {
  expect(got.length).toBe(want.length)
  return got.findIndex((g, i) => !isDeepStrictEqual(g, want[i])) + 1
}
/** What the rule gives for the steps: for each, its outcome and what is seen after it. */
const rule = (steps: string[], o: { same?: boolean, tick?: number } = {}): unknown[] => run(steps, o.same === true, o.tick).slice(1).map((r) => ({ outcome: r.outcome, after: seen(r.state) }))

describe('own-devices login: the traces', () => {
  test('the stored traces are the rule\'s', () => {
    expect(stored.map((t) => t.name).sort()).toEqual(build().map((t) => t.name).sort())
    // (step by step: a whole trace is too large a value to compare at once)
    for (const t of build()) {
      const kept = stored.find((s) => s.name === t.name)!
      expect([t.name, kept.shows, kept.same]).toEqual([t.name, t.shows, t.same])
      same(t.steps.map((s) => s.step), kept.steps, t.steps)
    }
  })
  for (const t of stored) {
    test(`the library follows: ${t.name}`, async () => {
      const steps = t.steps.map((s) => s.step)
      same(steps, await runAgainstLibrary(steps, { same: t.same === true }), t.steps.map((s) => ({ outcome: s.outcome, after: s.after })))
    }, 60_000)
  }
})

describe('own-devices login: runs chosen at random', () => {
  // a fixed sequence, so a run that fails is the same run again
  let x = 20261210
  const pick = (): number => { x = (x * 1103515245 + 12345) % 2147483648; return x / 2147483648 }
  const RUNS = Number(process.env.OWN_DEVICES_RUNS ?? 200)
  /** wider than any pass of the enumeration: three attempts and two ends of the process per device, two key changes of the service */
  const WIDE: Bounds = { attempts: { T: 3, L: 3 }, stops: { T: 2, L: 2 }, both: true, rotates: 2 }
  /** what is chosen from outside comes more seldom than what follows by itself, and time more seldom still */
  const weight = (step: string): number => (step === 'time' ? 2 : /^(T\.gone|L\.remove|L\.recover|[TL]\.stop|S\.rotate)/.test(step) ? 1 : step.startsWith('S.start') ? 4 : 12)
  function walk (same: boolean, tick: number): string[] {
    let s = start(same, tick)
    const steps: string[] = []
    for (let i = 0; i < 70; i++) {
      const next = edges(s, WIDE)
      if (!next.length) break
      let at = pick() * next.reduce((sum, e) => sum + weight(e.step), 0)
      const e = next.find((n) => (at -= weight(n.step)) < 0) ?? next[next.length - 1]!
      steps.push(e.step); s = e.to
    }
    return steps
  }
  test(`the library follows ${RUNS} runs step by step, outcome by outcome: with a time of 61 and of 150 seconds, with the laptop's clock ahead and with clocks that agree`, async () => {
    const outcomes = new Set<string>()
    for (let i = 0; i < RUNS; i++) {
      const o = { same: i % 4 >= 2, tick: i % 2 ? COARSE : 61 }
      const steps = walk(o.same, o.tick), want = rule(steps, o) as Array<{ outcome: string }>
      same(steps, await runAgainstLibrary(steps, o), want)
      steps.forEach((step, n) => outcomes.add(`${step.replace(/^[TL]\./, 'X.').replace(/[TL]\.a\d|a\d|[TL]\.login|[TL]>[TL]/, '')}${want[n]!.outcome}`))
    }
    // the runs reach the outcomes that are not a success too
    if (RUNS >= 200) for (const o of ['X.open:request-unavailable', 'X.open:request-invalid', 'X.confirm:service-newer', 'X.confirm:outside-window', 'X.confirm:recover-first', 'X.send:not-sent', 'S.receive:refused', 'X.back:nothing', 'X.redeem:nothing', 'X.apply:other', 'X.apply:same']) expect([...outcomes]).toContain(o)
  }, 600_000)
})

describe('own-devices login: time and what is no run', () => {
  const FIRST = ['S.start:T.a1', 'T.open:a1', 'T.confirm:a1', 'T.note', 'T.send:a1', 'S.receive:T.a1', 'T.back:a1']
  const learns = (n: number): string[] => Array.from({ length: n }, () => 'learn:T>L')
  const last = (steps: unknown[]): any => steps[steps.length - 1]

  test('a code runs out by the time that passed, not by the steps taken: after 31 further steps the browser gets a session, after one `time` more none; rule and library agree at every step', async () => {
    for (const [more, outcome, accounts] of [[[], 'session', ['k1']], [['time'], 'nothing', []]] as const) {
      const steps = [...FIRST, ...learns(31), ...more, 'T.redeem:a1']
      const want = rule(steps)
      expect([last(want).outcome, last(want).after.app.accounts]).toEqual([outcome, accounts])
      same(steps, await runAgainstLibrary(steps), want)
    }
  }, 60_000)

  test('an attempt nobody answers is open at the service for four `time` of 61 seconds and closed after the fifth; with 150 seconds, open for one and closed after the second', async () => {
    for (const [tick, open] of [[61, 4], [COARSE, 1]] as const) {
      const steps = ['S.start:T.a1', 'S.start:L.a1', ...Array.from({ length: open + 1 }, () => 'time')]
      const want = rule(steps, { tick }) as any[]
      expect([want[open + 1].after.service.open, want[open + 2].after.service.open]).toEqual([['L.a1', 'T.a1'], []])
      same(steps, await runAgainstLibrary(steps, { tick }), want)
    }
  }, 60_000)

  test('the last `time` an attempt is open in: the laptop, 13 seconds ahead, still opens, decides and sends, and the service accepts; one `time` later each of the four fails', async () => {
    const OPEN = ['time', 'time', 'time', 'time']
    const good = ['S.start:L.a1', ...OPEN, 'L.open:a1', 'L.confirm:a1', 'L.send:a1', 'S.receive:L.a1', 'L.back:a1', 'L.redeem:a1']
    expect(last(rule(good)).outcome).toBe('session')
    same(good, await runAgainstLibrary(good), rule(good))
    for (const [steps, outcome] of [
      [['S.start:L.a1', ...OPEN, 'time', 'L.open:a1'], 'request-unavailable'],
      [['S.start:L.a1', ...OPEN, 'L.open:a1', 'time', 'L.confirm:a1'], 'outside-window'],
      [['S.start:L.a1', ...OPEN, 'L.open:a1', 'L.confirm:a1', 'time', 'L.send:a1'], 'not-sent'],
      [['S.start:L.a1', ...OPEN, 'L.open:a1', 'L.confirm:a1', 'L.send:a1', 'time', 'S.receive:L.a1'], 'refused'],
    ] as const) {
      expect([steps.at(-1), last(rule([...steps])).outcome]).toEqual([steps.at(-1), outcome])
      same([...steps], await runAgainstLibrary([...steps]), rule([...steps]))
    }
  }, 60_000)

  test('what the rule does not take, the run does not begin', async () => {
    const DECIDED = ['S.start:T.a1', 'T.open:a1', 'T.confirm:a1']
    for (const steps of [['T.send:a1'], ['T.open:a1'], ['S.start:T.a2'], ['S.start:T.a1', 'S.start:T.a1'], ['T.gone', 'learn:T>L'], ['T.gone', 'learn:L>T'], ['T.gone', 'S.start:T.a1'], ['T.gone', 'T.gone'],
      ['L.recover'], ['L.remove', 'L.remove'], ['T.note'], ['T.restart'], ['T.stop', 'T.stop'], ['T.stop', 'learn:T>L'], ['S.start:T.a1', 'T.stop', 'T.open:a1'], ['L.stop', 'L.remove'],
      [...DECIDED, 'T.send:a1', 'T.send:a1'], [...DECIDED, 'T.gone', 'T.send:a1'], [...DECIDED, 'T.back:a1'], [...DECIDED, 'T.send:a1', 'T.redeem:a1'],
      // the wallet's holder begins one act at a time: no link opened, nothing else decided between a decision and its answer
      [...DECIDED, 'S.start:T.a2', 'T.open:a2'], ['S.start:T.a1', 'S.start:T.a2', 'T.open:a1', 'T.open:a2', 'T.confirm:a1', 'T.confirm:a2'],
      ['nonsense'], ['T.open:a0'], ['learn:T>T'], ['X.note']]) {
      await expect(runAgainstLibrary(steps), steps.join(' ')).rejects.toThrow()
    }
  }, 60_000)

  test('an answer on its way arrives also when the phone is gone or its process ended; nobody takes the reply, and no browser comes back', async () => {
    for (const leaves of ['T.gone', 'T.stop']) {
      const steps = ['S.start:T.a1', 'T.open:a1', 'T.confirm:a1', 'T.send:a1', leaves, 'S.receive:T.a1']
      const got = await runAgainstLibrary(steps)
      same(steps, got, rule(steps))
      expect([last(got).outcome, last(got).after.service.accepted, last(got).after.T.codes]).toEqual(['accepted', { 'T.a1': 'k1' }, []])
      await expect(runAgainstLibrary([...steps, 'T.back:a1'])).rejects.toThrow()
    }
  }, 60_000)

  test('no second entry where one that the device took carries its identifier: after a break, a phone that found its own identifier in the laptop\'s entry writes none, however often it is asked', async () => {
    const t = stored.find((s) => s.name === 'same-second-after-a-break')!
    let written = [-1, -1], entries: string[] = []
    await runAgainstLibrary(t.steps.map((s) => s.step), { same: true, then: async (w) => {
      written = [(await w.T.D.noteLogins()).length, (await w.T.D.noteLogins()).length]
      await w.T.restart()
      written.push((await w.T.D.noteLogins()).length)
      entries = [...w.T.D.entries.keys()]
    } })
    expect([written, entries, t.steps.at(-1)!.after.T.holds, t.steps.at(-1)!.after.L.holds]).toEqual([[0, 0, 0], ['L.login'], 'k1', 'k1'])
  })

  test('an identifier accepted is its attempt\'s: where the service keeps another one at the third of three attempts, and the phone is gone before any code comes back, the run sees it at that step', async () => {
    const steps = [...FIRST.slice(0, 6), 'S.start:L.a1', 'L.open:a1', 'L.confirm:a1', 'L.send:a1', 'S.receive:L.a1', 'S.start:T.a2', 'T.open:a2', 'T.confirm:a2', 'T.send:a2', 'S.receive:T.a2', 'T.gone']
    const want = rule(steps) as any[]
    expect(last(want).after.service.accepted).toEqual({ 'L.a1': 'k2', 'T.a1': 'k1', 'T.a2': 'k1' })
    same(steps, await runAgainstLibrary(steps), want)
    // stands in for a service with that fault: what it wrote for the third attempt is read as the laptop's identifier
    const faulty = await runAgainstLibrary(steps, { before: (w) => {
      const set = w.admitted.set.bind(w.admitted)
      w.admitted.set = (id, did) => set(id, [...w.admitted.keys()].indexOf(id) === 2 || (!w.admitted.has(id) && w.admitted.size === 2) ? [...w.admitted.values()][1]! : did)
    } })
    expect(faulty[15]!.after.service.accepted).toEqual({ 'L.a1': 'k2', 'T.a1': 'k1', 'T.a2': 'k2' })
    expect([steps[15], firstDifference(faulty, want)]).toEqual(['S.receive:T.a2', 16])
  }, 60_000)

  test('what is seen of an attempt is that attempt\'s: a second attempt that opens the first one\'s link, shows the first one\'s request though it fetched its own, has its place swapped with the first one\'s; or two attempts whose requests, answers or codes the service and the transport give for each other: each is seen at the first step at which it can be, with the phone gone right after', async () => {
    const two = ['S.start:T.a1', 'S.start:T.a2', 'T.open:a1', 'T.open:a2']
    for (const [name, steps, at, seenThere, tamper] of [
      ['link', [...two, 'T.gone'], 'T.open:a2', (s: any) => s.T.shown, (w: any) => {
        const open = w.T.D.openLogin.bind(w.T.D); let first: string | undefined
        w.T.D.openLogin = (link: string, as: string) => open(first ??= link, as)
      }],
      // the device fetches the right request and keeps the first one's under the second name
      ['request', [...two, 'T.gone'], 'T.open:a2', (s: any) => s.T.shown, (w: any) => {
        const open = w.T.D.openLogin.bind(w.T.D)
        w.T.D.openLogin = async (link: string, as: string) => { const r = await open(link, as); if (as === 'a2') w.T.D.shown.set('a2', w.T.D.shown.get('a1')); return r }
      }],
      // both requests are fetched and kept, and their places are swapped: each button would confirm the other one's
      ['places', [...two, 'T.gone'], 'T.open:a2', (s: any) => s.T.shown, (w: any) => {
        const open = w.T.D.openLogin.bind(w.T.D)
        w.T.D.openLogin = async (link: string, as: string) => {
          const r = await open(link, as), one = w.T.D.shown.get('a1'), other = w.T.D.shown.get('a2')
          if (as === 'a2') { w.T.D.shown.set('a1', other); w.T.D.shown.set('a2', one) }
          return r
        }
      }],
      // two requests from before a key change, both turned down: the holder is given each one's link for the other
      ['refused link', ['S.start:T.a1', 'S.start:T.a2', 'S.rotate', 'T.open:a1', 'T.open:a2', 'T.gone'], 'T.open:a1', (_s: any, step: any) => step.outcome, (w: any) => {
        const service = w.service, links: string[] = [], open = w.T.D.openLogin.bind(w.T.D)
        w.service = { ...service, start: async (...args: any[]) => { const r = await service.start(...args); links.push(r.link); return r } }
        w.T.D.openLogin = (link: string, as: string) => open(links[1 - links.indexOf(link)]!, as)
      }],
      // two requests shown from before a key change, both refused as older: the holder is given each one's request for the other
      ['refused request', ['S.start:T.a1', 'T.open:a1', 'T.confirm:a1', 'T.send:a1', 'S.start:T.a2', 'T.open:a2', 'S.start:T.a3', 'T.open:a3', 'S.rotate', 'S.start:T.a4', 'T.open:a4', 'T.confirm:a4', 'T.send:a4', 'T.confirm:a2', 'T.confirm:a3', 'T.gone'], 'T.confirm:a2', (_s: any, step: any) => step.outcome, (w: any) => {
        const confirm = w.T.D.confirmLogin.bind(w.T.D)
        w.T.D.confirmLogin = (as: string) => confirm(as === 'a2' ? 'a3' : as === 'a3' ? 'a2' : as)
      }],
      // from here: two attempts side by side, and what belongs to one is given for the other, both ways.
      // The service serves each one's request under the other one's id, to the run and to the device
      ['served', ['S.start:T.a1', 'S.start:T.a2', 'T.gone'], 'S.start:T.a2', (s: any) => s.service.open, (w: any) => {
        const service = w.service, ids: string[] = []
        w.service = { ...service, requestObject: (id: string) => { if (!ids.includes(id)) ids.push(id); return service.requestObject(ids.length === 2 ? ids[1 - ids.indexOf(id)]! : id) } }
      }],
      // each attempt's place in the transport holds the other one's answer
      ['answer', [...two, 'T.confirm:a1', 'T.send:a1', 'T.confirm:a2', 'T.send:a2', 'T.gone'], 'T.send:a2', (s: any) => s.wire, (w: any) => {
        let kept: any = null, first: any
        Object.defineProperty(w.T, 'post', { get: () => kept, set: (p: any) => { kept = p; if (p !== null && first !== undefined && first !== p) { const body = first.body; first.body = p.body; p.body = body } if (p !== null) first ??= p } })
      }],
      // each attempt is given the other one's reply, and with it the other one's code
      ['code', [...two, 'T.confirm:a1', 'T.send:a1', 'S.receive:T.a1', 'T.confirm:a2', 'T.send:a2', 'S.receive:T.a2', 'T.back:a1', 'T.back:a2', 'T.gone'], 'T.back:a1', (s: any) => s.T.codes, (w: any) => {
        const service = w.service; let first: any
        w.service = { ...service, receiveForm: async (body: string) => {
          const r = await service.receiveForm(body), mine = { status: r.status, body: r.body }
          if (first === undefined) { first = mine; return mine }
          const theirs = first.body; first.body = mine.body; mine.body = theirs
          return mine
        } }
      }],
    ] as const) {
      const want = rule([...steps]) as any[], i = steps.indexOf(at as any)
      same([...steps], await runAgainstLibrary([...steps]), want)
      const faulty = await runAgainstLibrary([...steps], { before: tamper })
      // the first step at which something wrong can be seen is the step at which the comparison differs
      expect([name, firstDifference(faulty, want), seenThere(faulty[i]!.after, faulty[i])]).toEqual([name, i + 1, {
        'refused link': 'request-invalid: the holder was given the link of a2: the service was asked for the request of a2: the service gave the request of a2',
        'refused request': 'service-newer: the holder was given the request of a3',
        link: ['a1', 'a2: ?'], request: ['a1', 'a2: a1'], places: ['a1: a2', 'a2: a1'],
        // (the stand-in knows the second id only once it was asked for: from the next step on both are swapped)
        served: ['T.a1', 'T.a2: T.a1'], answer: ['T.a1: T.a2', 'T.a2: T.a1'], code: ['a1: a2'],
      }[name as string]])
    }
  }, 60_000)

  test('a browser that is gone is not a browser with a session: the application keeps the session, and what is seen differs before and after the phone went', async () => {
    const steps = [...FIRST, 'T.redeem:a1', 'T.gone']
    const got = await runAgainstLibrary(steps)
    same(steps, got, rule(steps))
    expect([got[7]!.after.browsers, got[8]!.after.browsers, got[8]!.after.app.sessions]).toEqual([{ T: 'k1', L: null }, { L: null }, { T: 'k1' }])
  }, 60_000)

  test('a code is its attempt\'s and its browser\'s, once: under another attempt or another binding it gives nothing and is not used up; then it gives the login, and a second time nothing', async () => {
    const w = await world(0x5b)
    const one = await logIn(w, 'T', { binding: 'browser, first tab', redeem: false })
    const two = await w.service.start('same-device', { binding: 'browser, second tab' })
    expect([typeof one.code, two.kind]).toEqual(['string', 'started'])
    expect((await w.service.redeem((two as any).attempt, one.code, { binding: 'browser, second tab' })).kind).not.toBe('login')
    expect((await w.service.redeem(one.attempt, one.code, { binding: 'browser, second tab' })).kind).toBe('refused')
    expect((await w.service.redeem(one.attempt, one.code, { binding: 'browser, first tab' })).kind).toBe('login')
    expect((await w.service.redeem(one.attempt, one.code, { binding: 'browser, first tab' })).kind).toBe('unknown')
  })
})

describe('own-devices login: the key change of the service, asked of the holder directly', () => {
  // The random runs take only steps the rule allows: a lock too wide in the rule would not show there. These
  // go to the holder and the service without the rule.
  const head = async (w: any, x: 'T' | 'L'): Promise<number | null> => heldHeadFor((await w[x].inner.read()).state, w.did)
  const start = async (w: any, binding: string): Promise<any> => w.service.start('same-device', { binding })
  /** confirms the request shown under `name` and delivers the answer at once */
  async function confirm (w: any, x: 'T' | 'L', name: string): Promise<{ code?: string, status?: number, back?: boolean }> {
    const S = w[x], posted = new Promise<void>((ok) => { S.posted = ok }), p = S.D.confirmLogin(name)
    if ((await Promise.race([posted.then(() => 'posted'), p])) !== 'posted') return { code: (await p).code }
    const post = S.post; S.post = null
    const reply = await w.service.receiveForm(post.body)
    post.answer({ status: reply.status, type: 'application/json', text: reply.body })
    return { status: reply.status, back: typeof (await p)?.sent?.reply?.returnTo === 'string' }
  }

  test('a request signed before the change does not open after it, on a device that holds nothing and on one that holds the earlier head; the service still serves it', async () => {
    for (const logged of [false, true]) {
      const w = await world(0x41)
      if (logged) expect((await logIn(w, 'T')).handed.kind).toBe('login')
      const a = await start(w, 'tab')
      expect((await w.service.rotateKey()).kind).toBe('published')
      const opened = await w.T.D.openLogin(a.link, 'a')
      expect([logged, opened.ok, opened.reason, (await w.service.requestObject(a.requestUri.split('/').pop())) !== null, await head(w, 'T')]).toEqual([logged, false, 'request-invalid', true, logged ? 1 : null])
    }
  })

  test('a request opened before the change is confirmed after it under the earlier head, and the service accepts; a request signed after the change opens on that device and moves its head on', async () => {
    const w = await world(0x42)
    const a = await start(w, 'tab 1')
    expect((await w.T.D.openLogin(a.link, 'a')).ok).toBe(true)
    await w.service.rotateKey()
    expect([await confirm(w, 'T', 'a'), await head(w, 'T')]).toEqual([{ status: 200, back: true }, 1])
    const b = await start(w, 'tab 2')
    expect((await w.T.D.openLogin(b.link, 'b')).ok).toBe(true)
    expect([await confirm(w, 'T', 'b'), await head(w, 'T')]).toEqual([{ status: 200, back: true }, 2])
  })

  test('a device that came to the later head meanwhile, by a login or by taking a sister\'s identifier over, refuses the request it opened before: `service-newer`, nothing written, nothing sent', async () => {
    // by a login
    const w = await world(0x43)
    expect((await logIn(w, 'T')).handed.kind).toBe('login')
    const old = await start(w, 'tab 1')
    expect((await w.T.D.openLogin(old.link, 'old')).ok).toBe(true)
    await w.service.rotateKey()
    const fresh = await start(w, 'tab 2')
    expect((await w.T.D.openLogin(fresh.link, 'fresh')).ok).toBe(true)
    expect([await confirm(w, 'T', 'fresh'), await head(w, 'T')]).toEqual([{ status: 200, back: true }, 2])
    const before = (await w.T.inner.read()).version
    expect([await confirm(w, 'T', 'old'), (await w.T.inner.read()).version, w.T.post, await head(w, 'T')]).toEqual([{ code: 'service-newer' }, before, null, 2])
    // by a take-over: the laptop holds nothing when it opens, and the phone's entry names the earlier head
    const v = await world(0x44)
    expect((await logIn(v, 'T')).handed.kind).toBe('login')
    await v.T.D.noteLogins()
    const shown = await start(v, 'laptop')
    expect((await v.L.D.openLogin(shown.link, 'shown')).ok).toBe(true)
    await v.service.rotateKey()
    v.L.D.learn(v.T.D); await v.L.D.step(v.now())
    expect([v.L.D.judged.get('T.login'), await head(v, 'L'), await head(v, 'T')]).toMatchObject([{ kind: 'adopted', headHint: 'differs' }, 2, 1])
    expect([await confirm(v, 'L', 'shown'), v.L.post]).toEqual([{ code: 'service-newer' }, null])
    // and a new attempt logs the laptop in, in the phone's account
    expect([(await logIn(v, 'L')).handed.kind, v.app.accounts.size]).toEqual(['login', 1])
  })

  test('the change falls between the two fetches of one open: the holder verified the earlier log and opens the earlier request; where the laptop took the later head over in between, the open itself answers `service-newer`', async () => {
    const w = await world(0x46)
    const a = await start(w, 'tab')
    let once = true
    w.onGet = async (url) => { if (once && url.includes('/login/request/')) { once = false; await w.service.rotateKey() } }
    expect([(await w.T.D.openLogin(a.link, 'a')).ok, once]).toEqual([true, false])
    expect([await confirm(w, 'T', 'a'), await head(w, 'T')]).toEqual([{ status: 200, back: true }, 1])
    const v = await world(0x47)
    expect((await logIn(v, 'T')).handed.kind).toBe('login')
    await v.T.D.noteLogins(); v.L.D.learn(v.T.D)
    const b = await start(v, 'laptop')
    once = true
    v.onGet = async (url) => { if (once && url.includes('/login/request/')) { once = false; await v.service.rotateKey(); await v.L.D.step(v.now()) } }
    const opened = await v.L.D.openLogin(b.link, 'b')
    expect([opened.ok, opened.reason, await head(v, 'L')]).toEqual([false, 'service-newer', 2])
  })

  test('a head of the right height that is not the service\'s entry is seen as that', async () => {
    const w = await world(0x48)
    expect((await logIn(w, 'T')).handed.kind).toBe('login')
    await w.service.rotateKey()
    expect((await logIn(w, 'T')).handed.kind).toBe('login')
    const raw = (await w.T.inner.read()).state, log = await w.service.didLog()
    const there = JSON.parse(log!.trim().split('\n')[1]!).versionId as string
    const forged = JSON.parse(JSON.stringify(raw).split(there).join(there.slice(0, -4) + 'AAAA'))
    expect(JSON.stringify(raw)).toContain(there)
    expect([headSeen(raw, w.did, log), headSeen(forged, w.did, log), headSeen(raw, w.did, null), headSeen(null, w.did, log)]).toEqual([2, '2: not the entry the service has there', '2: not the entry the service has there', null])
  })

  test('an entry judged `same` or `other` after the change writes no head', async () => {
    const w = await world(0x45)
    expect([(await logIn(w, 'T')).handed.kind, (await logIn(w, 'L')).handed.kind]).toEqual(['login', 'login'])
    await w.T.D.noteLogins(); await w.L.D.noteLogins()
    await w.service.rotateKey()
    w.L.D.learn(w.T.D); await w.L.D.step(w.now())
    expect([w.L.D.judged.get('T.login')?.kind, await head(w, 'L')]).toEqual(['other', 1])
    // the phone's own identifier in an entry of its own making, handed back by the laptop
    const mine = { ...w.T.D.entries.get('T.login')!, id: 'L.copy', writer: 'L' }
    w.T.D.entries.set(mine.id, mine as any); await w.T.D.step(w.now())
    expect([w.T.D.judged.get('L.copy')?.kind, await head(w, 'T')]).toEqual(['same', 1])
  })
})

describe('own-devices login: what the rule does not hold', () => {
  test('a key provider that fails while an entry is applied leaves the entry open; when it is back, the same entry is taken', async () => {
    const w = await world(0x5a)
    expect((await logIn(w, 'T')).handed.kind).toBe('login')
    await w.T.D.noteLogins(); w.L.D.learn(w.T.D)
    const side = (w.L.D as any).logins, real = side.keys.loginLogKey.bind(side.keys)
    side.keys = { loginLogKey: async () => { throw new Error('keystore locked') } }
    await expect(w.L.D.step(w.now())).rejects.toThrow('keystore locked')
    expect([w.L.D.open(), w.L.D.judged.size, heldFor((await w.L.inner.read()).state, w.did)]).toEqual([['T.login'], 0, null])
    side.keys = { loginLogKey: real }
    expect(await w.L.D.step(w.now())).toMatchObject({ entry: 'T.login' })
    expect([w.L.D.open(), w.L.D.judged.get('T.login')?.kind]).toEqual([[], 'adopted'])
  })

  test('after the phone was removed, a first login on the laptop waits for the human\'s word: nothing is written and nothing sent before it', async () => {
    const w = await world(0x51)
    w.L.D.removed = true
    const before = (await w.L.inner.read()).version
    const refused = await logIn(w, 'L')
    expect(refused.decision).toEqual({ ok: false, code: 'recover-first' })
    expect([(await w.L.inner.read()).version, w.L.post, w.L.D.asked !== null]).toEqual([before, null, true])
    // the request is still shown: the human says so, and confirms it
    w.L.D.recovered = true
    const posted = new Promise<void>((ok) => { w.L.posted = ok })
    void w.L.D.confirmLogin()
    await posted
    expect(heldFor((await w.L.inner.read()).state, w.did)).not.toBe(null)
  })

  test('a removed phone does not stand in the way of a login the laptop holds: no word is asked for', async () => {
    const w = await world(0x52)
    expect((await logIn(w, 'T')).handed.kind).toBe('login')
    await w.T.D.noteLogins(); w.L.D.learn(w.T.D); await w.L.D.step(w.now())
    w.L.D.removed = true
    expect((await logIn(w, 'L')).handed.kind).toBe('login')
    expect(w.app.accounts.size).toBe(1)
  })

  test('the entry is written once: a device that runs again twice, and notes again, holds one entry `login`', async () => {
    const w = await world(0x53)
    expect((await logIn(w, 'T')).handed.kind).toBe('login')
    await w.T.restart()
    // two calls at once: one entry
    expect((await Promise.all([w.T.D.noteLogins(), w.T.D.noteLogins()])).map((e) => e.length)).toEqual([1, 0])
    await w.T.restart(); expect((await w.T.D.noteLogins()).length).toBe(0)
    expect([...w.T.D.entries.keys()]).toEqual(['T.login'])
    // and a device that took the identifier over writes none of its own
    w.L.D.learn(w.T.D); await w.L.D.step(w.now())
    expect([(await w.L.D.noteLogins()).length, [...w.L.D.entries.keys()]]).toEqual([0, ['T.login']])
  })

  test('a service out of reach: the entry stays open and nothing is judged; when the service is back, the same entry is applied', async () => {
    const w = await world(0x54)
    expect((await logIn(w, 'T')).handed.kind).toBe('login')
    await w.T.D.noteLogins(); w.L.D.learn(w.T.D)
    w.down = true
    expect(await w.L.D.step(w.now())).toMatchObject({ entry: 'T.login', waits: 'service-unreachable' })
    expect([w.L.D.open(), heldFor((await w.L.inner.read()).state, w.did)]).toEqual([['T.login'], null])
    w.down = false
    expect((await w.L.D.step(w.now())).waits).toBe(undefined)
    expect([w.L.D.open(), w.L.D.judged.get('T.login')?.kind]).toEqual([[], 'adopted'])
  })

  test('an entry that is not taken is judged once and stays a record: another person\'s identifier in a sister\'s entry changes nothing', async () => {
    const w = await world(0x55), other = await world(0x56)
    expect((await logIn(other, 'T')).handed.kind).toBe('login')
    await other.T.D.noteLogins(); w.L.D.learn(other.T.D)
    await w.L.D.step(w.now())
    expect([w.L.D.judged.get('T.login'), w.L.D.open(), heldFor((await w.L.inner.read()).state, w.did)]).toEqual([{ kind: 'refused', why: 'not-own-keys' }, [], null])
  })

  test('an entry that only names an identifier does not stand for the device\'s own: the laptop writes its entry beside a learned one that carries no log of its own, judged or not, whoever it names as its writer', async () => {
    for (const [judge, writer, written] of [[false, 'T', 'L.login'], [true, 'T', 'L.login'], [false, 'L', 'L.login#2'], [true, 'L', 'L.login#2']] as const) {
      const w = await world(0x57)
      expect((await logIn(w, 'L')).handed.kind).toBe('login')
      const mine = heldFor((await w.L.inner.read()).state, w.did)
      // from a sister, or from anyone: the laptop's identifier as a name, and no log anyone can use
      const forged = { id: `${writer}.login`, writer, n: 1, deps: [], body: { kind: 'login', hint: { service: w.did, head: { versions: 1, versionId: '1-x' }, log: [{ state: { id: mine } }], index: 0 } } }
      w.L.D.learn({ entries: new Map([[forged.id, forged]]) } as any)
      if (judge) await w.L.D.step(w.now())
      expect([judge, writer, (await w.L.D.noteLogins()).map((e) => e.id)]).toEqual([judge, writer, [written]])
    }
  })

  test('an entry that waits for its service does not hold up the entry after it', async () => {
    const w = await world(0x58), other = await world(0x59)
    expect((await logIn(w, 'T')).handed.kind).toBe('login')
    await w.T.D.noteLogins(); w.L.D.learn(w.T.D)
    // a second entry, sorted after the first: for a service that cannot be reached from here
    expect((await logIn(other, 'T')).handed.kind).toBe('login')
    const [far] = await other.T.D.noteLogins()
    const early = { ...far!, id: 'A.login', writer: 'A', body: { kind: 'login', hint: { ...(far!.body as any).hint, service: 'did:webvh:QmV6hw5kW56dyYSsa6yWZFtimmwodq1DYqbCYcsSMCvZDr:elsewhere.example' } } }
    w.L.D.entries.set(early.id, early as any)
    expect(await w.L.D.step(w.now())).toMatchObject({ entry: 'T.login' })
    expect([w.L.D.open(), w.L.D.judged.get('T.login')?.kind]).toEqual([['A.login'], 'adopted'])
    expect(await w.L.D.step(w.now())).toMatchObject({ entry: 'A.login', waits: 'service-unreachable' })
  })
})
