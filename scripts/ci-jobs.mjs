// Prints, as GitHub step outputs, which skippable CI jobs to run: with a base ref, those the files changed since it
// need; without one, all. `biome-2` stays off until package.json has its scripts.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { JOBS, jobsFor } from './lib/ci-jobs.mjs';

const [base] = process.argv.slice(2);
const changed = base ? execFileSync('git', ['diff', '--name-only', `${base}...HEAD`], { encoding: 'utf8' }).split('\n').filter(Boolean) : null;
if (changed) console.error(`changed since ${base}:\n  ${changed.join('\n  ')}`);
const needed = changed ? jobsFor(changed) : new Set(Object.keys(JOBS));
const { scripts } = JSON.parse(readFileSync('package.json', 'utf8'));
if (!scripts['test:biome-2']) needed.delete('biome-2');
for (const job of Object.keys(JOBS)) console.log(`${job}=${needed.has(job)}`);
