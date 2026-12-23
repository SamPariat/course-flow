// @ts-check
import js from '@eslint/js';
import comments from '@eslint-community/eslint-plugin-eslint-comments/configs';
import react from '@eslint-react/eslint-plugin';
import next from '@next/eslint-plugin-next';
import query from '@tanstack/eslint-plugin-query';
import { defineConfig, globalIgnores } from 'eslint/config';
import { createTypeScriptImportResolver } from 'eslint-import-resolver-typescript';
import tailwind from 'eslint-plugin-better-tailwindcss';
import boundaries from 'eslint-plugin-boundaries';
import i18next from 'eslint-plugin-i18next';
import { flatConfigs as importConfigs } from 'eslint-plugin-import-x';
import a11y from 'eslint-plugin-jsx-a11y-x';
import reactHooks from 'eslint-plugin-react-hooks';
import regexp from 'eslint-plugin-regexp';
import { configs as sonarConfigs } from 'eslint-plugin-sonarjs';
import unicorn from 'eslint-plugin-unicorn';
import globals from 'globals';
import typescript from 'typescript-eslint';

const WEB = 'apps/web/src';
const TSCONFIGS = ['tsconfig.json', 'apps/*/tsconfig.json', 'tools/*/tsconfig.json', 'tests/*/tsconfig.json'];
const SCRIPTS = ['**/*.{ts,tsx,mts,js,mjs}'];

/** What each folder of the website may import. Anything not listed is refused. */
const layers = [
  { from: 'app', to: ['view', 'shared-ui', 'shared-core', 'shared-i18n', 'shared-providers'] },
  { from: 'view', to: ['view', 'viewmodel', 'shared-ui'] },
  { from: 'viewmodel', to: ['viewmodel', 'model', 'shared-core', 'shared-providers'] },
  { from: 'model', to: ['model', 'shared-core'] },
  { from: 'shared-i18n', to: ['shared-i18n', 'shared-providers', 'messages'] },
  { from: 'shared-ui', to: ['shared-ui'] },
  { from: 'shared-core', to: ['shared-core'] },
  { from: 'shared-providers', to: ['shared-providers', 'shared-core', 'model'] },
];

/** Selectors for `no-restricted-syntax`, which each file can only have one list of. */
const noEnums = { selector: 'TSEnumDeclaration', message: 'Use a union of strings.' };
const noClientDirective = {
  selector: 'Program > ExpressionStatement[directive="use client"]',
  message: 'Pages and layouts stay on the server. Move the interactive part into a leaf view.',
};
const classesOnly = ['FunctionDeclaration', 'VariableDeclaration'].map((declaration) => ({
  selector: `ExportNamedDeclaration > ${declaration}`,
  message: 'Models and API clients export classes and types only.',
}));

export default defineConfig(
  globalIgnores([
    'legacy',
    'data',
    'apps/api',
    '**/node_modules',
    '**/.next',
    '**/out',
    '**/dist',
    '**/coverage',
    '**/next-env.d.ts',
    '**/*.gen.ts',
    '**/*.d.json.ts',
    'tests/**/{report,results}',
  ]),
  { linterOptions: { reportUnusedDisableDirectives: 'error', reportUnusedInlineConfigs: 'error' } },
  {
    files: SCRIPTS,
    extends: [
      js.configs.recommended,
      typescript.configs.strictTypeChecked,
      typescript.configs.stylisticTypeChecked,
      importConfigs.recommended,
      importConfigs.typescript,
      sonarConfigs.recommended,
      unicorn.configs.recommended,
      regexp.configs['flat/recommended'],
      comments.recommended,
    ],
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    settings: {
      'import-x/resolver-next': [
        createTypeScriptImportResolver({ project: TSCONFIGS, noWarnOnMultipleProjects: true }),
      ],
    },
    rules: {
      // The compiler's own strictness, made total.
      '@typescript-eslint/consistent-type-assertions': ['error', { assertionStyle: 'never' }],
      '@typescript-eslint/consistent-type-exports': 'error',
      '@typescript-eslint/consistent-type-imports': ['error', { fixStyle: 'inline-type-imports' }],
      '@typescript-eslint/default-param-last': 'error',
      '@typescript-eslint/explicit-member-accessibility': 'error',
      '@typescript-eslint/explicit-module-boundary-types': 'off', // Components: the inferred JSX type is right.
      '@typescript-eslint/method-signature-style': ['error', 'method'],
      '@typescript-eslint/no-import-type-side-effects': 'error',
      '@typescript-eslint/no-loop-func': 'error',
      '@typescript-eslint/no-shadow': 'error',
      '@typescript-eslint/no-unsafe-type-assertion': 'error',
      '@typescript-eslint/no-useless-empty-export': 'error',
      '@typescript-eslint/prefer-readonly': 'error',
      '@typescript-eslint/promise-function-async': 'error',
      '@typescript-eslint/require-array-sort-compare': 'error',
      '@typescript-eslint/strict-boolean-expressions': ['error', { allowNullableObject: false, allowNumber: false }],
      '@typescript-eslint/switch-exhaustiveness-check': [
        'error',
        { allowDefaultCaseForExhaustiveSwitch: false, considerDefaultExhaustiveForUnions: false },
      ],

      '@eslint-community/eslint-comments/no-unlimited-disable': 'error',
      '@eslint-community/eslint-comments/require-description': 'error',

      'arrow-body-style': 'error',
      eqeqeq: 'error',
      'no-alert': 'error',
      'no-console': 'error',
      'no-param-reassign': ['error', { props: true }],
      'no-restricted-syntax': ['error', noEnums],
      'object-shorthand': 'error',
      'prefer-template': 'error',

      'import-x/first': 'error',
      'import-x/no-cycle': 'error',
      'import-x/no-default-export': 'error',
      'import-x/no-extraneous-dependencies': 'error',
      'import-x/no-mutable-exports': 'error',
      'import-x/no-relative-packages': 'error',
      'import-x/no-self-import': 'error',
      'import-x/no-useless-path-segments': 'error',
      'import-x/order': [
        'error',
        {
          alphabetize: { order: 'asc', caseInsensitive: true },
          groups: ['builtin', 'external', 'internal', 'parent', 'sibling', 'index'],
          'newlines-between': 'always',
          pathGroups: [{ pattern: '@/**', group: 'internal' }],
        },
      ],

      // Only rules of taste are off, each because it fights another tool here.
      'unicorn/consistent-class-member-order': 'off', // We put helpers below the method that uses them.
      'unicorn/import-style': 'off', // Named imports everywhere, `node:path` included.
      'unicorn/max-nested-calls': 'off', // A Zod schema is nested calls.
      'unicorn/no-asterisk-prefix-in-documentation-comments': 'off', // The usual JSDoc look.
      'unicorn/no-null': 'off', // JSON, the DOM and React all speak null.
      'unicorn/number-literal-case': 'off', // Prettier writes hexadecimal in lower case.
      'unicorn/name-replacements': 'off', // `props`, `ref` and `params` are the words React uses.
      'unicorn/single-line-block-comment-style': 'off', // One-line JSDoc is easier to scan.
    },
  },
  {
    files: [`${WEB}/**/*.{ts,tsx}`],
    extends: [
      react.configs['strict-type-checked'],
      reactHooks.configs.flat['recommended-latest'],
      a11y.configs.strict,
      next.configs['core-web-vitals'],
      query.configs['flat/recommended-strict'],
      tailwind.configs['correctness-error'],
    ],
    plugins: { boundaries, i18next },
    languageOptions: { globals: globals.browser },
    settings: {
      next: { rootDir: 'apps/web' },
      'better-tailwindcss': { cwd: 'apps/web', entryPoint: 'src/app/index.css' },
      // The boundaries plugin still reads the older setting. Without it, every import counts as unknown.
      'import/resolver': { typescript: { project: TSCONFIGS, noWarnOnMultipleProjects: true } },
      'boundaries/elements': [
        { type: 'app', pattern: `${WEB}/app` },
        { type: 'view', pattern: `${WEB}/features/*/view`, capture: ['feature'] },
        { type: 'viewmodel', pattern: `${WEB}/features/*/viewmodel`, capture: ['feature'] },
        { type: 'model', pattern: `${WEB}/features/*/model`, capture: ['feature'] },
        { type: 'messages', pattern: 'apps/web/messages' },
        { type: 'shared-i18n', pattern: `${WEB}/shared/i18n` },
        { type: 'shared-ui', pattern: `${WEB}/shared/ui` },
        { type: 'shared-providers', pattern: `${WEB}/shared/providers` },
        { type: 'shared-core', pattern: `${WEB}/shared/{api,config,logging}` },
      ],
    },
    rules: {
      // `dark` switches the theme on. It is a marker, not a Tailwind class.
      'better-tailwindcss/no-unknown-classes': ['error', { ignore: ['^dark$'] }],
      // Every text people read is in `messages/`, so another language is a matter of translating files.
      'i18next/no-literal-string': ['error', { mode: 'jsx-only' }],
      'boundaries/no-unknown-files': 'error',
      'boundaries/no-unknown-dependencies': 'error',
      'boundaries/dependencies': [
        'error',
        {
          default: 'disallow',
          policies: layers.map(({ from, to }) => ({
            from: { element: { type: from } },
            allow: { to: { element: { types: to } } },
          })),
        },
      ],
    },
  },
  {
    // Views draw. They never fetch, validate or keep server data themselves.
    files: [`${WEB}/features/*/view/**`, `${WEB}/shared/ui/**`],
    rules: {
      '@typescript-eslint/no-restricted-imports': [
        'error',
        {
          paths: ['axios', '@tanstack/react-query', 'zod'].map((name) => ({
            name,
            message: 'Views get everything from their view model.',
          })),
        },
      ],
    },
  },
  {
    files: [`${WEB}/features/*/model/**/*.ts`, `${WEB}/shared/{api,logging}/**/*.ts`],
    ignores: ['**/*.test.ts'],
    rules: { 'no-restricted-syntax': ['error', noEnums, ...classesOnly] },
  },
  {
    files: [`${WEB}/app/**/{page,layout,not-found}.tsx`],
    rules: { 'no-restricted-syntax': ['error', noEnums, noClientDirective] },
  },
  {
    // The framework or tool looks for the default export of these files.
    files: [
      `${WEB}/app/**/{page,layout,not-found,robots,sitemap}.{ts,tsx}`,
      `${WEB}/shared/i18n/request.ts`,
      '**/*.config.{ts,mjs}',
    ],
    rules: { 'import-x/no-default-export': 'off' },
  },
  {
    files: ['**/*.config.{ts,mjs}', 'tools/**', 'tests/**'],
    languageOptions: { globals: globals.node },
  },
  {
    // Plugins are read as `plugin.configs.…`, which is how each of them documents it.
    files: ['eslint.config.mjs'],
    rules: { 'import-x/default': 'off', 'import-x/no-named-as-default-member': 'off' },
  },
  {
    // Tests put a feature together themselves, and their stand-ins often have nothing to wait for.
    files: ['**/*.test.{ts,tsx}'],
    rules: {
      '@typescript-eslint/no-restricted-imports': 'off',
      '@typescript-eslint/require-await': 'off',
      'boundaries/dependencies': 'off',
      'i18next/no-literal-string': 'off',
      'unicorn/consistent-boolean-name': 'off', // It takes a mock that answers `true` for a boolean.
    },
  },
  {
    // Browser tests hand functions to the page, where `document` exists, and call the pinned tools by name.
    files: ['tests/**/*.ts'],
    rules: { 'sonarjs/no-os-command-from-path': 'off', 'unicorn/isolated-functions': 'off' },
  },
  {
    // Command-line programs print, and exit with a status.
    files: ['tools/**/*.ts'],
    rules: { 'no-console': 'off' },
  },
);
