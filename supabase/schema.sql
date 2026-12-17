-- =====================================================================
-- MediVault · cloud database schema (Supabase / PostgreSQL 15)
-- Run in Supabase → SQL Editor. Enables: RLS (role-based access),
-- atomic FEFO issue function, realtime, scheduled alerts & backups.
-- =====================================================================
create extension if not exists pg_cron;
create extension if not exists pg_net;

create type app_role as enum ('admin','pharmacist','manager','doctor','patient');
create type drug_schedule as enum ('OTC','H','H1','X');

create table profiles (            -- 1:1 with auth.users
  id uuid primary key references auth.users on delete cascade,
  name text not null, email text, phone text,
  role app_role not null default 'patient', active boolean not null default true,
  patient_code text unique,             -- e.g. PAT-1001, shown to the patient and used by doctors
  age int, gender text, allergies text[] default '{}'
);

create table medicines (
  id text primary key, name text not null, generic text, form text, strength text,
  category text, schedule drug_schedule not null default 'OTC',
  barcode text unique, price numeric(10,2) not null, reorder_level int not null default 50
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

create table prescriptions (id text primary key, patient_id uuid references profiles, patient text, age int, doctor uuid references profiles default auth.uid(), items jsonb not null default '[]',
  kind text check (kind in ('digital','photo')) default 'digital', image_path text, diagnosis text, notes text, status text default 'pending', at timestamptz default now());

create table transactions (
  id uuid primary key default gen_random_uuid(),
  type text check (type in ('IN','OUT','ADJUST','DISPOSE')), medicine_id text references medicines,
  qty int not null, value numeric(12,2), by uuid references profiles default auth.uid(),
  ref text, patient text, batches text[], at timestamptz default now()
);

create table audit_log (id bigserial primary key, at timestamptz default now(), user_id uuid, role app_role, action text, status text, detail text);
create table schedules (id uuid primary key default gen_random_uuid(), name text, type text, channel text, recipients text, cron text, label text, active bool default true, last_run timestamptz);
create table backups (id uuid primary key default gen_random_uuid(), at timestamptz default now(), type text, status text, size_kb int, location text, tables int);

-- patient click & collect orders
create table orders (
  id text primary key, patient_id uuid references profiles default auth.uid(), pharmacy_id text references pharmacies default 'ph1',
  items jsonb not null, rx_ref text, rx_image_path text, total numeric(12,2),
  status text not null default 'placed' check (status in ('placed','ready','collected','rejected','cancelled')),
  note text, at timestamptz default now(), history jsonb default '[]'
);

-- ---------- helpers ----------
create or replace function my_role() returns app_role language sql stable security definer as $$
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

create policy "read own or admin" on profiles for select using (id = auth.uid() or my_role() in ('admin'));
create policy "admin manages users" on profiles for update using (my_role() = 'admin');

create policy "staff read medicines" on medicines for select using (my_role() is not null);
create policy "admin edits medicines" on medicines for all using (my_role() in ('admin','manager'));

create policy "staff read batches" on batches for select using (my_role() in ('admin','pharmacist','manager','doctor'));
-- patients never see batches/costs; they get availability only through this view
create view public_availability with (security_invoker = false) as
  select medicine_id, case when sum(qty) = 0 then 'out' when sum(qty) < 20 then 'low' else 'in_stock' end as status
  from batches where expiry > current_date group by medicine_id;
grant select on public_availability to authenticated;
create policy "receive stock" on batches for insert with check (my_role() in ('admin','manager') and expiry > current_date);
-- NOTE: no UPDATE policy for pharmacists → they can only deduct stock via issue_medicine()
create policy "dispose stock" on batches for update using (my_role() in ('admin','manager'));

create policy "read tx" on transactions for select using (my_role() in ('admin','manager','pharmacist'));
create policy "read rx" on prescriptions for select using (my_role() in ('admin','pharmacist','doctor') or patient_id = auth.uid());
-- patients: see/place/cancel only their own orders; Schedule X can never be ordered online
create policy "patient reads own orders" on orders for select using (patient_id = auth.uid() or my_role() in ('admin','pharmacist'));
create policy "patient places order" on orders for insert with check (my_role() = 'patient' and patient_id = auth.uid() and status = 'placed'
  and not exists (select 1 from jsonb_array_elements(items) i join medicines m on m.id = i->>'medicine_id' where m.schedule = 'X'));
create policy "patient cancels own" on orders for update using (patient_id = auth.uid() and status = 'placed') with check (status = 'cancelled');
create policy "pharmacist updates orders" on orders for update using (my_role() in ('admin','pharmacist'));
-- doctors can only issue prescriptions in their own name, and only to registered patients
create policy "write rx" on prescriptions for insert with check (my_role() in ('doctor','admin') and doctor = auth.uid()
  and exists (select 1 from profiles p where p.id = patient_id and p.role = 'patient'));
create policy "doctor reads patients" on profiles for select using (my_role() in ('doctor','pharmacist') and role = 'patient');
create policy "read audit" on audit_log for select using (my_role() in ('admin'));
create policy "alerts" on schedules for all using (my_role() in ('admin','manager'));
create policy "backups" on backups for select using (my_role() in ('admin'));
create policy "network read" on network_stock for select using (my_role() is not null);
create policy "pharm read" on pharmacies for select using (true);

-- ---------- Inventory issue algorithm (atomic, FEFO, rejects unauthorised roles) ----------
create or replace function issue_medicine(p_items jsonb, p_rx_ref text default null)
returns jsonb language plpgsql security definer as $$
declare
  v_role app_role := my_role();
  it jsonb; m medicines; b record; need int; take int; used text[]; out jsonb := '[]';
begin
  if v_role is null then
    insert into audit_log(user_id, action, status, detail) values (auth.uid(), 'inventory.issue', 'DENIED', 'unauthenticated/inactive');
    raise exception 'ACCESS_DENIED: not authenticated';
  end if;
  if v_role not in ('admin','pharmacist') then
    insert into audit_log(user_id, role, action, status, detail) values (auth.uid(), v_role, 'inventory.issue', 'DENIED', 'role not permitted');
    raise exception 'ACCESS_DENIED: role % cannot issue inventory', v_role;
  end if;

  for it in select * from jsonb_array_elements(p_items) loop
    select * into m from medicines where id = it->>'medicine_id';
    if m.schedule <> 'OTC' and p_rx_ref is null then
      insert into audit_log(user_id, role, action, status, detail) values (auth.uid(), v_role, 'inventory.issue', 'DENIED', m.name || ' requires prescription');
      raise exception 'ACCESS_DENIED: % is Schedule % and needs a prescription', m.name, m.schedule;
    end if;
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

    insert into transactions(type, medicine_id, qty, value, ref, batches) values ('OUT', m.id, (it->>'qty')::int, (it->>'qty')::int * m.price, p_rx_ref, used);
    out := out || jsonb_build_object('medicine', m.name, 'batches', used);
  end loop;

  if p_rx_ref is not null then update prescriptions set status = 'dispensed' where id = p_rx_ref; end if;
  insert into audit_log(user_id, role, action, status, detail) values (auth.uid(), v_role, 'inventory.issue', 'ALLOWED', coalesce(p_rx_ref, 'OTC'));
  return out;
end $$;
revoke all on function issue_medicine from public;
grant execute on function issue_medicine to authenticated;

-- ---------- Event trigger: low stock → instant SMS/email via Edge Function ----------
create or replace function notify_low_stock() returns trigger language plpgsql security definer as $$
declare total int; lvl int;
begin
  select coalesce(sum(qty),0) into total from batches where medicine_id = new.medicine_id and expiry > current_date;
  select reorder_level into lvl from medicines where id = new.medicine_id;
  if total < lvl then
    perform net.http_post(
      url := current_setting('app.functions_url') || '/stock-alerts',
      headers := jsonb_build_object('Authorization', 'Bearer ' || current_setting('app.service_key'), 'Content-Type', 'application/json'),
      body := jsonb_build_object('event', 'low_stock', 'medicine_id', new.medicine_id, 'stock', total));
  end if;
  return new;
end $$;
create trigger trg_low_stock after update of qty on batches for each row execute function notify_low_stock();

-- ---------- Realtime: push stock changes to every connected client ----------
alter publication supabase_realtime add table batches, network_stock, transactions, orders;

-- ---------- Scheduled jobs (pg_cron, UTC) ----------
-- set once:  alter database postgres set app.functions_url = 'https://<project>.supabase.co/functions/v1';
--            alter database postgres set app.service_key  = '<service-role-key>';
select cron.schedule('daily-backup',   '30 20 * * *', $$ select net.http_post(current_setting('app.functions_url')||'/backup-now', '{}'::jsonb, headers := jsonb_build_object('Authorization','Bearer '||current_setting('app.service_key'))) $$);  -- 02:00 IST
select cron.schedule('alerts-runner',  '*/15 * * * *', $$ select net.http_post(current_setting('app.functions_url')||'/stock-alerts', '{"event":"cron"}'::jsonb, headers := jsonb_build_object('Authorization','Bearer '||current_setting('app.service_key'))) $$);
select cron.schedule('monthly-report', '30 1 1 * *', $$ select net.http_post(current_setting('app.functions_url')||'/stock-alerts', '{"event":"monthly_report"}'::jsonb, headers := jsonb_build_object('Authorization','Bearer '||current_setting('app.service_key'))) $$);
