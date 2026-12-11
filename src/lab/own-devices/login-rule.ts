// The rule of the second cut: a login a person made on one device, used on
// the other. A has a phone (T) and a laptop (L) over one seed and two
// stores; S is a service that keeps one account per identifier it handed
// to its application. Nothing here signs, checks or sends: a state is plain
// data, `take` is the whole rule, and `explore` visits every state it reaches.
//
// Three things are observed apart and never taken for one another: which
// identifier a device holds; which identifier the service accepted; in
// which account a browser has a session.
//
// An attempt is a thing of its own, from its start to the session: `T.a1`
// is the phone's first, `T.a2` its second, begun while the first is under
// way or after it. Every step of an attempt names it. A browser has a
// session or none, whatever its attempts do.
//
// Every step has one effect. A step can be taken as soon as it can be
// done, not only where it succeeds: what came of it is its outcome.
//
//   S.start:X.a    the service made the attempt for the browser on X, signed under its head, and the
//                  browser has the link
//   S.rotate       the service changed its key: its log has one entry more, its head is the next
//   X.open:a       X read the link and checked the request and the service's log
//                    shown | request-unavailable (the service closed the attempt)
//                    | request-invalid (signed under a head that is not the service's any more)
//   X.confirm:a    X's decision stands in its store: for a first login the identifier it wrote,
//                  else the one it holds; with it the head of the service the request was checked
//                  under; nothing is sent
//                    decided | outside-window | recover-first (nothing written, the request stays shown)
//                    | service-newer (X holds a later head of the service than the request's)
//   X.send:a       X's answer is on its way
//                    sent | not-sent (the request ran out since the decision)
//   S.receive:X.a  the answer arrived at the service; no session yet
//                    accepted | refused (the attempt is not open any more)
//   X.back:a       X has the service's reply and gave the browser its way back
//                    code | nothing
//   X.redeem:a     the browser on X came back with the code: the application puts the
//                  identifier to an account and gives a session
//                    session | nothing (the code ran out)
//   X.note         the entry `login` stands in X's log, for an identifier X holds and no entry
//                  carries that X wrote or applied (`X.note*`: with a head of the service that
//                  is not the service's; in runs written by hand only)
//   X.stop         X's process ended
//   X.restart      X's process runs again; nothing else
//   learn:X>Y      Y knows every entry X knows; nothing is applied
//   Y.apply:e      Y judged the entry e
//                    adopted (with the head of the service as Y verified it now, not as the entry
//                    says) | same | other (Y holds another identifier, and keeps that as a finding);
//                    neither of the last two writes a head
//   time           TICK seconds pass
//   T.gone         the phone is gone, with its browser
//   L.remove       the human removes the phone on the laptop; the laptop names the phone's newest
//                  entry it holds, or says that it holds none (its outcome). The phone may still run
//   L.recover      the human says on the laptop that there is no other device any more
//
// Time passes in the step `time` and nowhere else: `tick` seconds, the
// same in every step of a run. A run by hand takes 61. What follows is
// exact against the library's limits, on the phone's and the service's
// clock and on a laptop that is LATE seconds ahead:
//
//   - a code lives 60 seconds from the acceptance: one `time` ends it;
//   - an attempt is open for 300 seconds: on every clock for four `time`
//     after its start (244 and 257 seconds) and not after five (305);
//   - a token lives 300 seconds from the decision, which is never before
//     the start: it never ends before its attempt.
//
// The enumeration takes 150 seconds (`COARSE`): an attempt is open after
// one `time` (150 and 163 seconds) and closed after two (300), a code ends
// with one. The events are the same, a code that ran out and an attempt
// that closed, in every order with everything else; what the coarser time
// does not reach is two codes running out, one after the other, within
// the life of one attempt. `closesAfter` refuses a `tick` that is not
// exact in this way.
//
// An identifier follows from the seed, the service and the second of the
// device's clock it was written in. With `same` clocks two devices that
// write one with no `time` between them write the same one; with the
// laptop ahead, never.
//
// The head of the service is counted: 1 at first, 2 after a change of
// its key. A device holds a head with its identifier and never an earlier
// one than before. A request opened before the change can still be
// confirmed after it, under the head it was checked under, unless the
// device holds the later head by then.
//
// The wallet's holder begins one act at a time: between a decision in the
// store and its answer leaving it opens no link and decides nothing else
// (`busy`; measured: the library does not return from such an act while
// the commit stands). What does not begin there goes on: the reply of an
// earlier answer comes back, an entry is judged (the take-over writes the
// store itself), the entry `login` is written. The browser is not the
// wallet: it starts attempts and redeems codes also while the wallet's
// process does not run.
import { explore as exploreFrom } from './explore'

export type Dev = 'T' | 'L'
export const DEVS: Dev[] = ['T', 'L']
export const TICK = 61, COARSE = 150, LATE = 13, CODE = 60, REQUEST = 300
/** After how many `time` of `tick` seconds an attempt is closed, on every clock. Throws where the clocks would
 *  disagree about an attempt at some `time`, or a code would outlive one. */
export function closesAfter (tick: number): number {
  const n = Math.ceil(REQUEST / tick)
  if (!Number.isInteger(tick) || tick < CODE || (n - 1) * tick + LATE >= REQUEST) throw new Error(`a time of ${tick} seconds is not exact`)
  return n
}

/** Where an attempt stands.
 *  link: the browser has the link · shown: the wallet shows the request · decided: the decision is in the store
 *  wire: the answer is on its way · unheard: on its way, and nobody waits for the reply (process ended, phone gone)
 *  accepted, refused: the service's reply is on its way back · code: the browser holds the code
 *  dead: nothing more happens on the device, the service still serves the request · end: over */
export type Stage = 'link' | 'shown' | 'decided' | 'wire' | 'unheard' | 'accepted' | 'refused' | 'code' | 'dead' | 'end'
/** `age`: the `time` since its start (up to `closes`), or since the acceptance (`accepted`, `code`: 0 or 1) */
export type Attempt = {
  stage: Stage, age: number
  /** the head of the service its request is signed under, until the attempt is over (0 after that) */
  signed: number
  /** the service accepted its answer */
  took: boolean
}
export type Device = {
  holds: string | null
  /** the head of the service it holds with the identifier */
  head: number | null
  /** it wrote the identifier it holds itself */
  own: boolean
  /** the wallet's process runs */
  runs: boolean
  stops: number
  attempts: Attempt[]
  /** the entries it knows, and those it wrote or judged */
  known: string[]
  applied: string[]
  /** a second identifier for the service, named by a sister's entry: a finding */
  other: string | null
  /** the account its browser has a session in */
  session: string | null
}
export type State = {
  same: boolean
  /** seconds in a `time`, and after how many of them an attempt is closed */
  tick: number, closes: number
  /** the head of the service: how many entries its log has */
  head: number
  /** how many identifiers were written: they are named `k1`, `k2` in that order */
  names: number
  /** the identifier written since the last `time` (with `same` clocks) */
  fresh: string | null
  T: Device, L: Device
  /** the identifier each entry carries */
  entries: Record<string, string>
  gone: boolean, removed: boolean, recovered: boolean
  hint: string | null
  accepted: string[], accounts: string[]
}
/** How far the enumeration goes: attempts and ends of the process per device, whether the phone also learns
 *  from the laptop, how often the service changes its key (not at all unless said), and `stays`: the phone is neither lost nor
 *  removed. */
export type Bounds = { attempts: Record<Dev, number>, stops: Record<Dev, number>, both: boolean, rotates?: number, stays?: boolean }

export type SeenDevice = {
  holds: string | null
  /** the head of the service it holds: how many entries, where its entry of that height is the service's (the
   *  run says so in words where it is not) */
  head: number | string | null
  /** the attempts whose request the wallet shows, and those whose code the browser holds */
  shown: string[], codes: string[]
  /** the entries it knows, each with the identifier it carries (`T.login: k1`), and the names of those it has not judged */
  entries: string[], open: string[], other: string | null
}
export type Seen = {
  T: SeenDevice, L: SeenDevice
  /** the attempts whose answer is on its way */
  wire: string[]
  /** the service: its head; the attempts whose request it serves, and the head each of those requests is signed
   *  under; the identifier it accepted for each attempt it accepted one for */
  service: { head: number, open: string[], signed: Record<string, number>, accepted: Record<string, string> }
  /** each browser that is there: the account it is in, or null. A browser that is gone with its phone is not named */
  browsers: Partial<Record<Dev, string | null>>
  /** the application behind the service: its accounts, and the account it keeps a session of each browser in,
   *  also of a browser that is gone with its phone */
  app: { accounts: string[], sessions: Partial<Record<Dev, string>> }
  hint: string | null
}

const device = (): Device => ({ holds: null, head: null, own: false, runs: true, stops: 0, attempts: [], known: [], applied: [], other: null, session: null })
export const start = (same = false, tick = TICK): State => ({
  same, tick, closes: closesAfter(tick), head: 1, names: 0, fresh: null, T: device(), L: device(), entries: {}, gone: false, removed: false, recovered: false, hint: null, accepted: [], accounts: [],
})

const add = (list: string[], x: string): string[] => (list.includes(x) ? list : [...list, x].sort())
const other = (x: Dev): Dev => (x === 'T' ? 'L' : 'T')
const here = (s: State, x: Dev): boolean => !(x === 'T' && s.gone)
/** the wallet is between a decision and its answer */
const busy = (D: Device): boolean => D.attempts.some((a) => a.stage === 'decided')
/** A device notes an identifier it holds where no entry carries it that the device wrote or applied. */
export const unnoted = (s: State, D: Device): boolean => D.holds !== null && !D.applied.some((id) => s.entries[id] === D.holds)
/** the service serves the request of an attempt: nothing was accepted for it and its time is not over */
const served = (s: State, a: Attempt): boolean => ['link', 'shown', 'decided', 'wire', 'unheard', 'dead'].includes(a.stage) && a.age < s.closes
/** a `time` changes something about the attempt */
const ages = (s: State, a: Attempt): boolean => (a.stage === 'accepted' || a.stage === 'code' ? a.age < 1 : a.stage !== 'refused' && a.stage !== 'end' && a.age < s.closes)
const copy = (D: Device): Device => ({ ...D, attempts: D.attempts.map((a) => ({ stage: a.stage, age: a.age, took: a.took, signed: a.signed })) })

type Read = { act: string, x: Dev, a: number, arg: string }
function read (step: string): Read | null {
  let m: RegExpExecArray | null
  const r = (act: string, x = 'T', a = 0, arg = ''): Read => ({ act, x: x as Dev, a, arg })
  if (step === 'time') return r('time')
  if (step === 'T.gone') return r('gone')
  if (step === 'S.rotate') return r('rotate')
  if (step === 'L.remove' || step === 'L.recover') return r(step.slice(2), 'L')
  if ((m = /^S\.(start|receive):([TL])\.a([1-9])$/.exec(step))) return r(m[1]!, m[2], Number(m[3]) - 1)
  if ((m = /^([TL])\.(open|confirm|send|back|redeem):a([1-9])$/.exec(step))) return r(m[2]!, m[1], Number(m[3]) - 1)
  if ((m = /^([TL])\.(note\*?|stop|restart)$/.exec(step))) return r(m[2]!, m[1])
  if ((m = /^([TL])\.apply:([TL]\.login)$/.exec(step))) return r('apply', m[1], 0, m[2])
  if ((m = /^learn:([TL])>([TL])$/.exec(step)) && m[1] !== m[2]) return r('learn', m[1])
  return null
}

/** Why the step cannot be taken in this state; null where it can. The one place that says so. */
function why (s: State, p: Read): string | null {
  const D = s[p.x], at = D.attempts[p.a]?.stage
  const wallet = (): string | null => (!here(s, p.x) ? 'the phone is gone' : !D.runs ? 'the process does not run' : null)
  /** an act the wallet's holder begins */
  const act = (): string | null => wallet() ?? (busy(D) ? 'the wallet is between a decision and its answer' : null)
  switch (p.act) {
    case 'time': case 'rotate': return null
    case 'gone': return s.gone ? 'the phone is gone' : null
    case 'remove': return wallet() ?? (s.removed ? 'the phone is removed' : null)
    case 'recover': return wallet() ?? (!s.removed ? 'no device was removed' : s.recovered ? 'it was said' : null)
    case 'learn': return !here(s, 'T') ? 'the phone is gone' : !s.T.runs || !s.L.runs ? 'a process does not run' : null
    case 'start': return !here(s, p.x) ? 'the phone is gone' : p.a !== D.attempts.length ? 'attempts are named in their order' : null
    case 'receive': return at === 'wire' || at === 'unheard' ? null : 'no answer is on its way'
    case 'open': return act() ?? (at === 'link' ? null : 'no link to open')
    case 'confirm': return act() ?? (at === 'shown' ? null : 'no request is shown')
    case 'send': return wallet() ?? (at === 'decided' ? null : 'nothing to send')
    case 'back': return wallet() ?? (at === 'accepted' || at === 'refused' ? null : 'no reply is on its way')
    case 'redeem': return !here(s, p.x) ? 'the phone is gone' : at === 'code' ? null : 'nothing to come back with'
    case 'note': case 'note*': return wallet() ?? (unnoted(s, D) ? null : 'nothing to note')
    case 'stop': return wallet()
    case 'restart': return !here(s, p.x) ? 'the phone is gone' : D.runs ? 'the process runs' : null
    case 'apply': return wallet() ?? (D.known.includes(p.arg) && !D.applied.includes(p.arg) ? null : 'no such open entry')
    default: return 'not a step'
  }
}

/** The step's effect and what came of it. Throws where the step cannot be taken. */
export function take (before: State, step: string): { state: State, outcome: string } {
  const p = read(step)
  const no = p === null ? 'not a step' : why(before, p)
  if (p === null || no !== null) throw new Error(`${step}: ${no}`)
  return move(before, p)
}

function move (before: State, p: Read): { state: State, outcome: string } {
  // (lists are replaced, never changed in place)
  const s: State = { ...before, T: copy(before.T), L: copy(before.L), entries: { ...before.entries } }
  const D = s[p.x], a = D.attempts[p.a]!
  const done = (outcome: string, stage?: Stage): { state: State, outcome: string } => {
    if (stage !== undefined) { a.stage = stage; if (stage === 'end' || stage === 'refused') a.age = 0 }
    // (a request that is shown is still confirmed against its head, also when the service serves it no more;
    // and an attempt keeps the head it came of until its code is redeemed)
    for (const x of DEVS) for (const t of s[x].attempts) if (!served(s, t) && !['shown', 'accepted', 'code'].includes(t.stage)) t.signed = 0
    return { state: s, outcome }
  }
  switch (p.act) {
    case 'time':
      s.fresh = null
      for (const x of DEVS) for (const t of s[x].attempts) if (ages(s, t) && ++t.age === s.closes && t.stage === 'dead') { t.stage = 'end'; t.age = 0 }
      return done('')
    case 'gone':
      s.gone = true; s.T.runs = false
      // an answer on its way still arrives; everything else of the phone and its browser is over for the phone
      for (const t of s.T.attempts) {
        if (t.stage === 'wire') t.stage = 'unheard'
        else if (['link', 'shown', 'decided'].includes(t.stage)) t.stage = 'dead'
        else if (['accepted', 'refused', 'code'].includes(t.stage)) { t.stage = 'end'; t.age = 0 }
        if (t.stage === 'dead' && t.age >= s.closes) { t.stage = 'end'; t.age = 0 }
      }
      return done('')
    case 'remove': s.removed = true; s.hint = s.L.known.includes('T.login') ? 'T.login' : 'none'; return done(s.hint)
    case 'recover': s.recovered = true; return done('')
    case 'learn': { const y = s[other(p.x)]; for (const id of D.known) y.known = add(y.known, id); return done('') }
    case 'rotate': s.head++; return done('')
    case 'start': D.attempts.push({ stage: 'link', age: 0, took: false, signed: s.head }); return { state: s, outcome: 'started' }
    case 'open':
      // a closed attempt is not served at all; one that is served is checked against the service's key of now
      if (a.age >= s.closes) return done('request-unavailable', 'end')
      // (a request the wallet turned down is still the service's: it serves it until its time is over)
      return a.signed === s.head ? done('shown', 'shown') : done('request-invalid', 'dead')
    case 'confirm':
      // after the phone was removed, a first login is a new identifier only where the human said so
      if (D.holds === null && p.x === 'L' && s.removed && !s.recovered) return done('recover-first')
      // the device holds a later head than the one this request was checked under: asked before the window
      if (D.head !== null && D.head > a.signed) return done('service-newer', a.age < s.closes ? 'dead' : 'end')
      if (a.age >= s.closes) return done('outside-window', 'end')
      if (D.holds === null) {
        D.holds = s.fresh ?? `k${++s.names}`; D.own = true
        if (s.same) s.fresh = D.holds
      }
      D.head = a.signed
      return done('decided', 'decided')
    case 'send': return a.age < s.closes ? done('sent', 'wire') : done('not-sent', 'end')
    case 'receive': {
      const heard = a.stage === 'wire'
      if (a.age >= s.closes) return done('refused', heard ? 'refused' : 'end')
      s.accepted = add(s.accepted, D.holds!)
      a.age = 0; a.took = true
      return done('accepted', heard ? 'accepted' : 'end')
    }
    case 'back': return a.stage === 'accepted' ? done('code', 'code') : done('nothing', 'end')
    case 'redeem':
      if (a.age >= 1) return done('nothing', 'end')
      s.accounts = add(s.accounts, D.holds!); D.session = D.holds
      return done('session', 'end')
    case 'note': case 'note*': {
      const id = `${p.x}.login`
      s.entries[id] = D.holds!; D.known = add(D.known, id); D.applied = add(D.applied, id)
      return done('written')
    }
    case 'stop':
      D.runs = false; D.stops++
      // what the wallet showed is gone, the link is still in the browser; a decision is never answered; a reply finds nobody
      for (const t of D.attempts) {
        if (t.stage === 'shown') t.stage = 'link'
        else if (t.stage === 'decided') t.stage = t.age < s.closes ? 'dead' : 'end'
        else if (t.stage === 'wire') t.stage = 'unheard'
        else if (t.stage === 'accepted' || t.stage === 'refused') t.stage = 'end'
        if (t.stage === 'end') t.age = 0
      }
      return done('')
    case 'restart': D.runs = true; return done('')
    case 'apply': {
      const ident = s.entries[p.arg]!
      D.applied = add(D.applied, p.arg)
      if (D.holds === null) { D.holds = ident; D.head = s.head; return done('adopted') }
      if (D.holds === ident) return done('same')
      D.other = ident
      return done('other')
    }
    default: throw new Error(`${p.act}: not a step`)
  }
}

export type Edge = { step: string, outcome: string, to: State }
/** The steps the enumeration takes from a state, with what comes of each: every step that can be taken, within
 *  the bounds, that is not idle (a `learn` that teaches nothing, a `time` that ends nothing). */
export function edges (s: State, b: Bounds): Edge[] {
  const out: Edge[] = []
  const offer = (step: string, act: string, x: Dev = 'T', a = 0, arg = ''): void => {
    const p = { act, x, a, arg }
    if (why(s, p) === null) { const r = move(s, p); out.push({ step, outcome: r.outcome, to: r.state }) }
  }
  for (const x of DEVS) {
    const D = s[x]
    if (D.attempts.length < b.attempts[x]) offer(`S.start:${x}.a${D.attempts.length + 1}`, 'start', x, D.attempts.length)
    D.attempts.forEach((_t, i) => {
      for (const act of ['open', 'confirm', 'send', 'back', 'redeem']) offer(`${x}.${act}:a${i + 1}`, act, x, i)
      offer(`S.receive:${x}.a${i + 1}`, 'receive', x, i)
    })
    offer(`${x}.note`, 'note', x)
    if (D.stops < b.stops[x]) offer(`${x}.stop`, 'stop', x)
    offer(`${x}.restart`, 'restart', x)
    // one entry at a time: of the open ones the first by name
    const open = D.known.find((id) => !D.applied.includes(id))
    if (open !== undefined) offer(`${x}.apply:${open}`, 'apply', x, 0, open)
    const y = other(x)
    if ((b.both || y === 'L') && D.known.some((id) => !s[y].known.includes(id))) offer(`learn:${x}>${y}`, 'learn', x)
  }
  if (s.fresh !== null || DEVS.some((x) => s[x].attempts.some((a) => ages(s, a)))) offer('time', 'time')
  if (b.stays !== true) { offer('T.gone', 'gone'); offer('L.remove', 'remove', 'L'); offer('L.recover', 'recover', 'L') }
  if (s.head - 1 < (b.rotates ?? 0)) offer('S.rotate', 'rotate')
  return out
}

/** What the human, the process, the service's operator and the place the phone is in do; everything else follows from them. */
const CHOSEN = /^(S\.start|S\.rotate|T\.gone|L\.remove|L\.recover|[TL]\.stop)/
/** A state rests: nothing follows by itself. What is left is chosen (a new attempt, a process ending, the phone
 *  going, the human's words on the laptop), or leads back to the same state (a confirmation that waits for the
 *  human's word). `loops`: which of the steps lead back. */
export const rests = (_s: State, next: Edge[], loops: boolean[]): boolean => next.every((e, i) => CHOSEN.test(e.step) || loops[i])

/** What is seen. */
export function seen (s: State): Seen {
  const names = (x: Dev, f: (a: Attempt) => boolean): string[] => s[x].attempts.flatMap((a, i) => (f(a) ? [`a${i + 1}`] : []))
  const dev = (x: Dev): SeenDevice => {
    const D = s[x]
    return {
      holds: D.holds, head: D.head, shown: names(x, (a) => a.stage === 'shown'), codes: names(x, (a) => a.stage === 'code'),
      entries: D.known.map((id) => `${id}: ${s.entries[id]}`), open: D.known.filter((id) => !D.applied.includes(id)), other: D.other,
    }
  }
  const all = (f: (a: Attempt) => boolean): string[] => DEVS.flatMap((x) => names(x, f).map((n) => `${x}.${n}`)).sort()
  const sessions: Partial<Record<Dev, string>> = {}, browsers: Partial<Record<Dev, string | null>> = {}, accepted: Record<string, string> = {}, signed: Record<string, number> = {}
  for (const x of DEVS) {
    if (s[x].session !== null) sessions[x] = s[x].session!
    if (here(s, x)) browsers[x] = s[x].session
    // (the identifier a device holds never changes: what it answered under is what it holds)
    for (const n of names(x, (a) => a.took)) accepted[`${x}.${n}`] = s[x].holds!
    s[x].attempts.forEach((a, i) => { if (served(s, a)) signed[`${x}.a${i + 1}`] = a.signed })
  }
  return {
    T: dev('T'), L: dev('L'), wire: all((a) => a.stage === 'wire' || a.stage === 'unheard'),
    service: { head: s.head, open: all((a) => served(s, a)), signed, accepted }, browsers, app: { accounts: s.accounts, sessions }, hint: s.hint,
  }
}

/** What crosses a border at a step, in its order: what the wallet's holder is given, what a device asks the
 *  service for and is given, what the service is handed and hands back. Each names the attempt the thing
 *  belongs to; a run against an implementation says the same of what it saw cross, read from the things. A call
 *  made twice, a call left out and a thing of another attempt all differ from this. */
export function crosses (step: string, outcome: string, after: State): string[] {
  const p = read(step)!, x = p.x, a = `a${p.a + 1}`
  switch (p.act) {
    case 'start': return [`start ${x}.${a}`]
    case 'rotate': return [`rotate: head ${after.head}`]
    // the holder is given the link; it asks for the service's log and for the request, and is given it or none
    // (the order of the two fetches is the library's of 0.42.0; another implementation may ask otherwise)
    case 'open': return [`${x} gets the log, head ${after.head}`, `${x} gets ${a}${outcome === 'request-unavailable' ? ': none' : ''}`, `${x} opens ${a}`]
    // the human chooses the request; where a word is waited for, the holder is not asked
    case 'confirm': return outcome === 'recover-first' ? [`${x} chooses ${a}`] : [`${x} chooses ${a}`, `${x} confirms ${a}`]
    case 'send': return outcome === 'sent' ? [`${x} posts ${a}`] : []
    case 'receive': return [`receive ${x}.${a}${outcome === 'accepted' ? `: code ${x}.${a}` : ''}`]
    case 'back': return [`${x} takes the reply to ${a}${outcome === 'code' ? `: code ${a}` : ''}`]
    // the service is handed the attempt, its code and its browser; where the code holds, it hands that attempt's login out
    case 'redeem': return [`redeem ${x}.${a}, code ${x}.${a}, browser ${x}.${a}${outcome === 'session' ? `: handed out ${x}.${a}` : ''}`]
    // the device verifies the service itself
    case 'apply': return [`${x} judges ${p.arg}`, `${x} gets the log, head ${after.head}`]
    case 'remove': return ['L removes T']
    default: return []
  }
}

/** The states of a run, what came of each step and what crossed a border at it, the start first (with neither). */
export function run (steps: string[], same = false, tick = TICK): Array<{ state: State, outcome: string, calls: string[] }> {
  const out = [{ state: start(same, tick), outcome: '', calls: [] as string[] }]
  for (const step of steps) { const r = take(out[out.length - 1]!.state, step); out.push({ ...r, calls: crosses(step, r.outcome, r.state) }) }
  return out
}

/** Visits every state within the bounds, once, with the steps leading out of it, their outcomes and where they lead. */
export function explore (o: { same: boolean, tick: number } & Bounds, digest: (text: string) => string, visit: (state: State, next: Edge[], rests: boolean) => void): { states: number, ends: number, canEnd: number } {
  return exploreFrom(start(o.same, o.tick), (s) => edges(s, o), digest, visit, rests)
}
