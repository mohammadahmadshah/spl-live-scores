import { type MatchView, summaryOf } from '../shared/match';

/** The live rooms, by name. */
export type Rooms = {
  getByName(name: string): {
    fetch(request: Request): Promise<Response>;
    publish(message: string): Promise<void>;
  };
};

const ALL = 'all';
const roomName = (match: string | undefined) => (match ? `match-${match}` : ALL);

export const joinRoom = (rooms: Rooms, match: string | undefined, request: Request) =>
  rooms.getByName(roomName(match)).fetch(request);

/** Sends a match to everyone watching it, and to everyone looking at the list. */
export async function publish(rooms: Rooms, match: MatchView): Promise<void> {
  const results = await Promise.allSettled([
    rooms.getByName(roomName(match.id)).publish(JSON.stringify({ match })),
    rooms.getByName(ALL).publish(JSON.stringify({ match: summaryOf(match) })),
  ]);
  // The score is already saved, and pages also ask now and then, so this is not fatal.
  for (const result of results) if (result.status === 'rejected') console.error(result.reason);
}
