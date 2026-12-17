// AquaSol — terrain : fiche de prélèvement, flacons à QR code, contrôles de saisie, duplicata, statuts, tournées
"use strict";

const METEOS = ["Sec, ensoleillé", "Sec, couvert", "Pluie faible", "Pluie forte", "Orage", "Gel / neige", "Vent fort"];
const ASPECTS = ["Claire", "Légèrement trouble", "Trouble", "Colorée", "Odeur", "Mousse", "Dépôts / flottants"];
const TYPES_PRELEV = ["Ponctuel", "Moyen 24 h asservi au débit", "Moyen 24 h asservi au temps", "Composite (sol)"];
const ETATS_FLACON = { prevu: "Prévu (étiquette)", preleve: "Prélevé", envoye: "Envoyé au labo", recu: "Reçu par le labo", resultats: "Résultats reçus" };

/* ---------- Flacons ---------- */
function genererFlacons(prof, date, parametresSup) {
  const base = `AQS-${(date || auj()).slice(2).replace(/-/g, "")}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
  return besoinsFlacons(prof, parametresSup).map((b, i) => ({ code: `${base}-${i + 1}`, echantillon: b.echantillon, famille: b.famille, codes: b.codes, etat: "prevu", historique: [{ etat: "prevu", quand: maintenant(), qui: utilisateur() }] }));
}
function changerEtatFlacons(cp, etat) {
  for (const f of cp.flacons || []) if (f.etat !== etat) { f.etat = etat; (f.historique = f.historique || []).push({ etat, quand: maintenant(), qui: utilisateur() }); }
}
function textQr(f, cp) {
  const ch = chantier(cp.chantierId); const pt = pointDe(ch, cp.pointId);
  return `AQUASOL;${f.code};${ch?.nom || ""};${pt?.nom || ""};${f.echantillon};${FAMILLES_FLACONS[f.famille]?.nom || f.famille};${cp.date || ""}`;
}
async function imprimerEtiquettes(lots, titre) {
  // lots : [{ cp (ou pseudo-campagne), flacons }]
  const etiq = [];
  for (const { cp, flacons } of lots) {
    const ch = chantier(cp.chantierId); const pt = pointDe(ch, cp.pointId); const prof = profil(cp.profilId);
    for (const f of flacons) {
      const fam = FAMILLES_FLACONS[f.famille] || {};
      etiq.push(`<div class="etq"><div class="qr">${qrSvg(textQr(f, cp), 2)}</div><div class="txt">
        <b>${esc(f.code)}</b><br>${esc((ch?.nom || "").replace(/^Exemple — /, "").slice(0, 34))}<br>${esc((pt?.nom || "").slice(0, 34))}<br>
        <span>${esc(libEchantillon(f.echantillon, prof))} — ${esc(fam.nom || "")}</span><br>
        <span>${esc(fam.flacon || "")}</span><br>Le ${cp.prelevementFait || cp.id ? dateLocale(cp.date) + (cp.heure ? " à " + esc(cp.heure) : "") : "__ /__ /____ à __ h __"}</div></div>`);
    }
  }
  if (!etiq.length) return avertir("Aucun flacon à étiqueter : la norme de ce point ne demande que des mesures de terrain.");
  const html = docHtml(titre || "Étiquettes de flacons", `<div class="grille-etq">${etiq.join("")}</div>`, { sansEntete: true, pied: false,
    css: `@page{size:A4;margin:8mm} .grille-etq{display:grid;grid-template-columns:repeat(3,63mm);gap:2mm 3mm}
      .etq{border:1px dashed #9aa;height:36mm;padding:2mm;display:flex;gap:2mm;overflow:hidden;page-break-inside:avoid;font-size:7.6px;line-height:1.25}
      .etq .qr{width:20mm;flex-shrink:0}.etq .qr svg{width:20mm;height:20mm}.etq .txt b{font-size:8.6px}.etq span{color:#444}` });
  return exporterDoc(`Etiquettes-${titre || "flacons"}-${auj()}`, html);
}
async function bordereauEnvoi(lots, laboNom, ref) {
  let lignes = "", n = 0;
  for (const { cp, flacons } of lots) {
    const ch = chantier(cp.chantierId); const pt = pointDe(ch, cp.pointId); const prof = profil(cp.profilId);
    for (const f of flacons) {
      n++; const fam = FAMILLES_FLACONS[f.famille] || {};
      lignes += `<tr><td style="width:16mm">${qrSvg(textQr(f, cp), 1)}</td><td><b>${esc(f.code)}</b></td><td>${esc(ch?.nom)}<br><span class="n">${esc(ch?.commune || "")}</span></td><td>${esc(pt?.nom)}<br><span class="n">${esc(libEchantillon(f.echantillon, prof))}</span></td>
        <td>${esc(fam.nom || "")}<br><span class="n">${esc((f.codes || []).join(", "))}</span></td><td>${cp.prelevementFait || cp.id ? dateLocale(cp.date) + (cp.heure ? " " + esc(cp.heure) : "") : ""}</td><td>${esc(cp.typePrelevement || "")}</td></tr>`;
    }
  }
  if (!n) return avertir("Aucun flacon à envoyer.");
  const corps = `<div class="encadre"><b>Laboratoire destinataire :</b> ${esc(laboNom || "________________")}<br><b>Référence :</b> ${esc(ref || "")} — <b>${n} flacon(s)</b> — Préleveur : ${esc(utilisateur())}</div>
    <table><thead><tr><th>QR</th><th>Code flacon</th><th>Chantier</th><th>Point / échantillon</th><th>Analyses</th><th>Prélevé le</th><th>Type</th></tr></thead><tbody>${lignes}</tbody></table>
    <p class="n">Conservation : glacière à 4 °C avec pains de glace, à l'abri de la lumière. Bactériologie : remise au laboratoire sous 24 h (idéalement 8 h).</p>
    <div class="encadre">Température de la glacière à l'envoi : ______ °C &nbsp;&nbsp; Transporteur : ______________________</div>
    <div class="sig"><div>Remis par (nom, date, heure, signature)${(() => { const x = lots.length === 1 ? (lots[0].cp.signatures || []).find(y => y.role === "remise") || (lots[0].cp.signatures || []).find(y => y.role === "preleveur") : null; return x ? `<br><img src="${x.image}" style="height:40px"><br>${esc(x.nom)} — ${dateHeure(x.quand)}` : ""; })()}</div><div>Reçu par le laboratoire (nom, date, heure, T° à réception, signature)</div></div>`;
  return exporterDoc(`Bordereau-envoi-${ref || auj()}`, docHtml("Bordereau d'envoi d'échantillons", corps, { pied: "Chaîne de traçabilité : chaque flacon est identifié par son code et son QR code. Conserver une copie signée avec les résultats." }));
}
async function bonDeCommande(items, laboId, ref, datePassage) {
  // items : [{ ch, pt, prof, parametresSup, flacons }]
  const labo = organisme(laboId);
  let total = 0;
  const lignes = items.map(it => {
    const terr = new Set(it.prof?.exigence?.terrain || []);
    const params = [...(it.prof?.parametres || []), ...(it.parametresSup || [])].filter(p => !p.formule && !terr.has(p.code) && p.code !== "DEBIT");
    const fl = it.flacons && it.flacons.length ? it.flacons : besoinsFlacons(it.prof, it.parametresSup).map(b => ({ famille: b.famille, echantillon: b.echantillon }));
    const parFam = {}; for (const f of fl) parFam[f.famille] = (parFam[f.famille] || 0) + 1;
    const cout = coutEstime(it.prof?.id); total += cout || 0;
    return `<tr><td>${esc(it.ch.nom)}<br><span class="n">${esc(it.ch.commune || "")}</span></td><td>${esc(it.pt.nom)}<br><span class="n">${esc(it.prof?.nom.split(" — ")[0] || "")}${it.prof?.rendement ? " — entrée + sortie" : ""}</span></td>
      <td>${esc(params.map(p => p.nom).join(", "))}</td><td>${Object.entries(parFam).map(([f, k]) => `${k} × ${esc(FAMILLES_FLACONS[f]?.flacon || f)}`).join("<br>")}</td>
      <td>${it.prof?.exigence?.niveau === "agree" ? "<b>Agrément exigé</b> : " + esc((it.prof.exigence.agrements || []).map(a => agrement(a).court).join(", ")) : esc(LIB_NIVEAU[it.prof?.exigence?.niveau] || "")}</td><td class="num">${cout ? euros(cout) : "—"}</td></tr>`;
  }).join("");
  const corps = `<div class="grille2" style="display:flex;gap:12px"><div class="encadre" style="flex:1"><b>Laboratoire :</b> ${esc(labo?.nom || "à préciser")}<br>${esc([labo?.adresse, labo?.ville].filter(Boolean).join(", "))}<br>${esc([labo?.tel, labo?.email].filter(Boolean).join(" · "))}${labo?.contact ? "<br>Contact : " + esc(labo.contact) : ""}</div>
    <div class="encadre" style="flex:1"><b>Référence :</b> ${esc(ref || "")}<br><b>Dépôt / passage prévu :</b> ${dateLocale(datePassage)}<br><b>Demandeur :</b> ${esc(utilisateur())}<br>${esc(R().entreprise)}</div></div>
    <p>Merci de bien vouloir réaliser les analyses ci-dessous et de nous fournir le flaconnage adapté (avec conservateur si nécessaire).</p>
    <table><thead><tr><th>Chantier</th><th>Point</th><th>Paramètres à analyser</th><th>Flacons</th><th>Exigence</th><th class="num">Estimation HT</th></tr></thead><tbody>${lignes}
    <tr><td colspan="5" style="text-align:right"><b>Total estimé</b></td><td class="num"><b>${euros(total)}</b></td></tr></tbody></table>
    <p class="n">Les mesures de terrain (pH, température, débit selon les cas) sont réalisées par nos soins. Estimation basée sur les coûts constatés ou indicatifs, à confirmer par votre devis.</p>
    <div class="sig"><div>Bon pour commande (date, signature)</div><div>Accusé de réception du laboratoire</div></div>`;
  return exporterDoc(`Bon-de-commande-${labo?.nom || "labo"}-${datePassage || auj()}`, docHtml("Bon de commande d'analyses", corps));
}

/* ---------- Nouvelle fiche de saisie (remplace l'ancienne) ---------- */
VUES.saisie = (c, params) => {
  if (!D.chantiers.length) { c.innerHTML = `<div class="carte vide-msg">Crée d'abord un chantier.</div>`; return; }
  const ex = params.id ? D.campagnes.find(x => x.id === params.id) : null;
  let brouillon;
  if (ex) { brouillon = clone(ex); if (!brouillon.gps || (!brouillon.gps.lat && !brouillon.gps.lon)) { const chx = chantier(ex.chantierId); brouillon.gps = { lat: chx?.lat || "", lon: chx?.lon || "", source: chx?.lat ? "chantier" : "" }; } }
  else {
    const ch0 = chantier(params.chantierId) || D.chantiers.filter(x => !x.archive)[0] || D.chantiers[0];
    const pt0 = pointDe(ch0, params.pointId) || (ch0.points || [])[0];
    const prec = pt0 ? campagnesPoint(pt0.id).slice(-1)[0] : null;
    const pr0 = profil(pt0?.profilId);
    const h = new Date();
    brouillon = { id: uid(), chantierId: ch0.id, pointId: pt0?.id || "", profilId: pt0?.profilId || "", date: auj(), heure: `${String(h.getHours()).padStart(2, "0")}:${String(h.getMinutes()).padStart(2, "0")}`,
      labo: prec?.labo || "", laboId: prec?.laboId || "", preleveur: utilisateur(), rapport: "", commentaire: "", valeurs: {},
      parametres: clone([...(pr0?.parametres || []), ...(pt0?.parametresSup || [])]), cout: pr0 ? (coutEstime(pr0.id) || "") : "",
      typePrelevement: pr0?.categorie === "sol" ? "Composite (sol)" : "Ponctuel", gps: { lat: ch0.lat || "", lon: ch0.lon || "", source: ch0.lat ? "chantier" : "" },
      photos: [], aspect: [], statut: "saisi", prelevementFait: true };
    if (params.duplicataDe) {
      const o = D.campagnes.find(x => x.id === params.duplicataDe);
      if (o) Object.assign(brouillon, { chantierId: o.chantierId, pointId: o.pointId, profilId: o.profilId, date: o.date, heure: o.heure, parametres: clone(o.parametres), labo: o.labo, laboId: o.laboId, typePrelevement: o.typePrelevement, gps: clone(o.gps || {}), duplicataDe: o.id, cout: "" });
    }
    if (params.tourneeId) {
      const t = (D.tournees || []).find(x => x.id === params.tourneeId); const a = t?.arrets?.[params.arret];
      if (a) { brouillon.flacons = clone(a.flacons || []); changerEtatFlacons(brouillon, "preleve"); if (a.laboId) { brouillon.laboId = a.laboId; brouillon.labo = organisme(a.laboId)?.nom || brouillon.labo; } brouillon.tourneeId = t.id; brouillon.date = t.date <= auj() ? auj() : t.date; }
    }
  }
  calculerParametres(brouillon);
  let minControle = null;

  function rendre() {
    const ch = chantier(brouillon.chantierId);
    const pt = pointDe(ch, brouillon.pointId);
    const pr = profil(brouillon.profilId);
    const rend = pr?.rendement;
    const ev = evaluerCampagne(brouillon);
    const verrou = brouillon.statut === "valide";
    const dis = verrou ? "disabled" : "";
    const et = ETAPES[brouillon.statut || "saisi"];
    const orig = brouillon.duplicataDe ? D.campagnes.find(x => x.id === brouillon.duplicataDe) : null;
    c.innerHTML = `
    <div class="entete"><div><a href="#" id="retour" class="note">← ${ex ? "Retour" : "Annuler"}</a><h1>${ex ? "Analyse du " + dateLocale(ex.date) : brouillon.duplicataDe ? "Duplicata d'analyse" : "Nouvelle analyse"}</h1>
      <p class="sous">${esc(ch?.nom || "")}${pt ? " — " + esc(pt.nom) : ""}${orig ? ` — duplicata de l'analyse du ${dateLocale(orig.date)}` : ""}</p></div>
      <div class="actions">
        ${ex && !verrou && peut("supprimer") ? '<button class="btn danger" id="b-suppr">Supprimer</button>' : ""}
        ${ex ? '<button class="btn" id="b-fiche">📄 Fiche PDF</button>' : ""}
        ${!verrou ? '<button class="btn prim" id="b-ok">💾 Enregistrer</button>' : ""}</div></div>
    <div class="carte" style="padding:10px 14px"><div class="actions">
      <b>Étape :</b> <span class="st ${et.st === "proche" ? "prevu" : et.st}">${et.nom}</span>
      ${brouillon.saisiPar ? `<span class="note">saisi par ${esc(brouillon.saisiPar)}${brouillon.creeLeISO ? " le " + dateHeure(brouillon.creeLeISO) : ""}</span>` : ""}
      ${brouillon.verifiePar ? `<span class="note">· vérifié par ${esc(brouillon.verifiePar)}</span>` : ""}${brouillon.validePar ? `<span class="note">· validé par ${esc(brouillon.validePar)} le ${dateHeure(brouillon.valideLe)}</span>` : ""}
      <span style="flex:1"></span>
      ${ex && brouillon.statut === "saisi" && peut("valider") ? '<button class="btn petit" id="b-verif">✔︎ Marquer vérifié</button>' : ""}
      ${ex && brouillon.statut !== "valide" && peut("valider") ? '<button class="btn petit prim" id="b-valid">🔒 Valider</button>' : ""}
      ${verrou && peut("valider") ? '<button class="btn petit" id="b-deverr">🔓 Déverrouiller pour modifier</button>' : ""}
      ${ex && !brouillon.duplicataDe ? '<button class="btn petit" id="b-dup">⧉ Créer un duplicata</button>' : ""}
    </div>${verrou ? `<p class="note" style="margin:6px 0 0">Analyse validée : elle ne peut plus être modifiée sans être déverrouillée (la modification sera tracée).</p>` : ""}</div>
    <div class="carte"><div class="actions" style="margin-bottom:10px">
      <button class="btn" id="b-csv" ${dis}>📥 Importer Excel / CSV du labo</button>
      <button class="btn" id="b-edi" ${dis}>📥 Fichier EDILABO</button>
      <button class="btn ia" id="b-pdf" ${iaPermise(ch) && !verrou ? "" : "disabled"}>✨ Lire un PDF de labo</button>
      <button class="btn ia" id="b-ctrlia" ${iaPermise(ch) && !verrou ? "" : "disabled"}>✨ Contrôle IA des valeurs</button>
      <button class="btn ia" id="b-conseils" ${iaPermise(ch) ? "" : "disabled"}>✨ Conseils et ajustements</button>
    </div><div class="grille g4">
      <label class="champ">Chantier<select id="s-ch" ${ex || brouillon.duplicataDe ? "disabled" : ""}>${D.chantiers.filter(x => !x.archive || x.id === brouillon.chantierId).map(x => `<option value="${x.id}" ${x.id === brouillon.chantierId ? "selected" : ""}>${esc(x.nom)}</option>`).join("")}</select></label>
      <label class="champ">Point de prélèvement<select id="s-pt" ${ex || brouillon.duplicataDe ? "disabled" : ""}>${(ch?.points || []).map(x => `<option value="${x.id}" ${x.id === brouillon.pointId ? "selected" : ""}>${esc(x.nom)}</option>`).join("") || '<option value="">— aucun point —</option>'}</select></label>
      <label class="champ">Date de prélèvement<input id="s-date" type="date" value="${esc(brouillon.date)}" ${dis}></label>
      <label class="champ">Heure<input id="s-heure" type="time" value="${esc(brouillon.heure || "")}" ${dis}></label>
      <label class="champ">Laboratoire (annuaire)<select id="s-laboid" ${dis}><option value="">— autre / non choisi —</option>${(D.organismes || []).filter(o => o.type === "labo" || o.type === "bureau").sort((a, b) => a.nom.localeCompare(b.nom)).map(o => `<option value="${o.id}" ${o.id === brouillon.laboId ? "selected" : ""}>${esc(o.nom)}</option>`).join("")}</select></label>
      <label class="champ">Laboratoire (nom libre)<input id="s-labo" value="${esc(brouillon.labo)}" list="l-labos" ${dis}></label>
      <label class="champ">Préleveur<input id="s-prel" value="${esc(brouillon.preleveur)}" ${dis}></label>
      <label class="champ">N° de rapport<input id="s-rap" value="${esc(brouillon.rapport)}" ${dis}></label>
      <label class="champ">Coût de l'analyse (€ HT)<input id="s-cout" type="number" min="0" step="1" value="${esc(brouillon.cout ?? "")}" ${dis}></label>
      <label class="champ" style="grid-column: span 3">Norme appliquée<input value="${esc(pr ? pr.nom : "aucune")}" disabled></label>
    </div><datalist id="l-labos">${[...new Set(D.campagnes.map(x => x.labo).filter(Boolean))].map(l => `<option value="${esc(l)}">`).join("")}</datalist>
    ${!pt ? `<div class="encart attention">Ce chantier n'a pas de point de prélèvement. <a href="#" id="aj-pt">Ajouter un point</a>.</div>` : ""}
    ${(() => { const k = controleLabo(brouillon); const exg = pr?.exigence; if (!k) return ""; const cls = { ok: "", info: "", attention: "attention", danger: "danger" }[k.st];
      return `<div class="encart ${cls}"><b>${k.st === "ok" ? "✅" : k.st === "danger" ? "⛔" : k.st === "attention" ? "⚠️" : "ℹ️"} ${esc(LIB_NIVEAU[exg.niveau])}</b> — ${esc(k.msg)}${exg.terrain?.length ? `<div class="note" style="margin-top:4px">Mesurables sur place par l'entreprise : ${esc(exg.terrain.map(code => brouillon.parametres.find(x => x.code === code)?.nom || code).join(", "))}.</div>` : ""}</div>`; })()}
    ${pr ? `<p class="note" style="margin-bottom:0">Source : ${esc(pr.source)} — <a href="#" id="maj-seuils">recharger les seuils actuels de la norme</a></p>` : ""}
    </div>

    <details class="carte" id="d-terrain" ${ex ? "" : "open"}><summary><b>Fiche de prélèvement terrain</b> <span class="note">${[brouillon.typePrelevement, brouillon.meteo, brouillon.debit ? brouillon.debit + " m³/j" : "", (brouillon.photos || []).length ? (brouillon.photos.length + " photo(s)") : ""].filter(Boolean).map(esc).join(" · ")}</span></summary>
      <div class="grille g4" style="margin-top:10px">
        <label class="champ">Type de prélèvement<select id="s-type" ${dis}>${TYPES_PRELEV.map(t => `<option ${t === brouillon.typePrelevement ? "selected" : ""}>${t}</option>`).join("")}</select></label>
        <label class="champ">Débit journalier (m³/j)<input id="s-debit" value="${esc(brouillon.debit ?? "")}" placeholder="ex. 0,75" ${dis}>${(() => { const tsd = debitTelesurveillance(ch, brouillon.date); return tsd && !verrou ? `<button class="btn petit" id="b-tsd" style="margin-top:4px">📡 Télésurveillance : ${fmt(tsd.v)} m³ (${dateLocale(tsd.d)})</button>` : ""; })()}</label>
        <label class="champ">Météo du jour<select id="s-meteo" ${dis}><option value="">—</option>${METEOS.map(t => `<option ${t === brouillon.meteo ? "selected" : ""}>${t}</option>`).join("")}</select></label>
        <label class="champ">Pluie des 3 jours précédents (mm)<div class="ligne-flex" style="gap:6px"><input class="inp" id="s-pluie" value="${esc(brouillon.pluie72h ?? "")}" ${dis} style="flex:2;min-width:60px"><button class="btn petit" id="b-pluie" ${dis} title="Récupérer automatiquement la pluie des 3 jours précédents (version installée)" style="flex:1;min-width:0">Auto</button></div></label>
        <label class="champ">Latitude<input id="s-lat" value="${esc(brouillon.gps?.lat ?? "")}" ${dis}></label>
        <label class="champ">Longitude<input id="s-lon" value="${esc(brouillon.gps?.lon ?? "")}" ${dis}></label>
        <div class="champ" style="justify-content:flex-end"><button class="btn" id="b-gps" ${dis}>📍 Ma position</button></div>
        <div class="champ note" style="justify-content:flex-end">${brouillon.gps?.source ? "Position : " + esc(brouillon.gps.source) : ""}</div>
      </div>
      <div style="margin-top:10px"><span class="note">Aspect de l'échantillon :</span> ${ASPECTS.map(a => `<label class="case" style="display:inline-flex;margin-right:12px"><input type="checkbox" data-asp="${a}" ${(brouillon.aspect || []).includes(a) ? "checked" : ""} ${dis}> ${a}</label>`).join("")}</div>
      ${blocMaterielSaisie(brouillon, dis)}
      <label class="champ" style="margin-top:10px">État de l'ouvrage (roseaux, dépôts, colmatage, regards, alimentation…)<textarea id="s-etat" ${dis}>${esc(brouillon.etatOuvrage || "")}</textarea></label>
      <div style="margin-top:10px"><div class="actions"><b>Photos</b> <label class="btn petit" ${verrou ? 'style="pointer-events:none;opacity:.5"' : ""}>📷 Ajouter des photos<input type="file" id="s-photos" accept="image/*" capture="environment" multiple hidden></label></div>
        <div class="photos" id="z-photos">${(brouillon.photos || []).map((ph, i) => `<figure><img data-ref="${esc(ph.ref)}" data-url="${esc(ph.url || "")}" alt="Photo ${i + 1}">${verrou ? "" : `<button class="btn petit danger" data-delph="${i}" title="Retirer">✕</button>`}</figure>`).join("") || '<span class="note">Aucune photo.</span>'}</div></div>
    </details>

    <div class="carte"><div class="entete" style="margin-bottom:6px"><h2>Flacons et envoi au laboratoire</h2>
      <div class="actions">${(brouillon.flacons || []).length ? `
        <button class="btn petit" id="b-etiq">🏷️ Étiquettes QR</button><button class="btn petit" id="b-bord">📄 Bordereau d'envoi</button><button class="btn petit" id="b-bon">🧾 Bon de commande</button>
        ${!verrou ? `<button class="btn petit" id="b-env">🚚 Envoyé au labo</button><button class="btn petit" id="b-rec">🏁 Reçu par le labo</button>` : ""}` : `<button class="btn petit" id="b-genfl" ${dis}>＋ Préparer les flacons</button><button class="btn petit" id="b-bon">🧾 Bon de commande</button>`}</div></div>
      ${(brouillon.flacons || []).length ? `<div class="tab-scroll"><table><thead><tr><th>Code</th><th>Échantillon</th><th>Flacon</th><th>Analyses</th><th>État</th><th>Dernier mouvement</th></tr></thead><tbody>
        ${brouillon.flacons.map(f => { const fam = FAMILLES_FLACONS[f.famille] || {}; const h = (f.historique || []).slice(-1)[0];
          return `<tr><td><b>${esc(f.code)}</b></td><td>${esc(libEchantillon(f.echantillon, pr))}</td><td>${esc(fam.nom || f.famille)}<div class="note">${esc(fam.flacon || "")}</div></td><td class="note">${esc((f.codes || []).join(", "))}</td><td><span class="st ${f.etat === "resultats" ? "ok" : f.etat === "prevu" ? "vide" : "prevu"}">${esc(ETATS_FLACON[f.etat] || f.etat)}</span></td><td class="note">${h ? esc(dateHeure(h.quand) + " — " + h.qui) : ""}</td></tr>`; }).join("")}
      </tbody></table></div><p class="note">Chaque flacon porte un code unique et un QR code : il est suivi du prélèvement jusqu'aux résultats (chaîne de traçabilité).</p>`
      : `<p class="note">Prépare les flacons pour imprimer les étiquettes à QR code et le bordereau d'envoi. AquaSol déduit le flaconnage des paramètres à analyser (${besoinsFlacons(pr, []).length} flacon(s) pour ce point).</p>`}
    </div>

    ${blocSignatures(brouillon, verrou)}
    <div class="carte"><div class="entete" style="margin-bottom:6px"><h2 id="h-res">Résultats ${pastille(ev.statut)}</h2>
      <span class="note">Saisis « &lt;5 » pour une valeur sous la limite de quantification. Virgule ou point acceptés. Les lignes « calculé » se remplissent seules.</span></div>
    ${(brouillon.parametres || []).length ? `<div class="tab-scroll"><table><thead><tr><th>Paramètre</th><th>Unité</th><th class="num">Mini</th><th class="num">Maxi</th>${rend ? '<th class="num">Entrée</th>' : ""}<th class="num">${rend ? "Sortie" : "Résultat"}</th>${rend ? '<th class="num">Rendement</th>' : ""}<th>Statut</th><th>Référence</th></tr></thead><tbody>
    ${brouillon.parametres.map(p => { const r = ev.details[p.code] || {}; const v = brouillon.valeurs[p.code] || {};
      const cell = (k) => `<td class="num"><input class="inp${v.calc?.[k] ? " calc" : ""}" data-k="${k}" value="${esc(v[k] ?? "")}" ${dis} ${p.formule ? `title="Calculé : ${esc(p.formule)} (tu peux remplacer par une valeur du labo)"` : ""}></td>`;
      return `<tr class="l-${r.statut}" data-code="${esc(p.code)}"><td><b>${esc(p.nom)}</b>${p.formule ? ' <span class="tag eau">calculé</span>' : ""}${p.ajouteParIA ? ' <span class="tag">ajouté</span>' : ""}</td><td>${esc(p.unite)}</td><td class="num">${p.min === null || p.min === undefined ? "—" : fmt(Number(p.min), 4)}</td><td class="num">${p.max === null || p.max === undefined ? "—" : fmt(Number(p.max), 4)}${p.rendementMin ? `<div class="note">ou ≥ ${p.rendementMin} %</div>` : ""}</td>
      ${rend ? cell("entree") : ""}${cell("sortie")}
      ${rend ? `<td class="num" data-rd>${r.rendement !== null && r.rendement !== undefined ? fmt(r.rendement, 1) + " %" : "—"}</td>` : ""}
      <td data-st>${r.statut === "vide" ? "" : pastille(r.statut)}${r.info ? `<div class="note">${esc(r.info)}</div>` : ""}</td>
      <td class="note">${pr?.exigence ? (pr.exigence.terrain || []).includes(p.code) ? '<span class="tag phyto">terrain</span> ' : p.formule ? "" : pr.exigence.niveau === "agree" ? '<span class="tag eau">labo agréé</span> ' : '<span class="tag">labo</span> ' : ""}${esc(p.ref || p.note || "")}</td></tr>`; }).join("")}
    </tbody></table></div>` : `<div class="vide-msg">Aucun paramètre pour cette norme.</div>`}
    <div id="z-controles"></div>
    <label class="champ" style="margin-top:12px">Commentaire / observations<textarea id="s-com" ${dis}>${esc(brouillon.commentaire)}</textarea></label></div>
    <div id="z-flux"></div>
    <div id="z-dup"></div>
    <div class="carte" id="z-ia" ${brouillon.interpretationIA ? "" : "hidden"}><div class="entete" style="margin-bottom:4px"><h2>✨ Avis de l'assistant IA</h2><span class="note">${brouillon.interpretationIADate ? "le " + dateLocale(brouillon.interpretationIADate) : ""}</span></div>
      <div class="ia-texte" id="t-ia">${miseEnForme(brouillon.interpretationIA || "")}</div><div id="z-ia-actions"></div>
      <p class="note">Avis indicatif généré par IA, à confirmer par un professionnel et les textes en vigueur.</p></div>
    ${(brouillon.historique || []).length ? `<details class="carte"><summary><b>Historique des modifications</b> <span class="note">(${brouillon.historique.length})</span></summary><table style="margin-top:8px"><tbody>
      ${brouillon.historique.slice().reverse().map(h => `<tr><td style="white-space:nowrap">${esc(dateHeure(h.quand))}</td><td>${esc(h.qui)}</td><td><b>${esc(h.action)}</b>${(h.details || []).length ? `<div class="note">${h.details.map(esc).join("<br>")}</div>` : ""}</td></tr>`).join("")}</tbody></table></details>` : ""}`;

    remplirPhotos(c);
    majControles(); majFlux(); majDup();

    const lireChamps = () => {
      if (verrou) return;
      brouillon.date = $("#s-date", c).value || auj(); brouillon.heure = $("#s-heure", c).value; brouillon.labo = $("#s-labo", c).value.trim(); brouillon.preleveur = $("#s-prel", c).value.trim();
      brouillon.rapport = $("#s-rap", c).value.trim(); brouillon.commentaire = $("#s-com", c).value; brouillon.laboId = $("#s-laboid", c).value;
      brouillon.cout = $("#s-cout", c).value; brouillon.typePrelevement = $("#s-type", c).value; brouillon.debit = $("#s-debit", c).value.trim();
      brouillon.meteo = $("#s-meteo", c).value; brouillon.pluie72h = $("#s-pluie", c).value.trim(); brouillon.etatOuvrage = $("#s-etat", c).value;
      brouillon.gps = { ...(brouillon.gps || {}), lat: $("#s-lat", c).value.trim(), lon: $("#s-lon", c).value.trim() };
      brouillon.aspect = $$("[data-asp]", c).filter(x => x.checked).map(x => x.dataset.asp);
      if ($$("[data-mat]", c).length) brouillon.materiel = $$("[data-mat]", c).filter(x => x.checked).map(x => x.dataset.mat);
    };
    const rerendre = () => { lireChamps(); const y = $("#contenu").scrollTop; rendre(); $("#contenu").scrollTop = y; };

    $("#retour", c).onclick = (e) => { e.preventDefault(); if (params.tourneeId) return aller("tournee", { id: params.tourneeId }); history_retour(); };
    $("#s-ch", c).onchange = (e) => { lireChamps(); brouillon.chantierId = e.target.value; const ch1 = chantier(e.target.value); brouillon.gps = { lat: ch1.lat || "", lon: ch1.lon || "", source: ch1.lat ? "chantier" : "" }; changerPoint((ch1.points || [])[0]?.id || ""); };
    $("#s-pt", c).onchange = (e) => { lireChamps(); changerPoint(e.target.value); };
    function changerPoint(pid) {
      const p2 = pointDe(chantier(brouillon.chantierId), pid); const pr2 = profil(p2?.profilId);
      brouillon.pointId = pid; brouillon.profilId = p2?.profilId || ""; brouillon.parametres = clone([...(pr2?.parametres || []), ...(p2?.parametresSup || [])]); brouillon.valeurs = {}; brouillon.flacons = [];
      brouillon.cout = pr2 ? (coutEstime(pr2.id) || "") : ""; rendre();
    }
    $("#s-laboid", c).onchange = (e) => { lireChamps(); const o = organisme(e.target.value); if (o) brouillon.labo = o.nom; rerendre(); };
    $("#aj-pt", c) && ($("#aj-pt", c).onclick = (e) => { e.preventDefault(); editerPoint(chantier(brouillon.chantierId)); });
    $("#maj-seuils", c) && ($("#maj-seuils", c).onclick = (e) => { e.preventDefault(); if (verrou) return; lireChamps(); const ptx = pointDe(chantier(brouillon.chantierId), brouillon.pointId); brouillon.parametres = clone([...pr.parametres, ...(ptx?.parametresSup || [])]); calculerParametres(brouillon); rerendre(); toast("Seuils mis à jour depuis la norme actuelle."); });

    $$("input[data-k]", c).forEach(inp => inp.oninput = () => {
      const tr = inp.closest("tr"); const code = tr.dataset.code;
      const v = (brouillon.valeurs[code] = brouillon.valeurs[code] || {});
      v[inp.dataset.k] = inp.value; if (v.calc) delete v.calc[inp.dataset.k];
      inp.classList.remove("calc");
      calculerParametres(brouillon);
      for (const p of brouillon.parametres) {
        const ligne = $(`tr[data-code="${CSS.escape(p.code)}"]`, c); if (!ligne) continue;
        if (p.formule) for (const k of ["entree", "sortie"]) { const i2 = $(`input[data-k="${k}"]`, ligne); if (i2 && i2 !== document.activeElement) { i2.value = brouillon.valeurs[p.code]?.[k] ?? ""; i2.classList.toggle("calc", !!brouillon.valeurs[p.code]?.calc?.[k]); } }
        if (p.code !== code && !p.formule) continue;
        const r = evaluerParam(p, brouillon.valeurs[p.code] || {});
        ligne.className = "l-" + r.statut;
        $("[data-st]", ligne).innerHTML = (r.statut === "vide" ? "" : pastille(r.statut)) + (r.info ? `<div class="note">${esc(r.info)}</div>` : "");
        const rd = $("[data-rd]", ligne); if (rd) rd.textContent = r.rendement !== null ? fmt(r.rendement, 1) + " %" : "—";
      }
      const evg = evaluerCampagne(brouillon); const h2 = $("#h-res .st", c); if (h2) h2.outerHTML = pastille(evg.statut);
      clearTimeout(minControle); minControle = setTimeout(() => { majControles(); majFlux(); majDup(); }, 350);
    });
    $("#s-debit", c).oninput = () => { brouillon.debit = $("#s-debit", c).value.trim(); majFlux(); };

    $("#b-gps", c).onclick = () => {
      if (!navigator.geolocation) return toast("Position indisponible : coordonnées du chantier conservées.");
      toast("Recherche de la position…");
      navigator.geolocation.getCurrentPosition((pos) => {
        $("#s-lat", c).value = pos.coords.latitude.toFixed(6); $("#s-lon", c).value = pos.coords.longitude.toFixed(6);
        brouillon.gps = { lat: pos.coords.latitude.toFixed(6), lon: pos.coords.longitude.toFixed(6), source: `GPS de l'appareil (± ${Math.round(pos.coords.accuracy)} m) le ${dateHeure(maintenant())}` };
        rerendre(); toast("Position enregistrée.");
      }, () => toast("Position refusée ou indisponible sur cet appareil : coordonnées du chantier conservées.", 5000), { enableHighAccuracy: true, timeout: 12000 });
    };
    $("#b-pluie", c).onclick = async () => {
      lireChamps();
      const lat = nombre(brouillon.gps?.lat) ?? nombre(ch?.lat), lon = nombre(brouillon.gps?.lon) ?? nombre(ch?.lon);
      if (lat === null || lon === null) return toast("Renseigne d'abord les coordonnées GPS.");
      const r = await window.meteoPluie({ lat, lon, date: brouillon.date });
      if (r.erreur) return avertir(r.erreur);
      brouillon.pluie72h = String(r.pluie72h).replace(".", ","); rerendre(); toast(`Pluie des 3 jours précédents : ${brouillon.pluie72h} mm (Open-Meteo${r.perime ? ", dernière valeur connue" : ""}${r.manquants ? ", " + r.manquants + " jour(s) sans mesure" : ""}).`, 4000);
    };
    $("#s-photos", c).onchange = async (e) => {
      const fichiers = [...e.target.files]; if (!fichiers.length) return;
      toast("Enregistrement des photos…");
      const l = await ajouterPhotos(fichiers);
      lireChamps(); brouillon.photos = [...(brouillon.photos || []), ...l]; rerendre(); $("#d-terrain", c).open = true;
      if (l.length) toast(`${l.length} photo(s) ajoutée(s).`);
    };
    $$("[data-delph]", c).forEach(b => b.onclick = async () => {
      if (!(await confirmer("Retirer cette photo ?"))) return;
      const ph = brouillon.photos.splice(Number(b.dataset.delph), 1)[0];
      if (ph && !(ex?.photos || []).some(x => x.ref === ph.ref)) window.aquasol.supprimerPhoto(ph.ref);
      rendre(); $("#d-terrain", c).open = true;
    });
    $$("#z-photos img", c).forEach(img => img.onclick = () => modale(`<img src="${img.src}" style="width:100%;border-radius:8px"><div class="pied"><button class="btn prim" data-fermer>Fermer</button></div>`));

    // Flacons
    $("#b-genfl", c) && ($("#b-genfl", c).onclick = () => {
      lireChamps(); const ptx = pointDe(ch, brouillon.pointId);
      brouillon.flacons = genererFlacons(pr, brouillon.date, ptx?.parametresSup); changerEtatFlacons(brouillon, "preleve");
      if (!brouillon.flacons.length) toast("Aucun flacon nécessaire : uniquement des mesures de terrain."); rerendre();
    });
    $("#b-etiq", c) && ($("#b-etiq", c).onclick = () => { lireChamps(); imprimerEtiquettes([{ cp: brouillon, flacons: brouillon.flacons }], `${ch?.nom || ""} ${pt?.nom || ""}`); });
    $("#b-bord", c) && ($("#b-bord", c).onclick = () => { lireChamps(); bordereauEnvoi([{ cp: brouillon, flacons: brouillon.flacons }], brouillon.labo, `${ch?.nom || ""} — ${dateLocale(brouillon.date)}`); });
    $("#b-bon", c) && ($("#b-bon", c).onclick = () => { lireChamps(); bonDeCommande([{ ch, pt, prof: pr, parametresSup: pointDe(ch, brouillon.pointId)?.parametresSup, flacons: brouillon.flacons }], brouillon.laboId, `${ch?.nom || ""} — ${pt?.nom || ""}`, brouillon.date); });
    $("#b-env", c) && ($("#b-env", c).onclick = () => { lireChamps(); changerEtatFlacons(brouillon, "envoye"); rerendre(); toast("Flacons marqués « envoyés » : pense à enregistrer."); });
    $("#b-rec", c) && ($("#b-rec", c).onclick = () => { lireChamps(); changerEtatFlacons(brouillon, "recu"); rerendre(); toast("Flacons marqués « reçus par le labo » : pense à enregistrer."); });

    // Étapes
    const changerEtape = (nouv, action) => {
      lireChamps(); const cible = ex || brouillon;
      Object.assign(cible, brouillon);
      cible.statut = nouv;
      if (nouv === "verifie") cible.verifiePar = utilisateur();
      if (nouv === "valide") { cible.validePar = utilisateur(); cible.valideLe = maintenant(); }
      if (nouv === "saisi") { delete cible.validePar; delete cible.valideLe; delete cible.verifiePar; }
      ajouterHistorique(cible, action);
      sauver(); aller("saisie", { ...params, id: cible.id });
    };
    $("#b-verif", c) && ($("#b-verif", c).onclick = () => changerEtape("verifie", "Marquée vérifiée"));
    $("#b-valid", c) && ($("#b-valid", c).onclick = async () => {
      const k = controlesSaisie(brouillon);
      if (k.bloquants.length) return avertir("Impossible de valider :\n• " + k.bloquants.join("\n• "));
      if (!(await confirmer(`Valider cette analyse ? Elle sera verrouillée.${k.alertes.length ? "\n\nPoints signalés :\n• " + k.alertes.join("\n• ") : ""}`, "Valider"))) return;
      changerEtape("valide", "Validée");
    });
    $("#b-deverr", c) && ($("#b-deverr", c).onclick = async () => { if (!(await confirmer("Déverrouiller cette analyse validée ? Elle repassera à l'étape « Saisi » et la modification sera tracée.", "Déverrouiller"))) return; changerEtape("saisi", "Déverrouillée pour modification"); });
    $("#b-dup", c) && ($("#b-dup", c).onclick = () => aller("saisie", { duplicataDe: ex.id, chantierId: ex.chantierId }));

    // Enregistrement
    $("#b-ok", c) && ($("#b-ok", c).onclick = async () => {
      lireChamps();
      if (!brouillon.pointId) return avertir("Choisis un point de prélèvement.");
      for (const k of Object.keys(brouillon.valeurs)) { const v = brouillon.valeurs[k]; if (!String(v.sortie ?? "").trim() && !String(v.entree ?? "").trim()) delete brouillon.valeurs[k]; }
      calculerParametres(brouillon);
      const k = controlesSaisie(brouillon);
      if (k.bloquants.length) return avertir("Corrige avant d'enregistrer :\n• " + k.bloquants.join("\n• "));
      if (k.alertes.length && !(await confirmer("Points à vérifier :\n• " + k.alertes.join("\n• ") + "\n\nEnregistrer quand même ?", "Enregistrer"))) return;
      if (Object.keys(brouillon.valeurs).length && (brouillon.flacons || []).length) changerEtatFlacons(brouillon, "resultats");
      if (ex) {
        const d = differences(ex, brouillon);
        if (d.length || JSON.stringify(ex) !== JSON.stringify(brouillon)) {
          if (brouillon.statut === "verifie" && d.length) { brouillon.statut = "saisi"; delete brouillon.verifiePar; d.push("Étape repassée à « Saisi » (valeurs modifiées après vérification)"); }
          ajouterHistorique(brouillon, "Modification", d);
        }
        Object.assign(ex, brouillon);
      } else {
        brouillon.creeLe = auj(); brouillon.creeLeISO = maintenant(); brouillon.saisiPar = utilisateur(); brouillon.statut = brouillon.statut || "saisi";
        ajouterHistorique(brouillon, brouillon.duplicataDe ? "Création (duplicata)" : "Création");
        D.campagnes.push(brouillon);
        if (params.tourneeId) { const t = (D.tournees || []).find(x => x.id === params.tourneeId); const a = t?.arrets?.[params.arret]; if (a) { a.fait = true; a.campagneId = brouillon.id; a.faitLe = maintenant(); } }
      }
      if (brouillon.debit && !brouillon.valeurs.DEBIT && brouillon.parametres.some(p => p.code === "DEBIT")) brouillon.valeurs.DEBIT = { sortie: brouillon.debit };
      const ptx = pointDe(chantier(brouillon.chantierId), brouillon.pointId);
      if (ptx?.dateForcee && brouillon.date >= ptx.dateForcee.poseLe) delete ptx.dateForcee;
      sauver();
      const evf = evaluerCampagne(brouillon);
      toast(evf.statut === "hors" ? `Enregistré — ${evf.nbHors} paramètre(s) hors norme : contre-analyse programmée sous ${R().contreDelaiJours} jours.` : Object.keys(brouillon.valeurs).length ? "Analyse enregistrée." : "Prélèvement enregistré : les résultats pourront être saisis à réception.", 4500);
      if (params.tourneeId) aller("tournee", { id: params.tourneeId }); else aller("chantier", { id: brouillon.chantierId });
    });
    ex && $("#b-suppr", c) && ($("#b-suppr", c).onclick = async () => {
      if (!(await confirmer("Supprimer cette analyse ? Ses photos seront aussi supprimées."))) return;
      for (const ph of ex.photos || []) window.aquasol.supprimerPhoto(ph.ref);
      D.campagnes = D.campagnes.filter(x => x.id !== ex.id); sauver(); aller("chantier", { id: ex.chantierId });
    });
    $("#b-csv", c).onclick = async () => { lireChamps(); await importerTableurLabo(brouillon, rerendre); };
    $("#b-edi", c).onclick = async () => { lireChamps(); await importerEdilabo(brouillon, rerendre); };
    $("#b-fiche", c) && ($("#b-fiche", c).onclick = () => { lireChamps(); fichePrelevementPdf(brouillon); });
    $("#b-tsd", c) && ($("#b-tsd", c).onclick = () => { lireChamps(); brouillon.debit = String(debitTelesurveillance(ch, brouillon.date).v).replace(".", ","); rerendre(); toast("Débit de télésurveillance repris."); });
    $$("[data-mat]", c).forEach(cb => cb.onchange = () => { lireChamps(); rerendre(); $("#d-terrain", c).open = true; });
    lierSignatures(c, brouillon, () => { lireChamps(); rerendre(); });
    $("#b-pdf", c).onclick = async () => { lireChamps(); await importerPdfIA(brouillon, () => { calculerParametres(brouillon); rerendre(); }); };
    $("#b-ctrlia", c).onclick = async () => { lireChamps(); await controleIA(brouillon, rerendre); };
    $("#b-conseils", c).onclick = async () => { lireChamps(); await conseilsIA(brouillon, ex); };
  }
  function majControles() {
    const z = $("#z-controles", c); if (!z) return;
    const k = controlesSaisie(brouillon);
    z.innerHTML = k.bloquants.length || k.alertes.length ? `<div class="encart ${k.bloquants.length ? "danger" : "attention"}" style="margin-top:10px"><b>Contrôles automatiques</b>
      ${k.bloquants.map(x => `<div>⛔ ${esc(x)}</div>`).join("")}${k.alertes.map(x => `<div>⚠️ ${esc(x)}</div>`).join("")}</div>` : (Object.keys(brouillon.valeurs || {}).length ? `<p class="note" style="margin-top:8px">✅ Contrôles automatiques : aucune incohérence détectée.</p>` : "");
  }
  function majFlux() {
    const z = $("#z-flux", c); if (!z) return;
    const f = fluxCampagne(brouillon);
    if (!f) { z.innerHTML = ""; return; }
    z.innerHTML = `<div class="carte"><h2>Débit, flux et charge de l'ouvrage</h2><div class="grille g4" style="margin-bottom:10px">
      <div><span class="note">Débit</span><br><b>${fmt(f.debit)} m³/j</b></div>
      <div><span class="note">Charge hydraulique</span><br><b>${f.tauxHydro !== null ? fmt(f.tauxHydro, 0) + " %" : "—"}</b><div class="note">base ${R().volumeEH || 150} L/EH/j</div></div>
      <div><span class="note">Charge organique reçue</span><br><b>${f.ehOrga !== null ? fmt(f.ehOrga, 1) + " EH" : "—"}</b><div class="note">${R().gDBO5EH || 60} g DBO5/EH/j</div></div>
      <div><span class="note">Taux de charge organique</span><br><b>${f.tauxOrga !== null ? fmt(f.tauxOrga, 0) + " %" : "—"}</b>${f.tauxOrga > 100 ? ' <span class="st hors">surcharge</span>' : f.tauxOrga !== null && f.tauxOrga < 30 ? ' <span class="st vide">sous-chargé</span>' : ""}</div></div>
      ${f.flux.length ? `<table><thead><tr><th>Paramètre</th><th class="num">Flux entrée (kg/j)</th><th class="num">Flux sortie (kg/j)</th><th class="num">Abattu (kg/j)</th></tr></thead><tbody>
      ${f.flux.map(x => `<tr><td>${esc(x.nom)}</td><td class="num">${x.entree !== null ? fmt(x.entree, 3) : "—"}</td><td class="num">${x.sortie !== null ? fmt(x.sortie, 3) : "—"}</td><td class="num">${x.entree !== null && x.sortie !== null ? fmt(x.entree - x.sortie, 3) : "—"}</td></tr>`).join("")}</tbody></table>` : ""}</div>`;
  }
  function majDup() {
    const z = $("#z-dup", c); if (!z || !brouillon.duplicataDe) return;
    const l = ecartsDuplicata(brouillon);
    z.innerHTML = `<div class="carte"><h2>Comparaison avec l'analyse d'origine</h2>${l.length ? `<table><thead><tr><th>Paramètre</th><th class="num">Origine</th><th class="num">Duplicata</th><th class="num">Écart</th></tr></thead><tbody>
      ${l.map(x => `<tr class="${x.alerte ? "l-proche" : ""}"><td>${esc(x.nom)}</td><td class="num">${fmt(x.a)}</td><td class="num">${fmt(x.b)}</td><td class="num">${fmt(x.ecart, 0)} %${x.alerte ? " ⚠️" : ""}</td></tr>`).join("")}</tbody></table>
      <p class="note">Un écart de plus de 20 % entre les deux résultats peut signaler un problème de prélèvement, de conservation ou d'analyse.</p>` : `<p class="note">Saisis les résultats du duplicata pour comparer.</p>`}</div>`;
  }
  rendre();
};

/* ---------- Import d'un fichier Excel / CSV de laboratoire ---------- */
async function importerTableurLabo(cp, rendre) {
  if (!profil(cp.profilId)) return avertir("Choisis d'abord un point de prélèvement.");
  const f = await window.aquasol.ouvrirFichier({ titre: "Fichier de résultats du laboratoire", filtres: [{ name: "Excel ou CSV", extensions: ["xlsx", "csv", "txt"] }] });
  if (!f) return; if (f.erreur) return avertir(f.erreur);
  let lignes; try { lignes = await lireTableur(f); } catch (e) { return avertir(e.message); }
  if (!lignes.length) return avertir("Le fichier est vide.");
  const params = cp.parametres || [];
  const prof = profil(cp.profilId);
  const nbCol = Math.max(...lignes.map(l => l.length));
  // Détection automatique : format « une ligne par paramètre » ou « une colonne par paramètre »
  let entete = 0, mode = "ligne", colParam = 0, colVal = 1, colEch = -1;
  let meilleur = { n: 0 };
  for (let i = 0; i < Math.min(lignes.length, 15); i++) { const n = lignes[i].filter(x => reconnaitreParam(x, params)).length; if (n > meilleur.n) meilleur = { n, i }; }
  const parCol = Array.from({ length: nbCol }, (_, j) => lignes.filter(l => reconnaitreParam(l[j], params)).length);
  const maxCol = Math.max(...parCol);
  if (meilleur.n >= 2 && meilleur.n > maxCol) { mode = "colonne"; entete = meilleur.i; }
  else {
    colParam = parCol.indexOf(maxCol);
    const estNombre = (x) => lireValeur(x) !== null;
    const scores = Array.from({ length: nbCol }, (_, j) => j === colParam ? -1 : lignes.filter(l => reconnaitreParam(l[colParam], params) && estNombre(l[j])).length);
    colVal = scores.indexOf(Math.max(...scores));
    for (let j = 0; j < nbCol; j++) if (j !== colParam && j !== colVal && lignes.some(l => /entr|brut|amont|sortie|trait|aval|rejet/i.test(l[j] || ""))) { colEch = j; break; }
    entete = Math.max(0, lignes.findIndex(l => reconnaitreParam(l[colParam], params)) - 1);
  }
  const lettre = (j) => String.fromCharCode(65 + (j % 26)) + (j >= 26 ? Math.floor(j / 26) : "");
  const optCols = (sel, vide) => (vide ? `<option value="-1">—</option>` : "") + Array.from({ length: nbCol }, (_, j) => `<option value="${j}" ${j === sel ? "selected" : ""}>Colonne ${lettre(j)}${lignes[entete]?.[j] ? " — " + esc(String(lignes[entete][j]).slice(0, 24)) : ""}</option>`).join("");
  function resultat() {
    const vals = {}, ignores = new Set();
    if (mode === "ligne") {
      for (const l of lignes) {
        const code = reconnaitreParam(l[colParam], params); const v = l[colVal];
        if (!code) { if (l[colParam] && lireValeur(v) !== null) ignores.add(l[colParam]); continue; }
        if (v === undefined || v === "" || lireValeur(v) === null) continue;
        const ech = colEch >= 0 && /entr|brut|amont/i.test(l[colEch] || "") ? "entree" : "sortie";
        (vals[code] = vals[code] || {})[prof.rendement ? ech : "sortie"] = String(v).trim();
      }
    } else {
      const tete = lignes[entete] || [];
      const lignesDonnees = lignes.slice(entete + 1).filter(l => l.some(x => lireValeur(x) !== null));
      lignesDonnees.forEach((l, idx) => {
        const role = rolesLignes[idx] || (prof.rendement ? (/entr|brut|amont/i.test(l.join(" ")) ? "entree" : "sortie") : "sortie");
        if (role === "ignorer") return;
        tete.forEach((h, j) => { const code = reconnaitreParam(h, params); if (!code) { if (h && lireValeur(l[j]) !== null) ignores.add(h); return; } if (l[j] !== undefined && l[j] !== "" && lireValeur(l[j]) !== null) (vals[code] = vals[code] || {})[role] = String(l[j]).trim(); });
      });
    }
    return { vals, ignores: [...ignores] };
  }
  const rolesLignes = {};
  const dessiner = (m) => {
    const res = resultat();
    const lignesDonnees = mode === "colonne" ? lignes.slice(entete + 1).filter(l => l.some(x => lireValeur(x) !== null)) : [];
    $("#tb-reglages", m).innerHTML = mode === "ligne" ? `<div class="grille g3">
        <label class="champ">Colonne des paramètres<select id="tb-cp">${optCols(colParam)}</select></label>
        <label class="champ">Colonne des résultats<select id="tb-cv">${optCols(colVal)}</select></label>
        ${prof.rendement ? `<label class="champ">Colonne entrée / sortie (facultatif)<select id="tb-ce">${optCols(colEch, true)}</select></label>` : ""}</div>`
      : `<label class="champ">Ligne des titres de colonnes<select id="tb-ent">${lignes.slice(0, 15).map((l, i) => `<option value="${i}" ${i === entete ? "selected" : ""}>Ligne ${i + 1} — ${esc(l.filter(Boolean).slice(0, 4).join(" | ").slice(0, 60))}</option>`).join("")}</select></label>
        ${lignesDonnees.length ? `<table style="margin-top:8px"><tbody>${lignesDonnees.slice(0, 10).map((l, i) => `<tr><td class="note">${esc(l.filter(Boolean).slice(0, 3).join(" | ").slice(0, 50))}</td><td><select class="inp" data-role="${i}" style="width:130px">${(prof.rendement ? ["sortie", "entree", "ignorer"] : ["sortie", "ignorer"]).map(r => `<option value="${r}" ${(rolesLignes[i] || (prof.rendement && /entr|brut|amont/i.test(l.join(" ")) ? "entree" : "sortie")) === r ? "selected" : ""}>${{ sortie: prof.rendement ? "Sortie" : "Résultat", entree: "Entrée", ignorer: "Ignorer" }[r]}</option>`).join("")}</select></td></tr>`).join("")}</tbody></table>` : ""}`;
    $("#tb-res", m).innerHTML = `<table><thead><tr><th>Paramètre AquaSol</th>${prof.rendement ? '<th class="num">Entrée</th>' : ""}<th class="num">${prof.rendement ? "Sortie" : "Valeur"}</th></tr></thead><tbody>
      ${params.filter(p => res.vals[p.code]).map(p => `<tr><td>${esc(p.nom)}</td>${prof.rendement ? `<td class="num">${esc(res.vals[p.code].entree || "")}</td>` : ""}<td class="num">${esc(res.vals[p.code].sortie || "")}</td></tr>`).join("") || `<tr><td colspan="3" class="vide-msg">Aucune correspondance : change les colonnes, ou laisse l'IA faire la correspondance.</td></tr>`}</tbody></table>
      ${res.ignores.length ? `<p class="note">Non reconnus (ignorés) : ${esc(res.ignores.slice(0, 12).join(", "))}${res.ignores.length > 12 ? "…" : ""}</p>` : ""}`;
    $("#tb-ok", m).disabled = !Object.keys(res.vals).length;
    $("#tb-cp", m) && ($("#tb-cp", m).onchange = (e) => { colParam = Number(e.target.value); dessiner(m); });
    $("#tb-cv", m) && ($("#tb-cv", m).onchange = (e) => { colVal = Number(e.target.value); dessiner(m); });
    $("#tb-ce", m) && ($("#tb-ce", m).onchange = (e) => { colEch = Number(e.target.value); dessiner(m); });
    $("#tb-ent", m) && ($("#tb-ent", m).onchange = (e) => { entete = Number(e.target.value); dessiner(m); });
    $$("[data-role]", m).forEach(s => s.onchange = () => { rolesLignes[s.dataset.role] = s.value; dessiner(m); });
  };
  modale(`<h2>📥 Import de « ${esc(f.nom)} »</h2>
    <div class="onglets"><button id="tb-m1" class="${mode === "ligne" ? "actif" : ""}">Une ligne par paramètre</button><button id="tb-m2" class="${mode === "colonne" ? "actif" : ""}">Une colonne par paramètre</button></div>
    <div id="tb-reglages"></div>
    <details style="margin:10px 0"><summary class="note">Aperçu du fichier (${lignes.length} lignes)</summary><div class="tab-scroll" style="max-height:220px"><table><tbody>${lignes.slice(0, 25).map((l, i) => `<tr><td class="note">${i + 1}</td>${Array.from({ length: Math.min(nbCol, 10) }, (_, j) => `<td>${esc(String(l[j] ?? "").slice(0, 30))}</td>`).join("")}</tr>`).join("")}</tbody></table></div></details>
    <h3>Valeurs reconnues</h3><div id="tb-res"></div>
    <div class="pied"><button class="btn ia" id="tb-ia" ${iaPermise(chantier(cp.chantierId)) ? "" : "disabled"}>✨ Laisser l'IA faire la correspondance</button><span style="flex:1"></span><button class="btn" data-fermer>Annuler</button><button class="btn prim" id="tb-ok">Appliquer</button></div>`,
  (m, fermer) => {
    dessiner(m);
    $("#tb-m1", m).onclick = () => { mode = "ligne"; $("#tb-m1", m).classList.add("actif"); $("#tb-m2", m).classList.remove("actif"); dessiner(m); };
    $("#tb-m2", m).onclick = () => { mode = "colonne"; $("#tb-m2", m).classList.add("actif"); $("#tb-m1", m).classList.remove("actif"); dessiner(m); };
    $("#tb-ok", m).onclick = () => {
      const res = resultat();
      for (const [code, v] of Object.entries(res.vals)) cp.valeurs[code] = { ...(cp.valeurs[code] || {}), ...v, calc: undefined };
      cp.importSource = f.nom; calculerParametres(cp);
      fermer(); rendre(); toast(`${Object.keys(res.vals).length} valeur(s) importée(s) : vérifie puis enregistre.`, 4500);
    };
    $("#tb-ia", m).onclick = async () => {
      $("#tb-res", m).innerHTML = `<p class="chargement">${IA} analyse le fichier</p>`;
      const r = await iaJson(`Voici un fichier de résultats de laboratoire (tableau, une ligne par ligne du fichier, cellules séparées par « | »). Fais la correspondance avec les paramètres attendus.
Paramètres attendus (code — nom — unité) :
${params.map(p => `${p.code} — ${p.nom} — ${p.unite}`).join("\n")}
${prof.rendement ? "Il peut y avoir un échantillon d'ENTRÉE (eaux brutes) et un de SORTIE (eaux traitées)." : "Mets chaque valeur dans « sortie »."}
Garde les valeurs telles qu'écrites (ex. \"<5\"). Convertis seulement si l'unité diffère et signale-le. N'invente rien.
Fichier :
${lignes.slice(0, 80).map(l => l.join(" | ")).join("\n")}
Réponds en JSON : {"valeurs":{"CODE":{"entree":"","sortie":""}},"remarques":""}`, "Tu fais correspondre des résultats de laboratoire à une liste de paramètres, avec rigueur. Tu ne devines jamais une valeur absente.");
      if (r.erreur) { $("#tb-res", m).innerHTML = `<div class="encart danger">${esc(r.erreur)}</div>`; return; }
      const vals = r.data?.valeurs || {};
      const l = params.filter(p => vals[p.code] && (vals[p.code].entree || vals[p.code].sortie));
      $("#tb-res", m).innerHTML = `<table><tbody>${l.map(p => `<tr><td>${esc(p.nom)}</td>${prof.rendement ? `<td class="num">${esc(vals[p.code].entree || "")}</td>` : ""}<td class="num">${esc(vals[p.code].sortie || "")}</td></tr>`).join("") || '<tr><td class="vide-msg">Rien de reconnu.</td></tr>'}</tbody></table>${r.data?.remarques ? `<div class="encart">${esc(r.data.remarques)}</div>` : ""}`;
      $("#tb-ok", m).disabled = !l.length;
      $("#tb-ok", m).onclick = () => { for (const p of l) cp.valeurs[p.code] = { entree: prof.rendement ? (vals[p.code].entree || "") : "", sortie: vals[p.code].sortie || "" }; cp.importSource = f.nom + " (IA)"; calculerParametres(cp); fermer(); rendre(); toast(`${l.length} valeur(s) importée(s) par l'IA : vérifie puis enregistre.`, 4500); };
    };
  });
}

/* ---------- Tournées de prélèvement ---------- */
function ordonnerArrets(arrets, depart) {
  const avec = arrets.filter(a => { const ch = chantier(a.chantierId); return nombre(ch?.lat) !== null && nombre(ch?.lon) !== null; });
  const sans = arrets.filter(a => !avec.includes(a));
  const res = []; let pos = depart && nombre(depart.lat) !== null ? depart : (avec[0] ? chantier(avec[0].chantierId) : null);
  const reste = [...avec];
  while (reste.length) {
    let iMin = 0, dMin = Infinity;
    reste.forEach((a, i) => { const d = pos ? distanceKm(pos, chantier(a.chantierId)) : 0; if (d < dMin) { dMin = d; iMin = i; } });
    const a = reste.splice(iMin, 1)[0]; res.push(a); pos = chantier(a.chantierId);
  }
  // les arrêts d'un même chantier restent groupés
  return [...res, ...sans];
}
function kmTournee(t) {
  let total = 0, prec = nombre(R().depart?.lat) !== null ? R().depart : null; const parArret = [];
  for (const a of t.arrets) { const ch = chantier(a.chantierId); const d = prec && ch ? distanceKm(prec, ch) : null; parArret.push(d); if (d) total += d; if (nombre(ch?.lat) !== null) prec = ch; }
  if (prec && nombre(R().depart?.lat) !== null) { const d = distanceKm(prec, R().depart); if (d) total += d; }
  return { total: total * 1.3, parArret: parArret.map(d => d === null ? null : d * 1.3) };
}
function laboHabituel(pt) { const c = campagnesPoint(pt.id).slice(-1)[0]; return c?.laboId || ""; }
function creerArret(e) {
  const ch = chantier(e.chantierId), pt = pointDe(ch, e.pointId), pr = profil(pt?.profilId);
  return { chantierId: e.chantierId, pointId: e.pointId, motif: e.motif, dateEcheance: e.date, laboId: laboHabituel(pt), flacons: genererFlacons(pr, auj(), pt?.parametresSup), fait: false };
}
VUES.tournee = (c, params) => {
  D.tournees = D.tournees || [];
  if (params.id) return vueTourneeDetail(c, params.id);
  const ech = toutesEcheances().filter(e => e.type === "analyse" && e.jours <= 60);
  const deja = new Set(D.tournees.filter(t => t.arrets.some(a => !a.fait)).flatMap(t => t.arrets.filter(a => !a.fait).map(a => a.pointId)));
  const dep = R().depart || {};
  c.innerHTML = `<div class="entete"><div><h1>Tournées de prélèvement</h1><p class="sous">Regroupe les prélèvements à faire, dans l'ordre du trajet, avec flacons, étiquettes et bons de commande.</p></div></div>
  ${nombre(dep.lat) === null ? `<div class="encart attention">Point de départ non renseigné : l'ordre des arrêts part du premier chantier. Renseigne ton dépôt dans <a href="#" id="go-reg">Réglages → Terrain</a>.</div>` : ""}
  <div class="carte"><h2>Préparer une tournée</h2>
    <div class="ligne-flex" style="margin-bottom:10px"><label class="champ">Date de la tournée<input type="date" id="t-date" value="${auj()}"></label><label class="champ">Nom (facultatif)<input id="t-nom" placeholder="ex. Secteur Aix nord"></label></div>
    ${ech.length ? `<div class="tab-scroll"><table><thead><tr><th></th><th>État</th><th>Échéance</th><th>Chantier</th><th>Commune</th><th>Point / analyse</th><th class="num">Distance du dépôt</th></tr></thead><tbody>
    ${ech.map((e, i) => { const ch = chantier(e.chantierId); const d = distanceKm(dep, ch || {}); return `<tr><td><input type="checkbox" data-e="${i}" ${e.etat !== "prevu" && !deja.has(e.pointId) ? "checked" : ""}></td><td>${pastille(e.etat, e.etatLib)}</td><td>${dateLocale(e.date)}</td><td>${esc(e.chantierNom)}</td><td>${esc(ch?.commune || "")}</td><td>${esc(e.pointNom)}<div class="note">${esc(e.profilNom.split(" — ")[0])}${deja.has(e.pointId) ? " — déjà dans une tournée" : ""}</div></td><td class="num">${d !== null ? fmt(d * 1.3, 0) + " km" : "—"}</td></tr>`; }).join("")}
    </tbody></table></div><div class="actions" style="margin-top:10px"><button class="btn prim" id="t-creer">🚐 Créer la tournée</button><span class="note">Les échéances des 60 prochains jours sont proposées ; celles en retard ou proches sont cochées.</span></div>` : `<div class="vide-msg">Aucune échéance dans les 60 prochains jours.</div>`}
  </div>
  <div class="carte"><h2>Tournées enregistrées</h2>${D.tournees.length ? `<table><thead><tr><th>Date</th><th>Nom</th><th class="num">Arrêts</th><th>Avancement</th><th class="num">Distance estimée</th></tr></thead><tbody>
    ${D.tournees.slice().sort((a, b) => b.date.localeCompare(a.date)).map(t => { const n = t.arrets.length, f = t.arrets.filter(a => a.fait).length; return `<tr class="clic" data-t="${t.id}"><td><b>${dateLocale(t.date)}</b></td><td>${esc(t.nom || "")}</td><td class="num">${n}</td><td><div class="barre-av"><span style="width:${n ? f / n * 100 : 0}%"></span></div><span class="note">${f} / ${n}</span></td><td class="num">${fmt(kmTournee(t).total, 0)} km</td></tr>`; }).join("")}
  </tbody></table>` : `<div class="vide-msg">Aucune tournée.</div>`}</div>`;
  $("#go-reg", c) && ($("#go-reg", c).onclick = (e) => { e.preventDefault(); aller("reglages"); });
  $$("[data-t]", c).forEach(r => r.onclick = () => aller("tournee", { id: r.dataset.t }));
  $("#t-creer", c) && ($("#t-creer", c).onclick = () => {
    const choix = $$("[data-e]", c).filter(x => x.checked).map(x => ech[Number(x.dataset.e)]);
    if (!choix.length) return toast("Coche au moins un prélèvement.");
    const t = { id: uid(), date: $("#t-date", c).value || auj(), nom: $("#t-nom", c).value.trim(), creeLe: maintenant(), creePar: utilisateur(), arrets: ordonnerArrets(choix.map(creerArret), R().depart) };
    D.tournees.push(t); sauver(); aller("tournee", { id: t.id }); toast("Tournée créée, dans l'ordre du trajet le plus court.");
  });
};
function vueTourneeDetail(c, id) {
  const t = D.tournees.find(x => x.id === id); if (!t) return aller("tournee");
  const km = kmTournee(t); const n = t.arrets.length, fait = t.arrets.filter(a => a.fait).length;
  const labos = (D.organismes || []).filter(o => o.type === "labo" || o.type === "bureau");
  c.innerHTML = `<div class="entete"><div><a href="#" id="retour" class="note">← Tournées</a><h1>Tournée du ${dateLocale(t.date)}${t.nom ? " — " + esc(t.nom) : ""}</h1>
    <p class="sous">${n} arrêt(s) · environ ${fmt(km.total, 0)} km (estimation à vol d'oiseau × 1,3)</p></div>
    <div class="actions"><button class="btn" id="b-iti">🗺️ Itinéraire</button><button class="btn" id="b-feuille">📄 Feuille de tournée</button><button class="btn" id="b-etq">🏷️ Étiquettes</button><button class="btn" id="b-bons">🧾 Bons de commande</button><button class="btn" id="b-bords">📦 Bordereaux</button><button class="btn ia" id="b-tia" ${iaPermise() ? "" : "disabled"}>✨ Conseils IA</button></div></div>
  <div class="carte" style="padding:10px 14px"><div class="actions"><b>Avancement :</b><div class="barre-av" style="width:220px"><span style="width:${n ? fait / n * 100 : 0}%"></span></div><b>${fait} / ${n}</b><span style="flex:1"></span><button class="btn petit" id="b-opt">↻ Réordonner par distance</button><button class="btn petit danger" id="b-sup">Supprimer la tournée</button></div></div>
  <div id="z-tia"></div>
  <div class="carte"><div class="tab-scroll"><table><thead><tr><th>#</th><th></th><th>Chantier</th><th>Point / analyse</th><th>Flacons</th><th>Laboratoire</th><th class="num">Trajet</th><th>État</th><th></th></tr></thead><tbody>
  ${t.arrets.map((a, i) => { const ch = chantier(a.chantierId), pt = pointDe(ch, a.pointId), pr = profil(pt?.profilId); const fam = {}; for (const f of a.flacons || []) fam[f.famille] = (fam[f.famille] || 0) + 1;
    return `<tr class="${a.fait ? "l-ok" : ""}"><td><b>${i + 1}</b></td><td style="white-space:nowrap"><button class="btn petit" data-up="${i}" ${i === 0 ? "disabled" : ""}>↑</button><button class="btn petit" data-down="${i}" ${i === n - 1 ? "disabled" : ""}>↓</button></td>
    <td><b>${esc(ch?.nom || "?")}</b><div class="note">${esc([ch?.adresse, ch?.commune].filter(Boolean).join(", "))}${nombre(ch?.lat) === null ? " — sans GPS" : ""}</div></td>
    <td>${esc(pt?.nom || "?")}<div class="note">${esc(pr?.nom.split(" — ")[0] || "")} — ${esc(a.motif || "")}</div></td>
    <td class="note">${Object.entries(fam).map(([f, k]) => `${k} × ${esc(FAMILLES_FLACONS[f]?.nom || f)}`).join("<br>") || "mesures de terrain"}</td>
    <td><select class="inp" data-labo="${i}" style="width:170px" ${a.fait ? "disabled" : ""}><option value="">—</option>${labos.map(o => `<option value="${o.id}" ${o.id === a.laboId ? "selected" : ""}>${esc(o.nom)}</option>`).join("")}</select></td>
    <td class="num">${km.parArret[i] !== null ? fmt(km.parArret[i], 0) + " km" : "—"}</td>
    <td>${a.fait ? `<a href="#" data-camp="${a.campagneId}">✅ Fait</a>` : '<span class="st vide">À faire</span>'}</td>
    <td style="white-space:nowrap">${a.fait ? "" : `<button class="btn petit prim" data-prel="${i}">Prélever</button> <button class="btn petit danger" data-ret="${i}" title="Retirer">✕</button>`}</td></tr>`; }).join("")}
  </tbody></table></div>
  <div class="actions" style="margin-top:10px"><select class="inp" id="t-ajout" style="max-width:420px"><option value="">＋ Ajouter un arrêt…</option>${toutesEcheances().filter(e => e.type === "analyse" && !t.arrets.some(a => a.pointId === e.pointId)).map((e, i) => `<option value="${e.chantierId}|${e.pointId}">${esc(e.chantierNom)} — ${esc(e.pointNom)} (${dateLocale(e.date)})</option>`).join("")}</select></div></div>`;

  const sauverT = () => { sauver(); vueTourneeDetail(c, id); };
  $("#retour", c).onclick = (e) => { e.preventDefault(); aller("tournee"); };
  $$("[data-up]", c).forEach(b => b.onclick = () => { const i = Number(b.dataset.up); [t.arrets[i - 1], t.arrets[i]] = [t.arrets[i], t.arrets[i - 1]]; sauverT(); });
  $$("[data-down]", c).forEach(b => b.onclick = () => { const i = Number(b.dataset.down); [t.arrets[i + 1], t.arrets[i]] = [t.arrets[i], t.arrets[i + 1]]; sauverT(); });
  $$("[data-labo]", c).forEach(s => s.onchange = () => { t.arrets[Number(s.dataset.labo)].laboId = s.value; sauver(); });
  $$("[data-ret]", c).forEach(b => b.onclick = async () => { if (!(await confirmer("Retirer cet arrêt de la tournée ?"))) return; t.arrets.splice(Number(b.dataset.ret), 1); sauverT(); });
  $$("[data-prel]", c).forEach(b => b.onclick = () => { const a = t.arrets[Number(b.dataset.prel)]; aller("saisie", { chantierId: a.chantierId, pointId: a.pointId, tourneeId: t.id, arret: Number(b.dataset.prel) }); });
  $$("[data-camp]", c).forEach(a => a.onclick = (e) => { e.preventDefault(); aller("saisie", { id: a.dataset.camp }); });
  $("#t-ajout", c).onchange = (e) => { if (!e.target.value) return; const [cid, pid] = e.target.value.split("|"); const ech = toutesEcheances().find(x => x.pointId === pid); t.arrets.push(creerArret(ech || { chantierId: cid, pointId: pid, motif: "Ajouté" })); sauverT(); };
  $("#b-opt", c).onclick = () => { const faits = t.arrets.filter(a => a.fait); t.arrets = [...faits, ...ordonnerArrets(t.arrets.filter(a => !a.fait), R().depart)]; sauverT(); toast("Arrêts réordonnés."); };
  $("#b-sup", c).onclick = async () => { if (!(await confirmer("Supprimer cette tournée ? Les analyses déjà enregistrées sont conservées."))) return; D.tournees = D.tournees.filter(x => x.id !== id); sauver(); aller("tournee"); };
  $("#b-iti", c).onclick = () => {
    const pts = t.arrets.filter(a => !a.fait).map(a => chantier(a.chantierId)).filter(ch => nombre(ch?.lat) !== null);
    const uniq = pts.filter((ch, i) => pts.findIndex(x => x.id === ch.id) === i).map(ch => `${nombre(ch.lat)},${nombre(ch.lon)}`);
    if (!uniq.length) return avertir("Aucun arrêt restant n'a de coordonnées GPS.");
    const dep = nombre(R().depart?.lat) !== null ? `${nombre(R().depart.lat)},${nombre(R().depart.lon)}` : null;
    const dest = dep || uniq[uniq.length - 1];
    const etapes = dep ? uniq : uniq.slice(0, -1);
    window.aquasol.ouvrirLien(`https://www.google.com/maps/dir/?api=1${dep ? "&origin=" + dep : ""}&destination=${dest}${etapes.length ? "&waypoints=" + encodeURIComponent(etapes.slice(0, 9).join("|")) : ""}&travelmode=driving`);
  };
  const lots = () => t.arrets.filter(a => !a.fait).map(a => ({ cp: { chantierId: a.chantierId, pointId: a.pointId, profilId: pointDe(chantier(a.chantierId), a.pointId)?.profilId, date: t.date }, flacons: a.flacons || [], a }));
  $("#b-etq", c).onclick = () => imprimerEtiquettes(lots(), `Tournée ${dateLocale(t.date)}`);
  $("#b-bords", c).onclick = async () => {
    const parLabo = {}; for (const l of lots()) (parLabo[l.a.laboId || ""] = parLabo[l.a.laboId || ""] || []).push(l);
    for (const [lid, ls] of Object.entries(parLabo)) await bordereauEnvoi(ls, organisme(lid)?.nom || "", `Tournée du ${dateLocale(t.date)}`);
  };
  $("#b-bons", c).onclick = async () => {
    const parLabo = {};
    for (const a of t.arrets.filter(x => !x.fait)) { const ch = chantier(a.chantierId), pt = pointDe(ch, a.pointId); (parLabo[a.laboId || ""] = parLabo[a.laboId || ""] || []).push({ ch, pt, prof: profil(pt?.profilId), parametresSup: pt?.parametresSup, flacons: a.flacons }); }
    if (parLabo[""] && Object.keys(parLabo).length === 1) toast("Choisis le laboratoire de chaque arrêt pour un bon par laboratoire.", 4000);
    for (const [lid, items] of Object.entries(parLabo)) await bonDeCommande(items, lid, `Tournée du ${dateLocale(t.date)}${t.nom ? " — " + t.nom : ""}`, t.date);
  };
  $("#b-feuille", c).onclick = () => feuilleTournee(t);
  $("#b-tia", c).onclick = () => conseilsTourneeIA(t);
}
async function feuilleTournee(t) {
  const km = kmTournee(t);
  const totFam = {}; for (const a of t.arrets) for (const f of a.flacons || []) totFam[f.famille] = (totFam[f.famille] || 0) + 1;
  const terrain = new Set(); for (const a of t.arrets) { const pr = profil(pointDe(chantier(a.chantierId), a.pointId)?.profilId); for (const code of pr?.exigence?.terrain || []) terrain.add(code); }
  const corps = `<p><b>${t.arrets.length} arrêt(s)</b> — environ ${fmt(km.total, 0)} km${R().depart?.nom ? " — départ : " + esc(R().depart.nom) : ""}</p>
    <table><thead><tr><th>#</th><th>Chantier / adresse</th><th>Point</th><th>À faire</th><th>Flacons</th><th>Labo</th><th>Fait</th></tr></thead><tbody>
    ${t.arrets.map((a, i) => { const ch = chantier(a.chantierId), pt = pointDe(ch, a.pointId), pr = profil(pt?.profilId); const fam = {}; for (const f of a.flacons || []) fam[f.famille] = (fam[f.famille] || 0) + 1;
      return `<tr><td>${i + 1}</td><td><b>${esc(ch?.nom)}</b><br>${esc([ch?.adresse, ch?.commune].filter(Boolean).join(", "))}${nombre(ch?.lat) !== null ? `<br><span class="n">GPS ${esc(ch.lat)}, ${esc(ch.lon)}</span>` : ""}${ch?.client ? `<br><span class="n">${esc(ch.client)}</span>` : ""}</td>
      <td>${esc(pt?.nom)}</td><td>${esc(pr?.nom.split(" — ")[0] || "")}<br><span class="n">${esc(a.motif || "")}</span>${(pr?.exigence?.terrain || []).length ? `<br><span class="n">Mesures terrain : ${esc(pr.exigence.terrain.join(", "))}</span>` : ""}</td>
      <td>${Object.entries(fam).map(([f, k]) => `${k} × ${esc(FAMILLES_FLACONS[f]?.nom || f)}`).join("<br>")}</td><td>${esc(organisme(a.laboId)?.nom || "")}</td><td style="width:14mm">${a.fait ? "✔" : "☐"}</td></tr>`; }).join("")}</tbody></table>
    <h2>Matériel à emporter</h2><ul>
      ${Object.entries(totFam).map(([f, k]) => `<li>☐ ${k} × ${esc(FAMILLES_FLACONS[f].flacon)} (${esc(FAMILLES_FLACONS[f].nom)})</li>`).join("")}
      ${[...terrain].map(code => MATERIEL_TERRAIN.find(m => m.code === code)).filter(Boolean).map(m => `<li>☐ ${esc(m.nom)} : ${esc(m.materiel)}</li>`).join("")}
      ${(D.materiel || []).filter(m => m.actif !== false).map(m => { const e = etatMateriel(m, t.date); return `<li>☐ ${esc(m.nom)} — ${e.st === "ok" ? "étalonné (" + esc(e.lib) + ")" : "<b>" + esc(e.lib) + " : étalonner avant de partir</b>"}</li>`; }).join("")}
      <li>☐ Glacière + pains de glace (4 °C), thermomètre de glacière</li><li>☐ Étiquettes QR imprimées, bordereaux d'envoi, bons de commande</li><li>☐ Gants, seau gradué, chronomètre, louche ou préleveur à perche</li><li>☐ Téléphone chargé (photos, position GPS)</li></ul>
    <h2>Rappels</h2><p class="n">Prélever en dernier les flacons de bactériologie, sans toucher l'intérieur du flacon ni du bouchon. Remplir à ras bord pour la DBO5. Noter la météo et l'état de l'ouvrage. Livrer au laboratoire dans les délais (bactériologie sous 24 h).</p>`;
  return exporterDoc(`Feuille-tournee-${t.date}`, docHtml(`Feuille de tournée — ${dateLocale(t.date)}${t.nom ? " — " + t.nom : ""}`, corps));
}
