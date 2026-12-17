# AquaSol — fiche projet

Suite **Chantier**. Dépôt : `didail84/aquasol`.

## État au 4 décembre 2026

- Version : **2.5.0** (2.1.0 = version livrée par Didier, premier envoi).
- Ce que fait le logiciel : Analyses d’eau et de sol par chantier : normes mini/maxi, alertes de périodicité, carte, documents, assistant IA Gemini.
- Technique : Electron 43.7.11 (electron-packager) ; page Claude construite par web/construire_page.py ; carte Leaflet.

## Reste à faire

- Contrôle qualité des normes et des alertes (valeurs recopiées à la main depuis les textes officiels, analyses réelles) : aujourd’hui le banc vérifie le socle et le démarrage réel, pas encore les calculs.
- Les scripts electron-packager du kit restent utilisables ; les installateurs de GitHub passent par electron-builder.

## Historique

- 2026-12-17 — **2.5.0** : socle 3.4.1 « Sources et licences ». Sources déclarées : `hubeau`, `georisques`, `geo-api`, `ign-geocodage`, `open-meteo` (hote-aquasol.js). Nouveau module `app/evo3/sources.js` : carte « Données publiques » de la fiche chantier (commune, risques GASPAR, piézomètre le plus proche + dernière profondeur, eau potable de la commune), résumé gardé dans `ch.donneesPubliques`, encadré dans le rapport PDF, contexte IA. Pluie (Open-Meteo, archives) et géocodage (IGN) passent par `Socle.sources` ; anciens appels directs `meteo:pluie` et `geo:adresse` retirés de main.js et preload.js (repli api-adresse.data.gouv.fr supprimé). Banc `tests/banc-sources.js` (23 cas, réponses d’exemple d’après la documentation des services) ; démarrage : essai de la carte avec réponses d’exemple. Série commune : 78 cas justes.
  - À vérifier au premier usage réel (pas d’accès Internet pendant la fabrication) : recherche de piézomètres par `bbox` quand la commune n’en a pas ; tri `sort=desc` de l’eau potable.
  - Open-Meteo gratuit = usage non commercial : pour un usage professionnel strict, passer à Météo-France (clé gratuite, Licence Ouverte) ou à l’offre payante d’Open-Meteo.
- 2026-12-12 — **2.4.0** : socle 3.3.0 « Partager » (envoyer par WhatsApp ou mail avec PDF de l’écran, contacts communs, impression avec en-tête et mention ©, numérisation scanner / caméra / photo en PDF, documents et photos par dossier).

- 2026-12-09 — **2.3.1** : série de tests commune (socle 3.1) ; Carte : plus d’erreur « clearRect » ni de carte fantôme quand on change de filtre rapidement ; Banc d’essai : 10 nouveaux cas sur les seuils d’eau potable (arrêté du 11 janvier 2007)
- 2026-12-05 — **2.3.0** : socle 3.0.0 « Le Carrefour » (réglages communs, registre et lancement des logiciels, Ctrl+Maj+K, rangement de la fenêtre, panneaux redimensionnables, dispositions, mode chantier, presse-papiers chantier, envois entre logiciels, Quoi de neuf, Prochainement, Mon idée, astuces, santé).

- 2026-12-04 — banc d'essai des calculs `tests/banc-calculs.js` (43 cas, fonctions prises telles quelles dans app.js et evo/commun.js) : seuils ANC et collectif recopiés des arrêtés, logique « concentration OU rendement », pH, « < LQ », « nd » ; azote global, flux, charge en EH, ajout de mois (fin de mois, bissextile) ; périodicité par paliers d'EH, contre-analyse à 21 jours, report de saison baignade. Lancé par `npm test` avant chaque version.
- 2026-12-04 — **2.2.0** : socle 2.0 (barre d’état, Ctrl+K sur les écrans et la base commune, assistant, profils, verrouillage, Réglages communs, plantages), banc d’essai `npm test`, installateurs fabriqués par GitHub (electron-builder), page Claude reconstruite avec le socle.

- 2026-12-04 : première mise en ligne du code sur GitHub.

## Propriété (2026-12-11)
- Mention « © DIDIER BELTRAN — Toute reproduction et modification du logiciel est interdite. » en bas de la fenêtre (barre d'état) et dans « À propos » — socle 3.2.0 pour les logiciels JavaScript, étiquette permanente de la barre d'état pour les logiciels Python. Licence : tous droits réservés (fichier `LICENSE`, `"license": "UNLICENSED"`), validé par Didier le 11/12/2026.
