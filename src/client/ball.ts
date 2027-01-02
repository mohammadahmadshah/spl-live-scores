import type { BallEvent } from '../shared/scoring';

/** The class that colours a ball. The colours are the same for every team. */
export function ballColour({ runs, extra, wicket }: BallEvent): string {
  if (wicket) return 'ball-wicket';
  if (extra === 'wide') return 'ball-wide';
  if (extra === 'no-ball') return 'ball-no-ball';
  if (extra) return '';
  // The game sometimes counts a boundary as 7, 8 or 9.
  return runs === 4 ? 'ball-four' : runs >= 6 ? 'ball-six' : '';
}
