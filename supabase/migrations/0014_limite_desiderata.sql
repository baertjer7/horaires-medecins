-- Desiderata : 10 par mois au maximum ; fiche : nombre de gardes prévu par mois (v1.7).
-- · Un jour compte pour 1, une nuit pour 1. Rien de déjà enregistré n'est supprimé, même au-delà de 10.
-- · doctors.monthly_shifts : base du total annuel de jours de congé affiché (14 gardes = temps plein = 42 jours).
-- Peut être rejouée sans dommage.

alter table public.doctors add column if not exists monthly_shifts numeric(4, 1);
alter table public.doctors drop constraint if exists doctors_monthly_shifts_check;
alter table public.doctors add constraint doctors_monthly_shifts_check
  check (monthly_shifts is null or (monthly_shifts > 0 and monthly_shifts <= 31));

create or replace function public.desiderata_limit() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not exists (
    select 1 from public.doctors
    where id = new.doctor_id and role = 'utilisateur' and not is_external and not is_occasional
  ) then
    return new;
  end if;
  -- Deux ajouts simultanés du même médecin passent l'un après l'autre.
  perform pg_advisory_xact_lock(hashtextextended('desiderata:' || new.doctor_id::text, 0));
  if (
    select count(*) from public.desiderata
    where doctor_id = new.doctor_id
      and date >= date_trunc('month', new.date)::date
      and date < (date_trunc('month', new.date) + interval '1 month')::date
  ) >= 10 then
    raise exception 'Maximum 10 desiderata par mois';
  end if;
  return new;
end
$$;

revoke all on function public.desiderata_limit() from public, anon, authenticated;

drop trigger if exists desiderata_limit on public.desiderata;
create trigger desiderata_limit before insert on public.desiderata
  for each row execute function public.desiderata_limit();
