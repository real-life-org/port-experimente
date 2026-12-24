// A person with a directory (her own log, judged by the devices' rule set of log-foundation) and many logs in
// which she stands as a writer (side.ts). What it takes to remove a device, in both ways her devices may stand
// in those logs, and what the other side of each log sees of it.
import { copy, genesis, replica, take, write, type Entry, type Replica } from '../log-foundation/graph'
import { devices as judgeDevices, mayServe } from '../log-foundation/rules'
import { catchUp } from '../log-foundation/exchange'
import { side, type Wrong } from './side'

export type Way = 'a key per device' | 'one shared key'
export const FOUNDER = 'founder'

export interface Log { control: string, at: Record<string, Replica>, other: Replica, sent: Entry[] }
/** `dir`: every device's replica of the directory. `logs`: per log, every device's replica, the other side's, and
 *  all that was ever written there (to hand it on in any order). `manager`: the device that holds the logs'
 *  control keys. `written`: entries the removal cost, by where. */
export interface Person { way: Way, devices: string[], manager: string, dir: Record<string, Replica>, logs: Log[], written: { directory: number, logs: number } }

const controlOf = (i: number): string => `control:${i}`
const deviceKey = (i: number, device: string): string => `key:${i}:${device}`
const sharedKey = (i: number, epoch: number): string => `key:${i}:epoch${epoch}`

/** how far a device's directory has the shared keys: the setting `epoch` as that replica has it */
const epochAt = (p: Person, device: string): number => { const s = judgeDevices(p.dir[device] as Replica).settings.epoch; return s === undefined ? 0 : s.value as number }
/** the key a device writes with in a log: its own, or the shared one of the epoch its directory has */
export const keyOf = (p: Person, device: string, i: number): string => p.way === 'a key per device' ? deviceKey(i, device) : sharedKey(i, epochAt(p, device))

/** A person with her devices, the first of them managing, and `logs` logs. Every device has everything. */
export function person (way: Way, devices: string[], logs: number): Person {
  if (devices.length < 2) throw new Error('a manager and a device to remove are asked for')
  const g = genesis(FOUNDER, 'person', { founder: FOUNDER })
  const first = replica(g)
  devices.forEach((d, n) => write(first, FOUNDER, 'admit', { device: d, caps: n === 0 ? ['write', 'manage'] : ['write'] }))
  const dir: Record<string, Replica> = {}
  for (const d of devices) dir[d] = copy(first)
  const ls: Log[] = []
  for (let i = 0; i < logs; i++) {
    const lg = genesis(controlOf(i), 'side', { control: controlOf(i), keys: way === 'a key per device' ? devices.map((d) => deviceKey(i, d)).sort() : [sharedKey(i, 0)] })
    const at: Record<string, Replica> = {}
    for (const d of devices) at[d] = replica(lg)
    ls.push({ control: controlOf(i), at, other: replica(lg), sent: [] })
  }
  return { way, devices, manager: devices[0] as string, dir, logs: ls, written: { directory: 0, logs: 0 } }
}

/** a device writes a note in a log, with the key it has; the entry is kept to be handed on */
export function note (p: Person, device: string, i: number, text: string, key = keyOf(p, device, i)): Entry {
  const l = p.logs[i] as Log
  const e = write(l.at[device] as Replica, key, 'note', { text })
  l.sent.push(e)
  return e
}

/** The manager removes a device: one entry in the directory, with a shared key one more that says the keys have
 *  moved on (the removed device is not served the directory from here on), and one entry in every log, written
 *  with that log's control key. */
export function remove (p: Person, device: string, wrong?: Wrong): void {
  const d = p.dir[p.manager] as Replica
  write(d, p.manager, 'remove', { device }); p.written.directory++
  const from = epochAt(p, p.manager)
  if (p.way === 'one shared key') { write(d, p.manager, 'set', { field: 'epoch', value: from + 1 }); p.written.directory++ }
  p.logs.forEach((l, i) => {
    const body = p.way === 'a key per device' ? { drop: [deviceKey(i, device)], add: [] } : { drop: [sharedKey(i, from)], add: [sharedKey(i, from + 1)] }
    // (under the wrong rule there is no control key to write with: the manager changes the keys with its key in use)
    const mine = p.way === 'a key per device' ? deviceKey(i, p.manager) : sharedKey(i, from)
    l.sent.push(write(l.at[p.manager] as Replica, wrong === 'a key in use changes the keys' ? mine : l.control, 'keys', body)); p.written.logs++
  })
}

/** The removed device tries what the manager did: it changes the keys of a log to one of its own, with the key it
 *  has (it holds no control key). */
export function usurp (p: Person, device: string, i: number): Entry {
  const l = p.logs[i] as Log
  const mine = `key:${i}:own:${device}`
  const e = write(l.at[device] as Replica, keyOf(p, device, i), 'keys', { drop: [keyOf(p, device, i)], add: [mine] })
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
/** two devices bring a log level (who has a log's entries hands them on: the log itself is not the directory) */
export function syncLog (p: Person, i: number, a: string, b: string): void {
  const l = p.logs[i] as Log
  catchUp(l.at[a] as Replica, l.at[b] as Replica, 50)
  catchUp(l.at[b] as Replica, l.at[a] as Replica, 50)
}

/** The other side of a log takes in all that was written there, in the order given (`shuffle` moves entries; what
 *  comes before its predecessors is held back and let go later). A fresh replica each time. */
export function otherSide (p: Person, i: number, sequence: (sent: Entry[]) => Entry[] = (s) => s): Replica {
  const l = p.logs[i] as Log
  const r = copy(l.other)
  for (const e of sequence(l.sent)) take(r, e)
  return r
}
export const judgedById = (r: Replica, wrong?: Wrong): Record<string, string> => Object.fromEntries(side(r, wrong).judged.map((j) => [j.id, j.effect + (j.note === undefined ? '' : ` (${j.note})`)]).sort())
