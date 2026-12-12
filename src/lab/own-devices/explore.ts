// Visits every state a rule can reach, once. Used by rule.ts (one message)
// and login-rule.ts (one login). A rule gives its first state and, for a
// state, the steps leading out of it and where they lead.

/** Visits every reachable state once, with the steps leading out of it. Returns how many states there are, how
 *  many of them rest (`rests`, told which steps lead back to the state itself; by default: no step is left) and how many can reach a state that rests. Holds no
 *  state after its visit: there are several hundred thousand; a state is known by the digest of its text.
 *  `alone`: which steps follow by themselves. Where it is given, also: from how many states such steps alone
 *  lead to a state that rests (`canEndAlone`), and whether such steps ever lead round in a circle (`circles`: then
 *  "by themselves" would not have to come to an end). */
export function explore<S, E extends { to: S }> (
  first: S, next: (s: S) => E[], digest: (text: string) => string, visit: (state: S, next: E[], rests: boolean) => void,
  rests: (s: S, next: E[], loops: boolean[]) => boolean = (_s, n) => n.length === 0,
  alone?: (e: E) => boolean,
): { states: number, ends: number, canEnd: number, canEndAlone?: number, circles?: boolean } {
  const index = new Map<string, number>()
  const from: number[] = [], to: number[] = [], ends: number[] = [], own: number[] = []
  index.set(digest(JSON.stringify(first)), 0)
  const todo: Array<[number, S]> = [[0, first]]
  while (todo.length) {
    const [i, s] = todo.pop()!
    const out = next(s), loops: boolean[] = []
    for (const n of out) {
      const k = digest(JSON.stringify(n.to))
      let j = index.get(k)
      if (j === undefined) { j = index.size; index.set(k, j); todo.push([j, n.to]) }
      // (a step that leads back to its own state reaches nothing new: it is not kept)
      if (i !== j) { from.push(i); to.push(j); if (alone) own.push(alone(n) ? 1 : 0) }
      loops.push(i === j)
    }
    const end = rests(s, out, loops)
    if (end) ends.push(i)
    visit(s, out, end)
  }
  // backwards from the ends: which states can reach one
  const n = index.size, count = new Int32Array(n + 1)
  for (const j of to) count[j + 1]!++
  for (let i = 0; i < n; i++) count[i + 1]! += count[i]!
  const back = new Int32Array(to.length), ownBack = new Uint8Array(to.length), fill = count.slice(0, n)
  for (let e = 0; e < to.length; e++) { const at = fill[to[e]!]!++; back[at] = from[e]!; ownBack[at] = own[e] ?? 0 }
  const can = new Uint8Array(n), stack = [...ends]
  for (const e of ends) can[e] = 1
  while (stack.length) {
    const j = stack.pop()!
    for (let e = count[j]!; e < count[j + 1]!; e++) { const i = back[e]!; if (!can[i]) { can[i] = 1; stack.push(i) } }
  }
  const all = { states: n, ends: ends.length, canEnd: can.reduce((a, b) => a + b, 0) }
  if (!alone) return all
  // the same backwards, over the steps that follow by themselves only
  const canAlone = new Uint8Array(n), todoAlone = [...ends]
  for (const e of ends) canAlone[e] = 1
  while (todoAlone.length) {
    const j = todoAlone.pop()!
    for (let e = count[j]!; e < count[j + 1]!; e++) { const i = back[e]!; if (ownBack[e] && !canAlone[i]) { canAlone[i] = 1; todoAlone.push(i) } }
  }
  // a circle among them: taking away, again and again, every state no such step leads into, leaves some
  const into = new Int32Array(n)
  for (let e = 0; e < to.length; e++) if (own[e]) into[to[e]!]!++
  const outStart = new Int32Array(n + 1)
  for (let e = 0; e < from.length; e++) if (own[e]) outStart[from[e]! + 1]!++
  for (let i = 0; i < n; i++) outStart[i + 1]! += outStart[i]!
  const outTo = new Int32Array(outStart[n]!), at = outStart.slice(0, n)
  for (let e = 0; e < from.length; e++) if (own[e]) outTo[at[from[e]!]!++] = to[e]!
  const free: number[] = []
  for (let i = 0; i < n; i++) if (into[i] === 0) free.push(i)
  let taken = 0
  while (free.length) { const i = free.pop()!; taken++; for (let e = outStart[i]!; e < outStart[i + 1]!; e++) { const j = outTo[e]!; if (--into[j]! === 0) free.push(j) } }
  return { ...all, canEndAlone: canAlone.reduce((a, b) => a + b, 0), circles: taken !== n }
}
