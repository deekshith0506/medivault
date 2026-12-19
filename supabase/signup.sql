-- MediVault · self-registration. Paste into Supabase → SQL Editor → Run (safe to run again).
--  • Patients: account is active immediately and gets the next PAT-xxxx id.
--  • Doctors / pharmacists: account is created LOCKED (active = false, verification = 'pending') with their
--    registration credentials. my_role() ignores inactive accounts, so they have no access until an admin
--    verifies the registration number and approves them. Admin can never be self-assigned.
alter table profiles add column if not exists verification text not null default 'approved';
alter table profiles add column if not exists credentials jsonb;
alter table profiles add column if not exists review_note text;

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
select 'Self-registration is enabled ✅' as status;
