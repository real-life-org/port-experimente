// One device of the person over the published library: the holder, the
// log of the person's devices as far as this device knows it, and what the
// application keeps (the conversation and the read mark).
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
import { clk, ok, type Person } from './fixture'

/* eslint-disable @typescript-eslint/no-explicit-any */
export type Body =
  | { kind: 'received', digest: string, envelope: any }   // an envelope this device's library took
  | { kind: 'taken', ids: string[] }                      // the application took these inbox entries over into the conversation
  | { kind: 'read', upTo: number }                        // the human read the conversation up to this place
/** `n`: the place of the entry among its writer's entries */
export type Entry = { id: string, writer: string, n: number, deps: string[], body: Body }
export type Line = { text: string, at: number }
export type Applied = { entry: string | null, outbound: any[], waits?: string, broke?: true }
/** The break a test asks for. Nothing else that throws counts as a break. */
class BrokeOff extends Error {}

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
  private written = 0

  constructor (readonly name: string, readonly P: Person) {}

  private write (body: Body, done: boolean): Entry {
    const count = [...this.entries.values()].filter((e) => e.writer === this.name && e.body.kind === body.kind).length
    const id = `${this.name}.${body.kind}${count ? '#' + (count + 1) : ''}`
    const e: Entry = { id, writer: this.name, n: ++this.written, deps: [...this.entries.keys()].sort(), body }
    this.entries.set(id, e)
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

  /** Applies one entry: of the open ones whose dependencies are applied, the first by name. */
  async step (t: number): Promise<Applied> {
    const id = this.open().find((o) => this.entries.get(o)!.deps.every((d) => this.applied.has(d)))
    if (id === undefined) return { entry: null, outbound: [] }
    const { body } = this.entries.get(id)!
    let outbound: any[] = []
    try {
      if (body.kind === 'received') {
        const got = await this.P.h.receive(body.envelope, clk(this.P, t))
        if (got.disposition !== 'unique' && got.disposition !== 'duplicate-known') return { entry: id, outbound, waits: got.reason ?? got.disposition }
        this.took.add(body.digest)
        // the library hands out its acknowledgement also for an envelope it knows
        outbound = got.outbound
      } else if (body.kind === 'taken') await this.take(body.ids, t)
      else this.mark = Math.max(this.mark, body.upTo)
    } catch (err) {
      if (!(err instanceof BrokeOff)) throw err
      return { entry: id, outbound, broke: true }
    }
    this.applied.add(id)
    await this.arrived(t)
    return { entry: id, outbound }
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
