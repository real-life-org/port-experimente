// The rule of own-devices/login-rule.ts over every state it can reach within
// its bounds: what must hold in each of them (own-devices/LOGINS.md, "What
// holds"). Several passes, each with bounds that fit one run; every pass
// learns in both directions. Verdicts are collected during the passes and
// judged after them.
import { createHash } from 'node:crypto'
import { writeFileSync } from 'node:fs'
import { beforeAll, describe, expect, test } from 'vitest'
import { COARSE, DEVS, closesAfter, explore, unnoted, type Bounds, type Dev, type Edge, type State } from '../src/lab/own-devices/login-rule'

/** The passes. A `time` is 150 seconds unless a pass says otherwise (login-rule.ts, at its head). Two attempts on
 *  both devices at once do not fit one run (several million states): each device has two in a pass of its own, and
 *  the phone alone has what does not fit beside a laptop that logs in. */
const PASSES: Array<{ name: string, same: boolean, tick?: number } & Bounds> = [
  { name: 'one attempt and one end of the process each', same: false, attempts: { T: 1, L: 1 }, stops: { T: 1, L: 1 }, both: true },
  { name: 'the same, with clocks that agree', same: true, attempts: { T: 1, L: 1 }, stops: { T: 1, L: 1 }, both: true },
  { name: 'a time of 61 seconds', same: false, tick: 61, attempts: { T: 1, L: 1 }, stops: { T: 0, L: 0 }, both: true },
  { name: 'two attempts of the phone', same: false, attempts: { T: 2, L: 1 }, stops: { T: 0, L: 0 }, both: true },
  { name: 'two attempts of the laptop', same: false, attempts: { T: 1, L: 2 }, stops: { T: 0, L: 0 }, both: true },
  { name: 'the phone\'s process ends twice', same: false, attempts: { T: 1, L: 1 }, stops: { T: 2, L: 0 }, both: true },
  { name: 'the laptop\'s process ends twice', same: false, attempts: { T: 1, L: 1 }, stops: { T: 0, L: 2 }, both: true },
  { name: 'the phone alone: two attempts, its process ends twice', same: false, attempts: { T: 2, L: 0 }, stops: { T: 2, L: 0 }, both: true },
  { name: 'the phone alone: three attempts, a time of 61 seconds', same: false, tick: 61, attempts: { T: 3, L: 0 }, stops: { T: 0, L: 0 }, both: true },
  // the service changes its key once. `stays`: the phone is neither lost nor removed
  { name: 'key change: one attempt each', same: false, attempts: { T: 1, L: 1 }, stops: { T: 0, L: 0 }, both: true, rotates: 1 },
  { name: 'key change: the phone alone, three attempts', same: false, attempts: { T: 3, L: 0 }, stops: { T: 0, L: 0 }, both: true, rotates: 1 },
  // (with a phone that stays the two devices differ in their names only: two attempts of the phone is the same pass)
  { name: 'key change: two attempts of the laptop, the phone stays', same: false, attempts: { T: 1, L: 2 }, stops: { T: 0, L: 0 }, both: true, rotates: 1, stays: true },
  { name: 'key change: one end of the process each, the phone stays', same: false, attempts: { T: 1, L: 1 }, stops: { T: 1, L: 1 }, both: true, rotates: 1, stays: true },
]

const brief = (s: State, e?: Edge): string => (e ? `${e.step} (${e.outcome}) from ` : '') + JSON.stringify(s).slice(0, 900)
const broken: Record<string, string[]> = {}
const seen: Record<string, number> = {}
const fail = (rule: string, s: State, e?: Edge): void => { (broken[rule] ??= []).length < 3 && broken[rule]!.push(brief(s, e)) }
const count = (what: string, n = 1): void => { seen[what] = (seen[what] ?? 0) + n }
const sizes: Array<{ name: string, states: number, ends: number, canEnd: number }> = []
const other = (x: Dev): Dev => (x === 'T' ? 'L' : 'T')
const eq = (a: string[], b: string[]): boolean => a.length === b.length && a.every((v, i) => v === b[i])
const kinds = new Map<string, string>()
/** a step without its device, attempt and entry: `X.open:a` */
function kindOf (step: string): string {
  let k = kinds.get(step)
  if (k === undefined) kinds.set(step, k = step.replace(/[TL]\.a\d|a\d/, 'a').replace(/^[TL]\./, 'X.').replace(/:[TL]\.login/, ''))
  return k
}
/** outcomes of a step that did not do what it was for */
const FAILED = ['request-unavailable', 'request-invalid', 'outside-window', 'service-newer', 'recover-first', 'not-sent', 'refused', 'nothing']

function visit (s: State, next: Edge[], rests: boolean): void {
  const two = s.T.holds !== null && s.L.holds !== null && s.T.holds !== s.L.holds
  // ---- in every state
  for (const x of DEVS) {
    const D = s[x], sister = `${other(x)}.login`
    // 2: a session lies in the account of the identifier its device holds
    if (D.session !== null) { count('2 sessions'); if (D.session !== D.holds || !s.accounts.includes(D.session)) fail('2 session', s) }
    // 4: a device that judged the sister's entry and holds another identifier shows the finding
    if (D.applied.includes(sister) && s.entries[sister] !== D.holds) { count('4 judged another'); if (D.other !== s.entries[sister]) fail('4', s) }
    if (D.other !== null && (D.other === D.holds || !D.applied.includes(sister))) fail('4 a finding with no ground', s)
    // 5: an entry of a device names the identifier that device holds
    if (s.entries[`${x}.login`] !== undefined && s.entries[`${x}.login`] !== D.holds) fail('5 entry', s)
  }
  // 2: an account is an identifier the service accepted, and that is one a device holds; each of them was accepted for an attempt
  if (s.accepted.some((k) => !DEVS.some((x) => s[x].holds === k && s[x].attempts.some((a) => a.took)))) fail('2 counts', s)
  if (!s.accounts.every((k) => s.accepted.includes(k)) || !s.accepted.every((k) => k === s.T.holds || k === s.L.holds)) fail('2 counts', s)
  // 3: two identifiers only where each device wrote its own
  if (two) { count('3 two identifiers'); if (!s.T.own || !s.L.own) fail('3', s) }
  if (s.same && s.T.own && s.L.own && !two) count('3 the same second, one identifier')
  // 10: a device holds a head of the service exactly where it holds an identifier, and never a later one than the service's
  for (const x of DEVS) if ((s[x].head === null) !== (s[x].holds === null) || (s[x].head ?? 0) > s.head) fail('10 head', s)
  // 10, no lock: every request signed under the service's head of now, in its time, on a wallet that runs and is
  // not between a decision and its answer, can be opened and gives `shown`; shown, it can be confirmed and gives
  // `decided`, but for the laptop that waits for the human's word
  for (const x of DEVS) {
    const D = s[x]
    if ((x === 'T' && s.gone) || !D.runs || D.attempts.some((a) => a.stage === 'decided')) continue
    D.attempts.forEach((a, i) => {
      if (a.signed !== s.head || a.age >= s.closes || (a.stage !== 'link' && a.stage !== 'shown')) return
      const act = a.stage === 'link' ? 'open' : 'confirm', e = next.find((n) => n.step === `${x}.${act}:a${i + 1}`)
      const waits = act === 'confirm' && x === 'L' && s.removed && !s.recovered && D.holds === null
      count(`10 no lock: ${act}${waits ? ', waits for the word' : ''}${s.head > 1 ? ', after the change' : ''}`)
      if (e === undefined || e.outcome !== (act === 'open' ? 'shown' : waits ? 'recover-first' : 'decided')) fail(`10 locked out at ${act}`, s, e)
    })
  }
  // ---- at every step
  for (const e of next) {
    const to = e.to
    for (const x of DEVS) {
      const a = Number(/a(\d)$/.exec(e.step)?.[1] ?? 0) - 1, mine = e.step.startsWith(`${x}.`), was = s[x].attempts[a]
      // 10: no head held falls; a head is written by a decision (the head the request is signed under) or by taking
      // an identifier over (the service's head of that moment), and by nothing else
      if (s[x].head !== null && (to[x].head ?? 0) < s[x].head) fail('10 a head fell', s, e)
      if (to[x].head !== s[x].head) {
        count(`10 head written by ${mine ? e.outcome : 'another step'}`)
        if (!mine || (e.outcome !== 'decided' && e.outcome !== 'adopted')) fail('10 how', s, e)
      }
      // after a decision the device holds the head the request is signed under, after a take-over the service's of
      // that moment: asked whether or not the head changed
      if (mine && e.step.startsWith(`${x}.confirm`) && e.outcome === 'decided' && to[x].head !== was!.signed) fail('10 the head after a decision', s, e)
      if (mine && e.outcome === 'adopted' && to[x].head !== s.head) fail('10 the head after a take-over', s, e)
      if (!mine || was === undefined) continue
      // 10: the two outcomes of the key change come from it and from nothing else, and a request signed under the
      // service's head of now is never turned down for its head
      if (e.outcome === 'request-invalid' && !(was.signed < s.head)) fail('10 invalid', s, e)
      if (e.outcome === 'service-newer' && !(s[x].head !== null && was.signed < s[x].head)) fail('10 newer', s, e)
      // a session after the change, by a code that came of a request signed after it (the attempt keeps its head until then)
      if (e.outcome === 'session' && s.head > 1) count(`10 after the change: a session by a request signed ${was.signed === s.head ? 'after' : 'before'} it, ${s[x].own ? 'own identifier' : 'identifier taken over'}`)
    }
    count(`outcome ${kindOf(e.step)}: ${e.outcome}`)
    for (const x of DEVS) {
      // 1: an identifier held is never replaced
      if (s[x].holds !== null && to[x].holds !== s[x].holds) fail('1', s, e)
      // a device comes to an identifier by a decision or by taking a sister's over, and by nothing else
      if (s[x].holds === null && to[x].holds !== null && !(e.step.startsWith(`${x}.confirm`) && e.outcome === 'decided') && !(e.step.startsWith(`${x}.apply`) && e.outcome === 'adopted')) fail('1 how', s, e)
      // a browser comes to a session by a code that held, and loses none
      if (to[x].session !== s[x].session && e.outcome !== 'session') fail('2 how', s, e)
      // 5: one entry, written once
      if (e.step === `${x}.note` && (unnoted(to, to[x]) || s.entries[`${x}.login`] !== undefined)) fail('5 once', s, e)
    }
    // a step that failed gave nothing: no identifier, nothing accepted, no account
    if (FAILED.includes(e.outcome) && (to.T.holds !== s.T.holds || to.L.holds !== s.L.holds || !eq(to.accepted, s.accepted) || !eq(to.accounts, s.accounts))) fail('a failed step gave something', s, e)
    if (!eq(to.accepted, s.accepted) && e.outcome !== 'accepted') fail('2 accepted how', s, e)
    if (!eq(to.accounts, s.accounts) && e.outcome !== 'session') fail('2 accounts how', s, e)
    // 6: after the phone was removed the laptop writes an identifier only after the human's word
    if (to.L.own && !s.L.own) {
      count(s.removed ? '6 written after the removal' : '6 written, nothing removed')
      if (s.removed && !s.recovered) fail('6', s, e)
      // the phone's entry was there, open: the laptop wrote its own beside it. A second identifier, unless it wrote in the phone's second
      if (s.L.known.includes('T.login')) count(to.L.holds !== to.T.holds ? '3 beside the phone\'s open entry: a second identifier' : '3 beside the phone\'s open entry: the same identifier, in the same second')
    }
    if (e.outcome === 'recover-first') { count('6 waits for the word'); if (!s.removed || s.recovered || s.L.holds !== null || JSON.stringify(to) !== JSON.stringify(s)) fail('6 waits', s, e) }
    // 7: the hint is the phone's newest entry the laptop holds at that moment
    if (e.step === 'L.remove') {
      const held = s.L.known.includes('T.login')
      count(`7 hint ${held ? 'names the entry' : 'none'}${s.gone ? '' : ', the phone runs'}`)
      if (to.hint !== (held ? 'T.login' : 'none')) fail('7', s, e)
    }
    if (e.step !== 'L.remove' && to.hint !== s.hint) fail('7 the hint changed', s, e)
  }
  if (!rests) return
  // ---- where a run rests: three statements, apart
  count('rests')
  const T = s.T, L = s.L
  for (const x of DEVS) if (!(x === 'T' && s.gone) && (!s[x].runs || unnoted(s, s[x]) || s[x].known.length !== s[x].applied.length)) fail('rest: something is half done', s)
  // every attempt is over, but for a request on the laptop that waits for the human's word
  for (const x of DEVS) for (const a of s[x].attempts) {
    if (a.stage === 'end') continue
    count('rest: a request waits for the word')
    if (a.stage !== 'shown' || x !== 'L' || !s.removed || s.recovered || L.holds !== null) fail('rest: an attempt is under way', s)
  }
  // each browser: gone with its phone (the application may still keep its session), in the account of the identifier
  // its device holds, or with no session
  if (s.gone) count(`sessions: the phone's browser is gone, the application keeps ${T.session !== null ? 'its session' : 'none of it'}`)
  for (const x of DEVS) {
    if (x === 'T' && s.gone) continue
    const name = x === 'T' ? 'phone' : 'laptop', D = s[x]
    count(`sessions: the ${name} ${D.session !== null ? 'is in its account' : D.holds === null ? 'holds nothing and has none' : D.attempts.length > 0 ? 'holds an identifier and has none after an attempt' : 'holds an identifier and never tried'}`)
    if (D.session !== null && (D.session !== D.holds || !s.accounts.includes(D.session))) fail('rest: a session beside the identifier held', s)
  }
  // who can use the phone's identifier
  if (T.holds !== null) {
    const who = L.holds === T.holds ? 'the laptop holds the phone\'s identifier' : L.holds === null ? 'the laptop holds none' : 'the laptop holds another'
    count(`who: ${who}`)
    // none: only where the phone went before its entry reached the laptop
    if (L.holds === null) {
      count(`who: none, ${s.entries['T.login'] === undefined ? 'the phone went before its entry was written' : 'the phone went before the laptop learned'}`)
      if (!s.gone || L.known.includes('T.login')) fail('rest: the laptop holds nothing', s)
    }
    // another: both wrote their own; with the phone there, both know of it
    if (two && !s.gone && (T.other !== L.holds || L.other !== T.holds)) fail('rest 3: two identifiers and a device does not show it', s)
    if (!two && (T.other !== null || L.other !== null)) fail('rest 3: a finding with one identifier', s)
  } else if (L.holds !== null && !s.gone) fail('rest: the phone holds nothing', s)
  // which accounts there are
  count(`accounts: ${s.accounts.length}`)
  if (s.accounts.length === 2 && !two) fail('rest: two accounts, one identifier', s)
  // which browser has a session, and in which account
  if (L.holds !== null && L.holds === T.holds) {
    const tried = L.attempts.length > 0
    count(`sessions: the laptop holds the phone's identifier and ${L.session !== null ? 'is in its account' : tried ? 'has no session after an attempt' : 'never tried'}`)
  }
}

/** `OWN_DEVICES_PASSES=2,3` runs only those passes (counted from 1): some tests then miss their cases and fail */
const only = process.env.OWN_DEVICES_PASSES?.split(',').map(Number)

beforeAll(() => {
  for (const p of PASSES.filter((_p, i) => only === undefined || only.includes(i + 1))) {
    // (14 characters of the digest tell millions of states apart and keep the index small)
    const size = explore({ ...p, tick: p.tick ?? COARSE }, (text) => createHash('sha1').update(text).digest('base64').slice(0, 14), visit)
    sizes.push({ name: p.name, ...size })
  }
  // the counts and sizes the page names, on request
  if (process.env.OWN_DEVICES_COUNTS) writeFileSync(process.env.OWN_DEVICES_COUNTS, JSON.stringify({ sizes, seen }, null, 1))
}, 1_200_000)

describe('one login, two devices: every reachable state', () => {
  test('each pass is finite, and from every state a run can come to rest', () => {
    for (const s of sizes) {
      expect([s.name, s.states > 1000, s.ends > 0]).toEqual([s.name, true, true])
      expect([s.name, s.canEnd]).toEqual([s.name, s.states])
    }
    expect(broken['rest: something is half done']).toBeUndefined()
  })
  test('time: 61 and 150 seconds are exact, and a time on which the clocks would disagree is refused', () => {
    expect([closesAfter(61), closesAfter(150), closesAfter(100)]).toEqual([5, 2, 3])
    for (const tick of [59, 72, 96, 144, 149.5]) expect(() => closesAfter(tick), String(tick)).toThrow('not exact')
  })
  test('every outcome of every step occurs', () => {
    for (const o of ['S.start:a: started', 'X.open:a: shown', 'X.open:a: request-unavailable', 'X.confirm:a: decided', 'X.confirm:a: outside-window', 'X.confirm:a: recover-first',
      'X.send:a: sent', 'X.send:a: not-sent', 'S.receive:a: accepted', 'S.receive:a: refused', 'X.back:a: code', 'X.back:a: nothing', 'X.redeem:a: session', 'X.redeem:a: nothing',
      'X.note: written', 'X.apply: adopted', 'X.apply: same', 'X.apply: other']) expect([o, seen[`outcome ${o}`] ?? 0]).not.toEqual([o, 0])
    expect(broken['a failed step gave something']).toBeUndefined()
  })
  test('10 the key change of the service: a device holds a head where it holds an identifier, never past the service\'s, and no head falls; a head is written by a decision or a take-over only', () => {
    for (const k of ['10 head written by decided', '10 head written by adopted']) expect([k, seen[k] ?? 0]).not.toEqual([k, 0])
    expect([broken['10 head'], broken['10 a head fell'], broken['10 how'], broken['10 the head after a decision'], broken['10 the head after a take-over']]).toEqual([undefined, undefined, undefined, undefined, undefined])
  })
  test('10 the key change locks no device out: every request signed under the service\'s head of now, in its time, can be opened and gives `shown`, and shown it can be confirmed and gives `decided` (the laptop that waits for the human\'s word apart); `request-invalid` and `service-newer` come only of a request signed before; after the change a device with its own identifier and one that took it over come to a session by a request signed after it', () => {
    for (const k of ['10 no lock: open', '10 no lock: confirm', '10 no lock: open, after the change', '10 no lock: confirm, after the change', '10 no lock: confirm, waits for the word, after the change',
      'outcome X.open:a: request-invalid', 'outcome X.confirm:a: service-newer',
      '10 after the change: a session by a request signed after it, own identifier', '10 after the change: a session by a request signed after it, identifier taken over',
      // the code of a request from before the change still gives its session after it: counted apart
      '10 after the change: a session by a request signed before it, own identifier']) expect([k, seen[k] ?? 0]).not.toEqual([k, 0])
    expect([broken['10 invalid'], broken['10 newer'], broken['10 locked out at open'], broken['10 locked out at confirm']]).toEqual([undefined, undefined, undefined, undefined])
  })
  test('1 an identifier held is never replaced; a device comes to one by its own decision or by taking a sister\'s over', () => {
    expect([broken['1'], broken['1 how']]).toEqual([undefined, undefined])
  })
  test('2 three counts: a session lies in the account of the identifier its device holds, an account is an identifier the service accepted, accepted is one a device holds; each grows by its own step only', () => {
    expect(seen['2 sessions']).toBeGreaterThan(0)
    expect([broken['2 session'], broken['2 counts'], broken['2 how'], broken['2 accepted how'], broken['2 accounts how']]).toEqual([undefined, undefined, undefined, undefined, undefined])
  })
  test('3 two identifiers only where each device wrote its own; with clocks that agree, two written with no time between them are one', () => {
    expect(seen['3 two identifiers']).toBeGreaterThan(0)
    expect(seen['3 the same second, one identifier']).toBeGreaterThan(0)
    expect(broken['3']).toBeUndefined()
  })
  test('3 the open place: a laptop that knows the phone\'s entry and has not judged it writes its own when it confirms: a second identifier, or with clocks that agree and no time between, the same', () => {
    expect(seen['3 beside the phone\'s open entry: a second identifier']).toBeGreaterThan(0)
    expect(seen['3 beside the phone\'s open entry: the same identifier, in the same second']).toBeGreaterThan(0)
  })
  test('4 a device that judged the sister\'s entry and holds another identifier shows that; at rest with the phone there, both show it', () => {
    expect(seen['4 judged another']).toBeGreaterThan(0)
    expect([broken['4'], broken['4 a finding with no ground'], broken['rest 3: two identifiers and a device does not show it'], broken['rest 3: a finding with one identifier']]).toEqual([undefined, undefined, undefined, undefined])
  })
  test('5 one entry per device, written once, for the identifier it holds', () => {
    expect([broken['5 entry'], broken['5 once']]).toEqual([undefined, undefined])
  })
  test('6 after the phone was removed, the laptop writes an identifier only after the human\'s word; until then the confirmation changes nothing', () => {
    expect(seen['6 written after the removal']).toBeGreaterThan(0)
    expect(seen['6 waits for the word']).toBeGreaterThan(0)
    expect([broken['6'], broken['6 waits']]).toEqual([undefined, undefined])
  })
  test('7 the hint is the phone\'s newest entry the laptop holds at the moment of the removal, also while the phone runs, and nothing changes it', () => {
    for (const k of ['7 hint names the entry', '7 hint none', '7 hint names the entry, the phone runs', '7 hint none, the phone runs']) expect([k, seen[k] ?? 0]).not.toEqual([k, 0])
    expect([broken['7'], broken['7 the hint changed']]).toEqual([undefined, undefined])
  })
  test('where a run rests: who holds the phone\'s identifier, which accounts there are, which browser has a session', () => {
    expect(seen['rests']).toBeGreaterThan(0)
    // the laptop holds nothing only where the phone went first, before its entry was written or before the laptop learned it
    for (const k of ['who: the laptop holds the phone\'s identifier', 'who: the laptop holds another', 'who: none, the phone went before its entry was written', 'who: none, the phone went before the laptop learned',
      'accounts: 0', 'accounts: 1', 'accounts: 2',
      'rest: a request waits for the word', 'sessions: the phone\'s browser is gone, the application keeps its session', 'sessions: the phone\'s browser is gone, the application keeps none of it',
      'sessions: the phone is in its account', 'sessions: the phone holds an identifier and has none after an attempt', 'sessions: the phone holds nothing and has none',
      'sessions: the laptop is in its account', 'sessions: the laptop holds an identifier and has none after an attempt', 'sessions: the laptop holds an identifier and never tried', 'sessions: the laptop holds nothing and has none',
      'sessions: the laptop holds the phone\'s identifier and is in its account', 'sessions: the laptop holds the phone\'s identifier and has no session after an attempt', 'sessions: the laptop holds the phone\'s identifier and never tried']) expect([k, seen[k] ?? 0]).not.toEqual([k, 0])
    expect([broken['rest: the laptop holds nothing'], broken['rest: the phone holds nothing'], broken['rest: two accounts, one identifier'], broken['rest: an attempt is under way'], broken['rest: a session beside the identifier held']]).toEqual([undefined, undefined, undefined, undefined, undefined])
  })
  test('nothing else was found broken', () => {
    expect(broken).toEqual({})
  })
})
