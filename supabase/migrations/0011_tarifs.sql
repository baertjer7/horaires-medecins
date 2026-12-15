-- Tarifs horaires des médecins (v1.4) : export PDF « heures × tarif ».
-- · Nouvelle table public.doctor_rates : un tarif horaire par médecin avec historique. Le tarif d'un shift est
--   celui dont valid_from est le plus récent et au plus égal à la date du shift. Médecins extérieurs compris.
-- · Réservée aux administrateurs, même techniquement : RLS is_admin() pour select, insert, update et delete.
--   Un médecin ordinaire ne voit rien, pas même son propre tarif. Table séparée de public.doctors (lisible par tous).
-- · Supprimer un médecin sans historique (delete_doctor, 0007) emporte ses tarifs (on delete cascade).
-- · Les modifications entrent dans le journal (audit_row).
-- Peut être rejouée sans dommage.

create table if not exists public.doctor_rates (
  id uuid primary key default gen_random_uuid(),
  doctor_id uuid not null references public.doctors (id) on delete cascade,
  rate numeric(8, 2) not null check (rate > 0),
  valid_from date not null,
  created_at timestamptz not null default now(),
  created_by uuid references public.doctors (id) on delete set null default public.current_doctor_id(),
  unique (doctor_id, valid_from)
);

drop trigger if exists doctor_rates_audit on public.doctor_rates;
create trigger doctor_rates_audit after insert or update or delete on public.doctor_rates
  for each row execute function public.audit_row();

revoke all on public.doctor_rates from anon, authenticated;
grant select, insert, update, delete on public.doctor_rates to authenticated;
grant all on public.doctor_rates to service_role;

alter table public.doctor_rates enable row level security;

drop policy if exists doctor_rates_admin_select on public.doctor_rates;
create policy doctor_rates_admin_select on public.doctor_rates for select to authenticated
  using ((select public.is_admin()));
drop policy if exists doctor_rates_admin_insert on public.doctor_rates;
create policy doctor_rates_admin_insert on public.doctor_rates for insert to authenticated
  with check ((select public.is_admin()));
drop policy if exists doctor_rates_admin_update on public.doctor_rates;
create policy doctor_rates_admin_update on public.doctor_rates for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
drop policy if exists doctor_rates_admin_delete on public.doctor_rates;
create policy doctor_rates_admin_delete on public.doctor_rates for delete to authenticated
  using ((select public.is_admin()));
