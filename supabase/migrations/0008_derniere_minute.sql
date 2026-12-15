-- Congés et desiderata de dernière minute (v1.2).
-- Hors campagne, un médecin peut encore demander un congé ou marquer un desiderata pour une date
-- à venir ; la ligne est alors marquée « dernière minute ». Le drapeau est posé par la base
-- (jamais par le client). Migration exécutée une seule fois, sûre sur la base de production :
-- colonnes en « add column if not exists », fonctions en « create or replace », déclencheurs et
-- politiques supprimés puis recréés : elle peut être rejouée sans dommage.

alter table public.leave_requests add column if not exists last_minute boolean not null default false;
alter table public.desiderata add column if not exists last_minute boolean not null default false;
alter table public.desiderata alter column campaign_id drop not null;

-- ─────────────────────────────────────────────────────────────── Drapeau posé par la base

create or replace function public.leave_request_set_last_minute() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    new.last_minute := not public.open_campaign_covers('conges', new.start_date, new.end_date);
  end if;
  return new;
end
$$;

drop trigger if exists leave_requests_last_minute on public.leave_requests;
create trigger leave_requests_last_minute before insert on public.leave_requests
  for each row execute function public.leave_request_set_last_minute();

create or replace function public.desideratum_set_last_minute() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    new.last_minute := new.campaign_id is null;
  end if;
  return new;
end
$$;

drop trigger if exists desiderata_last_minute on public.desiderata;
create trigger desiderata_last_minute before insert on public.desiderata
  for each row execute function public.desideratum_set_last_minute();

-- Le drapeau ne se modifie pas après coup (un médecin ne peut pas se l'attribuer par UPDATE).
create or replace function public.keep_last_minute() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and not public.is_admin() then
    new.last_minute := old.last_minute;
  end if;
  return new;
end
$$;

drop trigger if exists leave_requests_keep_last_minute on public.leave_requests;
create trigger leave_requests_keep_last_minute before update on public.leave_requests
  for each row execute function public.keep_last_minute();
drop trigger if exists desiderata_keep_last_minute on public.desiderata;
create trigger desiderata_keep_last_minute before update on public.desiderata
  for each row execute function public.keep_last_minute();

-- ─────────────────────────────────────────────────────────────── Congés : insertion

drop policy if exists leave_requests_own_insert on public.leave_requests;
create policy leave_requests_own_insert on public.leave_requests for insert to authenticated
  with check (
    doctor_id = (select public.current_doctor_id())
    and status = 'en_attente'
    and admin_comment is null and decided_by is null and decided_at is null
    and (
      (
        (campaign_id is null or exists (
          select 1 from public.campaigns c
          where c.id = leave_requests.campaign_id and c.kind = 'conges'
        ))
        and public.open_campaign_covers('conges', start_date, end_date)
      )
      or (campaign_id is null and start_date >= public.today_local())
    )
  );

-- ─────────────────────────────────────────────────────────────── Congés : retrait

-- Même message d'erreur qu'en 0006 (traduit côté client).
create or replace function public.withdraw_leave_request(p_request_id uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  update public.leave_requests set status = 'annule'
  where id = p_request_id
    and doctor_id = public.current_doctor_id()
    and status = 'en_attente'
    and (
      public.open_campaign_covers('conges', start_date, end_date)
      or (last_minute and start_date >= public.today_local())
    );
  if not found then
    raise exception 'Cette demande ne peut pas être retirée (elle n’est plus en attente ou la campagne est fermée)';
  end if;
end
$$;

-- ─────────────────────────────────────────────────────────────── Desiderata

drop policy if exists desiderata_own_insert on public.desiderata;
create policy desiderata_own_insert on public.desiderata for insert to authenticated
  with check (
    doctor_id = (select public.current_doctor_id())
    and (
      public.desiderata_campaign_open(campaign_id, date)
      or (campaign_id is null and date >= public.today_local())
    )
  );

drop policy if exists desiderata_own_delete on public.desiderata;
create policy desiderata_own_delete on public.desiderata for delete to authenticated
  using (
    doctor_id = (select public.current_doctor_id())
    and (
      public.desiderata_campaign_open(campaign_id, date)
      or (campaign_id is null and last_minute and date >= public.today_local())
    )
  );
