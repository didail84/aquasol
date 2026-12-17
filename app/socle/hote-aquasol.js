/*
 * AquaSol — branchement du socle 2.0
 * ------------------------------------------------------------------
 * Ajoute sans toucher au fonctionnement du logiciel : barre d'état, recherche universelle (Ctrl+K)
 * sur les écrans, base commune des clients et chantiers, assistant commun (Ctrl+I), notifications,
 * profils, code de verrouillage, Réglages communs (Ctrl+,), aide (F1), raccourcis (Ctrl+/),
 * statistiques d'usage et rapports de plantage.
 * Le logiciel garde ses propres sauvegardes, son Ctrl+Z et son thème.
 */
(function () {
  'use strict';
  var S = window.Socle;
  if (!S) return;
  S.init({logiciel: "AquaSol", version: "2.5.0", suite: 'chantier', cles: [], depot: 'didail84/aquasol',
    recharger: function () { location.reload(); }});
  var RETIRER = ["Ctrl+Z", "Ctrl+Maj+Z", "Ctrl+Maj+D"];
  S.raccourcis = S.raccourcis.filter(function (r) { return RETIRER.indexOf(r.combo) < 0; });
  /* Socle 3.4 : sources de données publiques utilisées par AquaSol (licences et mentions : Réglages communs › Sources et licences) */
  S.sources.utiliser(['hubeau', 'georisques', 'geo-api', 'ign-geocodage', 'open-meteo']);
  S.ui.installer({barre: true});
  /* La barre d'état du socle prend 30 px en bas : la page du logiciel s'arrête au-dessus */
  var st = document.createElement('style');
  st.textContent = 'html.sc-avec-barre,html.sc-avec-barre body{height:100%}html.sc-avec-barre body{box-sizing:border-box}';
  document.head.appendChild(st);
  /* Recherche Ctrl+K : les écrans du logiciel */
  var NAV = "#menu button[data-vue]";
  S.recherche.source('Écrans', function () {
    return Array.prototype.slice.call(document.querySelectorAll(NAV)).filter(function (b) { return b.textContent.trim(); }).map(function (b) {
      var t = b.textContent.replace(/\s+/g, ' ').trim();
      return {titre: t, sous: 'Aller à l’écran', ouvrir: function () { b.click(); S.usage.noter('ecran:' + t); }};
    });
  });
  S.aide.page({titre: 'Nouveautés du socle commun', texte: 'Ctrl+K cherche dans les écrans et la base commune (clients, chantiers partagés avec les autres logiciels). Ctrl+, ouvre les Réglages communs : profils, code de verrouillage, taille du texte, contraste, lecture à voix haute, statistiques, mode démo. Ctrl+/ affiche tous les raccourcis. Le bouton 🔔 regroupe les notifications.'});

  /* ---------- Socle 3.0 : Le Carrefour — nouveautés, prochainement, liens avec les autres logiciels ---------- */
  var SC = window.Socle;
  SC.conf.nouveautes = [{version: '2.5.0', date: '2026-12-17', lignes: [
    "Fiche chantier › 🌍 Données publiques autour du chantier : commune, risques naturels recensés (Géorisques), nappe la plus proche avec sa dernière profondeur (Hub’Eau) et qualité de l’eau du robinet de la commune (Hub’Eau). Gardées dans le chantier : visibles hors ligne et connues de l’assistant IA.",
    "Chaque donnée porte son étiquette (📚 source, ⚠️ à rafraîchir) avec la date et la licence ; mentions obligatoires affichées.",
    "Pluie des jours précédents et recherche d’adresses passent par le catalogue de sources commun : dernière valeur connue si le service ne répond pas.",
    {texte: "Réglages communs › Sources et licences : les sources d’AquaSol, leur état, le catalogue complet (30 sources) et les clés, à régler une seule fois pour tous les logiciels.", aller: function () { window.Socle.ui.reglages('sources'); }}
  ]}, {version: '2.4.0', date: '2026-12-12', lignes: [
    "Envoyer (📤 en bas de la fenêtre, Ctrl+Maj+E) : par WhatsApp ou par mail, avec le PDF de l’écran affiché ; carnet de contacts commun à tous les logiciels.",
    "Imprimer (🖨, Ctrl+P) : avec l’en-tête de la société, la date, les numéros de page et la mention © DIDIER BELTRAN en pied de page.",
    "Documents et photos (📎, Ctrl+Maj+J) : pièces jointes rangées par dossier ; Numériser avec le scanner de l’ordinateur, la caméra ou une photo — recadrée, contrastée, plusieurs pages réunies en un seul PDF."
  ]}, {version: '2.3.1', date: '2026-12-09', lignes: [
    'Mention de propriété en bas de la fenêtre : © DIDIER BELTRAN — Toute reproduction et modification du logiciel est interdite.',
    'Carte : plus d’erreur « clearRect » ni de carte fantôme quand on change de filtre rapidement.',
    'Banc d’essai : 10 nouveaux cas sur les seuils d’eau potable (arrêté du 11 janvier 2007).'
  ]}, {version: '2.3.0', date: '2026-12-05', lignes: [
    {texte: 'Le Carrefour (Ctrl+Maj+K) : tous vos logiciels en tuiles, « Reprendre » là où vous en étiez, chercher dans tous les logiciels, santé de l’ensemble, copie de toutes les sauvegardes sur clé USB ou NAS.', aller: function () { window.Socle.carrefour.ouvrir(); }},
    {texte: 'Réglages communs : thème, taille du texte, densité, langue, niveau d’affichage, clé de l’assistant IA, code de verrouillage, profils et en-tête société (PDF, devis) — changés une fois, appliqués dans tous les logiciels.', aller: function () { window.Socle.ui.reglages('communs'); }},
    {texte: 'Fenêtre : Ctrl+Alt+← → ↑ ↓ rangent la fenêtre sur une moitié de l’écran (Ctrl+Alt+Entrée : grande), bords des panneaux à tirer à la souris, dispositions mémorisées, mode chantier à gros boutons (Ctrl+Alt+M).', aller: function () { window.Socle.fenetre.ouvrirDispositions(); }},
    'Passer d’un logiciel à l’autre : Ctrl+Maj+1 à 9 pour vos favoris, « Côte à côte » pour en ouvrir un à droite de celui-ci, fiche chantier commune, presse-papiers chantier.',
    'Niveau d’affichage des calculs : Simple (la réponse en clair), Détail ou Expert (Réglages communs › Affichage).',
    {texte: 'Prochainement : votez pour les nouveautés qui vous serviraient et notez vos idées (Ctrl+K › « Mon idée »).', aller: function () { window.Socle.carrefour.ouvrirProchainement(); }}
  ]}].concat(SC.conf.nouveautes || []);
  SC.conf.prochainement = [
    {id: "graphes", titre: "Graphiques multi-chantiers", texte: "Comparer l’évolution d’un paramètre sur plusieurs stations."},
    {id: "rappels", titre: "Rappels de prélèvement par mail", texte: "La veille de chaque échéance."},
    {id: "labo", titre: "Import des résultats du laboratoire", texte: "Lecture des PDF ou fichiers Excel du labo."}
  ];
})();
