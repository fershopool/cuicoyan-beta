-- La revisión es solo para publicar la primera vez: editar un perfil publicado ya no lo regresa a revisión.
-- El resto de las reglas no cambia (el dueño sigue sin poder publicarse ni cambiar slug o notas). Idempotente.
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

