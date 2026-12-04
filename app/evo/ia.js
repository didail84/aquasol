// AquaSol — assistant IA : contrôle des valeurs, conseils et actions, ajustement du suivi, analyse du parc, plan d'entretien, tournées
"use strict";

async function iaJson(prompt, systeme) {
  const r = await appelGemini([{ text: prompt }], { json: true, systeme: systeme ?? SYSTEME_IA });
  if (r.erreur) return { erreur: r.erreur };
  const t = String(r.texte || "").replace(/^\s*```(?:json)?\s*|\s*```\s*$/g, "").trim();
  try { return { data: JSON.parse(t) }; } catch {}
  const m = t.match(/\{[\s\S]*\}/); if (m) { try { return { data: JSON.parse(m[0]) }; } catch {} }
  return { erreur: `La réponse de ${IA} n'est pas exploitable. Réessaie.` };
}
const typesJournalIA = () => TYPES_JOURNAL.map(t => `${t.id} (${t.nom})`).join(", ");
const typeValide = (id) => TYPES_JOURNAL.some(t => t.id === id) ? id : "entretien";

/* ---------- Contexte enrichi envoyé à l'IA ---------- */
const contexteChantierBase = contexteChantier;
contexteChantier = function (ch, nbCamp = 8) {
  let s = contexteChantierBase(ch, nbCamp);
  const jr = (ch.journal || []).slice().sort((a, b) => String(b.date || b.prevuLe || "").localeCompare(String(a.date || a.prevuLe || ""))).slice(0, 15);
  if (jr.length) s += "\n\nCarnet d'entretien (récent) :\n" + jr.map(j => `- ${dateLocale(j.date || j.prevuLe)} ${typeJournal(j.type).nom}${j.texte ? " : " + j.texte : ""}${j.quantite ? " (" + j.quantite + ")" : ""}${j.fait === false ? " [À FAIRE]" : ""}`).join("\n");
  const tend = (ch.points || []).flatMap(pt => tendancesPoint(ch, pt));
  if (tend.length) s += "\n\nDérives détectées automatiquement :\n" + tend.map(t => `- ${t.pt.nom} : ${t.texte}`).join("\n");
  const fl = campagnesChantier(ch.id).filter(c => !c.duplicataDe).map(c => ({ c, f: fluxCampagne(c) })).filter(x => x.f).slice(0, 3);
  if (fl.length) s += "\n\nCharge de l'ouvrage :\n" + fl.map(({ c, f }) => `- ${dateLocale(c.date)} : débit ${fmt(f.debit)} m³/j${f.tauxHydro !== null ? `, charge hydraulique ${fmt(f.tauxHydro, 0)} %` : ""}${f.tauxOrga !== null ? `, charge organique ${fmt(f.tauxOrga, 0)} %` : ""}`).join("\n");
  const terrain = campagnesChantier(ch.id).filter(c => c.meteo || c.pluie72h || c.etatOuvrage || (c.aspect || []).length).slice(0, 3);
  if (terrain.length) s += "\n\nObservations de terrain :\n" + terrain.map(c => `- ${dateLocale(c.date)} : ${[c.meteo, c.pluie72h ? "pluie 72 h " + c.pluie72h + " mm" : "", (c.aspect || []).join(", "), c.etatOuvrage].filter(Boolean).join(" ; ")}`).join("\n");
  return s;
};

/* ---------- Contrôle IA des valeurs saisies ---------- */
async function controleIA(cp, rendre) {
  const ch = chantier(cp.chantierId); const pt = pointDe(ch, cp.pointId); const prof = profil(cp.profilId);
  if (!Object.keys(cp.valeurs || {}).length) return avertir("Saisis ou importe d'abord des valeurs.");
  const fermer = modale(`<h2>✨ Contrôle des valeurs</h2><p class="chargement">${IA} vérifie la cohérence des résultats</p>`);
  const hist = campagnesPoint(cp.pointId).filter(x => x.id !== cp.id).slice(-4);
  const k = controlesSaisie(cp);
  const r = await iaJson(`Vérifie la cohérence de ces résultats d'analyse avant leur enregistrement : erreurs de saisie (virgule, zéro en trop), d'unité (mg/L vs µg/L, NH4 vs N-NH4, NO3 vs N-NO3), inversion entrée/sortie, valeurs physiquement impossibles ou incohérentes entre elles, écart anormal avec l'historique.
Ouvrage : ${ch?.nom} — ${typeOuvrage(ch?.typeOuvrage).nom}${ch?.eh ? ", " + ch.eh + " EH" : ""}. Point : ${pt?.nom}. Norme : ${prof?.nom}.
Résultats à contrôler (${dateLocale(cp.date)}) :
${(cp.parametres || []).filter(p => cp.valeurs[p.code]).map(p => `${p.code} (${p.nom}, ${p.unite})${prof?.rendement ? ` entrée=${cp.valeurs[p.code].entree ?? ""}` : ""} sortie=${cp.valeurs[p.code].sortie ?? ""}${cp.valeurs[p.code].calc ? " [calculé]" : ""}`).join("\n")}
Historique du point :
${hist.map(h => `${dateLocale(h.date)} : ` + (h.parametres || []).filter(p => h.valeurs?.[p.code]).map(p => `${p.code} ${prof?.rendement ? (h.valeurs[p.code].entree ?? "") + "→" : ""}${h.valeurs[p.code].sortie ?? ""}`).join(", ")).join("\n") || "aucun"}
Contrôles automatiques déjà faits : ${[...k.bloquants, ...k.alertes].join(" | ") || "rien de signalé"}
Ne signale que de vraies anomalies probables. Pour une correction sûre (unité, virgule, inversion), propose la valeur corrigée ; sinon laisse valeurProposee à null (à vérifier sur le rapport du labo).
Réponds en JSON : {"anomalies":[{"code":"CODE","echantillon":"entree|sortie","valeurActuelle":"","valeurProposee":null,"raison":"","confiance":"forte|moyenne|faible"}],"remarques":""}`,
    "Tu es un contrôleur qualité de données d'analyses d'eau et de sol. Rigoureux, tu ne signales que les anomalies probables et tu n'inventes jamais de valeur.");
  fermer();
  if (r.erreur) return avertir(r.erreur);
  const an = (r.data.anomalies || []).filter(a => a && a.code && (cp.parametres || []).some(p => p.code === a.code));
  modale(`<h2>✨ Contrôle des valeurs</h2>
    ${an.length ? `<p>${an.length} point(s) à vérifier. Coche les corrections à appliquer :</p><table><thead><tr><th></th><th>Paramètre</th><th class="num">Saisi</th><th class="num">Proposé</th><th>Pourquoi</th></tr></thead><tbody>
    ${an.map((a, i) => `<tr><td>${a.valeurProposee !== null && a.valeurProposee !== undefined && a.valeurProposee !== "" ? `<input type="checkbox" data-a="${i}" ${a.confiance === "forte" ? "checked" : ""}>` : ""}</td><td><b>${esc(a.code)}</b> ${a.echantillon === "entree" ? "(entrée)" : ""}</td><td class="num">${esc(a.valeurActuelle ?? "")}</td><td class="num">${a.valeurProposee !== null && a.valeurProposee !== undefined ? `<b>${esc(a.valeurProposee)}</b>` : '<span class="note">à vérifier</span>'}</td><td class="note">${esc(a.raison || "")}${a.confiance ? ` (confiance ${esc(a.confiance)})` : ""}</td></tr>`).join("")}</tbody></table>`
      : `<div class="encart">✅ Aucune anomalie probable détectée.</div>`}
    ${r.data.remarques ? `<p class="note">${esc(r.data.remarques)}</p>` : ""}
    <div class="pied"><button class="btn" data-fermer>Fermer</button>${an.some(a => a.valeurProposee) ? '<button class="btn prim" id="ca-ok">Appliquer les corrections cochées</button>' : ""}</div>`,
  (m, f2) => {
    $("#ca-ok", m) && ($("#ca-ok", m).onclick = () => {
      const det = [];
      for (const cb of $$("[data-a]", m)) { if (!cb.checked) continue; const a = an[Number(cb.dataset.a)]; const ech = a.echantillon === "entree" ? "entree" : "sortie";
        const v = (cp.valeurs[a.code] = cp.valeurs[a.code] || {}); det.push(`${a.code} ${ech} : « ${v[ech] ?? ""} » → « ${a.valeurProposee} » (${a.raison || ""})`); v[ech] = String(a.valeurProposee); if (v.calc) delete v.calc[ech]; }
      if (det.length) { ajouterHistorique(cp, "Corrections proposées par l'IA, acceptées", det); calculerParametres(cp); }
      f2(); rendre(); if (det.length) toast(`${det.length} correction(s) appliquée(s) : vérifie puis enregistre.`, 4500);
    });
  });
}

/* ---------- Conseils et ajustements après une analyse ---------- */
async function conseilsIA(cp, ex) {
  const ch = chantier(cp.chantierId); const pt = pointDe(ch, cp.pointId); const prof = profil(cp.profilId);
  const zone = $("#z-ia"); zone.hidden = false; $("#t-ia").innerHTML = `<span class="chargement">${IA} analyse les résultats et prépare ses conseils</span>`; $("#z-ia-actions").innerHTML = "";
  zone.scrollIntoView({ behavior: "smooth", block: "start" });
  const prec = campagnesPoint(cp.pointId).filter(x => x.id !== cp.id && x.date < cp.date).slice(-3);
  const f = fluxCampagne(cp); const k = controlesSaisie(cp); const e = pt ? echeancePoint(ch, pt) : null;
  const autresParams = [...new Set(D.profils.flatMap(p => p.parametres.map(x => x.code)))].filter(code => !(cp.parametres || []).some(p => p.code === code));
  const r = await iaJson(`Analyse cette campagne et donne des conseils concrets d'exploitation et d'ajustement du suivi.
${contexteChantier(ch, 6)}

Campagne analysée : point « ${pt?.nom} », prélèvement du ${dateLocale(cp.date)}${cp.heure ? " à " + cp.heure : ""} (${cp.typePrelevement || "ponctuel"}), laboratoire ${cp.labo || "?"}.
Terrain : météo ${cp.meteo || "?"}, pluie des 3 jours précédents ${cp.pluie72h || "?"} mm, aspect ${(cp.aspect || []).join(", ") || "?"}, état de l'ouvrage : ${cp.etatOuvrage || "non renseigné"}. Observations : ${cp.commentaire || "aucune"}.
Résultats :
${resumeCampagne(cp)}
${f ? `Débit ${fmt(f.debit)} m³/j ; charge hydraulique ${f.tauxHydro !== null ? fmt(f.tauxHydro, 0) + " %" : "?"} ; charge organique ${f.tauxOrga !== null ? fmt(f.tauxOrga, 0) + " %" : "?"}.` : ""}
${k.alertes.length ? "Alertes de cohérence : " + k.alertes.join(" | ") : ""}
${prec.length ? "Campagnes précédentes :\n" + prec.map(x => `Le ${dateLocale(x.date)} :\n${resumeCampagne(x)}`).join("\n") : ""}
Prochaine analyse actuellement prévue : ${e ? dateLocale(e.date) + " (" + e.motif + ")" : "aucune"}.
Paramètres disponibles pour un suivi complémentaire : ${autresParams.join(", ")}.

Consignes : actions de terrain réalistes pour un chef de chantier (filtres plantés, bassins, petites stations). Types d'action possibles : ${typesJournalIA()}.
N'ajuste le suivi que si c'est justifié (dépassement, dérive, doute) ; sinon mets null ou une liste vide.
Réponds en JSON :
{"bilan":"une phrase","explication":"paramètres à surveiller et causes probables, 5 à 10 lignes, listes avec des tirets","actions":[{"type":"id du type","action":"ce qu'il faut faire","priorite":"haute|moyenne|basse","delaiJours":7}],"ajustementSuivi":{"prochaineAnalyseJours":null,"frequenceMois":null,"parametresAAjouter":[],"raison":""},"conseilsPrelevement":""}`);
  if (r.erreur) { $("#t-ia").innerHTML = `<div class="encart danger">${esc(r.erreur)}</div>`; return; }
  const d = r.data || {};
  const texte = `${d.bilan || ""}\n\n${d.explication || ""}${d.conseilsPrelevement ? "\n\nPrélèvement : " + d.conseilsPrelevement : ""}`.trim();
  cp.interpretationIA = texte; cp.interpretationIADate = auj();
  if (ex) { ex.interpretationIA = texte; ex.interpretationIADate = auj(); sauver(); }
  $("#t-ia").innerHTML = `<p><b>${esc(d.bilan || "")}</b></p>${miseEnForme(d.explication || "")}${d.conseilsPrelevement ? `<p class="note">💧 ${esc(d.conseilsPrelevement)}</p>` : ""}`;
  const actions = (d.actions || []).filter(a => a && a.action);
  const aj = d.ajustementSuivi || {};
  const ajParams = (aj.parametresAAjouter || []).map(code => String(code).toUpperCase()).filter(code => autresParams.includes(code));
  const aAjuster = aj.prochaineAnalyseJours || aj.frequenceMois || ajParams.length;
  $("#z-ia-actions").innerHTML = `
    ${actions.length ? `<h3>Actions proposées</h3><table><tbody>${actions.map((a, i) => `<tr><td><input type="checkbox" data-act="${i}" ${a.priorite !== "basse" ? "checked" : ""}></td><td><span class="st ${a.priorite === "haute" ? "hors" : a.priorite === "moyenne" ? "proche" : "vide"}">${esc(a.priorite || "")}</span></td><td>${esc(typeJournal(typeValide(a.type)).nom)}</td><td>${esc(a.action)}</td><td class="note" style="white-space:nowrap">${a.delaiJours ? "sous " + a.delaiJours + " j" : ""}</td></tr>`).join("")}</tbody></table>
      <button class="btn prim petit" id="ia-carnet">📒 Ajouter au carnet d'entretien</button>` : ""}
    ${aAjuster && pt ? `<h3>Ajustement du suivi proposé</h3><div class="encart">${esc(aj.raison || "")}<ul style="margin:6px 0 0">
      ${aj.prochaineAnalyseJours ? `<li><label class="case"><input type="checkbox" id="aj-date" checked> Avancer la prochaine analyse au ${dateLocale(ajoutJours(auj(), Number(aj.prochaineAnalyseJours)))}</label></li>` : ""}
      ${aj.frequenceMois ? `<li><label class="case"><input type="checkbox" id="aj-freq"> Passer à une analyse tous les ${esc(aj.frequenceMois)} mois sur ce point</label></li>` : ""}
      ${ajParams.length ? `<li><label class="case"><input type="checkbox" id="aj-par" checked> Ajouter au suivi : ${esc(ajParams.join(", "))}</label></li>` : ""}</ul>
      <button class="btn petit prim" id="ia-ajust" style="margin-top:8px">Appliquer l'ajustement</button></div>` : ""}`;
  $("#ia-carnet") && ($("#ia-carnet").onclick = () => {
    let n = 0;
    for (const cb of $$("[data-act]")) { if (!cb.checked) continue; const a = actions[Number(cb.dataset.act)];
      journal(ch).push({ id: uid(), type: typeValide(a.type), texte: a.action, fait: false, prevuLe: ajoutJours(auj(), Number(a.delaiJours) || 15), qui: "", source: "ia", priorite: a.priorite || "", date: "", campagneId: cp.id }); n++; }
    sauver(); $("#ia-carnet").disabled = true; toast(`${n} action(s) ajoutée(s) au carnet d'entretien (à faire).`, 4000);
  });
  $("#ia-ajust") && ($("#ia-ajust").onclick = () => {
    const det = [];
    if ($("#aj-date")?.checked) { pt.dateForcee = { date: ajoutJours(auj(), Number(aj.prochaineAnalyseJours)), motif: "Avancée sur conseil de l'IA : " + (aj.raison || ""), poseLe: auj() }; det.push("prochaine analyse au " + dateLocale(pt.dateForcee.date)); }
    if ($("#aj-freq")?.checked) { pt.frequenceMois = String(aj.frequenceMois); det.push("fréquence " + aj.frequenceMois + " mois"); }
    if ($("#aj-par")?.checked) {
      pt.parametresSup = pt.parametresSup || [];
      for (const code of ajParams) { const def = D.profils.flatMap(p => p.parametres).find(p => p.code === code); if (def && !pt.parametresSup.some(p => p.code === code)) pt.parametresSup.push({ ...clone(def), ajouteParIA: true }); }
      det.push("paramètres ajoutés : " + ajParams.join(", "));
    }
    journal(ch).push({ id: uid(), type: "visite", texte: "Ajustement du suivi analytique (conseil IA) : " + det.join(", "), fait: true, date: auj(), qui: utilisateur(), source: "ia" });
    sauver(); $("#ia-ajust").disabled = true; toast("Suivi ajusté : " + det.join(", "), 5000);
  });
}

/* ---------- Plan d'entretien sur 12 mois ---------- */
async function planEntretienIA(ch) {
  const fermer = modale(`<h2>✨ Plan d'entretien</h2><p class="chargement">${IA} prépare un plan d'entretien sur 12 mois</p>`);
  const r = await iaJson(`Propose un plan d'entretien sur les 12 prochains mois pour cet ouvrage, adapté à son type, à ses résultats et à ce qui a déjà été fait. Aujourd'hui : ${dateLocale(auj())}.
${contexteChantier(ch, 4)}
Types d'action possibles : ${typesJournalIA()}.
Une ligne par intervention datée (si une action se répète, propose seulement les 1 ou 2 prochaines occurrences). 4 à 10 actions.
Réponds en JSON : {"actions":[{"type":"id","action":"","delaiJours":30,"priorite":"haute|moyenne|basse"}],"remarques":""}`);
  fermer();
  if (r.erreur) return avertir(r.erreur);
  const actions = (r.data.actions || []).filter(a => a && a.action);
  modale(`<h2>✨ Plan d'entretien proposé — ${esc(ch.nom)}</h2>
    <table><tbody>${actions.map((a, i) => `<tr><td><input type="checkbox" data-pa="${i}" checked></td><td style="white-space:nowrap">${dateLocale(ajoutJours(auj(), Number(a.delaiJours) || 30))}</td><td>${esc(typeJournal(typeValide(a.type)).nom)}</td><td>${esc(a.action)}</td></tr>`).join("") || '<tr><td class="vide-msg">Aucune action proposée.</td></tr>'}</tbody></table>
    ${r.data.remarques ? `<p class="note">${esc(r.data.remarques)}</p>` : ""}
    <div class="pied"><button class="btn" data-fermer>Annuler</button><button class="btn prim" id="pa-ok" ${actions.length ? "" : "disabled"}>Ajouter au carnet</button></div>`,
  (m, f2) => {
    $("#pa-ok", m).onclick = () => {
      let n = 0;
      for (const cb of $$("[data-pa]", m)) { if (!cb.checked) continue; const a = actions[Number(cb.dataset.pa)];
        journal(ch).push({ id: uid(), type: typeValide(a.type), texte: a.action, fait: false, prevuLe: ajoutJours(auj(), Number(a.delaiJours) || 30), qui: "", source: "ia", priorite: a.priorite || "", date: "" }); n++; }
      sauver(); f2(); aller("chantier", { id: ch.id }); toast(`${n} action(s) planifiée(s).`);
    };
  });
}

/* ---------- Analyse IA de tout le parc ---------- */
async function analyseParcIA() {
  const z = $("#z-parc-ia"); if (!z) return;
  z.innerHTML = `<div class="carte"><h2>✨ Analyse du parc</h2><p class="chargement">${IA} analyse l'ensemble des ouvrages</p></div>`;
  const chs = D.chantiers.filter(ch => !ch.archive && iaPermise(ch));
  const lignes = chs.map(ch => {
    const s = stats12mois(ch); const d = campagnesChantier(ch.id).find(x => !x.duplicataDe && Object.keys(x.valeurs || {}).length);
    const tend = (ch.points || []).flatMap(pt => tendancesPoint(ch, pt)).map(t => t.texte);
    const ech = (ch.points || []).map(pt => echeancePoint(ch, pt)).filter(Boolean).map(e => `${e.pointNom} ${dateLocale(e.date)} (${e.etatLib})`);
    const ouv = (ch.journal || []).filter(j => j.fait === false).map(j => `${typeJournal(j.type).nom} prévu ${dateLocale(j.prevuLe)}`);
    return `[${ch.id}] ${ch.nom} — ${typeOuvrage(ch.typeOuvrage).nom}${ch.eh ? ", " + ch.eh + " EH" : ""}, ${ch.commune || ""}. 12 mois : ${s.n} campagnes, ${s.hors} avec dépassement${s.charge !== null ? ", charge organique moy. " + fmt(s.charge, 0) + " %" : ""}. Dernière : ${d ? dateLocale(d.date) + " " + LIB_ST[evaluerCampagne(d).statut] : "aucune"}. Dérives : ${tend.join(" ; ") || "aucune"}. Échéances : ${ech.join(" ; ") || "aucune"}. Actions ouvertes : ${ouv.join(" ; ") || "aucune"}.`;
  });
  const att = resultatsAttendus().filter(x => x.jours > (R().delaiResultatsJours || 15)).length;
  const r = await iaJson(`Tu aides un chef de chantier à piloter le suivi de tous ses ouvrages (phyto-épuration, bassins, stations, sols). Aujourd'hui : ${dateLocale(auj())}.
Ouvrages :
${lignes.join("\n")}
${att ? `${att} résultat(s) de laboratoire en retard.` : ""}
Donne une synthèse courte puis les priorités concrètes (5 à 8), du plus urgent au moins urgent. Pour chaque priorité, indique l'identifiant entre crochets de l'ouvrage concerné (ou null si général). Types d'action : ${typesJournalIA()}.
Réponds en JSON : {"synthese":"4 à 6 lignes","priorites":[{"chantierId":"id ou null","action":"","type":"id","priorite":"haute|moyenne|basse","delaiJours":7}]}`);
  if (r.erreur) { z.innerHTML = `<div class="carte"><div class="encart danger">${esc(r.erreur)}</div></div>`; return; }
  const pr = (r.data.priorites || []).filter(p => p && p.action);
  z.innerHTML = `<div class="carte"><div class="entete" style="margin-bottom:4px"><h2>✨ Analyse du parc</h2><button class="btn petit" id="f-parc">Fermer</button></div>
    <div class="ia-texte">${miseEnForme(r.data.synthese || "")}</div>
    ${pr.length ? `<h3>Priorités</h3><table><tbody>${pr.map((p, i) => { const ch = chantier(p.chantierId); return `<tr><td><span class="st ${p.priorite === "haute" ? "hors" : p.priorite === "moyenne" ? "proche" : "vide"}">${esc(p.priorite || "")}</span></td><td><b>${esc(ch?.nom || "Général")}</b></td><td>${esc(p.action)}</td><td style="white-space:nowrap">${ch ? `<button class="btn petit" data-pc="${i}">📒 Au carnet</button>` : ""}</td></tr>`; }).join("")}</tbody></table>` : ""}
    <p class="note">Avis indicatif généré par IA à partir des données d'AquaSol.</p></div>`;
  $("#f-parc").onclick = () => (z.innerHTML = "");
  $$("[data-pc]", z).forEach(b => b.onclick = () => { const p = pr[Number(b.dataset.pc)]; const ch = chantier(p.chantierId);
    journal(ch).push({ id: uid(), type: typeValide(p.type), texte: p.action, fait: false, prevuLe: ajoutJours(auj(), Number(p.delaiJours) || 15), qui: "", source: "ia", priorite: p.priorite || "", date: "" });
    sauver(); b.disabled = true; b.textContent = "✔︎ Ajouté"; });
}

/* ---------- Conseils pour une tournée ---------- */
async function conseilsTourneeIA(t) {
  const z = $("#z-tia"); if (!z) return;
  z.innerHTML = `<div class="carte"><h2>✨ Conseils pour la tournée</h2><p class="chargement">${IA} prépare ses conseils</p></div>`;
  const desc = t.arrets.map((a, i) => { const ch = chantier(a.chantierId), pt = pointDe(ch, a.pointId), pr = profil(pt?.profilId); const fam = [...new Set((a.flacons || []).map(f => FAMILLES_FLACONS[f.famille]?.nom))];
    return `${i + 1}. ${ch?.nom} (${ch?.commune || "?"}) — ${pt?.nom} — ${pr?.nom.split(" — ")[0]} — flacons : ${fam.join(", ") || "aucun"} — labo : ${organisme(a.laboId)?.nom || "?"} — ${a.motif || ""}${a.fait ? " [FAIT]" : ""}`; }).join("\n");
  const r = await appelGemini([{ text: `Tournée de prélèvements du ${dateLocale(t.date)} (${t.arrets.length} arrêts, environ ${fmt(kmTournee(t).total, 0)} km) :
${desc}
Donne des conseils pratiques et courts (12 lignes max) : ordre de passage (bactériologie et délais d'acheminement au labo), regroupement par laboratoire, matériel et conservation, points d'attention sur certains ouvrages (contre-analyses, dérives), horaires à respecter.` }]);
  z.innerHTML = `<div class="carte"><div class="entete" style="margin-bottom:4px"><h2>✨ Conseils pour la tournée</h2><button class="btn petit" id="f-tia">Fermer</button></div>${r.erreur ? `<div class="encart danger">${esc(r.erreur)}</div>` : `<div class="ia-texte">${miseEnForme(r.texte)}</div>`}</div>`;
  $("#f-tia").onclick = () => (z.innerHTML = "");
}

/* ---------- Assistant IA : boutons supplémentaires ---------- */
const vueIABase = VUES.ia;
VUES.ia = (c, params) => {
  vueIABase(c, params);
  const ch = chantier(params.chantierId ?? D.chantiers.filter(x => iaPermise(x))[0]?.id);
  const zone = $$(".carte .actions", c)[0]; if (!zone) return;
  if (ch) {
    zone.insertAdjacentHTML("beforeend", `<button class="btn petit ia" id="ia-plan">✨ Plan d'entretien → carnet</button><button class="btn petit" data-q2="Analyse les dérives et la charge de l'ouvrage : que faut-il ajuster dans l'exploitation pour améliorer les résultats ?">Améliorer les résultats</button><button class="btn petit" data-q2="Le suivi analytique (points, paramètres, fréquences) est-il adapté à cet ouvrage ? Propose des ajustements justifiés.">Ajuster le suivi</button>`);
    $("#ia-plan", c).onclick = () => planEntretienIA(ch);
  } else {
    zone.insertAdjacentHTML("beforeend", `<button class="btn petit" data-q2="Quels sont les gestes à faire chaque mois pour garder un filtre planté de roseaux en bon état ?">Entretien d'un filtre planté</button>`);
  }
  $$("[data-q2]", c).forEach(b => b.onclick = () => { const q = $("#ia-q", c); q.value = b.dataset.q2; $("#ia-go", c).click(); });
};
