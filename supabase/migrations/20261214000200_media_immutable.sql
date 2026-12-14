-- Una foto ya guardada no se puede reemplazar por otra con el mismo nombre. Idempotente.
-- Antes: subir con upsert sobrescribía el archivo de una foto aprobada sin pasar por revisión.
-- Ahora: no hay UPDATE sobre storage.objects y no se puede volver a subir a una ruta que un perfil,
-- una propuesta de cambios, un evento o una historia ya usan (aunque se haya borrado el archivo).
-- Depende de 20261214000000_profile_changes.sql y 20261214000100_content_review.sql.

create or replace function public.media_path_in_use(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    -- Fuera de la carpeta propia se trata como ocupada (la política de subida ya lo impide).
    split_part(coalesce(p_name, ''), '/', 1) is distinct from (select auth.uid())::text
    or exists (select 1 from public.artist_profiles p where p.owner_id::text = split_part(p_name, '/', 1)
      and (p.avatar_path = p_name or p.cover_path = p_name or strpos(p.data::text, p_name) > 0))
    or exists (select 1 from public.venue_profiles p where p.owner_id::text = split_part(p_name, '/', 1)
      and (p.avatar_path = p_name or p.cover_path = p_name or strpos(p.data::text, p_name) > 0))
    or exists (select 1 from public.profile_changes c where c.owner_id::text = split_part(p_name, '/', 1)
      and (c.avatar_path = p_name or c.cover_path = p_name or strpos(c.data::text, p_name) > 0))
    or exists (select 1 from public.events e where e.image_path = p_name)
    or exists (select 1 from public.stories s where s.image_path = p_name);
$$;

revoke execute on function public.media_path_in_use(text) from public, anon;
grant execute on function public.media_path_in_use(text) to authenticated;

drop policy if exists profile_media_update_own on storage.objects;

drop policy if exists profile_media_insert_own on storage.objects;
create policy profile_media_insert_own on storage.objects
for insert to authenticated
with check (bucket_id = 'profile-media'
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and not public.media_path_in_use(name));
