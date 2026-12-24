// When which mailbox gets a test message: drawn once, before the week starts, and kept. The gaps between two messages
// are exponential, so that no visit can fall into step with them.
export interface Planned { n: number, at: number, account: number }

export function planOf(o: { from: number, hours: number, meanMin: number, accounts: number, random: () => number }): Planned[] {
  if (!(o.hours > 0 && o.meanMin > 0 && Number.isSafeInteger(o.accounts) && o.accounts > 0)) throw new Error('hours, a mean gap and accounts are needed')
  const out: Planned[] = [], until = o.from + o.hours * 3_600_000
  for (let at = o.from; ;) {
    at += Math.round(-Math.log(1 - o.random()) * o.meanMin * 60_000)
    if (at >= until) return out
    out.push({ n: out.length, at, account: Math.floor(o.random() * o.accounts) })
  }
}
