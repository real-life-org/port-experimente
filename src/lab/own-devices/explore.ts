// Visits every state a rule can reach, once. Used by rule.ts (one message)
// and login-rule.ts (one login). A rule gives its first state and, for a
// state, the steps leading out of it and where they lead.

/** Visits every reachable state once, with the steps leading out of it. Returns how many states there are, how
 *  many of them rest (`rests`, told which steps lead back to the state itself; by default: no step is left) and how many can reach a state that rests. Holds no
 *  state after its visit: there are several hundred thousand; a state is known by the digest of its text. */
export function explore<S, E extends { to: S }> (
  first: S, next: (s: S) => E[], digest: (text: string) => string, visit: (state: S, next: E[], rests: boolean) => void,
  rests: (s: S, next: E[], loops: boolean[]) => boolean = (_s, n) => n.length === 0,
): { states: number, ends: number, canEnd: number } {
  const index = new Map<string, number>()
  const from: number[] = [], to: number[] = [], ends: number[] = []
  index.set(digest(JSON.stringify(first)), 0)
  const todo: Array<[number, S]> = [[0, first]]
  while (todo.length) {
    const [i, s] = todo.pop()!
    const out = next(s), loops: boolean[] = []
    for (const n of out) {
      const k = digest(JSON.stringify(n.to))
      let j = index.get(k)
      if (j === undefined) { j = index.size; index.set(k, j); todo.push([j, n.to]) }
      from.push(i); to.push(j); loops.push(i === j)
    }
    const end = rests(s, out, loops)
    if (end) ends.push(i)
    visit(s, out, end)
  }
  // backwards from the ends: which states can reach one
  const n = index.size, count = new Int32Array(n + 1)
  for (const j of to) count[j + 1]!++
  for (let i = 0; i < n; i++) count[i + 1]! += count[i]!
  const back = new Int32Array(to.length), fill = count.slice(0, n)
  for (let e = 0; e < to.length; e++) back[fill[to[e]!]!++] = from[e]!
  const can = new Uint8Array(n), stack = [...ends]
  for (const e of ends) can[e] = 1
  while (stack.length) {
    const j = stack.pop()!
    for (let e = count[j]!; e < count[j + 1]!; e++) { const i = back[e]!; if (!can[i]) { can[i] = 1; stack.push(i) } }
  }
  return { states: n, ends: ends.length, canEnd: can.reduce((a, b) => a + b, 0) }
}
