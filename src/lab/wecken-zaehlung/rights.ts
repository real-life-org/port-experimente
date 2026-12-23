// Part 2: how many different valid wake rights a contact really holds. A model of the issuing side only: the token
// layout and numbering of the sketch under study, sealed to the gateway with a fresh encapsulation each time. No
// gateway service, no library type.
//
// Token: v ‖ z ‖ gen ‖ week ‖ n ‖ mac, fixed length; n = HMAC(k, "nr" ‖ b ‖ day ‖ i) (or random, the counter-run),
// mac = HMAC(k, v ‖ z ‖ gen ‖ week ‖ n). Sealed: ephemeral X25519 to the gateway's key, HKDF-SHA256, AES-256-GCM (the
// shape of HPKE base mode, not RFC 9180 byte for byte; what matters here is that every sealing is fresh).
//
// The oracle opens what the contact holds with the gateway's private key, checks it as the gateway would, and counts
// distinct numbers. It never asks the issuer what it issued.
import { createCipheriv, createDecipheriv, createHmac, createPublicKey, diffieHellman, generateKeyPairSync, hkdfSync, randomBytes, type KeyObject } from 'node:crypto'

export const V = 1
export const TOKEN_LEN = 1 + 16 + 4 + 4 + 32 + 32
export const week = (day: number): number => Math.floor(day / 7)
/** validity: up to the end of the week two weeks after the week of issue */
export const expiryWeek = (day: number): number => week(day) + 2

export interface Gateway { pub: KeyObject, priv: KeyObject }
export const gateway = (): Gateway => { const { publicKey, privateKey } = generateKeyPairSync('x25519'); return { pub: publicKey, priv: privateKey } }

/** A person's wake target at the gateway, as every device of hers knows it from the personal log. */
export interface Target { z: Uint8Array, gen: number, k: Uint8Array }
export const target = (): Target => ({ z: new Uint8Array(randomBytes(16)), gen: 1, k: new Uint8Array(randomBytes(32)) })
export const renew = (t: Target): Target => ({ z: t.z, gen: t.gen + 1, k: new Uint8Array(randomBytes(32)) })

const u32 = (x: number): Uint8Array => { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, x); return b }
const cat = (...xs: Uint8Array[]): Uint8Array => { const o = new Uint8Array(xs.reduce((s, x) => s + x.length, 0)); let i = 0; for (const x of xs) { o.set(x, i); i += x.length } return o }
const hmac = (k: Uint8Array, m: Uint8Array): Uint8Array => new Uint8Array(createHmac('sha256', k).update(m).digest())

export type Numbering = 'hmac' | 'random'

/** What one device issues for one relationship on one day: s tokens, unsealed. */
export function issue (t: Target, b: Uint8Array, day: number, s: number, numbering: Numbering): Uint8Array[] {
  const out: Uint8Array[] = [], wk = u32(expiryWeek(day))
  for (let i = 0; i < s; i++) {
    const n = numbering === 'hmac' ? hmac(t.k, cat(new TextEncoder().encode('nr'), b, u32(day), u32(i))) : new Uint8Array(randomBytes(32))
    const head = cat(new Uint8Array([V]), t.z, u32(t.gen), wk, n)
    out.push(cat(head, hmac(t.k, head)))
  }
  return out
}

function keyFor (shared: Uint8Array, eph: Uint8Array): Uint8Array {
  return new Uint8Array(hkdfSync('sha256', shared, eph, new TextEncoder().encode('wake-token-seal'), 32))
}

/** Seal one token to the gateway: a fresh ephemeral key and nonce every time. */
export function seal (g: Gateway, token: Uint8Array): Uint8Array {
  const e = generateKeyPairSync('x25519'), ephRaw = new Uint8Array(e.publicKey.export({ format: 'der', type: 'spki' }).subarray(-32))
  const key = keyFor(new Uint8Array(diffieHellman({ privateKey: e.privateKey, publicKey: g.pub })), ephRaw), iv = new Uint8Array(randomBytes(12))
  const c = createCipheriv('aes-256-gcm', key, iv), body = cat(new Uint8Array(c.update(token)), new Uint8Array(c.final()))
  return cat(ephRaw, iv, body, new Uint8Array(c.getAuthTag()))
}

// ---------------------------------------------------------------- the oracle

/** The gateway's reading of a sealed token, written here apart from `issue`: open, parse, check mac and generation. */
export type Opened = { ok: true, gen: number, expiry: number, n: string } | { ok: false, why: string }

export function open (g: Gateway, sealed: Uint8Array, keys: ReadonlyMap<number, Uint8Array>, current: number): Opened {
  if (sealed.length !== 32 + 12 + TOKEN_LEN + 16) return { ok: false, why: 'length' }
  const eph = sealed.subarray(0, 32), iv = sealed.subarray(32, 44), body = sealed.subarray(44, 44 + TOKEN_LEN), tag = sealed.subarray(44 + TOKEN_LEN)
  const spki = Buffer.concat([Buffer.from('302a300506032b656e032100', 'hex'), Buffer.from(eph)])
  let tok: Uint8Array
  try {
    const pub = createPublicKey({ key: spki, format: 'der', type: 'spki' })
    const key = keyFor(new Uint8Array(diffieHellman({ privateKey: g.priv, publicKey: pub })), new Uint8Array(eph))
    const d = createDecipheriv('aes-256-gcm', key, iv)
    d.setAuthTag(tag)
    tok = new Uint8Array(Buffer.concat([d.update(body), d.final()]))
  } catch { return { ok: false, why: 'seal' } }
  const dv = new DataView(tok.buffer, tok.byteOffset)
  const gen = dv.getUint32(17), expiry = dv.getUint32(21), n = tok.subarray(25, 57), mac = tok.subarray(57, 89)
  if (tok[0] !== V) return { ok: false, why: 'version' }
  if (gen !== current) return { ok: false, why: 'generation' }
  const k = keys.get(gen)
  if (!k) return { ok: false, why: 'generation' }
  const want = createHmac('sha256', k).update(tok.subarray(0, 57)).digest()
  if (!want.equals(Buffer.from(mac))) return { ok: false, why: 'mac' }
  return { ok: true, gen, expiry, n: Buffer.from(n).toString('hex') }
}

// ---------------------------------------------------------------- scenarios

/** One step of a scenario: a device of E issues for the contact under relationship secret `b` and sends the sealed
 *  tokens; or E renews the target key. */
export type Step =
  | { day: number, do: 'issue', device: string, b: string, numbering: Numbering, s?: number, stale?: boolean }
  | { day: number, do: 'renew' }

export interface Scenario { name: string, shows: string, steps: Step[], days: number }

/** What one issue step delivered, as the oracle read it at the gateway on the day of issue. `opened` is null when the
 *  oracle could not read it (undetermined, see `why`), never an empty set in its place. */
export interface Delivered { day: number, device: string, b: string, sealed: string[], opened: Set<string> | null, refused: Record<string, number> }

export interface Count {
  /** per issue step, in the order of the scenario */
  steps: Delivered[]
  /** per day: the distinct numbers the gateway would accept that the contact holds; null = undetermined */
  valid: (Set<string> | null)[]
  /** why something is undetermined, if it is */
  why?: string
  /** the most distinct valid numbers held at once; null = undetermined */
  maxValid: number | null
  /** at that day: s times the days with issuance to this contact whose tokens were still valid (the sketch's bound) */
  bound: number
  /** the most the distinct valid numbers exceeded the bound on any day (0: never over); null = undetermined */
  over: number | null
  /** the most sealed tokens the contact held at once, as distinct byte strings: all it can count itself */
  maxHeldBytes: number
  /** whether any two sealed tokens the contact holds are equal bytes */
  equalBytes: boolean
  /** tokens the gateway refused on their day of issue, by reason */
  refused: Record<string, number>
}

export const S = 3

/** `oracleKey: false`: the oracle has no gateway key, so it has no evidence of what is valid; its counts must come out
 *  undetermined. Mutation `unopenedIsRefused`: a faulty oracle that counts what it could not open as refused. */
export interface RunOptions { oracleKey?: boolean, mutate?: 'unopenedIsRefused' }

export function run (sc: Scenario, o: RunOptions = {}): Count {
  const g = gateway(), secrets = new Map<string, Uint8Array>(), haveKey = o.oracleKey !== false
  let t = target(), stale = t
  const keys = new Map<number, Uint8Array>([[t.gen, t.k]])
  const held: { sealed: Uint8Array, day: number }[] = [], issueDays = new Set<number>(), steps: Delivered[] = [], valid: (Set<string> | null)[] = []
  let maxValid: number | null = 0, bound = 0, maxHeldBytes = 0, equalBytes = false, over: number | null = 0
  const refused: Record<string, number> = {}
  /** the oracle's reading of one sealed token on one day: a number, a refusal, or nothing it can say */
  const read = (sealed: Uint8Array, day: number): { n: string } | { refused: string } | null => {
    if (!haveKey) return o.mutate === 'unopenedIsRefused' ? { refused: 'unopened' } : null
    const r = open(g, sealed, keys, t.gen)
    if (!r.ok) return { refused: r.why }
    return r.expiry < week(day) ? { refused: 'expired' } : { n: r.n }
  }
  for (let day = 0; day < sc.days; day++) {
    for (const st of sc.steps.filter((x) => x.day === day)) {
      if (st.do === 'renew') { stale = t; t = renew(t); keys.set(t.gen, t.k); continue }
      const b = secrets.get(st.b) ?? new Uint8Array(randomBytes(32))
      secrets.set(st.b, b)
      const d: Delivered = { day, device: st.device, b: st.b, sealed: [], opened: new Set(), refused: {} }
      for (const tok of issue(st.stale ? stale : t, b, day, st.s ?? S, st.numbering)) {
        const sealed = seal(g, tok), x = read(sealed, day)
        held.push({ sealed, day })
        d.sealed.push(Buffer.from(sealed).toString('hex'))
        if (x === null) d.opened = null
        else if ('n' in x) d.opened?.add(x.n)
        else { d.refused[x.refused] = (d.refused[x.refused] ?? 0) + 1; refused[x.refused] = (refused[x.refused] ?? 0) + 1 }
      }
      steps.push(d)
      issueDays.add(day)
    }
    // observe: what the contact holds, read as the gateway would on this day
    let today: Set<string> | null = new Set<string>()
    for (const h of held) {
      const x = read(h.sealed, day)
      if (x === null) { today = null; break }
      if ('n' in x) today.add(x.n)
    }
    valid.push(today)
    // the contact cannot read the expiry inside; it can only keep what it got within the validity it was told
    const live = held.filter((h) => expiryWeek(h.day) >= week(day)), hex = new Set(live.map((h) => Buffer.from(h.sealed).toString('hex')))
    if (hex.size < live.length) equalBytes = true
    maxHeldBytes = Math.max(maxHeldBytes, hex.size)
    const bnd = S * [...issueDays].filter((x) => expiryWeek(x) >= week(day)).length
    if (today === null || maxValid === null || over === null) { maxValid = null; over = null; bound = bnd; continue }
    if (today.size > maxValid || (today.size === maxValid && bnd < bound)) { maxValid = today.size; bound = bnd }
    over = Math.max(over, today.size - bnd)
  }
  return { steps, valid, maxValid, bound, over, maxHeldBytes, equalBytes, refused, ...(maxValid === null ? { why: 'the oracle holds no gateway key and cannot open what the contact holds' } : {}) }
}

const issueAt = (day: number, device: string, b: string, numbering: Numbering, stale?: boolean): Step => ({ day, do: 'issue', device, b, numbering, ...(stale ? { stale } : {}) })

/** The cases of the brief, each with deterministic and with random numbers. */
export function scenarios (numbering: Numbering): Scenario[] {
  return [
    { name: 'one device, one day', shows: 'the plain case', days: 1, steps: [issueAt(0, 'E1', 'b', numbering)] },
    { name: 'two devices, same day', shows: 'E1 and E2 issue independently for the same relationship', days: 1, steps: [issueAt(0, 'E1', 'b', numbering), issueAt(0, 'E2', 'b', numbering)] },
    { name: 'sent again', shows: 'E1 issues and sends the same rights a second time (restart before the note of the send)', days: 1, steps: [issueAt(0, 'E1', 'b', numbering), issueAt(0, 'E1', 'b', numbering)] },
    { name: 'next day', shows: 'traffic on two days in a row', days: 2, steps: [issueAt(0, 'E1', 'b', numbering), issueAt(1, 'E1', 'b', numbering)] },
    { name: 'traffic every day, three weeks', shows: 'how far the supply grows with daily traffic under weekly expiry', days: 21, steps: Array.from({ length: 21 }, (_, d) => issueAt(d, 'E1', 'b', numbering)) },
    { name: 'two encounters, merged', shows: 'E1 and E2 met K separately (b1, b2), both issue, then the encounters are merged and both issue under b1', days: 2, steps: [issueAt(0, 'E1', 'b1', numbering), issueAt(0, 'E2', 'b2', numbering), issueAt(1, 'E1', 'b1', numbering), issueAt(1, 'E2', 'b1', numbering)] },
    { name: 'stale device after a merge', shows: 'E2 has not seen the merge and keeps issuing under b2', days: 2, steps: [issueAt(0, 'E1', 'b1', numbering), issueAt(0, 'E2', 'b2', numbering), issueAt(1, 'E1', 'b1', numbering), issueAt(1, 'E2', 'b2', numbering)] },
    { name: 'stale device after a key renewal', shows: 'E renews k on day 1; E2 still issues with the old generation', days: 2, steps: [issueAt(0, 'E1', 'b', numbering), { day: 1, do: 'renew' }, issueAt(1, 'E1', 'b', numbering), issueAt(1, 'E2', 'b', numbering, true)] },
  ]
}
