const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("aquasol", {
  charger: () => ipcRenderer.invoke("donnees:charger"),
  enregistrer: (d) => ipcRenderer.invoke("donnees:enregistrer", d),
  choisirDossier: () => ipcRenderer.invoke("donnees:choisirDossier"),
  dossierParDefaut: () => ipcRenderer.invoke("donnees:dossierParDefaut"),
  ouvrirSauvegardes: () => ipcRenderer.invoke("donnees:ouvrirSauvegardes"),
  sauverFichier: (o) => ipcRenderer.invoke("fichier:sauver", o),
  ouvrirTexte: (o) => ipcRenderer.invoke("fichier:ouvrirTexte", o),
  ouvrirPdf: () => ipcRenderer.invoke("fichier:ouvrirPdf"),
  pdfDepuisHtml: (o) => ipcRenderer.invoke("fichier:pdfDepuisHtml", o),
  notifier: (o) => ipcRenderer.invoke("notifier", o),
  gemini: (o) => ipcRenderer.invoke("gemini:generer", o),
  infos: () => ipcRenderer.invoke("app:infos"),
  ouvrirLien: (u) => ipcRenderer.invoke("app:ouvrirLien", u),
  ouvrirFichier: (o) => ipcRenderer.invoke("fichier:ouvrir", o || {}),
  sauverPhoto: (o) => ipcRenderer.invoke("photo:sauver", o),
  lirePhoto: (ref) => ipcRenderer.invoke("photo:lire", ref),
  supprimerPhoto: (ref) => ipcRenderer.invoke("photo:supprimer", ref),
  meteo: (o) => ipcRenderer.invoke("meteo:pluie", o),
  geocoder: (o) => ipcRenderer.invoke("geo:adresse", o),
  choisirDossierSimple: (o) => ipcRenderer.invoke("dossier:choisir", o || {}),
  ecrireDansDossier: (o) => ipcRenderer.invoke("dossier:ecrire", o),
  ouvrirDossier: (d) => ipcRenderer.invoke("dossier:ouvrir", d),
  surChangementAilleurs: (cb) => ipcRenderer.on("donnees:changeesAilleurs", () => cb())
});

/* Socle 2.0 : base commune, liens entre logiciels, sauvegardes du socle */

contextBridge.exposeInMainWorld('socleDisque', {
  electron: true,
  listerSauvegardes: (l) => ipcRenderer.invoke('socle:listerSauvegardes', l),
  ecrireSauvegarde: (l, f, t, m) => ipcRenderer.invoke('socle:ecrireSauvegarde', l, f, t, m),
  lireSauvegarde: (l, id) => ipcRenderer.invoke('socle:lireSauvegarde', l, id),
  supprimerSauvegarde: (l, id) => ipcRenderer.invoke('socle:supprimerSauvegarde', l, id),
  copierVers: (d, l, f, t) => ipcRenderer.invoke('socle:copierVers', d, l, f, t),
  choisirDossier: () => ipcRenderer.invoke('socle:choisirDossier'),
  lireBase: () => ipcRenderer.invoke('socle:lireBase'),
  ecrireBase: (t) => ipcRenderer.invoke('socle:ecrireBase', t),
  enregistrerSous: (n, c) => ipcRenderer.invoke('socle:enregistrerSous', n, c),
  ouvrirExterne: (u) => ipcRenderer.invoke('socle:ouvrirExterne', u),
  notifier: (t, x) => ipcRenderer.invoke('socle:notifier', t, x),
  ouvrirLien: (u) => ipcRenderer.invoke('socle:ouvrirLien', u),
  surLien: (fn) => ipcRenderer.on('socle:lien', (e, url) => fn(url)),
  lireCommun: (n) => ipcRenderer.invoke('socle:lireCommun', n),
  ecrireCommun: (n, t) => ipcRenderer.invoke('socle:ecrireCommun', n, t),
  deposer: (d, f, t) => ipcRenderer.invoke('socle:deposer', d, f, t),
  relever: (d) => ipcRenderer.invoke('socle:relever', d),
  jeter: (d, f) => ipcRenderer.invoke('socle:jeter', d, f),
  infoAppli: () => ipcRenderer.invoke('socle:infoAppli'),
  lancer: (e) => ipcRenderer.invoke('socle:lancer', e),
  ranger: (o) => ipcRenderer.invoke('socle:ranger', o),
  bornes: () => ipcRenderer.invoke('socle:bornes'),
  placer: (b) => ipcRenderer.invoke('socle:placer', b),
  derniereVersion: (d) => ipcRenderer.invoke('socle:derniereVersion', d),
  espaceDisque: () => ipcRenderer.invoke('socle:espaceDisque'),
  toutCopier: () => ipcRenderer.invoke('socle:toutCopier')
});
