// Traces of the rule in pair-rule.ts: runs written by hand, with what came
// of every step, what crossed a border at it and what is seen after it. A
// trace is data (traces-pair/*.json): another implementation replays the
// steps and compares. A `time` is 61 seconds in all of them.
import { run, seen, type Seen } from './pair-rule'

/** `calls`: what crossed a border at the step (`crosses` of pair-rule.ts) */
export type Trace = { name: string, shows: string, steps: Array<{ step: string, outcome: string, calls: string[], after: Seen }> }

/** the phone's part up to the release, for the code c */
const releases = (c = 'c1', P = 'T'): string[] => [`${P}.scan:${c}`, `L.hear:${P}.${c}`, `${P}.bound:${c}`, `${P}.release:${c}`]
const handsOver = (c = 'c1', P = 'T'): string[] => [`${P}.admit:${c}`, `${P}.pack:${c}`, `${P}.send:${c}`, `L.take:${P}.${c}`]
/** from the code to the running device */
const PAIRS = ['L.show', ...releases(), ...handsOver(), 'L.confirm', 'T.learn', 'L.start']
const LOCKED = ['L.locked:show', 'L.locked:scan', 'L.locked:trust', 'L.locked:foundGroup', 'L.locked:setProfile']

export function build (): Trace[] {
  const t = (name: string, shows: string, steps: string[]): Trace => {
    let states: ReturnType<typeof run>
    try { states = run(steps) } catch (e) { (e as Error).message = `${name}: ${(e as Error).message}`; throw e }
    return { name, shows, steps: steps.map((step, i) => ({ step, outcome: states[i + 1]!.outcome, calls: states[i + 1]!.calls, after: seen(states[i + 1]!.state) })) }
  }
  return [
    t('paired-answers-and-logs-in', 'The phone took a message, read it and logged in at a service. The laptop is paired: it shows the same conversation and read mark, takes the next message, answers the friend, and logs in under the identifier the phone holds. One account; the phone learns what the laptop did.',
      ['B.issue:m1', 'T.accept:m1', 'T.take', 'T.read', 'T.login', ...PAIRS, 'L.wake', 'B.issue:m2', 'L.accept:m2', 'L.take', 'L.answer', 'L.login', 'L.read', 'learn:L>T', 'T.apply', 'T.apply', 'T.apply', 'T.apply']),
    t('nothing-before-the-yes', 'Until the human said yes on the new device it is no device of the identity: woken, it gives nothing and picks nothing up, before the code, bound, with the package taken, after its process ended and ran again, and after the human said no. Only a confirmed package starts it.',
      ['B.issue:m1', 'T.accept:m1', 'L.wake', 'L.accept:m1', 'L.start', 'L.show', ...releases(), 'L.wake', ...handsOver(), 'L.wake', 'L.accept:m1', 'L.start', 'L.stop', 'L.restart', 'L.wake', 'L.start', 'time', 'time', 'time', 'L.wake', 'L.start', 'L.decline', 'L.wake', 'L.start',
        'L.show', ...releases('c2'), ...handsOver('c2'), 'L.confirm', 'L.start', 'L.wake', 'L.accept:m1']),
    t('following-device', 'The phone gave trust, and a question of the friend waits on it. The laptop, paired, holds back what its copy of the state would send by itself, and what a following device does not do is closed on it: nothing is written and nothing leaves. The phone sends its own. Nothing tells the laptop that the phone\'s was taken: its holder offers its own again whenever the next attempt is due (after 30 seconds, then after twice as long each time, at most six hours), and it is held back each time, until seven days after the first. The phone, whose document the friend took, offers nothing more when that time comes.',
      ['T.trust', 'B.invite', ...PAIRS, 'L.wake', ...LOCKED, 'L.locked:decide', 'T.wake', 'L.wake', 'T.wake', 'time:29', 'L.wake', 'time:1', 'L.wake', 'T.wake', 'time:59', 'L.wake', 'time:1', 'L.wake', 'time:604709', 'L.wake', 'time:1', 'L.wake', 'T.wake']),
    t('stranger-first', 'Another person\'s phone reads the code too, and its first word arrives first: the new device is bound to it. The person\'s phone gets an answer for another key, shows no value, and releases and packs nothing. The stranger\'s package is taken; the new device asks as whom; the human says no, and nothing of it stays. A new code, and the person\'s phone pairs.',
      ['L.show', 'E.scan:c1', 'T.scan:c1', 'L.hear:E.c1', 'L.hear:T.c1', 'T.bound:c1', 'T.release:c1', 'T.admit:c1', 'T.pack:c1', 'T.send:c1', 'E.bound:c1', 'E.release:c1', ...handsOver('c1', 'E'), 'L.wake', 'L.start', 'T.learn', 'L.decline', 'L.start',
        'L.show', ...releases('c2'), ...handsOver('c2'), 'L.confirm', 'E.learn', 'T.learn', 'L.start']),
    t('stranger-second', 'The person\'s phone is heard first. Another phone that read the same code gets an answer for the person\'s key and goes no further; had it sealed a package all the same, the new device could not read it.',
      ['L.show', 'T.scan:c1', 'E.scan:c1', 'L.hear:T.c1', 'L.hear:E.c1', 'E.bound:c1', 'E.release:c1', 'E.admit:c1', 'E.pack:c1', 'E.send:c1', 'T.bound:c1', 'T.release:c1', ...handsOver(), 'L.confirm', 'E.learn', 'T.learn', 'L.start']),
    t('the-code-runs-out', 'A code holds for two minutes by the clock of the device that shows it. A phone whose clock is behind still reads it after that, and gets no answer: the new device takes no first word for a code that is over. A phone sends a package for the first time only before the end by its own clock (here it tries after both ends); the new device takes a package only before the end by its own.',
      ['L.show', 'time', 'time', 'T.scan:c1', 'L.hear:T.c1', 'time', 'E.scan:c1', 'L.show', ...releases('c2'), 'T.admit:c2', 'T.pack:c2', 'time', 'time', 'time', 'T.send:c2',
        'L.show', ...releases('c3'), 'T.admit:c3', 'T.pack:c3', 'T.send:c3', 'time', 'time', 'L.take:T.c3', 'T.send:c3', 'L.take:T.c3', 'L.confirm', 'L.start']),
    t('on-the-end', 'Each device decides by its own clock, to the second, and nothing but time moves it: messages arrive in between. The new device answers a first word 119 seconds after it showed the code and none at 120. The phone, thirteen seconds behind, releases at 132, and at 133 it does not send; another code shows the same for the scan.',
      ['L.show', 'B.issue:m1', 'T.accept:m1', 'B.issue:m2', 'T.accept:m2', 'time:119', 'B.issue:m3', 'T.scan:c1', 'E.scan:c1', 'L.hear:T.c1', 'time:1', 'B.issue:m4', 'T.accept:m3', 'L.hear:E.c1', 'T.bound:c1', 'time:12', 'B.issue:m5', 'B.issue:m6', 'T.release:c1', 'T.admit:c1', 'T.pack:c1', 'time:1', 'T.send:c1',
        'L.show', 'time:132', 'B.issue:m7', 'B.issue:m8', 'T.scan:c2', 'time:1', 'E.scan:c2']),
    t('acknowledged-again', 'A holder keeps an acknowledgement as not sent and offers it again when it is woken and the next attempt is due by its own clock: not at 29 seconds after the taking, at 30; then not at 89, at 90. A message taken by a process that ended before it gave the acknowledgement to the carrier is acknowledged that way, and only then does the friend have it as delivered.',
      ['B.issue:m1', 'T.accept:m1', 'T.wake', 'time:29', 'T.wake', 'time:1', 'T.wake', 'time:59', 'T.wake', 'time:1', 'T.wake', 'B.issue:m2', 'T.accept!:m2', 'T.restart', 'T.wake', 'time:29', 'T.wake', 'time:1', 'T.wake']),
    t('the-copy-acknowledges-again', 'The state the laptop is handed carries the phone\'s attempts. The laptop, whose clock is thirteen seconds ahead, offers the acknowledgement of a message the phone took again thirteen seconds before the phone does; the friend gets it from both.',
      ['B.issue:m1', 'T.accept:m1', ...PAIRS, 'L.wake', 'T.wake', 'time:16', 'L.wake', 'time:1', 'L.wake', 'T.wake', 'time:13', 'T.wake', 'L.wake']),
    t('twice-and-again', 'Every step of the hand-over taken twice: one attempt, one package, one device. A second code is not shown while the human is asked, nor after the yes.',
      ['L.show', 'T.scan:c1', 'T.scan:c1', 'L.hear:T.c1', 'L.hear:T.c1', 'T.bound:c1', 'T.bound:c1', 'T.release:c1', 'T.release:c1', 'T.admit:c1', 'T.admit:c1', 'T.pack:c1', 'B.issue:m1', 'T.accept:m1', 'T.pack:c1', 'T.send:c1', 'T.send:c1',
        'L.take:T.c1', 'L.take:T.c1', 'L.show', 'L.confirm', 'L.confirm', 'L.take:T.c1', 'L.show', 'T.learn', 'T.learn', 'L.start', 'L.start', 'L.decline']),
    t('ends-and-restarts', 'The process of either device ends and runs again at several places of the hand-over, each once, and after the device runs. Nothing is lost and nothing is done twice.',
      ['B.issue:m1', 'T.accept:m1', 'T.take', 'L.show', 'L.stop', 'L.restart', 'T.scan:c1', 'T.stop', 'T.restart', 'L.hear:T.c1', 'L.stop', 'L.restart', 'T.bound:c1', 'T.stop', 'T.restart', 'T.release:c1', 'T.stop', 'T.restart', 'T.admit:c1', 'T.stop', 'T.restart',
        'T.pack:c1', 'T.stop', 'T.restart', 'T.send:c1', 'T.stop', 'T.restart', 'L.take:T.c1', 'L.stop', 'L.restart', 'L.confirm', 'L.stop', 'L.restart', 'T.learn', 'L.start', 'L.stop', 'L.restart', 'L.wake', 'L.read', 'L.answer', 'learn:L>T', 'T.apply']),
    t('after-the-package', 'What the phone does after it packed reaches the laptop by the log: a message the phone took, took over and read. The laptop learns the entries and applies them, and shows what the phone shows.',
      ['L.show', ...releases(), 'T.admit:c1', 'T.pack:c1', 'B.issue:m1', 'T.accept:m1', 'T.take', 'T.read', 'T.send:c1', 'L.take:T.c1', 'L.confirm', 'L.start', 'learn:T>L', 'L.apply', 'L.apply', 'L.apply', 'L.apply']),
    t('after-the-package-no-entry', 'The expected finding. After it packed, the phone\'s library takes a message and the process ends before the entry is written. The phone takes it over and the human reads it. The laptop learns `taken` and `read` and has no message for them: it shows nothing where the phone shows a line, until it picks the message up itself.',
      ['L.show', ...releases(), 'T.admit:c1', 'T.pack:c1', 'B.issue:m1', 'T.accept!:m1', 'T.restart', 'T.take', 'T.read', 'T.send:c1', 'L.take:T.c1', 'L.confirm', 'L.start', 'learn:T>L', 'L.apply', 'L.apply', 'L.apply', 'L.accept:m1']),
    t('start-interrupted', 'The new device\'s process ends in the middle of its start: the holder\'s store is written, the device has not begun. Nothing of it is a device meanwhile. The process that runs again takes the start up before anything else, and does not write the store a second time: what the device took since stays.',
      ['L.show', ...releases(), ...handsOver(), 'L.confirm', 'B.issue:m1', 'L.start!', 'T.accept:m1', 'L.restart', 'L.accept:m1', 'L.stop', 'L.restart', 'L.start', 'L.take', 'L.wake']),
    t('login-noted-after-the-package', 'The phone logged in and its process ended before the entry; then it packed. The laptop holds the identifier with the state and no entry for it: at its own login it writes one. The phone writes its own later. Two entries for one identifier, one account; each device finds the other\'s the same.',
      ['T.login!', 'T.restart', ...PAIRS, 'L.login', 'T.note', 'L.note', 'learn:T>L', 'learn:L>T', 'L.apply', 'T.apply']),
    t('ends-at-a-write', 'A process that ends right after it wrote an entry, before it applied it: the entry `taken` on the phone, `read` on the phone, and both on the laptop once it is paired. The process that runs again applies the entry, once: one line, one mark, and nothing left open. The other device learns the entries and shows the same.',
      ['B.issue:m1', 'T.accept:m1', 'T.take!', 'T.restart', 'T.apply', 'T.apply', 'T.read!', 'T.restart', 'T.apply', 'T.apply', ...PAIRS, 'B.issue:m2', 'L.accept:m2', 'L.take!', 'L.restart', 'L.apply', 'L.apply', 'L.read!', 'L.restart', 'L.apply', 'L.apply', 'learn:L>T', 'T.apply', 'T.apply', 'T.apply', 'T.apply']),
    t('first-login-on-both', 'The named rest of the logins, at pairing: the laptop was paired before the phone ever logged in at the service. Each logs in for the first time and writes an identifier: two accounts. After each learned from the other, each keeps its own.',
      [...PAIRS, 'T.login', 'L.login', 'learn:T>L', 'learn:L>T', 'L.apply', 'T.apply']),
  ]
}
