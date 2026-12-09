-- ============================================================
-- FitCheck — Migración final de entrega (idempotente)
-- Ejecutar en Supabase SQL Editor.
-- Compatible con tablas existentes: clothing_items, outfits.
-- ============================================================

-- Extensión para gen_random_uuid() (normalmente ya existe en Supabase)
create extension if not exists pgcrypto;

-- ------------------------------------------------------------
-- 1) Tabla user_accounts
-- ------------------------------------------------------------
create table if not exists public.user_accounts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text,
  role text not null default 'user' check (role in ('user', 'admin')),
  plan text not null default 'free' check (plan in ('free', 'plus', 'pro', 'b2b')),
  ai_credits_remaining integer not null default 3,
  ai_credits_used integer not null default 0,
  bg_removals_remaining integer not null default 15,
  bg_removals_used integer not null default 0,
  watermark_enabled boolean not null default true,
  plan_renews_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Columnas por si la tabla existía con un esquema previo
alter table public.user_accounts add column if not exists email text;
alter table public.user_accounts add column if not exists role text not null default 'user';
alter table public.user_accounts add column if not exists plan text not null default 'free';
alter table public.user_accounts add column if not exists ai_credits_remaining integer not null default 3;
alter table public.user_accounts add column if not exists ai_credits_used integer not null default 0;
alter table public.user_accounts add column if not exists bg_removals_remaining integer not null default 15;
alter table public.user_accounts add column if not exists bg_removals_used integer not null default 0;
alter table public.user_accounts add column if not exists watermark_enabled boolean not null default true;
alter table public.user_accounts add column if not exists plan_renews_at timestamptz;
alter table public.user_accounts add column if not exists created_at timestamptz not null default now();
alter table public.user_accounts add column if not exists updated_at timestamptz not null default now();

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'user_accounts_role_check'
  ) then
    alter table public.user_accounts
      add constraint user_accounts_role_check check (role in ('user', 'admin'));
  end if;
  if not exists (
    select 1 from pg_constraint where conname = 'user_accounts_plan_check'
  ) then
    alter table public.user_accounts
      add constraint user_accounts_plan_check check (plan in ('free', 'plus', 'pro', 'b2b'));
  end if;
end $$;

create index if not exists idx_user_accounts_email on public.user_accounts (lower(email));
create index if not exists idx_user_accounts_plan on public.user_accounts (plan);

-- ------------------------------------------------------------
-- 2) Tabla api_usage_logs
-- ------------------------------------------------------------
create table if not exists public.api_usage_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  user_email text,
  service text not null check (service in ('vton', 'remove_bg', 'email')),
  provider text,
  units integer not null default 1,
  estimated_cost_usd numeric(10,4) not null default 0,
  status text not null check (status in ('success', 'error')),
  error_message text,
  duration_ms integer,
  created_at timestamptz not null default now()
);

create index if not exists idx_api_usage_logs_user_id on public.api_usage_logs (user_id);
create index if not exists idx_api_usage_logs_created_at on public.api_usage_logs (created_at desc);
create index if not exists idx_api_usage_logs_service on public.api_usage_logs (service);

-- ------------------------------------------------------------
-- 3) Tabla user_notifications
-- ------------------------------------------------------------
create table if not exists public.user_notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  type text not null check (type in ('vton_ready', 'vton_error', 'credits_low', 'plan_updated')),
  title text not null,
  body text not null,
  read boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_user_notifications_user_id on public.user_notifications (user_id, created_at desc);
create index if not exists idx_user_notifications_unread on public.user_notifications (user_id, read);

-- ------------------------------------------------------------
-- 4) Helpers: updated_at + creación automática de cuenta
-- ------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_user_accounts_updated_at on public.user_accounts;
create trigger trg_user_accounts_updated_at
before update on public.user_accounts
for each row execute function public.set_updated_at();

-- Crea la cuenta al registrarse un usuario nuevo en auth.users.
create or replace function public.handle_new_user_account()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.user_accounts (
    user_id, email, role, plan,
    ai_credits_remaining, ai_credits_used,
    bg_removals_remaining, bg_removals_used,
    watermark_enabled, plan_renews_at
  ) values (
    new.id,
    new.email,
    'user',
    'free',
    3,
    0,
    15,
    0,
    true,
    now() + interval '1 month'
  )
  on conflict (user_id) do update
    set email = excluded.email,
        updated_at = now();
  return new;
end;
$$;

drop trigger if exists on_auth_user_created_account on auth.users;
create trigger on_auth_user_created_account
after insert on auth.users
for each row execute function public.handle_new_user_account();

-- Backfill para usuarios que ya existían antes de esta migración.
insert into public.user_accounts (user_id, email)
select u.id, u.email
from auth.users u
left join public.user_accounts a on a.user_id = u.id
where a.user_id is null;

-- ------------------------------------------------------------
-- 5) Seguridad: is_admin() + protección de rol
-- ------------------------------------------------------------
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.user_accounts
    where user_id = auth.uid()
      and role = 'admin'
  );
$$;

revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to authenticated;

-- Evita que un usuario se auto-asigne rol admin.
create or replace function public.prevent_role_escalation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.role is distinct from old.role then
    if not public.is_admin() then
      raise exception 'No tenés permisos para cambiar el rol.';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_prevent_role_escalation on public.user_accounts;
create trigger trg_prevent_role_escalation
before update on public.user_accounts
for each row execute function public.prevent_role_escalation();

-- ------------------------------------------------------------
-- 6) RLS
-- ------------------------------------------------------------
alter table public.user_accounts enable row level security;
alter table public.api_usage_logs enable row level security;
alter table public.user_notifications enable row level security;

-- user_accounts
drop policy if exists "user_accounts_select_own_or_admin" on public.user_accounts;
create policy "user_accounts_select_own_or_admin"
on public.user_accounts for select
to authenticated
using (auth.uid() = user_id or public.is_admin());

drop policy if exists "user_accounts_insert_own" on public.user_accounts;
create policy "user_accounts_insert_own"
on public.user_accounts for insert
to authenticated
with check (auth.uid() = user_id and role = 'user');

drop policy if exists "user_accounts_update_own_or_admin" on public.user_accounts;
create policy "user_accounts_update_own_or_admin"
on public.user_accounts for update
to authenticated
using (auth.uid() = user_id or public.is_admin())
with check (auth.uid() = user_id or public.is_admin());

-- api_usage_logs
drop policy if exists "api_usage_logs_select_own_or_admin" on public.api_usage_logs;
create policy "api_usage_logs_select_own_or_admin"
on public.api_usage_logs for select
to authenticated
using (auth.uid() = user_id or public.is_admin());

drop policy if exists "api_usage_logs_insert_own" on public.api_usage_logs;
create policy "api_usage_logs_insert_own"
on public.api_usage_logs for insert
to authenticated
with check (auth.uid() = user_id);

-- user_notifications
drop policy if exists "user_notifications_select_own" on public.user_notifications;
create policy "user_notifications_select_own"
on public.user_notifications for select
to authenticated
using (auth.uid() = user_id or public.is_admin());

drop policy if exists "user_notifications_insert_own" on public.user_notifications;
create policy "user_notifications_insert_own"
on public.user_notifications for insert
to authenticated
with check (auth.uid() = user_id or public.is_admin());

drop policy if exists "user_notifications_update_own" on public.user_notifications;
create policy "user_notifications_update_own"
on public.user_notifications for update
to authenticated
using (auth.uid() = user_id or public.is_admin())
with check (auth.uid() = user_id or public.is_admin());

-- ------------------------------------------------------------
-- 7) Storage: bucket outfits (imágenes de looks IA)
--    (idempotente; no toca clothing-images)
-- ------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('outfits', 'outfits', true)
on conflict (id) do nothing;

-- Políticas de storage para outfits (lectura pública, escritura del dueño)
drop policy if exists "outfits_public_read" on storage.objects;
create policy "outfits_public_read"
on storage.objects for select
to public
using (bucket_id = 'outfits');

drop policy if exists "outfits_insert_own" on storage.objects;
create policy "outfits_insert_own"
on storage.objects for insert
to authenticated
with check (bucket_id = 'outfits' and (storage.foldername(name))[1] = 'users' and (storage.foldername(name))[2] = auth.uid()::text);

drop policy if exists "outfits_update_own" on storage.objects;
create policy "outfits_update_own"
on storage.objects for update
to authenticated
using (bucket_id = 'outfits' and (storage.foldername(name))[1] = 'users' and (storage.foldername(name))[2] = auth.uid()::text);

drop policy if exists "outfits_delete_own" on storage.objects;
create policy "outfits_delete_own"
on storage.objects for delete
to authenticated
using (bucket_id = 'outfits' and (storage.foldername(name))[1] = 'users' and (storage.foldername(name))[2] = auth.uid()::text);

-- ------------------------------------------------------------
-- 8) Promover admin (ejecutar / ajustar mail si hace falta)
-- ------------------------------------------------------------
UPDATE public.user_accounts SET role = 'admin' WHERE email = 'abrilmancusoumai@gmail.com';

-- ------------------------------------------------------------
-- 9) RPCs atómicas para consumo de cupos (evita doble descuento)
-- ------------------------------------------------------------
create or replace function public.consume_ai_credits(p_user_id uuid, p_units integer)
returns public.user_accounts
language plpgsql
security definer
set search_path = public
as $$
declare
  updated_row public.user_accounts;
begin
  if auth.uid() is null or auth.uid() <> p_user_id then
    raise exception 'No autorizado.';
  end if;
  if p_units is null or p_units < 1 then
    raise exception 'Unidad inválida.';
  end if;

  update public.user_accounts
  set ai_credits_remaining = ai_credits_remaining - p_units,
      ai_credits_used = coalesce(ai_credits_used, 0) + p_units,
      updated_at = now()
  where user_id = p_user_id
    and ai_credits_remaining >= p_units
  returning * into updated_row;

  if updated_row.user_id is null then
    raise exception 'No tenés créditos IA suficientes.';
  end if;
  return updated_row;
end;
$$;

create or replace function public.consume_bg_removals(p_user_id uuid, p_units integer)
returns public.user_accounts
language plpgsql
security definer
set search_path = public
as $$
declare
  updated_row public.user_accounts;
begin
  if auth.uid() is null or auth.uid() <> p_user_id then
    raise exception 'No autorizado.';
  end if;
  if p_units is null or p_units < 1 then
    raise exception 'Unidad inválida.';
  end if;

  update public.user_accounts
  set bg_removals_remaining = bg_removals_remaining - p_units,
      bg_removals_used = coalesce(bg_removals_used, 0) + p_units,
      updated_at = now()
  where user_id = p_user_id
    and bg_removals_remaining >= p_units
  returning * into updated_row;

  if updated_row.user_id is null then
    raise exception 'No tenés recortes de fondo disponibles.';
  end if;
  return updated_row;
end;
$$;

grant execute on function public.consume_ai_credits(uuid, integer) to authenticated;
grant execute on function public.consume_bg_removals(uuid, integer) to authenticated;
