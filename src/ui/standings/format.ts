import { timerText } from '../../render/hud';
import type { Reply } from '../../standings/client';
import type { Board, Device, ErrorCode, Score } from '../../standings/contract';
import { scoreSteps } from '../../standings/contract';

export const BOARD_NAMES: Readonly<Record<Board, string>> = {
  normal: 'Normal',
  gamer: 'Gamer',
};

const count = (n: number): string => n.toLocaleString('en-US');

export const timeText = (steps: number): string => timerText(steps);
export const totalText = (score: Score): string => timeText(scoreSteps(score));
export const rankText = (rank: number): string => `#${count(rank)}`;
export const placeText = (rank: number, of: number): string => `${rankText(rank)} of ${count(of)}`;
/** The day a run was taken, as the board shows it. */
export const dayText = (iso: string): string => iso.slice(0, 10);
export const deviceText = (device: Device): string => (device === 'phone' ? 'Phone' : 'Desktop');

/** Whether a failed send is worth trying again later. */
export const isTransient = (code: ErrorCode | 'offline'): boolean =>
  code === 'offline' || code === 'unavailable' || code === 'rate-limited';

const REASONS: Readonly<Record<ErrorCode | 'offline', string>> = {
  offline: 'You are offline.',
  unavailable: 'The standings cannot be reached right now.',
  'rate-limited': 'Too many tries. Wait a moment.',
  malformed: 'The standings could not read this climb.',
  'name-invalid': 'A name has 3 to 16 letters, numbers, spaces, - or _.',
  'name-taken': 'That name is taken. Try another.',
  'too-large': 'This climb is too big for the standings.',
  'too-long': 'This climb is too long for the standings.',
  'sim-mismatch': 'This climb was played on an older version of the game.',
  'unknown-player': 'The standings do not know this name. Enter your keep-my-name code.',
};

export function reasonText(error: Extract<Reply<unknown, ErrorCode>, { ok: false }>['error']): string {
  const base = REASONS[error.code];
  return error.code === 'rate-limited' && error.retryAfterS ? `Too many tries. Wait ${error.retryAfterS} seconds.` : base;
}
