// AquaSol 2.5 — données publiques par le catalogue de sources du socle 3.4
//  - pluie des jours précédents (Open-Meteo) et recherche d'adresses (IGN) passent par Socle.sources ;
//  - fiche chantier : carte « Données publiques autour du chantier » — commune (API Géo), risques
//    (Géorisques), nappe la plus proche (Hub'Eau piézométrie), eau du robinet de la commune (Hub'Eau).
//  Les résumés sont gardés dans le chantier (ch.donneesPubliques) : visibles hors ligne, dans la page Claude,
//  dans le rapport PDF et dans le contexte de l'assistant IA.
"use strict";

/* ================= Lecture des réponses (fonctions pures, testées par tests/banc-sources.js) ================= */
const AQ_SRC = {
  /* Open-Meteo daily → cumul des jours AVANT la date du prélèvement */
  resumePluie(j, fin) {
    const t = (j && j.daily && j.daily.time) || [], mm = (j && j.daily && j.daily.precipitation_sum) || [];
    const jours = t.map((d, i) => ({ date: d, mm: mm[i] }));
    const avant = jours.filter(x => x.date < fin);
    if (!avant.length) return null;
    const total = avant.reduce((s, x) => s + (Number.isFinite(Number(x.mm)) && x.mm !== null ? Number(x.mm) : 0), 0);
    return { pluie72h: Math.round(total * 10) / 10, jours, manquants: avant.filter(x => x.mm === null || x.mm === undefined).length };
  },
  /* Géocodage IGN (GeoJSON) */
  resumeGeocodage(j) {
    const f = j && j.features && j.features[0];
    if (!f || !f.geometry || !Array.isArray(f.geometry.coordinates)) return { introuvable: true };
    const [lon, lat] = f.geometry.coordinates; const p = f.properties || {};
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return { introuvable: true };
    return { lat, lon, label: p.label || "", score: Number(p.score) || 0, type: p.type || "", citycode: p.citycode || "" };
  },
  /* API Géo : liste de communes → la première */
  resumeCommune(j) {
    const c = Array.isArray(j) ? j[0] : null;
    return c && c.code ? { nom: c.nom || "", code: String(c.code), departement: c.codeDepartement || "" } : null;
  },
  /* Géorisques GASPAR : libellés des risques de la commune, sans doublon, triés */
  resumeRisques(j) {
    const d = j && Array.isArray(j.data) ? j.data : [];
    const l = [];
    d.forEach(c => (c.risques_detail || []).forEach(r => { const x = String(r.libelle_risque_long || "").trim(); if (x && !l.includes(x)) l.push(x); }));
    return l.sort((a, b) => a.localeCompare(b, "fr"));
  },
  /* Risques qui comptent pour une filière plantée, un bassin ou un rejet */
  risquesAttention(liste) {
    return (liste || []).filter(x => /inondation|crue|submersion|remont[ée]e de nappe|mouvement de terrain|retrait|argile|cavit[ée]|rupture de barrage/i.test(x));
  },
  /* Hub'Eau piézométrie : la station qui mesure encore (date de fin la plus récente), puis la plus proche */
  choisirStation(j, lat, lon) {
    const d = j && Array.isArray(j.data) ? j.data : [];
    if (!d.length) return null;
    const dist = (s) => {
      const c = s.geometry && s.geometry.coordinates;
      if (!c || lat === null || lon === null || lat === undefined || lon === undefined) return 0;
      const k = Math.PI / 180, x = (c[0] - lon) * Math.cos(((c[1] + lat) / 2) * k), y = c[1] - lat;
      return Math.sqrt(x * x + y * y) * 111.2; // km, assez juste à cette échelle
    };
    const t = d.map(s => ({ s, fin: String(s.date_fin_mesure || ""), km: dist(s) }));
    t.sort((a, b) => (b.fin.slice(0, 4) - a.fin.slice(0, 4)) || (a.km - b.km));
    const x = t[0];
    return { code_bss: x.s.code_bss, libelle: x.s.libelle_pe || x.s.code_bss, commune: x.s.nom_commune || "", km: Math.round(x.km * 10) / 10,
      altitude: x.s.altitude_station ?? null, finMesures: x.s.date_fin_mesure || "" };
  },
  /* Hub'Eau chroniques : dernière mesure (la réponse est triée du plus récent au plus ancien) */
  resumeNiveau(j) {
    const d = j && Array.isArray(j.data) ? j.data : [];
    const m = d.find(x => x && (x.profondeur_nappe !== null && x.profondeur_nappe !== undefined));
    if (!m) return null;
    const p = Number(m.profondeur_nappe);
    if (!Number.isFinite(p) || p < -50 || p > 1000) return null; // valeur aberrante : on ne l'affiche pas
    return { profondeur: Math.round(p * 100) / 100, date: m.date_mesure || "", niveauNgf: Number.isFinite(Number(m.niveau_nappe_eau)) ? Number(m.niveau_nappe_eau) : null };
  },
  /* Hub'Eau eau potable : dernier prélèvement de la commune, sa conclusion et les nitrates */
  resumeEauPotable(j) {
    const d = j && Array.isArray(j.data) ? j.data : [];
    if (!d.length) return null;
    const date = (x) => String(x.date_prelevement || "");
    const der = d.reduce((a, b) => (date(b) > date(a) ? b : a));
    const meme = d.filter(x => (x.code_prelevement && x.code_prelevement === der.code_prelevement) || (!x.code_prelevement && date(x) === date(der)));
    const nit = d.filter(x => /^nitrates/i.test(String(x.libelle_parametre || "")) && Number.isFinite(Number(x.resultat_numerique)))
      .sort((a, b) => (date(b) > date(a) ? 1 : -1))[0];
    const conforme = (v) => v === "C" ? true : v === "N" ? false : null;
    return { date: date(der).slice(0, 10), conclusion: String(der.conclusion_conformite_prelevement || "").trim(),
      bact: conforme(der.conformite_limites_bact_prelevement), pc: conforme(der.conformite_limites_pc_prelevement),
      nbParametres: meme.length,
      nitrates: nit ? { valeur: Number(nit.resultat_numerique), unite: nit.libelle_unite || "mg/L", date: date(nit).slice(0, 10) } : null };
  }
};
if (typeof module !== "undefined" && module.exports) module.exports = AQ_SRC;

/* ================= Dans l'application ================= */
if (typeof window !== "undefined" && typeof VUES !== "undefined") {
  const SRC = () => window.Socle && window.Socle.sources;
  const horsPage = "Sur la page Claude, les services extérieurs ne sont pas joignables : utilise la version installée (les données déjà récupérées restent visibles ici).";

  /* Pluie des 3 jours précédents — remplace l'ancien appel direct d'AquaSol 2.4 */
  window.meteoPluie = async ({ lat, lon, date }) => {
    if (WEB || !SRC()) return { erreur: "La pluie des jours précédents se récupère automatiquement dans la version installée. Ici, saisis-la à la main." };
    try {
      const fin = date || auj();
      const d = new Date(fin + "T12:00:00"); d.setDate(d.getDate() - 3);
      const debut = d.toISOString().slice(0, 10);
      const age = (Date.now() - new Date(fin + "T00:00:00").getTime()) / 86400000;
      const p = { latitude: lat, longitude: lon, daily: "precipitation_sum", timezone: "Europe/Paris", start_date: debut, end_date: fin };
      const r = age < 80 ? await SRC().recuperer("open-meteo", "/forecast", p, { fraicheurJours: age > 3 ? 30 : 0.04 })
        : await SRC().recuperer("open-meteo", "https://archive-api.open-meteo.com/v1/archive", p, { fraicheurJours: 365 });
      const x = AQ_SRC.resumePluie(r.donnees, fin);
      if (!x) return { erreur: "Pas de données de pluie pour ces dates." };
      return Object.assign(x, { etiquette: r.etiquette, perime: r.perime });
    } catch (e) { return { erreur: "Impossible de joindre le service météo : " + e.message }; }
  };

  /* Adresse → coordonnées — remplace l'ancien appel direct d'AquaSol 2.4 */
  window.geocoderAdresse = async ({ q }) => {
    if (WEB || !SRC()) return { erreur: horsPage };
    try {
      const r = await SRC().recuperer("ign-geocodage", "/search", { q, limit: 1 });
      return AQ_SRC.resumeGeocodage(r.donnees);
    } catch (e) { return { erreur: "Service d'adresses injoignable : " + e.message }; }
  };

  /* ---------- Données publiques d'un chantier ---------- */
  async function chargerDonneesPubliques(ch) {
    const S = SRC(); const res = { date: maintenant(), commune: null, risques: null, nappe: null, eauPotable: null, sources: [], erreurs: [] };
    const lat = nombre(ch.lat), lon = nombre(ch.lon);
    const note = (r) => { if (r && r.etiquette && !res.sources.some(s => s.id === r.etiquette.id)) res.sources.push({ id: r.etiquette.id, nom: r.etiquette.source, date: r.date, licence: r.etiquette.licence }); };
    const essai = async (lib, fn) => { try { return await fn(); } catch (e) { res.erreurs.push(lib + " : " + e.message); return null; } };

    // 1. Commune (code INSEE) : par la position, sinon par le nom
    await essai("Commune", async () => {
      const p = { fields: "nom,code,codeDepartement", format: "json" };
      const r = lat !== null && lon !== null ? await S.recuperer("geo-api", "/communes", Object.assign({ lat, lon }, p))
        : ch.commune ? await S.recuperer("geo-api", "/communes", Object.assign({ nom: ch.commune, boost: "population", limit: 1 }, p)) : null;
      if (!r) throw new Error("ni GPS ni commune sur la fiche");
      res.commune = AQ_SRC.resumeCommune(r.donnees); note(r);
      if (!res.commune) throw new Error("commune introuvable");
    });
    const insee = res.commune && res.commune.code;
    if (insee) {
      // 2. Risques de la commune
      await essai("Risques", async () => { const r = await S.recuperer("georisques", "/gaspar/risques", { code_insee: insee }); res.risques = AQ_SRC.resumeRisques(r.donnees); note(r); });
      // 3. Nappe : piézomètre de la commune, sinon des alentours (±15 km environ)
      await essai("Nappe", async () => {
        let r = await S.recuperer("hubeau", "/v1/niveaux_nappes/stations", { code_commune: insee, size: 20 });
        let st = AQ_SRC.choisirStation(r.donnees, lat, lon);
        if (!st && lat !== null && lon !== null) {
          r = await S.recuperer("hubeau", "/v1/niveaux_nappes/stations", { bbox: [lon - 0.18, lat - 0.13, lon + 0.18, lat + 0.13].map(v => v.toFixed(4)).join(","), size: 50 });
          st = AQ_SRC.choisirStation(r.donnees, lat, lon);
        }
        note(r);
        if (!st) { res.nappe = { aucune: true }; return; }
        const m = await S.recuperer("hubeau", "/v1/niveaux_nappes/chroniques", { code_bss: st.code_bss, size: 5, sort: "desc" });
        res.nappe = Object.assign(st, { mesure: AQ_SRC.resumeNiveau(m.donnees) });
      });
      // 4. Eau du robinet de la commune
      await essai("Eau potable", async () => {
        const r = await S.recuperer("hubeau", "/v1/qualite_eau_potable/resultats_dis", { code_commune: insee, size: 200, sort: "desc" });
        res.eauPotable = AQ_SRC.resumeEauPotable(r.donnees) || { aucune: true }; note(r);
      });
    }
    return res;
  }

  function htmlDonneesPubliques(ch) {
    const dp = ch.donneesPubliques;
    if (!dp) return `<p class="note" style="margin:0">Commune, risques naturels, nappe la plus proche et qualité de l'eau du robinet, depuis les services publics (Géorisques, Hub'Eau, API Géo). ${ch.lat && ch.lon ? "" : "Astuce : avec les coordonnées GPS, la nappe la plus proche est trouvée plus sûrement."}</p>`;
    const S = SRC();
    const pastilleSrc = (id, date) => { try { return S ? S.badge(S.etiquette(id, date)) : ""; } catch (e) { return ""; } };
    const att = AQ_SRC.risquesAttention(dp.risques);
    const n = dp.nappe, e = dp.eauPotable;
    const lignes = [];
    if (dp.commune) lignes.push(`<div><b>Commune :</b> ${esc(dp.commune.nom)} (INSEE ${esc(dp.commune.code)}) ${pastilleSrc("geo-api", dp.date)}</div>`);
    if (dp.risques) lignes.push(`<div><b>Risques recensés :</b> ${dp.risques.length ? dp.risques.map(r => att.includes(r) ? `<span class="st hors" title="À prendre en compte pour l'ouvrage">${esc(r)}</span>` : esc(r)).join(", ") : "aucun"} ${pastilleSrc("georisques", dp.date)}</div>`);
    if (n) lignes.push(n.aucune ? `<div><b>Nappe :</b> aucun piézomètre suivi à proximité ${pastilleSrc("hubeau", dp.date)}</div>`
      : `<div><b>Nappe :</b> ${n.mesure ? `eau à <b>${String(n.mesure.profondeur).replace(".", ",")} m</b> sous le repère le ${dateLocale(String(n.mesure.date).slice(0, 10))}` : "pas de mesure récente"} — piézomètre ${esc(n.libelle)}${n.commune ? " (" + esc(n.commune) + ")" : ""}${n.km ? `, à ${String(n.km).replace(".", ",")} km` : ""} ${pastilleSrc("hubeau", n.mesure ? n.mesure.date : dp.date)}
        <div class="note">Profondeur mesurée au piézomètre, pas sous le chantier : à confirmer sur place (sondage) avant toute décision.</div></div>`);
    if (e) lignes.push(e.aucune ? `<div><b>Eau du robinet :</b> pas de résultat publié pour la commune ${pastilleSrc("hubeau", dp.date)}</div>`
      : `<div><b>Eau du robinet</b> (dernier contrôle sanitaire, ${dateLocale(e.date)}) : ${e.bact === false || e.pc === false ? '<span class="st hors">non conforme</span>' : e.bact && e.pc ? '<span class="st ok">conforme</span>' : ""} ${esc(e.conclusion)}${e.nitrates ? ` — nitrates ${String(e.nitrates.valeur).replace(".", ",")} ${esc(e.nitrates.unite)} (${dateLocale(e.nitrates.date)})` : ""} ${pastilleSrc("hubeau", e.date)}</div>`);
    if (dp.erreurs && dp.erreurs.length) lignes.push(`<div class="note">⚠️ ${dp.erreurs.map(esc).join(" · ")}</div>`);
    const ment = (dp.sources || []).map(s => { try { return S ? S.attribution(s.id) : s.nom; } catch (x) { return s.nom; } });
    lignes.push(`<div class="note">Récupéré le ${dateHeure(dp.date)}${ment.length ? " — " + ment.map(esc).join(" · ") : ""}</div>`);
    return lignes.join("");
  }

  /* Rapport PDF du chantier : un encadré « Données publiques » avec ses sources */
  window.blocPdfDonneesPubliques = (ch) => {
    const dp = ch.donneesPubliques; if (!dp) return "";
    const n = dp.nappe, e = dp.eauPotable, l = [];
    if (dp.risques) l.push(`<li>Risques recensés sur la commune : ${dp.risques.length ? esc(dp.risques.join(", ")) : "aucun"} (Géorisques)</li>`);
    if (n && !n.aucune && n.mesure) l.push(`<li>Nappe : ${String(n.mesure.profondeur).replace(".", ",")} m sous le repère le ${dateLocale(String(n.mesure.date).slice(0, 10))}, piézomètre ${esc(n.libelle)}${n.km ? ` à ${String(n.km).replace(".", ",")} km` : ""} (Hub’Eau) — mesure au piézomètre, pas sous l’ouvrage</li>`);
    if (e && !e.aucune) l.push(`<li>Eau du robinet de la commune, contrôle du ${dateLocale(e.date)} : ${esc(e.conclusion)}${e.nitrates ? ` — nitrates ${String(e.nitrates.valeur).replace(".", ",")} ${esc(e.nitrates.unite)}` : ""} (Hub’Eau)</li>`);
    if (!l.length) return "";
    const S = SRC(); const ment = (dp.sources || []).map(s => { try { return S ? S.attribution(s.id) : s.nom; } catch (x) { return s.nom; } });
    return `<h2>Données publiques autour du chantier</h2><ul class="n" style="margin:0 0 4px 16px;padding:0">${l.join("")}</ul><p class="n" style="font-size:9px">Récupérées le ${dateLocale(String(dp.date).slice(0, 10))} — ${esc(ment.join(" · "))}</p>`;
  };

  /* Carte sur la fiche chantier */
  const vueChantierSourcesBase = VUES.chantier;
  VUES.chantier = (c, params) => {
    vueChantierSourcesBase(c, params);
    const ch = chantier(params.id); if (!ch) return;
    const grille = $(".grille.g3", c); if (!grille) return;
    grille.insertAdjacentHTML("afterend", `<div class="carte" id="dp-carte"><div class="entete" style="margin-bottom:6px"><h2>🌍 Données publiques autour du chantier</h2>
      <button class="btn" id="b-dp">${ch.donneesPubliques ? "🔄 Actualiser" : "📥 Récupérer"}</button></div><div id="dp-corps">${htmlDonneesPubliques(ch)}</div></div>`);
    $("#b-dp", c).onclick = async () => {
      if (WEB || !SRC()) return avertir(horsPage);
      if (!ch.commune && !(ch.lat && ch.lon)) return avertir("Renseigne la commune ou les coordonnées GPS du chantier (✏️ Modifier).");
      const b = $("#b-dp", c); b.disabled = true; b.textContent = "⏳ Recherche…";
      try {
        const res = await chargerDonneesPubliques(ch);
        if (!res.commune && res.erreurs.length) { avertir("Données publiques indisponibles : " + res.erreurs.join(" · ")); return; }
        ch.donneesPubliques = res; sauver();
        toast(res.erreurs.length ? "Données récupérées en partie (voir les ⚠️)." : "Données publiques récupérées.");
      } finally { aller("chantier", { id: ch.id }); }
    };
  };

  /* Contexte de l'assistant IA : il connaît aussi ces données (étiquetées comme données publiques) */
  if (typeof contexteChantier === "function") {
    const ctxBase = contexteChantier;
    // eslint-disable-next-line no-global-assign
    contexteChantier = function (ch, nb) {
      let t = ctxBase(ch, nb);
      const dp = ch.donneesPubliques;
      if (dp) {
        const l = [];
        if (dp.risques && dp.risques.length) l.push("risques recensés sur la commune (Géorisques) : " + dp.risques.join(", "));
        if (dp.nappe && dp.nappe.mesure) l.push(`nappe au piézomètre ${dp.nappe.libelle} (${dp.nappe.km || "?"} km) : ${dp.nappe.mesure.profondeur} m sous le repère le ${dp.nappe.mesure.date} (Hub'Eau, pas mesuré sous le chantier)`);
        if (dp.eauPotable && !dp.eauPotable.aucune) l.push(`eau du robinet de la commune, contrôle du ${dp.eauPotable.date} : ${dp.eauPotable.conclusion}${dp.eauPotable.nitrates ? `, nitrates ${dp.eauPotable.nitrates.valeur} ${dp.eauPotable.nitrates.unite}` : ""} (Hub'Eau)`);
        if (l.length) t += `\nDonnées publiques récupérées le ${String(dp.date).slice(0, 10)} : ` + l.join(" ; ") + ".";
      }
      return t;
    };
  }
}
