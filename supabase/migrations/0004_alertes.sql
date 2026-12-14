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
grant select, insert, update, delete on public.alert_dismissals to authenticated;
grant all on public.alert_dismissals to service_role;

alter table public.alert_dismissals enable row level security;

create policy alert_dismissals_read on public.alert_dismissals for select to authenticated
  using (true);
create policy alert_dismissals_admin_insert on public.alert_dismissals for insert to authenticated
  with check ((select public.is_admin()));
create policy alert_dismissals_admin_update on public.alert_dismissals for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
create policy alert_dismissals_admin_delete on public.alert_dismissals for delete to authenticated
  using ((select public.is_admin()));
