// AquaSol 2.1 — terrain : signatures au doigt, matériel et étalonnage, rendez-vous et envois groupés, fiche de prélèvement
"use strict";

/* ---------- Signature au doigt (souris, doigt ou stylet) ---------- */
function signer({ titre, nomDefaut }) {
  return new Promise((ok) => {
    modale(`<h2>✍️ ${esc(titre)}</h2>
      <label class="champ">Nom du signataire<input id="sg-nom" value="${esc(nomDefaut || "")}"></label>
      <div style="margin-top:10px;border:1px dashed var(--doux);border-radius:8px;background:#fff;touch-action:none"><canvas id="sg-c" style="width:100%;height:200px;display:block;cursor:crosshair"></canvas></div>
      <p class="note">Signe dans le cadre avec le doigt, un stylet ou la souris.</p>
      <div class="pied"><button class="btn" id="sg-eff">Effacer</button><span style="flex:1"></span><button class="btn" id="sg-non">Annuler</button><button class="btn prim" id="sg-ok">Valider la signature</button></div>`,
    (m, fermer) => {
      const cv = $("#sg-c", m); const r = cv.getBoundingClientRect(); const k = window.devicePixelRatio || 1;
      cv.width = r.width * k; cv.height = 200 * k; const g = cv.getContext("2d"); g.scale(k, k); g.lineWidth = 2.2; g.lineCap = "round"; g.lineJoin = "round"; g.strokeStyle = "#111";
      let trace = false, vide = true, prec = null;
      const pos = (e) => { const b = cv.getBoundingClientRect(); return { x: e.clientX - b.left, y: e.clientY - b.top }; };
      cv.onpointerdown = (e) => { trace = true; prec = pos(e); cv.setPointerCapture(e.pointerId); };
      cv.onpointermove = (e) => { if (!trace) return; const p = pos(e); g.beginPath(); g.moveTo(prec.x, prec.y); g.lineTo(p.x, p.y); g.stroke(); prec = p; vide = false; };
      cv.onpointerup = () => { trace = false; };
      $("#sg-eff", m).onclick = () => { g.clearRect(0, 0, cv.width, cv.height); vide = true; };
      $("#sg-non", m).onclick = () => { fermer(); ok(null); };
      $("#sg-ok", m).onclick = () => {
        if (vide) return toast("La signature est vide.");
        const nom = $("#sg-nom", m).value.trim(); if (!nom) return toast("Indique le nom du signataire.");
        const out = document.createElement("canvas"); const l = Math.min(500, cv.width); out.width = l; out.height = Math.round(cv.height * l / cv.width);
        const go = out.getContext("2d"); go.fillStyle = "#fff"; go.fillRect(0, 0, out.width, out.height); go.drawImage(cv, 0, 0, out.width, out.height);
        fermer(); ok({ nom, image: out.toDataURL("image/png"), quand: maintenant() });
      };
    });
  });
}
const ROLES_SIGNATURE = [["preleveur", "Préleveur"], ["client", "Client ou personne présente"], ["remise", "Remise au transporteur / laboratoire"]];
function blocSignatures(cp, verrou) {
  const s = cp.signatures || [];
  return `<div class="carte"><h2>✍️ Signatures</h2><div class="grille g3">${ROLES_SIGNATURE.map(([r, lib]) => { const x = s.find(y => y.role === r);
    return `<div class="sig-boite"><span class="note">${lib}</span>${x ? `<img src="${x.image}" alt="Signature de ${esc(x.nom)}"><div><b>${esc(x.nom)}</b> <span class="note">le ${dateHeure(x.quand)}</span></div>${verrou ? "" : `<button class="btn petit" data-sigdel="${r}">Effacer</button>`}`
      : (verrou ? `<div class="note">Non signé</div>` : `<button class="btn petit" data-sig="${r}">✍️ Signer</button>`)}</div>`; }).join("")}</div>
    <p class="note">Les signatures figurent sur la fiche de prélèvement et sur le bordereau d'envoi.</p></div>`;
}
function lierSignatures(c, cp, apres) {
  $$("[data-sig]", c).forEach(b => b.onclick = async () => {
    const r = b.dataset.sig; const lib = ROLES_SIGNATURE.find(x => x[0] === r)[1];
    const ch = chantier(cp.chantierId);
    const res = await signer({ titre: lib, nomDefaut: r === "preleveur" ? (cp.preleveur || utilisateur()) : r === "client" ? (ch?.contactNom || ch?.client || "") : "" });
    if (!res) return; cp.signatures = (cp.signatures || []).filter(x => x.role !== r); cp.signatures.push({ role: r, ...res }); apres();
  });
  $$("[data-sigdel]", c).forEach(b => b.onclick = () => { cp.signatures = (cp.signatures || []).filter(x => x.role !== b.dataset.sigdel); apres(); });
}

/* ---------- Fiche de prélèvement (PDF) ---------- */
async function versDataUrl(ph) {
  const u = await urlPhoto(ph); if (!u || u.startsWith("data:")) return u;
  try { const b = await (await fetch(u)).blob(); return await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(b); }); } catch { return null; }
}
async function fichePrelevementPdf(cp) {
  const ch = chantier(cp.chantierId); const pt = pointDe(ch, cp.pointId); const pr = profil(cp.profilId); const ev = evaluerCampagne(cp);
  const photos = []; for (const ph of (cp.photos || []).slice(0, 4)) { const d = await versDataUrl(ph); if (d) photos.push(d); }
  const mat = (cp.materiel || []).map(id => (D.materiel || []).find(m => m.id === id)).filter(Boolean);
  const corps = `<table><tbody>
    <tr><th>Point</th><td>${esc(pt?.nom || "")} — ${esc(pr?.nom || "")}</td><th>Date et heure</th><td>${dateLocale(cp.date)}${cp.heure ? " à " + esc(cp.heure) : ""}</td></tr>
    <tr><th>Préleveur</th><td>${esc(cp.preleveur || "")}</td><th>Type de prélèvement</th><td>${esc(cp.typePrelevement || "")}</td></tr>
    <tr><th>Débit</th><td>${cp.debit ? esc(cp.debit) + " m³/j" : "—"}</td><th>Météo / pluie 72 h</th><td>${esc(cp.meteo || "—")}${cp.pluie72h ? " / " + esc(cp.pluie72h) + " mm" : ""}</td></tr>
    <tr><th>Position GPS</th><td>${cp.gps?.lat ? esc(cp.gps.lat) + ", " + esc(cp.gps.lon) : "—"}</td><th>Laboratoire</th><td>${esc(cp.labo || "—")}</td></tr>
    <tr><th>Aspect</th><td>${esc((cp.aspect || []).join(", ") || "—")}</td><th>Matériel de mesure</th><td>${mat.map(m => `${esc(m.nom)} (${esc(etatMateriel(m, cp.date).lib)})`).join("<br>") || "—"}</td></tr>
    <tr><th>État de l'ouvrage</th><td colspan="3">${esc(cp.etatOuvrage || "—")}</td></tr></tbody></table>
    ${(cp.flacons || []).length ? `<h2>Flacons</h2><table><tbody>${cp.flacons.map(f => `<tr><td style="width:14mm">${qrSvg(textQr(f, cp), 1)}</td><td><b>${esc(f.code)}</b></td><td>${esc(libEchantillon(f.echantillon, pr))}</td><td>${esc(FAMILLES_FLACONS[f.famille]?.nom || f.famille)}</td></tr>`).join("")}</tbody></table>` : ""}
    ${Object.keys(cp.valeurs || {}).length ? `<h2>Résultats</h2><table><thead><tr><th>Paramètre</th><th>Unité</th>${pr?.rendement ? "<th class='num'>Entrée</th>" : ""}<th class="num">${pr?.rendement ? "Sortie" : "Résultat"}</th><th>Référence</th><th>Statut</th></tr></thead><tbody>
      ${(cp.parametres || []).filter(p => cp.valeurs[p.code]).map(p => { const r = ev.details[p.code]; return `<tr><td>${esc(p.nom)}</td><td>${esc(p.unite)}</td>${pr?.rendement ? `<td class="num">${esc(cp.valeurs[p.code].entree ?? "")}</td>` : ""}<td class="num ${clsSt(r.statut)}">${esc(cp.valeurs[p.code].sortie ?? "")}</td><td>${seuilTexte(p)}</td><td>${esc(LIB_ST[r.statut] || "")}</td></tr>`; }).join("")}</tbody></table>` : `<p class="n">Résultats du laboratoire en attente.</p>`}
    ${cp.commentaire ? `<h2>Observations</h2><p style="white-space:pre-wrap">${esc(cp.commentaire)}</p>` : ""}
    ${photos.length ? `<h2>Photos</h2><div style="display:flex;flex-wrap:wrap;gap:6px">${photos.map(p => `<img src="${p}" style="width:48%;max-height:70mm;object-fit:cover;border:1px solid #ddd">`).join("")}</div>` : ""}
    <div class="sig">${ROLES_SIGNATURE.slice(0, 2).map(([r, lib]) => { const x = (cp.signatures || []).find(y => y.role === r); return `<div>${lib}${x ? `<br><img src="${x.image}" style="height:42px"><br>${esc(x.nom)} — ${dateHeure(x.quand)}` : ""}</div>`; }).join("")}</div>`;
  return exporterDoc(`Fiche-prelevement-${ch?.nom}-${cp.date}`, docHtml("Fiche de prélèvement", corps, { chantier: ch }));
}

/* ---------- Matériel de mesure et étalonnage ---------- */
function blocMaterielSaisie(cp, dis) {
  const actifs = (D.materiel || []).filter(m => m.actif !== false); if (!actifs.length) return `<p class="note" style="margin-top:10px">Matériel de mesure : aucun appareil déclaré (Organismes → Matériel et étalonnage).</p>`;
  const choisis = new Set(cp.materiel || []);
  const pbs = actifs.filter(m => choisis.has(m.id) && etatMateriel(m, cp.date).st === "hors");
  return `<div style="margin-top:10px"><span class="note">Matériel de mesure utilisé :</span> ${actifs.map(m => { const e = etatMateriel(m, cp.date); return `<label class="case" style="display:inline-flex;margin-right:12px"><input type="checkbox" data-mat="${m.id}" ${choisis.has(m.id) ? "checked" : ""} ${dis}> ${esc(m.nom)} <span class="st ${e.st}" style="font-size:10.5px">${e.st === "ok" ? "étalonné" : esc(e.lib)}</span></label>`; }).join("")}
    ${pbs.length ? `<div class="encart danger" style="margin-top:6px">⛔ ${pbs.map(m => esc(m.nom) + " : " + esc(etatMateriel(m, cp.date).lib)).join(" ; ")}. Les mesures de terrain risquent de ne pas faire foi : étalonne l'appareil et note-le.</div>` : ""}</div>`;
}
function etalonnagesAFaire() { return (D.materiel || []).filter(m => m.actif !== false).map(m => ({ m, e: etatMateriel(m) })).filter(x => x.e.st !== "ok"); }
function editerMateriel(id) {
  D.materiel = D.materiel || [];
  const ex = id ? D.materiel.find(x => x.id === id) : null;
  const m = ex ? clone(ex) : { id: "mat_" + uid(), nom: "", type: "ph", marque: "", serie: "", frequenceJours: "", actif: true, historique: [] };
  modale(`<h2>${ex ? esc(ex.nom) : "Nouvel appareil de mesure"}</h2>
    <div class="grille g2"><label class="champ">Nom *<input id="mt-nom" value="${esc(m.nom)}" placeholder="ex. pH-mètre de terrain n°1"></label>
    <label class="champ">Type<select id="mt-type">${TYPES_MATERIEL.map(t => `<option value="${t.id}" ${t.id === m.type ? "selected" : ""}>${t.nom}</option>`).join("")}</select></label>
    <label class="champ">Marque / modèle<input id="mt-marque" value="${esc(m.marque)}"></label><label class="champ">N° de série<input id="mt-serie" value="${esc(m.serie)}"></label>
    <label class="champ">Étalonnage tous les (jours)<input id="mt-freq" type="number" min="1" value="${esc(m.frequenceJours)}" placeholder="${typeMateriel(m.type).jours}"></label>
    <label class="case" style="align-self:end"><input type="checkbox" id="mt-actif" ${m.actif !== false ? "checked" : ""}> En service</label></div>
    <p class="note" id="mt-conseil">${esc(typeMateriel(m.type).conseil)}</p>
    ${ex ? `<h3>Historique</h3>${(m.historique || []).length ? `<table><tbody>${m.historique.slice().sort((a, b) => b.date.localeCompare(a.date)).map(h => `<tr><td>${dateLocale(h.date)}</td><td>${esc({ etalonnage: "Étalonnage", verification: "Vérification", entretien: "Entretien", reparation: "Réparation" }[h.type] || h.type)}</td><td>${h.conforme === false ? pastille("hors", "Non conforme") : pastille("ok", "Conforme")}</td><td class="note">${esc(h.details || "")}</td><td class="note">${esc(h.qui || "")}</td></tr>`).join("")}</tbody></table>` : '<p class="note">Aucun enregistrement.</p>'}` : ""}
    <div class="pied">${ex ? '<button class="btn danger" id="mt-suppr">Supprimer</button><button class="btn" id="mt-etal">🧪 Noter un étalonnage</button>' : ""}<span style="flex:1"></span><button class="btn" data-fermer>Annuler</button><button class="btn prim" id="mt-ok">Enregistrer</button></div>`,
  (mo, fermer) => {
    $("#mt-type", mo).onchange = (e) => { $("#mt-conseil", mo).textContent = typeMateriel(e.target.value).conseil; $("#mt-freq", mo).placeholder = typeMateriel(e.target.value).jours; };
    $("#mt-ok", mo).onclick = () => {
      const v = (s) => $(s, mo).value.trim(); if (!v("#mt-nom")) return toast("Donne un nom à l'appareil.");
      Object.assign(m, { nom: v("#mt-nom"), type: v("#mt-type"), marque: v("#mt-marque"), serie: v("#mt-serie"), frequenceJours: v("#mt-freq"), actif: $("#mt-actif", mo).checked });
      if (ex) Object.assign(ex, m); else D.materiel.push(m); sauver(); fermer(); aller("organismes", { onglet: "materiel" });
    };
    ex && ($("#mt-etal", mo).onclick = () => { fermer(); noterEtalonnage(ex.id); });
    ex && ($("#mt-suppr", mo).onclick = async () => { if (!(await confirmer(`Supprimer « ${ex.nom} » et son historique ?`))) return; D.materiel = D.materiel.filter(x => x.id !== ex.id); sauver(); aller("organismes", { onglet: "materiel" }); });
  });
}
function noterEtalonnage(id) {
  const m = D.materiel.find(x => x.id === id);
  modale(`<h2>🧪 ${esc(m.nom)}</h2><div class="grille g2">
    <label class="champ">Date<input type="date" id="et-date" value="${auj()}"></label>
    <label class="champ">Opération<select id="et-type"><option value="etalonnage">Étalonnage</option><option value="verification">Vérification</option><option value="entretien">Entretien</option><option value="reparation">Réparation</option></select></label>
    <label class="champ">Résultat<select id="et-ok"><option value="1">Conforme</option><option value="0">Non conforme</option></select></label>
    <label class="champ">Par<input id="et-qui" value="${esc(utilisateur())}"></label></div>
    <label class="champ" style="margin-top:8px">Détails (solutions étalons et lots, valeurs lues, écart…)<textarea id="et-det" placeholder="ex. tampons pH 4,01 (lot 2345) et 7,00 (lot 2346) — pente 98 %"></textarea></label>
    <p class="note">${esc(typeMateriel(m.type).conseil)}</p>
    <div class="pied"><button class="btn" data-fermer>Annuler</button><button class="btn prim" id="et-okb">Enregistrer</button></div>`,
  (mo, fermer) => { $("#et-okb", mo).onclick = () => {
    (m.historique = m.historique || []).push({ date: $("#et-date", mo).value || auj(), type: $("#et-type", mo).value, conforme: $("#et-ok", mo).value === "1", qui: $("#et-qui", mo).value.trim(), details: $("#et-det", mo).value.trim() });
    sauver(); fermer(); toast("Opération enregistrée."); if (vueCourante === "organismes") aller("organismes", { onglet: "materiel" }); else aller(vueCourante, paramsVue);
  }; });
}
const vueOrganismesBase = VUES.organismes;
VUES.organismes = (c, params) => {
  if (params.onglet !== "materiel") {
    vueOrganismesBase(c, params);
    $(".onglets", c)?.insertAdjacentHTML("beforeend", `<button data-o2="materiel">Matériel et étalonnage${etalonnagesAFaire().length ? ` <span class="st hors">${etalonnagesAFaire().length}</span>` : ""}</button>`);
    $("[data-o2]", c) && ($("[data-o2]", c).onclick = () => aller("organismes", { onglet: "materiel" }));
    return;
  }
  vueOrganismesBase(c, { ...params, onglet: "terrain" });
  $$(".onglets button", c).forEach(b => b.classList.remove("actif"));
  $(".onglets", c)?.insertAdjacentHTML("beforeend", `<button class="actif">Matériel et étalonnage</button>`);
  $("#b-nvorg", c).textContent = "＋ Ajouter un appareil"; $("#b-nvorg", c).onclick = () => editerMateriel();
  const l = (D.materiel || []);
  $("#z-org", c).innerHTML = `<div class="encart">Les mesures faites sur place (pH, conductivité, oxygène, température, débit) ne font foi que si l'appareil est étalonné. AquaSol garde l'historique de chaque appareil, prévient quand un étalonnage est dépassé, et l'indique sur la fiche de prélèvement.</div>
    <div class="carte">${l.length ? `<table><thead><tr><th>Appareil</th><th>Type</th><th>N° de série</th><th>Dernier étalonnage</th><th>État</th><th></th></tr></thead><tbody>
    ${l.map(m => { const e = etatMateriel(m); return `<tr class="${m.actif === false ? "" : "l-" + (e.st === "hors" ? "hors" : e.st === "proche" ? "proche" : "ok")}"><td><b>${esc(m.nom)}</b>${m.actif === false ? ' <span class="tag">hors service</span>' : ""}<div class="note">${esc(m.marque || "")}</div></td><td>${esc(typeMateriel(m.type).nom)}</td><td>${esc(m.serie || "")}</td><td>${dateLocale(e.dernier)}</td><td>${pastille(e.st, e.lib)}</td>
      <td style="white-space:nowrap"><button class="btn petit prim" data-et="${m.id}">🧪 Étalonnage fait</button> <button class="btn petit" data-ed="${m.id}">✏️</button></td></tr>`; }).join("")}</tbody></table>` : `<div class="vide-msg">Aucun appareil. Ajoute ton pH-mètre, ton oxymètre, ton conductimètre, ton préleveur automatique…</div>`}</div>`;
  $$("[data-et]", c).forEach(b => b.onclick = () => noterEtalonnage(b.dataset.et));
  $$("[data-ed]", c).forEach(b => b.onclick = () => editerMateriel(b.dataset.ed));
};

/* ---------- Rendez-vous et envois groupés (tournées) ---------- */
function texteAvis(ch, t, a) {
  return `Bonjour${ch.contactNom ? " " + ch.contactNom : ""},\n\nNous passerons le ${dateLocale(t.date)}${a.rdvHeure ? " vers " + a.rdvHeure : ""} pour réaliser le prélèvement d'analyses sur votre installation (${typeOuvrage(ch.typeOuvrage).nom.toLowerCase()}${ch.commune ? ", " + ch.commune : ""}).\n\nMerci de laisser l'accès aux regards de prélèvement. Votre présence n'est pas obligatoire.\nEn cas d'empêchement, merci de nous prévenir.\n\nCordialement,\n${utilisateur()}\n${R().entreprise}`;
}
function icsTournee(t) {
  const stamp = new Date().toISOString().replace(/[-:]/g, "").slice(0, 15) + "Z"; const pl = (s) => String(s || "").replace(/[\\;,]/g, m => "\\" + m).replace(/\n/g, "\\n");
  const ev = t.arrets.map((a, i) => { const ch = chantier(a.chantierId), pt = pointDe(ch, a.pointId); const d = t.date.replace(/-/g, "");
    const h = (a.rdvHeure || "").replace(":", ""); const debut = h ? `DTSTART:${d}T${h}00` : `DTSTART;VALUE=DATE:${d}`;
    const fin = h ? (() => { const [hh, mm] = a.rdvHeure.split(":").map(Number); const tot = hh * 60 + mm + 45; return `DTEND:${d}T${String(Math.floor(tot / 60) % 24).padStart(2, "0")}${String(tot % 60).padStart(2, "0")}00`; })() : `DTEND;VALUE=DATE:${ajoutJours(t.date, 1).replace(/-/g, "")}`;
    return ["BEGIN:VEVENT", `UID:aquasol-tournee-${t.id}-${i}@aquasol`, `DTSTAMP:${stamp}`, debut, fin, `SUMMARY:${pl(`Prélèvement — ${ch?.nom} (${pt?.nom})`)}`,
      `LOCATION:${pl([ch?.adresse, ch?.commune].filter(Boolean).join(", "))}`, `DESCRIPTION:${pl([ch?.contactNom, ch?.contactTel, ch?.contactEmail].filter(Boolean).join(" — ") + "\n" + (a.motif || ""))}`, "END:VEVENT"].join("\r\n"); });
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//AquaSol//FR", `X-WR-CALNAME:Tournée AquaSol ${dateLocale(t.date)}`, ...ev, "END:VCALENDAR"].join("\r\n");
}
async function avisPassagePdf(t) {
  const vus = new Set(); const pages = [];
  t.arrets.forEach((a) => { if (vus.has(a.chantierId)) return; vus.add(a.chantierId); const ch = chantier(a.chantierId); if (!ch) return;
    pages.push(`<div class="${pages.length ? "saut" : ""}"><div style="display:flex;justify-content:space-between;margin-bottom:28px"><div><b>${esc(R().entreprise)}</b>${R().adresseEntreprise ? "<br>" + esc(R().adresseEntreprise) : ""}</div>
      <div style="width:46%;padding-top:24px">${esc([ch.client, ch.adresse, ch.commune].filter(Boolean).join("\n")).replace(/\n/g, "<br>")}</div></div>
      <h1 style="font-size:20px;margin:10px 0 18px">Avis de passage</h1><div style="white-space:pre-wrap;font-size:12.5px;line-height:1.7">${esc(texteAvis(ch, t, a))}</div></div>`); });
  return exporterDoc(`Avis-de-passage-${t.date}`, docHtml("Avis de passage", pages.join(""), { sansEntete: true, pied: false, css: "body{font-size:12px} @page{margin:20mm}" }));
}
function blocRendezVous(t) {
  return `<div class="carte"><div class="entete" style="margin-bottom:6px"><h2>📅 Rendez-vous et prévenir les clients</h2>
    <div class="actions"><button class="btn petit" id="rv-avis">📄 Avis de passage (PDF)</button><button class="btn petit" id="rv-ics">📅 Agenda (.ics)</button><button class="btn petit" id="rv-csv">📊 Publipostage (CSV)</button></div></div>
    <div class="tab-scroll"><table><thead><tr><th>#</th><th>Client / chantier</th><th>Heure</th><th>Contact</th><th>Prévenir</th></tr></thead><tbody>
    ${t.arrets.map((a, i) => { const ch = chantier(a.chantierId); if (!ch) return ""; const txt = texteAvis(ch, t, a); const sujet = `Prélèvement d'analyses le ${dateLocale(t.date)} — ${ch.nom}`;
      return `<tr><td>${i + 1}</td><td><b>${esc(ch.client || ch.nom)}</b><div class="note">${esc(ch.nom)}</div></td><td><input class="inp" type="time" data-rdv="${i}" value="${esc(a.rdvHeure || "")}" style="width:110px;text-align:left" ${a.fait ? "disabled" : ""}></td>
      <td class="note">${esc(ch.contactNom || "")}${ch.contactTel ? "<br>" + esc(ch.contactTel) : ""}${ch.contactEmail ? "<br>" + esc(ch.contactEmail) : ""}${!ch.contactTel && !ch.contactEmail ? `<a href="#" data-modch="${ch.id}">ajouter un contact</a>` : ""}</td>
      <td style="white-space:nowrap">${ch.contactEmail ? `<a class="btn petit" href="mailto:${encodeURIComponent(ch.contactEmail)}?subject=${encodeURIComponent(sujet)}&body=${encodeURIComponent(txt)}">✉️ E-mail</a> ` : ""}${ch.contactTel ? `<a class="btn petit" href="sms:${esc(ch.contactTel.replace(/\s/g, ""))}?body=${encodeURIComponent(`${R().entreprise} : prélèvement d'analyses le ${dateLocale(t.date)}${a.rdvHeure ? " vers " + a.rdvHeure : ""} (${ch.nom}). Merci de laisser l'accès aux regards.`)}">💬 SMS</a> ` : ""}${a.prevenu ? `<span class="st ok">prévenu</span>` : `<button class="btn petit" data-prev="${i}">Noter « prévenu »</button>`}</td></tr>`; }).join("")}</tbody></table></div>
    <p class="note">Les boutons E-mail et SMS ouvrent ta messagerie avec le message déjà rédigé (un client à la fois). Le fichier publipostage sert à envoyer en une fois depuis Word ou Outlook ; le fichier agenda s'importe dans Google Agenda ou Outlook.</p></div>`;
}
const vueTourneeBase = VUES.tournee;
VUES.tournee = (c, params) => {
  vueTourneeBase(c, params);
  if (!params.id) return;
  const t = (D.tournees || []).find(x => x.id === params.id); if (!t) return;
  c.insertAdjacentHTML("beforeend", blocRendezVous(t));
  $$("[data-rdv]", c).forEach(inp => inp.onchange = () => { t.arrets[Number(inp.dataset.rdv)].rdvHeure = inp.value; sauver(); });
  $$("[data-prev]", c).forEach(b => b.onclick = () => { t.arrets[Number(b.dataset.prev)].prevenu = maintenant(); sauver(); aller("tournee", params); });
  $$("[data-modch]", c).forEach(a => a.onclick = (e) => { e.preventDefault(); editerChantier(a.dataset.modch); });
  $("#rv-avis", c).onclick = () => avisPassagePdf(t);
  $("#rv-ics", c).onclick = async () => { const f = await window.aquasol.sauverFichier({ nom: `Tournee-${t.date}.ics`, contenu: icsTournee(t), filtres: [{ name: "Agenda", extensions: ["ics"] }] }); if (f) toast("Fichier agenda enregistré : ouvre-le ou importe-le dans Google Agenda / Outlook.", 5000); };
  $("#rv-csv", c).onclick = async () => {
    const lignes = [["Client", "Contact", "Adresse", "Commune", "Téléphone", "E-mail", "Date", "Heure", "Chantier"], ...t.arrets.map(a => { const ch = chantier(a.chantierId); return [ch?.client || "", ch?.contactNom || "", ch?.adresse || "", ch?.commune || "", ch?.contactTel || "", ch?.contactEmail || "", dateLocale(t.date), a.rdvHeure || "", ch?.nom || ""]; })];
    const f = await window.aquasol.sauverFichier({ nom: `Publipostage-tournee-${t.date}.csv`, contenu: lignes.map(r => r.map(v => /[;"\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : v).join(";")).join("\r\n"), bom: true, filtres: [{ name: "CSV", extensions: ["csv"] }] });
    if (f) toast("Fichier publipostage enregistré.");
  };
};

/* ---------- Courrier type « avis de passage » ---------- */
MODELES_COURRIER.avis = "Avis de passage";
const texteCourrierBase = texteCourrier;
texteCourrier = function (modele, ch) {
  if (modele !== "avis") return texteCourrierBase(modele, ch);
  const t = (D.tournees || []).filter(x => x.date >= auj() && x.arrets.some(a => a.chantierId === ch.id)).sort((a, b) => a.date.localeCompare(b.date))[0];
  const a = t ? t.arrets.find(x => x.chantierId === ch.id) : {};
  const e = (ch.points || []).map(pt => echeancePoint(ch, pt)).filter(Boolean).sort((x, y) => x.date.localeCompare(y.date))[0];
  return { objet: `Avis de passage — ${ch.nom}`, corps: texteAvis(ch, t || { date: e?.date || auj() }, a || {}).replace(/^Bonjour[^,]*,/, "Madame, Monsieur,") };
};

/* ---------- Page d'accueil : étalonnages ---------- */
const vueTableauMatBase = VUES.tableau;
VUES.tableau = (c, params) => {
  vueTableauMatBase(c, params);
  const l = etalonnagesAFaire(); if (!l.length) return;
  $("#resume-ia", c)?.insertAdjacentHTML("afterend", `<div class="carte"><h2>Matériel à étalonner</h2><table><tbody>${l.map(x => `<tr><td><b>${esc(x.m.nom)}</b></td><td>${pastille(x.e.st, x.e.lib)}</td><td><button class="btn petit prim" data-etal="${x.m.id}">🧪 Étalonnage fait</button></td></tr>`).join("")}</tbody></table></div>`);
  $$("[data-etal]", c).forEach(b => b.onclick = () => noterEtalonnage(b.dataset.etal));
};
