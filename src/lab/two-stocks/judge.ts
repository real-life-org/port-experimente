// What an operator can tell from two stocks (STOCKS.md). Pure functions, no server: a request or a file is taken
// apart into pieces, and one rule judges all of them. An observation is yes, no or undetermined.
import { gunzipSync } from 'node:zlib'

export type Seen = 'yes' | 'no' | 'undetermined'
/** value: a text that can name someone. shape: a number, a size or a count. time and network: noted, not judged.
 *  unreadable: something the bench could not take apart. */
export type Kind = 'value' | 'shape' | 'time' | 'network' | 'unreadable'
export interface Piece { readonly place: string; readonly value: string; readonly kind: Kind }

/** One request as it reached the server, before any code of the server saw it. */
export interface Received {
  readonly method: string
  readonly path: string
  readonly headers: ReadonlyArray<readonly [string, string]>
  readonly body: Uint8Array
  readonly at: number
  readonly address: string
  readonly port: number
}

export interface Link { readonly value: string; readonly places: readonly string[] }
export interface Verdict {
  readonly seen: Seen
  /** in both stocks and in no other */
  readonly links: readonly Link[]
  /** in both stocks and in some of the others, not in all: the two are among fewer */
  readonly narrows: readonly Link[]
  /** in both stocks and in no other that could be read; but one of the others has something unreadable where it
   *  could stand too. Only there if there is any. */
  readonly unsure?: readonly Link[]
  readonly why?: string
}

/** Fields that say when something was done. A date the client chose (the expiry of a grant) is not one of them. */
const TIME = new Set(['created', 'createdAt', 'updatedAt', 'updatedAtCounter', 'clockHighWater', 'date'])
const text = (b: Uint8Array): string => new TextDecoder().decode(b)
const decoded = (s: string): string => { try { return decodeURIComponent(s) } catch { return s } }
const parse = (s: string): unknown => { try { return JSON.parse(s) as unknown } catch { return undefined } }

/** A text that is JSON in base64, packed or not: what is in it. The server can do the same. */
export function unpacked (s: string): object | undefined {
  if (s.length < 8 || !/^[A-Za-z0-9+/_-]+=*$/.test(s)) return undefined
  const bytes = Buffer.from(s, 'base64')
  const plain = bytes[0] === 0x1f && bytes[1] === 0x8b ? (() => { try { return gunzipSync(bytes) } catch { return undefined } })() : bytes
  const v = plain === undefined ? undefined : parse(text(plain))
  return typeof v === 'object' && v !== null ? v : undefined
}

/** A name with a counter behind it says two things: the name, and how far it has counted. */
function named (place: string, id: string): Piece[] {
  const m = /^(.+)-(\d{6})$/.exec(id)
  return m === null ? [{ place, value: id, kind: 'value' }] : [{ place: `${place}, name`, value: m[1]!, kind: 'value' }, { place: `${place}, counter`, value: m[2]!, kind: 'shape' }]
}

function ofPath (place: string, path: string): Piece[] {
  const [way, query] = path.split('?') as [string, string | undefined]
  const parts = way.split('/').filter(p => p !== '').map(decoded)
  const names = parts[0] === 'space' ? ['tree', 'space id', 'collection id', 'object id'] : ['tree']
  const out = parts.flatMap((p, i) => named(`${place}: ${names[i] ?? 'more'}`, p))
  for (const [k, v] of new URLSearchParams(query ?? '')) out.push(...ofText(`${place}: ?${k}`, v))
  return out
}

function ofText (place: string, s: string): Piece[] {
  const inside = unpacked(s)
  if (inside !== undefined) return ofJson(`${place} >`, inside)
  const root = /^urn:zcap:root:(.+)$/.exec(s)
  const url = root === null ? s : decoded(root[1]!)
  if (/^https?:\/\//.test(url) && URL.canParse(url)) { const u = new URL(url); return [{ place: `${place}: host`, value: u.host, kind: 'value' }, ...ofPath(place, u.pathname + u.search)] }
  if (s.startsWith('did:')) return s.split('#').map(value => ({ place, value: value.replace(/^did:key:/, ''), kind: 'value' as const }))
  return named(place, s)
}

/** Every leaf of a JSON document. */
export function ofJson (place: string, v: unknown, field = ''): Piece[] {
  if (Array.isArray(v)) return v.flatMap(x => ofJson(place, x, field))
  if (typeof v === 'object' && v !== null) return Object.entries(v).flatMap(([k, x]) => ofJson(`${place} ${k}`, x, k))
  if (v === null || v === undefined) return []
  if (TIME.has(field)) return [{ place, value: String(v), kind: 'time' }]
  if (typeof v !== 'string') return [{ place, value: String(v), kind: 'shape' }]
  return ofText(place, v)
}

/** `Scheme a="1",b="2"`: undefined if it is anything else. */
function fields (s: string): Array<[string, string]> | undefined {
  const rest = s.replace(/^\w+ /, '')
  const found = [...rest.matchAll(/(\w+)="([^"]*)"/g)]
  return found.length > 0 && found.map(m => m[0]).join(',') === rest ? found.map(m => [m[1]!, m[2]!]) : undefined
}

function ofHeader (name: string, value: string): Piece[] {
  const place = `header ${name}`
  if (name === 'date') return [{ place, value, kind: 'time' }]
  if (name === 'content-length') return [] // the size of what is stored is counted on its own
  const bearer = name === 'authorization' ? /^Bearer (.+)$/.exec(value) : null
  if (bearer !== null) return ofText(`${place} token`, bearer[1]!)
  if (name !== 'authorization' && name !== 'capability-invocation') return ofText(place, value)
  const list = fields(value)
  if (list === undefined) return [{ place, value, kind: 'unreadable' }]
  // `expires` of a signature is `created` and ten minutes: the client library sets both
  return list.flatMap(([k, v]) => name === 'authorization' && (k === 'created' || k === 'expires') ? [{ place: `${place} ${k}`, value: v, kind: 'time' as const }] : ofText(`${place} ${k}`, v))
}

export function ofRequest (r: Received): Piece[] {
  const out: Piece[] = [{ place: 'method', value: r.method, kind: 'value' }, ...ofPath('path', r.path), ...r.headers.flatMap(([k, v]) => ofHeader(k.toLowerCase(), v))]
  if (r.body.length > 0) {
    const v = parse(text(r.body))
    if (typeof v === 'object' && v !== null) out.push(...ofJson('body', v)); else out.push({ place: 'body', value: `${r.body.length} bytes`, kind: 'unreadable' })
  }
  if (r.method === 'PUT') out.push({ place: 'size of an object', value: String(r.body.length), kind: 'shape' })
  return [...out, { place: 'address', value: r.address, kind: 'network' }, { place: 'connection', value: String(r.port), kind: 'network' }, { place: 'arrival', value: String(r.at), kind: 'time' }]
}

/** All that reached the server for one stock, and what can be counted over it. */
export function ofRequests (list: readonly Received[]): Piece[] {
  const puts = new Map(list.filter(r => r.method === 'PUT').map(r => [r.path, r.body.length]))
  const total = [...puts.values()].reduce((a, b) => a + b, 0)
  const counts: Piece[] = puts.size === 0 ? [] : [{ place: 'number of objects', value: String(puts.size), kind: 'shape' }, { place: 'bytes in all', value: String(total), kind: 'shape' }]
  return [...list.flatMap(ofRequest), ...counts]
}

const byKey = (list: readonly Piece[], kind: Kind): Map<string, { value: string; places: Set<string> }> => {
  const m = new Map<string, { value: string; places: Set<string> }>()
  for (const p of list) {
    if (p.kind !== kind) continue
    // the number 8 says something only at its place; a key says the same wherever it stands
    const key = kind === 'shape' ? `${p.place}\n${p.value}` : p.value
    const e = m.get(key) ?? { value: p.value, places: new Set<string>() }
    e.places.add(p.place); m.set(key, e)
  }
  return m
}

/** The one rule. What both have and no other stock has links them. What every stock has says nothing. What some have
 *  and some have not makes the group smaller: undetermined. */
export function judge (a: readonly Piece[], b: readonly Piece[], others: ReadonlyArray<readonly Piece[]>, kind: 'value' | 'shape'): Verdict {
  const [ma, mb, rest] = [byKey(a, kind), byKey(b, kind), others.map(o => byKey(o, kind))]
  const links: Link[] = []; const narrows: Link[] = []; const unsure: Link[] = []
  // (where one of the others could not be read. A value says the same wherever it stands, so it may stand in any
  // unreadable part; a number counts at its place, so only in an unreadable part its place lies in. What is
  // measured from outside, like the length of what was put, has no such place.)
  const dark = others.flatMap(o => o.filter(p => p.kind === 'unreadable').map(p => p.place))
  const hidden = (places: readonly string[]): boolean => kind === 'value' ? dark.length > 0 : places.some(p => dark.some(d => p === d || p.startsWith(`${d} `)))
  for (const [key, e] of ma) {
    const f = mb.get(key)
    if (f === undefined) continue
    const n = rest.filter(m => m.has(key)).length
    if (n === rest.length && n > 0) continue
    const link = { value: e.value, places: [...new Set([...e.places, ...f.places])].sort() }
    ;(n > 0 ? narrows : hidden(link.places) ? unsure : links).push(link)
  }
  const say = (seen: Seen, why?: string): Verdict => ({ seen, links, narrows, ...(unsure.length === 0 ? {} : { unsure }), ...(why === undefined ? {} : { why }) })
  if (ma.size === 0 || mb.size === 0) return say('undetermined', 'nothing was received for one of the two')
  if (others.length === 0) return say('undetermined', 'there is no other stock to compare with')
  if (links.length > 0) return say('yes')
  if (unsure.length > 0) return say('undetermined', 'something of the others could not be read')
  if ([...a, ...b].some(p => p.kind === 'unreadable')) return say('undetermined', 'something could not be read')
  return narrows.length > 0 ? say('undetermined', 'some of the others have it too') : say('no')
}

// ── A second look that knows no fields ──────────────────────────────────────

const packed = /[A-Za-z0-9+/_-]{8,}=*/g
/** A request as one text, what is packed unpacked, and the times taken out. */
export function asText (r: Received): string {
  const open = (s: string): string => s.replace(packed, m => { const v = unpacked(m); return v === undefined ? m : open(JSON.stringify(v)) })
  const head = r.headers.filter(([k]) => !['date', 'content-length'].includes(k.toLowerCase())).map(([k, v]) => `${k}: ${v}`)
  return open([`${r.method} ${r.path}`, ...head, text(r.body)].join('\n'))
    .replace(/(created|expires)="\d+"/g, '$1').replace(/"created":"[^"]*"/g, '"created"')
}

const WINDOW = 16
/** Texts that both have and none of the others has. A stretch counts from 8 characters on that are only theirs: below,
 *  two keys that begin alike by chance would count. */
export function sharedText (a: string, b: string, others: readonly string[]): string[] {
  const windows = (s: string): Set<string> => { const w = new Set<string>(); for (let i = 0; i + WINDOW <= s.length; i++) w.add(s.slice(i, i + WINDOW)); return w }
  const wb = windows(b); const rest = others.map(windows)
  const found = new Set<string>()
  let from = -1
  for (let i = 0; i + WINDOW <= a.length + 1; i++) {
    const w = a.slice(i, i + WINDOW)
    const theirs = w.length === WINDOW && wb.has(w) && rest.every(r => !r.has(w))
    if (theirs && from < 0) from = i
    if (!theirs && from >= 0) { if (i - from >= 8) found.add(a.slice(from, i + WINDOW - 1)); from = -1 }
  }
  return [...found]
}

