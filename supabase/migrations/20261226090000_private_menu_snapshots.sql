-- The fallback route authenticates access to the original QR before serving HTML.
-- Direct public reads would skip that check. Only the server needs these rows.
begin;
-- Older installations provisioned this table from migrations/ separately.
create table if not exists public.menu_snapshots (
  id uuid primary key default gen_random_uuid(),
  qr_id uuid not null unique references public.qr_codes(id) on delete cascade,
  slug text not null, html text, menu_json jsonb, snapshot_at timestamptz, error text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index if not exists idx_menu_snapshots_slug on public.menu_snapshots(slug);
alter table public.menu_snapshots enable row level security;
drop policy if exists "menu_snapshots_public_read" on public.menu_snapshots;
revoke all on public.menu_snapshots from public, anon, authenticated;
grant select, insert, update, delete on public.menu_snapshots to service_role;
update public.menu_snapshots
set menu_json = menu_json - 'orders'
where jsonb_typeof(menu_json) = 'object' and menu_json ? 'orders';
commit;
