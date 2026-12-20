// own-devices, a device that answers for its own work: the cases against the
// rule (own-devices/OWN.md). Every case passes with every check in place, by
// its record; and with one check taken away, the case named for it fails at
// the step named for it, for the reason named for it.
import { describe, expect, test } from 'vitest'
import { readFileSync } from 'node:fs'
import { ALL, apply, conversation, dig, empty } from '../src/lab/own-devices/own-rule'
import { CASES, MUTATIONS } from '../src/lab/own-devices/own-cases'
import { run } from '../src/lab/own-devices/own-run'
import { table } from '../src/lab/own-devices/write-own'

describe('the rule: every case, by its record', () => {
  for (const c of CASES) {
    test(`${c.id}: ${c.about}`, () => {
      const v = run(c)
      expect(v.first, v.first ? `step ${v.first.step}: ${v.first.what}` : '').toBeUndefined()
      expect(v.lines).toHaveLength(c.steps.length)
      expect(v.lines.filter((l) => l.the).length).toBeGreaterThan(0)
    })
  }
  test('the cases are told apart by id, and every check has a mutation', () => {
    expect(new Set(CASES.map((c) => c.id)).size).toBe(CASES.length)
    expect(MUTATIONS.map((m) => m.without).sort()).toEqual(Object.keys(ALL).sort())
  })
})

describe('the rule: a check taken away', () => {
  for (const m of MUTATIONS) {
    test(`without "${m.without}" the case "${m.case}" fails first at step ${m.step}, where the answer is "${m.then}"`, () => {
      const c = CASES.find((x) => x.id === m.case)
      expect(c).toBeDefined()
      const v = run(c!, { ...ALL, [m.without]: false })
      expect(v.passed).toBe(false)
      expect(v.first?.step).toBe(m.step)
      expect(v.lines[m.step]!.saw.answer).toBe(m.then)
      // and with the check in place the same case passes: the failure is the check's
      expect(run(c!).passed).toBe(true)
    })
  }
  test('without the role the phone\'s act has its effect: a send is written and a document goes to the carrier (the control for the case "role")', () => {
    const c = CASES.find((x) => x.id === 'role')!
    const v = run(c, { ...ALL, role: false })
    expect(v.lines[0]!.saw).toEqual({ answer: 'done', wrote: ['send phone-work trust'], handed: ['trust → the-peer'] })
    expect(v.lines[1]!.saw.handed).toEqual(['trust → the-peer'])
  })
})

describe('the rule: the conversation is a function of what was written', () => {
  test('after the whole case: one line out, delivered and ended, one line in, read', () => {
    const v = run(CASES.find((x) => x.id === 'whole')!)
    expect(conversation(v.end, 'c-F')).toEqual([
      { way: 'out', id: 'a1', text: dig('text', 'hi'), delivered: true, retry: 'ended: delivered' },
      { way: 'in', id: 'pair/1|m1', text: dig('text', 'hello'), read: true },
    ])
  })
  test('after the case "stop": the first line stopped with its reason and delivered by the late acknowledgement, the second running', () => {
    const v = run(CASES.find((x) => x.id === 'stop')!)
    expect(conversation(v.end, 'c-F').map((l) => [l.id, l.delivered, l.retry])).toEqual([['a1', true, 'stopped: the channel has ended'], ['a2', false, 'running']])
  })
  test('a state is not changed by a step: the rule gives a new one', () => {
    const st = empty(); const before = JSON.stringify(st)
    apply(st, { t: 'open', as: { installation: 'i', admission: 'a', generation: 1, role: 'main' } })
    expect(JSON.stringify(st)).toBe(before)
  })
})

describe('the page', () => {
  test('the table of OWN.md is the one the record gives', () => {
    const page = readFileSync(new URL('../src/lab/own-devices/OWN.md', import.meta.url), 'utf8')
    const [, inPage] = page.split('<!-- record -->')
    expect(inPage?.split('<!-- /record -->')[0]?.trim()).toBe(table().trim())
  })
})
