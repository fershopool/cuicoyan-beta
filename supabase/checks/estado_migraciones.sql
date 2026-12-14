-- Verificación de SOLO LECTURA: qué migraciones de supabase/migrations están aplicadas en este proyecto.
-- Pégala en el SQL Editor de Supabase y ejecútala. No crea, cambia ni borra nada: solo consulta el catálogo.
-- Cada fila dice «aplicada», «falta» o, para profile_guard, qué versión está activa.

select migracion, estado, detalle from (values
  ('20261123000000_mvp_users',
    case when to_regclass('public.profiles') is not null and to_regclass('public.favorites') is not null then 'aplicada' else 'falta' end,
    'tablas profiles y favorites'),
  ('20261124000000_profiles_review',
    case when to_regclass('public.artist_profiles') is not null and to_regclass('public.venue_profiles') is not null
          and to_regprocedure('public.is_admin()') is not null then 'aplicada' else 'falta' end,
    'tablas artist_profiles, venue_profiles y función is_admin'),
  ('20261125000000_media_paths',
    case when (select count(*) from pg_constraint where conname in ('artist_profiles_media_own', 'venue_profiles_media_own')) = 2
         then 'aplicada' else 'falta' end,
    'restricciones *_media_own (las fotos deben estar en la carpeta del dueño)'),
  ('20261126000000_stories',
    case when to_regclass('public.stories') is not null then 'aplicada' else 'falta' end,
    'tabla stories'),
  ('20261127000000_published_edits',
    case
      when to_regprocedure('public.profile_guard()') is null then 'falta'
      when position('propone cambios (20261214)' in (select prosrc from pg_proc where oid = to_regprocedure('public.profile_guard()'))) > 0
        then 'reemplazada por 20261214000000'
      when position('Editar un perfil publicado lo manda otra vez a revisión' in (select prosrc from pg_proc where oid = to_regprocedure('public.profile_guard()'))) > 0
        then 'falta (activa la versión de 20261124: editar un perfil publicado lo saca del sitio)'
      else 'aplicada (editar un perfil publicado NO pasa por revisión)'
    end,
    'versión activa de la función profile_guard'),
  ('20261128000000_events',
    case when to_regclass('public.events') is not null then 'aplicada' else 'falta' end,
    'tabla events'),
  ('20261214000000_profile_changes',
    case when to_regclass('public.profile_changes') is not null and to_regprocedure('public.review_profile_change(uuid,text,text)') is not null
         then 'aplicada' else 'falta' end,
    'propuestas de cambios a perfiles publicados'),
  ('20261214000100_content_review',
    case when (select count(*) from information_schema.columns where table_schema = 'public'
               and table_name in ('events', 'stories') and column_name = 'status') = 2 then 'aplicada' else 'falta' end,
    'columna status en events y stories'),
  ('20261214000200_media_immutable',
    case when to_regprocedure('public.media_path_in_use(text)') is not null
          and not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'profile_media_update_own')
         then 'aplicada' else 'falta' end,
    'fotos no reemplazables'),
  ('20261214000300_reports',
    case when to_regclass('public.reports') is not null then 'aplicada' else 'falta' end,
    'tabla reports'),
  ('20261214000400_account_deletion',
    case when to_regprocedure('public.delete_my_account()') is not null then 'aplicada' else 'falta' end,
    'función delete_my_account')
) as t (migracion, estado, detalle)
order by migracion;

-- Opcional: si las migraciones se aplicaron con la CLI (`supabase db push`), también quedan registradas aquí.
-- Si esta consulta da error «relation does not exist», se aplicaron a mano en el SQL Editor; usa la tabla de arriba.
-- select version from supabase_migrations.schema_migrations order by version;
