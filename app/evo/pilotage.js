// AquaSol — pilotage : tableau de bord multi-ouvrages, tendances, comparaison, coûts et budget
"use strict";

function resultatsAttendus() {
  return D.campagnes.filter(cp => !Object.keys(cp.valeurs || {}).length).map(cp => ({ cp, ch: chantier(cp.chantierId), jours: ecartJours(cp.date, auj()) }))
    .filter(x => x.ch && !x.ch.archive).sort((a, b) => b.jours - a.jours);
}
function aValider() { return D.campagnes.filter(cp => Object.keys(cp.valeurs || {}).length && cp.statut !== "valide" && ecartJours(cp.date, auj()) <= 120).sort((a, b) => b.date.localeCompare(a.date)); }
function stats12mois(ch) {
  const cs = campagnesChantier(ch.id).filter(c => !c.duplicataDe && Object.keys(c.valeurs || {}).length && ecartJours(c.date, auj()) <= 365);
  const hors = cs.filter(c => evaluerCampagne(c).statut === "hors").length;
  const fl = cs.map(fluxCampagne).filter(f => f && f.tauxOrga !== null);
  return { n: cs.length, hors, taux: cs.length ? (cs.length - hors) / cs.length * 100 : null, charge: fl.length ? fl.reduce((s, f) => s + f.tauxOrga, 0) / fl.length : null,
    cout: campagnesChantier(ch.id).filter(c => ecartJours(c.date, auj()) <= 365).reduce((s, c) => s + (coutCampagne(c) || 0), 0) };
}
function previsionAnalyses(jours) {
  const fin = ajoutJours(auj(), jours || 365); const l = [];
  for (const ch of D.chantiers.filter(x => !x.archive)) for (const pt of ch.points || []) {
    const e = echeancePoint(ch, pt); if (!e) continue; const pr = profil(pt.profilId); const f = frequenceMois(ch, pt, pr);
    let d = e.date < auj() ? auj() : e.date, n = 0, garde = 0;
    while (d <= fin && garde++ < 40) { n++; if (!f.mois || pr.recurrence === "ponctuel") break; d = ajoutMois(d, f.mois); if (pr.saison || pt.saison) d = versProchaineSaison(d, pt.saison || pr.saison); }
    if (n) l.push({ ch, pt, pr, n, cout: n * coutEstime(pr.id) });
  }
  return l;
}

VUES.pilotage = (c, params) => {
  const onglet = params.onglet || "ensemble";
  const actifs = D.chantiers.filter(x => !x.archive);
  const tend = toutesTendances(); const att = resultatsAttendus(); const aval = aValider(); const taches = tachesOuvertes();
  const retardTaches = taches.filter(t => t.j.prevuLe && t.j.prevuLe < auj());
  const cs12 = D.campagnes.filter(cp => !cp.duplicataDe && Object.keys(cp.valeurs || {}).length && ecartJours(cp.date, auj()) <= 365);
  const hors12 = cs12.filter(cp => evaluerCampagne(cp).statut === "hors").length;
  const cout12 = D.campagnes.filter(cp => ecartJours(cp.date, auj()) <= 365).reduce((s, cp) => s + (coutCampagne(cp) || 0), 0);
  c.innerHTML = `<div class="entete"><div><h1>Pilotage</h1><p class="sous">Vue d'ensemble de tous les ouvrages suivis : conformité, dérives, comparaison et coûts.</p></div>
    <div class="actions"><button class="btn ia" id="b-parc" ${iaPermise() ? "" : "disabled"}>✨ Analyse IA du parc</button></div></div>
  <div class="grille g4" style="margin-bottom:16px">
    <div class="kpi bleu"><b>${actifs.length}</b><span>Ouvrages suivis</span></div>
    <div class="kpi ${hors12 ? "rouge" : "vert"}"><b>${cs12.length ? fmt((cs12.length - hors12) / cs12.length * 100, 0) + " %" : "—"}</b><span>Conformité sur 12 mois (${cs12.length} campagnes)</span></div>
    <div class="kpi ${tend.length ? "orange" : ""}" data-go="tendances"><b>${tend.length}</b><span>Dérives détectées</span></div>
    <div class="kpi" data-go="couts"><b>${euros(cout12)}</b><span>Coût des analyses sur 12 mois</span></div>
  </div>
  <div id="z-parc-ia"></div>
  <div class="onglets">${[["ensemble", "Vue d'ensemble"], ["tendances", `Tendances (${tend.length})`], ["comparaison", "Comparaison"], ["couts", "Coûts et budget"]].map(([k, l]) => `<button data-o="${k}" class="${onglet === k ? "actif" : ""}">${l}</button>`).join("")}</div>
  <div id="z-pil"></div>`;
  $$(".onglets button", c).forEach(b => b.onclick = () => aller("pilotage", { onglet: b.dataset.o }));
  $$("[data-go]", c).forEach(k => k.onclick = () => aller("pilotage", { onglet: k.dataset.go }));
  $("#b-parc", c).onclick = analyseParcIA;
  const z = $("#z-pil", c);
  if (onglet === "ensemble") {
    z.innerHTML = `<div class="grille g4" style="margin-bottom:16px">
      <div class="kpi ${att.some(x => x.jours > (R().delaiResultatsJours || 15)) ? "rouge" : ""}" data-sec="att"><b>${att.length}</b><span>Résultats attendus du labo</span></div>
      <div class="kpi ${aval.length ? "orange" : ""}" data-sec="val"><b>${aval.length}</b><span>Analyses à vérifier ou valider</span></div>
      <div class="kpi ${retardTaches.length ? "rouge" : ""}" data-sec="tch"><b>${taches.length}</b><span>Actions d'entretien prévues${retardTaches.length ? ` (${retardTaches.length} en retard)` : ""}</span></div>
      <div class="kpi"><b>${(D.tournees || []).filter(t => t.arrets.some(a => !a.fait)).length}</b><span>Tournées en cours</span></div></div>
    <div class="carte"><h2>Ouvrages</h2>${actifs.length ? `<div class="tab-scroll"><table><thead><tr><th>Ouvrage</th><th>Type</th><th class="num">EH</th><th>Dernière analyse</th><th class="num">Conformité 12 mois</th><th class="num">Charge organique</th><th>Dérives</th><th class="num">Actions ouvertes</th><th class="num">Coût 12 mois</th></tr></thead><tbody>
      ${actifs.map(ch => { const s = stats12mois(ch); const d = campagnesChantier(ch.id).find(x => !x.duplicataDe && Object.keys(x.valeurs || {}).length); const tn = tend.filter(t => t.ch.id === ch.id).length; const ao = (ch.journal || []).filter(j => j.fait === false).length;
        return `<tr class="clic" data-ch="${ch.id}"><td><b>${esc(ch.nom)}</b><div class="note">${esc(ch.commune || "")}</div></td><td>${esc(typeOuvrage(ch.typeOuvrage).nom)}</td><td class="num">${esc(ch.eh || "")}</td>
        <td>${d ? `${dateLocale(d.date)} ${pastille(evaluerCampagne(d).statut)}` : "—"}</td><td class="num">${s.taux !== null ? `${fmt(s.taux, 0)} % <span class="note">(${s.n})</span>` : "—"}</td>
        <td class="num">${s.charge !== null ? `${fmt(s.charge, 0)} %${s.charge > 100 ? " ⚠️" : ""}` : "—"}</td><td>${tn ? `<span class="st proche">${tn} dérive(s)</span>` : ""}</td><td class="num">${ao || ""}</td><td class="num">${s.cout ? euros(s.cout) : "—"}</td></tr>`; }).join("")}
    </tbody></table></div>` : `<div class="vide-msg">Aucun ouvrage.</div>`}</div>`;
    $$("[data-ch]", z).forEach(r => r.onclick = () => aller("chantier", { id: r.dataset.ch }));
    $$("[data-sec]", z).forEach(k => k.onclick = () => aller("tableau"));
  } else if (onglet === "tendances") {
    z.innerHTML = `<div class="encart">AquaSol signale un paramètre qui se dégrade sur au moins 3 campagnes d'affilée, même s'il reste conforme, quand il approche du seuil ou qu'il risque de le dépasser à la prochaine analyse. C'est le moment d'agir sur l'ouvrage avant le dépassement.</div>
    <div class="carte">${tend.length ? `<table><thead><tr><th>Ouvrage</th><th>Point</th><th>Dérive</th><th>Risque</th><th></th></tr></thead><tbody>${tend.map((t, i) => `<tr><td><b>${esc(t.ch.nom)}</b></td><td>${esc(t.pt.nom)}</td><td>${esc(t.texte)}</td><td>${t.risque ? pastille("hors", "Dépassement probable") : pastille("proche", "À surveiller")}</td>
      <td style="white-space:nowrap"><button class="btn petit" data-gr="${i}">📈</button> <button class="btn petit ia" data-cons="${i}" ${iaPermise(t.ch) ? "" : "disabled"}>✨ Conseils</button></td></tr>`).join("")}</tbody></table>` : `<div class="vide-msg">Aucune dérive détectée. 👍</div>`}</div>`;
    $$("[data-gr]", z).forEach(b => b.onclick = () => { const t = tend[Number(b.dataset.gr)]; aller("graphiques", { chantierId: t.ch.id, pointId: t.pt.id, code: t.p.code }); });
    $$("[data-cons]", z).forEach(b => b.onclick = () => { const t = tend[Number(b.dataset.cons)]; const cp = campagnesPoint(t.pt.id).slice(-1)[0]; if (cp) aller("saisie", { id: cp.id }); setTimeout(() => $("#b-conseils")?.click(), 150); });
  } else if (onglet === "comparaison") {
    const groupes = {};
    for (const ch of actifs) (groupes[ch.typeOuvrage] = groupes[ch.typeOuvrage] || []).push(ch);
    const codes = ["DBO5", "DCO", "MES", "NH4", "NGL", "PT", "ECOLI"];
    const derniere = (ch, code) => { for (const cp of campagnesChantier(ch.id)) { if (cp.duplicataDe) continue; const r = lireValeur(cp.valeurs?.[code]?.sortie); if (r) return r.val; } return null; };
    const rdtDBO = (ch) => { for (const cp of campagnesChantier(ch.id)) { const p = (cp.parametres || []).find(x => x.code === "DBO5"); if (!p) continue; const r = evaluerParam(p, cp.valeurs?.DBO5 || {}).rendement; if (r !== null && r !== undefined) return r; } return null; };
    const med = (l) => { const s = l.filter(x => x !== null).sort((a, b) => a - b); if (!s.length) return null; const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
    let html = `<div class="encart">Comparaison des derniers résultats en sortie entre ouvrages du même type. En orange : plus de 1,5 fois la médiane du groupe ; en vert : au moins 2 fois mieux que la médiane.</div>`;
    for (const [tid, chs] of Object.entries(groupes)) {
      const cols = codes.filter(code => chs.filter(ch => derniere(ch, code) !== null).length >= 1);
      const avecRdt = chs.some(ch => rdtDBO(ch) !== null);
      if (!cols.length) continue;
      const meds = Object.fromEntries(cols.map(code => [code, med(chs.map(ch => derniere(ch, code)))]));
      const medR = med(chs.map(rdtDBO));
      html += `<div class="carte"><h2>${esc(typeOuvrage(tid).nom)} <span class="note">(${chs.length} ouvrage${chs.length > 1 ? "s" : ""})</span></h2>${chs.length < 2 ? `<p class="note">Un seul ouvrage de ce type : pas de comparaison possible pour l'instant.</p>` : ""}
        <div class="tab-scroll"><table><thead><tr><th>Ouvrage</th><th class="num">EH</th>${cols.map(code => `<th class="num">${code}</th>`).join("")}${avecRdt ? '<th class="num">Rdt DBO5</th>' : ""}</tr></thead><tbody>
        ${chs.map(ch => `<tr class="clic" data-ch="${ch.id}"><td><b>${esc(ch.nom)}</b></td><td class="num">${esc(ch.eh || "")}</td>${cols.map(code => { const v = derniere(ch, code); const m = meds[code];
          const cls = v === null || !m || chs.length < 2 ? "" : v > m * 1.5 ? "l-proche" : v * 2 <= m ? "l-ok" : ""; return `<td class="num ${cls}">${v === null ? "—" : fmt(v)}</td>`; }).join("")}
          ${avecRdt ? (() => { const r = rdtDBO(ch); return `<td class="num ${r !== null && medR !== null && chs.length > 1 && r < medR - 10 ? "l-proche" : ""}">${r !== null ? fmt(r, 0) + " %" : "—"}</td>`; })() : ""}</tr>`).join("")}
        ${chs.length > 1 ? `<tr><td class="note">Médiane</td><td></td>${cols.map(code => `<td class="num note">${meds[code] !== null ? fmt(meds[code]) : "—"}</td>`).join("")}${avecRdt ? `<td class="num note">${medR !== null ? fmt(medR, 0) + " %" : "—"}</td>` : ""}</tr>` : ""}</tbody></table></div></div>`;
    }
    z.innerHTML = html;
    $$("[data-ch]", z).forEach(r => r.onclick = () => aller("chantier", { id: r.dataset.ch }));
  } else {
    const an = Number(auj().slice(0, 4)); const annees = [an - 2, an - 1, an];
    const coutAn = (filtre, a) => D.campagnes.filter(cp => cp.date.startsWith(String(a)) && filtre(cp)).reduce((s, cp) => s + (coutCampagne(cp) || 0), 0);
    const prev = previsionAnalyses(365); const totPrev = prev.reduce((s, x) => s + x.cout, 0);
    const parLabo = {}; for (const cp of D.campagnes.filter(x => x.date.startsWith(String(an)) || x.date.startsWith(String(an - 1)))) { const k = cp.labo || "Non précisé"; parLabo[k] = (parLabo[k] || 0) + (coutCampagne(cp) || 0); }
    const sansCout = D.campagnes.filter(cp => ecartJours(cp.date, auj()) <= 365 && coutCampagne(cp) === null).length;
    z.innerHTML = `<div class="grille g3" style="margin-bottom:16px">${annees.map(a => `<div class="kpi"><b>${euros(coutAn(() => true, a))}</b><span>Analyses ${a}</span></div>`).join("")}</div>
    ${sansCout ? `<div class="encart attention">${sansCout} analyse(s) des 12 derniers mois n'ont pas de coût renseigné : complète le champ « Coût » dans la saisie pour un suivi juste.</div>` : ""}
    <div class="carte"><h2>Budget prévisionnel des 12 prochains mois : ${euros(totPrev)}${R().budgetAnnuel ? ` <span class="note">(budget prévu ${euros(R().budgetAnnuel)} — ${totPrev > R().budgetAnnuel ? "dépassement prévisible" : "dans le budget"})</span>` : ""}</h2>
      <p class="note">Nombre d'analyses prévues selon les échéances et les fréquences, multiplié par le coût moyen constaté (ou le coût indicatif de la norme). Les contre-analyses éventuelles ne sont pas comptées.</p>
      ${prev.length ? `<div class="tab-scroll"><table><thead><tr><th>Ouvrage</th><th>Point</th><th>Analyse</th><th class="num">Nombre</th><th class="num">Coût unitaire</th><th class="num">Total</th></tr></thead><tbody>
      ${prev.map(x => `<tr><td>${esc(x.ch.nom)}</td><td>${esc(x.pt.nom)}</td><td>${esc(x.pr.nom.split(" — ")[0])}</td><td class="num">${x.n}</td><td class="num">${euros(coutEstime(x.pr.id))}</td><td class="num">${euros(x.cout)}</td></tr>`).join("")}</tbody></table></div>` : ""}</div>
    <div class="grille g2"><div class="carte"><h2>Par ouvrage</h2><table><thead><tr><th>Ouvrage</th>${annees.map(a => `<th class="num">${a}</th>`).join("")}</tr></thead><tbody>
      ${actifs.map(ch => `<tr><td>${esc(ch.nom)}</td>${annees.map(a => `<td class="num">${euros(coutAn(cp => cp.chantierId === ch.id, a))}</td>`).join("")}</tr>`).join("")}</tbody></table></div>
    <div class="carte"><h2>Par laboratoire (${an - 1}–${an})</h2><table><tbody>${Object.entries(parLabo).sort((a, b) => b[1] - a[1]).map(([k, v]) => `<tr><td>${esc(k)}</td><td class="num">${euros(v)}</td></tr>`).join("") || '<tr><td class="note">Aucun coût saisi.</td></tr>'}</tbody></table></div></div>`;
  }
};

/* ---------- Page d'accueil (échéances) : cartes supplémentaires ---------- */
const vueTableauBase = VUES.tableau;
VUES.tableau = (c, params) => {
  vueTableauBase(c, params);
  if (!D.chantiers.length) return;
  const att = resultatsAttendus(); const delai = R().delaiResultatsJours || 15;
  const taches = tachesOuvertes().filter(t => !t.j.prevuLe || ecartJours(auj(), t.j.prevuLe) <= 30);
  const tend = toutesTendances().slice(0, 5);
  const tourn = (D.tournees || []).filter(t => t.arrets.some(a => !a.fait) && t.date >= ajoutJours(auj(), -14));
  const aval = aValider();
  const bloc = `
  ${tourn.length ? `<div class="carte"><h2>Tournées en cours</h2><table><tbody>${tourn.map(t => { const n = t.arrets.length, f = t.arrets.filter(a => a.fait).length; return `<tr class="clic" data-tour="${t.id}"><td><b>${dateLocale(t.date)}</b> ${esc(t.nom || "")}</td><td><div class="barre-av"><span style="width:${f / n * 100}%"></span></div></td><td class="note">${f} / ${n} arrêts</td></tr>`; }).join("")}</tbody></table></div>` : ""}
  ${att.length ? `<div class="carte"><h2>Résultats attendus du laboratoire</h2><table><tbody>${att.slice(0, 10).map(x => `<tr class="clic" data-camp="${x.cp.id}"><td>${pastille(x.jours > delai ? "retard" : "prevu", x.jours > delai ? `Depuis ${x.jours} j` : `Prélevé il y a ${x.jours} j`)}</td><td><b>${esc(x.ch.nom)}</b></td><td>${esc(pointDe(x.ch, x.cp.pointId)?.nom || "")}</td><td>${etapeBadge(x.cp)}</td><td class="note">${esc(x.cp.labo || "")}</td></tr>`).join("")}</tbody></table>${att.some(x => x.jours > delai) ? `<p class="note">Au-delà de ${delai} jours, relance le laboratoire.</p>` : ""}</div>` : ""}
  ${taches.length ? `<div class="carte"><h2>Actions d'entretien prévues</h2><table><tbody>${taches.slice(0, 10).map(t => `<tr class="${t.j.prevuLe && t.j.prevuLe < auj() ? "l-hors" : ""}"><td style="white-space:nowrap">${t.j.prevuLe ? pastille(etatDate(t.j.prevuLe).st, dateLocale(t.j.prevuLe)) : "—"}</td><td><b>${esc(t.ch.nom)}</b></td><td>${esc(typeJournal(t.j.type).nom)}${t.j.source === "ia" ? " ✨" : ""}<div class="note">${esc(t.j.texte || "")}</div></td><td style="white-space:nowrap"><button class="btn petit prim" data-tfait="${t.ch.id}|${t.j.id}">Fait</button></td></tr>`).join("")}</tbody></table></div>` : ""}
  ${tend.length ? `<div class="carte"><h2>Dérives à surveiller</h2>${tend.map(t => `<div class="encart ${t.risque ? "danger" : "attention"}" style="cursor:pointer" data-tch="${t.ch.id}">📈 <b>${esc(t.ch.nom)} — ${esc(t.pt.nom)}</b> : ${esc(t.texte)}</div>`).join("")}</div>` : ""}
  ${aval.length ? `<div class="carte"><h2>Analyses à vérifier ou valider</h2><table><tbody>${aval.slice(0, 6).map(cp => { const ch = chantier(cp.chantierId); return `<tr class="clic" data-camp="${cp.id}"><td>${dateLocale(cp.date)}</td><td><b>${esc(ch?.nom || "")}</b></td><td>${esc(pointDe(ch, cp.pointId)?.nom || "")}</td><td>${etapeBadge(cp)}</td><td>${pastille(evaluerCampagne(cp).statut)}</td></tr>`; }).join("")}</tbody></table>${aval.length > 6 ? `<p class="note">${aval.length - 6} autre(s) dans Analyses.</p>` : ""}</div>` : ""}`;
  const ancre = $("#resume-ia", c); if (ancre) ancre.insertAdjacentHTML("afterend", bloc);
  $$("[data-tour]", c).forEach(r => r.onclick = () => aller("tournee", { id: r.dataset.tour }));
  $$("[data-camp]", c).forEach(r => r.onclick = () => aller("saisie", { id: r.dataset.camp }));
  $$("[data-tch]", c).forEach(r => r.onclick = () => aller("chantier", { id: r.dataset.tch }));
  $$("[data-tfait]", c).forEach(b => b.onclick = () => { const [cid, jid] = b.dataset.tfait.split("|"); const ch = chantier(cid); const j = journal(ch).find(x => x.id === jid); j.fait = true; j.date = auj(); j.qui = j.qui || utilisateur(); sauver(); aller("tableau", params); toast("Action notée comme faite."); });
  const act = $(".entete .actions", c);
  act?.insertAdjacentHTML("afterbegin", `<button class="btn" id="b-tour">🚐 Préparer une tournée</button>`);
  $("#b-tour", c) && ($("#b-tour", c).onclick = () => aller("tournee"));
};
