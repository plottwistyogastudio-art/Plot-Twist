-- Run this once in Supabase: SQL Editor -> New query -> paste -> Run.

create table if not exists profiles (
  id uuid primary key references auth.users on delete cascade,
  full_name text,
  whatsapp text,
  consent_at timestamptz,         -- when they agreed to the privacy policy
  consent_version text,           -- which version of the privacy policy (data/legal.ts)
  terms_version text,             -- which version of the terms of use
  marketing_opt_in boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists credit_packs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  package_id text not null,
  total int not null,
  remaining int not null,
  expires_at timestamptz,        -- null until the first booking for packs that start on first booking
  valid_days int,                 -- set for packs whose validity starts at the first booking
  is_first_plot boolean not null default false,
  created_at timestamptz not null default now()
);
-- First Plot can only be bought once per person (enforced by the database)
create unique index if not exists one_first_plot_per_user
  on credit_packs (user_id) where is_first_plot;

create table if not exists orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  package_id text not null,
  class_key text,            -- class to book automatically after payment
  amount int not null,
  status text not null default 'pending' check (status in ('pending','paid','expired')),
  payment_ref text,          -- id from the payment gateway (later)
  created_at timestamptz not null default now(),
  paid_at timestamptz
);

create table if not exists bookings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  class_key text not null,   -- "YYYY-MM-DD_HH:MM"
  status text not null check (status in ('booked','waitlist','cancelled')),
  pack_id uuid references credit_packs(id),
  created_at timestamptz not null default now()
);
create unique index if not exists one_active_booking_per_class
  on bookings (user_id, class_key) where status in ('booked','waitlist');
create index if not exists bookings_class_idx on bookings (class_key, status, created_at);

-- Only the server (service role key) touches these tables.
alter table profiles enable row level security;
alter table credit_packs enable row level security;
alter table orders enable row level security;
alter table bookings enable row level security;

-- ---- Admin dashboard additions (safe to run more than once) ----
alter table profiles add column if not exists email text;
alter table bookings add column if not exists checked_in_at timestamptz;
create table if not exists credit_adjustments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  delta int not null,
  reason text not null,
  admin_email text,
  created_at timestamptz not null default now()
);
alter table credit_adjustments enable row level security;

-- ---- Keep payment records (without a name) when an account is deleted ----
alter table orders alter column user_id drop not null;
alter table orders drop constraint if exists orders_user_id_fkey;
alter table orders add constraint orders_user_id_fkey foreign key (user_id) references auth.users(id) on delete set null;

-- ---- Mat choice (studio mat or own mat) ----
alter table bookings add column if not exists mat text check (mat in ('studio','own'));

-- ---- Editable schedule + teachers (Admin → Schedule) ----
create table if not exists site_config (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by text
);
alter table site_config enable row level security;

-- ---- Referral programme ----
alter table profiles add column if not exists referral_code text;
alter table profiles add column if not exists referred_by uuid references auth.users(id) on delete set null;
alter table profiles add column if not exists referral_qualified_at timestamptz;  -- set when the referred member pays their first order
create unique index if not exists profiles_referral_code_key on profiles (referral_code) where referral_code is not null;
alter table orders add column if not exists discount int not null default 0;     -- IDR taken off by a referral discount

-- ---- WhatsApp reminders ----
alter table bookings add column if not exists reminded_at timestamptz;

-- ---- Promo codes ----
create table if not exists promo_codes (
  code text primary key,                                   -- always UPPERCASE
  kind text not null check (kind in ('percent','amount')), -- percent off, or a fixed IDR amount off
  value int not null,
  package_ids text[] not null default '{}',                -- packages the code works on
  expires_at timestamptz,
  max_uses int,                                            -- null = unlimited
  one_per_person boolean not null default true,
  new_members_only boolean not null default false,
  active boolean not null default true,
  note text,
  created_at timestamptz not null default now()
);
alter table promo_codes enable row level security;
alter table orders add column if not exists promo_code text;
create index if not exists orders_promo_code_idx on orders (promo_code) where promo_code is not null;

-- ---- Member birthdate (optional, set by the member in My account) ----
alter table profiles add column if not exists birthdate date;

-- ---- WhatsApp guests: people who book by WhatsApp and have no account (added by hand in Admin -> class roster) ----
alter table bookings alter column user_id drop not null;
alter table bookings add column if not exists guest_name text;
alter table bookings add column if not exists guest_whatsapp text;   -- stored as 628xxxxxxxxxx
create unique index if not exists one_active_guest_booking_per_class
  on bookings (guest_whatsapp, class_key) where guest_whatsapp is not null and status in ('booked','waitlist');

-- ---- Member points: spending on rewards and manual adjustments ----
-- Points EARNED are worked out from paid orders; this table holds only what is spent (negative) or adjusted by hand.
create table if not exists point_ledger (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  delta int not null,                       -- negative = spent, positive = added by the studio
  kind text not null check (kind in ('redeem','adjust')),
  reward_id text,
  reward_title text,
  status text not null default 'done' check (status in ('done','pending','handed')),  -- merch waits as 'pending' until handed over
  note text,                                -- e.g. the discount code that was created, or the reason for an adjustment
  admin_email text,
  created_at timestamptz not null default now()
);
create index if not exists point_ledger_user_idx on point_ledger (user_id, created_at desc);
alter table point_ledger enable row level security;

-- one birthday gift per member per year
create unique index if not exists one_birthday_gift_per_year
  on point_ledger (user_id, reward_id) where reward_id like 'birthday-%';

-- ---- Member events (On the mat / Off the mat) ----
create table if not exists member_events (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  kind text not null check (kind in ('on','off')),     -- on the mat / off the mat
  event_date date not null,
  event_time text not null,                            -- "17.00"
  place text,
  description text,
  min_tier text not null default 'gold' check (min_tier in ('gold','platinum')),  -- gold = Goddess and Lotus, platinum = Lotus only
  spots int not null default 12,
  price int not null default 0,                        -- IDR, paid at the studio (shown to members)
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create table if not exists member_event_registrations (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references member_events(id) on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  created_at timestamptz not null default now(),
  unique (event_id, user_id)
);
alter table member_events enable row level security;
alter table member_event_registrations enable row level security;

-- ---- Gift cards ----
create table if not exists gift_cards (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  package_id text not null,
  buyer_id uuid references auth.users on delete set null,
  buyer_email text,
  to_name text not null,
  from_name text not null,
  message text,
  style text not null default 'green' check (style in ('green','beige','xmas','ny-midnight','ny-confetti','ny-champagne')),
  delivery text not null default 'email' check (delivery in ('email','link','date')),
  recipient_email text,
  deliver_on date,
  status text not null default 'pending' check (status in ('pending','active','redeemed')),  -- pending = not paid yet
  expires_at timestamptz,
  sent_at timestamptz,
  expiry_reminded_at timestamptz,
  redeemed_by uuid references auth.users on delete set null,
  redeemed_at timestamptz,
  created_at timestamptz not null default now()
);
alter table gift_cards enable row level security;
alter table orders add column if not exists gift_card_id uuid;
-- If gift_cards already existed before the New Year designs, widen the allowed designs:
alter table gift_cards drop constraint if exists gift_cards_style_check;
alter table gift_cards add constraint gift_cards_style_check
  check (style in ('green','beige','xmas','ny-midnight','ny-confetti','ny-champagne'));

-- ---- Holiday leave (safe to run more than once) ----
create table if not exists leaves (
  user_id uuid primary key references auth.users on delete cascade,
  start_date date not null,
  end_date date not null,
  ext jsonb not null default '{}',   -- pack id -> days its expiry was pushed later
  ended_at timestamptz,
  created_at timestamptz not null default now()
);
alter table leaves enable row level security;

-- ---- Light & Dark Twist photoshoot (safe to run more than once) ----
-- One row per booking. Paid or not is read from the linked order; the order is the payment.
create table if not exists photoshoot_bookings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users on delete set null,
  order_id uuid not null unique references orders(id) on delete cascade,
  slot text not null,                                  -- start time, e.g. "14:10"
  seats int not null check (seats in (1, 2)),
  created_at timestamptz not null default now()
);
create index if not exists photoshoot_bookings_slot_idx on photoshoot_bookings (slot);
alter table photoshoot_bookings enable row level security;
