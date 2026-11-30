import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';

const pureLayerMessage =
  'src/sim, src/level, src/rig, and src/art are pure: no three, DOM, render, input, or audio imports.';

const pureLayerPatterns = [
  { group: ['three', 'three/*'], message: pureLayerMessage },
  {
    group: [
      '../main',
      '**/main',
      '**/render',
      '**/render/**',
      '**/input',
      '**/input/**',
      '**/debug',
      '**/debug/**',
      '**/audio',
      '**/audio/**',
    ],
    message: pureLayerMessage,
  },
];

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
    files: ['src/{sim,level,rig,art}/**/*.{ts,mts,cts,js,mjs}'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: 'ImportExpression',
          message: `${pureLayerMessage} Dynamic import() is banned here.`,
        },
      ],
      'no-restricted-imports': ['error', { patterns: pureLayerPatterns }],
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
  {
    files: ['src/{sim,level}/**/*.{ts,mts,cts,js,mjs}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            ...pureLayerPatterns,
            {
              group: ['**/rig', '**/rig/**', '**/art', '**/art/**'],
              message: 'The simulation never reads the rig or the art: the rig reads the simulation.',
            },
          ],
        },
      ],
    },
  },
);
