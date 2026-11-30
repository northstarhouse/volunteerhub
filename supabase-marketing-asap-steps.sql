-- Event steps that are due as soon as the event is posted (flyer, website page, ticketing, community calendar listing), not counted back
-- from the event date. They are created the moment an event is published on the app, not only by the daily run. Safe to re-run.
alter table public.marketing_event_steps add column if not exists asap boolean not null default false;

insert into public.marketing_event_steps (key, task, offset_days, sort, asap) values
  ('flyer',             'Event flyer designed',                        0, 1, true),
  ('page-live',         'Event page live on the website',              0, 2, true),
  ('ticketing',         'Tickets / RSVP set up on the website',        0, 3, true),
  ('calendar-listings', 'Community calendar listings',                 0, 4, true),
  ('announce',          'Announcement post',                         -28, 5, false)
on conflict (key) do update set task = excluded.task, offset_days = excluded.offset_days, sort = excluded.sort, asap = excluded.asap, active = true;

-- Tasks already on the list: the as-soon-as-possible ones become due today; renamed ones take the new wording.
update public.media_checklist c set text = s.task
  from public.marketing_event_steps s
  where c.source = 'event' and c.template_key = s.key and not c.done and c.text is distinct from s.task;
update public.media_checklist c set
    due_date = (now() at time zone 'America/Los_Angeles')::date, generated_due = (now() at time zone 'America/Los_Angeles')::date,
    catch_up = false, details = coalesce(c.details, '{}'::jsonb) || jsonb_build_object('asap', true)
  where c.source = 'event' and not c.done and c.template_key in (select key from public.marketing_event_steps where asap);

-- The flyer step reads the event's "Make Flyer" channel (see supabase-marketing-channel-sync.sql).
create or replace function public.marketing_channel_for_step(p_key text) returns text language sql immutable as $$
  select case p_key
    when 'flyer'            then 'Make Flyer'
    when 'page-live'        then 'Website'
    when 'calendar-listings' then 'Go Nevada County Calendar - Community Blast'
    when 'yubanet'          then 'YubaNet Calendar'
    when 'newsletter'       then 'NSH Newsletter'
    when 'nextdoor'         then 'Next Door'
    when 'promo-email'      then 'Send Email Blast'
  end;
$$;
create or replace function public.marketing_step_for_channel(p_channel text) returns text language sql immutable as $$
  select case p_channel
    when 'Make Flyer'                                     then 'flyer'
    when 'Website'                                        then 'page-live'
    when 'Go Nevada County Calendar - Community Blast'    then 'calendar-listings'
    when 'YubaNet Calendar'                               then 'yubanet'
    when 'NSH Newsletter'                                 then 'newsletter'
    when 'Next Door'                                      then 'nextdoor'
    when 'Send Email Blast'                               then 'promo-email'
  end;
$$;

-- The generator, with the as-soon-as-possible steps.
CREATE OR REPLACE FUNCTION public.generate_marketing_tasks()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  today date := (now() at time zone 'America/Los_Angeles')::date;
  mstart date := date_trunc('month', today)::date;
  mkey text := to_char(today, 'YYYY-MM');
  mondays date[];
  qyear int := extract(year from today)::int;
  qnum int := extract(quarter from today)::int;
  qstart date := date_trunc('quarter', today)::date;
  qdue date; qend date; wstart date;
  ev record; st record; it record; ar record; g record; u record;
  due date; n_ins int := 0; i int := 0;
  go_live constant date := '2026-11-28';
begin
  if not (lower(coalesce(auth.jwt() ->> 'email', '')) = 'media@thenorthstarhouse.org' or coalesce(auth.jwt() ->> 'role', '') = 'service_role' or session_user in ('postgres', 'supabase_admin') or current_setting('nsh.marketing_trusted', true) = 'on') then
    raise exception 'not allowed';
  end if;

  for ev in select id, title, (start_at at time zone coalesce(nullif(time_zone, ''), 'America/Los_Angeles'))::date as d from site_events
    where status = 'published' and start_at is not null and not coalesce(date_tbd, false) and (start_at at time zone 'America/Los_Angeles')::date >= today - 3
  loop
    for st in select * from marketing_event_steps where active order by sort loop
      due := case when st.asap then today else ev.d + st.offset_days end;   -- as-soon-as-possible steps are due the day the event is posted
      continue when due < go_live and not st.asap;
      insert into media_checklist (text, due_date, generated_due, source, source_ref, template_key, details, catch_up)
      values (st.task, greatest(due, today), due, 'event', ev.id::text, st.key, jsonb_build_object('event_title', ev.title, 'event_date', ev.d, 'asap', st.asap), due < today)
      on conflict (source, source_ref, template_key) where source is not null do nothing;
      if found then n_ins := n_ins + 1; end if;
    end loop;
    update media_checklist c set due_date = greatest(ev.d + s.offset_days, today), generated_due = ev.d + s.offset_days,
        details = coalesce(c.details, '{}'::jsonb) || jsonb_build_object('event_title', ev.title, 'event_date', ev.d), archived_at = null
      from marketing_event_steps s
      where c.source = 'event' and c.source_ref = ev.id::text and c.template_key = s.key and not c.done
        and not s.asap and c.generated_due is distinct from ev.d + s.offset_days;
  end loop;
  update media_checklist c set archived_at = now()
    where c.source = 'event' and not c.done and c.archived_at is null
      and not exists (select 1 from site_events e where e.id::text = c.source_ref and (e.status = 'published' or (e.status = 'archived' and e.start_at < now())));

  select array_agg(d::date order by d) into mondays from generate_series(mstart, (mstart + interval '1 month' - interval '1 day')::date, interval '1 day') d where extract(isodow from d) = 1;
  for it in select * from marketing_posting_items where active and mstart > go_live order by sort loop
    due := mondays[(i % array_length(mondays, 1)) + 1];
    i := i + 1;
    insert into media_checklist (text, due_date, generated_due, source, source_ref, template_key, done, done_at, catch_up)
    select it.task, greatest(due, today), due, 'monthly', mkey, it.key, coalesce(l.done, false), case when l.done then coalesce(l.updated_at, now()) end, due < today
      from (select 1) x left join marketing_posting_log l on l.month = mkey and l.item_key = it.key
    on conflict (source, source_ref, template_key) where source is not null do nothing;
    if found then n_ins := n_ins + 1; end if;
  end loop;

  qend := (qstart + interval '3 months' - interval '1 day')::date; wstart := greatest(qstart, today);
  for ar in select * from (values ('Events','Events',1), ('Construction','Construction',2), ('Grounds','Grounds',3), ('Fundraising','Development',4)) v(area, label, sort) loop
    select * into g from "Op Quarter Goals" where area = ar.area order by year desc, quarter desc, created_at desc limit 1;
    select * into u from "Op Quarterly Updates" where area = ar.area and g.year is not null and year = g.year and quarter = g.quarter order by created_at desc limit 1;
    qdue := wstart + ((2 * ar.sort - 1) * (qend - wstart)) / 8;
    qdue := least(qdue + ((8 - extract(isodow from qdue)::int) % 7), qend);
    insert into media_checklist (text, due_date, generated_due, source, source_ref, template_key, catch_up)
    values ('Quarterly post: ' || ar.label, qdue, qdue, 'quarterly', qyear || '-Q' || qnum || ':' || ar.area, 'area-post', false)
    on conflict (source, source_ref, template_key) where source is not null do nothing;
    if found then n_ins := n_ins + 1; end if;
    update media_checklist set details = jsonb_build_object('area', ar.label,
        'goals_quarter', case when g.year is null then null else g.quarter || ' ' || g.year end,
        'stale', g.year is null or g.year < qyear or (g.year = qyear and g.quarter < ('Q' || qnum)),
        'primary_focus', g.primary_focus,
        'goals', case when g.year is null then '[]'::jsonb else jsonb_build_array(
            jsonb_build_object('text', g.goal_1, 'status', nullif(g.goal_1_status, ''), 'summary', nullif(g.goal_1_summary, '')),
            jsonb_build_object('text', g.goal_2, 'status', nullif(g.goal_2_status, ''), 'summary', nullif(g.goal_2_summary, '')),
            jsonb_build_object('text', g.goal_3, 'status', nullif(g.goal_3_status, ''), 'summary', nullif(g.goal_3_summary, ''))) end,
        'extra_goals', coalesce(to_jsonb(g.extra_goals), '[]'::jsonb), 'successes', nullif(u.successes, ''))
      where source = 'quarterly' and source_ref = qyear || '-Q' || qnum || ':' || ar.area and not done;
  end loop;

  return jsonb_build_object('created', n_ins);
end; $function$;

-- Posting (publishing) an event creates its tasks right away. Saving the event never fails because of this.
create or replace function public.site_event_marketing_tasks() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'published' and (tg_op = 'INSERT' or old.status is distinct from 'published' or old.start_at is distinct from new.start_at) then
    begin
      perform set_config('nsh.marketing_trusted', 'on', true);
      perform public.generate_marketing_tasks();
    exception when others then
      raise warning 'marketing tasks for new event failed: %', sqlerrm;
    end;
  end if;
  return new;
end; $$;
drop trigger if exists site_events_marketing_tasks on public.site_events;
create trigger site_events_marketing_tasks after insert or update of status, start_at on public.site_events
  for each row execute function public.site_event_marketing_tasks();

-- Create the new steps for events that are already posted.
begin;
select set_config('nsh.marketing_trusted', 'on', true);
select public.generate_marketing_tasks();
commit;
