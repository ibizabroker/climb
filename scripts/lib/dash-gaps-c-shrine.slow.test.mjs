import { describeDashGaps } from './dash-gaps.mjs';

// The dash's teach in section c crosses gaps over a catch ledge. Each needs the dash: no plain route crosses it.
describeDashGaps([
  { name: 'c-shrine: the shrine to 340', replay: 'biome-1-c-shrine-clear', from: 338, goal: { x: [1, 5.6], y: 340 } },
  { name: 'c-shrine: 340 to 343', replay: 'biome-1-c-shrine-clear', from: 340, goal: { x: [13, 16.6], y: 343 } },
  { name: 'c-shrine: 343 to 345', replay: 'biome-1-c-shrine-clear', from: 343, goal: { x: [1, 5.6], y: 345 } },
  { name: 'c-shrine: under the hanging column, 369 to 372', replay: 'biome-1-c-shrine-clear', from: 369, goal: { x: [1, 6.7], y: 372 } },
  { name: 'c-shrine: through the slot at 381, 378 to 380', replay: 'biome-1-c-shrine-clear', from: 378, goal: { x: [5, 16.6], y: 380 } },
  { name: 'c-shrine: over the post, 386 to 387', replay: 'biome-1-c-shrine-clear', from: 386, goal: { x: [1, 5.6], y: 387 } },
]);
