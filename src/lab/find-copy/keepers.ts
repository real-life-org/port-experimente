// A person lays the sealed copy of all she has with a few of her contacts, by herself, over the relations she has
// with them. Every device is lost. A new phone has the secret of recovery and nothing else: does it find the copy?
// Three ways to find the keepers. Contract and results: FIND.md.
import { ed25519 } from '@noble/curves/ed25519.js'
import { hexToBytes, utf8ToBytes } from '@noble/hashes/utils.js'
import { seal, unseal } from '../blind-holder/group'
import { hash, key, writeInput, type Holder, type Key } from '../blind-holder/holder'
import { KEEP, DAY, WAITING, type Post, type Seen } from './post'

export type Way =
  /** B3: for every keeper an address at the mailbox service that comes from the secret; the keeper fetches it */
  | 'pickup'
  /** B2: a sealed note at a small service, at a place that comes from the secret, says how the keepers are reached */
  | 'note'
  /** B1: the person knows who keeps, and meets one of them */
  | 'remember'

export interface Rules {
  /** pickup: the request to each keeper comes from an address of its own */
  readonly freshSender: boolean
  /** pickup: a keeper answers only a request signed with the key that comes from the secret */
  readonly signed: boolean
  /** pickup: a new keeper gets an address nobody had before */
  readonly freshSlot: boolean
  /** the phone asks again before its request runs out at the service */
  readonly repeat: boolean
  /** the copy goes out in pieces of one length, and their number is filled up to a step */
  readonly steps: boolean
  /** note: when the relation to a keeper is renewed, the note is written anew */
  readonly rewrite: boolean
  /** the phone takes a piece only if it is what its name says */
  readonly checked: boolean
  /** asking again, the phone tells a keeper the pieces that came from him, not those that came from others */
  readonly ownHave: boolean
}
export const RULES: Rules = { freshSender: true, signed: true, freshSlot: true, repeat: true, steps: true, rewrite: true, checked: true, ownHave: true }

/** keepers a person can have in her life with the way `pickup`: the phone asks at this many addresses */
export const SLOTS = 8
/** characters of the copy in one piece */
export const PIECE = 60_000
/** the number of pieces is filled up to a multiple of this */
export const STEP = 64

type Body =
  | { readonly t: 'keep'; readonly ask: string; readonly box: string }
  | { readonly t: 'piece'; readonly id: string; readonly body: string }
  | { readonly t: 'now'; readonly ids: readonly string[] }
  | { readonly t: 'forget' }
  | { readonly t: 'ack'; readonly ids: readonly string[] }
  /** `have`: the pieces the phone has from this keeper already */
  | { readonly t: 'ask'; readonly reply: string; readonly have: readonly string[]; readonly sig: string }
const say = (b: Body): string => JSON.stringify(b)
const read = (s: string): Body | undefined => { try { return JSON.parse(s) as Body } catch { return undefined } }

/** What the person and the keeper of slot `i` both have. The person has it from the secret; the keeper is handed
 *  the public half of `ask` and the address `box` with its key. */
export function slot (recovery: string, i: number): { ask: Key; box: Key; boxSeed: string } {
  const seed = hash('pickup', recovery, String(i))
  return { ask: key(hash('ask', seed)), box: key(hash('box', seed)), boxSeed: hash('box', seed) }
}
const askInput = (reply: string, have: readonly string[]): string => JSON.stringify(['give me my copy at', reply, 'I have', ...have])
const copyKey = (recovery: string): string => hash('copy', recovery)
const noteSecret = (recovery: string): string => hash('note', recovery)
export const notePlace = (recovery: string): string => hash('place', noteSecret(recovery))
const noteKey = (recovery: string): Key => key(hash('note key', recovery))
function signed (sig: string, input: string, pub: string): boolean {
  try { return ed25519.verify(hexToBytes(sig), utf8ToBytes(input), hexToBytes(pub)) } catch { return false }
}

interface Piece { readonly id: string; readonly body: string }
interface Relation { readonly mine: Key; readonly theirs: string }
const relation = (owner: string, keeper: string, n: number): { owner: Key; keeper: Key } =>
  ({ owner: key(hash('relation', owner, keeper, String(n), 'owner')), keeper: key(hash('relation', owner, keeper, String(n), 'keeper')) })

interface Kept { readonly keeper: Keeper; rel: Relation; n: number; readonly slot: number; acked: Set<string>; sentAt: number | undefined
  /** he has answered at this relation: he knows that he is a keeper */
  answered: boolean }

export class Owner {
  /** what the copy holds, in the clear: the bench's own record of it, which no party of the run reads */
  data = ''
  version = 0
  current: Piece[] = []
  readonly keepers = new Map<string, Kept>()
  readonly rules: Rules
  readonly line: string
  readonly #cache = new Map<string, Piece>()
  #slots = 0
  readonly #free: number[] = []
  #noteId: string | undefined

  constructor (readonly name: string, readonly recovery: string, readonly way: Way, rules: Partial<Rules> = {}) {
    this.rules = { ...RULES, ...rules }
    this.line = `${name}, phone`
  }

  #piece (kind: 'r' | 'f' | 'h', n: number, d: string): Piece {
    if (d.length > PIECE) throw new Error('more than a piece holds')
    const name = hash(kind, String(n), d)
    const known = this.#cache.get(name)
    if (known !== undefined) return known
    const body = seal(copyKey(this.recovery), [kind, String(n).padStart(6, '0'), d.padEnd(PIECE)])
    const made = { id: hash('piece', body), body }
    this.#cache.set(name, made)
    return made
  }

  /** She goes on living: the copy grows. The bench takes plain letters, digits and spaces only: with them a
   *  character is a byte and sealing lengthens none, so every piece has one length (FIND.md, "Not checked"). */
  grow (text: string): void {
    if (!/^[A-Za-z0-9 ]*$/.test(text)) throw new Error('the bench fills a piece up by characters and takes only letters, digits and spaces')
    this.data += text
    this.version++
    const real = Array.from({ length: Math.ceil(this.data.length / PIECE) }, (_, n) => this.#piece('r', n, this.data.slice(n * PIECE, (n + 1) * PIECE)))
    const head = this.#piece('h', 0, [this.version, this.data.length, ...real.map(p => p.id)].join(' '))
    const fill = this.rules.steps ? (STEP - (real.length + 1) % STEP) % STEP : 0
    this.current = [...real, head, ...Array.from({ length: fill }, (_, n) => this.#piece('f', n, ''))]
  }

  /** A contact becomes a keeper. He hears of it when he next fetches. */
  take (k: Keeper, post: Post): void {
    const at = !this.rules.freshSlot && this.#free.length > 0 ? this.#free.shift()! : this.#slots++
    if (at >= SLOTS) throw new Error('no address left for another keeper')
    const r = relation(this.name, k.name, 0)
    const kept: Kept = { keeper: k, rel: { mine: r.owner, theirs: r.keeper.pub }, n: 0, slot: at, acked: new Set(), sentAt: undefined, answered: false }
    this.keepers.set(k.name, kept)
    k.meets(this.name, { mine: r.keeper, theirs: r.owner.pub })
    post.send(kept.rel.mine, kept.rel.theirs, this.#keep(at), this.line)
  }

  #keep (at: number): string {
    const s = slot(this.recovery, at)
    return say(this.way === 'pickup' ? { t: 'keep', ask: s.ask.pub, box: s.boxSeed } : { t: 'keep', ask: '', box: '' })
  }

  /** A keeper is one no more. He is asked to forget; nobody can make him. */
  drop (name: string, post: Post): void {
    const kept = this.keepers.get(name)
    if (kept === undefined) return
    post.send(kept.rel.mine, kept.rel.theirs, say({ t: 'forget' }), this.line)
    this.keepers.delete(name)
    this.#free.push(kept.slot)
  }

  /** The two met again and have a new relation: new addresses on both sides. */
  renew (name: string, post: Post, note?: Holder): void {
    const kept = this.keepers.get(name)
    if (kept === undefined) return
    const r = relation(this.name, name, ++kept.n)
    kept.rel = { mine: r.owner, theirs: r.keeper.pub }
    kept.sentAt = undefined
    kept.answered = false
    kept.keeper.meets(this.name, { mine: r.keeper, theirs: r.owner.pub })
    // (what made him a keeper is said again: he may not have fetched it at the old address)
    post.send(kept.rel.mine, kept.rel.theirs, this.#keep(kept.slot), this.line)
    if (this.way === 'note' && this.rules.rewrite && note !== undefined) this.note(note)
  }

  /** What a keeper does not have yet goes to him. One batch at a time: while one waits unanswered at the service
   *  and has not run out, nothing more is sent. */
  lay (post: Post): void {
    const ids = this.current.map(p => p.id)
    for (const kept of this.keepers.values()) {
      if (same(kept.acked, ids)) continue
      if (kept.sentAt !== undefined && post.now - kept.sentAt < KEEP) continue
      kept.sentAt = post.now
      // (what made him a keeper is said with every batch until he has answered: the first word may have run out.
      // Two of the limit are kept free: for that word, and for the list of what counts now)
      if (!kept.answered) post.send(kept.rel.mine, kept.rel.theirs, this.#keep(kept.slot), this.line)
      for (const p of this.current.filter(p => !kept.acked.has(p.id)).slice(0, WAITING - 2)) {
        if (post.send(kept.rel.mine, kept.rel.theirs, say({ t: 'piece', ...p }), this.line) !== 'stored') break
      }
      post.send(kept.rel.mine, kept.rel.theirs, say({ t: 'now', ids }), this.line)
    }
  }

  /** She fetches what her keepers answered. */
  hear (post: Post): void {
    for (const kept of this.keepers.values()) {
      for (const d of post.fetch(kept.rel.mine, this.line)) {
        const b = d.from === kept.rel.theirs ? read(d.body) : undefined
        if (b?.t === 'ack') { kept.acked = new Set(b.ids); kept.sentAt = undefined; kept.answered = true }
      }
    }
  }

  /** May the app say that this contact keeps the copy as it is now? Only on his word. */
  kept (name: string): Seen {
    const kept = this.keepers.get(name)
    if (kept === undefined) return 'no'
    return same(kept.acked, this.current.map(p => p.id)) ? 'yes' : 'undetermined'
  }

  /** Way `note`: how the keepers are reached, sealed, at the place that comes from the secret. */
  note (holder: Holder): void {
    const k = noteKey(this.recovery)
    const place = notePlace(this.recovery)
    if (this.#noteId === undefined) {
      holder.issue(hash('note ticket', this.recovery))
      holder.open(place, { kind: 'fixed', keys: [k.pub] }, hash('note ticket', this.recovery))
    }
    const sealed = seal(noteSecret(this.recovery), { v: this.#notes++, keepers: [...this.keepers.values()].map(kept => ({ mine: hash('relation', this.name, kept.keeper.name, String(kept.n), 'owner'), theirs: kept.rel.theirs })) })
    const id = hash('entry', sealed)
    holder.write(place, { id, sealed, cap: hash('cap', hash('note cap', this.recovery, id)) }, { pub: k.pub, sig: k.sign(writeInput(place, id)) })
    if (this.#noteId !== undefined) holder.remove(place, this.#noteId, hash('note cap', this.recovery, this.#noteId), k.pub)
    this.#noteId = id
  }

  #notes = 0
}
const same = (have: ReadonlySet<string>, ids: readonly string[]): boolean => have.size === ids.length && ids.every(id => have.has(id))

interface Held { rel: Relation; ask: string; box: Key | undefined; keeps: boolean; readonly pieces: Map<string, string>
  /** who asked and what he was sent so far, by the address the answer goes to */
  readonly serving: Map<string, { readonly from: Key; readonly sent: Set<string> }> }

export class Keeper {
  readonly holds = new Map<string, Held>()
  readonly rules: Rules
  readonly line: string
  /** hostile: asked to forget, he keeps the copy and the address */
  keepsAnyway = false
  /** hostile: he fetches the requests and answers none */
  silent = false
  /** what the requests he fetched said the phone has: what he learns from being asked */
  readonly told: string[][] = []
  /** hostile: he answers with rubbish under the names of the pieces */
  spoils = false

  constructor (readonly name: string, rules: Partial<Rules> = {}) {
    this.rules = { ...RULES, ...rules }
    this.line = `${name}, phone`
  }

  /** He has a relation with the person, or a new one in place of the old. */
  meets (owner: string, rel: Relation): void {
    const h = this.holds.get(owner)
    if (h === undefined) this.holds.set(owner, { rel, ask: '', box: undefined, keeps: false, pieces: new Map(), serving: new Map() })
    else h.rel = rel
  }

  /** He began anew on another phone and brought nothing over. */
  lose (): void { this.holds.clear() }

  /** His phone is awake for a moment: it fetches, takes what was laid, and answers who asks. */
  wake (post: Post): void {
    for (const h of this.holds.values()) {
      let took = false
      for (const d of post.fetch(h.rel.mine, this.line)) {
        const b = d.from === h.rel.theirs ? read(d.body) : undefined
        if (b === undefined) continue
        if (b.t === 'keep') { h.keeps = true; h.ask = b.ask; h.box = b.box === '' ? undefined : key(b.box) }
        if (b.t === 'piece' && h.keeps) { h.pieces.set(b.id, b.body); took = true }
        if (b.t === 'now' && h.keeps) { for (const id of [...h.pieces.keys()]) if (!b.ids.includes(id)) h.pieces.delete(id); took = true }
        if (b.t === 'forget' && !this.keepsAnyway) { h.keeps = false; h.box = undefined; h.pieces.clear(); h.serving.clear() }
        // (ways `note` and `remember`: the request comes over the relation, and the relation says who asks)
        // (what the phone says it has is what counts as sent: an answer that ran out at the service is sent again)
        if (b.t === 'ask' && h.keeps && h.box === undefined && !this.silent) h.serving.set(h.rel.theirs, { from: h.rel.mine, sent: new Set(b.have) })
      }
      if (took) post.send(h.rel.mine, h.rel.theirs, say({ t: 'ack', ids: [...h.pieces.keys()] }), this.line)
      if (h.box !== undefined) {
        for (const d of post.fetch(h.box, this.line)) {
          const b = read(d.body)
          if (b?.t !== 'ask') continue
          this.told.push([...b.have])
          if (this.silent) continue
          if (this.rules.signed && !signed(b.sig, askInput(b.reply, b.have), h.ask)) continue
          h.serving.set(b.reply, { from: h.box, sent: new Set(b.have) })
        }
      }
      for (const [reply, s] of h.serving) {
        for (const [id, body] of h.pieces) {
          if (s.sent.has(id)) continue
          if (post.send(s.from, reply, say({ t: 'piece', id, body: this.spoils ? 'ff'.repeat(body.length / 2) : body }), this.line) !== 'stored') break
          s.sent.add(id)
        }
      }
    }
  }

  /** What he can tell about the person from what he keeps for her. */
  sees (owner: string): { pieces: number; characters: number } {
    const pieces = [...(this.holds.get(owner)?.pieces.values() ?? [])]
    return { pieces: pieces.length, characters: pieces.reduce((n, p) => n + p.length / 2, 0) }
  }
}

export interface Found {
  /** has the phone every piece the newest list it found names? `undetermined`: it found no list */
  readonly whole: Seen
  readonly version: number | undefined
  readonly data: string | undefined
  readonly pieces: number
}

export class Phone {
  readonly got = new Map<string, string>()
  /** the pieces that came at each of its addresses */
  readonly #cameAt = new Map<string, Set<string>>()
  readonly rules: Rules
  readonly line: string
  /** the addresses its answers come to */
  readonly replies: Key[] = []
  /** how many keepers it could ask */
  asked = 0
  #at: number | undefined

  constructor (readonly name: string, readonly recovery: string, readonly way: Way, rules: Partial<Rules> = {}) {
    this.rules = { ...RULES, ...rules }
    this.line = `${name}, new phone`
  }

  /** It asks for the copy with what the secret gives it. */
  ask (post: Post, note?: Holder): void {
    this.#at = post.now
    // (a keeper is told what came from him and nothing of what came from others: a removed keeper is asked too)
    const cameAt = (reply: Key): string[] => this.rules.ownHave ? [...(this.#cameAt.get(reply.pub) ?? [])] : [...this.got.keys()]
    if (this.way === 'pickup') {
      for (let i = 0; i < SLOTS; i++) {
        const reply = this.replies[i] ?? key(hash('reply', this.name, this.rules.freshSender ? String(i) : 'one for all'))
        this.replies[i] = reply
        const s = slot(this.recovery, i)
        const have = cameAt(reply)
        post.send(reply, s.box.pub, say({ t: 'ask', reply: reply.pub, have, sig: s.ask.sign(askInput(reply.pub, have)) }), this.line)
      }
      this.asked = SLOTS
    }
    if (this.way === 'note' && note !== undefined) {
      const notes = (note.read(notePlace(this.recovery))?.entries ?? []).flatMap(e => {
        const n = unseal(noteSecret(this.recovery), e.sealed) as { v: number; keepers: Array<{ mine: string; theirs: string }> } | undefined
        return n === undefined ? [] : [n]
      }).sort((a, b) => b.v - a.v)
      const keepers = notes[0]?.keepers ?? []
      keepers.forEach((k, i) => {
        const mine = key(k.mine)
        this.replies[i] = mine
        const have = cameAt(mine)
        post.send(mine, k.theirs, say({ t: 'ask', reply: mine.pub, have, sig: '' }), this.line)
      })
      this.asked = keepers.length
    }
  }

  /** A day before its request runs out at the service, it asks again, and says what it has. */
  again (post: Post, note?: Holder): void {
    if (this.rules.repeat && this.#at !== undefined && post.now - this.#at >= KEEP - DAY) this.ask(post, note)
  }

  collect (post: Post): void {
    for (const reply of new Set(this.replies)) {
      for (const d of post.fetch(reply, this.line)) {
        const b = read(d.body)
        if (b?.t !== 'piece' || (this.rules.checked && hash('piece', b.body) !== b.id)) continue
        this.got.set(b.id, b.body)
        this.#cameAt.set(reply.pub, (this.#cameAt.get(reply.pub) ?? new Set()).add(b.id))
      }
    }
  }

  /** Way `remember`: she meets a keeper, and he hands over what he has. No service. */
  meet (k: Keeper, owner: string): void {
    for (const [id, body] of k.holds.get(owner)?.pieces ?? []) this.got.set(id, k.spoils ? 'ff'.repeat(body.length / 2) : body)
    this.asked = 1
  }

  found (): Found {
    const opened = new Map<string, [string, string, string]>()
    for (const [id, body] of this.got) {
      const o = unseal(copyKey(this.recovery), body)
      if (Array.isArray(o) && o.length === 3) opened.set(id, o as [string, string, string])
    }
    // (the list is written without a sign that sealing would lengthen: every piece has one length)
    const heads = [...opened.values()].filter(o => o[0] === 'h').map(o => { const [v, length, ...ids] = o[2].trimEnd().split(' '); return { v: Number(v), length: Number(length), ids } }).sort((a, b) => b.v - a.v)
    const head = heads[0]
    if (head === undefined) return { whole: 'undetermined', version: undefined, data: undefined, pieces: this.got.size }
    if (!head.ids.every(id => opened.has(id))) return { whole: 'no', version: head.v, data: undefined, pieces: this.got.size }
    return { whole: 'yes', version: head.v, data: head.ids.map(id => opened.get(id)![2]).join('').slice(0, head.length), pieces: this.got.size }
  }
}
