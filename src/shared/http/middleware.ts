import { randomUUID } from 'node:crypto'
import { Panic } from 'better-result'
import type { ErrorRequestHandler, RequestHandler } from 'express'
import { failure } from './envelope'
import type { Logger } from '@/shared/ports'

// Types what requestScope puts on res.locals, so every handler reads them typed.
declare global {
  namespace Express {
    interface Locals {
      requestId: string
      log: Logger
    }
  }
}

// The id comes from the client, so accept only a short, plain one.
const REQUEST_ID = /^[\w-]{1,128}$/

// Gives each request an id and a logger that adds the id to every line.
export const requestScope =
  (log: Logger): RequestHandler =>
  (req, res, next) => {
    const incoming = req.get('x-request-id')
    const requestId = incoming !== undefined && REQUEST_ID.test(incoming) ? incoming : randomUUID()
    res.locals.requestId = requestId
    res.locals.log = log.child({ requestId })
    res.set('x-request-id', requestId)
    next()
  }

// One line per answered request. Mount it after requestScope.
export const requestLog: RequestHandler = (req, res, next) => {
  const startedAt = performance.now()
  // A router rewrites req.url and req.path for its own routes, so read the full path now.
  // The query string stays out: it can carry what a user typed.
  const path = req.originalUrl.split('?', 1)[0]
  res.on('finish', () => {
    res.locals.log.info('request.completed', {
      method: req.method,
      path,
      status: res.statusCode,
      durationMs: Math.round(performance.now() - startedAt)
    })
  })
  next()
}

export const notFound: RequestHandler = (req, res) => {
  res.status(404).json(failure('NotFound', `No route for ${req.method} ${req.path}`))
}

// Express and its body parser reject a request they can't read: malformed JSON (400), a body over the size
// limit (413), a charset they don't know (415), or a path with broken percent-encoding (400).
// That is the caller's mistake, not a defect, and their message is safe to show.
const REQUEST_ERROR_CODES: Readonly<Record<number, string>> = {
  400: 'BadRequest',
  413: 'PayloadTooLarge',
  415: 'UnsupportedMediaType'
}
// The body parser names each of its errors in `type`
const BODY_PARSER_ERRORS: ReadonlySet<unknown> = new Set([
  'entity.parse.failed',
  'entity.too.large',
  'charset.unsupported',
  'encoding.unsupported',
  'request.aborted',
  'request.size.invalid'
])

// Only those two sources count. Any other error with a 4xx status, such as one thrown by an HTTP client
// that a use case calls, is a defect: its message may quote a key or an upstream's answer.
const requestErrorCode = (err: unknown): { status: number; code: string } | undefined => {
  if (!(err instanceof Error) || !('status' in err) || typeof err.status !== 'number') return undefined
  const fromExpress = err instanceof URIError || ('type' in err && BODY_PARSER_ERRORS.has(err.type))
  const code = REQUEST_ERROR_CODES[err.status]
  return fromExpress && code !== undefined ? { status: err.status, code } : undefined
}

export const onRequestError: ErrorRequestHandler = (err: unknown, _req, res, next) => {
  const known = requestErrorCode(err)
  if (known === undefined) {
    next(err)
    return
  }
  res.status(known.status).json(failure(known.code, (err as Error).message))
}

// Express treats a handler with four parameters as error middleware, so keep all four.
export const onDefect =
  (appLog: Logger): ErrorRequestHandler =>
  (err: unknown, req, res, next) => {
    // res.locals.log is missing if requestScope itself failed, so fall back to the app's logger.
    const log = res.locals.log ?? appLog
    log.error('request.defect', {
      requestId: res.locals.requestId,
      method: req.method,
      path: req.path,
      cause: Panic.is(err) ? err.cause : err
    })
    if (res.headersSent) {
      // Too late for a 500. Express's default handler closes the connection.
      next(err)
      return
    }
    res.status(500).json(failure('InternalError', 'Internal error'))
  }
