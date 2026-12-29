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
      DB: bindings.d1({ name: 'spl-live-scores' }),
    },
    exports: { Room: exports.durableObject({ storage: 'sqlite' }) },
  },
});
