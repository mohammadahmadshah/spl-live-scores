import { defineConfig } from 'cf/config';

export default defineConfig({
  worker: {
    name: 'spl-live-scores',
    compatibilityDate: '2026-12-01',
    entrypoint: 'src/worker/index.ts',
    assets: {
      notFoundHandling: 'single-page-application',
      runWorkerFirst: ['/api/*'],
    },
  },
});
