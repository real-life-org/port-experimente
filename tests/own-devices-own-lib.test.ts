// own-devices: the whole run of the model, tried against the published
// library (own-devices/OWN.md, "against the published library"). What each
// step comes to is fixed here before the run; an exception in the run is an
// error of the bench and fails the file.
import { beforeAll, describe, expect, test } from 'vitest'
import { readFileSync } from 'node:fs'
import { CASES } from '../src/lab/own-devices/own-cases'
import { run } from '../src/lab/own-devices/own-run'
import { after, compare, compared, libTable, type Compared, type LibLine, type Verdict } from '../src/lab/own-devices/own-lib'

const F: Verdict = 'fulfilled', N: Verdict = 'not executable there'
/** per step of the whole run: the verdict, and the observations that must have been made and found the same */
const EXPECTED: Array<[Verdict, string[]]> = [
  [N, []],                                                                   // made as a following device
  [N, []],                                                                   // the stock
  [N, ['answer: sent', 'handed: message d["message","a1","peer-1"] → peer-1', 'wrote: send a1']],
  [N, ['answer: delivered', 'handed: nothing', 'wrote: send a1 ended: delivered']],
  [N, ['answer: taken', 'handed: ack for d["doc","m1","hello",1,1] → peer-1', 'wrote: done ["pair/1","m1"]']],
  [N, []], [N, []], [N, []],                                                 // the three answers to releases
  [N, []],                                                                   // the mark of reading
  [F, ['answer: down']],
  [F, ['answer: not open', 'handed: nothing']],
  [F, ['answer: opened']],
  [N, ['answer: resumed', 'handed: ack for d["doc","m1","hello",1,1] → peer-1']],
  [N, []],
]

let c: { steps: Compared[], lib: LibLine[], unknown: string[], after: string[] }
beforeAll(async () => { c = await compared() }, 60_000)

describe('the whole run at the published library', () => {
  test('every step of the whole run was tried, in its order', () => {
    const whole = CASES.find((x) => x.id === 'whole')!
    expect(c.steps.map((s) => s.did)).toEqual(whole.steps.map((s) => s.do))
    expect(c.lib.map((l) => l.step)).toEqual(whole.steps.map((_, i) => i))
  })
  test('each step comes to the verdict fixed for it, with exactly the observations fixed for it', () => {
    expect(c.steps.map((s) => [s.verdict, s.aspects.filter((a) => a.verdict === 'fulfilled').map((a) => `${a.what}: ${a.model}`)])).toEqual(EXPECTED)
  })
  test('nothing differs: where the library can run a step of the whole run, it does what the model says', () => {
    expect(c.steps.flatMap((s) => s.aspects.filter((a) => a.verdict === 'differs').map((a) => `${s.step} ${a.what}: ${a.model} / ${a.lib}`))).toEqual([])
  })
  test('every "no way" has its reason, and every step that was run has a call at the laptop holder', () => {
    for (const s of c.steps) for (const a of s.aspects) if (a.verdict === N) expect(a.why, `${s.step} ${a.model}`).toBeTruthy()
    const laptop = c.lib.map((l) => l.calls.filter((k) => k.on === 'laptop').map((k) => k.call))
    expect(laptop).toEqual([[], [], ['sendMessage'], ['receive', 'deliveryStatus'], ['receive', 'inbox'], [], [], [], [], ['close'], ['sendMessage'], ['createHolder over the same store'], ['resume'], []])
    expect(c.lib[10]!.calls[0]!.gave).toBe('threw: the holder was closed')
    expect(c.lib[1]!.calls.map((k) => [k.on, k.gave])).toEqual([['bench', 'applied']])
  })
  test('every real digest and key was put into the model\'s names', () => {
    expect(c.unknown).toEqual([])
  })
  test('after "delivered" the message is not handed out again, and a record in which it is fails that', () => {
    expect(c.after).toEqual([])
    const bad: LibLine[] = JSON.parse(JSON.stringify(c.lib))
    bad[12]!.handed!.unshift({ what: 'message', doc: 'd["message","a1","peer-1"]', to: 'peer-1' })
    expect(after(bad)).toEqual(['step 12: message d["message","a1","peer-1"] → peer-1 was handed out after it was delivered'])
  })
})

describe('the comparison, tried with records that are wrong', () => {
  const model = run(CASES.find((x) => x.id === 'whole')!).lines
  const verdictOf = (step: number, change: (l: LibLine) => void): Compared => { const l: LibLine = JSON.parse(JSON.stringify(c.lib[step])); change(l); return compare(model[step]!, l) }
  test('another answer differs', () => {
    expect(verdictOf(2, (l) => { l.answer = 'refused: unknown-contact' }).verdict).toBe('differs')
    expect(verdictOf(9, (l) => { l.answer = 'still open' }).verdict).toBe('differs')
  })
  test('a hand-over too many, one too few and two in each other\'s place differ', () => {
    expect(verdictOf(12, (l) => { l.handed!.push({ what: 'message', doc: 'd["message","a1","peer-1"]', to: 'peer-1' }) }).verdict).toBe('differs')
    expect(verdictOf(4, (l) => { l.handed = [] }).verdict).toBe('differs')
    expect(verdictOf(2, (l) => { l.handed![0]!.to = 'a key that is not the friend\'s' }).verdict).toBe('differs')
  })
  test('a row that is looked for and not seen differs; a row there is no way to see does not become "fulfilled" by being claimed', () => {
    expect(verdictOf(2, (l) => { l.rows = [] }).verdict).toBe('differs')
    const claimed = verdictOf(2, (l) => { l.rows.push('entry 1 sent') })
    expect(claimed.aspects.find((a) => a.model === 'entry 1 sent')!.verdict).toBe(N)
  })
  test('a step with no answer seen is not fulfilled', () => {
    expect(verdictOf(11, (l) => { delete l.answer }).verdict).toBe(N)
  })
})

describe('the page', () => {
  test('the comparison in OWN.md is the one the run gives', async () => {
    const page = readFileSync(new URL('../src/lab/own-devices/OWN.md', import.meta.url), 'utf8')
    expect(page.split('<!-- lib -->')[1]?.split('<!-- /lib -->')[0]?.trim()).toBe((await libTable()).trim())
  }, 60_000)
})
