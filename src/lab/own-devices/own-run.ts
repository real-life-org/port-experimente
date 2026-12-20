// Runs the cases of own-cases.ts against the rule of own-rule.ts and keeps a
// record of every step: what was done, what was seen, what was expected. The
// verdict of a case is made from the record alone, and the table of OWN.md is
// written from it (write-own.ts).
import { ALL, apply, empty, type Checks, type Out, type State } from './own-rule'
import { type Case, type Seen } from './own-cases'

export interface Line { case: string, step: number, did: string, saw: Seen, expected: Seen, met: boolean, the?: string }
export interface Verdict { case: string, passed: boolean, first?: { step: number, what: string }, lines: Line[], end: State }

const seen = (o: Out): Seen => ({ answer: o.answer, wrote: [...o.wrote], handed: [...o.handed] })
const eq = (a: Seen, b: Seen): boolean => JSON.stringify(a) === JSON.stringify(b)
/** what differs between what was seen and what was expected, first difference first */
function differ (saw: Seen, expected: Seen): string {
  if (saw.answer !== expected.answer) return `the answer was "${saw.answer}", not "${expected.answer}"`
  if (JSON.stringify(saw.wrote) !== JSON.stringify(expected.wrote)) return `wrote [${saw.wrote.join('; ')}], not [${expected.wrote.join('; ')}]`
  return `handed [${saw.handed.join('; ')}], not [${expected.handed.join('; ')}]`
}

export function run (c: Case, checks: Checks = ALL): Verdict {
  let st = empty()
  for (const s of c.start) st = apply(st, s, checks).state
  const lines: Line[] = []
  let first: Verdict['first']
  for (const [i, step] of c.steps.entries()) {
    const r = apply(st, step.do, checks)
    const saw = seen(r.out)
    const met = eq(saw, step.see)
    lines.push({ case: c.id, step: i, did: describe(step.do), saw, expected: step.see, met, ...(step.the ? { the: step.the } : {}) })
    if (!met && !first) first = { step: i, what: differ(saw, step.see) }
    st = r.state
  }
  if (!c.steps.some((s) => s.the)) first ??= { step: -1, what: 'the case names no transition it is about' }
  return { case: c.id, passed: first === undefined, ...(first ? { first } : {}), lines, end: st }
}

export function describe (s: Case['steps'][number]['do']): string {
  switch (s.t) {
    case 'open': return s.as ? `open as ${s.as.installation} (${s.as.role})` : 'open as a single holder'
    case 'stock': return `stock ${s.stock.rev}`
    case 'send': return `send ${s.act} to ${s.contact}`
    case 'fetch': return `fetch ${s.fetch}: ${s.doc.kind} ${s.doc.digest} for ${s.doc.toKey}`
    case 'released': return `release of ${s.fetch} answered ${s.answer}`
    case 'read': return `read ${s.act}`
    case 'act': return `act ${s.name}`
    default: return s.t
  }
}
