// AquaSol 2.1 — gestion : factures, espaces clients mis à jour automatiquement, utilisateurs et rôles, synchronisation
"use strict";

/* ===================== Factures ===================== */
const MENTIONS_FACTURE = "Paiement à réception de facture, au plus tard à la date d'échéance indiquée. Pas d'escompte pour paiement anticipé. Pénalités de retard selon l'article L441-10 du Code de commerce et, pour les professionnels, indemnité forfaitaire de 40 € pour frais de recouvrement.";
const factures = () => (D.factures = D.factures || []);
const totalFacture = (f) => { const ht = (f.lignes || []).reduce((s, l) => s + (nombre(l.qte) || 0) * (nombre(l.pu) || 0), 0); const tva = ht * (nombre(f.tva) ?? 20) / 100; return { ht, tva, ttc: ht + tva }; };
function etatFacture(f) {
  if (f.statut === "payee") return { st: "ok", lib: `Payée le ${dateLocale(f.payeeLe)}` };
  if (f.statut === "annulee") return { st: "vide", lib: "Annulée" };
  if (f.statut === "brouillon") return { st: "vide", lib: "Brouillon" };
  if (f.echeance && f.echeance < auj()) return { st: "retard", lib: `En retard de ${ecartJours(f.echeance, auj())} j` };
  return { st: "prevu", lib: `Échéance ${dateLocale(f.echeance)}` };
}
function prochainNumero(date) {
  const an = (date || auj()).slice(0, 4); const pref = `FAC-${an}-`;
  const n = factures().filter(f => (f.numero || "").startsWith(pref)).map(f => Number(f.numero.slice(pref.length)) || 0);
  return pref + String((n.length ? Math.max(...n) : 0) + 1).padStart(3, "0");
}
function nouvelleFacture(ch) {
  if (!peut("factures")) return avertir("La facturation est réservée au responsable.");
  const camps = campagnesChantier(ch.id).filter(cp => !cp.factureId).sort((a, b) => a.date.localeCompare(b.date));
  const marge = nombre(R().margeAnalyses) || 0;
  modale(`<h2>💶 Nouvelle facture — ${esc(ch.nom)}</h2>
    <p class="note">Coche les analyses à facturer. Prix de vente = coût de l'analyse${marge ? ` + ${marge} % de marge` : ""} (modifiable ensuite).</p>
    ${camps.length ? `<table><tbody>${camps.map(cp => `<tr><td><input type="checkbox" data-fc="${cp.id}" ${ecartJours(cp.date, auj()) <= 120 ? "checked" : ""}></td><td>${dateLocale(cp.date)}</td><td>${esc(pointDe(ch, cp.pointId)?.nom || "")}</td><td>${esc((profil(cp.profilId)?.nom || "").split(" — ")[0])}</td><td class="num">${euros((coutCampagne(cp) ?? coutEstime(cp.profilId)) * (1 + marge / 100))}</td></tr>`).join("")}</tbody></table>` : `<p class="note">Aucune analyse non facturée : la facture partira vide, ajoute des lignes ensuite.</p>`}
    ${R().forfaitPrelevement ? `<label class="case" style="margin-top:8px"><input type="checkbox" id="fc-dep" checked> Ajouter le forfait de déplacement et prélèvement (${euros(R().forfaitPrelevement)} par visite)</label>` : ""}
    <div class="pied"><button class="btn" data-fermer>Annuler</button><button class="btn prim" id="fc-ok">Créer la facture</button></div>`,
  (m, fermer) => {
    $("#fc-ok", m).onclick = () => {
      const choix = $$("[data-fc]", m).filter(x => x.checked).map(x => D.campagnes.find(cp => cp.id === x.dataset.fc));
      const lignes = choix.map(cp => ({ designation: `Analyse ${(profil(cp.profilId)?.nom || "").split(" — ")[0]} du ${dateLocale(cp.date)} — ${pointDe(ch, cp.pointId)?.nom || ""}`, qte: 1, unite: "u", pu: Math.round((coutCampagne(cp) ?? coutEstime(cp.profilId)) * (1 + marge / 100) * 100) / 100 }));
      const dates = [...new Set(choix.map(cp => cp.date))];
      if ($("#fc-dep", m)?.checked && dates.length) lignes.push({ designation: `Déplacement, prélèvement et mesures de terrain (${dates.map(dateLocale).join(", ")})`, qte: dates.length, unite: "visite", pu: nombre(R().forfaitPrelevement) });
      const f = { id: "fac_" + uid(), numero: "", statut: "brouillon", date: auj(), chantierId: ch.id, client: ch.client || "", adresse: [ch.adresse, ch.commune].filter(Boolean).join("\n"), lignes, tva: nombre(R().tauxTVA) ?? 20, campagneIds: choix.map(cp => cp.id), creeLe: maintenant(), creePar: utilisateur(), relances: [] };
      factures().push(f); sauver(); fermer(); editerFacture(f.id);
    };
  });
}
function editerFacture(id) {
  const f = factures().find(x => x.id === id); if (!f) return;
  const fige = f.statut !== "brouillon"; const dis = fige ? "disabled" : "";
  const dessinerLignes = () => `<table><thead><tr><th>Désignation</th><th class="num">Qté</th><th>Unité</th><th class="num">PU HT</th><th class="num">Total HT</th><th></th></tr></thead><tbody>
    ${f.lignes.map((l, i) => `<tr><td><input class="inp" data-l="${i}" data-k="designation" value="${esc(l.designation)}" style="width:100%;text-align:left" ${dis}></td><td><input class="inp" data-l="${i}" data-k="qte" value="${esc(l.qte)}" style="width:60px" ${dis}></td><td><input class="inp" data-l="${i}" data-k="unite" value="${esc(l.unite || "")}" style="width:70px;text-align:left" ${dis}></td><td><input class="inp" data-l="${i}" data-k="pu" value="${esc(l.pu)}" style="width:90px" ${dis}></td><td class="num">${euros((nombre(l.qte) || 0) * (nombre(l.pu) || 0))}</td><td>${fige ? "" : `<button class="btn petit danger" data-del="${i}">✕</button>`}</td></tr>`).join("")}</tbody></table>`;
  const t = totalFacture(f); const e = etatFacture(f);
  modale(`<h2>Facture ${esc(f.numero || "(brouillon)")} ${pastille(e.st, e.lib)}</h2>
    <div class="grille g3"><label class="champ">Client<input id="fa-cli" value="${esc(f.client)}" ${dis}></label><label class="champ">Date<input type="date" id="fa-date" value="${esc(f.date)}" ${dis}></label><label class="champ">TVA (%)<input id="fa-tva" value="${esc(f.tva)}" ${dis}></label></div>
    <label class="champ">Adresse de facturation<textarea id="fa-adr" rows="2" ${dis}>${esc(f.adresse || "")}</textarea></label>
    <div id="fa-lignes" style="margin-top:8px">${dessinerLignes()}</div>${fige ? "" : `<button class="btn petit" id="fa-aj">＋ Ligne</button>`}
    <p style="text-align:right;margin-top:8px">Total HT <b>${euros(t.ht)}</b> · TVA ${euros(t.tva)} · <b>TTC ${euros(t.ttc)}</b></p>
    ${(f.relances || []).length ? `<p class="note">Relances : ${f.relances.map(dateLocale).join(", ")}</p>` : ""}
    <div class="pied">${f.statut === "brouillon" ? '<button class="btn danger" id="fa-sup">Supprimer</button>' : ""}${f.statut === "emise" ? '<button class="btn" id="fa-ann">Annuler la facture</button><button class="btn" id="fa-rel">Relance</button><button class="btn prim" id="fa-pay">Marquer payée</button>' : ""}
      <span style="flex:1"></span><button class="btn" id="fa-pdf">📄 PDF</button>${f.statut === "brouillon" ? '<button class="btn" id="fa-sv">Enregistrer</button><button class="btn prim" id="fa-em">Émettre (numéroter)</button>' : '<button class="btn" data-fermer>Fermer</button>'}</div>`,
  (m, fermer) => {
    const lire = () => { if (fige) return; f.client = $("#fa-cli", m).value.trim(); f.date = $("#fa-date", m).value || auj(); f.tva = nombre($("#fa-tva", m).value) ?? 20; f.adresse = $("#fa-adr", m).value;
      $$("[data-l]", m).forEach(inp => { const l = f.lignes[Number(inp.dataset.l)]; l[inp.dataset.k] = inp.dataset.k === "qte" || inp.dataset.k === "pu" ? (nombre(inp.value) ?? 0) : inp.value; }); };
    const rouvrir = () => { lire(); sauver(); editerFacture(f.id); };
    $("#fa-aj", m) && ($("#fa-aj", m).onclick = () => { lire(); f.lignes.push({ designation: "", qte: 1, unite: "u", pu: 0 }); rouvrir(); });
    $$("[data-del]", m).forEach(b => b.onclick = () => { lire(); f.lignes.splice(Number(b.dataset.del), 1); rouvrir(); });
    $$("[data-l]", m).forEach(inp => inp.onchange = rouvrir);
    $("#fa-sv", m) && ($("#fa-sv", m).onclick = () => { lire(); sauver(); fermer(); toast("Brouillon enregistré."); if (vueCourante === "pilotage") aller("pilotage", { onglet: "factures" }); });
    $("#fa-em", m) && ($("#fa-em", m).onclick = async () => {
      lire(); if (!f.lignes.length || !totalFacture(f).ht) return toast("La facture est vide.");
      if (!(await confirmer(`Émettre la facture ? Elle recevra le numéro ${prochainNumero(f.date)} et ne pourra plus être modifiée (seulement annulée).`, "Émettre"))) return editerFacture(f.id);
      f.numero = prochainNumero(f.date); f.statut = "emise"; f.emiseLe = maintenant(); f.echeance = ajoutJours(f.date, nombre(R().delaiPaiement) || 30);
      for (const cid of f.campagneIds || []) { const cp = D.campagnes.find(x => x.id === cid); if (cp) cp.factureId = f.id; }
      sauver(); editerFacture(f.id); toast(`Facture ${f.numero} émise.`);
    });
    $("#fa-pay", m) && ($("#fa-pay", m).onclick = async () => { const d = await demanderDate("Date du paiement", auj()); if (!d) return editerFacture(f.id); f.statut = "payee"; f.payeeLe = d; sauver(); editerFacture(f.id); });
    $("#fa-ann", m) && ($("#fa-ann", m).onclick = async () => { if (!(await confirmer("Annuler cette facture ? Son numéro est conservé (il faudra éventuellement établir un avoir avec la comptabilité).", "Annuler la facture"))) return editerFacture(f.id);
      f.statut = "annulee"; for (const cp of D.campagnes.filter(x => x.factureId === f.id)) delete cp.factureId; sauver(); editerFacture(f.id); });
    $("#fa-sup", m) && ($("#fa-sup", m).onclick = async () => { if (!(await confirmer("Supprimer ce brouillon ?"))) return editerFacture(f.id); D.factures = factures().filter(x => x.id !== f.id); sauver(); if (vueCourante === "pilotage") aller("pilotage", { onglet: "factures" }); });
    $("#fa-pdf", m).onclick = () => { lire(); sauver(); facturePdf(f); };
    $("#fa-rel", m) && ($("#fa-rel", m).onclick = () => { (f.relances = f.relances || []).push(auj()); sauver(); relancePdf(f); editerFacture(f.id); });
  });
}
function enteteFacture() {
  const r = R();
  return `<div style="display:flex;justify-content:space-between;gap:20px;margin-bottom:20px"><div><b style="font-size:14px">${esc(r.entreprise)}</b>${r.adresseEntreprise ? "<br>" + esc(r.adresseEntreprise) : ""}${r.siret ? "<br>SIRET : " + esc(r.siret) : ""}${r.tvaIntra ? "<br>TVA intracommunautaire : " + esc(r.tvaIntra) : ""}</div>`;
}
async function facturePdf(f) {
  const ch = chantier(f.chantierId); const t = totalFacture(f);
  const corps = `${enteteFacture()}<div style="width:45%;border:1px solid #d6ddd5;padding:8px 10px"><b>${esc(f.client || "")}</b><br>${esc(f.adresse || "").replace(/\n/g, "<br>")}</div></div>
    <h1 style="font-size:20px">${f.statut === "brouillon" ? "Proforma (brouillon)" : "Facture n° " + esc(f.numero)}${f.statut === "annulee" ? " — ANNULÉE" : ""}</h1>
    <p>Date : ${dateLocale(f.date)}${f.echeance ? " — échéance : " + dateLocale(f.echeance) : ""}${ch ? `<br>Objet : suivi analytique — ${esc(ch.nom)}${ch.commune ? " (" + esc(ch.commune) + ")" : ""}` : ""}</p>
    <table><thead><tr><th>Désignation</th><th class="num">Qté</th><th>Unité</th><th class="num">PU HT</th><th class="num">Total HT</th></tr></thead><tbody>
    ${f.lignes.map(l => `<tr><td>${esc(l.designation)}</td><td class="num">${fmt(nombre(l.qte), 2)}</td><td>${esc(l.unite || "")}</td><td class="num">${euros(nombre(l.pu))}</td><td class="num">${euros((nombre(l.qte) || 0) * (nombre(l.pu) || 0))}</td></tr>`).join("")}</tbody></table>
    <table style="width:45%;margin-left:55%"><tbody><tr><th>Total HT</th><td class="num">${euros(t.ht)}</td></tr><tr><th>TVA ${fmt(nombre(f.tva), 1)} %</th><td class="num">${euros(t.tva)}</td></tr><tr><th>Total TTC</th><td class="num"><b>${euros(t.ttc)}</b></td></tr></tbody></table>
    ${R().iban ? `<p>Règlement par virement — IBAN : ${esc(R().iban)}</p>` : ""}<p class="n" style="margin-top:14px">${esc(R().mentionsFacture || MENTIONS_FACTURE)}</p>`;
  return exporterDoc(`${f.numero || "Proforma"}-${f.client || ""}`, docHtml("Facture", corps, { sansEntete: true, pied: false, css: "@page{margin:16mm}" }));
}
async function relancePdf(f) {
  const t = totalFacture(f); const n = (f.relances || []).length;
  const corps = `${enteteFacture()}<div style="width:45%;padding-top:20px">${esc(f.client || "")}<br>${esc(f.adresse || "").replace(/\n/g, "<br>")}</div></div>
    <p style="text-align:right">Le ${dateLocale(auj())}</p><p><b>Objet : ${n > 1 ? `${n}e relance` : "relance"} — facture n° ${esc(f.numero)} du ${dateLocale(f.date)}</b></p>
    <div style="white-space:pre-wrap;line-height:1.6;margin-top:14px">Madame, Monsieur,\n\nSauf erreur de notre part, la facture n° ${esc(f.numero)} d'un montant de ${euros(t.ttc)} TTC, arrivée à échéance le ${dateLocale(f.echeance)}, reste impayée à ce jour.\n\nNous vous remercions de bien vouloir procéder à son règlement dans les meilleurs délais${R().iban ? " par virement (IBAN : " + esc(R().iban) + ")" : ""}. Si votre paiement a été effectué entre-temps, merci de ne pas tenir compte de ce courrier.\n\nVeuillez agréer, Madame, Monsieur, l'expression de nos salutations distinguées.</div>
    <p style="margin-top:28px;margin-left:55%">${esc(utilisateur())}<br>${esc(R().entreprise)}</p>`;
  return exporterDoc(`Relance-${f.numero}`, docHtml("Relance", corps, { sansEntete: true, pied: false, css: "body{font-size:12px} @page{margin:20mm}" }));
}
async function exportComptable() {
  const l = [["Numéro", "Date", "Échéance", "Client", "Chantier", "Total HT", "TVA", "Total TTC", "Statut", "Payée le"], ...factures().filter(f => f.numero).map(f => { const t = totalFacture(f); return [f.numero, dateLocale(f.date), dateLocale(f.echeance), f.client, chantier(f.chantierId)?.nom || "", t.ht.toFixed(2).replace(".", ","), t.tva.toFixed(2).replace(".", ","), t.ttc.toFixed(2).replace(".", ","), etatFacture(f).lib, f.payeeLe ? dateLocale(f.payeeLe) : ""]; })];
  const fi = await window.aquasol.sauverFichier({ nom: `Factures-AquaSol-${auj()}.csv`, contenu: l.map(r => r.map(v => /[;"\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : v).join(";")).join("\r\n"), bom: true, filtres: [{ name: "Excel (CSV)", extensions: ["csv"] }] });
  if (fi) toast("Export comptable enregistré (à reprendre dans Everwin ou par la comptabilité).", 5000);
}
const vuePilotageFacBase = VUES.pilotage;
VUES.pilotage = (c, params) => {
  const fac = params.onglet === "factures";
  vuePilotageFacBase(c, fac ? { ...params, onglet: "ensemble" } : params);
  $(".onglets", c)?.insertAdjacentHTML("beforeend", `<button data-of="1" class="${fac ? "actif" : ""}">Factures</button>`);
  $("[data-of]", c).onclick = () => aller("pilotage", { onglet: "factures" });
  if (!fac) return;
  $$(".onglets button:not([data-of])", c).forEach(b => b.classList.remove("actif"));
  const l = factures().slice().sort((a, b) => (b.numero || "~").localeCompare(a.numero || "~") || b.date.localeCompare(a.date));
  const tot = (filtre) => l.filter(filtre).reduce((s, f) => s + totalFacture(f).ttc, 0);
  $("#z-pil", c).innerHTML = `<div class="grille g4" style="margin-bottom:16px">
    <div class="kpi"><b>${euros(tot(f => f.statut !== "brouillon" && f.statut !== "annulee" && f.date.startsWith(auj().slice(0, 4))))}</b><span>Facturé TTC en ${auj().slice(0, 4)}</span></div>
    <div class="kpi vert"><b>${euros(tot(f => f.statut === "payee" && (f.payeeLe || "").startsWith(auj().slice(0, 4))))}</b><span>Encaissé en ${auj().slice(0, 4)}</span></div>
    <div class="kpi orange"><b>${euros(tot(f => f.statut === "emise"))}</b><span>En attente de paiement</span></div>
    <div class="kpi rouge"><b>${euros(tot(f => etatFacture(f).st === "retard"))}</b><span>En retard</span></div></div>
    <div class="carte"><div class="entete" style="margin-bottom:6px"><h2>Factures</h2><div class="actions"><button class="btn petit" id="fa-exp">📊 Export comptable (CSV)</button><select class="inp" id="fa-new" style="width:240px"><option value="">＋ Nouvelle facture pour…</option>${D.chantiers.filter(x => !x.archive).map(ch => `<option value="${ch.id}">${esc(ch.nom)}</option>`).join("")}</select></div></div>
    ${l.length ? `<table><thead><tr><th>N°</th><th>Date</th><th>Client</th><th>Chantier</th><th class="num">TTC</th><th>État</th></tr></thead><tbody>${l.map(f => { const e = etatFacture(f); return `<tr class="clic" data-fac="${f.id}"><td><b>${esc(f.numero || "brouillon")}</b></td><td>${dateLocale(f.date)}</td><td>${esc(f.client)}</td><td>${esc(chantier(f.chantierId)?.nom || "")}</td><td class="num">${euros(totalFacture(f).ttc)}</td><td>${pastille(e.st, e.lib)}</td></tr>`; }).join("")}</tbody></table>` : `<div class="vide-msg">Aucune facture. Crée-en une depuis un chantier (Documents → Facturer) ou avec la liste ci-dessus.</div>`}
    <p class="note">Numérotation continue par année (FAC-année-numéro), attribuée à l'émission. Mentions, SIRET, TVA et IBAN : Réglages → Facturation. Fais valider le modèle de facture par ta comptabilité ; si la facturation passe par Everwin, utilise l'export comptable.</p></div>`;
  $$("[data-fac]", c).forEach(r => r.onclick = () => editerFacture(r.dataset.fac));
  $("#fa-exp", c).onclick = exportComptable;
  $("#fa-new", c).onchange = (e) => { if (e.target.value) nouvelleFacture(chantier(e.target.value)); };
};

/* ===================== Menu Documents (avec facturation et fiche) ===================== */
menuDocuments = function (ch) {
  const docs = [["rapport", "📄", "Rapport d'analyses", "Les 4 dernières campagnes de chaque point, avec seuils et couleurs."], ["bilan", "📊", "Bilan annuel de fonctionnement", "Statistiques de l'année, graphiques, entretien, conclusion (IA possible)."],
    ["cahier", "📘", "Cahier de vie", "Sections 1 à 3 du modèle officiel, préremplies."], ["courrier", "✉️", "Courrier au client", "Compte rendu, dépassement, rappel, avis de passage, envoi du bilan."],
    ["client", "🔗", "Espace client (page web)", "Page en lecture seule à envoyer (ou mise à jour automatiquement, voir Réglages)."], ["contrat", "💶", "Contrat de suivi / devis global", "Chiffrage du suivi sur plusieurs années, export pour le devis global."],
    ["facture", "🧾", "Facturer", "Facture des analyses et des visites, numérotée, avec PDF et relances."], ["excel", "📗", "Export Excel des résultats", "Toutes les valeurs, une ligne par paramètre."]].filter(d => d[0] !== "facture" || peut("factures"));
  modale(`<h2>Documents — ${esc(ch.nom)}</h2><div class="grille g2">${docs.map(([id, ic, t, d]) => `<button class="btn doc-choix" data-doc="${id}"><span style="font-size:20px">${ic}</span><span><b>${t}</b><br><span class="note">${d}</span></span></button>`).join("")}</div>
    <div class="pied"><button class="btn" data-fermer>Fermer</button></div>`,
  (m, fermer) => $$("[data-doc]", m).forEach(b => b.onclick = () => {
    fermer();
    ({ rapport: () => rapportPdf(ch), bilan: () => ouvrirBilanAnnuel(ch), cahier: () => ouvrirCahierDeVie(ch), courrier: () => ouvrirCourrier(ch), client: () => espaceClient(ch), contrat: () => ouvrirContratSuivi(ch), facture: () => nouvelleFacture(ch), excel: () => exporterCsv(ch) })[b.dataset.doc]();
  }));
};

/* ===================== Espaces clients mis à jour automatiquement ===================== */
let minuterieEspaces = null;
async function majEspacesClients(manuel) {
  if (WEB) { if (manuel) avertir("La mise à jour automatique des espaces clients se fait depuis la version installée (elle écrit les pages dans un dossier partagé)."); return; }
  const dos = R().dossierEspacesClients; if (!dos) { if (manuel) avertir("Choisis d'abord le dossier des espaces clients."); return; }
  const chs = D.chantiers.filter(ch => ch.espaceClient && !ch.archive); let n = 0, err = null;
  for (const ch of chs) { const r = await window.aquasol.ecrireDansDossier({ dossier: dos, nom: `${nomFichier(ch.nom)} - suivi client.html`, contenu: htmlEspaceClient(ch) }); if (r?.ok) n++; else err = r?.erreur; }
  R().espacesMajLe = maintenant();
  if (manuel) toast(err ? "Erreur : " + err : `${n} espace(s) client mis à jour.`, 4500);
}
const sauverBaseGestion = sauver;
sauver = function () {
  sauverBaseGestion();
  if (!WEB && R()?.espacesAuto && R()?.dossierEspacesClients) { clearTimeout(minuterieEspaces); minuterieEspaces = setTimeout(() => majEspacesClients(false), 10000); }
};

/* ===================== Utilisateurs, rôles et session ===================== */
function ouvrirSession(changement) {
  const us = utilisateursDeclares();
  if (!us.length) { ROLE_COURANT = "admin"; return Promise.resolve(); }
  let memo = ""; try { memo = localStorage.getItem("aquasol-utilisateur") || ""; } catch {}
  return new Promise((ok) => {
    modale(`<h2>Qui utilise AquaSol ?</h2>
      <label class="champ">Utilisateur<select id="se-u">${us.map(u => `<option ${u.nom === memo ? "selected" : ""}>${esc(u.nom)}</option>`).join("")}</select></label>
      <label class="champ" id="se-zp" style="margin-top:8px">Code (PIN)<input id="se-pin" type="password" inputmode="numeric" autocomplete="off"></label>
      <p class="note" id="se-role"></p>
      <div class="pied">${changement ? '<button class="btn" data-fermer>Annuler</button>' : ""}<button class="btn prim" id="se-ok">Continuer</button></div>`,
    (m, fermer) => {
      const maj = () => { const u = us.find(x => x.nom === $("#se-u", m).value); $("#se-zp", m).style.display = u?.pinHash ? "" : "none"; $("#se-role", m).textContent = `Rôle : ${ROLES[u?.role]?.nom || "Préleveur"}.`; };
      $("#se-u", m).onchange = maj; maj();
      const valider = async () => {
        const u = us.find(x => x.nom === $("#se-u", m).value);
        if (u.pinHash && (await hacher($("#se-pin", m).value)) !== u.pinHash) { toast("Code incorrect."); $("#se-pin", m).value = ""; return; }
        ROLE_COURANT = u.role || "preleveur"; definirUtilisateur(u.nom);
        $("#pied-barre").textContent = `Normes ${D.normesVersion || NORMES_VERSION} · ${utilisateur()} (${ROLES[ROLE_COURANT].nom})`;
        fermer(); ok(); if (changement) aller(vueCourante, paramsVue);
      };
      $("#se-ok", m).onclick = valider; $("#se-pin", m).onkeydown = (e) => { if (e.key === "Enter") valider(); };
    });
  });
}
function carteUtilisateurs() {
  const us = D.reglages.utilisateurs || [];
  return `<div class="carte" id="r-users"><h2>Utilisateurs et rôles</h2>
    <p class="note">Sans utilisateur déclaré, tout le monde a tous les droits. Préleveur : saisit les prélèvements et les résultats. Valideur : vérifie et valide les analyses, édite les documents. Responsable : tout, dont normes, suppressions, réglages et factures. Le code PIN évite qu'un autre prenne ton rôle sur un appareil partagé (ce n'est pas une protection forte des données).</p>
    <table><tbody>${us.map((u, i) => `<tr><td><input class="inp" data-un="${i}" value="${esc(u.nom)}" style="width:180px;text-align:left"></td><td><select class="inp" data-ur="${i}" style="width:150px">${Object.entries(ROLES).map(([k, r]) => `<option value="${k}" ${k === u.role ? "selected" : ""}>${r.nom}</option>`).join("")}</select></td>
      <td><input class="inp" data-up="${i}" type="password" placeholder="${u.pinHash ? "PIN défini (changer)" : "PIN (facultatif)"}" style="width:150px;text-align:left"></td><td><button class="btn petit danger" data-ud="${i}">✕</button></td></tr>`).join("")}</tbody></table>
    <div class="actions" style="margin-top:8px"><button class="btn petit" id="u-aj">＋ Utilisateur</button><button class="btn petit prim" id="u-ok">💾 Enregistrer les utilisateurs</button><button class="btn petit" id="u-chg">Changer d'utilisateur</button></div></div>`;
}
const vueReglagesGestBase = VUES.reglages;
VUES.reglages = async (c, params) => {
  if (!peut("reglages")) {
    c.innerHTML = `<div class="entete"><div><h1>Réglages</h1><p class="sous">Connecté : ${esc(utilisateur())} (${esc(ROLES[ROLE_COURANT]?.nom || "")})</p></div></div>
      <div class="carte"><p>Les réglages sont réservés au responsable.</p><button class="btn prim" id="u-chg">Changer d'utilisateur</button></div>`;
    $("#u-chg", c).onclick = () => ouvrirSession(true); return;
  }
  await vueReglagesGestBase(c, params);
  const r = R();
  const bloc = `<div class="carte"><h2>Facturation</h2><div class="grille g3">
      <label class="champ">SIRET<input id="rf-siret" value="${esc(r.siret || "")}"></label><label class="champ">N° de TVA intracommunautaire<input id="rf-tva" value="${esc(r.tvaIntra || "")}"></label><label class="champ">IBAN (sur les factures)<input id="rf-iban" value="${esc(r.iban || "")}"></label>
      <label class="champ">Taux de TVA (%)<input id="rf-taux" value="${esc(r.tauxTVA ?? 20)}"></label><label class="champ">Délai de paiement (jours)<input id="rf-del" value="${esc(r.delaiPaiement || 30)}"></label><label class="champ">Marge sur les analyses (%)<input id="rf-marge" value="${esc(r.margeAnalyses || 0)}"></label></div>
      <label class="champ" style="margin-top:8px">Mentions en bas de facture<textarea id="rf-ment" rows="3">${esc(r.mentionsFacture || MENTIONS_FACTURE)}</textarea></label>
      <div class="actions" style="margin-top:8px"><button class="btn prim" id="rf-ok">💾 Enregistrer</button><span class="note">À faire valider par la comptabilité.</span></div></div>
    <div class="carte"><h2>Espaces clients mis à jour automatiquement</h2>
      <p class="note">AquaSol écrit la page de suivi de chaque chantier coché « Espace client » dans un dossier partagé (OneDrive, Google Drive, iCloud). Partage une fois le lien de chaque fichier au client : la page se met à jour à chaque modification, le lien ne change pas.${WEB ? " <b>Disponible dans la version installée.</b>" : ""}</p>
      <p>Dossier : <b>${esc(r.dossierEspacesClients || "non choisi")}</b>${r.espacesMajLe ? ` — dernière mise à jour ${dateHeure(r.espacesMajLe)}` : ""} — ${D.chantiers.filter(ch => ch.espaceClient).length} chantier(s) concerné(s)</p>
      <div class="actions"><button class="btn" id="re-dos" ${WEB ? "disabled" : ""}>📁 Choisir le dossier</button><label class="case"><input type="checkbox" id="re-auto" ${r.espacesAuto ? "checked" : ""} ${WEB ? "disabled" : ""}> Mise à jour automatique</label><button class="btn" id="re-maj" ${WEB ? "disabled" : ""}>Mettre à jour maintenant</button><button class="btn" id="re-ouv" ${WEB || !r.dossierEspacesClients ? "disabled" : ""}>Ouvrir le dossier</button></div></div>
    ${carteUtilisateurs()}`;
  ($("#r-terrain", c) || $(".grille.g2", c))?.insertAdjacentHTML("afterend", bloc);
  $("#rf-ok", c).onclick = () => { Object.assign(r, { siret: $("#rf-siret", c).value.trim(), tvaIntra: $("#rf-tva", c).value.trim(), iban: $("#rf-iban", c).value.trim(), tauxTVA: nombre($("#rf-taux", c).value) ?? 20, delaiPaiement: nombre($("#rf-del", c).value) || 30, margeAnalyses: nombre($("#rf-marge", c).value) || 0, mentionsFacture: $("#rf-ment", c).value.trim() }); sauver(); toast("Réglages de facturation enregistrés."); };
  $("#re-dos", c).onclick = async () => { const d = await window.aquasol.choisirDossierSimple({ titre: "Dossier partagé des espaces clients" }); if (d) { r.dossierEspacesClients = d; sauver(); aller("reglages"); } };
  $("#re-auto", c).onchange = (e) => { r.espacesAuto = e.target.checked; sauver(); };
  $("#re-maj", c).onclick = () => majEspacesClients(true);
  $("#re-ouv", c).onclick = () => window.aquasol.ouvrirDossier(r.dossierEspacesClients);
  const lireUsers = async () => {
    const us = clone(D.reglages.utilisateurs || []);
    for (const inp of $$("[data-un]", c)) us[inp.dataset.un].nom = inp.value.trim();
    for (const s of $$("[data-ur]", c)) us[s.dataset.ur].role = s.value;
    for (const p of $$("[data-up]", c)) if (p.value) us[p.dataset.up].pinHash = await hacher(p.value);
    return us;
  };
  $("#u-aj", c).onclick = async () => { const us = await lireUsers(); us.push({ nom: "", role: us.length ? "preleveur" : "admin" }); D.reglages.utilisateurs = us; aller("reglages"); };
  $$("[data-ud]", c).forEach(b => b.onclick = async () => { const us = await lireUsers(); us.splice(Number(b.dataset.ud), 1); D.reglages.utilisateurs = us; sauver(); aller("reglages"); });
  $("#u-ok", c).onclick = async () => {
    const us = (await lireUsers()).filter(u => u.nom);
    if (us.length && !us.some(u => u.role === "admin")) return avertir("Il faut au moins un « Responsable », sinon plus personne ne pourra modifier les réglages.");
    D.reglages.utilisateurs = us; sauver();
    if (us.length && !us.some(u => u.nom === utilisateur())) await ouvrirSession(true); else { const moi = us.find(u => u.nom === utilisateur()); ROLE_COURANT = moi?.role || "admin"; }
    toast("Utilisateurs enregistrés."); aller("reglages");
  };
  $("#u-chg", c).onclick = () => ouvrirSession(true);
};

/* ---------- Droits appliqués aux écrans existants ---------- */
const vueNormesDroitsBase = VUES.normes;
VUES.normes = (c, params) => {
  vueNormesDroitsBase(c, params);
  if (peut("normes")) return;
  $("#b-reset", c)?.remove(); $("#b-nvp", c)?.remove();
  $$("[data-p], [data-t]", c).forEach(x => x.onclick = () => toast("Les normes ne sont modifiables que par le responsable."));
  $(".entete", c)?.insertAdjacentHTML("afterend", `<div class="encart">Consultation seule : les normes sont modifiables par le responsable.</div>`);
};
for (const [nom, sel] of [["editerChantier", "#f-suppr"], ["editerPoint", "#p-suppr"], ["editerOrganisme", "#o-suppr"]]) {
  const base = window[nom];
  window[nom] = function (...a) { const r = base.apply(this, a); if (!peut("supprimer")) $(sel)?.remove(); return r; };
}

/* ---------- Page d'accueil : factures en retard ---------- */
const vueTableauFacBase = VUES.tableau;
VUES.tableau = (c, params) => {
  vueTableauFacBase(c, params);
  const l = factures().filter(f => etatFacture(f).st === "retard"); if (!l.length || !peut("factures")) return;
  $("#resume-ia", c)?.insertAdjacentHTML("afterend", `<div class="carte"><h2>Factures en retard de paiement</h2><table><tbody>${l.map(f => `<tr class="clic" data-fac="${f.id}"><td><b>${esc(f.numero)}</b></td><td>${esc(f.client)}</td><td class="num">${euros(totalFacture(f).ttc)}</td><td>${pastille("retard", etatFacture(f).lib)}</td></tr>`).join("")}</tbody></table></div>`);
  $$("[data-fac]", c).forEach(r => r.onclick = () => editerFacture(r.dataset.fac));
};

/* ---------- Synchronisation : modifications faites sur un autre ordinateur ---------- */
if (window.aquasol.surChangementAilleurs) window.aquasol.surChangementAilleurs(async () => {
  if (!(await confirmer("Les données ont été modifiées sur un autre ordinateur (dossier partagé). Recharger pour voir la dernière version ?\n\nSi tu as une saisie en cours, enregistre-la d'abord puis recharge depuis Réglages.", "Recharger"))) return;
  const r = await window.aquasol.charger(); if (r.donnees) { D = migrer(r.donnees); aller(vueCourante, paramsVue); toast("Données rechargées."); }
});
