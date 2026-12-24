// The device that manages is lost, or all devices are. What it takes to go on in every log without meeting anyone
// again, with a secret of recovery that no device holds: the founder key of the directory and the root key of
// every log are made from it. (many.ts: the person and her logs; side.ts: the rule set of a log.)
import { copy, take, write, type Entry, type Replica } from '../log-foundation/graph'
import { side } from './side'
import { FOUNDER, SLOTS, deviceKey, directoryOf, epochAt, filler, listedAt, otherSide, sharedKey, slot, type Log, type Person } from './many'

/** `found`: the logs the directory lists, which the recovery took over. `missing`: the logs it does not list.
 *  `written`: the entries the recovery cost, by where. */
export interface Recovery { device: string, found: number[], missing: number[], written: { directory: number, logs: number } }

/** what a store holds of the directory: a device's replica as it stands when this is called */
export const stored = (p: Person, device: string): Replica => copy(p.dir[device] as Replica)

/** The person, with her secret, makes `device` the one that manages and removes the devices in `lost`.
 *
 *  `device` is one she has (then it goes on from its own directory) or a new one (then from `directory`, what a
 *  store or another device holds). In the directory, with the founder key: the device is admitted to manage, a
 *  device that managed and stays is admitted anew to write only, each lost device is removed; with a shared key
 *  the new manager says that the keys have moved on. Then every log the directory lists is taken over (`adopt`).
 *  A log the directory does not list is not touched: the device does not know of it. */
export function recover (p: Person, o: { device: string, lost: string[], directory?: Replica }): Recovery {
  const isNew = !p.devices.includes(o.device)
  if (isNew && o.directory === undefined) throw new Error('a new device needs a directory to start from')
  if (o.device === FOUNDER || o.lost.includes(o.device)) throw new Error('the device that recovers is a device, and not a lost one')
  const d = isNew ? copy(o.directory as Replica) : p.dir[o.device] as Replica
  if (isNew) { p.devices.push(o.device); p.dir[o.device] = d }
  const out: Recovery = { device: o.device, found: [], missing: [], written: { directory: 0, logs: 0 } }
  const managed = Object.entries(directoryOf(d).devices).filter(([x, v]) => !v.removed && v.caps.includes('manage') && x !== o.device && !o.lost.includes(x)).map(([x]) => x).sort()
  write(d, FOUNDER, 'admit', { device: o.device, caps: ['write', 'manage'] }); out.written.directory++
  for (const x of managed) { write(d, FOUNDER, 'admit', { device: x, caps: ['write'] }); out.written.directory++ }
  for (const x of o.lost) { write(d, FOUNDER, 'remove', { device: x }); out.written.directory++ }
  if (p.way === 'one shared key' && o.lost.length > 0) { write(d, o.device, 'set', { field: 'epoch', value: epochAt(p, o.device) + 1 }); out.written.directory++ }
  if (Object.keys(directoryOf(d).devices).filter((x) => !(directoryOf(d).devices[x] as { removed: boolean }).removed).length > SLOTS) throw new Error(`a change of the keys carries ${SLOTS} sealed texts: no more devices than that`)
  p.manager = o.device
  const took = adopt(p)
  out.written.logs = took.written
  out.found = took.adopted
  out.missing = p.logs.map((_, i) => i).filter((i) => !took.adopted.includes(i))
  return out
}

/** The manager, with the person's secret, takes over every log its directory lists and whose control key it does
 *  not hold: the root key replaces the control keys by one the manager holds, and that key sets the keys in use
 *  to what the manager's directory says: with a key per device, the keys of the devices that stand; with a
 *  shared key, a new one if the directory has moved on since the key in use, sealed to the devices that stand.
 *  Used by a recovery, and again when a log turns up that the directory did not list then.
 *
 *  The manager takes a log from who has it (here: all that was ever written there). */
export function adopt (p: Person): { adopted: number[], written: number } {
  const device = p.manager
  const view = directoryOf(p.dir[device] as Replica)
  const stay = Object.entries(view.devices).filter(([, v]) => !v.removed).map(([x]) => x).sort()
  const listed = listedAt(p, device)
  const epoch = epochAt(p, device)
  const out = { adopted: [] as number[], written: 0 }
  p.logs.forEach((l: Log, i) => {
    if (!listed.has(l.id) || l.holder === device) return
    out.adopted.push(i)
    const at = l.at[device] ?? copy(otherSide(p, i))
    for (const e of l.sent) take(at, e)
    l.at[device] = at
    const now = side(at)
    const control = `control:${i}:${++l.recovered}:${device}`
    l.sent.push(write(at, l.root, 'control', { drop: now.control, add: [control] })); out.written++
    l.control = control
    l.holder = device
    let body: { drop: string[], add: string[], sealed?: string[] }
    if (p.way === 'a key per device') {
      // (the keys in use become those of the devices that stand, whatever stood there)
      const theirs = stay.map((x) => deviceKey(i, x))
      body = { drop: now.keys.filter((k) => !theirs.includes(k)), add: theirs.filter((k) => !now.keys.includes(k)) }
    } else {
      const next = sharedKey(i, epoch)
      body = now.keys.length === 1 && now.keys[0] === next
        ? { drop: [], add: [] }
        : { drop: now.keys, add: [next], sealed: [...stay.map((x) => slot(p, x, i, next)), ...Array.from({ length: SLOTS - stay.length }, (_, n) => filler(p, i, next, n))].sort() }
    }
    if (body.drop.length + body.add.length > 0) { l.sent.push(write(at, control, 'keys', body)); out.written++ }
  })
  return out
}

/** The lost device, in other hands, changes the keys of a log to one of its own, with a control key it held. It
 *  writes on what it has, whatever that is. */
export function seize (p: Person, device: string, i: number, control: string): { change: Entry, own: string } {
  const l = p.logs[i] as Log
  const at = l.at[device] as Replica
  const own = `key:${i}:own:${device}`
  const change = write(at, control, 'keys', { drop: side(at).keys, add: [own] })
  l.sent.push(change)
  return { change, own }
}

/** The same one level up: it replaces the control keys by one of its own, with the root key. Only a device that
 *  held the person's secret can do this; `withKey` is what a device without it has to try with. */
export function seizeControl (p: Person, device: string, i: number, withKey?: string): { change: Entry, own: string } {
  const l = p.logs[i] as Log
  const at = l.at[device] as Replica
  const own = `control:${i}:own:${device}`
  const change = write(at, withKey ?? l.root, 'control', { drop: side(at).control, add: [own] })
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
