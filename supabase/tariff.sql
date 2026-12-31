-- Migration: TARIFF (DS CONTAINER)
-- Chạy file này trong Supabase SQL Editor (chạy lại được nhiều lần, không ảnh hưởng dữ liệu cũ)

create extension if not exists pgcrypto;

create table if not exists tariff_files (
  id text primary key default gen_random_uuid()::text,
  name text not null,
  source_file text not null default '',
  headers jsonb not null default '[]'::jsonb,
  description_column integer not null default -1,
  header_row integer not null default 0,
  rows jsonb not null default '[]'::jsonb,
  created_by text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_tariff_files_created_at on tariff_files(created_at desc);

create table if not exists tariff_translations (
  id text primary key default gen_random_uuid()::text,
  source text not null unique,
  vietnamese text not null default '',
  created_by text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_tariff_translations_updated_at on tariff_translations(updated_at desc);

create or replace function set_updated_at()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

do $$
declare t text;
begin
  foreach t in array array['tariff_files','tariff_translations']
  loop
    execute format('drop trigger if exists trg_%I_updated_at on %I', t, t);
    execute format('create trigger trg_%I_updated_at before update on %I for each row execute function set_updated_at()', t, t);
  end loop;
end $$;
