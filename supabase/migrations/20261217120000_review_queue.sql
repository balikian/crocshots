-- Review queue (Dec 17): every new upload waits for the admin's approval.
--
-- needs_review marks a shot that is waiting in the admin's Pending tab. Such a
-- shot is always hidden, so every visibility check (`not hidden`) keeps
-- working unchanged. A shot lands in the queue when:
--   - it is uploaded (the column defaults below),
--   - someone reports it "Posted without permission" (hidden at once: that
--     report is how people ask for a takedown),
--   - it reaches 3 reports of any kind.
-- Approving takes it out of the queue and makes it visible; denying deletes it.
-- A shot the admin hides by hand is hidden without needing review.

-- Shots already on the site count as reviewed.
alter table crocshots.photos add column needs_review boolean not null default false;

-- New rows start hidden and waiting, even if the insert forgets to say so.
alter table crocshots.photos alter column needs_review set default true;
alter table crocshots.photos alter column hidden set default true;

alter table crocshots.photos
  add constraint photos_review_is_hidden check (not needs_review or hidden);

create index photos_review on crocshots.photos (created_at) where needs_review;

-- Report a photo once per voter. "Posted without permission" hides it at once;
-- any other reason hides it at the third report. Either way it goes back to
-- the review queue.
create or replace function crocshots.report_photo(p_photo_id text, p_voter_id text, p_reason text)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_photo    crocshots.photos%rowtype;
  v_inserted int;
  v_hide     boolean;
begin
  select * into v_photo from crocshots.photos where id = p_photo_id for update;
  if not found or v_photo.hidden then
    raise exception 'photo_not_found' using errcode = 'P0002';
  end if;

  insert into crocshots.reports (photo_id, voter_id, reason)
  values (p_photo_id, p_voter_id, p_reason)
  on conflict (photo_id, voter_id) do nothing;
  get diagnostics v_inserted = row_count;

  if v_inserted = 1 then
    v_hide := p_reason = 'no_permission' or v_photo.reports + 1 >= 3;
    update crocshots.photos p
       set reports      = p.reports + 1,
           hidden       = p.hidden or v_hide,
           needs_review = p.needs_review or v_hide
     where p.id = p_photo_id
    returning * into v_photo;
  end if;

  return jsonb_build_object(
    'counted', v_inserted = 1,
    'hidden',  v_photo.hidden
  );
end
$$;

-- Admin "Approve": clear every report, take it out of the queue and show it.
create or replace function crocshots.approve_photo(p_photo_id text)
returns void
language plpgsql
set search_path = ''
as $$
begin
  delete from crocshots.reports where photo_id = p_photo_id;
  update crocshots.photos
     set reports = 0, hidden = false, needs_review = false
   where id = p_photo_id;
end
$$;

-- `create or replace` keeps the grants from the first migration, but say it
-- again in case this runs somewhere they were changed.
revoke execute on function
  crocshots.report_photo(text, text, text),
  crocshots.approve_photo(text)
from public, anon, authenticated;

grant execute on function
  crocshots.report_photo(text, text, text),
  crocshots.approve_photo(text)
to service_role;

-- Let the Data API see the new column straight away.
notify pgrst, 'reload schema';
