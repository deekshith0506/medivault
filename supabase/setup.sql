-- MediVault · ONE-FILE SETUP: paste this whole file into Supabase → SQL Editor → Run.
-- Safe to run again (it rebuilds MediVault's tables).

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


-- =====================================================================
-- MediVault demo data (generated by scripts/make-seed-sql.mjs)
-- Demo logins (password for all: MediVault@123):
--   samanvitha@medivault.app     admin
--   chethan@medivault.app        pharmacist
--   deeraj@medivault.app         manager
--   eshan@medivault.app          doctor
--   deekshith@gmail.com          patient
-- =====================================================================

insert into medicines (id,name,generic,form,strength,category,schedule,barcode,price,reorder_level,brands) values
('m1','Paracetamol','Paracetamol','Tablet','650 mg','Analgesic','OTC'::drug_schedule,'8901000000002',2.1,400,array['Dolo','Crocin','Pacimol','P-650']::text[]),
('m2','Amoxicillin','Amoxicillin','Capsule','500 mg','Antibiotic','H'::drug_schedule,'8901000079190',6.5,200,array['Mox','Novamox','Amoxil']::text[]),
('m3','Azithromycin','Azithromycin','Tablet','500 mg','Antibiotic','H'::drug_schedule,'8901000158383',19,120,array['Azee','Azithral','Zithromax']::text[]),
('m4','Metformin','Metformin HCl','Tablet','500 mg','Antidiabetic','H'::drug_schedule,'8901000237576',1.8,300,array['Glycomet','Gluconorm','Glyciphage']::text[]),
('m5','Atorvastatin','Atorvastatin','Tablet','10 mg','Cardiac','H'::drug_schedule,'8901000316769',5.2,200,array['Atorva','Lipitor','Storvas']::text[]),
('m6','Amlodipine','Amlodipine','Tablet','5 mg','Cardiac','H'::drug_schedule,'8901000395955',2.4,250,array['Amlong','Stamlo','Amlopress']::text[]),
('m7','Pantoprazole','Pantoprazole','Tablet','40 mg','Gastro','H'::drug_schedule,'8901000475145',4.6,250,array['Pan','Pantop','Pantocid','Pan40']::text[]),
('m8','Cetirizine','Cetirizine','Tablet','10 mg','Antiallergic','OTC'::drug_schedule,'8901000554338',1.5,200,array['Cetzine','Okacet','Alerid']::text[]),
('m9','Insulin Glargine','Insulin Glargine','Injection','100 IU/ml','Antidiabetic','H'::drug_schedule,'8901000633521',640,15,array['Lantus','Basalog','Glaritus']::text[]),
('m10','Salbutamol Inhaler','Salbutamol','Inhaler','100 mcg','Respiratory','H'::drug_schedule,'8901000712714',145,20,array['Asthalin','Ventolin']::text[]),
('m11','ORS Sachet','Oral Rehydration Salts','Powder','21 g','Gastro','OTC'::drug_schedule,'8901000791900',21,150,array['Electral','ORS']::text[]),
('m12','Ibuprofen','Ibuprofen','Tablet','400 mg','Analgesic','OTC'::drug_schedule,'8901000871091',1.9,250,array['Brufen','Ibugesic']::text[]),
('m13','Ceftriaxone','Ceftriaxone','Injection','1 g','Antibiotic','H'::drug_schedule,'8901000950284',58,40,array['Monocef','Intacef']::text[]),
('m14','Alprazolam','Alprazolam','Tablet','0.5 mg','Psychotropic','H1'::drug_schedule,'8901001029477',3.2,60,array['Alprax','Restyl']::text[]),
('m15','Tramadol','Tramadol','Capsule','50 mg','Analgesic','H1'::drug_schedule,'8901001108660',7.5,60,array['Tramazac','Contramal']::text[]),
('m16','Morphine Sulphate','Morphine','Injection','10 mg/ml','Narcotic','X'::drug_schedule,'8901001187856',95,10,array[]::text[]),
('m17','Vitamin D3','Cholecalciferol','Capsule','60K IU','Supplement','OTC'::drug_schedule,'8901001267046',32,80,array['Uprise','Calcirol','D-Rise']::text[]),
('m18','Losartan','Losartan','Tablet','50 mg','Cardiac','H'::drug_schedule,'8901001346239',3.9,200,array['Losar','Repace']::text[]),
('m19','Omeprazole','Omeprazole','Capsule','20 mg','Gastro','H'::drug_schedule,'8901001425422',2.8,200,array['Omez','Ocid']::text[]),
('m20','Levothyroxine','Levothyroxine','Tablet','50 mcg','Hormone','H'::drug_schedule,'8901001504615',1.6,200,array['Thyronorm','Eltroxin','Thyrox']::text[]),
('m21','Dolo Cold Syrup','Paracetamol + Phenylephrine','Syrup','60 ml','Respiratory','OTC'::drug_schedule,'8901001583801',78,40,array['Sinarest','Coldact']::text[]),
('m22','Ondansetron','Ondansetron','Tablet','4 mg','Gastro','H'::drug_schedule,'8901001662995',5.4,120,array['Emeset','Ondem','Vomikind']::text[]),
('m23','Pan-D','Pantoprazole + Domperidone','Capsule','40/30 mg','Gastro','H'::drug_schedule,'8901001742185',12.5,150,array['PanD','Pan DSR','Pantop-D','Pantocid DSR','Panto DSR','Pan']::text[]),
('m24','Montek LC','Montelukast + Levocetirizine','Tablet','10/5 mg','Antiallergic','H'::drug_schedule,'8901001821378',16,120,array['Montek','Montair LC','Montelukast','Levocet M','Monticope']::text[]),
('m25','Saridon','Propyphenazone + Paracetamol + Caffeine','Tablet','150/250/50 mg','Analgesic','OTC'::drug_schedule,'8901001900561',4.5,150,array[]::text[]),
('m26','Disprin','Aspirin (soluble)','Tablet','350 mg','Analgesic','OTC'::drug_schedule,'8901001979758',1.2,150,array[]::text[]),
('m27','Avil','Pheniramine','Tablet','25 mg','Antiallergic','H'::drug_schedule,'8901002058940',1.1,120,array[]::text[]),
('m28','Calpol Syrup','Paracetamol (paediatric)','Syrup','120 mg/5 ml · 60 ml','Analgesic','OTC'::drug_schedule,'8901002138130',38,50,array['Calpol','Crocin Syrup','P-125']::text[]),
('m29','Benadryl Cough Syrup','Diphenhydramine + Ammonium chloride','Syrup','150 ml','Respiratory','OTC'::drug_schedule,'8901002217323',135,40,array['Benadryl']::text[]),
('m30','Ascoril LS Syrup','Ambroxol + Levosalbutamol + Guaiphenesin','Syrup','100 ml','Respiratory','H'::drug_schedule,'8901002296519',118,40,array['Ascoril','Ascoril LS']::text[]),
('m31','Digene Gel','Magaldrate + Simethicone (antacid)','Syrup','200 ml','Gastro','OTC'::drug_schedule,'8901002375702',165,40,array['Digene','Gelusil']::text[]),
('m32','Cremaffin Syrup','Liquid paraffin + Milk of magnesia','Syrup','225 ml','Gastro','OTC'::drug_schedule,'8901002454896',210,25,array['Cremaffin']::text[]),
('m33','Zincovit Syrup','Multivitamin + Zinc','Syrup','200 ml','Supplement','OTC'::drug_schedule,'8901002534086',115,30,array['Zincovit']::text[]),
('m34','Vicks VapoRub','Menthol + Camphor + Eucalyptus oil','Balm','25 ml','Respiratory','OTC'::drug_schedule,'8901002613279',95,60,array['Vicks']::text[]),
('m35','Strepsils','Amylmetacresol + Dichlorobenzyl alcohol','Lozenge','8 lozenges','Respiratory','OTC'::drug_schedule,'8901002692465',42,80,array[]::text[]),
('m36','ENO Fruit Salt','Sodium bicarbonate + Citric acid','Sachet','5 g','Gastro','OTC'::drug_schedule,'8901002771658',10,200,array['ENO']::text[]),
('m37','Volini Gel','Diclofenac + Menthol + Linseed oil','Gel','30 g','Analgesic','OTC'::drug_schedule,'8901002850841',145,40,array['Volini']::text[]),
('m38','Dettol Antiseptic Liquid','Chloroxylenol','Liquid','125 ml','First aid','OTC'::drug_schedule,'8901002930031',75,40,array['Dettol']::text[]),
('m39','Band-Aid Strips','Adhesive bandage','Pack','10 strips','First aid','OTC'::drug_schedule,'8901003009224',30,60,array['Band-Aid','Bandaid']::text[]),
('m40','Betadine Ointment','Povidone-iodine 5%','Ointment','15 g','First aid','OTC'::drug_schedule,'8901003088410',110,30,array['Betadine']::text[]),
('m41','Hand Sanitizer','Ethyl alcohol 70%','Bottle','100 ml','Personal care','OTC'::drug_schedule,'8901003167603',50,60,array['Sanitizer','Sanitiser']::text[]),
('m42','N95 Face Mask','N95 respirator','Pack','1 mask','Personal care','OTC'::drug_schedule,'8901003246797',45,80,array['Mask','N95']::text[]),
('m43','Glucon-D','Dextrose + Vitamin C','Powder','500 g','Wellness','OTC'::drug_schedule,'8901003325980',220,30,array[]::text[]),
('m44','Dairy Milk Chocolate','Milk chocolate','Chocolate','50 g','Confectionery','OTC'::drug_schedule,'8901003405170',50,60,array['Dairy Milk','Cadbury']::text[]),
('m45','5 Star Chocolate','Caramel & nougat chocolate bar','Chocolate','40 g','Confectionery','OTC'::drug_schedule,'8901003484366',20,80,array['5 Star','Five Star']::text[]),
('m46','KitKat','Chocolate-coated wafer','Chocolate','37 g','Confectionery','OTC'::drug_schedule,'8901003563559',25,80,array[]::text[]),
('m47','Sugar Free Dark Chocolate','Dark chocolate with stevia (diabetic-friendly)','Chocolate','40 g','Confectionery','OTC'::drug_schedule,'8901003642742',90,30,array[]::text[]),
('m48','Halls Lozenges','Menthol & eucalyptus candy','Lozenge','9 pieces','Confectionery','OTC'::drug_schedule,'8901003721935',10,120,array['Halls']::text[]);

insert into pharmacies (id,name,address,lat,lng,open24,phone) values
('ph1','MediVault Central (You)','MG Road, Bengaluru',12.9756,77.605,true,'+91 80 41234567'),
('ph2','Apollo Pharmacy','Indiranagar 100ft Rd',12.9719,77.6412,true,'+91 80 41235678'),
('ph3','MedPlus','Koramangala 5th Block',12.9352,77.6245,false,'+91 80 41236789'),
('ph4','Wellness Forever','HSR Layout Sector 2',12.9116,77.6474,true,'+91 80 41237900'),
('ph5','Trust Chemists','Jayanagar 4th Block',12.925,77.5838,false,'+91 80 41239011'),
('ph6','Netmeds Store','Malleshwaram 8th Cross',13.0035,77.57,false,'+91 80 41240122'),
('ph7','Frank Ross','Whitefield Main Rd',12.9698,77.75,true,'+91 80 41241233'),
('ph8','Sanjeevini Medicals','Hebbal Ring Rd',13.0358,77.597,false,'+91 80 41242344'),
('ph9','Jan Aushadhi Kendra','Basavanagudi',12.9422,77.5737,false,'+91 80 41243455'),
('ph10','Guardian Pharmacy','Electronic City Ph 1',12.8452,77.6602,true,'+91 80 41244566');

insert into batches (medicine_id,batch_no,qty,expiry,received,supplier,rack) values
('m1','PAR240101',481,current_date + 661,now() - interval '63360 minutes','MedPlus Wholesale','R1-A'),
('m1','PAR250102',575,current_date + 106,now() - interval '145440 minutes','Sun Pharma Ltd','R1-B'),
('m1','PAR260103',307,current_date + 597,now() - interval '61920 minutes','MedPlus Wholesale','R1-C'),
('m2','AMO240104',192,current_date + 152,now() - interval '254880 minutes','Cipla Distributors','R2-A'),
('m2','AMO250105',144,current_date + 168,now() - interval '27360 minutes','Cipla Distributors','R2-B'),
('m2','AMO260106',86,current_date + 468,now() - interval '54720 minutes','Zydus Trade','R2-C'),
('m2','AMO240107',156,current_date + 635,now() - interval '129600 minutes','Cipla Distributors','R2-D'),
('m3','AZI240108',83,current_date + 508,now() - interval '200160 minutes','Sun Pharma Ltd','R3-A'),
('m3','AZI250109',171,current_date + 116,now() - interval '155520 minutes','Sun Pharma Ltd','R3-B'),
('m4','MET240110',357,current_date + 56,now() - interval '210240 minutes','Apollo Supply Co','R4-A'),
('m4','MET250111',45,current_date + 202,now() - interval '280800 minutes','MedPlus Wholesale','R4-B'),
('m5','ATO240112',83,current_date + 9,now() - interval '118080 minutes','MedPlus Wholesale','R5-A'),
('m5','ATO250113',98,current_date + 689,now() - interval '216000 minutes','Zydus Trade','R5-B'),
('m5','ATO260114',123,current_date + 113,now() - interval '155520 minutes','Zydus Trade','R5-C'),
('m5','ATO240115',215,current_date + 49,now() - interval '264960 minutes','MedPlus Wholesale','R5-D'),
('m6','AML240116',196,current_date + 103,now() - interval '223200 minutes','Sun Pharma Ltd','R6-A'),
('m6','AML250117',308,current_date + 655,now() - interval '295200 minutes','Zydus Trade','R6-B'),
('m6','AML260118',188,current_date + 477,now() - interval '34560 minutes','Apollo Supply Co','R6-C'),
('m7','PAN240119',128,current_date + 692,now() - interval '151200 minutes','Zydus Trade','R1-A'),
('m7','PAN250120',153,current_date + 48,now() - interval '213120 minutes','Apollo Supply Co','R1-B'),
('m8','CET240121',237,current_date + 248,now() - interval '110880 minutes','Sun Pharma Ltd','R2-A'),
('m8','CET250122',158,current_date + 682,now() - interval '237600 minutes','Sun Pharma Ltd','R2-B'),
('m9','INS240123',6,current_date + 371,now() - interval '226080 minutes','Apollo Supply Co','R3-A'),
('m9','INS250124',9,current_date + 694,now() - interval '182880 minutes','MedPlus Wholesale','R3-B'),
('m10','SAL240125',25,current_date - 16,now() - interval '97920 minutes','Sun Pharma Ltd','R4-A'),
('m10','SAL250126',13,current_date + 52,now() - interval '295200 minutes','MedPlus Wholesale','R4-B'),
('m11','ORS240127',160,current_date + 12,now() - interval '97920 minutes','Sun Pharma Ltd','R5-A'),
('m11','ORS250128',22,current_date + 401,now() - interval '207360 minutes','Sun Pharma Ltd','R5-B'),
('m11','ORS260129',22,current_date + 130,now() - interval '99360 minutes','MedPlus Wholesale','R5-C'),
('m11','ORS240130',22,current_date + 477,now() - interval '169920 minutes','Sun Pharma Ltd','R5-D'),
('m12','IBU240131',300,current_date + 78,now() - interval '77760 minutes','Cipla Distributors','R6-A'),
('m12','IBU250132',137,current_date + 338,now() - interval '99360 minutes','Cipla Distributors','R6-B'),
('m13','CEF240133',34,current_date + 26,now() - interval '218880 minutes','Zydus Trade','R1-A'),
('m13','CEF250134',23,current_date + 413,now() - interval '259200 minutes','MedPlus Wholesale','R1-B'),
('m13','CEF260135',37,current_date + 686,now() - interval '47520 minutes','Apollo Supply Co','R1-C'),
('m14','ALP240136',63,current_date + 22,now() - interval '296640 minutes','MedPlus Wholesale','R2-A'),
('m14','ALP250137',77,current_date + 655,now() - interval '24480 minutes','Cipla Distributors','R2-B'),
('m14','ALP260138',72,current_date + 27,now() - interval '224640 minutes','Zydus Trade','R2-C'),
('m14','ALP240139',84,current_date + 528,now() - interval '246240 minutes','MedPlus Wholesale','R2-D'),
('m15','TRA240140',73,current_date + 677,now() - interval '113760 minutes','Zydus Trade','R3-A'),
('m15','TRA250141',84,current_date + 347,now() - interval '53280 minutes','Sun Pharma Ltd','R3-B'),
('m15','TRA260142',70,current_date - 3,now() - interval '214560 minutes','Zydus Trade','R3-C'),
('m16','MOR240143',5,current_date + 574,now() - interval '92160 minutes','Cipla Distributors','R4-A'),
('m16','MOR250144',9,current_date - 7,now() - interval '172800 minutes','Apollo Supply Co','R4-B'),
('m16','MOR260145',6,current_date + 620,now() - interval '197280 minutes','MedPlus Wholesale','R4-C'),
('m16','MOR240146',9,current_date + 431,now() - interval '123840 minutes','Sun Pharma Ltd','R4-D'),
('m17','VIT240147',57,current_date + 27,now() - interval '167040 minutes','MedPlus Wholesale','R5-A'),
('m17','VIT250148',44,current_date + 412,now() - interval '10080 minutes','Cipla Distributors','R5-B'),
('m18','LOS240149',183,current_date - 19,now() - interval '158400 minutes','Cipla Distributors','R6-A'),
('m18','LOS250150',30,current_date + 184,now() - interval '116640 minutes','Sun Pharma Ltd','R6-B'),
('m18','LOS260151',30,current_date + 488,now() - interval '31680 minutes','Zydus Trade','R6-C'),
('m18','LOS240152',30,current_date + 546,now() - interval '230400 minutes','MedPlus Wholesale','R6-D'),
('m19','OME240153',98,current_date + 256,now() - interval '41760 minutes','Cipla Distributors','R1-A'),
('m19','OME250154',240,current_date + 110,now() - interval '171360 minutes','Zydus Trade','R1-B'),
('m19','OME260155',161,current_date - 9,now() - interval '86400 minutes','Zydus Trade','R1-C'),
('m19','OME240156',306,current_date + 272,now() - interval '275040 minutes','Sun Pharma Ltd','R1-D'),
('m20','LEV240157',244,current_date + 711,now() - interval '177120 minutes','Zydus Trade','R2-A'),
('m20','LEV250158',260,current_date + 94,now() - interval '167040 minutes','Apollo Supply Co','R2-B'),
('m20','LEV260159',312,current_date + 477,now() - interval '288000 minutes','Apollo Supply Co','R2-C'),
('m21','DOL240160',57,current_date + 550,now() - interval '125280 minutes','Zydus Trade','R3-A'),
('m21','DOL250161',35,current_date + 129,now() - interval '106560 minutes','MedPlus Wholesale','R3-B'),
('m22','OND240162',147,current_date + 670,now() - interval '57600 minutes','Sun Pharma Ltd','R4-A'),
('m22','OND250163',87,current_date + 441,now() - interval '191520 minutes','Apollo Supply Co','R4-B'),
('m22','OND260164',74,current_date + 578,now() - interval '249120 minutes','Zydus Trade','R4-C'),
('m22','OND240165',58,current_date + 432,now() - interval '144000 minutes','Zydus Trade','R4-D'),
('m23','PAN240166',170,current_date + 415,now() - interval '220320 minutes','MedPlus Wholesale','R5-A'),
('m23','PAN250167',77,current_date - 5,now() - interval '44640 minutes','Sun Pharma Ltd','R5-B'),
('m23','PAN260168',183,current_date + 652,now() - interval '28800 minutes','Cipla Distributors','R5-C'),
('m23','PAN240169',108,current_date + 113,now() - interval '247680 minutes','Apollo Supply Co','R5-D'),
('m24','MON240170',62,current_date + 357,now() - interval '194400 minutes','Sun Pharma Ltd','R6-A'),
('m24','MON250171',85,current_date + 317,now() - interval '217440 minutes','MedPlus Wholesale','R6-B'),
('m24','MON260172',63,current_date + 505,now() - interval '230400 minutes','Apollo Supply Co','R6-C'),
('m24','MON240173',56,current_date + 219,now() - interval '10080 minutes','Sun Pharma Ltd','R6-D'),
('m25','SAR240174',164,current_date + 139,now() - interval '256320 minutes','Sun Pharma Ltd','R1-A'),
('m25','SAR250175',22,current_date + 169,now() - interval '220320 minutes','Apollo Supply Co','R1-B'),
('m26','DIS240176',150,current_date + 40,now() - interval '53280 minutes','Cipla Distributors','R2-A'),
('m26','DIS250177',216,current_date + 408,now() - interval '237600 minutes','MedPlus Wholesale','R2-B'),
('m26','DIS260178',86,current_date + 255,now() - interval '164160 minutes','Apollo Supply Co','R2-C'),
('m27','AVI240179',67,current_date + 294,now() - interval '203040 minutes','Apollo Supply Co','R3-A'),
('m27','AVI250180',180,current_date + 273,now() - interval '159840 minutes','Apollo Supply Co','R3-B'),
('m28','CAL240181',37,current_date + 498,now() - interval '27360 minutes','Sun Pharma Ltd','R4-A'),
('m28','CAL250182',35,current_date + 606,now() - interval '257760 minutes','MedPlus Wholesale','R4-B'),
('m29','BEN240183',25,current_date + 454,now() - interval '259200 minutes','Cipla Distributors','R5-A'),
('m29','BEN250184',26,current_date + 49,now() - interval '145440 minutes','MedPlus Wholesale','R5-B'),
('m30','ASC240185',23,current_date + 554,now() - interval '295200 minutes','Zydus Trade','R6-A'),
('m30','ASC250186',40,current_date + 68,now() - interval '228960 minutes','MedPlus Wholesale','R6-B'),
('m30','ASC260187',39,current_date + 301,now() - interval '14400 minutes','Zydus Trade','R6-C'),
('m31','DIG240188',40,current_date + 300,now() - interval '25920 minutes','Apollo Supply Co','R1-A'),
('m31','DIG250189',52,current_date - 20,now() - interval '198720 minutes','Zydus Trade','R1-B'),
('m31','DIG260190',42,current_date - 13,now() - interval '144000 minutes','MedPlus Wholesale','R1-C'),
('m32','CRE240191',10,current_date + 496,now() - interval '217440 minutes','Cipla Distributors','R2-A'),
('m32','CRE250192',3,current_date + 259,now() - interval '115200 minutes','Apollo Supply Co','R2-B'),
('m32','CRE260193',3,current_date + 317,now() - interval '182880 minutes','Zydus Trade','R2-C'),
('m33','ZIN240194',29,current_date - 13,now() - interval '141120 minutes','MedPlus Wholesale','R3-A'),
('m33','ZIN250195',37,current_date + 222,now() - interval '181440 minutes','Zydus Trade','R3-B'),
('m33','ZIN260196',12,current_date + 437,now() - interval '267840 minutes','Cipla Distributors','R3-C'),
('m34','VIC240197',63,current_date + 559,now() - interval '190080 minutes','Zydus Trade','R4-A'),
('m34','VIC250198',94,current_date + 740,now() - interval '288000 minutes','Zydus Trade','R4-B'),
('m34','VIC260199',35,current_date + 636,now() - interval '30240 minutes','Zydus Trade','R4-C'),
('m35','STR240200',97,current_date + 674,now() - interval '237600 minutes','Sun Pharma Ltd','R5-A'),
('m35','STR250201',120,current_date + 422,now() - interval '198720 minutes','Sun Pharma Ltd','R5-B'),
('m36','ENO240202',92,current_date + 115,now() - interval '53280 minutes','Sun Pharma Ltd','R6-A'),
('m36','ENO250203',232,current_date + 374,now() - interval '289440 minutes','MedPlus Wholesale','R6-B'),
('m37','VOL240204',48,current_date + 159,now() - interval '266400 minutes','Sun Pharma Ltd','R1-A'),
('m37','VOL250205',38,current_date + 689,now() - interval '119520 minutes','Zydus Trade','R1-B'),
('m37','VOL260206',38,current_date + 339,now() - interval '156960 minutes','Zydus Trade','R1-C'),
('m37','VOL240207',19,current_date + 31,now() - interval '185760 minutes','Apollo Supply Co','R1-D'),
('m38','DET240208',34,current_date + 650,now() - interval '182880 minutes','Cipla Distributors','R2-A'),
('m38','DET250209',48,current_date + 258,now() - interval '213120 minutes','MedPlus Wholesale','R2-B'),
('m38','DET260210',59,current_date + 528,now() - interval '227520 minutes','Cipla Distributors','R2-C'),
('m39','BAN240211',24,current_date + 45,now() - interval '23040 minutes','MedPlus Wholesale','R3-A'),
('m39','BAN250212',9,current_date - 16,now() - interval '191520 minutes','Cipla Distributors','R3-B'),
('m40','BET240213',19,current_date + 357,now() - interval '227520 minutes','Apollo Supply Co','R4-A'),
('m40','BET250214',33,current_date - 14,now() - interval '254880 minutes','MedPlus Wholesale','R4-B'),
('m40','BET260215',26,current_date + 502,now() - interval '175680 minutes','Cipla Distributors','R4-C'),
('m41','HAN240216',44,current_date + 589,now() - interval '279360 minutes','Zydus Trade','R5-A'),
('m41','HAN250217',48,current_date + 507,now() - interval '201600 minutes','Zydus Trade','R5-B'),
('m42','N95240218',119,current_date + 356,now() - interval '159840 minutes','Zydus Trade','R6-A'),
('m42','N95250219',62,current_date + 63,now() - interval '292320 minutes','MedPlus Wholesale','R6-B'),
('m42','N95260220',94,current_date + 162,now() - interval '178560 minutes','Zydus Trade','R6-C'),
('m42','N95240221',53,current_date + 136,now() - interval '273600 minutes','Sun Pharma Ltd','R6-D'),
('m43','GLU240222',22,current_date + 69,now() - interval '285120 minutes','Apollo Supply Co','R1-A'),
('m43','GLU250223',25,current_date + 95,now() - interval '138240 minutes','Cipla Distributors','R1-B'),
('m43','GLU260224',35,current_date + 689,now() - interval '161280 minutes','Zydus Trade','R1-C'),
('m44','DAI240225',69,current_date + 416,now() - interval '144000 minutes','MedPlus Wholesale','R2-A'),
('m44','DAI250226',53,current_date + 525,now() - interval '59040 minutes','Cipla Distributors','R2-B'),
('m44','DAI260227',47,current_date + 379,now() - interval '10080 minutes','Cipla Distributors','R2-C'),
('m45','5 S240228',76,current_date + 53,now() - interval '214560 minutes','Cipla Distributors','R3-A'),
('m45','5 S250229',58,current_date + 279,now() - interval '188640 minutes','Sun Pharma Ltd','R3-B'),
('m45','5 S260230',76,current_date + 105,now() - interval '240480 minutes','Cipla Distributors','R3-C'),
('m46','KIT240231',114,current_date + 129,now() - interval '288000 minutes','MedPlus Wholesale','R4-A'),
('m46','KIT250232',12,current_date + 34,now() - interval '185760 minutes','Apollo Supply Co','R4-B'),
('m47','SUG240233',17,current_date + 375,now() - interval '273600 minutes','MedPlus Wholesale','R5-A'),
('m47','SUG250234',42,current_date + 6,now() - interval '36000 minutes','MedPlus Wholesale','R5-B'),
('m47','SUG260235',47,current_date + 508,now() - interval '156960 minutes','Apollo Supply Co','R5-C'),
('m47','SUG240236',43,current_date + 690,now() - interval '25920 minutes','Sun Pharma Ltd','R5-D'),
('m48','HAL240237',125,current_date + 113,now() - interval '141120 minutes','Sun Pharma Ltd','R6-A'),
('m48','HAL250238',140,current_date + 80,now() - interval '260640 minutes','Zydus Trade','R6-B'),
('m48','HAL260239',118,current_date + 103,now() - interval '154080 minutes','Apollo Supply Co','R6-C'),
('m48','HAL240240',191,current_date + 395,now() - interval '64800 minutes','MedPlus Wholesale','R6-D');

insert into network_stock (pharmacy_id,medicine_id,qty) values
('ph2','m1',0),
('ph2','m2',0),
('ph2','m3',67),
('ph2','m4',97),
('ph2','m5',38),
('ph2','m6',145),
('ph2','m7',31),
('ph2','m8',82),
('ph2','m9',4),
('ph2','m10',8),
('ph2','m11',117),
('ph2','m12',175),
('ph2','m13',4),
('ph2','m14',0),
('ph2','m15',26),
('ph2','m16',0),
('ph2','m17',35),
('ph2','m18',108),
('ph2','m19',99),
('ph2','m20',132),
('ph2','m21',0),
('ph2','m22',0),
('ph2','m23',51),
('ph2','m24',0),
('ph2','m25',0),
('ph2','m26',44),
('ph2','m27',44),
('ph2','m28',28),
('ph2','m29',10),
('ph2','m30',4),
('ph2','m31',0),
('ph2','m32',6),
('ph2','m33',15),
('ph2','m34',2),
('ph2','m35',58),
('ph2','m36',132),
('ph2','m37',29),
('ph2','m38',0),
('ph2','m39',31),
('ph2','m40',23),
('ph2','m41',28),
('ph2','m42',61),
('ph2','m43',19),
('ph2','m44',0),
('ph2','m45',20),
('ph2','m46',35),
('ph2','m47',23),
('ph2','m48',79),
('ph3','m1',205),
('ph3','m2',88),
('ph3','m3',22),
('ph3','m4',0),
('ph3','m5',0),
('ph3','m6',166),
('ph3','m7',2),
('ph3','m8',95),
('ph3','m9',11),
('ph3','m10',15),
('ph3','m11',96),
('ph3','m12',166),
('ph3','m13',0),
('ph3','m14',24),
('ph3','m15',7),
('ph3','m16',1),
('ph3','m17',55),
('ph3','m18',105),
('ph3','m19',97),
('ph3','m20',152),
('ph3','m21',7),
('ph3','m22',76),
('ph3','m23',22),
('ph3','m24',45),
('ph3','m25',21),
('ph3','m26',52),
('ph3','m27',16),
('ph3','m28',0),
('ph3','m29',0),
('ph3','m30',0),
('ph3','m31',0),
('ph3','m32',19),
('ph3','m33',0),
('ph3','m34',0),
('ph3','m35',31),
('ph3','m36',58),
('ph3','m37',25),
('ph3','m38',25),
('ph3','m39',38),
('ph3','m40',13),
('ph3','m41',25),
('ph3','m42',5),
('ph3','m43',19),
('ph3','m44',37),
('ph3','m45',22),
('ph3','m46',16),
('ph3','m47',11),
('ph3','m48',38),
('ph4','m1',176),
('ph4','m2',54),
('ph4','m3',28),
('ph4','m4',137),
('ph4','m5',134),
('ph4','m6',87),
('ph4','m7',186),
('ph4','m8',105),
('ph4','m9',0),
('ph4','m10',6),
('ph4','m11',102),
('ph4','m12',59),
('ph4','m13',0),
('ph4','m14',35),
('ph4','m15',15),
('ph4','m16',0),
('ph4','m17',59),
('ph4','m18',132),
('ph4','m19',36),
('ph4','m20',45),
('ph4','m21',12),
('ph4','m22',72),
('ph4','m23',87),
('ph4','m24',57),
('ph4','m25',99),
('ph4','m26',16),
('ph4','m27',44),
('ph4','m28',22),
('ph4','m29',30),
('ph4','m30',0),
('ph4','m31',0),
('ph4','m32',10),
('ph4','m33',21),
('ph4','m34',25),
('ph4','m35',17),
('ph4','m36',148),
('ph4','m37',25),
('ph4','m38',29),
('ph4','m39',40),
('ph4','m40',0),
('ph4','m41',0),
('ph4','m42',6),
('ph4','m43',0),
('ph4','m44',13),
('ph4','m45',16),
('ph4','m46',46),
('ph4','m47',0),
('ph4','m48',94),
('ph5','m1',0),
('ph5','m2',0),
('ph5','m3',75),
('ph5','m4',65),
('ph5','m5',17),
('ph5','m6',87),
('ph5','m7',33),
('ph5','m8',48),
('ph5','m9',9),
('ph5','m10',0),
('ph5','m11',86),
('ph5','m12',56),
('ph5','m13',20),
('ph5','m14',4),
('ph5','m15',0),
('ph5','m16',5),
('ph5','m17',33),
('ph5','m18',0),
('ph5','m19',68),
('ph5','m20',25),
('ph5','m21',5),
('ph5','m22',19),
('ph5','m23',3),
('ph5','m24',0),
('ph5','m25',110),
('ph5','m26',69),
('ph5','m27',16),
('ph5','m28',2),
('ph5','m29',23),
('ph5','m30',2),
('ph5','m31',11),
('ph5','m32',0),
('ph5','m33',6),
('ph5','m34',0),
('ph5','m35',22),
('ph5','m36',131),
('ph5','m37',24),
('ph5','m38',27),
('ph5','m39',33),
('ph5','m40',7),
('ph5','m41',31),
('ph5','m42',15),
('ph5','m43',14),
('ph5','m44',20),
('ph5','m45',15),
('ph5','m46',33),
('ph5','m47',9),
('ph5','m48',11),
('ph6','m1',172),
('ph6','m2',100),
('ph6','m3',0),
('ph6','m4',226),
('ph6','m5',81),
('ph6','m6',63),
('ph6','m7',12),
('ph6','m8',71),
('ph6','m9',5),
('ph6','m10',13),
('ph6','m11',64),
('ph6','m12',33),
('ph6','m13',5),
('ph6','m14',0),
('ph6','m15',36),
('ph6','m16',0),
('ph6','m17',42),
('ph6','m18',85),
('ph6','m19',47),
('ph6','m20',111),
('ph6','m21',3),
('ph6','m22',11),
('ph6','m23',54),
('ph6','m24',78),
('ph6','m25',69),
('ph6','m26',63),
('ph6','m27',58),
('ph6','m28',23),
('ph6','m29',24),
('ph6','m30',28),
('ph6','m31',21),
('ph6','m32',3),
('ph6','m33',23),
('ph6','m34',43),
('ph6','m35',0),
('ph6','m36',82),
('ph6','m37',8),
('ph6','m38',10),
('ph6','m39',31),
('ph6','m40',2),
('ph6','m41',45),
('ph6','m42',0),
('ph6','m43',0),
('ph6','m44',35),
('ph6','m45',0),
('ph6','m46',0),
('ph6','m47',12),
('ph6','m48',58),
('ph7','m1',246),
('ph7','m2',58),
('ph7','m3',73),
('ph7','m4',177),
('ph7','m5',98),
('ph7','m6',12),
('ph7','m7',45),
('ph7','m8',26),
('ph7','m9',1),
('ph7','m10',14),
('ph7','m11',70),
('ph7','m12',172),
('ph7','m13',0),
('ph7','m14',9),
('ph7','m15',22),
('ph7','m16',0),
('ph7','m17',23),
('ph7','m18',0),
('ph7','m19',0),
('ph7','m20',68),
('ph7','m21',1),
('ph7','m22',74),
('ph7','m23',64),
('ph7','m24',94),
('ph7','m25',40),
('ph7','m26',98),
('ph7','m27',89),
('ph7','m28',28),
('ph7','m29',9),
('ph7','m30',10),
('ph7','m31',1),
('ph7','m32',11),
('ph7','m33',11),
('ph7','m34',43),
('ph7','m35',0),
('ph7','m36',76),
('ph7','m37',0),
('ph7','m38',0),
('ph7','m39',8),
('ph7','m40',17),
('ph7','m41',37),
('ph7','m42',32),
('ph7','m43',21),
('ph7','m44',45),
('ph7','m45',21),
('ph7','m46',50),
('ph7','m47',9),
('ph7','m48',47),
('ph8','m1',234),
('ph8','m2',121),
('ph8','m3',60),
('ph8','m4',148),
('ph8','m5',13),
('ph8','m6',183),
('ph8','m7',0),
('ph8','m8',118),
('ph8','m9',6),
('ph8','m10',15),
('ph8','m11',18),
('ph8','m12',46),
('ph8','m13',15),
('ph8','m14',19),
('ph8','m15',29),
('ph8','m16',0),
('ph8','m17',55),
('ph8','m18',0),
('ph8','m19',50),
('ph8','m20',55),
('ph8','m21',7),
('ph8','m22',0),
('ph8','m23',72),
('ph8','m24',0),
('ph8','m25',7),
('ph8','m26',61),
('ph8','m27',0),
('ph8','m28',37),
('ph8','m29',1),
('ph8','m30',18),
('ph8','m31',9),
('ph8','m32',3),
('ph8','m33',0),
('ph8','m34',33),
('ph8','m35',41),
('ph8','m36',75),
('ph8','m37',2),
('ph8','m38',18),
('ph8','m39',42),
('ph8','m40',0),
('ph8','m41',3),
('ph8','m42',45),
('ph8','m43',1),
('ph8','m44',45),
('ph8','m45',56),
('ph8','m46',29),
('ph8','m47',0),
('ph8','m48',77),
('ph9','m1',0),
('ph9','m2',126),
('ph9','m3',39),
('ph9','m4',187),
('ph9','m5',106),
('ph9','m6',37),
('ph9','m7',165),
('ph9','m8',79),
('ph9','m9',10),
('ph9','m10',0),
('ph9','m11',0),
('ph9','m12',177),
('ph9','m13',30),
('ph9','m14',21),
('ph9','m15',17),
('ph9','m16',0),
('ph9','m17',12),
('ph9','m18',0),
('ph9','m19',85),
('ph9','m20',101),
('ph9','m21',31),
('ph9','m22',0),
('ph9','m23',100),
('ph9','m24',83),
('ph9','m25',94),
('ph9','m26',99),
('ph9','m27',12),
('ph9','m28',2),
('ph9','m29',0),
('ph9','m30',2),
('ph9','m31',13),
('ph9','m32',18),
('ph9','m33',8),
('ph9','m34',15),
('ph9','m35',37),
('ph9','m36',152),
('ph9','m37',1),
('ph9','m38',30),
('ph9','m39',0),
('ph9','m40',5),
('ph9','m41',2),
('ph9','m42',0),
('ph9','m43',3),
('ph9','m44',0),
('ph9','m45',56),
('ph9','m46',56),
('ph9','m47',8),
('ph9','m48',0),
('ph10','m1',0),
('ph10','m2',152),
('ph10','m3',45),
('ph10','m4',170),
('ph10','m5',63),
('ph10','m6',0),
('ph10','m7',32),
('ph10','m8',0),
('ph10','m9',6),
('ph10','m10',0),
('ph10','m11',118),
('ph10','m12',156),
('ph10','m13',21),
('ph10','m14',40),
('ph10','m15',36),
('ph10','m16',0),
('ph10','m17',9),
('ph10','m18',0),
('ph10','m19',37),
('ph10','m20',2),
('ph10','m21',11),
('ph10','m22',10),
('ph10','m23',0),
('ph10','m24',0),
('ph10','m25',32),
('ph10','m26',79),
('ph10','m27',26),
('ph10','m28',15),
('ph10','m29',0),
('ph10','m30',9),
('ph10','m31',15),
('ph10','m32',17),
('ph10','m33',7),
('ph10','m34',27),
('ph10','m35',63),
('ph10','m36',100),
('ph10','m37',0),
('ph10','m38',28),
('ph10','m39',13),
('ph10','m40',12),
('ph10','m41',17),
('ph10','m42',60),
('ph10','m43',13),
('ph10','m44',17),
('ph10','m45',5),
('ph10','m46',0),
('ph10','m47',8),
('ph10','m48',69);

insert into schedules (name,type,channel,recipients,cron,label,last_run) values
('Low-stock alert','low_stock','email','chethan@medivault.app, deeraj@medivault.app','0 9 * * *','Daily · 09:00',now() - interval '864 minutes'),
('Expiry watch (≤ 30 days)','expiry','sms','+91 98450 22222','0 8 * * 1','Weekly · Mon 08:00',now() - interval '4320 minutes'),
('End-of-day stock summary','daily_summary','email','sneha@medivault.app','30 21 * * *','Daily · 21:30',now() - interval '576 minutes'),
('Monthly usage & compliance report','monthly_report','email','samanvitha@medivault.app','0 7 1 * *','Monthly · 1st 07:00',now() - interval '21600 minutes');

insert into backups (at,type,status,size_kb,location,tables) values
(now() - interval '1296 minutes','auto','success',412,'supabase-storage://backups/daily',9),
(now() - interval '2736 minutes','auto','success',415,'supabase-storage://backups/daily',9),
(now() - interval '4176 minutes','auto','success',418,'supabase-storage://backups/daily',9),
(now() - interval '5616 minutes','auto','success',421,'supabase-storage://backups/daily',9),
(now() - interval '7056 minutes','auto','success',424,'supabase-storage://backups/daily',9),
(now() - interval '8496 minutes','auto','success',427,'supabase-storage://backups/daily',9),
(now() - interval '9936 minutes','auto','success',430,'supabase-storage://backups/daily',9);

-- ---------- demo login accounts (Supabase Auth) ----------
do $$
declare e text; uid uuid;
begin
  foreach e in array array['samanvitha@medivault.app', 'chethan@medivault.app', 'deeraj@medivault.app', 'eshan@medivault.app', 'deekshith@gmail.com'] loop
    select id into uid from auth.users where email = e;
    if uid is null then
      uid := gen_random_uuid();
      insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, email_change, email_change_token_new, recovery_token)
      values ('00000000-0000-0000-0000-000000000000', uid, 'authenticated', 'authenticated', e, extensions.crypt('MediVault@123', extensions.gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '');
      insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
      values (gen_random_uuid(), uid, uid::text, jsonb_build_object('sub', uid::text, 'email', e, 'email_verified', true), 'email', now(), now(), now());
    else
      update auth.users set encrypted_password = extensions.crypt('MediVault@123', extensions.gen_salt('bf')), email_confirmed_at = coalesce(email_confirmed_at, now()) where id = uid;
    end if;
  end loop;
end $$;

insert into profiles (id, name, email, phone, role, active, patient_code, age, gender, allergies) select id, 'Samanvitha', 'samanvitha@medivault.app', '+91 98450 11111', 'admin'::app_role, true, null, null, null, array[]::text[] from auth.users where email = 'samanvitha@medivault.app';
insert into profiles (id, name, email, phone, role, active, patient_code, age, gender, allergies) select id, 'Chethan G H', 'chethan@medivault.app', '+91 98450 22222', 'pharmacist'::app_role, true, null, null, null, array[]::text[] from auth.users where email = 'chethan@medivault.app';
insert into profiles (name, email, phone, role, active, patient_code, age, gender, allergies) values ('Sneha Iyer', 'sneha@medivault.app', '+91 98450 33333', 'pharmacist'::app_role, true, null, null, null, array[]::text[]);
insert into profiles (id, name, email, phone, role, active, patient_code, age, gender, allergies) select id, 'Deeraj', 'deeraj@medivault.app', '+91 98450 44444', 'manager'::app_role, true, null, null, null, array[]::text[] from auth.users where email = 'deeraj@medivault.app';
insert into profiles (id, name, email, phone, role, active, patient_code, age, gender, allergies) select id, 'Dr. Eshan', 'eshan@medivault.app', '+91 98450 55555', 'doctor'::app_role, true, null, null, null, array[]::text[] from auth.users where email = 'eshan@medivault.app';
insert into profiles (id, name, email, phone, role, active, patient_code, age, gender, allergies) select id, 'Deekshith', 'deekshith@gmail.com', '+91 99000 77777', 'patient'::app_role, true, 'PAT-1001', 21, 'M', array['Penicillin']::text[] from auth.users where email = 'deekshith@gmail.com';
insert into profiles (name, email, phone, role, active, patient_code, age, gender, allergies) values ('Priya Nair', 'priya.nair@gmail.com', '+91 99000 88888', 'patient'::app_role, true, 'PAT-1002', 29, 'F', array[]::text[]);
insert into profiles (name, email, phone, role, active, patient_code, age, gender, allergies) values ('S. Ramesh', 'ramesh.s@gmail.com', '+91 99000 99999', 'patient'::app_role, true, 'PAT-1003', 67, 'M', array['NSAID']::text[]);
insert into profiles (name, email, phone, role, active, patient_code, age, gender, allergies) values ('Fatima Begum', 'fatima.b@gmail.com', '+91 99000 11111', 'patient'::app_role, true, 'PAT-1004', 55, 'F', array[]::text[]);

insert into prescriptions (id,patient_id,patient,age,doctor,items,kind,status,at) values
('RX-7001',(select id from profiles where email = 'deekshith@gmail.com'),'Deekshith',21,(select id from profiles where email = 'eshan@medivault.app'),'[{"medicineId":"m4","qty":30},{"medicineId":"m5","qty":30}]'::jsonb,'digital','pending',now() - interval '72 minutes'),
('RX-7002',(select id from profiles where email = 'priya.nair@gmail.com'),'Priya Nair',29,(select id from profiles where email = 'eshan@medivault.app'),'[{"medicineId":"m3","qty":3},{"medicineId":"m8","qty":10}]'::jsonb,'digital','pending',now() - interval '115 minutes'),
('RX-7003',(select id from profiles where email = 'ramesh.s@gmail.com'),'S. Ramesh',67,(select id from profiles where email = 'eshan@medivault.app'),'[{"medicineId":"m15","qty":10},{"medicineId":"m7","qty":14}]'::jsonb,'digital','pending',now() - interval '173 minutes'),
('RX-7004',(select id from profiles where email = 'fatima.b@gmail.com'),'Fatima Begum',55,(select id from profiles where email = 'eshan@medivault.app'),'[{"medicineId":"m9","qty":2}]'::jsonb,'digital','pending',now() - interval '288 minutes');

insert into orders (id,patient_id,pharmacy_id,items,rx_ref,status,total,at,history) values
('ORD-1042',(select id from profiles where email = 'deekshith@gmail.com'),'ph1','[{"medicineId":"m1","qty":10},{"medicineId":"m8","qty":10}]'::jsonb,null,'collected',36,now() - interval '17280 minutes','[{"status":"placed","at":"2026-12-07T12:16:55.233Z"},{"status":"ready","at":"2026-12-07T13:28:55.233Z"},{"status":"collected","at":"2026-12-07T17:04:55.233Z"}]'::jsonb),
('ORD-1057',(select id from profiles where email = 'priya.nair@gmail.com'),'ph1','[{"medicineId":"m11","qty":4},{"medicineId":"m12","qty":10}]'::jsonb,null,'placed',103,now() - interval '43 minutes','[{"status":"placed","at":"2026-12-19T11:33:43.233Z"}]'::jsonb);

-- ---------- 6 months of sales history (for charts and monthly reports) ----------

-- 60 days of realistic sales history, generated in the database
insert into transactions (type, medicine_id, qty, value, ref, at)
select 'OUT', m.id, q, round((q * m.price)::numeric, 2), 'POS-' || (100000 + (random() * 899999)::int), now() - (d || ' days')::interval - ((random() * 720)::int || ' minutes')::interval
from generate_series(0, 59) d
cross join lateral (select id, price from medicines order by random() limit 18 + (random() * 6)::int) m
cross join lateral (select 1 + (random() * 4)::int as q) qq;

select 'MediVault is ready ✅' as status, (select count(*) from medicines) as products, (select count(*) from profiles) as people, (select count(*) from transactions) as sales_history;
