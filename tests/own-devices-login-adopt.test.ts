// own-devices, the take-over of a login (login-adopt.ts): what it takes,
// and for each thing it checks a hint that fails that check and nothing else.
import { describe, expect, test } from 'vitest'
import { seedKeys } from 'rltp-own-devices'
import { create, rotate, vh } from 'rltp-own-devices/did-log'
import { decodeState, encodeState } from 'rltp-own-devices/internal'
import { verifyService } from 'rltp-own-devices/login'
import { adopt, heldFor, heldLogins, type LoginHint } from '../src/lab/own-devices/login-adopt'
import { logIn, world, type Side, type World } from '../src/lab/own-devices/login-run'

/* eslint-disable @typescript-eslint/no-explicit-any */
const ports = (w: World, S: Side, store: any = S.inner): any => {
  const side = (S.D as any).logins
  return { ...side, store }
}
const versionOf = async (S: Side): Promise<string | null> => (await S.inner.read()).version
/** the hint of the phone after it logged in */
async function phoneHint (w: World): Promise<LoginHint> {
  expect((await logIn(w, 'T')).handed.kind).toBe('login')
  return heldLogins((await w.T.inner.read()).state)[0]!
}
/** the keys a seed gives toward the service of `w`, and the service as verified */
async function keysOf (w: World, fill: number): Promise<{ u0: any, u1: any, u2: any, a0: any }> {
  const checked = await verifyService(w.did, await w.service.didLog(), new Date(w.now()))
  if (!checked.ok) throw new Error(checked.reason)
  const k = seedKeys(new Uint8Array(64).fill(fill)) as any
  const key = (role: string, n: number): Promise<any> => k.loginLogKey(checked.service, 'did:vh', role, n)
  return { u0: await key('update', 0), u1: await key('update', 1), u2: await key('update', 2), a0: await key('auth', 0) }
}
const time = (w: World): string => new Date(w.now()).toISOString().replace(/\.\d+Z$/, 'Z')
const hintOf = (w: World, log: unknown[], index = 0): LoginHint => ({ service: w.did, head: { versions: 1, versionId: 'ignored' }, log, index })

describe('own-devices login: the take-over', () => {
  test('the phone\'s identifier is taken over: the laptop\'s holder shows it, and logs in under it at the service', async () => {
    const w = await world(0x41)
    const hint = await phoneHint(w)
    const identifier = (hint.log[0] as any).state.id
    expect(heldFor((await w.L.inner.read()).state, w.did)).toBe(null)
    expect(await adopt(ports(w, w.L), hint)).toEqual({ kind: 'adopted', identifier, headHint: 'agrees' })
    expect((await w.L.D.P.h.logins()).map((v: any) => [v.service, v.identifier])).toEqual([[w.did, identifier]])
    const taken = await versionOf(w.L)
    expect(await adopt(ports(w, w.L), hint)).toEqual({ kind: 'same', identifier, headHint: 'agrees' })
    expect(await versionOf(w.L)).toBe(taken)
    w.pass(2000)
    expect((await logIn(w, 'L')).handed).toMatchObject({ kind: 'login', did: identifier })
    expect([w.app.accounts.size, w.app.sessions.get('T'), w.app.sessions.get('L')]).toEqual([1, identifier, identifier])
  })

  test('a head of the service a sister names is never written: the laptop keeps the head it verified, and logs in', async () => {
    const w = await world(0x42)
    const hint = await phoneHint(w)
    const real = hint.head
    const r = await adopt(ports(w, w.L), { ...hint, head: { versions: 2, versionId: '2-QmWrongHeadWrongHeadWrongHeadWrongHeadWrongHead' } })
    expect(r).toMatchObject({ kind: 'adopted', headHint: 'differs' })
    expect(heldLogins((await w.L.inner.read()).state)[0]!.head).toEqual(real)
    expect((await logIn(w, 'L')).handed.kind).toBe('login')
  })

  test('why it is never written: a laptop whose state holds a head the service does not have refuses the real service', async () => {
    const w = await world(0x4b)
    expect((await adopt(ports(w, w.L), await phoneHint(w))).kind).toBe('adopted')
    const snap = await w.L.inner.read()
    const state = decodeState(snap.state) as any
    const scid = Object.keys(state.logins.services)[0]!
    state.logins.services[scid] = { ...state.logins.services[scid], versions: 2, head: '2-QmWrongHeadWrongHeadWrongHeadWrongHeadWrongHead' }
    expect((await w.L.inner.commit(snap.version, JSON.parse(encodeState(state)))).ok).toBe(true)
    expect((await logIn(w, 'L')).opened).toEqual({ ok: false, reason: 'service-newer' })
  })

  test('each key is held against the device\'s own: a log with one foreign key, at any of the three places, is refused and nothing is written', async () => {
    const w = await world(0x43)
    const own = await keysOf(w, 0x43), foreign = await keysOf(w, 0x44)
    const before = await versionOf(w.L)
    const made = (updateKey: any, next: any, auth: any): Promise<unknown[]> => create({ profile: vh, updateKey, next: [next.publicKey], authKey: auth.publicKey, time: time(w) })
    // the control: all three own
    const good = await made(own.u0, own.u1, own.a0)
    for (const [name, log] of [
      ['update key', await made(foreign.u0, own.u1, own.a0)],
      ['next update key', await made(own.u0, foreign.u1, own.a0)],
      ['login key', await made(own.u0, own.u1, foreign.a0)],
      ['all three: another person\'s identifier', await made(foreign.u0, foreign.u1, foreign.a0)],
      // own keys, and not the entry the device writes: a second update key beside the first
      ['a further update key', await create({ profile: vh, updateKey: own.u0, moreUpdateKeys: [own.u2.publicKey], next: [own.u1.publicKey], authKey: own.a0.publicKey, time: time(w) })],
    ] as const) expect([name, await adopt(ports(w, w.L), hintOf(w, log))]).toEqual([name, { kind: 'refused', why: 'not-own-keys' }])
    expect(await versionOf(w.L)).toBe(before)
    expect((await adopt(ports(w, w.L), hintOf(w, good))).kind).toBe('adopted')
  })

  test('a log that does not verify is refused; one with a key change, or a key counter above 0, is not taken over; nothing is written', async () => {
    const w = await world(0x45)
    const own = await keysOf(w, 0x45)
    const good = await create({ profile: vh, updateKey: own.u0, next: [own.u1.publicKey], authKey: own.a0.publicKey, time: time(w) })
    const before = await versionOf(w.L)
    const bent = structuredClone(good) as any[]
    bent[0].versionTime = '2026-12-10T08:00:00Z'
    expect(await adopt(ports(w, w.L), hintOf(w, bent))).toEqual({ kind: 'refused', why: 'log-invalid' })
    w.pass(2000)
    const longer = await rotate(good, { profile: vh, signer: own.u1, next: [own.u2.publicKey], time: time(w) })
    expect((await adopt(ports(w, w.L), hintOf(w, longer))).kind).toBe('unsupported')
    expect((await adopt(ports(w, w.L), hintOf(w, good, 1))).kind).toBe('unsupported')
    expect(await versionOf(w.L)).toBe(before)
  })

  test('an identifier held is never replaced: a laptop that wrote its own keeps it and names the other; nothing is written', async () => {
    const w = await world(0x46)
    const hint = await phoneHint(w)
    w.pass(2000)
    const mine = (await logIn(w, 'L')).handed.did
    const before = await versionOf(w.L)
    expect(await adopt(ports(w, w.L), hint)).toEqual({ kind: 'other', held: mine, named: (hint.log[0] as any).state.id })
    expect([await versionOf(w.L), heldFor((await w.L.inner.read()).state, w.did)]).toEqual([before, mine])
  })

  test('a conflict: the laptop writes its own identifier between the take-over\'s reading and its commit; the take-over reads again and writes nothing', async () => {
    const w = await world(0x47)
    const hint = await phoneHint(w)
    let commits = 0, mine = ''
    const store = {
      read: () => w.L.inner.read(),
      commit: async (version: string | null, next: any) => {
        if (commits++ === 0) { w.pass(2000); mine = (await logIn(w, 'L')).handed.did }
        return w.L.inner.commit(version, next)
      },
    }
    expect(await adopt(ports(w, w.L, store), hint)).toMatchObject({ kind: 'other', held: mine })
    expect([commits, heldFor((await w.L.inner.read()).state, w.did)]).toEqual([1, mine])
  })

  test('a service out of reach, one that answers with a log that is not its own, a deactivated one: the first two wait and judge nothing, the third is refused', async () => {
    const w = await world(0x48)
    const hint = await phoneHint(w)
    const before = await versionOf(w.L)
    w.down = true
    expect(await adopt(ports(w, w.L), hint)).toEqual({ kind: 'waits', why: 'service-unreachable' })
    w.down = false
    const p = ports(w, w.L)
    for (const text of ['no log', (hint.log as any[]).map((e) => JSON.stringify(e)).join('\n')]) {
      expect(await adopt({ ...p, transport: { get: async () => ({ status: 200, type: 'text/jsonl', text }) } }, hint)).toEqual({ kind: 'waits', why: 'service-invalid' })
    }
    expect(await versionOf(w.L)).toBe(before)
    expect((await w.service.deactivate()).kind).toBe('published')
    expect(await adopt(ports(w, w.L), hint)).toEqual({ kind: 'refused', why: 'service-deactivated' })
    expect(await versionOf(w.L)).toBe(before)
  })

  test('a laptop whose clock is more than five minutes behind the second the identifier was written in lets the entry wait, and takes it when its clock is there; five minutes are taken at once', async () => {
    const w = await world(0x4a, -301_000)
    const hint = await phoneHint(w)
    const before = await versionOf(w.L)
    expect(await adopt(ports(w, w.L), hint)).toEqual({ kind: 'waits', why: 'clock-behind' })
    expect(await versionOf(w.L)).toBe(before)
    w.pass(2000)
    expect((await adopt(ports(w, w.L), hint)).kind).toBe('adopted')
    const near = await world(0x4a, -299_000)
    expect((await adopt(ports(near, near.L), await phoneHint(near))).kind).toBe('adopted')
  })

  test('only an entry of the device\'s own waits for the clock: another person\'s identifier from the future, and a log that does not verify, are refused at once', async () => {
    const w = await world(0x4c, -301_000)
    const foreign = await keysOf(w, 0x4d)
    const far = await create({ profile: vh, updateKey: foreign.u0, next: [foreign.u1.publicKey], authKey: foreign.a0.publicKey, time: '2999-01-01T00:00:00Z' })
    expect(await adopt(ports(w, w.L), hintOf(w, far))).toEqual({ kind: 'refused', why: 'not-own-keys' })
    const bent = structuredClone((await phoneHint(w)).log) as any[]
    bent[0].versionTime = '2999-01-01T00:00:00Z'
    expect(await adopt(ports(w, w.L), hintOf(w, bent))).toEqual({ kind: 'refused', why: 'log-invalid' })
  })

  test('a key provider that fails is no verdict on the entry: the take-over throws, nothing is written, and the same hint is taken when the provider is back', async () => {
    const w = await world(0x4e)
    const hint = await phoneHint(w)
    const p = ports(w, w.L), before = await versionOf(w.L)
    for (const failing of ['the call', 'the signature']) {
      const keys = {
        loginLogKey: async (...a: any[]) => {
          if (failing === 'the call') throw new Error('keystore locked')
          const k = await p.keys.loginLogKey(...a)
          return { publicKey: k.publicKey, sign: async () => { throw new Error('keystore locked') } }
        },
      }
      await expect(adopt({ ...p, keys }, hint), failing).rejects.toThrow(/keystore locked|the signer failed/)
    }
    expect(await versionOf(w.L)).toBe(before)
    expect((await adopt(p, hint)).kind).toBe('adopted')
  })

  test('nothing a sister hands in throws: every input ends in a result, and nothing is written', async () => {
    const w = await world(0x49)
    const hint = await phoneHint(w)
    const before = await versionOf(w.L)
    for (const bad of [undefined, null, 5, 'x', [], {}, () => 1, { ...hint, log: 5 }, { ...hint, service: 5 }, { ...hint, service: 'did:webvh:x' }, { ...hint, service: 'did:example:1' },
      { ...hint, head: null }, { ...hint, log: [] }, { ...hint, log: [{}] }, { ...hint, log: [null, 5] }, { ...hint, index: -1 }, { ...hint, index: 0.5 }, { ...hint, index: '0' },
      { ...hint, log: [{ ...(hint.log[0] as any), proof: [] }] }, { ...hint, log: [{ ...(hint.log[0] as any), state: { id: 'did:vh:other' } }] }]) {
      const r = await adopt(ports(w, w.L), bad)
      expect(['refused', 'unsupported', 'waits'], JSON.stringify(r)).toContain(r.kind)
    }
    expect(await versionOf(w.L)).toBe(before)
  })
})
