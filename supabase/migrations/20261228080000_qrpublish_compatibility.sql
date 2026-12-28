-- Repair missing dependencies on deployments predating the menu pilot.
begin;
create or replace view public.qr_scan_counts with (security_invoker=true) as
select qr_id, count(*)::integer as scan_count from public.scan_logs group by qr_id;
revoke all on public.qr_scan_counts from public,anon,authenticated;
grant select on public.qr_scan_counts to service_role;
alter table public.billing_payment_history add column if not exists invoice_url text;

-- Limit older middleware to the signed-in user's flags during a rolling deployment.
-- No browser should have a table-level grant on the TOTP secret.
alter table public.user_mfa_settings enable row level security;
revoke all on public.user_mfa_settings from public,anon,authenticated;
grant select(user_id,mfa_enabled,verified) on public.user_mfa_settings to authenticated;
grant select,insert,update,delete on public.user_mfa_settings to service_role;
notify pgrst,'reload schema';
commit;
