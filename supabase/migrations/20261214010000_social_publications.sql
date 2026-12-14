-- Publicaciones permanentes de perfiles culturales y vinculación opcional de historias.
-- No se envía owner_id al cliente. La base fija dueño y fechas y comprueba derechos.
create table if not exists public.social_posts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  artist_id uuid references public.artist_profiles(id) on delete cascade,
  venue_id uuid references public.venue_profiles(id) on delete cascade,
  event_id uuid references public.events(id) on delete set null,
  body text not null check (char_length(btrim(body)) between 1 and 2000 and char_length(body) <= 2000),
  image_path text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (num_nonnulls(artist_id, venue_id) = 1),
  check (image_path is null or (
    starts_with(image_path, coalesce(artist_id, venue_id)::text || '/post/') and
    image_path ~ '^[0-9a-f-]{36}/post/[0-9a-f-]{36}[.](jpg|png|webp)$'
  ))
);
create index if not exists social_posts_feed_idx on public.social_posts (created_at desc, id desc);
create index if not exists social_posts_artist_feed_idx on public.social_posts (artist_id, created_at desc, id desc) where artist_id is not null;
create index if not exists social_posts_venue_feed_idx on public.social_posts (venue_id, created_at desc, id desc) where venue_id is not null;
create index if not exists social_posts_event_idx on public.social_posts (event_id) where event_id is not null;
create index if not exists social_posts_owner_idx on public.social_posts (owner_id, created_at desc);
create unique index if not exists social_posts_image_idx on public.social_posts (image_path) where image_path is not null;

alter table public.social_posts enable row level security;
revoke all on public.social_posts from public, anon, authenticated;
grant select (id, artist_id, venue_id, event_id, body, image_path, created_at, updated_at) on public.social_posts to anon, authenticated;
grant insert (artist_id, venue_id, event_id, body, image_path) on public.social_posts to authenticated;
grant update (event_id, body, image_path) on public.social_posts to authenticated;
grant delete on public.social_posts to authenticated;

create policy social_posts_published on public.social_posts for select to anon, authenticated using (
  exists (select 1 from public.artist_profiles p where p.id = artist_id and p.status = 'published') or
  exists (select 1 from public.venue_profiles p where p.id = venue_id and p.status = 'published')
);
create policy social_posts_own_read on public.social_posts for select to authenticated
using (owner_id = (select auth.uid()) or (select public.is_admin()));

create policy social_posts_own_insert on public.social_posts for insert to authenticated with check (
  owner_id = (select auth.uid()) and (select auth.jwt() ->> 'is_anonymous') is distinct from 'true' and (
    exists (select 1 from public.artist_profiles p where p.id = artist_id and p.owner_id = (select auth.uid()) and p.status = 'published') or
    exists (select 1 from public.venue_profiles p where p.id = venue_id and p.owner_id = (select auth.uid()) and p.status = 'published')
  ) and (event_id is null or exists (select 1 from public.events e where e.id = event_id and (
    exists (select 1 from public.artist_profiles p where p.id = e.artist_id and p.status = 'published') or
    exists (select 1 from public.venue_profiles p where p.id = e.venue_id and p.status = 'published')
  )))
);
create policy social_posts_own_update on public.social_posts for update to authenticated
using (owner_id = (select auth.uid())) with check (
  owner_id = (select auth.uid()) and (select auth.jwt() ->> 'is_anonymous') is distinct from 'true' and (
    exists (select 1 from public.artist_profiles p where p.id = artist_id and p.owner_id = (select auth.uid()) and p.status = 'published') or
    exists (select 1 from public.venue_profiles p where p.id = venue_id and p.owner_id = (select auth.uid()) and p.status = 'published')
  ) and (event_id is null or exists (select 1 from public.events e where e.id = event_id and (
    exists (select 1 from public.artist_profiles p where p.id = e.artist_id and p.status = 'published') or
    exists (select 1 from public.venue_profiles p where p.id = e.venue_id and p.status = 'published')
  )))
);
create policy social_posts_own_delete on public.social_posts for delete to authenticated
using (owner_id = (select auth.uid()) or (select public.is_admin()));

-- Trigger no invocable por clientes, ejecutado con los derechos del autor de la escritura.
create function public.social_posts_touch() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  new.updated_at := clock_timestamp();
  return new;
end;
$$;
revoke all on function public.social_posts_touch() from public, anon, authenticated;
create trigger social_posts_touch before update on public.social_posts for each row execute function public.social_posts_touch();

-- Las fotos nuevas se identifican por el perfil público, no por la cuenta de acceso.
-- Conserva las rutas de las historias que ya existían en el bucket anterior.
do $$
declare check_name text;
begin
  for check_name in
    select conname from pg_catalog.pg_constraint
    where conrelid = 'public.stories'::regclass and contype = 'c'
      and pg_catalog.pg_get_constraintdef(oid) like '%starts_with(image_path,%owner_id%'
  loop
    execute format('alter table public.stories drop constraint %I', check_name);
  end loop;
end;
$$;
alter table public.stories add constraint stories_author_image_path check (
  (starts_with(image_path, owner_id::text || '/') and position('..' in image_path) = 0
    and split_part(image_path, '/', 2) <> 'story')
  or (starts_with(image_path, coalesce(artist_id, venue_id)::text || '/story/')
    and image_path ~ '^[0-9a-f-]{36}/story/[0-9a-f-]{36}[.](jpg|png|webp)$')
);
alter table public.stories add column if not exists event_id uuid references public.events(id) on delete set null;
create index if not exists stories_event_idx on public.stories (event_id) where event_id is not null;
create index if not exists stories_image_idx on public.stories (image_path);
grant select (event_id) on public.stories to anon;
grant insert (event_id) on public.stories to authenticated;
drop policy if exists stories_insert_own on public.stories;
create policy stories_insert_own on public.stories for insert to authenticated with check (
  owner_id = (select auth.uid()) and (select auth.jwt() ->> 'is_anonymous') is distinct from 'true' and (
    exists (select 1 from public.artist_profiles p where p.id = artist_id and p.owner_id = (select auth.uid()) and p.status = 'published') or
    exists (select 1 from public.venue_profiles p where p.id = venue_id and p.owner_id = (select auth.uid()) and p.status = 'published')
  ) and (event_id is null or exists (select 1 from public.events e where e.id = event_id and (
    exists (select 1 from public.artist_profiles p where p.id = e.artist_id and p.status = 'published') or
    exists (select 1 from public.venue_profiles p where p.id = e.venue_id and p.status = 'published')
  )))
);

-- Las fotos NUEVAS usan URLs temporales. Las historias de la beta todavía leen profile-media.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('social-media', 'social-media', false, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy social_media_owner_upload on storage.objects for insert to authenticated with check (
  bucket_id = 'social-media' and
  (select auth.jwt() ->> 'is_anonymous') is distinct from 'true' and
  name ~ '^[0-9a-f-]{36}/(post|story)/[0-9a-f-]{36}[.](jpg|png|webp)$' and (
    exists (select 1 from public.artist_profiles p
      where p.owner_id = (select auth.uid()) and p.status = 'published'
        and p.id::text = split_part(storage.objects.name, '/', 1)) or
    exists (select 1 from public.venue_profiles p
      where p.owner_id = (select auth.uid()) and p.status = 'published'
        and p.id::text = split_part(storage.objects.name, '/', 1))
  )
);
create policy social_media_published_read on storage.objects for select to anon, authenticated using (
  bucket_id = 'social-media' and (
    exists (select 1 from public.social_posts s where s.image_path = name and (
      exists (select 1 from public.artist_profiles p where p.id = s.artist_id and p.status = 'published') or
      exists (select 1 from public.venue_profiles p where p.id = s.venue_id and p.status = 'published')
    )) or
    exists (select 1 from public.stories s where s.image_path = name and s.expires_at > now() and (
      exists (select 1 from public.artist_profiles p where p.id = s.artist_id and p.status = 'published') or
      exists (select 1 from public.venue_profiles p where p.id = s.venue_id and p.status = 'published')
    ))
  )
);
create policy social_media_own_read on storage.objects for select to authenticated
using (bucket_id = 'social-media' and (
  exists (select 1 from public.artist_profiles p where p.owner_id = (select auth.uid()) and p.id::text = split_part(storage.objects.name, '/', 1)) or
  exists (select 1 from public.venue_profiles p where p.owner_id = (select auth.uid()) and p.id::text = split_part(storage.objects.name, '/', 1))
));
create policy social_media_own_delete on storage.objects for delete to authenticated
using (bucket_id = 'social-media' and (
  exists (select 1 from public.artist_profiles p where p.owner_id = (select auth.uid()) and p.id::text = split_part(storage.objects.name, '/', 1)) or
  exists (select 1 from public.venue_profiles p where p.owner_id = (select auth.uid()) and p.id::text = split_part(storage.objects.name, '/', 1))
));
