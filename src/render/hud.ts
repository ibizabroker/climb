import { COLUMN_WIDTH, type ColumnViewport } from './layout';

export interface HudFrame {
  readonly height: number;
  readonly best: number;
  readonly fade: number;
  readonly viewport: ColumnViewport;
}

export interface Hud {
  update: (frame: HudFrame) => void;
}

const MARGIN_PX = 8;

export function createHud(container: HTMLElement): Hud {
  const meter = document.createElement('div');
  meter.id = 'meter';
  meter.style.cssText = [
    'position:absolute',
    'top:8px',
    'font:600 14px/1.3 ui-monospace,monospace',
    'color:#d8d8e0',
    'text-align:right',
    'pointer-events:none',
    'white-space:pre',
  ].join(';');
  const curtain = document.createElement('div');
  curtain.id = 'fade';
  curtain.style.cssText =
    'position:absolute;inset:0;background:#000;opacity:0;pointer-events:none';
  container.append(meter, curtain);

  let text = '';
  let placedFor: ColumnViewport | null = null;
  let opacity = 0;

  return {
    update({ height, best, fade, viewport }) {
      const next = `${height} m\nbest ${best}`;
      if (next !== text) {
        text = next;
        meter.textContent = next;
      }
      if (viewport !== placedFor) {
        placedFor = viewport;
        const columnPx = (container.clientWidth * COLUMN_WIDTH) / viewport.visibleWidth;
        const gutter = (container.clientWidth - columnPx) / 2;
        meter.style.right = `${gutter + MARGIN_PX}px`;
      }
      if (fade !== opacity) {
        opacity = fade;
        curtain.style.opacity = String(fade);
      }
    },
  };
}
