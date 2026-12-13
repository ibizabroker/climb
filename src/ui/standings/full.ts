import type { StandingsClient } from '../../standings/client';
import { PAGE_SIZE, type Board, type PlayerKey, type Standing } from '../../standings/contract';
import { STANDING_COLUMNS, standingRow } from './board';
import { BOARD_NAMES, placeText, reasonText } from './format';
import { el } from './layer';
import { tableHead } from './table';

export interface FullBoardDeps {
  readonly client: StandingsClient;
  readonly board: Board;
  readonly key: PlayerKey | null;
  readonly compact: boolean;
  /** The player's rank from the standings screen, so "Jump to me" has a place before any batch holds it. */
  readonly myRank: number | null;
  readonly back: () => void;
}

export interface FullBoard {
  readonly element: HTMLElement;
  /** The first control to focus. */
  readonly start: HTMLElement;
}

const focusable = (node: HTMLElement | null): HTMLElement | null | undefined =>
  node?.matches('[data-focus]') ? node : node?.querySelector<HTMLElement>('[data-focus]');
const batchOf = (rank: number): number => Math.floor((rank - 1) / PAGE_SIZE) * PAGE_SIZE;

/** The whole board, in batches of `PAGE_SIZE` rows. Batches load as the list scrolls, and "Jump to me" loads the one that holds the player. */
export function createFullBoard({ client, board, key, compact, myRank, back }: FullBoardDeps): FullBoard {
  const batches = new Map<number, readonly Standing[]>();
  let count = 0;
  let rank = myRank;
  let busy = false;

  const element = el('section', 'st-screen st-full');
  const title = el('h1', 'menu-title st-title', 'Full board');
  const sub = el('p', 'menu-headnote', BOARD_NAMES[board]);
  const notice = el('p', 'st-notice');
  notice.setAttribute('role', 'status');
  const scroll = el('div', 'st-scroll');
  const list = el('div', 'st-table');
  scroll.append(list);
  const jump = el('button', 'menu-button menu-pill', 'Jump to me');
  const close = el('button', 'menu-button menu-pill', 'Back');
  for (const node of [jump, close]) node.type = 'button';
  jump.hidden = rank === null;
  const buttons = el('div', 'st-actions');
  buttons.dataset['line'] = '';
  buttons.append(jump, close);
  const head = el('header', 'menu-head');
  head.append(title, sub);
  element.append(head, notice, scroll, buttons);

  const starts = (): number[] => [...batches.keys()].sort((a, b) => a - b);

  function render(): void {
    const above = scroll.scrollHeight;
    list.replaceChildren(tableHead(STANDING_COLUMNS, compact));
    const loaded = starts();
    const first = loaded[0];
    if (first !== undefined && first > 0) list.append(more('Earlier rows', first - PAGE_SIZE));
    let end = -1;
    for (const from of loaded) {
      if (end >= 0 && from !== end) list.append(el('div', 'st-gap', '...'), more('Show more', end));
      const rows = (batches.get(from) ?? []).map((row) => standingRow(row, { compact, focusable: true }));
      if (rows[0]) rows[0].dataset['batch'] = String(from);
      list.append(...rows);
      end = from + (batches.get(from)?.length ?? 0);
    }
    if (end >= 0 && end < count) list.append(more('Show more', end));
    if (count === 0 && loaded.length > 0) list.append(el('p', 'st-empty', 'No climbs here yet.'));
    if (first !== undefined && first > 0) scroll.scrollTop += scroll.scrollHeight - above;
  }

  function more(label: string, from: number): HTMLElement {
    const button = el('button', 'menu-button menu-pill st-more', label);
    button.type = 'button';
    button.dataset['from'] = String(Math.max(0, from));
    button.addEventListener('click', () => void load(Math.max(0, from), true));
    return button;
  }

  async function load(from: number, focus: boolean): Promise<void> {
    if (busy || batches.has(from)) return;
    busy = true;
    notice.textContent = 'Loading...';
    const reply = await client.page(board, from, key);
    busy = false;
    if (!reply.ok) {
      notice.textContent = reasonText(reply.error);
      return;
    }
    notice.textContent = '';
    count = reply.value.count;
    batches.set(reply.value.from, reply.value.rows);
    const mine = reply.value.rows.find((row) => row.mine);
    if (mine) rank = mine.rank;
    jump.hidden = rank === null;
    render();
    if (focus) focusable(list.querySelector<HTMLElement>(`[data-batch="${reply.value.from}"]`))?.focus();
    sub.textContent = `${BOARD_NAMES[board]} · ${rank === null ? `${count.toLocaleString('en-US')} climbs` : placeText(rank, count)}`;
  }

  scroll.addEventListener('scroll', () => {
    const last = starts().at(-1);
    if (last !== undefined && scroll.scrollTop + scroll.clientHeight >= scroll.scrollHeight - 160) {
      const end = last + (batches.get(last)?.length ?? 0);
      if (end < count) void load(end, false);
    }
  });

  jump.addEventListener('click', () => {
    if (rank === null) return;
    void load(batchOf(rank), false).then(() => {
      const row = list.querySelector<HTMLElement>('.st-you');
      row?.scrollIntoView?.({ block: 'center' });
      row?.focus();
    });
  });
  close.addEventListener('click', back);

  void load(0, false);
  return { element, start: jump.hidden ? close : jump };
}
