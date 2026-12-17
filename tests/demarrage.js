'use strict';
/* « electron . --banc-essai » : ouvre AquaSol dans une fenêtre, avec un dossier de données temporaire
   et vide, et vérifie que l'interface et le socle démarrent sans erreur (code 0), sinon code 1. */
module.exports = function demarrage(win, app) {
  const erreurs = [];
  win.webContents.on('console-message', (ev) => { const lvl = ev.level, msg = ev.message; if (lvl === 3 || lvl === 'error') erreurs.push(String(msg).slice(0, 300)); });
  win.webContents.once('did-finish-load', async () => {
    await new Promise((r) => setTimeout(r, 5000));
    let etat = {};
    try { etat = await win.webContents.executeJavaScript('({socle: !!(window.Socle && Socle.pret), barre: !!document.querySelector(".sc-barre"), ecrans: (window.Socle ? Socle.recherche.chercher("", 200).filter(function (r) { return r.groupe === "Écrans"; }).length : 0), plantages: window.Socle ? Socle.plantages.liste().length : -1})'); } catch (e) { erreurs.push(String(e)); }
    /* 2.5 : carte « Données publiques » sur une fiche chantier, avec des réponses d'exemple (sans Internet) */
    try {
      etat.donneesPubliques = await win.webContents.executeJavaScript(`(async function () {
        var REP = {
          'geo.api.gouv.fr': [{nom: 'Apt', code: '84003', codeDepartement: '84'}],
          'georisques': {data: [{code_insee: '84003', risques_detail: [{libelle_risque_long: 'Inondation'}, {libelle_risque_long: 'Séisme'}]}]},
          'niveaux_nappes/stations': {data: [{code_bss: '09435X0100/F', libelle_pe: 'Forage Gargas', nom_commune: 'Gargas', date_fin_mesure: '2026-12-16', geometry: {coordinates: [5.36, 43.90]}}]},
          'niveaux_nappes/chroniques': {data: [{date_mesure: '2026-12-16', profondeur_nappe: 12.634, niveau_nappe_eau: 201.37}]},
          'qualite_eau_potable': {data: [{code_prelevement: 'P1', date_prelevement: '2026-11-20T08:00:00Z', libelle_parametre: 'Nitrates (en NO3)', resultat_numerique: 9.4, libelle_unite: 'mg/L', conclusion_conformite_prelevement: 'Eau conforme', conformite_limites_bact_prelevement: 'C', conformite_limites_pc_prelevement: 'C'}]},
          'open-meteo': {daily: {time: ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04'], precipitation_sum: [2.4, 0, 11.35, 30]}}
        };
        var vrai = Socle.sources._joindre, appels = [];
        Socle.sources._joindre = async function (id, url) { appels.push(url); var k = Object.keys(REP).find(function (x) { return url.indexOf(x) >= 0; }); if (!k) throw new Error('pas de réponse d’exemple pour ' + url); return JSON.stringify(REP[k]); };
        try {
          var ch = {id: 'essai-dp', nom: 'Essai données publiques', client: '', commune: 'Apt', adresse: '', lat: '43,876', lon: '5,398', typeOuvrage: 'phyto_anc', eh: '5', miseEnService: '2025-01-01', iaActive: true, notes: '', points: [], creeLe: '2026-12-17'};
          D.chantiers.push(ch); sauver(); aller('chantier', {id: ch.id});
          var b = document.getElementById('b-dp'); if (!b) return {ok: false, raison: 'bouton absent'};
          b.click();
          for (var i = 0; i < 50 && !(chantier('essai-dp').donneesPubliques && document.querySelector('#dp-corps .sc-src')); i++) await new Promise(function (r) { setTimeout(r, 100); });
          var t = (document.getElementById('dp-corps') || {}).textContent || '';
          var pluie = await window.meteoPluie({lat: 43.876, lon: 5.398, date: '2026-12-04'});
          var ctx = contexteChantier(chantier('essai-dp'), 0);
          return {ok: /Inondation/.test(t) && /12,63 m/.test(t) && /Gargas/.test(t) && /conforme/.test(t) && /9,4 mg.L/.test(t) && pluie.pluie72h === 13.8 && /Géorisques/.test(ctx) && /Hub’Eau/.test(window.blocPdfDonneesPubliques(chantier('essai-dp'))),
            appels: appels.length, pluie: pluie.pluie72h, texte: t.slice(0, 400)};
        } finally { Socle.sources._joindre = vrai; }
      })()`);
      if (process.env.AQUASOL_CAPTURE_DP) { const img = await win.webContents.capturePage(); require('fs').writeFileSync(process.env.AQUASOL_CAPTURE_DP, img.toPNG()); }
    } catch (e) { erreurs.push('Données publiques : ' + String(e)); }
    const bloquantes = erreurs.filter((m) => /Uncaught|is not defined|is not a function|Cannot read prop/i.test(m));
    const ok = !bloquantes.length && etat.socle && etat.barre && etat.plantages === 0 && etat.donneesPubliques && etat.donneesPubliques.ok;
    console.log((ok ? '✔' : '✘') + ' Démarrage de AquaSol ' + app.getVersion() + ' : ' + JSON.stringify(etat));
    bloquantes.forEach((m) => console.log('  ✘ ' + m));
    setTimeout(() => app.exit(ok ? 0 : 1), 50);
  });
};
