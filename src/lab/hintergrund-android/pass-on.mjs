// Passes connections to an address of this machine on to the mediator, which listens on the loopback address only.
// A thread of its own: the driver waits for adb without letting anything else run. With `watch` it also says, once for
// each, which DID was named on which connection: in the sign-in, and in the token of a request or of a WebSocket.
import net from 'node:net'
import { parentPort, workerData } from 'node:worker_threads'

const { host, port, to, watch } = workerData
let connections = 0
function watched(connection) {
  const seen = new Set()
  let text = ''
  return (bytes) => {
    text = (text + bytes.toString('latin1')).slice(-16_384)
    const named = [...text.matchAll(/"did":\s*"(did:key:\w+)"/g)].map((m) => m[1])
    for (const [, claims] of text.matchAll(/bearer[ .][\w-]+\.([\w-]+)\.[\w-]+/gi)) try { named.push(JSON.parse(Buffer.from(claims, 'base64url')).sub) } catch { /* not whole yet */ }
    for (const did of named) if (!seen.has(did)) { seen.add(did); parentPort.postMessage({ connection, did }) }
  }
}
const server = net.createServer((c) => {
  const m = net.connect(to, '127.0.0.1')
  for (const s of [c, m]) s.on('error', () => { c.destroy(); m.destroy() })
  if (watch) c.on('data', watched(connections++))
  c.pipe(m).pipe(c)
})
server.on('error', (e) => { throw e })
server.listen(port, host, () => parentPort.postMessage('ready'))
