// Asks adb about the device, over and over, and reads the answers. A line that is missing leaves its field out, and a
// field that is missing never counts as the situation (judge.ts). No imports at run time, as in judge.ts.
import type { Sample } from './judge'

export const PACKAGE = 'org.reallife.lab.backgroundprobe'

/** A loop in the device's own shell, one line a sample: over adb each question would take too long to fall into a run
 *  of a second. The clock is read before and after, so everything in the line was so between the two. The loop ends when
 *  nobody reads it any more, and after `n` lines. */
export const sampler = (n: number) => [
  `i=0; while [ $i -lt ${n} ]; do i=$((i+1)); read a z </proc/uptime`,
  'd=$(dumpsys deviceidle get deep)',
  "l=$(dumpsys trust | grep '(current)' | grep -o 'deviceLocked=[01]')",
  `p=$(pidof ${PACKAGE} || echo none)`,
  `r=$(dumpsys activity activities | grep -E 'topResumedActivity=|^ *ResumedActivity:')`,
  `case "$r" in "") f=;; *${PACKAGE}/*) f=1;; *) f=0;; esac`,
  `t=$(dumpsys activity recents | grep 'Recent #' | grep -c ${PACKAGE})`,
  `s=$(dumpsys package ${PACKAGE} | grep -o ' stopped=[a-z]*' | head -n 1)`,
  'read b z </proc/uptime',
  'echo "from=$a;deep=$d;$l;pid=$p;front=$f;tasks=$t;$s;up=$b;" || exit; done',
].join('; ')

export function readSample(line: string, scene: string): Sample | null {
  const at = (name: string) => new RegExp(`(?:^|;) ?${name}=([^;]*);`).exec(line)?.[1]
  const ms = (t: string | undefined) => { const m = /^(\d+)\.(\d\d)$/.exec(t ?? ''); return m ? Number(m[1]) * 1000 + Number(m[2]) * 10 : null }
  const from = ms(at('from')), up = ms(at('up'))
  if (from === null || up === null || up < from) return null
  const e: Sample = { kind: 'sample', scene, from, up }
  const deep = at('deep'), locked = at('deviceLocked'), pid = at('pid'), front = at('front'), tasks = at('tasks'), stopped = at('stopped')
  if (deep && /^[A-Z_]+$/.test(deep)) e.deep = deep
  if (locked === '1' || locked === '0') e.locked = locked === '1'
  if (pid === 'none') e.pid = null
  else if (pid && /^\d+$/.test(pid)) e.pid = Number(pid)
  if (front === '1' || front === '0') e.front = front === '1'
  if (tasks && /^\d+$/.test(tasks)) e.task = tasks !== '0'
  if (stopped === 'true' || stopped === 'false') e.stopped = stopped === 'true'
  return e
}
