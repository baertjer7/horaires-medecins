-- Congés et desiderata à l'avance, pour tous les mois (v1.6).
-- · Sans campagne, une demande pour un mois à venir est normale : elle n'est plus « dernière minute ».
-- · Une campagne fixe la date limite de ses mois. À son ouverture, les desiderata et les congés en attente déjà
--   posés pour ces mois y sont rattachés (ils comptent comme réponse) : rien n'est jamais supprimé.
-- · Un congé demandé n'est ni validé ni refusé avant la fin de sa campagne (date limite passée ou verrouillage).
-- · « Dernière minute » : date limite passée, campagne verrouillée, ou mois en cours sans campagne.
-- · Une campagne ne peut plus commencer dans un mois passé, ni être rouverte une fois ses mois passés.
-- Peut être rejouée sans dommage.

-- ─────────────────────────────────────────────────────────────── Règle « dernière minute »

-- Une campagne est « en cours » si elle est ouverte et que sa date limite n'est pas passée (jour compris).
-- Mois de la période : en campagne en cours (active), ou couverts seulement par des campagnes finies (ended).
create or replace function public.campaign_months(p_kind text, p_start date, p_end date)
returns table (month date, active boolean, ended boolean)
language sql stable security definer set search_path = '' as $$
  select x.month, x.active, x.known and not x.active
  from (
    select m::date as month,
      coalesce(bool_or(c.status = 'ouverte' and (c.deadline is null or c.deadline >= public.today_local())), false) as active,
      count(c.id) > 0 as known
    from generate_series(date_trunc('month', p_start), date_trunc('month', p_end), interval '1 month') as m
    left join public.campaigns c on c.kind = p_kind and m::date between c.first_month and c.last_month
    group by m
  ) x
$$;

-- Un seul mois en retard suffit : campagne finie, ou mois en cours sans campagne.
create or replace function public.is_last_minute(p_kind text, p_start date, p_end date) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(bool_or(ended or (not active and month <= date_trunc('month', public.today_local())::date)), false)
  from public.campaign_months(p_kind, p_start, p_end)
$$;

create or replace function public.leave_request_set_last_minute() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- Un congé encodé déjà validé par un admin garde sa valeur (faux par défaut).
  if new.status = 'en_attente' or not public.is_admin() then
    new.last_minute := public.is_last_minute('conges', new.start_date, new.end_date);
  end if;
  return new;
end
$$;

create or replace function public.desideratum_set_last_minute() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() or new.doctor_id = public.current_doctor_id() then
    new.last_minute := public.is_last_minute('desiderata', new.date, new.date);
  end if;
  return new;
end
$$;

-- ─────────────────────────────────────────────────────────────── Retrait d'un congé demandé à l'avance

create or replace function public.withdraw_leave_request(p_request_id uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  update public.leave_requests set status = 'annule'
  where id = p_request_id
    and doctor_id = public.current_doctor_id()
    and status = 'en_attente'
    and (
      public.open_campaign_covers('conges', start_date, end_date)
      or (
        start_date >= public.today_local()
        and (last_minute or not exists (
          select 1 from public.campaign_months('conges', start_date, end_date) where ended
        ))
      )
    );
  if not found then
    raise exception 'Cette demande ne peut pas être retirée (elle n’est plus en attente ou la campagne est fermée)';
  end if;
end
$$;

-- ─────────────────────────────────────────────────────────────── Pas de décision avant la fin de la campagne

-- Décision possible : aucun mois en campagne en cours, et au moins un mois dont la campagne est finie (ou le mois en
-- cours). Un congé demandé à l'avance attend donc sa campagne. L'encodage direct par un admin n'est pas concerné.
create or replace function public.leave_decision_allowed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and old.status = 'en_attente' and new.status in ('valide', 'refuse')
    and (
      exists (select 1 from public.campaign_months('conges', new.start_date, new.end_date) where active)
      or not public.is_last_minute('conges', new.start_date, new.end_date)
    ) then
    raise exception 'Un congé ne se décide pas avant la fin de sa campagne';
  end if;
  return new;
end
$$;

drop trigger if exists leave_requests_decision_allowed on public.leave_requests;
create trigger leave_requests_decision_allowed before update of status on public.leave_requests
  for each row execute function public.leave_decision_allowed();

-- ─────────────────────────────────────────────────────────────── Pas de campagne dans le passé

create or replace function public.campaign_not_past() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_month date := date_trunc('month', public.today_local())::date;
begin
  if auth.uid() is null then
    return new;
  end if;
  if tg_op = 'INSERT' then
    if new.first_month < v_month then
      raise exception 'Une campagne ne peut pas commencer dans un mois passé';
    end if;
  else
    if new.first_month is distinct from old.first_month and new.first_month < v_month then
      raise exception 'Une campagne ne peut pas commencer dans un mois passé';
    end if;
    if new.status = 'ouverte' and old.status <> 'ouverte' and new.last_month < v_month then
      raise exception 'Les mois de cette campagne sont passés';
    end if;
  end if;
  return new;
end
$$;

drop trigger if exists campaigns_not_past on public.campaigns;
create trigger campaigns_not_past before insert or update on public.campaigns
  for each row execute function public.campaign_not_past();

-- ─────────────────────────────────────────────────────────────── Rattachement à l'ouverture

create or replace function public.attach_to_campaign(p_campaign_id uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  k public.campaigns;
begin
  select * into k from public.campaigns where id = p_campaign_id and status = 'ouverte';
  if not found then
    return;
  end if;
  if k.kind = 'desiderata' then
    update public.desiderata
    set campaign_id = k.id, last_minute = last_minute and public.is_last_minute('desiderata', date, date)
    where campaign_id is null
      and date >= k.first_month and date < (k.last_month + interval '1 month')::date;
  else
    update public.leave_requests
    set campaign_id = k.id, last_minute = last_minute and public.is_last_minute('conges', start_date, end_date)
    where campaign_id is null and status = 'en_attente'
      and start_date >= k.first_month and end_date < (k.last_month + interval '1 month')::date;
  end if;
end
$$;

create or replace function public.campaign_attach() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.attach_to_campaign(new.id);
  return null;
end
$$;

drop trigger if exists campaigns_attach on public.campaigns;
create trigger campaigns_attach after insert or update of status on public.campaigns
  for each row when (new.status = 'ouverte') execute function public.campaign_attach();

revoke all on function
  public.campaign_months(text, date, date), public.is_last_minute(text, date, date),
  public.leave_decision_allowed(), public.attach_to_campaign(uuid),
  public.campaign_attach(), public.campaign_not_past()
  from public, anon, authenticated;

-- ─────────────────────────────────────────────────────────────── Données déjà enregistrées

-- Campagnes déjà ouvertes : même rattachement. Puis l'étiquette tombe là où la nouvelle règle ne la met plus.
select public.attach_to_campaign(id) from public.campaigns where status = 'ouverte';

update public.desiderata set last_minute = false
where last_minute and campaign_id is null and date >= public.today_local()
  and not public.is_last_minute('desiderata', date, date);

update public.leave_requests set last_minute = false
where last_minute and campaign_id is null and status = 'en_attente' and start_date >= public.today_local()
  and not public.is_last_minute('conges', start_date, end_date);
