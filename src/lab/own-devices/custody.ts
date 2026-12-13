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

/** `picked`: its writer picked this envelope up at the person's address. Nothing is said of what a library made of it. */
export type Entry = { id: string, writer: string, n: number, hash: string }
/** What lies in a device's postbox: an entry, an envelope under its hash, or what the sender holds of the receiver's. */
export type Item =
  | { id: string, kind: 'entry', body: Entry }
  | { id: string, kind: 'bytes', body: Envelope }
  | { id: string, kind: 'have', body: { n: number, bytes: string[] } }

/** What crosses at the carrier: where, for which device, and the thing itself. */
export type Crossing = { note: string, at: 'offer' | 'pick' | 'look' | 'release' | 'post' | 'fetch' | 'peek' | 'drop' | 'lose', device?: string, to?: string, deposit?: string, envelope?: Envelope, item?: Item }

/** The carrier, as far as this bench needs it. At the person's address it keeps a copy of every deposit and hands
 *  it to every device that asks, until one releases it. Per device it keeps a postbox, once that device has opened
 *  it: at most `BOX` items; what is deposited beyond that, or for a device that never opened, is gone, and the
 *  depositor is told nothing (as measured at the mediator, trust-protocol `binding/README.md`). `notes`: what
 *  crossed here, by who asked and what was found. */
export class Carrier {
  static readonly BOX = 49
  readonly notes: string[] = []
  /** told of every crossing at the moment it happens, before it takes effect, with the thing that crosses: a run
   *  judges there what holds at a release or a drop, and keeps its own record of who was handed what */
  watch: ((crossing: Crossing) => void) | null = null
  private note (text: string, c: Omit<Crossing, 'note'>): void { this.notes.push(text); this.watch?.({ note: text, ...structuredClone(c) }) }
  private readonly address: Array<{ deposit: string, envelope: Envelope }> = []
  private deposits = 0
  private readonly boxes = new Map<string, Item[]>()

  offer (envelope: Envelope): string {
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
    if (box === undefined || box.length >= Carrier.BOX) { this.note(`${from} post>${to} ${id} (gone)`, { at: 'post', device: from, to, item }); return }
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

  held (): string[] { return this.address.map((c) => c.deposit) }
  inBox (device: string): string[] { return (this.boxes.get(device) ?? []).map((x) => String((x as any)?.id)) }
}

/** What a device keeps beside its holder's store. `done`: what this device made of an envelope it holds (`taken`,
 *  `kept`, `refused:<why>`), with the kind it read (null: it could not open it); `ackOf`: the envelope an acknowledgement of its
 *  holder is for; `sister`: what the sister said it holds of this device's; `owe`: it owes the sister that word. */
export type StationDisk = {
  log: Entry[]
  bytes: Record<string, Envelope>
  done: Record<string, { verdict: string, kind: string | null }>
  ackOf: Record<string, string>
  sister: { n: number, bytes: string[] }
  owe: boolean
}
export const stationDisk = (): Disk<StationDisk> => new Disk<StationDisk>({ log: [], bytes: {}, done: {}, ackOf: {}, sister: { n: 0, bytes: [] }, owe: false })

export type Role = 'main' | 'following'
const isAck = (kind: string | null): boolean => kind !== null && kind.startsWith('delivery-ack/')
const isMessage = (kind: string | null): boolean => kind !== null && kind.startsWith('message/')
/** A break a test asks for. */
export class BrokeOff extends Error {}

export class Station {
  /** what left for the friend and was not handed to the carrier yet (a run hands it on; the holder offers it again by itself) */
  readonly toFriend: any[] = []
  /** a test sets it: the next `process` breaks off after the library's commit, before the disk is written */
  breakAfterLibrary = false

  constructor (
    readonly name: string, readonly role: Role, readonly sister: { name: string, role: Role },
    public P: Person, readonly disk: Disk<StationDisk>, readonly carrier: Carrier,
    /** what crossed at this device's library and at its way out to the friend */
    readonly notes: string[],
  ) { carrier.open(name) }

  /** The device after its process ended and runs again. */
  async again (): Promise<Station> {
    const h = await createHolder({ store: this.P.store, keys: seedKeys(this.P.seed) } as any, { modules: [], invariants: true } as any)
    return new (this.constructor as typeof Station)(this.name, this.role, this.sister, { ...this.P, h }, this.disk, this.carrier, this.notes)
  }

  /** Picks up what lies at the person's address: every envelope no entry of its log names yet is written to the
   *  disk, bytes and entry in one write. Nothing is released and no library is asked. */
  pick (): void {
    const copies = this.carrier.pick(this.name)
    const d = this.disk.read()
    let wrote = false
    for (const c of copies) {
      const hash = hashOf(c.envelope)
      if (d.log.some((e) => e.hash === hash)) continue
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
      if (d.bytes[hash] !== undefined && d.log.some((e) => e.hash === hash)) this.carrier.release(this.name, c.deposit)
    }
  }

  /** Opens an envelope below the holder: the kind of the document in it, or null. Writes nothing anywhere. */
  async kindOf (envelope: Envelope): Promise<string | null> {
    const keys = (await this.P.read()).addresses.keys
    const allowed = (rkid: string): any => (Object.hasOwn(keys, rkid) && typeof keys[rkid]?.label === 'string' ? { status: 'live', label: keys[rkid].label } : { status: 'unknown' })
    const provider: any = seedKeys(this.P.seed)
    const got: any = await receiveByAgreement(envelope, (rkid: string, epk: Uint8Array) => provider.agree(rkid, epk, allowed))
    return typeof got.document?.type === 'string' ? short(got.document.type) : null
  }

  /** Whether this device's library may take a document of this kind. The main device's library is given every
   *  envelope, also one this device could not open below the holder; a following device keeps such a one. */
  protected mayTake (kind: string | null): boolean { return this.role === 'main' || isMessage(kind) || isAck(kind) }

  /** Whether an acknowledgement for the envelope `hash` may leave this device: it picked the envelope up at the
   *  person's address itself; or it is the main device, the one that picked it up follows, and the document is
   *  none a following device takes (so nobody acknowledged it yet). Read from the disk at every asking. */
  protected owes (d: StationDisk, hash: string): boolean {
    const entries = d.log.filter((e) => e.hash === hash)
    if (entries.some((e) => e.writer === this.name)) return true
    const kind = d.done[hash]?.kind ?? null
    return this.role === 'main' && this.sister.role === 'following' && entries.length > 0 && kind !== null && !isMessage(kind) && !isAck(kind)
  }

  /** Lets the library take one envelope: the first in the log that this device holds and has made nothing of.
   *  Returns its hash, or null when there is none. */
  async process (t: number): Promise<string | null> {
    const d = this.disk.read()
    const entry = d.log.find((e) => d.done[e.hash] === undefined && d.bytes[e.hash] !== undefined)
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

  /** The one way out to the friend. An acknowledgement leaves only where this device owes it; anything else
   *  leaves the main device and no other. What does not leave is held back and noted. */
  protected leave (outbound: any[]): void {
    const d = this.disk.read()
    for (const o of outbound) {
      const kind = short(String(o.type))
      const hash = isAck(kind) ? d.ackOf[o.digest] : undefined
      const may = isAck(kind) ? hash !== undefined && this.owes(d, hash) : this.role === 'main'
      this.notes.push(`${this.name} ${may ? 'gives' : 'holds back'} ${kind}${hash === undefined ? '' : ` for ${hash}`}`)
      if (may && !this.toFriend.some((x) => x.digest === o.digest)) this.toFriend.push(o)
    }
  }

  /** Deposits for the sister: first, where it owes it, what it holds of hers (a postbox is small: if that word
   *  came last, two devices with much to hand on would fill each other's postbox with entries for ever and never
   *  hear that anything arrived); then what she has not said she holds, each of its own entries followed by the
   *  envelope it names, each under its stable name, again at every call. */
  post (): void {
    const d = this.disk.read()
    if (d.owe) {
      const hers = d.log.filter((e) => e.writer === this.sister.name)
      let n = 0
      while (hers.some((e) => e.n === n + 1)) n++
      // (every envelope it holds: also one whose entry has not come yet, and one both picked up)
      this.deposit({ id: `have:${this.name}`, kind: 'have', body: { n, bytes: Object.keys(d.bytes).sort() } })
      const now = this.disk.read()
      now.owe = false
      this.disk.write(now)
    }
    for (const e of d.log.filter((x) => x.writer === this.name)) {
      if (e.n > d.sister.n) this.deposit({ id: e.id, kind: 'entry', body: e })
      if (!d.sister.bytes.includes(e.hash)) this.deposit({ id: e.hash, kind: 'bytes', body: d.bytes[e.hash]! })
    }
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
    if (x?.kind === 'entry') { const e = x.body; return e?.writer === this.sister.name && typeof e.hash === 'string' && Number.isInteger(e.n) && e.id === `${e.writer}.${e.n}` && x.id === e.id }
    if (x?.kind === 'bytes') return isEnvelope(x.body) && hashOf(x.body) === x.id
    return x?.kind === 'have' && Number.isInteger(x.body?.n) && Array.isArray(x.body.bytes) && x.body.bytes.every((b: unknown) => typeof b === 'string')
  }

  private take (d: StationDisk, x: Item): void {
    if (!this.reads(x)) return
    if (x.kind === 'entry') {
      const e = x.body
      if (!d.log.some((k) => k.id === e.id)) d.log.push({ id: e.id, writer: e.writer, n: e.n, hash: e.hash })
      d.owe = true
    } else if (x.kind === 'bytes') {
      d.bytes[x.id] ??= x.body
      d.owe = true
    } else {
      d.sister.n = Math.max(d.sister.n, x.body.n)
      d.sister.bytes = [...new Set([...d.sister.bytes, ...x.body.bytes])].sort()
    }
  }

  /** Drops from its postbox what the disk has (an entry it knows, an envelope it holds, a word it has taken in)
   *  and what it cannot take at all. */
  drop (): void {
    const d = this.disk.read()
    for (const x of this.carrier.peek(this.name)) {
      const has = !this.reads(x) ? true
        : x.kind === 'entry' ? d.log.some((e) => e.id === x.id)
          : x.kind === 'bytes' ? d.bytes[x.id] !== undefined
            : d.sister.n >= x.body.n && x.body.bytes.every((b) => d.sister.bytes.includes(b))
      if (has) this.carrier.drop(this.name, x)
    }
  }
}
