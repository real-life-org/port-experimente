// One message from a friend, two devices of one person: the rule as a small
// model. Nothing here signs, checks or sends; a state is plain data and
// `apply` is the whole rule. The traces under `traces/` are recorded from
// it (traces.ts) and checked against it and against the library
// (tests/own-devices.test.ts).
//
// A has a phone (T) and a laptop (L); B is a friend with one device. The
// carrier holds one copy of the message at A's address until a device
// releases it; until then either device may pick it up.
//
// Every step has one effect:
//
//   B.issue          B wrote the message: it waits in B's outbox
//   carrier.store    the carrier took a copy from B
//   B.reissue        B offers the same message once more (once per run, only while B took no acknowledgement)
//   X.accept         X picked the envelope up, its library took it, and the entry `received` stands in X's log
//                    (one step: the layer does both under one lock, and the library writes inbox and
//                    acknowledgement in one commit; only break a comes between)
//   X.accept!        the same, broken off before the entry (break a)
//   X.release        the carrier deleted its copy (X acknowledged the pickup)
//   X.confirm        B took X's delivery acknowledgement
//   X.take.note      the entry `taken` stands in X's log, open
//   X.take:e         X applied the taken entry e: the line stands, the inbox is empty
//   X.line!:e        the same, broken off after the line (break b)
//   X.clear:e        X finished e after break b: the inbox is empty
//   T.read.note      the human read on the phone: the entry `read` stands in its log, open
//   X.apply:e        X applied the entry e (a `received`, a `read`, or a `taken` that finds nothing in the inbox)
//   learn:X>Y        Y knows every entry X knows; nothing is applied
//   T.gone           the phone is gone: no step of T any more
//   L.remove         the human removes the phone on the laptop: the laptop shows the hint
//   L.issue          the human answers B from the laptop
//   B.accept         B took the answer
//
// At most one break per run. The human reads on the phone only, and removes
// the phone only when nothing else can happen any more: what the laptop
// holds of the phone's log does not change after the phone is gone, so the
// hint is the same at any later moment.

export type Dev = 'T' | 'L'
export const DEVS: Dev[] = ['T', 'L']

export type Device = {
  /** the library took the envelope */
  accepted: boolean
  /** it was taken by an accept that broke off: no `received` entry of this device says so */
  noEntry: boolean
  /** the message is in the library's inbox */
  inbox: boolean
  /** a delivery acknowledgement for B waits in the outbox */
  ack: boolean
  /** the entries of the log this device knows, and those it applied (both sorted: the order of learning decides nothing) */
  known: string[]
  applied: string[]
  /** the taken entry whose line stands while the inbox is not cleared (after break b) */
  lining: string | null
  /** the message is a line of the conversation */
  line: boolean
  /** the read mark covers the line */
  mark: boolean
}
export type State = {
  b: { issued: boolean, offered: boolean, again: boolean, confirmed: Dev[], replyTaken: boolean }
  carrier: { copy: boolean }
  T: Device
  L: Device
  /** every entry written, with what its writer knew then */
  deps: Record<string, string[]>
  /** the phone's own entries in the order it wrote them */
  phoneWrote: string[]
  breaks: number
  /** the last entry of the phone written before its library took the message; '' when none was */
  phoneTookAfter: string | null
  gone: boolean
  /** at the moment the phone went: what could still bring the message to the laptop */
  atLoss: { laptopHolds: boolean, copy: boolean, friendCanOffer: boolean } | null
  removed: boolean
  /** what the laptop names when the phone is removed: the phone's newest entry it holds, or 'never' */
  hint: string | null
  replied: boolean
}

const device = (): Device => ({ accepted: false, noEntry: false, inbox: false, ack: false, known: [], applied: [], lining: null, line: false, mark: false })
export const start = (): State => ({
  b: { issued: false, offered: false, again: false, confirmed: [], replyTaken: false },
  carrier: { copy: false },
  T: device(), L: device(), deps: {}, phoneWrote: [], breaks: 0, phoneTookAfter: null, gone: false, atLoss: null, removed: false, hint: null, replied: false,
})

const kindOf = (id: string): string => id.slice(2)
const alive = (s: State, x: Dev): boolean => !(x === 'T' && s.gone)
/** the device holds the envelope: taken by its library, or as an entry of its log */
export const holds = (d: Device): boolean => d.accepted || d.known.some((e) => kindOf(e) === 'received')
const tookOver = (d: Device): boolean => d.applied.some((e) => kindOf(e) === 'taken')
/** the entry the device applies next: of those it knows, has not applied, and whose dependencies it applied, the first by name */
export function nextOpen (s: State, x: Dev): string | null {
  const d = s[x]
  return d.known.find((e) => !d.applied.includes(e) && s.deps[e]!.every((p) => d.applied.includes(p))) ?? null
}
/** the friend can still bring the message: a copy waits to be stored, or it may offer once more */
const friendCanOffer = (s: State): boolean => s.b.offered || (s.b.issued && !s.b.again && s.b.confirmed.length === 0)

/** The steps that can follow. `both`: the phone also learns from the laptop. The full enumeration runs without
 *  it (the case is the laptop following the phone, and with it the states multiply past what one run holds);
 *  the trace `both-directions` runs with it. */
export function enabled (s: State, both = false): string[] {
  const out: string[] = []
  if (!s.b.issued) return ['B.issue']
  if (s.b.offered) out.push('carrier.store')
  if (!s.b.again && !s.b.offered && s.b.confirmed.length === 0) out.push('B.reissue')
  for (const x of DEVS) {
    if (!alive(s, x)) continue
    const d = s[x]
    // taking a copy that could change nothing is no step
    if (s.carrier.copy && (!d.accepted || d.noEntry)) {
      out.push(`${x}.accept`)
      if (!d.accepted && s.breaks === 0) out.push(`${x}.accept!`)
    }
    if (s.carrier.copy && d.accepted) out.push(`${x}.release`)
    if (d.ack && !s.b.confirmed.includes(x)) out.push(`${x}.confirm`)
    if (d.inbox && !d.known.includes(`${x}.taken`)) out.push(`${x}.take.note`)
    if (x === 'T' && d.line && !d.mark && !d.known.includes('T.read')) out.push('T.read.note')
    const e = nextOpen(s, x)
    if (e !== null) {
      if (d.lining === e) out.push(`${x}.clear:${e}`)
      else if (kindOf(e) === 'taken' && d.inbox) {
        out.push(`${x}.take:${e}`)
        if (s.breaks === 0) out.push(`${x}.line!:${e}`)
      } else out.push(`${x}.apply:${e}`)
    }
    const y: Dev = x === 'T' ? 'L' : 'T'
    if ((both || y === 'L') && alive(s, y) && d.known.some((k) => !s[y].known.includes(k))) out.push(`learn:${x}>${y}`)
  }
  if (!s.gone) out.push('T.gone')
  if (s.gone && !s.removed && out.length === 0) out.push('L.remove')
  if (s.removed && !s.replied) out.push('L.issue')
  if (s.replied && !s.b.replyTaken) out.push('B.accept')
  return out
}

export function apply (state: State, step: string, both = false): State {
  if (!enabled(state, both).includes(step)) throw new Error(`not enabled: ${step}`)
  return move(state, step)
}

/** The effect of a step that is enabled. */
function move (state: State, step: string): State {
  const s: State = structuredClone(state)
  const done_ = (d: Device, id: string): void => { d.applied = [...d.applied, id].sort() }
  const write = (x: Dev, kind: string, done: boolean): void => {
    const id = `${x}.${kind}`
    s.deps[id] = [...s[x].known]
    s[x].known = [...s[x].known, id].sort()
    if (done) done_(s[x], id)
    if (x === 'T') s.phoneWrote.push(id)
  }
  /** the envelope goes into the log of the device that took it, unless its log holds it already (a sister's entry) */
  const note = (x: Dev): void => { if (!s[x].known.some((k) => kindOf(k) === 'received')) write(x, 'received', true) }
  /** the library takes the envelope for the first time on this device */
  const take = (x: Dev, brokeOff = false): void => {
    const d = s[x]
    d.accepted = true
    if (!s.b.confirmed.includes(x)) d.ack = true
    // a message the person's devices took over before it arrived here goes straight into the conversation;
    // an accept that breaks off leaves it in the inbox, for the application's next take-over
    if (tookOver(d) && !brokeOff) d.line = true
    else d.inbox = true
    if (x === 'T' && s.phoneTookAfter === null) s.phoneTookAfter = s.phoneWrote[s.phoneWrote.length - 1] ?? ''
  }
  if (step === 'B.issue') { s.b.issued = true; s.b.offered = true; return s }
  if (step === 'carrier.store') { s.b.offered = false; s.carrier = { copy: true }; return s }
  if (step === 'B.reissue') { s.b.again = true; s.b.offered = true; return s }
  if (step === 'B.accept') { s.b.replyTaken = true; return s }
  if (step === 'T.gone') {
    s.gone = true
    s.atLoss = { laptopHolds: holds(s.L), copy: s.carrier.copy, friendCanOffer: friendCanOffer(s) }
    return s
  }
  if (step === 'L.remove') {
    s.removed = true
    s.hint = [...s.phoneWrote].reverse().find((id) => s.L.known.includes(id)) ?? 'never'
    return s
  }
  if (step === 'L.issue') { s.replied = true; return s }
  if (step.startsWith('learn:')) {
    const [x, y] = [step[6] as Dev, step[8] as Dev]
    s[y].known = [...new Set([...s[y].known, ...s[x].known])].sort()
    return s
  }
  const x = step[0] as Dev, d = s[x]
  const [act, e] = step.slice(2).split(':') as [string, string | undefined]
  switch (act) {
    case 'accept': case 'accept!': {
      if (!d.accepted) {
        take(x, act === 'accept!')
        if (act === 'accept!') { d.noEntry = true; s.breaks++ } else note(x)
      } else {
        if (!s.b.confirmed.includes(x)) d.ack = true
        // the library answers a repeated envelope as known; the entry a broken accept left out is written now
        if (d.noEntry) { d.noEntry = false; note(x) }
      }
      break
    }
    case 'release': s.carrier.copy = false; break
    case 'confirm': s.b.confirmed = [...s.b.confirmed, x].sort() as Dev[]; d.ack = false; break
    case 'take.note': write(x, 'taken', false); break
    case 'read.note': write(x, 'read', false); break
    case 'take': d.line = true; d.inbox = false; done_(d, e!); break
    case 'line!': d.line = true; d.lining = e!; s.breaks++; break
    case 'clear': d.inbox = false; d.lining = null; done_(d, e!); break
    case 'apply': {
      const kind = kindOf(e!)
      if (kind === 'received' && !d.accepted) take(x)
      if (kind === 'read') d.mark = true
      done_(d, e!)
      break
    }
    default: throw new Error(`unknown step: ${step}`)
  }
  return s
}

/** What a person, the friend and the carrier show after a step: what the run against the library is compared on. */
export type Seen = {
  carrier: boolean
  B: { confirmed: Dev[], replyTaken: boolean }
  T: SeenDevice
  L: SeenDevice
  hint: string | null
}
/** `library`: its library took the envelope. `log`: its log holds the envelope (an entry `received`, its own or a sister's). */
export type SeenDevice = { library: boolean, log: boolean, inbox: number, lines: number, unread: number, open: string[] }
const seenDevice = (d: Device): SeenDevice => ({
  library: d.accepted, log: d.known.some((e) => kindOf(e) === 'received'), inbox: d.inbox ? 1 : 0, lines: d.line ? 1 : 0, unread: d.line && !d.mark ? 1 : 0,
  open: d.known.filter((e) => !d.applied.includes(e)).sort(),
})
export const seen = (s: State): Seen => ({
  carrier: s.carrier.copy, B: { confirmed: s.b.confirmed, replyTaken: s.b.replyTaken }, T: seenDevice(s.T), L: seenDevice(s.L), hint: s.hint,
})

/** Runs the steps from the start and returns every state on the way, the start first. */
export function run (steps: string[], both = false): State[] {
  const out = [start()]
  for (const step of steps) out.push(apply(out[out.length - 1]!, step, both))
  return out
}

/** Visits every state that can be reached, once, with the steps leading out of it and where they lead.
 *  Returns how many states there are and how many of them can reach an end (a state with no step left).
 *  Holds no state after its visit: there are several hundred thousand. */
export function explore (digest: (text: string) => string, visit: (state: State, next: Array<{ step: string, to: State }>) => void): { states: number, canEnd: number } {
  const index = new Map<string, number>()
  const from: number[] = [], to: number[] = [], ends: number[] = []
  const first = start()
  index.set(digest(JSON.stringify(first)), 0)
  const todo: Array<[number, State]> = [[0, first]]
  while (todo.length) {
    const [i, s] = todo.pop()!
    const next = enabled(s).map((step) => ({ step, to: move(s, step) }))
    if (!next.length) ends.push(i)
    for (const n of next) {
      const k = digest(JSON.stringify(n.to))
      let j = index.get(k)
      if (j === undefined) { j = index.size; index.set(k, j); todo.push([j, n.to]) }
      from.push(i); to.push(j)
    }
    visit(s, next)
  }
  // backwards from the ends: which states can reach one
  const n = index.size, count = new Int32Array(n + 1)
  for (const j of to) count[j + 1]!++
  for (let i = 0; i < n; i++) count[i + 1]! += count[i]!
  const back = new Int32Array(to.length), fill = count.slice(0, n)
  for (let e = 0; e < to.length; e++) back[fill[to[e]!]!++] = from[e]!
  const can = new Uint8Array(n), stack = [...ends]
  for (const e of ends) can[e] = 1
  while (stack.length) {
    const j = stack.pop()!
    for (let e = count[j]!; e < count[j + 1]!; e++) { const i = back[e]!; if (!can[i]) { can[i] = 1; stack.push(i) } }
  }
  return { states: n, canEnd: can.reduce((a, b) => a + b, 0) }
}
