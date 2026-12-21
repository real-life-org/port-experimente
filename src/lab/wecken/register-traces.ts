// Traces of flow B1 (register.ts): for each case worth pinning, the shortest schedule the walk finds to a state where
// the installation's own work is at rest, step by step with the effect of each step (orders prepared, orders sent, the
// service's result) and what flow C gets after it (`reach`). A trace is data (traces-b1/*.json): an implementation
// replays the steps and compares. Every faulty player (mutants.ts, MUTANTS_B) must fail one: where no named trace
// catches a mutant, `build` adds the shortest one that does.
import { MUTANTS_B } from './mutants'
import { accounts, events, start, step, type Event, type MutationB, type Order, type Setup, type State } from './register'
import { SETUPS_B, type NameB } from './register-setups'
import { held, keyOf, walk } from './register-walk'

export type Effect = { prepared?: Order[], sent?: Order[], dropped?: true, result?: string }
/** What C gets after every step: per account what the mediator holds and what the gateway does with a ring for it; a
 *  possible ring is no arrival. `foreign`: live handles of other controllers on our token (they can ring us, B5). */
export type Reach = { accounts: Record<string, { set: string, gateway?: 'allows' | 'refuses' | 'unknown handle', channel?: 'current' | 'old' }>, others: { h: string, allow: string, channel: 'current' | 'old' }[], foreign: number, deleted?: string[] }
export type Step = Event & { effect: Effect, reach: Reach }
export type Rest = Pick<State, 'gw' | 'med' | 'net' | 'back' | 'kacc' | 'snap'>
/** `begin`: the orders the installation prepares as it starts */
export type Trace = { name: string, shows: string, setup: Setup, begin: Order[], steps: Step[], rest: Rest }

const effectOf = (p: State, n: State, e: Event): Effect => {
    // by the order itself, not its id: an id comes back once nothing names it (review on #239)
  const out: Effect = {}, prepared = n.ready.filter((x) => !p.ready.includes(x)), sent = n.net.filter((x) => !p.net.includes(x))
  if (prepared.length) out.prepared = prepared
  if (sent.length) out.sent = sent
  if ('send' in e && !sent.length) out.dropped = true
  if ('land' in e || 'busy' in e) out.result = n.back.find((a) => a.o === ('land' in e ? e.land : e.busy))?.res
  return out
}
export const reachOf = (setup: Setup, s: State): Reach => ({
  accounts: Object.fromEntries(accounts(setup).map((a) => {
    const h = s.med[a] ?? '', r = s.gw.find((x) => x.h === h && !x.gone)
    if (!h) return [a, { set: '' }]
    return [a, { set: h, gateway: !r ? 'unknown handle' : r.allow.split(',').includes('M') ? 'allows' : 'refuses', ...(r ? { channel: r.tok === s.tok && s.chan ? 'current' : 'old' } : {}) }]
  })),
  // our live handles no account entry names: an old handle still allowed can be rung by whoever still holds it
  others: s.gw.filter((h) => h.ctl === 'C' && !h.gone && !Object.values(s.med).includes(h.h)).map((h) => ({ h: h.h, allow: h.allow, channel: h.tok === s.tok && s.chan ? 'current' : 'old' })),
  foreign: s.gw.filter((h) => h.ctl !== 'C' && !h.gone && h.allow && h.tok === s.tok).length,
  // B2: identities deleted on this device; a ring for their accounts has no effect there (N4, N7)
  ...(Object.values(s.alive).some((x) => !x) ? { deleted: Object.keys(s.alive).filter((i) => !s.alive[i]) } : {}),
})
export const restOf = (s: State): Rest => ({ gw: s.gw, med: s.med, net: s.net, back: s.back, ...(s.kacc ? { kacc: s.kacc } : {}), ...(s.snap ? { snap: s.snap } : {}) })
export const atRest = (s: State): boolean => !s.ready.length && !Object.keys(s.fly).length

/** Replay steps from the start; a step that cannot happen throws. */
export function replay (setup: Setup, steps: Event[]): { state: State, steps: Step[], trail: State[] } {
  let cur = start(setup)
  const done: Step[] = [], trail = [cur]
  for (const raw of steps) {
    const e = Object.fromEntries(Object.entries(raw).filter(([k]) => k !== 'effect' && k !== 'reach')) as Event
    const n = step(setup, cur, e)
    if (!n) throw new Error(`cannot happen: ${JSON.stringify(e)}`)
    done.push({ ...e, effect: effectOf(cur, n, e), reach: reachOf(setup, n) }); cur = n; trail.push(n)
  }
  return { state: cur, steps: done, trail }
}

export const has = (x: Event[], k: string): boolean => x.some((e) => k in e)
export const at = (x: Event[], k: string, from = 0): number => x.findIndex((e, i) => i >= from && k in e)
const nth = (x: Event[], k: string, n: number): number => x.map((e, i) => (k in e ? i : -1)).filter((i) => i >= 0)[n - 1] ?? Infinity
const after = (x: Event[], k: string, from: number): number => x.filter((e, i) => i > from && k in e).length
/** Whether the events `es` occur in `x` in this order (each the first match after the one before): what a trace
 *  claims about its order, checked, so that another schedule with the same end does not pass (#244). */
export const order = (x: Event[], ...es: Event[]): boolean => {
  let from = -1
  for (const e of es) { const k = JSON.stringify(e); from = x.findIndex((y, i) => i > from && JSON.stringify(y) === k); if (from < 0) return false }
  return true
}
export const quiet = (s: State): boolean => !s.net.length && !s.back.length
export const fine = (setup: Setup, s: State): boolean => quiet(s) && !held(setup, s).length
const ours = (s: State): number => s.gw.filter((h) => h.ctl === 'C').length
/** `then`: the schedule of the named case, continued with services that reliably succeed; `by`: a schedule written by
 *  hand, continued the same way, where the order shown leads to the same state as a shorter one (the walk keeps that) */
/** `limit`: the case ends at the open limit of E5, so the wanted state does not hold there */
export type Case<N extends string = NameB> = { name: string, shows: string, setup: N, want?: (x: Event[], s: State) => boolean, then?: string, by?: Event[], limit?: true }
const S = (n: NameB): Setup => SETUPS_B[n]
/** Everything set up with services that succeed, then the events `es`. */
const ready = (n: NameB, ...es: Event[]): Event[] => [...finish(S(n), start(S(n))), ...es]
/** In `joined`: both accounts set up, the channel changes, and the process ends right after the first order of the
 *  change of kind `k` took effect (a registration, a provision for the new handle, a set of it). */
const interrupted = (k: 'r' | 'g' | 'm'): Event[] => {
  const setup = S('joined'), x = ready('joined', { rotate: true })
  let cur = replay(setup, x).state
  for (const e of finish(setup, cur)) {
    const o = 'land' in e ? cur.net.find((y) => y.o === e.land) : undefined
    x.push(e); cur = step(setup, cur, e) as State
    if (o && o.t[0] === k && o.v !== '') break
  }
  return [...x, { crash: true }]
}
export const CASES: Case[] = [
  { name: 'first-switch-on', setup: 'single', shows: 'The installation starts with notifications allowed: it registers a handle, provisions it for our mediator and sets it at the account. Preparing, sending, taking effect and the answer are separate steps.', want: (x, s) => fine(S('single'), s) && ours(s) === 1 && !has(x, 'forbid') && !!s.med.a1 },
  { name: 'mail-moves-before-waking-is-set-up', setup: 'single', shows: 'Delivery goes on before anything about waking is answered (Z3).', want: (x, s) => s.posted === 1 && at(x, 'post') < at(x, 'reply') && fine(S('single'), s) },
  { name: 'notifications-forbidden', setup: 'single', shows: 'After the switch-on the person forbids notifications in the OS: the account is cleared at the mediator and the handle emptied at the gateway (D3, derived in part).', want: (x, s) => !s.allowed && !s.med.a1, by: ready('single', { forbid: true }) },
  { name: 'forbidden-swept-allowed-again', setup: 'single', shows: 'Notifications forbidden, the emptied handle swept, then allowed again: the provision is answered "unknown handle", the only proof of loss (E4), and the installation registers a new handle.', want: (x, s) => s.allowed && ours(s) === 2 && at(x, 'forbid') > nth(x, 'reply', 3), by: [{ send: 1 }, { land: 1 }, { reply: 1 }, { send: 1 }, { send: 2 }, { land: 1 }, { land: 2 }, { reply: 1 }, { reply: 2 }, { forbid: true }, { send: 1 }, { send: 2 }, { land: 1 }, { land: 2 }, { reply: 1 }, { reply: 2 }, { sweep: 'h1' }, { allow: true }] },
  { name: 'handle-swept-before-the-provision', setup: 'single', shows: 'The handle is swept before the provision lands (the TTL is time, and time is a distribution): "unknown handle", a new registration.', want: (x, s) => fine(S('single'), s) && has(x, 'sweep') && ours(s) === 2 && !has(x, 'forbid') && !has(x, 'crash') },
  { name: 'answer-lost-then-login', setup: 'answers', shows: 'The provision takes effect and its answer is lost; the order times out and the target waits, with no endless repetition; the next login probes the handle and confirms it.', want: (x, s) => fine(S('answers'), s) && s.world.logins === 1, by: [{ send: 1 }, { land: 1 }, { reply: 1 }, { send: 1 }, { land: 1 }, { reply: 1 }, { send: 2 }, { land: 2 }, { lose: 2 }, { timeout: 'g:h1' }, { login: true }] },
  { name: 'answer-twice', setup: 'doubled', shows: 'An answer arrives twice; the second changes nothing.', want: (x, s) => fine(S('doubled'), s) && has(x, 'dup') && ours(s) === 1 && !has(x, 'lose') && !has(x, 'forbid') },
  { name: 'rate-limited', setup: 'answers', shows: 'The gateway answers a provision with a rate limit: no proof of loss, no new registration; the provision is parked and asserted again at the next login.', want: (x, s) => fine(S('answers'), s) && has(x, 'busy') && at(x, 'login') > at(x, 'busy') && ours(s) === 1 && !has(x, 'forbid') },
  { name: 'restart-after-the-registration-was-sent', setup: 'restart', shows: 'The process ends after the registration was sent: after the restart it registers again; the first handle, never provisioned, is swept.', want: (x, s) => fine(S('restart'), s) && at(x, 'crash') > at(x, 'send') && at(x, 'crash') < at(x, 'reply') && ours(s) === 2 && has(x, 'sweep') && !has(x, 'forbid') },
  { name: 'deregistration-overtaken', setup: 'overtaken', shows: 'The limit of N4 and E5 (N4 decided by Anton, 20 December 2026): a set and a provision both time out, then notifications are forbidden. Under D12 the clearings go out at once, take effect and are confirmed; only then do the two earlier orders land. The account can be rung again although the deregistration was confirmed; only orders sent before it can do this.', want: (x, s) => !s.allowed && atRest(s) && nth(x, 'timeout', 2) < at(x, 'forbid') && after(x, 'land', x.map((e, i) => (i > at(x, 'forbid') && 'reply' in e ? i : -1)).filter((i) => i >= 0)[1] ?? Infinity) >= 2 && s.known['m:a1']?.ok === true && s.known['m:a1'].v === '' && s.known['g:h1']?.ok === true && s.known['g:h1'].v === '' && s.med.a1 === 'h1' && s.gw.some((h) => h.h === 'h1' && h.allow === 'M') },
  { name: 'deregistration-overtaken-repaired', setup: 'overtaken', then: 'deregistration-overtaken', shows: 'The same, continued: the answers of the two late orders arrive, the installation asserts the clearing again, and the wanted state holds.' },
  { name: 'two-accounts-share-one-handle', setup: 'twoAccounts', shows: 'Two accounts of one identity share its handle (E1, D5): one registration, one provision, two sets.', want: (x, s) => fine(S('twoAccounts'), s) && ours(s) === 1 && !!s.med.a1 && s.med.a1 === s.med.a2 },
  { name: 'one-relationship-ends', setup: 'twoAccounts', shows: 'One relationship ends: only its account is cleared (L2); the handle stays allowed for the other.', want: (x, s) => !s.use.a2 && !!s.med.a1 && !s.med.a2, by: ready('twoAccounts', { end: 'a2' }) },
  { name: 'channel-change', setup: 'twoAccounts', shows: 'The channel changes: a new handle is registered, provisioned and set at both accounts; the old one is emptied and stays at the gateway until a sweep.', want: (x, s) => s.tok === 2 && s.gw.some((h) => h.h === 'h1' && !h.allow), by: ready('twoAccounts', { rotate: true }) },
  { name: 'two-identities-two-handles', setup: 'twoIds', shows: 'Two identities on one installation: one handle each on the same channel, never shared (D5).', want: (x, s) => fine(S('twoIds'), s) && !!s.med.a1 && !!s.med.a2 && s.med.a1 !== s.med.a2 },
  { name: 'identity-deleted-with-network', setup: 'twoIds', shows: 'One identity is deleted with network: its account is cleared and its handle emptied, sent at the deletion, and the deletion ends at once (D7, N8). The other identity keeps its handle and the channel (L1).', want: (x, s) => !s.med.a2 && !!s.med.a1, by: ready('twoIds', { del: 'i2', net: true }) },
  { name: 'identity-deleted-without-network', setup: 'twoIds', limit: true, shows: 'Deleted without network: nothing is sent; the account entry and the allowed handle stay at the services (Z4c, an open promise).', want: (x, s) => !!s.med.a2 && !!s.med.a1 && s.gw.every((h) => h.allow === 'M'), by: ready('twoIds', { del: 'i2', net: false }) },
  { name: 'deleted-while-the-other-awaits-an-answer', setup: 'twoIds', shows: 'One identity is deleted while the other\'s order is under way; the other finishes as if nothing happened.', want: (x, s) => fine(S('twoIds'), s) && s.deleted.i2 === true && !!s.med.a1 && (() => { const i = at(x, 'del'), t = replay(S('twoIds'), x.slice(0, i)).state; return Object.keys(t.fly).some((k) => k === 'g:h1' || k === 'm:a1') })() },
  { name: 'fifth-registration-refused', setup: 'capacity', shows: 'Three places of the token are taken by a foreign controller: the fourth registration gets a handle, the fifth is refused ("too many handles") and parked, with no endless repetition.', want: (x, s) => quiet(s) && !!s.med.a1 && !s.med.a2 && s.gw.filter((h) => !h.gone).length === 4 && !has(x, 'foreign') },
  { name: 'place-freed-by-emptying-and-sweep', setup: 'capacity', shows: 'The foreign controller empties a handle, the gateway sweeps it, and at the next login the refused identity registers.', want: (x, s) => !!s.med.a2 && !!s.med.a1, by: ready('capacity', { foreign: true }, { sweep: 'f1' }, { login: true }) },
  { name: 'prepared-orders-dropped-after-the-change', setup: 'twoAccounts', shows: 'The sets and the provision for the first handle are prepared, then the channel changes before they are sent: each is dropped right before the send, and the change goes its way.', want: (x, s) => s.tok === 2, by: [{ send: 1 }, { land: 1 }, { reply: 1 }, { rotate: true }] },
  { name: 'registration-prepared-before-the-change', setup: 'twoAccounts', shows: 'The first registration is prepared for the first token; the channel changes before it is sent: it is dropped, and the registration goes out for the new token.', want: (x, s) => s.tok === 2 && s.gw.every((h) => h.tok === 2), by: [{ rotate: true }] },
  { name: 'forbidden-and-allowed-before-the-send', setup: 'single', shows: 'Notifications are forbidden and allowed again before the clearing is sent: the clearing is dropped right before the send.', want: (x, s) => s.allowed && ours(s) === 1, by: ready('single', { forbid: true }, { allow: true }) },
  { name: 'end-restart-before-the-correction', setup: 'endCrash', shows: 'Astra 29: a set for an account times out, its relationship ends, the set lands and its late answer arrives; the process ends before the correction is sent. The doubt is durable: after the restart the account is cleared.', want: (x, s) => !s.use.a1 && !s.med.a1 && s.world.crashes === 1, by: [{ send: 1 }, { land: 1 }, { reply: 1 }, { send: 1 }, { timeout: 'm:a1' }, { end: 'a1' }, { land: 1 }, { reply: 1 }, { crash: true }] },
  { name: 'forbid-restart-before-the-correction', setup: 'forbidCrash', shows: 'The loop review on #239: a set times out, notifications are forbidden, the set lands late and its answer arrives, and the process ends before the clearing is sent. The doubt is durable: after the restart the account is cleared.', want: (x, s) => !s.allowed && !s.med.a1 && s.world.crashes === 1, by: [{ send: 1 }, { land: 1 }, { reply: 1 }, { send: 1 }, { timeout: 'm:a1' }, { forbid: true }, { land: 1 }, { reply: 1 }, { crash: true }] },
  { name: 'forbid-late-set-no-restart', setup: 'forbidCrash', shows: 'The same without the restart, as a control: the late answer of the set brings the clearing.', want: (x, s) => !s.allowed && !s.med.a1 && !s.world.crashes, by: [{ send: 1 }, { land: 1 }, { reply: 1 }, { send: 1 }, { timeout: 'm:a1' }, { forbid: true }, { land: 1 }, { reply: 1 }] },
  { name: 'allowed-again-before-the-old-answer', setup: 'toggleBack', shows: 'Astra 30: a set times out, notifications are forbidden, the clearing is confirmed, notifications are allowed again and the set goes out anew; then the old set lands and answers. An older number never confirms: the account holds the handle.', want: (x, s) => s.allowed && s.med.a1 === 'h1' && order(x, { allow: true }, { send: 2 }, { land: 1 }) && order(x, { allow: true }, { send: 2 }, { reply: 1 }), by: [{ send: 1 }, { land: 1 }, { reply: 1 }, { send: 1 }, { timeout: 'm:a1' }, { forbid: true }, { send: 2 }, { send: 3 }, { land: 3 }, { reply: 3 }, { allow: true }, { send: 2 }, { send: 3 }, { land: 1 }, { reply: 1 }] },
  { name: 'late-clearing-lost-stays-wrong', setup: 'lateLost', limit: true, shows: 'The open limit of E5 (Astra 31; a decision is open): a clearing times out, notifications are allowed again and the set is confirmed; then the old clearing lands last and its answer is lost. The account stays empty, and no login repairs it: order numbers kept by the installation alone cannot see a write whose answer never comes. The oracle names this as an open limit.', want: (x, s) => s.allowed && atRest(s) && quiet(s) && held(S('lateLost'), s).some((p) => p.startsWith('open limit')) && !s.med.a1 && order(x, { timeout: 'm:a1' }, { allow: true }, { send: 5 }, { reply: 5 }, { land: 3 }, { lose: 3 }), by: [{ send: 1 }, { land: 1 }, { reply: 1 }, { send: 1 }, { land: 1 }, { reply: 1 }, { send: 2 }, { forbid: true }, { land: 2 }, { send: 3 }, { reply: 2 }, { timeout: 'm:a1' }, { allow: true }, { send: 4 }, { send: 5 }, { land: 5 }, { reply: 5 }, { land: 3 }, { lose: 3 }] },
  { name: 'answers-reversed-after-overtaking', setup: 'endings', shows: 'Astra 29: a set times out, the relationship ends, the clearing is sent and lands, the old set lands after it, and the answers come back the other way round. The late answer of the set takes from the clearing its power to confirm; a new clearing follows.', want: (x, s) => !s.use.a1 && !s.med.a1, by: [{ send: 1 }, { land: 1 }, { reply: 1 }, { send: 1 }, { timeout: 'm:a1' }, { end: 'a1' }, { send: 2 }, { send: 3 }, { send: 4 }, { land: 4 }, { land: 1 }, { reply: 1 }, { reply: 4 }] },
  ...(['r', 'g', 'm'] as const).map((k): Case => ({ name: `change-interrupted-after-the-${{ r: 'registration', g: 'provision', m: 'first-set' }[k]}`, setup: 'joined', shows: `Two accounts set up; the channel changes and the process ends right after the ${{ r: 'registration', g: 'provision', m: 'first set' }[k]} of the change took effect. After the restart the change completes: the new handle at both accounts, the old one emptied.`, want: (x, s) => s.tok === 2 && s.world.crashes === 1, by: interrupted(k) })),
]

/** Whether a player with the fault `m` fails the trace: a step it cannot take, another step, another end, or own work
 *  still open at the end. */
export function fails (t: Trace, m: MutationB): boolean {
  try {
    const run = replay({ ...t.setup, mutate: m }, t.steps as Event[])
    return JSON.stringify(run.trail[0]?.ready) !== JSON.stringify(t.begin) || JSON.stringify(run.steps) !== JSON.stringify(t.steps) || JSON.stringify(restOf(run.state)) !== JSON.stringify(t.rest) || !atRest(run.state)
  } catch { return true }
}
/** The rule's work with services that reliably succeed, as events. */
export function finish (setup: Setup, s: State): Event[] {
  const out: Event[] = []
  for (let cur = s; ;) {
    const e: Event | null = cur.ready[0] ? { send: cur.ready[0].o } : cur.net[0] ? { land: cur.net[0].o } : cur.back[0] ? { reply: cur.back[0].o } : Object.keys(cur.fly)[0] ? { timeout: Object.keys(cur.fly)[0] as string } : null
    if (!e) return out
    out.push(e); cur = step(setup, cur, e) as State
  }
}
/** The shortest schedule on which the rule and the mutant differ in what a trace shows, then the rule's work with
 *  reliable services. Breadth first over pairs of states; null if they never differ where a trace can see it. */
function catcher (setup: Setup, m: MutationB): Event[] | null {
  const bad = { ...setup, mutate: m }, a = start(setup), b = start(bad), seen = new Set([keyOf(a) + keyOf(b)])
  const todo: [State, State, Event[]][] = [[a, b, []]]
  const view = (p: State, n: State, e: Event): string => JSON.stringify([effectOf(p, n, e), reachOf(setup, n), restOf(n)])
  if (JSON.stringify(a.ready) !== JSON.stringify(b.ready)) return finish(setup, a)
  for (let i = 0; i < todo.length; i++) {
    const [c, d, x] = todo[i] as [State, State, Event[]]
    for (const e of events(setup, c)) {
      const c2 = step(setup, c, e)
      if (!c2) continue
      const d2 = step(bad, d, e)
      if (!d2 || view(c, c2, e) !== view(d, d2, e)) return [...x, e, ...finish(setup, c2)]
      const k = keyOf(c2) + keyOf(d2)
      if (!seen.has(k)) { seen.add(k); todo.push([c2, d2, [...x, e]]) }
    }
  }
  return null
}

/** The traces of a flow: its cases, then a catching trace for each mutant no case catches. B1 by default; B2 passes its
 *  own (register-forget.ts). */
export function build<N extends string> (all: Case<N>[] = CASES as Case<N>[], setups: Record<N, Setup> = SETUPS_B as Record<N, Setup>,
  mutants: Partial<Record<MutationB, { setup: N, fault: string }>> = MUTANTS_B as Partial<Record<MutationB, { setup: N, fault: string }>>): Trace[] {
  const out: Trace[] = [], sched: Record<string, Event[]> = {}, SETUPS_B = setups, CASES = all
  for (const name of [...new Set(CASES.map((c) => c.setup))]) {
    const cases = CASES.filter((c) => c.setup === name && c.want && !c.by), setup = SETUPS_B[name]
    walk(setup, (x, s) => { for (const c of cases) if (!(c.name in sched) && c.want?.(x, s)) sched[c.name] = x })
  }
  for (const c of CASES) {
    const setup = SETUPS_B[c.setup], base = c.by ?? (c.then ? sched[c.then] : sched[c.name])
    if (!base) throw new Error(`no schedule for ${c.name}`)
    const go = c.then || c.by, x = go ? [...base, ...finish(setup, replay(setup, base).state)] : base, run = replay(setup, x)
    if (!atRest(run.state) || (go && !c.limit && !fine(setup, run.state)) || (c.want && !c.want(x, run.state))) throw new Error(`${c.name} does not end as it says`)
    out.push({ name: c.name, shows: c.shows, setup, begin: run.trail[0]?.ready ?? [], steps: run.steps, rest: restOf(run.state) })
  }
  for (const [m, { setup, fault }] of Object.entries(mutants) as [MutationB, { setup: N, fault: string }][]) {
    if (out.some((t) => fails(t, m))) continue
    const x = catcher(SETUPS_B[setup], m)
    if (!x) throw new Error(`no trace can catch ${m} in ${setup}`)
    const run = replay(SETUPS_B[setup], x), t: Trace = { name: `catches-${m}`, shows: `The shortest schedule a player fails that ${fault}.`, setup: SETUPS_B[setup], begin: run.trail[0]?.ready ?? [], steps: run.steps, rest: restOf(run.state) }
    if (!fails(t, m)) throw new Error(`catches-${m} does not catch it`)
    out.push(t)
  }
  return out
}
