import { BALLS_PER_OVER, type BallEvent, isLegal } from './scoring';

const PLACES = ['striker', 'partner', 'bowler'] as const;
export type Place = (typeof PLACES)[number];

/** Who is batting and bowling. Empty where the scorer has not said. */
export type Crease = Record<Place, string> & {
  /** Empty places that the scorer is not asked about, until somebody new comes on there. */
  skipped?: Place[];
};

export const isNamed = (crease: Crease) => PLACES.some((place) => crease[place].trim());

const withSkipped = ({ striker, partner, bowler }: Crease, skipped: Place[]): Crease => ({
  striker,
  partner,
  bowler,
  ...(skipped.length > 0 && { skipped }),
});

const OTHER_END: Record<Place, Place> = {
  striker: 'partner',
  partner: 'striker',
  bowler: 'bowler',
};
const changeEnds = ({ striker, partner, bowler, skipped = [] }: Crease): Crease =>
  withSkipped(
    { striker: partner, partner: striker, bowler },
    skipped.map((place) => OTHER_END[place]),
  );

const leaves = (crease: Crease, place: Place): Crease =>
  withSkipped(
    { ...crease, [place]: '' },
    (crease.skipped ?? []).filter((entry) => entry !== place),
  );

/** Moves the batters around after a ball, so the scorer only names someone new. */
export function afterBall(crease: Crease, ball: BallEvent, ballsBefore: number): Crease {
  let next = crease;
  if (ball.wicket) {
    const partnerLeft = ball.partnerOut || (ball.out && ball.out === crease.partner);
    next = leaves(next, partnerLeft ? 'partner' : 'striker');
  }
  // A boundary is not run. More than 6 is one that the game counted wrong.
  if (ball.runs < 7 && ball.runs % 2 === 1) next = changeEnds(next);
  if (isLegal(ball) && (ballsBefore + 1) % BALLS_PER_OVER === 0) {
    next = leaves(changeEnds(next), 'bowler');
  }
  return next;
}

/** The batter a ball sent off, if it says who. */
export const whoLeft = ({ wicket, out, partnerOut, batter }: BallEvent): string[] => {
  const name = out ?? (partnerOut ? undefined : batter);
  return wicket && name ? [name] : [];
};

/** Changes who is there now, outside a question. That never starts a new question. */
export function rename(creases: readonly Crease[], next: Crease): Crease[] {
  const now = creases.at(-1);
  const first = !creases.some(isNamed);
  const skipped = PLACES.filter(
    (place) => !next[place] && (first || now?.[place] || now?.skipped?.includes(place)),
  );
  return [...creases.slice(0, -1), withSkipped(next, skipped)];
}

const sameKey = (name: string) => name.trim().replace(/\s+/g, ' ').toLowerCase();

/** Each player once, without these. A space or a capital does not make someone else of a player. */
export function without(names: readonly string[], gone: readonly (string | undefined)[]): string[] {
  const seen = new Set(['', ...gone.map((name) => sameKey(name ?? ''))]);
  return names.flatMap((name) => {
    const key = sameKey(name);
    if (seen.has(key)) return [];
    seen.add(key);
    return [name.trim()];
  });
}

/**
 * Who to ask the scorer about next, and the players it can be. Nobody while no name has been given.
 * `creases` is who was there after each ball, newest last.
 */
export function nextToName(
  creases: readonly Crease[],
  batting: readonly string[],
  bowling: readonly string[],
  out: readonly string[],
): { place: Place; names: string[] } | null {
  const now = creases.at(-1);
  if (!now || !creases.some(isNamed)) return null;
  const place = PLACES.find((entry) => !now[entry] && !now.skipped?.includes(entry));
  if (!place) return null;
  if (place === 'bowler') {
    // Nobody bowls two overs in a row. Setting the score between overs changes nothing about that.
    const last = creases.findLast((crease) => crease.bowler || crease.skipped?.includes('bowler'));
    return { place, names: without(bowling, [last?.bowler]) };
  }
  // The batter who just left may not be marked as out yet.
  const before = creases.at(-2);
  const gone = [...out, now.striker, now.partner, before?.striker, before?.partner];
  return { place, names: without(batting, gone) };
}
