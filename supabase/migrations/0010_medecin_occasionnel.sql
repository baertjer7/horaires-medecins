-- Médecin occasionnel + médecins hors statistiques avec login (v1.3).
-- · Nouvelle colonne doctors.is_occasional : un médecin occasionnel a un login mais n'entre pas dans les statistiques
--   (comme un médecin autorisé, is_external avec login). L'application les écarte des statistiques.
-- · Être « extérieur » (is_external) ne signifie plus « sans login » : seule l'absence de login exclut des échanges
--   et des notifications. Les trois fonctions ci-dessous testaient is_external en plus de user_id ; seul user_id compte.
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
