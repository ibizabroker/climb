// Prints, as GitHub step outputs, which skippable CI jobs to run: with a base ref, those the files changed since it
// need; without one, all.
import { readFileSync } from 'node:fs';
import { changedSince, JOBS, jobsToRun } from './lib/ci-jobs.mjs';

const [base] = process.argv.slice(2);
const changed = base ? changedSince(base) : null;
if (changed) console.error(`changed since ${base}:\n  ${changed.join('\n  ')}`);
const needed = jobsToRun(changed, JSON.parse(readFileSync('package.json', 'utf8')).scripts);
for (const job of Object.keys(JOBS)) console.log(`${job}=${needed.has(job)}`);
