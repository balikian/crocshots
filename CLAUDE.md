# Crocshots

Photo-voting site for crocshots.com: people upload shots of someone wearing Crocs, and everyone votes Croc or Not.

**Start with [design/BUILD_BRIEF.md](design/BUILD_BRIEF.md).** It is the spec: stack (Vercel + Supabase), pages, voting and moderation rules, data model, rate limits, design system, and the "done means" checklist.

- Vote icons are in `design/icons/` and are approved art. Use them as they are; don't redraw them. The thumbs-down shows the back of the hand on purpose.
- The logo mark is `design/logo/crocshots-mark.svg` (one color, uses `currentColor`).
- Photo uploads must have all EXIF/GPS metadata stripped on the server before storage.

## Working in this repo

- Next.js 16 with Cache Components: request data (cookies, params, database reads) must sit inside `<Suspense>`, and `middleware` is now `src/proxy.ts`. Read the bundled docs in `node_modules/next/dist/docs/` before relying on older Next.js habits. @AGENTS.md
- Database changes go in a new file under `supabase/migrations/`. Every table keeps RLS on with no browser access; every write goes through a server route using the service role key.
- Checks: `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`. Setup steps are in [README.md](README.md).
