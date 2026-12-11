// A second device is paired by a code: the new device shows it, the phone
// scans it and hands everything over, the seed included. The library
// (0.42.0) has no entry for this; this is the stand-in, and what it checks
// is the requirement for that entry. Decisions: Anton, 11.12.2026
// (PAIRING.md).
//
// The code carries nothing secret: a key the new device drew for this one
// hand-over, a key for the device, and when it runs out. Whoever
// photographs it cannot read what is handed over. What the phone hands
// over is sealed to the key in the code and to nothing else.
//
// The phone releases on the phone, before anything leaves it: after the
// scan both devices show one short value that follows from the code and
// from a number the phone drew, and the human releases on the phone. A
// confirmation on the new device would come too late for a stranger's
// code: by then the stranger could read the seed. The new device takes
// only a package that carries the number it showed the value for.
//
// An attempt is a thing of its own on both devices, and what stands of it
// is written in one write each time: on the phone read, released, admitted,
// packed, sent, confirmed; on the new device shown, heard, taken (the whole
// package, and the code used up, in one write), confirmed or declined.
// Exactly one package belongs to an attempt: packing twice gives the same
// one, and sending again sends it again.
//
// Nothing handed in makes this throw: every input ends in an outcome.
const subtle = globalThis.crypto.subtle
const b64 = (bytes: ArrayBuffer | Uint8Array): string => Buffer.from(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)).toString('base64url')
const raw = (text: string): Uint8Array<ArrayBuffer> => new Uint8Array(Buffer.from(text, 'base64url'))
const utf8 = (text: string): Uint8Array<ArrayBuffer> => new Uint8Array(new TextEncoder().encode(text))
const isObj = (x: unknown): x is Record<string, unknown> => x !== null && typeof x === 'object' && !Array.isArray(x)
/** What was handed in, as this module's own copy: read once, before anything is judged; null where it cannot be read. */
const own = (x: unknown): unknown => { try { return structuredClone(x) } catch { return null } }
const B64 = /^[A-Za-z0-9_-]+$/
const str = (x: unknown, max = 200): x is string => typeof x === 'string' && x.length > 0 && x.length <= max && B64.test(x)

/** how long a code can be scanned, released and used, in ms */
export const CODE_LIFE_MS = 120_000
const PREFIX = 'rltp-pair:'

/* eslint-disable @typescript-eslint/no-explicit-any */
/** What the new device shows: the attempt's id, the key the hand-over is sealed to, the device's key, the end of its time. */
export type Code = { id: string, box: string, device: string, expires: number }
/** The phone's first word to the new device after the scan; nothing secret. */
export type Greeting = { to: string, nonce: string }
/** What is handed over, sealed to the key in the code. */
export type Sealed = { to: string, epk: string, iv: string, ct: string }
/** The new device's word that the human confirmed there; only who opened the package can make it. */
export type Report = { of: string, proof: string }
/** What is handed over. `as`: the name the identity goes by, for the question on the new device. */
export type Bundle = { seed: string, as: string, state: unknown, log: unknown[], applied: string[], app: unknown, head: string | null }
type Package = Bundle & { id: string, nonce: string }

/** A device's own durable place: one value, replaced in one write. */
export class Disk<T> {
  private text: string
  writes = 0
  constructor (first: T) { this.text = JSON.stringify(first) }
  read (): T { return JSON.parse(this.text) }
  write (next: T): void { this.text = JSON.stringify(next); this.writes++ }
}

/** The short value both devices show: from the code as it was shown and the number the phone drew. */
export async function comparison (codeText: string, nonce: string): Promise<string> {
  const h = new Uint8Array(await subtle.digest('SHA-256', utf8(`${codeText}\n${nonce}`)))
  const n = ((h[0]! << 16) | (h[1]! << 8) | h[2]!) % 1_000_000
  return String(n).padStart(6, '0').replace(/^(\d{3})/, '$1 ')
}

/** The code as text, and back. A text that is no code gives null. */
const codeText = (c: Code): string => PREFIX + b64(utf8(JSON.stringify([c.id, c.box, c.device, c.expires])))
export function readCodeText (text: unknown): Code | null {
  if (typeof text !== 'string' || !text.startsWith(PREFIX) || text.length > 1000) return null
  try {
    const v = JSON.parse(Buffer.from(text.slice(PREFIX.length), 'base64url').toString())
    if (!Array.isArray(v) || v.length !== 4 || !str(v[0]) || !str(v[1]) || !str(v[2]) || !Number.isSafeInteger(v[3])) return null
    const c: Code = { id: v[0], box: v[1], device: v[2], expires: v[3] }
    // exactly the text this code is written as: one code, one text
    return codeText(c) === text ? c : null
  } catch { return null }
}

async function contentKey (mine: CryptoKey, theirs: Uint8Array<ArrayBuffer>, id: string): Promise<{ key: CryptoKey, bytes: Uint8Array<ArrayBuffer> }> {
  const pub = await subtle.importKey('raw', theirs, { name: 'X25519' }, false, [])
  const shared = await subtle.deriveBits({ name: 'X25519', public: pub }, mine, 256)
  const ikm = await subtle.importKey('raw', shared, 'HKDF', false, ['deriveBits'])
  const bytes = new Uint8Array(await subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(0), info: utf8(`rltp pairing bench, package of ${id}`) }, ikm, 256))
  return { key: await subtle.importKey('raw', bytes, 'AES-GCM', false, ['encrypt', 'decrypt']), bytes }
}
const proofOf = async (key: Uint8Array<ArrayBuffer>, id: string): Promise<string> => b64(await subtle.digest('SHA-256', new Uint8Array([...key, ...utf8(`confirmed ${id}`)])))

// ---------------------------------------------------------------- the phone

type Stage = 'read' | 'released' | 'admitted' | 'packed' | 'sent' | 'confirmed'
type Given = { text: string, code: Code, nonce: string, stage: Stage, sealed: Sealed | null, key: string | null }
export type GiverDisk = { attempts: Record<string, Given> }
export const giverDisk = (): Disk<GiverDisk> => new Disk<GiverDisk>({ attempts: {} })
/** What the phone shows of an attempt. */
export const SHOWS: Record<Stage, string> = { read: 'scanned', released: 'released', admitted: 'prepared', packed: 'prepared', sent: 'handed over, outcome unknown', confirmed: 'confirmed on the new device' }

/** The phone's side. Every method is one step: it reads the disk, decides, and writes at most once. */
export class Giver {
  constructor (private readonly disk: Disk<GiverDisk>, private readonly o: { main: boolean }) {}
  private get (id: string): { d: GiverDisk, a: Given | undefined } { const d = this.disk.read(); return { d, a: Object.hasOwn(d.attempts, id) ? d.attempts[id] : undefined } }

  /** The camera read a code, right after the human unlocked the phone. A code read before is that attempt again. */
  scan (text: unknown, now: number, unlocked: boolean): { outcome: 'read' | 'not-a-code' | 'expired' | 'not-main' | 'locked', id?: string } {
    const code = readCodeText(text)
    if (code === null) return { outcome: 'not-a-code' }
    if (!this.o.main) return { outcome: 'not-main' }
    if (!unlocked) return { outcome: 'locked' }
    if (now >= code.expires) return { outcome: 'expired' }
    const { d, a } = this.get(code.id)
    if (a !== undefined) return a.text === text ? { outcome: 'read', id: code.id } : { outcome: 'not-a-code' }
    Object.defineProperty(d.attempts, code.id, { value: { text: text as string, code, nonce: b64(globalThis.crypto.getRandomValues(new Uint8Array(16))), stage: 'read', sealed: null, key: null } satisfies Given, enumerable: true, writable: true, configurable: true })
    this.disk.write(d)
    return { outcome: 'read', id: code.id }
  }

  /** The first word to the new device, and the value the phone shows beside it. */
  async greet (id: string): Promise<{ greeting: Greeting, value: string } | null> {
    const { a } = this.get(id)
    return a === undefined ? null : { greeting: { to: id, nonce: a.nonce }, value: await comparison(a.text, a.nonce) }
  }

  /** The human compared the two values and releases, on the phone. */
  release (id: string, now: number): 'released' | 'expired' | 'unknown' {
    const { d, a } = this.get(id)
    if (a === undefined) return 'unknown'
    if (a.stage !== 'read') return 'released'
    if (now >= a.code.expires) return 'expired'
    a.stage = 'released'; this.disk.write(d)
    return 'released'
  }

  /** The device stands as admitted. (The entry in the log of the person's devices is the caller's, before this.) */
  admit (id: string): 'noted' | 'known' | 'not-released' | 'unknown' {
    const { d, a } = this.get(id)
    if (a === undefined) return 'unknown'
    if (a.stage === 'read') return 'not-released'
    if (a.stage !== 'released') return 'known'
    a.stage = 'admitted'; this.disk.write(d)
    return 'noted'
  }

  /** The one package of this attempt: what `read` gives at one reading, sealed to the key in the code. Packing
   *  again gives the package that stands. */
  async pack (id: string, read: () => Promise<Bundle>): Promise<'packed' | 'not-admitted' | 'unknown'> {
    const before = this.get(id).a
    if (before === undefined) return 'unknown'
    if (before.stage === 'read' || before.stage === 'released') return 'not-admitted'
    if (before.sealed !== null) return 'packed'
    const bundle = await read()
    const pair = await subtle.generateKey({ name: 'X25519' }, true, ['deriveBits']) as CryptoKeyPair
    const { key, bytes } = await contentKey(pair.privateKey, raw(before.code.box), id)
    const iv = globalThis.crypto.getRandomValues(new Uint8Array(12))
    const pkg: Package = { ...bundle, id, nonce: before.nonce }
    const ct = await subtle.encrypt({ name: 'AES-GCM', iv, additionalData: utf8(id) }, key, utf8(JSON.stringify(pkg)))
    // decided on the disk as it is now: a package that stands meanwhile stays
    const { d, a } = this.get(id)
    if (a === undefined) return 'unknown'
    if (a.sealed !== null) return 'packed'
    a.sealed = { to: id, epk: b64(await subtle.exportKey('raw', pair.publicKey)), iv: b64(iv), ct: b64(ct) }
    a.key = b64(bytes); a.stage = 'packed'
    this.disk.write(d)
    return 'packed'
  }

  /** Gives the package on its way, as often as asked, while the code holds. */
  send (id: string, now: number): { outcome: 'sent', sealed: Sealed } | { outcome: 'not-sent' | 'not-packed' | 'unknown' } {
    const { d, a } = this.get(id)
    if (a === undefined) return { outcome: 'unknown' }
    if (a.sealed === null) return { outcome: 'not-packed' }
    if (a.stage === 'packed' && now >= a.code.expires) return { outcome: 'not-sent' }
    if (a.stage === 'packed') { a.stage = 'sent'; this.disk.write(d) }
    return { outcome: 'sent', sealed: structuredClone(a.sealed) }
  }

  /** The new device's word that the human confirmed there. */
  async learn (handed: unknown): Promise<'confirmed' | 'refused'> {
    const report = own(handed)
    if (!isObj(report) || typeof report.of !== 'string' || typeof report.proof !== 'string') return 'refused'
    const { d, a } = this.get(report.of)
    if (a === undefined || a.key === null || (a.stage !== 'sent' && a.stage !== 'confirmed')) return 'refused'
    if (report.proof !== await proofOf(raw(a.key), a.code.id)) return 'refused'
    if (a.stage === 'sent') { a.stage = 'confirmed'; this.disk.write(d) }
    return 'confirmed'
  }

  /** What the phone shows of its attempts, and the device key of each. */
  shows (): Record<string, string> { return Object.fromEntries(Object.entries(this.disk.read().attempts).map(([id, a]) => [id, SHOWS[a.stage]])) }
  deviceKey (id: string): string | null { return this.get(id).a?.code.device ?? null }
  forget (id: string): void { const { d, a } = this.get(id); if (a !== undefined) { delete d.attempts[id]; this.disk.write(d) } }
}

// ---------------------------------------------------------- the new device

export type TakerDisk = {
  /** the seed the human typed as words here, if any */
  seed: string | null
  /** the code it shows: its text, the private half of its key, the number it heard and shows the value for */
  code: { text: string, id: string, secret: string, expires: number, heard: string | null } | null
  /** a package taken and not yet confirmed: all of it, and the key it was opened with */
  pending: { id: string, bundle: Bundle, key: string } | null
  /** what the human confirmed */
  active: { id: string, bundle: Bundle, key: string } | null
  /** the codes that are over: used up, declined or replaced */
  used: string[]
}
export const takerDisk = (seed: string | null = null): Disk<TakerDisk> => new Disk<TakerDisk>({ seed, code: null, pending: null, active: null, used: [] })

/** The new device's side. Every method is one step. */
export class Taker {
  constructor (private readonly disk: Disk<TakerDisk>) {}

  /** Shows a new code. A code that was shown before is over. */
  async show (now: number): Promise<{ outcome: 'shown', text: string } | { outcome: 'waits-for-the-human' | 'active' }> {
    const d = this.disk.read()
    if (d.active !== null) return { outcome: 'active' }
    if (d.pending !== null) return { outcome: 'waits-for-the-human' }
    const box = await subtle.generateKey({ name: 'X25519' }, true, ['deriveBits']) as CryptoKeyPair
    const device = await subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']) as CryptoKeyPair
    const code: Code = { id: b64(globalThis.crypto.getRandomValues(new Uint8Array(12))), box: b64(await subtle.exportKey('raw', box.publicKey)), device: b64(await subtle.exportKey('raw', device.publicKey)), expires: now + CODE_LIFE_MS }
    const text = codeText(code)
    if (d.code !== null) d.used.push(d.code.id)
    d.code = { text, id: code.id, secret: b64(await subtle.exportKey('pkcs8', box.privateKey)), expires: code.expires, heard: null }
    this.disk.write(d)
    return { outcome: 'shown', text }
  }

  /** The phone's first word: the device shows the value for it. The first one stands. */
  async hear (handed: unknown, now: number): Promise<{ outcome: 'heard', value: string } | { outcome: 'no-code' | 'expired' | 'another' | 'not-a-greeting' }> {
    const greeting = own(handed)
    if (!isObj(greeting) || !str(greeting.to) || !str(greeting.nonce)) return { outcome: 'not-a-greeting' }
    const d = this.disk.read()
    if (d.code === null || d.code.id !== greeting.to) return { outcome: 'no-code' }
    if (now >= d.code.expires) return { outcome: 'expired' }
    if (d.code.heard !== null && d.code.heard !== greeting.nonce) return { outcome: 'another' }
    if (d.code.heard === null) { d.code.heard = greeting.nonce; this.disk.write(d) }
    return { outcome: 'heard', value: await comparison(d.code.text, greeting.nonce) }
  }

  /** The value it shows, if it heard a phone. */
  async value (): Promise<string | null> { const c = this.disk.read().code; return c === null || c.heard === null ? null : comparison(c.text, c.heard) }

  /** A package arrived. Taken where it is sealed to this code's key, carries the number this device shows the
   *  value for, the code holds, and the seed is the one typed here if one was. The whole package and the end of
   *  the code stand in one write. */
  async take (handed: unknown, now: number): Promise<{ outcome: 'taken' | 'already' | 'no-code' | 'expired' | 'not-for-this-code' | 'unreadable' | 'not-greeted' | 'other-seed' | 'not-a-package' }> {
    const sealed = own(handed)
    if (!isObj(sealed) || !str(sealed.to) || !str(sealed.epk) || !str(sealed.iv) || !str(sealed.ct, 50_000_000)) return { outcome: 'not-a-package' }
    const before = this.disk.read()
    if ((before.pending ?? before.active)?.id === sealed.to) return { outcome: 'already' }
    if (before.code === null || before.pending !== null || before.active !== null) return { outcome: 'no-code' }
    if (before.code.id !== sealed.to) return { outcome: 'not-for-this-code' }
    if (now >= before.code.expires) return { outcome: 'expired' }
    let pkg: Package, bytes: Uint8Array<ArrayBuffer>
    try {
      const mine = await subtle.importKey('pkcs8', raw(before.code.secret), { name: 'X25519' }, false, ['deriveBits'])
      const k = await contentKey(mine, raw(sealed.epk), before.code.id)
      bytes = k.bytes
      pkg = JSON.parse(new TextDecoder().decode(await subtle.decrypt({ name: 'AES-GCM', iv: raw(sealed.iv), additionalData: utf8(before.code.id) }, k.key, raw(sealed.ct))))
    } catch { return { outcome: 'unreadable' } }
    if (!isObj(pkg) || pkg.id !== before.code.id || typeof pkg.seed !== 'string' || typeof pkg.as !== 'string' || !Array.isArray(pkg.log) || !Array.isArray(pkg.applied)) return { outcome: 'unreadable' }
    // decided on the disk as it is now
    const d = this.disk.read()
    if ((d.pending ?? d.active)?.id === sealed.to) return { outcome: 'already' }
    if (d.code === null || d.code.id !== sealed.to || d.pending !== null || d.active !== null) return { outcome: 'no-code' }
    if (now >= d.code.expires) return { outcome: 'expired' }
    if (d.code.heard === null || pkg.nonce !== d.code.heard) return { outcome: 'not-greeted' }
    if (d.seed !== null && d.seed !== pkg.seed) return { outcome: 'other-seed' }
    const { id: _id, nonce: _nonce, ...bundle } = pkg
    d.pending = { id: d.code.id, bundle, key: b64(bytes) }
    d.used.push(d.code.id); d.code = null
    this.disk.write(d)
    return { outcome: 'taken' }
  }

  /** What the device asks the human: as whom it would be connected. */
  asks (): string | null { return this.disk.read().pending?.bundle.as ?? null }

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
    return a === null ? null : { of: a.id, proof: await proofOf(raw(a.key), a.id) }
  }

  /** What stands on this device: `nothing`, `code` (with or without a value), `asks` (as whom), `active` (as whom). */
  stands (): { code: string | null, heard: boolean, asks: string | null, active: string | null, seed: string | null } {
    const d = this.disk.read()
    return { code: d.code?.id ?? null, heard: d.code !== null && d.code.heard !== null, asks: d.pending?.bundle.as ?? null, active: d.active?.bundle.as ?? null, seed: d.seed }
  }

  /** The code as text (to scan), where one is shown. */
  shown (): string | null { return this.disk.read().code?.text ?? null }
  /** What was confirmed, for the device to start from. */
  bundle (): Bundle | null { return this.disk.read().active?.bundle ?? null }
}
