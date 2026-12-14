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
