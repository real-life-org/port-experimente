// The group log over entries written as activities (eintrag.ts): a set of
// checked entries, and the state as a pure function of that set. The rules
// are those of stage 1 of the group log (Access 3, lib access/log.ts as
// read there): an entry counts where its author was a member at its
// position, that is, by the entries it builds on; a Leave defeats every
// admission of the same person that is not after it, and nobody rejoins.
// Added for content: an item is created by a member and changed by any
// member, and for each field the last change in the order of the log holds.
import { check, didOfActor, type Check, type Entry, type Obj } from './eintrag'

export interface Item { id: string, type: string, fields: Record<string, string>, changedBy: Record<string, string> }
export interface State {
  group: string | null
  name: string | null
  members: string[]
  items: Item[]
  /** entries that wait for an entry they build on */
  held: string[]
  /** entries that are well-formed but do not count, with the reason */
  refused: Array<{ id: string, reason: string }>
}
export type AddResult = { ok: true, id: string, known: boolean } | { ok: false, kind: 'invalid' | 'unsupported' | 'other-group', reason: string }

const invitee = (e: Entry): string => e.actor
const inviter = (e: Entry): string => (e.object as Obj).actor as string

export class GroupLog {
  #entries = new Map<string, Entry>()
  #group: string | null = null

  /** Take an entry in: checked on its own, then kept if it is of this log's group. Kept entries are frozen copies. */
  async add (raw: unknown): Promise<AddResult> {
    const c: Check<Entry> = await check(raw)
    if (!c.ok) return c
    const e = c.value
    const group = e.context === undefined ? e.id : e.context as string
    // decided and recorded in one step, after the last await
    if (this.#group !== null && this.#group !== group) return { ok: false, kind: 'other-group', reason: 'the entry is of another group' }
    const known = this.#entries.has(e.id)
    if (!known) { this.#group = group; this.#entries.set(e.id, deepFreeze(e)) }
    return { ok: true, id: e.id, known }
  }

  get entries (): Entry[] { return [...this.#entries.values()] }
  state (): State { return materialize(this.entries, this.#group) }
}

function deepFreeze<T> (x: T): T {
  if (typeof x === 'object' && x !== null) { Object.values(x).forEach(deepFreeze); Object.freeze(x) }
  return x
}

/** The members a set of counting entries gives: the founder and everyone admitted, without those who left. */
function membersOf (entries: Entry[]): Set<string> {
  const m = new Set<string>()
  for (const e of entries) if (e.context === undefined || e.type === 'Accept') m.add(e.context === undefined ? e.actor : invitee(e))
  for (const e of entries) if (e.type === 'Leave') m.delete(e.actor)
  return m
}

/**
 * The state of a set of entries. Pure: the same set gives the same state in
 * whatever order it was collected. An entry is applied only when every entry
 * it builds on is present (else it is held, with everything built on it).
 */
export function materialize (all: Entry[], group: string | null): State {
  const byId = new Map(all.map((e) => [e.id, e]))
  const genesis = group === null ? undefined : byId.get(group)
  const state: State = { group, name: null, members: [], items: [], held: [], refused: [] }
  if (!genesis) { state.held = [...byId.keys()].sort(); return state }
  state.name = (genesis.object as Obj).name as string

  // complete = the genesis and every entry all of whose ancestors are present
  const anc = new Map<string, Set<string> | null>()
  const ancestors = (id: string, path = new Set<string>()): Set<string> | null => {
    if (anc.has(id)) return anc.get(id) as Set<string> | null
    const e = byId.get(id)
    if (!e || path.has(id)) return null
    path.add(id)
    let out: Set<string> | null = new Set<string>()
    for (const p of e.prev) {
      const a = ancestors(p, path)
      if (a === null) { out = null; break }
      out.add(p); for (const x of a) out.add(x)
    }
    path.delete(id)
    // an entry of this group reaches the genesis; one that does not is not of this log
    if (out !== null && id !== genesis.id && !out.has(genesis.id)) out = null
    anc.set(id, out)
    return out
  }
  const complete = all.filter((e) => ancestors(e.id) !== null)
  state.held = all.filter((e) => ancestors(e.id) === null).map((e) => e.id).sort()

  // the order of the log: an entry after everything it builds on; among entries free at the same time, the smaller id first
  const order: Entry[] = []
  const left = new Map(complete.map((e) => [e.id, e]))
  while (left.size > 0) {
    const next = [...left.values()].filter((e) => e.prev.every((p) => !left.has(p))).sort((a, b) => a.id < b.id ? -1 : 1)[0] as Entry
    order.push(next); left.delete(next.id)
  }

  // counting: decided for each entry from the counting entries among its ancestors, in the order above
  const counts = new Map<string, boolean>()
  const items = new Map<string, Item>()
  const createdAt = new Map<string, string>()   // item id -> entry id of its Create
  for (const e of order) {
    const before = [...(anc.get(e.id) as Set<string>)].filter((id) => counts.get(id)).map((id) => byId.get(id) as Entry)
    const members = membersOf(before)
    const left = before.some((x) => x.type === 'Leave' && x.actor === e.actor)
    let reason: string | null = null
    if (e.id === genesis.id) reason = null
    else if (e.type === 'Accept') {
      if (!members.has(inviter(e))) reason = 'the inviter was not a member at this position'
      else if (left) reason = 'whoever left does not rejoin'
    } else if (!members.has(e.actor)) reason = 'the author was not a member at this position'
    else if (e.type === 'Update') {
      const created = createdAt.get((e.object as Obj).id as string)
      if (!created || !(anc.get(e.id) as Set<string>).has(created)) reason = 'the item is not created in what this entry builds on'
    } else if (e.type === 'Create' && createdAt.has((e.object as Obj).id as string)) reason = 'the item exists'
    counts.set(e.id, reason === null)
    if (reason !== null) { state.refused.push({ id: e.id, reason }); continue }
    if (e.id === genesis.id || e.type === 'Accept' || e.type === 'Leave') continue
    const { id, type, ...fields } = e.object as Record<string, string>
    if (e.type === 'Create') { createdAt.set(id as string, e.id); items.set(id as string, { id: id as string, type: type as string, fields: {}, changedBy: {} }) }
    const item = items.get(id as string) as Item
    for (const [k, v] of Object.entries(fields)) { item.fields[k] = v; item.changedBy[k] = didOfActor(e.actor) as string }
  }
  state.members = [...membersOf(order.filter((e) => counts.get(e.id)))].sort()
  state.items = [...items.values()].sort((a, b) => a.id < b.id ? -1 : 1)
  state.refused.sort((a, b) => a.id < b.id ? -1 : 1)
  return state
}
