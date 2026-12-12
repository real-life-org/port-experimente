// A second device is paired by a code: the new device shows it, the phone
// scans it and hands everything over, the seed included. The library
// (0.42.0) has no entry for this; this is the stand-in, and what it checks
// is the requirement for that entry. Decisions: Anton, 11.12.2026
// (PAIRING.md).
//
// The code carries nothing secret: a key the new device drew for this one
// hand-over, the device's key, and when it runs out. The phone reads it
// with its camera, and what it hands over is sealed to the first of these
// keys. That this key is the one of the device in front of the camera is
// an assumption about what that device shows: who releases for a code that
// is a stranger's, or was passed on, hands the seed to whoever holds its key.
//
// The other direction has no such channel: the new device cannot see the
// phone. So three things bind the phone to the device before anything is
// handed over:
//
//   - The phone's first word (the greeting) names the key the phone will
//     seal with. The device binds itself to the first such key it hears and
//     answers with that key signed under the device's key from the code.
//   - The phone goes on only with an answer that carries its own key under
//     that signature. Then it knows that the device is bound to this phone,
//     and only then shows the value to compare.
//   - The device opens a package only under the key it is bound to: who
//     sealed it holds that key's private half. Someone who saw the code and
//     the greeting does not.
//
// Both devices show one short value, from the code as shown and the
// phone's key. It is for the human, to see that the two devices are in the
// same attempt; the binding to the phone's key does not rest on it. The
// human releases on the phone when the device shows it, and says yes on
// the device when the phone shows it. Where a stranger's
// greeting came first, the phone gets an answer for another key and shows
// no value at all.
//
// An attempt is a thing of its own on both devices, and what stands of it
// is written in one write each time. Exactly one package belongs to an
// attempt. Every step finishes what it has to wait for first, then reads
// the clock and the disk, decides and writes, with nothing awaited in
// between. Nothing handed in makes this throw: every input ends in an
// outcome.
const subtle = globalThis.crypto.subtle
const b64 = (bytes: ArrayBuffer | Uint8Array): string => Buffer.from(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)).toString('base64url')
const raw = (text: string): Uint8Array<ArrayBuffer> => new Uint8Array(Buffer.from(text, 'base64url'))
const utf8 = (text: string): Uint8Array<ArrayBuffer> => new Uint8Array(new TextEncoder().encode(text))
const isObj = (x: unknown): x is Record<string, unknown> => x !== null && typeof x === 'object' && !Array.isArray(x)
/** What was handed in, as this module's own copy: read once, before anything is judged; null where it cannot be read. */
const own = (x: unknown): unknown => { try { return structuredClone(x) } catch { return null } }
const B64 = /^[A-Za-z0-9_-]+$/
const str = (x: unknown, max = 200): x is string => typeof x === 'string' && x.length > 0 && x.length <= max && B64.test(x)
/** a key of 32 bytes in the one writing this module gives it */
const key32 = (x: unknown): x is string => str(x, 43) && x.length === 43 && b64(raw(x)) === x
const random = (n: number): string => b64(globalThis.crypto.getRandomValues(new Uint8Array(n)))

/** how long a code can be scanned, released and used, in ms */
export const CODE_LIFE_MS = 120_000
const PREFIX = 'rltp-pair:'
export type Clock = () => number

/* eslint-disable @typescript-eslint/no-explicit-any */
/** What the new device shows: the attempt's id, the key the hand-over is sealed to, the device's key, the end of its time. */
export type Code = { id: string, box: string, device: string, expires: number }
/** The phone's first word: the key it will seal with. Nothing secret. */
export type Greeting = { to: string, key: string }
/** The device's answer: the key it is bound to, signed under the device's key from the code. */
export type Bound = { of: string, key: string, sig: string }
/** What is handed over, sealed to the key in the code under the phone's key. */
export type Sealed = { to: string, iv: string, ct: string }
/** The new device's word that the human confirmed there. It proves that its maker holds the key the two devices
 *  share for the report; that the package was opened and the human said yes follows from how an honest device goes. */
export type Report = { of: string, proof: string }
/** What is handed over. `as`: the name the identity goes by, for the question on the new device. */
export type Bundle = { seed: string, as: string, state: unknown, log: unknown[], applied: string[], app: unknown, head: string | null }

/** What JSON keeps as it is: null, true, false, a finite number that is not -0, a string, an array of such
 *  without gaps, a plain object of such. The package and both disks are JSON. Null: it is such a value. */
function jsonProblem (x: unknown, depth = 0): string | null {
  if (x === null || typeof x === 'boolean' || typeof x === 'string') return null
  if (typeof x === 'number') return Number.isFinite(x) && !Object.is(x, -0) ? null : 'a number JSON does not keep'
  if (typeof x !== 'object') return `a ${typeof x}`
  if (depth > 100) return 'too deep'
  const names = Object.keys(x)
  if (Reflect.ownKeys(x).length !== names.length + (Array.isArray(x) ? 1 : 0)) return 'members JSON does not keep'
  if (Array.isArray(x)) {
    if (names.length !== x.length || names.some((k, i) => k !== String(i))) return 'an array with gaps or members'
  } else {
    const proto = Object.getPrototypeOf(x)
    if (proto !== Object.prototype && proto !== null) return 'not a plain object'
  }
  for (const k of names) { const p = jsonProblem((x as Record<string, unknown>)[k], depth + 1); if (p !== null) return p }
  return null
}

/** Whether two values are the same, member for member. */
function same (a: unknown, b: unknown): boolean {
  if (typeof a !== 'object' || a === null || typeof b !== 'object' || b === null) return Object.is(a, b)
  const ka = Reflect.ownKeys(a), kb = Reflect.ownKeys(b)
  return Array.isArray(a) === Array.isArray(b) && ka.length === kb.length && ka.every((k) => Object.hasOwn(b, k) && same((a as any)[k], (b as any)[k]))
}

/** how long a package's sealed content may be, in characters as it travels */
export const PACKAGE_MAX = 50_000_000
/** The one rule for what a package is as it travels, for the device that seals it and the device that takes it. */
const isSealed = (x: unknown): x is Sealed => isObj(x) && str(x.to) && str(x.iv) && str(x.ct, PACKAGE_MAX)

/** The one rule for what a bundle is, for the device that packs it and the device that takes it: these seven
 *  members, and nothing in them that JSON would change, so that what is judged is what arrives. Null: it is one. */
export function bundleProblem (x: unknown): string | null {
  try { const p = jsonProblem(x); if (p !== null) return p } catch { return 'unreadable' }
  if (!isObj(x)) return 'not an object'
  if (!str(x.seed, 400)) return 'seed'
  if (typeof x.as !== 'string' || x.as.length === 0 || x.as.length > 200) return 'as'
  if (!Object.hasOwn(x, 'state') || x.state === undefined) return 'state'
  if (!Array.isArray(x.log)) return 'log'
  if (!Array.isArray(x.applied) || !x.applied.every((a) => typeof a === 'string')) return 'applied'
  if (!Object.hasOwn(x, 'app') || x.app === undefined) return 'app'
  if (x.head !== null && typeof x.head !== 'string') return 'head'
  return Object.keys(x).length === 7 ? null : 'members'
}

/** A device's own durable place: one value, replaced in one write. */
export class Disk<T> {
  private text: string
  writes = 0
  constructor (first: T) { this.text = JSON.stringify(first) }
  read (): T { return JSON.parse(this.text) }
  write (next: T): void { this.text = JSON.stringify(next); this.writes++ }
}

/** The short value both devices show: from the code as it was shown and the key the phone seals with. */
export async function comparison (codeText: string, phoneKey: string): Promise<string> {
  const h = new Uint8Array(await subtle.digest('SHA-256', utf8(`rltp pairing bench, value\n${codeText}\n${phoneKey}`)))
  const n = ((h[0]! << 16) | (h[1]! << 8) | h[2]!) % 1_000_000
  return String(n).padStart(6, '0').replace(/^(\d{3})/, '$1 ')
}

/** The code as text, and back. A text that is no code gives null; whether its keys are keys is asked where it is scanned. */
const codeText = (c: Code): string => PREFIX + b64(utf8(JSON.stringify([c.id, c.box, c.device, c.expires])))
export function readCodeText (text: unknown): Code | null {
  if (typeof text !== 'string' || !text.startsWith(PREFIX) || text.length > 1000) return null
  try {
    const v = JSON.parse(Buffer.from(text.slice(PREFIX.length), 'base64url').toString())
    if (!Array.isArray(v) || v.length !== 4 || !str(v[0]) || !key32(v[1]) || !key32(v[2]) || !Number.isSafeInteger(v[3])) return null
    const c: Code = { id: v[0], box: v[1], device: v[2], expires: v[3] }
    // exactly the text this code is written as: one code, one text
    return codeText(c) === text ? c : null
  } catch { return null }
}

/** The two keys of one hand-over, from the phone's and the device's halves: one seals the package, one proves the report. */
async function keysOf (mine: CryptoKey, theirs: string, id: string): Promise<{ seal: CryptoKey, report: CryptoKey }> {
  const pub = await subtle.importKey('raw', raw(theirs), { name: 'X25519' }, false, [])
  const ikm = await subtle.importKey('raw', await subtle.deriveBits({ name: 'X25519', public: pub }, mine, 256), 'HKDF', false, ['deriveBits'])
  const derive = async (what: string): Promise<ArrayBuffer> => subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(0), info: utf8(`rltp pairing bench, ${what} of ${id}`) }, ikm, 256)
  return {
    seal: await subtle.importKey('raw', await derive('package'), 'AES-GCM', false, ['encrypt', 'decrypt']),
    report: await subtle.importKey('raw', await derive('report'), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']),
  }
}
const proofOf = async (key: CryptoKey, id: string): Promise<string> => b64(await subtle.sign('HMAC', key, utf8(`confirmed ${id}`)))
const boundText = (id: string, key: string): Uint8Array<ArrayBuffer> => utf8(`rltp pairing bench, bound\n${id}\n${key}`)
const privateOf = (pkcs8: string, name: 'X25519' | 'Ed25519'): Promise<CryptoKey> => subtle.importKey('pkcs8', raw(pkcs8), { name }, false, name === 'X25519' ? ['deriveBits'] : ['sign'])

// ---------------------------------------------------------------- the phone

type Stage = 'read' | 'bound' | 'released' | 'admitted' | 'packed' | 'sent' | 'confirmed'
/** `gen`: drawn when the attempt is made; a step that waited writes only into the attempt it began with */
type Given = { gen: string, text: string, code: Code, key: string, secret: string, stage: Stage, sealed: Sealed | null }
export type GiverDisk = { attempts: Record<string, Given> }
export const giverDisk = (): Disk<GiverDisk> => new Disk<GiverDisk>({ attempts: {} })
/** What the phone shows of an attempt. */
export const SHOWS: Record<Stage, string> = { read: 'scanned', bound: 'compare', released: 'released', admitted: 'prepared', packed: 'prepared', sent: 'handed over, outcome unknown', confirmed: 'confirmed on the new device' }

/** The phone's side. Every method is one step. */
export class Giver {
  constructor (private readonly disk: Disk<GiverDisk>, private readonly o: { main: boolean }) {}
  private get (id: string): { d: GiverDisk, a: Given | undefined } { const d = this.disk.read(); return { d, a: typeof id === 'string' && Object.hasOwn(d.attempts, id) ? d.attempts[id] : undefined } }

  /** The camera read a code, right after the human unlocked the phone. A code read before is that attempt again. */
  async scan (text: unknown, now: Clock, unlocked: boolean): Promise<{ outcome: 'read' | 'not-a-code' | 'expired' | 'not-main' | 'locked', id?: string }> {
    const code = readCodeText(text)
    if (code === null) return { outcome: 'not-a-code' }
    // its keys are keys, the phone's own for this attempt is drawn, and the two agree on a secret (a key can be
    // well written and agree with none), before anything is decided
    let pair: CryptoKeyPair, secret: string, key: string
    try {
      const box = await subtle.importKey('raw', raw(code.box), { name: 'X25519' }, false, [])
      await subtle.importKey('raw', raw(code.device), { name: 'Ed25519' }, false, ['verify'])
      pair = await subtle.generateKey({ name: 'X25519' }, true, ['deriveBits']) as CryptoKeyPair
      await subtle.deriveBits({ name: 'X25519', public: box }, pair.privateKey, 256)
      secret = b64(await subtle.exportKey('pkcs8', pair.privateKey)); key = b64(await subtle.exportKey('raw', pair.publicKey))
    } catch { return { outcome: 'not-a-code' } }
    if (!this.o.main) return { outcome: 'not-main' }
    if (!unlocked) return { outcome: 'locked' }
    if (now() >= code.expires) return { outcome: 'expired' }
    const { d, a } = this.get(code.id)
    if (a !== undefined) return a.text === text ? { outcome: 'read', id: code.id } : { outcome: 'not-a-code' }
    Object.defineProperty(d.attempts, code.id, { value: { gen: random(9), text: text as string, code, key, secret, stage: 'read', sealed: null } satisfies Given, enumerable: true, writable: true, configurable: true })
    this.disk.write(d)
    return { outcome: 'read', id: code.id }
  }

  /** The first word to the new device: the key this phone will seal with. */
  greet (id: string): Greeting | null {
    const { a } = this.get(id)
    return a === undefined ? null : { to: id, key: a.key }
  }

  /** The device's answer. Taken where it carries this phone's key under the signature of the device's key from the
   *  code: then the phone shows the value to compare. An answer for another key means a stranger was heard first. */
  async bound (handed: unknown, now: Clock): Promise<{ outcome: 'bound', value: string } | { outcome: 'another-phone' | 'not-an-answer' | 'expired' | 'unknown' }> {
    const answer = own(handed)
    if (!isObj(answer) || !str(answer.of) || !key32(answer.key) || !str(answer.sig)) return { outcome: 'not-an-answer' }
    const before = this.get(answer.of).a
    if (before === undefined) return { outcome: 'unknown' }
    let valid = false
    try {
      const device = await subtle.importKey('raw', raw(before.code.device), { name: 'Ed25519' }, false, ['verify'])
      valid = await subtle.verify({ name: 'Ed25519' }, device, raw(answer.sig), boundText(answer.of, answer.key))
    } catch { valid = false }
    const value = await comparison(before.text, before.key)
    if (!valid) return { outcome: 'not-an-answer' }
    const { d, a } = this.get(answer.of)
    if (a === undefined || a.gen !== before.gen) return { outcome: 'unknown' }
    if (answer.key !== a.key) return { outcome: 'another-phone' }
    if (a.stage !== 'read') return { outcome: 'bound', value }
    if (now() >= a.code.expires) return { outcome: 'expired' }
    a.stage = 'bound'; this.disk.write(d)
    return { outcome: 'bound', value }
  }

  /** The value the phone shows, once the device is bound to this phone. */
  async value (id: string): Promise<string | null> { const { a } = this.get(id); return a === undefined || a.stage === 'read' ? null : comparison(a.text, a.key) }

  /** The human compared the two values and releases, on the phone. */
  release (id: string, now: Clock): 'released' | 'not-bound' | 'expired' | 'unknown' {
    const { d, a } = this.get(id)
    if (a === undefined) return 'unknown'
    if (a.stage === 'read') return 'not-bound'
    if (a.stage !== 'bound') return 'released'
    if (now() >= a.code.expires) return 'expired'
    a.stage = 'released'; this.disk.write(d)
    return 'released'
  }

  /** The device stands as admitted. (The entry in the log of the person's devices is the caller's, before this.) */
  admit (id: string): 'noted' | 'known' | 'not-released' | 'unknown' {
    const { d, a } = this.get(id)
    if (a === undefined) return 'unknown'
    if (a.stage === 'read' || a.stage === 'bound') return 'not-released'
    if (a.stage !== 'released') return 'known'
    a.stage = 'admitted'; this.disk.write(d)
    return 'noted'
  }

  /** The one package of this attempt: what `read` gives at one reading, as this module's own copy, sealed to the
   *  key in the code under this phone's key. `packed` says that the new device, taking it, holds what this copy
   *  was: the phone reads its own text back and compares, and holds the package to the rule the new device takes
   *  by, before it stands. What cannot be handed over so leaves the attempt admitted, to be packed again. Of
   *  packings at once the first to stand is the package; packing again gives the package that stands. */
  async pack (id: string, read: () => Promise<unknown>): Promise<'packed' | 'not-admitted' | 'not-a-bundle' | 'too-large' | 'failed' | 'unknown'> {
    const before = this.get(id).a
    if (before === undefined) return 'unknown'
    if (before.stage === 'read' || before.stage === 'bound' || before.stage === 'released') return 'not-admitted'
    if (before.sealed !== null) return 'packed'
    let sealed: Sealed
    try {
      const bundle = own(await read())
      if (bundleProblem(bundle) !== null) return 'not-a-bundle'
      const text = JSON.stringify({ ...(bundle as Bundle), id })
      const { id: _id, ...back } = JSON.parse(text)
      if (!same(back, bundle)) return 'not-a-bundle'
      const plain = utf8(text)
      const { seal } = await keysOf(await privateOf(before.secret, 'X25519'), before.code.box, id)
      const iv = globalThis.crypto.getRandomValues(new Uint8Array(12))
      sealed = { to: id, iv: b64(iv), ct: b64(await subtle.encrypt({ name: 'AES-GCM', iv, additionalData: utf8(`${id}\n${before.key}`) }, seal, plain)) }
    } catch { return 'failed' }
    if (!isSealed(sealed)) return 'too-large'
    // everything waited for is done: the disk as it is now decides, and a package that stands meanwhile stays
    const { d, a } = this.get(id)
    if (a === undefined || a.gen !== before.gen) return 'unknown'
    if (a.sealed !== null) return 'packed'
    if (a.stage !== 'admitted') return 'not-admitted'
    a.sealed = sealed; a.stage = 'packed'
    this.disk.write(d)
    return 'packed'
  }

  /** Gives the package on its way, as often as asked; the first time only while the code holds. */
  send (id: string, now: Clock): { outcome: 'sent', sealed: Sealed } | { outcome: 'not-sent' | 'not-packed' | 'unknown' } {
    const { d, a } = this.get(id)
    if (a === undefined) return { outcome: 'unknown' }
    if (a.sealed === null) return { outcome: 'not-packed' }
    if (a.stage === 'packed' && now() >= a.code.expires) return { outcome: 'not-sent' }
    if (a.stage === 'packed') { a.stage = 'sent'; this.disk.write(d) }
    return { outcome: 'sent', sealed: structuredClone(a.sealed) }
  }

  /** The new device's word that the human confirmed there. */
  async learn (handed: unknown): Promise<'confirmed' | 'refused'> {
    const report = own(handed)
    if (!isObj(report) || !str(report.of) || !str(report.proof)) return 'refused'
    const before = this.get(report.of).a
    if (before === undefined) return 'refused'
    let proof: string
    try { proof = await proofOf((await keysOf(await privateOf(before.secret, 'X25519'), before.code.box, before.code.id)).report, before.code.id) } catch { return 'refused' }
    const { d, a } = this.get(report.of)
    if (a === undefined || a.gen !== before.gen || (a.stage !== 'sent' && a.stage !== 'confirmed') || report.proof !== proof) return 'refused'
    if (a.stage === 'sent') { a.stage = 'confirmed'; this.disk.write(d) }
    return 'confirmed'
  }

  /** What the phone shows of its attempts, and the device key of each. */
  shows (): Record<string, string> { return Object.fromEntries(Object.entries(this.disk.read().attempts).map(([id, a]) => [id, SHOWS[a.stage]])) }
  deviceKey (id: string): string | null { return this.get(id).a?.code.device ?? null }
  /** The human removes an attempt from the list. */
  forget (id: string): void { const { d, a } = this.get(id); if (a !== undefined) { delete d.attempts[id]; this.disk.write(d) } }
}

// ---------------------------------------------------------- the new device

export type TakerDisk = {
  /** the seed the human typed as words here, if any */
  seed: string | null
  /** the code it shows: its text, the private halves of its two keys, and the phone's key it is bound to. The
   *  private half of the device's key is here only: it ends with the code, when a package is taken or a new code shown */
  code: { text: string, id: string, box: string, device: string, expires: number, bound: string | null } | null
  /** a package taken and not yet confirmed: all of it, with the phone's key it came under */
  pending: Held | null
  /** what the human confirmed */
  active: Held | null
  /** the codes that are over: used up or replaced */
  used: string[]
}
type Held = { id: string, bundle: Bundle, box: string, phone: string, text: string }
export const takerDisk = (seed: string | null = null): Disk<TakerDisk> => new Disk<TakerDisk>({ seed, code: null, pending: null, active: null, used: [] })

/** The new device's side. Every method is one step. */
export class Taker {
  constructor (private readonly disk: Disk<TakerDisk>) {}

  /** Shows a new code. A code that was shown before is over. */
  async show (now: Clock): Promise<{ outcome: 'shown', text: string } | { outcome: 'waits-for-the-human' | 'active' }> {
    const box = await subtle.generateKey({ name: 'X25519' }, true, ['deriveBits']) as CryptoKeyPair
    const device = await subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']) as CryptoKeyPair
    const keys = { box: b64(await subtle.exportKey('raw', box.publicKey)), device: b64(await subtle.exportKey('raw', device.publicKey)) }
    const secrets = { box: b64(await subtle.exportKey('pkcs8', box.privateKey)), device: b64(await subtle.exportKey('pkcs8', device.privateKey)) }
    // everything waited for is done: the disk as it is now decides
    const d = this.disk.read()
    if (d.active !== null) return { outcome: 'active' }
    if (d.pending !== null) return { outcome: 'waits-for-the-human' }
    const code: Code = { id: random(12), ...keys, expires: now() + CODE_LIFE_MS }
    const text = codeText(code)
    if (d.code !== null) d.used.push(d.code.id)
    d.code = { text, id: code.id, ...secrets, expires: code.expires, bound: null }
    this.disk.write(d)
    return { outcome: 'shown', text }
  }

  /** The phone's first word. The device binds itself to the first key it hears for its code, and answers with
   *  that key under its signature; asked again, it answers with the key it is bound to. Of greetings at once the
   *  first to stand binds, and every answer carries the key that stands. */
  async hear (handed: unknown, now: Clock): Promise<{ outcome: 'heard' | 'another', answer: Bound } | { outcome: 'no-code' | 'expired' | 'not-a-greeting' }> {
    const greeting = own(handed)
    if (!isObj(greeting) || !str(greeting.to) || !key32(greeting.key)) return { outcome: 'not-a-greeting' }
    const before = this.disk.read().code
    // a key, and one this device's key agrees with on a secret
    try {
      const theirs = await subtle.importKey('raw', raw(greeting.key), { name: 'X25519' }, false, [])
      if (before !== null) await subtle.deriveBits({ name: 'X25519', public: theirs }, await privateOf(before.box, 'X25519'), 256)
    } catch { return { outcome: 'not-a-greeting' } }
    if (before === null || before.id !== greeting.to) return { outcome: 'no-code' }
    // signed for either key it may end up bound to, before the disk decides
    const sign = async (key: string): Promise<Bound> => ({ of: before.id, key, sig: b64(await subtle.sign({ name: 'Ed25519' }, await privateOf(before.device, 'Ed25519'), boundText(before.id, key))) })
    const mine = await sign(greeting.key)
    let kept = before.bound === null ? null : await sign(before.bound)
    for (;;) {
      const d = this.disk.read()
      if (d.code === null || d.code.id !== greeting.to || d.code.text !== before.text) return { outcome: 'no-code' }
      if (now() >= d.code.expires) return { outcome: 'expired' }
      if (d.code.bound === null) { d.code.bound = greeting.key; this.disk.write(d); return { outcome: 'heard', answer: mine } }
      if (d.code.bound === greeting.key) return { outcome: 'heard', answer: mine }
      if (kept !== null && kept.key === d.code.bound) return { outcome: 'another', answer: kept }
      // another greeting was bound while this one waited: its key is signed, and the disk is asked again (a code
      // is bound once, so this comes round at most once per code)
      kept = await sign(d.code.bound)
    }
  }

  /** The value it shows, once it is bound to a phone. */
  async value (): Promise<string | null> {
    const d = this.disk.read(), held = d.pending ?? d.active
    if (held !== null) return comparison(held.text, held.phone)
    return d.code === null || d.code.bound === null ? null : comparison(d.code.text, d.code.bound)
  }

  /** A package arrived. Taken where it opens under the key this device is bound to (who sealed it holds that key's
   *  private half), the code holds at the moment it is taken, and the seed is the one typed here if one was. The
   *  whole package and the end of the code stand in one write. */
  async take (handed: unknown, now: Clock): Promise<{ outcome: 'taken' | 'already' | 'no-code' | 'expired' | 'not-for-this-code' | 'not-bound' | 'unreadable' | 'other-seed' | 'not-a-package' }> {
    const sealed = own(handed)
    if (!isSealed(sealed)) return { outcome: 'not-a-package' }
    const first = this.disk.read()
    if ((first.pending ?? first.active)?.id === sealed.to) return { outcome: 'already' }
    const before = first.code
    if (before === null || first.pending !== null || first.active !== null) return { outcome: 'no-code' }
    if (before.id !== sealed.to) return { outcome: 'not-for-this-code' }
    if (before.bound === null) return { outcome: 'not-bound' }
    let pkg: unknown
    try {
      const { seal } = await keysOf(await privateOf(before.box, 'X25519'), before.bound, before.id)
      pkg = JSON.parse(new TextDecoder().decode(await subtle.decrypt({ name: 'AES-GCM', iv: raw(sealed.iv), additionalData: utf8(`${before.id}\n${before.bound}`) }, seal, raw(sealed.ct))))
    } catch { return { outcome: 'unreadable' } }
    if (!isObj(pkg) || pkg.id !== before.id) return { outcome: 'unreadable' }
    const { id: _id, ...bundle } = pkg
    if (bundleProblem(bundle) !== null) return { outcome: 'unreadable' }
    // everything waited for is done: the clock and the disk as they are now decide
    const d = this.disk.read()
    if ((d.pending ?? d.active)?.id === sealed.to) return { outcome: 'already' }
    if (d.code === null || d.code.text !== before.text || d.code.bound !== before.bound || d.pending !== null || d.active !== null) return { outcome: 'no-code' }
    if (now() >= d.code.expires) return { outcome: 'expired' }
    if (d.seed !== null && d.seed !== (bundle as Bundle).seed) return { outcome: 'other-seed' }
    d.pending = { id: d.code.id, bundle: bundle as Bundle, box: d.code.box, phone: d.code.bound, text: d.code.text }
    d.used.push(d.code.id); d.code = null
    this.disk.write(d)
    return { outcome: 'taken' }
  }

  /** What the device asks the human: as whom it would be connected, and the value the phone has to show. */
  async asks (): Promise<{ as: string, value: string } | null> {
    const p = this.disk.read().pending
    return p === null ? null : { as: p.bundle.as, value: await comparison(p.text, p.phone) }
  }

  /** The human says yes: from now on the device is that identity's. */
  confirm (): { outcome: 'confirmed', bundle: Bundle } | { outcome: 'nothing-to-confirm' } {
    const d = this.disk.read()
    if (d.pending === null) return d.active !== null ? { outcome: 'confirmed', bundle: d.active.bundle } : { outcome: 'nothing-to-confirm' }
    d.active = d.pending; d.pending = null; d.seed = d.active.bundle.seed
    this.disk.write(d)
    return { outcome: 'confirmed', bundle: d.active.bundle }
  }

  /** The human says no: what was taken is gone; a seed typed here before stays. */
  decline (): 'declined' | 'nothing-to-decline' {
    const d = this.disk.read()
    if (d.pending === null) return 'nothing-to-decline'
    d.pending = null
    this.disk.write(d)
    return 'declined'
  }

  /** The word for the phone that the human confirmed here. */
  async report (): Promise<Report | null> {
    const a = this.disk.read().active
    if (a === null) return null
    return { of: a.id, proof: await proofOf((await keysOf(await privateOf(a.box, 'X25519'), a.phone, a.id)).report, a.id) }
  }

  /** What stands on this device. */
  stands (): { code: string | null, bound: boolean, asks: string | null, active: string | null, seed: string | null } {
    const d = this.disk.read()
    return { code: d.code?.id ?? null, bound: d.code !== null && d.code.bound !== null, asks: d.pending?.bundle.as ?? null, active: d.active?.bundle.as ?? null, seed: d.seed }
  }

  /** The code as text (to scan), where one is shown. */
  shown (): string | null { return this.disk.read().code?.text ?? null }
  /** What was confirmed, for the device to start from. */
  bundle (): Bundle | null { return this.disk.read().active?.bundle ?? null }
  /** What was confirmed, with the attempt it came by and this device's key from the code of that attempt: what a
   *  device needs to see that the log it was handed admits it. */
  confirmed (): { id: string, device: string, bundle: Bundle } | null {
    const a = this.disk.read().active
    return a === null ? null : { id: a.id, device: readCodeText(a.text)!.device, bundle: a.bundle }
  }
}
