import { LADDER, type FinishedClimb } from '../../store/climbs';
import { BOARD_NAMES, dayText, timeText } from './format';
import { el } from './layer';
import { tableHead, tableRow, type Column } from './table';

const blank = (value: number | undefined): string => (value === undefined ? '' : String(value));
const biome =
  (index: number) =>
  (climb: FinishedClimb): string =>
    timeText((LADDER[index] && climb.splits[LADDER[index]]) || 0);

export const TIME_COLUMNS: readonly Column<FinishedClimb>[] = [
  {
    head: 'Mode',
    kind: 'text',
    always: true,
    cell: (climb) => BOARD_NAMES[climb.mode],
  },
  {
    head: 'Date',
    kind: 'text',
    always: true,
    cell: (climb) => dayText(climb.at),
  },
  {
    head: 'Total',
    kind: 'num',
    always: true,
    cell: (climb) => timeText(climb.steps),
  },
  { head: 'Biome 1', kind: 'num', always: false, cell: biome(0) },
  { head: 'Biome 2', kind: 'num', always: false, cell: biome(1) },
  { head: 'Biome 3', kind: 'num', always: false, cell: biome(2) },
  {
    head: 'Deaths',
    kind: 'num',
    always: false,
    cell: (climb) => blank(climb.deaths),
  },
  {
    head: 'Collectibles',
    kind: 'num',
    always: false,
    wide: true,
    cell: (climb) => blank(climb.collectibles),
  },
];

/** Every whole climb finished on this device in both modes, newest first. */
export function timesBody(climbs: readonly FinishedClimb[], compact: boolean): HTMLElement {
  const body = el('div', 'st-table st-times');
  if (climbs.length === 0) {
    body.append(el('p', 'st-empty', 'No whole climbs on this device yet.'));
    return body;
  }
  body.append(tableHead(TIME_COLUMNS, compact));
  for (const climb of [...climbs].sort((a, b) => b.at.localeCompare(a.at)))
    body.append(tableRow(TIME_COLUMNS, climb, { compact, focusable: false }));
  return body;
}
