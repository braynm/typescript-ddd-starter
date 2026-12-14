import { Result, type Result as ResultT } from 'better-result'
import type { Request, RequestHandler } from 'express'
import { z } from 'zod'
import { failure, success, type FieldError } from './envelope'
import type { Principal } from '@/shared/access/principal'
import { ValidationError } from '@/shared/result/parse'

type Tagged = Readonly<{ _tag: string; message: string }>

// The status of each error that shared code returns. A module spreads it into its own table and adds its errors.
export const SHARED_STATUS = {
  ValidationError: 400,
  CorruptRecord: 500,
  DbError: 500
} as const

// One status for each error tag. A table that misses a tag the route can return fails to compile.
export type StatusTable<E extends Tagged> = Readonly<Record<E['_tag'], number>>

export type RouteSpec<I, O, E extends Tagged> = Readonly<{
  // Reads the request's input, from its params, query, and body
  parse: (req: Request) => ResultT<I, ValidationError>
  // Runs the use case for the caller
  run: (principal: Principal, input: I) => Promise<ResultT<O, E>>
  // Shapes the use case's output as the response's data
  toData: (output: O) => unknown
  // 201 for a route that creates something. 200 when left out.
  okStatus?: 200 | 201
}>

// For a route that reads both the path and the body. Each is parsed with its own schema, and every wrong
// field is reported at once. A field keeps the same path on every route: id, never params.id.
export const paramsAndBody = <P extends z.ZodType, B extends z.ZodType>(
  req: Request,
  Params: P,
  Body: B
): ResultT<{ params: z.output<P>; body: z.output<B> }, ValidationError> => {
  const params = Params.safeParse(req.params)
  const body = Body.safeParse(req.body)
  if (params.success && body.success) return Result.ok({ params: params.data, body: body.data })

  const issues = [...(params.error?.issues ?? []), ...(body.error?.issues ?? [])]
  return Result.err(new ValidationError({ issues, message: z.prettifyError({ issues }) }))
}

const toFieldErrors = (error: ValidationError): FieldError[] =>
  error.issues.map((issue) => ({ path: issue.path.map(String).join('.'), message: issue.message }))

// For a route behind authenticated(): parse, run, then answer in the envelope with the error's status.
// A 5xx never shows its message to the caller. It goes to the log, with its cause.
export const route =
  <I, O, E extends Tagged>(status: StatusTable<E | ValidationError>, spec: RouteSpec<I, O, E>): RequestHandler =>
  async (req, res) => {
    const { principal } = res.locals
    if (principal === undefined) {
      throw new Error(`No principal for ${req.method} ${req.path}. Mount the route behind authenticated().`)
    }

    const input = spec.parse(req)
    const result = input.isOk() ? await spec.run(principal, input.value) : input
    if (result.isOk()) {
      res.status(spec.okStatus ?? 200).json(success(spec.toData(result.value)))
      return
    }

    const error = result.error
    // Inside this generic function TypeScript sees _tag only as a string. status covers every tag of E, so this is safe.
    const code = status[error._tag as (E | ValidationError)['_tag']]
    if (code >= 500) {
      // The error's own fields go in too, such as the table and id of a CorruptRecord
      res.locals.log.error('request.failed', {
        ...error,
        error: error._tag,
        message: error.message,
        cause: 'cause' in error ? error.cause : undefined
      })
      res.status(code).json(failure('InternalError', 'Internal error'))
      return
    }
    res
      .status(code)
      .json(
        error instanceof ValidationError
          ? failure('ValidationError', 'Invalid input', toFieldErrors(error))
          : failure(error._tag, error.message)
      )
  }
