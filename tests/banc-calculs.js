/* Banc d'essai des calculs d'AquaSol — « npm test » (ou node tests/banc-calculs.js).
   Les fonctions sont prises telles quelles dans app/app.js et app/evo/commun.js (aucune copie) :
   A. valeurs de référence recopiées à la main depuis les arrêtés (seuils, rendements, logique « ou ») ;
   B. double calcul (azote global, flux, charge en EH, dates d'échéance) ;
   C. cohérence. Un seul cas faux = code de sortie 1. AQUASOL_FAUX=1 fausse un cas exprès. */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const APP = path.join(__dirname, '..', 'app');
const N = require(path.join(APP, 'normes.js'));
const FAUX = process.env.AQUASOL_FAUX === '1';

/* ---- extraction des fonctions du logiciel, sans charger l'interface ---- */
function extraire(src, nom) {
  const i = src.indexOf('function ' + nom + '(');
  if (i < 0) throw new Error('fonction introuvable : ' + nom);
  let j = src.indexOf('{', src.indexOf(')', i)), n = 0;
  for (; j < src.length; j++) { if (src[j] === '{') n++; else if (src[j] === '}' && --n === 0) break; }
  return src.slice(i, j + 1);
}
const appSrc = fs.readFileSync(path.join(APP, 'app.js'), 'utf8'), comSrc = fs.readFileSync(path.join(APP, 'evo', 'commun.js'), 'utf8');
const noms = ['isoDate', 'dateLocale', 'versDate', 'ajoutJours', 'ajoutMois', 'ecartJours', 'nombre', 'fmt', 'lireValeur', 'evaluerParam', 'evaluerCampagne', 'frequenceMois', 'dansSaison', 'versProchaineSaison', 'etatDate', 'echeancePoint', 'lier'];
const code = noms.map((n) => extraire(appSrc, n)).join('\n') + '\n' + ['evaluerFormule', 'calculerParametres', 'fluxCampagne'].map((n) => extraire(comSrc, n)).join('\n');
const ctx = {console, AUJ: '2026-12-04'};
vm.createContext(ctx);
vm.runInContext(`
  const MOIS = ["janvier","février","mars","avril","mai","juin","juillet","août","septembre","octobre","novembre","décembre"];
  var D = {profils: [], typesOuvrage: [], chantiers: [], campagnes: [], reglages: {}};
  const auj = () => AUJ;
  const R = () => D.reglages;
  const profil = (id) => D.profils.find(p => p.id === id);
  const typeOuvrage = (id) => D.typesOuvrage.find(t => t.id === id) || D.typesOuvrage.find(t => t.id === "autre");
  const chantier = (id) => D.chantiers.find(c => c.id === id);
  const campagnesPoint = (pid) => D.campagnes.filter(c => c.pointId === pid && !c.duplicataDe).sort((a, b) => a.date.localeCompare(b.date));
  ${code}
  this.F = {evaluerParam, evaluerCampagne, frequenceMois, echeancePoint, ajoutMois, ajoutJours, ecartJours, lireValeur, evaluerFormule, calculerParametres, fluxCampagne, dansSaison, versProchaineSaison, D: () => D, setD: (d) => { D = d; }};
`, ctx);
const F = ctx.F;
const clone = (o) => JSON.parse(JSON.stringify(o));
F.setD({profils: clone(N.PROFILS_DEFAUT), typesOuvrage: clone(N.TYPES_OUVRAGE_DEFAUT), chantiers: [], campagnes: [], reglages: clone(N.REGLAGES_DEFAUT)});

let ok = 0, ko = 0; const echecs = [];
function cas(g, nom, obtenu, attendu, tol) {
  const bon = typeof attendu === 'number' ? Math.abs(obtenu - attendu) <= (tol ?? 1e-9) : JSON.stringify(obtenu) === JSON.stringify(attendu);
  if (bon) ok++; else { ko++; echecs.push(`${g} ${nom}`); }
  console.log(`  ${bon ? '✔' : '✘'} ${g} ${nom}${bon ? '' : ` — obtenu ${JSON.stringify(obtenu)}, attendu ${JSON.stringify(attendu)}`}`);
}
const P = (prof, code) => N.PROFILS_DEFAUT.find((p) => p.id === prof).parametres.find((p) => p.code === code);
const st = (prof, code, entree, sortie) => F.evaluerParam(P(prof, code), {entree, sortie}).statut;

console.log('A. Conformité — seuils recopiés des arrêtés');
/* ANC (arrêté du 7/09/2009) : MES ≤ 30 mg/L, DBO5 ≤ 35 mg/L en sortie */
cas('A1', 'ANC : DBO5 sortie 20 mg/L → conforme', st('anc_rejet', 'DBO5', null, '20'), 'ok');
cas('A2', 'ANC : DBO5 sortie 33 mg/L → proche du seuil (à moins de 10 %)', st('anc_rejet', 'DBO5', null, '33'), 'proche');
cas('A3', 'ANC : DBO5 sortie 36 mg/L → hors norme', st('anc_rejet', 'DBO5', null, '36'), FAUX ? 'ok' : 'hors');
cas('A4', 'ANC : MES sortie 30 mg/L pile → conforme mais proche', st('anc_rejet', 'MES', null, '30'), 'proche');
cas('A5', 'ANC : MES « < 5 » → conforme', st('anc_rejet', 'MES', null, '<5'), 'ok');
/* Collectif < 2000 EH (arrêté du 21/07/2015, annexe III) : DBO5 35 mg/L OU rendement ≥ 60 % */
cas('A6', 'Collectif : DBO5 50 mg/L, entrée 400 → rendement 87,5 % → conforme par le rendement', st('collectif_rejet', 'DBO5', '400', '50'), 'ok');
cas('A7', 'Collectif : DBO5 50 mg/L, entrée 100 → rendement 50 % → hors norme', st('collectif_rejet', 'DBO5', '100', '50'), 'hors');
cas('A8', 'Collectif : DBO5 50 mg/L sans entrée → hors norme (rendement non calculable)', st('collectif_rejet', 'DBO5', null, '50'), 'hors');
cas('A9', 'Collectif : DCO 150 mg/L → conforme (seuil 200)', st('collectif_rejet', 'DCO', null, '150'), 'ok');
cas('A9b', 'Collectif : DCO 185 mg/L sans entrée → proche du seuil (à moins de 10 %)', st('collectif_rejet', 'DCO', null, '185'), 'proche');
cas('A10', 'Collectif : MES 120 mg/L, entrée 300 → rendement 60 % ≥ 50 % → conforme', st('collectif_rejet', 'MES', '300', '120'), 'ok');
cas('A11', 'pH 5,8 → hors norme (plage 6 – 8,5)', st('collectif_rejet', 'PH', null, '5,8'), 'hors');
cas('A12', 'pH 8,6 → hors norme', st('collectif_rejet', 'PH', null, '8.6'), 'hors');
cas('A13', 'pH 7,2 → conforme', st('collectif_rejet', 'PH', null, '7,2'), 'ok');
cas('A14', 'Température 26 °C → hors norme (< 25 °C)', st('collectif_rejet', 'TEMP', null, '26'), 'hors');
cas('A15', 'Limite de quantification « < 50 » au-dessus du seuil 35 → à vérifier (proche)', st('anc_rejet', 'DBO5', null, '<50'), 'proche');
cas('A16', 'Valeur « nd » (non détecté) → conforme', st('anc_rejet', 'DBO5', null, 'nd'), 'ok');

/* Eau destinée à la consommation (arrêté du 11/01/2007 modifié, annexe I) — ajoutés par la série commune (09/12/2026) :
   nitrates ≤ 50 mg/L, nitrites ≤ 0,5 mg/L au robinet, ammonium ≤ 0,1 mg/L (référence), pH entre 6,5 et 9, E. coli 0 / 100 mL */
cas('A17', 'Eau potable : nitrates 49 mg/L → conforme mais proche', st('eau_potable', 'NO3', null, '49'), 'proche');
cas('A18', 'Eau potable : nitrates 51 mg/L → hors norme', st('eau_potable', 'NO3', null, '51'), 'hors');
cas('A19', 'Eau potable : nitrites 0,6 mg/L → hors norme (limite 0,5)', st('eau_potable', 'NO2', null, '0,6'), 'hors');
cas('A20', 'Eau potable : nitrites 0,3 mg/L → conforme', st('eau_potable', 'NO2', null, '0,3'), 'ok');
cas('A21', 'Eau potable : ammonium 0,12 mg/L → hors référence (0,1)', st('eau_potable', 'NH4', null, '0,12'), 'hors');
cas('A22', 'Eau potable : pH 6,4 → hors (plage 6,5 – 9)', st('eau_potable', 'PH', null, '6,4'), 'hors');
cas('A23', 'Eau potable : pH 9,1 → hors', st('eau_potable', 'PH', null, '9,1'), 'hors');
cas('A24', 'Eau potable : pH 7,5 → conforme', st('eau_potable', 'PH', null, '7,5'), 'ok');
cas('A25', 'Eau potable : 1 E. coli / 100 mL → hors norme (limite 0)', st('eau_potable', 'ECOLI', null, '1'), 'hors');
cas('A26', 'Eau potable : 0 E. coli → conforme', st('eau_potable', 'ECOLI', null, '0'), 'ok');

console.log('\nB. Double calcul');
/* rendement = (entrée − sortie) / entrée */
const r = F.evaluerParam(P('collectif_rejet', 'DBO5'), {entree: '320', sortie: '24'}).rendement;
cas('B1', 'Rendement DBO5 320 → 24 mg/L = 92,5 %', r, (320 - 24) / 320 * 100, 1e-9);
/* azote global : NGL = NTK + NO3 × 14/62 + NO2 × 14/46 (masses molaires N 14, NO3 62, NO2 46) */
const lc = (v) => (c) => (v[c] == null ? null : F.lireValeur(v[c]));
const ngl = F.evaluerFormule(P('collectif_rejet', 'NGL').formule, lc({NTK: '12', NO3: '31', NO2: '4,6'}));
cas('B2', 'NGL : NTK 12 + NO3 31 + NO2 4,6 → 12 + 7 + 1,4 = 20,4 mg N/L', ngl.val, 20.4, 1e-9);
const ngl2 = F.evaluerFormule(P('collectif_rejet', 'NGL').formule, lc({NTK: '12', NO3: '31'}));
cas('B3', 'NGL sans nitrites mesurés (facultatif) → 19 mg N/L', ngl2.val, 19, 1e-9);
cas('B4', 'NGL sans NTK → calcul impossible (NTK manquant)', F.evaluerFormule(P('collectif_rejet', 'NGL').formule, lc({NO3: '31'})).manquant, 'NTK');
const ngl3 = F.evaluerFormule('NTK + NO3*14/62', lc({NTK: '<1', NO3: '<2'}));
cas('B5', 'NGL avec « < » partout → résultat « < »', [+(ngl3.val.toFixed(3)), ngl3.inf], [1.452, true]);
const cp = {parametres: clone(N.PROFILS_DEFAUT.find((p) => p.id === 'collectif_rejet').parametres), valeurs: {NTK: {sortie: '12'}, NO3: {sortie: '31'}}};
F.calculerParametres(cp);
cas('B6', 'Calcul automatique de NGL dans la campagne : « 19 »', cp.valeurs.NGL && cp.valeurs.NGL.sortie, '19');
/* flux et charge : 30 m³/j, DBO5 entrée 400 mg/L → 12 kg/j → 12 000 / 60 g = 200 EH ; chantier de 250 EH → 80 % ;
   charge hydraulique 30 000 L / (250 × 150 L) = 80 % */
F.D().chantiers = [{id: 'c1', eh: 250}];
const fx = F.fluxCampagne({chantierId: 'c1', debit: '30', parametres: cp.parametres, valeurs: {DBO5: {entree: '400', sortie: '20'}}});
cas('B7', 'Flux DBO5 entrée = 30 m³/j × 400 mg/L = 12 kg/j', fx.flux.find((f) => f.code === 'DBO5').entree, 12, 1e-9);
cas('B8', 'Charge organique = 12 000 g / 60 g par EH = 200 EH', fx.ehOrga, 200, 1e-9);
cas('B9', 'Taux de charge organique = 200 / 250 = 80 %', fx.tauxOrga, 80, 1e-9);
cas('B10', 'Taux de charge hydraulique = 30 000 / (250 × 150) = 80 %', fx.tauxHydro, 80, 1e-9);
/* dates */
cas('B11', '31 janvier + 1 mois = 28 février (année non bissextile)', F.ajoutMois('2027-01-31', 1), '2027-02-28');
cas('B12', '31 janvier 2028 + 1 mois = 29 février (bissextile)', F.ajoutMois('2028-01-31', 1), '2028-02-29');
cas('B13', '15 mars + 12 mois = 15 mars suivant', F.ajoutMois('2026-03-15', 12), '2027-03-15');
cas('B14', 'Écart entre le 1er mars et le 1er avril = 31 jours (changement d’heure compris)', F.ecartJours('2026-03-01', '2026-04-01'), 31);

console.log('\nC. Périodicité et échéances');
/* Collectif 300 EH → palier ≤ 499 EH : bilan tous les 24 mois ; 800 EH → 12 mois ; 1500 EH → 6 mois */
const prC = F.D().profils.find((p) => p.id === 'collectif_rejet');
[[300, 24], [800, 12], [1500, 6]].forEach(([eh, m]) => cas('C1', `Collectif ${eh} EH → tous les ${m} mois`, F.frequenceMois({typeOuvrage: 'phyto_collectif', eh}, {}, prC).mois, m));
cas('C2', 'Fréquence réglée sur le point prioritaire (3 mois)', F.frequenceMois({typeOuvrage: 'phyto_collectif', eh: 300}, {frequenceMois: 3}, prC).mois, 3);
const D = F.D();
D.chantiers = [{id: 'ch', nom: 'Phyto Saignon', typeOuvrage: 'phyto_anc', miseEnService: '2026-06-10'}];
const pt = {id: 'p1', nom: 'Sortie filtre', profilId: 'anc_rejet'};
let e = F.echeancePoint(D.chantiers[0], pt);
cas('C3', 'ANC sans analyse : démarrage 6 mois après la mise en service (10/06 → 10/12)', e.date, '2026-12-10');
D.campagnes = [{id: 'k1', pointId: 'p1', chantierId: 'ch', date: '2026-11-20', profilId: 'anc_rejet', valeurs: {DBO5: {sortie: '12'}, MES: {sortie: '8'}}}];
e = F.echeancePoint(D.chantiers[0], pt);
cas('C4', 'Analyse conforme le 20/11/2026 → suivante 12 mois après', e.date, '2027-11-20');
D.campagnes.push({id: 'k2', pointId: 'p1', chantierId: 'ch', date: '2026-11-28', profilId: 'anc_rejet', valeurs: {DBO5: {sortie: '48'}}});
e = F.echeancePoint(D.chantiers[0], pt);
cas('C5', 'Hors norme le 28/11/2026 → contre-analyse sous 21 jours (19/12)', e.date, '2026-12-19');
cas('C6', 'Contre-analyse : échéance « à faire » (dans 15 j)', [e.etat, e.jours], ['afaire', 15]);
/* baignade : saison mai → septembre, mensuel ; une échéance en décembre est reportée au 1er mai */
D.chantiers.push({id: 'bg', nom: 'Bassin de baignade', typeOuvrage: 'baignade'});
D.campagnes.push({id: 'k3', pointId: 'pb', chantierId: 'bg', date: '2026-09-15', profilId: 'baignade', valeurs: {}});
const pb = {id: 'pb', nom: 'Bassin', profilId: 'baignade', saison: {debut: 5, fin: 9}};
e = F.echeancePoint(D.chantiers[1], pb);
cas('C7', 'Baignade : hors saison → prochain prélèvement le 1er mai 2027', e.date, '2027-05-01');
cas('C8', 'Saison à cheval sur l’année (novembre → février) : janvier est dans la saison', F.dansSaison('2027-01-10', {debut: 11, fin: 2}), true);
/* campagne entière */
const ev = F.evaluerCampagne({parametres: clone(P('collectif_rejet', 'PH') ? N.PROFILS_DEFAUT.find((p) => p.id === 'collectif_rejet').parametres : []), valeurs: {DBO5: {entree: '400', sortie: '20'}, PH: {sortie: '5,5'}, DCO: {sortie: '190'}}});
cas('C9', 'Campagne : 1 hors norme (pH), 1 proche (DCO 190/200), 1 conforme → « hors »', [ev.statut, ev.nbHors, ev.nbProche, ev.nbOk], ['hors', 1, 1, 1]);
cas('C10', 'Les seuils par défaut correspondent à la version de normes livrée', N.NORMES_VERSION, '2026-10b');

const res = {logiciel: 'AquaSol', date: new Date().toISOString(), ok: ko === 0, justes: ok, faux: ko, echecs};
fs.writeFileSync(path.join(__dirname, '..', 'controle-calculs.json'), JSON.stringify(res, null, 1));
console.log(`\n${ko ? '❌' : '✅'} Banc des calculs d’AquaSol : ${ok} cas justes, ${ko} faux`);
process.exit(ko ? 1 : 0);
