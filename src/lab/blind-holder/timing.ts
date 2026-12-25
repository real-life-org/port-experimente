// One operator runs the mailboxes and the stores. No value connects them (HOLDER.md, RECOVERY.md). Does time?
// Every person has many mailbox addresses, one per relation, and one store. A message arrives at an address; the
// person's device fetches it and later writes to her store. For every address the operator guesses the store
// that was written to most reliably after a message came. A simulation of times and nothing else.
import { hash } from './holder'

export type When =
  /** the device writes in the minute it fetched */
  | 'at once'
  /** every hour, if there is anything new */
  | 'hourly, if needed'
  /** every hour, whether there is anything new or not, always the same size */
  | 'hourly, always'

const MINUTES = 60
/** numbers between 0 and 1 that are the same in every run */
function numbers (seed: string): () => number {
  let a = parseInt(hash('numbers', seed).slice(0, 8), 16)
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}

export interface World { persons: number; relations: number; days: number; perDay: number; seed: string }
/** The share of addresses the operator puts to the right store. `chance`: what guessing gives. A tie counts as the
 *  part a guess among the tied gives. */
export function linkedByTime (at: When, w: World): { right: number; chance: number } {
  const next = numbers(w.seed)
  const total = w.days * 24 * MINUTES
  const messages = Math.round(w.days * w.perDay)
  // the slot a write falls into: a minute, or an hour
  const slot = (minute: number): number => at === 'at once' ? minute : Math.floor(minute / MINUTES)
  const arrivals: number[][][] = Array.from({ length: w.persons }, () => Array.from({ length: w.relations }, () => Array.from({ length: messages }, () => Math.floor(next() * total))))
  const writes = arrivals.map(own => new Set(own.flat().map(slot)))
  const wrote = (person: number, s: number): boolean => at === 'hourly, always' || writes[person]!.has(s)
  let right = 0
  arrivals.forEach((own, person) => {
    for (const times of own) {
      const score = arrivals.map((_, q) => times.filter(t => wrote(q, slot(t))).length)
      const best = Math.max(...score)
      if (score[person] === best) right += 1 / score.filter(s => s === best).length
    }
  })
  return { right: right / (w.persons * w.relations), chance: 1 / w.persons }
}
