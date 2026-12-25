// A person's own store at a blind holder: her directory, her logs and the texts of her conversations, sealed, at a
// place only she can name. What a new phone finds there when every device is gone and she has nothing but her
// secret of recovery. Contract and results: RECOVERY.md. The person and her logs: ../log-many.
import { copy, replica, take, takeContent, type Entry as LogEntry, type Replica } from '../log-foundation/graph'
import { directoryOf, listedAt, type Log, type Person } from '../log-many/many'
import { recover, type Recovery } from '../log-many/recover'
import { PADDED, seal, unseal } from './group'
import { hash, key, writeInput, type Answer, type Holder } from './holder'

/** the most characters of items in one entry at the holder; an item larger than that goes alone */
export const CHUNK = 60_000

export interface StoreRules {
  /** after a removal the store goes on at a new place */
  readonly move: boolean
  /** the old place says, sealed to the secret of recovery, where the new one is */
  readonly pointer: boolean
  /** who removes writes all there is at the new place, instead of leaving the old part where it is */
  readonly carry: boolean
  /** and first reads the old place: what another device had saved and this one does not have goes over too */
  readonly readFirst: boolean
  /** a log is written before the directory entry that lists it */
  readonly logFirst: boolean
  /** what the entries of a log name as their contents (the original of a document, the text of a message) is
   *  saved with them */
  readonly contents: boolean
  /** and before the entries that name them */
  readonly contentFirst: boolean
}
export const STORE_RULES: StoreRules = { move: true, pointer: true, carry: true, readFirst: true, logFirst: true, contents: true, contentFirst: true }

interface Epoch { readonly secret: string; readonly place: string; readonly shares: readonly string[] }
/** A message is told by its id, not by what it says: "ok" said twice is two messages. `n`: its place among them. */
export interface Text { readonly id: string; readonly n: number; readonly text: string }
export type Item =
  | { readonly t: 'dir'; readonly entry: LogEntry }
  | { readonly t: 'log'; readonly entry: LogEntry }
  | { readonly t: 'text'; readonly log: string; readonly said: Text }
  /** a content an entry of a log names: `name` is what the entry calls it (the hash of the text) */
  | { readonly t: 'content'; readonly log: string; readonly name: string; readonly text: string }
  | { readonly t: 'pointer'; readonly box: string }

/** The first place comes from the secret of recovery. The devices are handed the place and its key, not the secret. */
const firstSecret = (recovery: string): string => hash('store', recovery)
/** Stands in for a key pair: the devices seal to it, only the secret of recovery opens it. */
const boxOf = (recovery: string): string => hash('recovery box', recovery)
const epochFrom = (secret: string): Epoch => ({ secret, place: hash('place', secret), shares: Array.from({ length: PADDED }, (_, i) => hash('share', secret, String(i))) })

export class Store {
  readonly rules: StoreRules
  readonly epochs: Epoch[] = []
  /** the devices, by the share they write with; a device keeps its number */
  readonly #slots = new Map<string, number>()
  readonly #box: string
  /** what each holder has at the current place */
  readonly #kept = new Map<Holder, Set<string>>()
  readonly texts = new Map<string, Text[]>()
  #n = 0
  constructor (readonly p: Person, readonly holders: readonly Holder[], recovery: string, rules: Partial<StoreRules> = {}) {
    this.rules = { ...STORE_RULES, ...rules }
    this.#box = boxOf(recovery)
    p.devices.forEach(d => this.#slot(d))
    this.#open(epochFrom(firstSecret(recovery)))
  }

  say (log: string, text: string): void {
    const before = this.texts.get(log) ?? []
    this.texts.set(log, [...before, { id: hash('message', log, String(before.length)), n: before.length, text }])
  }

  #slot (device: string): number {
    const at = this.#slots.get(device) ?? this.#slots.size
    if (at >= PADDED) throw new Error('no share left at the place for this device')
    this.#slots.set(device, at)
    return at
  }
  #open (e: Epoch): void {
    const ticket = hash('ticket', e.secret)
    for (const h of this.holders) {
      h.issue(ticket)
      h.open(e.place, { kind: 'fixed', keys: e.shares.map(s => key(s).pub).sort() }, ticket)
      this.#kept.set(h, new Set())
    }
    this.epochs.push(e)
  }

  /** One sealed entry. The cap comes from the device's own seed: only who wrote an entry can delete it. */
  put (device: string, items: readonly Item[], h: Holder, at = this.epochs.at(-1)!): { id: string; answer: Answer } {
    const sealed = seal(at.secret, items)
    const id = hash('entry', sealed)
    const by = key(at.shares[this.#slot(device)]!)
    return { id, answer: h.write(at.place, { id, sealed, cap: hash('cap', this.capOf(device, id)) }, { pub: by.pub, sig: by.sign(writeInput(at.place, id)) }) }
  }
  capOf (device: string, id: string): string { return hash('cap-of', device, id) }

  /** All a device has. */
  items (device: string): Array<{ id: string; item: Item }> {
    const listed = listedAt(this.p, device)
    const dir = inOrder(this.p.dir[device]!).map(entry => ({ id: entry.id, item: { t: 'dir', entry } as Item }))
    const logs = this.p.logs.filter(l => listed.has(l.id) && l.at[device] !== undefined).flatMap(l => [
      ...inOrder(l.at[device]!).map(entry => ({ id: entry.id, item: { t: 'log', entry } as Item })),
      ...(this.texts.get(l.id) ?? []).map(said => ({ id: said.id, item: { t: 'text', log: l.id, said } as Item })),
      ...(this.rules.contents ? Object.entries(l.at[device]!.contents) : []).map(([name, text]) => { const item: Item = { t: 'content', log: l.id, name, text }; return { id: idOf(item), item } })
    ])
    return [...logs, ...dir]
  }

  /** A device writes what the holders do not have yet. `size` for a run in which every item goes alone. */
  save (device: string, holders: readonly Holder[] = this.holders, size = CHUNK, more: readonly Item[] = []): void {
    const all = this.#ordered([...this.items(device), ...more.flatMap(item => item.t === 'pointer' ? [] : [{ id: idOf(item), item }])])
    for (const h of holders) {
      const kept = this.#kept.get(h)!
      let batch: typeof all = []
      let length = 0
      const flush = (): boolean => {
        if (batch.length === 0) return true
        const stored = this.put(device, batch.map(b => b.item), h).answer === 'stored'
        if (stored) for (const b of batch) kept.add(b.id)
        batch = []; length = 0
        return stored
      }
      // (what the holder refuses ends the saving: nothing later may stand there without what goes before it)
      let going = true
      for (const one of all) {
        if (!going) break
        if (kept.has(one.id)) continue
        const l = JSON.stringify(one.item).length
        if (length + l > size) going = flush()
        batch.push(one); length += l
      }
      if (going) flush()
    }
  }

  #ordered (all: Array<{ id: string; item: Item }>): Array<{ id: string; item: Item }> {
    const once = [...new Map(all.map(a => [a.id, a])).values()]
    // (contents stand before every entry, the device's own and what it carries over from the old place alike: no
    // entry is at the holder without what it names)
    const [contents, dir, logs] = [once.filter(a => a.item.t === 'content'), once.filter(a => a.item.t === 'dir'), once.filter(a => a.item.t !== 'dir' && a.item.t !== 'content')]
    const entries = this.rules.logFirst ? [...logs, ...dir] : [...dir, ...logs]
    return this.rules.contentFirst ? [...contents, ...entries] : [...entries, ...contents]
  }

  /** After a removal: a new place whose keys the removed device does not have, and the way to it left at the old one. */
  moveOn (device: string): void {
    if (!this.rules.move) { this.save(device); return }
    const old = this.epochs.at(-1)!
    const had = new Map([...this.#kept].map(([h, s]) => [h, new Set(s)]))
    const next = epochFrom(hash('next', old.secret, device, String(++this.#n), 'made at random'))
    const lay = this.rules.readFirst ? this.holders.flatMap(h => itemsAt(h, old)) : []
    this.#open(next)
    if (!this.rules.carry) for (const h of this.holders) this.#kept.set(h, had.get(h)!)
    this.save(device, this.holders, CHUNK, this.rules.carry ? lay : [])
    if (this.rules.pointer) for (const h of this.holders) this.put(device, [{ t: 'pointer', box: seal(this.#box, next.secret) }], h, old)
  }

  /** Hostile: a device that was removed points the new phone to a place of its own. */
  misleads (device: string, at: Epoch): void {
    for (const h of this.holders) this.put(device, [{ t: 'pointer', box: seal(this.#box, hash('elsewhere', device)) }], h, at)
  }
}

const idOf = (i: Exclude<Item, { t: 'pointer' }>): string => i.t === 'text' ? i.said.id : i.t === 'content' ? hash('content', i.log, i.name) : i.entry.id
const itemsAt = (h: Holder, at: { readonly secret: string; readonly place: string }): Item[] => (h.read(at.place)?.entries ?? []).flatMap(e => (unseal(at.secret, e.sealed) ?? []) as Item[])
const inOrder = (r: Replica): LogEntry[] => Object.values(r.accepted)

export interface Found { dir: Replica | undefined; logs: Map<string, Replica>; texts: Map<string, Text[]>; places: number; read: number; waiting: number
  /** contents the found entries of the logs name and the phone did not find: what the phone can tell by itself */
  withoutContent: number }

/** A new phone, with nothing but the secret of recovery, reads every place it is led to. `onlyFirst`: it follows
 *  the first pointer it meets and no other (wrong on purpose). */
export function fetchAll (recovery: string, holders: readonly Holder[], onlyFirst = false): Found {
  const todo = [firstSecret(recovery)]
  const been = new Set<string>()
  const items = new Map<string, Item>()
  let read = 0
  for (let secret = todo.shift(); secret !== undefined; secret = todo.shift()) {
    if (been.has(secret)) continue
    been.add(secret)
    let led = false
    for (const h of holders) {
      for (const entry of h.read(hash('place', secret))?.entries ?? []) {
        read += entry.sealed.length / 2
        for (const item of (unseal(secret, entry.sealed) ?? []) as Item[]) {
          if (item.t !== 'pointer') { items.set(idOf(item), item); continue }
          const next = unseal(boxOf(recovery), item.box)
          if (typeof next !== 'string' || (onlyFirst && led)) continue
          led = true
          todo.push(next)
        }
      }
    }
  }
  const out: Found = { dir: undefined, logs: new Map(), texts: new Map(), places: been.size, read, waiting: 0, withoutContent: 0 }
  const entries = [...items.values()]
  for (const i of entries) {
    if (i.t === 'dir' && i.entry.prev.length === 0) out.dir ??= replica(i.entry)
    if (i.t === 'log' && i.entry.prev.length === 0) out.logs.set(i.entry.log, replica(i.entry))
  }
  for (const i of entries) {
    if (i.t === 'dir' && i.entry.prev.length > 0 && out.dir !== undefined) take(out.dir, i.entry)
    if (i.t === 'log' && i.entry.prev.length > 0) { const r = out.logs.get(i.entry.log); if (r !== undefined) take(r, i.entry) }
    if (i.t === 'text') out.texts.set(i.log, [...(out.texts.get(i.log) ?? []), i.said].sort((a, b) => a.n - b.n))
  }
  // (a content is taken only into a log that was found, and only if it is what its name says)
  for (const i of entries) if (i.t === 'content') { const r = out.logs.get(i.log); if (r !== undefined) takeContent(r, i.name, i.text) }
  out.withoutContent = [...out.logs.values()].reduce((n, r) => n + new Set(Object.values(r.accepted).flatMap(e => e.content).filter(name => !Object.hasOwn(r.contents, name))).size, 0)
  out.waiting = [out.dir, ...out.logs.values()].reduce((n, r) => n + (r === undefined ? 0 : Object.keys(r.held).length), 0)
  return out
}

/** All there is of a person, told from the person and not from the store: every entry of the directory of `device`,
 *  every log with every entry written there, every content those entries name (whichever device has it), every
 *  message. The directory of the bench has no contents.
 *  What of it the phone did not find. */
export function lacks (p: Person, store: Store, device: string, found: Found): string[] {
  const missing: string[] = []
  for (const id of Object.keys(p.dir[device]!.accepted)) if (found.dir?.accepted[id] === undefined) missing.push(`directory ${id}`)
  for (const l of p.logs) {
    const r = found.logs.get(l.id)
    for (const id of [l.id, ...l.sent.map(e => e.id)]) if (r?.accepted[id] === undefined) missing.push(`log ${id}`)
    for (const name of new Set(l.sent.flatMap(e => e.content))) if (r === undefined || !Object.hasOwn(r.contents, name)) missing.push(`content ${name} of ${l.id}`)
    const said = (store.texts.get(l.id) ?? []).map(t => t.text)
    if (JSON.stringify(said) !== JSON.stringify((found.texts.get(l.id) ?? []).map(t => t.text))) missing.push(`texts of ${l.id}`)
  }
  return missing
}

/** The phone hears the other side of a log before it writes there, and takes from it what the store did not have. */
export function hear (p: Person, found: Found, i: number): void {
  const r = found.logs.get(p.logs[i]!.id)
  if (r !== undefined) for (const e of p.logs[i]!.sent) take(r, e)
}

/** what stands in a log that was written since `had` */
const rest = (l: Log, had: number): LogEntry[] => l.sent.slice(had)

/** The new phone goes on from what it found and from nothing else: `recover` (../log-many) takes a log from all
 *  that was ever written there, so for this step a log is given only what the phone found. Every device the found
 *  directory has as standing counts as lost. A log the directory lists and the phone did not find is missing:
 *  `recover` would begin it anew from the genesis the bench keeps for the other side, so it is hidden from it. What
 *  is written goes to the other side as ever. */
export function goOn (p: Person, found: Found, device: string): Recovery {
  if (found.dir === undefined) throw new Error('nothing was found to go on from')
  const all = p.logs.map(l => l.sent)
  const given = p.logs.map(l => inOrder(found.logs.get(l.id) ?? { log: l.id, accepted: {}, held: {}, contents: {} }).filter(e => e.prev.length > 0))
  const ids = p.logs.map(l => l.id)
  p.logs.forEach((l, i) => {
    l.sent = [...given[i]!]
    const r = found.logs.get(l.id)
    if (r === undefined) l.id = `not found: ${l.id}`
    else l.at[device] = copy(r)
  })
  try {
    return recover(p, { device, lost: standing(found.dir), directory: found.dir })
  } finally {
    p.logs.forEach((l, i) => { l.id = ids[i]!; l.sent = [...all[i]!, ...rest(l, given[i]!.length)] })
  }
}
function standing (dir: Replica): string[] {
  return Object.entries(directoryOf(dir).devices).filter(([, v]) => !v.removed).map(([d]) => d).sort()
}
