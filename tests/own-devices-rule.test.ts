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
  // (14 characters of the digest tell two million states apart and keep the index small)
  size = explore((text) => createHash('sha1').update(text).digest('base64').slice(0, 14), (s, next) => {
    // 1, directed: the phone took the message over (its line stands, nothing of it is open, its log holds the envelope),
    // and the laptop learned all the phone knows and applied it
    if (!s.gone && s.T.line && !s.T.noEntry && s.T.applied.length === s.T.known.length && s.T.known.every((e) => s.L.applied.includes(e))) {
      count('1 followed')
      if (s.L.line !== s.T.line || s.L.mark !== s.T.mark) fail('1', s)
    }
    // 2
    if (has(s.L.applied, 'taken') && !has(s.L.applied, 'read')) {
      count('2 taken only')
      if (s.L.mark) fail('2', s)
      if (!s.L.line) count('2 taken applied, no line')   // the laptop does not hold the message (break a on the phone), or has it in the inbox
    }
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
    const a = s.atLoss!
    // sure: the laptop held it, the carrier held a copy, or one waited at the friend. Open: only a second offer of the
    // friend could bring it, and an acknowledgement of the phone was on its way: whichever comes first decides.
    const sure = a.laptopHolds || a.copy || a.waitsAtFriend || (a.friendMayOffer && !a.ackOnTheWay)
    const open = !sure && a.friendMayOffer && a.ackOnTheWay
    count(sure ? '6 sure' : open ? `6 open, ${s.L.line ? 'there' : 'missing'}` : '6 lost')
    if (!open && s.L.line !== sure) fail('6', s)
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
  test('2 taken over is not read: applying `taken` sets no mark; and a laptop that does not hold the message shows no line for it', () => {
    expect(seen['2 taken only']).toBeGreaterThan(0)
    expect(seen['2 taken applied, no line']).toBeGreaterThan(0)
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
  test('6 after the phone is gone: the message reaches the laptop when, at that moment, the laptop held it, the carrier held a copy, one waited at the friend, or the friend could offer again and no acknowledgement of the phone was on its way; with one on its way, the order decides; otherwise it is lost', () => {
    expect(seen['6 sure']).toBeGreaterThan(0)
    expect(seen['6 lost']).toBeGreaterThan(0)
    // where only a second offer could bring it and an acknowledgement of the phone was on its way, both ends occur
    expect(seen['6 open, there']).toBeGreaterThan(0)
    expect(seen['6 open, missing']).toBeGreaterThan(0)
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
