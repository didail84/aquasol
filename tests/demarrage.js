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
    const bloquantes = erreurs.filter((m) => /Uncaught|is not defined|is not a function|Cannot read prop/i.test(m));
    const ok = !bloquantes.length && etat.socle && etat.barre && etat.plantages === 0;
    console.log((ok ? '✔' : '✘') + ' Démarrage de AquaSol ' + app.getVersion() + ' : ' + JSON.stringify(etat));
    bloquantes.forEach((m) => console.log('  ✘ ' + m));
    setTimeout(() => app.exit(ok ? 0 : 1), 50);
  });
};
