/* Banc d'essai des données publiques d'AquaSol 2.5 (app/evo3/sources.js) — lancé par « npm test ».
   Réponses d'exemple écrites à la main d'après la documentation des services (Hub'Eau, Géorisques, API Géo,
   IGN, Open-Meteo) ; les valeurs attendues sont recalculées ici à part (double calcul).
   AQUASOL_FAUX=1 fausse un cas exprès. */
'use strict';
const path = require('path');
const A = require(path.join(__dirname, '..', 'app', 'evo3', 'sources.js'));
const FAUX = process.env.AQUASOL_FAUX === '1';
let ok = 0, ko = 0; const echecs = [];
const egal = (nom, obt, att) => { if (JSON.stringify(obt) === JSON.stringify(att)) ok++; else { ko++; echecs.push(nom + ' → obtenu : ' + JSON.stringify(obt) + ' ; attendu : ' + JSON.stringify(att)); } };

/* A. Pluie (Open-Meteo) : cumul des 3 jours AVANT le prélèvement, le jour même exclu */
const meteo = {daily: {time: ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04'], precipitation_sum: [2.4, 0, 11.35, 30]}};
egal('A1 pluie 72 h = 2,4 + 0 + 11,35 = 13,75 → 13,8 mm (le 4, jour du prélèvement, exclu)', A.resumePluie(meteo, '2026-12-04').pluie72h, 13.8);
egal('A2 jour sans mesure compté à part, pas en zéro silencieux', (({pluie72h, manquants}) => [pluie72h, manquants])(A.resumePluie({daily: {time: ['2026-12-01', '2026-12-02', '2026-12-03'], precipitation_sum: [1, null, 2]}}, '2026-12-04')), [3, 1]);
egal('A3 réponse vide → rien (pas de « 0 mm » inventé)', A.resumePluie({daily: {time: [], precipitation_sum: []}}, '2026-12-04'), null);
egal('A4 réponse sans « daily » → rien', A.resumePluie({error: true}, '2026-12-04'), null);

/* B. Géocodage IGN */
const geo = {type: 'FeatureCollection', features: [{geometry: {type: 'Point', coordinates: [5.398, 43.876]}, properties: {label: 'Apt', score: 0.97, type: 'municipality', citycode: '84003'}}]};
egal('B1 coordonnées dans le bon ordre (GeoJSON = lon, lat)', (({lat, lon, citycode}) => [lat, lon, citycode])(A.resumeGeocodage(geo)), [43.876, 5.398, '84003']);
egal('B2 aucune adresse trouvée', A.resumeGeocodage({features: []}), {introuvable: true});
egal('B3 coordonnées aberrantes refusées', A.resumeGeocodage({features: [{geometry: {coordinates: [500, 43]}, properties: {}}]}), {introuvable: true});

/* C. Commune (API Géo) */
egal('C1 commune et code INSEE', A.resumeCommune([{nom: 'Apt', code: '84003', codeDepartement: '84'}]), {nom: 'Apt', code: '84003', departement: '84'});
egal('C2 aucune commune', A.resumeCommune([]), null);

/* D. Risques (Géorisques GASPAR) */
const gaspar = {results: 1, data: [{code_insee: '84003', libelle_commune: 'APT', risques_detail: [
  {num_risque: '11', libelle_risque_long: 'Inondation', zone_sismicite: null}, {num_risque: '13', libelle_risque_long: 'Séisme', zone_sismicite: null},
  {num_risque: '16', libelle_risque_long: 'Feu de forêt'}, {num_risque: '11', libelle_risque_long: 'Inondation'}, {num_risque: '12', libelle_risque_long: 'Mouvement de terrain'}]}]};
const ris = A.resumeRisques(gaspar);
egal('D1 risques sans doublon, par ordre alphabétique', ris, ['Feu de forêt', 'Inondation', 'Mouvement de terrain', 'Séisme']);
egal('D2 risques à prendre en compte pour un ouvrage (inondation, mouvement de terrain)', A.risquesAttention(ris), ['Inondation', 'Mouvement de terrain']);
egal('D3 réponse vide → liste vide', A.resumeRisques({data: []}), []);

/* E. Nappe (Hub'Eau piézométrie) — distance recalculée à part */
const lat = 43.876, lon = 5.398;
const stations = {count: 3, data: [
  {code_bss: '09434X0001/P', libelle_pe: 'Ancien puits', nom_commune: 'Apt', date_fin_mesure: '2011-05-02', geometry: {coordinates: [5.40, 43.877]}},
  {code_bss: '09435X0099/F', libelle_pe: 'Forage Saint-Saturnin', nom_commune: 'Saint-Saturnin-lès-Apt', date_fin_mesure: '2026-12-15', geometry: {coordinates: [5.38, 43.93]}},
  {code_bss: '09435X0100/F', libelle_pe: 'Forage Gargas', nom_commune: 'Gargas', date_fin_mesure: '2026-12-16', geometry: {coordinates: [5.36, 43.90]}}]};
const st = A.choisirStation(stations, lat, lon);
const k = Math.PI / 180, dx = (5.36 - lon) * Math.cos(((43.90 + lat) / 2) * k), dy = 43.90 - lat;
const kmAttendu = Math.round(Math.sqrt(dx * dx + dy * dy) * 111.2 * 10) / 10;
egal('E1 station qui mesure encore, la plus proche (Gargas, pas l’ancien puits arrêté en 2011)', st.code_bss, '09435X0100/F');
egal('E2 distance (équirectangulaire recalculée à part : ' + kmAttendu + ' km)', st.km, kmAttendu);
cas_proche('E3 distance proche du grand cercle (haversine 4,05 km, calculé à part)', st.km, 4.05, 0.1);
egal('E4 aucune station', A.choisirStation({data: []}, lat, lon), null);
const chron = {data: [{code_bss: '09435X0100/F', date_mesure: '2026-12-16', niveau_nappe_eau: 201.37, profondeur_nappe: 12.634}, {date_mesure: '2026-12-15', profondeur_nappe: 12.7}]};
egal('E5 dernière mesure : profondeur arrondie au cm', A.resumeNiveau(chron), {profondeur: 12.63, date: '2026-12-16', niveauNgf: 201.37});
egal('E6 mesure sans profondeur ignorée, la suivante prise', A.resumeNiveau({data: [{date_mesure: '2026-12-16', profondeur_nappe: null}, {date_mesure: '2026-12-15', profondeur_nappe: 3}]}).date, '2026-12-15');
egal('E7 profondeur aberrante (99 999 m) non affichée', A.resumeNiveau({data: [{date_mesure: '2026-12-16', profondeur_nappe: 99999}]}), null);

/* F. Eau du robinet (Hub'Eau qualité eau potable) */
const ep = {data: [
  {code_prelevement: '00084A', date_prelevement: '2026-09-02T09:10:00Z', libelle_parametre: 'Nitrates (en NO3)', resultat_numerique: 8.1, libelle_unite: 'mg/L', conclusion_conformite_prelevement: 'Eau conforme', conformite_limites_bact_prelevement: 'C', conformite_limites_pc_prelevement: 'C'},
  {code_prelevement: '00091B', date_prelevement: '2026-11-20T08:00:00Z', libelle_parametre: 'Nitrates (en NO3)', resultat_numerique: 9.4, libelle_unite: 'mg/L', conclusion_conformite_prelevement: 'Eau d’alimentation conforme aux exigences de qualité', conformite_limites_bact_prelevement: 'C', conformite_limites_pc_prelevement: 'C'},
  {code_prelevement: '00091B', date_prelevement: '2026-11-20T08:00:00Z', libelle_parametre: 'Escherichia coli /100ml - MF', resultat_numerique: 0, libelle_unite: 'n/(100mL)', conclusion_conformite_prelevement: 'Eau d’alimentation conforme aux exigences de qualité', conformite_limites_bact_prelevement: 'C', conformite_limites_pc_prelevement: 'C'}]};
const r = A.resumeEauPotable(ep);
egal('F1 dernier prélèvement (20/11), conforme, 2 paramètres', [r.date, r.bact, r.pc, r.nbParametres], ['2026-11-20', true, true, 2]);
egal('F2 nitrates du dernier prélèvement qui en mesure', r.nitrates, {valeur: 9.4, unite: 'mg/L', date: '2026-11-20'});
egal('F3 non-conformité bactériologique repérée', A.resumeEauPotable({data: [{date_prelevement: '2026-11-20', conformite_limites_bact_prelevement: 'N', conformite_limites_pc_prelevement: 'C', conclusion_conformite_prelevement: 'Eau non conforme'}]}).bact, false);
egal('F4 aucun résultat', A.resumeEauPotable({data: []}), null);

function cas_proche(nom, v, att, tol) { if (Math.abs(v - att) <= tol) ok++; else { ko++; echecs.push(nom + ' → obtenu : ' + v); } }
if (FAUX) egal('Z1 cas faussé exprès', A.resumeCommune([{nom: 'Apt', code: '84003'}]).code, '84000');

console.log((ko ? '❌' : '✅') + ' Banc des données publiques d’AquaSol : ' + ok + ' cas justes, ' + ko + ' faux');
echecs.forEach((e) => console.log('   ✗ ' + e));
process.exit(ko ? 1 : 0);
