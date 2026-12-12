// A following device (PAIRING.md): the second device of a person in the
// first stage. It reads, answers messages and logs in. It does not show a
// card, scan one, trust, found or join a group, decide a question, or
// change the profile: those stay on the phone until the log of the person's
// devices carries them.
//
// The library (0.42.0) has no such mode; a holder over a copy of the
// phone's state is a whole device and acts for the person by itself
// (SECOND-HOLDER.md). This is the stand-in, in two parts: the holder as the
// application on a following device reaches it, with every entry that is
// not named here closed; and the sorting of what the holder hands out,
// where everything that is no message and no acknowledgement is held back.
import { short } from './fixture'

/* eslint-disable @typescript-eslint/no-explicit-any */
/** What a following device asks its holder. Everything else is closed. */
export const OPEN = ['receive', 'resume', 'inbox', 'takeMessages', 'sendMessage', 'deliveryStatus', 'contacts', 'contact', 'prompts', 'groups', 'profile', 'login', 'logins', 'subscribe', 'close'] as const
export const CLOSED = { ok: false, code: 'following-device' } as const

/** The holder as a following device reaches it: an entry that is not open answers `following-device`, and the
 *  holder is not called. */
export function following (h: any): any {
  // (over an object of its own: the holder's entries cannot be replaced on the holder itself)
  return new Proxy({}, {
    get (_own, name) {
      const v = h[name]
      if (typeof name !== 'string' || (OPEN as readonly string[]).includes(name)) return typeof v === 'function' ? v.bind(h) : v
      // (what is no entry is read as it is)
      return typeof v === 'function' ? async () => CLOSED : v
    },
  })
}

const passes = (o: any): boolean => { const t = short(String(o?.type)); return t.startsWith('delivery-ack/') || t.startsWith('message/') }
/** What a following device's holder handed out, sorted: what goes to the carrier, and what is held back. */
export function sorted (outbound: any[]): { give: any[], held: any[] } {
  return { give: outbound.filter(passes), held: outbound.filter((o) => !passes(o)) }
}
