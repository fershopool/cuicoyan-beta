-- Extiende la agenda: no recrea tablas ni cambia el organizador de un evento existente.
-- Requiere events, artist_profiles y venue_profiles de la beta de Cuicoyan.
alter table public.events add column if not exists cancelled boolean not null default false,
  add column if not exists changed_at timestamptz not null default now();
grant select (cancelled, changed_at) on public.events to anon, authenticated;
grant update (title, starts_at, description, place, price, category, cancelled) on public.events to authenticated;
create or replace function public.cuicoyan_event_stamp()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.changed_at := clock_timestamp();
  return new;
end;
$$;
revoke all on function public.cuicoyan_event_stamp() from public, anon, authenticated;
drop trigger if exists cuicoyan_event_stamp on public.events;
create trigger cuicoyan_event_stamp before update on public.events
for each row execute function public.cuicoyan_event_stamp();
drop policy if exists events_update_organizer on public.events;
create policy events_update_organizer on public.events for update to authenticated
using (owner_id = (select auth.uid()) and not cancelled)
with check (owner_id = (select auth.uid()) and (
  exists (select 1 from public.artist_profiles a where a.id = artist_id and a.owner_id = (select auth.uid()) and a.status = 'published') or
  exists (select 1 from public.venue_profiles v where v.id = venue_id and v.owner_id = (select auth.uid()) and v.status = 'published')
));

-- Las invitaciones no dan permiso de editar el evento, ni crédito público hasta aceptar.
create table if not exists public.event_credits (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  artist_id uuid references public.artist_profiles(id) on delete cascade,
  venue_id uuid references public.venue_profiles(id) on delete cascade,
  accepted boolean not null default false,
  check (num_nonnulls(artist_id, venue_id) = 1),
  unique(event_id, artist_id)
);
create unique index if not exists event_credits_one_venue on public.event_credits(event_id) where venue_id is not null;
create index if not exists event_credits_artist on public.event_credits(artist_id);
create index if not exists event_credits_venue on public.event_credits(venue_id);
alter table public.event_credits enable row level security;
revoke all on public.event_credits from public, anon, authenticated;
grant select on public.event_credits to anon, authenticated;
grant insert(event_id, artist_id, venue_id), update(accepted), delete on public.event_credits to authenticated;
drop policy if exists event_credits_public on public.event_credits;
create policy event_credits_public on public.event_credits for select to anon, authenticated
using (accepted and exists (select 1 from public.events e where e.id = event_id) and (
  exists (select 1 from public.artist_profiles a where a.id = artist_id and a.status = 'published') or
  exists (select 1 from public.venue_profiles v where v.id = venue_id and v.status = 'published')
));
drop policy if exists event_credits_parties on public.event_credits;
create policy event_credits_parties on public.event_credits for select to authenticated
using (
  exists (select 1 from public.events e where e.id = event_id and e.owner_id = (select auth.uid())) or
  exists (select 1 from public.artist_profiles a where a.id = artist_id and a.owner_id = (select auth.uid())) or
  exists (select 1 from public.venue_profiles v where v.id = venue_id and v.owner_id = (select auth.uid()))
);
drop policy if exists event_credits_invite on public.event_credits;
create policy event_credits_invite on public.event_credits for insert to authenticated
with check (
  not accepted and exists (select 1 from public.events e where e.id = event_id
    and e.owner_id = (select auth.uid()) and not e.cancelled and e.starts_at > now()
    and (event_credits.venue_id is null or e.venue_id is null)
    and (event_credits.artist_id is null or e.artist_id is distinct from event_credits.artist_id))
  and (exists (select 1 from public.artist_profiles a where a.id = artist_id and a.status = 'published') or
       exists (select 1 from public.venue_profiles v where v.id = venue_id and v.status = 'published'))
);
drop policy if exists event_credits_accept on public.event_credits;
create policy event_credits_accept on public.event_credits for update to authenticated
using (not accepted and (
  exists (select 1 from public.artist_profiles a where a.id = artist_id and a.owner_id = (select auth.uid()) and a.status = 'published') or
  exists (select 1 from public.venue_profiles v where v.id = venue_id and v.owner_id = (select auth.uid()) and v.status = 'published')
))
with check (accepted and exists (select 1 from public.events e where e.id = event_id and not e.cancelled and e.starts_at > now()));
drop policy if exists event_credits_revoke on public.event_credits;
create policy event_credits_revoke on public.event_credits for delete to authenticated
using (
  exists (select 1 from public.events e where e.id = event_id and e.owner_id = (select auth.uid())) or
  exists (select 1 from public.artist_profiles a where a.id = artist_id and a.owner_id = (select auth.uid())) or
  exists (select 1 from public.venue_profiles v where v.id = venue_id and v.owner_id = (select auth.uid()))
);

-- La participación es privada. El aviso se calcula contra la versión vista del evento.
create table if not exists public.event_responses (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  event_id uuid not null references public.events(id) on delete cascade,
  response text not null check (response in ('interested', 'going')),
  seen_change timestamptz not null default now(),
  primary key (user_id,event_id)
);
create index if not exists event_responses_event on public.event_responses(event_id);
alter table public.event_responses enable row level security;
revoke all on public.event_responses from public, anon, authenticated;
grant select, delete, insert(event_id,response,seen_change), update(response,seen_change) on public.event_responses to authenticated;
drop policy if exists event_responses_self on public.event_responses;
create policy event_responses_self on public.event_responses for all to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()) and exists (
  select 1 from public.events e where e.id = event_id and not e.cancelled and e.starts_at > now()
));
