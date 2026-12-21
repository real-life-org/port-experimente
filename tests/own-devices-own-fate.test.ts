// A write and what became of it (src/lab/own-devices/own-fate.ts, OWN.md rule 13).
import { describe, expect, test } from 'vitest'
import { CASES } from '../src/lab/own-devices/own-cases'
import { attempt, commit, device, GUARDS, plan, runAll, type Attempt, type Device, type Do, type Fate } from '../src/lab/own-devices/own-fate'
import { dig, durable, empty, type Hand, type Offer, type Step, type Stock } from '../src/lab/own-devices/own-rule'
import { inPieces, record, unitOf } from '../src/lab/own-devices/own-run'

const the = (id: string) => CASES.find((c) => c.id === id)!
/** every step of a case with the work in pieces, the start's too */
const stepsOf = (id: string): Step[] => { const c = the(id); return (c.pieces ? record(c).lines : inPieces(c).raw).map((l) => l.did) }
const sawOf = (id: string) => { const c = the(id); return (c.pieces ? record(c).lines : inPieces(c).raw).map((l) => l.saw) }
const fresh = (): Device => device(empty())
const go = (dev: Device, ...steps: Array<Do | { do: Do, fate: Fate }>) => runAll(steps, dev)
const last = (r: { as: Attempt[] }): Attempt => r.as.at(-1)!
const same = (a: Offer, b: Offer): boolean => a.what === b.what && a.doc === b.doc && a.to === b.to && a.n === b.n
const hand = (o: Offer): Hand => ({ what: o.what, doc: o.doc, to: o.to })
/** a resume's whole round */
const round = (dev: Device): Device => { for (let n = 0; n < 50; n++) { const r = attempt(dev, { t: 'resume' }); dev = r.dev; if (r.a.saw.answer !== 'resumed: more to look at') return dev } throw new Error('a round without an end') }

const INSTALL = { installation: 'inst-L', admission: 'adm-1', generation: 1, role: 'following' as const }
const start = stepsOf('pieces-stop').slice(0, 4)            // made, stock 1, its work, send a1
const a1: Hand = { what: 'message', doc: dig('message', 'a1', 'peer-1'), to: 'peer-1' }
const blocked = (stepsOf('pieces-stop')[4] as Extract<Step, { t: 'stock' }>).stock
const lifted = (stepsOf('pieces-stop')[7] as Extract<Step, { t: 'stock' }>).stock
const ackOfA1 = stepsOf('pieces-stop')[13]!

describe('a write and its fate', () => {
  test('with every write written the device is the rule: every case, step for step', () => {
    for (const c of CASES) {
      const r = runAll(stepsOf(c.id), fresh())
      expect(r.as.map((a) => a.saw), c.id).toEqual(sawOf(c.id))
      // the head went up by one for each write, and for nothing else
      expect(r.dev.head, c.id).toBe(r.as.filter((a) => a.saw.wrote.length).length)
    }
  })

  // At every step of every case that writes: the write fails, or its answer does not come and it is not there.
  // The holder is told nothing was written, or reads that; nothing durable changed and nothing was given out;
  // the step done anew is the step as it was, and the rest of the run is the run. A call at the carrier that
  // was made is not made again: its note alone is written.
  test.each(['failed', 'lost, not written'] as Fate[])('%s, at every write of every case: nothing changed, and the step done anew gives the run as it was', (fate) => {
    let n = 0
    for (const c of CASES) {
      const steps = stepsOf(c.id)
      const whole = runAll(steps, fresh())
      for (const [k, a] of whole.as.entries()) {
        if (a.fate === null) continue
        n++
        const before = runAll(steps.slice(0, k), fresh()).dev
        const t = attempt(before, steps[k]!, fate)
        const at = `${c.id} ${k}`
        expect(t.a.committed, at).toBe(false)
        expect(durable(t.dev.st), at).toBe(durable(before.st))
        expect([t.dev.head, t.dev.receipt], at).toEqual([before.head, before.receipt])
        expect([t.a.saw.wrote, t.a.saw.handed], at).toEqual([[], []])
        // nothing new can be carried
        expect(t.dev.st.offers.every((o) => before.st.offers.some((x) => same(o, x))), at).toBe(true)
        const call = a.saw.called ?? []
        expect(t.a.saw.called ?? [], at).toEqual(call)
        let dev = t.dev
        if (fate !== 'failed' || call.length) {
          const cl = attempt(dev, { t: 'clear' })
          expect(cl.a.saw.answer, at).toBe(call.length ? 'cleared: it was not written; the note: noted' : 'cleared: it was not written')
          expect(cl.a.saw.called ?? [], at).toEqual([])
          dev = cl.dev
        }
        if (!call.length) { const again = attempt(dev, steps[k]!); expect(again.a.saw, at).toEqual(a.saw); dev = again.dev }
        const rest = runAll(steps.slice(k + 1), dev)
        expect(rest.as.map((x) => x.saw), at).toEqual(whole.as.slice(k + 1).map((x) => x.saw))
        expect(durable(rest.dev.st), at).toBe(durable(whole.dev.st))
        expect(rest.dev.st.offers, at).toEqual(whole.dev.st.offers)
      }
    }
    expect(n).toBeGreaterThan(300)
  })

  // The answer does not come and the write is there. The holder sees what it sees when it is not there. It reads
  // the head and finds its write; what is durable is what the step wrote; of what the plan would have given out
  // nothing can be carried, then or later; what is still owed goes out anew with a higher number.
  test('lost, written, at every write of every case: the holder sees the same, reads that it was written, and nothing of the plan is given out', () => {
    let n = 0, lost = 0
    for (const c of CASES) {
      const steps = stepsOf(c.id)
      const whole = runAll(steps, fresh())
      for (const [k, a] of whole.as.entries()) {
        if (a.fate === null) continue
        n++
        const at = `${c.id} ${k}`
        const before = runAll(steps.slice(0, k), fresh()).dev
        const after = attempt(before, steps[k]!).dev
        const t = attempt(before, steps[k]!, 'lost, written')
        expect(t.a.saw, at).toEqual(attempt(before, steps[k]!, 'lost, not written').a.saw)
        expect(t.a.committed, at).toBe(true)
        // nothing else is done before it is cleared
        for (const other of [steps[k]!, { t: 'resume' }, { t: 'work' }, { t: 'fetch', fetch: 'f-x', doc: { kind: 'other', digest: 'd-x', toKey: 'own-1', fromKey: 'peer-1' } }] as Step[]) {
          const o = attempt(t.dev, other)
          expect(o.a.saw, at).toEqual({ answer: 'unsure: a write is to be cleared first', wrote: [], handed: [] })
          expect(o.dev, at).toEqual(t.dev)
        }
        const cl = attempt(t.dev, { t: 'clear' })
        expect(cl.a.saw, at).toEqual({ answer: 'cleared: it was written', wrote: [], handed: [] })
        expect(durable(cl.dev.st), at).toBe(durable(after.st))
        expect(cl.dev.head, at).toBe(after.head)
        const gone = after.st.offers.filter((o) => !before.st.offers.some((x) => same(o, x)))
        expect(cl.dev.st.offers, at).toEqual(after.st.offers.filter((o) => !gone.some((x) => same(o, x))))
        for (const o of gone) {
          lost++
          const cr = attempt(cl.dev, { t: 'carry', hand: hand(o), n: o.n, answer: 'took' })
          expect(cr.a.saw.called ?? [], at).toEqual([])
          expect(cr.a.saw.wrote, at).toEqual([])
        }
        // a round later: the number that was counted and never given out is not given out
        if (cl.dev.st.open) for (const o of round(cl.dev).st.offers) expect(gone.some((x) => same(o, x)), at).toBe(false)
      }
    }
    expect(n).toBeGreaterThan(300)
    expect(lost).toBeGreaterThan(100)
  })

  test('a send whose answer did not come: read, not sent again; its message goes out anew as a second attempt, never as the first', () => {
    const r = go(fresh(), ...start.slice(0, 3), { do: start[3]!, fate: 'lost, written' }, { t: 'clear' })
    expect(r.dev.st.sends.map((x) => [x.act, x.attempts])).toEqual([['a1', 1]])
    expect(r.dev.st.offers).toEqual([])
    expect(last(go(r.dev, { t: 'carry', hand: a1, n: 1, answer: 'took' })).saw.answer).toBe('no such offer')
    const again = round(r.dev)
    expect(again.st.offers).toEqual([{ ...a1, n: 2 }])
    // after the holder went down nothing is left to clear; the same act with the same input is the same send,
    // also after another write, and with other input it is not
    const down = go(r.dev, { t: 'restart' }, { t: 'open', as: INSTALL }, { t: 'send', act: 'b1', contact: 'c-F', text: 'ho' })
    expect(last(go(down.dev, { t: 'clear' })).saw.answer).toBe('nothing to clear')
    expect(last(go(down.dev, start[3]!)).saw).toEqual({ answer: 'same act', wrote: [], handed: [] })
    expect(last(go(down.dev, { t: 'send', act: 'a1', contact: 'c-F', text: 'other words' })).saw.answer).toBe('refused: the act stands for another send')
    // and the same where it was not written: then the act is not there and is made, by the checks of that day
    const not = go(fresh(), ...start.slice(0, 3), { do: start[3]!, fate: 'lost, not written' }, { t: 'restart' }, { t: 'open', as: INSTALL }, start[3]!)
    expect(last(not).saw.answer).toBe('sent')
  })

  test('a read mark is the same act only with its lines', () => {
    const steps = stepsOf('whole')
    const r = go(fresh(), ...steps.slice(0, 10))
    expect(last(go(r.dev, steps[9]!)).saw.answer).toBe('same act')
    expect(last(go(r.dev, { t: 'read', act: 'a2', lines: ['another line'] })).saw.answer).toBe('refused: the act stands for another mark')
  })

  test('a stock whose answer did not come, with a later stock in place: whether the first came into place is read, with its day and content', () => {
    const tail: Do[] = [{ t: 'restart' }, { t: 'open', as: INSTALL }, { t: 'clock', to: 5 }, { t: 'stock', stock: lifted }]
    const was = go(fresh(), ...start.slice(0, 3), { t: 'clock', to: 2 }, { do: { t: 'stock', stock: blocked }, fate: 'lost, written' }, ...tail)
    const not = go(fresh(), ...start.slice(0, 3), { t: 'clock', to: 2 }, { do: { t: 'stock', stock: blocked }, fate: 'lost, not written' }, ...tail)
    expect(last(was).saw.answer).toBe('applied')
    expect(last(not).saw.answer).toBe('applied')
    expect(last(go(was.dev, { t: 'stock', stock: blocked })).saw.answer).toBe('older: it was in place from day 2')
    expect(last(go(not.dev, { t: 'stock', stock: blocked })).saw.answer).toBe('older: it never came into place')
    expect(last(go(was.dev, { t: 'stock', stock: { ...lifted, rev: blocked.rev } as Stock })).saw.answer).toBe('conflict')
    // and still so when the work of both is done
    let dev = was.dev
    for (let n = 0; dev.st.pending.length && n < 20; n++) dev = attempt(dev, { t: 'work' }).dev
    expect(dev.st.pending).toEqual([])
    expect(last(go(dev, { t: 'stock', stock: blocked })).saw.answer).toBe('older: it was in place from day 2')
  })

  test('a piece of work whose answer did not come: the unit it stood at is named before the attempt, and the next piece is for the unit that follows what was really written', () => {
    for (const id of ['pieces-stop', 'pieces-keys', 'pieces-order', 'scan', 'key-gone']) {
      const steps = stepsOf(id)
      const whole = runAll(steps, fresh())
      for (const [k, s] of steps.entries()) {
        if (s.t !== 'work' || whole.as[k]!.fate === null) continue
        const before = runAll(steps.slice(0, k), fresh()).dev
        // named before the attempt: the stock, where its work stands, the unit, and the stock that is next in line
        const named = { rev: before.st.pending[0]!.rev, phase: before.st.pending[0]!.phase, i: before.st.pending[0]!.i, unit: unitOf(before.st), next: before.st.pending[1]?.rev ?? null }
        const after = attempt(before, s).dev
        for (const fate of ['lost, written', 'lost, not written'] as Fate[]) {
          const cl = go(before, { do: s, fate }, { t: 'clear' })
          const at = `${id} ${k} ${fate}`
          const head = cl.dev.st.pending[0]
          if (fate === 'lost, not written') { expect({ rev: head!.rev, phase: head!.phase, i: head!.i, unit: unitOf(cl.dev.st), next: cl.dev.st.pending[1]?.rev ?? null }, at).toEqual(named); continue }
          // written: the same stock one unit on, or, with its work done, the stock that was named as next
          expect(cl.dev.st.pending, at).toEqual(after.st.pending)
          if (head?.rev !== named.rev) expect(head?.rev ?? null, at).toBe(named.next)
          else expect([head.phase, head.i, unitOf(cl.dev.st)], at).not.toEqual([named.phase, named.i, named.unit])
          // the piece that follows is the one the run has next, not one further
          const nextWork = steps.slice(k + 1).find((x) => x.t === 'work')
          if (nextWork && steps[k + 1]!.t === 'work') expect(attempt(cl.dev, nextWork).a.saw, at).toEqual(whole.as[k + 1]!.saw)
        }
      }
    }
  })

  test('a pickup whose answer did not come: reading it gives nothing out and does not make an acknowledgement owed again; a second pickup does', () => {
    const steps = stepsOf('carry-ack')
    // the message taken, its acknowledgement taken by the carrier; then a pickup of another document is lost
    const base = go(fresh(), ...steps.slice(0, 6), steps[7]!)
    expect(base.dev.st.owed.map((o) => [o.given, o.sent])).toEqual([[2, true]])
    const other: Step = { t: 'fetch', fetch: 'f9', doc: { kind: 'message', digest: 'd-m9', toKey: 'own-1', fromKey: 'peer-1', mid: 'm9', body: 'more' } }
    const lost = go(base.dev, { do: other, fate: 'lost, written' }, { t: 'clear' })
    expect(last(lost).saw).toEqual({ answer: 'cleared: it was written', wrote: [], handed: [] })
    expect(lost.dev.st.owed.map((o) => [o.given, o.sent ?? false])).toEqual([[2, true], [1, false]])
    expect(lost.dev.st.offers.filter((o) => o.doc === 'd-m9')).toEqual([])
    // what it owes goes out at the next round, as a second giving out; the acknowledgement the carrier took stays taken
    const r = round(lost.dev)
    expect(r.st.owed.map((o) => [o.given, o.sent ?? false])).toEqual([[2, true], [2, false]])
    expect(r.st.tasks.find((t) => t.fetch === 'f9')!.handed).toBe(2)
    // a pickup that really comes again is another matter: the mediator brought the document again
    const second = go(lost.dev, { t: 'fetch', fetch: 'f1b', doc: (steps[3] as Extract<Step, { t: 'fetch' }>).doc })
    expect(second.dev.st.owed.map((o) => [o.given, o.sent ?? false])[0]).toEqual([3, false])
  })

  test('the answer to a release: one that was written is told from a release that was never owed', () => {
    const steps = stepsOf('whole')
    const base = go(fresh(), ...steps.slice(0, 6))
    const rel = steps[6] as Extract<Step, { t: 'released' }>
    for (const fate of ['lost, written', 'lost, not written'] as Fate[]) {
      const r = go(base.dev, { do: rel, fate }, { t: 'restart' }, { t: 'open', as: INSTALL }, rel)
      expect(last(r).saw.answer, fate).toBe(fate === 'lost, written' ? 'released before' : 'released')
    }
    expect(last(go(base.dev, { t: 'released', fetch: 'f-never', digest: 'd', answer: 'released' })).saw.answer).toBe('no such release')
    // released at the mediator and the answer lost on the way: the release stays owed until an answer comes
    expect(last(go(base.dev, { ...rel, answer: 'lost' })).saw.answer).toBe('still owed')
  })

  test('a report whose answer did not come is read by its own write, not by what the send now says', () => {
    const steps = stepsOf('carry')
    const base = go(fresh(), ...steps.slice(0, 14))
    const rep = steps[14] as Extract<Step, { t: 'report' }>
    expect(last(go(base.dev, { do: rep, fate: 'lost, written' }, { t: 'clear' })).saw.answer).toBe('cleared: it was written')
    const not = go(base.dev, { do: rep, fate: 'lost, not written' }, { t: 'clear' })
    expect(last(not).saw.answer).toBe('cleared: it was not written')
    expect(not.dev.st.sends[0]!.report).toBeUndefined()
    expect(last(go(not.dev, rep)).saw.answer).toBe('noted')
  })

  describe('the call at the carrier and its note', () => {
    const steps = stepsOf('carry')
    const base = (): Device => go(fresh(), ...steps.slice(0, 4)).dev
    const carry = steps[4] as Extract<Step, { t: 'carry' }>
    const calls = (as: Attempt[]): Offer[] => as.flatMap((a) => a.saw.called ?? [])

    test.each(['failed', 'lost, not written', 'lost, written'] as Fate[])('the note %s: the call was made once and is not made again; the note is cleared, and written where it is missing', (fate) => {
      const r = go(base(), { do: carry, fate }, { t: 'clear' }, { t: 'clear' })
      expect(calls(r.as)).toEqual([{ ...a1, n: 1 }])
      expect(r.as[0]!.saw.answer).toBe(fate === 'failed' ? 'the carrier took it; the note is not written' : 'not known whether it was written')
      expect(r.as[1]!.saw.answer).toBe(fate === 'lost, written' ? 'cleared: it was written' : 'cleared: it was not written; the note: noted')
      expect(r.as[2]!.saw.answer).toBe('nothing to clear')
      expect(r.dev.st.sends[0]!.took).toEqual([1])
      expect(durable(r.dev.st)).toBe(durable(go(base(), carry).dev.st))
    })

    test('the note\'s own write can fail or lose its answer: it is cleared in its turn, and still no second call', () => {
      const r = go(base(), { do: carry, fate: 'failed' }, { do: { t: 'clear' }, fate: 'lost, not written' }, { do: { t: 'clear' }, fate: 'failed' }, { do: { t: 'clear' }, fate: 'lost, written' }, { t: 'clear' })
      expect(r.as.map((a) => a.saw.answer)).toEqual(['the carrier took it; the note is not written', 'cleared: it was not written; the note: not known whether it was written', 'cleared: it was not written; the note: failed: nothing was written', 'cleared: it was not written; the note: not known whether it was written', 'cleared: it was written'])
      expect(calls(r.as)).toEqual([{ ...a1, n: 1 }])
      expect(r.dev.st.sends[0]!.took).toEqual([1])
      expect(r.dev.unsure).toBeNull()
    })

    test('the holder goes down before the note is there: the hand-over stays possible, and what was counted is not given out', () => {
      const r = go(base(), { do: carry, fate: 'lost, not written' }, { t: 'restart' }, { t: 'open', as: INSTALL })
      expect(r.dev.unsure).toBeNull()
      expect(r.dev.st.sends[0]!.took).toBeUndefined()
      expect(last(go(r.dev, carry)).saw.answer).toBe('no such offer')
      expect(round(r.dev).st.offers).toEqual([{ ...a1, n: 2 }])
    })

    test('an acknowledgement: nothing comes between the call and its note; a holder that went down has forgotten the call, and the acknowledgement stays owed', () => {
      const s = stepsOf('carry-ack')
      const ackCarry = s[7] as Extract<Step, { t: 'carry' }>
      const dup: Step = { t: 'fetch', fetch: 'f2', doc: (s[3] as Extract<Step, { t: 'fetch' }>).doc }
      const lost = go(fresh(), ...s.slice(0, 6), { do: ackCarry, fate: 'lost, not written' })
      // the message comes again while the note is not cleared: it waits
      expect(last(go(lost.dev, dup)).saw.answer).toBe('unsure: a write is to be cleared first')
      const noted = go(lost.dev, { t: 'clear' }, dup)
      expect(noted.as.map((a) => a.saw.answer)).toEqual(['cleared: it was not written; the note: noted', 'duplicate of: taken'])
      expect(noted.dev.st.owed.map((o) => [o.given, o.sent ?? false])).toEqual([[3, false]])
      // the holder goes down first: no note, the acknowledgement is owed as before and goes out again
      const down = go(lost.dev, { t: 'restart' }, { t: 'open', as: INSTALL })
      expect(down.dev.st.owed.map((o) => [o.given, o.sent ?? false])).toEqual([[2, false]])
      expect(round(down.dev).st.offers.filter((o) => o.what === 'ack').map((o) => o.n)).toEqual([3])
      expect(last(go(down.dev, { t: 'note', hand: ackCarry.hand, n: 3 })).saw.answer).toBe('no such giving out')
      // and a note for a send: only for an attempt that was counted, once
      const sent = go(base(), { t: 'note', hand: a1, n: 1 }, { t: 'note', hand: a1, n: 1 }, { t: 'note', hand: a1, n: 2 })
      expect(sent.as.slice(-3).map((a) => a.saw.answer)).toEqual(['noted', 'noted before', 'no such giving out'])
    })
  })

  test('a plan fits the head it was made on: with the head moved it is not written, and the step is planned anew', () => {
    const dev = go(fresh(), ...start.slice(0, 3)).dev
    // the send is planned; before it is written a stock that blocks the contact comes into place
    const p = plan(dev, start[3]!)
    expect(p.out.answer).toBe('sent')
    const moved = go(dev, { t: 'stock', stock: blocked }).dev
    expect(commit(moved, p)).toBeNull()
    let now = moved
    for (let n = 0; now.st.pending.length && n < 20; n++) now = attempt(now, { t: 'work' }).dev
    const anew = attempt(now, start[3]!)
    expect(anew.a.saw).toEqual({ answer: 'refused: blocked', wrote: [], handed: [] })
    expect(anew.dev.st.sends).toEqual([])
    // the other order: the send is written first, bound to its channel, and the stock stops it
    let other = go(dev, start[3]!, { t: 'stock', stock: blocked }).dev
    for (let n = 0; other.st.pending.length && n < 20; n++) other = attempt(other, { t: 'work' }).dev
    expect(other.st.sends.map((x) => [x.act, x.retry])).toEqual([['a1', 'stopped: blocked']])
    // on its own head the plan is written
    expect(commit(dev, p)!.st.sends.map((x) => x.act)).toEqual(['a1'])
  })

  describe('a guard taken away', () => {
    test('head: an old plan is written over what came since, and the stock that blocked is gone', () => {
      const dev = go(fresh(), ...start.slice(0, 3)).dev
      const p = plan(dev, start[3]!)
      const moved = go(dev, { t: 'stock', stock: blocked }).dev
      const bad = commit(moved, p, { ...GUARDS, head: false })!
      expect([bad.st.stock!.rev, bad.st.sends.map((x) => x.retry)]).toEqual([1, ['running']])
    })
    test('receipt: a write of another is taken for the write that was tried, and a send that is not there counts as written', () => {
      const dev = go(fresh(), ...start.slice(0, 3)).dev
      const lost = attempt(dev, start[3]!, 'lost, not written').dev
      // another holder writes on the same store (beyond the model, which has one holder: only to move the head)
      const foreign = commit({ ...lost, unsure: null }, plan({ ...lost, unsure: null }, { t: 'stock', stock: blocked }))!
      const mine: Device = { ...foreign, unsure: lost.unsure }
      expect(attempt(mine, { t: 'clear' }).a.saw.answer).toBe('cleared: it was not written')
      const bad = attempt(mine, { t: 'clear' }, 'written', { ...GUARDS, receipt: false })
      expect([bad.a.saw.answer, bad.dev.st.sends.length]).toEqual(['cleared: it was written', 0])
    })
    test('lock: another step is done before the write is cleared', () => {
      const dev = go(fresh(), ...start.slice(0, 3), { do: start[3]!, fate: 'lost, written' }).dev
      expect(attempt(dev, { t: 'send', act: 'b1', contact: 'c-F', text: 'ho' }).a.saw.answer).toBe('unsure: a write is to be cleared first')
      expect(attempt(dev, { t: 'send', act: 'b1', contact: 'c-F', text: 'ho' }, 'written', { ...GUARDS, lock: false }).a.saw.answer).toBe('sent')
    })
    test('quiet: a message can be carried for a send that is not in the store', () => {
      const dev = go(fresh(), ...start.slice(0, 3)).dev
      expect(attempt(dev, start[3]!, 'lost, not written').dev.st.offers).toEqual([])
      const bad = attempt(dev, start[3]!, 'lost, not written', { ...GUARDS, quiet: false }).dev
      expect([bad.st.offers, bad.st.sends]).toEqual([[{ ...a1, n: 1 }], []])
    })
    test('once: the carrier is called a second time with the same giving out', () => {
      const steps = stepsOf('carry')
      const base = go(fresh(), ...steps.slice(0, 4)).dev
      const g = { ...GUARDS, once: false }
      const r = runAll([{ do: steps[4]!, fate: 'failed' }, { t: 'clear' }], base, g)
      expect(r.as.flatMap((a) => a.saw.called ?? [])).toEqual([{ ...a1, n: 1 }, { ...a1, n: 1 }])
    })
  })

  test('the acknowledgement of a send whose write was lost and is there ends it like any other', () => {
    const r = go(fresh(), ...start.slice(0, 3), { do: start[3]!, fate: 'lost, written' }, { t: 'clear' }, ackOfA1)
    expect(last(r).saw.answer).toBe('delivered')
  })
})
