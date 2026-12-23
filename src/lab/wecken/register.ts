// Waking, flows B1 (registering and changing) and B2 (deleting and restarting). A small model, not the library: a state
// is plain data and `step` is the whole rule. The walk (register-walk.ts) runs every schedule of a small setup
// (register-setups.ts); the traces (traces-b1/, traces-b2/) are written from it. B2 adds, each only where a setup asks
// for it: the gateway's store (`store`, `snap`), guest accounts at a foreign mediator (`guests`, `kacc`), relationships
// that share an address (`rels`, `rel`), and what an earlier installation or another device left (`before`).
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
// the identities alive), what it knows (`mine`, `old`, `known`, `open`, and `probe`, the probes a login owes: durable)
// and what is under way (`ready`, `fly`, `wait`: lost in a restart). Registering, provisioning, setting and clearing are effects of the rule:
// after every step it prepares the orders it owes (`plan`). Preparing, sending, taking effect at the service and the
// answer are separate steps; one order per target is under way at a time; a stale order is dropped right before the
// send. Allowlists and account entries are confirmed by order numbers per target (REGISTERING.md, "Confirming by
// order numbers"): only the answer to the newest number confirms, an older answer of another value takes the
// confirmation back, the wanted value is sent at once when it changes (D12), and an unconfirmed target waits after a
// time-out until the next reason. At every login every handle is probed (E4: the probe is a provision).

export type MutationB = MutationB1 | MutationB2
export type MutationB1 = 'neverRegister' | 'firstAccountOnly' | 'sharedHandle' | 'deleteChannel' | 'clearSharedHandle' | 'foreignTrigger'
  | 'capableMeansHeld' | 'anyFailureMeansLost' | 'staleSet' | 'staleAnswer' | 'lateProvision' | 'forgetAfterCrash' | 'rotationLeaks'
  | 'clearFirstOnly' | 'waitForDelete' | 'eraseBeforeSend' | 'registerForever' | 'waitForRegistration'
  | 'waitAfterBusy' | 'skipOldProbe' | 'staleRegister' | 'staleEmpty' | 'forgetPendingEnd' | 'trustTimeout' | 'busyMeansConfirmed'
  | 'rotateSet' | 'rotateProvision' | 'parkWanted' | 'ignoreAfterLoss' | 'waitForProbeAfterRotation' | 'oldConfirms' | 'forgetOpen' | 'sameNumber'
  | 'noFromGateway' | 'replayLost' | 'skipEmptyProbe' | 'waitOtherLogin' | 'busyMedCrash'
export type MutationB2 = 'guestSet' | 'restoreDeviceState' | 'keepGuest' | 'firstUseEnds' | 'keepChannel' | 'freshAfterReinstall' | 'timeoutMeansLost' | 'guestLeftAtDelete' | 'probeLostInCrash'
  | 'forgetLostHandle' | 'readGuestService' | 'clearOnlyOwn' | 'dropAllProbesOnUnknown' | 'sleepWithGuest' | 'forgetSecondEnd'
  | 'flushPendingRegister' | 'deleteOfflineGuest' | 'waitForInvitation'
/** The bounds of the walk: how often the world and the services may do each thing. */
export const LIMIT = { toggles: 0, rotations: 0, ends: 0, deletes: 0, logins: 0, crashes: 0, posts: 0, losses: 0, dups: 0, busy: 0, sweeps: 0, foreign: 0, timeouts: 0, unreg: 0, restarts: 0, saves: 0, parts: 0 }
export type Limit = typeof LIMIT
/** `ids`: identity → its accounts; `foreign`: live handles of a foreign controller on our token; `wake: false` takes the
 *  whole wake path away (Z3); `fifo`: orders land in the order sent (a bound of the walk where overtaking is not the
 *  case under study); `anyAnswer`: answers come back in any order, otherwise in the order given. */
/** B2: `store`: the gateway keeps a snapshot it may load on a restart; `guests`: accounts at a foreign mediator `K`
 *  (L3: no handle of ours there, removed at the end of use); `rels`: relationship → the address (account) it uses, an
 *  address ends with its last relationship; `before`: what an earlier installation left (`reinstall`, the same device;
 *  `lost`, a restore on a new device, the old one lost) or another device of the identity with its own account `b1`
 *  (`added`): the handle `d1` of controller `D` on token 0. */
export type Setup = { ids: Record<string, string[]>, cap?: number, foreign?: number, limit?: Partial<Limit>, fifo?: true, anyAnswer?: true, wake?: false, mutate?: MutationB
  store?: true, guests?: string[], rels?: Record<string, string>, before?: 'reinstall' | 'lost' | 'added' }
export const HOME = 'M', CAP = 4
/** A handle at the gateway; `for` is a note of the model (which identity's registration made it), not a gateway field. */
export type Handle = { h: string, tok: number, ctl: 'C' | 'F' | 'D', for?: string, allow: string, gone?: true }
/** `t`: the target, `r:<identity>` (register), `g:<handle>` (provision) or `m:<account>` (wake/set); `v` the value. */
/** `o`: the order's id on the wire; `n`: its number at its target, given at the send (allowlists and entries) */
/** `del`: a deregistration sent at a deletion (so the services' record can tell its loss apart) */
export type Order = { o: number, t: string, v: string, tok: number, n?: number, del?: true }
/** Per allowlist and account entry: the newest number sent and its value, whether it is confirmed, the lowest number
 *  that may still confirm. */
export type Known = { n: number, v: string, ok: boolean, from: number }
export type Answer = Order & { res: string, dup?: true, seen?: true }
/** The services' own record per target, for the oracle: the order whose write stands now, whether it landed after a
 *  newer one (`late`), whether its answer was then lost, and the value the newest landed order wrote. */
export type Written = { o: number, n: number, v: string, top: number, topv: string, late: boolean, lost?: true }
export type State = {
  // the world: what the person and the OS do, and what delivery holds (Z3)
  allowed: boolean, tok: number, chan: boolean, use: Record<string, boolean>, alive: Record<string, boolean>, deleted: Record<string, boolean>
  world: Record<string, number>, posted: number
  // the services and the network
  /** `wire`: the value of the last order sent to each target, as the network saw it */
  gw: Handle[], med: Record<string, string>, net: Order[], back: Answer[], svc: Record<string, number>, wire: Record<string, string>, log: Record<string, Written>
  // the installation: durable, then volatile
  mine: Record<string, string>, old: Record<string, string>, known: Record<string, Known>, open: Order[]
  ready: Order[], fly: Record<string, Order>, wait: Record<string, string>, probe: string[]
  // B2, present only where the setup asks: the gateway's snapshot on disk, the guest accounts that exist at `K`, the
  // relationships still alive (the world)
  snap?: Record<string, { allow: string, gone?: true }>, kacc?: Record<string, boolean>, rel?: Record<string, boolean>
  /** The history of stored values at the services, for a deleted identity's targets (for the oracle alone; Astra 37):
   *  `emptied`, a deregistration's write emptied the stored value; `back`, after that a write of an order sent before
   *  the deletion, or a gateway restart, made it non-empty again; `bad`, anything else did. `pre`: the orders under way
   *  at a deletion (sent before it). */
  post?: Record<string, 'emptied' | 'back' | 'bad'>, pre?: string[]
}
export type Event =
  | { forbid: true } | { allow: true } | { rotate: true } | { end: string } | { del: string, net: boolean, keep?: true } | { login: true } | { crash: true } | { post: true }
  | { land: number } | { busy: number } | { lose: number } | { dup: number } | { reply: number } | { sweep: string } | { unreg: string } | { foreign: true }
  | { send: number } | { timeout: string } | { part: string } | { restart: true } | { save: true }

export const limits = (setup: Setup): Limit => ({ ...LIMIT, ...setup.limit })
export const accounts = (setup: Setup): string[] => Object.values(setup.ids).flat()
export const idOf = (setup: Setup, a: string): string => Object.keys(setup.ids).find((i) => setup.ids[i]?.includes(a)) as string
export function start (setup: Setup): State {
  const ids = Object.keys(setup.ids), all = accounts(setup), s: State = {
    allowed: true, tok: 1, chan: true, use: Object.fromEntries(all.map((a) => [a, true])), alive: Object.fromEntries(ids.map((i) => [i, true])), deleted: {},
    world: {}, posted: 0,
    gw: Array.from({ length: setup.foreign ?? 0 }, (_, n) => ({ h: `f${n + 1}`, tok: 1, ctl: 'F' as const, allow: 'K' })), med: {}, net: [], back: [], svc: {}, wire: {}, log: {},
    mine: {}, old: {}, known: Object.fromEntries(all.map((a) => [`m:${a}`, fresh()])), open: [], ready: [], fly: {}, wait: {}, probe: [],
  }
  if (setup.rels) s.rel = Object.fromEntries(Object.keys(setup.rels).map((r) => [r, true]))
  if (setup.guests) { s.kacc = Object.fromEntries(setup.guests.map((g) => [g, true])); for (const g of setup.guests) s.known[`x:${g}`] = { n: 0, v: 'K', ok: true, from: 0 } }
  const i1 = ids[0] as string
  if (setup.before) {
    // what the earlier installation or the other device left: its handle, on its token, under its controller; device-
    // bound push data is not in the identity's backup, so the installation knows nothing of it (E1, section 8 B)
    s.gw.push({ h: 'd1', tok: 0, ctl: 'D', for: i1, allow: HOME })
    if (setup.before === 'added') s.med.b1 = 'd1'
    else for (const a of setup.ids[i1] ?? []) if (!guest(setup, a)) { s.med[a] = 'd1'; if (setup.mutate !== 'freshAfterReinstall') s.known[`m:${a}`] = { n: 0, v: '?', ok: false, from: 0 } }
    if (setup.mutate === 'restoreDeviceState') { s.mine[i1] = 'd1'; s.known['g:d1'] = { n: 0, v: HOME, ok: true, from: 0 } }
  }
  if (setup.store) s.snap = snapshot(s)
  if (setup.wake !== false) plan(setup, s)
  return s
}
const guest = (setup: Setup, a: string): boolean => !!setup.guests?.includes(a)
const snapshot = (s: State): Record<string, { allow: string, gone?: true }> => Object.fromEntries(s.gw.map((h) => [h.h, h.gone ? { allow: h.allow, gone: true } : { allow: h.allow }]))
/** L2: an address is in use while its account is and, where relationships use it, until the last of them ends. */
export function used (setup: Setup, s: State, a: string): boolean {
  const rs = Object.keys(setup.rels ?? {}).filter((r) => setup.rels?.[r] === a)
  return !!s.use[a] && (!rs.length || (setup.mutate === 'firstUseEnds' ? rs.every((r) => s.rel?.[r]) : rs.some((r) => s.rel?.[r])))
}

/** D3, E1, L2: an identity wants waking while it is alive, notifications are allowed and one of its accounts is in use. */
const on = (setup: Setup, s: State, i: string): boolean => !!s.alive[i] && s.allowed && (setup.ids[i] ?? []).some((a) => !guest(setup, a) && used(setup, s, a))
/** A new order's id: one above every id still alive (prepared, under way, in the network, timed out). An id comes back
 *  only once nothing anywhere can name it, so equal situations are equal states. */
const nextId = (s: State): number => 1 + Math.max(0, ...[...s.ready, ...s.net, ...s.back, ...Object.values(s.fly), ...s.open].map((x) => x.o))
/** an empty account entry or a new handle's empty allowlist: known, confirmed */
const fresh = (): Known => ({ n: 0, v: '', ok: true, from: 0 })
const owner = (s: State, h: string): string | undefined => Object.keys(s.mine).find((i) => s.mine[i] === h) ?? s.old[h]
/** What the installation wants at a target, from what it knows; undefined: nothing to do there now. */
export function want (setup: Setup, s: State, t: string): string | undefined {
  const k = t[0], x = t.slice(2), mut = setup.mutate, first = Object.keys(setup.ids)[0]
  if (k === 'r') return on(setup, s, x) && !s.mine[x] && mut !== 'neverRegister' && (mut !== 'sharedHandle' || x === first) ? `${s.tok}` : undefined
  if (k === 'x') return !s.alive[idOf(setup, x)] ? undefined : used(setup, s, x) || mut === 'keepGuest' ? 'K' : ''   // L3: removed at the end of use
  if (k === 'm') {
    const i = idOf(setup, x)
    if (!s.alive[i] || (guest(setup, x) && mut !== 'guestSet')) return undefined   // L3: no handle of ours at `K`
    if (!on(setup, s, i) || !used(setup, s, x)) return ''
    return mut === 'firstAccountOnly' && setup.ids[i]?.[0] !== x ? undefined : s.mine[i]
  }
  const i = Object.keys(s.mine).find((j) => s.mine[j] === x)
  if (i === undefined) return x in s.old ? '' : undefined
  if (mut === 'clearSharedHandle' && setup.ids[i]?.some((a) => !s.use[a])) return ''
  return on(setup, s, i) ? (mut === 'foreignTrigger' ? 'K,M' : HOME) : ''
}
const targets = (setup: Setup, s: State): string[] =>
  [...Object.keys(setup.ids).map((i) => `r:${i}`), ...accounts(setup).map((a) => `m:${a}`), ...(setup.guests ?? []).map((g) => `x:${g}`), ...new Set([...Object.values(s.mine), ...Object.keys(s.old)].map((h) => `g:${h}`))]
const targetsOf = (setup: Setup, s: State, i: string): string[] =>
  [`r:${i}`, ...(setup.ids[i] ?? []).flatMap((a) => guest(setup, a) ? [`m:${a}`, `x:${a}`] : [`m:${a}`]), ...Object.keys(s.old).filter((h) => s.old[h] === i).map((h) => `g:${h}`), ...(s.mine[i] ? [`g:${s.mine[i]}`] : [])]

/** The rule's effect after every step: an order for each target that owes one (rule 4), unless one is prepared or
 *  under way. A registration is owed while the identity has no handle, unless it waits. */
function plan (setup: Setup, s: State): void {
  const mut = setup.mutate
  if (mut === 'sharedHandle') { const [f, ...rest] = Object.keys(setup.ids); for (const i of rest) if (f && s.mine[f] && !s.mine[i] && s.alive[i]) s.mine[i] = s.mine[f] as string }
  for (const t of targets(setup, s)) {
    const d = want(setup, s, t), K = s.known[t]
    // a target waits for the value it waited with; a change of the wanted value ends the wait (D12)
    if (t in s.wait && s.wait[t] !== d && mut !== 'parkWanted' && mut !== 'forgetPendingEnd') delete s.wait[t]
    const waits = t in s.wait
    if (d === undefined || s.fly[t] || s.ready.some((x) => x.t === t)) continue
    if (mut === 'waitForInvitation' && t[0] === 'g' && d && s.wait['m:inv'] !== undefined) continue
    const owed = t[0] === 'r' ? !waits
      : !!K && ((d !== K.v && !(waits && (mut === 'parkWanted' || mut === 'forgetPendingEnd'))) || s.probe.includes(t) || (!K.ok && !waits))
    if (owed) s.ready.push({ o: nextId(s), t, v: d, tok: s.tok })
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
  if (k === 'g') { const h = s.gw.find((z) => z.h === y && !z.gone); if (!h) { s.svc[`unknown ${y}`] = 1; return 'unknown' } h.allow = x.v; return 'ok' }
  if (k === 'x') { if (s.kacc) s.kacc[y] = !!x.v; return 'ok' }       // messaging/account/remove/0.1 (source, not measured)
  s.med[y] = x.v; return 'ok'
}

/** The installation hears an answer (rules 2, 3; REGISTERING.md). Any answer for a target is a reason to try again.
 *  A duplicate, or an answer for a deleted identity, changes nothing. */
function hear (setup: Setup, s: State, a: Answer): void {
  const mut = setup.mutate, k = a.t[0], y = a.t.slice(2), cur = s.fly[a.t]?.o === a.o
  if (cur) delete s.fly[a.t]
  if (k === 'r') {
    // any answer is a reason to try again; a late handle is taken if none is held yet (else the gateway sweeps it)
    delete s.wait[a.t]
    if (a.res === 'full' || a.res === 'busy') { if (cur && mut !== 'registerForever') s.wait[a.t] = want(setup, s, a.t) ?? '' } else if (a.tok === s.tok && on(setup, s, y) && !s.mine[y]) { s.mine[y] = a.res; s.known[`g:${a.res}`] = fresh() }
    return
  }
  if (!s.open.some((x) => x.o === a.o)) return
  s.open = s.open.filter((x) => x.o !== a.o); delete s.wait[a.t]
  const K = s.known[a.t], n = a.n ?? 0
  if (!K) return
  if (a.res === 'unknown') {                               // the one proof that the gateway lost the handle (E4)
    const i = owner(s, y); if (i !== undefined && s.mine[i] === y) delete s.mine[i]
    s.probe = mut === 'dropAllProbesOnUnknown' ? [] : s.probe.filter((t) => t !== a.t)
    if (mut === 'forgetLostHandle') { delete s.old[y]; delete s.known[a.t]; return }
    // B2 (Astra 34): a gateway that restarts from an older snapshot can bring the handle back, allowed. It stays to be
    // emptied, tried again at every login (it waits until then), and at a deletion.
    if (i !== undefined) s.old[y] = i
    s.known[a.t] = { ...K, v: '', ok: false }; s.wait[a.t] = ''; return
  }
  if (a.res === 'busy') {
    if (n === K.n) { s.wait[a.t] = want(setup, s, a.t) ?? ''; if (mut === 'busyMeansConfirmed' && k === 'g') K.ok = true }
    if (cur && k === 'g' && mut === 'anyFailureMeansLost') { const i = owner(s, y); if (i !== undefined) delete s.mine[i] }
    return
  }
  const f = s.fly[a.t]
  if (mut === 'staleAnswer' && n < K.n && f) { K.ok = true; delete s.fly[a.t]; return }
  if ((n === K.n && (n >= K.from || (mut === 'noFromGateway' && k === 'g'))) || mut === 'oldConfirms') K.ok = true
  else if (a.v !== K.v) { K.ok = false; K.from = K.n + 1 }    // it may have landed after the newest
  const d = want(setup, s, a.t)
  if (mut === 'forgetPendingEnd' && cur && k === 'm' && a.v && d === '') s.wait[a.t] = d
  if (mut === 'clearFirstOnly' && cur && k === 'm' && a.v === '') for (const b of setup.ids[idOf(setup, y)] ?? []) { s.known[`m:${b}`] = { ...fresh(), n: s.known[`m:${b}`]?.n ?? 0 }; s.ready = s.ready.filter((x) => x.t !== `m:${b}`) }
  if (mut === 'capableMeansHeld' && k === 'm' && a.v && s.known[`g:${a.v}`]) s.known[`g:${a.v}`] = { ...(s.known[`g:${a.v}`] as Known), v: HOME, ok: true }
}

// orders are never changed once made; handles and answers are, so they are copied
const copy = (s: State): State => ({
  ...s, use: { ...s.use }, alive: { ...s.alive }, deleted: { ...s.deleted }, world: { ...s.world }, gw: s.gw.map((h) => ({ ...h })), med: { ...s.med },
  net: [...s.net], back: s.back.map((a) => ({ ...a })), svc: { ...s.svc }, wire: { ...s.wire }, mine: { ...s.mine }, old: { ...s.old },
  known: Object.fromEntries(Object.entries(s.known).map(([t, k]) => [t, { ...k }])), open: [...s.open], ready: [...s.ready], fly: { ...s.fly },
  wait: { ...s.wait }, probe: [...s.probe], log: { ...s.log },
  ...(s.snap ? { snap: { ...s.snap } } : {}), ...(s.kacc ? { kacc: { ...s.kacc } } : {}), ...(s.rel ? { rel: { ...s.rel } } : {}),
  ...(s.post ? { post: { ...s.post } } : {}), ...(s.pre ? { pre: [...s.pre] } : {}),
})
/** The services' record of effective writes (B2, Astra 37): computed from what the services store before and after a
 *  step, the event, and the order that was written; never from the installation's bookkeeping. */
const stored = (s: State, t: string): boolean => {
  const y = t.slice(2)
  if (t[0] === 'm') return !!s.med[y]
  if (t[0] === 'x') return !!s.kacc?.[y]
  const h = s.gw.find((z) => z.h === y); return !!h && !h.gone && !!h.allow
}
const orderKey = (x: Order): string => `${x.o}:${x.t}:${x.n ?? ''}`
function history (setup: Setup, prev: State, s: State, e: Event, wrote: Order | undefined): void {
  const dead = Object.keys(setup.ids).filter((i) => !s.alive[i])
  if (!dead.length) return
  const ts = dead.flatMap((i) => [...(setup.ids[i] ?? []).map((a) => guest(setup, a) ? `x:${a}` : `m:${a}`), ...s.gw.filter((h) => h.ctl === 'C' && h.for === i).map((h) => `g:${h.h}`)])
  for (const t of ts) {
    const b = stored(prev, t), a = stored(s, t), by = wrote?.t === t ? wrote : undefined
    if (b && !a && by?.del) (s.post ??= {})[t] = 'emptied'
    else if (!b && a && s.post?.[t]) s.post[t] = 'restart' in e || (!!by && !by.del && !!s.pre?.includes(orderKey(by))) ? 'back' : 'bad'
  }
}
const take = <T extends { o: number }>(xs: T[], o: number): T | undefined => { const i = xs.findIndex((x) => x.o === o); return i < 0 ? undefined : xs.splice(i, 1)[0] }

/** The rule: the state after `e`, or null where `e` cannot happen. */
export function step (setup: Setup, prev: State, e: Event): State | null {
  const s = copy(prev), L = limits(setup), mut = setup.mutate, wake = setup.wake !== false
  let wrote: Order | undefined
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
    s.use[e.end] = false                                     // L2: this account stops being used (an invitation expires,
                                                             // is discarded or completes; a guest address ends)
  } else if ('part' in e) {
    if (!s.rel?.[e.part] || !count(s.world, 'parts')) return null
    const a = setup.rels?.[e.part], firstAlive = Object.keys(setup.rels ?? {}).find((r) => setup.rels?.[r] === a && s.rel?.[r])
    if (!(mut === 'forgetSecondEnd' && firstAlive !== e.part)) s.rel[e.part] = false                                    // a relationship ends; its address ends with its last one
  } else if ('del' in e) {
    const i = e.del
    const last = !Object.keys(s.alive).some((j) => j !== i && s.alive[j])
    if (!s.alive[i] || (e.keep && !(e.net && last)) || (mut === 'waitForDelete' && Object.values(s.fly).length > 0) || !count(s.world, 'deletes')) return null
    s.alive[i] = false; s.deleted[i] = e.net
    // the services' record: the orders for this identity under way now were sent before the deletion
    const its = new Set(targetsOf(setup, s, i)), under = [...s.net, ...s.back].filter((x) => its.has(x.t)).map(orderKey)
    if (under.length) s.pre = [...new Set([...(s.pre ?? []), ...under])]
    if (wake) {
      // D7, Z4b: with network, every possible deregistration is sent before the keys go; nothing waits for it
      // the installation's own knowledge decides, never the services' state (Astra 34): a guest account is removed
      // unless its removal is confirmed
      const removed = (a: string): boolean => mut === 'readGuestService' ? !s.kacc?.[a] : s.known[`x:${a}`]?.ok === true && s.known[`x:${a}`]?.v === ''
      if (e.net && mut !== 'eraseBeforeSend') {
        const hs = Object.keys(s.old).filter((h) => s.old[h] === i).concat(s.mine[i] ? [s.mine[i] as string] : [])
        const acc = (setup.ids[i] ?? []).map((a) => guest(setup, a) ? (mut === 'guestLeftAtDelete' || removed(a) ? '' : `x:${a}`)
          : mut === 'clearOnlyOwn' && s.known[`m:${a}`]?.v === '?' ? '' : `m:${a}`).filter(Boolean)
        for (const t of [...acc, ...hs.map((h) => `g:${h}`)]) { s.net.push({ o: nextId(s), t, v: '', tok: s.tok, n: (s.known[t]?.n ?? 0) + 1, del: true }); s.wire[t] = '' }
        if (mut === 'flushPendingRegister') for (const x of s.ready.filter((z) => z.t === `r:${i}`)) s.net.push(x)
        // the last identity gone: the push channel is given up too (Z4b; L1: only when no other identity uses it). The
        // attempt is recorded (as the OS saw it); it can fail (`keep`), and then the channel stays.
        if (!Object.values(s.alive).some(Boolean) && mut !== 'keepChannel') { s.wire.chan = 'off'; if (!e.keep) s.chan = false }
      }
      if (!e.net && mut === 'deleteOfflineGuest') for (const a of (setup.ids[i] ?? []).filter((b) => guest(setup, b))) s.net.push({ o: nextId(s), t: `x:${a}`, v: '', tok: s.tok, n: (s.known[`x:${a}`]?.n ?? 0) + 1, del: true })
      const mineTs = new Set(targetsOf(setup, s, i))
      delete s.mine[i]; for (const h of Object.keys(s.old)) if (s.old[h] === i) delete s.old[h]
      for (const t of mineTs) { delete s.known[t]; delete s.fly[t] }
      s.ready = s.ready.filter((x) => !mineTs.has(x.t)); s.open = s.open.filter((x) => !mineTs.has(x.t))
      for (const t of mineTs) delete s.wait[t]
      s.probe = s.probe.filter((t) => !mineTs.has(t))
      if (mut === 'deleteChannel') s.chan = false
    }
  } else if ('login' in e) {
    if (!count(s.world, 'logins')) return null
    // the login a failure was owed has come, for every target with nothing under way
    // (the services' record) what was lost for a deleted identity stays lost: no login of it will come
    const dead = (t: string): boolean => { const y = t.slice(2), i = t[0] === 'g' ? s.gw.find((h) => h.h === y)?.for : idOf(setup, y); return i !== undefined && !s.alive[i] }
    for (const k of Object.keys(s.svc)) if (k.startsWith('owed ') && !s.fly[k.slice(5)] && !dead(k.slice(5))) delete s.svc[k]
    if (wake) {
      // a login is a reason to try again, and every handle is probed once (E4)
      const keep = (mut === 'ignoreAfterLoss' && s.allowed) || (mut === 'waitOtherLogin' && Object.keys(s.fly).length > 0)
      s.wait = keep ? Object.fromEntries(Object.entries(s.wait).filter(([t]) => t[0] === 'm')) : {}
      const held = (h: string): boolean => (mut === 'capableMeansHeld' && s.known[`g:${h}`]?.ok === true && Object.values(s.med).includes(h)) || (mut === 'skipOldProbe' && h in s.old)
      const quiet = (t: string): boolean => mut === 'skipEmptyProbe' && Object.values(s.mine).includes(t.slice(2)) && s.known[t]?.ok === true && !s.known[t]?.v
      s.probe = targets(setup, s).filter((t) => t[0] === 'g' && !held(t.slice(2)) && !quiet(t))
      if (mut === 'replayLost') for (const x of s.open) if (x.t[0] === 'm' && s.known[x.t]?.ok && !s.probe.includes(x.t)) s.probe.push(x.t)
    }
  } else if ('crash' in e) {
    if (!count(s.world, 'crashes')) return null
    if (wake) {
      s.wait = mut === 'busyMedCrash' ? Object.fromEntries(Object.entries(s.wait).filter(([t]) => t[0] === 'm' && !s.open.some((x) => x.t === t))) : {}
      // what was under way stays in `open`; the probe a login owes stays too (B2: a gateway restart, a login, then a
      // restart of the process before the probe went out left the lost handle unfound until the next login)
      s.ready = []; s.fly = {}; if (mut === 'probeLostInCrash') s.probe = []
      if (mut === 'forgetOpen') s.open = []
      if (mut === 'forgetAfterCrash') for (const as of Object.values(setup.ids)) { const t = `m:${as[as.length - 1]}`, d = as.length > 1 ? want(setup, s, t) : undefined, K = s.known[t]; if (d !== undefined && K) s.known[t] = { ...K, v: d, ok: true } }
    }
  } else if ('post' in e) {
    // a delivery step (send or collect mail): it never waits for waking (Z3)
    if (s.posted >= L.posts || (wake && mut === 'sleepWithGuest' && Object.keys(s.fly).some((t) => t[0] === 'x')) || (wake && mut === 'waitForRegistration' && Object.keys(setup.ids).some((i) => on(setup, s, i) && !s.mine[i]))
      || (wake && mut === 'waitAfterBusy' && Object.keys(s.wait).length > 0) || (wake && mut === 'waitForProbeAfterRotation' && Object.keys(s.old).length > 0)) return null
    s.posted++
  } else if ('land' in e || 'busy' in e) {
    const o = 'land' in e ? e.land : e.busy
    if (setup.fifo && s.net[0]?.o !== o) return null
    const x = take(s.net, o)
    if (!x || ('busy' in e && !count(s.svc, 'busy'))) return null
    // the services' own record: which order's write stands at its target, and whether it landed after a newer one
    const w = s.log[x.t]
    if ('land' in e && x.n !== undefined) s.log[x.t] = !w || x.n >= w.top ? { o: x.o, n: x.n, v: x.v, top: x.n, topv: x.v, late: false } : { ...w, o: x.o, n: x.n, v: x.v, late: true, lost: undefined }
    const res = 'busy' in e ? 'busy' : apply(setup, s, x)
    s.back.push({ ...x, res })
    if ('land' in e) wrote = x
  } else if ('lose' in e) {
    if (!s.net.some((x) => x.o === e.lose) && !s.back.some((x) => x.o === e.lose)) return null
    if (!count(s.svc, 'losses')) return null
    const a = s.back.find((x) => x.o === e.lose), lost = a ?? s.net.find((x) => x.o === e.lose) as Order, w = s.log[lost.t]
    if (a && w?.late && w.o === a.o && w.n === a.n) s.log[a.t] = { ...w, lost: true }   // nobody can know of this write
    s.svc[`owed ${lost.t}`] = 1                              // a failure the installation cannot see end
    s.net = s.net.filter((x) => x.o !== e.lose); s.back = s.back.filter((x) => x.o !== e.lose)
  } else if ('dup' in e) {
    const a = s.back.find((x) => x.o === e.dup)
    if (!a || a.dup || !count(s.svc, 'dups')) return null
    a.dup = true
  } else if ('sweep' in e) {
    const h = s.gw.find((x) => x.h === e.sweep && !x.gone && !x.allow)
    if (!h || !count(s.svc, 'sweeps')) return null
    h.gone = true                                            // its own TTL has passed
  } else if ('restart' in e) {
    // the gateway restarts (B3): without a store every handle is lost; with one, what the snapshot holds comes back, an
    // older state without warning, and what came after it is lost. The installation does not see it (E4).
    if (!count(s.svc, 'restarts')) return null
    for (const h of s.gw) {
      const k = s.snap?.[h.h]
      if (!k || k.gone) h.gone = true; else { h.allow = k.allow; delete h.gone }
    }
    s.svc['owed restart'] = 1
  } else if ('save' in e) {
    if (!s.snap || !count(s.svc, 'saves')) return null     // written later, at most once a second; it can fail (not happen)
    s.snap = snapshot(s)
  } else if ('unreg' in e) {
    // a handle whose token is dead: an old one, or ours given up; the other device's while its token lives, never
    // (api.rs:604-611): only on the push service's answer to a push, so only a handle that can be rung (its list not empty)
    const h = s.gw.find((x) => x.h === e.unreg && !x.gone && !!x.allow && (x.ctl === 'D' ? setup.before === 'reinstall' : x.tok !== s.tok || !s.chan))
    if (!h || !count(s.svc, 'unreg')) return null
    h.gone = true                                            // the push service reports this handle's old token unregistered
  } else if ('foreign' in e) {
    const h = s.gw.find((x) => x.ctl === 'F' && x.allow && !x.gone)
    if (!h || !count(s.svc, 'foreign')) return null
    h.allow = ''                                             // the foreign controller empties one of its handles
  } else if ('reply' in e) {
    const a = setup.anyAnswer ? s.back.find((x) => x.o === e.reply) : s.back[0]
    if (!a || a.o !== e.reply) return null
    const again = a.seen
    if (a.dup) { delete a.dup; a.seen = true } else s.back = s.back.filter((x) => x.o !== e.reply)
    if (again) return wake ? (plan(setup, s), s) : s                         // the second copy of an answer
    if (a.res === 'busy' || a.res === 'full') s.svc[`owed ${a.t}`] = 1
    if (wake) hear(setup, s, a)
  } else if ('send' in e) {
    if (s.ready[0]?.o !== e.send) return null
    const x = s.ready.shift() as Order
    // the last check, right before the send (Bauregel 3): an order no longer wanted is dropped
    const w = want(setup, s, x.t), k = x.t[0], retired = x.t.slice(2) in s.old || x.v in s.old
    const still = w === x.v || (mut === 'staleSet' && k === 'm') || (mut === 'lateProvision' && k === 'g') || (mut === 'staleRegister' && k === 'r' && w !== undefined)
      || (mut === 'staleEmpty' && k === 'g' && x.v === '') || (mut === 'rotateSet' && k === 'm' && retired && !!x.v) || (mut === 'rotateProvision' && k === 'g' && retired && !!x.v)
    if (still && !(mut === 'waitForInvitation' && k === 'g' && x.v && s.wait['m:inv'] !== undefined)) {
      const K = s.known[x.t], y: Order = K ? { ...x, n: mut === 'sameNumber' ? K.n : K.n + 1 } : x
      if (K && y.n !== undefined) { s.known[x.t] = { ...K, n: y.n, v: y.v, ok: false }; s.open.push(y) }
      s.fly[x.t] = y; s.net.push(y); s.wire[x.t] = y.v; s.probe = s.probe.filter((t) => t !== x.t)
    }
  } else if ('timeout' in e) {
    const x = s.fly[e.timeout]
    if (!x || s.back.some((a) => a.o === x.o) || !count(s.svc, 'timeouts')) return null   // an answer already waiting is heard
    delete s.fly[e.timeout]
    if (!s.net.some((y) => y.o === x.o)) s.svc[`owed ${x.t}`] = 1   // the order or its answer is gone
    const K = s.known[x.t]
    if (mut === 'trustTimeout' && K && x.t[0] === 'm' && x.v === '') { K.ok = true; s.open = s.open.filter((y) => y.o !== x.o) } else s.wait[x.t] = want(setup, s, x.t) ?? ''
    if (mut === 'timeoutMeansLost' && x.t[0] === 'g' && x.v) { const i = owner(s, x.t.slice(2)); if (i !== undefined && s.mine[i] === x.t.slice(2)) delete s.mine[i] }
  }
  if (wake) plan(setup, s)
  history(setup, prev, s, e, wrote)
  return s
}

/** Every event worth trying in `s`; `step` decides which can happen. */
export function * events (setup: Setup, s: State): Generator<Event> {
  yield { forbid: true }; yield { allow: true }; yield { rotate: true }
  for (const a of accounts(setup)) yield { end: a }
  for (const r of Object.keys(setup.rels ?? {})) yield { part: r }
  for (const i of Object.keys(setup.ids)) { yield { del: i, net: true }; yield { del: i, net: true, keep: true as const }; yield { del: i, net: false } }
  yield { login: true }; yield { crash: true }; yield { post: true }
  for (const x of s.net) { if (!setup.fifo || x === s.net[0]) { yield { land: x.o }; yield { busy: x.o } } yield { lose: x.o } }
  // answers come back in the order they were given (orders may overtake each other, answers do not); any may be lost
  for (const a of s.back) { if (setup.anyAnswer || a === s.back[0]) { yield { reply: a.o }; yield { dup: a.o } } yield { lose: a.o } }
  for (const h of s.gw) if (!h.gone && !h.allow) yield { sweep: h.h }
  for (const h of s.gw) if (!h.gone && h.allow && (h.tok !== s.tok || !s.chan)) yield { unreg: h.h }
  yield { foreign: true }; yield { restart: true }; yield { save: true }
  if (s.ready[0]) yield { send: s.ready[0].o }          // the installation sends what it prepared in order
  for (const t of Object.keys(s.fly)) yield { timeout: t }
}
