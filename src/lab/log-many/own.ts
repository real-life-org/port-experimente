// A receipt for what another device of the person sent (OWN.md). The library keeps, per holder, a stock of the
// person's own devices: the admission of a device, what a device says it sent, the original envelope, and the
// counterpart's receipt (`takeOwn`, `ownSent`; experimental in 0.52.0). Here: real holders, the phone admits the
// laptop, the laptop writes, and the receipt reaches the phone before anything else of the note does.
import { communityLabel, createHolder, digestBytes, randomEntropy, seedKeys } from 'rltp-recognition'
import { InMemoryStore, memoryLog } from 'rltp-recognition/testing'
import { OWN_LOG, envelopeHash, ownRootOf, recordId, signRecord } from 'rltp-recognition/own-log'
import { type Person, type World } from './state'
import { stateOf, type State } from './result'

/* eslint-disable @typescript-eslint/no-explicit-any */

export type Outcome = 'yes' | 'no' | 'undetermined'
export const SEED = 1
const MESSAGE = '/message/'

/** a holder over the one-value store, on a state; `read`: the state it has stored */
export interface Single extends Person { read: () => Promise<State> }
export async function single (seed: number, name: string, state: State): Promise<Single> {
  const store: any = new InMemoryStore()
  await store.commit(null, structuredClone(state))
  let lineage: any
  const real = async (): Promise<any> => (lineage ??= memoryLog(((await store.read())).state.register.community.genesis))
  const ports: any = {
    store,
    keys: seedKeys(new Uint8Array(64).fill(seed)),
    entropy: randomEntropy(),
    log: { head: async () => (await real()).head(), at: async (g: number) => (await real()).at(g), append: async (e: any, o: any) => (await real()).append(e, o) },
  }
  const h: any = await createHolder(ports, { modules: [], invariants: true } as any)
  return { h, name, read: async () => structuredClone((await store.read()).state) as State }
}
/** the same holder opened again over what it stored */
export const reopened = async (P: Single): Promise<Single> => await single(SEED, P.name, await P.read())

/** The phone admits a device: the key of the device in the person's own log, and the admission signed by the
 *  founder. `by`: the device signs with its key. */
export interface Admission { record: any, device: string, group: string, by: (bytes: Uint8Array) => Promise<Uint8Array> }
export async function admits (W: World, T: Person, deviceName: string): Promise<Admission> {
  const keys: any = seedKeys(new Uint8Array(64).fill(SEED))
  const added = await T.h.addDevice(deviceName, { when: W.tick(), actId: 'add-' + deviceName })
  if (added.ok === false) throw new Error('the phone could not add the device: ' + String(added.code))
  const st = await stateOf(T)
  const root = ownRootOf(st as any)
  if (root === null) throw new Error('the phone founded no community')
  const dk: any = await T.h.deviceKey(deviceName, communityLabel(root.group, 1))
  if (dk.ok === false) throw new Error('no key for the device')
  const founder = st.groups[root.group].memberLabel
  const record = await signRecord({ v: OWN_LOG, kind: 'device.admit', group: root.group, parents: [], signer: root.founder, body: { device: dk.device, keyAgreement: dk.keyAgreement, deviceId: 'dev-' + deviceName, attempt: 'pair-' + deviceName } } as any, (b) => keys.sign(founder, b))
  return { record, device: dk.device, group: root.group, by: (b) => keys.sign(dk.label, b) }
}

/** A device writes a note: its holder seals it, and the device signs what it sent. `out`: the document as handed
 *  out, `record`: the sent record for the person's own log. */
export async function writes (W: World, L: Person, a: Admission, contact: string, text: string, act: string): Promise<{ out: any, record: any }> {
  const when = W.tick()
  const sent = await L.h.sendMessage(contact, text, { when, actId: act })
  if (sent.ok === false) throw new Error('the device could not write: ' + String(sent.code))
  const out = sent.outbound.find((x: any) => String(x.type).includes(MESSAGE))
  const said = sent.events.find((e: any) => e.type === 'message.sent')
  const item = (await stateOf(L)).outbox[out.digest]
  const body = {
    act, contactId: contact, digest: out.digest, threadId: out.threadId, rkid: out.recipient.rkid, keyAgreement: out.envelope.rkid,
    envelope: await envelopeHash(out.envelope), expiresAt: item.expiresAt, mid: said.mid,
    sentAt: new Date(Math.floor(when / 1000) * 1000).toISOString().replace('.000Z', 'Z'), text: await digestBytes(new TextEncoder().encode(text)),
  }
  const record = await signRecord({ v: OWN_LOG, kind: 'message.sent', group: a.group, parents: [await recordId(a.record)], signer: a.device, body } as any, a.by)
  return { out, record }
}

/** Does this holder's stock say the counterpart has what this device sent by this act? The stock keeps a row
 *  for each device and act: two devices may name an act alike. `yes`: the stock holds the counterpart's receipt
 *  for the document of that row. `undetermined`: it knows the row and has no receipt for it. `no`: it does not
 *  know it. */
export async function receiptFor (P: Person, device: string, act: string): Promise<Outcome> {
  const row = (await P.h.ownSent()).sent.find((s: any) => s.device === device && s.act === act)
  if (row === undefined) return 'no'
  return row.acknowledged === true ? 'yes' : 'undetermined'
}

/** the original envelope of a document another device sent, as the stock keeps it; undefined where it has none */
export function original (state: State, envelope: string): any {
  return (state.own?.envelopes ?? {})[envelope]?.envelope
}
