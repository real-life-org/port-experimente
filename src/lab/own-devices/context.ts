// The contact stock of a second device (own-devices/CONTEXT.md): what a
// laptop needs from the phone to exchange messages, as a stand-in beside the
// published library (`rltp-context` = @real-life/trust-protocol 0.51.0).
//
// The earlier benches of this folder started the second device as a copy of
// the phone's whole store. This one starts it from an EMPTY holder over the
// same seed and gives it only named parts of the phone's state, the contact
// stock. Everything else in the laptop's store is the laptop's own. The
// library has neither an export nor an import; the bench reads the phone's
// store, writes the laptop's store beside the laptop's holder and opens the
// holder anew. That is a second writer on a store, which only a bench may be.
import { seedKeys, createHolder } from 'rltp-context'
import { InMemoryStore, memoryLog } from 'rltp-context/testing'

/* eslint-disable @typescript-eslint/no-explicit-any */
export type Person = { h: any, store: InMemoryStore, fill: number, read: () => Promise<any> }

export const T0 = Date.parse('2026-10-15T09:00:00Z')
let clock = T0 + 5_000_000
export const tick = (n = 10_000): number => (clock += n)
let acts = 0
export const at = (extra: Record<string, unknown> = {}): any => ({ when: tick(), actId: 'act-' + (++acts), ...extra })
export const ev = (r: any, type: string): any[] => (r.events ?? []).filter((e: any) => e.type === type)
export const ok = (r: any): any => { if (r.ok !== true) throw new Error('refused: ' + JSON.stringify(r).slice(0, 300)); return r }
export const short = (type: string): string => type.slice(type.lastIndexOf('/spec/') + 6)
export const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x))

/** The lineage log of a person's community: one replica for all devices of
 *  the person here. It exists once the community is founded. */
const logs = new Map<number, any>()
const genesisOf = new Map<number, string>()
function logOf (fill: number): any {
  const real = (): any => {
    if (!logs.has(fill)) {
      const g = genesisOf.get(fill)
      if (!g) throw new Error('the log was asked before the community was founded')
      logs.set(fill, memoryLog(g))
    }
    return logs.get(fill)
  }
  return { head: () => real().head(), at: (g: number) => real().at(g), append: (e: any, o: any) => real().append(e, o) }
}

/** A fresh start for a run that is to be repeated in one process: the clock, the act counter and the logs of
 *  the persons are as at the beginning. Holders made before it must not be used after it. */
export function reset (): void { clock = T0 + 5_000_000; acts = 0; logs.clear(); genesisOf.clear() }

/** A holder over `store` and the seed of person `fill`. Opening it again over
 *  the same store is a restart of the device. */
export async function over (fill: number, store: InMemoryStore): Promise<Person> {
  const h = await createHolder({ store, keys: seedKeys(new Uint8Array(64).fill(fill)), log: logOf(fill) } as any, { modules: [], invariants: true } as any)
  return { h, store, fill, read: async () => ((await store.read()) as any).state }
}

/** A person who founded its personal community as the application does. */
export async function mk (fill: number): Promise<Person> {
  const p = await over(fill, new InMemoryStore())
  ok(await p.h.foundPersonalCommunity({ name: 'P' + fill }, at()))
  genesisOf.set(fill, (await p.read()).register.community.genesis)
  return p
}

/** A copy of a person at this moment, for a trial that must not touch the original. */
export async function copyOf (p: Person): Promise<Person> {
  const store = new InMemoryStore()
  await store.commit(null, clone(await p.read()))
  return over(p.fill, store)
}

/** Delivers among distinct holders until nothing moves (setup only). */
export async function settle (people: Person[], outbound: any[] = []): Promise<void> {
  const out = [...outbound]
  for (let r = 0; r < 12; r++) {
    const when = tick()
    for (const p of people) out.push(...(await p.h.resume(when)).outbound)
    if (!out.length) break
    while (out.length) {
      const o = out.shift()
      for (const to of people) {
        if (!Object.hasOwn((await to.read()).addresses.keys, o.envelope.rkid)) continue
        const got = await to.h.receive(o.envelope, tick())
        if (got.disposition === 'unique' || got.disposition === 'duplicate-known') out.push(...got.outbound)
        break
      }
    }
  }
}

/** Two persons meet: the whole ceremony, settled. Returns each side's contact id. */
export async function met (A: Person, B: Person, carrier?: { a: any, b: any }): Promise<{ a: string, b: string }> {
  const shown = ok(await B.h.show(at({ name: 'Bea', ...(carrier ? { carrier: carrier.b } : {}) })))
  const sc = ok(await A.h.scan(ev(shown, 'encounter.shown')[0].card, at({ name: 'Al', ...(carrier ? { carrier: carrier.a } : {}) })))
  const bundle = sc.outbound.find((o: any) => short(o.type).startsWith('encounter-bundle/'))
  const got = await B.h.receive(bundle.envelope, tick())
  const prompt = (await B.h.prompts()).find((p: any) => p.kind === 'encounter-confirm')
  const d = ok(await B.h.decide(prompt.id, 'accept', at()))
  await settle([A, B], [...got.outbound, ...d.outbound])
  for (let i = 0; i < 6; i++) await settle([A, B])
  return { a: ev(sc, 'contact.added')[0].contactId, b: ev(got, 'contact.added')[0].contactId }
}

/** One message each way, so that both ends hold the channel as ready. */
export async function warm (A: Person, a: string, B: Person, b: string): Promise<void> {
  await settle([A, B], ok(await A.h.sendMessage(a, 'first', at())).outbound)
  await settle([A, B], ok(await B.h.sendMessage(b, 'first back', at())).outbound)
}

// ── the contact stock ───────────────────────────────────────────────────

/** The parts of the phone's state without which a message did not go both
 *  ways: the smallest set, found by trying every subset (tests, "each part
 *  is needed"). A path names a top-level slice or one member of it. */
export const NEEDED = ['contacts', 'relationships', 'addresses', 'messages.ready', 'entryOrder'] as const
/** The contact stock: the needed parts and the phone's blocks. Without the
 *  blocks a message still goes, also to and from a contact the phone blocked
 *  (tests, "a block"). */
export const STOCK = [...NEEDED, 'messages.blocked'] as const
/** The parts the laptop's own work was seen to write (tests, "what the laptop writes"). */
export const OWN = ['commitSeq', 'lastWhen', 'acts', 'outbox', 'effects', 'messages.rates', 'messages.records', 'messages.inbox'] as const
/** The other parts of the state, for the trials that take parts away. */
export const OTHER = ['register', 'groups', 'encounter', 'profile', 'duties', 'effects', 'outbox', 'acts', 'rotations', 'joining', 'sharedConnect', 'prompts', 'logins', 'own', 'messages.records', 'messages.rates', 'messages.inbox'] as const

export const get = (o: any, path: string): any => path.split('.').reduce((x, k) => x?.[k], o)
export function set (o: any, path: string, v: any): void {
  const ks = path.split('.'); const last = ks.pop() as string
  let x = o; for (const k of ks) x = x[k]
  x[last] = v
}

export interface Stock { rev: bigint, parts: Record<string, any> }

/** The phone's contact stock as it stands, read in one reading of its store.
 *  Its revision is the phone's commit sequence at that reading: it rises with
 *  every commit of the phone and never falls. */
export async function stockOf (phone: Person, paths: readonly string[] = STOCK): Promise<Stock> {
  const st = await phone.read()
  return { rev: BigInt(st.commitSeq), parts: Object.fromEntries(paths.map((p) => [p, clone(get(st, p))])) }
}

export type Taken = 'applied' | 'older' | 'same' | 'conflict' | 'incomplete'

/** What the laptop keeps beside its store about the stock in place. The bench writes it after the store, as a
 *  second write: a process that ends between the two finds the store ahead of this note. */
export interface Note { rev: string, held: string, heldReady: string[] }
export interface Disk { store: InMemoryStore, note: Note | null }

/** key order is no difference */
export function sorted (x: any): any {
  if (Array.isArray(x)) return x.map(sorted)
  if (x && typeof x === 'object') return Object.fromEntries(Object.keys(x).sort().map((k) => [k, sorted(x[k])]))
  return x
}
/** the own pair labels of the channels a stock holds as open (not retired) */
const openLabels = (parts: Record<string, any>): Set<string> => new Set(Object.values(parts.relationships ?? {}).flatMap((r: any) => r.tuples.filter((t: any) => !t.deactivated).map((t: any) => t.ownPairLabel)))

/** The second device. Its holder starts empty; `take` puts a stock of the
 *  phone in place of the one before and opens the holder anew. The rule of
 *  the bench:
 *   - a stock older than the one in place does nothing; the same revision
 *     with other content is a conflict and does nothing (compared with the
 *     stock last taken, not with what the laptop made of it since);
 *   - readiness the laptop earned itself (a channel on which it took a
 *     message before the phone's stock said "ready") stays for exactly that
 *     channel, as long as the new stock still holds the channel open; it is
 *     never passed on to another channel;
 *   - `force` is there only to show what the rule prevents.
 *  The revision in place, the stock last taken and with it what the laptop
 *  earned are noted beside the store, in a second write after the store's. */
export class Laptop {
  h: any
  rev: bigint | null = null
  private held: string | null = null
  private heldReady: string[] = []
  readonly store: InMemoryStore
  private constructor (readonly fill: number, readonly disk: Disk, h: any) {
    this.h = h; this.store = disk.store
    if (disk.note) { this.rev = BigInt(disk.note.rev); this.held = disk.note.held; this.heldReady = [...disk.note.heldReady] }
  }

  static async start (fill: number): Promise<Laptop> { return Laptop.over(fill, { store: new InMemoryStore(), note: null }) }

  /** A laptop over what is on its disk: after the process was lost, this is all there is. */
  static async over (fill: number, disk: Disk): Promise<Laptop> { return new Laptop(fill, disk, (await over(fill, disk.store)).h) }

  read = async (): Promise<any> => ((await this.store.read()) as any).state

  /** Opens the holder anew over the same store: a restart of the holder. */
  async reopen (): Promise<void> { this.h = (await over(this.fill, this.store)).h }

  /** A stock that lacks a part of STOCK is not taken, before anything else is asked of it. `trial`: a stock
   *  of other parts, for the runs that take parts away. `lostAfterStore`: the process ends after the store was
   *  written and before the note was. */
  async take (stock: Stock, opts: { force?: boolean, trial?: boolean, lostAfterStore?: boolean } = {}): Promise<Taken> {
    if (!opts.trial && STOCK.some((p) => !Object.hasOwn(stock.parts, p))) return 'incomplete'
    const text = JSON.stringify(sorted(stock.parts))
    if (!opts.force && this.rev !== null) {
      if (stock.rev < this.rev) return 'older'
      if (stock.rev === this.rev) return text === this.held ? 'same' : 'conflict'
    }
    const cur = (await this.store.read()) as any
    const next = clone(cur.state)
    // what the laptop holds as ready beyond the stock last taken, it earned itself
    const earned = (cur.state.messages.ready as string[]).filter((l) => !this.heldReady.includes(l))
    for (const [path, value] of Object.entries(stock.parts)) set(next, path, clone(value))
    if (Object.hasOwn(stock.parts, 'messages.ready') && !opts.force) {
      const open = openLabels(stock.parts)
      const ready = stock.parts['messages.ready'] as string[]
      next.messages.ready = [...ready, ...earned.filter((l) => open.has(l) && !ready.includes(l))]
    }
    const c = await this.store.commit(cur.version, next)
    if ((c as any).ok === false) throw new Error('the bench could not write the laptop\'s store')
    if (opts.lostAfterStore) return 'applied'
    this.rev = stock.rev; this.held = text; this.heldReady = [...(stock.parts['messages.ready'] ?? [])]
    this.disk.note = { rev: String(this.rev), held: text, heldReady: [...this.heldReady] }
    await this.reopen()
    return 'applied'
  }
}

// ── one exchange, with what each end said ───────────────────────────────

export interface Exchange {
  out?: any[]                  // everything the receiving holder handed out
  sent: boolean
  refusal?: string
  digest?: string
  envelope?: any
  receiver?: string            // the receiving holder's disposition
  reason?: string
  shown?: boolean              // the receiver raised message.received
  ack?: string                 // the sender's disposition for the acknowledgement
  status?: string              // the sender's delivery status afterwards
}

/** `from` writes to its contact `c`; `to` is given the envelope; the
 *  acknowledgement, where there is one, goes back. Each end is any holder. */
export async function exchange (from: { h: any }, c: string, to: { h: any }, text: string): Promise<Exchange> {
  const s = await from.h.sendMessage(c, text, at())
  if (!s.ok) return { sent: false, refusal: s.code }
  const digest = ev(s, 'message.sent')[0].digest
  const envelope = s.outbound[0].envelope
  const g = await to.h.receive(envelope, tick())
  const out: Exchange = { sent: true, digest, envelope, receiver: g.disposition, reason: g.reason, shown: ev(g, 'message.received').length === 1, out: g.outbound ?? [] }
  const ackOut = (g.outbound ?? []).find((o: any) => short(o.type).startsWith('delivery-ack/'))
  if (ackOut) out.ack = (await from.h.receive(ackOut.envelope, tick())).disposition
  out.status = (await from.h.deliveryStatus(digest)).items?.[0]?.status
  return out
}
/** an exchange that went through whole */
export const went = (x: Exchange): boolean => x.sent && x.receiver === 'unique' && x.shown === true && x.ack === 'unique' && x.status === 'delivered'

/** The paths (to depth two) at which two states differ. */
export function differs (a: any, b: any): string[] {
  const out: string[] = []
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if (JSON.stringify(sorted(a[k])) === JSON.stringify(sorted(b[k]))) continue
    const [x, y] = [a[k], b[k]]
    if (x && y && typeof x === 'object' && typeof y === 'object' && !Array.isArray(x) && !Array.isArray(y) && ['messages'].includes(k)) {
      for (const m of new Set([...Object.keys(x), ...Object.keys(y)])) if (JSON.stringify(sorted(x[m])) !== JSON.stringify(sorted(y[m]))) out.push(`${k}.${m}`)
    } else out.push(k)
  }
  return out.sort()
}
