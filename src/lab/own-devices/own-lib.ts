// The whole run of the model (own-cases.ts, case "whole"), tried step by step
// against the published library (`rltp-context` = @real-life/trust-protocol
// 0.51.0) as a second system (own-devices/OWN.md, "against the published
// library").
//
// The library has no second device: no installation, no role, no import of a
// contact stock, no pickup and no release. The bench of CONTEXT.md gives a
// laptop holder the phone's stock from outside; that is a precondition here
// and is marked as the bench's, never as something the library did.
//
// Every step is run through `Lib`, which notes each call at the holder with
// what it was given and what it gave. What was seen is put into the model's
// words and identities by a map that is filled only from what the calls
// returned (a real digest stands for the model's digest of the same thing).
// The verdict is made afterwards, from the two records (`compare`):
//   fulfilled                 every observation the model's step asks for was made and is the same
//   differs                   an observation was made and is another
//   not executable there      the library has no way to do the step, or a part of it; the parts seen are named
import { CASES } from './own-cases'
import { run as runModel, type Line } from './own-run'
import { dig, pair, showHand, type Hand, type Step } from './own-rule'
import { at, ev, Laptop, met, mk, short, stockOf, tick, warm, type Person } from './context'

/* eslint-disable @typescript-eslint/no-explicit-any */
export interface Call { on: 'laptop' | 'friend' | 'bench', call: string, gave: string }
/** what was seen at a step, in the model's words; a part that is not there was not looked for or has no way */
export interface LibLine { step: number, calls: Call[], answer?: string, handed?: Hand[], rows: string[], none?: string }
export type Verdict = 'fulfilled' | 'differs' | 'not executable there'
export interface Aspect { what: 'answer' | 'handed' | 'wrote', model: string, lib?: string, verdict: Verdict, why?: string }
export interface Compared { step: number, did: Step, verdict: Verdict, aspects: Aspect[] }

const NO = {
  made: 'the library has no installation, admission or role: a holder opens over an empty store as what it is',
  stock: 'the library has no import of a contact stock; the bench wrote the laptop\'s store from outside (CONTEXT.md)',
  release: 'the holder knows no pickup and no release; the mediator\'s answer is the adapter\'s',
  read: 'the library has no mark of reading over lines that stay; taking messages removes them from the inbox',
  entry: 'the library keeps no numbered entries of the device\'s own',
  content: 'the library keeps no contents by their digest',
  debt: 'the library knows no sister device to owe anything',
  outcome: 'not to be read from the holder; a second receive would show it and would be another step',
  owed: 'not read from the state here; whether it is handed out again shows at the resume',
  earned: 'the library holds readiness as one list: what the device earned itself cannot be told from what the stock said',
} as const
/** why a row of the model has no observation at the library, by how the row begins; a row not here is looked for */
const ROWS: Array<[string, string]> = [['installation ', NO.made], ['stock ', NO.stock], ['task release ', NO.release], ['entry ', NO.entry], ['content ', NO.content], ['debt to the sister', NO.debt], ['outcome of ', NO.outcome], ['ack owed for ', NO.owed], ['earned ', NO.earned]]

/** The whole case, run at the library. Throws on anything unexpected: that is an error of the bench, not a verdict. */
export async function runLib (): Promise<{ lines: LibLine[], unknown: string[] }> {
  const whole = CASES.find((c) => c.id === 'whole')!
  // the precondition, by real holders: the phone and a friend met and wrote each other once
  const phone = await mk(1), friend = await mk(2)
  const ids = await met(phone, friend)
  await warm(phone, ids.a, friend, ids.b)
  const friendKeys = new Set(Object.keys((await friend.read()).addresses.keys))

  const names = new Map<string, string>()          // a real digest or id → the model's name for it
  const unknown: string[] = []
  const name = (real: string): string => names.get(real) ?? (unknown.push(real), `unknown ${real}`)
  const key = (rkid: string): string => (friendKeys.has(rkid) ? 'peer-1' : (unknown.push(rkid), 'a key that is not the friend\'s'))
  const acks = new Map<string, string>()           // the digest of an acknowledgement this device made → the model's document it is for
  const sentEnvelope = new Map<string, any>()      // the model's digest of a message of this device → its real envelope
  const actOf = new Map<string, string>()          // the model's digest of a message of this device → its act
  const hand = (o: any): Hand => {
    const type = short(o.type)
    if (type.startsWith('delivery-ack/')) return { what: 'ack', doc: acks.get(o.digest) ?? name(o.digest), to: key(o.envelope.rkid) }
    if (type.startsWith('message/')) return { what: 'message', doc: name(o.digest), to: key(o.envelope.rkid) }
    return { what: 'work', doc: `${type} ${name(o.digest)}`, to: key(o.envelope.rkid) }
  }

  let L: Laptop | undefined
  const lines: LibLine[] = []
  for (const [step, s] of whole.steps.entries()) {
    const calls: Call[] = []
    const line: LibLine = { step, calls, rows: [] }
    const lap = async (call: string, f: (h: any) => Promise<any>, brief: (r: any) => string): Promise<any> => {
      try { const r = await f(L!.h); calls.push({ on: 'laptop', call, gave: brief(r) }); return r } catch (e) { calls.push({ on: 'laptop', call, gave: `threw: ${(e as Error).message}` }); return { threw: (e as Error).message } }
    }
    const d = s.do
    if (d.t === 'open') {
      if (!L) { L = await Laptop.start(1); calls.push({ on: 'bench', call: 'createHolder over an empty store, with the phone\'s seed', gave: 'a holder' }) } else {
        await L.reopen(); calls.push({ on: 'laptop', call: 'createHolder over the same store', gave: 'a holder' })
        line.answer = L.h.closed ? 'not open' : 'opened'
      }
    } else if (d.t === 'stock') {
      const took = await L!.take(await stockOf(phone))
      calls.push({ on: 'bench', call: 'the phone\'s stock written into the laptop\'s store, the holder opened anew', gave: took })
      line.none = NO.stock
    } else if (d.t === 'send') {
      const r = await lap('sendMessage', (h) => h.sendMessage(d.contact === 'c-F' ? ids.a : d.contact, d.text, at()), (x) => (x.ok ? `ok, ${x.outbound.length} outbound` : `refused: ${x.code}`))
      if (r.threw !== undefined) { line.answer = r.threw === 'the holder was closed' ? 'not open' : `threw: ${r.threw}`; line.handed = [] } else if (!r.ok) { line.answer = `refused: ${r.code}`; line.handed = [] } else {
        const model = dig('message', d.act, 'peer-1'), real = ev(r, 'message.sent')[0].digest
        names.set(real, model); sentEnvelope.set(model, r.outbound[0].envelope); actOf.set(model, d.act)
        line.answer = 'sent'; line.handed = r.outbound.map(hand)
        if (Object.hasOwn((await L!.read()).outbox, real)) line.rows.push(`send ${d.act}`)
      }
    } else if (d.t === 'fetch' && d.doc.kind === 'ack') {
      const doc = d.doc
      // the input is made by the real counterpart: the friend takes the message and acknowledges it
      const env = sentEnvelope.get(doc.ref); if (!env) throw new Error('the bench has no message for this acknowledgement')
      const g = await friend.h.receive(env, tick()); calls.push({ on: 'friend', call: 'receive (the message of this device)', gave: g.disposition })
      const ack = g.outbound.find((o: any) => short(o.type).startsWith('delivery-ack/')); if (!ack) throw new Error('the friend gave no acknowledgement')
      names.set(ack.digest, doc.digest)
      const r = await lap('receive', (h) => h.receive(ack.envelope, tick()), (x) => `${x.disposition}${x.reason ? ` (${x.reason})` : ''}, events: ${(x.events ?? []).map((e: any) => `${e.type}${e.status ? ' ' + e.status : ''}`).join(', ') || 'none'}`)
      const status = ev(r, 'delivery.status').find((e: any) => name(e.digest) === doc.ref)
      line.answer = r.disposition === 'unique' && status?.status === 'delivered' ? 'delivered' : `${r.disposition}${status ? ', status ' + status.status : ''}`
      line.handed = (r.outbound ?? []).map(hand)
      const real = [...names].find(([, m]) => m === doc.ref)![0]
      const st = await lap('deliveryStatus', (h) => h.deliveryStatus(real), (x) => x.items?.[0]?.status ?? 'nothing')
      if (st.items?.[0]?.status === 'delivered') line.rows.push(`send ${actOf.get(doc.ref)} ended: delivered`)
    } else if (d.t === 'fetch' && d.doc.kind === 'message') {
      const doc = d.doc
      const m = await friend.h.sendMessage(ids.b, doc.body, at()); if (!m.ok) throw new Error('the friend could not send')
      calls.push({ on: 'friend', call: 'sendMessage', gave: 'ok' })
      const real = ev(m, 'message.sent')[0].digest; names.set(real, doc.digest)
      const r = await lap('receive', (h) => h.receive(m.outbound[0].envelope, tick()), (x) => `${x.disposition}${x.reason ? ` (${x.reason})` : ''}, events: ${(x.events ?? []).map((e: any) => e.type).join(', ') || 'none'}`)
      for (const o of r.outbound ?? []) if (short(o.type).startsWith('delivery-ack/')) acks.set(o.digest, doc.digest)
      line.answer = r.disposition === 'unique' && ev(r, 'message.received').length === 1 ? 'taken' : r.disposition
      line.handed = (r.outbound ?? []).map(hand)
      const records = (await L!.read()).messages.records
      const labels = Object.keys(records)
      const inbox = await lap('inbox', (h) => h.inbox(), (x) => `${x.length} line(s)`)
      const mine = inbox.find((i: any) => i.id === real)
      if (labels.length === 1 && mine && records[labels[0]!][mine.mid]) line.rows.push(`done ${pair('pair/1', doc.mid)}`)
    } else if (d.t === 'released') { line.none = NO.release } else if (d.t === 'read') { line.none = NO.read } else if (d.t === 'restart') {
      await lap('close', (h) => h.close(), () => 'closed')
      line.answer = L!.h.closed ? 'down' : 'still open'
    } else if (d.t === 'resume') {
      // far enough on that every retry that runs is due
      const r = await lap('resume', (h) => h.resume(tick(100_000_000)), (x) => `${x.outbound.length} outbound`)
      line.answer = r.threw === undefined ? 'resumed' : `threw: ${r.threw}`
      line.handed = (r.outbound ?? []).map(hand)
    } else throw new Error(`the bench has no way to try "${d.t}"`)
    lines.push(line)
  }
  return { lines, unknown }
}

const hands = (h: Hand[]): string => h.map(showHand).join('; ') || 'nothing'

/** The verdict for one step, from the model's line and the library's. */
export function compare (model: Line, lib: LibLine): Compared {
  const aspects: Aspect[] = []
  const first = model.did.t === 'open' && model.saw.answer === 'made'
  const answerNo = lib.none ?? (first ? NO.made : undefined)
  if (lib.answer !== undefined && !answerNo) aspects.push({ what: 'answer', model: model.saw.answer, lib: lib.answer, verdict: lib.answer === model.saw.answer ? 'fulfilled' : 'differs' })
  else aspects.push({ what: 'answer', model: model.saw.answer, verdict: 'not executable there', why: answerNo ?? 'no answer was seen' })
  // what goes to the carrier, in order, without the releases; each release by itself
  const plain = model.saw.handed.filter((h) => h.what !== 'release')
  if (lib.none) { if (plain.length) aspects.push({ what: 'handed', model: hands(plain), verdict: 'not executable there', why: lib.none }) } else if (lib.handed !== undefined) aspects.push({ what: 'handed', model: hands(plain), lib: hands(lib.handed), verdict: JSON.stringify(plain) === JSON.stringify(lib.handed) ? 'fulfilled' : 'differs' })
  else if (plain.length) aspects.push({ what: 'handed', model: hands(plain), verdict: 'not executable there', why: 'nothing handed out was seen' })
  for (const h of model.saw.handed) if (h.what === 'release') aspects.push({ what: 'handed', model: showHand(h), verdict: 'not executable there', why: NO.release })
  for (const row of model.saw.wrote) {
    const no = lib.none ?? ROWS.find(([start]) => row.startsWith(start))?.[1]
    if (no) aspects.push({ what: 'wrote', model: row, verdict: 'not executable there', why: no })
    else aspects.push({ what: 'wrote', model: row, ...(lib.rows.includes(row) ? { lib: row, verdict: 'fulfilled' as const } : { lib: 'not seen in the state', verdict: 'differs' as const }) })
  }
  const verdict: Verdict = aspects.some((a) => a.verdict === 'differs') ? 'differs' : aspects.every((a) => a.verdict === 'fulfilled') ? 'fulfilled' : 'not executable there'
  return { step: lib.step, did: model.did, verdict, aspects }
}

/** Held to the library's record by itself: after a message of this device was answered "delivered", it is not
 *  handed out again. Returns what breaks that. */
export function after (lines: LibLine[]): string[] {
  const ended = new Set<string>(), faults: string[] = []
  const whole = CASES.find((c) => c.id === 'whole')!
  for (const l of lines) {
    for (const h of l.handed ?? []) if (h.what === 'message' && ended.has(h.doc)) faults.push(`step ${l.step}: ${showHand(h)} was handed out after it was delivered`)
    const d = whole.steps[l.step]!.do
    if (d.t === 'fetch' && d.doc.kind === 'ack' && l.answer === 'delivered') ended.add(d.doc.ref)
  }
  return faults
}

export async function compared (): Promise<{ steps: Compared[], lib: LibLine[], unknown: string[], after: string[] }> {
  const whole = CASES.find((c) => c.id === 'whole')!
  const model = runModel(whole)
  if (!model.passed) throw new Error('the model\'s own run of the whole case does not pass')
  const { lines, unknown } = await runLib()
  if (lines.length !== model.lines.length) throw new Error('the library\'s record does not have a line for every step')
  return { steps: model.lines.map((m, i) => compare(m, lines[i]!)), lib: lines, unknown, after: after(lines) }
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
  out.push(`Held to the library's record by itself: ${c.after.length ? c.after.join('; ') : 'no message of the device was handed out after it was answered "delivered"'}. Identities that could not be put into the model's names: ${c.unknown.length || 'none'}.`)
  return out.join('\n') + '\n'
}
