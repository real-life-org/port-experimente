// Puts a test message into a mailbox, in the routed form of TSP. Used by both drivers (laptop.mjs, week/send.mjs).
import { randomBytes } from 'node:crypto'
import { pack, packRouted } from 'vti-tsp-10'
import { encryptionKeyOf, identityOf, inTime, mediatorAt, post, sha256, signIn, status } from './wire.ts'

export const freshSender = () => identityOf(new Uint8Array(randomBytes(32)))

/** The id under which the mediator says it stored the message; throws where it does not say so. With `timed` also the
 *  second of the mediator's own clock before and after that (`after` is null where it was not named). */
export async function deposit({ mediatorDid, base }, sender, did, timed = false) {
  const io = { mediatorDid, base, fetch, now: () => performance.now(), deadlineMs: 10_000 }
  const med = await mediatorAt(io, false), s = await signIn(io, med, sender)
  const second = async () => { const n = await status(io, s, sender); if (n.outcome !== 'yes' || n.server === undefined) throw new Error('the mediator named no time'); return n.server }
  const before = timed ? await second() : null
  const inner = await pack(new Uint8Array(randomBytes(1100)), sender.did, did, { senderSigningKey: sender.edSecret, receiverEncryptionKey: encryptionKeyOf(did) })
  const outer = await packRouted(inner.bytes, [did], sender.did, med.did, { senderSigningKey: sender.edSecret, receiverEncryptionKey: med.x25519Pub })
  const id = await sha256(Buffer.from(inner.bytes).toString('base64url'))
  const { answer } = await inTime(io, med, (ask) => post(ask, s, '/inbound', 'application/octet-stream', outer.bytes))
  const m = answer.data.Stored?.messages
  if (m?.length !== 1 || m[0][0] !== did || m[0][1] !== id || answer.data.Stored.errors?.length) throw new Error('the mediator did not say that the test message is stored')
  return { id, before, after: timed ? await second().catch(() => null) : null }
}
