-- =====================================================================
-- MediVault · cloud database schema (Supabase / PostgreSQL)
-- Safe to re-run: it drops and recreates MediVault's own objects only.
-- Usually you run supabase/setup.sql, which is this file + demo data.
-- =====================================================================
create extension if not exists pgcrypto with schema extensions;

-- ---------- clean slate (MediVault objects only) ----------
drop view if exists public_availability;
drop table if exists orders, backups, schedules, audit_log, transactions, prescriptions, network_stock, pharmacies, batches, medicines, profiles cascade;
drop function if exists issue_medicine(jsonb, text) cascade;
drop function if exists notify_low_stock() cascade;
drop function if exists my_role() cascade;
drop function if exists handle_new_patient() cascade;
drop type if exists app_role cascade;
drop type if exists drug_schedule cascade;

create type app_role as enum ('admin','pharmacist','manager','doctor','patient');
create type drug_schedule as enum ('OTC','H','H1','X');

-- People. Staff and app-using patients share their id with auth.users;
-- walk-in patients registered by a doctor get a profile without a login.
create table profiles (
  id uuid primary key default gen_random_uuid(),
  name text not null, email text, phone text,
  role app_role not null default 'patient', active boolean not null default true,
  patient_code text unique,             -- e.g. PAT-1001, shared with the doctor
  age int, gender text, allergies text[] default '{}',
  verification text not null default 'approved',  -- doctors/pharmacists who sign up start 'pending' until an admin approves
  credentials jsonb, review_note text
);

create table medicines (
  id text primary key, name text not null, generic text, form text, strength text,
  category text, schedule drug_schedule not null default 'OTC',
  barcode text unique, price numeric(10,2) not null, reorder_level int not null default 50,
  brands text[] default '{}'
);

create table batches (
  id uuid primary key default gen_random_uuid(),
  medicine_id text references medicines not null,
  batch_no text not null, qty int not null check (qty >= 0),
  expiry date not null, received timestamptz default now(),
  supplier text, rack text, disposed boolean default false
);
create index batches_fefo on batches (medicine_id, expiry, received) where qty > 0;

create table pharmacies (id text primary key, name text, address text, lat float8, lng float8, open24 bool, phone text);
create table network_stock (pharmacy_id text references pharmacies, medicine_id text references medicines, qty int not null default 0, updated_at timestamptz default now(), primary key (pharmacy_id, medicine_id));

create table prescriptions (
  id text primary key, patient_id uuid references profiles, patient text, age int,
  doctor uuid references profiles, items jsonb not null default '[]',
  kind text check (kind in ('digital','photo')) default 'digital', image text, diagnosis text, notes text,
  status text default 'pending', at timestamptz default now()
);

create table transactions (
  id uuid primary key default gen_random_uuid(),
  type text check (type in ('IN','OUT','ADJUST','DISPOSE')), medicine_id text references medicines,
  qty int not null, value numeric(12,2), by uuid references profiles,
  ref text, patient text, batches text[], at timestamptz default now()
);
create index transactions_at on transactions (at);

create table audit_log (id bigserial primary key, at timestamptz default now(), user_id uuid, user_name text, role text, action text, status text, detail text);
create table schedules (id uuid primary key default gen_random_uuid(), name text, type text, channel text, recipients text, cron text, label text, active bool default true, last_run timestamptz);
create table backups (id uuid primary key default gen_random_uuid(), at timestamptz default now(), type text, status text, size_kb int, location text, tables int);

-- patient click & collect orders
create table orders (
  id text primary key, patient_id uuid references profiles, pharmacy_id text references pharmacies default 'ph1',
  items jsonb not null, rx_ref text, rx_image boolean default false, total numeric(12,2),
  status text not null default 'placed' check (status in ('placed','ready','collected','rejected','cancelled')),
  note text, at timestamptz default now(), history jsonb default '[]', by uuid
);

-- ---------- helpers ----------
create or replace function my_role() returns app_role language sql stable security definer set search_path = public as $$
  select role from profiles where id = auth.uid() and active $$;

-- ---------- Row-Level Security (mirrors src/lib/rbac.js) ----------
alter table profiles enable row level security;
alter table medicines enable row level security;
alter table batches enable row level security;
alter table transactions enable row level security;
alter table prescriptions enable row level security;
alter table audit_log enable row level security;
alter table schedules enable row level security;
alter table backups enable row level security;
alter table network_stock enable row level security;
alter table pharmacies enable row level security;
alter table orders enable row level security;

-- profiles: staff see everyone; patients see themselves and staff (doctor names)
create policy "profiles read" on profiles for select using (id = auth.uid() or my_role() in ('admin','pharmacist','manager','doctor') or (my_role() = 'patient' and role <> 'patient'));
create policy "admin manages users" on profiles for update using (my_role() = 'admin');
create policy "register patients" on profiles for insert with check (my_role() in ('admin','doctor','pharmacist') and role = 'patient');

create policy "staff read medicines" on medicines for select using (my_role() is not null);
create policy "admin edits medicines" on medicines for all using (my_role() in ('admin','manager'));

-- patients get availability through the medicines/batches view only
create policy "read batches" on batches for select using (my_role() is not null);
create policy "receive stock" on batches for insert with check (my_role() in ('admin','manager') and expiry > current_date);
-- NOTE: pharmacists cannot UPDATE batches directly — they deduct stock only via issue_medicine()
create policy "dispose stock" on batches for update using (my_role() in ('admin','manager'));

create policy "read tx" on transactions for select using (my_role() in ('admin','manager','pharmacist'));
create policy "write tx" on transactions for insert with check (my_role() in ('admin','manager'));

create policy "read rx" on prescriptions for select using (my_role() in ('admin','pharmacist','doctor') or patient_id = auth.uid());
-- doctors issue prescriptions only in their own name and only to patients
create policy "write rx" on prescriptions for insert with check (my_role() in ('doctor','admin') and doctor = auth.uid()
  and exists (select 1 from profiles p where p.id = patient_id and p.role = 'patient'));
create policy "update rx" on prescriptions for update using (my_role() in ('admin','pharmacist'));

-- orders: patients see / place / cancel only their own; Schedule X can never be ordered online
create policy "read orders" on orders for select using (patient_id = auth.uid() or my_role() in ('admin','pharmacist'));
create policy "place order" on orders for insert with check (my_role() = 'patient' and patient_id = auth.uid() and status = 'placed'
  and not exists (select 1 from jsonb_array_elements(items) i join medicines m on m.id = i->>'medicineId' where m.schedule = 'X'));
create policy "cancel own order" on orders for update using (patient_id = auth.uid() and status = 'placed') with check (status = 'cancelled');
create policy "pharmacist updates orders" on orders for update using (my_role() in ('admin','pharmacist'));

create policy "read audit" on audit_log for select using (my_role() = 'admin');
create policy "write audit" on audit_log for insert with check (auth.uid() is not null and (user_id is null or user_id = auth.uid()));
create policy "alerts" on schedules for all using (my_role() in ('admin','manager'));
create policy "read backups" on backups for select using (my_role() = 'admin');
create policy "write backups" on backups for insert with check (my_role() = 'admin');
create policy "network read" on network_stock for select using (my_role() is not null);
create policy "pharm read" on pharmacies for select using (true);

-- ---------- Inventory issue algorithm (atomic, FEFO, rejects unauthorised roles) ----------
create or replace function issue_medicine(p_items jsonb, p_rx_ref text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_role app_role := my_role(); v_name text;
  it jsonb; m medicines; b record; need int; take int; used text[]; out jsonb := '[]';
begin
  select name into v_name from profiles where id = auth.uid();
  if v_role is null then
    insert into audit_log(user_id, action, status, detail) values (auth.uid(), 'inventory.issue', 'DENIED', 'unauthenticated/inactive');
    return jsonb_build_object('ok', false, 'code', 'ACCESS_DENIED', 'reason', 'not authenticated');
  end if;
  if v_role not in ('admin','pharmacist') then
    insert into audit_log(user_id, user_name, role, action, status, detail) values (auth.uid(), v_name, v_role, 'inventory.issue', 'DENIED', 'role not permitted');
    return jsonb_build_object('ok', false, 'code', 'ACCESS_DENIED', 'reason', 'role ' || v_role || ' cannot issue inventory');
  end if;

  -- prescription rule is checked for every line before any stock moves
  for it in select * from jsonb_array_elements(p_items) loop
    select * into m from medicines where id = it->>'medicine_id';
    if m.id is null then return jsonb_build_object('ok', false, 'code', 'INVALID', 'reason', 'unknown medicine'); end if;
    if m.schedule <> 'OTC' and p_rx_ref is null then
      insert into audit_log(user_id, user_name, role, action, status, detail) values (auth.uid(), v_name, v_role, 'inventory.issue', 'DENIED', m.name || ' requires prescription');
      return jsonb_build_object('ok', false, 'code', 'ACCESS_DENIED', 'reason', m.name || ' is Schedule ' || m.schedule || ' and needs a prescription');
    end if;
  end loop;

  for it in select * from jsonb_array_elements(p_items) loop
    select * into m from medicines where id = it->>'medicine_id';
    need := (it->>'qty')::int; used := '{}';
    if need <= 0 then raise exception 'INVALID: quantity must be positive'; end if;

    -- FEFO: lock sellable batches, earliest expiry first
    for b in select * from batches where medicine_id = m.id and qty > 0 and expiry > current_date
             order by expiry, received for update loop
      exit when need = 0;
      take := least(b.qty, need);
      update batches set qty = qty - take where id = b.id;
      used := used || (b.batch_no || 'x' || take); need := need - take;
    end loop;
    if need > 0 then raise exception 'INSUFFICIENT_STOCK: % short by %', m.name, need; end if;  -- rolls back everything

    insert into transactions(type, medicine_id, qty, value, by, ref, batches) values ('OUT', m.id, (it->>'qty')::int, (it->>'qty')::int * m.price, auth.uid(), p_rx_ref, used);
    out := out || jsonb_build_object('medicine', m.name, 'batches', used);
  end loop;

  if p_rx_ref is not null then update prescriptions set status = 'dispensed' where id = p_rx_ref; end if;
  insert into audit_log(user_id, user_name, role, action, status, detail) values (auth.uid(), v_name, v_role, 'inventory.issue', 'ALLOWED', coalesce(p_rx_ref, 'OTC'));
  return jsonb_build_object('ok', true, 'lines', out);
end $$;
revoke all on function issue_medicine(jsonb, text) from public;
grant execute on function issue_medicine(jsonb, text) to authenticated;

-- ---------- Low stock → e-mail/SMS Edge Function (only when it is configured) ----------
do $$ begin create extension if not exists pg_net with schema extensions; exception when others then null; end $$;   -- optional (alerts)
create or replace function notify_low_stock() returns trigger language plpgsql security definer set search_path = public as $$
declare total int; lvl int; url text := current_setting('app.functions_url', true); key text := current_setting('app.service_key', true);
begin
  if url is null or url = '' then return new; end if;   -- functions not deployed: never block a dispense
  select coalesce(sum(qty),0) into total from batches where medicine_id = new.medicine_id and expiry > current_date;
  select reorder_level into lvl from medicines where id = new.medicine_id;
  if total < lvl then
    perform net.http_post(url := url || '/stock-alerts', headers := jsonb_build_object('Authorization', 'Bearer ' || key, 'Content-Type', 'application/json'),
      body := jsonb_build_object('event', 'low_stock', 'medicine_id', new.medicine_id, 'stock', total));
  end if;
  return new;
exception when others then return new;                   -- alerts must never break stock updates
end $$;
create trigger trg_low_stock after update of qty on batches for each row execute function notify_low_stock();

-- ---------- Realtime: push stock / order changes to every connected screen ----------
do $$ begin
  alter publication supabase_realtime add table batches, network_stock, transactions, orders, prescriptions;
exception when others then null; end $$;

-- ---------- Optional scheduled jobs (enable after deploying the Edge Functions) ----------
-- alter database postgres set app.functions_url = 'https://<project>.supabase.co/functions/v1';
-- alter database postgres set app.service_key  = '<service-role-key>';
-- create extension if not exists pg_cron;
-- select cron.schedule('daily-backup', '30 20 * * *', $$ select net.http_post(current_setting('app.functions_url')||'/backup-now', '{}'::jsonb, headers := jsonb_build_object('Authorization','Bearer '||current_setting('app.service_key'))) $$);
-- select cron.schedule('alerts-runner', '*/15 * * * *', $$ select net.http_post(current_setting('app.functions_url')||'/stock-alerts', '{"event":"cron"}'::jsonb, headers := jsonb_build_object('Authorization','Bearer '||current_setting('app.service_key'))) $$);

-- ---------- self-registration ----------
-- Patients are active at once; doctors/pharmacists start locked ('pending') until an admin verifies and approves them.
create or replace function public.handle_new_patient() returns trigger
language plpgsql security definer set search_path = public as $$
declare n int; m jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb); r app_role; staff boolean;
begin
  if coalesce(m->>'signup', '') <> 'true' then return new; end if;   -- only accounts created by the app's sign-up form
  staff := coalesce(m->>'role', '') in ('doctor', 'pharmacist');
  r := case when staff then (m->>'role')::app_role else 'patient' end;
  if not staff then
    perform pg_advisory_xact_lock(4242);                              -- two sign-ups at once never get the same id
    select coalesce(max(nullif(regexp_replace(patient_code, '\D', '', 'g'), '')::int), 1000) + 1 into n from profiles;
  end if;
  insert into profiles (id, name, email, phone, role, active, verification, credentials, patient_code, age, gender, allergies)
  values (new.id, coalesce(nullif(trim(m->>'name'), ''), 'New user'), new.email, left(m->>'phone', 20), r,
          not staff, case when staff then 'pending' else 'approved' end,
          case when staff then jsonb_build_object('regNo', left(m->>'regNo', 40), 'council', left(m->>'council', 80),
                                                  'qualification', left(m->>'qualification', 80), 'workplace', left(m->>'workplace', 120)) end,
          case when staff then null else 'PAT-' || n end,
          case when m->>'age' ~ '^\d{1,3}$' then (m->>'age')::int end, left(nullif(m->>'gender', ''), 10),
          case when jsonb_typeof(m->'allergies') = 'array' then array(select left(x, 40) from jsonb_array_elements_text(m->'allergies') x limit 10) else '{}' end)
  on conflict (id) do nothing;
  return new;
end $$;
drop trigger if exists on_patient_signup on auth.users;
create trigger on_patient_signup after insert on auth.users for each row execute function public.handle_new_patient();
