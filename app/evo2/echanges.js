// AquaSol 2.1 — échanges : fichiers EDILABO des laboratoires, télésurveillance, statistiques avancées, classement baignade
"use strict";

/* ---------- Import d'un fichier de résultats EDILABO (XML SANDRE) ---------- */
async function importerEdilabo(cp, rendre) {
  const prof = profil(cp.profilId); if (!prof) return avertir("Choisis d'abord un point de prélèvement.");
  const f = await window.aquasol.ouvrirFichier({ titre: "Fichier de résultats EDILABO (XML)", filtres: [{ name: "EDILABO / XML", extensions: ["xml"] }] });
  if (!f) return; if (f.erreur) return avertir(f.erreur);
  let doc;
  try { doc = new DOMParser().parseFromString(new TextDecoder("utf-8").decode(base64VersOctets(f.base64)), "application/xml"); } catch (e) { return avertir("Fichier illisible."); }
  if (doc.getElementsByTagName("parsererror").length) return avertir("Ce fichier n'est pas un XML valide.");
  const tous = (el, nom) => [...el.getElementsByTagName("*")].filter(x => x.localName === nom);
  const texte = (el, noms) => { for (const n of noms) { const x = tous(el, n)[0]; if (x && x.textContent.trim()) return x.textContent.trim(); } return ""; };
  const analyses = tous(doc, "Analyse");
  if (!analyses.length) return avertir("Aucune balise <Analyse> trouvée : ce fichier ne semble pas être un fichier de résultats EDILABO.");
  const params = cp.parametres || [];
  const echantillons = new Map(); let dateP = "", labo = "";
  for (const a of analyses) {
    let e = a.parentElement; while (e && e.localName !== "Echantillon") e = e.parentElement;
    const cle = e ? (texte(e, ["RefEchantillonCommanditaire", "RefEchantillonLabo", "RefEchantillonPrel"]) || "Échantillon " + (echantillons.size + 1)) : "Échantillon";
    if (e && !dateP) dateP = texte(e, ["DatePrel", "DatePrelevement"]);
    const lib = e ? texte(e, ["LbPointPrel", "LbStationPrelevement", "NomPointPrel", "CommentairesEchant"]) : "";
    const codeSandre = texte(a, ["CdParametre"]); const lbP = texte(a, ["NomParametre", "LbLongParametre", "LbCourtParametre"]);
    const res = texte(a, ["RsAna", "ResultatAnalyse"]); const rq = texte(a, ["RqAna", "CdRqAna"]); const lq = texte(a, ["LqAna", "LQAna"]);
    const unite = texte(a, ["SymUniteMesure", "LbUniteMesure", "CdUniteMesure"]);
    let code = CODES_SANDRE[Number(codeSandre)] || reconnaitreParam(lbP, params);
    if (code && !params.some(p => p.code === code)) code = null;
    let val = res;
    if (["10", "2", "7"].includes(rq) && (lq || res)) val = "<" + (lq || res);
    if (!echantillons.has(cle)) echantillons.set(cle, { lib, vals: {}, inconnus: [] });
    const ech = echantillons.get(cle);
    if (code && val) ech.vals[code] = { val: String(val).replace(".", ","), unite }; else if (val) ech.inconnus.push(`${lbP || codeSandre} (${codeSandre || "?"})`);
  }
  if (!labo) labo = texte(doc, ["NomIntervenant", "NomLaboratoire"]);
  if (!dateP) dateP = texte(doc, ["DatePrel", "DatePrelevement"]);
  const cles = [...echantillons.keys()];
  const roleDefaut = (k, i) => { const t = (k + " " + echantillons.get(k).lib).toLowerCase(); if (prof.rendement && /entr|brut|amont/.test(t)) return "entree"; if (prof.rendement && cles.length > 1 && i === 0 && !/sort|trait|rejet|aval/.test(t)) return "entree"; return "sortie"; };
  modale(`<h2>📥 Fichier EDILABO « ${esc(f.nom)} »</h2>
    <p class="note">${analyses.length} analyse(s), ${cles.length} échantillon(s)${dateP ? ", prélevé(s) le " + dateLocale(dateP.slice(0, 10)) : ""}${labo ? " — " + esc(labo) : ""}. Les paramètres sont reconnus par leur code SANDRE.</p>
    ${cles.map((k, i) => { const e = echantillons.get(k); return `<div class="carte" style="margin:8px 0;padding:10px 12px"><div class="entete" style="margin-bottom:4px"><b>${esc(k)}${e.lib ? " — " + esc(e.lib) : ""}</b>
      <select class="inp" data-role="${i}" style="width:150px">${(prof.rendement ? ["sortie", "entree", "ignorer"] : ["sortie", "ignorer"]).map(r => `<option value="${r}" ${roleDefaut(k, i) === r ? "selected" : ""}>${{ sortie: prof.rendement ? "Sortie" : "Résultat", entree: "Entrée", ignorer: "Ignorer" }[r]}</option>`).join("")}</select></div>
      <div class="note">${Object.entries(e.vals).map(([c2, v]) => `${esc(c2)} ${esc(v.val)} ${esc(v.unite)}`).join(" · ") || "aucun paramètre reconnu"}</div>${e.inconnus.length ? `<div class="note">Non reconnus : ${esc(e.inconnus.slice(0, 10).join(", "))}</div>` : ""}</div>`; }).join("")}
    <div class="pied"><button class="btn" data-fermer>Annuler</button><button class="btn prim" id="ed-ok">Appliquer</button></div>`,
  (m, fermer) => {
    $("#ed-ok", m).onclick = () => {
      let n = 0;
      cles.forEach((k, i) => { const role = $(`[data-role="${i}"]`, m).value; if (role === "ignorer") return;
        for (const [code, v] of Object.entries(echantillons.get(k).vals)) { cp.valeurs[code] = { ...(cp.valeurs[code] || {}), [role]: v.val }; n++; } });
      if (dateP && /^\d{4}-\d{2}-\d{2}/.test(dateP)) cp.date = dateP.slice(0, 10);
      cp.importSource = f.nom + " (EDILABO)"; calculerParametres(cp);
      fermer(); rendre(); toast(`${n} valeur(s) importée(s) depuis le fichier EDILABO : vérifie puis enregistre.`, 4500);
    };
  });
}

/* ---------- Télésurveillance (export CSV ou Excel d'un boîtier Sofrel ou autre) ---------- */
function lireDateHeure(v) {
  if (v === null || v === undefined || v === "") return null;
  const s = String(v).trim();
  const n = Number(s.replace(",", "."));
  if (!isNaN(n) && n > 20000 && n < 80000) { const d = new Date(Date.UTC(1899, 11, 30) + n * 864e5); return d.toISOString().slice(0, 10); }
  let m = s.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})/); if (m) return `${m[3].length === 2 ? "20" + m[3] : m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  m = s.match(/^(\d{4})-(\d{2})-(\d{2})/); if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  return null;
}
async function importerTelesurveillance(ch) {
  const f = await window.aquasol.ouvrirFichier({ titre: "Export de télésurveillance (CSV ou Excel)", filtres: [{ name: "CSV ou Excel", extensions: ["csv", "txt", "xlsx"] }] });
  if (!f) return; if (f.erreur) return avertir(f.erreur);
  let lignes; try { lignes = await lireTableur(f); } catch (e) { return avertir(e.message); }
  if (lignes.length < 2) return avertir("Le fichier ne contient pas assez de lignes.");
  const nbCol = Math.max(...lignes.map(l => l.length));
  const scoreDate = Array.from({ length: nbCol }, (_, j) => lignes.filter(l => lireDateHeure(l[j])).length);
  let colD = scoreDate.indexOf(Math.max(...scoreDate));
  const scoreNum = Array.from({ length: nbCol }, (_, j) => j === colD ? -1 : lignes.filter(l => lireValeur(l[j]) !== null).length);
  let colV = scoreNum.indexOf(Math.max(...scoreNum)), colA = -1, nature = "volume", volBachee = "";
  const entete = lignes.findIndex(l => lireDateHeure(l[colD])) - 1;
  const titre = (j) => entete >= 0 ? (lignes[entete][j] || "") : "";
  const guess = normaliser(titre(colV)); if (/m3\/h|debit/.test(guess)) nature = "debit"; else if (/index|cumul|compteur/.test(guess)) nature = "index"; else if (/bachee|chasse/.test(guess)) nature = "bachees";
  const opt = (sel, vide) => (vide ? `<option value="-1">—</option>` : "") + Array.from({ length: nbCol }, (_, j) => `<option value="${j}" ${j === sel ? "selected" : ""}>Colonne ${j + 1}${titre(j) ? " — " + esc(String(titre(j)).slice(0, 30)) : ""}</option>`).join("");
  function agreger() {
    const parJour = new Map();
    for (const l of lignes) {
      const d = lireDateHeure(l[colD]); const r = lireValeur(l[colV]); if (!d || !r) continue;
      const j = parJour.get(d) || { vals: [], al: 0 }; j.vals.push(r.val); if (colA >= 0 && l[colA] && !/^(0|non|faux|false|ok)$/i.test(String(l[colA]).trim())) j.al++; parJour.set(d, j);
    }
    const jours = [...parJour.keys()].sort(); const res = []; let indexPrec = null;
    for (const d of jours) {
      const j = parJour.get(d); let v;
      if (nature === "volume") v = j.vals.reduce((a, b) => a + b, 0);
      else if (nature === "debit") v = j.vals.reduce((a, b) => a + b, 0) / j.vals.length * 24;
      else if (nature === "bachees") v = j.vals.reduce((a, b) => a + b, 0) * (nombre(volBachee) || 0);
      else { const mx = Math.max(...j.vals); v = indexPrec !== null ? mx - indexPrec : null; indexPrec = mx; }
      if (v !== null && v >= 0) res.push({ d, v: Math.round(v * 100) / 100, al: j.al });
    }
    return res;
  }
  const dessiner = (m) => {
    const r = agreger(); const s = statsSerie(r.map(x => x.v));
    $("#ts-res", m).innerHTML = r.length ? `<p><b>${r.length} jour(s)</b> du ${dateLocale(r[0].d)} au ${dateLocale(r[r.length - 1].d)} — volume moyen <b>${fmt(s.moy)} m³/j</b>, maxi ${fmt(s.max)} m³/j${r.some(x => x.al) ? `, ${r.reduce((a, x) => a + x.al, 0)} alarme(s)` : ""}.</p>` : `<p class="note">Aucune donnée exploitable avec ces réglages.</p>`;
    $("#ts-ok", m).disabled = !r.length;
  };
  modale(`<h2>📡 Télésurveillance — « ${esc(f.nom)} »</h2>
    <div class="grille g2"><label class="champ">Colonne date<select id="ts-d">${opt(colD)}</select></label><label class="champ">Colonne mesure<select id="ts-v">${opt(colV)}</select></label>
    <label class="champ">Nature de la mesure<select id="ts-n">${[["volume", "Volume (m³) — additionné par jour"], ["debit", "Débit (m³/h) — moyenne × 24 h"], ["index", "Index de compteur (m³) — différence par jour"], ["bachees", "Nombre de bâchées — × volume d'une bâchée"]].map(([v, l]) => `<option value="${v}" ${v === nature ? "selected" : ""}>${l}</option>`).join("")}</select></label>
    <label class="champ">Volume d'une bâchée (m³)<input id="ts-vb" value="${esc(volBachee)}" placeholder="pour les bâchées"></label>
    <label class="champ">Colonne alarme (facultatif)<select id="ts-a">${opt(colA, true)}</select></label></div>
    <div id="ts-res" style="margin-top:10px"></div>
    <div class="pied"><button class="btn" data-fermer>Annuler</button><button class="btn prim" id="ts-ok">Importer</button></div>`,
  (m, fermer) => {
    const lire = () => { colD = Number($("#ts-d", m).value); colV = Number($("#ts-v", m).value); nature = $("#ts-n", m).value; volBachee = $("#ts-vb", m).value; colA = Number($("#ts-a", m).value); dessiner(m); };
    ["#ts-d", "#ts-v", "#ts-n", "#ts-a"].forEach(s => $(s, m).onchange = lire); $("#ts-vb", m).oninput = lire; dessiner(m);
    $("#ts-ok", m).onclick = () => {
      const r = agreger(); const t = ch.telesurveillance || { jours: [] };
      const map = new Map(t.jours.map(x => [x.d, x])); for (const x of r) map.set(x.d, x);
      ch.telesurveillance = { source: f.nom, importeLe: maintenant(), nature, jours: [...map.values()].sort((a, b) => a.d.localeCompare(b.d)).slice(-1100) };
      sauver(); fermer(); aller("chantier", { id: ch.id }); toast(`${r.length} jour(s) de télésurveillance importé(s).`);
    };
  });
}
function debitTelesurveillance(ch, date) {
  const j = ch?.telesurveillance?.jours || []; if (!j.length || !date) return null;
  return j.find(x => x.d === date) || j.find(x => x.d === ajoutJours(date, -1)) || null;
}
function svgTelesurveillance(ch) {
  const j = (ch.telesurveillance?.jours || []).filter(x => ecartJours(x.d, auj()) <= 400); if (j.length < 2) return "";
  const cap = nombre(ch.eh) ? nombre(ch.eh) * (R().volumeEH || 150) / 1000 : null;
  const W = 900, H = 220, mg = 46, mb = 26; const t0 = versDate(j[0].d).getTime(), t1 = versDate(j[j.length - 1].d).getTime();
  const vmax = Math.max(...j.map(x => x.v), cap || 0) * 1.1 || 1;
  const X = (d) => mg + (versDate(d).getTime() - t0) / Math.max(1, t1 - t0) * (W - mg - 10), Y = (v) => H - mb - v / vmax * (H - mb - 10);
  const barres = j.map(x => `<rect x="${X(x.d).toFixed(1)}" y="${Y(x.v).toFixed(1)}" width="${Math.max(1, (W - mg) / j.length * 0.8).toFixed(1)}" height="${(H - mb - Y(x.v)).toFixed(1)}" fill="${cap && x.v > cap ? "var(--rouge)" : "var(--eau)"}"><title>${dateLocale(x.d)} : ${fmt(x.v)} m³${x.al ? " — " + x.al + " alarme(s)" : ""}</title></rect>`).join("");
  const grad = [0, 0.5, 1].map(k => `<text x="${mg - 6}" y="${Y(vmax / 1.1 * k) + 4}" text-anchor="end" font-size="11" fill="var(--doux)">${fmt(vmax / 1.1 * k)}</text>`).join("");
  return `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto">${grad}${barres}${cap ? `<line x1="${mg}" x2="${W - 10}" y1="${Y(cap)}" y2="${Y(cap)}" stroke="var(--rouge)" stroke-dasharray="6 4"/><text x="${W - 12}" y="${Y(cap) - 4}" text-anchor="end" font-size="11" fill="var(--rouge)">capacité ${fmt(cap)} m³/j</text>` : ""}
    <text x="${mg}" y="${H - 8}" font-size="11" fill="var(--doux)">${dateLocale(j[0].d)}</text><text x="${W - 10}" y="${H - 8}" text-anchor="end" font-size="11" fill="var(--doux)">${dateLocale(j[j.length - 1].d)}</text></svg>`;
}

/* ---------- Écran chantier : carte Télésurveillance ---------- */
const vueChantierTsBase = VUES.chantier;
VUES.chantier = (c, params) => {
  vueChantierTsBase(c, params);
  const ch = chantier(params.id); if (!ch) return;
  const t = ch.telesurveillance; const j = t?.jours || []; const an = j.filter(x => ecartJours(x.d, auj()) <= 365);
  const s = statsSerie(an.map(x => x.v)); const cap = nombre(ch.eh) ? nombre(ch.eh) * (R().volumeEH || 150) / 1000 : null;
  const sur = cap ? an.filter(x => x.v > cap).length : 0; const al = an.reduce((a, x) => a + (x.al || 0), 0);
  const html = `<div class="carte"><div class="entete" style="margin-bottom:6px"><h2>📡 Télésurveillance</h2><button class="btn petit" id="b-ts">📥 Importer un export (CSV / Excel)</button></div>
    ${j.length ? `<div class="grille g4" style="margin-bottom:8px"><div><span class="note">Volume moyen (12 mois)</span><br><b>${s ? fmt(s.moy) + " m³/j" : "—"}</b></div><div><span class="note">Maximum</span><br><b>${s ? fmt(s.max) + " m³/j" : "—"}</b></div>
      <div><span class="note">Jours au-dessus de la capacité</span><br><b>${cap ? sur : "—"}</b>${cap ? ` <span class="note">(${fmt(cap)} m³/j)</span>` : ""}</div><div><span class="note">Alarmes</span><br><b>${al}</b></div></div>
      ${svgTelesurveillance(ch)}<p class="note">Source : ${esc(t.source)} — importé le ${dateHeure(t.importeLe)}. Le débit du jour de prélèvement est proposé automatiquement dans la fiche d'analyse.</p>`
      : `<p class="note">Importe l'export d'un boîtier de télégestion (Sofrel ou autre : CSV ou Excel avec une date et un volume, un débit, un index ou des bâchées). AquaSol en tire le volume journalier, la charge hydraulique et les alarmes.</p>`}</div>`;
  const ind = $$(".carte h2", c).find(h => h.textContent.startsWith("Carnet d'entretien"))?.closest(".carte");
  if (ind) ind.insertAdjacentHTML("beforebegin", html); else c.insertAdjacentHTML("beforeend", html);
  $("#b-ts", c).onclick = () => importerTelesurveillance(ch);
};

/* ---------- Évolution : statistiques avancées et classement baignade ---------- */
const vueGraphiquesBase = VUES.graphiques;
VUES.graphiques = (c, params) => {
  vueGraphiquesBase(c, params);
  const ch = chantier($("#g-ch", c)?.value); const pt = pointDe(ch, $("#g-pt", c)?.value); const code = $("#g-par", c)?.value;
  if (!ch || !pt) return;
  const pr = profil(pt.profilId); const par = pr?.parametres.find(p => p.code === code);
  let html = "";
  if (par) {
    const camps = campagnesPoint(pt.id);
    const pts = camps.map(cp => ({ t: versDate(cp.date).getTime(), r: lireValeur(cp.valeurs?.[code]?.sortie), date: cp.date })).filter(x => x.r);
    const s = statsSerie(pts.map(x => x.r.val));
    const mk = mannKendall(pts.map(x => ({ t: x.t, y: x.r.val })));
    const der12 = pts.filter(x => ecartJours(x.date, auj()) <= 365); const s12 = statsSerie(der12.map(x => x.r.val));
    const bact = ["ECOLI", "ENTERO", "COLI"].includes(code);
    if (s) html += `<div class="carte"><h2>Statistiques — ${esc(par.nom)} ${par.unite ? `(${esc(par.unite)})` : ""}</h2>
      <div class="tab-scroll"><table><thead><tr><th>Période</th><th class="num">Nb</th><th class="num">Mini</th><th class="num">Moyenne</th>${bact ? '<th class="num">Moy. géométrique</th>' : ""}<th class="num">Médiane</th><th class="num">Percentile 90</th><th class="num">Percentile 95</th><th class="num">Maxi</th><th class="num">Écart-type</th></tr></thead><tbody>
      ${[["Tout l'historique", s], ["12 derniers mois (glissant)", s12]].filter(([, x]) => x).map(([l, x]) => `<tr><td>${l}</td><td class="num">${x.n}</td><td class="num">${fmt(x.min)}</td><td class="num">${fmt(x.moy)}</td>${bact ? `<td class="num">${fmt(x.geo)}</td>` : ""}<td class="num">${fmt(x.mediane)}</td><td class="num">${fmt(x.p90)}</td><td class="num">${fmt(x.p95)}</td><td class="num">${fmt(x.max)}</td><td class="num">${fmt(x.ecartType)}</td></tr>`).join("")}</tbody></table></div>
      <div class="encart ${mk.significatif ? (mk.sens === "hausse" && par.max !== null && par.max !== undefined ? "attention" : "") : ""}" style="margin-top:10px">📈 ${esc(mk.texte)}</div>
      <p class="note">Les valeurs « &lt; limite de quantification » sont comptées à la valeur de la limite. Le test de Mann-Kendall détecte une tendance régulière sans supposer qu'elle soit linéaire.</p></div>`;
  }
  if (pr?.id === "baignade") {
    const k = classementBaignade(pt);
    html += `<div class="carte"><h2>Classement de la qualité de l'eau de baignade</h2>${k ? `<div class="grille g3"><div><span class="note">Classement</span><br><span class="st ${k.st}" style="font-size:15px">${k.classe}</span></div>
      <div><span class="note">E. coli — P95 / P90</span><br><b>${fmt(k.ec.p95, 0)} / ${fmt(k.ec.p90, 0)}</b> <span class="note">UFC/100 mL</span></div><div><span class="note">Entérocoques — P95 / P90</span><br><b>${fmt(k.ie.p95, 0)} / ${fmt(k.ie.p90, 0)}</b> <span class="note">UFC/100 mL</span></div></div>
      <p class="note" style="margin-top:8px">Méthode de la directive 2006/7/CE (eaux intérieures) : percentiles calculés sur les logarithmes des ${k.n} résultats des ${k.saisons} dernière(s) saison(s). Excellente : P95 ≤ 500 (E. coli) et ≤ 200 (entérocoques) ; bonne : P95 ≤ 1 000 et ≤ 400 ; suffisante : P90 ≤ 900 et ≤ 330.</p>
      ${k.officiel ? "" : `<div class="encart attention">Classement indicatif : la directive demande au moins 16 prélèvements sur 4 saisons (${k.n} ici).</div>`}` : `<p class="note">Il faut au moins 2 résultats d'E. coli et d'entérocoques pour calculer le classement.</p>`}</div>`;
  }
  if (html) c.insertAdjacentHTML("beforeend", html);
};
