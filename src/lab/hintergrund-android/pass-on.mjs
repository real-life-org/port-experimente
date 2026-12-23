// Passes connections to an address of this machine on to the mediator, which listens on the loopback address only.
// A thread of its own: the driver waits for adb without letting anything else run.
import net from 'node:net'
import { parentPort, workerData } from 'node:worker_threads'

const { host, port, to } = workerData
const server = net.createServer((c) => {
  const m = net.connect(to, '127.0.0.1')
  for (const s of [c, m]) s.on('error', () => { c.destroy(); m.destroy() })
  c.pipe(m).pipe(c)
})
server.on('error', (e) => { throw e })
server.listen(port, host, () => parentPort.postMessage('ready'))
