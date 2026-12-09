import type { Chunk } from '../chunk';

/**
 * The storm. Wind everywhere, and from here most of the footing is what the shadow builds. Heights count from the
 * section's bottom. Each room's one idea:
 *
 * - 4 to 14, the lap: ride the wind through the ledge, run back under the briar, and ride again. The wind makes the lap
 *   just long enough. Against it, the dash flies over the ledge.
 * - 14 to 27, the windbreak: climb the stump, ride out, and drop down through the column. Hop over the shadow as it
 *   follows, and let the wind pin Umbo to the wall it woke. The spark hangs past the column.
 * - 27 to 35, one breath of Wisp: no floor over there. Ride out through the ledge and down to the Wisp, dash back, and
 *   spend the breath to come down on the ledge. Thorns on its near end and over the lip mean a breath brought home
 *   cannot stand in for it, and none is left for the next room.
 * - 37 to 51, beat it out: drop through the lid to the one bare wall under the thorn, and out before it shuts. Let the
 *   shadow come out too, go over it, and launch from the lid it shut.
 *
 * A fixed lantern stands at 2. The socket at 27 takes the spark.
 */
export const D_STORM: Chunk = {
  id: '3d-storm',
  width: 18,
  rows: [
    '#................#',
    '########.........#',
    '#................#',
    '#................#',
    '#>>>>>>>>>^#######',
    '#>>>>>>>>>>>>>>>^#',
    '####^>>>>>>>>>>>^#',
    '#^..>>>>>>>>>>>>>#',
    '#^>>>>>>>>>>>>>>>#',
    '#^>>>>>>>hhh^#####',
    '#^>>>>>>^...######',
    '#>>>>>>>^...######',
    '#>>>>>>^#...######',
    '#>>>>>>^#^^^######',
    '###>>>>>##########',
    '#................#',
    '#.....^..........#',
    '#####^^>>>>>>>>>^#',
    '#####^^>>>>>>>>>^#',
    '#^........>>>>>>^#',
    '#^.......^hhh>>>^#',
    '#^........>>>>>>^#',
    '#^......>>>>>w>>^#',
    '#^......>>>>^^^>^#',
    '#....l.....^^#^^^#',
    '########...#######',
    '#...>>>>>>>>>>>>^#',
    '#...>>>>>>>>>>>>^#',
    '#...>>>>>>hh>>>>^#',
    '#...>>>>>>hh>k>>^#',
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
