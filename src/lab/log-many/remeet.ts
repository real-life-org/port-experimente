// Removing a contact on one device beside meeting the same person again on another (REMEET.md). Decided as a
// direction (rltp#25, reading A): the removal reaches what the removing device had before it, the new encounter
// stays. Here with the real library on both sides: the person's two devices are two holders on copies of one
// state, the friend is a third holder. The removal crosses as what it came to (the tuples it reached), not as the
// act (RESULT.md).
import { lead } from 'rltp-recognition/internal'
import { person, world, type Person, type World } from './state'
import { carried, opened, stateOf, takeOver, type State, type Step } from './result'

/* eslint-disable @typescript-eslint/no-explicit-any */

export type Outcome = 'yes' | 'no' | 'undetermined'
export interface Observed { outcome: Outcome, why: string }
const yes = (why: string): Observed => ({ outcome: 'yes', why }), no = (why: string): Observed => ({ outcome: 'no', why }), open = (why: string): Observed => ({ outcome: 'undetermined', why })

export interface Tuple { label: string, rel: string, inUse: boolean, own: string | undefined, peer: string }
/** the tuples a state holds, each with the relationship it is in and the anchors on both sides */
export const tuplesOf = (s: State): Tuple[] => Object.values(s.relationships).flatMap((r: any) => r.tuples.map((t: any) => ({ label: t.ownPairLabel, rel: r.id, inUse: t.deactivated !== true, own: s.recognition?.anchors?.[t.ownPairLabel], peer: t.counterpartAnchor })))

/** What a removal came to: the tuples the removing device held for the contact and holds no more. */
export interface Removal { tuples: string[] }
export function removedBy (before: State, after: State): Removal {
  const left = new Set(tuplesOf(after).map((t) => t.label))
  return { tuples: tuplesOf(before).map((t) => t.label).filter((l) => !left.has(l)).sort() }
}

export interface Wrong {
  /** the register goes on naming the tuple that left (wrong on purpose) */
  registerKeeps?: boolean
  /** the tuple that stays is left set aside (wrong on purpose) */
  staysAside?: boolean
  /** the tuple that stays goes instead of the one named (wrong on purpose) */
  takesTheOther?: boolean
}
/**
 * A state without the tuples named, where their relationship keeps another tuple: the relationship drops them,
 * the register forgets them and every pair with them (as the library's own `departed` does for a relationship that
 * leaves), and the tuple that is left is in use (the library's own `lead`). The library has no act for this: its removal takes whole
 * relationships. A relationship that would keep more than one tuple is not handled (the rank among them is the
 * library's, the bench does not compute it). Changes nothing it is given.
 */
export function withoutTuples (state: State, labels: readonly string[], wrong: Wrong = {}): State {
  let s = JSON.parse(JSON.stringify(state)) as State
  for (const id of Object.keys(s.relationships)) {
    let rel = s.relationships[id]
    let named = rel.tuples.filter((t: any) => labels.includes(t.ownPairLabel)).map((t: any) => t.ownPairLabel)
    if (named.length === 0) continue
    if (wrong.takesTheOther) named = rel.tuples.map((t: any) => t.ownPairLabel).filter((l: string) => !named.includes(l))
    const rest = rel.tuples.filter((t: any) => !named.includes(t.ownPairLabel))
    if (rest.length !== 1) throw new Error(`the bench takes tuples out of a relationship that keeps exactly one; this one would keep ${rest.length}`)
    // the head moves by the library's own step (it closes and opens what hangs on the head), then the tuples go
    if (!wrong.staysAside && rel.activeHead !== rest[0].ownPairLabel) { s = JSON.parse(JSON.stringify(lead(s as any, id, rest[0].ownPairLabel).state)) as State; rel = s.relationships[id] }
    rel.tuples = rel.tuples.filter((t: any) => !named.includes(t.ownPairLabel))
    rel.activeHead = rest[0].ownPairLabel
    if (wrong.registerKeeps) continue
    const reg = s.recognition.register, f = reg.facts, has = (p: string): boolean => p.split('+').some((l) => named.includes(l))
    f.tuples = f.tuples.filter((t: string) => !has(t))
    for (const k of ['acknowledged', 'united', 'chainHeads', 'gone']) f[k] = f[k].filter((p: string) => !has(p))
    for (const k of ['owed', 'probes', 'candidates', 'chained']) f[k] = Object.fromEntries(Object.entries(f[k]).filter(([p]) => !has(p)).map(([p, v]: [string, any]) => [p, Array.isArray(v) ? v.filter((x: string) => !has(x)) : v]))
    reg.pairs = Object.fromEntries(Object.entries(reg.pairs).filter(([p]) => !has(p)))
    for (const l of named) delete s.recognition.anchors[l]
  }
  return s
}

/** A holder on the state; the library checks its own invariants on the first thing it does. The reason where it refuses. */
export async function stands (W: World, seed: number, name: string, state: State): Promise<Person | string> {
  try { const A = await opened(seed, name, state); await A.h.resume(W.tick()); return A } catch (e: any) { return String(e.message) }
}

export type Ranking = 'the old leads' | 'the new leads'
export interface Scene {
  W: World, P: Person, L: Person, B: Person
  /** the phone's and the laptop's id of Ben before anything, and what the laptop's removal came to */
  ben: string, removal: Removal
  /** the tuple of the first encounter and of the second, as the phone and as Ben name them */
  old: { mine: string, bens: string }, fresh: { mine: string, bens: string }
  /** which of the two the library put in use on both sides (`null`: the recognition has not run, `early`) */
  ranking: Ranking | null
  /** `early`: the documents of the recognition held back, by sender */
  held: { from: Person, doc: any }[]
  /** every document of the second encounter a holder refused: who refused it, its kind, the rule the library names */
  refused: Array<{ to: string, type: string, ref: string | undefined }>
}
export const SEED = 1
const only = async (A: Person): Promise<string | undefined> => { const c = await A.h.contacts(); return c.length === 1 ? c[0].id : undefined }
const between = (P: Person, B: Person) => (from: Person): readonly Person[] => from === B ? [P] : [B]

/**
 * Phone and laptop of one person hold Ben. Apart from each other the laptop removes Ben and the phone meets Ben
 * again. `early`: the documents by which the two sides recognise each other (continuity) are held back, so the
 * phone holds two relationships when it hears of the removal.
 */
export async function scene (how: { early?: boolean } = {}): Promise<Scene> {
  const W = world()
  const P = await person(W, SEED, 'phone'), B = await person(W, 2, 'Ben')
  const first = (await B.h.show({ when: W.tick(), actId: 'show', name: B.name })).events.find((e: any) => e.type === 'encounter.shown').card
  if ((await carried(W, { from: P, docs: (await P.h.scan(first, { when: W.tick(), actId: 'scan', name: P.name })).outbound }, between(P, B), [P, B])).some((s) => s.disposition === 'failed')) throw new Error('a document of the first encounter failed')
  const ben = await only(P)
  if (ben === undefined) throw new Error('the first encounter made no contact')
  const L = await opened(SEED, 'laptop', await stateOf(P))
  const before = await stateOf(L)
  const gone = await L.h.depart(ben, { when: W.tick(), actId: 'remove' })
  if (gone.ok === false) throw new Error('the laptop could not remove the contact')
  const removal = removedBy(before, await stateOf(L))
  const card = (await B.h.show({ when: W.tick(), actId: 'show-again', name: B.name })).events.find((e: any) => e.type === 'encounter.shown').card
  const scan = await P.h.scan(card, { when: W.tick(), actId: 'scan-again', name: P.name })
  const held: Scene['held'] = []
  const route = (from: Person, doc: any): readonly Person[] => how.early && /continuity/.test(doc.type) ? (held.push({ from, doc }), []) : between(P, B)(from)
  const steps = await carried(W, { from: P, docs: scan.outbound }, route, [P, B])
  const refused = steps.filter((s) => s.disposition === 'failed').map((s) => ({ to: s.to, type: s.type, ref: s.ref })).sort((a, b) => a.to < b.to ? -1 : a.to > b.to ? 1 : 0)
  const mine = tuplesOf(await stateOf(P)), bens = tuplesOf(await stateOf(B))
  if (mine.length !== 2 || bens.length !== 2 || removal.tuples.length !== 1) throw new Error(`after the second encounter the phone holds ${mine.length} tuples and Ben ${bens.length}; the removal reached ${removal.tuples.length}`)
  const o = mine.find((t) => t.label === removal.tuples[0]), n = mine.find((t) => t.label !== removal.tuples[0])
  if (!o || !n) throw new Error('the removal names no tuple of the phone')
  // Ben's tuple of an encounter is the one whose other side is the phone's anchor of it; before the recognition
  // the phone has not noted its anchors, then Ben's first tuple is the one he had
  const bo = bens.find((t) => (o.own !== undefined ? t.peer === o.own : t.rel === bens[0]!.rel))!, bn = bens.find((t) => t !== bo)!
  const ranking: Ranking | null = o.inUse && n.inUse ? null : o.inUse ? 'the old leads' : 'the new leads'
  if (ranking !== null && (bo.inUse !== o.inUse || bn.inUse !== n.inUse)) throw new Error('Ben does not have the same tuple in use as the phone')
  return { W, P, L, B, ben, removal, old: { mine: o.label, bens: bo.label }, fresh: { mine: n.label, bens: bn.label }, ranking, held, refused }
}
/** a scene in which the library ranked the two tuples as asked; it ranks them by values no run chooses */
export async function sceneRanked (want: Ranking, tries = 24): Promise<Scene | null> {
  for (let i = 0; i < tries; i++) { const s = await scene(); if (s.ranking === want) return s }
  return null
}

/** A writes `text` to the contact; `taken`: the other holder has it to read. */
export async function writes (W: World, A: Person, to: Person, contact: string, text: string): Promise<{ sent: boolean, taken: boolean, steps: Step[] }> {
  const m = await A.h.sendMessage(contact, text, { when: W.tick(), actId: 'write-' + W.n() })
  if (m.ok === false) return { sent: false, taken: false, steps: [] }
  const steps = await carried(W, { from: A, docs: m.outbound ?? [] }, (from) => from === A ? [to] : [A], [A, to])
  return { sent: true, taken: (await to.h.inbox()).some((x: any) => x.text === text), steps }
}

/** one direction of `bothWrite`: the holder sent it, the other has it to read, how many message documents failed */
export interface Way { sent: boolean, taken: boolean, failed: number }
/** Do the person (on `A`) and Ben write to each other, each message taken by the other? `out`: the person's
 *  message to Ben, `back`: Ben's to the person; each direction by itself (not there where it is undetermined). */
export async function bothWrite (W: World, A: Person, B: Person): Promise<Observed & { out?: Way, back?: Way }> {
  const [b, a] = [await only(A), await only(B)]
  if (b === undefined || a === undefined) return open('one side does not hold exactly one contact')
  const out = await writes(W, A, B, b, 'to Ben ' + W.n()), back = await writes(W, B, A, a, 'from Ben ' + W.n())
  const failed = (x: { steps: Step[] }): number => x.steps.filter((s) => s.type.startsWith('message') && s.disposition === 'failed').length
  const ways = { out: { sent: out.sent, taken: out.taken, failed: failed(out) }, back: { sent: back.sent, taken: back.taken, failed: failed(back) } }
  if (!out.sent || !back.sent) return { ...open('a holder refused to send'), ...ways }
  if (out.taken && back.taken) return { ...yes('each message is taken by the other side'), ...ways }
  return no2(ways, [out.taken ? null : `Ben does not get the person\'s message (${failed(out)} failed)`, back.taken ? null : `the person does not get Ben\'s message (${failed(back)} failed)`].filter(Boolean).join('; '))
}
const no2 = (ways: { out: Way, back: Way }, why: string): Observed & { out: Way, back: Way } => ({ ...no(why), ...ways })

/** The phone after the removal reached it as reading A has it: the tuples the removal names are gone, the rest stays. */
export const phoneAfter = async (s: Scene, wrong: Wrong = {}): Promise<Person | string> => stands(s.W, SEED, 'phone', withoutTuples(await stateOf(s.P), s.removal.tuples, wrong))
/** The laptop after it took over Ben from the phone (RESULT.md) and its own removal still holds for what it reached. */
export async function laptopAfter (s: Scene, wrong: { forgetsItsRemoval?: boolean } = {}): Promise<Person | string> {
  const took = takeOver(await stateOf(s.L), await stateOf(s.P), s.ben).state
  return stands(s.W, SEED, 'laptop', wrong.forgetsItsRemoval ? took : withoutTuples(took, s.removal.tuples))
}
/** Ben's holder after it, too, let go of its tuple of the first encounter. Nothing in the library tells it to. */
export const benAfter = async (s: Scene): Promise<Person | string> => stands(s.W, 2, 'Ben', withoutTuples(await stateOf(s.B), [s.old.bens]))

/** With the acts the library has: can the phone remove what the laptop removed and keep the new encounter? */
export async function libraryRemovesOnlyTheOld (s: Scene): Promise<Observed> {
  const st = await stateOf(s.P)
  const rels = [...new Set(tuplesOf(st).filter((t) => s.removal.tuples.includes(t.label)).map((t) => t.rel))]
  if (rels.length !== 1) return open('the removed tuple is in no one relationship')
  const c = (await s.P.h.contacts()).find((x: any) => x.relationships.some((r: any) => r.id === rels[0]))
  if (!c) return open('no contact stands for the relationship of the removed tuple')
  const A = await opened(SEED, 'phone', st)
  const r = await A.h.depart(c.id, { when: s.W.tick(), actId: 'remove-old', relationshipId: rels[0] })
  if (r.ok === false) return open('the library refused: ' + r.code)
  const left = tuplesOf(await stateOf(A)).map((t) => t.label)
  if (left.includes(s.old.mine)) return open('the old tuple is still held')
  return left.includes(s.fresh.mine) ? yes('the relationship of the old tuple left, the new tuple is held') : no('the act names a relationship, and the relationship holds both tuples: both left')
}
