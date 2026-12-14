import http from 'node:http'
import type { AddressInfo } from 'node:net'
import { describe, expect, it } from 'vitest'
import { gracefulClose } from './graceful-close'

const get = (port: number, agent: http.Agent) =>
  new Promise<{ status: number; connection: string | undefined }>((resolve, reject) => {
    http
      .get({ port, agent }, (res) => {
        res.resume()
        res.on('end', () => resolve({ status: res.statusCode ?? 0, connection: res.headers.connection }))
      })
      .on('error', reject)
  })

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

const listen = async (handler: http.RequestListener) => {
  const server = http.createServer(handler)
  const close = gracefulClose(server)
  await new Promise<void>((resolve) => server.listen(0, resolve))
  return { close, port: (server.address() as AddressInfo).port }
}

describe('gracefulClose', () => {
  it('keeps a connection alive while the server is not closing', async () => {
    const { close, port } = await listen((_req, res) => res.end('done'))
    const agent = new http.Agent({ keepAlive: true, maxSockets: 1 })

    expect(await get(port, agent)).toEqual({ status: 200, connection: 'keep-alive' })

    agent.destroy()
    await close()
  })

  it('lets the request in flight finish, and tells its client the connection ends there', async () => {
    const { close, port } = await listen((_req, res) => {
      setTimeout(() => res.end('done'), 200)
    })
    const agent = new http.Agent({ keepAlive: true, maxSockets: 1 })

    const inFlight = get(port, agent)
    await sleep(50)
    const closed = close().then(() => 'closed')

    // "close" tells a proxy not to send its next request down this connection
    expect(await inFlight).toEqual({ status: 200, connection: 'close' })
    // Without gracefulClose, the connection stays open for the 5 s keep-alive timeout.
    expect(await Promise.race([closed, sleep(1_000).then(() => 'still open')])).toBe('closed')
    // The server is gone, so a new request finds nothing listening
    await expect(get(port, agent)).rejects.toThrow()
    agent.destroy()
  })

  it('still closes after a response whose headers were already sent when closing began', async () => {
    const { close, port } = await listen((_req, res) => {
      res.write('first part')
      setTimeout(() => res.end('done'), 200)
    })
    const agent = new http.Agent({ keepAlive: true, maxSockets: 1 })

    const inFlight = get(port, agent)
    await sleep(50)
    const closed = close().then(() => 'closed')

    expect((await inFlight).status).toBe(200)
    expect(await Promise.race([closed, sleep(1_000).then(() => 'still open')])).toBe('closed')
    agent.destroy()
  })
})
