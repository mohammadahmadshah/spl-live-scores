import { createApp } from './app';
import { resetDatabase } from './dev';

export { Room } from './room';

const app = createApp();

// Only while developing. The build leaves this out.
if (import.meta.env.DEV) {
  app.get('/api/dev/reset', async (c) => {
    await resetDatabase(c.env.DB);
    return c.redirect('/');
  });
}

export default app;
