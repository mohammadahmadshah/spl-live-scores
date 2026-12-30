import type { Sender } from './entry';
import type { Source, Store } from './store';

const encoder = new TextEncoder();
const hex = (bytes: ArrayBuffer | Uint8Array) =>
  Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, '0')).join('');

export const hash = async (value: string) =>
  hex(await crypto.subtle.digest('SHA-256', encoder.encode(value)));

/** 256 random bits, so it cannot be guessed. */
export const newToken = () => hex(crypto.getRandomValues(new Uint8Array(32)));

export async function sourceOf(store: Store, authorization: string | undefined) {
  const token = /^Bearer ([0-9a-f]{64})$/.exec(authorization ?? '')?.[1];
  return token ? store.sourceByToken(await hash(token)) : null;
}

export const senderOf = (source: Source): Sender => ({
  role: source.kind,
  sourceId: source.id,
  name: source.name,
});
