// What the runs of the background probe show, read from two logs and nothing else: the one the app writes natively on
// the device (`device`) and the one of the laptop that drives it (`laptop`). Pure; this is the only place that says
// yes, no or undetermined. A yes or a no needs an entry that shows it; what has no entry is undetermined, "not run".
//
// No imports: the driver (laptop.mjs) loads this file with Node, and the tests load altered copies of it.

/** What the device itself said at the moment of an entry; the app adds it to every entry. */
export interface State { locked: boolean, idle: boolean, screen: boolean, visible: boolean }

/** An entry of the app. `up`: ms since boot, sleep included; `at`: its wall clock; `process`: a random name of the
 *  process, made when it starts. `outcome` "open": the step ended without an answer that says yes or no. */
export interface DeviceEntry {
  kind: string, up: number, at: number, process: string, state: State
  run?: string, scene?: string, outcome?: 'yes' | 'no' | 'open', why?: string
  dueUp?: number, count?: number, ids?: string[], postedAt?: number, emulator?: boolean, webview?: string, sdk?: number
}

/** An entry of the laptop. `sample`: what adb said about the device, all of it read before `up`. `deposit`: the
 *  message put into the account's mailbox for this scene. `watched`: the driver looked until `up`, then read the log. */
export interface LaptopEntry {
  kind: 'sample' | 'deposit' | 'watched', scene: string, up: number
  deep?: string, locked?: boolean, stopped?: boolean, task?: boolean, alive?: boolean
  id?: string, state?: 'stored' | 'refused' | 'open', why?: string
}

export interface Log { device: DeviceEntry[], laptop: LaptopEntry[] }
export type Verdict = 'yes' | 'no' | 'undetermined'
export interface Stage { stage: number, verdict: Verdict, why: string }

export const STAGES = ['', 'job started', 'key readable', 'WebView runs JavaScript', 'WebCrypto', 'signed in', 'known test message seen', 'notification posted'] as const

/** A situation. `seen`: what adb must show, last before the start (`once`: at some time before it, where the start of
 *  the job itself ends the situation: the process runs again before the job can write anything); `during`: what the device must say at every step. Both give the reason
 *  why it is not that situation, or null. `control`: a run made wrong on purpose, and the stage it must fail at. */
interface Situation {
  title: string
  seen: (s: LaptopEntry) => string | null
  during: (e: DeviceEntry, scheduled: DeviceEntry) => string | null
  once?: boolean
  control?: number
}
const hidden = (e: DeviceEntry) => (e.state.visible === false ? null : 'the app was open')
const anyway = () => null
const newProcess = (e: DeviceEntry, s: DeviceEntry) => hidden(e) ?? (e.process !== s.process ? null : 'the process that scheduled the job was still running')
export const SITUATIONS: Record<string, Situation> = {
  background: { title: 'app in the background', seen: (s) => (s.alive && s.task ? null : 'the app was not in the background'), during: (e, s) => hidden(e) ?? (e.process === s.process ? null : 'another process than the one in the background') },
  killed: { title: 'process ended', once: true, seen: (s) => (s.alive === false ? null : 'the process was running'), during: newProcess },
  locked: { title: 'device locked', seen: (s) => (s.locked ? null : 'the device was not locked'), during: (e) => hidden(e) ?? (e.state.locked === true ? null : 'the device was not locked') },
  swiped: { title: 'swiped away', seen: (s) => (s.task === false ? null : 'the app was still among the recent ones'), during: hidden },
  doze: { title: 'Doze, process ended, device locked', seen: (s) => (s.deep === 'IDLE' && s.locked ? null : 'the device was not in Doze, or not locked'), during: (e) => hidden(e) ?? (e.state.idle === true && e.state.locked === true ? null : 'the device was not in Doze, or not locked') },
  window: { title: 'maintenance window of Doze, process ended, device locked', seen: (s) => ((s.deep === 'IDLE' || s.deep === 'IDLE_MAINTENANCE') && s.locked ? null : 'the device was not in Doze or its window, or not locked'), during: (e, s) => newProcess(e, s) ?? (e.state.idle === false && e.state.locked === true ? null : 'Doze was in force, or the device was not locked') },
  stopped: { title: 'after a forced stop', seen: (s) => (s.stopped ? null : 'the app was not stopped by force'), during: newProcess },
  'no-mail': { title: 'control: nothing was deposited', seen: anyway, during: hidden, control: 6 },
  'no-key': { title: 'control: the key was deleted', seen: anyway, during: hidden, control: 2 },
}

/** How long after its due time a job must have been watched for before "it did not start" is said. */
export const PATIENCE_MS = 60_000

const undetermined = (why: string): [Verdict, string] => ['undetermined', why]
const notRun = (why: string) => undetermined(`not run: ${why}`)

export interface SceneResult { scene: string, title: string, runs: number, emulator: boolean | null, webview: string | null, newProcess: boolean | null, lateMs: number | null, stages: Stage[] }

/** The seven stages of one scene, from its scheduling to the end of the watch: what the device did later, when the
 *  driver had moved on, says nothing about the situation. Where the job started more than once, its first run is read. */
export function judgeScene(log: Log, scene: string): SceneResult {
  const s = SITUATIONS[scene]
  if (!s) throw new Error(`no situation "${scene}"`)
  const laptop = log.laptop.filter((e) => e.scene === scene), until = laptop.filter((e) => e.kind === 'watched').at(-1)?.up
  const device = log.device.filter((e) => e.scene === scene && (until === undefined || e.up <= until))
  const scheduled = device.filter((e) => e.kind === 'scheduled'), job = scheduled[0]
  const starts = device.filter((e) => e.kind === 'start'), start = starts[0]
  const run = start ? device.filter((e) => e.run === start.run) : []
  const samples = laptop.filter((e) => e.kind === 'sample')
  const end = run.find((e) => e.kind === 'end'), stop = run.find((e) => e.kind === 'stopped')

  /** The run's one entry of this kind, taken in the situation; or why there is none to read. */
  const read = (kind: string): DeviceEntry | [Verdict, string] => {
    if (!start || !job) return notRun(start ? 'no entry that the job was scheduled' : 'the job did not start')
    const es = run.filter((e) => e.kind === kind)
    if (es.length > 1) return undetermined(`"${kind}" is recorded ${es.length} times`)
    const e = es[0]
    if (!e) return notRun(end ? `the run ended without "${kind}" (${end.why ?? 'no reason'})` : stop ? `the system stopped the run before "${kind}"` : `no "${kind}", and no end of the run`)
    const off = s.during(e, job)
    return off ? undetermined(`${off} at "${kind}"`) : e
  }
  /** A step that says yes or no itself. */
  const said = (kind: string): [Verdict, string] => {
    const e = read(kind)
    if (Array.isArray(e)) return e
    return e.outcome === 'yes' ? ['yes', ''] : e.outcome === 'no' ? ['no', e.why ?? ''] : undetermined(e.why ?? 'no reason')
  }

  const started = (): [Verdict, string] => {
    if (scheduled.length !== 1 || !job || typeof job.dueUp !== 'number') return notRun(`scheduled ${scheduled.length} times`)
    if (until === undefined) return notRun('the watch has no end')
    if (start) {
      const e = read('start')
      if (Array.isArray(e)) return e
      const before = samples.filter((x) => x.up >= job.up && x.up <= start.up), last = before.at(-1)
      if (!last) return undetermined('nothing shows the situation before the start')
      const off = s.once && before.some((x) => !s.seen(x)) ? null : s.seen(last)
      return off ? undetermined(`${off} before the start`) : ['yes', '']
    }
    if (until < job.dueUp + PATIENCE_MS) return undetermined(`no start, but watched for less than ${PATIENCE_MS / 1000} s after the due time`)
    const due = job.dueUp, held = samples.filter((x) => x.up >= due && x.up <= until), off = held.map(s.seen).find((x) => x)
    if (held.length < 2 || off) return undetermined(`no start, but ${off ?? 'the situation is not shown for the time after the due time'}`)
    return ['no', `no start within ${Math.round((until - due) / 1000)} s after the due time`]
  }

  const seen = (): [Verdict, string] => {
    const status = read('status'), fetched = read('fetch')
    for (const e of [status, fetched]) {
      if (Array.isArray(e)) return e
      if (e.outcome !== 'yes') return e.outcome === 'no' ? ['no', e.why ?? ''] : undetermined(e.why ?? 'no reason')
    }
    const { count } = status as DeviceEntry, { ids } = fetched as DeviceEntry
    if (typeof count !== 'number' || !Array.isArray(ids)) return undetermined('an answer without its count or ids')
    if (count !== ids.length) return undetermined(`the status counts ${count}, the fetch names ${ids.length}`)
    if (count === 0) return ['no', 'the mailbox is empty']
    const deposit = laptop.filter((e) => e.kind === 'deposit' && typeof e.id === 'string')
    if (!deposit.length) return notRun('no deposit for this scene is recorded')
    return deposit.every((d) => ids.includes(d.id!)) ? ['yes', ''] : ['no', 'the message of this scene is not among those named']
  }

  const posted = (): [Verdict, string] => {
    const e = read('notified'), own = said('notified')
    if (Array.isArray(e) || own[0] !== 'yes') return own
    if (!end) return notRun('no end of the run')
    if (typeof e.postedAt !== 'number') return undetermined('the system named no time')
    return e.postedAt >= start!.at && e.postedAt <= end.at ? ['yes', ''] : undetermined('the time the system names is outside this run')
  }

  const verdicts = [started(), said('key'), said('js'), said('webcrypto'), said('signin'), seen(), posted()]
  return {
    scene, title: s.title, runs: starts.length, emulator: start?.emulator ?? job?.emulator ?? null, webview: start?.webview ?? null,
    newProcess: start && job ? start.process !== job.process : null, lateMs: start && typeof job?.dueUp === 'number' ? start.up - job.dueUp : null,
    stages: verdicts.map(([verdict, why], i) => ({ stage: i + 1, verdict, why })),
  }
}

/** What a scene comes to. A situation: the first stage that is not a yes decides. A control "failed as it should"
 *  only where every stage before the named one is a yes and that one is a no. */
export function conclude(r: SceneResult): { verdict: Verdict, text: string } {
  const first = r.stages.find((x) => x.verdict !== 'yes'), at = first ? `stage ${first.stage}, ${STAGES[first.stage]}: ${first.verdict}, ${first.why}` : ''
  const control = SITUATIONS[r.scene]?.control
  if (control === undefined) return first ? { verdict: first.verdict, text: at } : { verdict: 'yes', text: 'all seven stages' }
  if (first?.stage === control && first.verdict === 'no') return { verdict: 'yes', text: `failed as it should, ${at}` }
  if (first?.verdict === 'undetermined') return { verdict: 'undetermined', text: at }
  return { verdict: 'no', text: first ? `failed elsewhere, ${at}` : 'passed, although it was made wrong' }
}
