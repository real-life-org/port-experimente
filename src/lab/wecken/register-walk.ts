// Every schedule of a small setup of the rule in register.ts, not a sample. Breadth first, so the schedule recorded for
// a state is a shortest one. Every transition is checked before equal states are merged, against what must never
// happen; every state against the same world without the wake path (Z3); and from every state the work is run on twice:
// with the installation's own steps alone (it must end), and with services that reliably succeed, then a sweep and a
// login (the wanted state must then hold, or the token be full).
import { events, LIMIT, start, step, type Event, type Order, type Setup, type State } from './register'

// The oracle's own words, apart from the rule: what it judges it derives from the world (notifications, the token, the
// accounts in use, the identities alive) and from what the services hold. From the rule it takes start, step, events.
const M = 'M'
const idOf = (setup: Setup, a: string): string => Object.keys(setup.ids).find((i) => setup.ids[i]?.includes(a)) as string
const isGuest = (setup: Setup, a: string): boolean => (setup.guests ?? []).includes(a)
/** L2: an address is in use until its last relationship ends */
const inUse = (setup: Setup, s: State, a: string): boolean => {
  const rs = Object.entries(setup.rels ?? {}).filter(([, b]) => b === a)
  return !!s.use[a] && (!rs.length || rs.some(([r]) => s.rel?.[r]))
}
/** D3, E1, L2; a guest account never wants our handle (L3) */
const wants = (setup: Setup, s: State, i: string): boolean => !!s.alive[i] && s.allowed && (setup.ids[i] ?? []).some((a) => !isGuest(setup, a) && inUse(setup, s, a))
/** the events of the person, the OS and delivery, made here and not taken from the rule; everything else is the wake path */
const WORLD = ['forbid', 'allow', 'rotate', 'end', 'part', 'del', 'login', 'crash', 'post']
export const world = (setup: Setup): Event[] => [{ forbid: true }, { allow: true }, { rotate: true }, ...Object.values(setup.ids).flat().map((a) => ({ end: a })),
  ...Object.keys(setup.rels ?? {}).map((r) => ({ part: r })),
  ...Object.keys(setup.ids).flatMap((i) => [{ del: i, net: true }, { del: i, net: true, keep: true as const }, { del: i, net: false }]), { login: true }, { crash: true }, { post: true }]

/** The world as the oracle reads it, and its own step of it (Astra 34: the world is not moved by the rule's `step`
 *  alone): notifications, the token, accounts and relationships in use, identities alive or deleted, delivery steps
 *  and how often each thing happened. Null where the event cannot happen. */
type World = Pick<State, 'allowed' | 'tok' | 'use' | 'alive' | 'deleted' | 'rel' | 'posted' | 'world'>
const worldOf = (s: State): World => ({ allowed: s.allowed, tok: s.tok, use: s.use, alive: s.alive, deleted: s.deleted, rel: s.rel, posted: s.posted, world: s.world })
function moved (setup: Setup, s: State, e: Event): World | null {
  const w: World = { ...worldOf(s), use: { ...s.use }, alive: { ...s.alive }, deleted: { ...s.deleted }, rel: s.rel ? { ...s.rel } : undefined, world: { ...s.world } }
  const L = { ...LIMIT, ...setup.limit } as Record<string, number>
  const once = (k: string): boolean => (w.world[k] ?? 0) < (L[k] ?? 0) && ((w.world[k] = (w.world[k] ?? 0) + 1), true)
  if ('forbid' in e || 'allow' in e) { if (w.allowed === 'allow' in e || !once('toggles')) return null; w.allowed = 'allow' in e }
  else if ('rotate' in e) { if (!once('rotations')) return null; w.tok++ }
  else if ('end' in e) { if (!w.use[e.end] || !once('ends')) return null; w.use[e.end] = false }
  else if ('part' in e) { if (!w.rel?.[e.part] || !once('parts')) return null; w.rel[e.part] = false }
  else if ('del' in e) {
    const last = !Object.keys(w.alive).some((j) => j !== e.del && w.alive[j])
    if (!w.alive[e.del] || (e.keep && !(e.net && last)) || !once('deletes')) return null
    w.alive[e.del] = false; w.deleted[e.del] = e.net
  } else if ('login' in e) { if (!once('logins')) return null }
  else if ('crash' in e) { if (!once('crashes')) return null }
  else if ('post' in e) { if (w.posted >= (L.posts ?? 0)) return null; w.posted++ }
  return w
}

export const keyOf = (s: State | World): string => JSON.stringify(s)
/** What the person, the OS and delivery hold, without the wake path. */
// the push channel exists for waking alone: giving it up is the wake path's (Z4b)
export const strip = (s: State): State => ({ ...s, chan: true, gw: [], med: {}, net: [], back: [], svc: {}, wire: {}, log: {}, mine: {}, old: {}, known: {}, open: [], ready: [], fly: {}, wait: {}, probe: [], snap: undefined, kacc: undefined })
const fresh = (prev: State, next: State): Order[] => next.net.filter((x) => !prev.net.some((y) => y.o === x.o))

/** What must never happen, at the step from `prev` to `next` by `e`. */
export function never (setup: Setup, prev: State, next: State, e: Event): string[] {
  const out: string[] = [], handle = (h: string) => next.gw.find((x) => x.h === h)
  for (const h of next.gw) if (h.ctl === 'C' && h.allow && h.allow !== M) out.push('our handle lets another mediator ring (N5)')
  for (const [a, h] of Object.entries(next.med)) { const r = h ? handle(h) : undefined; if (r?.ctl === 'C' && r.for !== idOf(setup, a)) out.push('an account holds the handle of another identity (D5)') }
  if (prev.chan && !next.chan && Object.values(next.alive).some(Boolean)) out.push('the channel is given up while another identity uses it (L1)')
  for (const g of setup.guests ?? []) if (next.med[g]) out.push('our handle is set at a foreign mediator (L3)')
  // another device's handle and account are its own (D8): an order of ours never names them
  for (const x of fresh(prev, next)) if (x.t[0] === 'g' ? handle(x.t.slice(2))?.ctl === 'D' : x.t[0] === 'm' && !idOf(setup, x.t.slice(2))) out.push('an order names another device\'s handle or account (D8)')
  if ('del' in e) {
    if (next.alive[e.del]) out.push('deleting waits (N8)')
    if (!e.net) { if (fresh(prev, next).length) out.push('a deletion without network sends something (D7)'); return out }
    if (fresh(prev, next).some((x) => x.v !== '')) out.push('a deletion sends more than deregistrations (Z4b)')
    // Z4b: with network every possible deregistration goes out at the deletion, before the keys are gone
    const sent = fresh(prev, next), clears = (t: string): boolean => sent.some((x) => x.t === t && x.v === '')
    const due = [...(setup.ids[e.del] ?? []).flatMap((a) => isGuest(setup, a) ? (prev.kacc?.[a] ? [`x:${a}`] : []) : [`m:${a}`]), ...prev.gw.filter((h) => h.ctl === 'C' && h.for === e.del && !h.gone && h.allow).map((h) => `g:${h.h}`)]
    if (due.some((t) => !clears(t))) out.push('a deletion with network leaves a possible deregistration unsent (Z4b)')
    // the attempt to give up the channel is the installation's; that it succeeds is the OS's (it can fail, `keep`)
    if (!Object.values(next.alive).some(Boolean) && next.wire.chan !== 'off') out.push('the last identity is deleted with network and the channel is kept (Z4b)')
    return out
  }
  // E5: an order goes out only for what the world wants at the moment it is sent (a registration for the current token)
  for (const x of fresh(prev, next)) {
    const k = x.t[0], y = x.t.slice(2), h = handle(k === 'g' ? y : x.v)
    const ok = k === 'r' ? wants(setup, prev, y) && x.tok === prev.tok
      : k === 'x' ? !x.v && !(prev.alive[idOf(setup, y)] && inUse(setup, prev, y))
      : k === 'm' ? (x.v ? wants(setup, prev, idOf(setup, y)) && inUse(setup, prev, y) && h?.for === idOf(setup, y) && h.tok === prev.tok : !(wants(setup, prev, idOf(setup, y)) && inUse(setup, prev, y)))
        : x.v ? !!h?.for && wants(setup, prev, h.for) && h.tok === prev.tok
          // emptying: never a live handle the identity wants, unless the gateway once answered it "unknown handle"
          // (then it may come back from an older snapshot, and the installation empties it; Astra 34)
          : !(h?.for && wants(setup, prev, h.for) && h.tok === prev.tok && !h.gone) || !!prev.svc[`unknown ${y}`]
    if (!ok) out.push('an order is sent that the wanted state does not ask for (E5)')
  }
  return out
}

/** Whether the services hold the wanted state: per identity that wants waking exactly one live handle on the token,
 *  allowed for our mediator, set at each account in use and at none other, every other handle of it empty; per
 *  identity that does not, nothing set and nothing allowed. Unless the token is full. */
/** `skip`: targets whose failure is owed a login and has not had it; a problem only at such targets is not counted
 *  (Astra 34: the login given is for the target whose failure asks for it, and repairs nothing else). */
export function held (setup: Setup, s: State, skip: Set<string> = new Set()): string[] {
  const out: string[] = [], full = s.gw.filter((h) => !h.gone && h.tok === s.tok).length >= (setup.cap ?? 4)
  // E5's limit, open (Astra 31; Anton to decide): a write that landed after a newer order of its target, stands, differs
  // from what the newest landed order wrote, and whose answer was lost. The installation cannot know; it is named,
  // not counted as kept.
  const hidden = (t: string): boolean => { const w = s.log[t]; return !!w?.late && !!w.lost && w.v !== w.topv }
  const LIMIT = 'open limit (E5): a late write whose answer was lost stays wrong'
  const say = (bad: boolean, words: string, limit: boolean, at: string[] = []): void => { if (bad && !at.some((t) => skip.has(t))) out.push(limit ? LIMIT : words) }
  for (const i of Object.keys(setup.ids)) {
    if (!s.alive[i]) { out.push(...remains(setup, s, i)); continue }
    for (const g of (setup.ids[i] ?? []).filter((a) => isGuest(setup, a))) say(!inUse(setup, s, g) && !!s.kacc?.[g], 'a guest account stays at the foreign mediator after its last use (L3)', hidden(`x:${g}`), [`x:${g}`])
    const ours = s.gw.filter((h) => h.ctl === 'C' && h.for === i && !h.gone), live = ours.filter((h) => h.allow === M && h.tok === s.tok)
    // a limit at a handle excuses statements about the identity's waking handle only if it is a handle on the token now
    const gLimit = ours.some((h) => h.tok === s.tok && hidden(`g:${h.h}`)), accounts = setup.ids[i] ?? []
    // each statement names the targets it is about (Astra 35): the registration and the handles on the current token
    // for the handle that should wake; the handles allowed where they should not be
    const gT = [`r:${i}`, ...ours.filter((h) => h.tok === s.tok).map((h) => `g:${h.h}`)], gOf = (hs: typeof ours): string[] => hs.map((h) => `g:${h.h}`)
    if (!wants(setup, s, i)) {
      for (const a of accounts.filter((b) => !isGuest(setup, b))) say(!!s.med[a], 'wake stays set at the mediator though it is not wanted (D3, L2)', hidden(`m:${a}`), [`m:${a}`])
      for (const h of ours.filter((z) => z.allow)) say(true, 'a handle stays allowed though waking is not wanted (D3)', hidden(`g:${h.h}`), [`g:${h.h}`])
      continue
    }
    if (!live.length && full && !ours.some((h) => h.tok === s.tok)) continue
    say(live.length !== 1, `an identity has ${live.length} handles that can wake it (E1)`, gLimit, gT)
    for (const a of accounts.filter((b) => !isGuest(setup, b))) {
      say(inUse(setup, s, a) && s.med[a] !== live[0]?.h, 'an account in use does not hold its identity\'s handle (E1)', hidden(`m:${a}`) || gLimit, [`m:${a}`, ...gT])
      say(!inUse(setup, s, a) && !!s.med[a], 'an account no longer used still holds a handle (L2)', hidden(`m:${a}`), [`m:${a}`])
    }
    for (const h of ours.filter((z) => z !== live[0] && z.allow)) say(true, 'a superseded handle stays allowed', hidden(`g:${h.h}`), [`g:${h.h}`])
  }
  return [...new Set(out)]
}

/** What stays at the services for a deleted identity, once the work has ended (B2). Judged per target from the history
 *  of the values the services stored (Astra 37), never from what the installation keeps:
 *  - N4 (Anton, 20 December 2026): the stored value was emptied by a deregistration's write and then became non-empty
 *    again by the write of an order sent before the deletion, or by a gateway restart (a rolled back state);
 *  - Z4c, an open promise: the stored value was never emptied by a deregistration (no network, a deregistration lost, or
 *    one that wrote nothing, such as one answered "unknown handle");
 *  - anything else that stays is broken. Each exception covers its own target alone. */
function remains (setup: Setup, s: State, i: string): string[] {
  const out: string[] = []
  const left = [...(setup.ids[i] ?? []).flatMap((a) => isGuest(setup, a) ? (s.kacc?.[a] ? [`x:${a}`] : []) : s.med[a] ? [`m:${a}`] : []),
    ...s.gw.filter((h) => h.ctl === 'C' && h.for === i && !h.gone && h.allow).map((h) => `g:${h.h}`)]
  for (const t of left) {
    const p = s.post?.[t]
    if (p === 'back') out.push('open limit (N4): an order sent before the deregistration, or a gateway state rolled back, brings an entry back')
    else if (p === undefined) out.push('open promise (Z4c): what a deletion could not deregister stays at the services')
    else if (p === 'bad') out.push('an entry comes back after its deregistration took effect, by no earlier order and no restart (N4)')
    else out.push('a deregistration sent at the deletion does not take effect (Z4b)')
  }
  return out
}

/** Z3: every event of the world can happen exactly when it can without the wake path and leaves the same world; every
 *  other event leaves the world as it is. */
export function same (setup: Setup, s: State): string[] {
  const plain: Setup = { ...setup, wake: false }, bare = strip(s), out: string[] = []
  for (const e of [...world(setup), ...[...events(setup, s)].filter((x) => !WORLD.includes(Object.keys(x)[0] as string))]) {
    const w = step(setup, s, e), k = Object.keys(e)[0] as string
    if (!WORLD.includes(k)) { if (w && keyOf(strip(w)) !== keyOf(bare)) out.push(`the wake path changes the world: ${k}`); continue }
    // the world without the wake path, as the oracle moves it itself (Astra 34), and as the rule moves it without waking
    const p = moved(setup, bare, e), q = step(plain, bare, e)
    if ((w === null) !== (p === null)) out.push(`${w ? 'the wake path lets the world do more' : 'the wake path holds the world back'}: ${k}`)
    else if (w && p && keyOf(worldOf(w)) !== keyOf(p)) out.push(`the world differs with the wake path after ${k}`)
    if ((q === null) !== (p === null) || (q && p && keyOf(worldOf(q)) !== keyOf(p))) out.push(`the world moves otherwise than the oracle reads it: ${k}`)
  }
  return out
}

/** The installation's own steps alone, no answers (an answer still waiting is lost): send what is prepared, time out
 *  what is under way. Null if it does not end. */
export function own (setup: Setup, s: State): State | null {
  let cur = s
  setup = { ...setup, limit: { ...setup.limit, timeouts: 99, losses: 99 } }
  for (let n = 0; cur.ready.length || Object.keys(cur.fly).length; n++) {
    const x = cur.ready[0], f = Object.values(cur.fly)[0] as Order
    const next = step(setup, cur, x ? { send: x.o } : cur.back.some((a) => a.o === f.o) ? { lose: f.o } : { timeout: f.t })
    if (!next || n > 60) return null
    cur = next
  }
  return cur
}
/** Services that reliably succeed, in order: everything prepared is sent, lands and is answered; what is still under
 *  way (lost before) times out. Null if it does not end. */
export function reliable (setup: Setup, s: State): State | null {
  let cur = s
  for (let n = 0; ; n++) {
    const e: Event | null = cur.ready[0] ? { send: cur.ready[0].o } : cur.net[0] ? { land: cur.net[0].o } : cur.back[0] ? { reply: cur.back[0].o }
      : Object.keys(cur.fly)[0] ? { timeout: Object.keys(cur.fly)[0] as string } : null
    if (!e) return cur
    const next = step(setup, cur, e)
    if (!next || n > 200) return null
    cur = next
  }
}
/** D12, D3, L2: once the own work has ended, every account entry and allowlist of a living identity that is not
 *  wanted has had a clearing sent last, wherever something is or was set there. */
function cleared (setup: Setup, s: State): string[] {
  const out: string[] = []
  for (const i of Object.keys(setup.ids)) {
    if (!s.alive[i]) continue
    for (const a of (setup.ids[i] ?? []).filter((b) => !isGuest(setup, b))) if (!(wants(setup, s, i) && inUse(setup, s, a)) && (s.med[a] || s.wire[`m:${a}`]) && s.wire[`m:${a}`] !== '') out.push('a clearing is not sent at once (D12)')
    // every handle of an identity that does not want waking, and every handle on an old token, that is allowed or has a
    // list still under way to it (a provision answered "unknown handle" wrote nothing)
    for (const h of s.gw) if (h.ctl === 'C' && h.for === i && !h.gone && (!wants(setup, s, i) || h.tok !== s.tok) && (h.allow || s.net.some((x) => x.t === `g:${h.h}` && x.v)) && s.wire[`g:${h.h}`] !== '') out.push('a clearing is not sent at once (D12)')
  }
  return [...new Set(out)]
}

/** From `s`: the own work ends; with reliable services the wanted state holds. A login is owed to the installation only
 *  after a failure whose end it cannot see (a lost order or answer, a rate limit, a full token) and before the next real
 *  login: one per such failure. */
export function lively (setup: Setup, s: State): string[] {
  const mine = own(setup, s)
  if (!mine) return ['the own work does not end']
  const now = cleared(setup, mine)
  if (now.length) return now
  const open: Setup = { ...setup, limit: { ...setup.limit, logins: 99, timeouts: 99 } }, a = reliable(open, s)
  if (!a) return ['the work does not end with services that succeed']
  // one login, and only while a failure since the last login is owed one (the services' record, `owed`); it is given
  // for those targets alone: everything else must hold without it (a gateway restart owes it to every gateway target)
  const skip = new Set(Object.keys(a.svc).filter((k) => k.startsWith('owed ')).map((k) => k.slice(5)))
  if (skip.has('restart')) for (const h of a.gw) skip.add(`g:${h.h}`), skip.add(`r:${h.for}`)
  // a named exception (N4, Z4c, a limit) covers its own target alone and never ends the checks of the others (loop
  // review on #249): only a problem returns before the owed login
  const rest = held(setup, a, skip)
  if (rest.some((p) => !p.startsWith('open ')) || !skip.size) return rest.some((p) => !p.startsWith('open ')) ? rest : held(setup, a)
  const b = reliable(open, step(open, a, { login: true }) as State)
  return b ? held(setup, b) : ['the work does not end with services that succeed']
}

/** `limits`: the named, open limits the walk met (not counted as kept, not as broken) */
export type Outcome = { states: number, transitions: number, atRest: number, problems: string[], limits: string[] }
/** Walk every reachable state. `found`, if given, is called for each state where the installation's own work is at rest
 *  (nothing prepared, nothing under way), with a shortest schedule to it. */
export function walk (setup: Setup, found?: (schedule: Event[], s: State) => void): Outcome {
  const first = start(setup), seen = new Map<string, { from: string | null, by: Event | null }>([[keyOf(first), { from: null, by: null }]])
  const todo: State[] = [first], problems = new Set<string>(), limits = new Set<string>()
  let transitions = 0, atRest = 0
  const scheduleOf = (k: string): Event[] => { const out: Event[] = []; for (let c = seen.get(k); c?.by; c = seen.get(c.from as string)) out.unshift(c.by); return out }
  for (let i = 0; i < todo.length; i++) {
    const s = todo[i] as State, k = keyOf(s)
    for (const e of [...world(setup), ...[...events(setup, s)].filter((x) => !WORLD.includes(Object.keys(x)[0] as string))]) {
      const n = step(setup, s, e)
      if (!n) continue
      transitions++
      for (const p of never(setup, s, n, e)) problems.add(p)
      const nk = keyOf(n)
      if (!seen.has(nk)) { seen.set(nk, { from: k, by: e }); todo.push(n) }
    }
    if (setup.wake !== false) { for (const p of same(setup, s)) problems.add(p); for (const p of lively(setup, s)) (p.startsWith('open ') ? limits : problems).add(p) }
    if (s.ready.length || Object.keys(s.fly).length) continue
    atRest++
    found?.(scheduleOf(k), s)
  }
  return { states: seen.size, transitions, atRest, problems: [...problems].sort(), limits: [...limits].sort() }
}
