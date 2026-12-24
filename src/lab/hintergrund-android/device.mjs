// What both drivers (laptop.mjs, week/drive.mjs) share about the device: there is one package on it, so one driver at a
// time, and none that installs or removes it while a week is running.
import { spawnSync } from 'node:child_process'
import { mkdirSync, openSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { PACKAGE } from './sample.ts'
import { linesOf } from './week/judge.ts'

/** Takes a lock of the operating system that this process holds until it ends, however it ends. Throws where another holds it. */
export function hold(file, what) {
  // `flock` locks the open file, which it shares with this process; the lock stays when `flock` is gone
  const fd = openSync(file, 'a'), r = spawnSync('flock', ['-n', '3'], { stdio: ['ignore', 'ignore', 'ignore', fd] })
  if (r.error) throw new Error(`no lock could be taken (flock): ${r.error.message}`)
  if (r.status !== 0) throw new Error(`${what} is in use by another process`)
}

/** This device for this process alone. */
export function holdDevice(adb) {
  const serial = adb('get-serialno').trim(), dir = join(homedir(), '.cache', 'background-probe')
  if (!/^[\w.:-]+$/.test(serial) || serial === 'unknown') throw new Error('adb names no device')
  mkdirSync(dir, { recursive: true })
  hold(join(dir, `${serial}.lock`), 'the device')
}

/** Whether the probe is installed; throws where the device does not say. */
export function installed(adb) {
  const said = adb('shell', `pm list packages ${PACKAGE} && echo asked`)
  if (!/^asked\r?$/m.test(said)) throw new Error('the device does not say whether the probe is installed')
  return said.split(/\s+/).includes(`package:${PACKAGE}`)
}

/** Throws where a week is running, or was being started, or the device does not say. */
export function noWeek(adb) {
  if (!installed(adb)) return
  const said = adb('shell', `run-as ${PACKAGE} sh -c 'cat files/log.jsonl 2>/dev/null || [ ! -e files/log.jsonl ]' && echo && echo asked`)
  if (!/^asked\r?$/m.test(said)) throw new Error("the app's log cannot be read, so a week may be running")
  const log = linesOf(said.replace(/\s*asked\s*$/, '\n')).entries, over = new Set(log.filter((e) => ['week-stop', 'week-stopped', 'week-failed'].includes(e.kind)).map((e) => e.trial))
  if (log.some((e) => e.trial && !over.has(e.trial))) throw new Error('a week is running on this device: end it with "week/drive.mjs stop" and its folder, or with the button in the app')
}
