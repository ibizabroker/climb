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

const noDynamicImport = { selector: 'ImportExpression', message: `${pureLayerMessage} Dynamic import() is banned here.` };

/** The standings files run in the Pages Function, in the dev server and in the admin script under Node, and the last finds a relative import only by its full name. */
const fullNames = ['ImportDeclaration', 'ExportNamedDeclaration', 'ExportAllDeclaration'].map((node) => ({
  selector: `${node}[source.value=/^[.]/]:not([source.value=/[.]js$/])`,
  message: 'The standings files also load under plain Node ESM: end a relative import in .js, or /index.js for a folder.',
}));
const functionFiles = ['server/**/*.ts', 'functions/**/*.ts', 'src/standings/{contract,identity,verify}.ts', 'src/store/{save,climbs}.ts'];

const browserOnly = ['window', 'document', 'navigator', 'localStorage', 'requestAnimationFrame', 'performance'];

const serverMessage =
  'The standings server, and the standings modules it shares with the game, run in Node: no three and no browser globals.';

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
      'no-restricted-syntax': ['error', noDynamicImport],
      'no-restricted-imports': ['error', { patterns: pureLayerPatterns }],
      'no-restricted-globals': [
        'error',
        ...browserOnly.map((name) => ({ name, message: pureLayerMessage })),
      ],
    },
  },
  {
    files: ['server/**/*.ts', 'functions/**/*.ts'],
    languageOptions: { globals: globals.node },
  },
  {
    files: ['server/**/*.ts', 'functions/**/*.ts', 'src/standings/{contract,identity,verify}.ts'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [{ group: ['three', 'three/*'], message: serverMessage }] }],
      'no-restricted-globals': ['error', ...browserOnly.map((name) => ({ name, message: serverMessage }))],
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
  {
    files: functionFiles,
    ignores: ['**/*.test.ts'],
    rules: { 'no-restricted-syntax': ['error', ...fullNames] },
  },
  {
    files: ['src/{sim,level}/**/*.ts'],
    ignores: ['**/*.test.ts'],
    rules: { 'no-restricted-syntax': ['error', noDynamicImport, ...fullNames] },
  },
);
