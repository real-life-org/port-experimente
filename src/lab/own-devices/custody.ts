// What a friend sends to a person with two devices, from the carrier to
// both devices' disks (CUSTODY.md): a stand-in for the carrier, and a
// device that picks up, keeps, hands on to its sister and only then lets
// its library take what its role allows.
//
// The rules here are this bench's, over the published library (0.42.0) as
// it is. They are no contract for the library; the entries are helpers and
// can be replaced.
//
// Nothing a rule rests on is held in memory: a device is its holder's store
// and its disk, and every method reads the disk anew. A device that runs
// again is `again()`: a new holder over the same store, the same disk.
import { createHash } from 'node:crypto'
import { createHolder, receiveByAgreement, seedKeys } from 'rltp-own-devices'
import { clk, short, type Person } from './fixture'
import { Disk } from './pairing'

/* eslint-disable @typescript-eslint/no-explicit-any */
export type Envelope = { rkid: string, epk: string, nonce: string, ciphertext: string }
/** The name of an envelope: over its four fields, whatever their order (a copied store hands them out in another). */
export const hashOf = (e: Envelope): string => 'h' + createHash('sha256').update(JSON.stringify([e.rkid, e.epk, e.nonce, e.ciphertext])).digest('base64url').slice(0, 20)
export const isEnvelope = (x: any): x is Envelope => x !== null && typeof x === 'object' && ['rkid', 'epk', 'nonce', 'ciphertext'].every((k) => typeof x[k] === 'string') && Object.keys(x).length === 4

/** What the person wrote on a device (SENDING.md): the act, to whom, the text, when, and what the holder made of
 *  it (the document's digest and the message id). */
export type Sent = { act: string, contact: string, text: string, at: number, digest: string, mid: string }
/** What the friend wrote and a device's holder took (CONVERSATION.md): the message id, the document's digest, the
 *  contact, the text, and the time the holder shows it at. */
export type Got = { mid: string, digest: string, contact: string, text: string, at: number }
/** What the human read on a device: the message ids of the friend's lines that stood there unread. (Not a place
 *  in the conversation: a message that arrives later and sorts before such a place was never seen.) At most
 *  `READ_MAX` in one entry; what the human read beyond that goes into further entries. */
export type Read = { mids: string[] }
export const READ_MAX = 500
/** An entry of the log of the person's devices, five kinds:
 *  - `picked` (neither `sent` nor `delivered`): its writer picked the envelope `hash` up at the person's address.
 *    Nothing is said of what a library made of it.
 *  - `sent`: the person wrote this on the writer; `hash` names the envelope the writer's holder sealed for the friend.
 *  - `delivered`: the writer's holder took the friend's acknowledgement for the message whose envelope is `hash`.
 *  - `got`: the writer's holder took the friend's message whose envelope is `hash`; the entry carries what it says.
 *  - `read`: the human read, on the writer, the friend's lines of these message ids (`hash` is empty: it names no envelope). */
export type Entry = { id: string, writer: string, n: number, hash: string, sent?: Sent, delivered?: true, got?: Got, read?: Read }
const isGot = (x: any): x is Got => x !== null && typeof x === 'object' && ['mid', 'digest', 'contact'].every((k) => isName(x[k])) && isText(x.text) && Number.isFinite(x.at) && Object.keys(x).length === 5
const isRead = (x: any): x is Read => x !== null && typeof x === 'object' && Array.isArray(x.mids) && x.mids.length > 0 && x.mids.length <= READ_MAX && x.mids.every((m: unknown) => isName(m)) && Object.keys(x).length === 1
/** The bounds of what an entry may carry, so that the largest entry there can be has a size: a name (an act, a
 *  contact, a digest, a message id, an envelope's hash) of at most `NAME_MAX` characters, a text of at most
 *  `TEXT_MAX` code points (the longest a message may have). */
export const NAME_MAX = 64
export const TEXT_MAX = 4096
const isName = (x: unknown): x is string => typeof x === 'string' && x.length <= NAME_MAX
const isText = (x: unknown): x is string => typeof x === 'string' && x.length <= 2 * TEXT_MAX && [...x].length <= TEXT_MAX
const isSent = (x: any): x is Sent => x !== null && typeof x === 'object' && ['act', 'contact', 'digest', 'mid'].every((k) => isName(x[k])) && isText(x.text) && Number.isFinite(x.at) && Object.keys(x).length === 6
/** An entry as it may be taken from outside: of a known kind, with nothing else in it. Returns a copy, or null. */
export function entryOf (e: any): Entry | null {
  if (e === null || typeof e !== 'object' || !isName(e.writer) || !isName(e.hash) || !Number.isSafeInteger(e.n) || e.n < 1 || e.id !== `${e.writer}.${e.n}`) return null
  const keys = Object.keys(e).length
  if (['sent', 'delivered', 'got', 'read'].filter((k) => e[k] !== undefined).length > 1) return null
  if (e.got !== undefined) return isGot(e.got) && keys === 5 ? { id: e.id, writer: e.writer, n: e.n, hash: e.hash, got: { ...e.got } } : null
  if (e.read !== undefined) return isRead(e.read) && keys === 5 ? { id: e.id, writer: e.writer, n: e.n, hash: e.hash, read: { mids: [...e.read.mids] } } : null
  if (e.sent !== undefined) return isSent(e.sent) && keys === 5 ? { id: e.id, writer: e.writer, n: e.n, hash: e.hash, sent: { ...e.sent } } : null
  if (e.delivered !== undefined) return e.delivered === true && keys === 5 ? { id: e.id, writer: e.writer, n: e.n, hash: e.hash, delivered: true } : null
  return keys === 4 ? { id: e.id, writer: e.writer, n: e.n, hash: e.hash } : null
}
const isPicked = (e: Entry): boolean => e.sent === undefined && e.delivered === undefined && e.got === undefined && e.read === undefined
/** Whether an entry brings an envelope onto a disk: one picked up, or one sealed. */
export const brings = (e: Entry): boolean => isPicked(e) || e.sent !== undefined
/** What lies in a device's postbox: an entry, an envelope under its hash, or what the sender holds of the receiver's. */
export type Item =
  | { id: string, kind: 'entry', body: Entry }
  | { id: string, kind: 'bytes', body: Envelope }
  | { id: string, kind: 'have', body: Have }
/** What a device holds of its sister's, as a word of fixed size: her entries 1 to `n` without a gap, and, of her
 *  entries 1 to `env`, the envelope of every one that brings an envelope (`env` is at most `n`). Not a list of
 *  what is held: such a list grows with every envelope, and past the size an item may have it never arrives. */
export type Have = { n: number, env: number }
export const isHave = (x: any): x is Have => x !== null && typeof x === 'object' && Number.isInteger(x.n) && Number.isInteger(x.env) && x.n >= 0 && x.env >= 0 && x.env <= x.n && Object.keys(x).length === 2

/** What crosses at the carrier: where, for which device, and the thing itself. */
export type Crossing = { note: string, at: 'offer' | 'pick' | 'look' | 'release' | 'post' | 'fetch' | 'peek' | 'drop' | 'lose' | 'expire', device?: string, to?: string, deposit?: string, envelope?: Envelope, item?: Item }

/** The size of an item as it travels: the bytes of its JSON. */
export const sizeOf = (x: unknown): number => Buffer.byteLength(JSON.stringify(x) ?? '', 'utf8')

/** The carrier, as far as this bench needs it. At the person's address it keeps a copy of every deposit and hands
 *  it to every device that asks, until one releases it. Per device it keeps a postbox, once that device has opened
 *  it: at most `BOX` items; what is deposited beyond that, or for a device that never opened, is gone, and the
 *  depositor is told nothing (as measured at the mediator, trust-protocol `binding/README.md`). So is an item
 *  that is too large: an envelope over `ENVELOPE` bytes (the largest the mediator's leg carried), any other item
 *  over `ITEM` bytes (what a sealed document may hold). `notes`: what crossed here, by who asked and what was found. */
export class Carrier {
  static readonly BOX = 49
  static readonly ENVELOPE = 87_557
  static readonly ITEM = 65_536
  /** whether an item is small enough to travel */
  static fits (item: Item): boolean { return (item as any)?.kind === 'bytes' ? sizeOf((item as any).body) <= Carrier.ENVELOPE : sizeOf(item) <= Carrier.ITEM }
  readonly notes: string[] = []
  /** told of every crossing at the moment it happens, before it takes effect, with the thing that crosses: a run
   *  judges there what holds at a release or a drop, and keeps its own record of who was handed what */
  watch: ((crossing: Crossing) => void) | null = null
  private note (text: string, c: Omit<Crossing, 'note'>): void { this.notes.push(text); this.watch?.({ note: text, ...structuredClone(c) }) }
  private readonly address: Array<{ deposit: string, envelope: Envelope }> = []
  private deposits = 0
  private readonly boxes = new Map<string, Item[]>()

  offer (envelope: Envelope): string {
    // (an envelope that is too large does not come through the carrier at all: it is gone here as on the leg)
    if (sizeOf(envelope) > Carrier.ENVELOPE) { this.notes.push(`offer of ${sizeOf(envelope)} bytes (gone)`); return '' }
    const deposit = `d${++this.deposits}`
    this.address.push({ deposit, envelope: structuredClone(envelope) })
    this.note(`offer ${deposit}=${hashOf(envelope)}`, { at: 'offer', deposit, envelope })
    return deposit
  }

  pick (device: string): Array<{ deposit: string, envelope: Envelope }> {
    for (const c of this.address) this.note(`${device} pick ${c.deposit}=${hashOf(c.envelope)}`, { at: 'pick', device, deposit: c.deposit, envelope: c.envelope })
    return structuredClone(this.address)
  }

  /** What lies at the person's address, for a device that only looks (to release what it holds): nothing is
   *  handed over by this. */
  look (device: string): Array<{ deposit: string, envelope: Envelope }> {
    for (const c of this.address) this.note(`${device} look ${c.deposit}=${hashOf(c.envelope)}`, { at: 'look', device, deposit: c.deposit, envelope: c.envelope })
    return structuredClone(this.address)
  }

  release (device: string, deposit: string): void {
    const i = this.address.findIndex((c) => c.deposit === deposit)
    if (i < 0) return
    this.note(`${device} release ${deposit}=${hashOf(this.address[i]!.envelope)}`, { at: 'release', device, deposit, envelope: this.address[i]!.envelope })
    this.address.splice(i, 1)
  }

  open (device: string): void { if (!this.boxes.has(device)) this.boxes.set(device, []) }

  /** Deposits for `to`. The same item twice is kept once. Returns nothing: the depositor does not learn what became of it. */
  post (from: string, to: string, item: Item): void {
    const box = this.boxes.get(to)
    const text = JSON.stringify(item), id = String((item as any)?.id)
    if (box === undefined || box.length >= Carrier.BOX || !Carrier.fits(item)) { this.note(`${from} post>${to} ${id} (gone)`, { at: 'post', device: from, to, item }); return }
    this.note(`${from} post>${to} ${id}`, { at: 'post', device: from, to, item })
    if (!box.some((x) => JSON.stringify(x) === text)) box.push(JSON.parse(text))
  }

  fetch (device: string): Item[] {
    const box = this.boxes.get(device) ?? []
    for (const x of box) this.note(`${device} fetch ${String((x as any)?.id)}`, { at: 'fetch', device, item: x })
    return structuredClone(box)
  }

  /** What lies in a postbox, for a device that only looks (to drop what it has): nothing is handed over by this. */
  peek (device: string): Item[] {
    const box = this.boxes.get(device) ?? []
    for (const x of box) this.note(`${device} peek ${String((x as any)?.id)}`, { at: 'peek', device, item: x })
    return structuredClone(box)
  }

  drop (device: string, item: Item): void {
    const box = this.boxes.get(device) ?? []
    const text = JSON.stringify(item)
    const i = box.findIndex((x) => JSON.stringify(x) === text)
    if (i < 0) return
    this.note(`${device} drop ${String((item as any)?.id)}`, { at: 'drop', device, item: box[i]! })
    box.splice(i, 1)
  }

  /** The postbox loses an item (a test's step): the one of this id, or its oldest. */
  lose (device: string, id?: string): void {
    const box = this.boxes.get(device) ?? []
    const i = id === undefined ? 0 : box.findIndex((x) => x.id === id)
    if (i < 0 || i >= box.length) return
    this.note(`${device}'s box loses ${box[i]!.id}`, { at: 'lose', device, item: box[i]! })
    box.splice(i, 1)
  }

  /** Time passes beyond what the carrier keeps (seven days at the mediator this stands for): what lies at the
   *  person's address and in every postbox is gone, each thing noted as it goes. The postboxes stay open. */
  expire (): void {
    for (const c of this.address.splice(0)) this.note(`expire ${c.deposit}=${hashOf(c.envelope)}`, { at: 'expire', deposit: c.deposit, envelope: c.envelope })
    for (const [device, box] of this.boxes) for (const item of box.splice(0)) this.note(`${device}'s box expires ${String((item as any)?.id)}`, { at: 'expire', device, item })
  }

  held (): string[] { return this.address.map((c) => c.deposit) }
  inBox (device: string): string[] { return (this.boxes.get(device) ?? []).map((x) => String((x as any)?.id)) }
}

/** What a device keeps beside its holder's store. `done`: what this device made of an envelope it holds (`taken`,
 *  `kept`, `refused:<why>`), with the kind it read (null: it could not open it); `ackOf`: the envelope an acknowledgement of its
 *  holder is for; `sister`: what the sister said it holds of this device's; `owe`: it owes the sister that word. */
export type Job = { act: string, contact: string, text: string, at: number, failed?: string }
export type StationDisk = {
  /** what the person wrote here and the holder has not sealed yet, oldest first (SENDING.md) */
  jobs: Job[]
  log: Entry[]
  bytes: Record<string, Envelope>
  done: Record<string, { verdict: string, kind: string | null }>
  ackOf: Record<string, string>
  sister: Have
  owe: boolean
}
export const stationDisk = (): Disk<StationDisk> => new Disk<StationDisk>({ jobs: [], log: [], bytes: {}, done: {}, ackOf: {}, sister: { n: 0, env: 0 }, owe: false })

/** A line of the conversation as a device shows it: what the friend wrote (`in`) and what the person wrote (`out`),
 *  in the order of their time, then of their message id; what is not sealed yet stands last. `unread`: no entry
 *  `read` of either device names the friend's line. */
export type Said = { dir: 'in' | 'out', mid: string | null, act: string | null, by: string, text: string, at: number, status: 'received' | Line['status'], unread: boolean }
export type Role = 'main' | 'following'
/** A line a device shows of what the person wrote: under the act of the writing, in every state; `mid` null
 *  while the holder has not sealed it. */
export type Line = { act: string, mid: string | null, by: string, text: string, status: 'waiting' | 'failed' | 'sent' | 'delivered' }
const isAck = (kind: string | null): boolean => kind !== null && kind.startsWith('delivery-ack/')
const isMessage = (kind: string | null): boolean => kind !== null && kind.startsWith('message/')
/** A break a test asks for. */
export class BrokeOff extends Error {}

export class Station {
  /** a test sets it: the next `process` or `send` breaks off after the library's commit, before the disk is written */
  breakAfterLibrary = false
  /** a test sets it: the next `takeOver` breaks off after the disk is written, before the holder's inbox is emptied */
  breakAfterDisk = false

  constructor (
    readonly name: string, readonly role: Role, readonly sister: { name: string, role: Role },
    public P: Person, readonly disk: Disk<StationDisk>, readonly carrier: Carrier,
    /** what crossed at this device's library and at its way out to the friend */
    readonly notes: string[],
    /** the way out to the friend: the one entry through which anything leaves this device for the friend. The
     *  device is given it and holds nothing of its own to send from; what it hands over is the hander's from then on */
    protected readonly give: (o: any) => void,
  ) { carrier.open(name) }

  /** The device after its process ended and runs again. */
  async again (): Promise<Station> {
    const h = await createHolder({ store: this.P.store, keys: seedKeys(this.P.seed) } as any, { modules: [], invariants: true } as any)
    return new (this.constructor as typeof Station)(this.name, this.role, this.sister, { ...this.P, h }, this.disk, this.carrier, this.notes, this.give)
  }

  /** Picks up what lies at the person's address: every envelope no entry of its log names yet is written to the
   *  disk, bytes and entry in one write. Nothing is released and no library is asked. */
  pick (): void {
    const copies = this.carrier.pick(this.name)
    const d = this.disk.read()
    let wrote = false
    for (const c of copies) {
      const hash = hashOf(c.envelope)
      if (d.log.some((e) => isPicked(e) && e.hash === hash)) continue
      const n = d.log.filter((e) => e.writer === this.name).length + 1
      d.bytes[hash] = c.envelope
      d.log.push({ id: `${this.name}.${n}`, writer: this.name, n, hash })
      wrote = true
    }
    if (wrote) this.disk.write(d)
  }

  /** Releases at the person's address every copy whose envelope this disk holds, with an entry. */
  release (): void {
    const d = this.disk.read()
    for (const c of this.carrier.look(this.name)) {
      const hash = hashOf(c.envelope)
      if (d.bytes[hash] !== undefined && d.log.some((e) => isPicked(e) && e.hash === hash)) this.carrier.release(this.name, c.deposit)
    }
  }

  /** Opens an envelope below the holder: the kind of the document in it and its digest, or nulls. Writes nothing
   *  anywhere. */
  protected async opens (envelope: Envelope): Promise<{ kind: string | null, digest: string | null }> {
    const keys = (await this.P.read()).addresses.keys
    const allowed = (rkid: string): any => (Object.hasOwn(keys, rkid) && typeof keys[rkid]?.label === 'string' ? { status: 'live', label: keys[rkid].label } : { status: 'unknown' })
    const provider: any = seedKeys(this.P.seed)
    const got: any = await receiveByAgreement(envelope, (rkid: string, epk: Uint8Array) => provider.agree(rkid, epk, allowed))
    return typeof got.document?.type === 'string' ? { kind: short(got.document.type), digest: typeof got.digest === 'string' ? got.digest : null } : { kind: null, digest: null }
  }

  /** The kind of the document in an envelope, or null. */
  async kindOf (envelope: Envelope): Promise<string | null> { return (await this.opens(envelope)).kind }

  /** Takes what the friend wrote out of the holder's inbox into the conversation (CONVERSATION.md). For every
   *  message in the inbox that no entry `got` on the disk carries yet, an entry `got` of this device is written,
   *  with what the holder shows of it and the name of the envelope it came in; all in one write. Then the holder
   *  is told to take out of its inbox what the disk carries, and nothing else. A break between the two is made
   *  up for at the next call: the disk carries the message, and the inbox is emptied then. A message whose
   *  envelope this disk does not hold stays in the inbox. */
  async takeOver (t: number): Promise<void> {
    const inbox: any[] = await this.P.h.inbox()
    if (!inbox.length) return
    const d = this.disk.read()
    // the envelope each message came in: of those this device's holder took, the one whose document has that digest
    const hashOf_: Record<string, string> = {}
    for (const e of d.log.filter((x) => isPicked(x) && d.done[x.hash]?.verdict === 'taken' && isMessage(d.done[x.hash]!.kind))) { const { digest } = await this.opens(d.bytes[e.hash]!); if (digest !== null) hashOf_[digest] = e.hash }
    let wrote = false
    for (const m of inbox) {
      const hash = hashOf_[m.id]
      if (hash === undefined || d.log.some((e) => e.got?.mid === m.mid)) continue
      const n = d.log.filter((e) => e.writer === this.name).length + 1
      d.log.push({ id: `${this.name}.${n}`, writer: this.name, n, hash, got: { mid: m.mid, digest: m.id, contact: String(m.contactId), text: m.text, at: m.displayAt } })
      wrote = true
    }
    if (wrote) this.disk.write(d)
    if (this.breakAfterDisk) { this.breakAfterDisk = false; throw new BrokeOff('after the disk') }
    const carried = inbox.filter((m) => d.log.some((e) => e.got !== undefined && e.got.mid === m.mid && e.got.digest === m.id)).map((m) => m.id)
    if (carried.length) await this.P.h.takeMessages(carried, { when: clk(this.P, t), actId: `take-${this.name}-${carried.join('-').slice(0, 40)}-${t}` })
  }

  /** The human reads the conversation on this device. `shown`: the message ids of the lines that stood on the
   *  screen (the caller's one look at `talks()`; the device does not look again). Entries `read` name those of
   *  them that are lines of the friend's and unread by the disk, at most `READ_MAX` in an entry and no more than
   *  fit into an item, as many entries as that takes, in one write. Nothing is written where none is unread. */
  read (shown: string[]): void {
    const d = this.disk.read()
    const seen = new Set(d.log.flatMap((e) => e.read?.mids ?? []))
    const unread = [...new Set(shown)].filter((mid) => !seen.has(mid) && d.log.some((e) => e.got?.mid === mid))
    if (!unread.length) return
    // An entry names at most `READ_MAX` lines, and no more than fit: as an item it has to travel (a message id is
    // bounded in characters, and a character may be several bytes). An entry is closed when the next id would
    // make it too many or too large.
    let mids: string[] = []
    const close = (): void => {
      if (!mids.length) return
      const n = d.log.filter((e) => e.writer === this.name).length + 1
      d.log.push({ id: `${this.name}.${n}`, writer: this.name, n, hash: '', read: { mids } })
      mids = []
    }
    for (const mid of unread) {
      const n = d.log.filter((e) => e.writer === this.name).length + 1
      const withIt: Item = { id: `${this.name}.${n}`, kind: 'entry', body: { id: `${this.name}.${n}`, writer: this.name, n, hash: '', read: { mids: [...mids, mid] } } }
      if (mids.length === READ_MAX || !Carrier.fits(withIt)) close()
      mids.push(mid)
    }
    close()
    this.disk.write(d)
  }

  /** The conversation as this device shows it: from the disk alone. One line for every message id among the
   *  entries `got` (where both devices wrote one, the earlier time counts, then the writer's name) and for every
   *  entry `sent`; then what was written here and is not sealed. A line of the friend is unread until an entry
   *  `read` of either device names its message id. */
  talks (): Said[] {
    const d = this.disk.read()
    const before = (a: { at: number, mid: string }, b: { at: number, mid: string }): boolean => a.at < b.at || (a.at === b.at && a.mid < b.mid)
    const seen = new Set(d.log.flatMap((e) => e.read?.mids ?? []))
    const got = new Map<string, Entry>()
    for (const e of d.log.filter((x) => x.got !== undefined)) { const k = got.get(e.got!.mid); if (k === undefined || e.got!.at < k.got!.at || (e.got!.at === k.got!.at && e.writer < k.writer)) got.set(e.got!.mid, e) }
    const mine = this.shows()
    const lines: Said[] = [
      ...[...got.values()].map((e): Said => ({ dir: 'in', mid: e.got!.mid, act: null, by: e.got!.contact, text: e.got!.text, at: e.got!.at, status: 'received', unread: !seen.has(e.got!.mid) })),
      ...d.log.filter((e) => e.sent !== undefined).map((e): Said => ({ dir: 'out', mid: e.sent!.mid, act: e.sent!.act, by: e.writer, text: e.sent!.text, at: e.sent!.at, status: mine.find((l) => l.act === e.sent!.act)!.status, unread: false })),
    ].sort((a, b) => (before({ at: a.at, mid: a.mid! }, { at: b.at, mid: b.mid! }) ? -1 : 1))
    return [...lines, ...d.jobs.map((j): Said => ({ dir: 'out', mid: null, act: j.act, by: this.name, text: j.text, at: j.at, status: j.failed === undefined ? 'waiting' : 'failed', unread: false }))]
  }

  /** Whether this device's library may take a document of this kind. The main device's library is given every
   *  envelope, also one this device could not open below the holder; a following device keeps such a one. */
  protected mayTake (kind: string | null): boolean { return this.role === 'main' || isMessage(kind) || isAck(kind) }

  /** Whether an acknowledgement for the envelope `hash` may leave this device. For a message: it picked the
   *  envelope up at the person's address itself. For anything else: it is the main device, whichever picked it
   *  up (a following device keeps such a document, and nobody else acknowledges it). Read from the disk at every
   *  asking. */
  protected owes (d: StationDisk, hash: string): boolean {
    const entries = d.log.filter((e) => isPicked(e) && e.hash === hash)
    const kind = d.done[hash]?.kind ?? null
    if (isMessage(kind)) return entries.some((e) => e.writer === this.name)
    return this.role === 'main' && entries.length > 0 && kind !== null && !isAck(kind)
  }

  /** Lets the library take one envelope: the first picked up, by the log, that this device holds and has made
   *  nothing of. Returns its hash, or null when there is none. */
  async process (t: number): Promise<string | null> {
    const d = this.disk.read()
    const entry = d.log.find((e) => isPicked(e) && d.done[e.hash] === undefined && d.bytes[e.hash] !== undefined)
    if (entry === undefined) return null
    const envelope = d.bytes[entry.hash]!
    const kind = await this.kindOf(envelope)
    let verdict: string, outbound: any[] = []
    const ackOf: Record<string, string> = {}
    if (!this.mayTake(kind)) verdict = 'kept'
    else {
      const got = await this.P.h.receive(envelope, clk(this.P, t))
      const took = got.disposition === 'unique' || got.disposition === 'duplicate-known'
      verdict = took ? 'taken' : `refused:${got.reason ?? got.disposition}`
      outbound = got.outbound ?? []
      for (const o of outbound) if (isAck(short(String(o.type)))) ackOf[o.digest] = this.ackFor(entry.hash, d)
    }
    if (this.breakAfterLibrary) { this.breakAfterLibrary = false; throw new BrokeOff('after the library') }
    const now = this.disk.read()
    now.done[entry.hash] = { verdict, kind }
    Object.assign(now.ackOf, ackOf)
    this.disk.write(now)
    this.leave(outbound)
    return entry.hash
  }

  /** The envelope an acknowledgement that came of taking `hash` is for. */
  protected ackFor (hash: string, _d: StationDisk): string { return hash }

  /** The holder resumes: what it hands out goes the same way out. */
  async resume (t: number): Promise<void> { this.leave((await this.P.h.resume(clk(this.P, t))).outbound) }

  /** Whether a document that is no acknowledgement may leave this device: the main device's all; a following
   *  device's only a message the person wrote on it, by an entry `sent` of its own on the disk (what its holder
   *  hands out from the phone's copied store has none). */
  protected sends (d: StationDisk, o: any, kind: string): boolean {
    return this.role === 'main' || (isMessage(kind) && d.log.some((e) => e.writer === this.name && e.sent?.digest === o.digest))
  }

  /** The person writes: the text is on the disk, as a job, before any library is asked. One write. */
  write (contact: string, text: string, act: string, at: number): void {
    const d = this.disk.read()
    d.jobs.push({ act, contact, text, at })
    this.disk.write(d)
  }

  /** The holder seals the oldest job that has not failed, under the job's act: the entry `sent` and the envelope
   *  are written to the disk in one write, the job is gone, and the message goes the way out.
   *
   *  The entry is made from the holder's answer that this act is this message (`message.sent`, with digest and
   *  message id) and from the envelope the holder holds for it: the one it hands out now, or, where it hands
   *  none out (the act was sealed before a break, and the message has been delivered since), the one in its
   *  outbox. So a break after the holder sealed is made up for at any later time while the holder holds the
   *  message, whether or not the friend acknowledged it meanwhile.
   *
   *  A job stays, marked as failed, where the holder refuses the act, where it has given the message up (seven
   *  days without an acknowledgement, WRITTEN.md), or where it holds no envelope for it: the text is not lost and
   *  nothing sends it by itself. Returns the act, or null. */
  async send (t: number): Promise<string | null> {
    const job = this.disk.read().jobs.find((j) => j.failed === undefined)
    if (job === undefined) return null
    const got = await this.P.h.sendMessage(job.contact, job.text, { when: clk(this.P, t), actId: job.act })
    if (this.breakAfterLibrary) { this.breakAfterLibrary = false; throw new BrokeOff('after the library') }
    const said = got.ok === true ? (got.events ?? []).find((e: any) => e.type === 'message.sent' && typeof e.digest === 'string' && typeof e.mid === 'string') : undefined
    let envelope: Envelope | undefined, failed: string | undefined
    if (got.ok !== true) failed = String(got.code ?? 'refused')
    else if (said === undefined) failed = 'no answer'
    else {
      envelope = (got.outbound ?? []).find((x: any) => x.digest === said.digest)?.envelope ?? (await this.P.read()).outbox?.[said.digest]?.envelope
      if ((await this.P.h.deliveryStatus(said.digest)).items.some((i: any) => i.status === 'failed')) failed = 'given up'
      else if (!isEnvelope(envelope)) failed = 'no envelope'
    }
    const d = this.disk.read()
    const i = d.jobs.findIndex((j) => j.act === job.act)
    if (failed !== undefined) d.jobs[i]!.failed = failed
    else {
      const hash = hashOf(envelope!)
      d.jobs.splice(i, 1)
      d.bytes[hash] = envelope!
      const n = d.log.filter((e) => e.writer === this.name).length + 1
      d.log.push({ id: `${this.name}.${n}`, writer: this.name, n, hash, sent: { act: job.act, contact: job.contact, text: job.text, at: job.at, digest: said.digest, mid: said.mid } })
    }
    this.disk.write(d)
    if (failed === undefined) this.leave(got.outbound ?? [])
    return job.act
  }

  /** Writes an entry `delivered` for every message of its own that its holder holds as delivered and that has
   *  none: from the holder's state, so a break between the holder's taking of the acknowledgement and this
   *  record is made up for at the next call. One write. */
  async record (): Promise<void> {
    const d = this.disk.read()
    let wrote = false
    for (const e of d.log.filter((x) => x.writer === this.name && x.sent !== undefined)) {
      if (d.log.some((x) => x.delivered === true && x.hash === e.hash)) continue
      if (!(await this.P.h.deliveryStatus(e.sent!.digest)).items.some((i: any) => i.status === 'delivered')) continue
      const n = d.log.filter((x) => x.writer === this.name).length + 1
      d.log.push({ id: `${this.name}.${n}`, writer: this.name, n, hash: e.hash, delivered: true })
      wrote = true
    }
    if (wrote) this.disk.write(d)
  }

  /** What this device shows of what the person wrote, on either device: from the disk alone. A line per entry
   *  `sent`, by message id, with "delivered" where an entry of the message's writer says so; and what was
   *  written here and is not sealed yet, or failed. */
  shows (): Line[] {
    const d = this.disk.read()
    const lines: Line[] = d.log.filter((e) => e.sent !== undefined).map((e) => ({
      act: e.sent!.act, mid: e.sent!.mid, by: e.writer, text: e.sent!.text,
      status: d.log.some((x) => x.delivered === true && x.hash === e.hash && x.writer === e.writer) ? 'delivered' : 'sent',
    }))
    return [...lines, ...d.jobs.map((j): Line => ({ act: j.act, mid: null, by: this.name, text: j.text, status: j.failed === undefined ? 'waiting' : 'failed' }))]
  }

  /** The one way out to the friend. An acknowledgement leaves only where this device owes it; a message a
   *  following device's holder hands out leaves only where the person wrote it there; anything else leaves the
   *  main device and no other. What does not leave is held back and noted. */
  protected leave (outbound: any[]): void {
    const d = this.disk.read()
    for (const o of outbound) {
      const kind = short(String(o.type))
      const hash = isAck(kind) ? d.ackOf[o.digest] : undefined
      const may = isAck(kind) ? hash !== undefined && this.owes(d, hash) : this.sends(d, o, kind)
      this.notes.push(`${this.name} ${may ? 'gives' : 'holds back'} ${kind}${hash === undefined ? '' : ` for ${hash}`}`)
      if (may) this.give(o)
    }
  }

  /** Deposits for the sister: first, where it owes it, what it holds of hers (a postbox is small: if that word
   *  came last, two devices with much to hand on would fill each other's postbox with entries for ever and never
   *  hear that anything arrived); then what she has not said she holds, each of its own entries followed by the
   *  envelope it names, each under its stable name, again at every call. */
  post (): void {
    const d = this.disk.read()
    if (d.owe) {
      this.deposit({ id: `have:${this.name}`, kind: 'have', body: this.holdsOfHers(d) })
      const now = this.disk.read()
      now.owe = false
      this.disk.write(now)
    }
    for (const e of d.log.filter((x) => x.writer === this.name)) {
      if (e.n > d.sister.n) this.deposit({ id: e.id, kind: 'entry', body: e })
      // The envelope goes with the entry that brought it onto this disk: one this device picked up, or one its
      // holder sealed. An entry `got`, `delivered` or `read` brings none (the envelope it names came with another
      // entry, the sister's where this device has it from her, and may not be here at all); and nothing is
      // deposited as an envelope that is not on the disk. It is deposited until the sister says she holds the
      // envelopes up to this entry's place.
      if (brings(e) && e.n > d.sister.env && d.bytes[e.hash] !== undefined) this.deposit({ id: e.hash, kind: 'bytes', body: d.bytes[e.hash]! })
    }
  }

  /** What this disk holds of the sister's: her entries without a gap up to `n`; and up to `env`, the envelope of
   *  every one of them that brings one. */
  protected holdsOfHers (d: StationDisk): Have {
    const hers = new Map(d.log.filter((e) => e.writer === this.sister.name).map((e) => [e.n, e]))
    let n = 0, env = 0
    while (hers.has(n + 1)) n++
    while (env < n && (!brings(hers.get(env + 1)!) || d.bytes[hers.get(env + 1)!.hash] !== undefined)) env++
    return { n, env }
  }

  /** Into which postbox. */
  protected deposit (item: Item): void { this.carrier.post(this.name, this.sister.name, item) }

  /** Takes what lies in its postbox onto the disk, in one write. Nothing is dropped at the carrier. An entry
   *  counts only as the sister's own, an envelope only under its own hash. */
  fetch (): void {
    const items = this.carrier.fetch(this.name)
    if (!items.length) return
    const d = this.disk.read()
    for (const x of items) this.take(d, x)
    this.disk.write(d)
  }

  /** Whether an item is one this device can take at all. */
  private reads (x: Item): boolean {
    if (x?.kind === 'entry') { const e = entryOf(x.body); return e !== null && e.writer === this.sister.name && x.id === e.id }
    if (x?.kind === 'bytes') return isEnvelope(x.body) && hashOf(x.body) === x.id
    return x?.kind === 'have' && isHave(x.body)
  }

  private take (d: StationDisk, x: Item): void {
    if (!this.reads(x)) return
    if (x.kind === 'entry') {
      const e = entryOf(x.body)!
      if (!d.log.some((k) => k.id === e.id)) d.log.push(e)
      d.owe = true
    } else if (x.kind === 'bytes') {
      d.bytes[x.id] ??= x.body
      d.owe = true
    } else {
      // (each of the two only rises: an older word that arrives late lowers nothing)
      d.sister = { n: Math.max(d.sister.n, x.body.n), env: Math.max(d.sister.env, x.body.env) }
    }
  }

  /** Drops from its postbox what the disk has (an entry it knows, an envelope it holds, a word it has taken in)
   *  and what it cannot take at all. An entry or an envelope it drops because it holds it was deposited by a
   *  sister who has not heard so: the device owes her its word, and writes that down before it drops anything.
   *  (Without that, a word lost once is lost for good where the device drops before it fetches: it holds
   *  everything, fetches nothing new, and never says so again.) Dropping a word of hers owes nothing. */
  drop (): void {
    const d = this.disk.read()
    const held = this.carrier.peek(this.name).filter((x) => !this.reads(x) ? true
      : x.kind === 'entry' ? d.log.some((e) => e.id === x.id)
        : x.kind === 'bytes' ? d.bytes[x.id] !== undefined
          : d.sister.n >= x.body.n && d.sister.env >= x.body.env)
    if (!d.owe && held.some((x) => this.reads(x) && x.kind !== 'have')) { d.owe = true; this.disk.write(d) }
    for (const x of held) this.carrier.drop(this.name, x)
  }
}
