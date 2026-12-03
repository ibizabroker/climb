import { describeDashGaps } from './dash-gaps.mjs';

// The dash's teach in section c crosses gaps over a catch ledge. Each needs the dash: no plain route crosses it.
describeDashGaps([
  { name: 'c-shrine: the shrine to 340', replay: 'biome-1-c-shrine-clear', from: 338, goal: { x: [1, 5.6], y: 340 } },
  { name: 'c-shrine: 340 to 343', replay: 'biome-1-c-shrine-clear', from: 340, goal: { x: [13, 16.6], y: 343 } },
  { name: 'c-shrine: 343 to 345', replay: 'biome-1-c-shrine-clear', from: 343, goal: { x: [1, 5.6], y: 345 } },
]);
