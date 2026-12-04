// AquaSol 2.1 — exemples des nouvelles fonctions (carte, télésurveillance, matériel, factures) et navigation de test
"use strict";

const chargerExemplesV2Base = chargerExemples;
chargerExemples = async function () {
  const avant = new Set(D.chantiers.map(c => c.id));
  await chargerExemplesV2Base();
  const nouveaux = D.chantiers.filter(c => !avant.has(c.id)); if (!nouveaux.length) return;
  const anc = nouveaux.find(c => c.typeOuvrage === "phyto_anc"), step = nouveaux.find(c => c.typeOuvrage === "phyto_collectif");
  if (anc) Object.assign(anc, { filiere: "Aquatiris", anneeRealisation: anc.miseEnService?.slice(0, 4), contactNom: "M. Exemple", contactTel: "06 00 00 00 00", contactEmail: "client.exemple@example.com", adresse: "Chemin des Roseaux" });
  if (step) Object.assign(step, { filiere: "Filtre planté vertical + horizontal", anneeRealisation: step.miseEnService?.slice(0, 4), contactNom: "Service technique (exemple)", contactEmail: "mairie.exemple@example.com" });
  // Installations de phyto-épuration réalisées, sans suivi analytique, pour la carte
  const realisees = [["Pertuis", 43.694, 5.502, "Aquatiris", 2019, 5], ["Apt", 43.876, 5.396, "InphytO", 2021, 6], ["Cavaillon", 43.837, 5.038, "Aquatiris", 2017, 4], ["Manosque", 43.833, 5.783, "InphytO", 2023, 8],
    ["Gordes", 43.911, 5.2, "Aquatiris", 2020, 5], ["Rognes", 43.663, 5.347, "Aquatiris", 2024, 6], ["Peyrolles-en-Provence", 43.646, 5.585, "InphytO", 2018, 10], ["Lourmarin", 43.764, 5.362, "Aquatiris", 2022, 5]];
  for (const [commune, lat, lon, filiere, an, eh] of realisees)
    D.chantiers.push({ id: uid(), exemple: true, nom: `Exemple — Phyto ${commune}`, client: "Particulier (exemple)", commune, adresse: "", lat: String(lat), lon: String(lon), typeOuvrage: "phyto_anc", eh: String(eh), filiere, anneeRealisation: String(an),
      miseEnService: `${an}-06-15`, iaActive: true, notes: "Installation réalisée (exemple, sans suivi analytique).", points: [], journal: [], creeLe: auj() });
  // Matériel de mesure
  D.materiel = D.materiel || [];
  D.materiel.push({ id: "mat_" + uid(), exemple: true, nom: "pH-mètre de terrain (exemple)", type: "ph", marque: "—", serie: "PH-001", frequenceJours: "", actif: true, historique: [{ date: ajoutJours(auj(), -12), type: "etalonnage", conforme: true, qui: utilisateur(), details: "Tampons pH 4,01 et 7,00 — pente 98 %" }] },
    { id: "mat_" + uid(), exemple: true, nom: "Oxymètre optique (exemple)", type: "oxy", marque: "—", serie: "OX-014", frequenceJours: "", actif: true, historique: [{ date: ajoutJours(auj(), -9), type: "etalonnage", conforme: true, qui: utilisateur(), details: "Air saturé en eau" }] });
  // Télésurveillance de la station (365 jours simulés)
  if (step) {
    const jours = []; for (let i = 365; i >= 1; i--) { const d = ajoutJours(auj(), -i); const m = Number(d.slice(5, 7)); const base = 42 + (m >= 6 && m <= 8 ? 9 : 0); const pluie = (i % 23 === 0 || i % 37 === 0) ? 28 : 0;
      jours.push({ d, v: Math.round((base + pluie + Math.sin(i / 3) * 3) * 10) / 10, al: pluie && i % 37 === 0 ? 1 : 0 }); }
    step.telesurveillance = { source: "export-sofrel-exemple.csv", importeLe: maintenant(), nature: "volume", jours };
  }
  // Une facture émise, en retard de paiement
  if (anc) {
    const cp = D.campagnes.filter(c => c.chantierId === anc.id).sort((a, b) => a.date.localeCompare(b.date))[0];
    if (cp) { const f = { id: "fac_" + uid(), exemple: true, numero: prochainNumero(cp.date), statut: "emise", date: cp.date, echeance: ajoutJours(cp.date, 30), chantierId: anc.id, client: anc.client, adresse: [anc.adresse, anc.commune].join("\n"), tva: 20,
      lignes: [{ designation: `Analyse eaux usées traitées du ${dateLocale(cp.date)} — ${pointDe(anc, cp.pointId)?.nom || ""}`, qte: 1, unite: "u", pu: 180 }, { designation: "Déplacement, prélèvement et mesures de terrain", qte: 1, unite: "visite", pu: 90 }], campagneIds: [cp.id], creeLe: maintenant(), creePar: utilisateur(), relances: [] };
      cp.factureId = f.id; D.factures = D.factures || []; D.factures.push(f); }
  }
  sauver(); aller("tableau");
};

const allerVersV2Base = window.__allerVers;
window.__allerVers = (v) => {
  if (v === "carte") return aller("carte", { groupe: "", fond: "contours" });
  if (v === "carteType") return aller("carte", { groupe: "phyto", fond: "contours", mode: "filiere" });
  if (v === "materiel") return aller("organismes", { onglet: "materiel" });
  if (v === "factures") return aller("pilotage", { onglet: "factures" });
  if (v === "baignade") { const ch = D.chantiers.find(c => c.typeOuvrage === "baignade"); return aller("graphiques", { chantierId: ch.id, pointId: ch.points[0].id, code: "ECOLI" }); }
  if (v === "stepStats") { const ch = D.chantiers.find(c => c.typeOuvrage === "phyto_collectif"); return aller("graphiques", { chantierId: ch.id, pointId: ch.points[0].id, code: "DBO5" }); }
  if (v === "chantierStep") { const ch = D.chantiers.find(c => c.typeOuvrage === "phyto_collectif"); return aller("chantier", { id: ch.id }); }
  if (v === "tourneeRdv") { const t = (D.tournees || [])[0]; aller("tournee", { id: t.id }); setTimeout(() => $("#contenu").scrollTop = 1e6, 50); return; }
  if (v === "saisieSig") { const ch = D.chantiers.find(c => c.typeOuvrage === "phyto_anc"); const cp = campagnesChantier(ch.id)[0]; aller("saisie", { id: cp.id }); setTimeout(() => { $("#d-terrain").open = true; }, 30); return; }
  if (v === "reglagesBas") { aller("reglages"); setTimeout(() => $("#contenu").scrollTop = 1e6, 300); return; }
  return allerVersV2Base(v);
};
