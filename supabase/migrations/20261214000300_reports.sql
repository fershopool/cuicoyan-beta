-- Reportes de abuso sobre perfiles, eventos e historias de la comunidad. Idempotente.
-- Reporta cualquier cuenta con sesión (máximo 10 reportes al día por cuenta); solo las admins los leen.
-- Quien no tiene cuenta usa el correo de contacto del aviso de privacidad.
-- Bajar contenido: las admins ya pueden despublicar perfiles (status = 'rejected'), despublicar o borrar
-- eventos e historias (20261214000100 y las políticas de borrado existentes); aquí solo se agregan los reportes.

create table if not exists public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid default auth.uid() references auth.users (id) on delete set null,
  item_type text not null check (item_type in ('artista', 'foro', 'evento', 'historia')),
  item_id uuid not null,
  reason text not null check (reason in ('spam', 'falso', 'ofensivo', 'derechos', 'datos-personales', 'peligroso', 'otro')),
  details text not null default '' check (char_length(details) <= 1000),
  status text not null default 'open' check (status in ('open', 'resolved')),
  resolution_note text check (char_length(resolution_note) <= 500),
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);

create index if not exists reports_status_idx on public.reports (status, created_at);
create index if not exists reports_reporter_idx on public.reports (reporter_id, created_at);

create or replace function public.report_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    perform pg_advisory_xact_lock(hashtextextended('reports:' || coalesce(new.reporter_id::text, ''), 0));
    if new.reporter_id is not null and (select count(*) from public.reports r
        where r.reporter_id = new.reporter_id and r.created_at > now() - interval '24 hours') >= 10 then
      raise exception 'máximo 10 reportes al día' using errcode = 'check_violation';
    end if;
    new.status := 'open';
    new.resolution_note := null;
    new.resolved_at := null;
    new.created_at := now();
    return new;
  end if;
  if new.status is distinct from old.status then
    new.resolved_at := case when new.status = 'resolved' then now() else null end;
  end if;
  return new;
end;
$$;

revoke execute on function public.report_guard() from public, anon, authenticated;

drop trigger if exists reports_guard on public.reports;
create trigger reports_guard before insert or update on public.reports
for each row execute function public.report_guard();

revoke all on public.reports from anon, authenticated;
grant insert (item_type, item_id, reason, details) on public.reports to authenticated;
grant select on public.reports to authenticated;
grant update (status, resolution_note) on public.reports to authenticated;
alter table public.reports enable row level security;

drop policy if exists reports_insert_own on public.reports;
create policy reports_insert_own on public.reports for insert to authenticated
with check (reporter_id = (select auth.uid()));

-- Quien reporta no vuelve a ver su reporte: solo las admins leen y resuelven.
drop policy if exists reports_select_admin on public.reports;
create policy reports_select_admin on public.reports for select to authenticated
using ((select public.is_admin()));

drop policy if exists reports_update_admin on public.reports;
create policy reports_update_admin on public.reports for update to authenticated
using ((select public.is_admin())) with check ((select public.is_admin()));
