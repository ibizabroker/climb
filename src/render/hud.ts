import { STEP_HZ } from '../sim/types';
import { METER_FONT_PX, meterBox, type ColumnViewport, type MeterInsets } from './layout';

export interface HudFrame {
  readonly height: number;
  readonly best: number;
  /** Steps on the gamer timer, or null when the run has none. */
  readonly timerSteps: number | null;
  /** Sparks carried, or null when the run can carry none: a gamer run, or a world without sparks. */
  readonly sparks: number | null;
  readonly fade: number;
  /** How far the cinema bars are in, 0 to 1. */
  readonly bars: number;
  readonly viewport: ColumnViewport;
}

export interface Hud {
  update: (frame: HudFrame) => void;
}

/** A step count as `m:ss.t`, the tenth cut and not rounded, so the clock never reads ahead of the run. */
export function timerText(steps: number): string {
  const tenths = Math.floor((Math.max(0, steps) * 10) / STEP_HZ);
  const seconds = Math.floor(tenths / 10);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}.${tenths % 10}`;
}

const GLYPH_PX = 12;
/** An arrow up for the height now, and a pennant on a pole for the best height. Drawn on a 12-unit grid in the text colour. */
const CLIMB_GLYPH = '<path d="M6 10.5V2M2.5 5.5L6 2l3.5 3.5"/>';
/** A four-pointed spark, as `src/render/sparks.ts` draws it. Mint when carried, since Umbo can use it, and an empty outline when not. */
const SPARK_GLYPH = '<path d="M6 1.5Q6.6 5.4 10.5 6Q6.6 6.6 6 10.5Q5.4 6.6 1.5 6Q5.4 5.4 6 1.5z"/>';
const SPARK_MINT = '#52ffc6';
const BEST_GLYPH = '<path d="M3 11V1.5"/><path d="M3 2h6.5L7.5 4.5 9.5 7H3z" fill="currentColor" stroke-width="1"/>';

function row(glyph: string, className: string): { row: HTMLElement; value: HTMLElement } {
  const el = document.createElement('div');
  el.className = className;
  el.style.cssText = 'display:flex;align-items:center;gap:5px';
  el.insertAdjacentHTML(
    'beforeend',
    `<svg width="${GLYPH_PX}" height="${GLYPH_PX}" viewBox="0 0 12 12" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${glyph}</svg>`,
  );
  const value = document.createElement('span');
  el.append(value);
  return { row: el, value };
}

export function createHud(container: HTMLElement): Hud {
  const meter = document.createElement('div');
  meter.id = 'meter';
  meter.style.cssText = [
    'position:absolute',
    'font-family:ui-monospace,monospace',
    'font-weight:600',
    `font-size:${METER_FONT_PX}px`,
    'line-height:1.3',
    'color:#d8d8e0',
    'pointer-events:none',
    'white-space:pre',
    'overflow:hidden',
    'display:flex',
    'flex-direction:column',
  ].join(';');
  const climb = row(CLIMB_GLYPH, 'meter-climb');
  const bestRow = row(BEST_GLYPH, 'meter-best');
  bestRow.row.style.opacity = '0.6';
  const timer = document.createElement('div');
  timer.className = 'meter-timer';
  timer.style.cssText = 'opacity:0.75;font-size:12px';
  const pip = row(SPARK_GLYPH, 'meter-spark');
  pip.row.style.display = 'none';
  meter.append(climb.row, bestRow.row, pip.row, timer);
  const curtain = document.createElement('div');
  curtain.id = 'fade';
  curtain.style.cssText =
    'position:absolute;inset:0;background:#000;opacity:0;pointer-events:none';
  const bars = ['top', 'bottom'].map((edge) => {
    const bar = document.createElement('div');
    bar.style.cssText = `position:absolute;left:0;right:0;${edge}:0;height:max(12%,50% - 60vw);background:#000;pointer-events:none;transform-origin:${edge};transform:scaleY(0)`;
    return bar;
  });
  const insetProbe = document.createElement('div');
  insetProbe.style.cssText =
    'position:absolute;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) 0 0';
  container.append(meter, ...bars, curtain, insetProbe);
  const insets = (): MeterInsets => {
    const style = getComputedStyle(insetProbe);
    return { top: Number.parseFloat(style.paddingTop) || 0, right: Number.parseFloat(style.paddingRight) || 0 };
  };

  let heightShown = NaN;
  let bestShown = NaN;
  let timerShown = '';
  let sparksShown: number | null = null;
  let placedFor: ColumnViewport | null = null;
  let opacity = 0;
  let barsShown = 0;

  return {
    update({ height, best, timerSteps, sparks, fade, bars: barsIn, viewport }) {
      if (viewport !== placedFor) {
        placedFor = viewport;
        const box = meterBox({ width: container.clientWidth, height: container.clientHeight }, viewport, insets());
        meter.style.left = `${box.left}px`;
        meter.style.top = `${box.top}px`;
        meter.style.width = `${box.width}px`;
        meter.style.alignItems = box.align === 'left' ? 'flex-start' : 'flex-end';
      }
      if (height !== heightShown) {
        heightShown = height;
        climb.value.textContent = String(height);
      }
      if (best !== bestShown) {
        bestShown = best;
        bestRow.value.textContent = String(best);
      }
      const next = timerSteps === null ? '' : timerText(timerSteps);
      if (next !== timerShown) {
        timerShown = next;
        timer.textContent = next;
      }
      if (sparks !== sparksShown) {
        sparksShown = sparks;
        pip.row.style.display = sparks === null ? 'none' : 'flex';
        const svg = pip.row.firstElementChild as SVGElement;
        svg.style.color = sparks ? SPARK_MINT : '';
        svg.setAttribute('fill', sparks ? 'currentColor' : 'none');
        pip.row.style.opacity = sparks ? '1' : '0.6';
      }
      if (barsIn !== barsShown) {
        barsShown = barsIn;
        for (const bar of bars) bar.style.transform = `scaleY(${barsIn})`;
      }
      if (fade !== opacity) {
        opacity = fade;
        curtain.style.opacity = String(fade);
      }
    },
  };
}
