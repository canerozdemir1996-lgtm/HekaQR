-- Read-only release check. Run as the database owner against staging and production.
-- Empty output means the listed structural prerequisites are present. No customer rows are read.
with required(rel, fields) as (
  values
    ('qr_codes', 'id user_id organization_id short_slug title target_url qr_type qr_mode static_payload is_dynamic dynamic_content is_active scan_count scan_limit password expires_at qr_design style_id folder_id updated_at created_at deleted_at read_only_reason webhook_url pixel_id pixel_enabled utm_source utm_medium utm_campaign utm_term utm_content redirect_type ab_test_url ab_test_weight tags notes vcard_data rules ga4_measurement_id gtm_container_id event_data location_data document_urls'),
    ('menu_orders', 'id user_id qr_id request_id legacy_closed table_no subtotal items note status currency paid_at payment_method created_at updated_at'),
    ('plan_transfers', 'id user_id reference amount status created_at reviewed_at reviewed_by expires_at'),
    ('scan_logs','qr_id scanned_at menu_table'),
    ('qr_scan_counts', 'qr_id scan_count'),
    ('user_settings', 'user_id current_plan subscription_status billing_cycle plan_expires_at enterprise_limits updated_at'),
    ('user_mfa_settings', 'user_id mfa_enabled verified totp_secret'),
    ('menu_snapshots', 'qr_id slug html menu_json snapshot_at updated_at error'),
    ('subscriptions', 'user_id plan_key provider provider_subscription_id provider_customer_id provider_variant_id provider_updated_at test_mode status billing_interval provider_order_id provider_product_id currency amount renews_at ends_at trial_ends_at cancelled_at provider_created_at card_brand card_last_four payment_processor pause update_payment_method_url customer_portal_url updated_at'),
    ('billing_webhook_events', 'id provider event_name provider_resource_id payload_hash matched_user_id processed_at'),
    ('billing_payment_history', 'user_id provider provider_invoice_id provider_subscription_id amount currency status invoice_url billed_at updated_at'),
    ('enterprise_quotes', 'public_id provider_subscription_id provider_order_id provider_variant_id last_event_name status')
), required_columns as (
  select rel, unnest(string_to_array(fields, ' ')) as field from required
), problems as (
  select 'missing column' as problem, rel || '.' || field as object_name
  from required_columns r
  where not exists (
    select from information_schema.columns c
    where c.table_schema = 'public' and c.table_name = r.rel and c.column_name = r.field
  )
  union all
  select 'missing function', 'refresh_qr_read_only_for_user(uuid)'
  where to_regprocedure('public.refresh_qr_read_only_for_user(uuid)') is null
  union all
  select 'missing function', f from (values
    ('place_menu_order(uuid,uuid,timestamptz,uuid,integer,jsonb,text,numeric,text)'),
    ('menu_scan_days(uuid,uuid,timestamptz,timestamptz)'),
    ('review_plan_transfer(uuid,uuid,boolean)')
  ) requires(f) where to_regprocedure('public.' || f) is null
  union all
  select 'row security disabled', c.relname::text
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity
    and c.relname in (select rel from required)
  union all
  select 'unexpected read grant', r.rolname || '.' || t.rel
  from pg_roles r cross join (values ('menu_snapshots'), ('menu_orders'), ('plan_transfers'), ('billing_webhook_events'), ('user_mfa_settings')) t(rel)
  where r.rolname in ('anon','authenticated')
    and has_table_privilege(r.oid, to_regclass('public.' || t.rel), 'select')
)
select * from problems order by problem, object_name;
