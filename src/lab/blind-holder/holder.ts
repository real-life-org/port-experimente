// A blind holder: it keeps sealed entries at places and decides who may write
// from public keys alone. It never sees a member list, a name or a content.
// Contract and results: HOLDER.md.
import { ed25519 } from '@noble/curves/ed25519.js'
import { sha256 } from '@noble/hashes/sha2.js'
import { bytesToHex, hexToBytes, utf8ToBytes } from '@noble/hashes/utils.js'

export const hash = (...parts: string[]): string => bytesToHex(sha256(utf8ToBytes(JSON.stringify(parts))))

export interface Key { readonly pub: string; readonly sign: (input: string) => string }
const made = new Map<string, Key>()
export function key (seed: string): Key {
  const known = made.get(seed)
  if (known !== undefined) return known
  const secret = hexToBytes(seed)
  const k = { pub: bytesToHex(ed25519.getPublicKey(secret)), sign: (input: string) => bytesToHex(ed25519.sign(utf8ToBytes(input), secret)) }
  made.set(seed, k)
  return k
}
function signed (sig: string, input: string, pub: string): boolean {
  try { return ed25519.verify(hexToBytes(sig), utf8ToBytes(input), hexToBytes(pub)) } catch { return false }
}

/** Who may write at a place. The holder knows nothing beyond this. */
export type Auth =
  /** One write key. It is changed by whoever holds `turn`. */
  | { readonly kind: 'turning'; readonly pub: string; readonly turn: string }
  /** A numbered list; the next list is signed by `m` keys that stand in both. */
  | { readonly kind: 'view'; readonly seq: number; readonly keys: readonly string[]; readonly m: number }
  /** A list for the life of the place. There is no change. */
  | { readonly kind: 'fixed'; readonly keys: readonly string[] }

export interface Signature { readonly pub: string; readonly sig: string }
export interface Entry { readonly id: string; readonly sealed: string; readonly cap: string }
export type Answer = 'stored' | 'refused-key' | 'refused-full' | 'refused-state' | 'refused-ticket' | 'no-place'

/** Entries one key may leave at one place, where the holder names no other limit. */
export const SHARE = 4

export interface HolderRules {
  /** a write is signed by a key of the place */
  readonly key: boolean
  /** the limit is counted per key, not per place */
  readonly share: boolean
  /** an entry is deleted only by who can show its own cap */
  readonly cap: boolean
  /** a change of the lock builds on the lock that stands: one that was used before is not taken again */
  readonly state: boolean
  /** how many entries that limit is */
  readonly limit: number
}
export const HOLDER_RULES: HolderRules = { key: true, share: true, cap: true, state: true, limit: SHARE }

interface Place { auth: Auth; readonly entries: Entry[]; readonly used: Map<string, number> }

export const writeInput = (place: string, id: string): string => JSON.stringify(['write', place, id])
export const changeInput = (place: string, from: string, to: Auth): string => JSON.stringify(['change', place, from, to])
export const stateOf = (auth: Auth): string => hash('state', JSON.stringify(auth))

export class Holder {
  readonly #places = new Map<string, Place>()
  readonly #tickets = new Set<string>()
  readonly #rules: HolderRules
  /** everything that reached the holder, in order: what a curious operator can write down */
  readonly seen: Array<{ readonly op: string; readonly place: string; readonly values: readonly string[] }> = []
  /** reads answer only this many entries of each place: a holder that serves an old state */
  stale: number | undefined
  gone = false

  constructor (rules: Partial<HolderRules> = {}) { this.#rules = { ...HOLDER_RULES, ...rules } }

  issue (ticket: string): void { this.#tickets.add(hash('ticket', ticket)) }

  open (place: string, auth: Auth, ticket: string): Answer {
    if (this.gone) return 'no-place'
    this.seen.push({ op: 'open', place, values: [place, ticket, ...keysOf(auth)] })
    if (!this.#tickets.has(hash('ticket', ticket))) return 'refused-ticket'
    if (this.#places.has(place)) return 'refused-state'
    this.#places.set(place, { auth, entries: [], used: new Map() })
    return 'stored'
  }

  write (place: string, entry: Entry, by: Signature): Answer {
    if (this.gone) return 'no-place'
    this.seen.push({ op: 'write', place, values: [place, entry.id, entry.cap, by.pub] })
    const at = this.#places.get(place)
    if (at === undefined) return 'no-place'
    if (this.#rules.key && !(keysOf(at.auth, 'write').includes(by.pub) && signed(by.sig, writeInput(place, entry.id), by.pub))) return 'refused-key'
    if (at.entries.some(e => e.id === entry.id)) return 'stored'
    const account = this.#rules.share ? by.pub : 'all'
    const used = at.used.get(account) ?? 0
    if (used >= this.#rules.limit) return 'refused-full'
    at.used.set(account, used + 1)
    at.entries.push(entry)
    return 'stored'
  }

  /** `from` is the state the change builds on. */
  change (place: string, from: string, to: Auth, by: readonly Signature[]): Answer {
    if (this.gone) return 'no-place'
    this.seen.push({ op: 'change', place, values: [place, ...keysOf(to), ...by.map(s => s.pub)] })
    const at = this.#places.get(place)
    if (at === undefined) return 'no-place'
    const now = at.auth
    if (now.kind === 'fixed' || to.kind !== now.kind) return 'refused-state'
    if (this.#rules.state && from !== stateOf(now)) return 'refused-state'
    const good = new Set(by.filter(s => signed(s.sig, changeInput(place, from, to), s.pub)).map(s => s.pub))
    if (now.kind === 'turning') {
      if (!good.has(now.turn)) return 'refused-key'
    } else if (to.kind === 'view') {
      if (to.seq !== now.seq + 1) return 'refused-state'
      if (now.keys.filter(k => to.keys.includes(k) && good.has(k)).length < now.m) return 'refused-key'
    }
    at.auth = to
    return 'stored'
  }

  /** A delete shows the cap whose hash was left with the entry. `by` counts only where the rule is taken out. */
  remove (place: string, id: string, cap: string, by: string): Answer {
    if (this.gone) return 'no-place'
    this.seen.push({ op: 'remove', place, values: [place, id, cap, by] })
    const at = this.#places.get(place)
    const i = at?.entries.findIndex(e => e.id === id) ?? -1
    if (at === undefined || i < 0) return 'no-place'
    if (this.#rules.cap ? hash('cap', cap) !== at.entries[i]!.cap : !keysOf(at.auth, 'write').includes(by)) return 'refused-key'
    at.entries.splice(i, 1)
    return 'stored'
  }

  /** The place has run out, and the holder has thrown it away. */
  expire (place: string): void { this.#places.delete(place) }

  /** Reading needs the place's name and no key: what is read is sealed. */
  read (place: string): { readonly auth: Auth; readonly entries: readonly Entry[] } | undefined {
    if (this.gone) return undefined
    this.seen.push({ op: 'read', place, values: [place] })
    const at = this.#places.get(place)
    return at === undefined ? undefined : { auth: at.auth, entries: at.entries.slice(0, this.stale) }
  }
}

function keysOf (auth: Auth, which: 'write' | 'all' = 'all'): string[] {
  if (auth.kind === 'turning') return which === 'write' ? [auth.pub] : [auth.pub, auth.turn]
  return [...auth.keys]
}
