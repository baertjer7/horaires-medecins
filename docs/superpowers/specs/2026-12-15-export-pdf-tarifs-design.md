# Export PDF (planning + heures × tarif) — design

**Pourquoi :**
- Sur iPhone (app installée), `window.print()` ne fait rien. L'administrateur veut un vrai PDF qu'il peut enregistrer ou envoyer (Fichiers, Mail, WhatsApp, Imprimer).
- L'administrateur veut aussi, en page 2, les heures prestées par médecin, multipliées par un tarif horaire propre à chacun, pour obtenir le montant à verser.

## Approuvé par l'utilisateur (2026-12-15)

### Tarifs horaires
- Un tarif horaire par médecin, avec historique, **extérieurs (sans login) compris**.
- Seuls les administrateurs voient et modifient les tarifs, **même techniquement** :
  - table séparée ;
  - RLS `is_admin()` pour select, insert, update et delete.
- Modèle : `doctor_rates(id, doctor_id → doctors, rate numeric(8,2) > 0, valid_from date, created_at, created_by)`, `unique(doctor_id, valid_from)`.
- Le tarif d'un shift est celui dont `valid_from` est le plus récent ≤ date du shift.
- Fiche médecin (admins seulement), section « Tarif horaire » :
  - l'historique, du plus récent au plus ancien, avec « depuis le … » / « du … au … » ;
  - un ajout « montant €/h · à partir du [date] » ;
  - la suppression d'une ligne par erreur.
- Migration `0011_tarifs.sql`, à ajouter à `supabase/installation.sql` avec son marqueur, à l'en-tête de la ligne 1, et une note dans `docs/MISE-EN-LIGNE.md`. Les migrations 0001–0010 ne sont **jamais** modifiées.
- Le journal (audit) suit les modifications de tarifs si le mécanisme d'audit existant s'y prête simplement.

### Export PDF
- Le bouton « Exporter » du planning génère directement un fichier PDF côté client. Il n'y a plus de page d'aperçu avec « Imprimer / PDF ».
  - Si `navigator.canShare({ files })` : `navigator.share({ files: [pdf], title })`, la fenêtre de partage d'Apple.
  - Sinon : téléchargement du fichier.
  - Si l'utilisateur annule le partage (AbortError) : rien, pas d'erreur.
- Nom du fichier : `Planning-AAAA-MM.pdf`.
- **Page 1 :** le planning du mois.
  - Paysage A4, même contenu que la feuille d'impression actuelle (`PrintPage`) : titre « Planning {mois} {année} — {statut} », grille jours × postes, fériés, « Imprimé le … ».
- **Page 2 (administrateurs seulement) :** « Heures prestées — {mois} {année} ».
  - Une ligne par médecin ayant au moins un shift dans le mois, **tous** les médecins, occasionnels et extérieurs compris.
  - Colonnes : Médecin · Shifts · Heures · Tarif · Montant à verser.
  - Heures = somme de `settings.postHours[post]` (9 h ou 12 h…). Même valeur de jour, de nuit, le week-end ou un férié.
  - Montant = Σ heures du shift × tarif valable le jour du shift.
  - Plusieurs tarifs dans le mois : la colonne Tarif les liste (« 90 / 95 €/h »).
  - Tarif manquant pour au moins un shift : le montant affiche « tarif manquant », jamais un chiffre faux, et le total le signale.
  - Ligne Total : shifts, heures, montant.
  - Format belge : `14 820,00 €`.
- Non-administrateurs : PDF d'une seule page (planning).
- Mois non publié : comportement actuel (pas d'export).
- Bibliothèque PDF chargée à la demande (import dynamique), pour ne pas alourdir le premier chargement.
- FR/NL selon la langue de l'app ; glossaire respecté.
- FAQ FR/NL mise à jour : export, tarifs.

### Non-objectifs
- Pas de majoration nuit, week-end ou férié.
- Pas d'e-mail envoyé par l'app : le partage passe par le téléphone de l'utilisateur.
- Pas de changement de l'export Excel « Tout exporter ».
