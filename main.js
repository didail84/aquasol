// AquaSol — processus principal Electron
const { app, BrowserWindow, ipcMain, dialog, Notification, shell, Menu } = require('electron');
const path = require("path");
/* Banc d'essai (npm test) : données dans un dossier temporaire vide */
const BANC = process.argv.includes('--banc-essai');
if (BANC) app.setPath('userData', path.join(require('os').tmpdir(), 'aquasol-banc-' + process.pid));
const fs = require("fs");
const os = require("os");

const NOM_FICHIER = "aquasol-donnees.json";
let derniereEcriture = 0, fichierSurveille = null;
// Synchronisation : si le fichier est modifié par un autre ordinateur (dossier partagé), on prévient l'interface
function surveillerFichier(f) {
  if (fichierSurveille === f) return;
  if (fichierSurveille) fs.unwatchFile(fichierSurveille);
  fichierSurveille = f;
  fs.watchFile(f, { interval: 5000 }, (cur) => {
    if (cur.mtimeMs > derniereEcriture + 3000 && fenetre && !fenetre.isDestroyed()) fenetre.webContents.send("donnees:changeesAilleurs");
  });
}
let fenetre = null;
if (process.env.AQUASOL_DATA) app.setPath("userData", process.env.AQUASOL_DATA);

function cheminConfig() { return path.join(app.getPath("userData"), "config.json"); }
function lireConfig() {
  try { return JSON.parse(fs.readFileSync(cheminConfig(), "utf8")); } catch { return {}; }
}
function ecrireConfig(cfg) {
  fs.mkdirSync(path.dirname(cheminConfig()), { recursive: true });
  fs.writeFileSync(cheminConfig(), JSON.stringify(cfg, null, 2), "utf8");
}
function dossierDonnees() {
  const cfg = lireConfig();
  if (cfg.dossierDonnees && fs.existsSync(cfg.dossierDonnees)) return cfg.dossierDonnees;
  return app.getPath("userData");
}
function cheminDonnees() { return path.join(dossierDonnees(), NOM_FICHIER); }

function sauvegardeAuto(contenu) {
  // une copie par jour, on garde les 15 dernières
  try {
    const dos = path.join(app.getPath("userData"), "sauvegardes");
    fs.mkdirSync(dos, { recursive: true });
    const jour = new Date().toISOString().slice(0, 10);
    const f = path.join(dos, `aquasol-${jour}.json`);
    fs.writeFileSync(f, contenu, "utf8");
    const liste = fs.readdirSync(dos).filter(n => n.startsWith("aquasol-")).sort();
    while (liste.length > 15) fs.unlinkSync(path.join(dos, liste.shift()));
  } catch (e) { console.error("Sauvegarde auto :", e.message); }
}

function creerFenetre() {
  fenetre = new BrowserWindow({
    width: 1400, height: 900, minWidth: 1000, minHeight: 650,
    title: "AquaSol",
    icon: path.join(__dirname, "build", "icon.png"),
    backgroundColor: "#f4f6f3",
    webPreferences: { preload: path.join(__dirname, "preload.js"), contextIsolation: true, nodeIntegration: false }
  });
  if (BANC) require('./tests/demarrage.js')(fenetre, app);
  fenetre.loadFile(path.join(__dirname, "app", "index.html"));
  fenetre.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: "deny" }; });

  // Mode test : capture d'écran automatique (utilisé uniquement pour les essais)
  if (process.env.AQUASOL_CAPTURE) {
    fenetre.webContents.on("console-message", (e, niveau, message, ligne, source) => {
      const lvl = e && e.level !== undefined ? e.level : niveau; const msg = e && e.message !== undefined ? e.message : message;
      if (lvl === "error" || lvl === "warning" || lvl >= 2) console.log("CONSOLE", lvl, msg, (e && e.sourceId) || source || "", (e && e.lineNumber) || ligne || "");
    });
    const vues = (process.env.AQUASOL_VUES || "tableau").split(",");
    fenetre.webContents.once("did-finish-load", async () => {
      if (process.env.AQUASOL_EXEMPLES) { await new Promise(r => setTimeout(r, 700)); await fenetre.webContents.executeJavaScript("chargerExemples()"); }
      if (process.env.AQUASOL_JS) {
        const res = await fenetre.webContents.executeJavaScript(fs.readFileSync(process.env.AQUASOL_JS, "utf8"));
        fs.writeFileSync(path.join(process.env.AQUASOL_CAPTURE, "resultat-test.json"), JSON.stringify(res, null, 2));
      }
      for (const v of vues) {
        await new Promise(r => setTimeout(r, 900));
        try { await fenetre.webContents.executeJavaScript(`try { window.__allerVers && window.__allerVers(${JSON.stringify(v)}); "" } catch (e) { String(e.stack || e) }`).then(r => { if (r) console.log("ERREUR VUE", v, r); }); } catch (e) { console.log("ERREUR VUE", v, e.message); }
        await new Promise(r => setTimeout(r, 900));
        const img = await fenetre.webContents.capturePage();
        fs.writeFileSync(path.join(process.env.AQUASOL_CAPTURE, `capture-${v.replace(/[^a-z0-9]/gi, "_")}.png`), img.toPNG());
      }
      app.quit();
    });
  }
}

const menuModele = [
  ...(process.platform === "darwin" ? [{ role: "appMenu" }] : []),
  { label: "Fichier", submenu: [{ role: process.platform === "darwin" ? "close" : "quit", label: "Quitter" }] },
  { label: "Édition", submenu: [
    { role: "undo", label: "Annuler" }, { role: "redo", label: "Rétablir" }, { type: "separator" },
    { role: "cut", label: "Couper" }, { role: "copy", label: "Copier" }, { role: "paste", label: "Coller" }, { role: "selectAll", label: "Tout sélectionner" }
  ] },
  { label: "Affichage", submenu: [
    { role: "reload", label: "Recharger" }, { role: "resetZoom", label: "Taille normale" },
    { role: "zoomIn", label: "Agrandir" }, { role: "zoomOut", label: "Réduire" }, { role: "togglefullscreen", label: "Plein écran" },
    { type: "separator" }, { role: "toggleDevTools", label: "Outils de développement" }
  ] }
];

if (process.env.AQUASOL_CAPTURE) {
  // mode test : les boîtes « Enregistrer sous » écrivent directement dans le dossier de capture
  dialog.showSaveDialog = async (_w, o) => ({ canceled: false, filePath: path.join(process.env.AQUASOL_CAPTURE, path.basename(o.defaultPath)) });
  shell.openPath = async () => "";
  // mode test : les boîtes « Ouvrir » renvoient les fichiers listés dans AQUASOL_OUVRIR (séparés par |), dans l'ordre
  const fileOuvrir = (process.env.AQUASOL_OUVRIR || "").split("|").filter(Boolean);
  dialog.showOpenDialog = async () => fileOuvrir.length ? { canceled: false, filePaths: [fileOuvrir.shift()] } : { canceled: true, filePaths: [] };
}
app.whenReady().then(() => {
  require('./socle-main.js').installer({ app, ipcMain, shell, dialog, Notification, PKG: require('./package.json'), fenetre: () => BrowserWindow.getAllWindows()[0] });
  Menu.setApplicationMenu(Menu.buildFromTemplate(menuModele));
  if (process.platform === "win32") app.setAppUserModelId("fr.compagniedesforestiers.aquasol");
  creerFenetre();
  app.on("activate", () => { if (BrowserWindow.getAllWindows().length === 0) creerFenetre(); });
});
app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });

// ---------- Données ----------
ipcMain.handle("donnees:charger", () => {
  const f = cheminDonnees();
  if (!fs.existsSync(f)) return { donnees: null, chemin: f };
  try { return { donnees: JSON.parse(fs.readFileSync(f, "utf8")), chemin: f }; }
  catch (e) { return { donnees: null, chemin: f, erreur: "Fichier de données illisible : " + e.message }; }
});
ipcMain.handle("donnees:enregistrer", (_e, donnees) => {
  const f = cheminDonnees();
  const contenu = JSON.stringify(donnees, null, 1);
  const tmp = f + ".tmp";
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(tmp, contenu, "utf8");
  fs.renameSync(tmp, f);
  derniereEcriture = Date.now(); surveillerFichier(f);
  sauvegardeAuto(contenu);
  return { ok: true, chemin: f };
});
ipcMain.handle("donnees:choisirDossier", async () => {
  const r = await dialog.showOpenDialog(fenetre, {
    title: "Dossier de données partagé (iCloud Drive, OneDrive, Google Drive…)",
    properties: ["openDirectory", "createDirectory"]
  });
  if (r.canceled || !r.filePaths[0]) return null;
  const nouveau = r.filePaths[0];
  const ancien = cheminDonnees();
  const cible = path.join(nouveau, NOM_FICHIER);
  let action = "existant";
  if (!fs.existsSync(cible) && fs.existsSync(ancien)) { fs.copyFileSync(ancien, cible); action = "copie"; }
  const cfg = lireConfig(); cfg.dossierDonnees = nouveau; ecrireConfig(cfg);
  return { dossier: nouveau, action };
});
ipcMain.handle("donnees:dossierParDefaut", () => {
  const cfg = lireConfig(); const ancien = cheminDonnees();
  delete cfg.dossierDonnees; ecrireConfig(cfg);
  const cible = cheminDonnees();
  if (!fs.existsSync(cible) && fs.existsSync(ancien)) fs.copyFileSync(ancien, cible);
  return cible;
});
ipcMain.handle("donnees:ouvrirSauvegardes", () => {
  const dos = path.join(app.getPath("userData"), "sauvegardes");
  fs.mkdirSync(dos, { recursive: true });
  shell.openPath(dos);
});

// ---------- Fichiers ----------
ipcMain.handle("fichier:sauver", async (_e, { nom, contenu, filtres, bom }) => {
  const r = await dialog.showSaveDialog(fenetre, { defaultPath: path.join(app.getPath("documents"), nom), filters: filtres || [] });
  if (r.canceled || !r.filePath) return null;
  fs.writeFileSync(r.filePath, (bom ? "﻿" : "") + contenu, "utf8");
  return r.filePath;
});
ipcMain.handle("fichier:ouvrirTexte", async (_e, { filtres }) => {
  const r = await dialog.showOpenDialog(fenetre, { properties: ["openFile"], filters: filtres || [] });
  if (r.canceled || !r.filePaths[0]) return null;
  return { nom: path.basename(r.filePaths[0]), contenu: fs.readFileSync(r.filePaths[0], "utf8") };
});
ipcMain.handle("fichier:ouvrirPdf", async () => {
  const r = await dialog.showOpenDialog(fenetre, { title: "Rapport de laboratoire (PDF)", properties: ["openFile"], filters: [{ name: "PDF", extensions: ["pdf"] }] });
  if (r.canceled || !r.filePaths[0]) return null;
  const buf = fs.readFileSync(r.filePaths[0]);
  if (buf.length > 18 * 1024 * 1024) return { erreur: "PDF trop lourd (plus de 18 Mo)." };
  return { nom: path.basename(r.filePaths[0]), base64: buf.toString("base64") };
});
ipcMain.handle("fichier:pdfDepuisHtml", async (_e, { nom, html }) => {
  const r = await dialog.showSaveDialog(fenetre, { defaultPath: path.join(app.getPath("documents"), nom), filters: [{ name: "PDF", extensions: ["pdf"] }] });
  if (r.canceled || !r.filePath) return null;
  const tmp = path.join(os.tmpdir(), `aquasol-rapport-${Date.now()}.html`);
  fs.writeFileSync(tmp, html, "utf8");
  const w = new BrowserWindow({ show: false, webPreferences: { offscreen: true } });
  await w.loadFile(tmp);
  const pdf = await w.webContents.printToPDF({ printBackground: true, pageSize: "A4", margins: { marginType: "default" } });
  w.destroy(); fs.unlinkSync(tmp);
  fs.writeFileSync(r.filePath, pdf);
  shell.openPath(r.filePath);
  return r.filePath;
});

// ---------- Notifications ----------
ipcMain.handle("notifier", (_e, { titre, texte }) => {
  if (Notification.isSupported()) {
    const n = new Notification({ title: titre, body: texte, icon: path.join(__dirname, "build", "icon.png") });
    n.on("click", () => { if (fenetre) { fenetre.show(); fenetre.focus(); } });
    n.show();
  }
  return true;
});

// ---------- Gemini ----------
ipcMain.handle("gemini:generer", async (_e, { cle, modele, parties, json, systeme }) => {
  if (!cle) return { erreur: "Aucune clé API Gemini. Renseigne-la dans Réglages → Assistant IA." };
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modele || "gemini-2.5-flash")}:generateContent`;
  const corps = {
    contents: [{ role: "user", parts: parties }],
    generationConfig: { temperature: 0.3, ...(json ? { responseMimeType: "application/json" } : {}) }
  };
  if (systeme) corps.systemInstruction = { parts: [{ text: systeme }] };
  try {
    const rep = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": cle }, body: JSON.stringify(corps) });
    const txt = await rep.text();
    let data; try { data = JSON.parse(txt); } catch { data = null; }
    if (!rep.ok) {
      const msg = data && data.error ? data.error.message : txt.slice(0, 300);
      return { erreur: `Gemini a répondu ${rep.status} : ${msg}` };
    }
    const texte = (data.candidates?.[0]?.content?.parts || []).map(p => p.text || "").join("");
    if (!texte) return { erreur: "Réponse vide de Gemini (contenu bloqué ou quota atteint)." };
    return { texte };
  } catch (e) {
    return { erreur: "Impossible de joindre Gemini (connexion internet ?) : " + e.message };
  }
});

ipcMain.handle("app:infos", () => ({ version: app.getVersion(), chemin: cheminDonnees(), plateforme: process.platform }));
ipcMain.handle("app:ouvrirLien", (_e, url) => shell.openExternal(url));

// ---------- Photos de prélèvement (dossier à côté du fichier de données) ----------
function dossierPhotos() { const d = path.join(dossierDonnees(), "aquasol-photos"); fs.mkdirSync(d, { recursive: true }); return d; }
ipcMain.handle("photo:sauver", (_e, { base64, ext }) => {
  const nom = `photo-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}.${(ext || "jpg").replace(/[^a-z0-9]/gi, "")}`;
  fs.writeFileSync(path.join(dossierPhotos(), nom), Buffer.from(base64, "base64"));
  return { ref: nom };
});
ipcMain.handle("photo:lire", (_e, ref) => {
  const f = path.join(dossierPhotos(), path.basename(String(ref || "")));
  if (!fs.existsSync(f)) return null;
  const ext = path.extname(f).slice(1).toLowerCase();
  return `data:image/${ext === "png" ? "png" : "jpeg"};base64,` + fs.readFileSync(f).toString("base64");
});
ipcMain.handle("photo:supprimer", (_e, ref) => {
  const f = path.join(dossierPhotos(), path.basename(String(ref || "")));
  try { if (fs.existsSync(f)) fs.unlinkSync(f); } catch {}
  return true;
});

// ---------- Ouverture d'un fichier quelconque (Excel, CSV, JSON) ----------
ipcMain.handle("fichier:ouvrir", async (_e, { filtres, titre }) => {
  const r = await dialog.showOpenDialog(fenetre, { title: titre || "Ouvrir un fichier", properties: ["openFile"], filters: filtres || [] });
  if (r.canceled || !r.filePaths[0]) return null;
  const buf = fs.readFileSync(r.filePaths[0]);
  if (buf.length > 25 * 1024 * 1024) return { erreur: "Fichier trop lourd (plus de 25 Mo)." };
  return { nom: path.basename(r.filePaths[0]), base64: buf.toString("base64") };
});

// ---------- Pluie des jours précédents (Open-Meteo, gratuit, sans clé) ----------
ipcMain.handle("meteo:pluie", async (_e, { lat, lon, date }) => {
  try {
    const fin = date || new Date().toISOString().slice(0, 10);
    const d = new Date(fin + "T12:00:00"); d.setDate(d.getDate() - 3);
    const debut = d.toISOString().slice(0, 10);
    const recent = (Date.now() - new Date(fin + "T00:00:00").getTime()) < 80 * 86400000;
    const base = recent ? "https://api.open-meteo.com/v1/forecast" : "https://archive-api.open-meteo.com/v1/archive";
    const url = `${base}?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lon)}&daily=precipitation_sum&timezone=Europe%2FParis&start_date=${debut}&end_date=${fin}`;
    const rep = await fetch(url, { signal: AbortSignal.timeout(10000) });
    if (!rep.ok) return { erreur: `Service météo indisponible (${rep.status}).` };
    const j = await rep.json();
    const jours = (j.daily?.time || []).map((t, i) => ({ date: t, mm: j.daily.precipitation_sum[i] }));
    const avant = jours.filter(x => x.date < fin);
    const total = avant.reduce((s, x) => s + (Number(x.mm) || 0), 0);
    return { pluie72h: Math.round(total * 10) / 10, jours };
  } catch (e) { return { erreur: "Impossible de joindre le service météo : " + e.message }; }
});

// ---------- Géolocalisation d'adresses (Géoplateforme IGN / Base Adresse Nationale) ----------
ipcMain.handle("geo:adresse", async (_e, { q }) => {
  const essais = [`https://data.geopf.fr/geocodage/search?q=${encodeURIComponent(q)}&limit=1`, `https://api-adresse.data.gouv.fr/search/?q=${encodeURIComponent(q)}&limit=1`];
  for (const url of essais) {
    try {
      const rep = await fetch(url, { signal: AbortSignal.timeout(8000) }); if (!rep.ok) continue;
      const j = await rep.json(); const f = j.features && j.features[0];
      if (f) return { lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0], label: f.properties.label, score: f.properties.score, type: f.properties.type };
      return { introuvable: true };
    } catch (e) { /* essai suivant */ }
  }
  return { erreur: "Service d'adresses injoignable (connexion internet ?)" };
});

// ---------- Dossier des espaces clients (fichiers HTML mis à jour automatiquement) ----------
ipcMain.handle("dossier:choisir", async (_e, { titre }) => {
  const r = await dialog.showOpenDialog(fenetre, { title: titre || "Choisir un dossier", properties: ["openDirectory", "createDirectory"] });
  return r.canceled || !r.filePaths[0] ? null : r.filePaths[0];
});
ipcMain.handle("dossier:ecrire", (_e, { dossier, nom, contenu }) => {
  try {
    if (!dossier || !fs.existsSync(dossier)) return { erreur: "Dossier introuvable : " + dossier };
    fs.writeFileSync(path.join(dossier, path.basename(nom)), contenu, "utf8");
    return { ok: true };
  } catch (e) { return { erreur: e.message }; }
});
ipcMain.handle("dossier:ouvrir", (_e, dossier) => { if (dossier) shell.openPath(dossier); });
