// AquaSol — documents : bilan annuel, courriers, cahier de vie, espace client, contrat de suivi (devis global), import PhytoQuant
"use strict";

const anneesDe = (ch) => { const s = new Set(campagnesChantier(ch.id).map(c => c.date.slice(0, 4))); for (const j of ch.journal || []) if (j.date) s.add(j.date.slice(0, 4)); s.add(auj().slice(0, 4)); return [...s].sort().reverse(); };
const campagnesAnnee = (ch, an) => campagnesChantier(ch.id).filter(c => !c.duplicataDe && c.date.startsWith(an) && Object.keys(c.valeurs || {}).length).sort((a, b) => a.date.localeCompare(b.date));
function familleOuvrage(ch) { const t = typeOuvrage(ch.typeOuvrage); if (t.estPhyto) return "phyto"; if (["station"].includes(t.id)) return "station"; if (["baignade", "bassin", "pluvial"].includes(t.id)) return "bassin"; return null; }
function serviceControle(ch) { const t = typeOuvrage(ch.typeOuvrage); return organisme(t.id === "phyto_anc" ? "org_spanc" : ["phyto_collectif", "station", "pluvial", "bassin"].includes(t.id) ? "org_ddt" : t.id === "baignade" || t.id === "puits" ? "org_ars" : "org_spanc"); }
function seuilTexte(p) { const mi = p.min !== null && p.min !== undefined, ma = p.max !== null && p.max !== undefined; return (mi && ma ? `${fmt(Number(p.min))} – ${fmt(Number(p.max))}` : ma ? `≤ ${fmt(Number(p.max))}` : mi ? `≥ ${fmt(Number(p.min))}` : "—") + (p.rendementMin ? ` ou rdt ≥ ${p.rendementMin} %` : ""); }

/* ---------- Statistiques d'une année ---------- */
function statsAnnee(ch, an) {
  const camps = campagnesAnnee(ch, an);
  const ev = camps.map(evaluerCampagne);
  const res = { camps, n: camps.length, ok: ev.filter(e => e.statut === "ok").length, proche: ev.filter(e => e.statut === "proche").length, hors: ev.filter(e => e.statut === "hors").length, points: [] };
  res.taux = res.n ? (res.n - res.hors) / res.n * 100 : null;
  for (const pt of ch.points || []) {
    const cs = camps.filter(c => c.pointId === pt.id); const pr = profil(pt.profilId); if (!cs.length || !pr) continue;
    const lignes = [];
    for (const p of pr.parametres) {
      const vals = cs.map(c => lireValeur(c.valeurs?.[p.code]?.sortie)).filter(Boolean); if (!vals.length) continue;
      const num = vals.filter(v => !v.inf).map(v => v.val);
      const rd = cs.map(c => evaluerParam(p, c.valeurs?.[p.code] || {}).rendement).filter(x => x !== null && x !== undefined);
      lignes.push({ p, n: vals.length, nInf: vals.filter(v => v.inf).length, min: num.length ? Math.min(...num) : null, max: num.length ? Math.max(...num) : null, moy: num.length ? num.reduce((a, b) => a + b, 0) / num.length : null,
        depass: cs.filter(c => c.valeurs?.[p.code] && evaluerParam(p, c.valeurs[p.code]).statut === "hors").length, rdt: rd.length ? rd.reduce((a, b) => a + b, 0) / rd.length : null });
    }
    const fl = cs.map(fluxCampagne).filter(Boolean);
    const moyF = (k) => { const l = fl.map(f => f[k]).filter(x => x !== null && x !== undefined); return l.length ? l.reduce((a, b) => a + b, 0) / l.length : null; };
    res.points.push({ pt, pr, cs, lignes, debit: moyF("debit"), tauxOrga: moyF("tauxOrga"), tauxHydro: moyF("tauxHydro") });
  }
  res.journal = (ch.journal || []).filter(j => (j.date || j.prevuLe || "").startsWith(an)).sort((a, b) => String(a.date || a.prevuLe).localeCompare(String(b.date || b.prevuLe)));
  res.cout = camps.reduce((s, c) => s + (coutCampagne(c) || 0), 0);
  return res;
}
function conclusionAuto(ch, an, st) {
  if (!st.n) return `Aucune analyse n'a été réalisée sur ${ch.nom} en ${an}.`;
  const hors = st.points.flatMap(p => p.lignes.filter(l => l.depass).map(l => `${l.p.nom} (${l.depass} dépassement${l.depass > 1 ? "s" : ""})`));
  const tend = (ch.points || []).flatMap(pt => tendancesPoint(ch, pt));
  return `En ${an}, ${st.n} campagne(s) d'analyses ont été réalisées. ${st.hors ? `${st.hors} campagne(s) présentent au moins un dépassement : ${hors.join(", ")}.` : "Toutes les campagnes respectent les valeurs de référence."}`
    + (tend.length ? ` Points de vigilance : ${tend.map(t => t.texte).join(" ")}` : "")
    + (st.journal.filter(j => j.fait !== false).length ? ` ${st.journal.filter(j => j.fait !== false).length} intervention(s) d'entretien ont été enregistrées.` : "");
}

/* ---------- Bilan annuel ---------- */
function ouvrirBilanAnnuel(ch) {
  const annees = anneesDe(ch);
  let an = annees.find(a => campagnesAnnee(ch, a).length) || annees[0];
  modale(`<h2>Bilan annuel de fonctionnement</h2>
    <label class="champ">Année<select id="ba-an">${annees.map(a => `<option ${a === an ? "selected" : ""}>${a}</option>`).join("")}</select></label>
    <div id="ba-resume" class="note" style="margin:8px 0"></div>
    <label class="champ">Conclusion et recommandations<textarea id="ba-conc" rows="7"></textarea></label>
    <div class="pied"><button class="btn ia" id="ba-ia" ${iaPermise(ch) ? "" : "disabled"}>✨ Rédiger avec l'IA</button><span style="flex:1"></span><button class="btn" data-fermer>Annuler</button><button class="btn prim" id="ba-ok">Créer le PDF</button></div>`,
  (m, fermer) => {
    const maj = () => { an = $("#ba-an", m).value; const st = statsAnnee(ch, an); $("#ba-resume", m).textContent = `${st.n} campagne(s), ${st.hors} avec dépassement, ${st.journal.length} entrée(s) du carnet.`; $("#ba-conc", m).value = ch.bilans?.[an]?.conclusion || conclusionAuto(ch, an, st); };
    $("#ba-an", m).onchange = maj; maj();
    $("#ba-ia", m).onclick = async () => {
      const st = statsAnnee(ch, an); const b = $("#ba-ia", m); b.disabled = true; b.textContent = "✨ Rédaction…";
      const r = await appelGemini([{ text: `Rédige la conclusion du bilan annuel ${an} de cet ouvrage, pour le client et le service de contrôle : 8 à 12 lignes, phrases simples, sans titre.
1) État de fonctionnement sur l'année, 2) points forts, 3) dépassements ou dérives et leurs causes probables, 4) recommandations d'exploitation et de suivi pour l'année suivante.
${contexteChantier(ch, 12)}
Statistiques ${an} : ${st.n} campagnes, ${st.hors} avec dépassement.
${st.points.map(p => `Point ${p.pt.nom} : ${p.lignes.map(l => `${l.p.code} moy ${fmt(l.moy)} max ${fmt(l.max)} ${l.p.unite}${l.rdt !== null ? ` rdt moy ${fmt(l.rdt, 0)} %` : ""}${l.depass ? ` (${l.depass} dépassement)` : ""}`).join("; ")}${p.tauxOrga !== null ? `; charge organique moyenne ${fmt(p.tauxOrga, 0)} %` : ""}`).join("\n")}
Carnet d'entretien ${an} : ${st.journal.map(j => `${dateLocale(j.date || j.prevuLe)} ${typeJournal(j.type).nom} ${j.texte || ""}${j.fait === false ? " (prévu)" : ""}`).join("; ") || "aucune entrée"}` }]);
      b.disabled = false; b.textContent = "✨ Rédiger avec l'IA";
      if (r.erreur) return toast(r.erreur, 5000);
      $("#ba-conc", m).value = r.texte.replace(/\*\*/g, "").trim();
    };
    $("#ba-ok", m).onclick = async () => {
      const conclusion = $("#ba-conc", m).value.trim();
      ch.bilans = ch.bilans || {}; ch.bilans[an] = { conclusion, edite: maintenant() }; sauver();
      fermer(); await bilanAnnuelPdf(ch, an, conclusion);
    };
  });
}
async function bilanAnnuelPdf(ch, an, conclusion) {
  const st = statsAnnee(ch, an);
  let corps = `<div class="encadre" style="display:flex;gap:24px;flex-wrap:wrap"><div><b>Période :</b> année ${an}</div><div><b>Campagnes :</b> ${st.n}</div><div><b>Conformes :</b> ${st.ok}</div><div><b>Proches du seuil :</b> ${st.proche}</div><div><b>Avec dépassement :</b> ${st.hors}</div><div><b>Taux de conformité :</b> ${st.taux !== null ? fmt(st.taux, 0) + " %" : "—"}</div></div>`;
  for (const p of st.points) {
    const e = echeancePoint(ch, p.pt);
    corps += `<h2>${esc(p.pt.nom)}</h2><p class="n">${esc(p.pr.nom)} — ${esc(p.pr.source)}<br>Prochaine analyse prévue : <b>${e ? dateLocale(e.date) : "—"}</b>${p.debit !== null ? ` — débit moyen ${fmt(p.debit)} m³/j` : ""}${p.tauxOrga !== null ? ` — charge organique moyenne ${fmt(p.tauxOrga, 0)} %` : ""}${p.tauxHydro !== null ? ` — charge hydraulique ${fmt(p.tauxHydro, 0)} %` : ""}</p>
      <table><thead><tr><th>Paramètre</th><th>Unité</th><th>Référence</th><th class="num">Nb</th><th class="num">Mini</th><th class="num">Moyenne</th><th class="num">Maxi</th>${p.pr.rendement ? '<th class="num">Rdt moyen</th>' : ""}<th class="num">Dépassements</th></tr></thead><tbody>
      ${p.lignes.map(l => `<tr><td>${esc(l.p.nom)}</td><td>${esc(l.p.unite)}</td><td>${seuilTexte(l.p)}</td><td class="num">${l.n}${l.nInf ? ` <span class="n">(${l.nInf} &lt; LQ)</span>` : ""}</td><td class="num">${fmt(l.min)}</td><td class="num">${fmt(l.moy)}</td><td class="num">${fmt(l.max)}</td>${p.pr.rendement ? `<td class="num">${l.rdt !== null ? fmt(l.rdt, 0) + " %" : "—"}</td>` : ""}<td class="num ${l.depass ? "hors" : ""}">${l.depass}</td></tr>`).join("")}</tbody></table>
      <table><thead><tr><th>Date</th><th>Laboratoire</th><th>N° rapport</th><th>Type de prélèvement</th><th>Étape</th><th>Résultat</th></tr></thead><tbody>
      ${p.cs.map(c => { const s = evaluerCampagne(c).statut; return `<tr><td>${dateLocale(c.date)}</td><td>${esc(c.labo || "")}</td><td>${esc(c.rapport || "")}</td><td>${esc(c.typePrelevement || "")}</td><td>${esc(ETAPES[c.statut || "saisi"].nom)}</td><td class="${clsSt(s)}">${esc(LIB_ST[s])}</td></tr>`; }).join("")}</tbody></table>`;
    const principaux = p.lignes.filter(l => ["DBO5", "DCO", "MES", "NH4", "ECOLI", "PT"].includes(l.p.code) && l.n >= 2).slice(0, 2);
    for (const l of principaux) corps += `<h3>${esc(l.p.nom)} (${esc(l.p.unite)}) — historique</h3>${graphiqueSvg(campagnesPoint(p.pt.id), l.p, "sortie")}`;
  }
  corps += `<h2>Carnet d'entretien ${an}</h2>${st.journal.length ? `<table><thead><tr><th>Date</th><th>Type</th><th>Description</th><th>Intervenant</th></tr></thead><tbody>${st.journal.map(j => `<tr><td>${dateLocale(j.date || j.prevuLe)}${j.fait === false ? " (prévu)" : ""}</td><td>${esc(typeJournal(j.type).nom)}</td><td>${esc(j.texte || "")}${j.quantite ? " — " + esc(j.quantite) : ""}</td><td>${esc(j.qui || "")}</td></tr>`).join("")}</tbody></table>` : '<p class="n">Aucune entrée.</p>'}
    <h2>Conclusion et recommandations</h2><div class="encadre" style="white-space:pre-wrap">${esc(conclusion || conclusionAuto(ch, an, st))}</div>`;
  return exporterDoc(`Bilan-annuel-${an}-${ch.nom}`, docHtml(`Bilan annuel ${an}`, corps, { chantier: ch }));
}

/* ---------- Courriers types ---------- */
const MODELES_COURRIER = {
  resultats: "Compte rendu des résultats d'analyse",
  depassement: "Information : dépassement constaté",
  rappel: "Rappel : prochaine analyse à programmer",
  bilan: "Envoi du bilan annuel"
};
function texteCourrier(modele, ch) {
  const cp = campagnesChantier(ch.id).find(c => !c.duplicataDe && Object.keys(c.valeurs || {}).length);
  const ev = cp ? evaluerCampagne(cp) : null;
  const horsL = cp ? (cp.parametres || []).filter(p => ev.details[p.code]?.statut === "hors").map(p => `- ${p.nom} : ${cp.valeurs[p.code].sortie} ${p.unite} (référence ${seuilTexte(p)})`) : [];
  const prochaine = (ch.points || []).map(pt => echeancePoint(ch, pt)).filter(Boolean).sort((a, b) => a.date.localeCompare(b.date))[0];
  const taches = (ch.journal || []).filter(j => j.fait === false).map(j => `- ${typeJournal(j.type).nom}${j.texte ? " : " + j.texte : ""}${j.prevuLe ? " (prévu le " + dateLocale(j.prevuLe) + ")" : ""}`);
  const ouvr = `${typeOuvrage(ch.typeOuvrage).nom.toLowerCase()}${ch.commune ? " situé à " + ch.commune : ""}`;
  const fin = "\n\nNous restons à votre disposition pour tout renseignement complémentaire.\n\nVeuillez agréer, Madame, Monsieur, l'expression de nos salutations distinguées.";
  const t = {
    resultats: cp ? `Madame, Monsieur,\n\nNous vous transmettons les résultats des analyses réalisées le ${dateLocale(cp.date)} sur votre ${ouvr}${cp.labo ? " par le laboratoire " + cp.labo : ""}.\n\n${horsL.length ? "Les paramètres suivants dépassent les valeurs de référence :\n" + horsL.join("\n") + `\n\nUne analyse de contrôle sera réalisée dans les ${R().contreDelaiJours} jours.` : "L'ensemble des résultats respecte les valeurs de référence applicables à l'ouvrage."}${taches.length ? "\n\nLes actions suivantes sont prévues :\n" + taches.join("\n") : ""}${prochaine ? `\n\nLa prochaine analyse est prévue le ${dateLocale(prochaine.date)}.` : ""}${fin}` : `Madame, Monsieur,\n\nAucun résultat d'analyse n'est encore enregistré pour cet ouvrage.${fin}`,
    depassement: `Madame, Monsieur,\n\nLes analyses réalisées${cp ? " le " + dateLocale(cp.date) : ""} sur votre ${ouvr} mettent en évidence un dépassement des valeurs de référence :\n${horsL.join("\n") || "- (à compléter)"}\n\nNous avons engagé les actions suivantes :\n${taches.join("\n") || "- (à compléter)"}\n\nUne analyse de contrôle sera réalisée dans les ${R().contreDelaiJours} jours afin de vérifier le retour à la normale.${fin}`,
    rappel: `Madame, Monsieur,\n\nNous vous informons que le prochain contrôle analytique de votre ${ouvr} est à programmer${prochaine ? " pour le " + dateLocale(prochaine.date) : ""}.\n\nNous vous proposerons prochainement une date d'intervention. L'accès à l'ouvrage et aux regards de prélèvement devra être possible ce jour-là.${fin}`,
    bilan: `Madame, Monsieur,\n\nVous trouverez ci-joint le bilan annuel de fonctionnement de votre ${ouvr}, établi à partir des analyses réalisées et des interventions d'entretien de l'année.\n\nCe document est à conserver avec le cahier de vie de l'installation${serviceControle(ch) ? " et peut être transmis au " + serviceControle(ch).nom.split(" — ")[0] : ""}.${fin}`
  };
  const objets = { resultats: `Résultats d'analyse — ${ch.nom}`, depassement: `Dépassement constaté — ${ch.nom}`, rappel: `Prochaine analyse — ${ch.nom}`, bilan: `Bilan annuel de fonctionnement — ${ch.nom}` };
  return { objet: objets[modele], corps: t[modele] };
}
function ouvrirCourrier(ch, modeleInitial) {
  let modele = modeleInitial || "resultats";
  modale(`<h2>Courrier au client</h2>
    <div class="grille g2"><label class="champ">Modèle<select id="co-mod">${Object.entries(MODELES_COURRIER).map(([k, v]) => `<option value="${k}" ${k === modele ? "selected" : ""}>${v}</option>`).join("")}</select></label>
    <label class="champ">Lieu et date<input id="co-lieu" value="${esc((R().villeEntreprise || "") ? R().villeEntreprise + ", le " : "Le ")}${dateLocale(auj())}"></label></div>
    <label class="champ">Destinataire<textarea id="co-dest" rows="3">${esc([ch.client, ch.adresse, ch.commune].filter(Boolean).join("\n"))}</textarea></label>
    <label class="champ">Objet<input id="co-obj"></label>
    <label class="champ">Texte<textarea id="co-txt" rows="12"></textarea></label>
    <label class="case" style="margin-top:6px"><input type="checkbox" id="co-carnet" checked> Noter l'envoi dans le carnet d'entretien</label>
    <div class="pied"><button class="btn ia" id="co-ia" ${iaPermise(ch) ? "" : "disabled"}>✨ Améliorer avec l'IA</button><span style="flex:1"></span><button class="btn" data-fermer>Annuler</button><button class="btn prim" id="co-ok">Créer le PDF</button></div>`,
  (m, fermer) => {
    const remplir = () => { modele = $("#co-mod", m).value; const t = texteCourrier(modele, ch); $("#co-obj", m).value = t.objet; $("#co-txt", m).value = t.corps; };
    $("#co-mod", m).onchange = remplir; remplir();
    $("#co-ia", m).onclick = async () => {
      const b = $("#co-ia", m); b.disabled = true; b.textContent = "✨ Rédaction…";
      const r = await appelGemini([{ text: `Améliore ce courrier professionnel destiné à un client (particulier ou commune). Garde les faits et chiffres exacts, ton courtois et clair, sans jargon. Rends uniquement le texte du courrier (de la formule d'appel à la formule de politesse), sans objet ni signature.
Données de l'ouvrage :\n${contexteChantier(ch, 3)}\n\nCourrier à améliorer :\n${$("#co-txt", m).value}` }]);
      b.disabled = false; b.textContent = "✨ Améliorer avec l'IA";
      if (r.erreur) return toast(r.erreur, 5000);
      $("#co-txt", m).value = r.texte.replace(/\*\*/g, "").trim();
    };
    $("#co-ok", m).onclick = async () => {
      const dest = $("#co-dest", m).value, obj = $("#co-obj", m).value, txt = $("#co-txt", m).value, lieu = $("#co-lieu", m).value;
      if ($("#co-carnet", m).checked) { journal(ch).push({ id: uid(), date: auj(), type: "courrier", texte: obj, qui: utilisateur(), fait: true }); sauver(); }
      fermer();
      const corps = `<div style="display:flex;justify-content:space-between;margin-bottom:28px"><div><b>${esc(R().entreprise)}</b>${R().adresseEntreprise ? "<br>" + esc(R().adresseEntreprise).replace(/\n/g, "<br>") : ""}</div>
        <div style="width:46%;padding-top:30px">${esc(dest).replace(/\n/g, "<br>")}</div></div>
        <p style="text-align:right">${esc(lieu)}</p><p><b>Objet :</b> ${esc(obj)}</p><div style="white-space:pre-wrap;font-size:12px;line-height:1.6;margin-top:16px">${esc(txt)}</div>
        <p style="margin-top:28px;margin-left:55%">${esc(utilisateur())}<br>${esc(R().entreprise)}</p>`;
      await exporterDoc(`Courrier-${modele}-${ch.nom}-${auj()}`, docHtml(obj, corps, { sansEntete: true, pied: false, css: "body{font-size:12px} @page{margin:20mm}" }));
      if (vueCourante === "chantier") aller("chantier", { id: ch.id });
    };
  });
}

/* ---------- Cahier de vie ---------- */
function ouvrirCahierDeVie(ch) {
  const annees = anneesDe(ch);
  const srv = serviceControle(ch);
  modale(`<h2>Cahier de vie</h2>
    <p class="note">Structure du modèle officiel pour les petits systèmes d'assainissement (sections 1 à 3). Le document est prérempli à partir du chantier, des points de prélèvement, des analyses et du carnet d'entretien.</p>
    <div class="grille g2">
      <label class="champ">Propriétaire / maître d'ouvrage<input id="cv-prop" value="${esc(ch.client || "")}"></label>
      <label class="champ">Exploitant<input id="cv-expl" value="${esc(ch.exploitant || R().entreprise)}"></label>
      <label class="champ">Service de contrôle<input id="cv-srv" value="${esc(ch.serviceControle || srv?.nom || "")}"></label>
      <label class="champ">Année de la section 3 (suivi)<select id="cv-an">${annees.map(a => `<option>${a}</option>`).join("")}</select></label>
    </div>
    <label class="case" style="margin-top:8px"><input type="checkbox" id="cv-tout" checked> Inclure les sections 1 et 2 (description et organisation de la surveillance)</label>
    <div class="pied"><button class="btn" data-fermer>Annuler</button><button class="btn prim" id="cv-ok">Créer le PDF</button></div>`,
  (m, fermer) => {
    $("#cv-ok", m).onclick = async () => {
      const o = { prop: $("#cv-prop", m).value, expl: $("#cv-expl", m).value, srv: $("#cv-srv", m).value, an: $("#cv-an", m).value, tout: $("#cv-tout", m).checked };
      ch.exploitant = o.expl; ch.serviceControle = o.srv; sauver();
      fermer(); await cahierDeViePdf(ch, o);
    };
  });
}
async function cahierDeViePdf(ch, o) {
  const t = typeOuvrage(ch.typeOuvrage); const st = statsAnnee(ch, o.an); const fam = familleOuvrage(ch);
  const j = (filtre) => (ch.journal || []).filter(x => x.fait !== false && (x.date || "").startsWith(o.an) && filtre(typeJournal(x.type)));
  const tabJ = (l) => l.length ? `<table><thead><tr><th>Date</th><th>Nature</th><th>Description</th><th>Intervenant</th></tr></thead><tbody>${l.map(x => `<tr><td>${dateLocale(x.date)}</td><td>${esc(typeJournal(x.type).nom)}</td><td>${esc(x.texte || "")}${x.quantite ? " — " + esc(x.quantite) : ""}</td><td>${esc(x.qui || "")}</td></tr>`).join("")}</tbody></table>` : `<p class="n">Néant.</p>`;
  const labos = [...new Set(campagnesChantier(ch.id).map(c => c.labo).filter(Boolean))];
  let corps = `<div class="encadre"><b>Propriétaire / maître d'ouvrage :</b> ${esc(o.prop || "")}<br><b>Exploitant :</b> ${esc(o.expl || "")}<br><b>Service en charge du contrôle :</b> ${esc(o.srv || "")}<br><b>Ouvrage :</b> ${esc(ch.nom)} — ${esc(t.nom)}${ch.eh ? ", " + esc(ch.eh) + " EH" : ""} — ${esc([ch.adresse, ch.commune].filter(Boolean).join(", "))}</div>`;
  if (o.tout) {
    corps += `<h2>Section 1 — Description, exploitation et gestion</h2>
      <h3>1.1 Description</h3><table><tbody>
        <tr><th>Type d'ouvrage</th><td>${esc(t.nom)}</td></tr><tr><th>Capacité</th><td>${ch.eh ? esc(ch.eh) + " équivalents-habitants" : "à préciser"}</td></tr>
        <tr><th>Mise en service</th><td>${dateLocale(ch.miseEnService)}</td></tr><tr><th>Localisation</th><td>${esc([ch.adresse, ch.commune].filter(Boolean).join(", "))}${ch.lat ? ` — GPS ${esc(ch.lat)}, ${esc(ch.lon)}` : ""}</td></tr>
        <tr><th>Description du système</th><td style="white-space:pre-wrap">${esc(ch.notes || "Collecte, prétraitement, traitement et évacuation des eaux traitées : à compléter.")}</td></tr></tbody></table>
      <h3>1.2 Schéma de l'installation</h3><p class="n">Joindre le plan ou le synoptique de l'installation (plan de récolement, plan d'exécution).</p>
      <h3>1.3 Programme d'exploitation</h3><table><thead><tr><th>Action</th><th>Fréquence</th><th>Opérateur</th></tr></thead><tbody>
        ${(ENTRETIEN_CONSEILLE[fam] || []).map(([a, f]) => `<tr><td>${esc(a)}</td><td>${esc(f)}</td><td>${esc(o.expl || "")}</td></tr>`).join("")}
        ${(ch.journal || []).filter(x => x.fait === false).map(x => `<tr><td>${esc(typeJournal(x.type).nom)}${x.texte ? " — " + esc(x.texte) : ""}</td><td>Prévu le ${dateLocale(x.prevuLe)}</td><td>${esc(x.qui || o.expl || "")}</td></tr>`).join("")}
        ${(ch.points || []).map(pt => { const pr = profil(pt.profilId); const f = pr ? frequenceMois(ch, pt, pr) : {}; return `<tr><td>Analyses — ${esc(pt.nom)} (${esc(pr?.nom.split(" — ")[0] || "")})</td><td>${pr?.recurrence === "ponctuel" ? "Ponctuelle" : f.mois ? "Tous les " + f.mois + " mois" : "—"}</td><td>${esc(labos[0] || "Laboratoire")}</td></tr>`; }).join("")}
      </tbody></table>
      <h2>Section 2 — Organisation de la surveillance</h2>
      <h3>2.1 Méthodes de suivi</h3><table><thead><tr><th>Point</th><th>Paramètres</th><th>Fréquence</th><th>Mode de prélèvement</th><th>Qui analyse</th></tr></thead><tbody>
        ${(ch.points || []).map(pt => { const pr = profil(pt.profilId); const f = pr ? frequenceMois(ch, pt, pr) : {}; const der = campagnesPoint(pt.id).slice(-1)[0]; const terr = pr?.exigence?.terrain || [];
          return `<tr><td>${esc(pt.nom)}</td><td>${esc([...(pr?.parametres || []), ...(pt.parametresSup || [])].filter(p => !p.formule).map(p => p.code).join(", "))}</td><td>${pr?.recurrence === "ponctuel" ? "Ponctuelle" : f.mois ? f.mois + " mois" : "—"}</td><td>${esc(der?.typePrelevement || "Ponctuel")}</td>
          <td>${terr.length ? "Mesures in situ par l'exploitant : " + esc(terr.join(", ")) + "<br>" : ""}${esc(LIB_NIVEAU[pr?.exigence?.niveau] || "Laboratoire")}${der?.labo ? " — " + esc(der.labo) : ""}</td></tr>`; }).join("")}</tbody></table>
      <p class="n">Débit : ${campagnesChantier(ch.id).some(c => c.debit) ? "mesuré ou estimé lors des prélèvements (comptage de bâchées, débitmètre)" : "à préciser"}. Boues / matières de vidange : suivi dans le carnet d'entretien.</p>
      <h3>2.2 Organisation</h3><p>Responsable du suivi : ${esc(o.expl || "")} — saisie et suivi des résultats dans AquaSol. Laboratoire(s) : ${esc(labos.join(", ") || "à préciser")}.</p>`;
  }
  corps += `<h2 class="${o.tout ? "saut" : ""}">Section 3 — Suivi du système pour l'année ${esc(o.an)}</h2>
    <h3>3.1 Actes effectués</h3>${tabJ(j(x => x.section === "acte"))}
    <h3>3.2 Événements majeurs (pannes, situations exceptionnelles, alertes)</h3>${tabJ(j(x => x.section === "evenement"))}
    <h3>3.3 Informations d'autosurveillance</h3>${st.n ? `<table><thead><tr><th>Date</th><th>Point</th><th>Débit</th><th>Principaux résultats</th><th>Bilan</th></tr></thead><tbody>
      ${st.camps.map(c => { const s = evaluerCampagne(c); const pt = pointDe(ch, c.pointId); const princ = (c.parametres || []).filter(p => c.valeurs?.[p.code]?.sortie && !p.formule).slice(0, 6).map(p => `${p.code} ${c.valeurs[p.code].sortie}`);
        return `<tr><td>${dateLocale(c.date)}</td><td>${esc(pt?.nom || "")}</td><td>${c.debit ? esc(c.debit) + " m³/j" : "—"}</td><td>${esc(princ.join(" · "))}</td><td class="${clsSt(s.statut)}">${esc(LIB_ST[s.statut])}</td></tr>`; }).join("")}</tbody></table>` : `<p class="n">Aucune analyse sur l'année.</p>`}
    <h3>3.4 Destination des boues ou matières de vidange</h3>${tabJ(j(x => x.section === "boues"))}
    <h3>3.5 Travaux réalisés ou en cours</h3>${tabJ(j(x => x.section === "travaux"))}
    <div class="sig"><div>Le maître d'ouvrage (date, signature)</div><div>L'exploitant (date, signature)</div></div>`;
  return exporterDoc(`Cahier-de-vie-${o.an}-${ch.nom}`, docHtml("Cahier de vie", corps, { chantier: ch, pied: "Structure reprenant le modèle de cahier de vie des petits systèmes d'assainissement (sections 1 à 3). À compléter si besoin et à transmettre au service de contrôle selon ses consignes (section 3 en général chaque année, souvent avant le 31 janvier)." }));
}

/* ---------- Espace client (page HTML à envoyer, en lecture seule) ---------- */
function htmlEspaceClient(ch) {
  const t = typeOuvrage(ch.typeOuvrage);
  let corps = "";
  for (const pt of ch.points || []) {
    const pr = profil(pt.profilId); const camps = campagnesPoint(pt.id).filter(c => Object.keys(c.valeurs || {}).length); if (!pr) continue;
    const e = echeancePoint(ch, pt); const dern = camps.slice(-4).reverse();
    const params = pr.parametres.filter(p => dern.some(c => c.valeurs?.[p.code]));
    corps += `<section><h2>${esc(pt.nom)}</h2><p class="n">${esc(pr.nom)}${e ? ` — prochaine analyse prévue le <b>${dateLocale(e.date)}</b>` : ""}</p>`;
    if (!dern.length) { corps += `<p class="n">Pas encore de résultat.</p></section>`; continue; }
    const s0 = evaluerCampagne(dern[0]).statut;
    corps += `<div class="etat ${clsSt(s0)}">Dernière analyse du ${dateLocale(dern[0].date)} : <b>${esc(LIB_ST[s0])}</b></div>
      <div class="defil"><table><thead><tr><th>Paramètre</th><th>Référence</th>${dern.map(c => `<th>${dateLocale(c.date)}</th>`).join("")}</tr></thead><tbody>
      ${params.map(p => `<tr><td>${esc(p.nom)} <span class="n">${esc(p.unite)}</span></td><td>${seuilTexte(p)}</td>${dern.map(c => { const v = c.valeurs?.[p.code]; if (!v) return "<td></td>"; const r = evaluerParam((c.parametres || []).find(x => x.code === p.code) || p, v); return `<td class="${clsSt(r.statut)}">${esc(v.sortie ?? "")}</td>`; }).join("")}</tr>`).join("")}</tbody></table></div>`;
    for (const p of params.filter(p => ["DBO5", "MES", "DCO", "ECOLI", "NH4"].includes(p.code) && camps.filter(c => c.valeurs?.[p.code]).length >= 2).slice(0, 2)) corps += `<h3>${esc(p.nom)} (${esc(p.unite)})</h3>${graphiqueSvg(camps, p, "sortie")}`;
    corps += `</section>`;
  }
  const entretien = (ch.journal || []).filter(j => j.fait !== false && j.date && ecartJours(j.date, auj()) <= 365 && j.type !== "courrier");
  const derBilan = Object.entries(ch.bilans || {}).sort().reverse()[0];
  const html = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(ch.nom)} — suivi de l'ouvrage</title><style>
    :root{--eau:#1d6f8a;--vert:#2e8b57;--orange:#d9822b;--rouge:#c0392b;--doux:#5d6a64;--ligne:#d6ddd5;--carte:#fff}
    body{font:15px/1.5 -apple-system,"Segoe UI",Arial,sans-serif;color:#1f2a26;background:#f3f5f1;margin:0;padding:24px max(16px,env(safe-area-inset-left))}
    main{max-width:960px;margin:0 auto}header{background:#17363f;color:#fff;border-radius:12px;padding:18px 20px;margin-bottom:16px}header small{color:#9fbac2}
    h1{margin:4px 0;font-size:22px}h2{color:#1d6f8a;font-size:18px;margin:0 0 4px}h3{font-size:14px;margin:14px 0 4px}
    section{background:#fff;border:1px solid #dde3dc;border-radius:12px;padding:16px 18px;margin-bottom:14px}.n{color:#5d6a64}
    .defil{overflow-x:auto}table{border-collapse:collapse;width:100%;font-size:14px}th,td{border-bottom:1px solid #dde3dc;padding:6px 8px;text-align:left}th{color:#5d6a64;font-size:12px}
    .ok{background:#e2f3e8;color:#2e8b57;font-weight:600}.proche{background:#fbeedd;color:#b86a1c;font-weight:600}.hors{background:#f9e1de;color:#c0392b;font-weight:600}
    .etat{padding:8px 12px;border-radius:8px;margin:8px 0}svg{max-width:100%;height:auto}svg text{font-family:inherit}footer{font-size:12px;color:#5d6a64;text-align:center;margin-top:20px}</style></head>
    <body><main><header><small>${esc(R().entreprise)}</small><h1>${esc(ch.nom)}</h1><div>${esc(t.nom)}${ch.eh ? " — " + esc(ch.eh) + " EH" : ""} — ${esc([ch.adresse, ch.commune].filter(Boolean).join(", "))}</div><small>Mis à jour le ${dateLocale(auj())}</small></header>
    ${derBilan ? `<section><h2>Bilan ${esc(derBilan[0])}</h2><p style="white-space:pre-wrap">${esc(derBilan[1].conclusion || "")}</p></section>` : ""}
    ${corps || "<section><p>Aucun résultat pour le moment.</p></section>"}
    ${entretien.length ? `<section><h2>Entretien réalisé (12 derniers mois)</h2><table><tbody>${entretien.map(j => `<tr><td>${dateLocale(j.date)}</td><td>${esc(typeJournal(j.type).nom)}</td><td>${esc(j.texte || "")}</td></tr>`).join("")}</tbody></table></section>` : ""}
    <footer>Vert : conforme · orange : proche de la valeur de référence · rouge : dépassement. Document en lecture seule.</footer></main></body></html>`;
  return html;
}
async function espaceClient(ch) {
  const f = await window.aquasol.sauverFichier({ nom: `${nomFichier(ch.nom)} - suivi client.html`, contenu: htmlEspaceClient(ch), filtres: [{ name: "Page web", extensions: ["html"] }] });
  if (f) toast("Espace client enregistré : envoie ce fichier au client (il s'ouvre dans n'importe quel navigateur).", 6000);
}

/* ---------- Contrat de suivi analytique → devis global ---------- */
function lignesContrat(ch, annees, forfait, prixBilan) {
  const lignes = []; let visitesAn = 0;
  for (const pt of ch.points || []) {
    const pr = profil(pt.profilId); if (!pr || pt.actif === false) continue;
    const f = frequenceMois(ch, pt, pr);
    let nbAn = pr.recurrence === "ponctuel" ? 1 / annees : pr.recurrence === "saisonnier" ? ((pt.saison || pr.saison) ? (((pt.saison || pr.saison).fin - (pt.saison || pr.saison).debut + 12) % 12) + 1 : 5) : f.mois ? Math.max(1, Math.round(12 / f.mois * 10) / 10) : 1;
    const qte = Math.round(nbAn * annees * 10) / 10; visitesAn = Math.max(visitesAn, nbAn);
    const pu = Math.round(coutEstime(pr.id));
    lignes.push({ categorie: "Analyses", designation: `Analyse ${pr.nom.split(" — ")[0]} — ${pt.nom}${pr.rendement ? " (entrée et sortie)" : ""}`, unite: "u", quantite: qte, prixUnitaireHT: pu, totalHT: Math.round(qte * pu) });
  }
  const nbVisites = Math.round(visitesAn * annees);
  if (forfait) lignes.push({ categorie: "Prélèvements", designation: "Déplacement, prélèvement, mesures de terrain et envoi au laboratoire", unite: "visite", quantite: nbVisites, prixUnitaireHT: forfait, totalHT: Math.round(nbVisites * forfait) });
  if (prixBilan) lignes.push({ categorie: "Documents", designation: "Bilan annuel de fonctionnement et mise à jour du cahier de vie", unite: "an", quantite: annees, prixUnitaireHT: prixBilan, totalHT: annees * prixBilan });
  return lignes;
}
function ouvrirContratSuivi(ch) {
  modale(`<h2>Contrat de suivi analytique (devis global)</h2>
    <p class="note">Chiffrage du suivi de l'ouvrage à partir des fréquences d'analyse et des coûts constatés (ou indicatifs). Le fichier « devis global » peut être repris par ton logiciel de devis.</p>
    <div class="grille g3"><label class="champ">Durée (années)<select id="cs-an"><option>1</option><option selected>2</option><option>3</option><option>5</option></select></label>
    <label class="champ">Forfait par visite (€ HT)<input id="cs-fo" type="number" min="0" value="${esc(R().forfaitPrelevement || 0)}"></label>
    <label class="champ">Bilan annuel + cahier de vie (€ HT / an)<input id="cs-bi" type="number" min="0" value="${esc(R().prixBilan || 0)}"></label></div>
    <div id="cs-tab" style="margin-top:10px"></div>
    <div class="pied"><button class="btn" id="cs-json">⬇️ Fichier devis global (.json)</button><button class="btn" id="cs-csv">📊 Excel (.csv)</button><span style="flex:1"></span><button class="btn" data-fermer>Fermer</button><button class="btn prim" id="cs-pdf">Proposition PDF</button></div>`,
  (m) => {
    const calc = () => { const an = Number($("#cs-an", m).value), fo = nombre($("#cs-fo", m).value) || 0, bi = nombre($("#cs-bi", m).value) || 0; R().forfaitPrelevement = fo; R().prixBilan = bi; return { an, l: lignesContrat(ch, an, fo, bi) }; };
    const dessiner = () => { const { l } = calc(); const tot = l.reduce((s, x) => s + x.totalHT, 0);
      $("#cs-tab", m).innerHTML = `<table><thead><tr><th>Désignation</th><th class="num">Qté</th><th class="num">PU HT</th><th class="num">Total HT</th></tr></thead><tbody>${l.map(x => `<tr><td>${esc(x.designation)}</td><td class="num">${fmt(x.quantite, 1)} ${esc(x.unite)}</td><td class="num">${euros(x.prixUnitaireHT)}</td><td class="num">${euros(x.totalHT)}</td></tr>`).join("")}<tr><td colspan="3"><b>Total HT</b></td><td class="num"><b>${euros(tot)}</b></td></tr></tbody></table>`; };
    ["#cs-an", "#cs-fo", "#cs-bi"].forEach(s => $(s, m).oninput = dessiner); dessiner();
    const donnees = () => { const { an, l } = calc(); return { source: "AquaSol", format: "devis-global", version: 1, type: "contrat-suivi-analytique", creeLe: maintenant(), dureeAnnees: an, entreprise: R().entreprise,
      chantier: { nom: ch.nom, client: ch.client || "", adresse: ch.adresse || "", commune: ch.commune || "", typeOuvrage: typeOuvrage(ch.typeOuvrage).nom, eh: nombre(ch.eh), lat: nombre(ch.lat), lon: nombre(ch.lon) },
      lignes: l, totalHT: l.reduce((s, x) => s + x.totalHT, 0) }; };
    $("#cs-json", m).onclick = async () => { sauver(); const f = await window.aquasol.sauverFichier({ nom: `Devis-global-suivi-${nomFichier(ch.nom)}.json`, contenu: JSON.stringify(donnees(), null, 2), filtres: [{ name: "Devis global", extensions: ["json"] }] }); if (f) toast("Fichier devis global enregistré."); };
    $("#cs-csv", m).onclick = async () => { sauver(); const d = donnees(); const csv = [["Catégorie", "Désignation", "Unité", "Quantité", "PU HT", "Total HT"], ...d.lignes.map(x => [x.categorie, x.designation, x.unite, String(x.quantite).replace(".", ","), x.prixUnitaireHT, x.totalHT]), ["", "Total HT", "", "", "", d.totalHT]].map(r => r.map(v => /[;"\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : v).join(";")).join("\r\n");
      const f = await window.aquasol.sauverFichier({ nom: `Contrat-suivi-${nomFichier(ch.nom)}.csv`, contenu: csv, bom: true, filtres: [{ name: "Excel (CSV)", extensions: ["csv"] }] }); if (f) toast("Export Excel enregistré."); };
    $("#cs-pdf", m).onclick = async () => { sauver(); const d = donnees();
      const corps = `<p>Proposition de suivi analytique de l'ouvrage sur ${d.dureeAnnees} an(s), comprenant les prélèvements, les analyses en laboratoire${d.lignes.some(x => x.categorie === "Documents") ? ", le bilan annuel et la mise à jour du cahier de vie" : ""}.</p>
        <table><thead><tr><th>Désignation</th><th class="num">Quantité</th><th class="num">PU HT</th><th class="num">Total HT</th></tr></thead><tbody>${d.lignes.map(x => `<tr><td>${esc(x.designation)}</td><td class="num">${fmt(x.quantite, 1)} ${esc(x.unite)}</td><td class="num">${euros(x.prixUnitaireHT)}</td><td class="num">${euros(x.totalHT)}</td></tr>`).join("")}
        <tr><td colspan="3"><b>Total HT</b></td><td class="num"><b>${euros(d.totalHT)}</b></td></tr></tbody></table>
        <p class="n">Fréquences établies selon la réglementation et le type d'ouvrage. Les contre-analyses éventuelles après un dépassement ne sont pas comprises. Prix des analyses à confirmer par le devis du laboratoire.</p>`;
      await exporterDoc(`Proposition-suivi-${ch.nom}`, docHtml("Proposition de contrat de suivi analytique", corps, { chantier: ch })); };
  });
}

/* ---------- Import depuis PhytoQuant (ou tout fichier JSON / CSV de chantiers) ---------- */
function chercherCle(obj, noms, prof = 0) {
  if (!obj || typeof obj !== "object") return undefined;
  for (const [k, v] of Object.entries(obj)) { const n = normaliser(k).replace(/[^a-z0-9]/g, ""); if (noms.includes(n) && (typeof v === "string" || typeof v === "number")) return v; }
  if (prof < 2) for (const v of Object.values(obj)) if (v && typeof v === "object" && !Array.isArray(v)) { const r = chercherCle(v, noms, prof + 1); if (r !== undefined) return r; }
  return undefined;
}
function versChantier(o) {
  const g = (l) => chercherCle(o, l);
  const nom = g(["nom", "name", "chantier", "nomchantier", "projet", "nomprojet", "titre", "designation", "reference"]);
  const filiereBrute = String(g(["filiere", "typefiliere", "type", "fabricant", "marque", "gamme", "procede", "typeouvrage"]) || "");
  const filiere = /aquatiris/i.test(filiereBrute) ? "Aquatiris" : /inphyto|blueset/i.test(filiereBrute) ? "InphytO" : filiereBrute;
  const eh = nombre(g(["eh", "equivalentshabitants", "equivalenthabitant", "nbeh", "capacite", "capaciteeh", "taille"]));
  const phyto = /phyto|aquatiris|inphyto|blueset|roseau|filtre plant|jardin d.assainissement/i.test(filiereBrute) || !filiereBrute;
  let type = "autre";
  if (phyto) type = eh && eh > 20 ? "phyto_collectif" : "phyto_anc";
  else if (/micro|station/i.test(filiereBrute)) type = "station";
  else if (/baignade/i.test(filiereBrute)) type = "baignade";
  else if (/bassin|mare|pluvial/i.test(filiereBrute)) type = "bassin";
  const date = String(g(["miseenservice", "datemiseenservice", "datereception", "reception", "datefin", "datefintravaux", "date"]) || "");
  const iso = /^\d{4}-\d{2}-\d{2}/.test(date) ? date.slice(0, 10) : (/^\d{1,2}[\/.]\d{1,2}[\/.]\d{4}$/.test(date) ? date.replace(/^(\d{1,2})[\/.](\d{1,2})[\/.](\d{4})$/, (_, j, mo, a) => `${a}-${mo.padStart(2, "0")}-${j.padStart(2, "0")}`) : "");
  return nom ? { nom: String(nom), client: String(g(["client", "maitreouvrage", "maitredouvrage", "proprietaire", "nomclient"]) || ""), commune: String(g(["commune", "ville", "localite", "city"]) || ""),
    adresse: String(g(["adresse", "lieu", "lieudit", "address"]) || ""), eh: eh ? String(eh) : "", typeOuvrage: type, lat: String(g(["lat", "latitude"]) ?? ""), lon: String(g(["lon", "lng", "longitude"]) ?? ""),
    miseEnService: iso, filiere, anneeRealisation: String(g(["annee", "anneerealisation", "anneedereception", "year"]) || (iso ? iso.slice(0, 4) : (date.match(/(19|20)\d{2}/) || [""])[0])),
    contactNom: String(g(["contact", "nomcontact"]) || ""), contactTel: String(g(["telephone", "tel", "portable", "mobile"]) || ""), contactEmail: String(g(["email", "mail", "courriel"]) || ""),
    notes: "Importé" } : null;
}
async function importerChantiers() {
  const f = await window.aquasol.ouvrirFichier({ titre: "Export PhytoQuant ou liste de chantiers", filtres: [{ name: "JSON, Excel ou CSV", extensions: ["json", "xlsx", "csv"] }] });
  if (!f) return; if (f.erreur) return avertir(f.erreur);
  let objets = [];
  try {
    if (/\.json$/i.test(f.nom)) {
      const j = JSON.parse(new TextDecoder().decode(base64VersOctets(f.base64)));
      const tab = Array.isArray(j) ? j : (j.installations || j.chantiers || j.projets || j.parc || j.items || j.data || [j]);
      objets = Array.isArray(tab) ? tab : [tab];
    } else {
      const lignes = await lireTableur(f); const tete = lignes[0] || [];
      objets = lignes.slice(1).map(l => Object.fromEntries(tete.map((h, i) => [h, l[i]])));
    }
  } catch (e) { return avertir("Fichier illisible : " + e.message); }
  const cand = objets.map(versChantier).filter(Boolean);
  if (!cand.length) return avertir("Aucun chantier reconnu dans ce fichier (il faut au moins un nom de chantier ou de projet).");
  const existe = (n) => D.chantiers.some(c => normaliser(c.nom) === normaliser(n));
  modale(`<h2>Importer ${cand.length} chantier(s)</h2><p class="note">Le type d'ouvrage est déduit de la filière et de la taille. Colonnes reconnues : nom, client, adresse, commune, EH, filière, date ou année, latitude, longitude, téléphone, e-mail.</p>
    <label class="case" style="margin-bottom:8px"><input type="checkbox" id="ic-pts"> Créer les points de prélèvement (seulement pour les installations suivies par des analyses)</label>
    <div class="tab-scroll" style="max-height:50vh"><table><thead><tr><th></th><th>Nom</th><th>Client</th><th>Commune</th><th class="num">EH</th><th>Type d'ouvrage</th></tr></thead><tbody>
    ${cand.map((c, i) => `<tr><td><input type="checkbox" data-i="${i}" ${existe(c.nom) ? "" : "checked"}></td><td>${esc(c.nom)}${existe(c.nom) ? ' <span class="tag">existe déjà</span>' : ""}</td><td>${esc(c.client)}</td><td>${esc(c.commune)}</td><td class="num">${esc(c.eh)}</td><td><select class="inp" data-t="${i}" style="width:220px">${optionsTypes(c.typeOuvrage)}</select></td></tr>`).join("")}</tbody></table></div>
    <div class="pied"><button class="btn" data-fermer>Annuler</button><button class="btn prim" id="ic-ok">Importer</button></div>`,
  (m, fermer) => {
    $("#ic-ok", m).onclick = () => {
      let n = 0;
      for (const cb of $$("[data-i]", m)) { if (!cb.checked) continue; const c = cand[Number(cb.dataset.i)]; c.typeOuvrage = $(`[data-t="${cb.dataset.i}"]`, m).value;
        D.chantiers.push({ id: uid(), ...c, dernierControleSpanc: "", spancAns: "", iaActive: true, points: $("#ic-pts", m).checked ? pointsConseilles(c.typeOuvrage) : [], creeLe: auj(), source: "import " + f.nom }); n++; }
      sauver(); fermer(); aller(vueCourante === "carte" ? "carte" : "chantiers"); toast(`${n} chantier(s) importé(s).${D.chantiers.some(x => !x.lat && (x.adresse || x.commune)) ? " Utilise « Retrouver le GPS » sur la carte pour les placer." : ""}`, 5000);
    };
  });
}

/* ---------- Écran chantier : documents, carnet d'entretien, ajustements, indicateurs ---------- */
function menuDocuments(ch) {
  const docs = [["rapport", "📄", "Rapport d'analyses", "Les 4 dernières campagnes de chaque point, avec seuils et couleurs."], ["bilan", "📊", "Bilan annuel de fonctionnement", "Statistiques de l'année, graphiques, entretien, conclusion (IA possible)."],
    ["cahier", "📘", "Cahier de vie", "Sections 1 à 3 du modèle officiel, préremplies."], ["courrier", "✉️", "Courrier au client", "Compte rendu, dépassement, rappel, envoi du bilan."],
    ["client", "🔗", "Espace client (page web)", "Page en lecture seule à envoyer au client."], ["contrat", "💶", "Contrat de suivi / devis global", "Chiffrage du suivi sur plusieurs années, export pour le devis global."],
    ["excel", "📗", "Export Excel des résultats", "Toutes les valeurs, une ligne par paramètre."]];
  modale(`<h2>Documents — ${esc(ch.nom)}</h2><div class="grille g2">${docs.map(([id, ic, t, d]) => `<button class="btn doc-choix" data-doc="${id}"><span style="font-size:20px">${ic}</span><span><b>${t}</b><br><span class="note">${d}</span></span></button>`).join("")}</div>
    <div class="pied"><button class="btn" data-fermer>Fermer</button></div>`,
  (m, fermer) => $$("[data-doc]", m).forEach(b => b.onclick = () => {
    fermer();
    ({ rapport: () => rapportPdf(ch), bilan: () => ouvrirBilanAnnuel(ch), cahier: () => ouvrirCahierDeVie(ch), courrier: () => ouvrirCourrier(ch), client: () => espaceClient(ch), contrat: () => ouvrirContratSuivi(ch), excel: () => exporterCsv(ch) })[b.dataset.doc]();
  }));
}
const vueChantierBase = VUES.chantier;
VUES.chantier = (c, params) => {
  vueChantierBase(c, params);
  const ch = chantier(params.id); if (!ch) return;
  // Boutons : un menu Documents remplace Rapport PDF et Export Excel
  $("#b-pdf", c)?.remove(); const bcsv = $("#b-csv", c);
  if (bcsv) { bcsv.textContent = "📄 Documents"; bcsv.id = "b-docs"; bcsv.onclick = () => menuDocuments(ch); }
  const actions = $(".entete .actions", c);
  actions?.insertAdjacentHTML("afterbegin", `<button class="btn" id="b-jr">📒 Carnet</button>`);
  $("#b-jr", c).onclick = () => editerJournal(ch);
  // Historique : colonne étape
  for (const tr of $$("tr[data-camp]", c)) { const cp = D.campagnes.find(x => x.id === tr.dataset.camp); const td = tr.lastElementChild; if (cp && td) td.insertAdjacentHTML("beforebegin", `<td>${etapeBadge(cp)}${cp.duplicataDe ? ' <span class="tag">duplicata</span>' : ""}${(cp.photos || []).length ? " 📷" : ""}</td>`); }
  const theadH = $$(".carte h2", c).find(h => h.textContent.startsWith("Historique"))?.closest(".carte")?.querySelector("thead tr");
  if (theadH) theadH.lastElementChild.insertAdjacentHTML("beforebegin", "<th>Étape</th>");
  // Indicateurs + ajustements + carnet
  const tend = (ch.points || []).flatMap(pt => tendancesPoint(ch, pt));
  const flux = campagnesChantier(ch.id).filter(x => !x.duplicataDe).map(fluxCampagne).filter(f => f && f.tauxOrga !== null).slice(0, 3);
  const cout12 = campagnesChantier(ch.id).filter(x => ecartJours(x.date, auj()) <= 365).reduce((s, x) => s + (coutCampagne(x) || 0), 0);
  const ajust = (ch.points || []).filter(pt => pt.frequenceMois || pt.dateForcee || (pt.parametresSup || []).length);
  const histo = $$(".carte h2", c).find(h => h.textContent.startsWith("Historique"))?.closest(".carte");
  const jr = journal(ch).slice().sort((a, b) => String(b.date || b.prevuLe || "").localeCompare(String(a.date || a.prevuLe || "")));
  const ouvertes = jr.filter(j => j.fait === false);
  const bloc = `
  ${tend.length || flux.length || cout12 ? `<div class="carte"><h2>Indicateurs</h2>
    ${tend.map(t => `<div class="encart ${t.risque ? "danger" : "attention"}">📈 <b>${esc(t.pt.nom)}</b> — ${esc(t.texte)}</div>`).join("")}
    <div class="grille g3" style="margin-top:8px">${flux.length ? `<div><span class="note">Charge organique (dernières mesures)</span><br><b>${flux.map(f => fmt(f.tauxOrga, 0) + " %").join(" · ")}</b></div>` : ""}
    <div><span class="note">Coût des analyses sur 12 mois</span><br><b>${euros(cout12)}</b></div></div></div>` : ""}
  ${ajust.length ? `<div class="carte"><h2>Ajustements du suivi en cours</h2><table><tbody>${ajust.map(pt => `<tr><td><b>${esc(pt.nom)}</b></td><td>
    ${pt.frequenceMois ? `Fréquence personnalisée : ${esc(pt.frequenceMois)} mois <button class="btn petit" data-rmfreq="${pt.id}">Revenir à la règle</button><br>` : ""}
    ${pt.dateForcee ? `Prochaine analyse fixée au ${dateLocale(pt.dateForcee.date)} — ${esc(pt.dateForcee.motif || "")} <button class="btn petit" data-rmdate="${pt.id}">Annuler</button><br>` : ""}
    ${(pt.parametresSup || []).length ? `Paramètres ajoutés : ${pt.parametresSup.map(p => `${esc(p.nom)} <button class="btn petit" data-rmpar="${pt.id}|${esc(p.code)}" title="Retirer">✕</button>`).join(" ")}` : ""}</td></tr>`).join("")}</tbody></table></div>` : ""}
  <div class="carte"><div class="entete" style="margin-bottom:6px"><h2>Carnet d'entretien (${jr.length})</h2><div class="actions"><button class="btn ia petit" id="b-planIA" ${iaPermise(ch) ? "" : "disabled"}>✨ Plan d'entretien IA</button><button class="btn petit" id="b-jr2">＋ Ajouter</button></div></div>
    ${ouvertes.length ? `<h3 style="margin-top:0">À faire</h3><table><tbody>${ouvertes.map(j => `<tr class="${j.prevuLe && j.prevuLe < auj() ? "l-hors" : ""}"><td style="white-space:nowrap">${j.prevuLe ? dateLocale(j.prevuLe) : "—"}</td><td>${esc(typeJournal(j.type).nom)}${j.source === "ia" ? " ✨" : ""}${j.priorite ? ` <span class="tag">${esc(j.priorite)}</span>` : ""}</td><td>${esc(j.texte || "")}</td><td style="white-space:nowrap"><button class="btn petit prim" data-jfait="${j.id}">Fait</button> <button class="btn petit" data-jed="${j.id}">✏️</button></td></tr>`).join("")}</tbody></table>` : ""}
    ${jr.filter(j => j.fait !== false).length ? `<h3>Réalisé</h3><table><tbody>${jr.filter(j => j.fait !== false).slice(0, 12).map(j => `<tr class="clic" data-jed="${j.id}"><td style="white-space:nowrap">${dateLocale(j.date)}</td><td>${esc(typeJournal(j.type).nom)}</td><td>${esc(j.texte || "")}${j.quantite ? " — " + esc(j.quantite) : ""}</td><td class="note">${esc(j.qui || "")}</td></tr>`).join("")}</tbody></table>` : (ouvertes.length ? "" : `<div class="vide-msg">Note ici l'entretien, les incidents, l'évacuation des boues et les travaux : ils alimentent le cahier de vie et les conseils de l'IA.</div>`)}
  </div>`;
  if (histo) histo.insertAdjacentHTML("afterend", bloc); else c.insertAdjacentHTML("beforeend", bloc);
  $("#b-jr2", c).onclick = () => editerJournal(ch);
  $("#b-planIA", c).onclick = () => planEntretienIA(ch);
  $$("[data-jed]", c).forEach(x => x.onclick = () => editerJournal(ch, x.dataset.jed));
  $$("[data-jfait]", c).forEach(b => b.onclick = (e) => { e.stopPropagation(); const j = journal(ch).find(x => x.id === b.dataset.jfait); j.fait = true; j.date = auj(); j.qui = j.qui || utilisateur(); sauver(); aller("chantier", { id: ch.id }); toast("Action notée comme faite."); });
  $$("[data-rmfreq]", c).forEach(b => b.onclick = () => { const pt = pointDe(ch, b.dataset.rmfreq); pt.frequenceMois = ""; sauver(); aller("chantier", { id: ch.id }); });
  $$("[data-rmdate]", c).forEach(b => b.onclick = () => { const pt = pointDe(ch, b.dataset.rmdate); delete pt.dateForcee; sauver(); aller("chantier", { id: ch.id }); });
  $$("[data-rmpar]", c).forEach(b => b.onclick = () => { const [pid, code] = b.dataset.rmpar.split("|"); const pt = pointDe(ch, pid); pt.parametresSup = (pt.parametresSup || []).filter(p => p.code !== code); sauver(); aller("chantier", { id: ch.id }); });
};
const vueChantiersBase = VUES.chantiers;
VUES.chantiers = (c, params) => {
  vueChantiersBase(c, params);
  $(".entete .actions", c)?.insertAdjacentHTML("beforeend", `<button class="btn" id="b-impch">📥 Importer (PhytoQuant)</button>`);
  $("#b-impch", c) && ($("#b-impch", c).onclick = importerChantiers);
};
