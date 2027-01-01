// The driver of the background probe (src/lab/hintergrund-android/laptop.mjs) with a stand-in for adb: whatever ends a
// run, what it changed on the device is undone and checked, its port is closed, its log is written and it ends.
import { spawn } from 'node:child_process'
import { chmodSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import net from 'node:net'
import { networkInterfaces, tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { multibase } from 'vti-didcomm-013'

const PACKAGE = 'org.reallife.lab.backgroundprobe', LAPTOP = fileURLToPath(new URL('../src/lab/hintergrund-android/laptop.mjs', import.meta.url))
const service = (s: object) => `.S${Buffer.from(JSON.stringify(s)).toString('base64url')}`
/** The mediator is one that nobody runs: nothing here may reach a real one. */
const DID = `did:peer:2.V${multibase.encodeMultikey(multibase.MULTICODEC.ED25519_PUB, new Uint8Array(32).fill(1))}.E${multibase.encodeMultikey(multibase.MULTICODEC.X25519_PUB, new Uint8Array(32).fill(2))}`
  + service({ t: 'dm', s: [{ uri: 'http://127.0.0.1:1/mediator/v1', accept: ['didcomm/v2'] }] }) + service({ t: 'Authentication', s: 'http://127.0.0.1:1/mediator/v1/authenticate', id: '#auth' })

/** adb and a device: its state is three marks in a folder. It starts with everything changed, as a run may leave it, and
 *  FAIL names the commands that do nothing, DEAF the questions the device answers with an error. The line that asks for
 *  packages is run as it is, with a stand-in for pm, so that its own logic counts. The app makes no account in the
 *  scenes NONET names, in those of ONCE only the first time; its job starts and ends as soon as it is scheduled, or never with NOEND.
 *  With GONE the app's log is read whole twice after the job's end (its scheduling, its end), then not at all or in part. */
const ADB = `#!/bin/sh
cd "$STATE"; echo "$*" >> calls
for f in $FAIL; do case "$*" in *"$f"*) echo 'error: no'; exit 1;; esac; done
case "$*" in
  *'uninstall ${PACKAGE}'*) rm -f installed; echo Success;;
  *'install '*) touch installed; echo Success;;
  *'dumpsys battery reset'*) rm -f unplugged;;
  *'dumpsys battery'*) [ "$DEAF" = battery ] && { echo "Can't find service: battery"; exit 0; }; echo 'Current Battery Service state:'; [ -e unplugged ] && echo '  (UPDATES STOPPED -- use reset to restart)';;
  *'deviceidle unforce'*) rm -f forced;;
  *'while ['*) while :; do read a z </proc/uptime; echo "from=$a;deep=ACTIVE;deviceLocked=0;pid=100;front=0;tasks=1; stopped=false;up=$a;" || exit; sleep 0.05; done;;
  *'-a account'*) l="$*"; s=\${l#*scene \\'}; s=\${s%%\\'*}; n="$(cat "tried-$s" 2>/dev/null)x"; echo $n > "tried-$s"; o='"outcome":"yes"'; d=' did:key:x'
    case " $NONET " in *" $s "*) o='"outcome":"open","code":"net","why":"no answer"';; esac
    case " $ONCE " in *" $s "*) [ $n = x ] && o='"outcome":"open","code":"net","why":"no answer"';; esac
    case " $NOPAGE " in *" $s "*) o='"outcome":"open","why":"something else"';; esac
    echo "{\\"kind\\":\\"account\\",\\"scene\\":\\"$s\\",$o}" >> log; case "$o" in *yes*) ;; *) d=;; esac; echo "Broadcast completed: result=0, data=\\"ok$d\\"";;
  *'-a schedule'*) l="$*"; s=\${l#*scene \\'}; s=\${s%%\\'*}; read a z </proc/uptime; for e in "\\"scheduled\\",\\"dueUp\\":\${a%.*}000" '"start","run":"r"' '"end","run":"r"'; do echo "{\\"kind\\":$e,\\"scene\\":\\"$s\\",\\"up\\":1}" >> log; [ -n "$NOEND" ] && break; done; echo 'data="ok"';;
  *'log.jsonl'*) if [ -n "$GONE" ] && grep -q '"end"' log 2>/dev/null; then n="$(cat reads 2>/dev/null)x"; echo $n > reads; [ \${#n} -gt 2 ] && { [ "$GONE" = part ] && head -n 2 log; exit 0; }; fi; cat log 2>/dev/null; case "$*" in *'echo asked'*) echo; echo asked;; esac;;
  *'dumpsys deviceidle'*) if [ -e forced ]; then echo '  mForceIdle=true'; else echo '  mForceIdle=false'; fi;;
  *get-serialno*) echo "\${SERIAL:-test-1}";;
  *'pm list packages'*) pm() { [ "$DEAF" = pm ] && grep -q 'install -r' calls && { echo 'Failure calling service package' >&2; return 1; }; [ -e installed ] && echo 'package:${PACKAGE}'; return 0; }; line="$*"; eval "\${line#*shell }";;
  *'getprop ro.hardware'*) echo tensor;;
  *'cat /proc/uptime'*) cat /proc/uptime;;
esac
exit 0
`
let state = '', port = 0
/** An address of this machine that a phone could reach: the driver opens its port there. */
const host = Object.values(networkInterfaces()).flat().find((i) => i && i.family === 'IPv4' && /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(i.address))?.address
const connects = () => new Promise<boolean>((r) => { const c = net.connect(port, host!); c.once('connect', () => { c.destroy(); r(true) }); c.once('error', () => r(false)) })

beforeEach(async () => {
  expect(host, 'this machine has a private IPv4 address').toBeTruthy()
  state = mkdtempSync(join(tmpdir(), 'probe-test-'))
  for (const f of ['unplugged', 'forced', 'installed', 'calls']) writeFileSync(join(state, f), '')
  writeFileSync(join(state, 'adb'), ADB); chmodSync(join(state, 'adb'), 0o755)
  const s = net.createServer(); await new Promise<void>((r) => s.listen(0, host, r)); port = (s.address() as net.AddressInfo).port; await new Promise((r) => s.close(r))
})
afterEach(() => rmSync(state, { recursive: true, force: true }))

function drive(env: Record<string, string>, at?: (child: ReturnType<typeof spawn>, out: string) => void, scenes = ['background']) {
  const child = spawn(process.execPath, [LAPTOP, 'run', '--base', `http://${host}:${port}`, ...scenes], { env: { ...process.env, RUNS: join(state, 'runs'), NONET: '', ONCE: '', NOPAGE: '', NOEND: '', GONE: '', PROBE_PIN: '', FAIL: '', DEAF: '', STATE: state, HOME: state, ADB: join(state, 'adb'), MEDIATOR_DID: DID, ...env } })
  let out = ''
  for (const s of [child.stdout, child.stderr]) s.on('data', (d) => { out += d; at?.(child, out) })
  return new Promise<{ code: number | null, out: string }>((r) => child.on('close', (code) => r({ code, out })))
}
const left = () => ['unplugged', 'forced', 'installed'].filter((f) => existsSync(join(state, f)))
/** The one log the driver wrote. */
const written = () => {
  const files = readdirSync(join(state, 'runs'))
  expect(files, 'one whole log').toEqual([expect.stringMatching(/\.json$/)])
  return JSON.parse(readFileSync(join(state, 'runs', files[0]!), 'utf8')) as { scenes: string[], device: { kind: string, scene: string }[], laptop: { kind: string, scene: string, why?: string }[] }
}
const of = (kind: string) => written().laptop.filter((e) => e.kind === kind).map((e) => [e.scene, e.why])
const calls = () => readFileSync(join(state, 'calls'), 'utf8')

describe('background probe: the driver leaves the device as it was', () => {
  it('when the app cannot be installed: everything undone, the port closed, the process ended', async () => {
    let open: Promise<boolean> | undefined
    const { code, out } = await drive({ FAIL: 'install' }, (_, o) => { if (o.includes('passing')) open ??= connects() })
    expect(out).toContain('the app was not installed')
    expect(code).toBe(2)
    expect(await open, 'the port was open').toBe(true)
    expect(await connects(), 'the port is still open').toBe(false)
    expect(of('broke')).toEqual([['background', 'not reached: the app was not installed']])
    expect(calls()).toContain('dumpsys battery reset')
    expect(calls()).toContain('dumpsys deviceidle unforce')
    expect(left()).toEqual(['installed'])   // "uninstall" fails here as well, and that is said:
    expect(out).toMatch(/NOT undone on the device: the probe and its key\. Run:\n.*uninstall org\.reallife/)
  }, 30_000)
  it('when the device stops answering in the middle', async () => {
    const { code, out } = await drive({ FAIL: '/proc/uptime' })
    expect(out).toContain('the device does not answer')
    expect([code, left(), await connects()]).toEqual([3, [], false])
    expect(out).toContain('undone on the device: battery, Doze, app and key')
    expect(of('broke')).toEqual([['background', 'the device does not answer']])
  }, 30_000)
  it.each(['SIGINT', 'SIGTERM', 'SIGHUP'] as const)('on %s', async (signal) => {
    let sent = false
    const { code, out } = await drive({ NOEND: '1' }, (child, o) => { if (!sent && o.includes('──')) { sent = true; setTimeout(() => { child.kill(signal); child.kill(signal) }, 300) } }, ['no-mail', 'killed'])
    expect(out).toContain('broken off: interrupted')
    expect([code, left(), await connects()]).toEqual([2, [], false])
    expect(of('broke')).toEqual([['no-mail', 'interrupted'], ['killed', 'not reached: interrupted']])
  }, 30_000)
  it.each([['battery reset', 'the simulated battery', 'unplugged'], ['deviceidle unforce', 'forced Doze', 'forced'], ['uninstall', 'the probe and its key', 'installed']])('names the command where "%s" does nothing, and still undoes the rest', async (cmd, what, mark) => {
    // FAIL is split at spaces: the last word is enough
    const { code, out } = await drive({ FAIL: `${cmd.split(' ').at(-1)} /proc/uptime` })
    expect(left()).toEqual([mark])
    expect(out).toMatch(new RegExp(`NOT undone on the device: ${what}\\. Run:\\n.*${cmd}`))
    expect([code, await connects()]).toEqual([2, false])
  }, 30_000)
  it.each([['pm', 'uninstall', 'the probe and its key', 'uninstall org\\.reallife', 'pm list packages'], ['battery', 'reset', 'the simulated battery', 'dumpsys battery reset', 'dumpsys battery\n']])('says so where undoing fails and the question whether it is undone fails too: %s', async (deaf, cmd, what, line, ask) => {
    const { code, out } = await drive({ DEAF: deaf, FAIL: `${cmd} /proc/uptime` })
    expect(out).toMatch(new RegExp(`NOT undone on the device: ${what}\\. Run:\\n.*${line}`))
    expect(out).not.toContain('undone on the device: battery, Doze, app and key')
    expect(calls().split('install -r')[1]!.split(ask).length - 1, 'asked again').toBe(3)
    expect(code).toBe(2)
  }, 30_000)
  it('when adb is not there at all', async () => {
    const { code, out } = await drive({ ADB: join(state, 'none') })
    expect(out).toMatch(/no result: .*ENOENT/)   // before anything was changed
    expect([code, await connects()]).toEqual([2, false])
  }, 30_000)
  it('when the scenes ask for a mediator without multiplexing and none is named: before anything was changed', async () => {
    const { code, out } = await drive({}, undefined, ['pickup'])
    expect(out).toMatch(/no result: not an address of the local test mediator/)
    expect([code, left(), calls()]).toEqual([2, ['unplugged', 'forced', 'installed'], ''])
  }, 30_000)
  it('types no PIN into a phone', async () => {
    const { code, out } = await drive({ PROBE_PIN: '1234' })
    expect(out).toContain('PROBE_PIN is for an emulator only')
    expect([code, left()]).toEqual([2, []])
    expect(calls()).not.toContain('input text')
  }, 30_000)
})

describe('background probe: a scene that breaks off', () => {
  it('is undetermined with its reason, keeps what the others gave, and the next one is played', async () => {
    const { code, out } = await drive({ NOPAGE: 'background' }, undefined, ['no-mail', 'background', 'no-key'])
    expect([code, left()]).toEqual([3, []])
    const log = written()
    expect(log.scenes).toEqual(['no-mail', 'background', 'no-key'])
    expect(of('broke')).toEqual([['background', expect.stringContaining('something else')], ['no-key', expect.any(String)]])   // the deposit has no mediator here
    expect(out.split('>> leave the device alone until asked').length - 1, 'said in every scene, also where the device is unlocked already').toBe(3)
    expect(out).not.toContain('unlock the device')
    expect(of('watched')).toEqual([['no-mail', undefined]])
    expect(log.device.map((e) => `${e.scene} ${e.kind}`)).toEqual(['no-mail account', 'no-mail scheduled', 'no-mail start', 'no-mail end', 'background account', 'no-key account'])
    expect(log.laptop.filter((e) => e.kind === 'sample' && e.scene === 'no-mail').length).toBeGreaterThan(2)
    expect(out).toMatch(/app in the background: UNDETERMINED, .*broke this scene off: .*something else/)
  }, 60_000)
  it('asks for the account once more after a network error, says so, and not a third time', async () => {
    const { code, out } = await drive({ ONCE: 'no-mail', NONET: 'background', NOPAGE: 'killed' }, undefined, ['no-mail', 'background', 'killed'])
    expect(of('again')).toEqual([['no-mail', 'no answer'], ['background', 'no answer']])
    expect(of('broke')).toEqual([['background', expect.stringContaining('no answer')], ['killed', expect.stringContaining('something else')]])
    expect(calls().split("-a account --es scene 'no-mail'").length - 1).toBe(2)
    expect(calls().split("-a account --es scene 'background'").length - 1).toBe(2)
    expect(calls().split("-a account --es scene 'killed'").length - 1).toBe(1)
    expect(out).toContain('the account was asked for a second time; the first answer: no answer')
    expect(code).toBe(3)
  }, 60_000)
  it.each([['all', '0 of at least 4 entries'], ['part', '2 of at least 4 entries']])('says so where the app\'s log is lost at the end of a scene: %s', async (gone, lost) => {
    const { code, out } = await drive({ GONE: gone }, undefined, ['no-mail'])
    expect(of('watched')).toEqual([['no-mail', undefined]])
    expect(of('broke')).toEqual([['no-mail', `the app's log could not be read after it: ${lost}`]])
    expect(out).toMatch(/UNDETERMINED, .*the app's log could not be read/)
    expect(code).toBe(3)
  }, 60_000)
  it('leaves the log of the scenes before it, also where the driver is killed', async () => {
    let sent = false
    await drive({}, (child, o) => { if (!sent && o.includes('process ended')) { sent = true; child.kill('SIGKILL') } }, ['no-mail', 'killed'])
    expect(written().laptop.some((e) => e.kind === 'watched' && e.scene === 'no-mail')).toBe(true)
    expect(written().device.length).toBeGreaterThan(3)
  }, 60_000)
})

// ── one package on the device, two drivers ──
const DRIVE = fileURLToPath(new URL('../src/lab/hintergrund-android/week/drive.mjs', import.meta.url))
/** adb and a device with the app on it, as far as the week needs it. The app keeps its log until it is uninstalled. HANG:
 *  a week that is started never says so. MEET: "uninstall" waits, so that another driver can come in between. */
const APP = `#!/bin/sh
cd "$STATE"; echo "$*" >> calls
l="$*"; t=\${l#*trial \\'}; t=\${t%%\\'*}; say() { echo "{\\"trial\\":\\"$t\\",\\"up\\":1,\\"boot\\":1,\\"kind\\":$1}" >> log; }
case "$*" in
  *get-serialno*) echo test-1;;
  *'uninstall '*) [ -n "$MEET" ] && sleep 3; rm -f installed log running; echo Success;;
  *'install '*) touch installed; echo Success;;
  *'-a week-end'*) if [ -e running ] && [ "$(cat running)" != "$t" ]; then say '"week-not-stopped","why":"another week is running"'; else [ -e running ] && say '"week-stop"'; rm -f running; say '"week-stopped"'; fi; echo 'data="ok"';;
  *'-a week '*) echo "$t" > running; say '"system","scene":"week"'; [ -n "$HANG" ] || { say '"made","outcome":"yes","account":0,"did":"did:key:'$t'"'; say '"week-start"'; }; echo 'data="ok"';;
  *'log.jsonl'*) [ -e installed ] || exit 1; cat log 2>/dev/null; case "$*" in *'echo asked'*) echo; echo asked;; esac;;
  *'pm list packages'*) [ -e installed ] && echo 'package:${PACKAGE}'; echo asked;;
esac
exit 0
`
describe('background probe: a week is not ended by anything but its own folder', () => {
  beforeEach(() => { writeFileSync(join(state, 'adb'), APP); rmSync(join(state, 'installed')) })
  const week = (args: string[], env: Record<string, string> = {}, at?: (child: ReturnType<typeof spawn>, out: string) => void) => {
    const child = spawn(process.execPath, [DRIVE, ...args], { env: { ...process.env, RUNS: join(state, 'runs'), STATE: state, HOME: state, HANG: '', MEET: '', ADB: join(state, 'adb'), MEDIATOR_DID: DID, ...env } })
    let out = ''
    for (const s of [child.stdout, child.stderr]) s.on('data', (d) => { out += d; at?.(child, out) })
    return new Promise<{ code: number | null, out: string, dir: string }>((r) => child.on('close', (code) => r({ code, out, dir: /^\/.*week-\S+$/m.exec(out)?.[0] ?? '' })))
  }
  const start = (env = {}, at?: Parameters<typeof week>[2]) => week(['start', '--base', 'http://10.0.2.2:7037', '--sender-base', 'http://127.0.0.1:7037', '--accounts', '1', '--hours', '1'], env, at)
  const there = () => existsSync(join(state, 'installed')), running = () => (existsSync(join(state, 'running')) ? readFileSync(join(state, 'running'), 'utf8').trim() : null)
  const trial = (dir: string) => (JSON.parse(readFileSync(join(dir, 'week.json'), 'utf8')) as { trial: string }).trial

  it('starts and stops, and the other driver and a second start leave a running week alone', async () => {
    const a = await start()
    expect(a.out).toContain('the week has started')
    expect([a.code, running()]).toEqual([0, trial(a.dir)])
    const before = calls().length
    for (const other of [await start(), await drive({})]) { expect(other.out).toContain('a week is running on this device'); expect(other.code).toBe(2) }
    expect(calls().slice(before)).not.toMatch(/install -r|uninstall|week-end|-a delete/)
    expect(running()).toBe(trial(a.dir))
    expect((await week(['stop', a.dir])).code).toBe(0)
    expect([there(), running()]).toEqual([false, null])
  }, 60_000)
  it('the folder of an earlier week ends no later one, also where both are in one log', async () => {
    const a = await start(), log = readFileSync(join(state, 'log'), 'utf8')
    // A ended with the button in the app; B then started on the same installation
    writeFileSync(join(state, 'log'), `${log}{"trial":"${trial(a.dir)}","kind":"week-stop","up":1,"boot":1}\n`); rmSync(join(state, 'running'))
    const b = await start()
    expect([b.code, running()]).toEqual([0, trial(b.dir)])
    const wrong = await week(['stop', a.dir])
    expect([wrong.code, running(), there()]).toEqual([2, trial(b.dir), true])
    expect(wrong.out).toContain('another week is running')
    expect((await week(['stop', b.dir])).code).toBe(0)
  }, 60_000)
  it('no driver comes in between the end of a week and the removal of the app', async () => {
    const a = await start()
    let other: ReturnType<typeof start> | undefined, probe: ReturnType<typeof drive> | undefined
    const poll = setInterval(() => { if (!other && calls().includes('uninstall')) { other = start(); probe = drive({}) } }, 50)
    try { expect((await week(['stop', a.dir], { MEET: '1' })).code).toBe(0) } finally { clearInterval(poll) }
    for (const o of [await other!, await probe!]) { expect(o.out).toContain('the device is in use by another process'); expect(o.code).toBe(2) }
    expect([there(), running()]).toEqual([false, null])
  }, 60_000)
  it('a start that was killed leaves a folder that cleans the device', async () => {
    const poll: { t?: ReturnType<typeof setInterval> } = {}
    const a = await start({ HANG: '1' }, (child) => { poll.t ??= setInterval(() => { if (running()) child.kill('SIGKILL') }, 100) })
    clearInterval(poll.t)
    expect(running()).toBe(trial(a.dir))
    expect((await start()).out).toContain('a week is running on this device')
    expect((await week(['judge', a.dir])).out).toContain('not started to the end')
    expect((await week(['stop', a.dir])).code).toBe(0)
    expect([there(), running()]).toEqual([false, null])
  }, 60_000)
})
