import { expect, it } from 'vitest';
import { isTransient, reasonText } from './format';

it('says plainly that a banned name can no longer post, and does not offer to try again', () => {
  expect(reasonText({ code: 'banned' })).toBe('This name can no longer post times.');
  expect(isTransient('banned')).toBe(false);
});

it('keeps only the busy and offline answers as worth sending again', () => {
  expect(['offline', 'unavailable', 'rate-limited', 'malformed', 'too-large', 'name-taken'].map((code) => isTransient(code as never))).toEqual([
    true,
    true,
    true,
    false,
    false,
    false,
  ]);
});
