-- ============================================================================
-- StockCast Studio & Demo Trading System — Supabase PostgreSQL Schema
-- Run this file once inside Supabase Dashboard -> SQL Editor -> New Query
-- ============================================================================

-- 1. Students / Access Profiles
create table if not exists public.students (
  id bigint generated always as identity primary key,
  college_name text not null,
  class_name text not null,
  student_name text not null,
  roll_number text not null unique,
  access_pin text not null,
  created_at timestamptz not null default now()
);

-- 2. SARIMAX Forecast Telemetry Logs
create table if not exists public.predictions (
  id bigint generated always as identity primary key,
  student_id bigint not null references public.students(id) on delete cascade,
  symbol text not null,
  last_close numeric(14, 2) not null,
  target_7d numeric(14, 2) not null,
  signal text not null check (signal in ('BUY', 'HOLD', 'SELL')),
  confidence numeric(5, 2) not null,
  risk text not null check (risk in ('LOW', 'MEDIUM', 'HIGH')),
  rsi_14 numeric(5, 2),
  sma_20 numeric(14, 2),
  created_at timestamptz not null default now()
);

create index if not exists predictions_student_created_idx
  on public.predictions (student_id, created_at desc);

-- 3. Demo Trading Accounts
create table if not exists public.demo_accounts (
  id bigint generated always as identity primary key,
  student_id bigint not null unique references public.students(id) on delete cascade,
  cash_balance numeric(16, 2) not null default 1000000.00 check (cash_balance >= 0),
  realized_pnl numeric(16, 2) not null default 0.00,
  updated_at timestamptz not null default now()
);

-- 4. Demo Open Positions (Holdings)
create table if not exists public.demo_positions (
  id bigint generated always as identity primary key,
  student_id bigint not null references public.students(id) on delete cascade,
  symbol text not null,
  qty integer not null check (qty > 0),
  avg_price numeric(14, 2) not null check (avg_price >= 0),
  last_price numeric(14, 2) not null check (last_price >= 0),
  updated_at timestamptz not null default now(),
  unique (student_id, symbol)
);

create index if not exists demo_positions_student_id_idx
  on public.demo_positions (student_id);

-- 5. Pending Limit Orders
create table if not exists public.demo_orders (
  id text primary key,
  student_id bigint not null references public.students(id) on delete cascade,
  side text not null check (side in ('BUY', 'SELL')),
  symbol text not null,
  qty integer not null check (qty > 0),
  limit_price numeric(14, 2) not null check (limit_price > 0),
  created_at_label text not null,
  created_at timestamptz not null default now()
);

create index if not exists demo_orders_student_created_idx
  on public.demo_orders (student_id, created_at desc);

-- 6. Trade Execution History
create table if not exists public.demo_trades (
  id bigint generated always as identity primary key,
  student_id bigint not null references public.students(id) on delete cascade,
  action text not null check (action in ('BUY', 'SELL')),
  order_type text not null,
  symbol text not null,
  qty integer not null check (qty > 0),
  price numeric(14, 2) not null check (price >= 0),
  total numeric(16, 2) not null check (total >= 0),
  realized_pnl numeric(16, 2),
  trade_time_label text not null,
  created_at timestamptz not null default now()
);

create index if not exists demo_trades_student_created_idx
  on public.demo_trades (student_id, created_at desc);

-- ============================================================================
-- Row Level Security (RLS)
-- Enable RLS on all tables in public schema; Flask uses SUPABASE_SERVICE_ROLE_KEY
-- server-side only, while direct browser anon access stays blocked by default.
-- ============================================================================
alter table public.students enable row level security;
alter table public.predictions enable row level security;
alter table public.demo_accounts enable row level security;
alter table public.demo_positions enable row level security;
alter table public.demo_orders enable row level security;
alter table public.demo_trades enable row level security;

-- ============================================================================
-- Initial Seed Data (College Project Student Profile & Demo Account)
-- ============================================================================
insert into public.students (college_name, class_name, student_name, roll_number, access_pin)
values (
  'Jaihind Institute of Management and Research',
  'FYMCA',
  'Mohammad Saalim Mujahid Khan',
  '129',
  '1703'
)
on conflict (roll_number) do nothing;

insert into public.demo_accounts (student_id, cash_balance, realized_pnl)
select id, 1000000.00, 0.00
from public.students
where roll_number = '129'
on conflict (student_id) do nothing;
