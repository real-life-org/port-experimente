// A star in pages (src/lab/star-pages/PAGES.md): one device of the sender.
// Per pair it keeps the pages it has (a page that ran over is split and never joined again), per page the versions it
// stands at, and of every version it issued the page, the anchors and what it replaced. A version is issued when the
// page looks different from the version the device issued last, not from the one acknowledged last.
import type { Envelope } from 'rltp-recognition'
import { MAX_BITS, OVER_PLACES, SLOTS, START_BITS, buildVersion, overlap, ownOf, placeKeyOf, placeOf, sealVersion, type FormWrong, type Own, type Pair } from './form'
import type { Report } from './receiver'

/** falsified rules: `namesNothing` a version replaces nothing; `noRepair` a version the receiver still holds is not
 *  named again; `quietAfterRestore` a restored device does not send again what it stands at; `onePlaceKey` every pair
 *  places by the same key */
export interface SenderWrong extends FormWrong { namesNothing?: boolean, noRepair?: boolean, quietAfterRestore?: boolean, onePlaceKey?: boolean }
/** `place`: for tests, where an anchor lies instead of by the key (MAX_BITS bits) */
export interface SenderOptions { place?: (anchor: string) => string }
interface Leaf { heads: string[], extra: string[], at: string | null }
interface Issued { page: string, anchors: string[], over: string[] }
interface PairState { pair: Pair, own: Own, placeKey: Uint8Array, leaves: Map<string, Leaf>, issued: Map<string, Issued>, again: boolean }
export interface Outgoing { id: string, page: string, envelope: Envelope }
export interface DeviceBackup { view: string[], pairs: [string, { leaves: [string, Leaf][], issued: [string, Issued][] }][] }

const uniq = (xs: readonly string[]): string[] => [...new Set(xs)].sort()
const copyLeaf = (l: Leaf): Leaf => ({ heads: [...l.heads], extra: [...l.extra], at: l.at })

export class Device {
  #view = new Set<string>()
  readonly #pairs = new Map<string, PairState>()
  readonly #seed: Uint8Array
  readonly #wrong: SenderWrong
  readonly #place: ((anchor: string) => string) | undefined
  constructor (seed: Uint8Array, wrong: SenderWrong = {}, options: SenderOptions = {}) { this.#seed = new Uint8Array(seed); this.#wrong = wrong; this.#place = options.place }

  addPair (pair: Pair): void {
    const own = ownOf(this.#seed, pair), names = Array.from({ length: 1 << START_BITS }, (_, i) => i.toString(2).padStart(START_BITS, '0'))
    this.#pairs.set(pair.recipient, {
      pair: { ...pair, shared: new Uint8Array(pair.shared) }, own, placeKey: this.#wrong.onePlaceKey ? placeKeyOf(this.#seed) : placeKeyOf(own),
      leaves: new Map(names.map((n) => [n, { heads: [], extra: [], at: null }])), issued: new Map(), again: false,
    })
  }
  #of (recipient: string): PairState { const p = this.#pairs.get(recipient); if (!p) throw new Error('star-pages: no such pair'); return p }
  admit (anchor: string): void { this.#view.add(anchor) }
  remove (anchor: string): void { this.#view.delete(anchor) }
  view (recipient?: string): string[] { return [...this.#view].filter((a) => a !== recipient).sort() }
  pages (recipient: string): string[] { return [...this.#of(recipient).leaves.keys()].sort() }
  /** the page an anchor lies on for this pair, and where it would lie at a given depth */
  pageOf (recipient: string, anchor: string, bits?: number): string {
    const p = this.#of(recipient), place = this.#place?.(anchor) ?? placeOf(p.placeKey, anchor)
    return bits === undefined ? [...p.leaves.keys()].find((n) => place.startsWith(n))! : place.slice(0, bits)
  }
  /** everything a version of this page stands on, from what the device issued */
  #below (p: PairState, heads: readonly string[]): Set<string> {
    const seen = new Set<string>(), todo = [...heads]
    while (todo.length) for (const o of p.issued.get(todo.pop()!)?.over ?? []) if (!seen.has(o)) { seen.add(o); todo.push(o) }
    return seen
  }
  /** What is due for one pair: every page that looks different from the version issued last, the two halves of a
   *  page that ran over, and after a restore once more what the device stands at. The device's state changes only
   *  when all of it is built. */
  async issue (recipient: string): Promise<Outgoing[]> {
    const p = this.#of(recipient), leaves = new Map([...p.leaves].map(([n, l]) => [n, copyLeaf(l)])), issued = new Map(p.issued), out: Outgoing[] = []
    const places = this.view(recipient).map((a) => [a, this.#place?.(a) ?? placeOf(p.placeKey, a)] as const)
    const on = (page: string): string[] => places.filter(([, place]) => place.startsWith(page)).map(([a]) => a).sort()
    for (let full; (full = [...leaves.keys()].find((n) => on(n).length > SLOTS)) !== undefined;) {
      const l = leaves.get(full)!
      // named limit: more contacts on one place of MAX_BITS bits than a page holds. Nothing is sent and nothing changes
      if (full.length >= MAX_BITS) throw new Error('star-pages: more contacts on one place than a page holds')
      leaves.delete(full)
      for (const half of [full + '0', full + '1']) leaves.set(half, { heads: [...l.heads], extra: [...l.extra], at: null })
    }
    const send = async (page: string, anchors: string[], over: string[]): Promise<string> => {
      const v = await buildVersion(p.pair, p.own, page, anchors, over, this.#wrong)
      issued.set(v.id, { page, anchors, over })
      out.push({ id: v.id, page, envelope: await sealVersion(p.pair, v) })
      return v.id
    }
    for (const page of [...leaves.keys()].sort()) {
      const l = leaves.get(page)!, anchors = on(page), last = l.at === null ? undefined : issued.get(l.at)
      if (last && last.anchors.join() === anchors.join()) {
        if (p.again) await send(page, last.anchors, last.over)
        continue
      }
      let over = this.#wrong.namesNothing ? [] : uniq([...l.heads, ...l.extra])
      // more to name than a version has places for: a version follows that replaces the one before and the rest
      // (the same state gives the same version: the one issued here may be among those still to name)
      while (over.length > OVER_PLACES) over = uniq([await send(page, anchors, over.slice(0, OVER_PLACES)), ...over.slice(OVER_PLACES)])
      const id = await send(page, anchors, over)
      leaves.set(page, { heads: [id], extra: [], at: id })
    }
    p.leaves = leaves; p.issued = issued; p.again = false
    return out
  }
  /** The receiver says what it holds on a page. A version in it that the device knows as replaced is named again by
   *  the next version of a page, if the report names what that page stands at (a late answer to an old copy does not,
   *  and changes nothing) or if the version is one of a page above it: a page from before a split, which every page
   *  below it has to name. A version the device does not know is replaced by the next version of the page it stands
   *  beside: the device is the only one and has forgotten it. Returns whether it changed what the device issues next. */
  hears (recipient: string, report: Report): boolean {
    const p = this.#of(recipient), said = new Set([report.to, ...report.beside.map((b) => b.id)])
    let changed = false
    for (const [page, l] of p.leaves) {
      const below = this.#below(p, l.heads), mine = l.heads.some((h) => said.has(h))
      const above = (q: string): boolean => q.length < page.length && page.startsWith(q)
      const stale = this.#wrong.noRepair ? [] : report.beside.filter((b) => below.has(b.id) && !l.extra.includes(b.id) && (mine || above(b.page))).map((b) => b.id)
      const unknown = mine ? report.beside.filter((b) => overlap(b.page, page) && !p.issued.has(b.id) && !l.heads.includes(b.id)).map((b) => b.id) : []
      if (stale.length + unknown.length === 0) continue
      p.leaves.set(page, { heads: uniq([...l.heads, ...unknown]), extra: uniq([...l.extra, ...stale]), at: null })
      changed = true
    }
    return changed
  }
  backup (): DeviceBackup {
    return { view: [...this.#view], pairs: [...this.#pairs].map(([r, p]) => [r, { leaves: [...p.leaves].map(([n, l]) => [n, copyLeaf(l)]), issued: [...p.issued].map(([id, i]) => [id, { page: i.page, anchors: [...i.anchors], over: [...i.over] }]) }]) }
  }
  /** back to a backup; what the device stands at then goes out once more with the next `issue` */
  restore (b: DeviceBackup): void {
    this.#view = new Set(b.view)
    for (const [r, s] of b.pairs) {
      const p = this.#of(r)
      p.leaves = new Map(s.leaves.map(([n, l]) => [n, copyLeaf(l)])); p.issued = new Map(s.issued.map(([id, i]) => [id, { page: i.page, anchors: [...i.anchors], over: [...i.over] }])); p.again = !this.#wrong.quietAfterRestore
    }
  }
}
