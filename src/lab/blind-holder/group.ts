// The members' side: five ways to give a blind holder a write check, and what
// a member does to go on after somebody was removed. Contract: HOLDER.md.
import { createCipheriv, createDecipheriv } from 'node:crypto'
import { Holder, SHARE, changeInput, hash, key, stateOf, writeInput, type Answer, type Auth, type Entry, type Key, type Signature } from './holder'

export type Way = 'shared' | 'keeper' | 'view-1' | 'view-2' | 'place' | 'place-shares'
export const WAYS: readonly Way[] = ['shared', 'keeper', 'view-1', 'view-2', 'place', 'place-shares']
/** A new place for every epoch: nothing at the holder is ever handed over. */
const moves = (way: Way): boolean => way === 'place' || way === 'place-shares'
/** Keys at a place of `place-shares`, whoever is in the group: the number of members does not show. */
export const PADDED = 8

interface Epoch {
  readonly secret: string
  readonly roster: readonly string[]
  readonly place: string
  /** place-shares: this member's own write key at the place */
  readonly own?: string
}
type Body =
  | { readonly t: 'post'; readonly by: string; readonly text: string }
  | { readonly t: 'removed'; readonly by: string; readonly removed: readonly string[]; readonly boxes: Readonly<Record<string, string>> }

// Sealed with a key both ends have. To a member: a key only that member (and, in the bench, the sealer) has; it stands in
// for sealing to a public key.
let counter = 0
export function seal (k: string, value: unknown): string {
  const iv = Buffer.from(hash('iv', String(++counter)), 'hex').subarray(0, 12)
  const c = createCipheriv('aes-256-gcm', Buffer.from(k, 'hex'), iv)
  const body = Buffer.concat([c.update(JSON.stringify(value), 'utf8'), c.final()])
  return Buffer.concat([iv, c.getAuthTag(), body]).toString('hex')
}
export function unseal (k: string, sealed: string): unknown {
  try {
    const b = Buffer.from(sealed, 'hex')
    const d = createDecipheriv('aes-256-gcm', Buffer.from(k, 'hex'), b.subarray(0, 12))
    d.setAuthTag(b.subarray(12, 28))
    return JSON.parse(Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8'))
  } catch { return undefined }
}

export interface GroupRules {
  /** a person's keys are made for one group and no other */
  readonly perGroup: boolean
  /** a ticket is used for one place and then never again */
  readonly ticketOnce: boolean
  /** what a removal has to tell is kept room for: posts leave one entry of the share free */
  readonly room: boolean
  /** ways with a change: tell the group first and change the lock after, instead of the other way round */
  readonly tellFirst: boolean
}
export const GROUP_RULES: GroupRules = { perGroup: true, ticketOnce: true, room: true, tellFirst: false }

export class Group {
  readonly members = new Map<string, Member>()
  readonly rules: GroupRules
  #n = 0
  constructor (readonly name: string, readonly way: Way, readonly holders: readonly Holder[], names: readonly string[], rules: Partial<GroupRules> = {}) {
    this.rules = { ...GROUP_RULES, ...rules }
    for (const n of names) this.members.set(n, new Member(n, this))
    const first = this.members.get(names[0]!)!
    const { epochs, auth } = first.epoch(names, hash('place', name))
    for (const n of names) this.members.get(n)!.adopt(epochs[n]!)
    for (const h of holders) h.open(epochs[names[0]!]!.place, auth, this.ticket(first.name))
  }

  member (name: string): Member { return this.members.get(name)! }
  fresh (what: string): string { return hash(what, this.name, String(++this.#n)) }
  ticket (person: string): string {
    const t = this.rules.ticketOnce ? this.fresh('ticket') : hash('ticket-of', person)
    for (const h of this.holders) h.issue(t)
    return t
  }
}

/** One request to the holders, or the waiting for somebody, or `out`: this member was removed itself and asks the holder for nothing. */
export type Step = () => Answer | 'waits' | 'out'

export class Member {
  readonly epochs: Epoch[] = []
  readonly removed = new Set<string>()
  readonly posts = new Set<string>()
  readonly #left = new Map<string, number>()
  online = true
  constructor (readonly name: string, readonly group: Group) {}

  get #seed (): string { return this.group.rules.perGroup ? hash('seed', this.name, this.group.name) : hash('seed', this.name) }
  get box (): string { return hash('box', this.name, this.group.name) }
  get viewKey (): Key { return key(hash('view', this.#seed)) }
  adopt (e: Epoch): boolean {
    if (this.epochs.some(x => x.secret === e.secret)) return false
    this.epochs.push(e)
    return true
  }

  /** A new epoch for `roster`: what each member gets, and what the holder is told. */
  epoch (roster: readonly string[], place?: string): { epochs: Record<string, Epoch>; auth: Auth } {
    const secret = this.group.fresh('secret')
    const at = moves(this.group.way) ? hash('place', secret) : place!
    const shares = Array.from({ length: Math.max(PADDED, roster.length) }, () => this.group.fresh('share'))
    const epochs = Object.fromEntries(roster.map((n, i) => [n, { secret, roster, place: at, ...(this.group.way === 'place-shares' ? { own: shares[i]! } : {}) }]))
    return { epochs, auth: this.#auth(secret, roster, shares) }
  }

  #auth (secret: string, roster: readonly string[], shares: readonly string[]): Auth {
    const shared = key(hash('write', secret)).pub
    switch (this.group.way) {
      case 'shared': return { kind: 'turning', pub: shared, turn: shared }
      case 'keeper': return { kind: 'turning', pub: shared, turn: keeperKey(this.group).pub }
      case 'view-1': case 'view-2': return { kind: 'view', seq: 0, keys: roster.map(n => this.group.member(n).viewKey.pub).sort(), m: this.group.way === 'view-1' ? 1 : 2 }
      case 'place': return { kind: 'fixed', keys: [shared] }
      case 'place-shares': return { kind: 'fixed', keys: shares.map(s => key(s).pub).sort() }
    }
  }

  /** The epoch this member works in: one that holds nobody it knows to be removed. */
  current (): Epoch | undefined {
    const open = this.epochs.filter(e => !e.roster.some(n => this.removed.has(n)))
    const least = Math.min(...open.map(e => e.roster.length))
    return open.filter(e => e.roster.length === least).sort((a, b) => a.secret < b.secret ? -1 : 1)[0]
  }

  writeKey (e: Epoch): Key {
    if (this.group.way === 'view-1' || this.group.way === 'view-2') return this.viewKey
    return key(e.own ?? hash('write', e.secret))
  }

  put (at: Epoch, body: Body, as: Key = this.writeKey(at)): Answer {
    const sealed = seal(at.secret, body)
    const id = hash('entry', sealed)
    const entry: Entry = { id, sealed, cap: hash('cap', this.capOf(id)) }
    const by = { pub: as.pub, sig: as.sign(writeInput(at.place, id)) }
    const answers = this.group.holders.map(h => h.write(at.place, entry, by))
    return answers.find(a => a === 'stored') ?? answers[0]!
  }
  capOf (id: string): string { return hash('cap-of', this.#seed, id) }

  post (text: string): Answer | 'nowhere' {
    const at = this.current()
    if (at === undefined) return 'nowhere'
    const left = this.#left.get(at.secret) ?? 0
    if (this.group.rules.room && left >= SHARE - 1) return 'refused-full'
    const answer = this.put(at, { t: 'post', by: this.name, text })
    if (answer === 'stored') this.#left.set(at.secret, left + 1)
    return answer
  }

  /** Remove somebody, or go on after others did. The requests one by one, so that others can come in between. */
  remove (targets: readonly string[]): Step[] {
    if (targets.includes(this.name)) throw new Error('leaving a group is not modelled')
    if (this.removed.has(this.name)) return [() => 'out']
    const from = this.current() ?? this.epochs.at(-1)!
    for (const t of targets) this.removed.add(t)
    const roster = from.roster.filter(n => !this.removed.has(n))
    const { epochs, auth } = this.epoch(roster, from.place)
    const next = epochs[this.name]!
    const body: Body = { t: 'removed', by: this.name, removed: [...this.removed].sort(), boxes: Object.fromEntries(roster.map(n => [hash('for', this.group.member(n).box), seal(this.group.member(n).box, epochs[n])])) }
    if (moves(this.group.way)) {
      return [
        () => { const t = this.group.ticket(this.name); const a = this.group.holders.map(h => h.open(next.place, auth, t)); this.adopt(next); return a.find(x => x === 'stored') ?? a[0]! },
        () => this.put(from, body)
      ]
    }
    let changed: Answer | 'waits' = 'waits'
    const change: Step = () => {
      const a = this.group.holders.map(h => this.#change(h, from, auth, roster))
      changed = a.find(x => x === 'stored') ?? a[0]!
      if (changed === 'stored') this.adopt(next)
      return changed
    }
    if (this.group.rules.tellFirst) return [() => this.put(from, body), change]
    return [change, () => changed === 'stored' ? this.put(from, body, this.writeKey(next)) : changed]
  }

  #change (h: Holder, from: Epoch, auth: Auth, roster: readonly string[]): Answer | 'waits' {
    const now = h.read(from.place)?.auth
    if (now === undefined) return 'no-place'
    if (now.kind === 'view' && auth.kind === 'view') {
      const to: Auth = { ...auth, seq: now.seq + 1 }
      const signers = [this.name, ...roster.filter(n => n !== this.name && this.group.member(n).online)].slice(0, now.m)
      if (signers.length < now.m) return 'waits'
      return h.change(from.place, stateOf(now), to, signers.map(n => signature(this.group.member(n).viewKey, changeInput(from.place, stateOf(now), to))))
    }
    const turn = this.group.way === 'keeper' ? this.turnKey() : key(hash('write', from.secret))
    if (turn === undefined) return 'waits'
    return h.change(from.place, stateOf(now), auth, [signature(turn, changeInput(from.place, stateOf(now), auth))])
  }
  /** Hostile: at the holder alone, a lock that leaves everybody else out. Nobody is told. */
  takesOver (): Answer | 'waits' {
    const from = this.epochs[0]!
    const { epochs, auth } = this.epoch([this.name], from.place)
    if (moves(this.group.way)) return this.group.holders[0]!.open(epochs[this.name]!.place, auth, this.group.ticket(this.name))
    return this.#change(this.group.holders[0]!, from, auth, [this.name])
  }
  /** `keeper`: the founder alone can change the write key */
  turnKey (): Key | undefined { return this.name === [...this.group.members.keys()][0] ? keeperKey(this.group) : undefined }

  /** Read every place this member knows, until nothing new turns up. */
  sync (): void {
    for (let news = true; news;) {
      news = false
      for (const place of new Set(this.epochs.map(e => e.place))) {
        for (const h of this.group.holders) {
          for (const entry of h.read(place)?.entries ?? []) if (this.#take(entry)) news = true
        }
      }
    }
  }
  #take (entry: Entry): boolean {
    for (const e of this.epochs) {
      const body = unseal(e.secret, entry.sealed) as Body | undefined
      if (body === undefined) continue
      if (body.t === 'post') { this.posts.add(body.text); return false }
      const before = this.removed.size
      for (const n of body.removed) this.removed.add(n)
      const box = body.boxes[hash('for', this.box)]
      const given = box === undefined ? undefined : unseal(this.box, box) as Epoch | undefined
      return (given !== undefined && this.adopt(given)) || this.removed.size > before
    }
    return false
  }

  /** Back to work: read, and where nobody made an epoch without all the removed, make one. Who was removed learns it here and makes none. */
  settle (): Answer | 'waits' | 'out' {
    this.sync()
    if (this.removed.has(this.name)) return 'out'
    if (this.current() !== undefined) return 'stored'
    for (const step of this.remove([])) { const a = step(); if (a !== 'stored') return a }
    return 'stored'
  }
}

const signature = (k: Key, input: string): Signature => ({ pub: k.pub, sig: k.sign(input) })
const keeperKey = (g: Group): Key => key(hash('keeper', g.name))
