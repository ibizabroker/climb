import { meterBox, type ColumnViewport, type MeterBox } from './layout';

export interface HudFrame {
  readonly height: number;
  readonly best: number;
  readonly fade: number;
  readonly viewport: ColumnViewport;
}

export interface Hud {
  update: (frame: HudFrame) => void;
}

export function createHud(container: HTMLElement): Hud {
  const meter = document.createElement('div');
  meter.id = 'meter';
  meter.style.cssText = [
    'position:absolute',
    'font-family:ui-monospace,monospace',
    'font-weight:600',
    'line-height:1.3',
    'color:#d8d8e0',
    'pointer-events:none',
    'white-space:pre',
    'overflow:hidden',
  ].join(';');
  const curtain = document.createElement('div');
  curtain.id = 'fade';
  curtain.style.cssText =
    'position:absolute;inset:0;background:#000;opacity:0;pointer-events:none';
  container.append(meter, curtain);

  let text = '';
  let placement: MeterBox['placement'] = 'gutter';
  let placedFor: ColumnViewport | null = null;
  let opacity = 0;

  return {
    update({ height, best, fade, viewport }) {
      if (viewport !== placedFor) {
        placedFor = viewport;
        const box = meterBox({ width: container.clientWidth, height: container.clientHeight }, viewport);
        placement = box.placement;
        meter.style.left = `${box.left}px`;
        meter.style.top = `${box.top}px`;
        meter.style.width = `${box.width}px`;
        meter.style.fontSize = `${box.fontPx}px`;
        meter.style.textAlign = box.placement === 'wall' ? 'center' : 'left';
      }
      const next = placement === 'wall' ? `${height}\n${best}` : `${height} m\nbest ${best}`;
      if (next !== text) {
        text = next;
        meter.textContent = next;
      }
      if (fade !== opacity) {
        opacity = fade;
        curtain.style.opacity = String(fade);
      }
    },
  };
}
