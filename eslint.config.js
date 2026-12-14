import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import eslint from '@eslint/js'
import { defineConfig } from 'eslint/config'
import tseslint from 'typescript-eslint'

const DATABASE = ['drizzle-orm', 'drizzle-orm/*', 'pg']
const HTTP = ['express']
const shared = (...paths) => paths.flatMap((path) => [`@/shared/${path}`, `**/shared/${path}`])
// How rows are stored and written. application/ may still use the error types in shared/db, such as DbError.
const ROWS = shared('db/schema', 'db/schema/*', 'db/relations', 'db/client', 'db/transaction')
const SHARED_DB = shared('db', 'db/**')
const SHARED_HTTP = shared('http', 'http/**')

// Every folder in src/modules is a module. Read from disk, so a new module is covered without touching this file.
// A project that has deleted the example modules, and has none of its own yet, has no such folder.
const MODULES_DIR = join(import.meta.dirname, 'src/modules')
const MODULES = existsSync(MODULES_DIR)
  ? readdirSync(MODULES_DIR, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
  : []

// The files that wire the app together. They import every module, so whatever imports them does too.
const WIRING = ['container', 'use-cases', 'app', 'main', 'config', 'lifecycle', 'health'].join('|')

// A module never imports another module, by alias (@/modules/catalog/...) or by relative path (../../catalog/...).
// What it needs from one, it declares as a port in its own application/ports.ts, and src/use-cases.ts plugs
// the other module in. See "How modules talk to each other" in docs/modules.md.
// The same goes for tables: a module's infra/ reads its own schema file, never another module's, and never
// the barrel that exports them all.
// This uses typescript-eslint's copy of the rule, because a second no-restricted-imports block for the
// same files would replace the layer rules below instead of adding to them.
export const moduleBoundary = (name, modules = MODULES) => {
  const others = modules.filter((other) => other !== name).join('|')
  const patterns = [
    {
      regex: `^(@/|(\\./)*(\\.\\./)+)(${WIRING})$`,
      message: "A module never imports the app's wiring. The wiring imports the module."
    },
    {
      regex: '(^|/)shared/db/schema(/index)?$',
      message: `Import this module's own tables from @/shared/db/schema/${name}. The barrel holds every module's tables.`
    }
  ]
  if (others !== '') {
    patterns.push(
      {
        regex: `(^|/)modules/(${others})(/|$)|^(\\./)*(\\.\\./)+(${others})(/|$)`,
        message: 'A module never imports another module. Declare a port and wire it in src/use-cases.ts.'
      },
      {
        regex: `(^|/)shared/db/schema/(${others})$`,
        message: "A module never reads another module's tables. Declare a port and wire it in src/use-cases.ts."
      }
    )
  }
  return {
    files: [`src/modules/${name}/**/*.ts`],
    rules: { '@typescript-eslint/no-restricted-imports': ['error', { patterns }] }
  }
}

export const MODULE_BOUNDARIES = MODULES.map((name) => moduleBoundary(name))

const restrict = (...patterns) => ({
  'no-restricted-imports': ['error', { patterns }]
})

// The dependency rule: domain <- application <- infra and http. See docs/concepts.md.
export const LAYERS = [
  {
    files: ['src/modules/*/domain/**/*.ts'],
    rules: restrict(
      { group: DATABASE, message: 'Only infra/ talks to the database.' },
      { group: SHARED_DB, message: 'domain/ knows nothing about storage, not even its errors.' },
      { group: [...HTTP, ...SHARED_HTTP], message: 'Only http/ knows about HTTP.' },
      { group: ['**/application/**', '**/infra/**', '**/http/**'], message: 'domain/ imports no outer layer.' }
    )
  },
  {
    files: ['src/modules/*/application/**/*.ts'],
    rules: restrict(
      { group: DATABASE, message: 'Only infra/ talks to the database.' },
      { group: ROWS, message: 'Only infra/ knows how rows are stored.' },
      { group: [...HTTP, ...SHARED_HTTP], message: 'Only http/ knows about HTTP.' },
      { group: ['**/infra/**', '**/http/**'], message: 'application/ imports no outer layer.' }
    )
  },
  {
    files: ['src/modules/*/infra/**/*.ts'],
    rules: restrict(
      { group: [...HTTP, ...SHARED_HTTP], message: 'Only http/ knows about HTTP.' },
      { group: ['**/http/**'], message: 'infra/ never imports http/.' }
    )
  },
  {
    files: ['src/modules/*/http/**/*.ts'],
    rules: restrict(
      { group: DATABASE, message: 'Only infra/ talks to the database.' },
      { group: ROWS, message: 'Only infra/ knows how rows are stored.' },
      { group: ['**/infra/**'], message: 'http/ calls use cases, never infra/.' }
    )
  },
  {
    files: ['src/shared/**/*.ts'],
    rules: restrict(
      { group: ['**/modules/**'], message: 'shared/ never imports a module.' },
      {
        group: ['container', 'use-cases', 'app', 'main', 'config', 'lifecycle', 'health'].flatMap((file) => [
          `@/${file}`,
          `**/../${file}`
        ]),
        message: "shared/ never imports the app's wiring. It imports modules, so shared/ would too."
      }
    )
  }
]

// A separate rule again, for the same reason.
export const APP_CODE = [
  {
    files: ['src/**/*.ts'],
    ignores: ['src/**/*.test.ts'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: 'ImportDeclaration[source.value=/(^|\\/)test\\//]',
          message: 'App code never imports from test/. Only tests do.'
        },
        {
          selector: 'ImportExpression',
          message: 'Use a static import. The layer and module rules only read static ones.'
        }
      ]
    }
  }
]

export default defineConfig(
  {
    ignores: [
      'dist/',
      'coverage/',
      // Generated by drizzle-kit generate
      'drizzle/'
    ]
  },

  eslint.configs.recommended,
  tseslint.configs.recommendedTypeChecked,
  {
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname
      }
    },
    rules: {
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/no-misused-promises': 'error',
      '@typescript-eslint/await-thenable': 'error',
      // An import used only as a type must say `type`, so no module loads at runtime just for a type.
      // tsc catches the opposite case: a `type` import used as a value.
      '@typescript-eslint/consistent-type-imports': ['error', { fixStyle: 'inline-type-imports' }],
      // `import { type A }` still loads the module at runtime under verbatimModuleSyntax. This makes it `import type { A }`.
      '@typescript-eslint/no-import-type-side-effects': 'error',
      // Allows `declare global { namespace Express { ... } }`, which only adds types.
      // Namespaces that create runtime code stay banned, and erasableSyntaxOnly bans them too.
      '@typescript-eslint/no-namespace': ['error', { allowDeclarations: true }],
      '@typescript-eslint/no-unused-vars': [
        'error',
        {
          argsIgnorePattern: '^_',
          varsIgnorePattern: '^_',
          destructuredArrayIgnorePattern: '^_',
          ignoreRestSiblings: true
        }
      ]
    }
  },

  // Plain .js files (this config) are not in tsconfig.json, so skip the type-aware rules.
  {
    files: ['**/*.js'],
    extends: [tseslint.configs.disableTypeChecked]
  },

  ...LAYERS,
  ...MODULE_BOUNDARIES,

  ...APP_CODE
)
