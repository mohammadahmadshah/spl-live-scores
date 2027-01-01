import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';

/** The checks in .claude guard everything else, so they are tested like the rest. */
let folder: string;
let repo: string;
let bin: string;

const git = (...args: string[]) => {
  const { status, stderr } = spawnSync('git', args, { cwd: repo, encoding: 'utf8' });
  if (status !== 0) throw new Error(stderr);
};
const commit = (message: string) => {
  git('add', '-A');
  git('-c', 'user.name=Test', '-c', 'user.email=test@example.com', 'commit', '-qm', message);
};
const hook = (name: string, input = {}) =>
  spawnSync('node', [join(repo, `.claude/hooks/${name}.mjs`)], {
    cwd: repo,
    encoding: 'utf8',
    input: JSON.stringify(input),
    env: { ...process.env, CLAUDE_PROJECT_DIR: repo, PATH: `${bin}:${process.env.PATH}` },
  });
const report = () => JSON.parse(hook('session-start').stdout).systemMessage as string;
/** Stands in for GitHub's answer about the rules on a branch. */
const github = (answer: string, status = 0) => {
  writeFileSync(join(bin, 'gh'), `#!/bin/sh\necho '${answer}'\nexit ${status}\n`);
  chmodSync(join(bin, 'gh'), 0o755);
};
const check = (script: string) =>
  writeFileSync(join(repo, 'package.json'), JSON.stringify({ scripts: { check: script } }));

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'hooks-'));
  repo = join(folder, 'repo');
  bin = join(folder, 'bin');
  mkdirSync(join(repo, 'node_modules'), { recursive: true });
  mkdirSync(bin);
  cpSync('.claude', join(repo, '.claude'), { recursive: true });
  writeFileSync(join(repo, '.gitignore'), 'node_modules\n');
  check('exit 0');
  git('init', '-q', '-b', 'develop');
  commit('Start');
  git('clone', '-q', '--bare', '.', join(folder, 'origin.git'));
  git('remote', 'add', 'origin', join(folder, 'origin.git'));
  git('fetch', '-q', 'origin');
  github('[{"type":"required_status_checks"}]');
});
afterEach(() => rmSync(folder, { recursive: true, force: true }));

test('work that passes may finish, and failing work may not', () => {
  writeFileSync(join(repo, 'new.txt'), 'one');
  expect(hook('check-before-stop').status).toBe(0);
  check('echo broken; exit 1');
  const stopped = hook('check-before-stop');
  expect(stopped.status).toBe(2);
  expect(stopped.stderr).toContain('broken');
});

test('failing work that is already committed is stopped too', () => {
  check('exit 1');
  commit('Broken');
  expect(hook('check-before-stop').status).toBe(2);
});

test('it gives up after three tries, and says so', () => {
  check('exit 1');
  const again = { stop_hook_active: true };
  const tries = [{}, again, again, again].map((input) => hook('check-before-stop', input));
  expect(tries.map(({ status }) => status)).toEqual([2, 2, 2, 0]);
  expect(tries[3]?.stdout).toContain('Stopped with failing checks');
});

test('when git cannot tell what changed, nothing counts as passed', () => {
  mkdirSync(join(repo, 'nest'));
  spawnSync('git', ['init', '-q'], { cwd: join(repo, 'nest') });
  expect(hook('check-before-stop').status).toBe(0);
  check('exit 1');
  expect(hook('check-before-stop').status).toBe(2);
});

test('a session starts with everything in place', () => {
  expect(report()).toContain('all in place');
});

test('cleared and forked sessions get the report too', () => {
  const { hooks } = JSON.parse(readFileSync('.claude/settings.json', 'utf8'));
  const [start] = hooks.SessionStart;
  expect(start.matcher.split('|')).toEqual(['startup', 'resume', 'clear', 'fork']);
});

test('a missing part is reported at the start', () => {
  rmSync(join(repo, '.claude/agents/overseer.md'));
  expect(report()).toContain('overseer is missing');
  rmSync(join(repo, '.claude/hooks/check-before-stop.mjs'));
  expect(report()).toContain('self-check is missing');
});

test('the lock is reported when it is off, and when nobody can tell', () => {
  github('[{"type":"pull_request"}]');
  expect(report()).toContain('GitHub lock is off: develop');
  github('', 1);
  expect(report()).toContain('Could not check the GitHub lock on main');
});

test('a branch without the latest develop is reported', () => {
  git('checkout', '-q', '-b', 'feature');
  git('checkout', '-q', 'develop');
  writeFileSync(join(repo, 'later.txt'), 'later');
  commit('Later');
  git('push', '-q', 'origin', 'develop');
  git('checkout', '-q', 'feature');
  expect(report()).toContain('does not have the latest develop');
});

test('packages that are not all there are reported', () => {
  writeFileSync(
    join(repo, 'package.json'),
    JSON.stringify({ scripts: { check: 'exit 0' }, dependencies: { 'not-installed': '1.0.0' } }),
  );
  expect(report()).toContain('packages could not be installed');
});

test('a develop that cannot be fetched or compared is reported', () => {
  git('checkout', '-q', '--orphan', 'empty');
  expect(report()).toContain('Could not check whether this branch has the latest develop');
  git('remote', 'set-url', 'origin', join(folder, 'nowhere.git'));
  expect(report()).toContain('Could not get the latest develop');
});

test('a clone with little history gets the rest before it answers', () => {
  git('checkout', '-q', '-b', 'feature');
  for (const name of ['one', 'two']) {
    writeFileSync(join(repo, name), name);
    commit(name);
  }
  git('push', '-q', 'origin', 'feature');
  const origin = `file://${join(folder, 'origin.git')}`;
  repo = join(folder, 'shallow');
  spawnSync('git', ['clone', '-q', '--depth', '1', '-b', 'feature', origin, repo]);
  expect(report()).toContain('all in place');
});
