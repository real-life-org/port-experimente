// The background probe's side of the mediator (src/lab/hintergrund-android/wire.ts) over a simulated mediator that
// speaks the real sign-in and Message Pickup, and what adb's answers are read as (sample.ts).
import { randomUUID } from 'node:crypto'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import { didKey, jwk, multibase, pack, unpack } from 'vti-didcomm-013'
import { ed25519, x25519 } from '@noble/curves/ed25519.js'
import { describe, expect, it } from 'vitest'
import { readSample } from '../src/lab/hintergrund-android/sample'
import { assertAddress, encryptionKeyOf, identityOf, localMediator, look, mediatorAt, register, sha256, visit, type Io, type Step } from '../src/lab/hintergrund-android/wire'

const bytes = (n: number) => crypto.getRandomValues(new Uint8Array(n)), OWN = 'http://127.0.0.1:7037', BASE = 'http://10.0.2.2:7037'
type Path = 'challenge' | 'authenticate' | 'status' | 'fetch' | 'delete'
type Reply = { status: number, body: unknown }

/** A mediator with one mailbox. `alter` changes an answer on its way; `late` moves the clock while it is on its way. */
async function mediator(mail: string[], o: { alter?: (p: Path, r: Reply) => Reply | Promise<never>, late?: (p: Path) => number, of?: string, thid?: string, auth?: string } = {}) {
  const secret = bytes(32), pub = x25519.getPublicKey(secret), service = (s: object) => `.S${Buffer.from(JSON.stringify(s)).toString('base64url')}`
  const did = `did:peer:2.V${multibase.encodeMultikey(multibase.MULTICODEC.ED25519_PUB, ed25519.getPublicKey(bytes(32)))}.E${multibase.encodeMultikey(multibase.MULTICODEC.X25519_PUB, pub)}`
    + service({ t: 'dm', s: [{ uri: `${OWN}/mediator/v1`, accept: ['didcomm/v2'] }] }) + service({ t: 'Authentication', s: `${o.auth ?? OWN}/mediator/v1/authenticate`, id: '#auth' })
  const med = await localMediator(did), mine = { kid: med.kid, privateJwk: jwk.privateJwk('X25519', secret, pub) }
  const asked: string[] = [], token = `token-${randomUUID()}`, clock = { ms: 0 }
  const open = async (text: string, client: string) => (await unpack(text, mine, { publicJwk: jwk.publicJwk('X25519', encryptionKeyOf(client)) })) as unknown as { message: { id: string, from: string, body: { challenge?: string } } }
  let client = '', challenge = ''
  const ok = (data: object): Reply => ({ status: 200, body: { httpCode: 200, errorCode: 0, data } })
  const answer = async (path: string, init: RequestInit): Promise<[Path, Reply]> => {
    const text = String(init.body)
    if (path.endsWith('/challenge')) { client = JSON.parse(text).did; challenge = randomUUID(); return ['challenge', ok({ challenge, session_id: 's' })] }
    if (path.endsWith('/authenticate')) {
      const { message } = await open(text, client)
      return ['authenticate', message.body.challenge === challenge && message.from === client ? ok({ access_token: token, access_expires_at: 0, refresh_token: 'refresh', refresh_expires_at: 0 }) : { status: 401, body: { httpCode: 401, errorCode: 1, errorCodeStr: 'x' } }]
    }
    if ((init.headers as Record<string, string>).authorization !== `Bearer ${token}`) return ['fetch', { status: 401, body: { httpCode: 401, errorCode: 1, errorCodeStr: 'x' } }]
    if (path.endsWith('/inbound')) {
      const { message } = await open(text, client), body = { recipient_did: o.of ?? client, message_count: mail.length }
      const kid = (didKey.resolve(client).didDocument as { keyAgreement: string[] }).keyAgreement[0]!
      const status = { id: randomUUID(), typ: 'application/didcomm-plain+json', type: 'https://didcomm.org/messagepickup/3.0/status', from: did, to: [client], thid: o.thid ?? message.id, body }
      return ['status', ok({ Ephemeral: await pack({ message: status, sender: mine, recipient: { kid, publicJwk: jwk.publicJwk('X25519', encryptionKeyOf(client)) } }) })]
    }
    if (path.endsWith('/delete')) {
      const ids = JSON.parse(text).message_ids as string[], keep: string[] = []
      for (const m of mail) if (!ids.includes(await sha256(m))) keep.push(m)
      mail.splice(0, mail.length, ...keep)
      return ['delete', init.method === 'DELETE' ? ok({ success: ids, errors: [] }) : { status: 405, body: 'x' }]
    }
    const to = await sha256(o.of ?? client)
    return ['fetch', ok({ success: await Promise.all(mail.slice(0, 100).map(async (msg) => ({ msg, msg_id: await sha256(msg), to_address: to }))), get_errors: [], delete_errors: [] })]
  }
  const io: Io = { mediatorDid: did, base: BASE, deadlineMs: 10_000, now: () => clock.ms, fetch: async (url, init) => {
    asked.push(url)
    const [p, r] = await answer(url, init), out = await (o.alter?.(p, r) ?? r)
    clock.ms += o.late?.(p) ?? 1
    return new Response(typeof out.body === 'string' ? out.body : JSON.stringify(out.body), { status: out.status })
  } }
  return { io, asked, token }
}
async function looked(io: Io, seed = bytes(32)) {
  const notes: [string, Step][] = []
  await look(io, seed, (k, s) => notes.push([k, s]))
  return notes
}
const last = (n: [string, Step][]) => n.at(-1)!

describe('background probe: looking at the mailbox', () => {
  it('names the messages that wait, and notes no secret', async () => {
    const { io, asked, token } = await mediator(['one', 'two']), seed = bytes(32), notes = await looked(io, seed)
    expect(notes).toEqual([['webcrypto', { outcome: 'yes' }], ['signin', { outcome: 'yes' }], ['status', { outcome: 'yes', count: 2 }], ['fetch', { outcome: 'yes', ids: [await sha256('one'), await sha256('two')] }]])
    expect(asked.every((u) => u.startsWith(`${BASE}/`))).toBe(true)
    const written = JSON.stringify(notes)
    for (const s of [token, Buffer.from(seed).toString('base64'), Buffer.from(seed).toString('hex')]) expect(written).not.toContain(s)
  })
  it('says that an empty mailbox is empty', async () => {
    expect((await looked((await mediator([])).io)).slice(2)).toEqual([['status', { outcome: 'yes', count: 0 }], ['fetch', { outcome: 'yes', ids: [] }]])
  })
  it('registers an account under the DID of its seed', async () => {
    const seed = bytes(32)
    expect(await register((await mediator([])).io, seed)).toEqual({ outcome: 'yes', did: identityOf(seed).did })
    expect(await register((await mediator([], { alter: () => ({ status: 503, body: 'x' }) })).io, seed)).toEqual({ outcome: 'open', why: 'an unreadable answer (status 503)' })
    expect(await register((await mediator([], { alter: () => Promise.reject(new Error('Failed to fetch')) })).io, seed)).toEqual({ outcome: 'open', code: 'net', why: 'Failed to fetch' })
    expect(await register((await mediator([], { alter: () => ({ status: 403, body: { httpCode: 403, errorCode: 7, errorCodeStr: 'Denied' } }) })).io, seed)).toEqual({ outcome: 'open', why: 'the mediator refused: status 403, Denied' })
  })

  it('says that nothing was reached only where no answer came in the whole step', async () => {
    const cut = (p: Path) => mediator(['one'], { alter: (q, r) => (q === p ? Promise.reject(new Error('Failed to fetch')) : r) })
    expect(last(await looked((await cut('challenge')).io))).toEqual(['signin', { outcome: 'open', code: 'net', why: 'Failed to fetch' }])
    expect(last(await looked((await cut('authenticate')).io))).toEqual(['signin', { outcome: 'open', why: 'Failed to fetch, though the mediator had begun to answer' }])
    expect(last(await looked((await cut('status')).io))).toEqual(['status', { outcome: 'open', code: 'net', why: 'Failed to fetch' }])
  })

  const STEP: Record<Exclude<Path, 'delete'>, string> = { challenge: 'signin', authenticate: 'signin', status: 'status', fetch: 'fetch' }
  for (const p of Object.keys(STEP) as Exclude<Path, 'delete'>[]) {
    const wrong = async (alter: (r: Reply) => Reply | Promise<never>) => last(await looked((await mediator(['one'], { alter: (q, r) => (q === p ? alter(r) : r) })).io))
    it(`${p}: an answer after the deadline does not count, nor does anything after it`, async () => {
      expect(last(await looked((await mediator(['one'], { late: (q) => (q === p ? 10_000 : 0) })).io))).toEqual([STEP[p], { outcome: 'open', why: 'no complete answer within 10000 ms, though the mediator had begun to answer' }])
    })
    it(`${p}: a refusal is a no`, async () => { expect((await wrong(() => ({ status: 403, body: { httpCode: 403, errorCode: 7, errorCodeStr: 'Denied' } })))).toEqual([STEP[p], { outcome: 'no', code: 'refused', why: 'the mediator refused: status 403, Denied' }]) })
    it(`${p}: anything else is open`, async () => {
      for (const alter of [
        () => ({ status: 503, body: { httpCode: 503, errorCode: 7, errorCodeStr: 'Busy' } }),
        () => ({ status: 200, body: 'not json' }),
        (r: Reply) => ({ status: 200, body: { ...(r.body as object), httpCode: 403 } }),
        (r: Reply) => ({ status: 200, body: { ...(r.body as object), errorCode: 7 } }),
        () => ({ status: 200, body: { httpCode: 200, errorCode: 0, data: {} } }),
        () => ({ status: 403, body: { httpCode: 403, errorCode: 0 } }),
        () => Promise.reject(new Error('Failed to fetch http://10.0.2.2:7037/x')),
      ]) {
        const [kind, step] = await wrong(alter)
        expect([kind, step.outcome]).toEqual([STEP[p], 'open'])
        expect(step.why).not.toContain('10.0.2.2')
        expect(step.code, 'only where no answer came in the whole step').toBe(step.why?.startsWith('Failed to fetch') && p !== 'authenticate' ? 'net' : undefined)
      }
    })
  }
  it('an answer that never comes ends the look at the timer', async () => {
    const { io } = await mediator(['one'])
    expect(last(await looked({ ...io, deadlineMs: 30, now: Date.now, fetch: () => new Promise(() => {}) }))).toEqual(['signin', { outcome: 'open', code: 'net', why: 'no complete answer within 30 ms' }])
  })
  it('an answer about another account is a no', async () => {
    const other = identityOf(bytes(32)).did
    expect(last(await looked((await mediator(['one'], { of: other })).io))).toEqual(['status', { outcome: 'no', code: 'foreign', why: 'a status of another account' }])
  })
  it('a status that answers another request is no answer', async () => {
    expect(last(await looked((await mediator(['one'], { thid: 'x' })).io))).toEqual(['status', { outcome: 'open', why: 'no status that answers this request' }])
  })
  it('a list that is not sound is no list', async () => {
    const list = async (f: (d: { success: { msg: string, msg_id: string, to_address: string }[], get_errors: unknown[] }) => void) => last(await looked((await mediator(['one', 'two'], { alter: (p, r) => { if (p === 'fetch') f((r.body as { data: never }).data); return r } })).io))
    expect((await list((d) => { d.success[1]!.to_address = 'x' }))[1]).toMatchObject({ outcome: 'no', code: 'foreign' })
    expect((await list((d) => { d.success[1]!.msg = 'x' }))[1].outcome).toBe('open')
    expect((await list((d) => { d.success[1] = d.success[0]! }))[1].outcome).toBe('open')
    expect((await list((d) => { d.get_errors.push({}) }))[1].outcome).toBe('open')
    expect((await list((d) => { while (d.success.length < 100) d.success.push(d.success[0]!) }))[1].why).toMatch(/full page/)
  })
})

describe('background probe: only the local test mediator', () => {
  it('follows no redirect: the address that was checked is the one that answers', async () => {
    let reached = 0
    const other = http.createServer((_, r) => { reached++; r.end('{}') }), first = http.createServer((_, r) => { r.writeHead(307, { location: `http://127.0.0.1:${(other.address() as AddressInfo).port}/` }); r.end() })
    await Promise.all([other, first].map((x) => new Promise<void>((ok) => x.listen(0, '127.0.0.1', ok))))
    try {
      const { io } = await mediator(['one'])
      expect(last(await looked({ ...io, fetch: (_url, init) => fetch(`http://127.0.0.1:${(first.address() as AddressInfo).port}/`, init) }))).toMatchObject(['signin', { outcome: 'open' }])
      expect(reached).toBe(0)
    } finally { other.close(); first.close() }
  })
  it('asks no other address', async () => {
    for (const a of ['http://10.0.2.2:7037', 'http://192.168.1.5:7037', 'http://172.16.0.1:8080']) expect(() => assertAddress(a, true)).not.toThrow()
    for (const a of ['https://10.0.2.2:7037', 'http://mediator.example:7037', 'http://8.8.8.8:7037', 'http://172.32.0.1:7037', 'http://192.169.0.1:7037', 'http://10.0.2.2:7037/x', 'http://10.0.2.2@8.8.8.8:80', 'http://010.0.2.2:7037', 'http://10.0.2.999:7037', 'http://127.0.0.1:7037', '']) expect(() => assertAddress(a, true), a).toThrow()
    expect(() => assertAddress('http://127.0.0.1:7037', false)).not.toThrow()
    const { io, asked } = await mediator(['one'])
    expect(last(await looked({ ...io, base: 'http://8.8.8.8:7037' }))[1].outcome).toBe('open')
    expect(asked).toEqual([])
    const two = await mediator(['one'], { auth: 'http://127.0.0.1:9999' })
    expect(last(await looked(two.io))).toEqual(['signin', { outcome: 'open', why: 'a request to another host' }])
    expect(two.asked).toEqual([])
  })
  it('takes no mediator that is not on the loopback address', async () => {
    const service = `.S${Buffer.from(JSON.stringify({ t: 'dm', s: [{ uri: 'http://10.0.0.1:7037/mediator/v1' }] })).toString('base64url')}`
    const far = (await mediator([])).io.mediatorDid.replace(/\.S.*/, '') + service
    await expect(localMediator(far)).rejects.toThrow()
    await expect(localMediator('did:web:mediator.example')).rejects.toThrow()
  })
})

describe('background probe: what adb said', () => {
  const line = 'from=360.49;deep=IDLE;deviceLocked=1;pid=none;front=0;tasks=0; stopped=false;up=360.66;'
  const read = { kind: 'sample', scene: 's', from: 360_490, up: 360_660, deep: 'IDLE', locked: true, pid: null, front: false, task: false, stopped: false }
  it('reads a whole line', () => {
    expect(readSample(line, 's')).toEqual(read)
    expect(readSample('from=1.00;deep=ACTIVE;deviceLocked=0;pid=4929;front=1;tasks=1; stopped=true;up=1.20;', 's')).toEqual({ kind: 'sample', scene: 's', from: 1000, up: 1200, deep: 'ACTIVE', locked: false, pid: 4929, front: true, task: true, stopped: true })
  })
  it('leaves out what is not there, or not one answer', () => {
    expect(readSample('from=360.49;deep=;;pid=;front=;tasks=;;up=360.66;', 's')).toEqual({ kind: 'sample', scene: 's', from: 360_490, up: 360_660 })
    expect(readSample(line.replace('pid=none', 'pid=12 13'), 's')).not.toHaveProperty('pid')
  })
  it('takes no line without both times', () => {
    for (const l of [line.replace(/up=.*/, ''), line.replace('from=360.49', ''), line.replace('from=360.49', 'from=400.00'), line.slice(0, -1), '']) expect(readSample(l, 's')).toBe(null)
  })
})

describe('background probe: a visit of the week', () => {
  const go = async (m: Awaited<ReturnType<typeof mediator>>, collect: boolean) => visit(m.io, bytes(32), collect)
  it('counts what waits by the status alone, and leaves it there', async () => {
    const mail = ['one', 'two'], m = await mediator(mail)
    expect(await go(m, false)).toEqual({ step: 'done', outcome: 'yes', asked: 2, answered: 3, count: 2 })
    expect(mail).toHaveLength(2)
    expect(m.asked.some((u) => /\/(fetch|delete)$/.test(u))).toBe(false)
  })
  it('opening the app takes the messages, and names what was released', async () => {
    const mail = ['one', 'two']
    expect(await go(await mediator(mail), true)).toEqual({ step: 'done', outcome: 'yes', asked: 2, answered: 3, count: 2, released: [await sha256('one'), await sha256('two')] })
    expect(mail).toEqual([])
  })
  it('takes a mailbox of more than one page, page after page', async () => {
    for (const n of [100, 230]) {
      const mail = Array.from({ length: n }, (_, i) => `m${i}`), all = await Promise.all(mail.map(sha256))
      expect(await go(await mediator(mail), true)).toMatchObject({ step: 'done', outcome: 'yes', count: n, released: all })
      expect(mail).toEqual([])
    }
  })
  it('keeps what a page released where the next one fails, and stops where nothing is released', async () => {
    const mail = Array.from({ length: 230 }, (_, i) => `m${i}`)
    let pages = 0
    const m = await mediator(mail, { alter: (p, r) => (p === 'delete' && ++pages > 1 ? { status: 503, body: 'x' } : r) })
    const v = await go(m, true)
    expect(v).toMatchObject({ step: 'release', outcome: 'open' }); expect(v.released).toHaveLength(100)
    const none = await mediator(Array.from({ length: 100 }, (_, i) => `m${i}`), { alter: (p, r) => (p === 'delete' ? { status: 200, body: { httpCode: 200, errorCode: 0, data: { success: [], errors: [] } } } : r) })
    expect(await go(none, true)).toMatchObject({ step: 'release', outcome: 'open', released: [] })
    expect(none.asked.filter((u) => u.endsWith('/fetch'))).toHaveLength(1)
  })
  it('names only what the mediator says is released', async () => {
    const m = await mediator(['one', 'two'], { alter: (p, r) => { if (p === 'delete') (r.body as { data: { success: string[] } }).data.success.pop(); return r } })
    expect(await go(m, true)).toMatchObject({ step: 'release', outcome: 'open', count: 2, released: [await sha256('one')] })
  })
  it('a count that was given stays, where taking the messages fails', async () => {
    const m = await mediator(['one'], { alter: (p, r) => (p === 'fetch' ? Promise.reject(new Error('Failed to fetch')) : r) })
    expect(await go(m, true)).toEqual({ step: 'fetch', outcome: 'open', code: 'net', why: 'Failed to fetch', asked: 2, answered: 3, count: 1 })
  })
})

describe('background probe: which mediator may be asked', () => {
  const didAt = (origin: string, auth = origin) => {
    const s = (x: object) => `.S${Buffer.from(JSON.stringify(x)).toString('base64url')}`
    return `did:peer:2.V${multibase.encodeMultikey(multibase.MULTICODEC.ED25519_PUB, ed25519.getPublicKey(bytes(32)))}.E${multibase.encodeMultikey(multibase.MULTICODEC.X25519_PUB, x25519.getPublicKey(bytes(32)))}`
      + s({ t: 'dm', s: [{ uri: `${origin}/mediator/v1`, accept: ['didcomm/v2'] }] }) + s({ t: 'Authentication', s: `${auth}/mediator/v1/authenticate`, id: '#auth' })
  }
  const TEST = 'https://wake-test.example.org'
  it('a test mediator over https whose DID names the address', async () => {
    expect((await mediatorAt({ mediatorDid: didAt(TEST), base: TEST }, true)).restEndpoint).toBe(`${TEST}/mediator/v1`)
  })
  it('no other', async () => {
    const real = 'https://mediator.web-of-trust.de'
    for (const [mediatorDid, base] of [[didAt(real), real], [didAt(`${real}.`), `${real}.`], [didAt('https://MEDIATOR.web-of-trust.de.'), `${real}.`], [didAt('https://other.example.org'), TEST], [didAt(TEST, 'https://other.example.org'), TEST], [didAt(TEST), `${TEST}/x`], ['did:web:wake-test.example.org', TEST], [didAt(TEST), 'http://wake-test.example.org'], [didAt(TEST), BASE]] as const)
      await expect(mediatorAt({ mediatorDid, base }, true), base).rejects.toThrow()
  })
})
