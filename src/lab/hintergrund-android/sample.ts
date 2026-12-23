// Reads what adb said about the device. A line that is missing leaves its field out, and a field that is missing never
// counts as the situation (judge.ts). No imports, as in judge.ts.
import type { LaptopEntry } from './judge'

export const PACKAGE = 'org.reallife.lab.backgroundprobe'

/** The question. The time is asked last: everything before it was so at `up` or shortly before. */
export const SAMPLE = [
  'echo deep=$(dumpsys deviceidle get deep)',
  "echo locked=$(dumpsys trust | grep '(current)' | grep -o 'deviceLocked=[01]')",
  `echo pid=$(pidof ${PACKAGE} || echo none)`,
  `echo tasks=$(dumpsys activity recents | grep 'Recent #' | grep -c ${PACKAGE})`,
  `echo stopped=$(dumpsys package ${PACKAGE} | grep -o ' stopped=[a-z]*' | head -1)`,
  'echo up=$(cat /proc/uptime)',
].join('; ')

export function readSample(text: string, scene: string): LaptopEntry | null {
  const line = (name: string) => new RegExp(`^${name}=(.*)$`, 'm').exec(text)?.[1]?.trim()
  const up = /^(\d+)\.(\d\d) /.exec(line('up') ?? '')
  if (!up) return null
  const e: LaptopEntry = { kind: 'sample', scene, up: Number(up[1]) * 1000 + Number(up[2]) * 10 }
  const deep = line('deep'), locked = line('locked'), pid = line('pid'), tasks = line('tasks'), stopped = line('stopped')
  if (deep && /^[A-Z_]+$/.test(deep)) e.deep = deep
  if (locked === 'deviceLocked=1' || locked === 'deviceLocked=0') e.locked = locked.endsWith('1')
  if (pid && /^(none|[\d ]+)$/.test(pid)) e.alive = pid !== 'none'
  if (tasks && /^\d+$/.test(tasks)) e.task = tasks !== '0'
  if (stopped === 'stopped=true' || stopped === 'stopped=false') e.stopped = stopped.endsWith('true')
  return e
}
