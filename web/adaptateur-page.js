// AquaSol — adaptateur « page Claude » : remplace le pont Electron (window.aquasol)
// par les capacités de la page : stockage en ligne (db), Claude (sample), téléchargements.
(() => {
  "use strict";
  const utiliser = (nom) => (window.claude && window.claude.use) ? window.claude.use(nom).catch(() => null) : Promise.resolve(null);
  const etat = { cache: new Map(), file: Promise.resolve(), mode: "attente" };

  // --- Stockage : un document par chantier, par analyse, par organisme, par tournée + un pour normes et réglages ---
  const CLE_LOCALE = "aquasol-secours";
  const CLE_ATTENTE = "aquasol-attente";
  function versDocs(D) {
    const docs = new Map();
    const reglages = { ...D.reglages }; delete reglages.geminiKey; // jamais de clé dans les données partagées
    docs.set("aquasol/config", { version: D.version, normesVersion: D.normesVersion, profils: D.profils, typesOuvrage: D.typesOuvrage, reglages });
    for (const c of D.chantiers) docs.set("chantiers/" + c.id, c);
    for (const c of D.campagnes) docs.set("campagnes/" + c.id, c);
    for (const o of D.organismes || []) docs.set("organismes/" + o.id, o);
    for (const t of D.tournees || []) docs.set("tournees/" + t.id, t);
    for (const f of D.factures || []) docs.set("factures/" + f.id, f);
    for (const m of D.materiel || []) docs.set("materiel/" + m.id, m);
    return docs;
  }
  const lireLocal = (k) => { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch { return null; } };
  const ecrireLocal = (k, v) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };
  const signaler = (enAttente, quand) => window.dispatchEvent(new CustomEvent("aquasol-attente", { detail: { enAttente, quand } }));

  async function charger() {
    const db = await utiliser("db");
    if (!db) {
      etat.mode = "local";
      return { donnees: lireLocal(CLE_LOCALE), chemin: "navigateur (stockage en ligne indisponible)" };
    }
    etat.mode = "db"; etat.db = db;
    const attente = lireLocal(CLE_ATTENTE);
    let cfg, ch, cp, org, tr, fa, ma;
    try {
      [cfg, ch, cp, org, tr, fa, ma] = await Promise.all([db.doc("aquasol/config").get(), db.collection("chantiers").get(), db.collection("campagnes").get(), db.collection("organismes").get(), db.collection("tournees").get(), db.collection("factures").get(), db.collection("materiel").get()]);
    } catch (e) {
      // Pas de réseau au démarrage : on repart du dernier brouillon local s'il existe
      if (attente && attente.D) return { donnees: attente.D, chemin: "brouillon local (hors connexion)", horsConnexion: true };
      return { donnees: null, chemin: "page Claude", erreur: "Impossible de lire les données en ligne (connexion ?). Réessaie quand le réseau revient." };
    }
    etat.cache.clear();
    const brut = (s) => JSON.parse(JSON.stringify(s.data()));
    let D = null;
    if (cfg.exists || !ch.empty || !cp.empty) {
      const c = cfg.exists ? brut(cfg) : {};
      D = { version: c.version || 1, normesVersion: c.normesVersion, profils: c.profils, typesOuvrage: c.typesOuvrage, reglages: c.reglages,
        chantiers: ch.docs.map(brut), campagnes: cp.docs.map(brut), organismes: org.empty ? undefined : org.docs.map(brut), tournees: tr.docs.map(brut), factures: fa.docs.map(brut), materiel: ma.docs.map(brut) };
      for (const [k, v] of versDocs(D)) etat.cache.set(k, JSON.stringify(v));
    }
    return { donnees: D, chemin: "page Claude", attente: attente && attente.D ? { quand: attente.quand, D: attente.D } : null };
  }

  let dernierD = null, minuterieReessai = null;
  function reessayerPlusTard() {
    clearTimeout(minuterieReessai);
    minuterieReessai = setTimeout(() => { if (dernierD) enregistrer(dernierD); }, 30000);
  }
  window.addEventListener("online", () => { if (dernierD && lireLocal(CLE_ATTENTE)) enregistrer(dernierD); });

  function enregistrer(D) {
    dernierD = D;
    const tache = etat.file.then(async () => {
      if (etat.mode !== "db") { ecrireLocal(CLE_LOCALE, D); return { ok: true }; }
      const voulus = versDocs(D);
      for (const [chemin, corps] of voulus) {
        const json = JSON.stringify(corps);
        if (etat.cache.get(chemin) === json) continue;
        await etat.db.doc(chemin).set(JSON.parse(json));
        etat.cache.set(chemin, json);
      }
      for (const chemin of [...etat.cache.keys()]) {
        if (!voulus.has(chemin)) { await etat.db.doc(chemin).delete(); etat.cache.delete(chemin); }
      }
      if (lireLocal(CLE_ATTENTE)) { ecrireLocal(CLE_ATTENTE, null); signaler(false); }
      return { ok: true };
    });
    etat.file = tache.catch(() => {});
    return tache.catch((e) => {
      const code = e && e.code;
      if (code === "quota_exceeded") throw new Error("Stockage de la page plein : supprime d'anciennes analyses ou photos.");
      if (code === "not_granted" || code === "revoked") throw new Error("Tu n'as pas le droit de modifier cette page.");
      if (code === "invalid_argument") throw new Error("Une fiche est trop volumineuse pour être enregistrée en ligne : " + ((e && e.message) || ""));
      // Réseau coupé ou service momentanément indisponible : brouillon gardé sur l'appareil
      const quand = new Date().toISOString();
      const ok = ecrireLocal(CLE_ATTENTE, { quand, D });
      signaler(true, quand);
      reessayerPlusTard();
      return { ok: false, enAttente: true, garde: ok };
    });
  }
  function oublierAttente() { ecrireLocal(CLE_ATTENTE, null); signaler(false); }

  // --- Photos : stockées dans les fichiers de la page ---
  async function sauverPhoto({ blob }) {
    const assets = await utiliser("assets");
    if (!assets) return { erreur: "L'ajout de photos n'est pas disponible dans cette vue." };
    try { const r = await assets.upload(blob); return { ref: r.id, url: r.url }; }
    catch (e) { return { erreur: "Photo non enregistrée : " + ((e && e.message) || "erreur") }; }
  }
  async function lirePhoto(ref) { return ref ? "/_blob/" + ref : null; }
  async function supprimerPhoto(ref) {
    const assets = await utiliser("assets");
    if (assets && ref) { try { await assets.delete(ref); } catch {} }
    return true;
  }

  // --- Fichiers ---
  async function sauverFichier({ nom, contenu, bom }) {
    const dl = await utiliser("downloads");
    if (!dl) { window.avertir && avertir("Le téléchargement n'est pas disponible dans cette vue."); return null; }
    try { const r = await dl.save({ filename: nom, data: (bom ? "﻿" : "") + contenu }); return r && r.status === "saved" ? nom : (r ? nom : null); }
    catch (e) { return null; }
  }
  function choisirFichier(accept) {
    return new Promise((res) => {
      const i = document.createElement("input"); i.type = "file"; i.accept = accept; i.style.display = "none";
      i.onchange = () => { res(i.files[0] || null); i.remove(); };
      i.addEventListener("cancel", () => { res(null); i.remove(); });
      document.body.appendChild(i); i.click();
    });
  }
  async function ouvrirTexte() {
    const f = await choisirFichier(".json,application/json"); if (!f) return null;
    return { nom: f.name, contenu: await f.text() };
  }
  async function ouvrirFichier({ filtres } = {}) {
    const ext = (filtres || []).flatMap(f => f.extensions || []).map(e => "." + e).join(",");
    const f = await choisirFichier(ext || "*/*"); if (!f) return null;
    if (f.size > 25 * 1024 * 1024) return { erreur: "Fichier trop lourd (plus de 25 Mo)." };
    const buf = new Uint8Array(await f.arrayBuffer());
    let bin = ""; for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
    return { nom: f.name, base64: btoa(bin) };
  }
  async function ouvrirPdf() {
    const f = await choisirFichier(".pdf,application/pdf"); if (!f) return null;
    if (f.size > 18 * 1024 * 1024) return { erreur: "PDF trop lourd (plus de 18 Mo)." };
    const buf = new Uint8Array(await f.arrayBuffer());
    let bin = ""; for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
    return { nom: f.name, base64: btoa(bin) };
  }
  async function pdfDepuisHtml({ nom, html }) {
    const f = await sauverFichier({ nom: nom.replace(/\.pdf$/i, ".html"), contenu: html });
    if (f) setTimeout(() => window.toast && toast("Rapport téléchargé : ouvre-le puis « Imprimer → Enregistrer en PDF ».", 6000), 50);
    return f;
  }

  // --- Assistant IA : Claude ---
  async function pagesPdfEnImages(base64, max) {
    if (!window.pdfjsLib) throw new Error("Lecteur PDF non chargé.");
    const bin = atob(base64); const bytes = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const pdf = await pdfjsLib.getDocument({ data: bytes, isEvalSupported: false }).promise;
    const images = [];
    for (let n = 1; n <= Math.min(pdf.numPages, max); n++) {
      const page = await pdf.getPage(n);
      const vue = page.getViewport({ scale: 1.7 });
      const cv = document.createElement("canvas"); cv.width = vue.width; cv.height = vue.height;
      await page.render({ canvasContext: cv.getContext("2d"), viewport: vue }).promise;
      images.push(await new Promise((r) => cv.toBlob(r, "image/png")));
    }
    return { images, total: pdf.numPages };
  }
  async function ia({ parties, json, systeme }) {
    const sample = await utiliser("sample");
    if (!sample) return { erreur: "L'assistant Claude n'est pas disponible dans cette vue (connexion à claude.ai nécessaire)." };
    let texte = parties.filter((p) => p.text).map((p) => p.text).join("\n\n");
    const pdf = parties.find((p) => p.inline_data);
    const opts = { modelTier: "default" };
    try {
      if (pdf) {
        const lim = await sample.limits().catch(() => null);
        if (!lim || !lim.images) return { erreur: "L'envoi d'images à Claude n'est pas disponible dans cette vue." };
        const { images, total } = await pagesPdfEnImages(pdf.inline_data.data, Math.min(6, lim.images.maxCount || 6));
        opts.images = images;
        texte = `Les images jointes sont les pages ${images.length < total ? `1 à ${images.length} (sur ${total})` : ""} d'un rapport de laboratoire en PDF.\n\n` + texte;
      }
      const entree = (systeme ? `${systeme}\n\n---\n\n` : "") + texte;
      if (json) { const v = await sample.json(entree, opts); return { texte: JSON.stringify(v) }; }
      const r = await sample(entree, { ...opts, cache: false });
      return { texte: r.text };
    } catch (e) {
      const code = e && e.code;
      if (code === "not_granted") return { erreur: "Tu as refusé l'accès à Claude pour cette page. Tu peux le réautoriser dans le menu Autorisations de la page." };
      if (code === "rate_limited") return { erreur: "Trop de demandes d'un coup : réessaie dans un moment." };
      return { erreur: "Claude n'a pas pu répondre : " + ((e && e.message) || "erreur inconnue") };
    }
  }

  function ouvrirLien(url) { const a = document.createElement("a"); a.href = url; a.target = "_blank"; a.rel = "noopener"; document.body.appendChild(a); a.click(); a.remove(); }

  window.aquasol = {
    web: true,
    charger, enregistrer,
    choisirDossier: async () => null, dossierParDefaut: async () => null, ouvrirSauvegardes: async () => null,
    sauverFichier, ouvrirTexte, ouvrirPdf, pdfDepuisHtml,
    notifier: async () => true,
    gemini: ia,
    infos: async () => ({ version: "1.0.0 (page Claude)", chemin: etat.mode === "db" ? "page Claude (en ligne)" : "navigateur", plateforme: "web" }),
    ouvrirLien,
    ouvrirFichier, sauverPhoto, lirePhoto, supprimerPhoto, oublierAttente,
    meteo: async () => ({ erreur: "La pluie des jours précédents se récupère automatiquement dans la version installée. Ici, saisis-la à la main." })
  };
})();
