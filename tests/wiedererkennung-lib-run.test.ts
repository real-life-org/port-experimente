import { readdirSync, readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { runOnLibrary, unsupported, type Ceremony, type LibRun } from '../src/lab/wiedererkennung/lib-run'
import expected from '../src/lab/wiedererkennung/lib-run.expected.json'
import type { Trace } from '../src/lab/wiedererkennung/traces'

// The traces of the rule, run against the published library. A measurement,
// pinned so that a new library version shows what moved: which traces it
// can run at all, which steps it does not follow, and whether it ends where
// the rule ends. Under both ceremonies: shared-connect, which the app uses,
// and encounter-scan. Not a requirement on the library.
test.each(['shared-connect', 'encounter-scan'] as Ceremony[])('the traces against the library under %s: what it follows and where it ends', async (ceremony) => {
  const dir = new URL('../src/lab/wiedererkennung/traces/', import.meta.url)
  const got: Record<string, LibRun> = {}
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.json')).sort()) {
    const t = JSON.parse(readFileSync(new URL(f, dir), 'utf8')) as Trace
    got[t.name] = await runOnLibrary(t, ceremony)
  }
  expect(got).toEqual((expected as Record<string, unknown>)[ceremony])
}, 120_000)

const read = (name: string): Trace => JSON.parse(readFileSync(new URL(`../src/lab/wiedererkennung/traces/${name}.json`, import.meta.url), 'utf8')) as Trace

// "Follows every step" is checked at the step: the receiver's contacts fall
// from two to one when it is handed the mapping, not somewhere before the end.
test('met-again: each mapping takes effect in the library at its own step', async () => {
  const t = read('met-again'), r = await runOnLibrary(t)
  const at = (n: number): string => (r.afterStep.find((x) => x.step === n) as { library: string }).library
  const mappings = t.steps.map((s, i) => ('fetchMapping' in s ? i + 1 : 0)).filter(Boolean)
  expect(mappings).toEqual([10, 12])
  expect([at(9), at(10), at(12)]).toEqual(['2/2', '1/2', '1/1'])
  expect(r.differsAt).toEqual([])
}, 120_000)

// Whether a trace can run depends on how many devices of a person act, not on what they are called.
test('a trace in which a person acts on its second device only runs like the same trace on its first', async () => {
  const t = read('met-again')
  const swap = (d: string): string => (d === 'a1' ? 'a2' : d === 'a2' ? 'a1' : d)
  const swapped = JSON.parse(JSON.stringify(t)) as Trace
  for (const s of swapped.steps as unknown as Array<Record<string, string>>) for (const k of ['on', 'sync', 'to']) if (k in s) s[k] = swap(s[k] as string)
  const c = swapped.expect.relationships; [c.a1, c.a2] = [c.a2, c.a1]
  const r = await runOnLibrary(swapped)
  expect(r.runnable).toBe(true)
  expect({ ...r }).toEqual({ ...(await runOnLibrary(t)) })
}, 120_000)

// A mapping is handed over only if it is over the pair the step names. Both
// ride on the same tuple here: the library issues t1+t3 on t3 where the rule
// asks for t2+t3, and that one must stay held instead of standing in for it.
test('settled-by-a-path: a mapping over another pair on the same tuple is not handed over in its place', async () => {
  const t = read('settled-by-a-path'), r = await runOnLibrary(t)
  expect((t.steps[9] as { fetchMapping?: string }).fetchMapping).toBe('t2+t3')
  expect(r.notFollowed.find((x) => x.startsWith('step 10 '))).toBe('step 10 {"fetchMapping":"t2+t3","on":"b1"}: the library has no such document waiting (mappings waiting for b: t1+t3 on t3, t1+t2 on t2)')
  // nothing was handed over at that step: the contacts stand as after step 9
  const at = (n: number): string => (r.afterStep.find((x) => x.step === n) as { library: string }).library
  expect(at(10)).toBe(at(9))
}, 120_000)

// At rest is observed, not assumed: a round of delivery that found nothing waiting. Where the rounds run out first,
// the run gives no state at rest and says that documents still wait.
test('fresh-ones-first: with too few rounds of delivery the run is not at rest and says so; with enough it is', async () => {
  const t = read('fresh-ones-first')
  const short = await runOnLibrary(t, 'shared-connect', 1)
  expect(short.atRest).toBeNull()
  expect(short.sameAtRest).toBe(false)
  expect(short.asExpected).toBe(false)
  expect(short.notFollowed.at(-1)).toMatch(/^not at rest after 1 rounds of delivery: \d+ documents still wait$/)
  const full = await runOnLibrary(t)
  expect(full.atRest).not.toBeNull()
  expect(full.notFollowed.some((x) => x.startsWith('not at rest'))).toBe(false)
}, 120_000)

// Whether a trace can run is decided from the steps it takes, not from its setup alone: the setup of met-again also
// allows a tick, which this run has no step for. It says so, with the step, and replays nothing.
test('met-again with a tick after its sixth step is reported as not runnable, at step 7; met-again itself runs', async () => {
  const t = read('met-again')
  const ticked = { ...t, steps: [...t.steps.slice(0, 6), { tick: 'a', effect: true, after: t.steps[5]!.after }, ...t.steps.slice(6)] } as unknown as Trace
  expect(unsupported(t)).toBeUndefined()
  expect(unsupported(ticked)).toBe('step 7 is a tick; this run has no such step')
  for (const ceremony of ['shared-connect', 'encounter-scan'] as Ceremony[]) {
    const r = await runOnLibrary(ticked, ceremony)
    expect([r.runnable, r.why, r.afterStep, r.notFollowed]).toEqual([false, 'step 7 is a tick; this run has no such step', [], []])
  }
  expect((await runOnLibrary(t)).runnable).toBe(true)
}, 120_000)

// Every kind of event the rule knows, in a trace of its own setup: the run takes it or says at which step it does not.
test.each([['fetchAck', { fetchAck: 't1+t2', on: 'a1' }], ['dropAck', { dropAck: 't1+t2', on: 'a1' }], ['upgrade', { upgrade: 'a' }], ['tick', { tick: 'b' }], ['wake', { wake: 't1+t2', of: 'a' }]] as const)('a %s among the steps: not runnable, and no crash', async (kind, event) => {
  const t = read('met-again')
  const with_ = { ...t, steps: [{ ...event, effect: true, after: t.steps[0]!.after }, ...t.steps] } as unknown as Trace
  expect((await runOnLibrary(with_)).why).toBe(`step 1 is a ${kind}; this run has no such step`)
})

// What a run costs is in the tuples whose rank a drawing must meet: those both people open. Tuples the setup names and
// no step opens change nothing; the trace runs, and as met-again does.
test('met-again with two more tuples named in its setup and never opened runs as met-again does', async () => {
  const t = read('met-again')
  const padded = { ...t, setup: { ...t.setup, tuples: [...t.setup.tuples, 't3', 't4'] } } as Trace
  expect(unsupported(padded)).toBeUndefined()
  const [plain, wide] = [await runOnLibrary(t), await runOnLibrary(padded)]
  expect(wide.runnable).toBe(true)
  expect(wide).toEqual(plain)
}, 120_000)

// The bound itself still holds where four tuples are opened on both sides, and counts what is opened: three of four opened is within it.
test('the bound counts the tuples both people open', () => {
  const four = read('two-grown-relationships')
  expect(unsupported(four)).toMatch(/^four tuples/)
  const three = { ...four, steps: four.steps.filter((s) => !('open' in s && s.open === 't4')) } as Trace
  expect(unsupported(three)).toBeUndefined()
})
