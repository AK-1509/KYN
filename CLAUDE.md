# CLAUDE.md

Follow `AGENTS.md`: the commands, the non-negotiable rules and the conventions all live there.

Quick orientation:

- The API and engine run unchanged in three places: Workers with D1 (production), sql.js in Node (tests) and sql.js in the browser (demo). `createApp(getDb, config)` in `apps/api/src/app.ts` is the single entry point.
- The forecast engine is `packages/intelligence`. Its methodology is in `docs/ANALYTICS_ENGINE.md`.
- Before claiming that something works, run it: `pnpm test`, `pnpm test:e2e` and `pnpm typecheck && pnpm lint`. Record the evidence in `docs/IMPLEMENTATION_STATUS.md`.
