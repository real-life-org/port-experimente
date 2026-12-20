import { readdirSync, readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { DEVICES, groupsOf, rule, start, type Event } from '../src/lab/wiedererkennung/rule'
import { build, replay, type Trace } from '../src/lab/wiedererkennung/traces'

const dir = new URL('../src/lab/wiedererkennung/traces/', import.meta.url)
const files = readdirSync(dir).filter((f) => f.endsWith('.json')).sort()
const traces = files.map((f) => JSON.parse(readFileSync(new URL(f, dir), 'utf8')) as Trace)

// What another implementation of the rule would do with a trace: replay the
// steps, compare every step's effect and what every device shows at the end.
test.each(traces.map((t) => [t.name, t] as const))('trace %s replays to what it expects', (_name, t) => {
  const r = rule(t.setup), run = replay(t.setup, t.steps as Event[])
  expect(run.steps).toEqual(t.steps)
  expect([...r.events(run.state, false)].filter((e) => r.apply(run.state, e).effect)).toEqual([])   // at rest
  for (const d of DEVICES) expect(groupsOf(run.state.devices[d])).toEqual(t.expect.relationships[d])
  expect(run.state.people.a.candidates).toEqual(t.expect.candidates.a)
  expect(run.state.people.b.candidates).toEqual(t.expect.candidates.b)
  expect({ a: r.outstanding(run.state, 'a'), b: r.outstanding(run.state, 'b') }).toEqual(t.expect.stillOwed)
  if (t.expect.heads) for (const p of ['a', 'b'] as const) expect(r.heads(run.state.devices[`${p}1`], run.state.people[p].acknowledged)).toEqual(t.expect.heads[p])
  if (t.expect.closed) for (const p of ['a', 'b'] as const) expect({ dormant: run.state.people[p].dormant, lapsed: run.state.people[p].lapsed }).toEqual(t.expect.closed[p])
  expect({ a: run.state.people.a.left, b: run.state.people.b.left }).toEqual(t.expect.left ?? { a: [], b: [] })
  if (t.control) {
    const c = { ...t.setup, [t.control.without]: true }, end = rule(c).settle(replay(c, t.steps as Event[], true).state).state
    for (const d of DEVICES) expect(groupsOf(end.devices[d])).toEqual(t.control.relationships[d])
    expect(t.control.relationships).not.toEqual(t.expect.relationships)
  }
})

test('the trace files are what the walk gives today', () => {
  const fresh = (JSON.parse(JSON.stringify(build())) as Trace[]).sort((x, y) => x.name.localeCompare(y.name))
  expect([...traces].sort((x, y) => x.name.localeCompare(y.name))).toEqual(fresh)
}, 240_000)

test('the page names every trace, and only traces that exist', () => {
  const page = readFileSync(new URL('../src/lab/wiedererkennung/RECOGNITION.md', import.meta.url), 'utf8')
  const named = [...new Set([...page.matchAll(/traces\/([a-z-]+\.json)/g)].map((m) => m[1] as string))].sort()
  expect(named).toEqual(files)
})

// The proven head changes one pinned case and no other: without it, only stale-device ends differently.
test('without the proven head only the five traces of R10 end differently', () => {
  const differs: string[] = []
  for (const t of traces) {
    const c = { ...t.setup, noProvenHead: true }, end = rule(c).settle(replay(c, t.steps as Event[], true).state).state
    if (DEVICES.some((d) => JSON.stringify(groupsOf(end.devices[d])) !== JSON.stringify(t.expect.relationships[d]))) differs.push(t.name)
    expect([rule(c).outstanding(end, 'a'), rule(c).outstanding(end, 'b')]).toEqual([[], []])
  }
  expect(differs).toEqual(['head-changed-before-the-answer', 'proven-by-the-acknowledgement', 'proven-head-carried-over-other-rank', 'proven-head-carried-over', 'stale-device'])
})

// The two observations the trace is there for: the probe step gives no hit while the pair is not proven, and the
// acknowledgement alone, with no sync or fetch in between, makes the kept probe hit.
test('proven-by-the-acknowledgement: the mapping over t2+t3 is owed from the step that brings the acknowledgement, not before', () => {
  const t = traces.find((x) => x.name === 'proven-by-the-acknowledgement') as Trace
  const probe = t.steps.findIndex((s) => 'fetchProbe' in s && s.fetchProbe === 't3' && s.on === 'a2')
  expect(t.steps[probe + 1]).toMatchObject({ fetchMapping: 't1+t2', on: 'b1' })
  expect((t.steps[probe] as Trace['steps'][number]).after.stillOwed.a).toEqual(['t1+t2'])
  expect((t.steps[probe + 1] as Trace['steps'][number]).after.stillOwed.a).toEqual(['t2+t3'])
})

// The head is the tuple of the highest rank, not the one that came about last: read from the rule itself.
test('met-again-older-ranks-higher: the rule names the older tuple as the head for both people', () => {
  const t = traces.find((x) => x.name === 'met-again-older-ranks-higher') as Trace
  expect(t.setup.rank).toEqual(['t2', 't1'])
  const r = rule(t.setup), end = replay(t.setup, t.steps as Event[]).state
  for (const d of ['a1', 'b1'] as const) expect(r.heads(end.devices[d])).toEqual(['t1'])
  // the same schedule in the order the tuples came about: the later one
  const again = traces.find((x) => x.name === 'met-again') as Trace
  const r2 = rule(again.setup), end2 = replay(again.setup, again.steps as Event[]).state
  for (const d of ['a1', 'b1'] as const) expect(r2.heads(end2.devices[d])).toEqual(['t2'])
})

// The step the trace is there for: the acknowledgement makes the chained pair proven, the kept probe hits on the head,
// one mapping more is owed and nothing is united by it.
test('proven-head-carried-over: the acknowledgement brings one mapping more and leaves the relationships as they were', () => {
  const t = traces.find((x) => x.name === 'proven-head-carried-over') as Trace
  const i = t.steps.findIndex((s) => 'fetchAck' in s && s.fetchAck === 'p+x' && s.on === 'a1')
  const before = (t.steps[i - 1] as Trace['steps'][number]).after, after = (t.steps[i] as Trace['steps'][number]).after
  expect([before.stillOwed.a, after.stillOwed.a]).toEqual([['p+x'], ['t+x']])
  expect(after.relationships).toEqual([['p', 'x'], ['t']])
  // while the chained pair has no fact, the kept probe that names the head gives nothing: nothing but the chained pair is owed
  for (const s of t.steps.slice(0, i)) expect([...s.after.stillOwed.a, ...s.after.stillOwed.b].every((p) => p === 'p+x')).toBe(true)
})

// Two relationships of two tuples each, joined by one mapping: whoever verifies first and over whichever pair, the
// relationship and the head are the same. The trace has one order; the other is replayed here from the same opening steps.
test('two grown relationships: the same relationship and the same head in both orders', () => {
  const t = traces.find((x) => x.name === 'two-grown-relationships') as Trace, r = rule(t.setup)
  const join = t.steps.findIndex((s) => 'fetchMapping' in s && s.fetchMapping === 't1+t4')
  expect((t.steps[join - 1] as Trace['steps'][number]).after.relationships).toEqual([['t1', 't2'], ['t3', 't4']])
  const other = replay(t.setup, [...(t.steps.slice(0, join) as Event[]), { fetchMapping: 't2+t4', on: 'b1' }, { fetchMapping: 't2+t4', on: 'a1' }]).state
  for (const end of [replay(t.setup, t.steps as Event[]).state, r.settle(other).state]) {
    for (const d of ['a1', 'b1'] as const) {
      expect(groupsOf(end.devices[d])).toEqual([['t1', 't2', 't3', 't4']])
      expect(r.heads(end.devices[d], end.people[d[0] as 'a' | 'b'].acknowledged)).toEqual(['t4'])
    }
    expect([r.outstanding(end, 'a'), r.outstanding(end, 'b')]).toEqual([[], []])
  }
})

// One acknowledgement lost for good: the two people still name the same head, and it is not the head the chain had.
test('chain-acknowledgement-lost: the same head on both sides while one mapping rests', () => {
  const t = traces.find((x) => x.name === 'chain-acknowledgement-lost') as Trace
  expect(t.expect.heads).toEqual({ a: ['p'], b: ['p'] })
  expect(t.expect.closed).toEqual({ a: { dormant: [], lapsed: [] }, b: { dormant: ['p+x'], lapsed: [] } })
  expect((t.steps[0] as Trace['steps'][number]).after.heads).toEqual(['x'])
})

// An acknowledgement alone moves the head where the pair's two tuples are in the relationship already, and at that step.
test('chain-acknowledged-before-the-answer: both name the same head from the step that brings the acknowledgement', () => {
  const t = traces.find((x) => x.name === 'chain-acknowledged-before-the-answer') as Trace
  const at = (i: number): string[] | undefined => (t.steps[i] as Trace['steps'][number]).after.heads
  expect(t.steps[2]).toMatchObject({ fetchMapping: 'p+x', on: 'b1' })
  expect(t.steps[3]).toMatchObject({ fetchAck: 'p+x', on: 'a1' })
  expect([at(1), at(2), at(3)]).toEqual([['x'], ['p'], ['p']])
  // before the answer: the person whose mapping was acknowledged has not verified the pair
  const r = rule(t.setup), s = replay(t.setup, t.steps.slice(0, 4) as Event[]).state
  expect(s.devices.a1.united).toEqual([])
  expect(r.heads(s.devices.a1, s.people.a.acknowledged)).toEqual(['p'])
})

// An acknowledgement over a pair whose tuples are in two relationships gives no head: the two stay as they are.
test('an acknowledgement over two relationships moves no head', () => {
  const t = traces.find((x) => x.name === 'upgraded-after-the-pause') as Trace, r = rule({ ...t.setup, rank: ['x', 'p'] })
  let s = start(t.setup)
  for (const e of [{ upgrade: 'a' }, { upgrade: 'b' }, { fetchMapping: 'p+x', on: 'b1' }, { fetchAck: 'p+x', on: 'a1' }] as Event[]) s = r.apply(s, e).state
  expect(groupsOf(s.devices.a1)).toEqual([['p'], ['x']])
  expect(r.heads(s.devices.a1, s.people.a.acknowledged)).toEqual(['p', 'x'])
})

// A sign of life gives one sending. If the time passes before it is sent, that sending is over and the pair rests.
test('wake, then the time passes before the mapping is sent: the pair rests again and is not sent', () => {
  const t = traces.find((x) => x.name === 'chain-acknowledgement-late') as Trace, r = rule(t.setup)
  const wake = t.steps.findIndex((s) => 'wake' in s)
  const woken = replay(t.setup, t.steps.slice(0, wake + 1) as Event[]).state
  expect(r.outstanding(woken, 'b')).toEqual(['p+x'])
  const ticked = r.apply(woken, { tick: 'b' })
  expect(ticked.effect).toBe(true)
  expect([ticked.state.people.b.awake, ticked.state.people.b.dormant, r.outstanding(ticked.state, 'b')]).toEqual([[], ['p+x'], []])
  expect(r.possible(ticked.state, { tick: 'b' })).toBe(false)
  expect(r.possible(ticked.state, { fetchMapping: 'p+x', on: 'a1' })).toBe(false)
  // woken once more, it is sent
  const again = r.apply(ticked.state, { wake: 'p+x', of: 'b' }).state
  expect(r.apply(again, { fetchMapping: 'p+x', on: 'a1' }).effect).toBe(true)
})

// What a step reports as its effect is whether the state changed: at every step of every trace, and for every event
// possible after it (the ticks, wakes and dropped acknowledgements no trace takes included).
test('an event reports an effect exactly when it changes the state', () => {
  for (const t of traces) {
    const r = rule(t.setup)
    let s = start(t.setup)
    const people = ['a', 'b'] as const
    for (const raw of t.steps) {
      const more: Event[] = [...r.events(s, true), ...people.flatMap((p): Event[] => [{ tick: p }, { upgrade: p }, ...s.people[p].dormant.map((x): Event => ({ wake: x, of: p })), ...s.people[p].ackWaiting.map((x): Event => ({ dropAck: x, on: `${p}1` }))])]
      for (const e of more) if (r.possible(s, e)) { const n = r.apply(s, e); expect([t.name, e, n.effect]).toEqual([t.name, e, JSON.stringify(n.state) !== JSON.stringify(s)]) }
      const e = Object.fromEntries(Object.entries(raw).filter(([k]) => k !== 'effect' && k !== 'after')) as Event
      s = r.apply(s, e).state
    }
  }
})

// Without a sign of life the two people can rest with different heads; the first sending after one ends it.
test('heads-apart-until-a-sign-of-life: different heads while both rest, the same from the step that verifies the woken mapping', () => {
  const t = traces.find((x) => x.name === 'heads-apart-until-a-sign-of-life') as Trace, r = rule(t.setup)
  const heads = (n: number): string[][] => { const s = replay(t.setup, t.steps.slice(0, n) as Event[]).state; return [r.heads(s.devices.a1, s.people.a.acknowledged), r.heads(s.devices.b1, s.people.b.acknowledged)] }
  const wake = t.steps.findIndex((s) => 'wake' in s)
  const rested = replay(t.setup, t.steps.slice(0, wake) as Event[]).state
  expect([...r.events(rested, false)].filter((e) => r.apply(rested, e).effect)).toEqual([])   // at rest before the sign of life
  expect(heads(wake)).toEqual([['x'], ['p']])
  expect(t.steps[wake + 1]).toMatchObject({ fetchMapping: 'p+x', on: 'a1' })
  expect(heads(wake + 2)).toEqual([['p'], ['p']])
  expect(t.expect.heads).toEqual({ a: ['p'], b: ['p'] })
})

// A probe that has just arrived brings a lapsed pair back; the same probe kept and read again would not.
test('lapsed-and-a-new-probe: the pair comes back at the step that fetches the new probe', () => {
  const t = traces.find((x) => x.name === 'lapsed-and-a-new-probe') as Trace
  const i = t.steps.findIndex((s) => 'fetchProbe' in s && s.on === 'a1')
  expect((t.steps[i - 1] as Trace['steps'][number]).after.stillOwed.a).toEqual([])
  expect((t.steps[i] as Trace['steps'][number]).after.stillOwed.a).toEqual(['p+x'])
  expect(t.expect.relationships.a1).toEqual([['p', 'x']])
  // read again, with no probe arriving: closed
  const r = rule(t.setup), before = replay(t.setup, t.steps.slice(0, 3) as Event[]).state
  expect(before.people.a.lapsed).toEqual(['p+x'])
  expect(r.outstanding(before, 'a')).toEqual([])
})

// What a sign of life permits is one sending of a resting pair. When the pair comes back another way, that permission
// is void: the next time the time passes, the pair rests and is not sent.
test('a lapsed pair woken, then brought back by a new probe: after the time passes again it is not sent', () => {
  const t = traces.find((x) => x.name === 'lapsed-and-a-new-probe') as Trace, r = rule(t.setup)
  let s = start(t.setup)
  for (const e of [{ upgrade: 'a' }, { fetchMapping: 'p+x', on: 'b1' }, { tick: 'a' }, { wake: 'p+x', of: 'a' }, { upgrade: 'b' }, { fetchProbe: 'x', on: 'a1' }] as Event[]) s = r.apply(s, e).state
  expect([s.people.a.lapsed, s.people.a.awake, r.outstanding(s, 'a')]).toEqual([[], [], ['p+x']])
  const later = r.apply(s, { tick: 'a' }).state
  expect([later.people.a.lapsed, later.people.a.awake, r.outstanding(later, 'a')]).toEqual([['p+x'], [], []])
  expect(r.possible(later, { tick: 'a' })).toBe(false)
  // and a sign of life then gives one sending again
  expect(r.outstanding(r.apply(later, { wake: 'p+x', of: 'a' }).state, 'a')).toEqual(['p+x'])
})

// A resting pair comes back when the counterpart's mapping over it is verified: the own mapping is owed from that
// step, with no sign of life in between.
test('heads-apart-until-a-sign-of-life: the person that verifies owes its own resting mapping from that step', () => {
  const t = traces.find((x) => x.name === 'heads-apart-until-a-sign-of-life') as Trace
  const i = t.steps.findIndex((s) => 'fetchMapping' in s && s.on === 'a1')
  expect((t.steps[i - 1] as Trace['steps'][number]).after.stillOwed.a).toEqual([])
  expect((t.steps[i] as Trace['steps'][number]).after.stillOwed.a).toEqual(['p+x'])
  expect(t.steps.filter((s) => 'wake' in s).length).toBe(1)
  expect(t.expect.closed).toEqual({ a: { dormant: [], lapsed: [] }, b: { dormant: [], lapsed: [] } })
})
