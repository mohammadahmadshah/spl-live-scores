import type { Context } from 'hono';
import type { AppEnv } from './app';
import { InputError } from './input';
import type { Rooms } from './live';

const MOST_BYTES = 20_000;

export async function readJson(request: Request): Promise<unknown> {
  const body = await request.text();
  if (body.length > MOST_BYTES) throw new InputError('That is too much at once.');
  try {
    return JSON.parse(body);
  } catch {
    throw new InputError('That could not be read.');
  }
}

/** An id from the address. Anything else becomes one that no row has. */
export const matchId = (text: string) => (/^\d{1,9}$/.test(text) ? Number(text) : -1);

export const visitor = (c: Context<AppEnv>) => c.req.header('CF-Connecting-IP') ?? 'local';

/** Cloudflare hands the app its own rooms here. */
export const roomsOf = (c: Context<AppEnv>) =>
  (c.executionCtx as unknown as { exports: { Room: Rooms } }).exports.Room;
