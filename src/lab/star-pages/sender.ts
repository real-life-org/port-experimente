// A star in pages (src/lab/star-pages/PAGES.md, DEVICES.md): one device of the sender.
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
/** `place`: for tests, where an anchor lies instead of by the key (MAX_BITS bits); `others`: how many other devices
 *  the person has; `name`: of this device in the bench, never on the wire */
export interface SenderOptions { place?: (anchor: string) => string, others?: number, name?: string }
interface Leaf { heads: string[], extra: string[], at: string | null }
interface Issued { page: string, anchors: string[], over: string[] }
/** `asked`: versions the receiver holds that this device does not know, while the person has other devices: the page
 *  of each and which devices have looked since (bench names, never on the wire) */
interface PairState { pair: Pair, own: Own, placeKey: Uint8Array, leaves: Map<string, Leaf>, issued: Map<string, Issued>, again: boolean, asked: Map<string, { page: string, seen: string[] }> }
export interface Outgoing { id: string, page: string, envelope: Envelope }
export interface DeviceBackup { view: [string, number][], pairs: [string, { leaves: [string, Leaf][], issued: [string, Issued][], asked: [string, { page: string, seen: string[] }][] }][] }

const uniq = (xs: readonly string[]): string[] => [...new Set(xs)].sort()
const copyLeaf = (l: Leaf): Leaf => ({ heads: [...l.heads], extra: [...l.extra], at: l.at })

export class Device {
  /** per anchor how often it was admitted or removed: odd, it is a contact. Two devices that meet keep the higher. */
  #view = new Map<string, number>()
  readonly #pairs = new Map<string, PairState>()
  readonly #seed: Uint8Array
  readonly #wrong: SenderWrong
  readonly #place: ((anchor: string) => string) | undefined
  /** how many other devices the device believes the person has. With any, a version it does not know may be theirs. */
  others: number
  readonly name: string
  constructor (seed: Uint8Array, wrong: SenderWrong = {}, options: SenderOptions = {}) { this.#seed = new Uint8Array(seed); this.#wrong = wrong; this.#place = options.place; this.others = options.others ?? 0; this.name = options.name ?? 'd0' }

  addPair (pair: Pair): void {
    const own = ownOf(this.#seed, pair), names = Array.from({ length: 1 << START_BITS }, (_, i) => i.toString(2).padStart(START_BITS, '0'))
    this.#pairs.set(pair.recipient, {
      pair: { ...pair, shared: new Uint8Array(pair.shared) }, own, placeKey: this.#wrong.onePlaceKey ? placeKeyOf(this.#seed) : placeKeyOf(own),
      leaves: new Map(names.map((n) => [n, { heads: [], extra: [], at: null }])), issued: new Map(), again: false, asked: new Map(),
    })
  }
  #of (recipient: string): PairState { const p = this.#pairs.get(recipient); if (!p) throw new Error('star-pages: no such pair'); return p }
  admit (anchor: string): void { const n = this.#view.get(anchor) ?? 0; if (n % 2 === 0) this.#view.set(anchor, n + 1) }
  remove (anchor: string): void { const n = this.#view.get(anchor) ?? 0; if (n % 2 === 1) this.#view.set(anchor, n + 1) }
  view (recipient?: string): string[] { return [...this.#view].filter(([a, n]) => n % 2 === 1 && a !== recipient).map(([a]) => a).sort() }
  /** the versions the device was told of, does not know and waits to hear of from the person's other devices */
  notes (recipient: string): string[] { return [...this.#of(recipient).asked.keys()].sort() }
  pages (recipient: string): string[] { return [...this.#of(recipient).leaves.keys()].sort() }
  /** the page an anchor lies on for this pair, and where it would lie at a given depth */
  pageOf (recipient: string, anchor: string, bits?: number): string {
    const p = this.#of(recipient), place = this.#place?.(anchor) ?? placeOf(p.placeKey, anchor)
    return bits === undefined ? [...p.leaves.keys()].find((n) => place.startsWith(n))! : place.slice(0, bits)
  }
  /** has the device issued this version, or one that replaces it? */
  #knows (p: PairState, id: string): boolean { if (p.issued.has(id)) return true; for (const i of p.issued.values()) if (i.over.includes(id)) return true; return false }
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
      const v = await buildVersion(p.pair, p.own, page, anchors, over, this.#wrong)   // (no name of this device goes in)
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
   *  beside, if the device is the only one: it has forgotten it. With other devices it may be theirs: the device
   *  notes it and waits until it has met them (`meet`). Returns whether it changed what the device issues next. */
  hears (recipient: string, report: Report): boolean {
    const p = this.#of(recipient), said = new Set([report.to, ...report.beside.map((b) => b.id)])
    let changed = false
    for (const [page, l] of p.leaves) {
      const below = this.#below(p, l.heads), mine = l.heads.some((h) => said.has(h))
      const above = (q: string): boolean => q.length < page.length && page.startsWith(q)
      const stale = this.#wrong.noRepair ? [] : report.beside.filter((b) => below.has(b.id) && !l.extra.includes(b.id) && (mine || above(b.page))).map((b) => b.id)
      const strange = mine ? report.beside.filter((b) => overlap(b.page, page) && !this.#knows(p, b.id) && !l.heads.includes(b.id)) : []
      if (this.others > 0) for (const b of strange) if (!p.asked.has(b.id)) p.asked.set(b.id, { page: b.page, seen: [this.name] })
      const unknown = this.others > 0 ? [] : strange.map((b) => b.id)
      if (stale.length + unknown.length === 0) continue
      p.leaves.set(page, { heads: uniq([...l.heads, ...unknown]), extra: uniq([...l.extra, ...stale]), at: null })
      changed = true
    }
    return changed
  }
  /** This device learns what another device of the person knows (in the target design: it reads the other's entries
   *  in the log). One direction only: the other learns nothing by it. Everything is a set of facts that grows: the
   *  list by the higher count per anchor; what was issued; the pages as the finer of the two; a page stands at what
   *  either stood at, without what one of these versions replaced; what either was told to name again. */
  learn (from: Device): void {
    for (const [a, n] of from.#view) if (n > (this.#view.get(a) ?? 0)) this.#view.set(a, n)
    for (const [r, mine] of this.#pairs) {
      const theirs = from.#pairs.get(r)
      if (!theirs) continue
      const issued = new Map([...mine.issued, ...theirs.issued]), both = [...mine.leaves, ...theirs.leaves]
      const names = uniq(both.map(([n]) => n)).filter((n, _, all) => !all.some((m) => m.length > n.length && m.startsWith(n)))
      const leaves = new Map<string, Leaf>()
      for (const page of names) {
        const src = both.filter(([n]) => page.startsWith(n)).map(([, l]) => l), all = uniq(src.flatMap((l) => l.heads))
        const below = new Set<string>(), todo = [...all]
        while (todo.length) for (const o of issued.get(todo.pop()!)?.over ?? []) if (!below.has(o)) { below.add(o); todo.push(o) }
        const heads = all.filter((h) => !below.has(h)), extra = uniq(src.flatMap((l) => l.extra))
        leaves.set(page, { heads, extra, at: heads.length === 1 && extra.length === 0 && issued.get(heads[0]!)?.page === page ? heads[0]! : null })
      }
      // a version the receiver holds that a device does not know: each device that reads the note and does not know
      // the version either says so. Once every device the person has has said so, all have forgotten it (it was
      // issued by a device that was restored before another learned of it), and the pages it lies on replace it
      const asked = new Map<string, { page: string, seen: string[] }>()
      for (const [id, a] of [...mine.asked, ...theirs.asked]) {
        if (issued.has(id) || [...issued.values()].some((i) => i.over.includes(id))) continue
        const seen = uniq([...(asked.get(id)?.seen ?? []), ...a.seen, this.name])
        if (seen.length <= this.others) { asked.set(id, { page: a.page, seen }); continue }
        asked.delete(id)
        for (const [page, l] of leaves) if (overlap(page, a.page) && !l.heads.includes(id)) leaves.set(page, { heads: uniq([...l.heads, id]), extra: l.extra, at: null })
      }
      mine.leaves = leaves; mine.issued = issued; mine.again = mine.again || theirs.again; mine.asked = asked
    }
  }
  /** two devices have learned from each other until both know the same */
  static meet (x: Device, y: Device): void { x.learn(y); y.learn(x); x.learn(y) }
  backup (): DeviceBackup {
    return { view: [...this.#view], pairs: [...this.#pairs].map(([r, p]) => [r, { leaves: [...p.leaves].map(([n, l]) => [n, copyLeaf(l)]), issued: [...p.issued].map(([id, i]) => [id, { page: i.page, anchors: [...i.anchors], over: [...i.over] }]), asked: [...p.asked].map(([id, a]) => [id, { page: a.page, seen: [...a.seen] }]) }]) }
  }
  /** back to a backup; what the device stands at then goes out once more with the next `issue` */
  restore (b: DeviceBackup): void {
    this.#view = new Map(b.view)
    for (const [r, s] of b.pairs) {
      const p = this.#of(r)
      p.leaves = new Map(s.leaves.map(([n, l]) => [n, copyLeaf(l)])); p.issued = new Map(s.issued.map(([id, i]) => [id, { page: i.page, anchors: [...i.anchors], over: [...i.over] }])); p.again = !this.#wrong.quietAfterRestore
      p.asked = new Map(s.asked.map(([id, a]) => [id, { page: a.page, seen: [...a.seen] }]))
    }
  }
}
