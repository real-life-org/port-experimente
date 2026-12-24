// When which mailbox gets a test message: drawn once, before the week starts, and kept. The gaps between two messages
// are exponential, so that no visit can fall into step with them.
export interface Planned { n: number, at: number, account: number }
const MOST = 5_000, LONGEST_H = 24 * 60

export function planOf(o: { from: number, hours: number, meanMin: number, accounts: number, random: () => number }): Planned[] {
  if (!(Number.isSafeInteger(o.accounts) && o.accounts >= 1 && o.accounts <= 300)) throw new Error('between 1 and 300 accounts')
  if (!(o.hours > 0 && o.hours <= LONGEST_H)) throw new Error(`more than 0 and at most ${LONGEST_H} hours`)
  if (!(o.meanMin > 0 && o.meanMin <= LONGEST_H * 60 && o.hours * 60 / o.meanMin <= MOST)) throw new Error(`a mean gap that gives at most ${MOST} messages`)
  const out: Planned[] = [], until = o.from + o.hours * 3_600_000
  for (let at = o.from; ;) {
    at += Math.max(1, Math.round(-Math.log(1 - o.random()) * o.meanMin * 60_000))   // never the same moment twice
    if (at >= until) return out
    out.push({ n: out.length, at, account: Math.floor(o.random() * o.accounts) })
  }
}
