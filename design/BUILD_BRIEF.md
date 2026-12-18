# Crocshots: build brief

Crocshots (crocshots.com) is a photo-voting site. People upload photos of someone wearing Crocs, and everyone else votes **Croc** or **Not**. The best-rated shots go to the Hall of Fame.

This brief is for whoever builds the production app. It covers the stack, the rules to keep, and the approved design.

## Source material

- **Design canvas (approved):** https://claude.ai/artifact/Wkwvqs72xdhorXgtbVmwAZ. It has the desktop vote screen, the phone vote screen, the phone screen after voting, and the brand board (logo, icons, colors, type). Treat it as the visual spec.
- **Icons:** `design/icons/` (see the Design section).
- **Logo mark:** `design/logo/crocshots-mark.svg`. It is one color and uses `currentColor`, so it takes the text color around it.
- **A working prototype exists** (plain Node with SQLite and files on disk). It proved the rules below, but its design was rejected and it cannot run on Vercel. Use this brief as the spec. Don't port that code.

## Stack

Use the same stack as the owner's other apps:

- **Vercel** for hosting. Next.js (App Router) is the default, unless the owner's other apps use something else.
- **Supabase** for:
  - Postgres (the data)
  - Storage (the photos)
  - Auth (admin sign-in only; voters don't sign in)
- TypeScript throughout.

Nothing on Vercel can rely on local disk or in-memory state between requests. Anything that has to persist goes in Supabase.

## Pages

| Route | What it is |
|---|---|
| `/` | **Vote.** One photo, full screen, with every control laid over it. |
| `/top` | **Hall of Fame.** A grid ranked by score; a photo needs at least 3 votes to appear. |
| `/fresh` | **Fresh.** A grid of the newest photos. |
| `/upload` | **Upload** a shot. |
| `/p/[id]` | **One photo.** Its own page, used for sharing; votable if the visitor hasn't voted. |
| `/admin` | **Moderation.** Only the owner can open it. |

The navigation is the same on every page: logo, then Vote, Hall of Fame, Fresh, and an Upload button.

## How voting works

1. `/` shows a random visible photo that this voter hasn't voted on and didn't upload. When there are none left, it shows any visible photo at random instead (see 7), so the page always has a photo.
2. Voters are anonymous. Each browser gets a random voter ID in an httpOnly cookie, set on the first visit and lasting a year.
   - Supabase anonymous sign-in is an acceptable alternative, as long as voting needs no sign-up step.
3. The voter taps **Not** or **Croc**.
   - Keyboard: ← votes Not, → votes Croc.
   - After voting: → or Enter goes to the next shot, and S skips.
4. After the vote, the screen shows the result for that photo:
   - The share of Croc votes (for example "71% say Croc").
   - A bar showing that share.
   - A verdict line and the total number of votes.
   - A **Next shot** button.
5. **Skip** moves on without voting.
6. **Share** opens a small menu (added Dec 17):
   - **Share to Instagram:** a branded 1080×1920 Story image of the shot (`/p/[id]/story.jpg`) with the logo, "Croc or Not?" and a call to vote and post your own at crocshots.com. Phones open the share sheet with the image; computers download it.
   - **Share link / Copy link:** the `/p/[id]` link, through the phone's share sheet where there is one.
7. When the voter has judged everything, keep showing random shots they've already seen: their own as "Your shot" with the votes so far, and the rest with their result. A one-time note says "You've judged every shot." (Changed Dec 17: it used to end on a "You've judged every shot" panel, which left the home page empty while the site had only a few photos.) Only when the site has no visible photos at all, show a "No shots yet" panel with a link to Upload.

### Rules (enforce them in the database or on the server, not only in the UI)

- **One vote per voter per photo.** Put a unique constraint on `(photo_id, voter_id)`. A second vote changes nothing.
- **No voting on your own upload.**
- **Hidden photos can't be voted on.**
- **Ranking uses the lower bound of the Wilson score** (z = 1.96) on Croc votes out of all votes. This keeps a photo with a single Croc vote from outranking one with 40 out of 42. Recompute it on every vote, in the same transaction.

  ```ts
  function wilson(croc: number, total: number) {
    if (!total) return 0;
    const z = 1.96, p = croc / total;
    return (p + z*z/(2*total) - z*Math.sqrt((p*(1-p) + z*z/(4*total))/total)) / (1 + z*z/total);
  }
  ```

- **Hall of Fame** lists visible photos with at least 3 votes, highest score first.
- **Fresh** lists visible photos, newest first.
- **Both grids** load 24 at a time, with a "Load more" button or infinite scroll.

## Uploading

The form has:
- A photo (required).
- A caption (optional, up to 140 characters).
- A name or handle (optional, up to 40 characters; blank means "Anonymous"). Remember it in localStorage for next time.
- A required consent checkbox: "Everyone in this photo is OK with it being posted."

**Handling the photo**

Vercel functions reject request bodies over about 4.5 MB, and phone photos are often bigger. So prepare the photo in the browser before it is sent:
- Draw it onto a canvas, with the longest side at most 1600 px.
- Re-encode it as JPEG at quality 0.86, lowering the quality step by step until the file is under 4 MB.
- Accept JPEG, PNG, WebP, and HEIC where the browser can decode it.

**Strip location data on the server too; this is a privacy must.**
- Phone photos can carry GPS coordinates in their EXIF data. The canvas re-encode removes them, but don't rely on the browser alone.
- On the server, re-encode with `sharp` before saving. Sharp drops metadata unless you ask it to keep it. Apply the EXIF orientation first, with `.rotate()`.
- Save only the cleaned file. The prototype checked this by uploading a photo with GPS data and confirming none of it was left in the stored file. Write the same test.

**Other upload checks**
- Each side must be between 100 px and 4096 px. The final file must be under 4 MB.
- Rate limit uploads to 12 per hour per IP and per voter ID.
- If the database insert fails, delete the stored file.
- Use random, URL-safe IDs of 12 characters.

**Approval** (added Dec 17)
- Every new shot waits for the admin's approval before anyone else sees it. It is stored hidden, with `needs_review` set, and appears in the admin's Pending tab.
- After posting, the form says the shot goes live once it's approved and shows the photo. Its uploader can open `/p/[id]`, which says "Waiting for approval" and offers no Share; everyone else gets a 404.
- There is no automatic image check. Approving by hand is enough at this volume. If uploads grow, a moderation API could deny obvious problems first, but it should never approve on its own.

**Storage**
- Use a Supabase Storage bucket, `crocshots`, with public read access. (It was `photos`; renamed Dec 16 because the Supabase project is shared with another app. See ROADMAP.md.)
- Upload only from server code, using the service role key.
- The server stores each photo as WebP (changed Dec 17 from JPEG; about a quarter smaller at the same quality). File paths look like `crocshots/{id}.webp`.

## Reports and moderation

- Each photo has a Report button (a flag icon) with these reasons:
  - No Crocs in this photo
  - Posted without permission (with the note "Is it you, or did you take it? This takes it down right away." This is how people ask for a takedown.)
  - Inappropriate or offensive
  - Spam
- Each voter can report a photo once (unique on `(photo_id, voter_id)`). Rate limit reports to 40 per hour per IP.
- **A "Posted without permission" report hides the photo at once; any other reason hides it at the third report.** Either way it goes back to the Pending tab for review (changed Dec 17; before, every reason needed 3 reports). Anyone can hide a shot this way, but the admin just approves it again. Hidden photos disappear from Vote, the grids, and `/p/[id]` (which returns 404).
- `/admin` requires Supabase Auth and checks that the user is the owner. Use an allowlist in an environment variable or an `admins` table.
- The admin page has four tabs:
  - **Pending** (the default, with a count): new uploads and shots hidden by reports, as a grid of large thumbnails showing the whole photo, each tagged "New upload", "Takedown request" or "N reports". Takedown requests and reported shots come first, then uploads oldest first. Each card has **Approve** (clears its reports and shows it) and **Deny** (deletes it, after a confirm). Clicking a thumbnail opens the full-size photo.
  - **Reported:** the most reported first, with a count for each reason.
  - **Hidden:** shots the admin hid by hand.
  - **Recent.**
- A **Find a shot** box takes a pasted link (a `/p/` page, a card or photo file, or the bare id) and shows that one shot with its actions. Use it for takedown requests that arrive some other way.
- Admin actions on a shot outside Pending:
  - **Hide.**
  - **Unhide.**
  - **Clear reports** (on a visible shot with reports).
  - **Delete:** removes the database rows and the stored file.

## Data model (Postgres)

The tables live in a `crocshots` schema, not `public`, because the Supabase project is shared with another app (decided Dec 16, see ROADMAP.md).

```sql
create table photos (
  id          text primary key,            -- 12-char URL-safe id
  caption     text not null default '',
  author      text not null default '',
  width       int  not null,
  height      int  not null,
  created_at  timestamptz not null default now(),
  croc        int  not null default 0,
  nots        int  not null default 0,
  score       double precision not null default 0,  -- Wilson lower bound
  reports     int  not null default 0,
  hidden      boolean not null default true,   -- new shots start hidden...
  needs_review boolean not null default true,  -- ...and in the Pending tab
  uploader    text not null,                -- voter id of the uploader
  check (not needs_review or hidden)
);
create index photos_fresh on photos (hidden, created_at desc);
create index photos_top   on photos (hidden, score desc);

create table votes (
  photo_id   text references photos(id) on delete cascade,
  voter_id   text not null,
  value      smallint not null check (value in (0, 1)),  -- 1 = Croc
  created_at timestamptz not null default now(),
  primary key (photo_id, voter_id)
);

create table reports (
  photo_id   text references photos(id) on delete cascade,
  voter_id   text not null,
  reason     text not null,
  created_at timestamptz not null default now(),
  primary key (photo_id, voter_id)
);
```

- Put voting and reporting in Postgres functions (`cast_vote`, `report_photo`) that run as one transaction each:
  - Insert the row.
  - If it was new, update the counts, plus the score or the hidden flag.
  - Return the updated photo.
- Turn on row-level security on every table. The browser gets **no** direct write access.
- Every write goes through server routes using the service role key.
- Public reads (visible photos only) can go through a view or server routes.
- Don't expose `uploader` or `voter_id` to the browser.

## Rate limits

The prototype counted requests in memory. That doesn't work on Vercel, because each request can land on a fresh instance. Keep the counters in a Postgres table, or use Upstash or Vercel KV, keyed by IP and by voter ID.

| Action | Limit |
|---|---|
| Upload | 12 per hour |
| Vote | 900 per hour per IP |
| Report | 40 per hour per IP |
| Admin | 300 per 15 minutes |

## Sharing and SEO

- `/p/[id]` sets Open Graph and Twitter tags:
  - Title: the caption in quotes followed by "| Crocshots", or "Croc or Not? | Crocshots" when there's no caption.
  - Description: "Shot by {author}. Is it Croc or Not? Cast your vote."
  - Image: a branded 1200×630 card of the photo (`/p/[id]/card.jpg`) with the logo and "Vote at crocshots.com". (Changed Dec 17 from the bare photo, which is now WebP and not shown by every link preview.)
- Site URL: https://crocshots.com.
- Set security headers: a CSP that allows only the site itself and the Supabase storage domain for images, `X-Content-Type-Options`, and `Referrer-Policy`.

## Design

The design is modern and simple. **The vote screen is one photo, full screen, with every control laid over it.** Everything over the photo must stay readable on any photo, light or dark.

**Color.** The interface is monochrome. The only color anywhere is the green and red inside the vote icons.

| Token | Value | Use |
|---|---|---|
| Ink | `#0A0A0A` | Page background, dark text |
| Graphite | `#2B2B2B` | Surfaces, photo placeholder |
| Smoke | `#A3A3A3` | Secondary text on dark |
| White | `#FFFFFF` | Text and icons over photos, primary button |
| Glass | `rgba(255,255,255,0.14)` fill, `rgba(255,255,255,0.28)` 1px border, `backdrop-filter: blur(18px)` | Buttons and pills over photos |

**Readability over photos.**
- Put a dark gradient scrim at the top, behind the nav, and at the bottom, behind the caption and buttons. The photo shows through clearly in the middle.
- White text over the scrims. Don't use colored text over photos.

**Type.**
- **Space Grotesk 700** for the wordmark and big numbers (the result percentage). The wordmark is lowercase "crocshots", with letter-spacing -0.04em.
- **Space Grotesk 500**, uppercase, letter-spacing 0.14em for the "Croc or not?" eyebrow.
- **Inter** for all other text. Nav is 15px/500, captions 24px/600, meta 15px.

**Logo.** The clog mark (`design/logo/crocshots-mark.svg`) followed by the lowercase wordmark. Show it in white over photos and in ink on light backgrounds.

**Vote buttons.** Two large round glass buttons, 96px on desktop, sitting side by side at the bottom center: **Not** on the left, **Croc** on the right. Each has the icon with a label under it.

**Vote icons** (`design/icons/`). These were traced from the owner's own drawings and are approved. Use them as they are, without redrawing.

| File | Use |
|---|---|
| `croc-thumb-up-small.svg` | Croc button (about 52 to 68px) |
| `croc-thumb-down-small.svg` | Not button |
| `croc-thumb-up.svg` | Large uses (empty states, about page, social images). Has charms. |
| `croc-thumb-down.svg` | Large uses. Has charms. |

- The thumbs-down shows the **back** of the hand, as a real thumbs-down does. Don't replace it with a flipped thumbs-up.
- The small versions have no charms and bolder outlines, so they read clearly at button size.

**Other controls.**
- Skip, Share and Report are small glass controls near the vote buttons.
- The caption and byline sit at the bottom left, for example "Lime Crocs at the beach / by @sandyfeet · 2 hours ago".
- In the nav, the current page is a glass pill and Upload is a solid white pill.

**Phone.** The layout is the same, with the photo filling the screen. The nav compresses, and the vote buttons stay within thumb reach at the bottom. Respect the safe areas.

**Motion.** Keep it subtle: a quick press state on the vote buttons, and the result bar filling in. Respect `prefers-reduced-motion`.

**Accessibility.**
- Every icon button has an accessible label, such as "Vote Croc" and "Vote Not".
- Focus states are visible over photos.
- Keyboard voting works.
- Text over photos meets contrast with the scrim behind it.

## Done means

- [ ] Vote, Hall of Fame, Fresh, Upload, the single-photo page and Admin all work on the deployed Vercel URL, with crocshots.com pointed at it.
- [ ] A second vote by the same voter on the same photo does nothing, and voters can't vote on their own photos.
- [ ] Hall of Fame ordering follows the Wilson score.
- [ ] Three reports hide a photo, and the admin can approve, hide, unhide and delete it.
- [ ] New uploads wait in the Pending tab until approved; a "Posted without permission" report hides a shot at once and sends it back there.
- [ ] An uploaded photo with GPS data in it is stored with no EXIF data.
- [ ] A phone photo over 4.5 MB uploads successfully.
- [ ] Rate limits still hold across separate serverless instances.
- [ ] The screens match the design canvas on desktop and phone.
- [ ] No Supabase service key, voter ID or uploader ID ever reaches the browser.
