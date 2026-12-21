// own-devices, a device that answers for its own work: the cases against the
// rule (own-devices/OWN.md). Every case passes with every check in place, by
// its record; with one check taken away, the case named for it fails at the
// step, in the field and with the value named for it; and the verdict itself
// is tried with records that were damaged on purpose.
import { describe, expect, test } from 'vitest'
import { readFileSync } from 'node:fs'
import { ALL, apply, conversation, dig, durable, empty, keptSends, LIMITS, pair, sent, syncing, syncingIn, type Doc, type Hand, type State, type Step, type Stock } from '../src/lab/own-devices/own-rule'
import { CASES, MUTATIONS, type Case, type Seen } from '../src/lab/own-devices/own-cases'
import { between, inPieces, judge, kept as keptOf, record, rows, run, took as tookOf, type Line } from '../src/lab/own-devices/own-run'
import { table } from '../src/lab/own-devices/write-own'

const the = (id: string): Case => { const c = CASES.find((x) => x.id === id); if (!c) throw new Error(`no case ${id}`); return c }
const stepsOf = (v: ReturnType<typeof run>) => v.lines.filter((l) => l.part === 'step')
const INSTALL = { installation: 'inst-L', admission: 'adm-1', generation: 1, role: 'following' as const }
const through = (steps: Step[], st: State = empty()): { state: State, answers: string[] } => {
  const answers: string[] = []
  for (const s of steps) { const r = apply(st, s); st = r.state; answers.push(r.out.answer) }
  return { state: st, answers }
}

describe('the rule: every case, by its record', () => {
  for (const c of CASES) {
    test(`${c.id}: ${c.about}`, () => {
      const v = run(c)
      expect(v.faults.map((f) => `${f.part} ${f.step}: ${f.what}`)).toEqual([])
      expect(v.lines).toHaveLength(c.start.length + c.steps.length)
    })
  }
  test('the cases are told apart by id, and every check has a mutation', () => {
    expect(new Set(CASES.map((c) => c.id)).size).toBe(CASES.length)
    expect([...new Set(MUTATIONS.map((m) => m.without))].sort()).toEqual(Object.keys(ALL).sort())
  })
})

describe('the rule: a check taken away', () => {
  for (const m of MUTATIONS) {
    test(`without "${m.without}" the case "${m.case}" fails first at step ${m.step}, in what it ${m.field === 'answer' ? 'answers' : m.field}`, () => {
      const c = the(m.case)
      const v = run(c, { ...ALL, [m.without]: false })
      expect(v.passed).toBe(false)
      expect(v.first).toMatchObject({ part: 'step', step: m.step })
      const steps = stepsOf(v)
      expect(steps[m.step]!.saw[m.field]).toEqual(m.value)
      expect(steps[m.step]!.expected[m.field]).not.toEqual(m.value)
      for (const a of m.also ?? []) expect(steps[a.step]!.saw[a.field], `also at step ${a.step}`).toEqual(a.value)
      // and with the check in place the same case passes: the failure is the check's
      expect(run(c).passed).toBe(true)
    })
  }
  test('without the role the phone\'s work stands in the state as a send of this device', () => {
    const v = run(the('role'), { ...ALL, role: false })
    expect(v.end.sends.map((s) => [s.act, s.target, s.retry, s.attempts])).toEqual([['phone-work trust', 'the-peer', 'running', 2]])
    expect(run(the('role')).end.sends).toEqual([])
  })
  test('without "whole" the stock with the gap is the stock in place', () => {
    expect(run(the('stock'), { ...ALL, whole: false }).end.stock?.rev).toBe(6)
    expect(run(the('stock')).end.stock?.rev).toBe(5)
  })
  test('the same revision with other content is a conflict with no older stock before it, and without "monotone" it replaces the stock', () => {
    const c = the('stock')
    const first = c.start[1]!.do, other = c.steps[2]!.do
    const st = through([c.start[0]!.do, first]).state
    const kept = apply(st, other)
    expect(kept.out).toEqual({ answer: 'conflict', wrote: [], handed: [] })
    expect(kept.state.stock?.rels[0]?.blocked).toBe(false)
    const taken = apply(st, other, { ...ALL, monotone: false })
    expect(taken.out.answer).toBe('applied')
    expect(taken.state.stock?.rels[0]?.blocked).toBe(true)
  })
  test('each of the four things an opening is held to halts by itself, closed or open', () => {
    const wrong: Array<[string, typeof INSTALL | { installation: string, admission: string, generation: number, role: 'main' | 'following' }]> = [
      ['another installation', { ...INSTALL, installation: 'x' }],
      ['another admission', { ...INSTALL, admission: 'x' }],
      ['another admission', { ...INSTALL, generation: 2 }],
      ['another role', { ...INSTALL, role: 'main' }],
    ]
    for (const [why, as] of wrong) {
      for (const before of [[] as Step[], [{ t: 'restart' } as Step]]) {
        const r = through([{ t: 'open', as: INSTALL }, ...before, { t: 'open', as }, { t: 'open', as: INSTALL }, { t: 'resume' }])
        expect(r.answers.slice(-3), `${why}, ${before.length ? 'closed' : 'open'}`).toEqual([`halted: ${why}`, `halted: ${why}`, `halted: ${why}`])
        expect(r.state.halted).toBe(why)
        expect(r.state.open).toBe(false)
      }
    }
  })
})

/** the cases M1 is made of, and the transitions each must carry: a page written anew cannot make one of them go */
const REQUIRED: Record<string, string[]> = {
  whole: ['again', 'finding', 'lost', 'made', 'notFound', 'other', 'send', 'taken'],
  'two-sends': ['one'],
  role: ['again', 'quiet', 'refused'],
  'not-released': ['kept', 'keptBlocked', 'noSend'],
  'no-ground': ['kept', 'phones'],
  blocked: ['after', 'noSend', 'other', 'quiet', 'same'],
  peer: ['ack', 'fact', 'message', 'still'],
  opening: ['halted', 'single'],
  'halt-open': ['halt', 'nothing', 'quiet'],
  empty: ['refused', 'then'],
  stock: ['conflict', 'gap', 'older', 'stands'],
  stop: ['anew', 'late', 'quiet', 'stopped'],
  'stop-block': ['anew', 'quiet', 'stays', 'stopped'],
  'stop-gone': ['late', 'stopped'],
  main: ['again', 'done', 'once', 'role'],
  'no-stock': ['kept', 'noContact', 'out', 'repeat', 'taken'],
  'two-rels': ['back', 'both', 'first', 'second'],
  earned: ['earns', 'newHead', 'notPassed', 'notYet', 'now', 'stays'],
  union: ['alias', 'detached', 'kept', 'late', 'line', 'runs'],
  'rel-gone': ['late', 'noMessage', 'other', 'quiet', 'stopped'],
  'key-gone': ['letGo', 'stays', 'unopened'],
  scan: ['known', 'once', 'out', 'repeat', 'taken'],
  'scan-refused': ['quiet', 'refused', 'stays'],
  'kept-stays': ['ground', 'out', 'stay'],
  again: ['anew', 'both', 'enough', 'none', 'running'],
  'stop-restart': ['anew', 'late', 'quiet', 'stays', 'stopped'],
  carry: ['anew', 'answered', 'finding', 'gone', 'lost', 'once', 'quiet', 'report', 'second', 'stopped', 'took'],
  'carry-ack': ['again', 'lost', 'owed', 'quiet', 'resumed', 'void'],
  time: ['finding', 'inTime', 'late', 'stopped'],
  'time-kept': ['fresh', 'quiet', 'tooLate'],
  'time-ack': ['inTime', 'late', 'over', 'quiet'],
  room: ['freed', 'full', 'room', 'same'],
  pieces: ['ackGoes', 'first', 'goes', 'kept', 'part', 'placed', 'second', 'sentLater', 'visible', 'waits'],
  'pieces-order': ['byItsOwn', 'noLine', 'queued'],
  'pieces-stop': ['finding', 'held', 'later', 'stopped', 'waits'],
  'pieces-keys': ['ahead', 'letGo'],
  'kept-send': ['behind', 'done', 'ended', 'kept', 'same', 'sent'],
}

describe('the cases M1 is made of', () => {
  test('every required case is there, with the transitions it must carry, and no other', () => {
    expect(Object.fromEntries(CASES.map((c) => [c.id, Object.keys(c.needs).sort()]))).toEqual(REQUIRED)
  })
  test('the whole run is this sequence: made as a following device, stock, send, two pickups, three answers, the mark, down, refused while down, open again, resume, the last answer', () => {
    const v = run(the('whole'))
    expect(the('whole').start).toEqual([])
    expect(v.lines.map((l) => [l.did.t, l.saw.answer])).toEqual([
      ['open', 'made'], ['stock', 'applied'], ['send', 'sent'], ['fetch', 'delivered'], ['fetch', 'taken'],
      ['released', 'released'], ['released', 'still owed'], ['released', 'no such release'], ['read', 'marked'],
      ['restart', 'down'], ['send', 'not open'], ['open', 'opened'], ['resume', 'resumed'], ['released', 'released'],
    ])
    expect(v.lines[0]!.did).toEqual({ t: 'open', as: INSTALL })
    expect(v.lines[11]!.did).toEqual({ t: 'open', as: INSTALL })
    expect(v.lines[8]!.did).toEqual({ t: 'read', act: 'a2', lines: [dig('doc', 'm1', 'hello', 1, 1)] })
    expect(v.end.install).toEqual(INSTALL)
  })
  test('in the whole run exactly this is given out for the carrier, in this order, and nothing else (the whole run has no call at the carrier): the identities are fixed here, apart from the case', () => {
    const v = run(the('whole'))
    const a1 = dig('message', 'a1', 'peer-1'), ack = dig('ack', 'a1', 1), doc = dig('doc', 'm1', 'hello', 1, 1)
    expect(v.lines[3]!.did).toMatchObject({ fetch: 'f1', doc: { kind: 'ack', digest: ack, ref: a1, toKey: 'own-1', fromKey: 'peer-1' } })
    expect(v.lines[4]!.did).toMatchObject({ fetch: 'f2', doc: { kind: 'message', digest: doc, toKey: 'own-1', fromKey: 'peer-1' } })
    const back: Hand[] = [{ what: 'ack', doc, to: 'peer-1' }, { what: 'release', doc, to: 'f2' }]
    expect(Object.fromEntries(v.lines.map((l, i) => [i, l.saw.handed] as const).filter(([, h]) => h.length))).toEqual({
      2: [{ what: 'message', doc: a1, to: 'peer-1' }],
      3: [{ what: 'release', doc: ack, to: 'f1' }],
      4: back,
      12: back,
    })
    // and each release is answered only after it was given out
    expect(v.lines.slice(5, 8).map((l) => l.did)).toEqual([
      { t: 'released', fetch: 'f1', digest: ack, answer: 'released' },
      { t: 'released', fetch: 'f2', digest: doc, answer: 'lost' },
      { t: 'released', fetch: 'f2', digest: ack, answer: 'not_found' },
    ])
    expect(v.lines[13]!.did).toEqual({ t: 'released', fetch: 'f2', digest: doc, answer: 'not_found' })
  })
})

/** a case whose expectations are bent to what a record saw, line for line: what then still fails, fails by
 *  what the verdict holds a record to by itself */
const bent = (c: Case, lines: Line[]): Case => {
  const see = (part: 'start' | 'step', i: number): Seen => lines.find((l) => l.part === part && l.step === i)!.saw
  return { ...c, start: c.start.map((s, i) => ({ ...s, see: see('start', i) })), steps: c.steps.map((s, i) => ({ ...s, see: see('step', i) })) }
}
const agree = (lines: Line[]): Line[] => lines.map((l) => ({ ...l, expected: l.saw }))

describe('the verdict, tried with records that are wrong', () => {
  const whole = the('whole')
  const a1: Hand = { what: 'message', doc: dig('message', 'a1', 'peer-1'), to: 'peer-1' }
  test('a case cut down to its first step fails: its transitions are not carried', () => {
    const cut = { ...whole, steps: whole.steps.slice(0, 1) }
    const v = run(cut)
    expect(v.passed).toBe(false)
    expect(v.faults.map((f) => f.what)).toContain('no step carries the transition "again"')
    expect(v.faults).toHaveLength(Object.keys(whole.needs).length - 1)
  })
  test('a step that names a transition the case does not need fails, a transition carried twice fails, and so does a case that needs none', () => {
    const c = the('empty')
    expect(run({ ...c, steps: c.steps.map((s, i) => (i === 0 ? { ...s, the: 'something' } : s)) }).faults.map((f) => f.what)).toEqual(['no step carries the transition "refused"', 'a step names the transition "something", which the case does not need'])
    expect(run({ ...c, steps: c.steps.map((s) => ({ ...s, the: 'then' })) }).faults.map((f) => f.what)).toEqual(['no step carries the transition "refused"', '2 steps carry the transition "then"'])
    expect(run({ ...c, needs: {}, steps: c.steps.map(({ the: _, ...s }) => s) }).faults.map((f) => f.what)).toEqual(['the case names no transition it is about'])
  })
  test('a start that does not go as written fails the case at the start', () => {
    const c = the('two-sends')
    const v = run({ ...c, start: c.start.filter((_, i) => i !== 1) })      // the stock is left out
    expect(v.first).toMatchObject({ part: 'start', step: 1 })
    expect(v.first?.what).toContain('refused: unknown-contact')
  })
  test('a record that does not follow the case fails: two whole lines in each other\'s place, a line in another\'s place, a line with another input, a line of another case', () => {
    const swapped = record(whole).lines; [swapped[3], swapped[4]] = [swapped[4]!, swapped[3]!]
    expect(judge(whole, swapped).map((f) => f.what)).toEqual(['line 3 of the record is not step 3 of the case "whole" as the case has it', 'line 4 of the record is not step 4 of the case "whole" as the case has it'])
    const copied = record(whole).lines; copied[9] = copied[10]!
    expect(judge(whole, copied).map((f) => f.what)).toEqual(['line 9 of the record is not step 9 of the case "whole" as the case has it'])
    const other = record(whole).lines; other[2] = { ...other[2]!, did: { t: 'send', act: 'a1', contact: 'c-F', text: 'something else' } }
    expect(judge(whole, other).map((f) => f.step)).toEqual([2])
    const foreign = record(whole).lines; foreign[0] = { ...foreign[0]!, case: 'empty' }
    expect(judge(whole, foreign).map((f) => f.step)).toEqual([0])
    const loose = record(whole).lines; loose[6] = { ...loose[6]!, expected: { answer: 'released', wrote: [], handed: [] } }
    expect(judge(whole, loose).map((f) => f.step)).toEqual([6])
  })
  test('a step left out and a step twice fail', () => {
    const short = record(whole).lines.filter((_, i) => i !== 5)
    expect(judge(whole, short).map((f) => f.what)).toContain('the record has 13 lines for 14 steps')
    const twice = record(whole).lines; twice.splice(5, 0, twice[5]!)
    expect(judge(whole, twice).map((f) => f.what)).toContain('the record has 15 lines for 14 steps')
  })
  test('the whole run without going down and opening again is another case: the required sequence is what holds it, and a record of the full case does not pass for it', () => {
    const without = { ...whole, steps: whole.steps.filter((_, i) => i < 9 || i > 11) }
    expect(run(without).passed).toBe(true)                               // it is a sound run of the rule
    expect(judge(without, record(whole).lines).length).toBeGreaterThan(0)
    expect(judge(whole, record(without).lines).length).toBeGreaterThan(0)
  })
  test('a message handed out again after its acknowledgement was answered "delivered" fails, also where the case was bent to expect it', () => {
    const lines = record(whole).lines
    const i = lines.findIndex((l) => l.did.t === 'resume')
    lines[i] = { ...lines[i]!, saw: { ...lines[i]!.saw, handed: [a1, ...lines[i]!.saw.handed] } }
    expect(judge(bent(whole, lines), agree(lines)).map((f) => [f.step, f.what])).toEqual([[12, 'a message was handed out that was delivered: message d["message","a1","peer-1"] → peer-1']])
  })
  test('the rule without its stop, and every expectation bent to what it then does: the verdict still fails, at the stock that does not show the stop and at the message that goes out again', () => {
    const c = the('stop-block')
    const lines = record(c, { ...ALL, stop: false }).lines
    expect(lines.at(-2)!.saw.handed).toEqual([a1])                        // the unallowed effect is in the record
    expect(judge(bent(c, lines), agree(lines)).map((f) => [f.step, f.what])).toEqual([
      [0, 'the stock ends the send a1 (blocked) and the durable state does not show the stop'],
      [2, 'a message was handed out that was stopped (blocked): message d["message","a1","peer-1"] → peer-1'],
    ])
    for (const id of ['stop', 'stop-gone']) {
      const l = record(the(id), { ...ALL, stop: false }).lines
      expect(judge(bent(the(id), l), agree(l)).map((f) => f.what)[0], id).toMatch(/^the stock ends the send a1 \((the channel has ended|the contact is gone)\) and the durable state does not show the stop$/)
    }
  })
  test('the rule without the end at a finding, bent in the same way, fails where the message goes out again', () => {
    const lines = record(whole, { ...ALL, end: false }).lines
    expect(judge(bent(whole, lines), agree(lines)).map((f) => f.step)).toEqual([12])
  })
  test('an acknowledgement that is owed may still go out after the send was delivered (the control: the unbent record passes)', () => {
    const { lines } = record(whole)
    expect(lines.find((l) => l.did.t === 'resume')!.saw.handed.some((h) => h.what === 'ack')).toBe(true)
    expect(judge(whole, lines)).toEqual([])
  })
  test('what a step says it wrote is held to the change of the state, row for row, also where the case was bent: a row left out, a row made up, rows for no change', () => {
    const tamper = (i: number, wrote: (w: string[]) => string[]): string[] => {
      const lines = record(whole).lines
      lines[i] = { ...lines[i]!, saw: { ...lines[i]!.saw, wrote: wrote(lines[i]!.saw.wrote) } }
      return judge(bent(whole, lines), agree(lines)).map((f) => `${f.step}: ${f.what.split(' and the durable state')[0]}`)
    }
    expect(tamper(3, (w) => w.filter((x) => x !== 'entry 2 finding'))).toHaveLength(1)
    expect(tamper(3, (w) => [...w, 'content d["made up"]'])).toHaveLength(1)
    expect(tamper(6, () => ['task release f2 done'])).toEqual(['6: the step says it wrote [task release f2 done]'])
    expect(tamper(1, () => [])).toEqual(['1: the step says it wrote []'])
  })
  test('the change of state is read whole: the same step with the key of an owed acknowledgement changed beside it is another change, and so is one taken away', () => {
    const lines = record(whole).lines
    const before = through(whole.steps.slice(0, 12).map((s) => s.do)).state          // an acknowledgement owed, the release of f2 owed
    const after = apply(before, { t: 'resume' }).state
    expect(rows(before, after)).toEqual(lines[12]!.rows)
    const both = [`ack for ${after.owed[0]!.digest} given out 2`, 'task release f2 given out 2']
    expect(rows(before, after)).toEqual(both)
    const other: State = JSON.parse(JSON.stringify(after)); other.owed[0]!.to = 'peer-2'
    expect(rows(before, other)).toEqual([`GONE ack owed for ${other.owed[0]!.digest} to peer-1`, 'task release f2 given out 2'])
    void both
    const none: State = JSON.parse(JSON.stringify(after)); none.owed = []
    expect(rows(before, none)).toEqual([`GONE ack owed for ${after.owed[0]!.digest} to peer-1`, 'task release f2 given out 2'])
    lines[12] = { ...lines[12]!, rows: rows(before, other) }
    expect(judge(whole, lines).map((f) => f.step)).toEqual([12])
  })
  test('a stop the stock gives no reason for fails, also where the case was bent to expect it', () => {
    const c = the('union')
    const lines = record(c).lines
    const i = lines.findIndex((l) => l.part === 'step' && l.step === 0)
    const row = 'send a1 stopped: the contact is gone'
    lines[i] = { ...lines[i]!, saw: { ...lines[i]!.saw, wrote: [...lines[i]!.saw.wrote, row] }, rows: [...lines[i]!.rows, row], stops: [...lines[i]!.stops, { act: 'a1', why: 'the contact is gone' }] }
    expect(judge(bent(c, lines), agree(lines)).map((f) => f.what)).toContain(`the durable state shows a stop the stock gives no reason for: ${row}`)
  })
  test('a stop shown twice fails, also where the case was bent to expect it', () => {
    const c = the('union')
    const lines = record(c).lines
    const i = lines.findIndex((l) => l.part === 'step' && l.step === 4)
    const row = 'send a1 stopped: the channel has ended'
    lines[i] = { ...lines[i]!, saw: { ...lines[i]!.saw, wrote: [...lines[i]!.saw.wrote, row] }, rows: [...lines[i]!.rows, row], stops: [...lines[i]!.stops, { act: 'a1', why: 'the channel has ended' }] }
    expect(judge(bent(c, lines), agree(lines)).map((f) => f.what)).toContain(`the durable state shows a stop more than once: ${row}`)
  })
  test('a channel is the one of its label across stocks: the old channel gone and a new one to the same peer key or to another, the stop is due either way', () => {
    const c = the('rel-gone')
    const chn = (n: number, peer: string) => ({ label: `pair/${n}`, ownKey: `own-${n}`, peerKey: peer, open: true, released: true, ready: true, keyHeld: true })
    const one: Stock = { admission: 'adm-1', generation: 1, rev: 1, contacts: [{ id: 'c-F', aliases: [], rels: ['r-1'] }], rels: [{ id: 'r-1', blocked: false, channels: [chn(1, 'peer-1')] }] }
    for (const peer of ['peer-2', 'peer-1']) {
      const two: Stock = { admission: 'adm-1', generation: 1, rev: 2, contacts: [{ id: 'c-F', aliases: [], rels: ['r-2'] }], rels: [{ id: 'r-2', blocked: false, channels: [chn(2, peer)] }] }
      const paired: Case = { id: `gone-${peer}`, about: 'the old channel gone, a new one', needs: { stopped: 'the send on the old channel is stopped' }, start: [c.start[0]!, { do: { t: 'stock', stock: one }, see: { answer: 'applied', wrote: ['stock 1'], handed: [] } }, c.start[2]!], steps: [{ do: { t: 'stock', stock: two }, see: { answer: 'applied', wrote: ['stock 2', 'send a1 stopped: the channel has ended'], handed: [] }, the: 'stopped' }] }
      expect(run(paired).faults, peer).toEqual([])
      const off = record(paired, { ...ALL, stop: false }).lines
      expect(judge(bent(paired, off), agree(off)).map((f) => f.what), peer).toEqual(['the stock ends the send a1 (the channel has ended) and the durable state does not show the stop'])
    }
  })
  test('a stop that is in the state and whose row is not among the rows written fails, also where the case was bent', () => {
    const c = the('key-gone')
    const lines = record(c).lines
    const i = lines.findIndex((l) => l.part === 'step' && l.step === 0)
    const row = 'send a1 stopped: the channel has ended'
    lines[i] = { ...lines[i]!, saw: { ...lines[i]!.saw, wrote: lines[i]!.saw.wrote.filter((x) => x !== row) }, rows: lines[i]!.rows.filter((x) => x !== row) }
    expect(judge(bent(c, lines), agree(lines)).map((f) => f.what)).toEqual([`the stop is in the state and its row is not written once: ${row}`])
  })
  test('an act may be called anything: with the act of "key-gone" called "a stopped: b" the case passes, and its stop is still missed when it is left out', () => {
    const c = the('key-gone')
    const renamed: Case = JSON.parse(JSON.stringify(c).split('a1').join('a stopped: b'))
    const v = run(renamed)
    expect(v.faults).toEqual([])
    expect(v.lines.find((l) => l.part === 'step' && l.step === 0)!.stops).toEqual([{ act: 'a stopped: b', why: 'the channel has ended' }])
    expect(v.lines.find((l) => l.part === 'step' && l.step === 0)!.saw.wrote).toEqual(['stock 2', 'key own-1 let go', 'send a stopped: b stopped: the channel has ended'])
    const off = record(renamed, { ...ALL, stop: false }).lines
    expect(judge(bent(renamed, off), agree(off)).map((f) => f.what)).toContain('the stock ends the send a stopped: b (the channel has ended) and the durable state does not show the stop')
  })
  test('two sends open, one acknowledged: after the restart exactly the other goes (the control for the rule above)', () => {
    const v = run(the('two-sends'))
    expect(stepsOf(v)[0]!.saw.handed).toEqual([{ what: 'message', doc: dig('message', 'a2', 'peer-1'), to: 'peer-1' }])
    expect(sent(v.end).map((s) => [s.act, s.delivered, s.retry])).toEqual([['a1', true, 'ended: delivered'], ['a2', false, 'running']])
  })
})

describe('the rule: identities that must not run into one another', () => {
  const ch = (label: string, n: number) => ({ label, ownKey: `own-${n}`, peerKey: `peer-${n}`, open: true, released: true, ready: true, keyHeld: true })
  const stock = (rev: number, label: string, blocked = false): Stock => ({ admission: 'adm-1', generation: 1, rev, contacts: [{ id: 'c-F', aliases: [], rels: ['r-F'] }], rels: [{ id: 'r-F', blocked, channels: [ch(label, 1)] }] })
  for (const label of ['-', '', 'the-peer']) {
    test(`a channel may be called "${label}": its send is a message like any other, stopped by a block and to be seen`, () => {
      const r = through([{ t: 'open', as: INSTALL }, { t: 'stock', stock: stock(1, label) }, { t: 'send', act: 'a1', contact: 'c-F', text: 'hi' }])
      const blocked = apply(r.state, { t: 'stock', stock: stock(2, label, true) })
      expect(blocked.out.wrote).toEqual(['stock 2', 'send a1 stopped: blocked'])
      const after = through([{ t: 'stock', stock: stock(3, label) }], blocked.state).state
      expect(apply(after, { t: 'resume' }).out).toEqual({ answer: 'resumed', wrote: [], handed: [] })
      expect(sent(after)).toEqual([{ act: 'a1', contact: 'c-F', label, target: 'peer-1', delivered: false, retry: 'stopped: blocked' }])
    })
  }
  test('two channels and two message ids whose parts joined would read the same are two completions and two lines', () => {
    const s: Stock = { admission: 'adm-1', generation: 1, rev: 1, contacts: [{ id: 'c-F', aliases: [], rels: ['r-F'] }, { id: 'c-G', aliases: [], rels: ['r-G'] }], rels: [{ id: 'r-F', blocked: false, channels: [ch('p', 1)] }, { id: 'r-G', blocked: false, channels: [ch('p|x', 2)] }] }
    const r = through([{ t: 'open', as: INSTALL }, { t: 'stock', stock: s },
      { t: 'fetch', fetch: 'f1', doc: { kind: 'message', digest: 'D1', toKey: 'own-1', fromKey: 'peer-1', mid: 'x|y', body: 'hello' } },
      { t: 'fetch', fetch: 'f2', doc: { kind: 'message', digest: 'D2', toKey: 'own-2', fromKey: 'peer-2', mid: 'y', body: 'hello' } }])
    expect(r.answers.slice(2)).toEqual(['taken', 'taken'])
    expect(r.state.done.map((x) => x.key)).toEqual([pair('p', 'x|y'), pair('p|x', 'y')])
    expect(conversation(r.state, 'c-F').map((l) => l.id)).toEqual([pair('p', 'x|y')])
    expect(conversation(r.state, 'c-G').map((l) => l.id)).toEqual([pair('p|x', 'y')])
    expect(dig('a|b', 'c')).not.toBe(dig('a', 'b|c'))
  })
  test('the same pickup of the same document brought in twice is one release; another pickup of it is another', () => {
    const doc = { kind: 'message' as const, digest: 'D1', toKey: 'own-1', fromKey: 'peer-1', mid: 'm', body: 'b' }
    const r = through([{ t: 'open', as: INSTALL }, { t: 'stock', stock: stock(1, 'p') }, { t: 'fetch', fetch: 'f1', doc }, { t: 'fetch', fetch: 'f1', doc }, { t: 'fetch', fetch: 'f2', doc }])
    expect(r.state.tasks).toEqual([{ fetch: 'f1', digest: 'D1', handed: 2 }, { fetch: 'f2', digest: 'D1', handed: 1 }])
    const one = apply(r.state, { t: 'released', fetch: 'f1', digest: 'D1', answer: 'released' }).state
    expect(apply(one, { t: 'resume' }).out.handed.filter((h) => h.what === 'release')).toEqual([{ what: 'release', doc: 'D1', to: 'f2' }])
  })
  for (const digest of ['constructor', '__proto__', 'toString', 'D1']) {
    test(`a document may have any digest ("${digest}"): the first pickup is taken, the second is its duplicate`, () => {
      const doc = { kind: 'message' as const, digest, toKey: 'own-1', fromKey: 'peer-1', mid: 'm', body: 'b' }
      const r = through([{ t: 'open', as: INSTALL }, { t: 'stock', stock: stock(1, 'p') }, { t: 'fetch', fetch: 'f1', doc }, { t: 'fetch', fetch: 'f2', doc }])
      expect(r.answers.slice(2)).toEqual(['taken', 'duplicate of: taken'])
      expect(r.state.seen).toEqual([{ digest, outcome: 'taken' }])
      expect(r.state.entries.map((e) => e.kind)).toEqual(['got'])
    })
  }
  for (const mid of ['constructor', '__proto__']) {
    test(`a message may have any id ("${mid}"): taken once, known the second time`, () => {
      const doc = (digest: string) => ({ kind: 'message' as const, digest, toKey: 'own-1', fromKey: 'peer-1', mid, body: 'b' })
      const r = through([{ t: 'open', as: INSTALL }, { t: 'stock', stock: stock(1, 'p') }, { t: 'fetch', fetch: 'f1', doc: doc('D1') }, { t: 'fetch', fetch: 'f2', doc: doc('D2') }])
      expect(r.answers.slice(2)).toEqual(['taken', 'known: acknowledged anew, no second line'])
    })
  }
  test('the same pickup of a kept document brought in again is kept once: one original, one release given out again; another pickup is kept by itself; the stock that releases the channel settles both, by one outcome', () => {
    const c = the('not-released')
    const f1 = c.steps[1]!.do as Extract<Step, { t: 'fetch' }>
    const r = through([...c.start.map((s) => s.do), f1, f1, { ...f1, fetch: 'f9' }])
    expect(r.answers.slice(2)).toEqual(['held: not released', 'held: not released', 'held: not released'])
    expect(r.state.held.map((h) => h.fetch)).toEqual(['f1', 'f9'])
    expect(r.state.tasks.map((t) => [t.fetch, t.handed])).toEqual([['f1', 2], ['f9', 1]])
    const open2: Stock = JSON.parse(JSON.stringify((c.start[1]!.do as Extract<Step, { t: 'stock' }>).stock)); open2.rev = 2; open2.rels[0]!.channels[0]!.released = true
    const later = through([{ t: 'stock', stock: open2 }, f1], r.state)
    expect(later.answers).toEqual(['applied', 'duplicate of: taken'])
    expect(later.state.held).toEqual([])
    expect(later.state.entries.map((e) => e.kind)).toEqual(['got'])
    expect(later.state.owed).toEqual([{ digest: f1.doc.digest, to: 'peer-1', given: 1, at: 0 }])
    expect(later.state.seen).toEqual([{ digest: f1.doc.digest, outcome: 'taken' }])
  })
  test('a pickup that is still kept stays the kept one while the stock gives it no outcome, also when it is brought in again after another stock: no acknowledgement, no line', () => {
    const c = the('not-released')
    const f1 = c.steps[1]!.do as Extract<Step, { t: 'fetch' }>
    const same: Stock = JSON.parse(JSON.stringify((c.start[1]!.do as Extract<Step, { t: 'stock' }>).stock)); same.rev = 2
    const r = through([...c.start.map((s) => s.do), f1, { t: 'stock', stock: same }, f1])
    expect(r.answers.slice(2)).toEqual(['held: not released', 'applied', 'held: not released'])
    expect(r.state.held.map((h) => [h.fetch, h.why])).toEqual([['f1', 'not released']])
    expect([r.state.owed, r.state.entries, r.state.seen]).toEqual([[], [], []])
    expect(apply(r.state, { t: 'resume' }).out.handed).toEqual([{ what: 'release', doc: f1.doc.digest, to: 'f1' }])
  })
  test('after a halt a restart answers with the halt too, and the halt stays', () => {
    const r = through([{ t: 'open', as: INSTALL }, { t: 'open', as: null }, { t: 'restart' }, { t: 'open', as: INSTALL }])
    expect(r.answers.slice(1)).toEqual(Array(3).fill('halted: a device\'s store, opened as a single holder'))
    expect([r.state.open, r.state.halted]).toEqual([false, 'a device\'s store, opened as a single holder'])
  })
  test('what is kept is a copy: changing the document that was brought in afterwards does not change it', () => {
    const doc = { kind: 'message' as const, digest: 'D1', toKey: 'own-9', fromKey: 'peer-9', mid: 'm', body: 'b' }
    const r = through([{ t: 'open', as: INSTALL }, { t: 'stock', stock: stock(1, 'p') }, { t: 'fetch', fetch: 'f1', doc }])
    doc.body = 'changed'
    expect(r.state.held[0]!.doc).toMatchObject({ body: 'b' })
  })
  test('a stock that takes back a release is outside what the model takes in', () => {
    const r = through([{ t: 'open', as: INSTALL }, { t: 'stock', stock: stock(1, 'p') }])
    const back = stock(2, 'p'); back.rels[0]!.channels[0]!.released = false
    expect(apply(r.state, { t: 'stock', stock: back }).out).toEqual({ answer: 'refused: a release is taken back', wrote: [], handed: [] })
  })
})

describe('the rule: what stands in the state, by identity', () => {
  test('whole: the finding at place 2 names the send a1 and the acknowledgement of pickup f1; the line received names its original', () => {
    const v = run(the('whole'))
    const ack = dig('ack', 'a1', 1), doc = dig('doc', 'm1', 'hello', 1, 1)
    expect(v.end.entries).toEqual([
      { kind: 'sent', place: 1, act: 'a1', digest: dig('message', 'a1', 'peer-1'), mid: dig('mid', 'a1'), label: 'pair/1', text: dig('text', 'hi') },
      { kind: 'finding', place: 2, ref: dig('message', 'a1', 'peer-1'), act: 'a1', quittance: ack, label: 'pair/1', by: 'inst-L', proof: { key: 'own-1', peer: 'peer-1', of: { back: 'own-1', target: 'peer-1' }, stock: 1, admission: 'adm-1', generation: 1, at: 0 } },
      { kind: 'got', place: 3, digest: doc, mid: 'm1', label: 'pair/1', text: dig('text', 'hello'), original: doc },
      { kind: 'read', place: 4, act: 'a2', lines: [doc], asked: [doc] },
    ])
    expect(v.end.contents).toEqual([dig('text', 'hi'), ack, dig('text', 'hello'), doc])
    expect(v.end.tasks).toEqual([])
    expect(v.end.owed).toEqual([{ digest: doc, to: 'peer-1', given: 2, at: 0 }])
  })
  test('peer: nothing of the refused message stands, the two acknowledgements are facts with their originals, and the send still runs', () => {
    const v = run(the('peer'))
    expect(v.end.entries.map((e) => e.kind)).toEqual(['sent', 'fact', 'fact'])
    expect(v.end.entries.slice(1)).toEqual([
      { kind: 'fact', place: 2, ref: dig('message', 'a1', 'peer-1'), quittance: 'd(ack by G)', label: 'pair/2', by: 'inst-L', proof: { key: 'own-2', peer: 'peer-2', stock: 1, admission: 'adm-1', generation: 1, at: 0 } },
      { kind: 'fact', place: 3, ref: 'd(a send of the sister)', quittance: 'd(ack of the sister\'s)', label: 'pair/1', by: 'inst-L', proof: { key: 'own-1', peer: 'peer-1', stock: 1, admission: 'adm-1', generation: 1, at: 0 } },
    ])
    expect(v.end.done).toEqual([])
    expect(v.end.earned).toEqual([])
    expect(v.end.owed).toEqual([])
    expect(sent(v.end)).toEqual([{ act: 'a1', contact: 'c-F', label: 'pair/1', target: 'peer-1', delivered: false, retry: 'running' }])
  })
  test('not-released and no-ground: what was kept stands with its pickup and its reason, nothing is completed, shown or owed as an acknowledgement', () => {
    for (const [id, whys] of [['not-released', ['not released', 'not released']], ['no-ground', ['no ground', 'the phone\'s']]] as const) {
      const v = run(the(id))
      expect(v.end.held.map((h) => [h.fetch, h.why])).toEqual([['f1', whys[0]], ['f2', whys[1]]])
      expect([v.end.entries, v.end.owed, v.end.done, v.end.seen]).toEqual([[], [], [], []])
    }
  })
  test('blocked: one completion with the first body, no entry, and after the block is lifted still none', () => {
    const v = run(the('blocked'))
    expect(v.end.done).toEqual([{ key: pair('pair/1', 'm1'), body: dig('body', 'hello') }])
    expect(v.end.entries).toEqual([])
    expect(v.end.stock?.rels[0]?.blocked).toBe(false)
    expect(conversation(v.end, 'c-F')).toEqual([])
  })
  test('a block that came and went before the device resumed, with the acknowledgement in between: the stop stays and the finding stands beside it', () => {
    const c = the('stop-block')
    const ack = the('stop').steps[2]!.do
    const r = through([...c.start.map((s) => s.do), c.steps[0]!.do, ack, c.steps[1]!.do])
    expect(r.answers.slice(-3)).toEqual(['applied', 'delivered', 'applied'])
    expect(sent(r.state)).toEqual([{ act: 'a1', contact: 'c-F', label: 'pair/1', target: 'peer-1', delivered: true, retry: 'stopped: blocked' }])
    expect(apply(r.state, { t: 'resume' }).out.handed.filter((h) => h.what === 'message')).toEqual([])
  })
})

describe('the rule: contacts with more than one relationship, and the device\'s own readiness', () => {
  test('two-rels: each send keeps the channel it was made on; the first is delivered, the second runs', () => {
    const v = run(the('two-rels'))
    expect(sent(v.end)).toEqual([
      { act: 'a1', contact: 'c-F', label: 'pair/2', target: 'peer-2', delivered: true, retry: 'ended: delivered' },
      { act: 'a2', contact: 'c-F', label: 'pair/1', target: 'peer-1', delivered: false, retry: 'running' },
    ])
    expect(conversation(v.end, 'c-F').map((l) => l.id)).toEqual(['a1', 'a2'])
  })
  test('earned: readiness stands for the channel it was earned on and for no other; the two sends on it are stopped by the new leading channel', () => {
    const v = run(the('earned'))
    expect(v.end.earned).toEqual(['pair/1'])
    expect(v.end.stock?.rels[0]?.channels.map((c) => [c.label, c.open, c.ready])).toEqual([['pair/1', false, false], ['pair/3', true, false]])
    expect(sent(v.end).map((s) => [s.act, s.label, s.retry])).toEqual([['a1', 'pair/1', 'stopped: the channel has ended'], ['a2', 'pair/1', 'stopped: the channel has ended']])
    // a message taken on the new channel earns it for that channel
    const m = { kind: 'message' as const, digest: 'D3', toKey: 'own-3', fromKey: 'peer-3', mid: 'm3', body: 'new' }
    const r = through([{ t: 'fetch', fetch: 'f9', doc: m }, { t: 'send', act: 'a3', contact: 'c-F', text: 'hu' }], v.end)
    expect(r.answers).toEqual(['taken', 'sent'])
    expect(r.state.earned).toEqual(['pair/1', 'pair/3'])
    expect(sent(r.state).at(-1)).toMatchObject({ act: 'a3', label: 'pair/3', target: 'peer-3' })
  })
  test('union: the one contact has the lines of both relationships, under its id and under its earlier id; the send made to the earlier contact is still to be seen as made to it', () => {
    const c = the('union')
    const mid = through([...c.start, ...c.steps.slice(0, 4)].map((s) => s.do)).state
    const ids = ['a1', 'a2', pair('pair/2', 'm1')]
    expect(conversation(mid, 'c-F').map((l) => l.id)).toEqual(ids)
    expect(conversation(mid, 'c-G').map((l) => l.id)).toEqual(ids)
    expect(sent(mid).map((s) => [s.act, s.contact, s.label, s.retry])).toEqual([['a1', 'c-G', 'pair/2', 'running'], ['a2', 'c-G', 'pair/1', 'running']])
    // once the second relationship is no longer the contact's, the conversation is that of the stock in place;
    // the send is still to be seen, stopped and delivered
    const v = run(c)
    expect(conversation(v.end, 'c-F').map((l) => l.id)).toEqual(['a2'])
    expect(sent(v.end).map((s) => [s.act, s.label, s.delivered, s.retry])).toEqual([['a1', 'pair/2', true, 'stopped: the channel has ended'], ['a2', 'pair/1', false, 'running']])
  })
  test('rel-gone: the message on the key that is gone is kept; the acknowledgement on the send\'s way back is a finding beside the stop', () => {
    const v = run(the('rel-gone'))
    expect(v.end.held.map((h) => [h.fetch, h.why])).toEqual([['f1', 'no ground']])
    expect(sent(v.end).map((s) => [s.act, s.delivered, s.retry])).toEqual([['a1', true, 'stopped: the channel has ended'], ['a2', false, 'running']])
    expect(v.end.entries.at(-1)).toEqual({ kind: 'finding', place: 3, ref: dig('message', 'a1', 'peer-1'), act: 'a1', quittance: dig('ack', 'a1', 1), label: 'pair/1', by: 'inst-L', proof: { key: 'own-1', peer: 'peer-1', of: { back: 'own-1', target: 'peer-1' }, stock: 2, admission: 'adm-1', generation: 1, at: 0 } })
    expect(v.end.sends.map((s) => [s.act, s.back])).toEqual([['a1', 'own-1'], ['a2', 'own-2']])
    // the key of the relationship that is gone is still known, and held
    expect(v.end.keys).toEqual([{ own: 'own-1', peer: 'peer-1', label: 'pair/1', held: true }, { own: 'own-2', peer: 'peer-2', label: 'pair/2', held: true }])
  })
  test('the way back of a send takes only the acknowledgement of its peer: another peer is refused, an acknowledgement for no send of the device is a fact', () => {
    const c = the('rel-gone')
    const st = through([...c.start, ...c.steps.slice(0, 2)].map((s) => s.do)).state
    const ack = (from: string, ref: string) => ({ t: 'fetch' as const, fetch: 'fx', doc: { kind: 'ack' as const, digest: `D-${from}-${ref}`, toKey: 'own-1', fromKey: from, ref } })
    expect(apply(st, ack('peer-2', dig('message', 'a1', 'peer-1'))).out.answer).toBe('refused: not from the peer of this channel')
    const fact = apply(st, ack('peer-1', 'd(some other send)'))
    expect(fact.out.answer).toBe('a fact without a send of this device')
    expect(fact.state.entries.at(-1)).toMatchObject({ kind: 'fact', label: 'pair/1' })
    expect(apply(st, { t: 'fetch', fetch: 'fy', doc: { kind: 'other', digest: 'D-o', toKey: 'own-1', fromKey: 'peer-1' } }).out.answer).toBe('held: no ground')
  })
  test('key-gone: the way back is ended for good, and the send is neither delivered nor handed out', () => {
    const v = run(the('key-gone'))
    expect(v.end.sends.map((s) => [s.act, s.retry])).toEqual([['a1', 'stopped: the channel has ended']])
    expect(v.end.keys.find((k) => k.own === 'own-1')).toEqual({ own: 'own-1', peer: 'peer-1', label: 'pair/1', held: false })
    expect(sent(v.end)[0]).toMatchObject({ delivered: false })
  })
  test('a stock that holds again a key the device knows to be let go is not taken, with the channel ended or open; the first acknowledgement after it stays unopened and no message is taken', () => {
    const c = the('key-gone')
    const before = through([...c.start, ...c.steps.slice(0, 2)].map((s) => s.do)).state          // let go, then the relationship gone; no pickup yet
    const letGo = (c.steps[0]!.do as Extract<Step, { t: 'stock' }>).stock
    for (const open of [false, true]) {
      const back: Stock = JSON.parse(JSON.stringify(letGo)); back.rev = 4; Object.assign(back.rels[0]!.channels[0]!, { keyHeld: true, open })
      const r = apply(before, { t: 'stock', stock: back })
      expect(r.out, `open ${open}`).toEqual({ answer: 'refused: the key own-1 was let go and the stock holds it again', wrote: [], handed: [] })
      expect(r.state.stock?.rev).toBe(3)
      const after = through([{ t: 'restart' }, { t: 'open', as: INSTALL }, c.steps[2]!.do, { t: 'fetch', fetch: 'f2', doc: { kind: 'message', digest: 'D-m', toKey: 'own-1', fromKey: 'peer-1', mid: 'm', body: 'b' } }, { t: 'resume' }], r.state)
      expect(after.answers.slice(2)).toEqual(['unopened: the key was let go', 'unopened: the key was let go', 'resumed'])
      expect(sent(after.state)).toEqual([{ act: 'a1', contact: 'c-F', label: 'pair/1', target: 'peer-1', delivered: false, retry: 'stopped: the channel has ended' }])
      expect(after.state.owed).toEqual([])
    }
  })
  test('an open channel has its key: a stock with an open channel whose key is not held is not whole', () => {
    const c = the('rel-gone')
    const first: Stock = JSON.parse(JSON.stringify((c.start[1]!.do as Extract<Step, { t: 'stock' }>).stock)); first.rels[0]!.channels[0]!.keyHeld = false
    expect(through([c.start[0]!.do, { t: 'stock', stock: first }]).answers.at(-1)).toBe('incomplete: channel pair/1 is open and its key is not held')
  })
  test('the device knows its own keys by itself, with or without a send on them: a key let go is not held again, and an acknowledgement on a key whose relationship is gone is opened', () => {
    const c = the('rel-gone')
    const two = (c.start[1]!.do as Extract<Step, { t: 'stock' }>).stock
    const withFirst = (rev: number, chn: object): Stock => { const s: Stock = JSON.parse(JSON.stringify(two)); s.rev = rev; Object.assign(s.rels[0]!.channels[0]!, chn); return s }
    const only2: Stock = { ...two, rev: 3, contacts: [{ id: 'c-F', aliases: [], rels: ['r-2'] }], rels: [two.rels[1]!] }
    // no send at all: the key is let go, the relationship goes, the key comes back as held
    const r = through([c.start[0]!.do, { t: 'stock', stock: two }, { t: 'stock', stock: withFirst(2, { open: false, keyHeld: false }) }, { t: 'stock', stock: only2 }, { t: 'stock', stock: withFirst(4, { open: false }) }])
    expect(r.answers.slice(2)).toEqual(['applied', 'applied', 'refused: the key own-1 was let go and the stock holds it again'])
    expect(r.state.stock?.rev).toBe(3)
    expect(apply(r.state, { t: 'fetch', fetch: 'f1', doc: { kind: 'ack', digest: 'D-a', toKey: 'own-1', fromKey: 'peer-1', ref: 'd(some send)' } }).out.answer).toBe('unopened: the key was let go')
    // no send at all, the key held, the relationship gone: an acknowledgement of the peer is a fact, a message is kept, another peer is refused
    const held = through([c.start[0]!.do, { t: 'stock', stock: two }, { t: 'stock', stock: { ...only2, rev: 2 } }]).state
    const doc = (kind: 'ack' | 'message', from: string) => (kind === 'ack' ? { kind, digest: `D-${kind}-${from}`, toKey: 'own-1', fromKey: from, ref: 'd(a send of the sister)' } : { kind, digest: `D-${kind}-${from}`, toKey: 'own-1', fromKey: from, mid: 'm', body: 'b' })
    expect(apply(held, { t: 'fetch', fetch: 'f1', doc: doc('ack', 'peer-1') }).out.answer).toBe('a fact without a send of this device')
    expect(apply(held, { t: 'fetch', fetch: 'f1', doc: doc('message', 'peer-1') }).out.answer).toBe('held: no ground')
    expect(apply(held, { t: 'fetch', fetch: 'f1', doc: doc('ack', 'peer-2') }).out.answer).toBe('refused: not from the peer of this channel')
    // a key no stock ever named is no ground
    expect(apply(held, { t: 'fetch', fetch: 'f1', doc: { kind: 'ack', digest: 'D-x', toKey: 'own-7', fromKey: 'peer-7', ref: 'd(x)' } }).out.answer).toBe('held: no ground')
  })
  test('the acknowledgement first and the stock after it, for each thing a stock can do to the send\'s channel: the finding stands, the send ended as delivered and is not stopped', () => {
    const c = the('rel-gone')
    const two = (c.start[1]!.do as Extract<Step, { t: 'stock' }>).stock
    const ack = c.steps[5]!.do
    const after: Record<string, Stock> = {
      'the relationship gone': { ...two, rev: 2, contacts: [{ id: 'c-F', aliases: [], rels: ['r-2'] }], rels: [two.rels[1]!] },
      'the contact gone': { ...two, rev: 2, contacts: [], rels: two.rels.map((r) => ({ ...r, channels: r.channels.map((ch) => ({ ...ch, open: false })) })) },
      blocked: { ...two, rev: 2, rels: two.rels.map((r) => ({ ...r, blocked: true })) },
      'the channel ended and the key let go': { ...two, rev: 2, rels: [{ ...two.rels[0]!, channels: [{ ...two.rels[0]!.channels[0]!, open: false, keyHeld: false }] }, two.rels[1]!] },
    }
    for (const [name, stock] of Object.entries(after)) {
      const r = through([...c.start.map((s) => s.do), ack, { t: 'stock', stock }, { t: 'restart' }, { t: 'open', as: INSTALL }, { t: 'resume' }])
      expect(r.answers.slice(3, 5), name).toEqual(['delivered', 'applied'])
      expect(sent(r.state), name).toEqual([{ act: 'a1', contact: 'c-F', label: 'pair/1', target: 'peer-1', delivered: true, retry: 'ended: delivered' }])
      expect(r.state.entries.filter((e) => e.kind === 'finding'), name).toHaveLength(1)
    }
  })
  test('two sends on one way back: each acknowledgement is the finding of its own send, in either order, and a second acknowledgement of one send in a new document is a second finding of the same send', () => {
    const c = the('two-sends')
    const base = through(c.start.slice(0, 4).map((s) => s.do)).state                // a1 and a2 running on pair/1
    const ack = (act: string, digest = `D-ack-${act}`): Step => ({ t: 'fetch', fetch: `f-${digest}`, doc: { kind: 'ack', digest, toKey: 'own-1', fromKey: 'peer-1', ref: dig('message', act, 'peer-1') } })
    for (const order of [['a1', 'a2'], ['a2', 'a1']]) {
      const r = through(order.map((a) => ack(a)), base)
      expect(r.answers).toEqual(['delivered', 'delivered'])
      expect(r.state.entries.filter((e) => e.kind === 'finding').map((e) => (e.kind === 'finding' ? e.act : ''))).toEqual(order)
      expect(sent(r.state).map((s) => [s.act, s.delivered, s.retry])).toEqual([['a1', true, 'ended: delivered'], ['a2', true, 'ended: delivered']])
    }
    const one = through([ack('a1'), ack('a1', 'D-ack-a1-again')], base)
    expect(one.answers).toEqual(['delivered', 'delivered'])
    expect(sent(one.state).map((s) => [s.act, s.delivered, s.retry])).toEqual([['a1', true, 'ended: delivered'], ['a2', false, 'running']])
  })
  test('again: the send made again is marked, in the conversation and among the sends; the first is stopped and delivered, the second stopped because the first was delivered', () => {
    const v = run(the('again'))
    expect(sent(v.end)).toEqual([
      { act: 'a1', contact: 'c-F', label: 'pair/1', target: 'peer-1', delivered: true, retry: 'stopped: the channel has ended' },
      { act: 'a2', contact: 'c-F', label: 'pair/2', target: 'peer-2', delivered: false, retry: 'stopped: another try was delivered', again: 'a1' },
    ])
    expect(conversation(v.end, 'c-F').map((l) => [l.id, l.again])).toEqual([['a1', undefined], ['a2', 'a1']])
    expect(v.end.sends.map((s) => s.act)).toEqual(['a1', 'a2'])
  })
  test('a send made again when its contact is blocked or its channel is not ready is refused for that, and a send that was stopped by a block is made again once the block is lifted', () => {
    const c = the('stop-block')
    const st = through([...c.start, c.steps[0]!].map((s) => s.do)).state            // a1 stopped: blocked, the block in place
    expect(apply(st, { t: 'send', act: 'a2', contact: 'c-F', text: 'hi', again: 'a1' }).out.answer).toBe('refused: blocked')
    const lifted = through([c.steps[1]!.do, { t: 'send', act: 'a2', contact: 'c-F', text: 'hi', again: 'a1' }], st)
    expect(lifted.answers.at(-1)).toBe('sent')
    expect(sent(lifted.state).map((s) => [s.act, s.retry, s.again])).toEqual([['a1', 'stopped: blocked', undefined], ['a2', 'running', 'a1']])
  })
  test('made again means the same text to the same contact: another contact or another text is refused, an earlier id of the contact after a union is the contact', () => {
    const chn = (n: number, open = true) => ({ label: `pair/${n}`, ownKey: `own-${n}`, peerKey: `peer-${n}`, open, released: true, ready: true, keyHeld: true })
    const stockOf = (rev: number, firstOpen: boolean, contacts: Stock['contacts']): Stock => ({ admission: 'adm-1', generation: 1, rev, contacts, rels: [{ id: 'r-F', blocked: false, channels: [chn(1, firstOpen), chn(3)] }, { id: 'r-B', blocked: false, channels: [chn(2)] }] })
    const apart = [{ id: 'c-F', aliases: [], rels: ['r-F'] }, { id: 'c-B', aliases: [], rels: ['r-B'] }]
    const st = through([{ t: 'open', as: INSTALL }, { t: 'stock', stock: stockOf(1, true, apart) }, { t: 'send', act: 'a1', contact: 'c-F', text: 'hi' }, { t: 'stock', stock: stockOf(2, false, apart) }, { t: 'restart' }, { t: 'open', as: INSTALL }]).state
    expect(sent(st)[0]).toMatchObject({ act: 'a1', retry: 'stopped: the channel has ended' })
    const again = (contact: string, text: string, from: State = st) => apply(from, { t: 'send', act: 'a2', contact, text, again: 'a1' })
    expect(again('c-B', 'hi').out.answer).toBe('refused: not the contact of the send to make again')
    expect(again('c-F', 'other').out.answer).toBe('refused: not the text of the send to make again')
    expect(again('c-B', 'other').out.answer).toBe('refused: not the contact of the send to make again')
    expect(again('c-F', 'hi').out).toMatchObject({ answer: 'sent', handed: [{ what: 'message', to: 'peer-3' }] })
    // another text to the contact is an ordinary send of its own
    expect(apply(st, { t: 'send', act: 'a2', contact: 'c-F', text: 'other' }).out.answer).toBe('sent')
    // after a union the earlier id is the contact; with the contact gone there is no one to send it to again
    const united = through([{ t: 'stock', stock: stockOf(3, false, [{ id: 'c-B', aliases: ['c-F'], rels: ['r-B', 'r-F'] }]) }], st).state
    expect(again('c-B', 'hi', united).out.answer).toBe('sent')
    expect(again('c-F', 'hi', united).out.answer).toBe('sent')
    const gone = through([{ t: 'stock', stock: { ...stockOf(3, false, [apart[1]!]), rels: [{ id: 'r-F', blocked: false, channels: [chn(1, false), { ...chn(3), open: false }] }, { id: 'r-B', blocked: false, channels: [chn(2)] }] } }], st).state
    expect(again('c-B', 'hi', gone).out.answer).toBe('refused: not the contact of the send to make again')
  })
  test('one try at a time for what was sent first, and a finding for any of the tries ends them all', () => {
    const c = the('again')
    const base = through([...c.start, ...c.steps.slice(0, 3)].map((s) => s.do)).state          // a1 stopped, a2 made again for it and running
    expect(apply(base, { t: 'send', act: 'a3', contact: 'c-F', text: 'hi', again: 'a1' }).out.answer).toBe('refused: it is still running')
    expect(apply(base, { t: 'send', act: 'a3', contact: 'c-F', text: 'hi', again: 'a2' }).out.answer).toBe('refused: it is still running')
    // the second try is stopped too: it may be made again, for either of the two, and that is one more try of the same first send
    const stock3: Stock = JSON.parse(JSON.stringify((c.steps[1]!.do as Extract<Step, { t: 'stock' }>).stock)); stock3.rev = 3; stock3.rels[0]!.channels[1]!.open = false; stock3.rels[0]!.channels.push({ label: 'pair/3', ownKey: 'own-3', peerKey: 'peer-3', open: true, released: true, ready: true, keyHeld: true })
    const twice = through([{ t: 'stock', stock: stock3 }, { t: 'send', act: 'a3', contact: 'c-F', text: 'hi', again: 'a2' }], base)
    expect(twice.answers).toEqual(['applied', 'sent'])
    expect(sent(twice.state).map((x) => [x.act, x.retry, x.again])).toEqual([['a1', 'stopped: the channel has ended', undefined], ['a2', 'stopped: the channel has ended', 'a1'], ['a3', 'running', 'a2']])
    // the acknowledgement of the first try comes late: no further try, for any of them
    const late = through([c.steps[3]!.do, { t: 'stock', stock: { ...stock3, rev: 4, rels: [{ ...stock3.rels[0]!, channels: stock3.rels[0]!.channels.map((ch) => ({ ...ch, open: false })).concat([{ label: 'pair/4', ownKey: 'own-4', peerKey: 'peer-4', open: true, released: true, ready: true, keyHeld: true }]) }] } }], twice.state)
    expect(late.answers).toEqual(['delivered', 'applied'])
    for (const of_ of ['a1', 'a2', 'a3']) expect(apply(late.state, { t: 'send', act: 'a4', contact: 'c-F', text: 'hi', again: of_ }).out.answer, of_).toBe('refused: it was delivered')
  })
  test('a try that still runs when another try is delivered is stopped with that reason, in the write of the finding, and is not handed out again; delivered is the one that was acknowledged', () => {
    const c = the('again')
    const base = through([...c.start, ...c.steps.slice(0, 3)].map((s) => s.do)).state          // a1 stopped, a2 made again for it and running
    const r = apply(base, c.steps[3]!.do)                                                       // the late acknowledgement of a1
    expect(r.out.wrote).toContain('send a2 stopped: another try was delivered')
    expect(sent(r.state).map((x) => [x.act, x.delivered, x.retry])).toEqual([['a1', true, 'stopped: the channel has ended'], ['a2', false, 'stopped: another try was delivered']])
    expect(apply(r.state, { t: 'resume' }).out.handed.filter((h) => h.what === 'message')).toEqual([])
    // a send of its own, not made again for anything, runs on
    const plain = through([{ t: 'send', act: 'b1', contact: 'c-F', text: 'other' }, c.steps[3]!.do], base)
    expect(sent(plain.state).find((x) => x.act === 'b1')).toMatchObject({ retry: 'running' })
  })
  test('the phone\'s work has no acknowledgement that ends it: a channel whose keys read like its place-holders gives no finding', () => {
    const main = the('main')
    const odd: Stock = { admission: 'adm-1', generation: 1, rev: 2, contacts: [{ id: 'c-X', aliases: [], rels: ['r-X'] }], rels: [{ id: 'r-X', blocked: false, channels: [{ label: 'odd', ownKey: '', peerKey: 'the-peer', open: true, released: true, ready: true, keyHeld: true }] }] }
    const r = through([...main.start.map((s) => s.do), main.steps[0]!.do, { t: 'stock', stock: odd }, { t: 'fetch', fetch: 'f1', doc: { kind: 'ack', digest: 'D-a', toKey: '', fromKey: 'the-peer', ref: dig('work', 'trust') } }])
    expect(r.answers.at(-1)).toBe('a fact without a send of this device')
    expect(r.state.sends.map((x) => [x.kind, x.retry])).toEqual([['work', 'running']])
  })
  test('the record: a stock in place that is not the stock that was taken, and a stock in place that holds a key again that was let go, are changes no row names', () => {
    const c = the('key-gone')
    const lines = record(c).lines
    expect(lines.every((l) => !l.rows.some((x) => x.startsWith('GONE')))).toBe(true)
    const before = through([...c.start, c.steps[0]!].map((s) => s.do)).state               // own-1 let go
    const forced: State = JSON.parse(JSON.stringify(before)); forced.stock!.rev = 3; forced.stock!.rels[0]!.channels[0]!.keyHeld = true
    expect(rows(before, forced)).toContain('GONE or wrong: the stock in place holds the key own-1 that was let go')
  })
  test('the acknowledgement of an own send is held to the send, not to the peer its key has today: the key under another label and peer, then no channel at all; no message of the earlier peer is taken for that', () => {
    const c = the('rel-gone')
    const two = (c.start[1]!.do as Extract<Step, { t: 'stock' }>).stock
    const moved: Stock = JSON.parse(JSON.stringify(two)); moved.rev = 2; Object.assign(moved.rels[0]!.channels[0]!, { label: 'pair/7', peerKey: 'peer-7' })
    const none: Stock = { ...two, rev: 3, contacts: [{ id: 'c-F', aliases: [], rels: ['r-2'] }], rels: [two.rels[1]!] }
    const ack = c.steps[5]!.do as Extract<Step, { t: 'fetch' }>
    const down: Step[] = [{ t: 'restart' }, { t: 'open', as: INSTALL }]
    for (const stocks of [[moved], [moved, none]]) {
      const st = through([...c.start.map((s) => s.do), ...stocks.map((stock) => ({ t: 'stock' as const, stock })), ...down]).state
      const r = apply(st, ack)
      expect(r.out.answer, `${stocks.length} stock(s)`).toBe('delivered')
      expect(r.state.entries.at(-1)).toMatchObject({ kind: 'finding', act: 'a1', label: 'pair/1', ref: dig('message', 'a1', 'peer-1') })
      expect(sent(r.state)[0]).toMatchObject({ act: 'a1', delivered: true, retry: 'stopped: the channel has ended' })
      // the earlier peer is still shut out for everything else, and the new peer's acknowledgement of a1 is no finding
      // a message of the earlier peer: refused where the stock names the channel with another peer; kept where no stock in place names it
      expect(apply(st, { t: 'fetch', fetch: 'fm', doc: { kind: 'message', digest: 'D-m', toKey: 'own-1', fromKey: 'peer-1', mid: 'm', body: 'b' } }).out.answer).toBe(stocks.length === 1 ? 'refused: not from the peer of this channel' : 'held: no ground')
      expect(apply(st, { t: 'fetch', fetch: 'fo', doc: { kind: 'ack', digest: 'D-o', toKey: 'own-1', fromKey: 'peer-1', ref: 'd(not a send of mine)' } }).out.answer).toBe('refused: not from the peer of this channel')
      expect(apply(st, { t: 'fetch', fetch: 'fn', doc: { ...ack.doc, digest: 'D-n', fromKey: 'peer-7' } }).out.answer).toBe('a fact without a send of this device')
    }
  })
  test('a message on a key the device knows and no stock in place names is kept, whoever it is from: a later stock that names the key with that peer takes it; nothing is lost', () => {
    const chn = (label: string, peer: string) => ({ label, ownKey: 'own-1', peerKey: peer, open: true, released: true, ready: true, keyHeld: true })
    const stockOf = (rev: number, ch?: ReturnType<typeof chn>): Stock => ({ admission: 'adm-1', generation: 1, rev, contacts: ch ? [{ id: 'c-F', aliases: [], rels: ['r-F'] }] : [], rels: ch ? [{ id: 'r-F', blocked: false, channels: [ch] }] : [] })
    const doc = { kind: 'message' as const, digest: 'D-m', toKey: 'own-1', fromKey: 'peer-7', mid: 'm', body: 'b' }
    const r = through([{ t: 'open', as: INSTALL }, { t: 'stock', stock: stockOf(1, chn('pair/1', 'peer-1')) }, { t: 'stock', stock: stockOf(2) }, { t: 'fetch', fetch: 'f1', doc }, { t: 'stock', stock: stockOf(3, chn('pair/7', 'peer-7')) }, { t: 'fetch', fetch: 'f2', doc }])
    expect(r.answers.slice(3)).toEqual(['held: no ground', 'applied', 'duplicate of: taken'])
    expect(r.state.entries).toEqual([{ kind: 'got', place: 1, digest: 'D-m', mid: 'm', label: 'pair/7', text: dig('text', 'b'), original: 'D-m' }])
    expect(r.state.held).toEqual([])
    // and where the later stock gives the key back to the first peer, the kept message is refused then, by that stock
    const back = through([{ t: 'open', as: INSTALL }, { t: 'stock', stock: stockOf(1, chn('pair/1', 'peer-1')) }, { t: 'stock', stock: stockOf(2) }, { t: 'fetch', fetch: 'f1', doc }, { t: 'stock', stock: stockOf(3, chn('pair/1', 'peer-1')) }])
    expect(back.state.seen).toEqual([{ digest: 'D-m', outcome: 'refused: not from the peer of this channel' }])
  })
  test('the verdict follows the tries of one first send by itself: after the finding stopped the second try, a stock that blocks the contact asks for no second stop; a send of the same text that was not made again runs on and is stopped by the block', () => {
    const c = the('again')
    const blocked: Stock = JSON.parse(JSON.stringify((c.steps[1]!.do as Extract<Step, { t: 'stock' }>).stock)); blocked.rev = 3; blocked.rels[0]!.blocked = true
    const more: Case = { ...c, steps: [...c.steps, { do: { t: 'stock', stock: blocked }, see: { answer: 'applied', wrote: ['stock 3'], handed: [] } }] }
    expect(run(more).faults).toEqual([])
    // with a send of its own of the same text made before the finding
    const own: Case = { ...c, steps: [...c.steps.slice(0, 3), { do: { t: 'send', act: 'b1', contact: 'c-F', text: 'hi' }, see: { answer: 'sent', wrote: ['send b1', 'entry 3 sent', 'debt to the sister from 1'], handed: [{ what: 'message', doc: dig('message', 'b1', 'peer-2'), to: 'peer-2' }] } }, { do: { t: 'stock', stock: blocked }, see: { answer: 'applied', wrote: [], handed: [] } }], needs: { running: c.needs.running!, anew: c.needs.anew! } }
    const lines = record(own).lines
    expect(lines.at(-1)!.stops).toEqual([{ act: 'a2', why: 'blocked' }, { act: 'b1', why: 'blocked' }])
    expect(judge(bent(own, lines), agree(lines))).toEqual([])
    // the finding that stops the second try must show the stop; and it may stop no send that is not a try of the same first send
    const again = record(c).lines
    const i = again.findIndex((l) => l.part === 'step' && l.step === 3)
    const row = 'send a2 stopped: another try was delivered'
    const without = again.map((l, k) => (k === i ? { ...l, saw: { ...l.saw, wrote: l.saw.wrote.filter((x) => x !== row) }, rows: l.rows.filter((x) => x !== row), stops: [] } : l))
    expect(judge(bent(c, without), agree(without)).map((f) => f.what)).toContain('the finding ends the try a2 and the durable state does not show the stop')
    const extra = again.map((l, k) => (k === i ? { ...l, stops: [...l.stops, { act: 'zz', why: 'another try was delivered' }] } : l))
    expect(judge(c, extra).map((f) => f.what)).toContain('the durable state shows a stop the finding gives no reason for: send zz stopped: another try was delivered')
  })
  test('the record works the register of own keys out by itself: a register left empty, left as it was, with a key twice, or with a key still held that the stock let go, is a change no row names', () => {
    const c = the('key-gone')
    const before = through(c.start.slice(0, 1).map((s) => s.do)).state
    const first = apply(before, c.start[1]!.do).state
    expect(rows(before, first)).toEqual(['stock 1'])
    const wrong = 'GONE or wrong: the register of own keys'
    expect(rows(before, { ...first, keys: [] })).toEqual(['stock 1', wrong])
    expect(rows(before, { ...first, keys: [...first.keys, first.keys[0]!] })).toEqual(['stock 1', wrong])
    const sentState = apply(first, c.start[2]!.do).state
    const letGo = apply(sentState, c.steps[0]!.do).state
    expect(rows(sentState, letGo)).toEqual(['stock 2', 'key own-1 let go', 'send a1 stopped: the channel has ended'].sort((x, y) => rows(sentState, letGo).indexOf(x) - rows(sentState, letGo).indexOf(y)))
    expect(rows(sentState, { ...letGo, keys: sentState.keys })).toContain(wrong)
    // and without a stock the register does not move
    const resumed = apply(letGo, { t: 'resume' }).state
    expect(rows(letGo, { ...resumed, keys: [] })).toContain(wrong)
    expect(rows(letGo, resumed)).not.toContain(wrong)
  })
  test('the role once more at the hand-over: the phone\'s work standing in a following device\'s store is not handed out and gets no attempt', () => {
    const c = the('role')
    const withWork = apply(through(c.start.map((s) => s.do)).state, { t: 'act', name: 'trust' }, { ...ALL, role: false }).state
    expect(withWork.sends.map((s) => [s.kind, s.attempts])).toEqual([['work', 1]])
    expect(apply(withWork, { t: 'resume' }).out).toEqual({ answer: 'resumed', wrote: [], handed: [] })
    expect(apply(withWork, { t: 'resume' }, { ...ALL, role: false }).out.handed).toEqual([{ what: 'work', doc: dig('work', 'trust'), to: 'the-peer' }])
  })
  test('within a stock a label, an own key and a peer key each stand for one channel', () => {
    const c = the('two-rels')
    const st = through([c.start[0]!.do]).state
    const base = (c.start[1]!.do as Extract<Step, { t: 'stock' }>).stock
    for (const [k, what] of [['label', 'label pair/1'], ['ownKey', 'ownKey own-1'], ['peerKey', 'peerKey peer-1']] as const) {
      const s: Stock = JSON.parse(JSON.stringify(base)); (s.rels[1]!.channels[0] as any)[k] = (s.rels[0]!.channels[0] as any)[k]
      expect(apply(st, { t: 'stock', stock: s }).out.answer).toBe(`incomplete: ${what} stands for two channels`)
    }
  })
  test('a relationship with an open channel that belongs to no contact is not a whole stock', () => {
    const c = the('rel-gone')
    const st = through(c.start.map((s) => s.do)).state
    const two = (c.start[1]!.do as Extract<Step, { t: 'stock' }>).stock
    const orphan: Stock = { ...two, rev: 2, contacts: [{ id: 'c-F', aliases: [], rels: ['r-2'] }] }
    expect(apply(st, { t: 'stock', stock: orphan }).out).toEqual({ answer: 'incomplete: relationship r-1 has an open channel and belongs to no contact', wrote: [], handed: [] })
    // with its channel ended it may stand without a contact (the contact that is gone, as in "stop-gone")
    const ended: Stock = JSON.parse(JSON.stringify(orphan)); ended.rels[0]!.channels[0]!.open = false
    expect(apply(st, { t: 'stock', stock: ended }).out.wrote).toEqual(['stock 2', 'send a1 stopped: the channel has ended'])
  })
  test('the choice among two relationships: the first blocked by itself, the first not released, the first ready only by what the device earned', () => {
    const c = the('two-rels')
    const base = (c.start[1]!.do as Extract<Step, { t: 'stock' }>).stock
    const withFirst = (rev: number, rel: object, chn: object): Stock => { const s: Stock = JSON.parse(JSON.stringify(base)); s.rev = rev; Object.assign(s.rels[0]!, rel); Object.assign(s.rels[0]!.channels[0]!, chn); return s }
    const to = (s: Stock, before: Step[] = []): string => { const r = through([c.start[0]!.do, ...before, { t: 'stock', stock: s }, { t: 'send', act: 'a1', contact: 'c-F', text: 'hi' }]); return `${r.answers.at(-1)} → ${r.state.sends[0]?.target}` }
    expect(to(withFirst(1, {}, { ready: true }))).toBe('sent → peer-1')
    expect(to(withFirst(1, { blocked: true }, { ready: true }))).toBe('sent → peer-2')
    expect(to(withFirst(1, {}, { ready: true, released: false }))).toBe('sent → peer-2')
    // earned on the first while the stock called it ready; a later stock calls it not ready: the device's own proof holds
    const m = { kind: 'message' as const, digest: 'D1', toKey: 'own-1', fromKey: 'peer-1', mid: 'm', body: 'b' }
    expect(to(withFirst(2, {}, { ready: false }), [{ t: 'stock', stock: withFirst(1, {}, { ready: true }) }, { t: 'fetch', fetch: 'f1', doc: m }, { t: 'restart' }, { t: 'open', as: INSTALL }])).toBe('sent → peer-1')
    expect(to(withFirst(2, {}, { ready: false }), [{ t: 'stock', stock: withFirst(1, {}, { ready: true }) }])).toBe('sent → peer-2')
  })
  test('a new leading channel that is ready and not released carries no send', () => {
    const c = the('earned')
    const s: Stock = JSON.parse(JSON.stringify((c.steps[5]!.do as Extract<Step, { t: 'stock' }>).stock)); Object.assign(s.rels[0]!.channels[1]!, { ready: true, released: false })
    const r = through([...c.start, ...c.steps.slice(0, 5)].map((x) => x.do).concat([{ t: 'stock', stock: s }, { t: 'send', act: 'a3', contact: 'c-F', text: 'hu' }]))
    expect(r.answers.slice(-2)).toEqual(['applied', 'refused: not-released'])
  })
  test('a following device that has a send whose act is named like the phone\'s work still refuses the act for the role', () => {
    const c = the('role')
    const r = through([...c.start.map((s) => s.do), { t: 'send', act: 'phone-work trust', contact: 'c-F', text: 'hi' }, { t: 'act', name: 'trust' }])
    expect(r.answers.slice(-2)).toEqual(['sent', 'following-device'])
  })
  test('no-stock: the first stock takes the kept message: one line, one acknowledgement owed, nothing kept', () => {
    const c = the('no-stock')
    const before = through([...c.start, ...c.steps.slice(0, 4)].map((s) => s.do)).state
    expect(before.held.map((h) => [h.fetch, h.why])).toEqual([['f1', 'no ground']])
    const v = run(c)
    expect(v.end.held).toEqual([])
    expect(v.end.entries.map((e) => e.kind)).toEqual(['got'])
    expect(v.end.owed).toHaveLength(1)
    expect(v.end.seen).toEqual([{ digest: dig('doc', 'm1', 'hello', 1, 1), outcome: 'taken' }])
  })
  test('main: the work stands once, and the halt for the wrong role closes the holder', () => {
    const v = run(the('main'))
    expect(v.end.sends.map((s) => [s.kind, s.act, s.attempts])).toEqual([['work', 'phone-work trust', 2]])
    expect([v.end.open, v.end.halted, v.end.install?.role]).toEqual([false, 'another role', 'main'])
  })
})

describe('the rule: what a stock decides for what is kept', () => {
  const m1 = (the('scan').start[2]!.do as Extract<Step, { t: 'fetch' }>).doc as Extract<Doc, { kind: 'message' }>
  const notReleased = (the('scan').start[1]!.do as Extract<Step, { t: 'stock' }>).stock
  const released = (the('scan').steps[0]!.do as Extract<Step, { t: 'stock' }>).stock
  const made = the('scan').start[0]!.do
  const kept = (fetches: string[] = ['f1']): State => through([made, { t: 'stock', stock: notReleased }, ...fetches.map((f) => ({ t: 'fetch' as const, fetch: f, doc: m1 }))]).state
  const withChannel = (rev: number, rel: object, chn: object, base: Stock = released): Stock => { const s: Stock = JSON.parse(JSON.stringify(base)); s.rev = rev; Object.assign(s.rels[0]!, rel); Object.assign(s.rels[0]!.channels[0]!, chn); return s }
  const none = (rev: number): Stock => ({ ...released, rev, contacts: [], rels: [] })
  const down: Step[] = [{ t: 'restart' }, { t: 'open', as: INSTALL }]

  test('scan: one line, the original and its text as contents, nothing kept, and the line is unread', () => {
    const v = run(the('scan'))
    expect(v.end.entries).toEqual([{ kind: 'got', place: 1, digest: m1.digest, mid: 'm1', label: 'pair/1', text: dig('text', 'hello'), original: m1.digest }])
    expect(v.end.held).toEqual([])
    expect(v.end.owed.map((o) => o.digest)).toEqual([m1.digest, 'd(m1 again)'])
    expect(conversation(v.end, 'c-F')).toEqual([{ way: 'in', id: pair('pair/1', 'm1'), text: dig('text', 'hello'), read: false }])
  })
  test('scan-refused: nothing shown, nothing owed, nothing kept, and the refusal is the document\'s outcome', () => {
    const v = run(the('scan-refused'))
    expect([v.end.entries, v.end.owed, v.end.held, v.end.done]).toEqual([[], [], [], []])
    expect(v.end.seen).toEqual([{ digest: m1.digest, outcome: 'refused: the channel has ended' }])
  })
  test('kept-stays: the phone\'s original is still kept at the end, the other became a line on its channel', () => {
    const v = run(the('kept-stays'))
    expect(v.end.held.map((h) => [h.fetch, h.why])).toEqual([['f2', 'the phone\'s']])
    expect(v.end.phones).toEqual(['d(star)'])
    expect(v.end.entries.map((e) => [e.kind, e.kind === 'got' ? e.label : ''])).toEqual([['got', 'pair/9']])
  })
  test('a resume decides nothing for what is kept, and a stock hands nothing out', () => {
    const r = apply(kept(), { t: 'resume' })
    expect(r.out).toEqual({ answer: 'resumed', wrote: ['task release f1 given out 2'], handed: [{ what: 'release', doc: m1.digest, to: 'f1' }] })
    expect(r.state.held).toHaveLength(1)
    expect(apply(kept(), { t: 'stock', stock: released }).out.handed).toEqual([])
  })
  test('two pickups of one document, both kept: the stock takes the first and settles the second by that; one line, one acknowledgement owed, two releases', () => {
    const r = apply(kept(['f1', 'f2']), { t: 'stock', stock: released })
    expect(r.out.wrote.filter((x) => x.startsWith('held ') || x.startsWith('debt to the phone ended'))).toEqual([`held f1 ${m1.digest} done`, `debt to the phone ended: f1 ${m1.digest}`, `held f2 ${m1.digest} done`, `debt to the phone ended: f2 ${m1.digest}`])
    expect(r.state.held).toEqual([])
    expect(r.state.entries.map((e) => e.kind)).toEqual(['got'])
    expect(r.state.owed).toEqual([{ digest: m1.digest, to: 'peer-1', given: 0, at: 0 }])
    expect(apply(r.state, { t: 'resume' }).out.handed.map((h) => h.what)).toEqual(['ack', 'release', 'release'])
  })
  test('a block in effect when the channel is released: completed and acknowledged, never a line; whatever comes after, the acknowledgement is owed and goes out', () => {
    const under = apply(kept(), { t: 'stock', stock: withChannel(2, { blocked: true }, {}) })
    expect(under.out.wrote).toEqual(['stock 2', `done ${pair('pair/1', 'm1')}`, `ack owed for ${m1.digest}`, `outcome of ${m1.digest}`, `held f1 ${m1.digest} done`, `debt to the phone ended: f1 ${m1.digest}`])
    expect(under.state.seen).toEqual([{ digest: m1.digest, outcome: 'taken, not shown: blocked' }])
    const again = { t: 'fetch' as const, fetch: 'f5', doc: { ...m1, digest: 'D-new-envelope' } }
    const after: Record<string, Step[]> = {
      'the block is lifted': [{ t: 'stock', stock: withChannel(3, {}, {}) }],
      'the channel ends, the key held': [{ t: 'stock', stock: withChannel(3, { blocked: true }, { open: false }) }],
      'the key is let go': [{ t: 'stock', stock: withChannel(3, { blocked: true }, { open: false, keyHeld: false }) }],
      'the relationship is gone': [{ t: 'stock', stock: none(3) }],
      'the block is lifted and the message comes again': [{ t: 'stock', stock: withChannel(3, {}, {}) }, again],
    }
    for (const [name, steps] of Object.entries(after)) {
      const r = through([...steps, ...down, { t: 'resume' }], under.state)
      expect(r.state.entries, name).toEqual([])
      expect(conversation(r.state, 'c-F'), name).toEqual([])
      expect(r.state.seen.filter((x) => x.digest === m1.digest), name).toEqual([{ digest: m1.digest, outcome: 'taken, not shown: blocked' }])
      expect(apply(r.state, { t: 'resume' }).out.handed.filter((h) => h.what === 'ack' && h.doc === m1.digest), name).toEqual([{ what: 'ack', doc: m1.digest, to: 'peer-1' }])
    }
    // a block while the channel is not yet released decides nothing: released and unblocked later, the message is a line
    const later = through([{ t: 'stock', stock: withChannel(2, { blocked: true }, {}, notReleased) }, { t: 'stock', stock: withChannel(3, {}, {}) }], kept())
    expect(later.state.entries.map((e) => e.kind)).toEqual(['got'])
  })
  test('one outcome for a document, for every pickup of it: refused when the channel ended, it is not "unopened" for a second pickup after the key was let go', () => {
    const r = through([{ t: 'stock', stock: withChannel(2, {}, { released: false, open: false }, notReleased) }, { t: 'stock', stock: withChannel(3, {}, { released: false, open: false, keyHeld: false }, notReleased) }, { t: 'fetch', fetch: 'f2', doc: m1 }, ...down, { t: 'resume' }], kept())
    expect(r.answers[2]).toBe('duplicate of: refused: the channel has ended')
    expect(r.state.seen).toEqual([{ digest: m1.digest, outcome: 'refused: the channel has ended' }])
    expect(r.state.held).toEqual([])
  })
  test('what a stock decided holds when a later stock leaves the relationship out, across a restart: the key let go, the channel ended, another peer', () => {
    const variant = (over: object): string[] => {
      const r = through([{ t: 'stock', stock: withChannel(2, {}, { released: false, ...over }, notReleased) }, { t: 'stock', stock: none(3) }, ...down, { t: 'resume' }], kept())
      expect([r.state.held, r.state.entries, r.state.owed]).toEqual([[], [], []])
      return r.state.seen.map((x) => x.outcome)
    }
    expect(variant({ open: false, keyHeld: false })).toEqual(['unopened: the key was let go'])
    expect(variant({ open: false })).toEqual(['refused: the channel has ended'])
    expect(variant({ peerKey: 'peer-7' })).toEqual(['refused: not from the peer of this channel'])
    // and absence alone proves nothing: it stays kept, now for want of ground
    const gone = apply(kept(), { t: 'stock', stock: none(2) })
    expect(gone.out.wrote).toEqual(['stock 2', `held f1 ${m1.digest}: no ground`])
    expect(gone.state.held.map((h) => h.why)).toEqual(['no ground'])
  })
  test('the phone\'s work is the phone\'s from the first stock that lets the device see it, for every pickup and for good', () => {
    const other = { kind: 'other' as const, digest: 'D-phone', toKey: 'own-1', fromKey: 'peer-1' }
    const fetch = (f: string): Step => ({ t: 'fetch', fetch: f, doc: other })
    const gone = withChannel(3, {}, { open: false, keyHeld: false })
    // kept before any stock (no ground), its release answered; a stock with the key; then the key let go
    const early = through([made, fetch('f1'), { t: 'released', fetch: 'f1', digest: 'D-phone', answer: 'released' }, { t: 'stock', stock: released }])
    expect(early.state.held.map((h) => [h.fetch, h.why])).toEqual([['f1', 'the phone\'s']])
    expect(early.state.phones).toEqual(['D-phone'])
    const late = through([{ t: 'stock', stock: gone }, ...down, { t: 'resume' }, fetch('f2'), { t: 'stock', stock: none(4) }, { t: 'resume' }], early.state)
    expect(late.answers[4]).toBe('held: the phone\'s')
    expect(late.state.held.map((h) => [h.fetch, h.why])).toEqual([['f1', 'the phone\'s'], ['f2', 'the phone\'s']])
    expect([late.state.seen, late.state.entries]).toEqual([[], []])
    // seen on a known channel at the pickup: the same through the channel ended, the key let go, the relationship gone
    for (const stocks of [[gone], [gone, none(4)], [none(3)]]) {
      const r = through([made, { t: 'stock', stock: released }, fetch('f1'), { t: 'released', fetch: 'f1', digest: 'D-phone', answer: 'released' }, ...stocks.map((stock) => ({ t: 'stock' as const, stock })), ...down, { t: 'resume' }, { t: 'resume' }])
      expect(r.state.held).toEqual([{ fetch: 'f1', doc: other, why: 'the phone\'s' }])
      expect([r.state.seen, r.state.tasks, r.state.entries]).toEqual([[], [], []])
    }
  })
  test('after the kept message was taken, the same message id with another body is refused', () => {
    const r = through([{ t: 'stock', stock: released }, { t: 'fetch', fetch: 'f3', doc: { ...m1, digest: 'D-other', body: 'another' } }], kept())
    expect(r.answers.at(-1)).toBe('refused: the same message id with another body')
  })
  test('the mark of reading is for the lines it names: a line that comes in later, and a line taken from what was kept after another line was marked, are unread', () => {
    const late = through([{ t: 'fetch', fetch: 'f9', doc: { kind: 'message', digest: 'D-late', toKey: 'own-1', fromKey: 'peer-1', mid: 'm-late', body: 'later' } }], run(the('whole')).end).state
    expect(conversation(late, 'c-F').filter((l) => l.way === 'in').map((l) => [l.id, l.read])).toEqual([[pair('pair/1', 'm1'), true], [pair('pair/1', 'm-late'), false]])
    // kept on a second channel that is not released, while a line on the first is marked; then released
    const two = (rev: number, rel2: boolean): Stock => ({ admission: 'adm-1', generation: 1, rev, contacts: [{ id: 'c-F', aliases: [], rels: ['r-1', 'r-2'] }], rels: [1, 2].map((n) => ({ id: `r-${n}`, blocked: false, channels: [{ label: `pair/${n}`, ownKey: `own-${n}`, peerKey: `peer-${n}`, open: true, released: n === 1 || rel2, ready: true, keyHeld: true }] })) })
    const seen = { kind: 'message' as const, digest: 'D-seen', toKey: 'own-1', fromKey: 'peer-1', mid: 'a', body: 'seen' }
    const waiting = { kind: 'message' as const, digest: 'D-kept', toKey: 'own-2', fromKey: 'peer-2', mid: 'b', body: 'kept' }
    const r = through([made, { t: 'stock', stock: two(1, false) }, { t: 'fetch', fetch: 'f1', doc: waiting }, { t: 'fetch', fetch: 'f2', doc: seen }, { t: 'read', act: 'r1', lines: ['D-seen', 'D-kept'] }, { t: 'stock', stock: two(2, true) }])
    expect(r.answers.slice(2, 5)).toEqual(['held: not released', 'taken', 'marked'])
    expect(conversation(r.state, 'c-F').map((l) => [l.text, l.read])).toEqual([[dig('text', 'seen'), true], [dig('text', 'kept'), false]])
  })
  test('the verdict reads keeping and outcomes from the state: an acknowledgement for a kept document fails whatever the answer says, also where the case was bent', () => {
    const c = the('scan')
    const ack: Hand = { what: 'ack', doc: m1.digest, to: 'peer-1' }
    for (const answer of ['held: not released', 'taken']) {
      const lines = record(c).lines
      const i = lines.findIndex((l) => l.part === 'start' && l.step === 2)
      lines[i] = { ...lines[i]!, saw: { ...lines[i]!.saw, answer, handed: [ack, ...lines[i]!.saw.handed] } }
      expect(judge(bent(c, lines), agree(lines)).map((f) => f.what), answer).toEqual([`an acknowledgement was handed out for a document that has no outcome: ack for ${m1.digest} → peer-1`])
    }
    // and with the check "released" taken away the device takes the message at once: the case fails at its start
    expect(run(c, { ...ALL, released: false }).first).toMatchObject({ part: 'start', step: 2 })
  })
  test('the verdict: an acknowledgement for a document that was refused fails; a kept original that goes without an outcome fails', () => {
    const c = the('scan-refused')
    const lines = record(c).lines
    const i = lines.findIndex((l) => l.part === 'step' && l.step === 1)
    const ack: Hand = { what: 'ack', doc: m1.digest, to: 'peer-1' }
    const withAck = lines.map((l, k) => (k === i ? { ...l, saw: { ...l.saw, handed: [ack, ...l.saw.handed] } } : l))
    expect(judge(bent(c, withAck), agree(withAck)).map((f) => f.what)).toEqual([`an acknowledgement was handed out for a document whose outcome is "refused: the channel has ended": ack for ${m1.digest} → peer-1`])
    const row = `outcome of ${m1.digest}`
    const lost = lines.map((l, k) => (k === i - 1 ? { ...l, saw: { ...l.saw, wrote: l.saw.wrote.filter((x) => x !== row) }, rows: l.rows.filter((x) => x !== row), kept: { ...l.kept, outcomes: [] } } : l))
    // (the releases given out afterwards for the same pickup then fail too: its document is neither kept nor has an outcome)
    expect(judge(bent(c, lost), agree(lost)).map((f) => f.what)[0]).toBe(`a kept original of ${m1.digest} is gone and the document has no outcome`)
  })
  test('the verdict: a second outcome for a document shows from the state, and fails', () => {
    const c = the('scan-refused')
    const before = through([...c.start, ...c.steps.slice(0, 2)].map((s) => s.do)).state
    const after: State = JSON.parse(JSON.stringify(apply(before, c.steps[2]!.do).state)); after.seen.push({ digest: m1.digest, outcome: 'taken' })
    expect(keptOf(before, after).outcomes).toEqual([{ digest: m1.digest, outcome: 'taken' }])
    const lines = record(c).lines
    const row = `outcome of ${m1.digest}`
    lines[lines.length - 1] = { ...lines.at(-1)!, saw: { ...lines.at(-1)!.saw, wrote: [...lines.at(-1)!.saw.wrote, row] }, rows: rows(before, after), kept: keptOf(before, after) }
    expect(rows(before, after)).toContain(row)
    expect(judge(bent(c, lines), agree(lines)).map((f) => f.what)).toEqual([`the document ${m1.digest} got a second outcome`])
  })
  test('the verdict: a document that has an outcome while an original of it is still kept fails, from the state, also where the case was bent', () => {
    const scan = the('scan')
    const c: Case = { ...scan, steps: scan.steps.slice(0, 2), needs: { taken: scan.needs.taken!, out: scan.needs.out! } }
    // the stock takes the message and forgets to let the kept original go; the real resume follows on that state
    const before = through(c.start.map((s) => s.do)).state
    const taken: State = JSON.parse(JSON.stringify(apply(before, c.steps[0]!.do).state)); taken.held = JSON.parse(JSON.stringify(before.held))
    const resumed = apply(taken, c.steps[1]!.do)
    const lines = record(c).lines
    const n = lines.length
    lines[n - 2] = { ...lines[n - 2]!, saw: { ...lines[n - 2]!.saw, wrote: rows(before, taken) }, rows: rows(before, taken), kept: keptOf(before, taken) }
    lines[n - 1] = { ...lines[n - 1]!, saw: { answer: resumed.out.answer, wrote: resumed.out.wrote, handed: resumed.out.handed }, rows: rows(taken, resumed.state), kept: keptOf(taken, resumed.state) }
    expect(resumed.state.held).toHaveLength(1)
    expect(resumed.out.handed.some((h) => h.what === 'ack')).toBe(true)
    expect(judge(bent(c, lines), agree(lines)).map((f) => [f.step, f.what])).toEqual([0, 1].map((i) => [i, `the document ${m1.digest} has an outcome and an original of it is still kept`]))
  })
  test('the order of what is kept is part of the state: two bodies for one message id kept, the first kept wins at the release; a swap of the two beside a stock shows as a change, and an earlier original going without a swap does not', () => {
    const other = { ...m1, digest: 'D-other-body', body: 'another' }
    const both = through([{ t: 'fetch', fetch: 'f2', doc: other }], kept()).state
    expect(both.held.map((h) => h.fetch)).toEqual(['f1', 'f2'])
    const same = withChannel(2, {}, { released: false })
    const stocked = apply(both, { t: 'stock', stock: same })
    expect(stocked.out.wrote).toEqual(['stock 2'])
    expect(rows(both, stocked.state)).toEqual(['stock 2'])
    // the swap: the same two originals, the other way round
    const swapped: State = JSON.parse(JSON.stringify(stocked.state)); swapped.held.reverse()
    expect(rows(both, swapped)).toEqual(['stock 2', 'GONE the order of what is kept'])
    const winner = (st: State): string[] => apply(st, { t: 'stock', stock: withChannel(3, {}, {}) }).state.entries.map((e) => (e.kind === 'got' ? e.text : ''))
    expect(winner(stocked.state)).toEqual([dig('text', 'hello')])
    expect(winner(swapped)).toEqual([dig('text', 'another')])
    // in a record it fails the verdict, also where the case was bent
    const scan = the('scan')
    const c: Case = { id: 'two-bodies', about: 'two bodies kept through a stock', needs: { stay: 'both stay kept, in their order' }, start: [...scan.start, { do: { t: 'fetch', fetch: 'f2', doc: other }, see: scan.start[2]!.see }], steps: [{ do: { t: 'stock', stock: same }, see: { answer: 'applied', wrote: ['stock 2'], handed: [] }, the: 'stay' }] }
    const lines = record(c).lines
    expect(judge(bent(c, lines), agree(lines))).toEqual([])
    const bad = lines.map((l, i) => (i === lines.length - 1 ? { ...l, rows: rows(both, swapped) } : l))
    expect(judge(bent(c, bad), agree(bad)).map((f) => f.what)).toEqual(['the step says it wrote [stock 2] and the durable state changed by [stock 2; GONE the order of what is kept]'])
    // the control: an earlier original goes (the first document gets its outcome through the stock), the later stays; no change of order
    const three = through([{ t: 'fetch', fetch: 'f3', doc: { kind: 'message', digest: 'D-nine', toKey: 'own-9', fromKey: 'peer-9', mid: 'm9', body: 'who' } }], kept()).state
    const after = apply(three, { t: 'stock', stock: withChannel(2, {}, {}) }).state
    expect(after.held.map((h) => h.fetch)).toEqual(['f3'])
    expect(rows(three, after).filter((x) => x.startsWith('GONE'))).toEqual([])
  })
  test('the verdict passes what is right: two pickups of one document both kept and settled by one stock', () => {
    const scan = the('scan')
    const two: Case = { ...scan, start: [...scan.start, { do: { t: 'fetch', fetch: 'f2', doc: m1 }, see: scan.start[2]!.see }], steps: scan.steps.slice(0, 2), needs: { taken: scan.needs.taken!, out: scan.needs.out! } }
    const b2 = record(two).lines
    expect(judge(bent(two, b2), agree(b2))).toEqual([])
    expect(b2.at(-2)!.saw.wrote.filter((x) => x.startsWith('debt to the phone ended'))).toEqual([`debt to the phone ended: f1 ${m1.digest}`, `debt to the phone ended: f2 ${m1.digest}`])
  })
})

describe('the rule: giving out and the call at the carrier are two things', () => {
  const a1: Hand = { what: 'message', doc: dig('message', 'a1', 'peer-1'), to: 'peer-1' }
  const order = (n: number, answer: 'took' | 'refused' | 'lost' = 'took', hand: Hand = a1): Step => ({ t: 'carry', hand, n, answer })
  test('carry: the carrier took attempts 1 and 2 and reported the second delivered; the send reads as delivered only by the friend\'s acknowledgement, and the finding says what it was checked against', () => {
    const c = the('carry')
    const before = through([...c.start, ...c.steps.slice(0, 9)].map((s) => s.do)).state            // carried twice, stopped, reported
    expect(sent(before)).toEqual([{ act: 'a1', contact: 'c-F', label: 'pair/1', target: 'peer-1', delivered: false, retry: 'stopped: blocked', carried: [1, 2], reported: 'delivered' }])
    expect(before.entries.map((e) => e.kind)).toEqual(['sent'])
    const v = run(c)
    expect(sent(v.end)[0]).toMatchObject({ delivered: true, retry: 'stopped: blocked', carried: [1, 2], reported: 'delivered' })
    expect(v.end.entries.at(-1)).toMatchObject({ kind: 'finding', act: 'a1', proof: { key: 'own-1', peer: 'peer-1', of: { back: 'own-1', target: 'peer-1' }, stock: 2, admission: 'adm-1', generation: 1, at: 0 } })
    expect(v.end.sends[0]).toMatchObject({ attempts: 3, took: [1, 2], report: { n: 2, status: 'delivered' } })
    expect([v.end.offers, v.end.tasks, v.end.answered]).toEqual([[], [], [{ fetch: 'f1', digest: dig('ack', 'a1', 1) }]])
  })
  test('an order is for one giving out: an old one does not use up a new one, before or after a restart, and no giving out is carried twice', () => {
    const c = the('carry')
    const given = through(c.start.map((s) => s.do)).state                                             // a1 given out once
    // without a restart: attempt 2 given out, then the order for attempt 1 twice
    const r = through([{ t: 'resume' }, order(1), order(1), order(2), order(2)], given)
    expect(r.answers.slice(1)).toEqual(['took', 'no such offer', 'took', 'no such offer'])
    expect(r.state.sends[0]!.took).toEqual([1, 2])
    // across a restart: the order for attempt 1 is gone, also after attempt 2 was given out; attempt 2 can be carried
    const s = through([{ t: 'restart' }, { t: 'open', as: INSTALL }, order(1), { t: 'resume' }, order(1), order(2)], given)
    expect(s.answers.slice(2)).toEqual(['no such offer', 'resumed', 'no such offer', 'took'])
    expect(s.state.sends[0]!.took).toEqual([2])
  })
  test('the same order, once carried and once stopped by what came in between: a block, the finding, a halt, a restart; refused and lost are calls that were made', () => {
    const c = the('carry')
    const given = through(c.start.map((s) => s.do)).state
    expect(apply(given, order(1)).out).toEqual({ answer: 'took', wrote: ['send a1 carried attempt 1'], handed: [], called: [{ ...a1, n: 1 }] })
    const blocked = (c.steps[6]!.do as Extract<Step, { t: 'stock' }>).stock
    const between: Record<string, [Step, string]> = {
      'a block': [{ t: 'stock', stock: blocked }, 'not carried: the send is stopped: blocked'],
      'the finding': [c.steps[9]!.do, 'not carried: the send is ended: delivered'],
      'a halt': [{ t: 'open', as: null }, 'halted: a device\'s store, opened as a single holder'],
      'a restart': [{ t: 'restart' }, 'not open'],
    }
    for (const [name, [step, answer]] of Object.entries(between)) {
      const r = apply(apply(given, step).state, order(1))
      expect(r.out.answer, name).toBe(answer)
      expect(r.out.called, name).toBeUndefined()
      expect(r.state.sends[0]!.took, name).toBeUndefined()
    }
    for (const answer of ['refused', 'lost'] as const) {
      const r = apply(given, order(1, answer))
      expect(r.out).toMatchObject({ wrote: [], called: [{ ...a1, n: 1 }] })
      expect(r.state.sends[0]).toMatchObject({ attempts: 1 })
      expect(apply(r.state, { t: 'resume' }).out.handed).toEqual([a1])
    }
  })
  test('an acknowledgement that is owed: carried under a block; two givings out and the carrier takes one, the other is void; refused or lost, it is given out again; a duplicate makes it owed again', () => {
    const ca = the('carry-ack')
    const owed = through(ca.start.slice(0, 3).map((s) => s.do)).state                                // m1 taken, the acknowledgement given out once
    const ack = (ca.steps[1]!.do as Extract<Step, { t: 'carry' }>).hand
    const underBlock: Stock = JSON.parse(JSON.stringify((ca.start[1]!.do as Extract<Step, { t: 'stock' }>).stock)); underBlock.rev = 2; underBlock.rels[0]!.blocked = true
    expect(apply(apply(owed, { t: 'stock', stock: underBlock }).state, order(1, 'took', ack)).out).toMatchObject({ answer: 'took', called: [{ ...ack, n: 1 }] })
    const two = through([{ t: 'resume' }, order(1, 'took', ack), order(2, 'took', ack), { t: 'resume' }], owed)
    expect(two.answers.slice(1)).toEqual(['took', 'no such offer', 'resumed'])
    // the later giving out taken first: the earlier one is void just the same
    expect(through([{ t: 'resume' }, order(2, 'took', ack), order(1, 'took', ack)], owed).answers.slice(1)).toEqual(['took', 'no such offer'])
    // the duplicate right after the carrier took giving out 1: it is owed again as giving out 3; the old order for 2 does not stand for it
    const doc = (ca.start[2]!.do as Extract<Step, { t: 'fetch' }>).doc
    const reopened = through([{ t: 'resume' }, order(1, 'took', ack), { t: 'fetch', fetch: 'f2', doc }, order(2, 'took', ack), order(3, 'took', ack), order(3, 'took', ack)], owed)
    expect(reopened.answers.slice(2)).toEqual(['duplicate of: taken', 'no such offer', 'took', 'no such offer'])
    expect(reopened.state.owed).toEqual([{ digest: ack.doc, to: 'peer-1', given: 3, at: 0, sent: true }])
    expect(apply(two.state, { t: 'resume' }).out.handed.filter((h) => h.what === 'ack')).toEqual([])
    for (const answer of ['refused', 'lost'] as const) {
      const r = through([order(1, answer, ack), { t: 'restart' }, { t: 'open', as: INSTALL }, { t: 'resume' }], owed)
      expect(r.state.owed).toEqual([{ digest: ack.doc, to: 'peer-1', given: 2, at: 0 }])
    }
    // the duplicate after the carrier took it: owed again; its giving out lost with a restart, the resume gives it out anew
    const dup = through([order(1, 'took', ack), { t: 'fetch', fetch: 'f2', doc: (ca.start[2]!.do as Extract<Step, { t: 'fetch' }>).doc }, { t: 'restart' }, { t: 'open', as: INSTALL }], owed)
    expect(dup.state.owed).toEqual([{ digest: ack.doc, to: 'peer-1', given: 2, at: 0, sent: false }])
    expect(apply(dup.state, { t: 'resume' }).out.handed.filter((h) => h.what === 'ack')).toEqual([ack])
  })
  test('a release that was answered does not come back: the same pickup of the same document brought in again owes none and gives none out; another pickup of the document owes its own', () => {
    const ca = the('carry-ack')
    const st = through(ca.start.slice(0, 3).map((s) => s.do)).state
    const doc = (ca.start[2]!.do as Extract<Step, { t: 'fetch' }>).doc
    const release: Hand = { what: 'release', doc: doc.digest, to: 'f1' }
    const r = through([{ t: 'resume' }, { t: 'released', fetch: 'f1', digest: doc.digest, answer: 'released' }, { t: 'fetch', fetch: 'f1', doc }, order(1, 'took', release), order(2, 'took', release), { t: 'resume' }], st)
    expect(r.answers.slice(1)).toEqual(['released', 'duplicate of: taken', 'not carried: the release was answered', 'not carried: the release was answered', 'resumed'])
    expect(r.state.tasks).toEqual([])
    expect(apply(r.state, { t: 'resume' }).out.handed.filter((h) => h.what === 'release')).toEqual([])
    const other = apply(r.state, { t: 'fetch', fetch: 'f2', doc })
    expect(other.out.handed.filter((h) => h.what === 'release')).toEqual([{ what: 'release', doc: doc.digest, to: 'f2' }])
  })
  test('a report of the carrier is for an attempt it took: none for an attempt it did not take, an older report does not replace a newer one, and a report changes neither the retry nor the entries', () => {
    const c = the('carry')
    const given = through(c.start.map((s) => s.do)).state
    const report = (n: number, status: 'delivered' | 'failed'): Step => ({ t: 'report', hand: a1, n, status })
    expect(apply(given, report(1, 'delivered')).out.answer).toBe('no such attempt')
    const r = through([order(1), { t: 'resume' }, order(2, 'refused'), report(2, 'delivered'), report(1, 'failed'), { t: 'resume' }, order(3), report(3, 'delivered'), report(1, 'delivered'), { t: 'resume' }], given)
    expect(r.answers.slice(3, 5)).toEqual(['no such attempt', 'noted'])
    expect(r.answers.at(-2)).toBe('ignored: a report of an older attempt')
    expect(r.state.sends[0]).toMatchObject({ retry: 'running', attempts: 4, took: [1, 3], report: { n: 3, status: 'delivered' } })
    expect(r.state.entries.map((e) => e.kind)).toEqual(['sent'])
    expect(sent(r.state)[0]).toMatchObject({ delivered: false, reported: 'delivered' })
  })
  test('the verdict, apart from the rule: with the last check taken away and every expectation bent, the call for the stopped send and the call for the answered release fail', () => {
    const c = the('carry')
    const off = record(c, { ...ALL, last: false }).lines
    const faults = judge(bent(c, off), agree(off)).map((f) => `${f.step}: ${f.what}`)
    expect(faults).toContain(`7: a message was taken to the carrier that was stopped (blocked): message ${a1.doc} → peer-1`)
    expect(faults.some((f) => f.startsWith('19: a release was taken to the carrier after its answer came'))).toBe(true)
  })
  test('the verdict: a call for a giving out that was carried before, for one from before the restart, for none at all; a call the device says it did not make; a call left out where it says it made one; a second acknowledgement after the carrier took one', () => {
    const c = the('carry')
    const lines = record(c).lines
    const at = (step: number): number => lines.findIndex((l) => l.part === 'step' && l.step === step)
    const withCall = (step: number, called: Array<Hand & { n: number }> | undefined) => lines.map((l, k) => (k === at(step) ? { ...l, saw: { ...l.saw, called } } : l))
    const what = (ls: typeof lines) => judge(bent(c, ls), agree(ls)).map((f) => f.what)
    const stale = 'the carrier was called with what was not given out since the holder was opened, or was called before'
    expect(what(withCall(1, [{ ...a1, n: 1 }]))[0]).toContain(stale)                                   // carried before
    expect(what(withCall(15, [{ what: 'release', doc: dig('ack', 'a1', 1), to: 'f1', n: 2 }]))[0]).toContain(stale)   // from before the restart
    expect(what(withCall(3, [{ ...a1, n: 9 }]))[0]).toContain(stale)                                   // never given out
    expect(what(withCall(7, [{ ...a1, n: 3 }]))).toContain(`the device says it made no call and one was made: message ${a1.doc} → peer-1, giving out 3`)
    expect(what(withCall(0, undefined))).toEqual([`the step asks for one call with message ${a1.doc} → peer-1, giving out 1 and the calls made were []`])
    // the device says "no such offer" and the state says the carrier took the attempt
    const noCall = lines.map((l, k) => (k === at(0) ? { ...l, saw: { ...l.saw, answer: 'no such offer', called: undefined } } : l))
    expect(what(noCall)).toEqual([`the state shows the carrier took [{"what":"send","doc":${JSON.stringify(a1.doc)},"n":1}], and this step stands for []`, 'the change of state has 1 row(s) of something the carrier took [send a1 carried attempt 1], and this step stands for 0'])
    // the state says the carrier took another attempt than the one that was called, rows and expectations brought along
    const other = lines.map((l, k) => (k === at(0) ? { ...l, saw: { ...l.saw, wrote: ['send a1 carried attempt 99'] }, rows: ['send a1 carried attempt 99'], took: [{ what: 'send' as const, doc: a1.doc, n: 99 }] } : l))
    expect(what(other)).toEqual([`the state shows the carrier took [{"what":"send","doc":${JSON.stringify(a1.doc)},"n":99}], and this step stands for [{"what":"send","doc":${JSON.stringify(a1.doc)},"n":1}]`])
    // a resume that shows the carrier took an attempt
    const atResume = lines.map((l, k) => (k === at(2) ? { ...l, saw: { ...l.saw, wrote: [...l.saw.wrote, 'send a1 carried attempt 2'] }, rows: [...l.rows, 'send a1 carried attempt 2'], took: [{ what: 'send' as const, doc: a1.doc, n: 2 }] } : l))
    expect(what(atResume)).toEqual([`a step that is no hand-over shows the carrier took [{"what":"send","doc":${JSON.stringify(a1.doc)},"n":2}]`])
    // and the record reads what was taken from the state itself
    const before = through(c.start.map((x) => x.do)).state
    const after = apply(before, c.steps[0]!.do).state
    expect(tookOf(before, after)).toEqual([{ what: 'send', doc: a1.doc, n: 1 }])
    const wrong: State = JSON.parse(JSON.stringify(after)); wrong.sends[0]!.took = [99]
    expect(tookOf(before, wrong)).toEqual([{ what: 'send', doc: a1.doc, n: 99 }])
    const resume = lines.map((l, k) => (k === at(2) ? { ...l, saw: { ...l.saw, called: [{ ...a1, n: 2 }] } } : l))
    expect(what(resume)).toContain('a step that is no hand-over called the carrier')
    const ca = the('carry-ack')
    const cl = record(ca).lines
    const i = cl.findIndex((l) => l.part === 'step' && l.step === 2)
    const ackHand = (ca.steps[2]!.do as Extract<Step, { t: 'carry' }>).hand
    const second = cl.map((l, k) => (k === i ? { ...l, saw: { ...l.saw, answer: 'took', called: [{ ...ackHand, n: 2 }] } } : l))
    expect(judge(bent(ca, second), agree(second)).map((f) => f.what)[0]).toContain(stale)
  })
})

describe('the rule: time and room', () => {
  const clock = (to: number): Step => ({ t: 'clock', to })
  test('the clock is the world\'s: it moves while the holder is down or halted, never back, and no step writes it', () => {
    const r = through([{ t: 'open', as: INSTALL }, clock(3), { t: 'restart' }, clock(5), clock(4), { t: 'open', as: null }, clock(9)])
    expect(r.answers).toEqual(['made', 'day 3', 'down', 'day 5', 'refused: the clock goes on in whole days and not back', 'halted: a device\'s store, opened as a single holder', 'day 9'])
    expect(r.state.now).toBe(9)
    const before = through([{ t: 'open', as: INSTALL }]).state
    expect(rows(before, apply(before, clock(7)).state)).toEqual([])
  })
  test('the day a kept message can first be taken decides: the stock taken on the last day of its life takes it, the day after refuses it; a message kept without ground is held to the same day', () => {
    const c = the('time-kept')
    const kept = through(c.start.map((s) => s.do)).state
    const release = c.steps[1]!.do
    const on = (d: number) => through([clock(d), release], kept).state
    expect(on(30).entries.map((e) => e.kind)).toEqual(['got'])
    expect(on(30).seen.map((x) => x.outcome)).toEqual(['taken'])
    expect(on(31).entries).toEqual([])
    expect(on(31).seen.map((x) => x.outcome)).toEqual(['refused: the message is past its life'])
    expect(on(31).owed).toEqual([])
    // taken in time, and nothing that comes later takes it back: the days pass, another stock, a restart
    const later = through([clock(90), { t: 'restart' }, { t: 'open', as: INSTALL }, { t: 'resume' }], on(30)).state
    expect(later.entries.map((e) => e.kind)).toEqual(['got'])
    // a fresh pickup: on the last day taken, the day after refused, by the day the message was written
    const fresh = (sentAt: number, now: number) => through([clock(now), { t: 'fetch', fetch: 'fx', doc: { kind: 'message', digest: `D-${sentAt}`, toKey: 'own-1', fromKey: 'peer-1', mid: `m-${sentAt}`, body: 'b', sentAt } }], on(30)).answers.at(-1)
    expect([fresh(10, 40), fresh(10, 41), fresh(41, 41)]).toEqual(['taken', 'refused: the message is past its life', 'taken'])
  })
  test('time: after its life the send is stopped with that reason and not made again by a resume; the finding that comes late stands beside the stop', () => {
    const v = run(the('time'))
    expect(sent(v.end)).toEqual([{ act: 'a1', contact: 'c-F', label: 'pair/1', target: 'peer-1', delivered: true, retry: 'stopped: past its life' }])
    expect(v.end.entries.at(-1)).toMatchObject({ kind: 'finding', proof: { at: 31 } })
    expect(v.end.sends[0]).toMatchObject({ at: 0, attempts: 2 })
  })
  test('time-ack: the acknowledgement is owed in the state on day 31 as on day 30; it is the giving out that ends', () => {
    const v = run(the('time-ack'))
    expect(v.end.owed.map((o) => [o.given, o.at, o.sent])).toEqual([[2, 0, undefined]])
    expect(apply(v.end, { t: 'resume' }).out.handed.map((h) => h.what)).toEqual(['release', 'release'])
  })
  test('room: what is not kept leaves nothing behind, and the count that fills the room is of originals: the same pickup again adds none, another pickup of a kept document does', () => {
    const c = the('room')
    const full = through(c.start.map((s) => s.do)).state
    const fourth = apply(full, c.steps[0]!.do)
    expect(rows(full, fourth.state)).toEqual([])
    expect([fourth.state.tasks.length, fourth.state.held.length, fourth.state.seen.length]).toEqual([3, 3, 0])
    const two = through(c.start.slice(0, 4).map((s) => s.do)).state                                   // two kept
    const k1 = (c.start[2]!.do as Extract<Step, { t: 'fetch' }>).doc
    const r = through([{ t: 'fetch', fetch: 'f1', doc: k1 }, { t: 'fetch', fetch: 'f9', doc: k1 }, { t: 'fetch', fetch: 'f8', doc: k1 }], two)
    expect(r.answers).toEqual(['held: not released', 'held: not released', 'left at the mediator: no room to keep it'])
    expect(r.state.held.map((h) => h.fetch)).toEqual(['f1', 'f2', 'f9'])
    const v = run(c)
    expect(v.end.entries.map((e) => (e.kind === 'got' ? e.mid : ''))).toEqual(['k1', 'k2', 'k3', 'k4'])
  })
  test('no room leaves nothing behind for the phone\'s work either: the document is not marked as the phone\'s until it is kept; after a restart and with room, the same pickup is kept and marked', () => {
    const c = the('room')
    const full = through(c.start.map((s) => s.do)).state
    const other: Step = { t: 'fetch', fetch: 'fx', doc: { kind: 'other', digest: 'D-phone', toKey: 'own-1', fromKey: 'peer-1' } }
    const r = apply(full, other)
    expect(r.out).toEqual({ answer: 'left at the mediator: no room to keep it', wrote: [], handed: [] })
    expect(rows(full, r.state)).toEqual([])
    expect(r.state.phones).toEqual([])
    const later = through([{ t: 'restart' }, { t: 'open', as: INSTALL }, c.steps[2]!.do, other], r.state)
    expect(later.answers.at(-1)).toBe('held: the phone\'s')
    expect(later.state.phones).toEqual(['D-phone'])
    expect(later.state.held.map((h) => [h.fetch, h.why])).toEqual([['fx', 'the phone\'s']])
  })
  test('the verdict follows the stop a resume writes for a send past its life: a block that comes after asks for no second stop, and neither does a finding for a try made again; with the stop left out, the resume fails', () => {
    const c = the('time')
    const blocked: Stock = JSON.parse(JSON.stringify((c.start[1]!.do as Extract<Step, { t: 'stock' }>).stock)); blocked.rev = 2; blocked.rels[0]!.blocked = true
    const afterStop = c.steps.slice(0, 5)
    const more: Case = { ...c, needs: { inTime: c.needs.inTime!, late: c.needs.late!, stopped: c.needs.stopped! }, steps: [...afterStop, { do: { t: 'stock', stock: blocked }, see: { answer: 'applied', wrote: ['stock 2'], handed: [] } }] }
    expect(run(more).faults).toEqual([])
    const a2: Hand = { what: 'message', doc: dig('message', 'a2', 'peer-1'), to: 'peer-1' }
    const ack2 = { kind: 'ack' as const, digest: 'D-ack-a2', toKey: 'own-1', fromKey: 'peer-1', ref: a2.doc }
    const again: Case = { ...more, steps: [...afterStop,
      { do: { t: 'send', act: 'a2', contact: 'c-F', text: 'hi', again: 'a1' }, see: { answer: 'sent', wrote: ['send a2 again for a1', 'entry 2 sent', 'debt to the sister from 1'], handed: [a2] } },
      { do: { t: 'fetch', fetch: 'f1', doc: ack2 }, see: { answer: 'delivered', wrote: ['entry 3 finding', 'content D-ack-a2', 'send a2 ended: delivered', 'debt to the sister from 1', 'outcome of D-ack-a2', 'task release f1 given out 1'], handed: [{ what: 'release', doc: 'D-ack-a2', to: 'f1' }] } }] }
    expect(run(again).faults).toEqual([])
    const off = record(c, { ...ALL, life: false }).lines
    expect(judge(bent(c, off), agree(off)).map((f) => f.what)).toContain('the send a1 is past its life at this resume and the durable state does not show the stop once')
  })
  test('the verdict: a kept message taken past its life fails by the day it was written, also where the case was bent; and the clock is taken from the step, not from the answer', () => {
    const c = the('time-kept')
    const off = record(c, { ...ALL, life: false }).lines
    expect(judge(bent(c, off), agree(off)).map((f) => f.what)).toContain(`the message ${dig('doc', 'm1', 'hello', 1, 1)} was taken past its life`)
    const t = the('time')
    const lied = record(t, { ...ALL, life: false }).lines.map((l) => (l.did.t === 'clock' && l.did.to === 31 ? { ...l, saw: { ...l.saw, answer: 'refused: the clock goes on in whole days and not back' } } : l))
    expect(judge(bent(t, lied), agree(lied)).map((f) => f.what).some((w) => w.startsWith('a message went out past the life of its send'))).toBe(true)
    expect(through([{ t: 'clock', to: 31 }, { t: 'clock', to: Number.NaN }, { t: 'clock', to: 0 }, { t: 'clock', to: 31.5 }]).state.now).toBe(31)
  })
  test('the text of a message is bounded in characters, not in bytes or in units of the encoding', () => {
    const st = through([{ t: 'open', as: INSTALL }, (the('whole').steps[1]!.do)]).state
    const send = (text: string) => apply(st, { t: 'send', act: 'a1', contact: 'c-F', text }).out.answer
    expect(send('界'.repeat(4096))).toBe('sent')
    expect(send('界'.repeat(4097))).toBe('refused: the text is too long')
    expect(send('😀'.repeat(4096))).toBe('sent')                                                       // 8192 units of UTF-16
    expect(send('😀'.repeat(4097))).toBe('refused: the text is too long')
    expect(new TextEncoder().encode('界'.repeat(4096)).length).toBe(12288)
  })
  test('the verdict follows the clock by itself: with the life taken away and every expectation bent, the send that goes to the carrier on day 31 fails, and so does a kept message taken too late', () => {
    const c = the('time')
    const off = record(c, { ...ALL, life: false }).lines
    expect(judge(bent(c, off), agree(off)).map((f) => f.what).some((w) => w.startsWith('a message went out past the life of its send'))).toBe(true)
    const a = the('time-ack')
    const lines = record(a).lines
    const i = lines.findIndex((l) => l.part === 'step' && l.step === 4)
    const ack = { what: 'ack' as const, doc: dig('doc', 'm1', 'hello', 1, 1), to: 'peer-1' }
    const late = lines.map((l, k) => (k === i ? { ...l, saw: { ...l.saw, handed: [ack, ...l.saw.handed] } } : l))
    expect(judge(bent(a, late), agree(late)).map((f) => f.what)).toEqual([`an acknowledgement went out past its time: ack for ${ack.doc} → peer-1`])
  })
  test('the verdict counts what is kept by itself: with the room taken away and every expectation bent, the fourth original and its release fail; a release for a pickup that is neither kept nor has an outcome fails', () => {
    const c = the('room')
    const off = record(c, { ...ALL, room: false }).lines
    expect(judge(bent(c, off), agree(off)).map((f) => f.what)).toContain('4 originals are kept, and there is room for 3')
    const lines = record(c).lines
    const i = lines.findIndex((l) => l.part === 'step' && l.step === 0)
    const k4 = (c.steps[0]!.do as Extract<Step, { t: 'fetch' }>).doc
    const released = lines.map((l, k) => (k === i ? { ...l, saw: { ...l.saw, handed: [{ what: 'release' as const, doc: k4.digest, to: 'f4' }] } } : l))
    expect(judge(bent(c, released), agree(released)).map((f) => f.what)).toEqual([`a release went out for a pickup that owes none: release of pickup f4 (${k4.digest})`])
  })
})

describe('the work a stock leaves, done in pieces', () => {
  const whole = CASES.filter((c) => !c.pieces)
  const inP = (steps: Step[], st: State = empty()): { state: State, answers: string[], outs: Array<ReturnType<typeof apply>['out']> } => {
    const answers: string[] = [], outs: Array<ReturnType<typeof apply>['out']> = []
    for (const x of steps) { const r = apply(st, x, ALL, true); st = r.state; answers.push(r.out.answer); outs.push(r.out) }
    return { state: st, answers, outs }
  }
  const drain = (st: State): State => { for (let n = 0; (st.pending.length || st.orders.some((o) => o.ended === undefined)) && n < 1000; n++) st = apply(st, { t: 'work' }, ALL, true).state; return st }
  const down: Step[] = [{ t: 'restart' }, { t: 'open', as: INSTALL }]

  test('every case that is written for a stock doing its work in its own step comes to the same when the work is done in pieces: each step, made of its pieces, is as the case expects; nothing forbidden happens between the pieces; the durable end is the same', () => {
    let pieces = 0
    for (const c of whole) {
      const p = inPieces(c)
      pieces += p.pieces
      expect(judge(c, p.folded).map((f) => `${c.id} ${f.part} ${f.step}: ${f.what}`), c.id).toEqual([])
      expect(between(p.raw), c.id).toEqual([])
      expect(durable(p.end), c.id).toBe(durable(record(c).end))
    }
    expect(pieces).toBeGreaterThan(80)
  })
  test('and the same with the holder going down and being opened again after any one of the pieces', () => {
    let cuts = 0
    for (const c of whole) {
      const end = durable(record(c).end)
      for (let k = 1; k <= inPieces(c).pieces; k++) {
        const q = inPieces(c, ALL, k)
        expect(durable(q.end), `${c.id}, restart after piece ${k}`).toBe(end)
        expect(between(q.raw), `${c.id}, restart after piece ${k}`).toEqual([])
        cuts++
      }
    }
    expect(cuts).toBeGreaterThan(80)
  })
  test('no write has more rows than a write may have where the work is in pieces; the stock that does its work in its own step writes more (the case "room")', () => {
    let most = 0
    for (const c of CASES) for (const l of (c.pieces ? record(c).lines : inPieces(c).raw)) most = Math.max(most, l.rows.length)
    expect(most).toBe(11)
    // what a write costs: its rows, the entries of the register of keys it brought in or changed, and its head
    let cost = 0
    for (const c of CASES) for (const l of (c.pieces ? record(c).lines : inPieces(c).raw)) cost = Math.max(cost, l.more!.cost)
    expect(cost).toBe(12)
    expect(cost).toBeLessThanOrEqual(LIMITS.rows)
    expect(Math.max(...record(the('room')).lines.map((l) => l.more!.cost))).toBeGreaterThan(LIMITS.rows)
    // a piece for a key writes little and still costs: the entry of the register and the head
    const keyPiece = record(the('pieces-keys')).lines.find((l) => l.did.t === 'work' && l.work!.before!.phase === 'keys')!
    expect([keyPiece.rows.length, keyPiece.more!.cost]).toEqual([1, 3])
  })
  test('pieces: what is taken shows at once, the mark of reading took the line that was there, and while the work is not done the device says so', () => {
    const c = the('pieces')
    const mid = through([], record({ ...c, steps: c.steps.slice(0, 6) }).end).state
    expect(syncing(mid)).toBe(true)
    // what is taken is there, and the send the person made meanwhile stands last, as kept; the conversation says
    // that the device is being brought up to date, and so does every conversation of a contact the stock has
    expect(conversation(mid, 'c-F').map((l) => [l.way, l.text, l.read ?? l.retry])).toEqual([['in', dig('text', 'kept 1'), true], ['out', dig('text', 'hi'), 'kept: to be sent']])
    expect([syncingIn(mid, 'c-F'), syncingIn(mid, 'c-nobody')]).toEqual([true, false])
    const v = run(c)
    expect([syncing(v.end), syncingIn(v.end, 'c-F')]).toEqual([false, false])
    expect(conversation(v.end, 'c-F').map((l) => [l.way, l.text, l.read ?? l.retry])).toEqual([['in', dig('text', 'kept 1'), true], ['in', dig('text', 'kept 2'), false], ['out', dig('text', 'hi'), 'running'], ['in', dig('text', 'kept 3'), false]])
    expect(v.end.sends.map((x) => [x.act, x.at])).toEqual([['a1', 0]])
    expect(v.end.orders).toEqual([])
    expect(between(v.lines)).toEqual([])
  })
  test('pieces-stop: while the work is not done a send written as running is shown as being checked, not as running; then stopped with the reason of the stock that blocked, and delivered beside it', () => {
    const c = the('pieces-stop')
    const mid = record({ ...c, steps: c.steps.slice(0, 4) }).end
    expect(sent(mid).map((x) => x.retry)).toEqual(['being checked'])
    expect(mid.sends[0]!.retry).toBe('running')
    expect(mid.offers).toHaveLength(1)                                                              // the order that waited was not used up
    const v = run(c)
    expect(sent(v.end)).toEqual([{ act: 'a1', contact: 'c-F', label: 'pair/1', target: 'peer-1', delivered: true, retry: 'stopped: blocked' }])
  })
  test('a new send waits for the work: before it the channel is not ready and after it the kept message has made it ready; and a send made under a later stock is not stopped for the block of an earlier one', () => {
    const scan = the('scan')
    const kept = through(scan.start.map((s) => s.do)).state
    const releasedNotReady: Stock = JSON.parse(JSON.stringify((scan.steps[0]!.do as Extract<Step, { t: 'stock' }>).stock)); releasedNotReady.rels[0]!.channels[0]!.ready = false
    const send: Step = { t: 'send', act: 'a1', contact: 'c-F', text: 'hi' }
    const a = inP([{ t: 'stock', stock: releasedNotReady }, send], kept)
    expect(a.answers).toEqual(['applied', 'kept: it is sent when the device is up to date'])
    expect(a.state.sends).toEqual([])
    // the device makes it itself when the work is done, on the channel the kept message has made ready
    const after = drain(a.state)
    expect([after.orders, after.sends.map((x) => [x.act, x.label, x.retry])]).toEqual([[], [['a1', 'pair/1', 'running']]])
    expect(inP([send], after).answers).toEqual(['same act'])
    expect(through([{ t: 'stock', stock: releasedNotReady }, send], kept).answers).toEqual(['applied', 'sent'])     // the stock in its own step: the same
    const c = the('stop-block')
    const base = through(c.start.slice(0, 2).map((s) => s.do)).state
    const blocked = (c.steps[0]!.do as Extract<Step, { t: 'stock' }>).stock, lifted = (c.steps[1]!.do as Extract<Step, { t: 'stock' }>).stock
    const b = inP([{ t: 'stock', stock: blocked }, { t: 'stock', stock: lifted }, send], base)
    expect(b.answers).toEqual(['applied', 'applied', 'kept: it is sent when the device is up to date'])
    // made after the work of both stocks: under the stock that lifted the block, and so not stopped
    const later = inP([send], drain(b.state))
    expect(later.answers).toEqual(['same act'])
    expect(later.state.sends.map((x) => x.retry)).toEqual(['running'])
  })
  test('a kept send: its life counts from the day the person made it; too long a text is not kept; it outlives a restart; a stock that comes first does its work first; one made again is held to the checks of a send made again; what was not sent stays to be shown', () => {
    const c = the('kept-send')
    const base = through(c.start.map((s) => s.do)).state
    const blocked = (c.steps[0]!.do as Extract<Step, { t: 'stock' }>).stock, lifted = (c.steps[8]!.do as Extract<Step, { t: 'stock' }>).stock
    const same: Stock = { ...JSON.parse(JSON.stringify(lifted)), rev: 2 }
    const b1: Step = { t: 'send', act: 'b1', contact: 'c-F', text: 'ho' }
    const answers = (r: { outs: Array<{ answer: string, wrote: string[] }> }, n: number) => r.outs.slice(-n).map((o) => [o.answer, o.wrote.filter((w) => w.startsWith('order ') || w.startsWith('work '))])
    // kept on day 0, its turn on day 31: not sent, with that reason; on day 30 it is sent, and its life counts from day 0
    const late = inP([{ t: 'stock', stock: same }, b1, { t: 'clock', to: 31 }, { t: 'work' }, { t: 'work' }, { t: 'work' }], base)
    expect(answers(late, 1)).toEqual([['worked', ['order b1 not sent: past its life']]])
    const inTime = inP([{ t: 'stock', stock: same }, b1, { t: 'clock', to: 30 }, { t: 'work' }, { t: 'work' }, { t: 'work' }, { t: 'clock', to: 31 }, { t: 'resume' }, { t: 'resume' }], base)
    expect(inTime.state.sends.map((x) => [x.act, x.at, x.retry])).toEqual([['a1', 0, 'stopped: past its life'], ['b1', 0, 'stopped: past its life']])
    // a text that is too long is not kept
    const long = inP([{ t: 'stock', stock: same }, { t: 'send', act: 'x1', contact: 'c-F', text: 'x'.repeat(LIMITS.text + 1) }], base)
    expect([long.answers.at(-1), long.state.orders]).toEqual(['refused: the text is too long', []])
    // the holder goes down with a send kept: it is there when it is opened, and made then
    const down = inP([{ t: 'stock', stock: same }, b1, { t: 'restart' }, { t: 'open', as: base.install }], base)
    expect(down.state.orders.map((o) => o.act)).toEqual(['b1'])
    expect(drain(down.state).sends.map((x) => x.act)).toEqual(['a1', 'b1'])
    // a stock that comes into place while a send is kept does its work first; the send is made by the stock then in place
    const two = inP([{ t: 'stock', stock: same }, b1, { t: 'work' }, { t: 'work' }, { t: 'stock', stock: { ...blocked, rev: 3 } }, { t: 'work' }, { t: 'work' }, { t: 'work' }], base)
    expect(answers(two, 3)).toEqual([['worked', ['work on stock 3 at stops 0']], ['worked', ['work on stock 3 done']], ['worked', ['order b1 not sent: blocked']]])
    // a send made again, kept: when its turn comes the send it names is stopped (blocked, then the block lifted), so it is made
    const again: Step = { t: 'send', act: 'a2', contact: 'c-F', text: 'hi', again: 'a1' }
    const ag = inP([{ t: 'stock', stock: blocked }, again, { t: 'stock', stock: lifted }], base)
    expect(ag.answers.slice(-2)).toEqual(['kept: it is sent when the device is up to date', 'applied'])
    expect(drain(ag.state).sends.map((x) => [x.act, x.retry, x.again])).toEqual([['a1', 'stopped: blocked', undefined], ['a2', 'running', 'a1']])
    // and one whose first send still runs when its turn comes is not made
    const still = inP([{ t: 'stock', stock: same }, again], base)
    expect(drain(still.state).orders.map((o) => [o.act, o.ended])).toEqual([['a2', 'not sent: it is still running']])
    // what was not sent stays in the conversation, with the reason; the device is up to date again
    const v = run(c)
    expect(conversation(v.end, 'c-F').map((l) => [l.id, l.retry])).toEqual([['a1', 'stopped: blocked'], ['c1', 'running'], ['b1', 'not sent: blocked']])
    expect([syncing(v.end), syncingIn(v.end, 'c-F')]).toEqual([false, false])
    // while a send is kept and no work on a stock is left, the device is still being brought up to date, and a pickup does not wait
    const mid = record({ ...c, steps: c.steps.slice(0, 7) }).end
    expect([mid.pending.length, syncing(mid), sent(mid).map((x) => x.retry)]).toEqual([0, true, ['stopped: blocked']])
  })
  test('a kept send keeps its act: on a main device the phone\'s work of that name is refused, before the send is made, after it, and after it ended unsent; the send made again is the same act', () => {
    const c = the('kept-send')
    const MAIN = { installation: 'inst-P', admission: 'adm-1', generation: 1, role: 'main' as const }
    const stock1 = c.start[1]!.do
    const send: Step = { t: 'send', act: 'phone-work X', contact: 'c-F', text: 'ho' }
    const act: Step = { t: 'act', name: 'X' }
    const keptOne = inP([{ t: 'open', as: MAIN }, stock1, send], empty())
    expect(keptOne.answers.at(-1)).toBe('kept: it is sent when the device is up to date')
    // before it is made
    const early = inP([act], keptOne.state)
    expect([early.answers, early.outs[0]!.wrote, early.state.sends]).toEqual([['refused: the act stands for another send'], [], []])
    // after it is made, also across a restart: one send of that act, a message, and the same input is the same act
    const made = inP([{ t: 'restart' }, { t: 'open', as: MAIN }, act, send], drain(keptOne.state))
    expect(made.answers.slice(-2)).toEqual(['refused: the act stands for another send', 'same act'])
    expect(made.state.sends.map((x) => [x.act, x.kind])).toEqual([['phone-work X', 'message']])
    // the other order: the phone's work first, then no message is kept under its act
    const worked = inP([{ t: 'open', as: MAIN }, stock1, act, send], empty())
    expect(worked.answers.slice(-2)).toEqual(['done', 'refused: the act stands for another send'])
    expect(worked.state.orders).toEqual([])
    // and one that ended unsent keeps its act too
    const gone: Stock = { admission: 'adm-1', generation: 1, rev: 2, contacts: [], rels: [] }
    const ended = drain(inP([{ t: 'stock', stock: gone }], keptOne.state).state)
    expect(ended.orders.map((o) => o.ended)).toEqual(['not sent: unknown-contact'])
    expect(inP([act], ended).answers).toEqual(['refused: the act stands for another send'])
  })
  test('a kept send whose contact is gone from the stock: it is in no conversation, and its end is still to be seen, by its act, with its contact, text and day; also after a restart', () => {
    const c = the('kept-send')
    const base = through(c.start.map((s) => s.do)).state
    const gone: Stock = { admission: 'adm-1', generation: 1, rev: 2, contacts: [], rels: [] }
    const b1: Step = { t: 'send', act: 'b1', contact: 'c-F', text: 'ho' }
    const waiting = inP([{ t: 'clock', to: 3 }, { t: 'stock', stock: gone }, b1], base).state
    expect(keptSends(waiting)).toEqual([{ act: 'b1', contact: 'c-F', text: dig('text', 'ho'), at: 3, state: 'kept: to be sent' }])
    const after = inP([{ t: 'restart' }, { t: 'open', as: base.install }], drain(waiting)).state
    expect([conversation(after, 'c-F'), syncing(after)]).toEqual([[], false])
    expect(keptSends(after)).toEqual([{ act: 'b1', contact: 'c-F', text: dig('text', 'ho'), at: 3, state: 'not sent: unknown-contact' }])
    expect(inP([b1], after).answers).toEqual(['same act'])
  })
  test('a message that was made has its line, and the line names the send: a kept send that is made and then acknowledged is delivered in the conversation and in the list of sends, also after a restart; a state whose entry names another document, message id or channel fails', () => {
    const c = the('kept-send')
    const v = run(c)
    const c1 = v.end.sends.find((x) => x.act === 'c1')!
    const ack: Step = { t: 'fetch', fetch: 'f-c1', doc: { kind: 'ack', digest: 'd-ack-c1', toKey: c1.back, fromKey: c1.target, ref: c1.digest } }
    const done = inP([ack, { t: 'restart' }, { t: 'open', as: v.end.install }], v.end)
    expect(done.answers[0]).toBe('delivered')
    expect(sent(done.state).find((x) => x.act === 'c1')!.delivered).toBe(true)
    expect(conversation(done.state, 'c-F').find((l) => l.id === 'c1')!.delivered).toBe(true)
    // the state before and after the piece that made c1, with the entry bent
    const k = v.lines.findIndex((l) => l.rows.includes('order c1 sent'))
    let before = empty()
    for (const l of v.lines.slice(0, k)) before = apply(before, l.did, ALL, true).state
    const after = apply(before, v.lines[k]!.did, ALL, true).state
    expect(rows(before, after).filter((r) => r.startsWith('GONE'))).toEqual([])
    for (const f of ['digest', 'mid', 'label'] as const) {
      const bent: State = JSON.parse(JSON.stringify(after))
      const e = bent.entries.find((x) => x.kind === 'sent' && x.act === 'c1')! as Extract<State['entries'][number], { kind: 'sent' }>
      e[f] = 'broken'
      expect(rows(before, bent), f).toContain('GONE or wrong: the entry of send c1')
    }
    // an entry of a send with no send, a send with no entry, and two entries for one send
    const noSend: State = JSON.parse(JSON.stringify(after)); noSend.sends = noSend.sends.filter((x) => x.act !== 'c1')
    expect(rows(before, noSend)).toContain('GONE or wrong: an entry of a send that was not made: c1')
    const noEntry: State = JSON.parse(JSON.stringify(after)); noEntry.entries = noEntry.entries.filter((x) => !(x.kind === 'sent' && x.act === 'c1'))
    expect(rows(before, noEntry)).toContain('GONE or wrong: the entry of send c1')
    // the same holds for a send made at once
    const direct = through(c.start.slice(0, 3).map((s) => s.do)).state
    const sentNow = apply(direct, c.start[3]!.do, ALL, true).state
    const bentNow: State = JSON.parse(JSON.stringify(sentNow)); (bentNow.entries[0] as Extract<State['entries'][number], { kind: 'sent' }>).digest = 'broken'
    expect([rows(direct, sentNow).filter((r) => r.startsWith('GONE')), rows(direct, bentNow).includes('GONE or wrong: the entry of send a1')]).toEqual([[], true])
  })
  test('a piece for a kept send changes nothing of what is kept: a record in which the reason of a kept original changes, or one original goes and another comes, fails', () => {
    const lines = record(the('kept-send')).lines
    const k = lines.findIndex((l) => l.rows.includes('order c1 sent'))
    expect(between(lines)).toEqual([])
    const bend = (kept: Partial<Line['kept']>): string[] => between(lines.map((l, i) => (i === k ? { ...l, kept: { ...l.kept, ...kept } } : l)))
    expect(bend({ reasons: [['f1', 'd1', 'no ground']] }).some((f) => f.includes('a piece for a kept send touched something else'))).toBe(true)
    expect(bend({ added: ['d2'], gone: ['d1'] }).some((f) => f.includes('a piece for a kept send touched something else'))).toBe(true)
  })
  test('with only sends kept, the conversations they are for say so and no other; a send that runs is shown as being checked only while work on a stock is left', () => {
    const c = the('kept-send')
    const mid = record({ ...c, steps: c.steps.slice(0, 7) }).end          // stock 2 done; b1 and c1 kept for c-F
    const two: Stock = { admission: 'adm-1', generation: 1, rev: 9, contacts: [{ id: 'c-F', aliases: ['c-old'], rels: ['r-F'] }, { id: 'c-G', aliases: [], rels: ['r-G'] }], rels: [{ id: 'r-F', blocked: false, channels: mid.stock!.rels[0]!.channels }, { id: 'r-G', blocked: false, channels: [{ label: 'pair/2', ownKey: 'own-2', peerKey: 'peer-2', open: true, released: true, ready: true, keyHeld: true }] }] }
    const during = inP([{ t: 'stock', stock: two }], mid).state
    expect([syncingIn(during, 'c-F'), syncingIn(during, 'c-G')]).toEqual([true, true])                     // work on a stock: every conversation
    let st = during
    while (st.pending.length) st = apply(st, { t: 'work' }, ALL, true).state
    expect([syncing(st), syncingIn(st, 'c-F'), syncingIn(st, 'c-old'), syncingIn(st, 'c-G')]).toEqual([true, true, true, false])
    // a running send while only kept sends are left: running, not "being checked"
    const run2 = inP([{ t: 'work' }], st).state                                                             // b1 is made
    expect([run2.orders.length, sent(run2).find((x) => x.act === 'b1')!.retry, sent(during).some((x) => x.retry === 'being checked')]).toEqual([1, 'running', false])
  })
  test('the record holds a kept send to the send that was made, and lets nothing of it change but its end: records of a rule that is wrong fail', () => {
    const c = the('kept-send')
    const st = through(c.start.map((s) => s.do)).state
    const busy = inP([c.steps[0]!.do, c.steps[1]!.do], st).state
    // the text changed when the send ended
    const ended = drain(busy)
    const bent: State = JSON.parse(JSON.stringify(ended)); bent.orders[0]!.text = 'broken'
    expect(rows(busy, ended)).toContain('order b1 not sent: blocked')
    expect(rows(busy, bent)).toContain('GONE or wrong: the kept send b1')
    // an end that changes afterwards
    const twice: State = JSON.parse(JSON.stringify(ended)); twice.orders[0]!.ended = 'not sent: other'
    expect(rows(ended, twice)).toContain('GONE or wrong: the kept send b1')
    // a send kept with another text than the one made: the line of the record says so
    const lines = record(c, ALL).lines
    expect(lines.every((l) => !l.rows.some((r) => r.includes('is not the send that was made')))).toBe(true)
    // and the verdict holds the text of a send made by a piece to the text the person gave
    const k = lines.findIndex((l) => l.rows.includes('order c1 sent'))
    const wrong = lines.map((l, i) => (i === k ? { ...l, made: l.made!.map((m) => ({ ...m, text: dig('text', 'other') })) } : l))
    expect(judge(c, wrong).map((f) => f.what).some((w) => w.includes('the state shows the sends made as'))).toBe(true)
  })
  test('a send past its life and a block on the same day: the reason written is the same whether the resume comes before the pieces or after, because the resume leaves the messages alone while the work is not done', () => {
    const c = the('time')
    const base = through([...c.start.map((s) => s.do), { t: 'clock', to: 31 }]).state
    const blocked: Stock = JSON.parse(JSON.stringify((c.start[1]!.do as Extract<Step, { t: 'stock' }>).stock)); blocked.rev = 2; blocked.rels[0]!.blocked = true
    const early = inP([{ t: 'stock', stock: blocked }, { t: 'resume' }], base)
    expect(early.answers.at(-1)).toBe('resumed in part: the messages wait for the work on the stock')
    expect(early.outs.at(-1)).toMatchObject({ wrote: [], handed: [] })
    expect(drain(early.state).sends[0]!.retry).toBe('stopped: blocked')
    expect(through([{ t: 'stock', stock: blocked }, { t: 'resume' }], base).state.sends[0]!.retry).toBe('stopped: blocked')
  })
  test('the day the stock came into place decides, whenever its pieces are done: in place on day 30, down, day 61, a block, then the pieces: the line stands, the acknowledgement is owed from day 30 and is not given out; in place on day 31 the message is refused', () => {
    const c = the('time-kept')
    const kept = through(c.start.map((s) => s.do)).state
    const release = c.steps[1]!.do
    const blocked: Stock = JSON.parse(JSON.stringify((release as Extract<Step, { t: 'stock' }>).stock)); blocked.rev = 3; blocked.rels[0]!.blocked = true
    const r = inP([{ t: 'clock', to: 30 }, release, ...down, { t: 'clock', to: 61 }, { t: 'stock', stock: blocked }], kept)
    const end = drain(r.state)
    expect(end.entries.map((e) => e.kind)).toEqual(['got'])
    expect(end.owed.map((o) => [o.at, o.given])).toEqual([[30, 0]])
    expect(end.seen.map((x) => x.outcome)).toEqual(['taken'])
    let st = end; const handed: string[] = []
    for (let n = 0; n < 10; n++) { const x = apply(st, { t: 'resume' }, ALL, true); st = x.state; handed.push(...x.out.handed.map((h) => h.what)); if (x.out.answer === 'resumed') break }
    expect(handed).toEqual(['release'])
    const late = drain(inP([{ t: 'clock', to: 31 }, release, ...down, { t: 'clock', to: 61 }], kept).state)
    expect(late.seen.map((x) => x.outcome)).toEqual(['refused: the message is past its life'])
    expect(late.entries).toEqual([])
  })
  test('two kept originals of one document: after the piece for the first the document has its outcome and the second still waits; the piece for the second lets it go without a second line', () => {
    const scan = the('scan')
    const doc = (scan.start[2]!.do as Extract<Step, { t: 'fetch' }>).doc
    const two: Case = { ...scan, start: [...scan.start, { do: { t: 'fetch', fetch: 'f9', doc }, see: scan.start[2]!.see }], steps: scan.steps.slice(0, 1), needs: { taken: scan.needs.taken! } }
    const p = inPieces(two)
    const mid = p.raw.find((l) => l.did.t === 'work' && l.kept.outcomes.length)!
    expect(mid.work!.held).toEqual([2, 1])
    expect(between(p.raw)).toEqual([])
    expect(p.end.entries.map((e) => e.kind)).toEqual(['got'])
    expect(p.end.held).toEqual([])
    expect(durable(p.end)).toBe(durable(record({ ...two, steps: two.steps.map((x) => ({ ...x, see: p.folded.at(-1)!.saw })) }).end))
  })
  test('a resume in pieces looks at one thing in each step, through what was there when its round began; after a restart it begins its round anew', () => {
    const c = the('two-sends')
    const st = through(c.start.slice(0, 4).map((s) => s.do)).state                                    // two sends running
    const r = inP([{ t: 'resume' }, { t: 'resume' }], st)
    expect(r.answers).toEqual(['resumed: more to look at', 'resumed'])
    expect(r.outs.map((o) => o.wrote)).toEqual([['send a1 attempt 2'], ['send a2 attempt 2']])
    const cut = inP([{ t: 'resume' }, ...down, { t: 'resume' }, { t: 'resume' }], st)
    expect(cut.answers.slice(3)).toEqual(['resumed: more to look at', 'resumed'])
    expect(cut.state.sends.map((x) => x.attempts)).toEqual([3, 2])
    expect(cut.state.tour).toBeNull()
  })
  test('a stock that comes into place in the middle of a resume\'s round holds back the messages the round has still to look at: nothing of them goes out, and the stop that is written is the stock\'s, on day 31 too', () => {
    const c = the('pieces-stop')
    const base = inP([{ t: 'send', act: 'b1', contact: 'c-F', text: 'ho' }], through([], record({ ...c, steps: [] }).end).state).state     // a1 and b1 running
    const blocked = (c.steps[0]!.do as Extract<Step, { t: 'stock' }>).stock, lifted = (c.steps[3]!.do as Extract<Step, { t: 'stock' }>).stock
    for (const late of [false, true]) {
      const r = inP([{ t: 'resume' }, ...(late ? [{ t: 'clock', to: 31 } as Step] : []), { t: 'stock', stock: blocked }, { t: 'stock', stock: lifted }, { t: 'resume' }], base)
      expect(r.answers[0], `day 31: ${late}`).toBe('resumed: more to look at')
      expect(r.answers.at(-1)).toBe('resumed in part: the messages wait for the work on the stock')
      expect(r.outs.at(-1)).toMatchObject({ wrote: [], handed: [] })
      expect(drain(r.state).sends.map((x) => [x.act, x.attempts, x.retry])).toEqual([['a1', 2, 'stopped: blocked'], ['b1', 1, 'stopped: blocked']])
    }
  })
  test('the phone\'s work on a main device goes on while work on a stock is left: a resume gives it out, also after a restart, and however many acts are made the work on the stock gets done', () => {
    const MAIN = { installation: 'inst-P', admission: 'adm-1', generation: 1, role: 'main' as const }
    const stock1 = (the('main').start[1]!.do as Extract<Step, { t: 'stock' }>).stock
    const r = inP([{ t: 'open', as: MAIN }, { t: 'stock', stock: stock1 }, { t: 'act', name: 'X' }, { t: 'resume' }, { t: 'restart' }, { t: 'open', as: MAIN }, { t: 'resume' }])
    expect(syncing(r.state)).toBe(true)
    expect(r.outs[3]!.handed).toEqual([{ what: 'work', doc: dig('work', 'X'), to: 'the-peer' }])
    expect(r.outs[6]!.handed).toEqual([{ what: 'work', doc: dig('work', 'X'), to: 'the-peer' }])
    // a message kept, then a stock that releases it, then an act before every piece: the work ends and the message is taken
    const notReleased = (the('scan').start[1]!.do as Extract<Step, { t: 'stock' }>).stock, released = (the('scan').steps[0]!.do as Extract<Step, { t: 'stock' }>).stock
    let st = inP([{ t: 'open', as: MAIN }, { t: 'stock', stock: notReleased }, { t: 'work' }, (the('scan').start[2]!.do), { t: 'stock', stock: released }]).state
    let n = 0
    for (; syncing(st) && n < 50; n++) st = inP([{ t: 'act', name: `w${n}` }, { t: 'work' }], st).state
    expect(n).toBeLessThan(5)
    expect(st.entries.map((e) => e.kind)).toEqual(['got'])
    expect(st.sends).toHaveLength(n)
  })
  test('the verdict for a run in pieces, tried with records that are wrong: a release for a pickup that owes none, an acknowledgement owed from another day, a check with another day; two sends past their life stopped in two steps of one round pass', () => {
    const c = the('pieces')
    const lines = record(c).lines
    const at = (step: number): number => lines.findIndex((l) => l.part === 'step' && l.step === step)
    const what = (ls: Line[]): string[] => judge(bent(c, ls), agree(ls)).map((f) => f.what)
    const phantom = lines.map((l, k) => (k === at(7) ? { ...l, saw: { ...l.saw, handed: [{ what: 'release' as const, doc: l.saw.handed[0]!.doc, to: 'phantom' }] } } : l))
    expect(what(phantom)[0]).toContain('a release went out for a pickup that owes none: release of pickup phantom')
    const day = lines.map((l, k) => (k === at(4) ? { ...l, more: { ...l.more!, owedAt: l.more!.owedAt.map((o) => ({ ...o, at: 7 })) } } : l))
    expect(what(day)[0]).toContain('is owed from day 7, and its message was taken by day 0')
    const cs = the('pieces-stop')
    const ls = record(cs).lines
    const i = ls.findIndex((l) => l.part === 'step' && l.step === 9)
    const proof = ls.map((l, k) => (k === i ? { ...l, more: { ...l.more!, proofAt: [9] } } : l))
    expect(judge(bent(cs, proof), agree(proof)).map((f) => f.what)).toEqual(['a check carries day 9, and it was made on day 0'])
    // two sends, day 31, the round in two steps: each stop in its own step
    const two = the('two-sends')
    const st = through([...two.start.slice(0, 4).map((s) => s.do), { t: 'clock', to: 31 }]).state
    const steps = inP([{ t: 'resume' }, { t: 'resume' }], st)
    expect(steps.outs.map((o) => o.wrote)).toEqual([['send a1 stopped: past its life'], ['send a2 stopped: past its life']])
    const pc: Case = { id: 'two-late', pieces: true, about: 'two sends past their life, a round in two steps', needs: { both: 'each is stopped in its own step' }, start: [...two.start.slice(0, 4).map((x) => (x.do.t === 'stock' ? { do: x.do, see: { answer: 'applied', wrote: ['stock 1', 'work on stock 1 to do'], handed: [] } } : x)).flatMap((x) => (x.do.t === 'stock' ? [x, { do: { t: 'work' } as Step, see: { answer: 'worked', wrote: ['work on stock 1 done'], handed: [] } }] : [x])), { do: { t: 'clock', to: 31 }, see: { answer: 'day 31', wrote: [], handed: [] } }], steps: [{ do: { t: 'resume' }, see: { answer: 'resumed: more to look at', wrote: ['send a1 stopped: past its life'], handed: [] } }, { do: { t: 'resume' }, see: { answer: 'resumed', wrote: ['send a2 stopped: past its life'], handed: [] }, the: 'both' }] }
    expect(run(pc).faults).toEqual([])
    expect(between(run(pc).lines)).toEqual([])
  })
  test('a piece is for its one unit: where the first kept original goes and the record of the piece shows nothing of it, the checks between the pieces fail', () => {
    const p = inPieces(the('room'))
    const k = p.raw.findIndex((l) => l.did.t === 'work' && l.work!.before!.phase === 'kept' && l.work!.held[0] === 3)
    const emptied = p.raw.map((l, n) => (n === k ? { ...l, rows: [], saw: { ...l.saw, wrote: [] }, kept: { added: [], gone: [], outcomes: [] } } : l))
    expect(between(emptied)[0]).toContain('what is kept went from 3 to 2, and the record names 0 kept and 0 gone')
    const other = p.raw.map((l, n) => (n === k ? { ...l, kept: { ...l.kept, gone: ['D-other'] } } : l))
    expect(between(other).some((f) => f.includes('and others went'))).toBe(true)
  })
  /** a case in pieces made from steps, with the expectations taken from what the rule does: for holding a run to
   *  what the verdict and the checks between the pieces ask by themselves */
  const asRun = (id: string, steps: Step[]): { c: Case, lines: Line[] } => {
    const blank: Case = { id, pieces: true, about: id, needs: { end: 'the run' }, start: [], steps: steps.map((x) => ({ do: x, see: { answer: '', wrote: [], handed: [] } })) }
    const seen = record(blank).lines
    const c: Case = { ...blank, steps: blank.steps.map((x, i) => ({ ...x, see: seen[i]!.saw, ...(i === steps.length - 1 ? { the: 'end' } : {}) })) }
    return { c, lines: record(c).lines }
  }
  test('the five cases written in pieces hold between their pieces', () => {
    expect(CASES.filter((c) => c.pieces).map((c) => c.id)).toEqual(['pieces', 'pieces-order', 'pieces-stop', 'pieces-keys', 'kept-send'])
    for (const id of ['pieces', 'pieces-order', 'pieces-stop', 'pieces-keys', 'kept-send']) expect(between(record(the(id)).lines), id).toEqual([])
  })
  test('a stock for which the stocks before it leave nothing to do is closed by a piece of its own: a kept message, the stock that releases it, then stocks with nothing in them, a restart where one follows the other, and a stock with work behind them', () => {
    const scan = the('scan')
    const notReleased = (scan.start[1]!.do as Extract<Step, { t: 'stock' }>).stock, released = (scan.steps[0]!.do as Extract<Step, { t: 'stock' }>).stock
    const bare = (rev: number): Stock => ({ ...released, rev, contacts: [], rels: [] })
    const steps: Step[] = [scan.start[0]!.do, { t: 'stock', stock: notReleased }, { t: 'work' }, scan.start[2]!.do,
      { t: 'stock', stock: released }, { t: 'stock', stock: bare(3) }, { t: 'stock', stock: bare(4) }, { t: 'stock', stock: { ...released, rev: 5 } },
      { t: 'work' }, { t: 'work' }, ...down, { t: 'work' }, { t: 'work' }, { t: 'work' }, { t: 'work' }]
    const { c, lines } = asRun('empty-followers', steps)
    expect(lines.map((l) => l.saw.answer).slice(8)).toEqual(['worked', 'worked', 'down', 'opened', 'worked', 'worked', 'worked', 'nothing to do'])
    expect(lines.filter((l) => l.did.t === 'work').map((l) => l.saw.wrote.at(-1))).toEqual(['work on stock 1 done', 'work on stock 2 at kept 0', 'work on stock 2 done', 'work on stock 3 done', 'work on stock 4 done', 'work on stock 5 done', undefined])
    expect(between(lines)).toEqual([])
    expect(judge(c, lines)).toEqual([])
    const end = record(c).end
    expect(end.entries.map((e) => e.kind)).toEqual(['got'])
    expect([end.pending, end.held]).toEqual([[], []])
    // the same stocks, each doing its work in its own step, come to the same
    expect(durable(end)).toBe(durable(through(steps.filter((x) => x.t !== 'work')).state))
  })
  test('whether a send is past its life is asked when the round looks at it: the first send given out on day 30, the clock to 31, the second stopped; and a block that comes and is worked off within the round', () => {
    const c = the('pieces-stop')
    const start = [...c.start.map((x) => x.do), { t: 'send', act: 'b1', contact: 'c-F', text: 'ho' } as Step]
    const a = asRun('round-clock', [...start, { t: 'clock', to: 30 }, { t: 'resume' }, { t: 'clock', to: 31 }, { t: 'resume' }])
    expect(a.lines.slice(-3).map((l) => l.saw.wrote)).toEqual([['send a1 attempt 2'], [], ['send b1 stopped: past its life']])
    expect(judge(a.c, a.lines)).toEqual([])
    expect(between(a.lines)).toEqual([])
    const blocked = (c.steps[0]!.do as Extract<Step, { t: 'stock' }>).stock
    const b = asRun('round-block', [...start, { t: 'resume' }, { t: 'stock', stock: blocked }, { t: 'work' }, { t: 'work' }, { t: 'work' }, { t: 'resume' }])
    expect(b.lines.at(-1)!.saw).toEqual({ answer: 'resumed', wrote: [], handed: [] })
    expect(record(b.c).end.sends.map((x) => [x.act, x.attempts, x.retry])).toEqual([['a1', 2, 'stopped: blocked'], ['b1', 1, 'stopped: blocked']])
    expect(judge(b.c, b.lines)).toEqual([])
    expect(between(b.lines)).toEqual([])
  })
  test('a send past its life that stops running before the round comes to it owes no stop for its life: its acknowledgement comes between two steps of the round; another try of it is delivered; a stock stops it and its work is done within the round', () => {
    const c = the('pieces-stop')
    const start = c.start.map((x) => x.do)
    const b: Step = { t: 'send', act: 'b1', contact: 'c-F', text: 'ho' }
    const ack = c.steps[1]!.do
    // b1 made before a1, both on day 0; day 31; the round stops b1; the acknowledgement of a1; the round ends
    const one = asRun('round-ack', [...start.slice(0, 3), b, start[3]!, { t: 'clock', to: 31 }, { t: 'resume' }, ack, { t: 'resume' }])
    expect(one.lines.slice(-3).map((l) => [l.saw.answer, l.saw.wrote.filter((w) => w.startsWith('send '))])).toEqual([['resumed: more to look at', ['send b1 stopped: past its life']], ['delivered', ['send a1 ended: delivered']], ['resumed', []]])
    expect(judge(one.c, one.lines)).toEqual([])
    expect(between(one.lines)).toEqual([])
    // the other order of the two sends: a1 is stopped for its life before its acknowledgement, and the finding stands beside the stop
    const other = asRun('round-ack-2', [...start, b, { t: 'clock', to: 31 }, { t: 'resume' }, ack, { t: 'resume' }])
    expect(judge(other.c, other.lines)).toEqual([])
    expect(record(other.c).end.sends.map((x) => x.retry)).toEqual(['stopped: past its life', 'stopped: past its life'])
    // a2 made again for a1 after a block that came and went; day 31; the round stops b1; the acknowledgement of a1 ends a2
    const blocked = (c.steps[0]!.do as Extract<Step, { t: 'stock' }>).stock, lifted = (c.steps[3]!.do as Extract<Step, { t: 'stock' }>).stock
    const again = asRun('round-again', [...start, { t: 'stock', stock: blocked }, { t: 'stock', stock: lifted }, { t: 'work' }, { t: 'work' }, { t: 'work' }, { t: 'work' }, b, { t: 'send', act: 'a2', contact: 'c-F', text: 'hi', again: 'a1' }, { t: 'clock', to: 31 }, { t: 'resume' }, ack, { t: 'resume' }, { t: 'resume' }])
    expect(record(again.c).end.sends.map((x) => [x.act, x.retry])).toEqual([['a1', 'stopped: blocked'], ['b1', 'stopped: past its life'], ['a2', 'stopped: another try was delivered']])
    expect(judge(again.c, again.lines)).toEqual([])
    // the round stops a1 for its life; a stock that blocks comes and its work is done before the round goes on: b1 is stopped by the stock
    const stock = asRun('round-stock', [...start, b, { t: 'clock', to: 31 }, { t: 'resume' }, { t: 'stock', stock: blocked }, { t: 'work' }, { t: 'work' }, { t: 'work' }, { t: 'resume' }])
    expect(record(stock.c).end.sends.map((x) => [x.act, x.retry])).toEqual([['a1', 'stopped: past its life'], ['b1', 'stopped: blocked']])
    expect(judge(stock.c, stock.lines)).toEqual([])
    // and a stop for its life that is really missing still fails: the rule without the life, expectations as it then does
    const off = record(one.c, { ...ALL, life: false }).lines
    expect(judge(bent(one.c, off), agree(off)).map((f) => f.what).some((w) => w.includes('is past its life at this resume and the durable state does not show the stop once') || w.includes('went out past the life of its send'))).toBe(true)
  })
  test('a stock that comes into place costs four: the stock, that it came into place, that its work is to do, and the head', () => {
    const l = record(the('pieces-stop')).lines[1]!
    expect([l.did.t, l.saw.wrote, l.more!.cost]).toEqual(['stock', ['stock 1', 'work on stock 1 to do'], 4])
  })
  test('the stock in work after a piece is the one named before it: a record in which the stock next in line is gone after a closing piece fails', () => {
    const raw = record(the('pieces-stop')).lines
    const k = raw.findIndex((l) => l.work?.before && l.work.next !== null && l.work.after?.rev === l.work.next)
    expect(k).toBeGreaterThan(-1)
    expect(between(raw)).toEqual([])
    const bent = raw.map((l, i) => (i === k ? { ...l, work: { ...l.work!, after: null } } : l))
    expect(between(bent).some((f) => f.includes('after the piece the stock in work is none'))).toBe(true)
  })
  test('a holder that is down says so before anything else, also while work on a stock is left: a pickup then is not held to "busy"', () => {
    const c = the('pieces-stop')
    const r = asRun('down-first', [...c.start.map((x) => x.do), c.steps[0]!.do, { t: 'restart' }, c.steps[1]!.do, { t: 'open', as: INSTALL }, { t: 'work' }, { t: 'work' }])
    expect(r.lines.find((l) => l.did.t === 'fetch')!.saw.answer).toBe('not open')
    expect(between(r.lines)).toEqual([])
    expect(judge(r.c, r.lines)).toEqual([])
  })
  test('a resume\'s round cut by a restart: after every step of every round that says there is more to look at, the holder goes down and is opened, and a round begun anew comes to its end', () => {
    let cuts = 0
    for (const c of whole) {
      const raw = inPieces(c).raw
      for (const [k, l] of raw.entries()) {
        if (l.saw.answer !== 'resumed: more to look at') continue
        // the state after this step: run the raw steps up to it again
        let st = empty()
        for (const x of raw.slice(0, k + 1)) st = apply(st, x.did, ALL, true).state
        if (!st.open || !st.install) continue
        st = inP([{ t: 'restart' }, { t: 'open', as: st.install }], st).state
        expect(st.tour, c.id).toBeNull()
        let answer = ''
        for (let n = 0; n < 50 && answer !== 'resumed' && !answer.startsWith('resumed in part'); n++) { const x = apply(st, { t: 'resume' }, ALL, true); st = x.state; answer = x.out.answer }
        expect(answer.startsWith('resumed') && answer !== 'resumed: more to look at', `${c.id}, cut at ${k}`).toBe(true)
        cuts++
      }
    }
    expect(cuts).toBeGreaterThan(15)
  })
  test('what a piece may change besides its unit, tried with records that are wrong: a piece for a key that changes the reason of a kept original, or gives a document its outcome; a piece for one original that changes the reason of another', () => {
    const c = the('pieces')
    const lines = record(c).lines
    const key = lines.findIndex((l) => l.part === 'step' && l.step === 3), orig = lines.findIndex((l) => l.part === 'step' && l.step === 4)
    const f2 = (c.start[4]!.do as Extract<Step, { t: 'fetch' }>).doc.digest
    const with_ = (k: number, f: (l: Line) => Line): string[] => between(lines.map((l, n) => (n === k ? f(l) : l)))
    expect(with_(key, (l) => ({ ...l, kept: { ...l.kept, reasons: [['f2', f2, 'no ground']] } }))).toEqual([expect.stringContaining('a piece that is not for what is kept changed the reason of a kept original')])
    expect(with_(key, (l) => ({ ...l, kept: { ...l.kept, outcomes: [{ digest: f2, outcome: 'taken' }] } }))).toEqual([expect.stringContaining('a piece that is not for what is kept gave a document its outcome')])
    expect(with_(orig, (l) => ({ ...l, kept: { ...l.kept, reasons: [['f2', f2, 'no ground']] } }))).toEqual([expect.stringContaining('the reason of another kept original changed')])
    // and the record reads a changed reason from the state
    const st = through(c.start.map((x) => x.do).filter((x) => x.t !== 'work')).state
    const other: State = JSON.parse(JSON.stringify(st)); other.held[1]!.why = 'no ground'
    expect(keptOf(st, other).reasons).toEqual([['f2', f2, 'no ground']])
  })
  test('the days are carried into a step made of its pieces, and the day an acknowledgement is owed from does not change afterwards', () => {
    const p = inPieces(the('scan'))
    expect(p.folded.find((l) => l.did.t === 'stock' && l.part === 'step')!.more!.owedAt).toEqual([{ digest: dig('doc', 'm1', 'hello', 1, 1), at: 0 }])
    const end = p.end
    const changed: State = JSON.parse(JSON.stringify(end)); changed.owed[0]!.at = 99
    expect(rows(end, changed)).toEqual([`GONE ack owed for ${end.owed[0]!.digest} to peer-1`])
  })
  test('the checks between the pieces, tried with records that are wrong: a pickup that did not wait, a message that went out while work was left, a piece that went two units on, a piece that stayed where it was, a write with too many rows, work left at the end', () => {
    const c = the('pieces')
    const lines = record(c).lines
    const at = (step: number): number => lines.findIndex((l) => l.part === 'step' && l.step === step)
    const change = (step: number, f: (l: Line) => Line): string[] => between(lines.map((l, k) => (k === at(step) ? f(l) : l)))
    expect(change(1, (l) => ({ ...l, saw: { ...l.saw, answer: 'taken' } }))[0]).toContain('the step did not wait: taken')
    expect(change(6, (l) => ({ ...l, saw: { ...l.saw, handed: [{ what: 'message', doc: 'D', to: 'peer-1' }] } }))[0]).toContain('a message went out while work on a stock was not done')
    expect(change(3, (l) => ({ ...l, work: { ...l.work!, after: { ...l.work!.after!, phase: 'kept', i: 1 } } }))[0]).toContain('went to kept 1, not to kept 0')
    expect(change(3, (l) => ({ ...l, work: { ...l.work!, after: l.work!.before } }))[0]).toContain('went to keys 0, not to kept 0')
    expect(change(4, (l) => ({ ...l, more: { ...l.more!, cost: 15 } }))[0]).toContain('a write that costs 15, and a write may cost 14')
    expect(between(lines.slice(0, at(9)))).toEqual(['at the end work on a stock is left', 'at the end a send that was kept is left'])
    // a send while work is left is kept or turned away, never made; and a kept send is not left at the end
    expect(change(2, (l) => ({ ...l, saw: { ...l.saw, answer: 'sent' } }))[0]).toContain('the send was neither kept nor turned away: sent')
    expect(change(2, (l) => ({ ...l, rows: [] }))[0]).toContain('the send was neither kept nor turned away')
    expect(between(lines.slice(0, at(10)))).toEqual(['at the end a send that was kept is left'])
    // the piece for a kept send makes that send and nothing else
    expect(change(10, (l) => ({ ...l, rows: l.rows.map((x) => (x === 'order a1 sent' ? 'order z9 sent' : x)) }))[0]).toContain('the piece stood at the kept send a1 and wrote [order z9 sent]')
    expect(change(10, (l) => ({ ...l, made: [] }))[0]).toContain('made or gave out something else')
  })
  test('the verdict for a run in pieces: the stop a stock owes must be written by the time its work is done, and by no other piece; with the stop taken away and every expectation bent it fails where the work on that stock ends', () => {
    const c = the('pieces-stop')
    const off = record(c, { ...ALL, stop: false }).lines
    expect(judge(bent(c, off), agree(off)).map((f) => `${f.step}: ${f.what}`)).toContain('5: the work on stock 2 is done, and the stop it owed is not written: send a1 stopped: blocked')
    const lines = record(c).lines
    const i = lines.findIndex((l) => l.part === 'step' && l.step === 7)
    const row = 'send a1 stopped: blocked'
    const extra = lines.map((l, k) => (k === i ? { ...l, saw: { ...l.saw, wrote: [row, ...l.saw.wrote] }, rows: [row, ...l.rows], stops: [{ act: 'a1', why: 'blocked' }] } : l))
    expect(judge(bent(c, extra), agree(extra)).map((f) => f.what)).toContain(`the durable state shows a stop the stock in work gives no reason for: ${row}`)
  })
})

describe('the rule: the views are functions of what was written', () => {
  test('after the whole case: one line out, delivered and ended, one line in, read', () => {
    expect(conversation(run(the('whole')).end, 'c-F')).toEqual([
      { way: 'out', id: 'a1', text: dig('text', 'hi'), delivered: true, retry: 'ended: delivered' },
      { way: 'in', id: pair('pair/1', 'm1'), text: dig('text', 'hello'), read: true },
    ])
  })
  test('after the case "stop": the first line stopped with its reason and delivered by the late acknowledgement, the second running on the new channel', () => {
    const v = run(the('stop'))
    expect(conversation(v.end, 'c-F').map((l) => [l.id, l.delivered, l.retry])).toEqual([['a1', true, 'stopped: the channel has ended'], ['a2', false, 'running']])
    expect(sent(v.end).map((s) => [s.act, s.label, s.target])).toEqual([['a1', 'pair/1', 'peer-1'], ['a2', 'pair/2', 'peer-2']])
  })
  test('after the case "stop-gone": the contact has no conversation any more, and the send is still to be seen with its stop and its finding', () => {
    const v = run(the('stop-gone'))
    expect(conversation(v.end, 'c-F')).toEqual([])
    expect(sent(v.end)).toEqual([{ act: 'a1', contact: 'c-F', label: 'pair/1', target: 'peer-1', delivered: true, retry: 'stopped: the contact is gone' }])
  })
  test('a state is not changed by a step: the rule gives a new one', () => {
    const st = empty(); const before = JSON.stringify(st)
    apply(st, { t: 'open', as: { installation: 'i', admission: 'a', generation: 1, role: 'main' } })
    expect(JSON.stringify(st)).toBe(before)
  })
})

describe('the page', () => {
  test('the record of OWN.md is the one the run gives, with every case in it', () => {
    const page = readFileSync(new URL('../src/lab/own-devices/OWN.md', import.meta.url), 'utf8')
    const [, inPage] = page.split('<!-- record -->')
    const t = table()
    expect(inPage?.split('<!-- /record -->')[0]?.trim()).toBe(t.trim())
    for (const id of Object.keys(REQUIRED)) expect(page).toContain(`### ${id}\n`)
  })
})
