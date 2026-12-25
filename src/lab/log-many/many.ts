// A person with a directory (her own log, judged by the devices' rule set of log-foundation) and many logs in
// which she stands as a writer (side.ts). What it takes to remove a device, in both ways her devices may stand
// in those logs, and what the other side of each log sees of it.
import { contentId, copy, genesis, join, order, replica, take, write, type Entry, type Replica } from '../log-foundation/graph'
import { devices as judgeDevices, mayServe } from '../log-foundation/rules'
import { catchUp } from '../log-foundation/exchange'
import { side, type Wrong } from './side'

export type Way = 'a key per device' | 'one shared key'
export const FOUNDER = 'founder'
/** A table by a name somebody chose (a device, a log): an object that has nothing nobody put there, so that a
 *  device called `constructor` or `__proto__` is a name like any other. Every such table of the bench is one. */
export const table = <T>(): Record<string, T> => Object.create(null) as Record<string, T>
/** what a table of another module has under a name, and nothing it only inherits */
export const under = <T>(o: Record<string, T>, name: string): T | undefined => Object.hasOwn(o, name) ? o[name] : undefined

/** `id`: the log's genesis. `control`: the control key made last, and `holder` the device that holds it. `held`:
 *  every control key ever made here, with the device that holds it (a device knows its own keys; what stands in
 *  the log is asked of the log). `root`: the key above them, made from the person's secret of recovery; no device
 *  holds it. `recovered`: how often it was used here. */
export interface Log { id: string, control: string, holder: string, held: Record<string, string>, root: string, recovered: number, at: Record<string, Replica>, other: Replica, sent: Entry[] }
/** `dir`: every device's replica of the directory. `logs`: per log, every device's replica, the other side's, and
 *  all that was ever written there (to hand it on in any order). `manager`: the device that holds the logs'
 *  control keys. `written`: entries the removal cost, by where. `wrote`: what each device keeps of the notes it
 *  wrote itself (with a shared key the log does not say which device wrote), and the entry it wrote one again as. */
export interface Person { id: number, way: Way, devices: string[], manager: string, dir: Record<string, Replica>, logs: Log[], written: { directory: number, logs: number }, wrote: Record<string, Array<{ i: number, id: string, text: string, again?: string }>>, wrong?: Slip }
/** ways of a device that are wrong on purpose. `no sealed key`: a change of the keys does not carry the new key.
 *  `by the directory`: a device writes with the newest key its directory has, whatever its replica of the log says.
 *  `no root key`: a log's genesis names no key above the control key. `one root key for all logs`: it names the
 *  same in every log. */
export type Slip = 'no sealed key' | 'by the directory' | 'no root key' | 'one root key for all logs' | 'drops only keys in use'
/** Every entry of this bench is written here, in the directory and in a log. Devices that wrote beside each other
 *  leave a head each, and an entry names so many heads and no more: with more, the writer joins them first. A
 *  join says nothing of its own. In a log (`l`) the joins go out with what is sent. */
export function put (r: Replica, writer: string, kind: string, body: unknown, l?: { sent: Entry[] }, texts: string[] = []): Entry {
  const joins = join(r, writer)
  if (l !== undefined) l.sent.push(...joins)
  puts += joins.length + 1
  return write(r, writer, kind, body, texts)
}
let puts = 0
/** how many entries a step wrote, joins and all: what a step is said to cost is counted here and nowhere else */
export const counted = (step: () => unknown): number => { const before = puts; step(); return puts - before }
/** a change of the keys always carries this many sealed texts, however many devices stay */
export const SLOTS = 8
/** With a shared key no more devices than a change carries sealed texts. With a key per device a change carries
 *  none, and nothing bounds the number. */
export const room = (way: Way, devices: number): void => { if (way === 'one shared key' && devices > SLOTS) throw new Error(`a change of the keys carries ${SLOTS} sealed texts: no more devices than that`) }

/** the directory as the devices' rule set reads it; read again only when the replica has more than it had
 *  (a replica only ever gains entries) */
const read = new WeakMap<Replica, { entries: number, view: ReturnType<typeof judgeDevices> }>()
export function directoryOf (r: Replica): ReturnType<typeof judgeDevices> {
  const entries = Object.keys(r.accepted).length
  const had = read.get(r)
  if (had !== undefined && had.entries === entries) return had.view
  const view = judgeDevices(r)
  read.set(r, { entries, view })
  return view
}
const controlOf = (i: number, manager: string): string => `control:${i}:${manager}`
/** The names of a device's key and of a shared key differ by their form, whatever a device is called: nothing
 *  reads from a name what a key is. */
export const deviceKey = (i: number, device: string): string => `key:${i}:device:${device}`
export const sharedKey = (i: number, epoch: number): string => `key:${i}:epoch:${epoch}`

/** how far a device's directory has the shared keys: the setting `epoch` as that replica has it */
export const epochAt = (p: Person, device: string): number => { const s = directoryOf(p.dir[device] as Replica).settings.epoch; return s === undefined ? 0 : s.value as number }
/** What stands in for sealing a key to a device: a text only who has the device's secret can make again and so
 *  recognise. The bench has no encryption; the secret is the device's name with a word in front, and it stands in
 *  the directory, which only the person's devices have. A slot is for one person, one log and one key: nothing of
 *  it comes again in another log. */
export const slot = (p: Person, device: string, i: number, key: string): string => contentId(JSON.stringify(['sealed', `secret of ${device} of person ${p.id}`, i, key]))
export const filler = (p: Person, i: number, key: string, n: number): string => contentId(JSON.stringify(['nobody', p.id, i, key, n]))
let persons = 0
/** the keys a device holds for a log: the first shared key, every one its directory has handed it, and every one a
 *  change in its replica of the log carries sealed to it */
function held (p: Person, device: string, i: number): string[] {
  const keys = new Set<string>()
  for (let e = 0; e <= epochAt(p, device); e++) keys.add(sharedKey(i, e))
  // (only a change in effect hands out a key: by the rule set's verdict, which has checked its form)
  const r = (p.logs[i] as Log).at[device] as Replica
  const inEffect = new Set(side(r).judged.filter((j) => j.kind === 'keys' && j.effect === 'in effect').map((j) => j.id))
  for (const e of order(r)) {
    if (!inEffect.has(e.id)) continue
    const b = e.body as { add: string[], sealed?: string[] }
    for (const key of b.add) if (b.sealed?.includes(slot(p, device, i, key)) === true) keys.add(key)
  }
  return [...keys].sort()
}
/** The key a device writes with in a log. With a key per device: its own. With a shared key: one it holds that is
 *  in use by its own replica of the log (not by what its directory says is newest), so that the entry stands
 *  where its key counts. If it holds none that is in use there, the newest it holds: the entry will not count. */
export function keyOf (p: Person, device: string, i: number): string {
  if (p.way === 'a key per device') return deviceKey(i, device)
  const mine = held(p, device, i)
  if (p.wrong === 'by the directory') return sharedKey(i, epochAt(p, device))
  const inUse = side((p.logs[i] as Log).at[device] as Replica).keys
  return mine.filter((k) => inUse.includes(k)).pop() ?? mine[mine.length - 1] as string
}

/** A person with her devices, the first of them managing, and `logs` logs. Every device has everything. */
export function person (way: Way, handed: string[], logs: number, wrong?: Slip): Person {
  // (the person's own list: what the caller does to its list afterwards reaches nothing here)
  const devices = [...handed]
  if (devices.length < 2) throw new Error('a manager and a device to remove are asked for')
  if (new Set(devices).size !== devices.length) throw new Error('a device is named twice')
  if (devices.includes(FOUNDER)) throw new Error('the founder key is no device')
  room(way, devices.length)
  const g = genesis(FOUNDER, 'person', { founder: FOUNDER })
  const first = replica(g)
  devices.forEach((d, n) => put(first, FOUNDER, 'admit', { device: d, caps: n === 0 ? ['write', 'manage'] : ['write'] }))
  const p: Person = { id: ++persons, way, devices, manager: devices[0] as string, dir: table(), logs: [], written: { directory: 0, logs: 0 }, wrote: table(), wrong }
  for (const d of devices) p.dir[d] = copy(first)
  // (the directory says the same before each of them: it is read once)
  const at = standing(p, p.manager)
  for (let i = 0; i < logs; i++) open(p, p.manager, at)
  // (at the start every device has everything)
  for (const d of devices) p.dir[d] = copy(p.dir[p.manager] as Replica)
  return p
}

/** the key above a log's control key: one per log, so that two logs of a person have no key in common */
export const rootOf = (p: Person, i: number): string => p.wrong === 'one root key for all logs' ? `root:${p.id}` : `root:${p.id}:${i}`

/** what a device's directory says of the devices that stand and of the shared keys */
const standing = (p: Person, device: string): { devices: string[], manager: string, epoch: number } => {
  const all = Object.entries(directoryOf(p.dir[device] as Replica).devices).filter(([, v]) => !v.removed)
  const manager = all.filter(([, v]) => v.caps.includes('manage')).map(([d]) => d).sort()[0]
  if (manager === undefined) throw new Error('this directory has no device that manages')
  return { devices: all.map(([d]) => d), manager, epoch: epochAt(p, device) }
}
/** the logs a device's directory lists, by their genesis */
export const listedAt = (p: Person, device: string): Set<string> => new Set(Object.entries(directoryOf(p.dir[device] as Replica).settings).filter(([f]) => f.startsWith('log:')).map(([, v]) => v.value as string))

/** A device opens a log: it lists it in its directory (a setting `log:<n>` with the log's genesis) and writes the
 *  genesis, which names the control key, the root key and the keys in use. It names the first two and holds
 *  neither; the control key is one of the device that manages by what the opening device's directory says. Every
 *  device gets a replica of the log; whether a device knows of the log is what its directory says. */
export function open (p: Person, device: string, by = standing(p, device)): number {
  const i = p.logs.length
  const known = by.devices
  const control = controlOf(i, by.manager)
  // (a log with a key per device says that a key in use lets keys in; one with a shared key does not)
  const body = p.way === 'a key per device' ? { control, keys: known.map((d) => deviceKey(i, d)).sort(), enter: true } : { control, keys: [sharedKey(i, by.epoch)] }
  const lg = genesis(control, 'side', p.wrong === 'no root key' ? body : { ...body, root: rootOf(p, i) })
  put(p.dir[device] as Replica, device, 'set', { field: `log:${i}`, value: lg.id })
  const at = table<Replica>()
  for (const d of p.devices) at[d] = replica(lg)
  p.logs.push({ id: lg.id, control, holder: by.manager, held: Object.assign(table<string>(), { [control]: by.manager }), root: rootOf(p, i), recovered: 0, at, other: replica(lg), sent: [] })
  return i
}

/** The device that manages admits a device to write: one entry in the directory. The device starts with the
 *  genesis of the directory and of every log and takes the rest from a device that has it. It writes in a log
 *  once its key is in use there: by the manager's `settle`, or by a device that stays (`bring`). */
export function admit (p: Person, device: string): void {
  if (device === FOUNDER || p.devices.includes(device)) throw new Error('a device is admitted once, and the founder key is no device')
  const d = p.dir[p.manager] as Replica
  // (asked before anything is written: with one more than the bound, neither `settle` nor `remove` would go on)
  room(p.way, Object.values(directoryOf(d).devices).filter((v) => !v.removed).length + 1)
  p.written.directory += counted(() => put(d, p.manager, 'admit', { device, caps: ['write'] }))
  p.devices.push(device)
  p.dir[device] = replica(d.accepted[d.log] as Entry)
  for (const l of p.logs) l.at[device] = replica(l.other.accepted[l.id] as Entry)
}

/** A device lists a log anew in its directory: one it holds (a replica with more than the genesis) and its directory does not
 *  list, because the listing fell with the removal of the device that opened it. The manager then brings the log
 *  in line like any other (`settle`), once it has the listing. `anyway`: written whatever the device's directory
 *  says, as a device with other code would. Whether it wrote. */
export function keep (p: Person, device: string, i: number, anyway = false): boolean {
  const l = p.logs[i] as Log
  const at = l.at[device]
  if (!anyway && (listedAt(p, device).has(l.id) || at === undefined || Object.keys(at.accepted).length < 2)) return false
  put(p.dir[device] as Replica, device, 'set', { field: `log:${i}`, value: l.id })
  return true
}

/** A device that stays lets in, in every log its directory lists and where its own key is in use, the devices its
 *  directory has as standing and the log has not: one `enter` per log, with its own key. It does not let in a
 *  key the log has dropped. With a shared key nobody is let in by an entry (the log does not take one). The number
 *  of entries written. */
export function bring (p: Person, by: string): number {
  if (p.way !== 'a key per device') return 0
  const stand = standing(p, by).devices
  const listed = listedAt(p, by)
  let written = 0
  p.logs.forEach((l, i) => {
    if (!listed.has(l.id)) return
    const at = l.at[by] as Replica
    const view = side(at)
    const mine = deviceKey(i, by)
    if (!view.keys.includes(mine)) return
    const add = stand.map((x) => deviceKey(i, x)).filter((k) => !view.keys.includes(k) && !view.dropped.includes(k)).sort()
    if (add.length === 0) return
    written += counted(() => l.sent.push(put(at, mine, 'enter', { add }, l)))
  })
  return written
}

/** a device writes a note in a log, with the key it has; the entry is kept to be handed on. `again`: the note that
 *  fell and that this one is written for (`lines` in side.ts says when that holds). */
export function note (p: Person, device: string, i: number, text: string, key = keyOf(p, device, i), again?: string): Entry {
  const l = p.logs[i] as Log
  const e = put(l.at[device] as Replica, key, 'note', again === undefined ? { text } : { text, again }, l)
  l.sent.push(e)
  ;(p.wrote[device] ??= []).push({ i, id: e.id, text })
  return e
}

/** A device writes again what it wrote in a log beside a change that dropped its key: by its own replica such a
 *  note has no effect, and nobody else can tell whose it was. It does so only if it holds a key in use there now
 *  (a removed device holds none), and once per note. Each new entry names the note it is written for, so that who
 *  reads the log takes it for the same note. The new entries, in the order the notes were written. */
export function again (p: Person, device: string, i: number, wrong?: 'again names nothing'): Entry[] {
  const at = (p.logs[i] as Log).at[device] as Replica
  const view = side(at)
  const key = keyOf(p, device, i)
  if (!view.keys.includes(key)) return []
  const fell = new Set(view.judged.filter((j) => j.effect === 'no effect: beside a change that drops its key').map((j) => j.id))
  const out: Entry[] = []
  for (const w of p.wrote[device] ?? []) {
    if (w.i !== i || w.again !== undefined || !fell.has(w.id)) continue
    const e = note(p, device, i, w.text, key, wrong === 'again names nothing' ? undefined : w.id)
    w.again = e.id
    out.push(e)
  }
  return out
}

/** The manager removes a device: one entry in the directory, with a shared key one more that says the keys have
 *  moved on (the removed device is not served the directory from here on). Then it brings its logs in line with
 *  the directory (`settle`): one entry in every log whose keys are not what the directory says. `logs`: it gets
 *  through these only. */
export function remove (p: Person, device: string, wrong?: Wrong, logs?: number[]): void {
  const d = p.dir[p.manager] as Replica
  // who stays: the devices the directory has as admitted and not removed, less this one
  room(p.way, Object.entries(directoryOf(d).devices).filter(([x, v]) => !v.removed && x !== device).length)
  p.written.directory += counted(() => put(d, p.manager, 'remove', { device }))
  if (p.way === 'one shared key') p.written.directory += counted(() => put(d, p.manager, 'set', { field: 'epoch', value: epochAt(p, p.manager) + 1 }))
  p.written.logs += settle(p, logs === undefined ? { wrong } : { wrong, logs }).written
}

/** The manager brings every log its directory lists in line with what the directory says, by the log as its own
 *  replica has it, whatever stands there:
 *
 *  - the control keys: asked of the log, not of who is said to hold them. If a control key stands there that the
 *    manager does not hold, the root key drops it, and adds one of the manager's if none of its own stands. That
 *    takes the person's secret (`secret`); without it a log in which no control key of the manager stands is out
 *    of its hands and is left. So the step can be taken again: a control key that turns up later is dropped then.
 *    A manager that added control keys of its own says so in its directory, once for the step: a setting
 *    `controls:<device>` with every control key it holds, by log.
 *    What a manager has of a log may be behind what was written there; its directory may know more. So it also
 *    drops, by name, every control key its directory names for the log and its replica shows neither added nor
 *    dropped: such a key counts for nothing the manager has not seen, whenever the entries with it arrive.
 *    `directory`: the one entry this wrote in the directory, if it did.
 *  - the keys in use: with a key per device, those of the devices that stand in the directory; with a shared key,
 *    the one of the directory's epoch alone, sealed to the devices that stand, among texts for nobody, always
 *    `SLOTS` in all. One entry, with the control key, and none if the keys are as they should be. With a key per
 *    device the key of a removed device is dropped also where it is not in use (once).
 *
 *  A log the directory does not list is not touched. With the secret the manager first takes a log from who has
 *  it (here: all that was ever written there). `own`: it does not, and goes by its own replica as it is; a log
 *  it has no replica of is left. `changed`: the logs it wrote in. */
export function settle (p: Person, o: { secret?: boolean, wrong?: Wrong | 'drops only the control keys it sees', logs?: number[], own?: boolean } = {}): { changed: number[], written: number, directory?: number } {
  const m = p.manager
  const stay = Object.entries(directoryOf(p.dir[m] as Replica).devices).filter(([, v]) => !v.removed).map(([x]) => x).sort()
  const gone = Object.entries(directoryOf(p.dir[m] as Replica).devices).filter(([, v]) => v.removed).map(([x]) => x).sort()
  room(p.way, stay.length)
  const listed = listedAt(p, m)
  const epoch = epochAt(p, m)
  const out: { changed: number[], written: number, directory?: number } = { changed: [], written: 0 }
  let made = false
  const wrong = o.wrong === 'drops only the control keys it sees' ? undefined : o.wrong
  // the control keys the manager's directory names, by log: every one a setting in effect there says
  const named = table<string[]>()
  if (o.secret === true && o.wrong !== 'drops only the control keys it sees') {
    const d = p.dir[m] as Replica
    const inEffect = new Set(directoryOf(d).judged.filter((j) => j.effect === 'in effect').map((j) => j.id))
    for (const e of order(d)) {
      const b = e.body as { field?: unknown, value?: unknown }
      if (e.kind !== 'set' || !inEffect.has(e.id) || typeof b.field !== 'string' || !b.field.startsWith('controls:') || typeof b.value !== 'object' || b.value === null) continue
      for (const [log, key] of Object.entries(b.value)) if (typeof key === 'string') (named[log] ??= []).push(key)
    }
  }
  p.logs.forEach((l, i) => {
    if (!listed.has(l.id) || o.logs?.includes(i) === false) return
    if (o.own === true && l.at[m] === undefined) return
    const had = l.at[m] !== undefined
    const at = l.at[m] ?? copy(l.other)
    l.at[m] = at
    if (o.secret === true && o.own !== true) for (const e of l.sent) take(at, e)
    const sent = l.sent.length
    // (under the wrong rule there is no control key to write with: the manager changes the keys with its key in use)
    const mine = keyOf(p, m, i)
    const stand = side(at).control
    const own = stand.filter((k) => l.held[k] === m)
    const foreign = stand.filter((k) => l.held[k] !== m)
    // (a log that is out of the manager's hands is left as it was, also in what the manager has of it)
    if (own.length === 0 && o.secret !== true) { if (!had) delete l.at[m]; return }
    // (what the replica shows of the control keys: every one a change in effect added or dropped, and the first)
    const shown = new Set([(at.accepted[at.log] as Entry).body as { control: string }].map((g) => g.control))
    const changes = new Set(side(at).judged.filter((j) => j.kind === 'control' && j.effect === 'in effect').map((j) => j.id))
    for (const id of changes) { const b = (at.accepted[id] as Entry).body as { drop: string[], add: string[] }; for (const k of [...b.drop, ...b.add]) shown.add(k) }
    const unseen = (named[l.id] ?? []).filter((k) => l.held[k] !== m && !shown.has(k))
    if (o.secret === true && (foreign.length > 0 || unseen.length > 0 || own.length === 0)) {
      const add: string[] = []
      if (own.length === 0) {
        const control = `control:${i}:${++l.recovered}:${m}`
        add.push(control); own.push(control)
        l.held[control] = m; l.control = control; l.holder = m
        made = true
      }
      l.sent.push(put(at, l.root, 'control', { drop: [...new Set([...foreign, ...unseen])].sort(), add }, l))
    }
    const ctl = own[own.length - 1] as string
    const view = side(at, wrong)
    const now = view.keys
    const want = p.way === 'a key per device' ? stay.map((x) => deviceKey(i, x)).sort() : [sharedKey(i, epoch)]
    // (the key of a removed device is dropped also where it is not in use, once: a device that does not know of
    // the removal may let it in)
    const never = p.way === 'a key per device' && p.wrong !== 'drops only keys in use' ? gone.map((x) => deviceKey(i, x)).filter((k) => !now.includes(k) && !view.dropped.includes(k)) : []
    const drop = [...now.filter((k) => !want.includes(k)), ...never]
    const add = want.filter((k) => !now.includes(k))
    if (drop.length + add.length > 0) {
      // (sealed texts only where the change carries them: with a key per device there are none to make)
      const bare = p.way === 'a key per device' || p.wrong === 'no sealed key' || add.length === 0
      const body = bare ? { drop, add } : { drop, add, sealed: add.flatMap((key) => [...stay.map((x) => slot(p, x, i, key)), ...Array.from({ length: SLOTS - stay.length }, (_, n) => filler(p, i, key, n))]).sort() }
      l.sent.push(put(at, wrong === 'a key in use changes the keys' ? mine : ctl, 'keys', body, l))
    }
    if (l.sent.length > sent) { out.changed.push(i); out.written += l.sent.length - sent }
  })
  // (said once, after the logs: every control key the manager holds, by the log's genesis)
  if (made) {
    const mine = Object.fromEntries(p.logs.flatMap((l) => Object.entries(l.held).filter(([, d]) => d === m).map(([k]) => [l.id, k] as [string, string])))
    out.directory = counted(() => put(p.dir[m] as Replica, m, 'set', { field: `controls:${m}`, value: mine }))
  }
  return out
}

/** The removed device tries what the manager did: it changes the keys of a log to one of its own, with the key it
 *  has (it holds no control key). */
export function usurp (p: Person, device: string, i: number): Entry {
  const l = p.logs[i] as Log
  const mine = `key:${i}:own:${device}`
  const e = put(l.at[device] as Replica, keyOf(p, device, i), 'keys', { drop: [keyOf(p, device, i)], add: [mine] }, l)
  l.sent.push(e)
  return e
}

/** two devices bring their directories level, if the giver may serve the taker (the devices' gate) */
export function syncDirectory (p: Person, a: string, b: string): boolean {
  let any = false
  for (const [from, to] of [[a, b], [b, a]] as Array<[string, string]>) {
    if (!mayServe(p.dir[from] as Replica, to)) continue
    catchUp(p.dir[to] as Replica, p.dir[from] as Replica, 50)
    any = true
  }
  return any
}
/** Whether a device hands a log on to another: its own directory has the taker as a device that stands, and by
 *  its own replica of the log no key of the taker's own was dropped and is out of use (with a shared key the log
 *  says nothing of a device, and the directory alone decides). Asked for every page, repair and content. A device
 *  whose key is not in use yet is served: it takes the log first and is let in then. */
export const serves = (p: Person, giver: string, taker: string, i: number): boolean => mayServe(p.dir[giver] as Replica, taker) && servesLog(p, giver, taker, i)
/** the part of `serves` that the giver's replica of the log says (for who has asked its directory already) */
export const servesLog = (p: Person, giver: string, taker: string, i: number): boolean => {
  if (p.way !== 'a key per device') return true
  const view = side((p.logs[i] as Log).at[giver] as Replica)
  return !(view.dropped.includes(deviceKey(i, taker)) && !view.keys.includes(deviceKey(i, taker)))
}

/** Two devices bring a log level, each handing on only what `serves` lets it (who has a log's entries hands them
 *  on: the log itself is not the directory). `open`: without the gate, wrong on purpose, and for tests that ask
 *  what a removed device does once it has its removal. `limit`, `between`: the pages, and what happens between
 *  two of them. */
export function syncLog (p: Person, i: number, a: string, b: string, o: { open?: boolean, limit?: number, between?: (n: number) => void } = {}): void {
  const l = p.logs[i] as Log
  for (const [from, to] of [[b, a], [a, b]] as Array<[string, string]>) {
    const party = o.open === true ? undefined : { as: to, gate: () => serves(p, from, to, i) }
    catchUp(l.at[to] as Replica, l.at[from] as Replica, o.limit ?? 50, [], party, o.between)
  }
}

/** A removed device comes by a log's entries all the same, past the gate: from a device with other code, or from
 *  the log's other side. For tests that ask what it does once it has its removal. */
export const tell = (p: Person, i: number, from: string, removed: string): void => syncLog(p, i, from, removed, { open: true })

/** The other side of a log takes in all that was written there, in the order given (`shuffle` moves entries; what
 *  comes before its predecessors is held back and let go later). A fresh replica each time. */
export function otherSide (p: Person, i: number, sequence: (sent: Entry[]) => Entry[] = (s) => s): Replica {
  const l = p.logs[i] as Log
  const r = copy(l.other)
  for (const e of sequence(l.sent)) take(r, e)
  return r
}
export const judgedById = (r: Replica, wrong?: Wrong): Record<string, string> => Object.fromEntries(side(r, wrong).judged.map((j) => [j.id, j.effect + (j.note === undefined ? '' : ` (${j.note})`)]).sort())
