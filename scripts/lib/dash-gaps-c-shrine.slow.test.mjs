import { describeDashGaps } from './dash-gaps.mjs';

// The last of the three gaps out of the shrine's room. No plain route crosses it, so the climb goes on only with the
// dash, and every room above is played with it.
describeDashGaps([{ name: 'c-shrine: 343 to 345', replay: 'biome-1-c-shrine-clear', from: 343, goal: { x: [1, 5.6], y: 345 } }]);
