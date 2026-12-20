// own-devices, a device that answers for its own work: the cases against the
// rule (own-devices/OWN.md). Every case passes with every check in place, by
// its record; with one check taken away, the case named for it fails at the
// step, in the field and with the value named for it; and the verdict itself
// is tried with records that were damaged on purpose.
import { describe, expect, test } from 'vitest'
import { readFileSync } from 'node:fs'
import { ALL, apply, conversation, dig, empty, sent, type State, type Step } from '../src/lab/own-devices/own-rule'
import { CASES, MUTATIONS, type Case } from '../src/lab/own-devices/own-cases'
import { judge, record, run } from '../src/lab/own-devices/own-run'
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

describe('the verdict, tried with records that are wrong', () => {
  const whole = the('whole')
  const a1 = `message ${dig('message', 'a1', 'peer-1')} → peer-1`
  test('a case cut down to its first step fails: its transitions are not carried', () => {
    const cut = { ...whole, steps: whole.steps.slice(0, 1) }
    const v = run(cut)
    expect(v.passed).toBe(false)
    expect(v.faults.map((f) => f.what)).toContain('no step carries the transition "again"')
    expect(v.faults).toHaveLength(Object.keys(whole.needs).length - 1)
  })
  test('a step that names a transition the case does not need fails, and so does a case that needs none', () => {
    const c = the('role')
    expect(run({ ...c, steps: c.steps.map((s, i) => (i === 0 ? { ...s, the: 'something' } : s)) }).faults.map((f) => f.what)).toEqual(['no step carries the transition "refused"', 'a step names the transition "something", which the case does not need'])
    expect(run({ ...c, needs: {}, steps: c.steps.map(({ the: _, ...s }) => s) }).faults.map((f) => f.what)).toEqual(['the case names no transition it is about'])
  })
  test('a start that does not go as written fails the case at the start', () => {
    const c = the('two-sends')
    const v = run({ ...c, start: c.start.filter((_, i) => i !== 1) })      // the stock is left out
    expect(v.first).toMatchObject({ part: 'start', step: 1 })
    expect(v.first?.what).toContain('refused: unknown-contact')
  })
  test('a message handed out again after its acknowledgement was answered "delivered" fails, also where the expectation was bent to allow it', () => {
    const { lines } = record(whole)
    const resume = lines.find((l) => l.part === 'step' && l.did.t === 'resume')!
    resume.saw = { ...resume.saw, handed: [a1, ...resume.saw.handed] }
    resume.expected = { ...resume.saw }
    expect(judge(whole, lines).map((f) => [f.step, f.what])).toEqual([[12, `a message was handed out that was delivered: ${a1}`]])
  })
  test('a message handed out again after a write said its send was stopped fails in the same way', () => {
    const c = the('stop-block')
    const { lines } = record(c)
    const resume = lines.find((l) => l.part === 'step' && l.did.t === 'resume')!
    resume.saw = { ...resume.saw, handed: [a1] }
    resume.expected = { ...resume.saw }
    expect(judge(c, lines).map((f) => f.what)).toEqual([`a message was handed out that was stopped: ${a1}`])
  })
  test('an acknowledgement that is owed may still go out after the send was delivered (the control: the unbent record passes)', () => {
    const { lines } = record(whole)
    expect(lines.find((l) => l.did.t === 'resume')!.saw.handed.some((h) => h.startsWith('ack for '))).toBe(true)
    expect(judge(whole, lines)).toEqual([])
  })
  test('a record that says it wrote where nothing durable changed fails, and so does one that changed and says nothing', () => {
    const a = record(whole).lines
    a[1] = { ...a[1]!, changed: false }
    expect(judge(whole, a).map((f) => f.what)).toEqual(['rows were written and the durable state did not change'])
    const b = record(whole).lines
    b[6] = { ...b[6]!, changed: true }
    expect(judge(whole, b).map((f) => f.what)).toEqual(['the durable state changed and no row was written'])
  })
  test('two pickups in each other\'s place, a step left out and a step twice all fail', () => {
    const swapped = record(whole).lines
    const s3 = swapped[3]!.saw, s4 = swapped[4]!.saw
    swapped[3] = { ...swapped[3]!, saw: s4 }; swapped[4] = { ...swapped[4]!, saw: s3 }
    expect(judge(whole, swapped).map((f) => f.step)).toEqual([3, 4])
    const short = record(whole).lines.filter((_, i) => i !== 5)
    expect(judge(whole, short).map((f) => f.what)).toContain('the record has 13 lines for 14 steps')
    const twice = record(whole).lines; twice.splice(5, 0, twice[5]!)
    expect(judge(whole, twice).map((f) => f.what)).toContain('the record has 15 lines for 14 steps')
  })
  test('two sends open, one acknowledged: after the restart exactly the other goes (the control for the rule above)', () => {
    const v = run(the('two-sends'))
    expect(stepsOf(v)[0]!.saw.handed).toEqual([`message ${dig('message', 'a2', 'peer-1')} → peer-1`])
    expect(sent(v.end).map((s) => [s.act, s.delivered, s.retry])).toEqual([['a1', true, 'ended: delivered'], ['a2', false, 'running']])
  })
})

describe('the rule: what stands in the state, by identity', () => {
  test('whole: the finding at place 2 names the send a1 and the acknowledgement of pickup f1; the line received names its original', () => {
    const v = run(the('whole'))
    const ack = dig('ack', 'a1', 1), doc = dig('doc', 'm1', 'hello', 1, 1)
    expect(v.end.entries).toEqual([
      { kind: 'sent', place: 1, act: 'a1', digest: dig('message', 'a1', 'peer-1'), mid: dig('mid', 'a1'), label: 'pair/1', text: dig('text', 'hi') },
      { kind: 'finding', place: 2, ref: dig('message', 'a1', 'peer-1'), act: 'a1', quittance: ack, label: 'pair/1', by: 'inst-L' },
      { kind: 'got', place: 3, digest: doc, mid: 'm1', label: 'pair/1', text: dig('text', 'hello'), original: doc },
      { kind: 'read', place: 4, act: 'a2', lines: [doc] },
    ])
    expect(v.end.contents).toEqual([dig('text', 'hi'), ack, dig('text', 'hello'), doc])
    expect(v.end.tasks).toEqual([])
    expect(v.end.owed).toEqual([{ digest: doc, to: 'peer-1' }])
  })
  test('peer: nothing of the refused message stands, the two acknowledgements are facts with their originals, and the send still runs', () => {
    const v = run(the('peer'))
    expect(v.end.entries.map((e) => e.kind)).toEqual(['sent', 'fact', 'fact'])
    expect(v.end.entries.slice(1)).toEqual([
      { kind: 'fact', place: 2, ref: dig('message', 'a1', 'peer-1'), quittance: 'd(ack by G)', label: 'pair/2', by: 'inst-L' },
      { kind: 'fact', place: 3, ref: 'd(a send of the sister)', quittance: 'd(ack of the sister\'s)', label: 'pair/1', by: 'inst-L' },
    ])
    expect(v.end.done).toEqual({})
    expect(v.end.earned).toEqual([])
    expect(v.end.owed).toEqual([])
    expect(sent(v.end)).toEqual([{ act: 'a1', contact: 'c-F', label: 'pair/1', target: 'peer-1', delivered: false, retry: 'running' }])
  })
  test('not-released and no-ground: what was kept stands with its pickup and its reason, nothing is completed, shown or owed as an acknowledgement', () => {
    for (const [id, whys] of [['not-released', ['not released', 'not released']], ['no-ground', ['no ground', 'the phone\'s']]] as const) {
      const v = run(the(id))
      expect(v.end.held.map((h) => [h.fetch, h.why])).toEqual([['f1', whys[0]], ['f2', whys[1]]])
      expect([v.end.entries, v.end.owed, v.end.done, v.end.seen]).toEqual([[], [], {}, {}])
    }
  })
  test('blocked: one completion with the first body, no entry, and after the block is lifted still none', () => {
    const v = run(the('blocked'))
    expect(v.end.done).toEqual({ 'pair/1|m1': dig('body', 'hello') })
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
    expect(apply(r.state, { t: 'resume' }).out.handed.filter((h) => h.startsWith('message '))).toEqual([])
  })
})

describe('the rule: the views are functions of what was written', () => {
  test('after the whole case: one line out, delivered and ended, one line in, read', () => {
    expect(conversation(run(the('whole')).end, 'c-F')).toEqual([
      { way: 'out', id: 'a1', text: dig('text', 'hi'), delivered: true, retry: 'ended: delivered' },
      { way: 'in', id: 'pair/1|m1', text: dig('text', 'hello'), read: true },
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
    expect(inPage?.split('<!-- /record -->')[0]?.trim()).toBe(table().trim())
    for (const c of CASES) expect(table()).toContain(`### ${c.id}\n`)
  })
})
