import { timerText } from '../../render/hud';
import type { Reply } from '../../standings/client';
import type { Board, Device, ErrorCode, Score } from '../../standings/contract';
import { scoreSteps } from '../../standings/contract';
import { NAME_MAX, NAME_MIN, type NameFault } from '../../standings/identity';

export const BOARD_NAMES: Readonly<Record<Board, string>> = { normal: 'Normal', gamer: 'Gamer' };

const count = (n: number): string => n.toLocaleString('en-US');

export const timeText = (steps: number): string => timerText(steps);
export const totalText = (score: Score): string => timeText(scoreSteps(score));
export const rankText = (rank: number): string => `#${count(rank)}`;
export const placeText = (rank: number, of: number): string => `${rankText(rank)} of ${count(of)}`;
/** The day a run was taken, as the board shows it. */
export const dayText = (iso: string): string => iso.slice(0, 10);
export const deviceText = (device: Device): string => (device === 'phone' ? 'Phone' : 'Desktop');

/** Whether a failed send is worth trying again later. */
/** The codes the browser gives itself, besides the server's. */
export type LocalCode = 'offline' | 'unsupported';

export const isTransient = (code: ErrorCode | LocalCode): boolean => code === 'offline' || code === 'unavailable' || code === 'rate-limited';

const REASONS: Readonly<Record<ErrorCode | LocalCode, string>> = {
  offline: 'You are offline.',
  unsupported: 'This browser cannot send climbs to the standings. Try a newer one.',
  unavailable: 'The standings cannot be reached right now.',
  'rate-limited': 'Too many tries. Wait a moment.',
  malformed: 'The standings could not read this climb.',
  'name-invalid': `A name has ${NAME_MIN} to ${NAME_MAX} letters, numbers, spaces, - or _.`,
  'name-taken': 'That name is taken. Try another.',
  'too-large': 'This climb is too big for the standings.',
  banned: 'This name can no longer post times.',
  'unknown-player': 'The standings do not know this name. Enter your keep-my-name code.',
};

export function reasonText(error: Extract<Reply<unknown, ErrorCode>, { ok: false }>['error']): string {
  const base = REASONS[error.code];
  return error.code === 'rate-limited' && error.retryAfterS ? `Too many tries. Wait ${error.retryAfterS} seconds.` : base;
}

const NAME_FAULTS: Readonly<Record<NameFault, string>> = {
  'too-long': `At most ${NAME_MAX} characters.`,
  'too-short': `At least ${NAME_MIN} characters.`,
  hidden: 'That name has a hidden or control character.',
  characters: 'Only letters, numbers, spaces, - and _.',
  'no-letter': 'A name needs a letter or a number.',
  'lone-mark': 'An accent or mark goes on a letter, not at the start or on a space, - or _.',
  marks: 'At most 4 marks on one letter.',
};

export const nameFaultText = (fault: NameFault): string => NAME_FAULTS[fault];
