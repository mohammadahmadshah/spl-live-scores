// Runs when Claude wants to finish. Sends it back to work while `npm run check` fails.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const TRIES = 3;
const root = resolve(process.env.CLAUDE_PROJECT_DIR ?? process.cwd());

function run(command, args, env = {}) {
  const { status, stdout, stderr } = spawnSync(command, args, {
    cwd: root,
    encoding: 'utf8',
    env: { ...process.env, ...env },
    maxBuffer: 64 * 1024 * 1024,
  });
  return { ok: status === 0, text: `${stdout ?? ''}${stderr ?? ''}`.trim() };
}

/** One hash for all the files as they are now, committed or not. Null when git cannot tell. */
function filesNow() {
  const folder = mkdtempSync(join(tmpdir(), 'check-'));
  try {
    const index = { GIT_INDEX_FILE: join(folder, 'index') };
    if (!run('git', ['add', '-A'], index).ok) return null;
    const { ok, text } = run('git', ['write-tree'], index);
    return ok ? text : null;
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

const input = JSON.parse(readFileSync(0, 'utf8') || '{}');
const statePath = resolve(root, run('git', ['rev-parse', '--git-path', 'claude-check.json']).text);
const state = existsSync(statePath) ? JSON.parse(readFileSync(statePath, 'utf8')) : {};
const save = (next) => writeFileSync(statePath, JSON.stringify(next));

const files = filesNow();
const unchanged = ['origin/develop', 'origin/main'].some((branch) => {
  const { ok, text } = run('git', ['rev-parse', '--verify', '--quiet', `${branch}^{tree}`]);
  return ok && text === files;
});
if (files && (unchanged || state.passed === files)) process.exit(0);

let result = { ok: true, text: '' };
if (!existsSync(join(root, 'node_modules'))) result = run('npm', ['ci']);
if (result.ok) result = run('npm', ['run', 'check']);
if (result.ok) {
  save(files ? { passed: files } : {});
  process.exit(0);
}

const failed = (input.stop_hook_active ? (state.failed ?? 0) : 0) + 1;
save({ ...state, failed });
if (failed > TRIES) {
  // Something Claude cannot fix alone. Let it stop, but not quietly.
  console.log(JSON.stringify({ systemMessage: 'Stopped with failing checks: npm run check.' }));
  process.exit(0);
}
console.error(
  `npm run check fails, so this is not finished. Fix the cause. Do not weaken or skip a test to get past it. If only the owner can fix it, say plainly that the checks fail and why.\n\n${result.text.slice(-4000)}`,
);
process.exit(2);
