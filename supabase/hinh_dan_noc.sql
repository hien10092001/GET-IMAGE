-- Migration: HÌNH DÁN NÓC (có Kỳ chốt)
-- Chạy file này trong Supabase SQL Editor (chạy lại được nhiều lần, không ảnh hưởng dữ liệu cũ)

create extension if not exists pgcrypto;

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

-- Bổ sung cột period_id nếu database đã tạo bảng từ phiên bản trước
alter table hinh_dan_noc_items add column if not exists period_id text references hinh_dan_noc_periods(id) on delete cascade;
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
  foreach t in array array['hinh_dan_noc_periods','hinh_dan_noc_items']
  loop
    execute format('drop trigger if exists trg_%I_updated_at on %I', t, t);
    execute format('create trigger trg_%I_updated_at before update on %I for each row execute function set_updated_at()', t, t);
  end loop;
end $$;

-- Báo PostgREST nạp lại schema cache ngay sau khi tạo bảng
notify pgrst, 'reload schema';
