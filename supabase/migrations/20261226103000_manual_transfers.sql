begin;
create table if not exists public.plan_transfers(
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null,
 reference text unique not null,
 amount numeric(12,2) not null check(amount>0),
 status text not null default 'requested' check(status in ('requested','reported','approved','rejected')),
 created_at timestamptz not null default now(),
 reviewed_at timestamptz, reviewed_by uuid, expires_at timestamptz
);
create unique index if not exists plan_transfers_pending on public.plan_transfers(user_id) where status in ('requested','reported');
alter table public.plan_transfers enable row level security;
revoke all on public.plan_transfers from public,anon,authenticated;
grant insert,select,update on public.plan_transfers to service_role;
create or replace function public.review_plan_transfer(p_id uuid,p_owner uuid,p_accept boolean)
returns boolean language plpgsql security invoker set search_path=public,pg_temp as $$
declare req public.plan_transfers; settings public.user_settings; expiration timestamptz;
begin
 select * into req from public.plan_transfers where id=p_id and status='reported' for update;
 if not found or req.user_id=p_owner or p_owner is null or p_accept is null then return false; end if;
 if p_accept then
  insert into public.user_settings(user_id) values(req.user_id) on conflict(user_id) do nothing;
  select * into settings from public.user_settings where user_id=req.user_id for update;
  if coalesce(settings.current_plan,'free')<>'free' and not (
   settings.current_plan='starter' and exists(select 1 from public.plan_transfers
    where user_id=req.user_id and status='approved' and expires_at=settings.plan_expires_at)
  ) then return false; end if;
  if exists(select 1 from public.subscriptions where user_id=req.user_id and status not in ('expired','refunded')) then return false; end if;
  expiration:=greatest(now(),case when settings.current_plan='starter' then settings.plan_expires_at end)+interval '1 month';
  update public.user_settings set current_plan='starter',subscription_status='active',billing_cycle='monthly',
   plan_expires_at=expiration,updated_at=now() where user_id=req.user_id;
  perform public.refresh_qr_read_only_for_user(req.user_id);
 end if;
 update public.plan_transfers set reviewed_by=p_owner,reviewed_at=now(),expires_at=expiration,
 status=case when p_accept then 'approved' else 'rejected' end where id=p_id;
 return true;
end $$;
revoke all on function public.review_plan_transfer(uuid,uuid,boolean) from public,anon,authenticated;
grant execute on function public.review_plan_transfer(uuid,uuid,boolean) to service_role;
notify pgrst,'reload schema';
commit;
