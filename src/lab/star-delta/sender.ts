// A star as base and supplement (src/lab/star-delta/COMPARE.md): one device of the sender.
// Per pair it keeps the versions it stands at and of every version it issued the anchors, the base and what it
// replaced. A version is issued when the list differs from the version the device issued last: a supplement on the
// base its versions rest on where the difference fits, else a new base. The list itself and what two devices learn
// from each other are those of star-pages/sender.ts, with one page instead of many.
import type { Envelope } from 'rltp-recognition'
import { ownOf, type Own, type Pair } from '../star-pages/form'
import { OVER_PLACES, buildBase, buildSupplement, sealVersion, type FormWrong, type Version } from './form'
import type { Report } from './receiver'

/** falsified rules: `namesNothing` a version replaces nothing; `namesHeadsOnly` it names only what the device stands
 *  at, not the versions below; `noRepair` a version the receiver still holds is not
 *  named again; `noBaseAgain` a base the receiver misses is not sent again; `quietAfterRestore` a restored device
 *  does not send again what it stands at */
export interface SenderWrong extends FormWrong { namesNothing?: boolean, namesHeadsOnly?: boolean, noRepair?: boolean, noBaseAgain?: boolean, quietAfterRestore?: boolean }
export interface SenderOptions { others?: number, name?: string }
/** `prev`: what the device stood at when it issued the version (the versions directly below it) */
interface Issued { anchors: string[], over: string[], base: string | null, prev: string[] }
interface PairState { pair: Pair, own: Own, heads: string[], extra: string[], at: string | null, issued: Map<string, Issued>, again: boolean, missed: string[], asked: Map<string, string[]> }
export interface Outgoing { id: string, kind: 'base' | 'supplement', envelope: Envelope }
export interface DeviceBackup { view: [string, number][], pairs: [string, { heads: string[], extra: string[], at: string | null, issued: [string, Issued][], asked: [string, string[]][] }][] }

const uniq = (xs: readonly string[]): string[] => [...new Set(xs)].sort()
const copyIssued = (m: Map<string, Issued>): Map<string, Issued> => new Map([...m].map(([id, i]) => [id, { anchors: [...i.anchors], over: [...i.over], base: i.base, prev: [...i.prev] }]))

export class Device {
  /** per anchor how often it was admitted or removed: odd, it is a contact. Two devices that meet keep the higher. */
  #view = new Map<string, number>()
  readonly #pairs = new Map<string, PairState>()
  readonly #seed: Uint8Array
  readonly #wrong: SenderWrong
  others: number
  readonly name: string
  /** an `issue` is under way: the bench hands a device one thing at a time, and the device refuses a second */
  #busy = false
  #idle (): void { if (this.#busy) throw new Error('star-delta: the device is issuing; one thing at a time') }
  constructor (seed: Uint8Array, wrong: SenderWrong = {}, options: SenderOptions = {}) { this.#seed = new Uint8Array(seed); this.#wrong = wrong; this.others = options.others ?? 0; this.name = options.name ?? 'd0' }

  addPair (pair: Pair): void {
    this.#pairs.set(pair.recipient, { pair: { ...pair, shared: new Uint8Array(pair.shared) }, own: ownOf(this.#seed, pair), heads: [], extra: [], at: null, issued: new Map(), again: false, missed: [], asked: new Map() })
  }
  #of (recipient: string): PairState { const p = this.#pairs.get(recipient); if (!p) throw new Error('star-delta: no such pair'); return p }
  admit (anchor: string): void { const n = this.#view.get(anchor) ?? 0; if (n % 2 === 0) this.#view.set(anchor, n + 1) }
  remove (anchor: string): void { const n = this.#view.get(anchor) ?? 0; if (n % 2 === 1) this.#view.set(anchor, n + 1) }
  view (recipient?: string): string[] { return [...this.#view].filter(([a, n]) => n % 2 === 1 && a !== recipient).map(([a]) => a).sort() }
  notes (recipient: string): string[] { return [...this.#of(recipient).asked.keys()].sort() }
  #knows (issued: Map<string, Issued>, id: string): boolean { if (issued.has(id)) return true; for (const i of issued.values()) if (i.over.includes(id) || i.base === id) return true; return false }
  /** everything these versions stand on: what they replaced and the bases they rest on */
  static #below (issued: Map<string, Issued>, heads: readonly string[]): Set<string> {
    const seen = new Set<string>(), todo = [...heads]
    while (todo.length) { const i = issued.get(todo.pop()!); for (const o of [...(i?.over ?? []), ...(i?.base ? [i.base] : [])]) if (!seen.has(o)) { seen.add(o); todo.push(o) } }
    return seen
  }
  async #build (p: PairState, i: Issued): Promise<Version> {
    if (i.base === null) return buildBase(p.pair, p.own, i.anchors, i.over)
    const b = p.issued.get(i.base)!, v = await buildSupplement(p.pair, p.own, { id: i.base, anchors: b.anchors, over: b.over }, i.anchors, i.over, this.#wrong)
    if (v === null) throw new Error('star-delta: a supplement issued once does not fit any more')
    return v
  }
  /** What is due for one pair. The device's state changes only when all of it is built. */
  async issue (recipient: string): Promise<Outgoing[]> {
    this.#idle(); this.#busy = true
    try { return await this.#issue(recipient) } finally { this.#busy = false }
  }
  async #issue (recipient: string): Promise<Outgoing[]> {
    const p = this.#of(recipient), issued = copyIssued(p.issued), out: Outgoing[] = [], anchors = this.view(recipient)
    const again = async (id: string): Promise<void> => { const i = issued.get(id); if (i && !out.some((o) => o.id === id)) out.push({ id, kind: i.base === null ? 'base' : 'supplement', envelope: await sealVersion(p.pair, await this.#build({ ...p, issued }, i)) }) }
    const send = async (base: string | null, over: string[], prev: string[]): Promise<string> => {
      const i: Issued = { anchors, over, base, prev }, v = await this.#build({ ...p, issued }, i)
      issued.set(v.id, i)
      out.push({ id: v.id, kind: base === null ? 'base' : 'supplement', envelope: await sealVersion(p.pair, v) })
      return v.id
    }
    // a base the receiver misses goes out once more
    if (!this.#wrong.noBaseAgain) for (const b of p.missed) await again(b)
    const last = p.at === null ? undefined : issued.get(p.at)
    if (last && last.anchors.join() === anchors.join()) {
      if (p.again) { if (last.base) await again(last.base); await again(p.at!) }
      p.again = false; p.missed = []
      return out
    }
    // the base the versions the device stands at rest on, if it is one and the difference fits a supplement
    const rests = uniq(p.heads.map((h) => issued.get(h)?.base ?? h)), on = rests.length === 1 && issued.has(rests[0]!) ? rests[0]! : null
    const b = on === null ? undefined : issued.get(on)!
    const fits = b !== undefined && (await buildSupplement(p.pair, p.own, { id: on!, anchors: b.anchors, over: b.over }, anchors, [])) !== null
    const base = fits ? on : null
    // what the version replaces directly. More than a version has places for: a version follows that replaces the
    // one before and the rest
    let direct = this.#wrong.namesNothing ? [] : uniq([...p.heads, ...p.extra]).filter((x) => x !== base)
    while (direct.length > OVER_PLACES) direct = uniq([await send(base, direct.slice(0, OVER_PLACES), direct.slice(0, OVER_PLACES)), ...direct.slice(OVER_PLACES)])
    // places left over name the versions just below, nearest first: a version lost on the way then does not leave
    // the one before it standing, as far as the places reach (a line of versions: three in a row)
    let over = direct
    if (!this.#wrong.namesNothing && !this.#wrong.namesHeadsOnly) {
      for (let level = direct; over.length < OVER_PLACES && level.length > 0;) {
        const next = uniq(level.flatMap((h) => issued.get(h)?.prev ?? [])).filter((x) => issued.has(x) && !over.includes(x) && x !== base)
        over = [...over, ...next.slice(0, OVER_PLACES - over.length)]
        level = next
      }
    }
    const id = await send(base, over, direct)
    p.heads = [id]; p.extra = []; p.at = id; p.issued = issued; p.again = false; p.missed = []
    return out
  }
  /** The receiver says what it holds, or which base it misses. As in star-pages: a version the device knows as
   *  replaced is named again by the next version, if the report names what the device stands at; a version it does
   *  not know is replaced if the device is the only one, else noted until it has met the others. */
  hears (recipient: string, report: Report): boolean {
    this.#idle()
    const p = this.#of(recipient), said = new Set([report.to, ...report.beside])
    let changed = false
    if (report.missing !== undefined && p.issued.has(report.missing) && !p.missed.includes(report.missing)) { p.missed.push(report.missing); changed = true }
    const below = Device.#below(p.issued, p.heads), mine = p.heads.some((h) => said.has(h))
    const stale = this.#wrong.noRepair || !mine ? [] : report.beside.filter((b) => below.has(b) && !p.extra.includes(b))
    const strange = mine ? report.beside.filter((b) => !this.#knows(p.issued, b) && !p.heads.includes(b)) : []
    if (this.others > 0) for (const b of strange) if (!p.asked.has(b)) p.asked.set(b, [this.name])
    const unknown = this.others > 0 ? [] : strange
    if (stale.length + unknown.length === 0) return changed
    p.heads = uniq([...p.heads, ...unknown]); p.extra = uniq([...p.extra, ...stale]); p.at = null
    return true
  }
  /** This device learns what another device of the person knows; one direction only. As in star-pages. */
  learn (from: Device): void {
    this.#idle(); from.#idle()
    for (const [a, n] of from.#view) if (n > (this.#view.get(a) ?? 0)) this.#view.set(a, n)
    for (const [r, mine] of this.#pairs) {
      const theirs = from.#pairs.get(r)
      if (!theirs) continue
      const issued = new Map([...copyIssued(mine.issued), ...copyIssued(theirs.issued)]), all = uniq([...mine.heads, ...theirs.heads])
      const below = Device.#below(issued, all)
      let heads = all.filter((h) => !below.has(h))
      const extra = uniq([...mine.extra, ...theirs.extra])
      const asked = new Map<string, string[]>()
      for (const [id, seen0] of [...mine.asked, ...theirs.asked]) {
        if (this.#knows(issued, id)) continue
        const seen = uniq([...(asked.get(id) ?? []), ...seen0, this.name])
        if (seen.length <= this.others) { asked.set(id, seen); continue }
        asked.delete(id)
        heads = uniq([...heads, id])
      }
      const at = heads.length === 1 && extra.length === 0 && issued.has(heads[0]!) ? heads[0]! : null
      mine.heads = heads; mine.extra = extra; mine.at = at; mine.issued = issued; mine.again = mine.again || theirs.again; mine.missed = uniq([...mine.missed, ...theirs.missed]); mine.asked = asked
    }
  }
  static meet (x: Device, y: Device): void { x.learn(y); y.learn(x); x.learn(y) }
  backup (): DeviceBackup {
    return { view: [...this.#view], pairs: [...this.#pairs].map(([r, p]) => [r, { heads: [...p.heads], extra: [...p.extra], at: p.at, issued: [...copyIssued(p.issued)], asked: [...p.asked].map(([id, s]) => [id, [...s]]) }]) }
  }
  restore (b: DeviceBackup): void {
    this.#idle()
    this.#view = new Map(b.view)
    for (const [r, s] of b.pairs) {
      const p = this.#of(r)
      p.heads = [...s.heads]; p.extra = [...s.extra]; p.at = s.at; p.issued = copyIssued(new Map(s.issued)); p.again = !this.#wrong.quietAfterRestore; p.missed = []
      p.asked = new Map(s.asked.map(([id, x]) => [id, [...x]]))
    }
  }
}
