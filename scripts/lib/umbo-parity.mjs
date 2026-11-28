// Runs the design sheet's own model (the <script id="model"> block of umbo.html) on its timelines and
// records what the game's rig must reproduce: every step's input, and at sampled steps the pose and the
// matrix the sheet draws each part with.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';
import { IDENTITY, multiply, parseTransform } from './svg-affine.mjs';

const TIMELINES = ['idle', 'run', 'jump', 'runJump', 'wall'];
const SAMPLE_EVERY = 20;
const DIGITS = 4;
/** The sheet rounds every number it prints to 2 places. The fixture wants the model's full precision. */
const ROUNDING = 'const f = n => Math.round(n * 100) / 100;';
const STEP_CALL = 'const pose = step(s, inp, DT);';

function loadModel(source) {
  const html = readFileSync(join(source, 'umbo.html'), 'utf8');
  let model = /<script id="model">([\s\S]*?)<\/script>/.exec(html)?.[1];
  for (const needle of [ROUNDING, STEP_CALL]) {
    if (!model?.includes(needle)) throw new Error(`umbo.html model no longer contains: ${needle}`);
  }
  model = model
    .replace(ROUNDING, 'const f = n => n;')
    .replace(STEP_CALL, `${STEP_CALL} G.__steps.push({ inp, pose });`);
  const sandbox = { __steps: [] };
  vm.runInNewContext(model, sandbox);
  return sandbox;
}

const round = (n) => Number(n.toFixed(DIGITS)) || 0;

/** Where the sheet's figure() draws each part: the nested group transforms around its shape. Hidden is all zeros. */
function partMaps(UMBO, pose) {
  const svg = UMBO.figure('violet', 'side', pose);
  const v = UMBO.VIEWS.side;
  const maps = {};
  for (const { id } of UMBO.RIG.parts) {
    const at = svg.indexOf(UMBO.SHAPES[id](UMBO.PALETTES.violet, 'violet', v));
    if (at < 0) throw new Error(`part ${id} is not in the figure`);
    const stack = [];
    for (const [tag, attributes = ''] of svg.slice(0, at).matchAll(/<g\b([^>]*)>|<\/g>/g)) {
      if (tag === '</g>') stack.pop();
      else {
        const attribute = (name) => new RegExp(`${name}="([^"]*)"`).exec(attributes)?.[1];
        stack.push({ map: parseTransform(attribute('transform') ?? ''), hidden: attribute('opacity') === '0' });
      }
    }
    const map = stack.some((g) => g.hidden) ? [0, 0, 0, 0, 0, 0] : stack.reduce((m, g) => multiply(m, g.map), IDENTITY);
    maps[id] = map.map(round);
  }
  return maps;
}

/** The sheet's pose in the game's Pose shape, facing right. */
function gamePose(p) {
  const foot = (q) => ({ x: round(q.x), y: round(q.y), turn: round(q.r) });
  return {
    facing: 1,
    x: round(p.x), lean: round(p.lean), bodyY: round(p.bodyY), sx: round(p.sx), sy: round(p.sy),
    cap: Object.fromEntries(Object.entries(p.cap).map(([k, n]) => [k, round(n)])),
    tasselBack: round(p.tb), tasselFront: round(p.tf),
    footBack: foot(p.footB), footFront: foot(p.footF),
    armBack: round(p.armB), armFront: round(p.armF),
    eye: { lookX: round(p.eye.lx), lookY: round(p.eye.ly), open: round(p.eye.open), wide: round(p.eye.wide), lid: round(p.eye.lid) },
    core: round(p.core),
  };
}

/** Poses the timelines never reach: the determined lids, the surprised eyes, a turned foot. */
function probes(UMBO) {
  const rest = UMBO.restPose('side');
  const turned = { ...rest, x: 9, lean: 7, footB: { x: -9, y: -3, r: 35 }, footF: { x: 11, y: -5, r: -50 } };
  return [
    { ...rest, eye: { ...rest.eye, lid: 0.4, lx: 1.9 } },
    { ...rest, eye: { ...rest.eye, lid: 0.2, wide: 1, ly: -2.4, open: 0.6 } },
    { ...turned, sx: 0.92, sy: 1.1, core: 1.6, eye: { ...rest.eye, wide: 0.5, ly: 2.6 } },
  ].map((pose) => ({ pose: gamePose(pose), parts: partMaps(UMBO, pose) }));
}

/** One step's input: [mode, vx, vy, event, impact, 1 while the timeline scripts the look]. */
const input = ({ mode, vx = 0, vy = 0, event = null, impact = 0, look = null }) => [
  mode, round(vx), round(vy), event, round(impact), look ? 1 : 0,
];

export function parityFixture(source) {
  const sandbox = loadModel(source);
  const { UMBO } = sandbox;
  const timelines = {};
  for (const name of TIMELINES) {
    sandbox.__steps = [];
    UMBO.TL[name]();
    const steps = sandbox.__steps;
    const sampled = steps.flatMap(({ inp, pose }, step) =>
      step % SAMPLE_EVERY === 0 || inp.event ? [{ step, pose: gamePose(pose), parts: partMaps(UMBO, pose) }] : [],
    );
    timelines[name] = { inputs: steps.map(({ inp }) => input(inp)), samples: sampled };
  }
  return { timelines, probes: probes(UMBO) };
}

/** JSON with one sample per line, so a change to the sheet shows as a readable diff. */
export function formatFixture({ timelines, probes: probed }) {
  const lines = (items) => items.map((item) => `    ${JSON.stringify(item)}`).join(',\n');
  const body = Object.entries(timelines).map(
    ([name, { inputs, samples }]) =>
      `  ${JSON.stringify(name)}: {\n   "inputs": ${JSON.stringify(inputs)},\n   "samples": [\n${lines(samples)}\n   ]}`,
  );
  return `{"timelines": {\n${body.join(',\n')}\n},\n"probes": [\n${lines(probed)}\n]}\n`;
}
