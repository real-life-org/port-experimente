// own-devices: the recorded traces are what the rule gives, and the
// published library, under the device of own-devices/device.ts, shows the
// same after every step. Then runs chosen at random from the rule's steps,
// against the library, and three runs the rule does not hold: a second
// message, a copy the carrier brings after the message was read elsewhere,
// and a laptop that catches up after the library's acceptance window.
import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, test } from 'vitest'
import { build, walk, type Trace } from '../src/lab/own-devices/traces'
import { run, seen } from '../src/lab/own-devices/rule'
import { runAgainstLibrary, world } from '../src/lab/own-devices/lib-run'
import { at, ok, tick } from '../src/lab/own-devices/fixture'

/* eslint-disable @typescript-eslint/no-explicit-any */
const DAY = 86_400_000
const dir = new URL('../src/lab/own-devices/traces/', import.meta.url)
const stored: Trace[] = readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(new URL(f, dir), 'utf8')))
/** Compares step by step and names the first step that differs. */
function same (steps: string[], got: unknown[], want: unknown[]): void {
  expect(got.length).toBe(want.length)
  for (let i = 0; i < steps.length; i++) expect({ step: `${i + 1} ${steps[i]}`, shows: got[i] }).toEqual({ step: `${i + 1} ${steps[i]}`, shows: want[i] })
}

describe('own-devices: the traces', () => {
  test('the stored traces are the rule\'s', () => {
    expect(stored.map((t) => t.name).sort()).toEqual(build().map((t) => t.name).sort())
    for (const t of build()) expect(stored.find((s) => s.name === t.name)).toEqual(t)
  })
  for (const t of stored) {
    test(`the library follows: ${t.name}`, async () => {
      const steps = t.steps.map((s) => s.step)
      same(steps, await runAgainstLibrary(steps), t.steps.map((s) => s.after))
    }, 60_000)
  }
})

describe('own-devices: runs chosen at random', () => {
  // a fixed sequence, so a run that fails is the same run again
  let x = 20261210
  const pick = (): number => { x = (x * 1103515245 + 12345) % 2147483648; return x / 2147483648 }
  const RUNS = Number(process.env.OWN_DEVICES_RUNS ?? 60)
  test(`the library follows ${RUNS} runs to their end, step by step`, async () => {
    for (let i = 0; i < RUNS; i++) {
      const steps = walk(pick)
      same(steps, await runAgainstLibrary(steps, 0x61), run(steps).slice(1).map(seen))
    }
  }, 600_000)
})

describe('own-devices: what the rule does not hold', () => {
  const written = async (w: Awaited<ReturnType<typeof world>>, text: string): Promise<any> => ok(await w.B.h.sendMessage(w.contactOfA, text, at(w.B))).outbound[0]

  test('reading does not reach ahead: a second message that arrives after the human read stands behind the mark, unread on both devices', async () => {
    const w = await world(0x71)
    const first = await written(w, 'one')
    await w.T.accept(first, tick()); await w.T.noteTaken(); await w.T.step(tick())
    w.T.noteRead(); await w.T.step(tick())
    expect(w.T.unread()).toBe(0)
    const second = await written(w, 'two')
    await w.T.accept(second, tick()); await w.T.noteTaken(); await w.T.step(tick())
    w.L.learn(w.T)
    while ((await w.L.step(tick())).entry !== null) { /* one entry per step */ }
    expect([w.T.conversation.size, w.T.unread()]).toEqual([2, 1])
    expect([...w.T.conversation.values()].filter((l) => l.at > w.T.mark).map((l) => l.text)).toEqual(['two'])
    expect([w.L.conversation.size, w.L.unread(), w.L.open()]).toEqual([2, 1, []])
    expect([...w.L.conversation.values()].filter((l) => l.at > w.L.mark).map((l) => l.text)).toEqual(['two'])
  }, 60_000)

  test('read stays read: the carrier brings the laptop the message after the laptop applied the phone\'s entries: no new inbox entry, the line stays read', async () => {
    const w = await world(0x73)
    const m = await written(w, 'hello')
    await w.T.accept(m, tick()); await w.T.noteTaken(); await w.T.step(tick()); w.T.noteRead(); await w.T.step(tick())
    w.L.learn(w.T)
    while ((await w.L.step(tick())).entry !== null) { /* */ }
    const again = await w.L.accept(m, tick())
    expect('outbound' in again).toBe(true)
    expect([(await w.L.P.h.inbox()).length, w.L.conversation.size, w.L.unread(), w.L.open()]).toEqual([0, 1, 0, []])
    // and no second entry for the envelope
    expect([...w.L.entries.keys()].sort()).toEqual(['T.read', 'T.received', 'T.taken'])
  }, 60_000)

  test('the mark before the message: a laptop that applied `taken` and `read` and gets the envelope only then shows the line at once, read', async () => {
    const w = await world(0x75)
    const m = await written(w, 'hello')
    // break a on the phone: no `received` entry travels
    await w.T.accept(m, tick(), true); await w.T.noteTaken(); await w.T.step(tick()); w.T.noteRead(); await w.T.step(tick())
    w.L.learn(w.T)
    while ((await w.L.step(tick())).entry !== null) { /* */ }
    expect([w.L.conversation.size, w.L.open()]).toEqual([0, []])
    await w.L.accept(m, tick())
    expect([(await w.L.P.h.inbox()).length, w.L.conversation.size, w.L.unread()]).toEqual([0, 1, 0])
  }, 60_000)

  test('no lock, also early: the laptop holds the phone\'s entries unapplied when the phone is removed; it names the phone\'s newest entry, answers at once, and applies the entries afterwards', async () => {
    const w = await world(0x79)
    const m = await written(w, 'hello')
    await w.T.accept(m, tick()); await w.T.noteTaken(); await w.T.step(tick())
    w.L.learn(w.T)
    // the phone is gone; the laptop removes it with two entries open
    expect([w.L.open(), w.L.newestOf('T')]).toEqual([['T.received', 'T.taken'], 'T.taken'])
    const answer = ok(await w.L.P.h.sendMessage(w.contactOfB, 'answer', at(w.L.P))).outbound[0]
    expect((await w.B.h.receive(answer.envelope, tick())).disposition).toBe('unique')
    expect((await w.B.h.inbox()).map((x: any) => x.text)).toEqual(['answer'])
    while ((await w.L.step(tick())).entry !== null) { /* */ }
    expect([w.L.open(), w.L.conversation.size, w.L.unread()]).toEqual([[], 1, 1])
  }, 60_000)

  test('past the acceptance window: a laptop that catches up more than 180 days after the message was written holds the envelope, its library refuses it, the entry stays open', async () => {
    const w = await world(0x77)
    const m = await written(w, 'hello')
    await w.T.accept(m, tick()); await w.T.noteTaken(); await w.T.step(tick())
    w.L.learn(w.T)
    const r = await w.L.step(tick(181 * DAY))
    expect([r.entry, r.waits]).toEqual(['T.received', 'stale-issuance'])
    expect([w.L.open(), w.L.conversation.size, (await w.L.P.h.inbox()).length]).toEqual([['T.received', 'T.taken'], 0, 0])
  }, 60_000)
})
