// AquaSol — démarrage : menu, bandeau hors connexion, réglages, migration des données, exemples
"use strict";

/* ---------- Menu ---------- */
(() => {
  const ech = $('#menu button[data-vue="tableau"]'), evo = $('#menu button[data-vue="graphiques"]');
  ech?.insertAdjacentHTML("afterend", `<button data-vue="tournee"><span>🚐</span>Tournées</button>`);
  evo?.insertAdjacentHTML("afterend", `<button data-vue="pilotage"><span>📊</span>Pilotage</button>`);
  $('#menu button[data-vue="chantiers"]')?.insertAdjacentHTML("afterend", `<button data-vue="carte"><span>🗺️</span>Carte</button>`);
  document.body.insertAdjacentHTML("beforeend", `<div id="bandeau-attente" hidden>📴 Hors connexion : tes modifications sont gardées sur cet appareil et seront envoyées dès le retour du réseau.</div>`);
  window.addEventListener("aquasol-attente", (e) => { $("#bandeau-attente").hidden = !e.detail.enAttente; });
})();

/* ---------- Réglages supplémentaires ---------- */
const vueReglagesBase = VUES.reglages;
VUES.reglages = async (c, params) => {
  await vueReglagesBase(c, params);
  const r = R(); const dep = r.depart || {};
  const bloc = `<div class="carte" id="r-terrain"><h2>Terrain, coûts et documents</h2><div class="grille g3">
    <label class="champ">Ton nom (signatures, historique)<input id="r-user" value="${esc(utilisateur())}"></label>
    <label class="champ">Ville de l'entreprise (courriers)<input id="r-ville" value="${esc(r.villeEntreprise || "")}"></label>
    <label class="champ">Adresse de l'entreprise (en-têtes)<input id="r-adr" value="${esc(r.adresseEntreprise || "")}"></label>
    <label class="champ">Dépôt — nom<input id="r-dnom" value="${esc(dep.nom || "")}" placeholder="ex. Dépôt d'Aix"></label>
    <label class="champ">Dépôt — latitude<input id="r-dlat" value="${esc(dep.lat || "")}" placeholder="43,53"></label>
    <label class="champ">Dépôt — longitude<input id="r-dlon" value="${esc(dep.lon || "")}" placeholder="5,45"></label>
    <label class="champ">Volume par EH (L/jour)<input id="r-veh" type="number" value="${esc(r.volumeEH)}"></label>
    <label class="champ">DBO5 par EH (g/jour)<input id="r-geh" type="number" value="${esc(r.gDBO5EH)}"></label>
    <label class="champ">Relance du labo après (jours)<input id="r-dres" type="number" value="${esc(r.delaiResultatsJours)}"></label>
    <label class="champ">Forfait par visite de prélèvement (€ HT)<input id="r-forf" type="number" value="${esc(r.forfaitPrelevement || 0)}"></label>
    <label class="champ">Bilan annuel + cahier de vie (€ HT / an)<input id="r-pbil" type="number" value="${esc(r.prixBilan || 0)}"></label>
    <label class="champ">Budget annuel des analyses (€ HT)<input id="r-bud" type="number" value="${esc(r.budgetAnnuel || "")}"></label>
  </div><div class="actions" style="margin-top:12px"><button class="btn prim" id="r-tok">💾 Enregistrer</button><span class="note">Le nom est propre à cet appareil (chaque personne de l'équipe met le sien).</span></div></div>`;
  const grille = $(".grille.g2", c); if (grille) grille.insertAdjacentHTML("afterend", bloc); else c.insertAdjacentHTML("beforeend", bloc);
  $("#r-tok", c).onclick = () => {
    const v = (s) => $(s, c).value.trim();
    definirUtilisateur(v("#r-user") || "Utilisateur");
    Object.assign(r, { villeEntreprise: v("#r-ville"), adresseEntreprise: v("#r-adr"), depart: { nom: v("#r-dnom"), lat: v("#r-dlat"), lon: v("#r-dlon") },
      volumeEH: nombre(v("#r-veh")) || 150, gDBO5EH: nombre(v("#r-geh")) || 60, delaiResultatsJours: nombre(v("#r-dres")) || 15,
      forfaitPrelevement: nombre(v("#r-forf")) || 0, prixBilan: nombre(v("#r-pbil")) || 0, budgetAnnuel: nombre(v("#r-bud")) || "" });
    sauver(); toast("Réglages enregistrés.");
  };
};

/* ---------- Migration des données existantes ---------- */
const migrerBase = migrer;
migrer = function (d) {
  d = migrerBase(d);
  d.tournees = d.tournees || []; d.factures = d.factures || []; d.materiel = d.materiel || [];
  if (d.normesVersion !== NORMES_VERSION) {
    for (const def of PROFILS_DEFAUT) {
      const p = d.profils.find(x => x.id === def.id); if (!p) continue;
      if (p.coutIndicatif === undefined) p.coutIndicatif = def.coutIndicatif;
      def.parametres.forEach((dp, i) => {
        const ex = p.parametres.find(x => x.code === dp.code);
        if (!ex) { const avant = def.parametres[i - 1]; const pos = avant ? p.parametres.findIndex(x => x.code === avant.code) + 1 : 0; p.parametres.splice(pos > 0 ? pos : p.parametres.length, 0, clone(dp)); }
        else if (dp.formule && !ex.formule) { ex.formule = dp.formule; ex.nom = dp.nom; ex.unite = dp.unite; ex.note = dp.note; }
      });
    }
    d.normesVersion = NORMES_VERSION;
  }
  for (const ch of d.chantiers) { ch.journal = ch.journal || []; }
  return d;
};

/* ---------- Exemples enrichis ---------- */
const chargerExemplesBase = chargerExemples;
chargerExemples = async function () {
  const avant = new Set(D.chantiers.map(c => c.id));
  await chargerExemplesBase();
  const nouveaux = D.chantiers.filter(c => !avant.has(c.id)); if (!nouveaux.length) return;
  const m = (n) => ajoutMois(auj(), n);
  const coord = { Lambesc: ["43.6536", "5.2617"], Vauvenargues: ["43.5547", "5.5975"], "Aix-en-Provence": ["43.5297", "5.4474"], Venelles: ["43.5980", "5.4840"] };
  for (const ch of nouveaux) { const g = coord[ch.commune]; if (g) { ch.lat = g[0]; ch.lon = g[1]; } ch.journal = []; }
  const cps = (ch) => D.campagnes.filter(c => c.chantierId === ch.id).sort((a, b) => a.date.localeCompare(b.date));
  const valider = (cp, qui) => { cp.statut = "valide"; cp.validePar = qui; cp.valideLe = cp.date + "T17:00:00.000Z"; cp.saisiPar = qui; cp.creeLeISO = cp.date + "T16:00:00.000Z"; cp.historique = [{ quand: cp.creeLeISO, qui, action: "Création", details: [] }, { quand: cp.valideLe, qui, action: "Validée", details: [] }]; };
  const anc = nouveaux.find(c => c.typeOuvrage === "phyto_anc"), step = nouveaux.find(c => c.typeOuvrage === "phyto_collectif"), bain = nouveaux.find(c => c.typeOuvrage === "baignade");
  if (anc) {
    const [a1, a2] = cps(anc);
    if (a1) { Object.assign(a1, { cout: "180", debit: "0,6", typePrelevement: "Ponctuel", meteo: "Sec, ensoleillé", heure: "09:40" }); valider(a1, utilisateur()); }
    if (a2) Object.assign(a2, { cout: "180", debit: "0,7", typePrelevement: "Ponctuel", meteo: "Sec, couvert", pluie72h: "18", aspect: ["Légèrement trouble"], etatOuvrage: "Dépôt de boues visible sur le premier étage, roseaux secs non coupés.", heure: "10:15", statut: "saisi", saisiPar: utilisateur(), creeLeISO: a2.date + "T15:00:00.000Z" });
    anc.journal.push(
      { id: uid(), date: m(-8), type: "faucardage", texte: "Coupe et évacuation des roseaux secs des deux étages", qui: "Équipe espaces verts", fait: true },
      { id: uid(), date: m(-4), type: "alimentation", texte: "Contrôle de la chasse : fonctionnement normal", qui: "Didier", fait: true },
      { id: uid(), date: ajoutJours(auj(), -10), type: "incident", texte: "Eau trouble en sortie, flaques sur le premier étage après les pluies", qui: "Didier", fait: true },
      { id: uid(), prevuLe: ajoutJours(auj(), 5), type: "alternance", texte: "Basculer l'alimentation sur l'autre casier du premier étage et laisser reposer le casier colmaté", fait: false, source: "ia", priorite: "haute", qui: "", date: "" });
  }
  if (step) {
    const [s1, s2] = cps(step);
    const v = (e, s) => ({ entree: e, sortie: s });
    if (s1) { Object.assign(s1, { cout: "450", debit: "44", typePrelevement: "Moyen 24 h asservi au débit" }); Object.assign(s1.valeurs, { NTK: v("68", "6,2"), NO3: v("0,5", "38"), NO2: v("<0,1", "0,4") }); s1.parametres = clone(profil("collectif_rejet").parametres); calculerParametres(s1); valider(s1, utilisateur()); }
    if (s2) { Object.assign(s2, { cout: "450", debit: "46", typePrelevement: "Moyen 24 h asservi au débit" }); s2.valeurs.DBO5 = v("360", "24"); s2.valeurs.DCO = v("880", "130"); Object.assign(s2.valeurs, { NTK: v("71", "9,5"), NO3: v("0,8", "31") }); s2.parametres = clone(profil("collectif_rejet").parametres); calculerParametres(s2); valider(s2, utilisateur()); }
    const p2 = step.points[0];
    const s3 = { id: uid(), chantierId: step.id, pointId: p2.id, profilId: p2.profilId, date: m(-11), heure: "08:30", labo: "Eurofins (réseau de laboratoires)", laboId: "org_eurofins", preleveur: "Didier", rapport: "EX-" + Math.floor(Math.random() * 9000 + 1000), commentaire: "",
      valeurs: { DBO5: v("390", "31"), DCO: v("910", "172"), MES: v("320", "30"), NTK: v("74", "14"), NO3: v("0,6", "22"), PH: { sortie: "7,4" } }, parametres: clone(profil("collectif_rejet").parametres), cout: "450", debit: "51", typePrelevement: "Moyen 24 h asservi au débit", meteo: "Pluie faible", pluie72h: "12" };
    calculerParametres(s3); valider(s3, utilisateur()); D.campagnes.push(s3);
    step.journal.push({ id: uid(), date: m(-6), type: "faucardage", texte: "Faucardage des 4 lits du 1er étage", qui: "Équipe", fait: true },
      { id: uid(), date: m(-3), type: "boues", texte: "Pompage du poste de relevage", quantite: "2 m³ — station d'épuration de Pertuis", qui: "Vidangeur agréé", fait: true });
  }
  if (bain) for (const cp of cps(bain)) cp.cout = "60";
  // une tournée d'exemple avec les échéances en retard ou proches
  const ech = toutesEcheances().filter(e => e.type === "analyse" && e.etat !== "prevu" && nouveaux.some(c => c.id === e.chantierId));
  if (ech.length) { D.tournees = D.tournees || []; D.tournees.push({ id: uid(), date: auj(), nom: "Exemple — tournée de la semaine", creeLe: maintenant(), creePar: utilisateur(), arrets: ordonnerArrets(ech.map(creerArret), R().depart) }); }
  sauver(); aller("tableau");
};

/* ---------- Navigation de test (captures) ---------- */
const allerVersBase = window.__allerVers;
window.__allerVers = (v) => {
  const t = (D.tournees || [])[0];
  if (v === "tourneeDetail" && t) return aller("tournee", { id: t.id });
  if (v.startsWith("pilotage-")) return aller("pilotage", { onglet: v.slice(9) });
  if (v === "saisieStep") { const st = D.chantiers.find(c => c.typeOuvrage === "phyto_collectif"); const cp = st && campagnesChantier(st.id)[0]; if (cp) return aller("saisie", { id: cp.id }); }
  if (v === "saisieAnc") { const st = D.chantiers.find(c => c.typeOuvrage === "phyto_anc"); const cp = st && campagnesChantier(st.id)[0]; if (cp) { aller("saisie", { id: cp.id }); const d = $("#d-terrain"); if (d) d.open = true; return; } }
  if (v === "chantierAnc") { const st = D.chantiers.find(c => c.typeOuvrage === "phyto_anc"); if (st) return aller("chantier", { id: st.id }); }
  if (v === "documents") { const st = D.chantiers.find(c => c.typeOuvrage === "phyto_collectif"); aller("chantier", { id: st.id }); return menuDocuments(st); }
  return allerVersBase(v);
};

/* ---------- Démarrage ---------- */
async function demarrerAquaSol() {
  const r = await window.aquasol.charger();
  CHEMIN = r.chemin;
  if (r.erreur) avertir(r.erreur + (WEB ? "" : "\nUne sauvegarde automatique se trouve dans Réglages → Ouvrir les sauvegardes."));
  D = r.donnees ? migrer(r.donnees) : donneesVierges();
  D.tournees = D.tournees || []; D.factures = D.factures || []; D.materiel = D.materiel || [];
  if (!r.donnees && !r.erreur && !WEB) await window.aquasol.enregistrer(D);
  await ouvrirSession(false);
  $$("#menu button").forEach(b => b.onclick = () => aller(b.dataset.vue));
  $("#pied-barre").textContent = `Normes ${D.normesVersion || NORMES_VERSION} · ${utilisateur()}${utilisateursDeclares().length ? ` (${ROLES[ROLE_COURANT]?.nom || ""})` : ""}`;
  $("#pied-barre").style.cursor = "pointer"; $("#pied-barre").title = "Changer d'utilisateur"; $("#pied-barre").onclick = () => ouvrirSession(true);
  aller("tableau");
  if (r.horsConnexion) { $("#bandeau-attente").hidden = false; toast("Hors connexion : affichage du dernier brouillon enregistré sur cet appareil.", 6000); }
  else if (r.attente && r.attente.D) {
    if (await confirmer(`Des modifications faites hors connexion le ${dateHeure(r.attente.quand)} n'ont pas encore été envoyées.\n\nLes reprendre et les envoyer maintenant ? (sinon elles seront abandonnées)`, "Reprendre et envoyer")) {
      D = migrer(r.attente.D); await window.aquasol.enregistrer(D); aller("tableau"); toast("Modifications envoyées.");
    } else window.aquasol.oublierAttente && window.aquasol.oublierAttente();
  }
  const e = toutesEcheances(); const nr = e.filter(x => x.etat === "retard").length, na = e.filter(x => x.etat === "afaire").length;
  const att = resultatsAttendus().filter(x => x.jours > (R().delaiResultatsJours || 15)).length;
  const tr = tachesOuvertes().filter(t => t.j.prevuLe && t.j.prevuLe < auj()).length;
  const morceaux = [nr ? `${nr} analyse(s) en retard` : "", na ? `${na} à faire sous ${R().alerteJours} jours` : "", att ? `${att} résultat(s) de labo en retard` : "", tr ? `${tr} action(s) d'entretien en retard` : ""].filter(Boolean);
  if (morceaux.length) window.aquasol.notifier({ titre: "AquaSol", texte: morceaux.join(", ") });
}
demarrerAquaSol();
