// The rule of the third cut: a second device paired by a code (PAIRING.md).
// A has a phone (T) with the identity and a new device (L) with nothing; E
// is another phone, of another person, that can read the same code; B is a
// friend, S a service. Nothing here signs, seals or sends: a state is plain
// data and `take` is the whole rule. This part is not enumerated; its runs
// are written by hand (pair-traces.ts).
//
// Every step has one effect. A step can be taken as soon as it can be done,
// not only where it succeeds: what came of it is its outcome. P is a phone
// (T or E), X a device of the person (T, or L once it runs), c a code.
//
// The hand-over:
//
//   L.show          L shows a new code; one shown before is over
//                     shown | waits-for-the-human | active
//   P.scan:c        P read the code c with its camera, freshly unlocked
//                     read | expired
//   L.hear:P.c      L was handed the first word of P's attempt for c, and answered
//                     heard (L is bound to P) | another (bound to the other phone) | no-code | expired
//   P.bound:c       P was handed the answer L gave to its first word
//                     bound (P shows the value) | another-phone | expired
//   P.release:c     the human released on P
//                     released | not-bound | expired
//   P.admit:c       the entry `admitted` stands in P's log, and the device stands as admitted
//                     noted | known | not-released
//   P.pack:c        the one package of the attempt: everything P holds, at one reading
//                     packed | not-admitted
//   P.send:c        the package is on its way; again as often as asked
//                     sent | not-sent (the code ran out before the first sending) | not-packed
//   L.take:P.c      L was handed the package of P's attempt for c
//                     taken | already | no-code | not-for-this-code | not-bound | unreadable | expired
//   L.confirm       the human said yes on L          confirmed | nothing-to-confirm
//   L.decline       the human said no on L           declined | nothing-to-decline
//   P.learn         P was handed L's word that the human confirmed there
//                     confirmed | refused
//
// The device that comes of it:
//
//   L.start         L runs as a device of the identity, from what was confirmed: the seed, the
//                   holder's state, the log, what was applied, the application's conversation and mark
//                     started | nothing (nothing confirmed) | not-admitted (the log it was
//                     handed does not say that this device was admitted)
//                   (`L.start!`: the process ended after the holder's store was written, before
//                   the device began. A process that runs again takes the start up first: so
//                   `L.restart` is a start too, wherever something is confirmed.)
//   L.wake          L's holder is asked what it has to send
//                     nothing (L does not run) | awake: of what the copied state would send by
//                     itself, L holds back everything that is no message. (A holder offers what
//                     waits when its attempt is due, like an acknowledgement, see below.)
//   T.wake          the same on the phone: it gives everything to the carrier, and the friend
//                   takes it
//   L.locked:call   the human tries on L what a following device does not do (show a card,
//                   trust, found a group, decide a question it was handed with the state …)
//                     locked: nothing is written and nothing leaves
//
// What happens beside it, on T and on L once it runs:
//
//   T.trust         the person gives the friend trust on the phone; what that sends waits
//   B.invite        the friend invites the person into a group: a question waits on the phone
//   B.issue:m       the friend wrote the message m; the carrier holds it for the person
//   X.accept:m      X's library took m, and the entry `received` stands in X's log
//                   (`T.accept!:m`: the phone's process ended before the entry)
//                   A step with `!` is a process that ended in the middle of the step: the device
//                   does not run afterwards, and takes its next step after `X.restart`.
//                     unique | duplicate-known | refused (L before it runs: not its address)
//   X.take          the application on X took the inbox over into the conversation (entry `taken`)
//   X.read          the human read the conversation on X (entry `read`)
//                   (`X.take!`, `X.read!`: the entry stands and the process ended before it was
//                   applied; `X.apply` applies it)
//   learn:X>Y       Y knows every entry X knows; nothing is applied
//   Y.apply         Y applied one entry: of the open ones whose dependencies are applied, the
//                   first by name       <entry>: unique | duplicate-known | done | adopted | same | other
//   X.answer        the person wrote to the friend on X, and the friend took it
//   X.login         a whole login of the browser on X at the service, with the entry `login`
//                     session as k<n>
//                   (`X.login!`: the process ended before the entry; `X.note` writes the entry
//                   that is missing: written | nothing to write)
//   X.stop          X's process ended
//   X.restart       X's process runs again; nothing else
//   time            TICK seconds pass (`time:n`: n seconds)
//
// Time passes in the step `time` and nowhere else. Nothing else moves the
// clocks a code ends by: not reading them, and not a message, whatever time
// it carries.
//
// An acknowledgement is named where it is for a message the friend wrote in
// the run. A holder hands it out when it takes the message, and keeps it
// as not sent (nothing in these runs tells it otherwise): woken when the
// next attempt is due by its own clock, it offers it again. The first is
// due 30 seconds after the taking, each later one after twice as long as
// the one before, at most six hours; from seven days after the taking the
// holder offers it no more (ACK_FIRST, ACK_LONGEST, ACK_ENDS: the library's
// retry policy). A document that waits to be sent goes by the same policy,
// from the waking it is first offered at: on the phone the friend takes it
// and it is done; on a following device it is held back every time. The state a new device is handed carries these attempts,
// with the time of the taking. Of several due at one waking, the device gives them to
// the carrier in the order of their messages. What the rule leaves out: acknowledgements for what is no such message
// (the documents of the meeting, the friend's own documents); they pass to
// the friend unnamed. And what L does after it confirmed a stranger's
// identity: `L.start` is not a step there.
export type Phone = 'T' | 'E'
export type Dev = 'T' | 'L'
/** `LATE`: how far the new device's clock is ahead of the phones'. A code ends by the clock of the device that
 *  shows it: a phone that is behind takes it for that much longer. */
export const TICK = 61, CODE_LIFE = 120, LATE = 13
/** seconds until a holder offers an acknowledgement again for the first time, and the longest it ever waits */
export const ACK_FIRST = 30, ACK_LONGEST = 6 * 3600
/** seconds after the taking from which a holder offers an acknowledgement no more */
export const ACK_ENDS = 7 * 86400
/** what a trust given sends once the holder wakes */
export const TRUST_SENDS = 'anchor-mapping/0.3'
/** what the phone's holder answers an invitation with, before the human is asked */
export const INVITED_SENDS = 'membership-prelude-reply/0.1'
export const LOCKED = ['show', 'scan', 'trust', 'foundGroup', 'setProfile', 'decide'] as const

export type Stage = 'read' | 'bound' | 'released' | 'admitted' | 'packed' | 'sent' | 'confirmed'
export const SHOWS: Record<Stage, string> = { read: 'scanned', bound: 'compare', released: 'released', admitted: 'prepared', packed: 'prepared', sent: 'handed over, outcome unknown', confirmed: 'confirmed on the new device' }
/** An entry of the log of the person's devices. `m`: the message of a `received`; `ids`: the messages of a
 *  `taken`; `upTo`: the number of the last message read; `ident`: the identifier of a `login`; `code`: the
 *  attempt of an `admitted`. */
export type Entry = { kind: 'received' | 'taken' | 'read' | 'login' | 'admitted', deps: string[], m?: string, ids?: string[], upTo?: number, ident?: string, code?: string }
/** What a device of the person holds. `waits`: what its holder would send by itself, by the document: how often
 *  it offered it, when it is due again and when it offered it first (null: not yet), by this device's clock. */
export type Holds = {
  ident: string | null, library: string[], inbox: string[], lines: string[], mark: number,
  entries: string[], applied: string[], waits: Record<string, { n: number, next: number, first: number | null }>, prompts: number,
  /** per message its library took, while its holder still offers the acknowledgement: how often it handed it
   *  out by itself, when it is due again and when the message was taken, all by the clock of the device that took it */
  acks: Record<string, { n: number, next: number, taken: number }>,
}
/** A phone's attempt. `packed`: what the one package holds (for E: another person's, not followed). */
export type Attempt = { stage: Stage, packed: Holds | 'another person' | null }
export type State = {
  t: number
  /** every entry ever written, by its id */
  entries: Record<string, Entry>
  /** every code L ever showed, with the end of its time */
  codes: Record<string, number>
  T: { running: boolean, holds: Holds, attempts: Record<string, Attempt> }
  E: { attempts: Record<string, Attempt> }
  L: {
    running: boolean, code: string | null, bound: Phone | null,
    pending: { from: Phone, code: string } | null, active: { from: Phone, code: string } | null,
    /** what L holds once it runs as a device; `imported`: its holder's store was written from what was confirmed */
    holds: Holds | null, imported: boolean,
  }
  /** the answer L gave to a phone's first word, by `P.c`: the phone its key is of */
  answers: Record<string, Phone>
  /** the packages given on their way, by `P.c` */
  wire: string[]
  /** `heard`: every message of the person the friend took, by the device it is from */
  B: { issued: string[], delivered: string[], heard: Dev[], trusted: boolean, invited: boolean }
  S: { accounts: string[], sessions: Partial<Record<Dev, string>> }
  minted: number
  /** how often what the enumeration bounds has happened: the ends of each process, the times, the steps that
   *  broke off, the human's no */
  n: { stops: Record<Dev, number>, times: number, breaks: number, declines: number, rereads: number }
}

const holds0 = (): Holds => ({ ident: null, library: [], inbox: [], lines: [], mark: 0, entries: [], applied: [], waits: {}, prompts: 0, acks: {} })
export const start = (): State => ({
  t: 0, entries: {}, codes: {}, T: { running: true, holds: holds0(), attempts: {} }, E: { attempts: {} },
  L: { running: true, code: null, bound: null, pending: null, active: null, holds: null, imported: false },
  answers: {}, wire: [], B: { issued: [], delivered: [], heard: [], trusted: false, invited: false }, S: { accounts: [], sessions: {} }, minted: 0, n: { stops: { T: 0, L: 0 }, times: 0, breaks: 0, declines: 0, rereads: 0 },
})

const num = (m: string): number => Number(m.slice(1))
/** messages in the order they were written: m2 before m10 */
const byNumber = (a: string, b: string): number => (/^m\d+$/.test(a) && /^m\d+$/.test(b) ? num(a) - num(b) : a < b ? -1 : a > b ? 1 : 0)
const add = (xs: string[], x: string): void => { if (!xs.includes(x)) { xs.push(x); xs.sort(byNumber) } }

/** Writes an entry of X as the device does: named by its writer and kind, counted among the writer's entries of
 *  that kind X knows; depending on every entry X knows. */
function write (s: State, x: Dev, H: Holds, e: Omit<Entry, 'deps'>, done: boolean): string {
  const count = H.entries.filter((id) => id === `${x}.${e.kind}` || id.startsWith(`${x}.${e.kind}#`)).length
  const id = `${x}.${e.kind}${count ? '#' + (count + 1) : ''}`
  s.entries[id] = { ...e, deps: [...H.entries].sort() }
  add(H.entries, id)
  if (done) add(H.applied, id)
  return id
}
/** A message the person's devices took over before it arrived here goes into the conversation on arrival. */
function arrived (s: State, H: Holds): void {
  const ids = H.applied.flatMap((id) => (s.entries[id]!.kind === 'taken' ? s.entries[id]!.ids! : []))
  for (const m of H.inbox.filter((i) => ids.includes(i))) { add(H.lines, m); H.inbox = H.inbox.filter((i) => i !== m) }
}
/** X's library is handed m. */
function library (H: Holds, m: string, now: number): 'unique' | 'duplicate-known' {
  if (H.library.includes(m)) return 'duplicate-known'
  add(H.library, m); add(H.inbox, m)
  H.acks[m] = { n: 1, next: now + ACK_FIRST, taken: now }
  return 'unique'
}

/** A step, read once: the rule and the run are both given this, and neither reads the text again. `who`: the
 *  device or the friend that takes it (none for time); `from`: the phone a first word or a package is of, or the
 *  device the entries are learned from; `arg`: the code, the message or the closed entry it names; `seconds`:
 *  how long a `time` lasts. The acts are the step's word, but for two: `handed` is `L.take:P.c` (a package is
 *  handed to L; `take` is the application taking the inbox over) and `report` is `P.learn` (`learn` is the
 *  learning of entries). */
export type Parsed = { text: string, who: '' | Phone | 'L' | 'B', act: string, arg: string, from?: Phone | Dev, seconds?: number }
const C = '(c[1-9]\\d*)', M = '(m[1-9]\\d*)'
const FORMS: Array<[RegExp, (m: RegExpExecArray) => Omit<Parsed, 'text'> | null]> = [
  // (a time is a whole number of seconds, of at most nine digits)
  [/^time(?::([1-9]\d{0,8}))?$/, (m) => ({ who: '', act: 'time', arg: '', seconds: m[1] === undefined ? TICK : Number(m[1]) })],
  [/^learn:([TL])>([TL])$/, (m) => (m[1] === m[2] ? null : { who: m[2] as Dev, act: 'learn', arg: '', from: m[1] as Dev })],
  [new RegExp(`^L\\.hear:([TE])\\.${C}$`), (m) => ({ who: 'L', act: 'hear', arg: m[2]!, from: m[1] as Phone })],
  [new RegExp(`^L\\.take:([TE])\\.${C}$`), (m) => ({ who: 'L', act: 'handed', arg: m[2]!, from: m[1] as Phone })],
  [new RegExp(`^([TE])\\.(scan|bound|release|admit|pack|send):${C}$`), (m) => ({ who: m[1] as Phone, act: m[2]!, arg: m[3]! })],
  [/^([TE])\.learn$/, (m) => ({ who: m[1] as Phone, act: 'report', arg: '' })],
  [/^T\.(stop|restart|trust|wake)$/, (m) => ({ who: 'T', act: m[1]!, arg: '' })],
  [/^L\.(stop|restart|show|confirm|decline|start!?|wake)$/, (m) => ({ who: 'L', act: m[1]!, arg: '' })],
  [/^L\.locked:([A-Za-z]+)$/, (m) => ((LOCKED as readonly string[]).includes(m[1]!) ? { who: 'L', act: 'locked', arg: m[1]! } : null)],
  [/^B\.invite$/, () => ({ who: 'B', act: 'invite', arg: '' })],
  [new RegExp(`^B\\.issue:${M}$`), (m) => ({ who: 'B', act: 'issue', arg: m[1]! })],
  [new RegExp(`^([TL])\\.accept:${M}$`), (m) => ({ who: m[1] as Dev, act: 'accept', arg: m[2]! })],
  [new RegExp(`^T\\.accept!:${M}$`), (m) => ({ who: 'T', act: 'accept!', arg: m[1]! })],
  [/^([TL])\.(take!?|read!?|apply|answer|login!?|note)$/, (m) => ({ who: m[1] as Dev, act: m[2]!, arg: '' })],
]
/** Reads a step. A text that is none of the forms above is no step, whatever it looks like. */
const read = new Map<string, Parsed>()
export function parse (step: string): Parsed {
  const known = read.get(step)
  if (known !== undefined) return known
  for (const [form, make] of FORMS) { const m = form.exec(step), p = m === null ? null : make(m); if (p !== null) { const made = Object.freeze({ text: step, ...p }); read.set(step, made); return made } }
  throw new Error(`${step}: not a step`)
}
/** the longest a run may last, in seconds: every time in it stays a whole number of milliseconds a device can write down */
export const LONGEST = 1_000_000_000

const PHONE = ['scan', 'bound', 'release', 'admit', 'pack', 'send', 'report']
const DEVICE = ['accept', 'take', 'take!', 'read', 'read!', 'apply', 'answer', 'login', 'login!', 'note']
/** Why a step cannot be taken here, or null. */
function why (s: State, p: Parsed): string | null {
  const { who, act, arg } = p
  if (act === 'time') return s.t + p.seconds! > LONGEST ? 'longer than a run may last' : null
  if ((who === 'T' || who === 'L') && act !== 'restart' && !s[who].running) return `${who} does not run`
  if (act === 'stop') return who === 'L' && s.L.active !== null && s.L.active.from !== 'T' ? 'another person\'s identity: not followed' : null
  // the start can end in the middle only where it is under way: something confirmed that admits this device, and the store not written yet
  if (act === 'start!') return s.L.holds !== null ? 'L runs as a device already' : s.L.imported ? 'the store is written already' : startable(s) !== 'started' ? 'no start to end in the middle' : null
  if (act === 'restart') return (who === 'T' || who === 'L') && !s[who].running ? null : 'runs'
  if (who === 'B') return act === 'invite' ? (s.B.invited ? 'invited already' : !s.T.running ? 'T does not run' : null) : act === 'issue' ? (arg === `m${s.B.issued.length + 1}` ? null : 'not the next message') : 'not a step'
  if (who === 'T' || who === 'E') {
    if (PHONE.includes(act)) {
      if (act === 'report') return null
      if (!Object.hasOwn(s.codes, arg)) return `${arg} was never shown`
      if (act !== 'scan' && !Object.hasOwn(s[who].attempts, arg)) return `${who} has no attempt for ${arg}`
      if (act === 'bound' && !Object.hasOwn(s.answers, `${who}.${arg}`)) return 'no answer to hand over'
      return null
    }
  }
  if (who === 'L') {
    if (['show', 'confirm', 'decline', 'wake'].includes(act)) return null
    if (act === 'hear') return Object.hasOwn(s[p.from as Phone].attempts, arg) ? null : `${p.from} has no attempt for ${arg}`
    if (act === 'handed') return s.wire.includes(`${p.from}.${arg}`) ? null : 'no package on its way'
    if (act === 'start') return s.L.active !== null && s.L.active.from !== 'T' ? 'another person\'s identity: not followed' : null
    if (act === 'locked') return s.L.holds === null ? 'L does not run as a device' : arg === 'decide' && s.L.holds.prompts === 0 ? 'no question' : null
  }
  if (act === 'trust') return s.B.trusted || Object.keys(s.T.holds.waits).length ? 'given already' : null
  if (act === 'wake') return null
  if (act === 'accept!') return s.B.issued.includes(arg) ? null : `${arg} was not written`
  if (act === 'learn') { const from = p.from as Dev; return (from === 'T' ? s.T.holds : s.L.holds) === null || (who === 'T' ? s.T.holds : s.L.holds) === null ? 'L does not run as a device' : !s[from].running ? `${from} does not run` : null }
  if (DEVICE.includes(act)) {
    const H = who === 'T' ? s.T.holds : s.L.holds
    if (act === 'accept') return s.B.issued.includes(arg) ? null : `${arg} was not written`
    if (H === null) return 'L does not run as a device'
    const open = H.entries.some((id) => !H.applied.includes(id))
    if (act === 'take' || act === 'take!') return !H.inbox.length ? 'nothing in the inbox' : open ? 'an entry is open' : null
    if (act === 'read' || act === 'read!') return !H.lines.length ? 'nothing to read' : open ? 'an entry is open' : null
    return null
  }
  return 'not a step'
}

/** a device's own clock, in seconds: the new device's is ahead */
const clockOf = (s: State, x: Dev): number => s.t + (x === 'L' ? LATE : 0)
/** the documents a holder offers when it wakes now */
const dueDocs = (H: Holds, now: number): string[] => Object.keys(H.waits).filter((d) => { const w = H.waits[d]!; return (w.first === null || now < w.first + ACK_ENDS) && now >= w.next }).sort()
/** the messages whose acknowledgement a holder offers again when it wakes now, in the order of the messages */
const due = (H: Holds, now: number): string[] => Object.keys(H.acks).filter((m) => now < H.acks[m]!.taken + ACK_ENDS && now >= H.acks[m]!.next).sort((a, b) => num(a) - num(b))

/** The new device's start: from what was confirmed, where the log in it admits this device by its attempt. */
function startable (s: State): 'started' | 'nothing' | 'not-admitted' {
  const L = s.L
  if (L.holds !== null) return 'started'
  if (L.active === null || L.active.from !== 'T') return 'nothing'
  const packed = s.T.attempts[L.active.code]!.packed as Holds
  return packed.entries.some((id) => s.entries[id]!.kind === 'admitted' && s.entries[id]!.code === L.active!.code) ? 'started' : 'not-admitted'
}
/** Two writes: the holder's store (once: `imported`), then the device. `half`: the process ends between them. */
function begin (s: State, half = false): 'started' | 'nothing' | 'not-admitted' {
  const L = s.L, can = startable(s)
  if (L.holds !== null || can !== 'started') return can
  L.imported = true
  if (!half) L.holds = structuredClone(s.T.attempts[L.active!.code]!.packed as Holds)
  return 'started'
}

/** a state of its own, like the one given (a state is plain data: objects, arrays, texts, numbers, null) */
function copy<T> (x: T): T {
  if (x === null || typeof x !== 'object') return x
  if (Array.isArray(x)) return x.map(copy) as T
  const o: Record<string, unknown> = {}
  for (const k in x) o[k] = copy((x as Record<string, unknown>)[k])
  return o as T
}
const L0 = (s: State): State['L'] => s.L
/** The whole rule: the state after the step, and what came of it. Throws where the step cannot be taken. */
export function take (before: State, step: string | Parsed): { state: State, outcome: string } {
  const p = typeof step === 'string' ? parse(step) : step
  const no = why(before, p)
  if (no !== null) throw new Error(`${p.text}: ${no}`)
  return move(before, p)
}
/** The step, where it can be taken. */
function move (before: State, p: Parsed): { state: State, outcome: string } {
  const s = copy(before)
  const { who, act, arg } = p
  const done = (outcome: string): { state: State, outcome: string } => ({ state: s, outcome })
  /** by L's clock; by a phone's, which is behind */
  const over = (c: string, by: 'L' | Phone = 'L'): boolean => s.t >= s.codes[c]! + (by === 'L' ? 0 : LATE)
  if (act === 'time') { s.t += p.seconds!; s.n.times += 1; return done('') }
  // (`L.start!`: what was written is the holder's store; nothing of it is seen before the device began)
  if (act === 'stop') { s[who as Dev].running = false; s.n.stops[who as Dev] += 1; return done('') }
  if (act === 'start!') { begin(s, true); L0(s).running = false; s.n.breaks += 1; return done('') }
  // a process that runs again takes the start up first, where something is confirmed and the device has not begun
  if (act === 'restart') { s[who as Dev].running = true; return done(who === 'L' && s.L.holds === null && s.L.active !== null ? begin(s) : '') }
  if (who === 'B') {
    if (act === 'invite') { s.B.invited = true; s.T.holds.prompts += 1 } else s.B.issued.push(arg)
    return done('')
  }
  const L = s.L
  // ---- the hand-over
  if (who === 'L' && act === 'show') {
    if (L.active !== null) return done('active')
    if (L.pending !== null) return done('waits-for-the-human')
    const c = `c${Object.keys(s.codes).length + 1}`
    s.codes[c] = s.t + CODE_LIFE
    L.code = c; L.bound = null
    return done('shown')
  }
  if (who === 'L' && act === 'hear') {
    const P = p.from as Phone
    if (L.code !== arg) return done('no-code')
    if (over(arg)) return done('expired')
    if (L.bound === null) L.bound = P
    s.answers[`${P}.${arg}`] = L.bound
    return done(L.bound === P ? 'heard' : 'another')
  }
  if (who === 'L' && act === 'handed') {
    const P = p.from as Phone
    if ((L.pending ?? L.active)?.code === arg) return done('already')
    if (L.code === null || L.pending !== null || L.active !== null) return done('no-code')
    if (L.code !== arg) return done('not-for-this-code')
    if (L.bound === null) return done('not-bound')
    if (L.bound !== P) return done('unreadable')
    if (over(arg)) return done('expired')
    L.pending = { from: P, code: arg }; L.code = null; L.bound = null
    return done('taken')
  }
  if (who === 'L' && act === 'confirm') {
    if (L.pending === null) return done(L.active !== null ? 'confirmed' : 'nothing-to-confirm')
    L.active = L.pending; L.pending = null
    return done('confirmed')
  }
  if (who === 'L' && act === 'decline') {
    if (L.pending === null) return done('nothing-to-decline')
    L.pending = null; s.n.declines += 1
    return done('declined')
  }
  if (who === 'L' && act === 'start') return done(begin(s))
  if (who === 'L' && act === 'locked') return done('locked')
  if (act === 'wake') {
    const H = who === 'L' ? L.holds : s.T.holds
    if (H === null) return done('nothing')
    const now = clockOf(s, who as Dev)
    // what waits: offered when due; on the phone the friend takes it and it is done; on the following device it
    // is held back and due again, until seven days after it was first offered
    for (const d of Object.keys(H.waits)) if (H.waits[d]!.first !== null && now >= H.waits[d]!.first! + ACK_ENDS) delete H.waits[d]
    for (const d of dueDocs(H, now)) {
      const w = H.waits[d]!
      if (who === 'T') { delete H.waits[d]; s.B.trusted = true } else { w.n += 1; w.first ??= now; w.next = now + Math.min(ACK_FIRST * 2 ** (w.n - 1), ACK_LONGEST) }
    }
    // seven days after the taking the holder takes the acknowledgement for sent, and offers it no more
    for (const m of Object.keys(H.acks)) if (clockOf(s, who as Dev) >= H.acks[m]!.taken + ACK_ENDS) delete H.acks[m]
    for (const m of due(H, clockOf(s, who as Dev))) { const a = H.acks[m]!; a.n += 1; a.next = clockOf(s, who as Dev) + Math.min(ACK_FIRST * 2 ** (a.n - 1), ACK_LONGEST); add(s.B.delivered, m) }
    return done('awake')
  }
  if ((who === 'T' || who === 'E') && PHONE.includes(act)) {
    const P = s[who]
    if (act === 'report') {
      // the word is for the attempt L confirmed; only the phone whose package that was can check it
      const a = L.active
      const mine = a !== null && a.from === who ? P.attempts[a.code] : undefined
      if (mine === undefined || (mine.stage !== 'sent' && mine.stage !== 'confirmed')) return done('refused')
      mine.stage = 'confirmed'
      return done('confirmed')
    }
    if (act === 'scan') {
      if (over(arg, who)) return done('expired')
      P.attempts[arg] ??= { stage: 'read', packed: null }
      return done('read')
    }
    const a = P.attempts[arg]!
    if (act === 'bound') {
      if (s.answers[`${who}.${arg}`] !== who) return done('another-phone')
      if (a.stage !== 'read') return done('bound')
      if (over(arg, who)) return done('expired')
      a.stage = 'bound'
      return done('bound')
    }
    if (act === 'release') {
      if (a.stage === 'read') return done('not-bound')
      if (a.stage !== 'bound') return done('released')
      if (over(arg, who)) return done('expired')
      a.stage = 'released'
      return done('released')
    }
    if (act === 'admit') {
      if (a.stage === 'read' || a.stage === 'bound') return done('not-released')
      if (a.stage !== 'released') return done('known')
      // first the entry, then the stage; an entry for this attempt is written once
      if (who === 'T' && !s.T.holds.entries.some((id) => s.entries[id]!.kind === 'admitted' && s.entries[id]!.code === arg)) write(s, 'T', s.T.holds, { kind: 'admitted', code: arg }, true)
      a.stage = 'admitted'
      return done('noted')
    }
    if (act === 'pack') {
      if (a.stage === 'read' || a.stage === 'bound' || a.stage === 'released') return done('not-admitted')
      if (a.packed !== null) return done('packed')
      a.packed = who === 'T' ? structuredClone(s.T.holds) : 'another person'
      a.stage = 'packed'
      return done('packed')
    }
    // send
    if (a.packed === null) return done('not-packed')
    if (a.stage === 'packed' && over(arg, who)) return done('not-sent')
    if (a.stage === 'packed') a.stage = 'sent'
    add(s.wire, `${who}.${arg}`)
    return done('sent')
  }
  // ---- beside it
  if (act === 'trust') { s.T.holds.waits[TRUST_SENDS] = { n: 0, next: 0, first: null }; return done('') }
  const x = who as Dev, H = (x === 'T' ? s.T.holds : L.holds)
  if (act === 'learn') {
    const from = (p.from === 'T' ? s.T.holds : L.holds)!
    for (const id of from.entries) add(H!.entries, id)
    return done('')
  }
  if (act === 'accept' || act === 'accept!') {
    if (H === null) return done('refused')
    const got = library(H, arg, clockOf(s, x))
    if (act === 'accept!') { s.n.breaks += 1; s[x].running = false; return done(got) }
    if (!H.entries.some((id) => s.entries[id]!.kind === 'received' && s.entries[id]!.m === arg)) write(s, x, H, { kind: 'received', m: arg }, true)
    arrived(s, H)
    add(s.B.delivered, arg)
    return done(got)
  }
  if (H === null) throw new Error(`${p.text}: L does not run as a device`)
  // (with `!`: the entry stands, open; the process ended before it was applied)
  if (act === 'take' || act === 'take!') {
    write(s, x, H, { kind: 'taken', ids: [...H.inbox].sort(byNumber) }, act === 'take')
    if (act === 'take') arrived(s, H); else { s.n.breaks += 1; s[x].running = false }
    return done('')
  }
  if (act === 'read' || act === 'read!') {
    const upTo = Math.max(...H.lines.map(num))
    if (upTo <= H.mark) s.n.rereads += 1
    write(s, x, H, { kind: 'read', upTo }, act === 'read')
    if (act === 'read') H.mark = Math.max(H.mark, upTo); else { s.n.breaks += 1; s[x].running = false }
    return done('')
  }
  if (act === 'apply') {
    const id = H.entries.filter((e) => !H.applied.includes(e) && s.entries[e]!.deps.every((d) => H.applied.includes(d))).sort()[0]
    if (id === undefined) return done('nothing to apply')
    const e = s.entries[id]!
    let what = 'done'
    if (e.kind === 'received') { what = library(H, e.m!, clockOf(s, x)); add(s.B.delivered, e.m!) } else if (e.kind === 'read') H.mark = Math.max(H.mark, e.upTo!)
    else if (e.kind === 'login') { what = H.ident === null ? 'adopted' : H.ident === e.ident ? 'same' : 'other'; if (H.ident === null) H.ident = e.ident! }
    add(H.applied, id)
    if (e.kind !== 'login') arrived(s, H)
    return done(`${id}: ${what}`)
  }
  if (act === 'answer') { s.B.heard.push(x); s.B.heard.sort(); return done('') }
  // the entry `login`, unless an applied one carries the identifier the device holds
  const note = (): boolean => { if (H.ident === null || H.applied.some((id) => s.entries[id]!.kind === 'login' && s.entries[id]!.ident === H.ident)) return false; write(s, x, H, { kind: 'login', ident: H.ident }, true); return true }
  if (act === 'note') return done(note() ? 'written' : 'nothing to write')
  if (act === 'login' || act === 'login!') {
    if (H.ident === null) H.ident = `k${++s.minted}`
    if (act === 'login') note(); else { s.n.breaks += 1; s[x].running = false }
    add(s.S.accounts, H.ident)
    s.S.sessions[x] = H.ident
    return done(`session as ${H.ident}`)
  }
  throw new Error(`${p.text}: not a step`)
}

/** What the enumeration is bounded by. `codes`: how many codes L shows; `messages`: how many the friend writes;
 *  `logins`: whether each device logs in; `stops`: how often each process ends; `times`: how many `time` (of
 *  TICK seconds: no other length is enumerated); `breaks`: how many steps break off (`!`); `stranger`: whether
 *  another phone reads the codes; `answers`: whether the devices write to the friend (once each); `open`:
 *  whether the person gives trust and the friend invites; `rereads`: how often a conversation that is read is
 *  read again; `forgets`: the carrier hands a message out once, to the first device that takes it, and holds it
 *  for no other (without it: it holds every message for every device, for good). */
export type Bounds = { codes: number, messages: number, logins: Record<Dev, boolean>, stops: Record<Dev, number>, times: number, breaks: number, declines: number, stranger: boolean, answers: boolean, open: boolean, rereads: number, forgets: boolean }
export type Edge = { step: string, outcome: string, to: State }
/** The steps the enumeration takes from a state, with what comes of each: every step of the rule that can be
 *  taken within the bounds (a `learn:` only where it teaches something). */
export function edges (s: State, b: Bounds): Edge[] {
  const out: Edge[] = []
  const offer = (step: string): void => {
    const p = parse(step)
    if (why(s, p) !== null) return
    const r = move(s, p)
    out.push({ step, outcome: r.outcome, to: r.state })
  }
  const codes = Object.keys(s.codes), phones: Phone[] = b.stranger ? ['T', 'E'] : ['T']
  if (codes.length < b.codes) offer('L.show')
  for (const c of codes) {
    for (const P of phones) {
      for (const act of ['scan', 'bound', 'release', 'admit', 'pack', 'send']) offer(`${P}.${act}:${c}`)
      offer(`L.hear:${P}.${c}`); offer(`L.take:${P}.${c}`)
    }
  }
  for (const P of phones) offer(`${P}.learn`)
  offer('L.confirm'); offer('L.start'); offer('L.wake'); offer('T.wake')
  if (s.n.declines < b.declines) offer('L.decline')
  if (s.n.breaks < b.breaks) offer('L.start!')
  for (const call of LOCKED) offer(`L.locked:${call}`)
  const taken = (m: string): boolean => s.T.holds.library.includes(m) || (s.L.holds?.library.includes(m) ?? false)
  for (const x of ['T', 'L'] as const) {
    if (s.n.stops[x] < b.stops[x]) offer(`${x}.stop`)
    offer(`${x}.restart`)
    for (const m of s.B.issued) if (!b.forgets || !taken(m)) offer(`${x}.accept:${m}`)
    for (const act of ['take', 'apply', 'note']) offer(`${x}.${act}`)
    // (the human reads where there is something unread; and again, within its bound)
    const H = x === 'T' ? s.T.holds : s.L.holds, reads = H !== null && (H.lines.some((m) => num(m) > H.mark) || s.n.rereads < b.rereads)
    if (reads) offer(`${x}.read`)
    if (s.n.breaks < b.breaks) { offer(`${x}.take!`); if (reads) offer(`${x}.read!`) }
    if (b.logins[x] && s.S.sessions[x] === undefined) { offer(`${x}.login`); if (s.n.breaks < b.breaks) offer(`${x}.login!`) }
    if (b.answers && !s.B.heard.includes(x)) offer(`${x}.answer`)
    const y = x === 'T' ? 'L' : 'T', from = x === 'T' ? s.T.holds : s.L.holds, to = y === 'T' ? s.T.holds : s.L.holds
    if (from !== null && to !== null && from.entries.some((id) => !to.entries.includes(id))) offer(`learn:${x}>${y}`)
  }
  if (s.n.breaks < b.breaks) for (const m of s.B.issued) if (!b.forgets || !taken(m)) offer(`T.accept!:${m}`)
  if (s.B.issued.length < b.messages) offer(`B.issue:m${s.B.issued.length + 1}`)
  if (b.open) { offer('T.trust'); offer('B.invite') }
  if (s.n.times < b.times) offer('time')
  return out
}

/** What the human, a process's end, the friend, a stranger and time do. Everything else is taken to follow by
 *  itself, and that rests on four things outside the devices: the two devices reach each other (`learn:`, the
 *  answer, the package and the report of the hand-over); the carrier has the message for the device that asks
 *  (`X.accept`; see `forgets`); a process that ended is run again, and a holder is woken (`X.restart`,
 *  `X.wake`); the application starts the device once the human said yes (`L.start`, which a restart takes up). */
export const CHOSEN = /^(E\.|time|B\.|L\.(show|confirm|decline|stop|start!|locked:.*)$|T\.(stop|trust)$|T\.(scan|release):|[TL]\.(take!?|read!?|login!?|answer)$|T\.accept!:)/
/** A state rests: nothing follows by itself. What is left is chosen, or leads back to the same state. */
export const rests = (_s: State, next: Edge[], loops: boolean[]): boolean => next.every((e, i) => CHOSEN.test(e.step) || loops[i])

export type SeenDevice = {
  /** `lines`: the conversation, a message by its name where its line carries the text and the time it was written
   *  with; `mark`: the message the conversation is read up to */
  ident: string | null, inbox: string[], lines: string[], mark: string | null, unread: number, prompts: number,
  /** every entry it knows with what it says (`T.received: received m1`, `T.admitted: admitted L by c1`), and
   *  those it has not applied */
  entries: string[], open: string[]
}
export type Seen = {
  /** per attempt what the phone shows; and the attempts it shows the value to compare for */
  /** `runs`: its process runs */
  T: { runs: boolean, shows: Record<string, string>, values: string[], device: SeenDevice }
  E: { shows: Record<string, string>, values: string[] }
  /** `value`: the phone's attempt whose value L shows; `asks`: the name L asks the human about, and the phone
   *  whose identity the package it holds is of; `active`: the phone whose identity L took */
  /** `imports`: how often its holder's store was written from what was confirmed */
  L: { runs: boolean, code: string | null, value: string | null, asks: { as: string, of: Phone } | null, active: Phone | null, imports: number, device: SeenDevice | null }
  wire: string[]
  B: { delivered: string[], heard: Dev[], trusted: boolean }
  S: { accounts: string[], sessions: Partial<Record<Dev, string>> }
}

/** the name the identity of a phone goes by */
export const AS: Record<Phone, string> = { T: 'Ada', E: 'Eve' }
const says = (e: Entry): string => `${e.kind} ${e.kind === 'received' ? e.m : e.kind === 'taken' ? e.ids!.join('+') : e.kind === 'read' ? `m${e.upTo}` : e.kind === 'login' ? e.ident : `L by ${e.code}`}`
const seenDevice = (s: State, H: Holds): SeenDevice => ({
  ident: H.ident, inbox: [...H.inbox], lines: [...H.lines], mark: H.mark === 0 ? null : `m${H.mark}`, unread: H.lines.filter((m) => num(m) > H.mark).length, prompts: H.prompts,
  entries: H.entries.map((id) => `${id}: ${says(s.entries[id]!)}`).sort(), open: H.entries.filter((id) => !H.applied.includes(id)),
})
const seenPhone = (P: { attempts: Record<string, Attempt> }): { shows: Record<string, string>, values: string[] } => ({
  shows: Object.fromEntries(Object.entries(P.attempts).map(([c, a]) => [c, SHOWS[a.stage]])),
  values: Object.entries(P.attempts).filter(([, a]) => a.stage !== 'read').map(([c]) => c),
})
/** What is seen of a state. */
export function seen (s: State): Seen {
  const held = s.L.pending ?? s.L.active
  return {
    T: { runs: s.T.running, ...seenPhone(s.T), device: seenDevice(s, s.T.holds) }, E: seenPhone(s.E),
    L: {
      runs: s.L.running, code: s.L.code, value: held !== null ? `${held.from}.${held.code}` : s.L.code !== null && s.L.bound !== null ? `${s.L.bound}.${s.L.code}` : null,
      asks: s.L.pending === null ? null : { as: AS[s.L.pending.from], of: s.L.pending.from }, active: s.L.active?.from ?? null, imports: s.L.imported ? 1 : 0, device: s.L.holds === null ? null : seenDevice(s, s.L.holds),
    },
    wire: [...s.wire], B: { delivered: [...s.B.delivered], heard: [...s.B.heard], trusted: s.B.trusted }, S: structuredClone(s.S),
  }
}

/** What crosses a border at a step, in its order: what a camera read, what was handed from one device to the
 *  other, what a device gave the carrier or held back, what the service handed a browser. Every name in it is
 *  whose the thing is: a code by its number, a word, an answer and a package by the phone's attempt. */
export function crosses (p: Parsed, outcome: string, before: State, after: State): string[] {
  const { who, act, arg } = p
  if (who === 'L' && act === 'show') return outcome === 'shown' ? [`L shows ${after.L.code}`] : []
  if (act === 'scan') return [`${who} reads ${arg}`]
  if (act === 'hear') return [`L hears ${p.from}.${arg}`, ...(outcome === 'heard' || outcome === 'another' ? [`L answers ${p.from}.${arg}: bound to ${after.answers[`${p.from}.${arg}`]}.${arg}`] : [])]
  if (act === 'bound') return [`${who} is handed the answer to ${who}.${arg}: bound to ${before.answers[`${who}.${arg}`]}.${arg}`]
  if (act === 'send') return outcome === 'sent' ? [`${who} gives the package of ${who}.${arg}`] : []
  if (act === 'handed') return [`L is handed the package of ${p.from}.${arg}`]
  if (act === 'report') return before.L.active !== null ? [`L reports ${before.L.active.code}`, `${who} is handed the report of ${before.L.active.code}`] : [`${who} is handed no report`]
  if (act === 'wake') {
    const H = who === 'T' ? before.T.holds : before.L.holds
    if (H === null) return []
    return [...dueDocs(H, clockOf(before, who as Dev)).map((d) => (who === 'T' ? `T gives the carrier ${d}` : `L holds back ${d}`)), ...due(H, clockOf(before, who as Dev)).map((m) => `${who} acknowledges ${m}`)]
  }
  if (who === 'B' && act === 'invite') return [`T gives the carrier ${INVITED_SENDS}`]
  if (act === 'accept') return outcome === 'refused' ? [] : [`${who} acknowledges ${arg}`]
  if (act === 'apply') { const m = /^(\S+): (unique|duplicate-known)$/.exec(outcome); return m ? [`${who} acknowledges ${before.entries[m[1]!]!.m}`] : [] }
  if (act === 'answer') return [`${who} gives the carrier a message`]
  if (act === 'login' || act === 'login!') return [`the service hands out ${outcome.slice('session as '.length)} to the browser of ${who}`]
  return []
}

/** The states of a run, the first being the start; with each step as it was read, its outcome and what crossed. */
export function run (steps: string[]): Array<{ step: Parsed | null, state: State, outcome: string, calls: string[] }> {
  const out: Array<{ step: Parsed | null, state: State, outcome: string, calls: string[] }> = [{ step: null, state: start(), outcome: '', calls: [] }]
  for (const text of steps) { const p = parse(text), b = out[out.length - 1]!.state, r = take(b, p); out.push({ step: p, ...r, calls: crosses(p, r.outcome, b, r.state) }) }
  return out
}
