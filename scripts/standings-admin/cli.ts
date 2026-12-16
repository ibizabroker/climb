import type { AdminDb } from './db.js';
import { metered } from './db.js';
import { ban } from './ban.js';
import { check, type LastCheck } from './check.js';
import type { Io } from './io.js';
import { prune } from './prune.js';
import { rebuildBoards } from './rebuild.js';
import { removeFailures } from './remove.js';
import { status } from './status.js';

export const USAGE = `usage: npm run standings-admin -- <command>
  status         rows per table, unchecked runs per board, database size
  check          replay every unchecked run and mark the ones that match
  remove         remove the runs the last check failed, after a yes
  ban <name>     ban a player, free the name and remove their runs, after a yes
  prune          delete recordings of checked runs below each board's top 1,000
  rebuild        rebuild both rank indexes from the best rows`;

/** Where the last check's failures live between commands. */
export interface CheckFile {
  load(): LastCheck | null;
  save(last: LastCheck): void;
}

/** Runs one command. Returns the process exit code. */
export async function run(argv: readonly string[], db: AdminDb, io: Io, file: CheckFile): Promise<number> {
  const [command, ...args] = argv;
  const meter = metered(db);
  switch (command) {
    case 'status':
      await status(meter.db, io, () => meter.total().size);
      break;
    case 'check':
      await check(meter.db, io, file.save);
      break;
    case 'remove':
      await removeFailures(meter.db, io, file.load());
      break;
    case 'ban':
      if (args.length === 0) return (io.out('ban needs a name.'), 1);
      await ban(meter.db, io, args.join(' '));
      break;
    case 'prune':
      await prune(meter.db, io);
      break;
    case 'rebuild':
      await rebuildBoards(meter.db, io);
      break;
    default:
      io.out(USAGE);
      return command === undefined || command === 'help' ? 0 : 1;
  }
  const { read, written } = meter.total();
  io.out(`rows read ${read}, rows written ${written}`);
  return 0;
}
