import type { CSSProperties } from 'react';

/** Page colour for each team. All are dark enough for white text. */
const COLOURS: Record<string, string> = {
  Afghanistan: '#0c6b4f',
  Australia: '#8a5a00',
  Bangladesh: '#0f5132',
  England: '#23395d',
  India: '#0b5cad',
  Ireland: '#1e7a3c',
  Namibia: '#3a4a9f',
  Netherlands: '#b5450b',
  'New Zealand': '#2b3038',
  Pakistan: '#14532d',
  Scotland: '#4b3a8c',
  'South Africa': '#0d6e5a',
  'Sri Lanka': '#123f8c',
  USA: '#1b3f8b',
  'West Indies': '#6d1530',
  Zimbabwe: '#a3271f',
};

export const teamColour = (team: string) => COLOURS[team] ?? '#374151';

/** Sets the colour that the styles use as `var(--team)`. */
export const teamStyle = (team: string) => ({ '--team': teamColour(team) }) as CSSProperties;
