import type { LogFn, Logger } from './ports'

// config.ts builds its LOG_LEVEL enum from this list, so shared/ never imports config.ts.
export const LOG_LEVELS = ['debug', 'info', 'warn', 'error'] as const
export type LogLevel = (typeof LOG_LEVELS)[number]

const RANK: Record<LogLevel, number> = { debug: 10, info: 20, warn: 30, error: 40 }

// A value under a key that matches never reaches a log, at any depth.
// A key matches if it contains one of the words, in any case, so JWT_SECRET and x-auth-token match too.
// detail is Postgres's: for a failed NOT NULL or unique constraint it repeats the row's values, customer data included.
export const DEFAULT_REDACT = /authorization|cookie|password|secret|token|detail/i

export type ConsoleLoggerOptions = {
  level: LogLevel
  bindings?: Record<string, unknown>
  write?: (line: string) => void
  // Replaces DEFAULT_REDACT. An app that logs personal data lists its own keys too,
  // such as new RegExp(`${DEFAULT_REDACT.source}|email|phone`, 'i').
  redact?: RegExp
}

// JSON.stringify calls the replacer for every key, nested ones too.
const makeReplacer = (redact: RegExp) => {
  // With the g or y flag, test() remembers where it stopped, and would miss every second matching key
  const sensitive = new RegExp(redact.source, redact.flags.replace(/[gy]/g, ''))
  return (key: string, value: unknown): unknown => {
    if (value !== undefined && sensitive.test(key)) return '**redacted**'
    // JSON.stringify turns an Error into {}. Keep its name, message, stack and cause instead,
    // plus its own fields, such as the code of a pg error.
    return value instanceof Error
      ? { ...value, name: value.name, message: value.message, stack: value.stack, cause: value.cause }
      : value
  }
}

export const makeConsoleLogger = (opts: ConsoleLoggerOptions): Logger => {
  const write = opts.write ?? ((line: string) => console.log(line))
  const bindings = opts.bindings ?? {}
  const replacer = makeReplacer(opts.redact ?? DEFAULT_REDACT)

  // A cycle or a BigInt makes JSON.stringify throw. A logger must never throw, so write what is safe.
  const toLine = (entry: { level: LogLevel; msg: string }): string => {
    try {
      return JSON.stringify(entry, replacer)
    } catch (error) {
      return JSON.stringify({ level: entry.level, msg: entry.msg, logError: String(error) })
    }
  }

  const emit =
    (level: LogLevel): LogFn =>
    (msg, data = {}) => {
      if (RANK[level] < RANK[opts.level]) return
      // level and msg come first and are set last, so data with a key of the same name cannot replace them
      write(toLine(Object.assign({ level, msg }, bindings, data, { level, msg })))
    }

  return {
    debug: emit('debug'),
    info: emit('info'),
    warn: emit('warn'),
    error: emit('error'),
    child: (more) => makeConsoleLogger({ ...opts, bindings: { ...bindings, ...more } })
  }
}
