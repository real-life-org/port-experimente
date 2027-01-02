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
  slot?: number, attached?: boolean, carried?: boolean, profile?: string, notices?: string[], unknown?: number, says?: Says
}
/** What the device says at the end of a look with a pickup key. "no-look": it could not find out. */
export type Says = 'mail' | 'none' | 'no-look'
/** Which system the app ran on; a result holds for this one only. `flavor`, `build`: names of the build, not of the
 *  device. `webview`: package and version, which tells a system with a WebView of its own from the maker's. */
export interface System { android: string, sdk: number, flavor: string, build: string, emulator: boolean, webview: string }

/** What adb said about the device, read between `from` and `up` (ms since boot). `deep`: the state of Doze; `pid`: the
 *  app's process, null for none; `task`: the app is among the recent ones; `front`: its screen is the open one;
 *  `stopped`: it was stopped by force. A field that could not be read is missing. */
export interface Sample { kind: 'sample', scene: string, from: number, up: number, deep?: string, locked?: boolean, pid?: number | null, task?: boolean, front?: boolean, stopped?: boolean }
/** `deposit`: the message put into the account's mailbox for this scene, there at `up`; with pickup keys `account` is the
 *  number of the account. `watched`: the driver looked until `up`.
 *  `again`: the account was asked for a second time, after a network error. `broke`: the driver could not finish the
 *  scene; what it has of it says nothing. */
export type LaptopEntry = Sample | { kind: 'deposit', scene: string, up: number, id: string, account?: number } | { kind: 'watched', scene: string, up: number }
  | { kind: 'again', scene: string, why: string } | { kind: 'broke', scene: string, why: string } | AccountEntry
/** What the accounts themselves saw at the mediator, in the scenes with a pickup key. `up`: not before it was so.
 *  `grant`: what the mediator lists for the account number `account`, naming the key of the same number. `taken`: how many
 *  waited once the account had taken everything. `notice`: the mediator's message that there are grants, opened with the
 *  account's key. `ended`: what the mediator lists later. `left`: what waits after the run. `kept`: when the test message
 *  expires and whether it was handed over, before the start (not later than `before.up`) and after the run; written down
 *  before the account asks for its messages itself, which hands them over as well. `stored`: of what the mediator stores, how many
 *  records name each account or its key, and how many identifiers the two sides share; `exempt`: the registers left out of
 *  that, and how many records of each name both. `wires`: on how many connections
 *  each key was seen, and how many carried both. */
export type AccountEntry = { kind: 'grant', scene: string, up: number, account: number, state: 'active' | 'none' | 'unsupported' | 'other' } | { kind: 'taken', scene: string, up: number, count: number }
  | { kind: 'notice', scene: string, up: number, id: string } | { kind: 'ended', scene: string, up: number, state: 'expired' | 'gone' | 'other' } | { kind: 'left', scene: string, up: number, ids: string[] }
  | { kind: 'kept', scene: string, up: number, before: Kept & { up: number }, after: Kept } | { kind: 'stored', scene: string, up: number, records: number[], shared: number, exempt: Record<string, number> } | { kind: 'wires', scene: string, up: number, keys: number[], shared: number }
export interface Kept { expires: number | null, handed: boolean }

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
  /** The device holds no key of the account, but one of its own that the account lets look. */
  pickup?: Pickup
}
/** `as`: the situation the driver brings about. `keys`: how many pickup keys the device holds, each let look by the account
 *  of the same number; the device asks with `asks` for the account `of`. `grant`: what the mediator has listed for every
 *  account, `ended`: and for the one asked for before the job starts. `mail`: a test message waits for every account.
 *  `countAll`: the device takes the messages of the mediator for mail, and a notification is posted where none should be. */
export interface Pickup { as: string, keys: number, asks: number, of: number, grant: 'active' | 'none' | 'unsupported', ended?: 'expired' | 'gone', mail: boolean, countAll?: true }
type Seen = Situation['seen']
type Said = Situation['said']
const allSeen = (...f: Seen[]): Seen => (s, p, w) => { for (const g of f) { const off = g(s, p, w); if (off) return off } return null }
const allSaid = (...f: Said[]): Said => (e, j) => { for (const g of f) { const off = g(e, j); if (off) return off } return null }

const notOpen: Seen = (s) => (s.front === false ? null : 'the app was not shown to be in the background')
const saidNotOpen: Said = (e) => (e.state?.visible === false ? null : 'the app was open')
const sameProcess: Seen = (s, p) => (s.pid === p.old && s.task === true ? null : 'the app was not shown to be running in the background')
/** The process that scheduled the job is gone: none while waiting, the job's own one while it runs. */
const newProcess: Seen = (s, p, w) => (s.pid !== undefined && s.pid !== p.old && (w !== 'waiting' || s.pid === null) && (w !== 'run' || (s.pid !== null && s.pid === p.now)) ? null : 'the process was not shown to have ended')
const wentAway: Situation['once'] = [[(s, p) => s.pid === p.old, 'the old process was not seen running'], [(s) => s.pid === null, 'the process was not seen gone']]
const named = (e: DeviceEntry) => typeof e.process === 'string' && typeof e.pid === 'number'
const saidNewProcess: Said = (e, j) => (named(e) && named(j) && e.process !== j.process && e.pid !== j.pid ? null : 'the job ran in the process that scheduled it')
const locked: Seen = (s) => (s.locked === true ? null : 'the device was not shown to be locked')
const saidLocked: Said = (e) => (e.state?.locked === true ? null : 'the device was not locked')

const background = {
  seen: allSeen(notOpen, sameProcess),
  said: allSaid(saidNotOpen, (e, j) => (named(e) && e.process === j.process && e.pid === j.pid ? null : 'another process than the one in the background')),
}
const inLock = { seen: allSeen(notOpen, locked), said: allSaid(saidNotOpen, saidLocked) }
const OWN_KEY: Record<string, Situation> = {
  background: { title: 'app in the background', ...background },
  killed: { title: 'process ended', seen: allSeen(notOpen, newProcess), once: wentAway, said: allSaid(saidNotOpen, saidNewProcess) },
  locked: { title: 'device locked', ...inLock },
  swiped: { title: 'swiped away', seen: allSeen(notOpen, (s) => (s.task === false ? null : 'the app was not shown to be gone from the recent ones')), once: [[(s) => s.task === true, 'the app was not seen among the recent ones before']], said: saidNotOpen },
  doze: {
    title: 'Doze, process ended, device locked', held: true, once: wentAway, seen: allSeen(notOpen, locked, newProcess, (s) => (s.deep === 'IDLE' ? null : 'the device was not shown to be in Doze')),
    said: allSaid(saidNotOpen, saidLocked, saidNewProcess, (e) => (e.state?.idle === true ? null : 'the device was not in Doze')),
  },
  // there is no "it did not start" here: a window is open for less time than a job must be watched for
  window: {
    title: 'maintenance window of Doze, process ended, device locked', once: [...wentAway, [(s) => s.deep === 'IDLE', 'the device was not seen in Doze before']],
    seen: allSeen(notOpen, locked, newProcess, (s, _, w) => (s.deep === 'IDLE_MAINTENANCE' || (w === 'before' && s.deep === 'IDLE') ? null : 'the maintenance window was not shown to be open')),
    said: allSaid(saidNotOpen, saidLocked, saidNewProcess, (e) => (e.state?.idle === false ? null : 'Doze was in force')),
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

const withKey = (as: string, o: Partial<Pickup> = {}, title = OWN_KEY[as]!.title, code?: string): Situation => ({ ...OWN_KEY[as]!, title: `pickup key: ${title}`, pickup: { as, keys: 1, asks: 0, of: 0, grant: 'active', mail: true, ...o }, ...(code ? { control: { stage: 6, code } } : {}) })
export const SITUATIONS: Record<string, Situation> = {
  ...OWN_KEY,
  ...Object.fromEntries(Object.keys(OWN_KEY).filter((s) => !OWN_KEY[s]!.control).map((s) => [`pickup-${s}`, withKey(s)])),
  'pickup-two': withKey('locked', { keys: 2, asks: 1, of: 1 }, 'two accounts, each with its own'),
  'pickup-notice': withKey('locked', { mail: false }, 'control: only a message of the mediator waits', 'only-notice'),
  'pickup-count': withKey('locked', { mail: false, countAll: true }, 'control: a message of the mediator is taken for mail', 'false-mail'),
  'pickup-expired': withKey('locked', { ended: 'expired' }, 'control: the grant has expired', 'no-grant'),
  'pickup-revoked': withKey('locked', { ended: 'gone' }, 'control: the grant was taken back', 'no-grant'),
  'pickup-none': withKey('locked', { grant: 'none' }, 'control: no grant', 'no-grant'),
  'pickup-crossed': withKey('locked', { keys: 2, asks: 0, of: 1 }, 'control: the key of one account asks for another', 'no-grant'),
  'pickup-no-mux': withKey('locked', { grant: 'unsupported' }, 'control: a mediator without multiplexing', 'no-mux'),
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

export interface SceneResult { scene: string, title: string, runs: number, system: System | null, again: string | null, net: string[], newProcess: boolean | null, lateMs: number | null, stages: Stage[], claims: Claim[], ways: Ways | null,
  /** How many entries of a notification the run has, and whether it has its end. */
  notified: number, ended: boolean, disorder: string | null }
/** What else a scene with a pickup key shows, apart from the stages. */
export interface Claim { what: string, verdict: Verdict, why: string }
/** The two ways to tell mail from the mediator's own messages, and whether each told it right in this scene. `deposited`:
 *  how many messages the log shows to have been put there for the account before the start. `count`: mail waits where more
 *  is counted than was left once the account had taken everything. `envelope`: mail is what the mediator did not send. */
export interface Ways { deposited: number, count: { verdict: Verdict, why: string }, envelope: { verdict: Verdict, why: string } }

/** The most a delivery names. One that is full may have left something out. */
const PAGE = 100
/** Which no a step can give, by its code. A code from another step, or one of this file's own, is no reason that counts. */
const CODES: Record<string, string[]> = { key: ['no-key'], webcrypto: ['wrong-crypto'], signin: ['refused'], mux: ['no-mux', 'scope'], status: ['refused', 'foreign', 'no-grant'], delivery: ['refused', 'foreign', 'no-grant'], recount: ['refused', 'foreign', 'no-grant'], fetch: ['refused', 'foreign'] }
/** The steps of a run in their order. */
const ORDER = ['start', 'key', 'js', 'webcrypto', 'signin', 'mux', 'status', 'delivery', 'recount', 'fetch', 'says', 'notified', 'end']

/** What the system and the app note beside the steps. */
const BESIDE = ['net', 'stopped', 'profile']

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
    return [said('start'), said('key'), said('js'), said('webcrypto'), said('signin'), ...(s.pickup ? withPickupKey(s.pickup, start) : [seen(), posted(start)])]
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
    return e.outcome === 'yes' ? ['yes', ''] : e.outcome === 'no' ? ['no', e.why ?? 'no reason', CODES[kind]?.includes(e.code ?? '') ? e.code : undefined] : unreached(e) ?? undetermined(e.why ?? 'no reason')
  }
  /** Where no answer of the mediator came in time, and the system reported the app's network as blocked for the whole of
   *  the step: a no, with both observations. That one caused the other is not shown. Blocked for a part of it, or no network at all, is named and stays undetermined. */
  const unreached = (e: DeviceEntry): Finding | null => {
    // by the order of the entries, not by their times: two entries may share a millisecond. "stopped" ends no step
    const before = run.slice(0, run.indexOf(e)), from = before.map((x) => x.kind !== 'net' && x.kind !== 'stopped').lastIndexOf(true)
    if (e.outcome !== 'open' || e.code !== 'net' || from < 0) return null
    const isNet = (x: DeviceEntry) => x.kind === 'net', held = [before.slice(0, from).filter(isNet).at(-1), ...before.slice(from).filter(isNet)].map((x) => x?.net)
    if (held.every((n) => n === 'blocked')) return ['no', `no answer, while the system reported the app's network as blocked (${e.why ?? 'no reason'})`, 'net-blocked']
    return held.every((n) => n === 'open') ? null : undetermined(`the app's network during this step: ${held.map((n) => n ?? 'not known').join(', then ')} (${e.why ?? 'no reason'})`)
  }
  /** Why the entries of the run are not those of one look, in the order of its steps; null where they are. */
  const disorder = (): string | null => {
    const steps = ORDER.flatMap((k) => run.find((e) => e.kind === k) ?? [])
    if (steps.some((e, i) => i > 0 && run.indexOf(e) < run.indexOf(steps[i - 1]!))) return 'the entries are not in the order of the steps'
    if (steps.some((e, i) => i > 0 && e.up < steps[i - 1]!.up)) return 'the times are not in the order of the steps'
    const last = steps.findIndex((e) => e.outcome !== 'yes'), stray = last < 0 ? undefined : steps.slice(last + 1).find((e) => !['says', 'notified', 'end'].includes(e.kind))
    if (stray) return `"${stray.kind}" is recorded after "${steps[last]!.kind}", which ended the look`
    const extra = run.find((e) => !BESIDE.includes(e.kind) && !belongs(e.kind))
    return extra ? `"${extra.kind}" is recorded, which does not belong to this look` : null
  }
  /** Whether the look asks for a second count: nothing but messages of the mediator was found, as many as were counted. */
  const recounts = (): boolean => {
    const n = read('status'), d = read('delivery')
    return !Array.isArray(n) && !Array.isArray(d) && d.ids?.length === 0 && d.unknown === 0 && !!d.notices && d.notices.length < PAGE && d.notices.length === n.count
  }
  /** Whether a step of this kind belongs to the look, by what the steps before it gave. */
  const belongs = (kind: string): boolean => {
    if (!s.pickup) return ORDER.includes(kind) && !['mux', 'delivery', 'recount', 'says'].includes(kind)
    const n = read('status'), d = read('delivery')
    if (Array.isArray(n)) return ORDER.includes(kind) && kind !== 'fetch'   // that one is missing says more
    if (kind === 'recount') return n.count !== 0 && Array.isArray(d) || recounts()
    return kind === 'delivery' ? n.count !== 0 : ORDER.includes(kind) && kind !== 'fetch'
  }
  const seen = (): Finding => {
    const wrong = disorder()
    if (wrong) return undetermined(wrong)
    for (const kind of ['status', 'fetch']) { const r = said(kind); if (r[0] !== 'yes') return r }
    const { count } = read('status') as DeviceEntry, { ids } = read('fetch') as DeviceEntry
    if (typeof count !== 'number' || !Array.isArray(ids)) return undetermined('an answer without its count or ids')
    if (count !== ids.length) return undetermined(`the status counts ${count}, the fetch names ${ids.length}`)
    if (new Set(ids).size !== ids.length) return undetermined('a message is named twice')
    if (!deposits.every((d) => d.up <= start!.up)) return notRun('it is not shown that the message was there before the start')
    if (!deposits.length) return count === 0 ? ['no', 'nothing was deposited, and the mailbox is empty', 'empty'] : notRun('no deposit for this scene is recorded')
    return deposits.every((d) => ids.includes(d.id)) ? ['yes', ''] : ['no', 'the message of this scene is not among those named', 'missing']
  }
  const accountSaw = <K extends AccountEntry['kind']>(kind: K) => laptop.filter((e): e is Extract<AccountEntry, { kind: K }> => e.kind === kind), notice = accountSaw('notice').at(-1)
  /** What the accounts must have seen before the start, or the look says nothing about the grant; null where they did. */
  const lacking = (p: Pickup, start: DeviceEntry): string | null => {
    const grants = accountSaw('grant'), ended = accountSaw('ended').at(-1)
    if (start.slot !== p.asks) return 'the device did not ask with the key meant for it'
    for (let i = 0; i < p.keys; i++) if (!grants.some((g) => g.account === i && g.state === p.grant && g.up <= start.up)) return `it is not shown that the grant of account ${i} was "${p.grant}"`
    if (p.ended && !(ended?.state === p.ended && ended.up <= start.up)) return `it is not shown that the grant was "${p.ended}" before the start`
    if (p.grant === 'active' && !(notice && notice.up <= start.up)) return 'it is not shown that a message of the mediator waited'
    const own = [...deposits.map((d) => d.id), ...(notice ? [notice.id] : [])]
    if (deposits.length !== (p.mail ? p.keys : 0)) return `${deposits.length} deposits are recorded`
    for (let i = 0; p.mail && i < p.keys; i++) if (!deposits.some((d) => d.account === i && typeof d.id === 'string' && d.up <= start.up)) return `no deposit for account ${i} is shown before the start`
    return new Set(own).size !== own.length ? 'two deposits, or one and the message of the mediator, have the same id' : null
  }
  /** A step that the mediator answered over the connection, which has to have carried the account until then. A refusal is
   *  about the grant only where the connection never carried it, and is the named one only at the status. */
  const overMux = (kind: string): Finding => {
    const r = said(kind), e = read(kind), mux = read('mux')
    if (Array.isArray(e) || Array.isArray(mux)) return r
    if (r[0] === 'yes') return e.carried === true && mux.attached === true ? r : undetermined(`"${kind}" was answered, but it is not shown that the connection carried the account`)
    if (r[2] === 'no-grant' && mux.attached !== false) return kind === 'status' ? undetermined('refused, but it is not shown that the connection never carried the account') : [r[0], r[1], `late-${r[2]}`]
    return r
  }
  /** An answer whose entries leave out whether the connection carried the account. */
  const notWritten = (kind: string): boolean => { const e = read(kind), mux = read('mux'); return !Array.isArray(e) && !Array.isArray(mux) && e.outcome === 'yes' && kind !== 'mux' && (e.carried === undefined || mux.attached === undefined) }
  /** What the device found with its pickup key, and what it has to say then; null where an entry is missing. */
  const found = (p: Pickup): [Finding, Says | null] => {
    const [six, says] = told(p), d = read('delivery'), own = deposits.find((x) => x.account === p.of)
    // known to be another's is known, whatever else the look left open; what the device has to say does not change by it
    const foreign = overMux('status')[0] === 'yes' && overMux('delivery')[0] === 'yes' && !Array.isArray(d) && deposits.some((x) => x !== own && (d.ids?.includes(x.id) || d.notices?.includes(x.id)))
    return [foreign ? ['no', 'a message for another account is named', 'foreign'] : six, says]
  }
  const told = (p: Pickup): [Finding, Says | null] => {
    const ended = (kind: string, r: Finding): [Finding, Says | null] => [r, Array.isArray(read(kind)) || notWritten(kind) ? null : 'no-look']
    const mux = said('mux')
    if (mux[0] !== 'yes') return ended('mux', mux)
    const first = overMux('status')
    if (first[0] !== 'yes') return ended('status', first)
    const { count } = read('status') as DeviceEntry
    if (count === 0) return [['no', 'the mailbox is empty', 'empty'], 'none']
    const second = overMux('delivery')
    if (second[0] !== 'yes') return ended('delivery', second)
    const { ids, notices, unknown } = read('delivery') as DeviceEntry
    if (typeof count !== 'number' || !Array.isArray(ids) || !Array.isArray(notices) || typeof unknown !== 'number') return [undetermined('an answer without its count or ids'), 'no-look']
    const named = [...ids, ...notices], own = deposits.find((d) => d.account === p.of)
    let says: Says = ids.length ? 'mail' : 'no-look'
    if (recounts()) {
      if (overMux('recount')[0] !== 'yes') return ended('recount', overMux('recount'))
      const { count: again } = read('recount') as DeviceEntry
      if (typeof again !== 'number') return [undetermined('a second count without its number'), null]
      if (again !== count) return [undetermined(`counted ${count}, and then ${again}`), 'no-look']
      says = 'none'
    }
    if (named.length + unknown !== count) return [undetermined(`the status counts ${count}, the delivery names ${named.length + unknown}`), says]
    if (new Set(named).size !== named.length) return [undetermined('a message is named twice'), says]
    if (notice && ids.includes(notice.id)) return [['no', 'the message of the mediator is named as mail', 'foreign'], says]
    if (notice && !notices.includes(notice.id)) return [undetermined('the message of the mediator is not among those named'), says]
    if (ids.some((x) => x !== own?.id)) return [['no', 'mail is named that was not put there for this account', 'foreign'], says]
    if (!p.mail) return [unknown || notices.length !== 1 ? undetermined('something else waits besides the one message of the mediator') : ['no', 'only the message of the mediator waits', 'only-notice'], says]
    if (notices.some((x) => x !== notice?.id && x !== own?.id)) return [undetermined('a message is taken for one of the mediator, and nobody knows it'), says]
    return [own && ids.includes(own.id) ? ['yes', ''] : ['no', 'the message of this scene is not among those named', 'missing'], says]
  }
  const withPickupKey = (p: Pickup, start: DeviceEntry): Finding[] => {
    const lack = lacking(p, start), wrong = disorder()
    if (wrong) return [undetermined(wrong), notRun('stage 6 is not shown')]
    if (lack) return [notRun(lack), notRun('stage 6 is not shown')]
    let [six, due] = found(p)
    const word = read('says')
    if (Array.isArray(word)) six = word
    else if (due && word.says !== due) six = ['no', `the device says "${word.says}" where it has to say "${due}"`, word.says === 'mail' && six[2] === 'only-notice' ? 'false-mail' : 'wrong-word']
    const seven = posted(start)
    return [six, six[0] === 'no' && seven[0] === 'yes' ? ['no', 'a notification, though no mail was shown', 'false-alarm'] : seven]
  }
  const claims = (p: Pickup): Claim[] => {
    const over = end?.up ?? Infinity, claim = (what: string, known: boolean, yes: boolean, why: string): Claim => ({ what, verdict: !known ? 'undetermined' : yes ? 'yes' : 'no', why: known ? why : 'not recorded after the run' })
    const left = accountSaw('left').find((e) => e.up >= over), put = [...deposits.filter((d) => d.account === p.of).map((d) => d.id), ...(notice ? [notice.id] : [])]
    const gone = put.filter((x) => !left?.ids?.includes(x)).length, all = [claim('everything still waits for the account', Array.isArray(left?.ids) && put.length > 0, !gone, `${put.length - gone} of ${put.length} messages`)]
    if (p.keys < 2 || p.asks !== p.of) return all   // where the look is refused, nothing is handed over
    const kept = accountSaw('kept').find((e) => e.up >= over), stored = accountSaw('stored').find((e) => e.up >= over), wires = accountSaw('wires').find((e) => e.up >= over)
    const names = new Set(device.filter((e) => e.kind === 'profile').map((e) => e.profile)), exempt = Object.entries(stored?.exempt ?? {}).map(([k, n]) => `${k} ${n}`).join(', ')
    // the account's own question hands its messages over as well, so the reading has to lie before it
    const inTime = !!kept?.before && !!kept.after && !!left && kept.before.up <= start!.up && laptop.indexOf(kept) < laptop.indexOf(left)
    return [...all,
      claim('being handed over to the pickup key does not change how long a message is kept', inTime && typeof kept?.before.expires === 'number' && typeof kept.after.expires === 'number' && kept.before.handed === false && kept.after.handed, kept?.before?.expires === kept?.after?.expires, `its expiry moved by ${(kept?.after?.expires ?? 0) - (kept?.before?.expires ?? 0)} s`),
      claim('what the mediator stores for the two accounts shares no identifier outside its registers', !!stored?.exempt && typeof stored.shared === 'number' && stored.records?.length === 2 && stored.records.every((n) => n > 0), stored?.shared === 0, `${stored?.shared} shared, in ${stored?.records?.join(' and ')} records; left out: ${exempt || 'none'}`),
      claim('no connection of the device carried both keys', typeof wires?.shared === 'number' && wires.keys?.length === 2 && wires.keys.every((n) => n > 0), wires?.shared === 0, `${wires?.shared} carried both, of ${wires?.keys?.join(' and ')}; ${names.size === p.keys ? 'a profile of the WebView for each key' : 'no profile of the WebView for each key is recorded'}`)]
  }
  const ways = (): Ways | null => {
    const p = s.pickup
    if (!p || !start) return null
    const deposited = deposits.filter((d) => d.account === p.of && d.up <= start.up).length, there = deposited > 0, unknown = (why: string) => ({ verdict: 'undetermined' as Verdict, why })
    const off = broke || !job || until === undefined ? 'the scene did not come to its end' : situation(s, job, run, samples, until) ?? disorder() ?? lacking(p, start)
    const status = overMux('status'), mux = said('mux'), none = off ?? (mux[0] !== 'yes' ? `no connection: ${mux[1]}` : status[0] !== 'yes' ? status[1] : null)
    if (none) return { deposited, count: unknown(none), envelope: unknown(none) }
    const { count } = read('status') as DeviceEntry, taken = accountSaw('taken').at(-1), came = [...(notice ? [notice] : []), ...deposits.filter((d) => d.account === p.of)]
    const told = (mail: boolean, why: string) => ({ verdict: (mail === there ? 'yes' : 'no') as Verdict, why })
    // only what the envelopes named decides about them; a look that ended otherwise, refused or not answered, leaves it open
    const [six] = found(p), d = overMux('delivery'), right = six[0] === 'yes' || six[2] === 'only-notice', wrong = six[2] === 'foreign' || (six[2] === 'missing' && !(read('delivery') as DeviceEntry).unknown)
    return {
      deposited,
      count: typeof count !== 'number' || typeof taken?.count !== 'number' || !came.every((e) => e.up >= taken.up) ? unknown('what was left before the messages came is not recorded') : told(count > taken.count, `${count} counted, ${taken.count} left before`),
      envelope: count === 0 ? told(false, 'nothing was counted') : d[0] !== 'yes' ? unknown(d[1]) : !right && !wrong ? unknown(six[1])
        : { verdict: right ? 'yes' : 'no', why: six[1] || 'the message of this scene, and nothing else, is named as mail' },
    }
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
    newProcess: start && job && named(start) && named(job) ? start.process !== job.process : null, lateMs: start && typeof job?.dueUp === 'number' ? start.up - job.dueUp : null,
    stages: stages().map(([verdict, why, code], i) => ({ stage: i + 1, verdict, why, ...(code ? { code } : {}) })),
    claims: s.pickup && start ? claims(s.pickup) : [], ways: ways(),
    notified: run.filter((e) => e.kind === 'notified').length, ended: !!end, disorder: disorder(),
  }
}

/** What a scene comes to. A situation: the first stage that is not a yes decides. A control "failed as it should" only
 *  where every stage before the named one is a yes, that one is the named no, and nothing after it is a yes or a no;
 *  with `countAll` the notification that should not be there has to be there. The run has to have its end, and exactly as
 *  many notifications as belong to it. A claim that is no yes takes a yes away, and so do entries that contradict each
 *  other, at whatever stage: no yes, of a situation or of a control, rests on such a log. */
export function conclude(r: SceneResult): { verdict: Verdict, text: string } {
  const c = concludeStages(r)
  if (c.verdict === 'yes' && r.disorder) return { verdict: 'undetermined', text: `${c.text}; but ${r.disorder}` }
  const less = c.verdict === 'yes' ? r.claims.find((x) => x.verdict === 'no') ?? r.claims.find((x) => x.verdict === 'undetermined') : undefined
  return less ? { verdict: less.verdict, text: `${c.text}; but "${less.what}": ${less.verdict}, ${less.why}` } : c
}
function concludeStages(r: SceneResult): { verdict: Verdict, text: string } {
  const first = r.stages.find((x) => x.verdict !== 'yes'), at = first ? `stage ${first.stage}, ${STAGES[first.stage]}: ${first.verdict}, ${first.why}` : ''
  const control = SITUATIONS[r.scene]?.control, alarm = SITUATIONS[r.scene]?.pickup?.countAll === true
  if (!control) return first ? { verdict: first.verdict, text: at } : { verdict: 'yes', text: 'all seven stages' }
  if (first?.verdict === 'undetermined') return { verdict: 'undetermined', text: at }
  if (!first) return { verdict: 'no', text: 'passed, although it was made wrong' }
  const rest = r.stages.slice(first.stage)
  if (r.notified === (alarm ? 1 : 0) && first.stage === control.stage && first.code === control.code && rest.every((x) => (alarm ? x.code === 'false-alarm' : x.verdict === 'undetermined'))) {
    if (!r.ended) return { verdict: 'undetermined', text: `no end of the run; ${at}` }
    return { verdict: 'yes', text: `failed as it should, ${at}` }
  }
  return { verdict: 'no', text: `failed, but not as it should, ${at}` }
}
