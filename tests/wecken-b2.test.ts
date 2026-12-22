import { readdirSync, readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { MUTANTS_B2, WALK_BLIND_B2 } from '../src/lab/wecken/mutants'
import { start, step, type Event, type MutationB2, type State } from '../src/lab/wecken/register'
import { buildB2 } from '../src/lab/wecken/register-forget'
import { SETUPS_B2, type NameB2 } from '../src/lab/wecken/register-setups'
import { fails, replay, restOf, type Trace } from '../src/lab/wecken/register-traces'
import { held, lively, reliable, walk } from '../src/lab/wecken/register-walk'

// Flow B2, deleting and restarting (src/lab/wecken/register.ts, SETUPS_B2): a check of a model, not of the library.
// Built as B1 is (tests/wecken-b1.test.ts). Counts, open limits and traces are pinned.
const expected = JSON.parse(readFileSync(new URL('../src/lab/wecken/forget-walk.expected.json', import.meta.url), 'utf8')) as Record<string, unknown>
const dir = new URL('../src/lab/wecken/traces-b2/', import.meta.url)
const files = readdirSync(dir).filter((f) => f.endsWith('.json')).sort()
const traces = files.map((f) => JSON.parse(readFileSync(new URL(f, dir), 'utf8')) as Trace)

test.each(Object.keys(SETUPS_B2) as NameB2[])('setup %s: every schedule keeps flow B2', (name) => {
  const o = walk(SETUPS_B2[name])
  expect(o.problems).toEqual([])
  expect(o).toEqual(expected[name])
}, 600_000)

test.each(Object.keys(MUTANTS_B2) as MutationB2[])('mutation %s: the walk finds it, or says why it cannot', (m) => {
  const { setup, walk: words } = MUTANTS_B2[m], problems = walk({ ...SETUPS_B2[setup], mutate: m }).problems
  if (m in WALK_BLIND_B2) { expect(words).toBeUndefined(); expect(problems).toEqual([]) } else expect(problems).toContain(words)
}, 600_000)

test.each(traces.map((t) => [t.name, t] as const))('trace %s replays to what it expects, at rest', (_name, t) => {
  const run = replay(t.setup, t.steps as Event[])
  expect(run.trail[0]?.ready).toEqual(t.begin)
  expect(run.steps).toEqual(t.steps)
  expect(restOf(run.state)).toEqual(t.rest)
  expect(run.state.ready).toEqual([])
  expect(run.state.fly).toEqual({})
})

test('the trace files are what the walk gives today', () => {
  const fresh = (JSON.parse(JSON.stringify(buildB2())) as Trace[]).sort((x, y) => x.name.localeCompare(y.name))
  expect([...traces].sort((x, y) => x.name.localeCompare(y.name))).toEqual(fresh)
}, 600_000)

test('the page names every trace, and only traces that exist', () => {
  const page = readFileSync(new URL('../src/lab/wecken/FORGETTING.md', import.meta.url), 'utf8')
  const named = [...new Set([...page.matchAll(/traces-b2\/([A-Za-z0-9-]+\.json)/g)].map((m) => m[1] as string))].sort()
  expect(named).toEqual(files)
})

// N4 (Anton, 20 December 2026): after the deregistration took effect, an entry comes back only through an order sent
// before it, or a gateway state rolled back; C is told the identity is gone on the device (N7).
test('the limit of N4: only an order sent before the deletion, or an older gateway state, brings an entry back', () => {
  const t = traces.find((x) => x.name === 'deregistration-undone-by-rollback-and-late-set') as Trace, del = t.steps.findIndex((s) => 'del' in s)
  const sentAfter = t.steps.slice(del + 1).flatMap((s) => s.effect.sent ?? [])
  const cleared = t.steps.findIndex((s, i) => i > del && 'land' in s && !s.reach.accounts.a1?.set)
  const back = t.steps.findIndex((s, i) => i > cleared && s.reach.accounts.a1?.gateway === 'allows')
  expect(sentAfter).toEqual([])
  expect(cleared).toBeGreaterThan(del)
  expect(back).toBeGreaterThan(cleared)
  // the ring is possible again: the account holds the handle, the gateway allows it, the channel is the current one
  expect(t.steps[back]?.reach.accounts.a1).toEqual({ set: 'h1', gateway: 'allows', channel: 'current' })
  expect(t.steps[back]?.reach.deleted).toEqual(['i1'])
  const g = traces.find((x) => x.name === 'older-snapshot-after-the-deletion') as Trace, r = g.steps.findIndex((s) => 'restart' in s)
  expect(g.steps.slice(g.steps.findIndex((s) => 'del' in s) + 1).flatMap((s) => s.effect.sent ?? [])).toEqual([])
  // the last identity gone, the channel was given up: the handle's channel is an old one
  expect(g.steps[r - 1]?.reach.others).toEqual([{ h: 'h1', allow: '', channel: 'old' }])
  expect(g.steps[r]?.reach.others).toEqual([{ h: 'h1', allow: 'M', channel: 'old' }])
})

test.each(Object.keys(MUTANTS_B2) as MutationB2[])('a player that %s fails an exported trace', (m) => {
  expect(traces.some((t) => fails(t, m))).toBe(true)
})

// Astra 34, the counter-probes, each seen red first.
const go = (setup: Parameters<typeof step>[0], s: State, ...es: Event[]): State => es.reduce((c, e) => step(setup, c, e) as State, s)
const settle = (setup: Parameters<typeof step>[0], s: State): State => reliable(setup, s) as State

// 1. A handle the gateway answered "unknown handle" can come back from an older snapshot: it is emptied again.
test('a handle answered "unknown handle" and brought back by an older snapshot is emptied again', () => {
  // the setup's own bound has one login; this schedule takes a second, the one the restart owes
  const setup = { ...SETUPS_B2.gatewaySwept, limit: { ...SETUPS_B2.gatewaySwept.limit, logins: 2 } }
  let s = go(setup, settle(setup, start(setup)), { save: true }, { forbid: true })
  s = go(setup, settle(setup, s), { sweep: 'h1' }, { login: true })
  s = go(setup, settle(setup, s), { restart: true }, { login: true })
  s = settle(setup, s)
  expect(s.gw.find((h) => h.h === 'h1')?.allow).toBe('')
  expect(held(setup, s)).toEqual([])
})

// 2. The installation decides from its own record: the same local state sends the same deregistrations, whether the
// removal of the guest account was lost on the way there or its answer on the way back.
test('a deletion sends the same deregistrations whether the removal or its answer was lost', () => {
  const setup = SETUPS_B2.guest
  const ended = go(setup, settle(setup, start(setup)), { end: 'g1' })
  const sent = go(setup, ended, { send: ended.ready[0]?.o as number })
  const o = sent.fly['x:g1']?.o as number
  const lostOrder = go(setup, sent, { lose: o }), lostAnswer = go(setup, sent, { land: o }, { lose: o })
  const local = (s: State) => JSON.stringify([s.mine, s.old, s.known, s.open, s.ready, s.fly, s.wait, s.probe])
  expect(local(lostOrder)).toEqual(local(lostAnswer))
  const orders = (s: State) => go(setup, s, { del: 'i1', net: true }).net.filter((x) => x.del).map((x) => x.t).sort()
  expect(orders(lostOrder)).toEqual(orders(lostAnswer))
  expect(orders(lostOrder)).toContain('x:g1')
})

// 3. N4's and Z4c's exceptions hold only for their own cause: a gateway restart before the first registration does
// not make a later deletion without network an N4 case.
test('N4 is named only where a deregistration took effect and an entry came back', () => {
  const setup = SETUPS_B2.gatewayDelete
  const s = go(setup, settle(setup, go(setup, start(setup), { restart: true })), { del: 'i1', net: false })
  expect(held(setup, s).filter((p) => p.startsWith('open limit (N4)'))).toEqual([])
  expect(held(setup, s).some((p) => p.startsWith('open promise (Z4c)'))).toBe(true)
})

// Astra 35, R1: the login owed to a rate limit on the old handle covers that handle alone; a provision of the new handle
// that never went out is not hidden by it.
test('a rate limit on the old handle does not hide a missing provision of the new one', () => {
  const setup = { ...SETUPS_B2.invitationRotate, mutate: 'waitForInvitation' as const }
  let s = go(setup, settle(setup, start(setup)), { rotate: true }, { send: 1 }, { send: 2 }, { land: 1 }, { busy: 2 }, { reply: 1 }, { reply: 2 }, { send: 3 }, { send: 4 }, { lose: 4 }, { timeout: 'm:inv' })
  s = settle(setup, s)
  expect(held(setup, s).length).toBeGreaterThan(0)
  expect(lively(setup, s)).toContain('an identity has 0 handles that can wake it (E1)')
})

// Astra 35, R2: N4 holds only while the rollback stands: once the handle is set anew, a later lost deregistration is
// Z4c again.
test('a rollback set right again no longer counts as N4', () => {
  const setup = { ...SETUPS_B2.gatewayDelete, limit: { ...SETUPS_B2.gatewayDelete.limit, toggles: 2, losses: 1, logins: 1 } }
  const base = go(setup, settle(setup, go(setup, settle(setup, go(setup, settle(setup, go(setup, settle(setup, start(setup)), { save: true }, { forbid: true })), { restart: true }, { allow: true })), { login: true })))
  const lost = settle(setup, go(setup, base, { del: 'i1', net: true }, { lose: base.net.length ? 0 : 2 }))
  expect(held(setup, lost).filter((p) => p.startsWith('open limit (N4)'))).toEqual([])
  expect(held(setup, lost).some((p) => p.startsWith('open promise (Z4c)'))).toBe(true)
})

// Astra 36, R2: a rollback counts as N4 only where an emptying took effect; a deregistration answered "unknown handle"
// (the handle was gone) emptied nothing, so the handle a restart brings back is what the deletion could not
// deregister (Z4c). Both checked apart.
test('N4 after an emptying that took effect; Z4c after one answered "unknown handle"', () => {
  const setup = { ...SETUPS_B2.gatewayDelete, limit: { ...SETUPS_B2.gatewayDelete.limit, unreg: 1 } }
  const saved = go(setup, settle(setup, start(setup)), { save: true })
  const took = settle(setup, go(setup, settle(setup, go(setup, saved, { del: 'i1', net: true })), { restart: true }))
  expect(held(setup, took).some((p) => p.startsWith('open limit (N4)'))).toBe(true)
  const missed = settle(setup, go(setup, settle(setup, go(setup, saved, { del: 'i1', net: true }, { unreg: 'h1' })), { restart: true }))
  expect(missed.gw.find((h) => h.h === 'h1')?.allow).toBe('M')
  expect(held(setup, missed).filter((p) => p.startsWith('open limit (N4)'))).toEqual([])
  expect(held(setup, missed).some((p) => p.startsWith('open promise (Z4c)'))).toBe(true)
})
