// The setups the walk runs and the traces come from, each small enough to
// walk whole. `message`, `guest` and `propose` walk the whole world of one
// mailbox: every fate of a frame at the mediator, restarts, failed marks,
// one answer per request; `answers` walks two answers per request. The
// setups with two outputs or two mailboxes leave the fates at the mediator
// out (the frames stay in flight) and walk the sender alone: what they are
// there for is which output asks, and for which mailbox.
import type { Setup } from './rule'

const SENDER = { answers: 0, markFails: 0, fates: 0 }
const FULL = { sessions: 1, crashes: 0, writes: 1, markFails: 0 }
export const SETUPS = {
  message: { acts: ['message'], to: { b1: 'M' } },
  answers: { acts: ['message'], to: { b1: 'M' }, limit: { answers: 2, crashes: 0, markFails: 0 } },
  guest: { acts: ['message'], to: { k: 'K' } },
  propose: { acts: ['propose'], to: { b1: 'M' } },
  two: { acts: ['message'], to: { b1: 'M', b2: 'M' }, limit: SENDER },
  nonwaking: { acts: ['receipt', 'profile'], to: { b1: 'M' }, limit: { ...SENDER, writes: 1 } },
  trust: { acts: ['trust', 'reissue'], to: { b1: 'M' }, limit: { ...SENDER, writes: 1 } },
  confirm: { acts: ['confirm'], to: { b1: 'M' }, limit: SENDER },
  accept: { acts: ['accept'], to: { b1: 'M' }, limit: SENDER },
  // Z3 where a second delivery could be held back: one write each, the mediator's verdict, storage and receipts
  twoFull: { acts: ['message'], to: { b1: 'M', b2: 'M' }, limit: FULL },
  acceptFull: { acts: ['accept'], to: { b1: 'M' }, limit: FULL },
  // two waking acts to the same mailbox: one right each
  twoActs: { acts: ['message', 'message'], to: { b1: 'M' }, limit: { ...SENDER, writes: 1, crashes: 0, sessions: 1 } },
} satisfies Record<string, Setup>
export type Name = keyof typeof SETUPS
