// The rule of own-devices/rule.ts over every state it can reach: what must
// hold in each of them (own-devices/MESSAGES.md, "What holds"). One pass
// visits every state; the tests read what it counted and what it found
// broken. Verdicts are collected during the pass and judged after it.
import { createHash } from 'node:crypto'
import { beforeAll, describe, expect, test } from 'vitest'
import { explore, holds, type State } from '../src/lab/own-devices/rule'

const kind = (id: string): string => id.slice(2)
const has = (list: string[], k: string): boolean => list.some((e) => kind(e) === k)
const at = (s: State, id: string): number => s.phoneWrote.indexOf(id)
const brief = (s: State): string => JSON.stringify(s).slice(0, 700)

const broken: Record<string, string[]> = {}
const seen: Record<string, number> = {}
const fail = (rule: string, s: State): void => { (broken[rule] ??= []).length < 3 && broken[rule]!.push(brief(s)) }
const count = (what: string): void => { seen[what] = (seen[what] ?? 0) + 1 }
let size = { states: 0, canEnd: 0 }

beforeAll(() => {
  size = explore((text) => createHash('sha1').update(text).digest('base64'), (s, next) => {
    // 1, directed: the laptop learned all the phone knows and applied it, nothing waits in an inbox, and no accept is without its entry
    if (!s.gone && s.T.known.length > 0 && s.T.known.every((e) => s.L.applied.includes(e)) && s.T.applied.length === s.T.known.length && !s.T.inbox && !s.L.inbox && !s.T.noEntry) {
      count('1 followed')
      if (s.L.line !== s.T.line || s.L.mark !== s.T.mark) fail('1', s)
    }
    // 2
    if (s.L.line && has(s.L.applied, 'taken') && !has(s.L.applied, 'read')) { count('2 taken only'); if (s.L.mark) fail('2', s) }
    // 3: no step brings a message taken over back into the inbox, lifts a mark or removes a line
    for (const { step, to } of next) for (const x of ['T', 'L'] as const) {
      // (an accept that breaks off before the device looked at its log leaves the message in the inbox: break a)
      if (has(s[x].applied, 'taken') && step !== `${x}.accept!`) { count('3 after taken'); if (to[x].inbox) fail('3 inbox', to) }
      if (s[x].mark && !to[x].mark) fail('3 mark', to)
      if (s[x].line && !to[x].line) fail('3 line', to)
    }
    // 9: where only the phone's going is left, the friend holds an acknowledgement
    if (next.length === 1 && next[0]!.step === 'T.gone') { count('9 only going left'); if (s.b.confirmed.length === 0) fail('9', s) }
    if (next.length > 0) return
    // ---- the ends
    count('ends')
    if (!s.gone) fail('an end with the phone still there', s)
    // 5
    if (s.L.lining !== null || s.L.applied.length !== s.L.known.length || s.L.inbox) fail('5', s)
    // 6
    const could = s.atLoss!.laptopHolds || s.atLoss!.copy || s.atLoss!.friendCanOffer
    count(could ? '6 could' : '6 could not')
    if (s.L.line !== could) fail('6', s)
    if (holds(s.L) && !s.L.line) fail('6 holds', s)
    if (!s.L.line && s.b.confirmed.length === 0 && s.b.again) count('6 offered twice, none acknowledged, lost')
    // 7
    if (!s.removed || s.hint === null) fail('8 removed', s)
    if (!s.L.line && s.phoneTookAfter !== null) {
      count('7 missing')
      const after = s.hint === 'never' || at(s, s.hint!) <= (s.phoneTookAfter === '' ? -1 : at(s, s.phoneTookAfter))
      // the phone's accept broke off before its entry: the entry is missing, or was written later than the accept
      const brokeOff = s.T.noEntry || s.phoneWrote[(s.phoneTookAfter === '' ? -1 : at(s, s.phoneTookAfter)) + 1] !== 'T.received'
      if (!after) { count('7 hint too late'); if (!brokeOff) fail('7', s) }
    }
    // 8
    if (!s.replied || !s.b.replyTaken) fail('8', s)
  })
}, 600_000)

describe('one message, two devices: every reachable state', () => {
  test('the state space is finite, and from every state a run can end', () => {
    expect(size.states).toBeGreaterThan(1000)
    expect(size.canEnd).toBe(size.states)
    expect(broken['an end with the phone still there']).toBeUndefined()
  })
  test('1 one conversation: a laptop that learned and applied all the phone knows shows the phone\'s line and mark', () => {
    expect(seen['1 followed']).toBeGreaterThan(0)
    expect(broken['1']).toBeUndefined()
  })
  test('2 taken over is not read', () => {
    expect(seen['2 taken only']).toBeGreaterThan(0)
    expect(broken['2']).toBeUndefined()
  })
  test('3 read stays read, taken stays taken', () => {
    expect(seen['3 after taken']).toBeGreaterThan(0)
    expect([broken['3 inbox'], broken['3 mark'], broken['3 line']]).toEqual([undefined, undefined, undefined])
  })
  test('5 a break heals: at every end nothing is half done on the laptop', () => {
    expect(seen['ends']).toBeGreaterThan(0)
    expect(broken['5']).toBeUndefined()
  })
  test('6 after the phone is gone the message is on the laptop exactly when, at that moment, the laptop held it, the carrier held a copy, or the friend could offer it once more', () => {
    expect(seen['6 could']).toBeGreaterThan(0)
    expect(seen['6 could not']).toBeGreaterThan(0)
    expect([broken['6'], broken['6 holds']]).toEqual([undefined, undefined])
    // the run the first sketch judged wrongly: offered twice, the phone took both, went before any acknowledgement
    expect(seen['6 offered twice, none acknowledged, lost']).toBeGreaterThan(0)
  })
  test('7 the hint: a message missing on the laptop was taken by the phone after the entry the hint names; the counter-case exists, and only after an accept that broke off before its entry', () => {
    expect(seen['7 missing']).toBeGreaterThan(0)
    expect(seen['7 hint too late']).toBeGreaterThan(0)
    expect(broken['7']).toBeUndefined()
  })
  test('8 no lock: every run ends with the phone removed, the hint shown, the answer written and taken by the friend', () => {
    expect([broken['8 removed'], broken['8']]).toEqual([undefined, undefined])
  })
  test('9 the friend sees a delivery: where only the phone\'s going is left, the friend took an acknowledgement', () => {
    expect(seen['9 only going left']).toBeGreaterThan(0)
    expect(broken['9']).toBeUndefined()
  })
})
