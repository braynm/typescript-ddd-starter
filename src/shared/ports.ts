export type LogFn = (msg: string, data?: Record<string, unknown>) => void

export interface Clock {
  now: () => Date
}

export interface Ids {
  next: () => string
}

export interface Logger {
  debug: LogFn
  info: LogFn
  warn: LogFn
  error: LogFn
  child: (bindings: Record<string, unknown>) => Logger
}
