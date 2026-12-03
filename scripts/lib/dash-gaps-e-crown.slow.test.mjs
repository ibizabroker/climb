import { describeDashGaps } from './dash-gaps.mjs';

// Section e's thorn bed tests the dash: no plain route crosses it.
describeDashGaps([{ name: 'e-crown: the thorn bed from 603 to 606', replay: 'biome-1-e-crown-clear', from: 603, goal: { x: [13, 16.6], y: 606 } }]);
