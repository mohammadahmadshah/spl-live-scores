import { BALLS_PER_OVER, type BallEvent, isLegal } from './scoring';

/** Who is batting and bowling. Empty where the scorer has not said. */
export type Crease = { striker: string; partner: string; bowler: string };

/** Moves the batters around after a ball, so the scorer only names someone new. */
export function afterBall(crease: Crease, ball: BallEvent, ballsBefore: number): Crease {
  let { striker, partner, bowler } = crease;
  if (ball.wicket) {
    if (ball.partnerOut || (ball.out && ball.out === partner)) partner = '';
    else striker = '';
  }
  // A boundary is not run. More than 6 is one that the game counted wrong.
  if (ball.runs < 7 && ball.runs % 2 === 1) [striker, partner] = [partner, striker];
  if (isLegal(ball) && (ballsBefore + 1) % BALLS_PER_OVER === 0) {
    [striker, partner] = [partner, striker];
    bowler = '';
  }
  return { striker, partner, bowler };
}

export type Place = keyof Crease;

/**
 * Who to ask the scorer about next, and the players it can be. Nobody while no name has been given.
 * `creases` is who was there after each ball, newest last.
 */
export function nextToName(
  creases: readonly Crease[],
  batting: readonly string[],
  bowling: readonly string[],
  out: readonly string[],
  skipped: readonly Place[] = [],
): { place: Place; names: string[] } | null {
  const now = creases.at(-1);
  if (!now || !creases.some((crease) => Object.values(crease).some(Boolean))) return null;
  const place = (['striker', 'partner', 'bowler'] as const).find(
    (entry) => !now[entry] && !skipped.includes(entry),
  );
  if (!place) return null;
  const before = creases.at(-2);
  // Nobody bowls two overs in a row.
  if (place === 'bowler') {
    return { place, names: bowling.filter((name) => name !== before?.bowler) };
  }
  // The batter who just left may not be marked as out yet.
  const gone = [...out, now.striker, now.partner, before?.striker, before?.partner];
  return { place, names: batting.filter((name) => !gone.includes(name)) };
}
