// The reading of the background probe's logs (src/lab/hintergrund-android/judge.ts). The checks run as one table over
// a given copy of the module, so that altered copies of judge.ts can be put through the same table and must fail it.
import { readFileSync } from 'node:fs'
import { transformWithEsbuild } from 'vite'
import { describe, expect, it } from 'vitest'
import * as judge from '../src/lab/hintergrund-android/judge'
import type { DeviceEntry, Log, Sample, State } from '../src/lab/hintergrund-android/judge'

type Judge = Pick<typeof judge, 'judgeScene' | 'conclude' | 'SITUATIONS'>
const STEPS = ['start', 'key', 'js', 'webcrypto', 'signin', 'status', 'fetch', 'notified', 'end']
const SCENES = ['background', 'killed', 'locked', 'swiped', 'doze', 'window', 'stopped']
const NEW = ['killed', 'swiped', 'doze', 'window', 'stopped'], LOCKED = ['locked', 'doze', 'window'], ENDED = ['killed', 'doze', 'window', 'stopped']
const OLD_PID = 100, NEW_PID = 200, SET = 10_000, DUE = 40_000, RUN = 40_100, END = 40_900

/** One sample every half second, as the device looks in `scene`: opened and scheduled at 1 s, in the situation from
 *  10 s on, the job's process there from `born` on. */
function samples(scene: string, to: number, born = Infinity): Sample[] {
  return Array.from({ length: Math.ceil((to - 1000) / 500) }, (_, i): Sample => {
    const from = 1000 + i * 500, set = from >= SET, ended = NEW.includes(scene) && set
    return { kind: 'sample', scene, from, up: from + 500, front: !set, locked: set && LOCKED.includes(scene), task: !(set && scene === 'swiped'), stopped: set && scene === 'stopped' && from < born,
      pid: from >= born ? (ended ? NEW_PID : OLD_PID) : ended ? null : OLD_PID, deep: !set || !['doze', 'window'].includes(scene) ? 'ACTIVE' : scene === 'window' && from >= born ? 'IDLE_MAINTENANCE' : 'IDLE' }
  })
}
/** A log in which `scene` reached all seven stages. */
function green(scene: string): Log {
  const locked = LOCKED.includes(scene), state: State = { locked, idle: scene === 'doze', screen: !locked, visible: false }, fresh = NEW.includes(scene)
  const more: Record<string, Partial<DeviceEntry>> = { status: { count: 1 }, fetch: { ids: ['m1'] }, notified: { postedAt: 1_040_790 }, end: { why: 'all steps made' } }
  return {
    device: [
      { kind: 'scheduled', scene, up: 1000, at: 1_001_000, process: 'p1', pid: OLD_PID, state: { locked: false, idle: false, screen: true, visible: true }, dueUp: DUE },
      ...STEPS.map((kind, i): DeviceEntry => ({ kind, scene, up: RUN + i * 100, at: 1_000_000 + RUN + i * 100, process: fresh ? 'p2' : 'p1', pid: fresh ? NEW_PID : OLD_PID, state: { ...state }, run: 'r1', outcome: 'yes', ...more[kind] })),
    ],
    laptop: [{ kind: 'deposit', scene, up: 900, id: 'm1' }, ...samples(scene, 42_000, DUE), { kind: 'watched', scene, up: 42_000 }],
  }
}
/** The same, but the job never started. */
function silent(scene: string): Log {
  const g = green(scene)
  return { device: g.device.slice(0, 1), laptop: [g.laptop[0]!, ...samples(scene, 106_000), { kind: 'watched', scene, up: 106_000 }] }
}
const at = (l: Log, kind: string) => l.device.find((e) => e.kind === kind)!
const drop = (l: Log, kind: string) => { l.device = l.device.filter((e) => e.kind !== kind); l.laptop = l.laptop.filter((e) => e.kind !== kind) }
const each = (l: Log, when: (s: Sample) => boolean, f: (s: Sample) => void) => { for (const e of l.laptop) if (e.kind === 'sample' && when(e)) f(e) }
const within = (s: Sample) => s.up > RUN && s.from < END, always = () => true, ran = (l: Log) => l.device.filter((e) => e.run)

interface Case { name: string, scene: string, log: Log, first: [number, judge.Verdict] | null, why?: RegExp, end?: judge.Verdict, all?: boolean }
const change = (name: string, scene: string, f: (l: Log) => void, first: Case['first'], why?: RegExp, end?: judge.Verdict): Case => { const log = green(scene); f(log); return { name, scene, log, first, why, end } }
/** The situation is not shown: no stage may get a yes or a no. */
const unshown = (name: string, scene: string, log: Log, f: (l: Log) => void, why?: RegExp): Case => { f(log); return { name: `${scene}: ${name}`, scene, log, first: [1, 'undetermined'], why, end: 'undetermined', all: true } }

/** What each situation rests on: fields of the samples, and what the device says itself. */
type Field = 'deep' | 'locked' | 'pid' | 'task' | 'front' | 'stopped'
const FIELDS: Field[] = ['deep', 'locked', 'pid', 'task', 'front', 'stopped']
const RESTS: Record<string, Field[]> = { background: ['front', 'pid', 'task'], killed: ['front', 'pid'], locked: ['front', 'locked'], swiped: ['front', 'task'], doze: ['front', 'locked', 'pid', 'deep'], window: ['front', 'locked', 'pid', 'deep'], stopped: ['front', 'stopped', 'pid'] }
const SAYS: Record<string, string[]> = { background: ['visible', 'process', 'pid'], killed: ['visible', 'process', 'pid'], locked: ['visible', 'locked'], swiped: ['visible'], doze: ['visible', 'locked', 'idle', 'process', 'pid'], window: ['visible', 'locked', 'idle', 'process', 'pid'], stopped: ['visible', 'process', 'pid'] }
const turn = (s: Sample, f: Field) => {
  if (f === 'deep') s.deep = s.deep === 'ACTIVE' ? 'IDLE' : 'ACTIVE'
  else if (f === 'pid') s.pid = s.pid === null ? OLD_PID : null
  else s[f] = !s[f]
}
const turnSaid = (e: DeviceEntry, f: string) => {
  if (f === 'process') e.process = e.process === 'p1' ? 'p2' : 'p1'
  else if (f === 'pid') e.pid = e.pid === OLD_PID ? NEW_PID : OLD_PID
  else { const s = e.state as unknown as Record<string, boolean>; s[f] = !s[f] }
}
const EVIDENCE: Case[] = SCENES.flatMap((s) => [
  ...RESTS[s]!.flatMap((f) => [
    unshown(`${f} missing from every sample`, s, green(s), (l) => each(l, always, (x) => { delete x[f] })),
    unshown(`${f} the other way in every sample`, s, green(s), (l) => each(l, always, (x) => turn(x, f))),
    unshown(`no start, ${f} missing from every sample`, s, silent(s), (l) => each(l, always, (x) => { delete x[f] })),
    unshown(`no start, ${f} the other way in every sample`, s, silent(s), (l) => each(l, always, (x) => turn(x, f))),
    unshown(`no start, ${f} missing once while waiting`, s, silent(s), (l) => each(l, (x) => x.from === 70_000, (x) => { delete x[f] })),
    unshown(`no start, ${f} the other way once while waiting`, s, silent(s), (l) => each(l, (x) => x.from === 70_000, (x) => turn(x, f))),
    ...(f === 'stopped' ? [] : [
      unshown(`${f} the other way in the last sample before the start`, s, green(s), (l) => each(l, (x) => x.up === DUE, (x) => turn(x, f))),
      unshown(`${f} missing after the run`, s, green(s), (l) => each(l, (x) => x.from >= END, (x) => { delete x[f] })),
      unshown(`${f} missing during the run`, s, green(s), (l) => each(l, within, (x) => { delete x[f] })),
      unshown(`${f} the other way during the run`, s, green(s), (l) => each(l, within, (x) => turn(x, f))),
    ]),
  ]),
  ...SAYS[s]!.flatMap((f) => [
    ...STEPS.map((k) => unshown(`${f} said the other way at "${k}"`, s, green(s), (l) => turnSaid(at(l, k), f))),
    ...(f === 'process' || f === 'pid' ? [] : [unshown(`${f} not said at "end"`, s, green(s), (l) => { delete (at(l, 'end').state as Partial<State>)[f as keyof State] })]),
  ]),
  ...FIELDS.filter((f) => !RESTS[s]!.includes(f)).map((f): Case => { const log = green(s); each(log, always, (x) => { delete x[f] }); return { name: `${s}: ${f} is not needed`, scene: s, log, first: null, end: 'yes' } }),
  unshown('no sample during the run', s, green(s), (l) => { l.laptop = l.laptop.filter((x) => x.kind !== 'sample' || !within(x)) }, /no sample/),
  unshown('no sample after the run', s, green(s), (l) => { l.laptop = l.laptop.filter((x) => x.kind !== 'sample' || x.from < END) }, /no sample after/),
  unshown('no sample before the start', s, green(s), (l) => { l.laptop = l.laptop.filter((x) => x.kind !== 'sample' || x.up > RUN) }),
  unshown('the last sample before the start is old', s, green(s), (l) => { l.laptop = l.laptop.filter((x) => x.kind !== 'sample' || x.up <= 30_000 || x.from >= RUN) }, /more than 5 s/),
  unshown('no start, a hole in the samples', s, silent(s), (l) => { l.laptop = l.laptop.filter((x) => x.kind !== 'sample' || x.from < 60_000 || x.from > 66_000) }, /more than 5 s/),
  unshown('no start, the samples end early', s, silent(s), (l) => { l.laptop = l.laptop.filter((x) => x.kind !== 'sample' || x.from < 90_000) }, /more than 5 s/),
])

const failed = (kind: string, code: string, outcome: 'no' | 'open' = 'no') => (l: Log) => {
  Object.assign(at(l, kind), { outcome, code, why: 'x' })
  for (const k of STEPS.slice(STEPS.indexOf(kind) + 1, -1)) drop(l, k)
  drop(l, 'deposit')
}
const emptied = (l: Log) => { at(l, 'status').count = 0; at(l, 'fetch').ids = []; drop(l, 'notified'); drop(l, 'deposit') }

const CASES: Case[] = [
  ...SCENES.map((s): Case => ({ name: `${s}: all seven`, scene: s, log: green(s), first: null, end: 'yes' })),
  ...EVIDENCE,
  // one kind of entry taken out of a green log
  ...([['scheduled', 1], ['sample', 1], ['start', 1], ['key', 2], ['js', 3], ['webcrypto', 4], ['signin', 5], ['status', 6], ['fetch', 6], ['deposit', 6], ['notified', 7], ['end', 7], ['watched', 1]] as const)
    .map(([kind, stage]) => change(`without "${kind}"`, 'killed', (l) => drop(l, kind), [stage, 'undetermined'], kind === 'sample' ? /not shown/ : kind === 'start' ? /less than/ : /^not run/, 'undetermined')),
  // a step that said no, and one that said nothing
  ...([['key', 2], ['js', 3], ['webcrypto', 4], ['signin', 5], ['status', 6], ['fetch', 6], ['notified', 7]] as const).flatMap(([kind, stage]) => [
    change(`"${kind}" says no`, 'background', (l) => { Object.assign(at(l, kind), { outcome: 'no', why: 'x' }) }, [stage, 'no'], /^x$/, 'no'),
    change(`"${kind}" is open`, 'background', (l) => { Object.assign(at(l, kind), { outcome: 'open', why: 'x' }) }, [stage, 'undetermined'], /^x$/, 'undetermined'),
    change(`"${kind}" without an outcome`, 'background', (l) => { delete at(l, kind).outcome }, [stage, 'undetermined']),
    change(`"${kind}" twice`, 'background', (l) => { l.device.push({ ...at(l, kind) }) }, [stage, 'undetermined'], /2 times/),
    change(`"${kind}" of another run`, 'background', (l) => { at(l, kind).run = 'r0' }, [stage, 'undetermined'], /^not run/),
  ]),
  // the two logs of the review of 1b1148e
  unshown('Doze before the start, and awake during the run', 'window', green('window'), (l) => each(l, (x) => x.from >= DUE, (x) => { x.deep = 'ACTIVE' }), /maintenance window was not shown/),
  unshown('no start, and the process ran all the time', 'doze', silent('doze'), (l) => each(l, always, (x) => { x.pid = OLD_PID }), /not seen gone/),
  // the process
  unshown('its process was never seen running', 'killed', green('killed'), (l) => each(l, (x) => x.from < DUE, (x) => { x.pid = null }), /not seen running/),
  unshown('its process was never seen gone', 'killed', green('killed'), (l) => each(l, (x) => x.pid === null, (x) => { x.pid = OLD_PID }), /not seen gone/),
  unshown('adb saw a third process during the run', 'killed', green('killed'), (l) => each(l, within, (x) => { x.pid = 300 }), /ended/),
  unshown('the old process again after the run', 'killed', green('killed'), (l) => each(l, (x) => x.from >= END, (x) => { x.pid = OLD_PID }), /after the run/),
  unshown('looks before the scheduling show nothing', 'killed', green('killed'), (l) => { l.device[0]!.up = 9000 + 1000 }, /not seen running/),
  unshown('Doze was never seen before the window', 'window', green('window'), (l) => each(l, always, (x) => { if (x.deep === 'IDLE') x.deep = 'IDLE_MAINTENANCE' }), /not seen in Doze/),
  unshown('the app was never among the recent ones', 'swiped', green('swiped'), (l) => each(l, always, (x) => { x.task = false }), /recent/),
  change('a process started for the job just before it writes', 'killed', (l) => each(l, (x) => x.up > 39_000 && x.up <= RUN, (x) => { x.pid = NEW_PID }), null, undefined, 'yes'),
  ...ENDED.filter((s) => s !== 'window').map((s) => unshown('no start, but a process while waiting', s, silent(s), (l) => each(l, (x) => x.from >= 70_000, (x) => { x.pid = 300 }), /while waiting/)),
  unshown('no start, one sample that took ten seconds', 'doze', silent('doze'), (l) => { l.laptop = l.laptop.filter((x) => x.kind !== 'sample' || x.from <= 60_000 || x.from >= 70_000); each(l, (x) => x.from === 60_000, (x) => { x.up = 70_000 }) }, /more than 5 s/),
  // the message
  change('an empty mailbox', 'background', (l) => { at(l, 'status').count = 0; at(l, 'fetch').ids = [] }, [6, 'no'], /not among/),
  change('another message', 'background', (l) => { at(l, 'fetch').ids = ['m2'] }, [6, 'no'], /not among/),
  change('status and fetch differ', 'background', (l) => { at(l, 'status').count = 2 }, [6, 'undetermined'], /counts 2/),
  change('a status without its count', 'background', (l) => { delete at(l, 'status').count }, [6, 'undetermined']),
  // the notification
  change('posted before the run', 'background', (l) => { at(l, 'notified').postedAt = 1_030_000 }, [7, 'undetermined'], /outside/),
  change('posted after the run', 'background', (l) => { at(l, 'notified').postedAt = 1_099_000 }, [7, 'undetermined'], /outside/),
  change('posted without a time', 'background', (l) => { delete at(l, 'notified').postedAt }, [7, 'undetermined'], /no time/),
  // no start
  unshown('no start', 'window', silent('window'), () => {}, /maintenance window was not shown/),
  ...SCENES.filter((s) => s !== 'window').map((s): Case => ({ name: `${s}: no start`, scene: s, log: silent(s), first: [1, 'no'], why: /no start within 66 s/, end: 'no' })),
  ...SCENES.filter((s) => s !== 'window').map((s): Case => { const log = silent(s); log.device.push(...ran(green(s)).map((e) => ({ ...e, up: e.up + 70_000, at: e.at + 70_000 }))); return { name: `${s}: a start after the watch`, scene: s, log, first: [1, 'no'], end: 'no' } }),
  ...([
    ['no end of the watch', (l) => drop(l, 'watched'), /^not run/],
    ['watched too briefly', (l) => { l.laptop.at(-1)!.up = 99_000 }, /less than 60 s/],
    ['the entry of another scene', (l) => { l.device[0]!.scene = 'killed' }, /^not run/],
  ] as [string, (l: Log) => void, RegExp][]).map(([name, f, why]): Case => { const log = silent('doze'); f(log); return { name: `no start: ${name}`, scene: 'doze', log, first: [1, 'undetermined'], why } }),
  // the controls: only the one no they were made for counts
  change('no-mail: empty', 'no-mail', emptied, [6, 'no'], /empty/, 'yes'),
  change('no-key: no key', 'no-key', failed('key', 'no-key'), [2, 'no'], /x/, 'yes'),
  change('no-mail: passed', 'no-mail', () => {}, null, undefined, 'no'),
  change('no-mail: the status of another account', 'no-mail', failed('status', 'foreign'), [6, 'no'], /x/, 'no'),
  change('no-mail: a message of another account', 'no-mail', failed('fetch', 'foreign'), [6, 'no'], /x/, 'no'),
  change('no-mail: the status was refused', 'no-mail', failed('status', 'refused'), [6, 'no'], /x/, 'no'),
  change('no-mail: the fetch was refused', 'no-mail', failed('fetch', 'refused'), [6, 'no'], /x/, 'no'),
  change('no-mail: the deadline passed', 'no-mail', failed('status', '', 'open'), [6, 'undetermined'], /x/, 'undetermined'),
  change('no-mail: the deadline of the fetch passed', 'no-mail', failed('fetch', '', 'open'), [6, 'undetermined'], /x/, 'undetermined'),
  change('no-mail: no fetch', 'no-mail', (l) => { emptied(l); drop(l, 'fetch') }, [6, 'undetermined'], /^not run/, 'undetermined'),
  change('no-mail: a message was deposited after all, and lost', 'no-mail', (l) => { const d = l.laptop[0]!; emptied(l); l.laptop.unshift(d) }, [6, 'no'], /not among/, 'no'),
  change('no-mail: empty, but a notification', 'no-mail', (l) => { const n = at(l, 'notified'); emptied(l); l.device.push(n) }, [6, 'no'], /empty/, 'no'),
  change('no-mail: the sign-in was refused', 'no-mail', failed('signin', 'refused'), [5, 'no'], /x/, 'no'),
  change('no-key: the key could not be read', 'no-key', failed('key', 'unreadable'), [2, 'no'], /x/, 'no'),
  change('no-key: the right code at the wrong stage', 'no-key', failed('signin', 'no-key'), [5, 'no'], /x/, 'no'),
  change('no-key: a no without its code', 'no-key', (l) => { failed('key', '')(l); delete at(l, 'key').code }, [2, 'no'], /x/, 'no'),
  change('no-key: without an entry of the key', 'no-key', (l) => drop(l, 'key'), [2, 'undetermined'], /^not run/, 'undetermined'),
  { ...unshown('the app was open', 'no-key', green('no-key'), (l) => { failed('key', 'no-key')(l); each(l, always, (x) => { x.front = true }) }) },
]

/** What of the table a copy of judge.ts gets wrong. */
function failures(j: Judge): string[] {
  return CASES.flatMap((c) => {
    let r, end
    try { r = j.judgeScene(structuredClone(c.log), c.scene); end = j.conclude(r) } catch (e) { return [`${c.name}: threw ${e}`] }
    const first = r.stages.find((s) => s.verdict !== 'yes')
    if (c.all && r.stages.some((s) => s.verdict !== 'undetermined')) return [`${c.name}: ${r.stages.map((s) => s.verdict)}`]
    if (c.first ? first?.stage !== c.first[0] || first.verdict !== c.first[1] || (c.why && !c.why.test(first.why)) : first) return [`${c.name}: ${JSON.stringify(first)}`]
    return c.end && end.verdict !== c.end ? [`${c.name}: ${end.verdict}, ${end.text}`] : []
  })
}

/** Altered copies: what is replaced, by what. Each must fail the table. */
const MUTANTS: [string, string][] = [
  ["(s) => (s.front === false ? null", '() => (true ? null'],
  ["s.front === false", '!s.front'],
  ["e.state.visible === false ? null", 'true ? null'],
  ["e.state.visible === false", '!e.state.visible'],
  ["s.pid === p.old && s.task === true ?", 's.task === true ?'],
  ["s.pid === p.old && s.task === true ?", 's.pid === p.old ?'],
  ["s.pid !== undefined && s.pid !== p.old", 's.pid !== p.old'],
  ["s.pid !== undefined && s.pid !== p.old", 's.pid !== undefined'],
  ["(w !== 'waiting' || s.pid === null)", 'true'],
  ["(w !== 'run' || (s.pid !== null && s.pid === p.now))", 'true'],
  ["[(s, p) => s.pid === p.old, 'the old", "[() => true, 'the old"],
  ["[(s) => s.pid === null, 'the process", "[() => true, 'the process"],
  ["e.process !== j.process && e.pid !== j.pid", 'e.pid !== j.pid'],
  ["e.process !== j.process && e.pid !== j.pid", 'e.process !== j.process'],
  ["e.process === j.process && e.pid === j.pid", 'e.pid === j.pid'],
  ["e.process === j.process && e.pid === j.pid", 'e.process === j.process'],
  ["s.locked === true ? null", 's.locked !== false ? null'],
  ["e.state.locked === true ? null", 'true ? null'],
  ["(s.task === false ? null", '(!s.task ? null'],
  ["[(s) => s.task === true, 'the app", "[() => true, 'the app"],
  ["(s.deep === 'IDLE' ? null", '(true ? null'],
  ["e.state.idle === true ? null", 'true ? null'],
  ["e.state.idle === false ? null", 'true ? null'],
  ["(w === 'before' && s.deep === 'IDLE')", "s.deep === 'IDLE'"],
  ["s.deep === 'IDLE_MAINTENANCE' ||", 'true ||'],
  ["[(s) => s.deep === 'IDLE', 'the device was not seen", "[() => true, 'the device was not seen"],
  ["w !== 'waiting' || s.stopped === true", 'true'],
  ["[(s) => s.stopped === true && s.pid === null, 'the app", "[() => true, 'the app"],
  ["!prior.some((x) => f(x, pids))", 'false'],
  ["x.from >= job.up && x.up <= from", 'x.up <= from'],
  ["prior.at(-1)", 'prior.at(0)'],
  ["if (chain[i]!.from - chain[i - 1]!.up > GAP_MS)", 'if (false)'],
  ["!start && to - chain.at(-1)!.up > GAP_MS", 'false'],
  ["e.up - e.from <= GAP_MS", 'true'],
  ["if (start && !after) return", 'if (false) return'],
  ["if (off) return `${off} before the", 'if (false) return `${off} before the'],
  ["if (off && !(start && x.from < from", 'if (off && !(start'],
  ["if (off && !(start", 'if (false && !(start'],
  ["if (start && !touching.some", 'if (false && !touching.some'],
  ["if (off) return `${off} after the run`", ''],
  ["if (no) return `${no} at", 'if (false) return `${no} at'],
  ["for (const e of run) {", 'for (const e of run.slice(0, 1)) {'],
  [" || e.up <= until", ' || true'],
  ["if (until === undefined) return", 'if (false) return'],
  ["!start && until < job.dueUp + PATIENCE_MS", 'false'],
  ["if (off) return Array.from", 'if (false) return Array.from'],
  ["(e) => e.run === start.run", '() => true'],
  ["(e) => e.scene === scene && (until", '(e) => (until'],
  ["if (es.length > 1)", 'if (false)'],
  ["e.outcome === 'yes' ? ['yes', ''] : e.outcome === 'no'", "e.outcome !== 'no' ? ['yes', ''] : e.outcome === 'no'"],
  ["if (r[0] !== 'yes') return r", ''],
  ["count !== ids.length", 'false'],
  ["count === 0 ? ['no', 'nothing", "true ? ['no', 'nothing"],
  ["if (!deposits.length) return", 'if (count === 0) return'],
  ["ids.includes(d.id)", 'true'],
  ["if (!end) return notRun('no end", "if (false) return notRun('no end"],
  ["e.postedAt >= start.at", 'true'],
  ["e.postedAt <= end.at", 'true'],
  ["first.stage === control.stage && ", ''],
  ["first.code === control.code", 'true'],
  [" && rest.every((x) => x.verdict === 'undetermined')", ''],
  ["if (first?.verdict === 'undetermined')", 'if (false)'],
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
