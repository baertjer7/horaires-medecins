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
