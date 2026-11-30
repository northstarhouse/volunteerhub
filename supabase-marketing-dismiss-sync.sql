-- Dismissing (x) an event task on My Checklist crosses it out on that event's Marketing Checklist (Event Overviews).
-- If the event's Marketing Checklist does not have that step yet, it is added already crossed out. Safe to re-run.
-- (The cross-out does not mark the event's marketing channel as done: a dismissed task was not necessarily carried out.)

-- The Marketing Checklist -> My Checklist sync stands down while this runs, so the dismissed task is not marked done.
create or replace function public.overview_to_media_checklist()
returns trigger language plpgsql security definer set search_path = public as $$
declare x jsonb;
begin
  if current_setting('nsh.skip_overview_sync', true) = 'on' then return new; end if;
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

create or replace function public.media_checklist_dismiss_to_overview()
returns trigger language plpgsql security definer set search_path = public as $$
declare st record;
begin
  if new.source = 'event' and old.archived_at is null and new.archived_at is not null and not new.done
     and new.template_key is not null and new.details ? 'event_title' then
    select * into st from public.marketing_event_steps where key = new.template_key;
    perform set_config('nsh.skip_overview_sync', 'on', true);
    update public.event_overview_cards c set
        checklist = case
          when exists (select 1 from jsonb_array_elements(c.checklist) x where x ->> 'key' = new.template_key)
            then (select jsonb_agg(case when x ->> 'key' = new.template_key then jsonb_set(x, '{done}', 'true'::jsonb) else x end order by ord)
                    from jsonb_array_elements(c.checklist) with ordinality as t(x, ord))
          else c.checklist || jsonb_build_array(
                 jsonb_build_object('label', coalesce(st.task, new.text), 'key', new.template_key, 'done', true)
                 || case when coalesce(st.asap, false) then jsonb_build_object('when', 'As soon as possible')
                         when st.offset_days is not null and st.offset_days < 0 then jsonb_build_object('days', -st.offset_days)
                         else '{}'::jsonb end)
        end,
        updated_at = now()
      where lower(trim(c.event_name)) = lower(trim(new.details ->> 'event_title')) and jsonb_typeof(c.checklist) = 'array';
    perform set_config('nsh.skip_overview_sync', 'off', true);
  end if;
  return new;
end; $$;
drop trigger if exists media_checklist_dismiss_sync on public.media_checklist;
create trigger media_checklist_dismiss_sync after update of archived_at on public.media_checklist
  for each row execute function public.media_checklist_dismiss_to_overview();
