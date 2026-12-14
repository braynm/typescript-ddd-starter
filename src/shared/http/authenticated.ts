import type { RequestHandler } from 'express'
import { failure } from './envelope'
import type { LoadPrincipal } from '@/shared/access/load-principal'
import type { Principal, Unauthenticated } from '@/shared/access/principal'

// Types what authenticated puts on res.locals. Only routes behind authenticated have it, so it can be missing.
declare global {
  namespace Express {
    interface Locals {
      principal?: Principal
    }
  }
}

// Lets a request through only with a valid token, and puts the caller's Principal on res.locals.
// Every Unauthenticated gets the same 401, and the reason goes only to the log.
export const authenticated =
  (load: LoadPrincipal): RequestHandler =>
  async (req, res, next) => {
    const result = await load(req.get('authorization'))
    if (result.isOk()) {
      res.locals.principal = result.value
      next()
      return
    }
    // This stops compiling when loadPrincipal gains another error, such as a DbError from a membership check.
    // Pass that one to next(), so it becomes a 500: an outage is not the caller's fault.
    const error: Unauthenticated = result.error
    res.locals.log.info('auth.rejected', { reason: error.message })
    // Names the scheme to use (RFC 6750). No error code, so a missing token and a bad one look the same.
    res.set('www-authenticate', 'Bearer').status(401).json(failure('Unauthenticated', 'Authentication required'))
  }
