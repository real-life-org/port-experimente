// A star as base and supplement (src/lab/star-delta/COMPARE.md): what the receiver of one pair holds and says.
// It holds the versions nobody has replaced, and of every base a version it holds rests on, the values. A supplement
// replaces its base as what is shown, and what it names. A supplement whose base is not there waits: it replaces
// nothing yet, and the receiver says which base it misses.
import { BASE_TYPE, blind, checkVersion, type Body, type SupplementBody } from './form'
import type { Pair } from '../star-pages/form'

/** `beside`: the other versions held after `to` was taken or refused; `missing`: the base `to` rests on and that is
 *  not there */
export interface Report { to: string, beside: string[], missing?: string }
export type Taken =
  | { result: 'taken' | 'copy' | 'replaced' | 'waiting', id: string, report?: Report }
  | { result: 'failed', reason: string }
/** falsified rules: `showsWaiting` a supplement without its base is taken; `silent` never tells; `quietCopy` a copy
 *  is never answered */
export interface ReceiverWrong { showsWaiting?: boolean, silent?: boolean, quietCopy?: boolean }
interface Known { k: Uint8Array, body: Body }
export interface ReceiverBackup { held: Map<string, Known>, bases: Map<string, { k: Uint8Array, blinded: Set<string> }>, waiting: Map<string, Known>, named: Set<string> }

export class Receiver {
  #held = new Map<string, Known>()
  #bases = new Map<string, { k: Uint8Array, blinded: Set<string> }>()
  #waiting = new Map<string, Known>()
  #named = new Set<string>()
  readonly #pair: Pair
  readonly #xPriv: CryptoKey
  readonly #wrong: ReceiverWrong
  constructor (pair: Pair, xPriv: CryptoKey, wrong: ReceiverWrong = {}) { this.#pair = { ...pair, shared: new Uint8Array(pair.shared) }; this.#xPriv = xPriv; this.#wrong = wrong }

  #beside (id: string): string[] { return [...this.#held.keys()].filter((x) => x !== id).sort() }
  /** a version whose base (if it has one) is there comes in: what it names is replaced, also when it is refused */
  #enter (id: string, v: Known): boolean {
    const refused = this.#named.has(id)
    for (const o of v.body.over) this.#named.add(o)
    if (v.body.type !== BASE_TYPE) this.#named.add(v.body.base)
    if (!refused) this.#held.set(id, v)
    for (const x of [...this.#held.keys()]) if (this.#named.has(x)) this.#held.delete(x)
    return refused
  }
  /** One arrival. Everything is checked first; holding, dropping and remembering happen in one step after it. */
  async take (envelope: unknown): Promise<Taken> {
    const c = await checkVersion(this.#pair, this.#xPriv, envelope)
    if (!c.ok) return { result: 'failed', reason: c.reason }
    const { id, body } = c, tell = (r: Report): { report?: Report } => (this.#wrong.silent ? {} : { report: r })
    // a copy of a version that is held beside others: whoever sends it stands at it and may not know of them
    if (this.#held.has(id)) { const beside = this.#beside(id); return { result: 'copy', id, ...(beside.length > 0 && !this.#wrong.quietCopy ? tell({ to: id, beside }) : {}) } }
    if (body.type !== BASE_TYPE && !this.#bases.has(body.base) && !this.#named.has(id) && !this.#wrong.showsWaiting) {
      this.#waiting.set(id, { k: c.k, body })
      return { result: 'waiting', id, ...tell({ to: id, beside: this.#beside(id), missing: body.base }) }
    }
    if (body.type === BASE_TYPE && !this.#bases.has(id)) this.#bases.set(id, { k: c.k, blinded: new Set(body.blinded) })
    let refused = this.#enter(id, { k: c.k, body })
    if (body.type === BASE_TYPE) for (const [w, v] of [...this.#waiting]) if ((v.body as SupplementBody).base === id) { this.#waiting.delete(w); this.#enter(w, v) }
    refused = refused || !this.#held.has(id)
    // a base nothing held or waiting rests on is not needed any more
    const needed = new Set([...this.#held.values(), ...this.#waiting.values()].map((v) => (v.body.type === BASE_TYPE ? '' : v.body.base)))
    for (const b of [...this.#bases.keys()]) if (!needed.has(b) && !this.#held.has(b)) this.#bases.delete(b)
    const beside = this.#beside(id)
    return { result: refused ? 'replaced' : 'taken', id, ...(beside.length > 0 ? tell({ to: id, beside }) : {}) }
  }
  /** which of these anchors the receiver finds on a version it holds */
  async shows (candidates: readonly string[]): Promise<string[]> {
    const found = new Set<string>()
    for (const v of this.#held.values()) {
      for (const a of candidates) {
        if (v.body.type === BASE_TYPE) { if (v.body.blinded.includes(await blind(v.k, a))) found.add(a); continue }
        const base = this.#bases.get(v.body.base)
        if (v.body.added.includes(await blind(v.k, a))) found.add(a)
        else if (base) { const b = await blind(base.k, a); if (base.blinded.has(b) && !v.body.struck.includes(b)) found.add(a) }
      }
    }
    return [...found].sort()
  }
  /** what a contact can read of a held supplement without knowing anyone: the values it strikes */
  struck (): string[][] { return [...this.#held.values()].filter((v) => v.body.type !== BASE_TYPE).map((v) => [...(v.body as SupplementBody).struck]) }
  heads (): string[] { return [...this.#held.keys()].sort() }
  remembered (): number { return this.#named.size }
  basesKept (): number { return this.#bases.size }
  backup (): ReceiverBackup { return { held: new Map(this.#held), bases: new Map(this.#bases), waiting: new Map(this.#waiting), named: new Set(this.#named) } }
  restore (b: ReceiverBackup): void { this.#held = new Map(b.held); this.#bases = new Map(b.bases); this.#waiting = new Map(b.waiting); this.#named = new Set(b.named) }
}
