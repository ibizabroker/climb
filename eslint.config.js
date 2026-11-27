import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';

const pureLayerMessage =
  'src/sim and src/level are pure: no three, DOM, render, or input imports.';

export default tseslint.config(
  { ignores: ['dist/', 'node_modules/', 'test-results/', 'playwright-report/'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['src/**/*.ts'],
    languageOptions: { globals: globals.browser },
  },
  {
    files: ['scripts/**/*.mjs', '*.config.{js,ts}'],
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
  },
  {
    files: ['src/sim/**/*.ts', 'src/level/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            { group: ['three', 'three/*'], message: pureLayerMessage },
            {
              group: [
                '**/render',
                '**/render/**',
                '**/input',
                '**/input/**',
                '**/debug',
                '**/debug/**',
              ],
              message: pureLayerMessage,
            },
          ],
        },
      ],
      'no-restricted-globals': [
        'error',
        ...[
          'window',
          'document',
          'navigator',
          'localStorage',
          'requestAnimationFrame',
          'performance',
        ].map((name) => ({ name, message: pureLayerMessage })),
      ],
    },
  },
);
