// The foundation under a log of several writers, its exchange, and two rule sets on it
// (src/lab/log-foundation/FOUNDATION.md). Each promise has a run that holds it; where the page names one, a run
// that is wrong on purpose fails at the step named.
import { describe, expect, test } from 'vitest'
import { readFileSync } from 'node:fs'
import { isDeepStrictEqual } from 'node:util'
import { closure, contentId, copy, DEPTH_MAX, genesis, heads, heights, idOf, isAncestor, join, missingContents, order, owned, plain, PREV_MAX, replica, take, takeContent, whole, write, type Entry, type Replica } from '../src/lab/log-foundation/graph'
import { ask, catchUp, fetchContents, gaps, page, repair, serve, type Party } from '../src/lab/log-foundation/exchange'
import { devices, group, judge, mayServe, reach } from '../src/lab/log-foundation/rules'

const person = (): Entry => genesis('founder', 'person', { founder: 'founder' })
const ids = (es: Entry[]): string[] => es.map((e) => e.id)
/** every order in which a list can arrive */
function * arrivals<T> (xs: T[]): Generator<T[]> {
  if (xs.length <= 1) { yield xs; return }
  for (let i = 0; i < xs.length; i++) for (const rest of arrivals([...xs.slice(0, i), ...xs.slice(i + 1)])) yield [xs[i] as T, ...rest]
}
const viewOf = (r: Replica) => { const v = devices(r); return { devices: v.devices, settings: v.settings } }

/** three devices of one person, admitted by the founder key on the first device, each with a replica */
function three () {
  const g = person()
  const A = replica(g)
  const admits = ['dev-A', 'dev-B', 'dev-C'].map((device) => write(A, 'founder', 'admit', { device, caps: device === 'dev-A' ? ['write', 'manage'] : ['write'] }))
  const B = copy(A), C = copy(A)
  return { g, A, B, C, admits }
}

const effectOf = (r: Replica, e: Entry) => judge(r).find((j) => j.id === e.id)!
/** an entry made by hand over the predecessors given, without the writer's replica */
const made = (r: Replica, prev: string[], writer: string, kind: string, body: unknown): Entry => { const e = { log: r.log, prev, writer, kind, body, content: [] as string[] }; return { ...e, id: idOf(e) } }
/** a replica with nothing but what is in its entries: rebuilt, so that nothing a call may have left behind is there */
const rebuilt = (r: Replica): Replica => { const n = replica(r.accepted[r.log] as Entry); for (const e of order(r)) take(n, e); for (const [k, t] of Object.entries(r.contents)) takeContent(n, k, t); return n }

describe('the foundation: predecessors, heads, one order', () => {
  test('whatever the order of arrival, a replica that has the same entries has the same heads, the same order and holds nothing back; until the last predecessor is there, what waits for it is held and is in no order', () => {
    const { A, B } = three()
    const base = copy(A)
    const x = write(A, 'dev-A', 'set', { field: 'name', value: 'x' })
    const y = write(B, 'dev-B', 'set', { field: 'name', value: 'y' })
    take(A, y)
    const z = write(A, 'dev-A', 'set', { field: 'name', value: 'z' })          // names both x and y
    expect(z.prev).toEqual([x.id, y.id].sort())
    const want = { heads: heads(A), order: ids(order(A)) }
    let n = 0
    for (const seq of arrivals([x, y, z])) {
      n++
      const r = copy(base)
      for (const [i, e] of seq.entries()) {
        take(r, e)
        const there = new Set(seq.slice(0, i + 1).map((s) => s.id))
        // z waits exactly as long as one of its two predecessors is missing
        expect(Object.keys(r.held), `${n}/${i}`).toEqual(there.has(z.id) && !(there.has(x.id) && there.has(y.id)) ? [z.id] : [])
        expect(ids(order(r)).includes(z.id), `${n}/${i}`).toBe(there.has(x.id) && there.has(y.id) && there.has(z.id))
      }
      expect({ heads: heads(r), order: ids(order(r)) }).toEqual(want)
    }
    expect(n).toBe(6)
  })

  test('the order: an entry stands after all its ancestors (height), and of two entries of the same height the one with the smaller id stands first; "ancestors first, then by id" cannot be met, and the three entries that show it are these', () => {
    // search a triple: A writes c, then a; B writes b beside them; with a < b < c
    let found: { a: Entry, b: Entry, c: Entry, r: Replica } | undefined
    for (let v = 0; v < 400 && !found; v++) {
      const { A, B } = three()
      const c = write(A, 'dev-A', 'set', { field: 'f', value: `c${v}` })
      const a = write(A, 'dev-A', 'set', { field: 'f', value: `a${v}` })
      const b = write(B, 'dev-B', 'set', { field: 'f', value: `b${v}` })
      take(A, b)
      if (a.id < b.id && b.id < c.id) found = { a, b, c, r: A }
    }
    expect(found).toBeDefined()
    const { a, b, c, r } = found!
    // by id alone: a, b, c; but c is an ancestor of a: "then by id" would need a before b, b before c, c before a
    expect(isAncestor(r, c.id, a.id)).toBe(true)
    const h = heights(r)
    expect([h.get(b.id), h.get(a.id)]).toEqual([h.get(c.id), (h.get(c.id) as number) + 1])
    // height first: b and c (same height) by id, then a
    const o = ids(order(r)).filter((id) => [a.id, b.id, c.id].includes(id))
    expect(o).toEqual([b.id, c.id, a.id])
    // and for every entry of the replica: all its ancestors stand before it; same height means ascending id
    const all = order(r)
    for (const [i, e] of all.entries()) for (const anc of closure(r, e.prev)) expect(ids(all).indexOf(anc)).toBeLessThan(i)
    for (let i = 1; i < all.length; i++) if (h.get(all[i - 1]!.id) === h.get(all[i]!.id)) expect(all[i - 1]!.id < all[i]!.id).toBe(true)
  })

  test('what is not an entry of this log in this form is refused and leaves nothing: something that has not the fields of an entry, another log, a wrong id, no predecessor, too many, a predecessor twice, two predecessors in the wrong order; the genesis again is a duplicate, a changed genesis is refused', () => {
    const { A, B } = three()
    const x = write(A, 'dev-A', 'set', { field: 'f', value: 1 })
    const y = write(B, 'dev-B', 'set', { field: 'f', value: 2 })
    take(A, y)
    const good = write(copy(A), 'dev-A', 'set', { field: 'f', value: 3 })     // names x and y
    expect(good.prev).toHaveLength(2)
    const before = copy(A)
    const other = genesis('founder', 'person', { founder: 'someone else' })
    const with_ = (over: Partial<Entry>): Entry => { const e = { ...good, ...over }; return { ...e, id: idOf(e) } }
    expect(take(A, with_({ log: other.id }))).toBe('refused: another log')
    expect(take(A, { ...good, body: { field: 'f', value: 4 } })).toBe('refused: the id is not the digest of the entry')
    expect(take(A, with_({ prev: [] }))).toBe('refused: no predecessor')
    expect(take(A, with_({ prev: Array.from({ length: PREV_MAX + 1 }, (_, i) => `e:${String(i).padStart(3, '0')}`) }))).toBe(`refused: more than ${PREV_MAX} predecessors`)
    expect(take(A, with_({ prev: [x.id, x.id] }))).toBe('refused: the predecessors are not sorted and distinct')
    expect(take(A, with_({ prev: [...good.prev].reverse() }))).toBe('refused: the predecessors are not sorted and distinct')
    const g = A.accepted[A.log] as Entry
    expect(take(A, copy(g))).toBe('duplicate')
    expect(take(A, { ...copy(g), body: { founder: 'another' } })).toBe('refused: no predecessor')
    // what has not every field of an entry, each of its kind, is no entry
    for (const odd of [null, 'entry', 5, [], {}, { ...good, prev: undefined }, { ...good, prev: 'e:x' }, { ...good, prev: [1] }, { ...good, content: null }, { ...good, writer: null }, { ...good, kind: 5 }, { ...good, id: undefined }, (() => { const { body, ...rest } = good; return rest })()]) expect(take(A, odd as unknown as Entry), JSON.stringify(odd)).toBe('refused: not an entry')
    expect(A).toEqual(before)
    expect(take(A, good)).toBe('accepted')
    expect(take(A, good)).toBe('duplicate')
  })

  test('33 devices are admitted beside one another: an entry of a device that names only the first 32 heads does not come after its own admission and has no effect (the wrong run); with the heads joined first it does; a join changes nothing by itself', () => {
    const g = person()
    const base = replica(g)
    const keys = Array.from({ length: PREV_MAX + 1 }, (_, i) => `dev-${String(i).padStart(2, '0')}`)
    // the founder key admits each device on a copy of its own: 33 heads
    const admits = keys.map((device) => write(copy(base), 'founder', 'admit', { device, caps: ['write'] }))
    const A = copy(base)
    for (const e of admits) take(A, e)
    expect(heads(A)).toHaveLength(PREV_MAX + 1)
    const lastHead = heads(A)[PREV_MAX] as string
    const who = (admits.find((e) => e.id === lastHead)!.body as { device: string }).device      // the device whose admission is the 33rd head
    expect(() => write(copy(A), who, 'set', { field: 'name', value: 'mine' })).toThrow('join first')
    // wrong on purpose: the writer names the first 32 heads only
    const W = copy(A)
    const cut = made(W, heads(W).slice(0, PREV_MAX), who, 'set', { field: 'name', value: 'mine' })
    expect(take(W, cut)).toBe('accepted')
    expect(isAncestor(W, lastHead, cut.id)).toBe(false)
    expect(effectOf(W, cut).effect).toBe('no effect: its writer may not write at this place')
    expect(devices(W).settings.name).toBeUndefined()
    // right: join, then write
    const R = copy(A)
    const viewBefore = viewOf(R)
    const joined = join(R, who)
    expect(joined).toHaveLength(1)
    expect(effectOf(R, joined[0]!).effect).toBe('structure only')
    expect(viewOf(R)).toEqual(viewBefore)
    const ok = write(R, who, 'set', { field: 'name', value: 'mine' })
    for (const e of admits) expect(isAncestor(R, e.id, ok.id)).toBe(true)
    expect(effectOf(R, ok).effect).toBe('in effect')
    expect(devices(R).settings.name).toEqual({ value: 'mine', by: ok.id })
  })
})

describe('the exchange: have, pages, repair, contents', () => {
  /** A wrote n settings with a text each; B and C have none of them */
  function ahead (n: number) {
    const t = three()
    const written = Array.from({ length: n }, (_, i) => write(t.A, 'dev-A', 'set', { field: `f${i}`, value: i }, [`text ${i}`]))
    return { ...t, written }
  }
  test('a replica catches up in pages of any whole size and ends with the same entries, heads and order; the answerer keeps nothing between pages; nothing held is ever sent', () => {
    for (const limit of [1, 2, 3, 7, 50]) {
      const { A, B, written } = ahead(9)
      const round = catchUp(B, A, limit)
      expect(round.entries, String(limit)).toBe(written.length)
      expect(round.asked, String(limit)).toBe(Math.max(1, Math.ceil(written.length / limit)))
      expect(round.taken.every((x) => x === 'accepted')).toBe(true)
      expect({ heads: heads(B), order: ids(order(B)) }).toEqual({ heads: heads(A), order: ids(order(A)) })
    }
    // a page is a function of the replica and the request alone: every page of an answer, asked of a replica that
    // was rebuilt from its entries before each call, is the page the first replica gives
    const { A, B } = ahead(5)
    const q0 = ask(B)
    const pagesOf = (giver: () => Replica): string[][] => { const out: string[][] = []; for (let q = q0; ;) { const p = page(giver(), q, 2); out.push(ids(p.entries)); if (p.next === undefined) return out; if (out.length > 10) throw new Error('an answer that does not end'); q = { ...q0, after: p.next } } }
    const straight = pagesOf(() => A)
    expect(straight).toHaveLength(3)
    expect(pagesOf(() => rebuilt(A))).toEqual(straight)
    expect(straight.flat()).toEqual(ids(order(A)).filter((id) => !B.accepted[id]))
    // a page has at least one entry
    for (const bad of [0, -1, 1.5]) expect(() => serve(A, q0, bad)).toThrow('whole number')
    // an entry the answerer holds back is not in an answer
    const lone = write(copy(A), 'dev-A', 'set', { field: 'late', value: 1 })
    const child = made(A, [lone.id], 'dev-A', 'set', { field: 'later', value: 2 })
    expect(take(A, child)).toBe(`held: missing ${lone.id}`)
    expect(ids(page(A, ask(B), 100).entries)).not.toContain(child.id)
  })

  test('a third device gets every entry from the second and never talks to the first; entries of the first arrive unchanged (the texts are another matter: see the contents)', () => {
    const { A, B, C, written } = ahead(4)
    catchUp(B, A)
    catchUp(C, B)
    expect(ids(order(C))).toEqual(ids(order(A)))
    for (const e of written) expect(C.accepted[e.id]).toEqual(e)
    expect(viewOf(C)).toEqual(viewOf(A))
  })

  test('a page that does not arrive ends the round; entries that arrive without their predecessors are held; a repair brings exactly what is missing and nothing else; a lost repair and the same entries again do not heal, the next round does, with nothing remembered of the failure', () => {
    const { A, B, written } = ahead(6)
    expect(catchUp(copy(B), A, 2, [0])).toEqual({ asked: 1, entries: 0, taken: [], refused: 0 })
    // the entries of the second page arrive on their own (as when they are pushed one by one)
    const [m1, m2, e3, e4] = written as [Entry, Entry, Entry, Entry, Entry, Entry]
    for (const e of [e3, e4]) expect(take(B, e)).toMatch(/^held: missing/)
    expect(gaps(B)).toEqual([m2.id])
    // the repair is lost; the same entries delivered again do not help
    expect(repair(B, A, true)).toEqual({ asked: 1, entries: 0, taken: [], refused: 0 })
    for (const e of [e3, e4]) expect(take(B, e)).toMatch(/^held: missing/)
    // a repair that arrives brings m1 and m2, and not the two entries A has beyond e4
    const viaRepair = copy(B)
    const r = repair(viaRepair, A)
    expect([r.entries, r.taken]).toEqual([2, ['accepted', 'accepted']])
    expect(Object.keys(viaRepair.held)).toEqual([])
    expect(ids(order(viaRepair)).filter((id) => written.some((w) => w.id === id))).toEqual(ids([m1, m2, e3, e4]))
    // without any repair, a new round alone heals
    catchUp(B, A, 2)
    expect(Object.keys(B.held)).toEqual([])
    expect(ids(order(B))).toEqual(ids(order(A)))
  })

  test('the same heads do not mean the same holdings: a replica is whole only with nothing held back and with every content its entries name, each being what its name says; it says which it lacks, and gets them from any replica that has them', () => {
    const { A, B, C, written } = ahead(3)
    catchUp(B, A)
    expect(heads(B)).toEqual(heads(A))
    expect([whole(A), whole(B)]).toEqual([true, false])
    expect(missingContents(B)).toEqual([0, 1, 2].map((i) => contentId(`text ${i}`)).sort())
    // C gets entries from B, which has no contents: C is not whole either, and B cannot help it
    catchUp(C, B)
    expect(fetchContents(C, B)).toBe(0)
    expect(whole(C)).toBe(false)
    // a source that gives another text under the name: not taken, and the replica is still not whole
    const liar = copy(A)
    for (const k of Object.keys(liar.contents)) liar.contents[k] = 'wrong'
    expect(fetchContents(copy(B), liar)).toBe(0)
    const fooled = copy(B); fooled.contents[contentId('text 0')] = 'wrong'; fooled.contents[contentId('text 1')] = 'text 1'; fooled.contents[contentId('text 2')] = 'text 2'
    expect([missingContents(fooled), whole(fooled)]).toEqual([[], false])
    expect(fetchContents(B, A)).toBe(3)
    expect(fetchContents(C, B)).toBe(3)
    expect([whole(B), whole(C)]).toEqual([true, true])
    for (let i = 0; i < 3; i++) expect(C.contents[contentId(`text ${i}`)]).toBe(`text ${i}`)
    // with all contents and one entry held back, a replica is not whole
    const gap = copy(C)
    const lone = write(copy(A), 'dev-A', 'set', { field: 'late', value: 1 })
    expect(take(gap, made(gap, [lone.id], 'dev-A', 'set', { field: 'later', value: 2 }))).toMatch(/^held/)
    expect([missingContents(gap), whole(gap)]).toEqual([[], false])
    expect(written).toHaveLength(3)
  })
})

describe('the devices of a person', () => {
  test('a right is judged by what stands before an entry, not by where the order puts it: an admission that stands lower in the order and is no ancestor gives no right; the same entry written with the admission before it is in effect', () => {
    const { A } = three()
    const other = copy(A)
    const admit = write(A, 'founder', 'admit', { device: 'dev-D', caps: ['write'] })
    // the other branch: something unrelated, then an entry of dev-D that has not the admission before it
    write(other, 'dev-A', 'set', { field: 'unrelated', value: 1 })
    const early = write(other, 'dev-D', 'set', { field: 'name', value: 'early' })
    take(A, other.accepted[early.prev[0]!] as Entry); take(A, early)
    const o = ids(order(A))
    expect(o.indexOf(admit.id)).toBeLessThan(o.indexOf(early.id))            // the admission stands lower
    expect(isAncestor(A, admit.id, early.id)).toBe(false)                    // and not before it
    expect(effectOf(A, early).effect).toBe('no effect: its writer may not write at this place')
    expect(devices(A).settings.name).toBeUndefined()
    const late = write(A, 'dev-D', 'set', { field: 'name', value: 'late' })
    expect(isAncestor(A, admit.id, late.id)).toBe(true)
    expect(effectOf(A, late).effect).toBe('in effect')
    expect(devices(A).settings.name).toEqual({ value: 'late', by: late.id })
  })

  test('two settings of one thing written beside one another: the one of greater rank holds, on every replica and in every order of arrival; rank is height, then id, worked out here apart from the order', () => {
    const { A, B, C } = three()
    const block = write(A, 'dev-A', 'set', { field: 'blocked:friend', value: true })
    const unblock = write(B, 'dev-B', 'set', { field: 'blocked:friend', value: false })
    const views = new Set<string>()
    for (const seq of arrivals([block, unblock])) { const r = copy(C); for (const e of seq) take(r, e); views.add(JSON.stringify(viewOf(r))) }
    expect(views.size).toBe(1)
    take(C, block); take(C, unblock)
    // both have the same predecessors, so the same height: the greater id holds
    expect(block.prev).toEqual(unblock.prev)
    const winner = block.id > unblock.id ? block : unblock
    expect(devices(C).settings['blocked:friend']).toEqual({ value: (winner.body as { value: boolean }).value, by: winner.id })
    // a setting written after both, on a third device, holds whatever its id
    const third = write(C, 'dev-C', 'set', { field: 'blocked:friend', value: true })
    expect(devices(C).settings['blocked:friend']).toEqual({ value: true, by: third.id })
  })

  test('who manages (decided 24 Nov: the main device couples and removes): a device never admitted has no effect; a device without the right to manage admits nobody; a managing device admits with "write" and cannot pass "manage" on; the founder key is no device, cannot be admitted and sets nothing', () => {
    const { C } = three()
    const stranger = write(copy(C), 'dev-X', 'set', { field: 'name', value: 'x' })
    take(C, stranger)
    expect(effectOf(C, stranger).effect).toBe('no effect: its writer may not write at this place')
    const byB = write(C, 'dev-B', 'admit', { device: 'dev-Y', caps: ['write'] })
    const ofY = write(C, 'dev-Y', 'set', { field: 'name', value: 'y' })
    expect([effectOf(C, byB).effect, effectOf(C, ofY).effect]).toEqual(['no effect: its writer may not manage at this place', 'no effect: its writer may not write at this place'])
    const pass = write(C, 'dev-A', 'admit', { device: 'dev-Z', caps: ['write', 'manage'] })
    expect(effectOf(C, pass).effect).toBe('no effect: a device does not pass on the right to manage')
    const plain = write(C, 'dev-A', 'admit', { device: 'dev-Z', caps: ['write'] })
    expect(effectOf(C, plain).effect).toBe('in effect')
    const self = write(C, 'founder', 'admit', { device: 'founder', caps: ['write'] })
    const sets = write(C, 'founder', 'set', { field: 'name', value: 'f' })
    expect([effectOf(C, self).effect, effectOf(C, sets).effect]).toEqual(['no effect: the founder key is no device', 'no effect: its writer may not write at this place'])
    expect(devices(C).settings.name).toBeUndefined()
    expect(reach(C)).toEqual(['dev-A', 'dev-B', 'dev-C', 'dev-Z'])
    expect(Object.keys(devices(C).devices)).not.toContain('founder')
  })

  test('a removed device: what it wrote before the removal is in effect; what it wrote beside the removal has no effect (decided 24 Dec 2026), whatever arrives first; what it writes after the removal has none; it is out of reach for every replica that has the removal', () => {
    const { A, B, C } = three()
    const earlier = write(B, 'dev-B', 'set', { field: 'name', value: 'earlier' })
    take(A, earlier)                                                              // A knows it, then removes B
    const removal = write(A, 'dev-A', 'remove', { device: 'dev-B' })
    const beside = write(B, 'dev-B', 'set', { field: 'name', value: 'beside' })   // B has not seen the removal
    take(B, removal)
    const after = write(B, 'dev-B', 'set', { field: 'name', value: 'after' })
    for (const e of [earlier, removal, beside, after]) take(C, e)
    expect(isAncestor(C, earlier.id, removal.id)).toBe(true)
    expect([isAncestor(C, removal.id, beside.id), isAncestor(C, beside.id, removal.id)]).toEqual([false, false])
    expect(effectOf(C, earlier)).toEqual({ id: earlier.id, kind: 'set', writer: 'dev-B', effect: 'in effect' })
    expect(effectOf(C, beside)).toEqual({ id: beside.id, kind: 'set', writer: 'dev-B', effect: 'no effect: written beside the removal of its writer' })
    expect(effectOf(C, after).effect).toBe('no effect: its writer was removed before it')
    expect(devices(C).settings.name).toEqual({ value: 'earlier', by: earlier.id })
    // the same on a replica that took the entries the other way round
    const D = copy(three().C)
    for (const e of [earlier, beside, after, removal]) take(D, e)
    expect(effectOf(D, beside).effect).toBe('no effect: written beside the removal of its writer')
    expect(devices(D).settings.name).toEqual({ value: 'earlier', by: earlier.id })
    expect(devices(D).fallen.map((e) => e.id)).toEqual([beside.id])
    expect([reach(C), reach(A)]).toEqual([['dev-A', 'dev-C'], ['dev-A', 'dev-C']])
    // a replica that does not have the removal yet still reaches the device: known, and not hidden
    expect(reach(three().C)).toEqual(['dev-A', 'dev-B', 'dev-C'])
  })

  test('two admissions of one device beside one another never add up: the device has what both give and is marked; what it did under the greater one alone stays, what it does with both before it is held to the smaller', () => {
    const { A } = three()
    const other = copy(A)
    const strong = write(A, 'founder', 'admit', { device: 'dev-D', caps: ['write', 'manage'] })
    const weak = write(other, 'founder', 'admit', { device: 'dev-D', caps: ['write'] })
    // on the branch of the greater admission dev-D admits dev-E
    const first = write(A, 'dev-D', 'admit', { device: 'dev-E', caps: ['write'] })
    expect(effectOf(A, first).effect).toBe('in effect')
    take(A, weak)
    expect(devices(A).devices['dev-D']).toEqual({ caps: ['write'], removed: false, disputed: true })
    // the admission of dev-E has only the greater admission before it and stays in effect
    expect([isAncestor(A, strong.id, first.id), isAncestor(A, weak.id, first.id)]).toEqual([true, false])
    expect(effectOf(A, first).effect).toBe('in effect')
    // the next one has both before it
    const second = write(A, 'dev-D', 'admit', { device: 'dev-F', caps: ['write'] })
    expect(effectOf(A, second).effect).toBe('no effect: its writer may not manage at this place')
    expect(reach(A)).toEqual(['dev-A', 'dev-B', 'dev-C', 'dev-D', 'dev-E'])
    // one admission after the other is no dispute
    const again = write(A, 'founder', 'admit', { device: 'dev-B', caps: ['write'] })
    expect(effectOf(A, again).effect).toBe('in effect')
    expect(devices(A).devices['dev-B']!.disputed).toBe(false)
  })

  test('an admission that has another of the same device before it replaces that one: the founder key gives a device the right to manage and takes it away again; what the device did in between stays', () => {
    const { A } = three()
    expect(devices(A).devices['dev-B']!.caps).toEqual(['write'])
    const before = write(A, 'dev-B', 'admit', { device: 'dev-D', caps: ['write'] })
    expect(effectOf(A, before).effect).toBe('no effect: its writer may not manage at this place')
    write(A, 'founder', 'admit', { device: 'dev-B', caps: ['write', 'manage'] })
    expect(devices(A).devices['dev-B']).toEqual({ caps: ['write', 'manage'], removed: false, disputed: false })
    const between = write(A, 'dev-B', 'admit', { device: 'dev-E', caps: ['write'] })
    expect(effectOf(A, between).effect).toBe('in effect')
    write(A, 'founder', 'admit', { device: 'dev-B', caps: ['write'] })
    expect(devices(A).devices['dev-B']).toEqual({ caps: ['write'], removed: false, disputed: false })
    const after = write(A, 'dev-B', 'admit', { device: 'dev-F', caps: ['write'] })
    expect(effectOf(A, after).effect).toBe('no effect: its writer may not manage at this place')
    expect(effectOf(A, between).effect).toBe('in effect')
    expect(effectOf(A, before).effect).toBe('no effect: its writer may not manage at this place')
  })

  test('the right to manage comes from the founder key alone: what a managing device says in an admission of another device neither gives it nor takes it, before the founder key\'s admission, after it or beside it', () => {
    const { A } = three()
    write(A, 'founder', 'admit', { device: 'dev-B', caps: ['write', 'manage'] })
    const apart = copy(A)
    // dev-A (managing) admits dev-B again with write only: after the founder key's admission
    write(A, 'dev-A', 'admit', { device: 'dev-B', caps: ['write'] })
    expect(devices(A).devices['dev-B']!.caps).toEqual(['write', 'manage'])
    expect(effectOf(A, write(A, 'dev-B', 'admit', { device: 'dev-D', caps: ['write'] })).effect).toBe('in effect')
    // and beside another admission by the founder key
    const again = write(apart, 'founder', 'admit', { device: 'dev-B', caps: ['write', 'manage'] })
    take(A, again)
    expect(devices(A).devices['dev-B']!.caps).toEqual(['write', 'manage'])
    // what the device may write is what all its admissions give: a device's admission without `write` takes that
    const none = write(A, 'dev-A', 'admit', { device: 'dev-C', caps: [] })
    expect(effectOf(A, none).effect).toBe('in effect')
    expect(devices(A).devices['dev-C']!.caps).toEqual([])
  })

  test('an admission a managing device wrote beside its own removal has no effect: the device it admitted does not stand, and what that device writes counts for nothing; a removal it wrote there stands', () => {
    const { A, B } = three()
    const removal = write(B, 'founder', 'remove', { device: 'dev-A' })
    const admit = write(A, 'dev-A', 'admit', { device: 'dev-D', caps: ['write'] })
    const work = write(A, 'dev-D', 'set', { field: 'name', value: 'let in late' })
    const out = write(A, 'dev-A', 'remove', { device: 'dev-C' })
    take(A, removal)
    for (const r of [A, (() => { const x = copy(B); for (const e of [out, work, admit]) take(x, e); return x })()]) {
      expect(effectOf(r, admit).effect).toBe('no effect: written beside the removal of its writer')
      expect(effectOf(r, work).effect).toBe('no effect: its writer may not write at this place')
      expect(effectOf(r, out)).toMatchObject({ effect: 'in effect', note: 'written beside the removal of its writer' })
      expect(devices(r).devices['dev-D']).toBe(undefined)
      expect(devices(r).devices['dev-C']!.removed).toBe(true)
      expect(devices(r).fallen.map((e) => e.id)).toEqual([admit.id])
    }
  })

  test('the founder key cannot be removed: a removal that names it has no effect, and what the founder key wrote beside it stands, with all that hangs on it', () => {
    const { A } = three()
    const one = copy(A), two = copy(A), three_ = copy(A)
    const out = write(one, 'dev-A', 'remove', { device: 'founder' })
    const up = write(two, 'founder', 'admit', { device: 'dev-B', caps: ['write', 'manage'] })
    const removal = write(two, 'dev-B', 'remove', { device: 'dev-C' })
    const beside = write(three_, 'dev-C', 'set', { field: 'name', value: 'beside' })
    for (const seq of [[out, up, removal, beside], [beside, removal, up, out].sort((x, y) => (x === up ? -1 : y === up ? 1 : 0))]) {
      const r = copy(A)
      for (const e of seq) take(r, e)
      expect(effectOf(r, out).effect).toBe('no effect: the founder key is no device')
      expect(effectOf(r, up).effect).toBe('in effect')
      expect(effectOf(r, removal).effect).toBe('in effect')
      expect(effectOf(r, beside).effect).toBe('no effect: written beside the removal of its writer')
      expect(devices(r).devices['dev-C']!.removed).toBe(true)
      expect(devices(r).devices.founder).toBe(undefined)
    }
  })

  test('only an entry that would count otherwise has fallen: one of a writer that may not write, and one without the form of its kind, are without effect for that reason, beside a removal or not', () => {
    const { A } = three()
    write(A, 'founder', 'admit', { device: 'dev-C', caps: [] })
    const apart = copy(A)
    write(A, 'founder', 'remove', { device: 'dev-B' })
    write(A, 'founder', 'remove', { device: 'dev-C' })
    const noRight = write(apart, 'dev-C', 'set', { field: 'name', value: 'x' })
    const noForm = write(apart, 'dev-B', 'set', { field: 'name' })
    const counts = write(apart, 'dev-B', 'set', { field: 'name', value: 'y' })
    for (const e of [noRight, noForm, counts]) take(A, e)
    expect(effectOf(A, noRight).effect).toBe('no effect: its writer may not write at this place')
    expect(effectOf(A, noForm).effect).toBe('no effect: not the form of its kind')
    expect(effectOf(A, counts).effect).toBe('no effect: written beside the removal of its writer')
    expect(devices(A).fallen.map((e) => e.id)).toEqual([counts.id])
  })

  test('not regular under the decision of 24 Nov, shown so that it is not mistaken for decided: two managing devices (both admitted by the founder key) remove one another beside one another: both are removed on every replica, no one wins by height or id, and nobody is in reach', () => {
    const g = person()
    const A = replica(g)
    for (const device of ['dev-A', 'dev-B']) write(A, 'founder', 'admit', { device, caps: ['write', 'manage'] })
    const B = copy(A)
    const one = write(A, 'dev-A', 'remove', { device: 'dev-B' })
    const two = write(B, 'dev-B', 'remove', { device: 'dev-A' })
    const seen = new Set<string>()
    for (const seq of arrivals([one, two])) { const r = copy(A); delete r.accepted[one.id]; for (const e of seq) take(r, e); seen.add(JSON.stringify([devices(r).devices, reach(r)])) }
    expect(seen.size).toBe(1)
    take(A, two)
    expect([devices(A).devices['dev-A']!.removed, devices(A).devices['dev-B']!.removed, reach(A)]).toEqual([true, true, []])
  })
})

describe('a group, and the two rule sets apart', () => {
  test('a group on the same foundation and the same exchange: a member adds a member, the new member adds a third, one leaves; membership is judged by what stands before; a member that joins late catches up from any member, and a lost page leaves it without the entries until the next round', () => {
    const g = genesis('m-1', 'group', { founder: 'm-1' })
    const P = replica(g)
    write(P, 'm-1', 'member.add', { member: 'm-2' })
    const Q = copy(P)
    const add3 = write(Q, 'm-2', 'member.add', { member: 'm-3' })
    const leave = write(P, 'm-1', 'member.leave', null)
    catchUp(P, Q); catchUp(Q, P)
    expect(group(P)).toEqual(group(Q))
    expect(group(P).members).toEqual(['m-2', 'm-3'])
    // someone who is no member adds a member: no effect; a member that left adds one after leaving: no effect
    const stranger = write(P, 'm-9', 'member.add', { member: 'm-9' })
    const gone = write(P, 'm-1', 'member.add', { member: 'm-8' })
    expect([effectOf(P, stranger).effect, effectOf(P, gone).effect]).toEqual(['no effect: its writer was no member at this place', 'no effect: its writer was no member at this place'])
    expect(isAncestor(P, leave.id, gone.id)).toBe(true)
    // an addition that stands lower in the order and is no ancestor gives no right
    const X = copy(Q), Y = copy(Q)
    const add4 = write(X, 'm-2', 'member.add', { member: 'm-4' })
    write(Y, 'm-3', 'member.add', { member: 'm-7' })
    const early = write(Y, 'm-4', 'member.add', { member: 'm-5' })
    catchUp(X, Y)
    expect(ids(order(X)).indexOf(add4.id)).toBeLessThan(ids(order(X)).indexOf(early.id))
    expect(isAncestor(X, add4.id, early.id)).toBe(false)
    expect(effectOf(X, early).effect).toBe('no effect: its writer was no member at this place')
    const late = write(X, 'm-4', 'member.add', { member: 'm-6' })
    expect(effectOf(X, late).effect).toBe('in effect')
    // (m-1 has left; m-5 was never added with effect)
    expect(group(X).members).toEqual(['m-2', 'm-3', 'm-4', 'm-6', 'm-7'])
    // the third member starts with the genesis alone; the first page is lost: nothing there; the next round heals
    const R = replica(g)
    expect(catchUp(R, Q, 1, [0]).entries).toBe(0)
    expect([ids(order(R)), group(R).members]).toEqual([[g.id], ['m-1']])
    catchUp(R, Q, 1)
    expect(group(R).members).toEqual(group(Q).members)
    expect(R.accepted[add3.id]).toEqual(add3)
  })

  test('one log has one rule set, and its genesis says which: an admission in a group\'s log has no effect and puts nobody in reach; a member added in a person\'s log is no member and no device; each rule set refuses to judge the other\'s log', () => {
    const G = replica(genesis('m-1', 'group', { founder: 'm-1' }))
    const admit = write(G, 'm-1', 'admit', { device: 'dev-X', caps: ['write', 'manage'] })
    expect(effectOf(G, admit).effect).toBe('no effect: a kind this rule set does not know')
    expect([reach(G), group(G).members]).toEqual([[], ['m-1']])
    expect(() => devices(G)).toThrow('is not judged as "person"')
    expect(mayServe(G, 'dev-X')).toBe(false)
    const P = three().A
    const add = write(P, 'founder', 'member.add', { member: 'm-9' })
    expect(effectOf(P, add).effect).toBe('no effect: a kind this rule set does not know')
    expect(reach(P)).toEqual(['dev-A', 'dev-B', 'dev-C'])
    expect(() => group(P)).toThrow('is not judged as "group"')
    // an entry of one log is not taken into the other
    expect(take(G, add)).toBe('refused: another log')
  })
})

describe('no entry and no content of a person\'s log leaves the circle of its admitted devices', () => {
  const party = (as: string): Party => ({ as, gate: mayServe })
  /** A has settings with private texts; B is an admitted device with nothing of them */
  function privateLog () {
    const t = three()
    for (let i = 0; i < 4; i++) write(t.A, 'dev-A', 'set', { field: `f${i}`, value: i }, [`private ${i}`])
    return t
  }
  test('every way out goes through the gate, asked for every page, every repair and every content: an admitted device gets all; a stranger that has the genesis, a friend, and the founder key get no entry and no text', () => {
    const { A, B } = privateLog()
    const round = catchUp(B, A, 2, [], party('dev-B'))
    expect([round.entries, round.refused, fetchContents(B, A, party('dev-B')), whole(B)]).toEqual([4, 0, 4, true])
    for (const who of ['dev-X', 'friend', 'founder']) {
      const S = replica(A.accepted[A.log] as Entry)
      expect(catchUp(S, A, 2, [], party(who)), who).toEqual({ asked: 1, entries: 0, taken: [], refused: 1 })
      expect(serve(A, ask(S), 10, party(who)), who).toBeNull()
      // even with entries it got elsewhere and a gap to repair, and with names of contents to ask for
      const leaked = copy(S)
      const [first, second] = order(A).filter((e) => e.kind === 'set') as [Entry, Entry]
      take(leaked, second)
      expect(gaps(leaked)).toEqual([first.id])
      expect(repair(leaked, A, false, party(who)), who).toEqual({ asked: 1, entries: 0, taken: [], refused: 1 })
      leaked.accepted[second.id] = second
      expect(fetchContents(leaked, A, party(who)), who).toBe(0)
      expect([Object.keys(S.accepted), Object.keys(leaked.contents)], who).toEqual([[A.log], []])
    }
  })

  test('a device that is removed gets nothing more from a replica that has the removal, also in the middle of an answer; a replica that does not have the removal yet still answers, and that is known', () => {
    const { A, B, C } = privateLog()
    // removed between the first and the second page
    const round = catchUp(B, A, 2, [], party('dev-B'), (n) => { if (n === 0) write(A, 'dev-A', 'remove', { device: 'dev-B' }) })
    expect([round.entries, round.refused]).toEqual([2, 1])
    expect(catchUp(B, A, 2, [], party('dev-B'))).toEqual({ asked: 1, entries: 0, taken: [], refused: 1 })
    expect(fetchContents(B, A, party('dev-B'))).toBe(0)
    expect(Object.keys(B.contents)).toEqual([])
    // C has not heard of the removal and still answers dev-B
    catchUp(C, privateLog().A, 50, [], party('dev-C'))
    expect(reach(C)).toContain('dev-B')
    expect(catchUp(B, C, 50, [], party('dev-B')).refused).toBe(0)
    // once C has the removal, it does not
    catchUp(C, A, 50, [], party('dev-C'))
    expect(catchUp(B, C, 50, [], party('dev-B')).refused).toBe(1)
  })

  test('the wrong run: an exchange without the gate hands a stranger every entry and a private text', () => {
    const { A } = privateLog()
    const S = replica(A.accepted[A.log] as Entry)
    const round = catchUp(S, A, 50)
    expect(round.entries).toBeGreaterThan(0)
    expect(fetchContents(S, A)).toBe(4)
    expect(Object.values(S.contents)).toContain('private 0')
    expect(mayServe(A, 'dev-X')).toBe(false)
  })
})

describe('what a caller cannot do to a replica', () => {
  test('a replica keeps its own copy of every entry: changing an entry after writing it, after handing it in, or in a page that was served changes no replica', () => {
    const { A, B } = three()
    const e = write(A, 'dev-A', 'set', { field: 'name', value: 'x' })
    const handed = copy(e)
    expect(take(B, handed)).toBe('accepted')
    const want = [copy(A), copy(B)]
    ;(e.body as { value: string }).value = 'changed'
    ;(handed.body as { value: string }).value = 'changed'
    const p = page(A, { have: [] }, 100)
    for (const x of p.entries) { x.writer = 'someone'; x.prev.length = 0 }
    expect([A, B]).toEqual(want)
    expect([devices(A).settings.name!.value, devices(B).settings.name!.value]).toEqual(['x', 'x'])
    // the genesis too, and an entry that is held
    const g = person()
    const r = replica(g)
    ;(g.body as { founder: string }).founder = 'another'
    const first = { founder: 'f' }
    const g2 = genesis('f', 'group', first)
    first.founder = 'another'
    expect(g2.body).toEqual({ founder: 'f' })
    expect((r.accepted[r.log]!.body as { founder: string }).founder).toBe('founder')
    const lone = write(copy(A), 'dev-A', 'set', { field: 'late', value: 1 })
    const child = made(B, [lone.id], 'dev-A', 'set', { field: 'later', value: 2 })
    expect(take(B, child)).toMatch(/^held/)
    ;(child.body as { value: number }).value = 3
    expect((B.held[child.id]!.body as { value: number }).value).toBe(2)
  })

  test('what a replica keeps is sealed: an entry reached through the order or through a view cannot be changed, in a replica and in a copy of it; the stored entry still has its id and the view is as it was', () => {
    const { A } = three()
    const e = write(A, 'dev-A', 'set', { field: 'x', value: { nested: 1 } })
    for (const r of [A, copy(A)]) {
      const before = copy(viewOf(r))
      expect(() => { ((order(r).at(-1)!.body as { value: { nested: number } }).value).nested = 2 }).toThrow(TypeError)
      expect(() => { (devices(r).settings.x!.value as { nested: number }).nested = 2 }).toThrow(TypeError)
      expect(() => { order(r).at(-1)!.prev.push('e:other') }).toThrow(TypeError)
      expect(() => { (r.accepted[e.id] as { writer: string }).writer = 'someone' }).toThrow(TypeError)
      expect(idOf(r.accepted[e.id]!)).toBe(e.id)
      expect(viewOf(r)).toEqual(before)
      expect(devices(r).settings.x!.value).toEqual({ nested: 1 })
    }
    // a held entry is sealed too
    const B = copy(A)
    const lone = write(copy(A), 'dev-A', 'set', { field: 'late', value: 1 })
    const child = made(B, [lone.id], 'dev-A', 'set', { field: 'later', value: { nested: 1 } })
    take(B, child)
    expect(() => { ((B.held[child.id]!.body as { value: { nested: number } }).value).nested = 2 }).toThrow(TypeError)
  })

  test('only what survives being written down is an entry: a body that is undefined, not a number, a date, a function, a hole or a negative zero is refused by the writer, whose replica stays as it was, and by any replica it is handed to; with null the same act converges in one round', () => {
    const founder = (): Replica => replica(genesis('f', 'group', { founder: 'f' }))
    // the case that was found: a member leaves with an undefined body
    const A = founder(), B = founder()
    const before = copy(A)
    expect(() => write(A, 'f', 'member.leave', undefined)).toThrow('plain data')
    expect(A).toEqual(before)
    expect(group(A).members).toEqual(['f'])
    // with null: written, one round, the same on both, and a second round sends nothing
    write(A, 'f', 'member.leave', null)
    expect(catchUp(B, A).taken).toEqual(['accepted'])
    expect([group(A).members, group(B).members]).toEqual([[], []])
    expect(catchUp(B, A).entries).toBe(0)
    expect(B).toEqual(A)
    // the class: nothing of it gets into a replica by writing or by handing in, and nothing is left behind
    const odd: unknown[] = [undefined, NaN, Infinity, -0, new Date(0), () => 1, Symbol('s'), { a: undefined }, [1, , 3], { a: [{ b: NaN }] }, new (class Thing { x = 1 })(), new Map(), 10n]
    for (const body of odd) {
      const W = founder(), wBefore = copy(W)
      expect(() => write(W, 'f', 'member.add', body), String(body)).toThrow('plain data')
      expect(W, String(body)).toEqual(wBefore)
      const good = write(copy(W), 'f', 'member.add', { member: 'm-2' })
      const handed = { ...good, body } as Entry
      const T = founder(), tBefore = copy(T)
      expect(take(T, handed), String(body)).toBe('refused: not an entry')
      expect(T, String(body)).toEqual(tBefore)
    }
    // a member beyond those of an entry is not in its id: two replicas could keep two things under one id
    const X = founder()
    const fine = write(copy(X), 'f', 'member.add', { member: 'm-2' })
    expect(take(X, { ...fine, note: 'extra' } as unknown as Entry)).toBe('refused: not an entry')
    expect(take(X, fine)).toBe('accepted')
    // nested deeper than the bound: refused, not worked through
    let deep: unknown = 1
    for (let i = 0; i < 100_000; i++) deep = [deep]
    expect(() => write(X, 'f', 'member.add', deep)).toThrow('plain data')
    // and for every entry a replica has taken: it is what it is after being written down and read again
    const { A: P } = three()
    write(P, 'dev-A', 'set', { field: 'x', value: { nested: [1, 'two', null, false, 0.5, { deep: {} }] } }, ['a text'])
    for (const e of order(P)) expect(JSON.parse(JSON.stringify(e))).toEqual(e)
    const Q = replica(P.accepted[P.log]!)
    catchUp(Q, P); fetchContents(Q, P)
    expect(Q).toEqual(P)
    // a content is a text
    expect(() => write(P, 'dev-A', 'set', { field: 'y', value: 1 }, [5 as unknown as string])).toThrow('a content is a text')
    expect(takeContent(P, 'c:x', 5 as unknown as string)).toBe(false)
  })

  test('a name every object has is no entry: asked for as a head, named as a predecessor or as a content, it is unknown like any other missing name', () => {
    const { A, B } = three()
    write(A, 'dev-A', 'set', { field: 'name', value: 'x' })
    for (const odd of ['toString', 'constructor', '__proto__', 'hasOwnProperty']) {
      expect(ids(page(A, { have: [odd] }, 100).entries), odd).toEqual(ids(page(A, { have: ['e:unknown'] }, 100).entries))
      expect(serve(A, { have: [odd], want: [odd], only: true }, 100)!.entries, odd).toEqual([])
      const child = made(B, [odd], 'dev-B', 'set', { field: 'f', value: 1 })
      const r = copy(B)
      expect(take(r, child), odd).toBe(`held: missing ${odd}`)
      expect(gaps(r), odd).toEqual([odd])
      expect(ids(order(r)), odd).toEqual(ids(order(B)))
      const named = { ...made(B, heads(B), 'dev-B', 'set', { field: 'g', value: 1 }), content: [odd] }
      const withContent = { ...named, id: idOf(named) }
      expect(take(r, withContent), odd).toBe('accepted')
      expect(missingContents(r), odd).toEqual([odd])
    }
  })

  test('an act that has not the form of its kind has no effect, and the rest of the log stays readable: a setting without a field or without a value, an admission without a device or with a right that is none, a removal of nothing, a member added without a name', () => {
    const { A } = three()
    write(A, 'dev-A', 'set', { field: 'name', value: 'x' })
    const bad = [
      write(A, 'dev-A', 'set', null),
      write(A, 'dev-A', 'set', { value: 1 }),
      write(A, 'dev-A', 'set', ['field']),
      write(A, 'dev-A', 'set', { field: 'name' }),
      write(A, 'founder', 'admit', null),
      write(A, 'founder', 'admit', { device: 'dev-Q' }),
      write(A, 'founder', 'admit', { device: 'dev-Q', caps: ['everything'] }),
      write(A, 'founder', 'remove', {}),
    ]
    const after = write(A, 'dev-A', 'set', { field: 'name', value: 'y' })
    // a setting that leaves its value out sets nothing: the setting before it stands
    expect(devices(A).settings.name!.value).toBe('y')
    for (const e of bad) expect(effectOf(A, e).effect).toBe('no effect: not the form of its kind')
    // null, false and 0 are values
    for (const value of [null, false, 0]) { const v = write(A, 'dev-A', 'set', { field: 'zero', value }); expect([effectOf(A, v).effect, devices(A).settings.zero]).toEqual(['in effect', { value, by: v.id }]) }
    expect(effectOf(A, after).effect).toBe('in effect')
    expect(devices(A).settings.name).toEqual({ value: 'y', by: after.id })
    expect(reach(A)).toEqual(['dev-A', 'dev-B', 'dev-C'])
    expect(mayServe(A, 'dev-B')).toBe(true)
    const G = replica(genesis('m-1', 'group', { founder: 'm-1' }))
    const noName = write(G, 'm-1', 'member.add', null)
    const ok = write(G, 'm-1', 'member.add', { member: 'm-2' })
    expect([effectOf(G, noName).effect, effectOf(G, ok).effect, group(G).members]).toEqual(['no effect: not the form of its kind', 'in effect', ['m-1', 'm-2']])
  })

  test('a page has at least one entry, also where `page` is called without the gate; and the gate is asked for every single content: with two texts missing and a gate that lets one call through, one text arrives', () => {
    const { A, B } = three()
    for (let i = 0; i < 2; i++) write(A, 'dev-A', 'set', { field: `f${i}`, value: i }, [`private ${i}`])
    for (const bad of [0, -1, 1.5, NaN]) expect(() => page(A, ask(B), bad)).toThrow('whole number')
    catchUp(B, A)
    expect(missingContents(B)).toHaveLength(2)
    let calls = 0
    const once: Party = { as: 'dev-B', gate: () => calls++ === 0 }
    expect(fetchContents(B, A, once)).toBe(1)
    expect([calls, Object.keys(B.contents).length, missingContents(B).length]).toEqual([2, 1, 1])
  })
})

describe('size', () => {
  test('heights and order of a long log are worked out in one pass over the entries, without a set of ancestors per entry: chains of 10,000 and 100,000 entries, and 1,000 entries beside one another that are then joined', () => {
    const times: Record<string, number> = {}
    for (const n of [10_000, 100_000]) {
      const g = person()
      const r = replica(g)
      let prev = g.id
      for (let i = 0; i < n; i++) { const id = `e:${String(i).padStart(7, '0')}`; r.accepted[id] = { id, log: r.log, prev: [prev], writer: 'dev-A', kind: 'set', body: i, content: [] }; prev = id }
      const t0 = performance.now()
      const o = order(r)
      times[`chain ${n}`] = performance.now() - t0
      expect(o).toHaveLength(n + 1)
      expect(heights(r).get(prev)).toBe(n)
      expect(heads(r)).toEqual([prev])
    }
    // really beside one another: 1,000 heads, joined 32 at a time
    const g = person()
    const r = replica(g)
    for (let i = 0; i < 1000; i++) { const id = `e:${String(i).padStart(7, '0')}`; r.accepted[id] = { id, log: r.log, prev: [g.id], writer: 'dev-A', kind: 'set', body: i, content: [] } }
    expect(heads(r)).toHaveLength(1000)
    const t0 = performance.now()
    const joins = join(r, 'dev-A')
    times['join 1000 heads'] = performance.now() - t0
    expect(heads(r).length).toBeLessThanOrEqual(PREV_MAX)
    expect(joins.length).toBeGreaterThan(30)
    console.log('one run each: ' + Object.entries(times).map(([k, ms]) => `${k}: ${Math.round(ms)} ms`).join('; '))
  }, 60_000)

  test('how much of this bench the two rule sets share, in lines', () => {
    const lines = (f: string): number => readFileSync(new URL(`../src/lab/log-foundation/${f}`, import.meta.url), 'utf8').split('\n').filter((l) => l.trim() && !l.trim().startsWith('//') && !l.trim().startsWith('*') && !l.trim().startsWith('/**')).length
    const shared = lines('graph.ts') + lines('exchange.ts'), own = lines('rules.ts')
    console.log(`lines of code: shared ${shared}, rule sets ${own}`)
    expect(shared + own).toBeGreaterThan(0)
  })
})

// ── the one boundary, as a property ──────────────────────────────────────
//
// Not one more case: for bodies made at random, plain ones and ones spoilt in every way this page knows, one thing
// holds. Either the writer refuses and its replica is as it was, contents included; or the entry is what was handed
// in, it reaches a second replica under the same id, both see the same, and a second round sends nothing.

type Writer = (r: Replica, writer: string, kind: string, body: unknown, texts?: string[]) => Entry
interface Case { label: string, body: unknown, texts?: string[], expect: 'taken' | 'refused' }

/** a random source that gives the same run every time */
function source (seed: number): () => number {
  let a = seed >>> 0
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}
const NAMES = ['member', 'a', 'b', 'toJSON', '__proto__', 'constructor', 'hasOwnProperty', 'length', '0', 'value', '']
/** plain data at random; `slot`: something to put at one place inside it */
function value (rand: () => number, depth: number, slot?: { at: number, what: unknown }): unknown {
  if (slot && slot.at-- === 0) return slot.what
  const pick = <T>(xs: T[]): T => xs[Math.floor(rand() * xs.length)] as T
  const n = rand()
  if (depth > 3 || n < 0.45) return pick<unknown>([null, true, false, 0, 1, -7, 0.5, 1e21, '', 'm-2', 'toJSON', 'ü \u{1F600}', '\ud800'])
  if (n < 0.7) return Array.from({ length: Math.floor(rand() * 4) }, () => value(rand, depth + 1, slot))
  const o = rand() < 0.2 ? Object.create(null) as object : {}
  // (a name that is there is not given twice: what was put at a place stays there)
  for (let i = Math.floor(rand() * 4); i > 0; i--) { const k = pick(NAMES); if (!Object.hasOwn(o, k)) Object.defineProperty(o, k, { value: value(rand, depth + 1, slot), enumerable: true, writable: true, configurable: true }) }
  return o
}
/** what is not plain data, each made anew */
const SPOILT: Array<[string, () => unknown]> = [
  ['undefined', () => undefined], ['not a number', () => NaN], ['infinite', () => -Infinity], ['negative zero', () => -0], ['big integer', () => 10n],
  ['symbol', () => Symbol('s')], ['function', () => () => 1], ['date', () => new Date(0)], ['map', () => new Map([[1, 2]])], ['instance', () => new (class Thing { x = 1 })()],
  ['boxed text', () => Object('text')], ['hole', () => [1, , 3]],
  ['hidden toJSON', () => Object.defineProperty({ member: 'm' }, 'toJSON', { value: () => ({ member: 'n' }) })],
  ['visible toJSON', () => ({ member: 'm', toJSON: () => ({ member: 'n' }) })],
  ['toJSON of the prototype', () => Object.create({ toJSON: () => ({ member: 'n' }) })],
  ['getter', () => Object.defineProperty({}, 'member', { get: () => 'm', enumerable: true })],
  ['getter that changes', () => { let n = 0; return Object.defineProperty({}, 'member', { get: () => 'm' + n++, enumerable: true }) }],
  ['hidden member', () => Object.defineProperty({ member: 'm' }, 'extra', { value: 1 })],
  ['member named by a symbol', () => ({ member: 'm', [Symbol('s')]: 1 })],
  ['list with a named member', () => Object.assign([1, 2], { x: 1 })],
  ['list with a hidden toJSON', () => Object.defineProperty([1, 2], 'toJSON', { value: () => [3] })],
  ['list with a getter', () => Object.defineProperty([1, 2], 1, { get: () => 2, enumerable: true })],
  ['list of another kind', () => new (class List extends Array<number> {})(1, 2)],
  ['object that claims to be a list', () => Object.create(Array.prototype)],
  ['arguments', () => (function (..._: number[]) { return arguments })(1, 2)],
  ['itself inside', () => { const c: Record<string, unknown> = {}; c.self = c; return c }],
  ['proxy that fails', () => new Proxy({}, { ownKeys () { throw new Error('no') } })],
  ['proxy that hides a getter', () => new Proxy({ member: 'm' }, { getOwnPropertyDescriptor: () => ({ get: () => 'n', enumerable: true, configurable: true }) })],
  // a proxy answers as it likes each time it is asked: none is plain data, whatever it shows
  ['proxy that changes nothing', () => new Proxy({ member: 'm' }, {})],
  ['proxy that answers differently when read', () => { let n = 0; return new Proxy({ member: 'm' }, { get: () => 'n' + n++ }) }],
  ['proxy that describes differently each time', () => { let n = 0; return new Proxy({ member: 'm' }, { getOwnPropertyDescriptor: () => ({ value: 'm-' + n++, enumerable: true, configurable: true, writable: true }) }) }],
  ['proxy of a list', () => { let n = 0; return new Proxy(['a', 'b'], { get: (t, k, r) => (k === '0' ? 'x' + n++ : Reflect.get(t, k, r)) }) }],
  ['the same proxy at two places', () => { let n = 0; const p = new Proxy({ x: 0 }, { getOwnPropertyDescriptor: (t, k) => ({ ...Reflect.getOwnPropertyDescriptor(t, k), value: ++n }) }); return [p, p] }],
  // an object of a built-in kind stays one without its prototype
  ['date without its prototype', () => Object.setPrototypeOf(new Date(0), null)],
  ['map without its prototype', () => Object.setPrototypeOf(new Map([[1, 2]]), null)],
  ['boxed text without its prototype', () => Object.setPrototypeOf(Object('text'), null)],
  ['bytes', () => new Uint8Array(2)],
]
function cases (): Case[] {
  const rand = source(20261222)
  const out: Case[] = []
  for (let i = 0; i < 300; i++) out.push({ label: `plain ${i}`, body: value(rand, 0), expect: 'taken', ...(i % 5 === 0 ? { texts: ['text ' + (i % 3), 'text'] } : {}) })
  for (const [label, make] of SPOILT) {
    out.push({ label, body: make(), expect: 'refused' }, { label: label + ', with a content', body: make(), texts: ['a text'], expect: 'refused' })
    // somewhere inside plain data: at the first place, and at places further in
    for (let at = 0; at < 6; at++) { const slot = { at, what: make() }; const body = value(rand, 0, slot); if (slot.at < 0) out.push({ label: `${label}, inside (${at})`, body, expect: 'refused' }) }
    out.push({ label: label + ', in a list in an object', body: { member: 'm', a: [1, make()] }, expect: 'refused' })
  }
  // plain data of other makes: frozen, and one value at two places (taken as the same at both)
  out.push({ label: 'frozen', body: Object.freeze({ member: 'm', list: Object.freeze([1, 2]) }), texts: ['a text'], expect: 'taken' })
  out.push({ label: 'one value at two places', body: (() => { const o = { x: [1] }; return [o, o, { o }] })(), expect: 'taken' })
  // the list of contents is handed in too
  out.push({ label: 'contents: a list that answers differently when read', body: null, texts: (() => { let n = 0; return new Proxy(['a', 'b'], { get: (t, k, r) => (k === '0' ? 'x' + n++ : Reflect.get(t, k, r)) }) })(), expect: 'refused' })
  out.push({ label: 'contents: the body itself, a list that describes differently each time', ...(() => { let n = 0; const l = new Proxy(['a'], { getOwnPropertyDescriptor: (t, k) => { const d = Reflect.getOwnPropertyDescriptor(t, k); return k === '0' ? { ...d, value: String(++n) } : d } }); return { body: l, texts: l } })(), expect: 'refused' })
  out.push({ label: 'contents: a text twice', body: null, texts: ['a', 'a', 'b'], expect: 'taken' })
  out.push({ label: 'contents: a list with a getter', body: null, texts: Object.defineProperty(['a', 'b'], 1, { get: () => 'c', enumerable: true }), expect: 'refused' })
  out.push({ label: 'contents: a list with a hidden toJSON', body: null, texts: Object.defineProperty(['a'], 'toJSON', { value: () => ['b'] }), expect: 'refused' })
  return out
}
/** the same plain data, member by member (whatever kind of object carries it) */
function same (a: unknown, b: unknown): boolean {
  if (typeof a !== 'object' || a === null || typeof b !== 'object' || b === null) return Object.is(a, b)
  if (Array.isArray(a) !== Array.isArray(b)) return false
  const ka = Object.keys(a).sort(), kb = Object.keys(b).sort()
  return ka.length === kb.length && ka.every((k, i) => k === kb[i] && same((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]))
}
/** where a writer breaks the property: nothing, for a writer that holds it. Run on a group's log and on a
 *  person's, by turns. */
function broken (writer: Writer, list: Case[]): string[] {
  const out: string[] = []
  const acts: Array<[string, string, string, string]> = [['group', 'f', 'f', 'member.add'], ['person', 'f', 'dev', 'set'], ['group', 'f', 'f', 'member.leave'], ['person', 'f', 'f', 'admit'], ['group', 'f', 'f', 'note']]
  list.forEach((c, i) => {
    const say = (what: string): void => { out.push(`${c.label}: ${what}`) }
    const [log, founder, who, kind] = acts[i % acts.length] as [string, string, string, string]
    const W = replica(genesis(founder, log, { founder }))
    if (log === 'person') write(W, founder, 'admit', { device: 'dev', caps: ['write'] })
    const view = (r: Replica): unknown => (log === 'person' ? devices(r) : group(r))
    const R = copy(W), before = copy(W)
    let e: Entry
    try { e = writer(W, who, kind, c.body, c.texts) } catch {
      if (c.expect === 'taken') say('plain data was refused')
      if (!isDeepStrictEqual(W, before)) say('a refused write left something behind')
      return
    }
    if (c.expect === 'refused') { say('taken, and it is not plain data'); return }
    if (!plain(e) || idOf(e) !== e.id) say('the entry handed back has not the id it carries')
    if (!isDeepStrictEqual(copy(W.accepted[e.id]), copy(e))) say('the entry handed back is not the one the replica keeps')
    // the entry is what was handed in: all of it, not the body alone
    const texts = c.texts ?? []
    if (!same(e.body, c.body) || e.writer !== who || e.kind !== kind || e.log !== W.log || !same(e.prev, heads(before))) say('the entry is not what was handed in')
    if (!same(e.content, texts.map(contentId).sort()) || texts.some((t) => W.contents[contentId(t)] !== t) || Object.keys(W.contents).length !== new Set(texts).size) say('the contents are not what was handed in')
    if (!same(heads(W), [e.id]) || Object.keys(W.accepted).length !== Object.keys(before.accepted).length + 1 || Object.keys(W.held).length) say('the replica has not exactly this one entry more')
    if (!whole(W)) say('the writer lacks a content of its own entry')
    if (catchUp(R, W).taken.some((t) => t !== 'accepted')) say('the second replica did not take it')
    fetchContents(R, W)
    if (!isDeepStrictEqual(R, W) || !isDeepStrictEqual(view(R), view(W)) || !isDeepStrictEqual(ids(order(R)), ids(order(W)))) say('the two replicas differ')
    if (!whole(R)) say('the second replica is not whole')
    if (catchUp(R, W).entries !== 0 || fetchContents(R, W) !== 0) say('a second round sends something')
  })
  return out
}

describe('the one boundary: whatever is handed in is read once, into the own form', () => {
  test('for bodies and contents at random, plain and spoilt: refused with the replica as it was, or the same entry under the same id on both replicas and a second round that sends nothing; a writer that writes the handed-in value down as it is breaks this at the hidden toJSON', () => {
    const list = cases()
    expect(list.filter((c) => c.expect === 'refused').length).toBeGreaterThan(100)
    expect(broken(write, list)).toEqual([])
    // wrong on purpose: the value is written down and read again as it is, before anything looks at it
    const asItIs: Writer = (r, w, k, body, texts) => write(r, w, k, body === undefined ? null : JSON.parse(JSON.stringify(body)), texts === undefined ? undefined : JSON.parse(JSON.stringify(texts)))
    const found = broken(asItIs, list.filter((c) => typeof c.body !== 'bigint' && !c.label.startsWith('itself inside') && !c.label.startsWith('proxy that fails')))
    for (const label of ['hidden toJSON', 'undefined', 'not a number', 'getter that changes', 'date', 'hole', 'list with a hidden toJSON', 'contents: a list with a hidden toJSON']) expect(found, label).toContain(`${label}: taken, and it is not plain data`)
    // and writers that are wrong about plain data: one that leaves contents out, one that writes under another name and kind, one that writes another body
    const plainOnly = list.filter((c) => c.expect === 'taken')
    expect(broken((r, w, k, body, texts) => write(r, w, k, body, texts?.slice(1)), plainOnly)).toContain('plain 0: the contents are not what was handed in')
    expect(broken((r, _w, _k, body, texts) => write(r, 'f', 'note', body, texts), plainOnly)).toContain('plain 0: the entry is not what was handed in')
    expect(broken((r, w, k, body, texts) => write(r, w, k, [body], texts), plainOnly)).toContain('plain 0: the entry is not what was handed in')
    expect(broken((r, w, k, body, texts) => { write(r, w, 'note', 0); return write(r, w, k, body, texts) }, plainOnly)).toContain('plain 0: the replica has not exactly this one entry more')
  }, 60_000)

  test('the case that was found: a body with a hidden toJSON is refused and leaves the replica and its contents as they were; the ordinary act is replayed with the same id and the same members', () => {
    const A = replica(genesis('f', 'group', { founder: 'f' })), B = copy(A), before = copy(A)
    const body = Object.defineProperty({ member: 'm' }, 'toJSON', { value: () => ({ member: 'n' }) })
    expect(plain(body)).toBe(false)
    expect(owned(body)).toBe(undefined)
    expect(() => write(A, 'f', 'member.add', body, ['a text'])).toThrow('plain data')
    expect(A).toEqual(before)
    expect(group(A).members).toEqual(['f'])
    // handed in as an entry, with any id: refused, nothing kept or held
    const good = write(copy(A), 'f', 'member.add', { member: 'm' })
    expect(take(B, { ...good, body } as Entry)).toBe('refused: not an entry')
    expect(B).toEqual(before)
    // the ordinary act
    const e = write(A, 'f', 'member.add', { member: 'm' })
    expect(idOf(e)).toBe(e.id)
    expect(catchUp(B, A).taken).toEqual(['accepted'])
    expect(idOf(B.accepted[e.id]!)).toBe(e.id)
    expect([group(A).members, group(B).members]).toEqual([['f', 'm'], ['f', 'm']])
    expect(catchUp(B, A).entries).toBe(0)
  })

  test('what a caller does to a value after handing it in reaches nothing: the body, the entry, the genesis; and an entry that is spoilt as a whole, or a request that is, is refused', () => {
    const body = { member: 'm', more: [1, { deep: 1 }] }
    const g = genesis('f', 'group', { founder: 'f' })
    const A = replica(g)
    ;(g.body as { founder: string }).founder = 'another'
    expect(group(A).members).toEqual(['f'])
    const e = write(A, 'f', 'member.add', body)
    body.member = 'n'; (body.more[1] as { deep: number }).deep = 2
    ;(e.body as typeof body).member = 'o'
    expect(A.accepted[e.id]!.body).toEqual({ member: 'm', more: [1, { deep: 1 }] })
    expect(group(A).members).toEqual(['f', 'm'])
    // a genesis that is none
    for (const odd of [null, {}, { ...g }, { ...genesis('f', 'group', { founder: 'f' }), prev: ['e:x'] }, write(copy(A), 'f', 'note', 1), Object.defineProperty(genesis('f', 'group', { founder: 'f' }), 'toJSON', { value: () => 1 })]) expect(() => replica(odd as Entry)).toThrow('no genesis')
    expect(() => genesis('f', 'group', Object.defineProperty({ founder: 'f' }, 'toJSON', { value: () => 1 }))).toThrow('plain data')
    // an entry spoilt as a whole
    const good = write(copy(A), 'f', 'member.add', { member: 'x' })
    const before = copy(A)
    const spoilt: unknown[] = [
      Object.defineProperty({ ...good }, 'toJSON', { value: () => 1 }),
      Object.defineProperty({ ...good }, 'prev', { get: () => good.prev, enumerable: true }),
      { ...good, prev: Object.defineProperty([...good.prev], 'toJSON', { value: () => [] }) },
      { ...good, content: Object.assign([], { x: 1 }) },
      Object.assign(Object.create({ extra: 1 }), good),
      new Proxy({ ...good }, { ownKeys () { throw new Error('no') } }),
      [good],
    ]
    for (const [i, odd] of spoilt.entries()) { expect(take(A, odd as Entry), String(i)).toBe('refused: not an entry'); expect(A, String(i)).toEqual(before) }
    // a proxy is no plain data, whatever it shows
    expect(take(A, new Proxy({ ...good }, {}))).toBe('refused: not an entry')
    expect(A).toEqual(before)
    // working out an id runs nothing of what is handed in
    let reads = 0
    expect(() => idOf({ ...good, get body () { reads++; return 1 } })).toThrow('plain data')
    expect(reads).toBe(0)
    // the id of something that is no plain data is not worked out
    expect(() => idOf({ ...good, body: Object.defineProperty({ member: 'x' }, 'toJSON', { value: () => 1 }) })).toThrow('plain data')
    expect(() => contentId(5 as unknown as string)).toThrow('a content is a text')
    // the bound on nesting is one bound, for the writer and for the replica it hands to: at the bound taken by both, one deeper refused
    const nested = (n: number): unknown => { let v: unknown = 1; for (let i = 0; i < n; i++) v = [v]; return v }
    const D = replica(genesis('f', 'group', { founder: 'f' })), E = copy(D)
    write(D, 'f', 'note', nested(DEPTH_MAX))
    expect(catchUp(E, D).taken).toEqual(['accepted'])
    const dBefore = copy(D)
    expect(() => write(D, 'f', 'note', nested(DEPTH_MAX + 1))).toThrow('plain data')
    expect(D).toEqual(dBefore)
    // a device and a field may be called what every object has: they stand in the view like any other
    const P = replica(person()), Q = copy(P)
    const admit = write(P, 'founder', 'admit', { device: '__proto__', caps: ['write'] })
    const set = write(P, '__proto__', 'set', { field: '__proto__', value: 42 })
    write(P, 'founder', 'admit', { device: 'constructor', caps: ['write'] })
    expect([effectOf(P, admit).effect, effectOf(P, set).effect]).toEqual(['in effect', 'in effect'])
    expect(Object.keys(devices(P).devices).sort()).toEqual(['__proto__', 'constructor'])
    expect(Object.entries(devices(P).settings)).toEqual([['__proto__', { value: 42, by: set.id }]])
    expect(reach(P)).toEqual(['__proto__', 'constructor'])
    expect(Object.getPrototypeOf(devices(P).devices)).toBe(Object.prototype)
    catchUp(Q, P)
    expect(isDeepStrictEqual(devices(Q), devices(P))).toBe(true)
    expect(mayServe(Q, '__proto__')).toBe(true)
    // A log whose genesis has not the form its rule set asks for, or names no rule set: the foundation orders and
    // exchanges it like any other (it knows no rule), and the rule set refuses to judge it; nothing is half done.
    for (const [kind, why] of [['group', 'names no founder'], ['person', 'names no founder'], ['diary', 'no rule set']] as const) {
      const Z = replica(genesis('f', kind, {})), Y = copy(Z)
      write(Z, 'f', 'note', 1)
      const zBefore = copy(Z)
      expect(() => judge(Z), kind).toThrow(why)
      expect(Z).toEqual(zBefore)
      expect(catchUp(Y, Z).taken).toEqual(['accepted'])
      expect(Y).toEqual(Z)
    }
    // a request
    const asks: unknown[] = [null, 5, {}, { have: 'e:x' }, { have: [1] }, { have: [], want: 'e:x' }, { have: [], want: undefined }, { have: [], only: 1 }, { have: [], after: 5 }, Object.defineProperty({ have: [] }, 'toJSON', { value: () => 1 }), { have: Object.defineProperty(['e:x'], 0, { get: () => 'e:y', enumerable: true }) }]
    const whole_ = copy(A)
    for (const [i, odd] of asks.entries()) { expect(() => page(A, odd as never, 10), String(i)).toThrow('not a request'); expect(() => serve(A, odd as never, 10), String(i)).toThrow('not a request') }
    expect(A).toEqual(whole_)
    expect(ids(page(A, { have: [] }, 10).entries)).toEqual(ids(order(A)))
  })

  test('an answer during which the giver takes something in is not taken for the whole: an entry that comes to stand before the place the answer has got to is in no page, the round says that the giver moved, and a new round brings exactly that entry', () => {
    const { A, B } = three()
    const party = (as: string): Party => ({ as, gate: mayServe })
    // a removal of dev-C, written where A does not have it yet
    const removal = write(copy(A), 'founder', 'remove', { device: 'dev-C' })
    for (let i = 0; i < 4; i++) write(A, 'dev-A', 'set', { field: 'f' + i, value: i })
    const round = catchUp(B, A, 2, [], party('dev-B'), (n) => { if (n === 0) expect(take(A, removal)).toBe('accepted') })
    expect(round).toEqual({ asked: 2, entries: 4, taken: ['accepted', 'accepted', 'accepted', 'accepted'], refused: 0, moved: true })
    // what the round left: nothing held, nothing to repair, and yet not what A has
    expect([gaps(B), heads(B).length, heads(A).length]).toEqual([[], 1, 2])
    expect([reach(A), reach(B)]).toEqual([['dev-A', 'dev-B'], ['dev-A', 'dev-B', 'dev-C']])
    // the new round that is due: exactly the one entry, and it does not say moved
    expect(catchUp(B, A, 2, [], party('dev-B'))).toEqual({ asked: 1, entries: 1, taken: ['accepted'], refused: 0 })
    expect(B).toEqual(A)
    expect(reach(B)).toEqual(['dev-A', 'dev-B'])
    // a round in which the giver stood still does not say moved, however many pages
    const { A: P, B: Q } = three()
    for (let i = 0; i < 5; i++) write(P, 'dev-A', 'set', { field: 'f' + i, value: i })
    expect(catchUp(Q, P, 1).moved).toBe(undefined)
    expect(page(P, { have: [] }, 2).heads).toEqual(heads(P))
  })

  test('leaving a group is for good: a member added again after its leave is not added, the act says so, and its next act has no effect; one rule for the judgment, the members and the acts', () => {
    const G = replica(genesis('f', 'group', { founder: 'f' })), H = copy(G)
    write(G, 'f', 'member.add', { member: 'm' })
    write(G, 'm', 'member.leave', null)
    const again = write(G, 'f', 'member.add', { member: 'm' })
    const act = write(G, 'm', 'member.add', { member: 'x' })
    expect(effectOf(G, again).effect).toBe('no effect: this member left before it')
    expect(effectOf(G, act).effect).toBe('no effect: its writer was no member at this place')
    expect(group(G).members).toEqual(['f'])
    catchUp(H, G)
    expect(group(H)).toEqual(group(G))
    // an addition before the leave is in effect, and one of another member after it too
    const other = write(G, 'f', 'member.add', { member: 'n' })
    expect([effectOf(G, other).effect, group(G).members]).toEqual(['in effect', ['f', 'n']])
  })

  test('a join by a writer that is no text runs nothing of it and leaves the replica as it was; plain data that has the member names of a replica is copied as plain data', () => {
    const { A } = three()
    const base = copy(A)
    for (let i = 0; i < PREV_MAX + 1; i++) expect(take(A, write(copy(base), 'dev-A', 'set', { field: 'f' + i, value: i }))).toBe('accepted')
    expect(heads(A)).toHaveLength(PREV_MAX + 1)
    const before = copy(A)
    let reads = 0
    expect(() => join(A, { get x () { reads++; return 1 } } as unknown as string)).toThrow('a writer is a text')
    expect(reads).toBe(0)
    expect(A).toEqual(before)
    expect(join(A, 'dev-A')).toHaveLength(1)
    // copy
    for (const odd of [{ log: 'x', accepted: null, held: {}, contents: {} }, { log: 'x', accepted: [], held: {}, contents: {} }, { log: 1, accepted: {}, held: {}, contents: {} }, { log: 'x', accepted: {}, held: {}, contents: {}, more: 1 }]) expect(copy(odd)).toEqual(odd)
    const C = copy(A)
    expect(C).toEqual(A)
    expect(() => { (C.accepted[C.log]!.body as { founder: string }).founder = 'x' }).toThrow(TypeError)
  })
})
