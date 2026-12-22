/**
 * Aide en français. Décrit l'app telle qu'elle est (v1.2) : chaque libellé d'écran cité entre « … »
 * est vérifié par `HelpPage.test.tsx` contre `src/i18n/fr.ts`. Mêmes `id`, dans le même ordre, que `faq.nl.ts`.
 * `a` : paragraphes séparés par une ligne vide ; « - » pour une liste, « 1. » pour des étapes.
 */
export interface FaqEntry {
  id: string
  audience: 'all' | 'admin'
  q: string
  a: string
}

export const FAQ: FaqEntry[] = [
  // ───────────────────────────────────────── Pour tous
  {
    id: 'connexion',
    audience: 'all',
    q: 'Comment me connecter ?',
    a: `1. Ouvrez l'app, puis saisissez votre « E-mail » et votre « Mot de passe ».
2. Touchez « Se connecter ».
3. À la première connexion, l'app vous demande de choisir un mot de passe personnel (au moins 8 caractères) : saisissez-le deux fois.

Votre identifiant et votre mot de passe provisoire vous sont remis par un admin. Les médecins extérieurs, créés sans login, n'ont pas de connexion : ils apparaissent dans le planning, mais n'utilisent pas l'app. Un médecin occasionnel a un login, comme les autres.`,
  },
  {
    id: 'mot-de-passe-oublie',
    audience: 'all',
    q: "J'ai oublié mon mot de passe, que faire ?",
    a: `Demandez à un admin : l'app ne peut pas vous envoyer de lien par e-mail. L'admin vous remet un nouveau mot de passe provisoire.

Connectez-vous avec ce mot de passe provisoire : l'app vous demande tout de suite d'en choisir un nouveau, personnel.`,
  },
  {
    id: 'mot-de-passe-changer',
    audience: 'all',
    q: 'Puis-je changer mon mot de passe ?',
    a: `Vous le choisissez vous-même à la première connexion, ou juste après une réinitialisation. L'app n'a pas d'écran pour le modifier ensuite : si vous voulez en changer, demandez à un admin de le réinitialiser, puis choisissez-en un nouveau à la connexion suivante.`,
  },
  {
    id: 'langue',
    audience: 'all',
    q: 'Comment changer de langue (français / néerlandais) ?',
    a: `- Sur téléphone : touchez FR ou NL, en haut de l'écran, à côté du point d'interrogation.
- Sur ordinateur : FR | NL se trouve en bas de la colonne de gauche.

Le changement est immédiat et l'app s'en souvient sur cet appareil. Au premier lancement, elle prend la langue de votre téléphone (néerlandais si c'est le cas, sinon français).`,
  },
  {
    id: 'installer-iphone',
    audience: 'all',
    q: "Comment mettre l'app sur l'écran d'accueil de mon iPhone ?",
    a: `1. Ouvrez l'adresse de l'app dans Safari.
2. Touchez « Partager » (le carré avec une flèche vers le haut).
3. Faites défiler, puis touchez « Sur l'écran d'accueil ».
4. Touchez « Ajouter ».

Une icône « Wacht » apparaît avec vos autres apps. Elle s'ouvre en plein écran, comme une app ordinaire, et vous y restez connecté.`,
  },
  {
    id: 'installer-android',
    audience: 'all',
    q: "Comment installer l'app sur un téléphone Android ?",
    a: `1. Ouvrez l'adresse de l'app dans Chrome.
2. Ouvrez le menu de Chrome (les trois points).
3. Touchez « Installer l'application » ou « Ajouter à l'écran d'accueil ».

L'icône « Wacht » apparaît avec vos autres apps.`,
  },
  {
    id: 'planning-lire',
    audience: 'all',
    q: 'Comment lire le planning ?',
    a: `L'onglet « Planning » montre un mois, un jour par ligne. Chaque jour a cinq cases :
- « Shift 1 » et « Shift 2 », chacun avec un shift de jour et un shift de nuit (« jour · nuit ») : J1 et N1, J2 et N2 ;
- « X-shift » : le shift X, un seul par jour.

Chaque case porte le nom du médecin, dans sa couleur. Les week-ends et les jours fériés sont marqués dans la grille. Si un médecin est en congé validé ce jour-là, la grille l'indique (« En congé »). Une case sans nom est vide.

Un petit ! rouge dans une case signale une alerte à contrôler : par exemple deux shifts le même jour pour une personne, ou un shift pendant un congé. Seuls les admins les traitent ; vous n'avez rien à faire.`,
  },
  {
    id: 'planning-mes-shifts',
    audience: 'all',
    q: 'Comment retrouver mes shifts, ou ceux d’un collègue ?',
    a: `À l'ouverture, vos propres shifts sont mis en avant : ils ressortent, les autres s'estompent.

- Touchez un nom dans la grille pour mettre ce médecin en avant lui aussi. Une barre en bas de l'écran liste les médecins mis en avant, chacun avec une pastille de sa couleur et son nom.
- Touchez un nom dans cette barre pour le retirer, ou « Tout effacer » pour tout retirer.`,
  },
  {
    id: 'planning-mois',
    audience: 'all',
    q: 'Comment changer de mois ? Pourquoi un mois est-il vide ?',
    a: `Utilisez les flèches à côté du titre, ou glissez le doigt vers la gauche ou la droite sur la grille. « Aujourd'hui » vous ramène au mois en cours.

Le statut du mois s'affiche sous le titre : « En préparation », « Publié », « Clôturé » ou « Corrigé après clôture ». Tant qu'un mois est en préparation, seuls les admins le voient : vous lisez « Ce mois n'est pas encore publié ». Il apparaît dès sa publication. Un mois publié mais pas encore rempli peut aussi paraître vide : ses cases n'ont pas encore de nom.`,
  },
  {
    id: 'equilibrage-simple',
    audience: 'all',
    q: 'Comment l’app équilibre-t-elle les shifts entre nous ?',
    a: `L'app ne fabrique pas le planning : ce sont les admins qui le remplissent. Elle leur montre, pour chaque médecin, s'il a eu plus ou moins que sa part de nuits, de week-ends, de shifts lourds et de fériés.

Votre part, c'est la moyenne de vos collègues comptés : on se compare entre nous, pas à un chiffre fixe. La période, ce sont les 12 derniers mois glissants, mois après mois : il n'y a pas de remise à zéro en janvier.

Par exemple, si un collègue a en moyenne 10 nuits sur 12 mois, le Dr A qui en a 13 en a 3 de trop, et le Dr B qui en a 7 en a 3 de moins. Les admins en tiennent compte en remplissant les mois suivants : A en reçoit moins, B en reçoit plus. Les médecins occasionnels et extérieurs ne sont pas comptés. Rien n'est bloquant : ce sont des repères pour décider, pas des règles.

Les week-ends se comptent en heures réelles, pas en nombre de shifts : un X (9 h) pèse 9 h, une nuit du dimanche 11 h, une nuit du vendredi 13 h. Votre part de week-ends est proportionnelle à votre temps de travail, jusqu'à un temps plein (14 shifts de 12 h, soit 168 h par mois) : travailler au-delà d'un temps plein ne donne pas de week-ends en plus, et un mi-temps a la moitié de la part d'un temps plein. Jusqu'à 12 h d'écart (un shift), c'est « ✓ juste ».

Les fériés se comptent en médailles. Chaque shift tenu un férié rapporte des points, de jour, de nuit comme au X (le X est un shift de jour). La valeur de la médaille correspond à 24 h de présence ; un shift de jour ou de nuit en rapporte la moitié, et un jour + une nuit tous les points (un shift de jour de 12 h le 25 décembre vaut 1,5 point, le jour et la nuit ensemble 3 points) :
- 🥇 Or, 3 points : Noël et Nouvel An, de jour comme de nuit, et la nuit des réveillons du 24 et du 31 décembre ;
- 🥈 Argent, 2 points : le jour des réveillons du 24 et du 31 décembre, lundi de Pâques, 1er mai, Ascension, lundi de Pentecôte, 21 juillet, 15 août ;
- 🥉 Bronze, 1 point : 1er et 11 novembre.
Conséquence : celles et ceux qui ne font que des shifts de 12 h doivent faire des fériés plus souvent que ceux qui prennent le jour et la nuit d'affilée (24 h), pour arriver au même total. Votre part de points est la moyenne de l'équipe : jusqu'à 2 points d'écart (moins d'un Or), c'est « ✓ juste ».

Si vous êtes médecin compté, « Mes congés » commence par la carte « Avant de poser vos congés ». Elle répond à une seule question : puis-je poser congé là-dessus ? Quatre lignes : Noël (24-25/12), Nouvel An (31/12-01/01), autres fériés, longs week-ends. Chacune dit « ✓ possible » (vert) ou « ! plutôt votre tour » (orange) ; « déjà prévu » si vous y travaillez déjà.
- Noël et Nouvel An : chacun son tour. C'est votre tour si vous faites partie de ceux qui l'ont fait il y a le plus longtemps (ou jamais).
- Autres fériés : votre tour si vous en avez fait nettement moins que la moyenne de l'équipe sur 12 mois.
- Longs week-ends : votre tour si vous en avez eu nettement plus de libres que la moyenne sur 12 mois.
« Pourquoi ? » donne une phrase par ligne, et une phrase sur vos shifts (plus lourds, plus légers ou dans la moyenne). Quand vous choisissez les dates d'un congé, la ligne qui concerne ces dates s'affiche aussi au-dessus de « Demander ce congé ». Ce sont des repères : rien n'est bloqué. La carte ne montre que vos propres shifts, et seulement ceux des mois publiés.

Les longs week-ends ont aussi leur repère. Un long week-end est un week-end collé à un férié qui tombe un vendredi ou un lundi. Vous êtes libre d'un long week-end si vous n'avez aucun shift dans tout le bloc, quelle qu'en soit la raison : congé, échange ou simple hasard du planning. Sur la carte « Avant de poser vos congés », « Pourquoi ? » donne votre nombre sur 12 mois et la moyenne de l'équipe. Seuls comptent les longs week-ends dont tous les shifts sont déjà planifiés, dans les mois publiés. Avec au moins 1 libre de plus que la moyenne, c'est « ! plutôt votre tour » : ce sont des repères, jamais des règles.`,
  },
  {
    id: 'penibilite-courte',
    audience: 'all',
    q: 'Qu’est-ce que la pénibilité ?',
    a: `Chaque heure prestée reçoit un coefficient selon le moment où elle tombe :
- jour de semaine : de 1,0 (mardi, jeudi) à 1,3 (lundi) ;
- nuit de semaine : 1,2 ;
- week-end : 1,5 ;
- long week-end (le week-end collé à un férié qui tombe un vendredi ou un lundi) : 1,75 ;
- jour férié, jour et nuit : 2,0.
Si plusieurs coefficients s'appliquent à un shift, seul le plus élevé compte. Ce sont les valeurs par défaut : les admins peuvent les ajuster.

Votre pénibilité est la moyenne de ces coefficients sur vos heures, sur une échelle où la moyenne de vos collègues comptés vaut 1,00. Au-dessus de 1, vos heures sont plus lourdes que la moyenne ; 1,08 = 8 % plus lourd. Elle se calcule sur les 12 derniers mois glissants, sans les shifts des médecins occasionnels et extérieurs.`,
  },
  {
    id: 'echanger-pas-a-pas',
    audience: 'all',
    q: 'Comment échanger ou céder un de mes shifts ?',
    a: `1. Dans « Planning », ouvrez le mois concerné et touchez votre shift (une case à votre nom).
2. Une bulle « Échanger / Céder » s'ouvre aussitôt, collée à votre shift. Elle se place sous la case, ou au-dessus si la place manque (en fin de mois, par exemple) ; le planning défile au besoin pour que tout reste visible.
3. Choisissez le « Type de demande » : « Échanger » (vous donnez votre shift et en recevez un autre) ou « Céder » (vous donnez votre shift sans contrepartie).
4. Choisissez le « Destinataire » : « À un collègue » ou « À tous ».
5. Pour un échange avec un collègue, choisissez le « Collègue », puis « Son shift en retour ».
6. Touchez « Envoyer la demande ». La bulle affiche « Demande envoyée » puis se ferme toute seule.

Pour fermer la bulle sans envoyer, touchez ✕, touchez à côté ou appuyez sur Échap.

Votre demande se suit ensuite dans l'onglet « Échanges », sous « Envoyées ».`,
  },
  {
    id: 'echange-bouton-absent',
    audience: 'all',
    q: 'Pourquoi la bulle « Échanger / Céder » ne s’ouvre-t-elle pas ?',
    a: `Elle s'ouvre seulement si toutes ces conditions sont réunies :
- vous avez touché un de vos propres shifts (pas celui d'un collègue, ni une case vide) ;
- le mois est « Publié » : pas « En préparation », ni « Clôturé » ;
- la date du shift est aujourd'hui ou plus tard : un shift passé ne s'échange plus.

Un admin ne voit pas la bulle tant que le mode « Modifier » est actif : touchez d'abord « Terminé ». Les médecins sans login ne participent pas aux échanges ; un médecin occasionnel, qui a un login, y participe comme les autres.`,
  },
  {
    id: 'echange-reponse',
    audience: 'all',
    q: 'Comment répondre à une demande, ou retirer la mienne ?',
    a: `Ouvrez l'onglet « Échanges ».

- « Reçues » : les demandes qu'un collègue vous adresse. Touchez « Accepter » ou « Refuser ».
- « Envoyées » : vos propres demandes. Tant qu'une demande est « En attente », touchez « Retirer » pour l'annuler.

Une pastille sur l'onglet « Échanges » indique ce qui est nouveau depuis votre dernière visite.`,
  },
  {
    id: 'echange-ouvert',
    audience: 'all',
    q: 'Que veut dire « À tous » ? Comment répondre à une demande ouverte à tous ?',
    a: `Avec « À tous », la demande est visible par tous les collègues, dans l'onglet « Ouvertes à tous ».

- Si c'est une cession (« Céder ») : touchez « Reprendre ». Le premier collègue qui reprend le shift l'obtient.
- Si c'est un échange (« Échanger ») : touchez « Proposer un de mes shifts » et choisissez le shift que vous offrez en retour. Le demandeur voit alors, dans « Envoyées », une ligne par offre (le nom du collègue et le shift qu'il propose) avec un bouton « Accepter » : il touche celui de l'offre qu'il préfère.

Vos propres demandes ne figurent pas dans cet onglet.`,
  },
  {
    id: 'echange-validation',
    audience: 'all',
    q: 'Qui valide un échange ? Un admin doit-il intervenir ?',
    a: `Non : un admin n'a rien à valider. Les deux personnes concernées doivent être d'accord, chacune de son côté :
- le demandeur propose ;
- l'autre accepte (« Accepter », ou « Reprendre » pour une cession).

Dès que les deux ont dit oui, l'échange est « Conclu » et le planning change aussitôt : chaque shift passe à son nouveau titulaire.

Un admin peut seulement annuler un échange déjà conclu (onglet « Historique », réservé aux admins) ; les shifts reviennent alors à leurs titulaires d'avant.`,
  },
  {
    id: 'echange-statuts',
    audience: 'all',
    q: 'Que veulent dire les statuts des demandes ?',
    a: `- « En attente » : la demande attend une réponse.
- « Conclu » : les deux côtés sont d'accord, le planning est modifié.
- « Refusée » : le collègue a refusé.
- « Retirée » : le demandeur l'a retirée.
- « Caduque » : le shift a changé entre-temps, la demande n'est plus valable.
- « Annulée par un admin » : un admin a annulé un échange conclu.`,
  },
  {
    id: 'don-heures',
    audience: 'all',
    q: 'Comment donner des heures à un collègue ?',
    a: `Quand un collègue vient plus tôt (vous partez plus tôt) ou reste plus tard (vous arrivez plus tard), vous pouvez lui donner des heures : votre shift ne change pas, seules les heures payées bougent.

1. Dans « Planning », touchez votre shift (mois « Publié », pas encore « Clôturé »), à venir ou déjà passé.
2. Pour un shift à venir, la bulle « Échanger / Céder » s'ouvre : choisissez « Donner des heures ». Pour un shift déjà passé, la bulle ne propose que « Donner des heures » (un échange ou une cession n'a plus de sens).
3. Choisissez le « Collègue » : les titulaires des shifts qui touchent le vôtre sont proposés en tête (pour un shift de jour : les nuits de la veille et du jour même ; pour une nuit : les shifts de jour du même jour et du lendemain), puis tous les autres par ordre alphabétique. Les médecins sans login n'y figurent pas.
4. Réglez le nombre d'heures avec − et + : par demi-heure, au moins 0,5 h, au plus la durée du shift.
5. Touchez « Envoyer le don ». La bulle affiche « Demande envoyée » puis se ferme toute seule.

Votre collègue est prévenu dans l'app (jamais par e-mail) et répond dans « Échanges », onglet « Reçues », avec « Accepter » ou « Refuser ». Aucun admin n'a rien à valider. De votre côté, le don se suit dans l'onglet « Envoyées » ; tant qu'il est « En attente », touchez « Retirer » pour l'annuler.

Une fois le don accepté, vous avez −h et votre collègue +h dans les heures payées (page 2 de l'export PDF, réservée aux admins) ; ses heures reçues sont payées à son propre tarif, celui du jour du shift. Une petite mention −2 h ou +2 h apparaît sur le shift concerné dans le planning, pour vous et pour lui. Les heures données ne changent ni la pénibilité ni les statistiques d'équité : elles restent calculées sur le shift planifié.

Contrairement à un échange, un don reste possible après le shift (heures supplémentaires constatées après coup, par exemple), tant que le mois est « Publié » : une fois le mois « Clôturé », plus aucun don ne peut être créé. Si le shift change ensuite de titulaire, un don accepté reste valable : un admin peut l'annuler.`,
  },
  {
    id: 'conges-campagne',
    audience: 'all',
    q: 'Comment demander un congé pendant une campagne ?',
    a: `Quand les admins ouvrent une campagne de congés, un bandeau en haut de l'onglet « Mes congés » l'annonce, avec sa date limite. Touchez-le : le calendrier va au premier mois de la campagne. Ses mois ont un fond coloré.

1. Ouvrez « Mes congés » et choisissez le mois dans le calendrier.
2. Touchez la date de début, puis la date de fin. Pour un seul jour : « Ce jour seulement ».
3. Touchez « Demander ce congé » dans la bulle qui s'ouvre à côté de la date.

Dans le calendrier, un point marque les jours fériés et un cadre en pointillé les longs week-ends. La liste « Fériés et longs week-ends du mois », en dessous, dit pour chacun « ✓ possible » ou « ! plutôt votre tour ». C'est un conseil, rien n'est bloqué. Les médecins occasionnels ne voient pas ces repères.

Sous le calendrier, une ligne donne vos jours de congé validés sur l'année affichée, week-ends compris, et le total prévu si votre fiche est remplie : 42 jours pour un temps plein de 14 gardes par mois, au prorata sinon. C'est une information : elle ne bloque aucune demande.

Votre demande est « En attente » jusqu'à la décision d'un admin, qui n'est jamais prise avant la fin de la campagne : « Validé » ou « Refusé » (avec son commentaire éventuel). Elle apparaît dans la liste « Mes demandes ». Pour la retirer, touchez-la dans le calendrier, puis « Retirer la demande » : c'est possible tant qu'elle est en attente et que la campagne est encore ouverte.`,
  },
  {
    id: 'conges-derniere-minute',
    audience: 'all',
    q: 'Puis-je demander un congé hors campagne (à l’avance ou en dernière minute) ?',
    a: `Oui, pour des dates à venir (la date de début est aujourd'hui ou plus tard). Une date passée est refusée : « Cette date est passée. Choisissez une date à venir. »

La démarche est la même que pendant une campagne.

- À l'avance : pour un mois à venir qui n'a pas encore eu de campagne, la demande est normale. Quand la campagne de ce mois s'ouvre, votre demande y est reprise telle quelle : rien n'est supprimé, rien n'est à refaire. Un admin décide après la campagne.
- Dernière minute : si la date limite est passée, si la campagne est verrouillée, ou pour le mois en cours sans campagne. L'écran indique « Demande de dernière minute », et la demande porte l'étiquette « Dernière minute ».

Vous pouvez la retirer (« Retirer la demande ») tant qu'elle est en attente et que le congé n'a pas commencé.`,
  },
  {
    id: 'desiderata-campagne',
    audience: 'all',
    q: 'Comment indiquer des desiderata ?',
    a: `Les desiderata sont des souhaits : un jour ou une nuit où vous préférez ne pas travailler. Ce ne sont pas des congés.

1. Ouvrez « Mes congés ». Si deux modes sont proposés, choisissez « Desiderata » plutôt que « Congés ».
2. Touchez une date du calendrier.
3. Choisissez « Pas de jour », « Pas de nuit » ou « Ni jour ni nuit ».
4. Pour annuler, touchez la date puis « Retirer ».

Dans le calendrier, une zone hachurée est un moment où vous ne voulez pas travailler : en haut le jour, en bas la nuit. Si un compteur s'affiche au-dessus du calendrier, il donne le nombre de desiderata du mois et le maximum : un jour compte pour 1, une nuit pour 1.

Vous n'avez pas besoin d'attendre une campagne : vous pouvez poser vos desiderata à l'avance, pour tous les mois à venir. Quand une campagne s'ouvre, elle fixe seulement la date limite pour ses mois. Ce que vous avez déjà encodé reste en place et compte comme réponse.

Une fois la campagne clôturée, vous ne pouvez plus retirer ni modifier un desiderata de campagne : demandez à un admin.

Pendant une campagne de desiderata, les admins en tiennent compte en priorité : au moment de remplir le planning, votre desiderata s'affiche à côté de votre nom pour cette case. Ce n'est pas une garantie : l'admin décide.

Les admins voient aussi vos desiderata (de campagne ou de dernière minute) jour par jour dans le planning, sous la date, en mode « Modifier » : « Souhaite éviter » suivi des noms. Les autres médecins ne les voient pas.

Une fois le mois « Publié », « Mes congés » indique pour chacun de vos desiderata « ✓ respecté » (vous n'avez aucun shift de cette partie ce jour-là) ou « non respecté ».`,
  },
  {
    id: 'desiderata-derniere-minute',
    audience: 'all',
    q: 'Et les desiderata de dernière minute ?',
    a: `Un desiderata est « Desiderata de dernière minute » si la date limite de la campagne est passée, si la campagne est verrouillée, ou pour le mois en cours sans campagne.

C'est un simple signal pour l'admin : il le voit au moment de remplir le planning (« desiderata · dernière minute »), sans obligation pour lui. Il apparaît aussi sous la date dans « Souhaite éviter ». Vous pouvez le retirer tant que la date n'est pas passée.`,
  },
  {
    id: 'notifications',
    audience: 'all',
    q: 'Comment suis-je prévenu(e) ? Y a-t-il des e-mails ou des alertes sur le téléphone ?',
    a: `Non : les notifications sont uniquement dans l'app. Aucun e-mail, aucun SMS, aucune alerte sur l'écran verrouillé.

Une pastille s'affiche sur un onglet (« Planning », « Échanges », « Mes congés ») quand il y a du nouveau : mois publié, demande d'échange reçue, décision sur un congé, nouvelle campagne… Ouvrez l'onglet : la pastille disparaît. L'app se met à jour toutes les minutes et quand vous revenez dessus ; ouvrez-la de temps en temps.`,
  },
  {
    id: 'exporter-pdf',
    audience: 'all',
    q: 'Comment exporter ou partager le planning d’un mois en PDF ?',
    a: `1. Dans « Planning », affichez le mois voulu (il doit être publié).
2. Touchez l'icône de partage en haut à droite (le carré avec une flèche vers le haut). Un cercle tourne pendant que le PDF se prépare.
3. Sur iPhone, la fenêtre de partage s'ouvre : enregistrez le PDF dans Fichiers, envoyez-le par Mail ou WhatsApp, ou imprimez-le. Sur un ordinateur, le fichier Planning-AAAA-MM.pdf est simplement téléchargé.

Un mois « En préparation » ne s'exporte pas. Si vous fermez la fenêtre de partage sans rien choisir, il ne se passe rien. L'app n'envoie rien elle-même : le partage passe par votre téléphone.`,
  },

  // ───────────────────────────────────────── Pour les admins
  {
    id: 'admin-medecins',
    audience: 'admin',
    q: 'Comment ajouter un médecin ?',
    a: `1. « Gestion » › « Médecins », puis « Nouveau médecin ».
2. Renseignez « Prénom », « Nom », « Nom dans la grille » (court, tel qu'il s'affichera dans le planning), « E-mail », « Rôle » et « Date d'arrivée ».
3. Touchez « Créer ».

L'app génère un mot de passe provisoire et ne l'affiche qu'une seule fois : touchez « Copier » et transmettez-le au médecin. Il choisira le sien à sa première connexion.

Vous pouvez ensuite modifier sa fiche (couleur, jours fixes, rôle…) et enregistrer.`,
  },
  {
    id: 'admin-mdp',
    audience: 'admin',
    q: 'Un médecin a oublié son mot de passe : que faire ?',
    a: `« Gestion » › « Médecins », ouvrez sa fiche, puis touchez « Réinitialiser le mot de passe ». Un nouveau mot de passe provisoire s'affiche une seule fois : copiez-le et transmettez-le. Le médecin en choisit un nouveau dès sa connexion.

Votre propre rôle et votre propre login ne se modifient pas depuis cet écran.`,
  },
  {
    id: 'admin-externes',
    audience: 'admin',
    q: 'Comment gérer un médecin occasionnel ou extérieur ?',
    a: `Certains médecins ne font que des shifts occasionnels (un week-end de temps en temps) : ils ne doivent pas fausser les statistiques des autres. Dans « Gestion » › « Médecins », ouvrez la fiche du médecin, cochez « Médecin occasionnel », puis touchez « Enregistrer ». Le médecin garde son login, mais la mention « Hors statistiques » rappelle qu'il est écarté de toutes les statistiques : équité, congés, balance, cibles et moyennes. Décochez la case pour le remettre comme médecin classique. Dans la liste, il est rangé dans « Occasionnels ».

À la création, cochez « Médecin extérieur (sans login) » pour un médecin qui n'a ni e-mail ni mot de passe et n'utilise pas l'app (un remplaçant générique, par exemple). Il est lui aussi hors statistiques et rangé dans « Extérieurs ».

Dans la bulle de choix, ces médecins apparaissent à part, dans « Hors statistiques », sous les autres : vous pouvez les attribuer à une case comme les autres. Tout médecin qui a un login, occasionnel compris, peut participer aux échanges ; sans login, il ne le peut pas.

Pour les autres médecins, la même fiche demande le nombre de gardes prévu par mois (14 pour un temps plein). Il sert à calculer leurs jours de congé par an : 42 pour un temps plein, 30 pour 10 gardes, 21 pour 7. Le médecin voit alors ses jours validés sur ce total dans « Mes congés ».`,
  },
  {
    id: 'admin-tarifs',
    audience: 'admin',
    q: 'Comment encoder les tarifs horaires et obtenir les montants à verser ?',
    a: `1. « Gestion » › « Médecins », ouvrez la fiche du médecin (un médecin extérieur aussi), puis la section « Tarif horaire ».
2. Indiquez « Montant (€/h) » et « À partir du », puis touchez « Ajouter ce tarif ». Pour une augmentation, ajoutez un nouveau tarif avec sa date de début : l'ancien reste dans l'historique, du plus récent au plus ancien.
3. Une ligne encodée par erreur se retire avec « Supprimer ».

Seuls les administrateurs voient et modifient les tarifs ; les autres médecins n'y ont pas accès.

Quand vous exportez un mois publié, le PDF compte une 2e page réservée aux administrateurs : pour chaque médecin ayant au moins un shift (occasionnels et extérieurs compris), le nombre de shifts, les heures (durées réelles : 12 h pour un shift de jour, 9 h pour le X, et pour une nuit de 11 h à 13 h selon le jour : 13 h la nuit du vendredi, 11 h celle du dimanche, 12 h en général), le tarif et le « Montant à verser », puis le total. Le tarif d'un shift est celui en vigueur le jour du shift. Il n'y a pas de majoration de nuit, de week-end ni de jour férié. Si un médecin n'a pas de tarif pour un de ses shifts, « tarif manquant » remplace le montant, et le total n'est pas calculé.

Les dons d'heures acceptés entre collègues y figurent aussi : la colonne « Dont dons » donne les heures reçues et données, et un tableau détaille chaque don sous la liste (voir la fiche sur les dons d'heures).`,
  },
  {
    id: 'admin-dons-heures',
    audience: 'admin',
    q: 'Comment voir ou annuler un don d’heures ?',
    a: `Les dons d'heures entre collègues ne demandent aucune validation d'admin. Vous voyez pourtant tous les dons : « Échanges » › « Historique » les liste (en attente, acceptés, refusés ou annulés), et le journal garde chaque étape.

Pour corriger, touchez « Annuler » sur un don en attente ou accepté, puis « Annuler le don » : les heures ne sont plus retirées au donneur ni ajoutées au receveur. Les deux sont prévenus dans l'app. Sur un mois clôturé, le mois est alors marqué comme corrigé après clôture.

Dans l'export PDF d'un mois, la page 2 (heures et montants) tient compte des dons acceptés : la colonne « Dont dons » indique les heures reçues et données de chacun, et un tableau en dessous détaille chaque don (date, shift, de qui à qui, heures) avec le total. Les heures reçues sont payées au tarif du receveur le jour du shift ; elles ne changent ni la pénibilité ni les statistiques.`,
  },
  {
    id: 'admin-depart',
    audience: 'admin',
    q: 'Comment gérer le départ d’un médecin, et peut-on le supprimer ?',
    a: `Ouvrez sa fiche dans « Gestion » › « Médecins ». Sa fiche et son historique sont toujours conservés.

- Médecin avec login : touchez « Supprimer le login », indiquez la « Date de départ », puis « Confirmer la suppression ». Son accès à l'app est retiré, il passe dans le groupe « Partis » et n'est plus proposé après cette date.
- Médecin sans login (extérieur) : touchez « Marquer comme parti », indiquez la « Date de départ », puis « Confirmer le départ ».
- « Supprimer définitivement » : possible seulement si le médecin n'a aucun historique (shifts, congés, échanges, dons d'heures, alertes). L'action est irréversible. Sinon, utilisez l'une des deux options précédentes.`,
  },
  {
    id: 'admin-remplir',
    audience: 'admin',
    q: 'Comment remplir un mois ?',
    a: `1. Ouvrez « Planning », choisissez le mois, puis touchez « Modifier » en haut à droite.
2. Touchez une case : une bulle de choix s'ouvre juste à côté.
3. Choisissez un médecin dans la bulle. « Laisser vide » vide la case.
4. Continuez case par case. Chaque choix est enregistré tout de suite.
5. Touchez « Terminé » pour quitter ce mode.

Au-dessus de la grille, la section « Fériés à venir » aide à répartir les fériés des trois prochains mois : elle rappelle qui les a faits l'an dernier et suggère un médecin, d'après le nombre de fériés déjà faits sur les 12 derniers mois glissants, mois affiché compris (au démarrage, depuis le début des statistiques). Chaque férié y est précédé de sa médaille (Or, Argent ou Bronze).`,
  },
  {
    id: 'admin-equilibrer',
    audience: 'admin',
    q: 'Comment équilibrer un mois, pas à pas ?',
    a: `1. En mode « Modifier », remplissez le mois : touchez une case, choisissez un médecin dans la bulle.
2. Sous la grille, lisez « Vers où on va » : les médecins les plus éloignés de leur part sont en haut. Commencez par le haut ; chaque ligne dit quoi faire (« lui en donner moins » ou « lui en donner plus »).
3. Pour les nuits : quand le mois est complet, choisissez « Nuits » dans l'interrupteur « Excès ». Une case mauve est une nuit d'un médecin qui en a trop ; une case bleue est un shift d'un médecin à qui il en manque. Échangez : donnez la case mauve au médecin bleu, et une case bleue au médecin mauve.
4. Faites de même avec « Week-ends » (écart en heures réelles, plafonnées au temps plein), puis avec « Pénibilité ».
5. Vérifiez la ligne « Ce mois-ci : » de chaque médecin : en vert, le mois le rapproche de sa cible ; en rouge, il l'en éloigne.

Inutile de tout corriger en un seul mois : l'équilibre se fait sur 12 mois, un peu chaque mois. Rien n'est bloquant.`,
  },
  {
    id: 'admin-suggestions',
    audience: 'admin',
    q: 'Dans quel ordre la bulle présente-t-elle les médecins ?',
    a: `La bulle ne fait pas de suggestion : elle présente tous les médecins par ordre alphabétique, puis les médecins « Hors statistiques » à part. C'est vous qui choisissez.

Une seule exception, pour les 24 heures : sur une case de nuit, le médecin déjà encodé le même jour sur le shift de jour correspondant est proposé en tête. Le J1 est proposé en tête du N1, le J2 en tête du N2, y compris pour un médecin « Hors statistiques ». Le X n'a pas de nuit correspondante.

Sur une case de long week-end (le week-end collé à un férié qui tombe un vendredi ou un lundi), l'ordre change : l'exception des 24 heures reste tout en haut, puis le groupe « Hors statistiques » passe avant les médecins comptés, pour penser d'abord à eux. Viennent ensuite les médecins comptés qui ont déjà au moins un shift dans le même bloc de long week-end, dans le groupe « Déjà ce long week-end » (étiquette 🏖 déjà ce long week-end) : un long week-end travaillé ne compte qu'une fois, mieux vaut donc leur donner d'autres shifts du bloc, ou au contraire les ménager. Enfin les autres médecins comptés, avec une étiquette comme 🏖 2 libres : le nombre de longs week-ends où ils n'ont eu aucun shift sur les 12 derniers mois glissants. Voir la question sur les longs week-ends libres.

Des étiquettes à côté des noms préviennent d'un obstacle, sans changer l'ordre : « congé » (congé validé), « desiderata », « déjà ce jour » (un autre shift le même jour). L'étiquette « desiderata · dernière minute », en ambre, est un simple signal. Un médecin qui a un desiderata sur la case reste à sa place alphabétique, mais son nom est estompé : il reste choisissable, et l'étiquette « desiderata » dit pourquoi.

Les mentions (hors période), pas encore arrivé et parti concernent les dates hors de la présence du médecin. Vous pouvez toujours choisir qui vous voulez.`,
  },
  {
    id: 'admin-vers-ou-on-va',
    audience: 'admin',
    q: 'Que montre le tableau « Vers où on va » ?',
    a: `Sous la grille, en mode « Modifier », il dit pour chaque médecin quoi faire, en nombre de shifts. Il compte sur les 12 derniers mois glissants, mois affiché compris ; au démarrage, depuis le début des statistiques. Il n'y a pas de remise à zéro en janvier : chaque férié et chaque saison sont comptés une seule fois. Pour « Nuits », une phrase donne l'écart :
- « ✓ juste » : l'écart ne dépasse pas 1 shift ;
- 2 de trop (par exemple), avec « lui en donner moins » ;
- il en manque 4 (par exemple), avec « lui en donner plus ».

« Week-ends » se compte en heures réelles (un X vaut 9 h, la nuit du dimanche 11 h, celle du vendredi 13 h ; les dons d'heures ne comptent pas). La cible d'un médecin est sa part des heures de week-end de l'équipe, proportionnelle à ses heures travaillées sur les 12 mois, plafonnées à un temps plein de 168 h par mois de présence (un médecin arrivé en cours de route n'est compté que pour ses mois de présence) : travailler au-delà d'un temps plein ne donne pas de week-ends en plus. La phrase donne l'écart en heures :
- « ✓ juste » : l'écart ne dépasse pas 12 h (un shift) ;
- 24 h de trop (≈ 2 shifts), avec « lui en donner moins » ;
- il en manque 36 h (≈ 3 shifts), avec « lui en donner plus ».
À droite, en petit, les heures de week-end faites et la cible (par exemple 96 h · cible 72 h), sans pourcentage.

Pour « Pénibilité », seuls des mots : « ✓ juste », « un peu trop de shifts lourds », « beaucoup trop de shifts lourds » (« lui en donner des plus légers »), ou « pas assez de shifts lourds » (« il peut en prendre des plus lourds »). Pour « Nuits », à droite, en petit, le pourcentage du médecin et la cible (par exemple 52 % · cible 42 %) ; pour la pénibilité, sa valeur et la cible 1,00 (par exemple 1,08 · cible 1,00).

Une ligne « Fériés » donne les points du médecin sur 12 mois et la part de l'équipe, avec les mêmes mots (« ✓ juste » jusqu'à 2 points d'écart).

Une ligne « Longs week-ends » compte ses longs week-ends libres sur 12 mois et les compare à la moyenne du staff : « ✓ juste » si l'écart est de moins de 1, sinon le nombre de libres en trop (« à faire travailler ») ou qui manquent (« à laisser libre »). Elle compte dans le regroupement des médecins dans la cible.

Une ligne « Ce mois-ci : » dit si le mois rapproche le médecin de la cible (en vert) ou l'en éloigne (en rouge). Un médecin sans aucun shift affiche « pas encore d'historique ». Les médecins déjà dans la cible sont regroupés dans une ligne repliée (par exemple : ✓ 3 médecins sont dans la cible).

Pour un mois antérieur à la date de début des statistiques, le tableau affiche « Statistiques à partir du » suivi de la date, au lieu des chiffres.`,
  },
  {
    id: 'admin-feries-medailles',
    audience: 'admin',
    q: 'Fériés en médailles et rotation de Noël',
    a: `Chaque férié a une médaille, qui dépend de la date et de la partie (jour ou nuit). Elle donne des points par shift tenu (de jour, de nuit ou au X, qui est un shift de jour) :
- 🥇 Or, 3 points : Noël (25/12) et Nouvel An (01/01), de jour comme de nuit, et la nuit des réveillons du 24 et du 31 décembre ;
- 🥈 Argent, 2 points : le jour des réveillons du 24 et du 31 décembre, lundi de Pâques, 1er mai, Ascension, lundi de Pentecôte, 21 juillet, 15 août ;
- 🥉 Bronze, 1 point : 1er et 11 novembre, et tout férié ajouté à la main dans « Réglages ».

Les points sont des chiffres ronds : la valeur de la médaille correspond à 24 h, un shift de jour ou de nuit en rapporte la moitié, même quand la nuit fait réellement 11 ou 13 h. Un shift de jour le 25 décembre vaut 1,5 point, le jour et la nuit ensemble 3 points ; un X de 9 h le 1er mai vaut 0,75 point (9 h sur 24) ; le 24 décembre, un jour (Argent) et une nuit (Or) font 1 + 1,5 = 2,5 points. Un médecin qui ne fait que des shifts de 12 h doit donc faire des fériés plus souvent que celui qui prend le jour et la nuit : c'est voulu. L'écart « ✓ juste » reste de 2 points.

Dans « Vers où on va », la ligne « Fériés » compare les points de chaque médecin, sur les 12 derniers mois glissants, à la part de l'équipe : la moyenne des médecins comptés actifs dans le mois affiché. Il n'y a pas de prorata de la présence : un nouveau arrive à 0 et rattrape, c'est voulu. L'écart est « ✓ juste » jusqu'à 2 points (moins d'un Or) ; au-delà, la ligne dit combien de points en trop ou en moins. Elle compte dans le regroupement des médecins dans la cible.

Dans « Fériés à venir », chaque férié porte sa médaille. Pour les 24/12, 25/12, 31/12 et 01/01, la suggestion est la même pour le jour et la nuit, avec la mention « idéalement en 24 h » : mieux vaut un seul médecin pour les deux. Cette suggestion suit la rotation : d'abord celui qui ne l'a jamais fait ce jour-là, puis celui dont le dernier shift ce jour-là est le plus ancien, puis, à égalité, celui qui a le moins de points sur 12 mois. L'historique remonte avant le début des statistiques (seules les dates Or sont relues).

Dans « Statistiques », l'onglet « Médailles » montre, pour l'année choisie, chaque médecin et chaque férié (la médaille et J, N ou X dans la case), ses points de l'année et des 12 mois, la part et l'écart, et son dernier Noël et dernier Nouvel An. Les médecins « Hors statistiques » ont leur section à part : jamais classés, leurs points n'entrent pas dans la part. Une ligne en bas dit combien de shifts de férié ils ont pris. La colonne « Longs week-ends libres » donne, pour chaque médecin compté, ses longs week-ends libres sur 12 mois (la moyenne est en tête de colonne) ; pour les « Hors statistiques », la colonne « Shifts de long week-end » dit combien de shifts de long week-end ils ont pris.

Chaque médecin compté voit pour lui seul la carte « Avant de poser vos congés » : voir la question sur l'équilibre entre nous.`,
  },
  {
    id: 'admin-longs-weekends',
    audience: 'admin',
    q: 'Longs week-ends libres : comment ça se compte ?',
    a: `Un long week-end est un week-end collé à un férié qui tombe un vendredi ou un lundi, comme pour le coefficient « Long week-end ». Le bloc comprend :
- férié le lundi : la nuit du vendredi, le samedi, le dimanche (nuit comprise) et le lundi entier, nuit comprise ;
- férié le vendredi : le vendredi entier (nuit comprise), le samedi et le dimanche (nuit comprise).
Les réveillons du 24 et du 31 décembre et les fériés ajoutés à la main comptent comme fériés ici, exactement comme pour le coefficient. Un férié un samedi, un dimanche ou en semaine ne fait pas de bloc.

Un médecin est libre s'il n'a aucun shift dans tout le bloc, quelle qu'en soit la raison. On compte ses longs week-ends libres sur les 12 derniers mois glissants, mois affiché compris, et on les compare à la moyenne des médecins comptés actifs dans ce mois. Il n'y a pas de prorata de la présence : un nouveau arrive à 0 et rattrape, c'est voulu. Seuls les blocs dont toutes les cases ont un médecin sont comptés : un long week-end pas encore rempli, ou dans un mois non publié, rendrait tout le monde libre. L'écart est « ✓ juste » en dessous de 1 ; au-delà, la ligne dit combien de libres en trop (« à faire travailler ») ou combien il en manque (« à laisser libre »). Rien n'est bloquant, et le coefficient du long week-end ne change pas.

Où le voir :
- dans « Vers où on va », la ligne « Longs week-ends » ;
- toujours dans « Vers où on va », sous la légende, une ligne 🏖 par long week-end dont le férié tombe dans le mois affiché, par exemple Lundi de Pâques : 3 médecins du staff concernés : le nombre de médecins comptés ayant au moins un shift dans le bloc, même s'il n'est pas encore entièrement rempli ;
- dans la bulle d'une case de long week-end, avec l'étiquette 🏖 N libres, ou 🏖 déjà ce long week-end (voir la question sur l'ordre de la bulle) ;
- à la validation d'un congé qui touche un long week-end ;
- dans « Statistiques » › « Médailles », la colonne « Longs week-ends libres » ;
- chaque médecin compté voit sa ligne sur la carte « Avant de poser vos congés ».`,
  },
  {
    id: 'admin-cibles',
    audience: 'admin',
    q: 'D’où viennent les cibles (nuits, week-ends, pénibilité 1,00) ?',
    a: `Une cible est la moyenne réelle des médecins comptés sur les 12 derniers mois glissants, mois affiché compris (au démarrage, depuis le début des statistiques) : l'ensemble de leurs shifts, pondéré par les heures, avec les durées réelles des shifts (nuit du vendredi 13 h, nuit du dimanche 11 h…) et les coefficients de « Réglages ». Les shifts des médecins occasionnels et extérieurs sont laissés de côté, pour que l'équilibre se fasse entre les collègues comptés. Les écarts des médecins comptés s'annulent donc à peu près.

Par exemple :
- « Nuits » : 42 % des heures des médecins comptés sont des heures de nuit ;
- « Week-ends » : en heures réelles, la part de chacun est proportionnelle à son temps de travail, jusqu'à un temps plein de 168 h par mois de présence. Par exemple, avec 600 h de week-end à répartir entre trois médecins de même temps plein, la cible est de 200 h chacun ; un mi-temps a la moitié de la cible d'un temps plein, et un médecin à 210 h par mois la même que celui à 168 h ;
- « Pénibilité » : 1,00, toujours. La pénibilité est le coefficient moyen de vos heures divisé par le coefficient moyen des médecins comptés sur la période : au-dessus de 1, vos heures sont plus lourdes que la moyenne ; 1,08 = 8 % de plus.

Un médecin qui reçoit sa part équitable se retrouve donc près de ces trois chiffres. Ils varient un peu au fil des shifts remplis ; les chiffres du moment sont affichés dans le titre du tableau.

Les seuils de couleur (« Seuils de couleur » dans « Réglages ») fixent l'écart à partir duquel un médecin n'est plus « dans la cible » : seulement des indicateurs, rien ne se bloque.`,
  },
  {
    id: 'admin-exces',
    audience: 'admin',
    q: 'À quoi sert l’interrupteur « Excès » ?',
    a: `Au-dessus de la grille, en mode « Modifier », « Excès » colore les cases en dégradé. Choisissez un indicateur : « Aucun », « Week-ends », « Nuits » ou « Pénibilité ». Les couleurs sont les mêmes pour les trois : du mauve / bordeaux quand un médecin en a trop (plus c'est foncé, plus il en a trop), du bleu quand il lui en manque (plus c'est foncé, plus il en manque). Un médecin dans la cible n'a aucune couleur. Pour les nuits, le niveau suit l'écart en shifts, le même que dans « Vers où on va » : 2 d'écart = pâle, 3 ou 4 = moyen, 5 ou plus = foncé ; pour les week-ends, il suit l'écart en heures réelles (cible plafonnée au temps plein) : plus de 12 h d'écart = pâle, 36 h ou plus = moyen, 60 h ou plus = foncé ; pour la pénibilité, il suit les seuils de pénibilité (« Seuils de couleur » dans « Réglages »), sur l'échelle où 1,00 est la part équitable (0,05 = 5 % d'écart).

Sont colorées les cases qu'on pourrait échanger : en mauve, les shifts du mois concernés par l'indicateur (week-end, nuit, shift lourd) d'un médecin qui en a trop ; en bleu, les autres shifts du mois (semaine, jour, shift léger) d'un médecin à qui il en manque. Les médecins occasionnels et extérieurs ne sont jamais colorés. Les niveaux se calculent sur les 12 derniers mois glissants, mois affiché compris (au démarrage, depuis le début des statistiques), comme dans « Vers où on va » ; seules les cases du mois affiché sont colorées. Quand un indicateur est choisi, dans « Vers où on va », les trois médecins les plus en trop passent en tête, et un petit rond de la couleur du médecin s'affiche à côté de son nom. Une légende s'affiche sous l'interrupteur.

Il reste grisé (« Disponible quand le mois est complet ») tant que toutes les cases du mois ne sont pas remplies, et il est absent pour un mois antérieur à la date de début des statistiques. Quand il est actif, la mise en avant des médecins est suspendue.`,
  },
  {
    id: 'admin-publier',
    audience: 'admin',
    q: 'Comment publier, clôturer ou rouvrir un mois ?',
    a: `En mode « Modifier », les boutons dépendent du statut du mois :
- « En préparation » : « Publier le mois ». Le mois devient visible pour tous et les échanges s'ouvrent.
- « Publié » : « Clôturer le mois » (après confirmation : le mois est figé, en lecture seule pour tous, plus d'échanges) ou « Repasser en préparation ».
- « Clôturé » : plus aucun bouton de statut.

« Repasser en préparation » est bloqué tant que des échanges ont été conclus sur ce mois : annulez-les d'abord (« Échanges » › « Historique »). Un mois clôturé peut encore être corrigé par un admin : il passe alors à « Corrigé après clôture ».`,
  },
  {
    id: 'admin-campagnes',
    audience: 'admin',
    q: 'Comment ouvrir une campagne de congés ou de desiderata ?',
    a: `1. « Gestion » › « Congés et campagnes », section « Campagnes ».
2. Touchez « Nouvelle campagne ».
3. Choisissez le « Type » (congés ou desiderata), la « Date limite », le « Premier mois » et le « Dernier mois ».
4. Touchez « Ouvrir la campagne ». Une campagne ne peut pas commencer dans un mois déjà passé : vérifiez l'année.

Les congés en attente et les desiderata déjà encodés à l'avance pour ces mois restent en place et rejoignent la campagne.

Les médecins voient la campagne dans « Mes congés ». Quand la période de saisie est finie, touchez « Verrouiller » ; « Rouvrir » remet la campagne en route.

Sous chaque campagne de desiderata, une synthèse indique combien de médecins ont répondu (par exemple 6 médecins sur 8 ont répondu · pas encore : Alba, Kenzo). Sont attendus les médecins comptés avec un login, en poste pendant les mois de la campagne ; les médecins occasionnels et extérieurs ne le sont pas. Avoir répondu, c'est avoir posé au moins un desiderata dans cette campagne : un médecin qui n'a rien à signaler apparaît donc aussi dans « pas encore ». La ligne « Desiderata respectés dans le planning » donne le nombre de desiderata de la campagne respectés (le médecin n'a aucun shift de cette partie ce jour-là), parmi ceux des mois « Publié » ou « Clôturé ». Touchez-la pour voir les autres : date, médecin, partie et shift tenu malgré le desiderata.`,
  },
  {
    id: 'admin-conges-valider',
    audience: 'admin',
    q: 'Comment valider ou refuser des congés ?',
    a: `« Gestion » › « Congés et campagnes », plus bas : la section « Validation des congés ». Choisissez le mois ; la liste « Demandes en attente » en donne le détail, avec les jours déjà validés et les absents par jour.

Pour chaque demande, ajoutez si vous voulez un « Commentaire (facultatif) », puis touchez « Valider » ou « Refuser ». Ces boutons n'apparaissent qu'à la fin de la campagne (date limite passée ou campagne verrouillée) ; avant, une ligne ⏳ dit ce qu'on attend. Le médecin voit la décision dans « Mes congés ». Les demandes de dernière minute portent l'étiquette « Dernière minute ».

Si la demande touche un long week-end, une ligne 🏖 dit combien de longs week-ends libres le médecin a déjà eus sur 12 mois, avec la moyenne de l'équipe : un repère pour décider, rien n'est bloquant (voir la question sur les longs week-ends libres).

Un congé validé ne vide pas le planning : si le médecin a déjà un shift ce jour-là, une alerte vous le signale (« Shift pendant un congé validé »). Pour annuler un congé validé, utilisez « Annuler » dans la liste « Congés validés » : il reste dans l'historique, marqué annulé.`,
  },
  {
    id: 'admin-conge-encoder',
    audience: 'admin',
    q: 'Comment encoder un congé déjà accordé ?',
    a: `En bas de « Gestion » › « Congés et campagnes », section « Encoder un congé validé » :
1. Choisissez le « Médecin ».
2. Indiquez les dates « Du » et « Au ».
3. Touchez « Encoder le congé ».

Le congé est validé tout de suite, sans passer par une demande.`,
  },
  {
    id: 'admin-derniere-minute',
    audience: 'admin',
    q: 'Comment traiter les demandes de dernière minute ?',
    a: `- Les congés de dernière minute arrivent dans « Demandes en attente » (« Gestion » › « Congés et campagnes »), avec l'étiquette « Dernière minute ». Validez ou refusez comme les autres.
- Les desiderata de dernière minute n'ont rien à valider : ils s'affichent dans la bulle de choix sous la forme « desiderata · dernière minute », en couleur ambre. C'est un signal pour vous, sans obligation.`,
  },
  {
    id: 'admin-alertes',
    audience: 'admin',
    q: 'Que faire des alertes ?',
    a: `« Gestion » › « Alertes » liste les points à contrôler :
- « Deux shifts de jour le même jour » ;
- « Deux shifts de nuit la même nuit » ;
- « Nuit suivie d'un shift de jour le lendemain » ;
- « Shift pendant un congé validé » ;
- « Shift sur un desiderata ».

Touchez « Voir dans le planning » pour corriger la case, ou « Retirer » (avec un commentaire facultatif) si l'alerte est acceptée : elle disparaît de la grille. Une alerte ne bloque jamais rien. La pastille de l'onglet « Gestion » reste affichée tant que des alertes ne sont pas traitées ; elle ne disparaît pas quand vous ouvrez l'onglet.`,
  },
  {
    id: 'admin-stats',
    audience: 'admin',
    q: 'Que montrent les statistiques ?',
    a: `« Gestion » › « Statistiques » compte les mois publiés et clôturés, en heures prestées. Quatre onglets :
- « Équité » : pour chaque médecin, « Nuits », « Week-ends », « Fériés » et « Pénibilité » comparés au « Groupe », avec le choix de l'« Année » et de la « Vue » (« Année en cours », « Moyenne par mois », « Comparaison année précédente ») ; touchez un médecin pour sa fiche ;
- « Congés » : congés validés, vacances scolaires et demandes refusées ;
- « Médailles » : les fériés de l'année, médecin par médecin (voir la question sur les médailles) ;
- « Fériés à venir ».

Les médecins occasionnels et extérieurs (« Hors statistiques ») n'y figurent pas et n'entrent dans aucune moyenne.\n\nLes couleurs sont des indicateurs : elles ne bloquent rien.`,
  },
  {
    id: 'admin-stats-debut',
    audience: 'admin',
    q: 'À quoi sert la date de début des statistiques ?',
    a: `Dans « Gestion » › « Réglages », « Début des statistiques » fixe la date à partir de laquelle les shifts comptent. Les shifts plus anciens restent visibles dans le planning, mais ne comptent dans aucune statistique ni moyenne.

Pour un mois antérieur à cette date, le tableau « Vers où on va » n'a pas de cibles, et l'interrupteur « Excès » est absent.`,
  },
  {
    id: 'admin-reglages',
    audience: 'admin',
    q: 'Que contiennent les réglages ?',
    a: `« Gestion » › « Réglages » :
- « Durées des shifts » : les heures du X ; les jours durent toujours 12 h et les nuits suivent la règle expliquée juste dessous (nuit du vendredi 13 h, nuit du dimanche 11 h, 12 h les autres nuits ; un jour commence à 9 h le week-end et un jour férié officiel, pas les réveillons du 24/12 et du 31/12). Ces durées sont utilisées par toutes les statistiques et par la page 2 du PDF ;
- « Coefficients de pénibilité » : le plus élevé des coefficients applicables à un shift est retenu. « Long week-end » (1,75 par défaut) s'applique au week-end collé à un jour férié tombant un vendredi ou un lundi : le vendredi soir, le samedi et le dimanche pour un lundi férié ; le samedi et le dimanche pour un vendredi férié. Le jour férié lui-même garde son coefficient « Jour férié » ;
- « Jours fériés » : retirer ou ajouter une date ;
- « Vacances scolaires » : pour les statistiques de congés ;
- « Seuils de couleur » : à partir de quel écart une valeur est colorée en orange ou en rouge (pour la pénibilité, sur l'échelle où 1,00 est la part équitable : 0,05 = 5 %) ;
- « Début des statistiques ».

Chaque modification est enregistrée (« Enregistré »).`,
  },
  {
    id: 'admin-journal',
    audience: 'admin',
    q: 'Où voir qui a modifié quoi (journal) ?',
    a: `« Gestion » › « Journal et export » liste les modifications, de la plus récente à la plus ancienne : shifts, médecins, mois, échanges, congés, réglages… Filtrez par « Mois », par « Médecin » et par « Type », et naviguez avec « Plus ancien » et « Plus récent ».`,
  },
  {
    id: 'admin-export',
    audience: 'admin',
    q: 'Comment exporter les données vers Excel ?',
    a: `« Gestion » › « Journal et export », puis touchez « Tout exporter ». L'app prépare un classeur Excel avec l'ensemble des données (médecins, planning, congés, échanges…) et le télécharge sur votre appareil.`,
  },
  {
    id: 'admin-sauvegarde',
    audience: 'admin',
    q: 'Les données sont-elles sauvegardées ?',
    a: `Si la sauvegarde a été mise en place, une copie complète des données (Excel, CSV et JSON) est enregistrée chaque nuit, automatiquement, dans un dépôt privé : il n'y a rien à faire dans l'app. Si vous constatez un jour qu'aucune nouvelle copie n'a été enregistrée, prévenez la personne qui gère la mise en ligne.

L'export « Tout exporter » reste utile pour garder une copie à un moment précis.`,
  },
]
