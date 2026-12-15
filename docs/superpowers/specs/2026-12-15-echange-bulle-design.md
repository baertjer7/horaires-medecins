# Échanger / Céder dans une bulle — design court

**Pourquoi :** aujourd'hui, le bouton « Échanger / Céder » et le panneau qui monte du bas sont partiellement cachés par les barres. L'utilisateur veut tout voir, à côté de la case touchée.

**Approuvé par l'utilisateur (2026-12-15) :**
- Quand un médecin touche **son propre** shift échangeable dans le planning (hors mode remplissage), une bulle s'ouvre tout de suite, ancrée à la case, comme la bulle de remplissage (ShiftPopover).
- Il n'y a plus de bouton intermédiaire en bas.
- La bulle contient tout le formulaire de NewRequestDialog :
  - le titre du poste (date, shift) ;
  - Échanger / Céder ;
  - le collègue ;
  - le poste en échange (seulement pour Échanger) ;
  - le message ou l'erreur ;
  - Envoyer.
- Placement :
  - en dessous de la case si la place suffit, sinon au-dessus (par exemple les derniers jours du mois) ;
  - jamais derrière la barre d'onglets ni la barre des médecins mis en avant ;
  - tout le contenu reste visible ;
  - la case touchée reste visible.
- Si ni dessus ni dessous ne suffisent, faire défiler le planning pour que la case et la bulle tiennent. En dernier recours, la bulle défile en interne.
- Fermeture : ✕, toucher à côté, ou Échap.
- Après l'envoi, la bulle affiche « Demande envoyée ✓ » brièvement (≈ 2 s), puis se ferme.
- Toucher le nom d'un collègue continue de le mettre en avant (inchangé).
- Le panneau du bas n'est plus utilisé depuis le planning.
  - S'il sert ailleurs (page Échanges), il y reste inchangé.
  - Sur grand écran, la même bulle convient.
- Accessibilité :
  - role="dialog", aria-labelledby ;
  - le focus va dans la bulle à l'ouverture et revient sur la case à la fermeture.
- FAQ FR/NL : mettre à jour l'entrée qui décrit comment demander un échange depuis le planning.

**Non-objectifs :** pas de changement des règles d'échange ni de la base de données.
