-- Congés, desiderata, campagnes et vacances scolaires.
-- Un utilisateur n'encode (ou ne retire) ses congés et desiderata que pendant une campagne
-- ouverte qui couvre les dates ; il ne lit jamais les desiderata des autres, ni leurs
-- demandes de congé autres que validées. Les décisions passent par les admins.

-- ─────────────────────────────────────────────────────────────── Tables

create table public.campaigns (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('conges', 'desiderata')),
  first_month date not null check (first_month = date_trunc('month', first_month)::date),
  last_month date not null check (last_month = date_trunc('month', last_month)::date),
  deadline date,
  status text not null default 'ouverte' check (status in ('ouverte', 'verrouillee')),
  created_at timestamptz not null default now(),
  check (last_month >= first_month)
);

create table public.leave_requests (
  id uuid primary key default gen_random_uuid(),
  doctor_id uuid not null references public.doctors,
  campaign_id uuid references public.campaigns,
  start_date date not null,
  end_date date not null check (end_date >= start_date),
  status text not null default 'en_attente'
    check (status in ('en_attente', 'valide', 'refuse', 'annule')),
  admin_comment text,
  decided_by uuid references public.doctors,
  decided_at timestamptz,
  created_at timestamptz not null default now()
);

create index leave_requests_doctor_idx on public.leave_requests (doctor_id, start_date);
create index leave_requests_campaign_idx on public.leave_requests (campaign_id);

create table public.desiderata (
  id uuid primary key default gen_random_uuid(),
  doctor_id uuid not null references public.doctors,
  campaign_id uuid not null references public.campaigns,
  date date not null,
  part text not null check (part in ('jour', 'nuit')),
  unique (doctor_id, date, part)
);

create index desiderata_campaign_idx on public.desiderata (campaign_id);

create table public.school_holidays (
  id uuid primary key default gen_random_uuid(),
  label text not null,
  start_date date not null,
  end_date date not null check (end_date >= start_date)
);

create trigger campaigns_audit after insert or update or delete on public.campaigns
  for each row execute function public.audit_row();
create trigger leave_requests_audit after insert or update or delete on public.leave_requests
  for each row execute function public.audit_row();
create trigger desiderata_audit after insert or update or delete on public.desiderata
  for each row execute function public.audit_row();
create trigger school_holidays_audit after insert or update or delete on public.school_holidays
  for each row execute function public.audit_row();

-- ─────────────────────────────────────────────────────────────── Couverture par campagne

-- Chaque mois de p_start à p_end est-il couvert par une campagne ouverte du type donné ?
-- (Une ou plusieurs campagnes peuvent couvrir la période.)
create function public.open_campaign_covers(p_kind text, p_start date, p_end date) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_start is not null and p_end is not null and p_end >= p_start
    and not exists (
      select 1
      from generate_series(
        date_trunc('month', p_start), date_trunc('month', p_end), interval '1 month'
      ) as m
      where not exists (
        select 1 from public.campaigns c
        where c.kind = p_kind and c.status = 'ouverte'
          and m::date between c.first_month and c.last_month
      )
    )
$$;

-- La campagne de desiderata donnée est-elle ouverte et couvre-t-elle la date ?
create function public.desiderata_campaign_open(p_campaign_id uuid, p_date date) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.campaigns
    where id = p_campaign_id and kind = 'desiderata' and status = 'ouverte'
      and date_trunc('month', p_date)::date between first_month and last_month
  )
$$;

-- ─────────────────────────────────────────────────────────────── Notifications

-- Médecins actifs avec login (non partis, non extérieurs).
create function public.active_doctor_ids() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(id), '{}') from public.doctors
  where not is_external and user_id is not null
    and (end_date is null or end_date >= public.today_local())
$$;

-- Décision sur un congé : horodatage et auteur posés par la base.
create function public.leave_request_decided() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status in ('valide', 'refuse')
    and (tg_op = 'INSERT' or old.status is distinct from new.status) then
    new.decided_at := now();
    new.decided_by := public.current_doctor_id();
  end if;
  return new;
end
$$;

create trigger leave_requests_decided before insert or update of status on public.leave_requests
  for each row execute function public.leave_request_decided();

create function public.leave_request_notify() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status in ('valide', 'refuse')
    and (tg_op = 'INSERT' or old.status is distinct from new.status) then
    perform public.notify(
      array[new.doctor_id],
      case when new.status = 'valide' then 'conge_valide' else 'conge_refuse' end,
      'Votre congé du ' || to_char(new.start_date, 'DD/MM/YYYY')
        || ' au ' || to_char(new.end_date, 'DD/MM/YYYY')
        || case when new.status = 'valide' then ' a été validé' else ' a été refusé' end
        || coalesce(' : ' || nullif(new.admin_comment, ''), ''),
      '/mes-conges'
    );
  end if;
  return null;
end
$$;

create trigger leave_requests_notify after insert or update of status on public.leave_requests
  for each row execute function public.leave_request_notify();

create function public.campaign_opened_notify() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.notify(
    public.active_doctor_ids(),
    'campagne_ouverte',
    case when new.kind = 'conges' then 'Campagne de congés ouverte' else 'Campagne de desiderata ouverte' end
      || ' : ' || to_char(new.first_month, 'MM/YYYY')
      || case when new.last_month > new.first_month
           then ' à ' || to_char(new.last_month, 'MM/YYYY') else '' end
      || coalesce(', jusqu’au ' || to_char(new.deadline, 'DD/MM/YYYY'), ''),
    '/mes-conges'
  );
  return null;
end
$$;

create trigger campaigns_opened_notify after insert on public.campaigns
  for each row when (new.status = 'ouverte')
  execute function public.campaign_opened_notify();

-- Publication d'un mois (création directe en « publie » ou passage depuis « preparation » ;
-- une réouverture après clôture n'est pas une nouvelle publication).
create function public.month_published_notify() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.notify(
    public.active_doctor_ids(),
    'mois_publie',
    'Le planning de ' || lpad(new.month::text, 2, '0') || '/' || new.year || ' est publié',
    '/planning'
  );
  return null;
end
$$;

create trigger months_published_insert_notify after insert on public.months
  for each row when (new.status = 'publie')
  execute function public.month_published_notify();
create trigger months_published_update_notify after update of status on public.months
  for each row when (old.status = 'preparation' and new.status = 'publie')
  execute function public.month_published_notify();

-- ─────────────────────────────────────────────────────────────── Droits

revoke execute on function
  public.open_campaign_covers(text, date, date), public.desiderata_campaign_open(uuid, date),
  public.active_doctor_ids(), public.leave_request_decided(), public.leave_request_notify(),
  public.campaign_opened_notify(), public.month_published_notify()
  from public, anon, authenticated;
-- Appelées par les politiques RLS (évaluées avec les droits de l'appelant).
grant execute on function
  public.open_campaign_covers(text, date, date), public.desiderata_campaign_open(uuid, date)
  to authenticated;

-- Pas de DELETE sur campaigns : une campagne se verrouille. Les seules suppressions
-- physiques sont les retraits par leur auteur pendant une campagne ouverte (journalisés).
revoke all on public.campaigns, public.leave_requests, public.desiderata, public.school_holidays
  from anon, authenticated;
grant select, insert, update on public.campaigns to authenticated;
grant select, insert, update, delete on public.leave_requests, public.desiderata,
  public.school_holidays to authenticated;
grant all on public.campaigns, public.leave_requests, public.desiderata, public.school_holidays
  to service_role;

-- ─────────────────────────────────────────────────────────────── RLS

alter table public.campaigns enable row level security;
alter table public.leave_requests enable row level security;
alter table public.desiderata enable row level security;
alter table public.school_holidays enable row level security;

create policy campaigns_read on public.campaigns for select to authenticated using (true);
create policy campaigns_admin_insert on public.campaigns for insert to authenticated
  with check ((select public.is_admin()));
create policy campaigns_admin_update on public.campaigns for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

create policy school_holidays_read on public.school_holidays for select to authenticated
  using (true);
create policy school_holidays_admin_insert on public.school_holidays for insert to authenticated
  with check ((select public.is_admin()));
create policy school_holidays_admin_update on public.school_holidays for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
create policy school_holidays_admin_delete on public.school_holidays for delete to authenticated
  using ((select public.is_admin()));

-- Congés : les siens (tous statuts) et ceux des autres une fois validés.
create policy leave_requests_read on public.leave_requests for select to authenticated using (
  (select public.is_admin())
  or doctor_id = (select public.current_doctor_id())
  or status = 'valide'
);
create policy leave_requests_admin_insert on public.leave_requests for insert to authenticated
  with check ((select public.is_admin()));
create policy leave_requests_own_insert on public.leave_requests for insert to authenticated
  with check (
    doctor_id = (select public.current_doctor_id())
    and status = 'en_attente'
    and admin_comment is null and decided_by is null and decided_at is null
    and (campaign_id is null or exists (
      select 1 from public.campaigns c where c.id = leave_requests.campaign_id and c.kind = 'conges'
    ))
    and public.open_campaign_covers('conges', start_date, end_date)
  );
-- Seuls les admins modifient une demande (statut, commentaire) ; un utilisateur retire la
-- sienne tant qu'elle est en attente et que la campagne est ouverte.
create policy leave_requests_admin_update on public.leave_requests for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
create policy leave_requests_own_delete on public.leave_requests for delete to authenticated
  using (
    doctor_id = (select public.current_doctor_id())
    and status = 'en_attente'
    and public.open_campaign_covers('conges', start_date, end_date)
  );

-- Desiderata : jamais ceux des autres ; écriture pendant la campagne qui couvre la date.
create policy desiderata_read on public.desiderata for select to authenticated using (
  (select public.is_admin()) or doctor_id = (select public.current_doctor_id())
);
create policy desiderata_admin_insert on public.desiderata for insert to authenticated
  with check ((select public.is_admin()));
create policy desiderata_admin_update on public.desiderata for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
create policy desiderata_own_insert on public.desiderata for insert to authenticated
  with check (
    doctor_id = (select public.current_doctor_id())
    and public.desiderata_campaign_open(campaign_id, date)
  );
create policy desiderata_own_update on public.desiderata for update to authenticated
  using (
    doctor_id = (select public.current_doctor_id())
    and public.desiderata_campaign_open(campaign_id, date)
  )
  with check (
    doctor_id = (select public.current_doctor_id())
    and public.desiderata_campaign_open(campaign_id, date)
  );
create policy desiderata_own_delete on public.desiderata for delete to authenticated
  using (
    doctor_id = (select public.current_doctor_id())
    and public.desiderata_campaign_open(campaign_id, date)
  );
