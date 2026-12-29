# Project brief

Live scores for SPL (Super Premier League), an online Cricket 26 league, first
used for its T20 World Cup, which starts on 29 December 2026.

## Goal

A public page showing the live score of ongoing matches. It runs on its own, so
the main SPL website can link to it now and integrate it later.

## Constraints

- Players are on PC and PlayStation. They must not have to install anything or
  do any extra work.
- Any member watching a match can score it, ball by ball or over by over, on a
  page that takes one tap.
- We found no public live score API for Cricket 26.
- Several matches can run at once, usually one to three.
- Usually the batting side streams its own innings, so a match often has two
  streams. Streams are mostly on YouTube, sometimes on Twitch.

## Tournament format

- 16 teams, 20 overs a side.
- Group stage: 4 groups of 4, top 2 qualify (24 matches).
- Super 8: 2 groups of 4, top 2 qualify (12 matches).
- Semi-finals and final (3 matches). That makes 39 matches.

## Scope, in order

1. Scorer page and public match page.
2. World Cup fixtures, results and points tables.
3. Player statistics that can be sorted.
4. Reading scores from streams automatically, only if it proves accurate.

## Proposed design (not agreed yet)

One score API that accepts several sources, so the public page never depends on
where a score came from.

- `matches`: teams, stage, group, stream links, status, result
- `innings`: match, number, batting team, runs, wickets, balls bowled
- `score_updates`: an append-only log with the source, time, and whether the
  update was accepted

Rules for automatic sources:

- Runs, wickets and balls never go down within an innings.
- Publish only after two matching readings in a row.
- Manual corrections override everything.

Do not assume one score bar layout. PC players can use mods that change it.

## Public page

- No login needed to view.
- Lists live, upcoming and finished matches, with one page per match.
- Shows score, overs, run rate, target, required rate, stream link and when the
  score was last updated. A stale score must be obvious.
- Every match has its own link with a preview for WhatsApp.

## Still open

- Technology and hosting
- Who can enter scores, and how they get access
- Groups, teams and fixtures
