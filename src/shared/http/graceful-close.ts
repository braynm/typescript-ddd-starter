import type { Server, ServerResponse } from 'node:http'

// server.close() stops new connections but leaves busy keep-alive connections open. A client
// that keeps reusing one, such as a proxy's connection pool, then holds the server open for good.
// So once closing starts, each response says "Connection: close". The client then opens a new
// connection for its next request, and lands on another instance, instead of sending it down
// a socket that is about to close.
// Call this at boot. It returns the function to call at shutdown.
export const gracefulClose = (server: Server): (() => Promise<void>) => {
  let closing = false
  const inFlight = new Set<ServerResponse>()

  // Too late once the headers are out, as for a streamed response. closeIdleConnections below covers that one.
  const endConnectionWith = (res: ServerResponse) => {
    if (!res.headersSent) res.setHeader('connection', 'close')
  }

  server.on('request', (_req, res) => {
    if (closing) endConnectionWith(res)
    inFlight.add(res)
    res.on('close', () => {
      inFlight.delete(res)
      if (closing) server.closeIdleConnections()
    })
  })

  return () => {
    closing = true
    for (const res of inFlight) endConnectionWith(res)
    return new Promise((resolve) => server.close(() => resolve()))
  }
}
