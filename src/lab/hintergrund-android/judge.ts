// What the runs of the background probe show, read from two logs and nothing else: the one the app writes natively on
// the device (`device`) and the one of the laptop that drives it (`laptop`). Pure; this is the only place that says
// yes, no or undetermined. A yes or a no needs an entry that shows it; what has no entry is undetermined, "not run".
//
// No imports: the driver (laptop.mjs) loads this file with Node, and the tests load altered copies of it.

/** What the device itself said at the moment of an entry; the app adds it to every entry. */
export interface State { locked: boolean, idle: boolean, screen: boolean, visible: boolean }

/** An entry of the app. `up`: ms since boot, sleep included; `at`: its wall clock; `process`: a random name of the
 *  process, made when it starts; `pid`: the system's number for it. `outcome` "open": the step ended without an answer
 *  that says yes or no. `code`: which no it is, for the reader; `why` is for people. */
export interface DeviceEntry {
  kind: string, up: number, at: number, process: string, pid: number, state: State
  run?: string, scene?: string, outcome?: 'yes' | 'no' | 'open', why?: string, code?: string
  dueUp?: number, count?: number, ids?: string[], postedAt?: number, system?: System, net?: 'open' | 'blocked' | 'none', importance?: number
}
/** Which system the app ran on; a result holds for this one only. `flavor`, `build`: names of the build, not of the
 *  device. `webview`: package and version, which tells a system with a WebView of its own from the maker's. */
export interface System { android: string, sdk: number, flavor: string, build: string, emulator: boolean, webview: string }

/** What adb said about the device, read between `from` and `up` (ms since boot). `deep`: the state of Doze; `pid`: the
 *  app's process, null for none; `task`: the app is among the recent ones; `front`: its screen is the open one;
 *  `stopped`: it was stopped by force. A field that could not be read is missing. */
export interface Sample { kind: 'sample', scene: string, from: number, up: number, deep?: string, locked?: boolean, pid?: number | null, task?: boolean, front?: boolean, stopped?: boolean }
/** `deposit`: the message put into the account's mailbox for this scene. `watched`: the driver looked until `up`.
 *  `again`: the account was asked for a second time, after a network error. `broke`: the driver could not finish the
 *  scene; what it has of it says nothing. */
export type LaptopEntry = Sample | { kind: 'deposit', scene: string, up: number, id: string } | { kind: 'watched', scene: string, up: number }
  | { kind: 'again', scene: string, why: string } | { kind: 'broke', scene: string, why: string }

export interface Log { device: DeviceEntry[], laptop: LaptopEntry[] }
export type Verdict = 'yes' | 'no' | 'undetermined'
export interface Stage { stage: number, verdict: Verdict, why: string, code?: string }

export const STAGES = ['', 'job started', 'key readable', 'WebView runs JavaScript', 'WebCrypto', 'signed in', 'known test message seen', 'notification posted'] as const

/** Where a sample stands: the last one before the start; one touching the run, or the first one after it; one while
 *  waiting for a job that did not start. */
type When = 'before' | 'run' | 'after' | 'waiting'
interface Pids { old: number, now: number | undefined }
/** A situation. `seen`: what every sample must show; `once`: what some sample between scheduling and start (or due
 *  time) must show; `said`: what the device must say in every entry of the run. Each gives the reason why it is not that
 *  situation, or null. A field that is missing never passes: every test asks for the value it needs.
 *  `control`: a run made wrong on purpose, the stage it must fail at, and the one no that counts there. */
interface Situation {
  title: string
  seen: (s: Sample, p: Pids, when: When) => string | null
  once?: [(s: Sample, p: Pids) => boolean, string][]
  said: (e: DeviceEntry, job: DeviceEntry) => string | null
  control?: { stage: number, code: string }
  /** The system starts no job here while the situation lasts. */
  held?: true
}
type Seen = Situation['seen']
type Said = Situation['said']
const allSeen = (...f: Seen[]): Seen => (s, p, w) => { for (const g of f) { const off = g(s, p, w); if (off) return off } return null }
const allSaid = (...f: Said[]): Said => (e, j) => { for (const g of f) { const off = g(e, j); if (off) return off } return null }

const notOpen: Seen = (s) => (s.front === false ? null : 'the app was not shown to be in the background')
const saidNotOpen: Said = (e) => (e.state.visible === false ? null : 'the app was open')
const sameProcess: Seen = (s, p) => (s.pid === p.old && s.task === true ? null : 'the app was not shown to be running in the background')
/** The process that scheduled the job is gone: none while waiting, the job's own one while it runs. */
const newProcess: Seen = (s, p, w) => (s.pid !== undefined && s.pid !== p.old && (w !== 'waiting' || s.pid === null) && (w !== 'run' || (s.pid !== null && s.pid === p.now)) ? null : 'the process was not shown to have ended')
const wentAway: Situation['once'] = [[(s, p) => s.pid === p.old, 'the old process was not seen running'], [(s) => s.pid === null, 'the process was not seen gone']]
const saidNewProcess: Said = (e, j) => (e.process !== j.process && e.pid !== j.pid ? null : 'the job ran in the process that scheduled it')
const locked: Seen = (s) => (s.locked === true ? null : 'the device was not shown to be locked')
const saidLocked: Said = (e) => (e.state.locked === true ? null : 'the device was not locked')

const background = {
  seen: allSeen(notOpen, sameProcess),
  said: allSaid(saidNotOpen, (e, j) => (e.process === j.process && e.pid === j.pid ? null : 'another process than the one in the background')),
}
const inLock = { seen: allSeen(notOpen, locked), said: allSaid(saidNotOpen, saidLocked) }
export const SITUATIONS: Record<string, Situation> = {
  background: { title: 'app in the background', ...background },
  killed: { title: 'process ended', seen: allSeen(notOpen, newProcess), once: wentAway, said: allSaid(saidNotOpen, saidNewProcess) },
  locked: { title: 'device locked', ...inLock },
  swiped: { title: 'swiped away', seen: allSeen(notOpen, (s) => (s.task === false ? null : 'the app was not shown to be gone from the recent ones')), once: [[(s) => s.task === true, 'the app was not seen among the recent ones before']], said: saidNotOpen },
  doze: {
    title: 'Doze, process ended, device locked', held: true, once: wentAway, seen: allSeen(notOpen, locked, newProcess, (s) => (s.deep === 'IDLE' ? null : 'the device was not shown to be in Doze')),
    said: allSaid(saidNotOpen, saidLocked, saidNewProcess, (e) => (e.state.idle === true ? null : 'the device was not in Doze')),
  },
  // there is no "it did not start" here: a window is open for less time than a job must be watched for
  window: {
    title: 'maintenance window of Doze, process ended, device locked', once: [...wentAway, [(s) => s.deep === 'IDLE', 'the device was not seen in Doze before']],
    seen: allSeen(notOpen, locked, newProcess, (s, _, w) => (s.deep === 'IDLE_MAINTENANCE' || (w === 'before' && s.deep === 'IDLE') ? null : 'the maintenance window was not shown to be open')),
    said: allSaid(saidNotOpen, saidLocked, saidNewProcess, (e) => (e.state.idle === false ? null : 'Doze was in force')),
  },
  // a start would end the stopped state itself, so it is asked for before the start and while waiting
  stopped: {
    title: 'after a forced stop', held: true, once: [...wentAway, [(s) => s.stopped === true && s.pid === null, 'the app was not seen stopped by force']],
    seen: allSeen(notOpen, newProcess, (s, _, w) => (w !== 'waiting' || s.stopped === true ? null : 'the app was not shown to be stopped by force')), said: allSaid(saidNotOpen, saidNewProcess),
  },
  'no-mail': { title: 'control: nothing was deposited', ...background, control: { stage: 6, code: 'empty' } },
  'no-key': { title: 'control: the key was deleted', ...background, control: { stage: 2, code: 'no-key' } },
  // from Android 15 on; before that nothing is blocked, and the run passes
  'any-network': { title: 'control: device locked, and the job does not ask for the network', ...inLock, control: { stage: 5, code: 'net-blocked' } },
}

/** How long after its due time a job must have been watched for before "it did not start" is said. The alarm that ends
 *  a job's delay does not wake the device (JobScheduler's TimeController, Android 16), so a job may be minutes late in
 *  any situation. Where the system holds jobs back altogether, less is enough. */
export const patienceOf = (scene: string) => (SITUATIONS[scene]?.held ? 180_000 : 600_000)
/** The longest time without a sample over which a situation still counts as shown. */
export const GAP_MS = 5_000

type Finding = [Verdict, string, string?]
const undetermined = (why: string): Finding => ['undetermined', why]
const notRun = (why: string) => undetermined(`not run: ${why}`)

export interface SceneResult { scene: string, title: string, runs: number, system: System | null, again: string | null, net: string[], newProcess: boolean | null, lateMs: number | null, stages: Stage[] }

/** Whether the situation held from the scheduling through the run (or through the wait for a job that did not start).
 *  null where samples and entries show it; else the reason, and then no stage gets a yes or a no. */
function situation(s: Situation, job: DeviceEntry, run: DeviceEntry[], samples: Sample[], until: number): string | null {
  const start = run[0], due = job.dueUp!, pids: Pids = { old: job.pid, now: start?.pid }
  const from = start ? start.up : due, to = start ? Math.max(...run.map((e) => e.up)) : until
  const prior = samples.filter((x) => x.from >= job.up && x.up <= from)
  for (const [f, why] of s.once ?? []) if (!prior.some((x) => f(x, pids))) return why
  const last = prior.at(-1), touching = samples.filter((x) => x.up > from && x.from < to), after = samples.find((x) => x.from >= to)
  if (!last) return 'no sample between the scheduling and the start'
  const chain = [last, ...touching, ...(after ? [after] : [])]
  for (let i = 1; i < chain.length; i++) if (chain[i]!.from - chain[i - 1]!.up > GAP_MS) return `no sample for more than ${GAP_MS / 1000} s`
  if (start && !after) return 'no sample after the run'
  if (!start && to - chain.at(-1)!.up > GAP_MS) return `no sample for more than ${GAP_MS / 1000} s`
  let off = s.seen(last, pids, start ? 'before' : 'waiting')
  if (off) return `${off} before the ${start ? 'start' : 'due time'}`
  for (const x of touching) {
    // one that began before the start may still show how it was before it
    off = s.seen(x, pids, start ? 'run' : 'waiting')
    if (off && !(start && x.from < from && !s.seen(x, pids, 'before'))) return `${off} ${start ? 'during the run' : 'while waiting'}`
  }
  if (start && !touching.some((x) => !s.seen(x, pids, 'run'))) return 'no sample during the run shows it'
  off = start && after ? s.seen(after, pids, 'after') : null
  if (off) return `${off} after the run`
  for (const e of run) { const no = s.said(e, job); if (no) return `${no} at "${e.kind}"` }
  return null
}

/** The seven stages of one scene, from its scheduling to the end of the watch: what the device did later, when the
 *  driver had moved on, says nothing about the situation. Where the job started more than once, its first run is read. */
export function judgeScene(log: Log, scene: string): SceneResult {
  const s = SITUATIONS[scene]
  if (!s) throw new Error(`no situation "${scene}"`)
  const laptop = log.laptop.filter((e) => e.scene === scene), until = laptop.filter((e) => e.kind === 'watched').at(-1)?.up
  const broke = laptop.find((e) => e.kind === 'broke'), again = laptop.find((e) => e.kind === 'again')
  const device = log.device.filter((e) => e.scene === scene && (until === undefined || e.up <= until))
  const scheduled = device.filter((e) => e.kind === 'scheduled'), job = scheduled[0]
  const starts = device.filter((e) => e.kind === 'start'), start = starts[0]
  const run = start ? device.filter((e) => e.run === start.run) : []
  // a sample that took too long says too little about when it was so
  const samples = laptop.filter((e) => e.kind === 'sample').filter((e) => e.up - e.from <= GAP_MS), deposits = laptop.filter((e) => e.kind === 'deposit')
  const end = run.find((e) => e.kind === 'end'), stop = run.find((e) => e.kind === 'stopped')

  const patience = patienceOf(scene)
  const stages = (): Finding[] => {
    const none = (r: Finding) => [r, ...Array.from({ length: 6 }, () => notRun('stage 1 is not shown'))]
    if (broke) return Array.from({ length: 7 }, () => notRun(`the driver broke this scene off: ${broke.why}`))
    if (scheduled.length !== 1 || !job || typeof job.dueUp !== 'number') return none(notRun(`scheduled ${scheduled.length} times`))
    if (until === undefined) return none(notRun('the watch has no end'))
    if (!start && until < job.dueUp + patience) return none(undetermined(`no start, but watched for less than ${patience / 1000} s after the due time`))
    const off = situation(s, job, run, samples, until)
    if (off) return Array.from({ length: 7 }, () => undetermined(`the situation is not shown: ${off}`))
    if (!start) return [['no', `no start within ${Math.round((until - job.dueUp) / 1000)} s after the due time`, 'no-start'], ...Array.from({ length: 6 }, () => notRun('the job did not start'))]
    return [said('start'), said('key'), said('js'), said('webcrypto'), said('signin'), seen(), posted(start)]
  }
  /** The run's one entry of this kind, or why there is none to read. */
  const read = (kind: string): DeviceEntry | Finding => {
    const es = run.filter((e) => e.kind === kind)
    if (es.length > 1) return undetermined(`"${kind}" is recorded ${es.length} times`)
    return es[0] ?? notRun(end ? `the run ended without "${kind}" (${end.why ?? 'no reason'})` : stop ? `the system stopped the run before "${kind}"` : `no "${kind}", and no end of the run`)
  }
  /** A step that says yes or no itself. */
  const said = (kind: string): Finding => {
    const e = read(kind)
    if (Array.isArray(e)) return e
    return e.outcome === 'yes' ? ['yes', ''] : e.outcome === 'no' ? ['no', e.why ?? 'no reason', e.code] : unreached(e) ?? undetermined(e.why ?? 'no reason')
  }
  /** Where no answer of the mediator came in time, and the system reported the app's network as blocked for the whole of
   *  the step: a no, with both observations. That one caused the other is not shown. Blocked for a part of it, or no network at all, is named and stays undetermined. */
  const unreached = (e: DeviceEntry): Finding | null => {
    // by the order of the entries, not by their times: two entries may share a millisecond. "stopped" ends no step
    const before = run.slice(0, run.indexOf(e)), from = before.map((x) => x.kind !== 'net' && x.kind !== 'stopped').lastIndexOf(true)
    if (e.code !== 'net' || from < 0) return null
    const isNet = (x: DeviceEntry) => x.kind === 'net', held = [before.slice(0, from).filter(isNet).at(-1), ...before.slice(from).filter(isNet)].map((x) => x?.net)
    if (held.every((n) => n === 'blocked')) return ['no', `no answer, while the system reported the app's network as blocked (${e.why ?? 'no reason'})`, 'net-blocked']
    return held.every((n) => n === 'open') ? null : undetermined(`the app's network during this step: ${held.map((n) => n ?? 'not known').join(', then ')} (${e.why ?? 'no reason'})`)
  }
  const seen = (): Finding => {
    for (const kind of ['status', 'fetch']) { const r = said(kind); if (r[0] !== 'yes') return r }
    const { count } = read('status') as DeviceEntry, { ids } = read('fetch') as DeviceEntry
    if (typeof count !== 'number' || !Array.isArray(ids)) return undetermined('an answer without its count or ids')
    if (count !== ids.length) return undetermined(`the status counts ${count}, the fetch names ${ids.length}`)
    if (!deposits.length) return count === 0 ? ['no', 'nothing was deposited, and the mailbox is empty', 'empty'] : notRun('no deposit for this scene is recorded')
    return deposits.every((d) => ids.includes(d.id)) ? ['yes', ''] : ['no', 'the message of this scene is not among those named', 'missing']
  }
  const posted = (start: DeviceEntry): Finding => {
    const own = said('notified'), e = read('notified')
    if (own[0] !== 'yes' || Array.isArray(e)) return own
    if (!end) return notRun('no end of the run')
    if (typeof e.postedAt !== 'number') return undetermined('the system named no time')
    return e.postedAt >= start.at && e.postedAt <= end.at ? ['yes', ''] : undetermined('the time the system names is outside this run')
  }

  return {
    scene, title: s.title, runs: starts.length, system: device.filter((e) => e.system).at(-1)?.system ?? null, again: again?.why ?? null,
    net: run.filter((e) => e.kind === 'net').map((e) => e.net ?? 'not known'),
    newProcess: start && job ? start.process !== job.process : null, lateMs: start && typeof job?.dueUp === 'number' ? start.up - job.dueUp : null,
    stages: stages().map(([verdict, why, code], i) => ({ stage: i + 1, verdict, why, ...(code ? { code } : {}) })),
  }
}

/** What a scene comes to. A situation: the first stage that is not a yes decides. A control "failed as it should" only
 *  where every stage before the named one is a yes, that one is the named no, and nothing after it is a yes or a no. */
export function conclude(r: SceneResult): { verdict: Verdict, text: string } {
  const first = r.stages.find((x) => x.verdict !== 'yes'), at = first ? `stage ${first.stage}, ${STAGES[first.stage]}: ${first.verdict}, ${first.why}` : ''
  const control = SITUATIONS[r.scene]?.control
  if (!control) return first ? { verdict: first.verdict, text: at } : { verdict: 'yes', text: 'all seven stages' }
  if (first?.verdict === 'undetermined') return { verdict: 'undetermined', text: at }
  if (!first) return { verdict: 'no', text: 'passed, although it was made wrong' }
  const rest = r.stages.slice(first.stage)
  if (first.stage === control.stage && first.code === control.code && rest.every((x) => x.verdict === 'undetermined')) return { verdict: 'yes', text: `failed as it should, ${at}` }
  return { verdict: 'no', text: `failed, but not as it should, ${at}` }
}
