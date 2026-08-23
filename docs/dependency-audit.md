# Dependency audit status

Last reviewed: 2026-08-17

`npm audit --omit=dev` was run at the repository root and in `app/`.

- **Root (`evolution-beauty/`)**: 0 vulnerabilities. The Astro 7.2.2 /
  @astrojs/node 11.1.2 stack on Node 22.12 resolves every advisory
  that the previous Astro 4 / @astrojs/node 8 stack carried (vulnerable
  Astro, Sharp, Vite, and esbuild ranges).
- **`app/`**: 0 vulnerabilities. The React app uses Vite 5, React 19,
  and Tailwind 3 — all clean.

The previous exception (5 advisories inherited from Astro 4) is no
longer required because the Astro 7 migration landed.

Re-run both audits after any framework upgrade and remove any new
advisories via `npm audit fix` (restricting to patch/minor unless the
project is willing to absorb a controlled major upgrade).
