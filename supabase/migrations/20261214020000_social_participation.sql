-- Social beta: private follows and saves; public reactions/comments with private account IDs.
begin;
create table public.social_follows (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  artist_id uuid references public.artist_profiles on delete cascade,
  venue_id uuid references public.venue_profiles on delete cascade,
  check (num_nonnulls(artist_id,venue_id) = 1),
  unique(user_id,artist_id), unique(user_id,venue_id)
);
create index on public.social_follows(artist_id);
create index on public.social_follows(venue_id);
create table public.social_post_actions (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  post_id uuid not null references public.social_posts on delete cascade,
  kind text not null check (kind in ('guardar','reaccion')),
  primary key(user_id,post_id,kind)
);
create index on public.social_post_actions(post_id,kind);
create table public.social_comments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  post_id uuid not null references public.social_posts on delete cascade,
  alias text not null check(char_length(btrim(alias)) between 2 and 35 and position('@' in alias)=0),
  body text not null check(char_length(btrim(body)) between 1 and 500),
  created_at timestamptz not null default now()
);
create index on public.social_comments(post_id,created_at desc);
create index on public.social_comments(user_id,created_at);
create table public.social_blocks (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  blocked_id uuid not null references auth.users on delete cascade,
  check(user_id <> blocked_id),
  primary key(user_id,blocked_id)
);
create table public.social_reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  post_id uuid references public.social_posts on delete set null,
  comment_id uuid references public.social_comments on delete set null,
  reason text not null check(reason in ('spam','acoso','suplantacion','derechos','otro')),
  state text not null default 'pendiente' check(state in ('pendiente','cerrado','retirado')),
  created_at timestamptz not null default now(),
  unique(user_id,post_id), unique(user_id,comment_id)
);
create index on public.social_reports(state,created_at);
create table public.social_hidden_posts (
  post_id uuid primary key references public.social_posts on delete cascade
);
do $$declare table_name text; begin
  foreach table_name in array array['social_follows','social_post_actions','social_comments','social_blocks','social_reports','social_hidden_posts'] loop
    execute format('alter table public.%I enable row level security',table_name);
    execute format('revoke all on public.%I from public, anon, authenticated',table_name);
  end loop;
end$$;
grant select (artist_id,venue_id), insert(artist_id,venue_id), delete on public.social_follows to authenticated;
grant select(post_id,kind), insert(post_id,kind), delete on public.social_post_actions to authenticated;
grant select(id,post_id,alias,body,created_at) on public.social_comments to anon, authenticated;
grant insert(post_id,alias,body), delete on public.social_comments to authenticated;
grant select(id,post_id,comment_id,reason,state,created_at) on public.social_reports to authenticated;
grant insert(post_id,comment_id,reason) on public.social_reports to authenticated;
create policy follows_own_select on public.social_follows for select to authenticated using (user_id = (select auth.uid()));
create policy follows_own_delete on public.social_follows for delete to authenticated using (user_id = (select auth.uid()));
create policy follows_own_insert on public.social_follows for insert to authenticated with check (
  user_id = (select auth.uid()) and (select auth.jwt()->>'is_anonymous') is distinct from 'true' and (exists(select 1 from public.artist_profiles p where p.id=artist_id and p.status='published')
  or exists(select 1 from public.venue_profiles p where p.id=venue_id and p.status='published'))
);
create policy actions_own_select on public.social_post_actions for select to authenticated using (user_id=(select auth.uid()));
create policy actions_own_delete on public.social_post_actions for delete to authenticated using (user_id=(select auth.uid()));
create policy actions_own_insert on public.social_post_actions for insert to authenticated with check (
 user_id=(select auth.uid()) and (select auth.jwt()->>'is_anonymous') is distinct from 'true' and exists(select 1 from public.social_posts p where p.id=post_id)
);
-- Boolean functions expose no account UUIDs or private records.
create function public.social_post_allowed(p_post uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select not exists(select 1 from public.social_hidden_posts h where h.post_id=p_post)
 and not exists(select 1 from public.social_posts p join public.social_blocks b
   on (b.user_id=(select auth.uid()) and b.blocked_id=p.owner_id)
   or (b.blocked_id=(select auth.uid()) and b.user_id=p.owner_id)
   where p.id=p_post);
$$;
revoke all on function public.social_post_allowed(uuid) from public;
grant execute on function public.social_post_allowed(uuid) to anon,authenticated;
create function public.social_comment_allowed(p_comment uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select not exists(select 1 from public.social_comments c join public.social_blocks b
   on (b.user_id=(select auth.uid()) and b.blocked_id=c.user_id)
   or (b.blocked_id=(select auth.uid()) and b.user_id=c.user_id)
   where c.id=p_comment);
$$;
revoke all on function public.social_comment_allowed(uuid) from public;
grant execute on function public.social_comment_allowed(uuid) to anon,authenticated;
create policy posts_moderation on public.social_posts as restrictive for select to anon,authenticated
using (public.social_post_allowed(id));
create policy comments_visible on public.social_comments for select to anon,authenticated using (
  exists(select 1 from public.social_posts p where p.id=post_id) and public.social_comment_allowed(id));
create policy comments_insert on public.social_comments for insert to authenticated with check (
  user_id=(select auth.uid()) and (select auth.jwt()->>'is_anonymous') is distinct from 'true' and exists(select 1 from public.social_posts p where p.id=post_id));
create policy comments_delete on public.social_comments for delete to authenticated using (
 user_id=(select auth.uid()) or (select public.is_admin()));
create policy reports_admin on public.social_reports for select to authenticated using ((select public.is_admin()));
create policy reports_insert on public.social_reports for insert to authenticated with check (
 user_id=(select auth.uid()) and (select auth.jwt()->>'is_anonymous') is distinct from 'true' and num_nonnulls(post_id,comment_id)=1
 and ((post_id is not null and exists(select 1 from public.social_posts p where p.id=post_id))
   or (comment_id is not null and exists(select 1 from public.social_comments c where c.id=comment_id))));
create function public.social_my_comment_ids(p_post uuid)
returns setof uuid language sql stable security definer set search_path='' as $$
  select id from public.social_comments where post_id=p_post and user_id=(select auth.uid()) order by created_at desc limit 500
$$;
revoke all on function public.social_my_comment_ids(uuid) from public;
grant execute on function public.social_my_comment_ids(uuid) to authenticated;

-- Keep following-filter requests within a bounded URL during beta.
create function public.social_follow_limit()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('social_follows:' || new.user_id::text,0));
 if (select count(*) from public.social_follows where user_id=new.user_id) >= 80 then
   raise check_violation using message='Límite de 80 seguimientos durante la beta';
 end if;
 return new;
end $$;
revoke all on function public.social_follow_limit() from public,anon,authenticated;
create trigger social_follows_limit before insert on public.social_follows for each row execute function public.social_follow_limit();

create function public.social_rate_limit()
returns trigger language plpgsql security definer set search_path='' as $$
declare threshold integer; amount bigint;
begin
  threshold := case tg_table_name when 'social_comments' then 30 else 15 end;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(tg_table_name || ':' || new.user_id::text,0));
  execute pg_catalog.format('select count(*) from public.%I where user_id=$1 and created_at > now() - interval ''1 day''',tg_table_name)
    into amount using new.user_id;
  if amount >= threshold then raise check_violation using message='Límite diario alcanzado'; end if;
  return new;
end $$;
revoke all on function public.social_rate_limit() from public,anon,authenticated;
create trigger social_comment_limit before insert on public.social_comments for each row execute function public.social_rate_limit();
create trigger social_report_limit before insert on public.social_reports for each row execute function public.social_rate_limit();
create index on public.social_reports(user_id,created_at);

create function public.social_reaction_count(p_post uuid)
returns bigint language sql stable security definer set search_path='' as $$
 select case when public.social_post_allowed(p_post) and exists(
    select 1 from public.social_posts p where p.id=p_post and
    (exists(select 1 from public.artist_profiles a where a.id=p.artist_id and a.status='published') or
     exists(select 1 from public.venue_profiles v where v.id=p.venue_id and v.status='published'))
 ) then (select count(*) from public.social_post_actions a where a.post_id=p_post and a.kind='reaccion') else 0 end
$$;
revoke all on function public.social_reaction_count(uuid) from public;
grant execute on function public.social_reaction_count(uuid) to anon,authenticated;

create function public.social_block_author(p_post uuid, p_comment uuid default null, p_remove boolean default false)
returns void language plpgsql security definer set search_path='' as $$
declare actor uuid := auth.uid(); target uuid;
begin
 if actor is null then raise insufficient_privilege; end if;
 if p_comment is null then
   select p.owner_id into target from public.social_posts p where p.id=p_post;
 else
   select c.user_id into target from public.social_comments c where c.id=p_comment and c.post_id=p_post;
 end if;
 if target is null or target=actor then raise check_violation; end if;
 if p_remove then delete from public.social_blocks where user_id=actor and blocked_id=target;
 else insert into public.social_blocks(user_id,blocked_id) values(actor,target) on conflict do nothing; end if;
end $$;
revoke all on function public.social_block_author(uuid,uuid,boolean) from public;
grant execute on function public.social_block_author(uuid,uuid,boolean) to authenticated;

create function public.social_clear_blocks()
returns void language sql security definer set search_path='' as $$
  delete from public.social_blocks where user_id=(select auth.uid())
$$;
revoke all on function public.social_clear_blocks() from public;
grant execute on function public.social_clear_blocks() to authenticated;

create function public.social_report_preview(p_report uuid)
returns text language plpgsql stable security definer set search_path='' as $$
declare preview text;
begin
 if not coalesce(public.is_admin(),false) then raise insufficient_privilege; end if;
 select coalesce(c.body,p.body) into preview from public.social_reports r
 left join public.social_comments c on c.id=r.comment_id
 left join public.social_posts p on p.id=r.post_id where r.id=p_report;
 return preview;
end $$;
revoke all on function public.social_report_preview(uuid) from public;
grant execute on function public.social_report_preview(uuid) to authenticated;

create function public.social_resolve_report(p_report uuid, p_remove boolean)
returns void language plpgsql security definer set search_path='' as $$
declare ticket public.social_reports%rowtype;
begin
 if not coalesce(public.is_admin(),false) then raise insufficient_privilege; end if;
 select * into ticket from public.social_reports r where r.id=p_report and r.state='pendiente' for update;
 if not found then raise no_data_found; end if;
 update public.social_reports set state=case when p_remove then 'retirado' else 'cerrado' end where id=p_report;
 if p_remove and ticket.post_id is not null then
   insert into public.social_hidden_posts values(ticket.post_id) on conflict do nothing;
 elsif p_remove and ticket.comment_id is not null then
   delete from public.social_comments where id=ticket.comment_id;
 end if;
end $$;
revoke all on function public.social_resolve_report(uuid,boolean) from public;
grant execute on function public.social_resolve_report(uuid,boolean) to authenticated;
commit;
