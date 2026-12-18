# Crocshots

Photo voting for [crocshots.com](https://crocshots.com): people upload shots of someone wearing Crocs, and everyone votes **Croc** or **Not**.

Next.js 16 (App Router, Cache Components) on Vercel, with Supabase for Postgres, Storage and admin sign-in. The spec is [design/BUILD_BRIEF.md](design/BUILD_BRIEF.md).

## Setup

### 1. Supabase project

Crocshots shares a Supabase project (in Scott's paid organization) with another app, the public demo of Wolfpack. So everything Crocshots owns is named after it: its tables and functions are in a `crocshots` schema, and its storage bucket is called `crocshots`. Wolfpack keeps `public` and a bucket called `photos`. See [ROADMAP.md](ROADMAP.md).

1. Open the shared project at [supabase.com/dashboard](https://supabase.com/dashboard).
2. Open **SQL Editor**, paste in [supabase/migrations/20261215000000_init.sql](supabase/migrations/20261215000000_init.sql) and run it. It creates the `crocshots` schema with its tables, functions and row-level security, and the public `crocshots` storage bucket. It stops with an error if any of them already exist. Then run each later file in [supabase/migrations/](supabase/migrations/), oldest first.
   (Or, with the Supabase CLI: `npx supabase link --project-ref <ref>` then `npx supabase db push`.)
3. **Project Settings → Data API → Exposed schemas**: add `crocshots`, keeping the ones already there. Without it every database call from the server fails, even though the migration ran.
4. **Authentication → Users → Add user**: add the admin email with **Auto confirm** ticked. No password is needed; sign-in uses an email link.
5. **Authentication → Sign In / Providers**: make sure **Allow new users to sign up** is off. The admin account from step 4 is the only one needed. This setting covers the whole project, and Wolfpack's demo needs it off too.
6. **Authentication → URL Configuration**: set **Site URL** to `https://crocshots.com`, and add these **Redirect URLs** (keep any the other app already has):
   - `http://localhost:3002/auth/callback`
   - `https://crocshots.com/auth/callback`
   - `https://*.vercel.app/auth/callback` (preview deployments)
7. **Project Settings → API Keys**: copy the publishable key and the secret key.

Supabase's built-in email sender is rate-limited and only delivers to members of your Supabase organization. That's fine for one admin; set up custom SMTP under **Authentication → Emails** if you need more.

### 2. Local development

```sh
cp .env.example .env.local   # then fill it in
npm install
npm run dev                  # http://localhost:3002 (each local project has its own port: SwingArm 3000, Wolfpack 3001)
```

### 3. Vercel

1. **Add New → Project**, import this GitHub repo. The defaults for Next.js are right.
2. Add the variables from `.env.example` under **Settings → Environment Variables** (Production and Preview).
3. Deploy. Then **Settings → Domains**: add `crocshots.com` (and `www.crocshots.com`) and set the DNS records Vercel shows at your registrar.
4. **Analytics → Enable** (Web Analytics). The page code is already in place; visit counts appear after the next deploy.

The site runs on Vercel's free Hobby plan, which is for non-commercial use only. Adding ads or affiliate links would likely need Vercel Pro.

The Supabase project is on a paid plan, so it never pauses for inactivity. A free Supabase project pauses after a week of low database activity, so moving to one would need a daily keep-alive request (a Vercel Cron job that makes one small read). One existed until Dec 17 and was removed; see git history.

## Scripts

| | |
|---|---|
| `npm run dev` | Dev server |
| `npm run build` | Production build |
| `npm test` | Unit tests; also the database tests when `.env.local` has Supabase keys |
| `npm run lint` / `npm run typecheck` | ESLint / TypeScript |

`SMOKE_BASE_URL=http://localhost:3002 npm test` also uploads a photo with GPS data through the real `/api/upload` and checks that the stored file has no EXIF data. The test deletes the photo afterwards.

The database tests create their own rows and delete them afterwards, so they are safe to run against production. They need the project to have every migration applied.

## How it fits together

- **`src/proxy.ts`** runs before each request. It issues the anonymous voter cookie (`cs_voter`, httpOnly, one year), refreshes the admin's Supabase session on admin routes, and returns a real 404 for hidden or missing `/p/[id]` shots (except to the uploader of a shot waiting for approval).
- **Server only:** every database and storage call uses the service role key from server code (`src/lib/supabase/service.ts`). The browser gets no Supabase key. Tables have RLS on with no policies, and `anon`/`authenticated` can't even use the `crocshots` schema.
- **Rules in Postgres:** `cast_vote`, `report_photo`, `next_photo`, `approve_photo` and `rate_hit` each run as one transaction. One vote per voter per photo (primary key), no voting on your own or hidden shots, Wilson score recomputed on every vote. New uploads start hidden with `needs_review` set and wait in the admin's Pending tab; a "Posted without permission" report (the takedown request) hides a shot at once, and 3 reports of any kind do too. Both send it back to Pending.
- **Uploads:** the browser scales the photo to 1600 px and re-encodes it as JPEG under 4 MB (`src/lib/prepare-image.ts`). The server re-encodes it again with sharp, which drops all EXIF/GPS metadata (`src/lib/image.ts`), and saves it as WebP, before storing `crocshots/{id}.webp`.
- **Share cards:** `/p/[id]/story.jpg` (1080×1920, for Instagram Stories) and `/p/[id]/card.jpg` (1200×630, the link-preview image) are drawn on request by `src/lib/share-card.tsx` with `next/og`, using the fonts in `assets/fonts/` (SIL Open Font License) and the logo and vote icons from `design/`. They are cached for an hour.
- **Rate limits** are counted in Postgres (`rate_limits` table), so they hold across serverless instances.
- **Analytics:** Vercel Web Analytics (`@vercel/analytics`, in the root layout). It loads from the site's own domain and sets no cookies.
