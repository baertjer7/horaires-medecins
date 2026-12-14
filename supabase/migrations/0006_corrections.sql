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
