# Crocshots

Photo voting for [crocshots.com](https://crocshots.com): people upload shots of someone wearing Crocs, and everyone votes **Croc** or **Not**.

Next.js 16 (App Router, Cache Components) on Vercel, with Supabase for Postgres, Storage and admin sign-in. The spec is [design/BUILD_BRIEF.md](design/BUILD_BRIEF.md).

## Setup

### 1. Supabase project

1. Create a project at [supabase.com/dashboard](https://supabase.com/dashboard).
2. Open **SQL Editor**, paste in [supabase/migrations/20261215000000_init.sql](supabase/migrations/20261215000000_init.sql) and run it. It creates the tables, functions, row-level security and the public `photos` storage bucket.
   (Or, with the Supabase CLI: `npx supabase link --project-ref <ref>` then `npx supabase db push`.)
3. **Authentication → Users → Add user**: add the admin email with **Auto confirm** ticked. No password is needed; sign-in uses an email link.
4. **Authentication → Sign In / Providers**: turn off **Allow new users to sign up**. The admin account from step 3 is the only one needed.
5. **Authentication → URL Configuration**: set **Site URL** to `https://crocshots.com`, and add these **Redirect URLs**:
   - `http://localhost:3000/auth/callback`
   - `https://crocshots.com/auth/callback`
   - `https://*.vercel.app/auth/callback` (preview deployments)
6. **Project Settings → API Keys**: copy the publishable key and the secret key.

Supabase's built-in email sender is rate-limited and only delivers to members of your Supabase organization. That's fine for one admin; set up custom SMTP under **Authentication → Emails** if you need more.

### 2. Local development

```sh
cp .env.example .env.local   # then fill it in
npm install
npm run dev                  # http://localhost:3000
```

### 3. Vercel

1. **Add New → Project**, import this GitHub repo. The defaults for Next.js are right.
2. Add the variables from `.env.example` under **Settings → Environment Variables** (Production and Preview). `CRON_SECRET` is only needed in Production.
3. Deploy. Then **Settings → Domains**: add `crocshots.com` (and `www.crocshots.com`) and set the DNS records Vercel shows at your registrar.
4. **Analytics → Enable** (Web Analytics). The page code is already in place; visit counts appear after the next deploy.

The site runs on Vercel's free Hobby plan, which is for non-commercial use only. Adding ads or affiliate links would likely need Vercel Pro.

**Keeping a free Supabase project awake:** free projects pause after a week of low database activity. `vercel.json` schedules `/api/cron/keepalive` once a day (Vercel Cron, production deployments only), which makes one small read. Check it under **Settings → Cron Jobs**. It refuses requests without `Authorization: Bearer $CRON_SECRET`, which Vercel sends automatically.

## Scripts

| | |
|---|---|
| `npm run dev` | Dev server |
| `npm run build` | Production build |
| `npm test` | Unit tests; also the database tests when `.env.local` has Supabase keys |
| `npm run lint` / `npm run typecheck` | ESLint / TypeScript |

`SMOKE_BASE_URL=http://localhost:3000 npm test` also uploads a photo with GPS data through the real `/api/upload` and checks that the stored file has no EXIF data. The test deletes the photo afterwards.

The database tests create their own rows and delete them afterwards, so they are safe to run against production. They need the project to have the migration applied.

## How it fits together

- **`src/proxy.ts`** runs before each request. It issues the anonymous voter cookie (`cs_voter`, httpOnly, one year), refreshes the admin's Supabase session on admin routes, and returns a real 404 for hidden or missing `/p/[id]` shots.
- **Server only:** every database and storage call uses the service role key from server code (`src/lib/supabase/service.ts`). The browser gets no Supabase key. Tables have RLS on with no policies, and `anon`/`authenticated` have no grants.
- **Rules in Postgres:** `cast_vote`, `report_photo`, `next_photo`, `approve_photo` and `rate_hit` each run as one transaction. One vote per voter per photo (primary key), no voting on your own or hidden shots, Wilson score recomputed on every vote, auto-hide at 3 reports.
- **Uploads:** the browser scales the photo to 1600 px and re-encodes it as JPEG under 4 MB (`src/lib/prepare-image.ts`). The server re-encodes it again with sharp, which drops all EXIF/GPS metadata (`src/lib/image.ts`), before storing `photos/{id}.jpg`.
- **Rate limits** are counted in Postgres (`rate_limits` table), so they hold across serverless instances.
- **Analytics:** Vercel Web Analytics (`@vercel/analytics`, in the root layout). It loads from the site's own domain and sets no cookies.
