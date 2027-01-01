# Project brief

SPL Live shows live scores for SPL (Super Premier League), an online Cricket 26
league. It starts with SPL's T20 World Cup, which began on 29 December 2026.

This file holds the goal, the decisions and what is still open. The open GitHub
issues hold the work that is left.

## Goal

**Scores are read automatically from the game or from players' streams.** That
is the point of the project. Scoring by hand is the fallback, for matches that
cannot be read and for corrections.

The site should give viewers the whole picture without opening the SPL website:
live scores, fixtures, results, points, knockouts, scorecards and sortable
player stats. All of it fills in from match data.

## Constraints

- Players are on PC, PlayStation and Xbox. They install nothing and get no extra
  steps, including one-time setups.
- No click per match either. The owner decided this on 1 January 2027, so sharing
  the game window is not the plan.
- The owner does not want to keep a computer running to read scores.
- No readable picture and no scorer means no live score. That is acceptable.
- Usually one to three matches run at once.
- Usually each side streams its own batting, so a match has two streams. Most
  are on YouTube, some on Twitch. Some players cannot stream.
- Score bars differ. PC players can use mods that change them.
- We found no public live score API for Cricket 26.
- SPL is the official record. The two sites may disagree. Every page says that
  results are decided on splgaming.com and that nothing here can be used in a
  dispute. Never use the word "unofficial" on the site.
- Team uploads, availability and submitting results stay on the SPL website.

## Tournament

- 16 teams, 20 overs a side, 39 matches.
- Groups: 4 groups of 4, top 2 qualify (24 matches).
- Super 8: 2 groups of 4, top 2 qualify (12 matches).
- Semi-finals and final (3 matches).
- No ties. Level scores go to a super over, and its winner gets the 2 points.

## Decided

- **Hosting:** Cloudflare, starting on the free plan. React for the site, Hono on
  Workers for the API, D1 for the database, Durable Objects for live updates.
- **One entry point for scores:** readers, scorers and the admin send the same
  kind of update to `POST /api/matches/:id/scores`. A new source needs no change
  to the site.
- **Never guess:** what is not known stays blank. A person's score beats an
  automatic reading. Automatic readings may only move a score the way cricket
  allows.
- **Scorers** need no account. The admin sends a private link, or approves
  someone who asks.
- **Nothing waits unseen:** a finished match counts in the table, the stats and
  the knockouts straight away, and the pages say which results no admin has
  confirmed yet. Confirming closes the score. The owner decided this on 30
  December 2026, because approved squads stay hidden on the SPL website.
- **Design:** the owner approved the current direction "for now" on 29 December
  2026. Archivo typeface, flat blocks in the colour of the batting side, dark ink
  on a pale ground, gold for live. The values are in `src/client/styles.css` and
  `src/client/teams.ts`.

## Built

Checked on 30 December 2026 on a local copy with sample data, in a desktop
browser at 360px and 1280px wide:

- Home, match, points table and stats pages
- Asking to score, approval, scoring by ball, undo, losing the connection, and
  switching a scorer off
- Automatic readings accepted, impossible ones refused, and a person taking over
- Admin sign-in, entering and confirming a result, and adding knockout matches

The owner scored a whole match by hand on the test site on 30 December 2026, and
the WhatsApp preview showed its text.

**Not tested:** a real stream, and many viewers at once.

## Automatic reading: what we know

The test code is on the branch `experiment/score-reader`. Nothing on the site
reads a picture yet. Full figures are in #15 and #29.

- Six recordings from one PC, two score bar designs. At 720p no runs or overs
  were wrong and 88% of balls were picked up. At 480p it is not good enough.
- One full match was replayed through the entry point. The winner and margin were
  right. The first innings was one wicket short, and scorecards had gaps.
- The bar often does not show the last ball of an innings. The game shows full
  scorecards at the break and at the end, and reading those should fill the gaps.
- General text recognition misreads digits. Learn the digits of each score bar
  from readings that the run rate on the bar confirms.
- A server cannot watch YouTube: its terms do not allow it and it blocked the
  test. Do not try to get around that.
- Twitch offers a picture about every 5 minutes. That can keep a score roughly
  current, but cannot give scorecards or a reliable result.
- The game sometimes counts a boundary as 7, 8 or 9. The score follows the game's
  total, so a reader must not refuse such a jump.
- Not tested: PlayStation, Xbox, other players' score bars, real stream quality.

**Proposed, not agreed:** Twitch clips. The player approves the site once on
Twitch. During a match the site then asks Twitch for short clips, which overlap so
that no ball is missed, and reads the score bar in them. It works the same for PC,
PlayStation and Xbox. Expected to be one to two minutes late, which is not measured.
A throwaway test on the owner's own channel comes first (#16). Open points:

- Approving once is a one-time setup, and the player has to stream on Twitch.
- The clips stay on the player's channel.
- Whether Twitch accepts regular automatic clips. Ask them before a launch.
- We found no allowed way without a click for YouTube. Those matches need a scorer.

## Test site

- https://spl-live-scores.splcricket.workers.dev, which every merge into `develop`
  updates. The owner's OK covers that site only.
- The database holds the 16 real teams and the 24 group fixtures, without start
  times. On 1 January 2027 it had the six results SPL had by then, and ten squads.
  #50 lists the squads that are missing.
- Results are copied from the SPL website by hand and entered in the admin area.
  The SPL website needs a login. It gives the top four batters and bowlers of
  each side, without overs for the bowlers (#61).

## Questions for the owner

1. Is approving the site once on Twitch acceptable for players?
2. How many points does a no result give? The site assumes 1 each.
3. How are teams level on points separated? The site assumes net run rate.
4. Which group places go into which Super 8 group?
5. What happens when a knockout match has no result?
