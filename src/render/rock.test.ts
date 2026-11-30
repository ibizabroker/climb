import { chromium } from '@playwright/test';
import { describe, expect, it } from 'vitest';
import { NOISE } from './glsl';
import { ROCK_GLSL, undersideAt } from './rock';

const COLUMNS = 96;
const ROWS = 1800;
/** Rows scan from TOP above a flat ledge bottom to BELOW it, in tiles. */
const TOP = 0.15;
const BELOW = 0.3;

/**
 * Draws, on the GPU, the terrain's rock shape under a flat ledge bottom at each of `bottoms`, one pixel column per
 * x from `left` to `right`, and returns for each column how far down the rock reaches: the drawn underside.
 */
async function drawnUndersides(bottoms: readonly number[], left: number, right: number, detail: boolean): Promise<number[][]> {
  const fragment = `#version 300 es
precision highp float;
uniform float bottom;
uniform vec2 xs;
out vec4 color;
${NOISE}
${ROCK_GLSL}
void main() {
  vec2 p = vec2(mix(xs.x, xs.y, (gl_FragCoord.x - 0.5) / ${COLUMNS - 1}.0), bottom + ${TOP} - (gl_FragCoord.y - 0.5) * ${(TOP + BELOW) / ROWS});
  float up = 0.0;
  float down = 1.0;
  float shape = (bottom - p.y) - rockLumps(p, up, down)${detail ? ' - rockFineLumps(p, up)' : ''};
  color = vec4(step(shape, 0.0), 0.0, 0.0, 1.0);
}`;
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    return await page.evaluate(
      ({ fragment, bottoms, left, right, columns, rows }) => {
        const canvas = document.createElement('canvas');
        [canvas.width, canvas.height] = [columns, rows];
        const gl = canvas.getContext('webgl2') as WebGL2RenderingContext;
        const shader = (type: number, source: string) => {
          const s = gl.createShader(type) as WebGLShader;
          gl.shaderSource(s, source);
          gl.compileShader(s);
          if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'compile failed');
          return s;
        };
        const program = gl.createProgram();
        gl.attachShader(program, shader(gl.VERTEX_SHADER, '#version 300 es\nin vec2 a;\nvoid main() { gl_Position = vec4(a, 0.0, 1.0); }'));
        gl.attachShader(program, shader(gl.FRAGMENT_SHADER, fragment));
        gl.linkProgram(program);
        gl.useProgram(program);
        gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
        gl.uniform2f(gl.getUniformLocation(program, 'xs'), left, right);
        const pixels = new Uint8Array(columns * rows * 4);
        return bottoms.map((bottom) => {
          gl.uniform1f(gl.getUniformLocation(program, 'bottom'), bottom);
          gl.drawArrays(gl.TRIANGLES, 0, 3);
          gl.readPixels(0, 0, columns, rows, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
          // Row 0 of the readback is the canvas's first row, at the top of the scan.
          return Array.from({ length: columns }, (_, i) => {
            let row = 0;
            while (row < rows && pixels[(row * columns + i) * 4] === 255) row++;
            return row;
          });
        });
      },
      { fragment, bottoms, left, right, columns: COLUMNS, rows: ROWS },
    ).then((all) => all.map((rows, b) => rows.map((row) => (bottoms[b] ?? 0) + TOP - (row - 0.5) * ((TOP + BELOW) / ROWS))));
  } finally {
    await browser.close();
  }
}

describe('undersideAt', () => {
  const bottoms = [3, 17, 58, 121, 204, 266];
  const [left, right] = [1.3, 16.7];
  const xs = Array.from({ length: COLUMNS }, (_, i) => left + ((right - left) * i) / (COLUMNS - 1));

  it.each([true, false])('finds the underside the terrain shader draws, detail %s', async (detail) => {
    const drawn = await drawnUndersides(bottoms, left, right, detail);
    bottoms.forEach((bottom, b) => {
      xs.forEach((x, i) => expect(Math.abs(undersideAt(x, bottom, detail) - (drawn[b]?.[i] ?? NaN))).toBeLessThan(0.001));
    });
  }, 120_000);
});
