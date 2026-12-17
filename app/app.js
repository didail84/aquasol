// AquaSol — interface (processus de rendu)
"use strict";

/* ============================================================
   Outils
   ============================================================ */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const clone = (o) => JSON.parse(JSON.stringify(o));
const auj = () => isoDate(new Date());
function isoDate(d) { const x = new Date(d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`; }
function dateLocale(iso) { if (!iso) return "—"; const [a, m, j] = iso.split("-"); return `${j}/${m}/${a}`; }
function versDate(iso) { const [a, m, j] = iso.split("-").map(Number); return new Date(a, m - 1, j); }
function ajoutJours(iso, n) { const d = versDate(iso); d.setDate(d.getDate() + n); return isoDate(d); }
function ajoutMois(iso, n) {
  const d = versDate(iso); const jour = d.getDate();
  d.setDate(1); d.setMonth(d.getMonth() + Math.round(n));
  const dernier = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(jour, dernier)); return isoDate(d);
}
function ecartJours(iso1, iso2) { return Math.round((versDate(iso2) - versDate(iso1)) / 86400000); }
function nombre(v) {
  if (v === null || v === undefined) return null;
  const s = String(v).trim().replace(",", ".").replace(/\s/g, "");
  if (s === "") return null;
  const n = parseFloat(s); return isNaN(n) ? null : n;
}
function fmt(n, dec) {
  if (n === null || n === undefined || isNaN(n)) return "—";
  const d = dec ?? (Math.abs(n) >= 100 ? 0 : Math.abs(n) >= 10 ? 1 : 2);
  return Number(n).toLocaleString("fr-FR", { maximumFractionDigits: d });
}
// Lecture d'une valeur de laboratoire : "12,5", "<5", "< 0,1", "> 1000", "nd"
function lireValeur(brut) {
  if (brut === null || brut === undefined) return null;
  const s = String(brut).trim();
  if (!s) return null;
  if (/^(nd|n\.d\.|non d[ée]tect[ée])$/i.test(s)) return { val: 0, inf: true, brut: s };
  const inf = /^[<≤]/.test(s), sup = /^[>≥]/.test(s);
  const n = nombre(s.replace(/^[<>≤≥]\s*/, ""));
  if (n === null) return null;
  return { val: n, inf, sup, brut: s };
}
function toast(msg, ms = 2600) {
  const t = $("#toast"); t.textContent = msg; t.hidden = false;
  clearTimeout(toast._t); toast._t = setTimeout(() => (t.hidden = true), ms);
}
const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];

/* ============================================================
   Données
   ============================================================ */
let D = null;            // toutes les données
let CHEMIN = "";
let vueCourante = "tableau", paramsVue = {};
let chatIA = {};         // historique de l'assistant par chantier (en mémoire)

function donneesVierges() {
  return {
    version: 1, normesVersion: NORMES_VERSION,
    chantiers: [], campagnes: [],
    profils: clone(PROFILS_DEFAUT),
    typesOuvrage: clone(TYPES_OUVRAGE_DEFAUT),
    reglages: clone(REGLAGES_DEFAUT),
    organismes: clone(ORGANISMES_DEFAUT)
  };
}
let minuterieSauve = null;
function sauver() {
  clearTimeout(minuterieSauve);
  minuterieSauve = setTimeout(async () => {
    try { await window.aquasol.enregistrer(D); } catch (e) { avertir("Enregistrement impossible : " + e.message); }
  }, 300);
}
const profil = (id) => D.profils.find(p => p.id === id);
const typeOuvrage = (id) => D.typesOuvrage.find(t => t.id === id) || D.typesOuvrage.find(t => t.id === "autre") || { id: "autre", nom: "Autre", profils: [], frequences: {} };
const chantier = (id) => D.chantiers.find(c => c.id === id);
const pointDe = (ch, id) => (ch?.points || []).find(p => p.id === id);
const campagnesPoint = (pid) => D.campagnes.filter(c => c.pointId === pid && !c.duplicataDe).sort((a, b) => a.date.localeCompare(b.date));
const campagnesChantier = (cid) => D.campagnes.filter(c => c.chantierId === cid).sort((a, b) => b.date.localeCompare(a.date));
const R = () => D.reglages;
const organisme = (id) => (D.organismes || []).find(o => o.id === id);
const agrement = (id) => AGREMENTS.find(a => a.id === id) || { id, nom: id, court: id, dureeMois: 24 };
const LIB_NIVEAU = { agree: "Laboratoire agréé obligatoire", recommande: "Laboratoire conseillé", libre: "Libre" };
const ST_NIVEAU = { agree: "hors", recommande: "proche", libre: "ok" };
function etatAgrement(a) {
  const def = agrement(a.id);
  if (a.finValidite && a.finValidite < auj()) return { st: "hors", lib: `Expiré le ${dateLocale(a.finValidite)}` };
  if (!a.dateVerif) return { st: "proche", lib: "À vérifier" };
  const limite = ajoutMois(a.dateVerif, def.dureeMois || 24);
  if (limite < auj()) return { st: "proche", lib: `Vérifié le ${dateLocale(a.dateVerif)} — à revérifier` };
  return { st: "ok", lib: `Vérifié le ${dateLocale(a.dateVerif)}` };
}
function controleLabo(cp) {
  const pr = profil(cp.profilId); const ex = pr?.exigence; if (!ex) return null;
  const org = organisme(cp.laboId);
  const noms = (ex.agrements || []).map(id => agrement(id).court).join(" ou ");
  if (!org) {
    if (ex.niveau === "agree") return { st: "attention", msg: `Analyse réglementaire : choisis le laboratoire dans l'annuaire pour vérifier son agrément (exigé : ${noms}).` };
    return { st: "info", msg: ex.niveau === "recommande" ? `Conseillé : un laboratoire ${noms}.` : "Pas d'exigence particulière pour le laboratoire." };
  }
  const possedes = (org.agrements || []).filter(a => (ex.agrements || []).includes(a.id));
  const bon = possedes.find(a => etatAgrement(a).st === "ok");
  if (bon) return { st: "ok", msg: `${org.nom} : ${agrement(bon.id).court}${bon.numero ? " n° " + bon.numero : ""} (${etatAgrement(bon).lib.toLowerCase()}).` };
  if (possedes.length) return { st: "attention", msg: `${org.nom} : ${agrement(possedes[0].id).court} — ${etatAgrement(possedes[0]).lib.toLowerCase()}. Vérifie sur le site officiel que l'agrément couvre ces paramètres.` };
  if (ex.niveau === "agree") return { st: "danger", msg: `${org.nom} n'a pas d'agrément « ${noms} » enregistré dans l'annuaire : les résultats ne seraient pas recevables (${ex.source}).` };
  return { st: "info", msg: `${org.nom} : aucun agrément enregistré. ${ex.niveau === "recommande" ? `Conseillé : ${noms}.` : ""}` };
}
function agrementsARevoir() {
  const utilises = new Set(D.campagnes.filter(c => ecartJours(c.date, auj()) <= 730).map(c => c.laboId).filter(Boolean));
  const l = [];
  for (const o of D.organismes || []) {
    if (o.type === "officiel") continue;
    for (const a of o.agrements || []) { const e = etatAgrement(a); if (e.st !== "ok" && (utilises.has(o.id) || o.favori)) l.push({ org: o, a, e }); }
  }
  return l;
}
function iaPermise(ch) { return R().iaGlobale && (!ch || ch.iaActive !== false); }

/* ============================================================
   Évaluation des résultats
   ============================================================ */
function evaluerParam(p, v) {
  const res = { statut: "vide", rendement: null, info: "" };
  const s = lireValeur(v?.sortie), e = lireValeur(v?.entree);
  if (e && s && e.val > 0 && !e.inf && !["NO3", "NO2", "PH", "TEMP", "COND", "O2", "SATO2", "DEBIT", "TRANSP"].includes(p.code)) {
    res.rendement = Math.max(-999, ((e.val - s.val) / e.val) * 100);
    if (s.inf) res.info = "rendement minimal";
  }
  if (!s) return res;
  const pct = (R().seuilOrangePct || 0) / 100;
  const max = p.max === "" ? null : p.max, min = p.min === "" ? null : p.min;
  let concHors = false, concProche = false, inconnu = false;
  if (max !== null && max !== undefined) {
    if (s.val > max) { if (s.inf) inconnu = true; else concHors = true; }
    else if (max > 0 && s.val >= max * (1 - pct) && !s.inf) concProche = true;
  }
  if (min !== null && min !== undefined) {
    if (s.val < min) concHors = true;
    else if (s.sup && s.val >= min) { /* > x au-dessus du mini : conforme */ }
    else if (min > 0 && s.val <= min * (1 + pct)) concProche = true;
  }
  const aConc = (max !== null && max !== undefined) || (min !== null && min !== undefined);
  const rMin = p.rendementMin ?? null;
  let rendHors = false, rendOk = false;
  if (rMin !== null && res.rendement !== null) { rendHors = res.rendement < rMin; rendOk = !rendHors; }

  if (p.logique === "ou" && rMin !== null) {
    if (!concHors && !inconnu) res.statut = concProche && !rendOk ? "proche" : "ok";
    else if (rendOk) { res.statut = "ok"; res.info = "conforme par le rendement"; }
    else if (res.rendement === null) { res.statut = concHors ? "hors" : "proche"; if (concHors) res.info = "rendement non calculable (entrée manquante)"; }
    else res.statut = "hors";
  } else {
    if (concHors || rendHors) res.statut = "hors";
    else if (inconnu) { res.statut = "proche"; res.info = "limite de quantification supérieure au seuil"; }
    else if (concProche) res.statut = "proche";
    else if (aConc || rMin !== null) res.statut = "ok";
    else res.statut = "info";
  }
  return res;
}
function evaluerCampagne(c) {
  const params = c.parametres || profil(c.profilId)?.parametres || [];
  let nbHors = 0, nbProche = 0, nbOk = 0, nbVal = 0;
  const details = {};
  for (const p of params) {
    const r = evaluerParam(p, c.valeurs?.[p.code]);
    details[p.code] = r;
    if (r.statut !== "vide") nbVal++;
    if (r.statut === "hors") nbHors++; else if (r.statut === "proche") nbProche++; else if (r.statut === "ok") nbOk++;
  }
  const statut = nbHors ? "hors" : nbProche ? "proche" : nbVal ? "ok" : "vide";
  return { statut, nbHors, nbProche, nbOk, nbVal, details };
}
const LIB_ST = { ok: "Conforme", proche: "Proche du seuil", hors: "Hors norme", vide: "Non renseigné", info: "Suivi" };
const pastille = (st, txt) => `<span class="st ${st === "info" ? "vide" : st}">${esc(txt || LIB_ST[st] || st)}</span>`;

/* ============================================================
   Périodicité et échéances
   ============================================================ */
function frequenceMois(ch, pt, pr) {
  if (pt.frequenceMois) return { mois: Number(pt.frequenceMois), origine: "réglée sur le point" };
  const t = typeOuvrage(ch.typeOuvrage);
  if (t.parEH && t.parEH.length && ch.eh && (!pr || pr.recurrence !== "saisonnier")) {
    const palier = [...t.parEH].sort((a, b) => a.ehMax - b.ehMax).find(x => Number(ch.eh) <= x.ehMax);
    if (palier && pr && (pr.id === "collectif_rejet" || (t.profils || []).indexOf(pr.id) === 0))
      return { mois: palier.mois, origine: `${ch.eh} EH (palier ≤ ${palier.ehMax} EH)` };
  }
  if (pr && t.frequences && t.frequences[pr.id]) return { mois: Number(t.frequences[pr.id]), origine: t.nom };
  if (pr && pr.frequenceMois) return { mois: Number(pr.frequenceMois), origine: "norme « " + pr.nom.split(" — ")[0] + " »" };
  return { mois: null, origine: "" };
}
function dansSaison(iso, saison) {
  if (!saison) return true;
  const m = versDate(iso).getMonth() + 1;
  return saison.debut <= saison.fin ? (m >= saison.debut && m <= saison.fin) : (m >= saison.debut || m <= saison.fin);
}
function versProchaineSaison(iso, saison) {
  if (dansSaison(iso, saison)) return iso;
  const d = versDate(iso); let an = d.getFullYear();
  if (d.getMonth() + 1 > saison.debut) an++;
  return isoDate(new Date(an, saison.debut - 1, 1));
}
function etatDate(iso) {
  const n = ecartJours(auj(), iso);
  if (n < 0) return { st: "retard", lib: `En retard de ${-n} j`, n };
  if (n <= (R().alerteJours || 30)) return { st: "afaire", lib: n === 0 ? "Aujourd'hui" : `Dans ${n} j`, n };
  return { st: "prevu", lib: `Dans ${n} j`, n };
}
function echeancePoint(ch, pt) {
  const pr = profil(pt.profilId);
  if (!pr || pt.actif === false || ch.archive) return null;
  const camps = campagnesPoint(pt.id);
  const derniere = camps[camps.length - 1];
  const saison = pt.saison || pr.saison || null;
  const t = typeOuvrage(ch.typeOuvrage);
  const base = { chantierId: ch.id, pointId: pt.id, profilId: pr.id, chantierNom: ch.nom, pointNom: pt.nom, profilNom: pr.nom, derniere: derniere?.date || null, type: "analyse" };

  if (pr.recurrence === "ponctuel") {
    if (!pt.dateEvacuation) return null;
    const date = ajoutJours(pt.dateEvacuation, -(R().delaiEvacuationJours || 15));
    if (derniere && derniere.date >= ajoutJours(pt.dateEvacuation, -90)) return null;
    return { ...base, date, motif: `Avant évacuation des terres prévue le ${dateLocale(pt.dateEvacuation)}`, ...lier(date) };
  }
  const f = frequenceMois(ch, pt, pr);
  let date, motif, conseil = "";
  if (pt.dateForcee && pt.dateForcee.date && (!derniere || derniere.date <= pt.dateForcee.poseLe)) {
    return { ...base, date: pt.dateForcee.date, motif: pt.dateForcee.motif || "Date fixée manuellement", conseil: "", frequence: f, ...lier(pt.dateForcee.date) };
  }
  if (derniere) {
    const ev = evaluerCampagne(derniere);
    if (ev.statut === "hors") {
      date = ajoutJours(derniere.date, R().contreDelaiJours || 21);
      motif = `Contre-analyse : ${ev.nbHors} paramètre(s) hors norme le ${dateLocale(derniere.date)}`;
    } else {
      if (!f.mois) return null;
      date = ajoutMois(derniere.date, f.mois);
      motif = `Suivi tous les ${f.mois} mois (${f.origine})`;
      const n = R().nbConformesEspacement || 3;
      const dern = camps.slice(-n);
      if (dern.length >= n && dern.every(c => evaluerCampagne(c).statut === "ok") && pr.recurrence !== "saisonnier")
        conseil = `${n} campagnes conformes d'affilée : espacement possible si la réglementation le permet.`;
    }
  } else {
    if (ch.miseEnService) {
      date = ajoutMois(ch.miseEnService, t.premierDelaiMois || 0);
      motif = t.premierDelaiMois ? `Analyse de démarrage (${t.premierDelaiMois} mois après la mise en service)` : "Première analyse après la mise en service";
    } else { date = auj(); motif = "Aucune analyse enregistrée"; }
  }
  if (saison && date < auj() && !dansSaison(auj(), saison)) {
    date = versProchaineSaison(auj(), saison); motif = `Saison terminée — prochain prélèvement en début de saison (${MOIS[saison.debut - 1]})`;
  } else if (saison) {
    const d2 = versProchaineSaison(date, saison);
    if (d2 !== date) { motif += ` — reportée au début de saison (${MOIS[saison.debut - 1]})`; date = d2; }
  }
  return { ...base, date, motif, conseil, frequence: f, ...lier(date) };
}
function lier(date) { const e = etatDate(date); return { etat: e.st, etatLib: e.lib, jours: e.n }; }
function echeanceSpanc(ch) {
  const t = typeOuvrage(ch.typeOuvrage);
  if (!t.spanc || ch.archive) return null;
  const ref = ch.dernierControleSpanc || ch.miseEnService;
  if (!ref) return null;
  const ans = Number(ch.spancAns || t.spancAnsDefaut || 10);
  const date = ajoutMois(ref, ans * 12);
  return { chantierId: ch.id, pointId: null, chantierNom: ch.nom, pointNom: "Installation", profilNom: "Contrôle périodique SPANC", type: "controle",
    date, derniere: ch.dernierControleSpanc || null, motif: `Contrôle de bon fonctionnement tous les ${ans} ans (fixé par la commune)`, ...lier(date) };
}
function toutesEcheances() {
  const l = [];
  for (const ch of D.chantiers) {
    for (const pt of ch.points || []) { const e = echeancePoint(ch, pt); if (e) l.push(e); }
    const s = echeanceSpanc(ch); if (s) l.push(s);
  }
  return l.sort((a, b) => a.date.localeCompare(b.date));
}

/* ============================================================
   Navigation
   ============================================================ */
const VUES = {};
function aller(vue, params = {}) {
  vueCourante = vue; paramsVue = params;
  $("#modale-fond").hidden = true; $("#modale").innerHTML = "";
  $$("#menu button").forEach(b => b.classList.toggle("actif", b.dataset.vue === (vue === "chantier" ? "chantiers" : vue === "saisie" ? "campagnes" : vue)));
  const c = $("#contenu"); c.scrollTop = 0;
  (VUES[vue] || VUES.tableau)(c, params);
  majPastilles();
}
window.__allerVers = (v) => {
  if (v === "chantier" && D.chantiers[0]) return aller("chantier", { id: D.chantiers[0].id });
  if (v === "saisie" && D.campagnes[0]) return aller("saisie", { id: D.campagnes.find(c => evaluerCampagne(c).statut === "hors")?.id || D.campagnes[0].id });
  if (v === "point" && D.chantiers[0]) { aller("chantier", { id: D.chantiers[0].id }); return editerPoint(D.chantiers[0], D.chantiers[0].points[0]?.id); }
  if (v === "profil") { aller("normes"); return editerProfil("collectif_rejet"); }
  if (v === "regles") return aller("organismes", { onglet: "regles" });
  if (v === "orgfiche") { aller("organismes"); return editerOrganisme("org_lda13"); }
  if (v === "nouveau") { aller("chantiers"); return editerChantier(); }
  if (v === "graphiques" && D.chantiers[0]) return aller("graphiques", { chantierId: D.chantiers[0].id });
  aller(v);
};
function majPastilles() {
  const e = toutesEcheances();
  const nr = e.filter(x => x.etat === "retard").length, na = e.filter(x => x.etat === "afaire").length;
  const b = $('#menu button[data-vue="tableau"]');
  b.querySelector(".pastille")?.remove();
  if (nr || na) b.insertAdjacentHTML("beforeend", `<span class="pastille ${nr ? "" : "orange"}">${nr || na}</span>`);
}

/* ============================================================
   Modale
   ============================================================ */
function modale(html, onOuvre) {
  $("#modale").innerHTML = html; $("#modale-fond").hidden = false;
  const fermer = () => { $("#modale-fond").hidden = true; $("#modale").innerHTML = ""; };
  $$("[data-fermer]", $("#modale")).forEach(b => b.onclick = fermer);
  if (onOuvre) onOuvre($("#modale"), fermer);
  return fermer;
}
function confirmer(msg, libOk = "Confirmer") {
  return new Promise(res => {
    modale(`<h2>Confirmation</h2><p style="white-space:pre-wrap">${esc(msg)}</p><div class="pied"><button class="btn" id="cf-non">Annuler</button><button class="btn prim" id="cf-oui">${esc(libOk)}</button></div>`,
      (m, fermer) => { $("#cf-non", m).onclick = () => { fermer(); res(false); }; $("#cf-oui", m).onclick = () => { fermer(); res(true); }; $("#cf-oui", m).focus(); });
  });
}
function avertir(msg) {
  if (!$("#modale-fond").hidden) { toast(msg, 5000); return; }
  modale(`<h2>AquaSol</h2><p style="white-space:pre-wrap">${esc(msg)}</p><div class="pied"><button class="btn prim" data-fermer>OK</button></div>`);
}
function demanderDate(titre, valeur) {
  return new Promise(res => {
    modale(`<h2>${esc(titre)}</h2><label class="champ">Date<input type="date" id="dd-v" value="${esc(valeur)}"></label><div class="pied"><button class="btn" id="dd-non">Annuler</button><button class="btn prim" id="dd-oui">Valider</button></div>`,
      (m, fermer) => { $("#dd-non", m).onclick = () => { fermer(); res(null); }; $("#dd-oui", m).onclick = () => { const v = $("#dd-v", m).value; fermer(); res(v || null); }; });
  });
}
const WEB = !!(window.aquasol && window.aquasol.web);
const IA = WEB ? "Claude" : "Gemini";

/* ============================================================
   Vue : Échéances (tableau de bord)
   ============================================================ */
VUES.tableau = (c, params) => {
  const ech = toutesEcheances();
  const filtre = params.filtre || "urgent";
  const nb = { retard: ech.filter(e => e.etat === "retard").length, afaire: ech.filter(e => e.etat === "afaire").length, prevu: ech.filter(e => e.etat === "prevu").length };
  const horsRecents = D.campagnes.filter(cp => evaluerCampagne(cp).statut === "hors" && ecartJours(cp.date, auj()) <= 365)
    .sort((a, b) => b.date.localeCompare(a.date));
  const liste = ech.filter(e => filtre === "tout" ? true : filtre === "urgent" ? e.etat !== "prevu" : e.etat === filtre);

  c.innerHTML = `
  <div class="entete">
    <div><h1>Échéances des analyses</h1><p class="sous">Calculées d'après le dernier prélèvement de chaque point et le type d'ouvrage.</p></div>
    <div class="actions">
      <button class="btn" id="b-ics">📅 Exporter vers le calendrier</button>
      <button class="btn ia" id="b-resume" ${iaPermise() ? "" : "disabled"}>✨ Résumé de la semaine</button>
    </div>
  </div>
  ${D.chantiers.length === 0 ? `<div class="carte vide-msg"><h2>Bienvenue dans AquaSol</h2>
     <p>Commence par créer un chantier, ou charge des exemples pour découvrir le logiciel.</p>
     <div class="actions" style="justify-content:center"><button class="btn prim" id="b-premier">＋ Créer un chantier</button><button class="btn" id="b-exemple">Charger des exemples</button></div></div>` : ""}
  <div class="grille g4" style="margin-bottom:16px">
    <div class="kpi rouge ${filtre === "retard" ? "sel" : ""}" data-f="retard"><b>${nb.retard}</b><span>En retard</span></div>
    <div class="kpi orange ${filtre === "afaire" ? "sel" : ""}" data-f="afaire"><b>${nb.afaire}</b><span>À faire sous ${R().alerteJours} jours</span></div>
    <div class="kpi bleu ${filtre === "prevu" ? "sel" : ""}" data-f="prevu"><b>${nb.prevu}</b><span>Prévues plus tard</span></div>
    <div class="kpi ${filtre === "tout" ? "sel" : ""}" data-f="tout"><b>${ech.length}</b><span>Toutes les échéances</span></div>
  </div>
  <div id="resume-ia"></div>
  <div class="carte">
    <h2>${{ urgent: "À traiter (en retard et à venir)", retard: "En retard", afaire: `À faire sous ${R().alerteJours} jours`, prevu: "Prévues plus tard", tout: "Toutes les échéances" }[filtre]}</h2>
    ${liste.length ? `<div class="tab-scroll"><table>
      <thead><tr><th>État</th><th>Date prévue</th><th>Chantier</th><th>Point</th><th>Analyse</th><th>Dernière</th><th>Motif</th><th></th></tr></thead>
      <tbody>${liste.map((e, i) => `<tr>
        <td>${pastille(e.etat, e.etatLib)}</td>
        <td><b>${dateLocale(e.date)}</b></td>
        <td><a href="#" data-ch="${e.chantierId}">${esc(e.chantierNom)}</a>${typeOuvrage(chantier(e.chantierId)?.typeOuvrage).estPhyto ? ' <span class="tag phyto">phyto</span>' : ""}</td>
        <td>${esc(e.pointNom)}</td>
        <td>${esc(e.profilNom.split(" — ")[0])}${e.type === "controle" ? "" : `<div class="note">${esc(e.profilNom.split(" — ").slice(1).join(" — "))}</div>`}</td>
        <td>${dateLocale(e.derniere)}</td>
        <td>${esc(e.motif)}${e.conseil ? `<div class="note">💡 ${esc(e.conseil)}</div>` : ""}</td>
        <td>${e.type === "controle" ? `<button class="btn petit" data-spanc="${e.chantierId}">Contrôle fait</button>` : `<button class="btn petit prim" data-saisir="${i}">Saisir</button>`}</td>
      </tr>`).join("")}</tbody></table></div>` : `<div class="vide-msg">Rien à signaler dans cette catégorie. 👍</div>`}
  </div>
  ${(() => { const l = agrementsARevoir(); return l.length ? `<div class="carte"><h2>Agréments de laboratoire à vérifier</h2><table><tbody>${l.map(x => `<tr class="clic" data-org="${x.org.id}"><td><b>${esc(x.org.nom)}</b></td><td>${esc(agrement(x.a.id).court)}</td><td>${pastille(x.e.st, x.e.lib)}</td></tr>`).join("")}</tbody></table><p class="note">L'agrément « eau » est délivré pour 2 ans au plus : vérifie-le sur le site officiel avant chaque campagne réglementaire.</p></div>` : ""; })()}
  ${horsRecents.length ? `<div class="carte"><h2>Résultats hors norme des 12 derniers mois</h2><table>
    <thead><tr><th>Date</th><th>Chantier</th><th>Point</th><th>Paramètres hors norme</th><th></th></tr></thead><tbody>
    ${horsRecents.slice(0, 12).map(cp => { const ch = chantier(cp.chantierId); const ev = evaluerCampagne(cp);
      const hp = (cp.parametres || []).filter(p => ev.details[p.code]?.statut === "hors").map(p => `${p.nom} : ${cp.valeurs[p.code]?.sortie} ${p.unite}`);
      return `<tr class="clic" data-camp="${cp.id}"><td>${dateLocale(cp.date)}</td><td>${esc(ch?.nom)}</td><td>${esc(pointDe(ch, cp.pointId)?.nom)}</td><td>${esc(hp.join(" · "))}</td><td>${pastille("hors")}</td></tr>`; }).join("")}
    </tbody></table></div>` : ""}`;

  $$(".kpi", c).forEach(k => k.onclick = () => aller("tableau", { filtre: k.dataset.f === filtre ? "urgent" : k.dataset.f }));
  $$("[data-ch]", c).forEach(a => a.onclick = (ev) => { ev.preventDefault(); aller("chantier", { id: a.dataset.ch }); });
  $$("[data-saisir]", c).forEach(b => b.onclick = () => { const e = liste[b.dataset.saisir]; aller("saisie", { chantierId: e.chantierId, pointId: e.pointId }); });
  $$("[data-spanc]", c).forEach(b => b.onclick = async () => {
    const ch = chantier(b.dataset.spanc);
    const iso = await demanderDate("Date du contrôle SPANC", auj()); if (!iso) return;
    ch.dernierControleSpanc = iso; sauver(); aller("tableau", params);
  });
  $$("[data-camp]", c).forEach(r => r.onclick = () => aller("saisie", { id: r.dataset.camp }));
  $$("[data-org]", c).forEach(r => r.onclick = () => editerOrganisme(r.dataset.org));
  $("#b-ics", c).onclick = exporterIcs;
  $("#b-resume", c).onclick = resumeHebdoIA;
  $("#b-premier", c) && ($("#b-premier", c).onclick = () => editerChantier());
  $("#b-exemple", c) && ($("#b-exemple", c).onclick = chargerExemples);
};
function lireDateFr(s) {
  const m = String(s).trim().match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})$/);
  if (!m) { if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s; avertir("Date non reconnue."); return null; }
  const an = m[3].length === 2 ? "20" + m[3] : m[3];
  return `${an}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
}

/* ============================================================
   Vue : Chantiers
   ============================================================ */
VUES.chantiers = (c, params) => {
  const q = (params.q || "").toLowerCase();
  const archives = !!params.archives;
  const ech = toutesEcheances();
  const liste = D.chantiers.filter(ch => !!ch.archive === archives)
    .filter(ch => !q || [ch.nom, ch.client, ch.commune, typeOuvrage(ch.typeOuvrage).nom].join(" ").toLowerCase().includes(q))
    .sort((a, b) => a.nom.localeCompare(b.nom));
  const pire = (id) => { const e = ech.filter(x => x.chantierId === id); return e.find(x => x.etat === "retard") || e.find(x => x.etat === "afaire") || e[0]; };
  c.innerHTML = `
  <div class="entete"><div><h1>Chantiers</h1><p class="sous">${D.chantiers.filter(x => !x.archive).length} chantier(s) suivi(s)</p></div>
    <div class="actions"><input class="inp" id="q" placeholder="Rechercher…" value="${esc(params.q || "")}" style="width:220px">
      <label class="case"><input type="checkbox" id="arch" ${archives ? "checked" : ""}> Archivés</label>
      <button class="btn prim" id="b-nouveau">＋ Nouveau chantier</button></div></div>
  <div class="carte">${liste.length ? `<table><thead><tr><th>Chantier</th><th>Client</th><th>Commune</th><th>Type d'ouvrage</th><th class="num">Points</th><th>Dernière analyse</th><th>Dernier résultat</th><th>Prochaine échéance</th></tr></thead><tbody>
    ${liste.map(ch => { const cs = campagnesChantier(ch.id); const d = cs[0]; const e = pire(ch.id);
      return `<tr class="clic" data-id="${ch.id}"><td><b>${esc(ch.nom)}</b></td><td>${esc(ch.client)}</td><td>${esc(ch.commune)}</td>
      <td>${esc(typeOuvrage(ch.typeOuvrage).nom)}</td><td class="num">${(ch.points || []).length}</td>
      <td>${d ? dateLocale(d.date) : "—"}</td><td>${d ? pastille(evaluerCampagne(d).statut) : "—"}</td>
      <td>${e ? `${pastille(e.etat, dateLocale(e.date))}` : "—"}</td></tr>`; }).join("")}
    </tbody></table>` : `<div class="vide-msg">Aucun chantier${q ? " ne correspond à la recherche" : ""}.</div>`}</div>`;
  const qi = $("#q", c); qi.oninput = () => { clearTimeout(qi._t); qi._t = setTimeout(() => { aller("chantiers", { ...params, q: qi.value }); $("#q").focus(); $("#q").setSelectionRange(qi.value.length, qi.value.length); }, 250); };
  $("#arch", c).onchange = (e) => aller("chantiers", { ...params, archives: e.target.checked });
  $("#b-nouveau", c).onclick = () => editerChantier();
  $$("tr[data-id]", c).forEach(r => r.onclick = () => aller("chantier", { id: r.dataset.id }));
};

function optionsTypes(sel) { return D.typesOuvrage.map(t => `<option value="${t.id}" ${t.id === sel ? "selected" : ""}>${esc(t.nom)}</option>`).join(""); }
function optionsProfils(sel, filtreIds) {
  const groupes = { eau: "Eau", sol: "Sol" };
  return Object.entries(groupes).map(([cat, lib]) => `<optgroup label="${lib}">${D.profils.filter(p => p.categorie === cat)
    .map(p => `<option value="${p.id}" ${p.id === sel ? "selected" : ""}>${filtreIds && filtreIds.includes(p.id) ? "★ " : ""}${esc(p.nom)}</option>`).join("")}</optgroup>`).join("");
}

function editerChantier(id) {
  const ex = id ? chantier(id) : null;
  const ch = ex ? clone(ex) : { id: uid(), nom: "", client: "", commune: "", adresse: "", lat: "", lon: "", typeOuvrage: "phyto_anc", eh: "", miseEnService: "", dernierControleSpanc: "", spancAns: "", iaActive: true, notes: "", points: [], creeLe: auj() };
  modale(`<h2>${ex ? "Modifier le chantier" : "Nouveau chantier"}</h2>
    <div class="grille g2">
      <label class="champ">Nom du chantier *<input id="f-nom" value="${esc(ch.nom)}"></label>
      <label class="champ">Client / maître d'ouvrage<input id="f-client" value="${esc(ch.client)}"></label>
      <label class="champ">Commune<input id="f-commune" value="${esc(ch.commune)}"></label>
      <label class="champ">Adresse / lieu-dit<input id="f-adresse" value="${esc(ch.adresse)}"></label>
      <label class="champ">Latitude (GPS)<input id="f-lat" value="${esc(ch.lat)}" placeholder="43,5297"></label>
      <label class="champ">Longitude (GPS)<input id="f-lon" value="${esc(ch.lon)}" placeholder="5,4474"></label>
      <label class="champ">Type d'ouvrage<select id="f-type">${optionsTypes(ch.typeOuvrage)}</select></label>
      <label class="champ">Capacité (équivalents-habitants)<input id="f-eh" type="number" min="0" value="${esc(ch.eh)}"></label>
      <label class="champ">Date de mise en service<input id="f-mes" type="date" value="${esc(ch.miseEnService)}"></label>
      <label class="champ" id="z-spanc">Dernier contrôle SPANC<input id="f-spanc" type="date" value="${esc(ch.dernierControleSpanc)}"></label>
      <label class="champ" id="z-spanc2">Périodicité SPANC de la commune (années)<input id="f-spancans" type="number" min="1" max="10" value="${esc(ch.spancAns)}" placeholder="10"></label>
    </div>
    <p class="note" id="f-note"></p>
    <div class="grille g3" style="margin-top:10px">
      <label class="champ">Filière / fabricant<input id="f-filiere" value="${esc(ch.filiere || "")}" list="l-filieres" placeholder="ex. Aquatiris, InphytO"></label>
      <label class="champ">Année de réalisation<input id="f-annee" type="number" min="1980" max="2100" value="${esc(ch.anneeRealisation || (ch.miseEnService || "").slice(0, 4))}"></label>
      <label class="case" style="align-self:end"><input type="checkbox" id="f-ecl" ${ch.espaceClient ? "checked" : ""}> Espace client mis à jour automatiquement</label>
      <label class="champ">Contact sur place<input id="f-cnom" value="${esc(ch.contactNom || "")}"></label>
      <label class="champ">Téléphone<input id="f-ctel" value="${esc(ch.contactTel || "")}"></label>
      <label class="champ">E-mail<input id="f-cmail" type="email" value="${esc(ch.contactEmail || "")}"></label>
    </div><datalist id="l-filieres">${[...new Set(["Aquatiris", "InphytO", "Filtre planté vertical", "Filtre planté vertical + horizontal", ...D.chantiers.map(x => x.filiere).filter(Boolean)])].map(f => `<option value="${esc(f)}">`).join("")}</datalist>
    <label class="champ">Notes<textarea id="f-notes">${esc(ch.notes)}</textarea></label>
    <label class="case" style="margin-top:10px"><input type="checkbox" id="f-ia" ${ch.iaActive !== false ? "checked" : ""}> Autoriser l'assistant IA ${IA} pour ce chantier (les données sont envoyées à ${WEB ? "Anthropic" : "Google"})</label>
    ${!ex ? `<label class="case" style="margin-top:6px"><input type="checkbox" id="f-points" checked> Créer automatiquement les points de prélèvement conseillés pour ce type d'ouvrage</label>` : ""}
    <div class="pied">${ex ? `<button class="btn" id="f-archive">${ex.archive ? "Désarchiver" : "Archiver"}</button><button class="btn danger" id="f-suppr">Supprimer</button>` : ""}<span style="flex:1"></span><button class="btn" data-fermer>Annuler</button><button class="btn prim" id="f-ok">Enregistrer</button></div>`,
  (m, fermer) => {
    const majType = () => { const t = typeOuvrage($("#f-type", m).value); $("#f-note", m).textContent = t.note || ""; $("#z-spanc", m).style.display = $("#z-spanc2", m).style.display = t.spanc ? "" : "none"; };
    $("#f-type", m).onchange = majType; majType();
    $("#f-ok", m).onclick = () => {
      const v = (s) => $(s, m).value.trim();
      if (!v("#f-nom")) return avertir("Donne un nom au chantier.");
      Object.assign(ch, { nom: v("#f-nom"), client: v("#f-client"), commune: v("#f-commune"), adresse: v("#f-adresse"), lat: v("#f-lat"), lon: v("#f-lon"),
        typeOuvrage: v("#f-type"), eh: v("#f-eh"), miseEnService: v("#f-mes"), dernierControleSpanc: v("#f-spanc"), spancAns: v("#f-spancans"), notes: $("#f-notes", m).value, iaActive: $("#f-ia", m).checked,
        filiere: v("#f-filiere"), anneeRealisation: v("#f-annee"), espaceClient: $("#f-ecl", m).checked, contactNom: v("#f-cnom"), contactTel: v("#f-ctel"), contactEmail: v("#f-cmail") });
      if (ex) Object.assign(ex, ch);
      else {
        if ($("#f-points", m)?.checked) ch.points = pointsConseilles(ch.typeOuvrage);
        D.chantiers.push(ch);
      }
      sauver(); fermer(); aller("chantier", { id: ch.id });
    };
    if (ex) {
      $("#f-suppr", m).onclick = async () => {
        const n = D.campagnes.filter(x => x.chantierId === ex.id).length;
        if (!(await confirmer(`Supprimer « ${ex.nom} » et ses ${n} analyse(s) ? Cette action est définitive.`))) return;
        D.chantiers = D.chantiers.filter(x => x.id !== ex.id); D.campagnes = D.campagnes.filter(x => x.chantierId !== ex.id);
        sauver(); fermer(); aller("chantiers");
      };
      $("#f-archive", m).onclick = () => { ex.archive = !ex.archive; sauver(); fermer(); aller("chantier", { id: ex.id }); };
    }
  });
}
function pointsConseilles(typeId) {
  const t = typeOuvrage(typeId);
  const noms = { anc_rejet: "Sortie de filière (rejet)", collectif_rejet: "Entrée / sortie station", eau_potable: "Robinet / puits", baignade: "Zone de baignade", bon_etat: "Bassin", sol_agro: "Sol du filtre / plantations", sol_etm: "Sol en place", terres_isdi: "Terres excavées" };
  return (t.profils || []).slice(0, 1).map(pid => ({ id: uid(), nom: noms[pid] || "Point 1", profilId: pid, frequenceMois: "", actif: true, creeLe: auj() }));
}

/* ----- Détail d'un chantier ----- */
VUES.chantier = (c, { id }) => {
  const ch = chantier(id); if (!ch) return aller("chantiers");
  const t = typeOuvrage(ch.typeOuvrage);
  const cs = campagnesChantier(ch.id);
  const sp = echeanceSpanc(ch);
  c.innerHTML = `
  <div class="entete"><div><a href="#" id="retour" class="note">← Chantiers</a><h1>${esc(ch.nom)} ${ch.archive ? '<span class="tag">archivé</span>' : ""}</h1>
    <p class="sous">${esc([ch.client, ch.commune].filter(Boolean).join(" · "))} — ${esc(t.nom)}${ch.eh ? ` — ${esc(ch.eh)} EH` : ""}</p></div>
    <div class="actions">
      <button class="btn" id="b-modif">✏️ Modifier</button>
      <button class="btn" id="b-pdf">📄 Rapport PDF</button>
      <button class="btn" id="b-csv">📊 Export Excel</button>
      <button class="btn ia" id="b-ia" ${iaPermise(ch) ? "" : "disabled title=\"IA désactivée pour ce chantier\""}>✨ Demander à l'IA</button>
      <button class="btn prim" id="b-analyse">＋ Nouvelle analyse</button>
    </div></div>
  <div class="grille g3">
    <div class="carte"><h3 style="margin-top:0">Informations</h3>
      <div>Mise en service : <b>${dateLocale(ch.miseEnService)}</b></div>
      ${ch.adresse ? `<div>Adresse : ${esc(ch.adresse)}</div>` : ""}
      ${ch.lat && ch.lon ? `<div>GPS : ${esc(ch.lat)}, ${esc(ch.lon)} <a href="#" id="carte">voir la carte</a></div>` : ""}
      ${t.spanc ? `<div>Dernier contrôle SPANC : <b>${dateLocale(ch.dernierControleSpanc)}</b>${sp ? ` — prochain ${pastille(sp.etat, dateLocale(sp.date))}` : ""}</div>` : ""}
      <div>Assistant IA : ${iaPermise(ch) ? "activé" : "désactivé"}</div>
      ${ch.notes ? `<p class="note" style="white-space:pre-wrap">${esc(ch.notes)}</p>` : ""}</div>
    <div class="carte" style="grid-column: span 2"><h3 style="margin-top:0">Règle de périodicité de ce type d'ouvrage</h3><p class="note" style="margin:0">${esc(t.note || "")}</p>
      <div class="encart">Les échéances partent de la date du dernier prélèvement de chaque point. Un résultat hors norme déclenche une contre-analyse sous ${R().contreDelaiJours} jours.</div></div>
  </div>
  <div class="carte"><div class="entete" style="margin-bottom:6px"><h2>Points de prélèvement</h2><button class="btn" id="b-point">＋ Ajouter un point</button></div>
  ${(ch.points || []).length ? `<table><thead><tr><th>Point</th><th>Analyse (norme)</th><th>Fréquence</th><th>Dernière analyse</th><th>Résultat</th><th>Prochaine échéance</th><th></th></tr></thead><tbody>
    ${ch.points.map(pt => { const pr = profil(pt.profilId); const cp = campagnesPoint(pt.id); const d = cp[cp.length - 1]; const e = echeancePoint(ch, pt); const f = pr ? frequenceMois(ch, pt, pr) : {};
      return `<tr><td><b>${esc(pt.nom)}</b>${pt.actif === false ? ' <span class="tag">inactif</span>' : ""}</td>
      <td>${pr ? `<span class="tag ${pr.categorie}">${pr.categorie}</span> ${esc(pr.nom)}` : '<span class="st hors">norme introuvable</span>'}</td>
      <td>${pr?.recurrence === "ponctuel" ? "ponctuelle" + (pt.dateEvacuation ? ` (évacuation ${dateLocale(pt.dateEvacuation)})` : "") : f.mois ? `${f.mois} mois<div class="note">${esc(f.origine)}</div>` : "—"}${pr?.recurrence === "saisonnier" ? '<div class="note">en saison</div>' : ""}</td>
      <td>${d ? dateLocale(d.date) : "—"}</td><td>${d ? pastille(evaluerCampagne(d).statut) : "—"}</td>
      <td>${e ? `${pastille(e.etat, dateLocale(e.date))}<div class="note">${esc(e.motif)}</div>` : "—"}</td>
      <td style="white-space:nowrap"><button class="btn petit prim" data-saisir="${pt.id}">Saisir</button> <button class="btn petit" data-pt="${pt.id}">✏️</button> <button class="btn petit" data-gr="${pt.id}">📈</button></td></tr>`; }).join("")}
  </tbody></table>` : `<div class="vide-msg">Aucun point de prélèvement. Ajoute au moins un point pour suivre les analyses.</div>`}</div>
  <div class="carte"><h2>Historique des analyses (${cs.length})</h2>
  ${cs.length ? `<table><thead><tr><th>Date</th><th>Point</th><th>Analyse</th><th>Laboratoire</th><th>N° rapport</th><th class="num">Hors norme</th><th class="num">Proches</th><th>Résultat</th><th>IA</th></tr></thead><tbody>
  ${cs.map(cp => { const ev = evaluerCampagne(cp); return `<tr class="clic l-${ev.statut}" data-camp="${cp.id}"><td>${dateLocale(cp.date)}</td><td>${esc(pointDe(ch, cp.pointId)?.nom || "?")}</td>
    <td>${esc((profil(cp.profilId)?.nom || "").split(" — ")[0])}</td><td>${esc(cp.labo)}</td><td>${esc(cp.rapport)}</td><td class="num">${ev.nbHors || ""}</td><td class="num">${ev.nbProche || ""}</td><td>${pastille(ev.statut)}</td><td>${cp.interpretationIA ? "✨" : ""}</td></tr>`; }).join("")}
  </tbody></table>` : `<div class="vide-msg">Aucune analyse enregistrée.</div>`}</div>`;

  $("#retour", c).onclick = (e) => { e.preventDefault(); aller("chantiers"); };
  $("#b-modif", c).onclick = () => editerChantier(ch.id);
  $("#b-point", c).onclick = () => editerPoint(ch);
  $("#b-analyse", c).onclick = () => aller("saisie", { chantierId: ch.id });
  $("#b-pdf", c).onclick = () => rapportPdf(ch);
  $("#b-csv", c).onclick = () => exporterCsv(ch);
  $("#b-ia", c).onclick = () => aller("ia", { chantierId: ch.id });
  $("#carte", c) && ($("#carte", c).onclick = (e) => { e.preventDefault(); window.aquasol.ouvrirLien(`https://www.openstreetmap.org/?mlat=${nombre(ch.lat)}&mlon=${nombre(ch.lon)}#map=17/${nombre(ch.lat)}/${nombre(ch.lon)}`); });
  $$("[data-saisir]", c).forEach(b => b.onclick = () => aller("saisie", { chantierId: ch.id, pointId: b.dataset.saisir }));
  $$("[data-pt]", c).forEach(b => b.onclick = () => editerPoint(ch, b.dataset.pt));
  $$("[data-gr]", c).forEach(b => b.onclick = () => aller("graphiques", { chantierId: ch.id, pointId: b.dataset.gr }));
  $$("[data-camp]", c).forEach(r => r.onclick = () => aller("saisie", { id: r.dataset.camp }));
};

function editerPoint(ch, pid) {
  const ex = pid ? pointDe(ch, pid) : null;
  const t = typeOuvrage(ch.typeOuvrage);
  const pt = ex ? clone(ex) : { id: uid(), nom: "", profilId: (t.profils || [])[0] || "anc_rejet", frequenceMois: "", actif: true, dateEvacuation: "", saison: null, creeLe: auj() };
  modale(`<h2>${ex ? "Modifier le point" : "Nouveau point de prélèvement"}</h2>
   <div class="grille g2">
    <label class="champ">Nom du point *<input id="p-nom" value="${esc(pt.nom)}" placeholder="ex. Sortie filtre vertical"></label>
    <label class="champ">Type d'analyse / norme<select id="p-profil">${optionsProfils(pt.profilId, t.profils)}</select></label>
    <label class="champ">Fréquence personnalisée (mois)<input id="p-freq" type="number" min="1" value="${esc(pt.frequenceMois)}" placeholder="vide = règle automatique"></label>
    <label class="champ" id="z-evac">Date d'évacuation prévue des terres<input id="p-evac" type="date" value="${esc(pt.dateEvacuation)}"></label>
    <label class="champ">Saison de prélèvement (mois début → fin)<div class="ligne-flex"><select id="p-sd"><option value="">Toute l'année / selon la norme</option>${MOIS.map((m, i) => `<option value="${i + 1}" ${pt.saison?.debut === i + 1 ? "selected" : ""}>${m}</option>`).join("")}</select>
      <select id="p-sf"><option value=""></option>${MOIS.map((m, i) => `<option value="${i + 1}" ${pt.saison?.fin === i + 1 ? "selected" : ""}>${m}</option>`).join("")}</select></div></label>
    <label class="case" style="align-self:end"><input type="checkbox" id="p-actif" ${pt.actif !== false ? "checked" : ""}> Point actif (génère des alertes)</label>
   </div>
   <p class="note">★ = analyses conseillées pour « ${esc(t.nom)} ». <span id="p-info"></span></p>
   <div class="pied">${ex ? '<button class="btn danger" id="p-suppr">Supprimer</button>' : ""}<span style="flex:1"></span><button class="btn" data-fermer>Annuler</button><button class="btn prim" id="p-ok">Enregistrer</button></div>`,
  (m, fermer) => {
    const maj = () => { const pr = profil($("#p-profil", m).value); $("#z-evac", m).style.display = pr?.recurrence === "ponctuel" ? "" : "none";
      const f = frequenceMois(ch, { ...pt, frequenceMois: $("#p-freq", m).value }, pr);
      $("#p-info", m).textContent = pr?.recurrence === "ponctuel" ? "Analyse ponctuelle : l'alerte se cale sur la date d'évacuation." : f.mois ? `Fréquence appliquée : ${f.mois} mois (${f.origine}).` : ""; };
    $("#p-profil", m).onchange = maj; $("#p-freq", m).oninput = maj; maj();
    $("#p-ok", m).onclick = () => {
      if (!$("#p-nom", m).value.trim()) return avertir("Donne un nom au point.");
      const sd = Number($("#p-sd", m).value), sf = Number($("#p-sf", m).value);
      Object.assign(pt, { nom: $("#p-nom", m).value.trim(), profilId: $("#p-profil", m).value, frequenceMois: $("#p-freq", m).value, dateEvacuation: $("#p-evac", m).value, actif: $("#p-actif", m).checked, saison: sd && sf ? { debut: sd, fin: sf } : null });
      if (ex) Object.assign(ex, pt); else (ch.points = ch.points || []).push(pt);
      sauver(); fermer(); aller("chantier", { id: ch.id });
    };
    ex && ($("#p-suppr", m).onclick = async () => {
      const n = D.campagnes.filter(x => x.pointId === ex.id).length;
      if (!(await confirmer(`Supprimer le point « ${ex.nom} »${n ? ` et ses ${n} analyse(s)` : ""} ?`))) return;
      ch.points = ch.points.filter(x => x.id !== ex.id); D.campagnes = D.campagnes.filter(x => x.pointId !== ex.id);
      sauver(); fermer(); aller("chantier", { id: ch.id });
    });
  });
}

/* ============================================================
   Vue : liste des analyses
   ============================================================ */
VUES.campagnes = (c, params) => {
  const fch = params.chantierId || "", fst = params.statut || "";
  const liste = D.campagnes.filter(cp => (!fch || cp.chantierId === fch) && (!fst || evaluerCampagne(cp).statut === fst)).sort((a, b) => b.date.localeCompare(a.date));
  c.innerHTML = `<div class="entete"><div><h1>Analyses</h1><p class="sous">${D.campagnes.length} campagne(s) enregistrée(s)</p></div>
   <div class="actions"><select class="inp" id="fch" style="width:240px"><option value="">Tous les chantiers</option>${D.chantiers.map(ch => `<option value="${ch.id}" ${ch.id === fch ? "selected" : ""}>${esc(ch.nom)}</option>`).join("")}</select>
   <select class="inp" id="fst" style="width:170px"><option value="">Tous les résultats</option>${["hors", "proche", "ok"].map(s => `<option value="${s}" ${s === fst ? "selected" : ""}>${LIB_ST[s]}</option>`).join("")}</select>
   <button class="btn prim" id="b-nv">＋ Saisir une analyse</button></div></div>
   <div class="carte">${liste.length ? `<div class="tab-scroll" style="max-height:72vh"><table><thead><tr><th>Date</th><th>Chantier</th><th>Point</th><th>Analyse</th><th>Laboratoire</th><th>N° rapport</th><th class="num">Valeurs</th><th>Étape</th><th>Résultat</th></tr></thead><tbody>
   ${liste.map(cp => { const ch = chantier(cp.chantierId); const ev = evaluerCampagne(cp); return `<tr class="clic l-${ev.statut}" data-id="${cp.id}"><td>${dateLocale(cp.date)}</td><td>${esc(ch?.nom)}</td><td>${esc(pointDe(ch, cp.pointId)?.nom)}</td>
     <td>${esc((profil(cp.profilId)?.nom || "").split(" — ")[0])}</td><td>${esc(cp.labo)}</td><td>${esc(cp.rapport)}</td><td class="num">${ev.nbVal}</td><td>${etapeBadge(cp)}</td><td>${pastille(ev.statut)}${ev.nbHors ? ` <span class="note">${ev.nbHors} hors</span>` : ""}</td></tr>`; }).join("")}
   </tbody></table></div>` : `<div class="vide-msg">Aucune analyse.</div>`}</div>`;
  $("#fch", c).onchange = (e) => aller("campagnes", { ...params, chantierId: e.target.value });
  $("#fst", c).onchange = (e) => aller("campagnes", { ...params, statut: e.target.value });
  $("#b-nv", c).onclick = () => aller("saisie", { chantierId: fch });
  $$("tr[data-id]", c).forEach(r => r.onclick = () => aller("saisie", { id: r.dataset.id }));
};

/* ============================================================
   Vue : saisie / modification d'une analyse
   ============================================================ */
VUES.saisie = (c, params) => {
  if (!D.chantiers.length) { c.innerHTML = `<div class="carte vide-msg">Crée d'abord un chantier.</div>`; return; }
  const ex = params.id ? D.campagnes.find(x => x.id === params.id) : null;
  let cp;
  if (ex) cp = clone(ex);
  else {
    const ch0 = chantier(params.chantierId) || D.chantiers.filter(x => !x.archive)[0] || D.chantiers[0];
    const pt0 = pointDe(ch0, params.pointId) || (ch0.points || [])[0];
    cp = { id: uid(), chantierId: ch0.id, pointId: pt0?.id || "", profilId: pt0?.profilId || "", date: auj(), labo: "", preleveur: "", rapport: "", commentaire: "", valeurs: {}, parametres: clone(profil(pt0?.profilId)?.parametres || []) };
  }
  const brouillon = cp;

  function rendre() {
    const ch = chantier(brouillon.chantierId);
    const pt = pointDe(ch, brouillon.pointId);
    const pr = profil(brouillon.profilId);
    const rend = pr?.rendement;
    const ev = evaluerCampagne(brouillon);
    c.innerHTML = `
    <div class="entete"><div><a href="#" id="retour" class="note">← ${ex ? "Retour" : "Annuler"}</a><h1>${ex ? "Analyse du " + dateLocale(ex.date) : "Nouvelle analyse"}</h1>
      <p class="sous">${esc(ch?.nom || "")}${pt ? " — " + esc(pt.nom) : ""}</p></div>
      <div class="actions">
        <button class="btn ia" id="b-pdf" ${iaPermise(ch) ? "" : "disabled"}>✨ Importer un PDF de labo</button>
        <button class="btn ia" id="b-interp" ${iaPermise(ch) ? "" : "disabled"}>✨ Interpréter</button>
        ${ex ? '<button class="btn danger" id="b-suppr">Supprimer</button>' : ""}
        <button class="btn prim" id="b-ok">💾 Enregistrer</button></div></div>
    <div class="carte"><div class="grille g4">
      <label class="champ">Chantier<select id="s-ch" ${ex ? "disabled" : ""}>${D.chantiers.filter(x => !x.archive || x.id === brouillon.chantierId).map(x => `<option value="${x.id}" ${x.id === brouillon.chantierId ? "selected" : ""}>${esc(x.nom)}</option>`).join("")}</select></label>
      <label class="champ">Point de prélèvement<select id="s-pt">${(ch?.points || []).map(x => `<option value="${x.id}" ${x.id === brouillon.pointId ? "selected" : ""}>${esc(x.nom)}</option>`).join("") || '<option value="">— aucun point —</option>'}</select></label>
      <label class="champ">Date de prélèvement<input id="s-date" type="date" value="${esc(brouillon.date)}"></label>
      <label class="champ">Laboratoire (annuaire)<select id="s-laboid"><option value="">— autre / non choisi —</option>${(D.organismes || []).filter(o => o.type === "labo" || o.type === "bureau").sort((a, b) => a.nom.localeCompare(b.nom)).map(o => `<option value="${o.id}" ${o.id === brouillon.laboId ? "selected" : ""}>${esc(o.nom)}</option>`).join("")}</select></label>
      <label class="champ">Laboratoire (nom libre)<input id="s-labo" value="${esc(brouillon.labo)}" list="l-labos"></label>
      <label class="champ">Préleveur<input id="s-prel" value="${esc(brouillon.preleveur)}"></label>
      <label class="champ">N° de rapport<input id="s-rap" value="${esc(brouillon.rapport)}"></label>
      <label class="champ" style="grid-column: span 2">Norme appliquée<input value="${esc(pr ? pr.nom : "aucune")}" disabled></label>
    </div><datalist id="l-labos">${[...new Set(D.campagnes.map(x => x.labo).filter(Boolean))].map(l => `<option value="${esc(l)}">`).join("")}</datalist>
    ${!pt ? `<div class="encart attention">Ce chantier n'a pas de point de prélèvement. <a href="#" id="aj-pt">Ajouter un point</a>.</div>` : ""}
    ${(() => { const k = controleLabo(brouillon); const ex = pr?.exigence; if (!k) return ""; const cls = { ok: "", info: "", attention: "attention", danger: "danger" }[k.st];
      return `<div class="encart ${cls}" id="z-ctrl"><b>${k.st === "ok" ? "✅" : k.st === "danger" ? "⛔" : k.st === "attention" ? "⚠️" : "ℹ️"} ${esc(LIB_NIVEAU[ex.niveau])}</b> — ${esc(k.msg)}${ex.terrain?.length ? `<div class="note" style="margin-top:4px">Mesurables sur place par l'entreprise : ${esc(ex.terrain.map(code => brouillon.parametres.find(x => x.code === code)?.nom || code).join(", "))}.</div>` : ""}</div>`; })()}
    ${pr ? `<p class="note" style="margin-bottom:0">Source : ${esc(pr.source)}${brouillon.parametres?.length ? "" : ""} — <a href="#" id="maj-seuils">recharger les seuils actuels de la norme</a></p>` : ""}
    </div>
    <div class="carte"><div class="entete" style="margin-bottom:6px"><h2 id="h-res">Résultats ${pastille(ev.statut)}</h2>
      <span class="note">Saisis « &lt;5 » pour une valeur sous la limite de quantification. Virgule ou point acceptés.</span></div>
    ${(brouillon.parametres || []).length ? `<div class="tab-scroll"><table><thead><tr><th>Paramètre</th><th>Unité</th><th class="num">Mini</th><th class="num">Maxi</th>${rend ? '<th class="num">Entrée</th>' : ""}<th class="num">${rend ? "Sortie" : "Résultat"}</th>${rend ? '<th class="num">Rendement</th>' : ""}<th>Statut</th><th>Référence</th></tr></thead><tbody>
    ${brouillon.parametres.map(p => { const r = ev.details[p.code] || {}; const v = brouillon.valeurs[p.code] || {};
      return `<tr class="l-${r.statut}" data-code="${esc(p.code)}"><td><b>${esc(p.nom)}</b></td><td>${esc(p.unite)}</td><td class="num">${p.min === null || p.min === undefined ? "—" : fmt(Number(p.min), 4)}</td><td class="num">${p.max === null || p.max === undefined ? "—" : fmt(Number(p.max), 4)}${p.rendementMin ? `<div class="note">ou ≥ ${p.rendementMin} %</div>` : ""}</td>
      ${rend ? `<td class="num"><input class="inp" data-k="entree" value="${esc(v.entree ?? "")}"></td>` : ""}
      <td class="num"><input class="inp" data-k="sortie" value="${esc(v.sortie ?? "")}"></td>
      ${rend ? `<td class="num" data-rd>${r.rendement !== null && r.rendement !== undefined ? fmt(r.rendement, 1) + " %" : "—"}</td>` : ""}
      <td data-st>${r.statut === "vide" ? "" : pastille(r.statut)}${r.info ? `<div class="note">${esc(r.info)}</div>` : ""}</td>
      <td class="note">${pr?.exigence ? (pr.exigence.terrain || []).includes(p.code) ? '<span class="tag phyto">terrain</span> ' : pr.exigence.niveau === "agree" ? '<span class="tag eau">labo agréé</span> ' : '<span class="tag">labo</span> ' : ""}${esc(p.ref || p.note || "")}</td></tr>`; }).join("")}
    </tbody></table></div>` : `<div class="vide-msg">Aucun paramètre pour cette norme.</div>`}
    <label class="champ" style="margin-top:12px">Commentaire / observations terrain<textarea id="s-com">${esc(brouillon.commentaire)}</textarea></label></div>
    <div class="carte" id="z-ia" ${brouillon.interpretationIA ? "" : "hidden"}><div class="entete" style="margin-bottom:4px"><h2>✨ Interprétation de l'assistant IA</h2><span class="note">${brouillon.interpretationIADate ? "le " + dateLocale(brouillon.interpretationIADate) : ""}</span></div>
      <div class="ia-texte" id="t-ia">${miseEnForme(brouillon.interpretationIA || "")}</div>
      <p class="note">Avis indicatif généré par IA, à confirmer par un professionnel et les textes en vigueur.</p></div>`;

    const lireChamps = () => {
      brouillon.date = $("#s-date", c).value || auj(); brouillon.labo = $("#s-labo", c).value.trim(); brouillon.preleveur = $("#s-prel", c).value.trim();
      brouillon.rapport = $("#s-rap", c).value.trim(); brouillon.commentaire = $("#s-com", c).value;
      brouillon.laboId = $("#s-laboid", c).value;
    };
    $("#s-laboid", c).onchange = (e) => { lireChamps(); const o = organisme(e.target.value); if (o) brouillon.labo = o.nom; rendre(); };
    $("#retour", c).onclick = (e) => { e.preventDefault(); history_retour(); };
    $("#s-ch", c).onchange = (e) => { lireChamps(); brouillon.chantierId = e.target.value; const pt1 = (chantier(e.target.value).points || [])[0]; changerPoint(pt1?.id || ""); };
    $("#s-pt", c).onchange = (e) => { lireChamps(); changerPoint(e.target.value); };
    function changerPoint(pid) {
      const p2 = pointDe(chantier(brouillon.chantierId), pid);
      brouillon.pointId = pid; brouillon.profilId = p2?.profilId || ""; brouillon.parametres = clone(profil(brouillon.profilId)?.parametres || []); brouillon.valeurs = {}; rendre();
    }
    $("#aj-pt", c) && ($("#aj-pt", c).onclick = (e) => { e.preventDefault(); editerPoint(ch); });
    $("#maj-seuils", c) && ($("#maj-seuils", c).onclick = (e) => { e.preventDefault(); lireChamps(); brouillon.parametres = clone(pr.parametres); rendre(); toast("Seuils mis à jour depuis la norme actuelle."); });
    $$("input[data-k]", c).forEach(inp => inp.oninput = () => {
      const tr = inp.closest("tr"); const code = tr.dataset.code;
      (brouillon.valeurs[code] = brouillon.valeurs[code] || {})[inp.dataset.k] = inp.value;
      const p = brouillon.parametres.find(x => x.code === code); const r = evaluerParam(p, brouillon.valeurs[code]);
      tr.className = "l-" + r.statut;
      $("[data-st]", tr).innerHTML = (r.statut === "vide" ? "" : pastille(r.statut)) + (r.info ? `<div class="note">${esc(r.info)}</div>` : "");
      const rd = $("[data-rd]", tr); if (rd) rd.textContent = r.rendement !== null ? fmt(r.rendement, 1) + " %" : "—";
      const evg = evaluerCampagne(brouillon); const h2 = $("#h-res .st", c); if (h2) h2.outerHTML = pastille(evg.statut);
    });
    $("#b-ok", c).onclick = () => {
      lireChamps();
      if (!brouillon.pointId) return avertir("Choisis un point de prélèvement.");
      for (const k of Object.keys(brouillon.valeurs)) { const v = brouillon.valeurs[k]; if (!String(v.sortie ?? "").trim() && !String(v.entree ?? "").trim()) delete brouillon.valeurs[k]; }
      if (ex) Object.assign(ex, brouillon); else { brouillon.creeLe = auj(); D.campagnes.push(brouillon); }
      sauver();
      const evf = evaluerCampagne(brouillon);
      toast(evf.statut === "hors" ? `Enregistré — ${evf.nbHors} paramètre(s) hors norme : contre-analyse programmée sous ${R().contreDelaiJours} jours.` : "Analyse enregistrée.", 4000);
      aller("chantier", { id: brouillon.chantierId });
    };
    ex && ($("#b-suppr", c).onclick = async () => { if (!(await confirmer("Supprimer cette analyse ?"))) return; D.campagnes = D.campagnes.filter(x => x.id !== ex.id); sauver(); aller("chantier", { id: ex.chantierId }); });
    $("#b-interp", c).onclick = async () => { lireChamps(); await interpreterIA(brouillon, ex); };
    $("#b-pdf", c).onclick = async () => { lireChamps(); await importerPdfIA(brouillon, rendre); };
  }
  rendre();
};
function history_retour() {
  if (paramsVue.id) { const cp = D.campagnes.find(x => x.id === paramsVue.id); if (cp) return aller("chantier", { id: cp.chantierId }); }
  if (paramsVue.chantierId) return aller("chantier", { id: paramsVue.chantierId });
  aller("campagnes");
}

/* ============================================================
   Vue : graphiques d'évolution
   ============================================================ */
VUES.graphiques = (c, params) => {
  const actifs = D.chantiers.filter(x => (x.points || []).length);
  if (!actifs.length) { c.innerHTML = `<h1>Évolution</h1><div class="carte vide-msg">Aucune donnée à afficher.</div>`; return; }
  const ch = chantier(params.chantierId) || actifs[0];
  const pt = pointDe(ch, params.pointId) || (ch.points || [])[0];
  const camps = pt ? campagnesPoint(pt.id) : [];
  const pr = profil(pt?.profilId);
  const codes = (pr?.parametres || []).filter(p => camps.some(cp => lireValeur(cp.valeurs?.[p.code]?.sortie)));
  const code = params.code && codes.find(p => p.code === params.code) ? params.code : codes[0]?.code;
  const par = codes.find(p => p.code === code);
  c.innerHTML = `<div class="entete"><div><h1>Évolution des résultats</h1><p class="sous">Historique par point de prélèvement, avec les seuils de la norme.</p></div></div>
  <div class="carte"><div class="ligne-flex">
    <label class="champ">Chantier<select id="g-ch">${actifs.map(x => `<option value="${x.id}" ${x.id === ch.id ? "selected" : ""}>${esc(x.nom)}</option>`).join("")}</select></label>
    <label class="champ">Point<select id="g-pt">${(ch.points || []).map(x => `<option value="${x.id}" ${x.id === pt?.id ? "selected" : ""}>${esc(x.nom)}</option>`).join("")}</select></label>
    <label class="champ">Paramètre<select id="g-par">${codes.map(p => `<option value="${p.code}" ${p.code === code ? "selected" : ""}>${esc(p.nom)}</option>`).join("") || "<option>—</option>"}</select></label>
  </div></div>
  ${par ? `<div class="carte"><h2>${esc(par.nom)} ${par.unite ? `(${esc(par.unite)})` : ""}</h2>${graphiqueSvg(camps, par, "sortie")}</div>
   ${pr.rendement && camps.some(cp => lireValeur(cp.valeurs?.[code]?.entree)) ? `<div class="carte"><h2>Rendement épuratoire — ${esc(par.nom)} (%)</h2>${graphiqueSvg(camps, { ...par, min: par.rendementMin ?? null, max: null, unite: "%" }, "rendement")}</div>` : ""}
   <div class="carte"><table><thead><tr><th>Date</th>${pr.rendement ? '<th class="num">Entrée</th>' : ""}<th class="num">${pr.rendement ? "Sortie" : "Résultat"}</th>${pr.rendement ? '<th class="num">Rendement</th>' : ""}<th>Statut</th></tr></thead><tbody>
   ${camps.slice().reverse().filter(cp => cp.valeurs?.[code]).map(cp => { const pp = (cp.parametres || []).find(x => x.code === code) || par; const r = evaluerParam(pp, cp.valeurs[code]);
     return `<tr><td>${dateLocale(cp.date)}</td>${pr.rendement ? `<td class="num">${esc(cp.valeurs[code].entree ?? "")}</td>` : ""}<td class="num">${esc(cp.valeurs[code].sortie ?? "")}</td>${pr.rendement ? `<td class="num">${r.rendement !== null ? fmt(r.rendement, 1) + " %" : "—"}</td>` : ""}<td>${pastille(r.statut)}</td></tr>`; }).join("")}
   </tbody></table></div>` : `<div class="carte vide-msg">Aucune valeur enregistrée pour ce point.</div>`}`;
  $("#g-ch", c).onchange = (e) => aller("graphiques", { chantierId: e.target.value });
  $("#g-pt", c).onchange = (e) => aller("graphiques", { chantierId: ch.id, pointId: e.target.value });
  $("#g-par", c).onchange = (e) => aller("graphiques", { chantierId: ch.id, pointId: pt.id, code: e.target.value });
};
function graphiqueSvg(camps, par, mode) {
  const pts = camps.map(cp => {
    const v = cp.valeurs?.[par.code]; if (!v) return null;
    const pp = (cp.parametres || []).find(x => x.code === par.code) || par;
    const r = evaluerParam(pp, v);
    const y = mode === "rendement" ? r.rendement : lireValeur(v.sortie)?.val;
    if (y === null || y === undefined) return null;
    const st = mode === "rendement" ? (par.min !== null && y < par.min ? "hors" : "ok") : r.statut;
    return { x: versDate(cp.date).getTime(), y, st, date: cp.date, inf: mode !== "rendement" && lireValeur(v.sortie)?.inf };
  }).filter(Boolean);
  if (!pts.length) return `<div class="vide-msg">Pas de valeur.</div>`;
  const W = 900, H = 300, m = { g: 56, d: 20, h: 16, b: 34 };
  const xs = pts.map(p => p.x); let x0 = Math.min(...xs), x1 = Math.max(...xs);
  if (x0 === x1) { x0 -= 30 * 864e5; x1 += 30 * 864e5; }
  const seuils = [par.min, par.max].filter(v => v !== null && v !== undefined && v !== "");
  const ys = pts.map(p => p.y).concat(seuils.map(Number));
  let y0 = Math.min(0, ...ys), y1 = Math.max(...ys) * 1.08 || 1;
  { const brut = (y1 - y0) / 4, p10 = Math.pow(10, Math.floor(Math.log10(brut))); const pas = [1, 2, 2.5, 5, 10].map(k => k * p10).find(k => k >= brut); y1 = y0 + pas * 4; }
  if (mode === "rendement") { y0 = Math.min(0, ...ys); y1 = 100; }
  const X = (x) => m.g + (x - x0) / (x1 - x0) * (W - m.g - m.d);
  const Y = (y) => H - m.b - (y - y0) / (y1 - y0) * (H - m.h - m.b);
  const graduations = [...Array(5)].map((_, i) => y0 + (y1 - y0) * i / 4);
  const couleur = { ok: "var(--vert)", proche: "var(--orange)", hors: "var(--rouge)", info: "var(--eau)", vide: "var(--doux)" };
  const ligne = pts.map((p, i) => `${i ? "L" : "M"}${X(p.x).toFixed(1)},${Y(p.y).toFixed(1)}`).join(" ");
  const nbEtiq = Math.min(pts.length, 8); const pas = Math.max(1, Math.ceil(pts.length / nbEtiq));
  return `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto">
    ${graduations.map(g => `<line x1="${m.g}" x2="${W - m.d}" y1="${Y(g)}" y2="${Y(g)}" stroke="var(--ligne)"/><text x="${m.g - 8}" y="${Y(g) + 4}" text-anchor="end" font-size="11" fill="var(--doux)">${fmt(g)}</text>`).join("")}
    ${par.max !== null && par.max !== undefined && par.max !== "" ? `<line x1="${m.g}" x2="${W - m.d}" y1="${Y(par.max)}" y2="${Y(par.max)}" stroke="var(--rouge)" stroke-dasharray="6 4" stroke-width="1.5"/><text x="${W - m.d}" y="${Y(par.max) - 5}" text-anchor="end" font-size="11" fill="var(--rouge)">maxi ${fmt(Number(par.max))}</text>` : ""}
    ${par.min !== null && par.min !== undefined && par.min !== "" ? `<line x1="${m.g}" x2="${W - m.d}" y1="${Y(par.min)}" y2="${Y(par.min)}" stroke="var(--orange)" stroke-dasharray="6 4" stroke-width="1.5"/><text x="${W - m.d}" y="${Y(par.min) + 14}" text-anchor="end" font-size="11" fill="var(--orange)">mini ${fmt(Number(par.min))}</text>` : ""}
    <path d="${ligne}" fill="none" stroke="var(--eau)" stroke-width="2"/>
    ${pts.map((p, i) => `<circle cx="${X(p.x)}" cy="${Y(p.y)}" r="5.5" fill="${couleur[p.st] || "var(--eau)"}" stroke="var(--carte)" stroke-width="1.5"><title>${dateLocale(p.date)} : ${p.inf ? "< " : ""}${fmt(p.y)} ${esc(par.unite || "")}</title></circle>
      ${i % pas === 0 || i === pts.length - 1 ? `<text x="${X(p.x)}" y="${H - 12}" text-anchor="middle" font-size="11" fill="var(--doux)">${dateLocale(p.date).slice(3)}</text>` : ""}`).join("")}
  </svg>`;
}

/* ============================================================
   Vue : normes
   ============================================================ */
VUES.normes = (c, params) => {
  const onglet = params.onglet || "profils";
  c.innerHTML = `<div class="entete"><div><h1>Normes et périodicités</h1><p class="sous">Base de référence entièrement modifiable — vérifie régulièrement les textes en vigueur.</p></div>
    <div class="actions"><button class="btn" id="b-reset">↺ Rétablir les normes d'origine</button><button class="btn prim" id="b-nvp">＋ Nouvelle norme</button></div></div>
  <div class="onglets"><button data-o="profils" class="${onglet === "profils" ? "actif" : ""}">Types d'analyse et seuils</button><button data-o="types" class="${onglet === "types" ? "actif" : ""}">Types d'ouvrage et périodicité</button></div>
  <div id="z-norme"></div>`;
  $$(".onglets button", c).forEach(b => b.onclick = () => aller("normes", { onglet: b.dataset.o }));
  $("#b-nvp", c).onclick = () => { const p = { id: "perso_" + uid(), nom: "Nouvelle norme", categorie: "eau", source: "", dateTexte: "", rendement: false, recurrence: "periodique", frequenceMois: 12, parametres: [] }; D.profils.push(p); sauver(); editerProfil(p.id); };
  $("#b-reset", c).onclick = async () => {
    if (!(await confirmer("Remplacer les normes et règles d'origine par les valeurs livrées avec le logiciel ? Tes normes personnelles sont conservées, les analyses déjà saisies gardent leurs seuils."))) return;
    for (const p of PROFILS_DEFAUT) { const i = D.profils.findIndex(x => x.id === p.id); if (i >= 0) D.profils[i] = clone(p); else D.profils.push(clone(p)); }
    for (const o of ORGANISMES_DEFAUT) if (!D.organismes.find(x => x.id === o.id)) D.organismes.push(clone(o));
    for (const t of TYPES_OUVRAGE_DEFAUT) { const i = D.typesOuvrage.findIndex(x => x.id === t.id); if (i >= 0) D.typesOuvrage[i] = clone(t); else D.typesOuvrage.push(clone(t)); }
    D.normesVersion = NORMES_VERSION; sauver(); aller("normes", params); toast("Normes d'origine rétablies.");
  };
  const z = $("#z-norme", c);
  if (onglet === "profils") {
    z.innerHTML = `<div class="grille g2">${D.profils.map(p => `<div class="carte" style="cursor:pointer" data-p="${p.id}">
      <div class="entete" style="margin-bottom:4px"><b>${esc(p.nom)}</b><span class="tag ${p.categorie}">${p.categorie}</span></div>
      <div class="note">${esc(p.source)}</div>
      <div class="note" style="margin-top:6px">${p.parametres.length} paramètres · ${p.recurrence === "ponctuel" ? "ponctuelle" : p.recurrence === "saisonnier" ? `saisonnière (${MOIS[(p.saison?.debut || 5) - 1]} → ${MOIS[(p.saison?.fin || 9) - 1]})` : `tous les ${p.frequenceMois} mois par défaut`}${p.rendement ? " · entrée/sortie" : ""}</div></div>`).join("")}</div>`;
    $$("[data-p]", z).forEach(d => d.onclick = () => editerProfil(d.dataset.p));
  } else {
    z.innerHTML = `<div class="carte"><table><thead><tr><th>Type d'ouvrage</th><th>Analyses conseillées</th><th class="num">1re analyse après mise en service</th><th>Fréquences</th><th>SPANC</th><th></th></tr></thead><tbody>
    ${D.typesOuvrage.map(t => `<tr><td><b>${esc(t.nom)}</b>${t.estPhyto ? ' <span class="tag phyto">phyto</span>' : ""}<div class="note">${esc(t.note || "")}</div></td>
      <td>${(t.profils || []).map(id => esc((profil(id)?.nom || id).split(" — ")[0])).join("<br>") || "—"}</td>
      <td class="num">${t.premierDelaiMois ? t.premierDelaiMois + " mois" : "immédiate"}</td>
      <td>${t.parEH?.length ? t.parEH.map(x => `≤ ${x.ehMax} EH : ${x.mois} mois`).join("<br>") + "<br>" : ""}${Object.entries(t.frequences || {}).map(([k, v]) => `${esc((profil(k)?.nom || k).split(" — ")[0])} : ${v} mois`).join("<br>") || (t.parEH?.length ? "" : "selon la norme")}</td>
      <td>${t.spanc ? `tous les ${t.spancAnsDefaut} ans` : "—"}</td>
      <td><button class="btn petit" data-t="${t.id}">✏️</button></td></tr>`).join("")}</tbody></table></div>`;
    $$("[data-t]", z).forEach(b => b.onclick = () => editerType(b.dataset.t));
  }
};
function editerProfil(id) {
  const ori = profil(id); const p = clone(ori);
  const vueP = $("#contenu");
  function rendre() {
    vueP.innerHTML = `<div class="entete"><div><a href="#" id="retour" class="note">← Normes</a><h1>${esc(p.nom)}</h1></div>
      <div class="actions"><button class="btn" id="b-dup">Dupliquer</button><button class="btn danger" id="b-sup">Supprimer</button><button class="btn prim" id="b-ok">💾 Enregistrer</button></div></div>
    <div class="carte"><div class="grille g3">
      <label class="champ" style="grid-column: span 2">Nom<input id="n-nom" value="${esc(p.nom)}"></label>
      <label class="champ">Catégorie<select id="n-cat"><option value="eau" ${p.categorie === "eau" ? "selected" : ""}>Eau</option><option value="sol" ${p.categorie === "sol" ? "selected" : ""}>Sol</option></select></label>
      <label class="champ" style="grid-column: span 2">Texte de référence / source<input id="n-src" value="${esc(p.source)}"></label>
      <label class="champ">Date du texte<input id="n-date" value="${esc(p.dateTexte)}"></label>
      <label class="champ">Récurrence<select id="n-rec">${[["periodique", "Périodique"], ["saisonnier", "Saisonnière"], ["ponctuel", "Ponctuelle (avant évacuation)"]].map(([v, l]) => `<option value="${v}" ${p.recurrence === v ? "selected" : ""}>${l}</option>`).join("")}</select></label>
      <label class="champ">Fréquence par défaut (mois)<input id="n-freq" type="number" min="1" value="${esc(p.frequenceMois ?? "")}"></label>
      <label class="champ">Coût indicatif d'une analyse (€ HT)<input id="n-cout" type="number" min="0" value="${esc(p.coutIndicatif ?? "")}"></label>
      <label class="champ">Saison (pour « saisonnière »)<div class="ligne-flex"><select id="n-sd">${MOIS.map((m, i) => `<option value="${i + 1}" ${(p.saison?.debut || 5) === i + 1 ? "selected" : ""}>${m}</option>`).join("")}</select><select id="n-sf">${MOIS.map((m, i) => `<option value="${i + 1}" ${(p.saison?.fin || 9) === i + 1 ? "selected" : ""}>${m}</option>`).join("")}</select></div></label>
      <label class="case"><input type="checkbox" id="n-rend" ${p.rendement ? "checked" : ""}> Saisie entrée / sortie (calcul du rendement)</label>
    </div></div>
    <div class="carte"><h2>Qui peut faire l'analyse ?</h2><div class="grille g2">
      <label class="champ">Niveau d'exigence<select id="n-niv">${Object.entries(LIB_NIVEAU).map(([v, l]) => `<option value="${v}" ${(p.exigence?.niveau || "libre") === v ? "selected" : ""}>${l}</option>`).join("")}</select></label>
      <label class="champ">Mesurables sur place (codes séparés par des virgules)<input id="n-terr" value="${esc((p.exigence?.terrain || []).join(", "))}"></label>
      <div style="grid-column: span 2"><span class="note">Agrément ou accréditation attendu :</span> ${AGREMENTS.map(g => `<label class="case" style="display:inline-flex;margin-right:14px"><input type="checkbox" data-nag="${g.id}" ${(p.exigence?.agrements || []).includes(g.id) ? "checked" : ""}> ${esc(g.court)}</label>`).join("")}</div>
      <label class="champ" style="grid-column: span 2">Règle (texte affiché à la saisie)<textarea id="n-regle">${esc(p.exigence?.texte || "")}</textarea></label>
      <label class="champ" style="grid-column: span 2">Texte de référence de la règle<input id="n-rsrc" value="${esc(p.exigence?.source || "")}"></label>
    </div></div>
    <div class="carte"><div class="entete" style="margin-bottom:6px"><h2>Paramètres et seuils</h2><button class="btn" id="b-par">＋ Paramètre</button></div>
    <p class="note">Logique « OU » : conforme si la concentration maxi OU le rendement mini est respecté (règle de l'arrêté de 2015 pour les petites stations). Formule : codes de paramètres, nombres et + - * / ( ) ; un code suivi de « ? » est facultatif (ex. NTK + NO3*14/62 + NO2?*14/46).</p>
    <div class="tab-scroll"><table><thead><tr><th>Code</th><th>Paramètre</th><th>Unité</th><th>Mini</th><th>Maxi</th><th>Rdt mini %</th><th>Logique</th><th>Formule (calcul)</th><th>Référence / note</th><th></th></tr></thead><tbody>
    ${p.parametres.map((x, i) => `<tr data-i="${i}">
      <td><input class="inp" data-f="code" value="${esc(x.code)}" style="width:80px;text-align:left"></td>
      <td><input class="inp" data-f="nom" value="${esc(x.nom)}" style="width:200px;text-align:left"></td>
      <td><input class="inp" data-f="unite" value="${esc(x.unite)}" style="width:90px;text-align:left"></td>
      <td><input class="inp" data-f="min" value="${x.min ?? ""}" style="width:75px"></td>
      <td><input class="inp" data-f="max" value="${x.max ?? ""}" style="width:75px"></td>
      <td><input class="inp" data-f="rendementMin" value="${x.rendementMin ?? ""}" style="width:65px"></td>
      <td><select class="inp" data-f="logique" style="width:70px"><option value="et" ${x.logique !== "ou" ? "selected" : ""}>ET</option><option value="ou" ${x.logique === "ou" ? "selected" : ""}>OU</option></select></td>
      <td><input class="inp" data-f="formule" value="${esc(x.formule || "")}" placeholder="ex. NTK + NO3*14/62" style="width:170px;text-align:left"></td>
      <td><input class="inp" data-f="ref" value="${esc(x.ref || x.note || "")}" style="width:260px;text-align:left"></td>
      <td><button class="btn petit danger" data-del="${i}">✕</button></td></tr>`).join("")}
    </tbody></table></div></div>`;
    const lire = () => {
      p.nom = $("#n-nom").value.trim() || p.nom; p.categorie = $("#n-cat").value; p.source = $("#n-src").value; p.dateTexte = $("#n-date").value;
      p.recurrence = $("#n-rec").value; p.frequenceMois = nombre($("#n-freq").value); p.coutIndicatif = nombre($("#n-cout").value); p.rendement = $("#n-rend").checked;
      p.exigence = { ...(p.exigence || {}), niveau: $("#n-niv").value, terrain: $("#n-terr").value.split(/[,;\s]+/).map(x => x.trim().toUpperCase()).filter(Boolean),
        agrements: $$("[data-nag]").filter(x => x.checked).map(x => x.dataset.nag), texte: $("#n-regle").value.trim(), source: $("#n-rsrc").value.trim() };
      p.saison = p.recurrence === "saisonnier" ? { debut: Number($("#n-sd").value), fin: Number($("#n-sf").value) } : (p.saison || null);
      $$("tr[data-i]").forEach(tr => {
        const x = p.parametres[tr.dataset.i];
        $$("[data-f]", tr).forEach(inp => {
          const f = inp.dataset.f; let v = inp.value.trim();
          if (["min", "max", "rendementMin"].includes(f)) v = nombre(v);
          if (f === "ref") { x.ref = v; delete x.note; } else x[f] = v;
        });
        if (x.logique === "et") delete x.logique;
        if (!x.formule) delete x.formule;
      });
    };
    $("#retour").onclick = (e) => { e.preventDefault(); aller("normes"); };
    $("#b-par").onclick = () => { lire(); p.parametres.push({ code: "P" + (p.parametres.length + 1), nom: "", unite: "", min: null, max: null }); rendre(); };
    $$("[data-del]").forEach(b => b.onclick = () => { lire(); p.parametres.splice(Number(b.dataset.del), 1); rendre(); });
    $("#b-ok").onclick = () => {
      lire();
      const codes = p.parametres.map(x => x.code); if (new Set(codes).size !== codes.length) return avertir("Deux paramètres ont le même code : chaque code doit être unique.");
      Object.assign(ori, p); sauver(); toast("Norme enregistrée. Les nouvelles analyses utiliseront ces seuils."); aller("normes");
    };
    $("#b-dup").onclick = () => { lire(); const n = clone(p); n.id = "perso_" + uid(); n.nom = p.nom + " (copie)"; D.profils.push(n); sauver(); editerProfil(n.id); };
    $("#b-sup").onclick = async () => {
      const util = D.chantiers.some(ch => (ch.points || []).some(pt => pt.profilId === id));
      if (util) return avertir("Cette norme est utilisée par au moins un point de prélèvement : change d'abord la norme de ces points.");
      if (!(await confirmer("Supprimer cette norme ?"))) return;
      D.profils = D.profils.filter(x => x.id !== id); sauver(); aller("normes");
    };
  }
  rendre();
}
function editerType(id) {
  const t = D.typesOuvrage.find(x => x.id === id);
  modale(`<h2>${esc(t.nom)}</h2>
   <div class="grille g2">
    <label class="champ">Nom<input id="t-nom" value="${esc(t.nom)}"></label>
    <label class="champ">1re analyse après mise en service (mois)<input id="t-prem" type="number" min="0" value="${t.premierDelaiMois || 0}"></label>
    <label class="case"><input type="checkbox" id="t-phyto" ${t.estPhyto ? "checked" : ""}> Ouvrage de phyto-épuration</label>
    <label class="case"><input type="checkbox" id="t-spanc" ${t.spanc ? "checked" : ""}> Rappel du contrôle SPANC</label>
    <label class="champ">Périodicité SPANC par défaut (années)<input id="t-spancans" type="number" min="1" max="10" value="${t.spancAnsDefaut || 10}"></label>
   </div>
   <h3>Analyses conseillées et fréquence (mois)</h3>
   <p class="note">Coche les analyses proposées pour ce type d'ouvrage. Fréquence vide = fréquence de la norme.</p>
   <table><tbody>${D.profils.map(p => `<tr><td><label class="case"><input type="checkbox" data-pp="${p.id}" ${(t.profils || []).includes(p.id) ? "checked" : ""}> ${esc(p.nom)}</label></td>
     <td><input class="inp" data-pf="${p.id}" value="${t.frequences?.[p.id] ?? ""}" placeholder="${p.frequenceMois ?? "—"}" style="width:80px"></td></tr>`).join("")}</tbody></table>
   <h3>Paliers selon la capacité (EH)</h3>
   <p class="note">Une ligne par palier, au format « EH maxi : mois ». Exemple : 499 : 24. Laisser vide si non concerné.</p>
   <textarea class="inp" id="t-eh" rows="3">${(t.parEH || []).map(x => `${x.ehMax} : ${x.mois}`).join("\n")}</textarea>
   <label class="champ" style="margin-top:10px">Note<textarea id="t-note">${esc(t.note || "")}</textarea></label>
   <div class="pied"><button class="btn" data-fermer>Annuler</button><button class="btn prim" id="t-ok">Enregistrer</button></div>`,
  (m, fermer) => {
    $("#t-ok", m).onclick = () => {
      t.nom = $("#t-nom", m).value.trim() || t.nom; t.premierDelaiMois = Number($("#t-prem", m).value) || 0;
      t.estPhyto = $("#t-phyto", m).checked; t.spanc = $("#t-spanc", m).checked; t.spancAnsDefaut = Number($("#t-spancans", m).value) || 10;
      t.profils = $$("[data-pp]", m).filter(x => x.checked).map(x => x.dataset.pp);
      t.frequences = {}; $$("[data-pf]", m).forEach(x => { const n = nombre(x.value); if (n) t.frequences[x.dataset.pf] = n; });
      t.parEH = $("#t-eh", m).value.split("\n").map(l => l.split(/[:;=]/).map(nombre)).filter(a => a.length === 2 && a[0] && a[1]).map(([ehMax, mois]) => ({ ehMax, mois }));
      t.note = $("#t-note", m).value;
      sauver(); fermer(); aller("normes", { onglet: "types" }); toast("Règle de périodicité enregistrée.");
    };
  });
}

/* ============================================================
   Vue : organismes, laboratoires et « qui fait quoi »
   ============================================================ */
const TYPES_ORG = { labo: "Laboratoire", bureau: "Bureau d'études", officiel: "Organisme officiel", autre: "Autre" };
VUES.organismes = (c, params) => {
  const onglet = params.onglet || "annuaire";
  c.innerHTML = `<div class="entete"><div><h1>Organismes et laboratoires</h1><p class="sous">Qui peut intervenir, avec quels agréments, et ce que l'entreprise peut mesurer elle-même.</p></div>
    <div class="actions"><button class="btn prim" id="b-nvorg">＋ Ajouter un laboratoire ou un organisme</button></div></div>
  <div class="onglets"><button data-o="annuaire" class="${onglet === "annuaire" ? "actif" : ""}">Annuaire</button><button data-o="regles" class="${onglet === "regles" ? "actif" : ""}">Qui fait quelle analyse ?</button><button data-o="terrain" class="${onglet === "terrain" ? "actif" : ""}">Mesures de terrain</button></div>
  <div id="z-org"></div>`;
  $$(".onglets button", c).forEach(b => b.onclick = () => aller("organismes", { onglet: b.dataset.o }));
  $("#b-nvorg", c).onclick = () => editerOrganisme();
  const z = $("#z-org", c);
  if (onglet === "annuaire") {
    const ft = params.type || "";
    const liste = (D.organismes || []).filter(o => !ft || o.type === ft).sort((a, b) => (a.type === "officiel") - (b.type === "officiel") || (b.favori ? 1 : 0) - (a.favori ? 1 : 0) || a.nom.localeCompare(b.nom));
    const nbAnalyses = (id) => D.campagnes.filter(cp => cp.laboId === id).length;
    z.innerHTML = `<div class="actions" style="margin-bottom:12px">${[["", "Tous"], ["labo", "Laboratoires"], ["bureau", "Bureaux d'études"], ["officiel", "Organismes officiels"]].map(([v, l]) => `<button class="btn petit ${v === ft ? "prim" : ""}" data-ft="${v}">${l}</button>`).join("")}</div>
    <div class="grille g2">${liste.map(o => `<div class="carte" style="margin:0;cursor:pointer" data-o="${o.id}">
      <div class="entete" style="margin-bottom:4px;flex-wrap:nowrap"><b style="min-width:0">${o.favori ? "★ " : ""}${esc(o.nom)}</b><span class="tag ${o.type === "labo" ? "eau" : o.type === "officiel" ? "" : "sol"}">${esc(TYPES_ORG[o.type] || o.type)}</span></div>
      ${o.role ? `<div class="note">${esc(o.role)}</div>` : ""}
      ${(o.agrements || []).length ? `<div class="actions" style="margin-top:8px">${o.agrements.map(a => `<span class="st ${etatAgrement(a).st}" title="${esc(etatAgrement(a).lib)}">${esc(agrement(a.id).court)}</span>`).join("")}</div>` : o.type === "labo" ? `<div class="note" style="margin-top:6px">⚠️ Aucun agrément enregistré</div>` : ""}
      <div class="note" style="margin-top:6px">${[o.ville, o.tel, o.email].filter(Boolean).map(esc).join(" · ")}${nbAnalyses(o.id) ? ` · ${nbAnalyses(o.id)} analyse(s)` : ""}${o.aVerifier ? " · fiche à compléter" : ""}</div>
    </div>`).join("")}</div>`;
    $$("[data-ft]", z).forEach(b => b.onclick = () => aller("organismes", { onglet, type: b.dataset.ft }));
    $$("[data-o]", z).forEach(d => d.onclick = () => editerOrganisme(d.dataset.o));
  } else if (onglet === "regles") {
    z.innerHTML = `<div class="encart">Trois niveaux : <b>libre</b> (l'entreprise peut prélever et faire analyser où elle veut), <b>conseillé</b> (laboratoire accrédité recommandé pour que les résultats fassent foi), <b>obligatoire</b> (laboratoire agréé exigé par la réglementation, sinon les résultats ne sont pas recevables). Ces règles sont modifiables dans Normes.</div>
    <div class="carte"><table><thead><tr><th>Analyse</th><th>Niveau</th><th>Agrément ou accréditation</th><th>Mesurable sur place par l'entreprise</th><th>Règle</th></tr></thead><tbody>
    ${D.profils.map(p => { const ex = p.exigence; if (!ex) return `<tr><td><b>${esc(p.nom)}</b></td><td colspan="4" class="note">Pas de règle renseignée (Normes → modifier)</td></tr>`;
      return `<tr><td><b>${esc(p.nom.split(" — ")[0])}</b><div class="note">${esc(p.nom.split(" — ").slice(1).join(" — "))}</div></td>
      <td>${pastille(ST_NIVEAU[ex.niveau], LIB_NIVEAU[ex.niveau])}</td>
      <td>${(ex.agrements || []).map(id => `<div><a href="#" data-lien="${esc(agrement(id).lien || "")}">${esc(agrement(id).court)}</a></div>`).join("") || "—"}</td>
      <td>${(ex.terrain || []).map(code => esc(p.parametres.find(x => x.code === code)?.nom || code)).join(", ") || "rien (tout en laboratoire)"}</td>
      <td class="note" style="min-width:260px">${esc(ex.texte)}<div style="margin-top:4px"><i>${ex.lien ? `<a href="#" data-lien="${esc(ex.lien)}">${esc(ex.source)}</a>` : esc(ex.source)}</i></div></td></tr>`; }).join("")}
    </tbody></table></div>
    <div class="carte"><h2>Les agréments à connaître</h2><table><tbody>${AGREMENTS.map(a => `<tr><td><b>${esc(a.nom)}</b><div class="note">${esc(a.delivrePar)}</div></td><td class="note">${esc(a.note)}</td><td><button class="btn petit" data-lien="${esc(a.lien)}">Ouvrir la liste officielle</button></td></tr>`).join("")}</tbody></table></div>
    <div class="carte"><h2>Qui fait quoi</h2><table><tbody>${(D.organismes || []).filter(o => o.type === "officiel").map(o => `<tr><td><b>${esc(o.nom)}</b></td><td class="note">${esc(o.role || "")}</td><td>${o.site ? `<button class="btn petit" data-lien="${esc(o.site)}">Site</button>` : ""}</td></tr>`).join("")}</tbody></table></div>`;
  } else {
    z.innerHTML = `<div class="encart">Ces mesures peuvent être faites par l'équipe sur le chantier. Elles sont valables pour le suivi interne et, pour les stations collectives, pour le pH, la température et le débit de l'autosurveillance. Les autres paramètres (DBO5, DCO, MES, azote, phosphore, bactériologie, métaux…) passent par un laboratoire.</div>
    <div class="carte"><table><thead><tr><th>Mesure</th><th>Matériel et bonnes pratiques</th></tr></thead><tbody>${MATERIEL_TERRAIN.map(m => `<tr><td><b>${esc(m.nom)}</b></td><td>${esc(m.materiel)}</td></tr>`).join("")}</tbody></table>
    <h3>Pour un prélèvement envoyé au laboratoire</h3>
    <ul class="note" style="line-height:1.7"><li>Demander au laboratoire les flacons adaptés (certains contiennent un conservateur) et le délai maximal avant analyse.</li>
    <li>Bactériologie : flacon stérile, ne pas toucher l'intérieur, glacière à 4 °C, livraison au labo sous 24 h (souvent sous 8 h).</li>
    <li>Eaux usées : prélèvement moyen sur 24 h (préleveur automatique) pour un bilan réglementaire ; prélèvement ponctuel seulement pour un suivi indicatif.</li>
    <li>Noter sur la fiche : heure, météo des jours précédents, aspect de l'eau, état de l'ouvrage. Les champs « Préleveur » et « Commentaire » de la saisie servent à ça.</li></ul></div>`;
  }
  $$("[data-lien]", z).forEach(a => a.onclick = (e) => { e.preventDefault(); e.stopPropagation(); if (a.dataset.lien) window.aquasol.ouvrirLien(a.dataset.lien); });
};
function editerOrganisme(id) {
  const ex = id ? organisme(id) : null;
  const o = ex ? clone(ex) : { id: "org_" + uid(), nom: "", type: "labo", role: "", adresse: "", ville: "", tel: "", email: "", site: "", contact: "", tarifs: "", delais: "", notes: "", agrements: [], domaines: [], favori: false };
  const a = (aid) => (o.agrements || []).find(x => x.id === aid) || {};
  modale(`<h2>${ex ? esc(ex.nom) : "Nouveau laboratoire ou organisme"}</h2>
    <div class="grille g2">
      <label class="champ" style="grid-column: span 2">Nom *<input id="o-nom" value="${esc(o.nom)}"></label>
      <label class="champ">Type<select id="o-type">${Object.entries(TYPES_ORG).map(([v, l]) => `<option value="${v}" ${o.type === v ? "selected" : ""}>${l}</option>`).join("")}</select></label>
      <label class="case" style="align-self:end"><input type="checkbox" id="o-fav" ${o.favori ? "checked" : ""}> Laboratoire habituel (★)</label>
      <label class="champ" style="grid-column: span 2">Rôle / spécialités<textarea id="o-role">${esc(o.role)}</textarea></label>
      <label class="champ">Adresse<input id="o-adr" value="${esc(o.adresse)}"></label>
      <label class="champ">Ville<input id="o-ville" value="${esc(o.ville)}"></label>
      <label class="champ">Téléphone<input id="o-tel" value="${esc(o.tel)}"></label>
      <label class="champ">E-mail<input id="o-mail" value="${esc(o.email)}"></label>
      <label class="champ">Site internet<input id="o-site" value="${esc(o.site)}" placeholder="https://"></label>
      <label class="champ">Contact<input id="o-contact" value="${esc(o.contact)}"></label>
      <label class="champ">Tarifs<input id="o-tarifs" value="${esc(o.tarifs)}" placeholder="ex. bilan ANC 95 € HT"></label>
      <label class="champ">Délais / passage des coursiers<input id="o-delais" value="${esc(o.delais)}"></label>
    </div>
    <h3>Agréments et accréditations</h3>
    <p class="note">Coche ce que possède l'organisme, puis note la date à laquelle tu l'as vérifié sur le site officiel. AquaSol te rappellera de revérifier.</p>
    <table><tbody>${AGREMENTS.map(g => `<tr><td><label class="case"><input type="checkbox" data-ag="${g.id}" ${a(g.id).id ? "checked" : ""}> ${esc(g.nom)}</label></td>
      <td><input class="inp" data-agn="${g.id}" value="${esc(a(g.id).numero || "")}" placeholder="n° d'agrément" style="width:130px;text-align:left"></td>
      <td><input class="inp" type="date" data-agd="${g.id}" value="${esc(a(g.id).dateVerif || "")}" style="width:150px" title="Date de vérification"></td>
      <td><input class="inp" type="date" data-agf="${g.id}" value="${esc(a(g.id).finValidite || "")}" style="width:150px" title="Fin de validité"></td>
      <td><button class="btn petit" data-ouv="${esc(g.lien)}">Vérifier</button></td></tr>`).join("")}</tbody></table>
    <p class="note">Colonnes : numéro, date de vérification, fin de validité (si connue).</p>
    <h3>Analyses réalisées</h3>
    <div class="grille g2">${D.profils.map(p => `<label class="case"><input type="checkbox" data-dom="${p.id}" ${(o.domaines || []).includes(p.id) ? "checked" : ""}> ${esc(p.nom.split(" — ")[0])} <span class="note">${esc(p.nom.split(" — ").slice(1).join(" — "))}</span></label>`).join("")}</div>
    <label class="champ" style="margin-top:10px">Notes<textarea id="o-notes">${esc(o.notes)}</textarea></label>
    <div class="pied">${ex ? '<button class="btn danger" id="o-suppr">Supprimer</button>' : ""}${o.site ? `<button class="btn" id="o-ouvsite">Site</button>` : ""}<span style="flex:1"></span><button class="btn" data-fermer>Annuler</button><button class="btn prim" id="o-ok">Enregistrer</button></div>`,
  (m, fermer) => {
    $$("[data-ouv]", m).forEach(b => b.onclick = () => window.aquasol.ouvrirLien(b.dataset.ouv));
    $("#o-ouvsite", m) && ($("#o-ouvsite", m).onclick = () => window.aquasol.ouvrirLien(o.site));
    $("#o-ok", m).onclick = () => {
      const v = (q) => $(q, m).value.trim();
      if (!v("#o-nom")) return toast("Donne un nom.");
      Object.assign(o, { nom: v("#o-nom"), type: v("#o-type"), favori: $("#o-fav", m).checked, role: $("#o-role", m).value.trim(), adresse: v("#o-adr"), ville: v("#o-ville"), tel: v("#o-tel"), email: v("#o-mail"), site: v("#o-site"), contact: v("#o-contact"), tarifs: v("#o-tarifs"), delais: v("#o-delais"), notes: $("#o-notes", m).value });
      o.agrements = $$("[data-ag]", m).filter(x => x.checked).map(x => { const g = x.dataset.ag; return { id: g, numero: $(`[data-agn="${g}"]`, m).value.trim(), dateVerif: $(`[data-agd="${g}"]`, m).value, finValidite: $(`[data-agf="${g}"]`, m).value }; });
      o.domaines = $$("[data-dom]", m).filter(x => x.checked).map(x => x.dataset.dom);
      if (o.agrements.some(x => x.dateVerif)) delete o.aVerifier;
      if (ex) Object.assign(ex, o); else D.organismes.push(o);
      sauver(); fermer(); aller("organismes", { onglet: "annuaire" }); toast("Fiche enregistrée.");
    };
    ex && ($("#o-suppr", m).onclick = async () => {
      if (!(await confirmer(`Supprimer « ${ex.nom} » de l'annuaire ? Les analyses déjà saisies gardent le nom du laboratoire.`))) return;
      D.organismes = D.organismes.filter(x => x.id !== ex.id); sauver(); aller("organismes");
    });
  });
}

/* ============================================================
   Assistant IA (Gemini)
   ============================================================ */
const SYSTEME_IA = `Tu es l'assistant d'AquaSol, un logiciel de suivi d'analyses d'eau et de sol utilisé par un chef de chantier spécialisé en phyto-épuration (filtres plantés de roseaux, filières Aquatiris, InphytO), bassins et aménagements extérieurs, en France.
Réponds toujours en français, de façon claire, concrète et structurée (titres courts, listes), sans jargon inutile.
Appuie-toi sur la réglementation française (arrêtés ANC, arrêté du 21 juillet 2015, arrêté du 11 janvier 2007, ISDI…) et sur les seuils fournis dans les données, qui priment.
Quand des valeurs sont hors norme, donne les causes probables côté ouvrage (colmatage, surcharge hydraulique ou organique, court-circuit, défaut d'alimentation par bâchées, végétation, eaux parasites, prélèvement mal réalisé…) et des actions de terrain prioritaires.
Signale clairement tes incertitudes. Rappelle brièvement si besoin que ton avis ne remplace pas le laboratoire, le SPANC ou le service police de l'eau.`;

async function appelGemini(parties, opts = {}) {
  if (!WEB && !R().geminiKey) { allerReglagesIA(); return { erreur: "Ajoute d'abord ta clé API Gemini dans Réglages." }; }
  return await window.aquasol.gemini({ cle: R().geminiKey, modele: R().geminiModel, parties, json: !!opts.json, systeme: opts.systeme ?? SYSTEME_IA });
}
function allerReglagesIA() { aller("reglages"); setTimeout(() => $("#r-key")?.focus(), 100); toast("Renseigne ta clé API Gemini pour utiliser l'assistant.", 4000); }
function miseEnForme(t) {
  let h = esc(t);
  h = h.replace(/^#{1,4}\s*(.+)$/gm, "<h4>$1</h4>").replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/^\s*[\*\-]\s+/gm, "• ");
  return h;
}
function resumeCampagne(cp) {
  const ev = evaluerCampagne(cp);
  const params = cp.parametres || profil(cp.profilId)?.parametres || [];
  return params.filter(p => cp.valeurs?.[p.code]).map(p => {
    const v = cp.valeurs[p.code]; const r = ev.details[p.code];
    return `- ${p.nom} (${p.code}) : ${v.entree ? `entrée ${v.entree} / ` : ""}sortie ${v.sortie ?? "—"} ${p.unite} | seuils : mini ${p.min ?? "—"}, maxi ${p.max ?? "—"}${p.rendementMin ? `, rendement mini ${p.rendementMin} % (${p.logique === "ou" ? "OU" : "ET"})` : ""}${r.rendement !== null ? ` | rendement ${fmt(r.rendement, 1)} %` : ""} | statut : ${LIB_ST[r.statut] || r.statut}`;
  }).join("\n");
}
function contexteChantier(ch, nbCamp = 8) {
  const t = typeOuvrage(ch.typeOuvrage);
  const lignes = [`Chantier : ${ch.nom} — ${ch.commune || ""} — ${t.nom}${ch.eh ? `, ${ch.eh} EH` : ""}. Mise en service : ${dateLocale(ch.miseEnService)}.`];
  if (ch.notes) lignes.push("Notes : " + ch.notes);
  for (const pt of ch.points || []) {
    const pr = profil(pt.profilId); const e = echeancePoint(ch, pt);
    if (pr?.exigence) lignes.push(`Exigence pour le laboratoire : ${LIB_NIVEAU[pr.exigence.niveau]} — ${pr.exigence.texte}`);
    lignes.push(`\nPoint « ${pt.nom} » — analyse : ${pr?.nom || "?"} (source : ${pr?.source || ""}). Prochaine échéance : ${e ? dateLocale(e.date) + " (" + e.etatLib + ", " + e.motif + ")" : "aucune"}.`);
    for (const cp of (nbCamp ? campagnesPoint(pt.id).slice(-nbCamp) : [])) lignes.push(`Campagne du ${dateLocale(cp.date)} (labo ${cp.labo || "?"}${controleLabo(cp) ? " — " + controleLabo(cp).msg : ""}) — ${LIB_ST[evaluerCampagne(cp).statut]}${cp.commentaire ? ` — observations : ${cp.commentaire}` : ""}\n${resumeCampagne(cp)}`);
  }
  const sp = echeanceSpanc(ch); if (sp) lignes.push(`\nContrôle SPANC : dernier ${dateLocale(ch.dernierControleSpanc)}, prochain ${dateLocale(sp.date)}.`);
  return lignes.join("\n");
}
async function interpreterIA(cp, ex) {
  const ch = chantier(cp.chantierId); const pt = pointDe(ch, cp.pointId);
  const zone = $("#z-ia"); zone.hidden = false; $("#t-ia").innerHTML = `<span class="chargement">Analyse en cours par ${IA}</span>`;
  const precedentes = campagnesPoint(cp.pointId).filter(x => x.id !== cp.id && x.date < cp.date).slice(-3);
  const txt = `Interprète cette campagne d'analyses.
${contexteChantier(ch, 0)}
Point : ${pt?.nom}. Date du prélèvement : ${dateLocale(cp.date)}. Laboratoire : ${cp.labo || "?"}.
Observations terrain : ${cp.commentaire || "aucune"}.
Résultats :
${resumeCampagne(cp)}
${precedentes.length ? "\nCampagnes précédentes sur ce point :\n" + precedentes.map(x => `Le ${dateLocale(x.date)} :\n${resumeCampagne(x)}`).join("\n") : ""}

Structure ta réponse : 1) Bilan en une phrase, 2) Paramètres à surveiller et explication, 3) Causes probables, 4) Actions conseillées sur l'ouvrage, 5) Prochaine analyse conseillée.`;
  const r = await appelGemini([{ text: txt }]);
  if (r.erreur) { $("#t-ia").innerHTML = `<div class="encart danger">${esc(r.erreur)}</div>`; return; }
  cp.interpretationIA = r.texte; cp.interpretationIADate = auj();
  $("#t-ia").innerHTML = miseEnForme(r.texte);
  if (ex) { ex.interpretationIA = r.texte; ex.interpretationIADate = auj(); sauver(); toast("Interprétation enregistrée avec l'analyse."); }
  else toast("Interprétation prête : elle sera gardée à l'enregistrement.");
}
async function importerPdfIA(cp, rendre) {
  const pr = profil(cp.profilId);
  if (!pr) return avertir("Choisis d'abord un point de prélèvement.");
  const f = await window.aquasol.ouvrirPdf(); if (!f) return;
  if (f.erreur) return avertir(f.erreur);
  const fermer = modale(`<h2>✨ Lecture du rapport « ${esc(f.nom)} »</h2><p class="chargement">${IA} lit le PDF et repère les valeurs</p>`);
  const consigne = `Voici un rapport d'analyses de laboratoire (PDF). Extrais les résultats correspondant aux paramètres ci-dessous.
Paramètres attendus (code — nom — unité attendue) :
${cp.parametres.map(p => `${p.code} — ${p.nom} — ${p.unite}`).join("\n")}
${pr.rendement ? "Le rapport peut contenir un échantillon d'ENTRÉE (eaux brutes) et un échantillon de SORTIE (eaux traitées) : range-les dans « entree » et « sortie »." : "Mets la valeur dans « sortie »."}
Règles : garde les valeurs telles que le labo les écrit (ex. \"<5\", \"12,3\"), convertis dans l'unité attendue si l'unité diffère et indique-le dans « remarques ». N'invente aucune valeur : un paramètre absent ne doit pas apparaître.
Réponds UNIQUEMENT en JSON : {"date":"AAAA-MM-JJ ou null (date de prélèvement)","laboratoire":"","rapport":"numéro du rapport","preleveur":"","valeurs":{"CODE":{"entree":"","sortie":""}},"autres":"autres paramètres présents non demandés (texte court)","remarques":""}`;
  const r = await appelGemini([{ inline_data: { mime_type: "application/pdf", data: f.base64 } }, { text: consigne }], { json: true, systeme: "Tu extrais des données de rapports de laboratoire d'analyses d'eau et de sol avec une grande rigueur. Tu ne devines jamais une valeur absente." });
  if (r.erreur) { fermer(); return avertir(r.erreur); }
  let j; try { j = JSON.parse(r.texte.replace(/^```json\s*|```$/g, "")); } catch { fermer(); return avertir(`La réponse de ${IA} n'est pas exploitable. Réessaie ou saisis les valeurs à la main.`); }
  const vals = j.valeurs || {};
  const lignes = cp.parametres.filter(p => vals[p.code] && (vals[p.code].sortie || vals[p.code].entree));
  modale(`<h2>✨ Valeurs trouvées dans « ${esc(f.nom)} »</h2>
    <p>Vérifie avant d'appliquer — les valeurs déjà saisies seront remplacées.</p>
    <div class="grille g4"><div><span class="note">Date</span><br><b>${dateLocale(j.date)}</b></div><div><span class="note">Laboratoire</span><br><b>${esc(j.laboratoire || "—")}</b></div><div><span class="note">N° rapport</span><br><b>${esc(j.rapport || "—")}</b></div><div><span class="note">Préleveur</span><br><b>${esc(j.preleveur || "—")}</b></div></div>
    <table style="margin-top:12px"><thead><tr><th>Paramètre</th>${pr.rendement ? '<th class="num">Entrée</th>' : ""}<th class="num">${pr.rendement ? "Sortie" : "Valeur"}</th><th>Unité</th></tr></thead><tbody>
    ${lignes.map(p => `<tr><td>${esc(p.nom)}</td>${pr.rendement ? `<td class="num">${esc(vals[p.code].entree || "")}</td>` : ""}<td class="num">${esc(vals[p.code].sortie || "")}</td><td>${esc(p.unite)}</td></tr>`).join("") || `<tr><td colspan="4" class="vide-msg">Aucun paramètre reconnu.</td></tr>`}</tbody></table>
    ${j.remarques ? `<div class="encart">${esc(j.remarques)}</div>` : ""}${j.autres ? `<p class="note">Autres paramètres présents : ${esc(j.autres)}</p>` : ""}
    <p class="note">${lignes.length} valeur(s) reconnue(s) sur ${cp.parametres.length} paramètres.</p>
    <div class="pied"><button class="btn" data-fermer>Annuler</button><button class="btn prim" id="i-ok" ${lignes.length ? "" : "disabled"}>Appliquer</button></div>`,
  (m, f2) => {
    $("#i-ok", m).onclick = () => {
      for (const p of lignes) cp.valeurs[p.code] = { entree: vals[p.code].entree || "", sortie: vals[p.code].sortie || "" };
      if (j.date && /^\d{4}-\d{2}-\d{2}$/.test(j.date)) cp.date = j.date;
      if (j.laboratoire) cp.labo = j.laboratoire; if (j.rapport) cp.rapport = j.rapport; if (j.preleveur) cp.preleveur = j.preleveur;
      cp.pdfSource = f.nom;
      f2(); rendre(); toast("Valeurs importées : vérifie puis enregistre.", 4000);
    };
  });
}
async function resumeHebdoIA() {
  const z = $("#resume-ia");
  z.innerHTML = `<div class="carte"><h2>✨ Résumé de la semaine</h2><p class="chargement">${IA} prépare le planning</p></div>`;
  const ech = toutesEcheances().filter(e => e.jours <= 45 && iaPermise(chantier(e.chantierId)));
  const hors = D.campagnes.filter(cp => evaluerCampagne(cp).statut === "hors" && ecartJours(cp.date, auj()) <= 120 && iaPermise(chantier(cp.chantierId)));
  const txt = `Nous sommes le ${dateLocale(auj())}. Prépare un résumé de planification des prélèvements pour un chef de chantier.
Échéances en retard ou dans les 45 prochains jours :
${ech.map(e => `- ${dateLocale(e.date)} (${e.etatLib}) : ${e.chantierNom}${chantier(e.chantierId)?.commune ? " à " + chantier(e.chantierId).commune : ""} — ${e.pointNom} — ${e.profilNom} — ${e.motif}`).join("\n") || "aucune"}
Résultats hors norme récents :
${hors.map(cp => `- ${dateLocale(cp.date)} ${chantier(cp.chantierId)?.nom} : ${(cp.parametres || []).filter(p => evaluerCampagne(cp).details[p.code]?.statut === "hors").map(p => p.nom + " " + cp.valeurs[p.code].sortie + " " + p.unite).join(", ")}`).join("\n") || "aucun"}
Donne : 1) les priorités de la semaine, 2) une proposition de regroupement des prélèvements par secteur géographique pour limiter les trajets, 3) les points de vigilance. Reste court (15 lignes max).`;
  const r = await appelGemini([{ text: txt }]);
  z.innerHTML = `<div class="carte"><div class="entete" style="margin-bottom:4px"><h2>✨ Résumé de la semaine</h2><button class="btn petit" id="f-res">Fermer</button></div>${r.erreur ? `<div class="encart danger">${esc(r.erreur)}</div>` : `<div class="ia-texte">${miseEnForme(r.texte)}</div>`}</div>`;
  $("#f-res").onclick = () => (z.innerHTML = "");
}

VUES.ia = (c, params) => {
  const choix = D.chantiers.filter(ch => iaPermise(ch));
  const cid = params.chantierId ?? choix[0]?.id ?? "";
  const ch = chantier(cid);
  const cle = cid || "_general";
  const hist = (chatIA[cle] = chatIA[cle] || []);
  c.innerHTML = `<div class="entete"><div><h1>✨ Assistant IA ${IA}</h1><p class="sous">Pose tes questions sur un chantier, ses résultats ou la réglementation.</p></div></div>
  ${!R().iaGlobale ? `<div class="encart attention">L'assistant IA est désactivé dans les Réglages.</div>` : !WEB && !R().geminiKey ? `<div class="encart attention">Aucune clé API Gemini enregistrée. <a href="#" id="go-r">Ajouter la clé dans les Réglages</a>.</div>` : ""}
  <div class="carte"><div class="ligne-flex"><label class="champ">Sujet<select id="ia-ch"><option value="">Question générale (sans données de chantier)</option>${choix.map(x => `<option value="${x.id}" ${x.id === cid ? "selected" : ""}>${esc(x.nom)}</option>`).join("")}</select></label></div>
  <div class="actions" style="margin-top:10px">${ch ? `<button class="btn petit" data-q="Fais un bilan global de ce chantier : état de fonctionnement, évolution des résultats et points faibles.">Bilan du chantier</button>
    <button class="btn petit" data-q="Quels paramètres dois-je surveiller en priorité et pourquoi ?">Que surveiller ?</button>
    <button class="btn petit" data-q="Propose un plan d'entretien de l'ouvrage pour les 12 prochains mois en tenant compte des résultats.">Plan d'entretien</button>
    <button class="btn petit" data-q="Rédige un court compte rendu clair pour le client sur les derniers résultats d'analyse.">Compte rendu client</button>` :
    `<button class="btn petit" data-q="Quelles analyses sont obligatoires pour un assainissement non collectif en phyto-épuration et à quelle fréquence ?">Obligations ANC</button>
    <button class="btn petit" data-q="Comment bien réaliser un prélèvement d'eau en sortie de filtre planté pour une analyse fiable ?">Bien prélever</button>
    <button class="btn petit" data-q="Quelles analyses faire sur des terres excavées avant de les évacuer en ISDI ?">Terres excavées</button>
    <button class="btn petit" data-q="Pour chaque type d'analyse (ANC, station collective, puits, bassin, terres excavées), qu'est-ce que l'entreprise peut mesurer elle-même et qu'est-ce qui doit passer par un laboratoire agréé ou accrédité ?">Qui fait quoi ?</button>`}</div></div>
  <div class="carte"><div class="chat" id="chat">${hist.length ? hist.map(m => `<div class="bulle ${m.role === "user" ? "moi" : "ia"}">${m.role === "user" ? esc(m.texte) : miseEnForme(m.texte)}</div>`).join("") : `<div class="vide-msg">Pose ta première question.</div>`}</div>
    <div class="ligne-flex" style="margin-top:12px"><textarea class="inp" id="ia-q" rows="2" placeholder="Ta question…" style="flex:6"></textarea><button class="btn ia" id="ia-go" style="flex:1" ${iaPermise() ? "" : "disabled"}>Envoyer</button></div>
    ${hist.length ? '<a href="#" id="ia-raz" class="note">Effacer la conversation</a>' : ""}
    <p class="note">${ch ? `Les données de ce chantier (résultats, normes, échéances) sont envoyées à ${WEB ? "Claude" : "Google Gemini"} avec ta question.` : "Aucune donnée de chantier n'est envoyée."}</p></div>`;
  $("#go-r", c) && ($("#go-r", c).onclick = (e) => { e.preventDefault(); allerReglagesIA(); });
  $("#ia-ch", c).onchange = (e) => aller("ia", { chantierId: e.target.value });
  const envoyer = async (q) => {
    q = (q || "").trim(); if (!q) return;
    hist.push({ role: "user", texte: q });
    aller("ia", { chantierId: cid });
    $("#chat").insertAdjacentHTML("beforeend", `<div class="bulle ia chargement" id="attente">Réflexion</div>`); $("#chat").scrollTop = 1e9;
    const contenus = hist.slice(-10).map(m => m.texte);
    const prompt = (ch ? `Données du chantier :\n${contexteChantier(ch)}\n\n` : "") + (hist.length > 1 ? "Conversation précédente :\n" + hist.slice(-9, -1).map(m => (m.role === "user" ? "Question : " : "Réponse : ") + m.texte).join("\n") + "\n\n" : "") + "Question : " + q;
    void contenus;
    const r = await appelGemini([{ text: prompt }]);
    hist.push({ role: "ia", texte: r.erreur ? "⚠️ " + r.erreur : r.texte });
    if (vueCourante === "ia") aller("ia", { chantierId: cid });
    setTimeout(() => { const ch2 = $("#chat"); if (ch2) ch2.scrollTop = 1e9; }, 30);
  };
  $("#ia-go", c).onclick = () => envoyer($("#ia-q", c).value);
  $("#ia-q", c).onkeydown = (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); envoyer(e.target.value); } };
  $$("[data-q]", c).forEach(b => b.onclick = () => envoyer(b.dataset.q));
  $("#ia-raz", c) && ($("#ia-raz", c).onclick = (e) => { e.preventDefault(); chatIA[cle] = []; aller("ia", { chantierId: cid }); });
  const chat = $("#chat", c); chat.scrollTop = 1e9;
};

/* ============================================================
   Vue : réglages
   ============================================================ */
VUES.reglages = async (c) => {
  const r = R();
  const infos = await window.aquasol.infos();
  c.innerHTML = `<div class="entete"><div><h1>Réglages</h1></div></div>
  <div class="grille g2">
  <div class="carte"><h2>Alertes</h2><div class="grille g2">
    <label class="champ">Alerte orange avant l'échéance (jours)<input type="number" min="1" id="r-alerte" value="${r.alerteJours}"></label>
    <label class="champ">Contre-analyse après un hors norme (jours)<input type="number" min="1" id="r-contre" value="${r.contreDelaiJours}"></label>
    <label class="champ">« Proche du seuil » à moins de (%)<input type="number" min="0" max="50" id="r-pct" value="${r.seuilOrangePct}"></label>
    <label class="champ">Proposer d'espacer après N campagnes conformes<input type="number" min="2" id="r-esp" value="${r.nbConformesEspacement}"></label>
    <label class="champ">Terres excavées : analyse avant évacuation (jours)<input type="number" min="1" id="r-evac" value="${r.delaiEvacuationJours}"></label>
  </div></div>
  <div class="carte"><h2>✨ Assistant IA ${IA}</h2>
    <label class="case"><input type="checkbox" id="r-ia" ${r.iaGlobale ? "checked" : ""}> Activer l'assistant IA</label>
    ${WEB ? `<p class="note" style="margin-top:10px">Sur la page Claude, l'assistant utilise Claude directement : aucune clé à saisir. La première utilisation demande ton autorisation.</p>
    <input type="hidden" id="r-key" value="${esc(r.geminiKey)}"><input type="hidden" id="r-mod" value="${esc(r.geminiModel)}">` : `
    <label class="champ" style="margin-top:10px">Clé API Gemini<input type="password" id="r-key" value="${esc(r.geminiKey)}" placeholder="AIza…"></label>
    <p class="note">Clé gratuite à créer sur <a href="#" id="l-studio">aistudio.google.com/apikey</a> avec un compte Google. Elle reste sur cet ordinateur (dans le fichier de données).</p>
    <label class="champ">Modèle<input id="r-mod" value="${esc(r.geminiModel)}" list="l-mod"><datalist id="l-mod"><option value="gemini-2.5-flash"><option value="gemini-2.5-pro"><option value="gemini-2.5-flash-lite"></datalist></label>`}
    <div class="actions" style="margin-top:10px"><button class="btn" id="r-test">Tester la connexion</button><span id="r-test-res" class="note"></span></div></div>
  ${WEB ? `<div class="carte"><h2>Données de la page</h2>
    <p class="note">Les données sont enregistrées en ligne avec cette page Claude : tu les retrouves sur le téléphone, la tablette ou un autre ordinateur, sans rien installer.</p>
    <p class="note">Pour passer à la version installée (Mac / PC) ou inversement : « Exporter une sauvegarde » d'un côté, puis « Restaurer une sauvegarde » de l'autre. Le format est le même.</p>
    <div class="actions"><button class="btn" id="r-recharger">↻ Recharger les données</button></div></div>` : `<div class="carte"><h2>Données et synchronisation Mac / PC</h2>
    <p class="note">Fichier actuel : <code>${esc(infos.chemin)}</code></p>
    <p class="note">Pour retrouver les mêmes données sur le Mac et le PC, place le fichier dans un dossier iCloud Drive, OneDrive ou Google Drive, et choisis ce même dossier sur chaque ordinateur. N'ouvre AquaSol que sur un ordinateur à la fois.</p>
    <div class="actions"><button class="btn" id="r-dos">📁 Choisir un dossier partagé</button><button class="btn" id="r-def">Revenir au dossier local</button><button class="btn" id="r-sauv">Ouvrir les sauvegardes automatiques</button></div></div>`}
  <div class="carte"><h2>Sauvegarde et rapport</h2>
    <label class="champ">En-tête des rapports PDF<input id="r-ent" value="${esc(r.entreprise)}"></label>
    <div class="actions" style="margin-top:12px"><button class="btn" id="r-exp">⬇️ Exporter une sauvegarde</button><button class="btn" id="r-imp">⬆️ Restaurer une sauvegarde</button><button class="btn" id="r-ex">Charger des exemples</button></div>
    <p class="note" style="margin-top:14px">AquaSol ${esc(infos.version)} — normes ${esc(D.normesVersion || NORMES_VERSION)}. Les seuils sont fournis à titre de référence : vérifie les textes en vigueur et les prescriptions de ton arrêté préfectoral.</p></div>
  </div>
  <div class="actions"><button class="btn prim" id="r-ok">💾 Enregistrer les réglages</button></div>`;
  const lire = () => {
    r.alerteJours = Number($("#r-alerte").value) || 30; r.contreDelaiJours = Number($("#r-contre").value) || 21; r.seuilOrangePct = Number($("#r-pct").value) || 0;
    r.nbConformesEspacement = Number($("#r-esp").value) || 3; r.delaiEvacuationJours = Number($("#r-evac").value) || 15;
    r.iaGlobale = $("#r-ia").checked; r.geminiKey = $("#r-key").value.trim(); r.geminiModel = $("#r-mod").value.trim() || "gemini-2.5-flash"; r.entreprise = $("#r-ent").value;
  };
  $("#r-ok").onclick = () => { lire(); sauver(); majPastilles(); toast("Réglages enregistrés."); };
  $("#l-studio") && ($("#l-studio").onclick = (e) => { e.preventDefault(); window.aquasol.ouvrirLien("https://aistudio.google.com/apikey"); });
  $("#r-test").onclick = async () => {
    lire(); sauver(); $("#r-test-res").textContent = "Test en cours…";
    const res = await appelGemini([{ text: "Réponds seulement : « Connexion OK »." }], { systeme: "" });
    $("#r-test-res").textContent = res.erreur ? "❌ " + res.erreur : "✅ " + res.texte.trim();
  };
  $("#r-recharger") && ($("#r-recharger").onclick = async () => { const ch = await window.aquasol.charger(); if (ch.donnees) D = migrer(ch.donnees); aller("reglages"); toast("Données rechargées."); });
  if (!WEB) {
  $("#r-dos").onclick = async () => {
    const res = await window.aquasol.choisirDossier(); if (!res) return;
    if (res.action === "existant") { const ch = await window.aquasol.charger(); if (ch.donnees) { D = migrer(ch.donnees); toast("Données du dossier partagé chargées."); } }
    else toast("Données copiées dans le dossier partagé.");
    await window.aquasol.enregistrer(D); aller("reglages");
  };
  $("#r-def").onclick = async () => { await window.aquasol.dossierParDefaut(); const ch = await window.aquasol.charger(); if (ch.donnees) D = migrer(ch.donnees); aller("reglages"); toast("Dossier local utilisé."); };
  $("#r-sauv").onclick = () => window.aquasol.ouvrirSauvegardes();
  }
  $("#r-exp").onclick = async () => { const f = await window.aquasol.sauverFichier({ nom: `AquaSol-sauvegarde-${auj()}.json`, contenu: JSON.stringify(D, null, 1), filtres: [{ name: "Sauvegarde AquaSol", extensions: ["json"] }] }); if (f) toast("Sauvegarde exportée."); };
  $("#r-imp").onclick = async () => {
    const f = await window.aquasol.ouvrirTexte({ filtres: [{ name: "Sauvegarde AquaSol", extensions: ["json"] }] }); if (!f) return;
    let d; try { d = JSON.parse(f.contenu); } catch { return avertir("Fichier illisible."); }
    if (!d.chantiers || !d.campagnes) return avertir("Ce fichier n'est pas une sauvegarde AquaSol.");
    if (!(await confirmer(`Remplacer les données actuelles par « ${f.nom} » (${d.chantiers.length} chantiers, ${d.campagnes.length} analyses) ?`))) return;
    D = migrer(d); sauver(); aller("tableau"); toast("Sauvegarde restaurée.");
  };
  $("#r-ex").onclick = chargerExemples;
};

/* ============================================================
   Exports
   ============================================================ */
async function exporterIcs() {
  const ech = toutesEcheances().filter(e => e.jours >= -365);
  if (!ech.length) return avertir("Aucune échéance à exporter.");
  const pliage = (s) => s.replace(/[\\;,]/g, m => "\\" + m).replace(/\n/g, "\\n");
  const stamp = new Date().toISOString().replace(/[-:]/g, "").slice(0, 15) + "Z";
  const ev = ech.map(e => {
    const ch = chantier(e.chantierId);
    const d = (e.date < auj() ? auj() : e.date).replace(/-/g, ""); const fin = ajoutJours(e.date < auj() ? auj() : e.date, 1).replace(/-/g, "");
    return ["BEGIN:VEVENT", `UID:aquasol-${e.chantierId}-${e.pointId || "spanc"}@aquasol`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${d}`, `DTEND;VALUE=DATE:${fin}`,
      `SUMMARY:${pliage(`${e.type === "controle" ? "Contrôle SPANC" : "Prélèvement"} — ${e.chantierNom} (${e.pointNom})`)}`,
      `DESCRIPTION:${pliage(`${e.profilNom}\n${e.motif}${e.etat === "retard" ? "\nEN RETARD (date prévue " + dateLocale(e.date) + ")" : ""}`)}`,
      ch?.commune ? `LOCATION:${pliage([ch.adresse, ch.commune].filter(Boolean).join(", "))}` : null,
      "BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:Analyse à prévoir", "TRIGGER:-P7D", "END:VALARM", "END:VEVENT"].filter(Boolean).join("\r\n");
  });
  const ics = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//AquaSol//FR", "CALSCALE:GREGORIAN", "X-WR-CALNAME:AquaSol — analyses", ...ev, "END:VCALENDAR"].join("\r\n");
  const f = await window.aquasol.sauverFichier({ nom: `AquaSol-echeances-${auj()}.ics`, contenu: ics, filtres: [{ name: "Calendrier", extensions: ["ics"] }] });
  if (f) toast("Calendrier exporté : ouvre le fichier pour l'ajouter à ton agenda.", 4500);
}
async function exporterCsv(ch) {
  const lignes = [["Chantier", "Commune", "Point", "Analyse", "Date", "Laboratoire", "N° rapport", "Code", "Paramètre", "Unité", "Entrée", "Sortie / résultat", "Mini", "Maxi", "Rendement mini %", "Rendement %", "Statut"]];
  for (const cp of campagnesChantier(ch.id).reverse()) {
    const ev = evaluerCampagne(cp); const pt = pointDe(ch, cp.pointId);
    for (const p of cp.parametres || []) {
      const v = cp.valeurs?.[p.code]; if (!v) continue; const r = ev.details[p.code];
      lignes.push([ch.nom, ch.commune, pt?.nom, profil(cp.profilId)?.nom, dateLocale(cp.date), cp.labo, cp.rapport, p.code, p.nom, p.unite, v.entree ?? "", v.sortie ?? "",
        p.min ?? "", p.max ?? "", p.rendementMin ?? "", r.rendement !== null ? fmt(r.rendement, 1) : "", LIB_ST[r.statut] || r.statut]);
    }
  }
  const csv = lignes.map(l => l.map(x => { const s = String(x ?? "").replace(/\./g, (m, i, str) => /^\-?\d+\.\d+$/.test(str) ? "," : m); return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }).join(";")).join("\r\n");
  const f = await window.aquasol.sauverFichier({ nom: `AquaSol-${ch.nom.replace(/\s*—\s*/g, " - ").replace(/[^\w\- ]+/g, "")}-${auj()}.csv`, contenu: csv, bom: true, filtres: [{ name: "Excel (CSV)", extensions: ["csv"] }] });
  if (f) toast("Export Excel enregistré.");
}
async function rapportPdf(ch) {
  const t = typeOuvrage(ch.typeOuvrage);
  const coul = { ok: "#2e8b57", proche: "#d9822b", hors: "#c0392b", vide: "#888", info: "#1d6f8a" };
  const fond = { ok: "#e2f3e8", proche: "#fbeedd", hors: "#f9e1de", vide: "#eee", info: "#e3f0f4" };
  const badge = (st) => `<span style="background:${fond[st]};color:${coul[st]};padding:1px 7px;border-radius:9px;font-weight:600;font-size:10px">${LIB_ST[st] || st}</span>`;
  let corps = "";
  for (const pt of ch.points || []) {
    const pr = profil(pt.profilId); const camps = campagnesPoint(pt.id); const e = echeancePoint(ch, pt);
    const labos = [...new Set(camps.slice(-4).map(cp => cp.labo).filter(Boolean))];
    corps += `<h2>${esc(pt.nom)}</h2><p class="n">${esc(pr?.nom || "")} — ${esc(pr?.source || "")}${labos.length ? `<br>Laboratoire : ${esc(labos.join(", "))}` : ""}${pr?.exigence ? ` — ${esc(LIB_NIVEAU[pr.exigence.niveau])}` : ""}<br>Prochaine analyse : <b>${e ? dateLocale(e.date) : "—"}</b>${e ? ` (${esc(e.motif)})` : ""}</p>`;
    if (!camps.length) { corps += `<p class="n">Aucune analyse enregistrée.</p>`; continue; }
    const dern = camps.slice(-4).reverse();
    const params = (pr?.parametres || []).filter(p => dern.some(cp => cp.valeurs?.[p.code]));
    corps += `<table><thead><tr><th>Paramètre</th><th>Unité</th><th>Seuils</th>${dern.map(cp => `<th>${dateLocale(cp.date)}</th>`).join("")}</tr></thead><tbody>
      ${params.map(p => `<tr><td>${esc(p.nom)}</td><td>${esc(p.unite)}</td><td>${p.min ?? ""}${p.min !== null && p.min !== undefined && p.max !== null && p.max !== undefined ? " – " : ""}${p.max !== null && p.max !== undefined ? (p.min === null || p.min === undefined ? "≤ " : "") + p.max : ""}${p.rendementMin ? ` / rdt ≥ ${p.rendementMin} %` : ""}</td>
       ${dern.map(cp => { const v = cp.valeurs?.[p.code]; if (!v) return "<td></td>"; const pp = (cp.parametres || []).find(x => x.code === p.code) || p; const r = evaluerParam(pp, v);
         return `<td style="background:${fond[r.statut]};color:${coul[r.statut]};font-weight:600">${esc(v.sortie ?? "")}${r.rendement !== null ? `<div style="font-weight:400;font-size:9px">rdt ${fmt(r.rendement, 0)} %</div>` : ""}</td>`; }).join("")}</tr>`).join("")}
      <tr><td colspan="3"><b>Bilan</b></td>${dern.map(cp => `<td>${badge(evaluerCampagne(cp).statut)}</td>`).join("")}</tr></tbody></table>`;
    const interp = dern.find(cp => cp.interpretationIA);
    if (interp) corps += `<div class="ia"><b>Avis de l'assistant IA (${dateLocale(interp.date)}) :</b><div style="white-space:pre-wrap">${miseEnForme(interp.interpretationIA)}</div></div>`;
  }
  if (typeof window.blocPdfDonneesPubliques === "function") corps += window.blocPdfDonneesPubliques(ch);
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>
    body{font:11px/1.45 -apple-system,"Segoe UI",Arial,sans-serif;color:#1f2a26;margin:0}
    .ent{border-bottom:3px solid #1d6f8a;padding-bottom:8px;margin-bottom:12px;display:flex;justify-content:space-between}
    h1{font-size:18px;margin:0}h2{font-size:13px;margin:16px 0 2px;color:#1d6f8a}.n{color:#5d6a64;margin:0 0 6px}
    table{border-collapse:collapse;width:100%;margin-bottom:6px;page-break-inside:avoid}th,td{border:1px solid #d6ddd5;padding:3px 5px;text-align:left}th{background:#f1f4ef;font-size:10px}
    .ia{border-left:3px solid #8b5cf6;background:#f5f3fd;padding:6px 9px;margin:6px 0;font-size:10px}.ia h4{margin:4px 0 2px;font-size:10.5px}
    .pied{margin-top:16px;font-size:9px;color:#777;border-top:1px solid #ddd;padding-top:6px}</style></head><body>
    <div class="ent"><div><div style="color:#5d6a64">${esc(R().entreprise)}</div><h1>Rapport d'analyses — ${esc(ch.nom)}</h1>
      <div class="n">${esc([ch.client, ch.adresse, ch.commune].filter(Boolean).join(" · "))}<br>${esc(t.nom)}${ch.eh ? " — " + esc(ch.eh) + " EH" : ""} — mise en service : ${dateLocale(ch.miseEnService)}</div></div>
      <div style="text-align:right" class="n">Édité le ${dateLocale(auj())}<br>AquaSol</div></div>
    ${corps || "<p>Aucun point de prélèvement.</p>"}
    <div class="pied">Seuils de référence issus des textes cités, à confirmer avec les prescriptions applicables à l'ouvrage (arrêté préfectoral, SPANC, service police de l'eau). Couleurs : vert conforme, orange proche du seuil (±${R().seuilOrangePct} %), rouge hors norme.</div>
    </body></html>`;
  const f = await window.aquasol.pdfDepuisHtml({ nom: `Rapport-analyses-${ch.nom.replace(/\s*—\s*/g, " - ").replace(/[^\w\- ]+/g, "")}-${auj()}.pdf`, html });
  if (f) toast("Rapport PDF créé.");
}

/* ============================================================
   Exemples
   ============================================================ */
async function chargerExemples() {
  if (D.chantiers.some(c => c.exemple) && !(await confirmer("Des exemples sont déjà chargés. En ajouter d'autres ?"))) return;
  const m = (n) => ajoutMois(auj(), n);
  const mk = (ch, pt, date, valeurs, extra = {}) => D.campagnes.push({ id: uid(), chantierId: ch.id, pointId: pt.id, profilId: pt.profilId, date, labo: "Laboratoire Départemental d'Analyses des Bouches-du-Rhône (LDA13)", laboId: "org_lda13", preleveur: "Équipe chantier", rapport: "EX-" + Math.floor(Math.random() * 9000 + 1000), commentaire: "", valeurs, parametres: clone(profil(pt.profilId).parametres), ...extra });
  // 1. ANC phyto
  const c1 = { id: uid(), exemple: true, nom: "Exemple — Phyto ANC 5 EH", client: "Particulier (exemple)", commune: "Lambesc", typeOuvrage: "phyto_anc", eh: "5", miseEnService: m(-19), dernierControleSpanc: m(-19), spancAns: "8", iaActive: true, notes: "Filtre planté vertical + horizontal, alimentation par chasse.", points: [] };
  const p1 = { id: uid(), nom: "Sortie filtre (rejet)", profilId: "anc_rejet", actif: true };
  c1.points.push(p1); D.chantiers.push(c1);
  mk(c1, p1, m(-13), { MES: { entree: "310", sortie: "12" }, DBO5: { entree: "380", sortie: "9" }, DCO: { entree: "820", sortie: "61" }, NH4: { entree: "62", sortie: "4,1" }, PH: { sortie: "7,4" } });
  mk(c1, p1, ajoutJours(auj(), -10), { MES: { entree: "290", sortie: "41" }, DBO5: { entree: "410", sortie: "33" }, DCO: { entree: "900", sortie: "145" }, NH4: { entree: "70", sortie: "21" }, PH: { sortie: "7,1" } }, { commentaire: "Eau un peu trouble en sortie, dépôt sur le premier étage." });
  // 2. Collectif phyto
  const c2 = { id: uid(), exemple: true, nom: "Exemple — STEP filtres plantés 350 EH", client: "Commune (exemple)", commune: "Vauvenargues", typeOuvrage: "phyto_collectif", eh: "350", miseEnService: m(-40), iaActive: true, notes: "", points: [] };
  const p2 = { id: uid(), nom: "Entrée / sortie station", profilId: "collectif_rejet", actif: true };
  c2.points.push(p2); D.chantiers.push(c2);
  const eur = { labo: "Eurofins (réseau de laboratoires)", laboId: "org_eurofins" };
  mk(c2, p2, m(-35), { DBO5: { entree: "420", sortie: "18" }, DCO: { entree: "950", sortie: "95" }, MES: { entree: "380", sortie: "15" }, PH: { sortie: "7,6" } }, eur);
  mk(c2, p2, m(-23), { DBO5: { entree: "350", sortie: "42" }, DCO: { entree: "880", sortie: "160" }, MES: { entree: "300", sortie: "28" }, PH: { sortie: "7,3" } }, eur);
  // 3. Baignade
  const c3 = { id: uid(), exemple: true, nom: "Exemple — Bassin de baignade naturel", client: "Villa (exemple)", commune: "Aix-en-Provence", typeOuvrage: "baignade", miseEnService: m(-16), iaActive: true, notes: "", points: [] };
  const p3 = { id: uid(), nom: "Zone de baignade", profilId: "baignade", actif: true };
  c3.points.push(p3); D.chantiers.push(c3);
  const ete = new Date().getFullYear() - (new Date().getMonth() < 5 ? 1 : 0);
  mk(c3, p3, `${ete}-06-15`, { ECOLI: { sortie: "85" }, ENTERO: { sortie: "30" }, PH: { sortie: "7,9" }, TRANSP: { sortie: "1,8" } });
  mk(c3, p3, `${ete}-07-17`, { ECOLI: { sortie: "940" }, ENTERO: { sortie: "190" }, PH: { sortie: "8,2" }, TRANSP: { sortie: "1,2" } });
  mk(c3, p3, `${ete}-08-20`, { ECOLI: { sortie: "120" }, ENTERO: { sortie: "45" }, PH: { sortie: "8,0" }, TRANSP: { sortie: "1,5" } });
  // 4. Puits + terres
  const c4 = { id: uid(), exemple: true, nom: "Exemple — Terrassement lotissement", client: "Promoteur (exemple)", commune: "Venelles", typeOuvrage: "terrassement", iaActive: true, notes: "", points: [] };
  const p4 = { id: uid(), nom: "Terres de déblai lot 3", profilId: "terres_isdi", actif: true, dateEvacuation: ajoutJours(auj(), 25) };
  c4.points.push(p4); D.chantiers.push(c4);
  sauver(); aller("tableau"); toast("4 chantiers d'exemple chargés (supprimables à tout moment).", 4000);
}

/* ============================================================
   Démarrage
   ============================================================ */
function migrer(d) {
  const v = donneesVierges();
  d.profils = d.profils || v.profils; d.typesOuvrage = d.typesOuvrage || v.typesOuvrage;
  d.reglages = { ...v.reglages, ...(d.reglages || {}) };
  d.chantiers = d.chantiers || []; d.campagnes = d.campagnes || [];
  for (const p of PROFILS_DEFAUT) if (!d.profils.find(x => x.id === p.id)) d.profils.push(clone(p));
  for (const t of TYPES_OUVRAGE_DEFAUT) if (!d.typesOuvrage.find(x => x.id === t.id)) d.typesOuvrage.push(clone(t));
  if (!d.organismes) d.organismes = clone(ORGANISMES_DEFAUT);
  for (const p of d.profils) if (!p.exigence && EXIGENCES_DEFAUT[p.id]) p.exigence = clone(EXIGENCES_DEFAUT[p.id]);
  for (const cp of d.campagnes) if (!cp.parametres) cp.parametres = clone(d.profils.find(p => p.id === cp.profilId)?.parametres || []);
  return d;
}
async function demarrer() {
  const r = await window.aquasol.charger();
  CHEMIN = r.chemin;
  if (r.erreur) avertir(r.erreur + "\nUne sauvegarde automatique se trouve dans Réglages → Ouvrir les sauvegardes.");
  D = r.donnees ? migrer(r.donnees) : donneesVierges();
  if (!r.donnees && !r.erreur && !WEB) await window.aquasol.enregistrer(D);
  $$("#menu button").forEach(b => b.onclick = () => aller(b.dataset.vue));
  $("#pied-barre").textContent = `Normes ${D.normesVersion || NORMES_VERSION}`;
  aller("tableau");
  const e = toutesEcheances(); const nr = e.filter(x => x.etat === "retard").length, na = e.filter(x => x.etat === "afaire").length;
  if (nr || na) window.aquasol.notifier({ titre: "AquaSol — analyses à prévoir", texte: [nr ? `${nr} en retard` : "", na ? `${na} à faire sous ${R().alerteJours} jours` : ""].filter(Boolean).join(", ") });
}
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("#modale-fond").hidden) { $("#modale-fond").hidden = true; } });
// demarrer() est appelé par evo/demarrage.js, après le chargement de tous les modules
