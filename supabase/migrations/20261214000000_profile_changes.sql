-- Cambios a perfiles ya publicados: el dueño los propone y una admin los aprueba antes de que se vean.
-- Mientras tanto el sitio sigue mostrando la versión aprobada (el perfil no desaparece).
-- Reemplaza el comportamiento de 20261127000000_published_edits.sql. Idempotente.
-- Depende de 20261124000000_profiles_review.sql y 20261125000000_media_paths.sql.

-- 1) Cambios propuestos (uno por perfil) -------------------------------------

create table if not exists public.profile_changes (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  artist_id uuid unique references public.artist_profiles (id) on delete cascade,
  venue_id uuid unique references public.venue_profiles (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 160),
  data jsonb not null default '{}'::jsonb check (pg_column_size(data) < 200000),
  avatar_path text,
  cover_path text,
  status text not null default 'pending' check (status in ('pending', 'rejected')),
  review_note text check (char_length(review_note) <= 500),
  submitted_at timestamptz not null default now(),
  check (num_nonnulls(artist_id, venue_id) = 1),
  check (avatar_path is null or (starts_with(avatar_path, owner_id::text || '/') and position('..' in avatar_path) = 0)),
  check (cover_path is null or (starts_with(cover_path, owner_id::text || '/') and position('..' in cover_path) = 0))
);

create index if not exists profile_changes_status_idx on public.profile_changes (status, submitted_at);
create index if not exists profile_changes_owner_idx on public.profile_changes (owner_id);

-- Quien no es admin siempre deja el cambio «en revisión»: no puede aprobarse ni escribir notas.
create or replace function public.profile_change_guard()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_trusted boolean := current_user in ('postgres', 'service_role', 'supabase_admin');
begin
  if v_trusted then
    return new;
  end if;
  if tg_op = 'UPDATE' and (new.owner_id is distinct from old.owner_id
      or new.artist_id is distinct from old.artist_id
      or new.venue_id is distinct from old.venue_id) then
    raise exception 'el cambio no se puede mover a otro perfil' using errcode = '42501';
  end if;
  new.status := 'pending';
  new.review_note := null;
  new.submitted_at := now();
  return new;
end;
$$;

revoke execute on function public.profile_change_guard() from public, anon, authenticated;

drop trigger if exists profile_changes_guard on public.profile_changes;
create trigger profile_changes_guard
before insert or update on public.profile_changes
for each row execute function public.profile_change_guard();

revoke all on public.profile_changes from anon, authenticated;
grant select, delete on public.profile_changes to authenticated;
grant insert (artist_id, venue_id, name, data, avatar_path, cover_path) on public.profile_changes to authenticated;
grant update (name, data, avatar_path, cover_path) on public.profile_changes to authenticated;
alter table public.profile_changes enable row level security;

-- Solo el dueño (y las admins) ven sus cambios pendientes: nunca son públicos.
drop policy if exists profile_changes_select on public.profile_changes;
create policy profile_changes_select on public.profile_changes for select to authenticated
using (owner_id = (select auth.uid()) or (select public.is_admin()));

-- Solo se proponen cambios a un perfil propio que ya está publicado.
drop policy if exists profile_changes_insert_own on public.profile_changes;
create policy profile_changes_insert_own on public.profile_changes for insert to authenticated
with check (owner_id = (select auth.uid()) and (
  exists (select 1 from public.artist_profiles p where p.id = artist_id and p.owner_id = (select auth.uid()) and p.status = 'published') or
  exists (select 1 from public.venue_profiles p where p.id = venue_id and p.owner_id = (select auth.uid()) and p.status = 'published')));

drop policy if exists profile_changes_update_own on public.profile_changes;
create policy profile_changes_update_own on public.profile_changes for update to authenticated
using (owner_id = (select auth.uid()))
with check (owner_id = (select auth.uid()));

-- El dueño puede descartar su propuesta; una admin también.
drop policy if exists profile_changes_delete on public.profile_changes;
create policy profile_changes_delete on public.profile_changes for delete to authenticated
using (owner_id = (select auth.uid()) or (select public.is_admin()));

-- 2) Guardia de perfiles: un perfil publicado ya no se edita directo --------
-- Igual que la versión de 20261127000000 salvo el bloque «perfil publicado».
-- Marca para la verificación de migraciones: «propone cambios (20261214)».

create or replace function public.profile_guard()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_trusted boolean := current_user in ('postgres', 'service_role', 'supabase_admin');
  v_admin boolean;
begin
  if not v_trusted then
    v_admin := public.is_admin();
  end if;

  if not v_trusted and new.owner_id is distinct from old.owner_id then
    raise exception 'owner_id no es editable' using errcode = '42501';
  end if;

  if not v_trusted and not v_admin then
    -- Slug inmutable para el dueño en cualquier estado (es la URL pública).
    if new.slug is distinct from old.slug then
      raise exception 'slug no es editable' using errcode = '42501';
    end if;
    -- En revisión el admin aprueba exactamente lo que se revisó.
    if old.status = 'pending' and (
         new.name is distinct from old.name
      or new.data is distinct from old.data
      or new.avatar_path is distinct from old.avatar_path
      or new.cover_path is distinct from old.cover_path) then
      raise exception 'el perfil está en revisión' using errcode = '42501';
    end if;
    -- Perfil publicado: el contenido solo cambia con una propuesta aprobada (public.profile_changes).
    -- propone cambios (20261214)
    if old.status = 'published' and new.status = 'published' and (
         new.name is distinct from old.name
      or new.data is distinct from old.data
      or new.avatar_path is distinct from old.avatar_path
      or new.cover_path is distinct from old.cover_path) then
      raise exception 'el perfil está publicado: propone los cambios para revisión' using errcode = '42501';
    end if;
    if new.review_note is distinct from old.review_note then
      raise exception 'review_note solo lo cambia un admin' using errcode = '42501';
    end if;
    if new.published_at is distinct from old.published_at then
      raise exception 'published_at solo lo cambia el sistema' using errcode = '42501';
    end if;
    if new.status = 'rejected' or (new.status = 'published' and old.status <> 'published') then
      raise exception 'el dueño no puede marcar published o rejected' using errcode = '42501';
    end if;
    -- Desde pending el dueño no cambia el estado (lo decide el admin).
    if old.status = 'pending' and new.status <> 'pending' then
      raise exception 'un perfil en revisión no cambia de estado' using errcode = '42501';
    end if;
  end if;

  if new.status = 'published' and old.status <> 'published' then
    new.published_at := now();
  end if;
  if new.status = 'pending' and old.status <> 'pending' then
    new.submitted_at := now();
  end if;

  return new;
end;
$$;

revoke execute on function public.profile_guard() from public, anon, authenticated;

-- 3) Decisión de una admin -----------------------------------------------------
-- Aprobar copia la propuesta al perfil y la borra. Rechazar la deja con nota para el dueño.

create or replace function public.review_profile_change(p_change_id uuid, p_decision text, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_change public.profile_changes;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if not public.is_admin() then
    raise exception 'solo una admin decide' using errcode = '42501';
  end if;
  if p_decision not in ('published', 'rejected') then
    raise exception 'decisión no válida' using errcode = '22023';
  end if;
  if char_length(coalesce(v_note, '')) > 500 then
    raise exception 'nota demasiado larga' using errcode = '22023';
  end if;
  select * into v_change from public.profile_changes where id = p_change_id and status = 'pending' for update;
  if not found then
    raise exception 'cambio-no-encontrado' using errcode = 'P0002';
  end if;

  if p_decision = 'rejected' then
    if char_length(coalesce(v_note, '')) < 10 then
      raise exception 'para rechazar escribe una nota de al menos 10 caracteres' using errcode = '22023';
    end if;
    update public.profile_changes set status = 'rejected', review_note = v_note where id = v_change.id;
    return;
  end if;

  if v_change.artist_id is not null then
    update public.artist_profiles
      set name = v_change.name, data = v_change.data, avatar_path = v_change.avatar_path,
          cover_path = v_change.cover_path, review_note = v_note
      where id = v_change.artist_id and status = 'published';
  else
    update public.venue_profiles
      set name = v_change.name, data = v_change.data, avatar_path = v_change.avatar_path,
          cover_path = v_change.cover_path, review_note = v_note
      where id = v_change.venue_id and status = 'published';
  end if;
  if not found then
    raise exception 'el perfil ya no está publicado' using errcode = 'P0002';
  end if;
  delete from public.profile_changes where id = v_change.id;
end;
$$;

revoke execute on function public.review_profile_change(uuid, text, text) from public, anon;
grant execute on function public.review_profile_change(uuid, text, text) to authenticated;
