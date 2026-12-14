# Supabase: configuración del MVP

Migración: `migrations/20261123000000_mvp_users.sql` (tablas `profiles` y `favorites`, RLS, triggers).

## 1. Crear el proyecto

1. En https://supabase.com crea un proyecto nuevo.
2. Anota el **Project URL** y la **anon key** (Settings > API).

## 2. Correr la migración

- **SQL Editor:** pega el contenido de `migrations/20261123000000_mvp_users.sql` y ejecútalo.
- **CLI:** desde la raíz del repo, `supabase link --project-ref <ref>` y luego `supabase db push`.

## 3. Habilitar Google

1. En Google Cloud, crea un OAuth client (tipo "Web application").
2. Como redirect URI usa `https://<ref>.supabase.co/auth/v1/callback`.
3. En Supabase: Authentication > Providers > Google. Pega Client ID y Client Secret y guarda.

## 4. URL Configuration

En Authentication > URL Configuration:

- **Site URL:** `https://<dominio-beta>`
- **Redirect URLs:** `https://<dominio-beta>/**` y `http://localhost:*`

## 5. Variables de GitHub Actions

En el repo: Settings > Secrets and variables > Actions, crea:

- `SUPABASE_URL`: el Project URL.
- `SUPABASE_ANON_KEY`: la anon key.

La anon key es pública y puede ir en el front. **Nunca** uses ni subas la `service_role` key.

## 6. Perfiles, aprobación y fotos

Migración: `migrations/20261124000000_profiles_review.sql` (ejecútala después de la de usuarios). Crea `artist_profiles`, `venue_profiles`, `admins` y el bucket `profile-media`.

- **Flujo:** el dueño crea el perfil en `draft` y lo envía a `pending` (se marca `submitted_at`). Un admin lo pasa a `published` (`published_at`) o a `rejected` con `review_note` (máx. 500). Si el dueño edita un perfil `published`, vuelve a `pending`.
- **Límite:** 3 perfiles por cuenta y por tabla.
- **Anon:** solo lee filas `published` y solo columnas públicas (sin `owner_id` ni `review_note`). Desde anon pide columnas explícitas en la consulta.
- **Admins:** se dan de alta a mano en el SQL editor con el `id` de `auth.users`: `insert into public.admins (user_id) values ('<uid>');`. La API no puede leer ni escribir esa tabla. El SQL editor no tiene JWT, así que ahí no se aplican las reglas de dueño (sirve para aprobar a mano).
- **Fotos:** bucket público `profile-media`, máx. 2 MB, JPEG, PNG o WebP. Ruta: `<uid>/<artist|venue>/<profile_id>/<archivo>`. Cada usuario solo escribe en su carpeta. Lo que se sube es legible por URL, pero solo el dueño puede listar su carpeta.
- **Probado:** en Postgres local con stubs de `auth` y `storage`: transiciones, RLS, columnas de anon, límite y re-ejecución idempotente. **No probado:** el storage real de Supabase y PostgREST.

## 7. Revisión de cambios, eventos e historias, reportes y borrar cuenta (14 dic 2026)

Corre en este orden, después de todas las anteriores (123 a 127):

1. `migrations/20261214000000_profile_changes.sql`: un perfil **publicado** ya no se edita directo. El dueño guarda una propuesta en `profile_changes` y el perfil sigue visible como estaba. Un admin la aprueba o rechaza con `review_profile_change(id, 'published'|'rejected', nota)`. Reemplaza el `profile_guard` de la 127, que publicaba ediciones sin revisión.
2. `migrations/20261214000100_content_review.sql`: `events` y `stories` ganan `status` (`pending`, `published`, `rejected`) y `review_note`. Solo se ve lo publicado. **Los eventos e historias que ya existen quedan en `pending`** hasta que un admin los apruebe. Una historia dura 24 horas desde que se aprueba.
3. `migrations/20261214000200_media_immutable.sql`: no se puede sobrescribir una foto ya subida ni reutilizar una ruta que ya usa un perfil, propuesta, evento o historia. Cada foto nueva lleva nombre nuevo.
4. `migrations/20261214000300_reports.sql`: tabla `reports`. Cualquier cuenta puede reportar un perfil, evento o historia (máx. 10 al día). Solo los admins los leen y resuelven.
5. `migrations/20261214000400_account_deletion.sql`: `delete_my_account()` borra la cuenta y, en cascada, perfiles, propuestas, eventos, historias y favoritos. La app borra antes las fotos de la carpeta del usuario; si quedan archivos, la función se niega.

**Verificar qué está aplicado:** pega `checks/estado_migraciones.sql` en el SQL Editor. Solo lee; dice `aplicada` o `falta` por migración y qué versión de `profile_guard` está activa.

**Probado:** `bash tests/run.sh` (Postgres 16 local con stubs de `auth` y `storage`) aplica todas las migraciones dos veces y corre `tests/moderation.test.sql`. **No probado:** Supabase real (storage, PostgREST, borrado en `auth.users`). Pruébalo primero en un proyecto de staging.
