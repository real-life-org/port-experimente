import { expect, test } from 'vitest'
import { walk } from '../src/lab/wecken/enumerate'
import type { Mutation } from '../src/lab/wecken/rule'
import { SETUPS, type Name } from '../src/lab/wecken/setups'

// Each mutation breaks the rule at one place; the walk must find it, with the words it says there. The first six are
// the mandatory mutations of the brief; the others come from the reviews (Astra 24, #229): the order of mark and
// request, the check at the mark, the mediator of the deposit, a closed session, a queue id that did not spend the right,
// a delivery held back after a refusal, a resend that makes no job, a job that never finishes.
const cases: [Mutation, Name, string][] = [
  ['never', 'message', 'a first write in a lasting session has 0 requests'],
  ['twice', 'message', 'two requests for one act and mailbox (N2)'],
  ['wrongQid', 'message', 'a request names no frame that was written'],
  ['swapTargets', 'two', 'a request names another mailbox than the one its frame went to'],
  ['newSession', 'message', 'a request goes over another session than its frame'],
  ['waitAnswer', 'message', 'the wake path holds delivery back: write'],
  ['askBeforeMark', 'message', 'a request is sent before its right is marked spent (S2)'],
  ['markInDeadSession', 'message', 'a first write in a lasting session has 0 requests'],
  ['homeMediator', 'guest', 'a request goes to another mediator than the one of the deposit'],
  ['askWhenDown', 'message', 'a request goes over another session than its frame'],
  ['staleQid', 'message', 'a request names another queue id than the one that spent its right (S2)'],
  ['heldAfterRefusal', 'twoFull', 'the wake path holds delivery back: write'],
  ['heldAfterRefusal', 'acceptFull', 'the wake path holds delivery back: write'],
  ['missing', 'message', 'a first write in a lasting session has 0 requests'],
  ['noJobAfterFailedMark', 'message', 'a first write in a lasting session has 0 requests'],
  ['askLate', 'propose', 'a contact request asks after its deadline (D1)'],
  ['askLate', 'accept', 'a contact request asks after its deadline (D1)'],
  ['stall', 'two', 'the wake work does not finish without the world'],
]
test.each(cases)('mutation %s on %s turns the walk red', (mutate, name, words) => {
  expect(walk({ ...SETUPS[name], mutate }).problems).toContain(words)
}, 600_000)
