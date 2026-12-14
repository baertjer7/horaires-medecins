-- Crée la fiche du premier administrateur (rôle « admin 2 ») et la relie à son login.
--
-- À exécuter UNE SEULE FOIS, dans Supabase > SQL Editor, après avoir créé l'utilisateur dans
-- Authentication > Users (avec « Auto Confirm User » coché).
--
-- Avant de lancer : remplacer les trois valeurs entre guillemets ci-dessous.
-- Relancer le script ne crée pas de doublon : si la fiche existe déjà pour cet e-mail,
-- elle est simplement mise à jour (rôle admin 2, login relié).
do $$
declare
  v_email      text := 'REMPLACER@exemple.fr';  -- l'e-mail du login créé dans Authentication
  v_nom        text := 'Prénom Nom';            -- nom complet affiché
  v_nom_court  text := 'Nom';                   -- nom de famille, tel qu'il apparaîtra dans la grille (unique)
  v_user_id    uuid;
begin
  select id into v_user_id from auth.users where lower(email) = lower(trim(v_email));
  if v_user_id is null then
    raise exception 'Aucun utilisateur avec l''e-mail « % » dans Authentication > Users. Créez-le d''abord, puis relancez ce script.', v_email;
  end if;

  insert into public.doctors (user_id, display_name, short_name, color, email, role, must_change_password)
  values (v_user_id, v_nom, v_nom_court, '#e57373', lower(trim(v_email)), 'admin2', false)
  on conflict (user_id) do update
    set role = 'admin2', email = excluded.email;

  raise notice 'Administrateur % prêt (admin 2).', v_email;
end $$;
