// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createMockClient, type MockClient, type SeedRow } from '../../standings/mock-client';
import { SIM_VERSION, UPLOAD_VERSION, type Board, type PlayerKey, type PlayerName, type RunUpload } from '../../standings/contract';
import { CLIMBS_STORAGE_KEY } from '../../store/climbs';
import { loadRecord, saveRecord, STANDINGS_STORAGE_KEY } from '../../store/standings';
import { createStandingsScreens, type StandingsScreens } from './screens';

const KEY = 'UMBO-7QK2-M9XF' as PlayerKey;
const POLL_MS = 1000;
const STEPS = 120;

let root: HTMLElement;
let client: MockClient;
let screens: StandingsScreens;
let coarse = false;
let listeners: [string, EventListener, AddEventListenerOptions | boolean | undefined][];

const rows = (count: number, board: Board = 'normal'): SeedRow[] =>
  Array.from({ length: count }, (_, i) => ({
    board,
    name: `Climber ${String(i + 1).padStart(3, '0')}` as PlayerName,
    score: { splits: [(100 + i) * STEPS, 200 * STEPS, 300 * STEPS] as const, deaths: i % 7, collectibles: 10 },
    device: i % 2 ? 'phone' : 'desktop',
    at: `2026-12-${String((i % 28) + 1).padStart(2, '0')}T10:00:00.000Z`,
  }));

/** A run that is slower than every seeded row, unless `seconds` says otherwise. */
const run = (mode: Board = 'normal', seconds = 900): RunUpload => ({
  v: UPLOAD_VERSION,
  sim: SIM_VERSION,
  claimed: { splits: [(seconds / 3) * STEPS, (seconds / 3) * STEPS, (seconds / 3) * STEPS], deaths: 4, collectibles: 12 },
  chain: { mode, first: [], rest: [] },
});

const open = (seed: SeedRow[] = [], pollMs = POLL_MS): void => {
  client = createMockClient(seed);
  screens = createStandingsScreens({ root, client, sound: () => {}, pollMs });
};
const q = <T extends Element = HTMLElement>(selector: string): T | null => root.querySelector<T>(selector);
const all = (selector: string): HTMLElement[] => [...root.querySelectorAll<HTMLElement>(selector)];
const text = (selector: string): string => q(selector)?.textContent ?? '';
const button = (label: string): HTMLElement => {
  const found = all('button').find((node) => node.textContent === label && !node.hidden);
  if (!found) throw new Error(`no button "${label}" in ${all('button').map((node) => node.textContent)}`);
  return found;
};
const settle = async (): Promise<void> => {
  for (let i = 0; i < 6; i++) await Promise.resolve();
  await vi.advanceTimersByTimeAsync(0);
};
const press = (code: string, target: EventTarget = document.body): KeyboardEvent => {
  const event = new KeyboardEvent('keydown', { code, bubbles: true, cancelable: true });
  target.dispatchEvent(event);
  return event;
};
const type = (name: string): void => {
  const input = q<HTMLInputElement>('.st-input');
  if (!input) throw new Error('no name field');
  input.value = name;
};
const addMyClimb = async (name: string): Promise<void> => {
  type(name);
  button('Add my climb').click();
  await settle();
};

beforeEach(() => {
  vi.useFakeTimers();
  listeners = [];
  const add = window.addEventListener.bind(window);
  vi.spyOn(window, 'addEventListener').mockImplementation((type, listener, options) => {
    listeners.push([type, listener as EventListener, options]);
    add(type, listener, options);
  });
  coarse = false;
  window.matchMedia = ((query: string) => ({
    matches: query.includes('coarse') && coarse,
    media: query,
    addEventListener() {},
    removeEventListener() {},
  })) as unknown as typeof window.matchMedia;
  localStorage.clear();
  root = document.createElement('div');
  document.body.append(root);
});

afterEach(() => {
  for (const [type, listener, options] of listeners) window.removeEventListener(type, listener, options);
  vi.restoreAllMocks();
  vi.useRealTimers();
  root.remove();
});

it('asks a first-time player with a run to add the climb, with its time, deaths and collectibles', () => {
  open(rows(5));
  screens.afterEndCard(run(), () => {});
  expect(text('.st-dialog-title')).toBe('Add your climb to the Global Standings?');
  expect(text('.st-facts')).toBe('Time15:00.0Deaths4Collectibles12');
  expect(all('button').map((node) => node.textContent)).toEqual(['Add my climb', 'Not now']);
  expect(text('.st-small')).toBe('Only your best time is kept. You can change your name later.');
});

it('on a desktop opens the name dialog with the name field focused, ready to type', () => {
  open(rows(5));
  screens.afterEndCard(run(), () => {});
  expect(document.activeElement).toBe(q('.st-input'));
});

it('types W and S into the name field, and only the arrows leave it', () => {
  open(rows(5));
  screens.afterEndCard(run(), () => {});
  const input = q('.st-input') as HTMLElement;
  for (const code of ['KeyW', 'KeyS', 'KeyA', 'KeyD', 'Space']) expect(press(code, input).defaultPrevented).toBe(false);
  expect(document.activeElement).toBe(input);
  press('ArrowDown', input);
  expect(document.activeElement?.textContent).toBe('Add my climb');
});

it('on a phone opens the name dialog with nothing focused, so no keyboard pops up and no button looks pressed', () => {
  coarse = true;
  open(rows(5));
  screens.afterEndCard(run(), () => {});
  expect(root.contains(document.activeElement)).toBe(false);
  expect(all('.focused')).toEqual([]);
});

it('"Not now" asks first, and OK discards the run for good: not sent, not queued, not kept', async () => {
  open(rows(5));
  const done = vi.fn();
  screens.keep(run());
  screens.afterEndCard(run(), done);
  button('Not now').click();
  expect(text('.st-dialog-title')).toBe('Are you sure?');
  expect(text('.st-line')).toBe('This run will not be recorded.');
  expect(all('button').map((node) => node.textContent)).toEqual(['OK', 'Back']);
  expect(done).not.toHaveBeenCalled();
  button('OK').click();
  expect(done).toHaveBeenCalledTimes(1);
  expect(loadRecord()).toMatchObject({ player: null, queue: [], pending: null });
  const board = await client.view('normal', null);
  expect(board.ok && board.value.count).toBe(5);
  screens.offerKept();
  expect(q('.st-dialog-title')).toBeNull();
  screens.afterEndCard(run(), () => {});
  expect(text('.st-dialog-title')).toBe('Add your climb to the Global Standings?');
});

it('Back on the confirmation returns to the name dialog with the typed name, and the run stays kept', () => {
  open(rows(5));
  screens.keep(run());
  screens.afterEndCard(run(), () => {});
  type('Mossy');
  button('Not now').click();
  button('Back').click();
  expect(text('.st-dialog-title')).toBe('Add your climb to the Global Standings?');
  expect(q<HTMLInputElement>('.st-input')?.value).toBe('Mossy');
  expect(loadRecord().pending).not.toBeNull();
});

it('Escape on the name dialog asks the same question, and Escape on the question is Back', () => {
  open(rows(5));
  const done = vi.fn();
  screens.afterEndCard(run(), done);
  type('Mossy');
  press('Escape');
  expect(text('.st-dialog-title')).toBe('Are you sure?');
  press('Escape');
  expect(text('.st-dialog-title')).toBe('Add your climb to the Global Standings?');
  expect(q<HTMLInputElement>('.st-input')?.value).toBe('Mossy');
  press('Escape');
  expect(done).not.toHaveBeenCalled();
  expect(text('.focused')).toBe('Back');
  press('ArrowUp');
  expect(text('.focused')).toBe('OK');
  press('Enter', button('OK'));
  expect(done).toHaveBeenCalledTimes(1);
});

it('keeps the run at the crown, sends it silently at the next launch for a named player, and never twice', async () => {
  open(rows(5));
  screens.keep(run());
  expect(loadRecord().pending).toEqual(run());
  saveRecord({ ...loadRecord(), player: { key: KEY, name: 'Mossy' as PlayerName, known: true } });
  const reopened = createMockClient(rows(5));
  const submit = vi.spyOn(reopened, 'submit');
  createStandingsScreens({ root, client: reopened, sound: () => {}, pollMs: POLL_MS });
  await settle();
  expect(submit).toHaveBeenCalledTimes(1);
  expect(loadRecord()).toMatchObject({ pending: null, queue: [] });
  const board = await reopened.view('normal', KEY);
  expect(board.ok && board.value.count).toBe(6);
});

it('offers a kept run to a player with no name at the next launch, and the answer takes it out of the record', async () => {
  open(rows(5));
  screens.keep(run());
  open(rows(5));
  screens.offerKept();
  expect(text('.st-dialog-title')).toBe('Add your climb to the Global Standings?');
  await addMyClimb('Mossy');
  expect(loadRecord()).toMatchObject({ pending: null, player: { name: 'Mossy' } });
});

it('asks a player whose stored name was lost for a name with no error, and keeps their key', async () => {
  open(rows(5));
  localStorage.setItem(STANDINGS_STORAGE_KEY, JSON.stringify({ player: { key: KEY, name: '' }, queue: [] }));
  const submit = vi.spyOn(client, 'submit');
  screens.afterEndCard(run(), () => {});
  expect(text('.st-dialog-title')).toBe('Add your climb to the Global Standings?');
  expect(text('.st-message')).toBe('');
  await addMyClimb('Mossy');
  expect(submit).toHaveBeenCalledWith(expect.objectContaining({ key: KEY, name: 'Mossy' }));
  expect(loadRecord().player).toMatchObject({ key: KEY, name: 'Mossy' });
});

it('sending the run after the end card clears the kept run, so launch does not send it again', async () => {
  open(rows(5));
  screens.keep(run());
  screens.afterEndCard(run(), () => {});
  await addMyClimb('Mossy');
  expect(loadRecord().pending).toBeNull();
});

it('"Add my climb" stores the name and key, shows the board with your row marked checking, and calls done only on leaving', async () => {
  open(rows(5));
  const done = vi.fn();
  screens.afterEndCard(run(), done);
  await addMyClimb('  Mossy  ');
  expect(loadRecord().player).toMatchObject({ name: 'Mossy' });
  expect(text('.st-title')).toBe('Global Standings');
  expect(text('.st-place')).toBe('#6 of 6');
  expect(text('.st-you .st-checking')).toBe('checking…');
  expect(text('.st-you .st-pending-name')).toBe('Mossy');
  expect(done).not.toHaveBeenCalled();
  button('Close').click();
  expect(done).toHaveBeenCalledTimes(1);
});

it('refuses a bad name in the dialog and says a taken name is taken, then takes another', async () => {
  open(rows(5));
  screens.afterEndCard(run(), () => {});
  await addMyClimb('ab');
  expect(text('.st-message')).toBe('At least 3 characters.');
  await addMyClimb('a'.repeat(17));
  expect(text('.st-message')).toBe('At most 16 characters.');
  await addMyClimb('no!');
  expect(text('.st-message')).toBe('Only letters, numbers, spaces, - and _.');
  await addMyClimb('___');
  expect(text('.st-message')).toBe('A name needs a letter or a number.');
  await addMyClimb('climber 001');
  expect(text('.st-message')).toBe('That name is taken. Try another.');
  await addMyClimb('Climber_001');
  expect(text('.st-message')).toBe('That name is taken. Try another.');
  expect(loadRecord().player).toBeNull();
  await addMyClimb('Fresh Name');
  expect(loadRecord().player?.name).toBe('Fresh Name');
});

it('asks for the view again while the run is checking and drops the mark once it is confirmed', async () => {
  open(rows(5));
  screens.afterEndCard(run(), () => {});
  await addMyClimb('Mossy');
  expect(q('.st-checking')).not.toBeNull();
  client.settle('confirmed');
  await vi.advanceTimersByTimeAsync(POLL_MS);
  expect(q('.st-checking')).toBeNull();
  expect(text('.st-you .st-name')).toBe('Mossy');
});

it('stops asking when the screens close', async () => {
  open(rows(5));
  screens.afterEndCard(run(), () => {});
  await addMyClimb('Mossy');
  const view = vi.spyOn(client, 'view');
  button('Close').click();
  await vi.advanceTimersByTimeAsync(POLL_MS * 5);
  expect(view).not.toHaveBeenCalled();
});

it('tells the player once when the run was rejected', async () => {
  open(rows(5));
  screens.afterEndCard(run(), () => {});
  await addMyClimb('Mossy');
  client.settle('rejected');
  await vi.advanceTimersByTimeAsync(POLL_MS);
  expect(text('.st-notice')).toBe('Your last climb did not check out, so it is not on the board.');
  expect(loadRecord().player).toBeNull();
  button('Close').click();
  screens.open();
  await settle();
  expect(text('.st-notice')).toBe('');
});

it("sends a returning player's run without a dialog and shows the standings", async () => {
  open(rows(5));
  saveRecord({ player: { key: KEY, name: 'Mossy' as PlayerName, known: true }, queue: [], pending: null, told: [] });
  screens.afterEndCard(run(), () => {});
  await settle();
  expect(q('.st-dialog')).toBeNull();
  expect(text('.st-you .st-name')).toContain('Mossy');
});

it('shows nothing and calls done at once for a null run from a player with no name, and the standings for one with a name', async () => {
  open(rows(5));
  const done = vi.fn();
  screens.afterEndCard(null, done);
  expect(done).toHaveBeenCalledTimes(1);
  expect(q('#standings')?.hidden).toBe(true);
  saveRecord({ player: { key: KEY, name: 'Mossy' as PlayerName, known: true }, queue: [], pending: null, told: [] });
  const later = vi.fn();
  screens.afterEndCard(null, later);
  await settle();
  expect(text('.st-title')).toBe('Global Standings');
  expect(later).not.toHaveBeenCalled();
});

it('ignores a call while the screens are open', async () => {
  open(rows(5));
  saveRecord({ player: { key: KEY, name: 'Mossy' as PlayerName, known: true }, queue: [], pending: null, told: [] });
  const first = vi.fn();
  const second = vi.fn();
  screens.afterEndCard(null, first);
  screens.afterEndCard(null, second);
  screens.open();
  button('Close').click();
  expect(first).toHaveBeenCalledTimes(1);
  expect(second).not.toHaveBeenCalled();
});

it('keeps keys and presses from the end card and the menu while open, and Escape leaves', async () => {
  open(rows(5));
  const behind = vi.fn();
  window.addEventListener('keydown', behind);
  window.addEventListener('pointerdown', behind);
  const done = vi.fn();
  saveRecord({ player: { key: KEY, name: 'Mossy' as PlayerName, known: true }, queue: [], pending: null, told: [] });
  screens.afterEndCard(null, done);
  await settle();
  press('ArrowDown');
  press('Enter');
  document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
  expect(behind).not.toHaveBeenCalled();
  press('Escape');
  expect(done).toHaveBeenCalledTimes(1);
  press('Enter');
  expect(behind).toHaveBeenCalledTimes(1);
});

it('walks the controls with the arrow keys and switches tabs with left and right', async () => {
  open(rows(5));
  screens.open();
  await settle();
  expect(document.activeElement?.textContent).toBe('Normal');
  press('ArrowRight');
  expect(document.activeElement?.textContent).toBe('Gamer');
  press('Enter');
  await settle();
  expect(q('[aria-selected="true"]')?.textContent).toBe('Gamer');
  press('ArrowDown');
  expect(document.activeElement?.textContent).toBe('Full board');
  press('ArrowRight');
  expect(document.activeElement?.textContent).toBe('Keep my name');
});

it('shows a small board as its rows, and a large board as the top 3, a gap, and your row with two neighbours each side', async () => {
  open(rows(3));
  screens.open();
  await settle();
  expect(all('.st-row:not(.st-head) .st-rank').map((node) => node.textContent)).toEqual(['#1', '#2', '#3']);
  expect(q('.st-gap')).toBeNull();
  root.replaceChildren();
  client = createMockClient(rows(2000));
  await client.submit({ key: KEY, name: 'Mossy' as PlayerName, device: 'desktop', run: run('normal', 1884) });
  client.settle('confirmed');
  const big = createStandingsScreens({ root, client, sound: () => {}, pollMs: POLL_MS });
  saveRecord({ player: { key: KEY, name: 'Mossy' as PlayerName, known: true }, queue: [], pending: null, told: [] });
  big.open();
  await settle();
  const ranks = all('.st-row:not(.st-head) .st-rank').map((node) => node.textContent);
  expect(ranks).toHaveLength(8);
  expect(ranks.slice(0, 3)).toEqual(['#1', '#2', '#3']);
  expect(q('.st-gap')).not.toBeNull();
  expect(text('.st-place')).toBe('#1,286 of 2,001');
  expect(all('.st-you')).toHaveLength(1);
  const cells = all('.st-head .st-cell').map((node) => node.textContent);
  expect(cells).toEqual(['Rank', 'Name', 'Total', 'Biome 1', 'Biome 2', 'Biome 3', 'Deaths', 'Collectibles', 'Device', 'Date']);
});

it('on a phone shows only rank, name and total, and a tap shows the rest', async () => {
  coarse = true;
  open(rows(3));
  screens.open();
  await settle();
  expect(all('.st-head .st-cell').map((node) => node.textContent)).toEqual(['Rank', 'Name', 'Total']);
  const row = all('.st-row[role="button"]')[0] as HTMLElement;
  const detail = row.nextElementSibling as HTMLElement;
  expect(detail.hidden).toBe(true);
  row.click();
  expect(detail.hidden).toBe(false);
  expect(detail.textContent).toContain('Biome 1');
  expect(detail.textContent).toContain('Collectibles');
  expect(detail.textContent).toContain('Device');
  expect(detail.textContent).not.toContain('Country');
});

it('reads the device from the pointer: phone when coarse, desktop otherwise', async () => {
  coarse = true;
  open();
  screens.afterEndCard(run(), () => {});
  await addMyClimb('Mossy');
  const view = await client.view('normal', loadRecord().player?.key ?? null);
  expect(view.ok && view.value.top[0]?.device).toBe('phone');
});

it("loads the full board 50 rows at a time and jumps to the player's row", async () => {
  open(rows(120));
  await client.submit({ key: KEY, name: 'Mossy' as PlayerName, device: 'desktop', run: run('normal', 900) });
  client.settle('confirmed');
  saveRecord({ player: { key: KEY, name: 'Mossy' as PlayerName, known: true }, queue: [], pending: null, told: [] });
  screens.open();
  await settle();
  button('Full board').click();
  await settle();
  const count = (): number => all('.st-row:not(.st-head)').length;
  expect(count()).toBe(50);
  button('Show more').click();
  await settle();
  expect(count()).toBe(100);
  button('Show more').click();
  await settle();
  expect(count()).toBe(121);
  expect(q('.st-more')).toBeNull();
  button('Back').click();
  await settle();
  screens.open();
});

it("jumps to the player's batch without loading the ones between, and marks the gap", async () => {
  open(rows(150));
  await client.submit({ key: KEY, name: 'Mossy' as PlayerName, device: 'desktop', run: run('normal', 900) });
  client.settle('confirmed');
  saveRecord({ player: { key: KEY, name: 'Mossy' as PlayerName, known: true }, queue: [], pending: null, told: [] });
  screens.open();
  await settle();
  button('Full board').click();
  await settle();
  button('Jump to me').click();
  await settle();
  expect(q('.st-you')).not.toBeNull();
  expect(all('.st-row:not(.st-head)')).toHaveLength(51);
  expect(all('.st-gap')).toHaveLength(1);
  button('Show more').click();
  await settle();
  expect(all('.st-row:not(.st-head)')).toHaveLength(101);
});

it('changes the name, and keeps the old one when the new one is taken', async () => {
  open(rows(5));
  screens.afterEndCard(run(), () => {});
  await addMyClimb('Mossy');
  button('Change name').click();
  type('Climber 002');
  button('Save name').click();
  await settle();
  expect(text('.st-message')).toBe('That name is taken. Try another.');
  expect(loadRecord().player?.name).toBe('Mossy');
  type('Lichen');
  button('Save name').click();
  await settle();
  expect(loadRecord().player?.name).toBe('Lichen');
  expect(text('.st-notice')).toContain('Your name is now Lichen.');
});

it('shows the keep-my-name code on this device and restores a name from a code typed on another', async () => {
  open(rows(5));
  screens.afterEndCard(run(), () => {});
  await addMyClimb('Mossy');
  const code = loadRecord().player?.key ?? '';
  button('Keep my name').click();
  expect(text('.st-code')).toBe(code);
  button('Back').click();
  button('Close').click();

  localStorage.clear();
  screens.open();
  await settle();
  expect(all('button').some((node) => node.textContent === 'Change name')).toBe(false);
  button('Keep my name').click();
  expect(q('.st-code')).toBeNull();
  type('nope');
  button('Use this code').click();
  await settle();
  expect(text('.st-message')).toContain('not a keep-my-name code');
  type('UMBO-AAAA-BBBB');
  button('Use this code').click();
  await settle();
  expect(text('.st-message')).toBe('No name goes with that code.');
  type(code.toLowerCase().replace(/-/g, ' '));
  button('Use this code').click();
  await settle();
  expect(loadRecord().player).toEqual({ key: code, name: 'Mossy', known: true });
  expect(text('.st-notice')).toContain('Welcome back, Mossy.');
  expect(button('Change name')).toBeTruthy();
});

it('queues a run when the browser is offline, says so, and sends it when the browser is back', async () => {
  open(rows(5));
  client.fail('offline');
  screens.afterEndCard(run(), () => {});
  await addMyClimb('Mossy');
  expect(loadRecord().queue).toHaveLength(1);
  expect(loadRecord().player?.name).toBe('Mossy');
  expect(text('.st-notice')).toBe('Your climb is waiting. It will be sent when you are back online.');
  button('Close').click();
  client.fail(null);
  window.dispatchEvent(new Event('online'));
  await settle();
  expect(loadRecord().queue).toHaveLength(0);
  const view = await client.view('normal', loadRecord().player?.key ?? null);
  expect(view.ok && view.value.count).toBe(6);
});

it.each(['unavailable', 'rate-limited'] as const)('queues a run on %s too, and keeps the queue while it still fails', async (code) => {
  open(rows(5));
  saveRecord({ player: { key: KEY, name: 'Mossy' as PlayerName, known: true }, queue: [], pending: null, told: [] });
  client.fail(code);
  screens.afterEndCard(run(), () => {});
  await settle();
  expect(loadRecord().queue).toHaveLength(1);
  window.dispatchEvent(new Event('online'));
  await settle();
  expect(loadRecord().queue).toHaveLength(1);
});

const holdSubmits = (): { answer: () => void } => {
  const submit = client.submit;
  const held: (() => void)[] = [];
  vi.spyOn(client, 'submit').mockImplementation((request) => new Promise((resolve) => held.push(() => resolve(submit(request)))));
  return { answer: () => held.splice(0).forEach((go) => go()) };
};

it("keeps a returning player's run while it goes, and queues it when it fails after the screens closed", async () => {
  open(rows(5));
  saveRecord({ player: { key: KEY, name: 'Mossy' as PlayerName, known: true }, queue: [], pending: null, told: [] });
  const { answer } = holdSubmits();
  client.fail('unavailable');
  const done = vi.fn();
  screens.keep(run());
  screens.afterEndCard(run(), done);
  await settle();
  expect(loadRecord()).toMatchObject({ pending: null, queue: [{ run: run() }] });
  button('Close').click();
  expect(done).toHaveBeenCalledTimes(1);
  answer();
  await settle();
  expect(loadRecord()).toMatchObject({ pending: null, queue: [{ run: run() }] });
});

it('keeps the key of a first name the server took after the player left the dialog', async () => {
  open(rows(5));
  const { answer } = holdSubmits();
  screens.afterEndCard(run(), () => {});
  await addMyClimb('Mossy');
  press('Escape');
  answer();
  await settle();
  const { player, queue } = loadRecord();
  expect(player?.name).toBe('Mossy');
  expect(queue).toHaveLength(0);
  const view = await client.view('normal', player?.key ?? null);
  expect(view.ok && view.value.you?.name).toBe('Mossy');
});

it('forgets a first name the server refused, so the dialog asks again, and keeps the run', async () => {
  open(rows(5));
  screens.keep(run());
  screens.afterEndCard(run(), () => {});
  await addMyClimb('Climber 001');
  expect(loadRecord()).toMatchObject({ player: null, queue: [], pending: run() });
});

it('keeps a first name only asked for while its run waits, and reads the board without its key', async () => {
  open(rows(5));
  client.fail('offline');
  screens.afterEndCard(run(), () => {});
  await addMyClimb('Mossy');
  expect(loadRecord().player).toMatchObject({ name: 'Mossy', known: false });
  client.fail(null);
  const view = vi.spyOn(client, 'view');
  button('Close').click();
  screens.open();
  await settle();
  expect(view).toHaveBeenCalledWith('normal', null);
  expect(all('button').some((node) => node.textContent === 'Change name')).toBe(false);
});

it('offers the run again in the dialog when a waiting first name turns out to be taken', async () => {
  open(rows(5));
  client.fail('offline');
  screens.keep(run());
  screens.afterEndCard(run(), () => {});
  await addMyClimb('Climber 001');
  button('Close').click();
  client.fail(null);
  window.dispatchEvent(new Event('online'));
  await settle();
  expect(loadRecord()).toMatchObject({ player: null, queue: [], pending: run() });
  screens.open();
  expect(text('.st-dialog-title')).toBe('Add your climb to the Global Standings?');
  await addMyClimb('Mossy');
  expect(loadRecord()).toMatchObject({ player: { name: 'Mossy', known: true }, pending: null });
});

it('sends the dialog back for the run when a name only asked for is taken by the time it goes', async () => {
  open(rows(5));
  saveRecord({ player: { key: KEY, name: 'Climber 001' as PlayerName, known: false }, queue: [], pending: run(), told: [] });
  screens.afterEndCard(run(), () => {});
  await settle();
  expect(text('.st-message')).toBe('That name is taken. Try another.');
  expect(loadRecord()).toMatchObject({ player: null, pending: run() });
});

it('sends one submit at a time, so the queue and the end card never race one key', async () => {
  open(rows(5));
  saveRecord({ player: { key: KEY, name: 'Mossy' as PlayerName, known: true }, queue: [{ key: KEY, name: 'Mossy' as PlayerName, device: 'desktop', run: run('gamer') }], pending: null, told: [] });
  const { answer } = holdSubmits();
  const submit = vi.mocked(client.submit);
  window.dispatchEvent(new Event('online'));
  screens.afterEndCard(run(), () => {});
  await settle();
  expect(submit).toHaveBeenCalledTimes(1);
  answer();
  await settle();
  expect(submit).toHaveBeenCalledTimes(2);
  answer();
  await settle();
  expect(loadRecord()).toMatchObject({ queue: [], pending: null });
});

it('drops a run the server will never take, and says why', async () => {
  open(rows(5));
  await client.submit({ key: KEY, name: 'Mossy' as PlayerName, device: 'desktop', run: run('normal', 1884) });
  saveRecord({ player: { key: KEY, name: 'Mossy' as PlayerName, known: true }, queue: [], pending: null, told: [] });
  screens.afterEndCard({ ...run(), sim: SIM_VERSION + 1 }, () => {});
  await settle();
  expect(loadRecord().queue).toHaveLength(0);
  expect(text('.st-notice')).toContain('Your climb was not added. This climb was played on an older version of the game.');
});

it('lists every whole climb on this device in both modes after a name, with blanks for what an old climb lacks', async () => {
  localStorage.setItem(
    CLIMBS_STORAGE_KEY,
    JSON.stringify({
      version: 1,
      climbs: [
        { mode: 'normal', at: '2026-12-01T10:00:00.000Z', splits: { 'biome-1': 1200, 'biome-2': 2400, 'biome-3': 3600 } },
        {
          mode: 'gamer',
          at: '2026-12-02T10:00:00.000Z',
          splits: { 'biome-1': 1200, 'biome-2': 2400, 'biome-3': 3600 },
          deaths: 3,
          collectibles: 9,
        },
      ],
    }),
  );
  open(rows(5));
  expect(all('[data-tab]').map((node) => node.textContent)).toEqual([]);
  saveRecord({ player: { key: KEY, name: 'Mossy' as PlayerName, known: true }, queue: [], pending: null, told: [] });
  screens.open();
  await settle();
  expect(all('[data-tab]').map((node) => node.textContent)).toEqual(['Normal', 'Gamer', 'My times']);
  button('My times').click();
  const table = all('.st-times .st-row:not(.st-head)').map((row) => [...row.querySelectorAll('.st-cell')].map((cell) => cell.textContent));
  expect(table).toEqual([
    ['Gamer', '2026-12-02', '1:00.0', '0:10.0', '0:20.0', '0:30.0', '3', '9'],
    ['Normal', '2026-12-01', '1:00.0', '0:10.0', '0:20.0', '0:30.0', '', ''],
  ]);
  const old = all('.st-times .st-row:not(.st-head)')[1];
  expect([...(old?.querySelectorAll('.st-cell') ?? [])].slice(6).map((cell) => cell.textContent)).toEqual(['', '']);
  expect(all('button').find((node) => node.textContent === 'Full board')?.hidden).toBe(true);
});

it('shows an error with a way to try again when the standings cannot be reached', async () => {
  open(rows(5));
  client.fail('unavailable');
  screens.open();
  await settle();
  expect(text('.st-content')).toContain('cannot be reached');
  client.fail(null);
  button('Try again').click();
  await settle();
  expect(q('.st-table')).not.toBeNull();
});

const reload = (): MockClient => {
  const reopened = createMockClient(rows(5));
  root.replaceChildren();
  screens = createStandingsScreens({ root, client: reopened, sound: () => {}, pollMs: POLL_MS });
  return reopened;
};

it("sends a returning player's run again after the tab closed before the answer", async () => {
  open(rows(5));
  saveRecord({ player: { key: KEY, name: 'Mossy' as PlayerName, known: true }, queue: [], pending: null, told: [] });
  holdSubmits();
  screens.keep(run());
  screens.afterEndCard(run(), () => {});
  await settle();
  expect(text('.st-notice')).toBe('Sending your climb...');
  const reopened = reload();
  await settle();
  expect(loadRecord()).toMatchObject({ pending: null, queue: [] });
  const view = await reopened.view('normal', KEY);
  expect(view.ok && view.value.you?.name).toBe('Mossy');
});

it('sends a new player\'s run again after the tab closed before the answer, and the name becomes known', async () => {
  open(rows(5));
  holdSubmits();
  screens.keep(run());
  screens.afterEndCard(run(), () => {});
  await addMyClimb('Mossy');
  const reopened = reload();
  await settle();
  const { player, pending, queue } = loadRecord();
  expect({ pending, queue, player: player && { name: player.name, known: player.known } }).toEqual({ pending: null, queue: [], player: { name: 'Mossy', known: true } });
  const view = await reopened.view('normal', player?.key ?? null);
  expect(view.ok && view.value.you?.name).toBe('Mossy');
});

it('keeps a run unanswered behind an earlier queued one, and sends it after a reload', async () => {
  saveRecord({ player: { key: KEY, name: 'Mossy' as PlayerName, known: true }, queue: [{ key: KEY, name: 'Mossy' as PlayerName, device: 'desktop', run: run('gamer') }], pending: null, told: [] });
  open(rows(5));
  const { answer } = holdSubmits();
  screens.keep(run());
  screens.afterEndCard(run(), () => {});
  await settle();
  answer();
  await settle();
  const reopened = reload();
  await settle();
  expect(loadRecord()).toMatchObject({ pending: null, queue: [] });
  const view = await reopened.view('normal', KEY);
  expect(view.ok && view.value.you?.name).toBe('Mossy');
});

it('sends the next run after a submit that threw', async () => {
  saveRecord({ player: { key: KEY, name: 'Mossy' as PlayerName, known: true }, queue: [], pending: null, told: [] });
  open(rows(5));
  const submit = vi.spyOn(client, 'submit').mockRejectedValueOnce(new Error('gzip failed'));
  screens.afterEndCard(run(), () => {});
  await settle();
  expect(loadRecord().queue).toHaveLength(1);
  window.dispatchEvent(new Event('online'));
  await settle();
  expect(submit).toHaveBeenCalledTimes(2);
  expect(loadRecord().queue).toHaveLength(0);
});

it('does not call a run in flight a waiting one', async () => {
  saveRecord({ player: { key: KEY, name: 'Mossy' as PlayerName, known: true }, queue: [], pending: null, told: [] });
  open(rows(5));
  await client.submit({ key: KEY, name: 'Mossy' as PlayerName, device: 'desktop', run: run('gamer', 1884) });
  holdSubmits();
  screens.afterEndCard(run(), () => {});
  await settle();
  button('Gamer').click();
  await settle();
  expect(text('.st-notice')).toBe('');
});

const MOSSY = { key: KEY, name: 'Mossy' as PlayerName, known: true };
const queued = (upload: RunUpload) => ({ key: KEY, name: 'Mossy' as PlayerName, device: 'desktop' as const, run: upload });

/** Launches with `upload` queued and the launch's send of it failed, as when the browser was offline at launch. */
const launchWithWaiting = async (upload: RunUpload): Promise<void> => {
  saveRecord({ player: MOSSY, queue: [queued(upload)], pending: null, told: [] });
  open(rows(5));
  client.fail('offline');
  await settle();
  client.fail(null);
};

it('says a faster run is waiting while a slower one goes', async () => {
  await launchWithWaiting(run('normal', 600));
  await client.submit(queued(run('gamer', 1884)));
  holdSubmits();
  screens.afterEndCard(run('normal', 900), () => {});
  await settle();
  button('Gamer').click();
  await settle();
  expect(text('.st-notice')).toBe('Your climb is waiting. It will be sent when you are back online.');
});

it('sends a faster queued run once a slower one is answered, with no wait for the browser to come back', async () => {
  await launchWithWaiting(run('normal', 600));
  const submit = vi.spyOn(client, 'submit');
  screens.afterEndCard(run('normal', 900), () => {});
  await settle();
  expect(submit).toHaveBeenCalledTimes(2);
  expect(loadRecord().queue).toEqual([]);
  const view = await client.view('normal', KEY);
  expect(view.ok && view.value.you?.around.find((row) => row.mine)?.score).toEqual(run('normal', 600).claimed);
});

it('never sends a run in flight again when the browser comes back', async () => {
  await launchWithWaiting(run('gamer'));
  const { answer } = holdSubmits();
  const submit = vi.mocked(client.submit);
  screens.afterEndCard(run(), () => {});
  await settle();
  window.dispatchEvent(new Event('online'));
  for (let i = 0; i < 3; i++) {
    await settle();
    answer();
  }
  await settle();
  expect(submit).toHaveBeenCalledTimes(2);
  expect(loadRecord().queue).toEqual([]);
});
