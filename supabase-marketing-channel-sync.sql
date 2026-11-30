-- The event's marketing channels (Events Committee > event > Marketing channels: Community Calendar, Newsletter, ...) and the
-- My Checklist event steps read each other: checking one checks the other. Events are matched by title, steps to channels as below.
-- Safe to re-run. Anything already done on the channel side is carried over once, when this runs.
create or replace function public.marketing_channel_for_step(p_key text) returns text language sql immutable as $$
  select case p_key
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
    when 'Website'                                        then 'page-live'
    when 'Go Nevada County Calendar - Community Blast'    then 'calendar-listings'
    when 'YubaNet Calendar'                               then 'yubanet'
    when 'NSH Newsletter'                                 then 'newsletter'
    when 'Next Door'                                      then 'nextdoor'
    when 'Send Email Blast'                               then 'promo-email'
  end;
$$;

-- My Checklist -> the event's channel checklist
create or replace function public.media_checklist_to_channels()
returns trigger language plpgsql security definer set search_path = public as $$
declare ch text; ev uuid; cur boolean; today text := to_char((now() at time zone 'America/Los_Angeles')::date, 'YYYY-MM-DD');
begin
  if new.source = 'event' and new.done is distinct from old.done and new.details ? 'event_title' then
    ch := public.marketing_channel_for_step(new.template_key);
    if ch is null then return new; end if;
    select ec.id into ev from public.events_committee ec where lower(btrim(ec.name)) = lower(btrim(new.details ->> 'event_title')) limit 1;
    if ev is null then return new; end if;
    select coalesce((a.pre_data -> 'channels' -> ch ->> 'done')::boolean, false) into cur
      from public.events_committee_areas a where a.event_id = ev and a.area_key = 'marketing';
    if cur is distinct from new.done then
      insert into public.events_committee_areas (event_id, area_key, owner_name, pre_data, updated_at)
      values (ev, 'marketing', 'Haley Wright',
              jsonb_build_object('channels', jsonb_build_object(ch, jsonb_build_object('done', new.done, 'date', case when new.done then today else '' end))), now())
      on conflict (event_id, area_key) do update set
        pre_data = jsonb_set(coalesce(events_committee_areas.pre_data, '{}'::jsonb), '{channels}',
                    coalesce(events_committee_areas.pre_data -> 'channels', '{}'::jsonb)
                    || jsonb_build_object(ch, jsonb_build_object('done', new.done,
                         'date', case when new.done then coalesce(nullif(events_committee_areas.pre_data -> 'channels' -> ch ->> 'date', ''), today) else coalesce(events_committee_areas.pre_data -> 'channels' -> ch ->> 'date', '') end))),
        updated_at = now();
    end if;
  end if;
  return new;
end; $$;
drop trigger if exists media_checklist_channel_sync on public.media_checklist;
create trigger media_checklist_channel_sync after update of done on public.media_checklist
  for each row execute function public.media_checklist_to_channels();

-- The event's channel checklist -> My Checklist
create or replace function public.channels_to_media_checklist()
returns trigger language plpgsql security definer set search_path = public as $$
declare ch text; v jsonb; nm text; step text; isdone boolean;
begin
  if new.area_key = 'marketing' and jsonb_typeof(new.pre_data -> 'channels') = 'object' then
    select ec.name into nm from public.events_committee ec where ec.id = new.event_id;
    if nm is null then return new; end if;
    for ch, v in select * from jsonb_each(new.pre_data -> 'channels') loop
      step := public.marketing_step_for_channel(ch);
      continue when step is null;
      isdone := coalesce((v ->> 'done')::boolean, false);
      update public.media_checklist m set done = isdone,
          done_at = case when isdone then coalesce(nullif(v ->> 'date', '')::timestamptz, now()) end
        where m.source = 'event' and m.template_key = step
          and lower(btrim(m.details ->> 'event_title')) = lower(btrim(nm))
          and m.done is distinct from isdone;
    end loop;
  end if;
  return new;
end; $$;
drop trigger if exists channels_media_checklist_sync on public.events_committee_areas;
create trigger channels_media_checklist_sync after insert or update of pre_data on public.events_committee_areas
  for each row execute function public.channels_to_media_checklist();

-- Carry over what is already done on the channel side.
update public.events_committee_areas set pre_data = pre_data where area_key = 'marketing';
