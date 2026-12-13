import { expect, it } from 'vitest';
import { pepperOf } from './runtime';

it('uses the dev pepper only for a local file database in development, off Vercel', () => {
  expect(pepperOf({})).toBe('umbo-local-pepper');
  expect(pepperOf({ STANDINGS_DB_URL: 'libsql://umbo.turso.io' })).toBeUndefined();
  expect(pepperOf({ VERCEL: '1' })).toBeUndefined();
  expect(pepperOf({ NODE_ENV: 'production' })).toBeUndefined();
  expect(pepperOf({ VERCEL: '1', STANDINGS_PEPPER: 'secret' })).toBe('secret');
});
