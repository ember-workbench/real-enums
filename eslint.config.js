import js from '@eslint/js'
import emberTemplates from 'eslint-plugin-ember/configs/template-lint-migration'
import ember from 'eslint-plugin-ember/recommended'
import globals from 'globals'
import tseslint from 'typescript-eslint'

// The Ember example apps.
const emberExamples = ['examples/ember-*/{app,tests}/**/*.{ts,gts}']

export default tseslint.config(
  {
    ignores: [
      '**/dist/**',
      '**/*.d.ts',
      '.claude/**',
      // Standalone StackBlitz apps, each with its own tooling. Only the source of the Ember
      // apps is linted, for the Ember rules and the template rules.
      'examples/react-*/**',
      'examples/ember-*/*.{js,mjs,cjs}',
      'examples/ember-*/{config,public,dist,tmp}/**',
      'docs/**',
      // The site assembled for a local preview (CONTRIBUTING.md, The website).
      '_site/**',
      // The copy of the shared Workbench footer kit (workbench-footer.json).
      'scripts/workbench-footer/**',
      'scripts/release-kit/**',
      // The copy of buildIndex from the Scribe bundle (scripts/scribe-palette/sync.mjs).
      'scripts/scribe-palette/build-index.mjs',
      // Build output of the CLI: the copies of the adapters' source.
      'packages/cli/registry/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    rules: {
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
    },
  },
  {
    files: ['packages/*/src/**/*.{ts,gts}'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: "BinaryExpression > UnaryExpression[operator='typeof']",
          message: 'Check types with @sindresorhus/is (isString, isFunction, …), not typeof.',
        },
      ],
    },
  },
  {
    // Tests and build tooling are outside the publishable projects on purpose, so type-aware
    // linting is pointed at a project that includes them.
    files: [
      '*.config.ts',
      'eslint.config.js',
      'packages/*/tsup.config.ts',
      'packages/*/vitest.config.ts',
      'packages/*/tests/**/*.ts',
      'packages/*/tests/**/*.tsx',
      'scripts/*.mjs',
      'scripts/scribe-palette/*.mjs',
      // The Ember addon's entry points: plain JS that Ember's build loads.
      'packages/*/addon-main.cjs',
      'packages/*/app/**/*.js',
    ],
    languageOptions: {
      parserOptions: {
        projectService: false,
        project: './tsconfig.tools.json',
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
  {
    // ember-cli loads addon-main.cjs with require(), so it is CommonJS.
    files: ['packages/*/addon-main.cjs'],
    languageOptions: {
      sourceType: 'commonjs',
      globals: { require: 'readonly', module: 'writable', __dirname: 'readonly' },
    },
    rules: { '@typescript-eslint/no-require-imports': 'off' },
  },
  // The `recommended` rules of the plugin, and the rules of ember-template-lint.
  ...[ember.configs.base, ember.configs.gts, ...emberTemplates].map(config => ({
    ...config,
    files: emberExamples,
  })),
  {
    // `.gts` needs the Ember parser. These rules do not use type information.
    files: emberExamples,
    languageOptions: {
      parser: ember.parser,
      parserOptions: { projectService: false, project: null },
      globals: globals.browser,
    },
  },
  {
    files: ['scripts/*.mjs', 'scripts/scribe-palette/*.mjs'],
    languageOptions: {
      globals: { console: 'readonly', fetch: 'readonly', process: 'readonly' },
    },
  },
  {
    // The CLI is plain Node JS, and its copy engine (lib/, tests/copy-engine.test.mjs) is the
    // same file in each Ember Workbench library, so it is linted without a TypeScript project.
    files: ['packages/cli/**/*.mjs'],
    ...tseslint.configs.disableTypeChecked,
    languageOptions: {
      ...tseslint.configs.disableTypeChecked.languageOptions,
      globals: { console: 'readonly', process: 'readonly' },
    },
  },
)
