// Runs when a session starts. Tells the owner and Claude whether the checks are in place.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const REPO = 'mohammadahmadshah/spl-live-scores';
const root = resolve(process.env.CLAUDE_PROJECT_DIR ?? process.cwd());
const problems = [];

function run(command, args, seconds) {
  const { status, stdout } = spawnSync(command, args, {
    cwd: root,
    encoding: 'utf8',
    timeout: seconds * 1000,
  });
  return { ok: status === 0, status, text: (stdout ?? '').trim() };
}

function readText(path) {
  try {
    return readFileSync(join(root, path), 'utf8');
  } catch {
    return '';
  }
}

function selfCheckIsSet() {
  try {
    const { hooks } = JSON.parse(readText('.claude/settings.json'));
    return (
      JSON.stringify(hooks.Stop).includes('check-before-stop.mjs') &&
      existsSync(join(root, '.claude/hooks/check-before-stop.mjs'))
    );
  } catch {
    return false;
  }
}

if (!selfCheckIsSet())
  problems.push('The self-check is missing, so nothing stops unfinished work.');
if (!/^name: overseer$/m.test(readText('.claude/agents/overseer.md'))) {
  problems.push('The overseer is missing, so nobody reviews the work.');
}
if (!existsSync(join(root, 'node_modules')) && !run('npm', ['ci'], 180).ok) {
  problems.push('The packages could not be installed, so the checks cannot run.');
}

if (!run('git', ['fetch', '--quiet', 'origin', 'develop:refs/remotes/origin/develop'], 30).ok) {
  problems.push('Could not get the latest develop from GitHub.');
} else if (run('git', ['merge-base', '--is-ancestor', 'origin/develop', 'HEAD'], 10).status === 1) {
  problems.push(
    'This branch does not have the latest develop. Start new work from origin/develop.',
  );
}

for (const branch of ['develop', 'main']) {
  const rules = run('gh', ['api', `repos/${REPO}/rules/branches/${branch}`], 15);
  if (!rules.ok) problems.push(`Could not check the GitHub lock on ${branch}.`);
  else if (!rules.text.includes('"required_status_checks"')) {
    problems.push(`The GitHub lock is off: ${branch} accepts work whose checks fail.`);
  }
}

const report = problems.length
  ? `Checks at the start: ${problems.length} to look at.\n- ${problems.join('\n- ')}`
  : 'Checks at the start: self-check, overseer, packages, latest develop and GitHub lock are all in place.';

console.log(
  JSON.stringify({
    systemMessage: report,
    hookSpecificOutput: {
      hookEventName: 'SessionStart',
      additionalContext: problems.length
        ? `${report}\nTell the owner this in your first reply.`
        : report,
    },
  }),
);
