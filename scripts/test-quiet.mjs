// Runs vitest and prints one line when every test passes, or each failure with a short error when not.
// usage: npm run -s test:quiet -- [any vitest run args]. With no args it runs the fast project, as npm test does.
import { parseCLI, startVitest } from 'vitest/node';

const ERROR_LINES = 6;
const short = ({ message = 'failed', stacks = [] }) => {
  const at = stacks[0] ? [`at ${stacks[0].file}:${stacks[0].line}`] : [];
  return [...message.split('\n').slice(0, ERROR_LINES), ...at].map((line) => `    ${line.slice(0, 200)}`).join('\n');
};

const started = performance.now();
const reporter = {
  onTestRunEnd(modules, unhandled, reason) {
    const failures = unhandled.map((error) => ['unhandled error', [error]]);
    const count = { passed: 0, failed: 0, skipped: 0, pending: 0 };
    for (const module of modules) {
      if (module.errors().length) failures.push([module.relativeModuleId, module.errors()]);
      for (const suite of module.children.allSuites()) if (suite.errors().length) failures.push([`${module.relativeModuleId} > ${suite.fullName}`, suite.errors()]);
      for (const test of module.children.allTests()) {
        const { state, errors } = test.result();
        count[state]++;
        if (state === 'failed') failures.push([`${module.relativeModuleId} > ${test.fullName}`, errors ?? []]);
      }
    }
    for (const [name, errors] of failures) console.log(`FAIL ${name}\n${errors.map(short).join('\n')}`);
    const tests = Object.entries(count).filter(([, n]) => n).map(([state, n]) => `${n} ${state}`).join(', ') || 'no tests ran';
    console.log(`${reason}: ${tests}, ${modules.length} files, ${((performance.now() - started) / 1000).toFixed(1)} s`);
  },
};

const args = process.argv.slice(2);
const { filter, options } = parseCLI(['vitest', 'run', ...(args.length ? args : ['--project', 'fast'])]);
const vitest = await startVitest('test', filter, { ...options, watch: false, silent: true, reporters: [reporter] });
await vitest.close();
