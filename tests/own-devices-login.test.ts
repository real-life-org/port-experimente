// own-devices, the login: the recorded traces are what the rule gives, and
// the published library, under the device of own-devices/device.ts and the
// take-over of own-devices/login-adopt.ts, shows the same after every step.
// Then what the rule does not hold.
import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, test } from 'vitest'
import { build, type Trace } from '../src/lab/own-devices/login-traces'
import { logIn, runAgainstLibrary, world } from '../src/lab/own-devices/login-run'
import { heldFor } from '../src/lab/own-devices/login-adopt'

const dir = new URL('../src/lab/own-devices/traces-login/', import.meta.url)
const stored: Trace[] = readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(new URL(f, dir), 'utf8')))
/** Compares step by step and names the first step that differs. */
function same (steps: string[], got: unknown[], want: unknown[]): void {
  expect(got.length).toBe(want.length)
  for (let i = 0; i < steps.length; i++) expect({ step: `${i + 1} ${steps[i]}`, shows: got[i] }).toEqual({ step: `${i + 1} ${steps[i]}`, shows: want[i] })
}

describe('own-devices login: the traces', () => {
  test('the stored traces are the rule\'s', () => {
    expect(stored.map((t) => t.name).sort()).toEqual(build().map((t) => t.name).sort())
    for (const t of build()) expect(stored.find((s) => s.name === t.name)).toEqual(t)
  })
  for (const t of stored) {
    test(`the library follows: ${t.name}`, async () => {
      const steps = t.steps.map((s) => s.step)
      same(steps, await runAgainstLibrary(steps, { same: t.same === true }), t.steps.map((s) => s.after))
    }, 60_000)
  }
})

describe('own-devices login: what the rule does not hold', () => {
  test('after the phone was removed, a first login on the laptop waits for the human\'s word: nothing is written and nothing sent before it', async () => {
    const w = await world(0x51)
    w.L.D.removed = true
    const before = (await w.L.inner.read()).version
    const refused = await logIn(w, 'L')
    expect(refused.decision).toEqual({ ok: false, code: 'recover-first' })
    expect([(await w.L.inner.read()).version, w.L.post, w.L.D.asked !== null]).toEqual([before, null, true])
    // the request is still shown: the human says so, and confirms it
    w.L.D.recovered = true
    const posted = new Promise<void>((ok) => { w.L.posted = ok })
    void w.L.D.confirmLogin()
    await posted
    expect(heldFor((await w.L.inner.read()).state, w.did)).not.toBe(null)
  })

  test('a removed phone does not stand in the way of a login the laptop holds: no word is asked for', async () => {
    const w = await world(0x52)
    expect((await logIn(w, 'T')).handed.kind).toBe('login')
    await w.T.D.noteLogins(); w.L.D.learn(w.T.D); await w.L.D.step(w.now())
    w.L.D.removed = true
    expect((await logIn(w, 'L')).handed.kind).toBe('login')
    expect(w.app.accounts.size).toBe(1)
  })

  test('the entry is written once: a device that runs again twice, and notes again, holds one entry `login`', async () => {
    const w = await world(0x53)
    expect((await logIn(w, 'T')).handed.kind).toBe('login')
    await w.T.restart()
    // two calls at once: one entry
    expect((await Promise.all([w.T.D.noteLogins(), w.T.D.noteLogins()])).map((e) => e.length)).toEqual([1, 0])
    await w.T.restart(); expect((await w.T.D.noteLogins()).length).toBe(0)
    expect([...w.T.D.entries.keys()]).toEqual(['T.login'])
    // and a device that took the identifier over writes none of its own
    w.L.D.learn(w.T.D); await w.L.D.step(w.now())
    expect([(await w.L.D.noteLogins()).length, [...w.L.D.entries.keys()]]).toEqual([0, ['T.login']])
  })

  test('a service out of reach: the entry stays open and nothing is judged; when the service is back, the same entry is applied', async () => {
    const w = await world(0x54)
    expect((await logIn(w, 'T')).handed.kind).toBe('login')
    await w.T.D.noteLogins(); w.L.D.learn(w.T.D)
    w.down = true
    expect(await w.L.D.step(w.now())).toMatchObject({ entry: 'T.login', waits: 'service-unreachable' })
    expect([w.L.D.open(), heldFor((await w.L.inner.read()).state, w.did)]).toEqual([['T.login'], null])
    w.down = false
    expect((await w.L.D.step(w.now())).waits).toBe(undefined)
    expect([w.L.D.open(), w.L.D.judged.get('T.login')?.kind]).toEqual([[], 'adopted'])
  })

  test('an entry that is not taken is judged once and stays a record: another person\'s identifier in a sister\'s entry changes nothing', async () => {
    const w = await world(0x55), other = await world(0x56)
    expect((await logIn(other, 'T')).handed.kind).toBe('login')
    await other.T.D.noteLogins(); w.L.D.learn(other.T.D)
    await w.L.D.step(w.now())
    expect([w.L.D.judged.get('T.login'), w.L.D.open(), heldFor((await w.L.inner.read()).state, w.did)]).toEqual([{ kind: 'refused', why: 'not-own-keys' }, [], null])
  })

  test('an entry that only names an identifier does not stand for the device\'s own: the laptop writes its entry beside a learned one that carries no log of its own, judged or not, whoever it names as its writer', async () => {
    for (const [judge, writer, written] of [[false, 'T', 'L.login'], [true, 'T', 'L.login'], [false, 'L', 'L.login#2'], [true, 'L', 'L.login#2']] as const) {
      const w = await world(0x57)
      expect((await logIn(w, 'L')).handed.kind).toBe('login')
      const mine = heldFor((await w.L.inner.read()).state, w.did)
      // from a sister, or from anyone: the laptop's identifier as a name, and no log anyone can use
      const forged = { id: `${writer}.login`, writer, n: 1, deps: [], body: { kind: 'login', hint: { service: w.did, head: { versions: 1, versionId: '1-x' }, log: [{ state: { id: mine } }], index: 0 } } }
      w.L.D.learn({ entries: new Map([[forged.id, forged]]) } as any)
      if (judge) await w.L.D.step(w.now())
      expect([judge, writer, (await w.L.D.noteLogins()).map((e) => e.id)]).toEqual([judge, writer, [written]])
    }
  })

  test('an entry that waits for its service does not hold up the entry after it', async () => {
    const w = await world(0x58), other = await world(0x59)
    expect((await logIn(w, 'T')).handed.kind).toBe('login')
    await w.T.D.noteLogins(); w.L.D.learn(w.T.D)
    // a second entry, sorted after the first: for a service that cannot be reached from here
    expect((await logIn(other, 'T')).handed.kind).toBe('login')
    const [far] = await other.T.D.noteLogins()
    const early = { ...far!, id: 'A.login', writer: 'A', body: { kind: 'login', hint: { ...(far!.body as any).hint, service: 'did:webvh:QmV6hw5kW56dyYSsa6yWZFtimmwodq1DYqbCYcsSMCvZDr:elsewhere.example' } } }
    w.L.D.entries.set(early.id, early as any)
    expect(await w.L.D.step(w.now())).toMatchObject({ entry: 'T.login' })
    expect([w.L.D.open(), w.L.D.judged.get('T.login')?.kind]).toEqual([['A.login'], 'adopted'])
    expect(await w.L.D.step(w.now())).toMatchObject({ entry: 'A.login', waits: 'service-unreachable' })
  })
})
