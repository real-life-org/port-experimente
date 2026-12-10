// The rule of the second cut: a login a person made on one device, used on
// the other. A has a phone (T) and a laptop (L) over one seed and two
// stores; S is a service that keeps one account per identifier it handed
// to its application.
//
// Three things are observed apart and never taken for one another: which
// identifier a device holds; which identifier the service accepted; in
// which account a browser has a session.
//
// Every step has one effect:
//
//   S.start:X    the service made an attempt for the browser on X (a link)
//   X.open       X read the link and checked the request and the service's log
//   X.confirm    X's decision stands in its store: for a first login the
//                identifier it wrote, else the one it holds; nothing is sent
//   X.note       the entry `login` stands in X's log, for an identifier X holds
//                and no entry carries that X wrote or applied (`X.note*`: with a head of the
//                service that is not the service's)
//   X.send       X's answer is on its way
//   S.receive:X  the service accepted the answer; no session yet
//   X.redeem     the browser on X came back with the code: the application
//                puts the identifier to an account and gives a session, or,
//                with a code that ran out, nothing
//   code.expires CODE + 1 seconds pass
//   X.stop       X's process ended after the decision, before the answer left
//   X.restart    X runs again and writes a missing entry `login` from its state
//   learn:X>Y    Y knows every entry X knows; nothing is applied
//   Y.apply:e    Y judged the entry e: it took the identifier over, held it
//                already, or holds another one and keeps that as a finding
//   T.gone       the phone is gone
//   L.remove     the human removes the phone on the laptop; the laptop names the
//                phone's newest entry it holds, or says that it holds none
//   L.recover    the human says on the laptop that there is no other device any more
//
// Time is part of the rule, in seconds. Every step takes STEP seconds, and
// the laptop's clock is LATE seconds ahead of the phone's and the
// service's; with `same` clocks no step takes time and the laptop is not
// ahead, so both devices stand in one second until `code.expires`. An
// identifier follows from the seed, the service and the second of the
// device's clock it was written in. A code lives CODE seconds from the
// acceptance of its answer, a request REQUEST seconds from its start; a
// device acts on a request for REQUEST - MARGIN seconds (what happens in
// the last MARGIN seconds depends on the two clocks, and the rule does not
// say it).
//
// This file gives what is seen after each step of a given run. It does not
// enumerate; that is the next cut. What it cannot say, and the enumeration
// will need: a device has one attempt at a time; the human removes the phone
// only once it is gone (a phone that still runs, or is only out of reach,
// is not removed); `restart` is the process running again and the missing
// entry in one step, with no break between the two.

export type Dev = 'T' | 'L'
export const STEP = 2, LATE = 13, CODE = 60, REQUEST = 300, MARGIN = 20
type Stage = 'started' | 'opened' | 'confirmed' | 'sent' | 'received' | 'stopped'
type Entry = { writer: Dev, n: number, ident: string }
type Device = {
  holds: string | null, attempt: Stage | null, since: number, entries: Record<string, Entry>, applied: string[], other: string | null,
  written: number, removed: boolean, recovered: boolean,
}
export type State = {
  same: boolean, t: number, names: string[], T: Device, L: Device, gone: boolean,
  /** when each attempt that is not answered began */
  open: number[], wire: Dev[], accepted: string[], codes: Partial<Record<Dev, { ident: string, at: number }>>,
  accounts: string[], sessions: Partial<Record<Dev, string>>, hint: string | null,
}

export type SeenDevice = { holds: string | null, asked: boolean, entries: string[], open: string[], other: string | null }
export type Seen = {
  T: SeenDevice, L: SeenDevice,
  /** answers on their way */
  wire: Dev[],
  /** the service: attempts that are open, identifiers it accepted */
  service: { open: number, accepted: string[] },
  /** the application behind the service: its accounts, and the account each browser has a session in */
  app: { accounts: string[], sessions: Partial<Record<Dev, string>> },
  hint: string | null,
}

const device = (): Device => ({ holds: null, attempt: null, since: 0, entries: {}, applied: [], other: null, written: 0, removed: false, recovered: false })
export const start = (same = false): State => ({
  same, t: 0, names: [], T: device(), L: device(), gone: false, open: [], wire: [], accepted: [], codes: {}, accounts: [], sessions: {}, hint: null,
})

const no = (step: string, why: string): never => { throw new Error(`${step}: ${why}`) }
const sorted = <T>(xs: T[]): T[] => [...xs].sort()

/** A device notes an identifier it holds where no entry carries it that the device wrote or applied. */
const unnoted = (D: Device): boolean => D.holds !== null && !Object.entries(D.entries).some(([id, e]) => e.ident === D.holds && D.applied.includes(id))

function write (D: Device, x: Dev): void {
  D.entries[`${x}.login`] = { writer: x, n: ++D.written, ident: D.holds! }
  D.applied.push(`${x}.login`)
}

export function apply (before: State, step: string): State {
  const s: State = structuredClone(before)
  if (!s.same) s.t += STEP
  if (step === 'code.expires') { s.t += CODE + 1; return s }
  /** a device acts on its request only while the request holds on either clock */
  const inTime = (D: Device): void => { if (s.t - D.since >= REQUEST - MARGIN) no(step, 'the request ran out') }
  if (step === 'T.gone') { s.gone = true; return s }
  if (step.startsWith('learn:')) {
    const from = step[6] as Dev, to = step[8] as Dev
    if (s.gone && (from === 'T' || to === 'T')) no(step, 'the phone is gone')
    for (const [id, e] of Object.entries(s[from].entries)) s[to].entries[id] ??= e
    return s
  }
  if (step.startsWith('S.')) {
    const [act, x] = step.slice(2).split(':') as [string, Dev]
    const D = s[x]
    if (act === 'start') {
      if (x === 'T' && s.gone) no(step, 'the phone is gone')
      if (D.attempt !== null) no(step, 'an attempt of this device is under way')
      D.attempt = 'started'; D.since = s.t; s.open.push(s.t)
    } else if (act === 'receive') {
      // an answer on its way arrives also when the phone is gone meanwhile
      if (D.attempt !== 'sent') no(step, 'no answer is on its way')
      inTime(D)
      D.attempt = 'received'; s.open.splice(s.open.indexOf(D.since), 1)
      s.wire = s.wire.filter((w) => w !== x)
      if (!s.accepted.includes(D.holds!)) s.accepted.push(D.holds!)
      s.codes[x] = { ident: D.holds!, at: s.t }
    } else no(step, 'not a step')
    return s
  }
  const x = step[0] as Dev, D = s[x]
  const [act, arg] = step.slice(2).split(':')
  if (x !== 'T' && x !== 'L') no(step, 'not a step')
  if (x === 'T' && s.gone) no(step, 'the phone is gone')
  if (act === 'open') {
    if (D.attempt !== 'started') no(step, 'no link to open')
    inTime(D)
    D.attempt = 'opened'
  } else if (act === 'confirm') {
    if (D.attempt !== 'opened') no(step, 'no request is open')
    inTime(D)
    if (D.holds === null) {
      // after the phone was removed, a first login is a new identifier only where the human said so
      if (D.removed && !D.recovered) no(step, 'recover first')
      D.holds = `second ${s.t + (x === 'L' && !s.same ? LATE : 0)}`
      if (!s.names.includes(D.holds)) s.names.push(D.holds)
    }
    D.attempt = 'confirmed'
  } else if (act === 'note' || act === 'note*') {
    if (!unnoted(D)) no(step, 'nothing to note')
    write(D, x)
  } else if (act === 'send') {
    if (D.attempt !== 'confirmed') no(step, 'nothing to send')
    inTime(D)
    D.attempt = 'sent'; s.wire.push(x)
  } else if (act === 'redeem') {
    if (D.attempt !== 'received') no(step, 'nothing to come back with')
    const code = s.codes[x]!
    delete s.codes[x]; D.attempt = null
    if (s.t - code.at < CODE) {
      if (!s.accounts.includes(code.ident)) s.accounts.push(code.ident)
      s.sessions[x] = code.ident
    }
  } else if (act === 'stop') {
    if (D.attempt !== 'confirmed') no(step, 'the process ends between the decision and the answer')
    D.attempt = 'stopped'
  } else if (act === 'restart') {
    if (D.attempt !== 'stopped') no(step, 'the process runs')
    D.attempt = null
    if (unnoted(D)) write(D, x)
  } else if (act === 'apply') {
    const e = D.entries[arg!]
    if (e === undefined || D.applied.includes(arg!)) no(step, 'no such open entry')
    if (D.holds === null) D.holds = e!.ident
    else if (D.holds !== e!.ident) D.other = e!.ident
    D.applied.push(arg!)
  } else if (step === 'L.remove') {
    if (!s.gone) no(step, 'the phone is there')
    const newest = Object.entries(D.entries).filter(([, e]) => e.writer === 'T').sort((a, b) => b[1].n - a[1].n)[0]
    s.hint = newest ? newest[0] : 'none'; D.removed = true
  } else if (step === 'L.recover') {
    if (!D.removed) no(step, 'no device was removed')
    D.recovered = true
  } else no(step, 'not a step')
  return s
}

/** What is seen: identifiers by the order they were first written in (`k1`, `k2`). */
export function seen (s: State): Seen {
  const k = (ident: string): string => `k${s.names.indexOf(ident) + 1}`
  const dev = (D: Device): SeenDevice => ({
    holds: D.holds === null ? null : k(D.holds), asked: D.attempt === 'opened', entries: sorted(Object.keys(D.entries)),
    open: sorted(Object.keys(D.entries).filter((id) => !D.applied.includes(id))), other: D.other === null ? null : k(D.other),
  })
  const sessions: Partial<Record<Dev, string>> = {}
  for (const x of ['T', 'L'] as const) if (s.sessions[x] !== undefined) sessions[x] = k(s.sessions[x]!)
  return {
    T: dev(s.T), L: dev(s.L), wire: sorted(s.wire),
    service: { open: s.open.filter((since) => s.t - since < REQUEST).length, accepted: sorted(s.accepted.map(k)) },
    app: { accounts: sorted(s.accounts.map(k)), sessions },
    hint: s.hint,
  }
}

/** The states of a run, the start included. */
export function run (steps: string[], same = false): State[] {
  const out = [start(same)]
  for (const step of steps) out.push(apply(out[out.length - 1]!, step))
  return out
}
