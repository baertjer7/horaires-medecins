-- Échanges de postes et notifications.
-- Toute écriture passe par les fonctions security definer ci-dessous : elles verrouillent
-- les postes concernés (ordre des verrous : assignments, puis exchange_requests, puis
-- exchange_offers — le même que celui du trigger de caducité) et vérifient que le
-- titulaire n'a pas changé. L'app ne refuse jamais un échange pour conflit d'horaire.

-- ─────────────────────────────────────────────────────────────── Tables

create table public.exchange_requests (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('echange', 'cession')),
  mode text not null check (mode in ('cible', 'cantonade')),
  requester_id uuid not null references public.doctors,
  assignment_id uuid not null references public.assignments,
  target_doctor_id uuid references public.doctors,
  target_assignment_id uuid references public.assignments,
  status text not null default 'ouverte'
    check (status in ('ouverte', 'conclue', 'refusee', 'retiree', 'caduque', 'annulee')),
  created_at timestamptz not null default now(),
  concluded_at timestamptz,
  -- Posés à la conclusion : qui a repris le poste, et le poste donné en retour (échange).
  -- Servent aussi à admin_cancel_exchange pour rétablir les titulaires d'avant.
  taker_id uuid references public.doctors,
  taken_assignment_id uuid references public.assignments,
  check (mode = 'cantonade' or target_doctor_id is not null),
  check (mode = 'cible' or (target_doctor_id is null and target_assignment_id is null)),
  check (kind = 'cession' or mode = 'cantonade' or target_assignment_id is not null),
  check (kind = 'echange' or target_assignment_id is null)
);

create index exchange_requests_assignment_idx on public.exchange_requests (assignment_id);
create index exchange_requests_target_assignment_idx on public.exchange_requests (target_assignment_id);
create index exchange_requests_taken_assignment_idx on public.exchange_requests (taken_assignment_id);

create table public.exchange_offers (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.exchange_requests,
  offerer_id uuid not null references public.doctors,
  offered_assignment_id uuid not null references public.assignments,
  status text not null default 'proposee'
    check (status in ('proposee', 'retenue', 'ecartee', 'retiree')),
  created_at timestamptz not null default now()
);

create index exchange_offers_request_idx on public.exchange_offers (request_id);
create index exchange_offers_assignment_idx on public.exchange_offers (offered_assignment_id);
-- Un même poste n'est proposé qu'une fois à la fois pour une demande.
create unique index exchange_offers_unique_open on public.exchange_offers (request_id, offered_assignment_id)
  where status = 'proposee';

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  doctor_id uuid not null references public.doctors,
  kind text not null,
  message text not null,
  link text,
  created_at timestamptz not null default now(),
  read_at timestamptz
);

create index notifications_doctor_idx on public.notifications (doctor_id, created_at);

-- ─────────────────────────────────────────────────────────────── Caducité

-- Un poste change de titulaire (admin, autre échange, service) : les demandes encore
-- ouvertes qui comptaient sur l'ancien titulaire deviennent caduques, les offres de ce
-- poste sont écartées. Les RPC passent leur propre demande en « conclue » / « annulee »
-- AVANT de modifier les postes : ce trigger ne la touche donc pas.
create function public.exchange_assignment_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.exchange_requests set status = 'caduque'
  where status = 'ouverte'
    and (
      (assignment_id = new.id and requester_id is distinct from new.doctor_id)
      or (target_assignment_id = new.id and target_doctor_id is distinct from new.doctor_id)
    );
  update public.exchange_offers set status = 'ecartee'
  where status = 'proposee'
    and offered_assignment_id = new.id
    and offerer_id is distinct from new.doctor_id;
  return null;
end
$$;

create trigger assignments_exchange_caducity after update of doctor_id on public.assignments
  for each row when (old.doctor_id is distinct from new.doctor_id)
  execute function public.exchange_assignment_changed();

-- Une demande qui se ferme (quelle qu'en soit la raison) écarte ses offres en attente.
create function public.exchange_request_closed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.exchange_offers set status = 'ecartee'
  where request_id = new.id and status = 'proposee';
  return null;
end
$$;

create trigger exchange_requests_closed after update of status on public.exchange_requests
  for each row when (old.status = 'ouverte' and new.status <> 'ouverte')
  execute function public.exchange_request_closed();

-- ─────────────────────────────────────────────────────────────── Fonctions internes

-- « J1 du 16/01/2027 »
create function public.exchange_post_label(p_assignment_id uuid) returns text
language sql stable security definer set search_path = '' as $$
  select post || ' du ' || to_char(date, 'DD/MM/YYYY') from public.assignments where id = p_assignment_id
$$;

create function public.exchange_doctor_name(p_doctor_id uuid) returns text
language sql stable security definer set search_path = '' as $$
  select display_name from public.doctors where id = p_doctor_id
$$;

-- Notification interne (aussi utilisée par les congés, campagnes et publications).
create function public.notify(p_doctor_ids uuid[], p_kind text, p_message text, p_link text)
returns void
language sql volatile security definer set search_path = '' as $$
  insert into public.notifications (doctor_id, kind, message, link)
  select distinct d, p_kind, p_message, p_link from unnest(p_doctor_ids) as d where d is not null
$$;

create function public.exchange_notify(p_doctor_ids uuid[], p_kind text, p_message text) returns void
language sql volatile security definer set search_path = '' as $$
  select public.notify(p_doctor_ids, p_kind, p_message, '/echanges')
$$;

-- Verrouille les postes donnés, toujours dans le même ordre (évite les interblocages).
create function public.exchange_lock(p_assignment_ids uuid[]) returns void
language sql volatile security definer set search_path = '' as $$
  select null::void from (
    select id from public.assignments where id = any(p_assignment_ids) order by id for update
  ) as locked
$$;

-- Le poste doit être d'un mois publié et ne pas être passé.
create function public.exchange_assert_open_post(p_date date) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_date < public.today_local() then
    raise exception 'Ce poste est déjà passé';
  end if;
  if not exists (
    select 1 from public.months
    where year = extract(year from p_date)::int and month = extract(month from p_date)::int
      and status = 'publie'
  ) then
    raise exception 'Le mois de ce poste n’est pas publié';
  end if;
end
$$;

create function public.exchange_raise_if_closed(p_status text) returns void
language plpgsql immutable set search_path = '' as $$
begin
  if p_status = 'caduque' then
    raise exception 'caduque';
  elsif p_status = 'conclue' then
    raise exception 'deja_reprise';
  elsif p_status <> 'ouverte' then
    raise exception 'Cette demande n’est plus ouverte';
  end if;
end
$$;

-- Lecture non verrouillée (contrôle d'accès sur des champs immuables).
create function public.exchange_get(p_request_id uuid) returns public.exchange_requests
language plpgsql stable security definer set search_path = '' as $$
declare
  r public.exchange_requests;
begin
  select * into r from public.exchange_requests where id = p_request_id;
  if not found then
    raise exception 'Demande inconnue';
  end if;
  return r;
end
$$;

-- Verrouille les postes de la demande (et p_extra), puis la demande ; vérifie qu'elle est
-- ouverte, que les titulaires n'ont pas changé, que les postes sont publiés et à venir.
create function public.exchange_load_open(p_request_id uuid, p_extra uuid default null)
returns public.exchange_requests
language plpgsql volatile security definer set search_path = '' as $$
declare
  r public.exchange_requests := public.exchange_get(p_request_id);
  v_holder uuid;
  v_date date;
begin
  perform public.exchange_lock(array[r.assignment_id, r.target_assignment_id, p_extra]);
  select * into r from public.exchange_requests where id = p_request_id for update;
  perform public.exchange_raise_if_closed(r.status);

  -- Le trigger de caducité a normalement déjà fermé la demande ; contrôle de défense.
  select doctor_id, date into v_holder, v_date from public.assignments where id = r.assignment_id;
  if v_holder is distinct from r.requester_id then
    raise exception 'caduque';
  end if;
  perform public.exchange_assert_open_post(v_date);
  if r.target_assignment_id is not null then
    select doctor_id, date into v_holder, v_date
    from public.assignments where id = r.target_assignment_id;
    if v_holder is distinct from r.target_doctor_id then
      raise exception 'caduque';
    end if;
    perform public.exchange_assert_open_post(v_date);
  end if;
  return r;
end
$$;

-- Applique une demande verrouillée : statut d'abord (le trigger de caducité l'ignore
-- alors), puis les postes, puis les notifications (deux médecins + admins actifs).
create function public.exchange_conclude(r public.exchange_requests, p_taker uuid, p_taken uuid)
returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_message text;
begin
  if exists (select 1 from public.doctors where id = p_taker and (is_external or user_id is null)) then
    raise exception 'Les médecins extérieurs ne participent pas aux échanges';
  end if;

  update public.exchange_requests
  set status = 'conclue', concluded_at = now(), taker_id = p_taker, taken_assignment_id = p_taken
  where id = r.id;
  update public.assignments set doctor_id = p_taker where id = r.assignment_id;
  if p_taken is not null then
    update public.assignments set doctor_id = r.requester_id where id = p_taken;
  end if;

  if p_taken is null then
    v_message := 'Échange conclu : ' || public.exchange_post_label(r.assignment_id)
      || ' cédé par ' || public.exchange_doctor_name(r.requester_id)
      || ' à ' || public.exchange_doctor_name(p_taker);
  else
    v_message := 'Échange conclu : ' || public.exchange_doctor_name(r.requester_id)
      || ' reprend le ' || public.exchange_post_label(p_taken)
      || ', ' || public.exchange_doctor_name(p_taker)
      || ' reprend le ' || public.exchange_post_label(r.assignment_id);
  end if;
  perform public.exchange_notify(
    array[r.requester_id, p_taker] || array(
      select id from public.doctors
      where role in ('admin1', 'admin2') and user_id is not null
        and (end_date is null or end_date >= public.today_local())
    ),
    'echange_conclu',
    v_message
  );
end
$$;

-- ─────────────────────────────────────────────────────────────── RPC

create function public.create_exchange_request(
  p_assignment_id uuid,
  p_kind text,
  p_mode text,
  p_target_doctor_id uuid default null,
  p_target_assignment_id uuid default null
) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_me uuid := public.current_doctor_id();
  v_target public.doctors;
  v_post public.assignments;
  v_id uuid;
  v_message text;
begin
  if v_me is null then
    raise exception 'Accès refusé';
  end if;
  if p_kind is null or p_kind not in ('echange', 'cession') then
    raise exception 'Type de demande invalide';
  end if;
  if p_mode is null or p_mode not in ('cible', 'cantonade') then
    raise exception 'Mode de demande invalide';
  end if;
  if p_mode = 'cantonade' and (p_target_doctor_id is not null or p_target_assignment_id is not null) then
    raise exception 'Une demande à la cantonade ne vise personne';
  end if;
  if p_mode = 'cible' then
    if p_target_doctor_id is null then
      raise exception 'Médecin sollicité manquant';
    end if;
    if p_target_doctor_id = v_me then
      raise exception 'Vous ne pouvez pas vous solliciter vous-même';
    end if;
    select * into v_target from public.doctors where id = p_target_doctor_id;
    if not found then
      raise exception 'Médecin sollicité inconnu';
    end if;
    if v_target.is_external or v_target.user_id is null then
      raise exception 'Les médecins extérieurs ne participent pas aux échanges';
    end if;
    if p_kind = 'echange' and p_target_assignment_id is null then
      raise exception 'Poste demandé en retour manquant';
    end if;
  end if;
  if p_kind = 'cession' and p_target_assignment_id is not null then
    raise exception 'Une cession ne demande pas de poste en retour';
  end if;

  perform public.exchange_lock(array[p_assignment_id, p_target_assignment_id]);

  select * into v_post from public.assignments where id = p_assignment_id;
  if not found then
    raise exception 'Poste inconnu';
  end if;
  if v_post.doctor_id is distinct from v_me then
    raise exception 'Ce poste ne vous appartient pas';
  end if;
  perform public.exchange_assert_open_post(v_post.date);

  if p_target_assignment_id is not null then
    select * into v_post from public.assignments where id = p_target_assignment_id;
    if not found then
      raise exception 'Poste inconnu';
    end if;
    if v_post.doctor_id is distinct from p_target_doctor_id then
      raise exception 'Ce poste n’appartient pas au médecin sollicité';
    end if;
    perform public.exchange_assert_open_post(v_post.date);
  end if;

  insert into public.exchange_requests
    (kind, mode, requester_id, assignment_id, target_doctor_id, target_assignment_id)
  values (p_kind, p_mode, v_me, p_assignment_id, p_target_doctor_id, p_target_assignment_id)
  returning id into v_id;

  v_message := public.exchange_doctor_name(v_me) || case
    when p_mode = 'cible' and p_kind = 'echange' then
      ' vous propose son ' || public.exchange_post_label(p_assignment_id)
      || ' contre votre ' || public.exchange_post_label(p_target_assignment_id)
    when p_mode = 'cible' then
      ' vous propose de reprendre son ' || public.exchange_post_label(p_assignment_id)
    when p_kind = 'echange' then
      ' cherche un échange pour son ' || public.exchange_post_label(p_assignment_id)
    else
      ' cède son ' || public.exchange_post_label(p_assignment_id)
  end;
  perform public.exchange_notify(
    case when p_mode = 'cible' then array[p_target_doctor_id] else array(
      select id from public.doctors
      where id <> v_me and not is_external and user_id is not null
        and (end_date is null or end_date >= public.today_local())
    ) end,
    'echange_demande',
    v_message
  );
  return v_id;
end
$$;

create function public.respond_exchange_request(p_request_id uuid, p_accept boolean) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  r public.exchange_requests := public.exchange_get(p_request_id);
begin
  if r.mode <> 'cible' or r.target_doctor_id is distinct from public.current_doctor_id() then
    raise exception 'Seul le médecin sollicité peut répondre';
  end if;
  if p_accept is null then
    raise exception 'Réponse manquante';
  end if;

  if p_accept then
    r := public.exchange_load_open(p_request_id);
    perform public.exchange_conclude(r, r.target_doctor_id, r.target_assignment_id);
  else
    select * into r from public.exchange_requests where id = p_request_id for update;
    perform public.exchange_raise_if_closed(r.status);
    update public.exchange_requests set status = 'refusee' where id = p_request_id;
    perform public.exchange_notify(
      array[r.requester_id],
      'echange_refuse',
      public.exchange_doctor_name(r.target_doctor_id) || ' a refusé votre demande pour le '
        || public.exchange_post_label(r.assignment_id)
    );
  end if;
end
$$;

create function public.offer_on_request(p_request_id uuid, p_offered_assignment_id uuid) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_me uuid := public.current_doctor_id();
  r public.exchange_requests := public.exchange_get(p_request_id);
  v_post public.assignments;
  v_id uuid;
begin
  if v_me is null then
    raise exception 'Accès refusé';
  end if;
  if r.kind <> 'echange' or r.mode <> 'cantonade' then
    raise exception 'Cette demande n’accepte pas d’offre';
  end if;
  if r.requester_id = v_me then
    raise exception 'Vous ne pouvez pas répondre à votre propre demande';
  end if;

  r := public.exchange_load_open(p_request_id, p_offered_assignment_id);
  select * into v_post from public.assignments where id = p_offered_assignment_id;
  if not found then
    raise exception 'Poste inconnu';
  end if;
  if v_post.doctor_id is distinct from v_me then
    raise exception 'Ce poste ne vous appartient pas';
  end if;
  perform public.exchange_assert_open_post(v_post.date);
  if exists (
    select 1 from public.exchange_offers
    where request_id = p_request_id and offered_assignment_id = p_offered_assignment_id
      and status = 'proposee'
  ) then
    raise exception 'Ce poste est déjà proposé pour cette demande';
  end if;

  insert into public.exchange_offers (request_id, offerer_id, offered_assignment_id)
  values (p_request_id, v_me, p_offered_assignment_id)
  returning id into v_id;

  perform public.exchange_notify(
    array[r.requester_id],
    'echange_offre',
    public.exchange_doctor_name(v_me) || ' propose son ' || public.exchange_post_label(p_offered_assignment_id)
      || ' contre votre ' || public.exchange_post_label(r.assignment_id)
  );
  return v_id;
end
$$;

create function public.choose_offer(p_offer_id uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  o public.exchange_offers;
  r public.exchange_requests;
  v_holder uuid;
  v_date date;
begin
  select * into o from public.exchange_offers where id = p_offer_id;
  if not found then
    raise exception 'Offre inconnue';
  end if;
  r := public.exchange_get(o.request_id);
  if r.requester_id is distinct from public.current_doctor_id() then
    raise exception 'Seul le demandeur peut choisir une offre';
  end if;

  r := public.exchange_load_open(o.request_id, o.offered_assignment_id);
  select * into o from public.exchange_offers where id = p_offer_id for update;
  if o.status <> 'proposee' then
    raise exception 'offre_indisponible';
  end if;
  select doctor_id, date into v_holder, v_date
  from public.assignments where id = o.offered_assignment_id;
  if v_holder is distinct from o.offerer_id then
    raise exception 'offre_indisponible';
  end if;
  perform public.exchange_assert_open_post(v_date);

  -- retenue avant la conclusion : le trigger de fermeture écarte les autres offres.
  update public.exchange_offers set status = 'retenue' where id = p_offer_id;
  perform public.exchange_conclude(r, o.offerer_id, o.offered_assignment_id);
end
$$;

create function public.take_cession(p_request_id uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_me uuid := public.current_doctor_id();
  r public.exchange_requests := public.exchange_get(p_request_id);
begin
  if v_me is null then
    raise exception 'Accès refusé';
  end if;
  if r.kind <> 'cession' or r.mode <> 'cantonade' then
    raise exception 'Cette demande n’est pas une cession à la cantonade';
  end if;
  if r.requester_id = v_me then
    raise exception 'Vous ne pouvez pas reprendre votre propre poste';
  end if;
  -- Deux preneurs simultanés : le second attend le verrou du poste, puis voit la
  -- demande « conclue » et reçoit « deja_reprise ».
  r := public.exchange_load_open(p_request_id);
  perform public.exchange_conclude(r, v_me, null);
end
$$;

create function public.withdraw_exchange_request(p_request_id uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  r public.exchange_requests := public.exchange_get(p_request_id);
begin
  if r.requester_id is distinct from public.current_doctor_id() then
    raise exception 'Seul le demandeur peut retirer sa demande';
  end if;
  select * into r from public.exchange_requests where id = p_request_id for update;
  perform public.exchange_raise_if_closed(r.status);
  update public.exchange_requests set status = 'retiree' where id = p_request_id;
end
$$;

-- Annulation par un admin d'un échange conclu, quel que soit le statut du mois
-- (une correction d'un mois clôturé est marquée par assignments_month_guard).
create function public.admin_cancel_exchange(p_request_id uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  r public.exchange_requests;
  v_holder uuid;
begin
  if not public.is_admin() then
    raise exception 'Réservé aux admins';
  end if;
  r := public.exchange_get(p_request_id);
  if r.status <> 'conclue' then
    raise exception 'Seul un échange conclu peut être annulé';
  end if;
  -- Une demande conclue ne change plus de postes : les verrouiller d'abord est sûr.
  perform public.exchange_lock(array[r.assignment_id, r.taken_assignment_id]);
  select * into r from public.exchange_requests where id = p_request_id for update;
  if r.status <> 'conclue' then
    raise exception 'Seul un échange conclu peut être annulé';
  end if;

  select doctor_id into v_holder from public.assignments where id = r.assignment_id;
  if v_holder is distinct from r.taker_id then
    raise exception 'modifie_depuis';
  end if;
  if r.taken_assignment_id is not null then
    select doctor_id into v_holder from public.assignments where id = r.taken_assignment_id;
    if v_holder is distinct from r.requester_id then
      raise exception 'modifie_depuis';
    end if;
  end if;

  update public.exchange_requests set status = 'annulee' where id = p_request_id;
  update public.assignments set doctor_id = r.requester_id where id = r.assignment_id;
  if r.taken_assignment_id is not null then
    update public.assignments set doctor_id = r.taker_id where id = r.taken_assignment_id;
  end if;

  perform public.exchange_notify(
    array[r.requester_id, r.taker_id],
    'echange_annule',
    'Échange annulé par un admin : ' || public.exchange_post_label(r.assignment_id)
      || ' rendu à ' || public.exchange_doctor_name(r.requester_id)
      || coalesce(', ' || public.exchange_post_label(r.taken_assignment_id)
        || ' rendu à ' || public.exchange_doctor_name(r.taker_id), '')
  );
end
$$;

-- Garde de « Repasser en préparation » : un échange conclu touche-t-il ce mois ?
create function public.month_has_concluded_exchanges(p_year int, p_month int) returns boolean
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'Réservé aux admins';
  end if;
  return exists (
    select 1
    from public.exchange_requests r
    join public.assignments a on a.id in (r.assignment_id, r.taken_assignment_id)
    where r.status = 'conclue'
      and extract(year from a.date)::int = p_year
      and extract(month from a.date)::int = p_month
  );
end
$$;

-- Lecture d'une demande (et de ses offres) : ouverte à la cantonade → tous ; sinon le
-- demandeur, la cible, le preneur, un offrant, les admins. Security definer : évite la
-- récursion entre les politiques des deux tables.
create function public.can_read_exchange(p_request_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_admin()
    or exists (
      select 1 from public.exchange_requests r
      where r.id = p_request_id
        and (
          (r.status = 'ouverte' and r.mode = 'cantonade')
          or public.current_doctor_id() in (r.requester_id, r.target_doctor_id, r.taker_id)
        )
    )
    or exists (
      select 1 from public.exchange_offers o
      where o.request_id = p_request_id and o.offerer_id = public.current_doctor_id()
    )
$$;

-- ─────────────────────────────────────────────────────────────── Droits

revoke execute on function
  public.exchange_assignment_changed(), public.exchange_request_closed(),
  public.exchange_post_label(uuid), public.exchange_doctor_name(uuid),
  public.notify(uuid[], text, text, text), public.exchange_notify(uuid[], text, text),
  public.exchange_lock(uuid[]),
  public.exchange_assert_open_post(date), public.exchange_raise_if_closed(text),
  public.exchange_get(uuid), public.exchange_load_open(uuid, uuid),
  public.exchange_conclude(public.exchange_requests, uuid, uuid),
  public.create_exchange_request(uuid, text, text, uuid, uuid),
  public.respond_exchange_request(uuid, boolean), public.offer_on_request(uuid, uuid),
  public.choose_offer(uuid), public.take_cession(uuid), public.withdraw_exchange_request(uuid),
  public.admin_cancel_exchange(uuid), public.month_has_concluded_exchanges(int, int),
  public.can_read_exchange(uuid)
  from public, anon, authenticated;
grant execute on function
  public.create_exchange_request(uuid, text, text, uuid, uuid),
  public.respond_exchange_request(uuid, boolean), public.offer_on_request(uuid, uuid),
  public.choose_offer(uuid), public.take_cession(uuid), public.withdraw_exchange_request(uuid),
  public.admin_cancel_exchange(uuid), public.month_has_concluded_exchanges(int, int),
  public.can_read_exchange(uuid)
  to authenticated;

revoke all on public.exchange_requests, public.exchange_offers, public.notifications
  from anon, authenticated;
grant select on public.exchange_requests, public.exchange_offers, public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;
grant all on public.exchange_requests, public.exchange_offers, public.notifications to service_role;

-- ─────────────────────────────────────────────────────────────── RLS

alter table public.exchange_requests enable row level security;
alter table public.exchange_offers enable row level security;
alter table public.notifications enable row level security;

create policy exchange_requests_read on public.exchange_requests for select to authenticated
  using (public.can_read_exchange(id));
create policy exchange_offers_read on public.exchange_offers for select to authenticated
  using (public.can_read_exchange(request_id));

create policy notifications_read on public.notifications for select to authenticated
  using (doctor_id = (select public.current_doctor_id()));
create policy notifications_mark_read on public.notifications for update to authenticated
  using (doctor_id = (select public.current_doctor_id()))
  with check (doctor_id = (select public.current_doctor_id()));
