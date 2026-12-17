# Crocshots roadmap

The spec is [design/BUILD_BRIEF.md](design/BUILD_BRIEF.md). This file tracks decisions and open questions made after it.

## Hosting

Decided Dec 16: Crocshots's database goes in a Supabase project in Scott's paid organization, not a free project of its own. It shares that project with the public demo of Wolfpack, a portfolio copy of Scott's friend-group site (separate repo, filled with made-up data, reset nightly).

What sharing a project means for Crocshots:

- **Name clashes (fixed Dec 16, before the migration was ever run).** Wolfpack also has a `public.photos` table and a storage bucket named `photos`. The table clash makes whichever migration runs second fail. The bucket clash is worse: both migrations use `on conflict do nothing`, so the second app quietly gets the first one's bucket settings. Crocshots's bucket is public and Wolfpack's is private, so one app ends up with the wrong setting.
  - Done: Crocshots's tables and functions are in their own `crocshots` schema, and its bucket is called `crocshots`. The init migration was changed in place, since it had never run anywhere. The server client in `src/lib/supabase/service.ts` points at the schema, and only `service_role` can use the schema. The migration has to be followed by adding `crocshots` under Project Settings → Data API → Exposed schemas (README step 3).
  - Checked locally (PGlite) with both apps' migrations applied in either order: two separate `photos` tables, two buckets with the right public settings, votes work as the server, and the browser roles are refused.
- **Sign-in settings cover the whole project.** "Allow new users to sign up" stays off, which suits both apps: Crocshots has one admin, and Wolfpack's demo signs visitors in as made-up people. Crocshots's Site URL and email template can stay as they are, since the demo doesn't send sign-in emails. Add both apps' addresses to the Redirect URLs list.
- **Sign-in accounts are shared** (`auth.users`). Wolfpack's nightly reset deletes only its own demo accounts, which have fixed IDs. A Crocshots admin account gets nothing in Wolfpack, because Wolfpack needs a row in its `members` table.
- **No keep-alive job.** A paid project doesn't pause, so the daily keep-alive cron (built for a free project) was removed on Dec 17.

## Open questions

1. ~~Move Crocshots to its own schema and bucket before its migration runs in the shared project?~~ Answered Dec 16: yes (the migration hadn't been run). Done; see Hosting.
