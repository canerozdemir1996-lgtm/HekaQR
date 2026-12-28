-- Apply before enabling the new menu ordering endpoints. Keep legacy JSON for rollback.
begin;
create table if not exists public.menu_orders (
 id uuid primary key default gen_random_uuid(),
 qr_id uuid not null references public.qr_codes(id) on delete restrict,
 user_id uuid not null,
 request_id uuid not null,
 table_no integer not null check(table_no between 1 and 999),
 items jsonb not null check(jsonb_typeof(items)='array' and jsonb_array_length(items)>0),
 note text not null default '',
 subtotal numeric(14,2) not null check(subtotal>=0),
 currency text not null,
 status text not null default 'new' check(status in ('new','preparing','done','cancelled')),
 legacy_closed boolean not null default false,
 payment_method text check(payment_method in ('cash','card','transfer')),
 paid_at timestamptz,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(qr_id,request_id),
 check((paid_at is null and payment_method is null) or
       (paid_at is not null and payment_method is not null and status='done'))
);
create index if not exists menu_orders_by_shop on public.menu_orders(user_id,qr_id,created_at desc);
create index if not exists menu_orders_open on public.menu_orders(qr_id,created_at) where paid_at is null and status <> 'cancelled';
alter table public.menu_orders enable row level security;
revoke all on public.menu_orders from public, anon, authenticated;
grant select, insert, update on public.menu_orders to service_role;
alter table public.scan_logs add column if not exists menu_table integer;
create index if not exists scan_logs_menu_date on public.scan_logs(qr_id,scanned_at);
do $$
begin
 if exists(select 1 from pg_publication where pubname='supabase_realtime' and not puballtables)
 and not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='menu_orders') then
   alter publication supabase_realtime add table public.menu_orders;
 end if;
end $$;

-- Older clients generated UUID order IDs. Unknown legacy shapes stay in the source for review.
insert into public.menu_orders(id,qr_id,user_id,request_id,table_no,items,note,subtotal,currency,status,created_at,legacy_closed)
select (o->>'id')::uuid,q.id,q.user_id,(o->>'id')::uuid,(o->>'tableNo')::int,o->'items',
 coalesce(o->>'note',''),(o->>'subtotal')::numeric,coalesce(o->>'currency','₺'),o->>'status',(o->>'createdAt')::timestamptz,(o->>'status')='done'
from public.qr_codes q cross join lateral jsonb_array_elements(
 case when jsonb_typeof(q.dynamic_content->'orders')='array' then q.dynamic_content->'orders' else '[]'::jsonb end) as o
where q.qr_type='menu' and q.user_id is not null
 and o->>'id' ~* '^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$'
 and o->>'tableNo' ~ '^[1-9][0-9]{0,2}$' and o->>'subtotal' ~ '^[0-9]{1,12}([.][0-9]+)?$'
 and o->>'status' in ('new','preparing','done','cancelled')
 and jsonb_typeof(o->'items')='array' and o->'items' <> '[]'::jsonb
 and o->>'createdAt' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T'
on conflict do nothing;

-- Serialize only against changes to the menu. Different orders can be inserted concurrently.
create or replace function public.place_menu_order(p_qr uuid, p_owner uuid, p_version timestamptz,
 p_request uuid,p_table int,p_items jsonb,p_note text,p_total numeric,p_currency text)
returns jsonb language plpgsql security invoker set search_path=public,pg_temp as $$
declare saved public.menu_orders;
begin
 select * into saved from public.menu_orders where qr_id=p_qr and request_id=p_request and user_id=p_owner;
 if found then return jsonb_build_object('order',to_jsonb(saved),'duplicate',true); end if;
 perform 1 from public.qr_codes where id=p_qr and user_id=p_owner and is_active and deleted_at is null
 and qr_type='menu' and updated_at is not distinct from p_version and (expires_at is null or expires_at>now())
 and (dynamic_content->>'ordersEnabled') is distinct from 'false' for share;
 if not found then return null; end if;
 insert into public.menu_orders(qr_id,user_id,request_id,table_no,items,note,subtotal,currency)
 values (p_qr,p_owner,p_request,p_table,p_items,p_note,p_total,p_currency)
 on conflict(qr_id,request_id) do nothing returning * into saved;
 if found then return jsonb_build_object('order',to_jsonb(saved),'duplicate',false); end if;
 select * into saved from public.menu_orders where qr_id=p_qr and request_id=p_request and user_id=p_owner;
 return jsonb_build_object('order',to_jsonb(saved),'duplicate',true);
end $$;
revoke all on function public.place_menu_order(uuid,uuid,timestamptz,uuid,int,jsonb,text,numeric,text) from public, anon, authenticated;
grant execute on function public.place_menu_order(uuid,uuid,timestamptz,uuid,int,jsonb,text,numeric,text) to service_role;

create or replace function public.menu_scan_days(p_qr uuid,p_owner uuid,p_from timestamptz,p_to timestamptz)
returns table(day text,scans bigint) language sql stable security invoker set search_path=public,pg_temp as $$
 select to_char(s.scanned_at at time zone 'Europe/Istanbul','YYYY-MM-DD'),count(*) from public.scan_logs s
 join public.qr_codes q on q.id=s.qr_id where q.user_id=p_owner and q.id=p_qr and q.deleted_at is null
 and s.scanned_at>=p_from and s.scanned_at<p_to group by 1
$$;
revoke all on function public.menu_scan_days(uuid,uuid,timestamptz,timestamptz) from public,anon,authenticated;
grant execute on function public.menu_scan_days(uuid,uuid,timestamptz,timestamptz) to service_role;
notify pgrst,'reload schema';
commit;
