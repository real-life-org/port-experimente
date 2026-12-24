#!/usr/bin/env node
// Starts the week on a device, fetches the app's log, ends the week, and prints what week/judge.ts reads.
//
//   MEDIATOR_DID=did:peer:2… node week/drive.mjs start --base <address for the device> [--sender-base <address for send.mjs>]
//                                   [--accounts 10] [--hours 168] [--mean 120] [--device <serial>]
//   node week/drive.mjs pull  <folder>      the log so far; the week goes on
//   node week/drive.mjs stop  <folder>      the week ended, the log, the keys deleted and the app uninstalled
//   node week/drive.mjs judge <folder>
//
// Environment: ADB (default "adb"), RUNS (the folder for the weeks, default runs/).
import { spawnSync } from 'node:child_process'
import { randomInt, randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { mediatorAt } from '../wire.ts'
import { PACKAGE } from '../sample.ts'
import { belongs, judgeWeek, linesOf, reportOf } from './judge.ts'
import { planOf } from './plan.ts'

const { values: opt, positionals: [command, folder] } = parseArgs({ allowPositionals: true, options: {
  base: { type: 'string' }, 'sender-base': { type: 'string' }, accounts: { type: 'string', default: '10' }, hours: { type: 'string', default: '168' }, mean: { type: 'string', default: '120' }, device: { type: 'string' } } })
const at = (p) => fileURLToPath(new URL(p, import.meta.url)), APK = at('../android/app/build/outputs/apk/debug/app-debug.apk')
const [BIN, ...PRE] = [...(process.env.ADB ?? 'adb').split(' '), ...(opt.device ? ['-s', opt.device] : [])]
function adb(...args) {
  const r = spawnSync(BIN, [...PRE, ...args], { encoding: 'utf8', timeout: 120_000, maxBuffer: 1 << 28 })
  if (r.error) throw r.error
  if (r.status !== 0) throw new Error(`adb ${args[0]}: ${(r.stderr || r.stdout).trim().slice(0, 200)}`)
  return r.stdout
}
const q = (s) => `'${String(s).replaceAll("'", "'\\''")}'`
function tell(action, extras = {}) {
  const out = adb('shell', `am broadcast -n ${PACKAGE}/.Control -a ${action} ${Object.entries(extras).map(([k, v]) => `${typeof v === 'number' ? '--ei' : '--es'} ${k} ${q(v)}`).join(' ')}`)
  const said = /data="([^"]*)"/.exec(out)?.[1]
  if (said !== 'ok') throw new Error(`the app did not do "${action}": ${said ?? 'no answer'}`)
}
/** The app's log; none yet is an empty one. */
const deviceLog = () => adb('shell', `run-as ${PACKAGE} sh -c 'cat files/log.jsonl 2>/dev/null || [ ! -e files/log.jsonl ]'`)
const open = () => adb('shell', `am start -W -n ${PACKAGE}/.MainActivity`)
/** Waits until the app has written one of these entries for this week, and returns it with the log. */
async function written(trial, kinds, from = 0) {
  for (const until = Date.now() + 360_000; ;) {
    const log = linesOf(deviceLog()).entries, found = log.slice(from).find((e) => e.trial === trial && kinds.includes(e.kind))
    if (found) return { log, found }
    if (Date.now() > until) throw new Error(`the app wrote none of these: ${kinds.join(', ')}`)
    await new Promise((r) => setTimeout(r, 1000))
  }
}
async function end(trial) {
  const from = linesOf(deviceLog()).entries.length
  tell('week-end', { trial })
  const { found } = await written(trial, ['week-stopped', 'week-not-stopped'], from)
  if (found.kind !== 'week-stopped') throw new Error(`the week was not ended: ${found.why}`)
}
const whole = (file, text) => { writeFileSync(`${file}.part`, text); renameSync(`${file}.part`, file) }

async function start() {
  const accounts = Number(opt.accounts), hours = Number(opt.hours), meanMin = Number(opt.mean), trial = randomUUID(), mediatorDid = process.env.MEDIATOR_DID ?? ''
  // before anything on the device changes
  const plan = planOf({ from: 0, hours, meanMin, accounts, random: () => randomInt(2 ** 47) / 2 ** 47 })
  const med = await mediatorAt({ mediatorDid, base: opt.base ?? '' }, true), senderBase = opt['sender-base'] ?? new URL(med.restEndpoint).origin
  await mediatorAt({ mediatorDid, base: senderBase }, false)
  if (adb('shell', `pm list packages ${PACKAGE}`).split(/\s+/).includes(`package:${PACKAGE}`)) {
    const last = linesOf(deviceLog()).entries.findLast((e) => e.kind === 'week-start' || e.kind === 'week-stop')
    if (last?.kind === 'week-start') throw new Error('another week is running on this device: end it with "stop" and its folder, or with the button in the app')
  }
  if (!/Success/.test(adb('install', '-r', APK))) throw new Error('the app was not installed')
  adb('shell', `pm grant ${PACKAGE} android.permission.POST_NOTIFICATIONS`)
  // on the screen, so that the system does not halt the app while it makes the accounts
  open()
  tell('week', { trial, accounts, mediator: mediatorDid, base: opt.base })
  const { log, found } = await written(trial, ['week-start', 'week-failed'])
  if (found.kind === 'week-failed') throw new Error(`the week did not start: ${found.why}`)
  const made = log.filter((e) => e.trial === trial && e.kind === 'made')
  const dids = Array.from({ length: accounts }, (_, i) => made.find((e) => e.account === i && e.outcome === 'yes')?.did)
  if (dids.some((d) => !d)) {
    await end(trial)
    throw new Error(`${dids.filter((d) => !d).length} of ${accounts} accounts were not made: ${made.find((e) => e.outcome !== 'yes')?.why ?? 'no reason'}`)
  }
  // opened once, as after installing: an app that was never opened gets fewer jobs from the system
  adb('shell', 'input keyevent KEYCODE_HOME')
  open()
  const begun = Date.now(), dir = join(process.env.RUNS ?? at('../runs/'), `week-${new Date(begun).toISOString().replace(/[:.]/g, '-')}`)
  mkdirSync(dir, { recursive: true })
  whole(join(dir, 'week.json'), JSON.stringify({ trial, mediatorDid, senderBase, begun, hours, meanMin, accounts: dids, plan: plan.map((p) => ({ ...p, at: p.at + begun })) }))
  console.log(`the week has started: ${accounts} accounts, ${plan.length} messages planned over ${hours} h\n${dir}\nnext: node week/send.mjs ${dir}`)
}

const weekOf = (dir) => JSON.parse(readFileSync(join(dir, 'week.json'), 'utf8'))

function pull(dir) {
  const text = deviceLog()
  belongs(weekOf(dir), linesOf(text).entries)
  const file = join(dir, 'device.jsonl')
  // the log only grows: a shorter one is not this week's, or not whole
  if (existsSync(file) && !text.startsWith(readFileSync(file, 'utf8').replace(/[^\n]*$/, ''))) throw new Error('the log on the device does not continue the one fetched before; nothing was overwritten')
  whole(file, text)
  console.log(`fetched: ${text.split('\n').length - 1} entries`)
}

const report = (dir) => {
  const read = (name) => (existsSync(join(dir, name)) ? readFileSync(join(dir, name), 'utf8') : '')
  console.log(reportOf(judgeWeek({ week: weekOf(dir), sent: linesOf(read('sent.jsonl')), device: linesOf(read('device.jsonl')) })))
}

try {
  if (command === 'start') await start()
  else if (!folder || !existsSync(join(folder, 'week.json'))) throw new Error('start, or pull, stop or judge with the folder of a week')
  else if (command === 'pull') { pull(folder); report(folder) }
  else if (command === 'stop') { pull(folder); await end(weekOf(folder).trial); pull(folder); adb('uninstall', PACKAGE); console.log('the keys are deleted, the app is uninstalled'); report(folder) }
  else if (command === 'judge') report(folder)
  else throw new Error('start, pull, stop or judge')
} catch (e) { console.error(`no result: ${e.message}`); process.exitCode = 2 }
