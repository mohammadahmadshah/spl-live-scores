import { bindings, defineConfig, exports } from 'cf/config';

export default defineConfig({
  worker: {
    name: 'spl-live-scores',
    compatibilityDate: '2026-12-01',
    entrypoint: 'src/worker/index.ts',
    assets: {
      notFoundHandling: 'single-page-application',
      // Match pages go through the Worker so a shared link carries the score.
      runWorkerFirst: ['/api/*', '/match/*'],
    },
    env: {
      ASSETS: bindings.assets(),
      DB: bindings.d1({ id: 'c5ec150c-3dc5-40d3-877a-c9b77f35b551', name: 'spl-live-scores' }),
      ADMIN_PASSWORD: bindings.secret(),
      // Slows down guessing the password and flooding the scorer requests.
      ATTEMPTS: bindings.rateLimit({
        namespace: '1',
        simple: { limit: 5, period: 60 },
      }),
    },
    exports: { Room: exports.durableObject({ storage: 'sqlite' }) },
  },
});
