// AquaSol — base de normes et de règles de périodicité par défaut.
// Toutes ces valeurs sont recopiées dans les données de l'utilisateur au premier lancement
// et restent entièrement modifiables dans l'onglet « Normes » et « Réglages ».
// Elles doivent être vérifiées régulièrement (textes réglementaires susceptibles d'évoluer).

const NORMES_VERSION = "2026-10b";

// Paramètre : code, nom, unite, min, max (null = pas de seuil), rendementMin (%), logique ('et' | 'ou'),
// ref (référence texte), note
const PROFILS_DEFAUT = [
  {
    id: "anc_rejet",
    coutIndicatif: 180,
    nom: "Eaux usées traitées — ANC ≤ 20 EH (phyto-épuration, filière agréée)",
    categorie: "eau",
    source: "Arrêté du 7 septembre 2009 modifié (prescriptions techniques ANC), performances d'agrément",
    dateTexte: "2009-09-07 (mod. 2012)",
    rendement: true,
    recurrence: "periodique",
    frequenceMois: 12,
    parametres: [
      { code: "MES", nom: "Matières en suspension", unite: "mg/L", min: null, max: 30, ref: "Concentration maximale en sortie" },
      { code: "DBO5", nom: "DBO5", unite: "mg/L", min: null, max: 35, ref: "Concentration maximale en sortie" },
      { code: "DCO", nom: "DCO", unite: "mg/L", min: null, max: null, note: "Suivi indicatif" },
      { code: "NTK", nom: "Azote Kjeldahl", unite: "mg/L", min: null, max: null, note: "Suivi indicatif" },
      { code: "NH4", nom: "Ammonium (NH4+)", unite: "mg/L", min: null, max: null, note: "Suivi indicatif" },
      { code: "NO3", nom: "Nitrates (NO3-)", unite: "mg/L", min: null, max: null, note: "Suivi indicatif" },
      { code: "NGL", nom: "Azote global (calculé)", unite: "mg N/L", min: null, max: null, formule: "NTK + NO3*14/62 + NO2?*14/46", note: "Calculé : NTK + N-NO3 (+ N-NO2 si mesuré)" },
      { code: "PT", nom: "Phosphore total", unite: "mg/L", min: null, max: null, note: "Suivi indicatif" },
      { code: "PH", nom: "pH", unite: "", min: 6, max: 8.5, note: "Plage usuelle de bon fonctionnement" },
      { code: "TEMP", nom: "Température", unite: "°C", min: null, max: 25 }
    ]
  },
  {
    id: "collectif_rejet",
    coutIndicatif: 450,
    nom: "Eaux usées traitées — Assainissement collectif < 2 000 EH (phyto, petite station)",
    categorie: "eau",
    source: "Arrêté du 21 juillet 2015 modifié, annexe III (stations < 120 kg DBO5/j)",
    dateTexte: "2015-07-21 (mod. 2020)",
    rendement: true,
    recurrence: "periodique",
    frequenceMois: 24,
    parametres: [
      { code: "DBO5", nom: "DBO5", unite: "mg/L", min: null, max: 35, rendementMin: 60, logique: "ou", ref: "35 mg/L OU rendement ≥ 60 % (rédhibitoire 70 mg/L)" },
      { code: "DCO", nom: "DCO", unite: "mg/L", min: null, max: 200, rendementMin: 60, logique: "ou", ref: "200 mg/L OU rendement ≥ 60 % (rédhibitoire 400 mg/L)" },
      { code: "MES", nom: "Matières en suspension", unite: "mg/L", min: null, max: 85, rendementMin: 50, logique: "ou", ref: "Rendement ≥ 50 % (rédhibitoire 85 mg/L)" },
      { code: "NTK", nom: "Azote Kjeldahl", unite: "mg/L", min: null, max: null, note: "Seuils seulement si arrêté préfectoral" },
      { code: "NO3", nom: "Nitrates (NO3-)", unite: "mg/L", min: null, max: null, note: "Suivi indicatif" },
      { code: "NO2", nom: "Nitrites (NO2-)", unite: "mg/L", min: null, max: null, note: "Suivi indicatif" },
      { code: "NGL", nom: "Azote global", unite: "mg N/L", min: null, max: null, formule: "NTK + NO3*14/62 + NO2?*14/46", note: "Calculé : NTK + N-NO3 (+ N-NO2 si mesuré). Seuil seulement si arrêté préfectoral" },
      { code: "PT", nom: "Phosphore total", unite: "mg/L", min: null, max: null, note: "Seuils seulement si arrêté préfectoral" },
      { code: "PH", nom: "pH", unite: "", min: 6, max: 8.5, ref: "pH compris entre 6 et 8,5" },
      { code: "DEBIT", nom: "Débit journalier", unite: "m³/j", min: null, max: null, note: "Mesure par l'exploitant (comptage de bâchées, débitmètre)" },
      { code: "TEMP", nom: "Température", unite: "°C", min: null, max: 25, ref: "Température < 25 °C" }
    ]
  },
  {
    id: "eau_potable",
    coutIndicatif: 150,
    nom: "Eau destinée à la consommation — puits, forage, source privée",
    categorie: "eau",
    source: "Arrêté du 11 janvier 2007 modifié (limites et références de qualité), Code de la santé publique",
    dateTexte: "2007-01-11 (mod. 2022-2023)",
    rendement: false,
    recurrence: "periodique",
    frequenceMois: 12,
    parametres: [
      { code: "ECOLI", nom: "Escherichia coli", unite: "UFC/100 mL", min: null, max: 0, ref: "Limite de qualité" },
      { code: "ENTERO", nom: "Entérocoques intestinaux", unite: "UFC/100 mL", min: null, max: 0, ref: "Limite de qualité" },
      { code: "COLI", nom: "Bactéries coliformes", unite: "UFC/100 mL", min: null, max: 0, ref: "Référence de qualité" },
      { code: "NO3", nom: "Nitrates", unite: "mg/L", min: null, max: 50, ref: "Limite de qualité" },
      { code: "NO2", nom: "Nitrites", unite: "mg/L", min: null, max: 0.5, ref: "Limite de qualité (robinet)" },
      { code: "NH4", nom: "Ammonium", unite: "mg/L", min: null, max: 0.1, ref: "Référence de qualité" },
      { code: "PH", nom: "pH", unite: "", min: 6.5, max: 9, ref: "Référence de qualité" },
      { code: "COND", nom: "Conductivité à 25 °C", unite: "µS/cm", min: 200, max: 1100, ref: "Référence de qualité" },
      { code: "TURB", nom: "Turbidité", unite: "NFU", min: null, max: 2, ref: "Référence de qualité (robinet)" },
      { code: "CL", nom: "Chlorures", unite: "mg/L", min: null, max: 250, ref: "Référence de qualité" },
      { code: "SO4", nom: "Sulfates", unite: "mg/L", min: null, max: 250, ref: "Référence de qualité" },
      { code: "F", nom: "Fluorures", unite: "mg/L", min: null, max: 1.5, ref: "Limite de qualité" },
      { code: "FE", nom: "Fer total", unite: "µg/L", min: null, max: 200, ref: "Référence de qualité" },
      { code: "MN", nom: "Manganèse", unite: "µg/L", min: null, max: 50, ref: "Référence de qualité" },
      { code: "AL", nom: "Aluminium", unite: "µg/L", min: null, max: 200, ref: "Référence de qualité" },
      { code: "AS", nom: "Arsenic", unite: "µg/L", min: null, max: 10, ref: "Limite de qualité" },
      { code: "PB", nom: "Plomb", unite: "µg/L", min: null, max: 10, ref: "Limite de qualité" },
      { code: "CD", nom: "Cadmium", unite: "µg/L", min: null, max: 5, ref: "Limite de qualité" },
      { code: "NI", nom: "Nickel", unite: "µg/L", min: null, max: 20, ref: "Limite de qualité" },
      { code: "CU", nom: "Cuivre", unite: "mg/L", min: null, max: 2, ref: "Limite de qualité" },
      { code: "CR", nom: "Chrome total", unite: "µg/L", min: null, max: 50, ref: "Limite de qualité (25 µg/L à terme)" },
      { code: "SB", nom: "Antimoine", unite: "µg/L", min: null, max: 10, ref: "Limite de qualité" },
      { code: "SE", nom: "Sélénium", unite: "µg/L", min: null, max: 20, ref: "Limite de qualité" },
      { code: "PEST", nom: "Pesticides (par substance)", unite: "µg/L", min: null, max: 0.1, ref: "Limite de qualité" },
      { code: "PESTT", nom: "Pesticides (total)", unite: "µg/L", min: null, max: 0.5, ref: "Limite de qualité" },
      { code: "COT", nom: "Carbone organique total", unite: "mg/L", min: null, max: 2, ref: "Référence de qualité" }
    ]
  },
  {
    id: "baignade",
    coutIndicatif: 60,
    nom: "Bassin de baignade (eau douce)",
    categorie: "eau",
    source: "Directive 2006/7/CE et Code de la santé publique (seuils « bonne qualité », indicatifs sur prélèvement unitaire)",
    dateTexte: "2006-02-15",
    rendement: false,
    recurrence: "saisonnier",
    frequenceMois: 1,
    saison: { debut: 5, fin: 9 },
    parametres: [
      { code: "ECOLI", nom: "Escherichia coli", unite: "UFC/100 mL", min: null, max: 1000, ref: "Bonne qualité (eaux intérieures)" },
      { code: "ENTERO", nom: "Entérocoques intestinaux", unite: "UFC/100 mL", min: null, max: 400, ref: "Bonne qualité (eaux intérieures)" },
      { code: "PH", nom: "pH", unite: "", min: 6, max: 9 },
      { code: "TRANSP", nom: "Transparence", unite: "m", min: 1, max: null, note: "Indicatif" },
      { code: "CYANO", nom: "Cyanobactéries", unite: "cellules/mL", min: null, max: 20000, note: "Seuil de vigilance indicatif" },
      { code: "PT", nom: "Phosphore total", unite: "mg/L", min: null, max: 0.01, note: "Bassin biologique : objectif < 0,01 mg/L (indicatif)" },
      { code: "TEMP", nom: "Température", unite: "°C", min: null, max: null }
    ]
  },
  {
    id: "bon_etat",
    coutIndicatif: 120,
    nom: "Bassin d'agrément, mare, eaux pluviales — bon état écologique (indicatif)",
    categorie: "eau",
    source: "Arrêté du 25 janvier 2010 modifié (bon état des eaux de surface) — utilisé comme repère",
    dateTexte: "2010-01-25 (mod. 2018)",
    rendement: false,
    recurrence: "periodique",
    frequenceMois: 3,
    parametres: [
      { code: "O2", nom: "Oxygène dissous", unite: "mg/L", min: 6, max: null, ref: "Bon état" },
      { code: "SATO2", nom: "Saturation en O2", unite: "%", min: 70, max: null, ref: "Bon état" },
      { code: "DBO5", nom: "DBO5", unite: "mg/L", min: null, max: 6, ref: "Bon état" },
      { code: "NH4", nom: "Ammonium", unite: "mg/L", min: null, max: 0.5, ref: "Bon état" },
      { code: "NO2", nom: "Nitrites", unite: "mg/L", min: null, max: 0.3, ref: "Bon état" },
      { code: "NO3", nom: "Nitrates", unite: "mg/L", min: null, max: 50, ref: "Bon état" },
      { code: "PO4", nom: "Orthophosphates", unite: "mg/L", min: null, max: 0.5, ref: "Bon état" },
      { code: "PT", nom: "Phosphore total", unite: "mg/L", min: null, max: 0.2, ref: "Bon état" },
      { code: "PH", nom: "pH", unite: "", min: 6, max: 9, ref: "Bon état" },
      { code: "MES", nom: "Matières en suspension", unite: "mg/L", min: null, max: 35, note: "Repère pour rejet pluvial" },
      { code: "HCT", nom: "Hydrocarbures totaux", unite: "mg/L", min: null, max: 5, note: "Repère usuel en sortie de séparateur" }
    ]
  },
  {
    id: "sol_agro",
    coutIndicatif: 60,
    nom: "Sol — analyse agronomique (plantations, filtres plantés, espaces verts)",
    categorie: "sol",
    source: "Pas de norme réglementaire — plages agronomiques usuelles (indicatives)",
    dateTexte: "",
    rendement: false,
    recurrence: "periodique",
    frequenceMois: 48,
    parametres: [
      { code: "PH", nom: "pH eau", unite: "", min: 5.5, max: 8.0 },
      { code: "MO", nom: "Matière organique", unite: "%", min: 2, max: 5 },
      { code: "CN", nom: "Rapport C/N", unite: "", min: 8, max: 12 },
      { code: "CEC", nom: "CEC", unite: "cmol+/kg", min: 10, max: 25 },
      { code: "P2O5", nom: "Phosphore (P2O5 Olsen)", unite: "g/kg", min: 0.03, max: 0.15 },
      { code: "K2O", nom: "Potassium échangeable (K2O)", unite: "g/kg", min: 0.1, max: 0.3 },
      { code: "MGO", nom: "Magnésium échangeable (MgO)", unite: "g/kg", min: 0.1, max: 0.3 },
      { code: "CACO3", nom: "Calcaire total", unite: "%", min: null, max: null },
      { code: "ARG", nom: "Argile", unite: "%", min: null, max: null, note: "Texture" },
      { code: "LIM", nom: "Limons", unite: "%", min: null, max: null, note: "Texture" },
      { code: "SAB", nom: "Sables", unite: "%", min: null, max: null, note: "Texture" }
    ]
  },
  {
    id: "sol_etm",
    coutIndicatif: 90,
    nom: "Sol — éléments traces métalliques (valeurs limites)",
    categorie: "sol",
    source: "Arrêté du 8 janvier 1998 (valeurs limites en ETM dans les sols, mg/kg MS)",
    dateTexte: "1998-01-08",
    rendement: false,
    recurrence: "periodique",
    frequenceMois: 60,
    parametres: [
      { code: "CD", nom: "Cadmium", unite: "mg/kg MS", min: null, max: 2 },
      { code: "CR", nom: "Chrome", unite: "mg/kg MS", min: null, max: 150 },
      { code: "CU", nom: "Cuivre", unite: "mg/kg MS", min: null, max: 100 },
      { code: "HG", nom: "Mercure", unite: "mg/kg MS", min: null, max: 1 },
      { code: "NI", nom: "Nickel", unite: "mg/kg MS", min: null, max: 50 },
      { code: "PB", nom: "Plomb", unite: "mg/kg MS", min: null, max: 100 },
      { code: "ZN", nom: "Zinc", unite: "mg/kg MS", min: null, max: 300 },
      { code: "AS", nom: "Arsenic", unite: "mg/kg MS", min: null, max: null, note: "Comparer au fond géochimique local" }
    ]
  },
  {
    id: "terres_isdi",
    coutIndicatif: 250,
    nom: "Terres excavées — acceptation en ISDI (déchets inertes)",
    categorie: "sol",
    source: "Arrêté du 12 décembre 2014, annexe II (lixiviation L/S = 10 L/kg et contenu total)",
    dateTexte: "2014-12-12",
    rendement: false,
    recurrence: "ponctuel",
    frequenceMois: null,
    parametres: [
      { code: "L_AS", nom: "Arsenic (éluat)", unite: "mg/kg MS", min: null, max: 0.5 },
      { code: "L_BA", nom: "Baryum (éluat)", unite: "mg/kg MS", min: null, max: 20 },
      { code: "L_CD", nom: "Cadmium (éluat)", unite: "mg/kg MS", min: null, max: 0.04 },
      { code: "L_CR", nom: "Chrome total (éluat)", unite: "mg/kg MS", min: null, max: 0.5 },
      { code: "L_CU", nom: "Cuivre (éluat)", unite: "mg/kg MS", min: null, max: 2 },
      { code: "L_HG", nom: "Mercure (éluat)", unite: "mg/kg MS", min: null, max: 0.01 },
      { code: "L_MO", nom: "Molybdène (éluat)", unite: "mg/kg MS", min: null, max: 0.5 },
      { code: "L_NI", nom: "Nickel (éluat)", unite: "mg/kg MS", min: null, max: 0.4 },
      { code: "L_PB", nom: "Plomb (éluat)", unite: "mg/kg MS", min: null, max: 0.5 },
      { code: "L_SB", nom: "Antimoine (éluat)", unite: "mg/kg MS", min: null, max: 0.06 },
      { code: "L_SE", nom: "Sélénium (éluat)", unite: "mg/kg MS", min: null, max: 0.1 },
      { code: "L_ZN", nom: "Zinc (éluat)", unite: "mg/kg MS", min: null, max: 4 },
      { code: "L_CL", nom: "Chlorures (éluat)", unite: "mg/kg MS", min: null, max: 800 },
      { code: "L_F", nom: "Fluorures (éluat)", unite: "mg/kg MS", min: null, max: 10 },
      { code: "L_SO4", nom: "Sulfates (éluat)", unite: "mg/kg MS", min: null, max: 1000 },
      { code: "L_PHEN", nom: "Indice phénols (éluat)", unite: "mg/kg MS", min: null, max: 1 },
      { code: "L_COT", nom: "COT (éluat)", unite: "mg/kg MS", min: null, max: 500 },
      { code: "L_FS", nom: "Fraction soluble", unite: "mg/kg MS", min: null, max: 4000 },
      { code: "COT", nom: "COT (contenu total)", unite: "mg/kg MS", min: null, max: 30000 },
      { code: "BTEX", nom: "BTEX", unite: "mg/kg MS", min: null, max: 6 },
      { code: "PCB", nom: "PCB (7 congénères)", unite: "mg/kg MS", min: null, max: 1 },
      { code: "HCT", nom: "Hydrocarbures C10-C40", unite: "mg/kg MS", min: null, max: 500 },
      { code: "HAP", nom: "HAP (16)", unite: "mg/kg MS", min: null, max: 50 }
    ]
  }
];

// Types d'ouvrage, profils proposés et règles de périodicité par défaut.
// premierDelaiMois : délai après la mise en service pour la 1re analyse.
// frequences : profilId -> mois (remplace la fréquence du profil pour ce type d'ouvrage).
// parEH : paliers selon la taille (EH) — le premier palier dont ehMax >= EH s'applique.
const TYPES_OUVRAGE_DEFAUT = [
  {
    id: "phyto_anc", nom: "Phyto-épuration — ANC (≤ 20 EH)", estPhyto: true,
    profils: ["anc_rejet", "sol_agro"], premierDelaiMois: 6,
    frequences: { anc_rejet: 12 },
    spanc: true, spancAnsDefaut: 10,
    note: "Pas d'analyse réglementaire obligatoire : suivi recommandé (démarrage puis annuel). Contrôle SPANC périodique selon la commune (10 ans max)."
  },
  {
    id: "phyto_collectif", nom: "Phyto-épuration — collectif (> 20 EH)", estPhyto: true,
    profils: ["collectif_rejet", "sol_agro"], premierDelaiMois: 6,
    frequences: {},
    parEH: [ { ehMax: 499, mois: 24 }, { ehMax: 999, mois: 12 }, { ehMax: 2000, mois: 6 } ],
    note: "Bilans d'autosurveillance selon la taille (arrêté du 21/07/2015). À confirmer avec le service police de l'eau et l'arrêté préfectoral."
  },
  {
    id: "station", nom: "Petite station d'épuration (autre filière)", estPhyto: false,
    profils: ["collectif_rejet"], premierDelaiMois: 6, frequences: {},
    parEH: [ { ehMax: 499, mois: 24 }, { ehMax: 999, mois: 12 }, { ehMax: 2000, mois: 6 } ],
    note: "Même logique que le collectif phyto."
  },
  {
    id: "puits", nom: "Puits / forage / source", estPhyto: false,
    profils: ["eau_potable"], premierDelaiMois: 0, frequences: { eau_potable: 12 },
    note: "Analyse annuelle recommandée pour un usage domestique."
  },
  {
    id: "baignade", nom: "Bassin de baignade", estPhyto: false,
    profils: ["baignade"], premierDelaiMois: 0, frequences: { baignade: 1 },
    note: "Prélèvements mensuels pendant la saison (mai → septembre), rien l'hiver."
  },
  {
    id: "bassin", nom: "Bassin d'agrément / mare", estPhyto: false,
    profils: ["bon_etat"], premierDelaiMois: 3, frequences: { bon_etat: 3 },
    note: "Suivi trimestriel indicatif."
  },
  {
    id: "pluvial", nom: "Bassin d'eaux pluviales / noue", estPhyto: false,
    profils: ["bon_etat"], premierDelaiMois: 3, frequences: { bon_etat: 3 },
    note: "Suivi trimestriel indicatif (ou selon dossier loi sur l'eau)."
  },
  {
    id: "amenagement", nom: "Aménagement extérieur / espaces verts", estPhyto: false,
    profils: ["sol_agro", "sol_etm"], premierDelaiMois: 0, frequences: { sol_agro: 48 },
    note: "Analyse de sol tous les 3 à 5 ans."
  },
  {
    id: "terrassement", nom: "Terrassement / terres excavées", estPhyto: false,
    profils: ["terres_isdi", "sol_etm"], premierDelaiMois: 0, frequences: {},
    note: "Analyse ponctuelle avant chaque évacuation (renseigner la date d'évacuation prévue sur le point)."
  },
  {
    id: "autre", nom: "Autre ouvrage", estPhyto: false,
    profils: [], premierDelaiMois: 0, frequences: {},
    note: "Fréquence du profil d'analyse."
  }
];

const REGLAGES_DEFAUT = {
  seuilOrangePct: 10,       // « proche du seuil » si à moins de x % de la limite
  alerteJours: 30,          // orange à J-30
  contreDelaiJours: 21,     // contre-analyse sous 3 semaines après un hors-norme
  nbConformesEspacement: 3, // proposer d'espacer après 3 campagnes conformes
  delaiEvacuationJours: 15, // terres excavées : analyse 15 j avant l'évacuation
  geminiKey: "",
  geminiModel: "gemini-2.5-flash",
  iaGlobale: true,
  entreprise: "Compagnie des Forestiers — Secteur Ressource en eau",
  adresseEntreprise: "",
  depart: { nom: "", lat: "", lon: "" }, // point de départ des tournées (dépôt)
  volumeEH: 150,          // litres par équivalent-habitant et par jour (charge hydraulique)
  gDBO5EH: 60,            // g de DBO5 par EH et par jour (définition réglementaire de l'EH)
  forfaitPrelevement: 0,  // € HT par visite de prélèvement (pour le contrat de suivi)
  delaiResultatsJours: 15 // alerte si les résultats ne sont pas reçus après ce délai
};


// ------------------------------------------------------------------
// Agréments et accréditations
// ------------------------------------------------------------------
const AGREMENTS = [
  { id: "eau_env", nom: "Agrément « eau et milieux aquatiques »", court: "Agréé eau (environnement)", delivrePar: "Ministère chargé de l'environnement (instruction OFB), liste sur LABEAU",
    lien: "http://www.labeau.ecologie.gouv.fr", dureeMois: 24, note: "Délivré pour 2 ans maximum, par couple paramètre / matrice. Suppose l'accréditation COFRAC NF EN ISO/CEI 17025." },
  { id: "eau_sante", nom: "Agrément « eaux » du contrôle sanitaire", court: "Agréé eaux santé (ANSES)", delivrePar: "ANSES depuis le 1er mars 2021 (physico-chimie et microbiologie)",
    lien: "https://agrement-eaux-sante.anses.fr", dureeMois: 24, note: "Pour l'eau destinée à la consommation humaine. La radioactivité reste agréée par le ministère de la Santé." },
  { id: "cofrac", nom: "Accréditation COFRAC NF EN ISO/CEI 17025", court: "Accrédité COFRAC", delivrePar: "COFRAC (ou organisme européen équivalent)",
    lien: "https://www.cofrac.fr", dureeMois: 12, note: "Vérifie que la portée d'accréditation couvre bien le paramètre et la matrice (eau usée, eau propre, sol…)." },
  { id: "ssp", nom: "Certification sites et sols pollués NF X31-620", court: "Certifié SSP (LNE)", delivrePar: "LNE — bureaux d'études certifiés",
    lien: "https://www.lne.fr", dureeMois: 12, note: "Domaines A et D exigés pour délivrer l'attestation ATTES (projet en SIS, changement d'usage d'un ancien site ICPE)." }
];

// Exigences par type d'analyse : qui peut prélever / mesurer / analyser.
// niveau : "agree" (laboratoire agréé obligatoire), "recommande" (labo conseillé), "libre"
// terrain : codes de paramètres que l'entreprise peut mesurer elle-même sur place
const EXIGENCES_DEFAUT = {
  anc_rejet: { niveau: "recommande", agrements: ["cofrac"], terrain: ["PH", "TEMP"],
    texte: "Aucun laboratoire agréé n'est imposé pour le suivi d'une installation ANC ≤ 20 EH. Pour que les résultats fassent foi (client, SPANC, litige), passer par un laboratoire accrédité COFRAC. Le pH et la température peuvent être mesurés sur place.",
    source: "Arrêté du 7 septembre 2009 modifié — contrôle par le SPANC (arrêté du 27 avril 2012)" },
  collectif_rejet: { niveau: "agree", agrements: ["eau_env"], terrain: ["PH", "TEMP", "DEBIT"],
    texte: "Autosurveillance : les analyses doivent être faites par un laboratoire agréé au titre du code de l'environnement. Seuls le débit, la température et le pH peuvent être mesurés par l'exploitant. Un laboratoire non agréé doit faire chaque année un exercice d'intercalibration avec un laboratoire agréé.",
    source: "Arrêté du 21 juillet 2015 modifié, article 17 IV", lien: "https://www.legifrance.gouv.fr/loda/article_lc/LEGIARTI000042419251" },
  eau_potable: { niveau: "agree", agrements: ["eau_sante"], terrain: ["PH", "TEMP", "COND"],
    texte: "Pour prouver la potabilité (mise en service d'un puits utilisé pour boire, location, vente, accueil du public), l'analyse doit être faite par un laboratoire agréé par l'ANSES. Les mesures de terrain (pH, température, conductivité) servent seulement d'indication.",
    source: "Code de la santé publique — agrément ANSES depuis le 1er mars 2021", lien: "https://agrement-eaux-sante.anses.fr" },
  baignade: { niveau: "recommande", agrements: ["eau_sante", "cofrac"], terrain: ["PH", "TEMP", "TRANSP"],
    texte: "Bassin ouvert au public : contrôle sanitaire organisé par l'ARS avec un laboratoire agréé. Bassin privé : pas d'obligation, mais la bactériologie (E. coli, entérocoques) doit être faite par un laboratoire. pH, température et transparence se mesurent sur place.",
    source: "Directive 2006/7/CE — Code de la santé publique (eaux de baignade)" },
  bon_etat: { niveau: "libre", agrements: ["eau_env", "cofrac"], terrain: ["O2", "SATO2", "PH", "TEMP"],
    texte: "Pas d'obligation, sauf si l'arrêté ou le dossier loi sur l'eau du bassin impose un suivi (dans ce cas, laboratoire agréé). Oxygène, pH et température se mesurent sur place avec une sonde étalonnée ; les nutriments et hydrocarbures se font en laboratoire.",
    source: "Arrêté du 25 janvier 2010 (repère) — prescriptions du dossier loi sur l'eau" },
  sol_agro: { niveau: "libre", agrements: ["cofrac"], terrain: [],
    texte: "Pas d'obligation. Faire analyser par un laboratoire d'analyses agronomiques, de préférence accrédité COFRAC. Le prélèvement (plusieurs carottages mélangés) peut être fait par l'entreprise.",
    source: "Usage professionnel" },
  sol_etm: { niveau: "recommande", agrements: ["cofrac"], terrain: [],
    texte: "Analyses en laboratoire uniquement. Laboratoire accrédité COFRAC conseillé, et obligatoire en pratique si les résultats servent à un plan d'épandage ou à un dossier administratif.",
    source: "Arrêté du 8 janvier 1998" },
  terres_isdi: { niveau: "recommande", agrements: ["cofrac", "ssp"], terrain: [],
    texte: "Analyses en laboratoire (accrédité COFRAC conseillé, souvent exigé par l'exploitant de l'ISDI pour l'acceptation préalable). Si le terrain est en secteur d'information sur les sols (SIS) ou est un ancien site industriel avec changement d'usage, l'attestation ATTES doit être faite par un bureau d'études certifié NF X31-620 (domaines A et D).",
    source: "Arrêté du 12 décembre 2014 — code de l'environnement (sites et sols pollués)" }
};

// Annuaire de départ : organismes officiels et laboratoires connus de la région.
// Les agréments des laboratoires sont à vérifier sur les sites officiels (bouton « Vérifier »).
const ORGANISMES_DEFAUT = [
  { id: "org_labeau", nom: "LABEAU — laboratoires agréés eau", type: "officiel", role: "Liste officielle des laboratoires agréés pour les analyses dans le domaine de l'eau et des milieux aquatiques (eaux usées, rejets, milieux).", site: "http://www.labeau.ecologie.gouv.fr", agrements: [], domaines: ["collectif_rejet", "bon_etat"] },
  { id: "org_anses", nom: "ANSES — Agrément eaux santé", type: "officiel", role: "Liste des laboratoires agréés pour le contrôle sanitaire des eaux (eau potable, baignade).", site: "https://agrement-eaux-sante.anses.fr", agrements: [], domaines: ["eau_potable", "baignade"] },
  { id: "org_cofrac", nom: "COFRAC", type: "officiel", role: "Accrédite les laboratoires (NF EN ISO/CEI 17025). Le site permet de vérifier la portée d'accréditation d'un laboratoire.", site: "https://www.cofrac.fr", agrements: [], domaines: [] },
  { id: "org_lne", nom: "LNE — bureaux certifiés sites et sols pollués", type: "officiel", role: "Liste des bureaux d'études certifiés NF X31-620 (attestation ATTES, diagnostics de pollution).", site: "https://www.lne.fr", agrements: [], domaines: ["terres_isdi"] },
  { id: "org_ars", nom: "ARS Provence-Alpes-Côte d'Azur", type: "officiel", role: "Contrôle sanitaire de l'eau potable et des eaux de baignade ouvertes au public, avis sur les captages privés.", site: "https://www.paca.ars.sante.fr", agrements: [], domaines: ["eau_potable", "baignade"] },
  { id: "org_ddt", nom: "DDT(M) — service police de l'eau", type: "officiel", role: "Reçoit l'autosurveillance des stations collectives, instruit les dossiers loi sur l'eau, contrôle la conformité.", site: "", agrements: [], domaines: ["collectif_rejet", "bon_etat"] },
  { id: "org_spanc", nom: "SPANC de la commune", type: "officiel", role: "Contrôle les installations d'assainissement non collectif (conception, bonne exécution, bon fonctionnement).", site: "", agrements: [], domaines: ["anc_rejet"] },
  { id: "org_rmc", nom: "Agence de l'eau Rhône Méditerranée Corse", type: "officiel", role: "Aides financières, données d'autosurveillance, prescriptions techniques d'autosurveillance.", site: "https://www.eaurmc.fr", agrements: [], domaines: ["collectif_rejet"] },
  { id: "org_lda13", nom: "Laboratoire Départemental d'Analyses des Bouches-du-Rhône (LDA13)", type: "labo", role: "Laboratoire public. Accrédité COFRAC ; réalise notamment des analyses de potabilité et le contrôle sanitaire des eaux de baignade.", site: "", agrements: [{ id: "cofrac", numero: "", dateVerif: "" }], domaines: ["eau_potable", "baignade"], aVerifier: true },
  { id: "org_eurofins", nom: "Eurofins (réseau de laboratoires)", type: "labo", role: "Réseau national : eaux usées, eaux propres, sols et terres excavées (offres ISDI).", site: "https://www.eurofins.fr", agrements: [], domaines: ["collectif_rejet", "anc_rejet", "eau_potable", "terres_isdi", "sol_etm"], aVerifier: true },
  { id: "org_carso", nom: "CARSO — Laboratoire Santé Environnement Hygiène de Lyon", type: "labo", role: "Laboratoire privé : eaux, environnement, échanges de données au format EDILABO.", site: "", agrements: [], domaines: ["collectif_rejet", "eau_potable", "bon_etat"], aVerifier: true }
];

// Mesures que l'entreprise peut faire elle-même, et le matériel conseillé
const MATERIEL_TERRAIN = [
  { code: "PH", nom: "pH", materiel: "pH-mètre de terrain avec sonde, étalonné avec 2 solutions tampons (pH 4 et 7) avant chaque tournée" },
  { code: "TEMP", nom: "Température", materiel: "Sonde du pH-mètre ou thermomètre étalonné" },
  { code: "COND", nom: "Conductivité", materiel: "Conductimètre avec correction à 25 °C, étalonné avec une solution étalon" },
  { code: "O2", nom: "Oxygène dissous", materiel: "Oxymètre à sonde optique (luminescente), mesure dans le bassin, à 30 cm de profondeur" },
  { code: "SATO2", nom: "Saturation en oxygène", materiel: "Même oxymètre (calcul automatique avec la température)" },
  { code: "TRANSP", nom: "Transparence", materiel: "Disque de Secchi" },
  { code: "DEBIT", nom: "Débit", materiel: "Comptage de bâchées, seau gradué et chronomètre, ou débitmètre" }
];

// ------------------------------------------------------------------
// Flacons : famille de flaconnage selon le paramètre (pour étiquettes, bordereau, bon de commande)
// ------------------------------------------------------------------
const FAMILLES_FLACONS = {
  bacterio: { nom: "Bactériologie", flacon: "Flacon stérile 500 mL", conservation: "Glacière 4 °C, au labo sous 24 h (idéalement 8 h)", codes: ["ECOLI", "ENTERO", "COLI"] },
  physico: { nom: "Physico-chimie", flacon: "Flacon plastique 1 L", conservation: "Glacière 4 °C, au labo sous 24 h", codes: ["DBO5", "DCO", "MES", "NTK", "NH4", "NO3", "NO2", "PT", "PO4", "COND", "TURB", "CL", "SO4", "F", "COT", "O2"] },
  metaux: { nom: "Métaux", flacon: "Flacon plastique acidifié (fourni par le labo)", conservation: "4 °C, jusqu'à 1 mois", codes: ["AS", "PB", "CD", "NI", "CU", "CR", "SB", "SE", "FE", "MN", "AL", "HG", "ZN"] },
  organiques: { nom: "Micropolluants organiques", flacon: "Flacon verre ambré 1 L", conservation: "4 °C, à l'abri de la lumière", codes: ["PEST", "PESTT", "HCT", "HAP", "BTEX", "PCB"] },
  cyano: { nom: "Cyanobactéries", flacon: "Flacon 250 mL + lugol", conservation: "4 °C, à l'obscurité", codes: ["CYANO"] },
  sol: { nom: "Échantillon de sol", flacon: "Sachet ou bocal ~1 kg (bocal verre plein pour BTEX)", conservation: "Glacière 4 °C", codes: [] }
};

// Carnet d'entretien : types d'actes et d'événements (repris dans le cahier de vie)
const TYPES_JOURNAL = [
  { id: "entretien", nom: "Entretien courant", section: "acte" },
  { id: "alternance", nom: "Alternance des casiers / lits", section: "acte" },
  { id: "faucardage", nom: "Faucardage / coupe des roseaux", section: "acte" },
  { id: "desherbage", nom: "Désherbage", section: "acte" },
  { id: "alimentation", nom: "Contrôle de l'alimentation (chasse, poste, bâchées)", section: "acte" },
  { id: "curage", nom: "Curage / vidange", section: "acte" },
  { id: "boues", nom: "Évacuation des boues ou matières de vidange", section: "boues" },
  { id: "visite", nom: "Visite / contrôle", section: "acte" },
  { id: "spanc", nom: "Contrôle SPANC ou police de l'eau", section: "acte" },
  { id: "incident", nom: "Incident / dysfonctionnement", section: "evenement" },
  { id: "panne", nom: "Panne", section: "evenement" },
  { id: "travaux", nom: "Travaux / modification", section: "travaux" },
  { id: "courrier", nom: "Courrier / compte rendu envoyé", section: "acte" },
  { id: "autre", nom: "Autre", section: "acte" }
];

// Programme d'exploitation conseillé (repère pour le cahier de vie — à adapter au guide de la filière)
const ENTRETIEN_CONSEILLE = {
  phyto: [
    ["Alternance des casiers / lits du 1er étage", "Selon le guide de la filière (souvent chaque semaine)"],
    ["Contrôle du dispositif d'alimentation (chasse, poste, répartition)", "Chaque visite"],
    ["Désherbage manuel", "1re et 2e année"],
    ["Faucardage des roseaux et évacuation", "1 fois par an (automne / hiver)"],
    ["Contrôle des regards, du rejet et de la sortie", "Chaque visite"],
    ["Curage des dépôts du 1er étage", "Selon la hauteur de dépôt (souvent 10 à 15 ans)"]
  ],
  station: [
    ["Contrôle du fonctionnement et des équipements", "Chaque semaine"],
    ["Extraction / évacuation des boues", "Selon le niveau de boues"],
    ["Bilan d'autosurveillance", "Selon la taille (voir périodicité)"]
  ],
  bassin: [
    ["Nettoyage des abords et des grilles", "Chaque mois en saison"],
    ["Entretien des plantes de la zone de régénération", "Printemps et automne"],
    ["Contrôle du fonctionnement de la filtration / pompes", "Chaque visite"]
  ]
};

for (const p of PROFILS_DEFAUT) if (EXIGENCES_DEFAUT[p.id]) p.exigence = JSON.parse(JSON.stringify(EXIGENCES_DEFAUT[p.id]));

if (typeof module !== "undefined") module.exports = { NORMES_VERSION, PROFILS_DEFAUT, TYPES_OUVRAGE_DEFAUT, REGLAGES_DEFAUT, AGREMENTS, EXIGENCES_DEFAUT, ORGANISMES_DEFAUT, MATERIEL_TERRAIN, FAMILLES_FLACONS, TYPES_JOURNAL, ENTRETIEN_CONSEILLE };
