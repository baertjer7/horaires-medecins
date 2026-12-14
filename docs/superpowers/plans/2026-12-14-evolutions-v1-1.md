# Horaires médecins — évolutions v1.1 (plan de construction)

**Goal :** quatre évolutions demandées après la mise en ligne : suppression définitive d'un médecin sans historique, menu déroulant complet pour attribuer un shift (suggestions en tête avec leur retard), palette de 20 couleurs très distinctes, application bilingue FR / NL.

**Architecture :** inchangée (React + TypeScript + Tailwind, Supabase Postgres/RLS/Edge Function `admin-users`, GitHub Pages). Nouvelle migration `0007`. Traduction côté client : dictionnaires `src/i18n/fr.ts` et `src/i18n/nl.ts`, hook `useT()`.

**Contexte :** l'app est en production (Supabase « horaires-medecins », 19 médecins encodés). Les migrations déjà appliquées (0001–0006) ne sont **jamais** modifiées : toute évolution de base passe par `0007_evolutions.sql`, ajoutée aussi à la fin de `supabase/installation.sql`. Toute modification de `supabase/functions/admin-users/{logic,index}.ts` doit régénérer `supabase/admin-users-un-fichier.ts` (fichier unique collé par l'utilisateur dans l'éditeur Supabase ; doit passer `npx -y deno@latest check`).

## Global Constraints

- Contraintes du plan initial `docs/superpowers/plans/2026-12-14-horaires-medecins.md` (section Global Constraints) toujours valables, **sauf** les points modifiés ci-dessous.
- **Langues** : l'interface existe en **français et en néerlandais (Belgique)**. Langue par défaut = langue du téléphone/navigateur (`navigator.languages` : premier code commençant par `nl` → néerlandais, sinon français). Choix manuel « FR | NL » mémorisé dans le navigateur (`localStorage`, clé `langue`), disponible sur la page de connexion et dans la barre de l'app (discret, une seule commande). Dates au format de la langue (`fr-BE` / `nl-BE`), fuseau Europe/Brussels.
- **Glossaire validé** (`docs/glossaire.md`) : « Poste » → **Shift** (FR et NL) ; shift jour / shift nuit = **Shift jour / Shift nuit** (FR), **Dagshift / Nachtshift** (NL) ; colonne « 9 h » → **X-shift** ; codes affichés **J1 J2 X N1 N2** (FR), **D1 D2 X N1 N2** (NL) — les codes en base restent `J1 J2 J3 N1 N2` ; colonnes de la grille « Shift 1 », « Shift 2 », « X-shift » ; médecin extérieur = « Médecin extérieur » (FR) / « Toegelaten arts » (NL) ; Desiderata = « Desiderata » (FR/NL) ; Équité = « Équité » / « Verdeling » ; Pénibilité = « Pénibilité » / « Zwaarte ». Les autres termes NL : Planning, Ruilen, Mijn verlof, Beheer, Bewerken, Ruil, Overdracht, Open aanvraag, Gerichte aanvraag, Aanbod, Aanvaarden/Weigeren/Intrekken, Overnemen, Vervallen, Verlof, Aanvraagronde, Uiterste datum, In behandeling/Goedgekeurd/Geweigerd/Geannuleerd, Schoolvakanties, Nachten/Weekends/Feestdagen, Totaal/Groep, Gemiddelde per maand, Vergelijking vorig jaar, Komende feestdagen, Artsen/Vertrokken/Actief, Gebruiker/Admin 1/Admin 2, Login verwijderen/Als vertrokken markeren, Tijdelijk wachtwoord, Te behandelen meldingen/Melding wegnemen, Instellingen/Coëfficiënten/Kleurdrempels, Logboek, Alles exporteren, Afdrukken / PDF, Kandidaten, Vaste dagen, In voorbereiding/Gepubliceerd/Afgesloten, Gecorrigeerd na afsluiting.
- L'export Excel « Tout exporter », la sauvegarde nocturne et le journal stocké restent en **français** (outils admin) ; seul l'affichage du journal dans l'app est traduit.
- **Suppression définitive** (exception à « rien n'est supprimé ») : un admin peut supprimer définitivement un médecin **sans historique** — aucun shift (`assignments.doctor_id`), aucune demande de congé, aucun échange ni offre (demandeur, cible, repreneur, offrant), aucun retrait d'alerte le concernant. Ses desiderata et notifications sont supprimés avec lui ; dans `audit_log`, `actor_doctor_id` passe à `null` (les lignes restent). Son login Supabase est supprimé aussi. Un admin ne peut pas se supprimer lui-même. S'il a un historique : refus avec un message clair proposant « Marquer comme parti / Supprimer le login ».
- **Palette** : **20** couleurs de médecin très différentes les unes des autres (teintes réparties sur tout le cercle chromatique + quelques neutres/foncés distincts), lisibles en mode clair et sombre, avec texte lisible par-dessus. Clés `'1'..'20'` ; les clés existantes `'1'..'16'` restent valides (leur teinte peut changer).
- Le remplissage (mode « Modifier ») propose **toujours tous les médecins** : les **3** suggestions en tête avec leur retard entre parenthèses, puis les autres médecins actifs par ordre alphabétique, puis les médecins extérieurs, plus « Laisser vide ».

## Review Focus

- Aucune régression RLS : un `utilisateur` ne peut ni supprimer un médecin ni appeler la fonction de suppression.
- Suppression : vérification d'historique exhaustive (toutes les FK vers `doctors`), transaction atomique, pas de suppression partielle si le login ne peut pas être supprimé (ou état récupérable et idempotent).
- i18n : aucune chaîne française visible restante en NL sur les écrans traduits ; pas de clé manquante (test qui compare les clés des deux dictionnaires) ; les tests existants restent verts (ils tournent en français).
- Le fichier unique de la fonction et `installation.sql` restent synchronisés avec les sources.

---

### Task 1 : Palette de 20 couleurs très distinctes

**Files :** Modify `src/theme.css`, `src/domain/doctors.ts` (`PALETTE_SIZE = 20`), `supabase/functions/admin-users/logic.ts` (validation des clés 1..20), régénérer `supabase/admin-users-un-fichier.ts` ; tests associés (`src/domain/doctors.test.ts`, `supabase/functions/admin-users/logic.test.ts`).

**Interfaces :**
- `--doctor-1` … `--doctor-20` dans `src/theme.css` (et variantes mode sombre si le thème en a), choisies pour être nettement distinctes (pas deux bleus proches, pas deux verts proches). Documenter dans un commentaire la liste nommée (ex. « rouge, orange, jaune, vert pomme, vert foncé, turquoise, cyan, bleu, marine, violet, magenta, rose, brun, olive, gris ardoise, noir, sable, corail, lavande, menthe »).
- Le sélecteur de couleur de `DoctorsPage` affiche les 20 pastilles ; `nextColorKey` attribue la première libre parmi 20.
- [ ] Step 1 : tests (20 clés ; `'20'` acceptée et `'21'` refusée par la fonction). Step 2 : FAIL. Step 3 : implémenter. Step 4 : PASS. Step 5 : commit `Palette de 20 couleurs`.

### Task 2 : Suppression définitive d'un médecin sans historique

**Files :** Create `supabase/migrations/0007_evolutions.sql` (et l'ajouter à la fin de `supabase/installation.sql`), Modify `supabase/functions/admin-users/{logic,index}.ts`, régénérer `supabase/admin-users-un-fichier.ts`, Modify `src/lib/api/doctors.ts`, `src/features/admin/DoctorsPage.tsx` ; tests `tests/db/*.test.ts`, `logic.test.ts`, `DoctorsPage.test.tsx`.

**Interfaces :**
- SQL `public.delete_doctor(p_doctor_id uuid) returns uuid` (security definer, `search_path = ''`, exécutable par `authenticated` seulement, refusée si non-admin ou si `p_doctor_id = current_doctor_id()`) : vérifie l'absence d'historique (toutes les FK vers `public.doctors`, à recenser dans 0001–0006), lève `historique` sinon ; supprime desiderata et notifications du médecin, met `audit_log.actor_doctor_id` à null pour lui, supprime la ligne `doctors` ; renvoie l'ancien `user_id` (ou null).
- Edge Function : nouvelle action `delete_doctor { doctorId }` : appelle la RPC avec le JWT de l'admin (journal au nom de l'admin), puis supprime le login via `auth.admin.deleteUser` si un `user_id` est renvoyé. Messages d'erreur : « Ce médecin a un historique : utilisez « Marquer comme parti » ou « Supprimer le login ». », SELF_FORBIDDEN existant.
- UI : bouton rouge « Supprimer définitivement » dans la fiche d'un médecin (admin), avec confirmation (« Supprimer définitivement X ? Cette action est irréversible. ») ; après succès, la fiche disparaît de la liste.
- [ ] Step 1 : tests DB (admin supprime un médecin sans historique : ligne absente, desiderata supprimés, audit conservé avec actor_doctor_id null ; refus si un shift existe ; refus pour un utilisateur ; refus de soi-même), tests logic (validation de l'action), test UI (bouton, confirmation, appel). Step 2 : FAIL. Step 3 : implémenter. Step 4 : PASS (unit + `npm run test:db`). Step 5 : commit `Suppression définitive d'un médecin sans historique`.

### Task 3 : Menu déroulant complet pour attribuer un shift

**Files :** Modify `src/features/fill/CandidatePanel.tsx` (et `FillMode.tsx` si nécessaire), `src/domain/suggest.ts` (exposer l'écart si besoin) ; tests `src/features/fill/*.test.tsx`, `src/domain/suggest.test.ts`.

**Interfaces :**
- En mode « Modifier », toucher un shift ouvre une liste de choix (menu déroulant natif `<select>` ou liste équivalente accessible) contenant : « Laisser vide » ; groupe « Suggestions » = les **3** premiers de `rankCandidates` (hors absents/indisponibles si c'est déjà la règle actuelle — sinon garder l'ordre de `rankCandidates` et les marqueurs) avec leur retard entre parenthèses ; groupe « Autres médecins » = tous les autres médecins actifs à cette date, ordre alphabétique ; groupe « Médecins extérieurs ».
- Retard = écart **en points** entre la valeur du médecin pour l'indicateur du shift (`Candidate.before`) et la moyenne du groupe (`Candidate.group`), signe compris : ex. « Dupont (−8 pts nuits) », « (−3 pts week-ends) », « (−5 pts fériés) » ; pour l'indicateur pénibilité, écart de score avec 2 décimales : « (−0,12 pénibilité) ». Valeur inconnue (`null`) → pas de parenthèse.
- Les marqueurs existants (congé validé, desiderata, déjà de shift ce jour) restent visibles (ex. suffixe « · congé », « · desiderata », « · déjà ce jour ») ; rien n'est bloquant.
- Le médecin actuellement attribué est présélectionné ; choisir une entrée enregistre immédiatement comme aujourd'hui.
- [ ] Step 1 : tests (3 suggestions en tête avec « (−8 pts nuits) » ; tous les autres médecins présents par ordre alphabétique ; extérieurs à part ; choisir un médecin hors suggestions l'attribue). Step 2 : FAIL. Step 3 : implémenter. Step 4 : PASS. Step 5 : commit `Menu déroulant complet pour les shifts`.

### Task 4 : Bilingue FR / NL — socle, connexion, barre, planning, impression

**Files :** Create `src/i18n/index.ts` (contexte, `useT()`, `useLang()`, détection, `localStorage`, formats de date), `src/i18n/fr.ts`, `src/i18n/nl.ts`, `src/i18n/i18n.test.ts` ; Modify `src/App.tsx`/`main.tsx` (provider), `src/auth/*`, `src/components/Layout.tsx`, `src/features/planning/*`, `src/features/fill/*`, `src/domain/format.ts` si des libellés y sont.

**Interfaces :**
- `t(key, params?)` avec interpolation `{nom}` ; dictionnaires typés (le type des clés NL = clés FR : clé manquante = erreur TypeScript) ; test qui vérifie que les deux dictionnaires ont exactement les mêmes clés et aucune valeur vide.
- `postLabel(code, lang)` : J1/D1, J2/D2, J3→X, N1, N2 ; colonnes « Shift 1 », « Shift 2 », « X-shift ».
- Sélecteur « FR | NL » sur la page de connexion et dans la barre de l'app ; changement immédiat, mémorisé.
- Les tests existants tournent en français (langue par défaut des tests forcée à `fr`).
- Applique le glossaire en FR aussi (« Poste » → « Shift », « 9 h » → « X-shift », J3 affiché « X »).
- [ ] Step 1 : tests (détection nl depuis `navigator.languages`, mémorisation, clés identiques, un écran rendu en NL affiche « Bewerken »/« Planning » et les codes D1/X). Step 2 : FAIL. Step 3 : implémenter. Step 4 : PASS. Step 5 : commit `Bilingue : socle, connexion, planning`.

### Task 5 : Bilingue — échanges, congés, notifications

**Files :** Modify `src/features/exchanges/*`, `src/features/leave/*`, `src/features/notifications/*`, dictionnaires.

**Interfaces :** tous les textes visibles de ces écrans via `t()` ; messages d'erreur des RPC (`caduque`, `deja_reprise`, `modifie_depuis`, `offre_indisponible`, retrait de congé…) traduits côté client à partir du code d'erreur ; dates `nl-BE`.
- [ ] Step 1 : tests (écran Échanges et Mes congés rendus en NL : « Ruilen », « Mijn verlof », « Overdracht », un message d'erreur RPC traduit). Step 2 : FAIL. Step 3 : implémenter. Step 4 : PASS. Step 5 : commit `Bilingue : échanges et congés`.

### Task 6 : Bilingue — gestion (médecins, alertes, réglages, journal, statistiques)

**Files :** Modify `src/features/admin/*`, `src/features/stats/*`, `src/domain/audit.ts` (libellés du journal affichés), dictionnaires ; messages de la fonction `admin-users` traduits côté client (correspondance message FR → clé).

**Interfaces :** tous les écrans Gestion via `t()` ; journal affiché dans la langue choisie ; « Toegelaten arts », « Verdeling », « Zwaarte », « Vertrokken » selon le glossaire. L'export Excel reste en français.
- [ ] Step 1 : tests (Gestion, Médecins et Statistiques rendus en NL ; un libellé du journal en NL). Step 2 : FAIL. Step 3 : implémenter. Step 4 : PASS. Step 5 : commit `Bilingue : gestion et statistiques`.

### Task 7 : Date de début des statistiques

**Files :** Modify `src/domain/types.ts` (Settings), `src/lib/api/settings.ts` (clé stockée `stats_start`, défaut `2026-12-01`), `src/features/admin/SettingsPage.tsx` (champ date « Début des statistiques » / NL « Start van de statistieken »), `src/features/stats/*`, `src/features/fill/FillMode.tsx` et tout appel qui construit une période annuelle (`yearPeriod`, `from: \`${year}-01-01\``) ; dictionnaires FR/NL ; tests.

**Interfaces :**
- Décision de l'utilisateur : tous les médecins démarrent le 1/12/2026 et les statistiques sont évaluées **à partir du 1er décembre 2026**. Les shifts encodés avant cette date restent visibles au planning mais ne comptent dans aucune statistique, moyenne, suggestion ni alerte d'équité.
- Toute période statistique commence à `max(1er janvier de l'année, stats_start)` ; une année entièrement antérieure à `stats_start` affiche « — ». La vue « Comparaison année précédente » affiche « — » pour l'an dernier si celui-ci est antérieur à `stats_start`.
- Réglage modifiable par un admin (valeur par défaut si la clé est absente : `2026-12-01`).
- [ ] Step 1 : tests (un shift du 15/11/2026 n'entre pas dans les stats 2026 ; un shift du 5/12/2026 oui ; le réglage est enregistré). Step 2 : FAIL. Step 3 : implémenter. Step 4 : PASS. Step 5 : commit `Date de début des statistiques`.
