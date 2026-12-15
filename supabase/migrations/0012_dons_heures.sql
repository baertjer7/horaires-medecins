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
