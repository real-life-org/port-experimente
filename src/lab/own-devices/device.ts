// One device of the person over the published library: the holder, the
// log of the person's devices as far as this device knows it, and what the
// application keeps (the conversation and the read mark); for the logins
// (LOGINS.md) the request it shows and what it found in a sister's entry.
//
// The log here is the smallest thing that carries entries between two
// devices: in memory, unsealed, unsigned. It stands in for the exchange of
// the personal group and is no proposal for it. Two rules of the earlier
// layer (alltag/core.ts) hold here too: first record, then act (what the
// application or the human did is an entry before anything is done about
// it, and every device applies it by the same routine); a step that breaks
// off leaves its entry open, and the next step completes it.
//
// Unlike that layer, every effect has its own call, so a run can look at
// the device between any two of them: learning does not apply, and one
// call applies one entry.
import { readLink } from 'rltp-own-devices/login'
import { clk, ok, type Person } from './fixture'
import { adopt, heldFor, heldLogins, type Adopted, type AdoptPorts, type LoginHint } from './login-adopt'

/* eslint-disable @typescript-eslint/no-explicit-any */
export type Body =
  | { kind: 'received', digest: string, envelope: any }   // an envelope this device's library took
  | { kind: 'taken', ids: string[] }                      // the application took these inbox entries over into the conversation
  | { kind: 'read', upTo: number }                        // the human read the conversation up to this place
  | { kind: 'login', hint: LoginHint }                    // this device holds an identifier toward a service (login-adopt.ts)
  | { kind: 'admitted', device: string, attempt: string } // the person admitted a device: its key, and the attempt it was paired by (PAIRING.md)
/** `n`: the place of the entry among its writer's entries */
export type Entry = { id: string, writer: string, n: number, deps: string[], body: Body }
export type Line = { text: string, at: number }
/** Everything a device holds, at one reading: the holder's state, the log with what was applied, and what the
 *  application keeps. All of it is JSON. `head`: the newest entry it wrote itself; a device that begins from
 *  this does not use it. */
export type Everything = {
  state: unknown, log: Entry[], applied: string[], head: string | null
  app: { conversation: Array<[string, Line]>, mark: number | null, took: string[], other: string | null }
}
/** `disposition`: what the library answered where the entry was an envelope */
export type Applied = { entry: string | null, outbound: any[], waits?: string, broke?: true, disposition?: string }
/** The break a test asks for. Nothing else that throws counts as a break. */
class BrokeOff extends Error {}
const identOf = (hint: LoginHint): unknown => (hint.log[0] as any)?.state?.id
/** What a device with logins needs beside its holder: the ports of the take-over and the wallet's address. */
export type LoginSide = AdoptPorts & { appLink: string }

export class Device {
  readonly entries = new Map<string, Entry>()
  readonly applied = new Set<string>()
  /** the application's conversation: one line per message id */
  readonly conversation = new Map<string, Line>()
  /** the application's read mark: lines up to this place are read */
  mark = -Infinity
  /** the library answered an envelope of this digest as taken (`unique` or `duplicate-known`) */
  readonly took = new Set<string>()
  /** a test sets it: the next take-over breaks off after the conversation line, before the inbox is emptied */
  breakTake = false
  /** how this device judged each entry `login` it applied */
  readonly judged = new Map<string, Adopted>()
  /** a second identifier for a service this device holds one for, named by a sister's entry: a finding, shown */
  other: string | null = null
  /** every hint this device handed to the take-over, and every sister it was told to remove, in their order */
  readonly judging: unknown[] = []
  readonly removals: string[] = []
  /** every request the human said yes to, in their order: also where the device then waited for a word */
  readonly chosen: unknown[] = []
  /** the requests the device shows, each under the name its caller gave it, and the service each is from */
  readonly shown = new Map<string, { request: unknown, service: string }>()
  /** the request shown under no name */
  get asked (): { request: unknown, service: string } | null { return this.shown.get('') ?? null }
  /** the human removed a sister device here; the human said that there is no other device any more */
  removed = false
  recovered = false
  /** what the device said when the human removed a sister: her newest entry it holds, or that it holds none */
  hint: string | null = null
  /** the entries this device wrote itself: by what it did, not by the writer an entry names */
  private readonly own = new Set<string>()
  private written = 0
  /** the attempt this device was paired by, where it began from what another device handed it; and the entries
   *  that were applied in what it was handed: the state it began from is the state after them */
  from: string | null = null
  private readonly came = new Set<string>()

  constructor (readonly name: string, readonly P: Person, private readonly logins?: LoginSide) {}

  private write (body: Body, done: boolean): Entry {
    const count = [...this.entries.values()].filter((e) => e.writer === this.name && e.body.kind === body.kind).length
    const id = `${this.name}.${body.kind}${count ? '#' + (count + 1) : ''}`
    const e: Entry = { id, writer: this.name, n: ++this.written, deps: [...this.entries.keys()].sort(), body }
    this.entries.set(id, e)
    this.own.add(id)
    if (done) this.applied.add(id)
    return e
  }

  private holdsEntryOf (digest: string): boolean {
    return [...this.entries.values()].some((e) => e.body.kind === 'received' && e.body.digest === digest)
  }

  /** An envelope from the carrier. The library takes it; the entry `received` is written unless the log holds
   *  the envelope already. `breakBeforeEntry`: the call breaks off after the library's commit, before the entry.
   *  Returns what the library answers (its delivery acknowledgement), or why it refused. */
  async accept (doc: { digest: string, envelope: any }, t: number, breakBeforeEntry = false): Promise<{ outbound: any[], disposition: 'unique' | 'duplicate-known' } | { refused: string }> {
    const got = await this.P.h.receive(doc.envelope, clk(this.P, t))
    if (got.disposition !== 'unique' && got.disposition !== 'duplicate-known') return { refused: got.reason ?? got.disposition }
    this.took.add(doc.digest)
    if (breakBeforeEntry) return { outbound: got.outbound, disposition: got.disposition }
    // also when the library says `duplicate-known`: an accept that broke off left the entry out
    if (!this.holdsEntryOf(doc.digest)) this.write({ kind: 'received', digest: doc.digest, envelope: doc.envelope }, true)
    await this.arrived(t)
    return { outbound: got.outbound, disposition: got.disposition }
  }

  /** The application takes over what is in the inbox: the entry, open. */
  async noteTaken (): Promise<Entry> {
    const ids = (await this.P.h.inbox()).map((m: any) => m.id).sort()
    if (!ids.length) throw new Error('nothing in the inbox')
    return this.write({ kind: 'taken', ids }, false)
  }

  /** The human reads the conversation: the entry, open. */
  noteRead (): Entry {
    if (!this.conversation.size) throw new Error('nothing to read')
    return this.write({ kind: 'read', upTo: Math.max(...[...this.conversation.values()].map((l) => l.at)) }, false)
  }

  /** Learns the entries of `from` this device lacks. Applies nothing. */
  learn (from: Device): void {
    for (const e of [...from.entries.values()].sort((a, b) => (a.id < b.id ? -1 : 1))) if (!this.entries.has(e.id)) this.entries.set(e.id, e)
  }

  /** The entries this device knows and has not applied. */
  open (): string[] { return [...this.entries.keys()].filter((id) => !this.applied.has(id)).sort() }

  /** The device as it is after its process ended and runs again, over the holder `P`: the log, what was applied
   *  and judged, the finding, the human's words. What it showed (a request) is gone. */
  again (P: Person): Device {
    const D = new Device(this.name, P, this.logins)
    for (const [id, e] of this.entries) D.entries.set(id, e)
    for (const id of this.applied) D.applied.add(id)
    for (const [id, r] of this.judged) D.judged.set(id, r)
    for (const id of this.own) D.own.add(id)
    for (const id of this.came) D.came.add(id)
    for (const [id, l] of this.conversation) D.conversation.set(id, l)
    for (const d of this.took) D.took.add(d)
    Object.assign(D, { mark: this.mark, other: this.other, removed: this.removed, recovered: this.recovered, hint: this.hint, written: this.written, from: this.from })
    return D
  }

  /** The human removes the sister device `writer` here: the device says what it holds of her. */
  remove (writer: string): string {
    this.removed = true
    this.removals.push(writer)
    return (this.hint = this.newestOf(writer) ?? 'none')
  }

  /** Applies one entry: of the open ones whose dependencies are applied, the first by name. An entry `login`
   *  that waits for its service does not hold up the entries after it. */
  async step (t: number): Promise<Applied> {
    let waiting: Applied | null = null
    for (const id of this.open().filter((o) => this.entries.get(o)!.deps.every((d) => this.applied.has(d)))) {
      const r = await this.stepOn(id, t)
      if (r.waits === undefined || this.entries.get(id)!.body.kind !== 'login') return r
      waiting ??= r
    }
    return waiting ?? { entry: null, outbound: [] }
  }

  private async stepOn (id: string, t: number): Promise<Applied> {
    const { body } = this.entries.get(id)!
    let outbound: any[] = [], disposition: string | undefined
    try {
      if (body.kind === 'received') {
        const got = await this.P.h.receive(body.envelope, clk(this.P, t))
        if (got.disposition !== 'unique' && got.disposition !== 'duplicate-known') return { entry: id, outbound, waits: got.reason ?? got.disposition }
        this.took.add(body.digest)
        // the library hands out its acknowledgement also for an envelope it knows
        outbound = got.outbound
        disposition = got.disposition
      } else if (body.kind === 'taken') await this.take(body.ids, t)
      else if (body.kind === 'read') this.mark = Math.max(this.mark, body.upTo)
      else if (body.kind === 'admitted') { /* it says who is a device of the person: nothing to do about it here */ } else {
        // judged once: taken over, held already, a finding, or not taken; only a service out of reach waits
        this.judging.push(body.hint)
        const r = await adopt(this.logins!, body.hint)
        if (r.kind === 'waits') return { entry: id, outbound, waits: r.why }
        if (r.kind === 'other') this.other = r.named
        this.judged.set(id, r)
        this.applied.add(id)
        return { entry: id, outbound }
      }
    } catch (err) {
      if (!(err instanceof BrokeOff)) throw err
      return { entry: id, outbound, broke: true }
    }
    this.applied.add(id)
    await this.arrived(t)
    return { entry: id, outbound, ...(disposition === undefined ? {} : { disposition }) }
  }

  /** Writes the entry `login`, done, for every identifier the state holds and no entry carries that this device
   *  wrote itself or took the identifier from (`adopted`, `same`). An entry that only names the identifier, or
   *  this device as its writer, does not count: it may not carry the log. From the state alone: a device that runs again after a break writes
   *  what is missing, once. What is there is asked after the state was read, with nothing waiting before the write. */
  async noteLogins (): Promise<Entry[]> {
    const held = heldLogins((await this.P.store.read()).state)
    const carries = (e: Entry): boolean => this.own.has(e.id) || this.came.has(e.id) || ['adopted', 'same'].includes(this.judged.get(e.id)?.kind ?? '')
    const known = new Set([...this.entries.values()].flatMap((e) => (e.body.kind === 'login' && carries(e) ? [identOf(e.body.hint)] : [])))
    return held.filter((hint) => !known.has(identOf(hint))).map((hint) => this.write({ kind: 'login', hint }, true))
  }

  /** The person admits a device, paired by `attempt`: the entry, done, once per attempt. */
  noteAdmitted (device: string, attempt: string): Entry | null {
    if ([...this.entries.values()].some((e) => e.body.kind === 'admitted' && e.body.attempt === attempt)) return null
    return this.write({ kind: 'admitted', device, attempt }, true)
  }

  /** Everything this device holds, as it is at one moment: the holder's state is read, then the log and the
   *  application's part are copied with nothing waited for, then the state is read again; where the store moved
   *  in between, once more. (A state read before an envelope was taken, with a log copied after its entry was
   *  written, would be a device that believes it holds a message it does not.) */
  async everything (): Promise<Everything> {
    for (;;) {
      const first = (await this.P.store.read()) as any
      const mine = structuredClone({
        log: [...this.entries.values()], applied: [...this.applied].sort(), head: this.newestOf(this.name),
        app: { conversation: [...this.conversation], mark: Number.isFinite(this.mark) ? this.mark : null, took: [...this.took].sort(), other: this.other },
      })
      const again = (await this.P.store.read()) as any
      if (again.version === first.version) return { state: structuredClone(first.state), ...mine }
    }
  }

  /** Begins from what another device of the person handed over, paired by `attempt`, as the device with the key
   *  `device`. Only a device that holds nothing does, and only where the log it is handed says that this device
   *  was admitted by this attempt. What it wrote itself is nothing: every entry it is handed is another device's. */
  begin (x: Everything, attempt: string, device: string): 'begun' | 'not-admitted' {
    if (!Device.admits(x.log, attempt, device)) return 'not-admitted'
    if (this.from !== null || this.entries.size || this.conversation.size) throw new Error('the device holds something already')
    for (const e of x.log) this.entries.set(e.id, e)
    for (const id of x.applied) { this.applied.add(id); this.came.add(id) }
    for (const [id, line] of x.app.conversation) this.conversation.set(id, line)
    for (const d of x.app.took) this.took.add(d)
    this.mark = x.app.mark ?? -Infinity
    this.other = x.app.other
    this.from = attempt
    return 'begun'
  }

  /** Whether a log says that the device with this key was admitted by this attempt. */
  static admits (log: Entry[], attempt: string, device: string): boolean {
    return Array.isArray(log) && log.some((e) => e?.body?.kind === 'admitted' && e.body.attempt === attempt && e.body.device === device)
  }

  /** The human opens a login link: the request is shown, under `name` (a device may show several). */
  async openLogin (link: string, name = ''): Promise<any> {
    const read = readLink(link, this.logins!.appLink)
    const opened = await this.P.h.login.open(link)
    if (opened.ok && read.ok) this.shown.set(name, { request: opened.request, service: read.did })
    else this.shown.delete(name)
    return opened
  }

  /** The human says yes to the request shown under `name`. After a sister device was removed here, a first
   *  login at a service would write a new identifier, and a second account: it waits for the human's word
   *  (`recovered`), and the request stays shown. */
  async confirmLogin (name = ''): Promise<any> {
    const asked = this.shown.get(name)
    if (asked === undefined) throw new Error('no request is shown')
    this.chosen.push(asked.request)
    if (this.removed && !this.recovered && heldFor((await this.P.store.read()).state, asked.service) === null) return { ok: false, code: 'recover-first' }
    this.shown.delete(name)
    return this.P.h.login.confirm(asked.request)
  }

  /** A message the person's devices took over before it arrived here goes into the conversation on arrival. */
  private async arrived (t: number): Promise<void> {
    const ids = [...this.entries.values()].flatMap((e) => (e.body.kind === 'taken' && this.applied.has(e.id) ? e.body.ids : []))
    if (ids.length) await this.take(ids, t)
  }

  /** Moves the named inbox entries into the conversation, one line per id, then out of the inbox. */
  private async take (ids: string[], t: number): Promise<void> {
    const due = (await this.P.h.inbox()).filter((m: any) => ids.includes(m.id))
    if (!due.length) return
    for (const m of due) this.conversation.set(m.id, { text: m.text, at: m.displayAt })
    if (this.breakTake) { this.breakTake = false; throw new BrokeOff('after the line') }
    ok(await this.P.h.takeMessages(due.map((m: any) => m.id), { when: clk(this.P, t) }))
  }

  /** The newest entry of `writer` this device holds, by the writer's own order. */
  newestOf (writer: string): string | null {
    return [...this.entries.values()].filter((e) => e.writer === writer).sort((a, b) => b.n - a.n)[0]?.id ?? null
  }

  unread (): number { return [...this.conversation.values()].filter((l) => l.at > this.mark).length }
}
