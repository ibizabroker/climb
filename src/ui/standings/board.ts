import type { Score, Standing, StandingsView } from '../../standings/contract';
import { dayText, deviceText, placeText, rankText, timeText, totalText } from './format';
import { el } from './layer';
import { tableHead, tableRow, type Column } from './table';

const split =
  (index: 0 | 1 | 2) =>
  (score: Score): string =>
    timeText(score.splits[index]);

/** Every column a board row shows. There is no country. */
export const STANDING_COLUMNS: readonly Column<Standing>[] = [
  {
    head: 'Rank',
    kind: 'rank',
    always: true,
    cell: (row) => rankText(row.rank),
  },
  {
    head: 'Name',
    kind: 'name',
    always: true,
    cell: (row) => row.name,
    decorate: (row, cell) => {
      if (row.mine !== 'checking') return;
      const mark = el('span', 'st-checking', 'checking…');
      mark.title = 'The server is still checking this climb. Others see your row once it is confirmed.';
      cell.classList.add('st-pending');
      cell.replaceChildren(el('span', 'st-pending-name', row.name), mark);
    },
  },
  {
    head: 'Total',
    kind: 'num',
    always: true,
    cell: (row) => totalText(row.score),
  },
  {
    head: 'Biome 1',
    kind: 'num',
    always: false,
    cell: (row) => split(0)(row.score),
  },
  {
    head: 'Biome 2',
    kind: 'num',
    always: false,
    cell: (row) => split(1)(row.score),
  },
  {
    head: 'Biome 3',
    kind: 'num',
    always: false,
    cell: (row) => split(2)(row.score),
  },
  {
    head: 'Deaths',
    kind: 'num',
    always: false,
    cell: (row) => String(row.score.deaths),
  },
  {
    head: 'Collectibles',
    kind: 'num',
    always: false,
    wide: true,
    cell: (row) => String(row.score.collectibles),
  },
  {
    head: 'Device',
    kind: 'text',
    always: false,
    cell: (row) => deviceText(row.device),
  },
  { head: 'Date', kind: 'text', always: false, cell: (row) => dayText(row.at) },
];

export interface RowsLook {
  readonly compact: boolean;
  readonly focusable: boolean;
}

export const standingRow = (row: Standing, look: RowsLook): HTMLElement =>
  tableRow(STANDING_COLUMNS, row, {
    ...look,
    className: row.mine ? 'st-you' : undefined,
  });

const gap = (): HTMLElement => {
  const node = el('div', 'st-gap', '...');
  node.setAttribute('aria-label', 'rows between');
  return node;
};

/** The top rows, a gap, and the player's row with its neighbours. Rows both lists hold show once. */
export function viewRows(view: StandingsView): Standing[] {
  const seen = new Set<number>();
  return [...view.top, ...(view.you?.around ?? [])]
    .filter((row) => !seen.has(row.rank) && seen.add(row.rank))
    .sort((a, b) => a.rank - b.rank);
}

/** The standings as the screen shows them: the player's place, then the rows, with a gap where ranks skip. */
export function viewBody(view: StandingsView, look: RowsLook): HTMLElement {
  const body = el('div', 'st-table');
  const mine = view.you?.around.find((row) => row.mine);
  if (mine) body.append(el('p', 'st-place', placeText(mine.rank, view.count)));
  else if (view.you) body.append(el('p', 'st-place st-none', 'You have no climb on this board yet.'));
  if (view.count === 0) {
    body.append(el('p', 'st-empty', 'No climbs here yet.'));
    return body;
  }
  body.append(tableHead(STANDING_COLUMNS, look.compact));
  let before = 0;
  for (const row of viewRows(view)) {
    if (before && row.rank > before + 1) body.append(gap());
    body.append(standingRow(row, look));
    before = row.rank;
  }
  return body;
}
