import { expect, test } from 'vitest';
import { parseStream } from './streams';

test('YouTube links can play on the page', () => {
  const embedUrl = 'https://www.youtube-nocookie.com/embed/abcdefghijk';
  for (const link of [
    'https://www.youtube.com/live/abcdefghijk?si=x',
    'https://m.youtube.com/watch?v=abcdefghijk',
    'https://youtu.be/abcdefghijk',
  ]) {
    expect(parseStream(link)).toMatchObject({ site: 'YouTube', embedUrl });
  }
});

test('other links open in their own site', () => {
  expect(parseStream('https://www.twitch.tv/someone')).toMatchObject({
    site: 'Twitch',
    embedUrl: null,
  });
  expect(parseStream('https://www.youtube.com/@channel')).toMatchObject({ embedUrl: null });
});

test('unsafe or unknown links are ignored', () => {
  for (const link of [undefined, '', 'nope', 'javascript:alert(1)', 'https://example.com/live/x']) {
    expect(parseStream(link)).toBeNull();
  }
});
