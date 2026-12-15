# Durée réelle des shifts et dons d'heures — design

Approuvé par l'utilisateur le 2026-12-15.

## Partie 1 — Durée réelle des shifts (sans migration)

- **Début de journée :** 8 h en semaine ; 9 h un samedi, un dimanche ou un **jour férié officiel**.
  - Les réveillons du 24/12 et du 31/12 ne décalent pas l'horaire : ils restent fériés pour la pénibilité et les médailles, mais pas pour les horaires.
- **Jour (J1, J2) :** toujours 12 h.
- **X (J3) :** 9 h, inchangé.
- **Nuit (N1, N2) d'une date D :** de la fin du jour de D (20 h si D commence à 8 h, 21 h si D commence à 9 h) au début de D+1 (8 h ou 9 h). Cela donne :
  - 13 h le vendredi et la veille d'un férié officiel, en semaine ;
  - 11 h le dimanche, et la nuit d'un férié officiel suivi d'un jour normal ;
  - 12 h les autres nuits.
- **Où ça compte :** partout où des heures sont comptées.
  - Payroll (PDF page 2) : heures et montants.
  - Statistiques en heures : pctNight, pctWeekend, pénibilité pondérée, pool, Vers où on va.
  - Le calcul s'applique à tout l'historique.
- **Réglages :** les heures par poste deviennent une règle calculée pour les nuits. Le réglage « durée » des nuits n'a plus d'effet ; l'afficher ou le retirer clairement.

## Partie 2 — Donner des heures (migration 0012)

- **Le principe :** depuis la bulle de son propre shift (planning), on peut donner des heures à un collègue, en plus de « Échanger / Céder ».
  - On choisit un collègue et un **nombre d'heures**, sans horaire.
  - Pas : 0,5 h. Minimum : 0,5 h. Maximum : la durée du shift.
- **Dans les deux sens :**
  - le collègue vient plus tôt (je pars plus tôt) ;
  - ou il reste plus tard (j'arrive plus tard).
  - Dans les deux cas, je donne des heures.
- **Collègues proposés en tête :** les titulaires des shifts qui **touchent** le mien.
  - Pour un shift de jour de D : les nuits N1 et N2 de D−1 (qui peuvent rester) et de D (qui peuvent venir plus tôt).
  - Pour une nuit de D : les shifts de jour J1, J2 et X de D et de D+1.
  - Puis tous les autres, par ordre alphabétique.
- **Validation :** le collègue accepte ou refuse dans l'app, comme pour un échange. Il n'y a **pas** de validation admin ; tout est visible dans le journal.
  - Statuts : en attente, acceptée, refusée, annulée par l'auteur.
  - Notifications in-app seulement, jamais d'e-mail.
- **Effet une fois acceptée :** le donneur fait −h et le receveur +h, **uniquement dans les heures payées**.
  - Page 2 du PDF : colonne d'heures et montant. Les heures reçues sont payées au tarif du receveur en vigueur à la date du shift.
  - Les heures données **n'entrent pas** dans la pénibilité, ni dans les statistiques d'équité (nuits, week-ends, pool, Vers où on va). Ces calculs restent basés sur le shift planifié.
- **Planning :** les shifts ne changent pas. Une petite mention « −2 h » / « +2 h » apparaît sur la case concernée, pour celui qui donne et pour celui qui reçoit.
- **Si le shift du donneur change ensuite** (échange, vidage par l'admin) : le don reste lié au shift d'origine et à la date. Le comportement est à documenter. Le plus simple et sûr : un don accepté reste valable ; l'admin peut l'annuler.
- **Admin :** voit tous les dons et peut annuler un don accepté (correction).
- **Mois clôturé :** même règle que pour les échanges (voir l'existant).
