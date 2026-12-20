// The whole run of the model (own-cases.ts, case "whole"), tried step by step
// against the published library (`rltp-context` = @real-life/trust-protocol
// 0.51.0) as a second system (own-devices/OWN.md, "against the published
// library").
//
// The library has none of what the model adds for a second device: no
// installation with a role, no import of a contact stock, no pickup and no
// release. The bench of CONTEXT.md gives a
// laptop holder the phone's stock from outside; that is a precondition here
// and is marked as the bench's, never as something the library did.
//
// Every step is run through `Lib`, which notes each call at the holder with
// what it gave, where the call is made, and every commit of the laptop's
// store with the parts it changed. A real digest gets the model's name only
// where the call's arguments, its events, its outbound and the state agree
// on it, and a name is given once: a real id with two names, or a name with
// two real ids, is refused. Keys are the two keys of the one channel, read
// from the stock in place before anything is sent.
// The verdict is made afterwards, from the two records (`compare`):
//   fulfilled                 every observation the model's step asks for was made and is the same
//   differs                   an observation was made and is another
//   not executable there      the library has no way to do the step, or a part of it; the parts seen are named
import { digestDoc } from 'rltp-context'
import { CASES } from './own-cases'
import { run as runModel, type Line } from './own-run'
import { dig, pair, showHand, type Hand, type Step } from './own-rule'
import { at, clone, copyOf, differs, ev, Laptop, met, mk, reset, short, stockOf, tick, warm } from './context'

/* eslint-disable @typescript-eslint/no-explicit-any */
/** A call that was really made: at a holder's own method, or a commit of the laptop's store. */
export interface Call { on: 'laptop' | 'friend' | 'bench' | 'laptop store', call: string, gave: string }
/** what was seen at a step, in the model's words. `kept`: further things the step was held to at the library,
 *  each with whether it was so; one that was not makes the step differ. `delivered`: the model's name of the
 *  message whose delivery the library reported in this step. */
export interface LibLine { step: number, calls: Call[], answer?: string, handed?: Hand[], rows: string[], kept: Array<{ what: string, ok: boolean }>, none?: string, delivered?: string }
export type Verdict = 'fulfilled' | 'differs' | 'not executable there'
export interface Aspect { what: 'answer' | 'handed' | 'wrote' | 'kept', model: string, lib?: string, verdict: Verdict, why?: string }
export interface Compared { step: number, did: Step, verdict: Verdict, aspects: Aspect[] }
/** For trying the bench itself: what a real call is given, what it gives back, what the bench reads of the
 *  laptop's state, and something done before a step, can each be bent. Nothing in the bench uses this. */
export interface Tamper {
  args?: (on: string, call: string, args: any[]) => any[]
  gave?: (on: string, call: string, result: any, step: number, world: { phone: any, friend: any, ids: { a: string, b: string } }) => any
  state?: (step: number, state: any) => any
  before?: (step: number, laptop: Laptop) => Promise<void>
  twice?: string
}

const NO = {
  made: 'the library has no installation, admission or role: a holder opens over an empty store as what it is',
  stock: 'the library has no import of a contact stock; the bench wrote the laptop\'s store from outside (CONTEXT.md)',
  release: 'the holder knows no pickup and no release; the mediator\'s answer is the adapter\'s',
  read: 'the library has no mark of reading over lines that stay; taking messages removes them from the inbox',
  entry: 'the library keeps no numbered entries of the device\'s own (a line in the inbox or a record in the outbox has no place)',
  content: 'the library has no separate store of contents by their digest like the model\'s (the inbox holds the body of a message under the digest of its document)',
  debt: 'the library has no debt to a sister device in the form the model has',
  outcome: 'the holder keeps a trace of each document it worked on, which names no outcome such as "delivered" or "taken"; the trace itself is looked for',
  earned: 'the library holds readiness as one list, and the stock in place said "ready" already: what the device earned itself cannot be told apart here',
} as const
/** why a row of the model has no observation at the library, by how the row begins; a row not here is looked for */
const ROWS: Array<[string, string]> = [['installation ', NO.made], ['stock ', NO.stock], ['task release ', NO.release], ['entry ', NO.entry], ['content ', NO.content], ['debt to the sister', NO.debt], ['outcome of ', NO.outcome], ['earned ', NO.earned]]

const brief = (call: string, r: any): string => {
  if (r === undefined) return 'done'
  if (Array.isArray(r)) return `${r.length} item(s)`
  if (call === 'sendMessage') return r.ok ? `ok, ${r.outbound.length} outbound` : `refused: ${r.code}`
  if (call === 'receive') return `${r.disposition}${r.reason ? ` (${r.reason})` : ''}, events: ${(r.events ?? []).map((e: any) => `${e.type}${e.status ? ' ' + e.status : ''}`).join(', ') || 'none'}, ${(r.outbound ?? []).length} outbound`
  if (call === 'resume') return `${r.outbound.length} outbound`
  if (call === 'deliveryStatus') return `${r.items?.length ?? 0} item(s)${r.items?.[0] ? ': ' + r.items[0].status : ''}`
  return 'a result'
}

/** The whole case, run at the library. Throws on anything the bench did not expect of itself or of its
 *  preconditions: that is an error of the bench, not a verdict. What the library does otherwise than the model
 *  comes out as an observation that differs. */
export async function runLib (tamper: Tamper = {}): Promise<{ lines: LibLine[] }> {
  const whole = CASES.find((c) => c.id === 'whole')!
  reset()
  // the precondition, by real holders: the phone and a friend met and wrote each other once
  const phone = await mk(1), friend = await mk(2)
  const ids = await met(phone, friend)
  await warm(phone, ids.a, friend, ids.b)

  let step = -1
  let calls: Call[] = []
  const lastArgs = new Map<string, any[]>()        // what a holder's method was really given, last time
  /** every call at a holder's own method is noted where it is made, with what it really gave */
  const watch = (h: any, on: 'laptop' | 'friend'): any => {
    const w: any = {}
    for (const prop of Object.keys(h)) {
      const v = h[prop]
      if (typeof v !== 'function') { Object.defineProperty(w, prop, { get: () => h[prop] }); continue }
      w[prop] = async (...args: any[]) => {
        const given = tamper.args ? tamper.args(on, prop, args) : args
        lastArgs.set(`${on}.${prop}`, given)
        try {
          let r = await v.apply(h, given)
          calls.push({ on, call: prop, gave: brief(prop, r) })
          if (tamper.twice === prop && on === 'laptop') { await v.apply(h, given); calls.push({ on, call: prop, gave: 'made a second time' }) }
          if (tamper.gave) r = await tamper.gave(on, prop, r, step, { phone: phone.h, friend: friend.h, ids })
          return r
        } catch (e) { calls.push({ on, call: prop, gave: `threw: ${(e as Error).message}` }); throw e }
      }
    }
    return w
  }
  const F = watch(friend.h, 'friend')
  let L: Laptop | undefined
  let H: any
  const open = async (first: boolean): Promise<void> => {
    if (first) {
      L = await Laptop.start(1)
      const commit = L.store.commit.bind(L.store)
      // every commit of the laptop's store, with the parts of the state it changed
      ;(L.store as any).commit = async (version: any, next: any) => {
        const was = ((await L!.store.read()) as any).state
        const r = await commit(version, next)
        calls.push({ on: 'laptop store', call: 'commit', gave: (r as any).ok === false ? 'refused' : `changed: ${differs(was, next).join(', ') || 'nothing'}` })
        return r
      }
    } else await L!.reopen()
    H = watch(L!.h, 'laptop')
  }
  const read = async (): Promise<any> => { const st = await L!.read(); return tamper.state ? tamper.state(step, clone(st)) : st }

  // real ↔ model names, one to one: a second name for a real id, or a second real id for a name, is refused
  const names = new Map<string, string>(), reals = new Map<string, string>()
  const bind = (real: string, model: string): boolean => {
    if ((names.has(real) && names.get(real) !== model) || (reals.has(model) && reals.get(model) !== real)) return false
    names.set(real, model); reals.set(model, real); return true
  }
  const name = (real: string): string => names.get(real) ?? `something the bench has no name for (${real.slice(0, 12)}…)`
  // the ground of the one channel, read from the laptop once the stock is in place
  let ground: { label: string, ownKey: string, peerKey: string } | undefined
  const key = (rkid: string): string => (rkid === ground?.peerKey ? 'peer-1' : rkid === ground?.ownKey ? 'own-1' : 'another key')
  /** Which message of the friend an acknowledgement is for, found apart from where it came out: a copy of the
   *  friend is given the envelope, and the message that then reads as delivered there, and did not before, is
   *  the one. The friend itself is not touched. */
  const acknowledges = async (envelope: any, digest: string): Promise<string> => {
    const copy = await copyOf(friend)
    const mine = [...reals].filter(([model]) => model.startsWith('d["doc"'))
    const status = async (real: string): Promise<string | undefined> => { const items = (await copy.h.deliveryStatus(real)).items ?? []; return items.length === 1 && items[0].digest === real ? items[0].status : undefined }
    const before = new Map<string, string | undefined>()
    for (const [, real] of mine) before.set(real, await status(real))
    const got = await copy.h.receive(envelope, tick())
    calls.push({ on: 'bench', call: 'a copy of the friend is given the acknowledgement', gave: got.disposition })
    const now: string[] = []
    for (const [model, real] of mine) if (before.get(real) !== 'delivered' && (await status(real)) === 'delivered') now.push(model)
    if (got.digest !== digest) return 'a document with another digest than the one it was given out under'
    return got.disposition === 'unique' && now.length === 1 ? now[0]! : 'no message of the friend that the bench knows'
  }
  const hand = async (o: any): Promise<Hand> => {
    const type = short(o.type), n = name(o.digest)
    if (type.startsWith('delivery-ack/')) {
      // two things must agree: what the friend's copy takes it for, and the name its digest was given from the state
      const doc = await acknowledges(o.envelope, o.digest)
      return { what: 'ack', doc: n === `the acknowledgement for ${doc}` ? doc : `${doc}, under a digest that stands for ${n}`, to: key(o.envelope.rkid) }
    }
    if (type.startsWith('message/')) return { what: 'message', doc: n, to: key(o.envelope.rkid) }
    return { what: 'work', doc: `${type} ${n}`, to: key(o.envelope.rkid) }
  }
  const sentEnvelope = new Map<string, { envelope: any, text: string, act: string, mid: string }>()   // the model's digest of a message of this device
  const all = (...oks: boolean[]): boolean => oks.every(Boolean)
  /** the holder was really asked to send what the model's step says */
  const asked = (d: Extract<Step, { t: 'send' }>, actId: string): { what: string, ok: boolean } => { const a = lastArgs.get('laptop.sendMessage') ?? []; return { what: `the holder was asked to send "${d.text}" to ${d.contact}`, ok: a[0] === (d.contact === 'c-F' ? ids.a : d.contact) && a[1] === d.text && a[2]?.actId === actId } }
  let line4: { id: string, mid: string, contactId: string, text: string, blocked: boolean } | undefined

  const lines: LibLine[] = []
  for (const [i, s] of whole.steps.entries()) {
    step = i; calls = []
    if (tamper.before && L) await tamper.before(i, L)
    const line: LibLine = { step: i, calls, rows: [], kept: [] }
    const d = s.do
    if (d.t === 'open') {
      if (!L) { await open(true); calls.push({ on: 'bench', call: 'createHolder over an empty store, with the phone\'s seed', gave: 'a holder' }) } else {
        await open(false); calls.push({ on: 'bench', call: 'createHolder over the same store', gave: 'a holder' })
        line.answer = L.h.closed ? 'not open' : 'opened'
        // what stood before the holder went down still stands: the line received, the delivered send, the acknowledgement owed
        const st = await read()
        const inbox = await H.inbox()
        for (const [model, real] of reals) {
          if (model.startsWith('the acknowledgement for ')) { const doc = reals.get(model.slice('the acknowledgement for '.length))!; line.kept.push({ what: `the acknowledgement owed for ${model.slice('the acknowledgement for '.length)} is still owed`, ok: st.effects?.[doc]?.ack?.digest === real && st.effects[doc].ack.sent === false }) }
          if (model.startsWith('d["doc"')) { const now = inbox.filter((x: any) => x.id === real); line.kept.push({ what: `the line of ${model} is in the inbox once, as it was taken`, ok: now.length === 1 && line4?.id === real && all(now[0].mid === line4.mid, now[0].contactId === line4.contactId, now[0].text === line4.text, now[0].blocked === line4.blocked) }) }
          if (model.startsWith('d["message"')) { const ds = await H.deliveryStatus(real); line.kept.push({ what: `the send ${model} still reads as delivered`, ok: ds.items?.length === 1 && ds.items[0].digest === real && ds.items[0].status === 'delivered' }) }
        }
      }
    } else if (d.t === 'stock') {
      const took = await L!.take(await stockOf(phone)); H = watch(L!.h, 'laptop')
      calls.push({ on: 'bench', call: 'the phone\'s stock written into the laptop\'s store, the holder opened anew', gave: took })
      line.none = NO.stock
      const st = await L!.read()
      const rel: any = Object.values(st.relationships).find((r: any) => r.contactId === ids.a)
      const tuple = rel?.tuples.find((t: any) => t.ownPairLabel === rel.activeHead && !t.deactivated)
      const ownKey = Object.entries(st.addresses.keys).find(([, v]: any) => v.label === rel?.activeHead)?.[0]
      if (took !== 'applied' || !tuple || !ownKey) throw new Error('the bench could not put the stock in place or find the channel in it')
      ground = { label: rel.activeHead, ownKey, peerKey: tuple.counterpartKeyAgreement }
    } else if (d.t === 'send') {
      let r: any
      const o = at()                                 // the act of the person: its id stands for the model's act of this step
      const actId: string = o.actId                  // kept apart from the options handed over: they may be changed on the way
      try { r = await H.sendMessage(d.contact === 'c-F' ? ids.a : d.contact, d.text, o) } catch (e) {
        // the one exception the run expects: a holder that is down
        if ((e as Error).message !== 'the holder was closed') throw e
        line.answer = 'not open'; line.handed = []
        line.kept.push(asked(d, actId))
        line.kept.push({ what: 'nothing was written while the holder was down', ok: !calls.some((c) => c.on === 'laptop store') })
      }
      if (r) line.kept.push(asked(d, actId))
      if (r && !r.ok) { line.answer = `refused: ${r.code}`; line.handed = [] } else if (r) {
        const model = dig('message', d.act, 'peer-1')
        const sent = ev(r, 'message.sent'), out = r.outbound
        // one message, the one the event names, to the key of the channel, and held in the outbox under its digest
        const one = all(sent.length === 1, out.length === 1, out[0]?.digest === sent[0]?.digest, sent[0]?.contactId === ids.a, typeof sent[0]?.mid === 'string', out[0]?.recipient?.contactId === ids.a) && bind(sent[0].digest, model)
        line.answer = one ? 'sent' : 'sent, but not as one message the event and the outbound agree on'
        line.handed = await Promise.all(out.map(hand))
        if (one) sentEnvelope.set(model, { envelope: out[0].envelope, text: d.text, act: d.act, mid: sent[0].mid })
        // the send as written: in the outbox under its digest, and under this act with this message id and digest
        const st = one ? await read() : undefined
        const underAct = (st?.acts?.[actId]?.events ?? []).filter((e: any) => e.type === 'message.sent' && e.digest === sent[0].digest && e.mid === sent[0].mid)
        if (st && Object.hasOwn(st.outbox, sent[0].digest) && underAct.length === 1) line.rows.push(`send ${d.act}`)
      }
    } else if (d.t === 'fetch' && d.doc.kind === 'ack') {
      const doc = d.doc
      // the input is made by the real counterpart: the friend takes the message and acknowledges it
      const mine = sentEnvelope.get(doc.ref)
      if (!mine) {
        // the send did not come to a message the bench could name: there is nothing to acknowledge
        line.kept.push({ what: `the friend took ${doc.ref} with the text the model sent and acknowledged it to own-1`, ok: false })
        line.answer = 'no acknowledgement of this message to try'; line.handed = []
      } else {
        const real = reals.get(doc.ref)!
        const g = await F.receive(mine.envelope, tick())
        const got = (await F.inbox()).filter((x: any) => x.id === real)
        const ack = (g.outbound ?? []).filter((o: any) => short(o.type).startsWith('delivery-ack/'))
        // the friend got this message with this text, and its one acknowledgement comes back on the channel's own key
        const input = all(g.disposition === 'unique', g.digest === real, got.length === 1, got[0]?.text === mine.text, got[0]?.mid === mine.mid, got[0]?.contactId === ids.b, ack.length === 1, ack[0]?.envelope.rkid === ground!.ownKey) && bind(ack[0].digest, doc.digest)
        line.kept.push({ what: `the friend took ${doc.ref} with the text the model sent and acknowledged it to own-1`, ok: input })
        if (!input) { line.answer = 'no acknowledgement of this message to try'; line.handed = [] } else {
          const r = await H.receive(ack[0].envelope, tick())
          const status = ev(r, 'delivery.status').filter((e: any) => e.digest === real)
          line.answer = all(r.disposition === 'unique', r.digest === ack[0].digest, status.length === 1, status[0]?.status === 'delivered') ? 'delivered' : `${r.disposition}, with no report that this message was delivered`
          if (line.answer === 'delivered') line.delivered = doc.ref
          { line.handed = []; for (const x of r.outbound ?? []) line.handed.push(await hand(x)) }
          const ds = await H.deliveryStatus(real)
          if (ds.items?.length === 1 && ds.items[0].digest === real && ds.items[0].status === 'delivered') line.rows.push(`send ${mine.act} ended: delivered`)
          line.kept.push({ what: `a trace of the document ${doc.digest} is kept`, ok: Object.hasOwn((await read()).effects ?? {}, ack[0].digest) })
        }
      }
    } else if (d.t === 'fetch' && d.doc.kind === 'message') {
      const doc = d.doc
      const m = await F.sendMessage(ids.b, doc.body, at())
      const sent = m.ok ? ev(m, 'message.sent') : []
      if (!m.ok || sent.length !== 1 || m.outbound.length !== 1 || m.outbound[0].digest !== sent[0].digest || sent[0].contactId !== ids.b || m.outbound[0].envelope.rkid !== ground!.ownKey || !bind(sent[0].digest, doc.digest)) throw new Error('the friend could not make the message for the laptop\'s channel')
      const real = sent[0].digest
      const r = await H.receive(m.outbound[0].envelope, tick())
      const shown = ev(r, 'message.received')
      const inbox = (await H.inbox()).filter((x: any) => x.id === real)
      const st = await read()
      const entry = st.messages.inbox?.[real]
      const record = st.messages.records?.[ground!.label]?.[sent[0].mid]
      // taken: this document, shown once for this contact, with the friend's text, not blocked
      line.answer = all(r.disposition === 'unique', r.digest === real, shown.length === 1, shown[0]?.inboxId === real, shown[0]?.contactId === ids.a, inbox.length === 1, inbox[0]?.contactId === ids.a, inbox[0]?.text === doc.body, inbox[0]?.mid === sent[0].mid, inbox[0]?.blocked === false) ? 'taken' : `${r.disposition}, but not shown as this message of this contact`
      // the completion: a record under the channel and the message's id; the id is named once
      // of the body the inbox holds for this document, on this channel, with the id the friend's send named
      if (record && entry && all(entry.tuple === ground!.label, entry.mid === sent[0].mid, entry.body?.mid === sent[0].mid, record.bodyDigest === await digestDoc(entry.body), record.sentAt === Date.parse(entry.body.sentAt)) && bind(`mid ${sent[0].mid}`, `mid ${doc.mid}`)) line.rows.push(`done ${pair('pair/1', doc.mid)}`)
      if (inbox.length === 1) line4 = { id: inbox[0].id, mid: inbox[0].mid, contactId: inbox[0].contactId, text: inbox[0].text, blocked: inbox[0].blocked }
      // the acknowledgement owed: kept with the document, the one that was given out, not yet reported as sent
      const owed = st.effects?.[real]?.ack
      const out = (r.outbound ?? []).filter((o: any) => short(o.type).startsWith('delivery-ack/'))
      if (owed && owed.sent === false && out.length === 1 && owed.digest === out[0].digest && owed.recipient?.rkid === ground!.ownKey && owed.envelope?.rkid === ground!.peerKey && bind(owed.digest, `the acknowledgement for ${doc.digest}`)) line.rows.push(`ack owed for ${doc.digest}`)
      { line.handed = []; for (const x of r.outbound ?? []) line.handed.push(await hand(x)) }
      line.kept.push({ what: `a trace of the document ${doc.digest} is kept`, ok: Object.hasOwn(st.effects ?? {}, real) })
    } else if (d.t === 'released') { line.none = NO.release } else if (d.t === 'read') { line.none = NO.read } else if (d.t === 'restart') {
      await H.close()
      line.answer = L!.h.closed ? 'down' : 'still open'
    } else if (d.t === 'resume') {
      // far enough on that every retry that runs is due
      const r = await H.resume(tick(100_000_000))
      line.answer = 'resumed'
      { line.handed = []; for (const x of r.outbound ?? []) line.handed.push(await hand(x)) }
      // the givings out of an owed acknowledgement are counted with it: the attempt the library keeps with the document
      const st = await read()
      for (const [model, real] of reals) {
        if (!model.startsWith('the acknowledgement for ')) continue
        const doc = model.slice('the acknowledgement for '.length)
        const owed = st.effects?.[reals.get(doc)!]?.ack
        if (owed?.digest === real && Number.isInteger(owed.attempt)) line.rows.push(`ack for ${doc} given out ${owed.attempt}`)
      }
    } else throw new Error(`the bench has no way to try "${d.t}"`)
    if (!line.none && line.answer === undefined && !(d.t === 'open' && i === 0)) throw new Error(`the bench saw no answer at step ${i}`)
    lines.push(line)
  }
  return { lines }
}

const hands = (h: Hand[]): string => h.map(showHand).join('; ') || 'nothing'

/** The verdict for one step, from the model's line and the library's. */
export function compare (model: Line, lib: LibLine): Compared {
  const aspects: Aspect[] = []
  const first = model.did.t === 'open' && model.saw.answer === 'made'
  const answerNo = lib.none ?? (first ? NO.made : undefined)
  if (lib.answer !== undefined && !answerNo) aspects.push({ what: 'answer', model: model.saw.answer, lib: lib.answer, verdict: lib.answer === model.saw.answer ? 'fulfilled' : 'differs' })
  else if (answerNo) aspects.push({ what: 'answer', model: model.saw.answer, verdict: 'not executable there', why: answerNo })
  else throw new Error(`the library's record has no answer at step ${lib.step} and no reason for it`)
  // what is given out for the carrier, in order, without the releases; each release by itself
  const plain = model.saw.handed.filter((h) => h.what !== 'release')
  if (lib.none) { if (plain.length) aspects.push({ what: 'handed', model: hands(plain), verdict: 'not executable there', why: lib.none }) } else if (lib.handed !== undefined) aspects.push({ what: 'handed', model: hands(plain), lib: hands(lib.handed), verdict: JSON.stringify(plain) === JSON.stringify(lib.handed) ? 'fulfilled' : 'differs' })
  else if (plain.length) throw new Error(`the library's record has no hand-overs at step ${lib.step} and no reason for it`)
  for (const h of model.saw.handed) if (h.what === 'release') aspects.push({ what: 'handed', model: showHand(h), verdict: 'not executable there', why: NO.release })
  for (const row of model.saw.wrote) {
    const no = lib.none ?? ROWS.find(([start]) => row.startsWith(start))?.[1]
    if (no) aspects.push({ what: 'wrote', model: row, verdict: 'not executable there', why: no })
    else aspects.push({ what: 'wrote', model: row, ...(lib.rows.includes(row) ? { lib: row, verdict: 'fulfilled' as const } : { lib: 'not seen in the state', verdict: 'differs' as const }) })
  }
  for (const k of lib.kept) aspects.push({ what: 'kept', model: k.what, lib: k.ok ? 'so' : 'not so', verdict: k.ok ? 'fulfilled' : 'differs' })
  const verdict: Verdict = aspects.some((a) => a.verdict === 'differs') ? 'differs' : aspects.every((a) => a.verdict === 'fulfilled') ? 'fulfilled' : 'not executable there'
  return { step: lib.step, did: model.did, verdict, aspects }
}

/** Held to the library's record by itself: after a message of this device was answered "delivered", it is not
 *  handed out again. Returns what breaks that. */
export function after (lines: LibLine[]): string[] {
  const ended = new Set<string>(), faults: string[] = []
  for (const l of lines) {
    for (const h of l.handed ?? []) if (h.what === 'message' && ended.has(h.doc)) faults.push(`step ${l.step}: ${showHand(h)} was handed out after it was delivered`)
    if (l.delivered) ended.add(l.delivered)
  }
  return faults
}

export async function compared (tamper: Tamper = {}): Promise<{ steps: Compared[], lib: LibLine[], after: string[] }> {
  const whole = CASES.find((c) => c.id === 'whole')!
  const model = runModel(whole)
  if (!model.passed) throw new Error('the model\'s own run of the whole case does not pass')
  const { lines } = await runLib(tamper)
  if (lines.length !== model.lines.length) throw new Error('the library\'s record does not have a line for every step')
  return { steps: model.lines.map((m, i) => compare(m, lines[i]!)), lib: lines, after: after(lines) }
}

const cell = (s: string): string => s.replace(/\|/g, '\\|')

/** The part of OWN.md that is written from this run. */
export async function libTable (): Promise<string> {
  const c = await compared()
  const { describe } = await import('./own-run')
  const out: string[] = ['| Step | Done in the model | At the library | Verdict | Seen and the same | Seen and another | No way there |', '|---|---|---|---|---|---|---|']
  for (const s of c.steps) {
    const of = (v: Verdict): Aspect[] => s.aspects.filter((a) => a.verdict === v)
    const list = (as: Aspect[], f: (a: Aspect) => string): string => as.map(f).join('; ') || ''
    out.push(`| ${s.step} | ${cell(describe(s.did))} | ${cell(c.lib[s.step]!.calls.map((k) => `${k.on}: ${k.call} → ${k.gave}`).join('; ') || 'nothing to call')} | ${s.verdict}${s.verdict === 'not executable there' && of('fulfilled').length ? ` (${of('fulfilled').length} of ${s.aspects.length} seen)` : ''} | ${cell(list(of('fulfilled'), (a) => `${a.what}: ${a.model}`))} | ${cell(list(of('differs'), (a) => `${a.what}: ${a.model}, there: ${a.lib}`))} | ${cell(list(of('not executable there'), (a) => `${a.what}: ${a.model}`))} |`)
  }
  const whys = [...new Set(c.steps.flatMap((s) => s.aspects.flatMap((a) => (a.why ? [a.why] : []))))]
  out.push('', 'Why there is no way, as the bench has it:', '', ...whys.map((w) => `- ${w}`), '')
  out.push(`Held to the library's record by itself: ${c.after.length ? c.after.join('; ') : 'no message of the device was handed out after it was answered "delivered"'} in the steps of this run.`)
  return out.join('\n') + '\n'
}
