export function controlPageHtml({ top, width, height, pixelRatio }) {
  return `<!doctype html>
<html>
  <head>
    <meta charset="UTF-8" />
    <link rel="icon" href="data:," />
    <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no" />
    <style>
      html, body { margin: 0; height: 100%; background: #0b0b0f; overflow: hidden; }
      canvas { position: absolute; left: 0; top: ${top}px; width: ${width}px; height: ${height}px; display: block; }
    </style>
  </head>
  <body>
    <canvas id="c" width="${Math.round(width * pixelRatio)}" height="${Math.round(height * pixelRatio)}"></canvas>
    <script>
      const gl = document.getElementById('c').getContext('webgl', { antialias: false });
      gl.clearColor(0x0b / 255, 0x0b / 255, 0x0f / 255, 1);
      const samples = { frameMs: [], workMs: [], stepMs: [], stepsPerFrame: [] };
      const MAX = 1200;
      const push = (buffer, value) => {
        buffer.push(value);
        if (buffer.length > MAX) buffer.shift();
      };
      let last = performance.now();
      function onFrame() {
        const started = performance.now();
        gl.clear(gl.COLOR_BUFFER_BIT);
        const finished = performance.now();
        push(samples.frameMs, started - last);
        push(samples.workMs, finished - started);
        push(samples.stepMs, 0);
        push(samples.stepsPerFrame, 0);
        last = started;
        requestAnimationFrame(onFrame);
      }
      window.__climb = {
        getState: () => ({ tick: 0 }),
        perf: () => ({
          frameMs: [...samples.frameMs],
          workMs: [...samples.workMs],
          stepMs: [...samples.stepMs],
          stepsPerFrame: [...samples.stepsPerFrame],
        }),
      };
      requestAnimationFrame(onFrame);
    </script>
  </body>
</html>`;
}
