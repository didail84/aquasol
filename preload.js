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
