-- My Checklist (Volunteer Hub) event steps, version 2. Safe to run more than once.
--  1. Steps that had a comma are now separate lines ("Newsletter mention, Google Ads check" and
--     "Reminder post, community calendar listings"), and the standard timeline of marketing steps is added.
--     Each step is counted back from the event date (offset_days is negative = before the event).
--  2. Two-way sync with each event's "Marketing Checklist" in the Portal / Hub Event Overviews (event_overview_cards.checklist):
--     checking a step in one place checks it in the other. Steps are matched by key, events by title.

insert into public.marketing_event_steps (key, task, offset_days, sort) values
  ('page-live',        'Event page live and ticket link ready',          -42,  1),
  ('post-2',           'Social media post #2 — Event highlights',        -30,  2),
  ('announce',         'Announcement post and flyer',                    -28,  3),
  ('newsletter',       'Include in monthly newsletter',                  -21,  4),
  ('google-ads',       'Google Ads check',                               -21,  5),
  ('reel',             'Publish promotional reel',                       -21,  6),
  ('nextdoor',         'Share on Nextdoor',                              -21,  7),
  ('reminder',         'Reminder post',                                  -14,  8),
  ('calendar-listings','Community calendar listings',                    -14,  9),
  ('post-3',           'Social media post #3 — Featured experience',     -14, 10),
  ('yubanet',          'Submit to YubaNet',                              -14, 11),
  ('stories-14',       'Instagram & Facebook stories',                   -14, 12),
  ('promo-email',      'Dedicated promotional email',                    -10, 13),
  ('final-push',       'Final push post and stories',                     -7, 14),
  ('post-4',           'Social media post #4 — Event reminder',           -7, 15),
  ('stories-7',        'Instagram & Facebook stories',                    -7, 16),
  ('nextdoor-final',   'Final Nextdoor reminder',                         -3, 17),
  ('stories-3',        'Instagram & Facebook stories',                    -3, 18),
  ('ticket-final',     'Final ticket availability reminder',              -1, 19),
  ('thank-you',        'Thank-you post and photo selects',                 1, 20)
on conflict (key) do update set task = excluded.task, offset_days = excluded.offset_days, sort = excluded.sort, active = true;

-- Tasks already on the list take the new wording (finished ones are left as they were).
update public.media_checklist c set text = s.task
  from public.marketing_event_steps s
  where c.source = 'event' and c.template_key = s.key and not c.done and c.text is distinct from s.task;

-- Sync: a step checked on the My Checklist is checked on the event's Marketing Checklist ...
create or replace function public.media_checklist_to_overview()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.source = 'event' and new.done is distinct from old.done and new.template_key is not null and new.details ? 'event_title' then
    update event_overview_cards c set
        checklist = (select jsonb_agg(case when x ->> 'key' = new.template_key and coalesce((x ->> 'done')::boolean, false) is distinct from new.done
                                           then jsonb_set(x, '{done}', to_jsonb(new.done)) else x end order by ord)
                       from jsonb_array_elements(c.checklist) with ordinality as t(x, ord)),
        updated_at = now()
      where lower(trim(c.event_name)) = lower(trim(new.details ->> 'event_title'))
        and jsonb_typeof(c.checklist) = 'array'
        and exists (select 1 from jsonb_array_elements(c.checklist) x
                    where x ->> 'key' = new.template_key and coalesce((x ->> 'done')::boolean, false) is distinct from new.done);
  end if;
  return new;
end; $$;
drop trigger if exists media_checklist_overview_sync on public.media_checklist;
create trigger media_checklist_overview_sync after update of done on public.media_checklist
  for each row execute function public.media_checklist_to_overview();

-- ... and a step checked on the event's Marketing Checklist is checked on the My Checklist.
create or replace function public.overview_to_media_checklist()
returns trigger language plpgsql security definer set search_path = public as $$
declare x jsonb;
begin
  if jsonb_typeof(new.checklist) = 'array' then
    for x in select * from jsonb_array_elements(new.checklist) loop
      continue when x ->> 'key' is null;
      update media_checklist m set done = coalesce((x ->> 'done')::boolean, false),
          done_at = case when coalesce((x ->> 'done')::boolean, false) then now() end
        where m.source = 'event' and m.template_key = x ->> 'key'
          and lower(trim(m.details ->> 'event_title')) = lower(trim(new.event_name))
          and m.done is distinct from coalesce((x ->> 'done')::boolean, false);
    end loop;
  end if;
  return new;
end; $$;
drop trigger if exists overview_checklist_media_sync on public.event_overview_cards;
create trigger overview_checklist_media_sync after update of checklist on public.event_overview_cards
  for each row execute function public.overview_to_media_checklist();

-- Create the new steps for events that are already on the list.
begin;
select set_config('nsh.marketing_trusted', 'on', true);
select public.generate_marketing_tasks();
commit;
