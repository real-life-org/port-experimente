// The reading of the background probe's logs (src/lab/hintergrund-android/judge.ts). The checks run as one table over
// a given copy of the module, so that altered copies of judge.ts can be put through the same table and must fail it.
import { readFileSync } from 'node:fs'
import { transformWithEsbuild } from 'vite'
import { describe, expect, it } from 'vitest'
import * as judge from '../src/lab/hintergrund-android/judge'
import type { DeviceEntry, LaptopEntry, Log, State } from '../src/lab/hintergrund-android/judge'

type Judge = Pick<typeof judge, 'judgeScene' | 'conclude' | 'SITUATIONS'>
const STEPS = ['start', 'key', 'js', 'webcrypto', 'signin', 'status', 'fetch', 'notified', 'end']
const SCENES = ['background', 'killed', 'locked', 'swiped', 'doze', 'window', 'stopped']

/** A log in which `scene` reached all seven stages. */
function green(scene: string): Log {
  const locked = ['locked', 'doze', 'window'].includes(scene), idle = scene === 'doze'
  const state: State = { locked, idle, screen: !locked, visible: false }, same = ['background', 'locked', 'swiped'].includes(scene)
  const e = (kind: string, up: number, more: Partial<DeviceEntry> = {}): DeviceEntry => ({ kind, scene, up, at: 1_000_000 + up, process: same ? 'p1' : 'p2', state: { ...state }, run: 'r1', outcome: 'yes', ...more })
  const s = (up: number): LaptopEntry => ({ kind: 'sample', scene, up, deep: scene === 'window' ? 'IDLE_MAINTENANCE' : idle ? 'IDLE' : 'ACTIVE', locked, stopped: scene === 'stopped', task: scene !== 'swiped', alive: same })
  return {
    device: [
      { kind: 'scheduled', scene, up: 1000, at: 1_001_000, process: 'p1', state: { ...state, visible: true }, dueUp: 40_000 },
      ...STEPS.map((k, i) => e(k, 40_100 + i * 100, { status: { count: 1 }, fetch: { ids: ['m1'] }, notified: { postedAt: 1_040_790 }, end: { why: 'all steps made' } }[k])),
    ],
    laptop: [{ kind: 'deposit', scene, up: 900, state: 'stored', id: 'm1' }, s(20_000), s(39_900), s(41_500), { kind: 'watched', scene, up: 42_000 }],
  }
}
/** The same, but the job never started. */
function silent(scene: string): Log {
  const g = green(scene), s = g.laptop[2]!
  return { device: g.device.slice(0, 1), laptop: [g.laptop[0]!, g.laptop[1]!, { ...s, up: 41_000 }, { ...s, up: 105_000 }, { kind: 'watched', scene, up: 105_500 }] }
}
const at = (l: Log, kind: string) => l.device.find((e) => e.kind === kind)!
const drop = (l: Log, kind: string) => { l.device = l.device.filter((e) => e.kind !== kind); l.laptop = l.laptop.filter((e) => e.kind !== kind) }

interface Case { name: string, scene: string, log: Log, first: [number, judge.Verdict] | null, why?: RegExp, end?: judge.Verdict }
const change = (name: string, scene: string, f: (l: Log) => void, first: Case['first'], why?: RegExp, end?: judge.Verdict): Case => { const log = green(scene); f(log); return { name, scene, log, first, why, end } }

const CASES: Case[] = [
  ...SCENES.map((s): Case => ({ name: `${s}: all seven`, scene: s, log: green(s), first: null, end: 'yes' })),
  // one kind of entry taken out of a green log
  ...([['scheduled', 1], ['sample', 1], ['start', 1], ['key', 2], ['js', 3], ['webcrypto', 4], ['signin', 5], ['status', 6], ['fetch', 6], ['deposit', 6], ['notified', 7], ['end', 7], ['watched', 1]] as const)
    .map(([kind, stage]) => change(`without "${kind}"`, 'killed', (l) => drop(l, kind), [stage, 'undetermined'], kind === 'sample' ? /nothing shows/ : kind === 'start' ? /the situation is not shown|less than/ : /^not run/, 'undetermined')),
  // a step that said no, and one that said nothing
  ...([['key', 2], ['js', 3], ['webcrypto', 4], ['signin', 5], ['status', 6], ['fetch', 6], ['notified', 7]] as const).flatMap(([kind, stage]) => [
    change(`"${kind}" says no`, 'background', (l) => { Object.assign(at(l, kind), { outcome: 'no', why: 'x' }) }, [stage, 'no'], /^x$/, 'no'),
    change(`"${kind}" is open`, 'background', (l) => { Object.assign(at(l, kind), { outcome: 'open', why: 'x' }) }, [stage, 'undetermined'], /^x$/, 'undetermined'),
    change(`"${kind}" without an outcome`, 'background', (l) => { delete at(l, kind).outcome }, [stage, 'undetermined']),
    change(`"${kind}" twice`, 'background', (l) => { l.device.push({ ...at(l, kind) }) }, [stage, 'undetermined'], /2 times/),
    change(`"${kind}" with the app open`, 'background', (l) => { at(l, kind).state.visible = true }, [stage, 'undetermined'], /open/),
    change(`"${kind}" with the device unlocked`, 'locked', (l) => { at(l, kind).state.locked = false }, [stage, 'undetermined'], /not locked/),
    change(`"${kind}" outside Doze`, 'doze', (l) => { at(l, kind).state.idle = false }, [stage, 'undetermined'], /not in Doze/),
    change(`"${kind}" with Doze in force`, 'window', (l) => { at(l, kind).state.idle = true }, [stage, 'undetermined'], /in force/),
    change(`"${kind}" of another run`, 'background', (l) => { at(l, kind).run = 'r0' }, [stage, 'undetermined'], /^not run/),
  ]),
  // the situation before the start, as the laptop saw it
  change('killed, but it was running', 'killed', (l) => { for (const s of l.laptop) if (s.kind === 'sample') s.alive = true }, [1, 'undetermined'], /was running/),
  change('killed, and nothing says whether it ran', 'killed', (l) => { for (const s of l.laptop) delete s.alive }, [1, 'undetermined']),
  change('killed, but the same process', 'killed', (l) => { for (const e of l.device) e.process = 'p1' }, [1, 'undetermined'], /still running/),
  change('background, but not running', 'background', (l) => { for (const s of l.laptop) s.alive = false }, [1, 'undetermined'], /not in the background/),
  change('background, but no task', 'background', (l) => { for (const s of l.laptop) s.task = false }, [1, 'undetermined'], /not in the background/),
  change('background, but a new process', 'background', (l) => { for (const e of l.device) if (e.run) e.process = 'p2' }, [1, 'undetermined'], /another process/),
  change('locked, but not seen from outside', 'locked', (l) => { for (const s of l.laptop) delete s.locked }, [1, 'undetermined']),
  change('swiped, but still a task', 'swiped', (l) => { for (const s of l.laptop) s.task = true }, [1, 'undetermined'], /recent/),
  change('stopped, but not by force', 'stopped', (l) => { for (const s of l.laptop) s.stopped = false }, [1, 'undetermined'], /by force/),
  change('window, but Doze never came', 'window', (l) => { for (const s of l.laptop) s.deep = 'ACTIVE' }, [1, 'undetermined']),
  change('the last look before the start counts', 'doze', (l) => { l.laptop[2]!.deep = 'ACTIVE' }, [1, 'undetermined']),
  change('a process that ended and is started for the job', 'killed', (l) => { l.laptop[2]!.alive = true }, null, undefined, 'yes'),
  change('looks after the start show nothing', 'killed', (l) => { l.laptop.splice(1, 2) }, [1, 'undetermined'], /nothing shows/),
  change('looks before the scheduling show nothing', 'killed', (l) => { l.laptop.splice(2, 1); l.laptop[1]!.up = 500 }, [1, 'undetermined'], /nothing shows/),
  // the message
  change('an empty mailbox', 'background', (l) => { at(l, 'status').count = 0; at(l, 'fetch').ids = [] }, [6, 'no'], /empty/),
  change('another message', 'background', (l) => { at(l, 'fetch').ids = ['m2'] }, [6, 'no'], /not among/),
  change('status and fetch differ', 'background', (l) => { at(l, 'status').count = 2 }, [6, 'undetermined'], /counts 2/),
  change('a status without its count', 'background', (l) => { delete at(l, 'status').count }, [6, 'undetermined']),
  // the notification
  change('posted before the run', 'background', (l) => { at(l, 'notified').postedAt = 1_030_000 }, [7, 'undetermined'], /outside/),
  change('posted after the run', 'background', (l) => { at(l, 'notified').postedAt = 1_099_000 }, [7, 'undetermined'], /outside/),
  change('posted without a time', 'background', (l) => { delete at(l, 'notified').postedAt }, [7, 'undetermined'], /no time/),
  // no start
  ...SCENES.map((s): Case => ({ name: `${s}: no start`, scene: s, log: silent(s), first: [1, 'no'], why: /no start within 66 s/, end: 'no' })),
  ...SCENES.map((s): Case => { const log = silent(s); log.device.push(...green(s).device.slice(1).map((e) => ({ ...e, up: e.up + 70_000, at: e.at + 70_000 }))); return { name: `${s}: a start after the watch`, scene: s, log, first: [1, 'no'], end: 'no' } }),
  ...([
    ['no end of the watch', (l) => drop(l, 'watched'), /^not run/],
    ['watched too briefly', (l) => { l.laptop.at(-1)!.up = 99_000; l.laptop[3]!.up = 98_000 }, /less than 60 s/],
    ['Doze ended meanwhile', (l) => { l.laptop[3]!.deep = 'ACTIVE' }, /not in Doze/],
    ['one look only after the due time', (l) => { l.laptop.splice(3, 1) }, /not shown/],
    ['the entry of another scene', (l) => { l.device[0]!.scene = 'killed' }, /^not run/],
  ] as [string, (l: Log) => void, RegExp][]).map(([name, f, why]): Case => { const log = silent('doze'); f(log); return { name: `no start: ${name}`, scene: 'doze', log, first: [1, 'undetermined'], why } }),
  // the controls
  change('no-mail failed at stage 6', 'no-mail', (l) => { at(l, 'status').count = 0; at(l, 'fetch').ids = []; drop(l, 'notified'); drop(l, 'deposit') }, [6, 'no'], /empty/, 'yes'),
  change('no-key failed at stage 2', 'no-key', (l) => { Object.assign(at(l, 'key'), { outcome: 'no', why: 'x' }); for (const k of ['js', 'webcrypto', 'signin', 'status', 'fetch', 'notified']) drop(l, k) }, [2, 'no'], /x/, 'yes'),
  change('no-mail passed', 'no-mail', () => {}, null, undefined, 'no'),
  change('no-mail failed at sign-in', 'no-mail', (l) => { Object.assign(at(l, 'signin'), { outcome: 'no', why: 'x' }) }, [5, 'no'], /x/, 'no'),
  change('no-key without an entry of the key', 'no-key', (l) => drop(l, 'key'), [2, 'undetermined'], /^not run/, 'undetermined'),
]

/** What of the table a copy of judge.ts gets wrong. */
function failures(j: Judge): string[] {
  return CASES.flatMap((c) => {
    let r, end
    try { r = j.judgeScene(structuredClone(c.log), c.scene); end = j.conclude(r) } catch (e) { return [`${c.name}: threw ${e}`] }
    const first = r.stages.find((s) => s.verdict !== 'yes')
    if (c.first ? first?.stage !== c.first[0] || first.verdict !== c.first[1] || (c.why && !c.why.test(first.why)) : first) return [`${c.name}: ${JSON.stringify(first)}`]
    return c.end && end.verdict !== c.end ? [`${c.name}: ${end.verdict}, ${end.text}`] : []
  })
}

/** Altered copies: what is replaced, by what. Each must fail the table. */
const MUTANTS: [string, string][] = [
  ["e.state.visible === false ? null", 'true ? null'],
  ["e.process !== s.process ? null", 'true ? null'],
  ["e.process === s.process ? null", 'true ? null'],
  ["(s.alive && s.task ? null", '(true ? null'],
  ["(s.alive === false ? null", '(!s.alive ? null'],
  ["(s.locked ? null", '(s.locked !== false ? null'],
  ["(s.task === false ? null", '(true ? null'],
  ["(s.deep === 'IDLE' && s.locked ? null", '(true ? null'],
  ["(s.stopped ? null", '(true ? null'],
  ["e.state.idle === true && e.state.locked", 'e.state.locked'],
  ["e.state.idle === false && e.state.locked", 'e.state.locked'],
  ["if (es.length > 1)", 'if (false)'],
  ["return off ? undetermined(`${off} at", 'return false ? undetermined(`${off} at'],
  ["e.outcome === 'yes' ? ['yes', ''] : e.outcome === 'no'", "e.outcome !== 'no' ? ['yes', ''] : e.outcome === 'no'"],
  ["x.up >= job.up && x.up <= start.up", 'x.up >= job.up'],
  ["x.up >= job.up && x.up <= start.up", 'x.up <= start.up'],
  ["last = before.at(-1)", 'last = before.at(0)'],
  ["s.once && before.some", 'before.some'],
  ["s.once && before.some", 'false && before.some'],
  [" || e.up <= until", ' || true'],
  ["if (until === undefined) return", 'if (false) return'],
  ["until < job.dueUp + PATIENCE_MS", 'false'],
  ["held.length < 2 || off", 'off'],
  ["held.length < 2 || off", 'held.length < 2'],
  ["if (e.outcome !== 'yes') return e.outcome", 'if (false) return e.outcome'],
  ["count !== ids.length", 'false'],
  ["if (count === 0)", 'if (false)'],
  ["if (!deposit.length)", 'if (false)'],
  ["ids.includes(d.id!)", 'true'],
  ["if (!end) return notRun('no end", "if (false) return notRun('no end"],
  ["e.postedAt >= start!.at", 'true'],
  ["e.postedAt <= end.at", 'true'],
  ["(e) => e.run === start.run", '() => true'],
  ["(e) => e.scene === scene && (until", '(e) => (until'],
  ["first?.stage === control && first.verdict", 'first && first.verdict'],
  ["first?.stage === control && first.verdict === 'no'", 'first?.stage === control'],
]

describe('background probe: reading the logs', () => {
  it('says of every log in the table what the log shows', () => { expect(failures(judge)).toEqual([]) })
  it('has a reason for every stage that is no yes', () => {
    for (const c of CASES) for (const s of judge.judgeScene(c.log, c.scene).stages) expect(s.verdict === 'yes' || s.why.length > 0, `${c.name}, stage ${s.stage}`).toBe(true)
  })
  it('gives no yes at all to an empty log', () => {
    for (const s of Object.keys(judge.SITUATIONS)) expect(judge.judgeScene({ device: [], laptop: [] }, s).stages.map((x) => x.verdict)).toEqual(Array(7).fill('undetermined'))
  })
  const source = readFileSync(new URL('../src/lab/hintergrund-android/judge.ts', import.meta.url), 'utf8')
  it.each(MUTANTS)('fails the table with %j replaced by %j', async (from, to) => {
    expect(source.split(from).length, 'the replaced text occurs').toBeGreaterThan(1)
    const { code } = await transformWithEsbuild(source.replace(from, () => to), 'judge.ts', { target: 'es2022' })
    const altered = await import(/* @vite-ignore */ `data:text/javascript;base64,${Buffer.from(code).toString('base64')}`) as Judge
    expect(failures(altered)).not.toEqual([])
  })
})
