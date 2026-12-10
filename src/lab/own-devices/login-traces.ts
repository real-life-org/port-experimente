// Traces of the rule in login-rule.ts: runs written by hand, with what came
// of every step and what the devices, the service and its application show
// after it. A trace is data (traces-login/*.json): another implementation
// replays the steps and compares. A `time` is 61 seconds in all of them.
import { run, seen, type Seen } from './login-rule'

export type Trace = { name: string, shows: string, same?: true, steps: Array<{ step: string, outcome: string, after: Seen }> }

const decides = (x: string, a = 'a1'): string[] => [`S.start:${x}.${a}`, `${x}.open:${a}`, `${x}.confirm:${a}`]
const arrives = (x: string, a = 'a1'): string[] => [`${x}.send:${a}`, `S.receive:${x}.${a}`, `${x}.back:${a}`]
const logsIn = (x: string, note = true, a = 'a1'): string[] => [...decides(x, a), ...(note ? [`${x}.note`] : []), ...arrives(x, a), `${x}.redeem:${a}`]
const FOLLOWS = ['learn:T>L', 'L.apply:T.login']
/** an attempt is closed after five `time` */
const CLOSED = ['time', 'time', 'time', 'time', 'time']

export function build (): Trace[] {
  const t = (name: string, shows: string, steps: string[], same = false): Trace => {
    const states = run(steps, same)
    return { name, shows, ...(same ? { same: true as const } : {}), steps: steps.map((step, i) => ({ step, outcome: states[i + 1]!.outcome, after: seen(states[i + 1]!.state) })) }
  }
  return [
    t('laptop-follows', 'The person logs in on the phone. The laptop learns the phone\'s entry, takes the identifier over and logs in with it: the service accepted one identifier, the application keeps one account, both browsers are in it.',
      [...logsIn('T'), ...FOLLOWS, ...logsIn('L', false)]),
    t('laptop-first-at-the-service', 'The phone decided and noted, and its answer has not left. The laptop takes the identifier over and is the first the service ever sees with it; the phone\'s answer arrives later. One account.',
      [...decides('T'), 'T.note', ...FOLLOWS, ...logsIn('L', false), ...arrives('T'), 'T.redeem:a1']),
    t('same-second', 'Both devices write an identifier before either learned of the other, in the same second: it is one identifier. One account, and neither device has a finding after both learned.',
      [...decides('T'), ...decides('L'), 'T.note', 'L.note', ...arrives('T'), 'T.redeem:a1', ...arrives('L'), 'L.redeem:a1', 'learn:T>L', 'learn:L>T', 'L.apply:T.login', 'T.apply:L.login'], true),
    t('two-identifiers-one-answer', 'Both devices write an identifier, in different seconds: two identifiers on the devices. Only the phone\'s answer reaches the service: it accepted one, and the application keeps one account.',
      [...decides('T'), ...decides('L'), 'T.note', 'L.note', ...arrives('T'), 'T.redeem:a1']),
    t('two-accounts-both-directions', 'The named rest. Both devices write an identifier and log in: two accounts, each device in its own. After each learned from the other, each keeps its identifier and shows that there is a second one.',
      [...logsIn('T'), ...logsIn('L'), 'learn:T>L', 'learn:L>T', 'L.apply:T.login', 'T.apply:L.login']),
    t('break-and-restart', 'The phone\'s process ends after its decision stands in the store, before the entry and before the answer. The identifier is there and the log does not say so. The phone runs again and writes the entry from its state; the person starts again, and the phone answers under the identifier it kept.',
      [...decides('T'), 'T.stop', 'T.restart', 'T.note', ...logsIn('T', false, 'a2'), ...FOLLOWS]),
    t('break-twice', 'The phone\'s process ends after the decision, runs again, and ends once more before the entry is written. After the second restart the entry is written, once, and the laptop takes the identifier over.',
      [...decides('T'), 'T.stop', 'T.restart', 'T.stop', 'T.restart', 'T.note', ...FOLLOWS]),
    t('false-head-hint', 'The phone\'s entry names a head of the service that is not the service\'s. The laptop takes the identifier over under the head it verified itself, and logs in at the service.',
      [...decides('T'), 'T.note*', ...arrives('T'), 'T.redeem:a1', ...FOLLOWS, ...logsIn('L', false)]),
    t('accepted-not-redeemed', 'The service accepted the answer; the browser comes back after the code ran out. An identifier accepted, no account and no session.',
      [...decides('T'), 'T.note', ...arrives('T'), 'time', 'T.redeem:a1']),
    t('two-attempts-at-once', 'The browser on the phone starts a second attempt while the first is under way. The answer for the first arrives after the second began; its code gives the session. The second is accepted too, and its code runs out: the session of the first stays.',
      [...decides('T'), 'T.note', 'T.send:a1', 'S.start:T.a2', 'S.receive:T.a1', 'T.open:a2', 'T.back:a1', 'T.redeem:a1', 'T.confirm:a2', ...arrives('T', 'a2'), 'time', 'T.redeem:a2']),
    t('opened-too-late', 'A link opened after the service closed the attempt shows no request. A request shown and confirmed after that time is not decided: nothing is written.',
      ['S.start:T.a1', ...CLOSED, 'T.open:a1', 'S.start:T.a2', 'T.open:a2', ...CLOSED, 'T.confirm:a2']),
    t('decided-not-sent', 'The decision stands in the store, and the answer does not leave before the request ran out: it is never sent. The phone holds an identifier the service has never seen.',
      [...decides('T'), ...CLOSED, 'T.send:a1', 'T.note']),
    t('answer-after-the-attempt-closed', 'The answer is on its way when the service closes the attempt: the service refuses it, and the browser gets no way back. The phone holds an identifier, the service accepted none.',
      [...decides('T'), 'T.note', 'T.send:a1', ...CLOSED, 'S.receive:T.a1', 'T.back:a1']),
    t('lost-before-the-laptop-learned', 'The phone logged in and is lost before the laptop learned anything. The human removes it on the laptop (it never synced). A first login there waits for the human\'s word; after it the laptop writes a new identifier, and the application keeps a second account.',
      [...logsIn('T'), 'T.gone', 'L.remove', 'S.start:L.a1', 'L.open:a1', 'L.confirm:a1', 'L.recover', 'L.confirm:a1', 'L.note', ...arrives('L'), 'L.redeem:a1']),
    t('lost-after-the-laptop-learned', 'The laptop learned the phone\'s entry before the phone was lost. The hint names that entry; the laptop takes the identifier over and is in the phone\'s account, without a recovery.',
      [...logsIn('T'), 'learn:T>L', 'T.gone', 'L.remove', 'L.apply:T.login', ...logsIn('L', false)]),
    t('lost-with-the-answer-on-its-way', 'The phone\'s answer is on its way when the phone is lost, and no entry reached the laptop. The service accepts an identifier that no device left holds.',
      [...decides('T'), 'T.send:a1', 'T.gone', 'S.receive:T.a1', 'L.remove']),
    t('removed-while-it-runs', 'The human removes the phone on the laptop while the phone still runs. A first login on the laptop waits for a word. The phone logs in, the laptop learns its entry and takes the identifier over, and the request that waited is confirmed under it: one account, and no word was said.',
      ['L.remove', 'S.start:L.a1', 'L.open:a1', 'L.confirm:a1', ...logsIn('T'), ...FOLLOWS, 'L.confirm:a1', ...arrives('L'), 'L.redeem:a1']),
  ]
}
