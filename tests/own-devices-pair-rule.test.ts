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

const NONE: Bounds = { codes: 1, messages: 0, logins: { T: false, L: false }, stops: { T: 0, L: 0 }, times: 0, breaks: 0, declines: 0, stranger: false, answers: false, open: false, rereads: 0, forgets: false }
/** from the code to the running device */
const PAIRED = ['L.show', 'T.scan:c1', 'L.hear:T.c1', 'T.bound:c1', 'T.release:c1', 'T.admit:c1', 'T.pack:c1', 'T.send:c1', 'L.take:T.c1', 'L.confirm', 'T.learn', 'L.start']
/** The passes. Everything at once does not fit one run (a message, a step that breaks off and a time, with a
 *  carrier that holds every message for both devices, is beyond a million states): each pass has what it is for.
 *  Most are with a carrier that hands a message out once, which is both nearer to a real one and smaller.
 *  `after`: the pass begins after these steps. */
const PASSES: Array<{ name: string, after?: string[] } & Partial<Bounds>> = [
  { name: 'a message, and one step that breaks off; the carrier holds the message for both', messages: 1, breaks: 1 },
  { name: 'the same, with a carrier that hands a message out once', messages: 1, breaks: 1, forgets: true },
  { name: 'a message, and each process ends once', messages: 1, stops: { T: 1, L: 1 }, forgets: true },
  { name: 'a message, and a time', messages: 1, times: 1, forgets: true },
  { name: 'a message and a login of the phone, around the packing', messages: 1, logins: { T: true, L: false }, forgets: true },
  { name: 'paired already: a message, two steps that break off, a time', after: PAIRED, codes: 0, messages: 1, breaks: 2, times: 1, forgets: true },
  { name: 'paired already: a message, a conversation read again, one step that breaks off', after: PAIRED, codes: 0, messages: 1, breaks: 1, rereads: 1, forgets: true },
  { name: 'a login on each device, two steps that break off, each process ends once, a time', logins: { T: true, L: true }, breaks: 2, stops: { T: 1, L: 1 }, times: 1 },
  { name: 'a stranger\'s phone, two codes, the human says no once, two times', stranger: true, codes: 2, declines: 1, times: 2 },
  { name: 'trust and an invitation, a message to the friend from each device, a time', open: true, answers: true, times: 1 },
]
let forgets = false

const brief = (s: State, e?: Edge): string => (e ? `${e.step} (${e.outcome}) from ` : '') + JSON.stringify(s).slice(0, 1200)
const broken: Record<string, string[]> = {}
const counted: Record<string, number> = {}
const fail = (rule: string, s: State, e?: Edge): void => { (broken[rule] ??= []).length < 3 && broken[rule]!.push(brief(s, e)) }
const count = (what: string, n = 1): void => { counted[what] = (counted[what] ?? 0) + n }
const sizes: Array<{ name: string, states: number, ends: number, canEnd: number, canEndAlone?: number, circles?: boolean }> = []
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
    if (L.pending !== null && to.L.pending !== null && !eq(L.pending, to.L.pending)) fail('16 a package held replaced by another', s, e)
    if ((L.active !== null && !eq(L.active, to.L.active)) || (L.holds !== null && to.L.holds === null) || (L.pending !== null && to.L.pending === null && !['L.confirm', 'L.decline'].includes(e.step))) fail('16 a fact taken back', s, e)
    // 17: a step of the hand-over that says it was done, was done: what it is for stands afterwards
    const m = /^([TE])\.(bound|release|admit|pack|send):(c\d+)$/.exec(e.step), h = /^L\.(hear|take):([TE])\.(c\d+)$/.exec(e.step)
    if (m) {
      const P = m[1] as Phone, a = to[P].attempts[m[3]!]!, at = ORDER.indexOf(a.stage)
      const need: Record<string, boolean> = { bound: at >= 1 && to.answers[`${P}.${m[3]}`] === P, released: at >= 2 && to.answers[`${P}.${m[3]}`] === P, noted: at >= 3, known: at >= 3, packed: a.packed !== null, sent: to.wire.includes(`${P}.${m[3]}`) }
      if (Object.hasOwn(need, e.outcome)) { count('17 said done'); if (!need[e.outcome]) fail('17 said done and is not', s, e) }
    }
    const scan = /^([TE])\.scan:(c\d+)$/.exec(e.step), learn = /^([TE])\.learn$/.exec(e.step)
    if (scan && e.outcome === 'read' && to[scan[1] as Phone].attempts[scan[2]!] === undefined) fail('17 read and no attempt', s, e)
    // the phone has it as confirmed for the attempt the human confirmed, and that attempt is this phone's
    if (learn && e.outcome === 'confirmed' && (to.L.active === null || to.L.active.from !== learn[1] || to[learn[1] as Phone].attempts[to.L.active.code]?.stage !== 'confirmed')) fail('17 confirmed and not this phone\'s attempt', s, e)
    if (h && e.outcome === 'heard' && to.L.bound !== h[2]) fail('17 heard and not bound', s, e)
    if (h && e.outcome === 'taken' && !eq(to.L.pending, { from: h[2], code: h[3] })) fail('17 taken and not held', s, e)
    // the yes is for the package that was held (or, said again, the one that was confirmed)
    if (e.step === 'L.confirm' && e.outcome === 'confirmed' && !eq(to.L.active, L.pending ?? L.active)) fail('17 confirmed and not the package held', s, e)
    if (e.step === 'L.start' && e.outcome === 'started' && to.L.holds === null) fail('17 started and no device', s, e)
    // 11: a step of the hand-over that did not do what it was for changes nothing on the device that took it
    if (['expired', 'no-code', 'not-for-this-code', 'not-bound', 'unreadable', 'already', 'waits-for-the-human', 'active', 'nothing-to-confirm', 'nothing-to-decline', 'nothing', 'not-admitted'].includes(e.outcome) && /^L\.(show|hear|take:|confirm|decline|start)/.test(e.step) && !eq(L, to.L)) fail('11 a refusal that changed the new device', s, e)
    if (['expired', 'not-bound', 'not-released', 'not-admitted', 'not-packed', 'not-sent', 'another-phone', 'refused', 'known'].includes(e.outcome) && /^[TE]\.(scan|bound|release|admit|pack|send):|^[TE]\.learn$/.test(e.step) && !eq([s[e.step[0] as Phone], e.step[0] === 'T' ? null : s.T], [to[e.step[0] as Phone], e.step[0] === 'T' ? null : to.T])) fail('11 a refusal that changed the phone', s, e)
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
    const T = s.T.holds, H: Holds = L.holds, all = Object.keys(s.entries).sort()
    // 13: both know and applied every entry that was ever written
    if (!eq(T.entries, all) || !eq(H.entries, all) || all.some((id) => !T.applied.includes(id) || !H.applied.includes(id))) fail('13 entries not learned or not applied', s)
    // a message somebody took with its entry written; and one a device took without (the process ended before the entry)
    const entered = s.B.issued.filter((m) => all.some((id) => s.entries[id]!.kind === 'received' && s.entries[id]!.m === m))
    const bare = s.B.issued.filter((m) => !entered.includes(m) && (T.library.includes(m) || H.library.includes(m)))
    if (!forgets) {
      // where the carrier still has every message for every device, both took every message
      if (!eq(T.library, s.B.issued) || !eq(H.library, s.B.issued)) fail('13 a message not taken', s)
      if (bare.length) fail('13 a message without an entry at rest', s)
    } else {
      // where it hands a message out once: both hold every message whose entry was written; one taken without its
      // entry stays with the device that took it, and nothing brings it to the other (the finding)
      if (!sub(entered, T.library) || !sub(entered, H.library)) fail('13 a message with an entry and not on both', s)
      // (it is on both only where the laptop was handed it with the phone's state)
      const cameAlong = (s.T.attempts[L.active!.code]!.packed as Holds).library
      for (const m of bare) {
        if (T.library.includes(m) !== H.library.includes(m)) count('14 a message on one device only, taken without its entry')
        else if (!cameAlong.includes(m)) fail('14 a bare message on both, and not from the package', s)
      }
    }
    // 14: then the laptop shows what the phone shows: the inbox, the conversation, the read mark; but for a message
    // taken without its entry
    const without = (xs: string[]): string[] => xs.filter((m) => !bare.includes(m))
    if (!eq([without(T.inbox), without(T.lines), T.mark], [without(H.inbox), without(H.lines), H.mark])) fail('14 the devices show different things', s)
    // and what they show is what was done: a line for every message taken over by an entry, the mark where the last `read` put it
    const takenOver = all.flatMap((id) => (s.entries[id]!.kind === 'taken' ? s.entries[id]!.ids! : [])), marks = all.flatMap((id) => (s.entries[id]!.kind === 'read' ? [s.entries[id]!.upTo!] : []))
    for (const D of [T, H]) if (!eq(D.lines, D.library.filter((m) => takenOver.includes(m))) || !eq(D.inbox, D.library.filter((m) => !takenOver.includes(m))) || D.mark !== Math.max(0, ...marks)) fail('14 a device shows something else than was done', s)
    // 15: and they hold one identifier, or each wrote its own (the named rest); where both then have a session, two accounts
    if (T.ident !== H.ident) {
      count('15 two identifiers at rest')
      const own = (x: 'T' | 'L', k: string | null): boolean => k !== null && Object.entries(s.entries).some(([id, e]) => id.startsWith(`${x}.login`) && e.ident === k)
      if (!own('T', T.ident) || !own('L', H.ident)) fail('15 different identifiers with no entry of each', s)
      if (s.S.sessions.T !== undefined && s.S.sessions.L !== undefined && !eq(s.S.accounts, [T.ident, H.ident].sort())) fail('15 two identifiers, two sessions, and not two accounts', s)
    } else if (T.ident !== null) { count('15 one identifier at rest'); if (s.S.accounts.length > 1) fail('15 one identifier and two accounts', s) }
    // 7: every message taken with its entry is delivered at the friend (one taken by a process that ended before
    // the entry gave no acknowledgement to the carrier; its holder offers that when it wakes and the attempt is due)
    if (!sub(entered, s.B.delivered)) fail('7 taken with its entry and not delivered', s)
  }
}

describe('own-devices pairing: every state within the bounds', () => {
  beforeAll(() => {
    for (const p of PASSES) {
      const { name, after, ...b } = p
      forgets = b.forgets === true
      const first = after === undefined ? start() : run(after).slice(-1)[0]!.state
      sizes.push({ name, ...explore(first, (s) => edges(s, { ...NONE, ...b }), (t) => createHash('sha1').update(t).digest('base64'), visit, rests, (e) => !CHOSEN.test(e.step)) })
    }
  }, 900_000)
  test('the passes: how many states; from each, the steps that follow by themselves lead, alone and without going round in a circle, to a state where none of them is left', () => {
    for (const z of sizes) expect([z.name, z.canEnd, z.canEndAlone, z.circles, z.ends > 0]).toEqual([z.name, z.states, z.states, false, true])
    expect(sizes.map((z) => z.states)).toMatchInlineSnapshot(`
      [
        234995,
        17717,
        39024,
        41857,
        69226,
        58911,
        24177,
        23385,
        51783,
        1290,
      ]
    `)
  })
  test('nothing that must hold is broken in any state', () => {
    expect(broken).toEqual({})
  })
  test('what was counted: every rule met states it speaks of', () => {
    for (const what of ['1 the new device runs', '3 released', '4 confirmed on the phone', '8 two accounts', '10 begins', '17 said done', 'rests', '13 both rest', '14 a message on one device only, taken without its entry', '15 two identifiers at rest', '15 one identifier at rest']) expect([what, (counted[what] ?? 0) > 0]).toEqual([what, true])
    expect(counted).toMatchInlineSnapshot(`
      {
        "1 the new device runs": 509518,
        "10 begins": 8072,
        "13 both rest": 13275,
        "14 a message on one device only, taken without its entry": 22,
        "15 one identifier at rest": 2643,
        "15 two identifiers at rest": 240,
        "17 said done": 2693888,
        "3 released": 586478,
        "4 confirmed on the phone": 302207,
        "8 two accounts": 9804,
        "rests": 29339,
      }
    `)
  })
})

describe('own-devices pairing: runs chosen at random', () => {
  // a fixed sequence, so a run that fails is the same run again
  let x = 20261212
  const pick = (): number => { x = (x * 1103515245 + 12345) % 2147483648; return x / 2147483648 }
  const RUNS = Math.max(60, Number(process.env.OWN_DEVICES_RUNS ?? 60))
  /** wider than any pass of the enumeration */
  const WIDE: Bounds = { codes: 2, messages: 2, logins: { T: true, L: true }, stops: { T: 1, L: 1 }, times: 3, breaks: 2, declines: 1, stranger: true, answers: true, open: true, rereads: 1, forgets: false }
  /** A step that leads back to the same state comes seldom; what follows by itself, and what the human does for
   *  the hand-over, comes more often than what is chosen from outside, and time and the ends of a process more
   *  seldom still. (Chosen evenly, two runs in sixty get as far as a paired device.) Every third run leans
   *  towards the stranger's phone, every third towards a start that breaks off and a first login on each device
   *  after the packing: evenly weighted, sixty runs have one stranger's package and none of the other two. */
  const weight = (step: string, s: State, kind: number): number => {
    if (kind === 1 && step.startsWith('E.')) return 20
    if (kind === 2) {
      const packed = Object.values(s.T.attempts).some((a) => a.packed !== null)
      if (step === 'L.start!') return 40
      // (so that the start is still to break off when it comes)
      if (s.L.holds === null && !s.L.imported && (step === 'L.start' || step === 'L.restart' || (step.includes('!') && !step.startsWith('T.login')))) return 0.5
      if (step === 'L.restart') return 40
      if (/^T\.login/.test(step)) return packed ? 30 : 0
      if (/^L\.login/.test(step)) return 80
      if (step.startsWith('learn:')) return 0.5
    }
    return !CHOSEN.test(step) ? 24 : /^(L\.(show|confirm)$|T\.(scan|release):)/.test(step) ? 16 : /^(time|[TL]\.stop|L\.decline)/.test(step) ? 2 : step.startsWith('E.') ? 3 : 6
  }
  function walk (kind: number): string[] {
    let s = start()
    const steps: string[] = []
    for (let i = 0; i < 70; i++) {
      const next = edges(s, WIDE)
      if (!next.length) break
      const here = JSON.stringify(s), weights = next.map((e) => (JSON.stringify(e.to) === here ? 1 : weight(e.step, s, kind))), total = weights.reduce((a, b) => a + b, 0)
      let at = pick() * total, k = 0
      while (at >= weights[k]!) at -= weights[k++]!
      steps.push(next[k]!.step); s = next[k]!.to
    }
    return steps
  }
  test(`${RUNS} runs of up to seventy steps: the hand-over and the library show after every step what the rule shows`, async () => {
    // what a run has to have got to, for the runs to count: how many of them did
    const saw = { paired: 0, 'a stranger\'s package held': 0, 'an envelope first taken without its entry': 0, 'two steps broke off': 0, 'two accounts': 0, 'a message and a login on both': 0, 'a process ended': 0, 'the start broke off': 0 }
    for (let n = 0; n < RUNS; n++) {
      const steps = walk(n % 3), ruled = run(steps).slice(1), rule = ruled.map((r) => ({ outcome: r.outcome, calls: r.calls, after: seen(r.state) }))
      const got = await runAgainstLibrary(steps)
      const i = got.length !== rule.length ? Math.min(got.length, rule.length) : got.findIndex((g, k) => !isDeepStrictEqual(g, rule[k]))
      if (i >= 0) expect({ run: n, steps: steps.slice(0, i + 1).join(' '), shows: got[i] }).toEqual({ run: n, steps: steps.slice(0, i + 1).join(' '), shows: rule[i] })
      const end = rule[rule.length - 1]!.after
      if (end.L.device !== null) saw.paired++
      if (rule.some((r) => r.after.L.asks?.of === 'E')) saw['a stranger\'s package held']++
      if (steps.some((s, k) => s.startsWith('T.accept!') && ruled[k]!.outcome === 'unique')) saw['an envelope first taken without its entry']++
      if (steps.filter((s) => s.includes('!')).length >= 2) saw['two steps broke off']++
      if (end.S.accounts.length === 2) saw['two accounts']++
      if (end.L.device !== null && end.B.delivered.length > 0 && end.S.sessions.T !== undefined && end.S.sessions.L !== undefined) saw['a message and a login on both']++
      if (steps.some((s) => s.endsWith('.stop'))) saw['a process ended']++
      if (steps.includes('L.start!')) saw['the start broke off']++
    }
    // the runs are not runs in which nothing came of the hand-over, and each thing the passes keep apart is in several
    const least = { paired: RUNS / 3, 'a stranger\'s package held': 3, 'an envelope first taken without its entry': RUNS / 10, 'two steps broke off': RUNS / 4, 'two accounts': 2, 'a message and a login on both': RUNS / 6, 'a process ended': RUNS / 4, 'the start broke off': 3 }
    expect(Object.entries(saw).filter(([what, n]) => n < least[what as keyof typeof least]).map(([what, n]) => `${what}: ${n}`)).toEqual([])
  }, 900_000)
})
