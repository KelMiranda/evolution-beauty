import { defineConfig } from 'astro/config';
import node from '@astrojs/node';

export default defineConfig({
  site: 'https://evolutionbeautyacademy.com',
  adapter: node({
    mode: 'standalone',
  }),
  output: 'server',
  // The Astro public site (SPA + API) is served from a single origin. The
  // built-in `security.checkOrigin` CSRF middleware rejects unsafe methods
  // that lack BOTH a matching `Origin` header AND a non-empty `Content-Type`,
  // which makes tests that POST without a body (e.g. POST
  // /api/courses/<id>/public-link) fail. We disable it here and replace it
  // with the explicit same-origin check in `src/middleware.ts` that
  // tolerates same-origin, JSON-bodied, and explicitly authenticated
  // requests while still rejecting cross-origin form submissions.
  security: {
    checkOrigin: false,
  },
  vite: {
    server: {
      cors: {
        origin: ['http://localhost:3000', 'http://127.0.0.1:3000'],
        credentials: true,
      },
    },
  },
});
