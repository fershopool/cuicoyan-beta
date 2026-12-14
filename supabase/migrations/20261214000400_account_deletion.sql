-- Borrar mi cuenta desde Mi cuenta. Idempotente.
-- Borra la fila de auth.users; en cascada se van perfiles, favoritos, artistas, foros, eventos, historias,
-- propuestas de cambios y la fila de admin. Los reportes que hizo la cuenta quedan sin autor.
-- Las fotos se borran antes desde la app (el dueño puede borrar su carpeta del bucket): Supabase no deja
-- borrar una cuenta que todavía es dueña de archivos, así que la función se detiene si queda alguno.
-- Pruébala primero en un proyecto de prueba de Supabase antes de producción.

create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'sin-sesion' using errcode = '42501';
  end if;
  if exists (select 1 from storage.objects o where o.owner = v_uid
      or (o.bucket_id = 'profile-media' and (storage.foldername(o.name))[1] = v_uid::text)) then
    raise exception 'quedan-archivos' using errcode = 'P0001';
  end if;
  delete from auth.users where id = v_uid;
end;
$$;

revoke execute on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
