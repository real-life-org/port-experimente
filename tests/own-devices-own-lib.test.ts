// own-devices: the whole run of the model, tried against the published
// library (own-devices/OWN.md, "against the published library"). What each
// step comes to, the calls it makes and what it is held to are fixed here
// before the run; an exception in the run is an error of the bench and fails
// the file. The bench itself is tried with runs that were bent at the
// holder's border: each must show at the first step it touches.
import { beforeAll, describe, expect, test } from 'vitest'
import { readFileSync } from 'node:fs'
import { CASES } from '../src/lab/own-devices/own-cases'
import { run } from '../src/lab/own-devices/own-run'
import { after, compare, compared, libTable, type Compared, type LibLine, type Tamper, type Verdict } from '../src/lab/own-devices/own-lib'

/* eslint-disable @typescript-eslint/no-explicit-any */
const F: Verdict = 'fulfilled', N: Verdict = 'not executable there'
const A1 = 'd["message","a1","peer-1"]', ACK = 'd["ack","a1",1]', M1 = 'd["doc","m1","hello",1,1]'
/** per step of the whole run: the verdict, and the observations that must have been made and found the same */
const EXPECTED: Array<[Verdict, string[]]> = [
  [N, []],                                                                   // made as a following device
  [N, []],                                                                   // the stock
  [N, ['answer: sent', `handed: message ${A1} → peer-1`, 'wrote: send a1', 'kept: the holder was asked to send "hi" to c-F']],
  [N, ['answer: delivered', 'handed: nothing', 'wrote: send a1 ended: delivered', `kept: the friend took ${A1} with the text the model sent and acknowledged it to own-1`, `kept: a trace of the document ${ACK} is kept`]],
  [N, ['answer: taken', `handed: ack for ${M1} → peer-1`, 'wrote: done ["pair/1","m1"]', `wrote: ack owed for ${M1}`, `kept: a trace of the document ${M1} is kept`]],
  [N, []], [N, []], [N, []],                                                 // the three answers to releases
  [N, []],                                                                   // the mark of reading
  [F, ['answer: down']],
  [F, ['answer: not open', 'handed: nothing', 'kept: the holder was asked to send "x" to c-F', 'kept: nothing was written while the holder was down']],
  [F, ['answer: opened', `kept: the send ${A1} still reads as delivered`, `kept: the line of ${M1} is in the inbox once, as it was taken`, `kept: the acknowledgement owed for ${M1} is still owed`]],
  [N, ['answer: resumed', `handed: ack for ${M1} → peer-1`, `wrote: ack for ${M1} given out 2`]],
  [N, []],
]
/** per step: every call really made at the laptop holder and every commit of its store, in order */
const CALLS: string[][] = [
  [],
  ['laptop store commit'],                                                   // the bench's write of the stock
  ['laptop store commit', 'laptop sendMessage'],
  ['laptop store commit', 'laptop receive', 'laptop deliveryStatus'],
  ['laptop store commit', 'laptop receive', 'laptop inbox'],
  [], [], [], [],
  ['laptop close'],
  ['laptop sendMessage'],
  ['laptop inbox', 'laptop deliveryStatus'],
  ['laptop store commit', 'laptop resume'],
  [],
]
const callsOf = (lib: LibLine[]): string[][] => lib.map((l) => l.calls.filter((k) => k.on.startsWith('laptop')).map((k) => `${k.on} ${k.call}`))
const fulfilled = (c: { steps: Compared[] }) => c.steps.map((s) => [s.verdict, s.aspects.filter((a) => a.verdict === 'fulfilled').map((a) => `${a.what}: ${a.model}`)])
const firstThatDiffers = (c: { steps: Compared[] }): number => c.steps.findIndex((s) => s.verdict === 'differs')

let c: { steps: Compared[], lib: LibLine[], after: string[] }
beforeAll(async () => { c = await compared() }, 60_000)

describe('the whole run at the published library', () => {
  test('every step of the whole run was tried, in its order', () => {
    const whole = CASES.find((x) => x.id === 'whole')!
    expect(c.steps.map((s) => s.did)).toEqual(whole.steps.map((s) => s.do))
    expect(c.lib.map((l) => l.step)).toEqual(whole.steps.map((_, i) => i))
  })
  test('each step comes to the verdict fixed for it, with exactly the observations fixed for it', () => {
    expect(fulfilled(c)).toEqual(EXPECTED)
  })
  test('nothing differs: where the library can run a step of the whole run, what was looked at is as the model says', () => {
    expect(c.steps.flatMap((s) => s.aspects.filter((a) => a.verdict === 'differs').map((a) => `${s.step} ${a.what}: ${a.model} / ${a.lib}`))).toEqual([])
  })
  test('the calls really made at the laptop holder and the commits of its store are exactly these, in this order', () => {
    expect(callsOf(c.lib)).toEqual(CALLS)
    expect(c.lib[10]!.calls.map((k) => k.gave)).toEqual(['threw: the holder was closed'])
    expect(c.lib[1]!.calls.filter((k) => k.on === 'bench').map((k) => k.gave)).toEqual(['applied'])
  })
  test('the commits change these parts of the laptop\'s state and no others', () => {
    expect(c.lib.flatMap((l) => l.calls.filter((k) => k.on === 'laptop store').map((k) => `${l.step}: ${k.gave}`))).toEqual([
      '1: changed: addresses, contacts, entryOrder, messages.ready, relationships',
      '2: changed: acts, commitSeq, lastWhen, outbox',
      '3: changed: commitSeq, effects, lastWhen, outbox',
      '4: changed: commitSeq, effects, lastWhen, messages.inbox, messages.rates, messages.records',
      '12: changed: commitSeq, effects, lastWhen',
    ])
  })
  test('every "no way" has its reason', () => {
    for (const s of c.steps) for (const a of s.aspects) if (a.verdict === N) expect(a.why, `${s.step} ${a.model}`).toBeTruthy()
  })
  test('after the library reported a message delivered it is not handed out again, and a record in which it is fails that', () => {
    expect(c.lib.map((l) => l.delivered)).toEqual([undefined, undefined, undefined, A1, ...Array(10).fill(undefined)])
    expect(c.after).toEqual([])
    const bad: LibLine[] = JSON.parse(JSON.stringify(c.lib))
    bad[12]!.handed!.unshift({ what: 'message', doc: A1, to: 'peer-1' })
    expect(after(bad)).toEqual([`step 12: message ${A1} → peer-1 was handed out after it was delivered`])
  })
  test('a second run in the same process gives the same record', async () => {
    const again = await compared()
    expect(again.lib).toEqual(c.lib)
    expect(again.steps).toEqual(c.steps)
  }, 60_000)
})

describe('the bench, tried with runs bent at the holder\'s border', () => {
  const bent = (t: Tamper) => compared(t)
  test('the laptop holder is given another text than the model\'s: it shows at the send, and at the friend\'s line', async () => {
    const x = await bent({ args: (on, call, args) => (on === 'laptop' && call === 'sendMessage' && args[1] === 'hi' ? [args[0], 'wrong', args[2]] : args) })
    expect(firstThatDiffers(x)).toBe(2)
    expect(x.steps[3]!.aspects.filter((a) => a.verdict === 'differs').map((a) => a.what)).toContain('kept')
  }, 60_000)
  test('the delivery status names another message', async () => {
    expect(firstThatDiffers(await bent({ gave: (on, call, r) => (on === 'laptop' && call === 'deliveryStatus' && r.items?.[0] ? { ...r, items: [{ ...r.items[0], digest: 'other' }] } : r) }))).toBe(3)
  }, 60_000)
  test('the receive of the message names another document and shows it for no line', async () => {
    const x = await bent({ gave: (on, call, r, step) => { if (on === 'laptop' && call === 'receive' && step === 4) { r.digest = 'foreign'; r.events = r.events.map((e: any) => ({ ...e, inboxId: 'foreign', contactId: 'someone' })) } return r } })
    expect(firstThatDiffers(x)).toBe(4)
    expect(x.steps[4]!.aspects.find((a) => a.what === 'answer')!.verdict).toBe('differs')
  }, 60_000)
  test('the inbox has the line for another contact, with another text, blocked', async () => {
    for (const change of [{ contactId: 'c-other' }, { text: 'not hello' }, { blocked: true }]) {
      const x = await bent({ gave: (on, call, r, step) => (on === 'laptop' && call === 'inbox' && step === 4 ? r.map((l: any) => ({ ...l, ...change })) : r) })
      expect(x.steps[4]!.aspects.find((a) => a.what === 'answer')!.verdict, JSON.stringify(change)).toBe('differs')
    }
  }, 60_000)
  test('the acknowledgement given out carries the digest of the acknowledgement that came in: one real id does not get two names', async () => {
    let incoming = ''
    const t: Tamper = { gave: (on, call, r, step) => {
      if (on === 'friend' && call === 'receive' && step === 3) incoming = r.outbound[0].digest
      if (on === 'laptop' && ((call === 'receive' && step === 4) || call === 'resume')) for (const o of r.outbound) o.digest = incoming
      return r
    } }
    const x = await bent(t)
    expect(firstThatDiffers(x)).toBe(4)
    expect(x.steps[12]!.verdict).toBe('differs')
  }, 60_000)
  test('a true acknowledgement for another message of the friend, on the same key, in place of the one for "hello", at the receive and at the resume', async () => {
    // the friend writes the phone something else; the phone's acknowledgement of that goes to the same key
    let other: any
    const t: Tamper = { gave: async (on, call, r, step, world) => {
      if (on !== 'laptop' || !((call === 'receive' && step === 4) || call === 'resume')) return r
      if (!other) {
        const m = await world.friend.sendMessage(world.ids.b, 'something else', { when: Date.parse('2027-06-01T00:00:00Z'), actId: 'act-other' })
        other = (await world.phone.receive(m.outbound[0].envelope, Date.parse('2027-06-01T00:00:10Z'))).outbound.find((o: any) => o.type.includes('delivery-ack/'))
      }
      expect(other.digest).not.toBe(r.outbound[0].digest)
      expect(other.envelope.rkid).toBe(r.outbound[0].envelope.rkid)
      return { ...r, outbound: [other] }
    } }
    const x = await bent(t)
    expect(firstThatDiffers(x)).toBe(4)
    expect(x.steps[4]!.aspects.find((a) => a.what === 'handed' && a.verdict === 'differs')!.lib).toContain('no message of the friend that the bench knows')
    expect(x.steps[12]!.verdict).toBe('differs')
  }, 60_000)
  test('the acknowledgement is for the right message and is given out, and read as owed, under a made-up digest', async () => {
    const x = await bent({
      gave: (on, call, r, step) => (on === 'laptop' && ((call === 'receive' && step === 4) || call === 'resume') ? { ...r, outbound: r.outbound.map((o: any) => ({ ...o, digest: 'made-up' })) } : r),
      state: (step, st) => { if (step >= 4) for (const e of Object.values(st.effects ?? {}) as any[]) if (e.ack) e.ack.digest = 'made-up'; return st },
    })
    expect(firstThatDiffers(x)).toBe(4)
    expect(x.steps[4]!.aspects.find((a) => a.what === 'handed' && a.verdict === 'differs')!.lib).toContain('another digest than the one it was given out under')
    expect(x.steps[12]!.verdict).toBe('differs')
  }, 60_000)
  test('at the reopening the line has the same id and another text, blocked', async () => {
    const x = await bent({ gave: (on, call, r, step) => (on === 'laptop' && call === 'inbox' && step === 11 ? r.map((l: any) => ({ ...l, text: 'lost', blocked: true })) : r) })
    expect(firstThatDiffers(x)).toBe(11)
  }, 60_000)
  test('the send\'s event names another contact', async () => {
    const x = await bent({ gave: (on, call, r, step) => (on === 'laptop' && call === 'sendMessage' && step === 2 ? { ...r, events: r.events.map((e: any) => ({ ...e, contactId: 'c-other' })) } : r) })
    expect(firstThatDiffers(x)).toBe(2)
  }, 60_000)
  test('the friend\'s send names another message id than the line that arrives; and a friend whose outbound and event disagree is an error of the bench', async () => {
    const x = await bent({ gave: (on, call, r, step) => (on === 'friend' && call === 'sendMessage' && step === 4 ? { ...r, events: r.events.map((e: any) => ({ ...e, mid: 'another-mid' })) } : r) })
    expect(firstThatDiffers(x)).toBe(4)
    expect(x.steps[4]!.aspects.filter((a) => a.verdict === 'differs').map((a) => a.model)).toEqual(['taken', 'done ["pair/1","m1"]'])
    await expect(bent({ gave: (on, call, r, step) => (on === 'friend' && call === 'sendMessage' && step === 4 ? { ...r, outbound: r.outbound.map((o: any) => ({ ...o, digest: 'changed' })) } : r) })).rejects.toThrow('the friend could not make the message')
  }, 60_000)
  test('the completion holds a body digest that is not the digest of the body in the inbox', async () => {
    const x = await bent({ state: (step, st) => { if (step === 4) for (const byMid of Object.values(st.messages.records) as any[]) for (const rec of Object.values(byMid) as any[]) rec.bodyDigest = 'unrelated'; return st } })
    expect(firstThatDiffers(x)).toBe(4)
    expect(x.steps[4]!.aspects.filter((a) => a.verdict === 'differs').map((a) => a.model)).toEqual(['done ["pair/1","m1"]'])
  }, 60_000)
  test('the send is written under another act than the one the person made', async () => {
    const x = await bent({ state: (step, st) => { if (step === 2) st.acts = Object.fromEntries(Object.entries(st.acts).map(([k, v]: any) => [`moved-${k}`, { ...v, actId: `moved-${k}` }])); return st } })
    expect(firstThatDiffers(x)).toBe(2)
    expect(x.steps[2]!.aspects.filter((a) => a.verdict === 'differs').map((a) => a.model)).toEqual(['send a1'])
    const y = await bent({ args: (on, call, args) => (on === 'laptop' && call === 'sendMessage' && args[1] === 'hi' ? [args[0], args[1], { ...args[2], actId: 'act-777' }] : args) })
    expect(firstThatDiffers(y)).toBe(2)
    // the same, with the options changed in place and not replaced
    const z = await bent({ args: (on, call, args) => { if (on === 'laptop' && call === 'sendMessage' && args[1] === 'hi') args[2].actId = 'act-other'; return args } })
    expect(firstThatDiffers(z)).toBe(2)
    expect(z.steps[2]!.aspects.filter((a) => a.verdict === 'differs').map((a) => a.model)).toEqual(['send a1', 'the holder was asked to send "hi" to c-F'])
  }, 60_000)
  test('the closed holder is asked for another text to another contact: the same exception, and the step differs', async () => {
    const x = await bent({ args: (on, call, args) => (on === 'laptop' && call === 'sendMessage' && args[1] === 'x' ? ['c-someone', 'oops', args[2]] : args) })
    expect(firstThatDiffers(x)).toBe(10)
    expect(x.lib[10]!.answer).toBe('not open')
  }, 60_000)
  test('at the resume the acknowledgement goes to another key of the same friend', async () => {
    const x = await bent({ gave: (on, call, r) => { if (on === 'laptop' && call === 'resume') for (const o of r.outbound) o.envelope = { ...o.envelope, rkid: 'another-key-of-the-friend' }; return r } })
    expect(firstThatDiffers(x)).toBe(12)
    expect(x.steps[12]!.aspects.find((a) => a.what === 'handed' && a.verdict === 'differs')!.lib).toContain('→ another key')
  }, 60_000)
  test('the state the bench reads has no trace and no acknowledgement owed from the message on', async () => {
    const x = await bent({ state: (step, st) => (step >= 4 ? { ...st, effects: {} } : st) })
    expect(firstThatDiffers(x)).toBe(4)
    const d = x.steps[4]!.aspects.filter((a) => a.verdict === 'differs').map((a) => a.model)
    expect(d).toContain(`ack owed for ${M1}`)
    expect(d).toContain(`a trace of the document ${M1} is kept`)
  }, 60_000)
  test('a receive made twice at the real holder shows in the calls', async () => {
    const x = await bent({ twice: 'receive' })
    expect(callsOf(x.lib)).not.toEqual(CALLS)
    expect(callsOf(x.lib)[3]!.filter((k) => k === 'laptop receive')).toHaveLength(2)
  }, 60_000)
  test('the line received is gone from the store while the holder is down: the opening shows it', async () => {
    const x = await bent({ before: async (step, laptop) => {
      if (step !== 11) return
      const cur = (await laptop.store.read()) as any
      const next = JSON.parse(JSON.stringify(cur.state)); next.messages.inbox = Array.isArray(next.messages.inbox) ? [] : {}
      await laptop.store.commit(cur.version, next)
    } })
    expect(firstThatDiffers(x)).toBe(11)
    expect(x.steps[11]!.aspects.filter((a) => a.verdict === 'differs').map((a) => a.model)).toEqual([`the line of ${M1} is in the inbox once, as it was taken`])
  }, 60_000)
  test('an exception the run does not expect is an error of the bench, not a verdict', async () => {
    await expect(bent({ gave: (on, call, r) => { if (on === 'laptop' && call === 'close') throw new Error('close failed after closing'); return r } })).rejects.toThrow('close failed after closing')
    await expect(bent({ gave: (on, call, r) => { if (on === 'laptop' && call === 'resume') throw new Error('resume broke'); return r } })).rejects.toThrow('resume broke')
  }, 60_000)
})

describe('the comparison, tried with records that are wrong', () => {
  const model = run(CASES.find((x) => x.id === 'whole')!).lines
  const verdictOf = (step: number, change: (l: LibLine) => void): Compared => { const l: LibLine = JSON.parse(JSON.stringify(c.lib[step])); change(l); return compare(model[step]!, l) }
  test('another answer differs', () => {
    expect(verdictOf(2, (l) => { l.answer = 'refused: unknown-contact' }).verdict).toBe('differs')
    expect(verdictOf(9, (l) => { l.answer = 'still open' }).verdict).toBe('differs')
  })
  test('a hand-over too many, one too few and one to another key differ', () => {
    expect(verdictOf(12, (l) => { l.handed!.push({ what: 'message', doc: A1, to: 'peer-1' }) }).verdict).toBe('differs')
    expect(verdictOf(4, (l) => { l.handed = [] }).verdict).toBe('differs')
    expect(verdictOf(2, (l) => { l.handed![0]!.to = 'another key' }).verdict).toBe('differs')
  })
  test('a row that is looked for and not seen differs; a row there is no way to see does not become "fulfilled" by being claimed', () => {
    expect(verdictOf(2, (l) => { l.rows = [] }).verdict).toBe('differs')
    expect(verdictOf(4, (l) => { l.rows = l.rows.filter((r) => !r.startsWith('ack owed')) }).verdict).toBe('differs')
    expect(verdictOf(2, (l) => { l.rows.push('entry 1 sent') }).aspects.find((a) => a.model === 'entry 1 sent')!.verdict).toBe(N)
  })
  test('something the step was held to and that was not so differs', () => {
    expect(verdictOf(10, (l) => { l.kept[0]!.ok = false }).verdict).toBe('differs')
  })
  test('a line with no answer and no reason, or with no hand-overs where the model hands something, is an error of the bench', () => {
    expect(() => verdictOf(11, (l) => { delete l.answer })).toThrow('no answer')
    expect(() => verdictOf(12, (l) => { delete l.handed })).toThrow('no hand-overs')
  })
})

describe('the page', () => {
  test('the comparison in OWN.md is the one the run gives', async () => {
    const page = readFileSync(new URL('../src/lab/own-devices/OWN.md', import.meta.url), 'utf8')
    expect(page.split('<!-- lib -->')[1]?.split('<!-- /lib -->')[0]?.trim()).toBe((await libTable()).trim())
  }, 60_000)
})
