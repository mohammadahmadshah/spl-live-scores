# SPL Live Scores: working rules

Read `docs/brief.md` before starting any task.

## Workflow

- Work from GitHub issues, one issue per branch and one pull request per issue.
- Finished work goes into `develop` through a pull request once its checks pass.
- Never push to `main` and never merge into it. Only the owner does.
- Never push directly to `develop` either.
- Never deploy without the owner's explicit OK.
- Do not start work ahead of the agreed step. If an issue is unclear, ask in it.
- Push work in progress before ending a session.
- In the pull request, say what changed, how it was tested and what was not
  tested.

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
- Run the type check, linter, tests and build before opening a pull request.

## Design

- The owner approves the design direction before screens are built.
- It should be recognisably SPL but look like a professional sports product. Do
  not copy the current SPL website's styling.
- Avoid the generic AI look: gradients, glows, identical rounded cards, emoji as
  icons, small all-caps labels above headings.
- Design for a phone first. Check each screen at 360px and 1280px wide.
