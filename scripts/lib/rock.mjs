const COLUMNS = 96;
const ROWS = 1800;
/** Rows scan from TOP above a flat ledge bottom to BELOW it, in tiles. */
const TOP = 0.15;
const BELOW = 0.3;
const BOTTOMS = [3, 17, 58, 121, 204, 266];
const [LEFT, RIGHT] = [1.3, 16.7];
const TOLERANCE = 0.001;

/**
 * Draws, on the GPU, the terrain's rock shape under a flat ledge bottom at each of BOTTOMS, one pixel column per x,
 * and compares how far down the drawn rock reaches with `undersideAt`, the JavaScript copy that render code places
 * things against. Both come from src/render/rock.ts as the dev server serves it.
 */
async function rock(session) {
  const results = await session.page.evaluate(
    async ({ columns, rows, top, below, bottoms, left, right }) => {
      const { NOISE } = await import('/src/render/glsl.ts');
      const { ROCK_GLSL, undersideAt } = await import('/src/render/rock.ts');
      const canvas = document.createElement('canvas');
      [canvas.width, canvas.height] = [columns, rows];
      const gl = canvas.getContext('webgl2');
      const shader = (type, source) => {
        const s = gl.createShader(type);
        gl.shaderSource(s, source);
        gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'compile failed');
        return s;
      };
      const xs = Array.from({ length: columns }, (_, i) => left + ((right - left) * i) / (columns - 1));
      const pixels = new Uint8Array(columns * rows * 4);
      return [true, false].map((detail) => {
        const fragment = `#version 300 es
precision highp float;
uniform float bottom;
uniform vec2 xs;
out vec4 color;
${NOISE}
${ROCK_GLSL}
void main() {
  vec2 p = vec2(mix(xs.x, xs.y, (gl_FragCoord.x - 0.5) / ${columns - 1}.0), bottom + ${top} - (gl_FragCoord.y - 0.5) * ${(top + below) / rows});
  float up = 0.0;
  float down = 1.0;
  float shape = (bottom - p.y) - rockLumps(p, up, down)${detail ? ' - rockFineLumps(p, up)' : ''};
  color = vec4(step(shape, 0.0), 0.0, 0.0, 1.0);
}`;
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
        let worst = 0;
        for (const bottom of bottoms) {
          gl.uniform1f(gl.getUniformLocation(program, 'bottom'), bottom);
          gl.drawArrays(gl.TRIANGLES, 0, 3);
          gl.readPixels(0, 0, columns, rows, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
          // Row 0 of the readback is the canvas's first row, at the top of the scan.
          xs.forEach((x, i) => {
            let row = 0;
            while (row < rows && pixels[(row * columns + i) * 4] === 255) row++;
            const drawn = bottom + top - (row - 0.5) * ((top + below) / rows);
            worst = Math.max(worst, Math.abs(undersideAt(x, bottom, detail) - drawn));
          });
        }
        return { detail, worst };
      });
    },
    { columns: COLUMNS, rows: ROWS, top: TOP, below: BELOW, bottoms: BOTTOMS, left: LEFT, right: RIGHT },
  );
  return { tolerance: TOLERANCE, results, pass: results.every((r) => r.worst < TOLERANCE) };
}

export const rockScenarios = { rock };
