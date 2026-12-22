// Every mutation of the rule is a faulty player. Each is walked in its setup (tests/wecken-mutations.test.ts) and must
// fail at least one exported trace (tests/wecken-traces.test.ts); traces.ts exports, for a mutant no named trace
// catches, the shortest schedule on which it differs from the rule. The first six are the brief's; the others come from
// the reviews (#229, Astra 24 to 26).
import type { MutationB1, MutationB2 } from './register'
import type { NameB, NameB2 } from './register-setups'
import type { Mutation } from './rule'
import type { Name } from './setups'

/** `walk`: what the walk over every state reports for it, where it sees it at all */
export const MUTANTS: Record<Mutation, { setup: Name, fault: string, walk?: string }> = {
  never: { setup: 'message', fault: 'never sends the request' , walk: 'a first write in a lasting session has 0 requests' },
  twice: { setup: 'message', fault: 'the mark does not look whether the right is spent' , walk: 'two requests for one act and mailbox (N2)' },
  wrongQid: { setup: 'message', fault: 'names the queue id of a fresh packing' , walk: 'a request names no frame that was written' },
  swapTargets: { setup: 'two', fault: 'names the other mailbox' , walk: 'a request names another mailbox than the one its frame went to' },
  newSession: { setup: 'message', fault: 'sends over a new session to the same mediator' , walk: 'a request goes over another session than its frame' },
  waitAnswer: { setup: 'message', fault: 'holds writes back until the request is answered' , walk: 'the wake path holds delivery back: write' },
  askBeforeMark: { setup: 'message', fault: 'marks after the request' , walk: 'a request is sent before its right is marked spent (S2)' },
  markInDeadSession: { setup: 'message', fault: 'marks without the session check' , walk: 'a right is spent outside the open session of its frame (S3)' },
  markWhenDown: { setup: 'message', fault: 'marks in a session that ended (generation checked, not that it is open)' , walk: 'a right is spent outside the open session of its frame (S3)' },
  markLate: { setup: 'accept', fault: 'marks after the deadline' , walk: 'a right is spent after its deadline (D1)' },
  homeMediator: { setup: 'guest', fault: 'sends to the home mediator' , walk: 'a request goes to another mediator than the one of the deposit' },
  askWhenDown: { setup: 'message', fault: 'sends over a session that ended (generation checked, not that it is open)' , walk: 'a request goes over another session than its frame' },
  staleQid: { setup: 'message', fault: 'names an earlier frame of the same output' , walk: 'a request names another queue id than the one that spent its right (S2)' },
  missing: { setup: 'message', fault: 'a resend makes no job' , walk: 'a first write in a lasting session has 0 requests' },
  noJobAfterFailedMark: { setup: 'message', fault: 'no job once a mark failed' , walk: 'a first write in a lasting session has 0 requests' },
  stall: { setup: 'two', fault: 'a second job is never asked' , walk: 'the wake work does not finish without the world' },
  askLate: { setup: 'propose', fault: 'sends after the deadline' , walk: 'a contact request asks after its deadline (D1)' },
  acceptIssue: { setup: 'accept', fault: 'the issue, not the acceptance, carries the right' , walk: 'a request names a frame that does not carry its act' },
  answerStatus: { setup: 'message', fault: 'an answer marks the delivery done' , walk: 'the wake path changes delivery: answer' },
  trustRestart: { setup: 'trust', fault: 'a restart drops the open trust duty'  },
  knownThread: { setup: 'confirm', fault: 'no counter document when the thread was known at the confirmation'  },
  knownCounter: { setup: 'confirm', fault: 'the counter document carries no right' , walk: 'a first write in a lasting session has 0 requests' },
  lostTrust: { setup: 'trust', fault: 'no job for a trust mapping after a restart' , walk: 'a first write in a lasting session has 0 requests' },
  heldAfterRefusal: { setup: 'twoFull', fault: 'no write after a refused request' , walk: 'the wake path holds delivery back: write' },
  waitSibling: { setup: 'twoFull', fault: 'the next document of the same act waits for the answer' , walk: 'the wake path holds delivery back: write' },
  waitAfterRefusal: { setup: 'message', fault: 'no resend after a refusal' , walk: 'the wake path holds delivery back: write' },
  waitOther: { setup: 'twoFull', fault: 'a write waits for the answer for another mailbox' , walk: 'the wake path holds delivery back: write' },
  waitNew: { setup: 'twoFull', fault: 'a first write waits for any answer' , walk: 'the wake path holds delivery back: write' },
  waitBatch: { setup: 'acceptFull', fault: 'the second document of a batch waits for the answer' , walk: 'the wake path holds delivery back: write' },
  waitIssue: { setup: 'acceptFull', fault: 'the issue waits for the answer to the acceptance', walk: 'the wake path holds delivery back: write' },
  wakeReissue: { setup: 'trust', fault: 'a technical re-issue gets a right of its own', walk: 'a request for an act that does not wake' },
  knownCounterOnly: { setup: 'confirm', fault: 'when the thread was known, the counter document carries no right', walk: 'a first write in a lasting session has 0 requests' },
  lostDutyRight: { setup: 'trust', fault: 'a restart before the mapping keeps the duty but loses the right', walk: 'a first write in a lasting session has 0 requests' },
  cachedMark: { setup: 'accept', fault: 'the mark takes the deadline as it stood at the write', walk: 'a right is spent after its deadline (D1)' },
  mailboxOnly: { setup: 'twoActs', fault: 'the first message spends the right of the next one to the same mailbox', walk: 'a first write in a lasting session has 0 requests' },
  noRetryAfterRefusal: { setup: 'message', fault: 'no resend to a mailbox whose request was refused' , walk: 'the wake path holds delivery back: write' },
}

/** Mutants the walk cannot see, with the reason; a trace catches each. */
export const WALK_BLIND: Partial<Record<Mutation, string>> = {
  trustRestart: 'the mapping never comes about; the walk judges the frames written, and a trace shows the mapping and its request',
  knownThread: 'the counter document never comes about; the walk judges the frames written, and a trace shows the document and its request',
}
/** Mutants no trace can catch, with the reason; the walk catches each. */
export const TRACE_BLIND: Partial<Record<Mutation, string>> = {}

// Flow B1 (register.ts): the start mutants of Astra 28 that registering and changing can show. `guestSet` (a guest
// login sets our handle at a foreign mediator) and `restoreDeviceState` (a restored identity takes over the old
// device's controller, channel and handle) need guest accounts and devices: flow B2.
export const MUTANTS_B: Record<MutationB1, { setup: NameB, fault: string, walk?: string }> = {
  neverRegister: { setup: 'single', fault: 'never sets up waking', walk: 'an identity has 0 handles that can wake it (E1)' },
  firstAccountOnly: { setup: 'twoAccounts', fault: 'gives the handle to the first account of an identity only', walk: 'an account in use does not hold its identity\'s handle (E1)' },
  sharedHandle: { setup: 'twoIds', fault: 'lets two identities share one handle', walk: 'an account holds the handle of another identity (D5)' },
  deleteChannel: { setup: 'twoIds', fault: 'gives up the channel when an identity is deleted, though the other still uses it', walk: 'the channel is given up while another identity uses it (L1)' },
  clearSharedHandle: { setup: 'twoAccounts', fault: 'empties the handle when one relationship ends, for all other accounts too', walk: 'an identity has 0 handles that can wake it (E1)' },
  foreignTrigger: { setup: 'single', fault: 'allows a foreign mediator as well when provisioning', walk: 'our handle lets another mediator ring (N5)' },
  capableMeansHeld: { setup: 'answers', fault: 'takes `wakeCapable: true` as the gateway holding the handle', walk: 'an identity has 0 handles that can wake it (E1)' },
  anyFailureMeansLost: { setup: 'answers', fault: 'registers anew after a rate limit, as if the handle were lost', walk: 'a superseded handle stays allowed' },
  staleSet: { setup: 'twoAccounts', fault: 'sends a set prepared before the channel changed', walk: 'an order is sent that the wanted state does not ask for (E5)' },
  staleAnswer: { setup: 'lostClear', fault: 'takes a late answer as confirming the newer order', walk: 'wake stays set at the mediator though it is not wanted (D3, L2)' },
  lateProvision: { setup: 'twoAccounts', fault: 'sends a provision prepared before its handle was retired', walk: 'an order is sent that the wanted state does not ask for (E5)' },
  forgetAfterCrash: { setup: 'joined', fault: 'forgets in a restart that the second account is still to be changed', walk: 'an account in use does not hold its identity\'s handle (E1)' },
  rotationLeaks: { setup: 'twoAccounts', fault: 'leaves the old handle allowed after the channel changed', walk: 'a clearing is not sent at once (D12)' },
  clearFirstOnly: { setup: 'twoAccounts', fault: 'takes the deregistration as done once the first account is cleared', walk: 'wake stays set at the mediator though it is not wanted (D3, L2)' },
  waitForDelete: { setup: 'twoIds', fault: 'lets the deletion wait for an answer of a service', walk: 'the wake path holds the world back: del' },
  eraseBeforeSend: { setup: 'twoIds', fault: 'erases the keys before the possible deregistrations are sent', walk: 'a deletion with network leaves a possible deregistration unsent (Z4b)' },
  registerForever: { setup: 'capacity', fault: 'registers again and again while the token is full', walk: 'the work does not end with services that succeed' },
  waitForRegistration: { setup: 'single', fault: 'holds delivery back until waking is set up', walk: 'the wake path holds the world back: post' },
  // Astra 29
  waitAfterBusy: { setup: 'busyPost', fault: 'holds delivery back while a rate-limited order is parked', walk: 'the wake path holds the world back: post' },
  skipOldProbe: { setup: 'rotateLogin', fault: 'probes only the current handles at a login' },
  staleRegister: { setup: 'twoAccounts', fault: 'sends a registration prepared for the old token after the channel changed', walk: 'an order is sent that the wanted state does not ask for (E5)' },
  staleEmpty: { setup: 'single', fault: 'sends an emptying prepared before notifications were allowed again', walk: 'an order is sent that the wanted state does not ask for (E5)' },
  forgetPendingEnd: { setup: 'twoAccounts', fault: 'leaves the clearing of an ended account to the next login when a set for it is confirmed', walk: 'a clearing is not sent at once (D12)' },
  trustTimeout: { setup: 'lostClear', fault: 'takes a clearing that timed out as done', walk: 'wake stays set at the mediator though it is not wanted (D3, L2)' },
  busyMeansConfirmed: { setup: 'busyPost', fault: 'takes a rate-limited provision as confirmed' },
  rotateSet: { setup: 'twoAccounts', fault: 'sends a set of the handle the channel change retired', walk: 'an order is sent that the wanted state does not ask for (E5)' },
  rotateProvision: { setup: 'twoAccounts', fault: 'sends a provision of the handle the channel change retired', walk: 'an order is sent that the wanted state does not ask for (E5)' },
  // Astra 30, and the confirmation by order numbers
  parkWanted: { setup: 'lostClear', fault: 'lets a target that waits after a time-out wait even when the wanted value changed', walk: 'a clearing is not sent at once (D12)' },
  ignoreAfterLoss: { setup: 'answers', fault: 'does not try account entries again at a login while notifications are allowed', walk: 'an account in use does not hold its identity\'s handle (E1)' },
  waitForProbeAfterRotation: { setup: 'rotateLogin', fault: 'holds delivery back while old handles are kept', walk: 'the wake path holds the world back: post' },
  oldConfirms: { setup: 'endings', fault: 'lets the answer to an older number confirm', walk: 'an account no longer used still holds a handle (L2)' },
  forgetOpen: { setup: 'crashOvertake', fault: 'loses the orders of unknown outcome in a restart', walk: 'wake stays set at the mediator though it is not wanted (D3, L2)' },
  sameNumber: { setup: 'endings', fault: 'gives a new order the number of the one before', walk: 'an account no longer used still holds a handle (L2)' },
  // Astra 31
  noFromGateway: { setup: 'toggleBack', fault: 'lets a provision confirm although an older answer took the confirmation back', walk: 'an identity has 0 handles that can wake it (E1)' },
  replayLost: { setup: 'twoLogins', fault: 'sends confirmed account entries again at every login because older orders are unknown' },
  skipEmptyProbe: { setup: 'overtaken', fault: 'does not probe a current handle confirmed empty at a login' },
  waitOtherLogin: { setup: 'answers', fault: 'lets account entries wait past a login while another order is under way', walk: 'an account in use does not hold its identity\'s handle (E1)' },
  busyMedCrash: { setup: 'busyPost', fault: 'keeps a rate-limited account entry waiting across a restart' },
}
/** B1 mutants the walk cannot see, with the reason; a trace catches each. */
export const WALK_BLIND_B: Partial<Record<MutationB1, string>> = {
  skipOldProbe: 'an old handle confirmed empty stays empty whether it is probed or not; the walk judges the services, a trace shows the probe',
  replayLost: 'the extra order sets what is already set; the services look the same, a trace shows the extra order',
  skipEmptyProbe: 'a lost empty handle is found anyway when the wanted value changes; the services look the same, a trace shows the missing probe',
  busyMedCrash: 'the login owed to the rate limit repairs what the restart did not try; a trace shows the order the rule sends after the restart',
  busyMeansConfirmed: 'since B2 the probe a login owes outlives a restart, and the login owed to the rate limit probes the handle; the services end the same, a trace shows the provision the rule sends again',
}

// Flow B2 (register.ts, SETUPS_B2): the two start mutants of Astra 28 left for B2 (`guestSet`, `restoreDeviceState`;
// `waitForDelete` and `eraseBeforeSend` are caught in B1 already), and one faulty player for each part B2 adds.
export const MUTANTS_B2: Record<MutationB2, { setup: NameB2, fault: string, walk?: string }> = {
  guestSet: { setup: 'guest', fault: 'sets our handle at a guest account of a foreign mediator', walk: 'our handle is set at a foreign mediator (L3)' },
  restoreDeviceState: { setup: 'restore', fault: 'takes over the old device\'s controller, channel and handle with the identity', walk: 'an order names another device\'s handle or account (D8)' },
  keepGuest: { setup: 'guest', fault: 'never removes a guest account at the end of its use', walk: 'a guest account stays at the foreign mediator after its last use (L3)' },
  firstUseEnds: { setup: 'lastUse', fault: 'ends an address with the first of its relationships', walk: 'an order is sent that the wanted state does not ask for (E5)' },
  keepChannel: { setup: 'lastDelete', fault: 'keeps the push channel when the last identity is deleted with network', walk: 'the last identity is deleted with network and the channel is kept (Z4b)' },
  freshAfterReinstall: { setup: 'reinstall', fault: 'takes the account entries as empty after a reinstall', walk: 'a clearing is not sent at once (D12)' },
  timeoutMeansLost: { setup: 'invitation', fault: 'takes a provision that timed out as a lost handle and registers anew', walk: 'a superseded handle stays allowed' },
  // Astra 34
  forgetLostHandle: { setup: 'gatewaySwept', fault: 'forgets for good a handle the gateway answered "unknown handle", though an older snapshot can bring it back', walk: 'a handle stays allowed though waking is not wanted (D3)' },
  readGuestService: { setup: 'guest', fault: 'reads at the foreign mediator, not in its own record, whether the guest account is gone' },
  clearOnlyOwn: { setup: 'restore', fault: 'clears at a deletion only the account entries it set itself, not those taken over', walk: 'a deletion with network leaves a possible deregistration unsent (Z4b)' },
  dropAllProbesOnUnknown: { setup: 'twoLost', fault: 'drops every owed probe when one handle is answered "unknown handle"' },
  sleepWithGuest: { setup: 'guest', fault: 'holds delivery back while a guest account\'s removal is under way', walk: 'the wake path holds the world back: post' },
  forgetSecondEnd: { setup: 'lastUse', fault: 'misses the end of a relationship that is not the first of its address', walk: 'the world moves otherwise than the oracle reads it: part' },
  flushPendingRegister: { setup: 'order', fault: 'sends a prepared registration along with the deregistrations at a deletion', walk: 'a deletion sends more than deregistrations (Z4b)' },
  deleteOfflineGuest: { setup: 'guest', fault: 'sends the guest account\'s removal at a deletion without network', walk: 'a deletion without network sends something (D7)' },
  waitForInvitation: { setup: 'invitationRotate', fault: 'holds every provision back while the invitation\'s entry is uncertain, until a login', walk: 'an identity has 0 handles that can wake it (E1)' },
  probeLostInCrash: { setup: 'joinedB2', fault: 'drops the probe a login owes in a restart of the process', walk: 'an identity has 0 handles that can wake it (E1)' },
  guestLeftAtDelete: { setup: 'guest', fault: 'leaves the guest account out of the deregistrations at a deletion', walk: 'a deletion with network leaves a possible deregistration unsent (Z4b)' },
}
/** B2 mutants the walk cannot see, with the reason; a trace catches each. */
export const WALK_BLIND_B2: Partial<Record<MutationB2, string>> = {
  dropAllProbesOnUnknown: 'the dropped probe is of a handle the gateway still holds as wanted, so the services end the same; a trace shows the probe the rule sends and the player does not',
  readGuestService: 'it differs from the rule only after a removal whose order or answer was lost: the services end the same either way, since the removal is sent again; a trace shows the removal sent or not',
}
