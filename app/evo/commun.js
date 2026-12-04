// AquaSol — outils communs aux évolutions (calculs, contrôles, tendances, flux, fichiers, documents)
"use strict";

/* ---------- Utilisateur et horodatage ---------- */
function utilisateur() {
  try { const n = localStorage.getItem("aquasol-utilisateur"); if (n) return n; } catch {}
  return (D && D.reglages && D.reglages.utilisateur) || "Utilisateur";
}
function definirUtilisateur(nom) { try { localStorage.setItem("aquasol-utilisateur", nom); } catch {} if (!WEB) D.reglages.utilisateur = nom; }
const maintenant = () => new Date().toISOString();
function dateHeure(iso) { if (!iso) return "—"; const d = new Date(iso); return d.toLocaleDateString("fr-FR") + " " + d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }); }
const nomFichier = (s) => String(s || "").replace(/\s*—\s*/g, " - ").replace(/[^\w\- ]+/g, "").trim().slice(0, 80) || "AquaSol";
const typeJournal = (id) => TYPES_JOURNAL.find(t => t.id === id) || { id, nom: id, section: "acte" };

/* ---------- Étapes de validation d'une analyse ---------- */
const ETAPES = { saisi: { nom: "Saisi", st: "vide" }, verifie: { nom: "Vérifié", st: "proche" }, valide: { nom: "Validé", st: "ok" } };
function etapeBadge(cp) {
  if (!cp.valeurs || !Object.keys(cp.valeurs).length) {
    const f = cp.flacons || [];
    if (f.some(x => x.etat === "recu")) return `<span class="st prevu">Au labo</span>`;
    if (f.some(x => x.etat === "envoye")) return `<span class="st prevu">Envoyé</span>`;
    return `<span class="st vide">Prélevé</span>`;
  }
  const e = ETAPES[cp.statut || "saisi"] || ETAPES.saisi;
  return `<span class="st ${e.st === "proche" ? "prevu" : e.st}">${e.nom}</span>`;
}
function ajouterHistorique(cp, action, details) {
  (cp.historique = cp.historique || []).push({ quand: maintenant(), qui: utilisateur(), action, details: details || [] });
}
function differences(avant, apres) {
  const d = [];
  const champs = [["date", "Date"], ["labo", "Laboratoire"], ["rapport", "N° de rapport"], ["preleveur", "Préleveur"], ["debit", "Débit"], ["cout", "Coût"]];
  for (const [k, lib] of champs) if (String(avant[k] ?? "") !== String(apres[k] ?? "")) d.push(`${lib} : « ${avant[k] ?? ""} » → « ${apres[k] ?? ""} »`);
  const codes = new Set([...Object.keys(avant.valeurs || {}), ...Object.keys(apres.valeurs || {})]);
  for (const code of codes) for (const k of ["entree", "sortie"]) {
    const a = String(avant.valeurs?.[code]?.[k] ?? ""), b = String(apres.valeurs?.[code]?.[k] ?? "");
    if (a !== b && !(apres.valeurs?.[code]?.calc?.[k])) d.push(`${code} ${k === "entree" ? "entrée" : "sortie"} : « ${a} » → « ${b} »`);
  }
  return d;
}

/* ---------- Paramètres calculés (formules) ---------- */
// Formule : codes de paramètres, nombres, + - * / et parenthèses. Exemple : "NTK + NO3*14/62".
// Un code suivi de « ? » est facultatif (compté 0 s'il n'est pas mesuré) : "NTK + NO3*14/62 + NO2?*14/46"
function evaluerFormule(formule, lireCode) {
  const jetons = String(formule).match(/\s*([A-Za-z_][A-Za-z0-9_]*\??|\d+(?:[.,]\d+)?|[-+*/()])\s*/g);
  if (!jetons || jetons.join("").replace(/\s/g, "") !== String(formule).replace(/\s/g, "")) return { erreur: "formule invalide" };
  const t = jetons.map(x => x.trim());
  let i = 0, manquant = null, tousInf = true, unInf = false;
  const prim = () => {
    const j = t[i++];
    if (j === "(") { const v = expr(); if (t[i++] !== ")") throw new Error("parenthèse"); return v; }
    if (j === "-") return -prim();
    if (/^\d/.test(j)) return parseFloat(j.replace(",", "."));
    if (/^[A-Za-z_]/.test(j)) { const opt = j.endsWith("?"); const code = j.replace("?", "").toUpperCase(); const r = lireCode(code); if (!r) { if (opt) return 0; manquant = code; return NaN; } if (r.inf) unInf = true; else tousInf = false; return r.val; }
    throw new Error("jeton");
  };
  const terme = () => { let v = prim(); while (t[i] === "*" || t[i] === "/") { const op = t[i++]; const w = prim(); v = op === "*" ? v * w : v / w; } return v; };
  const expr = () => { let v = terme(); while (t[i] === "+" || t[i] === "-") { const op = t[i++]; const w = terme(); v = op === "+" ? v + w : v - w; } return v; };
  try {
    const v = expr();
    if (i !== t.length) return { erreur: "formule invalide" };
    if (manquant) return { manquant };
    if (!isFinite(v)) return { erreur: "calcul impossible" };
    return { val: v, inf: unInf && tousInf, approx: unInf && !tousInf };
  } catch { return { erreur: "formule invalide" }; }
}
function calculerParametres(cp) {
  const params = cp.parametres || [];
  cp.valeurs = cp.valeurs || {};
  for (const p of params) {
    if (!p.formule) continue;
    for (const k of ["entree", "sortie"]) {
      const v = cp.valeurs[p.code] || {};
      const manuel = String(v[k] ?? "").trim() && !(v.calc && v.calc[k]);
      if (manuel) continue;
      const r = evaluerFormule(p.formule, (code) => lireValeur(cp.valeurs[code]?.[k]));
      const cible = (cp.valeurs[p.code] = cp.valeurs[p.code] || {});
      if (r.val !== undefined) {
        cible[k] = (r.inf ? "<" : "") + fmt(r.val, 2).replace(/ /g, "");
        cible.calc = { ...(cible.calc || {}), [k]: true };
      } else if (cible.calc && cible.calc[k]) {
        delete cible[k]; delete cible.calc[k];
      }
      if (!cible.entree && !cible.sortie) delete cp.valeurs[p.code];
    }
  }
}

/* ---------- Contrôles de saisie ---------- */
const LIMITES_PHYSIQUES = { PH: [0, 14], TEMP: [-5, 50], SATO2: [0, 300], O2: [0, 25], TRANSP: [0, 30] };
function controlesSaisie(cp) {
  const bloquants = [], alertes = [];
  const params = cp.parametres || [];
  const nomDe = (code) => params.find(p => p.code === code)?.nom || code;
  const val = (code, k) => { const r = lireValeur(cp.valeurs?.[code]?.[k]); return r && !r.inf ? r.val : null; };
  for (const p of params) for (const k of ["entree", "sortie"]) {
    const brut = cp.valeurs?.[p.code]?.[k];
    if (brut === undefined || String(brut).trim() === "") continue;
    const r = lireValeur(brut);
    const ech = k === "entree" ? " (entrée)" : "";
    if (!r) { bloquants.push(`${p.nom}${ech} : « ${brut} » n'est pas un nombre lisible.`); continue; }
    const lim = LIMITES_PHYSIQUES[p.code];
    if (lim && (r.val < lim[0] || r.val > lim[1])) bloquants.push(`${p.nom}${ech} : ${brut} est impossible (doit être entre ${lim[0]} et ${lim[1]}).`);
    else if (!lim && p.unite === "%" && r.val > 100) bloquants.push(`${p.nom}${ech} : ${brut} % dépasse 100 %.`);
    else if (r.val < 0 && p.code !== "TEMP") bloquants.push(`${p.nom}${ech} : une valeur négative est impossible.`);
  }
  const prof = profil(cp.profilId);
  if (prof?.rendement) for (const code of ["DBO5", "DCO", "MES", "NTK", "NGL", "PT"]) {
    const e = val(code, "entree"), s = val(code, "sortie");
    if (e !== null && s !== null && s > e) alertes.push(`${nomDe(code)} : la sortie (${fmt(s)}) est plus chargée que l'entrée (${fmt(e)}). Échantillons inversés ou prélèvement à vérifier.`);
  }
  for (const k of ["entree", "sortie"]) {
    const lib = k === "entree" ? " en entrée" : (prof?.rendement ? " en sortie" : "");
    const dbo = val("DBO5", k), dco = val("DCO", k);
    if (dbo !== null && dco !== null && dbo > dco * 1.05) alertes.push(`DBO5${lib} (${fmt(dbo)}) supérieure à la DCO (${fmt(dco)}) : impossible chimiquement, vérifie une inversion ou une unité.`);
    const nh4 = val("NH4", k), ntk = val("NTK", k);
    if (nh4 !== null && ntk !== null && nh4 * 14 / 18 > ntk * 1.1) alertes.push(`Ammonium${lib} (${fmt(nh4)} mg NH4/L, soit ${fmt(nh4 * 14 / 18)} mg N/L) supérieur à l'azote Kjeldahl (${fmt(ntk)}) : vérifie l'unité (NH4 ou N-NH4).`);
    const ngl = val("NGL", k);
    if (ngl !== null && ntk !== null && ntk > ngl * 1.05 && !cp.valeurs?.NGL?.calc?.[k]) alertes.push(`Azote Kjeldahl${lib} supérieur à l'azote global : incohérent.`);
    const ec = val("ECOLI", k), co = val("COLI", k);
    if (ec !== null && co !== null && ec > co) alertes.push(`E. coli${lib} supérieur aux coliformes totaux : incohérent.`);
  }
  const dboE = val("DBO5", "entree"), dcoE = val("DCO", "entree");
  if (dboE && dcoE && (dcoE / dboE > 4 || dcoE / dboE < 1.5)) alertes.push(`Rapport DCO/DBO5 en entrée de ${fmt(dcoE / dboE, 1)} : effluent inhabituel pour des eaux usées domestiques (2 à 3 en général). Eaux parasites, rejet non domestique ou erreur ?`);
  const hist = campagnesPoint(cp.pointId).filter(x => x.id !== cp.id && x.id !== cp.duplicataDe);
  for (const p of params) {
    const s = val(p.code, "sortie"); if (s === null || s === 0) continue;
    const prec = hist.map(x => lireValeur(x.valeurs?.[p.code]?.sortie)).filter(r => r && !r.inf && r.val > 0).map(r => r.val);
    if (prec.length >= 2) {
      const moy = prec.reduce((a, b) => a + b, 0) / prec.length;
      if (s > moy * 10 || s < moy / 10) alertes.push(`${p.nom} : ${fmt(s)} est ${s > moy ? "plus de 10 fois supérieur" : "plus de 10 fois inférieur"} à la moyenne de ce point (${fmt(moy)}). Erreur d'unité ou de virgule ?`);
    }
  }
  return { bloquants, alertes };
}

/* ---------- Duplicata : écart entre deux résultats ---------- */
function ecartsDuplicata(cp) {
  const orig = D.campagnes.find(x => x.id === cp.duplicataDe); if (!orig) return [];
  const l = [];
  for (const p of cp.parametres || []) for (const k of ["entree", "sortie"]) {
    const a = lireValeur(orig.valeurs?.[p.code]?.[k]), b = lireValeur(cp.valeurs?.[p.code]?.[k]);
    if (!a || !b || a.inf || b.inf) continue;
    const m = (a.val + b.val) / 2; if (!m) continue;
    const e = Math.abs(a.val - b.val) / m * 100;
    l.push({ nom: p.nom + (k === "entree" ? " (entrée)" : ""), a: a.val, b: b.val, ecart: e, alerte: e > 20 });
  }
  return l;
}

/* ---------- Débit, flux et charge ---------- */
function fluxCampagne(cp) {
  const ch = chantier(cp.chantierId);
  const debit = nombre(cp.debit) ?? lireValeur(cp.valeurs?.DEBIT?.sortie)?.val ?? null;
  if (!debit) return null;
  const r = { debit, flux: [], ehOrga: null, tauxOrga: null, tauxHydro: null };
  for (const code of ["DBO5", "DCO", "MES", "NTK", "NGL", "PT"]) {
    const p = (cp.parametres || []).find(x => x.code === code); if (!p) continue;
    const e = lireValeur(cp.valeurs?.[code]?.entree), s = lireValeur(cp.valeurs?.[code]?.sortie);
    if (!e && !s) continue;
    r.flux.push({ code, nom: p.nom, entree: e ? e.val * debit / 1000 : null, sortie: s ? s.val * debit / 1000 : null });
  }
  const dbo = r.flux.find(f => f.code === "DBO5");
  const eh = nombre(ch?.eh);
  if (dbo && dbo.entree !== null) { r.ehOrga = dbo.entree * 1000 / (R().gDBO5EH || 60); if (eh) r.tauxOrga = r.ehOrga / eh * 100; }
  if (eh) r.tauxHydro = debit * 1000 / (eh * (R().volumeEH || 150)) * 100;
  return r;
}

/* ---------- Tendances (dégradation même si conforme) ---------- */
function tendancesPoint(ch, pt) {
  const camps = campagnesPoint(pt.id);
  const pr = profil(pt.profilId); if (!pr || camps.length < 3) return [];
  const l = [];
  for (const p of pr.parametres) {
    const serie = camps.map(cp => ({ date: cp.date, r: lireValeur(cp.valeurs?.[p.code]?.sortie) })).filter(x => x.r && !x.r.inf).slice(-4);
    if (serie.length >= 3) {
      const v = serie.map(x => x.r.val); const n = v.length;
      const trois = v.slice(-3);
      if (p.max !== null && p.max !== undefined && p.max > 0) {
        const hausse = trois[0] < trois[1] && trois[1] < trois[2];
        const pente = (v[n - 1] - v[0]) / (n - 1);
        const projete = v[n - 1] + pente;
        if (hausse && v[n - 1] <= p.max && (v[n - 1] >= p.max * 0.6 || projete > p.max))
          l.push({ ch, pt, p, sens: "hausse", valeurs: serie, risque: projete > p.max, texte: `${p.nom} augmente depuis 3 campagnes (${trois.map(x => fmt(x)).join(" → ")} ${p.unite}, maxi ${fmt(p.max)})${projete > p.max ? " : dépassement probable à la prochaine campagne" : ""}.` });
      }
      if ((p.max === null || p.max === undefined) && p.min !== null && p.min !== undefined) {
        const baisse = trois[0] > trois[1] && trois[1] > trois[2];
        if (baisse && v[n - 1] >= p.min && v[n - 1] <= p.min * 1.4)
          l.push({ ch, pt, p, sens: "baisse", valeurs: serie, risque: true, texte: `${p.nom} baisse depuis 3 campagnes (${trois.map(x => fmt(x)).join(" → ")} ${p.unite}, mini ${fmt(p.min)}).` });
      }
    }
    if (p.rendementMin && pr.rendement) {
      const rd = camps.map(cp => evaluerParam(p, cp.valeurs?.[p.code] || {}).rendement).filter(x => x !== null && x !== undefined).slice(-3);
      if (rd.length === 3 && rd[0] > rd[1] && rd[1] > rd[2] && rd[2] < p.rendementMin + 15)
        l.push({ ch, pt, p, sens: "rendement", risque: rd[2] < p.rendementMin + 5, texte: `Rendement ${p.nom} en baisse (${rd.map(x => fmt(x, 0) + " %").join(" → ")}, mini ${p.rendementMin} %).` });
    }
  }
  return l;
}
function toutesTendances() {
  const l = [];
  for (const ch of D.chantiers.filter(x => !x.archive)) for (const pt of ch.points || []) l.push(...tendancesPoint(ch, pt));
  return l.sort((a, b) => (b.risque ? 1 : 0) - (a.risque ? 1 : 0));
}

/* ---------- Coûts ---------- */
function coutCampagne(cp) { return nombre(cp.cout) ?? null; }
function coutEstime(profilId) {
  const reels = D.campagnes.filter(c => c.profilId === profilId && coutCampagne(c) !== null).slice(-6).map(coutCampagne);
  if (reels.length) return reels.reduce((a, b) => a + b, 0) / reels.length;
  return nombre(profil(profilId)?.coutIndicatif) ?? 0;
}
const euros = (n) => n === null || n === undefined || isNaN(n) ? "—" : Number(n).toLocaleString("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });

/* ---------- Carnet d'entretien ---------- */
function journal(ch) { return (ch.journal = ch.journal || []); }
function tachesOuvertes() {
  const l = [];
  for (const ch of D.chantiers.filter(x => !x.archive)) for (const j of ch.journal || []) if (j.fait === false) l.push({ ch, j });
  return l.sort((a, b) => String(a.j.prevuLe || "9999").localeCompare(String(b.j.prevuLe || "9999")));
}
function editerJournal(ch, jid, apres, preRempli) {
  const ex = jid ? journal(ch).find(x => x.id === jid) : null;
  const j = ex ? clone(ex) : { id: uid(), date: auj(), type: "entretien", texte: "", qui: utilisateur(), fait: true, prevuLe: "", ...(preRempli || {}) };
  modale(`<h2>${ex ? "Modifier l'entrée" : "Carnet d'entretien — nouvelle entrée"}</h2>
    <div class="grille g2">
      <label class="champ">Type<select id="j-type">${TYPES_JOURNAL.map(t => `<option value="${t.id}" ${t.id === j.type ? "selected" : ""}>${esc(t.nom)}</option>`).join("")}</select></label>
      <label class="champ">État<select id="j-fait"><option value="1" ${j.fait !== false ? "selected" : ""}>Fait</option><option value="0" ${j.fait === false ? "selected" : ""}>À faire (action prévue)</option></select></label>
      <label class="champ">Date de réalisation<input type="date" id="j-date" value="${esc(j.date || "")}"></label>
      <label class="champ">Prévu pour le (si à faire)<input type="date" id="j-prevu" value="${esc(j.prevuLe || "")}"></label>
      <label class="champ">Intervenant<input id="j-qui" value="${esc(j.qui || "")}"></label>
      <label class="champ">Quantité / volume (boues, etc.)<input id="j-qte" value="${esc(j.quantite || "")}" placeholder="ex. 3 m³, filière de destination"></label>
    </div>
    <label class="champ" style="margin-top:10px">Description<textarea id="j-texte">${esc(j.texte || "")}</textarea></label>
    ${j.source === "ia" ? `<p class="note">✨ Action proposée par l'assistant IA${j.priorite ? ` — priorité ${esc(j.priorite)}` : ""}.</p>` : ""}
    <div class="pied">${ex ? '<button class="btn danger" id="j-suppr">Supprimer</button>' : ""}<span style="flex:1"></span><button class="btn" data-fermer>Annuler</button><button class="btn prim" id="j-ok">Enregistrer</button></div>`,
  (m, fermer) => {
    $("#j-ok", m).onclick = () => {
      Object.assign(j, { type: $("#j-type", m).value, fait: $("#j-fait", m).value === "1", date: $("#j-date", m).value, prevuLe: $("#j-prevu", m).value, qui: $("#j-qui", m).value.trim(), quantite: $("#j-qte", m).value.trim(), texte: $("#j-texte", m).value.trim() });
      if (!j.texte && j.type === "autre") return toast("Ajoute une description.");
      if (j.fait && !j.date) j.date = auj();
      if (ex) Object.assign(ex, j); else journal(ch).push(j);
      sauver(); fermer(); (apres || (() => aller("chantier", { id: ch.id })))();
    };
    ex && ($("#j-suppr", m).onclick = async () => { if (!(await confirmer("Supprimer cette entrée du carnet ?"))) return; ch.journal = journal(ch).filter(x => x.id !== ex.id); sauver(); (apres || (() => aller("chantier", { id: ch.id })))(); });
  });
}

/* ---------- Distances et tournées ---------- */
function distanceKm(a, b) {
  const la1 = nombre(a.lat), lo1 = nombre(a.lon), la2 = nombre(b.lat), lo2 = nombre(b.lon);
  if ([la1, lo1, la2, lo2].some(x => x === null)) return null;
  const r = Math.PI / 180, dLa = (la2 - la1) * r, dLo = (lo2 - lo1) * r;
  const h = Math.sin(dLa / 2) ** 2 + Math.cos(la1 * r) * Math.cos(la2 * r) * Math.sin(dLo / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(h));
}

/* ---------- Flacons ---------- */
function familleDe(p, prof) {
  if (prof?.categorie === "sol") return "sol";
  for (const [id, f] of Object.entries(FAMILLES_FLACONS)) if (f.codes.includes(p.code)) return id;
  return null;
}
function besoinsFlacons(prof, parametresSup) {
  if (!prof) return [];
  const terrain = new Set(prof.exigence?.terrain || []);
  const fam = new Map();
  for (const p of [...prof.parametres, ...(parametresSup || [])]) {
    if (p.formule || terrain.has(p.code) || ["DEBIT", "TEMP", "PH", "TRANSP"].includes(p.code)) continue;
    const f = familleDe(p, prof); if (!f) continue;
    if (!fam.has(f)) fam.set(f, []);
    fam.get(f).push(p.code);
  }
  const echantillons = prof.rendement ? ["entree", "sortie"] : ["sortie"];
  const l = [];
  for (const e of echantillons) for (const [f, codes] of fam) l.push({ echantillon: e, famille: f, codes });
  return l;
}
function libEchantillon(e, prof) { return prof?.rendement ? (e === "entree" ? "Entrée (eaux brutes)" : "Sortie (eaux traitées)") : "Échantillon"; }

/* ---------- QR codes ---------- */
function qrSvg(texte, taille) {
  try {
    qrcode.stringToBytes = qrcode.stringToBytesFuncs["UTF-8"];
    const q = qrcode(0, "M"); q.addData(texte); q.make();
    return q.createSvgTag({ cellSize: taille || 2, margin: 0, scalable: true });
  } catch (e) { return `<div style="font-size:9px">QR indisponible</div>`; }
}

/* ---------- Documents imprimables ---------- */
function docHtml(titre, corps, opts = {}) {
  const ch = opts.chantier;
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(titre)}</title><style>
    :root{--eau:#1d6f8a;--vert:#2e8b57;--orange:#d9822b;--rouge:#c0392b;--doux:#5d6a64;--ligne:#d6ddd5;--carte:#fff}
    body{font:11px/1.45 -apple-system,"Segoe UI",Arial,sans-serif;color:#1f2a26;margin:0}
    .ent{border-bottom:3px solid #1d6f8a;padding-bottom:8px;margin-bottom:12px;display:flex;justify-content:space-between;gap:12px}
    h1{font-size:18px;margin:0}h2{font-size:13.5px;margin:18px 0 4px;color:#1d6f8a;page-break-after:avoid}h3{font-size:11.5px;margin:12px 0 3px}
    .n{color:#5d6a64;margin:0 0 6px}p{margin:0 0 6px}
    table{border-collapse:collapse;width:100%;margin-bottom:8px}tr{page-break-inside:avoid}th,td{border:1px solid #d6ddd5;padding:3px 5px;text-align:left;vertical-align:top}th{background:#f1f4ef;font-size:10px}
    td.num,th.num{text-align:right;font-variant-numeric:tabular-nums}
    .ok{background:#e2f3e8;color:#2e8b57;font-weight:600}.proche{background:#fbeedd;color:#b86a1c;font-weight:600}.hors{background:#f9e1de;color:#c0392b;font-weight:600}
    .ia{border-left:3px solid #8b5cf6;background:#f5f3fd;padding:6px 9px;margin:6px 0}.ia h4{margin:4px 0 2px;font-size:11px}
    .encadre{border:1px solid #d6ddd5;padding:8px 10px;margin:8px 0}.sig{display:flex;gap:20px;margin-top:14px}.sig div{flex:1;border:1px solid #d6ddd5;height:60px;padding:4px;color:#5d6a64}
    .pied{margin-top:16px;font-size:9px;color:#777;border-top:1px solid #ddd;padding-top:6px}.saut{page-break-before:always}
    svg text{font-family:inherit}
    ${opts.css || ""}</style></head><body>
    ${opts.sansEntete ? "" : `<div class="ent"><div><div style="color:#5d6a64">${esc(R().entreprise)}${R().adresseEntreprise ? "<br>" + esc(R().adresseEntreprise) : ""}</div><h1>${esc(titre)}</h1>
      ${ch ? `<div class="n">${esc(ch.nom)} — ${esc([ch.client, ch.adresse, ch.commune].filter(Boolean).join(" · "))}<br>${esc(typeOuvrage(ch.typeOuvrage).nom)}${ch.eh ? " — " + esc(ch.eh) + " EH" : ""}${ch.miseEnService ? " — mise en service : " + dateLocale(ch.miseEnService) : ""}</div>` : ""}</div>
      <div style="text-align:right" class="n">Édité le ${dateLocale(auj())}<br>par ${esc(utilisateur())}</div></div>`}
    ${corps}
    ${opts.pied === false ? "" : `<div class="pied">${opts.pied || "Document établi avec AquaSol. Seuils de référence issus des textes cités, à confirmer avec les prescriptions applicables à l'ouvrage."}</div>`}
    </body></html>`;
}
async function exporterDoc(nom, html) {
  const f = await window.aquasol.pdfDepuisHtml({ nom: nomFichier(nom) + ".pdf", html });
  if (f && !WEB) toast("Document PDF créé.");
  return f;
}
const clsSt = (st) => ({ ok: "ok", proche: "proche", hors: "hors" }[st] || "");

/* ---------- Photos ---------- */
async function compresserImage(fichier, max = 1600, qualite = 0.72) {
  const url = URL.createObjectURL(fichier);
  try {
    const img = await new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = ko; i.src = url; });
    const k = Math.min(1, max / Math.max(img.width, img.height));
    const cv = document.createElement("canvas"); cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k);
    cv.getContext("2d").drawImage(img, 0, 0, cv.width, cv.height);
    const blob = await new Promise(r => cv.toBlob(r, "image/jpeg", qualite));
    const buf = new Uint8Array(await blob.arrayBuffer());
    let bin = ""; for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
    return { blob, base64: btoa(bin), ext: "jpg" };
  } finally { URL.revokeObjectURL(url); }
}
async function ajouterPhotos(fichiers) {
  const l = [];
  for (const f of fichiers) {
    if (!/^image\//.test(f.type)) continue;
    try {
      const c = await compresserImage(f);
      const r = await window.aquasol.sauverPhoto(c);
      if (r && r.ref) l.push({ ref: r.ref, url: r.url || null, nom: f.name, quand: maintenant() });
      else if (r && r.erreur) toast(r.erreur, 5000);
    } catch (e) { toast("Photo illisible : " + f.name); }
  }
  return l;
}
async function urlPhoto(ph) { return ph.url || await window.aquasol.lirePhoto(ph.ref); }
async function remplirPhotos(conteneur) {
  for (const img of $$("img[data-ref]", conteneur)) {
    const u = await urlPhoto({ ref: img.dataset.ref, url: img.dataset.url || null });
    if (u) img.src = u;
  }
}

/* ---------- Lecture de fichiers Excel (.xlsx) et CSV ---------- */
function base64VersOctets(b64) { const bin = atob(b64); const o = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) o[i] = bin.charCodeAt(i); return o; }
async function lireZip(octets) {
  const dv = new DataView(octets.buffer, octets.byteOffset, octets.byteLength);
  let fin = -1;
  for (let i = octets.length - 22; i >= Math.max(0, octets.length - 70000); i--) if (dv.getUint32(i, true) === 0x06054b50) { fin = i; break; }
  if (fin < 0) throw new Error("Ce fichier n'est pas un classeur Excel .xlsx valide.");
  const nb = dv.getUint16(fin + 10, true); let p = dv.getUint32(fin + 16, true);
  const fichiers = {};
  for (let n = 0; n < nb; n++) {
    if (dv.getUint32(p, true) !== 0x02014b50) break;
    const methode = dv.getUint16(p + 10, true), taille = dv.getUint32(p + 20, true);
    const ln = dv.getUint16(p + 28, true), le = dv.getUint16(p + 30, true), lc = dv.getUint16(p + 32, true);
    const local = dv.getUint32(p + 42, true);
    const nom = new TextDecoder().decode(octets.subarray(p + 46, p + 46 + ln));
    fichiers[nom] = { methode, taille, local };
    p += 46 + ln + le + lc;
  }
  return {
    noms: Object.keys(fichiers),
    async lire(nom) {
      const f = fichiers[nom]; if (!f) return null;
      const debut = f.local + 30 + dv.getUint16(f.local + 26, true) + dv.getUint16(f.local + 28, true);
      const brut = octets.subarray(debut, debut + f.taille);
      if (f.methode === 0) return new TextDecoder().decode(brut);
      const flux = new Blob([brut]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
      return await new Response(flux).text();
    }
  };
}
async function lireXlsx(octets) {
  const z = await lireZip(octets);
  const xml = (t) => new DOMParser().parseFromString(t, "application/xml");
  const partages = [];
  const ss = await z.lire("xl/sharedStrings.xml");
  if (ss) for (const si of xml(ss).getElementsByTagName("si")) partages.push([...si.getElementsByTagName("t")].map(t => t.textContent).join(""));
  let chemin = "xl/worksheets/sheet1.xml";
  const wb = await z.lire("xl/workbook.xml"), rels = await z.lire("xl/_rels/workbook.xml.rels");
  if (wb && rels) {
    const premiere = xml(wb).getElementsByTagName("sheet")[0];
    const rid = premiere && (premiere.getAttribute("r:id") || premiere.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "id"));
    for (const r of xml(rels).getElementsByTagName("Relationship")) if (r.getAttribute("Id") === rid) { const t = r.getAttribute("Target").replace(/^\//, ""); chemin = t.startsWith("xl/") ? t : "xl/" + t; }
  }
  const feuille = await z.lire(chemin) || await z.lire(z.noms.find(n => /^xl\/worksheets\/sheet\d+\.xml$/.test(n)));
  if (!feuille) throw new Error("Aucune feuille trouvée dans le classeur.");
  const colIndex = (ref) => { const l = ref.replace(/\d+/g, ""); let n = 0; for (const ch of l) n = n * 26 + (ch.charCodeAt(0) - 64); return n - 1; };
  const lignes = [];
  for (const row of xml(feuille).getElementsByTagName("row")) {
    const ligne = [];
    for (const c of row.getElementsByTagName("c")) {
      const t = c.getAttribute("t"); const v = c.getElementsByTagName("v")[0]?.textContent ?? "";
      let val = v;
      if (t === "s") val = partages[Number(v)] ?? "";
      else if (t === "inlineStr") val = [...c.getElementsByTagName("t")].map(x => x.textContent).join("");
      else if (t === "b") val = v === "1" ? "VRAI" : "FAUX";
      ligne[colIndex(c.getAttribute("r") || "A1")] = String(val).trim();
    }
    lignes.push(Array.from(ligne, x => x ?? ""));
  }
  return lignes.filter(l => l.some(x => x !== ""));
}
function lireCsv(texte) {
  const premieres = texte.split(/\r?\n/).slice(0, 10).join("\n");
  const sep = [";", "\t", ","].map(s => [s, (premieres.match(new RegExp(s === "\t" ? "\t" : "\\" + s, "g")) || []).length]).sort((a, b) => b[1] - a[1])[0][0];
  const lignes = []; let ligne = [], champ = "", guill = false;
  for (let i = 0; i < texte.length; i++) {
    const c = texte[i];
    if (guill) { if (c === '"' && texte[i + 1] === '"') { champ += '"'; i++; } else if (c === '"') guill = false; else champ += c; continue; }
    if (c === '"') guill = true;
    else if (c === sep) { ligne.push(champ.trim()); champ = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && texte[i + 1] === "\n") i++; ligne.push(champ.trim()); lignes.push(ligne); ligne = []; champ = ""; }
    else champ += c;
  }
  if (champ || ligne.length) { ligne.push(champ.trim()); lignes.push(ligne); }
  return lignes.filter(l => l.some(x => x !== ""));
}
async function lireTableur(f) {
  const o = base64VersOctets(f.base64);
  if (/\.xlsx$/i.test(f.nom) || (o[0] === 0x50 && o[1] === 0x4b)) return await lireXlsx(o);
  if (/\.xls$/i.test(f.nom)) throw new Error("L'ancien format .xls n'est pas lu : enregistre le fichier en .xlsx ou en .csv depuis Excel.");
  let t = new TextDecoder("utf-8").decode(o);
  if (t.includes("\ufffd")) t = new TextDecoder("windows-1252").decode(o);
  return lireCsv(t.replace(/^﻿/, ""));
}

/* ---------- Reconnaissance des noms de paramètres des labos ---------- */
const SYNONYMES = {
  DBO5: ["dbo5", "dbo 5", "dbo", "demande biochimique en oxygene", "demande biochimique"],
  DCO: ["dco", "demande chimique en oxygene", "st-dco"],
  MES: ["mes", "matieres en suspension", "matiere en suspension"],
  NTK: ["ntk", "azote kjeldahl", "azote total kjeldahl", "n kjeldahl"],
  NGL: ["ngl", "azote global", "azote total"],
  NH4: ["nh4", "nh4+", "ammonium", "azote ammoniacal", "n-nh4"],
  NO3: ["no3", "no3-", "nitrates", "nitrate"],
  NO2: ["no2", "no2-", "nitrites", "nitrite"],
  PT: ["pt", "phosphore total", "p total", "phosphore"],
  PO4: ["po4", "orthophosphates", "orthophosphate", "phosphates"],
  PH: ["ph", "potentiel hydrogene", "ph eau"],
  TEMP: ["temperature", "temp", "t°"],
  COND: ["conductivite", "conductivite a 25", "conductivite 25"],
  TURB: ["turbidite"],
  ECOLI: ["escherichia coli", "e. coli", "e.coli", "e coli"],
  ENTERO: ["enterocoques", "enterocoques intestinaux", "streptocoques fecaux"],
  COLI: ["coliformes", "coliformes totaux", "bacteries coliformes"],
  O2: ["oxygene dissous", "o2 dissous", "o2"],
  SATO2: ["saturation en oxygene", "taux de saturation"],
  HCT: ["hydrocarbures", "indice hydrocarbure", "c10-c40", "hydrocarbures c10-c40"],
  HAP: ["hap", "hydrocarbures aromatiques polycycliques"],
  BTEX: ["btex"], PCB: ["pcb"], COT: ["cot", "carbone organique total"],
  AS: ["arsenic"], PB: ["plomb"], CD: ["cadmium"], NI: ["nickel"], CU: ["cuivre"], CR: ["chrome"], ZN: ["zinc"], HG: ["mercure"], FE: ["fer"], MN: ["manganese"], AL: ["aluminium"], SB: ["antimoine"], SE: ["selenium"],
  CL: ["chlorures"], SO4: ["sulfates"], F: ["fluorures"], CYANO: ["cyanobacteries"],
  MO: ["matiere organique"], CN: ["c/n", "rapport c/n"], CEC: ["cec", "capacite d'echange cationique"]
};
const normaliser = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\(.*?\)/g, " ").replace(/[_]/g, " ").replace(/\s+/g, " ").trim();
function reconnaitreParam(libelle, params) {
  const n = normaliser(libelle); if (!n) return null;
  for (const p of params) if (normaliser(p.code) === n || normaliser(p.nom) === n) return p.code;
  for (const p of params) { const syn = SYNONYMES[p.code] || []; if (syn.some(s => n === s)) return p.code; }
  for (const p of params) { const syn = [...(SYNONYMES[p.code] || []), normaliser(p.nom)].filter(s => s.length >= 5); if (syn.some(s => n.includes(s))) return p.code; }
  return null;
}
