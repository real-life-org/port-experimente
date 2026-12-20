// Every schedule of a small setup of the rule in rule.ts, not a sample. Breadth
// first, so the schedule recorded for a state is a shortest one. Every
// transition is checked before equal states are merged, against what must
// never happen; the requests sent so far are part of the state, so a
// violation stays visible. Every state is also checked against the same rule
// without the wake path (Z3), and from every state the rule's own work is run
// to its end with nothing else happening: it must end, and then what must
// happen is checked.
import { WAKE_ONLY, WAKING, events, inTime, kindOf, rightOf, start, step, type Event, type Out, type Setup, type State } from './rule'

export const keyOf = (s: State): string => JSON.stringify(s)
/** The oracle's own word on which output carries a right (S1), not the rule's flag: every output of a waking act but the
 *  inviter's issue that rides with an acceptance. */
export const carries = (setup: Setup, o: Out): boolean => WAKING.includes(kindOf(setup, o.act)) && !o.id.startsWith('issue')
/** The state without the wake path: what delivery holds (outputs, outbox and its status, frames and their fate at the
 *  mediator, sessions, restarts). */
export const strip = (s: State): State => ({ ...s, spent: {}, jobs: [], requests: [], markFailed: [] })

/** What must never happen, at the step from `prev` to `next`. */
export function never (setup: Setup, prev: State, next: State): string[] {
  const out: string[] = [], per = new Map<string, number>()
  for (const r of next.requests) {
    per.set(rightOf(r.act, r.to), (per.get(rightOf(r.act, r.to)) ?? 0) + 1)
    const f = next.frames.find((x) => x.qid === r.qid), o = f && next.outs.find((x) => x.id === f.out)
    if (!f || !o) { out.push('a request names no frame that was written'); continue }
    if (!WAKING.includes(kindOf(setup, r.act))) out.push('a request for an act that does not wake')
    if (!carries(setup, o) || o.act !== r.act) out.push('a request names a frame that does not carry its act')
    if (f.to !== r.to) out.push('a request names another mailbox than the one its frame went to')
    if (f.m !== r.m) out.push('a request goes to another mediator than the one of the deposit')
    if (f.gen !== r.gen) out.push('a request goes over another session than its frame')
  }
  if ([...per.values()].some((n) => n > 1)) out.push('two requests for one act and mailbox (N2)')
  // a request just sent, against the state it was sent from: the session open and the one its frame went over (S3), the
  // right already marked spent, by exactly this queue id (S2), the act in time (D1). Ending a session afterwards is allowed.
  for (const r of next.requests.slice(prev.requests.length)) {
    const ses = prev.sessions[r.m], f = next.frames.find((x) => x.qid === r.qid), by = prev.spent[rightOf(r.act, r.to)]
    if (!ses?.up || ses.gen !== r.gen || (f && f.gen !== ses.gen)) out.push('a request goes over another session than its frame')
    if (by === undefined) out.push('a request is sent before its right is marked spent (S2)')
    else if (by.qid !== r.qid) out.push('a request names another queue id than the one that spent its right (S2)')
    if (!inTime(kindOf(setup, r.act), prev.clock)) out.push('a contact request asks after its deadline (D1)')
  }
  // a right just spent, against the state it was spent from: the frame's session open and the same, the act in time
  for (const [right, by] of Object.entries(next.spent)) {
    const f = prev.frames.find((x) => x.qid === by.qid), ses = f && prev.sessions[f.m], o = f && prev.outs.find((x) => x.id === f.out)
    if (right in prev.spent || !f || !o) continue
    if (!ses?.up || ses.gen !== f.gen) out.push('a right is spent outside the open session of its frame (S3)')
    if (!inTime(kindOf(setup, o.act), prev.clock)) out.push('a right is spent after its deadline (D1)')
  }
  return out
}

/** What must happen once the rule's work is done, from facts of the world alone, never from the jobs the rule made: a
 *  written frame of a waking act's bearer, whose session is still the open one it went over, whose mark did not fail,
 *  whose act is in time and whose right was still open when it was written, has exactly one request for its act and
 *  mailbox. */
export function owed (setup: Setup, s: State): string[] {
  const out: string[] = [], num = (q: string): number => Number(q.slice(1))
  for (const f of s.frames) {
    const o = s.outs.find((x) => x.id === f.out), ses = s.sessions[f.m]
    if (!o || !carries(setup, o) || !ses?.up || ses.gen !== f.gen || s.markFailed.includes(f.qid)) continue
    const by = s.spent[rightOf(o.act, f.to)]
    if (!inTime(kindOf(setup, o.act), s.clock) || (by !== undefined && by.written < num(f.qid))) continue
    const n = s.requests.filter((r) => r.act === o.act && r.to === f.to).length
    if (n !== 1) out.push(`a first write in a lasting session has ${n} requests`)
  }
  return out
}

/** Z3: in `s`, every event that is not on the wake path can happen exactly when it can without the wake path, and
 *  leaves delivery as it would there; every event on the wake path leaves delivery as it is. */
export function same (setup: Setup, s: State): string[] {
  const plain: Setup = { ...setup, wake: false }, bare = strip(s), out: string[] = []
  for (const e of events(setup, s)) {
    const w = step(setup, s, e)
    if (WAKE_ONLY.some((k) => k in e)) {
      if (w && keyOf(strip(w)) !== keyOf(bare)) out.push(`the wake path changes delivery: ${Object.keys(e)[0]}`)
      continue
    }
    const p = step(plain, bare, e)
    if ((w === null) !== (p === null)) out.push(`${w ? 'the wake path lets delivery do more' : 'the wake path holds delivery back'}: ${Object.keys(e)[0]}`)
    else if (w && p && keyOf(strip(w)) !== keyOf(p)) out.push(`delivery differs with the wake path after ${Object.keys(e)[0]}`)
  }
  return out
}

/** The rule's own work from `s`, with nothing else happening: mark and ask until no job is left. Null if a job is stuck. */
export function finish (setup: Setup, s: State): State | null {
  let cur = s
  for (let n = 0; cur.jobs.length; n++) {
    const j = cur.jobs[0] as State['jobs'][number], next = step(setup, cur, j.stage === 'mark' ? { mark: j.qid } : { ask: j.qid })
    if (!next || n > 64) return null
    cur = next
  }
  return cur
}

export type Outcome = { states: number, transitions: number, atRest: number, requests: Record<string, number>, problems: string[] }

/** Walk every reachable state. `found`, if given, is called for each state with no wake job pending, with a shortest
 *  schedule to it. */
export function walk (setup: Setup, found?: (schedule: Event[], s: State) => void): Outcome {
  const first = start(setup), seen = new Map<string, { from: string | null, by: Event | null }>([[keyOf(first), { from: null, by: null }]])
  const todo: State[] = [first], problems = new Set<string>(), requests: Record<string, number> = {}
  let transitions = 0, atRest = 0
  const scheduleOf = (k: string): Event[] => { const out: Event[] = []; for (let c = seen.get(k); c?.by; c = seen.get(c.from as string)) out.unshift(c.by); return out }
  for (let i = 0; i < todo.length; i++) {
    const s = todo[i] as State, k = keyOf(s)
    for (const e of events(setup, s)) {
      const n = step(setup, s, e)
      if (!n) continue
      transitions++
      for (const p of never(setup, s, n)) problems.add(p)
      const nk = keyOf(n)
      if (!seen.has(nk)) { seen.set(nk, { from: k, by: e }); todo.push(n) }
    }
    if (setup.wake !== false) for (const p of same(setup, s)) problems.add(p)
    const done = finish(setup, s)
    if (!done) problems.add('the wake work does not finish without the world')
    else for (const p of owed(setup, done)) problems.add(p)
    if (s.jobs.length) continue
    atRest++
    requests[s.requests.length] = (requests[s.requests.length] ?? 0) + 1
    found?.(scheduleOf(k), s)
  }
  return { states: seen.size, transitions, atRest, requests, problems: [...problems].sort() }
}
