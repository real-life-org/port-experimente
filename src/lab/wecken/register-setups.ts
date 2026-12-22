// The setups of flow B1 (Astra 28, section 6), each walked whole within the bounds it names. All accounts live at our
// mediator; the token holds four live handles (the gateway's default). The single account is walked in four setups,
// each with its own disturbances, so that each stays small enough to walk whole. `fifo`: orders land in the order
// sent; where it is not set, orders overtake each other freely. Answers always come back in the order given.
import type { Setup } from './register'

export const SETUPS_B = {
  // first switch-on; notifications forbidden and allowed again; a sweep; delivery alongside (Z3)
  single: { ids: { i1: ['a1'] }, limit: { toggles: 2, sweeps: 1, posts: 1 } },
  // a lost order or answer, a rate limit, a time-out, a login that tries again
  answers: { ids: { i1: ['a1'] }, limit: { losses: 1, busy: 1, timeouts: 1, logins: 1 } },
  // a lost order, a time-out, two logins: a lost order makes no work at the second login
  twoLogins: { ids: { i1: ['a1'] }, fifo: true, limit: { losses: 1, timeouts: 1, logins: 2 } },
  // an answer that comes twice, a time-out, a login
  doubled: { ids: { i1: ['a1'] }, limit: { dups: 1, timeouts: 1, logins: 1 } },
  // a rate limit, a login, a restart, delivery alongside
  busyPost: { ids: { i1: ['a1'] }, limit: { busy: 1, logins: 1, posts: 1, crashes: 1 } },
  // a restart at any point; a sweep
  restart: { ids: { i1: ['a1'] }, limit: { crashes: 1, sweeps: 1 } },
  // two orders time out and are overtaken by a deregistration (the limit of N4 and E5)
  overtaken: { ids: { i1: ['a1'] }, limit: { toggles: 1, timeouts: 2, logins: 1 } },
  // one handle shared by two accounts of one identity; one relationship ends; the channel changes and the push service
  // unregisters the old token; notifications forbidden
  twoAccounts: { ids: { i1: ['a1', 'a2'] }, fifo: true, limit: { rotations: 1, ends: 1, toggles: 1, unreg: 1 } },
  // two identities on one channel, one handle each; one is deleted, with or without network, while the other works
  twoIds: { ids: { i1: ['a1'], i2: ['a2'] }, fifo: true, limit: { deletes: 1, losses: 1 } },
  // three places of the token taken by a foreign controller: the fourth registration gets one, the fifth is refused;
  // the foreign controller empties a handle, the gateway sweeps, and the next login registers
  capacity: { ids: { i1: ['a1'], i2: ['a2'] }, foreign: 3, fifo: true, limit: { foreign: 1, sweeps: 1, logins: 1 } },
  // two accounts: one ends while a set is uncertain; orders overtake each other and answers come back in any order
  endings: { ids: { i1: ['a1', 'a2'] }, anyAnswer: true, limit: { ends: 1, timeouts: 1 } },
  // the same with a restart in place of the login, in order (Astra 29: a restart lost the correction)
  endCrash: { ids: { i1: ['a1', 'a2'] }, fifo: true, limit: { ends: 1, timeouts: 1, crashes: 1 } },
  // one account: a set times out, notifications are forbidden, the set lands late, a restart (the loop review's case)
  forbidCrash: { ids: { i1: ['a1'] }, fifo: true, limit: { toggles: 1, timeouts: 1, crashes: 1 } },
  // one account: forbidden and allowed again while a set is uncertain; orders overtake each other, answers in any order
  // (Astra 30, 31)
  toggleBack: { ids: { i1: ['a1'] }, anyAnswer: true, limit: { toggles: 2, timeouts: 1 } },
  // one account: a clearing times out, notifications are allowed again, the old clearing lands last and its answer is
  // lost: E5's open limit, named by the oracle (Astra 31)
  lateLost: { ids: { i1: ['a1'] }, limit: { toggles: 2, timeouts: 1, losses: 1 } },
  // one account: notifications forbidden, a restart, orders overtake each other
  crashOvertake: { ids: { i1: ['a1'] }, limit: { toggles: 1, crashes: 1 } },
  // one account: the channel changes, the old token is unregistered, a login probes the handles
  rotateLogin: { ids: { i1: ['a1'] }, fifo: true, limit: { rotations: 1, unreg: 1, logins: 1, posts: 1 } },
  // one account: notifications forbidden, a clearing that times out and is lost
  lostClear: { ids: { i1: ['a1'] }, fifo: true, limit: { toggles: 1, timeouts: 1, losses: 1 } },
  // the joining variant: two accounts, the channel changes, a restart, a lost order or answer
  joined: { ids: { i1: ['a1', 'a2'] }, fifo: true, limit: { rotations: 1, crashes: 1, losses: 1 } },
} satisfies Record<string, Setup>
export type NameB = keyof typeof SETUPS_B

// The setups of flow B2 (Astra 28, section 6: order, gateway, addresses and devices), walked the same way.
export const SETUPS_B2 = {
  // order: a deletion with or without network while orders are under way; orders overtake each other
  order: { ids: { i1: ['a1'] }, limit: { deletes: 1 } },
  // two handle generations, a deletion, a restart; in order
  orderCrash: { ids: { i1: ['a1'] }, fifo: true, limit: { rotations: 1, deletes: 1, crashes: 1 } },
  // the last identity deleted with or without network; a lost deregistration; the push service drops a dead token's handle
  lastDelete: { ids: { i1: ['a1', 'a2'] }, fifo: true, limit: { deletes: 1, losses: 1, unreg: 1 } },
  // a gateway without a store restarts; the installation does not see it; a login probes; delivery alongside
  gatewayLost: { ids: { i1: ['a1', 'a2'] }, fifo: true, limit: { restarts: 1, logins: 1, posts: 1 } },
  // a gateway with a store: a snapshot written later or not at all, a restart loads it; notifications forbidden; a login
  gatewayOlder: { ids: { i1: ['a1'] }, store: true, fifo: true, limit: { saves: 1, restarts: 1, toggles: 1, logins: 1 } },
  // the same with a deletion: an older snapshot brings an emptied handle back (N4's limit)
  gatewayDelete: { ids: { i1: ['a1'] }, store: true, fifo: true, limit: { saves: 1, restarts: 1, deletes: 1 } },
  // a sweep and a restart together (Astra 34): the emptied handle is swept, a login hears "unknown handle", and an
  // older snapshot brings it back allowed
  gatewaySwept: { ids: { i1: ['a1'] }, store: true, fifo: true, limit: { saves: 1, restarts: 1, toggles: 1, sweeps: 1, logins: 1 } },
  // two identities, the gateway restarts without a store, a login (Astra 34)
  twoLost: { ids: { i1: ['a1'], i2: ['a2'] }, fifo: true, limit: { restarts: 1, logins: 1 } },
  // N4 in full (Astra 34): two identities on one channel, one deleted; a snapshot from before, a restart, and a set
  // sent before the deletion lands after it: the account can be rung again
  // (the other identity uses no account here: it keeps the channel, which is all this case needs of it)
  rollbackLate: { ids: { i1: ['a1'], i2: [] }, store: true, limit: { saves: 1, restarts: 1, deletes: 1 } },
  // an invitation: a handle at the shared-connect DID; it expires, is discarded or completes; an answer lost
  invitation: { ids: { i1: ['a1', 'inv'] }, fifo: true, limit: { ends: 1, timeouts: 1, losses: 1 } },
  // the invitation uncertain while the channel changes and the old handle's emptying is rate-limited (Astra 35): the
  // login owed to the rate limit must not hide a provision of the new handle that never went out
  invitationRotate: { ids: { i1: ['a1', 'inv'] }, fifo: true, limit: { rotations: 1, busy: 1, timeouts: 1, losses: 1 } },
  // a guest account at a foreign mediator: no handle of ours there; removed at the end of use or at a deletion
  guest: { ids: { i1: ['a1', 'g1'] }, guests: ['g1'], fifo: true, limit: { ends: 1, deletes: 1, losses: 1, posts: 1 } },
  // an address used by two relationships, another by one: only the last use ends an address
  lastUse: { ids: { i1: ['a1', 'a2'] }, rels: { r1: 'a1', r2: 'a1', r3: 'a2' }, fifo: true, limit: { parts: 2 } },
  // reinstalled on the same device: the old installation's handle and entries stay; its token is dead
  reinstall: { ids: { i1: ['a1'] }, before: 'reinstall', fifo: true, limit: { toggles: 1, unreg: 1, crashes: 1 } },
  // restored on a new device, the old one lost: the backup holds no push data; the old handle stays
  restore: { ids: { i1: ['a1', 'a2'] }, before: 'lost', fifo: true, limit: { toggles: 1, ends: 1, deletes: 1 } },
  // a further device of the identity with its own account and handle (one mailbox per device)
  added: { ids: { i1: ['a1'] }, before: 'added', fifo: true, limit: { rotations: 1, toggles: 1 } },
  // the joining variant: an account and a guest account, answers, the gateway restarts unseen, the guest address
  // ends, the process restarts, a login
  joinedB2: { ids: { i1: ['a1', 'g1'] }, guests: ['g1'], fifo: true, limit: { restarts: 1, crashes: 1, logins: 1, ends: 1 } },
} satisfies Record<string, Setup>
export type NameB2 = keyof typeof SETUPS_B2
