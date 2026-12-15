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
