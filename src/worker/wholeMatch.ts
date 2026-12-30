/**
 * Every tap of a whole match scored by hand: no names, wides, a no-ball, wickets without a reason,
 * a mistake taken back and a score set by hand. Real scoring is this untidy.
 *
 * "4" is runs, "0+wd" an extra, "0Wbowled" a wicket, "=26/0/12" the score set to 26/0 after 12
 * balls, and "undo" takes back the last tap.
 */
import type { BallEvent, Extra, SetEvent } from '../shared/scoring';

const FIRST = `
  1 3 2 4 6 1 3 1 2 1 2 0 =26/0/12 1 2Wcaught undo 0Wbowled 2 1 3 0Wlbw 3 2 1 0W 6 0 1 3 2 0 1
  0 2 0 1 3 1 2 0 1 2 3 1 0 2 3 1 2 0 0 4 0 2 1 0 4 2 1 0 2 4 0 0W 3 1 0 2 4 3 0 1 2 4 4 6 4 2
  1 3 4 1 3 0 0 1 3 6 6 6 3 0 0 4 1 2 3 0 0 3 1 0 1 3 2 0 0 1 3 1 2 0 3+lb 0 1 2 3 1 0 3 2 4 0
`;
const SECOND = `
  1 3 0W 1 2 3 4 0 1 0 3 0 0 1 2 0 3 4 6 4 6 4 6 3 0 0W 0W 3 1 2 0+wd 0+nb 0Wrun-out 3 1 2 0 0
  1 3 2 1 0 1 1 2 0 1 3 1 2 0 1 3 6+b 4 2 0 1 4 3 2 0 0 0 0 0 1 3 1 3 2 1 0 2 4 1 0 2 3 1 2 3
  1 0 2 4 4 4 1 0 2 0 1 2 3 4 2 1 0 3 4 0+wdW undo 0+wd 4 2 1 0 3 0 0 1 0 0 0 3 3 1 0 1 0 0 3
  1 =206/4/120 undo =206/4/120
`;

const EXTRAS: Record<string, Extra> = { wd: 'wide', nb: 'no-ball', b: 'bye', lb: 'leg-bye' };

export type Tap = BallEvent | SetEvent | { type: 'undo' };

function tapOf(code: string): Tap {
  if (code === 'undo') return { type: 'undo' };
  if (code.startsWith('=')) {
    const [runs = 0, wickets = 0, balls = 0] = code.slice(1).split('/').map(Number);
    return { type: 'set', runs, wickets, balls, correction: true };
  }
  const [, runs, extra, wicket, howOut] = /^(\d)(?:\+(\w+?))?(?:(W)([a-z-]*))?$/.exec(code) ?? [];
  if (!runs) throw new Error(`Unknown tap: ${code}`);
  return {
    type: 'ball',
    runs: Number(runs),
    ...(extra && { extra: EXTRAS[extra] }),
    ...(wicket && { wicket: true }),
    ...(howOut && { howOut: howOut.replace('-', ' ') }),
  };
}

const tapsOf = (codes: string) => codes.trim().split(/\s+/).map(tapOf);

/** 215/4 and 206/4, so the side batting first won by 9 runs. */
export const WHOLE_MATCH: [Tap[], Tap[]] = [tapsOf(FIRST), tapsOf(SECOND)];
