import { el } from './layer';

/** One column of a table. `always` columns show on a phone too, and the others show when a row is tapped. */
export interface Column<T> {
  readonly head: string;
  readonly kind: 'rank' | 'name' | 'num' | 'text';
  readonly always: boolean;
  /** A number column whose heading is longer than a time, so it takes more room. */
  readonly wide?: boolean;
  readonly cell: (item: T) => string;
  /** Adds to the cell after its text, such as a mark beside a name. */
  readonly decorate?: (item: T, cell: HTMLElement) => void;
}

export interface RowOptions {
  readonly compact: boolean;
  /** The row takes focus, so the arrow keys walk the list. */
  readonly focusable: boolean;
  readonly className?: string;
}

const shown = <T>(columns: readonly Column<T>[], compact: boolean): readonly Column<T>[] =>
  columns.filter((column) => !compact || column.always);

function grid<T>(columns: readonly Column<T>[], compact: boolean): string {
  return shown(columns, compact)
    .map(
      (column) =>
        ({
          rank: '4.2em',
          name: 'minmax(0, 1fr)',
          num: column.wide ? '7.4em' : '5.2em',
          text: '6.4em',
        })[column.kind],
    )
    .join(' ');
}

export function tableHead<T>(columns: readonly Column<T>[], compact: boolean): HTMLElement {
  const head = el('div', 'st-row st-head');
  head.style.gridTemplateColumns = grid(columns, compact);
  for (const column of shown(columns, compact)) head.append(el('span', `st-cell st-${column.kind}`, column.head));
  return head;
}

export function tableRow<T>(columns: readonly Column<T>[], item: T, { compact, focusable, className }: RowOptions): HTMLElement {
  const row = el('div', `st-row${className ? ` ${className}` : ''}`);
  row.style.gridTemplateColumns = grid(columns, compact);
  for (const column of shown(columns, compact)) {
    const cell = el('span', `st-cell st-${column.kind}`, column.cell(item));
    column.decorate?.(item, cell);
    row.append(cell);
  }
  if (focusable || compact) {
    row.tabIndex = 0;
    row.dataset['focus'] = '';
  }
  if (!compact) return row;
  const detail = el('div', 'st-detail');
  detail.hidden = true;
  for (const column of columns.filter((each) => !each.always)) {
    const part = el('span', 'st-part');
    part.append(el('b', '', column.head), document.createTextNode(` ${column.cell(item) || '-'}`));
    detail.append(part);
  }
  const wrap = el('div', 'st-wrap');
  row.setAttribute('role', 'button');
  row.setAttribute('aria-expanded', 'false');
  row.addEventListener('click', () => {
    detail.hidden = !detail.hidden;
    row.setAttribute('aria-expanded', String(!detail.hidden));
    wrap.classList.toggle('open', !detail.hidden);
  });
  wrap.append(row, detail);
  return wrap;
}
