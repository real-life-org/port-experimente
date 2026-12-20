// Runs the cases of own-cases.ts against the rule of own-rule.ts and keeps a
// record of every step, the start's too: what was done, what was seen, what
// was expected, and whether the durable state changed. The verdict is made
// from the record alone (`judge`), and the table of OWN.md is written from it
// (write-own.ts).
//
// Beside the expectation of each step the record is held to two things the
// expectations cannot bend:
//   - a step that says it wrote nothing changed nothing durable, and a step
//     that says it wrote changed something;
//   - once an acknowledgement for a message was answered "delivered", or a
//     write said a send was stopped, no later step hands that message out.
import { ALL, apply, durable, empty, type Checks, type Out, type State, type Step } from './own-rule'
import { type Case, type Seen } from './own-cases'

export interface Line { case: string, part: 'start' | 'step', step: number, did: Step, saw: Seen, expected: Seen, changed: boolean, the?: string }
export interface Fault { part: 'start' | 'step', step: number, what: string }
export interface Verdict { case: string, passed: boolean, faults: Fault[], first?: Fault, lines: Line[], end: State }

const seen = (o: Out): Seen => ({ answer: o.answer, wrote: [...o.wrote], handed: [...o.handed] })
/** what differs between what was seen and what was expected, first difference first */
export function differ (saw: Seen, expected: Seen): string | null {
  if (saw.answer !== expected.answer) return `the answer was "${saw.answer}", not "${expected.answer}"`
  if (JSON.stringify(saw.wrote) !== JSON.stringify(expected.wrote)) return `wrote [${saw.wrote.join('; ')}], not [${expected.wrote.join('; ')}]`
  if (JSON.stringify(saw.handed) !== JSON.stringify(expected.handed)) return `handed [${saw.handed.join('; ')}], not [${expected.handed.join('; ')}]`
  return null
}

/** The record of a case: every step applied, nothing judged. */
export function record (c: Case, checks: Checks = ALL): { lines: Line[], end: State } {
  let st = empty()
  const lines: Line[] = []
  for (const part of ['start', 'step'] as const) {
    for (const [i, step] of (part === 'start' ? c.start : c.steps).entries()) {
      const r = apply(st, step.do, checks)
      lines.push({ case: c.id, part, step: i, did: step.do, saw: seen(r.out), expected: step.see, changed: durable(r.state) !== durable(st), ...(step.the ? { the: step.the } : {}) })
      st = r.state
    }
  }
  return { lines, end: st }
}

/** The verdict from a record, in the order of the record. Nothing here asks the rule. */
export function judge (c: Case, lines: Line[]): Fault[] {
  const faults: Fault[] = []
  const expectedSteps = c.start.length + c.steps.length
  if (lines.length !== expectedSteps) faults.push({ part: 'step', step: -1, what: `the record has ${lines.length} lines for ${expectedSteps} steps` })
  const ended = new Map<string, string>()                    // a message's digest → why it is not to be handed out any more
  const act = new Map<string, string>()                      // act → the digest of its message, as first handed out
  for (const l of lines) {
    const at = { part: l.part, step: l.step }
    const d = differ(l.saw, l.expected)
    if (d) faults.push({ ...at, what: d })
    if ((l.saw.wrote.length > 0) !== l.changed) faults.push({ ...at, what: l.changed ? 'the durable state changed and no row was written' : 'rows were written and the durable state did not change' })
    for (const h of l.saw.handed) {
      const m = /^message (\S+) → /.exec(h)
      if (m && ended.has(m[1]!)) faults.push({ ...at, what: `a message was handed out that was ${ended.get(m[1]!)}: ${h}` })
    }
    if (l.did.t === 'send') { const m = /^message (\S+) → /.exec(l.saw.handed[0] ?? ''); if (m) act.set(l.did.act, m[1]!) }
    if (l.did.t === 'fetch' && l.did.doc.kind === 'ack' && l.saw.answer === 'delivered') ended.set(l.did.doc.ref, 'delivered')
    for (const w of l.saw.wrote) { const m = /^send (\S+) stopped: /.exec(w); if (m && act.has(m[1]!)) ended.set(act.get(m[1]!)!, 'stopped') }
  }
  const carried = new Set(lines.filter((l) => l.part === 'step' && l.the).map((l) => l.the as string))
  for (const id of Object.keys(c.needs)) if (!carried.has(id)) faults.push({ part: 'step', step: -1, what: `no step carries the transition "${id}"` })
  for (const id of carried) if (!Object.hasOwn(c.needs, id)) faults.push({ part: 'step', step: -1, what: `a step names the transition "${id}", which the case does not need` })
  if (!Object.keys(c.needs).length) faults.push({ part: 'step', step: -1, what: 'the case names no transition it is about' })
  return faults
}

export function run (c: Case, checks: Checks = ALL): Verdict {
  const { lines, end } = record(c, checks)
  const faults = judge(c, lines)
  return { case: c.id, passed: faults.length === 0, faults, ...(faults[0] ? { first: faults[0] } : {}), lines, end }
}

export function describe (s: Step): string {
  switch (s.t) {
    case 'open': return s.as ? `open as ${s.as.installation} of ${s.as.admission}/${s.as.generation} (${s.as.role})` : 'open as a single holder'
    case 'stock': return `stock ${s.stock.rev}: ${s.stock.contacts.length} contact(s), ${s.stock.rels.map((r) => `${r.id}${r.blocked ? ' blocked' : ''} [${r.channels.map((c) => `${c.label} ${c.open ? 'open' : 'ended'}${c.released ? '' : ' not released'}${c.ready ? '' : ' not ready'}${c.keyHeld ? '' : ' key let go'}`).join(', ')}]`).join(', ')}`
    case 'send': return `send ${s.act} to ${s.contact}: "${s.text}"`
    case 'fetch': return `fetch ${s.fetch}: ${s.doc.kind} ${s.doc.digest} for ${s.doc.toKey} from ${s.doc.fromKey}${s.doc.kind === 'ack' ? ` naming ${s.doc.ref}` : s.doc.kind === 'message' ? ` (${s.doc.mid}: "${s.doc.body}")` : ''}`
    case 'released': return `the release of ${s.fetch} ${s.digest} is answered: ${s.answer}`
    case 'read': return `read ${s.act}: ${s.lines.join(', ')}`
    case 'act': return `act ${s.name}`
    default: return s.t
  }
}
