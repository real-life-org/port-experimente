// A star in pages (src/lab/star-pages/PAGES.md): what the receiver of one pair holds and says.
// It holds the versions nobody has replaced and remembers, for every version named as replaced, which pages named it.
// One rule decides whether a version is replaced, for one that is held and for one that arrives: the pages of the
// versions that name it cover its page. A page that was split is therefore replaced when both halves are there.
import { blind, checkVersion, covers, overlap, type Pair } from './form'

/** `beside`: the versions held on the page of `to`, after it was taken or refused */
export interface Report { to: string, page: string, beside: { id: string, page: string }[] }
export type Taken =
  | { result: 'taken' | 'copy' | 'replaced', id: string, page: string, report?: Report }
  | { result: 'failed', reason: string }
/** falsified rules: `forgets` what was replaced; `silent` never tells; `firstHalf` drops a page at its first half */
export interface ReceiverWrong { forgets?: boolean, silent?: boolean, firstHalf?: boolean }
interface Held { page: string, k: Uint8Array, blinded: Set<string>, over: string[] }
export interface ReceiverBackup { held: Map<string, Held>, named: Map<string, string[]> }

export class Receiver {
  #held = new Map<string, Held>()
  #named = new Map<string, string[]>()
  readonly #pair: Pair
  readonly #xPriv: CryptoKey
  readonly #wrong: ReceiverWrong
  constructor (pair: Pair, xPriv: CryptoKey, wrong: ReceiverWrong = {}) { this.#pair = { ...pair, shared: new Uint8Array(pair.shared) }; this.#xPriv = xPriv; this.#wrong = wrong }

  #replaced (id: string, page: string): boolean {
    const by = this.#named.get(id) ?? []
    return this.#wrong.firstHalf ? by.some((q) => overlap(q, page)) : covers(by, page)
  }
  /** What stands on a page. A version that waits for the other half of what replaces it is left out if the arrival
   *  itself is that half (`over`): nothing is wrong then. Beside any other arrival it is said, so that the sender
   *  learns that the receiver still holds it. */
  #beside (page: string, over: readonly string[] = []): { id: string, page: string }[] {
    return [...this.#held].filter(([id, h]) => overlap(h.page, page) && !over.includes(id)).map(([id, h]) => ({ id, page: h.page })).sort((a, b) => (a.id < b.id ? -1 : 1))
  }
  /** One arrival. Everything is checked first; holding, dropping and remembering happen in one step after it. */
  async take (envelope: unknown): Promise<Taken> {
    const c = await checkVersion(this.#pair, this.#xPriv, envelope)
    if (!c.ok) return { result: 'failed', reason: c.reason }
    const { id, body } = c, page = body.page
    if (this.#held.has(id)) {
      // a copy of a version that waits for the other half of what replaces it: whoever sends it stands at it
      const beside = this.#named.has(id) ? this.#beside(page).filter((b) => b.id !== id) : []
      return { result: 'copy', id, page, ...(beside.length && !this.#wrong.silent ? { report: { to: id, page, beside } } : {}) }
    }
    // what a version names as replaced is replaced, also when the version itself is refused: it is the contact's
    const refused = this.#replaced(id, page)
    for (const o of body.over) { const by = this.#named.get(o) ?? []; if (!by.includes(page)) this.#named.set(o, [...by, page]) }
    if (!refused) this.#held.set(id, { page, k: c.k, blinded: new Set(body.blinded), over: body.over })
    for (const [x, h] of [...this.#held]) if (this.#replaced(x, h.page)) this.#held.delete(x)
    if (this.#wrong.forgets) this.#named.clear()
    const beside = this.#beside(page, body.over), tells = !this.#wrong.silent && beside.length > (refused ? 0 : 1)
    return { result: refused ? 'replaced' : 'taken', id, page, ...(tells ? { report: { to: id, page, beside } } : {}) }
  }
  /** which of these anchors the receiver finds on a version it holds */
  async shows (candidates: readonly string[]): Promise<string[]> {
    const found = new Set<string>()
    for (const h of this.#held.values()) for (const a of candidates) if (h.blinded.has(await blind(h.k, a))) found.add(a)
    return [...found].sort()
  }
  /** how many values of the versions it holds the receiver can tell to be fillers, given a way to make them */
  async countsAs (make: (k: Uint8Array, i: number) => Promise<string>): Promise<number> {
    let n = 0
    for (const h of this.#held.values()) for (let i = 0; i < h.blinded.size; i++) if (h.blinded.has(await make(h.k, i))) n++
    return n
  }
  heads (): { id: string, page: string }[] { return [...this.#held].map(([id, h]) => ({ id, page: h.page })).sort((a, b) => (a.page + a.id < b.page + b.id ? -1 : 1)) }
  /** does it hold a version beside versions that replace it? (never, by the one rule) */
  unclean (): string[] { return [...this.#held].filter(([id, h]) => covers(this.#named.get(id) ?? [], h.page)).map(([id]) => id) }
  remembered (): number { return this.#named.size }
  backup (): ReceiverBackup { return { held: new Map(this.#held), named: new Map([...this.#named].map(([k, v]) => [k, [...v]])) } }
  restore (b: ReceiverBackup): void { this.#held = new Map(b.held); this.#named = new Map([...b.named].map(([k, v]) => [k, [...v]])) }
}
