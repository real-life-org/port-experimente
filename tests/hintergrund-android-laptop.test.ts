// The driver of the background probe (src/lab/hintergrund-android/laptop.mjs) with a stand-in for adb: whatever ends a
// run, what it changed on the device is undone and checked, its port is closed and it ends.
import { spawn } from 'node:child_process'
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import net from 'node:net'
import { networkInterfaces, tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { multibase } from 'vti-didcomm-013'

const PACKAGE = 'org.reallife.lab.backgroundprobe', LAPTOP = fileURLToPath(new URL('../src/lab/hintergrund-android/laptop.mjs', import.meta.url))
const service = (s: object) => `.S${Buffer.from(JSON.stringify(s)).toString('base64url')}`
const DID = `did:peer:2.V${multibase.encodeMultikey(multibase.MULTICODEC.ED25519_PUB, new Uint8Array(32).fill(1))}.E${multibase.encodeMultikey(multibase.MULTICODEC.X25519_PUB, new Uint8Array(32).fill(2))}`
  + service({ t: 'dm', s: [{ uri: 'http://127.0.0.1:7037/mediator/v1', accept: ['didcomm/v2'] }] }) + service({ t: 'Authentication', s: 'http://127.0.0.1:7037/mediator/v1/authenticate', id: '#auth' })

/** adb and a device: its state is three marks in a folder. It starts with everything changed, as a run may leave it, and
 *  FAIL names the commands that do nothing, DEAF the questions the device answers with an error. The line that asks for
 *  packages is run as it is, with a stand-in for pm, so that its own logic counts. */
const ADB = `#!/bin/sh
cd "$STATE"; echo "$*" >> calls
for f in $FAIL; do case "$*" in *"$f"*) echo 'error: no'; exit 1;; esac; done
case "$*" in
  *'uninstall ${PACKAGE}'*) rm -f installed; echo Success;;
  *'install '*) touch installed; echo Success;;
  *'dumpsys battery reset'*) rm -f unplugged;;
  *'dumpsys battery'*) [ "$DEAF" = battery ] && { echo "Can't find service: battery"; exit 0; }; echo 'Current Battery Service state:'; [ -e unplugged ] && echo '  (UPDATES STOPPED -- use reset to restart)';;
  *'deviceidle unforce'*) rm -f forced;;
  *'while ['*) exec sleep 60;;
  *'dumpsys deviceidle'*) if [ -e forced ]; then echo '  mForceIdle=true'; else echo '  mForceIdle=false'; fi;;
  *'pm list packages'*) pm() { [ "$DEAF" = pm ] && { echo 'Failure calling service package' >&2; return 1; }; [ -e installed ] && echo 'package:${PACKAGE}'; return 0; }; line="$*"; eval "\${line#*shell }";;
  *'getprop ro.hardware'*) echo tensor;;
  *'cat /proc/uptime'*) echo '100.00 100.00';;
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

function drive(env: Record<string, string>, at?: (child: ReturnType<typeof spawn>, out: string) => void) {
  const child = spawn(process.execPath, [LAPTOP, 'run', '--base', `http://${host}:${port}`, 'background'], { env: { ...process.env, PROBE_PIN: '', FAIL: '', DEAF: '', STATE: state, ADB: join(state, 'adb'), MEDIATOR_DID: DID, ...env } })
  let out = ''
  for (const s of [child.stdout, child.stderr]) s.on('data', (d) => { out += d; at?.(child, out) })
  return new Promise<{ code: number | null, out: string }>((r) => child.on('close', (code) => r({ code, out })))
}
const left = () => ['unplugged', 'forced', 'installed'].filter((f) => existsSync(join(state, f)))
const calls = () => readFileSync(join(state, 'calls'), 'utf8')

describe('background probe: the driver leaves the device as it was', () => {
  it('when the app cannot be installed: everything undone, the port closed, the process ended', async () => {
    let open: Promise<boolean> | undefined
    const { code, out } = await drive({ FAIL: 'install' }, (_, o) => { if (o.includes('passing')) open ??= connects() })
    expect(out).toContain('the app was not installed')
    expect(code).toBe(2)
    expect(await open, 'the port was open').toBe(true)
    expect(await connects(), 'the port is still open').toBe(false)
    expect(calls()).toContain('dumpsys battery reset')
    expect(calls()).toContain('dumpsys deviceidle unforce')
    expect(left()).toEqual(['installed'])   // "uninstall" fails here as well, and that is said:
    expect(out).toMatch(/NOT undone on the device: the probe and its key\. Run:\n.*uninstall org\.reallife/)
  }, 30_000)
  it('when the device stops answering in the middle', async () => {
    const { code, out } = await drive({ FAIL: '/proc/uptime' })
    expect(out).toContain('the device does not answer')
    expect([code, left(), await connects()]).toEqual([2, [], false])
    expect(out).toContain('undone on the device: battery, Doze, app and key')
  }, 30_000)
  it.each(['SIGINT', 'SIGTERM', 'SIGHUP'] as const)('on %s', async (signal) => {
    let sent = false
    const { code, out } = await drive({}, (child, o) => { if (!sent && o.includes('──')) { sent = true; setTimeout(() => { child.kill(signal); child.kill(signal) }, 300) } })
    expect(out).toContain('no result: interrupted')
    expect([code, left(), await connects()]).toEqual([2, [], false])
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
    expect(calls().split(ask).length - 1, 'asked again').toBe(3)
    expect(code).toBe(2)
  }, 30_000)
  it('when adb is not there at all', async () => {
    const { code, out } = await drive({ ADB: join(state, 'none') })
    expect(out).toMatch(/NOT undone on the device: the simulated battery, forced Doze, the probe and its key/)
    expect([code, await connects()]).toEqual([2, false])
  }, 30_000)
  it('types no PIN into a phone', async () => {
    const { code, out } = await drive({ PROBE_PIN: '1234' })
    expect(out).toContain('PROBE_PIN is for an emulator only')
    expect([code, left()]).toEqual([2, []])
    expect(calls()).not.toContain('input text')
  }, 30_000)
})
