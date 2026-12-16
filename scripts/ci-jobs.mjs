// Prints, as GitHub step outputs, which skippable CI jobs to run, whether the check job runs every fast test (`tests=all`)
// or only those a change reaches (`tests=changed`), and whether it builds: with a base ref, what the files changed since
// it need; without one, everything.
import { changedSince, checksFor, JOBS, jobsFor } from './lib/ci-jobs.mjs';

const [base] = process.argv.slice(2);
const changed = base ? changedSince(base) : null;
if (changed) console.error(`changed since ${base}:\n  ${changed.join('\n  ')}`);
const needed = changed ? jobsFor(changed) : new Set(Object.keys(JOBS));
for (const job of Object.keys(JOBS)) console.log(`${job}=${needed.has(job)}`);
const { tests, build } = changed ? checksFor(changed) : { tests: 'all', build: true };
console.log(`tests=${tests}`);
console.log(`build=${build}`);
