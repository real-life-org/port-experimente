// The exchange between two replicas of one log (log-foundation/
// FOUNDATION.md): say what you have, get what you lack, in pages; ask for
// what a held entry is waiting for; ask for contents by their digest. It
// knows no member and no device. Whom a replica may talk to is the rule
// set's to say (rules.ts, `reach`).
import { closure, copy, has, heads, missingContents, order, owned, take, takeContent, type Entry, type Replica, type Taken } from './graph'

/** A request: the heads the asker has, and entries it asks for by name whatever it has (with those of their
 *  ancestors it lacks). `only`: nothing but what is asked for by name (a repair). `after`: go on behind this entry
 *  of the answer before. */
export interface Ask { have: string[], want?: string[], only?: boolean, after?: string }
/** One page of an answer. `next`: the entry to go on behind; absent on the last page. `heads`: the heads the
 *  answerer had when it made this page. The answerer keeps nothing between two pages, so an entry that reaches it in
 *  between may stand before the place the answer has got to and is then in no page: by the heads the asker sees
 *  that the answerer moved. */
export interface Page { entries: Entry[], next?: string, heads: string[] }

export const ask = (r: Replica): Ask => ({ have: heads(r) })

const positive = (limit: number): void => { if (!(limit === Infinity || (Number.isInteger(limit) && limit > 0))) throw new Error('a page has a whole number of entries, at least one') }

/** The answer to a request, one page of it: what the answerer accepted and the asker does not have by its heads,
 *  and what it asked for by name with its ancestors; ancestors first, in the one order; never an entry that is
 *  held back. The answerer keeps nothing between two pages. */
export function page (r: Replica, asked: Ask, limit: number): Page {
  positive(limit)
  // a request comes from outside: read once, into the own form (graph.ts, the one boundary), and held to its form
  const q = owned(asked)
  const names = (v: unknown): boolean => Array.isArray(v) && v.every((x) => typeof x === 'string')
  if (typeof q !== 'object' || q === null || !names(q.have) || ('want' in q && !names(q.want)) || ('only' in q && typeof q.only !== 'boolean') || ('after' in q && typeof q.after !== 'string')) throw new Error('not a request')
  const known = closure(r, q.have)
  // what is asked for by name is sent whatever the asker's heads say; of its ancestors only those the asker lacks
  const named = new Set(q.want ?? [])
  const wanted = closure(r, q.want ?? [])
  const all = order(r).filter((e) => named.has(e.id) || (!known.has(e.id) && (q.only !== true || wanted.has(e.id))))
  const from = q.after === undefined ? 0 : all.findIndex((e) => e.id === q.after) + 1
  // (copies: what the asker does with a page does not reach the giver)
  const entries = all.slice(from, from + limit).map(copy)
  return from + limit < all.length ? { entries, next: (entries.at(-1) as Entry).id, heads: heads(r) } : { entries, heads: heads(r) }
}

/** what a replica is waiting for: the predecessors of held entries that it has neither accepted nor held */
export function gaps (r: Replica): string[] {
  const want = new Set<string>()
  for (const e of Object.values(r.held)) for (const p of e.prev) if (!has(r.accepted, p) && !has(r.held, p)) want.add(p)
  return [...want].sort()
}

/** Whether a replica may answer a counterpart, asked again for every page, every repair and every content: the
 *  rule set's (rules.ts, `mayServe`). The exchange itself knows no counterpart. */
export type Gate = (giver: Replica, to: string) => boolean
/** Who is asking, and the gate the giver holds it to. Without it the exchange is between two replicas that are
 *  allowed to one another by whoever calls (a group's members in these benches). */
export interface Party { as: string, gate: Gate }

/** `moved`: the answerer's heads changed between two pages of the answer. The round is then not known to be the
 *  whole of what the answerer has: a new round is due (it starts from what the asker has now). */
export interface Round { asked: number, entries: number, taken: Taken[], refused: number, moved?: true }

/** One page of an answer to a counterpart: nothing where the gate does not let it through, asked at this page. */
export function serve (from: Replica, q: Ask, limit: number, party?: Party): Page | null {
  positive(limit)
  if (party && !party.gate(from, party.as)) return null
  return page(from, q, limit)
}

/** One replica catches up from another: it says what it has and takes the answer in, page by page. `lose`: a page
 *  that does not arrive, by its number from 0; the round ends there, for the asker does not know how to go on.
 *  `between`: something that happens at the giver between two pages. Nothing here depends on an earlier round
 *  having gone well: a new round starts from what the asker has now. A round during which the giver took something
 *  in says so (`moved`) and is not taken for complete. */
export function catchUp (to: Replica, from: Replica, limit = 50, lose: number[] = [], party?: Party, between?: (n: number) => void): Round {
  const round: Round = { asked: 0, entries: 0, taken: [], refused: 0 }
  const q0 = ask(to)
  const seen = new Set<string>()
  let at: string[] | undefined
  for (let q: Ask = q0, n = 0; ; n++) {
    round.asked++
    const p = serve(from, q, limit, party)
    if (p === null) { round.refused++; break }
    if (lose.includes(n)) break
    at ??= p.heads
    if (p.heads.length !== at.length || p.heads.some((h, i) => h !== at?.[i])) round.moved = true
    for (const e of p.entries) { round.entries++; round.taken.push(take(to, e)) }
    if (p.next === undefined) break
    // an answer moves on: a continuation that comes twice, or a page without entries, would never end
    if (seen.has(p.next) || !p.entries.length) throw new Error('an answer that does not move on')
    seen.add(p.next)
    q = { ...q0, after: p.next }
    between?.(n)
  }
  return round
}
/** asks one replica for exactly what held entries are waiting for (a repair). `lost`: the answer does not arrive. */
export function repair (to: Replica, from: Replica, lost = false, party?: Party): Round {
  const want = gaps(to)
  const round: Round = { asked: want.length ? 1 : 0, entries: 0, taken: [], refused: 0 }
  if (!want.length) return round
  const p = serve(from, { have: heads(to), want, only: true }, Infinity, party)
  if (p === null) { round.refused++; return round }
  if (lost) return round
  for (const e of p.entries) { round.entries++; round.taken.push(take(to, e)) }
  return round
}
/** Contents by their digest: what the other has of what this replica lacks, each taken only if it is what its
 *  name says. Returns how many were taken. */
export function fetchContents (to: Replica, from: Replica, party?: Party): number {
  let n = 0
  for (const c of missingContents(to)) {
    if (!has(from.contents, c)) continue
    // the gate is asked for every single content, just before it goes out
    if (party && !party.gate(from, party.as)) continue
    if (takeContent(to, c, from.contents[c] as string)) n++
  }
  return n
}
