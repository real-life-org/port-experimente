// Result, not act (src/lab/log-many/RESULT.md). Two devices of one person each hold a real holder of
// @real-life/trust-protocol 0.52.0. One of them acts; the other does not run the act again on its own holder
// (`ENCOUNTER.md`, `STRANDS.md`: that fails once two devices act apart). It takes over what the act came to: the
// entries of the state that belong to the relationship, as `state.ts` reads them (`REFERENCES`). The bench asks
// whether a holder opened on such a state stands as the acting device's does, and what it then sends.
// Nothing of the library is changed. The taking over is done by the bench, on the state as the stock joins it.
import { randomEntropy, seedKeys } from 'rltp-recognition'
import { createLogicalHolder, logicalStockFrom, memoryLog } from 'rltp-recognition/testing'
import { REFERENCES, short, type Person, type World } from './state'

/* eslint-disable @typescript-eslint/no-explicit-any */

export type Outcome = 'yes' | 'no' | 'undetermined'
export type State = Record<string, any>

const clone = <T>(v: T): T => structuredClone(v)

/** a holder of the person with this seed, opened on a state: a second device, or a device after it took over */
export async function opened (seed: number, name: string, state: State): Promise<Person> {
  const stock: any = await logicalStockFrom(state)
  let lineage: any
  const real = async (): Promise<any> => (lineage ??= memoryLog(((await stock.state()) as any).register.community.genesis))
  const ports: any = {
    keys: seedKeys(new Uint8Array(64).fill(seed)),
    entropy: randomEntropy(),
    log: { head: async () => (await real()).head(), at: async (g: number) => (await real()).at(g), append: async (e: any, o: any) => (await real()).append(e, o) },
  }
  const made = await createLogicalHolder(ports, { modules: [], invariants: true } as any, { stock } as any)
  return { h: made.holder, name, stock: made.stock }
}
export const stateOf = async (A: Person): Promise<State> => clone(await A.stock.state()) as State

/** the names of a contact in a state: its id, its relationships, the texts its tuples carry at their top */
export function namesOf (state: State, contact: string): string[] {
  const c = state.contacts?.[contact]
  if (!c) return []
  // with the relationships united into its own (they stay in the state, emptied)
  const own: string[] = c.relIds ?? []
  const rels: string[] = [...own, ...Object.values(state.relationships ?? {}).filter((r: any) => own.includes(r.chainedInto)).map((r: any) => r.id)]
  const texts = rels.flatMap((r) => (state.relationships?.[r]?.tuples ?? []).flatMap((t: any) => Object.values(t)).filter((x: unknown) => typeof x === 'string')) as string[]
  return [...new Set([contact, ...rels, ...texts].filter((x) => x.length >= 16))].sort()
}

const at = (state: State, kind: string): Record<string, any> | undefined => kind.split('.').reduce<any>((v, k) => v?.[k], state)
const put = (state: State, kind: string, key: string, value: unknown): void => {
  const parts = kind.split('.')
  let v: any = state
  for (const p of parts) v = (v[p] ??= {})
  v[key] = value
}
function leaves (v: unknown, where = '$', out: [string, string][] = []): [string, string][] {
  if (typeof v === 'string') out.push([where, v])
  else if (Array.isArray(v)) for (const x of v) leaves(x, where + '[]', out)
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) leaves(x, `${where}.${k}`, out)
  return out
}
/** the entries of a state that are a contact's, by the table of `state.ts`: [kind, key] */
export function entriesOf (state: State, contact: string): [string, string][] {
  const names = new Set(namesOf(state, contact))
  const out: [string, string][] = []
  for (const [kind, ref] of Object.entries(REFERENCES)) {
    for (const [key, value] of Object.entries(at(state, kind) ?? {})) {
      const byKey = ref.key === 'whole' ? names.has(key) : ref.key === 'after the last colon' ? names.has(key.slice(key.lastIndexOf(':') + 1)) : false
      const byField = (ref.fields ?? []).length > 0 && leaves(value).some(([where, text]) => ref.fields!.includes(where) && names.has(text))
      if (byKey || byField) out.push([kind, key])
    }
  }
  return out
}

/** what is owed to the outside: kinds of entries that make a holder send or answer */
export const OWED = ['outbox', 'duties', 'effects'] as const

export interface Taking {
  /** a tuple the device already holds gets new numbers at every taking over (wrong on purpose) */
  renumbers?: boolean
  /** leave out what makes the holder send or answer: that stays with the device that acted */
  withoutOwed?: boolean
  /** broken on purpose: the lists of the whole holder are not brought up to date */
  noLists?: boolean
  /** broken on purpose: the numbers of the openings are taken as the other device counted them */
  foreignNumbers?: boolean
  /** broken on purpose: the relationship itself is left out */
  noRelationship?: boolean
}

const union = (a: readonly unknown[] = [], b: readonly unknown[] = []): unknown[] => {
  const seen = new Set(a.map((x) => JSON.stringify(x)))
  return [...a, ...b.filter((x) => !seen.has(JSON.stringify(x)))]
}

/**
 * The state of `to` after it took over the contact from `from`: every entry that is the contact's is put as it
 * stands in `from`; the four lists of the whole holder that name every relationship get what `from` has more;
 * the two counters and every other value of the holder stay `to`'s own. Returns the new state and what was put.
 */
export function takeOver (to: State, from: State, contact: string, how: Taking = {}): { state: State, put: [string, string][] } {
  const state = clone(to)
  const done: [string, string][] = []
  for (const [kind, key] of entriesOf(from, contact)) {
    if (how.withoutOwed && (OWED as readonly string[]).includes(kind)) continue
    if (how.noRelationship && kind === 'relationships') continue
    let value = clone(at(from, kind)![key])
    // the numbers under which a tuple opened count the openings of one holder and mean nothing on another: the
    // device that takes over keeps the numbers it already has for the tuple and gives every further one a number
    // of its own, after all it has
    if (kind === 'openings.led' && !how.foreignNumbers) {
      const mine: number[] = how.renumbers ? [] : at(state, kind)?.[key] ?? []
      value = (value as number[]).map((_, i) => mine[i] ?? ++state.openings.count)
    }
    put(state, kind, key, value)
    done.push([kind, key])
  }
  if (!how.noLists) {
    const names = new Set(namesOf(from, contact))
    state.entryOrder.heads = union(state.entryOrder.heads, from.entryOrder.heads.filter((r: string) => names.has(r)))
    // a sorted set in the state
    state.messages.ready = (union(state.messages.ready, from.messages.ready.filter((l: string) => names.has(l))) as string[]).sort()
    state.register.labels = union(state.register.labels, from.register.labels.filter((l: string) => names.has(l)))
    const mine = state.recognition.register.facts, theirs = from.recognition.register.facts
    for (const k of Object.keys(theirs)) {
      if (Array.isArray(theirs[k])) {
        // sorted sets in the state
        const more = union(mine[k], theirs[k].filter((x: unknown) => leaves(x).some(([, t]) => t.split('+').some((l) => names.has(l)))))
        mine[k] = more.every((x) => typeof x === 'string') ? (more as string[]).sort() : more
      }
      else if (theirs[k] && typeof theirs[k] === 'object') for (const [key, v] of Object.entries(theirs[k])) if (key.split('+').some((l) => names.has(l))) (mine[k] ??= {})[key] = clone(v)
    }
    // what the register keeps for each pair of tuples it found to be one
    const pairs = from.recognition.register.pairs ?? {}
    for (const [key, v] of Object.entries(pairs)) if (key.split('+').some((l) => names.has(l))) (state.recognition.register.pairs ??= {})[key] = clone(v)
  }
  return { state, put: done }
}

/** one document on its way and what the receiver made of it */
/** `ref`: the rule a refused document failed, where the library names one */
export interface Step { to: string, type: string, disposition: string, code?: string, ref?: string }

/**
 * Carries documents until nothing moves. `route` says which holders may take a document sent by whom, in order:
 * the bench decides it, as the carrier and the person's devices would. An encounter one is asked to confirm is accepted.
 */
export async function carried (W: World, first: { from: Person, docs: any[] }, route: (from: Person, doc: any) => readonly Person[], all: readonly Person[]): Promise<Step[]> {
  const steps: Step[] = []
  let out: { from: Person, doc: any }[] = first.docs.map((doc) => ({ from: first.from, doc }))
  for (let round = 0; round < 30 && out.length; round++) {
    const next: { from: Person, doc: any }[] = []
    for (const { from, doc } of out) {
      const candidates = route(from, doc)
      if (candidates.length === 0) { steps.push({ to: 'nobody', type: short(doc.type), disposition: 'not carried' }); continue }
      // the first of them that does not fail on it takes it; if all fail, the last failure is what is told
      let last: Step | undefined
      for (const to of candidates) {
        const got = await to.h.receive(doc.envelope, W.tick())
        last = { to: to.name, type: short(doc.type), disposition: got.disposition, ...(got.code ? { code: got.code } : {}), ...(got.ref ? { ref: got.ref } : {}) }
        if (got.disposition === 'failed') continue
        for (const d of got.outbound ?? []) next.push({ from: to, doc: d })
        break
      }
      steps.push(last!)
    }
    for (const P of all) {
      const p = (await P.h.prompts()).find((x: any) => x.kind === 'encounter-confirm')
      if (p) for (const d of (await P.h.decide(p.id, 'accept', { when: W.tick(), actId: 'decide-' + W.n() })).outbound) next.push({ from: P, doc: d })
      for (const d of (await P.h.resume(W.tick())).outbound) next.push({ from: P, doc: d })
    }
    out = next
  }
  for (const { doc } of out) steps.push({ to: 'nobody', type: short(doc.type), disposition: 'still on its way' })
  return steps
}

/** what a holder shows of a contact, without what differs by device for no reason of the contact */
export async function shown (A: Person, contact: string): Promise<unknown> {
  const c = (await A.h.contacts()).find((x: any) => x.id === contact)
  if (!c) return null
  const { commitSeq: _seq, ...rest } = c
  return rest
}
/** the entries of a contact in two states, compared: the kinds and keys that differ */
export function differing (a: State, b: State, contact: string): string[] {
  const keys = new Set([...entriesOf(a, contact), ...entriesOf(b, contact)].map(([k, key]) => `${k}\n${key}`))
  const out: string[] = []
  for (const id of keys) {
    const [kind, key] = id.split('\n') as [string, string]
    if (JSON.stringify(at(a, kind)?.[key]) !== JSON.stringify(at(b, kind)?.[key])) out.push(kind)
  }
  return [...new Set(out)].sort()
}
