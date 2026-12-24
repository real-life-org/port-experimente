// What the log costs as it grows (src/lab/log-cost/COST.md). The index answers what the foundation answers, on
// logs of several shapes; what it costs is counted in steps, so a run gives the same numbers every time. A run that
// is wrong on purpose fails at the step named. `MEASURE=1` prints the table of the page (times, larger logs).
import { describe, expect, test } from 'vitest'
import { writeFileSync } from 'node:fs'
import { closure, heads, heights, idOf, isAncestor, join, order, replica, take, type Entry, type Replica } from '../src/lab/log-foundation/graph'
import { page as pageOf } from '../src/lab/log-foundation/exchange'
import { add, addS, before, beforeS, DEVICES, headsOf, index, numbers, numbersS, page, stepsS, strandOf, strands, type Index, type Strands, type Wrong } from '../src/lab/log-cost/index'
import { DEVICES_MAX, inStrands, line, oneStrand, seeded, type Shape } from '../src/lab/log-cost/shapes'

/** what a check found: it holds, it fails (with the first case), or nothing of its kind was there to ask */
type Found = 'holds' | `fails: ${string}` | 'not asked'

const built = (s: Shape): Replica => { const r = replica(s.genesis); for (const e of s.entries) if (take(r, e) !== 'accepted') throw new Error('a shape with an entry that is not accepted'); return r }
const indexed = (s: Shape, wrong?: Wrong, entries: Entry[] = [s.genesis, ...s.entries]): Index => { const ix = index(wrong); for (const e of entries) if (!add(ix, e)) throw new Error('an entry before its predecessor'); return ix }

/** a log in strands, indexed: an entry that is not kept is an error, never a smaller index */
const indexedS = (s: Shape): Strands => { const sx = strands(); for (const e of [s.genesis, ...s.entries]) if (!addS(sx, e)) throw new Error(`an entry the index of the strands did not keep: ${e.id}`); return sx }

/** every pair: the index says "before" exactly where the foundation does */
function sameBefore (r: Replica, ix: Index): Found {
  const ids = Object.keys(r.accepted)
  let beside = 0
  for (const a of ids) {
    const anc = closure(r, [a])
    for (const b of ids) {
      if (a === b) continue
      if (!anc.has(b) && !closure(r, [b]).has(a)) beside++
      if (before(ix, b, a) !== anc.has(b)) return `fails: ${b} before ${a}`
    }
  }
  // a log in which no two entries stand beside one another asks nothing of what lanes are for
  return beside ? 'holds' : 'not asked'
}
/** every page of an answer, for several askers and page sizes, is the foundation's page */
function samePages (r: Replica, ix: Index, seed: number): Found {
  const rnd = seeded(seed)
  const ids = Object.keys(r.accepted)
  let pages = 0
  for (let k = 0; k < 6; k++) {
    const have = k === 0 ? [r.log] : Array.from({ length: 1 + Math.floor(rnd() * 3) }, () => ids[Math.floor(rnd() * ids.length)] as string)
    for (const limit of [1, 4, 9]) {
      for (let after: string | undefined; ;) {
        const q = after === undefined ? { have } : { have, after }
        const want = pageOf(r, q, limit), got = page(ix, q, limit)
        pages++
        if (got.entries.map((e) => e.id).join() !== want.entries.map((e) => e.id).join() || got.next !== want.next || got.heads.join() !== want.heads.join()) return `fails: asker ${have.join()} page of ${limit} behind ${after}`
        if (want.next === undefined) break
        after = want.next
      }
    }
  }
  return pages > 18 ? 'holds' : 'not asked'
}
function sameShape (r: Replica, ix: Index): Found {
  if (headsOf(ix).join() !== heads(r).join()) return 'fails: heads'
  const h = heights(r)
  for (const [id, n] of ix.nodes) if (h.get(id) !== n.height) return `fails: height of ${id}`
  return ix.nodes.size === h.size ? 'holds' : 'fails: not the same entries'
}

const mixed = (seed: number, names?: number): ReturnType<typeof oneStrand> => oneStrand({ writers: 6, entries: 70, sync: 0.4, seed, ...(names ? { names } : {}) })

describe('the index answers what the foundation answers', () => {
  test.each([1, 2, 3, 4, 5])('one strand, six writers, seed %i: heads, heights, before, pages', (seed) => {
    const s = mixed(seed), r = built(s), ix = indexed(s)
    expect(sameShape(r, ix)).toBe('holds')
    expect(sameBefore(r, ix)).toBe('holds')
    expect(samePages(r, ix, seed)).toBe('holds')
  })
  test.each([1, 2, 3])('two writers under one name (a writer beside its own last entry), seed %i', (seed) => {
    const s = mixed(seed, 3), r = built(s), ix = indexed(s)
    // the shape has what it is made for: some writer has more lanes than one
    expect([...ix.open.values()].some((l) => l.length > 1)).toBe(true)
    expect(sameBefore(r, ix)).toBe('holds')
    expect(samePages(r, ix, seed)).toBe('holds')
  })
  test('the entries in another order of arrival (the foundation\'s one order): the same answers', () => {
    const s = mixed(7, 3), r = built(s), ix = indexed(s, undefined, order(r))
    expect(sameShape(r, ix)).toBe('holds')
    expect(sameBefore(r, ix)).toBe('holds')
    expect(samePages(r, ix, 7)).toBe('holds')
  })
  test('more heads than an entry names, brought together by joins', () => {
    const s = oneStrand({ writers: 80, entries: 200, sync: 0.02, seed: 11 }), r = built(s), ix = indexed(s)
    expect(s.joins).toBeGreaterThan(0)
    expect(sameShape(r, ix)).toBe('holds')
    expect(samePages(r, ix, 11)).toBe('holds')
  })
  test('a line asks nothing of lanes: the check says so and does not pass for it', () => {
    const s = line(30), r = built(s)
    expect(sameBefore(r, indexed(s))).toBe('not asked')
  })
  test('wrong on purpose, one lane per writer: fails where a writer wrote beside its own last entry', () => {
    const s = mixed(1, 3), r = built(s)
    expect(sameBefore(r, indexed(s, 'one lane per writer'))).toMatch(/^fails: /)
    // and only there: with every writer under its own name the same index is right
    const t = mixed(1)
    expect(sameBefore(built(t), indexed(t, 'one lane per writer'))).toBe('holds')
  })
  test('an entry before its predecessor, or twice, is not kept', () => {
    const s = line(3), ix = index()
    expect(add(ix, s.entries[0] as Entry)).toBe(false)
    expect(add(ix, s.genesis)).toBe(true)
    expect(add(ix, s.genesis)).toBe(false)
    expect(ix.nodes.size).toBe(1)
  })
})

describe('a log in strands', () => {
  const shape = (seed: number): ReturnType<typeof inStrands> => inStrands({ devices: 3, contacts: 5, entries: 90, sync: 0.4, device: 0.12, seed })
  /** every pair, by what kind it is; `asked` counts each kind */
  function sameBeforeS (s: Shape, wrongTips = false): { found: Found, asked: Record<string, number> } {
    const r = built(s), sx = indexedS(s)
    if (wrongTips) sx.tips.clear()
    const asked = { within: 0, 'strand before devices': 0, 'devices before strand': 0, 'between strands': 0 }
    const all = [s.genesis, ...s.entries]
    for (const a of all) {
      const anc = closure(r, [a.id])
      for (const b of all) {
        if (a === b) continue
        const got = beforeS(sx, b.id, a.id)
        const sa = strandOf(a), sb = strandOf(b)
        const kind = sa === sb ? 'within' : sa === DEVICES ? 'strand before devices' : sb === DEVICES ? 'devices before strand' : 'between strands'
        asked[kind]++
        if (kind === 'between strands' ? got !== undefined : got !== anc.has(b.id)) return { found: `fails: ${kind}: ${b.id} before ${a.id}`, asked }
      }
    }
    return { found: Object.values(asked).every((n) => n > 0) ? 'holds' : 'not asked', asked }
  }
  test.each([1, 2, 3, 4])('seed %i: before, within a strand and between a strand and the devices\' strand; between two strands the index does not know', (seed) => {
    expect(sameBeforeS(shape(seed)).found).toBe('holds')
  })
  test('some strand entry does stand before a device entry, and some device entry before a strand entry', () => {
    const s = shape(1), r = built(s)
    const es = s.entries
    expect(es.some((a) => strandOf(a) === DEVICES && es.some((b) => strandOf(b) !== DEVICES && isAncestor(r, b.id, a.id)))).toBe(true)
    expect(es.some((a) => strandOf(a) !== DEVICES && es.some((b) => strandOf(b) === DEVICES && b.kind !== 'person' && isAncestor(r, b.id, a.id)))).toBe(true)
  })
  test('wrong on purpose, what a device entry had seen of the strands is dropped: fails at "strand before devices"', () => {
    expect(sameBeforeS(shape(1), true).found).toMatch(/^fails: strand before devices/)
  })
  test('an entry of a strand that names another strand is not kept', () => {
    const s = shape(2), sx = indexedS(s)
    const a = s.entries.find((e) => strandOf(e) === 'c0') as Entry, b = s.entries.find((e) => strandOf(e) === 'c1') as Entry
    expect(addS(sx, { ...a, id: 'e:made-up', prev: [a.id, b.id].sort() })).toBe(false)
  })
})

describe('what it costs, in steps', () => {
  const perEntry = (n: number): number => indexed(line(n, 5)).steps / n
  test('a new entry on a line costs the same at 400 entries as at 1600', () => {
    expect(perEntry(1600)).toBeLessThan(perEntry(400) * 1.05)
  })
  test('the foundation looks at all ancestors for "before": on a line of n, n; the index at one number', () => {
    const s = line(500), r = built(s), ix = indexed(s)
    const last = (s.entries.at(-1) as Entry).id
    expect(closure(r, [last]).size).toBe(501)
    const at = ix.steps
    expect(before(ix, s.genesis.id, last)).toBe(true)
    expect(ix.steps - at).toBe(1)
  })
  test('a page of an answer costs by the lanes and the page, not by the length of the log', () => {
    const cost = (n: number): number => { const s = oneStrand({ writers: 8, entries: n, sync: 0.5, seed: 3 }), ix = indexed(s); const at = ix.steps; page(ix, { have: [s.genesis.id], after: (s.entries[Math.floor(n / 2)] as Entry).id }, 50); return ix.steps - at }
    // four times the log: a few steps more (the halving), not four times the steps
    expect(cost(1600)).toBeLessThan(cost(400) * 1.5)
  })
  test('the clocks: as many numbers per entry as there are lanes when it came in', () => {
    const s = oneStrand({ writers: 8, entries: 400, sync: 0.5, seed: 3 }), ix = indexed(s)
    // (the genesis stands in the lane of the writer that wrote it)
    expect(ix.ids.length).toBe(8)
    expect(numbers(ix)).toBeLessThanOrEqual(ix.nodes.size * ix.ids.length)
  })
  test('in strands, what an entry of a contact\'s strand keeps does not grow with the contacts', () => {
    const per = (contacts: number): number => { const n = numbersS(indexedS(inStrands({ devices: 3, contacts, entries: 600, sync: 0.5, device: 0, seed: 5 }))); return n.contacts / n.contactEntries }
    expect(per(60)).toBeLessThan(per(6) * 1.1)
    // one index over the same log has a lane per device and strand, and every clock is that long
    const s = inStrands({ devices: 3, contacts: 60, entries: 600, sync: 0.5, device: 0, seed: 5 }), ix = indexed(s)
    expect(ix.ids.length).toBeGreaterThan(60)
    expect(numbers(ix) / 600).toBeGreaterThan(per(60) * 5)
  })
  test('what an entry of the devices\' strand keeps does grow with the contacts: it had seen every strand', () => {
    const of = (contacts: number): ReturnType<typeof numbersS> => numbersS(indexedS(inStrands({ devices: 3, contacts, entries: 2000, sync: 0.5, device: 0.01, seed: 5 })))
    const few = of(10), many = of(100)
    expect(few.devices).toBeGreaterThan(0)
    // ten times the contacts: far more than ten times the numbers (every device entry had seen every strand, and with
    // more strands than an entry names there are more device entries each time)
    expect(many.devices).toBeGreaterThan(few.devices * 10)
    expect(many.devices / many.deviceEntries).toBeGreaterThan(few.devices / few.deviceEntries * 5)
    // while a contact entry keeps what it kept
    expect(many.contacts / many.contactEntries).toBeLessThan(few.contacts / few.contactEntries * 1.2)
  })
  test('the numbers are counted to the entries that keep them: a log of device entries alone has none for contacts', () => {
    const s = inStrands({ devices: 3, contacts: 5, entries: 200, sync: 0.5, device: 1, seed: 5 })
    const sx = indexedS(s), n = numbersS(sx)
    expect(s.entries.every((e) => strandOf(e) === DEVICES)).toBe(true)
    // the genesis is an entry of the devices' strand: its clock is counted, and so is it
    expect(n.deviceEntries).toBe(s.entries.length + 1)
    expect(n.contactEntries).toBe(0)
    expect(n.contacts).toBe(0)
    expect(n.devices).toBe(n.all)
    expect(n.devices).toBeGreaterThan(0)
    // and with both kinds, every number and every entry is counted once
    const m = inStrands({ devices: 3, contacts: 20, entries: 1000, sync: 0.5, device: 0.01, seed: 5 }), k = numbersS(indexedS(m))
    expect(k.contacts + k.devices).toBe(k.all)
    expect(k.contactEntries + k.deviceEntries).toBe(m.entries.length + 1)
    expect(k.contactEntries).toBe(m.entries.filter((e) => strandOf(e) !== DEVICES).length)
  })
  test('a clock keeps no more than is counted: its buffer is as long as the clock', () => {
    const ix = indexed(mixed(2, 3))
    for (const n of ix.nodes.values()) { expect(n.clock.buffer.byteLength).toBe(n.clock.length * 4); expect(n.clock.length).toBeLessThanOrEqual(ix.ids.length); expect(n.clock.length).toBeGreaterThan(n.lane) }
  })
  test('a page of no size, or of two and a half entries, is refused like the foundation refuses it; a page handed out is a copy', () => {
    const s = line(6), r = built(s), ix = indexed(s)
    for (const limit of [0, 2.5, -1, NaN]) { expect(() => page(ix, { have: [r.log] }, limit)).toThrow(); expect(() => pageOf(r, { have: [r.log] }, limit)).toThrow() }
    expect(page(ix, { have: [r.log] }, Infinity).entries.length).toBe(6)
    const p = page(ix, { have: [r.log] }, 2)
    ;(p.entries[0] as Entry).id = 'e:changed'; (p.entries[0] as Entry).writer = 'someone'
    expect(samePages(r, ix, 1)).toBe('holds')
  })
  test('a log in strands is made for 1 to 16 devices; beyond that it is refused, not made wrong', () => {
    const o = { contacts: 2, entries: 40, sync: 1, device: 0.5, seed: 1 }
    for (const devices of [0, 17, 32, 2.5]) expect(() => inStrands({ ...o, devices })).toThrow()
    expect(DEVICES_MAX).toBe(16)
    // at the bound every entry is one the foundation accepts, and the index of the strands keeps them all
    for (const seed of [1, 2, 3]) { const s = inStrands({ ...o, devices: 16, entries: 300, sync: 0.1, seed }); built(s); indexedS(s) }
  })
  test('500 heads at once: 16 joins, and the next entry names the 4 heads that are left', () => {
    const g = line(0).genesis, r = replica(g)
    for (let i = 0; i < 500; i++) { const e0 = { log: g.id, prev: [g.id], writer: `w${i}`, kind: 'note', body: { i }, content: [] as string[] }; take(r, { ...e0, id: idOf(e0) }) }
    expect(heads(r).length).toBe(500)
    expect(join(r, 'w0').length).toBe(16)
    expect(heads(r).length).toBe(4)
  })
})

// ── the table of the page ────────────────────────────────────────────────
const ms = (f: () => void): number => { const t = performance.now(); f(); return performance.now() - t }
/** a replica filled without the checks of `take` (the ids are right by how the shape was made) */
const filled = (s: Shape): Replica => { const r = replica(s.genesis); for (const e of s.entries) r.accepted[e.id] = e; return r }

describe.runIf(process.env.MEASURE === '1')('measured (one run each, this machine)', () => {
  test('the table', { timeout: 900_000 }, () => {
    const out: string[] = []
    out.push('| entries | writers | lanes | foundation: one new entry (heads) | one "before" | one page of 50 | index: build all | per entry | one page of 50 | clock numbers |', '|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|')
    for (const [n, writers] of [[1000, 5], [10000, 5], [100000, 5], [10000, 500], [100000, 500], [20000, 1500]] as Array<[number, number]>) {
      const s = oneStrand({ writers, entries: n, sync: writers > 100 ? 0.05 : 0.5, seed: 1 })
      const r = filled(s)
      const last = (s.entries.at(-1) as Entry).id
      const tHeads = ms(() => heads(r)), tBefore = ms(() => isAncestor(r, s.genesis.id, last)), tPage = ms(() => pageOf(r, { have: [s.genesis.id] }, 50))
      let ix = index()
      const tBuild = ms(() => { ix = indexed(s) })
      const tPageIx = ms(() => page(ix, { have: [s.genesis.id] }, 50))
      out.push(`| ${s.entries.length} | ${writers} | ${ix.ids.length} | ${tHeads.toFixed(1)} ms | ${tBefore.toFixed(1)} ms | ${tPage.toFixed(1)} ms | ${tBuild.toFixed(0)} ms | ${(tBuild / s.entries.length * 1000).toFixed(1)} µs | ${tPageIx.toFixed(2)} ms | ${numbers(ix)} |`)
    }
    out.push('', '| entries | of them in the devices\' strand | contacts | one index: lanes | clock numbers | strands: numbers of the contact entries | numbers of the device entries | build | steps |', '|---:|---:|---:|---:|---:|---:|---:|---:|---:|')
    for (const [n, contacts] of [[20000, 30], [20000, 300], [100000, 300]] as Array<[number, number]>) {
      const s = inStrands({ devices: 4, contacts, entries: n, sync: 0.5, device: 0.002, seed: 1 })
      const ix = indexed(s)
      let sx = strands()
      const t = ms(() => { sx = indexedS(s) })
      const k = numbersS(sx)
      out.push(`| ${s.entries.length} | ${s.entries.filter((e) => strandOf(e) === DEVICES).length} | ${contacts} | ${ix.ids.length} | ${numbers(ix)} | ${k.contacts} | ${k.devices} | ${t.toFixed(0)} ms | ${stepsS(sx)} |`)
    }
    if (process.env.MEASURE_OUT) writeFileSync(process.env.MEASURE_OUT, out.join('\n') + '\n')
    console.log(out.join('\n'))
  })
})
