// Traces of the rule in rule.ts: runs written by hand, with what the
// person, the friend and the carrier show after every step. A trace is data
// (traces/*.json): another implementation replays the steps and compares.
import { enabled, run, seen, start, apply, type Seen } from './rule'

export type Trace = { name: string, shows: string, both?: true, steps: Array<{ step: string, after: Seen }> }

const ARRIVES = ['B.issue', 'carrier.store', 'T.accept']
const PHONE_TAKES = [...ARRIVES, 'T.release', 'T.ack', 'T.confirm', 'T.take.note', 'T.take:T.taken']
const LAPTOP_FOLLOWS = ['learn:T>L', 'L.apply:T.received', 'L.take:T.taken']
const AFTER = ['L.remove', 'L.issue', 'B.accept']

export function build (): Trace[] {
  const t = (name: string, shows: string, steps: string[], both = false): Trace => {
    const states = run(steps, both)
    return { name, shows, ...(both ? { both: true as const } : {}), steps: steps.map((step, i) => ({ step, after: seen(states[i + 1]!) })) }
  }
  return [
    t('phone-takes-laptop-follows', 'The phone gets the message and takes it over while the conversation is closed. The laptop learns the phone\'s entries later and applies them one by one: it holds the envelope before its library took it, then shows one line, unread.',
      [...PHONE_TAKES, ...LAPTOP_FOLLOWS]),
    t('read-on-the-phone', 'The human reads on the phone. The laptop applies the phone\'s entries and shows the same line, read.',
      [...ARRIVES, 'T.ack', 'T.confirm', 'T.take.note', 'T.take:T.taken', 'T.read.note', 'T.apply:T.read', ...LAPTOP_FOLLOWS, 'L.apply:T.read']),
    t('confirm-before-release', 'The two acknowledgements are apart: the friend takes the delivery acknowledgement while the carrier still holds its copy.',
      [...ARRIVES, 'T.ack', 'T.confirm', 'T.release']),
    t('release-before-confirm', 'The other order: the carrier deleted its copy, and the friend does not show the message as delivered yet.',
      [...ARRIVES, 'T.release', 'T.ack', 'T.confirm']),
    t('break-after-the-line', 'Break b on the laptop: taking over breaks off after the conversation line. One line, the inbox still filled, the entry open; the next step ends with the same line, an empty inbox, the entry done.',
      [...PHONE_TAKES, 'learn:T>L', 'L.apply:T.received', 'L.line!:T.taken', 'L.clear:T.taken']),
    t('break-before-the-entry', 'Break a on the phone: its library took the message, the entry is missing. The carrier still holds its copy; the phone takes it again, the library answers that it knows it, and the entry is written.',
      ['B.issue', 'carrier.store', 'T.accept!', 'T.accept', 'T.release', 'T.ack', 'T.confirm']),
    t('the-hint-names-a-time-too-late', 'The counter-case of the hint. The phone\'s accept broke off before its entry and nothing brought the envelope again. The phone takes the message over, the laptop learns that entry, the phone is lost. The laptop names the phone\'s newest entry it holds, written after the phone took the message, and the message is missing. Taking a message and writing its entry have to be one write.',
      ['B.issue', 'carrier.store', 'T.accept!', 'T.release', 'T.ack', 'T.confirm', 'T.take.note', 'T.take:T.taken', 'learn:T>L', 'L.apply:T.taken', 'T.gone', ...AFTER]),
    t('lost-after-the-release', 'The phone took the message, released the carrier\'s copy, the friend holds its acknowledgement, and the phone is lost before the laptop learned anything. The message is missing on the laptop for good; the friend shows it as delivered. The laptop says it never synced, and answers.',
      [...ARRIVES, 'T.release', 'T.ack', 'T.confirm', 'T.gone', ...AFTER]),
    t('lost-while-the-carrier-holds-a-copy', 'The phone took the message and is lost before it released the copy. The laptop takes the copy itself.',
      [...ARRIVES, 'T.gone', 'L.accept', 'L.release', 'L.confirm', 'L.take.note', 'L.take:L.taken', ...AFTER]),
    t('lost-and-the-friend-offers-again', 'The phone took the message and released the copy; no acknowledgement reached the friend. The phone is lost. The friend offers the message once more, and the laptop takes it.',
      [...ARRIVES, 'T.release', 'T.gone', 'B.reissue', 'carrier.store', 'L.accept', 'L.release', 'L.confirm', 'L.take.note', 'L.take:L.taken', ...AFTER]),
    t('lost-the-acknowledgement-arrives-first', 'The phone\'s acknowledgement is on its way when the phone is lost, and the carrier\'s copy is deleted. The acknowledgement reaches the friend before the friend offers again: the friend offers nothing more, and the message is missing on the laptop.',
      [...ARRIVES, 'T.ack', 'T.release', 'T.gone', 'T.confirm', ...AFTER]),
    t('lost-the-friend-offers-first', 'The same moment of loss, the other order: the friend offers again before the acknowledgement arrives, and the laptop takes that copy.',
      [...ARRIVES, 'T.ack', 'T.release', 'T.gone', 'B.reissue', 'carrier.store', 'T.confirm', 'L.accept', 'L.release', 'L.confirm', 'L.take.note', 'L.take:L.taken', ...AFTER]),
    t('laptop-ahead', 'The phone took the message and did nothing more. The laptop learns the phone\'s entry, applies it and takes the message over by itself: the laptop shows a line, the phone none yet.',
      [...ARRIVES, 'learn:T>L', 'L.apply:T.received', 'L.take.note', 'L.take:L.taken']),
    t('lost-after-two-offers', 'The friend offered twice, the phone took and released both copies and is lost before any acknowledgement reached the friend. Nothing can bring the message to the laptop, although the friend does not show it as delivered.',
      [...ARRIVES, 'T.release', 'B.reissue', 'carrier.store', 'T.accept', 'T.release', 'T.gone', ...AFTER]),
    t('both-directions', 'Both devices take the copy before either released it, each takes the message over, and each learns from the other: one line on both, nothing open.',
      ['B.issue', 'carrier.store', 'T.accept', 'L.accept', 'T.release', 'T.ack', 'T.confirm', 'L.confirm', 'T.take.note', 'L.take.note', 'T.take:T.taken', 'L.take:L.taken', 'learn:T>L', 'learn:L>T', 'L.apply:T.received', 'L.apply:T.taken', 'T.apply:L.received', 'T.apply:L.taken'], true),
  ]
}

/** A run chosen step by step by `pick` (a number in [0, 1)) until no step is left. */
export function walk (pick: () => number): string[] {
  const steps: string[] = []
  let s = start()
  for (;;) {
    const next = enabled(s)
    if (!next.length) return steps
    const step = next[Math.floor(pick() * next.length)]!
    steps.push(step); s = apply(s, step)
  }
}
