-- Supabase/Postgres schema for get-image
-- Run in Supabase SQL Editor

create extension if not exists pgcrypto;

create table if not exists users (
  id text primary key default gen_random_uuid()::text,
  username text not null unique,
  password text not null,
  role text not null default 'User' check (role in ('Admin','Supervisor','User')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists containers (
  id text primary key default gen_random_uuid()::text,
  container_no text not null,
  shipping_line text not null default '',
  size text not null default '',
  year text not null default '',
  container_type text not null default '',
  lift_on boolean not null default false,
  lift_off boolean not null default false,
  shift_move boolean not null default false,
  repair_status text not null default 'Pending' check (repair_status in ('Pending','In Progress','Completed','Cancelled')),
  bay text,
  location text,
  remark text,
  locked boolean not null default false,
  hinh_in boolean not null default false,
  hinh_sc boolean not null default false,
  folder_in text not null default '',
  folder_sc text not null default '',
  folder_sc2 text not null default '',
  created_by text not null default 'system',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_containers_shipping_line on containers(shipping_line);
create index if not exists idx_containers_created_at on containers(created_at desc);
create index if not exists idx_containers_container_no on containers(container_no);

create table if not exists depots (
  id text primary key default gen_random_uuid()::text,
  container_no text not null,
  shipping_line text not null default '',
  size text not null default '',
  container_type text not null default '',
  lift_on boolean not null default false,
  lift_off boolean not null default false,
  shift_move boolean not null default false,
  repair_status text not null default 'Pending' check (repair_status in ('Pending','In Progress','Completed','Cancelled')),
  bay text,
  location text,
  remark text,
  locked boolean not null default false,
  hinh_in boolean not null default false,
  hinh_sc boolean not null default false,
  folder_in text not null default '',
  folder_sc text not null default '',
  folder_sc2 text not null default '',
  created_by text not null default 'system',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_depots_shipping_line on depots(shipping_line);
create index if not exists idx_depots_created_at on depots(created_at desc);

create table if not exists shipping_lists (
  id text primary key default gen_random_uuid()::text,
  name text not null,
  shipping_line text not null default '',
  items jsonb not null default '[]'::jsonb,
  created_by text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists production_locks (
  id text primary key default gen_random_uuid()::text,
  date text not null,
  shift text not null,
  type text not null default 'container' check (type in ('container','depot')),
  items jsonb not null default '[]'::jsonb,
  created_by text not null default 'system',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(date, shift, type)
);
create index if not exists idx_production_locks_date on production_locks(date);

create table if not exists san_luong_tabs (
  id text primary key default gen_random_uuid()::text,
  name text not null,
  kind text not null default 'dry' check (kind in ('dry','reefer')),
  enable_sit_cang boolean not null default false,
  "order" integer not null default 0,
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_san_luong_tabs_order on san_luong_tabs("order");
create index if not exists idx_san_luong_tabs_is_default on san_luong_tabs(is_default);

create table if not exists san_luong_ht (
  id text primary key default gen_random_uuid()::text,
  kind text not null default 'dry' check (kind in ('dry','reefer')),
  tab_id text not null default '',
  container_no text not null,
  n_bg text not null default '',
  n_apr text not null default '',
  sztp text not null default '',
  n_complete text not null default '',
  n_sc text not null default '',
  n_vs text not null default '',
  n_pti text not null default '',
  n_gui_hinh text not null default '',
  remark text not null default '',
  tien_apr text not null default '',
  tien_ht text not null default '',
  chi_tiet_sc text not null default '',
  chi_tiet_bg text not null default '',
  chi_tiet_app text not null default '',
  "order" integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_san_luong_ht_container_no on san_luong_ht(container_no);
create index if not exists idx_san_luong_ht_order on san_luong_ht("order");
create index if not exists idx_san_luong_ht_tab_id on san_luong_ht(tab_id);

create table if not exists eor_histories (
  id text primary key default gen_random_uuid()::text,
  tab_id text not null default '',
  name text not null default '',
  source_file text not null default '',
  estimate_date text not null default '',
  row_count integer not null default 0,
  rows jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_eor_histories_tab_created on eor_histories(tab_id, created_at desc);

create table if not exists references_data (
  id text primary key default gen_random_uuid()::text,
  scope text not null,
  type text not null,
  items jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(scope, type)
);

create table if not exists classifications (
  id text primary key default gen_random_uuid()::text,
  key text not null unique default 'main',
  dsc jsonb not null default '[]'::jsonb,
  xu_li jsonb not null default '[]'::jsonb,
  vs jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists sl_sc_pad_histories (
  id text primary key default gen_random_uuid()::text,
  period text not null default '',
  count integer not null default 0,
  total_hang numeric not null default 0,
  total_hung numeric not null default 0,
  items jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_sl_sc_pad_histories_created on sl_sc_pad_histories(created_at desc);

create table if not exists sl_sc_pad (
  id text primary key default gen_random_uuid()::text,
  line text not null default '',
  container_no text not null,
  sztp text not null default '',
  ngay_sc text not null default '',
  tien_hang numeric not null default 0,
  tien_hung_thinh numeric not null default 0,
  remark text not null default '',
  "order" integer not null default 0,
  output_id text references sl_sc_pad_histories(id) on delete set null,
  output_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(line, container_no)
);
create index if not exists idx_sl_sc_pad_order on sl_sc_pad("order");
create index if not exists idx_sl_sc_pad_output_id on sl_sc_pad(output_id);

create table if not exists todos (
  id text primary key default gen_random_uuid()::text,
  title text not null,
  completed boolean not null default false,
  date text not null,
  session text not null default 'morning' check (session in ('morning','evening')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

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

create table if not exists hinh_dan_noc_periods (
  id text primary key default gen_random_uuid()::text,
  name text not null,
  created_by text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists hinh_dan_noc_items (
  id text primary key default gen_random_uuid()::text,
  container_no text not null,
  date text not null,
  note text not null default '',
  locked boolean not null default false,
  locked_at timestamptz,
  period_id text references hinh_dan_noc_periods(id) on delete cascade,
  created_by text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(container_no, date)
);
create index if not exists idx_hinh_dan_noc_items_period_id on hinh_dan_noc_items(period_id);
create index if not exists idx_hinh_dan_noc_items_date on hinh_dan_noc_items(date desc);
create index if not exists idx_hinh_dan_noc_items_container_no on hinh_dan_noc_items(container_no);

create table if not exists hinh_dan_noc_images (
  id text primary key default gen_random_uuid()::text,
  item_id text not null references hinh_dan_noc_items(id) on delete cascade,
  file_name text not null,
  mime_type text not null default 'image/jpeg',
  size integer not null default 0,
  data text not null,
  created_by text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists idx_hinh_dan_noc_images_item_id on hinh_dan_noc_images(item_id);

-- updated_at trigger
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
  foreach t in array array['users','containers','depots','shipping_lists','production_locks','san_luong_tabs','san_luong_ht','eor_histories','references_data','classifications','sl_sc_pad','sl_sc_pad_histories','todos','hinh_dan_noc_periods','hinh_dan_noc_items','tariff_files','tariff_translations']
  loop
    execute format('drop trigger if exists trg_%I_updated_at on %I', t, t);
    execute format('create trigger trg_%I_updated_at before update on %I for each row execute function set_updated_at()', t, t);
  end loop;
end $$;
