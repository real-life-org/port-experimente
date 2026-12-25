// The device that manages is lost, or all devices are. What it takes to go on in every log without meeting anyone
// again, with a secret of recovery that no device holds: the founder key of the directory and the root key of
// every log are made from it. (many.ts: the person and her logs; side.ts: the rule set of a log.)
import { copy, order, type Entry, type Replica } from '../log-foundation/graph'
import { side } from './side'
import { FOUNDER, under, counted, directoryOf, epochAt, listedAt, otherSide, put, room, settle, type Log, type Person } from './many'

/** `found`: the logs the recovery brought in line. `missing`: the logs it did not: those the directory of the
 *  device does not list, and with `logs` those not named there or that the device has no replica of. In a
 *  missing log nothing was written: **the lost devices still write there with effect**, until the log is taken
 *  over (`adopt`). `unresolved`: named logs the device has, and in which it wrote nothing either, because its
 *  directory knows of a taking over that its replica of the log does not show. `written`: the entries the recovery cost, by where. */
export interface Recovery { device: string, found: number[], missing: number[], unresolved: number[], written: { directory: number, logs: number } }

/** How often the directory says that another device took managing over with the secret: the founder key admitted
 *  a device to manage, after the first time. (What `device` itself took over it knows without the log.) */
const takeovers = (d: Replica, device: string): number => order(d).filter((e) => e.kind === 'admit' && e.writer === FOUNDER && Array.isArray((e.body as { caps?: unknown }).caps) && (e.body as { caps: string[] }).caps.includes('manage')).slice(1).filter((e) => (e.body as { device: string }).device !== device).length
/** how often a replica of a log shows the root key changing the control keys, with effect */
const controlChanges = (r: Replica): number => side(r).judged.filter((j) => j.kind === 'control' && j.effect === 'in effect').length

/** what a store holds of the directory: a device's replica as it stands when this is called */
export const stored = (p: Person, device: string): Replica => copy(p.dir[device] as Replica)

/** The person, with her secret, makes `device` the one that manages and removes the devices in `lost`.
 *
 *  `device` is one she has (then it goes on from its own directory) or a new one (then from `directory`, what a
 *  store or another device holds). In the directory, with the founder key: the device is admitted to manage
 *  unless it does, a device that managed and stays is admitted anew to write only, each lost device is removed;
 *  with a shared key the new manager says that the keys have moved on. Then every log the directory lists is
 *  brought in line with it, with the secret (`settle` in many.ts): the control key where another device holds it,
 *  the keys in use wherever they differ. A log the directory does not list is not touched: the device does not
 *  know of it.
 *
 *  `logs`: the device has only what it has. It brings in line the logs named here, each by its own replica as
 *  it stands, and takes nothing in from elsewhere: what a lost device wrote and never handed on is not there.
 *  Without `logs` all that was ever written in a log is handed to the device first (somebody has it).
 *
 *  What a device has of a log says nothing of what was written there and has not reached it. One thing it can
 *  check against its directory: every earlier taking over wrote a change of the control keys in each log it
 *  brought in line. A named log that shows fewer such changes than the directory shows takings over is
 *  `unresolved`: a control key of an earlier manager may stand there that the device cannot name, and it writes
 *  nothing. Such a log is taken over later (`adopt`), once the device has it from who has more.
 *
 *  What cannot be done is refused before anything is written. */
export function recover (p: Person, o: { device: string, lost: string[], directory?: Replica, logs?: number[] }): Recovery {
  const isNew = !p.devices.includes(o.device)
  if (isNew && o.directory === undefined) throw new Error('a new device needs a directory to start from')
  if (o.device === FOUNDER || o.lost.includes(o.device)) throw new Error('the device that recovers is a device, and not a lost one')
  const start = isNew ? o.directory as Replica : p.dir[o.device] as Replica
  const had = directoryOf(start).devices
  const stay = new Set([...Object.entries(had).filter(([x, v]) => !v.removed && !o.lost.includes(x)).map(([x]) => x), o.device])
  room(p.way, stay.size)
  const d = isNew ? copy(start) : start
  if (isNew) { p.devices.push(o.device); p.dir[o.device] = d }
  const out: Recovery = { device: o.device, found: [], missing: [], unresolved: [], written: { directory: 0, logs: 0 } }
  const before = takeovers(start, o.device)
  const mine = under(had, o.device)
  if (mine === undefined || mine.removed || !mine.caps.includes('manage')) out.written.directory += counted(() => put(d, FOUNDER, 'admit', { device: o.device, caps: ['write', 'manage'] }))
  for (const [x, v] of Object.entries(had).sort()) if (x !== o.device && !v.removed && v.caps.includes('manage') && !o.lost.includes(x)) out.written.directory += counted(() => put(d, FOUNDER, 'admit', { device: x, caps: ['write'] }))
  for (const x of o.lost) if (under(had, x)?.removed !== true) out.written.directory += counted(() => put(d, FOUNDER, 'remove', { device: x }))
  if (p.way === 'one shared key' && o.lost.length > 0) out.written.directory += counted(() => put(d, o.device, 'set', { field: 'epoch', value: epochAt(p, o.device) + 1 }))
  p.manager = o.device
  const listed = listedAt(p, o.device)
  p.logs.forEach((l, i) => {
    const r = l.at[o.device]
    if (!listed.has(l.id) || (o.logs !== undefined && (!o.logs.includes(i) || r === undefined))) out.missing.push(i)
    else if (o.logs !== undefined && controlChanges(r as Replica) < before) out.unresolved.push(i)
    else out.found.push(i)
  })
  out.written.logs = settle(p, o.logs === undefined ? { secret: true } : { secret: true, own: true, logs: out.found }).written
  return out
}

/** The manager, with the person's secret, brings every log its directory lists in line with it: used by a
 *  recovery, and again when a log turns up that the directory did not list then. */
export const adopt = (p: Person): { changed: number[], written: number } => settle(p, { secret: true })

/** The lost device, in other hands, changes the keys of a log to one of its own, with a control key it held. It
 *  writes on what it has, whatever that is. */
export function seize (p: Person, device: string, i: number, control: string): { change: Entry, own: string } {
  const l = p.logs[i] as Log
  const at = l.at[device] as Replica
  const own = `key:${i}:own:${device}`
  const change = put(at, control, 'keys', { drop: side(at).keys, add: [own] }, l)
  l.sent.push(change)
  return { change, own }
}

/** The same one level up: it replaces the control keys by one of its own, with the root key. Only a device that
 *  held the person's secret can do this; `withKey` is what a device without it has to try with. */
export function seizeControl (p: Person, device: string, i: number, withKey?: string): { change: Entry, own: string } {
  const l = p.logs[i] as Log
  const at = l.at[device] as Replica
  const own = `control:${i}:own:${device}`
  const change = put(at, withKey ?? l.root, 'control', { drop: side(at).control, add: [own] }, l)
  l.sent.push(change)
  return { change, own }
}

/** every key the other side of a log gets to see: who wrote, and what the entries name */
export function seenBy (p: Person, i: number): string[] {
  const seen = new Set<string>()
  for (const e of Object.values(otherSide(p, i).accepted) as Entry[]) {
    seen.add(e.writer)
    const b = e.body as Record<string, unknown>
    for (const f of ['control', 'root']) if (typeof b?.[f] === 'string') seen.add(b[f] as string)
    for (const f of ['keys', 'drop', 'add', 'sealed']) if (Array.isArray(b?.[f])) for (const k of b[f] as string[]) seen.add(k)
  }
  return [...seen].sort()
}
