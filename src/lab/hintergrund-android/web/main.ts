// The page the app loads into its WebView. The app hands in the task once and writes every note down itself.
import { look, register } from '../wire'

declare const Host: { take(): string, now(): number, note(kind: string, step: string): void, done(): void }

const task = JSON.parse(Host.take()) as { mode: 'account' | 'look', seed: string, mediatorDid: string, base: string, deadlineMs: number }
const seed = Uint8Array.from(atob(task.seed), (c) => c.charCodeAt(0))
const note = (kind: string, step: object) => Host.note(kind, JSON.stringify(step))
void (async () => {
  note('js', { outcome: 'yes' })
  const io = { ...task, fetch: (url: string, init: RequestInit) => fetch(url, init), now: () => Host.now() }
  if (task.mode === 'account') note('account', await register(io, seed))
  else await look(io, seed, note)
})().catch(() => {}).finally(() => Host.done())
