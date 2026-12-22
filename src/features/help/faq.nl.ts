/**
 * Hulp in het Nederlands (Vlaams, aanspreekvorm « u » zoals in `src/i18n/nl.ts`). Elk schermlabel tussen "…"
 * wordt in `HelpPage.test.tsx` getoetst aan `src/i18n/nl.ts`. Zelfde `id`'s, in dezelfde volgorde, als `faq.fr.ts`.
 * `a`: alinea's gescheiden door een lege regel; "- " voor een lijst, "1. " voor stappen.
 */
import type { FaqEntry } from './faq.fr'

export const FAQ: FaqEntry[] = [
  // ───────────────────────────────────────── Voor iedereen
  {
    id: 'connexion',
    audience: 'all',
    q: 'Hoe meld ik me aan?',
    a: `1. Open de app en vul uw "E-mailadres" en uw "Wachtwoord" in.
2. Tik op "Aanmelden".
3. Bij de eerste aanmelding vraagt de app u een persoonlijk wachtwoord te kiezen (minstens 8 tekens): voer het twee keer in.

Uw login en uw tijdelijk wachtwoord krijgt u van een admin. Toegelaten artsen, aangemaakt zonder login, hebben geen login: ze staan wel in de planning, maar gebruiken de app niet. Een occasionele arts heeft wel een login, zoals de anderen.`,
  },
  {
    id: 'mot-de-passe-oublie',
    audience: 'all',
    q: 'Ik ben mijn wachtwoord vergeten, wat nu?',
    a: `Vraag het aan een admin: de app kan u geen link per e-mail sturen. De admin geeft u een nieuw tijdelijk wachtwoord.

Meld u aan met dat tijdelijk wachtwoord: de app vraagt meteen om een nieuw, persoonlijk wachtwoord te kiezen.`,
  },
  {
    id: 'mot-de-passe-changer',
    audience: 'all',
    q: 'Kan ik mijn wachtwoord wijzigen?',
    a: `U kiest het zelf bij de eerste aanmelding, of net na een reset. De app heeft geen scherm om het daarna nog te wijzigen: wilt u een ander wachtwoord, vraag dan aan een admin om het opnieuw in te stellen en kies bij de volgende aanmelding een nieuw.`,
  },
  {
    id: 'langue',
    audience: 'all',
    q: 'Hoe wijzig ik de taal (Frans / Nederlands)?',
    a: `- Op de gsm: tik op FR of NL, bovenaan het scherm, naast het vraagteken.
- Op de computer: FR | NL staat onderaan in de linkerkolom.

De taal verandert meteen en de app onthoudt uw keuze op dit toestel. Bij de eerste start neemt de app de taal van uw gsm (Nederlands of anders Frans).`,
  },
  {
    id: 'installer-iphone',
    audience: 'all',
    q: 'Hoe zet ik de app op het beginscherm van mijn iPhone?',
    a: `1. Open het adres van de app in Safari.
2. Tik op "Deel" (het vierkantje met een pijl naar boven).
3. Scrol naar beneden en tik op "Zet op beginscherm".
4. Tik op "Voeg toe".

Er verschijnt een icoon "Wacht" tussen uw andere apps. De app opent op volledig scherm, zoals een gewone app, en u blijft aangemeld.`,
  },
  {
    id: 'installer-android',
    audience: 'all',
    q: 'Hoe installeer ik de app op een Android-gsm?',
    a: `1. Open het adres van de app in Chrome.
2. Open het menu van Chrome (de drie puntjes).
3. Tik op "App installeren" of "Toevoegen aan startscherm".

Het icoon "Wacht" verschijnt tussen uw andere apps.`,
  },
  {
    id: 'planning-lire',
    audience: 'all',
    q: 'Hoe lees ik de planning?',
    a: `Het tabblad "Planning" toont één maand, met één dag per rij. Elke dag heeft vijf vakjes:
- "Shift 1" en "Shift 2", elk met een dagshift en een nachtshift ("dag · nacht"): D1 en N1, D2 en N2;
- "X-shift": de X-shift, één per dag.

Elk vakje toont de naam van de arts, in zijn of haar kleur. Weekends en feestdagen zijn aangeduid in het rooster. Heeft een arts die dag goedgekeurd verlof, dan staat dat in het rooster ("Met verlof"). Een vakje zonder naam is leeg.

Een klein rood uitroepteken ! in een vakje wijst op een melding om te controleren: bijvoorbeeld twee shifts op dezelfde dag voor één persoon, of een shift tijdens verlof. Alleen admins behandelen die; u hoeft niets te doen.`,
  },
  {
    id: 'planning-mes-shifts',
    audience: 'all',
    q: 'Hoe vind ik mijn shifts terug, of die van een collega?',
    a: `Bij het openen worden uw eigen shifts benadrukt: ze vallen op, de andere vervagen.

- Tik op een naam in het rooster om ook die arts te markeren. Een balk onderaan het scherm toont wie gemarkeerd is, elk met een bolletje in zijn of haar kleur en de naam.
- Tik op een naam in die balk om hem weg te nemen, of op "Alles wissen" om alles weg te nemen.`,
  },
  {
    id: 'planning-mois',
    audience: 'all',
    q: 'Hoe ga ik naar een andere maand? Waarom is een maand leeg?',
    a: `Gebruik de pijltjes naast de titel, of veeg met uw vinger naar links of rechts over het rooster. "Vandaag" brengt u terug naar de huidige maand.

De status van de maand staat onder de titel: "In voorbereiding", "Gepubliceerd", "Afgesloten" of "Gecorrigeerd na afsluiting". Zolang een maand in voorbereiding is, zien alleen admins ze: u leest dan "Deze maand is nog niet gepubliceerd". Ze verschijnt zodra ze gepubliceerd is. Ook een gepubliceerde maand die nog niet ingevuld is, kan leeg lijken: de vakjes hebben dan nog geen naam.`,
  },
  {
    id: 'equilibrage-simple',
    audience: 'all',
    q: 'Hoe zorgt de app voor evenwicht in de shifts tussen ons?',
    a: `De app maakt de planning niet zelf: de admins vullen ze in. Ze toont hun, per arts, of hij meer of minder dan zijn deel van nachten, weekends, zware shifts en feestdagen heeft gehad.

Uw deel is het gemiddelde van uw getelde collega's: we vergelijken ons onder elkaar, niet met een vast cijfer. De periode zijn de laatste 12 rollende maanden, maand na maand: er is geen herstart in januari.

Bijvoorbeeld: als een collega gemiddeld 10 nachten over 12 maanden heeft, heeft dr. A met 13 nachten er 3 te veel, en dr. B met 7 er 3 te weinig. De admins houden daar rekening mee bij het invullen van de volgende maanden: A krijgt er minder, B meer. Occasionele en externe artsen worden niet geteld. Niets is bindend: het zijn ijkpunten om te beslissen, geen regels.

Weekends worden in werkelijke uren geteld, niet in aantal shifts: een X (9 u) weegt 9 u, een zondagnacht 11 u, een vrijdagnacht 13 u. Uw deel van de weekends is evenredig met uw werktijd, tot een voltijds (14 shifts van 12 u, dus 168 u per maand): wie meer dan voltijds werkt, krijgt er geen weekends bij, en een halftijdse heeft de helft van het deel van een voltijdse. Tot 12 u verschil (één shift) is het "✓ juist".

Feestdagen tellen in medailles. Elke shift op een feestdag levert punten op, overdag, 's nachts en als X (de X is een dagshift). De waarde van de medaille komt overeen met 24 u aanwezigheid; een dag- of nachtshift levert de helft op, dag + nacht alle punten (een dagshift van 12 u op 25 december is 1,5 punt waard, dag en nacht samen 3 punten):
- 🥇 Goud, 3 punten: Kerstmis en Nieuwjaar, overdag en 's nachts, en de nacht van de avonden van 24 en 31 december;
- 🥈 Zilver, 2 punten: de dag van de avonden van 24 en 31 december, Paasmaandag, 1 mei, O.L.H.-Hemelvaart, Pinkstermaandag, 21 juli, 15 augustus;
- 🥉 Brons, 1 punt: 1 en 11 november.
Gevolg: wie enkel shifts van 12 u doet, moet vaker feestdagen doen dan wie dag en nacht na elkaar neemt (24 u), om aan hetzelfde totaal te komen. Uw deel van de punten is het gemiddelde van het team: tot 2 punten verschil (minder dan één Goud) is het "✓ juist".

Als u een getelde arts bent, begint "Mijn verlof" met de kaart "Voordat u verlof aanvraagt". Ze beantwoordt één vraag: kan ik hier verlof nemen? Vier regels: Kerstmis (24-25/12), Nieuwjaar (31/12-01/01), andere feestdagen, lange weekends. Elke regel zegt "✓ mogelijk" (groen) of "! eerder uw beurt" (oranje); "al gepland" als u er al werkt.
- Kerstmis en Nieuwjaar: ieder op zijn beurt. Het is uw beurt als u bij wie het het langst geleden (of nooit) deed hoort.
- Andere feestdagen: uw beurt als u er over 12 maanden duidelijk minder deed dan het gemiddelde van het team.
- Lange weekends: uw beurt als u over 12 maanden duidelijk meer vrije lange weekends had dan het gemiddelde.
"Waarom?" geeft één zin per regel, en één zin over uw shifts (zwaarder, lichter of gemiddeld). Als u de data van een verlof kiest, verschijnt de regel die deze data raakt ook boven "Dit verlof aanvragen". Het zijn ijkpunten: niets wordt geblokkeerd. De kaart toont alleen uw eigen shifts, en alleen die van gepubliceerde maanden.

Ook de lange weekends hebben hun ijkpunt. Een lang weekend is een weekend dat aan een feestdag vastzit die op een vrijdag of een maandag valt. U bent vrij van een lang weekend als u geen enkele shift hebt in het hele blok, om welke reden ook: verlof, ruil of gewoon het toeval van de planning. Op de kaart "Voordat u verlof aanvraagt" geeft "Waarom?" uw aantal over 12 maanden en het gemiddelde van het team. Alleen lange weekends waarvan alle shifts al gepland zijn, in gepubliceerde maanden, tellen mee. Met minstens 1 vrij meer dan het gemiddelde is het "! eerder uw beurt": het zijn ijkpunten, nooit regels.`,
  },
  {
    id: 'penibilite-courte',
    audience: 'all',
    q: 'Wat is zwaarte?',
    a: `Elk gepresteerd uur krijgt een coëfficiënt volgens het moment waarop het valt:
- weekdag: van 1,0 (dinsdag, donderdag) tot 1,3 (maandag);
- nacht in de week: 1,2;
- weekend: 1,5;
- lang weekend (het weekend naast een feestdag op vrijdag of maandag): 1,75;
- feestdag, dag en nacht: 2,0.
Als meerdere coëfficiënten gelden voor een shift, telt alleen de hoogste. Dit zijn de standaardwaarden: de admins kunnen ze aanpassen.

Uw zwaarte is het gemiddelde van die coëfficiënten over uw uren, op een schaal waar het gemiddelde van uw getelde collega's 1,00 is. Boven 1 zijn uw uren zwaarder dan het gemiddelde; 1,08 = 8 % zwaarder. Ze wordt berekend over de laatste 12 rollende maanden, zonder de shifts van occasionele en externe artsen.`,
  },
  {
    id: 'echanger-pas-a-pas',
    audience: 'all',
    q: 'Hoe ruil ik een van mijn shifts, of draag ik hem over?',
    a: `1. Open in "Planning" de maand in kwestie en tik op uw shift (een vakje met uw naam).
2. Er opent meteen een bubbel "Ruilen / Overdragen", vlak bij uw shift. Ze verschijnt onder het vakje, of erboven als er te weinig plaats is (bijvoorbeeld aan het einde van de maand); het rooster schuift indien nodig mee zodat alles zichtbaar blijft.
3. Kies de "Soort aanvraag": "Ruil" (u geeft uw shift en krijgt een andere) of "Overdracht" (u geeft uw shift zonder tegenprestatie).
4. Kies de "Ontvanger": "Gerichte aanvraag" (aan één collega) of "Open aanvraag" (aan iedereen).
5. Voor een ruil met een collega kiest u de "Collega" en daarna "Shift in ruil".
6. Tik op "Aanvraag verzenden". De bubbel toont "Aanvraag verzonden" en sluit dan vanzelf.

Om de bubbel te sluiten zonder te verzenden, tikt u op ✕, tikt u ernaast of drukt u op Esc.

Daarna volgt u uw aanvraag op in het tabblad "Ruilen", onder "Verzonden".`,
  },
  {
    id: 'echange-bouton-absent',
    audience: 'all',
    q: 'Waarom opent de bubbel "Ruilen / Overdragen" niet?',
    a: `Ze opent alleen als aan al deze voorwaarden voldaan is:
- u hebt op een van uw eigen shifts getikt (niet op die van een collega, en niet op een leeg vakje);
- de maand is "Gepubliceerd": niet "In voorbereiding" en niet "Afgesloten";
- de datum van de shift is vandaag of later: een shift uit het verleden kan niet meer geruild worden.

Een admin ziet de bubbel niet zolang de modus "Bewerken" actief is: tik eerst op "Klaar". Artsen zonder login nemen niet deel aan ruilen; een occasionele arts, die een login heeft, doet mee zoals de anderen.`,
  },
  {
    id: 'echange-reponse',
    audience: 'all',
    q: 'Hoe antwoord ik op een aanvraag, of trek ik de mijne in?',
    a: `Open het tabblad "Ruilen".

- "Ontvangen": de aanvragen die een collega aan u richt. Tik op "Aanvaarden" of "Weigeren".
- "Verzonden": uw eigen aanvragen. Zolang een aanvraag "Wacht op antwoord", tikt u op "Intrekken" om ze te annuleren.

Een bolletje op het tabblad "Ruilen" toont wat er nieuw is sinds uw laatste bezoek.`,
  },
  {
    id: 'echange-ouvert',
    audience: 'all',
    q: 'Wat betekent "Open aanvraag"? Hoe antwoord ik op een aanvraag aan iedereen?',
    a: `Bij een "Open aanvraag" kunnen alle collega's de aanvraag zien, in het tabblad "Open aanvragen".

- Is het een overdracht ("Overdracht"): tik op "Overnemen". De eerste collega die de shift overneemt, krijgt hem.
- Is het een ruil ("Ruil"): tik op "Een van mijn shifts aanbieden" en kies de shift die u in ruil geeft. De aanvrager ziet bij "Verzonden" een regel per aanbod (de naam van de collega en de shift die hij aanbiedt) met een knop "Aanvaarden": hij tikt op die van het aanbod dat hem past.

Uw eigen aanvragen staan niet in dit tabblad.`,
  },
  {
    id: 'echange-validation',
    audience: 'all',
    q: 'Wie keurt een ruil goed? Moet een admin tussenkomen?',
    a: `Nee: een admin hoeft niets goed te keuren. De twee betrokken personen moeten akkoord gaan, elk langs zijn kant:
- de aanvrager stelt voor;
- de andere aanvaardt ("Aanvaarden", of "Overnemen" bij een overdracht).

Zodra beiden ja gezegd hebben, is de ruil "Afgerond" en wijzigt de planning meteen: elke shift gaat naar zijn nieuwe titularis.

Een admin kan enkel een reeds afgeronde ruil annuleren (tabblad "Geschiedenis", alleen voor admins); de shifts gaan dan terug naar wie ze vóór de ruil had.`,
  },
  {
    id: 'echange-statuts',
    audience: 'all',
    q: 'Wat betekenen de statussen van de aanvragen?',
    a: `- "Wacht op antwoord": de aanvraag wacht op een antwoord.
- "Afgerond": beide kanten zijn akkoord, de planning is aangepast.
- "Geweigerd": de collega heeft geweigerd.
- "Ingetrokken": de aanvrager heeft ze ingetrokken.
- "Vervallen": de shift is intussen gewijzigd, de aanvraag is niet meer geldig.
- "Geannuleerd door een admin": een admin heeft een afgeronde ruil geannuleerd.`,
  },
  {
    id: 'don-heures',
    audience: 'all',
    q: 'Hoe schenk ik uren aan een collega?',
    a: `Komt een collega vroeger (u vertrekt vroeger) of blijft hij langer (u begint later), dan kunt u hem uren schenken: uw shift verandert niet, enkel de betaalde uren verschuiven.

1. Tik in "Planning" op uw shift (maand "Gepubliceerd", nog niet "Afgesloten"), komend of al voorbij.
2. Bij een komende shift opent de bubbel "Ruilen / Overdragen": kies "Uren schenken". Bij een shift die al voorbij is, biedt de bubbel enkel "Uren schenken" aan (ruilen of overdragen heeft dan geen zin meer).
3. Kies de "Collega": de houders van de shifts die aansluiten op de uwe staan bovenaan (bij een dagshift: de nachten van de dag ervoor en van dezelfde dag; bij een nacht: de dagshifts van dezelfde dag en van de dag erna), daarna alle anderen in alfabetische volgorde. Artsen zonder login staan er niet bij.
4. Stel het aantal uren in met − en +: per half uur, minstens 0,5 u en hoogstens de duur van de shift.
5. Tik op "Schenking verzenden". De bubbel toont "Aanvraag verzonden" en sluit dan vanzelf.

Uw collega krijgt een melding in de app (nooit per e-mail) en antwoordt in "Ruilen", tabblad "Ontvangen", met "Aanvaarden" of "Weigeren". Geen enkele admin hoeft iets goed te keuren. Zelf volgt u de schenking op in het tabblad "Verzonden"; zolang ze "Wacht op antwoord", tikt u op "Intrekken" om ze te annuleren.

Eens de schenking aanvaard is, hebt u −u en uw collega +u in de betaalde uren (pagina 2 van de PDF-export, enkel voor admins); de ontvangen uren worden betaald aan zijn eigen tarief, dat van de dag van de shift. In de planning verschijnt een kleine vermelding −2 u of +2 u op de betrokken shift, voor u en voor hem. Geschonken uren veranderen niets aan de zwaarte of aan de verdelingsstatistieken: die blijven berekend op de geplande shift.

In tegenstelling tot een ruil blijft een schenking mogelijk na de shift (bv. achteraf vastgestelde overuren), zolang de maand "Gepubliceerd" is: is de maand "Afgesloten", dan kan er geen schenking meer worden aangemaakt. Verandert de shift achteraf van houder, dan blijft een aanvaarde schenking geldig: een admin kan ze annuleren.`,
  },
  {
    id: 'conges-campagne',
    audience: 'all',
    q: 'Hoe vraag ik verlof aan tijdens een aanvraagronde?',
    a: `Wanneer de admins een aanvraagronde voor verlof openen, kondigt een balk bovenaan het tabblad "Mijn verlof" ze aan, met de uiterste datum. Tik erop: de kalender gaat naar de eerste maand van de aanvraagronde. Haar maanden hebben een gekleurde achtergrond.

1. Open "Mijn verlof" en kies de maand in de kalender.
2. Tik op de begindatum en daarna op de einddatum. Voor één dag: "Alleen deze dag".
3. Tik op "Dit verlof aanvragen" in het venstertje naast de datum.

In de kalender staat een punt bij feestdagen en een stippelkader rond lange weekends. De lijst "Feestdagen en lange weekends van de maand" eronder zegt voor elk "✓ mogelijk" of "! eerder uw beurt". Het is een advies, niets wordt geblokkeerd. Occasionele artsen zien deze aanduidingen niet.

Onder de kalender toont een regel uw goedgekeurde verlofdagen van het getoonde jaar, weekends inbegrepen, en het voorziene totaal als uw fiche ingevuld is: 42 dagen voor een voltijds van 14 shifts per maand, anders naar verhouding. Dit is informatie: ze blokkeert geen enkele aanvraag.

Uw aanvraag is "In behandeling" tot een admin beslist, nooit vóór het einde van de aanvraagronde: "Goedgekeurd" of "Geweigerd" (eventueel met opmerking). Ze staat in de lijst "Mijn aanvragen". Wilt u ze intrekken zolang ze in behandeling is, tik dan in de kalender op de aanvraag en daarna op "Aanvraag intrekken": dat kan zolang ze in behandeling is en de aanvraagronde nog open is.`,
  },
  {
    id: 'conges-derniere-minute',
    audience: 'all',
    q: 'Kan ik verlof aanvragen buiten een aanvraagronde (op voorhand of last-minute)?',
    a: `Ja, voor data in de toekomst (de begindatum is vandaag of later). Een datum uit het verleden wordt geweigerd: "Deze datum is voorbij. Kies een datum in de toekomst."

U gaat te werk zoals tijdens een aanvraagronde.

- Op voorhand: voor een maand in de toekomst die nog geen aanvraagronde had, is de aanvraag gewoon. Gaat de aanvraagronde van die maand open, dan wordt uw aanvraag ongewijzigd overgenomen: niets wordt verwijderd, u hoeft niets opnieuw te doen. Een admin beslist na de aanvraagronde.
- Last-minute: als de uiterste datum voorbij is, als de aanvraagronde vergrendeld is, of voor de lopende maand zonder aanvraagronde. Het scherm toont "Last-minute aanvraag" en de aanvraag krijgt het label "Last-minute".

U kunt ze intrekken ("Aanvraag intrekken") zolang ze in behandeling is en het verlof nog niet begonnen is.`,
  },
  {
    id: 'desiderata-campagne',
    audience: 'all',
    q: 'Hoe geef ik desiderata door?',
    a: `Desiderata zijn wensen: een dag of nacht waarop u liever niet werkt. Het is geen verlof.

1. Open "Mijn verlof". Worden twee modi aangeboden, kies dan "Desiderata" in plaats van "Verlof".
2. Tik op een datum in de kalender.
3. Kies "Geen dag", "Geen nacht" of "Geen dag, geen nacht".
4. Om te annuleren tikt u op de datum en daarna op "Wegnemen".

In de kalender is een gearceerde zone een moment waarop u niet wilt werken: boven de dag, onder de nacht. Staat er een teller boven de kalender, dan geeft die het aantal desiderata van de maand en het maximum: een dag telt voor 1, een nacht voor 1.

U hoeft niet op een aanvraagronde te wachten: u kunt uw desiderata op voorhand ingeven, voor alle komende maanden. Een aanvraagronde legt enkel de uiterste datum voor haar maanden vast. Wat u al ingegeven hebt, blijft staan en telt als antwoord.

Zodra de aanvraagronde gesloten is, kunt u een desiderata van de ronde niet meer wegnemen of wijzigen: vraag het aan een admin.

Tijdens een aanvraagronde voor desiderata houden de admins er eerst rekening mee: bij het invullen van de planning staat uw desiderata naast uw naam voor dat vakje. Het is geen garantie: de admin beslist.

De admins zien uw desiderata (van de aanvraagronde of last-minute) ook dag per dag in de planning, onder de datum, in de modus "Bewerken": "Wil vermijden" gevolgd door de namen. De andere artsen zien ze niet.

Is de maand eenmaal "Gepubliceerd", dan toont "Mijn verlof" bij elke desiderata "✓ gerespecteerd" (u hebt die dag geen shift in dat deel van de dag) of "niet gerespecteerd".`,
  },
  {
    id: 'desiderata-derniere-minute',
    audience: 'all',
    q: 'En last-minute desiderata?',
    a: `Desiderata zijn "Last-minute desiderata" als de uiterste datum van de aanvraagronde voorbij is, als de aanvraagronde vergrendeld is, of voor de lopende maand zonder aanvraagronde.

Het is enkel een signaal voor de admin: die ziet het bij het invullen van de planning ("desiderata · last-minute"), zonder verplichting. Ze verschijnt ook onder de datum bij "Wil vermijden". U kunt ze weghalen zolang de datum niet voorbij is.`,
  },
  {
    id: 'notifications',
    audience: 'all',
    q: 'Hoe word ik verwittigd? Zijn er e-mails of meldingen op de gsm?',
    a: `Nee: de meldingen zitten alleen in de app. Geen e-mail, geen sms, geen melding op het vergrendelde scherm.

Op een tabblad ("Planning", "Ruilen", "Mijn verlof") verschijnt een bolletje als er iets nieuw is: een gepubliceerde maand, een ontvangen ruilaanvraag, een beslissing over verlof, een nieuwe aanvraagronde… Open het tabblad en het bolletje verdwijnt. De app ververst elke minuut en wanneer u ernaar terugkeert; open ze dus af en toe.`,
  },
  {
    id: 'exporter-pdf',
    audience: 'all',
    q: 'Hoe exporteer of deel ik de planning van een maand als PDF?',
    a: `1. Toon in "Planning" de gewenste maand (ze moet gepubliceerd zijn).
2. Tik op het deelicoon rechtsboven (het vierkantje met een pijl naar boven). Er draait een cirkeltje terwijl de PDF wordt voorbereid.
3. Op iPhone opent het deelvenster: bewaar de PDF in Bestanden, stuur ze via Mail of WhatsApp, of druk ze af. Op een computer wordt het bestand Planning-JJJJ-MM.pdf gewoon gedownload.

Een maand "In voorbereiding" kan niet geëxporteerd worden. Sluit u het deelvenster zonder iets te kiezen, dan gebeurt er niets. De app verstuurt zelf niets: het delen gaat via uw telefoon.`,
  },

  // ───────────────────────────────────────── Voor admins
  {
    id: 'admin-medecins',
    audience: 'admin',
    q: 'Hoe voeg ik een arts toe?',
    a: `1. "Beheer" › "Artsen", en dan "Nieuwe arts".
2. Vul "Voornaam", "Achternaam", "Naam in de planning" (kort, zoals hij in de planning verschijnt), "E-mailadres", "Rol" en "Aankomstdatum" in.
3. Tik op "Aanmaken".

De app maakt een tijdelijk wachtwoord aan en toont het slechts één keer: tik op "Kopiëren" en bezorg het aan de arts. Die kiest zijn eigen wachtwoord bij de eerste aanmelding.

Daarna kunt u het dossier nog aanpassen (kleur, vaste dagen, rol…) en opslaan.`,
  },
  {
    id: 'admin-mdp',
    audience: 'admin',
    q: 'Een arts is zijn wachtwoord vergeten: wat doe ik?',
    a: `"Beheer" › "Artsen", open zijn dossier en tik op "Wachtwoord opnieuw instellen". Er verschijnt eenmalig een nieuw tijdelijk wachtwoord: kopieer het en bezorg het door. De arts kiest meteen bij de aanmelding een nieuw wachtwoord.

Uw eigen rol en uw eigen login kunt u niet vanuit dit scherm wijzigen.`,
  },
  {
    id: 'admin-externes',
    audience: 'admin',
    q: 'Hoe beheer ik een occasionele of toegelaten arts?',
    a: `Sommige artsen doen maar af en toe een shift (af en toe een weekend): ze mogen de statistieken van de anderen niet vertekenen. Open in "Beheer" › "Artsen" het overzicht van de arts, vink "Occasionele arts" aan en tik op "Opslaan". De arts behoudt zijn login, maar de vermelding "Buiten de statistieken" herinnert eraan dat hij uit alle statistieken wordt gehaald: verdeling, verlof, balans, streefcijfers en gemiddelden. Vink het vakje uit om hem weer als gewone arts te behandelen. In de lijst staat hij onder "Occasionele artsen".

Vink bij het aanmaken "Toegelaten arts (zonder login)" aan voor een arts zonder e-mailadres of wachtwoord die de app niet gebruikt (bijvoorbeeld een algemene vervanger). Ook hij valt buiten de statistieken en staat onder "Toegelaten artsen".

In het keuzevenster staan deze artsen apart, onder "Buiten de statistieken", onder de andere: u kunt ze aan een vakje toewijzen zoals de anderen. Elke arts met een login, ook een occasionele, kan aan ruilen deelnemen; zonder login kan dat niet.

Voor de andere artsen vraagt dezelfde fiche het voorziene aantal shifts per maand (14 voor een voltijds). Daarmee worden hun verlofdagen per jaar berekend: 42 voor een voltijds, 30 voor 10 shifts, 21 voor 7. De arts ziet dan zijn goedgekeurde dagen op dat totaal in "Mijn verlof".`,
  },
  {
    id: 'admin-tarifs',
    audience: 'admin',
    q: 'Hoe voer ik de uurtarieven in en krijg ik de te betalen bedragen?',
    a: `1. "Beheer" › "Artsen", open het dossier van de arts (ook van een toegelaten arts) en dan de sectie "Uurtarief".
2. Vul "Bedrag (€/u)" en "Vanaf" in en tik op "Dit tarief toevoegen". Bij een verhoging voegt u een nieuw tarief met zijn begindatum toe: het oude blijft in de geschiedenis, van recent naar oud.
3. Een per vergissing ingevoerde lijn verwijdert u met "Verwijderen".

Alleen beheerders zien en wijzigen de tarieven; de andere artsen hebben er geen toegang toe.

Exporteert u een gepubliceerde maand, dan heeft de PDF een 2e pagina die enkel voor beheerders bestemd is: voor elke arts met minstens één shift (occasionele en toegelaten artsen inbegrepen) het aantal shifts, de uren (werkelijke duur: 12 u voor een dagshift, 9 u voor de X en 11 tot 13 u voor een nacht naargelang de dag: 13 u de nacht van vrijdag, 11 u die van zondag, meestal 12 u), het tarief en het "Te betalen bedrag", daarna het totaal. Het tarief van een shift is het tarief dat op de dag van de shift geldt. Er is geen toeslag voor nacht, weekend of feestdag. Heeft een arts voor een van zijn shifts geen tarief, dan staat "tarief ontbreekt" in plaats van het bedrag en wordt het totaal niet berekend.

De aanvaarde schenkingen van uren tussen collega's staan er ook in: de kolom "Waarvan schenkingen" geeft de ontvangen en geschonken uren, en een tabel onder de lijst geeft elke schenking in detail (zie de fiche over geschonken uren).`,
  },
  {
    id: 'admin-dons-heures',
    audience: 'admin',
    q: 'Hoe bekijk of annuleer ik een schenking van uren?',
    a: `Schenkingen van uren tussen collega's vragen geen goedkeuring van een admin. U ziet wel alle schenkingen: "Ruilen" › "Geschiedenis" toont ze (in afwachting, aanvaard, geweigerd of geannuleerd), en het logboek bewaart elke stap.

Om te corrigeren tikt u op "Annuleren" bij een schenking in afwachting of een aanvaarde schenking, en dan op "Schenking annuleren": de uren worden niet meer van de schenker afgetrokken noch bij de ontvanger geteld. Beiden krijgen een melding in de app. Bij een afgesloten maand wordt de maand dan als gecorrigeerd na afsluiting gemarkeerd.

In de PDF-export van een maand houdt pagina 2 (uren en bedragen) rekening met de aanvaarde schenkingen: de kolom "Waarvan schenkingen" toont de ontvangen en geschonken uren van iedereen, en een tabel eronder geeft elke schenking in detail (datum, shift, van wie aan wie, uren) met het totaal. Ontvangen uren worden betaald aan het tarief van de ontvanger op de dag van de shift; ze veranderen niets aan de zwaarte of de statistieken.`,
  },
  {
    id: 'admin-depart',
    audience: 'admin',
    q: 'Hoe regel ik het vertrek van een arts, en kan ik hem verwijderen?',
    a: `Open zijn dossier in "Beheer" › "Artsen". Zijn dossier en geschiedenis blijven altijd bewaard.

- Arts met login: tik op "Login verwijderen", vul de "Vertrekdatum" in en tik op "Verwijdering bevestigen". Zijn toegang tot de app wordt ingetrokken, hij komt in de groep "Vertrokken" en wordt na die datum niet meer voorgesteld.
- Arts zonder login (toegelaten): tik op "Als vertrokken markeren", vul de "Vertrekdatum" in en tik op "Vertrek bevestigen".
- "Definitief verwijderen": enkel mogelijk als de arts geen geschiedenis heeft (shifts, verlof, ruilen, schenkingen van uren, meldingen). Dit kan niet ongedaan worden gemaakt. Gebruik anders een van de twee vorige opties.`,
  },
  {
    id: 'admin-remplir',
    audience: 'admin',
    q: 'Hoe vul ik een maand in?',
    a: `1. Open "Planning", kies de maand en tik rechtsboven op "Bewerken".
2. Tik op een vakje: er opent een keuzevenster vlak ernaast.
3. Kies een arts in het keuzevenster. "Leeg laten" maakt het vakje leeg.
4. Ga zo verder, vakje per vakje. Elke keuze wordt meteen opgeslagen.
5. Tik op "Klaar" om deze modus te verlaten.

Boven het rooster helpt de sectie "Komende feestdagen" om de feestdagen van de komende drie maanden te verdelen: ze toont wie ze vorig jaar deed en stelt een arts voor, op basis van het aantal feestdagen dat al gedaan is over de laatste 12 rollende maanden, getoonde maand inbegrepen (bij de start: sinds het begin van de statistieken). Elke feestdag staat er met zijn medaille (Goud, Zilver of Brons).`,
  },
  {
    id: 'admin-equilibrer',
    audience: 'admin',
    q: 'Hoe breng ik een maand stap voor stap in evenwicht?',
    a: `1. Vul de maand in in de modus "Bewerken": tik op een vakje, kies een arts in het keuzevenster.
2. Lees onder het rooster "Waar gaan we naartoe": de artsen die het verst van hun deel zitten, staan bovenaan. Begin bovenaan; elke regel zegt wat te doen ("geef hem er minder" of "geef hem er meer").
3. Voor de nachten: kies, als de maand volledig is, "Nachten" in de schakelaar "Teveel". Een paars vakje is een nacht van een arts die er te veel heeft; een blauw vakje is een shift van een arts die er te weinig heeft. Ruil: geef het paarse vakje aan de blauwe arts, en een blauw vakje aan de paarse arts.
4. Doe hetzelfde met "Weekends" (verschil in werkelijke uren, begrensd tot voltijds) en daarna met "Zwaarte".
5. Controleer de regel "Deze maand:" van elke arts: groen brengt de maand hem dichter bij zijn doel; rood brengt hem er verder van.

U hoeft niet alles in één maand recht te zetten: het evenwicht komt over 12 maanden, elke maand een beetje. Niets is bindend.`,
  },
  {
    id: 'admin-suggestions',
    audience: 'admin',
    q: 'In welke volgorde toont het keuzevenster de artsen?',
    a: `Het keuzevenster doet geen suggesties: het toont alle artsen in alfabetische volgorde, daarna apart de artsen "Buiten de statistieken". U kiest zelf.

Eén uitzondering, voor de 24 uur: in een nachtvakje staat de arts die dezelfde dag al op de overeenkomstige dagshift staat bovenaan. De D1 staat bovenaan bij de N1, de D2 bij de N2, ook voor een arts "Buiten de statistieken". De X heeft geen overeenkomstige nacht.

In een vakje van een lang weekend (het weekend vast aan een feestdag op een vrijdag of een maandag) verandert de volgorde: de uitzondering voor de 24 uur blijft helemaal bovenaan, daarna komt de groep "Buiten de statistieken" vóór de getelde artsen, zodat u eerst aan hen denkt. Daarna komen de getelde artsen die al minstens één shift hebben in hetzelfde blok van het lange weekend, in de groep "Al dit lange weekend" (label 🏖 al dit lange weekend): een gewerkt lang weekend telt maar één keer, geef hun dus beter andere shifts van het blok, of spaar ze net. Ten slotte de andere getelde artsen, met een label zoals 🏖 2 vrij: het aantal lange weekends waarin ze geen enkele shift hadden over de laatste 12 rollende maanden. Zie de vraag over de vrije lange weekends.

Labels naast de namen waarschuwen voor een hindernis, zonder de volgorde te veranderen: "verlof" (goedgekeurd verlof), "desiderata", "al die dag" (al een andere shift op dezelfde dag). Het label "desiderata · last-minute", in amber, is enkel een signaal. Een arts met een desiderata op het vakje blijft op zijn alfabetische plaats staan, maar zijn naam is vervaagd: hij blijft kiesbaar en het label "desiderata" zegt waarom.

De vermeldingen (buiten periode), nog niet in dienst en vertrokken gaan over data buiten de periode dat de arts er is. U kunt altijd kiezen wie u wilt.`,
  },
  {
    id: 'admin-vers-ou-on-va',
    audience: 'admin',
    q: 'Wat toont de tabel "Waar gaan we naartoe"?',
    a: `Onder het rooster, in de modus "Bewerken", zegt ze per arts wat je moet doen, in aantal shifts. Ze telt over de laatste 12 rollende maanden, getoonde maand inbegrepen; bij de start sinds het begin van de statistieken. Er is geen herstart in januari: elke feestdag en elk seizoen telt maar één keer mee. Voor "Nachten" geeft een zin het verschil:
- "✓ juist": het verschil is niet meer dan 1 shift;
- 2 te veel (bijvoorbeeld), met "geef hem er minder";
- er ontbreken er 4 (bijvoorbeeld), met "geef hem er meer".

"Weekends" wordt in werkelijke uren geteld (een X is 9 u, de zondagnacht 11 u, de vrijdagnacht 13 u; geschonken uren tellen niet mee). Het doel van een arts is zijn deel van de weekenduren van het team, evenredig met zijn gewerkte uren over de 12 maanden, begrensd tot een voltijds van 168 u per aanwezigheidsmaand (een arts die onderweg is gestart telt maar voor zijn aanwezigheidsmaanden): wie meer dan voltijds werkt, krijgt er geen weekends bij. De zin geeft het verschil in uren:
- "✓ juist": het verschil is niet meer dan 12 u (één shift);
- 24 u te veel (≈ 2 shifts), met "geef hem er minder";
- er ontbreken 36 u (≈ 3 shifts), met "geef hem er meer".
Rechts, klein, staan de gedane weekenduren en het doel (bijvoorbeeld 96 u · doel 72 u), zonder percentage.

Voor "Zwaarte" alleen woorden: "✓ juist", "een beetje te veel zware shifts" of "veel te veel zware shifts" ("geef hem lichtere"), of "te weinig zware shifts" ("hij kan zwaardere nemen"). Voor "Nachten" staat rechts, klein, het percentage van de arts en het doel (bijvoorbeeld 52 % · doel 42 %); voor de zwaarte zijn dat zijn waarde en het doel 1,00 (bijvoorbeeld 1,08 · doel 1,00).

Een regel "Feestdagen" geeft de punten van de arts over 12 maanden en het deel van het team, met dezelfde woorden ("✓ juist" tot 2 punten verschil).

Een regel "Lange weekends" telt zijn vrije lange weekends over 12 maanden en vergelijkt ze met het gemiddelde van de staf: "✓ juist" als het verschil kleiner is dan 1, anders het aantal vrije te veel ("laten werken") of dat ontbreekt ("vrij laten"). Ze telt mee in de groepering van de artsen binnen het doel.

Een regel "Deze maand:" zegt of de maand de arts dichter bij het doel brengt (groen) of verder weg (rood). Een arts zonder enige shift toont "nog geen historiek". Artsen die al binnen het doel zitten, staan samen in een ingeklapte regel (bijvoorbeeld: ✓ 3 artsen zitten binnen het doel).

Voor een maand vóór de startdatum van de statistieken staat er "Statistieken vanaf" gevolgd door de datum, in plaats van cijfers.`,
  },
  {
    id: 'admin-feries-medailles',
    audience: 'admin',
    q: 'Feestdagen in medailles en rotatie van Kerstmis',
    a: `Elke feestdag heeft een medaille, die afhangt van de datum en het deel van de dag (dag of nacht). Ze geeft punten per gewerkte shift (overdag, 's nachts of als X, een dagshift):
- 🥇 Goud, 3 punten: Kerstmis (25/12) en Nieuwjaar (01/01), overdag en 's nachts, en de nacht van de avonden van 24 en 31 december;
- 🥈 Zilver, 2 punten: de dag van de avonden van 24 en 31 december, Paasmaandag, 1 mei, O.L.H.-Hemelvaart, Pinkstermaandag, 21 juli, 15 augustus;
- 🥉 Brons, 1 punt: 1 en 11 november, en elke met de hand toegevoegde feestdag in "Instellingen".

De punten zijn ronde getallen: de waarde van de medaille komt overeen met 24 u, een dag- of nachtshift levert de helft op, ook als de nacht in werkelijkheid 11 of 13 u duurt. Een dagshift op 25 december is 1,5 punt waard, dag en nacht samen 3 punten; een X van 9 u op 1 mei is 0,75 punt waard (9 u op 24); op 24 december geven een dag (Zilver) en een nacht (Goud) samen 1 + 1,5 = 2,5 punten. Een arts die enkel shifts van 12 u doet, moet dus vaker feestdagen doen dan wie dag en nacht neemt: dat is de bedoeling. Het verschil blijft "✓ juist" tot 2 punten.

In "Waar gaan we naartoe" vergelijkt de regel "Feestdagen" de punten van elke arts, over de laatste 12 rollende maanden, met het deel van het team: het gemiddelde van de getelde artsen die actief zijn in de getoonde maand. Er is geen proratering van de aanwezigheid: een nieuwe arts begint op 0 en haalt in, dat is bedoeld. Het verschil is "✓ juist" tot 2 punten (minder dan één Goud); daarboven zegt de regel hoeveel punten te veel of te weinig. Ze telt mee in de groepering van de artsen binnen het doel.

In "Komende feestdagen" draagt elke feestdag zijn medaille. Voor 24/12, 25/12, 31/12 en 01/01 is de suggestie dezelfde voor dag en nacht, met de vermelding "bij voorkeur in 24 u": liever één arts voor beide. Die suggestie volgt de rotatie: eerst wie die dag nooit heeft gewerkt, dan wie zijn laatste shift die dag het langst geleden heeft, en bij gelijkstand wie de minste punten over 12 maanden heeft. De historiek reikt tot vóór het begin van de statistieken (alleen de Goud-data worden herlezen).

In "Statistieken" toont het tabblad "Medailles", voor het gekozen jaar, elke arts en elke feestdag (de medaille en D, N of X in het vakje), zijn punten van het jaar en van de 12 maanden, het deel en het verschil, en zijn laatste Kerstmis en Nieuwjaar. De artsen "Buiten de statistieken" hebben hun eigen sectie: ze worden nooit gerangschikt en hun punten tellen niet mee in het deel. Een regel onderaan zegt hoeveel feestdagshifts ze hebben gewerkt. De kolom "Vrije lange weekends" geeft, voor elke getelde arts, zijn vrije lange weekends over 12 maanden (het gemiddelde staat bovenaan de kolom); voor de artsen "Buiten de statistieken" zegt de kolom "Shifts in lange weekends" hoeveel shifts in lange weekends ze hebben gewerkt.

Elke getelde arts ziet voor zichzelf de kaart "Voordat u verlof aanvraagt": zie de vraag over het evenwicht tussen ons.`,
  },
  {
    id: 'admin-longs-weekends',
    audience: 'admin',
    q: 'Vrije lange weekends: hoe worden ze geteld?',
    a: `Een lang weekend is een weekend vast aan een feestdag op een vrijdag of een maandag, zoals bij de coëfficiënt "Lang weekend". Het blok omvat:
- feestdag op maandag: de nacht van vrijdag, zaterdag, zondag (nacht inbegrepen) en de hele maandag, nacht inbegrepen;
- feestdag op vrijdag: de hele vrijdag (nacht inbegrepen), zaterdag en zondag (nacht inbegrepen).
De avonden van 24 en 31 december en met de hand toegevoegde feestdagen tellen hier als feestdag, precies zoals bij de coëfficiënt. Een feestdag op zaterdag, zondag of doordeweeks maakt geen blok.

Een arts is vrij als hij geen enkele shift heeft in het hele blok, om welke reden ook. We tellen zijn vrije lange weekends over de laatste 12 rollende maanden, getoonde maand inbegrepen, en vergelijken ze met het gemiddelde van de getelde artsen die in die maand actief zijn. Er is geen proratering van de aanwezigheid: een nieuwe arts begint op 0 en haalt in, dat is bedoeld. Alleen blokken waarvan alle vakjes een arts hebben tellen mee: een lang weekend dat nog niet is ingevuld, of in een niet-gepubliceerde maand, zou iedereen vrij maken. Het verschil is "✓ juist" onder 1; daarboven zegt de regel hoeveel vrije te veel ("laten werken") of hoeveel er ontbreken ("vrij laten"). Niets is bindend, en de coëfficiënt van het lange weekend verandert niet.

Waar u het ziet:
- in "Waar gaan we naartoe", de regel "Lange weekends";
- ook in "Waar gaan we naartoe", onder de legende, een regel 🏖 per lang weekend waarvan de feestdag in de getoonde maand valt, bv. Paasmaandag: 3 artsen van het staff betrokken: het aantal getelde artsen met minstens één shift in het blok, ook als het nog niet helemaal ingevuld is;
- in het keuzevenster van een vakje van een lang weekend, met het label 🏖 N vrij, of 🏖 al dit lange weekend (zie de vraag over de volgorde van het keuzevenster);
- bij het goedkeuren van verlof dat een lang weekend raakt;
- in "Statistieken" › "Medailles", de kolom "Vrije lange weekends";
- elke getelde arts ziet zijn regel op de kaart "Voordat u verlof aanvraagt".`,
  },
  {
    id: 'admin-cibles',
    audience: 'admin',
    q: 'Waar komen de doelen vandaan (nachten, weekends, zwaarte 1,00)?',
    a: `Een doel is het werkelijke gemiddelde van de getelde artsen over de laatste 12 rollende maanden, getoonde maand inbegrepen (bij de start: sinds het begin van de statistieken): al hun shifts, gewogen naar uren, met de werkelijke duur van de shifts (vrijdagnacht 13 u, zondagnacht 11 u...) en de coëfficiënten uit "Instellingen". De shifts van occasionele en externe artsen worden buiten beschouwing gelaten, zodat het evenwicht tussen de getelde collega's wordt gezocht. De verschillen van de getelde artsen heffen elkaar dus ongeveer op.

Bijvoorbeeld:
- "Nachten": 42 % van de uren van de getelde artsen zijn nachturen;
- "Weekends": in werkelijke uren is het deel van elke arts evenredig met zijn werktijd, tot een voltijds van 168 u per aanwezigheidsmaand. Bijvoorbeeld: bij 600 weekenduren te verdelen over drie artsen met dezelfde voltijd is het doel 200 u per arts; een halftijdse heeft de helft van het doel van een voltijdse, en een arts met 210 u per maand hetzelfde als die met 168 u;
- "Zwaarte": altijd 1,00. De zwaarte is de gemiddelde coëfficiënt van uw uren gedeeld door de gemiddelde coëfficiënt van de getelde artsen over de periode: boven 1 zijn uw uren zwaarder dan het gemiddelde; 1,08 = 8 % meer.

Een arts die zijn billijk deel krijgt, zit dus dicht bij die drie cijfers. Ze veranderen wat naarmate er shifts worden ingevuld; de cijfers van het moment staan in de titel van de tabel.

De kleurdrempels ("Kleurdrempels" in "Instellingen") bepalen vanaf welk verschil een arts niet meer "binnen het doel" zit: enkel indicatoren, er wordt niets geblokkeerd.`,
  },
  {
    id: 'admin-exces',
    audience: 'admin',
    q: 'Waarvoor dient de schakelaar "Teveel"?',
    a: `Boven het rooster, in de modus "Bewerken", kleurt "Teveel" de vakjes in een verloop. Kies een indicator: "Geen", "Weekends", "Nachten" of "Zwaarte". De kleuren zijn voor alle drie dezelfde: paars / bordeaux als een arts er te veel heeft (hoe donkerder, hoe meer te veel), blauw als hij er te weinig heeft (hoe donkerder, hoe meer er ontbreken). Een arts binnen het doel krijgt geen kleur. Voor nachten volgt het niveau het verschil in shifts, hetzelfde als in "Waar gaan we naartoe": 2 verschil = bleek, 3 of 4 = middel, 5 of meer = donker; voor weekends volgt het het verschil in werkelijke uren (doel begrensd tot voltijds): meer dan 12 u verschil = bleek, 36 u of meer = middel, 60 u of meer = donker; voor de zwaarte volgt het de drempels voor zwaarte ("Kleurdrempels" in "Instellingen"), op de schaal waar 1,00 het eerlijke deel is (0,05 = 5 % verschil).

Gekleurd zijn de vakjes die je zou kunnen ruilen: in paars de shifts van de maand die onder de indicator vallen (weekend, nacht, zware shift) van een arts die er te veel heeft; in blauw de andere shifts van de maand (weekdag, dag, lichte shift) van een arts die er te weinig heeft. Occasionele en externe artsen worden nooit gekleurd. De niveaus worden berekend over de laatste 12 rollende maanden, getoonde maand inbegrepen (bij de start: sinds het begin van de statistieken), zoals in "Waar gaan we naartoe"; alleen de vakjes van de getoonde maand worden gekleurd. Zodra een indicator gekozen is, komen in "Waar gaan we naartoe" de drie artsen met het meeste teveel bovenaan, met een rondje in hun kleur naast de naam. Onder de schakelaar staat een legende.

Hij blijft grijs ("Beschikbaar zodra de maand volledig is") zolang niet alle vakjes van de maand ingevuld zijn, en hij ontbreekt voor een maand vóór de startdatum van de statistieken. Zolang hij actief is, wordt het markeren van artsen onderbroken.`,
  },
  {
    id: 'admin-publier',
    audience: 'admin',
    q: 'Hoe publiceer, sluit of heropen ik een maand?',
    a: `In de modus "Bewerken" hangen de knoppen af van de status van de maand:
- "In voorbereiding": "Maand publiceren". De maand wordt voor iedereen zichtbaar en ruilen kunnen beginnen.
- "Gepubliceerd": "Maand afsluiten" (na bevestiging: de maand wordt vastgezet, alleen-lezen voor iedereen, geen ruilen meer) of "Terug in voorbereiding zetten".
- "Afgesloten": geen statusknop meer.

"Terug in voorbereiding zetten" is geblokkeerd zolang er ruilen voor die maand afgerond zijn: annuleer ze eerst ("Ruilen" › "Geschiedenis"). Een afgesloten maand kan nog door een admin gecorrigeerd worden: ze staat dan op "Gecorrigeerd na afsluiting".`,
  },
  {
    id: 'admin-campagnes',
    audience: 'admin',
    q: 'Hoe open ik een aanvraagronde voor verlof of desiderata?',
    a: `1. "Beheer" › "Verlof en aanvraagrondes", sectie "Aanvraagrondes".
2. Tik op "Nieuwe aanvraagronde".
3. Kies de "Soort" (verlof of desiderata), de "Uiterste datum", de "Eerste maand" en de "Laatste maand".
4. Tik op "Aanvraagronde openen". Een aanvraagronde kan niet beginnen in een maand die al voorbij is: controleer het jaar.

Verlofaanvragen in behandeling en desiderata die al op voorhand ingegeven zijn voor die maanden, blijven staan en horen voortaan bij de aanvraagronde.

De artsen zien de aanvraagronde in "Mijn verlof". Is de invulperiode voorbij, tik dan op "Vergrendelen"; met "Heropenen" gaat de aanvraagronde weer open.

Onder elke aanvraagronde voor desiderata toont een samenvatting hoeveel artsen geantwoord hebben (bv. 6 van de 8 artsen hebben geantwoord · nog niet: Alba, Kenzo). Verwacht worden de getelde artsen met een login die tijdens de maanden van de ronde in dienst zijn; occasionele en toegelaten artsen niet. Geantwoord hebben betekent minstens één desiderata in die ronde hebben doorgegeven: een arts die niets te melden heeft staat dus ook bij "nog niet". De regel "Gerespecteerde desiderata in de planning" geeft het aantal desiderata van de ronde dat gerespecteerd is (de arts heeft die dag geen shift in dat deel van de dag), onder die van maanden die "Gepubliceerd" of "Afgesloten" zijn. Tik erop om de andere te zien: datum, arts, deel van de dag en de shift die hij toch heeft.`,
  },
  {
    id: 'admin-conges-valider',
    audience: 'admin',
    q: 'Hoe keur ik verlof goed of af?',
    a: `"Beheer" › "Verlof en aanvraagrondes", verderop: de sectie "Verlof goedkeuren". Kies de maand; de lijst "Aanvragen in behandeling" geeft de details, met de reeds goedgekeurde dagen en de afwezigen per dag.

Voeg bij elke aanvraag eventueel een "Opmerking (optioneel)" toe en tik op "Goedkeuren" of "Weigeren". Die knoppen verschijnen pas op het einde van de aanvraagronde (uiterste datum voorbij of aanvraagronde vergrendeld); daarvoor zegt een regel ⏳ waarop u wacht. De arts ziet de beslissing in "Mijn verlof". Last-minute aanvragen dragen het label "Last-minute".

Raakt de aanvraag een lang weekend, dan zegt een regel 🏖 hoeveel vrije lange weekends de arts al had over 12 maanden, met het gemiddelde van het team: een ijkpunt om te beslissen, niets is bindend (zie de vraag over de vrije lange weekends).

Goedgekeurd verlof maakt de planning niet leeg: heeft de arts die dag al een shift, dan waarschuwt een melding u ("Shift tijdens goedgekeurd verlof"). Om goedgekeurd verlof te annuleren gebruikt u "Annuleren" in de lijst "Goedgekeurd verlof": het blijft in de geschiedenis staan, als geannuleerd.`,
  },
  {
    id: 'admin-conge-encoder',
    audience: 'admin',
    q: 'Hoe voer ik verlof in dat al toegestaan is?',
    a: `Onderaan "Beheer" › "Verlof en aanvraagrondes", sectie "Goedgekeurd verlof invoeren":
1. Kies de "Arts".
2. Vul de datums "Van" en "Tot" in.
3. Tik op "Verlof invoeren".

Het verlof is meteen goedgekeurd, zonder aanvraag.`,
  },
  {
    id: 'admin-derniere-minute',
    audience: 'admin',
    q: 'Hoe behandel ik last-minute aanvragen?',
    a: `- Last-minute verlof komt terecht in "Aanvragen in behandeling" ("Beheer" › "Verlof en aanvraagrondes"), met het label "Last-minute". Keur het goed of af zoals de andere.
- Last-minute desiderata hoeven niet goedgekeurd te worden: ze staan in het keuzevenster als "desiderata · last-minute", in de kleur amber. Het is een signaal voor u, zonder verplichting.`,
  },
  {
    id: 'admin-alertes',
    audience: 'admin',
    q: 'Wat doe ik met de meldingen?',
    a: `"Beheer" › "Meldingen" somt de punten op die u moet controleren:
- "Twee dagshifts op dezelfde dag";
- "Twee nachtshifts in dezelfde nacht";
- "Nachtshift gevolgd door een dagshift de dag erna";
- "Shift tijdens goedgekeurd verlof";
- "Shift op een desiderata".

Tik op "Bekijken in de planning" om het vakje te corrigeren, of op "Melding wegnemen" (met eventueel een opmerking) als u de melding aanvaardt: ze verdwijnt uit het rooster. Een melding blokkeert nooit iets. Het bolletje op het tabblad "Beheer" blijft staan zolang er meldingen niet behandeld zijn; het verdwijnt niet wanneer u het tabblad opent.`,
  },
  {
    id: 'admin-stats',
    audience: 'admin',
    q: 'Wat tonen de statistieken?',
    a: `"Beheer" › "Statistieken" telt de gepubliceerde en afgesloten maanden, in gepresteerde uren. Vier tabbladen:
- "Verdeling": per arts "Nachten", "Weekends", "Feestdagen" en "Zwaarte" vergeleken met de "Groep", met de keuze van het "Jaar" en de "Weergave" ("Lopend jaar", "Gemiddelde per maand", "Vergelijking vorig jaar"); tik op een arts voor zijn overzicht;
- "Verlof": goedgekeurd verlof, schoolvakanties en geweigerde aanvragen;
- "Medailles": de feestdagen van het jaar, arts per arts (zie de vraag over de medailles);
- "Komende feestdagen".

Occasionele en toegelaten artsen ("Buiten de statistieken") komen er niet in voor en tellen in geen enkel gemiddelde mee.\n\nDe kleuren zijn indicatoren: ze blokkeren niets.`,
  },
  {
    id: 'admin-stats-debut',
    audience: 'admin',
    q: 'Waarvoor dient de startdatum van de statistieken?',
    a: `In "Beheer" › "Instellingen" bepaalt "Start van de statistieken" vanaf welke datum de shifts meetellen. Oudere shifts blijven zichtbaar in de planning, maar tellen niet mee in statistieken of gemiddelden.

Voor een maand vóór die datum heeft de tabel "Waar gaan we naartoe" geen doelen en ontbreekt de schakelaar "Teveel".`,
  },
  {
    id: 'admin-reglages',
    audience: 'admin',
    q: 'Wat staat er in de instellingen?',
    a: `"Beheer" › "Instellingen":
- "Duur van de shifts": de uren van de X; de dagshiften duren altijd 12 u en de nachten volgen de regel net eronder (vrijdagnacht 13 u, zondagnacht 11 u, de andere nachten 12 u; een dag begint om 9 u in het weekend en op een officiële feestdag, niet op 24/12 en 31/12). Die duren worden gebruikt door alle statistieken en door pagina 2 van de PDF;
- "Zwaarte-coëfficiënten": de hoogste toepasselijke coëfficiënt voor een shift wordt gebruikt. "Lang weekend" (standaard 1,75) geldt voor het weekend naast een feestdag op vrijdag of maandag: vrijdagnacht, zaterdag en zondag bij een feestdag op maandag; zaterdag en zondag bij een feestdag op vrijdag. De feestdag zelf behoudt zijn coëfficiënt "Feestdag";
- "Feestdagen": een datum verwijderen of toevoegen;
- "Schoolvakanties": voor de verlofstatistieken;
- "Kleurdrempels": vanaf welk verschil een waarde oranje of rood kleurt (voor de zwaarte op de schaal waar 1,00 het eerlijke deel is: 0,05 = 5 %);
- "Start van de statistieken".

Elke wijziging wordt bewaard ("Opgeslagen").`,
  },
  {
    id: 'admin-journal',
    audience: 'admin',
    q: 'Waar zie ik wie wat gewijzigd heeft (logboek)?',
    a: `"Beheer" › "Logboek en export" toont de wijzigingen, van recent naar oud: shifts, artsen, maanden, ruilen, verlof, instellingen… Filter op "Maand", op "Arts" en op "Type", en blader met "Ouder" en "Recenter".`,
  },
  {
    id: 'admin-export',
    audience: 'admin',
    q: 'Hoe exporteer ik de gegevens naar Excel?',
    a: `"Beheer" › "Logboek en export", en tik dan op "Alles exporteren". De app maakt een Excel-bestand met alle gegevens (artsen, planning, verlof, ruilen…) en downloadt het op uw toestel.`,
  },
  {
    id: 'admin-sauvegarde',
    audience: 'admin',
    q: 'Wordt er een back-up van de gegevens gemaakt?',
    a: `Als de back-up ingesteld is, wordt elke nacht automatisch een volledige kopie van de gegevens (Excel, CSV en JSON) bewaard in een privédepot; u hoeft niets in de app te doen. Merkt u ooit dat er geen nieuwe kopie bijgekomen is, verwittig dan de persoon die de app online beheert.

De export "Alles exporteren" blijft nuttig om een kopie op een bepaald ogenblik te bewaren.`,
  },
]
