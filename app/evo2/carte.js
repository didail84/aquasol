// AquaSol 2.1 — carte des installations (phyto-épurations, bassins, stations…)
"use strict";

const FONDS_CARTE = {
  plan: { nom: "Plan IGN", url: "https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2&STYLE=normal&TILEMATRIXSET=PM&FORMAT=image/png&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}", attr: "© IGN — Géoplateforme" },
  photo: { nom: "Photos aériennes IGN", url: "https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=ORTHOIMAGERY.ORTHOPHOTOS&STYLE=normal&TILEMATRIXSET=PM&FORMAT=image/jpeg&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}", attr: "© IGN — Géoplateforme" },
  osm: { nom: "OpenStreetMap", url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png", attr: "© contributeurs OpenStreetMap" },
  contours: { nom: "Contours des départements (sans internet)" }
};
const COULEURS_TYPE = { phyto_anc: "#2e8b57", phyto_collectif: "#14532d", station: "#1d6f8a", puits: "#7c3aed", baignade: "#0891b2", bassin: "#06b6d4", pluvial: "#64748b", amenagement: "#a16207", terrassement: "#8a5a2b", autre: "#6b7280" };
const COULEURS_ETAT = { hors: "#c0392b", retard: "#c0392b", proche: "#d9822b", afaire: "#d9822b", ok: "#2e8b57", vide: "#6b7280", sans: "#2563eb" };
const PALETTE = ["#2e8b57", "#1d6f8a", "#c2410c", "#7c3aed", "#a16207", "#0891b2", "#be185d", "#4d7c0f", "#475569"];
const estPhytoCh = (ch) => typeOuvrage(ch.typeOuvrage).estPhyto || /phyto|aquatiris|inphyto|blueset|roseau|filtre plant/i.test(ch.filiere || "");
const anneeCh = (ch) => String(ch.anneeRealisation || (ch.miseEnService || "").slice(0, 4) || "");
function etatCh(ch) {
  const e = (ch.points || []).map(pt => echeancePoint(ch, pt)).filter(Boolean);
  const der = campagnesChantier(ch.id).find(x => !x.duplicataDe && Object.keys(x.valeurs || {}).length);
  if (!(ch.points || []).length) return { cle: "sans", lib: "Sans suivi analytique" };
  if (e.some(x => x.etat === "retard")) return { cle: "retard", lib: "Analyse en retard" };
  if (der && evaluerCampagne(der).statut === "hors") return { cle: "hors", lib: "Dernier résultat hors norme" };
  if (e.some(x => x.etat === "afaire")) return { cle: "afaire", lib: "Analyse à faire bientôt" };
  if (der) return { cle: evaluerCampagne(der).statut === "proche" ? "proche" : "ok", lib: evaluerCampagne(der).statut === "proche" ? "Proche du seuil" : "Conforme" };
  return { cle: "vide", lib: "Pas encore d'analyse" };
}
function filtrerCarte(f) {
  return D.chantiers.filter(ch => (f.archives || !ch.archive)
    && (!f.groupe || (f.groupe === "phyto" ? estPhytoCh(ch) : f.groupe === "bassins" ? ["baignade", "bassin", "pluvial"].includes(ch.typeOuvrage) : f.groupe === "autres" ? !estPhytoCh(ch) && !["baignade", "bassin", "pluvial"].includes(ch.typeOuvrage) : ch.typeOuvrage === f.groupe))
    && (!f.filiere || (ch.filiere || "—") === f.filiere) && (!f.annee || anneeCh(ch) === f.annee)
    && (!f.q || normaliser([ch.nom, ch.client, ch.commune, ch.adresse].join(" ")).includes(normaliser(f.q))));
}
function couleurCh(ch, mode, filieres) {
  if (mode === "type") return COULEURS_TYPE[ch.typeOuvrage] || "#6b7280";
  if (mode === "filiere") return PALETTE[Math.max(0, filieres.indexOf(ch.filiere || "—")) % PALETTE.length];
  if (mode === "annee") { const a = Number(anneeCh(ch)); if (!a) return "#9ca3af"; const k = Math.max(0, Math.min(1, (a - 2005) / (Number(auj().slice(0, 4)) - 2005))); return `hsl(${200 - k * 160}, 65%, ${45 - k * 8}%)`; }
  return COULEURS_ETAT[etatCh(ch).cle];
}
const aGps = (ch) => nombre(ch.lat) !== null && nombre(ch.lon) !== null;

let carteLeaflet = null, placementEnCours = null;
/* Défaut connu de Leaflet (moteur « canvas ») : un redessin programmé peut arriver après le retrait de la carte
   et planter sur « clearRect ». On ignore simplement ce redessin devenu inutile. */
if (typeof L !== "undefined" && L.Canvas && !L.Canvas.prototype.__aquasolGarde) {
  const redessiner = L.Canvas.prototype._redraw;
  L.Canvas.prototype._redraw = function () { if (!this._ctx || !this._map) { this._redrawRequest = null; return; } return redessiner.apply(this, arguments); };
  L.Canvas.prototype.__aquasolGarde = true;
}
VUES.carte = (c, params) => {
  if (carteLeaflet) {
    /* Leaflet programme un dernier redessin en retirant ses couches : on l'annule après le retrait,
       sinon il redessine une carte déjà retirée (erreur « clearRect » à chaque changement de filtre) */
    const rendus = new Set([carteLeaflet._renderer]); Object.values(carteLeaflet._layers || {}).forEach((l) => rendus.add(l._renderer));
    try { carteLeaflet.off(); carteLeaflet.remove(); } catch {}
    rendus.forEach((r) => { if (r && r._redrawRequest) { L.Util.cancelAnimFrame(r._redrawRequest); r._redrawRequest = null; } });
    carteLeaflet = null;
  }
  const f = { groupe: params.groupe ?? "phyto", filiere: params.filiere || "", annee: params.annee || "", q: params.q || "", archives: !!params.archives, mode: params.mode || "etat", fond: params.fond || (WEB ? "contours" : "plan") };
  const liste = filtrerCarte(f); const avec = liste.filter(aGps), sans = liste.filter(ch => !aGps(ch));
  const filieres = [...new Set(D.chantiers.map(ch => ch.filiere || "—"))].sort();
  const annees = [...new Set(D.chantiers.map(anneeCh).filter(Boolean))].sort().reverse();
  const legende = f.mode === "type" ? [...new Set(liste.map(ch => ch.typeOuvrage))].map(t => [COULEURS_TYPE[t] || "#6b7280", typeOuvrage(t).nom])
    : f.mode === "filiere" ? [...new Set(liste.map(ch => ch.filiere || "—"))].map(x => [PALETTE[filieres.indexOf(x) % PALETTE.length], x])
    : f.mode === "annee" ? [["hsl(200,65%,45%)", "anciennes"], ["hsl(40,65%,37%)", "récentes"]]
    : [["#c0392b", "Retard ou hors norme"], ["#d9822b", "À faire / proche du seuil"], ["#2e8b57", "Conforme"], ["#6b7280", "Pas encore d'analyse"], ["#2563eb", "Sans suivi"]];
  c.innerHTML = `<div class="entete"><div><h1>Carte des installations</h1><p class="sous">${liste.length} installation(s) — ${avec.length} placée(s) sur la carte${sans.length ? `, ${sans.length} sans coordonnées` : ""}.</p></div>
    <div class="actions"><button class="btn" id="cx-imp">📥 Importer une liste</button><button class="btn" id="cx-exp">⬇️ Exporter (My Maps, Google Earth, QGIS)</button><button class="btn" id="cx-pdf">📄 Liste PDF</button></div></div>
  <div class="carte" style="padding:12px 14px"><div class="ligne-flex">
    <label class="champ">Ouvrages<select id="cx-g">${[["", "Tous"], ["phyto", "Phyto-épurations"], ["phyto_anc", "Phyto ANC (≤ 20 EH)"], ["phyto_collectif", "Phyto collectif"], ["bassins", "Bassins"], ["autres", "Autres ouvrages"]].map(([v, l]) => `<option value="${v}" ${v === f.groupe ? "selected" : ""}>${l}</option>`).join("")}</select></label>
    <label class="champ">Filière<select id="cx-fi"><option value="">Toutes</option>${filieres.map(x => `<option ${x === f.filiere ? "selected" : ""}>${esc(x)}</option>`).join("")}</select></label>
    <label class="champ">Année de réalisation<select id="cx-an"><option value="">Toutes</option>${annees.map(x => `<option ${x === f.annee ? "selected" : ""}>${x}</option>`).join("")}</select></label>
    <label class="champ">Recherche<input id="cx-q" value="${esc(f.q)}" placeholder="nom, client, commune…"></label>
    <label class="champ">Couleur selon<select id="cx-m">${[["etat", "État du suivi"], ["type", "Type d'ouvrage"], ["filiere", "Filière"], ["annee", "Année"]].map(([v, l]) => `<option value="${v}" ${v === f.mode ? "selected" : ""}>${l}</option>`).join("")}</select></label>
    <label class="champ">Fond de carte<select id="cx-fd">${Object.entries(FONDS_CARTE).map(([k, v]) => `<option value="${k}" ${k === f.fond ? "selected" : ""}>${v.nom}</option>`).join("")}</select></label>
  </div>${WEB && f.fond !== "contours" ? `<p class="note" style="margin:6px 0 0">Sur la page Claude, les fonds de carte en ligne ne s'affichent pas : seuls les contours sont disponibles. Ils s'affichent dans la version installée.</p>` : ""}</div>
  <div class="carte" style="padding:0;overflow:hidden;position:relative"><div id="carte-l" style="height:62vh;min-height:380px"></div>
    <div class="legende-carte">${legende.map(([col, lib]) => `<span><i style="background:${col}"></i>${esc(lib)}</span>`).join("")}</div>
    <div id="cx-placement" class="bandeau-carte" hidden></div></div>
  ${sans.length ? `<div class="carte"><div class="entete" style="margin-bottom:6px"><h2>Sans coordonnées (${sans.length})</h2><button class="btn prim petit" id="cx-geo">📍 Retrouver le GPS depuis les adresses</button></div>
    <table><tbody>${sans.map(ch => `<tr><td><b>${esc(ch.nom)}</b></td><td>${esc([ch.adresse, ch.commune].filter(Boolean).join(", ") || "adresse manquante")}</td><td style="white-space:nowrap"><button class="btn petit" data-placer="${ch.id}">Placer sur la carte</button> <button class="btn petit" data-ch="${ch.id}">Fiche</button></td></tr>`).join("")}</tbody></table>
    <p class="note">« Retrouver le GPS » utilise la Base Adresse Nationale (IGN, gratuite) dans la version installée. Sinon, « Placer sur la carte » puis clique à l'endroit de l'installation.</p></div>` : ""}`;

  const maj = (k, v) => aller("carte", { ...f, [k]: v });
  $("#cx-g", c).onchange = (e) => maj("groupe", e.target.value); $("#cx-fi", c).onchange = (e) => maj("filiere", e.target.value);
  $("#cx-an", c).onchange = (e) => maj("annee", e.target.value); $("#cx-m", c).onchange = (e) => maj("mode", e.target.value); $("#cx-fd", c).onchange = (e) => maj("fond", e.target.value);
  $("#cx-q", c).onchange = (e) => maj("q", e.target.value);
  $("#cx-imp", c).onclick = importerChantiers;
  $("#cx-exp", c).onclick = () => menuExportCarte(liste);
  $("#cx-pdf", c).onclick = () => listeInstallationsPdf(liste, f);
  $$("[data-ch]", c).forEach(b => b.onclick = () => aller("chantier", { id: b.dataset.ch }));
  $("#cx-geo", c) && ($("#cx-geo", c).onclick = () => geolocaliserAdresses(sans, () => aller("carte", f)));

  if (typeof L === "undefined") { $("#carte-l", c).innerHTML = `<div class="vide-msg">Bibliothèque de carte indisponible.</div>`; return; }
  const carte = L.map($("#carte-l", c), { zoomControl: true, attributionControl: true, preferCanvas: true });
  carteLeaflet = carte; carte.setView([43.75, 5.35], 8);
  L.geoJSON(FRANCE_DEPARTEMENTS, { style: { color: "#7c8a84", weight: 0.8, fillColor: "#e8efe9", fillOpacity: f.fond === "contours" ? 0.55 : 0, opacity: f.fond === "contours" ? 0.9 : 0.35 }, interactive: false }).addTo(carte);
  if (f.fond !== "contours") {
    const fd = FONDS_CARTE[f.fond]; let erreurs = 0;
    const couche = L.tileLayer(fd.url, { maxZoom: 19, attribution: fd.attr, crossOrigin: false });
    couche.on("tileerror", () => { if (++erreurs === 4) { toast("Fond de carte indisponible (pas d'internet ?) : affichage des contours.", 5000); carte.removeLayer(couche); } });
    couche.addTo(carte);
  }
  const marqueurs = {};
  for (const ch of avec) {
    const et = etatCh(ch); const der = campagnesChantier(ch.id).find(x => !x.duplicataDe && Object.keys(x.valeurs || {}).length);
    const e = (ch.points || []).map(pt => echeancePoint(ch, pt)).filter(Boolean).sort((a, b) => a.date.localeCompare(b.date))[0];
    const m = L.circleMarker([nombre(ch.lat), nombre(ch.lon)], { radius: estPhytoCh(ch) ? 8 : 7, color: "#ffffff", weight: 2, fillColor: couleurCh(ch, f.mode, filieres), fillOpacity: 0.95 }).addTo(carte);
    m.bindTooltip(esc(ch.nom), { direction: "top", offset: [0, -6] });
    m.bindPopup(`<div class="pop"><b>${esc(ch.nom)}</b><br>${esc([ch.adresse, ch.commune].filter(Boolean).join(", "))}<br>
      <span>${esc(typeOuvrage(ch.typeOuvrage).nom)}${ch.eh ? " — " + esc(ch.eh) + " EH" : ""}</span><br>${ch.filiere ? `Filière : ${esc(ch.filiere)}<br>` : ""}${anneeCh(ch) ? `Réalisée en ${esc(anneeCh(ch))}<br>` : ""}${ch.client ? `Client : ${esc(ch.client)}<br>` : ""}
      <b style="color:${COULEURS_ETAT[et.cle]}">${esc(et.lib)}</b>${der ? `<br>Dernière analyse : ${dateLocale(der.date)}` : ""}${e ? `<br>Prochaine : ${dateLocale(e.date)}` : ""}
      <div style="margin-top:6px;display:flex;gap:6px;flex-wrap:wrap"><button class="btn petit prim" data-ouvrir="${ch.id}">Ouvrir</button><button class="btn petit" data-iti="${ch.id}">Itinéraire</button></div></div>`);
    marqueurs[ch.id] = m;
  }
  carte.on("popupopen", (ev) => {
    const el = ev.popup.getElement();
    el.querySelector("[data-ouvrir]")?.addEventListener("click", (e) => aller("chantier", { id: e.target.dataset.ouvrir }));
    el.querySelector("[data-iti]")?.addEventListener("click", (e) => { const ch = chantier(e.target.dataset.iti); window.aquasol.ouvrirLien(`https://www.google.com/maps/dir/?api=1&destination=${nombre(ch.lat)},${nombre(ch.lon)}`); });
  });
  if (params.focus && marqueurs[params.focus]) { const ch = chantier(params.focus); carte.setView([nombre(ch.lat), nombre(ch.lon)], 14); marqueurs[params.focus].openPopup(); }
  else if (avec.length) carte.fitBounds(L.latLngBounds(avec.map(ch => [nombre(ch.lat), nombre(ch.lon)])).pad(0.2), { maxZoom: 12 });
  else carte.setView([43.75, 5.35], 8);
  if (nombre(R().depart?.lat) !== null) L.circleMarker([nombre(R().depart.lat), nombre(R().depart.lon)], { radius: 6, color: "#111", weight: 2, fillColor: "#facc15", fillOpacity: 1 }).bindTooltip(esc(R().depart.nom || "Dépôt")).addTo(carte);
  // placement manuel
  $$("[data-placer]", c).forEach(b => b.onclick = () => {
    placementEnCours = b.dataset.placer; const ch = chantier(placementEnCours);
    const band = $("#cx-placement", c); band.hidden = false; band.innerHTML = `Clique sur la carte à l'emplacement de « ${esc(ch.nom)} ». <button class="btn petit" id="cx-annul">Annuler</button>`;
    $("#cx-annul", c).onclick = () => { placementEnCours = null; band.hidden = true; };
    $("#carte-l", c).scrollIntoView({ behavior: "smooth", block: "center" });
  });
  carte.on("click", (ev) => {
    if (!placementEnCours) return;
    const ch = chantier(placementEnCours); placementEnCours = null;
    ch.lat = ev.latlng.lat.toFixed(5); ch.lon = ev.latlng.lng.toFixed(5); ch.gpsSource = "placé sur la carte le " + dateLocale(auj());
    sauver(); toast(`${ch.nom} placé sur la carte.`); aller("carte", { ...f, focus: ch.id });
  });
  /* La carte a pu être remplacée entre-temps (changement de filtre) : ne pas redessiner une carte retirée (erreur « clearRect ») */
  setTimeout(() => { if (carteLeaflet === carte && carte._container && carte._container.isConnected) carte.invalidateSize(); }, 50);
};

/* ---------- Géolocalisation des adresses ---------- */
async function geolocaliserAdresses(chs, apres) {
  if (WEB) return avertir("Sur la page Claude, la recherche d'adresses n'est pas possible (la page ne peut pas joindre les services extérieurs). Utilise la version installée, ou « Placer sur la carte ».");
  const cibles = chs.filter(ch => (ch.adresse || ch.commune));
  if (!cibles.length) return avertir("Aucune de ces installations n'a d'adresse ni de commune.");
  const fermer = modale(`<h2>📍 Recherche des coordonnées</h2><p id="geo-av">0 / ${cibles.length}</p><div class="barre-av" style="width:100%"><span id="geo-b" style="width:0"></span></div><div id="geo-l" class="note" style="margin-top:8px;max-height:40vh;overflow:auto"></div><div class="pied"><button class="btn" id="geo-stop">Arrêter</button></div>`);
  let stop = false, ok = 0; $("#geo-stop").onclick = () => { stop = true; };
  for (let i = 0; i < cibles.length && !stop; i++) {
    const ch = cibles[i]; const q = [ch.adresse, ch.commune].filter(Boolean).join(" ");
    const r = await window.aquasol.geocoder({ q });
    let ligne;
    if (r.erreur) { ligne = `⚠️ ${esc(ch.nom)} : ${esc(r.erreur)}`; stop = true; }
    else if (r.introuvable || (r.score ?? 0) < 0.35) ligne = `❓ ${esc(ch.nom)} : adresse non trouvée`;
    else { ch.lat = Number(r.lat).toFixed(5); ch.lon = Number(r.lon).toFixed(5); ch.gpsSource = `adresse « ${r.label} »${r.type === "municipality" ? " (centre de la commune)" : ""}, fiabilité ${Math.round(r.score * 100)} %`; ok++; ligne = `✅ ${esc(ch.nom)} → ${esc(r.label)}${r.type === "municipality" ? " (centre de la commune)" : ""}`; }
    $("#geo-l").insertAdjacentHTML("beforeend", `<div>${ligne}</div>`); $("#geo-av").textContent = `${i + 1} / ${cibles.length}`; $("#geo-b").style.width = ((i + 1) / cibles.length * 100) + "%";
    await new Promise(res => setTimeout(res, 120));
  }
  if (ok) sauver();
  $("#geo-stop").outerHTML = `<button class="btn prim" id="geo-ok">Voir la carte</button>`;
  $("#geo-ok").onclick = () => { fermer(); apres && apres(); };
  toast(`${ok} installation(s) placée(s).`);
}

/* ---------- Exports ---------- */
function lignesExport(liste) {
  return liste.filter(aGps).map(ch => { const et = etatCh(ch); return { nom: ch.nom, adresse: ch.adresse || "", commune: ch.commune || "", lat: nombre(ch.lat), lon: nombre(ch.lon), type: typeOuvrage(ch.typeOuvrage).nom, filiere: ch.filiere || "", annee: anneeCh(ch), eh: ch.eh || "", client: ch.client || "", etat: et.lib, couleur: COULEURS_ETAT[et.cle] }; });
}
function menuExportCarte(liste) {
  const l = lignesExport(liste);
  if (!l.length) return avertir("Aucune installation avec coordonnées à exporter.");
  modale(`<h2>Exporter ${l.length} installation(s)</h2>
    <div class="grille g3"><button class="btn doc-choix" data-x="csv"><span style="font-size:20px">🗺️</span><span><b>Google My Maps</b><br><span class="note">Fichier CSV à importer dans une carte My Maps (calque → Importer), puis partager le lien.</span></span></button>
    <button class="btn doc-choix" data-x="kml"><span style="font-size:20px">🌍</span><span><b>Google Earth / My Maps</b><br><span class="note">Fichier KML avec couleurs et fiches.</span></span></button>
    <button class="btn doc-choix" data-x="geojson"><span style="font-size:20px">🧭</span><span><b>QGIS / SIG</b><br><span class="note">Fichier GeoJSON (WGS 84).</span></span></button></div>
    <div class="pied"><button class="btn" data-fermer>Fermer</button></div>`, (m, fermer) => $$("[data-x]", m).forEach(b => b.onclick = async () => {
    const x = b.dataset.x; let contenu, nom, filtres, bom = false;
    if (x === "csv") { const t = [["Nom", "Adresse", "Commune", "Latitude", "Longitude", "Type", "Filière", "Année", "EH", "Client", "État"], ...l.map(r => [r.nom, r.adresse, r.commune, r.lat, r.lon, r.type, r.filiere, r.annee, r.eh, r.client, r.etat])];
      contenu = t.map(r => r.map(v => /[,"\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : v).join(",")).join("\r\n"); nom = "Installations-AquaSol.csv"; filtres = [{ name: "CSV", extensions: ["csv"] }]; bom = true; }
    if (x === "kml") {
      const kc = (hex) => { const h = hex.replace("#", ""); return "ff" + h.slice(4, 6) + h.slice(2, 4) + h.slice(0, 2); };
      const styles = [...new Set(l.map(r => r.couleur))].map(cl => `<Style id="s${cl.slice(1)}"><IconStyle><color>${kc(cl)}</color><scale>1.1</scale><Icon><href>http://maps.google.com/mapfiles/kml/paddle/wht-blank.png</href></Icon></IconStyle></Style>`).join("");
      const xe = (s) => esc(String(s ?? ""));
      const parType = {}; for (const r of l) (parType[r.type] = parType[r.type] || []).push(r);
      contenu = `<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>Installations AquaSol</name>${styles}${Object.entries(parType).map(([t, rs]) => `<Folder><name>${xe(t)}</name>${rs.map(r => `<Placemark><name>${xe(r.nom)}</name><styleUrl>#s${r.couleur.slice(1)}</styleUrl><description>${xe([r.adresse, r.commune].filter(Boolean).join(", "))}${r.filiere ? " — Filière : " + xe(r.filiere) : ""}${r.annee ? " — Réalisée en " + xe(r.annee) : ""}${r.eh ? " — " + xe(r.eh) + " EH" : ""}${r.client ? " — Client : " + xe(r.client) : ""} — ${xe(r.etat)}</description><ExtendedData><Data name="Type"><value>${xe(r.type)}</value></Data><Data name="Filière"><value>${xe(r.filiere)}</value></Data><Data name="Année"><value>${xe(r.annee)}</value></Data><Data name="EH"><value>${xe(r.eh)}</value></Data></ExtendedData><Point><coordinates>${r.lon},${r.lat},0</coordinates></Point></Placemark>`).join("")}</Folder>`).join("")}</Document></kml>`;
      nom = "Installations-AquaSol.kml"; filtres = [{ name: "KML", extensions: ["kml"] }];
    }
    if (x === "geojson") { contenu = JSON.stringify({ type: "FeatureCollection", features: l.map(r => ({ type: "Feature", geometry: { type: "Point", coordinates: [r.lon, r.lat] }, properties: { nom: r.nom, adresse: r.adresse, commune: r.commune, type: r.type, filiere: r.filiere, annee: r.annee, eh: r.eh, client: r.client, etat: r.etat } })) }, null, 1); nom = "Installations-AquaSol.geojson"; filtres = [{ name: "GeoJSON", extensions: ["geojson", "json"] }]; }
    fermer();
    const fi = await window.aquasol.sauverFichier({ nom, contenu, filtres, bom });
    if (fi) toast(x === "csv" ? "Fichier enregistré : dans My Maps, crée une carte puis « Importer » ce fichier (colonnes Latitude / Longitude)." : "Fichier enregistré.", 6500);
  }));
}
function svgCarteStatique(liste, filieres, mode) {
  const pts = liste.filter(aGps); if (!pts.length) return "";
  let la0 = Math.min(...pts.map(ch => nombre(ch.lat))), la1 = Math.max(...pts.map(ch => nombre(ch.lat))), lo0 = Math.min(...pts.map(ch => nombre(ch.lon))), lo1 = Math.max(...pts.map(ch => nombre(ch.lon)));
  const padLa = Math.max(0.15, (la1 - la0) * 0.15), padLo = Math.max(0.2, (lo1 - lo0) * 0.15); la0 -= padLa; la1 += padLa; lo0 -= padLo; lo1 += padLo;
  const k = Math.cos((la0 + la1) / 2 * Math.PI / 180); const W = 700; const H = Math.min(520, Math.max(260, W * (la1 - la0) / ((lo1 - lo0) * k)));
  const X = (lo) => (lo - lo0) / (lo1 - lo0) * W, Y = (la) => H - (la - la0) / (la1 - la0) * H;
  const anneaux = (g) => g.type === "Polygon" ? g.coordinates : g.coordinates.flat();
  const deps = FRANCE_DEPARTEMENTS.features.filter(ft => anneaux(ft.geometry).some(r => r.some(([lo, la]) => lo >= lo0 - 1 && lo <= lo1 + 1 && la >= la0 - 1 && la <= la1 + 1)));
  const chemins = deps.map(ft => anneaux(ft.geometry).map(r => "M" + r.map(([lo, la]) => `${X(lo).toFixed(1)},${Y(la).toFixed(1)}`).join("L") + "Z").join("")).join("");
  const libs = deps.map(ft => { const r = anneaux(ft.geometry)[0]; const cx = r.reduce((s, p) => s + p[0], 0) / r.length, cy = r.reduce((s, p) => s + p[1], 0) / r.length; return cx > lo0 && cx < lo1 && cy > la0 && cy < la1 ? `<text x="${X(cx).toFixed(0)}" y="${Y(cy).toFixed(0)}" font-size="11" fill="#8a968f" text-anchor="middle">${esc(ft.properties.nom)}</text>` : ""; }).join("");
  return `<svg viewBox="0 0 ${W} ${H.toFixed(0)}" style="width:100%;height:auto;border:1px solid #d6ddd5;background:#f6f8f5"><path d="${chemins}" fill="#eef3ee" stroke="#9aa79f" stroke-width="0.8"/>${libs}
    ${pts.map((ch, i) => `<circle cx="${X(nombre(ch.lon)).toFixed(1)}" cy="${Y(nombre(ch.lat)).toFixed(1)}" r="5" fill="${couleurCh(ch, mode, filieres)}" stroke="#fff" stroke-width="1.5"/><text x="${(X(nombre(ch.lon)) + 7).toFixed(1)}" y="${(Y(nombre(ch.lat)) + 3).toFixed(1)}" font-size="9" fill="#1f2a26">${i + 1}</text>`).join("")}</svg>`;
}
async function listeInstallationsPdf(liste, f) {
  const filieres = [...new Set(D.chantiers.map(ch => ch.filiere || "—"))].sort();
  const tri = liste.slice().sort((a, b) => (aGps(b) - aGps(a)) || String(a.commune || "").localeCompare(String(b.commune || "")));
  const avec = tri.filter(aGps);
  const corps = `<p>${liste.length} installation(s)${f.groupe === "phyto" ? " de phyto-épuration" : ""}${f.filiere ? " — filière " + esc(f.filiere) : ""}${f.annee ? " — réalisées en " + esc(f.annee) : ""}.</p>
    ${svgCarteStatique(avec, filieres, f.mode)}
    <table style="margin-top:10px"><thead><tr><th>#</th><th>Installation</th><th>Commune</th><th>Type / filière</th><th class="num">EH</th><th>Année</th><th>GPS</th><th>État</th></tr></thead><tbody>
    ${tri.map(ch => { const i = avec.indexOf(ch); return `<tr><td>${i >= 0 ? i + 1 : ""}</td><td><b>${esc(ch.nom)}</b>${ch.client ? `<br><span class="n">${esc(ch.client)}</span>` : ""}</td><td>${esc(ch.commune || "")}</td><td>${esc(typeOuvrage(ch.typeOuvrage).nom)}${ch.filiere ? "<br>" + esc(ch.filiere) : ""}</td><td class="num">${esc(ch.eh || "")}</td><td>${esc(anneeCh(ch))}</td><td>${aGps(ch) ? `${esc(ch.lat)}, ${esc(ch.lon)}` : "—"}</td><td>${esc(etatCh(ch).lib)}</td></tr>`; }).join("")}</tbody></table>`;
  return exporterDoc(`Liste-installations-${auj()}`, docHtml("Carte et liste des installations", corps, { pied: "Fond : contours des départements (IGN Admin Express, Licence Ouverte). Coordonnées en WGS 84." }));
}

/* ---------- Bouton « Carte » sur la fiche chantier ---------- */
const vueChantierCarteBase = VUES.chantier;
VUES.chantier = (c, params) => {
  vueChantierCarteBase(c, params);
  const ch = chantier(params.id); if (!ch) return;
  $(".entete .actions", c)?.insertAdjacentHTML("afterbegin", `<button class="btn" id="b-carte">🗺️ Carte</button>`);
  $("#b-carte", c).onclick = () => aller("carte", { groupe: "", focus: ch.id });
};
