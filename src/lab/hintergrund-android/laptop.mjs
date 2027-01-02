#!/usr/bin/env node
// Drives the background probe from the laptop: installs it, brings the device into each situation, puts a test message
// into the mailbox, lets the job come due, and prints what judge.ts reads from the two logs. README.md has the steps.
//
//   MEDIATOR_DID=did:peer:2… node laptop.mjs run --base http://10.0.2.2:7037 [--device <serial>] [scene …]
//   node laptop.mjs judge <file>       the same reading again, of a file under runs/
//
// Without a scene: all of those in which the device holds the account's own key. "pickup" stands for all in which it holds
// a pickup key instead; the accounts' keys are then on the laptop. They need a mediator with multiplexing on, and:
// --plain-base and PLAIN_MEDIATOR_DID, one without; REDIS, the command that asks the mediator's Redis (store.mjs). If
// --base is http://10.0.2.2 with a port that is not the mediator's, the driver passes it on and notes who shares a connection.
//
// Environment: ADB (default "adb"), PROBE_PIN (types the PIN of an emulator; a phone is unlocked by hand), RUNS (the
// folder for the logs, default runs/).
// The run changes three things on the device: it makes Android believe the battery is unplugged, it forces Doze, and it
// installs the probe with its key. At the end, also after an error or Ctrl+C, it undoes all three and checks that they
// are undone; for what it cannot undo it prints the commands. It never types or changes the PIN of a phone.
//
// The log is written after every scene and at the end, whatever happens. A scene that breaks off is undetermined, with
// its reason, and the next one is played.
//
// Exit: 0 every scene came to a yes or a no and every control failed as it should; 1 a control did not; 3 something is
// undetermined; 2 the whole run broke off, or something on the device could not be undone.

import { spawn, spawnSync } from 'node:child_process'
import { closeSync, mkdirSync, mkdtempSync, openSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { networkInterfaces, tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { Worker } from 'node:worker_threads'
import { SITUATIONS, STAGES, conclude, judgeScene, patienceOf } from './judge.ts'
import { PACKAGE, readSample, sampler } from './sample.ts'
import { holdDevice, noWeek } from './device.mjs'
import { deposit, freshSender } from './deposit.mjs'
import { openAccount } from './owner.mjs'
import { apart, kept } from './store.mjs'
import { assertAddress, localMediator } from './wire.ts'

const { values: opt, positionals: [command, ...rest] } = parseArgs({ allowPositionals: true, options: { base: { type: 'string' }, 'plain-base': { type: 'string' }, device: { type: 'string' } } })
const at = (p) => fileURLToPath(new URL(p, import.meta.url))
const pause = (ms) => new Promise((r) => setTimeout(r, ms))
let broken = null
/** Every wait of the run goes through here, so that Ctrl+C ends it at the next one. */
const sleep = async (ms) => { await pause(ms); if (broken) throw new Error(broken) }
const APK = at('android/app/build/outputs/apk/debug/app-debug.apk'), DELAY_S = 40

const [BIN, ...PRE] = [...(process.env.ADB ?? 'adb').split(' '), ...(opt.device ? ['-s', opt.device] : [])]
function adb(...args) {
  const r = spawnSync(BIN, [...PRE, ...args], { encoding: 'utf8', timeout: args[0] === 'install' ? 120_000 : 30_000, maxBuffer: 1 << 26 })
  if (r.error) throw r.error
  return r.stdout
}
const shell = (line) => adb('shell', line)
/** One quoted word for the device's shell. */
const q = (s) => `'${String(s).replaceAll("'", "'\\''")}'`
function tell(action, extras = {}) {
  const said = /data="([^"]*)"/.exec(shell(`am broadcast -n ${PACKAGE}/.Control -a ${action} ${Object.entries(extras).map(([k, v]) => `${typeof v === 'number' ? '--ei' : '--es'} ${k} ${q(v)}`).join(' ')}`))?.[1]
  if (!/^ok( did:\S+)*$/.test(said ?? '')) throw new Error(`the app did not do "${action}": ${said?.slice(0, 80) ?? 'no answer'}`)
  return said.split(' ').slice(1)
}
/** The app's log as it is now. A line that is not whole yet is left for the next time. */
const deviceLog = () => shell(`run-as ${PACKAGE} cat files/log.jsonl 2>/dev/null`).split('\n').flatMap((l) => { try { return [JSON.parse(l)] } catch { return [] } })

/** Which DID was named on which connection that was passed on; kept here and never written down. */
const named = []
/** Passes connections to `base` on to the mediator, which listens on the loopback address only. Needed where `base` is
 *  an address of this machine; an emulator reaches the loopback address itself, as 10.0.2.2. */
async function passOn(base, mediator) {
  const { hostname, port } = new URL(base), to = Number(new URL(mediator.restEndpoint).port), emulated = hostname === '10.0.2.2' && Number(port) !== to
  if (!emulated && !Object.values(networkInterfaces()).flat().some((i) => i.address === hostname)) return null
  const server = new Worker(new URL('./pass-on.mjs', import.meta.url), { workerData: { host: emulated ? '127.0.0.1' : hostname, port: Number(port), to, watch: true } })
  server.on('message', (m) => { if (m.did) named.push(m) })
  await new Promise((ok, no) => { server.on('error', (e) => { broken ??= `the way to the mediator broke: ${e.message}`; no(e) }); server.once('message', ok) })
  return server
}

/** What the run changes on the device: how it is undone, and what the device says when it is. Only a question that was
 *  answered counts: a failed one, or an error that merely names the service, leaves the change standing. */
const UNDO = [
  { what: 'the simulated battery', undo: ['shell', 'dumpsys battery reset'], ask: ['shell', 'dumpsys battery'], done: (t) => /Current Battery Service state/.test(t) && !/UPDATES STOPPED/.test(t) },
  { what: 'forced Doze', undo: ['shell', 'dumpsys deviceidle unforce'], ask: ['shell', 'dumpsys deviceidle'], done: (t) => /mForceIdle=false/.test(t) },
  { what: 'the probe and its key', undo: ['uninstall', PACKAGE], ask: ['shell', `pm list packages ${PACKAGE} && echo asked`], done: (t) => /^asked$/m.test(t) && !t.includes(`package:${PACKAGE}`), first: () => tell('delete') },
]
const commands = (of) => of.map((u) => `  ${[BIN, ...PRE].join(' ')} ${u.undo.join(' ')}`).join('\n')
/** Undoes everything, each on its own and checked, and gives back what is not undone. */
async function undoAll() {
  const left = []
  for (const u of UNDO) {
    let done = false
    for (let i = 0; i < 3 && !done; i++) {
      if (i) await pause(1000)
      try { u.first?.() } catch { /* the app is not there, or does not answer; uninstalling takes the key as well */ }
      try { adb(...u.undo) } catch { /* the check decides */ }
      try { done = u.done(adb(...u.ask)) } catch { /* not undone as far as we know */ }
    }
    if (!done) left.push(u)
  }
  return left
}

/** Reads the device all the time, from a loop on the device into a file; the lines are there also while this process
 *  waits for adb. */
function openSampler() {
  const dir = mkdtempSync(join(tmpdir(), 'background-probe-')), path = join(dir, 'samples'), fd = openSync(path, 'w')
  const child = spawn(BIN, [...PRE, 'shell', sampler(40_000)], { stdio: ['ignore', fd, 'ignore'] })
  child.on('error', () => {})
  closeSync(fd)
  return { lines: () => readFileSync(path, 'utf8').split('\n').slice(0, -1), close: () => { try { child.kill() } finally { rmSync(dir, { recursive: true, force: true }) } } }
}

async function run(scenes) {
  assertAddress(opt.base ?? '', true)
  const mediator = await localMediator(process.env.MEDIATOR_DID ?? ''), unsupported = scenes.some((s) => SITUATIONS[s].pickup?.grant === 'unsupported')
  if (unsupported) assertAddress(opt['plain-base'] ?? '', true)
  const plain = unsupported ? await localMediator(process.env.PLAIN_MEDIATOR_DID ?? '') : null
  // the probe is one package: installing or removing it would end a week
  holdDevice(adb)
  noWeek(adb)
  const onSignal = () => { console.log(broken ? 'still undoing what was changed on the device' : 'breaking off; what was changed on the device is undone'); broken ??= 'interrupted' }
  const runs = process.env.RUNS ?? at('runs/'), file = join(runs, `${new Date().toISOString().replace(/[:.]/g, '-')}.json`)
  const signals = ['SIGINT', 'SIGTERM', 'SIGHUP'], log = { scenes, device: [], laptop: [] }
  /** All at once, so that there is never half a log; what cannot be written is said, and undoing goes on. */
  const save = () => { try { mkdirSync(runs, { recursive: true }); writeFileSync(`${file}.part`, JSON.stringify(log)); renameSync(`${file}.part`, file) } catch (e) { broken ??= `the log cannot be written: ${e.message}` } }
  let servers = [], left = UNDO
  for (const s of signals) process.on(s, onSignal)
  console.log(`if this process is killed, these undo what it changed on the device:\n${commands(UNDO)}`)
  try {
    for (const [base, med] of [[opt.base, mediator], ...(plain && opt['plain-base'] !== opt.base ? [[opt['plain-base'], plain]] : [])]) {
      const server = await passOn(base, med)
      if (server) servers.push(server)
      console.log(server ? `passing ${base} on to the mediator` : `${base} is not an address of this machine; nothing is passed on`)
    }
    console.log('installing')
    if (!/Success/.test(adb('install', '-r', APK))) throw new Error('the app was not installed')
    await sleep(0)
    const pin = process.env.PROBE_PIN
    if (pin && !/ranchu|goldfish/.test(shell('getprop ro.hardware'))) throw new Error('PROBE_PIN is for an emulator only; unlock a phone by hand')
    await playAll(log, save, mediator, plain, pin)
  } catch (e) { broken ??= e.message } finally {
    for (const scene of scenes) if (!log.laptop.some((e) => e.scene === scene && (e.kind === 'watched' || e.kind === 'broke'))) log.laptop.push({ kind: 'broke', scene, why: `not reached: ${broken}` })
    save()
    try { left = await undoAll() } finally {
      if (left.length) { console.log(`NOT undone on the device: ${left.map((u) => u.what).join(', ')}. Run:\n${commands(left)}`); process.exitCode = 2 } else console.log('undone on the device: battery, Doze, app and key')
      await Promise.all(servers.map((x) => x.terminate()))
      for (const s of signals) process.off(s, onSignal)
    }
  }
  console.log(`\nwritten: ${file}`)
  if (broken) { console.log(`broken off: ${broken}`); process.exitCode = 2 }
  return file
}

/** Plays every scene of `log`, each with samples of its own, and hands the log to `save` after each. */
async function playAll(log, save, main, plain, pin) {
  const { laptop } = log
  let read = 0, samples = null
  /** Takes over the lines that came since; the last one belongs to `scene` as well. */
  const take = (scene) => { const all = samples.lines(), fresh = all.slice(read).map((l) => readSample(l, scene)).filter(Boolean); read = all.length; laptop.push(...fresh); return fresh }
  /** The next sample that began after this call. */
  const sample = async (scene) => {
    const now = Number(shell('cat /proc/uptime').split(' ')[0]) * 1000
    if (!(now > 0)) throw new Error('the device does not answer')
    for (const t = performance.now(); performance.now() < t + 20_000;) { const e = take(scene).findLast((x) => x.from >= now); if (e) return e; await sleep(100) }
    throw new Error('the device does not answer')
  }
  const until = async (scene, ok, ask, ms = 60_000) => {
    for (const t = performance.now(); performance.now() < t + ms; await sleep(200)) { const e = await sample(scene); if (ok(e)) return true; if (ask) { console.log(`  >> ${ask}`); ask = null } }
    return false
  }
  const calm = () => shell('dumpsys battery reset; dumpsys deviceidle unforce')
  const home = () => shell('input keyevent KEYCODE_HOME')
  const lock = async (scene) => { home(); shell('input keyevent KEYCODE_SLEEP'); await until(scene, (e) => e.locked) }
  const kill = async (scene) => { home(); await sleep(1500); await until(scene, (e) => { if (e.pid !== null) shell(`am kill ${PACKAGE}`); return e.pid === null }) }
  const doze = async (scene) => { await kill(scene); await lock(scene); shell('dumpsys battery unplug; dumpsys deviceidle force-idle deep'); await until(scene, (e) => e.deep === 'IDLE') }
  const enter = {
    background: home, 'no-mail': home, locked: lock, 'any-network': lock, killed: kill, doze, window: doze,
    'no-key': () => { home(); tell('delete') },
    stopped: () => { shell(`am force-stop ${PACKAGE}`) },
    async swiped(scene) {
      shell('input keyevent KEYCODE_APP_SWITCH'); await sleep(2000)
      if (pin) {   // an emulator; the first swipe may only close a hint of the launcher
        const [w, h] = /(\d+)x(\d+)/.exec(shell('wm size').split('\n').filter((l) => /\d+x\d+/.test(l)).at(-1)).slice(1).map(Number)
        for (let i = 0; i < 3 && (await sample(scene)).task; i++) { shell(`input swipe ${w >> 1} ${Math.round(h * 0.58)} ${w >> 1} ${Math.round(h * 0.08)} 60`); await sleep(1500) }
      }
      await until(scene, (e) => e.task === false, 'swipe the app "Background probe" away now')
      home()
    },
  }
  shell(`pm grant ${PACKAGE} android.permission.POST_NOTIFICATIONS`)
  let most = 0   // the longest log seen: a shorter answer is no answer
  const readLog = () => { const l = deviceLog(); most = Math.max(most, l.length); return l }
  const old = readLog().length
  /** The accounts of a scene with pickup keys, one for each of `keys`: each signs its grant, takes what waits, signs in
   *  anew, so that a message of the mediator waits, and lets the grant end where the scene asks for it. */
  const openAccounts = async (scene, p, near, keys) => {
    const accounts = [], say = async (kind, fields) => laptop.push({ kind, scene, up: (await sample(scene)).from, ...fields })
    for (const [i, key] of keys.entries()) {
      const a = await openAccount(near), listed = async (g) => { const all = await a.grants(), [one] = all; return !all.length ? null : all.length === 1 && one.grantId === g?.grantId && one.key === key && String(one.scope) === 'pickup' ? one.state : 'other' }
      let grant = null, state = null
      if (p.grant !== 'none') try { grant = await a.grant(key, p.ended === 'expired' ? 20 : 3600) } catch (e) { if (e.problem !== 'e.p.unsupportedType') throw e; state = 'unsupported' }
      await say('grant', { account: i, state: state ?? await listed(grant) ?? 'none' })
      accounts.push(a)
      const taken = await a.take()
      if (i === p.of) await say('taken', { count: taken })
      if (!grant) continue
      await a.again()
      const id = await a.notice()
      if (i !== p.of) continue
      await say('notice', { id })
      if (p.ended === 'gone') await a.revoke(grant.grantId)
      if (p.ended === 'expired') await sleep(Math.max(0, grant.exp * 1000 - Date.now()) + 1500)
      if (p.ended) await say('ended', { state: await listed(grant) ?? 'gone' })
    }
    return accounts
  }
  const putFor = (scene, account) => laptop.find((e) => e.kind === 'deposit' && e.scene === scene && e.account === account)
  /** What the accounts, the mediator's store and the connections show after the run. */
  const lookBack = async (scene, p, accounts, keys, before) => {
    const own = accounts[p.of], { from: up } = await sample(scene)
    // before the account asks: what it fetches counts as handed over as well
    if (before) laptop.push({ kind: 'kept', scene, up, before, after: await kept(putFor(scene, p.of).id, own.did) })
    await own.again()
    laptop.push({ kind: 'left', scene, up, ids: await own.ids() })
    if (p.keys < 2 || p.asks !== p.of) return
    if (process.env.REDIS) {
      const { records, shared, registers } = await apart(accounts.map((a, i) => [a.did, keys[i]]), main.did)
      laptop.push({ kind: 'stored', scene, up, records, shared, exempt: registers })
    }
    const on = keys.map((k) => new Set(named.filter((x) => x.did === k).map((x) => x.connection)))
    laptop.push({ kind: 'wires', scene, up, keys: on.map((x) => x.size), shared: [...on[0]].filter((c) => on[1].has(c)).length })
  }
  const play = async (scene) => {
    const { pickup: p } = SITUATIONS[scene], as = p?.as ?? scene, mediator = p?.grant === 'unsupported' ? plain : main, base = mediator === plain ? opt['plain-base'] : opt.base
    const near = { mediatorDid: mediator.did, base: new URL(mediator.restEndpoint).origin }
    calm(); shell('input keyevent KEYCODE_WAKEUP')
    if (pin && (await sample(scene)).locked) { shell('wm dismiss-keyguard'); await sleep(1500); shell(`input text ${q(pin)}; input keyevent KEYCODE_ENTER`) }
    if (!await until(scene, (e) => !e.locked, pin ? null : 'unlock the device', 300_000)) throw new Error('the device stayed locked')
    if (!pin) console.log('  >> leave the device alone until asked')
    shell(`am start -W -n ${PACKAGE}/.MainActivity`)
    const before = readLog().length, own = () => readLog().slice(before).filter((e) => e.scene === scene)
    let keys = []
    const account = () => { const dids = tell('account', { scene, mediator: mediator.did, base, ...(p ? { keys: p.keys } : {}) }); const es = own().filter((e) => e.kind === 'account' || e.kind === 'page').slice(-(p?.keys ?? 1)); keys = dids; return es.find((e) => e.outcome !== 'yes') ?? { ...es.at(-1), did: dids.length === (p?.keys ?? 1) ? dids[0] : undefined } }
    let made = account()
    // once more after a network error, and it is written down; the job itself never tries again
    if (made?.code === 'net') { console.log(`  no account: ${made.why}; asking once more`); laptop.push({ kind: 'again', scene, why: made.why }); await sleep(0); made = account() }
    const did = made?.did
    if (!did) throw new Error(`the app made no account: ${made?.why ?? 'no reason'}; is the mediator reachable from the device at ${base}?`)
    const accounts = p ? await openAccounts(scene, p, near, keys) : null
    for (const [account, to] of (accounts ? (p.mail ? accounts.map((a) => a.did) : []) : scene === 'no-mail' ? [] : [did]).entries()) {
      const { id } = await deposit(near, freshSender(), to), { from: up } = await sample(scene)
      laptop.push({ kind: 'deposit', scene, up, id, ...(p ? { account } : {}) })
    }
    const fresh = p?.keys > 1 && p.asks === p.of && process.env.REDIS ? { ...await kept(putFor(scene, p.of).id, accounts[p.of].did), up: (await sample(scene)).from } : null
    tell('schedule', { scene, delay: DELAY_S, network: scene === 'any-network' ? 'any' : 'connected', mediator: mediator.did, base, ...(p ? { of: accounts[p.of].did, slot: p.asks, 'count-all': p.countAll ? 1 : 0 } : {}) })
    const { dueUp } = own().find((e) => e.kind === 'scheduled')
    await sample(scene)   // one with the app as it was when it scheduled the job
    await enter[as](scene)
    const ended = () => { const es = own(); return es.some((e) => e.kind === 'end' && es.some((x) => x.kind === 'start' && x.run === e.run)) }
    for (let now = await sample(scene), opened = false; now.up < dueUp + patienceOf(scene) + 10_000 && !ended(); now = await sample(scene)) {
      if (as === 'window' && !opened && now.up > dueUp + 5_000) { shell('dumpsys deviceidle step'); opened = true }
    }
    const { up } = await sample(scene)
    laptop.push({ kind: 'watched', scene, up })
    if (p) await lookBack(scene, p, accounts, keys, fresh)
  }
  for (const scene of log.scenes) {
    if (broken) return
    console.log(`── ${SITUATIONS[scene].title}`)
    samples = openSampler(); read = 0
    try { await play(scene) } catch (e) {
      console.log(`  broke off: ${e.message}`)
      laptop.push({ kind: 'broke', scene, why: e.message })
    } finally {
      try { samples.close() } catch { /* the loop on the device ends by itself */ }
      let lost = null
      try { const now = readLog(); if (now.length < most) lost = `${now.length} of at least ${most} entries`; else log.device = now.slice(old) } catch (e) { lost = e.message }
      // what was read before stays, and the scene says why its own entries are missing
      if (lost) { console.log(`  the app's log was not read: ${lost}`); if (!laptop.some((e) => e.scene === scene && e.kind === 'broke')) laptop.push({ kind: 'broke', scene, why: `the app's log could not be read after it: ${lost}` }) }
      save()
    }
  }
}

function report(file) {
  const log = JSON.parse(readFileSync(file, 'utf8')), all = []
  let shown = ''
  for (const scene of log.scenes) {
    const r = judgeScene(log, scene), c = conclude(r)
    all.push({ scene, ...c })
    const y = r.system, on = y ? `Android ${y.android} (API ${y.sdk}), ${y.flavor}, ${y.build}, WebView ${y.webview}${y.emulator ? ', an emulator' : ''}` : shown
    if (on !== shown) console.log(`\nOn this system only: ${shown = on}`)
    console.log(`\n${r.title}: ${c.verdict.toUpperCase()}, ${c.text}`)
    console.log(`  runs ${r.runs}, new process ${r.newProcess ?? '-'}, after the due time ${r.lateMs === null ? '-' : `${(r.lateMs / 1000).toFixed(1)} s`}, network ${r.net.join(', then ') || '-'}`)
    if (r.again) console.log(`  the account was asked for a second time; the first answer: ${r.again}`)
    if (r.ways) console.log(`  deposited ${r.ways.deposited}; told rightly by the count: ${r.ways.count.verdict} (${r.ways.count.why}); by the envelopes: ${r.ways.envelope.verdict} (${r.ways.envelope.why})`)
    for (const s of r.stages) console.log(`  ${s.stage} ${STAGES[s.stage].padEnd(26)} ${s.verdict}${s.why ? ` (${s.why})` : ''}`)
    for (const k of r.claims) console.log(`  - ${k.what}: ${k.verdict} (${k.why})`)
  }
  if (all.some((c) => SITUATIONS[c.scene].control && c.verdict === 'no')) return 1
  return !all.length || all.some((c) => c.verdict === 'undetermined') ? 3 : 0
}

try {
  if (command === 'judge') process.exitCode = report(rest[0])
  else if (command === 'run') {
    const chosen = rest.flatMap((s) => (s === 'pickup' ? Object.keys(SITUATIONS).filter((x) => SITUATIONS[x].pickup) : [s])), unknown = chosen.find((s) => !Object.hasOwn(SITUATIONS, s))
    if (unknown) throw new Error(`no scene "${unknown}"; there are ${Object.keys(SITUATIONS).join(', ')}`)
    const code = report(await run([...new Set(chosen.length ? chosen : Object.keys(SITUATIONS).filter((s) => !SITUATIONS[s].pickup))]))
    process.exitCode ??= code
  } else throw new Error('run or judge')
} catch (e) { console.error(`no result: ${e.message}`); process.exitCode = 2 }
