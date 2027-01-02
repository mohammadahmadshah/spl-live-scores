/** Leads to a player's page. `children` is a shorter name where there is little room. */
export const PlayerLink = ({
  team,
  name,
  children = name,
}: {
  team: string;
  name: string;
  children?: string;
}) => (
  <a
    className="player-link"
    href={`/player/${encodeURIComponent(team)}/${encodeURIComponent(name)}`}
    aria-label={name}
  >
    {children}
  </a>
);
