/**
 * The game writes the same player as "Rohit Sharma", "R. Sharma" or "R. SHARMA" on different screens.
 * This key is the same for all of them.
 */
export function playerKey(name: string): string {
  const words = name
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toUpperCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    .trim()
    .split(/\s+/);
  const [first = '', ...rest] = words;
  return rest.length ? `${first[0]} ${rest.join(' ')}` : first;
}

/** The full name of somebody in either team. Kept as it is when it fits more than one player. */
export function fullName(name: string, players: readonly string[]): string {
  const same = players.filter((player) => playerKey(player) === playerKey(name));
  const exact = same.find((player) => player.toUpperCase() === name.toUpperCase());
  return exact ?? (same.length === 1 ? same[0] : undefined) ?? name;
}

/** Everything after the first name: "Shadley van Schalkwyk" is "van Schalkwyk". */
const lastName = (name: string) => name.trim().split(/\s+/).slice(1).join(' ') || name.trim();

/**
 * Last names, for where there is little room. Team mates who share one get an initial, unless only
 * the last name is known.
 */
export function shortNames(team: readonly string[]) {
  const mates = new Map(team.map((name) => [playerKey(name), lastName(name).toUpperCase()]));
  return (name: string): string => {
    const last = lastName(name);
    const shared = [...mates].some(
      ([key, mate]) => key !== playerKey(name) && mate === last.toUpperCase(),
    );
    const hasFirst = name.trim() !== last;
    return shared && hasFirst ? `${name.trim()[0]} ${last}` : last;
  };
}

/** Prefers the squad's spelling, which has the full name. */
export function nameFinder(squad: readonly string[]) {
  const names = new Map(squad.map((name) => [playerKey(name), name]));
  return (name: string) => names.get(playerKey(name)) ?? name;
}
