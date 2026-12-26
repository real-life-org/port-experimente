// Two stocks of one person at one PWS server (STOCKS.md). The server is the real one (`was-teaching-server`, in
// process), the client is `@interop/was-client`, with the calls of `src/candidates/pws`: one space, one collection,
// an object per frame, read back through the changes feed. Only Node >= 24.
import { createCipheriv, createDecipheriv, randomBytes, randomUUID } from 'node:crypto'
import type { IncomingMessage } from 'node:http'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { WasClient } from '@interop/was-client'
import { Ed25519VerificationKey } from '@interop/ed25519-verification-key'
import { openTempBackend, startTestServer } from 'was-teaching-server/testing'
import { asText, judge, ofJson, ofRequests, sharedText, type Piece, type Received, type Seen, type Verdict } from './judge'

/** What an adapter can do by itself, without a change at the server. */
export interface Rules {
  /** a key per stock, and with it a client of its own; otherwise one key for all */
  readonly key: boolean
  /** a space per stock; otherwise one space with a collection per stock */
  readonly space: boolean
  /** a second device gets a key per stock; otherwise it has one key */
  readonly deviceKey: boolean
  /** what a device was granted ends at the end of a day; otherwise a month after the moment */
  readonly expiry: boolean
  /** the space has the title every space has; otherwise the one the person gave */
  readonly title: boolean
  /** an object is named at random; otherwise by the device, or by the kind of device, and a counter */
  readonly ids: 'random' | 'device' | 'model'
  /** who wrote a frame stands inside the seal; otherwise beside it, as in the candidate */
  readonly writer: boolean
  /** what goes into two stocks is sealed for each; otherwise sealed once and stored twice */
  readonly sealing: boolean
  /** every object is filled up to a multiple of 4096 bytes */
  readonly size: boolean
  /** the number of objects is filled up to a multiple of 8 */
  readonly count: boolean
}
export const ADAPTER: Rules = { key: true, space: true, deviceKey: true, expiry: true, title: true, ids: 'random', writer: true, sealing: true, size: true, count: true }
export const INTENDED: Rules = { key: false, space: true, deviceKey: false, expiry: false, title: false, ids: 'device', writer: false, sealing: false, size: false, count: false }

/** Alice has two stocks, everybody else one. */
export const STOCKS = ['alice/1', 'bob', 'carol', 'alice/2', 'dave', 'erin'] as const
export type StockName = typeof STOCKS[number]
type PersonName = 'alice' | 'bob' | 'carol' | 'dave' | 'erin'
const personOf = (s: StockName): PersonName => s.split('/')[0] as PersonName
/** Per person: the length of the one document that goes into every stock of hers, the frames in a stock, the kind of
 *  phone, and when she let the second device in (minutes into the hour). */
const HAS: Record<PersonName, { doc: number; frames: number; model: string; at: number }> = {
  alice: { doc: 1337, frames: 5, model: 'phone-a', at: 7 },
  bob: { doc: 900, frames: 3, model: 'phone-a', at: 19 },
  carol: { doc: 1120, frames: 4, model: 'phone-b', at: 23 },
  dave: { doc: 640, frames: 6, model: 'phone-b', at: 31 },
  erin: { doc: 1510, frames: 7, model: 'phone-c', at: 48 }
}
const STEP = 4096
const FILL = 8

export interface Setup {
  readonly rules?: Partial<Rules>
  readonly base?: Rules
  /** these have ten frames in every stock */
  readonly many?: readonly PersonName[]
  /** the document these keep in every stock is 5000 characters long: more than one step of the filling up */
  readonly long?: readonly PersonName[]
  /** these were given the same leaflet and keep it */
  readonly leaflet?: readonly PersonName[]
  /** the operator lets a space be opened only with a token */
  readonly token?: 'one for all' | 'one per person'
}

interface Frame { from: string; label: string; text: string }
interface Stock {
  readonly name: StockName
  spaceId: string
  collection: string
  received: Received[]
  /** what the person wrote, and what she and her second device read from the server */
  wrote: string[]; read: string[]; deviceRead: string[]
  /** the spaces the server names when this stock's client asks for its spaces */
  listed: string[]
}
export interface Judged { readonly received: Verdict; readonly shape: Verdict; readonly stored: Verdict; readonly storedShape: Verdict; readonly listedTogether: Seen; readonly text: readonly string[] }
export interface Run {
  readonly stocks: ReadonlyMap<StockName, Stock>
  /** files of the server that belong to no space */
  readonly elsewhere: readonly string[]
  /** requests that carry no signature and name no space (the client looks for the service) */
  readonly unsigned: number
  judge (a: StockName, b: StockName): Judged
  /** network level: whether some of the two stocks' requests came over the same connection */
  sameConnection (a: StockName, b: StockName): boolean
}

/** Take down what comes in at the socket, before the server's own code. */
function listen (server: { prependListener (event: 'request', f: (r: IncomingMessage) => void): unknown }, note: (r: Received) => void): void {
  server.prependListener('request', req => {
    const chunks: Buffer[] = []; const at = Date.now(); const push = req.push.bind(req)
    req.push = (chunk: Buffer | null, ...more) => {
      if (chunk !== null) chunks.push(Buffer.from(chunk))
      else {
        const headers = Array.from({ length: req.rawHeaders.length / 2 }, (_, i) => [req.rawHeaders[2 * i]!, req.rawHeaders[2 * i + 1]!] as const)
        note({ method: req.method!, path: req.url!, headers, body: new Uint8Array(Buffer.concat(chunks)), at, address: req.socket.remoteAddress ?? '', port: req.socket.remotePort ?? 0 })
      }
      return push(chunk, ...more)
    }
  })
}

const seal = (key: Buffer, plain: Uint8Array): { iv: Buffer; c: Buffer } => {
  const iv = randomBytes(12); const f = createCipheriv('aes-256-gcm', key, iv)
  return { iv, c: Buffer.concat([f.update(plain), f.final(), f.getAuthTag()]) }
}
const unseal = (key: Buffer, iv: Buffer, c: Buffer): Buffer => {
  const f = createDecipheriv('aes-256-gcm', key, iv); f.setAuthTag(c.subarray(-16))
  return Buffer.concat([f.update(c.subarray(0, -16)), f.final()])
}

type Collection = ReturnType<ReturnType<WasClient['space']>['collection']>

export async function run (setup: Setup = {}): Promise<Run> {
  const rules: Rules = { ...(setup.base ?? ADAPTER), ...setup.rules }
  const backend = await openTempBackend()
  const tokenOf = (who: PersonName): string => setup.token === 'one per person' ? `token-of-${who}` : 'token-for-all'
  const tokens = new Set(STOCKS.map(n => `Bearer ${tokenOf(personOf(n))}`))
  const { fastify, serverUrl } = await startTestServer({
    backend,
    // the first is the server's own check, the second its hook for an operator's own
    ...(setup.token === 'one for all' ? { onboardingToken: tokenOf('alice') } : {}),
    ...(setup.token === 'one per person' ? { authorizeProvisioning: ({ request }) => tokens.has(request.headers.authorization ?? '') ? 'grant' as const : 'deny' as const } : {})
  })
  let current: Received[] = []
  listen(fastify.server, r => { current.push(r) })
  try {
    const stocks = new Map<StockName, Stock>()
    const people = new Map<PersonName, { was: WasClient; device: Ed25519VerificationKey; writer: string; docKey: Buffer; doc?: object; first?: Stock }>()
    const client = async (): Promise<WasClient> => WasClient.fromSigner({ serverUrl, signer: (await Ed25519VerificationKey.generate()).didKeySigner() })
    const open = async (was: WasClient, name: string, who: PersonName): Promise<string> => {
      if (setup.token === undefined) return (await was.createSpace({ name })).id
      const res = await fetch(`${serverUrl}/spaces/`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${tokenOf(who)}` }, body: JSON.stringify({ name, controller: was.controllerDid }) })
      if (res.status !== 201) throw new Error(`no space for ${who}: ${res.status}`)
      return (await res.json() as { id: string }).id
    }
    const started = Date.now()
    for (const name of STOCKS) {
      const who = personOf(name); const has = HAS[who]
      if (!people.has(who)) people.set(who, { was: await client(), device: await Ed25519VerificationKey.generate(), writer: randomBytes(32).toString('base64url'), docKey: randomBytes(32) })
      const me = people.get(who)!
      const together = !rules.space && me.first !== undefined
      // one space has one controller: who writes into it again does so with the same key
      const was = rules.key && !together ? await client() : me.was
      if (rules.key && !together) me.was = was
      const s: Stock = { name, spaceId: '', collection: together ? 'frames-2' : 'frames', received: [], wrote: [], read: [], deviceRead: [], listed: [] }
      current = s.received
      if (together) s.spaceId = me.first!.spaceId; else s.spaceId = await open(was, rules.title ? 'space' : `the garden of ${who}`, who)
      me.first ??= s
      await was.space(s.spaceId).createCollection({ name: s.collection, id: s.collection })
      const col = was.space(s.spaceId).collection(s.collection)

      // ── writing ──
      const stockKey = randomBytes(32)
      const texts = [`${who}'s card `.padEnd(setup.long?.includes(who) ? 5000 : has.doc, '.')]
      if (setup.leaflet?.includes(who)) texts.push('a leaflet '.padEnd(2222, '.'))
      const frames = setup.many?.includes(who) ? 10 : has.frames
      for (let i = 1; i < frames; i++) texts.push(`${name}, note ${i} `.padEnd(100 * (STOCKS.indexOf(name) + 1) + i, '.'))
      s.wrote = texts
      const packed = (key: Buffer, text: string | null): object => {
        const frame: Frame = { from: `${who}-phone`, label: text === null ? 'nothing' : 'content', text: text ?? '' }
        const bytes = Buffer.from(JSON.stringify(rules.writer ? frame : { label: frame.label, text: frame.text }))
        const plain = Buffer.alloc(rules.size ? Math.ceil((bytes.length + 4) / STEP) * STEP : bytes.length + 4)
        plain.writeUInt32BE(bytes.length); bytes.copy(plain, 4)
        const { iv, c } = seal(key, plain)
        if (rules.writer) return { b: Buffer.concat([iv, c]).toString('base64') }
        return { from: frame.from, label: 'content', b: Buffer.from(JSON.stringify({ t: 'sealed', kind: 'content', c: c.toString('base64'), iv: iv.toString('base64'), by: me.writer })).toString('base64') }
      }
      const objects = texts.map((t, i) => {
        if (i > 0 || rules.sealing) return packed(stockKey, t)
        return me.doc ??= packed(me.docKey, t)
      })
      if (rules.count) while (objects.length % FILL !== 0) objects.push(packed(stockKey, null))
      const device = rules.ids === 'model' ? has.model : `${who}-phone`
      for (const [i, o] of objects.entries()) await col.put(rules.ids === 'random' ? randomUUID() : `${device}-${String(i).padStart(6, '0')}`, o as Record<string, string>)

      // ── reading back, by the person and by her second device ──
      const opened = (data: { b: string }): string | null => {
        const outer = rules.writer ? undefined : JSON.parse(Buffer.from(data.b, 'base64').toString()) as { iv: string; c: string }
        const all = Buffer.from(data.b, 'base64')
        const [iv, c] = outer === undefined ? [all.subarray(0, 12), all.subarray(12)] : [Buffer.from(outer.iv, 'base64'), Buffer.from(outer.c, 'base64')]
        const plain = (() => { try { return unseal(stockKey, iv, c) } catch { return unseal(me.docKey, iv, c) } })()
        const f = JSON.parse(plain.subarray(4, 4 + plain.readUInt32BE()).toString()) as Partial<Frame>
        return f.label === 'nothing' ? null : f.text!
      }
      const readAll = async (from: Collection): Promise<string[]> => {
        const out: string[] = []
        for (let checkpoint: string | undefined; ;) {
          const page = await from.changes({ checkpoint, limit: 200 })
          for (const d of page.documents as Array<{ kind?: string; data?: { b: string } }>) { const t = d.kind === 'resource' && d.data !== undefined ? opened(d.data) : null; if (t !== null) out.push(t) }
          if (page.checkpoint === undefined || page.checkpoint === null || page.documents.length === 0) return out
          checkpoint = page.checkpoint
        }
      }
      s.read = await readAll(col)
      const second = rules.deviceKey ? await Ed25519VerificationKey.generate() : me.device
      const month = started + 30 * 86_400_000
      const expires = rules.expiry ? new Date(Math.ceil(month / 86_400_000) * 86_400_000) : new Date(month + has.at * 60_000)
      const grant = await was.grant({ to: `did:key:${second.fingerprint()}`, actions: ['GET', 'POST'], target: `${serverUrl}/space/${s.spaceId}/${s.collection}`, expires })
      s.deviceRead = await readAll(WasClient.fromSigner({ serverUrl, signer: second.didKeySigner() }).fromCapability(grant) as Collection)
      s.listed = (await was.listSpaces()).items.map(i => i.id)
      stocks.set(name, s)
    }
    const { stored, elsewhere } = files((backend as unknown as { dataDir: string }).dataDir, [...stocks.values()])
    for (const s of stocks.values()) s.received.forEach(r => { belongs(r, s) })
    const pieces = new Map([...stocks.values()].map(s => [s.name, ofRequests(s.received)]))
    const texts = new Map([...stocks.values()].map(s => [s.name, s.received.map(asText).join('\n')]))
    return {
      stocks, elsewhere,
      sameConnection: (a, b) => stocks.get(a)!.received.some(r => stocks.get(b)!.received.some(q => q.port === r.port && q.address === r.address)),
      unsigned: [...stocks.values()].flatMap(s => s.received).filter(r => !signed(r)).length,
      judge (a, b) {
        const rest = STOCKS.filter(n => n !== a && n !== b)
        const by = <T>(m: Map<StockName, T>): [T, T, T[]] => [m.get(a)!, m.get(b)!, rest.map(n => m.get(n)!)]
        const both = (n: StockName): boolean => [a, b].every(x => stocks.get(n)!.listed.includes(stocks.get(x)!.spaceId))
        return {
          received: judge(...by(pieces), 'value'), shape: judge(...by(pieces), 'shape'),
          stored: judge(...by(stored), 'value'), storedShape: judge(...by(stored), 'shape'),
          listedTogether: [a, b].some(n => stocks.get(n)!.listed.length === 0) ? 'undetermined' : both(a) || both(b) ? 'yes' : 'no',
          text: sharedText(...by(texts))
        }
      }
    }
  } finally { await fastify.close() }
}

const signed = (r: Received): boolean => r.headers.some(([k]) => k.toLowerCase() === 'authorization')
/** What the bench booked for a stock names the space of that stock, or it is one of the calls that name none. */
function belongs (r: Received, s: Stock): void {
  const m = /^\/space\/([^/]+)\/(.*)$/.exec(r.path)
  if (m === null ? !['/', '/service', '/spaces/'].includes(r.path) : m[1] !== s.spaceId || (m[2] !== '' && !m[2]!.startsWith(`${s.collection}/`))) throw new Error(`${r.method} ${r.path} was booked for ${s.name}`)
}

/** What lies on the server's disk afterwards, per stock. */
function files (dir: string, stocks: readonly Stock[]): { stored: Map<StockName, Piece[]>; elsewhere: string[] } {
  const stored = new Map<StockName, Piece[]>(stocks.map(s => [s.name, []])); const elsewhere: string[] = []
  const objects = new Map<StockName, number>()
  for (const f of readdirSync(dir, { recursive: true, withFileTypes: true })) {
    if (!f.isFile()) continue
    const path = join(f.parentPath, f.name).slice(dir.length + 1); const parts = path.split('/')
    const mine = parts[0] !== 'spaces' ? [] : stocks.filter(s => s.spaceId === parts[1] && (parts.length === 3 || s.collection === parts[2]))
    if (mine.length === 0) { elsewhere.push(path); continue }
    const bytes = readFileSync(join(dir, path))
    // .space.<id>.json, .collection.<id>.json, .feed.<id>.json, .meta.<id>.json, r.<id>.<type>.json
    const name = /^\.?([a-z]+)\.(.+?)(\.application%2Fjson)?\.json$/.exec(f.name)
    const own: Piece[] = [{ place: 'file: space id', value: parts[1]!, kind: 'value' }]
    if (name === null) own.push({ place: 'file: name', value: f.name, kind: 'unreadable' }); else own.push(...ofJson(`file: ${name[1]!}`, { name: name[2]! }), ...ofJson(`file: ${name[1]!}`, JSON.parse(bytes.toString())))
    for (const s of mine) {
      stored.get(s.name)!.push(...own)
      if (name?.[1] !== 'r') continue
      stored.get(s.name)!.push({ place: 'file: size of an object', value: String(bytes.length), kind: 'shape' })
      objects.set(s.name, (objects.get(s.name) ?? 0) + 1)
    }
  }
  for (const [n, c] of objects) stored.get(n)!.push({ place: 'file: number of objects', value: String(c), kind: 'shape' })
  return { stored, elsewhere }
}
