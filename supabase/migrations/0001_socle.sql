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
