export type Stream = { url: string; site: string; embedUrl: string | null };

const HOSTS: Record<string, string> = {
  'youtube.com': 'YouTube',
  'youtu.be': 'YouTube',
  'twitch.tv': 'Twitch',
};

/** Reads a stream link. Anything that is not a YouTube or Twitch https link is ignored. */
export function parseStream(link: string | undefined): Stream | null {
  if (!link || !URL.canParse(link)) return null;
  const url = new URL(link);
  const host = url.hostname.replace(/^(www|m)\./, '');
  const site = HOSTS[host];
  if (url.protocol !== 'https:' || !site) return null;
  const id =
    host === 'youtu.be'
      ? url.pathname.slice(1)
      : (url.searchParams.get('v') ?? /^\/live\/([^/]+)/.exec(url.pathname)?.[1]);
  const canEmbed = site === 'YouTube' && id && /^[\w-]{11}$/.test(id);
  return {
    url: url.href,
    site,
    embedUrl: canEmbed ? `https://www.youtube-nocookie.com/embed/${id}` : null,
  };
}
