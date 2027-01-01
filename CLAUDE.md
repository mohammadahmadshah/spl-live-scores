# SPL Live Scores: working rules

Read `docs/brief.md` before starting any task.

## Workflow

- **Start from `develop`, not `main`.** `main` can be far behind. Branch from the
  latest `develop` and open pull requests against `develop`.
- Work from the open GitHub issues. Put small or related issues together in one pull
  request, so they share one check. Create an issue before starting work that has
  none.
- Keep going through agreed issues without asking at every step. Stop when
  something needs the owner: a decision, access, or a question in the brief.
- Before merging, have the `overseer` agent check the pull request once. Give it
  the numbers, not your own summary. Ask for a full check when the scoring page or
  the rules for scoring, points or who may score change, and before the owner merges
  into `main`.
- Fix what it proves is wrong, with a failing test or a browser script for each
  point, and ask the same agent again. It then checks only the fixes. Put its verdict
  in the pull request. If you disagree with it, or it still fails after three rounds,
  leave the pull request open for the owner.
- Usage is limited. Each reply reads the whole conversation again, so say when a
  piece of work is done and a new session would be cheaper. Do not start other agents
  unless the owner asks.
- Merge into `develop` through a pull request once its checks and the overseer
  pass. Never push to it directly. Then close the issue, because GitHub only does
  that for `main`.
- A session starts with a report on these checks. If a part is missing, say so
  before doing anything else. No report means the checks did not load, so say that
  too.
- In a Claude Code cloud session `gh pr` and `gh issue` are refused. Use
  `gh api repos/mohammadahmadshah/spl-live-scores/...` instead.
- Never push to `main` and never merge into it. Only the owner does.
- Never put anything online, or change the online database, without the owner's
  explicit OK.
- Push work in progress before ending a session.
- In the pull request, say what changed, how it was tested and what was not
  tested.
- Change `docs/brief.md` only when a decision or a fact in it changes. Do not add
  other planning documents.

## This repository is public

- No secrets, passwords, tokens or `.env` files. Keep `.env.example` current.
- No players' real names or contact details, private messages, recordings or
  screenshots of logged-in pages.
- No source code from the main SPL website.
- Mark sample teams, players and scores clearly as fake.

## Engineering

- Choose the simplest thing that works. Justify every new dependency.
- Validate on the server. Never trust the client for scores or permissions.
- Store balls as an integer: 11.2 overs is 68 balls.
- Never connect to the live SPL website's database.
- Run `npm run check` before opening a pull request. Where the checks loaded, Claude
  Code also runs it when you finish, and sends you back while it fails. After three
  failed tries it lets you stop: then say what fails. Where they did not load, run it
  yourself before you finish.
- For a change to a screen, also use it in a browser as the person it is for:
  viewer, scorer or admin. Passing tests are not enough to call it done.
- Open an issue for anything real under "Also noticed" in the overseer's verdict.
  Do not drop it because it was outside the task.

## Design

- The current direction is approved. Ask the owner before changing it, and show
  new kinds of screens before building them.
- It should be recognisably SPL but look like a professional sports product. Do
  not copy the current SPL website's styling.
- Avoid the generic AI look: gradients, glows, identical rounded cards, emoji as
  icons, small all-caps labels above headings.
- Design for a phone first. Check each screen at 360px and 1280px wide.
