#!/usr/bin/env node
// Drives the background probe from the laptop: installs it, brings the device into each situation, puts a test message
// into the mailbox, lets the job come due, and prints what judge.ts reads from the two logs. README.md has the steps.
//
//   MEDIATOR_DID=did:peer:2… node laptop.mjs run --base http://10.0.2.2:7037 [--device <serial>] [scene …]
//   node laptop.mjs judge <file>       the same reading again, of a file under runs/
//
// Environment: ADB (default "adb"), PROBE_PIN (types the PIN of an emulator; a phone is unlocked by hand).
// Exit: 0 every scene came to a yes or a no and every control failed as it should; 1 a control did not; 3 something is
// undetermined; 2 the run broke off.

import { randomBytes } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { networkInterfaces } from 'node:os'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { Worker } from 'node:worker_threads'
import { pack, packRouted } from 'vti-tsp-10'
import { PATIENCE_MS, SITUATIONS, STAGES, conclude, judgeScene } from './judge.ts'
import { PACKAGE, SAMPLE, readSample } from './sample.ts'
import { assertAddress, encryptionKeyOf, identityOf, inTime, localMediator, post, sha256, signIn } from './wire.ts'

const { values: opt, positionals: [command, ...rest] } = parseArgs({ allowPositionals: true, options: { base: { type: 'string' }, device: { type: 'string' } } })
const at = (p) => fileURLToPath(new URL(p, import.meta.url))
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const APK = at('android/app/build/outputs/apk/debug/app-debug.apk'), DELAY_S = 40

function adb(...args) {
  const [bin, ...pre] = (process.env.ADB ?? 'adb').split(' ')
  const r = spawnSync(bin, [...pre, ...(opt.device ? ['-s', opt.device] : []), ...args], { encoding: 'utf8', timeout: 120_000, maxBuffer: 1 << 26 })
  if (r.error) throw r.error
  return r.stdout
}
const shell = (line) => adb('shell', line)
/** One quoted word for the device's shell. */
const q = (s) => `'${String(s).replaceAll("'", "'\\''")}'`
function tell(action, extras = {}) {
  const said = /data="([^"]*)"/.exec(shell(`am broadcast -n ${PACKAGE}/.Control -a ${action} ${Object.entries(extras).map(([k, v]) => `${typeof v === 'number' ? '--ei' : '--es'} ${k} ${q(v)}`).join(' ')}`))?.[1]
  if (said !== 'ok') throw new Error(`the app did not do "${action}": ${said ?? 'no answer'}`)
}
/** The app's log as it is now. A line that is not whole yet is left for the next time. */
const deviceLog = () => shell(`run-as ${PACKAGE} cat files/log.jsonl 2>/dev/null`).split('\n').flatMap((l) => { try { return [JSON.parse(l)] } catch { return [] } })

/** A message of a fresh sender into the account's mailbox, in the routed form of TSP. */
async function deposit(did, scene, up) {
  const io = { mediatorDid: process.env.MEDIATOR_DID, fetch, now: () => performance.now(), deadlineMs: 10_000 }
  const med = await localMediator(io.mediatorDid), sender = identityOf(new Uint8Array(randomBytes(32)))
  io.base = new URL(med.restEndpoint).origin
  assertAddress(io.base, false)
  const s = await signIn(io, med, sender)
  const inner = await pack(new Uint8Array(randomBytes(1100)), sender.did, did, { senderSigningKey: sender.edSecret, receiverEncryptionKey: encryptionKeyOf(did) })
  const outer = await packRouted(inner.bytes, [did], sender.did, med.did, { senderSigningKey: sender.edSecret, receiverEncryptionKey: med.x25519Pub })
  const id = await sha256(Buffer.from(inner.bytes).toString('base64url'))
  const { answer } = await inTime(io, med, (ask) => post(ask, s, '/inbound', 'application/octet-stream', outer.bytes))
  const m = answer.data.Stored?.messages
  if (m?.length !== 1 || m[0][0] !== did || m[0][1] !== id || answer.data.Stored.errors?.length) throw new Error('the mediator did not say that the test message is stored')
  return { kind: 'deposit', scene, up, state: 'stored', id }
}

/** Passes connections to `base` on to the mediator, which listens on the loopback address only. Needed where `base` is
 *  an address of this machine; an emulator reaches the loopback address itself, as 10.0.2.2. */
async function passOn(base, mediator) {
  const { hostname, port } = new URL(base)
  if (!Object.values(networkInterfaces()).flat().some((i) => i.address === hostname)) return null
  const server = new Worker(new URL('./pass-on.mjs', import.meta.url), { workerData: { host: hostname, port: Number(port), to: Number(new URL(mediator.restEndpoint).port) } })
  await new Promise((ok, no) => { server.once('error', no); server.once('message', ok) })
  return server
}

async function run(scenes) {
  assertAddress(opt.base ?? '', true)
  const mediator = await localMediator(process.env.MEDIATOR_DID ?? ''), server = await passOn(opt.base, mediator)
  const laptop = [], sample = (scene) => { const e = readSample(shell(SAMPLE), scene); if (!e) throw new Error('the device does not answer'); laptop.push(e); return e }
  const until = async (scene, ok, ask, ms = 60_000) => {
    for (const t = performance.now(); performance.now() < t + ms; await sleep(500)) { const e = sample(scene); if (ok(e)) return true; if (ask) { console.log(`  >> ${ask}`); ask = null } }
    return false
  }
  const calm = () => shell('dumpsys battery reset; dumpsys deviceidle unforce; dumpsys deviceidle step >/dev/null 2>&1; dumpsys deviceidle unforce')
  const home = () => shell('input keyevent KEYCODE_HOME')
  const lock = async (scene) => { home(); shell('input keyevent KEYCODE_SLEEP'); await until(scene, (e) => e.locked) }
  const kill = async (scene) => { home(); await sleep(1500); await until(scene, (e) => { if (e.alive) shell(`am kill ${PACKAGE}`); return !e.alive }) }
  const doze = async (scene) => { await kill(scene); await lock(scene); shell('dumpsys battery unplug; dumpsys deviceidle force-idle deep'); await until(scene, (e) => e.deep === 'IDLE') }
  const enter = {
    background: home, 'no-mail': home, locked: lock, killed: kill, doze, window: doze,
    'no-key': () => { home(); tell('delete') },
    stopped: () => { shell(`am force-stop ${PACKAGE}`) },
    async swiped(scene) {
      shell('input keyevent KEYCODE_APP_SWITCH'); await sleep(2000)
      if (process.env.PROBE_PIN) {   // an emulator; the first swipe may only close a hint of the launcher
        const [w, h] = /(\d+)x(\d+)/.exec(shell('wm size').split('\n').filter((l) => /\d+x\d+/.test(l)).at(-1)).slice(1).map(Number)
        for (let i = 0; i < 3 && sample(scene).task; i++) { shell(`input swipe ${w >> 1} ${Math.round(h * 0.58)} ${w >> 1} ${Math.round(h * 0.08)} 60`); await sleep(1500) }
      }
      await until(scene, (e) => e.task === false, 'swipe the app "Background probe" away now')
      home()
    },
  }
  console.log(server ? `passing ${opt.base} on to the mediator` : `${opt.base} is not an address of this machine; nothing is passed on`)
  console.log('installing'); if (!/Success/.test(adb('install', '-r', APK))) throw new Error('the app was not installed')
  shell(`pm grant ${PACKAGE} android.permission.POST_NOTIFICATIONS`)
  const old = deviceLog().length
  try {
    for (const scene of scenes) {
      console.log(`── ${SITUATIONS[scene].title}`)
      calm(); shell('input keyevent KEYCODE_WAKEUP')
      if (process.env.PROBE_PIN && sample(scene).locked) { shell('wm dismiss-keyguard'); await sleep(1500); shell(`input text ${q(process.env.PROBE_PIN)}; input keyevent KEYCODE_ENTER`) }
      if (!await until(scene, (e) => !e.locked, process.env.PROBE_PIN ? null : 'unlock the device', 300_000)) throw new Error('the device stayed locked')
      shell(`am start -W -n ${PACKAGE}/.MainActivity`)
      const before = deviceLog().length, own = () => deviceLog().slice(before).filter((e) => e.scene === scene)
      tell('account', { scene, mediator: mediator.did, base: opt.base })
      const made = own().find((e) => e.kind === 'account'), did = made?.did
      if (!did) throw new Error(`the app made no account: ${made?.why ?? 'no reason'}; is the mediator reachable from the device at ${opt.base}?`)
      if (scene !== 'no-mail') laptop.push(await deposit(did, scene, sample(scene).up))
      tell('schedule', { scene, delay: DELAY_S, mediator: mediator.did, base: opt.base })
      const { dueUp } = own().find((e) => e.kind === 'scheduled')
      await enter[scene](scene)
      const ended = () => own().some((e) => e.kind === 'end' && own().some((x) => x.kind === 'start' && x.run === e.run))
      for (let now = sample(scene), opened = false; now.up < dueUp + PATIENCE_MS + 10_000 && !ended(); now = sample(scene)) {
        if (scene === 'window' && !opened && now.up > dueUp + 5_000) { shell('dumpsys deviceidle step'); opened = true }
        await sleep(500)
      }
      const { up } = sample(scene)
      laptop.push({ kind: 'watched', scene, up })
    }
    const log = { device: deviceLog().slice(old), laptop }
    mkdirSync(at('runs/'), { recursive: true })
    const file = at(`runs/${new Date().toISOString().replace(/[:.]/g, '-')}.json`)
    writeFileSync(file, JSON.stringify({ scenes, ...log }))
    console.log(`\nwritten: ${file}`)
    return file
  } finally { calm(); try { tell('delete') } catch { console.log('the key on the device was not deleted; uninstall the app') } await server?.terminate() }
}

function report(file) {
  const log = JSON.parse(readFileSync(file, 'utf8')), all = []
  for (const scene of log.scenes) {
    const r = judgeScene(log, scene), c = conclude(r)
    all.push({ scene, ...c })
    console.log(`\n${r.title}${r.emulator ? ' (emulator)' : ''}: ${c.verdict.toUpperCase()}, ${c.text}`)
    console.log(`  runs ${r.runs}, new process ${r.newProcess ?? '-'}, after the due time ${r.lateMs === null ? '-' : `${(r.lateMs / 1000).toFixed(1)} s`}, WebView ${r.webview ?? '-'}`)
    for (const s of r.stages) console.log(`  ${s.stage} ${STAGES[s.stage].padEnd(26)} ${s.verdict}${s.why ? ` (${s.why})` : ''}`)
  }
  if (all.some((c) => SITUATIONS[c.scene].control && c.verdict === 'no')) return 1
  return !all.length || all.some((c) => c.verdict === 'undetermined') ? 3 : 0
}

try {
  if (command === 'judge') process.exitCode = report(rest[0])
  else if (command === 'run') {
    const unknown = rest.find((s) => !Object.hasOwn(SITUATIONS, s))
    if (unknown) throw new Error(`no scene "${unknown}"; there are ${Object.keys(SITUATIONS).join(', ')}`)
    process.exitCode = report(await run(rest.length ? rest : Object.keys(SITUATIONS)))
  } else throw new Error('run or judge')
} catch (e) { console.error(`no result: ${e.message}`); process.exitCode = 2 }
