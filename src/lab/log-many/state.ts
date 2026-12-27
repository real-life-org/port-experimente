// What of a holder's state belongs to one relationship (src/lab/log-many/STATE.md). The library can keep its state
// as rows (the logical rows test format of @real-life/trust-protocol 0.52.0: one row per entry of the state's
// maps, one row for each value that stands once for the whole holder). The bench runs everyday acts on a real
// holder over that format and reads from the record store which rows each act wrote: rows of the relationship it
// was about, rows of another relationship, and rows that stand once for the holder. Nothing of the library is
// changed, and nothing is written into the store from outside.
import { createHolder, randomEntropy, seedKeys } from 'rltp-recognition'
import { InMemoryStore, createLogicalHolder, memoryLog } from 'rltp-recognition/testing'

/* eslint-disable @typescript-eslint/no-explicit-any */

export type Outcome = 'yes' | 'no' | 'undetermined'

/** `ahead`: the clock all holders share moves on by so many milliseconds */
export interface World { tick: () => number, n: () => number, ahead: (ms: number) => void }
export function world (): World {
  let clock = Date.parse('2026-10-15T09:00:00Z'), acts = 0
  return { tick: () => (clock += 10_000), n: () => ++acts, ahead: (ms) => { clock += ms } }
}

/** a person on one holder; `stock` where the holder keeps its state as rows */
/** `undelivered`: what A sent that none of the others took, or that was still on its way when the carrying gave up */
export interface Person { h: any, name: string, stock?: any, wrong?: Wrong, undelivered?: string[], mirror?: { rows: Map<string, string>, upTo: number, names: Map<string, { text: string, names: string[] }> } }

const portsOf = (seed: number, genesis: () => Promise<any>): any => {
  let lineage: any
  const real = async (): Promise<any> => (lineage ??= memoryLog(await genesis()))
  return {
    keys: seedKeys(new Uint8Array(64).fill(seed)),
    entropy: randomEntropy(),
    log: { head: async () => (await real()).head(), at: async (g: number) => (await real()).at(g), append: async (e: any, o: any) => (await real()).append(e, o) },
  }
}
/** another person: a holder over the one-value store, founded */
export async function other (W: World, seed: number, name: string): Promise<Person> {
  const store = new InMemoryStore()
  const h: any = await createHolder({ store, ...portsOf(seed, async () => ((await store.read()) as any).state.register.community.genesis) } as any, { modules: [], invariants: true } as any)
  await h.foundPersonalCommunity({ name }, { when: W.tick(), actId: 'found' })
  return { h, name }
}
/** the person whose state is read: a holder over rows, founded */
export async function person (W: World, seed: number, name: string): Promise<Person> {
  let stock: any
  const made = await createLogicalHolder(portsOf(seed, async () => ((await stock.state()) as any).register.community.genesis), { modules: [], invariants: true } as any)
  stock = made.stock
  const h: any = made.holder
  await h.foundPersonalCommunity({ name }, { when: W.tick(), actId: 'found' })
  return { h, name, stock }
}

/** one call into A's holder and what it wrote: the act, the taking in of one document (by the short name of its
 *  type), or a resume */
export interface Call { what: string, wrote: Measured }
export const short = (type: string): string => type.includes('/spec/') ? type.slice(type.lastIndexOf('/spec/') + 6) : type

/** Carries what A sends to the others and what comes back, until nothing moves. A document goes to the first of
 *  the others that does not fail on it; the others accept an encounter they are asked to confirm. Every call into
 *  A's holder on the way is measured on its own and added to `calls`. */
export async function carry (W: World, A: Person, others: readonly Person[], out: any[], calls: Call[] = []): Promise<Call[]> {
  for (let round = 0; round < 30 && out.length; round++) {
    const back: any[] = []
    for (const o of out) {
      let taken = false
      for (const B of others) {
        const got = await B.h.receive(o.envelope, W.tick())
        if (got.disposition === 'failed') continue
        back.push(...(got.outbound ?? []))
        taken = true
        break
      }
      if (!taken) (A.undelivered ??= []).push(short(o.type))
    }
    for (const B of others) {
      const p = (await B.h.prompts()).find((x: any) => x.kind === 'encounter-confirm')
      if (p) back.push(...(await B.h.decide(p.id, 'accept', { when: W.tick(), actId: 'decide-' + W.n() })).outbound)
      back.push(...(await B.h.resume(W.tick())).outbound)
    }
    out = await taken(W, A, back, calls)
  }
  for (const o of out) (A.undelivered ??= []).push('still on its way: ' + short(o.type))
  return calls
}
/** A takes documents in, one call each, then resumes; returns what A sends */
export async function taken (W: World, A: Person, docs: any[], calls: Call[] = []): Promise<any[]> {
  const out: any[] = []
  for (const o of docs) calls.push({ what: 'take ' + short(o.type), wrote: await measure(A, async () => { out.push(...((await A.h.receive(o.envelope, W.tick())).outbound ?? [])) }) })
  calls.push({ what: 'resume', wrote: await measure(A, async () => { out.push(...(await A.h.resume(W.tick())).outbound) }) })
  return out
}
/** One round of letting what is on its way arrive: A resumes, and what it sends is carried. `quiet`: A's holder
 *  wrote nothing but the counters in it, and everything A sent in it was taken by one of the others. */
export async function round (W: World, A: Person, others: readonly Person[]): Promise<{ calls: Call[], quiet: boolean }> {
  const calls: Call[] = []
  const lost = A.undelivered?.length ?? 0
  await carry(W, A, others, await taken(W, A, [], calls), calls)
  return { calls, quiet: (A.undelivered?.length ?? 0) === lost && calls.every((c) => c.wrote.rows.every((r) => r.kind === 'counter')) }
}
/** Rounds until one is quiet. Returns the calls on the way, and whether it came to a quiet round. */
export async function settle (W: World, A: Person, others: readonly Person[]): Promise<{ calls: Call[], quiet: boolean }> {
  const all: Call[] = []
  for (let n = 0; n < 40; n++) {
    const r = await round(W, A, others)
    all.push(...r.calls)
    if (r.quiet) return { calls: all, quiet: true }
  }
  return { calls: all, quiet: false }
}
export const quiet = async (W: World, A: Person, others: readonly Person[]): Promise<boolean> => (await settle(W, A, others)).quiet
/** an act of A, measured on its own, then all that follows */
export async function acts (W: World, A: Person, others: readonly Person[], what: string, run: () => Promise<any>): Promise<Call[]> {
  let result: any
  const calls: Call[] = [{ what, wrote: await measure(A, async () => { result = await run() }) }]
  if (result?.ok === false) throw new Error(`${what}: ${result.code}`)
  return carry(W, A, others, result?.outbound ?? [], calls)
}
/** what one of the others does reaches A, with all that follows */
export async function reaches (W: World, A: Person, others: readonly Person[], result: any): Promise<Call[]> {
  if (result?.ok === false) throw new Error(`the other side: ${result.code}`)
  const calls: Call[] = []
  return carry(W, A, others, await taken(W, A, result.outbound ?? [], calls), calls)
}
const cardOf = (r: any): unknown => r.events.find((e: any) => e.type === 'encounter.shown').card
/** A scans B's card, and both come to hold each other. Returns A's id of the contact. */
export async function meet (W: World, A: Person, B: Person, known: readonly Person[] = []): Promise<string> {
  const before = new Set((await A.h.contacts()).map((c: any) => c.id))
  const shown = await B.h.show({ when: W.tick(), actId: 'show-' + W.n(), name: B.name })
  const scan = await A.h.scan(cardOf(shown), { when: W.tick(), actId: 'scan-' + W.n(), name: A.name })
  await carry(W, A, [B, ...known], scan.outbound)
  const made = (await A.h.contacts()).map((c: any) => c.id).filter((id: string) => !before.has(id))
  if (made.length !== 1) throw new Error(`the encounter made ${made.length} contacts`)
  return made[0]
}

// ── reading the rows ─────────────────────────────────────────────────────

/** the path of a row: the part of the state it belongs to, then the key of the entry (none for a row that stands
 *  once for the holder) */
export type Path = string[]
const ROW = 'r/'
export const pathOf = (key: string): Path | null => key.startsWith(ROW) ? JSON.parse(Buffer.from(key.slice(ROW.length), 'base64url').toString('utf8')) : null

/** every row of the stock, by key */
export async function rows (A: Person): Promise<Map<string, string>> {
  const conn = A.stock.connect()
  const all = new Map<string, string>()
  let after: string | undefined
  for (;;) {
    const r: any = await conn.scan({ from: ROW, to: 'r0', limit: 200, ...(after ? { after } : {}) })
    if (!r.ok) throw new Error('the stock changed while it was read')
    for (const row of r.rows) all.set(row.key, row.value)
    if (!r.more) return all
    after = r.rows.at(-1).key
  }
}

/** The rows of the stock as the bench follows them: read whole once, then brought up to date from the keys every
 *  commit since named. */
async function upToDate (A: Person): Promise<Map<string, string>> {
  if (!A.mirror) A.mirror = { rows: await rows(A), upTo: A.stock.calls.length, names: new Map() }
  const m = A.mirror
  const keys = new Set<string>()
  for (const c of A.stock.calls.slice(m.upTo)) if (c.op === 'commit') for (const k of [...c.put, ...c.del]) if (k.startsWith(ROW)) keys.add(k)
  m.upTo = A.stock.calls.length
  if (keys.size === 0) return m.rows
  const conn = A.stock.connect()
  const list = [...keys]
  for (const k of list) m.rows.delete(k)
  for (let i = 0; i < list.length; i += 50) {
    const got: any = await conn.get(list.slice(i, i + 50))
    if (!got.ok) throw new Error('the stock changed while it was read')
    for (const row of got.rows) m.rows.set(row.key, row.value)
  }
  return m.rows
}

/** The names of every contact: its id, the ids of its relationships, and of each of their tuples every text the
 *  tuple carries at its top (its label, its address, the other side's anchor and key). Read from the rows of the
 *  holder's own state. */
export async function everyone (A: Person): Promise<Record<string, string[]>> {
  const all = await upToDate(A)
  const cache = A.mirror!.names
  const rel = new Map<string, string[]>()
  const contacts: [string, string[]][] = []
  for (const [key, text] of all) {
    const p = pathOf(key)
    if (!p || p.length !== 2) continue
    if (p[0] === 'contacts') contacts.push([p[1]!, JSON.parse(text).relIds])
    if (p[0] !== 'relationships') continue
    let hit = cache.get(key)
    if (!hit || hit.text !== text) {
      hit = { text, names: (JSON.parse(text).tuples ?? []).flatMap((t: any) => Object.values(t)).filter((x: unknown) => typeof x === 'string') }
      cache.set(key, hit)
    }
    rel.set(p[1]!, hit.names)
  }
  const out: Record<string, string[]> = {}
  for (const [id, relIds] of contacts) out[id] = [...new Set([id, ...relIds, ...relIds.flatMap((r) => rel.get(r) ?? [])].filter((x) => x.length >= 16))].sort()
  return out
}

export type Kind =
  /** written by every commit: the number of the commit and the highest time seen */
  | 'counter'
  /** a value that stands once for the whole holder */
  | 'single'
  /** the row that says a map of the state is empty: written when its last entry goes, removed when its first comes */
  | 'marker'
  /** an entry that names contacts, or none */
  | 'entry'

/** Where an entry says whose it is: for each part of the state, whether its key is a reference to a contact, a
 *  relationship or a tuple (`key`: the first segment as a whole, or what follows its last colon, as in a duty,
 *  which is keyed by its kind and whom it is for), and the fields of its value that hold such a reference.
 *  Nothing else counts. A key the caller or the other side chose (the id of an act, of a message, of a document)
 *  is no reference, and neither is a card, a list of members or a text somebody wrote, whatever it contains.
 *  Every part of the state a run writes entries of stands here, those without a reference too (`{}`): an entry
 *  of a part that is not listed is not read at all, `measure` refuses it. */
export const REFERENCES: Readonly<Record<string, { readonly key?: 'whole' | 'after the last colon', readonly fields?: readonly string[] }>> = {
  contacts: { key: 'whole' },
  relationships: { key: 'whole' },
  'messages.rates': { key: 'whole' },
  'messages.records': { key: 'whole' },
  'openings.led': { key: 'whole' },
  'recognition.anchors': { key: 'whole' },
  duties: { key: 'after the last colon' },
  acts: { fields: ['$.events[].contactId', '$.events[].relationshipId'] },
  effects: { fields: ['$.ack.recipient.contactId'] },
  outbox: { fields: ['$.recipient.contactId'] },
  'messages.inbox': { fields: ['$.tuple'] },
  'encounter.records': { fields: ['$.relId'] },
  // keyed by an address or a label of a tuple; a tuple that is no contact's yet has such entries too
  'addresses.keys': { key: 'whole' },
  'register.pairNonces': { key: 'whole' },
  // no reference to a contact
  'encounter.challenges': {},
}
/** every text of a value with the place it stands at: `$`, `.field` for a member, `[]` for an element */
function leaves (v: unknown, at = '$', out: [string, string][] = []): [string, string][] {
  if (typeof v === 'string') out.push([at, v])
  else if (Array.isArray(v)) for (const x of v) leaves(x, at + '[]', out)
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) leaves(x, `${at}.${k}`, out)
  return out
}
const parsed = (text: string | undefined): unknown => { try { return text === undefined ? null : JSON.parse(text) } catch { return null } }

export interface Written {
  path: Path
  kind: Kind
  /** an entry: the contacts it names, in its key or in a reference field of its value before or after the act */
  names: string[]
  /** put, or removed */
  gone: boolean
  /** UTF-8 bytes of the row as written (0 when removed) */
  bytes: number
}
export interface Measured { commits: number, bytes: number, rows: Written[] }

const COUNTERS = new Set(['commitSeq', 'lastWhen'])
/** the parts of the state for which a row with a key was ever written in this stock */
function mapsOf (A: Person): Set<string> {
  const maps = new Set<string>()
  for (const c of A.stock.calls) if (c.op === 'commit') for (const k of c.put) { const p = pathOf(k); if (p && p.length > 1) maps.add(p[0]!) }
  return maps
}
export interface Wrong {
  /** a row is read by its key alone, not by its reference fields */
  keyOnly?: boolean
  /** any segment of any key that is a name counts, and what follows any colon in it */
  anyKey?: boolean
  /** a name anywhere in a row's text counts */
  anyText?: boolean
  /** rows that were removed are left out */
  noRemoved?: boolean
  /** a row that says a map is empty is taken as a value of the holder */
  markersAsSingle?: boolean
}

/** Runs something on A's holder and reads which rows it wrote: every commit between the start and the end, each
 *  row once. `who`: the names of the contacts (taken before and after, so that a contact the act makes or removes
 *  has names). A part of the state is a map if a row with a key was ever written for it in this stock. */
export async function measure (A: Person, run: () => Promise<void>, wrong: Wrong = A.wrong ?? {}): Promise<Measured> {
  const whoBefore = await everyone(A)
  const mark = A.stock.calls.length
  const kept = new Map(A.mirror!.rows)
  await run()
  const touchedKeys = new Set<string>(A.stock.calls.slice(mark).flatMap((c: any) => c.op === 'commit' ? [...c.put, ...c.del] : []))
  const before = new Map([...touchedKeys].filter((k) => kept.has(k)).map((k) => [k, kept.get(k)!]))
  // a contact's names before and after: a relationship the act took from a contact that stays is still its name
  const whoAfter = await everyone(A)
  const who: Record<string, string[]> = {}
  for (const c of new Set([...Object.keys(whoBefore), ...Object.keys(whoAfter)])) who[c] = [...new Set([...(whoBefore[c] ?? []), ...(whoAfter[c] ?? [])])].sort()
  const after = A.mirror!.rows
  const commits = A.stock.calls.slice(mark).filter((c: any) => c.op === 'commit')
  const count = commits.length
  const bytes = commits.reduce((n: number, c: any) => n + (c.bytes ?? 0), 0)
  const maps = mapsOf(A)
  const touched = new Map<string, boolean>()
  for (const c of commits) {
    for (const k of c.put) touched.set(k, false)
    for (const k of c.del) touched.set(k, true)
  }
  const out: Written[] = []
  for (const [key] of touched) {
    const path = pathOf(key)
    if (!path) continue
    const gone = !after.has(key)
    if (gone && wrong.noRemoved) continue
    const ref = REFERENCES[path[0]!]
    if (path.length > 1 && !ref) throw new Error(`an entry of ${path[0]}: the bench has no reading for that part of the state`)
    const said = new Set<string>()
    const first = path[1] ?? ''
    if (ref?.key === 'whole') said.add(first)
    if (ref?.key === 'after the last colon') said.add(first.slice(first.lastIndexOf(':') + 1))
    if (wrong.anyKey) for (const seg of path.slice(1)) for (const [i] of seg.split(':').entries()) said.add(seg.split(':').slice(i).join(':'))
    const fields = wrong.keyOnly ? [] : ref?.fields ?? []
    for (const text of [before.get(key), after.get(key)]) for (const [at, leaf] of leaves(parsed(text))) if (fields.includes(at)) said.add(leaf)
    const whole = wrong.anyText ? [before.get(key) ?? '', after.get(key) ?? ''].join('\n') : ''
    const kind: Kind = path.length > 1 ? 'entry' : COUNTERS.has(path[0]!) ? 'counter' : maps.has(path[0]!) && !wrong.markersAsSingle ? 'marker' : 'single'
    const names = kind === 'entry' ? Object.keys(who).filter((c) => who[c]!.some((n) => said.has(n) || (whole !== '' && whole.includes(n)))).sort() : []
    out.push({ path, kind, names, gone, bytes: gone ? 0 : Buffer.byteLength(after.get(key)!, 'utf8') })
  }
  out.sort((x, y) => JSON.stringify(x.path) < JSON.stringify(y.path) ? -1 : 1)
  return { commits: count, bytes, rows: out }
}

/** What an act about one contact wrote, sorted: the values of the holder it wrote (`single`), the maps that went
 *  between empty and not empty (`markers`), and its entries by whom they name: the contact alone (`own`), another
 *  contact (`others`, by part of the state), nobody (`unnamed`, by part of the state). */
export interface Sorted { single: string[], markers: string[], own: number, others: string[], unnamed: string[] }
export function sorted (m: Measured, contact: string): Sorted {
  const parts = (rs: Written[]): string[] => [...new Set(rs.map((r) => r.path[0]!))].sort()
  const entries = m.rows.filter((r) => r.kind === 'entry')
  return {
    single: parts(m.rows.filter((r) => r.kind === 'single')),
    markers: parts(m.rows.filter((r) => r.kind === 'marker')),
    own: entries.filter((r) => r.names.length === 1 && r.names[0] === contact).length,
    others: parts(entries.filter((r) => r.names.some((n) => n !== contact))),
    unnamed: parts(entries.filter((r) => r.names.length === 0)),
  }
}

/** Did the act stay inside the relationship? `no`: it wrote a value of the holder other than the two counters, or
 *  an entry that names another contact. `undetermined`: it did neither, and wrote an entry that names no contact,
 *  so the bench cannot say whose it is. `yes` otherwise. */
export function inside (m: Measured, contact: string): Outcome {
  const s = sorted(m, contact)
  if (s.single.length > 0 || s.others.length > 0) return 'no'
  return s.unnamed.length > 0 ? 'undetermined' : 'yes'
}

/** several calls read as one: every row once, as the last call that wrote it left it */
export function together (calls: readonly Call[]): Measured {
  const byPath = new Map<string, Written>()
  for (const c of calls) for (const r of c.wrote.rows) byPath.set(JSON.stringify(r.path), r)
  return { commits: calls.reduce((n, c) => n + c.wrote.commits, 0), bytes: calls.reduce((n, c) => n + c.wrote.bytes, 0), rows: [...byPath.values()] }
}

/** the UTF-8 bytes of each value that stands once for the holder (a map that never had an entry in this stock
 *  shows here as a value of two bytes) */
export async function singles (A: Person): Promise<Record<string, number>> {
  const all = await rows(A)
  const maps = mapsOf(A)
  const out: Record<string, number> = {}
  for (const [k, v] of all) { const p = pathOf(k); if (p && p.length === 1 && !maps.has(p[0]!)) out[p[0]!] = Buffer.byteLength(v, 'utf8') }
  return out
}
