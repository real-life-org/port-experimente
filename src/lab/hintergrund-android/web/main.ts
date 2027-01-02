// The page the app loads into its WebView. The app hands in the task once and writes every note down itself.
import { look, lookWithPickupKey, reason, register, visit } from '../wire'

declare const Host: { take(): string, now(): number, note(kind: string, step: string): void, done(): void }

/** `of`: the account a pickup key asks for; `countAll`: the control that takes the messages of the mediator for mail. */
interface Task { mode: 'account' | 'look' | 'pickup' | 'accounts' | 'visit' | 'collect', seeds: string[], mediatorDid: string, base: string, deadlineMs: number, of?: string, countAll?: boolean }
const task = JSON.parse(Host.take()) as Task
const seeds = task.seeds.map((s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0)))
const note = (kind: string, step: object) => Host.note(kind, JSON.stringify(step))
/** How many accounts are asked at the same time in a visit of the week. */
const AT_ONCE = 4

/** Every account once, in an order drawn anew each time, a few at a time; one that fails keeps none of the others back. */
async function each(work: (seed: Uint8Array, account: number) => Promise<void>): Promise<void> {
  const left = seeds.map((_, i) => i)
  const next = () => left.splice(crypto.getRandomValues(new Uint32Array(1))[0]! % left.length, 1)[0]!
  await Promise.all(Array.from({ length: AT_ONCE }, async () => {
    while (left.length) { const i = next(); try { await work(seeds[i]!, i) } catch (e) { note('failed', { outcome: 'open', account: i, why: reason(e) }) } }
  }))
}

void (async () => {
  note('js', { outcome: 'yes' })
  const io = { ...task, fetch: (url: string, init: RequestInit) => fetch(url, init), now: () => Host.now() }
  if (task.mode === 'account') note('account', await register(io, seeds[0]!))
  else if (task.mode === 'look') await look(io, seeds[0]!, note)
  else if (task.mode === 'pickup') await lookWithPickupKey(io, seeds[0]!, task.of!, task.countAll === true, note)
  else if (task.mode === 'accounts') await each(async (seed, account) => note('made', { account, ...await register(io, seed) }))
  else await each(async (seed, account) => note('visit', { account, ...await visit(io, seed, task.mode === 'collect') }))
})().catch(() => {}).finally(() => Host.done())
