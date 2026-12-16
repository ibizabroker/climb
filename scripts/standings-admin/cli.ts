import { ban } from './ban.js';
import { check, type LastCheck } from './check.js';
import { metered, type AdminDb, type Meter } from './db.js';
import type { Io } from './io.js';
import { prune } from './prune.js';
import { rebuildBoards } from './rebuild.js';
import { removeFailures } from './remove.js';
import { status } from './status.js';

export const USAGE = `usage: npm run standings-admin -- <command>
  status [--deep]   rows per table, unchecked runs per board, database size; --deep also counts each board's runs
  check             replay every unchecked run and mark the ones that match
  remove            remove the runs the last check failed, after a yes
  ban <name | #id>  ban a player, free the name and remove their runs, after a yes
  prune             delete recordings of checked runs below each board's top 1,000
  rebuild           rebuild both rank indexes from the best rows`;

/** Where the last check's failures live between commands. */
export interface CheckFile {
  load(): LastCheck | null;
  save(last: LastCheck): void;
}

/** A command, given its arguments. False when it could not finish, as when a board kept changing. */
type Command = (meter: Meter, io: Io, args: readonly string[], file: CheckFile) => Promise<boolean>;

const COMMANDS = new Map<string, Command>([
  ['status', async ({ db, total }, io, args) => (await status(db, io, () => total().size, args.includes('--deep')), true)],
  ['check', async ({ db }, io, _args, file) => (await check(db, io, (last) => file.save(last)), true)],
  ['remove', ({ db }, io, _args, file) => removeFailures(db, io, file.load())],
  ['ban', ({ db }, io, args) => ban(db, io, args.join(' '))],
  ['prune', ({ db }, io) => prune(db, io)],
  ['rebuild', ({ db }, io) => rebuildBoards(db, io)],
]);

/** Runs one command, and connects only once the command is known. Returns the process exit code. */
export async function run(argv: readonly string[], connect: () => AdminDb, io: Io, file: CheckFile): Promise<number> {
  const [name = 'help', ...args] = argv;
  const command = COMMANDS.get(name);
  if (!command) {
    io.out(USAGE);
    return name === 'help' ? 0 : 1;
  }
  if (name === 'ban' && args.length === 0) return (io.out('ban needs a name or #<id>.'), 1);
  const meter = metered(connect());
  const finished = await command(meter, io, args, file);
  const { read, written } = meter.total();
  io.out(`rows read ${read}, rows written ${written}`);
  return finished ? 0 : 1;
}
