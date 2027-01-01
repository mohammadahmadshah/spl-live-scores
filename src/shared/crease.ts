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
