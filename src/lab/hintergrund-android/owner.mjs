// The account's side of a pickup key, on the laptop: here are the account's keys, and only here. It signs the grant,
// takes it back, and collects its mail as the recipient does. In an app this is the unlocked app.
import { randomBytes, randomUUID } from 'node:crypto'
import { ed25519 } from '@noble/curves/ed25519.js'
import { jcs } from 'rltp-recognition'
import { didKey, multibase } from 'vti-didcomm-013'
import { fromMediator, identityOf, inTime, mediatorAt, outerSender, post, sha256, signIn, status, toMediator } from './wire.ts'

const TASK = 'https://trusttasks.org/spec/messaging/mux/', ENVELOPE = 'https://trusttasks.org/binding/didcomm/0.1/envelope'
const seconds = () => Math.floor(Date.now() / 1000), pause = (ms) => new Promise((r) => setTimeout(r, ms))
const digest = async (v) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(jcs(v))))

/** `doc` with an `eddsa-jcs-2022` proof of the account, for authentication. */
export async function signed(doc, id) {
  const config = { type: 'DataIntegrityProof', cryptosuite: 'eddsa-jcs-2022', created: new Date().toISOString().replace(/\.\d+/, ''), verificationMethod: didKey.resolve(id.did).didDocument.authentication[0], proofPurpose: 'authentication' }
  const bytes = new Uint8Array([...await digest(config), ...await digest(doc)])
  return { ...doc, proof: { ...config, proofValue: `z${multibase.base58btcEncode(ed25519.sign(bytes, id.edSecret))}` } }
}

/** A new account of its own at the mediator `mediatorDid`, reached at `base`. */
export async function openAccount({ mediatorDid, base }) {
  const io = { mediatorDid, base, fetch, now: () => performance.now(), deadlineMs: 10_000 }, id = identityOf(new Uint8Array(randomBytes(32))), med = await mediatorAt(io, false)
  let s = await signIn(io, med, id)
  const ask = async (path, body, method) => (await inTime(io, med, (a) => post(a, s, path, 'application/json', body, method))).answer.data
  /** All that waits for the account, each with its text and, where the mediator sent it, what it says. */
  const list = async () => {
    const { success } = await ask('/fetch', JSON.stringify({ limit: 100, delete_policy: 'DoNotDelete' }))
    if (!Array.isArray(success) || success.length >= 100) throw new Error('no whole list of the mailbox')
    return Promise.all(success.map(async ({ msg_id: key, msg: text }) => ({ id: key, text, said: outerSender(text) === med.did && text.startsWith('{') ? await fromMediator(med, id, text).catch(() => null) : null })))
  }
  const remove = async (ids) => {
    const { success } = ids.length ? await ask('/delete', JSON.stringify({ message_ids: ids }), 'DELETE') : { success: [] }
    if (ids.some((x) => !success?.includes(x))) throw new Error('not every message was released')
  }
  /** The first message of the mediator that `is` true of; it is waited for. */
  const wait = async (is, what) => {
    for (const until = performance.now() + 10_000; performance.now() < until; await pause(100)) { const m = (await list()).find((x) => x.said && is(x.said)); if (m) return m }
    throw new Error(`no ${what} came`)
  }
  /** A Trust Task to the mediator. Its answer comes into the mailbox, and is taken out of it. */
  const task = async (name, payload) => {
    const doc = await signed({ id: `urn:uuid:${randomUUID()}`, type: `${TASK}${name}/0.1`, issuer: id.did, recipient: med.did, issuedAt: new Date().toISOString().replace(/\.\d+/, ''), payload }, id)
    const q = await toMediator(med, id, ENVELOPE, doc)
    await ask('/inbound', q.jwe)
    const m = await wait((x) => x.thid === q.id, `answer to ${name}`)
    await remove([m.id])
    return m.said.body
  }
  return {
    did: id.did,
    /** Signs in anew. */
    async again() { s = await signIn(io, med, id) },
    /** Lets `key` look for `life` seconds. `said` is "stored" where the mediator took the grant. */
    async grant(key, life) {
      const iat = seconds(), one = await signed({ type: 'muxGrant', issuer: id.did, audience: med.did, grantId: randomUUID(), principal: key, scope: ['pickup'], epoch: 0, iat, exp: iat + life }, id)
      const { payload } = await task('grant', { grants: [one] }), r = payload?.results?.find((x) => x.grantId === one.grantId)
      return { grantId: one.grantId, exp: one.exp, said: r?.status ?? 'nothing' }
    },
    revoke: (grantId) => task('revoke', { as: 'member', grantIds: [grantId] }),
    /** The states of the grants on this account, as the mediator lists them. */
    async grants() { const { payload } = await task('list', { as: 'member' }); if (!Array.isArray(payload?.grants)) throw new Error('no list of the grants'); return payload.grants.map((g) => ({ grantId: g.statement.grantId, key: g.statement.principal, state: g.state, scope: g.scope })) },
    /** Collects everything, and says how many then wait. */
    async take() { await remove((await list()).map((m) => m.id)); return (await status(io, s, id)).count },
    /** The id of the mediator's message that there are grants. */
    notice: async () => (await wait((m) => m.body?.payload?.notice === 'grantsPresent', 'message that there are grants')).id,
    /** The ids of all that waits. */
    ids: async () => (await list()).map((m) => m.id),
  }
}
