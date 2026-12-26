// Two devices of one member in today's group log (src/lab/log-many/GROUP.md).
import { describe, expect, test } from 'vitest'
import { access } from 'rltp-context'
import { admits, arrive, asks, besideItself, copyOf, device, documents, found, isMember, leaves, passesOn, person, read, reserved, besideOwn, standing, stillAsks, type Device, type Envelope, type Group, type Person } from '../src/lab/log-many/group'

/** A founded the group and admitted B and C from the phone; the laptop starts from all the phone holds. */
async function begun (): Promise<{ g: Group, a: Person, b: Person, c: Person, T: Device, L: Device, B: Device, C: Device, first: Envelope[] }> {
  const [a, b, c] = [await person(0x10), await person(0x20), await person(0x30)]
  const g = await found(a)
  const T = device(g, a, 'A')
  const first = [(await admits(T, g, b)).entry, (await admits(T, g, c)).entry]
  const [B, C] = [device(g, b, 'B'), device(g, c, 'C')]
  await arrive(B, 'A', first)
  await arrive(C, 'A', first)
  return { g, a, b, c, T, L: copyOf(T), B, C, first }
}
const verdictOf = async (d: Device, e: Envelope): Promise<string | undefined> => (await read(d.replica.log)).verdict[e.id]
const kinds = (i: access.Intake): string[] => i.verdicts.map((v) => v.kind === 'held' ? `held: ${v.reason}` : v.kind)

describe('both devices write, neither knows of the other\'s entry', () => {
  test('they admit two people: both admissions count on every replica, in either order of arrival, and the next entry of either device stands after both', async () => {
    const { g, T, L, B, C } = await begun()
    const [d, e] = [await person(0x40), await person(0x50)]
    const p = await admits(T, g, d)
    const q = await admits(L, g, e)
    expect([p.verdict.kind, q.verdict.kind]).toEqual(['applied', 'applied'])
    expect(kinds(await arrive(B, 'A', [p.entry, q.entry]))).toEqual(['applied', 'applied'])
    expect(kinds(await arrive(C, 'A', [q.entry, p.entry]))).toEqual(['applied', 'applied'])
    await arrive(T, 'B', [q.entry])
    await arrive(L, 'B', [p.entry])
    const all = [T, L, B, C]
    for (const x of all) {
      expect(await standing(x.replica.log)).toEqual(await standing(T.replica.log))
      expect([await isMember(x.replica.log, d), await isMember(x.replica.log, e)]).toEqual(['yes', 'yes'])
      expect([await verdictOf(x, p.entry), await verdictOf(x, q.entry)]).toEqual(['canonical', 'canonical'])
    }
    expect((await read(T.replica.log)).heads).toEqual([p.entry.id, q.entry.id].sort())
    const next = await admits(L, g, await person(0x60))
    expect(next.entry.prev).toEqual([p.entry.id, q.entry.id].sort())
    expect((await read(L.replica.log)).heads).toEqual([next.entry.id])
  })

  test('they admit the same person, each with documents of its own: one member, both admissions count, the smaller id names the admission', async () => {
    const { g, T, L, B } = await begun()
    const d = await person(0x40)
    const p = await admits(T, g, d)
    const q = await admits(L, g, d)
    expect(p.entry.id).not.toBe(q.entry.id)
    await arrive(B, 'A', [q.entry, p.entry])
    const m = await read(B.replica.log)
    expect(m.members.filter((x) => x === d.anchor)).toHaveLength(1)
    expect([m.verdict[p.entry.id], m.verdict[q.entry.id]]).toEqual(['canonical', 'canonical'])
    expect(m.memberOp[d.anchor]).toBe([p.entry.id, q.entry.id].sort()[0])
  })

  test('they admit the same person with the same documents from the same place: it is one entry, and the second arrival has no effect', async () => {
    const { g, a, T, L, B } = await begun()
    const d = await person(0x40)
    const docs = await documents(g, a, d)
    const p = await admits(T, g, d, docs)
    const q = await admits(L, g, d, docs)
    expect(q.entry.id).toBe(p.entry.id)
    expect(kinds(await arrive(B, 'A', [p.entry]))).toEqual(['applied'])
    expect(kinds(await arrive(B, 'A', [q.entry]))).toEqual(['duplicate'])
    expect(besideOwn(B.replica.log, a.anchor)).toBe('no')
  })

  test('the same documents from two places: beside each other both admissions count; written after the other, the second does not', async () => {
    const { g, a, T, L, B } = await begun()
    const d = await person(0x40)
    const docs = await documents(g, a, d)
    await admits(L, g, await person(0x50))
    const p = await admits(T, g, d, docs)
    const q = await admits(L, g, d, docs)
    await arrive(B, 'A', [...Object.values(L.replica.log.accepted), p.entry])
    expect(Object.keys(B.replica.log.held)).toEqual([])
    expect([await verdictOf(B, p.entry), await verdictOf(B, q.entry)]).toEqual(['canonical', 'canonical'])
    // the contrast: the laptop has taken the phone's admission in, and writes the same once more
    const again = await begun()
    const docs2 = await documents(again.g, again.a, d)
    const first = await admits(again.T, again.g, d, docs2)
    await arrive(again.L, 'B', [first.entry])
    const second = await admits(again.L, again.g, d, docs2)
    expect(second.verdict.kind).toBe('applied')
    expect([await verdictOf(again.L, first.entry), await verdictOf(again.L, second.entry)]).toEqual(['canonical', 'not-canonical'])
  })

  test('both leave: from the same place it is one entry; from two places both stand, and the person is out on every replica', async () => {
    const one = await begun()
    expect((await leaves(one.L)).entry.id).toBe((await leaves(one.T)).entry.id)
    const { g, a, T, L, B, C } = await begun()
    const e = await admits(L, g, await person(0x50))
    const [x, y] = [await leaves(T), await leaves(L)]
    expect(x.entry.id).not.toBe(y.entry.id)
    expect(kinds(await arrive(B, 'A', [x.entry, e.entry, y.entry]))).toEqual(['applied', 'applied', 'applied'])
    expect(kinds(await arrive(C, 'A', [e.entry, y.entry, x.entry]))).toEqual(['applied', 'applied', 'applied'])
    expect(await standing(B.replica.log)).toEqual(await standing(C.replica.log))
    expect(await isMember(B.replica.log, a)).toBe('no')
    expect([await verdictOf(B, x.entry), await verdictOf(B, y.entry)]).toEqual(['canonical', 'canonical'])
  })

  test('thirty-three devices of one member each admit one person: the log has thirty-three heads, the next entry names thirty-two of them and is taken in', async () => {
    const a = await person(0x10)
    const g = await found(a)
    const T = device(g, a, 'A')
    const O = device(g, a, 'observer')
    const entries: Envelope[] = []
    for (let k = 0; k < 33; k++) entries.push((await admits(copyOf(T), g, await person(0x40 + 2 * k))).entry)
    expect(kinds(await arrive(O, 'A', entries)).every((v) => v === 'applied')).toBe(true)
    expect((await read(O.replica.log)).heads).toHaveLength(33)
    expect((await read(O.replica.log)).members).toHaveLength(34)
    const next = await leaves(O)
    expect(next.entry.prev).toHaveLength(access.PREV_MAX)
    expect(next.verdict.kind).toBe('applied')
    expect((await read(O.replica.log)).heads).toHaveLength(2)
  })
})

/** a generator of the same numbers for the same seed */
const dice = (seed: number) => (n: number): number => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n }

/** Devices admit new people and ask each other, in an order the dice give. `two`: the founder writes from a phone
 *  and a laptop; else every member has one device. Returns every entry of the log after its genesis, and the
 *  people. */
async function played (seed: number, two: boolean): Promise<{ g: Group, entries: Envelope[], a: Person, b: Person, c: Person }> {
  const roll = dice(seed)
  const { g, a, b, c, T, L, B, C, first } = await begun()
  const devices = two ? [T, L, B, C] : [T, B, C]
  const entries: Envelope[] = [...first]
  for (let step = 0, fresh = 0; step < 9; step++) {
    const d = devices[roll(devices.length)]!
    if (roll(10) < 7) {
      const w = await admits(d, g, await person(0x40 + 2 * fresh++))
      expect(w.verdict.kind).toBe('applied')
      entries.push(w.entry)
    } else {
      const other = devices[roll(devices.length)]!
      if (other !== d) await asks(d, other.contact, other.replica.log)
    }
  }
  return { g, entries, a, b, c }
}
function shuffled<X> (xs: readonly X[], roll: (n: number) => number): X[] {
  const out = [...xs]
  for (let i = out.length - 1; i > 0; i--) { const j = roll(i + 1); [out[i], out[j]] = [out[j]!, out[i]!] }
  return out
}

describe('any order', () => {
  test('forty plays with two devices of the founder: three replicas that take the entries in three orders come to the same members, the same verdicts and the same heads, and hold nothing back', async () => {
    let beside = 0
    for (let seed = 1; seed <= 40; seed++) {
      const { g, entries, a, b } = await played(seed, true)
      const roll = dice(seed * 7919)
      const seen: unknown[] = []
      for (let k = 0; k < 3; k++) {
        const O = device(g, b, 'B')
        await arrive(O, 'A', shuffled(entries, roll))
        const s = await standing(O.replica.log)
        expect(s.held).toEqual([])
        expect(s.members).toHaveLength(entries.length + 1)
        seen.push(s)
        if (k === 0 && besideOwn(O.replica.log, a.anchor) === 'yes') beside++
      }
      expect(seen[1]).toEqual(seen[0])
      expect(seen[2]).toEqual(seen[0])
    }
    // the plays are not all of one kind: in some the two devices wrote beside each other, in some they did not
    expect(beside).toBeGreaterThan(5)
    expect(beside).toBeLessThan(40)
  }, 60_000)
})

describe('one device left the group, the other does not know yet', () => {
  test('the laptop goes on admitting: the people it admits are members on every replica, the person who admitted them is not', async () => {
    const { g, a, T, L, B, C } = await begun()
    const [d, e] = [await person(0x40), await person(0x50)]
    const gone = await leaves(T)
    const p = await admits(L, g, d)
    const q = await admits(L, g, e)
    expect([p.verdict.kind, q.verdict.kind]).toEqual(['applied', 'applied'])
    await arrive(B, 'A', [gone.entry, p.entry, q.entry])
    await arrive(C, 'A', [p.entry, q.entry, gone.entry])
    for (const x of [B, C]) {
      expect(await isMember(x.replica.log, a)).toBe('no')
      expect([await isMember(x.replica.log, d), await isMember(x.replica.log, e)]).toEqual(['yes', 'yes'])
      expect([await verdictOf(x, p.entry), await verdictOf(x, q.entry)]).toEqual(['canonical', 'canonical'])
    }
    expect(await standing(B.replica.log)).toEqual(await standing(C.replica.log))
  })

  test('once the laptop has taken the leave in, what it writes is held back, on its own replica and on the others, and admits nobody', async () => {
    const { g, T, L, B } = await begun()
    const gone = await leaves(T)
    await arrive(B, 'A', [gone.entry])
    expect((await asks(L, 'B', B.replica.log)).applied).toEqual([gone.entry.id])
    const f = await person(0x60)
    const late = await admits(L, g, f)
    expect(late.verdict).toEqual({ kind: 'held', reason: 'ineligible' })
    // what a device holds back of its own is kept apart from what a contact sent
    expect(L.replica.log.held[late.entry.id]?.source).toBe('self')
    expect(kinds(await arrive(B, 'A', [late.entry]))).toEqual(['held: ineligible'])
    expect(B.replica.log.held[late.entry.id]?.source).toBe('A')
    // a replica that holds an entry back does not stand as one that does not
    expect((await standing(B.replica.log)).held).toEqual([late.entry.id])
    expect((await standing(T.replica.log)).held).toEqual([])
    expect((await read(B.replica.log)).members).not.toContain(f.anchor)
    expect(await isMember(B.replica.log, f)).toBe('undetermined')
  })

  test('with one device this does not come about: after its own leave the device stands after it, and what it writes is held back', async () => {
    const { g, T, B } = await begun()
    const gone = await leaves(T)
    const f = await person(0x60)
    const late = await admits(T, g, f)
    expect(late.entry.prev).toEqual([gone.entry.id])
    expect(late.verdict).toEqual({ kind: 'held', reason: 'ineligible' })
    expect(kinds(await arrive(B, 'A', [gone.entry, late.entry]))).toEqual(['applied', 'held: ineligible'])
  })

  test('the only member leaves on the phone while the laptop admits someone: the group is dissolved, and the admitted person is no member though the admission counts', async () => {
    const a = await person(0x10)
    const g = await found(a)
    const T = device(g, a, 'A')
    const L = copyOf(T)
    const b = await person(0x20)
    const gone = await leaves(T)
    const p = await admits(L, g, b)
    for (const order of [[gone.entry, p.entry], [p.entry, gone.entry]]) {
      const O = device(g, b, 'B')
      expect(kinds(await arrive(O, 'A', order))).toEqual(['applied', 'applied'])
      const m = await read(O.replica.log)
      expect(m.dissolved).toBe(true)
      expect(m.verdict[p.entry.id]).toBe('canonical')
      expect(await isMember(O.replica.log, b)).toBe('no')
    }
  })
})

describe('how an entry of one device reaches the other', () => {
  test('not by being passed on: who takes an entry in passes it to the members it invited or was invited by, never back to the contact it came from', async () => {
    const { g, a, b, T, L, B } = await begun()
    const d = await person(0x40)
    const D = device(g, d, 'D')
    const byB = await admits(B, g, d)
    await arrive(D, 'B', Object.values(B.replica.log.accepted).filter((e) => e.op !== 'group.genesis'))
    expect(Object.keys(D.replica.log.held)).toEqual([])
    await arrive(T, 'B', [byB.entry])
    await arrive(L, 'B', [byB.entry])
    // the phone writes; B was invited by A and invited D, D was invited by B
    const p = await admits(T, g, await person(0x50))
    const atB = await arrive(B, 'A', [p.entry])
    expect(atB.applied).toEqual([p.entry.id])
    expect(await passesOn(B, atB.applied, [{ member: a.anchor, contact: 'A' }, { member: d.anchor, contact: 'D' }], 'A')).toEqual(['D'])
    const atD = await arrive(D, 'B', [p.entry])
    expect(await passesOn(D, atD.applied, [{ member: b.anchor, contact: 'B' }], 'B')).toEqual([])
    // the contrast: an entry that came from someone else is passed to A
    expect(await passesOn(B, atB.applied, [{ member: a.anchor, contact: 'A' }, { member: d.anchor, contact: 'D' }], 'D')).toEqual(['A'])
    expect(Object.hasOwn(L.replica.log.accepted, p.entry.id)).toBe(false)
  })

  test('by asking: the laptop asks a contact for what it lacks and gets the phone\'s entry; then both devices stand the same', async () => {
    const { g, T, L, B } = await begun()
    const p = await admits(T, g, await person(0x50))
    await arrive(B, 'A', [p.entry])
    expect(await asks(L, 'B', B.replica.log)).toEqual({ applied: [p.entry.id], carried: 1, pages: 1 })
    expect(await standing(L.replica.log)).toEqual(await standing(T.replica.log))
  })

  test('an answer longer than one page: the laptop takes every page and has all the phone wrote', async () => {
    const { g, T, L, B } = await begun()
    const written: Envelope[] = []
    for (let k = 0; k < 5; k++) written.push((await admits(T, g, await person(0x40 + 2 * k))).entry)
    await arrive(B, 'A', written)
    // a page that carries one entry: the bound is the size of the largest of them
    const bound = Math.max(...written.map((e) => access.envelopeBytes(e)))
    const got = await asks(L, 'B', B.replica.log, undefined, bound)
    expect(got.pages).toBe(5)
    expect(got.carried).toBe(5)
    expect(got.applied).toEqual(written.map((e) => e.id))
    expect(await standing(L.replica.log)).toEqual(await standing(T.replica.log))
  })
})

describe('a contact lacks a parent of an entry and asks for it', () => {
  /** the laptop wrote two entries, and only the second reached B */
  async function oneMissing (): Promise<Awaited<ReturnType<typeof begun>> & { q1: Envelope, q2: Envelope, want: string[] }> {
    const s = await begun()
    const q1 = (await admits(s.L, s.g, await person(0x40))).entry
    const q2 = (await admits(s.L, s.g, await person(0x50))).entry
    const i = await arrive(s.B, 'A', [q2])
    expect(kinds(i)).toEqual(['held: missing-parent'])
    expect(i.want).toEqual([q1.id])
    expect(stillAsks(s.B, 'A')).toEqual([q1.id])
    expect(reserved(s.B, q2.id)).toBe(true)
    return { ...s, q1, q2, want: i.want! }
  }

  test('the laptop answers: the parent arrives, both entries are taken in', async () => {
    const { g, T, L, B, q1, q2, want } = await oneMissing()
    // an entry the phone sends meanwhile is no answer: the request still runs
    expect(kinds(await arrive(B, 'A', [(await admits(T, g, await person(0x60))).entry]))).toEqual(['applied'])
    expect(reserved(B, q2.id)).toBe(true)
    // B names the phone's entry as what it has, the laptop does not know it: it sends the parent and the two
    // entries before it, which B holds already
    expect(await asks(B, 'A', L.replica.log, want)).toEqual({ applied: [q1.id, q2.id], carried: 3, pages: 1 })
    expect(Object.keys(B.replica.log.held)).toEqual([])
    expect(stillAsks(B, 'A')).toEqual([])
  })

  test('the phone answers, and it does not hold the parent: B notes that this contact lacks it and does not ask that contact for it again; the laptop\'s later entries are held back too', async () => {
    const { g, a, b, T, L, B, q1, q2, want } = await oneMissing()
    expect(await asks(B, 'A', T.replica.log, want)).toEqual({ applied: [], carried: 0, pages: 1 })
    expect(stillAsks(B, 'A')).toEqual([])
    expect(reserved(B, q2.id)).toBe(false)
    expect(Object.keys(B.replica.log.held)).toEqual([q2.id])
    const q3 = (await admits(L, g, await person(0x60))).entry
    const later = await arrive(B, 'A', [q3])
    expect(kinds(later)).toEqual(['held: missing-parent'])
    expect(later.want).toBeNull()
    expect(stillAsks(B, 'A')).toEqual([])
    expect(Object.keys(B.replica.log.held).sort()).toEqual([q2.id, q3.id].sort())
    expect(await isMember(B.replica.log, a)).toBe('undetermined')
    expect(besideOwn(B.replica.log, a.anchor)).toBe('undetermined')
    expect(besideOwn(B.replica.log, b.anchor)).toBe('no')
    // what heals it: B asks for all it lacks, not for the parent by name, and the laptop answers
    expect((await asks(B, 'A', L.replica.log)).applied.sort()).toEqual([q1.id, q2.id, q3.id].sort())
    expect(Object.keys(B.replica.log.held)).toEqual([])
  })
})

describe('what the members read from the log', () => {
  test('two devices wrote apart: every member who holds both entries reads them as entries of one member beside each other, and which entries they are', async () => {
    const { g, a, b, T, L, B, C } = await begun()
    const p = await admits(T, g, await person(0x40))
    const q = await admits(L, g, await person(0x50))
    await arrive(B, 'A', [p.entry])
    expect(besideOwn(B.replica.log, a.anchor)).toBe('no')
    await arrive(B, 'A', [q.entry])
    await arrive(C, 'B', [q.entry, p.entry])
    for (const x of [B, C]) {
      expect(besideOwn(x.replica.log, a.anchor)).toBe('yes')
      expect(besideItself(x.replica.log, a.anchor)).toEqual([[p.entry.id, q.entry.id].sort()])
      expect(besideOwn(x.replica.log, b.anchor)).toBe('no')
    }
    // an entry of the member that waits here takes nothing from what the accepted ones show
    await admits(L, g, await person(0x60))
    const orphan = await admits(L, g, await person(0x70))
    expect(kinds(await arrive(B, 'A', [orphan.entry]))).toEqual(['held: missing-parent'])
    expect(besideOwn(B.replica.log, a.anchor)).toBe('yes')
  })

  test('forty plays in which every member has one device and the log never has more than three heads: no log shows a member beside itself, in any order of arrival', async () => {
    for (let seed = 1; seed <= 40; seed++) {
      const { g, entries, a, b, c } = await played(seed, false)
      const O = device(g, b, 'B')
      await arrive(O, 'A', shuffled(entries, dice(seed * 104729)))
      expect(Object.keys(O.replica.log.held)).toEqual([])
      expect((await read(O.replica.log)).heads.length).toBeLessThanOrEqual(3)
      for (const who of [a, b, c]) expect(besideOwn(O.replica.log, who.anchor)).toBe('no')
    }
  }, 60_000)

  test('one device per member is enough for the sign once the log has more heads than an entry names: with thirty-two heads the device\'s next entry stands after its own, with thirty-three it leaves its own out and stands beside it', async () => {
    for (const [members, shows] of [[32, 'no'], [33, 'yes']] as const) {
      const a = await person(0x10)
      const g = await found(a)
      const T = device(g, a, 'A')
      // the founder admits the others one after the other; each of them has one device that holds all of it
      const people = [a]
      for (let k = 1; k < members; k++) { const p = await person(0x10 + 2 * k); people.push(p); await admits(T, g, p) }
      const start = Object.values(T.replica.log.accepted).filter((e) => e.op !== 'group.genesis')
      const devices = [T]
      for (const p of people.slice(1)) { const d = device(g, p, 'P'); await arrive(d, 'A', start); expect(Object.keys(d.replica.log.held)).toEqual([]); devices.push(d) }
      // every member admits one person from the same place
      const written: Envelope[] = []
      for (const [k, d] of devices.entries()) written.push((await admits(d, g, await person(0x80 + 2 * k))).entry)
      // the member whose entry sorts last takes all the others in and writes again
      const last = devices[written.map((e) => e.id).indexOf([...written.map((e) => e.id)].sort().at(-1)!)]!
      const own = written[devices.indexOf(last)]!
      await arrive(last, 'P', written.filter((e) => e !== own))
      expect((await read(last.replica.log)).heads).toHaveLength(members)
      const next = await admits(last, g, await person(0xf0))
      expect(next.verdict.kind).toBe('applied')
      expect(next.entry.prev).toHaveLength(32)
      expect(next.entry.prev.includes(own.id)).toBe(members === 32)
      expect(besideOwn(last.replica.log, last.who.anchor)).toBe(shows)
      expect(besideItself(last.replica.log, last.who.anchor)).toEqual(members === 32 ? [] : [[own.id, next.entry.id].sort()])
    }
  }, 60_000)

  test('the log names one member: nothing in an entry tells the devices apart, so an entry of a device the person has removed is taken in like any other', async () => {
    const { g, a, T, L, B } = await begun()
    // the removal is written in the person's own log; the group log has no entry for it
    const p = await admits(T, g, await person(0x40))
    const q = await admits(L, g, await person(0x50))
    expect([p.entry.author, q.entry.author]).toEqual([a.anchor, a.anchor])
    expect(p.entry.proof.signatures?.map((s) => s.signer)).toEqual([a.anchor])
    expect(q.entry.proof.signatures?.map((s) => s.signer)).toEqual([a.anchor])
    expect(kinds(await arrive(B, 'A', [p.entry, q.entry]))).toEqual(['applied', 'applied'])
    expect((await read(B.replica.log)).members.filter((m) => m === a.anchor)).toHaveLength(1)
  })
})
