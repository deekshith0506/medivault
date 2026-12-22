-- MediVault · rename the demo administrator Samanvitha → Hanuman (login email hanuman@medivault.app).
-- Paste into Supabase → SQL Editor → Run. Safe to run more than once. The password stays MediVault@123.
update auth.users set email = 'hanuman@medivault.app', updated_at = now()
 where email = 'samanvitha@medivault.app'
   and not exists (select 1 from auth.users where email = 'hanuman@medivault.app');
update auth.identities set identity_data = jsonb_set(identity_data, '{email}', '"hanuman@medivault.app"'), updated_at = now()
 where provider = 'email' and identity_data->>'email' = 'samanvitha@medivault.app'
   and user_id in (select id from auth.users where email = 'hanuman@medivault.app');
update public.profiles set name = 'Hanuman', email = 'hanuman@medivault.app'
 where email = 'samanvitha@medivault.app' or (role = 'admin' and name = 'Samanvitha');
update public.audit_log set user_name = 'Hanuman' where user_name = 'Samanvitha';
update public.schedules set recipients = replace(recipients, 'samanvitha@medivault.app', 'hanuman@medivault.app');
select name, email, role from public.profiles where role = 'admin';
