// Traces of the rule in login-rule.ts: runs written by hand, with what the
// devices, the service and its application show after every step. A trace
// is data (traces-login/*.json): another implementation replays the steps
// and compares.
import { run, seen, type Seen } from './login-rule'

export type Trace = { name: string, shows: string, same?: true, steps: Array<{ step: string, after: Seen }> }

const decides = (x: string): string[] => [`S.start:${x}`, `${x}.open`, `${x}.confirm`]
const arrives = (x: string): string[] => [`${x}.send`, `S.receive:${x}`]
const logsIn = (x: string, note = true): string[] => [...decides(x), ...(note ? [`${x}.note`] : []), ...arrives(x), `${x}.redeem`]
const FOLLOWS = ['learn:T>L', 'L.apply:T.login']

export function build (): Trace[] {
  const t = (name: string, shows: string, steps: string[], same = false): Trace => {
    const states = run(steps, same)
    return { name, shows, ...(same ? { same: true as const } : {}), steps: steps.map((step, i) => ({ step, after: seen(states[i + 1]!) })) }
  }
  return [
    t('laptop-follows', 'The person logs in on the phone. The laptop learns the phone\'s entry, takes the identifier over and logs in with it: the service accepted one identifier, the application keeps one account, both browsers are in it.',
      [...logsIn('T'), ...FOLLOWS, ...logsIn('L', false)]),
    t('laptop-first-at-the-service', 'The phone decided and noted, and its answer has not left. The laptop takes the identifier over and is the first the service ever sees with it; the phone\'s answer arrives later. One account.',
      [...decides('T'), 'T.note', ...FOLLOWS, ...logsIn('L', false), ...arrives('T'), 'T.redeem']),
    t('same-second', 'Both devices write an identifier before either learned of the other, in the same second: it is one identifier. One account, and neither device has a finding after both learned.',
      [...decides('T'), ...decides('L'), 'T.note', 'L.note', ...arrives('T'), 'T.redeem', ...arrives('L'), 'L.redeem', 'learn:T>L', 'learn:L>T', 'L.apply:T.login', 'T.apply:L.login'], true),
    t('two-identifiers-one-answer', 'Both devices write an identifier, in different seconds: two identifiers on the devices. Only the phone\'s answer reaches the service: it accepted one, and the application keeps one account.',
      [...decides('T'), ...decides('L'), 'T.note', 'L.note', ...arrives('T'), 'T.redeem']),
    t('two-accounts-both-directions', 'The named rest. Both devices write an identifier and log in: two accounts, each device in its own. After each learned from the other, each keeps its identifier and shows that there is a second one.',
      [...logsIn('T'), ...logsIn('L'), 'learn:T>L', 'learn:L>T', 'L.apply:T.login', 'T.apply:L.login']),
    t('break-and-restart', 'The phone\'s process ends after its decision stands in the store, before the entry and before the answer. The identifier is there and the log does not say so. When the phone runs again it writes the entry from its state; the person starts again, and the phone answers under the identifier it kept.',
      [...decides('T'), 'T.stop', 'T.restart', ...logsIn('T', false), ...FOLLOWS]),
    t('false-head-hint', 'The phone\'s entry names a head of the service that is not the service\'s. The laptop takes the identifier over under the head it verified itself, and logs in at the service.',
      [...decides('T'), 'T.note*', ...arrives('T'), 'T.redeem', ...FOLLOWS, ...logsIn('L', false)]),
    t('accepted-not-redeemed', 'The service accepted the answer; the browser comes back after the code ran out. An identifier accepted, no account and no session.',
      [...decides('T'), 'T.note', ...arrives('T'), 'code.expires', 'T.redeem']),
    t('lost-before-the-laptop-learned', 'The phone logged in and is lost before the laptop learned anything. The human removes it on the laptop (it never synced) and says that there is no other device: the laptop writes a new identifier, and the application keeps a second account.',
      [...logsIn('T'), 'T.gone', 'L.remove', 'L.recover', ...logsIn('L')]),
    t('lost-after-the-laptop-learned', 'The laptop learned the phone\'s entry before the phone was lost. The hint names that entry; the laptop takes the identifier over and is in the phone\'s account, without a recovery.',
      [...logsIn('T'), 'learn:T>L', 'T.gone', 'L.remove', 'L.apply:T.login', ...logsIn('L', false)]),
    t('lost-with-the-answer-on-its-way', 'The phone\'s answer is on its way when the phone is lost, and no entry reached the laptop. The service accepts an identifier that no device left holds.',
      [...decides('T'), 'T.send', 'T.gone', 'S.receive:T', 'L.remove']),
  ]
}
