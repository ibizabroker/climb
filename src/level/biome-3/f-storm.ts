import type { Chunk } from '../chunk.js';

/**
 * The storm. Wind everywhere, and from here most of the footing is what the shadow builds. Heights count from the
 * section's bottom. Each room's one idea:
 *
 * - 4 to 14, the lap: ride the wind through the ledge, run back under the briar, and ride again. The wind makes the lap
 *   just long enough. Against it, the dash flies over the ledge.
 * - 14 to 24, the windbreak: climb the stump, ride out, and drop down through the column. Hop over the shadow as it
 *   follows, and let the wind pin Umbo to the wall it woke.
 * - 24 to 34, one breath of Wisp: the roof over the lantern is asleep, and the Wisp hangs past its end. Hop, and the
 *   shadow makes the roof solid. Then go round, and use both jumps to come down on top of it. Only the shadow kills here.
 *   The wind and the hanging thorns stop a Wisp brought home from standing in for the roof.
 * - 34 to 47, beat it out: drop through the lid onto footing that falls, and jump out before the shadow shuts it. Hop to
 *   let it come out too, go over it, and launch from the lid it shut.
 * - 47 to 50, the sleeping roof: the ledge that is the way out is asleep, and a jump at it falls through to the step below.
 *   The shadow wakes it, so come round again and land on it.
 *
 * Lanterns stand at 2 and 27.
 */
export const F_STORM: Chunk = {
  id: '3f-storm',
  width: 18,
  rows: [
    '#................#',
    '#hhhhhhh.........#',
    '#................#',
    '#................#',
    '#>>>>>>>>>########',
    '#>>>>>>>>>>>.....#',
    '#####^>>>>>>.....#',
    '#^..>>>>>>>>.....#',
    '#^>>>>>>>>>>.....#',
    '#^>>>>>>>hhhh^####',
    '#^>>>>>>^....#####',
    '#>>>>>>>^....#####',
    '#>>>>>>^#====#####',
    '#>>>>>>^#^^^^#####',
    '###>>>>>##########',
    '#................#',
    '#................#',
    '##########^.....^#',
    '#.......##^.....^#',
    '#.......##^.....^#',
    '#hhhhhhhhhhhh...^#',
    '#.......<<<<<...^#',
    '#.......<<<<<...^#',
    '#.L.....<<<<<...^#',
    '########.....w..^#',
    '#...>>>>>>>>....^#',
    '#...>>>>>>>>^#####',
    '#...>>>>>>hh>>>>^#',
    '#...>>>>>>hh>>>>^#',
    '#...>>>>>>hh>>>>^#',
    '#.......>>hh>>>>^#',
    '####....>>hh>>>>^#',
    '####....>>hh>>>>^#',
    '####....>>hh>>>>^#',
    '#.......>>hh>>>>^#',
    '#................#',
    '#................#',
    '###########...####',
    '#^..............^#',
    '#^>>>>>>>>>>>>>>^#',
    '#^>>>>>>>hhhh>>>^#',
    '#^>>>>>>>^^^^>>>^#',
    '#................#',
    '#......###########',
    '#................#',
    '#................#',
    '#####............#',
    '#................#',
    '#............L...#',
    '#.........########',
    '#................#',
  ],
};
