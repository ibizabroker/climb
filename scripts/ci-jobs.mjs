// Prints, as GitHub step outputs, which skippable CI jobs to run: with a base ref, those the files changed since it
// need; without one, all.
import { changedSince, JOBS, jobsFor } from './lib/ci-jobs.mjs';

const [base] = process.argv.slice(2);
const changed = base ? changedSince(base) : null;
if (changed) console.error(`changed since ${base}:\n  ${changed.join('\n  ')}`);
const needed = changed ? jobsFor(changed) : new Set(Object.keys(JOBS));
for (const job of Object.keys(JOBS)) console.log(`${job}=${needed.has(job)}`);
