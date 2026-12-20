import { expect, test } from 'vitest'
import { walk } from '../src/lab/wecken/enumerate'
import type { Mutation } from '../src/lab/wecken/rule'
import { SETUPS, type Name } from '../src/lab/wecken/setups'

// Each mutation breaks the rule at one place; the walk must find it, with the words it says there. The first six are
// the mandatory mutations of the brief; the last three break the order of mark and request, the check at the mark, and
// the mediator of the deposit.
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
]
test.each(cases)('mutation %s on %s turns the walk red', (mutate, name, words) => {
  expect(walk({ ...SETUPS[name], mutate }).problems).toContain(words)
}, 600_000)
