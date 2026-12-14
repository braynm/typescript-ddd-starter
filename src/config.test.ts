import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { PLACEHOLDER_JWT_SECRET, loadConfig } from './config'

const errorMessage = (run: () => unknown): string => {
  try {
    run()
  } catch (e) {
    return (e as Error).message
  }
  throw new Error('expected it to throw')
}

const SECRET = 'a-secret-that-is-at-least-32-characters-long'

const validEnv = {
  DATABASE_URL: 'postgres://postgres:postgres@localhost:5432/app',
  JWT_SECRET: SECRET,
  JWT_ISSUER: 'an-identity-provider',
  JWT_AUDIENCE: 'this-api'
}

// The example file as an environment: one NAME=value per line, comments left out
const exampleEnv = (): Record<string, string> =>
  Object.fromEntries(
    readFileSync(new URL('../.env.example', import.meta.url), 'utf8')
      .split('\n')
      .filter((line) => line.includes('=') && !line.startsWith('#'))
      .map((line) => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1)])
  )

describe('loadConfig', () => {
  it('turns a valid environment into typed config', () => {
    expect(
      loadConfig({ ...validEnv, PORT: '8080', DATABASE_POOL_MAX: '4', LOG_LEVEL: 'warn', JWT_MAX_AGE_SECONDS: '3600' })
    ).toEqual({
      PORT: 8080,
      DATABASE_URL: 'postgres://postgres:postgres@localhost:5432/app',
      DATABASE_POOL_MAX: 4,
      LOG_LEVEL: 'warn',
      JWT_SECRET: SECRET,
      JWT_ISSUER: 'an-identity-provider',
      JWT_AUDIENCE: 'this-api',
      JWT_MAX_AGE_SECONDS: 3600
    })
  })

  it('fills in the defaults', () => {
    const config = loadConfig(validEnv)
    expect(config.PORT).toBe(3000)
    expect(config.LOG_LEVEL).toBe('info')
    expect(config.DATABASE_POOL_MAX).toBe(10)
    expect(config.JWT_MAX_AGE_SECONDS).toBe(24 * 60 * 60)
  })

  it('ignores variables it does not know, like PATH', () => {
    expect(loadConfig({ ...validEnv, PATH: '/usr/bin' })).not.toHaveProperty('PATH')
  })

  it.each(['0', '-5', '65536', '3.5', 'abc'])('rejects PORT=%s', (port) => {
    expect(() => loadConfig({ ...validEnv, PORT: port })).toThrow(/PORT/)
  })

  it('lists every problem in one error', () => {
    const message = errorMessage(() => loadConfig({ PORT: 'abc' }))
    expect(message).toContain('DATABASE_URL')
    expect(message).toContain('PORT')
    expect(message).toContain('JWT_SECRET')
    expect(message).toContain('JWT_ISSUER')
    expect(message).toContain('JWT_AUDIENCE')
  })

  it.each(['', 'short', 'x'.repeat(31)])(
    'rejects a JWT_SECRET of %j, which is too short to sign HS256 tokens safely',
    (secret) => {
      expect(errorMessage(() => loadConfig({ ...validEnv, JWT_SECRET: secret }))).toContain('JWT_SECRET')
    }
  )

  it('rejects the placeholder secret from the example file, which anyone can read', () => {
    const message = errorMessage(() => loadConfig({ ...validEnv, JWT_SECRET: PLACEHOLDER_JWT_SECRET }))

    expect(message).toContain('JWT_SECRET')
    expect(message).toContain('openssl rand -base64 48')
  })

  it('knows the placeholder the example file really ships with', () => {
    expect(exampleEnv().JWT_SECRET).toBe(PLACEHOLDER_JWT_SECRET)
  })

  it('loads the example file as it is, once the secret is replaced', () => {
    expect(() => loadConfig({ ...exampleEnv(), JWT_SECRET: SECRET })).not.toThrow()
  })

  it('never prints a value', () => {
    const message = errorMessage(() =>
      loadConfig({ ...validEnv, LOG_LEVEL: 'super-secret-value', JWT_SECRET: 'hunter2' })
    )
    expect(message).toContain('LOG_LEVEL')
    expect(message).not.toContain('super-secret-value')
    expect(message).not.toContain('hunter2')
  })
})
