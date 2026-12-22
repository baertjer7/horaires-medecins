-- Installation complète de la base « horaires-medecins » : migrations 0001 à 0006, vacances scolaires, puis migrations 0007, 0008, 0009, 0010, 0011, 0012, 0013 et 0014.
-- Fichier généré : à coller en une fois dans l'éditeur SQL de Supabase sur un projet vierge.

-- ═══════════ supabase/migrations/0001_socle.sql
-- Socle : médecins, mois, postes, réglages, journal, RLS.
-- Suppose l'existence (Supabase, ou supabase/tests/shim.sql en local) du schéma auth,
-- de auth.users, de auth.uid() et des rôles anon / authenticated / service_role.

-- ─────────────────────────────────────────────────────────────── Tables

create table public.doctors (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique references auth.users on delete set null,
  display_name text not null,
  short_name text not null unique check (char_length(short_name) between 1 and 30),
  color text not null,
  email text,
  role text not null default 'utilisateur' check (role in ('utilisateur', 'admin1', 'admin2')),
  is_external boolean not null default false,
  fixed_days boolean not null default false,
  start_date date not null default current_date,
  end_date date,
  must_change_password boolean not null default true,
  created_at timestamptz default now()
);

create table public.months (
  year int not null,
  month int not null check (month between 1 and 12),
  status text not null default 'preparation' check (status in ('preparation', 'publie', 'cloture')),
  closed_at timestamptz,
  corrected_after_close boolean not null default false,
  primary key (year, month)
);

create table public.assignments (
  id uuid primary key default gen_random_uuid(),
  date date not null,
  post text not null check (post in ('J1', 'J2', 'J3', 'N1', 'N2')),
  doctor_id uuid references public.doctors,
  updated_at timestamptz default now(),
  unique (date, post)
);

create index assignments_doctor_idx on public.assignments (doctor_id);

create table public.settings (
  key text primary key,
  value jsonb not null
);

create table public.audit_log (
  id bigserial primary key,
  at timestamptz default now(),
  actor uuid,
  table_name text,
  row_id text,
  action text check (action in ('INSERT', 'UPDATE', 'DELETE')),
  before jsonb,
  after jsonb
);

insert into public.settings (key, value) values
  ('post_hours', '{"J1":12,"J2":12,"J3":9,"N1":12,"N2":12}'),
  ('coefficients', '{"ferie":2.0,"weekend":1.5,"lundi":1.3,"vendredi":1.2,"nuit_semaine":1.2,"mercredi":1.1,"mardi":1.0,"jeudi":1.0}'),
  ('holiday_overrides', '{"added":[],"removed":[]}'),
  ('thresholds', '{"pct_orange":3,"pct_rouge":6,"pen_orange":0.05,"pen_rouge":0.10}');

-- ─────────────────────────────────────────────────────────────── Fonctions d'identité

create function public.current_doctor_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select id from public.doctors where user_id = auth.uid()
$$;

create function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select role in ('admin1', 'admin2') from public.doctors where user_id = auth.uid()),
    false
  )
$$;

-- Date du jour à Bruxelles (current_date suit le fuseau de la session, UTC sur Supabase).
create function public.today_local() returns date
language sql stable set search_path = '' as $$
  select (now() at time zone 'Europe/Brussels')::date
$$;

-- Seule écriture permise à un utilisateur sur doctors : sa propre ligne, ce seul champ.
create function public.mark_password_changed() returns void
language sql volatile security definer set search_path = '' as $$
  update public.doctors set must_change_password = false where user_id = auth.uid()
$$;

-- ─────────────────────────────────────────────────────────────── Journal

-- Trigger générique. Arguments : colonnes formant l'identifiant de la ligne
-- (défaut « id »), jointes par « - » dans audit_log.row_id.
create function public.audit_row() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  rec jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  key_cols text[] := case when tg_nargs = 0 then array['id'] else tg_argv end;
  rid text;
begin
  select string_agg(rec ->> c, '-') into rid from unnest(key_cols) as c;
  insert into public.audit_log (actor, table_name, row_id, action, before, after)
  values (
    auth.uid(),
    tg_table_name,
    rid,
    tg_op,
    case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end,
    case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end
  );
  return null;
end
$$;

create trigger doctors_audit after insert or update or delete on public.doctors
  for each row execute function public.audit_row();
create trigger months_audit after insert or update or delete on public.months
  for each row execute function public.audit_row('year', 'month');
create trigger assignments_audit after insert or update or delete on public.assignments
  for each row execute function public.audit_row();
create trigger settings_audit after insert or update or delete on public.settings
  for each row execute function public.audit_row('key');

-- ─────────────────────────────────────────────────────────────── Garde des mois

-- Crée la ligne months en « preparation » si absente ; une modification d'un mois
-- clôturé passe mais marque corrected_after_close (l'app ne refuse jamais).
create function public.assignments_month_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  d date;
begin
  foreach d in array case
    when tg_op = 'INSERT' then array[new.date]
    when tg_op = 'DELETE' then array[old.date]
    else array[old.date, new.date]
  end loop
    insert into public.months (year, month)
    values (extract(year from d)::int, extract(month from d)::int)
    on conflict do nothing;
    update public.months set corrected_after_close = true
    where year = extract(year from d)::int and month = extract(month from d)::int
      and status = 'cloture' and not corrected_after_close;
  end loop;
  if tg_op = 'UPDATE' then
    new.updated_at := now();
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end
$$;

create trigger assignments_month_guard before insert or update or delete on public.assignments
  for each row execute function public.assignments_month_guard();

-- ─────────────────────────────────────────────────────────────── Droits

-- Supabase accorde par défaut ALL (dont TRUNCATE, REFERENCES, TRIGGER) à anon et
-- authenticated sur tout objet de public : on repart de zéro puis on accorde le strict
-- nécessaire. Pas de DELETE sur doctors ni assignments : rien n'est supprimé
-- physiquement (un départ coupe le login, un poste vide = doctor_id null).
revoke execute on function public.current_doctor_id(), public.is_admin(),
  public.today_local(), public.mark_password_changed(), public.audit_row(),
  public.assignments_month_guard()
  from public, anon, authenticated;
grant execute on function public.current_doctor_id(), public.is_admin(),
  public.today_local(), public.mark_password_changed() to authenticated;

grant usage on schema public to authenticated, service_role;

revoke all on public.doctors, public.months, public.assignments, public.settings,
  public.audit_log from anon, authenticated;
revoke all on sequence public.audit_log_id_seq from anon, authenticated;
grant select, insert, update on public.doctors, public.assignments to authenticated;
grant select, insert, update, delete on public.months, public.settings to authenticated;
grant select on public.audit_log to authenticated;
grant all on public.doctors, public.months, public.assignments, public.settings,
  public.audit_log to service_role;
grant usage on sequence public.audit_log_id_seq to service_role;

-- ─────────────────────────────────────────────────────────────── RLS

alter table public.doctors enable row level security;
alter table public.months enable row level security;
alter table public.assignments enable row level security;
alter table public.settings enable row level security;
alter table public.audit_log enable row level security;

create policy doctors_read on public.doctors for select to authenticated using (true);
create policy doctors_admin_insert on public.doctors for insert to authenticated
  with check ((select public.is_admin()));
create policy doctors_admin_update on public.doctors for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

create policy months_read on public.months for select to authenticated using (true);
create policy months_admin_insert on public.months for insert to authenticated
  with check ((select public.is_admin()));
create policy months_admin_update on public.months for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
create policy months_admin_delete on public.months for delete to authenticated
  using ((select public.is_admin()));

create policy assignments_read on public.assignments for select to authenticated using (
  (select public.is_admin()) or exists (
    select 1 from public.months m
    where m.year = extract(year from assignments.date)::int
      and m.month = extract(month from assignments.date)::int
      and m.status in ('publie', 'cloture')
  )
);
create policy assignments_admin_insert on public.assignments for insert to authenticated
  with check ((select public.is_admin()));
create policy assignments_admin_update on public.assignments for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

create policy settings_read on public.settings for select to authenticated using (true);
create policy settings_admin_insert on public.settings for insert to authenticated
  with check ((select public.is_admin()));
create policy settings_admin_update on public.settings for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
create policy settings_admin_delete on public.settings for delete to authenticated
  using ((select public.is_admin()));

create policy audit_log_admin_read on public.audit_log for select to authenticated
  using ((select public.is_admin()));

-- ═══════════ supabase/migrations/0002_echanges.sql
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

-- ═══════════ supabase/migrations/0003_conges.sql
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

-- ═══════════ supabase/migrations/0004_alertes.sql
-- Alertes retirées par un admin. Les alertes elles-mêmes sont calculées côté client
-- (src/domain/alerts.ts) ; la signature d'une alerte change dès que les postes concernés
-- changent, ce qui la fait réapparaître.

create table public.alert_dismissals (
  signature text primary key,
  rule text not null,
  doctor_id uuid not null references public.doctors,
  date date not null,
  comment text,
  dismissed_by uuid not null default public.current_doctor_id() references public.doctors,
  dismissed_at timestamptz not null default now()
);

create index alert_dismissals_date_idx on public.alert_dismissals (date);

create trigger alert_dismissals_audit after insert or update or delete on public.alert_dismissals
  for each row execute function public.audit_row('signature');

revoke all on public.alert_dismissals from anon, authenticated;
grant select, insert, update on public.alert_dismissals to authenticated;
grant all on public.alert_dismissals to service_role;

alter table public.alert_dismissals enable row level security;

create policy alert_dismissals_read on public.alert_dismissals for select to authenticated
  using (true);
create policy alert_dismissals_admin_insert on public.alert_dismissals for insert to authenticated
  with check ((select public.is_admin()) and dismissed_by = (select public.current_doctor_id()));
create policy alert_dismissals_admin_update on public.alert_dismissals for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

-- ═══════════ supabase/migrations/0005_journal_acteur.sql
-- Journal : l'auteur est aussi retenu par son identifiant de médecin. Un départ supprime le login
-- (doctors.user_id passe à null) mais le médecin et son historique restent : le journal doit
-- continuer à afficher son nom.

alter table public.audit_log add column actor_doctor_id uuid references public.doctors (id);

create index audit_log_actor_doctor_idx on public.audit_log (actor_doctor_id);

update public.audit_log a set actor_doctor_id = d.id
from public.doctors d
where d.user_id = a.actor;

create or replace function public.audit_row() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  rec jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  key_cols text[] := case when tg_nargs = 0 then array['id'] else tg_argv end;
  rid text;
begin
  select string_agg(rec ->> c, '-') into rid from unnest(key_cols) as c;
  insert into public.audit_log (actor, actor_doctor_id, table_name, row_id, action, before, after)
  values (
    auth.uid(),
    public.current_doctor_id(),
    tg_table_name,
    rid,
    tg_op,
    case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end,
    case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end
  );
  return null;
end
$$;

-- ═══════════ supabase/migrations/0006_corrections.sql
-- Corrections de la revue finale.

-- ─────────────────────────────────────────────────────────────── Journal des échanges

-- Les demandes et offres d'échange sont journalisées comme les autres tables (l'auteur est
-- celui qui appelle la fonction d'échange : demandeur, médecin sollicité, offrant ou admin).
create trigger exchange_requests_audit after insert or update or delete on public.exchange_requests
  for each row execute function public.audit_row();
create trigger exchange_offers_audit after insert or update or delete on public.exchange_offers
  for each row execute function public.audit_row();

-- ─────────────────────────────────────────────────────────────── Alertes retirées

-- Un retrait d'alerte « desiderata » révèle un desiderata : seuls les admins et le médecin
-- concerné le lisent.
drop policy alert_dismissals_read on public.alert_dismissals;
create policy alert_dismissals_read on public.alert_dismissals for select to authenticated using (
  (select public.is_admin())
  or rule <> 'desiderata'
  or doctor_id = (select public.current_doctor_id())
);

-- Un admin qui modifie un retrait en devient l'auteur : il ne peut l'attribuer à personne d'autre.
drop policy alert_dismissals_admin_update on public.alert_dismissals;
create policy alert_dismissals_admin_update on public.alert_dismissals for update to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()) and dismissed_by = (select public.current_doctor_id()));

-- ─────────────────────────────────────────────────────────────── Pas de suppression physique

-- Mois et réglages : l'app ne les supprime jamais (un mois change de statut, un réglage de valeur).
drop policy months_admin_delete on public.months;
drop policy settings_admin_delete on public.settings;
revoke delete on public.months, public.settings from authenticated;

-- Congés : un médecin ne supprime plus sa demande, il la retire (statut « annule »). Seuls les
-- desiderata se suppriment encore physiquement.
drop policy leave_requests_own_delete on public.leave_requests;
revoke delete on public.leave_requests from authenticated;

-- Retrait de sa propre demande, en attente, pendant une campagne de congés ouverte qui la couvre.
-- Fonction plutôt que politique UPDATE : seul le statut change, et seulement vers « annule »
-- (une politique laisserait modifier les dates ou s'auto-valider).
create function public.withdraw_leave_request(p_request_id uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  update public.leave_requests set status = 'annule'
  where id = p_request_id
    and doctor_id = public.current_doctor_id()
    and status = 'en_attente'
    and public.open_campaign_covers('conges', start_date, end_date);
  if not found then
    raise exception 'Cette demande ne peut pas être retirée (elle n’est plus en attente ou la campagne est fermée)';
  end if;
end
$$;

revoke execute on function public.withdraw_leave_request(uuid) from public, anon, authenticated;
grant execute on function public.withdraw_leave_request(uuid) to authenticated;

-- ═══════════ supabase/seed/vacances_scolaires.sql
-- Vacances scolaires de la Communauté flamande, 2025-2026 → 2027-2028.
-- À vérifier sur onderwijs.vlaanderen.be avant la mise en ligne ; modifiables dans les réglages.
insert into public.school_holidays (label, start_date, end_date) values
  ('Toussaint 2025', '2025-10-27', '2025-11-02'),
  ('Noël 2025-2026', '2025-12-22', '2026-01-04'),
  ('Carnaval 2026', '2026-02-16', '2026-02-22'),
  ('Pâques 2026', '2026-04-06', '2026-04-19'),
  ('Été 2026', '2026-07-01', '2026-08-31'),
  ('Toussaint 2026', '2026-11-02', '2026-11-08'),
  ('Noël 2026-2027', '2026-12-21', '2027-01-03'),
  ('Carnaval 2027', '2027-02-08', '2027-02-14'),
  ('Pâques 2027', '2027-03-29', '2027-04-11'),
  ('Été 2027', '2027-07-01', '2027-08-31'),
  ('Toussaint 2027', '2027-11-01', '2027-11-07'),
  ('Noël 2027-2028', '2027-12-27', '2028-01-09'),
  ('Carnaval 2028', '2028-02-28', '2028-03-05'),
  ('Pâques 2028', '2028-04-03', '2028-04-16'),
  ('Été 2028', '2028-07-01', '2028-08-31');

-- ═══════════ supabase/migrations/0007_evolutions.sql
-- Évolutions v1.1.

-- ─────────────────────────────────────────────────────────────── Suppression définitive d'un médecin

-- Exception à « rien n'est supprimé » : un admin peut supprimer un médecin SANS historique.
-- Clés étrangères vers public.doctors (0001–0006), et décision pour chacune :
--   BLOQUE la suppression (historique réel) :
--     assignments.doctor_id                    (shifts)
--     leave_requests.doctor_id                 (congés demandés)
--     leave_requests.decided_by                (congés décidés par ce médecin, s'il est admin)
--     exchange_requests.requester_id / target_doctor_id / taker_id   (échanges)
--     exchange_offers.offerer_id               (offres)
--     alert_dismissals.doctor_id / dismissed_by (alertes retirées)
--   NETTOYÉ avec le médecin :
--     desiderata.doctor_id, notifications.doctor_id   (supprimés)
--     audit_log.actor_doctor_id                (mis à null ; les lignes du journal restent)
-- Erreurs levées : « Réservé aux admins », « soi_meme », « inconnu », « historique ».
-- Renvoie l'ancien user_id (login Supabase à supprimer ensuite par l'Edge Function) ou null.
create function public.delete_doctor(p_doctor_id uuid) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_user_id uuid;
begin
  if not public.is_admin() then
    raise exception 'Réservé aux admins';
  end if;
  if p_doctor_id is not distinct from public.current_doctor_id() then
    raise exception 'soi_meme';
  end if;
  -- Verrou de la ligne : un INSERT concurrent qui la référencerait (FK) attend la fin de la suppression.
  select user_id into v_user_id from public.doctors where id = p_doctor_id for update;
  if not found then
    raise exception 'inconnu';
  end if;
  if exists (select 1 from public.assignments where doctor_id = p_doctor_id)
    or exists (select 1 from public.leave_requests
               where doctor_id = p_doctor_id or decided_by = p_doctor_id)
    or exists (select 1 from public.exchange_requests
               where requester_id = p_doctor_id or target_doctor_id = p_doctor_id
                  or taker_id = p_doctor_id)
    or exists (select 1 from public.exchange_offers where offerer_id = p_doctor_id)
    or exists (select 1 from public.alert_dismissals
               where doctor_id = p_doctor_id or dismissed_by = p_doctor_id)
  then
    raise exception 'historique';
  end if;

  delete from public.desiderata where doctor_id = p_doctor_id;
  delete from public.notifications where doctor_id = p_doctor_id;
  update public.audit_log set actor_doctor_id = null where actor_doctor_id = p_doctor_id;
  delete from public.doctors where id = p_doctor_id;
  return v_user_id;
end
$$;

revoke execute on function public.delete_doctor(uuid) from public, anon, authenticated;
grant execute on function public.delete_doctor(uuid) to authenticated;

-- ═══════════ supabase/migrations/0008_derniere_minute.sql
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

-- ═══════════ supabase/migrations/0009_desiderata_retrait.sql
-- Desiderata hors campagne : un simple signal, que son auteur peut toujours retirer (v1.2.1).
-- Correctif de 0008 : un admin qui marquait son propre desiderata hors campagne ne recevait pas le
-- drapeau « dernière minute » et ne pouvait plus le retirer. Désormais :
--  · tout desiderata posé pour soi-même hors campagne est « dernière minute », admin compris ;
--  · son auteur peut toujours le retirer tant que la date n'est pas passée ;
--  · les desiderata hors campagne déjà enregistrés sont marqués « dernière minute ».
-- Peut être rejouée sans dommage.

create or replace function public.desideratum_set_last_minute() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() or new.doctor_id = public.current_doctor_id() then
    new.last_minute := new.campaign_id is null;
  end if;
  return new;
end
$$;

drop policy if exists desiderata_own_delete on public.desiderata;
create policy desiderata_own_delete on public.desiderata for delete to authenticated
  using (
    doctor_id = (select public.current_doctor_id())
    and (
      public.desiderata_campaign_open(campaign_id, date)
      or (campaign_id is null and date >= public.today_local())
    )
  );

update public.desiderata set last_minute = true where campaign_id is null and not last_minute;

-- ═══════════ supabase/migrations/0010_medecin_occasionnel.sql
-- Médecin occasionnel : un login, mais hors statistiques (v1.3).
-- · Nouvelle colonne doctors.is_occasional : un médecin occasionnel a un login mais n'entre pas dans les statistiques
--   (comme un médecin extérieur, is_external sans login). L'application les écarte des statistiques.
-- · Les échanges et les notifications ne dépendent que de la présence d'un login (user_id), pas de is_external :
--   les trois fonctions ci-dessous testaient is_external en plus de user_id ; seul user_id compte.
-- La fonction admin-users ne change pas : il n'y a rien à recoller.
-- Peut être rejouée sans dommage.

alter table public.doctors add column if not exists is_occasional boolean not null default false;

-- Les fonctions suivantes sont remplacées en place (droits d'exécution conservés).

create or replace function public.exchange_conclude(r public.exchange_requests, p_taker uuid, p_taken uuid)
returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_message text;
begin
  if exists (select 1 from public.doctors where id = p_taker and user_id is null) then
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

create or replace function public.create_exchange_request(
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
    if v_target.user_id is null then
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
      where id <> v_me and user_id is not null
        and (end_date is null or end_date >= public.today_local())
    ) end,
    'echange_demande',
    v_message
  );
  return v_id;
end
$$;

create or replace function public.active_doctor_ids() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(id), '{}') from public.doctors
  where user_id is not null
    and (end_date is null or end_date >= public.today_local())
$$;

-- ═══════════ supabase/migrations/0011_tarifs.sql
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

-- ═══════════ supabase/migrations/0012_dons_heures.sql
-- Dons d'heures (v1.5) : un médecin donne un nombre d'heures (par pas de 0,5 h) à un collègue, depuis un de ses
-- shifts. Le shift ne change pas ; seules les heures payées bougent (donneur −h, receveur +h, côté application).
-- · Nouvelle table public.hour_gifts : un don par ligne, statuts en_attente / acceptee / refusee / annulee.
--   La date et le poste du shift d'origine sont recopiés (date, post) : le don reste lié à ce shift même si le
--   titulaire change ensuite (échange, vidage par un admin). Un don accepté reste valable ; un admin peut l'annuler.
-- · Lecture : le donneur, le receveur et les admins (RLS). Aucune écriture directe : tout passe par les fonctions
--   security definer create_hour_gift, respond_hour_gift et cancel_hour_gift.
-- · Durée maximale : l'application limite le don à la durée réelle du shift. Côté SQL, les jours fériés
--   (calculés dans l'application, avec corrections manuelles) ne sont pas reproduisibles : la base applique un
--   plafond prudent de 13 h (la plus longue nuit possible) et le total des dons non refusés d'un même shift
--   ne peut pas le dépasser.
-- · On crée un don sur un shift passé ou à venir d'un mois publié (non clôturé) ;
--   accepter exige que le mois soit encore publié. Annuler un don accepté (admin) reste possible quel que soit
--   le statut du mois ; sur un mois clôturé, le mois est alors marqué « corrigé après clôture ».
-- · Notifications in-app seulement (jamais d'e-mail), rangées avec celles des échanges (préfixe echange_).
-- · Les modifications entrent dans le journal (audit_row).
-- Peut être rejouée sans dommage.

create table if not exists public.hour_gifts (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references public.assignments (id),
  date date not null,
  post text not null,
  giver_id uuid not null references public.doctors (id),
  receiver_id uuid not null references public.doctors (id),
  hours numeric(4, 1) not null check (hours >= 0.5 and hours * 2 = floor(hours * 2)),
  status text not null default 'en_attente' check (status in ('en_attente', 'acceptee', 'refusee', 'annulee')),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  check (giver_id <> receiver_id)
);

create index if not exists hour_gifts_giver_idx on public.hour_gifts (giver_id);
create index if not exists hour_gifts_receiver_idx on public.hour_gifts (receiver_id);
create index if not exists hour_gifts_assignment_idx on public.hour_gifts (assignment_id);
create index if not exists hour_gifts_date_idx on public.hour_gifts (date);

drop trigger if exists hour_gifts_audit on public.hour_gifts;
create trigger hour_gifts_audit after insert or update or delete on public.hour_gifts
  for each row execute function public.audit_row();

-- « 2 » / « 1,5 » (français), pour les notifications.
create or replace function public.gift_hours_label(p_hours numeric) returns text
language sql immutable set search_path = '' as $$
  select replace(regexp_replace(p_hours::text, '\.0$', ''), '.', ',') || ' h'
$$;

-- ─────────────────────────────────────────────────────────────── RPC

create or replace function public.create_hour_gift(p_assignment_id uuid, p_receiver_id uuid, p_hours numeric)
returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_me uuid := public.current_doctor_id();
  v_post public.assignments;
  v_receiver public.doctors;
  v_already numeric;
  v_id uuid;
begin
  if v_me is null then
    raise exception 'Accès refusé';
  end if;
  if p_hours is null or p_hours < 0.5 or p_hours * 2 <> floor(p_hours * 2) then
    raise exception 'Nombre d’heures invalide';
  end if;
  if p_hours > 13 then
    raise exception 'Plus que la durée du shift';
  end if;
  if p_receiver_id is null or p_receiver_id = v_me then
    raise exception 'Vous ne pouvez pas vous donner des heures à vous-même';
  end if;
  select * into v_receiver from public.doctors where id = p_receiver_id;
  if not found then
    raise exception 'Médecin inconnu';
  end if;
  if v_receiver.user_id is null then
    raise exception 'Les médecins extérieurs ne participent pas aux dons d’heures';
  end if;

  perform public.exchange_lock(array[p_assignment_id]);
  select * into v_post from public.assignments where id = p_assignment_id;
  if not found then
    raise exception 'Poste inconnu';
  end if;
  if v_post.doctor_id is distinct from v_me then
    raise exception 'Ce poste ne vous appartient pas';
  end if;
  -- Un don peut porter sur un shift passé (régularisation après coup) : seul compte le mois, publié et non clôturé.
  if not exists (
    select 1 from public.months
    where year = extract(year from v_post.date)::int and month = extract(month from v_post.date)::int
      and status = 'publie'
  ) then
    raise exception 'Le mois de ce poste n’est pas publié';
  end if;

  select coalesce(sum(hours), 0) into v_already from public.hour_gifts
  where assignment_id = p_assignment_id and giver_id = v_me and status in ('en_attente', 'acceptee');
  if v_already + p_hours > 13 then
    raise exception 'Plus que la durée du shift';
  end if;

  insert into public.hour_gifts (assignment_id, date, post, giver_id, receiver_id, hours)
  values (p_assignment_id, v_post.date, v_post.post, v_me, p_receiver_id, p_hours)
  returning id into v_id;

  perform public.exchange_notify(
    array[p_receiver_id],
    'echange_don_demande',
    public.exchange_doctor_name(v_me) || ' vous donne ' || public.gift_hours_label(p_hours)
      || ' pour son ' || public.exchange_post_label(p_assignment_id)
  );
  return v_id;
end
$$;

create or replace function public.respond_hour_gift(p_gift_id uuid, p_accept boolean) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  g public.hour_gifts;
begin
  if p_accept is null then
    raise exception 'Réponse manquante';
  end if;
  select * into g from public.hour_gifts where id = p_gift_id for update;
  if not found then
    raise exception 'Don inconnu';
  end if;
  if g.receiver_id is distinct from public.current_doctor_id() then
    raise exception 'Seul le receveur peut répondre';
  end if;
  if g.status <> 'en_attente' then
    raise exception 'Ce don n’est plus en attente';
  end if;
  if p_accept and not exists (
    select 1 from public.months
    where year = extract(year from g.date)::int and month = extract(month from g.date)::int
      and status = 'publie'
  ) then
    raise exception 'Le mois de ce poste n’est pas publié';
  end if;

  update public.hour_gifts
  set status = case when p_accept then 'acceptee' else 'refusee' end, decided_at = now()
  where id = p_gift_id;

  perform public.exchange_notify(
    array[g.giver_id],
    case when p_accept then 'echange_don_accepte' else 'echange_don_refuse' end,
    public.exchange_doctor_name(g.receiver_id) || case when p_accept then ' a accepté' else ' a refusé' end
      || ' votre don de ' || public.gift_hours_label(g.hours)
      || ' pour le ' || public.exchange_post_label(g.assignment_id)
  );
end
$$;

-- Le donneur retire un don en attente ; un admin annule un don en attente ou accepté (correction).
create or replace function public.cancel_hour_gift(p_gift_id uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  g public.hour_gifts;
  v_me uuid := public.current_doctor_id();
  v_admin boolean := public.is_admin();
begin
  select * into g from public.hour_gifts where id = p_gift_id for update;
  if not found then
    raise exception 'Don inconnu';
  end if;
  if g.giver_id is distinct from v_me and not v_admin then
    raise exception 'Seul le donneur ou un admin peut annuler ce don';
  end if;
  if g.status = 'acceptee' and not v_admin then
    raise exception 'Seul un admin peut annuler un don accepté';
  end if;
  if g.status not in ('en_attente', 'acceptee') then
    raise exception 'Ce don n’est plus actif';
  end if;

  update public.hour_gifts set status = 'annulee', decided_at = now() where id = p_gift_id;
  if g.status = 'acceptee' then
    update public.months set corrected_after_close = true
    where year = extract(year from g.date)::int and month = extract(month from g.date)::int
      and status = 'cloture' and not corrected_after_close;
  end if;

  perform public.exchange_notify(
    case when g.giver_id = v_me then array[g.receiver_id] else array[g.giver_id, g.receiver_id] end,
    'echange_don_annule',
    case when g.giver_id = v_me then public.exchange_doctor_name(g.giver_id) || ' a retiré' else 'Un admin a annulé' end
      || ' le don de ' || public.gift_hours_label(g.hours)
      || ' (' || public.exchange_doctor_name(g.giver_id) || ' → ' || public.exchange_doctor_name(g.receiver_id)
      || ') pour le ' || public.exchange_post_label(g.assignment_id)
  );
end
$$;

-- Un médecin qui a donné ou reçu des heures a un historique : il ne peut plus être supprimé (remplace 0007,
-- droits d'exécution conservés).
create or replace function public.delete_doctor(p_doctor_id uuid) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_user_id uuid;
begin
  if not public.is_admin() then
    raise exception 'Réservé aux admins';
  end if;
  if p_doctor_id is not distinct from public.current_doctor_id() then
    raise exception 'soi_meme';
  end if;
  -- Verrou de la ligne : un INSERT concurrent qui la référencerait (FK) attend la fin de la suppression.
  select user_id into v_user_id from public.doctors where id = p_doctor_id for update;
  if not found then
    raise exception 'inconnu';
  end if;
  if exists (select 1 from public.assignments where doctor_id = p_doctor_id)
    or exists (select 1 from public.leave_requests
               where doctor_id = p_doctor_id or decided_by = p_doctor_id)
    or exists (select 1 from public.exchange_requests
               where requester_id = p_doctor_id or target_doctor_id = p_doctor_id
                  or taker_id = p_doctor_id)
    or exists (select 1 from public.exchange_offers where offerer_id = p_doctor_id)
    or exists (select 1 from public.alert_dismissals
               where doctor_id = p_doctor_id or dismissed_by = p_doctor_id)
    or exists (select 1 from public.hour_gifts
               where giver_id = p_doctor_id or receiver_id = p_doctor_id)
  then
    raise exception 'historique';
  end if;

  delete from public.desiderata where doctor_id = p_doctor_id;
  delete from public.notifications where doctor_id = p_doctor_id;
  update public.audit_log set actor_doctor_id = null where actor_doctor_id = p_doctor_id;
  delete from public.doctors where id = p_doctor_id;
  return v_user_id;
end
$$;

-- ─────────────────────────────────────────────────────────────── Droits

revoke execute on function
  public.gift_hours_label(numeric),
  public.create_hour_gift(uuid, uuid, numeric),
  public.respond_hour_gift(uuid, boolean),
  public.cancel_hour_gift(uuid)
  from public, anon, authenticated;
grant execute on function
  public.create_hour_gift(uuid, uuid, numeric),
  public.respond_hour_gift(uuid, boolean),
  public.cancel_hour_gift(uuid)
  to authenticated;

revoke all on public.hour_gifts from anon, authenticated;
grant select on public.hour_gifts to authenticated;
grant all on public.hour_gifts to service_role;

-- ─────────────────────────────────────────────────────────────── RLS

alter table public.hour_gifts enable row level security;

drop policy if exists hour_gifts_read on public.hour_gifts;
create policy hour_gifts_read on public.hour_gifts for select to authenticated
  using (
    (select public.is_admin())
    or giver_id = (select public.current_doctor_id())
    or receiver_id = (select public.current_doctor_id())
  );

-- ═══════════ supabase/migrations/0013_desiderata_a_l_avance.sql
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

-- ═══════════ supabase/migrations/0014_limite_desiderata.sql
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
