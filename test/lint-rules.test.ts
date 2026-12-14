import { join } from 'node:path'
import { ESLint, type Linter } from 'eslint'
import tseslint from 'typescript-eslint'
import { describe, expect, it } from 'vitest'

// The layer and module rules are what keep the structure in place, so they are tested like code.
// Each case lints one import as if it stood in the named file. The modules here are made up
// (billing and shipping), so the test does not depend on the modules the project has.

const ROOT = join(import.meta.dirname, '..')

type BoundaryRules = {
  LAYERS: Linter.Config[]
  APP_CODE: Linter.Config[]
  moduleBoundary: (name: string, modules: string[]) => Linter.Config
}
// A plain .js file without types, so it is loaded by path
const rules = (await import(join(ROOT, 'eslint.config.js'))) as BoundaryRules

const eslint = new ESLint({
  cwd: ROOT,
  overrideConfigFile: true,
  overrideConfig: [
    {
      files: ['**/*.ts'],
      languageOptions: { parser: tseslint.parser },
      plugins: { '@typescript-eslint': tseslint.plugin }
    },
    ...rules.LAYERS,
    ...['billing', 'shipping'].map((name) => rules.moduleBoundary(name, ['billing', 'shipping'])),
    ...rules.APP_CODE
  ]
})

const problems = async (file: string, code: string): Promise<string[]> => {
  const [result] = await eslint.lintText(code, { filePath: join(ROOT, file) })
  return (result?.messages ?? []).map((message) => message.message)
}

const importing = (source: string) => `import '${source}'\n`

describe('the layer rules', () => {
  it.each([
    ['domain/', 'express', 'src/modules/billing/domain/invoice.ts', 'Only http/ knows about HTTP.'],
    ['domain/', 'drizzle-orm', 'src/modules/billing/domain/invoice.ts', 'Only infra/ talks to the database.'],
    ['domain/', '@/shared/db/query', 'src/modules/billing/domain/invoice.ts', 'domain/ knows nothing about storage'],
    ['domain/', '../application/ports', 'src/modules/billing/domain/invoice.ts', 'domain/ imports no outer layer.'],
    ['domain/', '../infra/invoice-mapper', 'src/modules/billing/domain/invoice.ts', 'domain/ imports no outer layer.'],
    ['application/', 'pg', 'src/modules/billing/application/pay.ts', 'Only infra/ talks to the database.'],
    ['application/', '@/shared/db/client', 'src/modules/billing/application/pay.ts', 'Only infra/ knows how rows'],
    ['application/', '@/shared/db/transaction', 'src/modules/billing/application/pay.ts', 'Only infra/ knows how rows'],
    [
      'application/',
      '@/shared/http/envelope',
      'src/modules/billing/application/pay.ts',
      'Only http/ knows about HTTP.'
    ],
    ['application/', '../infra/invoice-repo.drizzle', 'src/modules/billing/application/pay.ts', 'no outer layer.'],
    ['application/', '../http/routes', 'src/modules/billing/application/pay.ts', 'no outer layer.'],
    ['infra/', 'express', 'src/modules/billing/infra/invoice-repo.drizzle.ts', 'Only http/ knows about HTTP.'],
    ['infra/', '../http/routes', 'src/modules/billing/infra/invoice-repo.drizzle.ts', 'infra/ never imports http/.'],
    ['http/', 'drizzle-orm', 'src/modules/billing/http/routes.ts', 'Only infra/ talks to the database.'],
    ['http/', '../infra/invoice-repo.drizzle', 'src/modules/billing/http/routes.ts', 'never infra/.'],
    ['shared/', '@/modules/billing/domain/invoice', 'src/shared/ids.ts', 'shared/ never imports a module.'],
    ['shared/', '@/container', 'src/shared/logger.ts', "shared/ never imports the app's wiring."]
  ])('stop %s from importing %s', async (_layer, source, file, message) => {
    expect((await problems(file, importing(source))).join('\n')).toContain(message)
  })

  it.each([
    ['domain/', 'better-result', 'src/modules/billing/domain/invoice.ts'],
    ['domain/', './values', 'src/modules/billing/domain/invoice.ts'],
    ['domain/', '@/shared/values', 'src/modules/billing/domain/invoice.ts'],
    ['application/', '../domain/invoice', 'src/modules/billing/application/pay.ts'],
    ['application/', '@/shared/db/query', 'src/modules/billing/application/ports.ts'],
    ['application/', '@/shared/db/corrupt-record', 'src/modules/billing/application/ports.ts'],
    ['infra/', 'drizzle-orm', 'src/modules/billing/infra/invoice-repo.drizzle.ts'],
    ['infra/', '../application/ports', 'src/modules/billing/infra/invoice-repo.drizzle.ts'],
    ['infra/', '@/shared/db/schema/billing', 'src/modules/billing/infra/invoice-repo.drizzle.ts'],
    ['infra/', '@/shared/db/transaction', 'src/modules/billing/infra/invoice-repo.drizzle.ts'],
    ['http/', 'express', 'src/modules/billing/http/routes.ts'],
    ['http/', '../application/use-cases', 'src/modules/billing/http/routes.ts'],
    ['http/', '@/shared/http/route', 'src/modules/billing/http/routes.ts']
  ])('let %s import %s', async (_layer, source, file) => {
    expect(await problems(file, importing(source))).toEqual([])
  })
})

describe('the module rules', () => {
  const ANOTHER_MODULE = 'A module never imports another module.'

  it.each([
    ['by alias', '@/modules/shipping/domain/parcel'],
    ['by relative path', '../../shipping/domain/parcel'],
    ['by a relative path that starts with ./', './../../shipping/domain/parcel'],
    ['by an alias that walks back into modules/', '@/modules/../modules/shipping/domain/parcel'],
    ['at its root', '@/modules/shipping']
  ])('stop a module from importing another module %s', async (_how, source) => {
    const found = await problems('src/modules/billing/application/pay.ts', importing(source))

    expect(found.join('\n')).toContain(ANOTHER_MODULE)
  })

  it("stop a module from reading another module's tables, or the file that exports every table", async () => {
    const file = 'src/modules/billing/infra/invoice-repo.drizzle.ts'

    expect((await problems(file, importing('@/shared/db/schema/shipping'))).join('\n')).toContain(
      "A module never reads another module's tables."
    )
    expect((await problems(file, importing('@/shared/db/schema'))).join('\n')).toContain(
      "Import this module's own tables from @/shared/db/schema/billing."
    )
    expect((await problems(file, importing('../../../shared/db/schema/index'))).join('\n')).toContain(
      "Import this module's own tables"
    )
  })

  it.each(['@/use-cases', '@/container', '@/app', '@/config', '../../../container', './../../../use-cases'])(
    "stop a module from importing the app's wiring: %s",
    async (source) => {
      const found = await problems('src/modules/billing/domain/invoice.ts', importing(source))

      expect(found.join('\n')).toContain("A module never imports the app's wiring.")
    }
  )

  it('let a module import its own files and shared code', async () => {
    const file = 'src/modules/billing/application/pay.ts'

    expect(await problems(file, importing('../domain/invoice'))).toEqual([])
    expect(await problems(file, importing('@/modules/billing/domain/invoice'))).toEqual([])
    expect(await problems(file, importing('@/shared/ports'))).toEqual([])
  })

  it('hold for a project with one module, which has no other module to name', async () => {
    const alone = new ESLint({
      cwd: ROOT,
      overrideConfigFile: true,
      overrideConfig: [
        {
          files: ['**/*.ts'],
          languageOptions: { parser: tseslint.parser },
          plugins: { '@typescript-eslint': tseslint.plugin }
        },
        rules.moduleBoundary('billing', ['billing'])
      ]
    })
    const lint = async (source: string) =>
      (await alone.lintText(importing(source), { filePath: join(ROOT, 'src/modules/billing/infra/repo.ts') }))[0]
        ?.messages ?? []

    expect(await lint('../domain/invoice')).toEqual([])
    expect(await lint('@/container')).toHaveLength(1)
  })
})

describe('the rules for app code', () => {
  it('stop app code from importing test code', async () => {
    const found = await problems('src/modules/billing/application/pay.ts', importing('../../../../test/builders'))

    expect(found.join('\n')).toContain('App code never imports from test/.')
  })

  it('stop a dynamic import, which the other rules cannot read', async () => {
    const found = await problems('src/app.ts', "export const load = () => import('@/modules/billing/domain/invoice')\n")

    expect(found.join('\n')).toContain('Use a static import.')
  })

  it('leave test files alone', async () => {
    expect(await problems('src/app.test.ts', importing('../test/builders'))).toEqual([])
  })
})
