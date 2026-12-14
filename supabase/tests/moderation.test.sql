-- Pruebas de las migraciones de moderación en Postgres local con stubs (supabase/tests/run.sh).
\set ON_ERROR_STOP 1
\set QUIET 1

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.test'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.test'),
  ('00000000-0000-0000-0000-00000000000c', 'c@example.test');
insert into public.admins (user_id) values ('00000000-0000-0000-0000-00000000000c');

-- 1) A crea un perfil, lo envía y una admin lo aprueba.
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
insert into public.artist_profiles (id, owner_id, slug, name, status, avatar_path)
  values ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'luna-abcd', 'Luna', 'draft',
          '00000000-0000-0000-0000-00000000000a/artist/10000000-0000-0000-0000-000000000001/avatar-1.png');
update public.artist_profiles set status = 'pending' where id = '10000000-0000-0000-0000-000000000001';
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000c';
update public.artist_profiles set status = 'published' where id = '10000000-0000-0000-0000-000000000001';

-- 2) El dueño ya no puede cambiar el contenido de un perfil publicado de forma directa.
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
do $$ begin
  update public.artist_profiles set name = 'Luna (cambio sin revisar)' where id = '10000000-0000-0000-0000-000000000001';
  raise exception 'FALLO: editó un perfil publicado sin revisión';
exception when insufficient_privilege then null; end $$;
do $$ begin
  update public.artist_profiles set avatar_path = '00000000-0000-0000-0000-00000000000a/artist/10000000-0000-0000-0000-000000000001/avatar-2.png' where id = '10000000-0000-0000-0000-000000000001';
  raise exception 'FALLO: cambió la foto de un perfil publicado sin revisión';
exception when insufficient_privilege then null; end $$;

-- 3) El dueño propone el cambio: queda en revisión y solo lo ven él y las admins.
insert into public.profile_changes (artist_id, name, data, avatar_path)
  values ('10000000-0000-0000-0000-000000000001', 'Luna Mestiza', '{"bio":"nueva"}',
          '00000000-0000-0000-0000-00000000000a/artist/10000000-0000-0000-0000-000000000001/avatar-2.png');
do $$ begin
  if (select status from public.profile_changes) <> 'pending' then raise exception 'FALLO: el cambio no quedó en revisión'; end if;
  if (select name from public.artist_profiles where id = '10000000-0000-0000-0000-000000000001') <> 'Luna' then raise exception 'FALLO: el sitio no muestra la versión aprobada'; end if;
end $$;
do $$ begin
  update public.profile_changes set status = 'published';
  raise exception 'FALLO: el dueño aprobó su propio cambio';
exception when insufficient_privilege then null; end $$;
do $$ begin
  perform public.review_profile_change((select id from public.profile_changes), 'published', null);
  raise exception 'FALLO: alguien que no es admin decidió';
exception when insufficient_privilege then null; end $$;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
do $$ begin if (select count(*) from public.profile_changes) <> 0 then raise exception 'FALLO: otra cuenta ve cambios ajenos'; end if; end $$;
reset role; set role anon; set request.jwt.claim.sub = '';
do $$ begin
  perform 1 from public.profile_changes;
  raise exception 'FALLO: anon leyó cambios propuestos';
exception when insufficient_privilege then null; end $$;

-- 4) No hay cambios a un perfil ajeno ni a uno que no está publicado.
reset role; set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
do $$ begin
  insert into public.profile_changes (artist_id, name) values ('10000000-0000-0000-0000-000000000001', 'Secuestro');
  raise exception 'FALLO: propuso cambios a un perfil ajeno';
exception when insufficient_privilege then null; end $$;

-- 5) Rechazar exige nota; aprobar copia el cambio y lo borra.
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000c';
do $$ begin
  perform public.review_profile_change((select id from public.profile_changes), 'rejected', 'corta');
  raise exception 'FALLO: rechazó sin nota suficiente';
exception when invalid_parameter_value then null; end $$;
do $$ begin perform public.review_profile_change((select id from public.profile_changes), 'rejected', 'La foto no corresponde al proyecto.'); end $$;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
do $$ begin if (select review_note from public.profile_changes) is null then raise exception 'FALLO: el dueño no ve la nota de rechazo'; end if; end $$;
update public.profile_changes set name = 'Luna Mestiza' where artist_id = '10000000-0000-0000-0000-000000000001';
do $$ begin if (select status from public.profile_changes) <> 'pending' then raise exception 'FALLO: editar un cambio rechazado no lo regresó a revisión'; end if; end $$;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000c';
do $$ begin perform public.review_profile_change((select id from public.profile_changes), 'published', null); end $$;
do $$ begin
  if (select name from public.artist_profiles where id = '10000000-0000-0000-0000-000000000001') <> 'Luna Mestiza' then raise exception 'FALLO: aprobar no copió el cambio'; end if;
  if (select count(*) from public.profile_changes) <> 0 then raise exception 'FALLO: el cambio aprobado no se borró'; end if;
end $$;

-- 6) Eventos: nacen en revisión, el público no los ve hasta que una admin los aprueba.
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
insert into public.events (artist_id, title, starts_at) values ('10000000-0000-0000-0000-000000000001', 'Fandango', now() + interval '2 days');
do $$ begin if (select status from public.events) <> 'pending' then raise exception 'FALLO: el evento no nació en revisión'; end if; end $$;
do $$ begin
  update public.events set status = 'published';
  if (select status from public.events) <> 'pending' then raise exception 'FALLO: el dueño publicó su evento'; end if;
exception when insufficient_privilege then null; end $$;
reset role; set role anon; set request.jwt.claim.sub = '';
do $$ begin if (select count(*) from public.events) <> 0 then raise exception 'FALLO: anon ve un evento sin revisar'; end if; end $$;
reset role; set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
do $$ begin if (select count(*) from public.events) <> 0 then raise exception 'FALLO: otra cuenta ve un evento sin revisar'; end if; end $$;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000c';
update public.events set status = 'published' where status = 'pending';
reset role; set role anon; set request.jwt.claim.sub = '';
do $$ begin if (select count(*) from public.events) <> 1 then raise exception 'FALLO: anon no ve el evento aprobado'; end if; end $$;

-- 7) Historias: en revisión al crearse; al aprobarse duran 24 horas desde la aprobación.
reset role; set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
insert into public.stories (artist_id, image_path) values ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a/artist/10000000-0000-0000-0000-000000000001/story-1.png');
reset role; update public.stories set created_at = now() - interval '20 hours', expires_at = now() + interval '4 hours';
set role anon; set request.jwt.claim.sub = '';
do $$ begin if (select count(*) from public.stories) <> 0 then raise exception 'FALLO: anon ve una historia sin revisar'; end if; end $$;
reset role; set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000c';
update public.stories set status = 'published';
do $$ begin if (select expires_at from public.stories) < now() + interval '23 hours' then raise exception 'FALLO: la historia aprobada no dura 24 horas'; end if; end $$;
reset role; set role anon; set request.jwt.claim.sub = '';
do $$ begin if (select count(*) from public.stories) <> 1 then raise exception 'FALLO: anon no ve la historia aprobada'; end if; end $$;

-- 8) Fotos: no se sobrescriben ni se vuelven a subir a una ruta en uso.
reset role; insert into storage.buckets (id, name, public) values ('profile-media', 'profile-media', true) on conflict do nothing;
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
insert into storage.objects (bucket_id, name, owner) values ('profile-media', '00000000-0000-0000-0000-00000000000a/artist/10000000-0000-0000-0000-000000000001/avatar-3.png', '00000000-0000-0000-0000-00000000000a');
do $$ declare n int; begin
  update storage.objects set owner = owner where name like '00000000-0000-0000-0000-00000000000a/%';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALLO: se pudo sobrescribir una foto'; end if;
end $$;
delete from storage.objects where name = '00000000-0000-0000-0000-00000000000a/artist/10000000-0000-0000-0000-000000000001/avatar-2.png';
do $$ begin
  insert into storage.objects (bucket_id, name, owner) values ('profile-media', '00000000-0000-0000-0000-00000000000a/artist/10000000-0000-0000-0000-000000000001/avatar-2.png', '00000000-0000-0000-0000-00000000000a');
  raise exception 'FALLO: reemplazó la foto aprobada borrándola y subiéndola otra vez';
exception when insufficient_privilege then null; end $$;
do $$ begin
  insert into storage.objects (bucket_id, name, owner) values ('profile-media', '00000000-0000-0000-0000-00000000000b/x.png', '00000000-0000-0000-0000-00000000000a');
  raise exception 'FALLO: subió a una carpeta ajena';
exception when insufficient_privilege then null; end $$;

-- 9) Reportes: cualquier cuenta reporta, nadie más que una admin los lee; máximo 10 al día.
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
insert into public.reports (item_type, item_id, reason, details) values ('artista', '10000000-0000-0000-0000-000000000001', 'ofensivo', 'texto');
do $$ begin if (select count(*) from public.reports) <> 0 then raise exception 'FALLO: quien reporta lee reportes'; end if; end $$;
do $$ begin
  for i in 1..9 loop insert into public.reports (item_type, item_id, reason) values ('evento', gen_random_uuid(), 'spam'); end loop;
  begin
    insert into public.reports (item_type, item_id, reason) values ('evento', gen_random_uuid(), 'spam');
    raise exception 'FALLO: no se limitó a 10 reportes al día';
  exception when check_violation then null; end;
end $$;
reset role; set role anon; set request.jwt.claim.sub = '';
do $$ begin
  insert into public.reports (item_type, item_id, reason) values ('evento', gen_random_uuid(), 'spam');
  raise exception 'FALLO: anon pudo reportar';
exception when insufficient_privilege then null; end $$;
reset role; set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000c';
do $$ begin if (select count(*) from public.reports) <> 10 then raise exception 'FALLO: la admin no ve los reportes'; end if; end $$;
update public.reports set status = 'resolved', resolution_note = 'Perfil despublicado' where reason = 'ofensivo';
do $$ begin if (select resolved_at from public.reports where reason = 'ofensivo') is null then raise exception 'FALLO: sin fecha de resolución'; end if; end $$;

-- 10) Bajar contenido: la admin despublica el perfil y borra el evento.
update public.artist_profiles set status = 'rejected', review_note = 'Despublicado por un reporte.' where id = '10000000-0000-0000-0000-000000000001';
delete from public.events where artist_id = '10000000-0000-0000-0000-000000000001';
reset role; set role anon; set request.jwt.claim.sub = '';
do $$ begin
  if (select count(*) from public.artist_profiles) <> 0 then raise exception 'FALLO: el perfil despublicado sigue visible'; end if;
  if (select count(*) from public.stories) <> 0 then raise exception 'FALLO: historias de un perfil despublicado siguen visibles'; end if;
end $$;

-- 11) Borrar mi cuenta: primero las fotos, luego todo lo demás en cascada.
reset role; set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
do $$ begin
  perform public.delete_my_account();
  raise exception 'FALLO: borró la cuenta con fotos en el bucket';
exception when raise_exception then if sqlerrm <> 'quedan-archivos' then raise; end if; end $$;
delete from storage.objects where name like '00000000-0000-0000-0000-00000000000a/%';
do $$ begin perform public.delete_my_account(); end $$;
reset role;
do $$ begin
  if exists (select 1 from auth.users where id = '00000000-0000-0000-0000-00000000000a') then raise exception 'FALLO: la cuenta sigue'; end if;
  if (select count(*) from public.artist_profiles) + (select count(*) from public.stories) + (select count(*) from public.events) <> 0 then raise exception 'FALLO: quedaron datos de la cuenta'; end if;
end $$;
set role anon; set request.jwt.claim.sub = '';
do $$ begin
  perform public.delete_my_account();
  raise exception 'FALLO: anon llamó delete_my_account';
exception when insufficient_privilege then null; end $$;
reset role;

\echo 'OK: todas las pruebas de moderación pasaron'
