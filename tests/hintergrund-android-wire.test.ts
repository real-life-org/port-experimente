// The background probe's side of the mediator (src/lab/hintergrund-android/wire.ts) over a simulated mediator that
// speaks the real sign-in and Message Pickup, and what adb's answers are read as (sample.ts).
import { randomUUID } from 'node:crypto'
import http from 'node:http'
import net, { type AddressInfo } from 'node:net'
import { Worker } from 'node:worker_threads'
import { didKey, jwk, multibase, pack, unpack } from 'vti-didcomm-013'
import { ed25519, x25519 } from '@noble/curves/ed25519.js'
import { diVerify } from 'rltp-recognition'
import { describe, expect, it, vi } from 'vitest'
import { pack as packTsp } from 'vti-tsp-10'
// @ts-expect-error plain JavaScript, as the driver
import { signed } from '../src/lab/hintergrund-android/owner.mjs'
// @ts-expect-error plain JavaScript, as the driver
import { apart } from '../src/lab/hintergrund-android/store.mjs'
import { readSample } from '../src/lab/hintergrund-android/sample'
import { assertAddress, encryptionKeyOf, identityOf, localMediator, look, lookWithPickupKey, mediatorAt, outerSender, register, sha256, visit, type Io, type Step } from '../src/lab/hintergrund-android/wire'

const bytes = (n: number) => crypto.getRandomValues(new Uint8Array(n)), OWN = 'http://127.0.0.1:7037', BASE = 'http://10.0.2.2:7037'
type Path = 'challenge' | 'authenticate' | 'status' | 'delivery' | 'fetch' | 'delete'
type Reply = { status: number, body: unknown }

/** A mediator with one mailbox. `alter` changes an answer on its way; `late` moves the clock while it is on its way.
 *  `account`: whose mailbox it is, where a pickup key asks; `grant`: the scope it has for that account, if any; `mux`:
 *  what it makes of the connection; `gone`: the connection ends before the first request;
 *  `events`: what it says on the connection in place of the usual; `deliver` changes a delivery before it is closed; `ws`:
 *  the address its DID names for connections. */
async function mediator(mail: string[], o: { alter?: (p: Path, r: Reply) => Reply | Promise<never>, late?: (p: Path) => number, of?: string, thid?: string, auth?: string, account?: string, grant?: string[], mux?: 'on' | 'off' | 'fails' | 'silent' | 'unready', gone?: boolean, events?: (say: (payload: object, o?: { type?: string, doc?: string }) => Promise<void>, clock: { ms: number }, together: (...payloads: object[]) => Promise<void>) => Promise<void>, deliver?: (m: { of: string, attachments: { id: string }[] }) => void, ws?: string } = {}) {
  const secret = bytes(32), pub = x25519.getPublicKey(secret), service = (s: object) => `.S${Buffer.from(JSON.stringify(s)).toString('base64url')}`
  const did = `did:peer:2.V${multibase.encodeMultikey(multibase.MULTICODEC.ED25519_PUB, ed25519.getPublicKey(bytes(32)))}.E${multibase.encodeMultikey(multibase.MULTICODEC.X25519_PUB, pub)}`
    + service({ t: 'dm', s: [{ uri: `${OWN}/mediator/v1`, accept: ['didcomm/v2'] }, ...(o.ws ? [{ uri: o.ws, accept: ['didcomm/v2'] }] : [])] }) + service({ t: 'Authentication', s: `${o.auth ?? OWN}/mediator/v1/authenticate`, id: '#auth' })
  const med = await localMediator(did), mine = { kid: med.kid, privateJwk: jwk.privateJwk('X25519', secret, pub) }
  const asked: string[] = [], token = `token-${randomUUID()}`, clock = { ms: 0 }
  const open = async (text: string, client: string) => (await unpack(text, mine, { publicJwk: jwk.publicJwk('X25519', encryptionKeyOf(client)) })) as unknown as { message: { id: string, from: string, type: string, body: { challenge?: string, recipient_did?: string, limit?: number } } }
  let client = '', challenge = '', ws: { readyState: number } | null = null
  const sealed = async (type: string, body: object, more: object = {}, to = client) => await pack({ message: { id: randomUUID(), typ: 'application/didcomm-plain+json', type, from: did, to: [to], body, ...more }, sender: mine, recipient: { kid: identityKid(to), publicJwk: jwk.publicJwk('X25519', encryptionKeyOf(to)) } }) as string
  const socket = (url: string, protocols: string[]) => {
    asked.push(url)
    const way = o.mux ?? 'on', s = { readyState: 0, protocol: '', close() { s.readyState = 3 }, onopen: () => {}, onerror: () => {}, onclose: () => {}, onmessage: (_: { data: unknown }) => {} }
    const closed = (payload: object, { type = 'https://trusttasks.org/binding/didcomm/0.1/envelope', doc = 'https://trusttasks.org/spec/messaging/mux/event/0.1' } = {}) => sealed(type, { type: doc, payload }), event = async (...a: Parameters<typeof closed>) => s.onmessage({ data: await closed(...a) })
    const together = async (...all: object[]) => { for (const data of await Promise.all(all.map((p) => closed(p)))) s.onmessage({ data }) }
    ws = s; say = together
    setTimeout(async () => {
      if (way === 'fails' || protocols[0] !== `bearer.${token}`) return s.onerror()
      s.readyState = 1; s.protocol = protocols.find((p) => p === (way === 'off' ? 'didcomm' : 'didcomm-mux')) ?? ''
      s.onopen()
      if (way === 'off' || way === 'unready') return
      if (o.events) return o.events(event, clock, together)
      await event({ event: 'ready' })
      if (o.grant && way !== 'silent') await event({ event: 'attached', dids: [{ did: identityOf(bytes(32)).did, scope: ['receive'] }, { did: o.account, scope: o.grant }] })
      if (o.gone) setTimeout(() => { s.readyState = 3 })
    })
    return s as unknown as WebSocket
  }
  let say: (...payloads: object[]) => Promise<void> = async () => {}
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
      const { message } = await open(text, client), asks = message.body.recipient_did, body = { recipient_did: o.of ?? asks ?? client, message_count: mail.length }, what = message.type.endsWith('/delivery-request') ? 'delivery' : 'status'
      if (asks && (asks !== o.account || !o.grant || ws?.readyState !== 1)) return [what, { status: 403, body: { httpCode: 403, errorCode: 65, errorCodeStr: 'DIDCommProblemReport', message: JSON.stringify({ code: 'e.p.authorization.did.session_mismatch' }) } }]
      if (what === 'delivery') {
        const d = { of: body.recipient_did, attachments: await Promise.all(mail.slice(0, message.body.limit).map(async (m) => ({ id: await sha256(m), data: { base64: Buffer.from(m).toString('base64url') } }))) }
        o.deliver?.(d)
        return [what, ok({ Ephemeral: await sealed('https://didcomm.org/messagepickup/3.0/delivery', { recipient_did: d.of }, { thid: o.thid ?? message.id, attachments: d.attachments }) })]
      }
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
  const io: Io = { socket, mediatorDid: did, base: BASE, deadlineMs: 10_000, now: () => clock.ms, fetch: async (url, init) => {
    asked.push(url)
    const [p, r] = await answer(url, init), out = await (o.alter?.(p, r) ?? r)
    clock.ms += o.late?.(p) ?? 1
    return new Response(typeof out.body === 'string' ? out.body : JSON.stringify(out.body), { status: out.status })
  } }
  return { io, asked, token, sealed, connection: () => ws?.readyState, ends: () => { ws!.readyState = 3 }, says: (...p: object[]) => say(...p) }
}
const identityKid = (did: string) => (didKey.resolve(did).didDocument as { keyAgreement: string[] }).keyAgreement[0]!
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

  const STEP: Record<Exclude<Path, 'delete' | 'delivery'>, string> = { challenge: 'signin', authenticate: 'signin', status: 'status', fetch: 'fetch' }
  for (const p of Object.keys(STEP) as (keyof typeof STEP)[]) {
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

describe('background probe: looking with a pickup key', () => {
  const account = identityOf(bytes(32)), GRANT = { account: account.did, grant: ['pickup'] }
  const tsp = async (sender: string, key = bytes(32)) => Buffer.from((await packTsp(bytes(90), sender, account.did, { senderSigningKey: key, receiverEncryptionKey: account.xPublic })).bytes).toString('base64url')
  const letter = () => { const s = bytes(32); return tsp(identityOf(s).did, s) }
  async function keyed(mail: string[], o: Parameters<typeof mediator>[1] = GRANT, countAll = false) {
    const m = await mediator(mail, o), notes: [string, Step & { says?: string }][] = []
    await lookWithPickupKey({ ...m.io, deadlineMs: 300 }, bytes(32), account.did, countAll, (k, s) => notes.push([k, s]))
    return { ...m, notes, says: notes.at(-1)![1].says, last: notes.at(-2)! }
  }
  it('finds mail, opens one connection, and neither fetches nor deletes', async () => {
    const one = await letter(), { notes, asked, says, token, connection } = await keyed([one])
    expect(connection(), 'closed at the end').toBe(3)
    expect(notes.slice(1)).toEqual([['signin', { outcome: 'yes' }], ['mux', { outcome: 'yes', attached: true }], ['status', { outcome: 'yes', count: 1, carried: true }], ['delivery', { outcome: 'yes', ids: [await sha256(one)], notices: [], unknown: 0, carried: true }], ['says', { outcome: 'yes', says: 'mail' }]])
    expect(says).toBe('mail')
    expect(asked.filter((u) => u.startsWith('ws:'))).toEqual(['ws://10.0.2.2:7037/mediator/v1/ws'])
    expect(asked.some((u) => /\/(fetch|delete)$/.test(u))).toBe(false)
    expect(JSON.stringify(notes)).not.toContain(token); expect(JSON.stringify(notes)).not.toContain(account.did)
  })
  it('says "none" of an empty mailbox, and asks for nothing more', async () => {
    const { says, last } = await keyed([])
    expect([says, last[0]]).toEqual(['none', 'status'])
  })
  it("tells the mediator's own message from mail by its envelope, in both forms", async () => {
    const mail: string[] = [], m = await mediator(mail, GRANT), run = async (countAll = false) => { const n: [string, Step & { says?: string }][] = []; await lookWithPickupKey({ ...m.io, deadlineMs: 300 }, bytes(32), account.did, countAll, (k, s) => n.push([k, s])); return n.slice(4).map(([, s]) => s) }
    mail.push(await m.sealed('x', {}, {}, account.did), await tsp(m.io.mediatorDid))
    const own = await Promise.all(mail.map(sha256))
    expect(await run()).toEqual([{ outcome: 'yes', ids: [], notices: own, unknown: 0, carried: true }, { outcome: 'yes', count: 2, carried: true }, { outcome: 'yes', says: 'none' }])
    expect((await run(true)).at(-1), 'the control made wrong on purpose').toEqual({ outcome: 'yes', says: 'mail' })
    mail.push(await letter())
    expect(await run()).toEqual([{ outcome: 'yes', ids: [await sha256(mail[2]!)], notices: own, unknown: 0, carried: true }, { outcome: 'yes', says: 'mail' }])
  })
  it('a message whose sender it cannot read is neither', async () => {
    const made = JSON.parse(await (await mediator([])).sealed('x', {}, {}, account.did)) as Record<string, unknown>, head = JSON.parse(Buffer.from(made.protected as string, 'base64url').toString()) as object
    const skid = (v: unknown, more: object = {}) => JSON.stringify({ ...made, protected: Buffer.from(JSON.stringify({ ...head, skid: v })).toString('base64url'), ...more }), ok = `${account.did}#k`
    expect(outerSender(skid(ok))).toBe(account.did)
    for (const x of ['not an envelope', '{"protected":"e30"}', '{}', ...['', '#k', 'x', 'did:', 'did:key:#k', 'did:key:z y#k', account.did, 7].map((v) => skid(v)), ...['ciphertext', 'iv', 'tag'].flatMap((k) => [skid(ok, { [k]: undefined }), skid(ok, { [k]: '' })]), skid(ok, { recipients: [] }), skid(ok, { recipients: undefined }), ...[null, {}, 'x', { header: {} }, { header: { kid: 'k' } }, { header: { kid: 7 }, encrypted_key: 'eA' }, { header: { kid: 'k' }, encrypted_key: '' }, { header: { kid: 'k' }, encrypted_key: '?' }].flatMap((r) => [skid(ok, { recipients: [r] }), skid(ok, { recipients: [...made.recipients as object[], r] })]), ...['ciphertext', 'iv', 'tag'].flatMap((k) => [skid(ok, { [k]: '?' }), skid(ok, { [k]: 7 })])]) {
      expect(outerSender(x)).toBe(null)
      const { says, last } = await keyed([x])
      expect([says, last[1].unknown]).toEqual(['no-look', 1])
    }
  }, 30_000)
  it('without a grant, or with one for another account: refused, and no look', async () => {
    for (const o of [{ account: account.did }, { account: identityOf(bytes(32)).did, grant: ['pickup'] }]) {
      const { last, says } = await keyed([await letter()], { mux: 'silent', ...o })
      expect([last[0], last[1].outcome, last[1].code, says]).toEqual(['status', 'no', 'no-grant', 'no-look'])
    }
  }, 10_000)
  it('a grant that ends between the two requests', async () => {
    const o: NonNullable<Parameters<typeof mediator>[1]> = { ...GRANT, alter: (p, r) => { if (p === 'status') delete o.grant; return r } }
    const { last, says } = await keyed([await letter()], o)
    expect([last[0], last[1].code, says]).toEqual(['delivery', 'no-grant', 'no-look'])
  })
  it('does not say "none" where a message without a readable sender came after the count', async () => {
    const mail: string[] = [], m = await mediator(mail, { ...GRANT, alter: (p, r) => { if (p === 'status') mail.push('no envelope'); return r } }), notes: [string, Step & { says?: string }][] = []
    mail.push(await m.sealed('x', {}, {}, account.did))
    await lookWithPickupKey({ ...m.io, deadlineMs: 300 }, bytes(32), account.did, false, (k, s) => notes.push([k, s]))
    expect(notes.slice(-3).map(([, s]) => [s.count, s.notices?.length, s.unknown, s.says])).toEqual([[1, undefined, undefined, undefined], [undefined, 1, 1, undefined], [undefined, undefined, undefined, 'no-look']])
  })
  const notice = async (m: Awaited<ReturnType<typeof mediator>>, n = 1) => Promise.all(Array.from({ length: n }, () => m.sealed('x', {}, {}, account.did)))
  it('does not say "none" where a full page may have left mail out', async () => {
    for (const more of [true, false]) {   // the second time nothing came, and still nobody can tell
      const mail: string[] = [], one = await letter(), m = await mediator(mail, { ...GRANT, alter: (p, r) => { if (more && p === 'status' && mail.length === 100) mail.push(one); return r } }), notes: (Step & { says?: string })[] = []
      mail.push(...await notice(m, 100))
      await lookWithPickupKey({ ...m.io, deadlineMs: 5_000 }, bytes(32), account.did, false, (_, s) => notes.push(s))
      expect([notes[3]!.count, notes[4]!.notices!.length, notes.at(-1)!.says]).toEqual([100, 100, 'no-look'])
    }
  }, 20_000)
  it('does not say "none" where the mediator left mail out of a delivery that is not full', async () => {
    const mail: string[] = [], one = await letter(), m = await mediator(mail, { ...GRANT, alter: (p, r) => { if (p === 'status' && mail.length === 1) mail.push(one); return r }, deliver: (d) => { d.attachments.length = 1 } }), notes: (Step & { says?: string })[] = []
    mail.push(...await notice(m))
    await lookWithPickupKey({ ...m.io, deadlineMs: 300 }, bytes(32), account.did, false, (_, s) => notes.push(s))
    expect(notes.slice(3).map((s) => s.count ?? s.notices?.length ?? s.says)).toEqual([1, 1, 2, 'no-look'])
  })
  const ATTACHED = { event: 'attached', dids: [{ did: account.did, scope: ['pickup'] }] }, READY = { event: 'ready' }, pause = (ms: number) => new Promise((r) => setTimeout(r, ms))
  it.each<[string, NonNullable<NonNullable<Parameters<typeof mediator>[1]>['events']>]>([
    ['attached without ready', async (say) => say(ATTACHED)],
    ['attached before ready', async (say) => { await say(ATTACHED); await say(READY) }],
    ['another type of message', async (say) => { for (const e of [READY, ATTACHED]) await say(e, { type: 'https://didcomm.org/messagepickup/3.0/status' }) }],
    ['another document', async (say) => { for (const e of [READY, ATTACHED]) await say(e, { doc: 'https://trusttasks.org/spec/messaging/mux/list/0.1' }) }],
    ['ready after the deadline of the clock', async (say, clock) => { clock.ms += 300; await say(READY); await say(ATTACHED) }],
    ['attached after the deadline of the clock', async (say, clock) => { await say(READY); await pause(100); clock.ms += 300; await say(ATTACHED) }],
    ['ready alone', async (say) => say(READY)],
    ['attached twice in one', async (say) => { await say(READY); await say({ event: 'attached', dids: [...ATTACHED.dids, { did: account.did, scope: ['pickup', 'delete'] }] }) }],
    ['detached again', async (say) => { await say(READY); await say(ATTACHED); await say({ event: 'detached', dids: [{ did: account.did }] }) }],
  ])('no word on the mailbox over a connection that was not made as it has to be: %s', async (_, events) => {
    for (const mail of [[], [await letter()]]) expect((await keyed(mail, { ...GRANT, events })).says).toBe('no-look')
  })
  it('such a connection ends the look where nothing later can tell', async () => {
    const before = await keyed([], { ...GRANT, events: async (say) => say(ATTACHED) }), late = await keyed([], { ...GRANT, events: async (say, clock) => { clock.ms += 300; await say(READY) } })
    for (const { last } of [before, late]) expect([last[0], last[1].outcome]).toEqual(['mux', 'open'])
    const m = await mediator([], { ...GRANT, mux: 'off' }), ms = { add: 0 }, notes: Step[] = [], socket: Io['socket'] = (u, p) => { ms.add = 300; return m.io.socket!(u, p) }
    await lookWithPickupKey({ ...m.io, socket, deadlineMs: 300, now: () => m.io.now() + ms.add }, bytes(32), account.did, false, (_, s) => notes.push(s))
    expect(notes[2]).toMatchObject({ outcome: 'open', why: expect.stringContaining('within 300 ms') })
  })
  it.each([
    ['another scope', [{ event: 'attached', dids: [{ did: account.did, scope: ['pickup', 'delete'] }] }]],
    ['another scope, and then the right one again', [{ event: 'attached', dids: [{ did: account.did, scope: ['receive'] }] }, ATTACHED]],
    ['twice in one', [{ event: 'attached', dids: [...ATTACHED.dids, ...ATTACHED.dids] }]],
  ])('an account attached rightly, and then otherwise, is not looked at: %s', async (_, then) => {
    const o: Parameters<typeof mediator>[1] = { ...GRANT, events: async (_say, _clock, together) => together(READY, ATTACHED, ...then) }
    for (const mail of [[], [await letter()]]) { const { last, says } = await keyed(mail, o); expect([last[0], last[1].outcome, says], `${mail.length} waiting`).toEqual(['status', 'open', 'no-look']) }
  })
  it('the same scope said twice, one after the other, is no contradiction', async () => {
    expect((await keyed([await letter()], { ...GRANT, events: async (_say, _clock, together) => together(READY, ATTACHED, ATTACHED) })).says).toBe('mail')
  })
  it('reads the events one after the other, also where the first takes longer to open', async () => {
    const m = await mediator([], { ...GRANT, events: async (_say, _clock, together) => together({ ...READY, x: 'x'.repeat(1_000_000) }, ATTACHED) }), notes: (Step & { says?: string })[] = []
    await lookWithPickupKey({ ...m.io, deadlineMs: 4_000 }, bytes(32), account.did, false, (_, n) => notes.push(n))
    expect([notes[2]!.attached, notes.at(-1)!.says]).toEqual([true, 'none'])
  })
  it('an account attached only after the wait was given up does not count', async () => {
    const { says, notes } = await keyed([], { ...GRANT, alter: (p, r) => (p === 'status' ? new Promise((ok) => setTimeout(() => ok(r as never), 150)) : r), events: async (say) => { await say(READY); await pause(370); await say(ATTACHED) } })
    expect([notes[2]![1].attached, notes[3]![1].outcome, says]).toEqual([false, 'open', 'no-look'])
  })
  it('waits for "attached" no longer than three seconds of the clock', async () => {
    const m = await mediator([], { ...GRANT, events: async (say, clock) => { await say(READY); await pause(100); clock.ms += 3_000; await say(ATTACHED) } }), notes: (Step & { says?: string })[] = []
    await lookWithPickupKey({ ...m.io, deadlineMs: 9_000 }, bytes(32), account.did, false, (_, s) => notes.push(s))
    expect([notes[2]!.attached, notes.at(-1)!.says]).toEqual([false, 'no-look'])
  }, 10_000)
  it.each(['status', 'delivery', 'recount'] as const)('an answer over a connection that is gone when it comes says nothing: %s', async (kind) => {
    const mail: string[] = [], seen: Path[] = [], m: Awaited<ReturnType<typeof mediator>> = await mediator(mail, { ...GRANT, alter: (p, r) => { seen.push(p); if (kind === 'recount' ? seen.filter((x) => x === 'status').length === 2 : p === kind) m.ends(); return r } }), notes: [string, Step & { says?: string }][] = []
    mail.push(...await notice(m))
    await lookWithPickupKey({ ...m.io, deadlineMs: 300 }, bytes(32), account.did, false, (k, s) => notes.push([k, s]))
    expect([notes.at(-2)![0], notes.at(-2)![1].outcome, notes.at(-1)![1].says]).toEqual([kind, 'open', 'no-look'])
  })
  it.each(['status', 'delivery', 'recount'] as const)('an answer does not count where "detached" was heard before it and is still being read: %s', async (kind) => {
    const mail: string[] = [], seen: Path[] = [], m: Awaited<ReturnType<typeof mediator>> = await mediator(mail, { ...GRANT, alter: (p, r) => {
      seen.push(p)
      if (kind === 'recount' ? seen.filter((x) => x === 'status').length !== 2 : p !== kind) return r
      return m.says({ event: 'x', x: 'x'.repeat(1_000_000) }, { event: 'detached', dids: [{ did: account.did }] }).then(() => r) as unknown as Promise<never>
    } }), notes: [string, Step & { says?: string }][] = []
    mail.push(...kind === 'delivery' ? [await letter()] : await notice(m))
    await lookWithPickupKey({ ...m.io, deadlineMs: 4_000 }, bytes(32), account.did, false, (k, s) => notes.push([k, s]))
    expect([notes.at(-2)![0], notes.at(-2)![1].outcome, notes.at(-1)![1].says]).toEqual([kind, 'open', 'no-look'])
  }, 20_000)
  it('nor where "detached" comes in while an earlier message is still being read', async () => {
    const real = crypto.subtle.decrypt.bind(crypto.subtle), slow = vi.spyOn(crypto.subtle, 'decrypt').mockImplementation(async (a, k, data) => { if (data.byteLength > 1_000_000) await pause(500); return real(a, k, data) })
    const mail = [await letter()], m: Awaited<ReturnType<typeof mediator>> = await mediator(mail, { ...GRANT, alter: (p, r) => {
      if (p !== 'status') return r
      return m.says({ event: 'x', x: 'x'.repeat(1_000_000) }).then(() => { void pause(50).then(() => m.says({ event: 'detached', dids: [{ did: account.did }] })); return r }) as unknown as Promise<never>
    } }), notes: [string, Step & { says?: string }][] = []
    await lookWithPickupKey({ ...m.io, deadlineMs: 15_000 }, bytes(32), account.did, false, (k, s) => notes.push([k, s]))
    expect([notes.at(-2)![0], notes.at(-2)![1].outcome, notes.at(-1)![1].says]).toEqual(['status', 'open', 'no-look'])
    slow.mockRestore()
  }, 20_000)
  it.each(['mail', 'only messages of the mediator'])('no step is a yes once "detached" was heard, wherever in the look it comes in: %s', async (what) => {
    // it comes in at the n-th cryptographic operation after the connection stands, for every n there is
    const ops = ['digest', 'decrypt', 'encrypt'] as const, seen = new Map<string, number>()
    let most = Infinity
    for (let n = 0; n < most; n++) {
      const mail: string[] = [], m = await mediator(mail, GRANT), wrong: string[] = []
      mail.push(...what === 'mail' ? [await letter()] : await notice(m))
      let at = -1, heard = false, busy = false, says: string | undefined
      const spies = ops.map((op) => { const real = (crypto.subtle[op] as (...a: unknown[]) => Promise<ArrayBuffer>).bind(crypto.subtle); return vi.spyOn(crypto.subtle, op).mockImplementation((async (...a: unknown[]) => {
        if (at >= 0 && !busy && at++ === n) { busy = true; await m.says({ event: 'detached', dids: [{ did: account.did }] }); heard = true; busy = false }
        return real(...a)
      }) as never) })
      try {
        await lookWithPickupKey({ ...m.io, deadlineMs: 4_000 }, bytes(32), account.did, false, (k, s) => {
          if (k === 'mux') at = 0
          if (k === 'says') { says = (s as { says: string }).says; return }
          if (heard && s.outcome === 'yes') wrong.push(k)
          if (heard && s.outcome !== 'yes') seen.set(k, (seen.get(k) ?? 0) + 1)
        })
      } finally { for (const x of spies) x.mockRestore() }
      if (!heard) { most = n; expect(says).toBe(what === 'mail' ? 'mail' : 'none') } else expect([n, wrong, says]).toEqual([n, [], 'no-look'])
    }
    expect([...seen.keys()]).toEqual(what === 'mail' ? ['status', 'delivery'] : ['status', 'delivery', 'recount'])
  }, 30_000)
  it('a refusal that is no problem report of DIDComm is not "no grant"', async () => {
    for (const more of [{ message: ['{"code":"e.p.authorization.did.session_mismatch"}'] }, { message: 'null' }, { message: '[]' }, { errorCodeStr: 'x' }, { errorCodeStr: undefined }, { message: { code: 'e.p.authorization.did.session_mismatch' } }]) {
      const { last, says } = await keyed([await letter()], { ...GRANT, alter: (p, r) => (p === 'status' ? { status: 403, body: { httpCode: 403, errorCode: 65, errorCodeStr: 'DIDCommProblemReport', message: '{"code":"e.p.authorization.did.session_mismatch"}', ...more } } : r) })
      expect([last[0], last[1].code, says]).toEqual(['status', 'refused', 'no-look'])
    }
  })
  it('a refusal says nothing about the grant where the connection is gone', async () => {
    const { last, says } = await keyed([await letter()], { ...GRANT, gone: true })
    expect([last[0], last[1].outcome, says]).toEqual(['status', 'open', 'no-look'])
  })
  it('the same refusal with another code is not "no grant"', async () => {
    const { last, says } = await keyed([await letter()], { ...GRANT, alter: (p, r) => (p === 'status' ? { status: 403, body: { httpCode: 403, errorCode: 7, errorCodeStr: 'DIDCommProblemReport', message: '{"code":"e.p.other"}' } } : r) })
    expect([last[1].code, says]).toEqual(['refused', 'no-look'])
  })
  it('tells a mediator without multiplexing from a connection that failed', async () => {
    const of = async (mux: 'off' | 'fails' | 'unready') => { const { last, says, asked } = await keyed([await letter()], { ...GRANT, mux }); return [last[0], last[1].outcome, last[1].code, says, asked.some((u) => u.endsWith('/inbound'))] }
    expect(await of('off')).toEqual(['mux', 'no', 'no-mux', 'no-look', false])
    expect(await of('fails')).toEqual(['mux', 'open', undefined, 'no-look', false])
    expect(await of('unready')).toEqual(['mux', 'open', undefined, 'no-look', false])
  })
  it('takes no grant that allows more than pickup', async () => {
    const { last, says } = await keyed([await letter()], { ...GRANT, grant: ['pickup', 'delete'] })
    expect([last[0], last[1].code, says]).toEqual(['mux', 'scope', 'no-look'])
  })
  it('an answer that is not sound is never "none"', async () => {
    const one = await letter(), other = identityOf(bytes(32)).did
    for (const o of [{ of: other }, { thid: 'x' }, { alter: (p: Path, r: Reply) => (p === 'status' ? { status: 503, body: 'x' } : r) }, { alter: (p: Path, r: Reply) => (p === 'delivery' ? { status: 503, body: 'x' } : r) }, { alter: (p: Path, r: Reply) => (p === 'authenticate' ? Promise.reject(new Error('x')) : r) }])
      expect((await keyed([one], { ...GRANT, ...o })).says).toBe('no-look')
    for (const deliver of [(d) => { d.of = other }, (d) => { d.attachments[0]!.id = 'x' }, (d) => { d.attachments.push(d.attachments[0]!) }, (d) => { d.attachments = [] }] as NonNullable<NonNullable<Parameters<typeof mediator>[1]>['deliver']>[])
      expect((await keyed([one], { ...GRANT, deliver })).says).toBe('no-look')
  })
  it('opens no connection to another host', async () => {
    const { last, asked } = await keyed([await letter()], { ...GRANT, ws: 'ws://127.0.0.1:9999/ws' })
    expect(last).toEqual(['mux', { outcome: 'open', why: 'a request to another host' }])
    expect(asked.some((u) => u.startsWith('ws:'))).toBe(false)
  })
})

describe('background probe: what the laptop compares for two accounts', () => {
  it('signs a grant that a reader of eddsa-jcs-2022 takes', async () => {
    const id = identityOf(bytes(32)), doc = await signed({ type: 'muxGrant', issuer: id.did, scope: ['pickup'] }, id)
    expect(await diVerify(doc, id.did)).toBe(true)
    expect(await diVerify({ ...doc, scope: ['delete'] }, id.did)).toBe(false)
  })
  it('finds what two accounts share in the store', async () => {
    const MED = 'did:peer:2.x', [a, ka, b, kb] = Array.from({ length: 4 }, () => identityOf(bytes(32)).did) as [string, string, string, string], of = (d: string) => sha256(d), grant = randomUUID()
    const own = [`MUX_DID:${await of(a)} ${JSON.stringify({ principal: ka, audience: MED })}`, `MUX_DID:${await of(b)} ${JSON.stringify({ principal: kb, audience: MED })}`], read = (...more: string[]) => apart([[a, ka], [b, kb]], MED, [...own, ...more])
    expect(await read()).toEqual({ records: [1, 1], shared: 0, registers: {} })
    expect(await read(`KNOWN_DIDS ${await of(a)} ${await of(b)}`, `PEER_Q:${await of(MED)} ${await of(a)} ${await of(b)}`, `MSG_EXPIRY:17 ${await of(a)} ${await of(b)}`, `MSG_EXPIRY:18 ${await of(a)} ${await of(b)}`)).toEqual({ records: [1, 1], shared: 0, registers: { KNOWN_DIDS: 1, PEER_Q: 1, MSG_EXPIRY: 2 } })
    expect((await read(`MUX_PRINCIPAL:${await of(ka)} ${await of(a)} ${await of(b)}`)).shared, 'one key for both').toBe(1)
    expect((await read(`PEER_Q:${await of(ka)} ${await of(b)}`)).shared, 'the queue of another sender').toBe(1)
    expect((await read(`S1 ${a} ${grant}`, `S2 ${kb} ${grant}`)).shared, 'the same id on both sides').toBe(1)
  })
  it('notes which DIDs one connection carries, also where the bytes come in pieces', async () => {
    const mediatorSide = net.createServer((c) => c.resume()), free = net.createServer(), listen = (s: net.Server) => new Promise<number>((r) => s.listen(0, '127.0.0.1', () => r((s.address() as AddressInfo).port)))
    const to = await listen(mediatorSide), port = await listen(free); await new Promise((r) => free.close(r))
    const worker = new Worker(new URL('../src/lab/hintergrund-android/pass-on.mjs', import.meta.url), { workerData: { host: '127.0.0.1', port, to, watch: true } }), seen: { connection: number, did: string }[] = []
    try {
      await new Promise<void>((ok) => worker.on('message', (m) => (m === 'ready' ? ok() : seen.push(m))))
      const token = (sub: string) => `h.${Buffer.from(JSON.stringify({ sub })).toString('base64url')}.s`
      const send = async (...parts: string[]) => { const c = net.connect(port, '127.0.0.1'); for (const p of parts) { c.write(p); await new Promise((r) => setTimeout(r, 30)) } c.destroy() }
      await send('POST /challenge\r\n\r\n{"did":"did:key:zA"}', `GET /x\r\nauthorization: Bearer ${token('did:key:zA')}\r\n`)
      await send(`GET /ws\r\nsec-websocket-protocol: bearer.${token('did:key:zB').slice(0, 9)}`, `${token('did:key:zB').slice(9)}, didcomm-mux\r\n`, `authorization: Bearer ${token('did:key:zA')}\r\n`)
      await expect.poll(() => seen).toEqual([{ connection: 0, did: 'did:key:zA' }, { connection: 1, did: 'did:key:zB' }, { connection: 1, did: 'did:key:zA' }])
    } finally { await worker.terminate(); mediatorSide.close() }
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
