// The reading of the background probe's logs (src/lab/hintergrund-android/judge.ts). The checks run as one table over
// a given copy of the module, so that altered copies of judge.ts can be put through the same table and must fail it.
import { readFileSync } from 'node:fs'
import { transformWithEsbuild } from 'vite'
import { describe, expect, it } from 'vitest'
import * as judge from '../src/lab/hintergrund-android/judge'
import type { AccountEntry, DeviceEntry, LaptopEntry, Log, Sample, State } from '../src/lab/hintergrund-android/judge'

type Judge = Pick<typeof judge, 'judgeScene' | 'conclude' | 'SITUATIONS'>
const STEPS = ['start', 'net', 'key', 'js', 'webcrypto', 'signin', 'status', 'fetch', 'notified', 'end']
const SCENES = ['background', 'killed', 'locked', 'swiped', 'doze', 'window', 'stopped']
const NEW = ['killed', 'swiped', 'doze', 'window', 'stopped'], LOCKED = ['locked', 'doze', 'window', 'any-network'], ENDED = ['killed', 'doze', 'window', 'stopped']
const OLD_PID = 100, NEW_PID = 200, SET = 10_000, DUE = 40_000, RUN = 40_100, END = 41_000
const watched = (scene: string) => DUE + (['doze', 'stopped'].includes(scene) ? 186_000 : 606_000)

/** One sample every half second, as the device looks in `scene`: opened and scheduled at 1 s, in the situation from
 *  10 s on, the job's process there from `born` on. */
function samples(scene: string, to: number, born = Infinity, step = 500): Sample[] {
  return Array.from({ length: Math.ceil((to - 1000) / step) }, (_, i): Sample => {
    const from = 1000 + i * step, set = from >= SET, ended = NEW.includes(scene) && set
    return { kind: 'sample', scene, from, up: from + step, front: !set, locked: set && LOCKED.includes(scene), task: !(set && scene === 'swiped'), stopped: set && scene === 'stopped' && from < born,
      pid: from >= born ? (ended ? NEW_PID : OLD_PID) : ended ? null : OLD_PID, deep: !set || !['doze', 'window'].includes(scene) ? 'ACTIVE' : scene === 'window' && from >= born ? 'IDLE_MAINTENANCE' : 'IDLE' }
  })
}
/** A log in which `scene` reached all seven stages. */
function green(scene: string): Log {
  const locked = LOCKED.includes(scene), state: State = { locked, idle: scene === 'doze', screen: !locked, visible: false }, fresh = NEW.includes(scene)
  const more: Record<string, Partial<DeviceEntry>> = { net: { net: 'open' }, status: { count: 1 }, fetch: { ids: ['m1'] }, notified: { postedAt: 1_040_790 }, end: { why: 'all steps made' } }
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
  return { device: g.device.slice(0, 1), laptop: [g.laptop[0]!, ...samples(scene, watched(scene), Infinity, 1000), { kind: 'watched', scene, up: watched(scene) }] }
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

/** `kind` ended without reaching the mediator, for the reason `code`. `nets`: what the system said of the network when
 *  the step began, during it, and after it. */
const net = (name: string, scene: string, kind: string, code: string, nets: (DeviceEntry['net'] | undefined)[], first: Case['first'], why: RegExp, end = first![1]): Case => change(`network ${name}`, scene, (l) => {
  failed(kind, code, 'open')(l)
  const e = at(l, kind), first = at(l, 'net'), i = l.device.indexOf(e)
  drop(l, 'net')
  const said = nets.map((n, j) => n && { ...first, up: e.up + [-100, -50, 50][j]!, net: n })
  l.device.splice(i - 2, 2, ...(said[0] ? [said[0]] : []), l.device[i - 2]!, ...(said[1] ? [said[1]] : []), e, ...(said[2] ? [said[2]] : []))
}, first, why, end)

const CASES: Case[] = [
  ...SCENES.map((s): Case => ({ name: `${s}: all seven`, scene: s, log: green(s), first: null, end: 'yes' })),
  ...EVIDENCE,
  // one kind of entry taken out of a green log
  ...([['scheduled', 1], ['sample', 1], ['start', 1], ['key', 2], ['js', 3], ['webcrypto', 4], ['signin', 5], ['status', 6], ['fetch', 6], ['deposit', 6], ['notified', 7], ['end', 7], ['watched', 1]] as const)
    .map(([kind, stage]) => change(`without "${kind}"`, 'killed', (l) => drop(l, kind), [stage, 'undetermined'], kind === 'sample' ? /not shown/ : kind === 'start' ? /less than/ : /^not run/, 'undetermined')),
  // a step that said no, and one that said nothing
  ...([['key', 2], ['js', 3], ['webcrypto', 4], ['signin', 5], ['status', 6], ['fetch', 6], ['notified', 7]] as const).flatMap(([kind, stage]) => [
    change(`"${kind}" says no`, 'background', (l) => { Object.assign(at(l, kind), { outcome: 'no', why: 'x' }); if (kind === 'status') drop(l, 'fetch') }, [stage, 'no'], /^x$/, 'no'),
    change(`"${kind}" is open`, 'background', (l) => { Object.assign(at(l, kind), { outcome: 'open', why: 'x' }); if (kind === 'status') drop(l, 'fetch') }, [stage, 'undetermined'], /^x$/, 'undetermined'),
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
  ...SCENES.filter((s) => s !== 'window').map((s): Case => ({ name: `${s}: no start`, scene: s, log: silent(s), first: [1, 'no'], why: new RegExp(`no start within ${(watched(s) - DUE) / 1000} s`), end: 'no' })),
  ...SCENES.filter((s) => s !== 'window').map((s): Case => { const log = silent(s); log.device.push(...ran(green(s)).map((e) => ({ ...e, up: e.up + 610_000, at: e.at + 610_000 }))); return { name: `${s}: a start after the watch`, scene: s, log, first: [1, 'no'], end: 'no' } }),
  ...([
    ['no end of the watch', (l) => drop(l, 'watched'), /^not run/],
    ['watched too briefly', (l) => { (l.laptop.at(-1) as Sample).up = 219_000 }, /less than 180 s/],
    ['the entry of another scene', (l) => { l.device[0]!.scene = 'killed' }, /^not run/],
    ['watched for a while where a job may be late', (l) => { l.device[0]!.scene = 'locked'; for (const e of l.laptop) e.scene = 'locked' }, /less than 600 s/],
  ] as [string, (l: Log) => void, RegExp][]).map(([name, f, why]): Case => { const log = silent('doze'); f(log); return { name: `no start: ${name}`, scene: log.laptop[0]!.scene, log, first: [1, 'undetermined'], why } }),
  // the network of the app while a step did not reach the mediator
  net('blocked all the time', 'locked', 'signin', 'net', ['blocked'], [5, 'no'], /^no answer, while the system reported the app's network as blocked/),
  net('blocked all the time, noted again', 'locked', 'signin', 'net', ['blocked', 'blocked'], [5, 'no'], /^no answer, while the system/),
  net('blocked from the status on', 'locked', 'status', 'net', ['blocked'], [6, 'no'], /^no answer, while the system/),
  net('blocked, but the step failed for another reason', 'locked', 'signin', '', ['blocked'], [5, 'undetermined'], /^x$/),
  net('open', 'locked', 'signin', 'net', ['open'], [5, 'undetermined'], /^x$/),
  net('none', 'locked', 'signin', 'net', ['none'], [5, 'undetermined'], /none/),
  net('opened during the step', 'locked', 'signin', 'net', ['blocked', 'open'], [5, 'undetermined'], /blocked, then open/),
  net('blocked during the step', 'locked', 'signin', 'net', ['open', 'blocked'], [5, 'undetermined'], /open, then blocked/),
  net('blocked, and open after the step', 'locked', 'signin', 'net', ['blocked', undefined, 'open'], [5, 'no'], /^no answer, while the system/),
  net('open, and blocked after the step', 'locked', 'signin', 'net', ['open', undefined, 'blocked'], [5, 'undetermined'], /^x$/),
  net('not known', 'locked', 'signin', 'net', [], [5, 'undetermined'], /not known/),
  change('blocked before the step, open when it began', 'locked', (l) => { failed('signin', 'net', 'open')(l); at(l, 'net').net = 'blocked'; l.device.splice(4, 0, { ...at(l, 'net'), up: at(l, 'js').up + 10, net: 'open' }) }, [5, 'undetermined'], /^x$/, 'undetermined'),
  // the order of the entries counts where they share a millisecond, and "stopped" is no step
  change('blocked, and open after the step in the same millisecond', 'locked', (l) => { failed('signin', 'net', 'open')(l); at(l, 'net').net = 'blocked'; l.device.splice(l.device.indexOf(at(l, 'signin')) + 1, 0, { ...at(l, 'net'), up: at(l, 'signin').up, net: 'open' }) }, [5, 'no'], /^no answer, while the system/, 'no'),
  change('blocked, and open at the end of the step in the same millisecond', 'locked', (l) => { failed('signin', 'net', 'open')(l); at(l, 'net').net = 'blocked'; l.device.splice(l.device.indexOf(at(l, 'signin')), 0, { ...at(l, 'net'), up: at(l, 'signin').up, net: 'open' }) }, [5, 'undetermined'], /blocked, then open/, 'undetermined'),
  change('open, then blocked, then stopped during the step', 'locked', (l) => { failed('signin', 'net', 'open')(l); const up = at(l, 'webcrypto').up, n = at(l, 'net'); l.device.splice(l.device.indexOf(at(l, 'signin')), 0, { ...n, up: up + 20, net: 'blocked' }, { ...n, kind: 'stopped', up: up + 40, net: undefined }) }, [5, 'undetermined'], /open, then blocked/, 'undetermined'),
  change('open, then blocked twice during the step', 'locked', (l) => { failed('signin', 'net', 'open')(l); const up = at(l, 'webcrypto').up, n = at(l, 'net'); l.device.splice(l.device.indexOf(at(l, 'signin')), 0, { ...n, up: up + 20, net: 'blocked' }, { ...n, up: up + 40, net: 'blocked' }) }, [5, 'undetermined'], /open, then blocked, then blocked/, 'undetermined'),
  change('blocked in another run', 'locked', (l) => { failed('signin', 'net', 'open')(l); Object.assign(at(l, 'net'), { run: 'r0', net: 'blocked' }) }, [5, 'undetermined'], /not known/, 'undetermined'),
  change('blocked, and yet signed in', 'locked', (l) => { at(l, 'net').net = 'blocked' }, null, undefined, 'yes'),
  change('without a word on the network, all seven', 'locked', (l) => drop(l, 'net'), null, undefined, 'yes'),
  net('any-network: blocked', 'any-network', 'signin', 'net', ['blocked'], [5, 'no'], /blocked/, 'yes'),
  net('any-network: not reached, and the network was open', 'any-network', 'signin', 'net', ['open'], [5, 'undetermined'], /^x$/, 'undetermined'),
  net('any-network: blocked only after the sign-in', 'any-network', 'status', 'net', ['blocked'], [6, 'no'], /blocked/, 'no'),
  // the same two orders up to the verdict of the control
  change('any-network: open, then blocked, then stopped during the step', 'any-network', (l) => { failed('signin', 'net', 'open')(l); const up = at(l, 'webcrypto').up, n = at(l, 'net'); l.device.splice(l.device.indexOf(at(l, 'signin')), 0, { ...n, up: up + 20, net: 'blocked' }, { ...n, kind: 'stopped', up: up + 40, net: undefined }) }, [5, 'undetermined'], /open, then blocked/, 'undetermined'),
  change('any-network: blocked, and open after the step in the same millisecond', 'any-network', (l) => { failed('signin', 'net', 'open')(l); at(l, 'net').net = 'blocked'; l.device.splice(l.device.indexOf(at(l, 'signin')) + 1, 0, { ...at(l, 'net'), up: at(l, 'signin').up, net: 'open' }) }, [5, 'no'], /^no answer/, 'yes'),
  change('any-network: blocked, but an answer had begun', 'any-network', (l) => { failed('signin', '', 'open')(l); at(l, 'net').net = 'blocked' }, [5, 'undetermined'], /x/, 'undetermined'),
  change('any-network: passed', 'any-network', () => {}, null, undefined, 'no'),
  change('any-network: the sign-in was refused', 'any-network', failed('signin', 'refused'), [5, 'no'], /x/, 'no'),
  unshown('the device was not locked', 'any-network', green('any-network'), (l) => { failed('signin', 'net', 'open')(l); at(l, 'net').net = 'blocked'; each(l, always, (x) => { x.locked = false }) }, /locked/),
  // the driver broke off: nothing it has of the scene counts
  ...[...SCENES, 'no-mail', 'any-network'].map((s) => unshown('the driver broke off', s, green(s), (l) => { l.laptop.push({ kind: 'broke', scene: s, why: 'x' }) }, /^not run: the driver broke this scene off: x$/)),
  { ...change('another scene broke off', 'background', (l) => { l.laptop.push({ kind: 'broke', scene: 'killed', why: 'x' }) }, null, undefined, 'yes') },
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
  change('no-mail: without the end of the run', 'no-mail', (l) => { emptied(l); drop(l, 'end') }, [6, 'no'], /empty/, 'undetermined'),
  change('no-mail: no fetch', 'no-mail', (l) => { emptied(l); drop(l, 'fetch') }, [6, 'undetermined'], /^not run/, 'undetermined'),
  change('no-mail: a message was deposited after all, and lost', 'no-mail', (l) => { const d = l.laptop[0]!; emptied(l); l.laptop.unshift(d) }, [6, 'no'], /not among/, 'no'),
  change('no-mail: empty, but a notification', 'no-mail', (l) => { const n = at(l, 'notified'); emptied(l); l.device.splice(-1, 0, n) }, [6, 'no'], /empty/, 'no'),
  change('no-mail: the sign-in was refused', 'no-mail', failed('signin', 'refused'), [5, 'no'], /x/, 'no'),
  change('no-key: the key could not be read', 'no-key', failed('key', 'unreadable'), [2, 'no'], /x/, 'no'),
  change('no-key: the right code at the wrong stage', 'no-key', failed('signin', 'no-key'), [5, 'no'], /x/, 'no'),
  change('no-key: a no without its code', 'no-key', (l) => { failed('key', '')(l); delete at(l, 'key').code }, [2, 'no'], /x/, 'no'),
  change('no-key: without an entry of the key', 'no-key', (l) => drop(l, 'key'), [2, 'undetermined'], /^not run/, 'undetermined'),
  { ...unshown('the app was open', 'no-key', green('no-key'), (l) => { failed('key', 'no-key')(l); each(l, always, (x) => { x.front = true }) }) },
]

// ── a pickup key ──
const PICKUP = Object.keys(judge.SITUATIONS).filter((x) => judge.SITUATIONS[x]!.pickup), KEYED = PICKUP.filter((x) => !judge.SITUATIONS[x]!.control)
/** A run with a pickup key that gives in `scene` what it should, and the accounts' side of it. Message "n1" is the
 *  mediator's, "m1" the test message of the account asked for, "m0" that of another. */
function keyed(scene: string): Log {
  const p = judge.SITUATIONS[scene]!.pickup!, l = green(p.as), refused = scene === 'pickup-no-mux' ? 'mux' : p.ended || p.grant === 'none' || p.asks !== p.of ? 'status' : null
  const last = at(l, 'status'), step = (kind: string, more: Partial<DeviceEntry>): DeviceEntry => ({ ...last, count: undefined, kind, ...more })
  const way = [step('mux', { attached: !refused }), step('status', { count: p.mail ? 2 : 1, carried: true }), step('delivery', { ids: p.mail ? ['m1'] : [], notices: ['n1'], unknown: 0, carried: true }), ...(p.mail ? [] : [step('recount', { count: 1, carried: true })])]
  const cut = refused ? way.findIndex((e) => e.kind === refused) + 1 : way.length, done = way.slice(0, cut)
  if (refused) Object.assign(done.at(-1)!, { outcome: 'no', code: refused === 'mux' ? 'no-mux' : 'no-grant', why: 'x', count: undefined, carried: undefined })
  l.device.splice(l.device.indexOf(last), 2, ...done, step('says', { says: refused ? 'no-look' : p.mail || p.countAll ? 'mail' : 'none' }))
  if (refused || (!p.mail && !p.countAll)) drop(l, 'notified')
  Object.assign(at(l, 'start'), { slot: p.asks })
  l.device.splice(1, 0, ...Array.from({ length: p.keys }, (_, i): DeviceEntry => ({ ...l.device[0]!, kind: 'profile', outcome: 'yes', profile: `pickup-${i}` })))
  const own = { scene, up: 950 }, accounts = Array.from({ length: p.keys }, (_, i) => i), deposits = p.mail ? accounts.map((i): LaptopEntry => ({ ...own, kind: 'deposit', account: i, id: i === p.of ? 'm1' : 'm0' })) : []
  l.laptop = [...accounts.map((account): LaptopEntry => ({ ...own, kind: 'grant', account, state: p.grant })), { ...own, kind: 'taken', count: 0 }, ...(p.grant === 'active' ? [{ ...own, kind: 'notice', id: 'n1' } as const] : []),
    ...(p.ended ? [{ ...own, kind: 'ended', state: p.ended } as const] : []), ...deposits, ...l.laptop.filter((e) => e.kind !== 'deposit'),
    ...(p.keys > 1 ? [{ ...own, up: END + 1, kind: 'kept', before: { up: 960, expires: 9, handed: false }, after: { expires: 9, handed: !refused } } as const] : []), { ...own, up: END + 1, kind: 'left', ids: [...(p.grant === 'active' ? ['n1'] : []), ...(p.mail ? ['m1'] : [])] },
    ...(p.keys > 1 ? [{ kind: 'stored', records: [4, 5], shared: 0, exempt: { KNOWN_DIDS: 1, PEER_Q: 1 } }, { kind: 'wires', keys: [3, 4], shared: 0 }].map((e) => ({ ...own, up: END + 1, ...e }) as AccountEntry) : [])]
  for (const e of [...l.device, ...l.laptop]) e.scene = scene
  return l
}
const saw = <K extends LaptopEntry['kind']>(l: Log, kind: K) => l.laptop.find((e) => e.kind === kind) as Extract<LaptopEntry, { kind: K }>
const alter = (name: string, scene: string, f: (l: Log) => void, first: Case['first'], why?: RegExp, end?: judge.Verdict): Case => { const log = keyed(scene); f(log); return { name: `${scene}: ${name}`, scene, log, first, why, end } }
const says = (word: judge.Says) => (l: Log) => { at(l, 'says').says = word }
/** `kind` gave `o`, and the look ended there. */
const cut = (kind: string, o: Partial<DeviceEntry>) => (l: Log) => { const steps = ['mux', 'status', 'delivery', 'recount']; Object.assign(at(l, kind), o); for (const k of steps.slice(steps.indexOf(kind) + 1)) drop(l, k); drop(l, 'notified'); says('no-look')(l) }
const alarm = (l: Log) => { l.device.splice(-1, 0, { ...at(l, 'end'), kind: 'notified', postedAt: 1_040_790 }) }
const NO_LOOK = ['pickup-expired', 'pickup-revoked', 'pickup-none', 'pickup-crossed', 'pickup-no-mux']
CASES.push(
  ...KEYED.map((x) => alter('all seven', x, () => {}, null, undefined, 'yes')),
  ...PICKUP.filter((x) => !KEYED.includes(x)).map((x) => alter('fails as it should', x, () => {}, [6, 'no'], undefined, 'yes')),
  ...KEYED.map((x) => alter('the situation counts here as well', x, (l) => each(l, always, (e) => { e.front = true }), [1, 'undetermined'], /not shown/)),
  // an entry taken out
  ...['mux', 'status', 'delivery', 'says', 'grant', 'notice', 'deposit'].map((k) => alter(`without "${k}"`, 'pickup-locked', (l) => drop(l, k), [6, 'undetermined'], /^not run/, 'undetermined')),
  ...['start', 'signin'].map((k) => alter(`without "${k}"`, 'pickup-locked', (l) => drop(l, k), [k === 'start' ? 1 : 5, 'undetermined'])),
  ...['left', 'kept', 'stored', 'wires'].map((k) => alter(`without "${k}"`, 'pickup-two', (l) => drop(l, k), null, undefined, 'undetermined')),
  ...['left', 'kept', 'stored', 'wires'].map((k) => alter(`"${k}" from before the end of the run`, 'pickup-two', (l) => { (l.laptop.find((e) => e.kind === k) as AccountEntry).up = END - 1 }, null, undefined, 'undetermined')),
  ...NO_LOOK.flatMap((x) => [alter('without "says"', x, (l) => drop(l, 'says'), [6, 'undetermined'], /^not run/, 'undetermined'), alter('without "grant"', x, (l) => drop(l, 'grant'), [6, 'undetermined'], /^not run/, 'undetermined')]),
  ...['pickup-expired', 'pickup-revoked'].flatMap((x) => [alter('without its end', x, (l) => drop(l, 'ended'), [6, 'undetermined'], /before the start/, 'undetermined'),
    alter('it ended only later', x, (l) => { saw(l, 'ended').up = RUN + 1 }, [6, 'undetermined'], /before the start/), alter('it was still active', x, (l) => { saw(l, 'ended').state = 'other' }, [6, 'undetermined'], /before the start/)]),
  alter('a grant of another kind', 'pickup-locked', (l) => { saw(l, 'grant').state = 'other' }, [6, 'undetermined'], /grant of account 0/),
  alter('a grant only later', 'pickup-locked', (l) => { saw(l, 'grant').up = RUN + 1 }, [6, 'undetermined'], /grant of account 0/),
  alter('only one of the two has a grant', 'pickup-crossed', (l) => { l.laptop.splice(l.laptop.findIndex((e) => e.kind === 'grant' && e.account === 1), 1) }, [6, 'undetermined'], /grant of account 1/),
  alter('the message of the mediator came only later', 'pickup-locked', (l) => { saw(l, 'notice').up = RUN + 1 }, [6, 'undetermined'], /message of the mediator waited/),
  alter('asked with the key meant for it', 'pickup-crossed', (l) => { at(l, 'start').slot = 1 }, [6, 'undetermined'], /not ask with the key/),
  alter('a deposit after all', 'pickup-notice', (l) => { l.laptop.unshift({ kind: 'deposit', scene: 'pickup-notice', up: 900, account: 0, id: 'm1' }) }, [6, 'undetermined'], /1 deposits/),
  // where it could not look, every other word is wrong
  ...NO_LOOK.flatMap((x) => (['none', 'mail'] as const).map((w) => alter(`says "${w}"`, x, says(w), [6, 'no'], /has to say "no-look"/, 'no'))),
  ...['mux', 'status', 'delivery'].flatMap((k) => (['none', 'mail', 'no-look'] as const).map((w) => alter(`"${k}" is open, and it says "${w}"`, 'pickup-locked', (l) => { cut(k, { outcome: 'open', why: 'x' })(l); says(w)(l) }, [6, w === 'no-look' ? 'undetermined' : 'no'], w === 'no-look' ? /^x$/ : /has to say "no-look"/))),
  ...(['none', 'no-look'] as const).map((w) => alter(`mail, and it says "${w}"`, 'pickup-locked', says(w), [6, 'no'], /has to say "mail"/)),
  ...NO_LOOK.map((x) => alter('a notification', x, alarm, [6, 'no'], undefined, 'no')),
  ...['pickup-expired', 'pickup-none', 'pickup-crossed'].map((x) => alter('refused for another reason', x, (l) => { at(l, 'status').code = 'refused' }, [6, 'no'], undefined, 'no')),
  alter('answered all the same', 'pickup-expired', (l) => { l.device = keyed('pickup-locked').device.map((e) => ({ ...e, scene: 'pickup-expired' })) }, null, undefined, 'no'),
  // the mediator's own message
  alter('is named as mail', 'pickup-locked', (l) => { Object.assign(at(l, 'delivery'), { ids: ['m1', 'n1'], notices: [] }) }, [6, 'no'], /named as mail/),
  ...(['ids', 'notices'] as const).map((k) => alter(`the message of the other account is among the ${k}`, 'pickup-two', (l) => { at(l, 'status').count = 3; at(l, 'delivery')[k]!.push('m0') }, [6, 'no'], /another account|not put there/, 'no')),
  ...[{ outcome: 'open', why: 'x', count: undefined, carried: undefined }, { count: 3 }].map((o) => alter(`the message of the other account is among the notices, counted again: ${o.count ?? 'open'}`, 'pickup-two', (l) => { Object.assign(at(l, 'delivery'), { ids: [], notices: ['n1', 'm0'] }); l.device.splice(l.device.indexOf(at(l, 'says')), 0, { ...at(l, 'status'), kind: 'recount', ...o } as DeviceEntry); says('no-look')(l); drop(l, 'notified') }, [6, 'no'], /for another account/, 'no')),
  alter('the message of the other account is among the notices, and the count does not fit', 'pickup-two', (l) => { at(l, 'delivery').notices!.push('m0') }, [6, 'no'], /for another account/, 'no'),
  ...[['status', 'fetch'], ['fetch', 'status'], ['status']].map((kinds) => change(`the key failed, and yet ${kinds.join(', ')}`, 'no-key', (l) => { const like = at(green('locked'), 'status'); failed('key', 'no-key')(l); l.device.splice(l.device.indexOf(at(l, 'end')), 0, ...kinds.map((kind) => ({ ...like, scene: 'no-key', kind, ids: ['m1'] }))) }, [2, 'no'], undefined, 'undetermined')),
  ...['pickup-none', 'pickup-no-mux'].map((x) => alter('refused, and yet a delivery', x, (l) => { l.device.splice(l.device.indexOf(at(l, 'says')), 0, { ...at(keyed('pickup-locked'), 'delivery'), scene: x }) }, [6, 'undetermined'], undefined, 'undetermined')),
  alter('a message nobody knows is taken for one of the mediator', 'pickup-locked', (l) => { at(l, 'status').count = 3; at(l, 'delivery').notices!.push('n2') }, [6, 'undetermined'], /nobody/),
  ...[true, false].map((carried) => alter(`counted again where there is mail, carried: ${carried}`, 'pickup-locked', (l) => { l.device.splice(l.device.indexOf(at(l, 'says')), 0, { ...at(l, 'status'), kind: 'recount', carried }) }, [6, 'undetermined'], /does not belong/)),
  alter('a fetch in a look with a pickup key', 'pickup-locked', (l) => { l.device.splice(l.device.indexOf(at(l, 'says')), 0, { ...at(l, 'delivery'), kind: 'fetch' }) }, [6, 'undetermined'], /does not belong/),
  ...['mux', 'says', 'visit'].map((kind) => change(`"${kind}" in a look with the account's own key`, 'locked', (l) => { l.device.splice(l.device.indexOf(at(l, kind === 'mux' ? 'status' : 'notified')), 0, { ...at(l, kind === 'mux' ? 'status' : 'notified'), kind }) }, [6, 'undetermined'], /does not belong/)),
  alter('is not named', 'pickup-locked', (l) => { Object.assign(at(l, 'delivery'), { notices: ['n2'] }) }, [6, 'undetermined'], /not among those named/),
  alter('a notification for it', 'pickup-notice', alarm, [6, 'no'], /only the message/, 'no'),
  alter('an empty mailbox', 'pickup-locked', (l) => { at(l, 'status').count = 0; drop(l, 'delivery'); says('none')(l) }, [6, 'no'], /empty/),
  alter('no notification, so the control shows nothing', 'pickup-count', (l) => drop(l, 'notified'), [6, 'no'], undefined, 'no'),
  alter('it says that it cannot look, and yet a notification', 'pickup-count', says('no-look'), [6, 'no'], undefined, 'no'),
  alter('it was told apart after all', 'pickup-count', (l) => { says('none')(l); drop(l, 'notified') }, [6, 'no'], /only the message/, 'no'),
  // the mail
  alter('another message', 'pickup-locked', (l) => { at(l, 'delivery').ids = ['m2'] }, [6, 'no'], /not put there for this account/),
  alter('the message of the other account', 'pickup-two', (l) => { at(l, 'delivery').ids = ['m0'] }, [6, 'no'], /for another account/),
  alter('not the message of this scene', 'pickup-locked', (l) => { Object.assign(at(l, 'delivery'), { ids: [], unknown: 1 }); says('no-look')(l); drop(l, 'notified') }, [6, 'no'], /not among/),
  alter('status and delivery differ', 'pickup-locked', (l) => { at(l, 'status').count = 3 }, [6, 'undetermined'], /counts 3/),
  alter('the delivery names less than was counted', 'pickup-locked', (l) => { Object.assign(at(l, 'delivery'), { ids: [] }); says('no-look')(l); drop(l, 'notified') }, [6, 'undetermined'], /the status counts 2, the delivery names 1/),
  alter('the delivery names one more than was counted, without a sender', 'pickup-notice', (l) => { Object.assign(at(l, 'delivery'), { unknown: 1 }); drop(l, 'recount'); says('no-look')(l) }, [6, 'undetermined'], /the status counts 1, the delivery names 2/, 'undetermined'),
  alter('a delivery without its list', 'pickup-locked', (l) => { delete at(l, 'delivery').notices; says('no-look')(l) }, [6, 'undetermined']),
  // "none" and "mail" only over a connection that carries the account, and "none" only of a whole look
  alter('a full page of messages of the mediator', 'pickup-notice', (l) => { const all = Array.from({ length: 100 }, (_, i) => `n${i + 1}`); at(l, 'status').count = 100; drop(l, 'recount'); at(l, 'delivery').notices = all }, [6, 'no'], /has to say "no-look"/, 'no'),
  alter('counted again, and more wait', 'pickup-notice', (l) => { at(l, 'recount').count = 2 }, [6, 'no'], /has to say "no-look"/, 'no'),
  ...['pickup-notice', 'pickup-count'].flatMap((x) => ([['more', { count: 2 }], ['none', { count: 0 }], ['a count that is missing', { count: undefined }], ['no answer', { outcome: 'open', why: 'x' }], ['refused', { outcome: 'no', code: 'no-grant', why: 'x' }]] as [string, Partial<DeviceEntry>][]).map(([n, o]) => alter(`counted again: ${n}, and it says that it cannot look`, x, (l) => { Object.assign(at(l, 'recount'), o); says('no-look')(l); drop(l, 'notified') }, [6, o.code ? 'no' : 'undetermined'], undefined, o.code ? 'no' : 'undetermined'))),
  ...[{ count: 2 }, { count: undefined }].map((o) => alter(`counted again ${o.count}, and a notification`, 'pickup-count', (l) => { Object.assign(at(l, 'recount'), o) }, [6, o.count ? 'no' : 'undetermined'], undefined, o.count ? 'no' : 'undetermined')),
  // a code only at a step that can give it
  ...['pickup-none', 'pickup-expired', 'pickup-revoked', 'pickup-crossed'].flatMap((x) => [alter('refused at the connection', x, (l) => { Object.assign(at(l, 'mux'), { outcome: 'no', code: 'no-grant', why: 'x' }); drop(l, 'status') }, [6, 'no'], undefined, 'no'),
    alter('refused, and no word on the connection', x, (l) => drop(l, 'mux'), [6, 'undetermined'], undefined, 'undetermined')]),
  alter('"no-mux" from the status', 'pickup-no-mux', (l) => { const e = at(l, 'mux'); l.device.splice(l.device.indexOf(e), 1, { ...e, outcome: 'yes', code: undefined, attached: false }, { ...e, kind: 'status' }) }, [6, 'no'], undefined, 'no'),
  ...(['empty', 'only-notice', 'false-mail', 'late-no-grant'] as const).flatMap((code) => ['pickup-notice', 'pickup-count', 'no-mail'].map((x) => (x === 'no-mail' ? change : alter)(`the device itself gives the code "${code}"`, x, (l) => { if (x === 'no-mail') { emptied(l); drop(l, 'fetch') } else { for (const k of ['delivery', 'recount']) drop(l, k); says('no-look')(l); if (x === 'pickup-notice') drop(l, 'notified') } Object.assign(at(l, 'status'), { outcome: 'no', code, why: 'x' }) }, [6, 'no'], undefined, 'no'))),
  alter('not counted again', 'pickup-notice', (l) => drop(l, 'recount'), [6, 'undetermined'], /^not run/, 'undetermined'),
  ...['status', 'delivery'].map((k) => alter(`"${k}" over a connection that was gone`, 'pickup-locked', (l) => { at(l, k).carried = false }, [6, 'no'], /has to say "no-look"/, 'no')),
  ...['status', 'delivery', 'recount'].map((k) => alter(`"${k}" without a word on the connection`, 'pickup-notice', (l) => { delete at(l, k).carried }, [6, 'undetermined'], /connection/, 'undetermined')),
  alter('answered without the word that the account is attached', 'pickup-locked', (l) => { at(l, 'mux').attached = false }, [6, 'no'], /has to say "no-look"/, 'no'),
  alter('and it says so', 'pickup-locked', (l) => { at(l, 'mux').attached = false; says('no-look')(l); drop(l, 'notified') }, [6, 'undetermined'], /connection/, 'undetermined'),
  alter('whether the account was attached is not written down', 'pickup-locked', (l) => { delete at(l, 'mux').attached }, [6, 'undetermined'], /connection/, 'undetermined'),
  // a control counts for its one reason, at its one step
  ...['pickup-none', 'pickup-expired', 'pickup-revoked', 'pickup-crossed'].flatMap((x) => [
    alter('refused only at the delivery', x, (l) => { const e = at(l, 'status'); at(l, 'mux').attached = true; l.device.splice(l.device.indexOf(e), 1, { ...e, outcome: 'yes', code: undefined, why: undefined, count: 1, carried: true }, { ...e, kind: 'delivery' }) }, [6, 'no'], undefined, 'no'),
    alter('refused, though the connection carried the account', x, (l) => { at(l, 'mux').attached = true }, [6, 'undetermined'], /connection/, 'undetermined'),
    alter('refused, and a delivery all the same', x, (l) => { l.device.splice(l.device.indexOf(at(l, 'says')), 0, { ...at(l, 'says'), kind: 'delivery', ids: ['m1'], notices: [], unknown: 0, carried: true }) }, [6, 'undetermined'], /after "status"/, 'undetermined')]),
  ...['open', 'no'].flatMap((o) => ['status', 'delivery'].map((k) => alter(`"${k}" is "${o}", and it says "mail" all the same`, 'pickup-count', (l) => { const n = at(l, 'notified'); cut(k, { outcome: o as 'no', why: 'x', ids: undefined, notices: undefined, unknown: undefined })(l); says('mail')(l); l.device.splice(-1, 0, n) }, [6, 'no'], undefined, 'no'))),
  alter('nothing was counted', 'pickup-count', (l) => { at(l, 'status').count = 0; drop(l, 'delivery'); drop(l, 'recount') }, [6, 'no'], undefined, 'no'),
  alter('the message named is none of the mediator', 'pickup-count', (l) => { Object.assign(at(l, 'delivery'), { notices: [], unknown: 1 }); drop(l, 'recount') }, [6, 'no'], undefined, 'no'),
  ...['pickup-notice', 'pickup-count'].map((x) => alter('something else waits as well', x, (l) => { at(l, 'status').count = 2; at(l, 'delivery').unknown = 1; drop(l, 'recount'); if (x === 'pickup-notice') says('no-look')(l) }, [6, x === 'pickup-count' ? 'no' : 'undetermined'], undefined, x === 'pickup-count' ? 'no' : 'undetermined')),
  alter('two messages of the mediator', 'pickup-notice', (l) => { for (const k of ['status', 'recount']) at(l, k).count = 2; at(l, 'delivery').notices = ['n1', 'n2'] }, [6, 'undetermined'], undefined, 'undetermined'),
  ...PICKUP.filter((x) => !KEYED.includes(x)).flatMap((x) => [alter('one notification too many', x, (l) => { alarm(l); if (x !== 'pickup-count') alarm(l) }, [6, 'no'], undefined, 'no'),
    alter('a notification that did not come', x, (l) => { drop(l, 'notified'); alarm(l); at(l, 'notified').outcome = 'open' }, [6, 'no'], undefined, 'no'), alter('without the end of the run', x, (l) => drop(l, 'end'), [6, 'no'], undefined, x === 'pickup-count' ? 'no' : 'undetermined')]),
  // what came when, and what is named twice
  ...['pickup-locked', 'locked'].map((x) => (x === 'locked' ? change : alter)('deposited after the start', x, (l) => { saw(l, 'deposit').up = RUN + 1 }, [6, 'undetermined'], /before the start/, 'undetermined')),
  ...['pickup-locked', 'locked'].map((x) => (x === 'locked' ? change : alter)('a message named twice', x, (l) => { const e = at(l, x === 'locked' ? 'fetch' : 'delivery'); e.ids!.push(e.ids![0]!); at(l, 'status').count!++ }, [6, 'undetermined'], /twice/, 'undetermined')),
  alter('a message named as mail and as the mediator\'s', 'pickup-locked', (l) => { at(l, 'delivery').notices!.push('m1'); at(l, 'status').count = 3 }, [6, 'undetermined'], /twice/),
  alter('both deposits under one id', 'pickup-two', (l) => { for (const e of l.laptop) if (e.kind === 'deposit') e.id = 'm1' }, [6, 'undetermined'], /deposit/),
  alter('a deposit under the id of the mediator\'s message', 'pickup-locked', (l) => { saw(l, 'deposit').id = 'n1' }, [6, 'undetermined'], /deposit/),
  alter('both deposits for one account', 'pickup-two', (l) => { for (const e of l.laptop) if (e.kind === 'deposit') e.account = 1 }, [6, 'undetermined'], /deposit/),
  alter('a deposit for no account', 'pickup-locked', (l) => { delete saw(l, 'deposit').account }, [6, 'undetermined'], /deposit/),
  alter('the deposits in another order', 'pickup-two', (l) => { const d = l.laptop.filter((e) => e.kind === 'deposit'); l.laptop = [...d.reverse(), ...l.laptop.filter((e) => e.kind !== 'deposit')] }, null, undefined, 'yes'),
  ...([['delivery', 'mux'], ['status', 'signin'], ['says', 'delivery'], ['notified', 'says'], ['mux', 'start']] as const).flatMap(([k, before]) => [
    alter(`"${k}" stands before "${before}"`, 'pickup-locked', (l) => { const e = at(l, k); l.device.splice(l.device.indexOf(e), 1); l.device.splice(l.device.indexOf(at(l, before)), 0, e) }, [6, 'undetermined'], /order/, 'undetermined'),
    alter(`"${k}" is earlier than "${before}"`, 'pickup-locked', (l) => { at(l, k).up = at(l, before).up - 1 }, [6, 'undetermined'], /order/, 'undetermined')]),
  change('"fetch" stands before "status"', 'background', (l) => { const e = at(l, 'fetch'); l.device.splice(l.device.indexOf(e), 1); l.device.splice(l.device.indexOf(at(l, 'status')), 0, e) }, [6, 'undetermined'], /order/, 'undetermined'),
  alter('kept was read only after the account had asked itself', 'pickup-two', (l) => { const e = saw(l, 'kept'); l.laptop = [...l.laptop.filter((x) => x !== e), e] }, null, undefined, 'undetermined'),
  alter('kept was first read after the start', 'pickup-two', (l) => { saw(l, 'kept').before.up = RUN + 1 }, null, undefined, 'undetermined'),
  alter('the registers left out are not written down', 'pickup-two', (l) => { delete (saw(l, 'stored') as { exempt?: object }).exempt }, null, undefined, 'undetermined'),
  // what the scene shows besides
  ...['m1', 'n1'].map((x) => alter(`${x} is gone after the run`, 'pickup-locked', (l) => { const e = saw(l, 'left'); e.ids = e.ids.filter((y) => y !== x) }, null, undefined, 'no')),
  alter('it expires earlier', 'pickup-two', (l) => { saw(l, 'kept').after.expires = 8 }, null, undefined, 'no'),
  alter('it was not handed over', 'pickup-two', (l) => { saw(l, 'kept').after.handed = false }, null, undefined, 'undetermined'),
  alter('it was handed over before', 'pickup-two', (l) => { saw(l, 'kept').before.handed = true }, null, undefined, 'undetermined'),
  ...(['before', 'after'] as const).map((k) => alter(`whether it was handed over is not known ${k}`, 'pickup-two', (l) => { delete (saw(l, 'kept')[k] as { handed?: boolean }).handed }, null, undefined, 'undetermined')),
  alter('no time of expiry', 'pickup-two', (l) => { Object.assign(saw(l, 'kept'), { before: { up: 960, expires: null, handed: false }, after: { expires: null, handed: true } }) }, null, undefined, 'undetermined'),
  ...(['stored', 'wires'] as const).flatMap((k) => [alter(`"${k}" shares one`, 'pickup-two', (l) => { saw(l, k).shared = 1 }, null, undefined, 'no'), alter(`"${k}" saw one side only`, 'pickup-two', (l) => { const e = saw(l, k); ('records' in e ? e.records : e.keys)[1] = 0 }, null, undefined, 'undetermined')]),
)

// what a yes rests on, missing
CASES.push(
  ...(['process', 'pid'] as const).flatMap((f) => ['scheduled', 'js', 'end'].map((k) => unshown(`no ${f} written down at "${k}"`, 'killed', green('killed'), (l) => { delete (at(l, k) as Partial<DeviceEntry>)[f] }))),
  change('a deposit without its time', 'background', (l) => { delete (saw(l, 'deposit') as { up?: number }).up }, [6, 'undetermined'], /before the start/, 'undetermined'),
  alter('the deposit of the other account without its id', 'pickup-two', (l) => { delete (l.laptop.find((e) => e.kind === 'deposit' && e.account === 0) as { id?: string }).id }, [6, 'undetermined'], /deposit for account 0/, 'undetermined'),
  change('the network was blocked, and the step has no outcome', 'any-network', (l) => { failed('signin', 'net', 'open')(l); at(l, 'net').net = 'blocked'; delete at(l, 'signin').outcome }, [5, 'undetermined'], undefined, 'undetermined'),
  ...([['left', 'ids'], ['stored', 'shared'], ['stored', 'records'], ['wires', 'shared'], ['wires', 'keys'], ['kept', 'before'], ['kept', 'after']] as const).map(([k, f]) => alter(`"${k}" without "${f}"`, 'pickup-two', (l) => { delete (saw(l, k) as unknown as Record<string, unknown>)[f] }, null, undefined, 'undetermined')),
)
/** What the two ways to tell mail come to: the count, and the envelope. */
const lose = (k: 'taken' | 'notice' | 'deposit', f: string) => (l: Log) => { delete (saw(l, k) as unknown as Record<string, unknown>)[f] }
const counted = (count: number | undefined) => (l: Log) => { at(l, 'recount').count = count; says('no-look')(l); drop(l, 'notified') }
const WAYS: [string, string, (l: Log) => void, judge.Verdict, judge.Verdict][] = [
  ['as it is', 'pickup-locked', () => {}, 'yes', 'yes'],
  ['no number of what was left', 'pickup-locked', lose('taken', 'count'), 'undetermined', 'yes'],
  ['no number of what was left', 'pickup-notice', lose('taken', 'count'), 'undetermined', 'yes'],
  ['no time of what was left', 'pickup-locked', lose('taken', 'up'), 'undetermined', 'yes'],
  ['no time of the deposit', 'pickup-locked', lose('deposit', 'up'), 'undetermined', 'undetermined'],
  ['no number counted', 'pickup-locked', (l) => { delete at(l, 'status').count }, 'undetermined', 'undetermined'],
  ...['pickup-notice', 'pickup-count'].flatMap((x): typeof WAYS => [...[0, 2, undefined].map((n): typeof WAYS[number] => [`counted again: ${n}`, x, counted(n), 'no', 'undetermined']), ['not counted again', x, (l) => { drop(l, 'recount'); says('no-look')(l) }, 'no', 'undetermined']]),
  ...['pickup-notice', 'pickup-count'].flatMap((x) => ([{ outcome: 'no', code: 'no-grant' }, { outcome: 'no', code: 'refused' }, { outcome: 'open' }] as const).map((way): typeof WAYS[number] =>
    [`the second count: ${Object.values(way).join(', ')}`, x, (l) => { Object.assign(at(l, 'recount'), { count: undefined, carried: undefined, why: 'x' }, way); at(l, 'says').says = 'no-look'; drop(l, 'notified') }, 'no', 'undetermined'])),
  ['mail is named that was not put there', 'pickup-locked', (l) => { at(l, 'delivery').ids = ['m2'] }, 'yes', 'no'],
  ['the deposit is taken for one of the mediator', 'pickup-locked', (l) => { Object.assign(at(l, 'delivery'), { ids: [], notices: ['n1', 'm1'] }); l.device.splice(l.device.indexOf(at(l, 'says')), 0, { ...at(l, 'status'), kind: 'recount' }) }, 'yes', 'no'],
]

/** What of the tables a copy of judge.ts gets wrong. */
function failures(j: Judge): string[] {
  const ways = WAYS.flatMap(([name, scene, f, ...due]) => { const l = keyed(scene); f(l); const w = j.judgeScene(l, scene).ways!, is = [w.count.verdict, w.envelope.verdict]; return is.join() === due.join() ? [] : [`the two ways in ${scene}, ${name}: ${is}`] })
  return ways.concat(CASES.flatMap((c) => {
    let r, end
    try { r = j.judgeScene(structuredClone(c.log), c.scene); end = j.conclude(r) } catch (e) { return [`${c.name}: threw ${e}`] }
    const first = r.stages.find((s) => s.verdict !== 'yes')
    if (c.all && r.stages.some((s) => s.verdict !== 'undetermined')) return [`${c.name}: ${r.stages.map((s) => s.verdict)}`]
    if (c.first ? first?.stage !== c.first[0] || first.verdict !== c.first[1] || (c.why && !c.why.test(first.why)) : first) return [`${c.name}: ${JSON.stringify(first)}`]
    return c.end && end.verdict !== c.end ? [`${c.name}: ${end.verdict}, ${end.text}`] : []
  }))
}

/** Altered copies: what is replaced, by what. Each must fail the table. */
const MUTANTS: [string, string][] = [
  ["(s) => (s.front === false ? null", '() => (true ? null'],
  ["s.front === false", '!s.front'],
  ["e.state?.visible === false ? null", 'true ? null'],
  ["e.state?.visible === false", '!e.state?.visible'],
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
  ["e.state?.locked === true ? null", 'true ? null'],
  ["(s.task === false ? null", '(!s.task ? null'],
  ["[(s) => s.task === true, 'the app", "[() => true, 'the app"],
  ["(s.deep === 'IDLE' ? null", '(true ? null'],
  ["e.state?.idle === true ? null", 'true ? null'],
  ["e.state?.idle === false ? null", 'true ? null'],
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
  ["!start && until < job.dueUp + patience", 'false'],
  ["180_000 : 600_000", '180_000 : 180_000'],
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
  ["if (broke) return", 'if (false) return'],
  ["e.kind === 'broke'", "log.laptop.some((x) => x.kind === 'broke')"],
  ["e.code !== 'net' || ", ''],
  ["held.every((n) => n === 'blocked')", "held.some((n) => n === 'blocked')"],
  ["held.every((n) => n === 'blocked')", "held.at(0) === 'blocked'"],
  ["held.every((n) => n === 'blocked')", "held.at(-1) === 'blocked'"],
  ["held.every((n) => n === 'open') ? null : ", ''],
  ["before.slice(0, from).filter(isNet).at(-1)", 'before.find(isNet)'],
  ["before = run.slice(0, run.indexOf(e))", 'before = run'],
  ["before = run.slice(0, run.indexOf(e))", 'before = run.filter((x) => x.up <= e.up)'],
  ["x.kind !== 'net' && x.kind !== 'stopped'", "x.kind !== 'net'"],
  ["x.kind !== 'net' && x.kind !== 'stopped'", "x.kind !== 'stopped'"],
  ["unreached(e) ?? ", ''],
  [" && rest.every((x) => (alarm ? x.code === 'false-alarm' : x.verdict === 'undetermined'))", ''],
  ["alarm ? x.code === 'false-alarm' : ", 'alarm ? true : '],
  ["start.slot !== p.asks", 'false'],
  ["g.state === p.grant && ", ''],
  ["g.account === i && ", ''],
  ["&& g.up <= start.up", ''],
  ["ended?.state === p.ended && ", ''],
  [" && ended.up <= start.up", ''],
  ["notice && notice.up <= start.up", 'notice'],
  ["p.grant === 'active' && !(notice", 'false && !(notice'],
  ["deposits.length !== (p.mail ? p.keys : 0)", 'false'],
  [" && d.notices.length === n.count", ''],
  ["d.unknown === 0 && ", ''],
  ["named.length + unknown !== count", 'false'],
  ["notice && ids.includes(notice.id)", 'false'],
  ["notice && !notices.includes(notice.id)", 'false'],
  ["ids.some((x) => x !== own?.id)", 'false'],
  ["if (!p.mail) return", 'if (false) return'],
  ["!right && !wrong ? unknown", 'six[0] === "undetermined" ? unknown'],
  ["six[2] === 'foreign' ||", 'false ||'],
  ["(six[2] === 'missing' && !(", '(false && !('],
  ["own && ids.includes(own.id)", 'true'],
  ["if (Array.isArray(word)) six = word", 'if (Array.isArray(word)) six = six'],
  ["else if (due && word.says !== due)", 'else if (false)'],
  ["Array.isArray(read(kind)) || notWritten(kind) ? null", 'notWritten(kind) ? null'],
  ["Array.isArray(read(kind)) || notWritten(kind) ? null", 'Array.isArray(read(kind)) ? null'],
  ["? 'false-mail' : 'wrong-word'", "? 'false-mail' : 'false-mail'"],
  ["six[0] === 'no' && seven[0] === 'yes'", 'false'],
  ["accountSaw('left').find((e) => e.up >= over)", "accountSaw('left').at(0)"],
  ["accountSaw('kept').find((e) => e.up >= over)", "accountSaw('kept').at(0)"],
  ["accountSaw('stored').find((e) => e.up >= over)", "accountSaw('stored').at(0)"],
  ["accountSaw('wires').find((e) => e.up >= over)", "accountSaw('wires').at(0)"],
  [" || p.asks !== p.of", ''],
  ["!left?.ids?.includes(x)", 'false'],
  ["...(notice ? [notice.id] : [])]", ']'],
  ["kept.before.handed === false && ", ''],
  [" && kept.after.handed", ''],
  ["kept?.before?.expires === kept?.after?.expires", 'true'],
  ["stored.records.every((n) => n > 0)", 'true'],
  ["stored?.shared === 0", 'true'],
  ["wires.keys.every((n) => n > 0)", 'true'],
  ["wires?.shared === 0", 'true'],
  ["r.claims.find((x) => x.verdict === 'no') ?? ", ''],
  [" ?? r.claims.find((x) => x.verdict === 'undetermined')", ''],
  ["if (first?.verdict === 'undetermined')", 'if (false)'],
  ["d.notices.length < PAGE && ", ''],
  ["return [foreign ? ", 'return [false ? '],
  [" || d.notices?.includes(x.id)", ''],
  ["c.verdict === 'yes' && r.disorder", 'false'],
  ["notices.some((x) => x !== notice?.id && x !== own?.id)", 'false'],
  ["return extra ? ", 'return false ? '],
  ["Array.isArray(d) || recounts()", 'true'],
  ["again !== count", 'false'],
  ["typeof again !== 'number'", 'false'],
  ["typeof taken?.count !== 'number'", '!taken'],
  ["came.every((e) => e.up >= taken.up)", 'true'],
  ["came.every((e) => e.up >= taken.up)", '!came.some((e) => e.up < taken.up)'],
  ["typeof count !== 'number' || typeof taken", 'typeof taken'],
  ["named(e) && named(j) && ", ''],
  ["typeof e.process === 'string' && ", ''],
  [" && typeof e.pid === 'number'", ''],
  ["typeof d.id === 'string' && ", ''],
  ["e.outcome !== 'open' || ", ''],
  ["Array.isArray(left?.ids)", '!!left'],
  ["typeof stored.shared === 'number' && ", ''],
  ["typeof wires?.shared === 'number' && ", ''],
  ["CODES[kind]?.includes(e.code ?? '') ? e.code : undefined", 'e.code'],
  ["if (overMux('recount')[0] !== 'yes')", 'if (false)'],
  ["e.carried === true", 'true'],
  ["e.carried === true", 'e.carried !== false'],
  ["mux.attached === true", 'true'],
  ["mux.attached === true", 'mux.attached !== false'],
  ["r[2] === 'no-grant' && mux.attached !== false", 'false'],
  ["`late-${r[2]}`", 'r[2]'],
  ["word.says === 'mail' && six[2] === 'only-notice'", "word.says === 'mail'"],
  ["unknown || notices.length !== 1", 'notices.length !== 1'],
  ["unknown || notices.length !== 1", 'unknown'],
  ["if (!r.ended)", 'if (false)'],
  ["r.notified === (alarm ? 1 : 0) && ", ''],
  ["deposits.every((d) => d.up <= start!.up)", 'true'],
  ["new Set(ids).size !== ids.length", 'false'],
  ["new Set(named).size !== named.length", 'false'],
  ["new Set(own).size !== own.length", 'false'],
  ["d.account === i", 'true'],
  ["d.account === p.of", 'true'],
  ["if (steps.some((e, i) => i > 0 && run.indexOf", 'if (false && steps.some((e, i) => i > 0 && run.indexOf'],
  ["e.up < steps[i - 1]!.up", 'false'],
  ["if (stray)", 'if (false)'],
  ["kept.before.up <= start!.up && ", ''],
  ["laptop.indexOf(kept) < laptop.indexOf(left)", 'true'],
  ["!!stored?.exempt && ", ''],
]

// ── nothing that a yes rests on may be missing ──
/** Each yes a log can have: the one of the scene, and those of the two ways to tell mail. */
const HOLDS = { scene: (r: judge.SceneResult) => judge.conclude(r).verdict === 'yes', count: (r: judge.SceneResult) => r.ways?.count.verdict === 'yes', envelope: (r: judge.SceneResult) => r.ways?.envelope.verdict === 'yes' }
/** What may be taken out of a log without taking its yes away: for which yes, where it is, by kind and field, and why. Everything else
 *  that is there has to be needed. */
const SPARE: [keyof typeof HOLDS | 'all', RegExp, string][] = [
  // what no verdict reads
  ['all', /: \w+\.state\.screen$/, 'whether the screen was on is written down for the reader'],
  ['all', /: \w+\.why$/, 'the reason is for people; the verdict goes by outcome and code'],
  ['all', /: (?!start|end)\w+\.at$/, 'the clock of the device is read at the start and the end only, against the time of the notification'],
  ['all', /^(pickup-(notice|expired|revoked|none|crossed|no-mux)|no-mail|no-key|any-network): (start|end)\.at$/, 'no notification belongs to this scene, so there is no time to compare'],
  ['all', /: scheduled\.state/, 'the app is open when it schedules; the situation begins later'],
  ['all', /: (net|end|says)\.outcome$/, 'these entries are no step that says yes or no'],
  ['all', /: profile/, 'named in the reason of a claim; that the keys were kept apart rests on the connections counted'],
  ['all', /: stored\.exempt\.\w+$/, 'the registers are named in the reason; that the list is there is needed'],
  ['all', /^(?!any-network)[\w-]+: net(\.(kind|scene|up|run|net))?$/, 'what the system said of the network is read only where a step got no answer'],
  // what belongs to another situation
  ['all', /^(pickup-)?(background|killed|swiped|stopped|no-mail|no-key): \w+\.(state\.)?locked$/, 'the situation does not ask for a locked device'],
  ['all', /^(?!(pickup-)?(doze|window):)[\w-]+: (\w+\.state\.idle|sample\.deep)$/, 'the situation does not ask for Doze'],
  ['all', /^(?!(pickup-)?stopped:)[\w-]+: sample\.stopped$/, 'the situation does not ask for a forced stop'],
  ['all', /^(?!(pickup-)?(background|swiped):|no-mail:|no-key:)[\w-]+: sample\.task$/, 'the situation does not ask for the recent apps'],
  ['all', /^(?!(pickup-)?(background|killed|doze|window|stopped):|no-mail:|no-key:)[\w-]+: \w+\.(process|pid)$/, 'the situation leaves open whether the process is the old one'],
  // what belongs to another scene
  ['all', /^pickup-crossed: (kept|stored|wires)/, 'nothing is handed over where the look is refused, and no claim is made on it'],
  ['all', /^pickup-no-mux: mux\.attached$/, 'the connection was refused, so there is nothing that could carry the account'],
  // the two ways to tell mail have verdicts of their own, and each rests on its own entries
  ['scene', /: taken(\.\w+)?$/, 'only the count is compared with what was left before'],
  ...(['count', 'envelope'] as const).flatMap((w): typeof SPARE => [
    [w, /: (key|js|webcrypto|signin|says|notified|end)(\.(kind|scene|up|run|says|outcome|postedAt|at))?$/, 'what was counted and named stands in the answers of the mediator; the other steps are judged in the stages'],
    [w, /: (left|kept|stored|wires)(\.|$)/, 'read after the run, for the claims'],
    [w, /: (scheduled\.dueUp|start\.at)$/, 'read for a job that did not start, and for the notification']]),
  ['count', /: (delivery(\..+)?|notice\.id)$/, 'the count does not look into the messages'],
  ['envelope', /: taken(\.\w+)?$/, 'the envelopes are not compared with what was left before'],
]
/** Every place in an entry: its own fields, and those of what stands in them. */
const places = (v: unknown, path: string[] = []): string[][] => (v && typeof v === 'object' ? Object.entries(v).filter(([, x]) => x !== undefined).flatMap(([k, x]) => [[...path, k], ...places(x, [...path, k])]) : [])
const without = (v: unknown, path: string[]) => { const last = path.at(-1)!, o = path.slice(0, -1).reduce((x, k) => (x as Record<string, unknown>)[k], v); if (Array.isArray(o)) o.splice(Number(last), 1); else delete (o as Record<string, unknown>)[last] }
/** What can be taken out of `log` so that its yes stays. All samples count as one entry, as each has others beside it. */
function spare(j: Judge, log: Log, scene: string, yes: (r: judge.SceneResult) => boolean): string[] {
  const still = (f: (l: Log) => void) => { const l = structuredClone(log); f(l); return yes(j.judgeScene(l, scene)) }, out: string[] = []
  for (const side of ['device', 'laptop'] as const) log[side].forEach((e, i) => {
    if (e.kind === 'sample') return
    if (still((l) => { l[side].splice(i, 1) })) out.push(`${scene}: ${e.kind}`)
    for (const p of places(e)) if (still((l) => without(l[side][i], p))) out.push(`${scene}: ${e.kind}.${p.join('.')}`)
  })
  if (still((l) => drop(l, 'sample'))) out.push(`${scene}: sample`)
  for (const f of Object.keys(log.laptop.find((e) => e.kind === 'sample')!)) if (still((l) => each(l, always, (s) => { delete (s as unknown as Record<string, unknown>)[f] }))) out.push(`${scene}: sample.${f}`)
  return [...new Set(out)]
}
const YES: [string, Log][] = [...SCENES.map((s): [string, Log] => [s, green(s)]), ...PICKUP.map((s): [string, Log] => [s, keyed(s)]), ...(['no-mail', 'no-key', 'any-network'] as const).map((s): [string, Log] => { const l = green(s); if (s === 'no-mail') emptied(l); else if (s === 'no-key') failed('key', 'no-key')(l); else { failed('signin', 'net', 'open')(l); at(l, 'net').net = 'blocked' } return [s, l] })]

describe('background probe: reading the logs', () => {
  it.each(YES)('keeps no yes where an entry or a field that it rests on is missing: %s', (scene, log) => {
    const r = judge.judgeScene(log, scene)
    expect(HOLDS.scene(r)).toBe(true)
    for (const w of Object.keys(HOLDS) as (keyof typeof HOLDS)[]) if (HOLDS[w](r)) expect(spare(judge, log, scene, HOLDS[w]).filter((x) => !SPARE.some(([of, place]) => (of === 'all' || of === w) && place.test(x))), w).toEqual([])
  })
  it('has no exception that is not needed', () => {
    const all = YES.flatMap(([scene, log]) => (Object.keys(HOLDS) as (keyof typeof HOLDS)[]).filter((w) => HOLDS[w](judge.judgeScene(log, scene))).flatMap((w) => spare(judge, log, scene, HOLDS[w]).map((x) => [w, x] as const)))
    expect(SPARE.filter(([of, place]) => !all.some(([w, x]) => (of === 'all' || of === w) && place.test(x))).map(([of, place]) => `${of} ${place}`)).toEqual([])
  }, 30_000)
  it('says of every log in the table what the log shows', () => { expect(failures(judge)).toEqual([]) })
  it('has a reason for every stage that is no yes', () => {
    for (const c of CASES) for (const s of judge.judgeScene(c.log, c.scene).stages) expect(s.verdict === 'yes' || s.why.length > 0, `${c.name}, stage ${s.stage}`).toBe(true)
  })
  it('gives no yes at all to an empty log', () => {
    for (const s of Object.keys(judge.SITUATIONS)) expect(judge.judgeScene({ device: [], laptop: [] }, s).stages.map((x) => x.verdict)).toEqual(Array(7).fill('undetermined'))
  })
  it('names the system, the second try for the account and what the network was', () => {
    const l = green('locked'), system = { android: '17', sdk: 37, flavor: 'x-user', build: 'x', emulator: false, webview: 'app.x 1' }
    l.device.unshift({ ...l.device[0]!, kind: 'system', up: 500, system }); l.laptop.push({ kind: 'again', scene: 'locked', why: 'x' })
    expect(judge.judgeScene(l, 'locked')).toMatchObject({ system, again: 'x', net: ['open'] })
    expect(judge.judgeScene(green('locked'), 'locked')).toMatchObject({ system: null, again: null })
  })
  const ways = (scene: string, f: (l: Log) => void = () => {}) => { const l = keyed(scene); f(l); const w = judge.judgeScene(l, scene).ways!; return [w.deposited, w.count.verdict, w.envelope.verdict] }
  describe('the two ways to tell mail', () => {
    it('each has a verdict of its own in every scene', () => {
      for (const x of KEYED) expect(ways(x), x).toEqual([1, 'yes', 'yes'])
      for (const x of ['pickup-notice', 'pickup-count']) expect(ways(x), x).toEqual([0, 'no', 'yes'])
      for (const x of NO_LOOK) expect(ways(x), x).toEqual([1, 'undetermined', 'undetermined'])
      expect(judge.judgeScene(green('locked'), 'locked').ways).toBe(null)
    })
    it('the deposit is the one in the log', () => {
      expect(ways('pickup-locked', (l) => drop(l, 'deposit'))).toEqual([0, 'undetermined', 'undetermined'])
      expect(ways('pickup-locked', (l) => { saw(l, 'deposit').up = RUN + 1 })).toEqual([0, 'undetermined', 'undetermined'])
    })
    it('the count says nothing without what was left, read before the messages came', () => {
      expect(ways('pickup-locked', (l) => drop(l, 'taken'))).toEqual([1, 'undetermined', 'yes'])
      for (const k of ['notice', 'deposit'] as const) expect(ways('pickup-locked', (l) => { saw(l, 'taken').up = saw(l, k).up + 1 }), k).toEqual([1, 'undetermined', 'yes'])
      expect(ways('pickup-locked', (l) => { saw(l, 'taken').count = 2 })).toEqual([1, 'no', 'yes'])
    })
    it('neither says anything over a connection that was not shown, or of a log out of order', () => {
      expect(ways('pickup-locked', (l) => { at(l, 'mux').attached = false })).toEqual([1, 'undetermined', 'undetermined'])
      expect(ways('pickup-locked', (l) => { at(l, 'delivery').carried = false })).toEqual([1, 'yes', 'undetermined'])
      expect(ways('pickup-locked', (l) => { const e = at(l, 'delivery'); l.device.splice(l.device.indexOf(e), 1); l.device.splice(l.device.indexOf(at(l, 'mux')), 0, e) })).toEqual([1, 'undetermined', 'undetermined'])
      expect(ways('pickup-locked', (l) => each(l, always, (x) => { x.locked = false }))).toEqual([1, 'undetermined', 'undetermined'])
    })
    it('the envelopes were wrong', () => {
      expect(ways('pickup-locked', (l) => { at(l, 'delivery').ids = ['m2'] })).toEqual([1, 'yes', 'no'])
      expect(ways('pickup-locked', cut('delivery', { outcome: 'open', why: 'x' }))).toEqual([1, 'yes', 'undetermined'])
      expect(ways('pickup-locked', (l) => { Object.assign(at(l, 'delivery'), { ids: [], unknown: 1 }) }), 'no sender could be read').toEqual([1, 'yes', 'undetermined'])
      expect(ways('pickup-locked', (l) => { Object.assign(at(l, 'delivery'), { ids: [], notices: ['n1', 'm1'] }); l.device.splice(l.device.indexOf(at(l, 'says')), 0, { ...at(l, 'status'), kind: 'recount' }) }), 'taken for one of the mediator').toEqual([1, 'yes', 'no'])
    })
  })
  it('names the registers left out and the profiles of the WebView', () => {
    const why = (f: (l: Log) => void = () => {}) => { const l = keyed('pickup-two'); f(l); return judge.judgeScene(l, 'pickup-two').claims.map((c) => c.why).join('\n') }
    expect(why()).toMatch(/left out: KNOWN_DIDS 1, PEER_Q 1/); expect(why()).toMatch(/a profile of the WebView for each key/)
    expect(why((l) => drop(l, 'profile'))).toMatch(/no profile of the WebView for each key is recorded/)
  })
  const source = readFileSync(new URL('../src/lab/hintergrund-android/judge.ts', import.meta.url), 'utf8')
  it.each(MUTANTS)('fails the table with %j replaced by %j', async (from, to) => {
    expect(source.split(from).length, 'the replaced text occurs').toBeGreaterThan(1)
    const { code } = await transformWithEsbuild(source.replace(from, () => to), 'judge.ts', { target: 'es2022' })
    const altered = await import(/* @vite-ignore */ `data:text/javascript;base64,${Buffer.from(code).toString('base64')}`) as Judge
    expect(failures(altered)).not.toEqual([])
  })
})
