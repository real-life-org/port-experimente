// The rule of own-devices/pair-rule.ts over every state it can reach within
// its bounds: what must hold in each of them (own-devices/PAIRING.md). Several
// passes, each with bounds that fit one run. Verdicts are collected during
// the passes and judged after them. Then runs chosen at random from the
// same steps, against the hand-over and the library.
import { createHash } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { beforeAll, describe, expect, test } from 'vitest'
import { explore } from '../src/lab/own-devices/explore'
import { CHOSEN, edges, rests, run, seen, start, type Bounds, type Edge, type Holds, type Phone, type State } from '../src/lab/own-devices/pair-rule'
import { runAgainstLibrary } from '../src/lab/own-devices/pair-run'

const NONE: Bounds = { codes: 1, messages: 0, logins: { T: false, L: false }, stops: { T: 0, L: 0 }, times: 0, breaks: 0, declines: 0, stranger: false, answers: false, open: false }
/** The passes. One message with one step that breaks off, with one `time` and with one end of each process do not
 *  fit one run together (each is some two hundred thousand states): each has a pass of its own. */
const PASSES: Array<{ name: string } & Partial<Bounds>> = [
  { name: 'a message, and one step that breaks off', messages: 1, breaks: 1 },
  { name: 'a message, and a time', messages: 1, times: 1 },
  { name: 'a message, and each process ends once', messages: 1, stops: { T: 1, L: 1 } },
  { name: 'a login on each device, two steps that break off, each process ends once, a time', logins: { T: true, L: true }, breaks: 2, stops: { T: 1, L: 1 }, times: 1 },
  { name: 'a stranger\'s phone, two codes, the human says no once, two times', stranger: true, codes: 2, declines: 1, times: 2 },
  { name: 'trust and an invitation, a message to the friend from each device, a time', open: true, answers: true, times: 1 },
]

const brief = (s: State, e?: Edge): string => (e ? `${e.step} (${e.outcome}) from ` : '') + JSON.stringify(s).slice(0, 1200)
const broken: Record<string, string[]> = {}
const counted: Record<string, number> = {}
const fail = (rule: string, s: State, e?: Edge): void => { (broken[rule] ??= []).length < 3 && broken[rule]!.push(brief(s, e)) }
const count = (what: string, n = 1): void => { counted[what] = (counted[what] ?? 0) + n }
const sizes: Array<{ name: string, states: number, ends: number, canEnd: number }> = []
const ORDER = ['read', 'bound', 'released', 'admitted', 'packed', 'sent', 'confirmed']
const eq = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b)
const sub = (a: string[], b: string[]): boolean => a.every((x) => b.includes(x))

function visit (s: State, next: Edge[], rest: boolean): void {
  const L = s.L, held = L.pending ?? L.active
  // 1: before the human said yes the new device is none; it is one only from what the person's phone handed it,
  // and its store is written from that and from nothing else
  if (L.holds !== null) { count('1 the new device runs'); if (L.active === null || L.active.from !== 'T' || !L.imported) fail('1 a device with nothing confirmed', s) }
  if (L.imported && (L.active === null || L.active.from !== 'T')) fail('1 a store written with nothing confirmed', s)
  // 2: what the new device holds to ask about or took, a phone gave on its way: that phone's one package of that attempt
  if (held !== null) {
    const a = s[held.from].attempts[held.code]
    if (!s.wire.includes(`${held.from}.${held.code}`) || a === undefined || a.packed === null || !['sent', 'confirmed'].includes(a.stage)) fail('2 a package nobody sent', s)
    if (L.code === held.code) fail('2 a code still shown after its package was taken', s)
  }
  if (L.pending !== null && L.active !== null) fail('2 two packages', s)
  for (const P of ['T', 'E'] as Phone[]) {
    for (const [c, a] of Object.entries(s[P].attempts)) {
      // 3: nothing leaves a phone the new device is not bound to: released only after its own key came back
      if (ORDER.indexOf(a.stage) >= ORDER.indexOf('released')) { count('3 released'); if (s.answers[`${P}.${c}`] !== P) fail('3 released unbound', s) }
      if ((a.packed !== null) !== (ORDER.indexOf(a.stage) >= ORDER.indexOf('packed'))) fail('3 a package and its stage', s)
      if (s.wire.includes(`${P}.${c}`) !== (ORDER.indexOf(a.stage) >= ORDER.indexOf('sent'))) fail('3 on its way and its stage', s)
      // 4: the phone shows `confirmed` only for the attempt the new device took and the human confirmed there
      if (a.stage === 'confirmed') { count('4 confirmed on the phone'); if (L.active === null || L.active.from !== P || L.active.code !== c) fail('4 confirmed with no yes', s) }
    }
  }
  // 5: the entry `admitted` stands in the phone's log from the moment the device stands as admitted
  for (const [c, a] of Object.entries(s.T.attempts)) if (ORDER.indexOf(a.stage) >= ORDER.indexOf('admitted') && !s.T.holds.entries.some((id) => s.entries[id]!.kind === 'admitted' && s.entries[id]!.code === c)) fail('5 admitted without the entry', s)
  // 6: what a device of the person holds hangs together
  for (const H of [s.T.holds, L.holds]) {
    if (H === null) continue
    if (!sub(H.applied, H.entries) || !sub(H.inbox, H.library) || !sub(H.lines, H.library) || H.inbox.some((m) => H.lines.includes(m))) fail('6 a device\'s parts', s)
    if (!sub(Object.keys(H.acks), H.library)) fail('6 an acknowledgement for a message not taken', s)
    if (H.entries.some((id) => s.entries[id] === undefined)) fail('6 an entry nobody wrote', s)
  }
  // 7: the friend has a message as delivered only where a device of the person took it
  if (!sub(s.B.delivered, [...s.T.holds.library, ...(L.holds?.library ?? [])])) fail('7 delivered and not taken', s)
  // 8: an account is an identifier a device of the person holds; a session lies in the account of its device's identifier
  const idents = [s.T.holds.ident, L.holds?.ident ?? null].filter((k): k is string => k !== null)
  if (!sub(s.S.accounts, idents)) fail('8 an account of nobody', s)
  for (const x of ['T', 'L'] as const) { const k = s.S.sessions[x]; if (k !== undefined && (k !== (x === 'T' ? s.T.holds : L.holds)?.ident || !s.S.accounts.includes(k))) fail('8 a session', s) }
  if (s.S.accounts.length === 2) count('8 two accounts')
  // ---- from one state to the next
  for (const e of next) {
    const to = e.to
    // 9: one attempt, one package: what was packed stays what it is
    for (const P of ['T', 'E'] as Phone[]) for (const [c, a] of Object.entries(s[P].attempts)) if (a.packed !== null && !eq(a.packed, to[P].attempts[c]?.packed)) fail('9 a package changed', s, e)
    // 10: the new device begins with exactly what the package of the confirmed attempt holds
    if (L.holds === null && to.L.holds !== null) { count('10 begins'); if (!eq(to.L.holds, s.T.attempts[to.L.active!.code]!.packed)) fail('10 begins with something else', s, e) }
    // 1: the store is written once
    if (L.imported && !to.L.imported) fail('1 an import undone', s, e)
    // 16: each fact of the new device comes of the one step that is for it: a package held by being handed one,
    // the yes by the human's yes, the store and the device by the start (which a process that runs again takes up)
    if (L.pending === null && to.L.pending !== null && !/^L\.take:/.test(e.step)) fail('16 a package held without being handed one', s, e)
    if (L.active === null && to.L.active !== null && e.step !== 'L.confirm') fail('16 a yes nobody said', s, e)
    if ((!L.imported && to.L.imported) && !/^L\.(start!?|restart)$/.test(e.step)) fail('16 a store written outside the start', s, e)
    if ((L.holds === null && to.L.holds !== null) && !/^L\.(start|restart)$/.test(e.step)) fail('16 a device outside the start', s, e)
    // and no step takes any of them back but the human's no, which takes the package back
    if ((L.active !== null && !eq(L.active, to.L.active)) || (L.holds !== null && to.L.holds === null) || (L.pending !== null && to.L.pending === null && !['L.confirm', 'L.decline'].includes(e.step))) fail('16 a fact taken back', s, e)
    // 17: a step of the hand-over that says it was done, was done: what it is for stands afterwards
    const m = /^([TE])\.(bound|release|admit|pack|send):(c\d+)$/.exec(e.step), h = /^L\.(hear|take):([TE])\.(c\d+)$/.exec(e.step)
    if (m) {
      const P = m[1] as Phone, a = to[P].attempts[m[3]!]!, at = ORDER.indexOf(a.stage)
      const need: Record<string, boolean> = { bound: at >= 1 && to.answers[`${P}.${m[3]}`] === P, released: at >= 2 && to.answers[`${P}.${m[3]}`] === P, noted: at >= 3, known: at >= 3, packed: a.packed !== null, sent: to.wire.includes(`${P}.${m[3]}`) }
      if (Object.hasOwn(need, e.outcome)) { count('17 said done'); if (!need[e.outcome]) fail('17 said done and is not', s, e) }
    }
    if (h && e.outcome === 'heard' && to.L.bound !== h[2]) fail('17 heard and not bound', s, e)
    if (h && e.outcome === 'taken' && !eq(to.L.pending, { from: h[2], code: h[3] })) fail('17 taken and not held', s, e)
    if (e.step === 'L.confirm' && e.outcome === 'confirmed' && to.L.active === null) fail('17 confirmed and no yes', s, e)
    if (e.step === 'L.start' && e.outcome === 'started' && to.L.holds === null) fail('17 started and no device', s, e)
    // 11: a step of the hand-over that did not do what it was for changes nothing on the device that took it
    if (['expired', 'no-code', 'not-for-this-code', 'not-bound', 'unreadable', 'already', 'waits-for-the-human', 'active', 'nothing-to-confirm', 'nothing-to-decline', 'nothing', 'not-admitted'].includes(e.outcome) && e.step.startsWith('L.') && !e.step.endsWith('restart') && !eq({ ...L, running: 0 }, { ...to.L, running: 0 })) fail('11 a refusal that changed the new device', s, e)
    if (['expired', 'not-bound', 'not-released', 'not-admitted', 'not-packed', 'not-sent', 'another-phone', 'refused', 'known'].includes(e.outcome) && /^[TE]\./.test(e.step) && !eq(s[e.step[0] as Phone].attempts, to[e.step[0] as Phone].attempts)) fail('11 a refusal that changed the phone', s, e)
  }
  if (!rest) return
  // ---- where nothing follows by itself
  count('rests')
  if (L.active !== null && L.active.from === 'T' && L.running) {
    // 12: after the yes the device runs, and the phone knows that the human confirmed (where it runs)
    if (L.holds === null) fail('12 confirmed and not running', s)
    if (s.T.running && s.T.attempts[L.active.code]!.stage !== 'confirmed') fail('12 the phone does not know', s)
  }
  if (L.holds !== null && L.running && s.T.running) {
    count('13 both rest')
    const T = s.T.holds, H: Holds = L.holds
    // 13: both know and applied every entry, and both took every message the friend wrote
    if (!eq(T.entries, H.entries) || T.entries.some((id) => !T.applied.includes(id)) || H.entries.some((id) => !H.applied.includes(id))) fail('13 entries not learned or not applied', s)
    if (!eq(T.library, s.B.issued) || !eq(H.library, s.B.issued)) fail('13 a message not taken', s)
    // 14: then the laptop shows what the phone shows: the inbox, the conversation, the read mark
    if (!eq([T.inbox, T.lines, T.mark], [H.inbox, H.lines, H.mark])) fail('14 the devices show different things', s)
    // 15: and they hold one identifier, or each wrote its own (the named rest: two accounts where both logged in)
    if (T.ident !== H.ident) {
      count('15 two identifiers at rest')
      const own = (x: 'T' | 'L', k: string | null): boolean => k !== null && Object.entries(s.entries).some(([id, e]) => id.startsWith(`${x}.login`) && e.ident === k)
      if (!own('T', T.ident) || !own('L', H.ident)) fail('15 different identifiers with no entry of each', s)
    } else if (T.ident !== null) count('15 one identifier at rest')
    // 7: every message is delivered at the friend
    if (!eq(s.B.delivered, s.B.issued)) fail('7 taken by both and not delivered', s)
  }
}

describe('own-devices pairing: every state within the bounds', () => {
  beforeAll(() => {
    for (const p of PASSES) {
      const { name, ...b } = p
      sizes.push({ name, ...explore(start(), (s) => edges(s, { ...NONE, ...b }), (t) => createHash('sha1').update(t).digest('base64'), visit, rests) })
    }
  }, 900_000)
  test('the passes: how many states, and from each a state can be reached where nothing follows by itself', () => {
    for (const z of sizes) expect([z.name, z.canEnd, z.ends > 0]).toEqual([z.name, z.states, true])
    expect(sizes.map((z) => z.states)).toMatchInlineSnapshot(`
      [
        210907,
        183661,
        180828,
        22086,
        51783,
        1290,
      ]
    `)
  })
  test('nothing that must hold is broken in any state', () => {
    expect(broken).toEqual({})
  })
  test('what was counted: every rule met states it speaks of', () => {
    for (const what of ['1 the new device runs', '3 released', '4 confirmed on the phone', '8 two accounts', '10 begins', 'rests', '13 both rest', '15 two identifiers at rest', '15 one identifier at rest']) expect([what, (counted[what] ?? 0) > 0]).toEqual([what, true])
    expect(counted).toMatchInlineSnapshot(`
      {
        "1 the new device runs": 599414,
        "10 begins": 7512,
        "13 both rest": 12516,
        "15 one identifier at rest": 576,
        "15 two identifiers at rest": 240,
        "17 said done": 3034504,
        "3 released": 674895,
        "4 confirmed on the phone": 305331,
        "8 two accounts": 9504,
        "rests": 28327,
      }
    `)
  })
})

describe('own-devices pairing: runs chosen at random', () => {
  // a fixed sequence, so a run that fails is the same run again
  let x = 20261212
  const pick = (): number => { x = (x * 1103515245 + 12345) % 2147483648; return x / 2147483648 }
  const RUNS = Number(process.env.OWN_DEVICES_RUNS ?? 60)
  /** wider than any pass of the enumeration */
  const WIDE: Bounds = { codes: 2, messages: 2, logins: { T: true, L: true }, stops: { T: 1, L: 1 }, times: 3, breaks: 2, declines: 1, stranger: true, answers: true, open: true }
  /** A step that leads back to the same state comes seldom; what follows by itself, and what the human does for
   *  the hand-over, comes more often than what is chosen from outside, and time and the ends of a process more
   *  seldom still. (Chosen evenly, two runs in sixty get as far as a paired device.) */
  const weight = (step: string): number => (!CHOSEN.test(step) ? 24 : /^(L\.(show|confirm)$|T\.(scan|release):)/.test(step) ? 16 : /^(time|[TL]\.stop|L\.decline)/.test(step) ? 2 : step.startsWith('E.') ? 3 : 6)
  function walk (): string[] {
    let s = start()
    const steps: string[] = []
    for (let i = 0; i < 70; i++) {
      const next = edges(s, WIDE)
      if (!next.length) break
      const here = JSON.stringify(s), weights = next.map((e) => (JSON.stringify(e.to) === here ? 1 : weight(e.step))), total = weights.reduce((a, b) => a + b, 0)
      let at = pick() * total, k = 0
      while (at >= weights[k]!) at -= weights[k++]!
      steps.push(next[k]!.step); s = next[k]!.to
    }
    return steps
  }
  test(`${RUNS} runs of up to seventy steps: the hand-over and the library show after every step what the rule shows`, async () => {
    let paired = 0, stranger = 0, broke = 0
    for (let n = 0; n < RUNS; n++) {
      const steps = walk(), rule = run(steps).slice(1).map((r) => ({ outcome: r.outcome, calls: r.calls, after: seen(r.state) }))
      const got = await runAgainstLibrary(steps)
      const i = got.findIndex((g, k) => !isDeepStrictEqual(g, rule[k]))
      if (i >= 0) expect({ run: n, steps: steps.slice(0, i + 1).join(' '), shows: got[i] }).toEqual({ run: n, steps: steps.slice(0, i + 1).join(' '), shows: rule[i] })
      if (rule[rule.length - 1]!.after.L.device !== null) paired++
      if (rule.some((r) => r.after.L.asks?.of === 'E')) stranger++
      if (steps.some((s) => s.includes('!'))) broke++
    }
    // the runs are not all runs in which nothing came of the hand-over, and they reach what the passes leave apart
    if (RUNS >= 60) expect([paired > RUNS / 3, stranger > 0, broke > RUNS / 4, [paired, stranger, broke]]).toEqual([true, true, true, [paired, stranger, broke]])
  }, 900_000)
})
