// AquaSol 2.1 — données de référence et outils communs : rôles, matériel, codes SANDRE, statistiques
"use strict";

/* ---------- Rôles ---------- */
const ROLES = {
  preleveur: { nom: "Préleveur", droits: ["saisir"] },
  valideur: { nom: "Valideur", droits: ["saisir", "valider", "documents"] },
  admin: { nom: "Responsable", droits: ["saisir", "valider", "documents", "normes", "supprimer", "reglages", "factures"] }
};
let ROLE_COURANT = null; // fixé au démarrage quand des utilisateurs sont déclarés
function utilisateursDeclares() { return (D?.reglages?.utilisateurs || []).filter(u => u.nom); }
function peut(droit) {
  if (!utilisateursDeclares().length) return true; // pas de rôles déclarés : tout le monde peut tout
  const r = ROLES[ROLE_COURANT] || ROLES.preleveur;
  return r.droits.includes(droit);
}
async function hacher(texte) {
  try { const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("aquasol|" + texte)); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, "0")).join(""); }
  catch { return "x" + String(texte).split("").reverse().join(""); }
}

/* ---------- Matériel de mesure ---------- */
const TYPES_MATERIEL = [
  { id: "ph", nom: "pH-mètre", jours: 7, conseil: "Étalonnage 2 points (pH 4 et 7, ou 7 et 10) avant chaque tournée ; noter les lots des solutions tampons." },
  { id: "cond", nom: "Conductimètre", jours: 30, conseil: "Étalonnage avec une solution étalon (ex. 1 413 µS/cm) ; vérifier la compensation à 25 °C." },
  { id: "oxy", nom: "Oxymètre", jours: 30, conseil: "Étalonnage à l'air saturé en eau ; contrôle de la membrane ou du capuchon optique." },
  { id: "thermo", nom: "Thermomètre (glacière, eau)", jours: 365, conseil: "Vérification annuelle contre un thermomètre de référence." },
  { id: "preleveur", nom: "Préleveur automatique", jours: 365, conseil: "Contrôle des volumes prélevés, de l'étanchéité et de la réfrigération (4 °C)." },
  { id: "debit", nom: "Débitmètre / compteur", jours: 365, conseil: "Vérification de la mesure (empotement, jaugeage) au moins une fois par an." },
  { id: "autre", nom: "Autre appareil", jours: 180, conseil: "" }
];
const typeMateriel = (id) => TYPES_MATERIEL.find(t => t.id === id) || TYPES_MATERIEL[TYPES_MATERIEL.length - 1];
function etatMateriel(m, aDate) {
  const ref = aDate || auj();
  const et = (m.historique || []).filter(h => h.type === "etalonnage" || h.type === "verification").sort((a, b) => b.date.localeCompare(a.date));
  const der = et.find(h => h.date <= ref);
  if (!der) return { st: "hors", lib: "Jamais étalonné", dernier: null, prochain: null };
  if (der.conforme === false) return { st: "hors", lib: `Non conforme le ${dateLocale(der.date)}`, dernier: der.date, prochain: null };
  const prochain = ajoutJours(der.date, Number(m.frequenceJours || typeMateriel(m.type).jours));
  const n = ecartJours(ref, prochain);
  if (n < 0) return { st: "hors", lib: `Étalonnage dépassé depuis ${-n} j`, dernier: der.date, prochain };
  if (n <= 3) return { st: "proche", lib: `À refaire sous ${n} j`, dernier: der.date, prochain };
  return { st: "ok", lib: `Valable jusqu'au ${dateLocale(prochain)}`, dernier: der.date, prochain };
}

/* ---------- Codes SANDRE des paramètres (échanges EDILABO) ---------- */
// Codes repris de l'avis sur les limites de quantification (agrément des laboratoires) ; les autres par la nomenclature SANDRE.
const CODES_SANDRE = {
  1313: "DBO5", 1314: "DCO", 1305: "MES", 1319: "NTK", 1335: "NH4", 1340: "NO3", 1339: "NO2", 1350: "PT", 1433: "PO4",
  1841: "COT", 1337: "CL", 1338: "SO4", 7073: "F", 1369: "AS", 1382: "PB", 1388: "CD", 1386: "NI", 1392: "CU", 1389: "CR",
  1383: "ZN", 1387: "HG", 1393: "FE", 1394: "MN", 1370: "AL", 1376: "SB", 1385: "SE", 7007: "HCT",
  1302: "PH", 1301: "TEMP", 1303: "COND", 1311: "O2", 1312: "SATO2", 1295: "TURB", 1449: "ECOLI", 1447: "COLI", 6455: "ENTERO"
};
const SANDRE_PAR_CODE = Object.fromEntries(Object.entries(CODES_SANDRE).map(([k, v]) => [v, k]));

/* ---------- Statistiques ---------- */
function statsSerie(vals) {
  const v = vals.filter(x => x !== null && x !== undefined && isFinite(x)).slice().sort((a, b) => a - b);
  const n = v.length; if (!n) return null;
  const moy = v.reduce((a, b) => a + b, 0) / n;
  const et = n > 1 ? Math.sqrt(v.reduce((s, x) => s + (x - moy) ** 2, 0) / (n - 1)) : 0;
  const q = (p) => { if (n === 1) return v[0]; const pos = (n - 1) * p, i = Math.floor(pos); return v[i] + (v[Math.min(i + 1, n - 1)] - v[i]) * (pos - i); };
  const pos = v.filter(x => x > 0);
  const geo = pos.length ? Math.pow(10, pos.reduce((s, x) => s + Math.log10(x), 0) / pos.length) : null;
  return { n, min: v[0], max: v[n - 1], moy, mediane: q(0.5), ecartType: et, p90: q(0.9), p95: q(0.95), geo };
}
// Test de tendance de Mann-Kendall + pente de Sen (par an)
function mannKendall(points) {
  const p = points.filter(x => x && isFinite(x.y)).sort((a, b) => a.t - b.t);
  const n = p.length; if (n < 4) return { n, texte: "Trop peu de valeurs (4 minimum) pour tester une tendance." };
  let S = 0; const pentes = [];
  for (let i = 0; i < n - 1; i++) for (let j = i + 1; j < n; j++) {
    S += Math.sign(p[j].y - p[i].y);
    const dt = (p[j].t - p[i].t) / (365.25 * 864e5); if (dt > 0) pentes.push((p[j].y - p[i].y) / dt);
  }
  const groupes = {}; for (const x of p) groupes[x.y] = (groupes[x.y] || 0) + 1;
  let varS = n * (n - 1) * (2 * n + 5);
  for (const g of Object.values(groupes)) if (g > 1) varS -= g * (g - 1) * (2 * g + 5);
  varS /= 18;
  const z = S > 0 ? (S - 1) / Math.sqrt(varS) : S < 0 ? (S + 1) / Math.sqrt(varS) : 0;
  const phi = (x) => { const t = 1 / (1 + 0.2316419 * Math.abs(x)); const d = 0.3989423 * Math.exp(-x * x / 2); const pr = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274)))); return x > 0 ? 1 - pr : pr; };
  const pval = 2 * (1 - phi(Math.abs(z)));
  pentes.sort((a, b) => a - b);
  const sen = pentes.length ? (pentes.length % 2 ? pentes[(pentes.length - 1) / 2] : (pentes[pentes.length / 2 - 1] + pentes[pentes.length / 2]) / 2) : 0;
  const sig = pval < 0.05;
  return { n, S, z, p: pval, sen, significatif: sig, sens: S > 0 ? "hausse" : S < 0 ? "baisse" : "stable",
    texte: sig ? `Tendance à la ${S > 0 ? "hausse" : "baisse"} statistiquement significative (Mann-Kendall, p = ${fmt(pval, 3)}), environ ${fmt(sen)} par an (pente de Sen).` : `Pas de tendance statistiquement significative (Mann-Kendall, p = ${fmt(pval, 2)}).` };
}
// Classement des eaux de baignade (directive 2006/7/CE, eaux intérieures), sur les 4 dernières saisons
function classementBaignade(pt) {
  const camps = campagnesPoint(pt.id);
  const anneeMax = camps.length ? Number(camps[camps.length - 1].date.slice(0, 4)) : Number(auj().slice(0, 4));
  const retenues = camps.filter(c => Number(c.date.slice(0, 4)) > anneeMax - 4);
  const serie = (code) => retenues.map(c => lireValeur(c.valeurs?.[code]?.sortie)).filter(Boolean).map(r => Math.max(r.val, 1));
  const ec = serie("ECOLI"), ie = serie("ENTERO");
  if (ec.length < 2 || ie.length < 2) return null;
  const perc = (l) => { const lg = l.map(Math.log10); const m = lg.reduce((a, b) => a + b, 0) / lg.length; const s = Math.sqrt(lg.reduce((a, x) => a + (x - m) ** 2, 0) / (lg.length - 1)); return { p95: Math.pow(10, m + 1.65 * s), p90: Math.pow(10, m + 1.282 * s) }; };
  const e = perc(ec), i = perc(ie);
  let classe, st;
  if (e.p95 <= 500 && i.p95 <= 200) { classe = "Excellente"; st = "ok"; }
  else if (e.p95 <= 1000 && i.p95 <= 400) { classe = "Bonne"; st = "ok"; }
  else if (e.p90 <= 900 && i.p90 <= 330) { classe = "Suffisante"; st = "proche"; }
  else { classe = "Insuffisante"; st = "hors"; }
  const saisons = new Set(retenues.map(c => c.date.slice(0, 4))).size;
  return { classe, st, ec: e, ie: i, n: Math.min(ec.length, ie.length), saisons, officiel: Math.min(ec.length, ie.length) >= 16 };
}
