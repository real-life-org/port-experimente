// Waking, flow B1: registering and changing. A small model, not the library: a state is plain data and `step` is the
// whole rule. The walk (register-walk.ts) runs every schedule of a small setup (register-setups.ts); the traces
// (traces-b1/*.json) are written from it. Deleting is here only as far as two identities need it (one deleted while the
// other works); its order, the gateway's store, addresses and devices are flow B2.
//
// One installation: its push channel (the token, `tok`, and whether the OS still has it, `chan`), its controller `C`,
// its identities and their accounts, all at our mediator `M`. The gateway, the mediator and the network stand as
// trust-protocol binding/README.md ("Waking, part 2") measured them and the source shows them, not as wished:
//
//   register   makes a new handle for the token, every time; no more than `cap` live handles per token, across
//              controllers ("too many handles"); refused handles cost nothing.
//   provision  sets a handle's allowlist; an unknown handle is answered `taskFailed` "unknown handle", the only proof
//              of loss; a rate limit is `taskFailed` too and proves nothing.
//   sweep      drops a handle with an empty list (never provisioned or emptied) once its own TTL has passed; the TTL
//              is time, and time is a distribution here: each such handle may go at any moment.
//   unregister the push service answers that a token is permanently unregistered (an old one, after a channel change):
//              the gateway drops the handles on it, provisioned or not.
//   wake/set   replaces the account's entry; no generation, the later write wins; `wakeCapable: true` says nothing
//              about the gateway.
//   network    an order lands, is rate-limited, or is lost; an answer arrives, twice, or never; in any order.
//
// The installation keeps apart what it wants (from the world: notifications allowed, the token, the accounts in use,
// the identities alive), what it knows (`mine`, `old`, `conf`, `loose`, `redo`: durable) and what is under way
// (`ready`, `fly`, `park`: lost in a restart). Registering, provisioning, setting and clearing are effects of the rule:
// after every step it prepares an order for each target whose known value is not the wanted one, that is to be
// asserted again, or where an earlier order whose outcome is unknown asks for another value than the one now wanted
// (`plan`; decision (d), Anton, 20 December 2026: an uncertain order and a changed wanted state are set or cleared
// at once). Preparing, sending, taking effect at the service and the answer are separate steps. One order per target
// is under way at a time; a stale order is dropped right before the send. Only the answer to an order sent after the
// last doubt confirms: a late answer that contradicts the wanted value puts the target in doubt again and takes the
// confirming power from the order now under way. An order that times out is parked with its value until the next
// login, where everything uncertain is asserted again and every handle is probed (E4: the probe is a provision).

export type MutationB = 'neverRegister' | 'firstAccountOnly' | 'sharedHandle' | 'deleteChannel' | 'clearSharedHandle' | 'foreignTrigger'
  | 'capableMeansHeld' | 'anyFailureMeansLost' | 'staleSet' | 'staleAnswer' | 'lateProvision' | 'forgetAfterCrash' | 'rotationLeaks'
  | 'clearFirstOnly' | 'waitForDelete' | 'eraseBeforeSend' | 'registerForever' | 'waitForRegistration'
  | 'waitAfterBusy' | 'skipOldProbe' | 'staleRegister' | 'staleEmpty' | 'forgetPendingEnd' | 'trustTimeout' | 'busyMeansConfirmed'
  | 'rotateSet' | 'rotateProvision'
/** The bounds of the walk: how often the world and the services may do each thing. */
export const LIMIT = { toggles: 0, rotations: 0, ends: 0, deletes: 0, logins: 0, crashes: 0, posts: 0, losses: 0, dups: 0, busy: 0, sweeps: 0, foreign: 0, timeouts: 0, unreg: 0 }
export type Limit = typeof LIMIT
/** `ids`: identity → its accounts; `foreign`: live handles of a foreign controller on our token; `wake: false` takes the
 *  whole wake path away (Z3); `fifo`: orders land in the order sent (a bound of the walk where overtaking is not the
 *  case under study); `anyAnswer`: answers come back in any order, otherwise in the order given. */
export type Setup = { ids: Record<string, string[]>, cap?: number, foreign?: number, limit?: Partial<Limit>, fifo?: true, anyAnswer?: true, wake?: false, mutate?: MutationB }
export const HOME = 'M', CAP = 4
/** A handle at the gateway; `for` is a note of the model (which identity's registration made it), not a gateway field. */
export type Handle = { h: string, tok: number, ctl: 'C' | 'F', for?: string, allow: string, gone?: true }
/** `t`: the target, `r:<identity>` (register), `g:<handle>` (provision) or `m:<account>` (wake/set); `v` the value. */
/** `cov`: on an order whose outcome is unknown, that a later order to its target has been confirmed since */
export type Order = { o: number, t: string, v: string, tok: number, cov?: true }
export type Answer = Order & { res: string, dup?: true }
export type State = {
  // the world: what the person and the OS do, and what delivery holds (Z3)
  allowed: boolean, tok: number, chan: boolean, use: Record<string, boolean>, alive: Record<string, boolean>, deleted: Record<string, boolean>
  world: Record<string, number>, posted: number
  // the services and the network
  gw: Handle[], med: Record<string, string>, net: Order[], back: Answer[], svc: Record<string, number>
  // the installation: durable, then volatile
  mine: Record<string, string>, old: Record<string, string>, conf: Record<string, string>, loose: Order[], redo: string[]
  ready: Order[], fly: Record<string, Order>, park: Record<string, string>
}
export type Event =
  | { forbid: true } | { allow: true } | { rotate: true } | { end: string } | { del: string, net: boolean } | { login: true } | { crash: true } | { post: true }
  | { land: number } | { busy: number } | { lose: number } | { dup: number } | { reply: number } | { sweep: string } | { unreg: true } | { foreign: true }
  | { send: number } | { timeout: string }

export const limits = (setup: Setup): Limit => ({ ...LIMIT, ...setup.limit })
export const accounts = (setup: Setup): string[] => Object.values(setup.ids).flat()
export const idOf = (setup: Setup, a: string): string => Object.keys(setup.ids).find((i) => setup.ids[i]?.includes(a)) as string
export function start (setup: Setup): State {
  const ids = Object.keys(setup.ids), all = accounts(setup), s: State = {
    allowed: true, tok: 1, chan: true, use: Object.fromEntries(all.map((a) => [a, true])), alive: Object.fromEntries(ids.map((i) => [i, true])), deleted: {},
    world: {}, posted: 0,
    gw: Array.from({ length: setup.foreign ?? 0 }, (_, n) => ({ h: `f${n + 1}`, tok: 1, ctl: 'F' as const, allow: 'K' })), med: {}, net: [], back: [], svc: {},
    mine: {}, old: {}, conf: Object.fromEntries(all.map((a) => [`m:${a}`, ''])), loose: [], ready: [], fly: {}, park: {}, redo: [],
  }
  if (setup.wake !== false) plan(setup, s)
  return s
}

/** D3, E1, L2: an identity wants waking while it is alive, notifications are allowed and one of its accounts is in use. */
const on = (setup: Setup, s: State, i: string): boolean => !!s.alive[i] && s.allowed && (setup.ids[i] ?? []).some((a) => s.use[a])
/** A new order's id: one above every id still alive (prepared, under way, in the network, timed out). An id comes back
 *  only once nothing anywhere can name it, so equal situations are equal states. */
const nextId = (s: State): number => 1 + Math.max(0, ...[...s.ready, ...s.net, ...s.back, ...Object.values(s.fly), ...s.loose].map((x) => x.o))
const owner = (s: State, h: string): string | undefined => Object.keys(s.mine).find((i) => s.mine[i] === h) ?? s.old[h]
/** What the installation wants at a target, from what it knows; undefined: nothing to do there now. */
export function want (setup: Setup, s: State, t: string): string | undefined {
  const k = t[0], x = t.slice(2), mut = setup.mutate, first = Object.keys(setup.ids)[0]
  if (k === 'r') return on(setup, s, x) && !s.mine[x] && mut !== 'neverRegister' && (mut !== 'sharedHandle' || x === first) ? `${s.tok}` : undefined
  if (k === 'm') {
    const i = idOf(setup, x)
    if (!s.alive[i]) return undefined
    if (!on(setup, s, i) || !s.use[x]) return ''
    return mut === 'firstAccountOnly' && setup.ids[i]?.[0] !== x ? undefined : s.mine[i]
  }
  const i = Object.keys(s.mine).find((j) => s.mine[j] === x)
  if (i === undefined) return x in s.old ? '' : undefined
  if (mut === 'clearSharedHandle' && setup.ids[i]?.some((a) => !s.use[a])) return ''
  return on(setup, s, i) ? (mut === 'foreignTrigger' ? 'K,M' : HOME) : ''
}
const targets = (setup: Setup, s: State): string[] =>
  [...Object.keys(setup.ids).map((i) => `r:${i}`), ...accounts(setup).map((a) => `m:${a}`), ...new Set([...Object.values(s.mine), ...Object.keys(s.old)].map((h) => `g:${h}`))]
const targetsOf = (setup: Setup, s: State, i: string): string[] =>
  [`r:${i}`, ...(setup.ids[i] ?? []).map((a) => `m:${a}`), ...Object.keys(s.old).filter((h) => s.old[h] === i).map((h) => `g:${h}`), ...(s.mine[i] ? [`g:${s.mine[i]}`] : [])]

/** The rule's effect after every step: an order for each target whose known value is not the wanted one, or that is to
 *  be asserted again, unless one is under way, prepared, or parked with that value. */
function plan (setup: Setup, s: State): void {
  if (setup.mutate === 'sharedHandle') { const [f, ...rest] = Object.keys(setup.ids); for (const i of rest) if (f && s.mine[f] && !s.mine[i] && s.alive[i]) s.mine[i] = s.mine[f] as string }
  for (const t of targets(setup, s)) {
    const d = want(setup, s, t)
    const doubt = s.redo.includes(t) || s.loose.some((x) => x.t === t && !x.cov && x.v !== d)
    if (d === undefined || (s.conf[t] === d && !doubt) || s.fly[t] || s.ready.some((x) => x.t === t) || s.park[t] === d) continue
    s.ready.push({ o: nextId(s), t, v: d, tok: s.tok })
  }
}

/** The services: what an order does where it lands, and the result they answer. */
function apply (setup: Setup, s: State, x: Order): string {
  const k = x.t[0], y = x.t.slice(2)
  if (k === 'r') {
    if (s.gw.filter((h) => !h.gone && h.tok === x.tok).length >= (setup.cap ?? CAP)) { s.svc.full = 1; return 'full' }
    const h = `h${s.gw.filter((z) => z.ctl === 'C').length + 1}`
    s.gw.push({ h, tok: x.tok, ctl: 'C', for: y, allow: '' }); return h
  }
  if (k === 'g') { const h = s.gw.find((z) => z.h === y && !z.gone); if (!h) return 'unknown'; h.allow = x.v; return 'ok' }
  s.med[y] = x.v; return 'ok'
}

/** The installation hears an answer. The answer to the order under way confirms its value and covers every earlier
 *  order of the target whose outcome is unknown. A late answer (an order that timed out, or was under way at a restart)
 *  confirms only what is wanted, with nothing under way and no doubt; if it contradicts the wanted value, the target is
 *  in doubt and the order now under way loses its power to confirm, since either may have landed last. A duplicate, or
 *  an answer for a deleted identity, changes nothing. */
function hear (setup: Setup, s: State, a: Answer): void {
  const mut = setup.mutate, k = a.t[0], y = a.t.slice(2), cur = s.fly[a.t]?.o === a.o, late = s.loose.some((x) => x.o === a.o)
  if (!cur && !late) return
  if (cur) delete s.fly[a.t]; else { s.loose = s.loose.filter((x) => x.o !== a.o); delete s.park[a.t] }
  const f = s.fly[a.t]
  if (late && mut === 'staleAnswer' && f) { s.conf[a.t] = f.v; delete s.fly[a.t]; return }
  const forget = (): void => { const i = owner(s, y); if (i !== undefined && s.mine[i] === y) delete s.mine[i]; delete s.old[y]; delete s.conf[a.t]; s.redo = s.redo.filter((t) => t !== a.t) }
  if (a.res === 'busy') {
    if (cur) s.park[a.t] = a.v
    if (cur && mut === 'busyMeansConfirmed') s.conf[a.t] = a.v
    if (cur && k === 'g' && mut === 'anyFailureMeansLost') { const i = owner(s, y); if (i !== undefined) delete s.mine[i] }
    return
  }
  if (k === 'r') {
    // a late registration's handle is never provisioned; the gateway sweeps it
    if (cur && a.res === 'full') { if (mut !== 'registerForever') s.park[a.t] = a.v } else if (cur && a.tok === s.tok && on(setup, s, y) && !s.mine[y]) s.mine[y] = a.res
    return
  }
  if (a.res === 'unknown') { forget(); return }            // the one proof that the gateway lost the handle (E4)
  const d = want(setup, s, a.t)
  if (cur) {
    s.conf[a.t] = a.v; s.redo = s.redo.filter((t) => t !== a.t); s.loose = s.loose.map((x) => (x.t === a.t ? { ...x, cov: true } : x))
    if (mut === 'forgetPendingEnd' && k === 'm' && a.v && d === '') s.park[a.t] = ''
  } else if (a.v !== d) {
    if (!s.redo.includes(a.t)) s.redo.push(a.t)
    if (f) { s.loose.push(f); delete s.fly[a.t] }
  } else if (!f && !s.redo.includes(a.t)) s.conf[a.t] = a.v
  if (mut === 'clearFirstOnly' && cur && k === 'm' && a.v === '') for (const b of setup.ids[idOf(setup, y)] ?? []) { s.conf[`m:${b}`] = ''; s.ready = s.ready.filter((x) => x.t !== `m:${b}`) }
  if (mut === 'capableMeansHeld' && k === 'm' && a.v) s.conf[`g:${a.v}`] = HOME   // wakeCapable: true, read as the gateway holding it
}

// orders are never changed once made; handles and answers are, so they are copied
const copy = (s: State): State => ({
  ...s, use: { ...s.use }, alive: { ...s.alive }, deleted: { ...s.deleted }, world: { ...s.world }, gw: s.gw.map((h) => ({ ...h })), med: { ...s.med },
  net: [...s.net], back: s.back.map((a) => ({ ...a })), svc: { ...s.svc }, mine: { ...s.mine }, old: { ...s.old }, conf: { ...s.conf },
  loose: [...s.loose], ready: [...s.ready], fly: { ...s.fly }, park: { ...s.park }, redo: [...s.redo],
})
const take = <T extends { o: number }>(xs: T[], o: number): T | undefined => { const i = xs.findIndex((x) => x.o === o); return i < 0 ? undefined : xs.splice(i, 1)[0] }

/** The rule: the state after `e`, or null where `e` cannot happen. */
export function step (setup: Setup, prev: State, e: Event): State | null {
  const s = copy(prev), L = limits(setup), mut = setup.mutate, wake = setup.wake !== false
  const count = (c: Record<string, number>, k: keyof Limit): boolean => (c[k] ?? 0) < L[k] && ((c[k] = (c[k] ?? 0) + 1), true)
  if ('forbid' in e || 'allow' in e) {
    if (s.allowed === 'allow' in e || !count(s.world, 'toggles')) return null
    s.allowed = 'allow' in e
  } else if ('rotate' in e) {
    if (!count(s.world, 'rotations')) return null
    s.tok++
    // the OS hands a new token: every handle of the old one is to be emptied, and each identity registers anew
    if (wake) for (const i of Object.keys(s.mine)) { if (mut !== 'rotationLeaks') s.old[s.mine[i] as string] = i; delete s.mine[i] }
  } else if ('end' in e) {
    if (!s.use[e.end] || !count(s.world, 'ends')) return null
    s.use[e.end] = false                                     // L2: this account stops being used
  } else if ('del' in e) {
    const i = e.del
    if (!s.alive[i] || (mut === 'waitForDelete' && Object.values(s.fly).length > 0) || !count(s.world, 'deletes')) return null
    s.alive[i] = false; s.deleted[i] = e.net
    if (wake) {
      // D7, Z4b: with network, every possible deregistration is sent before the keys go; nothing waits for it
      if (e.net && mut !== 'eraseBeforeSend') {
        const hs = Object.keys(s.old).filter((h) => s.old[h] === i).concat(s.mine[i] ? [s.mine[i] as string] : [])
        for (const t of [...(setup.ids[i] ?? []).map((a) => `m:${a}`), ...hs.map((h) => `g:${h}`)]) s.net.push({ o: nextId(s), t, v: '', tok: s.tok })
      }
      const mineTs = new Set(targetsOf(setup, s, i))
      delete s.mine[i]; for (const h of Object.keys(s.old)) if (s.old[h] === i) delete s.old[h]
      for (const t of mineTs) { delete s.conf[t]; delete s.fly[t]; delete s.park[t] }
      s.ready = s.ready.filter((x) => !mineTs.has(x.t)); s.loose = s.loose.filter((x) => !mineTs.has(x.t)); s.redo = s.redo.filter((t) => !mineTs.has(t))
      if (mut === 'deleteChannel') s.chan = false
    }
  } else if ('login' in e) {
    if (!count(s.world, 'logins')) return null
    if (wake) {
      // E4, E5: at every login what is uncertain is asserted again and every handle probed
      s.park = {}
      const held = (h: string): boolean => (mut === 'capableMeansHeld' && s.conf[`g:${h}`] === HOME && Object.values(s.med).includes(h)) || (mut === 'skipOldProbe' && h in s.old)
      for (const t of [...s.loose.map((x) => x.t), ...targets(setup, s).filter((t) => t[0] === 'g' && !held(t.slice(2)))]) if (!s.redo.includes(t)) s.redo.push(t)
    }
  } else if ('crash' in e) {
    if (!count(s.world, 'crashes')) return null
    if (wake) {
      s.loose.push(...Object.values(s.fly)); s.ready = []; s.fly = {}; s.park = {}
      if (mut === 'forgetAfterCrash') for (const as of Object.values(setup.ids)) { const t = `m:${as[as.length - 1]}`, d = as.length > 1 ? want(setup, s, t) : undefined; if (d !== undefined) { s.conf[t] = d; s.loose = s.loose.filter((x) => x.t !== t) } }
    }
  } else if ('post' in e) {
    // a delivery step (send or collect mail): it never waits for waking (Z3)
    if (s.posted >= L.posts || (wake && mut === 'waitForRegistration' && Object.keys(setup.ids).some((i) => on(setup, s, i) && !s.mine[i]))
      || (wake && mut === 'waitAfterBusy' && Object.keys(s.park).length > 0)) return null
    s.posted++
  } else if ('land' in e || 'busy' in e) {
    const o = 'land' in e ? e.land : e.busy
    if (setup.fifo && s.net[0]?.o !== o) return null
    const x = take(s.net, o)
    if (!x || ('busy' in e && !count(s.svc, 'busy'))) return null
    s.back.push({ ...x, res: 'busy' in e ? 'busy' : apply(setup, s, x) })
  } else if ('lose' in e) {
    if (!s.net.some((x) => x.o === e.lose) && !s.back.some((x) => x.o === e.lose)) return null
    if (!count(s.svc, 'losses')) return null
    s.net = s.net.filter((x) => x.o !== e.lose); s.back = s.back.filter((x) => x.o !== e.lose)
  } else if ('dup' in e) {
    const a = s.back.find((x) => x.o === e.dup)
    if (!a || a.dup || !count(s.svc, 'dups')) return null
    a.dup = true
  } else if ('sweep' in e) {
    const h = s.gw.find((x) => x.h === e.sweep && !x.gone && !x.allow)
    if (!h || !count(s.svc, 'sweeps')) return null
    h.gone = true                                            // its own TTL has passed
  } else if ('unreg' in e) {
    if (!s.gw.some((h) => !h.gone && h.tok !== s.tok) || !count(s.svc, 'unreg')) return null
    for (const h of s.gw) if (!h.gone && h.tok !== s.tok) h.gone = true   // the push service: the old token is unregistered
  } else if ('foreign' in e) {
    const h = s.gw.find((x) => x.ctl === 'F' && x.allow && !x.gone)
    if (!h || !count(s.svc, 'foreign')) return null
    h.allow = ''                                             // the foreign controller empties one of its handles
  } else if ('reply' in e) {
    const a = setup.anyAnswer ? s.back.find((x) => x.o === e.reply) : s.back[0]
    if (!a || a.o !== e.reply) return null
    if (a.dup) delete a.dup; else s.back = s.back.filter((x) => x.o !== e.reply)
    if (wake) hear(setup, s, a)
  } else if ('send' in e) {
    if (s.ready[0]?.o !== e.send) return null
    const x = s.ready.shift() as Order
    // the last check, right before the send (Bauregel 3): an order no longer wanted is dropped
    const w = want(setup, s, x.t), k = x.t[0], retired = x.t.slice(2) in s.old || x.v in s.old
    const fresh = w === x.v || (mut === 'staleSet' && k === 'm') || (mut === 'lateProvision' && k === 'g') || (mut === 'staleRegister' && k === 'r' && w !== undefined)
      || (mut === 'staleEmpty' && k === 'g' && x.v === '') || (mut === 'rotateSet' && k === 'm' && retired && !!x.v) || (mut === 'rotateProvision' && k === 'g' && retired && !!x.v)
    if (fresh) { s.fly[x.t] = x; s.net.push(x) }
  } else if ('timeout' in e) {
    const x = s.fly[e.timeout]
    if (!x || s.back.some((a) => a.o === x.o) || !count(s.svc, 'timeouts')) return null   // an answer already waiting is heard
    delete s.fly[e.timeout]
    if (mut === 'trustTimeout' && x.t[0] === 'm' && x.v === '') s.conf[x.t] = ''; else { s.loose.push(x); s.park[x.t] = x.v }
  }
  if (wake) plan(setup, s)
  return s
}

/** Every event worth trying in `s`; `step` decides which can happen. */
export function * events (setup: Setup, s: State): Generator<Event> {
  yield { forbid: true }; yield { allow: true }; yield { rotate: true }
  for (const a of accounts(setup)) yield { end: a }
  for (const i of Object.keys(setup.ids)) { yield { del: i, net: true }; yield { del: i, net: false } }
  yield { login: true }; yield { crash: true }; yield { post: true }
  for (const x of s.net) { if (!setup.fifo || x === s.net[0]) { yield { land: x.o }; yield { busy: x.o } } yield { lose: x.o } }
  // answers come back in the order they were given (orders may overtake each other, answers do not); any may be lost
  for (const a of s.back) { if (setup.anyAnswer || a === s.back[0]) { yield { reply: a.o }; yield { dup: a.o } } yield { lose: a.o } }
  for (const h of s.gw) if (!h.gone && !h.allow) yield { sweep: h.h }
  yield { unreg: true }; yield { foreign: true }
  if (s.ready[0]) yield { send: s.ready[0].o }          // the installation sends what it prepared in order
  for (const t of Object.keys(s.fly)) yield { timeout: t }
}
