/* Carnet de musculation
   Toutes les données restent dans le stockage local du téléphone (localStorage).
   Le programme de l'athlète arrive par son lien personnel (#p=...) : la partie après « # »
   n'est jamais envoyée au serveur. L'application ne fait aucune requête réseau vers l'extérieur
   (voir la Content-Security-Policy dans index.html). */
(function () {
"use strict";

var APP_VERSION = "1.35.0";
var KEY = "carnet-muscu:v1";

/* ================= Stockage local ================= */
function emptyData() { return { v: 1, actif: null, programmes: {}, liens: {}, seances: {}, pesees: {}, semaines: {}, vue: {}, profil: {}, brouillons: {} }; }
function normalize(d) {
  var e = emptyData();
  if (!d || typeof d !== "object") return e;
  Object.keys(e).forEach(function (k) { if (d[k] === undefined || d[k] === null) d[k] = e[k]; });
  return d;
}
var storageOK = true;
/* Copie de secours : dernier état lisible, dans une clé à part. Si les données ne se lisent plus, rien n'est écrit tant que l'utilisateur n'a pas choisi. */
var KEY_SEC = "carnet-muscu:secours", KEY_ABIME = "carnet-muscu:illisible", ABIME = null;
var D = (function () {
  var raw = null;
  try { raw = localStorage.getItem(KEY); } catch (err) { storageOK = false; return emptyData(); }
  if (!raw) return emptyData();
  try { var d = JSON.parse(raw); if (!d || typeof d !== "object" || Array.isArray(d)) throw new Error("illisible"); return normalize(d); }
  catch (err) { ABIME = raw; storageOK = false; return emptyData(); }
})();
var secoursJour = null;
function copieSecours() {
  if (ABIME !== null) return;
  try { var raw = localStorage.getItem(KEY), d = raw && JSON.parse(raw); if (!d || !d.seances || (!Object.keys(d.seances).length && !Object.keys(d.programmes || {}).length)) return; localStorage.setItem(KEY_SEC, JSON.stringify({ le: new Date().toISOString(), data: raw })); secoursJour = todayStr(); }
  catch (err) {}
}
function lireSecours() {
  try { var c = JSON.parse(localStorage.getItem(KEY_SEC)); return c && c.data ? { le: c.le, raw: c.data, data: normalize(JSON.parse(c.data)) } : null; } catch (err) { return null; }
}
var saveTimer = null;
function persistNow() {
  clearTimeout(saveTimer); saveTimer = null;
  if (ABIME !== null) return;
  if (secoursJour !== todayStr()) copieSecours();
  var txt = JSON.stringify(D);
  try {
    try { localStorage.setItem(KEY, txt); } catch (plein) { localStorage.removeItem(KEY_SEC); localStorage.removeItem(KEY_ABIME); localStorage.setItem(KEY, txt); }
    storageOK = true; setSaved("Enregistré");
  } catch (err) { storageOK = false; setSaved("Échec de l'enregistrement : exporte tes données"); }
}
function persist() { PLAN_CACHE = {}; setSaved("Enregistrement…"); clearTimeout(saveTimer); saveTimer = setTimeout(persistNow, 250); }
document.addEventListener("visibilitychange", function () { if (document.visibilityState === "hidden" && saveTimer) persistNow(); });
window.addEventListener("pagehide", function () { if (saveTimer) persistNow(); });
if (navigator.storage && navigator.storage.persist) { try { navigator.storage.persist(); } catch (err) {} }

/* ================= Utilitaires ================= */
function pad(n) { return String(n).padStart(2, "0"); }
function ymd(d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
function parse(s) { var a = s.split("-").map(Number); return new Date(a[0], a[1] - 1, a[2]); }
function addDays(s, n) { var d = parse(s); d.setDate(d.getDate() + n); return ymd(d); }
function diffDays(a, b) { return Math.round((parse(a) - parse(b)) / 86400000); }
function dow(s) { return (parse(s).getDay() + 6) % 7; }
function todayStr() { return ymd(new Date()); }
function fmtLong(s) { return parse(s).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" }); }
function fmtShort(s) { return parse(s).toLocaleDateString("fr-FR", { day: "numeric", month: "short" }); }
function fmtDayName(s) { return parse(s).toLocaleDateString("fr-FR", { weekday: "short" }).replace(".", ""); }
function toNum(v) { if (v === null || v === undefined || v === "") return null; var n = parseFloat(String(v).replace(",", ".")); return isFinite(n) ? n : null; }
function fmt(n, d) { if (n === null || n === undefined || !isFinite(n)) return "–"; return n.toLocaleString("fr-FR", { maximumFractionDigits: d === undefined ? 1 : d }); }
function roundTo(x, step) { return Math.round(x / step) * step; }
function esc(s) { return String(s === undefined || s === null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
function e1rm(load, reps, rir) { return load * (1 + (reps + rir) / 30); }
function keysOf(o) { return o ? Object.keys(o) : []; }
function valuesOf(o) { return o ? Object.keys(o).map(function (k) { return o[k]; }) : []; }
function getPath(o, path) { return path.split(".").reduce(function (a, k) { return a && a[k] !== undefined ? a[k] : undefined; }, o); }
function setPath(o, path, v) {
  var ks = path.split("."), cur = o;
  ks.slice(0, -1).forEach(function (k) { if (typeof cur[k] !== "object" || cur[k] === null) cur[k] = {}; cur = cur[k]; });
  var last = ks[ks.length - 1];
  if (v === "" || v === null || v === undefined) {
    delete cur[last];
    /* une case vidée ne laisse pas de conteneur vide derrière elle (ex. sets.A1.0 = {}) */
    for (var i = ks.length - 2; i >= 0; i--) {
      var par = o; for (var j = 0; j < i; j++) par = par[ks[j]];
      var node = par[ks[i]];
      if (node && typeof node === "object" && !Array.isArray(node) && !keysOf(node).length) delete par[ks[i]]; else break;
    }
  } else cur[last] = v;
}

/* ================= Programme ================= */
var P = null;
function setActive() {
  P = D.actif && D.programmes[D.actif] ? D.programmes[D.actif] : null;
  if (P && !P.sessions.MENSU) P.sessions.MENSU = { kind: "mensu", name: "Mensurations", short: "Mensurations" };
}
var MESURES = [["epaules", "Tour d'épaules"], ["bras", "Tour de bras relâché"], ["poitrine", "Tour de poitrine"], ["taille", "Tour de taille"]];
var BUILTIN = { MENSU: { kind: "mensu", name: "Mensurations", short: "Mensurations" } };
function sessionDef(t) { var C = compProg(); return (P && P.sessions[t]) || BUILTIN[t] || (C && C.sessions[t]) || null; }
function sessionName(t, date) { var d = sessionDef(t); return t === "MENSU" && (!P || date !== P.debut) ? "Mensurations" : d ? d.name : t; }
setActive();

/* Séance libre (hors salle) : exercices courants, les mêmes pour tous les athlètes.
   per : charge notée pour un haltère ; bw : poids de corps (bwf : part du poids de corps comptée) ;
   time : exercice au temps (lest, durée, marge). Un exercice du programme rejoint la même courbe
   de progrès quand le programme lui donne le même code (champ « cat »). */
var CATALOGUE = [
  { g: "Poussée · pectoraux, épaules", ex: [
    { k: "dc-barre", n: "Développé couché, barre", gr: "push", mu: { pecs: 1, triceps: 0.5, epaules: 0.5 } },
    { k: "dc-halt", n: "Développé couché, haltères", per: true, gr: "push", mu: { pecs: 1, triceps: 0.5, epaules: 0.5 } },
    { k: "di-halt", n: "Développé incliné, haltères", per: true, gr: "push", mu: { pecs: 1, triceps: 0.5, epaules: 0.5 } },
    { k: "di-barre", n: "Développé incliné, barre", gr: "push", mu: { pecs: 1, epaules: 0.5, triceps: 0.5 } },
    { k: "dd-barre", n: "Développé décliné, barre", gr: "push", mu: { pecs: 1, triceps: 0.5 } },
    { k: "dc-smith", n: "Développé couché, Smith machine", gr: "push", mu: { pecs: 1, triceps: 0.5, epaules: 0.5 } },
    { k: "di-smith", n: "Développé incliné, Smith machine", gr: "push", mu: { pecs: 1, epaules: 0.5, triceps: 0.5 } },
    { k: "chest-disques", n: "Chest press, machine à disques", gr: "push", mu: { pecs: 1, triceps: 0.5, epaules: 0.5 } },
    { k: "chest-incl-disques", n: "Chest press incliné, machine à disques", gr: "push", mu: { pecs: 1, epaules: 0.5, triceps: 0.5 } },
    { k: "chest-decl-disques", n: "Chest press décliné, machine à disques", gr: "push", mu: { pecs: 1, triceps: 0.5 } },
    { k: "chest-guide", n: "Chest press, machine à charge guidée", gr: "push", mu: { pecs: 1, triceps: 0.5, epaules: 0.5 } },
    { k: "chest-incl-guide", n: "Chest press incliné, machine à charge guidée", gr: "push", mu: { pecs: 1, epaules: 0.5, triceps: 0.5 } },
    { k: "dm-barre", n: "Développé militaire, barre", gr: "push", mu: { epaules: 1, triceps: 0.5 } },
    { k: "dm-halt", n: "Développé militaire, haltères", per: true, gr: "push", mu: { epaules: 1, triceps: 0.5 } },
    { k: "dm-smith", n: "Développé militaire, Smith machine", gr: "push", mu: { epaules: 1, triceps: 0.5 } },
    { k: "shoulder-disques", n: "Shoulder press, machine à disques", gr: "push", mu: { epaules: 1, triceps: 0.5 } },
    { k: "shoulder-guide", n: "Shoulder press, machine à charge guidée", gr: "push", mu: { epaules: 1, triceps: 0.5 } },
    { k: "landmine", n: "Développé à la landmine, un bras", gr: "push", mu: { epaules: 1, pecs: 0.5, triceps: 0.5 } },
    { k: "dips", n: "Dips", bw: true, gr: "push", mu: { pecs: 1, triceps: 0.5, epaules: 0.5 } },
    { k: "dips-assist", n: "Dips assistés à la machine", gr: "push", mu: { pecs: 1, triceps: 0.5, epaules: 0.5 } },
    { k: "pompes", n: "Pompes", bw: true, bwf: 0.65, gr: "push", mu: { pecs: 1, triceps: 0.5, epaules: 0.5 } },
    { k: "pompes-table", n: "Pompes inclinées, mains sur une table", bw: true, bwf: 0.41, gr: "push", mu: { pecs: 1, triceps: 0.5, epaules: 0.5 } },
    { k: "pompes-genoux", n: "Pompes à genoux", bw: true, bwf: 0.49, gr: "push", mu: { pecs: 1, triceps: 0.5, epaules: 0.5 } },
    { k: "pompes-chaise", n: "Pompes inclinées, mains sur une chaise", bw: true, bwf: 0.55, gr: "push", mu: { pecs: 1, triceps: 0.5, epaules: 0.5 } },
    { k: "pompes-pieds", n: "Pompes pieds surélevés", bw: true, bwf: 0.7, gr: "push", mu: { pecs: 1, triceps: 0.5, epaules: 0.5 } },
    { k: "ecarte-poulie-haute", n: "Écarté à la poulie haute", gr: "push", mu: { pecs: 1 } },
    { k: "ecarte-poulie-mi", n: "Écarté à la poulie mi-hauteur", gr: "push", mu: { pecs: 1 } },
    { k: "ecarte-poulie-basse", n: "Écarté à la poulie basse", gr: "push", mu: { pecs: 1 } },
    { k: "pec-deck", n: "Pec deck", gr: "push", mu: { pecs: 1 } },
    { k: "el-lat", n: "Élévations latérales, haltères", per: true, gr: "push", mu: { epaules: 1 } },
    { k: "el-lat-poulie", n: "Élévation latérale à la poulie", gr: "push", mu: { epaules: 1 } },
    { k: "el-lat-machine", n: "Élévations latérales, machine", gr: "push", mu: { epaules: 1 } },
    { k: "el-front", n: "Élévations frontales, haltères", per: true, gr: "push", mu: { epaules: 1 } },
    { k: "pompes-serrees", n: "Pompes serrées", bw: true, bwf: 0.65, gr: "push", mu: { triceps: 1, pecs: 0.5 } }] },
  { g: "Tirage · dos", ex: [
    { k: "tractions", n: "Tractions, pronation", bw: true, gr: "pull", mu: { dorsal: 1, biceps: 0.5 } },
    { k: "tractions-neutre", n: "Tractions, prise neutre", bw: true, gr: "pull", mu: { dorsal: 1, biceps: 0.5 } },
    { k: "tractions-supi", n: "Tractions, supination", bw: true, gr: "pull", mu: { dorsal: 1, biceps: 1 } },
    { k: "tractions-assist", n: "Tractions assistées à la machine", gr: "pull", mu: { dorsal: 1, biceps: 0.5 } },
    { k: "row-inv", n: "Rowing inversé (australien)", bw: true, bwf: 0.6, gr: "pull", mu: { dorsal: 1, trapezes: 0.5, biceps: 0.5 } },
    { k: "tirage-vert-large", n: "Tirage vertical, prise large (pronation)", gr: "pull", mu: { dorsal: 1, biceps: 0.5 } },
    { k: "tirage-vert-serre", n: "Tirage vertical, prise serrée, barre en V", gr: "pull", mu: { dorsal: 1, biceps: 0.5 } },
    { k: "tirage-vert-supi", n: "Tirage vertical, supination", gr: "pull", mu: { dorsal: 1, biceps: 0.5 } },
    { k: "tirage-vert-1b", n: "Tirage vertical, un bras, poignée", gr: "pull", mu: { dorsal: 1, biceps: 0.5 } },
    { k: "tirage-vert-div", n: "Tirage vertical divergent (machine)", gr: "pull", mu: { dorsal: 1, biceps: 0.5 } },
    { k: "pullover-poulie", n: "Pull-over à la poulie, bras tendus", gr: "pull", mu: { dorsal: 1 } },
    { k: "tirage-horiz-serre", n: "Tirage horizontal à la poulie, prise serrée, barre en V", gr: "pull", mu: { dorsal: 1, trapezes: 0.5, biceps: 0.5 } },
    { k: "tirage-horiz-large", n: "Tirage horizontal à la poulie, prise large, barre droite", gr: "pull", mu: { trapezes: 1, epaules: 0.5, dorsal: 0.5, biceps: 0.5 } },
    { k: "tirage-horiz-1b", n: "Tirage horizontal à la poulie, un bras", gr: "pull", mu: { dorsal: 1, trapezes: 0.5, biceps: 0.5 } },
    { k: "row-barre", n: "Rowing, barre", gr: "pull", mu: { dorsal: 1, trapezes: 0.5, biceps: 0.5 } },
    { k: "row-1b", n: "Rowing un bras, haltère", gr: "pull", mu: { dorsal: 1, biceps: 0.5 } },
    { k: "tbar-poitrine", n: "Rowing T-bar, poitrine appuyée", gr: "pull", mu: { dorsal: 1, trapezes: 0.5, biceps: 0.5 } },
    { k: "row-machine-large", n: "Rowing assis machine à disques, prise large", gr: "pull", mu: { trapezes: 1, dorsal: 0.5, epaules: 0.5, biceps: 0.5 } },
    { k: "row-machine-serree", n: "Rowing assis machine à disques, prise serrée", gr: "pull", mu: { dorsal: 1, trapezes: 0.5, biceps: 0.5 } },
    { k: "row-guide-large", n: "Rowing assis machine à charge guidée, prise large", gr: "pull", mu: { trapezes: 1, dorsal: 0.5, epaules: 0.5, biceps: 0.5 } },
    { k: "row-guide-serree", n: "Rowing assis machine à charge guidée, prise serrée", gr: "pull", mu: { dorsal: 1, trapezes: 0.5, biceps: 0.5 } },
    { k: "row-div", n: "Rowing divergent (machine)", gr: "pull", mu: { dorsal: 1, trapezes: 0.5, biceps: 0.5 } },
    { k: "face-pull", n: "Face pull", gr: "pull", mu: { epaules: 1, trapezes: 0.5 } },
    { k: "oiseau", n: "Oiseau, haltères", per: true, gr: "pull", mu: { epaules: 1, trapezes: 0.5 } },
    { k: "oiseau-machine", n: "Oiseau à la machine (pec deck inversé)", gr: "pull", mu: { epaules: 1, trapezes: 0.5 } },
    { k: "shrug", n: "Haussements d'épaules (shrugs)", gr: "pull", mu: { trapezes: 1 } },
    { k: "ext-lombaire", n: "Extension lombaire, banc à 45°", mu: {} }] },
  { g: "Bras", ex: [
    { k: "curl-barre", n: "Curl biceps, barre", gr: "pull", mu: { biceps: 1 } },
    { k: "curl-halt", n: "Curl biceps, haltères", per: true, gr: "pull", mu: { biceps: 1 } },
    { k: "curl-incl", n: "Curl incliné, haltères", per: true, gr: "pull", mu: { biceps: 1 } },
    { k: "curl-marteau", n: "Curl marteau, haltères", per: true, gr: "pull", mu: { biceps: 1 } },
    { k: "ext-pb-corde", n: "Extension triceps vers le bas, corde", gr: "push", mu: { triceps: 1 } },
    { k: "ext-pb-v", n: "Extension triceps vers le bas, barre en V", gr: "push", mu: { triceps: 1 } },
    { k: "ext-pb-barre", n: "Extension triceps vers le bas, barre droite", gr: "push", mu: { triceps: 1 } },
    { k: "ext-pb-inv", n: "Extension triceps vers le bas, prise inversée", gr: "push", mu: { triceps: 1 } },
    { k: "ext-pb-1b", n: "Extension triceps vers le bas, un bras, poignée", gr: "push", mu: { triceps: 1 } },
    { k: "ext-pb-1b-nu", n: "Extension triceps vers le bas, un bras, sans poignée", gr: "push", mu: { triceps: 1 } },
    { k: "ext-pt-corde", n: "Extension triceps au-dessus de la tête, poulie, corde", gr: "push", mu: { triceps: 1 } },
    { k: "ext-pt-barre", n: "Extension triceps au-dessus de la tête, poulie, barre droite", gr: "push", mu: { triceps: 1 } },
    { k: "ext-pt-1b", n: "Extension triceps au-dessus de la tête, poulie, un bras", gr: "push", mu: { triceps: 1 } },
    { k: "ext-katana", n: "Extension triceps Katana, poulie", gr: "push", mu: { triceps: 1 } },
    { k: "kickback-poulie", n: "Kickback triceps, poulie", gr: "push", mu: { triceps: 1 } },
    { k: "ext-croisee", n: "Extension triceps croisée, poulie, un bras", gr: "push", mu: { triceps: 1 } },
    { k: "ext-banc-poulie", n: "Extension triceps allongé, poulie", gr: "push", mu: { triceps: 1 } },
    { k: "ext-halt", n: "Extension triceps, haltère", gr: "push", mu: { triceps: 1 } }] },
  { g: "Jambes", ex: [
    { k: "squat", n: "Squat", gr: "jambes", mu: { quadri: 1 } },
    { k: "front-squat", n: "Front squat, barre", gr: "jambes", mu: { quadri: 1 } },
    { k: "squat-halt", n: "Squat, haltères", per: true, gr: "jambes", mu: { quadri: 1 } },
    { k: "fentes", n: "Fentes avant", per: true, gr: "jambes", mu: { quadri: 1 } },
    { k: "hack-squat", n: "Hack squat", gr: "jambes", mu: { quadri: 1 } },
    { k: "pendulum-squat", n: "Pendulum squat", gr: "jambes", mu: { quadri: 1 } },
    { k: "presse-incl", n: "Presse inclinée", gr: "jambes", mu: { quadri: 1 } },
    { k: "presse-horiz", n: "Presse horizontale", gr: "jambes", mu: { quadri: 1 } },
    { k: "fente-bulg", n: "Fente bulgare", per: true, gr: "jambes", mu: { quadri: 1 } },
    { k: "sdtr-barre", n: "Soulevé de terre roumain, barre", gr: "jambes", mu: { ischios: 1 } },
    { k: "sdtr-halt", n: "Soulevé de terre roumain, haltères", per: true, gr: "jambes", mu: { ischios: 1 } },
    { k: "sdt-conv", n: "Soulevé de terre, barre", gr: "jambes", mu: { ischios: 1, quadri: 0.5, trapezes: 0.5 } },
    { k: "sdt-trap", n: "Soulevé de terre, trap bar", gr: "jambes", mu: { quadri: 1, ischios: 0.5, trapezes: 0.5 } },
    { k: "sdt-sumo", n: "Soulevé de terre sumo", gr: "jambes", mu: { quadri: 1, ischios: 0.5, trapezes: 0.5 } },
    { k: "hip-thrust", n: "Hip thrust", gr: "jambes", mu: { ischios: 0.5 } },
    { k: "leg-curl-assis", n: "Leg curl assis", gr: "jambes", mu: { ischios: 1 } },
    { k: "leg-curl-allonge", n: "Leg curl allongé", gr: "jambes", mu: { ischios: 1 } },
    { k: "mollets", n: "Mollets", gr: "jambes", mu: { mollets: 1 } },
    { k: "squat-pdc", n: "Squat au poids du corps", bw: true, gr: "jambes", mu: { quadri: 1 } },
    { k: "squat-lent", n: "Squat au poids du corps, descente en 4 s", bw: true, gr: "jambes", mu: { quadri: 1 } },
    { k: "squat-1j", n: "Squat sur une jambe vers une chaise", bw: true, gr: "jambes", mu: { quadri: 1 } },
    { k: "fentes-arr", n: "Fentes arrière", bw: true, gr: "jambes", mu: { quadri: 1 } },
    { k: "fente-bulg-pdc", n: "Fente bulgare au poids du corps", bw: true, gr: "jambes", mu: { quadri: 1 } },
    { k: "pont", n: "Pont fessier", bw: true, gr: "jambes", mu: { ischios: 0.5 } },
    { k: "pont-1j", n: "Pont fessier sur une jambe", bw: true, gr: "jambes", mu: { ischios: 0.5 } },
    { k: "superman", n: "Superman (extension du dos au sol)", bw: true, gr: "tronc", mu: {} },
    { k: "releve", n: "Relevés de jambes, suspendu", bw: true, gr: "tronc", mu: { abdos: 1 } },
    { k: "crunch", n: "Crunch", bw: true, gr: "tronc", mu: { abdos: 1 } }] },
  { g: "Au temps · durée au lieu des reps", ex: [
    { k: "gainage", n: "Gainage, planche", time: true, gr: "tronc", mu: { abdos: 1 } },
    { k: "gainage-lat", n: "Gainage latéral", time: true, gr: "tronc", mu: { abdos: 1 } },
    { k: "chaise", n: "Chaise contre un mur", time: true, gr: "jambes", mu: { quadri: 1 } }] },
  /* Retirés de la liste : gardés seulement pour afficher les séances déjà notées */
  { g: "", hidden: true, ex: [
    { k: "cou", n: "Cou, flexion et extension" },
    { k: "kb-swing", n: "Kettlebell swing", gr: "jambes", mu: { ischios: 1 } },
    { k: "suspension", n: "Suspension à la barre", time: true }] }
];
/* Reconnaissance d'un exercice de programme d'après son nom, quand le programme ne donne pas son code
   (programmes installés avant la bibliothèque). Mots cherchés dans le nom sans accents, dans l'ordre. */
var BANK_MATCH = [
  ["pompes-table", ["pompe", "table"]], ["pompes-genoux", ["pompe", "genou"]], ["pompes-chaise", ["pompe", "chaise"]], ["pompes-pieds", ["pompe", "pieds"]],
  ["squat-1j", ["squat", "une jambe"]], ["squat-lent", ["squat", "descente"]], ["squat-pdc", ["squat", "poids du corps"]], ["fente-bulg-pdc", ["fente bulgare", "poids du corps"]],
  ["fentes-arr", ["fentes arriere"]], ["pont-1j", ["pont fessier", "jambe"]], ["pont", ["pont fessier"]], ["crunch", ["crunch"]], ["chaise", ["chaise contre"]],
  ["oiseau-machine", ["oiseau", "machine"]], ["oiseau-machine", ["pec deck inverse"]], ["leg-curl-allonge", ["leg curl", "allonge"]], ["leg-curl", ["leg curl"]], ["pec-deck", ["pec deck"]], ["face-pull", ["face pull"]], ["hip-thrust", ["hip thrust"]],
  ["gainage-lat", ["gainage", "lateral"]], ["gainage", ["gainage"]],
  ["dc-smith", ["developpe couche", "smith"]], ["di-smith", ["developpe incline", "smith"]], ["dm-smith", ["developpe militaire", "smith"]],
  ["chest-incl-guide", ["chest press", "incline", "guidee"]], ["chest-incl-disques", ["chest press", "incline"]], ["chest-decl-disques", ["chest press", "decline"]], ["chest-guide", ["chest press", "guidee"]], ["chest-disques", ["chest press"]],
  ["shoulder-guide", ["shoulder press", "guidee"]], ["shoulder-disques", ["shoulder press"]], ["landmine", ["landmine"]], ["dips-assist", ["dips", "assist"]], ["el-lat-machine", ["elevation", "lateral", "machine"]], ["el-front", ["elevation", "frontale"]],
  ["dc-halt", ["developpe couche", "haltere"]], ["dc-barre", ["developpe couche"]], ["di-halt", ["developpe incline", "haltere"]], ["di-barre", ["developpe incline", "barre"]], ["dd-barre", ["developpe decline"]],
  ["dm-halt", ["developpe militaire", "haltere"]], ["dm-barre", ["developpe militaire"]], ["dips", ["dips"]], ["pompes-serrees", ["pompe", "serree"]], ["pompes", ["pompe"]],
  ["el-lat-poulie", ["elevation", "lateral", "poulie"]], ["el-lat", ["elevation", "lateral"]], ["ecarte-poulie-mi", ["ecarte", "poulie", "mi hauteur"]], ["ecarte-poulie-haute", ["ecarte", "poulie", "haute"]], ["ecarte-poulie-basse", ["ecarte", "poulie", "basse"]], ["ecarte-poulie", ["ecarte", "poulie"]],
  ["tirage-vert-div", ["tirage vertical", "divergent"]], ["tirage-vert-serre", ["tirage vertical", "serre"]], ["tirage-vert-serre", ["tirage vertical", "barre en v"]], ["tirage-vert-supi", ["tirage vertical", "supination"]], ["tirage-vert-1b", ["tirage vertical", "un bras"]], ["tirage-vert", ["tirage vertical"]],
  ["tirage-horiz-large", ["tirage horizontal", "large"]], ["tirage-horiz-1b", ["tirage horizontal", "un bras"]], ["tirage-horiz", ["tirage horizontal"]],
  ["row-div", ["rowing", "divergent"]], ["tbar-poitrine", ["t bar"]], ["pullover-poulie", ["pull over"]], ["pullover-poulie", ["pullover"]], ["shrug", ["shrug"]], ["shrug", ["haussement", "epaule"]], ["ext-lombaire", ["lombaire"]], ["tractions-assist", ["traction", "assist"]], ["row-guide-large", ["rowing", "charge guidee", "large"]], ["row-guide-serree", ["rowing", "charge guidee"]], ["row-machine-large", ["rowing", "machine", "large"]], ["row-machine-serree", ["rowing", "machine", "serre"]], ["row-machine-serree", ["rowing", "machine", "neutre"]], ["row-machine-disques", ["rowing", "machine"]], ["row-1b", ["rowing", "un bras"]], ["row-barre", ["rowing", "barre"]],
  ["tractions-neutre", ["traction", "neutre"]], ["tractions-supi", ["traction", "supination"]], ["tractions", ["traction"]], ["curl-marteau", ["curl", "marteau"]], ["curl-incl", ["curl", "incline"]], ["curl-halt", ["curl", "haltere"]], ["curl-barre", ["curl", "barre"]],
  ["ext-katana", ["katana"]], ["kickback-poulie", ["kickback", "poulie"]], ["ext-croisee", ["triceps", "croise"]], ["ext-banc-poulie", ["triceps", "allonge", "poulie"]],
  ["ext-pt-1b", ["triceps", "tete", "poulie", "un bras"]], ["ext-pt-corde", ["triceps", "tete", "corde"]], ["ext-pt-barre", ["triceps", "tete", "poulie", "barre"]],
  ["ext-pb-1b-nu", ["triceps", "un bras", "sans poignee"]], ["ext-pb-1b", ["triceps", "vers le bas", "un bras"]], ["ext-pb-inv", ["triceps", "vers le bas", "inverse"]], ["ext-pb-v", ["triceps", "barre en v"]], ["ext-pb-corde", ["triceps", "vers le bas", "corde"]], ["ext-pb-barre", ["triceps", "vers le bas", "barre"]],
  ["ext-halt", ["triceps", "tete", "haltere"]], ["ext-tete", ["extension", "triceps", "tete"]], ["ext-halt", ["extension", "triceps", "haltere"]], ["ext-poulie", ["extension", "triceps", "poulie"]],
  ["front-squat", ["front squat"]], ["front-squat", ["squat", "avant"]], ["squat-halt", ["squat", "haltere"]], ["squat", ["squat", "barre"]], ["hack-squat", ["hack"]], ["pendulum-squat", ["pendulum"]], ["presse-incl", ["presse inclinee"]], ["presse-horiz", ["presse horizontale"]], ["fente-bulg", ["fente bulgare"]], ["fentes", ["fentes avant"]],
  ["sdtr-halt", ["roumain", "haltere"]], ["sdtr-barre", ["roumain"]], ["sdt-trap", ["souleve de terre", "trap"]], ["sdt-trap", ["souleve de terre", "hex"]], ["sdt-sumo", ["souleve de terre", "sumo"]], ["sdt", ["souleve de terre"]], ["mollets", ["mollet"]]
];
var matchCache = {};
function bankMatch(name) {
  if (!name) return "";
  if (matchCache[name] !== undefined) return matchCache[name];
  var t = " " + String(name).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ") + " ", found = "";
  for (var i = 0; i < BANK_MATCH.length && !found; i++) if (BANK_MATCH[i][1].every(function (w) { return t.indexOf(w) >= 0; })) found = BANK_MATCH[i][0];
  matchCache[name] = found;
  return found;
}
/* Code de bibliothèque d'un exercice de programme : celui que le programme donne, sinon reconnu d'après le nom */
/* Code tel qu'il est enregistré (ancien code éventuel), puis code actuel de la bibliothèque */
function rawCat(e) { if (!e) return ""; if (e.cat && CAT[e.cat]) return e.cat; return bankMatch(e.name); }
function exCat(e) { return catK(rawCat(e)); }
function nomEx(e) { return e.name === "Leg curl" ? CAT["leg-curl"].n : e.name; }
/* Pictogrammes des exercices (générés, grille 48 × 48) */
var PICTO = {
  "dc-barre": "<polyline points=\"6,32 40,32\" class=\"e\" stroke-width=\"2.8\"/><polyline points=\"9,32 9,46\" class=\"e\" stroke-width=\"1.8\"/><polyline points=\"37,32 37,46\" class=\"e\" stroke-width=\"1.8\"/><circle cx=\"37\" cy=\"28.4\" r=\"3.4\" class=\"kf\"/><polyline points=\"32,30 16,30 8,27 10,46\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"32,30 32,22 32,15\" class=\"k\" stroke-width=\"3.2\"/><circle cx=\"32\" cy=\"14\" r=\"4.4\" class=\"e\" stroke-width=\"2.2\"/><circle cx=\"32\" cy=\"14\" r=\"1.1\" class=\"ef\"/>",
  "dc-halt": "<polyline points=\"6,32 40,32\" class=\"e\" stroke-width=\"2.8\"/><polyline points=\"9,32 9,46\" class=\"e\" stroke-width=\"1.8\"/><polyline points=\"37,32 37,46\" class=\"e\" stroke-width=\"1.8\"/><circle cx=\"37\" cy=\"28.4\" r=\"3.4\" class=\"kf\"/><polyline points=\"32,30 16,30 8,27 10,46\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"32,30 32,22 32,15\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"28.8,13 35.2,13\" class=\"e\" stroke-width=\"2\"/><polyline points=\"28.8,10.8 28.8,15.2\" class=\"e\" stroke-width=\"2.8\"/><polyline points=\"35.2,10.8 35.2,15.2\" class=\"e\" stroke-width=\"2.8\"/>",
  "di-halt": "<polyline points=\"13,41 34,25\" class=\"e\" stroke-width=\"2.8\"/><polyline points=\"16,39 16,46\" class=\"e\" stroke-width=\"1.8\"/><polyline points=\"6,36 14,36\" class=\"e\" stroke-width=\"2.6\"/><circle cx=\"32\" cy=\"19.5\" r=\"3.4\" class=\"kf\"/><polyline points=\"28,24 14,35 6,33 7,46\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"28,24 29,15 30,8\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"26.8,6 33.2,6\" class=\"e\" stroke-width=\"2\"/><polyline points=\"26.8,3.8 26.8,8.2\" class=\"e\" stroke-width=\"2.8\"/><polyline points=\"33.2,3.8 33.2,8.2\" class=\"e\" stroke-width=\"2.8\"/>",
  "di-barre": "<polyline points=\"13,41 34,25\" class=\"e\" stroke-width=\"2.8\"/><polyline points=\"16,39 16,46\" class=\"e\" stroke-width=\"1.8\"/><polyline points=\"6,36 14,36\" class=\"e\" stroke-width=\"2.6\"/><circle cx=\"32\" cy=\"19.5\" r=\"3.4\" class=\"kf\"/><polyline points=\"28,24 14,35 6,33 7,46\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"28,24 29,15 30,8\" class=\"k\" stroke-width=\"3.2\"/><circle cx=\"30\" cy=\"7\" r=\"4.4\" class=\"e\" stroke-width=\"2.2\"/><circle cx=\"30\" cy=\"7\" r=\"1.1\" class=\"ef\"/>",
  "dd-barre": "<polyline points=\"8,28 40,36\" class=\"e\" stroke-width=\"2.8\"/><polyline points=\"12,29 12,46\" class=\"e\" stroke-width=\"1.8\"/><polyline points=\"36,35 36,46\" class=\"e\" stroke-width=\"1.8\"/><polyline points=\"5,22 5,28\" class=\"e\" stroke-width=\"3\"/><circle cx=\"38\" cy=\"30.5\" r=\"3.4\" class=\"kf\"/><polyline points=\"33,31 17,27 8,22 4,30\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"33,31 33,22 33,15\" class=\"k\" stroke-width=\"3.2\"/><circle cx=\"33\" cy=\"14\" r=\"4.4\" class=\"e\" stroke-width=\"2.2\"/><circle cx=\"33\" cy=\"14\" r=\"1.1\" class=\"ef\"/><polyline points=\"3,46.5 45,46.5\" class=\"e\" stroke-width=\"1.2\"/>",
  "dc-smith": "<polyline points=\"29,2 29,46\" class=\"e\" stroke-width=\"1.4\"/><polyline points=\"27.5,46 30.5,46\" class=\"e\" stroke-width=\"1.4\"/><polyline points=\"6,32 40,32\" class=\"e\" stroke-width=\"2.8\"/><polyline points=\"9,32 9,46\" class=\"e\" stroke-width=\"1.8\"/><polyline points=\"37,32 37,46\" class=\"e\" stroke-width=\"1.8\"/><circle cx=\"37\" cy=\"28.4\" r=\"3.4\" class=\"kf\"/><polyline points=\"32,30 16,30 8,27 10,46\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"32,30 32,22 32,15\" class=\"k\" stroke-width=\"3.2\"/><circle cx=\"32\" cy=\"14\" r=\"4.4\" class=\"e\" stroke-width=\"2.2\"/><circle cx=\"32\" cy=\"14\" r=\"1.1\" class=\"ef\"/>",
  "di-smith": "<polyline points=\"30,2 30,46\" class=\"e\" stroke-width=\"1.4\"/><polyline points=\"28.5,46 31.5,46\" class=\"e\" stroke-width=\"1.4\"/><polyline points=\"13,41 34,25\" class=\"e\" stroke-width=\"2.8\"/><polyline points=\"16,39 16,46\" class=\"e\" stroke-width=\"1.8\"/><polyline points=\"6,36 14,36\" class=\"e\" stroke-width=\"2.6\"/><circle cx=\"32\" cy=\"19.5\" r=\"3.4\" class=\"kf\"/><polyline points=\"28,24 14,35 6,33 7,46\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"28,24 29,15 30,8\" class=\"k\" stroke-width=\"3.2\"/><circle cx=\"30\" cy=\"7\" r=\"4.4\" class=\"e\" stroke-width=\"2.2\"/><circle cx=\"30\" cy=\"7\" r=\"1.1\" class=\"ef\"/>",
  "chest-disques": "<polyline points=\"3,46.5 45,46.5\" class=\"e\" stroke-width=\"1.2\"/><polyline points=\"4,46 4,9\" class=\"e\" stroke-width=\"2.2\"/><polyline points=\"4,40 14,46\" class=\"e\" stroke-width=\"1.6\"/><polyline points=\"12,32 26,32\" class=\"e\" stroke-width=\"2.6\"/><polyline points=\"18,32 18,46\" class=\"e\" stroke-width=\"1.8\"/><polyline points=\"12.5,31 13,11\" class=\"e\" stroke-width=\"3.2\"/><polyline points=\"4,9 36,5\" class=\"e\" stroke-width=\"2.6\"/><circle cx=\"4\" cy=\"9\" r=\"1.8\" class=\"ef\"/><circle cx=\"29.6\" cy=\"5.5\" r=\"3.6\" class=\"e\" stroke-width=\"2.2\"/><circle cx=\"29.6\" cy=\"5.5\" r=\"1.1\" class=\"ef\"/><polyline points=\"36,5 33,15.5\" class=\"e\" stroke-width=\"2.2\"/><polyline points=\"33,15 33,21\" class=\"e\" stroke-width=\"2.8\"/><circle cx=\"17\" cy=\"9.5\" r=\"3.4\" class=\"kf\"/><polyline points=\"16,15.5 15,30.5 28,31 30,46\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"16,15.5 23,22 33,18\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"36.5,18 43.5,18\" class=\"a\" stroke-width=\"1.8\"/><polyline points=\"41.35,19.47 43.5,18 41.35,16.53\" class=\"a\" stroke-width=\"1.8\"/>",
  "chest-incl-disques": "<polyline points=\"3,46.5 45,46.5\" class=\"e\" stroke-width=\"1.2\"/><polyline points=\"4,46 4,9\" class=\"e\" stroke-width=\"2.2\"/><polyline points=\"4,40 14,46\" class=\"e\" stroke-width=\"1.6\"/><polyline points=\"12,32 26,32\" class=\"e\" stroke-width=\"2.6\"/><polyline points=\"18,32 18,46\" class=\"e\" stroke-width=\"1.8\"/><polyline points=\"12.5,31 8,13\" class=\"e\" stroke-width=\"3.2\"/><polyline points=\"4,9 34,3\" class=\"e\" stroke-width=\"2.6\"/><circle cx=\"4\" cy=\"9\" r=\"1.8\" class=\"ef\"/><circle cx=\"28\" cy=\"3.9\" r=\"3.6\" class=\"e\" stroke-width=\"2.2\"/><circle cx=\"28\" cy=\"3.9\" r=\"1.1\" class=\"ef\"/><polyline points=\"34,3 30,8.5\" class=\"e\" stroke-width=\"2.2\"/><polyline points=\"30,8 30,14\" class=\"e\" stroke-width=\"2.8\"/><circle cx=\"12.5\" cy=\"11\" r=\"3.4\" class=\"kf\"/><polyline points=\"12.5,16.5 15,30.5 28,31 30,46\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"12.5,16.5 17,22 30,11\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"32.66,8.72 37.21,4.82\" class=\"a\" stroke-width=\"1.8\"/><polyline points=\"36.54,7.33 37.21,4.82 34.63,5.1\" class=\"a\" stroke-width=\"1.8\"/>",
  "chest-decl-disques": "<polyline points=\"3,46.5 45,46.5\" class=\"e\" stroke-width=\"1.2\"/><polyline points=\"4,46 4,9\" class=\"e\" stroke-width=\"2.2\"/><polyline points=\"4,40 14,46\" class=\"e\" stroke-width=\"1.6\"/><polyline points=\"12,32 26,32\" class=\"e\" stroke-width=\"2.6\"/><polyline points=\"18,32 18,46\" class=\"e\" stroke-width=\"1.8\"/><polyline points=\"12.5,31 13,11\" class=\"e\" stroke-width=\"3.2\"/><polyline points=\"4,9 37,9\" class=\"e\" stroke-width=\"2.6\"/><circle cx=\"4\" cy=\"9\" r=\"1.8\" class=\"ef\"/><circle cx=\"30.4\" cy=\"8.7\" r=\"3.6\" class=\"e\" stroke-width=\"2.2\"/><circle cx=\"30.4\" cy=\"8.7\" r=\"1.1\" class=\"ef\"/><polyline points=\"37,9 34,22.5\" class=\"e\" stroke-width=\"2.2\"/><polyline points=\"34,22 34,28\" class=\"e\" stroke-width=\"2.8\"/><circle cx=\"17\" cy=\"9.5\" r=\"3.4\" class=\"kf\"/><polyline points=\"16,15.5 15,30.5 28,31 30,46\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"16,15.5 23,23 34,25\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"37.02,26.77 42.19,29.82\" class=\"a\" stroke-width=\"1.8\"/><polyline points=\"39.59,29.99 42.19,29.82 41.08,27.46\" class=\"a\" stroke-width=\"1.8\"/>",
  "chest-guide": "<polyline points=\"3,46.5 45,46.5\" class=\"e\" stroke-width=\"1.2\"/><polyline points=\"12,32 26,32\" class=\"e\" stroke-width=\"2.6\"/><polyline points=\"18,32 18,46\" class=\"e\" stroke-width=\"1.8\"/><polyline points=\"12.5,31 13,10\" class=\"e\" stroke-width=\"3.2\"/><circle cx=\"17\" cy=\"9.5\" r=\"3.4\" class=\"kf\"/><polyline points=\"16,15.5 15,30.5 28,31 30,46\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"34,16 34,22\" class=\"e\" stroke-width=\"2.8\"/><rect x=\"2\" y=\"9\" width=\"7\" height=\"34\" rx=\"1\" class=\"e\" stroke-width=\"1.6\"/><polyline points=\"3.5,31 7.5,31\" class=\"e\" stroke-width=\"1.4\"/><polyline points=\"3.5,34 7.5,34\" class=\"e\" stroke-width=\"1.4\"/><polyline points=\"3.5,37 7.5,37\" class=\"e\" stroke-width=\"1.4\"/><polyline points=\"3.5,40 7.5,40\" class=\"e\" stroke-width=\"1.4\"/><circle cx=\"5.5\" cy=\"5\" r=\"2.3\" class=\"e\" stroke-width=\"1.6\"/><polyline points=\"5.5,7.3 5.5,9\" class=\"e\" stroke-width=\"1.2\"/><polyline points=\"7.5,5 30,5\" class=\"e\" stroke-width=\"1.2\"/><polyline points=\"30,5 34,19\" class=\"e\" stroke-width=\"1.2\"/><circle cx=\"30\" cy=\"5\" r=\"2.3\" class=\"e\" stroke-width=\"1.6\"/><polyline points=\"16,15.5 24,21 34,19\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"37.5,19 44.5,19\" class=\"a\" stroke-width=\"1.8\"/><polyline points=\"42.35,20.47 44.5,19 42.35,17.53\" class=\"a\" stroke-width=\"1.8\"/>",
  "chest-incl-guide": "<polyline points=\"3,46.5 45,46.5\" class=\"e\" stroke-width=\"1.2\"/><polyline points=\"12,32 26,32\" class=\"e\" stroke-width=\"2.6\"/><polyline points=\"18,32 18,46\" class=\"e\" stroke-width=\"1.8\"/><polyline points=\"12.5,31 9,11\" class=\"e\" stroke-width=\"3.2\"/><circle cx=\"14\" cy=\"10\" r=\"3.4\" class=\"kf\"/><polyline points=\"14,15.5 15,30.5 28,31 30,46\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"29,6 29,12\" class=\"e\" stroke-width=\"2.8\"/><rect x=\"2\" y=\"9\" width=\"7\" height=\"34\" rx=\"1\" class=\"e\" stroke-width=\"1.6\"/><polyline points=\"3.5,31 7.5,31\" class=\"e\" stroke-width=\"1.4\"/><polyline points=\"3.5,34 7.5,34\" class=\"e\" stroke-width=\"1.4\"/><polyline points=\"3.5,37 7.5,37\" class=\"e\" stroke-width=\"1.4\"/><polyline points=\"3.5,40 7.5,40\" class=\"e\" stroke-width=\"1.4\"/><circle cx=\"5.5\" cy=\"5\" r=\"2.3\" class=\"e\" stroke-width=\"1.6\"/><polyline points=\"5.5,7.3 5.5,9\" class=\"e\" stroke-width=\"1.2\"/><polyline points=\"7.5,5 30,5\" class=\"e\" stroke-width=\"1.2\"/><polyline points=\"30,5 29,9\" class=\"e\" stroke-width=\"1.2\"/><circle cx=\"30\" cy=\"5\" r=\"2.3\" class=\"e\" stroke-width=\"1.6\"/><polyline points=\"14,15.5 20,21.5 29,9\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"31.73,6.81 36.42,3.07\" class=\"a\" stroke-width=\"1.8\"/><polyline points=\"35.66,5.55 36.42,3.07 33.83,3.26\" class=\"a\" stroke-width=\"1.8\"/>",
  "dm-barre": "<circle cx=\"24\" cy=\"10.5\" r=\"3.4\" class=\"kf\"/><polyline points=\"14,9 19,16 29,16 34,9\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"14,9 15,3\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"34,9 33,3\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"24,16 24,30\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"21,46 21.5,38.5 24,30 26.5,38.5 27,46\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"5,3 43,3\" class=\"e\" stroke-width=\"2\"/><polyline points=\"6.5,-1.5 6.5,7.5\" class=\"e\" stroke-width=\"3\"/><polyline points=\"41.5,-1.5 41.5,7.5\" class=\"e\" stroke-width=\"3\"/><polyline points=\"3,46.5 45,46.5\" class=\"e\" stroke-width=\"1.2\"/>",
  "dm-halt": "<circle cx=\"24\" cy=\"10.5\" r=\"3.4\" class=\"kf\"/><polyline points=\"12,15 19,16 29,16 36,15\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"12,15 13,7\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"36,15 35,7\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"24,16 24,30\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"21,46 21.5,38.5 24,30 26.5,38.5 27,46\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"13,2.8 13,9.2\" class=\"e\" stroke-width=\"2\"/><polyline points=\"10.8,2.8 15.2,2.8\" class=\"e\" stroke-width=\"2.8\"/><polyline points=\"10.8,9.2 15.2,9.2\" class=\"e\" stroke-width=\"2.8\"/><polyline points=\"35,2.8 35,9.2\" class=\"e\" stroke-width=\"2\"/><polyline points=\"32.8,2.8 37.2,2.8\" class=\"e\" stroke-width=\"2.8\"/><polyline points=\"32.8,9.2 37.2,9.2\" class=\"e\" stroke-width=\"2.8\"/><polyline points=\"3,46.5 45,46.5\" class=\"e\" stroke-width=\"1.2\"/>",
  "dm-smith": "<polyline points=\"7,2 7,46\" class=\"e\" stroke-width=\"1.4\"/><polyline points=\"5.5,46 8.5,46\" class=\"e\" stroke-width=\"1.4\"/><polyline points=\"41,2 41,46\" class=\"e\" stroke-width=\"1.4\"/><polyline points=\"39.5,46 42.5,46\" class=\"e\" stroke-width=\"1.4\"/><circle cx=\"24\" cy=\"10.5\" r=\"3.4\" class=\"kf\"/><polyline points=\"14,9 19,16 29,16 34,9\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"14,9 15,3\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"34,9 33,3\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"24,16 24,30\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"21,46 21.5,38.5 24,30 26.5,38.5 27,46\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"5,3 43,3\" class=\"e\" stroke-width=\"2\"/><polyline points=\"6.5,-1.5 6.5,7.5\" class=\"e\" stroke-width=\"3\"/><polyline points=\"41.5,-1.5 41.5,7.5\" class=\"e\" stroke-width=\"3\"/><polyline points=\"3,46.5 45,46.5\" class=\"e\" stroke-width=\"1.2\"/>",
  "shoulder-disques": "<polyline points=\"3,46.5 45,46.5\" class=\"e\" stroke-width=\"1.2\"/><polyline points=\"4,46 4,9\" class=\"e\" stroke-width=\"2.2\"/><polyline points=\"4,40 14,46\" class=\"e\" stroke-width=\"1.6\"/><polyline points=\"12,32 26,32\" class=\"e\" stroke-width=\"2.6\"/><polyline points=\"18,32 18,46\" class=\"e\" stroke-width=\"1.8\"/><polyline points=\"12.5,31 13,11\" class=\"e\" stroke-width=\"3.2\"/><polyline points=\"4,9 30,2\" class=\"e\" stroke-width=\"2.6\"/><circle cx=\"4\" cy=\"9\" r=\"1.8\" class=\"ef\"/><circle cx=\"24.8\" cy=\"3.1\" r=\"3.6\" class=\"e\" stroke-width=\"2.2\"/><circle cx=\"24.8\" cy=\"3.1\" r=\"1.1\" class=\"ef\"/><polyline points=\"30,2 26,5.5\" class=\"e\" stroke-width=\"2.2\"/><polyline points=\"26,5 26,11\" class=\"e\" stroke-width=\"2.8\"/><circle cx=\"17\" cy=\"9.5\" r=\"3.4\" class=\"kf\"/><polyline points=\"16,15.5 15,30.5 28,31 30,46\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"16,15.5 22,15 26,8\" class=\"k\" stroke-width=\"3.2\"/>",
  "shoulder-guide": "<polyline points=\"3,46.5 45,46.5\" class=\"e\" stroke-width=\"1.2\"/><polyline points=\"12,32 26,32\" class=\"e\" stroke-width=\"2.6\"/><polyline points=\"18,32 18,46\" class=\"e\" stroke-width=\"1.8\"/><polyline points=\"12.5,31 13,10\" class=\"e\" stroke-width=\"3.2\"/><circle cx=\"17\" cy=\"9.5\" r=\"3.4\" class=\"kf\"/><polyline points=\"16,15.5 15,30.5 28,31 30,46\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"22,4 28,4\" class=\"e\" stroke-width=\"2.8\"/><rect x=\"2\" y=\"9\" width=\"7\" height=\"34\" rx=\"1\" class=\"e\" stroke-width=\"1.6\"/><polyline points=\"3.5,31 7.5,31\" class=\"e\" stroke-width=\"1.4\"/><polyline points=\"3.5,34 7.5,34\" class=\"e\" stroke-width=\"1.4\"/><polyline points=\"3.5,37 7.5,37\" class=\"e\" stroke-width=\"1.4\"/><polyline points=\"3.5,40 7.5,40\" class=\"e\" stroke-width=\"1.4\"/><circle cx=\"5.5\" cy=\"5\" r=\"2.3\" class=\"e\" stroke-width=\"1.6\"/><polyline points=\"5.5,7.3 5.5,9\" class=\"e\" stroke-width=\"1.2\"/><polyline points=\"7.5,5 13,2 25,2 25,3\" class=\"e\" stroke-width=\"1.2\"/><polyline points=\"16,15.5 23,13 25,4\" class=\"k\" stroke-width=\"3.2\"/>",
  "landmine": "<polyline points=\"44,45 28,10\" class=\"e\" stroke-width=\"2.4\"/><circle cx=\"44\" cy=\"45\" r=\"1.8\" class=\"ef\"/><circle cx=\"31.5\" cy=\"17.5\" r=\"3.6\" class=\"e\" stroke-width=\"2.2\"/><circle cx=\"31.5\" cy=\"17.5\" r=\"1.1\" class=\"ef\"/><polyline points=\"3,46.5 45,46.5\" class=\"e\" stroke-width=\"1.2\"/><circle cx=\"19\" cy=\"8.5\" r=\"3.4\" class=\"kf\"/><polyline points=\"19,14 18,29 25,37 27,46\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"18,29 12,37.5 8,46\" class=\"k\" stroke-width=\"3.2\" opacity=\"0.38\"/><polyline points=\"19,14 22,19 28,10\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"19,14 18,22 19,28\" class=\"k\" stroke-width=\"3.2\" opacity=\"0.38\"/>",
  "dips": "<polyline points=\"6,22 15,22\" class=\"e\" stroke-width=\"2.6\"/><polyline points=\"33,22 42,22\" class=\"e\" stroke-width=\"2.6\"/><polyline points=\"9,22 9,46\" class=\"e\" stroke-width=\"1.6\"/><polyline points=\"39,22 39,46\" class=\"e\" stroke-width=\"1.6\"/><circle cx=\"24\" cy=\"8\" r=\"3.4\" class=\"kf\"/><polyline points=\"15,15 19,13 29,13 33,15\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"15,15 14,22\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"33,15 34,22\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"24,13 24,29\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"21.5,42 22,35.5 24,29 26,35.5 26.5,42\" class=\"k\" stroke-width=\"3.2\"/>",
  "dips-assist": "<polyline points=\"6,22 15,22\" class=\"e\" stroke-width=\"2.6\"/><polyline points=\"33,22 42,22\" class=\"e\" stroke-width=\"2.6\"/><polyline points=\"9,22 9,46\" class=\"e\" stroke-width=\"1.6\"/><polyline points=\"39,22 39,46\" class=\"e\" stroke-width=\"1.6\"/><polyline points=\"17,38 31,38\" class=\"e\" stroke-width=\"3\"/><polyline points=\"24,38 24,46\" class=\"e\" stroke-width=\"1.8\"/><circle cx=\"24\" cy=\"8\" r=\"3.4\" class=\"kf\"/><polyline points=\"15,15 19,13 29,13 33,15\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"15,15 14,22\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"33,15 34,22\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"24,13 24,29\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"21,37 21.5,37 24,29 26.5,37 27,37\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"3,46.5 45,46.5\" class=\"e\" stroke-width=\"1.2\"/>",
  "pompes": "<circle cx=\"38\" cy=\"29.5\" r=\"3.4\" class=\"kf\"/><polyline points=\"33,32 19,37 12,41 5,45\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"33,32 33,45\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"3,46.5 45,46.5\" class=\"e\" stroke-width=\"1.2\"/>",
  "pompes-table": "<polyline points=\"27,27 43,27\" class=\"e\" stroke-width=\"2.8\"/><polyline points=\"29,27 29,46\" class=\"e\" stroke-width=\"1.8\"/><polyline points=\"41,27 41,46\" class=\"e\" stroke-width=\"1.8\"/><circle cx=\"35\" cy=\"18\" r=\"3.4\" class=\"kf\"/><polyline points=\"31,21 19,32 13,39 7,46\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"31,21 33,27\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"3,46.5 45,46.5\" class=\"e\" stroke-width=\"1.2\"/>",
  "pompes-genoux": "<circle cx=\"38\" cy=\"29.5\" r=\"3.4\" class=\"kf\"/><polyline points=\"33,32 21,39 16,45 8,40\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"33,32 33,45\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"3,46.5 45,46.5\" class=\"e\" stroke-width=\"1.2\"/>",
  "pompes-chaise": "<polyline points=\"31,33 41,33\" class=\"e\" stroke-width=\"2.4\"/><polyline points=\"32,33 32,46\" class=\"e\" stroke-width=\"1.8\"/><polyline points=\"40,33 40,46\" class=\"e\" stroke-width=\"1.8\"/><polyline points=\"41,33 41,22\" class=\"e\" stroke-width=\"2.4\"/><circle cx=\"36\" cy=\"23\" r=\"3.4\" class=\"kf\"/><polyline points=\"32,26 19,35 12,40 6,46\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"32,26 34,33\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"3,46.5 45,46.5\" class=\"e\" stroke-width=\"1.2\"/>",
  "pompes-pieds": "<polyline points=\"2,27 13,27\" class=\"e\" stroke-width=\"2.8\"/><polyline points=\"4,27 4,46\" class=\"e\" stroke-width=\"1.8\"/><polyline points=\"11,27 11,46\" class=\"e\" stroke-width=\"1.8\"/><circle cx=\"41\" cy=\"31\" r=\"3.4\" class=\"kf\"/><polyline points=\"36,32 23,30 16,28.5 9,27\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"36,32 36,45\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"3,46.5 45,46.5\" class=\"e\" stroke-width=\"1.2\"/>",
  "ecarte-poulie-haute": "<polyline points=\"3,2 3,46\" class=\"e\" stroke-width=\"1.6\"/><circle cx=\"3\" cy=\"6\" r=\"2.3\" class=\"e\" stroke-width=\"1.6\"/><polyline points=\"45,2 45,46\" class=\"e\" stroke-width=\"1.6\"/><circle cx=\"45\" cy=\"6\" r=\"2.3\" class=\"e\" stroke-width=\"1.6\"/><polyline points=\"5,6 21,30\" class=\"e\" stroke-width=\"1.2\"/><polyline points=\"43,6 27,30\" class=\"e\" stroke-width=\"1.2\"/><circle cx=\"24\" cy=\"10\" r=\"3.4\" class=\"kf\"/><polyline points=\"12,19 19,16 29,16 36,19\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"12,19 21,30\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"36,19 27,30\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"24,16 24,30\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"21,46 21.5,38.5 24,30 26.5,38.5 27,46\" class=\"k\" stroke-width=\"3.2\"/>",
  "ecarte-poulie-mi": "<polyline points=\"3,2 3,46\" class=\"e\" stroke-width=\"1.6\"/><circle cx=\"3\" cy=\"19\" r=\"2.3\" class=\"e\" stroke-width=\"1.6\"/><polyline points=\"45,2 45,46\" class=\"e\" stroke-width=\"1.6\"/><circle cx=\"45\" cy=\"19\" r=\"2.3\" class=\"e\" stroke-width=\"1.6\"/><polyline points=\"5,19 21,21\" class=\"e\" stroke-width=\"1.2\"/><polyline points=\"43,19 27,21\" class=\"e\" stroke-width=\"1.2\"/><circle cx=\"24\" cy=\"10\" r=\"3.4\" class=\"kf\"/><polyline points=\"12,19 19,16 29,16 36,19\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"12,19 21,21\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"36,19 27,21\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"24,16 24,30\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"21,46 21.5,38.5 24,30 26.5,38.5 27,46\" class=\"k\" stroke-width=\"3.2\"/>",
  "ecarte-poulie-basse": "<polyline points=\"3,2 3,46\" class=\"e\" stroke-width=\"1.6\"/><circle cx=\"3\" cy=\"42\" r=\"2.3\" class=\"e\" stroke-width=\"1.6\"/><polyline points=\"45,2 45,46\" class=\"e\" stroke-width=\"1.6\"/><circle cx=\"45\" cy=\"42\" r=\"2.3\" class=\"e\" stroke-width=\"1.6\"/><polyline points=\"5,42 21,12\" class=\"e\" stroke-width=\"1.2\"/><polyline points=\"43,42 27,12\" class=\"e\" stroke-width=\"1.2\"/><circle cx=\"24\" cy=\"10\" r=\"3.4\" class=\"kf\"/><polyline points=\"12,19 19,16 29,16 36,19\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"12,19 21,12\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"36,19 27,12\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"24,16 24,30\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"21,46 21.5,38.5 24,30 26.5,38.5 27,46\" class=\"k\" stroke-width=\"3.2\"/>",
  "pec-deck": "<polyline points=\"15,36 33,36\" class=\"e\" stroke-width=\"2.6\"/><polyline points=\"24,36 24,46\" class=\"e\" stroke-width=\"1.8\"/><polyline points=\"24,36 24,6\" class=\"e\" stroke-width=\"1.6\"/><polyline points=\"10,6 10,17\" class=\"e\" stroke-width=\"3.4\"/><polyline points=\"38,6 38,17\" class=\"e\" stroke-width=\"3.4\"/><circle cx=\"24\" cy=\"10\" r=\"3.4\" class=\"kf\"/><polyline points=\"11,16 19,16 29,16 37,16\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"11,16 11,7\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"37,16 37,7\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"24,16 24,34\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"18,46 19,36 24,34 29,36 30,46\" class=\"k\" stroke-width=\"3.2\"/>",
  "el-lat": "<circle cx=\"24\" cy=\"10\" r=\"3.4\" class=\"kf\"/><polyline points=\"11,16.5 19,16 29,16 37,16.5\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"11,16.5 4,17\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"37,16.5 44,17\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"24,16 24,30\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"21,46 21.5,38.5 24,30 26.5,38.5 27,46\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"4,13.8 4,20.2\" class=\"e\" stroke-width=\"2\"/><polyline points=\"1.8,13.8 6.2,13.8\" class=\"e\" stroke-width=\"2.8\"/><polyline points=\"1.8,20.2 6.2,20.2\" class=\"e\" stroke-width=\"2.8\"/><polyline points=\"44,13.8 44,20.2\" class=\"e\" stroke-width=\"2\"/><polyline points=\"41.8,13.8 46.2,13.8\" class=\"e\" stroke-width=\"2.8\"/><polyline points=\"41.8,20.2 46.2,20.2\" class=\"e\" stroke-width=\"2.8\"/><polyline points=\"3,46.5 45,46.5\" class=\"e\" stroke-width=\"1.2\"/>",
  "el-lat-poulie": "<polyline points=\"3,2 3,46\" class=\"e\" stroke-width=\"1.6\"/><circle cx=\"3\" cy=\"42\" r=\"2.3\" class=\"e\" stroke-width=\"1.6\"/><polyline points=\"5,42 40,17\" class=\"e\" stroke-width=\"1.2\"/><circle cx=\"24\" cy=\"10\" r=\"3.4\" class=\"kf\"/><polyline points=\"17,23 19,16 29,16 33,16.5\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"17,23 17,30\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"33,16.5 40,17\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"24,16 24,30\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"21,46 21.5,38.5 24,30 26.5,38.5 27,46\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"3,46.5 44,46.5\" class=\"e\" stroke-width=\"1.2\"/>",
  "el-lat-machine": "<polyline points=\"15,36 33,36\" class=\"e\" stroke-width=\"2.6\"/><polyline points=\"24,36 24,46\" class=\"e\" stroke-width=\"1.8\"/><polyline points=\"24,36 24,6\" class=\"e\" stroke-width=\"1.6\"/><circle cx=\"19\" cy=\"16\" r=\"1.8\" class=\"ef\"/><circle cx=\"29\" cy=\"16\" r=\"1.8\" class=\"ef\"/><polyline points=\"8,13.5 15,15\" class=\"e\" stroke-width=\"3.6\"/><polyline points=\"33,15 40,13.5\" class=\"e\" stroke-width=\"3.6\"/><circle cx=\"24\" cy=\"10\" r=\"3.4\" class=\"kf\"/><polyline points=\"11,15.5 19,16 29,16 37,15.5\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"11,15.5 6,21\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"37,15.5 42,21\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"24,16 24,34\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"18,46 19,36 24,34 29,36 30,46\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"3,46.5 45,46.5\" class=\"e\" stroke-width=\"1.2\"/>",
  "el-front": "<circle cx=\"19\" cy=\"7.5\" r=\"3.4\" class=\"kf\"/><polyline points=\"19,13 19,29 19,37.5 19,46\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"19,13 35,13\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"37,9.8 37,16.2\" class=\"e\" stroke-width=\"2\"/><polyline points=\"34.8,9.8 39.2,9.8\" class=\"e\" stroke-width=\"2.8\"/><polyline points=\"34.8,16.2 39.2,16.2\" class=\"e\" stroke-width=\"2.8\"/><polyline points=\"19,13 19,21 19,28\" class=\"k\" stroke-width=\"3.2\" opacity=\"0.38\"/><polyline points=\"3,46.5 45,46.5\" class=\"e\" stroke-width=\"1.2\"/>",
  "pompes-serrees": "<circle cx=\"37\" cy=\"34\" r=\"3.4\" class=\"kf\"/><polyline points=\"32,36 18,39.5 11,42 5,45\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"32,36 26,40 32,45\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"3,46.5 45,46.5\" class=\"e\" stroke-width=\"1.2\"/>",
  "tractions": "<polyline points=\"6,5 42,5\" class=\"e\" stroke-width=\"2.6\"/><circle cx=\"24\" cy=\"12.5\" r=\"3.4\" class=\"kf\"/><polyline points=\"13,12 19,18 29,18 35,12\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"13,12 13,5\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"35,12 35,5\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"24,18 24,33\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"21.5,46 22,39.5 24,33 26,39.5 26.5,46\" class=\"k\" stroke-width=\"3.2\"/>",
  "tractions-neutre": "<polyline points=\"6,5 42,5\" class=\"e\" stroke-width=\"2.6\"/><polyline points=\"17,5 17,10\" class=\"e\" stroke-width=\"2.4\"/><polyline points=\"31,5 31,10\" class=\"e\" stroke-width=\"2.4\"/><circle cx=\"24\" cy=\"12.5\" r=\"3.4\" class=\"kf\"/><polyline points=\"15,15 19,18 29,18 33,15\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"15,15 17,9\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"33,15 31,9\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"24,18 24,33\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"21.5,46 22,39.5 24,33 26,39.5 26.5,46\" class=\"k\" stroke-width=\"3.2\"/>",
  "tractions-supi": "<polyline points=\"8,12 40,12\" class=\"e\" stroke-width=\"2.6\"/><circle cx=\"24\" cy=\"9\" r=\"3.4\" class=\"kf\"/><polyline points=\"17,22 19,17 29,17 31,22\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"17,22 21,12\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"31,22 27,12\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"24,17 24,34\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"21.5,47 22,40.5 24,34 26,40.5 26.5,47\" class=\"k\" stroke-width=\"3.2\"/>",
  "tractions-assist": "<polyline points=\"6,5 42,5\" class=\"e\" stroke-width=\"2.6\"/><polyline points=\"16,38 32,38\" class=\"e\" stroke-width=\"3\"/><polyline points=\"24,38 24,46\" class=\"e\" stroke-width=\"1.8\"/><circle cx=\"24\" cy=\"12.5\" r=\"3.4\" class=\"kf\"/><polyline points=\"13,12 19,18 29,18 35,12\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"13,12 13,5\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"35,12 35,5\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"24,18 24,31\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"20,38 21,38 24,31 27,38 28,38\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"3,46.5 45,46.5\" class=\"e\" stroke-width=\"1.2\"/>",
  "row-inv": "<polyline points=\"22,22 42,22\" class=\"e\" stroke-width=\"2.6\"/><polyline points=\"40,22 40,46\" class=\"e\" stroke-width=\"1.8\"/><circle cx=\"36\" cy=\"36\" r=\"3.4\" class=\"kf\"/><polyline points=\"31,37 18,41 6,45\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"31,37 31,22.5\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"3,46.5 45,46.5\" class=\"e\" stroke-width=\"1.2\"/>",
  "tirage-vert-large": "<circle cx=\"24\" cy=\"2.5\" r=\"2.3\" class=\"e\" stroke-width=\"1.6\"/><polyline points=\"24,4.5 24,8\" class=\"e\" stroke-width=\"1.2\"/><polyline points=\"8,8 40,8\" class=\"e\" stroke-width=\"2.4\"/><polyline points=\"14,33 34,33\" class=\"e\" stroke-width=\"2.6\"/><polyline points=\"24,33 24,46\" class=\"e\" stroke-width=\"1.8\"/><polyline points=\"16,25 32,25\" class=\"e\" stroke-width=\"2.4\"/><circle cx=\"24\" cy=\"13.5\" r=\"3.4\" class=\"kf\"/><polyline points=\"13,15 19,19 29,19 35,15\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"13,15 12,8\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"35,15 36,8\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"24,19 24,32\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"18,46 19,33 24,32 29,33 30,46\" class=\"k\" stroke-width=\"3.2\"/>",
  "tirage-vert-serre": "<circle cx=\"24\" cy=\"2.5\" r=\"2.3\" class=\"e\" stroke-width=\"1.6\"/><polyline points=\"24,4.5 24,9.5\" class=\"e\" stroke-width=\"1.2\"/><polyline points=\"20.5,14 24,9.5 27.5,14\" class=\"e\" stroke-width=\"2.2\"/><polyline points=\"14,33 34,33\" class=\"e\" stroke-width=\"2.6\"/><polyline points=\"24,33 24,46\" class=\"e\" stroke-width=\"1.8\"/><polyline points=\"16,25 32,25\" class=\"e\" stroke-width=\"2.4\"/><circle cx=\"24\" cy=\"13.5\" r=\"3.4\" class=\"kf\"/><polyline points=\"15,21 19,19 29,19 33,21\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"15,21 20.5,14\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"33,21 27.5,14\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"24,19 24,32\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"18,46 19,33 24,32 29,33 30,46\" class=\"k\" stroke-width=\"3.2\"/>",
  "tirage-vert-supi": "<circle cx=\"24\" cy=\"2.5\" r=\"2.3\" class=\"e\" stroke-width=\"1.6\"/><polyline points=\"24,4.5 24,10\" class=\"e\" stroke-width=\"1.2\"/><polyline points=\"12,10 36,10\" class=\"e\" stroke-width=\"2.4\"/><polyline points=\"14,33 34,33\" class=\"e\" stroke-width=\"2.6\"/><polyline points=\"24,33 24,46\" class=\"e\" stroke-width=\"1.8\"/><polyline points=\"16,25 32,25\" class=\"e\" stroke-width=\"2.4\"/><circle cx=\"24\" cy=\"13.5\" r=\"3.4\" class=\"kf\"/><polyline points=\"16,24 19,19 29,19 32,24\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"16,24 19,10\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"32,24 29,10\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"24,19 24,32\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"18,46 19,33 24,32 29,33 30,46\" class=\"k\" stroke-width=\"3.2\"/>",
  "tirage-vert-1b": "<circle cx=\"35\" cy=\"2.5\" r=\"2.3\" class=\"e\" stroke-width=\"1.6\"/><polyline points=\"35,4.5 35,11\" class=\"e\" stroke-width=\"1.2\"/><polyline points=\"32.8,10.5 37.2,10.5 35,14.3 32.8,10.5\" class=\"e\" stroke-width=\"1.5\"/><polyline points=\"14,33 34,33\" class=\"e\" stroke-width=\"2.6\"/><polyline points=\"24,33 24,46\" class=\"e\" stroke-width=\"1.8\"/><polyline points=\"16,25 32,25\" class=\"e\" stroke-width=\"2.4\"/><circle cx=\"24\" cy=\"13.5\" r=\"3.4\" class=\"kf\"/><polyline points=\"16,25 19,19 29,19 36,23\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"16,25 19,31\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"36,23 35,13\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"24,19 24,32\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"18,46 19,33 24,32 29,33 30,46\" class=\"k\" stroke-width=\"3.2\"/>",
  "tirage-vert-div": "<polyline points=\"6,8 16,8\" class=\"e\" stroke-width=\"2.4\"/><polyline points=\"32,8 42,8\" class=\"e\" stroke-width=\"2.4\"/><polyline points=\"14,33 34,33\" class=\"e\" stroke-width=\"2.6\"/><polyline points=\"24,33 24,46\" class=\"e\" stroke-width=\"1.8\"/><polyline points=\"16,25 32,25\" class=\"e\" stroke-width=\"2.4\"/><circle cx=\"24\" cy=\"13.5\" r=\"3.4\" class=\"kf\"/><polyline points=\"13,15 19,19 29,19 35,15\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"13,15 12,8\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"35,15 36,8\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"24,19 24,32\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"18,46 19,33 24,32 29,33 30,46\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"10,19 4,24\" class=\"e\" stroke-width=\"1.5\"/><polyline points=\"4.71,21.5 4,24 6.59,23.75\" class=\"e\" stroke-width=\"1.5\"/><polyline points=\"38,19 44,24\" class=\"e\" stroke-width=\"1.5\"/><polyline points=\"41.41,23.75 44,24 43.29,21.5\" class=\"e\" stroke-width=\"1.5\"/>",
  "pullover-poulie": "<polyline points=\"45,2 45,46\" class=\"e\" stroke-width=\"1.6\"/><circle cx=\"45\" cy=\"6\" r=\"2.3\" class=\"e\" stroke-width=\"1.6\"/><polyline points=\"43,6 37,28\" class=\"e\" stroke-width=\"1.2\"/><polyline points=\"35,27 39,29\" class=\"e\" stroke-width=\"2.6\"/><circle cx=\"27\" cy=\"10\" r=\"3.4\" class=\"kf\"/><polyline points=\"24,15 19,30 21,38 20,46\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"24,15 37,28\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"3,46.5 44,46.5\" class=\"e\" stroke-width=\"1.2\"/>",
  "tirage-horiz-serre": "<polyline points=\"45,2 45,46\" class=\"e\" stroke-width=\"1.6\"/><circle cx=\"45\" cy=\"27\" r=\"2.3\" class=\"e\" stroke-width=\"1.6\"/><polyline points=\"43,27 28,25.5\" class=\"e\" stroke-width=\"1.2\"/><polyline points=\"4,34 22,34\" class=\"e\" stroke-width=\"2.8\"/><polyline points=\"8,34 8,46\" class=\"e\" stroke-width=\"1.8\"/><polyline points=\"18,34 18,46\" class=\"e\" stroke-width=\"1.8\"/><polyline points=\"37,30 37,40\" class=\"e\" stroke-width=\"2.4\"/><circle cx=\"16\" cy=\"12.5\" r=\"3.4\" class=\"kf\"/><polyline points=\"16,18 14,33 27,32 36,33\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"16,18 19,26 28,25.5\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"26,27.5 29,23.5 32,27.5\" class=\"e\" stroke-width=\"2\"/>",
  "tirage-horiz-large": "<polyline points=\"45,2 45,46\" class=\"e\" stroke-width=\"1.6\"/><circle cx=\"45\" cy=\"27\" r=\"2.3\" class=\"e\" stroke-width=\"1.6\"/><polyline points=\"43,27 23,20\" class=\"e\" stroke-width=\"1.2\"/><polyline points=\"4,34 22,34\" class=\"e\" stroke-width=\"2.8\"/><polyline points=\"8,34 8,46\" class=\"e\" stroke-width=\"1.8\"/><polyline points=\"18,34 18,46\" class=\"e\" stroke-width=\"1.8\"/><polyline points=\"37,30 37,40\" class=\"e\" stroke-width=\"2.4\"/><circle cx=\"16\" cy=\"12.5\" r=\"3.4\" class=\"kf\"/><polyline points=\"16,18 14,33 27,32 36,33\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"16,18 10,18.5 23,20\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"23,16 23,24\" class=\"e\" stroke-width=\"2.6\"/>",
  "tirage-horiz-1b": "<polyline points=\"45,2 45,46\" class=\"e\" stroke-width=\"1.6\"/><circle cx=\"45\" cy=\"27\" r=\"2.3\" class=\"e\" stroke-width=\"1.6\"/><polyline points=\"43,27 28,25.5\" class=\"e\" stroke-width=\"1.2\"/><polyline points=\"4,34 22,34\" class=\"e\" stroke-width=\"2.8\"/><polyline points=\"8,34 8,46\" class=\"e\" stroke-width=\"1.8\"/><polyline points=\"18,34 18,46\" class=\"e\" stroke-width=\"1.8\"/><polyline points=\"37,30 37,40\" class=\"e\" stroke-width=\"2.4\"/><circle cx=\"16\" cy=\"12.5\" r=\"3.4\" class=\"kf\"/><polyline points=\"16,18 14,33 27,32 36,33\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"16,18 19,26 28,25.5\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"27.3,23.5 31.7,23.5 29.5,27.3 27.3,23.5\" class=\"e\" stroke-width=\"1.5\"/><polyline points=\"16,18 25,22 33,22\" class=\"k\" stroke-width=\"3.2\" opacity=\"0.38\"/>",
  "row-barre": "<circle cx=\"37\" cy=\"15.5\" r=\"3.4\" class=\"kf\"/><polyline points=\"32,19 15,26 19,36 16,46\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"32,19 24,22 27,30\" class=\"k\" stroke-width=\"3.2\"/><circle cx=\"27\" cy=\"31\" r=\"4.4\" class=\"e\" stroke-width=\"2.2\"/><circle cx=\"27\" cy=\"31\" r=\"1.1\" class=\"ef\"/><polyline points=\"3,46.5 45,46.5\" class=\"e\" stroke-width=\"1.2\"/>",
  "row-1b": "<polyline points=\"4,31 34,31\" class=\"e\" stroke-width=\"2.8\"/><polyline points=\"7,31 7,46\" class=\"e\" stroke-width=\"1.8\"/><polyline points=\"31,31 31,46\" class=\"e\" stroke-width=\"1.8\"/><circle cx=\"38\" cy=\"18.5\" r=\"3.4\" class=\"kf\"/><polyline points=\"33,21 16,22 12,31 5,31\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"16,22 20,34 19,46\" class=\"k\" stroke-width=\"3.2\" opacity=\"0.38\"/><polyline points=\"33,21 32,31\" class=\"k\" stroke-width=\"3.2\" opacity=\"0.38\"/><polyline points=\"33,21 24,15 25,24\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"21.8,25 28.2,25\" class=\"e\" stroke-width=\"2\"/><polyline points=\"21.8,22.8 21.8,27.2\" class=\"e\" stroke-width=\"2.8\"/><polyline points=\"28.2,22.8 28.2,27.2\" class=\"e\" stroke-width=\"2.8\"/><polyline points=\"3,46.5 45,46.5\" class=\"e\" stroke-width=\"1.2\"/>",
  "tbar-poitrine": "<polyline points=\"10,37 31,21\" class=\"e\" stroke-width=\"3\"/><polyline points=\"14,34 16,46\" class=\"e\" stroke-width=\"1.8\"/><polyline points=\"3,44 14,44\" class=\"e\" stroke-width=\"2.6\"/><circle cx=\"36\" cy=\"18\" r=\"3.4\" class=\"kf\"/><polyline points=\"31,21.5 14,32 8,37 7,44\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"31,21.5 32,31 33,39\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"29,39.5 37,39.5\" class=\"e\" stroke-width=\"2.4\"/><polyline points=\"33,39.5 44,33\" class=\"e\" stroke-width=\"2\"/><circle cx=\"44\" cy=\"33\" r=\"3.6\" class=\"e\" stroke-width=\"2.2\"/><circle cx=\"44\" cy=\"33\" r=\"1.1\" class=\"ef\"/><polyline points=\"3,46.5 45,46.5\" class=\"e\" stroke-width=\"1.2\"/>",
  "row-machine-large": "<polyline points=\"3,46.5 45,46.5\" class=\"e\" stroke-width=\"1.2\"/><polyline points=\"8,44 43,44\" class=\"e\" stroke-width=\"2.4\"/><polyline points=\"9,30 21,31.5\" class=\"e\" stroke-width=\"2.6\"/><polyline points=\"15,31 15,44\" class=\"e\" stroke-width=\"1.8\"/><polyline points=\"26,14 26,25\" class=\"e\" stroke-width=\"3.4\"/><polyline points=\"26,25 30,33\" class=\"e\" stroke-width=\"1.6\"/><polyline points=\"31,41 37,38.5\" class=\"e\" stroke-width=\"2.6\"/><polyline points=\"40,42 24,19\" class=\"e\" stroke-width=\"2.4\"/><circle cx=\"40\" cy=\"42\" r=\"1.8\" class=\"ef\"/><circle cx=\"42.5\" cy=\"35.5\" r=\"3.6\" class=\"e\" stroke-width=\"2.2\"/><circle cx=\"42.5\" cy=\"35.5\" r=\"1.1\" class=\"ef\"/><polyline points=\"24,16 24,22\" class=\"e\" stroke-width=\"2.8\"/><circle cx=\"19.5\" cy=\"10\" r=\"3.4\" class=\"kf\"/><polyline points=\"18,15.5 14.5,30 27,25.5 33,39.5\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"18,15.5 10,14 24,19\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"8,11 2.5,11\" class=\"e\" stroke-width=\"1.5\"/><polyline points=\"4.65,9.53 2.5,11 4.65,12.47\" class=\"e\" stroke-width=\"1.5\"/>",
  "row-machine-serree": "<polyline points=\"3,46.5 45,46.5\" class=\"e\" stroke-width=\"1.2\"/><polyline points=\"8,44 43,44\" class=\"e\" stroke-width=\"2.4\"/><polyline points=\"9,30 21,31.5\" class=\"e\" stroke-width=\"2.6\"/><polyline points=\"15,31 15,44\" class=\"e\" stroke-width=\"1.8\"/><polyline points=\"26,14 26,25\" class=\"e\" stroke-width=\"3.4\"/><polyline points=\"26,25 30,33\" class=\"e\" stroke-width=\"1.6\"/><polyline points=\"31,41 37,38.5\" class=\"e\" stroke-width=\"2.6\"/><polyline points=\"40,42 24,22\" class=\"e\" stroke-width=\"2.4\"/><circle cx=\"40\" cy=\"42\" r=\"1.8\" class=\"ef\"/><circle cx=\"42.5\" cy=\"35.5\" r=\"3.6\" class=\"e\" stroke-width=\"2.2\"/><circle cx=\"42.5\" cy=\"35.5\" r=\"1.1\" class=\"ef\"/><polyline points=\"22,22 26,22\" class=\"e\" stroke-width=\"2.8\"/><circle cx=\"19.5\" cy=\"10\" r=\"3.4\" class=\"kf\"/><polyline points=\"18,15.5 14.5,30 27,25.5 33,39.5\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"18,15.5 13,24 24,22\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"10,26 4,27.5\" class=\"e\" stroke-width=\"1.5\"/><polyline points=\"5.73,25.56 4,27.5 6.44,28.4\" class=\"e\" stroke-width=\"1.5\"/>",
  "row-guide-large": "<polyline points=\"3,46.5 45,46.5\" class=\"e\" stroke-width=\"1.2\"/><rect x=\"38\" y=\"9\" width=\"7\" height=\"34\" rx=\"1\" class=\"e\" stroke-width=\"1.6\"/><polyline points=\"39.5,31 43.5,31\" class=\"e\" stroke-width=\"1.4\"/><polyline points=\"39.5,34 43.5,34\" class=\"e\" stroke-width=\"1.4\"/><polyline points=\"39.5,37 43.5,37\" class=\"e\" stroke-width=\"1.4\"/><polyline points=\"39.5,40 43.5,40\" class=\"e\" stroke-width=\"1.4\"/><circle cx=\"41.5\" cy=\"5\" r=\"2.3\" class=\"e\" stroke-width=\"1.6\"/><polyline points=\"41.5,7.3 41.5,9\" class=\"e\" stroke-width=\"1.2\"/><polyline points=\"9,30 21,31.5\" class=\"e\" stroke-width=\"2.6\"/><polyline points=\"15,31 15,46\" class=\"e\" stroke-width=\"1.8\"/><polyline points=\"26,14 26,25\" class=\"e\" stroke-width=\"3.4\"/><polyline points=\"26,25 29,33\" class=\"e\" stroke-width=\"1.6\"/><polyline points=\"31,41 36,39\" class=\"e\" stroke-width=\"2.6\"/><polyline points=\"33.5,40 33.5,46\" class=\"e\" stroke-width=\"1.6\"/><polyline points=\"39.5,5 35,5 24,19\" class=\"e\" stroke-width=\"1.2\"/><polyline points=\"24,16 24,22\" class=\"e\" stroke-width=\"2.8\"/><circle cx=\"19.5\" cy=\"10\" r=\"3.4\" class=\"kf\"/><polyline points=\"18,15.5 14.5,30 27,25.5 32,39.5\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"18,15.5 10,14 24,19\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"8,11 2.5,11\" class=\"e\" stroke-width=\"1.5\"/><polyline points=\"4.65,9.53 2.5,11 4.65,12.47\" class=\"e\" stroke-width=\"1.5\"/>",
  "row-guide-serree": "<polyline points=\"3,46.5 45,46.5\" class=\"e\" stroke-width=\"1.2\"/><rect x=\"38\" y=\"9\" width=\"7\" height=\"34\" rx=\"1\" class=\"e\" stroke-width=\"1.6\"/><polyline points=\"39.5,31 43.5,31\" class=\"e\" stroke-width=\"1.4\"/><polyline points=\"39.5,34 43.5,34\" class=\"e\" stroke-width=\"1.4\"/><polyline points=\"39.5,37 43.5,37\" class=\"e\" stroke-width=\"1.4\"/><polyline points=\"39.5,40 43.5,40\" class=\"e\" stroke-width=\"1.4\"/><circle cx=\"41.5\" cy=\"5\" r=\"2.3\" class=\"e\" stroke-width=\"1.6\"/><polyline points=\"41.5,7.3 41.5,9\" class=\"e\" stroke-width=\"1.2\"/><polyline points=\"9,30 21,31.5\" class=\"e\" stroke-width=\"2.6\"/><polyline points=\"15,31 15,46\" class=\"e\" stroke-width=\"1.8\"/><polyline points=\"26,14 26,25\" class=\"e\" stroke-width=\"3.4\"/><polyline points=\"26,25 29,33\" class=\"e\" stroke-width=\"1.6\"/><polyline points=\"31,41 36,39\" class=\"e\" stroke-width=\"2.6\"/><polyline points=\"33.5,40 33.5,46\" class=\"e\" stroke-width=\"1.6\"/><polyline points=\"39.5,5 35,5 24,22\" class=\"e\" stroke-width=\"1.2\"/><polyline points=\"22,22 26,22\" class=\"e\" stroke-width=\"2.8\"/><circle cx=\"19.5\" cy=\"10\" r=\"3.4\" class=\"kf\"/><polyline points=\"18,15.5 14.5,30 27,25.5 32,39.5\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"18,15.5 13,24 24,22\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"10,26 4,27.5\" class=\"e\" stroke-width=\"1.5\"/><polyline points=\"5.73,25.56 4,27.5 6.44,28.4\" class=\"e\" stroke-width=\"1.5\"/>",
  "row-div": "<polyline points=\"4,34 22,34\" class=\"e\" stroke-width=\"2.8\"/><polyline points=\"8,34 8,46\" class=\"e\" stroke-width=\"1.8\"/><polyline points=\"18,34 18,46\" class=\"e\" stroke-width=\"1.8\"/><polyline points=\"37,30 37,40\" class=\"e\" stroke-width=\"2.4\"/><polyline points=\"3,46.5 45,46.5\" class=\"e\" stroke-width=\"1.2\"/><polyline points=\"31,21 31,27\" class=\"e\" stroke-width=\"2.6\"/><polyline points=\"34,19 34,25\" class=\"e\" stroke-width=\"2.6\"/><circle cx=\"16\" cy=\"12.5\" r=\"3.4\" class=\"kf\"/><polyline points=\"16,18 14,33 27,32 36,33\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"16,18 24,20 33,22\" class=\"k\" stroke-width=\"3.2\" opacity=\"0.38\"/><polyline points=\"16,18 22,24 30,24\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"13,21 5,17\" class=\"e\" stroke-width=\"1.5\"/><polyline points=\"7.58,16.65 5,17 6.26,19.27\" class=\"e\" stroke-width=\"1.5\"/><polyline points=\"13,25 5,29\" class=\"e\" stroke-width=\"1.5\"/><polyline points=\"6.26,26.73 5,29 7.58,29.35\" class=\"e\" stroke-width=\"1.5\"/>",
  "face-pull": "<polyline points=\"45,2 45,46\" class=\"e\" stroke-width=\"1.6\"/><circle cx=\"45\" cy=\"12\" r=\"2.3\" class=\"e\" stroke-width=\"1.6\"/><polyline points=\"43,12 32,11\" class=\"e\" stroke-width=\"1.2\"/><circle cx=\"21\" cy=\"9\" r=\"3.4\" class=\"kf\"/><polyline points=\"21,14 21,29 22,37.5 22,46\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"21,14 27,7 31,11\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"3,46.5 44,46.5\" class=\"e\" stroke-width=\"1.2\"/>",
  "oiseau": "<circle cx=\"24\" cy=\"16.5\" r=\"3.4\" class=\"kf\"/><polyline points=\"12,23 19,22 29,22 36,23\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"12,23 5,25\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"36,23 43,25\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"24,22 24,28\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"21,46 20,36 24,28 28,36 27,46\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"5,22.8 5,29.2\" class=\"e\" stroke-width=\"2\"/><polyline points=\"2.8,22.8 7.2,22.8\" class=\"e\" stroke-width=\"2.8\"/><polyline points=\"2.8,29.2 7.2,29.2\" class=\"e\" stroke-width=\"2.8\"/><polyline points=\"43,22.8 43,29.2\" class=\"e\" stroke-width=\"2\"/><polyline points=\"40.8,22.8 45.2,22.8\" class=\"e\" stroke-width=\"2.8\"/><polyline points=\"40.8,29.2 45.2,29.2\" class=\"e\" stroke-width=\"2.8\"/><polyline points=\"3,46.5 45,46.5\" class=\"e\" stroke-width=\"1.2\"/>",
  "oiseau-machine": "<polyline points=\"15,36 33,36\" class=\"e\" stroke-width=\"2.6\"/><polyline points=\"24,36 24,46\" class=\"e\" stroke-width=\"1.8\"/><polyline points=\"24,36 24,8\" class=\"e\" stroke-width=\"1.6\"/><polyline points=\"4,12 4,22\" class=\"e\" stroke-width=\"3\"/><polyline points=\"44,12 44,22\" class=\"e\" stroke-width=\"3\"/><circle cx=\"24\" cy=\"10\" r=\"3.4\" class=\"kf\"/><polyline points=\"11,17 19,16 29,16 37,17\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"11,17 4,17\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"37,17 44,17\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"24,16 24,34\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"18,46 19,36 24,34 29,36 30,46\" class=\"k\" stroke-width=\"3.2\"/>",
  "shrug": "<circle cx=\"24\" cy=\"8.5\" r=\"3.4\" class=\"kf\"/><polyline points=\"17,21 19,13 29,13 31,21\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"17,21 16.5,29\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"31,21 31.5,29\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"24,13 24,29\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"21,46 21.5,37.5 24,29 26.5,37.5 27,46\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"16.5,27.8 16.5,34.2\" class=\"e\" stroke-width=\"2\"/><polyline points=\"14.3,27.8 18.7,27.8\" class=\"e\" stroke-width=\"2.8\"/><polyline points=\"14.3,34.2 18.7,34.2\" class=\"e\" stroke-width=\"2.8\"/><polyline points=\"31.5,27.8 31.5,34.2\" class=\"e\" stroke-width=\"2\"/><polyline points=\"29.3,27.8 33.7,27.8\" class=\"e\" stroke-width=\"2.8\"/><polyline points=\"29.3,34.2 33.7,34.2\" class=\"e\" stroke-width=\"2.8\"/><polyline points=\"3,46.5 45,46.5\" class=\"e\" stroke-width=\"1.2\"/><polyline points=\"11,11 11,5\" class=\"e\" stroke-width=\"1.4\"/><polyline points=\"9,7 11,5 13,7\" class=\"e\" stroke-width=\"1.4\"/><polyline points=\"37,11 37,5\" class=\"e\" stroke-width=\"1.4\"/><polyline points=\"35,7 37,5 39,7\" class=\"e\" stroke-width=\"1.4\"/>",
  "ext-lombaire": "<polyline points=\"14,46 22,30\" class=\"e\" stroke-width=\"2\"/><polyline points=\"19,31 26,28\" class=\"e\" stroke-width=\"3.2\"/><polyline points=\"6,44 10,42\" class=\"e\" stroke-width=\"3\"/><circle cx=\"36\" cy=\"19\" r=\"3.4\" class=\"kf\"/><polyline points=\"32,22 22,28 14,37 8,44\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"32,22 34,27 36,24\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"3,46.5 45,46.5\" class=\"e\" stroke-width=\"1.2\"/>",
  "curl-barre": "<circle cx=\"21\" cy=\"7.5\" r=\"3.4\" class=\"kf\"/><polyline points=\"21,13 21,29 21,37.5 21,46\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"21,13 21,22 29,16\" class=\"k\" stroke-width=\"3.2\"/><circle cx=\"30\" cy=\"16\" r=\"3.6\" class=\"e\" stroke-width=\"2.2\"/><circle cx=\"30\" cy=\"16\" r=\"1.1\" class=\"ef\"/><polyline points=\"3,46.5 45,46.5\" class=\"e\" stroke-width=\"1.2\"/>",
  "curl-halt": "<circle cx=\"24\" cy=\"8\" r=\"3.4\" class=\"kf\"/><polyline points=\"17,21 19,14 29,14 31,21\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"17,21 13,15\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"31,21 35,15\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"24,14 24,29\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"21,46 21.5,37.5 24,29 26.5,37.5 27,46\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"10.44,14 15.56,14\" class=\"e\" stroke-width=\"2\"/><polyline points=\"10.44,11.8 10.44,16.2\" class=\"e\" stroke-width=\"2.8\"/><polyline points=\"15.56,11.8 15.56,16.2\" class=\"e\" stroke-width=\"2.8\"/><polyline points=\"32.44,14 37.56,14\" class=\"e\" stroke-width=\"2\"/><polyline points=\"32.44,11.8 32.44,16.2\" class=\"e\" stroke-width=\"2.8\"/><polyline points=\"37.56,11.8 37.56,16.2\" class=\"e\" stroke-width=\"2.8\"/><polyline points=\"3,46.5 45,46.5\" class=\"e\" stroke-width=\"1.2\"/>",
  "curl-marteau": "<circle cx=\"21\" cy=\"7.5\" r=\"3.4\" class=\"kf\"/><polyline points=\"21,13 21,29 21,37.5 21,46\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"21,13 21,22 29.4,15.7\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"27.36,11.78 32.64,18.82\" class=\"e\" stroke-width=\"2\"/><polyline points=\"25.44,13.22 29.28,10.34\" class=\"e\" stroke-width=\"2.8\"/><polyline points=\"30.72,20.26 34.56,17.38\" class=\"e\" stroke-width=\"2.8\"/><polyline points=\"3,46.5 45,46.5\" class=\"e\" stroke-width=\"1.2\"/>",
  "curl-incl": "<polyline points=\"13,41 34,25\" class=\"e\" stroke-width=\"2.8\"/><polyline points=\"16,39 16,46\" class=\"e\" stroke-width=\"1.8\"/><polyline points=\"6,36 14,36\" class=\"e\" stroke-width=\"2.6\"/><circle cx=\"32\" cy=\"19.5\" r=\"3.4\" class=\"kf\"/><polyline points=\"28,24 14,35 6,33 7,46\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"28,24 25,32 31,36\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"29.44,37 34.56,37\" class=\"e\" stroke-width=\"2\"/><polyline points=\"29.44,34.8 29.44,39.2\" class=\"e\" stroke-width=\"2.8\"/><polyline points=\"34.56,34.8 34.56,39.2\" class=\"e\" stroke-width=\"2.8\"/>",
  "ext-pb-corde": "<polyline points=\"36,2 36,46\" class=\"e\" stroke-width=\"1.6\"/><circle cx=\"36\" cy=\"4\" r=\"2.3\" class=\"e\" stroke-width=\"1.6\"/><polyline points=\"34.5,5.5 28,29\" class=\"e\" stroke-width=\"1.2\"/><polyline points=\"28,29 25.5,34\" class=\"e\" stroke-width=\"1.2\"/><polyline points=\"28,29 30.5,34\" class=\"e\" stroke-width=\"1.2\"/><circle cx=\"25.5\" cy=\"34.4\" r=\"1.3\" class=\"ef\"/><circle cx=\"30.5\" cy=\"34.4\" r=\"1.3\" class=\"ef\"/><circle cx=\"20\" cy=\"8\" r=\"3.4\" class=\"kf\"/><polyline points=\"20,13.5 20,29 20,37.5 20,46\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"20,13.5 21,22 28,29\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"3,46.5 44,46.5\" class=\"e\" stroke-width=\"1.2\"/>",
  "ext-pb-v": "<polyline points=\"36,2 36,46\" class=\"e\" stroke-width=\"1.6\"/><circle cx=\"36\" cy=\"4\" r=\"2.3\" class=\"e\" stroke-width=\"1.6\"/><polyline points=\"34.5,5.5 28,29\" class=\"e\" stroke-width=\"1.2\"/><polyline points=\"24,34 28,29 32,34\" class=\"e\" stroke-width=\"2.2\"/><circle cx=\"20\" cy=\"8\" r=\"3.4\" class=\"kf\"/><polyline points=\"20,13.5 20,29 20,37.5 20,46\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"20,13.5 21,22 28,29\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"3,46.5 44,46.5\" class=\"e\" stroke-width=\"1.2\"/>",
  "ext-pb-barre": "<polyline points=\"36,2 36,46\" class=\"e\" stroke-width=\"1.6\"/><circle cx=\"36\" cy=\"4\" r=\"2.3\" class=\"e\" stroke-width=\"1.6\"/><polyline points=\"34.5,5.5 28,29\" class=\"e\" stroke-width=\"1.2\"/><polyline points=\"23,30 33,30\" class=\"e\" stroke-width=\"2.6\"/><circle cx=\"20\" cy=\"8\" r=\"3.4\" class=\"kf\"/><polyline points=\"20,13.5 20,29 20,37.5 20,46\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"20,13.5 21,22 28,29\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"3,46.5 44,46.5\" class=\"e\" stroke-width=\"1.2\"/>",
  "ext-pb-inv": "<polyline points=\"36,2 36,46\" class=\"e\" stroke-width=\"1.6\"/><circle cx=\"36\" cy=\"4\" r=\"2.3\" class=\"e\" stroke-width=\"1.6\"/><polyline points=\"34.5,5.5 28,29\" class=\"e\" stroke-width=\"1.2\"/><polyline points=\"23,28 33,28\" class=\"e\" stroke-width=\"2.6\"/><polyline points=\"28,32 28,29.5\" class=\"e\" stroke-width=\"1.4\"/><polyline points=\"26.4,30.6 28,28.6 29.6,30.6\" class=\"e\" stroke-width=\"1.4\"/><circle cx=\"20\" cy=\"8\" r=\"3.4\" class=\"kf\"/><polyline points=\"20,13.5 20,29 20,37.5 20,46\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"20,13.5 21,22 28,29\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"3,46.5 44,46.5\" class=\"e\" stroke-width=\"1.2\"/>",
  "ext-pb-1b": "<polyline points=\"36,2 36,46\" class=\"e\" stroke-width=\"1.6\"/><circle cx=\"36\" cy=\"4\" r=\"2.3\" class=\"e\" stroke-width=\"1.6\"/><polyline points=\"34.5,5.5 28,29\" class=\"e\" stroke-width=\"1.2\"/><polyline points=\"25.5,29 30.5,29 28,33 25.5,29\" class=\"e\" stroke-width=\"1.6\"/><circle cx=\"20\" cy=\"8\" r=\"3.4\" class=\"kf\"/><polyline points=\"20,13.5 20,29 20,37.5 20,46\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"20,13.5 21,22 28,29\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"20,13.5 19,22 19,29\" class=\"k\" stroke-width=\"3.2\" opacity=\"0.38\"/><polyline points=\"3,46.5 44,46.5\" class=\"e\" stroke-width=\"1.2\"/>",
  "ext-pb-1b-nu": "<polyline points=\"36,2 36,46\" class=\"e\" stroke-width=\"1.6\"/><circle cx=\"36\" cy=\"4\" r=\"2.3\" class=\"e\" stroke-width=\"1.6\"/><polyline points=\"34.5,5.5 28,29\" class=\"e\" stroke-width=\"1.2\"/><circle cx=\"28\" cy=\"29.5\" r=\"1.8\" class=\"ef\"/><circle cx=\"20\" cy=\"8\" r=\"3.4\" class=\"kf\"/><polyline points=\"20,13.5 20,29 20,37.5 20,46\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"20,13.5 21,22 28,29\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"20,13.5 19,22 19,29\" class=\"k\" stroke-width=\"3.2\" opacity=\"0.38\"/><polyline points=\"3,46.5 44,46.5\" class=\"e\" stroke-width=\"1.2\"/>",
  "ext-pt-corde": "<polyline points=\"4,2 4,46\" class=\"e\" stroke-width=\"1.6\"/><circle cx=\"4\" cy=\"6\" r=\"2.3\" class=\"e\" stroke-width=\"1.6\"/><polyline points=\"6,6 24,8\" class=\"e\" stroke-width=\"1.2\"/><polyline points=\"24,8 22,10\" class=\"e\" stroke-width=\"1.2\"/><polyline points=\"24,8 26,10\" class=\"e\" stroke-width=\"1.2\"/><circle cx=\"29\" cy=\"14\" r=\"3.4\" class=\"kf\"/><polyline points=\"27,19 23,32 30,39 34,46\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"23,32 18,39 13,46\" class=\"k\" stroke-width=\"3.2\" opacity=\"0.38\"/><polyline points=\"27,19 31,10 24,8\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"3,46.5 45,46.5\" class=\"e\" stroke-width=\"1.2\"/>",
  "ext-pt-barre": "<polyline points=\"4,2 4,46\" class=\"e\" stroke-width=\"1.6\"/><circle cx=\"4\" cy=\"6\" r=\"2.3\" class=\"e\" stroke-width=\"1.6\"/><polyline points=\"6,6 24,8\" class=\"e\" stroke-width=\"1.2\"/><polyline points=\"24,5.5 24,10.5\" class=\"e\" stroke-width=\"2.6\"/><circle cx=\"29\" cy=\"14\" r=\"3.4\" class=\"kf\"/><polyline points=\"27,19 23,32 30,39 34,46\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"23,32 18,39 13,46\" class=\"k\" stroke-width=\"3.2\" opacity=\"0.38\"/><polyline points=\"27,19 31,10 24,8\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"3,46.5 45,46.5\" class=\"e\" stroke-width=\"1.2\"/>",
  "ext-pt-1b": "<polyline points=\"4,2 4,46\" class=\"e\" stroke-width=\"1.6\"/><circle cx=\"4\" cy=\"6\" r=\"2.3\" class=\"e\" stroke-width=\"1.6\"/><polyline points=\"6,6 24,8\" class=\"e\" stroke-width=\"1.2\"/><polyline points=\"22.5,6.5 25.5,6.5 24,9.5 22.5,6.5\" class=\"e\" stroke-width=\"1.4\"/><circle cx=\"29\" cy=\"14\" r=\"3.4\" class=\"kf\"/><polyline points=\"27,19 23,32 30,39 34,46\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"23,32 18,39 13,46\" class=\"k\" stroke-width=\"3.2\" opacity=\"0.38\"/><polyline points=\"27,19 31,10 24,8\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"3,46.5 45,46.5\" class=\"e\" stroke-width=\"1.2\"/><polyline points=\"27,19 26,27 27,33\" class=\"k\" stroke-width=\"3.2\" opacity=\"0.38\"/>",
  "ext-katana": "<polyline points=\"4,2 4,46\" class=\"e\" stroke-width=\"1.6\"/><circle cx=\"4\" cy=\"41\" r=\"2.3\" class=\"e\" stroke-width=\"1.6\"/><polyline points=\"6,41 30,6\" class=\"e\" stroke-width=\"1.2\"/><circle cx=\"24\" cy=\"10\" r=\"3.4\" class=\"kf\"/><polyline points=\"17,22 19,16 29,16 33,6\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"17,22 17,29\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"33,6 30,6\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"24,16 24,30\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"21,46 21.5,38.5 24,30 26.5,38.5 27,46\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"3,46.5 45,46.5\" class=\"e\" stroke-width=\"1.2\"/>",
  "kickback-poulie": "<polyline points=\"45,2 45,46\" class=\"e\" stroke-width=\"1.6\"/><circle cx=\"45\" cy=\"40\" r=\"2.3\" class=\"e\" stroke-width=\"1.6\"/><polyline points=\"43,40 13,28\" class=\"e\" stroke-width=\"1.2\"/><circle cx=\"36\" cy=\"15.5\" r=\"3.4\" class=\"kf\"/><polyline points=\"31,19 15,25 19,36 16,46\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"31,19 23,22 13,27\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"3,46.5 45,46.5\" class=\"e\" stroke-width=\"1.2\"/>",
  "ext-croisee": "<polyline points=\"4,2 4,46\" class=\"e\" stroke-width=\"1.6\"/><circle cx=\"4\" cy=\"6\" r=\"2.3\" class=\"e\" stroke-width=\"1.6\"/><polyline points=\"6,6 42,24\" class=\"e\" stroke-width=\"1.2\"/><circle cx=\"24\" cy=\"10\" r=\"3.4\" class=\"kf\"/><polyline points=\"17,22 19,16 29,16 34,19\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"17,22 18,29\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"34,19 42,24\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"24,16 24,30\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"21,46 21.5,38.5 24,30 26.5,38.5 27,46\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"3,46.5 45,46.5\" class=\"e\" stroke-width=\"1.2\"/>",
  "ext-banc-poulie": "<polyline points=\"46,2 46,46\" class=\"e\" stroke-width=\"1.6\"/><circle cx=\"46\" cy=\"40\" r=\"2.3\" class=\"e\" stroke-width=\"1.6\"/><polyline points=\"44,40 40,21\" class=\"e\" stroke-width=\"1.2\"/><polyline points=\"6,32 40,32\" class=\"e\" stroke-width=\"2.8\"/><polyline points=\"9,32 9,46\" class=\"e\" stroke-width=\"1.8\"/><polyline points=\"37,32 37,46\" class=\"e\" stroke-width=\"1.8\"/><circle cx=\"36\" cy=\"28.4\" r=\"3.4\" class=\"kf\"/><polyline points=\"31,30 15,30 8,27 10,46\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"31,30 33,17 40,21\" class=\"k\" stroke-width=\"3.2\"/>",
  "ext-halt": "<circle cx=\"18\" cy=\"12.5\" r=\"3.4\" class=\"kf\"/><polyline points=\"22,17.5 21,31 21,38.5 21,46\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"22,17.5 26.5,6.5 19,3.5\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"14.94,3.5 20.06,3.5\" class=\"e\" stroke-width=\"2\"/><polyline points=\"14.94,1.3 14.94,5.7\" class=\"e\" stroke-width=\"2.8\"/><polyline points=\"20.06,1.3 20.06,5.7\" class=\"e\" stroke-width=\"2.8\"/><polyline points=\"3,46.5 45,46.5\" class=\"e\" stroke-width=\"1.2\"/>",
  "squat": "<circle cx=\"29\" cy=\"11\" r=\"3.4\" class=\"kf\"/><polyline points=\"25,16.5 15,30 27,34 21,46\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"25,16.5 19,21 21,16\" class=\"k\" stroke-width=\"3.2\"/><circle cx=\"22\" cy=\"15\" r=\"4.4\" class=\"e\" stroke-width=\"2.2\"/><circle cx=\"22\" cy=\"15\" r=\"1.1\" class=\"ef\"/><polyline points=\"3,46.5 45,46.5\" class=\"e\" stroke-width=\"1.2\"/>",
  "front-squat": "<circle cx=\"25\" cy=\"10.5\" r=\"3.4\" class=\"kf\"/><polyline points=\"23,16 17,30 29,34 23,46\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"23,16 30,19 28,15.5\" class=\"k\" stroke-width=\"3.2\"/><circle cx=\"28\" cy=\"16.5\" r=\"3.8\" class=\"e\" stroke-width=\"2.2\"/><circle cx=\"28\" cy=\"16.5\" r=\"1.1\" class=\"ef\"/><polyline points=\"3,46.5 45,46.5\" class=\"e\" stroke-width=\"1.2\"/>",
  "squat-halt": "<circle cx=\"28\" cy=\"11\" r=\"3.4\" class=\"kf\"/><polyline points=\"25,16.5 16,30 28,34 22,46\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"25,16.5 24,24 24,32\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"21.44,33 26.56,33\" class=\"e\" stroke-width=\"2\"/><polyline points=\"21.44,30.8 21.44,35.2\" class=\"e\" stroke-width=\"2.8\"/><polyline points=\"26.56,30.8 26.56,35.2\" class=\"e\" stroke-width=\"2.8\"/><polyline points=\"3,46.5 45,46.5\" class=\"e\" stroke-width=\"1.2\"/>",
  "fentes": "<circle cx=\"25\" cy=\"8\" r=\"3.4\" class=\"kf\"/><polyline points=\"25,13.5 24,28 33,33 33,46\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"24,28 18,40 10,43\" class=\"k\" stroke-width=\"3.2\" opacity=\"0.38\"/><polyline points=\"25,13.5 25,22 25,30\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"25,27.8 25,34.2\" class=\"e\" stroke-width=\"2\"/><polyline points=\"22.8,27.8 27.2,27.8\" class=\"e\" stroke-width=\"2.8\"/><polyline points=\"22.8,34.2 27.2,34.2\" class=\"e\" stroke-width=\"2.8\"/><polyline points=\"3,46.5 45,46.5\" class=\"e\" stroke-width=\"1.2\"/><polyline points=\"36,41 42,41\" class=\"e\" stroke-width=\"1.4\"/><polyline points=\"39.5,38.8 42,41 39.5,43.2\" class=\"e\" stroke-width=\"1.4\"/>",
  "hack-squat": "<polyline points=\"3,46 45,46\" class=\"e\" stroke-width=\"1.6\"/><polyline points=\"30,43 13.2,11\" class=\"e\" stroke-width=\"2.6\"/><polyline points=\"30,43 30,46\" class=\"e\" stroke-width=\"1.8\"/><polyline points=\"36,37.5 46,33\" class=\"e\" stroke-width=\"2.8\"/><polyline points=\"41,35.3 41,46\" class=\"e\" stroke-width=\"1.8\"/><polyline points=\"13.6,13.6 17.6,11.6\" class=\"e\" stroke-width=\"3\"/><circle cx=\"21.4\" cy=\"8.6\" r=\"3.4\" class=\"kf\"/><polyline points=\"20.3,14.4 27.8,28.4 38,21.5 41.5,35.4\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"20.3,14.4 24,22 28.5,20.5\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"27,20.5 31,20.5\" class=\"e\" stroke-width=\"2.6\"/>",
  "pendulum-squat": "<polyline points=\"3,46.5 45,46.5\" class=\"e\" stroke-width=\"1.2\"/><polyline points=\"6,46 6,9\" class=\"e\" stroke-width=\"2.2\"/><polyline points=\"6,38 15,46\" class=\"e\" stroke-width=\"1.6\"/><polyline points=\"6,9 19,6.5 12.2,30\" class=\"e\" stroke-width=\"2.4\"/><circle cx=\"6\" cy=\"9\" r=\"2\" class=\"ef\"/><polyline points=\"18.6,9.5 23.5,11\" class=\"e\" stroke-width=\"3\"/><circle cx=\"9.4\" cy=\"22\" r=\"4\" class=\"e\" stroke-width=\"2.2\"/><circle cx=\"9.4\" cy=\"22\" r=\"1.1\" class=\"ef\"/><polyline points=\"26,44 43,37.5\" class=\"e\" stroke-width=\"2.8\"/><polyline points=\"36,40.5 36,46\" class=\"e\" stroke-width=\"1.8\"/><circle cx=\"26.4\" cy=\"8\" r=\"3.4\" class=\"kf\"/><polyline points=\"22.6,14.6 15.6,31.8 30.6,25.6 33.6,38.6\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"22.6,14.6 25.4,21.4 31,18.6\" class=\"k\" stroke-width=\"3.2\"/>",
  "presse-incl": "<polyline points=\"3,46.5 45,46.5\" class=\"e\" stroke-width=\"1.2\"/><polyline points=\"22,43 45,20\" class=\"e\" stroke-width=\"1.8\"/><polyline points=\"43,22 43,46\" class=\"e\" stroke-width=\"1.8\"/><polyline points=\"22,43 22,46\" class=\"e\" stroke-width=\"1.8\"/><polyline points=\"3.5,24.5 15,40 22,40.5\" class=\"e\" stroke-width=\"2.8\"/><polyline points=\"9,32 9,46\" class=\"e\" stroke-width=\"1.8\"/><polyline points=\"28.5,13.5 39.5,24.5\" class=\"e\" stroke-width=\"2.8\"/><circle cx=\"38.4\" cy=\"14.2\" r=\"4.2\" class=\"e\" stroke-width=\"2.2\"/><circle cx=\"38.4\" cy=\"14.2\" r=\"1.1\" class=\"ef\"/><circle cx=\"7.6\" cy=\"18.6\" r=\"3.4\" class=\"kf\"/><polyline points=\"8.6,24.6 17.8,36 21.6,22.2 31.4,19.2\" class=\"k\" stroke-width=\"3.2\"/>",
  "presse-horiz": "<polyline points=\"3,46.5 45,46.5\" class=\"e\" stroke-width=\"1.2\"/><polyline points=\"4.5,13 7,34.5 20,34.5\" class=\"e\" stroke-width=\"2.8\"/><polyline points=\"12,34.5 12,46\" class=\"e\" stroke-width=\"1.8\"/><polyline points=\"12,41 37,41\" class=\"e\" stroke-width=\"1.8\"/><polyline points=\"31.5,17 31.5,33\" class=\"e\" stroke-width=\"2.8\"/><polyline points=\"31.5,33 31.5,41\" class=\"e\" stroke-width=\"1.8\"/><rect x=\"37\" y=\"9\" width=\"8\" height=\"35\" rx=\"1\" class=\"e\" stroke-width=\"1.6\"/><polyline points=\"39,30 43,30\" class=\"e\" stroke-width=\"1.4\"/><polyline points=\"39,33 43,33\" class=\"e\" stroke-width=\"1.4\"/><polyline points=\"39,36 43,36\" class=\"e\" stroke-width=\"1.4\"/><polyline points=\"39,39 43,39\" class=\"e\" stroke-width=\"1.4\"/><circle cx=\"11.4\" cy=\"9.6\" r=\"3.4\" class=\"kf\"/><polyline points=\"10,15.6 12,31 21.6,21 29.3,26\" class=\"k\" stroke-width=\"3.2\"/>",
  "fente-bulg": "<polyline points=\"2,30 14,30\" class=\"e\" stroke-width=\"2.8\"/><polyline points=\"5,30 5,46\" class=\"e\" stroke-width=\"1.8\"/><polyline points=\"11,30 11,46\" class=\"e\" stroke-width=\"1.8\"/><circle cx=\"27\" cy=\"9\" r=\"3.4\" class=\"kf\"/><polyline points=\"27,14.5 25,30 35,37 34,46\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"25,30 18,38 11,30\" class=\"k\" stroke-width=\"3.2\" opacity=\"0.38\"/><polyline points=\"27,14.5 27,23 27,31\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"27,29.8 27,36.2\" class=\"e\" stroke-width=\"2\"/><polyline points=\"24.8,29.8 29.2,29.8\" class=\"e\" stroke-width=\"2.8\"/><polyline points=\"24.8,36.2 29.2,36.2\" class=\"e\" stroke-width=\"2.8\"/><polyline points=\"3,46.5 45,46.5\" class=\"e\" stroke-width=\"1.2\"/>",
  "sdtr-barre": "<circle cx=\"37\" cy=\"17\" r=\"3.4\" class=\"kf\"/><polyline points=\"32,20 16,25 18,36 16,46\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"32,20 30,36\" class=\"k\" stroke-width=\"3.2\"/><circle cx=\"30\" cy=\"37\" r=\"4.4\" class=\"e\" stroke-width=\"2.2\"/><circle cx=\"30\" cy=\"37\" r=\"1.1\" class=\"ef\"/><polyline points=\"3,46.5 45,46.5\" class=\"e\" stroke-width=\"1.2\"/>",
  "sdtr-halt": "<circle cx=\"37\" cy=\"17\" r=\"3.4\" class=\"kf\"/><polyline points=\"32,20 16,25 18,36 16,46\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"32,20 30,36\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"26.8,37 33.2,37\" class=\"e\" stroke-width=\"2\"/><polyline points=\"26.8,34.8 26.8,39.2\" class=\"e\" stroke-width=\"2.8\"/><polyline points=\"33.2,34.8 33.2,39.2\" class=\"e\" stroke-width=\"2.8\"/><polyline points=\"3,46.5 45,46.5\" class=\"e\" stroke-width=\"1.2\"/>",
  "sdt-conv": "<circle cx=\"35\" cy=\"19\" r=\"3.4\" class=\"kf\"/><polyline points=\"31,22.5 14,27 26,34 22,46\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"31,22.5 29,37\" class=\"k\" stroke-width=\"3.2\"/><circle cx=\"29\" cy=\"41.6\" r=\"4.4\" class=\"e\" stroke-width=\"2.2\"/><circle cx=\"29\" cy=\"41.6\" r=\"1.1\" class=\"ef\"/><polyline points=\"3,46.5 45,46.5\" class=\"e\" stroke-width=\"1.2\"/>",
  "sdt-trap": "<polyline points=\"6,35 12,29 36,29 42,35 36,41 12,41 6,35\" class=\"e\" stroke-width=\"1.6\"/><polyline points=\"2,35 6,35\" class=\"e\" stroke-width=\"1.6\"/><polyline points=\"42,35 46,35\" class=\"e\" stroke-width=\"1.6\"/><polyline points=\"3,31 3,39\" class=\"e\" stroke-width=\"3\"/><polyline points=\"45,31 45,39\" class=\"e\" stroke-width=\"3\"/><circle cx=\"24\" cy=\"13\" r=\"3.4\" class=\"kf\"/><polyline points=\"15,25 19,19 29,19 33,25\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"15,25 13,34\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"33,25 35,34\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"24,19 24,31\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"19,46 17,35 24,31 31,35 29,46\" class=\"k\" stroke-width=\"3.2\"/>",
  "sdt-sumo": "<polyline points=\"3,40 45,40\" class=\"e\" stroke-width=\"2\"/><polyline points=\"4.5,35.5 4.5,44.5\" class=\"e\" stroke-width=\"3\"/><polyline points=\"43.5,35.5 43.5,44.5\" class=\"e\" stroke-width=\"3\"/><circle cx=\"24\" cy=\"13\" r=\"3.4\" class=\"kf\"/><polyline points=\"19,31 19,19 29,19 29,31\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"19,31 20,39\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"29,31 28,39\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"24,19 24,32\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"8,46 10,34 24,32 38,34 40,46\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"3,46.5 45,46.5\" class=\"e\" stroke-width=\"1.2\"/>",
  "hip-thrust": "<polyline points=\"2,28 12,28\" class=\"e\" stroke-width=\"2.8\"/><polyline points=\"5,28 5,46\" class=\"e\" stroke-width=\"1.8\"/><circle cx=\"9\" cy=\"22\" r=\"3.4\" class=\"kf\"/><polyline points=\"12,27 26,30 36,30 38,46\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"12,27 24,30\" class=\"k\" stroke-width=\"3.2\"/><circle cx=\"26\" cy=\"25.5\" r=\"4.4\" class=\"e\" stroke-width=\"2.2\"/><circle cx=\"26\" cy=\"25.5\" r=\"1.1\" class=\"ef\"/><polyline points=\"3,46.5 45,46.5\" class=\"e\" stroke-width=\"1.2\"/>",
  "leg-curl-assis": "<polyline points=\"3,46.5 45,46.5\" class=\"e\" stroke-width=\"1.2\"/><polyline points=\"6,15 8.5,35 22,35\" class=\"e\" stroke-width=\"2.8\"/><polyline points=\"13,35 13,46\" class=\"e\" stroke-width=\"1.8\"/><polyline points=\"25,26.6 31.5,26.6\" class=\"e\" stroke-width=\"3\"/><polyline points=\"29,31 33.5,46\" class=\"e\" stroke-width=\"1.8\"/><circle cx=\"13.2\" cy=\"10.6\" r=\"3.4\" class=\"kf\"/><polyline points=\"11.6,16.6 13.4,31.4 29.5,31.4 24.4,42.4\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"11.6,16.6 16.4,24 22.4,25.4\" class=\"k\" stroke-width=\"3.2\"/><circle cx=\"21\" cy=\"40.6\" r=\"2.7\" class=\"ef\"/>",
  "leg-curl-allonge": "<polyline points=\"6,30 40,30\" class=\"e\" stroke-width=\"2.8\"/><polyline points=\"9,30 9,46\" class=\"e\" stroke-width=\"1.8\"/><polyline points=\"37,30 37,46\" class=\"e\" stroke-width=\"1.8\"/><circle cx=\"38\" cy=\"25\" r=\"3.4\" class=\"kf\"/><polyline points=\"33,27 18,27 11,27 11,15\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"33,27 33,33 36,37\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"9,14 13,14\" class=\"e\" stroke-width=\"3\"/>",
  "mollets": "<polyline points=\"16,44 31,44\" class=\"e\" stroke-width=\"4\"/><circle cx=\"23\" cy=\"8\" r=\"3.4\" class=\"kf\"/><polyline points=\"23,13.5 23,29 23,36.5 24,43 28,43\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"23,13.5 23,22 23,30\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"23,28.8 23,35.2\" class=\"e\" stroke-width=\"2\"/><polyline points=\"20.8,28.8 25.2,28.8\" class=\"e\" stroke-width=\"2.8\"/><polyline points=\"20.8,35.2 25.2,35.2\" class=\"e\" stroke-width=\"2.8\"/><polyline points=\"3,46.5 45,46.5\" class=\"e\" stroke-width=\"1.2\"/>",
  "squat-pdc": "<circle cx=\"28\" cy=\"11\" r=\"3.4\" class=\"kf\"/><polyline points=\"25,16.5 16,30 28,34 22,46\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"25,16.5 40,18\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"3,46.5 45,46.5\" class=\"e\" stroke-width=\"1.2\"/>",
  "squat-lent": "<circle cx=\"28\" cy=\"11\" r=\"3.4\" class=\"kf\"/><polyline points=\"25,16.5 16,30 28,34 22,46\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"25,16.5 40,18\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"3,46.5 45,46.5\" class=\"e\" stroke-width=\"1.2\"/><circle cx=\"9\" cy=\"10\" r=\"4.6\" class=\"e\" stroke-width=\"1.4\"/><polyline points=\"9,7.2 9,10 11,11.2\" class=\"e\" stroke-width=\"1.3\"/>",
  "squat-1j": "<polyline points=\"5,32 15,32\" class=\"e\" stroke-width=\"2.4\"/><polyline points=\"6,32 6,46\" class=\"e\" stroke-width=\"1.8\"/><polyline points=\"14,32 14,46\" class=\"e\" stroke-width=\"1.8\"/><polyline points=\"5,32 5,21\" class=\"e\" stroke-width=\"2.4\"/><circle cx=\"27\" cy=\"13\" r=\"3.4\" class=\"kf\"/><polyline points=\"24,18.5 17,30 28,34 25,46\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"17,30 30,31 41,28\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"24,18.5 39,19\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"3,46.5 45,46.5\" class=\"e\" stroke-width=\"1.2\"/>",
  "fentes-arr": "<circle cx=\"25\" cy=\"8\" r=\"3.4\" class=\"kf\"/><polyline points=\"25,13.5 24,28 33,33 33,46\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"24,28 18,40 10,43\" class=\"k\" stroke-width=\"3.2\" opacity=\"0.38\"/><polyline points=\"25,13.5 28,21 24,26\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"3,46.5 45,46.5\" class=\"e\" stroke-width=\"1.2\"/><polyline points=\"11,37 5,37\" class=\"e\" stroke-width=\"1.4\"/><polyline points=\"7.5,34.8 5,37 7.5,39.2\" class=\"e\" stroke-width=\"1.4\"/>",
  "fente-bulg-pdc": "<polyline points=\"2,30 14,30\" class=\"e\" stroke-width=\"2.8\"/><polyline points=\"5,30 5,46\" class=\"e\" stroke-width=\"1.8\"/><polyline points=\"11,30 11,46\" class=\"e\" stroke-width=\"1.8\"/><circle cx=\"27\" cy=\"9\" r=\"3.4\" class=\"kf\"/><polyline points=\"27,14.5 25,30 35,37 34,46\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"25,30 18,38 11,30\" class=\"k\" stroke-width=\"3.2\" opacity=\"0.38\"/><polyline points=\"27,14.5 31,22 26,27\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"3,46.5 45,46.5\" class=\"e\" stroke-width=\"1.2\"/>",
  "pont": "<circle cx=\"6\" cy=\"41.6\" r=\"3.4\" class=\"kf\"/><polyline points=\"10,43 24,35 33,31 36,46\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"10,43 18,45\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"3,46.5 45,46.5\" class=\"e\" stroke-width=\"1.2\"/>",
  "pont-1j": "<circle cx=\"6\" cy=\"41.6\" r=\"3.4\" class=\"kf\"/><polyline points=\"10,43 24,35 33,31 36,46\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"24,35 43,26\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"10,43 18,45\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"3,46.5 45,46.5\" class=\"e\" stroke-width=\"1.2\"/>",
  "superman": "<circle cx=\"40\" cy=\"36\" r=\"3.4\" class=\"kf\"/><polyline points=\"35,39 22,42 12,41 4,37\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"22,42 11,43 4,40\" class=\"k\" stroke-width=\"3.2\" opacity=\"0.38\"/><polyline points=\"35,39 40,31 45,28\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"3,46.5 45,46.5\" class=\"e\" stroke-width=\"1.2\"/>",
  "releve": "<polyline points=\"12,4 34,4\" class=\"e\" stroke-width=\"2.6\"/><circle cx=\"25.5\" cy=\"11\" r=\"3.4\" class=\"kf\"/><polyline points=\"22,15.5 21,4\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"22,15.5 21,31 34,31 44,31\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"3,46.5 45,46.5\" class=\"e\" stroke-width=\"1.2\"/>",
  "crunch": "<circle cx=\"11\" cy=\"35.5\" r=\"3.4\" class=\"kf\"/><polyline points=\"15,38.5 24,44 32,34 40,45\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"15,38.5 24,37\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"3,46.5 45,46.5\" class=\"e\" stroke-width=\"1.2\"/>",
  "gainage": "<circle cx=\"37\" cy=\"33.5\" r=\"3.4\" class=\"kf\"/><polyline points=\"32,36 6,43\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"32,36 31,45 38,45\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"3,46.5 45,46.5\" class=\"e\" stroke-width=\"1.2\"/>",
  "gainage-lat": "<circle cx=\"37\" cy=\"30.5\" r=\"3.4\" class=\"kf\"/><polyline points=\"33,35 5,45\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"33,35 33,45 40,45\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"33,35 33,23\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"3,46.5 45,46.5\" class=\"e\" stroke-width=\"1.2\"/>",
  "chaise": "<polyline points=\"8,2 8,46\" class=\"e\" stroke-width=\"2.4\"/><circle cx=\"13\" cy=\"9\" r=\"3.4\" class=\"kf\"/><polyline points=\"12,14.5 12,31 27,31 27,46\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"12,14.5 21,21 25,30\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"3,46.5 45,46.5\" class=\"e\" stroke-width=\"1.2\"/>",
  "cou": "<circle cx=\"26\" cy=\"11\" r=\"3.4\" class=\"kf\"/><polyline points=\"22,16 22,31 22,38.5 22,46\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"22,16 22,24 24,31\" class=\"k\" stroke-width=\"3.2\"/><path d=\"M31,4 A9,9 0 0 1 33,17\" class=\"e\" stroke-width=\"1.4\"/><polyline points=\"30.5,6.5 31,4 33.6,4.8\" class=\"e\" stroke-width=\"1.4\"/><polyline points=\"31,15 33,17 35,15\" class=\"e\" stroke-width=\"1.4\"/><polyline points=\"3,46.5 45,46.5\" class=\"e\" stroke-width=\"1.2\"/>",
  "kb-swing": "<circle cx=\"31\" cy=\"14\" r=\"3.4\" class=\"kf\"/><polyline points=\"27,18 15,27 20,37 17,46\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"27,18 41,19\" class=\"k\" stroke-width=\"3.2\"/><circle cx=\"43\" cy=\"21.6\" r=\"3.4\" class=\"ef\"/><path d=\"M40.4,18.8 a2.6,2.6 0 0 1 5.2,0\" class=\"e\" stroke-width=\"1.6\"/><polyline points=\"3,46.5 45,46.5\" class=\"e\" stroke-width=\"1.2\"/>",
  "suspension": "<polyline points=\"6,4 42,4\" class=\"e\" stroke-width=\"2.6\"/><circle cx=\"24\" cy=\"10\" r=\"3.4\" class=\"kf\"/><polyline points=\"18,9 19,15 29,15 30,9\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"18,9 18,4\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"30,9 30,4\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"24,15 24,29\" class=\"k\" stroke-width=\"3.2\"/><polyline points=\"21.5,42 22,35.5 24,29 26,35.5 26.5,42\" class=\"k\" stroke-width=\"3.2\"/>",
  "autre": "<polyline points=\"12,24 36,24\" class=\"e\" stroke-width=\"2.6\"/><polyline points=\"12,16 12,32\" class=\"e\" stroke-width=\"5\"/><polyline points=\"36,16 36,32\" class=\"e\" stroke-width=\"5\"/><polyline points=\"7,19 7,29\" class=\"e\" stroke-width=\"4\"/><polyline points=\"41,19 41,29\" class=\"e\" stroke-width=\"4\"/>"
};
function pictoSvg(k) { return '<svg class="exi" viewBox="0 0 48 48" width="44" height="44" aria-hidden="true" focusable="false">' + (PICTO[k] || PICTO.autre) + "</svg>"; }
/* Volume : séries de travail fractionnées (1 pour le muscle travaillé directement, 0,5 pour un muscle
   qui aide ; Pelland et al., Sports Medicine 2026). Vue par groupe : chaque série compte une fois,
   dans le groupe de son mouvement. */
var MUSCLES = [["biceps", "Biceps"], ["triceps", "Triceps"], ["epaules", "Épaules"], ["pecs", "Pectoraux"], ["dorsal", "Grand dorsal"], ["trapezes", "Trapèzes"], ["abdos", "Abdominaux"], ["quadri", "Quadriceps"], ["ischios", "Ischio-jambiers"], ["mollets", "Mollets"]];
var GROUPES = [["push", "Poussée", "pectoraux, épaules, triceps"], ["pull", "Tirage", "grand dorsal, trapèzes, biceps"], ["jambes", "Jambes", "quadriceps, ischio-jambiers, mollets"], ["tronc", "Tronc", "abdominaux"]];
var MUSCLE_GROUPE = { biceps: "pull", triceps: "push", epaules: "push", pecs: "push", dorsal: "pull", trapezes: "pull", abdos: "tronc", quadri: "jambes", ischios: "jambes", mollets: "jambes" };
var RIR_MAX_SERIE = 4;
var CAT = {}, CAT_ORDER = {};
CATALOGUE.forEach(function (g) { g.ex.forEach(function (c) { CAT_ORDER[c.k] = keysOf(CAT).length; CAT[c.k] = c; }); });
/* Anciens codes retirés de la liste : les séances et programmes qui les citent pointent vers l'exercice qui les remplace */
var CAT_ALIAS = { "ecarte-poulie": "ecarte-poulie-mi", "ext-poulie": "ext-pb-barre", "ext-tete": "ext-pt-corde", "leg-curl": "leg-curl-assis", "row-machine-disques": "row-machine-serree", "sdt": "sdt-conv", "tirage-vert": "tirage-vert-large", "tirage-horiz": "tirage-horiz-serre" };
keysOf(CAT_ALIAS).forEach(function (k) { CAT[k] = CAT[CAT_ALIAS[k]]; CAT_ORDER[k] = CAT_ORDER[CAT_ALIAS[k]]; });
function catK(k) { return k && CAT[k] ? CAT[k].k : k; }
var LIBRE = "LIBRE";
/* Programme sans matériel : variantes de plus en plus difficiles d'un même mouvement.
   Pompes classées par part du poids de corps poussée (Ebben et al., J Strength Cond Res 2011) ;
   progression par variantes (Kotarsky et al., J Strength Cond Res 2018). */
var ECHELLES = [["pompes-table", "pompes-genoux", "pompes-chaise", "pompes", "pompes-pieds"], ["squat-pdc", "squat-lent", "squat-1j"], ["fentes-arr", "fente-bulg-pdc"], ["pont", "pont-1j"]];
var VAR_NOTE = {
  "pompes-table": "Mains sur le bord d'une table stable, corps droit et gainé de la tête aux pieds.",
  "pompes-genoux": "Genoux au sol, corps droit des genoux aux épaules, poitrine près du sol.",
  "pompes-chaise": "Mains sur une chaise calée contre un mur, ou sur une marche, corps droit.",
  "pompes": "Corps droit et gainé, poitrine près du sol à chaque répétition.",
  "pompes-pieds": "Pieds sur une chaise ou une marche, corps droit, poitrine près du sol.",
  "squat-pdc": "Pieds largeur d'épaules, dos droit : descends aussi bas que possible sans douleur.",
  "squat-lent": "Descente en 4 secondes, remontée normale. Dos droit.",
  "squat-1j": "Sur une jambe, descends jusqu'à t'asseoir sur une chaise, puis remonte sans élan. Répétitions par jambe.",
  "fentes-arr": "Grand pas en arrière, genou arrière près du sol, buste droit. Répétitions par jambe.",
  "fente-bulg-pdc": "Pied arrière posé sur une chaise, genou arrière près du sol. Répétitions par jambe.",
  "pont": "Sur le dos, pieds au sol : monte le bassin en serrant les fessiers, une seconde en haut.",
  "pont-1j": "Sur le dos, une jambe tendue en l'air : monte le bassin, une seconde en haut. Répétitions par jambe." };
function echelleOf(k) { for (var i = 0; i < ECHELLES.length; i++) if (ECHELLES[i].indexOf(k) >= 0) return ECHELLES[i]; return null; }
var LIEUX = [{ v: "maison", l: "À la maison" }, { v: "salle", l: "Autre salle" }, { v: "dehors", l: "Dehors" }];
var ICON_X = '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M3 3l10 10M13 3L3 13"/></svg>';

function b64uToBytes(s) {
  s = s.replace(/-/g, "+").replace(/_/g, "/"); while (s.length % 4) s += "=";
  var bin = atob(s), out = new Uint8Array(bin.length);
  for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
function bytesToB64u(u8) { var s = ""; for (var i = 0; i < u8.length; i++) s += String.fromCharCode(u8[i]); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); }
function extractCode(text) {
  var t = String(text || "").trim();
  var m = t.match(/[#&?]p=([A-Za-z0-9_\-.]+)/) || t.match(/^p=([A-Za-z0-9_\-.]+)$/) || t.match(/^([01]\.[A-Za-z0-9_\-]+)$/);
  return m ? m[1] : null;
}
function decodeProgram(code) {
  var parts = code.split("."), ver = parts[0], bytes;
  try { bytes = b64uToBytes(parts[1] || ""); } catch (err) { return Promise.reject(new Error("Ce lien est incomplet. Copie-le en entier.")); }
  var textP;
  if (ver === "1") {
    if (typeof DecompressionStream === "undefined") return Promise.reject(new Error("Ton navigateur est trop ancien pour lire ce lien. Mets à jour ton téléphone ou demande un fichier de programme à ton coach."));
    var stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
    textP = new Response(stream).text();
  } else if (ver === "0") textP = Promise.resolve(new TextDecoder().decode(bytes));
  else return Promise.reject(new Error("Ce lien n'est pas un lien de programme."));
  return textP.then(function (t) { return validateProgram(JSON.parse(t)); }, function () { throw new Error("Ce lien est incomplet ou abîmé. Copie-le en entier."); });
}
function validateProgram(p) {
  var ok = p && p.v === 1 && typeof p.id === "string" && /^[a-z0-9-]{3,24}$/.test(p.id) && /^\d{4}-\d{2}-\d{2}$/.test(p.debut || "") && p.sessions && p.versions && p.semaines >= 1;
  if (!ok) throw new Error("Ce programme n'est pas lisible par cette version de l'application.");
  return p;
}
/* Une séance déjà notée garde ses exercices et ses consignes d'origine,
   même si le programme est modifié ou remplacé ensuite. */
function freezeSession(s, prog) {
  if (!s || s.plan || !prog || s.programme !== prog.id || !hasData(s)) return false;
  var def = prog.sessions[s.type]; if (!def) return false;
  var w = s.semaine || (Math.floor(diffDays(s.date, prog.debut) / 7) + 1);
  if (def.kind === "course") {
    if (s.legacy || s.ftexte || !def.plan) return false;
    var pl = def.custom ? def.plan[w - 1] : def.plan[w - 1] || def.plan[def.plan.length - 1]; if (!pl || pl.test) return false;
    s.ftexte = pl.texte || " "; if (pl.fr) s.fplan = JSON.parse(JSON.stringify(pl.fr));
    if (def.sport) s.fsport = def.sport; if (pl.ctype || def.ctype) s.fctype = pl.ctype || def.ctype;
    if (pl.test6 || pl.chrono) s.fspec = { test6: !!pl.test6, chrono: pl.chrono || null, lab: pl.lab || "" };
    if (pl.duree) s.fspec = Object.assign(s.fspec || {}, { duree: pl.duree, role: pl.role || "", lab: pl.lab || "" });
    return true;
  }
  if (def.kind !== "muscu") return false;
  s.plan = { name: def.name, short: def.short || def.name, ex: def.ex.map(function (e) {
    var p = presc(e, w); if (!p) return null;
    var x = { id: e.id, name: e.name, bw: !!e.bw, cat: rawCat(e), mu: e.mu || null, gr: e.gr || "", step: e.step || 2.5, rest: p.rest || e.rest, ss: e.ss || "", note: e.note || "", alt: e.alt || [], p: p };
    if (e.code) x.code = e.code; if (e.time) x.time = true; if (e.ech) x.ech = true;
    return x;
  }).filter(Boolean) };
  return true;
}
function freezeAll(onlyPast) {
  var changed = false, today = todayStr();
  valuesOf(D.seances).forEach(function (s) {
    if (onlyPast && s.date >= today) return;
    if (freezeSession(s, D.programmes[s.programme])) changed = true;
  });
  return changed;
}
/* Version 1.5 : les séances de course déjà notées gardent leur ancienne saisie */
function migrateCardio() {
  if (D.cardioMig) return false;
  valuesOf(D.seances).forEach(function (s) { var prog = D.programmes[s.programme], def = prog && prog.sessions ? prog.sessions[s.type] : null; if (def && def.kind === "course" && hasData(s)) s.legacy = true; });
  D.cardioMig = 1; return true;
}
function installProgram(p, link) {
  freezeAll(false);
  D.programmes[p.id] = p; D.actif = p.id; if (link) D.liens[p.id] = link;
  persistNow(); setActive(); S.date = initialDate(); S.mon = mondayOfDate(S.date); S.view = "jour"; render();
  toast("Programme installé : " + (p.titre || "nouveau bloc"));
}

/* ================= Calendrier ================= */
function weekOf(s) { return Math.floor(diffDays(s, P.debut) / 7) + 1; }
function mondayOf(w) { return addDays(P.debut, (w - 1) * 7); }
function lastDay() { return P.testDay || addDays(P.debut, P.semaines * 7 - 1); }
function clampWeek(w) { return Math.min(P.semaines, Math.max(1, w)); }
function versionKeys() { return keysOf(P.versions); }
function weekDocId(w) { return P.id + "-S" + w; }
function weekDoc(w, create) { var id = weekDocId(w); if (!D.semaines[id] && create) D.semaines[id] = { programme: P.id, semaine: w }; return D.semaines[id]; }
function versionOf(w) { var ks = versionKeys(); if (ks.length === 1) return ks[0]; var d = weekDoc(w); return d && d.version && P.versions[d.version] ? d.version : versionFromFlex(); }
function initialDate() { var t = todayStr(); if (P && t < P.debut) return P.debut; return t; }
/* Jours couverts par le bloc ; en dehors, et sans programme, l'application fonctionne en séances libres */
function inBlock(date) { return !!P && date >= P.debut && date <= lastDay(); }
function mondayOfDate(date) { return addDays(date, -dow(date)); }
function blockWeek(mon) { return !!P && mon >= P.debut && mon <= lastDay() && weekOf(mon) <= P.semaines; }
/* Remplacée par une séance qui a sa propre fiche ce jour-là */
function remplaceeAilleurs(s) { var p = s && s.smod && s.smod.statut === "remplace" && s.smod.par, r = p && (p.k === "prog" ? p.started && p.t : p.k === "pret" ? p.ref : null); return !!(r && (D.seances[seanceId(s.date, r)] || p.choix)); }
function isSkipped(s) { return !!(s && s.smod && s.smod.statut === "saute"); }
function realData(s) { return hasData(s) && !isSkipped(s); }
function anyData(date) { return valuesOf(D.seances).some(function (s) { return s.date === date && s.type !== "REPOS" && realData(s); }); }
function sessionLabel(s) { if (s.type === LIBRE) return "Séance libre"; if (isCardioType(s.type)) return cardioTitle(s); if (s.plan) return s.plan.short; var d = sessionDef(s.type); return d ? d.short || d.name : s.type; }

function plannedFor(date) {
  var auto = autoOn() && inBlock(date), base = auto ? autoPlanned(date) : plannedBase(date); if (base === null) return null;
  if (!auto && P && inBlock(date)) base = avRetire(date, base);
  if (!auto && P && inBlock(date) && date >= todayStr()) {
    base = base.filter(function (t) { return !doneAhead(date, t); });
    var pjf = date === todayStr() ? plj(date) : {}; if (pjf.choix && pjf.choix !== "REPOS" && P.sessions[pjf.choix] && base.indexOf(pjf.choix) < 0) base.push(pjf.choix);
  }
  compPlanned(date).forEach(function (t) { if (base.indexOf(t) < 0) base.push(t); });
  if (D.avances) base = base.filter(function (t) { return !D.avances[date + "_" + t]; });
  return base;
}
function plannedBase(date) {
  if (!P || date < P.debut) return [];
  if (P.testDay && date === P.testDay) return ["TESTS"];
  var w = weekOf(date); if (w > P.semaines) return [];
  var d = dow(date), v = versionOf(w), list;
  if (v) {
    var jours = P.versions[v].jours.map(function (a) { return a.slice(); });
    var sw = P.regles && P.regles.echange;
    if (sw && v === sw.si && w > 1 && versionOf(w - 1) === sw.apres) { var t = jours[sw.jours[0]]; jours[sw.jours[0]] = jours[sw.jours[1]]; jours[sw.jours[1]] = t; }
    list = jours[d];
  } else {
    var ks = versionKeys(), all = ks.map(function (k) { return JSON.stringify(P.versions[k].jours[d]); });
    if (!all.every(function (x) { return x === all[0]; })) return null;
    list = P.versions[ks[0]].jours[d].slice();
  }
  var out = [];
  list.forEach(function (t) {
    if (t.slice(-1) === "?") {
      var base = t.slice(0, -1), mon = mondayOf(w), done = false;
      for (var i = 0; i < 7; i++) { var dd = addDays(mon, i); if (dd < date && (hasData(seance(dd, base)) || replacedDone(dd, base))) done = true; }
      t = done ? "REPOS" : base;
    }
    if (out.indexOf(t) < 0 && P.sessions[t] && !planSkip(P, t, w)) out.push(t);
  });
  if (date === P.debut && P.sessions.MENSU && !P.cree) out.unshift("MENSU");
  return out;
}
var NOT_DATA = ["date", "type", "semaine", "programme", "checkin", "ajoutee", "avSem", "maj", "libre", "lieu", "remplace", "liste", "nU", "cardio", "sport", "ctype", "fmt", "velMes", "nSer", "nRep", "legacy", "fplan", "ftexte", "fsport", "fctype", "fspec", "adapte", "alerteA", "pour", "avanceDe", "garderSeries", "modele", "chg", "stype", "change", "zr", "compte", "lim"];
function hasData(s) {
  if (!s) return false;
  return keysOf(s).some(function (k) { if (k === "smod") return !!(s.smod && s.smod.statut); return NOT_DATA.indexOf(k) < 0 && hasVal(s[k]); });
}
/* Valeur réellement saisie : une case remplie puis effacée ne compte pas (chaîne vide, objets vides imbriqués) */
function hasVal(v) {
  if (v === undefined || v === null || v === "") return false;
  if (Array.isArray(v)) return v.some(hasVal);
  if (typeof v === "object") return keysOf(v).some(function (k) { return hasVal(v[k]); });
  return true;
}
function seanceId(date, type) { return date + "_" + type; }
function seance(date, type, create) {
  var id = seanceId(date, type);
  if (!D.seances[id] && create) {
    if (isCompType(type)) { var C = compProg(); D.seances[id] = { date: date, type: type, programme: C.id, semaine: weekOfProg(C, date) }; }
    else { var blk = inBlock(date); D.seances[id] = { date: date, type: type, programme: blk ? P.id : null, semaine: blk ? weekOf(date) : null }; }
  }
  return D.seances[id];
}
function dayDone(date) {
  var types = plannedFor(date), libDone = anyData(date);
  function ok(t) { var x = seance(date, t); return hasData(x) || replacedAny(date, t) || !!(x && x.adapte && x.adapte.repos); }
  if (!types || !types.length) return libDone ? true : null;
  var real = types.filter(function (t) { return t !== "REPOS" && !isSkipped(seance(date, t)); });
  if (!real.length) return libDone ? true : null;
  return real.every(ok);
}
/* Séance libre du jour et séance prévue qu'elle remplace */
function libreOf(date) { return D.seances[seanceId(date, LIBRE)]; }
function isReplaced(date, t) { var l = libreOf(date); return !!(l && l.remplace === t); }
function replacedDone(date, t) { var l = libreOf(date); if (!(l && l.remplace === t && hasData(l))) return false; return !l.zr || libreCompte(l, t, date).compte; }
function replacedAny(date, t) { var l = libreOf(date); return !!(l && l.remplace === t && hasData(l)); }
function lieuLabel(v) { if (v === "club") return "À ta salle"; for (var i = 0; i < LIEUX.length; i++) if (LIEUX[i].v === v) return LIEUX[i].l; return "Hors salle"; }
function shortName(t) { var d = sessionDef(t); return d ? d.short || d.name : t; }
function libreSub(s) { return lieuLabel(s.lieu) + (s.modele ? " · " + s.modele : "") + (s.remplace ? " · remplace " + shortName(s.remplace) : ""); }

/* ================= Charges ================= */
function presc(e, w) {
  var i = w - 1; if (!e.sets[i]) return null;
  return { sets: e.sets[i], reps: e.reps[i], repsN: e.repsN[i], load: e.load ? e.load[i] : "", base: e.base ? e.base[i] : null, rir: e.rir[i], rirN: e.rirN[i], rest: e.restW ? e.restW[i] : null };
}
function bodyweight(date) {
  var ds = keysOf(D.pesees).filter(function (d) { return d <= date; }).sort();
  for (var i = ds.length - 1; i >= 0; i--) { var k = toNum(D.pesees[ds[i]].kg); if (k) return k; }
  return P && P.poidsRef ? P.poidsRef : 75;
}
function rowsOk(obj) { return valuesOf(obj).filter(function (r) { return r && toNum(r.c) !== null && toNum(r.r); }); }
/* Séance à charges limitées (matériel de la maison) : comptée dans le volume et la semaine,
   pas dans la force ni pour les charges conseillées. */
function forceOk(s) { return !(s && s.lim); }
/* Semaine de décharge : charges volontairement baissées, donc pas une base pour la charge conseillée */
function inDeload(s) {
  if (!s || !s.date) return false;
  var p = s.programme && D.programmes[s.programme], w;
  if (p && s.semaine) return !!(p.deload && p.deload.indexOf(s.semaine) >= 0);
  return valuesOf(D.programmes).some(function (q) {
    if (!q || !q.debut || !q.semaines || !q.deload) return false;
    w = Math.floor(diffDays(s.date, q.debut) / 7) + 1;
    return w >= 1 && w <= q.semaines && q.deload.indexOf(w) >= 0;
  });
}
function suggestOk(s) { return forceOk(s) && !inDeload(s); }
function lastPerf(exId, before) {
  var list = valuesOf(D.seances).filter(function (s) { return s.date < before && s.sets && s.sets[exId] && suggestOk(s); }).sort(function (a, b) { return a.date < b.date ? 1 : -1; });
  for (var i = 0; i < list.length; i++) { var rows = rowsOk(list[i].sets[exId]); if (rows.length) return { date: list[i].date, rows: rows }; }
  return null;
}
function lastRemp(nom, before) {
  var list = valuesOf(D.seances).filter(function (s) { return s.date < before && s.remp && suggestOk(s); }).sort(function (a, b) { return a.date < b.date ? 1 : -1; });
  for (var i = 0; i < list.length; i++) {
    var ks = keysOf(list[i].remp);
    for (var j = 0; j < ks.length; j++) { var r = list[i].remp[ks[j]]; if (r && r.nom === nom && r.sets) { var rows = rowsOk(r.sets); if (rows.length) return { date: list[i].date, rows: rows }; } }
  }
  return null;
}
function targetFrom(last, p, step, bwThen, bwNow) {
  var best = 0, maxLoad = 0;
  last.rows.forEach(function (r) {
    var c = toNum(r.c) + bwThen, reps = toNum(r.r), rir = toNum(r.rir) !== null ? toNum(r.rir) : p.rirN;
    best = Math.max(best, e1rm(c, reps, rir)); maxLoad = Math.max(maxLoad, c);
  });
  var t = Math.min(best / (1 + (p.repsN + p.rirN) / 30), maxLoad * 1.05) - bwNow;
  return Math.max(0, roundTo(t, step));
}
function suggestion(e, p, date) {
  var last = lastPerf(e.id, date);
  if (e.time) {
    if (last) return { load: last.rows.reduce(function (m, r) { return Math.max(m, toNum(r.c) || 0); }, 0), src: "comme ta séance du " + fmtShort(last.date) };
    return { load: 0, src: "au poids de corps" };
  }
  if (last) return { load: targetFrom(last, p, e.step || 2.5, e.bw ? bodyweight(last.date) : 0, e.bw ? bodyweight(date) : 0), src: "d'après ta séance du " + fmtShort(last.date) };
  if (p.base !== null && p.base !== undefined) return { load: roundTo(p.base, e.step || 2.5), src: "charge prévue" };
  return null;
}
/* Conseil de monter ou d'alléger une charge, d'après les dernières séances du même exercice.
   Monter : +2 à 10 % quand la cible est dépassée (ACSM, Med Sci Sports Exerc 2009;41(3):687-708) ; ici, toutes les
   séries à la cible avec au moins 1 répétition de marge en plus que prévu. Réservé aux séries de 10 répétitions au
   plus, où la marge s'estime mieux (Larsen et al., PeerJ 2021). Alléger après 2 séances sous la cible : règle de
   pratique, sans étude qui fixe ce seuil. Toujours un conseil : l'athlète choisit. */
function lastPerfs(exId, before, n) {
  var out = [], list = valuesOf(D.seances).filter(function (s) { return s.date < before && s.sets && s.sets[exId] && suggestOk(s); }).sort(function (a, b) { return a.date < b.date ? 1 : -1; });
  for (var i = 0; i < list.length && out.length < n; i++) { var rows = rowsOk(list[i].sets[exId]); if (rows.length) out.push({ date: list[i].date, rows: rows }); }
  return out;
}
function topLoad(rows) { return rows.reduce(function (m, r) { return Math.max(m, toNum(r.c) || 0); }, 0); }
function chargeAdvice(e, p, date) {
  if (e.time || e.ech || !p.repsN || p.repsN > 10 || p.rirN === null || p.rirN === undefined) return null;
  var L = lastPerfs(e.id, date, 2), a = L[0]; if (!a || a.rows.length < 2) return null;
  var step = e.step || 2.5, cur = topLoad(a.rows), bw = e.bw ? bodyweight(date) || 0 : 0, tot = cur + bw;
  if (!e.bw && cur <= 0) return null;
  var reps = a.rows.map(function (r) { return toNum(r.r); });
  var allAt = a.rows.every(function (r) { return toNum(r.c) === cur && toNum(r.r) >= p.repsN && toNum(r.rir) !== null && toNum(r.rir) >= p.rirN + 1; });
  if (allAt) {
    var up = cur + step; if (tot > 0 && (up - cur) / tot > 0.1) return null;
    return { kind: "up", load: up, cur: cur, last: a, reps: reps, rir: Math.min.apply(null, a.rows.map(function (r) { return toNum(r.rir); })) };
  }
  var b = L[1]; if (!b) return null;
  function under(x) { return topLoad(x.rows) === cur && x.rows.some(function (r) { return toNum(r.r) < p.repsN; }); }
  if (under(a) && under(b)) {
    var down = Math.min(cur - step, roundTo(tot * 0.95 - bw, step)); if (down < 0) down = 0; if (down >= cur) return null;
    return { kind: "down", load: down, cur: cur, last: a, prev: b, reps: reps, reps2: b.rows.map(function (r) { return toNum(r.r); }) };
  }
  return null;
}
function chargeNote(ca, e, p, s, id) {
  var ch = s.chg && s.chg[e.id] !== undefined && s.chg[e.id] !== null ? toNum(s.chg[e.id]) : null, at = ' data-id="' + esc(id) + '" data-ex="' + esc(e.id) + '"';
  if (ch !== null) return '<p class="advice">Charge choisie : ' + esc(loadLabel(e, ch)) + ' <button type="button" class="linkbtn" data-act="chgset"' + at + ' data-v="">Revoir le conseil</button></p>';
  var h, up = ca.kind === "up";
  if (up) h = "<p><b>Tu peux monter à " + esc(loadLabel(e, ca.load)) + ".</b> Le " + esc(fmtShort(ca.last.date)) + " : " + esc(loadLabel(e, ca.cur)) + ", " + ca.reps.join(", ") + " répétitions, avec plus de marge que prévu (RIR " + fmt(ca.rir) + " pour " + fmt(p.rirN) + " visé).</p>";
  else h = "<p><b>Charge à alléger : " + esc(loadLabel(e, ca.load)) + " conseillés.</b> Deux séances de suite sous la cible à " + esc(loadLabel(e, ca.cur)) + " (" + ca.reps2.join(", ") + " puis " + ca.reps.join(", ") + ").</p>";
  h += '<div class="row"><button type="button" class="btn small primary" data-act="chgset"' + at + ' data-v="' + ca.load + '">Passer à ' + esc(loadLabel(e, ca.load)) + '</button><button type="button" class="linkbtn" data-act="chgset"' + at + ' data-v="' + ca.cur + '">Rester à ' + esc(loadLabel(e, ca.cur)) + "</button></div>";
  h += '<p class="tiny muted">' + (up ? "Règle : hausse de 2 à 10 % quand la cible est dépassée (ACSM 2009)." : "Règle de pratique : alléger d'environ 5 % après deux séances sous la cible.") + "</p>";
  return '<div class="note ' + (up ? "info" : "warn") + ' stack">' + h + "</div>";
}
function loadLabel(e, x) { return e.bw ? (x > 0 ? "+" + fmt(x) + " kg de lest" : "poids de corps") : fmt(x) + " kg"; }

/* ================= Check-in ================= */
var CHECK = [
  { k: "sommeil", label: "Sommeil de la nuit", lo: "très mauvais", hi: "excellent" },
  { k: "fatigue", label: "Énergie générale", lo: "épuisé", hi: "frais" },
  { k: "courbatures", label: "Courbatures", lo: "fortes", hi: "aucune" },
  { k: "stress", label: "Stress", lo: "très élevé", hi: "calme" },
  { k: "motivation", label: "Envie de s'entraîner", lo: "aucune", hi: "très forte" }
];
function readiness(c) {
  if (!c) return null;
  var vals = CHECK.map(function (q) { return toNum(c[q.k]); }).filter(function (v) { return v !== null; });
  if (vals.length < CHECK.length) return null;
  var avg = vals.reduce(function (a, b) { return a + b; }, 0) / vals.length;
  if (avg >= 3.5) return { avg: avg, level: "ok", title: "Feu vert", text: "Séance normale, charges et RIR prévus." };
  if (avg >= 2.5) return { avg: avg, level: "warn", title: "Prudence", text: "Garde les charges prévues, n'ajoute rien et vise le haut de la fourchette de RIR." };
  return { avg: avg, level: "stop", title: "Séance allégée", text: "Une série de moins par exercice et un RIR de plus. Si une douleur apparaît, saute l'exercice." };
}
var DOULEURS = ["Épaules", "Genoux", "Coudes", "Cou", "Bas du dos", "Poignets ou doigts"];
function zk(z) { return z.normalize("NFD").replace(/[^A-Za-z]/g, ""); }
var MOTIFS_EX = [{ v: "materiel", l: "Matériel indisponible" }, { v: "temps", l: "Manque de temps" }, { v: "douleur", l: "Douleur" }, { v: "autre", l: "Autre" }];
var MOTIFS_ARRET = [{ v: "temps", l: "Manque de temps" }, { v: "imprevu", l: "Imprévu" }, { v: "fatigue", l: "Fatigue" }, { v: "douleur", l: "Douleur" }, { v: "autre", l: "Autre" }];
function motifLabel(list, v) { for (var i = 0; i < list.length; i++) if (list[i].v === v) return list[i].l.toLowerCase(); return "motif non précisé"; }

/* ================= Interface : état ================= */
var S = { view: "jour", date: null, week: 1, prompt: "", updateReady: false, pendingCode: null, stripMon: null, stripFor: null, slide: null, swipeAt: 0 };
S.date = initialDate(); S.mon = mondayOfDate(S.date);
var app = document.getElementById("app");
var isStandalone = (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) || window.navigator.standalone === true;

var savedEl = null;
function setSaved(t) { if (savedEl) savedEl.textContent = t; }
var toastTimer;
function toast(t) { var el = document.getElementById("toast"); el.textContent = t; el.classList.add("on"); clearTimeout(toastTimer); toastTimer = setTimeout(function () { el.classList.remove("on"); }, 3600); }

function dialog(title, bodyHtml, actions) {
  var back = document.getElementById("dialog");
  back.innerHTML = '<div class="dialog" role="dialog" aria-modal="true" aria-labelledby="dlg-t"><h2 id="dlg-t">' + esc(title) + "</h2>" + bodyHtml + '<div class="row">' +
    actions.map(function (a, i) { return '<button type="button" class="btn ' + (a.cls || "") + '" data-dlg="' + i + '">' + esc(a.label) + "</button>"; }).join("") + "</div></div>";
  back.hidden = false;
  back.onclick = function (ev) {
    var b = ev.target.closest("[data-dlg]");
    if (!b) { if (ev.target === back) close(); return; }
    var a = actions[Number(b.dataset.dlg)]; close(); if (a.run) a.run();
  };
  function close() { back.hidden = true; back.innerHTML = ""; }
  var first = back.querySelector(".btn.primary, .btn"); if (first) first.focus();
}

/* ================= Atlas des muscles (module chargé à la demande, atlas/atlas.js) =================
   L'atlas a sa propre table exercices → faisceaux (atlas/exmap.json). Elle ne change rien au volume par
   groupe (c.mu) utilisé par Progrès et Bilans. */
var ATLAS = null, ATLAS_SANS = ["chaise", "superman", "suspension", "kb-swing", "autre"];
var ICON_CORPS = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="4.5" r="2.5"/><path d="M12 7v7M7 10l5-2 5 2M9 22l3-8 3 8"/></svg>';
function atlasOk(k) { return !!(k && CAT[k] && ATLAS_SANS.indexOf(catK(k)) < 0); }
function atlasBtn(k) { return atlasOk(k) ? '<button type="button" class="btn small outline atl-btn" data-act="muscles" data-k="' + esc(catK(k)) + '">' + ICON_CORPS + "Voir les muscles</button>" : ""; }
function atlasErr() { ATLAS = null; toast("L'atlas n'a pas pu s'ouvrir. Il faut le réseau la première fois."); }
function atlasLoad() {
  if (!ATLAS) ATLAS = import("./atlas/atlas.js").then(function (m) {
    m.init({
      catName: function (k) { k = catK(k); return CAT[k] ? CAT[k].n : null; },
      toast: toast, libre: atlasLibre, progres: atlasProgres,
      goAtlas: function (cb) { S.atlasCb = cb; S.view = "atlas"; render(); window.scrollTo(0, 0); }
    });
    return m;
  });
  return ATLAS;
}
function atlasMount() {
  var slot = document.getElementById("atlas-slot"); if (!slot) return;
  atlasLoad().then(function (m) { return m.mount(slot); }).then(function () { var cb = S.atlasCb; S.atlasCb = null; if (cb) cb(); }, function () {
    atlasErr(); var el = document.getElementById("atlas-slot"); if (el) el.innerHTML = '<h1>Atlas</h1><div class="note warn">L\'atlas n\'a pas pu s\'ouvrir. Il faut le réseau la première fois, ensuite il marche hors ligne.</div>';
  });
}
/* Depuis l'atlas : ajouter un exercice à la séance libre du jour (créée si besoin) */
function atlasLibre(k) {
  var date = todayStr(), id = seanceId(date, LIBRE);
  S.date = date; S.mon = mondayOfDate(date); S.view = "jour"; render(); window.scrollTo(0, 0);
  if (libreOf(date)) libreAddItem(id, catK(k));
  else { S.libreK = catK(k); libreDialog(date); }
}
/* Depuis l'atlas : ouvrir la courbe de force de l'exercice, sans changer les réglages de Progrès */
function atlasProgres(k) {
  k = catK(k); var name = CAT[k] ? CAT[k].n : k;
  if (D.vue && D.vue.prog === "endu") { D.vue.prog = "force"; persist(); }
  S.view = "progres"; render(); window.scrollTo(0, 0);
  var cle = "cat:" + k;
  if (!curveIndex()[cle]) { toast("Pas encore de séance notée sur « " + name + " »."); return; }
  var bt = Array.prototype.filter.call(app.querySelectorAll(".cb-r"), function (x) { return x.dataset.k === cle || (!x.dataset.k && selectedCurves().indexOf(cle) < 0); })[0], sec = bt && bt.closest(".sheet");
  if (sec && sec.classList.contains("plie")) plier(sec.querySelector(".pli-btn"));
  if (bt) { bt.scrollIntoView({ block: "center" }); bt.focus({ preventScroll: true }); }
  if (selectedCurves().indexOf(cle) < 0) courbeMenu(cle);
}

/* ================= Rendu ================= */
function viewSecours() {
  var c = lireSecours(), h = '<div class="sheet"><h2>Tes données n\'ont pas pu être lues</h2><p class="small">Rien n\'a été effacé. Les données abîmées sont gardées de côté.</p>';
  if (c) {
    var t = new Date(c.le), l = valuesOf(c.data.seances).filter(hasData).sort(function (a, b) { return a.date < b.date ? 1 : -1; }), np = keysOf(c.data.pesees).length, pr = l[0] && c.data.programmes[l[0].programme], sd = pr && pr.sessions[l[0].type];
    h += '<div class="sec-copie"><b>Copie de secours</b><span class="small">Faite le ' + esc(t.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" })) + ", " + t.getHours() + " h " + pad(t.getMinutes()) + '</span><span class="small muted">' + l.length + " séance" + (l.length > 1 ? "s" : "") + " et " + np + " pesée" + (np > 1 ? "s" : "") + "." + (l[0] ? " Dernière séance : " + esc(sd ? sd.short || sd.name : "séance") + ", le " + esc(fmtShort(l[0].date)) : "") + "</span></div>" +
      '<button type="button" class="btn primary wide" data-act="secrest">Restaurer cette copie</button>';
  } else h += '<div class="note warn">Aucune copie de secours sur ce téléphone.</div>';
  h += '<label class="field" for="file-prog"><span>' + (c ? "Ou importe une sauvegarde exportée" : "Importe une sauvegarde exportée") + '</span><input type="file" id="file-prog" accept=".json,application/json" data-act="import-file"></label>' +
    '<div class="row"><button type="button" class="linkbtn" data-act="secexport">Exporter les données abîmées</button></div><div class="row"><button type="button" class="btn danger" data-act="seczero">Repartir de zéro</button></div></div>';
  return h;
}
/* ---------- Sections pliables ---------- */
var ICON_V = '<svg class="chev" width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7l5 5 5-5"/></svg>';
var PLI_VUES = ["jour", "semaine", "progres", "bilans"];
/* Dans Aujourd'hui, le pliage ne vaut que pour la journée affichée : rien ne reste caché le lendemain */
function pliCle(sec, t) { return S.view === "jour" ? "jour|" + S.date + "|" + (sec.id || t) : S.view + (S.view === "progres" && D.vue.prog === "endu" ? "2" : "") + "|" + t.replace(/[0-9]+/g, "#"); }
function pliResume(t) {
  if (S.view !== "progres") return "";
  if (t === "Mes objectifs") { var l = objListe(), n = l.filter(function (o) { return objCalc(o).retard; }).length; return l.length ? l.length + " objectif" + (l.length > 1 ? "s" : "") + (n ? ", " + n + " en retard" : "") : "aucun pour l'instant"; }
  if (t === "Le point") return "tes dernières semaines d'entraînement";
  if (t === "Poids") { var a = objActuel({ t: "poids" }); return a ? fmt(a, 1) + " kg en moyenne" : ""; }
  if (/^Séances/.test(t)) { var c = valuesOf(D.seances).filter(function (s) { return hasData(s) && (t === "Séances notées" || cardioInfo(s)); }).length; return c + " séance" + (c > 1 ? "s" : ""); }
  if (t === "Mensurations") { var d = MESURES.map(function (x) { var p = mensuSeries(x[0]); return p.length ? p[p.length - 1].x : ""; }).sort().pop(); return d ? "dernière mesure le " + fmtShort(d) : "aucune mesure"; }
  return "";
}
function poserPlis() {
  if (PLI_VUES.indexOf(S.view) < 0 || (!P && !D.sansProgramme)) return;
  var plis = D.vue.plis || {};
  Array.prototype.forEach.call(app.querySelectorAll(".sheet"), function (sec) {
    var h2 = sec.querySelector("h2"), tete = sec.firstElementChild;
    if (!h2 || !(tete === h2 || tete.contains(h2))) return;
    var t = h2.textContent.trim(), cle = pliCle(sec, t), pli = !!plis[cle], b = document.createElement("button"), res = pliResume(t);
    if (tete === h2) { tete = document.createElement("div"); sec.insertBefore(tete, h2); tete.appendChild(h2); }
    tete.classList.add("pli-tete"); sec.classList.add("pliable"); sec.classList.toggle("plie", pli);
    b.type = "button"; b.className = "pli-btn"; b.dataset.act = "pli"; b.dataset.cle = cle; b.setAttribute("aria-expanded", String(!pli)); b.setAttribute("aria-label", t); b.innerHTML = ICON_V;
    tete.appendChild(b);
    if (res) { var x = document.createElement("span"); x.className = "pli-res small muted"; x.textContent = res; (h2.parentNode === tete ? h2 : h2.parentNode).insertAdjacentElement("afterend", x); }
  });
}
function plier(b) {
  var sec = b.closest(".sheet"), pli = !sec.classList.contains("plie"), plis = D.vue.plis || (D.vue.plis = {});
  keysOf(plis).forEach(function (k) { if (k.indexOf("jour|") === 0 && k.indexOf("jour|" + S.date + "|") !== 0) delete plis[k]; });
  if (pli) plis[b.dataset.cle] = 1; else delete plis[b.dataset.cle];
  sec.classList.toggle("plie", pli); b.setAttribute("aria-expanded", String(!pli)); persist();
}
/* La séance libre se rouvre quand on y ajoute un exercice */
function deplierLibre() { var plis = D.vue.plis; if (plis) keysOf(plis).forEach(function (k) { if (/^jour\|.*\|libre$/.test(k)) delete plis[k]; }); }
function render() {
  var y = window.scrollY; PLAN_CACHE = {};
  applyTheme();
  if (ABIME !== null) {
    document.getElementById("tabs").classList.add("hidden");
    document.getElementById("masthead").innerHTML = '<div class="app-name"><span class="brand"><span>Carnet de musculation</span></span><span class="saved">Lecture impossible</span></div>';
    app.innerHTML = viewSecours(); return;
  }
  renderMasthead();
  var tabs = document.getElementById("tabs");
  tabs.classList.toggle("hidden", !P && !D.sansProgramme);
  var tv = S.view;
  Array.prototype.forEach.call(tabs.querySelectorAll(".tab"), function (t) { if (t.dataset.view === tv) t.setAttribute("aria-current", "page"); else t.removeAttribute("aria-current"); });
  var h;
  if (S.view === "editeur" && !S.ed) S.view = S.menuBack || "jour";
  if (S.view === "editeur") h = viewEditeur();
  else if (!P && !D.sansProgramme) h = viewWelcome();
  else if (S.view === "jour") h = viewJour();
  else if (S.view === "semaine") h = viewSemaine();
  else if (S.view === "progres") h = viewProgres();
  else if (S.view === "bilans") h = viewBilans();
  else if (S.view === "atlas") h = '<div id="atlas-slot" class="atl-wait"><h1>Atlas</h1><p class="small muted">Ouverture de l\'atlas…</p></div>';
  else h = viewJour();
  if (S.updateReady) h = '<div class="note info row"><span class="grow">Une nouvelle version de l\'application est prête.</span><button type="button" class="btn small primary" data-act="update">Mettre à jour</button></div>' + h;
  app.innerHTML = h;
  Array.prototype.forEach.call(app.querySelectorAll("[data-w]"), function (el) { el.style.width = Math.min(100, Number(el.dataset.w)) + "%"; });
  Array.prototype.forEach.call(app.querySelectorAll("[data-l]"), function (el) { el.style.left = Math.min(100, Number(el.dataset.l)) + "%"; });
  poserPlis();
  window.scrollTo(0, y);
  syncMenu();
  if (S.view === "atlas") atlasMount();
}
function renderMasthead() {
  var m = document.getElementById("masthead"), h = '<div class="app-name"><span class="brand">' + (S.view === "editeur" ? "" : '<button type="button" class="menu-btn" id="menu-btn" data-act="menu" aria-label="Ouvrir le menu Réglages" aria-haspopup="dialog"><span class="burger" aria-hidden="true"><i></i><i></i><i></i></span></button>') + '<span>Carnet de musculation</span></span><span class="saved" id="saved">' + (storageOK ? "Enregistré" : "Stockage indisponible") + "</span></div>";
  if (S.view === "editeur") { /* rien : l'éditeur occupe l'écran */ }
  else if (P && (S.date || todayStr()) > lastDay()) {
    h += '<div class="block"><div class="block-title"><h2>' + esc(P.titre || "Programme") + '</h2><span class="tiny muted num">terminé le ' + esc(fmtShort(lastDay())) + "</span></div>" +
      '<p class="block-goal">Bloc terminé : continue en séances libres. Le bloc suivant s\'installe dans Réglages, avec le lien de ton coach.</p></div>';
  } else if (P && S.view !== "semaine") {
    var cw = weekOf(S.date || todayStr()), inb = inBlock(S.date || todayStr());
    h += '<button type="button" class="block-line" data-act="gotoweek" data-w="' + (inb ? cw : 1) + '"><b>' + esc(P.titre || "Programme") + '</b><span class="tiny muted">' + (inb ? "semaine " + cw + " sur " + P.semaines + (P.deload && P.deload.indexOf(cw) >= 0 ? ", décharge" : "") : esc(fmtShort(P.debut)) + " au " + esc(fmtShort(lastDay()))) + '</span><span class="chev" aria-hidden="true">›</span></button>';
  } else if (P) {
    var totals = [], max = 1;
    for (var w = 1; w <= P.semaines; w++) {
      var t = 0;
      if (P.run || (P.src && P.src.type === "mixte")) keysOf(P.sessions).forEach(function (k) { var s = P.sessions[k]; if (s.kind === "course" && s.plan) t += entryMin(s.plan[w - 1]); else if (s.kind === "muscu" && s.ex.some(function (e) { return e.sets[w - 1]; })) t += (P.src && P.src.type === "mixte") ? 45 : 30; });
      else keysOf(P.sessions).forEach(function (k) { var s = P.sessions[k]; if (s.kind === "muscu") s.ex.forEach(function (e) { t += e.sets[w - 1] || 0; }); });
      totals.push(t); max = Math.max(max, t);
    }
    var cur = weekOf(S.date || todayStr());
    h += '<div class="block"><div class="block-title"><h2>' + esc(P.titre || "Programme") + '</h2><span class="tiny muted num">' + esc(fmtShort(P.debut)) + " au " + esc(fmtShort(lastDay())) + "</span></div>";
    if (P.objectif) h += '<p class="block-goal">' + esc(P.objectif) + "</p>";
    h += '<div class="bars" role="img" aria-label="Séries prévues par semaine : ' + totals.map(function (t, i) { return "semaine " + (i + 1) + " " + t; }).join(", ") + '">';
    totals.forEach(function (t, i) {
      var w = i + 1, cls = w === cur ? "now" : w < cur ? "past" : "";
      h += '<button type="button" class="bar ' + cls + '" data-act="gotoweek" data-w="' + w + '" aria-label="Semaine ' + w + ", " + t + (P.run || (P.src && P.src.type === "mixte") ? " minutes prévues" : " séries prévues") + '"><i style-h="' + Math.round(t / max * 100) + '"></i><span>' + (P.semainesNoms && P.semainesNoms[i] ? esc(P.semainesNoms[i]) : "S" + w) + "</span></button>";
    });
    h += '</div><p class="bars-caption">' + esc(P.legende || "Séries prévues chaque semaine") + "</p></div>";
  }
  m.innerHTML = h;
  savedEl = document.getElementById("saved");
  Array.prototype.forEach.call(m.querySelectorAll("[style-h]"), function (el) { el.style.height = Math.max(6, Math.round(Number(el.getAttribute("style-h")) * 0.34)) + "px"; });
}

/* ---------- Petits composants ---------- */
function seg(col, id, path, options, current, tight) {
  return '<div class="seg' + (tight ? " tight" : "") + '" role="group">' + options.map(function (o) {
    var v = typeof o === "object" ? o.v : o, l = typeof o === "object" ? o.l : o;
    return '<button type="button" data-act="seg" data-col="' + col + '" data-id="' + esc(id) + '" data-path="' + path + '" data-v="' + esc(v) + '" aria-pressed="' + (String(current) === String(v)) + '">' + esc(l) + "</button>";
  }).join("") + "</div>";
}
function inp(col, id, path, value, attrs) {
  return '<input type="text" autocomplete="off" ' + (attrs || "") + ' data-col="' + col + '" data-id="' + esc(id) + '" data-path="' + path + '" value="' + esc(value === undefined || value === null ? "" : value) + '">';
}
function txt(col, id, path, value, ph) {
  return '<textarea data-col="' + col + '" data-id="' + esc(id) + '" data-path="' + path + '" placeholder="' + esc(ph || "") + '">' + esc(value || "") + "</textarea>";
}
function zones(id, path, obj) {
  return '<div class="seg">' + DOULEURS.map(function (z) { var k = zk(z); return '<button type="button" data-act="toggle" data-col="seances" data-id="' + esc(id) + '" data-path="' + path + "." + k + '" aria-pressed="' + !!(obj && obj[k]) + '">' + esc(z) + "</button>"; }).join("") + "</div>";
}
function scaleQ(id, path, label, lo, hi, current, max) {
  var opts = []; for (var i = 1; i <= (max || 5); i++) opts.push(i);
  return '<div class="scale"><div class="scale-q"><span>' + esc(label) + '</span><span class="ends">1 ' + esc(lo) + ", " + (max || 5) + " " + esc(hi) + "</span></div>" + seg("seances", id, path, opts, current, true) + "</div>";
}

/* ---------- Accueil (aucun programme) ---------- */
function viewWelcome() {
  var h = '<section class="welcome"><h1>Ton carnet d\'entraînement</h1><p class="lead">Ta séance du jour, tes charges conseillées et ton suivi, enregistrés uniquement sur ce téléphone.</p>';
  h += '<div class="sheet"><h2>Installer ton programme</h2><p class="small muted">Ouvre le lien personnel envoyé par ton coach, ou colle-le ici.</p>' +
    '<label class="field" for="code-in"><span>Ton lien personnel</span><textarea id="code-in" placeholder="https://…#p=1.…"></textarea></label>' +
    '<div class="row"><button type="button" class="btn primary" data-act="paste-install">Installer le programme</button></div>' +
    '<label class="field" for="file-prog"><span>Ou importe un fichier de programme ou une sauvegarde</span><input type="file" id="file-prog" accept=".json,application/json" data-act="import-file"></label></div>';
  h += '<div class="sheet"><h2>Sans programme</h2><p class="small muted">Compose tes séances toi-même avec les exercices de la bibliothèque, et suis ton poids, ta force et ton volume par muscle. Tu pourras installer un programme plus tard : ton historique est conservé.</p><div class="row"><button type="button" class="btn" data-act="sansprog">Commencer sans programme</button><button type="button" class="btn" data-act="edstart">Créer mon programme</button></div></div>';
  h += installHelp();
  h += privacyNote();
  return h + "</section>";
}
function installHelp() {
  return '<div class="sheet"><h2>Mettre l\'application sur ton écran d\'accueil</h2><ol class="steps small">' +
    '<li>iPhone : dans Safari, touche Partager, puis « Sur l\'écran d\'accueil ».</li>' +
    '<li>Android : dans Chrome, ouvre le menu ⋮, puis « Installer l\'application » ou « Ajouter à l\'écran d\'accueil ».</li>' +
    '<li>Ouvre l\'application depuis l\'icône. Sur iPhone, elle a son propre stockage : colle ton lien personnel la première fois.</li></ol>' +
    '<p class="small muted">Elle fonctionne ensuite sans réseau. Sur iPhone, l\'icône d\'écran d\'accueil protège aussi tes données : Safari efface celles des sites qu\'on n\'ouvre plus.</p></div>';
}
function privacyNote() {
  return '<div class="sheet"><h2>Tes données</h2><p class="small">Tout ce que tu notes reste sur ce téléphone. L\'application n\'envoie rien sur Internet : pas de compte, pas de statistiques, pas de publicité. Pense à exporter une sauvegarde de temps en temps depuis Réglages.</p></div>';
}

/* ---------- Aujourd'hui ---------- */
function viewJour() {
  var date = S.date, w = inBlock(date) ? weekOf(date) : null, plan = plannedFor(date), h = "";
  if (!S.stripMon || S.stripFor !== date) { S.stripMon = mondayOfDate(date); S.stripFor = date; }
  var mon = S.stripMon, sunS = addDays(mon, 6), pm = parse(mon), ps = parse(sunS);
  var range = "Du " + pm.getDate() + (pm.getMonth() === ps.getMonth() ? "" : " " + fmtShort(mon).replace(/^\d+\s*/, "")) + " au " + fmtShort(sunS);
  var wt = blockWeek(mon) ? "Semaine " + weekOf(mon) : P && mon < P.debut ? "Avant le bloc" : P && mon > lastDay() ? "Après le bloc" : "Semaine du " + fmtShort(mon).replace(/\.$/, "");
  h += '<div class="weeknav"><button type="button" class="icon-btn" data-act="stripweek" data-d="-1" aria-label="Semaine précédente"><svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 3L5 9l6 6"/></svg></button>' +
    '<div class="wk"><b>' + esc(wt) + '</b><span class="tiny muted">' + esc(range) + '</span></div>' +
    '<button type="button" class="icon-btn" data-act="stripweek" data-d="1" aria-label="Semaine suivante"><svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 3l6 6-6 6"/></svg></button></div>';
  h += '<div class="daystrip' + (S.slide ? " slide-" + S.slide : "") + '" role="group" aria-label="Jours de la semaine, fais glisser pour changer de semaine">';
  S.slide = null;
  for (var i = 0; i < 7; i++) {
    var d = addDays(mon, i), done = dayDone(d);
    h += '<button type="button" class="day' + (d === todayStr() ? " today" : "") + '" data-act="goto" data-date="' + d + '"' + (d === date ? ' aria-current="date"' : "") + ' aria-label="' + esc(fmtLong(d)) + '"><span class="dn">' + esc(fmtDayName(d)) + '</span><span class="dd">' + parse(d).getDate() + '</span><span class="dot ' + (done === true ? "done" : done === false ? "todo" : "") + '"></span></button>';
  }
  h += "</div>";
  h += '<div class="daynav"><h1>' + esc(fmtLong(date)) + "</h1>" + (date !== initialDate() || S.stripMon !== mondayOfDate(initialDate()) ? '<button type="button" class="linkbtn" data-act="today">Aujourd\'hui</button>' : "") + "</div>";
  var wl = weekLabel(date); if (!/^Semaine \d+(, décharge)?$/.test(wl)) h += '<p class="small muted">' + esc(wl) + "</p>";
  if (P && todayStr() < P.debut && date === P.debut) h += '<div class="note info">Le bloc commence le ' + esc(fmtLong(P.debut)) + ". Voici la première séance.</div>";
  if (!isStandalone && !D.astuceVue) h += '<div class="note info row"><span class="grow">Installe l\'application sur ton écran d\'accueil pour l\'utiliser sans réseau et protéger tes données.</span><button type="button" class="btn small" data-act="view" data-v="reglages" data-r="ecran">Comment faire</button></div>';
  if (plan === null && P && (P.question || versionKeys().length > 1)) h += choiceSheet(w);
  h += sauvNote();
  h += weightSheet(date);
  h += flexAsk(date) + autoTodayNote(date) + fixedRepeatNote(date);
  if (autoOn() && inBlock(date) && date > todayStr()) h += '<div class="note info">Prévision : le carnet ajuste la séance de ce jour selon tes réponses et tes séances d\'ici là.' + (plj(date).sambo === "oui" ? " Tu as indiqué y aller ce jour-là." : "") + "</div>";
  var types = (plan || compPlanned(date)).slice();
  valuesOf(D.seances).forEach(function (s) { if (s.date === date && types.indexOf(s.type) < 0 && s.type !== LIBRE && !isCardioType(s.type) && (hasData(s) || s.ajoutee || (s.smod && s.smod.statut)) && (sessionDef(s.type) || (hasData(s) && defOf(s)))) types.push(s.type); });
  if (!types.length && plan !== null && !libreOf(date) && !cardioOf(date).length) h += freeSheet(date);
  keysOf(D.avances || {}).forEach(function (k) { var i = k.lastIndexOf("_"); if (k.slice(0, i) === date) h += '<div class="note info">' + esc(shortName(k.slice(i + 1))) + " a été avancée au " + esc(fmtLong(D.avances[k])) + ".</div>"; });
  h += fatigueBanner(date, types);
  types.sort(function (a, b) { function c(t) { var x = seance(date, t); return x && x.change && x.smod ? 0 : 1; } return c(a) - c(b); });
  types.forEach(function (t) { if (!isReplaced(date, t)) h += sessionSheet(date, t, w); });
  if (libreOf(date)) h += libreSheet(date);
  cardioOf(date).forEach(function (s) { h += cardioSheet(date, s); });
  souJour(date).forEach(function (o) { h += souBloc(o); });
  h += weekBilanPrompt(date);
  h += addSheet(date, types);
  return h;
}
function freeSheet(date) {
  var t = !P ? "Pas de programme : compose ta séance avec les exercices de la bibliothèque."
    : date > lastDay() ? "Ton bloc est terminé. Continue en séances libres en attendant le suivant."
    : date < P.debut ? "Le bloc n'a pas encore commencé. Tu peux faire une séance libre."
    : "Rien de prévu par ton programme ce jour-là.";
  return '<div class="sheet"><h2>' + (inBlock(date) ? "Rien de prévu" : "Séance libre") + '</h2><p class="small muted">' + esc(t) + '</p><div class="row"><button type="button" class="btn primary" data-act="librestart" data-t="">Faire une séance libre</button><button type="button" class="btn" data-act="cardiostart">Activité cardio</button></div></div>';
}
function weekLabel(date) {
  if (!P) return "Séances libres";
  if (P.testDay && date === P.testDay) return "Tests de fin de bloc";
  if (date < P.debut) return "Avant le début du bloc";
  var w = weekOf(date); if (w > P.semaines || date > lastDay()) return "Après la fin du bloc : séances libres";
  var v = versionOf(w), t = "Semaine " + w;
  if (P.deload && P.deload.indexOf(w) >= 0) t += ", décharge";
  if (versionKeys().length > 1 && !autoOn()) t += v ? ", " + P.versions[v].label.toLowerCase() : ", version à choisir";
  return t;
}
function choiceSheet(w) {
  if (!P.question) return '<div class="sheet"><h2>Organisation de cette semaine</h2><p class="small muted">Choisis la semaine du programme qui correspond à tes jours d\'entraînement. Tu peux aussi laisser le carnet ajuster chaque jour (menu, Planning de la semaine).</p><div class="seg stack" role="group">' +
    versionKeys().map(function (k) { return '<button type="button" data-act="version" data-w="' + w + '" data-v="' + esc(k) + '">' + esc(P.versions[k].label) + "</button>"; }).join("") + "</div></div>";
  return '<div class="sheet"><h2>' + esc(P.question.texte) + "</h2>" + (P.question.aide ? '<p class="small muted">' + esc(P.question.aide) + "</p>" : "") + '<div class="row">' +
    P.question.options.map(function (o, i) { return '<button type="button" class="btn ' + (i === 0 ? "primary" : "") + '" data-act="version" data-w="' + w + '" data-v="' + esc(o.v) + '">' + esc(o.l) + "</button>"; }).join("") + "</div></div>";
}
function weekAvg(mon) {
  var vals = [];
  for (var i = 0; i < 7; i++) { var p = D.pesees[addDays(mon, i)], k = p ? toNum(p.kg) : null; if (k) vals.push(k); }
  return vals.length ? vals.reduce(function (a, b) { return a + b; }, 0) / vals.length : null;
}
/* Heures de sommeil : « 7 h 30 », « 7h30 », « 7,5 » ou « 7.5 » */
function parseHours(v) {
  var t = String(v === undefined || v === null ? "" : v).trim().toLowerCase(); if (!t) return null;
  var m = t.match(/^(\d{1,2})\s*h\s*(\d{0,2})\s*(min)?$/);
  var x = m ? Number(m[1]) + (m[2] ? Number(m[2]) / 60 : 0) : toNum(t);
  return x !== null && x >= 0 && x <= 24 ? Math.round(x * 100) / 100 : null;
}
function fmtHours(x) { if (x === null || x === undefined || !isFinite(x)) return "–"; var mn = Math.round(x * 60), hh = Math.floor(mn / 60); return hh + " h " + pad(mn % 60); }
function sleepWeek(mon) {
  var nights = [];
  for (var i = 0; i < 7; i++) { var d = addDays(mon, i), p = D.pesees[d], x = p ? parseHours(p.sommeil) : null; nights.push({ date: d, h: x }); }
  var vals = nights.filter(function (n) { return n.h !== null; }).map(function (n) { return n.h; });
  return { nights: nights, n: vals.length, avg: vals.length ? vals.reduce(function (a, b) { return a + b; }, 0) / vals.length : null };
}
function sleepLabel(sw) { return sw.n ? "moyenne de la semaine, " + sw.n + " nuit" + (sw.n > 1 ? "s" : "") : "moyenne de la semaine"; }
function weightSheet(date) {
  var p = D.pesees[date] || {}, mon = mondayOfDate(date), avg = weekAvg(mon), sw = sleepWeek(mon), sl = parseHours(p.sommeil);
  return '<div class="sheet morning"><h2>Ce matin</h2><div class="morn-grid">' +
    '<label class="field" for="kg-' + date + '"><span>Poids à jeun (kg)</span>' + inp("pesees", date, "kg", p.kg, 'id="kg-' + date + '" inputmode="decimal" class="n" placeholder="ex. 76,2"') + '<span class="tiny muted">Semaine : <b data-avg="kg">' + fmt(avg, 2) + "</b></span></label>" +
    '<label class="field" for="sl-' + date + '"><span>Sommeil (heures)</span>' + inp("pesees", date, "sommeil", sl !== null ? fmtHours(sl) : p.sommeil, 'id="sl-' + date + '" class="n" placeholder="ex. 7 h 30"') + '<span class="tiny muted">Semaine : <b data-avg="sommeil">' + fmtHours(sw.avg) + '</b><span class="sr-only" data-avg="sommeil-n">' + sleepLabel(sw) + "</span></span></label></div>" +
    '<div class="scale"><div class="scale-q"><span>Qualité du sommeil</span><span class="ends">1 très mauvais, 5 excellent</span></div>' + seg("pesees", date, "sq", [1, 2, 3, 4, 5], p.sq, true) + "</div></div>";
}
/* ================= Étirements et mobilité =================
   Séances courtes ajoutées à la demande, sans matériel. Rangées à part (D.souplesse) :
   elles ne comptent ni dans la charge, ni dans Progrès, ni dans les séances notées.
   d : jour, t : etir ou mob, z : zone, min : durée, f : exercices faits, p : étape du guidage à reprendre, ok : terminée. */
var SOU = {
  "et-flech": {"n": "Fente basse, bassin rentré", "c": 1, "i": "Un genou au sol. Rentre d'abord le bassin, comme pour coller le bas du dos à un mur, puis avance de quelques centimètres.", "s": "L'avant de la hanche, côté genou au sol", "e": "Rentrer le bassin détend mieux l'avant de la hanche que la fente classique (González-de-la-Flor, 2024)."},
  "et-ischio": {"n": "Jambe levée, sur le dos", "c": 1, "i": "Tiens l'arrière de ta cuisse à deux mains, puis tends le genou vers le plafond. L'autre pied reste au sol.", "s": "L'arrière de la cuisse", "e": "L'arrière de la cuisse est le plus étiré quand la hanche est très pliée (Le Sant, 2015)."},
  "et-fessiers": {"n": "Cheville sur le genou, sur le dos", "c": 1, "i": "Pose une cheville sur l'autre genou, attrape la cuisse du dessous et ramène-la vers toi, un peu vers l'épaule opposée.", "s": "La fesse de la jambe croisée", "e": "C'est l'angle qui étire le plus le muscle profond de la fesse (Itsuda, 2024)."},
  "et-adduct": {"n": "Genoux écartés, à quatre pattes", "c": 0, "i": "Écarte les genoux autant que possible, puis recule doucement le bassin vers les talons, le dos long.", "s": "L'intérieur des cuisses", "e": "La partie arrière des adducteurs est la plus étirée avec la hanche pliée à 90° (Ogawa, 2020)."},
  "et-quadri": {"n": "Talon-fesse, allongé sur le côté", "c": 1, "i": "Attrape la cheville du dessus et ramène le talon vers la fesse, la cuisse alignée avec le corps ou un peu en arrière.", "s": "L'avant de la cuisse", "e": "Plus la hanche est allongée, plus ce muscle est tendu (Oshima, 2026)."},
  "et-mollets": {"n": "Mollet, mains au mur", "c": 1, "i": "Jambe arrière tendue, talon collé au sol, avance le bassin vers le mur.", "s": "Le haut du mollet", "e": "Étirer le mollet fait gagner 2 à 3° de cheville en moyenne (Radford, 2006)."},
  "et-pecs": {"n": "Avant-bras au mur", "c": 1, "i": "Avant-bras contre un mur ou une porte, coude un peu plus haut que l'épaule. Avance d'un pas et tourne le buste à l'opposé.", "s": "La poitrine et l'avant de l'épaule", "e": "De trois étirements comparés, c'est celui qui allonge le plus le petit pectoral (Borstad, 2006)."},
  "et-dorsal": {"n": "Mains décalées, assis sur les talons", "c": 1, "i": "Assis sur les talons, avance les deux mains loin devant puis marche avec elles d'un côté. Garde les fesses basses.", "s": "Le côté du dos, sous le bras", "e": "Exercice courant : aucune étude comparative trouvée."},
  "et-epaule": {"n": "Bras croisé devant la poitrine", "c": 1, "i": "Dos au mur, épaule basse et en arrière, ramène le bras devant toi en tirant juste au-dessus du coude.", "s": "L'arrière de l'épaule", "e": "Quatre semaines font gagner environ 20° de rotation d'épaule (McClure, 2007)."},
  "et-trapeze": {"n": "Oreille vers l'épaule", "c": 1, "i": "Baisse un peu le menton, puis penche la tête sur le côté. La main pose son poids, elle ne tire pas.", "s": "Entre le cou et l'épaule", "e": "Menton baissé et tête penchée : la combinaison qui étire bien le haut du trapèze (étude par échographie, 2021)."},
  "et-rotation": {"n": "Genoux d'un côté, sur le dos", "c": 1, "i": "Bras écartés, laisse descendre les deux genoux pliés d'un côté. Les épaules restent au sol.", "s": "Le bas du dos et le côté de la hanche", "e": "Exercice courant : aucune étude comparative trouvée."},
  "et-avbras": {"n": "Avant-bras, mains au sol", "c": 0, "i": "À quatre pattes, doigts tournés vers les genoux, paumes au sol, recule doucement le bassin.", "s": "L'intérieur des avant-bras", "e": "Exercice courant : aucune étude comparative trouvée."},
  "mo-chat": {"n": "Dos rond, dos creux", "c": 0, "i": "Arrondis le dos en baissant la tête, puis creuse-le en la relevant. Une vertèbre après l'autre.", "s": "", "e": "Posture du chat et de la vache : aucune étude comparative trouvée.", "b": "ei"},
  "mo-livre": {"n": "Livre ouvert", "c": 1, "i": "Sur le côté, genoux pliés et serrés. Ouvre le bras du dessus vers l'arrière en le suivant des yeux, puis referme.", "s": "", "e": "10 min de mobilité du haut du dos augmentent tout de suite la rotation (petite étude, 20 personnes, 2024).", "b": "ei"},
  "mo-9090": {"n": "Bascule des genoux, assis", "c": 0, "i": "Assis, mains derrière toi, pieds écartés. Fais descendre les deux genoux d'un côté, puis de l'autre.", "s": "", "e": "Exercice courant : aucune étude comparative trouvée.", "b": "ee"},
  "mo-fente": {"n": "Fente et bras au plafond", "c": 1, "i": "Grande fente, mains au sol. Lève le bras du côté de la jambe avant en tournant le buste, puis repose la main.", "s": "", "e": "Inspiré de la fente avec torsion : aucune étude comparative trouvée.", "b": "ei"},
  "mo-cheville": {"n": "Genou vers le mur", "c": 1, "i": "Un pied à quelques centimètres du mur. Avance le genou jusqu'à le toucher sans décoller le talon, puis reviens.", "s": "", "e": "Exercice courant : aucune étude comparative trouvée.", "b": "ie"},
  "mo-squat": {"n": "Accroupi et bras au plafond", "c": 1, "i": "Accroupi, talons au sol si possible, coudes entre les genoux. Pose une main et lève l'autre bras en tournant.", "s": "", "e": "Inspiré de la posture de la guirlande : aucune étude comparative trouvée.", "b": "ei"},
  "mo-adduct": {"n": "Jambe sur le côté, bassin en arrière", "c": 1, "i": "À quatre pattes, une jambe tendue sur le côté. Recule le bassin vers le talon, puis reviens.", "s": "", "e": "Exercice courant : aucune étude comparative trouvée.", "b": "ie"},
  "mo-mur": {"n": "Bras le long du mur", "c": 0, "i": "Dos et avant-bras contre le mur. Monte les bras sans décoller les mains, puis redescends.", "s": "", "e": "Exercice courant : aucune étude comparative trouvée.", "b": "ei"},
  "mo-aiguille": {"n": "Bras au plafond, puis sous le corps", "c": 1, "i": "À quatre pattes, lève un bras vers le plafond, puis glisse-le sous toi jusqu'à poser l'épaule.", "s": "", "e": "Posture du fil et de l'aiguille : aucune étude comparative trouvée.", "b": "ie"},
  "mo-nuque": {"n": "Une main à la nuque, l'autre au dos", "c": 0, "i": "À plat ventre, front sur une serviette pliée. Une main derrière la nuque, l'autre dans le dos, puis échange-les en passant les bras par les côtés, sans toucher le sol.", "s": "", "e": "Aucune étude trouvée sur ce mouvement précis.", "b": "ee"},
  "mo-nageur": {"n": "Des mains à la tête aux mains au dos", "c": 0, "i": "À plat ventre, front sur une serviette pliée. Mains derrière la tête, ouvre grand les bras sur les côtés, puis amène-les dans le bas du dos, sans toucher le sol. Reviens par le même chemin.", "s": "", "e": "Aucune étude trouvée sur ce mouvement précis.", "b": "ie"},
  "et-quadpied": {"n": "Fente au sol, pied attrapé derrière", "c": 1, "i": "Un genou au sol, sur un coussin. Rentre le bassin, puis attrape ton pied arrière et ramène-le doucement vers la fesse. À éviter si le genou fait mal.", "s": "L'avant de la hanche et de la cuisse", "e": "Plus la hanche est allongée, plus ce muscle est tendu (Oshima, 2026)."},
  "et-assis": {"n": "Assis, une jambe tendue", "c": 1, "i": "Une jambe tendue, l'autre pliée contre la cuisse. Penche le buste vers le pied depuis les hanches, le dos long.", "s": "L'arrière de la cuisse", "e": "Exercice courant : aucune étude comparative trouvée."},
  "et-debout": {"n": "Debout, buste vers le sol", "c": 0, "i": "Genoux un peu pliés, laisse descendre le buste et les bras vers le sol, la nuque relâchée. Remonte lentement.", "s": "L'arrière des cuisses", "e": "Exercice courant : aucune étude comparative trouvée."},
  "et-pigeon": {"n": "Jambe pliée devant, assis au sol", "c": 1, "i": "Une jambe pliée devant toi, l'autre allongée derrière. Bassin droit, puis avance un peu le buste. À éviter si le genou fait mal.", "s": "La fesse de la jambe avant", "e": "Exercice courant : aucune étude comparative trouvée."},
  "et-genou1": {"n": "Un genou vers la poitrine", "c": 1, "i": "Sur le dos, ramène un genou vers la poitrine à deux mains. L'autre jambe reste allongée au sol.", "s": "La fesse et le haut de la cuisse", "e": "Exercice courant : aucune étude comparative trouvée."},
  "et-papillon": {"n": "Assis, plantes de pieds jointes", "c": 0, "i": "Plantes de pieds l'une contre l'autre, laisse descendre les genoux. Penche-toi un peu en avant, le dos long.", "s": "L'intérieur des cuisses", "e": "Exercice courant : aucune étude comparative trouvée."},
  "et-laterale": {"n": "Fente sur le côté", "c": 1, "i": "Pieds très écartés, plie un genou et garde l'autre jambe tendue. Descends en gardant le talon d'appui au sol.", "s": "L'intérieur de la cuisse tendue", "e": "Exercice courant : aucune étude comparative trouvée."},
  "et-ecart": {"n": "Assis jambes écartées, buste vers un pied", "c": 1, "i": "Jambes écartées et tendues. Tourne-toi vers un pied et penche le buste dessus, sans arrondir d'un coup.", "s": "L'intérieur de la cuisse et le bas du dos", "e": "Pencher le buste en avant et sur le côté étire le plus les muscles du bas du dos (Masaki, 2019)."},
  "et-jambesv": {"n": "Jambes ouvertes, sur le dos", "c": 0, "i": "Sur le dos, jambes en l'air. Laisse-les s'ouvrir par leur poids, les mains soutiennent les cuisses.", "s": "L'intérieur des cuisses", "e": "Exercice courant : aucune étude comparative trouvée."},
  "et-sumo": {"n": "Jambes écartées, mains sur les genoux", "c": 0, "i": "Pieds larges, pointes vers l'extérieur. Descends les fesses et repousse doucement les genoux vers l'extérieur avec les mains.", "s": "L'intérieur des cuisses", "e": "Exercice courant : aucune étude comparative trouvée."},
  "et-talons": {"n": "Assis sur les talons, buste en arrière", "c": 0, "i": "Assis sur les talons, dessus des pieds au sol. Pose les mains derrière toi et penche-toi un peu. À éviter si les genoux font mal.", "s": "L'avant des cuisses et des tibias", "e": "Exercice courant : aucune étude comparative trouvée."},
  "et-mains": {"n": "Mains jointes dans le dos", "c": 0, "i": "Joins les mains derrière toi, tends les bras et éloigne-les du corps en ouvrant la poitrine. Ne cambre pas.", "s": "La poitrine et l'avant des épaules", "e": "Exercice courant : aucune étude comparative trouvée."},
  "et-coudes": {"n": "Mains derrière la tête, coudes ouverts", "c": 0, "i": "Mains derrière la tête sans tirer dessus. Emmène les coudes vers l'arrière en ouvrant la poitrine.", "s": "La poitrine", "e": "Exercice courant : aucune étude comparative trouvée."},
  "et-flanc": {"n": "Debout, buste sur le côté", "c": 1, "i": "Pieds écartés, un bras au-dessus de la tête. Penche-toi du côté opposé, sans tourner ni avancer le buste.", "s": "Le côté du buste, de la hanche à l'aisselle", "e": "Exercice courant : aucune étude comparative trouvée."},
  "et-grand": {"n": "Bras au-dessus de la tête", "c": 0, "i": "Mains jointes au-dessus de la tête, grandis-toi en poussant vers le plafond, les côtes basses.", "s": "Les côtés du dos", "e": "Exercice courant : aucune étude comparative trouvée."},
  "et-hautdos": {"n": "Haut du dos rond, bras devant", "c": 0, "i": "Mains jointes devant toi, pousse-les loin en arrondissant le haut du dos, le menton rentré.", "s": "Entre les omoplates", "e": "Exercice courant : aucune étude comparative trouvée."},
  "et-crochet": {"n": "Mains jointes dans le dos, haut et bas", "c": 1, "i": "Une main passe par-dessus l'épaule, l'autre par le bas du dos. Rapproche-les sans forcer, avec une serviette si elles ne se touchent pas.", "s": "L'arrière du bras levé et l'épaule du bras du bas", "e": "Exercice courant : aucune étude comparative trouvée."},
  "et-nuque": {"n": "Menton vers la poitrine", "c": 0, "i": "Descends le menton vers la poitrine. Les mains posent leur poids derrière la tête, elles ne tirent pas.", "s": "La nuque", "e": "Exercice courant : aucune étude comparative trouvée."},
  "et-torsion": {"n": "Assis, buste tourné", "c": 1, "i": "Une jambe tendue, l'autre pied croisé par-dessus. Tourne le buste vers le genou plié et appuie le coude dessus.", "s": "La fesse et le côté du dos", "e": "Exercice courant : aucune étude comparative trouvée."},
  "et-cobra": {"n": "À plat ventre, buste relevé", "c": 0, "i": "Mains sous les épaules, relève doucement la poitrine, le bassin reste au sol. À éviter si le bas du dos fait mal.", "s": "Le ventre", "e": "Exercice courant : aucune étude comparative trouvée."},
  "et-genoux": {"n": "Genoux vers la poitrine", "c": 0, "i": "Sur le dos, ramène les deux genoux vers la poitrine à deux mains, les épaules relâchées.", "s": "Les fesses et le bas du dos", "e": "Exercice courant : aucune étude comparative trouvée."},
  "et-triceps": {"n": "Coude derrière la tête", "c": 1, "i": "Une main descend entre les omoplates, coude vers le plafond. L'autre main tire doucement le coude en arrière.", "s": "L'arrière du bras", "e": "Exercice courant : aucune étude comparative trouvée."},
  "et-extens": {"n": "Dessus de l'avant-bras", "c": 1, "i": "Bras tendu devant toi, paume vers le bas. L'autre main ramène doucement les doigts vers toi.", "s": "Le dessus de l'avant-bras", "e": "Exercice courant : aucune étude comparative trouvée."},
  "mo-tete": {"n": "Demi-cercles de la tête", "c": 0, "i": "Penche la tête d'un côté, fais-la rouler devant en passant le menton près de la poitrine, puis de l'autre côté. Ne passe pas par l'arrière.", "s": "", "e": "Inspiré des séries douces du yoga, articulation par articulation : aucune étude comparative trouvée.", "b": "ie"},
  "mo-epaules": {"n": "Cercles d'épaules", "c": 0, "i": "Bras relâchés, monte les épaules vers les oreilles, puis fais-les passer en arrière et redescendre. Change de sens à mi-chemin.", "s": "", "e": "Exercice courant : aucune étude comparative trouvée.", "b": "ie"},
  "mo-coude": {"n": "Coude vers le plafond, à quatre pattes", "c": 1, "i": "Une main derrière la tête. Amène le coude vers l'autre bras, puis ouvre-le vers le plafond en tournant le haut du dos.", "s": "", "e": "Exercice courant : aucune étude comparative trouvée.", "b": "ei"},
  "mo-bascule": {"n": "Bascules sur le dos", "c": 0, "i": "Assis, mains autour des jambes, dos rond. Roule en arrière jusqu'aux omoplates, jamais jusqu'à la nuque, puis reviens.", "s": "", "e": "Exercice courant : aucune étude comparative trouvée.", "b": "ei"},
  "mo-vrille": {"n": "Rotations du buste, debout", "c": 0, "i": "Pieds écartés, bras croisés devant toi. Tourne le buste d'un côté puis de l'autre, le bassin bouge peu.", "s": "", "e": "Exercice courant : aucune étude comparative trouvée.", "b": "ee"},
  "mo-ouvre": {"n": "Genou levé, ouvre la hanche", "c": 1, "i": "Debout, une main au mur, genou levé devant toi. Ouvre-le lentement sur le côté, puis ramène-le. Le bassin reste de face.", "s": "", "e": "Exercice courant : aucune étude comparative trouvée.", "b": "ei"},
  "mo-essuie": {"n": "Genoux d'un côté à l'autre, sur le dos", "c": 0, "i": "Sur le dos, bras ouverts, genoux pliés et serrés. Laisse-les descendre lentement d'un côté, puis de l'autre. Les épaules restent au sol.", "s": "", "e": "Inspiré de la torsion allongée : aucune étude comparative trouvée.", "b": "ee"},
  "mo-hanche": {"n": "Cercles de hanche, à quatre pattes", "c": 1, "i": "À quatre pattes, lève le genou sur le côté, emmène-le vers l'arrière, puis ramène-le sous toi. Le dos ne bouge pas.", "s": "", "e": "Exercice courant : aucune étude comparative trouvée.", "b": "ie"},
  "mo-pont": {"n": "Pont, vertèbre après vertèbre", "c": 0, "i": "Sur le dos, pieds au sol. Décolle le bassin, puis le dos, une vertèbre après l'autre. Redescends de la même façon.", "s": "", "e": "Posture du pont : aucune étude comparative trouvée.", "b": "ei"},
  "mo-vague": {"n": "Des talons au buste relevé", "c": 0, "i": "Assis sur les talons, bras devant. Glisse vers l'avant, pose le bassin et relève le buste, puis reviens. À éviter si le bas du dos fait mal.", "s": "", "e": "De la posture de l'enfant au cobra : aucune étude comparative trouvée.", "b": "ei"},
  "mo-porte": {"n": "À genoux, une jambe sur le côté", "c": 1, "i": "Un genou au sol, l'autre jambe tendue sur le côté, bras ouverts. Penche le buste vers la jambe tendue, bras au-dessus de la tête, puis remonte.", "s": "", "e": "Posture de la porte : aucune étude comparative trouvée.", "b": "ie"},
  "mo-unsol": {"n": "Accroupi, un genou vers le sol", "c": 0, "i": "Accroupi, pieds écartés. Descends un genou vers le sol en tournant la cheville, remonte, puis change. À éviter si les genoux font mal.", "s": "", "e": "Mouvement actif de cheville : aucune étude comparative trouvée.", "b": "ie"},
  "mo-descente": {"n": "De l'accroupi aux genoux", "c": 0, "i": "Accroupi, pose les deux genoux au sol en douceur, avance les hanches, puis reviens accroupi. Tapis épais conseillé. À éviter si les genoux font mal.", "s": "", "e": "Mouvement actif de genou : aucune étude comparative trouvée.", "b": "ie"},
  "mo-cosaque": {"n": "Accroupi d'un côté à l'autre", "c": 0, "i": "Pieds très écartés. Descends sur une jambe, l'autre tendue, puis passe lentement de l'autre côté. Reste plus haut si besoin.", "s": "", "e": "Aussi appelé squat cosaque : aucune étude comparative trouvée.", "b": "ee"},
  "mo-cars": {"n": "Grand cercle de hanche, debout", "c": 1, "i": "Debout, une main au mur. Monte le genou, ouvre-le sur le côté, puis emmène-le derrière en un seul grand cercle lent. Le bassin ne bouge pas.", "s": "", "e": "Cercles articulaires contrôlés (hip CARs) : aucune étude comparative trouvée.", "b": "iie", "f": 3},
  "mo-papi": {"n": "Papillon, buste vers l'avant", "c": 0, "i": "Assis, plantes de pieds jointes. Penche le buste en avant, le dos long, puis redresse-toi.", "s": "", "e": "Posture du papillon : aucune étude comparative trouvée.", "b": "ie"},
  "mo-chiencobra": {"n": "Du chien tête en bas au cobra", "c": 0, "i": "Fesses vers le plafond, dos long. Avance en planche, pose le bassin et relève la poitrine, puis reviens. Genoux au sol si c'est trop dur. À éviter si le bas du dos fait mal.", "s": "", "e": "Chien tête en bas : après 10 semaines de yoga, des sportifs y gagnaient en amplitude (petite étude, 26 sportifs, 2016).", "b": "e-i", "f": 3},
  "mo-ouvreb": {"n": "Un genou au sol, bras qui s'ouvre", "c": 1, "i": "Un genou au sol, bras tendus devant toi. Ouvre le bras côté genou au sol vers l'arrière en le suivant des yeux, puis reviens. Le bassin reste de face.", "s": "", "e": "Mouvement actif du haut du dos : aucune étude comparative trouvée.", "b": "ei"},
  "mo-igrec": {"n": "Bras en Y, décollés du sol", "c": 0, "i": "À plat ventre, front sur une serviette pliée, bras en Y, pouces vers le plafond. Décolle les bras, puis repose-les.", "s": "", "e": "Mouvement actif d'omoplates : aucune étude comparative trouvée.", "b": "ei"},
  "mo-obstacle": {"n": "Bras tendus, par-dessus un obstacle", "c": 0, "i": "À plat ventre, front sur une serviette pliée, bras tendus devant toi. Sans toucher le sol, fais-les passer vers les côtés comme au-dessus d'un obstacle, puis reviens.", "s": "", "e": "Mouvement actif d'épaules : aucune étude comparative trouvée.", "b": "ie"},
  "mo-cercleg": {"n": "Grand cercle de hanche, à genoux", "c": 1, "i": "Un genou au sol, mains au mur, buste droit. Lève l'autre pied, ouvre le genou sur le côté, puis pose-le à côté de l'autre. Reviens par le même chemin. Tapis épais conseillé.", "s": "", "e": "Cercles articulaires contrôlés (hip CARs) : aucune étude comparative trouvée.", "b": "iie", "f": 3},
  "mo-chien": {"n": "Chien tête en bas, talons l'un après l'autre", "c": 0, "i": "Mains et pieds au sol, fesses vers le plafond, dos long. Plie un genou et descends l'autre talon vers le sol, puis change.", "s": "", "e": "Posture du chien tête en bas. Après 10 semaines de yoga, des sportifs y gagnaient en amplitude (petite étude, 26 sportifs, 2016).", "b": "ee"},
  "mo-omo": {"n": "Omoplates au mur, bras tendus", "c": 0, "i": "Mains au mur, bras tendus. Laisse les omoplates se rapprocher, puis repousse le mur en arrondissant le haut du dos.", "s": "", "e": "Exercice courant : aucune étude comparative trouvée.", "b": "ie"},
  "mo-cercles": {"n": "Grands cercles de bras", "c": 0, "i": "Bras tendus, dessine de grands cercles lents, devant, en haut, puis derrière. Change de sens à mi-chemin.", "s": "", "e": "Exercice courant : aucune étude comparative trouvée.", "b": "ie"},
  "et-soleaire": {"n": "Mollet, genou plié", "c": 1, "i": "Face au mur, un pied derrière. Plie le genou arrière en gardant le talon collé au sol.", "s": "Le bas du mollet", "e": "Genou plié, l'étirement passe surtout dans le muscle profond du mollet (Le Sant, 2017)."},
  "et-quadebout": {"n": "Talon-fesse, debout", "c": 1, "i": "Une main au mur. Attrape ta cheville, ramène le talon vers la fesse, genoux côte à côte et bassin rentré.", "s": "L'avant de la cuisse", "e": "Plus la hanche est allongée, plus ce muscle est tendu (Oshima, 2026)."},
  "et-croise": {"n": "Debout, jambes croisées", "c": 1, "i": "Une main au mur. Passe la jambe la plus loin du mur derrière l'autre, puis pousse la hanche vers l'extérieur.", "s": "Le côté de la hanche", "e": "Position choisie d'après l'anatomie : aucune étude comparative trouvée."},
  "et-psoaslat": {"n": "Fente basse, buste incliné", "c": 1, "i": "Même fente, bassin rentré. Lève le bras du côté du genou au sol, puis penche-toi du côté opposé.", "s": "L'avant de la hanche et le côté du ventre", "e": "Position choisie d'après l'anatomie : aucune étude comparative trouvée."},
  "et-cobratour": {"n": "À plat ventre, buste tourné", "c": 1, "i": "Buste relevé, bassin au sol. Tourne-toi pour regarder derrière une épaule. À éviter si le bas du dos fait mal.", "s": "Le côté du ventre", "e": "Position choisie d'après l'anatomie : aucune étude comparative trouvée."},
  "et-lombcote": {"n": "Assis, buste en avant et de côté", "c": 1, "i": "Assis en tailleur, arrondis le dos vers l'avant, puis penche-toi d'un côté avec le bras opposé loin devant.", "s": "Le bas du dos, d'un côté", "e": "Pencher le buste en avant et sur le côté étire le plus les muscles du bas du dos (Masaki, 2019)."},
  "et-pecbas": {"n": "Bras haut au mur", "c": 1, "i": "Avant-bras contre un mur, coude nettement au-dessus de l'épaule. Avance d'un pas et tourne le buste à l'opposé.", "s": "Le bas de la poitrine", "e": "Bras plus haut : c'est la partie basse du pectoral qui s'étire le plus (Umehara, 2021)."},
  "et-maindos": {"n": "Main dans le dos", "c": 1, "i": "Passe une main dans le bas du dos. Avec l'autre main, tire doucement le poignet vers le côté opposé.", "s": "L'avant et le côté de l'épaule", "e": "Position choisie d'après l'anatomie : aucune étude comparative trouvée."},
  "et-dorsmur": {"n": "Mains au mur, hanches en arrière", "c": 0, "i": "Mains au mur, recule et descends le buste entre les bras, genoux un peu pliés. Pousse les hanches en arrière.", "s": "Les côtés du dos, sous les bras", "e": "Position choisie d'après l'anatomie : aucune étude comparative trouvée."},
  "et-bicepsl": {"n": "Bras tendu derrière", "c": 1, "i": "Dos au mur, à un pas. Pose une main derrière toi, bras tendu et plus bas que l'épaule, puis avance le buste.", "s": "L'avant du bras", "e": "Bras en arrière : la position qui étire le plus le chef long du biceps (Iwane, 2023)."},
  "et-bicepsc": {"n": "Bras ouvert au mur", "c": 1, "i": "Bras tendu à hauteur d'épaule, main au mur, pouce vers le bas. Tourne le buste à l'opposé.", "s": "L'avant du bras, côté poitrine", "e": "Bras ouvert, pouce vers le bas : la position qui étire le plus le chef court du biceps (Iwane, 2023)."},
  "et-flechis": {"n": "Bras tendu, doigts vers le haut", "c": 1, "i": "Bras tendu devant toi, paume vers l'avant, doigts vers le haut. L'autre main ramène doucement les doigts vers toi.", "s": "L'intérieur de l'avant-bras", "e": "Position choisie d'après l'anatomie : aucune étude comparative trouvée."},
  "et-tricepsb": {"n": "Coude derrière la tête, coude très plié", "c": 1, "i": "Même position. Plie le coude au maximum, la main descend le plus bas possible entre les omoplates.", "s": "L'arrière du bras, près du coude", "e": "Position choisie d'après l'anatomie : aucune étude comparative trouvée."}
};
var SOUZ = { tout: "Corps entier", bas: "Bas du corps", haut: "Haut du corps" };
var SOUL = {
  etir: { tout: ["et-flech", "et-ischio", "et-pecs", "et-fessiers", "et-dorsal", "et-rotation"], bas: ["et-flech", "et-ischio", "et-fessiers", "et-adduct", "et-quadri", "et-mollets"], haut: ["et-pecs", "et-dorsal", "et-epaule", "et-trapeze", "et-rotation", "et-avbras"] },
  mob: { tout: ["mo-chat", "mo-fente", "mo-9090", "mo-livre", "mo-squat", "mo-mur"], bas: ["mo-9090", "mo-fente", "mo-cheville", "mo-adduct", "mo-squat", "mo-chat"], haut: ["mo-chat", "mo-livre", "mo-mur", "mo-aiguille", "mo-fente", "mo-squat"] }
};
/* La séance complète : chaque muscle, du mollet à l'avant-bras, avec une position par passage.
   Le passage B change de position pour étirer d'autres faisceaux. z : bas ou haut du corps. */
var SOUC = {
  etir: [
    ["Mollets", "bas", "et-mollets", "et-soleaire"], ["Quadriceps", "bas", "et-quadebout", "et-quadpied"], ["Ischio-jambiers", "bas", "et-debout", "et-ecart"],
    ["Adducteurs", "bas", "et-laterale", "et-adduct"], ["Abducteurs", "bas", "et-croise", "et-torsion"], ["Fessiers", "bas", "et-fessiers", "et-pigeon"], ["Psoas et hanche", "bas", "et-flech", "et-psoaslat"],
    ["Abdominaux", "haut", "et-cobra", "et-cobratour"], ["Lombaires", "haut", "et-genoux", "et-lombcote"], ["Pectoraux", "haut", "et-pecs", "et-pecbas"], ["Épaules", "haut", "et-epaule", "et-maindos"],
    ["Grand dorsal", "haut", "et-flanc", "et-dorsmur"], ["Trapèzes", "haut", "et-trapeze", "et-hautdos"], ["Biceps", "haut", "et-bicepsl", "et-bicepsc"], ["Triceps", "haut", "et-triceps", "et-tricepsb"], ["Avant-bras", "haut", "et-flechis", "et-extens"]
  ],
  mob: [
    ["Chevilles", "bas", ["mo-chien", "mo-cheville"], ["mo-unsol"]],
    ["Genoux", "bas", ["mo-squat"], ["mo-descente"]],
    ["Hanches, avant et arrière", "bas", ["mo-fente"], ["mo-cercleg", "mo-fente2"]],
    ["Hanches, côtés", "bas", ["mo-papi"], ["mo-cosaque", "mo-adduct"]],
    ["Hanches, rotation", "bas", ["mo-cars", "mo-9090"], ["mo-hanche"]],
    ["Bas du dos", "haut", ["mo-pont"], ["mo-essuie"]],
    ["Colonne, avant et arrière", "haut", ["mo-chat", "mo-vague"], ["mo-chiencobra"]],
    ["Colonne, rotation", "haut", ["mo-livre"], ["mo-aiguille"]],
    ["Colonne, côtés", "haut", [], ["mo-porte"]],
    ["Épaules, rotation", "haut", ["mo-nuque"], ["mo-nageur"]],
    ["Omoplates", "haut", ["mo-igrec"], ["mo-obstacle"]],
    ["Épaules, bras en l'air", "haut", ["mo-mur"], ["mo-cercles"]]
  ]
};
/* Les autres exercices du même muscle, pour « Remplacer » */
var SOUG = {
  "Mollets": ["et-mollets", "et-soleaire"], "Quadriceps": ["et-quadebout", "et-quadpied", "et-quadri", "et-talons"], "Ischio-jambiers": ["et-debout", "et-ecart", "et-ischio", "et-assis"],
  "Adducteurs": ["et-laterale", "et-adduct", "et-papillon", "et-sumo", "et-jambesv"], "Abducteurs": ["et-croise", "et-torsion"], "Fessiers": ["et-fessiers", "et-pigeon", "et-genou1"], "Psoas et hanche": ["et-flech", "et-psoaslat"],
  "Abdominaux": ["et-cobra", "et-cobratour"], "Lombaires": ["et-genoux", "et-lombcote", "et-rotation"], "Pectoraux": ["et-pecs", "et-pecbas", "et-mains", "et-coudes"], "Épaules": ["et-epaule", "et-maindos", "et-crochet"],
  "Grand dorsal": ["et-flanc", "et-dorsmur", "et-dorsal", "et-grand"], "Trapèzes": ["et-trapeze", "et-hautdos", "et-nuque"], "Biceps": ["et-bicepsl", "et-bicepsc"], "Triceps": ["et-triceps", "et-tricepsb"], "Avant-bras": ["et-flechis", "et-extens", "et-avbras"],
  "Chevilles": ["mo-unsol", "mo-chien", "mo-cheville"],
  "Genoux": ["mo-descente", "mo-squat"],
  "Hanches, avant et arrière": ["mo-cercleg", "mo-fente"],
  "Hanches, côtés": ["mo-cosaque", "mo-papi", "mo-ouvre", "mo-adduct"],
  "Hanches, rotation": ["mo-cars", "mo-9090", "mo-hanche"],
  "Bas du dos": ["mo-pont", "mo-essuie", "mo-bascule"],
  "Colonne, avant et arrière": ["mo-chat", "mo-chiencobra", "mo-vague"],
  "Colonne, rotation": ["mo-livre", "mo-ouvreb", "mo-aiguille", "mo-coude", "mo-vrille"],
  "Colonne, côtés": ["mo-porte"],
  "Épaules, rotation": ["mo-nuque", "mo-nageur"],
  "Omoplates": ["mo-igrec", "mo-obstacle", "mo-epaules", "mo-omo"],
  "Épaules, bras en l'air": ["mo-mur", "mo-cercles"]
};
/* p : "A", "B" ou "AB" ; un tableau d'exercices par passage */
/* Même mouvement dans les deux passages : une seconde clé, pour que chacun se coche à part */
SOU["mo-fente2"] = SOU["mo-fente"];
function souBase(k) { return k === "mo-fente2" ? "mo-fente" : k; }
function souPlan(t, z, p) { return p.split("").map(function (l) { return SOUC[t].filter(function (m) { return z === "tout" || m[1] === z; }).reduce(function (o, m) { return o.concat(m[l === "A" ? 2 : 3] || []); }, []); }); }
function souMuscle(k) { k = souBase(k); return keysOf(SOUG).filter(function (g) { return SOUG[g].indexOf(k) >= 0; })[0] || (k === "mo-tete" ? "Cou" : ""); }
function souMinutes(ex, y) { var s = 0; ex.forEach(function (l) { l.forEach(function (k) { var c = SOU[k].c, et = k.slice(0, 3) === "et-"; s += (c ? 2 : 1) * (SOU_PREP + (et ? 30 : c ? (y ? 36 : 32) : y ? 48 : 40)); }); }); return Math.max(1, Math.round(s / 60)); }
function souPasses(x) {
  var p = x.t === "etir" ? "et-" : "mo-", vu = {}, l = Array.isArray(x.ex) ? x.ex.filter(Array.isArray).slice(0, 2).map(function (g) { return g.filter(function (k) { if (typeof k !== "string" || k.slice(0, 3) !== p || !Object.prototype.hasOwnProperty.call(SOU, k) || vu[k]) return false; vu[k] = 1; return true; }).slice(0, 20); }).filter(function (g) { return g.length; }) : [];
  return l.length ? l : souPlan(x.t, x.z, x.p3);
}
function souEx(x) {
  if (x.v === 3) return souPasses(x).reduce(function (o, l) { return o.concat(l); }, []);
  var p = x.t === "etir" ? "et-" : "mo-", l = Array.isArray(x.ex) ? x.ex.filter(function (k, i) { return typeof k === "string" && k.slice(0, 3) === p && Object.prototype.hasOwnProperty.call(SOU, k) && x.ex.indexOf(k) === i; }).slice(0, 6) : [];
  return l.length ? l : SOUL[x.t][x.z].slice(0, x.min === 15 ? 6 : 4);
}
function souOk(x) { return !!x && typeof x === "object" && RE_JOUR.test(x.d) && (x.t === "etir" || x.t === "mob") && ["tout", "bas", "haut"].indexOf(x.z) >= 0 && (x.v === 3 ? x.min > 0 && x.min <= 90 && x.min % 1 === 0 && ["A", "B", "AB"].indexOf(x.p3) >= 0 : [5, 10, 15].indexOf(x.min) >= 0); }
/* Séances d'un jour, avec leur place dans D.souplesse */
function souJour(d) { return (Array.isArray(D.souplesse) ? D.souplesse : []).map(function (x, i) { return { x: x, i: i }; }).filter(function (o) { return souOk(o.x) && o.x.d === d; }); }
function souFait(x) { return x.f && typeof x.f === "object" ? x.f : (x.f = {}); }
function souSeance(x) { return { ex: souEx(x), tours: x.v === 3 || x.min === 5 ? 1 : 2, pa: x.v === 3 ? souPasses(x) : null }; }
function souDose(k, x) { var c = SOU[k].c; return k.slice(0, 3) === "et-" ? (c ? "30 s par côté" : x && x.v !== 3 ? "60 s" : "30 s") : x && x.y ? (c ? "6 respirations par côté" : "8 respirations") : c ? "8 fois par côté" : "10 fois"; }
function souTitre(x) { return (x.t === "etir" ? "Étirements" : "Mobilité") + ", " + SOUZ[x.z].toLowerCase(); }
function souMin1(t) { return t.charAt(0).toLowerCase() + t.slice(1); }
function souSrc(k, p) { return "souplesse/" + (k === "et-tricepsb" ? "et-triceps" : souBase(k)) + (k.slice(0, 3) === "mo-" ? "-" + p : "") + ".webp"; }
function souPic(k) { return '<img class="sou-i" src="' + souSrc(k, k === "mo-nageur" || k === "mo-chiencobra" ? 1 : 2) + '" alt="" width="64" height="64">'; }
function souGrand(k, x) {
  if (k.slice(0, 3) === "et-") return '<img class="sou-1" src="' + souSrc(k) + '" alt="">';
  var b = x && x.y ? SOU[k].b : "";
  return '<div class="sou-2' + (SOU[k].f ? " sou-3" : "") + '">' + (SOU[k].f ? [1, 2, 3] : [1, 2]).map(function (p) { return '<figure><img src="' + souSrc(k, p) + '" alt=""><figcaption>' + p + "</figcaption>" + (b && b.charAt(p - 1) !== "-" ? '<span class="sou-r2">' + (b.charAt(p - 1) === "i" ? "Inspire" : "Expire") + "</span>" : "") + "</figure>"; }).join("") + "</div>";
}
function souChoix() {
  var st = { t: "etir", z: "tout", pa: "AB" }, date = S.date;
  function sg(k, l, stack) { return '<div class="seg' + (stack ? " stack" : " sou-s") + '" role="group">' + l.map(function (x) { return '<button type="button" data-sh="' + k + '" data-v="' + x[0] + '" aria-pressed="' + (String(st[k]) === String(x[0])) + '">' + (stack ? "<b>" + x[1] + '</b><span class="sub small">' + x[2] + "</span>" : x[1]) + "</button>"; }).join("") + "</div>"; }
  function draw() {
    var ex = souPlan(st.t, st.z, st.pa);
    return '<h2 id="dlg-t">Étirements et mobilité</h2>' + sg("t", [["etir", "Étirements", "Positions tenues. Le soir ou après l'effort."], ["mob", "Mobilité", "Mouvements actifs inspirés du yoga, au rythme de ta respiration. Même avant une séance."]], true) +
      '<div class="scale"><div class="scale-q"><span>Zone</span></div>' + sg("z", keysOf(SOUZ).map(function (k) { return [k, SOUZ[k]]; })) + "</div>" +
      '<div class="scale"><div class="scale-q"><span>Passages</span></div>' + sg("pa", [["A", "Le 1er"], ["B", "Le 2e"], ["AB", "Les deux"]]) + "</div>" +
      '<div class="sou-ap"><div class="sou-pics sou-15">' + ex[0].map(souPic).join("") + '</div><p class="small muted">' + souMinutes(ex, st.t === "mob") + " min. " + (st.t === "mob" ? { tout: "Des chevilles aux épaules", bas: "Des chevilles aux hanches", haut: "Du bas du dos aux épaules" }[st.z] + (st.pa === "AB" ? ", avec deux passages différents." : ".") : st.pa === "AB" ? "Mêmes muscles dans les deux passages, avec d'autres positions." : "Tous les muscles de la zone, une position chacun.") + "</p></div>" +
      '<div class="row"><button type="button" class="btn primary grow" data-sh="go">Ajouter la séance</button><button type="button" class="btn quiet" data-sh="cancel">Annuler</button></div>';
  }
  openSheet(draw(), function (b, close, back) {
    var a = b.dataset.sh, v = b.dataset.v;
    if (a === "cancel") { close(); return; }
    if (a === "go") {
      close(); if (!Array.isArray(D.souplesse)) D.souplesse = [];
      var ex = souPlan(st.t, st.z, st.pa);
      D.souplesse.push({ d: date, t: st.t, z: st.z, min: souMinutes(ex, st.t === "mob"), v: 3, y: st.t === "mob" ? 1 : 0, p3: st.pa, ex: ex, f: {} }); S.souO = null; persist(); render(); voirBloc("sou-" + (D.souplesse.length - 1)); return;
    }
    st[a] = v;
    var dl = back.querySelector(".dialog"), y = dl.scrollTop; dl.innerHTML = draw(); dl.scrollTop = y;
    var f = dl.querySelector('[data-sh="' + a + '"][data-v="' + v + '"]'); if (f) f.focus({ preventScroll: true });
  }, true);
}
function souBloc(o) {
  var x = o.x, i = o.i, s = souSeance(x), f = souFait(x), n = s.ex.filter(function (k) { return f[k]; }).length;
  if (x.ok) return '<section class="sheet" id="sou-' + i + '"><div class="sheet-head"><h2>' + souTitre(x) + '</h2><span class="state done">Faite</span></div><div class="row spread"><span class="small muted">' + x.min + " min, " + s.ex.length + ' exercices</span><button type="button" class="linkbtn" data-act="sourouvre" data-i="' + i + '">Rouvrir</button></div></section>';
  return '<section class="sheet" id="sou-' + i + '"><div class="sheet-head"><h2>' + souTitre(x) + '</h2><span class="state">' + (n && x.v !== 3 ? n + " sur " + s.ex.length : x.min + " min") + '</span></div><p class="small muted">' +
    (x.t === "etir" ? "Va jusqu'à une tension nette, jamais jusqu'à la douleur. Respire lentement." : (x.y ? "Un mouvement par souffle, par le nez si possible. Sans élan, sans forcer." : "Mouvements lents et contrôlés, sans forcer en bout de course.")) +
    '</p><button type="button" class="btn primary wide" data-act="souguide" data-i="' + i + '">' + (x.p > 0 ? "Reprendre le guidage" : x.t === "etir" ? "Me guider avec le minuteur" : "Me guider pas à pas") + '</button><div class="sou-l">' + (s.pa ? s.pa.map(function (l, q) {
      var ouv = S.souP && S.souP[i + ":" + q] !== undefined ? S.souP[i + ":" + q] : q === (s.pa.length > 1 && s.pa[0].every(function (k) { return f[k]; }) ? 1 : 0);
      return (s.pa.length > 1 ? '<button type="button" class="sou-h" data-act="soupli" data-v="' + i + ":" + q + '" aria-expanded="' + ouv + '"><b>' + (q ? "2e passage" : "1er passage") + '</b><span class="small muted">' + l.length + " exercices" + "</span></button>" : "") + (ouv || s.pa.length < 2 ? l.map(ligne).join("") : "");
    }) : s.ex.map(ligne)).join("") + '</div><button type="button" class="btn wide" data-act="soufin" data-i="' + i + '">Terminer</button><div><button type="button" class="btn small quiet danger" data-act="soudel" data-i="' + i + '">Supprimer cette séance</button></div></section>';
  function ligne(k) {
      var e = SOU[k], ou = S.souO === i + ":" + k;
      return '<div class="sou-e"><div class="sou-r"><button type="button" class="sou-o" data-act="souex" data-v="' + i + ":" + k + '" aria-expanded="' + ou + '">' + souPic(k) + "<span>" + (x.v === 3 ? '<span class="sou-m">' + souMuscle(k) + "</span>" : "") + "<b>" + e.n + '</b><span class="small muted">' + souDose(k, x) + (s.tours > 1 ? ", " + s.tours + " passages" : "") + '</span></span></button><button type="button" class="sou-v" role="checkbox" aria-checked="' + !!f[k] + '" aria-label="' + e.n + ', fait" data-act="soucoche" data-i="' + i + '" data-k="' + k + '"><i aria-hidden="true">' + (f[k] ? "✓" : "") + "</i></button></div>" +
        (ou ? '<div class="sou-d">' + souGrand(k, x) + "<p>" + e.i + "</p>" + (e.s ? '<p class="small muted">Tu dois le sentir ici : ' + souMin1(e.s) + ".</p>" : "") + '<p class="tiny muted">' + e.e + '</p><div><button type="button" class="btn small" data-act="souremp" data-i="' + i + '" data-k="' + k + '">Remplacer cet exercice</button></div></div>' : "") + "</div>";
  }
}
function souAct(a, b) {
  var i = Number(b.dataset.i), x = Array.isArray(D.souplesse) ? D.souplesse[i] : null;
  if (a === "souex") { S.souO = S.souO === b.dataset.v ? null : b.dataset.v; render(); return; }
  if (a === "soupli") { S.souP = S.souP || {}; S.souP[b.dataset.v] = b.getAttribute("aria-expanded") !== "true"; render(); return; }
  if (!souOk(x)) return;
  if (a === "souguide") { souGuide(x, i); return; }
  if (a === "souremp") { souRemplace(x, i, b.dataset.k); return; }
  if (a === "soudel") {
    dialog("Supprimer cette séance ?", '<p class="small">' + souTitre(x) + ", " + x.min + " min. Tes autres séances ne changent pas.</p>", [{ label: "Supprimer", cls: "danger", run: function () { D.souplesse.splice(i, 1); S.souO = null; persist(); render(); toast("Séance supprimée."); } }, { label: "Annuler", cls: "primary" }]);
    return;
  }
  if (a === "soucoche") { var f = souFait(x), k = b.dataset.k; if (f[k]) delete f[k]; else if (SOU[k]) f[k] = 1; }
  if (a === "soufin") { x.ok = 1; delete x.p; }
  if (a === "sourouvre") delete x.ok;
  S.souO = a === "soucoche" ? S.souO : null; persist(); render();
}
/* Semaine : une ligne discrète sous la séance du jour */
function souSemaine(d) { return souJour(d).filter(function (o) { return o.x.ok; }).map(function (o) { return '<span class="sou-w">' + (o.x.t === "etir" ? "Étirements" : "Mobilité") + ", " + o.x.min + " min</span>"; }).join(""); }
function souRemplace(x, i, k) {
  var ex = souEx(x), pr = x.t === "etir" ? "et-" : "mo-", G = keysOf(SOUG).filter(function (g) { return SOUG[g][0].slice(0, 3) === pr; }), g0 = souMuscle(k);
  if (ex.indexOf(k) < 0) return;
  function rang(g, t) { var l = SOUG[g].filter(function (q) { return ex.map(souBase).indexOf(q) < 0; }); return !l.length ? "" : '<p class="sou-gt">' + t + '</p><div class="pick-list">' + l.map(function (q) { return '<button type="button" class="pick sou-p" data-sh="q" data-v="' + q + '">' + souPic(q) + "<span><b>" + SOU[q].n + '</b><span class="small muted">' + souDose(q, x) + "</span></span></button>"; }).join("") + "</div>"; }
  openSheet('<h2 id="dlg-t">Remplacer</h2><p class="small muted">À la place de « ' + SOU[k].n + " ».</p>" + (SOUG[g0] ? rang(g0, "Même zone : " + souMin1(g0)) : "") + G.filter(function (g) { return g !== g0; }).map(function (g) { return rang(g, g); }).join("") + '<div><button type="button" class="btn wide" data-sh="cancel">Annuler</button></div>', function (b, close) {
    close(); if (b.dataset.sh !== "q" || !SOU[b.dataset.v]) return;
    var v = b.dataset.v, ch = function (l) { return l.map(function (q) { return q === k ? v : q; }); };
    x.ex = x.v === 3 ? souPasses(x).map(ch) : ch(ex); if (x.v === 3) x.min = souMinutes(x.ex, x.y);
    delete souFait(x)[k]; delete x.p; S.souO = i + ":" + v; persist(); render();
  }, true);
}
function souTexte(mon) {
  var l = []; for (var i = 0; i < 7; i++) souJour(addDays(mon, i)).forEach(function (o) { if (o.x.ok) l.push(o.x); });
  return l.length ? "\nÉTIREMENTS ET MOBILITÉ (facultatif, hors charge) : " + l.map(function (x) { return fmtShort(x.d) + " " + souMin1(souTitre(x)) + " " + x.min + " min"; }).join(" ; ") : "";
}
/* Guidage : une étape par exercice, par côté et par passage. Le temps se calcule sur l'horloge, pas sur les rafraîchissements. */
var SOU_PREP = 6;
function souEtapes(x) {
  var s = souSeance(x), out = [];
  if (s.pa) { s.pa.forEach(function (l, q) { l.forEach(function (k, j) { (SOU[k].c ? [1, 2] : [0]).forEach(function (c) { out.push({ k: k, j: j, t: 1, q: q, c: c, s: x.t === "etir" ? 30 : 0 }); }); }); }); return out; }
  for (var t = 1; t <= s.tours; t++) s.ex.forEach(function (k, j) { (SOU[k].c ? [1, 2] : [0]).forEach(function (c) { out.push({ k: k, j: j, t: t, c: c, s: x.t === "etir" ? (c ? 30 : 60) : 0 }); }); });
  return out;
}
function souGuide(x, i) {
  var E = souEtapes(x), s = souSeance(x), n = x.p > 0 && x.p < E.length ? Math.floor(x.p) : 0, ph = "prep", fin = 0, reste = 0, pause = false, tic = null, son = null, veille = null, fini = false, C = 2 * Math.PI * 86;
  try { var AC = window.AudioContext || window.webkitAudioContext; if (AC) { son = new AC(); if (son.resume) { var pr = son.resume(); if (pr && pr.catch) pr.catch(function () {}); } } } catch (err) { son = null; }
  function bip(hz, quand) {
    if (!son || (D.vue && D.vue.bip === false)) return;
    try {
      var t = son.currentTime + (quand || 0), o = son.createOscillator(), g = son.createGain();
      o.frequency.value = hz; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.35, t + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
      o.connect(g); g.connect(son.destination); o.start(t); o.stop(t + 0.22);
    } catch (err) {}
  }
  function eveille() { try { if (navigator.wakeLock && !veille) navigator.wakeLock.request("screen").then(function (w) { if (fini) { w.release(); return; } veille = w; w.addEventListener("release", function () { veille = null; }); }, function () {}); } catch (err) {} }
  function vis() { if (document.visibilityState === "hidden") { if (!pause && E[n].s) basculer(); } else eveille(); }
  function stop() { fini = true; clearInterval(tic); document.removeEventListener("visibilitychange", vis); if (veille) { try { veille.release(); } catch (err) {} veille = null; } if (son) { var c = son; son = null; setTimeout(function () { try { c.close(); } catch (err) {} }, 700); } }
  function ferme() { stop(); var b = document.getElementById("dialog"); b.hidden = true; b.innerHTML = ""; persist(); render(); }
  function duree() { return ph === "prep" ? SOU_PREP : E[n].s; }
  function sec() { return Math.max(0, pause ? reste : (fin - Date.now()) / 1000); }
  function lance(p) { ph = p; pause = false; fin = Date.now() + duree() * 1000; }
  function basculer() { if (pause) { fin = Date.now() + reste * 1000; pause = false; } else { reste = sec(); pause = true; } draw(); }
  function vers(m) {
    if (m > n) { var f = souFait(x); for (var j = n; j < m; j++) if (E[j].t === s.tours && E[j].c !== 1) f[E[j].k] = 1; }
    if (m >= E.length) { x.ok = 1; delete x.p; persist(); stop(); fin2(); return; }
    n = Math.max(0, m); if (n) x.p = n; else delete x.p;
    persist(); if (E[n].s) lance("prep"); draw(true);
  }
  function fin2() {
    var dl = document.querySelector("#dialog .dialog");
    dl.innerHTML = '<div class="sou-g sou-z"><span class="sou-ok" aria-hidden="true">✓</span><h2 id="dlg-t" tabindex="-1">Séance terminée</h2><p class="small muted">' + souTitre(x) + ", " + x.min + ' min. Elle apparaît dans Semaine.</p><button type="button" class="btn primary wide" data-sh="x">Fermer</button></div>'; dl.scrollTop = 0;
  }
  function chrono() {
    var d = document.getElementById("sou-t"); if (!d) return;
    var r = sec(), st = String(Math.ceil(r - 0.05)); if (d.textContent !== st) d.textContent = st;
    document.getElementById("sou-c").setAttribute("stroke-dashoffset", (C * (1 - r / duree())).toFixed(1));
  }
  function html() {
    var e = E[n], o = SOU[e.k], nx = null; for (var j = n + 1; j < E.length && !nx; j++) if (E[j].k !== e.k) nx = E[j];
    var bipOn = !(D.vue && D.vue.bip === false), cote = e.c ? (e.c === 1 ? "Premier côté" : "Autre côté") : "";
    var cercle = '<div class="sou-t' + (ph === "prep" && e.s ? " prep" : "") + (!e.s && x.y ? " souffle" : "") + '"><svg viewBox="0 0 200 200" width="150" height="150" aria-hidden="true"><circle cx="100" cy="100" r="86" class="f"/><circle id="sou-c" cx="100" cy="100" r="86" class="a" stroke-dasharray="' + C.toFixed(1) + '" stroke-dashoffset="0" transform="rotate(-90 100 100)"/></svg><div>' + (e.s ? '<b id="sou-t">' + duree() + "</b><span>" + (pause ? "en pause" : ph === "prep" ? "en place" : "secondes") + "</span>" : "<b>" + (x.y ? (e.c ? 6 : 8) : e.c ? 8 : 10) + "</b><span>" + (x.y ? "respirations" : "fois") + "</span>") + "</div></div>";
    return '<div class="sou-g"><div class="row spread"><span class="small muted">Exercice ' + (e.j + 1) + " sur " + (s.pa ? s.pa[e.q].length : s.ex.length) + (s.pa && s.pa.length > 1 ? (e.q ? ", 2e passage" : ", 1er passage") : "") + (s.tours > 1 ? ", passage " + e.t + " sur " + s.tours : "") + '</span><button type="button" class="linkbtn" data-sh="x">Quitter</button></div><div class="sou-b" aria-hidden="true">' + (s.pa ? s.pa[e.q] : s.ex).map(function (k, j) { return '<i class="' + (j < e.j ? "f" : j === e.j ? "c" : "") + '"></i>'; }).join("") + '</div><div>' + (s.pa ? '<span class="sou-m">' + souMuscle(e.k) + "</span>" : "") + '<h2 id="dlg-t" tabindex="-1">' + o.n + "</h2></div>" + souGrand(e.k, x) + "<p>" + o.i + "</p>" + cercle +
      '<p class="sou-c" role="status"><b>' + (e.s && ph === "prep" ? (e.c === 2 ? "Change de côté" : "Mets-toi en place") : cote || (x.y && o.b === "ee" ? "Expire de chaque côté, inspire au milieu" : e.k === "mo-nuque" || e.k === "mo-unsol" || e.k === "mo-chien" || e.k === "mo-essuie" || e.k === "mo-vrille" || e.k === "mo-tete" ? "En changeant de côté à chaque fois" : "Les deux côtés ensemble")) + "</b></p>" +
      '<div class="row">' + (e.s ? '<button type="button" class="btn grow" data-sh="p">' + (pause ? "Reprendre" : "Pause") + "</button>" : '<button type="button" class="btn grow" data-sh="prec"' + (n ? "" : " disabled") + ">Précédent</button>") + '<button type="button" class="btn primary grow" data-sh="suiv">' + (n === E.length - 1 ? "Terminer" : "Suivant") + "</button></div>" +
      '<div class="row spread">' + (nx ? '<span class="small muted">Ensuite : ' + souMin1(SOU[nx.k].n) + "</span>" : "<span></span>") + (e.s ? '<button type="button" class="linkbtn sou-son" data-sh="bip" aria-pressed="' + bipOn + '">' + (bipOn ? "Couper le bip" : "Activer le bip") + "</button>" : "") + "</div></div>";
  }
  function draw(haut) { var dl = document.querySelector("#dialog .dialog"); if (!dl) return; var y = dl.scrollTop; dl.innerHTML = html(); dl.scrollTop = haut ? 0 : y; if (E[n].s) chrono(); }
  if (E[n].s) lance("prep");
  openSheet(html(), function () {}, true);
  var back = document.getElementById("dialog");
  back.onclick = function (ev) {
    var b = ev.target.closest("[data-sh]"); if (!b || b.disabled) return; var a = b.dataset.sh;
    if (a === "x") ferme();
    else if (fini) return;
    else if (a === "p") basculer();
    else if (a === "suiv") vers(n + 1);
    else if (a === "prec") vers(n - 1);
    else if (a === "bip") { D.vue = D.vue || {}; if (D.vue.bip === false) { delete D.vue.bip; bip(880); } else D.vue.bip = false; persist(); draw(); }
  };
  document.addEventListener("visibilitychange", vis); eveille();
  tic = setInterval(function () {
    if (back.hidden || !document.getElementById("dlg-t")) { stop(); return; }
    if (pause || !E[n].s) return;
    if (sec() <= 0) { if (ph === "prep") { bip(620); lance("tenue"); draw(); } else { bip(880); bip(880, 0.28); vers(n + 1); return; } }
    chrono();
  }, 200);
}
function addOpts(date, types) { return (inBlock(date) ? keysOf(P.sessions) : ["MENSU"]).filter(function (t) { return types.indexOf(t) < 0; }); }
function addSheet(date, types) {
  var t = types.filter(function (x) { var d = sessionDef(x), s = seance(date, x); return d && d.kind !== "repos" && !hasData(s) && !isReplaced(date, x); })[0], run = sportsOn().some(function (x) { return x.v === "course"; });
  function b(v, l) { return '<button type="button" class="btn" data-act="addj" data-v="' + v + '">' + l + "</button>"; }
  return '<section class="sheet" id="ajout"><h2>Ajouter en plus</h2><p class="small muted">' + (t ? esc(shortName(t)) + " reste prévue. Pour faire autre chose à la place, touche « Changer »." : "S'ajoute à ta journée, sans rien remplacer.") + '</p><div class="cg-a">' +
    (run ? b("recup", "Footing récup.") + b("ef", "Footing zone 2") : "") + b("cardio", run ? "Autre cardio" : "Activité cardio") + b("seance", "Autre séance") + '</div><button type="button" class="btn wide" data-act="addj" data-v="souplesse">Étirements et mobilité</button></section>';
}
function newCardio(date, sport, ctype) {
  var n = 1; cardioOf(date).forEach(function (x) { n = Math.max(n, Number(x.type.slice(6)) + 1); });
  var c = seance(date, "CARDIO" + n, true); c.cardio = 1; c.sport = sport; c.ctype = ctype; return c;
}
function voirBloc(id) { var el = document.getElementById(id); if (el) el.scrollIntoView({ block: "start" }); }
function addAct(v) {
  var date = S.date;
  if (v === "souplesse") { souChoix(); return; }
  if (v === "cardio") { cardioDialog(date, null); return; }
  if (v === "recup" || v === "ef") { var c = newCardio(date, "course", v); persist(); render(); voirBloc("c-" + c.type); return; }
  var types = plannedFor(date) || [], opts = addOpts(date, types).filter(function (t) { var x = seance(date, t); return t !== "REPOS" && !(x && (hasData(x) || x.ajoutee)); });
  var h = '<h2 id="dlg-t">Ajouter une séance</h2><p class="small muted">En plus de ta journée : rattrapage, séance faite un autre jour, séance libre.</p><div class="pick-list">';
  function row(t, l, d) { return '<button type="button" class="pick" data-sh="t" data-v="' + esc(t) + '"><span><b>' + esc(l) + "</b>" + (d ? '<span class="small">' + esc(d) + "</span>" : "") + '</span><span class="chev" aria-hidden="true">›</span></button>'; }
  if (!libreOf(date)) h += row(LIBRE, "Séance libre", "Tu composes avec le matériel que tu as.");
  opts.forEach(function (t) { h += row(t, sessionName(t, date), ""); });
  openSheet(h + '</div><div><button type="button" class="btn wide" data-sh="cancel">Annuler</button></div>', function (b, close) {
    close(); if (b.dataset.sh !== "t") return; var t = b.dataset.v;
    if (t === LIBRE) { libreDialog(date, null); return; }
    var s = seance(date, t, true); s.ajoutee = true; persist(); render(); voirBloc("sess-" + seanceId(date, t));
  }, true);
}
function sessionSheet(date, type, w) {
  var s = seance(date, type) || {}, id = seanceId(date, type), st, other = !!(s.programme && (!P || s.programme !== P.id) && hasData(s));
  var def = (other && defOf(s)) || sessionDef(type) || defOf(s);
  if (other || s.avSem) w = s.semaine || w;
  else if (isCompType(type)) w = weekOfProg(compProg(), date);
  if (def && def.kind === "course" && def.custom && def.plan && def.plan[w - 1] && def.plan[w - 1].lab && !s.plan) def = Object.assign({}, def, { name: def.plan[w - 1].lab });
  var smk = smodKind(date, type, def, s), ld = def.kind === "muscu" && !s.plan && !hasData(s) && !s.garderSeries && lendemainDur(date);
  if (s.smod && s.smod.statut) st = smodState(s);
  else if (s.arret && s.arret.motif) st = '<span class="state warn">Terminée plus tôt</span>';
  else st = hasData(s) ? '<span class="state done">Notée</span>' : ld ? '<span class="state alt">Adaptée</span>' : s.adapte && s.adapte.repos ? '<span class="state alt">Repos</span>' : s.adapte ? '<span class="state alt">Adaptée</span>' : '<span class="state">À faire</span>';
  var h = '<section class="sheet" id="sess-' + esc(id) + '"><div class="sheet-head"><h2>' + esc(s.plan ? s.plan.name : other || !sessionDef(type) || def.custom ? def.name || type : sessionName(type, date)) + "</h2>" + (def.kind === "repos" ? "" : st) + "</div>";
  if (s.avSem) h += '<div class="note info"><b>Avancée de la semaine ' + esc(s.semaine) + ".</b> Les charges sont celles de la semaine " + esc(s.semaine) + ".</div>";
  if (s.pour) h += '<p class="small muted">' + (s.avanceDe ? "Avancée du " + esc(fmtLong(s.avanceDe)) + ", à la place de « " : "À la place de « ") + esc(shortName(s.pour)) + " ».</p>";
  if (s.change && s.smod && s.smod.statut) { CK = null; return h + chgNote(date, type, s, id) + "</section>"; }
  if (s.ajoutee && !s.pour && !s.avSem && !(s.smod && s.smod.statut)) {
    var dj = P && inBlock(date) && weekOf(date) < P.semaines && valuesOf(D.seances).filter(function (x) { return x.type === type && x.date < date && x.date >= mondayOfDate(date) && realData(x) && !x.avSem; })[0];
    if (dj && !avDe(weekOf(date) + 1).some(function (x) { return x.type === type; })) h += '<div class="note info stack"><p><b>' + esc(shortName(type)) + " est déjà faite " + esc(JOURS_L[dow(dj.date)]) + ".</b> Est-ce celle de la semaine " + (weekOf(date) + 1) + ', en avance ?</p><div><button type="button" class="btn small primary" data-act="avmarque" data-id="' + esc(id) + '">Oui, l\'avancer</button></div></div>';
  }
  if (s.ajoutee && !s.pour && !(s.smod && s.smod.statut)) h += '<div><button type="button" class="linkbtn danger" data-act="seancedel" data-id="' + esc(id) + '">Supprimer cette séance</button></div>';
  h += sessBar(date, type, def, s, id, w);
  var smOpen = smk && s.smod && s.smod.statut;
  CK = smk ? { kind: def.kind, name: def.name, id: id, smod: !smOpen && !hasData(s) } : null;
  if (smOpen) { var ckh = def.kind === "tests" || def.kind === "mensu" || !hasVal(s.checkin) ? "" : checkin(s, id); CK = null; return h + ckh + '<div data-smod="' + esc(id) + '">' + smodPanel(date, type, def, s, id) + "</div></section>"; }

  if (s.adapte && def.kind !== "course" && (s.adapte.repos || def.kind === "sport")) { CK = null; return h + adapteNote(s, id) + "</section>"; }
  if (def.kind === "muscu") h += adapteNote(s, id) + bodyMuscu(date, def, w, s, id);
  else if (def.kind === "course") h += courseSession(date, def, w, s, id);
  else if (def.kind === "sport") h += bodySport(def, s, id);
  else if (def.kind === "repos") h += bodyRepos(def, s, id);
  else if (def.kind === "tests") h += bodyTests(def, s, id);
  else if (def.kind === "mensu") h += bodyMensu(s, id);
  CK = null;
  return h + "</section>";
}
function ckVals(s) {
  var c = Object.assign({}, s.checkin || {}), p = s.date && D.pesees[s.date];
  if (toNum(c.sommeil) === null && p && toNum(p.sq) !== null) c.sommeil = p.sq;
  return c;
}
function checkin(s, id) {
  var c = ckVals(s), ctx = CK && CK.id === id ? CK : null, r = readinessFor(readiness(c), ctx), qs = CHECK.filter(function (q) { return q.k !== "sommeil" || toNum((s.checkin || {}).sommeil) !== null || !s.date; });
  var noSleep = toNum(c.sommeil) === null, h = '<div class="section"><h3>Avant de commencer</h3>';
  if (r && !(S.ckOpen && S.ckOpen[id])) {
    h += '<button type="button" class="sumline" data-act="ckopen" data-id="' + esc(id) + '"><span>Forme <b>' + fmt(r.avg, 1) + " sur 5</b></span><span class=\"linkbtn\">Modifier</span></button>";
    if (r.level !== "ok") h += '<div class="note ' + r.level + (ctx && ctx.smod && r.level === "stop" ? ' stack"><p>' : '">') + "<b>" + r.title + ".</b> " + r.text + (ctx && ctx.smod && r.level === "stop" ? '</p><div><button type="button" class="btn small primary" data-act="chgmenu" data-id="' + esc(id) + '">Changer ou sauter la séance</button></div></div>' : "</div>");
    return h + "</div>";
  }
  qs.forEach(function (q) { if (q.k === "sommeil" && toNum((s.checkin || {}).sommeil) === null) return; h += scaleQ(id, "checkin." + q.k, q.label, q.lo, q.hi, c[q.k]); });
  if (noSleep) h += '<p class="tiny muted">Qualité du sommeil : à noter en haut, dans « Ce matin ».</p>';
  if (r && ctx && ctx.smod && r.level === "stop") h += '<div class="note stop stack"><p><b>' + r.title + " (" + fmt(r.avg, 1) + " sur 5).</b> " + r.text + '</p><div><button type="button" class="btn small primary" data-act="chgmenu" data-id="' + esc(id) + '">Changer ou sauter la séance</button></div></div>';
  else if (r) h += '<div class="note ' + r.level + '"><b>' + r.title + " (" + fmt(r.avg, 1) + " sur 5).</b> " + r.text + "</div>";
  return h + "</div>";
}
function setRows(id, base, rows, n, o) {
  var h = '<div class="sets"><div class="set-head"><span></span><span>' + esc(o.head) + "</span><span>" + (o.repsHead || "Reps") + "</span><span>RIR</span><span></span></div>";
  for (var i = 0; i < n; i++) {
    var row = rows[i] || {}, b = base + "." + i + ".";
    var cl = o.load !== null && o.load !== undefined ? o.load : "";
    h += '<div class="set"><span class="i">' + (i + 1) + "</span>" +
      inp("seances", id, b + "c", row.c, 'inputmode="decimal" aria-label="Série ' + (i + 1) + ', charge en kg" placeholder="' + (cl !== "" ? fmt(cl) : "kg") + '"') +
      inp("seances", id, b + "r", row.r, 'inputmode="numeric" aria-label="Série ' + (i + 1) + (o.repsHead ? ', durée en secondes' : ', répétitions') + '" placeholder="' + esc(String(o.reps)) + '"') +
      inp("seances", id, b + "rir", row.rir, 'inputmode="decimal" aria-label="Série ' + (i + 1) + ', RIR" placeholder="' + fmt(o.rir) + '"') +
      '<button type="button" class="fill" data-act="fill" data-id="' + esc(id) + '" data-base="' + b + '" data-c="' + cl + '" data-r="' + o.reps + '" data-rir="' + o.rir + '">= prévu</button></div>';
  }
  return h + '</div><div><button type="button" class="btn small quiet" data-act="addset" data-id="' + esc(id) + '" data-base="' + base + "." + n + '">Ajouter une série</button></div>';
}
function ech0(e) { return !!(e.ech && echelleOf(exCat(e))); }
function sameLoad(txt, v) { var n = nums(String(txt).replace(/,/g, ".")); return v !== null && v !== undefined && n.length > 0 && n.some(function (x) { return Math.abs(x - v) < 0.01; }) && n.length === 1; }
function bodyMuscu(date, def, w, s, id) {
  var h = "";
  if (s.arret && s.arret.motif) h += '<div class="note warn"><b>Séance terminée plus tôt</b> (' + esc(motifLabel(MOTIFS_ARRET, s.arret.motif)) + "). Les exercices non notés comptent comme non faits.</div>";
  var ld = !s.plan && !hasData(s) && !s.garderSeries && lendemainDur(date), ldOff = !s.plan && !hasData(s) && s.garderSeries && lendemainDur(date);
  if (ld) h += '<div class="note info stack"><p><b>' + esc(ld.name) + " très dur hier.</b> " + esc(ld.texte || "Règle de ton programme : une série de moins par exercice, mêmes charges.") + '</p><div><button type="button" class="linkbtn" data-act="toggle" data-col="seances" data-id="' + esc(id) + '" data-path="garderSeries">Garder toutes les séries</button></div></div>';
  else if (ldOff) h += '<div class="note info stack"><p>Toutes les séries gardées malgré la séance très dure d\'hier.</p><div><button type="button" class="linkbtn" data-act="toggle" data-col="seances" data-id="' + esc(id) + '" data-path="garderSeries">Appliquer la règle : une série de moins</button></div></div>';
  h += checkin(s, id);
  var r = readiness(ckVals(s)), light = r && r.level === "stop";
  h += '<div class="hr"></div><div class="section"><div class="h3row"><h3>Exercices</h3><button type="button" class="aide-btn" data-act="aide" data-k="ex" aria-expanded="' + !!(S.aide && S.aide.ex) + '" aria-label="Comment noter">?</button></div>' + (S.aide && S.aide.ex ? '<p class="small muted">Note pour chaque série la charge, les répétitions faites et ton RIR ressenti (répétitions que tu aurais encore pu faire). « = prévu » remplit la série avec la cible.</p>' : "") + "</div>";
  var items = s.plan ? s.plan.ex.map(function (x) { return { e: x, p: x.p }; }) : def.ex.map(function (e) { return { e: e, p: presc(e, w) }; });
  items.forEach(function (it) {
    var e = it.e, p = it.p; if (!p) return;
    var ad = s.adapte || {}, sg = suggestion(e, p, date), planned = Math.max(1, p.sets - (light || ad.court || ld ? 1 : 0));
    var rows = (s.sets && s.sets[e.id]) || {}, has = rowsOk(rows).length > 0, n = Math.max(planned, keysOf(rows).length);
    var rirT = (light ? p.rirN + 1 : p.rirN) + (ad.facile ? 2 : 0), mod = (s.mods || {})[e.id];
    var tag = mod ? (mod.statut === "saute" ? '<span class="state warn">Sauté</span>' : '<span class="state alt">Remplacé</span>') : (e.ss ? '<span class="ss">' + esc(e.ss) + "</span>" : "");
    var ekey = id + "|" + e.id, rp0 = s.remp && s.remp[e.id], rn = rempNom(mod, rp0), doneEx = mod ? (mod.statut === "saute" || (rp0 && rowsN(rp0.sets) >= planned)) : rowsN(rows) >= planned;
    if (!(S.exOpen && S.exOpen[ekey])) {
      var nOk = mod ? (rp0 ? rowsN(rp0.sets) : 0) : rowsN(rows), sumT;
      if (mod && mod.statut === "saute") sumT = "Sauté" + (mod.motif ? " (" + motifLabel(MOTIFS_EX, mod.motif).toLowerCase() + ")" : "");
      else if (doneEx) sumT = (mod && !rn ? "Remplacé : " : "") + rowsTxt(mod ? rp0.sets : rows);
      else {
        var sg1 = rn ? "" : sg && sg.load !== null && sg.load !== undefined ? loadLabel(e, sg.load) : p.load || "";
        sumT = (mod && !rn ? "Remplacé · " : "") + planned + " × " + p.reps + (sg1 ? " · " + sg1 : "") + " · RIR " + (light || ad.facile ? fmt(rirT) : p.rir) + (nOk ? " · " + nOk + " série" + (nOk > 1 ? "s" : "") + " notée" + (nOk > 1 ? "s" : "") + " sur " + planned : "");
      }
      var rirs = doneEx ? valuesOf(mod ? (rp0 && rp0.sets) || {} : rows).map(function (x) { return toNum(x && x.rir); }).filter(function (x) { return x !== null; }) : [];
      var pk = mod && mod.statut !== "saute" && rp0 && rempCat(rp0) ? catK(rempCat(rp0)) : exCat(e);
      h += '<div class="ex ex-closed"><button type="button" class="ex-sum" data-act="exopen" data-k="' + esc(ekey) + '" aria-expanded="false"><span class="ex-code">' + esc(e.code || e.id) + "</span>" + pictoSvg(pk) + '<span class="grow"><b>' + titreEx(e, rn) + "</b>" + (e.ss ? '<span class="tiny muted">' + esc(e.ss) + "</span>" : "") + '<span class="small muted">' + esc(sumT + (rirs.length ? " · RIR " + rirs.map(function (x) { return fmt(x); }).join(", ") : "")) + "</span></span>" +
        (doneEx ? (mod && mod.statut === "saute" ? '<span class="tick skip" role="img" aria-label="Exercice sauté"><svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M2.5 2.5l7 7M9.5 2.5l-7 7"/></svg></span>' : '<span class="tick" aria-hidden="true">✓</span>') : '<span class="btn small primary ex-go">' + (nOk ? "Continuer" : "Noter") + "</span>") + "</button></div>";
      return;
    }
    var ak = !mod ? exCat(e) : mod.statut !== "saute" && rp0 && rempCat(rp0) ? catK(rempCat(rp0)) : "";
    h += '<div class="ex"><div class="ex-title"><h3' + (rn ? ' class="ex-dbl"' : "") + '><span class="ex-code">' + esc(e.code || e.id) + "</span><span>" + titreEx(e, rn) + "</span></h3>" + tag + '<button type="button" class="linkbtn" data-act="exopen" data-k="' + esc(ekey) + '" aria-expanded="true">Replier</button></div>';
    var ca0 = !mod && !ech0(e) && !s.plan && !has ? chargeAdvice(e, p, date) : null, dayLoad = ca0 ? (s.chg && toNum(s.chg[e.id]) !== null ? toNum(s.chg[e.id]) : ca0.load) : sg ? sg.load : null;
    h += '<div class="stats"><div class="stat"><b>' + planned + " × " + esc(p.reps) + '</b><span>séries × reps</span></div>' +
      (rn ? "" : dayLoad !== null && dayLoad !== undefined ? '<div class="stat"><b>' + esc(loadLabel(e, dayLoad)) + '</b><span>charge du jour</span></div>' : p.load ? '<div class="stat"><b>' + esc(p.load) + '</b><span>charge prévue</span></div>' : "") +
      '<div class="stat"><b>' + esc(light || ad.facile ? fmt(rirT) : p.rir) + '</b><span>RIR visé</span></div>' +
      '<div class="stat"><b>' + esc(p.rest || e.rest) + '</b><span>repos</span></div></div>';
    if (s.lim && !rn && p.load && !e.bw && !e.time && !has) h += '<p class="small muted">Charge prévue pas possible aujourd\'hui ? Prends la plus lourde que tu as et fais plus de répétitions, au même RIR.</p>';
    var ech = e.ech && echelleOf(exCat(e));
    if (!mod && ech) {
      h += '<p class="advice">Au poids du corps, sans lest : vise le haut de la fourchette au RIR visé.</p>';
      if (e.note) h += '<p class="small muted">' + esc(e.note) + "</p>";
      if (!s.plan && !has) h += varBlock(e, p, id, date);
      h += setRows(id, "sets." + e.id, rows, n, { head: "Lest (kg)", load: 0, reps: p.repsN, rir: rirT, repsHead: e.time ? "Sec." : "" });
      h += '<div class="row"><button type="button" class="btn small quiet" data-act="modopen" data-id="' + esc(id) + '" data-ex="' + esc(e.id) + '">Sauté ou remplacé</button>' + atlasBtn(ak) + '</div>';
    } else if (!mod) {
      var ca = !s.plan && !has ? chargeAdvice(e, p, date) : null;
      if (ca) { h += chargeNote(ca, e, p, s, id); sg = { load: s.chg && toNum(s.chg[e.id]) !== null ? toNum(s.chg[e.id]) : ca.load, src: "" }; }
      else h += sg ? (/^d'après/.test(sg.src) ? '<p class="tiny muted">' + esc((p.load && !sameLoad(p.load, sg.load) ? "Prévue : " + p.load + ", ajustée " : "D") + sg.src.replace(/^d/, p.load && !sameLoad(p.load, sg.load) ? "d" : "")).replace(/\.?$/, ".") + "</p>" : "") : '<p class="advice">Choisis la charge au RIR visé, puis note-la.</p>';
      if (e.note) h += '<p class="small muted">' + esc(e.note) + "</p>";
      h += setRows(id, "sets." + e.id, rows, n, { head: e.bw || e.time ? "Lest (kg)" : "Charge (kg)", load: sg ? sg.load : null, reps: p.repsN, rir: rirT, repsHead: e.time ? "Sec." : "" });
      h += '<div class="row"><button type="button" class="btn small quiet" data-act="modopen" data-id="' + esc(id) + '" data-ex="' + esc(e.id) + '">Sauté ou remplacé</button>' + atlasBtn(ak) + '</div>';
    } else {
      h += modPanel(e, p, s, id, mod, planned, rirT, date);
      if (atlasOk(ak)) h += '<div class="row">' + atlasBtn(ak) + '</div>';
      if (has) h += '<p class="small muted">Séries faites avant le changement :</p>' + setRows(id, "sets." + e.id, rows, keysOf(rows).length, { head: e.bw ? "Lest (kg)" : "Charge (kg)", load: sg ? sg.load : null, reps: p.repsN, rir: rirT });
    }
    h += "</div>";
  });
  h += plusBloc(s, id, date);
  h += '<div class="hr"></div>' + arretBlock(s, id) + bilan(s, id, true, { duree: true, charge: true });
  return h;
}
/* Variante d'un exercice sans matériel : niveau actuel, et conseil de passer à la suivante quand
   toutes les séries de la dernière séance ont atteint le haut de la fourchette (Kotarsky et al. 2018). */
function varReady(e, p, date) {
  var k = exCat(e), L = echelleOf(k); if (!L || L.indexOf(k) >= L.length - 1) return null;
  var top = nums(p.reps).pop(), lc = lastCat(k, date); if (!top || !lc) return null;
  if (e.varDepuis && lc.date < e.varDepuis) return null;
  if (e.garde && lc.date <= e.garde) return null;
  if (lc.rows.length < 2 || !lc.rows.every(function (r) { return toNum(r.r) >= top; })) return null;
  return { last: lc, next: L[L.indexOf(k) + 1], top: top };
}
function varBlock(e, p, id, date) {
  var k = exCat(e), L = echelleOf(k), i = L.indexOf(k), r = varReady(e, p, date), h = "";
  if (r) {
    var nn = CAT[r.next].n, cn = CAT[k].n;
    h += '<div class="note info stack"><p><b>Variante plus difficile conseillée.</b> Le ' + esc(fmtShort(r.last.date)) + ", tu as fait au moins " + r.top + " répétitions à chaque série de « " + esc(cn.toLowerCase()) + " ». Passe à « " + esc(nn.toLowerCase()) + " » : au début, tu feras moins de répétitions, c'est normal.</p>" +
      '<div class="row"><button type="button" class="btn small primary" data-act="varset" data-id="' + esc(id) + '" data-ex="' + esc(e.id) + '" data-k="' + r.next + '">Passer à la variante suivante</button>' +
      '<button type="button" class="linkbtn" data-act="vargarde" data-id="' + esc(id) + '" data-ex="' + esc(e.id) + '" data-d="' + r.last.date + '">Garder celle-ci</button></div></div>';
  }
  return h + '<div class="row"><span class="small muted grow">Variante ' + (i + 1) + " sur " + L.length + '</span><button type="button" class="linkbtn" data-act="varpick" data-id="' + esc(id) + '" data-ex="' + esc(e.id) + '">Changer de variante</button></div>';
}
function varTargets(k) {
  var out = [];
  if (!P) return out;
  keysOf(P.sessions).forEach(function (t) { var d = P.sessions[t]; if (d && d.kind === "muscu" && d.ex) d.ex.forEach(function (e) { if (e.ech && exCat(e) === k) out.push(e); }); });
  return out;
}
function setVariant(id, exId, k) {
  var date = id.slice(0, id.lastIndexOf("_")), type = id.slice(id.lastIndexOf("_") + 1), def = P && P.sessions[type];
  var e0 = def && def.ex ? def.ex.filter(function (e) { return e.id === exId; })[0] : null; if (!e0 || !CAT[k]) return;
  var from = exCat(e0), c = CAT[k];
  freezeAll(false);
  varTargets(from).forEach(function (e) { e.cat = k; e.name = c.n; e.mu = c.mu; e.bw = !!c.bw; e.time = !!c.time || undefined; e.note = VAR_NOTE[k] || ""; e.varDepuis = date; delete e.garde; });
  if (P.src && P.src.seances) P.src.seances.forEach(function (ss) { (ss.ex || []).forEach(function (x) { if (x.ech && x.k === from) { x.k = k; x.note = VAR_NOTE[k] || ""; } }); });
  /* séance du jour déjà commencée sur d'autres exercices : la variante change quand même pour celui-ci */
  var cur = D.seances[id];
  if (cur && cur.plan) cur.plan.ex.forEach(function (x) { if (x.id === exId && !rowsOk((cur.sets || {})[exId] || {}).length) { x.cat = k; x.name = c.n; x.mu = c.mu; x.note = VAR_NOTE[k] || ""; } });
  persist(); render(); toast("Nouvelle variante : " + c.n.toLowerCase());
}
function varPick(id, exId) {
  var type = id.slice(id.lastIndexOf("_") + 1), def = P && P.sessions[type];
  var e = def && def.ex ? def.ex.filter(function (x) { return x.id === exId; })[0] : null; if (!e) return;
  var k = exCat(e), L = echelleOf(k), rr = nums((e.reps || []).filter(Boolean)[0]); if (!L) return;
  var h = '<h2 id="dlg-t">Choisir la variante</h2><p class="small muted">Prends celle où tu fais ' + esc(rr.length > 1 ? "entre " + rr[0] + " et " + rr[rr.length - 1] : "assez de") + ' répétitions propres. Du plus facile au plus difficile :</p><div class="pick-list">';
  L.forEach(function (v, i) { var c = CAT[v]; h += '<button type="button" class="pick" data-sh="pick" data-k="' + v + '"' + (v === k ? " disabled" : "") + "><span><b>" + (i + 1) + ". " + esc(c.n) + '</b><span class="small muted">' + esc(VAR_NOTE[v] || "") + '</span></span><span class="meta">' + (v === k ? "actuelle" : c.bwf ? "≈ " + Math.round(c.bwf * 100) + " % du poids" : "") + "</span></button>"; });
  h += '</div><p class="tiny muted">Part du poids du corps poussée aux pompes : Ebben et al., J Strength Cond Res 2011.</p><div><button type="button" class="btn wide" data-sh="cancel">Fermer</button></div>';
  openSheet(h, function (b, close) { close(); if (b.dataset.sh === "pick") setVariant(id, exId, b.dataset.k); }, true);
}
function varGarde(id, exId, d) {
  var type = id.slice(id.lastIndexOf("_") + 1), def = P && P.sessions[type];
  var e = def && def.ex ? def.ex.filter(function (x) { return x.id === exId; })[0] : null; if (!e) return;
  varTargets(exCat(e)).forEach(function (x) { x.garde = d; });
  persist(); render();
}
/* Exercice remplacé : l'exercice prévu est barré, suivi du nom de celui qui a été fait. Vide si le nom n'est pas encore choisi. */
function rempNom(mod, rp) { return mod && mod.statut === "remplace" && rp ? (CAT[rempCat(rp)] ? CAT[rempCat(rp)].n : rp.nom || "") : ""; }
function titreEx(e, rn) { return rn ? '<s class="ex-old">' + esc(nomEx(e)) + '</s><span class="ex-new"><span role="img" aria-label="remplacé par">↳</span> ' + esc(rn) + "</span>" : esc(nomEx(e)); }
function modPanel(e, p, s, id, mod, planned, rirT, date) {
  var h = '<div class="panel">';
  h += '<div class="scale"><div class="scale-q"><span>Que s\'est-il passé ?</span></div>' + seg("seances", id, "mods." + e.id + ".statut", [{ v: "remplace", l: "Remplacé par un autre" }, { v: "saute", l: "Sauté" }], mod.statut) + "</div>";
  h += '<div class="scale"><div class="scale-q"><span>Pourquoi ?</span></div>' + seg("seances", id, "mods." + e.id + ".motif", MOTIFS_EX, mod.motif) + "</div>";
  if (mod.motif === "douleur") h += '<div class="scale"><div class="scale-q"><span>Où ?</span></div>' + zones(id, "mods." + e.id + ".zone", mod.zone) + "</div>";
  if (mod.motif === "autre") h += '<label class="field"><span>Précise</span>' + inp("seances", id, "mods." + e.id + ".precision", mod.precision, "") + "</label>";
  if (mod.statut === "remplace") {
    var rp = (s.remp || {})[e.id] || {}, rc = rp.k ? CAT[rp.k] : null, rows = rp.sets || {};
    h += '<div class="scale"><div class="scale-q"><span>Exercice de remplacement</span></div>';
    if (rc) {
      h += '<div class="row"><b class="grow">' + esc(rc.n) + '</b><button type="button" class="btn small" data-act="rempchange" data-id="' + esc(id) + '" data-ex="' + esc(e.id) + '">Changer</button></div></div>';
    } else {
      var sug = rempSuggestions(e, 3, date);
      if (sug.length) h += '<p class="small muted">Même mouvement que « ' + esc(e.name) + " » :</p><div class=\"pk-list\">" + sug.map(function (k) { var l = lastCat(k, date); return '<button type="button" class="pk" data-act="rempk" data-id="' + esc(id) + '" data-ex="' + esc(e.id) + '" data-k="' + k + '">' + pictoSvg(k) + '<span class="nm">' + esc(CAT[k].n) + '</span><span class="meta">' + (l ? esc(fmtShort(l.date)) : "") + "</span></button>"; }).join("") + "</div>";
      h += '<div><button type="button" class="btn wide" data-act="rempmenu" data-id="' + esc(id) + '" data-ex="' + esc(e.id) + '">Chercher dans la bibliothèque</button></div></div>';
      h += '<label class="field"><span>Ou écris son nom, s\'il n\'est pas dans la bibliothèque</span>' + inp("seances", id, "remp." + e.id + ".nom", rp.nom, 'placeholder="Nom de l\'exercice"') + "</label>";
    }
    if (rc || rp.nom) {
      var rk2 = rempCat(rp); if (!rc && rk2) rc = CAT[rk2];
      var last = rc ? lastCat(rk2, date) : lastRemp(rp.nom, date), step = rc ? (rc.per ? 2 : 2.5) : (e.step || 2.5);
      var bwThen = rc && rc.bw && last ? bodyweight(last.date) * (rc.bwf || 1) : 0, bwNow = rc && rc.bw ? bodyweight(date) * (rc.bwf || 1) : 0;
      var load = last ? targetFrom(last, p, step, bwThen, bwNow) : null, le = { bw: !!(rc && rc.bw) };
      h += '<p class="advice">' + (last ? "Charge conseillée : " + esc(loadLabel(le, load)) + ' <span class="muted">(dernière fois le ' + esc(fmtShort(last.date)) + ")</span>" : "Première fois sur cet exercice : choisis la charge au RIR visé, même nombre de séries et de reps.") + "</p>";
      h += setRows(id, "remp." + e.id + ".sets", rows, Math.max(planned, keysOf(rows).length), { head: rc && rc.bw ? "Lest (kg)" : rc && rc.per ? "kg / haltère" : "Charge (kg)", load: load, reps: p.repsN, rir: rirT });
      h += '<p class="small muted">' + (rc ? (rp.k ? "" : "Reconnu dans la bibliothèque : « " + esc(rc.n) + " ». ") + "Ces séries comptent pour « " + esc(rc.n) + " » dans tes courbes de force et ton volume. Elles ne changent pas les charges conseillées de « " + esc(e.name) + " »."
        : "Ces séries comptent dans ton volume pour les muscles de « " + esc(e.name) + " », mais n'ont pas de courbe de force et ne changent pas ses charges conseillées. Choisis l'exercice dans la bibliothèque pour qu'il ait sa courbe.") + "</p>";
    }
  }
  return h + '<div><button type="button" class="btn small quiet" data-act="modclose" data-id="' + esc(id) + '" data-ex="' + esc(e.id) + '">Annuler, exercice fait normalement</button></div></div>';
}
function arretBlock(s, id) {
  var a = s.arret;
  if (!a) return "";
  var h = '<div class="panel"><h3>Séance terminée plus tôt</h3><div class="scale"><div class="scale-q"><span>Pourquoi ?</span></div>' + seg("seances", id, "arret.motif", MOTIFS_ARRET, a.motif) + "</div>";
  if (a.motif === "douleur") {
    h += '<div class="scale"><div class="scale-q"><span>Où ?</span></div>' + zones(id, "arret.zone", a.zone) + "</div>";
    h += scaleQ(id, "arret.intensite", "Intensité de la douleur", "gêne", "très forte", a.intensite, 10);
  }
  h += '<label class="field"><span>Précision (facultatif)</span>' + inp("seances", id, "arret.note", a.note, 'placeholder="ex. réunion avancée, salle fermée plus tôt"') + "</label>";
  if (a.motif === "temps" || a.motif === "imprevu") h += '<p class="small muted">Aucune conséquence sur la suite : les charges conseillées restent calculées sur les séries faites.</p>';
  return h + '<div><button type="button" class="btn small quiet" data-act="arretclose" data-id="' + esc(id) + '">Annuler, séance finie normalement</button></div></div>';
}
function bilan(s, id, full, o) {
  var b = s.bilan || {}, h = '<div class="section"><h3>' + (full ? "Après la séance" : "Bilan") + "</h3>";
  o = o || {};
  if (full) h += scaleQ(id, "bilan.rpe", "Difficulté globale de la séance", "très facile", "maximale", b.rpe, 10);
  if (o.duree) h += '<label class="field"><span>Durée de la séance (min), facultatif</span>' + inp("seances", id, "duree", s.duree, 'inputmode="numeric"') + "</label>";
  if (o.charge) h += '<div data-live="' + esc(id) + '" data-kind="charge">' + chargeLine(s) + "</div>";
  var plus = (b.douleurs && keysOf(b.douleurs).some(function (k) { return b.douleurs[k]; })) || b.note || (S.bilPlus && S.bilPlus[id]);
  if (plus) {
    h += '<div class="scale"><div class="scale-q"><span>Douleurs (pas les courbatures)</span></div>' + zones(id, "bilan.douleurs", b.douleurs) + "</div>";
    h += '<label class="field"><span>Remarques</span>' + txt("seances", id, "bilan.note", b.note, "Facultatif : sensations, exercice à changer, machine prise…") + "</label>";
  } else h += '<div><button type="button" class="linkbtn" data-act="bilplus" data-id="' + esc(id) + '">Ajouter une douleur ou une remarque</button></div>';
  return h + "</div>";
}
/* ---------- Séance libre (hors salle) ---------- */
function rowsFor(c, obj) { return c && c.time ? valuesOf(obj).filter(function (r) { return r && toNum(r.t); }) : rowsOk(obj); }
function bestRow(c, rows) {
  var best = null, score = -1;
  rows.forEach(function (r) {
    var v = c && c.time ? toNum(r.t) : e1rm(toNum(r.c) + (c && c.bw ? 75 : 0), toNum(r.r), toNum(r.rir) !== null ? toNum(r.rir) : 2);
    if (v > score) { score = v; best = r; }
  });
  return best;
}
/* Exercice du programme noté dans une séance (consignes figées en priorité, code « cat » du programme) */
function progEx(s, id) {
  var prog = D.programmes[s.programme], def = prog && prog.sessions ? prog.sessions[s.type] : null;
  var pe = def && def.ex ? def.ex.filter(function (e) { return e.id === id; })[0] : null;
  var fe = s.plan ? s.plan.ex.filter(function (e) { return e.id === id; })[0] : null;
  var e = fe || pe; if (!e) return null;
  var cat = exCat(fe) || exCat(pe), c = CAT[cat];
  return { id: id, name: nomEx(e), bw: !!e.bw, cat: cat,
    mu: (c && c.mu) || (fe && fe.mu) || (pe && pe.mu) || null, gr: (c && c.gr) || (fe && fe.gr) || (pe && pe.gr) || "" };
}
function catRows(s, k) {
  var out = [];
  if (s.type === LIBRE) (s.liste || []).forEach(function (it) { if (catK(it.k) === k && s.sets && s.sets[it.u]) out = out.concat(rowsFor(CAT[k], s.sets[it.u])); });
  else if (s.sets) {
    keysOf(s.sets).forEach(function (exId) { var e = progEx(s, exId); if (e && e.cat === k) out = out.concat(rowsOk(s.sets[exId])); });
    plusListe(s).forEach(function (it) { if (catK(it.k) === k && s.sets[it.u]) out = out.concat(rowsFor(CAT[k], s.sets[it.u])); });
  }
  if (s.type !== LIBRE) keysOf(s.remp).forEach(function (exId) { var r = s.remp[exId]; if (r && r.sets && rempCat(r) === k) out = out.concat(rowsOk(r.sets)); });
  return out;
}
function byDateDesc(a, b) { return a.date < b.date ? 1 : -1; }
function lastCat(k, before) {
  var list = valuesOf(D.seances).filter(function (s) { return s.date < before && suggestOk(s); }).sort(byDateDesc);
  for (var i = 0; i < list.length; i++) { var rows = catRows(list[i], k); if (rows.length) return { date: list[i].date, rows: rows, best: bestRow(CAT[k], rows), salle: list[i].type !== LIBRE }; }
  return null;
}
function lastAutre(nom, before) {
  var key = String(nom).trim().toLowerCase();
  var list = valuesOf(D.seances).filter(function (s) { return s.date < before && s.liste && suggestOk(s); }).sort(byDateDesc);
  for (var i = 0; i < list.length; i++) {
    var s = list[i], rows = [];
    (s.liste || []).forEach(function (it) { if (it.k === "autre" && String(it.nom || "").trim().toLowerCase() === key && s.sets && s.sets[it.u]) rows = rows.concat(rowsOk(s.sets[it.u])); });
    if (rows.length) return { date: s.date, rows: rows, best: bestRow(null, rows), salle: false };
  }
  return null;
}
function perfText(c, r) {
  if (!r) return "";
  if (c && c.time) return (toNum(r.c) ? "+" + fmt(toNum(r.c)) + " kg, " : "") + fmt(toNum(r.t), 0) + " s" + (toNum(r.m) !== null ? ", marge " + fmt(toNum(r.m), 0) + " s" : "");
  var load = c && c.bw ? (toNum(r.c) > 0 ? "+" + fmt(toNum(r.c)) + " kg" : "poids de corps") : fmt(toNum(r.c)) + " kg";
  return load + " × " + fmt(toNum(r.r), 0) + (toNum(r.rir) !== null ? ", RIR " + fmt(toNum(r.rir)) : "");
}
function muscleName(k) { for (var i = 0; i < MUSCLES.length; i++) if (MUSCLES[i][0] === k) return MUSCLES[i][1]; return k; }
function volText(mon) {
  var sun = addDays(mon, 6), d = doneVol(mon, sun), p = blockWeek(mon) ? plannedVol(mon, sun) : null;
  return MUSCLES.map(function (m) { return m[1].toLowerCase() + " " + fmt(d.m[m[0]]) + (p ? "/" + fmt(p.m[m[0]]) : ""); }).join(", ");
}
function libreName(it) { var c = CAT[it.k]; return c ? c.n : it.k === "autre" ? (it.nom || "Autre exercice") : "Exercice"; }
function limBox(s, id, prog) {
  return '<button type="button" role="checkbox" aria-checked="' + !!s.lim + '" class="chk-item lim-box" data-act="toggle" data-col="seances" data-id="' + esc(id) + '" data-path="lim"><span class="box" aria-hidden="true"></span><span class="grow"><b>' + (prog ? "Charges limitées aujourd'hui" : "Charges limitées") + '</b><span class="small muted">' +
    (prog ? "Sans ton matériel habituel : la séance compte comme faite, mais pas dans tes courbes de force, tes bilans de force ni pour les charges conseillées des prochaines séances."
      : "Matériel de la maison : la séance ne compte pas dans tes courbes de force ni pour les charges conseillées à la salle. Le volume, la semaine et la récupération comptent normalement.") + "</span></span></button>";
}
function libreSheet(date) {
  var s = libreOf(date), id = seanceId(date, LIBRE), liste = s.liste || [], st;
  if (s.arret && s.arret.motif) st = '<span class="state warn">Terminée plus tôt</span>';
  else st = hasData(s) ? '<span class="state done">Notée</span>' : s.lieu === "club" ? '<span class="state">À faire</span>' : '<span class="state alt">Hors salle</span>';
  var h = '<section class="sheet" id="libre"><div class="sheet-head"><div class="titled"><h2>Séance libre</h2><span class="small muted">' + esc(libreSub(s)) + "</span></div>" + st + "</div>";
  h += '<div><button type="button" class="linkbtn" data-act="libreedit">Modifier</button> <button type="button" class="linkbtn danger av-del" data-act="seancedel" data-id="' + esc(id) + '">Supprimer</button></div>';
  valuesOf(D.seances).forEach(function (o) { if (o.date === date && o.change && o.change.t === LIBRE) h += chgNote(date, o.type, o, seanceId(date, o.type)); });
  if (s.remplace && s.zr) h += libreCompteNote(date, s);
  h += limBox(s, id, false);
  if (s.arret && s.arret.motif) h += '<div class="note warn"><b>Séance terminée plus tôt</b> (' + esc(motifLabel(MOTIFS_ARRET, s.arret.motif)) + ").</div>";
  h += checkin(s, id);
  h += '<div class="hr"></div><div class="section"><h3>Exercices</h3><p class="small muted">Ajoute les exercices dans l\'ordre où tu les fais. Pour chaque série : charge, reps faites et RIR ressenti (répétitions que tu aurais encore pu faire).</p>' +
    (liste.length ? "" : '<p class="small muted">Aucun exercice pour l\'instant.</p>') + "</div>";
  liste.forEach(function (it, i) { h += libreEx(s, id, it, i, date); });
  h += '<button type="button" class="btn outline wide" data-act="libreadd" data-id="' + esc(id) + '">Ajouter un exercice</button>';
  h += '<div class="hr"></div>' + arretBlock(s, id) + bilan(s, id, true, { duree: true, charge: true });
  return h + "</section>";
}
/* plus : exercice ajouté à une séance du programme (code « + », bouton Replier, conseil pour le lendemain) */
function libreEx(s, id, it, i, date, plus) {
  var c = CAT[it.k] || null, time = !!(c && c.time), rows = (s.sets && s.sets[it.u]) || {}, n = Math.max(parseInt(it.cible, 10) || (time ? 2 : 3), keysOf(rows).length), name = libreName(it);
  var h = '<div class="ex" id="ex-' + esc(it.u) + '"><div class="ex-title"><h3><span class="ex-code">' + (plus ? "+" : i + 1) + "</span>" + esc(name) + "</h3>" + (plus ? '<button type="button" class="linkbtn" data-act="exopen" data-k="' + esc(id + "|" + it.u) + '" aria-expanded="true">Replier</button>' : "") + '<button type="button" class="icon-btn" data-act="librerm" data-id="' + esc(id) + '" data-u="' + esc(it.u) + '" aria-label="Retirer ' + esc(name) + ' de la séance">' + ICON_X + "</button></div>";
  if (it.k === "autre") h += '<label class="field"><span>Nom de l\'exercice</span>' + inp("seances", id, "liste." + i + ".nom", it.nom, 'placeholder="ex. Rotation externe à l\'élastique"') + "</label>" +
    '<div class="scale"><div class="scale-q"><span>Muscle travaillé</span></div>' + seg("seances", id, "liste." + i + ".mu", MUSCLES.map(function (m) { return { v: m[0], l: m[1] }; }), it.mu) + "</div>" +
    '<p class="small muted">Noté dans le journal et le résumé pour Claude, et compté dans le volume du muscle choisi. Pas de courbe de force pour cet exercice.</p>';
  if (plus) h += plusConseil(date, it);
  var last = it.k === "autre" ? (it.nom ? lastAutre(it.nom, date) : null) : c ? lastCat(catK(it.k), date) : null;
  h += '<p class="advice">' + (last ? "Dernière fois : " + esc(perfText(c, last.best)) + ' <span class="muted">(' + esc(fmtShort(last.date)) + (last.salle ? ", à la salle" : "") + ")</span>"
    : time ? "Première fois : note la durée tenue et la marge qu'il te restait." : "Première fois sur cet exercice : choisis une charge qui laisse 2 répétitions en réserve.") + "</p>";
  if (s.lim && last && !time) h += '<p class="small muted">Avec tes charges du jour, vise le même RIR en faisant plus de répétitions ; ces séries ne changent pas tes charges de salle.</p>';
  if (it.cible) h += '<p class="small">Prévu : ' + esc(it.cible) + (it.consigne ? ". " + esc(it.consigne) : "") + "</p>";
  h += libreRows(id, it.u, rows, n, c, last);
  if (c && c.bw) h += '<p class="tiny muted">Poids de corps : mets 0 dans Lest. ' + (c.bwf ? (c.bwf >= 0.6 && c.bwf < 0.7 ? "Les deux tiers de ton poids du jour sont comptés" : "Environ " + Math.round(c.bwf * 100) + " % de ton poids du jour est compté") : "Ton poids du jour est compté") + " dans la force estimée.</p>";
  if (time) h += '<p class="tiny muted">Marge : combien de secondes tu aurais encore pu tenir, comme le RIR.</p>';
  return h + '<div class="row"><button type="button" class="btn small quiet" data-act="addset" data-id="' + esc(id) + '" data-base="sets.' + esc(it.u) + "." + n + '">Ajouter une série</button>' + atlasBtn(catK(it.k)) + '</div></div>';
}
function libreRows(id, u, rows, n, c, last) {
  var time = !!(c && c.time), bw = !!(c && c.bw), f = time ? ["c", "t", "m"] : ["c", "r", "rir"];
  var heads = time ? ["Lest (kg)", "Durée (s)", "Marge (s)"] : [bw ? "Lest (kg)" : c && c.per ? "kg / haltère" : "Charge (kg)", "Reps", "RIR"];
  var aria = time ? ["lest en kg", "durée en secondes", "marge en secondes"] : [bw ? "lest en kg" : "charge en kg", "répétitions", "RIR"];
  var ph = time ? ["kg", "s", "s"] : ["kg", "reps", "RIR"], modes = time ? ["decimal", "numeric", "numeric"] : ["decimal", "numeric", "decimal"];
  var h = '<div class="sets"><div class="set-head"><span></span><span>' + heads.join("</span><span>") + "</span><span></span></div>";
  for (var i = 0; i < n; i++) {
    var row = rows[i] || {}, src = i > 0 ? rows[i - 1] : (last ? last.best : null), b = "sets." + u + "." + i + ".";
    var ok = src && f.some(function (k) { return toNum(src[k]) !== null; });
    h += '<div class="set"><span class="i">' + (i + 1) + "</span>";
    f.forEach(function (k, j) { var pv = ok && toNum(src[k]) !== null ? fmt(toNum(src[k])) : ph[j]; h += inp("seances", id, b + k, row[k], 'inputmode="' + modes[j] + '" aria-label="Série ' + (i + 1) + ", " + aria[j] + '" placeholder="' + esc(pv) + '"'); });
    h += ok ? '<button type="button" class="fill" data-act="fillvals" data-id="' + esc(id) + '" data-base="' + b + '" data-v="' + f.map(function (k) { return k + "=" + (toNum(src[k]) !== null ? toNum(src[k]) : ""); }).join(";") + '" aria-label="Série ' + (i + 1) + ' : reprendre ' + (i > 0 ? "la série précédente" : "ta dernière performance") + '">= préc.</button>' : "<span></span>";
    h += "</div>";
  }
  return h + "</div>";
}
function libreCandidates(date) { return (plannedFor(date) || []).filter(function (t) { var d = sessionDef(t); return d && d.kind === "muscu" && !hasData(seance(date, t)); }); }
function openSheet(html, onAct, tall) {
  var back = document.getElementById("dialog");
  back.innerHTML = '<div class="dialog' + (tall ? " tall" : "") + '" role="dialog" aria-modal="true" aria-labelledby="dlg-t">' + html + "</div>";
  back.hidden = false;
  function close() { back.hidden = true; back.innerHTML = ""; }
  back.onclick = function (ev) {
    if (ev.target === back) { close(); return; }
    var b = ev.target.closest("[data-sh]"); if (b && !b.disabled) onAct(b, close, back);
  };
  var t = back.querySelector("#dlg-t"); if (t) { t.setAttribute("tabindex", "-1"); t.focus(); }
  return close;
}
function libreDialog(date, preT) {
  var cur = libreOf(date), cands = libreCandidates(date);
  var st = { lieu: cur ? cur.lieu || "maison" : "maison", lim: cur ? !!cur.lim : true, remplace: cur ? cur.remplace || "" : (preT && cands.indexOf(preT) >= 0 ? preT : "") };
  function draw() {
    var h = '<h2 id="dlg-t">Séance libre</h2><p class="small muted">Pour t\'entraîner hors de ta salle. Tu ajoutes les exercices un par un, puis tu notes charge, reps et RIR comme d\'habitude.</p>';
    h += '<div class="scale"><div class="scale-q"><span>Où t\'entraînes-tu ?</span></div><div class="seg" role="group">' + LIEUX.map(function (o) { return '<button type="button" data-sh="lieu" data-v="' + o.v + '" aria-pressed="' + (st.lieu === o.v) + '">' + esc(o.l) + "</button>"; }).join("") + "</div></div>";
    if (!cur || cur.lieu !== "club") h += '<button type="button" role="checkbox" aria-checked="' + st.lim + '" class="chk-item" data-sh="lim"><span class="box" aria-hidden="true"></span><span class="grow"><b>Charges limitées</b><span class="small muted">Matériel de la maison : la séance ne compte pas dans tes courbes de force ni pour les charges conseillées à la salle. Le volume, la semaine et la récupération comptent normalement.</span></span></button><p class="tiny muted">Cochée d\'office à la maison. Décoche-la si tu as le matériel pour forcer comme à la salle.</p>';
    if (cands.length) {
      var one = cands.length === 1;
      h += '<div class="scale"><div class="scale-q"><span>' + (one ? "Et la séance prévue, " + esc(shortName(cands[0])) + " ?" : "Et les séances prévues ?") + '</span></div><div class="seg stack" role="group">';
      cands.forEach(function (t) { h += '<button type="button" data-sh="remp" data-v="' + esc(t) + '" aria-pressed="' + (st.remplace === t) + '">' + (one ? "Remplacée par cette séance libre" : "Remplace " + esc(shortName(t))) + "</button>"; });
      h += '<button type="button" data-sh="remp" data-v="" aria-pressed="' + (st.remplace === "") + '">' + (one ? "Je la ferai un autre jour" : "Aucune, je les ferai un autre jour") + "</button></div>";
      h += '<p class="small muted">' + (st.remplace ? (function () { var zt = zoneTxt(profOf(st.remplace, P && inBlock(date) ? weekOf(date) : 1)); return zt ? esc(shortName(st.remplace)) + " comptera comme faite cette semaine si tu y travailles surtout " + zt + ". La suite du programme ne change pas." : esc(shortName(st.remplace)) + " ne comptera comme faite que si tu le demandes : ce n'est pas le même type de séance."; })() : "La séance prévue reste à faire : tu pourras l'ajouter un autre jour avec «\u00a0Ajouter une séance\u00a0».") + "</p></div>";
    }
    h += '<div class="row"><button type="button" class="btn primary grow" data-sh="ok">' + (cur ? "Enregistrer" : "Commencer") + '</button><button type="button" class="btn quiet" data-sh="cancel">Annuler</button></div>';
    if (cur) h += '<div><button type="button" class="btn small quiet danger" data-sh="del">Supprimer cette séance libre</button></div>';
    return h;
  }
  function del() { delete D.seances[seanceId(date, LIBRE)]; persist(); render(); toast("Séance libre supprimée."); }
  openSheet(draw(), function (b, close, back) {
    var a = b.dataset.sh;
    if (a === "lim") { st.lim = !st.lim; b.setAttribute("aria-checked", st.lim); return; }
    if (a === "lieu" || a === "remp") {
      if (a === "lieu") { st.lieu = b.dataset.v; st.lim = st.lieu === "maison"; } else st.remplace = b.dataset.v;
      back.querySelector(".dialog").innerHTML = draw();
      var again = back.querySelector('[data-sh="' + a + '"][data-v="' + b.dataset.v + '"]'); if (again) again.focus();
    } else if (a === "cancel") { S.libreK = null; close(); }
    else if (a === "ok") {
      close();
      var s = seance(date, LIBRE, true); s.libre = true; s.lieu = st.lieu;
      if (st.lieu !== "club") { if (st.lim) s.lim = true; else delete s.lim; }
      if (st.remplace && (!cur || cur.remplace !== st.remplace)) { s.zr = 1; delete s.compte; }
      if (st.remplace) s.remplace = st.remplace; else delete s.remplace;
      if (!s.liste) s.liste = [];
      deplierLibre(); persist(); render();
      if (!cur) { var el = document.getElementById("libre"); if (el) el.scrollIntoView({ block: "start" }); if (S.libreK) { var lk = S.libreK; S.libreK = null; libreAddItem(seanceId(date, LIBRE), lk); } else libreMenu(seanceId(date, LIBRE)); }
    } else if (a === "del") {
      close();
      if (hasData(cur)) dialog("Supprimer la séance libre ?", '<p class="small">Les séries et le bilan notés dans cette séance seront effacés.</p>', [{ label: "Supprimer", cls: "danger", run: del }, { label: "Annuler", cls: "primary" }]);
      else del();
    }
  }, true);
}
/* Familles et mouvements de la bibliothèque, pour le menu d'ajout et de remplacement (affichage seulement) */
var FAMILLES = [
  ["Poussée", [["Développés couché et incliné", "dc-barre dc-halt di-barre di-halt dd-barre dc-smith di-smith"], ["Chest press (machine)", "chest-disques chest-incl-disques chest-decl-disques chest-guide chest-incl-guide"], ["Épaules", "dm-barre dm-halt dm-smith shoulder-disques shoulder-guide landmine el-lat el-lat-poulie el-lat-machine el-front"], ["Écartés", "ecarte-poulie-haute ecarte-poulie-mi ecarte-poulie-basse pec-deck"], ["Pompes et dips", "pompes pompes-serrees pompes-table pompes-chaise pompes-genoux pompes-pieds dips dips-assist"]]],
  ["Tirage", [["Tractions", "tractions tractions-neutre tractions-supi tractions-assist"], ["Tirage vertical", "tirage-vert-large tirage-vert-serre tirage-vert-supi tirage-vert-1b tirage-vert-div pullover-poulie"], ["Tirage horizontal et rowing", "tirage-horiz-serre tirage-horiz-large tirage-horiz-1b row-barre row-1b row-inv tbar-poitrine row-machine-large row-machine-serree row-guide-large row-guide-serree row-div"], ["Haut du dos", "face-pull oiseau oiseau-machine shrug"]]],
  ["Bras", [["Biceps", "curl-barre curl-halt curl-incl curl-marteau"], ["Triceps", "ext-pb-corde ext-pb-v ext-pb-barre ext-pb-inv ext-pb-1b ext-pb-1b-nu ext-pt-corde ext-pt-barre ext-pt-1b ext-katana kickback-poulie ext-croisee ext-banc-poulie ext-halt"]]],
  ["Jambes", [["Squats et presses", "squat front-squat squat-halt hack-squat pendulum-squat presse-incl presse-horiz squat-pdc squat-lent squat-1j"], ["Fentes", "fentes fentes-arr fente-bulg fente-bulg-pdc"], ["Soulevés de terre", "sdt-conv sdt-trap sdt-sumo sdtr-barre sdtr-halt"], ["Leg curls", "leg-curl-assis leg-curl-allonge"], ["Fessiers", "hip-thrust pont pont-1j"], ["Mollets", "mollets"]]],
  ["Tronc", [["Gainage et abdos", "gainage gainage-lat crunch releve"], ["Bas du dos", "superman ext-lombaire"], ["Au temps", "chaise"]]]
];
var EX_FAM = {};
FAMILLES.forEach(function (f, fi) { f[1].forEach(function (g, gi) { g[1] = g[1].split(" ").filter(function (k) { return CAT[k]; }); g[1].forEach(function (k) { EX_FAM[k] = [fi, gi]; }); }); });
(function () {
  var extra = [];
  CATALOGUE.forEach(function (g) { if (!g.hidden) g.ex.forEach(function (c) { if (!EX_FAM[c.k]) extra.push(c.k); }); });
  if (extra.length) { FAMILLES.push(["Autres", [["Autres", extra]]]); extra.forEach(function (k) { EX_FAM[k] = [FAMILLES.length - 1, 0]; }); }
})();
function famOf(k) { var x = EX_FAM[catK(k)]; return x ? x[0] : 0; }
function normTxt(t) { return String(t || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, " ").trim(); }
/* Remplacement d'un exercice du programme : exercices de la bibliothèque qui travaillent directement
   le même muscle principal, en commençant par les remplacements cités par le programme. */
function primaryMuscle(e) {
  var c = CAT[exCat(e)], mu = (c && c.mu) || e.mu || {};
  for (var k in mu) if (mu[k] === 1) return k;
  return null;
}
function rempSuggestions(e, n, date) {
  var own = exCat(e), pm = primaryMuscle(e), out = [], f = EX_FAM[own];
  function ok(k) { var c = CAT[k]; return c && !c.time && k !== own && out.indexOf(k) < 0 && EX_FAM[k]; }
  (e.alt || []).forEach(function (a) { var k = catK(bankMatch(a)); if (ok(k)) out.push(k); });
  if (f) {
    var same = FAMILLES[f[0]][1][f[1]][1].filter(ok), seen = {};
    if (date) same.forEach(function (k) { var l = lastCat(k, date); seen[k] = l ? l.date : ""; });
    same.map(function (k, i) { return [k, i]; }).sort(function (a, b) { var da = seen[a[0]] || "", db = seen[b[0]] || ""; return da !== db ? (da < db ? 1 : -1) : a[1] - b[1]; }).forEach(function (x) { out.push(x[0]); });
  }
  if (pm) CATALOGUE.forEach(function (g) { if (!g.hidden) g.ex.forEach(function (c) { if (ok(c.k) && c.mu && c.mu[pm] === 1) out.push(c.k); }); });
  return out.slice(0, n || 4);
}
/* Menu unique pour ajouter ou remplacer un exercice : recherche, suggestions, familles par mouvement, pictogrammes.
   o : title, sub, date, own (exercice prévu), present (code → mention), presentOff, sug (codes), recent, fam, free, freeLabel, onPick(k), onFree(nom) */
function exMenu(o) {
  var q = "", fam = o.fam || 0, lastC = {}, date = o.date || todayStr();
  function last(k) { if (!(k in lastC)) lastC[k] = lastCat(k, date); return lastC[k]; }
  function row(k) {
    var c = CAT[k], pres = o.present && o.present[k], dis = o.own === k || (pres && o.presentOff), meta = o.own === k ? "prévu" : pres || "";
    if (!meta) { var l = last(k); meta = l ? fmtShort(l.date) : c.time ? "au temps" : ""; }
    return '<button type="button" class="pk" data-sh="pick" data-k="' + k + '"' + (dis ? " disabled" : "") + ">" + pictoSvg(k) + '<span class="nm">' + esc(c.n) + '</span><span class="meta">' + esc(meta) + "</span></button>";
  }
  function freeRow(label, sub) { return '<button type="button" class="pk pk-free" data-sh="free"><span class="pk-plus" aria-hidden="true">+</span><span class="nm">' + esc(label) + (sub ? '<span class="small muted">' + esc(sub) + "</span>" : "") + "</span></button>"; }
  function body() {
    var h = "";
    if (q) {
      var words = normTxt(q).split(" "), res = [];
      FAMILLES.forEach(function (f) { f[1].forEach(function (g) { g[1].forEach(function (k) { var t = normTxt(CAT[k].n); if (res.indexOf(k) < 0 && words.every(function (w) { return t.indexOf(w) >= 0; })) res.push(k); }); }); });
      h += '<p class="small muted exm-cnt" role="status">' + (res.length ? res.length + " exercice" + (res.length > 1 ? "s" : "") : "Aucun exercice de la bibliothèque") + "</p>" + res.map(row).join("");
      if (o.free) h += freeRow("« " + q.trim() + " » n'est pas dans la liste ?", o.freeLabel);
      return h;
    }
    if (o.sug && o.sug.length) h += '<h3 class="exm-sec">Même mouvement</h3>' + o.sug.map(row).join("");
    if (o.recent) {
      var rec = keysOf(EX_FAM).map(function (k) { return [k, last(k)]; }).filter(function (x) { return x[1] && diffDays(date, x[1].date) <= 42; })
        .sort(function (a, b) { return a[1].date < b[1].date ? 1 : a[1].date > b[1].date ? -1 : 0; }).slice(0, 5);
      if (rec.length) h += '<h3 class="exm-sec">Faits récemment</h3>' + rec.map(function (x) { return row(x[0]); }).join("");
    }
    h += '<div class="exm-fam" role="tablist">' + FAMILLES.map(function (f, i) { return '<button type="button" role="tab" data-sh="fam" data-f="' + i + '" aria-selected="' + (i === fam) + '">' + esc(f[0]) + "</button>"; }).join("") + "</div>";
    FAMILLES[fam][1].forEach(function (g) { h += '<h4 class="exm-sec">' + esc(g[0]) + "</h4>" + g[1].map(row).join(""); });
    if (o.free) h += '<h4 class="exm-sec">Pas dans la liste</h4>' + freeRow("Autre exercice…", o.freeLabel);
    return h;
  }
  var html = '<div class="exm-hd"><h2 id="dlg-t">' + esc(o.title) + '</h2><button type="button" class="exm-x" data-sh="cancel" aria-label="Fermer">✕</button></div>' + (o.sub ? '<p class="small muted">' + esc(o.sub) + "</p>" : "") +
    '<div class="exm-srch"><span aria-hidden="true">⌕</span><input type="search" id="exm-q" placeholder="Chercher un exercice" autocomplete="off" enterkeyhint="search" aria-label="Chercher un exercice"></div><div id="exm-list">' + body() + "</div>";
  var close = openSheet(html, function (b, cl) {
    var a = b.dataset.sh;
    if (a === "fam") { fam = Number(b.dataset.f); draw(); var t = document.querySelector("#exm-list .exm-fam"); if (t) t.scrollIntoView({ block: "start" }); var on = t && t.querySelector('[aria-selected="true"]'); if (on) on.scrollIntoView({ inline: "nearest", block: "nearest" }); return; }
    if (a === "pick") { cl(); o.onPick(b.dataset.k); return; }
    if (a === "free") { cl(); o.onFree(q.trim()); return; }
    cl();
  }, true);
  function draw() { var l = document.getElementById("exm-list"); if (l) l.innerHTML = body(); }
  var inpEl = document.getElementById("exm-q");
  if (inpEl) inpEl.addEventListener("input", function () { q = inpEl.value; draw(); });
  return close;
}
function rempMenu(id, exId, e) {
  var date = id.slice(0, id.lastIndexOf("_")), own = exCat(e);
  exMenu({ title: "Remplacer l'exercice", sub: e.name, date: date, own: own, sug: rempSuggestions(e, 4, date), fam: own ? famOf(own) : 0,
    free: true, freeLabel: "Sans courbe de force",
    onPick: function (k) { setRemp(id, exId, k); }, onFree: function (nom) { setRempNom(id, exId, nom); } });
}
/* Exercice de bibliothèque d'un remplacement : choisi dans la liste, ou reconnu d'après le nom écrit */
function rempCat(r) { if (!r) return ""; if (r.k && CAT[r.k]) return catK(r.k); return catK(bankMatch(r.nom)); }
function setRempNom(id, exId, nom) {
  var doc = docFor("seances", id), rp = (doc.remp && doc.remp[exId]) || {};
  delete rp.k; rp.nom = nom || ""; setPath(doc, "remp." + exId, rp); persist(); render();
  if (!nom) { var f = document.querySelector('[data-path="remp.' + exId + '.nom"]'); if (f) f.focus(); }
}
function setRemp(id, exId, k) {
  var doc = docFor("seances", id), rp = (doc.remp && doc.remp[exId]) || {};
  if (k) { rp.k = k; rp.nom = CAT[k].n; } else { delete rp.k; delete rp.nom; }
  setPath(doc, "remp." + exId, rp); persist(); render();
}
function libreMenu(id) {
  var us = id.lastIndexOf("_"), date = id.slice(0, us), s = D.seances[id] || seance(date, id.slice(us + 1), true), present = {};
  if (s.type !== LIBRE) {
    var df = s.plan || sessionDef(s.type) || defOf(s); if (df) (df.ex || []).forEach(function (e) { var k = exCat(e); if (k) present[k] = "au programme"; });
    keysOf(s.remp).forEach(function (x) { var k = rempCat(s.remp[x]); if (k) present[catK(k)] = "dans la séance"; });
  }
  (s.liste || []).forEach(function (it) { if (CAT[it.k]) present[catK(it.k)] = "dans la séance"; });
  function add(k, nom) { libreAddItem(id, k, nom); }
  exMenu({ title: "Ajouter un exercice", date: date, present: present, presentOff: true, recent: true, free: true, freeLabel: "Pas de courbe de force",
    onPick: function (k) { add(k); }, onFree: function (nom) { add("autre", nom); } });
}
function libreAddItem(id, k, nom) {
  var doc = D.seances[id]; if (!doc) return;
  if (!doc.liste) doc.liste = [];
  doc.nU = (doc.nU || 0) + 1;
  var u = "lx" + doc.nU, it = { u: u, k: k };
  if (doc.type !== LIBRE) { S.exOpen = S.exOpen || {}; S.exOpen[id + "|" + u] = true; }
  if (k === "autre" && nom) it.nom = nom;
  doc.liste.push(it); deplierLibre(); persist(); render();
  var el = document.getElementById("ex-" + u);
  if (el) { el.scrollIntoView({ block: "center" }); var f = el.querySelector("input"); if (f && k === "autre" && !nom) f.focus(); }
}
function libreRemove(id, u) {
  var doc = D.seances[id]; if (!doc) return;
  var rows = doc.sets && doc.sets[u] ? valuesOf(doc.sets[u]) : [];
  var noted = rows.some(function (r) { return r && (toNum(r.c) !== null || toNum(r.r) !== null || toNum(r.t) !== null); });
  function rm() {
    doc.liste = (doc.liste || []).filter(function (it) { return it.u !== u; });
    if (doc.sets) { delete doc.sets[u]; if (!keysOf(doc.sets).length) delete doc.sets; }
    persist(); render();
  }
  if (noted) dialog("Retirer cet exercice ?", '<p class="small">Les séries notées pour cet exercice seront effacées.</p>', [{ label: "Retirer", cls: "danger", run: rm }, { label: "Annuler", cls: "primary" }]);
  else rm();
}
function paceStr(kmh) { var m = 60 / kmh, mm = Math.floor(m), ss = Math.round((m - mm) * 60); if (ss === 60) { mm++; ss = 0; } return mm + ":" + pad(ss); }
function bodyCourse(date, def, w, s, id) {
  var plan = def.plan[w - 1] || def.plan[def.plan.length - 1], h = "";
  if (s.arret && s.arret.motif) h += '<div class="note warn"><b>Séance terminée plus tôt</b> (' + esc(motifLabel(MOTIFS_ARRET, s.arret.motif)) + ").</div>";
  h += '<div class="note info">' + esc(plan.texte) + "</div>";
  if (def.consignes) h += '<p class="small muted">' + esc(def.consignes) + "</p>";
  h += checkin(s, id) + '<div class="hr"></div>';
  if (plan.test) {
    var dist = toNum(s.distanceTest);
    h += '<label class="field"><span>Distance parcourue en 6 minutes (m)</span>' + inp("seances", id, "distanceTest", s.distanceTest, 'inputmode="numeric" placeholder="ex. 1450"') + "</label>";
    if (dist) h += '<div class="note ok">VMA estimée : <b class="num">' + fmt(dist / 100, 1) + " km/h</b>, soit " + paceStr(dist / 100) + " au kilomètre.</div>";
  } else {
    h += '<div class="row"><label class="field grow"><span>Durée totale (min)</span>' + inp("seances", id, "duree", s.duree, 'inputmode="numeric"') + '</label><label class="field grow"><span>Distance (km)</span>' + inp("seances", id, "distance", s.distance, 'inputmode="decimal"') + "</label></div>";
    h += '<div class="scale"><div class="scale-q"><span>Allures tenues ?</span></div>' + seg("seances", id, "allures", ["Oui", "À peu près", "Non"], s.allures) + "</div>";
  }
  return h + arretBlock(s, id) + bilan(s, id, true);
}
/* Séance de course du programme : nouvelle saisie (format prérempli si le programme le décrit),
   ancienne saisie pour les séances déjà notées avant la version 1.5 et pour le test */
function courseSession(date, def, w, s, id) {
  var tp = id.slice(id.lastIndexOf("_") + 1), vs = s.type ? s : { date: date, type: tp, programme: progIdFor(tp, date), semaine: w };
  var ci = cardioInfo(vs);
  if (!ci || ci.legacy) return bodyCourse(date, def, w, s, id);
  var h = adapteNote(s, id);
  if (ci.repos) return h;
  if (ci.spec) return h + (ci.spec.test6 ? bodyTest6(date, vs, id) : bodyChrono(date, vs, id, ci.spec.chrono || {}));
  h += alertPlanHtml(vs, id, ci);
  if (ci.texte && ci.texte.trim()) h += '<div class="note info">' + esc(ci.texte) + "</div>";
  if (def.consignes) h += '<p class="small muted">' + esc(def.consignes) + "</p>";
  h += checkin(s, id) + '<div class="hr"></div>';
  return h + cardioBody(date, vs, id, ci) + '<div data-live="' + esc(id) + '" data-kind="alerta">' + alertAHtml(vs, id, ci) + "</div>";
}
/* Type de séance d'un sport de combat et lendemain. Combats d'entraînement : peu de dégâts musculaires, pas de baisse
   de performance (sparring de MMA, J Strength Cond Res 2016;30(8):2156-2163) ; le lendemain n'est protégé que si la
   séance a été notée très dure. Compétition : marqueurs musculaires élevés à 24 h, revenus à la normale à 48 h chez
   des judokas ; fatigue cumulée sur plusieurs combats (Detanico et al., J Strength Cond Res 2015;29(4):1010-1016).
   Études sur le judo et le MMA, petits effectifs : à prendre comme un repère. */
var STYPES = ["Technique", "Combats", "Compétition"];
function sportHard(s) { return s.intensite === "Très dure" || (s.bilan && toNum(s.bilan.rpe) >= 8); }
function stypeEffect(s) { if (!s || !s.stype) return null; if (s.stype === "Technique") return "none"; if (s.stype === "Compétition") return "hard"; return sportHard(s) ? "hard" : "none"; }
function stypeNote(s) {
  var e = stypeEffect(s); if (!e) return null;
  if (s.stype === "Technique") return { cls: "info", t: "Séance technique : le planning reste celui d'une séance de sport habituelle." };
  if (s.stype === "Compétition") return { cls: "warn", t: "<b>Compétition : demain, ni bas du corps ni fractionné.</b> Le planning en tient compte ; reprise possible le surlendemain." };
  return e === "hard" ? { cls: "warn", t: "<b>Combats très durs : demain, ni bas du corps ni fractionné.</b> Le planning en tient compte." } : { cls: "info", t: "Combats sans difficulté particulière : le planning reste celui d'une séance de sport habituelle. Il protège le lendemain si tu notes la séance très dure (intensité « Très dure » ou difficulté de 8 et plus)." };
}
function bodySport(def, s, id) {
  var h = (def.info ? '<p class="small muted">' + esc(def.info) + "</p>" : "") + checkin(s, id) + '<div class="hr"></div><p class="small muted">Après la séance, note son intensité : elle sert à doser la séance du lendemain.</p>';
  if (isCombat(def.name)) {
    h += '<div class="scale"><div class="scale-q"><span>Type de séance</span></div>' + seg("seances", id, "stype", STYPES, s.stype) + '<p class="tiny muted">Technique : gestes et répétitions. Combats : randoris à pleine intensité. Compétition : jour de tournoi.</p></div>';
    var sn = stypeNote(s); if (sn) h += '<div class="note ' + sn.cls + '">' + sn.t + "</div>";
  }
  h += '<div class="scale"><div class="scale-q"><span>Intensité de la séance</span></div>' + seg("seances", id, "intensite", ["Légère", "Normale", "Très dure"], s.intensite) + "</div>";
  h += '<label class="field"><span>' + (def.custom ? "Minutes de travail intense" : "Minutes de combat ou de travail intense") + '</span>' + inp("seances", id, "combats", s.combats, 'inputmode="numeric" placeholder="ex. 25"') + "</label>";
  h += '<label class="field"><span>Durée totale de la séance (min)</span>' + inp("seances", id, "duree", s.duree, 'inputmode="numeric" placeholder="ex. ' + (toNum(def.duree) || 90) + '"') + "</label>";
  return h + bilan(s, id, true, { charge: true });
}
function bodyRepos(def, s, id) {
  return '<p class="small muted">' + esc(def.texte || "Journée de récupération.") + '</p><label class="field"><span>Footing fait (minutes)</span>' + inp("seances", id, "footing", s.footing, 'inputmode="numeric" placeholder="Laisse vide si repos complet"') + "</label>";
}
function bodyTests(def, s, id) {
  var t = s.tests || {}, h = '<p class="small muted">' + esc(def.consignes || "") + "</p>";
  (def.items || []).forEach(function (it) {
    var v = toNum(t[it.k]), res = "";
    if (v) res = it.type === "e1rm" ? "1RM estimé : " + fmt(e1rm(v, it.reps, it.rir)) + " kg" : v + " répétitions" + (it.avant ? " (avant le bloc : " + it.avant + ")" : "");
    h += '<label class="field"><span>' + esc(it.label) + "</span>" + inp("seances", id, "tests." + it.k, t[it.k], 'inputmode="decimal"') + (res ? '<span class="advice">' + esc(res) + "</span>" : "") + "</label>";
  });
  return h + '<div class="hr"></div>' + bodyMensu(s, id);
}
function bodyMensu(s, id) {
  var m = s.mensu || {};
  return '<p class="small muted">Le matin, à jeun. Photos de face, de profil et de dos, avec la même lumière à chaque fois.</p><div class="row end">' +
    MESURES.map(function (f) {
      return '<label class="field grow"><span>' + esc(f[1]) + " (cm)</span>" + inp("seances", id, "mensu." + f[0], m[f[0]], 'inputmode="decimal"') + "</label>";
    }).join("") + "</div>";
}

/* ================= Cardio : course, vélo, natation =================
   Séances notées dans D.seances : activité ajoutée (type « CARDIO<n> », champs sport et ctype)
   ou séance de course du programme (kind « course »). Les valeurs proposées en pointillé
   (placeholder) ne sont jamais enregistrées : seules les valeurs saisies comptent, partout. */
var SPORTS = [{ v: "course", l: "Course" }, { v: "velo", l: "Vélo" }, { v: "natation", l: "Natation" }];
var CTYPES = [
  { v: "recup", l: "Récupération active", d: "Très facile, pour relancer la circulation après une grosse séance." },
  { v: "ef", l: "Endurance fondamentale", d: "Allure facile et régulière : tu peux tenir une conversation." },
  { v: "fractionne", l: "Fractionné", d: "Efforts et récupérations en alternance, notés répétition par répétition." },
  { v: "libre", l: "Sortie libre", d: "Sortie variée, compétition ou test : durée, distance et ressenti." }];
var NAGES = ["Crawl", "Brasse", "Dos", "Mélange"];
function listLabel(list, v) { for (var i = 0; i < list.length; i++) if (list[i].v === v) return list[i].l; return ""; }
function isCardioType(t) { return /^CARDIO\d+$/.test(t || ""); }
function cardioOf(date) {
  return valuesOf(D.seances).filter(function (s) { return s.date === date && isCardioType(s.type); })
    .sort(function (a, b) { return Number(a.type.slice(6)) - Number(b.type.slice(6)); });
}
function sportsOn() { var v = D.vue && D.vue.sports; return SPORTS.filter(function (s) { return !v || v[s.v] !== false; }); }
function defOf(s) {
  if (s.plan) return { kind: "muscu" };
  var prog = D.programmes[s.programme];
  return (prog && prog.sessions && prog.sessions[s.type]) || sessionDef(s.type);
}
function coursePlanOf(s, def) { var w = s.semaine || 1; if (!def.plan) return null; return def.custom ? def.plan[w - 1] || null : def.plan[w - 1] || def.plan[def.plan.length - 1]; }
/* Ce que la séance est : discipline, type, format prévu par le programme ; legacy = ancienne saisie */
function cardioInfo(s) {
  if (!s) return null;
  if (isCardioType(s.type)) return { sport: s.sport || "course", ctype: s.ctype || "ef", fr: null, free: true };
  var def = defOf(s); if (!def || def.kind !== "course") return null;
  var pl = coursePlanOf(s, def);
  if (s.legacy || (pl && pl.test)) return { sport: "course", ctype: "fractionne", legacy: true, test: !!(pl && pl.test), fr: null };
  var fr = s.fplan || (s.ftexte ? null : pl && pl.fr) || null;
  var ct = s.fctype || (pl && pl.ctype) || def.ctype, fs = s.fspec || null;
  var spec = fs && (fs.test6 || fs.chrono) ? fs : pl && (pl.test6 || pl.chrono) ? { test6: !!pl.test6, chrono: pl.chrono || null, lab: pl.lab } : null;
  var ci = { sport: s.fsport || def.sport || "course", ctype: spec ? (spec.test6 ? "test6" : "chrono") : fr ? "fractionne" : ct || s.ctype || "", fixed: !!ct || !!spec, fr: fr, prog: true, texte: s.ftexte || (pl ? pl.texte : ""),
    spec: spec, planDuree: (fs && fs.duree) || (pl && pl.duree) || null, role: (fs && fs.role) || (pl && pl.role) || def.role || "", lab: (fs && fs.lab) || (pl && pl.lab) || "" };
  var a = s.adapte;
  if (a && !spec) {
    if (a.repos) ci.repos = true;
    if (a.ctype) { ci.ctype = a.ctype; ci.fr = null; ci.planDuree = a.duree || ci.planDuree; }
    else if (a.duree) ci.planDuree = a.duree;
    if (a.court) { ci.court = true; if (ci.planDuree && ci.ctype !== "fractionne") ci.planDuree = Math.round(ci.planDuree / 2); }
    if (a.capKm) ci.capKm = a.capKm;
  }
  return ci;
}
function cardioTitle(s) {
  var ci = cardioInfo(s); if (!ci) return sessionLabel(s);
  if (!ci.free) { var def = defOf(s); return def ? def.short || def.name : "Course"; }
  return listLabel(SPORTS, ci.sport) + " · " + listLabel(CTYPES, ci.ctype).toLowerCase();
}
/* ---------- FC et fourchettes ---------- */
function fcMaxInfo() {
  var p = D.profil || {}, m = toNum(p.fcmax); if (m) return { v: Math.round(m), est: false };
  var a = toNum(p.age); if (!a) return null;
  return { v: Math.round(p.sexe === "F" ? 206 - 0.88 * a : 208 - 0.7 * a), est: true, age: a };
}
function fcBands() {
  var mx = fcMaxInfo(); if (!mx) return null;
  var p = D.profil || {}, rep = toNum(p.fcrepos);
  if (p.methode === "karvonen" && rep && rep < mx.v - 20) {
    var r = mx.v - rep;
    return { mx: mx, karv: true, rep: rep, recupHi: Math.round(rep + 0.6 * r), efLo: Math.round(rep + 0.6 * r), efHi: Math.round(rep + 0.7 * r) };
  }
  return { mx: mx, karv: false, recupHi: Math.round(mx.v * 0.7), efLo: Math.round(mx.v * 0.7), efHi: Math.round(mx.v * 0.8) };
}
function bandsNote(b) {
  if (!b) return "";
  var src = b.mx.est ? "estimée d'après ton âge (FC max ≈ " + b.mx.v + " bpm, à une dizaine de battements près)" : "calculée sur ta FC max mesurée (" + b.mx.v + " bpm)";
  return "Fourchette " + src + (b.karv ? ", sur ta réserve cardiaque" : "") + ". En cas de doute, le test de la parole prime.";
}
/* ---------- Temps, allures ---------- */
function parseTm(v) {
  if (v === null || v === undefined || v === "") return null;
  var t = String(v).trim().replace(/[’']/g, ":").replace(",", ".");
  var m = t.match(/^(\d+):(\d{1,2}(?:\.\d+)?)$/); if (m) return Number(m[1]) * 60 + Number(m[2]);
  var n = toNum(t); return n !== null && n > 0 ? n : null;
}
function fmtTm(sec) { sec = Math.round(sec); return Math.floor(sec / 60) + ":" + pad(sec % 60); }
function fmtDur(min) { min = Math.round(min); return min >= 60 ? Math.floor(min / 60) + " h " + pad(min % 60) : min + " min"; }
function paceKm(secPerKm) { return fmtTm(secPerKm) + " /km"; }
/* ---------- Format du fractionné ---------- */
var FMT_KEYS = ["mode", "effort", "recup", "reps", "series", "entre", "echauf", "calme", "vise"];
function effFmt(s, ci) {
  var f = {}, u = s.fmt || {}, p = (ci && ci.fr) || {};
  FMT_KEYS.forEach(function (k) { f[k] = u[k] !== undefined && u[k] !== "" ? u[k] : p[k]; });
  if (f.mode !== "distance") f.mode = "temps";
  f.viseTxt = u.vise !== undefined && u.vise !== "" ? "" : p.viseTxt || "";
  var ef0 = toNum(f.effort);
  if ((u.vise === undefined || u.vise === "") && ef0 && p.pct) { var vm = vmaNow(s.date); if (vm) { f.vise = Math.round(vm / 3.6 * ef0 * p.pct / 100); f.viseTxt = "≈ " + f.vise + " m (" + fmt(vm * p.pct / 100, 1) + " km/h)"; } else f.viseTxt = p.pct + " % de ta VMA (fais le test de 6 minutes pour avoir la distance)"; }
  if ((u.vise === undefined || u.vise === "") && ef0 && p.pace) { f.vise = Math.round(ef0 / p.pace * 1000); f.viseTxt = fmt(f.vise / 1000, 2) + " km à " + fmtPace(p.pace) + " (" + kmh(p.pace) + ")"; }
  if (ci && ci.court && toNum(f.reps)) f.reps = Math.max(1, Math.ceil(toNum(f.reps) / 2));
  return f;
}
function primKey(sport, mode, s) { if (mode === "distance") return "tm"; if (sport === "velo") return s.velMes === "v" ? "v" : "p"; return "d"; }
function primVal(row, pk) { if (!row) return null; return pk === "tm" ? parseTm(row.tm) : toNum(row[pk]); }
function rowAny(row, pk) { return primVal(row, pk) !== null || toNum(row && row.fc) !== null; }
function fmtVal(v, pk) { return pk === "tm" ? fmtTm(v) : pk === "d" ? fmt(v, 0) + " m" : pk === "p" ? fmt(v, 0) + " W" : fmt(v, 1) + " km/h"; }
function fmtLine(f) {
  var ef = toNum(f.effort), rc = toNum(f.recup), n = toNum(f.reps), se = toNum(f.series) || 1;
  if (!ef || !n) return "";
  var e = f.mode === "distance" ? fmt(ef, 0) + " m" : ef >= 60 && ef % 60 === 0 ? ef / 60 + " min" : ef >= 60 ? fmtTm(ef) : ef + " s";
  var r = rc ? (rc >= 60 && rc % 60 === 0 ? rc / 60 + " min" : rc >= 60 ? fmtTm(rc) : rc + " s") : "";
  return (se > 1 ? se + " × " : "") + n + " × " + e + (r ? " / " + r : "") + (se > 1 && toNum(f.entre) ? " · " + fmt(toNum(f.entre)) + " min entre les séries" : "");
}
function fmtSig(sport, f) { return [sport, f.mode, toNum(f.effort), toNum(f.recup), toNum(f.reps), toNum(f.series) || 1].join("|"); }
function fmtMinutes(f) {
  var n = toNum(f.reps), se = toNum(f.series) || 1, rc = toNum(f.recup) || 0;
  var ef = f.mode === "distance" ? parseTm(f.vise) : toNum(f.effort);
  if (!ef || !n) return null;
  var sec = se * (n * ef + (n - 1) * rc) + (se - 1) * (toNum(f.entre) || 0) * 60 + ((toNum(f.echauf) || 0) + (toNum(f.calme) || 0)) * 60;
  return Math.round(sec / 60);
}
/* Répétitions saisies, dans l'ordre : série puis répétition */
function repList(s) {
  var out = [];
  keysOf(s.reps).map(Number).sort(function (a, b) { return a - b; }).forEach(function (i) {
    keysOf(s.reps[i]).map(Number).sort(function (a, b) { return a - b; }).forEach(function (j) { var r = s.reps[i][j]; if (r) out.push({ i: i, j: j, row: r }); });
  });
  return out;
}
function fracData(s, ci) {
  var f = effFmt(s, ci), pk = primKey(ci.sport, f.mode, s), vals = [], fcs = [], work = 0, ef = toNum(f.effort) || 0;
  repList(s).forEach(function (x) {
    if (!rowAny(x.row, pk)) return;
    var v = primVal(x.row, pk); if (v !== null) vals.push(v);
    var fc = toNum(x.row.fc); if (fc !== null) fcs.push(fc);
    work += f.mode === "distance" ? parseTm(x.row.tm) || 0 : ef;
  });
  return { f: f, pk: pk, vals: vals, fcs: fcs, workSec: work, sig: fmtSig(ci.sport, f) };
}
function avg(a) { return a.length ? a.reduce(function (x, y) { return x + y; }, 0) / a.length : null; }
function dropOf(vals) {
  if (vals.length < 2) return null;
  var k = vals.length >= 6 ? 3 : Math.floor(vals.length / 2), a = avg(vals.slice(0, k)), b = avg(vals.slice(-k));
  return { k: k, first: a, last: b, pct: (b - a) / a * 100 };
}
function prevSameFmt(s, sig) {
  var list = valuesOf(D.seances).filter(function (x) { return x.date < s.date && x.reps; }).sort(byDateDesc);
  for (var i = 0; i < list.length; i++) {
    var ci = cardioInfo(list[i]); if (!ci || ci.legacy || ci.ctype !== "fractionne") continue;
    var fd = fracData(list[i], ci); if (fd.sig === sig && fd.vals.length) return { s: list[i], fd: fd };
  }
  return null;
}
function repPace(sport, mode, pk, f, v) {
  var ef = toNum(f.effort); if (v === null || !ef) return "";
  if (mode === "temps") { if (pk !== "d" || !v) return ""; return sport === "natation" ? fmtTm(ef / (v / 100)) + " /100 m" : paceKm(ef / (v / 1000)); }
  if (sport === "velo") return fmt(ef / 1000 / (v / 3600), 1) + " km/h";
  return sport === "natation" ? fmtTm(v / (ef / 100)) + " /100 m" : paceKm(v / (ef / 1000));
}
/* ---------- Saisie ---------- */
function cardioNom(sport, ctype) { return sport === "course" && ctype === "recup" ? "Footing récupération" : sport === "course" && ctype === "ef" ? "Footing zone 2" : listLabel(SPORTS, sport); }
function cardioSheet(date, s) {
  var id = seanceId(date, s.type), st = s.arret && s.arret.motif ? '<span class="state warn">Terminée plus tôt</span>' : hasData(s) ? '<span class="state done">Notée</span>' : '<span class="state alt">À noter</span>';
  var ci = cardioInfo(s);
  var h = '<section class="sheet" id="c-' + esc(s.type) + '"><div class="sheet-head"><div class="titled"><h2>' + esc(cardioNom(ci.sport, ci.ctype)) + '</h2><span class="small muted">' + esc(listLabel(CTYPES, ci.ctype)) + "</span></div>" + st + "</div>";
  h += '<div><button type="button" class="linkbtn" data-act="cardioedit" data-id="' + esc(id) + '">Modifier la discipline ou le type</button></div>';
  return h + cardioBody(date, s, id, ci) + '<div data-live="' + esc(id) + '" data-kind="alerta">' + alertAHtml(s, id, ci) + "</div></section>";
}
function kvRows(rows) { return '<dl class="kv">' + rows.map(function (r) { return "<dt>" + esc(r[0]) + "</dt><dd>" + esc(r[1]) + "</dd>"; }).join("") + "</dl>"; }
function consigneHtml(s, ci, f) {
  var b = fcBands(), t = ci.ctype, rows = [], foot = "";
  if (ci.planDuree && (t === "recup" || t === "ef")) rows.push(["Durée", fmtDur(ci.planDuree)]);
  if (ci.capKm) rows.push(["Distance", fmt(ci.capKm, 1) + " km au plus"]);
  if (t === "recup") { if (b) rows.push(["FC", "moins de " + b.recupHi + " bpm"]); rows.push(["Ressenti", "1 à 2 sur 10"], ["Repère", "très facile, respiration calme"]); }
  else if (t === "ef") { if (b) rows.push(["FC", b.efLo + " à " + b.efHi + " bpm, sans dépasser " + b.efHi]); rows.push(["Ressenti", "3 à 4 sur 10"], ["Repère", "tu peux parler en phrases complètes"]); }
  else if (t === "fractionne") {
    rows.push(["Ressenti", "7 à 9 sur 10"], ["Repère", "difficile mais régulier, tenable jusqu'à la dernière répétition"]);
    var pk = primKey(ci.sport, f.mode, s), what = pk === "tm" ? "Temps" : pk === "d" ? "Distance" : pk === "p" ? "Puissance" : "Vitesse";
    if (f.viseTxt) rows.push([what + " visé" + (pk === "d" || pk === "p" || pk === "v" ? "e" : ""), f.viseTxt + " par répétition"]);
    else if (f.vise !== undefined && f.vise !== "" && (pk === "tm" ? parseTm(f.vise) : toNum(f.vise)) !== null) rows.push([what + " visé" + (pk === "tm" ? "" : "e"), fmtVal(pk === "tm" ? parseTm(f.vise) : toNum(f.vise), pk) + " par répétition"]);
    else { var pv = prevSameFmt(s, fmtSig(ci.sport, f)); if (pv) foot = "Ta dernière séance du même format (" + fmtShort(pv.s.date) + ") : " + fmtVal(avg(pv.fd.vals), pk) + " en moyenne par répétition. ";
    }
    var short = f.mode === "temps" ? toNum(f.effort) && toNum(f.effort) <= 60 : parseTm(f.vise) && parseTm(f.vise) <= 60;
    if (short) foot += "La FC met une à deux minutes à suivre l'effort : sur des répétitions courtes, compare surtout les " + (pk === "tm" ? "temps" : pk === "d" ? "distances" : "valeurs") + ".";
  } else return '<p class="small muted">Sortie libre : pas de consigne de FC. Note la durée, la distance et ton ressenti.</p>';
  var h = '<div class="target"><h3>Ta consigne</h3>' + kvRows(rows);
  if (t !== "fractionne") h += '<p class="tiny muted">' + (b ? esc(bandsNote(b)) : 'Indique ton âge ou ta FC max dans Réglages pour avoir une fourchette de FC. En attendant, fie-toi au ressenti et au test de la parole.') + "</p>";
  if (foot) h += '<p class="tiny muted">' + esc(foot) + "</p>";
  if (!b && t !== "fractionne") h += '<div><button type="button" class="btn small" data-act="view" data-v="reglages" data-r="profil">Compléter mon profil</button></div>';
  return h + "</div>";
}
function sportNote(sport) {
  if (sport === "velo") return "À vélo, la FC est souvent un peu plus basse qu'en course pour un même effort : garde aussi un œil sur le ressenti.";
  if (sport === "natation") return "Dans l'eau, la FC mesurée au poignet est souvent moins fiable : elle reste facultative et le ressenti sert de repère principal.";
  return "FC facultative : laisse vide si tu n'as ni montre ni ceinture.";
}
function cardioBody(date, s, id, ci) {
  var h = "", f = effFmt(s, ci);
  if (s.arret && s.arret.motif) h += '<div class="note warn"><b>Séance terminée plus tôt</b> (' + esc(motifLabel(MOTIFS_ARRET, s.arret.motif)) + ").</div>";
  if (ci.prog && !ci.fr && !ci.fixed) {
    h += '<div class="scale"><div class="scale-q"><span>Type de séance</span></div>' + seg("seances", id, "ctype", CTYPES.map(function (c) { return { v: c.v, l: c.l }; }), s.ctype) + "</div>";
    if (!s.ctype) return h + '<p class="small muted">Choisis le type de séance pour afficher la saisie.</p>';
  }
  h += consigneHtml(s, ci, f);
  if (ci.ctype === "fractionne") h += fracInputs(s, id, ci, f);
  else h += globalInputs(s, id, ci);
  h += '<div class="hr"></div>' + arretBlock(s, id) + bilan(s, id, true, { charge: true });
  return h;
}
function globalInputs(s, id, ci) {
  var sp = ci.sport, h = '<div class="hr"></div><div class="section"><h3>Ta séance</h3>';
  if (sp === "natation") {
    h += '<div class="grid2"><label class="field"><span>Distance (m)</span>' + inp("seances", id, "distance", s.distance, 'inputmode="numeric"') + '</label><label class="field"><span>Durée (min)</span>' + inp("seances", id, "duree", s.duree, 'inputmode="numeric"') + "</label></div>";
    h += '<div class="scale"><div class="scale-q"><span>Nage principale</span></div>' + seg("seances", id, "nage", NAGES, s.nage) + "</div>";
  } else {
    h += '<div class="grid3"><label class="field"><span>Durée (min)</span>' + inp("seances", id, "duree", s.duree, 'inputmode="numeric"') + '</label><label class="field"><span>Distance (km)</span>' + inp("seances", id, "distance", s.distance, 'inputmode="decimal"') + '</label><label class="field"><span>Dénivelé (m)</span>' + inp("seances", id, "deniv", s.deniv, 'inputmode="numeric" placeholder="facult."') + "</label></div>";
  }
  h += '<div class="' + (sp === "velo" ? "grid3" : "grid2") + '">' + (sp === "velo" ? '<label class="field"><span>Puissance (W)</span>' + inp("seances", id, "puiss", s.puiss, 'inputmode="numeric" placeholder="facult."') + "</label>" : "") +
    '<label class="field"><span>FC moy.' + (sp === "velo" ? "" : " (bpm)") + "</span>" + inp("seances", id, "fcMoy", s.fcMoy, 'inputmode="numeric"') + '</label><label class="field"><span>FC max' + (sp === "velo" ? "" : " (bpm)") + "</span>" + inp("seances", id, "fcMax", s.fcMax, 'inputmode="numeric"') + "</label></div>";
  h += '<p class="tiny muted">' + esc(sportNote(sp)) + "</p>";
  h += '<div data-live="' + esc(id) + '" data-kind="stats">' + liveStats(s, ci) + "</div>";
  return h + "</div>";
}
function liveStats(s, ci) {
  var sp = ci.sport, dur = toNum(s.duree), dist = toNum(s.distance), h = "";
  if (dur && dist) {
    if (sp === "natation") h += '<div class="stats"><div class="stat"><b>' + fmtTm(dur * 60 / (dist / 100)) + ' /100 m</b><span>allure moyenne</span></div></div>';
    else { var kmh = dist / (dur / 60); h += '<div class="stats">' + (sp === "course" ? '<div class="stat"><b>' + paceKm(3600 / kmh) + '</b><span>allure moyenne</span></div>' : "") + '<div class="stat"><b>' + fmt(kmh, 1) + ' km/h</b><span>vitesse' + (sp === "course" ? "" : " moyenne") + "</span></div></div>"; }
  }
  var fc = toNum(s.fcMoy), b = fcBands();
  if (fc && b && (ci.ctype === "ef" || ci.ctype === "recup")) {
    var hi = ci.ctype === "ef" ? b.efHi : b.recupHi;
    h += fc > hi ? '<div class="note warn"><b>FC moyenne au-dessus de ta fourchette</b> (' + fmt(fc, 0) + " bpm pour " + hi + " au plus) : séance plus intense que prévu.</div>"
      : '<div class="note ok"><b>FC moyenne dans ta fourchette</b> (' + fmt(fc, 0) + " bpm).</div>";
  }
  return h;
}
function fracInputs(s, id, ci, f) {
  var sp = ci.sport, u = s.fmt || {}, p = ci.fr || {}, h = '<div class="section"><h3>Format</h3><div class="format">';
  function ph(k) { return p[k] !== undefined && p[k] !== "" ? ' placeholder="' + esc(String(p[k]).replace(".", ",")) + '"' : ""; }
  function fi(k, label, mode) { return '<label class="field"><span>' + esc(label) + "</span>" + inp("seances", id, "fmt." + k, u[k], 'inputmode="' + (mode || "numeric") + '"' + ph(k)) + "</label>"; }
  h += '<div class="scale"><div class="scale-q"><span>Effort mesuré</span></div><div class="seg" role="group">' + [{ v: "temps", l: "En temps" }, { v: "distance", l: "En distance" }].map(function (o) {
    return '<button type="button" data-act="fmtmode" data-id="' + esc(id) + '" data-v="' + o.v + '" aria-pressed="' + (f.mode === o.v) + '">' + o.l + "</button>"; }).join("") + "</div></div>";
  h += '<div class="grid2">' + fi("effort", f.mode === "distance" ? "Effort (m)" : "Effort (s)") + fi("recup", "Récupération (s)") + "</div>";
  h += '<div class="grid3">' + fi("reps", "Répétitions") + fi("series", "Séries") + fi("entre", "Entre séries (min)", "decimal") + "</div>";
  h += '<div class="grid2">' + fi("echauf", "Échauffement (min)") + fi("calme", "Retour au calme (min)") + "</div>";
  var pk = primKey(sp, f.mode, s);
  var vl = pk === "tm" ? "Temps visé (min:s)" : pk === "d" ? "Distance visée (m)" : pk === "p" ? "Puissance visée (W)" : "Vitesse visée (km/h)";
  h += '<label class="field"><span>' + esc(vl) + ", facultatif</span>" + inp("seances", id, "fmt.vise", u.vise, 'inputmode="' + (pk === "tm" ? "text" : "decimal") + '"' + (p.vise !== undefined ? ' placeholder="' + esc(String(p.vise).replace(".", ",")) + '"' : "")) + "</label>";
  var line = fmtLine(f);
  if (line) h += '<p class="line">' + esc(line) + "</p>";
  if (ci.fr) h += '<p class="tiny muted">Rempli d\'après ton programme (en pointillé). Ne saisis que ce que tu as fait autrement.</p>';
  h += "</div></div>";
  if (sp === "velo" && f.mode === "temps") h += '<div class="scale"><div class="scale-q"><span>Mesure à chaque répétition</span></div>' + seg("seances", id, "velMes", [{ v: "p", l: "Puissance" }, { v: "v", l: "Vitesse" }], s.velMes || "p") + "</div>";
  h += '<div class="section"><h3>Répétitions</h3>';
  var nRep = toNum(f.reps), nSer = Math.max(toNum(f.series) || 1, keysOf(s.reps).length ? Math.max.apply(null, keysOf(s.reps).map(Number)) + 1 : 0, toNum(s.nSer) || 0);
  if (!nRep && !keysOf(s.reps).length) return h + '<p class="small muted">Indique le nombre de répétitions et l\'effort pour afficher les lignes.</p></div>' + fracTotals(s, id, f);
  h += '<p class="small muted">Les chiffres en pointillé ne sont qu\'une proposition : une répétition ne compte que si tu la saisis.' + (pk === "tm" ? " Temps en minutes et secondes, par exemple 1:52." : "") + " FC facultative.</p>";
  var head = pk === "tm" ? "Temps" : pk === "d" ? "Distance (m)" : pk === "p" ? "Puissance (W)" : "Vitesse (km/h)";
  var prevV = null, prevFc = null, viseV = pk === "tm" ? parseTm(f.vise) : toNum(f.vise);
  for (var i = 0; i < nSer; i++) {
    var srows = (s.reps && s.reps[i]) || {}, n = Math.max(nRep || 0, keysOf(srows).length ? Math.max.apply(null, keysOf(srows).map(Number)) + 1 : 0, toNum((s.nRep || {})[i]) || 0) || 1;
    var sv = []; keysOf(srows).forEach(function (j) { var v = primVal(srows[j], pk); if (v !== null) sv.push(v); });
    h += '<div class="serie"><div class="serie-title"><h3>Série ' + (i + 1) + '</h3><span class="small muted">' + (sv.length ? "moyenne " + esc(fmtVal(avg(sv), pk)) : n + " répétition" + (n > 1 ? "s" : "")) + "</span></div>";
    h += '<div class="rep-head"><span></span><span>' + esc(head) + "</span><span>FC fin (bpm)</span><span>" + (pk === "p" || pk === "v" ? "" : "Allure") + "</span></div>";
    for (var j = 0; j < n; j++) {
      var row = srows[j] || {}, v = primVal(row, pk), phv = prevV !== null ? prevV : viseV, b = "reps." + i + "." + j + ".";
      h += '<div class="rep"><span class="i">' + (j + 1) + "</span>" +
        inp("seances", id, b + pk, row[pk], 'inputmode="' + (pk === "tm" ? "text" : pk === "v" ? "decimal" : "numeric") + '" aria-label="Série ' + (i + 1) + ", répétition " + (j + 1) + ", " + esc(head.toLowerCase()) + '" placeholder="' + esc(phv !== null ? (pk === "tm" ? fmtTm(phv) : String(phv).replace(".", ",")) : "") + '"') +
        inp("seances", id, b + "fc", row.fc, 'inputmode="numeric" aria-label="Série ' + (i + 1) + ", répétition " + (j + 1) + ', FC en fin de répétition" placeholder="' + (prevFc !== null ? prevFc : "facult.") + '"') +
        '<span class="pace" data-live="' + esc(id) + '" data-kind="pace" data-r="' + i + "." + j + '">' + esc(repPace(sp, f.mode, pk, f, v)) + "</span></div>";
      if (v !== null) prevV = v;
      if (toNum(row.fc) !== null) prevFc = toNum(row.fc);
    }
    h += '<div><button type="button" class="btn small quiet" data-act="addrep" data-id="' + esc(id) + '" data-i="' + i + '" data-n="' + (n + 1) + '">Ajouter une répétition</button></div></div>';
  }
  h += '<div><button type="button" class="btn small quiet" data-act="addser" data-id="' + esc(id) + '" data-n="' + (nSer + 1) + '">Ajouter une série</button></div></div>';
  h += '<div class="hr"></div><div class="section"><h3>Début et fin de séance</h3><div data-live="' + esc(id) + '" data-kind="sum">' + liveSum(s, ci) + "</div></div>";
  return h + fracTotals(s, id, f);
}
function fracTotals(s, id, f) {
  var est = fmtMinutes(f);
  return '<div class="grid2"><label class="field"><span>Durée totale (min)</span>' + inp("seances", id, "duree", s.duree, 'inputmode="numeric"' + (est ? ' placeholder="' + est + '"' : "")) + '</label><label class="field"><span>Distance totale (km)</span>' + inp("seances", id, "distTot", s.distTot, 'inputmode="decimal" placeholder="facult."') + "</label></div>" +
    '<p class="tiny muted">' + (est ? "Durée estimée d'après le format, en pointillé : saisis la durée réelle pour qu'elle compte dans la charge. " : "") + "Distance totale : échauffement et récupérations compris.</p>";
}
function liveSum(s, ci) {
  var fd = fracData(s, ci), vals = fd.vals, pk = fd.pk, dr = dropOf(vals);
  if (vals.length < 2) return '<p class="small muted">Le résumé apparaît dès 2 répétitions saisies.</p>';
  var up = pk === "tm" ? "plus lent" : "hausse", down = pk === "tm" ? "plus rapide" : "baisse";
  var word = dr.pct > 0 ? up : dr.pct < 0 ? down : "écart";
  var kl = dr.k === 1 ? "1re" : dr.k + " premières", kr = dr.k === 1 ? "dernière" : dr.k + " dernières";
  var h = '<div class="compare"><div><b>' + esc(fmtVal(dr.first, pk)) + "</b><span>" + kl + '</span></div><div><b>' + esc(fmtVal(dr.last, pk)) + "</b><span>" + kr + '</span></div><div><b>' + esc(signed(dr.pct, 0)) + " %</b><span>" + word + "</span></div></div>";
  h += repChart(s, ci, fd);
  var tot = pk === "d" ? ", " + fmt(vals.reduce(function (a, b) { return a + b; }, 0), 0) + " m en tout" : "";
  h += '<p class="small">Moyenne : <b>' + esc(fmtVal(avg(vals), pk)) + "</b> par répétition sur " + vals.length + " répétition" + (vals.length > 1 ? "s" : "") + tot + ".";
  var pv = prevSameFmt(s, fd.sig);
  if (pv) { var pd = dropOf(pv.fd.vals); h += " Dernière séance du même format (" + esc(fmtShort(pv.s.date)) + ") : " + esc(fmtVal(avg(pv.fd.vals), pk)) + (pd ? ", " + (pd.pct > 0 ? up : down) + " de " + fmt(Math.abs(pd.pct), 0) + " %" : "") + "."; }
  h += "</p>";
  if (fd.fcs.length >= 2) h += '<p class="small muted">FC de fin de répétition : de ' + fmt(fd.fcs[0], 0) + " à " + fmt(fd.fcs[fd.fcs.length - 1], 0) + " bpm au fil de la séance.</p>";
  return h;
}
function repChart(s, ci, fd) {
  var pk = fd.pk, items = [];
  repList(s).forEach(function (x) { var v = primVal(x.row, pk); if (v !== null) items.push({ i: x.i, v: v }); });
  if (items.length < 2) return "";
  var W = chartW(), H = 145, L = pk === "tm" ? 44 : 38, R = 0, T = 10, B = 26, gap = 14, nSer = 0, last = -1;
  items.forEach(function (it) { if (it.i !== last) { nSer++; last = it.i; } });
  var lo = Math.min.apply(null, items.map(function (x) { return x.v; })), hi = Math.max.apply(null, items.map(function (x) { return x.v; }));
  var padv = Math.max((hi - lo) * 0.25, hi * 0.03, 1), y0 = Math.max(0, lo - padv), y1 = hi + padv * 0.4;
  var bw = (W - L - R - gap * (nSer - 1)) / items.length;
  function Y(v) { return T + (1 - (v - y0) / (y1 - y0)) * (H - T - B); }
  var g = "", step = niceStep((y1 - y0) / 4);
  for (var v = Math.ceil(y0 / step) * step; v <= y1; v += step) g += '<line class="grid" x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(v).toFixed(1) + '" y2="' + Y(v).toFixed(1) + '"/><text class="lbl" x="' + (L - 6) + '" y="' + (Y(v) + 4).toFixed(1) + '" text-anchor="end">' + esc(pk === "tm" ? fmtTm(v) : fmt(v, 0)) + "</text>";
  var x = L, cur = items[0].i, start = L, labels = [];
  items.forEach(function (it, k) {
    if (it.i !== cur) { labels.push({ x: (start + x) / 2, i: cur }); x += gap; start = x; cur = it.i; }
    g += '<rect class="bar-rep" x="' + (x + 1.5).toFixed(1) + '" y="' + Y(it.v).toFixed(1) + '" width="' + Math.max(1, bw - 3).toFixed(1) + '" height="' + (H - B - Y(it.v)).toFixed(1) + '" rx="2"><title>' + esc("Série " + (it.i + 1) + " : " + fmtVal(it.v, pk)) + "</title></rect>";
    x += bw;
  });
  labels.push({ x: (start + x) / 2, i: cur });
  if (labels.length > 1) labels.forEach(function (l) { g += '<text class="lbl" x="' + l.x.toFixed(1) + '" y="' + (H - 8) + '" text-anchor="middle">' + ((W - L - R) / labels.length < 46 ? "" : "Série ") + (l.i + 1) + "</text>"; });
  return '<svg class="chart" viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="' + esc("Valeur de chaque répétition, de " + fmtVal(items[0].v, pk) + " à " + fmtVal(items[items.length - 1].v, pk)) + '">' + g + "</svg>";
}
function chargeLine(s) {
  var d = toNum(s.duree), r = toNum((s.bilan || {}).rpe);
  return d && r ? '<p class="calc-out">Charge de la séance : <b>' + fmt(d, 0) + " min × " + fmt(r, 0) + " = " + fmt(d * r, 0) + "</b></p>" : '<p class="small muted">Note la durée et la difficulté pour calculer la charge de la séance.</p>';
}
function liveUpdate(id) {
  var s = D.seances[id]; if (!s) return;
  var ci = cardioInfo(s);
  Array.prototype.forEach.call(app.querySelectorAll("[data-live]"), function (el) {
    if (el.dataset.live !== id) return;
    var k = el.dataset.kind;
    if (k === "charge") el.innerHTML = chargeLine(s);
    else if (k === "alerta") el.innerHTML = alertAHtml(s, id, ci);
    else if (ci && k === "stats") el.innerHTML = liveStats(s, ci);
    else if (ci && k === "sum") el.innerHTML = liveSum(s, ci);
    else if (ci && k === "pace") {
      var f = effFmt(s, ci), pk = primKey(ci.sport, f.mode, s), ij = el.dataset.r.split("."), row = s.reps && s.reps[ij[0]] ? s.reps[ij[0]][ij[1]] : null;
      el.textContent = repPace(ci.sport, f.mode, pk, f, primVal(row, pk));
    }
  });
}
/* Ajout ou modification d'une activité : discipline puis type */
/* onPick : choisir sans rien enregistrer (remplacement d'une séance) */
function cardioDialog(date, id, onPick) {
  var cur = id ? D.seances[id] : null, st = { sport: cur ? cur.sport : (sportsOn()[0] || SPORTS[0]).v };
  function draw() {
    var b = fcBands(), sports = sportsOn().slice();
    if (cur && !sports.some(function (x) { return x.v === cur.sport; })) sports.push(SPORTS.filter(function (x) { return x.v === cur.sport; })[0]);
    var h = '<h2 id="dlg-t">' + (cur ? "Modifier l'activité" : "Nouvelle activité") + '</h2><p class="small muted">Choisis la discipline, puis le type de séance.</p>';
    h += '<div class="scale"><div class="scale-q"><span>Discipline</span></div><div class="seg" role="group">' + sports.map(function (o) { return '<button type="button" data-sh="sport" data-v="' + o.v + '" aria-pressed="' + (st.sport === o.v) + '">' + esc(o.l) + "</button>"; }).join("") + "</div></div>";
    h += '<div class="scale"><div class="scale-q"><span>Type de séance</span></div><div class="types">';
    CTYPES.forEach(function (c) {
      var hint = c.v === "recup" ? (b ? "FC conseillée : moins de " + b.recupHi + " bpm · " : "") + "ressenti 1 à 2" : c.v === "ef" ? (b ? "FC conseillée : " + b.efLo + " à " + b.efHi + " bpm · " : "") + "ressenti 3 à 4" : c.v === "fractionne" ? "ressenti 7 à 9" : "pas de consigne de FC";
      h += '<button type="button" class="type" data-sh="type" data-v="' + c.v + '"' + (cur && cur.ctype === c.v && cur.sport === st.sport ? ' aria-pressed="true"' : "") + "><b>" + esc(c.l) + "</b><span>" + esc(c.d) + '</span><span class="hint">' + esc(hint) + "</span></button>";
    });
    h += "</div></div>";
    if (!b) h += '<p class="small muted">Indique ton âge ou ta FC max dans Réglages pour avoir des fourchettes de FC.</p>';
    h += '<div class="row"><button type="button" class="btn quiet" data-sh="cancel">Annuler</button>' + (cur ? '<button type="button" class="btn small quiet danger" data-sh="del">Supprimer cette activité</button>' : "") + "</div>";
    return h;
  }
  function del() { delete D.seances[id]; persist(); render(); toast("Activité supprimée."); }
  openSheet(draw(), function (b, close, back) {
    var a = b.dataset.sh;
    if (a === "sport") { st.sport = b.dataset.v; back.querySelector(".dialog").innerHTML = draw(); var again = back.querySelector('[data-sh="sport"][data-v="' + st.sport + '"]'); if (again) again.focus(); }
    else if (a === "cancel") close();
    else if (a === "type") {
      close();
      if (onPick) { onPick(st.sport, b.dataset.v); return; }
      var s = cur || newCardio(date, st.sport, b.dataset.v);
      s.sport = st.sport; s.ctype = b.dataset.v; persist(); render();
      var el = document.getElementById("c-" + s.type); if (el) el.scrollIntoView({ block: "start" });
    } else if (a === "del") {
      close();
      if (hasData(cur)) dialog("Supprimer cette activité ?", '<p class="small">Les données notées pour cette activité seront effacées.</p>', [{ label: "Supprimer", cls: "danger", run: del }, { label: "Annuler", cls: "primary" }]);
      else del();
    }
  }, true);
}
/* ---------- Charge, zones, repère OMS ---------- */
function sessLoad(s) { var d = toNum(s.duree), r = toNum((s.bilan || {}).rpe); return d && r ? d * r : null; }
function loadCat(s) {
  var ci = cardioInfo(s); if (ci) return ci.sport;
  if (s.type === LIBRE) return "muscu";
  var def = defOf(s); if (!def) return null;
  return def.kind === "muscu" ? "muscu" : def.kind === "sport" ? "sport" : null;
}
function catLabel(c) {
  if (c === "muscu") return "Musculation";
  if (c === "sport") { var n = null; valuesOf(D.programmes).forEach(function (p) { keysOf(p.sessions).forEach(function (k) { if (p.sessions[k].kind === "sport" && !n) n = p.sessions[k].name; }); }); return n || "Sport"; }
  return listLabel(SPORTS, c);
}
var CAT_LOAD_ORDER = ["muscu", "sport", "course", "velo", "natation"];
function inRange(from, to) { return valuesOf(D.seances).filter(function (s) { return s.date >= from && s.date <= to && hasData(s); }); }
function weekCharge(from, to) {
  var by = {}, tot = 0, miss = 0;
  inRange(from, to).forEach(function (s) {
    var c = loadCat(s); if (!c) return;
    if (s.smod && s.smod.statut) { var Lm = smodLoad(s); if (!Lm) return; c = "sport"; var em = by[c] || (by[c] = { load: 0, n: 0, nTot: 0, min: 0 }); em.nTot++; em.load += Lm; em.n++; tot += Lm; return; }
    var e = by[c] || (by[c] = { load: 0, n: 0, nTot: 0, min: 0 }), L = sessLoad(s);
    e.nTot++;
    var z = cardioZones(s); if (z) e.min += z.dur;
    if (L) { e.load += L; e.n++; tot += L; } else miss++;
  });
  return { by: by, total: tot, miss: miss };
}
function cardioZones(s) {
  var ci = cardioInfo(s); if (!ci || ci.test) return null;
  var dur = toNum(s.duree) || 0, z = { sport: ci.sport, dur: dur, basse: 0, seuil: 0, haute: 0, nr: 0 };
  if (ci.legacy) { z.nr = dur; return z; }
  if (ci.ctype === "recup" || ci.ctype === "ef") z.basse = dur;
  else if (ci.ctype === "fractionne") { var hh = fracData(s, ci).workSec / 60; z.haute = hh; z.basse = Math.max(0, dur - hh); z.dur = Math.max(dur, hh); }
  else {
    var fc = toNum(s.fcMoy), mx = fcMaxInfo(), r = toNum((s.bilan || {}).rpe), lvl = null;
    if (fc && mx) lvl = fc < mx.v * 0.82 ? "basse" : fc <= mx.v * 0.87 ? "seuil" : "haute";
    else if (r) lvl = r <= 4 ? "basse" : r <= 6 ? "seuil" : "haute";
    if (lvl) z[lvl] = dur; else z.nr = dur;
  }
  return z;
}
function weekZones(from, to) {
  var z = { basse: 0, seuil: 0, haute: 0, nr: 0, dur: 0 };
  inRange(from, to).forEach(function (s) { var x = cardioZones(s); if (x) ["basse", "seuil", "haute", "nr", "dur"].forEach(function (k) { z[k] += x[k]; }); });
  return z;
}
function weekOms(from, to) {
  var mod = 0, vig = 0, renfo = {};
  inRange(from, to).forEach(function (s) {
    var ci = cardioInfo(s), r = toNum((s.bilan || {}).rpe), d = toNum(s.duree), c = loadCat(s);
    if (ci) { if (!d) { var z = cardioZones(s); if (z && z.haute) vig += z.haute; return; } if (ci.legacy ? r >= 7 : ci.ctype === "fractionne" || (ci.ctype === "libre" && r >= 7)) vig += d; else mod += d; }
    else if (c === "sport") { if (d) { if (r >= 7) vig += d; else mod += d; } }
    else if (c === "muscu") renfo[s.date] = true;
    if (s.footing && toNum(s.footing)) mod += toNum(s.footing);
  });
  return { mod: mod, vig: vig, eq: mod + 2 * vig, renfo: keysOf(renfo).length };
}
function chargeBar(label, val, mx, sub) {
  return '<div class="vrow grp" role="img" aria-label="' + esc(label + " : charge " + fmt(val, 0)) + '"><span class="m">' + esc(label) + '</span><span class="track">' + (val ? '<span class="done" data-w="' + (val / mx * 100).toFixed(1) + '"></span>' : "") + '</span><span class="v"><b>' + fmt(val, 0) + "</b></span></div>" + (sub ? '<p class="vsub">' + esc(sub) + "</p>" : "");
}
function weekCardioSheets(mon) {
  var sun = addDays(mon, 6), wc = weekCharge(mon, sun), prev = weekCharge(addDays(mon, -7), addDays(mon, -1)), h = "";
  var cats = CAT_LOAD_ORDER.filter(function (c) { return wc.by[c]; });
  h += '<section class="sheet"><div class="titled"><h2>Charge de la semaine</h2><p class="small muted">Durée × difficulté, additionnée sur toutes les activités.</p></div>';
  if (!cats.length) h += '<p class="small muted">Rien de noté cette semaine. La charge se calcule avec la durée et la difficulté de chaque séance.</p>';
  else {
    h += '<div class="kpis two"><div class="kpi"><b>' + fmt(wc.total, 0) + '</b><span>cette semaine</span></div><div class="kpi"><b>' + (prev.total ? fmt(prev.total, 0) : "–") + "</b><span>semaine précédente</span></div></div>";
    var mx = Math.max.apply(null, cats.map(function (c) { return wc.by[c].load; }).concat([1])) * 1.1, vh = '<div class="vol">';
    cats.forEach(function (c) {
      var e = wc.by[c], sub = (e.n === e.nTot ? e.n + " séance" + (e.n > 1 ? "s" : "") : e.n + " séance" + (e.n > 1 ? "s" : "") + " comptée" + (e.n > 1 ? "s" : "") + " sur " + e.nTot) + (e.min ? " · " + fmtDur(e.min) : "");
      vh += chargeBar(catLabel(c), e.load, mx, sub);
    });
    h += vh + "</div>";
    if (wc.miss) h += '<p class="small muted">' + wc.miss + " séance" + (wc.miss > 1 ? "s" : "") + " sans durée ou sans difficulté : non comptée" + (wc.miss > 1 ? "s" : "") + ". Tu peux les compléter dans la séance.</p>";
  }
  h += '<details class="calc"><summary class="small">Comment c\'est calculé</summary><ul class="small"><li>Charge d\'une séance : sa durée en minutes × sa difficulté de 1 à 10 (méthode de la séance-RPE, Foster, 2001). Elle permet d\'additionner musculation, sport et cardio sur une même échelle.</li><li>Seules les valeurs que tu as saisies comptent : une durée proposée en pointillé n\'est pas comptée.</li><li>Pour suivre l\'évolution, compare d\'une semaine à l\'autre plutôt que de viser un chiffre précis.</li></ul></details></section>';
  var z = weekZones(mon, sun);
  if (z.dur) {
    var tot = z.basse + z.seuil + z.haute, m2 = Math.max(z.basse, z.seuil, z.haute, 1) * 1.1;
    var zb = function (l, v, sub) { return '<div class="vrow grp" role="img" aria-label="' + esc(l + " : " + fmt(v, 0) + " minutes") + '"><span class="m">' + l + '</span><span class="track">' + (v ? '<span class="done" data-w="' + (v / m2 * 100).toFixed(1) + '"></span>' : "") + '</span><span class="v"><b>' + fmt(v, 0) + "</b> min</span></div>" + (sub ? '<p class="vsub">' + esc(sub) + "</p>" : ""); };
    var pc = function (v) { return tot ? " · " + fmt(v / tot * 100, 0) + " %" : ""; };
    h += '<section class="sheet"><div class="titled"><h2>Intensité en endurance</h2><p class="small muted">Temps des séances de course, vélo et natation, réparti selon leur type.</p></div><div class="vol">' +
      zb("Basse", z.basse, "endurance, récupération, échauffements" + pc(z.basse)) + zb("Seuil", z.seuil, z.seuil ? "sorties libres soutenues" + pc(z.seuil) : "") + zb("Haute", z.haute, z.haute ? "répétitions du fractionné" + pc(z.haute) : "") + "</div>";
    if (z.nr) h += '<p class="small muted">' + fmtDur(z.nr) + " non réparties (séances notées avant cette version ou sans repère d'intensité).</p>";
    h += '<p class="small muted">Repère courant : la grande majorité du temps en zone basse, une petite part en zone haute.</p></section>';
  }
  if (!(D.vue && D.vue.oms === false)) {
    var o = weekOms(mon, sun);
    if (o.eq || o.renfo) {
      var top = Math.max(450, o.eq * 1.05), ok = o.eq >= 150;
      h += '<section class="sheet"><div class="titled"><h2>Repère OMS</h2><p class="small muted">Au moins 150 à 300 min d\'activité d\'endurance modérée par semaine. Une minute intense compte double.</p></div>' +
        '<div class="gauge" role="img" aria-label="' + esc(fmt(o.eq, 0) + " minutes en équivalent modéré, repère de 150 à 300 minutes " + (ok ? "atteint" : "pas encore atteint")) + '"><span class="fillbar" data-w="' + (Math.min(o.eq, top) / top * 100).toFixed(1) + '"></span><span class="mark" data-l="' + (150 / top * 100).toFixed(1) + '"></span><span class="mark" data-l="' + (300 / top * 100).toFixed(1) + '"></span></div>' +
        '<div class="gauge-scale"><span data-l="' + (150 / top * 100).toFixed(1) + '">150</span><span data-l="' + (300 / top * 100).toFixed(1) + '">300</span></div>' +
        '<div class="note ' + (ok ? "ok" : "") + '"><b>' + fmt(o.eq, 0) + " min en équivalent modéré" + (ok ? " : repère atteint." : ".") + "</b> " + fmt(o.mod, 0) + " min modérées et " + fmt(o.vig, 0) + " min intenses.</div>" +
        '<p class="small muted">Comptés : course, vélo, natation, ' + esc(catLabel("sport").toLowerCase()) + " et footing du jour de repos. Endurance et récupération = modérée ; fractionné et ressenti de 7 ou plus = intense. Renforcement musculaire : " + o.renfo + " jour" + (o.renfo > 1 ? "s" : "") + ", pour 2 recommandés.</p></section>";
    }
  }
  return h;
}
/* ---------- Progrès : endurance ---------- */
function enduranceSheets() {
  var h = "", sigs = {};
  valuesOf(D.seances).forEach(function (s) {
    var ci = cardioInfo(s); if (!ci || ci.legacy || ci.ctype !== "fractionne") return;
    var fd = fracData(s, ci); if (!fd.vals.length) return;
    var e = sigs[fd.sig] || (sigs[fd.sig] = { sig: fd.sig, label: listLabel(SPORTS, ci.sport) + " · " + (fmtLine(fd.f) || "format libre"), pk: fd.pk, pts: [], last: "" });
    e.pts.push({ x: s.date, y: avg(fd.vals), drop: dropOf(fd.vals) }); if (s.date > e.last) e.last = s.date;
  });
  var keys = keysOf(sigs).sort(function (a, b) { return sigs[a].last < sigs[b].last ? 1 : -1; });
  h += '<section class="sheet"><div class="titled"><h2>Fractionné</h2><p class="small muted">Valeur moyenne par répétition, séance après séance, pour un même format.</p></div>';
  if (!keys.length) h += '<p class="small muted">La courbe apparaît après ta première séance de fractionné notée.</p>';
  else {
    var sel = D.vue && sigs[D.vue.frac] ? D.vue.frac : keys[0], e = sigs[sel], pk = e.pk;
    if (keys.length > 1) h += '<div class="seg chips" role="group">' + keys.map(function (k) { return '<button type="button" data-act="fracsel" data-k="' + esc(k) + '" aria-pressed="' + (k === sel) + '">' + esc(sigs[k].label) + "</button>"; }).join("") + "</div>";
    else h += '<p class="small"><b>' + esc(e.label) + "</b></p>";
    var pts = e.pts.sort(function (a, b) { return a.x < b.x ? -1 : 1; });
    h += chart([{ pts: pts, cls: "s-plate", dots: true, line: true, inf: function (p) { return ["Moyenne par répétition", fmtVal(p.y, pk), "", fmtJour(p.x)]; } }], pk === "tm" ? { unit: "par répétition", minStep: 5, tick: function (v) { return fmtTm(v); } } : { unit: pk === "d" ? "m" : pk === "p" ? "W" : "km/h" });
    h += '<div class="log">' + pts.slice().reverse().slice(0, 6).map(function (p) {
      return '<div class="log-item"><div class="row"><b>' + esc(fmtShort(p.x)) + "</b><span>" + esc(fmtVal(p.y, pk)) + (p.drop ? " · " + (p.drop.pct > 0 ? (pk === "tm" ? "plus lent" : "hausse") : (pk === "tm" ? "plus rapide" : "baisse")) + " de " + fmt(Math.abs(p.drop.pct), 0) + " %" : "") + "</span></div></div>";
    }).join("") + "</div>";
    h += '<p class="small muted">Baisse ou hausse : écart entre les 3 premières et les 3 dernières répétitions. Une baisse qui diminue d\'une séance à l\'autre signale une meilleure tenue de l\'effort.</p>';
  }
  h += "</section>";
  SPORTS.forEach(function (sp) {
    var list = valuesOf(D.seances).filter(function (s) { var ci = cardioInfo(s); return ci && !ci.legacy && ci.sport === sp.v && (ci.ctype === "ef" || ci.ctype === "recup") && toNum(s.duree) && toNum(s.distance); }).sort(byDateDesc).slice(0, 6);
    if (!list.length) return;
    function spd(s) { var d = toNum(s.duree), x = toNum(s.distance); return sp.v === "natation" ? d * 60 / (x / 100) : sp.v === "course" ? d * 60 / x : x / (d / 60); }
    function spdTxt(v) { return sp.v === "natation" ? fmtTm(v) + " /100 m" : sp.v === "course" ? paceKm(v) : fmt(v, 1) + " km/h"; }
    h += '<section class="sheet"><div class="titled"><h2>Endurance fondamentale · ' + esc(sp.l.toLowerCase()) + '</h2><p class="small muted">' + (sp.v === "velo" ? "Vitesse" : "Allure") + " et FC moyenne des dernières séances faciles.</p></div><div class=\"log\">";
    list.forEach(function (s) { h += '<div class="log-item"><div class="row"><b>' + esc(fmtShort(s.date)) + "</b><span>" + esc(spdTxt(spd(s)) + (toNum(s.fcMoy) ? " · " + fmt(toNum(s.fcMoy), 0) + " bpm" : "")) + "</span></div></div>"; });
    h += "</div>";
    var a = list[list.length - 1], b = list[0], fa = toNum(a.fcMoy), fb = toNum(b.fcMoy);
    if (list.length >= 2 && fa && fb && Math.abs(fa - fb) <= 3) {
      var va = spd(a), vb = spd(b), better = sp.v === "velo" ? vb > va : vb < va, diff = Math.abs(vb - va);
      var dt = sp.v === "velo" ? fmt(diff, 1) + " km/h" : fmt(diff, 0) + (sp.v === "natation" ? " s/100 m" : " s/km");
      if (diff >= (sp.v === "velo" ? 0.1 : 1)) h += '<div class="note ' + (better ? "ok" : "") + '"><b>À FC comparable (' + fmt(Math.min(fa, fb), 0) + " à " + fmt(Math.max(fa, fb), 0) + " bpm), tu " + (sp.v === "natation" ? "nages" : sp.v === "velo" ? "roules" : "cours") + " " + dt + " plus " + (better ? "vite" : "lentement") + "</b> que le " + esc(fmtShort(a.date)) + ".</div>";
    }
    h += "</section>";
  });
  var weeks = [], mon = mondayOfDate(todayStr());
  for (var k = 7; k >= 0; k--) { var m = addDays(mon, -7 * k), wc = weekCharge(m, addDays(m, 6)); if (wc.total || weeks.length) weeks.push({ m: m, t: wc.total }); }
  h += '<section class="sheet"><div class="titled"><h2>Charge par semaine</h2><p class="small muted">Toutes activités, durée × difficulté.</p></div>';
  if (!weeks.some(function (x) { return x.t; })) h += '<p class="small muted">La charge apparaît quand une séance a une durée et une difficulté notées.</p>';
  else { var mxw = Math.max.apply(null, weeks.map(function (x) { return x.t; })) * 1.1; h += '<div class="vol">' + weeks.map(function (x) { return chargeBar((blockWeek(x.m) ? "Semaine " + weekOf(x.m) : "Sem. du " + fmtShort(x.m).replace(/\.$/, "")), x.t, mxw, ""); }).join("") + "</div>"; }
  return h + "</section>";
}
/* ---------- Réglages : profil cardio ---------- */
function profilSheet() {
  var p = D.profil || {}, b = fcBands(), mx = fcMaxInfo(), h = '<section class="sheet"><div class="titled"><h2>Profil cardio</h2><p class="small muted">Tout est facultatif. Ces réponses servent à te proposer une FC et un ressenti à respecter selon le type de séance.</p></div>';
  h += '<div class="grid2"><label class="field"><span>Âge</span>' + inp("profil", "p", "age", p.age, 'inputmode="numeric"') + '</label><label class="field"><span>FC max mesurée</span>' + inp("profil", "p", "fcmax", p.fcmax, 'inputmode="numeric" placeholder="inconnue"') + "</label></div>";
  h += '<div class="grid2"><label class="field"><span>FC au repos</span>' + inp("profil", "p", "fcrepos", p.fcrepos, 'inputmode="numeric" placeholder="facult."') + '</label><div class="field"><span>Sexe</span>' + seg("profil", "p", "sexe", [{ v: "H", l: "H" }, { v: "F", l: "F" }], p.sexe) + "</div></div>";
  h += '<p class="tiny muted">FC au repos : à prendre le matin au réveil, allongé. FC max mesurée : le pic atteint à la fin d\'un effort maximal, par exemple un test ou une course à fond, lu sur une montre ou une ceinture.</p>';
  h += '<div class="scale"><div class="scale-q"><span>Calcul des fourchettes</span></div>' + seg("profil", "p", "methode", [{ v: "pct", l: "% de la FC max" }, { v: "karvonen", l: "Réserve cardiaque" }], p.methode === "karvonen" ? "karvonen" : "pct") + '<p class="tiny muted">La réserve cardiaque (méthode de Karvonen) tient compte de ta FC au repos' + (p.methode === "karvonen" && !(b && b.karv) ? " : indique-la pour l'utiliser." : ".") + "</p></div>";
  if (!mx) return h + '<p class="small muted">Indique ton âge ou ta FC max mesurée pour voir tes fourchettes.</p></section>';
  h += '<div class="note info"><b>FC max utilisée : ' + mx.v + " bpm</b>" + (mx.est ? ", estimée d'après ton âge (" + (p.sexe === "F" ? "206 − 0,88 × " : "208 − 0,7 × ") + fmt(mx.age, 0) + "). L'estimation peut se tromper d'une dizaine de battements : une FC max mesurée la remplace." : ", mesurée.") + "</div>";
  var pr = b.karv ? ["moins de 60 % de la réserve", "60 à 70 % de la réserve"] : ["moins de 70 % de la FC max", "70 à 80 % de la FC max"];
  h += '<div class="section"><h3>Tes fourchettes</h3><div class="ztable">' +
    '<div class="zrow"><b>Récupération active</b><span class="bpm">moins de ' + b.recupHi + ' bpm</span><span class="d">' + pr[0] + " · ressenti 1 à 2</span></div>" +
    '<div class="zrow"><b>Endurance fondamentale</b><span class="bpm">' + b.efLo + " à " + b.efHi + ' bpm</span><span class="d">' + pr[1] + " · ressenti 3 à 4 · tu peux parler</span></div>" +
    '<div class="zrow"><b>Fractionné</b><span class="bpm">pas de cible</span><span class="d">consigne en ressenti (7 à 9), puis en allure d\'après tes séances précédentes</span></div></div></div>';
  return h + "</section>";
}
function sportsSheet() {
  var on = sportsOn().map(function (s) { return s.v; }), oms = !(D.vue && D.vue.oms === false);
  return '<section class="sheet"><h2>Disciplines</h2><p class="small muted">Disciplines proposées quand tu ajoutes une activité cardio.</p><div class="seg chips" role="group">' +
    SPORTS.map(function (s) { return '<button type="button" data-act="sporttog" data-v="' + s.v + '" aria-pressed="' + (on.indexOf(s.v) >= 0) + '">' + esc(s.l) + "</button>"; }).join("") + "</div>" +
    '<div class="scale"><div class="scale-q"><span>Repère OMS dans le bilan de la semaine</span></div><div class="seg" role="group"><button type="button" data-act="omstog" data-v="1" aria-pressed="' + oms + '">Affiché</button><button type="button" data-act="omstog" data-v="0" aria-pressed="' + !oms + '">Masqué</button></div></div></section>';
}
/* ---------- Texte pour Claude ---------- */
function cardioSummary(s, ci) {
  var out = [], sp = ci.sport;
  if (ci.ctype === "fractionne") {
    var fd = fracData(s, ci), f = fd.f, pk = fd.pk, line = fmtLine(f);
    if (line) out.push("format " + line + (toNum(f.echauf) ? ", échauffement " + f.echauf + " min" : "") + (toNum(f.calme) ? ", retour au calme " + f.calme + " min" : ""));
    var bySer = {};
    repList(s).forEach(function (x) { if (!rowAny(x.row, pk)) return; var v = primVal(x.row, pk), fc = toNum(x.row.fc); (bySer[x.i] = bySer[x.i] || []).push((v !== null ? fmtVal(v, pk) : "?") + (fc !== null ? " (FC " + fc + ")" : "")); });
    keysOf(bySer).forEach(function (i) { out.push("série " + (Number(i) + 1) + " : " + bySer[i].join(", ")); });
    var dr = dropOf(fd.vals); if (dr) out.push("écart début/fin " + signed(dr.pct, 0) + " %");
    if (toNum(s.distTot)) out.push("distance totale " + fmt(toNum(s.distTot), 2) + " km");
  } else {
    var dur = toNum(s.duree), dist = toNum(s.distance);
    if (dur) out.push(dur + " min");
    if (dist) out.push(sp === "natation" ? fmt(dist, 0) + " m" : fmt(dist, 2) + " km");
    if (dur && dist) out.push(sp === "natation" ? fmtTm(dur * 60 / (dist / 100)) + "/100 m" : sp === "course" ? paceKm(dur * 60 / dist).replace(" /", "/") : fmt(dist / (dur / 60), 1) + " km/h");
    if (toNum(s.deniv)) out.push("D+ " + s.deniv + " m");
    if (toNum(s.puiss)) out.push(s.puiss + " W");
    if (s.nage) out.push(s.nage.toLowerCase());
  }
  if (ci.ctype === "fractionne" && toNum(s.duree)) out.push(s.duree + " min au total");
  if (toNum(s.fcMoy)) out.push("FC moy " + s.fcMoy);
  if (toNum(s.fcMax)) out.push("FC max " + s.fcMax);
  return out.join(", ");
}
function chargeText(mon) {
  var sun = addDays(mon, 6), wc = weekCharge(mon, sun), z = weekZones(mon, sun);
  var parts = CAT_LOAD_ORDER.filter(function (c) { return wc.by[c]; }).map(function (c) { return catLabel(c).toLowerCase() + " " + fmt(wc.by[c].load, 0); });
  return (wc.total ? fmt(wc.total, 0) + " (" + parts.join(", ") + ")" + (wc.miss ? ", " + wc.miss + " séance(s) sans durée ou difficulté" : "") : "aucune") +
    (z.dur ? ". Endurance : " + fmtDur(z.dur) + ", zone basse " + fmt(z.basse, 0) + " min, seuil " + fmt(z.seuil, 0) + " min, haute " + fmt(z.haute, 0) + " min" : "");
}

/* ---------- Semaine ---------- */
function viewSemaine() {
  var mon = S.mon, sun = addDays(mon, 6), blk = blockWeek(mon), w = blk ? weekOf(mon) : null;
  var id = blk ? weekDocId(w) : "L-" + mon, wd = D.semaines[id] || {}, h = "";
  h += weekNavHtml(mon, "week") + '<h1 class="sr-only">' + (blk ? "Semaine " + w : "Semaine du " + esc(fmtShort(mon))) + "</h1>";
  if (!blk && P) h += '<p class="small muted">En dehors du bloc : séances libres.</p>';
  var cur = weekAvg(mon), prev = weekAvg(addDays(mon, -7)), sports = valuesOf(D.seances).filter(function (s) { return s.date >= mon && s.date <= sun && s.intensite; });
  var sheet = '<div class="sheet">';
  if (blk && versionKeys().length > 1 && !autoOn()) sheet += '<div class="scale"><div class="scale-q"><span>Organisation de la semaine</span></div>' + seg("semaines", id, "version", versionKeys().map(function (k) { return { v: k, l: P.versions[k].label }; }), wd.version) + "</div>";
  var sw = sleepWeek(mon);
  sheet += '<div class="kpis two"><div class="kpi"><b>' + fmt(cur, 2) + '</b><span>poids moyen (kg)</span></div><div class="kpi"><b>' + (cur && prev ? (cur - prev >= 0 ? "+" : "") + fmt(cur - prev, 2) : "–") + "</b><span>" + esc(blk && P.poidsCibleTexte || "écart avec la semaine d'avant") + '</span></div><div class="kpi"><b>' + fmtHours(sw.avg) + "</b><span>sommeil moyen" + (sw.n ? ", " + sw.n + " nuit" + (sw.n > 1 ? "s" : "") : "") + '</span></div><div class="kpi"><b>' + countDone(mon, sun) + "</b><span>séances notées</span></div></div>";
  if (sports.length) sheet += '<p class="small muted">Intensité des séances de ' + esc((P && P.sessions.SAMBO && P.sessions.SAMBO.name || "sport").toLowerCase()) + " : " + esc(sports.map(function (s) { return s.intensite.toLowerCase(); }).join(", ")) + ".</p>";
  h += sheet + '</div><div class="sheet">';
  if (blk) avDe(w).filter(function (s) { return hasData(s); }).forEach(function (s) { h += '<div class="note info"><b>' + esc(shortName(s.type)) + "</b> déjà faite " + esc(fmtLong(s.date)) + ", en avance.</div>"; });
  h += '<div class="weeklist">';
  for (var i = 0; i < 7; i++) {
    var d = addDays(mon, i), label, done = dayDone(d);
    if (inBlock(d)) {
      var types = plannedFor(d), lib = libreOf(d), skip = valuesOf(D.seances).filter(function (x) { return x.date === d && isSkipped(x); }).map(function (x) { return x.type; });
      types = types && types.filter(function (t) { var cx = seance(d, t); return skip.indexOf(t) < 0 && !(cx && cx.change && cx.smod) && !remplaceeAilleurs(cx); });
      var names = (types || []).map(function (t) { return isReplaced(d, t) ? "Séance libre" : shortName(t); });
      if (lib && !(types || []).some(function (t) { return isReplaced(d, t); })) names.push("Séance libre");
      valuesOf(D.seances).forEach(function (x) { if (x.date === d && x.type !== LIBRE && !isCardioType(x.type) && realData(x) && !(x.change && x.smod) && !remplaceeAilleurs(x) && (types || []).indexOf(x.type) < 0 && sessionDef(x.type)) names.push(shortName(x.type)); });
      if (names.length > 1) names = names.filter(function (n) { return n !== shortName("REPOS"); });
      cardioOf(d).forEach(function (s) { names.push(cardioTitle(s)); });
      var ahead = autoOn() || d < todayStr() ? [] : (plannedBase(d) || []).filter(function (t) { return doneAhead(d, t); });
      label = types === null ? "Selon l'organisation de la semaine" + (lib ? ", séance libre" : "") : names.length ? names.join(" et ") : ahead.length ? "Repos (" + ahead.map(shortName).join(", ").toLowerCase() + " déjà fait" + (ahead.length > 1 ? "s" : "") + ")" : skip.length || (autoOn() && d >= todayStr()) ? "Repos" : "Rien de prévu";
    } else {
      var notees = valuesOf(D.seances).filter(function (s) { return s.date === d && realData(s); }).map(sessionLabel);
      label = notees.length ? notees.join(" et ") : "–";
    }
    h += '<button type="button" class="wrow' + (d === todayStr() ? " today" : "") + '" data-act="goto" data-date="' + d + '"><span class="d">' + esc(fmtDayName(d)) + " " + parse(d).getDate() + "</span><span>" + esc(label) + souSemaine(d) + '</span><span class="tick' + (done ? " done" : "") + '" aria-label="' + (done ? "fait" : "à faire") + '"></span></button>';
  }
  h += "</div></div>";
  h += weekCardioSheets(mon);
  h += '<section class="sheet"><h2>Bilan de la semaine</h2>';
  if (alertOn("B") && mon <= todayStr()) { var fw = fatigueReasons(sun < todayStr() ? sun : todayStr()); if (fw.list.length) h += '<div class="note warn"><b>Signes de fatigue.</b> ' + esc(fw.list.join(" ")) + "</div>"; }
  h += weekBilanFields(id, wd);
  if (sw.n) {
    h += '<div class="section"><div class="row spread"><span>Sommeil moyen par nuit</span><b class="num">' + fmtHours(sw.avg) + '</b></div><p class="tiny muted">Calculé avec ' + (sw.n > 1 ? "les " + sw.n + " nuits notées" : "la nuit notée") + ' le matin dans Aujourd\'hui.</p>' +
      '<details><summary class="small">Détail des nuits</summary><dl class="kv">' + sw.nights.map(function (n) { return "<dt>" + esc(fmtDayName(n.date) + " " + parse(n.date).getDate()) + "</dt><dd>" + esc(fmtHours(n.h)) + "</dd>"; }).join("") + "</dl></details></div>";
  }
  h += "</section>";
  h += claudeSheet("semaine");
  return h;
}
function weekBilanFields(id, wd) {
  var h = '<div class="scale"><div class="scale-q"><span>Fatigue générale</span><span class="ends">1 en forme, 10 épuisé</span></div>' + seg("semaines", id, "fatigue", [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], wd.fatigue, true) + "</div>";
  if (wd.douleurs) h += '<label class="field"><span>Douleurs</span>' + txt("semaines", id, "douleurs", wd.douleurs, "") + "</label>";
  return h + '<label class="field"><span>Commentaire</span>' + txt("semaines", id, "exercices", wd.exercices, "Facultatif : douleurs, exercices aimés ou détestés, machines indisponibles…") + "</label>";
}
/* Le dimanche (et le lundi pour la semaine écoulée), le bilan de la semaine s'affiche dans Aujourd'hui */
function weekBilanPrompt(date) {
  if (!P || date !== todayStr()) return "";
  var d = dow(date), mon = d === 6 ? mondayOfDate(date) : d === 0 ? addDays(mondayOfDate(date), -7) : null;
  if (!mon || !blockWeek(mon)) return "";
  var w = weekOf(mon), id = weekDocId(w), wd = D.semaines[id] || {};
  if (toNum(wd.fatigue) !== null && S.bilSemOpen !== id) return "";
  S.bilSemOpen = id;
  return '<section class="sheet"><div class="sheet-head"><h2>Bilan de la semaine ' + w + '</h2></div><p class="small muted">Deux questions, pour ton coach et pour ajuster la suite.</p>' + weekBilanFields(id, wd) + "</section>";
}
function countDone(from, to) { return valuesOf(D.seances).filter(function (s) { return s.date >= from && s.date <= to && s.type !== "REPOS" && realData(s); }).length; }

/* ---------- Progrès ---------- */
/* ---------- Objectifs ---------- */
var OBJ_T = [["poids", "Poids"], ["force", "Force"], ["course", "Course"]], RE_JOUR = /^\d{4}-\d{2}-\d{2}$/;
/* Objectifs lisibles, avec leur place dans D.objectifs (i) */
function objListe() {
  return (Array.isArray(D.objectifs) ? D.objectifs : []).map(function (o, i) { return o && typeof o === "object" ? Object.assign({}, o, { i: i }) : null; }).filter(function (o) {
    return o && (o.t === "poids" || (o.t === "force" && CAT[o.k]) || (o.t === "course" && DISTL[o.dist])) && isFinite(o.dep) && isFinite(o.cible) && o.dep > 0 && o.cible > 0 && o.dep !== o.cible && RE_JOUR.test(o.debut) && RE_JOUR.test(o.fin);
  });
}
function objNom(o) { return o.t === "poids" ? "Poids" : o.t === "force" ? CAT[catK(o.k)].n : "Course, " + DISTL[o.dist]; }
function objSous(o) { return o.t === "poids" ? "moyenne de la semaine" : o.t === "force" ? "1RM estimé" + (CAT[catK(o.k)].bw ? ", poids de corps compris" : "") : "dernier temps"; }
function objVal(o, v) { return o.t === "course" ? fmtRace(v) : fmt(v, 1) + " kg"; }
/* Poids : moyenne de la dernière semaine pesée (4 semaines au plus). Force : meilleur 1RM estimé des 5 dernières semaines. Course : dernier temps, chrono noté ou saisi à la main. */
function objActuel(o) {
  var t = todayStr();
  if (o.t === "poids") { for (var m = mondayOfDate(t), i = 0; i < 4; i++, m = addDays(m, -7)) { var a = weekAvg(m); if (a) return a; } return null; }
  if (o.t === "force") { var c = curveIndex()["cat:" + catK(o.k)]; if (!c) return null; var l = c.pts.filter(function (p) { return p.x >= addDays(t, -35); }); return l.length ? Math.max.apply(null, l.map(function (p) { return p.y; })) : c.pts[c.pts.length - 1].y; }
  var b = o.man && o.man.s > 0 && RE_JOUR.test(o.man.d) ? { d: o.man.d, s: o.man.s } : null;
  valuesOf(D.seances).forEach(function (x) { var s = x.chrono && parseRaceTime(x.chrono.temps); if (s && Math.floor(toNum(chronoSpec(x).dist) || 5) === Number(o.dist) && (!b || x.date > b.d)) b = { d: x.date, s: s }; });
  return b ? b.s : null;
}
function objCalc(o) {
  var act = objActuel(o), a = act === null ? o.dep : act, tot = o.cible - o.dep, p = Math.max(0, Math.min(1, (a - o.dep) / tot)), t = todayStr(), jt = Math.max(1, diffDays(o.fin, o.debut)), jr = diffDays(o.fin, t);
  var rep = Math.max(0, Math.min(1, 1 - jr / jt)), fait = tot > 0 ? a >= o.cible - 0.001 : a <= o.cible + 0.001;
  var etat = fait ? "atteint" : jr < 0 ? "date passée" : p + 0.02 >= rep ? "dans le rythme" : p + 0.15 >= rep ? "un peu en retard" : "en retard";
  return { a: a, p: p, rep: rep, jr: jr, reste: Math.abs(o.cible - a), fait: fait, etat: etat, retard: /retard|passée/.test(etat) };
}
function objectifsSheet() {
  var l = objListe(), h = '<section class="sheet"><div class="sheet-head"><h2>Mes objectifs</h2>' + (l.length ? '<button type="button" class="linkbtn" data-act="objadd">Ajouter</button>' : "") + "</div>";
  if (!l.length) return h + '<p class="small muted">Un poids, une charge ou un temps de course, avec une date. Le carnet suit ta progression avec ce que tu notes déjà.</p><div class="row"><button type="button" class="btn primary" data-act="objadd">Fixer un objectif</button></div></section>';
  return h + l.map(function (o) {
    var c = objCalc(o), course = o.t === "course", reste = course ? fmtRace(c.reste) : fmt(c.reste, c.reste < 0.1 ? 2 : 1) + " kg", fin = esc(fmtShort(o.fin)).replace(/\.$/, ""), sem = Math.round(c.jr / 7), parS = c.reste / Math.max(1, sem), nom = objNom(o);
    var txt = c.fait ? "Objectif atteint." : c.jr < 0 ? "La date du " + esc(fmtShort(o.fin)) + " est passée. Il reste <b>" + reste + "</b>." : "Reste <b>" + reste + "</b>" + (c.jr === 0 ? ", c'est aujourd'hui." : c.jr < 14 ? " en " + c.jr + " jour" + (c.jr > 1 ? "s" : "") + ", d'ici le " + fin + "." : " en " + sem + " semaines, d'ici le " + (course ? fin + "." : esc(fmtShort(o.fin)) + ", soit " + fmt(parS, parS < 0.1 ? 2 : 1) + " kg par semaine."));
    return '<div class="obj"><div class="row spread"><b>' + esc(nom) + '</b><span class="state ' + (c.retard ? "warn" : "done") + '">' + c.etat + '</span></div><div class="obj-n"><b>' + objVal(o, c.a) + '</b><span class="small muted">' + objSous(o) + '</span></div><div class="track"><span class="done" data-w="' + Math.max(2, c.p * 100).toFixed(1) + '"></span>' + (c.fait || c.jr < 0 ? "" : '<span class="ref" data-l="' + (c.rep * 100).toFixed(1) + '"></span>') + '</div><div class="row spread small muted"><span>' + objVal(o, o.dep) + "</span><span>" + objVal(o, o.cible) + '</span></div><div class="obj-f"><p class="small">' + txt + '</p><button type="button" class="linkbtn" data-act="objedit" data-i="' + o.i + '" aria-label="Modifier l\'objectif ' + esc(nom) + '">Modifier</button></div></div>';
  }).join("") + '<p class="keyrow"><span><i class="k-ref"></i>où en être aujourd\'hui pour arriver à la date</span></p></section>';
}
/* Fenêtre d'un objectif : i = place dans D.objectifs, null pour un nouveau */
function objForm(i) {
  var old = i === null ? null : objListe().filter(function (o) { return o.i === i; })[0]; if (i !== null && !old) return;
  var idx = curveIndex(), ks = keysOf(idx).filter(function (k) { return k.indexOf("cat:") === 0; }).sort(function (a, b) { return idx[a].order - idx[b].order; }).map(function (k) { return k.slice(4); });
  var t0 = todayStr(), nb = function (v) { return String(Math.round(v * 10) / 10).replace(".", ","); }, tps = function (s) { return s >= 3600 ? Math.floor(s / 3600) + ":" + pad(Math.floor(s % 3600 / 60)) + ":" + pad(s % 60) : Math.floor(s / 60) + ":" + pad(s % 60); };
  var fav = selectedCurves().filter(function (k) { return k.indexOf("cat:") === 0 && ks.indexOf(k.slice(4)) >= 0; })[0];
  var st = old ? { t: old.t, k: catK(old.k), dist: old.dist, c: old.t === "course" ? tps(old.cible) : nb(old.cible), f: old.fin, d: "" } : { t: "poids", k: fav ? fav.slice(4) : ks[0], dist: "10", c: "", f: addDays(t0, 84), d: "" }, err = "";
  function act() { return st.t === "force" && !st.k ? null : objActuel({ t: st.t, k: st.k, dist: st.dist, man: old && old.man }); }
  function draw() {
    var a = act(), course = st.t === "course", vide = st.t === "force" && !st.k;
    var h = '<h2 id="dlg-t">' + (old ? "Modifier l'objectif" : "Nouvel objectif") + "</h2>";
    if (old) h += '<p><b>' + esc(objNom(old)) + '</b><br><span class="small muted">Départ : ' + objVal(old, old.dep) + " le " + esc(fmtShort(old.debut)) + "</span></p>";
    else h += '<div class="seg" role="group" aria-label="Type d\'objectif">' + OBJ_T.map(function (x) { return '<button type="button" data-sh="t" data-v="' + x[0] + '" aria-pressed="' + (st.t === x[0]) + '">' + x[1] + "</button>"; }).join("") + "</div>";
    if (vide) return h + '<p class="small muted">Note d\'abord une séance de musculation : tu choisiras ensuite l\'exercice à suivre.</p><div class="row"><button type="button" class="btn" data-sh="x">Fermer</button></div>';
    if (!old && st.t === "force") h += '<label class="field"><span>Exercice</span><select data-o="k">' + ks.map(function (k) { return '<option value="' + esc(k) + '"' + (k === st.k ? " selected" : "") + ">" + esc(CAT[k].n) + "</option>"; }).join("") + "</select></label>";
    if (!old && course) h += '<label class="field"><span>Distance</span><select data-o="dist">' + ["5", "10", "21"].map(function (k) { return '<option value="' + k + '"' + (k === st.dist ? " selected" : "") + ">" + DISTL[k] + "</option>"; }).join("") + "</select></label>";
    if (!old && a) h += '<p class="small">Aujourd\'hui : <b>' + objVal(st, a) + "</b> (" + objSous(st) + "). Ce sera ton point de départ.</p>";
    else if (!old || course) h += '<label class="field"><span>' + (course ? (old ? "Nouveau temps réalisé (facultatif)" : "Ton temps actuel") : "Ton poids actuel (kg)") + '</span><input type="text" data-o="d" inputmode="' + (course ? "text" : "decimal") + '" autocomplete="off" placeholder="' + (course ? "ex. 47:00" : "ex. 76,5") + '" value="' + esc(st.d) + '"></label>';
    h += '<div class="obj-duo"><label class="field"><span>' + (course ? "Temps visé" : st.t === "force" ? "1RM visé (kg)" : "Poids visé (kg)") + '</span><input type="text" data-o="c" inputmode="' + (course ? "text" : "decimal") + '" autocomplete="off" placeholder="' + (course ? "ex. 45:00" : "") + '" value="' + esc(st.c) + '"></label><label class="field"><span>Pour le</span><input type="date" data-o="f" min="' + addDays(t0, 1) + '" value="' + esc(st.f) + '"></label></div>';
    if (st.t === "force") h += '<p class="tiny muted">1RM : la charge que tu soulèverais une seule fois, estimée d\'après tes séries.' + (CAT[catK(st.k)].bw ? " Ton poids de corps est compris." : "") + "</p>";
    return h + (err ? '<p class="note warn" role="alert">' + esc(err) + "</p>" : "") + '<div class="row"><button type="button" class="btn primary" data-sh="ok">Enregistrer</button><button type="button" class="btn" data-sh="x">Annuler</button>' + (old ? '<button type="button" class="btn danger" data-sh="del">Supprimer</button>' : "") + "</div>";
  }
  function redraw() { document.querySelector("#dialog .dialog").innerHTML = draw(); }
  function lire() { Array.prototype.forEach.call(document.querySelectorAll("#dialog [data-o]"), function (el) { st[el.dataset.o] = el.value; }); }
  function refus(m) { err = m; redraw(); var e = document.querySelector("#dialog [role=alert]"); if (e) e.scrollIntoView({ block: "nearest" }); }
  openSheet(draw(), function (b, close) {
    var a = b.dataset.sh;
    if (a === "x") return close();
    if (a === "t") { lire(); st.t = b.dataset.v; st.c = st.d = err = ""; redraw(); var on = document.querySelector('#dialog [data-sh="t"][aria-pressed="true"]'); if (on) on.focus(); return; }
    if (a === "del") { close(); dialog("Supprimer cet objectif ?", '<p class="small">Tes séances et tes pesées ne changent pas.</p>', [{ label: "Supprimer", cls: "danger", run: function () { D.objectifs.splice(i, 1); persist(); render(); toast("Objectif supprimé."); } }, { label: "Annuler", cls: "primary" }]); return; }
    lire(); err = "";
    var course = st.t === "course", num = course ? parseRaceTime : toNum, c = num(st.c), d = st.d.trim() ? num(st.d) : null, dep = old ? old.dep : act() || d;
    if (st.d.trim() && !(d > 0)) return refus(course ? "Écris ton temps sous la forme 47:00." : "Écris ton poids en kilos, par exemple 76,5.");
    if (!dep) return refus(course ? "Indique ton temps actuel." : "Indique ton poids actuel.");
    if (!(c > 0)) return refus(course ? "Écris le temps visé sous la forme 45:00." : "Indique une cible en kilos.");
    if (!course) { dep = Math.round(dep * 10) / 10; c = Math.round(c * 10) / 10; }
    if (st.t === "poids" && (c < 30 || c > 250)) return refus("Vérifie le poids visé.");
    if (st.t === "poids" && c === dep) return refus("La cible est la même que ton point de départ.");
    if (st.t === "force" && c <= dep) return refus("La cible doit dépasser ton point de départ, " + fmt(dep, 1) + " kg.");
    if (course && c >= dep) return refus("Le temps visé doit être plus court que ton point de départ, " + fmtRace(dep) + ".");
    if (!RE_JOUR.test(st.f) || (st.f <= t0 && !(old && st.f === old.fin))) return refus("Choisis une date à venir.");
    var o = old ? D.objectifs[i] : { t: st.t, dep: dep, debut: t0 };
    if (!old && st.t === "force") o.k = st.k; if (!old && course) o.dist = st.dist;
    if (course && old && d) o.man = { d: t0, s: d };
    o.cible = c; o.fin = st.f;
    if (!old) { if (!Array.isArray(D.objectifs)) D.objectifs = []; D.objectifs.push(o); }
    close(); persist(); render(); toast("Objectif enregistré.");
  });
  document.querySelector("#dialog .dialog").addEventListener("change", function (ev) { if (ev.target.dataset.o === "k" || ev.target.dataset.o === "dist") { lire(); err = ""; redraw(); } });
}
/* ---------- Le point ---------- */
function decharge(date) { return !!(P && P.deload && inBlock(date) && P.deload.indexOf(weekOf(date)) >= 0); }
/* Quatre dernières semaines terminées, décharges exclues */
function pointSheet() {
  var t = todayStr(), sem = [], m = mondayOfDate(t); if (addDays(m, 6) > t) m = addDays(m, -7);
  for (var i = 0; i < 8 && sem.length < 4; i++, m = addDays(m, -7)) if (P && inBlock(m) && !decharge(m)) sem.unshift(m);
  if (sem.length < 2) return "";
  var de = sem[0], a = addDays(sem[sem.length - 1], 6), D1 = emptyVol(), P1 = emptyVol(), nf = 0, np = 0;
  sem.forEach(function (x) { var y = addDays(x, 6), d = doneVol(x, y), p = plannedVol(x, y); MUSCLES.forEach(function (k) { D1.m[k[0]] += d.m[k[0]]; P1.m[k[0]] += p.m[k[0]]; });
    var pl = {}; keysOf(P.versions[versionKeys()[0]].jours).forEach(function (j) { (P.versions[versionKeys()[0]].jours[j] || []).forEach(function (q) { q = q.replace("?", ""); if (P.sessions[q] && P.sessions[q].kind === "muscu") pl[q] = 1; }); }); np += keysOf(pl).length;
    keysOf(pl).forEach(function (q) { if (valuesOf(D.seances).some(function (z) { return z.type === q && z.date >= x && z.date <= y && hasData(z) && !(z.smod && z.smod.statut === "saute") && (z.sets || z.remp); })) nf++; }); });
  var idx = curveIndex(), fo = selectedCurves().map(function (k) { var c = idx[k]; if (!c) return null; var l = c.pts.filter(function (p) { return p.x >= de && p.x <= a; }); if (l.length < 2) return null; return { n: c.name, e: (l[l.length - 1].y / l[0].y - 1) * 100 }; }).filter(Boolean);
  var low = MUSCLES.filter(function (k) { return P1.m[k[0]] >= 4 * sem.length && D1.m[k[0]] < 0.8 * P1.m[k[0]]; }).sort(function (x, y) { return D1.m[x[0]] / P1.m[x[0]] - D1.m[y[0]] / P1.m[y[0]]; }).slice(0, 3);
  var sl = [], w0 = weekAvg(sem[0]), w1 = weekAvg(sem[sem.length - 1]); sem.forEach(function (x) { var q = sleepWeek(x); if (q.n) sl.push(q.avg); });
  var h = '<section class="sheet"><div class="titled"><h2>Le point</h2><p class="small muted">Tes ' + sem.length + " dernières semaines d'entraînement, du " + esc(fmtShort(de)) + " au " + esc(fmtShort(a)) + ', hors décharge.</p></div><div class="kpis two"><div class="kpi"><b>' + nf + " / " + np + '</b><span>séances de musculation</span></div><div class="kpi"><b>' + (w0 && w1 ? (Math.abs(w1 - w0) < 0.05 ? "stable" : signed(w1 - w0, 1) + " kg") : "–") + '</b><span>poids moyen</span></div>' + (sl.length ? '<div class="kpi"><b>' + fmtHours(sl.reduce(function (x, y) { return x + y; }, 0) / sl.length) + "</b><span>sommeil moyen</span></div>" : "") + "</div>";
  if (fo.length) h += '<div class="section"><h3>Force</h3><dl class="kv">' + fo.map(function (f) { return "<dt>" + esc(f.n) + "</dt><dd>" + (Math.abs(f.e) < 2.5 ? "stable" : f.e > 0 ? "en hausse" : "en baisse") + " (" + signed(f.e, 0) + " %)</dd>"; }).join("") + "</dl></div>";
  if (low.length) h += '<div class="section"><h3>Ce qui manque le plus</h3><div class="vol">' + low.map(function (k) { return volBar(k[1], D1.m[k[0]], P1.m[k[0]], Math.max.apply(null, low.map(function (q) { return P1.m[q[0]]; })), 0, false); }).join("") + '</div><div class="keyrow"><span><i class="k-done"></i>séries faites</span><span><i class="k-plan"></i>prévues</span></div></div>';
  return h + "</section>";
}
function viewProgres() {
  var endu = D.vue && D.vue.prog === "endu";
  var h = '<h1>Progrès</h1><div class="seg" role="group" aria-label="Type de progrès"><button type="button" data-act="progvue" data-v="force" aria-pressed="' + !endu + '">Force et poids</button><button type="button" data-act="progvue" data-v="endu" aria-pressed="' + endu + '">Endurance</button></div>';
  if (endu) {
    var lst = valuesOf(D.seances).filter(function (s) { return hasData(s) && cardioInfo(s); }).sort(byDateDesc).slice(0, 30);
    return h + chronoSheet() + enduranceSheets() + '<section class="sheet"><h2>Séances d\'endurance notées</h2><div class="log">' + (lst.length ? lst.map(logItem).join("") : '<p class="small muted">Aucune séance de course, vélo ou natation notée pour l\'instant.</p>') + "</div></section>";
  }
  var weights = valuesOf(D.pesees).filter(function (p) { return toNum(p.kg); }).map(function (p) { return { x: p.date, y: toNum(p.kg) }; }).sort(function (a, b) { return a.x < b.x ? -1 : 1; });
  var avgs = [];
  if (weights.length) for (var m = mondayOfDate(weights[0].x); m <= weights[weights.length - 1].x; m = addDays(m, 7)) { var a = weekAvg(m); if (a) avgs.push({ x: addDays(m, 3), y: a }); }
  h += objectifsSheet() + pointSheet();
  h += '<section class="sheet"><h2>Poids</h2>' + (weights.length ? chart([{ pts: weights, cls: "s-steel", dots: true, line: false, soft: true, inf: function (p) { return ["Pesée", fmt(p.y, 2) + " kg", "", fmtJour(p.x)]; } },
    { pts: avgs, cls: "s-plate", dots: true, line: true, inf: function (p, i) { var m = mondayOfDate(p.x); return ["Moyenne de la semaine", fmt(p.y, 2) + " kg", "", "du " + fmtShort(m) + " au " + fmtShort(addDays(m, 6)) + (i ? " · " + signed(p.y - avgs[i - 1].y, 2) + " kg depuis la précédente" : "")]; } }], { unit: "kg", ref: P && P.poidsMax ? [{ y: P.poidsMax, label: fmt(P.poidsMax) + " kg, plafond" }] : [] }) +
    '<div class="legend"><span><i class="k-steel"></i>pesées</span><span><i class="k-plate"></i>moyenne de la semaine</span></div>' : '<p class="small muted">Pas encore de pesée. Note ton poids chaque matin dans Aujourd\'hui.</p>') + "</section>";
  h += forceSheet();
  h += volumeSheet();
  var list = valuesOf(D.seances).filter(hasData).sort(function (a, b) { return a.date < b.date ? 1 : -1; }).slice(0, 40);
  h += mensuSheet();
  h += '<section class="sheet"><h2>Séances notées</h2><div class="log">' + (list.length ? list.map(logItem).join("") : '<p class="small muted">Aucune séance notée pour l\'instant.</p>') + "</div></section>";
  return h;
}
function mensuSeries(k) {
  var byDate = {};
  valuesOf(D.seances).forEach(function (s) { var v = s.mensu ? toNum(s.mensu[k]) : null; if (v) byDate[s.date] = v; });
  return keysOf(byDate).sort().map(function (d) { return { x: d, y: byDate[d] }; });
}
function mensuSheet() {
  var classes = ["s-plate", "s-ink", "s-steel", "s-c4"], keys = ["k-plate", "k-ink", "k-steel", "k-c4"];
  var series = MESURES.map(function (m, i) {
    var pts = mensuSeries(m[0]), base = pts.length ? pts[0].y : 0;
    return { label: m[1], cls: classes[i], key: keys[i], raw: pts, pts: pts.map(function (p) { return { x: p.x, y: p.y - base }; }) };
  });
  var any = series.some(function (s) { return s.pts.length; });
  var h = '<section class="sheet"><h2>Mensurations</h2>';
  if (!any) return h + '<p class="small muted">Aucune mesure pour l\'instant. Note tes mensurations le jour du départ, puis toutes les 2 à 4 semaines : dans Aujourd\'hui, « Ajouter en plus », « Autre séance » puis « Mensurations ».</p></section>';
  h += '<p class="small muted">Écart en centimètres depuis ta première mesure, pour comparer les quatre tours sur la même échelle.</p>';
  h += chart(series.map(function (s) { return { pts: s.pts, cls: s.cls, dots: true, line: true, inf: function (p, i) { return [s.label, fmt(s.raw[i].y, 1) + " cm", "", fmtJour(p.x) + (i ? " · " + signed(p.y, 1) + " cm depuis le départ" : "")]; } }; }), { unit: "cm", ref: [{ y: 0, label: "première mesure" }] });
  h += '<div class="legend">' + series.map(function (s) {
    if (!s.raw.length) return '<span><i class="' + s.key + '"></i>' + esc(s.label) + " : pas encore mesuré</span>";
    var last = s.raw[s.raw.length - 1], d = s.pts[s.pts.length - 1].y;
    return '<span><i class="' + s.key + '"></i>' + esc(s.label) + " : " + fmt(last.y, 1) + " cm" + (s.raw.length > 1 ? " (" + (d >= 0 ? "+" : "") + fmt(d, 1) + ")" : "") + "</span>";
  }).join("") + "</div>";
  return h + '<p class="tiny muted">Mesure toujours le matin à jeun, avant l\'entraînement, au même endroit et de la même façon. Une courbe apparaît dès la deuxième mesure.</p></section>';
}
function logItem(s) {
  var def = sessionDef(s.type), r = readiness(ckVals(s)), b = s.bilan || {}, chips = [], isLib = s.type === LIBRE, isC = isCardioType(s.type);
  if (toNum(s.duree)) chips.push('<span class="state">' + esc(fmtDur(toNum(s.duree))) + "</span>");
  if (isLib) { chips.push('<span class="state alt">hors salle</span>'); var nx = (s.liste || []).length; if (nx) chips.push('<span class="state">' + nx + " exercice" + (nx > 1 ? "s" : "") + "</span>"); }
  if (r) chips.push('<span class="state ' + (r.level === "ok" ? "done" : "warn") + '">forme ' + fmt(r.avg, 1) + "</span>");
  if (b.rpe) chips.push('<span class="state">difficulté ' + b.rpe + "</span>");
  if (s.intensite) chips.push('<span class="state">' + esc(s.intensite.toLowerCase()) + "</span>");
  if (s.smod && s.smod.statut) chips.push('<span class="state ' + (s.smod.statut === "saute" ? "warn" : "alt") + '">' + esc(smodText(s)) + "</span>");
  if (s.arret && s.arret.motif) chips.push('<span class="state warn">arrêtée, ' + esc(motifLabel(MOTIFS_ARRET, s.arret.motif)) + "</span>");
  var npl = plusListe(s).filter(function (it) { return rowsN(s.sets && s.sets[it.u]); }).length; if (npl) chips.push('<span class="state alt">' + npl + " exercice" + (npl > 1 ? "s" : "") + " en plus</span>");
  if (s.mods && keysOf(s.mods).length) chips.push('<span class="state alt">' + keysOf(s.mods).length + " exercice" + (keysOf(s.mods).length > 1 ? "s" : "") + " changé" + (keysOf(s.mods).length > 1 ? "s" : "") + "</span>");
  var pains = b.douleurs ? keysOf(b.douleurs).filter(function (k) { return b.douleurs[k]; }) : [];
  return '<button type="button" class="log-item linkless" data-act="goto" data-date="' + s.date + '"><div class="row"><b>' + esc(fmtShort(s.date)) + ", " + esc(isLib ? "Séance libre" : isC ? cardioTitle(s) : s.plan ? s.plan.short : def ? def.short || def.name : s.type) + '</b><span class="row">' + chips.join("") + "</span></div>" +
    (isLib ? '<span class="small muted">' + esc(libreSub(s)) + "</span>" : "") + (pains.length ? '<span class="pain">Douleurs : ' + esc(pains.map(function (k) { return labelZone(k); }).join(", ")) + "</span>" : "") + (b.note ? '<span class="small muted">' + esc(b.note) + "</span>" : "") + "</button>";
}
function labelZone(k) { for (var i = 0; i < DOULEURS.length; i++) if (zk(DOULEURS[i]) === k) return DOULEURS[i].toLowerCase(); return k; }
/* Courbes de force : une par exercice. Clé « cat:<code> » pour un exercice de la liste commune
   (séances libres et exercices du programme qui portent ce code), « ex:<id> » pour un exercice
   du programme actif sans code. Les exercices au temps et les « autres exercices » n'ont pas de courbe. */
/* ---------- Volume (séries de travail par muscle) ---------- */
function volRows(obj, time) {
  return valuesOf(obj || {}).filter(function (r) {
    if (!r) return false;
    if (time) return toNum(r.t) > 0;
    var rir = toNum(r.rir);
    return toNum(r.r) > 0 && (rir === null || rir <= RIR_MAX_SERIE);
  }).length;
}
function emptyVol() { var v = { m: {}, g: {} }; MUSCLES.forEach(function (m) { v.m[m[0]] = 0; }); GROUPES.forEach(function (g) { v.g[g[0]] = 0; }); return v; }
function addVol(v, mu, gr, n) {
  if (!n || !mu) return;
  keysOf(mu).forEach(function (k) { if (v.m[k] !== undefined) v.m[k] += n * mu[k]; });
  if (gr && v.g[gr] !== undefined) v.g[gr] += n;
}
function seanceVol(s, v) {
  if (s.liste) {
    (s.liste || []).forEach(function (it) {
      var c = CAT[it.k], rows = s.sets && s.sets[it.u];
      if (!rows) return;
      if (it.k === "autre") { if (it.mu && MUSCLE_GROUPE[it.mu]) { var o = {}; o[it.mu] = 1; addVol(v, o, MUSCLE_GROUPE[it.mu], volRows(rows, false)); } return; }
      if (c && c.mu) addVol(v, c.mu, c.gr, volRows(rows, c.time));
    });
  }
  if (s.type === LIBRE) return;
  keysOf(s.sets).forEach(function (exId) { var e = progEx(s, exId); if (e && e.mu) addVol(v, e.mu, e.gr, volRows(s.sets[exId], false)); });
  keysOf(s.remp).forEach(function (exId) {
    var r = s.remp[exId], e = progEx(s, exId), rc = CAT[rempCat(r)] || null;
    if (!r || !r.sets) return;
    if (rc && rc.mu) addVol(v, rc.mu, rc.gr, volRows(r.sets, false));
    else if (e && e.mu) addVol(v, e.mu, e.gr, volRows(r.sets, false));
  });
}
function doneVol(from, to) {
  var v = emptyVol();
  valuesOf(D.seances).forEach(function (s) { if (s.date >= from && s.date <= to) seanceVol(s, v); });
  return v;
}
function plannedTypes(date) {
  var t = plannedFor(date); if (t) return t;
  var ks = versionKeys(); return (P.versions[ks[0]].jours[dow(date)] || []).map(function (x) { return x.replace("?", ""); });
}
function plannedVol(from, to) {
  var v = emptyVol();
  if (!P) return v;
  for (var d = from; d <= to; d = addDays(d, 1)) {
    if (d < P.debut || d > lastDay() || weekOf(d) > P.semaines) continue;
    var w = weekOf(d);
    plannedTypes(d).forEach(function (t) {
      var def = P.sessions[t]; if (!def || def.kind !== "muscu") return;
      def.ex.forEach(function (e) { var p = presc(e, w), c = CAT[exCat(e)], mu = (c && c.mu) || e.mu, gr = (c && c.gr) || e.gr; if (p && mu) addVol(v, mu, gr, p.sets); });
    });
  }
  return v;
}
function volBar(label, done, plan, mx, ref, big) {
  var noPlan = plan === null, aria = label + " : " + fmt(done) + " séries faites" + (noPlan ? "" : " sur " + fmt(plan) + " prévues");
  return '<div class="vrow' + (big ? " grp" : "") + '" role="img" aria-label="' + esc(aria) + '"><span class="m">' + esc(label) + '</span><span class="track">' +
    (plan ? '<span class="plan" data-w="' + (plan / mx * 100).toFixed(1) + '"></span>' : "") +
    (done ? '<span class="done" data-w="' + (done / mx * 100).toFixed(1) + '"></span>' : "") +
    (ref ? '<span class="ref" data-l="' + (ref / mx * 100).toFixed(1) + '"></span>' : "") +
    '</span><span class="v"><b>' + fmt(done) + "</b>" + (noPlan ? "" : " / " + fmt(plan)) + "</span></div>";
}
function volSheet(o) {
  var view = D.vue && D.vue[o.key] === "g" ? "g" : "m", done = o.done, plan = o.plan, h = '<section class="sheet"><div class="titled"><h2>' + esc(o.title) + '</h2><p class="small muted">' + esc(o.sub) + "</p></div>" + (o.extra || "");
  h += '<div class="seg" role="group"><button type="button" data-act="volvue" data-k="' + o.key + '" data-v="m" aria-pressed="' + (view === "m") + '">Par muscle</button><button type="button" data-act="volvue" data-k="' + o.key + '" data-v="g" aria-pressed="' + (view === "g") + '">Par groupe</button></div><div class="vol">';
  function top(vals, extra) { var m = Math.max.apply(null, vals.concat([extra || 0, 1])), step = m <= 20 ? 5 : 10; return Math.ceil(m / step) * step; }
  if (view === "m") {
    var mx = top(MUSCLES.map(function (m) { return Math.max(done.m[m[0]], plan ? plan.m[m[0]] : 0); }), Math.max(20, o.ref || 0));
    MUSCLES.forEach(function (m) { h += volBar(m[1], done.m[m[0]], plan ? plan.m[m[0]] : null, mx, o.ref, false); });
  } else {
    var mg = top(GROUPES.map(function (g) { return Math.max(done.g[g[0]], plan ? plan.g[g[0]] : 0); }));
    GROUPES.forEach(function (g) { h += volBar(g[1], done.g[g[0]], plan ? plan.g[g[0]] : null, mg, 0, true) + '<p class="vsub">' + esc(g[2]) + "</p>"; });
  }
  h += '</div><div class="keyrow"><span><i class="k-done"></i>fait</span>' + (plan ? '<span><i class="k-plan"></i>prévu</span>' : "") + (view === "m" && o.ref ? '<span><i class="k-ref"></i>' + esc(o.refLabel) + "</span>" : "") + "</div>";
  h += '<details class="calc"><summary class="small">Comment c\'est calculé</summary><ul class="small">' +
    "<li>Une série compte si elle est notée et finie à 4 répétitions de l'échec ou moins (RIR 4 au plus). Les échauffements ne sont pas notés, donc pas comptés.</li>" +
    "<li>Par muscle : 1 série pour le muscle travaillé directement, 0,5 pour un muscle qui aide (méthode de Pelland et al., Sports Medicine, 2026). Un développé couché compte 1 pour les pectoraux, 0,5 pour les triceps et 0,5 pour les épaules.</li>" +
    "<li>Par groupe : chaque série compte une fois, dans le groupe de son mouvement. Un développé couché est une série de poussée, un face pull une série de tirage.</li>" +
    "<li>Les séances libres comptent ; un «\u00a0autre exercice\u00a0» compte pour le muscle choisi. Les exercices sautés, le cou et le sambo ne sont pas comptés.</li>" +
    "<li>Repère : 10 séries par muscle et par semaine, seuil au-delà duquel les études montrent nettement plus de prise de muscle.</li></ul></details>";
  return h + "</section>";
}
function weekVolSheet(mon) {
  var sun = addDays(mon, 6), blk = blockWeek(mon);
  return volSheet({ key: "volSem", title: "Volume de la semaine", sub: blk ? "Séries de travail par muscle, faites et prévues par le programme." : "Séries de travail par muscle.", done: doneVol(mon, sun), plan: blk ? plannedVol(mon, sun) : null, ref: 10, refLabel: "repère : 10 séries" });
}
function volumeSheet() {
  var per = D.vue && D.vue.volPer === "sem" ? "sem" : "bloc";
  var seg2 = '<div class="seg" role="group" aria-label="Période"><button type="button" data-act="volper" data-v="sem" aria-pressed="' + (per === "sem") + '">Cette semaine</button><button type="button" data-act="volper" data-v="bloc" aria-pressed="' + (per === "bloc") + '">' + (P ? "Depuis le début du bloc" : "Depuis le début") + "</button></div>";
  if (per === "sem") { var mon = mondayOfDate(todayStr()), sun = addDays(mon, 6), blk = blockWeek(mon); return volSheet({ key: "volCum", title: "Volume", sub: "Séries de travail du " + fmtShort(mon) + " au " + fmtShort(sun).replace(/\.$/, "") + (blk ? ", faites et prévues par le programme." : "."), extra: seg2, done: doneVol(mon, sun), plan: blk ? plannedVol(mon, sun) : null, ref: 10, refLabel: "repère : 10 séries" }); }
  var x = cumulVolSheet(seg2); return x;
}
function cumulVolSheet(seg2) {
  var today = todayStr();
  if (!P) {
    var first = valuesOf(D.seances).filter(hasData).map(function (s) { return s.date; }).sort()[0];
    if (!first) return '<section class="sheet"><h2>Volume depuis ta première séance</h2><p class="small muted">Le cumul commence à ta première séance notée.</p></section>';
    var nw = Math.floor(diffDays(today, mondayOfDate(first)) / 7) + 1;
    return volSheet({ key: "volCum", extra: seg2, title: "Volume", sub: "Séries de travail cumulées du " + fmtShort(first) + " au " + fmtShort(today).replace(/\.$/, "") + ".",
      done: doneVol(first, today), plan: null, ref: 10 * nw, refLabel: "repère : 10 séries × " + nw + " semaine" + (nw > 1 ? "s" : "") });
  }
  if (today < P.debut) return '<section class="sheet"><h2>Volume depuis le début du bloc</h2><p class="small muted">Le cumul commence le ' + esc(fmtLong(P.debut)) + ".</p></section>";
  var to = today > lastDay() ? lastDay() : today, n = Math.min(P.semaines, weekOf(to));
  return volSheet({ key: "volCum", extra: seg2, title: "Volume", sub: "Séries de travail cumulées du " + fmtShort(P.debut) + " au " + fmtShort(to).replace(/\.$/, "") + ". Prévu : ce que le programme prévoyait jusqu'à ce jour.",
    done: doneVol(P.debut, to), plan: plannedVol(P.debut, to), ref: 10 * n, refLabel: "repère : 10 séries × " + n + " semaine" + (n > 1 ? "s" : "") });
}
function progOrder(id) {
  if (!P) return 999;
  var n = 0, found = -1;
  keysOf(P.sessions).forEach(function (k) { var s = P.sessions[k]; if (s.kind === "muscu") s.ex.forEach(function (e) { if (e.id === id && found < 0) found = n; n++; }); });
  return found < 0 ? 999 : found;
}
function progName(id, fallback) {
  var name = fallback;
  if (!P) return name;
  keysOf(P.sessions).forEach(function (k) { var s = P.sessions[k]; if (s.kind === "muscu") s.ex.forEach(function (e) { if (e.id === id) name = e.name; }); });
  return name;
}
function curveIndex() {
  var idx = {};
  function add(key, name, order, bw, bwf, s, rows, hollow) {
    if (!rows.length) return;
    var bwv = bw ? bodyweight(s.date) * (bwf || 1) : 0, best = 0;
    var ser = "";
    rows.forEach(function (r) { var ri = toNum(r.rir), ch = toNum(r.c) || 0, y = e1rm(toNum(r.c) + bwv, toNum(r.r), ri !== null ? ri : 2); if (y > best) { best = y; ser = (bw && !ch ? "poids de corps" : (bw && ch > 0 ? "+" : "") + fmt(ch, 2) + " kg") + " × " + fmt(toNum(r.r)) + (ri !== null ? ", RIR " + fmt(ri) : ""); } });
    if (!best) return;
    var c = idx[key] || (idx[key] = { key: key, name: name, order: order, byDate: {} }), prev = c.byDate[s.date];
    if (!prev || best > prev.y) c.byDate[s.date] = { x: s.date, y: best, hollow: hollow, ser: ser };
  }
  valuesOf(D.seances).forEach(function (s) {
    if ((!s.sets && !s.remp) || !forceOk(s)) return;
    if (s.sets) (s.liste || []).forEach(function (it) { var c = CAT[it.k]; if (c && !c.time && s.sets[it.u]) add("cat:" + c.k, c.n, CAT_ORDER[c.k], c.bw, c.bwf, s, rowsOk(s.sets[it.u]), s.type === LIBRE ? true : "plus"); });
    if (s.type === LIBRE) return;
    keysOf(s.remp).forEach(function (exId) { var r = s.remp[exId], rk = rempCat(r), c = CAT[rk]; if (c && !c.time && r.sets) add("cat:" + rk, c.n, CAT_ORDER[rk], c.bw, c.bwf, s, rowsOk(r.sets), false); });
    keysOf(s.sets).forEach(function (exId) {
      var e = progEx(s, exId); if (!e) return;
      if (e.cat && CAT[e.cat]) add("cat:" + e.cat, CAT[e.cat].n, CAT_ORDER[e.cat], e.bw, CAT[e.cat].bwf, s, rowsOk(s.sets[exId]), false);
      else if (P && s.programme === P.id) add("ex:" + exId, progName(exId, e.name), 100 + progOrder(exId), e.bw, 1, s, rowsOk(s.sets[exId]), false);
    });
  });
  keysOf(idx).forEach(function (k) { idx[k].pts = keysOf(idx[k].byDate).sort().map(function (d) { return idx[k].byDate[d]; }); });
  return idx;
}
function curveKeyOf(e) { var c = exCat(e); return c ? "cat:" + c : "ex:" + e.id; }
function curveName(k, idx) {
  if (idx[k]) return idx[k].name;
  if (k.indexOf("cat:") === 0) return CAT[k.slice(4)] ? CAT[k.slice(4)].n : null;
  var id = k.slice(3), n = progName(id, null); return n;
}
function selectedCurves() {
  if (D.vue && D.vue.courbes) {
    var seen = [];
    D.vue.courbes.forEach(function (k) {
      if (k.indexOf("ex:") === 0 && P) keysOf(P.sessions).forEach(function (sk) { var s = P.sessions[sk]; if (s.kind === "muscu") s.ex.forEach(function (e) { if (e.id === k.slice(3)) k = curveKeyOf(e); }); });
      if (seen.indexOf(k) < 0) seen.push(k);
    });
    return seen;
  }
  var out = [];
  if (P) keysOf(P.sessions).forEach(function (k) { var s = P.sessions[k]; if (s.kind === "muscu") s.ex.forEach(function (e) { var key = curveKeyOf(e); if (e.suivi && out.indexOf(key) < 0) out.push(key); }); });
  if (!out.length) { var idx = curveIndex(); out = keysOf(idx).sort(function (a, b) { return idx[b].pts.length - idx[a].pts.length || idx[a].order - idx[b].order; }).slice(0, 3); }
  return out.slice(0, 4);
}
function signed(v, d) { return (v > 0 ? "+" : v < 0 ? "−" : "") + fmt(Math.abs(v), d); }
var CB_CLS = ["k-plate", "k-ink", "k-steel", "k-c4"];
/* Exercices affichés : une ligne par courbe (couleur, 1RM, évolution depuis la première séance) ; toute ligne ouvre le menu */
function courbeLignes(idx, sel) {
  return '<div class="cb-l">' + sel.map(function (k, i) {
    var p = idx[k] ? idx[k].pts : [], last = p.length ? p[p.length - 1].y : null;
    return '<button type="button" class="cb-r" data-act="cbmenu" data-k="' + esc(k) + '"><i class="' + CB_CLS[i] + '"></i><span class="grow">' + esc(curveName(k, idx)) + '</span><span class="cb-v">' + (p.length ? "<b>" + fmt(last) + ' kg</b><span class="small muted">' + signed((last / p[0].y - 1) * 100, 1) + " %</span>" : '<span class="small muted">pas encore noté</span>') + "</span></button>";
  }).join("") + '<button type="button" class="cb-r cb-plus" data-act="cbmenu">' + (!sel.length ? "Choisir des exercices" : sel.length < 4 ? "Ajouter ou changer un exercice" : "Changer les exercices") + "</button></div>";
}
/* Menu à cocher : seulement les exercices déjà notés, 4 au plus. vise = exercice à montrer en premier */
function courbeMenu(vise) {
  var idx = curveIndex(), sel = selectedCurves().filter(function (k) { return curveName(k, idx); }), avail = keysOf(idx).sort(function (a, b) { return idx[a].order - idx[b].order || (idx[a].name < idx[b].name ? -1 : 1); });
  sel.forEach(function (k) { if (avail.indexOf(k) < 0) avail.push(k); });
  function row(k) { var on = sel.indexOf(k) >= 0, c = k.indexOf("cat:") === 0 ? k.slice(4) : null; return '<button type="button" role="checkbox" aria-checked="' + on + '" class="pk" data-sh="k" data-k="' + esc(k) + '"' + (!on && sel.length >= 4 ? " disabled" : "") + ">" + (c && CAT[c] ? pictoSvg(c) : "<span></span>") + '<span class="nm">' + esc(curveName(k, idx)) + '</span><span class="cb-box" aria-hidden="true"></span></button>'; }
  function draw() {
    var h = '<div class="exm-hd"><h2 id="dlg-t">Exercices affichés</h2><span class="small muted" role="status">' + sel.length + " sur 4</span></div>" + (sel.length >= 4 ? '<p class="small muted">4 au plus : décoche un exercice pour en choisir un autre.</p>' : "") + '<div class="cb-list">', vus = {};
    FAMILLES.forEach(function (f) { var l = []; f[1].forEach(function (g) { g[1].forEach(function (c) { var k = "cat:" + c; if (avail.indexOf(k) >= 0 && !vus[k]) { vus[k] = 1; l.push(k); } }); }); if (l.length) h += '<h3 class="exm-sec">' + esc(f[0]) + "</h3>" + l.map(row).join(""); });
    var rest = avail.filter(function (k) { return !vus[k]; }); if (rest.length) h += '<h3 class="exm-sec">Autres</h3>' + rest.map(row).join("");
    return h + '</div><div class="row cb-ok"><button type="button" class="btn primary" data-sh="ok">Afficher</button><button type="button" class="btn" data-sh="x">Annuler</button></div>';
  }
  function trouve(back, k) { return Array.prototype.filter.call(back.querySelectorAll('[data-sh="k"]'), function (b) { return b.dataset.k === k; })[0]; }
  openSheet(draw(), function (b, close, back) {
    if (b.dataset.sh === "x") return close();
    if (b.dataset.sh === "ok") { close(); D.vue.courbes = sel; persist(); render(); return; }
    var k = b.dataset.k, i = sel.indexOf(k), y = back.querySelector(".cb-list").scrollTop; if (i >= 0) sel.splice(i, 1); else sel.push(k);
    back.querySelector(".dialog").innerHTML = draw(); back.querySelector(".cb-list").scrollTop = y;
    var t = trouve(back, k); if (t) t.focus({ preventScroll: true });
  }, true);
  var v = vise && trouve(document.getElementById("dialog"), vise); if (v) { v.scrollIntoView({ block: "center" }); v.focus({ preventScroll: true }); }
}
function forceSheet() {
  var idx = curveIndex(), sel = selectedCurves().filter(function (k) { return curveName(k, idx); }), mode = D.vue && D.vue.mode === "kg" ? "kg" : "pct";
  var h = '<section class="sheet"><h2>Force estimée (1RM)</h2>';
  if (!keysOf(idx).length) return h + '<p class="small muted">La courbe apparaît après ta première séance notée.</p></section>';
  h += '<div class="scale"><div class="scale-q"><span>Afficher</span></div><div class="seg" role="group"><button type="button" data-act="courbemode" data-v="pct" aria-pressed="' + (mode === "pct") + '">Évolution en %</button><button type="button" data-act="courbemode" data-v="kg" aria-pressed="' + (mode === "kg") + '">En kg</button></div></div>';
  var classes = ["s-plate", "s-ink", "s-steel", "s-c4"];
  var series = sel.map(function (k, i) {
    var raw = idx[k] ? idx[k].pts : [], base = raw.length ? raw[0].y : 1;
    return { name: curveName(k, idx), cls: classes[i], raw: raw, pts: mode === "pct" ? raw.map(function (p) { return { x: p.x, y: (p.y / base - 1) * 100, hollow: p.hollow }; }) : raw };
  });
  if (!sel.length) h += '<p class="small muted">Aucun exercice affiché pour l\'instant.</p>';
  else if (!series.some(function (s) { return s.pts.length; })) h += '<p class="small muted">Pas encore de séance notée sur ces exercices.</p>';
  else {
    h += chart(series.map(function (s) { return { pts: s.pts, cls: s.cls, dots: true, line: true, inf: function (p, i) { var q = s.raw[i]; return [s.name, fmt(q.y) + " kg", signed((q.y / s.raw[0].y - 1) * 100, 1) + " %", fmtShort(q.x) + " · " + q.ser + (q.hollow ? q.hollow === "plus" ? " · en plus" : " · séance libre" : "")]; } }; }), mode === "pct" ? { unit: "%", ref: [{ y: 0, label: "départ" }], tick: function (v) { return signed(v, 0) + "\u00a0%"; } } : { unit: "kg" });
    if (series.some(function (s) { return s.pts.some(function (p) { return p.hollow; }); })) h += '<div class="legend"><span class="mk"><svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><circle cx="6" cy="6" r="4.5" fill="currentColor"/></svg>à la salle</span><span class="mk"><svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><circle cx="6" cy="6" r="4" fill="none" stroke="currentColor" stroke-width="2"/></svg>' + (series.some(function (s) { return s.pts.some(function (p) { return p.hollow === "plus"; }); }) ? "séance libre ou exercice en plus, souvent fait fatigué" : "séance libre") + '</span></div>';
  }
  h += courbeLignes(idx, sel);
  return h + '<p class="tiny muted">Calcul : charge × (1 + (reps + RIR) ÷ 30), meilleure série de chaque séance. Pour les tractions et les dips, le poids de corps est compris (les deux tiers pour les pompes). En %, chaque courbe part de ta première séance sur l\'exercice. Les exercices au temps et les «\u00a0autres exercices\u00a0» ne sont pas suivis ici.</p></section>';
}
function niceStep(raw) { var p = Math.pow(10, Math.floor(Math.log10(raw || 1))), n = raw / p; return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p; }
/* Largeur réelle du dessin : 1 unité = 1 pixel, pour que les chiffres des axes restent lisibles */
function fmtJour(d) { return parse(d).toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short" }); }
/* ---------- Toucher une courbe : bulle avec les données de la seule série touchée ----------
   data-gr = [{ n: série, l: ligne ou points seuls, c: classe, p: [[x, y, nom, valeur, écart, détail], …] }] */
var GR = null; /* geste en cours : { svg, d, x, y, n: série suivie, id, glisse } */
function grDist(s, x, y) {
  var m = Infinity;
  s.p.forEach(function (p, i) {
    m = Math.min(m, Math.hypot(p[0] - x, p[1] - y));
    var q = s.l && s.p[i + 1]; if (!q || x < p[0] || x > q[0] || q[0] === p[0]) return;
    var pente = (q[1] - p[1]) / (q[0] - p[0]); m = Math.min(m, Math.abs(p[1] + (x - p[0]) * pente - y) / Math.hypot(1, pente));
  });
  return m;
}
/* Série la plus proche du doigt. Retoucher au même endroit passe à la courbe voisine si plusieurs se superposent. */
function grChoix(d, x, y, avant) {
  var l = d.map(function (s) { return { n: s.n, m: grDist(s, x, y) }; }).sort(function (a, b) { return a.m - b.m; }); if (!l.length) return null;
  if (avant && Math.hypot(avant.x - x, avant.y - y) < 18) { var pr = l.filter(function (o) { return o.m <= l[0].m + 14; }).map(function (o) { return o.n; }).sort(), k = pr.indexOf(avant.n); if (k >= 0 && pr.length > 1) return pr[(k + 1) % pr.length]; }
  return l[0].n;
}
function grEfface(sauf) {
  Array.prototype.forEach.call(document.querySelectorAll(".gr-w.on"), function (w) {
    if (w === sauf) return;
    w.classList.remove("on"); Array.prototype.forEach.call(w.querySelectorAll(".gr-bul, .curs"), function (e) { e.remove(); }); Array.prototype.forEach.call(w.querySelectorAll("g.vu"), function (g) { g.classList.remove("vu"); });
  });
}
function grMontre(svg, d, n, x) {
  var s = d.filter(function (o) { return o.n === n; })[0], w = svg.parentNode, best = null; if (!s) return;
  s.p.forEach(function (p) { if (!best || Math.abs(p[0] - x) < Math.abs(best[0] - x)) best = p; }); if (!best) return;
  grEfface(w); w.classList.add("on");
  Array.prototype.forEach.call(svg.querySelectorAll("g[data-s]"), function (g) { g.classList.toggle("vu", Number(g.dataset.s) === n); });
  var c = svg.querySelector(".curs"); if (!c) { c = document.createElementNS("http://www.w3.org/2000/svg", "g"); c.setAttribute("class", "curs"); svg.appendChild(c); }
  var vb = svg.viewBox.baseVal;
  c.innerHTML = '<line x1="' + best[0] + '" x2="' + best[0] + '" y1="0" y2="' + (vb.height - 24) + '"/><circle class="' + s.c + '" cx="' + best[0] + '" cy="' + best[1] + '" r="6.5"/>';
  var b = w.querySelector(".gr-bul"); if (!b) { b = document.createElement("div"); b.className = "gr-bul"; b.setAttribute("role", "status"); w.appendChild(b); }
  b.innerHTML = "<span>" + esc(best[2]) + "</span><b>" + esc(best[3]) + (best[4] ? "<em>" + esc(best[4]) + "</em>" : "") + "</b><small>" + esc(best[5]) + "</small>";
  /* en haut du cadre, ou juste au-dessus du point quand il est haut ; sans sortir des bords */
  var k = w.clientWidth / vb.width;
  b.style.left = Math.max(0, Math.min(w.clientWidth - b.offsetWidth, best[0] * k - b.offsetWidth / 2)) + "px";
  var haut = Math.min((best[1] - 14) * k - b.offsetHeight, 0); b.style.top = haut + "px";
  c.firstChild.setAttribute("y1", Math.max(0, (haut + b.offsetHeight) / k)); /* le trait part du bas de la bulle */
}
function grPos(ev, svg) { var r = svg.getBoundingClientRect(), vb = svg.viewBox.baseVal; return { x: (ev.clientX - r.left) / r.width * vb.width, y: (ev.clientY - r.top) / r.height * vb.height }; }
function chartW() { return Math.max(260, Math.min(600, app.clientWidth || 390) - 74); }
function chart(series, opt) {
  var W = chartW(), H = 165, L = opt.tick ? 46 : 34, R = 8, T = 12, B = 24, tick = opt.tick || function (v) { return fmt(v); };
  var pts = []; series.forEach(function (s) { pts = pts.concat(s.pts); });
  var ys = pts.map(function (p) { return p.y; }).concat((opt.ref || []).map(function (r) { return r.y; }));
  var x0 = P ? P.debut : null, x1 = P ? lastDay() : null;
  pts.forEach(function (p) { if (!x0 || p.x < x0) x0 = p.x; if (!x1 || p.x > x1) x1 = p.x; });
  if (x0 === x1) x1 = addDays(x0, 7);
  var y0 = Math.min.apply(null, ys), y1 = Math.max.apply(null, ys), padY = Math.max(1, (y1 - y0) * 0.15);
  y0 = Math.floor(y0 - padY); y1 = Math.ceil(y1 + padY);
  var span = diffDays(x1, x0) || 1;
  function X(x) { return L + diffDays(x, x0) / span * (W - L - R); }
  function Y(y) { return T + (1 - (y - y0) / (y1 - y0)) * (H - T - B); }
  var g = "", step = Math.max(niceStep((y1 - y0) / 5), opt.minStep || 0);
  for (var v = Math.ceil(y0 / step) * step; v <= y1; v += step) g += '<line class="grid" x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(v) + '" y2="' + Y(v) + '"/><text class="lbl" x="' + (L - 6) + '" y="' + (Y(v) + 4) + '" text-anchor="end">' + esc(tick(v)) + "</text>";
  if (P && x0 >= P.debut && x1 <= lastDay()) { var pas = Math.ceil(28 / Math.max(1, X(addDays(x0, 7)) - X(x0))); for (var w = 1; w <= P.semaines; w += pas) { var d = mondayOf(w); if (d >= x0 && d <= x1) g += '<text class="lbl" x="' + X(d) + '" y="' + (H - 8) + '" text-anchor="middle">S' + w + "</text>"; } }
  else [x0, addDays(x0, Math.round(span / 2)), x1].forEach(function (d, k) { g += '<text class="lbl" x="' + X(d) + '" y="' + (H - 8) + '" text-anchor="' + (k === 0 ? "start" : k === 2 ? "end" : "middle") + '">' + esc(fmtShort(d)) + "</text>"; });
  (opt.ref || []).forEach(function (r) { if (r.y >= y0 && r.y <= y1) g += '<line class="ref" x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(r.y) + '" y2="' + Y(r.y) + '"/><text class="lbl" x="' + (W - R) + '" y="' + (Y(r.y) - 6) + '" text-anchor="end">' + esc(r.label) + "</text>"; });
  var inf = [];
  series.forEach(function (s, n) {
    g += '<g data-s="' + n + '">';
    if (s.inf) inf.push({ n: n, l: s.line ? 1 : 0, c: s.cls, p: s.pts.map(function (p, i) { return [Math.round(X(p.x) * 10) / 10, Math.round(Y(p.y) * 10) / 10].concat(s.inf(p, i)); }) });
    if (s.line && s.pts.length > 1) g += '<polyline class="' + s.cls + '" points="' + s.pts.map(function (p) { return X(p.x) + "," + Y(p.y); }).join(" ") + '"/>';
    if (s.dots) s.pts.forEach(function (p, i) { var last = s.line && i === s.pts.length - 1; g += '<circle class="' + s.cls + (s.soft ? " soft" : "") + (p.hollow ? " hollow" : "") + '" stroke-width="0" cx="' + X(p.x) + '" cy="' + Y(p.y) + '" r="' + (last ? 5 : p.hollow ? 4.5 : s.line ? 3 : 2.6) + '"><title>' + esc(fmtShort(p.x) + " : " + (opt.tick ? tick(Math.round(p.y * 10) / 10) : fmt(p.y, 1)) + " " + opt.unit + (p.hollow ? ", séance libre" : "")) + "</title></circle>"; });
    g += "</g>";
  });
  return '<div class="gr-w"><svg class="chart" data-gr="' + esc(JSON.stringify(inf)) + '" viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="Évolution en ' + opt.unit + '">' + g + "</svg></div>";
}

/* ---------- Réglages ---------- */
var RUBS = [
  { g: "Programme", k: "prog", t: "Mon programme" }, { k: "creer", t: "Créer un programme", d: "Musculation, course ou mixte" },
  { g: "Affichage", k: "apparence" },
  { g: "Entraînement", k: "planning", t: "Planning de la semaine", d: "" },
  { k: "profil", t: "Profil et alertes", d: "Fréquence cardiaque, disciplines, alertes de surmenage" },
  { g: "Données", k: "sauv", t: "Sauvegarde", d: "Exporter ou restaurer" }, { k: "ecran", t: "Écran d'accueil", d: "Installer l'application" },
  { k: "donnees", t: "Tes données", d: "Ce qui reste sur ce téléphone" }, { k: "effacer", t: "Tout effacer", d: "Supprime tout sur ce téléphone", cls: "danger" }
];
function rubOf(k) { return RUBS.filter(function (r) { return r.k === k && r.t; })[0]; }
function noH2(html) { return html.replace(/<h2>[^<]*<\/h2>/, ""); }
function reglProg() {
  var h = '<section class="sheet">';
  if (P) h += '<p class="small">' + esc(P.athlete ? P.athlete + ", " : "") + esc(P.titre || "") + ", du " + esc(fmtLong(P.debut)) + " au " + esc(fmtLong(lastDay())) + (todayStr() > lastDay() ? ". Bloc terminé : tu es en séances libres en attendant le suivant." : ".") + "</p>";
  else h += '<p class="small">Aucun programme installé : tu fais des séances libres. Si un coach t\'envoie un programme, colle son lien ci-dessous ; ton historique est conservé.</p>';
  if (P && D.liens[P.id]) h += '<div class="row"><button type="button" class="btn" data-act="copylink">Copier mon lien personnel</button></div><p class="small muted">Utile pour installer le programme dans l\'application d\'écran d\'accueil, ou sur un autre téléphone. Ne le partage pas : il contient ton programme.</p>';
  h += compSheet();
  if (P && P.src && !P.run && P.src.type !== "mixte") h += objSheet();
  if (P && P.src) h += '<div class="row"><button type="button" class="btn" data-act="edmodify">Modifier les séances</button><button type="button" class="btn" data-act="mylink">Copier le lien de ce programme</button></div>';
  h += '<div class="hr"></div>';
  var others = keysOf(D.programmes).filter(function (k) { return !P || k !== P.id; });
  if (others.length) h += '<div class="scale"><div class="scale-q"><span>Autres programmes sur ce téléphone</span></div><div class="row">' + others.map(function (k) { return '<button type="button" class="btn small" data-act="switchprog" data-id="' + esc(k) + '">' + esc(D.programmes[k].titre || k) + "</button>"; }).join("") + "</div></div>";
  h += '<label class="field" for="code-in"><span>' + (P ? "Nouveau programme envoyé par ton coach : colle le lien" : "Programme envoyé par ton coach : colle le lien") + '</span><textarea id="code-in" placeholder="https://…#p=1.…"></textarea></label><div class="row"><button type="button" class="btn" data-act="paste-install">Installer ce programme</button></div><p class="small muted">Tes séances déjà notées sont conservées.</p></section>';
  return h;
}
function reglCreer() {
  var h = '<section class="sheet"><p class="small muted">Compose tes séances, place-les dans la semaine et choisis la durée du bloc. Il s\'installe comme un programme reçu par lien ; tes séances déjà notées sont conservées.</p>' +
    '<div class="stack-btns"><button type="button" class="btn primary wide" data-act="edstart">Créer un programme</button>' + (P ? '<button type="button" class="btn wide" data-act="edcopy">Copier ce programme pour le modifier</button>' : "") + "</div>";
  var drafts = valuesOf(D.brouillons || {}).sort(function (a, b) { return (b.maj || "") < (a.maj || "") ? -1 : 1; });
  if (drafts.length) h += '<div class="section"><h3>Mes programmes en préparation</h3>' + drafts.map(function (d) {
    var nm = d.seances.filter(function (s) { return s.kind === "muscu"; }).length;
    return '<div class="log-item"><div class="row"><b>' + esc(d.nom || "Mon programme") + '</b><span class="small muted">' + esc((d.pid ? "modification en cours" : "brouillon") + " · " + (Math.round(toNum(d.semaines)) || 6) + " semaines") + '</span></div><div class="row"><span class="small muted grow">' + esc((MATS.filter(function (m) { return m.v === d.mat; })[0] || { l: "" }).l + (nm ? ", " + nm + " séance" + (nm > 1 ? "s" : "") + " de musculation" : "")) + '</span><button type="button" class="linkbtn" data-act="edresume" data-id="' + esc(d.id) + '">Reprendre</button><button type="button" class="linkbtn" data-act="edrm" data-id="' + esc(d.id) + '">Supprimer</button></div></div>';
  }).join("") + "</div>";
  return h + "</section>";
}
function rubBody(k) {
  switch (k) {
    case "prog": return reglProg();
    case "creer": return reglCreer();
    case "planning": return planSheetReglage();
    case "profil": return '<h3 class="rub-h">Profil cardio</h3>' + noH2(profilSheet()) + '<h3 class="rub-h">Disciplines</h3>' + noH2(sportsSheet()) + '<h3 class="rub-h">Alertes de surmenage</h3>' + noH2(alertesSheet());
    case "disc": return noH2(sportsSheet());
    case "alertes": return noH2(alertesSheet());
    case "sauv": return '<p class="small">Tes données ne sont que sur ce téléphone. Exporte une sauvegarde régulièrement, par exemple chaque dimanche, et garde-la dans Fichiers ou envoie-la-toi.</p>' + sauvReglage() +
      '<div class="row"><button type="button" class="btn primary" data-act="export">Exporter mes données</button></div><div class="scale"><div class="scale-q"><span>Me rappeler de sauvegarder</span></div><div class="seg" role="group">' + [[7, "7 jours"], [14, "14 jours"], [0, "Jamais"]].map(function (x) { return '<button type="button" data-act="sauvfreq" data-v="' + x[0] + '" aria-pressed="' + (sauvEtat().freq === x[0]) + '">' + x[1] + "</button>"; }).join("") + '</div></div>' +
      '<label class="field" for="file-prog"><span>Restaurer une sauvegarde ou importer un fichier de programme</span><input type="file" id="file-prog" accept=".json,application/json" data-act="import-file"></label>';
    case "ecran": return noH2(installHelp()) + (isStandalone ? '<p class="small muted">C\'est déjà fait : tu utilises l\'application installée.</p>' : "");
    case "donnees": return noH2(privacyNote());
    case "effacer": return '<p class="small">Supprime le programme et toutes les données de ce téléphone. Exporte une sauvegarde avant si tu veux les garder.</p><div><button type="button" class="btn danger" data-act="wipe">Effacer toutes mes données</button></div>';
  }
  return "";
}

/* ---------- Menu latéral : Réglages dépliables (une rubrique ouverte à la fois) et apparence ---------- */
var THEMES = [{ v: "auto", l: "Automatique" }, { v: "jour", l: "Jour" }, { v: "nuit", l: "Nuit" }];
function themeOf() { var t = D.vue && D.vue.theme; return t === "jour" || t === "nuit" ? t : "auto"; }
function applyTheme() {
  var t = themeOf(), root = document.documentElement;
  if (t === "jour") root.setAttribute("data-theme", "light"); else if (t === "nuit") root.setAttribute("data-theme", "dark"); else root.removeAttribute("data-theme");
  Array.prototype.forEach.call(document.querySelectorAll('meta[name="theme-color"]'), function (m) {
    var dark = /dark/.test(m.getAttribute("media") || "");
    m.setAttribute("content", t === "jour" ? "#f4f5f2" : t === "nuit" ? "#121417" : dark ? "#121417" : "#f4f5f2");
  });
}
function menuHtml() {
  var t = themeOf(), open = rubOf(S.rub) ? S.rub : null;
  var h = '<aside class="drawer" role="dialog" aria-modal="true" aria-labelledby="menu-t"><div class="drawer-head"><h2 id="menu-t">Réglages</h2><button type="button" class="icon-btn" data-m="close" aria-label="Fermer le menu"><svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M3 3l10 10M13 3L3 13"></path></svg></button></div><div class="drawer-body">';
  RUBS.forEach(function (r) {
    if (r.g) h += '<p class="grp">' + esc(r.g) + "</p>";
    if (r.k === "apparence") { h += '<div class="mi-app"><b id="app-t">Apparence</b><div class="seg" role="group" aria-labelledby="app-t">' + THEMES.map(function (x) { return '<button type="button" data-m="theme" data-v="' + x.v + '" aria-pressed="' + (t === x.v) + '">' + x.l + "</button>"; }).join("") + "</div></div>"; return; }
    var d = r.d, op = open === r.k;
    if (r.k === "prog") d = P ? (P.titre || "Programme") + " · lien du coach" : "Coller le lien de ton coach";
    if (r.k === "creer") { var n = keysOf(D.brouillons || {}).length; if (n) d += " · " + n + " en préparation"; }
    if (r.k === "ecran" && isStandalone) d = "Application installée";
    if (r.k === "planning") { d = planMode() === "auto" ? "Le carnet ajuste chaque jour" : "Jours fixes du programme"; if (P && flexTypes()[0]) { var ff = flexOf(flexTypes()[0]); d += " · " + P.sessions[flexTypes()[0]].name.toLowerCase() + " " + ff.fois + " fois"; } }
    h += '<div class="acc' + (op ? " open" : "") + (r.cls ? " " + r.cls : "") + '"><button type="button" class="acc-h" id="acc-' + r.k + '" data-m="acc" data-r="' + r.k + '" aria-expanded="' + op + '"' + (op ? ' aria-controls="accb-' + r.k + '"' : "") + '><span class="tw" aria-hidden="true"></span><span><b>' + esc(r.t) + "</b>" + (op ? "" : '<span class="small">' + esc(d) + "</span>") + "</span></button>" +
      (op ? '<div class="acc-b" id="accb-' + r.k + '" role="region" aria-labelledby="acc-' + r.k + '">' + rubBody(r.k) + "</div>" : "") + "</div>";
  });
  return h + '<p class="ver">Version ' + APP_VERSION + (isStandalone ? ", application installée" : "") + ".</p></div></aside>";
}
function drawerEl() { return document.getElementById("drawer"); }
function fillMenu(keepFocus) {
  var back = drawerEl(), dr = back.querySelector(".drawer"), top = dr ? dr.scrollTop : 0, a = document.activeElement, sel = null;
  if (keepFocus && a && back.contains(a)) {
    var ds = a.dataset || {};
    sel = ds.path ? '[data-path="' + ds.path + '"][data-col="' + (ds.col || "") + '"]' : ds.act ? '[data-act="' + ds.act + '"]' + (ds.v ? '[data-v="' + ds.v + '"]' : "") + (ds.k ? '[data-k="' + ds.k + '"]' : "") : ds.m ? '[data-m="' + ds.m + '"]' + (ds.r ? '[data-r="' + ds.r + '"]' : "") + (ds.v ? '[data-v="' + ds.v + '"]' : "") : null;
  }
  back.innerHTML = menuHtml();
  dr = back.querySelector(".drawer"); dr.scrollTop = top;
  Array.prototype.forEach.call(back.querySelectorAll("[data-w]"), function (el) { el.style.width = Math.min(100, Number(el.dataset.w)) + "%"; });
  if (sel) { var f = back.querySelector(sel); if (f) f.focus({ preventScroll: true }); }
}
function openMenu(rub) {
  var back = drawerEl();
  if (rub !== undefined) S.rub = rub || null;
  S.menuView = S.view; S.menuD = D; S.menuP = P ? P.id : null; S.menuBack = S.view === "editeur" ? S.menuBack : S.view;
  back.hidden = false; S.menuDirty = false; document.body.classList.add("menu-open"); back.classList.add("opening"); clearTimeout(S.menuAnim); S.menuAnim = setTimeout(function () { back.classList.remove("opening"); }, 300); fillMenu(false);
  var target = S.rub && back.querySelector("#acc-" + S.rub);
  if (target) { target.focus(); target.scrollIntoView({ block: "start" }); } else { var c = back.querySelector("[data-m='close']"); if (c) c.focus(); }
}
function closeMenu(focusBtn) {
  var back = drawerEl(); if (back.hidden) return;
  back.hidden = true; back.innerHTML = ""; document.body.classList.remove("menu-open");
  if (focusBtn) { var m = document.getElementById("menu-btn"); if (m) m.focus(); }
}
function typingIn(back) { var a = document.activeElement; return !!(a && back.contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.type !== "file"); }
function syncMenu() {
  var back = drawerEl(), skip = S.noMenuSync; S.noMenuSync = false; if (back.hidden || skip) return;
  if (S.view !== S.menuView || D !== S.menuD || (P ? P.id : null) !== S.menuP) closeMenu(false);
  else if (typingIn(back)) S.menuDirty = true; /* ne pas remplacer le champ en cours de saisie : mise à jour quand on en sort */
  else fillMenu(true);
}
drawerEl().addEventListener("click", function (ev) {
  var back = ev.currentTarget, b = ev.target.closest("[data-m]");
  if (!b) { if (ev.target === back) closeMenu(true); return; }
  if (b.dataset.m === "close") closeMenu(true);
  else if (b.dataset.m === "theme") {
    D.vue = D.vue || {}; if (b.dataset.v === "auto") delete D.vue.theme; else D.vue.theme = b.dataset.v; persist(); applyTheme();
    Array.prototype.forEach.call(back.querySelectorAll("[data-m='theme']"), function (x) { x.setAttribute("aria-pressed", String(x === b)); });
  } else if (b.dataset.m === "acc") {
    S.rub = S.rub === b.dataset.r ? null : b.dataset.r; fillMenu(false);
    var h = back.querySelector("#acc-" + b.dataset.r); if (h) { h.focus({ preventScroll: true }); if (S.rub) h.scrollIntoView({ block: "nearest" }); }
  }
});
document.addEventListener("keydown", function (ev) { if (ev.key === "Escape" && !drawerEl().hidden) closeMenu(true); });
drawerEl().addEventListener("focusout", function () {
  setTimeout(function () { var back = drawerEl(); if (S.menuDirty && !back.hidden && !typingIn(back)) { S.menuDirty = false; fillMenu(true); } }, 0);
});

/* ================= Créer mon programme ================= */
/* Modèles vérifiés (Schoenfeld 2017 ; Pelland 2026 ; ACSM 2026) : environ 10 séries fractionnées
   par muscle et par semaine, séances de 1 h 15 au plus, échauffement de 10 min compris.
   L'objectif ne change pas les exercices : répétitions, RIR, repos et, en force, séries d'isolation. */
var ISO_K = ["superman", "hip-thrust", "el-lat", "el-lat-poulie", "ecarte-poulie", "ecarte-poulie-haute", "ecarte-poulie-mi", "ecarte-poulie-basse", "pec-deck", "curl-barre", "curl-halt", "curl-incl", "curl-marteau", "ext-poulie", "ext-tete", "ext-pb-corde", "ext-pb-v", "ext-pb-barre", "ext-pb-inv", "ext-pb-1b", "ext-pb-1b-nu", "ext-pt-corde", "ext-pt-barre", "ext-pt-1b", "ext-katana", "kickback-poulie", "ext-croisee", "ext-banc-poulie", "ext-halt", "face-pull", "leg-curl", "leg-curl-assis", "leg-curl-allonge", "mollets", "oiseau", "gainage", "gainage-lat", "releve"];
var UNI_K = ["row-1b", "fente-bulg"];
var MATS = [{ v: "salle", l: "Salle complète" }, { v: "halt", l: "Haltères et banc" }, { v: "street", l: "Street workout" }, { v: "corps", l: "Sans matériel" }];
var OBJS = [
  { v: "muscle", l: "Prise de muscle", d: "Le choix par défaut : des séries de 6 à 20 répétitions, proches de l'échec.", h: "6–10 rép. sur les principaux · repos 2 à 3 min" },
  { v: "force", l: "Force", d: "Charges lourdes sur les exercices principaux, un peu moins d'isolation.", h: "3–6 rép. sur les principaux · repos 3 min" },
  { v: "mixte", l: "Force et muscle", d: "Lourd sur les deux premiers exercices de chaque séance, le reste comme en prise de muscle.", h: "4–6 rép., puis 8–20 rép. · repos 2 à 3 min" },
  { v: "endurance", l: "Endurance musculaire", d: "Séries longues et repos courts : des séances plus courtes.", h: "15–30 rép. · repos 30 à 45 s" }];
var ORGS = [
  { v: "fb", l: "Full body, 3 jours", d: "Tout le corps à chaque séance, chaque muscle 3 fois par semaine.", jours: [0, 2, 4] },
  { v: "hb", l: "Haut / bas, 4 jours", d: "Deux séances haut du corps, deux séances jambes.", jours: [0, 1, 3, 4] },
  { v: "ppl", l: "Push / pull / legs, 3 jours", d: "Poussée, tirage, jambes : chaque muscle une fois, plus de séries par séance.", jours: [0, 2, 4] }];
var ROLES = { principal: "principal", secondaire: "secondaire", iso: "isolation" };
function X(k, s, r, note, zero) { var o = { k: k, s: s, r: r }; if (note) o.note = note; if (zero) o.zero = true; return o; }
var VIDE = "À vide (0 kg) au début ; ajoute une charge quand le haut de la fourchette devient facile.";
var CHAISE = "À vide, le haut du dos appuyé sur une chaise ou un banc.";
function XE(k, s, r) { var o = X(k, s, r, VAR_NOTE[k]); o.ech = true; return o; }
var CORPS = [["Renforcement A", [XE("squat-pdc", 3, "10–20"), XE("pompes-genoux", 3, "6–20"), XE("pont", 3, "10–20"), X("superman", 2, "10–15"), X("gainage", 2, "20–45 s")]],
  ["Renforcement B", [XE("fentes-arr", 3, "8–15 par jambe"), XE("pompes-genoux", 3, "6–20"), X("chaise", 2, "30–60 s"), X("gainage-lat", 2, "15–30 s", "Durée pour chaque côté."), X("crunch", 2, "10–20")]]];
var MODELES = {
  salle: {
    fb: [["Full body A", [X("squat", 3, "6–10"), X("dc-barre", 4, "6–10"), X("tirage-vert-large", 4, "8–12"), X("sdtr-barre", 3, "8–10"), X("el-lat", 3, "12–15"), X("curl-halt", 2, "10–15"), X("ext-pb-barre", 2, "10–15")]],
      ["Full body B", [X("hack-squat", 4, "8–12"), X("dm-halt", 3, "8–12"), X("row-barre", 3, "8–12"), X("leg-curl", 4, "10–15"), X("ecarte-poulie-mi", 3, "12–15"), X("curl-incl", 3, "10–15"), X("mollets", 3, "10–15")]],
      ["Full body C", [X("fente-bulg", 3, "8–12"), X("di-halt", 3, "8–12"), X("tractions", 3, "6–10"), X("sdtr-halt", 3, "8–12"), X("el-lat-poulie", 2, "12–15"), X("ext-pt-corde", 3, "10–15"), X("mollets", 3, "10–15"), X("gainage", 2, "30–60 s")]]],
    hb: [["Haut 1", [X("dc-barre", 4, "6–8"), X("row-barre", 3, "6–10"), X("dm-halt", 2, "8–12"), X("tirage-vert-large", 3, "8–12"), X("el-lat", 3, "12–15"), X("curl-barre", 2, "8–12"), X("ext-pb-barre", 2, "10–15")]],
      ["Bas 1", [X("squat", 3, "6–8"), X("sdtr-barre", 3, "8–10"), X("fente-bulg", 2, "8–12"), X("leg-curl", 2, "10–15"), X("mollets", 3, "10–15"), X("gainage", 2, "30–60 s")]],
      ["Haut 2", [X("di-halt", 3, "8–12"), X("tractions", 3, "6–10"), X("dips", 3, "8–12"), X("tirage-horiz-serre", 3, "10–12"), X("el-lat-poulie", 3, "12–15"), X("curl-incl", 2, "10–15"), X("ext-pt-corde", 2, "10–15")]],
      ["Bas 2", [X("hack-squat", 3, "8–12"), X("leg-curl", 3, "10–15"), X("sdtr-halt", 2, "8–12"), X("fente-bulg", 2, "10–15"), X("mollets", 3, "10–15"), X("gainage-lat", 2, "30–45 s")]]],
    ppl: [["Push", [X("dc-barre", 4, "6–10"), X("di-halt", 4, "8–12"), X("ecarte-poulie-mi", 2, "12–15"), X("dm-halt", 2, "8–12"), X("el-lat", 4, "12–15"), X("ext-pb-barre", 3, "10–15"), X("ext-pt-corde", 2, "10–15"), X("mollets", 3, "10–15")]],
      ["Pull", [X("tractions", 4, "6–10"), X("row-barre", 3, "8–12"), X("tirage-horiz-serre", 3, "10–12"), X("face-pull", 2, "15–20"), X("curl-barre", 3, "8–12"), X("curl-incl", 3, "10–15"), X("mollets", 3, "10–15"), X("gainage", 2, "30–60 s")]],
      ["Legs", [X("squat", 4, "6–10"), X("hack-squat", 3, "8–12"), X("fente-bulg", 2, "8–12"), X("sdt-conv", 3, "5–8"), X("leg-curl", 4, "10–15"), X("sdtr-halt", 3, "8–12")]]] },
  halt: {
    fb: [["Full body A", [X("squat-halt", 4, "8–15"), X("dc-halt", 4, "8–12"), X("row-1b", 4, "8–12"), X("sdtr-halt", 3, "8–12"), X("el-lat", 2, "12–20"), X("curl-halt", 2, "10–15")]],
      ["Full body B", [X("fentes", 3, "10–15"), X("dm-halt", 3, "8–12"), X("row-1b", 3, "10–15"), X("sdtr-halt", 4, "8–12"), X("ext-halt", 2, "10–15"), X("mollets", 4, "12–20")]],
      ["Full body C", [X("squat-halt", 3, "10–15"), X("di-halt", 3, "8–12"), X("pompes", 3, "8–20"), X("row-1b", 3, "8–12"), X("sdtr-halt", 3, "10–15"), X("curl-incl", 3, "10–15"), X("ext-halt", 2, "10–15")]]],
    hb: [["Haut 1", [X("dc-halt", 4, "6–10"), X("row-1b", 5, "8–12"), X("dm-halt", 3, "8–12"), X("el-lat", 3, "12–20"), X("curl-halt", 3, "8–12"), X("ext-halt", 2, "10–15")]],
      ["Bas 1", [X("squat-halt", 3, "8–15"), X("sdtr-halt", 4, "8–12"), X("fente-bulg", 3, "8–12"), X("mollets", 3, "12–20"), X("gainage", 2, "30–60 s")]],
      ["Haut 2", [X("di-halt", 3, "8–12"), X("row-1b", 5, "8–15"), X("pompes", 3, "8–20"), X("oiseau", 3, "12–20"), X("curl-incl", 3, "10–15"), X("ext-halt", 3, "10–15")]],
      ["Bas 2", [X("fentes", 3, "10–15"), X("sdtr-halt", 4, "10–15"), X("hip-thrust", 4, "10–20"), X("squat-halt", 2, "12–20"), X("mollets", 3, "12–20"), X("gainage-lat", 2, "30–45 s")]]],
    ppl: [["Push", [X("dc-halt", 4, "6–10"), X("di-halt", 3, "8–12"), X("pompes", 3, "8–20"), X("dm-halt", 2, "8–12"), X("el-lat", 4, "12–20"), X("ext-halt", 4, "10–15"), X("mollets", 3, "12–20")]],
      ["Pull", [X("row-1b", 5, "6–10", "Version lourde."), X("row-1b", 5, "12–15", "Version légère."), X("oiseau", 3, "12–20"), X("curl-halt", 3, "8–12"), X("curl-incl", 2, "10–15"), X("hip-thrust", 3, "10–20")]],
      ["Legs", [X("squat-halt", 4, "8–15"), X("fente-bulg", 3, "8–12"), X("fentes", 3, "10–15"), X("sdtr-halt", 4, "8–12", "Version lourde."), X("sdtr-halt", 3, "12–15", "Version légère."), X("hip-thrust", 3, "10–20")]]] },
  street: {
    fb: [["Full body A", [X("tractions", 3, "5–12"), X("dips", 3, "6–15"), X("squat", 3, "15–30", VIDE, true), X("row-inv", 3, "8–15"), X("superman", 3, "10–15"), X("releve", 2, "8–15")]],
      ["Full body B", [X("tractions-supi", 4, "5–12"), X("pompes", 4, "10–25"), X("fente-bulg", 3, "10–20 par jambe", VIDE, true), X("hip-thrust", 4, "15–25", CHAISE, true), X("pompes-serrees", 3, "8–20"), X("mollets", 3, "15–25", VIDE, true)]],
      ["Full body C", [X("tractions", 3, "5–12"), X("dips", 3, "6–15"), X("fentes", 4, "10–20 par jambe", VIDE, true), X("row-inv", 2, "8–15"), X("superman", 3, "10–15"), X("pompes-serrees", 2, "8–20"), X("mollets", 2, "15–25", VIDE, true)]]],
    hb: [["Haut 1", [X("tractions", 4, "5–12"), X("dips", 4, "6–15"), X("row-inv", 3, "8–15"), X("pompes-serrees", 3, "8–20")]],
      ["Bas 1", [X("squat", 3, "15–30", VIDE, true), X("superman", 3, "10–15"), X("fente-bulg", 3, "10–20 par jambe", VIDE, true), X("hip-thrust", 3, "15–25", CHAISE, true), X("mollets", 3, "15–25", VIDE, true), X("releve", 2, "8–15")]],
      ["Haut 2", [X("tractions-supi", 5, "5–12"), X("pompes", 4, "10–25"), X("row-inv", 3, "8–15"), X("dips", 2, "6–15"), X("pompes-serrees", 2, "8–20")]],
      ["Bas 2", [X("fentes", 3, "10–20 par jambe", VIDE, true), X("superman", 3, "10–15"), X("squat", 2, "15–30", VIDE, true), X("hip-thrust", 3, "15–25", CHAISE, true), X("mollets", 3, "15–25", VIDE, true), X("gainage", 2, "30–60 s")]]] },
  corps: { fb: CORPS }
};
function objOk(mat, obj) { return mat !== "street" || obj === "muscle" || obj === "endurance"; }
function orgOk(mat, org) { return !(mat === "street" && org === "ppl"); }
function objLabel(v) { return listLabel(OBJS.map(function (o) { return { v: o.v, l: o.l }; }), v); }

/* ---------- Rôles, réglages et durée ---------- */
function isTimeR(r) { return / s$/.test(String(r || "")); }
function exIso(x) { return !x.k || ISO_K.indexOf(x.k) >= 0 || !!(CAT[x.k] && CAT[x.k].time); }
function rolesOf(sess) { var n = 0; return sess.ex.map(function (x) { if (x.k && exIso(x)) return "iso"; n++; return n <= 2 ? "principal" : "secondaire"; }); }
function baseOf(x, role) {
  if (x.b) return x.b;
  var t = x.k && CAT[x.k] && CAT[x.k].time;
  return { s: 3, r: t ? "30–60 s" : role === "principal" ? "6–10" : role === "secondaire" ? "8–12" : "10–15" };
}
/* Réglages d'un exercice selon son rôle et l'objectif (tableau « Variantes selon l'objectif ») */
function settingsFor(x, role, obj) {
  var b = baseOf(x, role), t = isTimeR(b.r), pj = / par jambe$/.test(b.r) ? " par jambe" : "", o = { s: b.s, r: b.r };
  function R(r) { return t ? b.r : r + pj; }
  if (obj === "force") {
    if (role === "principal") { o.s = Math.max(3, b.s); o.r = R("3–6"); o.rir = "1–3"; o.rest = "3 min"; }
    else if (role === "secondaire") { o.s = Math.min(b.s, 3); o.r = R("6–8"); o.rir = "2"; o.rest = "2 min 30"; }
    else { o.s = t ? b.s : Math.max(2, Math.ceil(b.s / 2)); o.r = R("8–12"); o.rir = "1–2"; o.rest = "1 min 30"; }
  } else if (obj === "mixte") {
    if (role === "principal") { o.s = Math.max(3, b.s); o.r = R("4–6"); o.rir = "1–3"; o.rest = "3 min"; }
    else if (role === "secondaire") { o.rir = "1–3"; o.rest = "2 min"; }
    else { o.rir = "0–2"; o.rest = "1 min 30"; }
  } else if (obj === "endurance") {
    o.r = R(role === "iso" ? "20–30" : "15–25"); o.rir = "0–2"; o.rest = role === "iso" ? "30 s" : "45 s";
  } else {
    o.rir = role === "iso" ? "0–2" : "1–3"; o.rest = role === "principal" ? "2–3 min" : role === "secondaire" ? "2 min" : "1 min 30";
  }
  if (t) o.rir = "1–2";
  return o;
}
function alignEx(x, role, obj) { var o = settingsFor(x, role, obj); x.s = o.s; x.r = o.r; x.rir = o.rir; x.rest = o.rest; }
function realign(d, sess, all) {
  if (sess.kind !== "muscu") return;
  var rl = rolesOf(sess);
  sess.ex.forEach(function (x, i) { if (all || !x.perso) alignEx(x, rl[i], d.obj); });
}
function nums(s) { return (String(s || "").match(/\d+(?:[.,]\d+)?/g) || []).map(function (n) { return Number(n.replace(",", ".")); }); }
function midOf(s) { var n = nums(s); return n.length ? (n[0] + n[n.length - 1]) / 2 : null; }
function restMin(s) {
  s = String(s || ""); var n = nums(s); if (!n.length) return 2;
  if (/min/.test(s)) { if (/min\s*\d/.test(s)) return n[0] + n[1] / 60; return (n[0] + n[n.length - 1]) / 2; }
  if (/s\b|s$/.test(s)) return midOf(s) / 60;
  return midOf(s);
}
function workMin(r) { if (isTimeR(r)) return 0.75; var m = midOf(r); if (m === null) return 0.75; return m <= 5 ? 0.5 : m <= 7 ? 0.6 : m <= 15 ? 0.75 : 1; }
function exDur(x, s) { var n = s === undefined ? toNum(x.s) || 0 : s; return n * (workMin(x.r) * (UNI_K.indexOf(x.k) >= 0 ? 2 : 1) + restMin(x.rest)); }
function sessDur(sess, sets) { if (sess.kind !== "muscu") return sess.kind === "cardio" ? cardioMin(sess) : toNum(sess.duree); return Math.round((10 + sess.ex.reduce(function (a, x, i) { return a + exDur(x, sets ? sets[i] : undefined); }, 0)) / 5) * 5; }
function sessSets(sess) { return sess.ex.reduce(function (a, x) { return a + (toNum(x.s) || 0); }, 0); }
function exMu(x) { return (x.k && CAT[x.k] && CAT[x.k].mu) || x.mu || {}; }
function sessVol(sess) {
  var v = {}; MUSCLES.forEach(function (m) { v[m[0]] = 0; });
  if (sess.kind === "muscu") sess.ex.forEach(function (x) { var mu = exMu(x), n = toNum(x.s) || 0; keysOf(mu).forEach(function (m) { if (v[m] !== undefined) v[m] += n * mu[m]; }); });
  return v;
}
function exName(x) { return x.k && CAT[x.k] ? CAT[x.k].n : x.n || "Exercice"; }
function cardioMin(sess) {
  if (sess.ctype === "fractionne") return fmtMinutes(Object.assign({ mode: "temps" }, sess.fr || {}));
  return toNum(sess.duree);
}
function sessLine(sess) {
  if (sess.plan) return "Course · consigne différente chaque semaine";
  if (sess.kind === "muscu") { var m = sessDur(sess); return "Musculation · " + sess.ex.length + " exercice" + (sess.ex.length > 1 ? "s" : "") + " · " + fmt(sessSets(sess)) + " séries · " + m + " min"; }
  if (sess.kind === "cardio") {
    var t = listLabel(SPORTS, sess.sport) + " · ", mn = cardioMin(sess);
    if (sess.ctype === "fractionne") return t + (fmtLine(Object.assign({ mode: "temps" }, sess.fr || {})) || "fractionné à préciser") + (mn ? " · environ " + mn + " min" : "");
    return t + listLabel(CTYPES, sess.ctype).toLowerCase() + (mn ? " · " + mn + " min" : "");
  }
  return "Autre sport" + (toNum(sess.duree) ? " · " + toNum(sess.duree) + " min prévues" : "");
}

/* ---------- Brouillon ---------- */
function rndId(n, set) { var s = ""; for (var i = 0; i < n; i++) s += set.charAt(Math.floor(Math.random() * set.length)); return s; }
function letterOf(n) { var s = ""; n++; while (n > 0) { var r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = Math.floor((n - 1) / 26); } return s; }
function nextMonday() { var t = todayStr(); return dow(t) === 0 ? t : addDays(mondayOfDate(t), 7); }
function newDraft() {
  return { id: "d" + rndId(6, "abcdefghijkmnpqrstuvwxyz23456789"), tag: rndId(2, "ABCDEFGHJKLMNPQRSTUVWXYZ"), nom: "Mon programme", debut: nextMonday(), semaines: 6, decharge: true,
    mat: "salle", obj: "muscle", org: null, prog: "simple", seances: [], jours: [[], [], [], [], [], [], []], nl: 0 };
}
function newSess(d, kind, nom) { var u = letterOf(d.nl++); var s = { u: u, kind: kind, nom: nom }; if (kind === "muscu") { s.ex = []; s.nx = 0; } return s; }
function newEx(d, sess, k) { sess.nx = (sess.nx || 0) + 1; return { id: "U" + d.tag + sess.u + sess.nx, code: sess.u + sess.nx, k: k }; }
function loadModel(d) {
  var tpl = MODELES[d.mat] && MODELES[d.mat][d.org]; if (!tpl) return;
  var old = d.seances.filter(function (s) { return s.kind === "muscu"; }).map(function (s) { return s.u; });
  d.seances = d.seances.filter(function (s) { return s.kind !== "muscu"; });
  d.jours = d.jours.map(function (j) { return j.filter(function (u) { return old.indexOf(u) < 0; }); });
  var org = ORGS.filter(function (o) { return o.v === d.org; })[0], made = [];
  tpl.forEach(function (t) {
    var s = newSess(d, "muscu", t[0]);
    t[1].forEach(function (m) { var x = newEx(d, s, m.k); x.b = { s: m.s, r: m.r }; if (m.note) x.note = m.note; if (m.zero) x.zero = true; s.ex.push(x); });
    realign(d, s, true); made.push(s);
  });
  d.seances = made.concat(d.seances);
  made.forEach(function (s, i) { var day = org.jours[i % org.jours.length]; d.jours[day].push(s.u); });
}
function sessByU(d, u) { for (var i = 0; i < d.seances.length; i++) if (d.seances[i].u === u) return d.seances[i]; return null; }
function persoList(d) {
  var out = [];
  d.seances.forEach(function (s) { if (s.kind !== "muscu") return; var rl = rolesOf(s); s.ex.forEach(function (x, i) { if (x.perso || x.aj) out.push({ s: s, x: x, role: rl[i] }); }); });
  return out;
}
function exVals(x) { return x.s + " × " + x.r + (x.rir ? ", RIR " + x.rir : "") + ", repos " + x.rest; }
function setObj(d, obj, align) {
  d.obj = obj;
  d.seances.forEach(function (s) {
    if (s.kind !== "muscu") return;
    var rl = rolesOf(s);
    s.ex.forEach(function (x, i) { if ((!x.perso && !x.aj) || align[x.id]) { alignEx(x, rl[i], obj); x.perso = false; x.aj = false; } });
  });
}
function saveDraft(d) { d.maj = new Date().toISOString(); if (!D.brouillons) D.brouillons = {}; D.brouillons[d.id] = d; persist(); }
function clone(o) { return JSON.parse(JSON.stringify(o)); }

/* ---------- Programme installé à partir du brouillon ---------- */
function rirNum(s) { var n = nums(s); return n.length ? (n[0] + n[n.length - 1]) / 2 : 2; }
function rirTxt(v) { return v % 1 === 0 ? String(v) : Math.floor(v) + "–" + Math.ceil(v); }
function compile(d, pid) {
  var N = Math.max(1, Math.min(30, Math.round(toNum(d.semaines) || 6))), dl = !!d.decharge && N > 1 && !d.type || (!!d.decharge && N > 1 && d.type === "muscu"), K = dl ? N - 1 : N;
  var p = { v: 1, id: pid, titre: d.nom || "Mon programme", cree: true, debut: d.debut, semaines: N, deload: dl ? [N] : [],
    objectif: "Programme créé dans l'application · objectif " + objLabel(d.obj).toLowerCase() + (d.prog === "guidee" ? ", progression guidée." : "."),
    legende: "Séries de musculation prévues chaque semaine." + (dl ? " La dernière est une semaine de décharge." : ""),
    versions: { A: { label: "Semaine type", jours: d.jours.map(function (j) { return j.map(function (u) { return "S" + d.tag + u; }); }) } }, sessions: {}, src: clone(d) };
  d.seances.forEach(function (s) {
    var key = "S" + d.tag + s.u, nom = s.nom || "Séance";
    if (s.kind === "muscu") {
      var rl = rolesOf(s), base = s.ex.map(function (x) { return toNum(x.s) || 1; });
      var ex = s.ex.map(function (x) { var c = CAT[x.k] || {}; return { id: x.id, code: x.code, name: exName(x), cat: x.k || "", mu: exMu(x), gr: c.gr || x.gr || "", bw: !!c.bw, time: !!c.time, step: c.per ? 2 : 2.5,
        rest: x.rest, restW: [], sets: [], reps: [], repsN: [], rir: [], rirN: [], note: x.note || "", alt: [], base: c.bw || c.time || x.zero ? [] : null, ech: !!(x.ech && echelleOf(x.k)) || undefined }; });
      for (var w = 1; w <= N; w++) {
        var deload = dl && w === N, sets = base.slice();
        if (deload) sets = sets.map(function (n) { return Math.max(1, Math.ceil(n / 2)); });
        else if (d.prog === "guidee") {
          var add = Math.floor((w - 1) / 2);
          while (add > 0) { var tr = base.map(function (n, i) { return rl[i] === "principal" ? n + add : n; }); if (sessDur(s, tr) <= 75) { sets = tr; break; } add--; }
        }
        var rg = K > 1 ? Math.round((3 - 2 * (w - 1) / (K - 1)) * 2) / 2 : 2;
        if (d.type === "mixte" && w <= 2) sets = sets.map(function (n) { return Math.max(1, n - 1); });
        if (s.renfo) sets = sets.map(function (n) { return w >= N - 1 ? 0 : w === N - 2 ? Math.max(1, Math.ceil(n / 2)) : n; });
        s.ex.forEach(function (x, i) {
          var e = ex[i], rr = deload ? "3–4" : d.type === "mixte" && w <= 2 ? "3" : d.prog === "guidee" && rl[i] !== "iso" && !isTimeR(x.r) ? rirTxt(rg) : x.rir || "2";
          e.sets.push(sets[i]); e.reps.push(x.r); e.repsN.push(nums(x.r)[0] || 8); e.rir.push(rr); e.rirN.push(deload ? 3.5 : rirNum(rr)); e.restW.push(x.rest);
          if (e.base) e.base.push(0);
        });
      }
      p.sessions[key] = { kind: "muscu", name: nom, short: nom, ex: ex };
    } else if (s.kind === "cardio" && s.plan) {
      p.sessions[key] = { kind: "course", name: nom, short: nom, sport: "course", role: s.role, custom: true, plan: s.plan.map(function (e) {
        if (!e || e.repos) return null;
        var x = clone(e); x.texte = entryText(e); x.role = e.role || s.role; return x;
      }) };
    } else if (s.kind === "cardio") {
      var fr = s.ctype === "fractionne" ? Object.assign({ mode: "temps" }, s.fr || {}) : null, plan = [];
      var texte = fr ? (fmtLine(fr) || "Fractionné") + (fmtMinutes(fr) ? ", environ " + fmtMinutes(fr) + " min." : ".") : listLabel(CTYPES, s.ctype) + (toNum(s.duree) ? ", " + toNum(s.duree) + " min." : ".");
      for (var c = 1; c <= N; c++) plan.push(fr ? { texte: texte, fr: clone(fr) } : { texte: texte });
      p.sessions[key] = { kind: "course", name: nom, short: nom, sport: s.sport || "course", ctype: s.ctype || "ef", plan: plan, custom: true };
    } else p.sessions[key] = { kind: "sport", name: nom, short: nom, duree: toNum(s.duree), custom: true };
  });
  if (d.type === "course" && d.run) {
    var o = runObjOf(d.run); p.run = clone(d.run); p.run.race = d.raceDate; p.deload = [];
    p.objectif = "Préparation du " + DISTL[d.run.dist] + " · objectif " + (o && o.t ? fmtRace(o.t) : "finir") + " · course le " + fmtLong(d.raceDate) + ".";
    p.legende = "Minutes de course prévues chaque semaine. La dernière semaine est une semaine de récupération.";
  } else if (d.type === "mixte") { p.deload = []; p.objectif = "Mixte remise en forme : 2 séances de course et 2 de musculation par semaine."; p.legende = "Minutes d'activité prévues chaque semaine."; }
  return p;
}
/* Changement d'objectif en cours de programme : les semaines avant « from » gardent leurs consignes */
function keepWeeks(np, op, from) {
  keysOf(np.sessions).forEach(function (k) {
    var ns = np.sessions[k], os = op.sessions[k]; if (!os || ns.kind !== "muscu" || os.kind !== "muscu") return;
    ns.ex.forEach(function (e) {
      var o = os.ex.filter(function (x) { return x.id === e.id; })[0]; if (!o) return;
      ["sets", "reps", "repsN", "rir", "rirN", "restW", "base"].forEach(function (f) {
        if (!e[f] || !o[f]) return;
        for (var i = 0; i < from - 1 && i < e[f].length; i++) if (o[f][i] !== undefined) e[f][i] = o[f][i];
      });
      if (!o.restW) for (var j = 0; j < from - 1 && j < e.restW.length; j++) e.restW[j] = o.rest;
    });
  });
}
function updateProgram(np) {
  freezeAll(false);
  D.programmes[np.id] = np; D.actif = np.id;
  persistNow(); setActive();
}

/* ---------- Vues de l'éditeur ---------- */
function stepHead(n, title) {
  var h = '<div class="ed-head"><p class="small muted">' + (S.ed.d.pid ? "Modifier mon programme" : "Créer mon programme") + " · étape " + n + ' sur 4</p><div class="stepbar" aria-hidden="true">';
  for (var i = 1; i <= 4; i++) h += '<span class="' + (i <= n ? "on" : "") + '"></span>';
  return h + "</div><h1>" + esc(title) + "</h1></div>";
}
function edBtn(op, label, cls, extra) { return '<button type="button" class="btn ' + (cls || "") + '" data-act="ed" data-op="' + op + '"' + (extra || "") + ">" + esc(label) + "</button>"; }
function edInp(path, value, attrs) { return inp("ed", "", path, value, attrs); }
function viewEditeur() {
  var ed = S.ed, d = ed.d;
  if (ed.sess) { var s = sessByU(d, ed.sess); if (s) return s.kind === "muscu" ? edSession(d, s) : s.kind === "cardio" ? edCardio(d, s) : edSport(d, s); ed.sess = null; }
  var run = d.type === "course" || d.type === "mixte";
  if (ed.step === 2 && run && ed.week) return edWeek(d, ed.week);
  if (ed.step === 2) return run ? edPlan2(d) : edStep2(d);
  if (ed.step === 3) return edStep3(d);
  if (ed.step === 4) return run ? edRecapRun(d) : edStep4(d);
  return edStep1(d);
}
function modelRange(mat, org, obj) {
  var tpl = MODELES[mat] && MODELES[mat][org]; if (!tpl) return null;
  var lo = 999, hi = 0, dd = { obj: obj };
  tpl.forEach(function (t) {
    var s = { kind: "muscu", ex: t[1].map(function (m) { return { k: m.k, b: { s: m.s, r: m.r } }; }) };
    realign(dd, s, true); var m = sessDur(s); lo = Math.min(lo, m); hi = Math.max(hi, m);
  });
  return lo === hi ? lo + " min par séance" : lo + " à " + hi + " min par séance";
}
function edStep1(d) { return d.type === "course" ? edRun1(d) : d.type === "mixte" ? edMixte1(d) : edStep1Muscu(d); }
function edStep1Muscu(d) {
  var h = stepHead(1, "Le cadre") + typeChooser(d), mons = [], m0 = mondayOfDate(todayStr());
  for (var i = 0; i < 10; i++) mons.push(addDays(m0, 7 * i));
  if (mons.indexOf(d.debut) < 0) mons.unshift(d.debut);
  h += '<section class="sheet"><label class="field"><span>Nom du programme</span>' + edInp("nom", d.nom, 'maxlength="40"') + "</label>";
  h += '<div class="grid2"><label class="field"><span>Début, un lundi</span><select data-act="edsel" data-op="debut">' + mons.map(function (x) { return '<option value="' + x + '"' + (x === d.debut ? " selected" : "") + ">" + esc(parse(x).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" })) + "</option>"; }).join("") + "</select></label>" +
    '<label class="field"><span>Nombre de semaines</span>' + edInp("semaines", d.semaines, 'inputmode="numeric"') + "</label></div>";
  h += '<div class="scale"><div class="scale-q"><span>Dernière semaine</span></div><div class="seg">' +
    '<button type="button" data-act="ed" data-op="decharge" data-v="1" aria-pressed="' + !!d.decharge + '">Décharge</button><button type="button" data-act="ed" data-op="decharge" data-v="0" aria-pressed="' + !d.decharge + '">Normale</button></div></div>';
  h += '<p class="tiny muted">La semaine de décharge garde les mêmes exercices avec moitié moins de séries, loin de l\'échec, pour récupérer avant le bloc suivant.</p></section>';
  h += '<section class="sheet"><div class="titled"><h2>Point de départ</h2><p class="small muted">Pars d\'un modèle vérifié, puis adapte-le. Tout reste modifiable.</p></div>';
  h += '<div class="scale"><div class="scale-q"><span>Ton matériel</span></div><div class="seg">' + MATS.filter(function (m) { return m.v !== "corps"; }).map(function (m) { return '<button type="button" data-act="ed" data-op="mat" data-v="' + m.v + '" aria-pressed="' + (d.mat === m.v) + '">' + esc(m.l) + "</button>"; }).join("") + "</div></div>";
  h += '<div class="scale"><div class="scale-q"><span>Ton objectif</span></div><div class="types">' + OBJS.map(function (o) {
    var dis = !objOk(d.mat, o.v);
    return '<button type="button" class="type" data-act="ed" data-op="obj" data-v="' + o.v + '" aria-pressed="' + (d.obj === o.v) + '"' + (dis ? ' aria-disabled="true"' : "") + "><b>" + esc(o.l) + "</b><span>" + esc(o.d) + '</span><span class="hint">' + esc(dis ? "Pas proposé en street workout : il faut pouvoir ajouter de la charge." : o.h) + "</span></button>";
  }).join("") + "</div></div>";
  if (d.mat === "halt" && (d.obj === "force" || d.obj === "mixte")) h += '<div class="note warn"><b>Il faut des haltères assez lourds.</b> L\'objectif ' + esc(objLabel(d.obj).toLowerCase()) + " demande de ne pouvoir faire que 3 à 6 répétitions au développé ou au squat. Si tes haltères sont trop légers pour ça, choisis la prise de muscle.</div>";
  if (S.ed.reset) h += '<div class="note info">En street workout, l\'objectif est revenu à <b>prise de muscle</b> : sans charge à ajouter, on ne peut pas faire 3 à 6 répétitions lourdes.</div>';
  h += '<div class="scale"><div class="scale-q"><span>Organisation</span></div><div class="types">' + ORGS.map(function (o) {
    var dis = !orgOk(d.mat, o.v);
    return '<button type="button" class="type" data-act="ed" data-op="org" data-v="' + o.v + '" aria-pressed="' + (d.org === o.v) + '"' + (dis ? ' aria-disabled="true"' : "") + "><b>" + esc(o.l) + "</b><span>" + esc(o.d) + '</span><span class="hint">' + esc(dis ? "Pas proposé en street workout." : modelRange(d.mat, o.v, d.obj) || "") + "</span></button>";
  }).join("") + "</div></div>";
  h += edBtn("blank", "Partir d'une page blanche", "quiet wide");
  h += '<p class="tiny muted">L\'objectif ne change pas les exercices : seulement les répétitions, les repos et, en force, le nombre de séries d\'isolation. Tu pourras en changer plus tard dans Réglages, pour les séances à venir. Les modèles visent 10 séries par muscle et par semaine, en 1 h 15 au plus par séance, échauffement compris. <button type="button" class="linkbtn" data-act="ed" data-op="pourquoi">Pourquoi ces modèles ?</button></p></section>';
  h += '<div class="row spread">' + edBtn("quit", "Retour", "quiet") + edBtn("next", "Continuer", "primary") + "</div>";
  return h;
}
function edStep2(d) {
  var h = stepHead(2, "Les séances");
  h += '<p class="small muted">Touche une séance pour la modifier. Tu peux en ajouter de musculation, de cardio ou d\'un autre sport.</p>';
  h += '<section class="sheet ed-list">';
  if (!d.seances.length) h += '<div class="note info">Aucune séance pour l\'instant : ajoute-en une, ou reviens à l\'étape 1 pour partir d\'un modèle.</div>';
  d.seances.forEach(function (s) {
    var m = s.kind === "muscu" ? sessDur(s) : 0;
    h += '<button type="button" class="log-item ed-sess" data-act="ed" data-op="open" data-u="' + esc(s.u) + '"><span class="row"><b>' + esc(s.nom || "Séance") + '</b><span class="linkbtn">Modifier</span></span><span class="small muted">' + esc(sessLine(s)) + "</span>" +
      (s.kind === "muscu" && s.ex.length ? '<span class="tiny muted">' + esc(s.ex.map(exName).join(" · ")) + "</span>" : "") +
      (m > 75 ? '<span class="tiny warn-t">Plus de 1 h 15 : retire des séries ou un exercice.</span>' : "") + "</button>";
  });
  h += '<div class="row">' + edBtn("addmuscu", "+ Musculation", "small") + edBtn("addcardio", "+ Cardio", "small") + edBtn("addsport", "+ Autre sport", "small") + "</div></section>";
  h += '<div class="row spread">' + edBtn("prev", "Retour", "quiet") + edBtn("next", "Continuer", "primary") + "</div>";
  return h;
}
function sessNote(d, s) {
  var v = sessVol(s), parts = VOL_ORDER.filter(function (k) { return v[k] > 0; }).map(function (k) { return muscleName(k).toLowerCase() + " " + fmt(v[k]); });
  var m = sessDur(s), over = MUSCLES.filter(function (mm) { return v[mm[0]] > 11; });
  var h = '<div class="note ' + (m > 75 || over.length ? "warn" : "info") + '"><b>Cette séance : ' + fmt(sessSets(s)) + " séries, environ " + m + " min.</b> " + esc(parts.join(", ")) + (parts.length ? "." : "");
  if (m > 75) h += " Au-delà de 1 h 15 avec l'échauffement : retire des séries ou un exercice.";
  if (over.length) h += " Plus de 11 séries pour " + esc(over.map(function (mm) { return mm[1].toLowerCase(); }).join(", ")) + " dans la même séance : au-delà, les séries en plus rapportent peu.";
  return h + "</div>";
}
function edSession(d, s) {
  var i = d.seances.indexOf(s), rl = rolesOf(s);
  var h = '<div class="ed-head"><p class="small muted">' + (d.pid ? "Modifier mon programme" : "Créer mon programme") + " · étape 2 sur 4</p><h1>" + esc(s.nom || "Séance") + "</h1></div>";
  h += '<section class="sheet"><label class="field"><span>Nom de la séance</span>' + edInp("seances." + i + ".nom", s.nom, 'maxlength="30"') + "</label>";
  if (d.obj !== "muscle") h += '<div class="note info"><b>Objectif ' + esc(objLabel(d.obj).toLowerCase()) + ".</b> Les répétitions, le RIR et les repos suivent le rôle de chaque exercice : les deux premiers polyarticulaires sont principaux, les autres secondaires, le reste en isolation. Tu peux changer chaque valeur.</div>";
  s.ex.forEach(function (x, j) {
    var p = "seances." + i + ".ex." + j + ".", c = CAT[x.k] || {};
    h += '<div class="ex" id="edx-' + esc(x.id) + '"><div class="ex-title"><h3><span class="ex-code">' + (j + 1) + "</span>" + esc(exName(x)) + '</h3><button type="button" class="icon-btn" data-act="ed" data-op="exrm" data-j="' + j + '" aria-label="Retirer ' + esc(exName(x)) + '">' + ICON_X + "</button></div>";
    h += '<div class="row"><span class="role r-' + rl[j] + '">' + ROLES[rl[j]] + "</span>" + (x.perso ? '<span class="tiny muted">modifié</span>' : x.aj ? '<span class="tiny muted">ajouté</span>' : "") + "</div>";
    h += '<div class="grid3"><label class="field"><span>Séries</span>' + edInp(p + "s", x.s, 'inputmode="numeric"') + '</label><label class="field"><span>' + (c.time ? "Durée" : "Répétitions") + "</span>" + edInp(p + "r", x.r) + '</label><label class="field"><span>RIR visé</span>' + edInp(p + "rir", x.rir) + "</label></div>";
    h += '<div class="row ed-rest"><label class="field"><span>Repos</span>' + edInp(p + "rest", x.rest) + "</label>" +
      (j > 0 ? '<button type="button" class="linkbtn" data-act="ed" data-op="exup" data-j="' + j + '">Monter</button>' : "") +
      (j < s.ex.length - 1 ? '<button type="button" class="linkbtn" data-act="ed" data-op="exdown" data-j="' + j + '">Descendre</button>' : "") + "</div>";
    if (x.note) h += '<p class="tiny muted">' + esc(x.note) + "</p>";
    h += "</div>";
  });
  h += edBtn("expick", "Ajouter un exercice de la bibliothèque", "outline wide");
  h += '<p class="tiny muted">Un exercice ajouté prend les réglages de son rôle' + (d.obj !== "muscle" ? " dans l'objectif " + esc(objLabel(d.obj).toLowerCase()) : "") + " ; tu peux ensuite les modifier.</p>";
  h += '<div data-edlive="sess">' + sessNote(d, s) + "</div></section>";
  h += '<div class="row spread">' + edBtn("sessrm", "Supprimer la séance", "quiet") + edBtn("close", "Enregistrer la séance", "primary") + "</div>";
  return h;
}
function cardioLine(s) { var mn = cardioMin(s); return s.ctype === "fractionne" ? (fmtLine(Object.assign({ mode: "temps" }, s.fr || {})) || "Indique l'effort et le nombre de répétitions.") + (mn ? " · environ " + mn + " min" : "") : listLabel(CTYPES, s.ctype) + (mn ? " · " + mn + " min" : ""); }
function edCardio(d, s) {
  var i = d.seances.indexOf(s), p = "seances." + i + ".";
  var h = '<div class="ed-head"><p class="small muted">' + (d.pid ? "Modifier mon programme" : "Créer mon programme") + ' · étape 2 sur 4</p><h1>Séance cardio</h1></div><section class="sheet">';
  h += '<label class="field"><span>Nom de la séance</span>' + edInp(p + "nom", s.nom, 'maxlength="30"') + "</label>";
  h += '<div class="scale"><div class="scale-q"><span>Discipline</span></div><div class="seg">' + SPORTS.map(function (x) { return '<button type="button" data-act="ed" data-op="csport" data-v="' + x.v + '" aria-pressed="' + (s.sport === x.v) + '">' + esc(x.l) + "</button>"; }).join("") + "</div></div>";
  h += '<div class="scale"><div class="scale-q"><span>Type</span></div><div class="seg">' + CTYPES.map(function (x) { return '<button type="button" data-act="ed" data-op="ctype" data-v="' + x.v + '" aria-pressed="' + (s.ctype === x.v) + '">' + esc(x.v === "recup" ? "Récupération" : x.v === "ef" ? "Endurance" : x.l) + "</button>"; }).join("") + "</div></div>";
  if (s.ctype === "fractionne") {
    var f = s.fr || {}, q = p + "fr.";
    h += '<div class="grid2"><label class="field"><span>Effort (s)</span>' + edInp(q + "effort", f.effort, 'inputmode="numeric"') + '</label><label class="field"><span>Récupération (s)</span>' + edInp(q + "recup", f.recup, 'inputmode="numeric"') + "</label></div>";
    h += '<div class="grid3"><label class="field"><span>Répétitions</span>' + edInp(q + "reps", f.reps, 'inputmode="numeric"') + '</label><label class="field"><span>Séries</span>' + edInp(q + "series", f.series, 'inputmode="numeric"') + '</label><label class="field"><span>Entre séries (min)</span>' + edInp(q + "entre", f.entre, 'inputmode="decimal"') + "</label></div>";
    h += '<div class="grid2"><label class="field"><span>Échauffement (min)</span>' + edInp(q + "echauf", f.echauf, 'inputmode="numeric"') + '</label><label class="field"><span>Retour au calme (min)</span>' + edInp(q + "calme", f.calme, 'inputmode="numeric"') + "</label></div>";
    h += '<label class="field"><span>' + (s.sport === "velo" ? "Puissance visée par répétition (W), facultatif" : "Distance visée par répétition (m), facultatif") + "</span>" + edInp(q + "vise", f.vise, 'inputmode="numeric"') + "</label>";
  } else h += '<label class="field"><span>Durée prévue (min)</span>' + edInp(p + "duree", s.duree, 'inputmode="numeric"') + "</label>";
  h += '<div class="note info" data-edlive="cardio"><b>' + esc(cardioLine(s)) + "</b></div>";
  h += '<p class="small muted">' + (s.ctype === "fractionne" ? "Le jour venu, la séance s'ouvre préremplie avec ce format, comme les fractionnés d'un programme de coach." : "Le jour venu, la séance affiche la consigne de FC et de ressenti de ce type de séance.") + "</p></section>";
  h += '<div class="row spread">' + edBtn("sessrm", "Supprimer la séance", "quiet") + edBtn("close", "Enregistrer la séance", "primary") + "</div>";
  return h;
}
function edSport(d, s) {
  var i = d.seances.indexOf(s), p = "seances." + i + ".";
  var h = '<div class="ed-head"><p class="small muted">' + (d.pid ? "Modifier mon programme" : "Créer mon programme") + ' · étape 2 sur 4</p><h1>Autre sport</h1></div><section class="sheet">';
  h += '<label class="field"><span>Nom du sport ou de la séance</span>' + edInp(p + "nom", s.nom, 'maxlength="30" placeholder="ex. Foot, sambo, judo"') + "</label>";
  h += '<label class="field"><span>Durée prévue (min)</span>' + edInp(p + "duree", s.duree, 'inputmode="numeric" placeholder="ex. 90"') + "</label>";
  h += '<p class="small muted">Le jour venu, tu noteras sa durée et son intensité : elles comptent dans la charge de la semaine.</p></section>';
  h += '<div class="row spread">' + edBtn("sessrm", "Supprimer la séance", "quiet") + edBtn("close", "Enregistrer la séance", "primary") + "</div>";
  return h;
}
var JOURS = ["Lun.", "Mar.", "Mer.", "Jeu.", "Ven.", "Sam.", "Dim."], JOURS_L = ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"];
function sessKind(s) {
  if (s.plan) return s.role === "vma" || s.role === "allure" ? "frac" : s.role === "sl" ? "long" : "cardio";
  if (s.kind === "cardio") return s.ctype === "fractionne" ? "frac" : "cardio";
  if (s.kind === "sport") return "sport";
  var v = sessVol(s), legs = v.quadri + v.ischios, up = v.pecs + v.dorsal + v.epaules + v.biceps + v.triceps;
  return legs >= 4 && up >= 4 ? "full" : legs >= 4 ? "legs" : "upper";
}
function recos(d) {
  var out = [], day = d.jours.map(function (j) { return j.map(function (u) { return sessByU(d, u); }).filter(Boolean); });
  function nm(s) { return s.nom || "Séance"; }
  for (var i = 0; i < 7; i++) {
    var a = day[i], b = day[(i + 1) % 7], wrap = i === 6;
    a.forEach(function (x) {
      var kx = sessKind(x);
      b.forEach(function (y) {
        var ky = sessKind(y);
        if (kx === "long" && ky === "frac") out.push({ c: "warn", t: nm(y) + " le lendemain de " + nm(x) + ".", d: "Conseil : pas de fractionné le lendemain de la sortie longue ; place une séance facile ou un repos entre les deux." });
        if ((kx === "legs" || kx === "full") && ky === "frac") out.push({ c: "warn", t: nm(y) + " le lendemain de " + nm(x) + ".", d: "Les jambes seront encore fatiguées. Conseil : éloigne le fractionné des séances de jambes, ou garde-le facile." });
        if ((kx === "legs" || kx === "full") && ky === "sport") out.push({ c: "warn", t: nm(x) + " la veille de " + nm(y) + ".", d: "Conseil : laisse au moins 24 h entre une séance de jambes et un match ou un entraînement intense." });
        if (x.kind === "muscu" && y.kind === "muscu" && !wrap) {
          var vx = sessVol(x), vy = sessVol(y), both = MUSCLES.filter(function (m) { return vx[m[0]] >= 4 && vy[m[0]] >= 4; });
          if (both.length) out.push({ c: "warn", t: nm(x) + " et " + nm(y) + " se suivent.", d: "Mêmes muscles deux jours de suite (" + both.map(function (m) { return m[1].toLowerCase(); }).join(", ") + "). Conseil : laisse environ 48 h entre deux séances qui les sollicitent." });
        }
      });
      a.forEach(function (y) {
        if (y === x) return;
        if ((kx === "legs" || kx === "full") && sessKind(y) === "frac" && d.jours[i].indexOf(x.u) < d.jours[i].indexOf(y.u)) out.push({ c: "warn", t: nm(y) + " le même jour que " + nm(x) + ".", d: "Conseil : fais le fractionné avant la musculation, ou un autre jour." });
      });
    });
  }
  var placed = {}; d.jours.forEach(function (j) { j.forEach(function (u) { placed[u] = (placed[u] || 0) + 1; }); });
  d.seances.forEach(function (s) { if (!placed[s.u]) out.push({ c: "warn", t: nm(s) + " n'est placée sur aucun jour.", d: "Elle ne sera pas au programme : ajoute-la à un jour, ou supprime-la à l'étape 2." }); });
  var rest = day.filter(function (x) { return !x.length; }).length;
  if (!rest) out.push({ c: "info", t: "Aucun jour de repos.", d: "Conseil : garde au moins un jour sans séance dans la semaine pour récupérer." });
  var mus = d.seances.filter(function (s) { return s.kind === "muscu" && placed[s.u]; }), groups = {};
  mus.forEach(function (s) { var k = sessKind(s); (groups[k] = groups[k] || []).push(s); });
  keysOf(groups).forEach(function (k) {
    var g = groups[k]; if (g.length !== 2) return;
    var da = [], db = [];
    d.jours.forEach(function (j, i) { if (j.indexOf(g[0].u) >= 0) da.push(i); if (j.indexOf(g[1].u) >= 0) db.push(i); });
    if (da.length === 1 && db.length === 1) { var gap = Math.abs(da[0] - db[0]); gap = Math.min(gap, 7 - gap); if (gap >= 2) out.push({ c: "ok", t: nm(g[0]) + " et " + nm(g[1]) + " sont séparées de " + gap + " jours.", d: "Les muscles récupèrent entre les deux." }); }
  });
  return out;
}
function edStep3(d) {
  var h = stepHead(3, "La semaine type");
  h += '<p class="small muted">Place chaque séance sur le jour que tu veux : rien n\'est imposé. Un jour peut en recevoir deux, et une séance peut revenir plusieurs fois.</p><section class="sheet">';
  d.jours.forEach(function (j, i) {
    h += '<div class="ed-day"><b>' + JOURS[i] + '</b><div class="ed-chips">' + (j.length ? j.map(function (u, k) { var s = sessByU(d, u); return s ? '<span class="chip">' + esc(s.nom || "Séance") + '<button type="button" class="icon-btn" data-act="ed" data-op="dayrm" data-d="' + i + '" data-k="' + k + '" aria-label="Retirer ' + esc(s.nom || "la séance") + " du " + JOURS_L[i] + '">' + ICON_X + "</button></span>" : ""; }).join("") : '<span class="small muted">Repos</span>') + "</div>" +
      '<select data-act="edsel" data-op="dayadd" data-d="' + i + '" aria-label="Ajouter une séance le ' + JOURS_L[i] + '"><option value="">+</option>' + d.seances.map(function (s) { return '<option value="' + esc(s.u) + '">' + esc(s.nom || "Séance") + "</option>"; }).join("") + "</select></div>";
  });
  h += "</section>";
  var r = recos(d);
  h += '<section class="sheet"><div class="titled"><h2>Recommandations</h2><p class="small muted">De simples conseils : tu peux installer le programme tel quel.</p></div>';
  if (!r.length) h += '<div class="note ok"><b>Rien à signaler.</b> Les séances sont bien réparties dans la semaine.</div>';
  r.forEach(function (x) { h += '<div class="note ' + x.c + '"><b>' + esc(x.t) + "</b> " + esc(x.d) + "</div>"; });
  h += "</section>";
  h += '<div class="row spread">' + edBtn("prev", "Retour", "quiet") + edBtn("next", "Continuer", "primary") + "</div>";
  return h;
}
function weekVol(d) {
  var v = {}; MUSCLES.forEach(function (m) { v[m[0]] = 0; });
  d.jours.forEach(function (j) { j.forEach(function (u) { var s = sessByU(d, u); if (s && s.kind === "muscu") { var sv = sessVol(s); keysOf(sv).forEach(function (k) { v[k] += sv[k]; }); } }); });
  return v;
}
var VOL_ORDER = ["pecs", "dorsal", "epaules", "biceps", "triceps", "quadri", "ischios", "trapezes", "mollets", "abdos"];
function edStep4(d) {
  var h = stepHead(4, "Progression et vérification");
  h += '<section class="sheet"><h2>Progression</h2><div class="types">' +
    '<button type="button" class="type" data-act="ed" data-op="prog" data-v="simple" aria-pressed="' + (d.prog !== "guidee") + '"><b>Simple</b><span>Les mêmes séries chaque semaine. Les charges conseillées montent d\'après ta dernière séance.</span></button>' +
    '<button type="button" class="type" data-act="ed" data-op="prog" data-v="guidee" aria-pressed="' + (d.prog === "guidee") + '"><b>Guidée</b><span>Une série de plus toutes les 2 semaines sur les exercices principaux, tant que la séance reste sous 1 h 15, un RIR qui baisse de 3 à 1' + (d.decharge ? ", puis la semaine de décharge" : "") + ".</span></button></div></section>";
  var v = weekVol(d), mx = 20;
  VOL_ORDER.forEach(function (k) { mx = Math.max(mx, v[k]); });
  h += '<section class="sheet"><div class="titled"><h2>Volume prévu par semaine</h2><p class="small muted">Séries fractionnées par muscle, semaine 1. Le trait marque le repère de 10 séries.</p></div><div class="vol">';
  VOL_ORDER.forEach(function (k) {
    var n = v[k];
    h += '<div class="vrow" role="img" aria-label="' + esc(muscleName(k)) + " : " + esc(fmt(n)) + ' séries"><span class="m">' + esc(muscleName(k)) + '</span><span class="track">' + (n ? '<span class="done" data-w="' + (n / mx * 100).toFixed(1) + '"></span>' : "") + '<span class="ref" data-l="' + (10 / mx * 100).toFixed(1) + '"></span></span><span class="v"><b>' + fmt(n) + "</b></span></div>";
  });
  h += "</div>";
  var low = ["pecs", "dorsal", "epaules", "biceps", "triceps", "quadri", "ischios"].filter(function (k) { return v[k] < 8; });
  if (low.length && d.mat !== "street") h += '<p class="small muted">Moins de 8 séries par semaine pour ' + esc(low.map(function (k) { return muscleName(k).toLowerCase(); }).join(", ")) + " : ajoute des séries si tu veux les développer.</p>";
  h += '<p class="small muted">Trapèzes, mollets et abdominaux restent volontairement plus bas dans les modèles ; tu peux ajouter des séries si tu veux les développer.</p>';
  var over = [], long = [];
  d.seances.forEach(function (s) { if (s.kind !== "muscu") return; var sv = sessVol(s); MUSCLES.forEach(function (m) { if (sv[m[0]] > 11) over.push((s.nom || "Séance") + " : " + m[1].toLowerCase() + " " + fmt(sv[m[0]])); }); if (sessDur(s) > 75) long.push((s.nom || "Séance") + " (" + sessDur(s) + " min)"); });
  h += over.length ? '<div class="note warn"><b>Plus de 11 séries pour un même muscle dans une séance.</b> ' + esc(over.join(" ; ")) + ". Au-delà, les séries en plus rapportent peu : répartis-les sur deux séances.</div>" : '<div class="note ok"><b>Aucune séance au-delà de 11 séries pour un même muscle.</b></div>';
  if (long.length) h += '<div class="note warn"><b>Au-delà de 1 h 15 :</b> ' + esc(long.join(", ")) + ".</div>";
  h += "</section>";
  var N = Math.max(1, Math.min(16, Math.round(toNum(d.semaines) || 6))), cnt = { muscu: 0, cardio: 0, sport: 0 }, names = {};
  d.jours.forEach(function (j) { j.forEach(function (u) { var s = sessByU(d, u); if (s) { cnt[s.kind]++; if (s.kind === "sport") names[s.nom || "autre sport"] = 1; } }); });
  var parts = []; if (cnt.muscu) parts.push(cnt.muscu + " séance" + (cnt.muscu > 1 ? "s" : "") + " de musculation"); if (cnt.cardio) parts.push(cnt.cardio + " séance" + (cnt.cardio > 1 ? "s" : "") + " de cardio"); if (cnt.sport) parts.push(cnt.sport + " " + keysOf(names).join(", ").toLowerCase());
  h += '<section class="sheet"><h2>Récapitulatif</h2><p class="small">' + esc((d.nom || "Mon programme") + " · " + objLabel(d.obj).toLowerCase() + " · " + N + " semaine" + (N > 1 ? "s" : "") + " du " + fmtLong(d.debut) + " au " + fmtLong(addDays(d.debut, N * 7 - 1)) + (d.decharge && N > 1 ? ", dernière semaine de décharge" : "") + (parts.length ? " · " + parts.join(", ") + " par semaine." : ".")) + "</p>";
  h += '<p class="small muted">Tu pourras le modifier ensuite dans Réglages : les changements ne touchent que les séances à venir. Tes séances déjà notées ne changent pas.</p></section>';
  h += '<div class="row spread">' + edBtn("prev", "Retour", "quiet") + edBtn("install", d.pid ? "Mettre à jour le programme" : "Installer le programme", "primary") + "</div>";
  return h;
}

/* ---------- Actions de l'éditeur ---------- */
function edOpen(d, step) { S.ed = { d: d, step: step || 1, sess: null }; S.view = "editeur"; render(); window.scrollTo(0, 0); }
function edStart() { var d = newDraft(); var lr = lastRef(); d.run = runDefaults(); if (lr) { d.run.refDist = lr.dist; d.run.refTime = lr.t; } saveDraft(d); edOpen(d, 1); }
function edChange() { saveDraft(S.ed.d); render(); }
function edTop() { render(); window.scrollTo(0, 0); }
function replaceModel(d, run) {
  var has = d.seances.some(function (s) { return s.kind === "muscu"; });
  if (!has) { run(); return; }
  dialog("Remplacer tes séances de musculation ?", '<p class="small">Les séances de musculation actuelles seront remplacées par celles du modèle. Tes séances de cardio et d\'autres sports restent.</p>', [
    { label: "Remplacer", cls: "primary", run: run }, { label: "Annuler" }]);
}
function edAct(b) {
  var ed = S.ed, d = ed && ed.d, op = b.dataset.op, v = b.dataset.v, s;
  if (!d) return;
  if (edRunAct(op, b, d, ed)) return;
  switch (op) {
    case "quit": S.ed = null; S.view = S.menuBack || "jour"; render(); window.scrollTo(0, 0); openMenu(S.rub || "creer"); break;
    case "next":
      if (ed.step === 2 && !d.seances.length) { toast("Ajoute au moins une séance."); break; }
      if (ed.step === 1 && d.type === "course" && !runObjOf(d.run)) { toast("Choisis un objectif ou indique un temps valable."); break; }
      ed.step = Math.min(4, ed.step + 1); ed.reset = false; saveDraft(d); edTop(); break;
    case "prev": ed.step = Math.max(1, ed.step - 1); saveDraft(d); edTop(); break;
    case "decharge": d.decharge = v === "1"; edChange(); break;
    case "mat":
      if (d.mat === v) break;
      var go = function () {
        d.mat = v; ed.reset = false;
        if (!objOk(v, d.obj)) { setObj(d, "muscle", {}); ed.reset = true; }
        if (d.org && !orgOk(v, d.org)) d.org = "hb";
        if (d.org) loadModel(d);
        edChange();
      };
      if (d.org) replaceModel(d, go); else go();
      break;
    case "org":
      if (!orgOk(d.mat, v)) break;
      replaceModel(d, function () { d.org = v; loadModel(d); edChange(); });
      break;
    case "blank":
      replaceModel(d, function () {
        var old = d.seances.filter(function (x) { return x.kind === "muscu"; }).map(function (x) { return x.u; });
        d.seances = d.seances.filter(function (x) { return x.kind !== "muscu"; }); d.jours = d.jours.map(function (j) { return j.filter(function (u) { return old.indexOf(u) < 0; }); });
        d.org = null; ed.step = 2; saveDraft(d); edTop();
      });
      break;
    case "obj":
      if (!objOk(d.mat, v) || d.obj === v) break;
      ed.reset = false;
      objPopup(persoList(d), v, false, function (align) { setObj(d, v, align); edChange(); });
      break;
    case "pourquoi": whyModels(); break;
    case "open": ed.sess = b.dataset.u; edTop(); break;
    case "close": ed.sess = null; saveDraft(d); edTop(); break;
    case "addmuscu": s = newSess(d, "muscu", "Séance " + letterOf(d.seances.filter(function (x) { return x.kind === "muscu"; }).length)); d.seances.push(s); ed.sess = s.u; saveDraft(d); edTop(); break;
    case "addcardio": s = newSess(d, "cardio", "Fractionné"); s.sport = "course"; s.ctype = "fractionne"; s.fr = { effort: 30, recup: 30, reps: 10, series: 2, entre: 3, echauf: 15, calme: 10 }; d.seances.push(s); ed.sess = s.u; saveDraft(d); edTop(); break;
    case "addsport": s = newSess(d, "sport", ""); s.duree = 90; d.seances.push(s); ed.sess = s.u; saveDraft(d); edTop(); break;
    case "sessrm":
      s = sessByU(d, ed.sess); if (!s) break;
      dialog("Supprimer « " + (s.nom || "cette séance") + " » ?", '<p class="small">Elle disparaît aussi des jours où tu l\'avais placée.</p>', [
        { label: "Supprimer", cls: "danger", run: function () { d.seances = d.seances.filter(function (x) { return x !== s; }); d.jours = d.jours.map(function (j) { return j.filter(function (u) { return u !== s.u; }); }); ed.sess = null; saveDraft(d); edTop(); } },
        { label: "Annuler", cls: "primary" }]);
      break;
    case "csport": s = sessByU(d, ed.sess); if (s) { s.sport = v; edChange(); } break;
    case "ctype": s = sessByU(d, ed.sess); if (s) { s.ctype = v; if (v === "fractionne" && !s.fr) s.fr = { effort: 30, recup: 30, reps: 10, series: 2, entre: 3, echauf: 15, calme: 10 }; if (v !== "fractionne" && !s.duree) s.duree = v === "recup" ? 30 : 45; edChange(); } break;
    case "exrm": s = sessByU(d, ed.sess); if (s) { s.ex.splice(Number(b.dataset.j), 1); realign(d, s); edChange(); } break;
    case "exup": case "exdown":
      s = sessByU(d, ed.sess); if (!s) break;
      var j = Number(b.dataset.j), k = op === "exup" ? j - 1 : j + 1; if (k < 0 || k >= s.ex.length) break;
      var t = s.ex[j]; s.ex[j] = s.ex[k]; s.ex[k] = t; realign(d, s); edChange(); break;
    case "expick": exPicker(d, sessByU(d, ed.sess)); break;
    case "dayrm": d.jours[Number(b.dataset.d)].splice(Number(b.dataset.k), 1); edChange(); break;
    case "prog": d.prog = v; edChange(); break;
    case "install": edInstall(d); break;
  }
}
function exPicker(d, s) {
  if (!s) return;
  var present = {}; s.ex.forEach(function (x) { if (x.k) present[catK(x.k)] = "déjà dans la séance"; });
  exMenu({ title: "Ajouter un exercice", sub: s.nom || "", present: present, recent: true,
    onPick: function (k) {
      var x = newEx(d, s, k); x.aj = true; s.ex.push(x); realign(d, s); saveDraft(d); render();
      var el = document.getElementById("edx-" + x.id); if (el) el.scrollIntoView({ block: "center" });
    } });
}
/* Fenêtre « exercices personnalisés » : coché = aligné sur le nouvel objectif, décoché = personnalisation conservée */
function objPopup(list, obj, installed, apply) {
  if (!list.length) { apply({}); return; }
  var chk = {};
  function line(it) {
    var on = !!chk[it.x.id], nv = settingsFor(it.x, it.role, obj);
    return '<button type="button" role="checkbox" aria-checked="' + on + '" class="chk-item" data-sh="tog" data-id="' + esc(it.x.id) + '"><span class="box" aria-hidden="true"></span><span class="grow"><b>' + esc(exName(it.x)) + '</b><span class="small muted">' + esc(it.s.nom || "Séance") + " · " + (it.x.perso ? "modifié" : "ajouté") + " : " + esc(it.x.s + " × " + it.x.r) + '</span><span class="small st">' + (on ? "Alignement sur le nouvel objectif" : "Conservation de la personnalisation") + "</span>" +
      (on ? '<span class="tiny muted">' + esc(exVals(nv)) + "</span>" : "") + "</span></button>";
  }
  function body() { return list.map(line).join(""); }
  var h = '<h2 id="dlg-t">Tes exercices personnalisés</h2><p class="small muted">Tu as ajouté ou modifié ces exercices dans ' + (installed ? "les séances à venir" : "tes séances") + ". Coche ceux à aligner sur le nouvel objectif.</p>" +
    '<div class="row"><button type="button" class="btn small" data-sh="all">Tout aligner</button><button type="button" class="btn small" data-sh="none">Tout conserver</button></div>' +
    '<div class="chk-list" id="chk-list">' + body() + "</div>" + (installed ? '<p class="tiny muted">Les séances déjà enregistrées ne changent pas, quel que soit ton choix.</p>' : "") +
    '<div class="row spread"><button type="button" class="btn quiet" data-sh="back">Retour</button><button type="button" class="btn primary" data-sh="ok">Changer l\'objectif</button></div>';
  openSheet(h, function (b, close, back) {
    var a = b.dataset.sh;
    if (a === "back") { close(); return; }
    if (a === "ok") { close(); apply(chk); return; }
    if (a === "tog") chk[b.dataset.id] = !chk[b.dataset.id];
    if (a === "all") list.forEach(function (it) { chk[it.x.id] = true; });
    if (a === "none") chk = {};
    var el = back.querySelector("#chk-list"); if (el) el.innerHTML = body();
    if (a === "tog") { var nb = back.querySelector('[data-id="' + b.dataset.id + '"]'); if (nb) nb.focus(); }
  }, true);
}
function whyModels() {
  var h = '<h2 id="dlg-t">Pourquoi ces modèles ?</h2><ul class="small steps">' +
    "<li>Environ 10 séries par muscle et par semaine : au-delà, chaque série en plus rapporte de moins en moins.</li>" +
    "<li>Chaque muscle travaillé au moins deux fois par semaine en full body et en haut / bas ; une fois, avec plus de séries, en push / pull / legs.</li>" +
    "<li>Séries proches de l'échec (RIR 0 à 3) : une large plage de charges fait progresser si l'on finit près de l'échec.</li>" +
    "<li>Force : charges lourdes (3 à 6 répétitions) sur les exercices principaux, repos de 3 min.</li>" +
    "<li>Endurance musculaire : séries de 15 à 30 répétitions, repos courts.</li>" +
    "<li>Séances de 1 h 15 au plus, échauffement de 10 min compris ; 11 séries au plus pour un muscle dans une séance.</li></ul>" +
    '<p class="small muted">Sources : Schoenfeld et al., J. Sports Sci. 2017 ; Schoenfeld et al., Sports 2021 ; Robinson et al., Sports Med. 2024 ; Pelland et al., Sports Med. 2026 ; ACSM, prise de position sur l\'entraînement en résistance, 2026.</p>' +
    '<div><button type="button" class="btn wide" data-sh="cancel">Fermer</button></div>';
  openSheet(h, function (b, close) { close(); }, true);
}
function edInstall(d) {
  var editing = d.pid && D.programmes[d.pid];
  var body = '<p class="small">' + esc(d.nom || "Mon programme") + ", du " + esc(fmtLong(d.debut)) + " pendant " + (Math.round(toNum(d.semaines)) || 6) + " semaines.</p>" +
    '<p class="small muted">' + (editing ? "Les séances à venir sont mises à jour. Tes séances déjà notées ne changent pas." : "Il devient ton programme actif. Tes séances déjà notées sont conservées.") + "</p>";
  function go(asComp) {
    var pid = d.pid || ("c-" + rndId(6, "abcdefghijkmnpqrstuvwxyz23456789"));
    d.pid = pid; var p = compile(d, pid);
    if (D.brouillons) delete D.brouillons[d.id];
    S.ed = null;
    if (asComp || D.complement === pid) { freezeAll(false); D.programmes[pid] = p; D.complement = pid; persistNow(); setActive(); S.date = initialDate(); S.view = "jour"; render(); toast("Complément installé : " + p.titre); }
    else installProgram(p, null);
  }
  if (!editing && d.type === "course" && P) {
    dialog("Installer ce programme ?", body.replace("Il devient ton programme actif. ", "") + '<p class="small">Tu as déjà un programme : « ' + esc(P.titre || "programme") + ' ». Le programme de course peut s\'y ajouter en complément, sans le modifier, ou le remplacer.</p>', [
      { label: "Ajouter en complément", cls: "primary", run: function () { go(true); } }, { label: "Remplacer mon programme", run: function () { go(false); } }, { label: "Annuler" }]);
    return;
  }
  dialog(editing ? "Mettre à jour le programme ?" : "Installer ce programme ?", body, [{ label: editing ? "Mettre à jour" : "Installer", cls: "primary", run: function () { go(false); } }, { label: "Annuler" }]);
}
/* Copie d'un programme installé (créé ici ou reçu d'un coach) : semaine 1 comme point de départ */
function draftFrom(p) {
  if (p.src) { var c = clone(p.src); c.id = "d" + rndId(6, "abcdefghijkmnpqrstuvwxyz23456789"); c.pid = null; c.nom = "Copie de " + (p.titre || "mon programme"); c.debut = nextMonday(); return c; }
  var d = newDraft(), map = {};
  d.nom = "Copie de " + (p.titre || "programme"); d.semaines = p.semaines; d.decharge = !!(p.deload && p.deload.indexOf(p.semaines) >= 0); d.org = null; d.mat = "salle";
  keysOf(p.sessions).forEach(function (k) {
    var def = p.sessions[k], s;
    if (def.kind === "muscu") {
      s = newSess(d, "muscu", def.name);
      def.ex.forEach(function (e) { var x = { id: e.id, code: s.u + (++s.nx), k: exCat(e) }; if (!x.k) { x.n = e.name; x.mu = e.mu || {}; x.gr = e.gr || ""; } x.s = e.sets[0]; x.r = e.reps[0]; x.rir = e.rir[0]; x.rest = e.rest; x.b = { s: e.sets[0], r: e.reps[0] }; x.perso = true; if (e.note) x.note = e.note; s.ex.push(x); });
    } else if (def.kind === "course") {
      var pl = def.plan && (def.plan[0] || {}); s = newSess(d, "cardio", def.name); s.sport = def.sport || "course";
      if (pl && pl.fr) { s.ctype = "fractionne"; s.fr = clone(pl.fr); } else { s.ctype = def.ctype || "ef"; s.duree = 45; }
    } else if (def.kind === "sport") { s = newSess(d, "sport", def.name); s.duree = def.duree || 90; }
    if (s) { d.seances.push(s); map[k] = s.u; }
  });
  var v = p.versions[keysOf(p.versions)[0]];
  d.jours = v.jours.map(function (j) { return j.map(function (t) { return map[t.replace(/\?$/, "")]; }).filter(Boolean); });
  return d;
}

/* ---------- Réglages : mon programme créé ---------- */
function objWeeks() {
  var t = todayStr(), w0 = t < P.debut ? 1 : weekOf(t), out = [];
  if (w0 <= P.semaines) out.push({ v: w0, l: t < P.debut ? "Dès le début du programme, " + fmtLong(P.debut) : "Dès la prochaine séance" + (function () { for (var i = 0; i < 14; i++) { var dd = addDays(t, i), pl = plannedFor(dd) || []; if (pl.some(function (x) { var df = P.sessions[x]; return df && df.kind === "muscu" && !hasData(seance(dd, x)); })) return ", " + fmtLong(dd); } return ""; })() });
  if (w0 + 1 <= P.semaines && t >= P.debut) out.push({ v: w0 + 1, l: "Dès la semaine " + (w0 + 1) + ", " + fmtLong(mondayOf(w0 + 1)) });
  return out;
}
function objSheet() {
  if (!P || !P.src || todayStr() > lastDay()) return "";
  var d = P.src, ws = objWeeks(), pend = S.objPend, h = '<div class="scale"><div class="scale-q"><span>Objectif</span></div><div class="seg stack">';
  OBJS.forEach(function (o) {
    if (!objOk(d.mat, o.v)) return;
    var shown = pend || d.obj;
    h += '<button type="button" data-act="objpick" data-v="' + o.v + '" aria-pressed="' + (shown === o.v) + '">' + esc(o.l + (o.v === d.obj ? " · actuel" : "")) + "</button>";
  });
  h += "</div></div>";
  if (pend && ws.length) {
    if (!S.objFrom || !ws.some(function (w) { return w.v === S.objFrom; })) S.objFrom = ws[ws.length - 1].v;
    h += '<div class="note info stack"><p><b>Passer en ' + esc(objLabel(pend).toLowerCase()) + " ?</b> Les répétitions, le RIR, les repos et les séries d'isolation des séances à venir seront adaptés. Les exercices restent les mêmes.</p>" +
      '<div class="scale"><div class="scale-q"><span>À partir de</span></div><div class="seg stack">' + ws.map(function (w) { return '<button type="button" data-act="objfrom" data-v="' + w.v + '" aria-pressed="' + (S.objFrom === w.v) + '">' + esc(w.l) + "</button>"; }).join("") + "</div></div>" +
      '<p class="small">Les séances déjà enregistrées ne changent jamais.</p><div class="row"><button type="button" class="btn primary small" data-act="objgo">Continuer</button><button type="button" class="btn quiet small" data-act="objcancel">Annuler</button></div></div>';
  }
  if (S.objDone) h += '<div class="note ok">' + esc(S.objDone) + "</div>";
  return h;
}
function objApply() {
  var obj = S.objPend, from = S.objFrom, op = P, d = clone(P.src);
  var list = persoList(d);
  objPopup(list, obj, true, function (align) {
    setObj(d, obj, align);
    var np = compile(d, op.id); np.src.pid = op.id;
    keepWeeks(np, op, from);
    if (op.objHist) np.objHist = op.objHist.slice(); (np.objHist = np.objHist || []).push({ de: op.src.obj, a: obj, semaine: from });
    updateProgram(np);
    var kept = list.filter(function (it) { return !align[it.x.id]; }).length;
    S.objPend = null; S.objFrom = null;
    S.objDone = "Objectif changé : " + objLabel(obj).toLowerCase() + ". Il s'applique dès " + (from <= 1 ? "le début du programme" : "la semaine " + from) + (kept ? ", sauf pour " + kept + " exercice" + (kept > 1 ? "s" : "") + " dont la personnalisation est conservée." : ".");
    render();
  });
}

/* ================= Programmes de course et mixte ================= */
/* Règles (document « Programmes de course à relire ») : surtout du facile (Campos 2022), sortie longue
   jamais plus de 10 % au-dessus de la plus longue des 30 derniers jours, sauf si l'utilisateur force
   (Frandsen 2025), affûtage de 2 semaines à volume réduit (Bosquet 2007), fractionné court puis long
   (Milanović 2015, Wen 2019), temps probable par la formule de Riegel, seuil d'écart selon le niveau
   (Rosenblat 2021). */
var DISTKM = { "5": 5, "10": 10, "21": 21.0975 };
var DISTL = { "5": "5 km", "10": "10 km", "21": "semi-marathon" };
var RUNOBJ = {
  "5": [{ k: "finir", l: "Finir sans marcher", t: null, n: 3, lp: 35 }, { k: "30", l: "Moins de 30 min", t: 1800, n: 3, lp: 45 }, { k: "25", l: "Moins de 25 min", t: 1500, n: 4, lp: 55 }, { k: "22", l: "Moins de 22 min", t: 1320, n: 4, lp: 60 }],
  "10": [{ k: "60", l: "1 h", t: 3600, n: 3, lp: 70 }, { k: "55", l: "55 min", t: 3300, n: 3, lp: 70 }, { k: "50", l: "50 min", t: 3000, n: 4, lp: 75 }, { k: "45", l: "45 min", t: 2700, n: 5, lp: 85 }],
  "21": [{ k: "finir", l: "Finir", t: null, n: 3, lp: 105 }, { k: "120", l: "2 h", t: 7200, n: 3, lp: 110 }, { k: "110", l: "1 h 50", t: 6600, n: 4, lp: 110 }, { k: "105", l: "1 h 45", t: 6300, n: 4, lp: 105 }, { k: "100", l: "1 h 40", t: 6000, n: 5, lp: 105 }, { k: "90", l: "1 h 30", t: 5400, n: 5, lp: 105 }]
};
var RUN_STD = { "5": 8, "10": 10, "21": 12 }, RUN_MIN0 = { "5": 25, "10": 45, "21": 60 }, RUN_MAXW = { "5": 12, "10": 16, "21": 20 };
function riegel(t, d1, d2) { return t * Math.pow(d2 / d1, 1.06); }
function parseRaceTime(v) {
  var t = String(v === undefined || v === null ? "" : v).trim().toLowerCase().replace(/[’']/g, ":").replace(/,/g, ".");
  if (!t) return null;
  var m = t.match(/^(\d+):(\d{1,2}):(\d{1,2})$/); if (m) return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
  m = t.match(/^(\d+):(\d{1,2})$/); if (m) return Number(m[1]) * 60 + Number(m[2]);
  m = t.match(/^(\d+)\s*h\s*(\d{0,2})(?:\s*(?:min|mn|m)?\s*(\d{0,2})\s*s?)?$/); if (m) return Number(m[1]) * 3600 + (m[2] ? Number(m[2]) * 60 : 0) + (m[3] ? Number(m[3]) : 0);
  m = t.match(/^(\d+(?:\.\d+)?)\s*(?:min|mn|m)\s*(\d{0,2})\s*s?$/); if (m) return Math.round(Number(m[1]) * 60) + (m[2] ? Number(m[2]) : 0);
  var n = toNum(t); return n !== null && n > 0 ? Math.round(n * 60) : null;
}
function fmtRace(sec) {
  if (sec === null || sec === undefined || !isFinite(sec)) return "–";
  sec = Math.round(sec); var h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  if (h) return h + " h " + pad(m) + (s ? " min " + pad(s) : "");
  return m + " min" + (s ? " " + pad(s) : "");
}
function fmtPace(spk) { return fmtTm(spk) + "/km"; }
function kmh(spk) { return fmt(3600 / spk, 1) + " km/h"; }
function runObjOf(r) {
  var list = RUNOBJ[r.dist] || [];
  if (r.obj === "libre") {
    var t = parseRaceTime(r.libre); if (!t) return null;
    var best = list.filter(function (o) { return o.t; }).sort(function (a, b) { return Math.abs(a.t - t) - Math.abs(b.t - t); })[0] || list[0];
    return { k: "libre", l: fmtRace(t), t: t, n: best.n, lp: best.lp };
  }
  return list.filter(function (o) { return o.k === r.obj; })[0] || null;
}
function runFinish5(r) { return r.dist === "5" && r.obj === "finir"; }
/* Semaines : depuis la date de course, ou un nombre de semaines, ou la durée standard */
function runWeeks(r) {
  var start = nextMonday(), race, n;
  if (r.date && /^\d{4}-\d{2}-\d{2}$/.test(r.date) && r.date >= start) { race = r.date; n = Math.floor(diffDays(race, start) / 7) + 1; }
  else { n = Math.max(1, Math.min(30, Math.round(toNum(r.weeks) || RUN_STD[r.dist] || 10))); race = addDays(start, n * 7 - 1); }
  return { n: n, race: race, debut: addDays(mondayOfDate(race), -7 * (n - 1)) };
}
function nextL(l, f) { var x = l * (f || 1.1), r = Math.floor(x / 5) * 5; return r - l >= (x - l) / 2 ? r : Math.max(l + 1, Math.floor(x)); }
function r5(x) { return Math.max(15, Math.round(x / 5) * 5); }
function runPhases(n, allegee) {
  var tp = n >= 4 ? 2 : 1, rem = n - tp, spec = Math.min(4, Math.floor(rem / 2)), dev = Math.min(4, rem - spec), base = rem - spec - dev, out = [];
  for (var w = 1; w <= n; w++) {
    var ph = w <= base ? "base" : w <= base + dev ? "dev" : w <= rem ? "spe" : "aff";
    if (allegee && w % 4 === 0 && w <= rem && w < rem) ph = "all";
    out.push(ph);
  }
  return out;
}
var PHASEL = { base: "Base", dev: "Développement", spe: "Spécifique", aff: "Affûtage", all: "Allégée", rec: "Récupération", cm: "Course et marche" };
/* Faisabilité : temps probable (Riegel) et écart acceptable selon le niveau (Rosenblat 2021) */
function runCheck(r) {
  var o = runObjOf(r), res = { o: o };
  if (!o || !o.t || runFinish5(r)) return res;
  var rt = parseRaceTime(r.refTime), rd = toNum(r.refDist);
  if (r.refMode !== "aucune" && rt && rd) {
    res.pred = riegel(rt, rd, DISTKM[r.dist]); res.gap = (res.pred - o.t) / res.pred;
    res.seuil = Number(r.freq) >= 4 ? 0.03 : 0.06;
    if (res.gap > res.seuil) res.propose = Math.ceil(res.pred * (1 - res.seuil) / 30) * 30;
  }
  return res;
}
function runNeed(r) {
  var o = runObjOf(r); if (!o) return null;
  if (runFinish5(r)) return { need: r.can15 === "oui" ? 5 : 8, nice: r.can15 === "oui" ? 7 : 10 };
  var l = Math.max(15, toNum(r.longest) || RUN_MIN0[r.dist]), steps = 0;
  while (l < o.lp && steps < 40) { l = nextL(l); steps++; }
  return { need: steps + 2, steps: steps };
}
/* Séances types */
function fr(effort, recup, reps, series, o) { var f = { mode: "temps", effort: effort, recup: recup, reps: reps, series: series || 1, echauf: 15, calme: 10 }; if (series > 1) f.entre = 3; return Object.assign(f, o || {}); }
function eFrac(lab, f, o) { return Object.assign({ lab: lab, ctype: "fractionne", fr: f }, o || {}); }
function eEf(lab, min, o) { return Object.assign({ lab: lab, ctype: "ef", duree: min }, o || {}); }
function vmaSeq(dist) {
  var S = function (n) { return eFrac("Fractionné", fr(30, 30, n, 2, { pct: 100 })); }, L = function (reps, min, rec) { return eFrac("Fractionné", fr(min * 60, rec, reps, 1, { pct: 95 })); };
  if (dist === "21") return [S(8), L(5, 3, 120), S(10), L(5, 4, 120), S(10), L(4, 5, 150), L(6, 3, 120), L(5, 4, 120)];
  if (dist === "5") return [S(8), L(6, 2, 90), S(10), L(5, 3, 120), S(10), L(6, 3, 120), L(8, 2, 90), L(6, 3, 120)];
  return [S(8), L(6, 2, 90), S(10), L(5, 3, 120), S(10), L(6, 3, 120), L(5, 3, 120), L(6, 3, 120)];
}
function allureSeq(dist, ph) {
  /* [minutes ou km, nombre, récup s] */
  if (dist === "5") return ph === "spe" ? [[1, 5, 120, "km"], [1, 6, 120, "km"], [1.5, 4, 150, "km"], [2, 3, 180, "km"]] : [[2, 6, 90], [3, 5, 120], [4, 4, 120], [3, 6, 120]];
  if (dist === "21") return ph === "spe" ? [[4, 2, 180, "km"], [3, 3, 150, "km"], [5, 2, 180, "km"], [6, 2, 180, "km"]] : [[10, 3, 120], [15, 2, 180], [12, 3, 150], [20, 2, 180]];
  return ph === "spe" ? [[15, 2, 180], [2, 3, 120, "km"], [2, 4, 120, "km"], [2.5, 3, 120, "km"]] : [[6, 3, 120], [8, 3, 120], [12, 2, 180], [10, 3, 120]];
}
function allureEntry(spec, pace, dist) {
  var q = spec[0], n = spec[1], rec = spec[2], km = spec[3] === "km";
  var lab = "Allure " + (dist === "21" ? "semi" : dist === "5" ? "5 km" : "10 km");
  if (!pace) return eFrac(lab, fr(km ? Math.round(q * 330) : q * 60, rec, n, 1, km ? { ress: "6 à 7 sur 10", km: q } : { ress: "6 à 7 sur 10" }), {});
  return eFrac(lab, fr(km ? Math.round(q * pace) : q * 60, rec, n, 1, km ? { pace: Math.round(pace), km: q } : { pace: Math.round(pace) }), {});
}
/* Programme de course : un créneau par rôle, une consigne par semaine */
function genRun(d) {
  var r = d.run, o = runObjOf(r); if (!o) return null;
  var W = runWeeks(r), n = W.n, pace = o.t ? o.t / DISTKM[r.dist] : null, slots = {};
  function slot(role, nom, day) { slots[role] = { role: role, nom: nom, day: day, plan: [] }; return slots[role]; }
  var race = slot("race", "La course", dow(W.race));
  if (runFinish5(r)) {
    var A = slot("a", "Course A", 1), B = slot("b", "Course B", 3), C = slot("c", "Course C", 6);
    var CM = function (run, walk, k) { return eFrac("Course et marche", fr(run, walk, k, 1, { echauf: 5, calme: 5, marche: true })); };
    var rows = [[CM(60, 120, 8), CM(60, 120, 8), CM(90, 120, 6)], [CM(120, 120, 6), CM(120, 90, 6), CM(180, 120, 5)], [CM(180, 90, 5), CM(240, 90, 4), CM(300, 120, 3)],
      [CM(360, 90, 3), CM(480, 120, 2), CM(600, 120, 2)], [CM(600, 90, 2), eEf("Course continue", 15), eEf("Course continue", 20)],
      [eEf("Course continue", 20), eFrac("Accélérations", fr(30, 60, 6, 1, { echauf: 15, calme: 5, ress: "un peu plus vite, 6 sur 10" })), eEf("Course continue", 22)],
      [eEf("Course continue", 24), eFrac("Accélérations", fr(45, 60, 6, 1, { echauf: 15, calme: 5, ress: "un peu plus vite, 6 sur 10" })), eEf("Course continue", 26)],
      [eEf("Course facile", 20), eFrac("Allure 5 km", fr(60, 90, 4, 1, { echauf: 15, calme: 5, ress: "allure de course, 7 sur 10" })), null]];
    if (r.can15 === "oui") rows = rows.slice(3);
    var ext = [[eEf("Course continue", 28), eFrac("Accélérations", fr(45, 60, 6, 1, { echauf: 15, calme: 5, ress: "un peu plus vite, 6 sur 10" })), eEf("Course continue", 28)],
      [eEf("Course continue", 30), eFrac("Accélérations", fr(60, 60, 5, 1, { echauf: 15, calme: 5, ress: "un peu plus vite, 6 sur 10" })), eEf("Course continue", 30)]];
    var last = rows.pop(), body = rows.slice(), want = n - 1;
    if (want >= body.length + 2) body = body.concat(ext);
    while (body.length < want) body.splice(Math.min(body.length - 1, 1), 0, body[0]);
    if (body.length > want) { var keep = []; for (var i = 0; i < want; i++) keep.push(body[Math.round(i * (body.length - 1) / Math.max(1, want - 1))]); body = want > 0 ? keep : []; }
    body.push(last);
    body.forEach(function (row, i) { A.plan.push(row[0]); B.plan.push(row[1]); C.plan.push(row[2]); race.plan.push(null); });
    race.plan[n - 1] = { lab: "Le 5 km", chrono: { dist: 5, race: true }, role: "race" };
    A.plan.push(null); B.plan.push(eEf("Récupération", 20, { ctype: "recup" })); C.plan.push(eEf("Course facile", 25)); race.plan.push(null);
    return { W: W, o: o, slots: slots, phases: body.map(function () { return "cm"; }).concat(["rec"]) };
  }
  var ns = o.n, vma = slot("vma", "Fractionné", 1), allure = slot("allure", "Allure " + (r.dist === "21" ? "semi" : r.dist === "5" ? "5 km" : "10 km"), ns >= 4 ? 5 : 3), sl = slot("sl", "Sortie longue", 6), ef = ns >= 4 ? slot("ef", "Endurance", 3) : null, ef2 = ns >= 5 ? slot("ef2", "Endurance courte", 0) : null;
  var ph = runPhases(n, r.allegee !== false), seq = vmaSeq(r.dist), vi = 0, ai = { dev: 0, spe: 0 };
  var l0 = Math.max(15, toNum(r.longest) || RUN_MIN0[r.dist]), cur = l0, need = runNeed(r), build = ph.filter(function (p) { return p === "base" || p === "dev" || p === "spe"; }).length;
  var fac = r.force && need && need.steps > build && build > 0 ? Math.pow(o.lp / l0, 1 / build) : 1.1;
  var noRef = r.refMode === "aucune" && o.t, midW = 0;
  var firstSpe = ph.indexOf("spe") + 1; midW = firstSpe > 1 ? firstSpe - 1 : 0; if (midW && ph[midW - 1] === "all") midW--;
  var hist = [];
  for (var w = 1; w <= n; w++) {
    var p = ph[w - 1], slw = null, e;
    if (p === "base" || p === "dev" || p === "spe") { cur = Math.min(o.lp, nextL(cur, fac)); slw = cur; }
    else if (p === "all") slw = r5(cur * 0.75);
    else if (w === n - 1) slw = r5(cur * 0.6);
    var mx = Math.max.apply(null, [l0].concat(hist.slice(-4)));
    sl.plan.push(slw ? eEf("Sortie longue", slw, { role: "sl", warn: slw > mx * 1.1 + 0.01 ? Math.round((slw / mx - 1) * 100) : 0 }) : null);
    if (slw) hist.push(slw);
    /* fractionné VMA */
    if (w === 1 && o.t) e = { lab: "Test de 6 minutes", test6: true };
    else if (p === "base") e = eFrac("Lignes droites", fr(20, 60, 6, 1, { echauf: 30, calme: 5, ress: "accélérations progressives, 7 sur 10" }));
    else if (p === "all") e = eFrac("Fractionné", fr(30, 30, 6, 2, { pct: 100 }));
    else if (p === "aff") e = w === n ? (pace ? eFrac("Rappel d'allure", fr(60, 60, 6, 1, { pace: Math.round(pace) })) : eFrac("Rappel", fr(60, 60, 6, 1, { ress: "allure de course" }))) : eFrac("Fractionné", fr(180, 120, 3, 1, { pct: 95 }));
    else { e = JSON.parse(JSON.stringify(seq[Math.min(vi, seq.length - 1)])); vi++; }
    vma.plan.push(e);
    /* allure de course */
    if (w === 1 && noRef) e = { lab: "5 km chronométré", chrono: { dist: 5 } };
    else if (w === midW && o.t) e = { lab: (r.dist === "21" ? "10 km" : "5 km") + " chronométré", chrono: { dist: r.dist === "21" ? 10 : 5 } };
    else if (p === "all") e = null;
    else if (p === "base") e = eFrac("Fartlek", fr(60, 90, 6, 1, { echauf: 15, calme: 10, ress: "un peu plus vite, 6 sur 10" }));
    else if (p === "dev" || p === "spe") { var sq = allureSeq(r.dist, p); e = allureEntry(sq[Math.min(ai[p], sq.length - 1)], pace, r.dist); ai[p]++; }
    else e = w === n ? null : allureEntry(r.dist === "21" ? [3, 2, 180, "km"] : r.dist === "5" ? [1, 3, 120, "km"] : [2, 2, 120, "km"], pace, r.dist);
    allure.plan.push(e);
    if (ef) ef.plan.push(eEf("Endurance", p === "all" ? 35 : p === "aff" ? (w === n ? 30 : 25) : p === "base" ? Math.min(45, 35 + 5 * (w - 1)) : p === "spe" ? 50 : 45));
    if (ef2) ef2.plan.push(p === "aff" || p === "all" ? null : eEf("Endurance courte", 30));
    race.plan.push(w === n ? { lab: "Le " + DISTL[r.dist], chrono: { dist: DISTKM[r.dist], race: true }, role: "race" } : null);
  }
  if (W.race && dow(W.race) <= 1) vma.plan[n - 1] = null;
  /* semaine de récupération (Sports Medicine – Open 2025 ; J Sports Sci Med) */
  vma.plan.push(null); race.plan.push(null); if (ef2) ef2.plan.push(null);
  if (ef) { ef.plan.push(eEf("Récupération", 30, { ctype: "recup" })); allure.plan.push(eEf("Course facile", 35)); }
  else allure.plan.push(eEf("Course facile", 30));
  sl.plan.push(eEf("Course facile", r.dist === "21" ? 45 : 40));
  return { W: W, o: o, slots: slots, phases: ph.concat(["rec"]) };
}
/* Mixte : 2 séances de course, 2 de musculation (OMS : Bull 2020 ; course et musculation séparées : Schumann 2022) */
var MIXTE_MU = {
  salle: [["Musculation A", [X("squat", 3, "10–12"), X("dc-barre", 3, "10–12"), X("tirage-vert-large", 3, "10–12"), X("sdtr-barre", 3, "10–12"), X("gainage", 2, "30–45 s")]],
    ["Musculation B", [X("fentes", 3, "10 par jambe"), X("dm-halt", 3, "10–12"), X("tirage-horiz-serre", 3, "12–15"), X("hip-thrust", 3, "12–15"), X("gainage-lat", 2, "20–30 s")]]],
  halt: [["Musculation A", [X("squat-halt", 3, "10–12"), X("dc-halt", 3, "10–12"), X("row-1b", 3, "10–12"), X("sdtr-halt", 3, "10–12"), X("gainage", 2, "30–45 s")]],
    ["Musculation B", [X("fentes", 3, "10 par jambe"), X("dm-halt", 3, "10–12"), X("row-1b", 3, "12–15"), X("hip-thrust", 3, "12–15"), X("gainage-lat", 2, "20–30 s")]]],
  street: [["Musculation A", [X("squat", 3, "15–20", VIDE, true), X("pompes", 3, "8–15"), X("row-inv", 3, "8–12"), X("superman", 3, "10–15"), X("gainage", 2, "30–45 s")]],
    ["Musculation B", [X("fentes", 3, "10 par jambe", VIDE, true), X("dips", 3, "6–12"), X("tractions", 3, "3–8"), X("hip-thrust", 3, "12–15", CHAISE, true), X("gainage-lat", 2, "20–30 s")]]],
  /* Sans matériel : séries proches de l'échec, charge légère efficace (Schoenfeld et al., J Strength Cond Res 2017) ;
     pompes comparables au développé couché (Kikuchi & Nakazato 2017) ; tronc et hanches contre les blessures
     de course des débutants (Leppänen et al., Br J Sports Med 2024) */
  corps: CORPS
};
function genMixteRun(n) {
  var CM = function (run, walk, k) { return eFrac("Course et marche", fr(run, walk, k, 1, { echauf: 5, calme: 5, marche: true })); };
  var V = function (k) { return eFrac("Course variée", fr(30, 90, k, 1, { echauf: 10, calme: 5, ress: "vif, 7 sur 10" })); };
  var A = [CM(120, 120, 6), CM(180, 90, 5), CM(360, 90, 3), CM(600, 120, 2), eEf("Course continue", 20), eEf("Course continue", 22), eEf("Course continue", 25), eEf("Course continue", 27), eEf("Course continue", 30)];
  var B = [CM(60, 90, 8), CM(120, 90, 6), V(6), V(8), eFrac("Course variée", fr(30, 30, 6, 2, { echauf: 10, calme: 5, ress: "vif, 7 sur 10" })), eFrac("Course variée", fr(120, 120, 5, 1, { echauf: 10, calme: 5, ress: "vif, 7 sur 10" })), eFrac("Course variée", fr(30, 30, 8, 2, { echauf: 10, calme: 5, ress: "vif, 7 sur 10" })), eFrac("Course variée", fr(120, 120, 6, 1, { echauf: 10, calme: 5, ress: "vif, 7 sur 10" })), eFrac("Course variée", fr(30, 30, 8, 2, { echauf: 10, calme: 5, ress: "vif, 7 sur 10" }))];
  function fit(arr) { if (n >= 9) { var out = arr.slice(0, 9); while (out.length < n) out.push(arr[8]); return out; } var a8 = arr.slice(0, 8), o = []; for (var i = 0; i < n; i++) o.push(a8[Math.round(i * 7 / Math.max(1, n - 1))]); return o; }
  return { a: fit(A), b: fit(B) };
}
function runSlotsTo(d, g) {
  var keep = {};
  d.seances.forEach(function (s) { if (s.role && s.plan) s.plan.forEach(function (e, i) { if (e && e.perso) keep[s.role + "|" + i] = e; }); });
  var old = d.seances.filter(function (s) { return s.role; }).map(function (s) { return s.u; });
  d.seances = d.seances.filter(function (s) { return !s.role; });
  d.jours = d.jours.map(function (j) { return j.filter(function (u) { return old.indexOf(u) < 0; }); });
  keysOf(g.slots).forEach(function (k) {
    var t = g.slots[k]; if (!t.plan.some(Boolean)) return;
    var s = newSess(d, "cardio", t.nom); s.sport = "course"; s.role = t.role; s.plan = t.plan.map(function (e, i) { return keep[t.role + "|" + i] || e; });
    d.seances.push(s); d.jours[t.day].push(s.u);
  });
}
function renfoSlot(d) {
  var had = d.seances.filter(function (s) { return s.renfo; })[0];
  if (d.run && d.run.renfo && !had) {
    var s = newSess(d, "muscu", "Renforcement"); s.renfo = true;
    [X("squat", 3, "4–6"), X("sdtr-barre", 3, "4–6"), X("mollets", 3, "10–15")].forEach(function (m) { var x = newEx(d, s, m.k); x.b = { s: m.s, r: m.r }; s.ex.push(x); });
    s.ex[2].note = "Puis 3 × 5 sauts groupés, bien amortis.";
    s.ex.forEach(function (x) { x.s = x.b.s; x.r = x.b.r; x.rir = "2"; x.rest = x.k === "mollets" ? "1 min 30" : "3 min"; x.perso = true; });
    d.seances.push(s); d.jours[2].push(s.u);
  } else if (!(d.run && d.run.renfo) && had) {
    d.seances = d.seances.filter(function (s) { return s !== had; }); d.jours = d.jours.map(function (j) { return j.filter(function (u) { return u !== had.u; }); });
  }
}
function regenRun(d) {
  if (d.type === "course") {
    var g = genRun(d); if (!g) return;
    d.semaines = g.W.n + 1; d.debut = g.W.debut; d.phases = g.phases; d.raceDate = g.W.race;
    runSlotsTo(d, g); renfoSlot(d);
  } else if (d.type === "mixte") {
    var n = Math.max(4, Math.min(12, Math.round(toNum(d.semaines) || 8))), m = genMixteRun(n);
    d.semaines = n; d.phases = null;
    var old = d.seances.filter(function (s) { return s.mixte; }).map(function (s) { return s.u; });
    d.seances = d.seances.filter(function (s) { return !s.mixte && !s.role; }); d.jours = [[], [], [], [], [], [], []];
    (MIXTE_MU[d.mat] || MIXTE_MU.halt).forEach(function (t, i) {
      var s = newSess(d, "muscu", t[0]); s.mixte = true;
      t[1].forEach(function (mm) { var x = newEx(d, s, mm.k); x.b = { s: mm.s, r: mm.r }; if (mm.note) x.note = mm.note; if (mm.zero) x.zero = true; if (mm.ech) x.ech = true; s.ex.push(x); });
      s.ex.forEach(function (x) { x.s = x.b.s; x.r = x.b.r; x.rir = "2"; x.rest = d.mat === "corps" ? (CAT[x.k] && CAT[x.k].time ? "1 min" : "1 min 30") : exIso(x) ? "1 min 30" : "2 min"; });
      d.seances.push(s); d.jours[i === 0 ? 0 : 4].push(s.u);
    });
    [["a", "Course A", m.a, 2], ["b", "Course B", m.b, 6]].forEach(function (t) {
      var s = newSess(d, "cardio", t[1]); s.sport = "course"; s.role = t[0]; s.mixte = true; s.plan = t[2]; d.seances.push(s); d.jours[t[3]].push(s.u);
    });
    void old;
  }
}
/* Texte et minutes d'une consigne */
function entryMin(e) { if (!e) return 0; if (e.test6) return 40; if (e.chrono) return Math.round((e.chrono.race ? 0 : 25) + (e.chrono.dist || 5) * 6); return e.duree ? toNum(e.duree) || 0 : e.fr ? fmtMinutes(e.fr) || 0 : 0; }
function entryText(e) {
  if (!e) return "Repos";
  if (e.test6) return "Test de 6 minutes : il mesure ta VMA.";
  if (e.chrono) return e.chrono.race ? "Le jour de course : note ton temps officiel." : fmt(e.chrono.dist, 0) + " km chronométré : il donne ton temps probable sur la distance visée.";
  if (e.ctype !== "fractionne") return (e.lab || listLabel(CTYPES, e.ctype)) + ", " + fmtDur(toNum(e.duree) || 0) + (e.ctype === "recup" ? ", très facile." : " à allure facile.");
  var f = e.fr || {}, line = fmtLine(f);
  if (f.marche) line = (toNum(f.reps) || 1) + " × (" + fmtSecs(toNum(f.effort)) + " de course, " + fmtSecs(toNum(f.recup)) + " de marche)";
  else if (f.km) line = (toNum(f.reps) || 1) + " × " + fmt(f.km, 1) + " km, " + fmtSecs(toNum(f.recup)) + " de récupération";
  var x = f.pct ? " à " + f.pct + " % de la VMA" : f.pace ? " à " + fmtPace(f.pace) : f.ress ? ", " + f.ress : "";
  return (e.lab ? e.lab + " : " : "") + line + x + ".";
}
function fmtSecs(x) { x = Math.round(x || 0); return x % 60 === 0 ? x / 60 + " min" : x > 60 ? Math.floor(x / 60) + " min " + pad(x % 60) : x + " s"; }
function vmaNow(date) {
  var best = null;
  valuesOf(D.seances).forEach(function (s) { var dt = toNum(s.distanceTest); if (dt && (!date || s.date <= date) && (!best || s.date > best.date)) best = { date: s.date, v: dt / 100 }; });
  return best ? best.v : toNum((D.profil || {}).vma);
}
function chronoSpec(s) { var ci = cardioInfo(s) || {}; return (ci.spec && ci.spec.chrono) || {}; }
function runKm(s) { var c = s.chrono && parseRaceTime(s.chrono.temps); return toNum(s.distance) || toNum(s.distTot) || (c ? toNum(chronoSpec(s).dist) || null : null); }
function runHist(before, days) {
  var from = addDays(before, -(days || 30)), km = 0, min = 0;
  valuesOf(D.seances).forEach(function (s) {
    if (s.date >= before || s.date < from) return;
    var ci = cardioInfo(s); if (!ci || ci.sport !== "course" || !hasData(s)) return;
    km = Math.max(km, runKm(s) || 0); min = Math.max(min, toNum(s.duree) || 0);
  });
  return { km: km, min: min };
}

/* ---------- Éditeur : course et mixte ---------- */
function typeChooser(d) {
  if (d.pid) return "";
  var t = d.type || "muscu";
  return '<section class="sheet"><h2>Que veux-tu préparer ?</h2><div class="types">' +
    [["muscu", "Musculation", "Modèles par matériel et objectif."], ["course", "Course", "5 km, 10 km ou semi-marathon, pour une date de course."], ["mixte", "Mixte", "Course et musculation pour se remettre en forme, sans échéance particulière."]].map(function (o) {
      return '<button type="button" class="type" data-act="ed" data-op="dtype" data-v="' + o[0] + '" aria-pressed="' + (t === o[0]) + '"><b>' + o[1] + "</b><span>" + o[2] + "</span></button>";
    }).join("") + "</div></section>";
}
function runDefaults() { return { dist: "10", obj: "50", libre: "", date: "", weeks: "", freq: 3, longest: 45, refMode: "temps", refDist: "5", refTime: "", can15: "non", allegee: true, renfo: false, force: false }; }
function objHint(o) { return (o.t ? "Allure " + fmtPace(o.t / 1) + " · " : "") + o.n + " séances par semaine · sortie longue jusqu'à " + fmtDur(o.lp); }
function edRun1(d) {
  var r = d.run, h = stepHead(1, "Ta course") + typeChooser(d), list = RUNOBJ[r.dist], W = runWeeks(r), need = runNeed(r), chk = runCheck(r), fin5 = runFinish5(r);
  h += '<section class="sheet"><label class="field"><span>Nom du programme</span>' + edInp("nom", d.nom, 'maxlength="40"') + "</label>";
  h += '<div class="scale"><div class="scale-q"><span>Distance</span></div><div class="seg">' + ["5", "10", "21"].map(function (k) { return '<button type="button" data-act="ed" data-op="rdist" data-v="' + k + '" aria-pressed="' + (r.dist === k) + '">' + (k === "21" ? "Semi-marathon" : k + " km") + "</button>"; }).join("") + "</div></div>";
  h += '<div class="scale"><div class="scale-q"><span>Ton objectif</span></div><div class="types">' + list.map(function (o) {
    var pace = o.t ? o.t / DISTKM[r.dist] : null;
    return '<button type="button" class="type" data-act="ed" data-op="robj" data-v="' + o.k + '" aria-pressed="' + (r.obj === o.k) + '"><b>' + esc(o.l) + "</b>" + (pace ? "<span>Allure " + esc(fmtPace(pace)) + "</span>" : "<span>Au ressenti, sans chrono</span>") + '<span class="hint">' + o.n + " séances par semaine · sortie longue jusqu'à " + esc(fmtDur(o.lp)) + "</span></button>";
  }).join("") + "</div></div>";
  h += '<label class="field"><span>Ou un temps libre</span>' + edInp("run.libre", r.obj === "libre" ? r.libre : "", 'placeholder="ex. 47 min 30 ou 1:52:00"') + "</label>";
  h += '<p class="tiny muted">L\'objectif fixe l\'allure des séances à allure de course, le nombre de séances et la sortie longue la plus longue. Les fractionnés se règlent sur ta VMA, mesurée en semaine 1.</p></section>';
  h += '<section class="sheet"><div class="grid2"><label class="field"><span>Date de la course</span><input type="date" data-col="ed" data-id="" data-path="run.date" value="' + esc(r.date || "") + '" min="' + nextMonday() + '"></label><label class="field"><span>Ou nombre de semaines</span>' + edInp("run.weeks", r.date ? "" : r.weeks, 'inputmode="numeric" placeholder="' + RUN_STD[r.dist] + '"') + "</label></div>";
  var lab = W.n + " semaine" + (W.n > 1 ? "s" : "") + ", du " + fmtLong(W.debut) + " au " + fmtLong(W.race) + ", puis une semaine de récupération.";
  if (need && W.n < need.need && !r.force) {
    h += '<div class="note warn stack"><p><b>' + esc(lab) + "</b> C'est court pour cet objectif : " + (fin5 ? "il faut " + need.need + " semaines pour arriver à courir le 5 km." : "pour allonger ta sortie longue jusqu'à " + fmtDur(runObjOf(r).lp) + " par paliers de 10 % au plus, avec 2 semaines d'affûtage, il en faut " + need.need + ".") + "</p>" +
      '<div class="seg stack">' + (fin5 ? "" : '<button type="button" data-act="ed" data-op="rshort" data-v="easier">Viser un objectif plus accessible</button>') +
      '<button type="button" data-act="ed" data-op="rshort" data-v="later">Préparer une course plus tardive, à partir du ' + esc(fmtLong(addDays(nextMonday(), need.need * 7 - 1))) + "</button>" +
      '<button type="button" data-act="ed" data-op="rshort" data-v="keep">Garder ' + W.n + " semaines quand même</button></div>" +
      '<p class="tiny muted">« Garder » construit le plan avec des paliers de sortie longue plus grands, signalés semaine par semaine. Au-delà de 10 % de plus que la plus longue sortie du mois, le risque de blessure de surmenage augmente (Frandsen, 2025).</p></div>';
  } else if (W.n > RUN_MAXW[r.dist]) h += '<div class="note info"><b>' + esc(lab) + "</b> Les premières semaines seront des semaines de base : endurance facile, lignes droites et sortie longue qui monte doucement.</div>";
  else h += '<div class="note ok"><b>' + esc(lab) + "</b>" + (r.force ? " Paliers de sortie longue plus grands que 10 %, comme tu l'as choisi : ils sont signalés dans le plan." : "") + "</div>";
  h += "</section>";
  h += '<section class="sheet"><div class="titled"><h2>Ton niveau aujourd\'hui</h2><p class="small muted">Sert à construire le plan et à vérifier que l\'objectif est réaliste.</p></div>';
  if (fin5) h += '<div class="scale"><div class="scale-q"><span>Peux-tu déjà courir 15 minutes sans t\'arrêter ?</span></div><div class="seg">' + ["oui", "non"].map(function (v) { return '<button type="button" data-act="ed" data-op="rcan15" data-v="' + v + '" aria-pressed="' + (r.can15 === v) + '">' + (v === "oui" ? "Oui" : "Non") + "</button>"; }).join("") + "</div></div><p class=\"tiny muted\">Oui : le plan commence directement par des blocs de 6 à 10 minutes de course.</p>";
  else {
    h += '<div class="scale"><div class="scale-q"><span>Combien de fois cours-tu par semaine ?</span></div><div class="seg">' + [0, 1, 2, 3, 4].map(function (v) { return '<button type="button" data-act="ed" data-op="rfreq" data-v="' + v + '" aria-pressed="' + (Number(r.freq) === v) + '">' + (v === 4 ? "4 ou plus" : v) + "</button>"; }).join("") + "</div></div>";
    h += '<label class="field"><span>Ta plus longue sortie des 30 derniers jours (min)</span>' + edInp("run.longest", r.longest, 'inputmode="numeric"') + "</label>";
    if (runObjOf(r) && runObjOf(r).t) {
      h += '<div class="scale"><div class="scale-q"><span>Ta référence</span></div><div class="types">' +
        '<button type="button" class="type" data-act="ed" data-op="rref" data-v="temps" aria-pressed="' + (r.refMode !== "aucune") + '"><b>Un temps de course récent</b><span>Une course ou un chrono de 3 à 21 km, des 3 derniers mois.</span></button>' +
        '<button type="button" class="type" data-act="ed" data-op="rref" data-v="aucune" aria-pressed="' + (r.refMode === "aucune") + '"><b>Je n\'en ai pas</b><span>Un 5 km chronométré en semaine 1, avec ses consignes. L\'objectif reste « à confirmer » jusque-là.</span></button></div></div>';
      if (r.refMode !== "aucune") h += '<div class="grid2"><label class="field"><span>Distance (km)</span>' + edInp("run.refDist", r.refDist, 'inputmode="decimal" placeholder="ex. 5"') + '</label><label class="field"><span>Temps</span>' + edInp("run.refTime", r.refTime, 'placeholder="ex. 26:10"') + "</label></div>";
      if (chk.pred) {
        var pr = DISTL[r.dist];
        if (chk.propose && !r.garder) h += '<div class="note warn stack"><p><b>Temps probable au ' + esc(pr) + " : " + esc(fmtRace(chk.pred)) + ".</b> Ton objectif de " + esc(fmtRace(chk.o.t)) + " demande " + fmt(chk.gap * 100, 0) + " % de mieux. En courant " + (Number(r.freq) >= 4 ? "4 fois ou plus" : r.freq + " fois") + " par semaine, on gagne en général jusqu'à " + fmt(chk.seuil * 100, 0) + " % en quelques semaines.</p>" +
          '<div class="seg stack"><button type="button" data-act="ed" data-op="racc" data-v="propose">Viser ' + esc(fmtRace(chk.propose)) + '</button><button type="button" data-act="ed" data-op="racc" data-v="keep">Garder ' + esc(fmtRace(chk.o.t)) + "</button></div>" +
          '<p class="tiny muted">Temps probable : formule de Riegel. Gain habituel : méta-analyse de Rosenblat, 2021. Ce n\'est qu\'un conseil ; le chrono de mi-parcours refera le calcul.</p></div>';
        else h += '<div class="note ok"><b>Temps probable au ' + esc(pr) + " : " + esc(fmtRace(chk.pred)) + ".</b> " + (chk.gap > 0 ? "Ton objectif demande " + fmt(chk.gap * 100, 0) + " % de mieux." : "Ton objectif est déjà à ta portée : tu peux viser plus vite.") + "</div>";
      } else if (r.refMode === "aucune") h += '<p class="small muted">Objectif à confirmer : le 5 km chronométré de la semaine 1 donnera ton temps probable.</p>';
    }
  }
  h += "</section>";
  h += '<div class="row spread">' + edBtn("quit", "Retour", "quiet") + edBtn("next", "Continuer", "primary") + "</div>";
  return h;
}
function edMixte1(d) {
  var h = stepHead(1, "Mixte, remise en forme") + typeChooser(d), mons = [], m0 = mondayOfDate(todayStr());
  for (var i = 0; i < 10; i++) mons.push(addDays(m0, 7 * i));
  if (mons.indexOf(d.debut) < 0) mons.unshift(d.debut);
  h += '<section class="sheet"><label class="field"><span>Nom du programme</span>' + edInp("nom", d.nom, 'maxlength="40"') + "</label>";
  h += '<div class="grid2"><label class="field"><span>Début, un lundi</span><select data-act="edsel" data-op="debut">' + mons.map(function (x) { return '<option value="' + x + '"' + (x === d.debut ? " selected" : "") + ">" + esc(parse(x).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" })) + "</option>"; }).join("") + "</select></label>" +
    '<label class="field"><span>Nombre de semaines</span><select data-act="edsel" data-op="msem">' + [4, 5, 6, 7, 8, 9, 10, 11, 12].map(function (n) { return '<option value="' + n + '"' + (Number(d.semaines) === n ? " selected" : "") + ">" + n + "</option>"; }).join("") + "</select></label></div>";
  h += '<div class="scale"><div class="scale-q"><span>Ton matériel de musculation</span></div><div class="seg">' + MATS.map(function (m) { return '<button type="button" data-act="ed" data-op="mmat" data-v="' + m.v + '" aria-pressed="' + (d.mat === m.v) + '">' + esc(m.l) + "</button>"; }).join("") + "</div></div>";
  h += '<div class="note info">Chaque semaine : 2 séances de course (une d\'endurance, une plus variée) et 2 séances de musculation de 45 min environ, sur 4 jours différents. Environ 150 minutes d\'activité et 2 séances de renforcement, comme le recommande l\'OMS.' + (Number(d.semaines) >= 9 ? " Objectif : 30 minutes de course sans t'arrêter en fin de programme." : " Avec 9 semaines ou plus, le programme va jusqu'à 30 minutes de course continue.") + "</div>";
  if (d.mat === "corps") h += '<div class="note info">Sans matériel : squats, fentes, pompes, pont fessier et gainage. Chaque mouvement a des variantes de plus en plus difficiles : le carnet te conseille de passer à la suivante quand tu atteins le haut de la fourchette à toutes les séries. Il te faut seulement une chaise et une table stables. Sans barre ni élastique, le dos n\'est travaillé qu\'en extension au sol (superman), pas en tirage.</div>';
  h += '<p class="tiny muted">Intensité au ressenti et à la FC, sans test de VMA. Musculation : 2 séries les 2 premières semaines, puis 3.</p></section>';
  h += '<div class="row spread">' + edBtn("quit", "Retour", "quiet") + edBtn("next", "Continuer", "primary") + "</div>";
  return h;
}
function dayOfSlot(d, u) { for (var i = 0; i < 7; i++) if (d.jours[i].indexOf(u) >= 0) return i; return -1; }
function weekRows(d) {
  var n = Number(d.semaines) || 1, slots = d.seances.filter(function (s) { return s.plan; }), out = [];
  for (var w = 1; w <= n; w++) {
    var items = slots.map(function (s) { var e = s.plan[w - 1]; return e && !e.repos ? { s: s, e: e, day: dayOfSlot(d, s.u) } : null; }).filter(Boolean).sort(function (a, b) { return a.day - b.day; });
    out.push({ w: w, ph: d.phases ? d.phases[w - 1] : null, items: items });
  }
  return out;
}
var PH_CLS = { base: "r-secondaire", dev: "r-principal", spe: "r-spe", aff: "r-aff", all: "r-iso", rec: "r-aff", cm: "r-principal" };
function edPlan2(d) {
  var r = d.run || {}, h = stepHead(2, "Ton plan, semaine par semaine"), o = r.dist ? runObjOf(r) : null;
  if (d.type === "mixte") {
    h += '<section class="sheet ed-list"><h2>Musculation</h2>';
    d.seances.forEach(function (s) { if (s.kind !== "muscu") return; h += '<button type="button" class="log-item ed-sess" data-act="ed" data-op="open" data-u="' + esc(s.u) + '"><span class="row"><b>' + esc(s.nom) + '</b><span class="linkbtn">Modifier</span></span><span class="small muted">' + esc(sessLine(s)) + '</span><span class="tiny muted">' + esc(s.ex.map(exName).join(" · ")) + "</span></button>"; });
    h += "</section>";
  }
  h += '<section class="sheet"><div class="titled"><h2>' + esc(d.type === "course" ? "Le " + DISTL[r.dist] + (o ? (o.t ? " en " + fmtRace(o.t) : ", pour finir") : "") + " · " + (Number(d.semaines) - 1) + " semaines" : "Course · " + d.semaines + " semaines") + '</h2><p class="small muted">Touche une semaine pour modifier ses séances de course.</p></div><div>';
  weekRows(d).forEach(function (x) {
    var tags = x.ph ? '<span class="role ' + (PH_CLS[x.ph] || "r-iso") + '">' + esc(PHASEL[x.ph] || "") + "</span>" : "", warn = "";
    x.items.forEach(function (it) { if (it.e.warn) warn = '<span class="tiny warn-t">Sortie longue : ' + it.e.warn + " % de plus que ta plus longue du mois</span>"; });
    h += '<button type="button" class="log-item ed-week" data-act="ed" data-op="week" data-w="' + x.w + '"><span class="row"><b>Semaine ' + x.w + "</b>" + tags + "</span>" +
      '<span class="small">' + (x.items.length ? x.items.map(function (it) { return esc(JOURS[it.day] + " " + shortEntry(it.e)); }).join(" · ") : "Repos") + "</span>" + warn + "</button>";
  });
  h += "</div></section>";
  if (d.type === "course" && !runFinish5(r)) {
    h += '<section class="sheet"><div class="chk-list">' + (r.dist !== "5" ? '<button type="button" role="checkbox" aria-checked="' + !!r.renfo + '" class="chk-item" data-act="ed" data-op="rrenfo"><span class="box" aria-hidden="true"></span><span class="grow"><b>Ajouter une séance de renforcement</b><span class="small muted">30 min par semaine : squat ou soulevé de terre roumain lourd, mollets, quelques sauts. Améliore l\'économie de course (Llanos-Lagos, 2024).</span></span></button>' : "") +
      '<button type="button" role="checkbox" aria-checked="' + (r.allegee !== false) + '" class="chk-item" data-act="ed" data-op="rall"><span class="box" aria-hidden="true"></span><span class="grow"><b>Semaine allégée toutes les 4 semaines</b><span class="small muted">Décoche pour la remplacer par une semaine normale. L\'affûtage reste.</span></span></button></div></section>';
  }
  h += '<div class="row spread">' + edBtn("prev", "Retour", "quiet") + edBtn("next", "Continuer", "primary") + "</div>";
  return h;
}
function shortEntry(e) {
  if (e.test6) return "test de 6 min"; if (e.chrono) return e.chrono.race ? "la course" : fmt(e.chrono.dist, 0) + " km chrono";
  if (e.ctype !== "fractionne") return (e.lab === "Sortie longue" ? "sortie longue " : e.ctype === "recup" ? "récup. " : "") + fmtDur(toNum(e.duree) || 0);
  var f = e.fr || {};
  if (f.marche) return (toNum(f.reps) || 1) + " × (" + fmtSecs(toNum(f.effort)) + " / " + fmtSecs(toNum(f.recup)) + " marche)";
  if (f.km) return (toNum(f.reps) || 1) + " × " + fmt(f.km, 1) + " km" + (f.pace ? " à " + fmtPace(f.pace) : "");
  return fmtLine(f) + (f.pct ? " à " + f.pct + " %" : f.pace ? " à " + fmtPace(f.pace) : "");
}
function edWeek(d, w) {
  var h = '<div class="ed-head"><p class="small muted">Étape 2 sur 4</p><h1>Semaine ' + w + "</h1></div>";
  d.seances.forEach(function (s, i) {
    if (!s.plan) return; var e = s.plan[w - 1], day = dayOfSlot(d, s.u);
    if (s.role === "race" && !e) return;
    h += '<section class="sheet"><div class="sheet-head"><h2>' + esc((day >= 0 ? JOURS_L[day] + " · " : "") + (e && e.lab ? e.lab : s.nom)) + "</h2>" + (e && e.perso ? '<span class="state alt">Modifiée</span>' : "") + "</div>";
    if (e && (e.test6 || e.chrono)) { h += '<p class="small">' + esc(entryText(e)) + "</p></section>"; return; }
    var ct = !e || e.repos ? "repos" : e.ctype;
    h += '<div class="seg">' + [["repos", "Repos"], ["recup", "Récupération"], ["ef", "Endurance"], ["fractionne", "Fractionné"]].map(function (o) { return '<button type="button" data-act="ed" data-op="wct" data-i="' + i + '" data-w="' + w + '" data-v="' + o[0] + '" aria-pressed="' + (ct === o[0]) + '">' + o[1] + "</button>"; }).join("") + "</div>";
    var p = "seances." + i + ".plan." + (w - 1) + ".";
    if (ct === "ef" || ct === "recup") h += '<label class="field"><span>Durée (min)</span>' + edInp(p + "duree", e.duree, 'inputmode="numeric"') + "</label>";
    else if (ct === "fractionne") {
      var f = e.fr || {};
      h += '<div class="grid2"><label class="field"><span>' + (f.marche ? "Course (s)" : "Effort (s)") + "</span>" + edInp(p + "fr.effort", f.effort, 'inputmode="numeric"') + '</label><label class="field"><span>' + (f.marche ? "Marche (s)" : "Récupération (s)") + "</span>" + edInp(p + "fr.recup", f.recup, 'inputmode="numeric"') + "</label></div>";
      h += '<div class="grid2"><label class="field"><span>Répétitions</span>' + edInp(p + "fr.reps", f.reps, 'inputmode="numeric"') + '</label><label class="field"><span>Séries</span>' + edInp(p + "fr.series", f.series, 'inputmode="numeric"') + "</label></div>";
      h += '<p class="tiny muted">' + esc(entryText(e)) + "</p>";
    }
    h += "</section>";
  });
  h += '<p class="tiny muted">Une séance modifiée ici reste telle quelle si tu changes ensuite l\'objectif ou la durée.</p>';
  h += '<div class="row spread"><span></span>' + edBtn("wclose", "Enregistrer la semaine", "primary") + "</div>";
  return h;
}
function edRecapRun(d) {
  var r = d.run || {}, o = r.dist ? runObjOf(r) : null, N = Number(d.semaines) || 1, h = stepHead(4, "Vérification");
  var per = {}; d.jours.forEach(function (j) { j.forEach(function (u) { var s = sessByU(d, u); if (s && s.role !== "race") per[s.kind] = (per[s.kind] || 0) + 1; }); });
  var txt = d.type === "course" ? "Préparation du " + DISTL[r.dist] + (o && o.t ? ", objectif " + fmtRace(o.t) : ", objectif finir") + " · course le " + fmtLong(d.raceDate) + " · " + (N - 1) + " semaines du " + fmtLong(d.debut) + ", puis une semaine de récupération · " + (per.cardio || 0) + " séances de course par semaine" + (per.muscu ? " et 1 de renforcement" : "") + "."
    : "Mixte remise en forme · " + N + " semaines du " + fmtLong(d.debut) + " au " + fmtLong(addDays(d.debut, N * 7 - 1)) + " · 2 séances de course et 2 de musculation par semaine.";
  h += '<section class="sheet"><h2>Récapitulatif</h2><p class="small">' + esc(txt) + "</p>";
  var forced = d.seances.some(function (s) { return s.plan && s.plan.some(function (e) { return e && e.warn; }); });
  if (forced) h += '<div class="note warn"><b>Sorties longues au-delà de 10 % de progression.</b> Tu as choisi de garder une durée courte ; ces semaines sont signalées dans le plan, et la consigne du jour te le rappellera.</div>';
  h += '<p class="small muted">Tu pourras le modifier ensuite dans Réglages : les changements ne touchent que les séances à venir. Tes séances déjà notées ne changent pas.</p></section>';
  h += '<div class="row spread">' + edBtn("prev", "Retour", "quiet") + edBtn("install", d.pid ? "Mettre à jour le programme" : "Installer le programme", "primary") + "</div>";
  return h;
}
function edRunAct(op, b, d, ed) {
  var r = d.run, v = b.dataset.v;
  switch (op) {
    case "dtype":
      if ((d.type || "muscu") === v) return true;
      d.type = v; d.decharge = false;
      d.seances = d.seances.filter(function (s) { return !s.role && !s.mixte && !s.renfo; }); d.jours = d.jours.map(function (j) { return j.filter(function (u) { return !!sessByU(d, u); }); });
      if (v === "course") { d.run = d.run || runDefaults(); d.nom = d.nom === "Mon programme" || /^Mixte|^Préparation/.test(d.nom) ? "Préparation " + DISTL[d.run.dist] : d.nom; }
      if (v === "mixte") { d.mat = d.mat || "halt"; d.semaines = 8; d.debut = nextMonday(); d.nom = d.nom === "Mon programme" || /^Préparation/.test(d.nom) ? "Mixte remise en forme" : d.nom; d.seances = d.seances.filter(function (s) { return s.kind !== "muscu"; }); }
      if (v === "muscu") { d.semaines = 6; d.decharge = true; d.debut = nextMonday(); }
      regenRun(d); edChange(); return true;
    case "rdist": r.dist = v; r.obj = RUNOBJ[v][Math.min(2, RUNOBJ[v].length - 1)].k; r.libre = ""; r.garder = false; r.force = false; r.longest = Math.max(toNum(r.longest) || 0, RUN_MIN0[v]); if (/^Préparation/.test(d.nom)) d.nom = "Préparation " + DISTL[v]; regenRun(d); edChange(); return true;
    case "robj": r.obj = v; r.libre = ""; r.garder = false; r.force = false; regenRun(d); edChange(); return true;
    case "rfreq": r.freq = Number(v); regenRun(d); edChange(); return true;
    case "rref": r.refMode = v; regenRun(d); edChange(); return true;
    case "rcan15": r.can15 = v; regenRun(d); edChange(); return true;
    case "racc":
      if (v === "propose") { var c = runCheck(r); if (c.propose) { r.obj = "libre"; r.libre = fmtRace(c.propose); } }
      else r.garder = true;
      regenRun(d); edChange(); return true;
    case "rshort":
      if (v === "easier") { var L = RUNOBJ[r.dist], i = 0; L.forEach(function (o, k) { if (o.k === r.obj) i = k; }); if (r.obj === "libre") i = L.length - 1; while (i > 0) { i--; r.obj = L[i].k; r.libre = ""; var nd = runNeed(r); if (runWeeks(r).n >= nd.need) break; } }
      else if (v === "later") { var nn = runNeed(r).need; r.date = addDays(nextMonday(), nn * 7 - 1); r.weeks = ""; }
      else r.force = true;
      regenRun(d); edChange(); return true;
    case "rrenfo": r.renfo = !r.renfo; renfoSlot(d); edChange(); return true;
    case "rall": r.allegee = r.allegee === false; regenRun(d); edChange(); return true;
    case "mmat": d.mat = v; regenRun(d); edChange(); return true;
    case "week": ed.week = Number(b.dataset.w); edTop(); return true;
    case "wclose": ed.week = null; saveDraft(d); edTop(); return true;
    case "wct":
      var s = d.seances[Number(b.dataset.i)], w = Number(b.dataset.w), e = s && s.plan[w - 1];
      if (!s) return true;
      if (v === "repos") s.plan[w - 1] = { lab: e && e.lab || s.nom, repos: true, perso: true };
      else if (v === "fractionne") s.plan[w - 1] = { lab: "Fractionné", ctype: "fractionne", fr: e && e.fr ? e.fr : fr(30, 30, 8, 1, { pct: 100 }), perso: true, role: e && e.role };
      else s.plan[w - 1] = { lab: v === "recup" ? "Récupération" : e && e.lab && e.ctype === "ef" ? e.lab : "Endurance", ctype: v, duree: e && e.duree ? e.duree : v === "recup" ? 30 : 40, perso: true, role: e && e.role };
      edChange(); return true;
  }
  return false;
}

/* ---------- Programme complémentaire (à côté d'un programme de coach ou créé) ---------- */
function compProg() { var c = D.complement && D.programmes[D.complement]; return c && (!P || c.id !== P.id) ? c : null; }
function weekOfProg(p, date) { return Math.floor(diffDays(date, p.debut) / 7) + 1; }
function lastDayProg(p) { return addDays(p.debut, p.semaines * 7 - 1); }
function planSkip(p, t, w) {
  var def = p && p.sessions[t]; if (!def) return true;
  if (def.kind === "course" && def.custom && def.plan && !def.plan[w - 1]) return true;
  if (def.kind === "muscu" && def.ex && def.ex.length && def.ex.every(function (e) { return !e.sets[w - 1]; })) return true;
  return false;
}
function compPlanned(date) {
  var C = compProg(); if (!C || date < C.debut || date > lastDayProg(C)) return [];
  var w = weekOfProg(C, date), v = C.versions[keysOf(C.versions)[0]];
  return (v.jours[dow(date)] || []).filter(function (t) { return !planSkip(C, t, w); });
}
function isCompType(t) { var C = compProg(); return !!(C && C.sessions[t] && !(P && P.sessions[t])); }
function progIdFor(type, date) { var C = compProg(); if (isCompType(type)) return C.id; return inBlock(date) ? P.id : null; }
function compConflicts() {
  var C = compProg(); if (!C || !P) return [];
  var out = [], cw = Math.max(1, Math.min(P.semaines, weekOf(todayStr()))), v = versionOf(cw) || versionKeys()[0], cj = C.versions[keysOf(C.versions)[0]].jours;
  for (var i = 0; i < 7; i++) {
    var pt = (P.versions[v].jours[i] || []).map(function (t) { return P.sessions[t.replace(/\?$/, "")]; }).filter(Boolean);
    var ct = (cj[i] || []).map(function (t) { return C.sessions[t]; }).filter(Boolean);
    var pRun = pt.some(function (d) { return d.kind === "course"; }), cHard = ct.filter(function (d) { return d.role === "vma" || d.role === "allure"; });
    if (pRun && cHard.length) out.push({ t: "Ton coach prévoit déjà de la course le " + JOURS_L[i] + ".", d: "Avec le complément, tu ferais deux séances intenses de course ce jour-là. Conseil : préviens ton coach, ou déplace la séance du complément." });
    var legs = pt.some(function (d) { if (d.kind !== "muscu") return false; var n = 0; d.ex.forEach(function (e) { var mu = (CAT[exCat(e)] || {}).mu || e.mu || {}; n += (mu.quadri || 0) + (mu.ischios || 0); }); return n >= 2; });
    if (legs && ct.some(function (d) { return d.role === "sl"; })) out.push({ t: "Sortie longue le même jour qu'une séance de jambes de ton coach (" + JOURS_L[i] + ").", d: "Conseil : déplace la sortie longue à un autre jour, ou fais-la avant la musculation." });
  }
  var nRun = 0; for (var k = 0; k < 7; k++) { nRun += (P.versions[v].jours[k] || []).filter(function (t) { var d = P.sessions[t.replace(/\?$/, "")]; return d && d.kind === "course"; }).length + (cj[k] || []).filter(function (t) { return C.sessions[t] && C.sessions[t].kind === "course"; }).length; }
  if (nRun >= 6) out.push({ t: nRun + " séances de course par semaine en tout.", d: "C'est beaucoup avec un programme de coach : parles-en avec lui." });
  return out;
}
function compSheet() {
  var C = compProg(); if (!C) return "";
  var h = '<div class="note info stack"><p><b>Complément : ' + esc(C.titre || "programme de course") + ".</b> Du " + esc(fmtLong(C.debut)) + " au " + esc(fmtLong(lastDayProg(C))) + ". Il s'ajoute à ton programme sans le modifier ; un nouveau lien de ton coach le garde en place.</p>" +
    '<div class="row"><button type="button" class="btn small" data-act="compedit">Modifier le complément</button><button type="button" class="btn small quiet" data-act="comprm">Retirer</button></div></div>';
  compConflicts().forEach(function (x) { h += '<div class="note warn"><b>' + esc(x.t) + "</b> " + esc(x.d) + "</div>"; });
  return h;
}

/* ---------- Séances spéciales : test de 6 minutes, chrono, jour de course ---------- */
function bodyTest6(date, s, id) {
  var h = checkin(s, id) + '<div class="hr"></div><div class="target"><h3>Pourquoi ce test</h3><p class="small">Il mesure ta VMA, la vitesse que tu tiens environ 6 minutes. Les distances visées de tes fractionnés en découlent.</p></div>';
  h += '<div class="section"><h3>Comment faire</h3><ol class="steps small"><li>Sur une piste ou un parcours plat et mesuré, de préférence.</li><li>15 min d\'échauffement facile, puis 3 accélérations de 20 s.</li><li>Cours 6 minutes à l\'allure la plus rapide que tu peux tenir jusqu\'au bout, sans partir trop vite.</li><li>Note la distance parcourue, puis 10 min de retour au calme en trottinant.</li></ol></div>';
  h += '<label class="field"><span>Distance parcourue en 6 minutes (m)</span>' + inp("seances", id, "distanceTest", s.distanceTest, 'inputmode="numeric" placeholder="ex. 1450"') + "</label>";
  var dist = toNum(s.distanceTest);
  if (dist) { var v = dist / 100; h += '<div class="note ok"><b>VMA estimée : ' + fmt(v, 1) + " km/h</b> (" + esc(fmtPace(3600 / v)) + "). Tes répétitions de 30 s viseront environ " + Math.round(v / 3.6 * 30) + " m, celles de 3 min environ " + Math.round(v / 3.6 * 180 * 0.95) + " m.</div>"; }
  h += '<p class="tiny muted">Pas de piste ? Une montre GPS suffit ; la mesure sera un peu moins précise.</p>';
  return h + '<div class="hr"></div>' + arretBlock(s, id) + bilan(s, id, true, { duree: true, charge: true });
}
function bodyChrono(date, s, id, spec) {
  var prog = D.programmes[s.programme] || (isCompType(s.type) ? compProg() : P), run = prog && prog.run, dist = toNum(spec.dist) || 5, c = s.chrono || {}, t = parseRaceTime(c.temps), h = checkin(s, id) + '<div class="hr"></div>';
  if (spec.race) h += '<div class="target"><h3>Le jour J</h3><p class="small">Échauffe-toi 10 à 15 min, pars à ton allure visée sans t\'emballer sur le premier kilomètre, puis note ton temps officiel.' + (run && runObjOf(run) && runObjOf(run).t ? " Objectif : " + esc(fmtRace(runObjOf(run).t)) + ", soit " + esc(fmtPace(runObjOf(run).t / DISTKM[run.dist])) + "." : "") + "</p></div>";
  else h += '<div class="target"><h3>Pourquoi ce chrono</h3><p class="small">Il donne ton temps probable sur la distance visée, et permet d\'ajuster les allures des semaines suivantes.</p><ol class="steps small"><li>15 min d\'échauffement facile, puis 3 accélérations de 20 s.</li><li>' + fmt(dist, 0) + " km le plus vite possible en restant régulier, sur un parcours plat.</li><li>Note ton temps, puis 10 min de retour au calme.</li></ol></div>";
  h += '<div class="grid2"><label class="field"><span>' + (spec.race ? "Temps officiel" : "Temps") + "</span>" + inp("seances", id, "chrono.temps", c.temps, 'placeholder="ex. 24:40 ou 1:52:30"') + '</label><label class="field"><span>Distance</span><input type="text" value="' + esc(fmt(dist, dist % 1 ? 3 : 0) + " km") + '" disabled></label></div>';
  if (t) {
    h += '<p class="small">Allure moyenne : <b>' + esc(fmtPace(t / dist)) + "</b> (" + esc(kmh(t / dist)) + ").</p>";
    var o = run ? runObjOf(run) : null;
    if (spec.race) {
      h += '<div class="note ok"><b>' + (o && o.t ? (t <= o.t ? "Objectif atteint : " : "Objectif de " + fmtRace(o.t) + " manqué de " + fmtRace(t - o.t) + " : ") : "Course terminée : ") + esc(fmtRace(t)) + ".</b> Ce temps devient ta nouvelle référence ; il apparaît dans Progrès. La semaine qui suit est une semaine de récupération : pas d\'intensité les 2 premiers jours.</div>";
      h += '<div class="row"><button type="button" class="btn" data-act="edstartrun">Préparer une nouvelle course</button></div>';
    } else if (run && o && o.t) {
      var pred = riegel(t, dist, DISTKM[run.dist]), gap = (pred - o.t) / o.t;
      h += '<div class="note ' + (Math.abs(gap) > 0.02 ? "warn" : "ok") + ' stack"><p><b>Temps probable au ' + esc(DISTL[run.dist]) + " : " + esc(fmtRace(pred)) + ".</b> " + (Math.abs(gap) <= 0.02 ? "Ton objectif de " + esc(fmtRace(o.t)) + " reste adapté." : gap > 0 ? "C'est " + fmt(gap * 100, 0) + " % de plus que ton objectif de " + esc(fmtRace(o.t)) + "." : "C'est " + fmt(-gap * 100, 0) + " % de mieux que ton objectif de " + esc(fmtRace(o.t)) + " : tu peux viser plus vite.") + "</p>" +
        (Math.abs(gap) > 0.02 ? '<div><button type="button" class="btn small primary" data-act="runadj" data-id="' + esc(id) + '">Ajuster les allures pour la suite</button></div>' : "") + "</div>";
    }
  }
  return h + '<div class="hr"></div>' + arretBlock(s, id) + bilan(s, id, true, { duree: true, charge: true });
}
function runAdjust(id) {
  var s = D.seances[id]; if (!s) return;
  var prog = D.programmes[s.programme], run = prog && prog.run, spec = chronoSpec(s); if (!run || !spec.dist) return;
  var t = parseRaceTime((s.chrono || {}).temps), o = runObjOf(run); if (!t || !o || !o.t) return;
  var pred = riegel(t, toNum(spec.dist) || 5, DISTKM[run.dist]), newT = Math.round(pred / 30) * 30, cw = s.semaine || 1;
  var oldP = o.t / DISTKM[run.dist], newP = newT / DISTKM[run.dist], items = [{ k: "obj", t: "Objectif", v: fmtRace(o.t) + " → " + fmtRace(newT), d: "Temps probable d'après ton chrono : " + fmtRace(pred), on: true },
    { k: "allure", t: "Séances à allure de course", v: fmtPace(oldP) + " → " + fmtPace(newP), d: "Semaines " + (cw + 1) + " à " + (prog.semaines - 1), on: true }];
  keysOf(prog.sessions).forEach(function (k) { var df = prog.sessions[k]; if (df.plan) df.plan.forEach(function (e, i) { if (e && e.perso && e.fr && e.fr.pace && i + 1 > cw) items.push({ k: k + "|" + i, t: (e.lab || df.name) + ", semaine " + (i + 1), v: "Modifiée à la main : " + fmtPace(e.fr.pace), d: "", on: false }); }); });
  function line(it) { return '<button type="button" role="checkbox" aria-checked="' + it.on + '" class="chk-item" data-sh="tog" data-k="' + esc(it.k) + '"><span class="box" aria-hidden="true"></span><span class="grow"><b>' + esc(it.t) + '</b><span class="small st">' + esc(it.on ? it.v : "Rythme actuel conservé · " + it.v) + "</span>" + (it.d ? '<span class="tiny muted">' + esc(it.d) + "</span>" : "") + "</span></button>"; }
  function body() { return items.map(line).join(""); }
  var h = '<h2 id="dlg-t">Après ton chrono</h2><p class="small muted">' + esc(fmtRace(t)) + " sur " + fmt(toNum(spec.dist) || 5, 0) + " km, soit environ " + esc(fmtRace(pred)) + " au " + esc(DISTL[run.dist]) + ". Coche ce que tu veux adapter pour les semaines suivantes.</p>" +
    '<div class="row"><button type="button" class="btn small" data-sh="all">Tout adapter</button><button type="button" class="btn small" data-sh="none">Tout garder</button></div><div class="chk-list" id="chk-list">' + body() + '</div><p class="tiny muted">Les séances déjà notées ne changent pas.</p>' +
    '<div class="row spread"><button type="button" class="btn quiet" data-sh="back">Plus tard</button><button type="button" class="btn primary" data-sh="ok">Appliquer</button></div>';
  openSheet(h, function (b, close, back) {
    var a = b.dataset.sh;
    if (a === "back") { close(); return; }
    if (a === "tog") items.forEach(function (it) { if (it.k === b.dataset.k) it.on = !it.on; });
    if (a === "all" || a === "none") items.forEach(function (it) { it.on = a === "all"; });
    if (a === "ok") {
      close(); freezeAll(false);
      var np = clone(prog), on = {}; items.forEach(function (it) { on[it.k] = it.on; });
      if (on.obj) { np.run.obj = "libre"; np.run.libre = fmtRace(newT); if (np.src && np.src.run) { np.src.run.obj = "libre"; np.src.run.libre = fmtRace(newT); } np.objectif = np.objectif.replace(/objectif [^·]*?(?= ·|$)/, "objectif " + fmtRace(newT)); }
      keysOf(np.sessions).forEach(function (k) { var df = np.sessions[k]; if (!df.plan) return; df.plan.forEach(function (e, i) {
        if (!e || !e.fr || !e.fr.pace || i + 1 <= cw) return;
        if (e.perso ? on[k + "|" + i] : on.allure) { e.fr.pace = Math.round(newP); if (e.fr.km) e.fr.effort = Math.round(e.fr.km * newP); e.texte = entryText(e); }
      }); });
      D.programmes[np.id] = np; persistNow(); setActive(); render(); toast("Allures mises à jour pour la suite.");
      return;
    }
    var el = back.querySelector("#chk-list"); if (el) el.innerHTML = body();
  }, true);
}
function chronoSheet() {
  var list = valuesOf(D.seances).filter(function (s) { return s.chrono && parseRaceTime(s.chrono.temps); }).sort(byDateDesc);
  if (!list.length) return "";
  return '<section class="sheet"><div class="titled"><h2>Courses et chronos</h2><p class="small muted">Tes temps notés : ils servent de référence pour la préparation suivante.</p></div><dl class="kv">' + list.slice(0, 12).map(function (s) {
    var sp = chronoSpec(s), dk = toNum(sp.dist) || 5, t = parseRaceTime(s.chrono.temps);
    return "<dt>" + esc(fmtShort(s.date)) + "</dt><dd>" + esc((sp.race ? "Course, " : "Chrono, ") + fmt(dk, dk % 1 ? 1 : 0) + " km : " + fmtRace(t) + " (" + fmtPace(t / dk) + ")") + "</dd>";
  }).join("") + "</dl></section>";
}
function lastRef() {
  var best = null;
  valuesOf(D.seances).forEach(function (s) { if (s.chrono && parseRaceTime(s.chrono.temps) && (!best || s.date > best.date)) best = s; });
  if (!best) return null; var sp = chronoSpec(best);
  return { dist: String(toNum(sp.dist) || 5), t: best.chrono.temps, date: best.date };
}

/* ---------- Alertes de surmenage : toujours un conseil, avec une option pour adapter ---------- */
function alertOn(k) { return !(D.vue && D.vue["alerte" + k] === false); }
function alertThr() { var s = (D.vue && D.vue.alerteSens) || "normale"; return s === "sensible" ? { q: 0.3, h: 0.5 } : s === "peu" ? { q: 0.8, h: 1 } : { q: 0.5, h: 0.75 }; }
function alertAHtml(s, id, ci) {
  if (!alertOn("A") || !ci || ci.sport !== "course" || !hasData(s)) return "";
  var km = runKm(s), hh = runHist(s.date); if (!km || !hh.km || km <= hh.km * 1.1) return "";
  var pct = Math.round((km / hh.km - 1) * 100);
  if (s.alerteA === "garder") return '<p class="tiny muted">Sortie ' + pct + " % plus longue que ta plus longue du mois : plan gardé tel quel.</p>";
  if (s.alerteA === "adapter") return '<div class="note ok"><b>Prochaines séances adaptées.</b> Les deux suivantes restent faciles, et ta prochaine sortie longue est plafonnée à ' + esc(fmt(km, 1)) + " km.</div>";
  return '<div class="note warn stack"><p><b>Sortie ' + pct + " % plus longue que ta plus longue du mois</b> (" + esc(fmt(hh.km, 1)) + " km). Au-delà de 10 % de plus, le risque de blessure de surmenage augmente nettement, d'après le suivi de 5 205 coureurs (Frandsen, 2025). C'est un conseil, pas une interdiction.</p>" +
    '<div class="seg stack"><button type="button" data-act="alerta" data-id="' + esc(id) + '" data-v="adapter">Adapter les prochaines séances</button><button type="button" data-act="alerta" data-id="' + esc(id) + '" data-v="garder">Garder mon plan</button></div></div>';
}
function upcomingRuns(from, days) {
  var out = [];
  for (var i = 1; i <= days; i++) {
    var dd = addDays(from, i);
    (plannedFor(dd) || []).forEach(function (t) {
      var def = sessionDef(t); if (!def || def.kind !== "course") return;
      var x = seance(dd, t); if (x && hasData(x)) return;
      var p = isCompType(t) ? compProg() : P, w = isCompType(t) ? weekOfProg(p, dd) : weekOf(dd), pl = def.plan ? def.plan[w - 1] : null;
      out.push({ date: dd, t: t, pl: pl });
    });
  }
  return out;
}
function applyAlertA(id, v) {
  var s = D.seances[id]; if (!s) return;
  s.alerteA = v;
  if (v === "adapter") {
    var km = runKm(s), n = 0, slDone = false;
    upcomingRuns(s.date, 14).forEach(function (u) {
      var isSl = u.pl && u.pl.role === "sl";
      if (isSl && !slDone) { slDone = true; seance(u.date, u.t, true).adapte = { capKm: km, raison: "A", from: s.date }; return; }
      if (n < 2 && u.date <= addDays(s.date, 7)) { n++; if (u.pl && (u.pl.ctype === "fractionne" || u.pl.fr)) seance(u.date, u.t, true).adapte = { ctype: "ef", duree: 40, raison: "A", from: s.date }; }
    });
  }
  persist(); render();
}
function alertPlanHtml(s, id, ci) {
  if (!alertOn("A") || !ci || ci.role !== "sl" || !ci.planDuree || hasData(s) || s.adapte || s.alerteA) return "";
  var hm = runHist(s.date || todayStr()).min; if (!hm || ci.planDuree <= hm * 1.1) return "";
  var cap = Math.floor(hm * 1.1), pct = Math.round((ci.planDuree / hm - 1) * 100);
  return '<div class="note warn stack"><p><b>Prévue : ' + fmtDur(ci.planDuree) + ", soit " + pct + " % de plus que ta plus longue sortie du mois</b> (" + fmtDur(hm) + "). Conseil : la limiter à " + fmtDur(cap) + " (Frandsen, 2025).</p>" +
    '<div class="seg stack"><button type="button" data-act="alertplan" data-id="' + esc(id) + '" data-v="' + cap + '">Limiter à ' + fmtDur(cap) + '</button><button type="button" data-act="alertplan" data-id="' + esc(id) + '" data-v="garder">Garder ' + fmtDur(ci.planDuree) + "</button></div></div>";
}
function adapteNote(s, id) {
  var a = s.adapte; if (!a) return "";
  var why = a.raison === "A" ? (a.from ? "après ta sortie du " + fmtShort(a.from) : "pour rester sous les 10 % de progression") : "à cause des signes de fatigue";
  var what = a.repos ? "jour de repos" : a.capKm ? "distance plafonnée à " + fmt(a.capKm, 1) + " km" : a.ctype === "ef" ? (a.duree || 35) + " min d'endurance facile" : a.duree ? "durée limitée à " + fmtDur(a.duree) : a.court ? "séance raccourcie" : a.facile ? "séance gardée facile" : "séance adaptée";
  return '<div class="note info stack"><p><b>Séance adaptée ' + esc(why) + " :</b> " + esc(what) + '.</p><div><button type="button" class="linkbtn" data-act="unadapt" data-id="' + esc(id) + '">Revenir à la séance prévue</button></div></div>';
}
function fatigueReasons(date) {
  var thr = alertThr(), out = { list: [], pain: false };
  var checks = valuesOf(D.seances).filter(function (s) { return s.date <= date && s.date > addDays(date, -28) && readiness(ckVals(s)); }).sort(function (a, b) { return a.date < b.date ? -1 : 1; });
  if (checks.length >= 5) {
    var last2 = checks.slice(-2).map(function (s) { return readiness(ckVals(s)).avg; }), early = checks.slice(0, -2).map(function (s) { return readiness(ckVals(s)).avg; }), m = avg(early);
    if (last2.every(function (x) { return x < m - thr.q; })) out.list.push("Ton questionnaire « Avant de commencer » est à " + fmt(last2[1], 1) + " sur 5 pour la 2e séance de suite (ta moyenne : " + fmt(m, 1) + ").");
  }
  var recent = [], before = [];
  for (var i = 0; i < 35; i++) { var dd = addDays(date, -i), p = D.pesees[dd], x = p ? parseHours(p.sommeil) : null; if (x !== null) (i < 7 ? recent : before).push(x); }
  if (recent.length >= 3 && before.length >= 5 && avg(before) - avg(recent) >= thr.h) out.list.push("Tes nuits font " + fmtHours(avg(recent)) + " cette semaine (d'habitude " + fmtHours(avg(before)) + ").");
  var zones = {};
  valuesOf(D.seances).forEach(function (s) {
    if (s.date > date || s.date <= addDays(date, -7)) return;
    var z = {}; keysOf((s.bilan || {}).douleurs).forEach(function (k) { if (s.bilan.douleurs[k]) z[k] = 1; }); keysOf((s.arret || {}).zone).forEach(function (k) { if (s.arret.zone[k]) z[k] = 1; });
    keysOf(z).forEach(function (k) { zones[k] = (zones[k] || 0) + 1; });
  });
  keysOf(zones).forEach(function (k) { if (zones[k] >= 2) { out.list.push("Douleur aux " + labelZone(k) + " notée " + zones[k] + " fois en 7 jours."); out.pain = true; } });
  return out;
}
function fatigueBanner(date, types) {
  if (!alertOn("B") || date !== todayStr() || (D.vue && D.vue.fatigueOk && D.vue.fatigueOk[date])) return "";
  var todo = (types || []).filter(function (t) { var x = seance(date, t), def = sessionDef(t); return t !== "REPOS" && def && def.kind !== "repos" && def.kind !== "mensu" && !(x && (hasData(x) || x.adapte)); });
  if (!todo.length) return "";
  var f = fatigueReasons(date); if (!f.list.length) return "";
  return '<div class="note warn stack"><p><b>Signes de fatigue.</b> ' + esc(f.list.join(" ")) + "</p><p class=\"small\">Quand ces mesures baissent, c'est souvent que la charge récente a augmenté (Saw, 2016). Conseil pour aujourd'hui :</p>" +
    '<div class="seg stack">' + [["court", "Raccourcir la séance"], ["facile", "La garder facile"], ["repos", "Prendre un jour de repos"], ["garder", "Garder mon plan"]].map(function (o) { return '<button type="button" data-act="fatigue" data-v="' + o[0] + '">' + o[1] + "</button>"; }).join("") + "</div>" +
    '<p class="tiny muted">Seuils choisis par l\'application, réglables dans Réglages.' + (f.pain ? " Une douleur qui dure se montre à un professionnel de santé." : "") + "</p></div>";
}
function applyFatigue(date, v) {
  if (!D.vue.fatigueOk) D.vue.fatigueOk = {};
  D.vue.fatigueOk[date] = true;
  if (v !== "garder") (plannedFor(date) || []).forEach(function (t) {
    var def = sessionDef(t); if (!def || t === "REPOS" || def.kind === "repos" || def.kind === "mensu") return;
    var x = seance(date, t, true); if (hasData(x)) return;
    if (v === "repos") x.adapte = { repos: true, raison: "B" };
    else if (def.kind === "course") x.adapte = v === "court" ? { court: true, raison: "B" } : { ctype: "ef", duree: 35, raison: "B" };
    else x.adapte = v === "court" ? { court: true, raison: "B" } : { facile: true, raison: "B" };
  });
  persist(); render();
}
function alertesSheet() {
  var sens = (D.vue && D.vue.alerteSens) || "normale";
  return '<section class="sheet"><div class="titled"><h2>Alertes de surmenage</h2><p class="small muted">Des conseils, jamais des interdictions : chaque alerte propose d\'adapter ou de garder ton plan.</p></div>' +
    '<div class="scale"><div class="scale-q"><span>Séance nettement plus longue que d\'habitude</span></div><div class="seg"><button type="button" data-act="alertpref" data-k="A" data-v="1" aria-pressed="' + alertOn("A") + '">Activée</button><button type="button" data-act="alertpref" data-k="A" data-v="0" aria-pressed="' + !alertOn("A") + '">Désactivée</button></div></div>' +
    '<div class="scale"><div class="scale-q"><span>Signes de fatigue</span></div><div class="seg"><button type="button" data-act="alertpref" data-k="B" data-v="1" aria-pressed="' + alertOn("B") + '">Activée</button><button type="button" data-act="alertpref" data-k="B" data-v="0" aria-pressed="' + !alertOn("B") + '">Désactivée</button></div></div>' +
    '<div class="scale"><div class="scale-q"><span>Sensibilité des signes de fatigue</span></div><div class="seg">' + [["sensible", "Sensible"], ["normale", "Normale"], ["peu", "Peu sensible"]].map(function (o) { return '<button type="button" data-act="alertsens" data-v="' + o[0] + '" aria-pressed="' + (sens === o[0]) + '">' + o[1] + "</button>"; }).join("") + "</div></div>" +
    '<p class="tiny muted">Normale : questionnaire 0,5 point sous ta moyenne 2 séances de suite, nuits 45 min plus courtes que d\'habitude, ou même douleur 2 fois en 7 jours. Ces seuils sont des choix de l\'application : aucune étude ne les fixe.</p></section>';
}

/* ================= Planning de la semaine : le carnet ajuste chaque jour ================= */
/* Règles de récupération, appliquées à tous les programmes :
   - 48 h entre deux séances des mêmes muscles (haut/haut, bas/bas) ;
   - 24 h entre le bas du corps et le fractionné (Sporer et Wenger 2003 ; Robineau et al. 2016) ;
   - pas de séance dure des jambes la veille d'un sport intense, pas de fractionné dans les 24 h autour ;
   - au moins un jour de repos par semaine. */
var HAUT_M = { biceps: 1, triceps: 1, epaules: 1, pecs: 1, dorsal: 1, trapezes: 1 }, BAS_M = { quadri: 1, ischios: 1, mollets: 1 };
var PLAN_CACHE = {};
function planMode() { return (D.planning && D.planning.mode) === "fixe" ? "fixe" : "auto"; }
function autoOn() { return !!(P && P.versions && planMode() === "auto"); }
function zonesOf(list) {
  var h = 0, b = 0, t = 0;
  list.forEach(function (x) { var mu = x.mu || {}; keysOf(mu).forEach(function (k) { var v = (mu[k] || 0) * (x.n || 1); t += v; if (HAUT_M[k]) h += v; else if (BAS_M[k]) b += v; }); });
  return t ? { haut: h / t >= 0.3, bas: b / t >= 0.3 } : { haut: false, bas: false };
}
function courseEntry(d, w) { if (!d.plan) return null; return d.custom ? d.plan[w - 1] : d.plan[w - 1] || d.plan[d.plan.length - 1]; }
function profDef(t, d, w) {
  var p = { t: t, haut: false, bas: false, frac: false, long: false, sport: false, dur: false, fixe: false };
  if (!d) return p;
  if (d.kind === "muscu") { var z = zonesOf((d.ex || []).map(function (e) { return { mu: (e.cat && CAT[e.cat] && CAT[e.cat].mu) || e.mu, n: (e.sets && e.sets[w - 1]) || 1 }; })); p.haut = z.haut; p.bas = z.bas; }
  else if (d.kind === "course") {
    var e = courseEntry(d, w) || {};
    if (e.chrono && e.chrono.race) p.fixe = true;
    if (!d.custom || e.test6 || e.chrono || e.ctype === "fractionne" || e.role === "vma" || e.role === "allure") p.frac = true;
    else if (e.role === "sl") p.long = true;
  } else if (d.kind === "sport") p.sport = true;
  else if (d.kind === "tests" || d.kind === "mensu") p.fixe = true;
  p.dur = p.frac || p.sport;
  return p;
}
function profOf(t, w) { return profDef(t, sessionDef(t), w); }
/* Ce qui a vraiment été fait un jour donné (toutes séances confondues) */
/* facile : seulement du cardio facile ce jour-là (récupération ou zone 2), qui n'occupe pas la journée ;
   repos : seulement de la récupération active, le jour compte comme un jour de repos */
function dayActual(date) {
  var a = null, nDur = 0, nZ2 = 0;
  function add(p) { if (!p) return; a = a || { haut: false, bas: false, frac: false, long: false, sport: false, dur: false, cdur: false, names: [] }; ["haut", "bas", "frac", "long", "sport", "dur", "cdur"].forEach(function (k) { a[k] = a[k] || !!p[k]; }); if (p.name) a.names.push(p.name); if (p.easy === "ef") nZ2++; else if (!p.easy) nDur++; }
  valuesOf(D.seances).forEach(function (s) {
    if (s.date !== date) return;
    if (s.smod && s.smod.statut) { var pr = s.smod.par || {}; if (s.smod.statut === "remplace" && pr.k === "sport") add({ sport: true, dur: pr.intensite !== "Légère", name: pr.nom || "Autre sport" }); return; }
    if (!hasData(s)) return;
    if (s.type === LIBRE) { var z = zonesOf((s.liste || []).map(function (it) { var c = CAT[it.k]; return { mu: c ? c.mu : null, n: 1 }; })); add({ haut: z.haut, bas: z.bas, name: "Séance libre" }); return; }
    if (isCardioType(s.type)) { var ci = cardioInfo(s) || {}; add({ frac: ci.ctype === "fractionne", dur: ci.ctype === "fractionne", name: cardioTitle(s), easy: ci.ctype === "recup" || ci.ctype === "ef" ? ci.ctype : "" }); return; }
    var w = s.semaine || (P && inBlock(date) ? weekOf(date) : 1), d = s.plan ? { kind: "muscu", ex: s.plan.ex.map(function (x) { return { mu: x.mu, cat: x.cat, sets: [] }; }) } : sessionDef(s.type);
    var p = profDef(s.type, d || defOf(s), w); p.name = shortName(s.type);
    if (p.sport && stypeEffect(s) === "hard") p.cdur = true;
    if (plusN(s)) { var zp = zonesOf(((s.plan || d || {}).ex || []).map(function (x) { return { mu: (CAT[exCat(x)] || {}).mu || x.mu, n: rowsN(s.sets && s.sets[x.id]) || 1 }; }).concat(plusListe(s).map(function (it) { return { mu: plusMu(it), n: rowsN(s.sets && s.sets[it.u]) }; }).filter(function (x) { return x.n; }))); p.haut = p.haut || zp.haut; p.bas = p.bas || zp.bas; }
    add(p);
  });
  if (a) { a.facile = !nDur; a.repos = !nDur && !nZ2; }
  return a;
}
/* Journée déjà occupée par une vraie séance (un footing facile ne compte pas) */
function dayBusy(date) { var a = dayActual(date); return a && !a.facile ? a : null; }
/* Séances du jour sautées ou remplacées : le carnet ne les repropose pas ce jour-là */
function writtenOff(date) {
  var l = valuesOf(D.seances).filter(function (s) { return s.date === date && s.smod && s.smod.statut && P && P.sessions[s.type]; }).map(function (s) { return s.type; });
  if (PLAN_SANS && PLAN_SANS.date === date && l.indexOf(PLAN_SANS.t) < 0) l.push(PLAN_SANS.t);
  return l;
}
/* Jour où la prévision place la séance t, autre que date */
function prochainJour(wp, date, t) { for (var k = wp.start; k < 7; k++) if (wp.asg[k] === t && wp.days[k] !== date) return JOURS_L[k]; return null; }
var PLAN_SANS = null; /* simulation : la semaine si la séance t n'est pas faite le jour date, éventuellement remplacée par « par » */
function reportJour(date, t, par) {
  var mon = mondayOfDate(date); if (!autoOn() || !inBlock(date) || mon !== mondayOfDate(todayStr())) return null;
  var wp; PLAN_SANS = { date: date, t: t, par: par || null };
  try { wp = weekPlan(mon); } finally { PLAN_SANS = null; }
  return prochainJour(wp, date, t);
}
function doneTypes(date) {
  var out = [];
  valuesOf(D.seances).forEach(function (s) { if (s.date === date && P && P.sessions[s.type] && (hasData(s) && !(s.smod && s.smod.statut === "saute")) && !(s.smod && s.smod.statut === "remplace") && !plusSeul(s)) out.push(s.type); });
  if (P) keysOf(P.sessions).forEach(function (t) { if (replacedDone(date, t) && out.indexOf(t) < 0) out.push(t); });
  return out;
}
function plj(date, create) { D.plj = D.plj || {}; if (!D.plj[date] && create) D.plj[date] = {}; return D.plj[date] || {}; }
/* Sports à jours variables */
function flexTypes() { return P ? keysOf(P.sessions).filter(function (t) { return P.sessions[t].kind === "sport"; }) : []; }
function flexOf(t) {
  var st = D.planning && D.planning.sports && D.planning.sports[P.id + ":" + t]; if (st) return st;
  var d = P.sessions[t] || {}; if (d.flex) return d.flex;
  var days = {}, n = 0;
  keysOf(P.versions).forEach(function (k, i) { var c = 0; P.versions[k].jours.forEach(function (j, di) { if (j.indexOf(t) >= 0) { days[di] = 1; c++; } }); if (i === 0) n = c; });
  return { fois: n || 1, jours: keysOf(days).map(Number).sort() };
}
/* Séances de la semaine (modèle), hors repos et séances à jour fixe */
function weekItems(w) {
  var k0 = keysOf(P.versions)[0], items = [];
  P.versions[k0].jours.forEach(function (j) { j.forEach(function (t) {
    var opt = t.slice(-1) === "?", b = opt ? t.slice(0, -1) : t, d = P.sessions[b];
    if (!d || b === "REPOS" || d.kind === "repos" || d.kind === "sport" || planSkip(P, b, w)) return;
    var p = profOf(b, w); if (p.fixe) return;
    items.push({ t: b, opt: opt });
  }); });
  flexTypes().forEach(function (t) { var f = flexOf(t); for (var i = 0; i < (f.fois || 0); i++) items.push({ t: t, flex: true }); });
  return items;
}
function prioOf(it, w) {
  if (it.flex) return 100;
  if (it.opt) return 4;
  var pr = P.priorites; if (pr && pr.indexOf(it.t) >= 0) return 60 - 6 * pr.indexOf(it.t);
  var p = profOf(it.t, w), d = sessionDef(it.t) || {};
  if (d.kind === "muscu") return P.run ? 12 : 40 - (p.haut && !p.bas ? 0 : 4);
  if (p.frac || p.long) return 34;
  return 20;
}
function pairRule(a, b) {
  if (!a || !b) return null;
  if (a.haut && b.haut) return { c: Infinity, why: "deux séances du haut du corps à moins de 48 h" };
  if (a.bas && b.bas) return { c: Infinity, why: "deux séances du bas du corps à moins de 48 h" };
  if (a.cdur && (b.bas || b.frac)) return { c: 6, why: (b.bas ? "bas du corps" : "fractionné") + " le lendemain de combats très durs ou d'une compétition" };
  if (a.frac && b.frac) return { c: 5, why: "deux séances de fractionné à moins de 48 h" };
  if ((a.bas && b.frac) || (a.frac && b.bas)) return { c: 4, why: "bas du corps et fractionné à moins de 24 h d'écart" };
  if (a.bas && b.sport) return { c: 4, why: "bas du corps la veille d'un sport intense" };
  if ((a.frac && b.sport) || (a.sport && b.frac)) return { c: 3, why: "fractionné à moins de 24 h d'un sport intense" };
  if ((a.long && b.frac) || (a.frac && b.long)) return { c: 3, why: "sortie longue et fractionné à moins de 24 h" };
  if (a.sport && b.bas) return { c: 1, why: "bas du corps le lendemain d'un sport intense" };
  if (a.sport && b.haut) return { c: 0.5, why: "" };
  if (a.haut && b.sport) return { c: 0.5, why: "" };
  return null;
}
function pairCost(a, b) { var r = pairRule(a, b); return r ? r.c : 0; }
function sameDay(a, b) { if (!a || !b) return 0; if ((a.haut && b.haut) || (a.bas && b.bas) || (a.bas && b.frac) || (a.frac && b.bas) || (a.frac && b.sport) || (a.sport && b.frac) || (a.bas && b.sport) || (a.sport && b.bas)) return Infinity; return 0; }
function mergeP(a, b) { if (!a) return b; if (!b) return a; var o = {}; ["haut", "bas", "frac", "long", "sport", "dur", "cdur"].forEach(function (k) { o[k] = !!(a[k] || b[k]); }); return o; }
/* Calcul de la semaine : ce qui est fait, ce qui reste, et la meilleure façon de placer le reste */
function flexUnknown(date) {
  if (date !== todayStr()) return false; var ft = flexTypes()[0]; if (!ft) return false;
  var pj = plj(date); return !pj.sambo && !pj.choix && flexOf(ft).jours.indexOf(dow(date)) >= 0 && !dayBusy(date) && !writtenOff(date).length;
}
/* nf : aujourd'hui sans le sport à jours variables (réponse pas encore donnée) */
function weekPlan(mon, nf) {
  if (nf === undefined) nf = flexUnknown(todayStr()) && mondayOfDate(todayStr()) === mon;
  var key = mon + "|" + todayStr() + "|" + (nf ? 1 : 0) + (PLAN_SANS ? "|" + PLAN_SANS.date + PLAN_SANS.t + (PLAN_SANS.par || "") : ""); if (PLAN_CACHE[key]) return PLAN_CACHE[key];
  var today = todayStr(), w = weekOf(mon), days = [], items = weekItems(w), done = [], fixed = {};
  for (var i = 0; i < 7; i++) days.push(addDays(mon, i));
  /* fixes : mensurations, tests, jour de course */
  days.forEach(function (d) { (plannedBaseFixed(d) || []).forEach(function (t) { (fixed[d] = fixed[d] || []).push(t); }); });
  /* séances faites (avant aujourd'hui, et aujourd'hui si déjà notée) */
  var pool = items.map(function (x) { return x; }), cardioCompte = false;
  /* séances abandonnées pour la semaine */
  valuesOf(D.seances).forEach(function (s) { if (days.indexOf(s.date) >= 0 && s.smod && s.smod.statut && s.smod.suite === "abandon") for (var k = 0; k < pool.length; k++) if (pool[k].t === s.type) { pool.splice(k, 1); return; } });
  avDe(w).forEach(function (s) { for (var k = 0; k < pool.length; k++) if (pool[k].t === s.type) { pool.splice(k, 1); return; } });
  days.forEach(function (d) {
    if (d > today) return;
    doneTypes(d).filter(function (t) { var x = seance(d, t); return !(x && x.avSem); }).forEach(function (t) { for (var k = 0; k < pool.length; k++) if (pool[k].t === t) { done.push({ t: t, date: d }); pool.splice(k, 1); return; } });
    /* une activité cardio notée hors programme compte pour la séance de course du programme qui lui correspond */
    cardioOf(d).forEach(function (c) { if (!realData(c)) return; for (var k = 0; k < pool.length; k++) { var df = P.sessions[pool[k].t]; if (df && df.kind === "course" && cardioFits(c, pool[k].t, w)) { if (d === today) cardioCompte = true; done.push({ t: pool[k].t, date: d }); pool.splice(k, 1); return; } } });
  });
  var start = days.indexOf(today) >= 0 ? days.indexOf(today) : mon > today ? 0 : 7, hist = [], restDays = 0;
  days.forEach(function (d, i) { if (i < start) { var a = dayActual(d); hist[i] = a; if (!a || a.repos) restDays++; } });
  var prevDay = dayActual(addDays(mon, -1));
  /* aujourd'hui : séance déjà notée, choix imposé, réponse au sport */
  var forced = {}, todayDone = start < 7 && start === days.indexOf(today) ? dayActual(today) : null;
  /* un footing facile en plus n'occupe pas la journée ; la zone 2 empêche seulement de la compter comme repos */
  var z2Today = !!(todayDone && todayDone.facile && !todayDone.repos && !cardioCompte); if (todayDone && todayDone.facile && !cardioCompte) todayDone = null;
  if (start < 7 && days[start] === today) {
    var pj = plj(today), ft = flexTypes()[0], off = writtenOff(today);
    var chgT = pj.choix && pj.choix !== "REPOS" ? seance(today, pj.choix) : null;
    if (chgT && chgT.pour && !hasData(chgT)) forced[start] = { t: pj.choix };
    else if (todayDone) forced[start] = { done: true, p: todayDone };
    else if (PLAN_SANS && PLAN_SANS.date === today) forced[start] = PLAN_SANS.par ? { t: PLAN_SANS.par } : { rest: true };
    else if (pj.choix && off.indexOf(pj.choix) < 0) forced[start] = pj.choix === "REPOS" ? { rest: true } : { t: pj.choix };
    else if (pj.sambo === "oui" && ft && off.indexOf(ft) < 0) forced[start] = { t: ft };
    else if (off.length) forced[start] = { rest: true };
    else if (pj.sambo === "non" || nf) forced[start] = { noflex: true };
  }
  /* jours à venir : réponse donnée à l'avance au sport à jours variables */
  var ftA = flexTypes()[0];
  if (ftA) days.forEach(function (d, i) { if (i < start || d <= today || forced[i]) return; var a = plj(d).sambo; if (a === "oui") forced[i] = { t: ftA }; else if (a === "non") forced[i] = { noflex: true }; });
  /* jours à venir : séance déjà sautée ou remplacée à l'avance */
  days.forEach(function (d, i) {
    if (i < start || d <= today) return; var of2 = writtenOff(d); if (!of2.length) return;
    var x = valuesOf(D.seances).filter(function (s) { return s.date === d && s.pour && s.ajoutee && P.sessions[s.type]; })[0], ps = PLAN_SANS && PLAN_SANS.date === d ? PLAN_SANS.par : null;
    if (ps || x) forced[i] = { t: ps || x.type }; else if (!(forced[i] && forced[i].t && of2.indexOf(forced[i].t) < 0)) forced[i] = { rest: true };
  });
  var free = []; for (var j = start; j < 7; j++) free.push(j);
  var best = { cost: Infinity, asg: null }, W = w;
  var uniq = function (arr) { var seen = {}; return arr.filter(function (x) { var k = x.t + (x.flex ? "f" : ""); if (seen[k]) return false; seen[k] = 1; return true; }); };
  function profIt(it) { return profOf(it.t, W); }
  function dfs(k, left, asg, cost, prevP, rests, extra) {
    if (cost >= best.cost) return;
    if (k === free.length) {
      var drop = 0; left.forEach(function (x) { drop += prioOf(x, W); });
      var noRest = rests === 0 ? 30 : 0;
      var tot = cost + drop + noRest;
      if (tot < best.cost) best = { cost: tot, asg: asg.slice(), left: left.slice() };
      return;
    }
    var di = free[k], dte = days[di], fx = fixed[dte] || [], f = forced[di], fxP = null;
    fx.forEach(function (t) { fxP = mergeP(fxP, profOf(t, W)); });
    function place(it, idx) {
      var p = it ? profIt(it) : null, all = mergeP(p, fxP), c = pairCost(prevP, all) + (it ? sameDay(p, fxP) : 0);
      /* risque : séance dure des jambes la veille d'un jour où le sport est possible et pas encore placé */
      if (p && (p.bas || p.frac) && di < 6 && dte === today) {
        var nxt = (di + 1) % 7, fl = flexTypes()[0];
        if (fl && flexOf(fl).jours.indexOf(nxt) >= 0 && left.some(function (x) { return x.flex; })) c += 1.5;
      }
      if (it && it.flex && flexOf(it.t).jours.indexOf(di) < 0) return;
      if (it && it.flex && f && f.noflex) return;
      if (c === Infinity) return;
      var nl = left.slice(); if (idx >= 0) nl.splice(idx, 1);
      asg[di] = it ? it.t : null;
      dfs(k + 1, nl, asg, cost + c, all, rests + (all || (z2Today && dte === today) ? 0 : 1), extra);
      asg[di] = undefined;
    }
    if (f && f.done) { asg[di] = "__done"; dfs(k + 1, left, asg, cost + pairCost(prevP, f.p), f.p, rests, extra); asg[di] = undefined; return; }
    if (f && f.rest) { place(null, -1); return; }
    if (f && f.t) {
      var ix = -1; for (var q = 0; q < left.length; q++) if (left[q].t === f.t) { ix = q; break; }
      var it0 = ix >= 0 ? left[ix] : { t: f.t, flex: P.sessions[f.t] && P.sessions[f.t].kind === "sport", extra: true };
      var p0 = profIt(it0), all0 = mergeP(p0, fxP), nl0 = left.slice(); if (ix >= 0) nl0.splice(ix, 1);
      asg[di] = f.t; dfs(k + 1, nl0, asg, cost + Math.min(pairCost(prevP, all0), 50), all0, rests, extra); asg[di] = undefined; return;
    }
    uniq(left).forEach(function (it) { place(it, left.indexOf(it)); });
    place(null, -1);
  }
  var pv = start > 0 ? hist[start - 1] : prevDay;
  dfs(0, pool, [], 0, pv, restDays, 0);
  var asg = best.asg || [], res = { mon: mon, w: w, days: days, start: start, hist: hist, done: done, fixed: fixed, asg: asg, left: best.left || pool, pool: pool, cost: best.cost, forced: forced };
  PLAN_CACHE[key] = res;
  return res;
}
function cardioFits(c, t, w) { var ci = cardioInfo(c) || {}; return (ci.ctype === "fractionne") === !!profOf(t, w).frac && (c.sport || "course") === "course"; }
/* Jours fixes : séance déjà faite plus tôt dans la semaine, à un autre jour que prévu */
function doneAhead(date, t) {
  var d0 = sessionDef(t); if (!d0 || t === "REPOS" || d0.kind === "repos" || d0.kind === "tests" || d0.kind === "mensu") return false;
  var mon = mondayOfDate(date), planned = 0, done = 0, w = weekOf(date);
  for (var i = 0; i < 7; i++) {
    var d = addDays(mon, i); if (d > date) break;
    if ((plannedBase(d) || []).indexOf(t) >= 0) planned++;
    if (d < date && (doneTypes(d).indexOf(t) >= 0 || (d0.kind === "course" && cardioOf(d).some(function (c) { return realData(c) && cardioFits(c, t, w); })))) done++;
  }
  return planned > 0 && done >= planned;
}
function plannedBaseFixed(date) {
  if (!P || date < P.debut) return [];
  if (P.testDay && date === P.testDay) return ["TESTS"];
  var out = [], w = weekOf(date); if (w > P.semaines) return [];
  if (date === P.debut && P.sessions.MENSU && !P.cree) out.push("MENSU");
  var k0 = keysOf(P.versions)[0], d = dow(date);
  (P.versions[k0].jours[d] || []).forEach(function (t) { if (P.sessions[t] && !planSkip(P, t, w) && profOf(t, w).fixe && t !== "MENSU" && t !== "TESTS") out.push(t); });
  return out;
}
/* Ce que le carnet prévoit un jour donné, en mode « ajuste chaque jour » */
function autoPlanned(date) {
  if (P.testDay && date === P.testDay) return ["TESTS"];
  var w = weekOf(date); if (w > P.semaines) return [];
  var today = todayStr(), mon = mondayOfDate(date), out = (plannedBaseFixed(date) || []).slice();
  if (date < today) {
    doneTypes(date).forEach(function (t) { if (out.indexOf(t) < 0) out.push(t); });
    valuesOf(D.seances).forEach(function (s) { if (s.date === date && P.sessions[s.type] && s.smod && s.smod.statut === "remplace" && out.indexOf(s.type) < 0) out.push(s.type); });
    var pj = plj(date); if (pj.propose && out.indexOf(pj.propose) < 0 && !doneTypes(date).length && !isSkipped(seance(date, pj.propose))) out.push(pj.propose);
    return out;
  }
  var wp = weekPlan(mon), di = dow(date), t = wp.asg[di];
  if (t && t !== "__done" && out.indexOf(t) < 0) out.push(t);
  doneTypes(date).forEach(function (x) { if (out.indexOf(x) < 0) out.push(x); });
  if (date === today) {
    var pj2 = plj(today), prop = t && t !== "__done" ? t : null;
    if ((pj2.propose || null) !== prop && !doneTypes(date).length && !writtenOff(date).length) { plj(today, true).propose = prop; persist(); }
  }
  return out;
}
/* ---------- Écrans ---------- */
function flexAsk(date) {
  if (!autoOn() || date < todayStr() || !inBlock(date)) return "";
  var futur = date > todayStr();
  var ft = flexTypes()[0]; if (!ft) return "";
  var f = flexOf(ft), di = dow(date); if (f.jours.indexOf(di) < 0) return "";
  if (dayBusy(date) && !(plj(date).sambo)) return "";
  var wp = weekPlan(mondayOfDate(date)), doneN = wp.done.filter(function (x) { return x.t === ft; }).length, pj = plj(date), nm = P.sessions[ft].name;
  var extra = doneN >= (f.fois || 0);
  if (extra && pj.sambo !== "oui" && doneN > (f.fois || 0)) return "";
  var h = '<section class="sheet"><div class="sheet-head"><h2>' + esc(nm) + (futur ? " " + JOURS_L[di] : " ce soir") + " ?</h2></div>";
  h += '<p class="small muted">' + (futur && !extra ? "Si tu sais déjà que tu iras ce jour-là, dis-le : le carnet organise les autres jours autour. Tu pourras changer d'avis jusqu'au jour même." : extra ? "Ce serait ton " + (doneN + 1) + "e de la semaine : le carnet retirera la séance la moins prioritaire pour garder un jour de repos." : "Tu peux y aller " + joursTxt(f.jours) + ". Réponds quand tu sais, même en fin de journée : la semaine s'ajuste.") + "</p>";
  if (!pj.sambo && !extra && !futur) { var fr = weekPlan(mondayOfDate(date), false), nfp = weekPlan(mondayOfDate(date), true); if (fr.asg[di] === ft && fr.cost + 2 < nfp.cost) h += '<p class="small"><b>Conseil :</b> ce soir est un bon soir pour y aller, la fin de semaine se place mieux.</p>'; }
  h += '<div class="seg" role="group">' + [["oui", "Oui"], ["non", "Non"], ["", "Je ne sais pas encore"]].map(function (o) { return '<button type="button" data-act="flexans" data-d="' + date + '" data-v="' + o[0] + '" aria-pressed="' + ((pj.sambo || "") === o[0]) + '">' + o[1] + "</button>"; }).join("") + "</div>";
  return h + "</section>";
}
var JOURS_L = ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"];
function joursTxt(js) { var l = js.slice().sort().map(function (i) { return JOURS_L[i]; }); return l.length > 1 ? l.slice(0, -1).join(", ") + " ou " + l[l.length - 1] : l[0] || ""; }
function lastWith(date, pred) { for (var i = 1; i <= 7; i++) { var d = addDays(date, -i), a = dayActual(d); if (a && pred(a)) return { d: d, a: a, n: i }; } return null; }
function whyToday(date, t) {
  var w = weekOf(date), p = profOf(t, w), y = dayActual(addDays(date, -1)), out = [];
  if (p.haut) { var lh = lastWith(date, function (a) { return a.haut; }); out.push(lh ? (lh.n === 2 ? "48 h" : lh.n + " jours") + " depuis ta dernière séance du haut du corps" : "pas de séance du haut du corps ces derniers jours"); }
  if (p.bas) { var lb = lastWith(date, function (a) { return a.bas || a.frac; }); if (lb && lb.n >= 2) out.push(lb.n + " jours depuis ta dernière séance dure des jambes"); }
  var wp = weekPlan(mondayOfDate(date));
  uniqT(wp.left.concat(wp.pool)).forEach(function (o) { if (o === t || (P.sessions[o] && P.sessions[o].kind === "sport")) return; var r = pairRule(y, profOf(o, w)); if (r && r.c >= 3 && out.length < 3) out.push(shortName(o) + " attend : " + r.why); });
  return out.length ? out.join(" ; ") + "." : "";
}
function uniqT(arr) { var s = {}, o = []; arr.forEach(function (x) { var t = x.t || x; if (!s[t]) { s[t] = 1; o.push(t); } }); return o; }
function autoTodayNote(date, types) {
  if (!autoOn() || date !== todayStr() || !inBlock(date)) return "";
  var wp = weekPlan(mondayOfDate(date)), di = dow(date), t = wp.asg[di], pj = plj(date), h = "";
  var y = addDays(date, -1), yp = plj(y);
  if (y >= P.debut && yp.propose && !doneTypes(y).length && !(seance(y, yp.propose) && seance(y, yp.propose).smod) && !yp.vu)
    h += '<section class="sheet"><div class="sheet-head"><h2>Hier</h2></div><p class="small"><b>' + esc(shortName(yp.propose)) + " était proposée, rien n'est noté.</b> Faite ou sautée ?</p>" +
      '<div class="row"><button type="button" class="btn" data-act="hiernote" data-date="' + y + '">Je la note</button><button type="button" class="btn" data-act="hiersaute" data-date="' + y + '" data-t="' + esc(yp.propose) + '">Sautée</button></div><p class="tiny muted">« Sautée » : hier compte comme un jour de repos.</p></section>';
  var lastSkip = seance(y, yp.propose || "") || null;
  if (lastSkip && lastSkip.smod && lastSkip.smod.statut === "saute" && (!dayActual(y) || dayActual(y).repos) && !dayBusy(date)) h += '<div class="note info"><b>Hier compte comme repos.</b> Tu peux t\'entraîner aujourd\'hui.</div>';
  if (t && t !== "__done" && !doneTypes(date).length && !isReplaced(date, t) && !(seance(date, t) && seance(date, t).pour)) {
    var flexT = flexTypes()[0], isFlex = t === flexT, why = isFlex ? "" : whyToday(date, t);
    var label = pj.choix ? "Choisie par toi" + (pj.force ? ", malgré le conseil" : "") : (!isFlex && flexAsk(date) && !pj.sambo ? "Proposée si pas de " + esc((P.sessions[flexT] || {}).name || "sport").toLowerCase() : "Proposée aujourd'hui");
    h += '<div class="note info stack"><p><b>' + esc(shortName(t)) + " : " + label + ".</b>" + (why ? " Pourquoi : " + esc(why) : "") + '</p><div>' + (pj.choix ? ' <button type="button" class="linkbtn" data-act="autreraz">Revenir à la proposition</button>' : "") + "</div></div>";
  } else if (!t && !avDe(wp.w + 1).some(function (s) { return s.date === date; }) && !doneTypes(date).length && !dayActual(date) && !writtenOff(date).length) {
    h += '<div class="note ok stack"><p><b>' + (flexUnknown(date) ? "Si pas de " + esc(P.sessions[flexTypes()[0]].name.toLowerCase()) + " ce soir : repos conseillé." : "Repos conseillé aujourd\'hui.") + "</b> " + (pj.choix === "REPOS" ? "Tu l'as choisi." : "C'est ce qui laisse le plus de place aux séances qui restent, en respectant la récupération.") + '</p><div><button type="button" class="linkbtn" data-act="autreseance">Choisir une séance quand même</button></div></div>';
  }
  if (wp.left.length) {
    var lt = uniqT(wp.left).filter(function (x) { return !(P.sessions[x] && P.sessions[x].kind === "sport"); });
    if (lt.length) h += '<div class="note warn stack"><p><b>' + esc(lt.map(shortName).join(", ")) + (lt.length > 1 ? " ne rentrent" : " ne rentre") + " plus cette semaine.</b> Il ne reste pas assez de jours en respectant les temps de récupération et un jour de repos. Conseil : " + (lt.length > 1 ? "elles sont abandonnées" : "elle est abandonnée") + ", la semaine prochaine repart normalement." + (t && t !== "__done" ? " Pour la faire aujourd'hui quand même : « Changer », sur la séance du jour.</p></div>" : "</p><div class=\"row\">" +
      lt.map(function (x) { return '<button type="button" class="btn small quiet" data-act="forcer" data-t="' + esc(x) + '">Faire ' + esc(shortName(x)) + " aujourd'hui quand même</button>"; }).join("") + "</div></div>");
  }
  return h;
}
function weekCard(date) {
  if (!autoOn() || !inBlock(date)) return "";
  var mon = mondayOfDate(date), wp = weekPlan(mon), today = todayStr(), h = '<section class="sheet"><div class="sheet-head"><h2>Cette semaine</h2></div><div class="wk">';
  wp.days.forEach(function (d, i) {
    var st, names;
    if (d < today || (d === today && dayActual(d))) {
      var a = dayActual(d), sk = valuesOf(D.seances).filter(function (s) { return s.date === d && s.smod && s.smod.statut === "saute"; });
      names = a ? a.names.join(", ") : "Repos";
      st = a ? "✓ faite" : sk.length ? sk.map(function (s) { return shortName(s.type); }).join(", ").toLowerCase() + " sautée" : "repos";
    } else {
      var t = wp.asg[i], fx = wp.fixed[d] || [];
      names = fx.concat(t && t !== "__done" ? [t] : []).map(shortName).join(", ") || "Repos";
      st = d === today ? "aujourd'hui" : "prévision";
    }
    h += '<div class="wk-row' + (d === today ? " now" : "") + '"><span class="wk-d">' + esc(fmtDayName(d)) + " " + Number(d.slice(8)) + '</span><span class="wk-t">' + esc(names) + '</span><span class="wk-s">' + esc(st) + "</span></div>";
  });
  var reste = {}, ordre = [];
  wp.pool.forEach(function (x) { if (!reste[x.t]) { reste[x.t] = 0; ordre.push(x.t); } reste[x.t]++; });
  var asgToday = wp.asg.slice(wp.start);
  var rest = ordre.map(function (t) { var n = reste[t]; return (n > 1 ? n + " × " : "") + shortName(t); });
  h += '</div><p class="small"><b>Reste à faire :</b> ' + (rest.length ? esc(rest.join(", ")) : "rien, la semaine est complète") + ".</p>";
  return h + '<p class="tiny muted">Pas de jour fixe : chaque jour, le carnet propose la séance qui respecte les temps de récupération, selon ce que tu as déjà fait. La suite de la semaine est une prévision.</p></section>';
}
/* Conseil pour faire la séance t un jour donné : { st: ok | maybe | warn, why } */
function evalSeance(date, t, wp) {
  var w = wp.w, di = dow(date), p = profOf(t, w), r = pairRule(dayActual(addDays(date, -1)), p), fx = null; (wp.fixed[date] || []).forEach(function (x) { fx = mergeP(fx, profOf(x, w)); });
  if (sameDay(p, fx) === Infinity) return { st: "warn", why: "le même jour qu'une autre séance dure" };
  if (r && r.c >= 3) return { st: "warn", why: r.why };
  var nx = (di + 1) % 7, fl = flexTypes()[0];
  if (fl && t !== fl && (p.bas || p.frac) && di < 6 && flexOf(fl).jours.indexOf(nx) >= 0 && wp.pool.some(function (x) { return x.t === fl; })) return { st: "warn", why: "veille d'un jour où tu pourrais aller au " + P.sessions[fl].name.toLowerCase() };
  return { st: t === wp.asg[di] ? "ok" : "maybe", why: "" };
}
/* Séances avancées d'une semaine sur l'autre : elles gardent les charges de leur semaine et n'y sont plus proposées */
/* une séance avancée mais jamais notée, sautée ou remplacée revient à sa semaine */
function avDe(w) { return !P ? [] : valuesOf(D.seances).filter(function (s) { return s.avSem && s.programme === P.id && s.semaine === w && s.date < mondayOf(w) && P.sessions[s.type] && !(s.smod && s.smod.statut) && (hasData(s) || s.date >= todayStr()); }); }
/* jours fixes : la première place de la semaine est libérée */
function avRetire(date, base) {
  var n = {}; avDe(weekOf(date)).forEach(function (s) { n[s.type] = (n[s.type] || 0) + 1; });
  return !keysOf(n).length ? base : base.filter(function (t) { if (!n[t]) return true; var k = 0; for (var d = mondayOfDate(date); d < date; d = addDays(d, 1)) if ((plannedBase(d) || []).indexOf(t) >= 0) k++; return k >= n[t]; });
}
function avPossibles(date, wp) {
  var w = wp.w + 1; if (w > P.semaines) return [];
  var pris = avDe(w).map(function (s) { return s.type; });
  return uniqT(weekItems(w)).filter(function (t) { return P.sessions[t].kind !== "sport" && pris.indexOf(t) < 0 && !wp.pool.some(function (x) { return x.t === t; }) && !seance(date, t); });
}
function avDialog(date, t, why) {
  var w = weekOf(date) + 1, id = seanceId(date, t), pris = avDe(w).map(function (s) { return s.type; }).concat(t), n = {};
  weekItems(w).forEach(function (x) { var k = pris.indexOf(x.t); if (k >= 0) { pris.splice(k, 1); return; } n[x.t] = (n[x.t] || 0) + 1; });
  var reste = keysOf(n).map(function (x) { return (n[x] > 1 ? n[x] + " × " : "") + shortName(x); }).join(", ");
  openSheet('<h2 id="dlg-t">Avancer ' + esc(shortName(t)) + ' ?</h2><p class="small">Tu fais aujourd\'hui la séance de la <b>semaine ' + w + "</b>, avec ses charges. Elle ne sera plus proposée la semaine prochaine.</p>" + (why ? '<div class="note warn">Déconseillée aujourd\'hui : ' + esc(why) + ".</div>" : "") +
    '<p class="small"><b>Il te restera en semaine ' + w + " :</b> " + esc(reste || "rien") + '.</p><div class="row"><button type="button" class="btn primary grow" data-sh="ok">Avancer</button><button type="button" class="btn quiet" data-sh="cancel">Annuler</button></div>', function (b, close) {
    close(); if (b.dataset.sh !== "ok") return;
    var s = seance(date, t, true); s.semaine = w; s.avSem = 1; s.ajoutee = true; persist(); render(); voirBloc("sess-" + id);
  }, true);
}
function autreSheet(date) {
  var wp = weekPlan(mondayOfDate(date)), di = dow(date), cur = wp.asg[di], rows = [];
  var cand = uniqT(wp.pool).filter(function (t) { return !(P.sessions[t].kind === "sport"); });
  cand.forEach(function (t) { var e = evalSeance(date, t, wp); rows.push({ t: t, st: e.st, why: e.why }); });
  var h = '<h2 id="dlg-t">Choisir une autre séance</h2><div class="pick-list">';
  rows.forEach(function (r) { h += '<button type="button" class="pick ' + r.st + '" data-sh="pick" data-t="' + esc(r.t) + '" data-st="' + r.st + '" data-why="' + esc(r.why) + '"><span><b>' + esc(sessionDef(r.t).name) + '</b><span class="small">' + esc(r.st === "ok" ? "Conseillée aujourd'hui." : r.st === "maybe" ? "Possible aujourd'hui." : "Déconseillée aujourd'hui : " + r.why + ".") + '</span></span><span class="chev" aria-hidden="true">›</span></button>'; });
  h += '<button type="button" class="pick" data-sh="pick" data-t="REPOS" data-st="maybe"><span><b>Repos</b><span class="small">' + (cur ? "Possible : la séance proposée sera replacée plus tard si elle rentre." : "Conseillé aujourd'hui.") + '</span></span><span class="chev" aria-hidden="true">›</span></button>';
  var av = avPossibles(date, wp);
  if (av.length) h += '<p class="av-h">Avancer de la semaine ' + (wp.w + 1) + "</p>" + av.map(function (t) { var e = evalSeance(date, t, wp), f = wp.done.filter(function (x) { return x.t === t; })[0]; return '<button type="button" class="pick ' + e.st + '" data-sh="av" data-t="' + esc(t) + '" data-why="' + esc(e.st === "warn" ? e.why : "") + '"><span><b>' + esc(sessionDef(t).name) + '</b><span class="small">' + (e.st === "warn" ? "Déconseillée aujourd'hui : " + esc(e.why) + "." : "Possible aujourd'hui." + (f ? " Dernière faite " + esc(JOURS_L[dow(f.date)]) + "." : "")) + '</span></span><span class="chev" aria-hidden="true">›</span></button>'; }).join("");
  wp.done.filter(function (x) { return av.indexOf(x.t) < 0; }).forEach(function (x) { h += '<div class="pick off"><span><b>' + esc(sessionDef(x.t).name) + '</b><span class="small">Déjà faite ' + esc(JOURS_L[dow(x.date)]) + ".</span></span></div>"; });
  h += '</div><p class="tiny muted">Tu peux choisir une séance déconseillée : le carnet te dira pourquoi avant de l\'ouvrir.</p><div><button type="button" class="btn wide" data-sh="cancel">Annuler</button></div>';
  openSheet(h, function (b, close) {
    if (b.dataset.sh === "cancel") { close(); return; }
    var t = b.dataset.t;
    if (b.dataset.sh === "av") { close(); avDialog(date, t, b.dataset.why); return; }
    if (b.dataset.st === "warn") { close(); forcerDialog(date, t, b.dataset.why, cur); return; }
    close(); var pj = plj(date, true); pj.choix = t; delete pj.force; persist(); render(); window.scrollTo(0, 0);
  }, true);
}
function forcerDialog(date, t, why, cur) {
  var nm = t === "REPOS" ? "Repos" : sessionDef(t).name, alt = cur && cur !== t && cur !== "__done" ? cur : null;
  var btns = [];
  if (alt) btns.push({ label: "Faire " + shortName(alt) + " à la place", cls: "primary", run: function () { var pj = plj(date, true); pj.choix = alt; delete pj.force; persist(); render(); } });
  else btns.push({ label: "Choisir autre chose", cls: "primary", run: function () { autreSheet(date); } });
  btns.push({ label: "Faire " + shortName(t) + " quand même", run: function () { var pj = plj(date, true); pj.choix = t; pj.force = true; persist(); render(); window.scrollTo(0, 0); } });
  dialog(nm + " aujourd'hui ?", '<p class="small">Déconseillé : ' + esc(why) + ". La séance risque d'être moins bonne et la fatigue de s'accumuler, avec un risque de surmenage si ça se répète.</p><p class=\"small\">C'est ton choix : le carnet le notera comme une séance faite malgré le conseil.</p>", btns);
}
function planAct(b) {
  var a = b.dataset.act, today = todayStr();
  if (a === "flexans") { var pj = plj(b.dataset.d || today, true), v = b.dataset.v || null; if (pj.sambo === v || !v) delete pj.sambo; else pj.sambo = v; delete pj.choix; delete pj.force; persist(); render(); return; }
  if (a === "autreseance") { autreSheet(today); return; }
  if (a === "autreraz") { var p2 = plj(today, true); delete p2.choix; delete p2.force; persist(); render(); return; }
  if (a === "forcer") { var t = b.dataset.t, wp = weekPlan(mondayOfDate(today)); forcerDialog(today, t, "plus de place cette semaine sans enchaîner des séances qui se gênent", wp.asg[dow(today)]); return; }
  if (a === "hiernote") { S.date = b.dataset.date; S.stripMon = mondayOfDate(S.date); render(); window.scrollTo(0, 0); return; }
  if (a === "fxfaire") { var pf = plj(today, true); pf.choix = b.dataset.t; persist(); render(); return; }
  if (a === "fxrepos") { var pr = plj(today, true); pr.reposOk = true; persist(); render(); return; }
  if (a === "hiersaute") { var s = seance(b.dataset.date, b.dataset.t, true); s.smod = { statut: "saute" }; persist(); render(); return; }
}
function planSheetReglage() {
  var mode = planMode(), h = '<p class="small muted">Valable pour tous tes programmes : celui de ton coach, ceux que tu crées, les programmes de course.</p>';
  h += '<div class="scale"><div class="scale-q"><span>Jours des séances</span></div><div class="seg stack" role="group">' +
    [["auto", "Le carnet ajuste chaque jour", "Adapté aux emplois du temps variables."], ["fixe", "Jours fixes du programme", "Idéal pour les entraînements réguliers."]].map(function (o) {
      return '<button type="button" data-act="planmode" data-v="' + o[0] + '" aria-pressed="' + (mode === o[0]) + '"><b>' + o[1] + '</b><span class="tiny sub">' + o[2] + "</span></button>"; }).join("") + "</div></div>";
  if (P) flexTypes().forEach(function (t) {
    var f = flexOf(t);
    h += '<p class="small"><b>' + esc(P.sessions[t].name) + " : jours variables</b></p>";
    h += '<div class="scale"><div class="scale-q"><span>Combien de fois par semaine ?</span></div><div class="seg" role="group">' + [1, 2, 3].map(function (n) { return '<button type="button" data-act="flexfois" data-t="' + esc(t) + '" data-v="' + n + '" aria-pressed="' + (f.fois === n) + '">' + n + "</button>"; }).join("") + "</div></div>";
    h += '<div class="scale"><div class="scale-q"><span>Jours possibles</span></div><div class="seg" role="group">' + ["lun", "mar", "mer", "jeu", "ven", "sam", "dim"].map(function (n, i) { return '<button type="button" data-act="flexjour" data-t="' + esc(t) + '" data-v="' + i + '" aria-pressed="' + (f.jours.indexOf(i) >= 0) + '">' + n + "</button>"; }).join("") + "</div></div>";
    h += '<p class="tiny muted">' + (mode === "auto" ? "Ces jours-là, le carnet te demande « " + esc(P.sessions[t].name) + " ce soir ? »." : "En jours fixes, choisis exactement " + f.fois + " jour" + (f.fois > 1 ? "s" : "") + " : le carnet prend la semaine du programme qui correspond.") + "</p>";
  });
  if (P && P.versions) {
    var its = weekItems(1).filter(function (x) { return !x.flex; }), seen = {}, ord = [];
    its.sort(function (a, b) { return prioOf(b, 1) - prioOf(a, 1); }).forEach(function (x) { if (!seen[x.t]) { seen[x.t] = 1; ord.push(shortName(x.t)); } });
    if (ord.length) h += '<p class="small"><b>Si une séance ne rentre plus</b></p><p class="small muted">Le carnet garde d\'abord : ' + esc(ord.join(", ")) + ". Les autres sont abandonnées pour la semaine, avec un avertissement si tu veux les faire quand même.</p>";
  }
  h += '<p class="small"><b>Règles appliquées</b></p><ul class="small rules"><li>48 h entre deux séances des mêmes muscles.</li><li>24 h entre bas du corps et fractionné.</li><li>Pas de séance dure des jambes la veille d\'un sport intense.</li><li>Au moins un jour de repos par semaine.</li></ul><p class="tiny muted">Le carnet les déduit des séances elles-mêmes : muscles travaillés, fractionné, sport intense.</p>';
  return h;
}
function planRegAct(b) {
  var a = b.dataset.act; D.planning = D.planning || {}; D.planning.sports = D.planning.sports || {};
  if (a === "planmode") D.planning.mode = b.dataset.v;
  else if (P) {
    var t = b.dataset.t, key = P.id + ":" + t, f = JSON.parse(JSON.stringify(flexOf(t)));
    if (a === "flexfois") f.fois = Number(b.dataset.v);
    if (a === "flexjour") { var i = Number(b.dataset.v), k = f.jours.indexOf(i); if (k >= 0) f.jours.splice(k, 1); else f.jours.push(i); f.jours.sort(); }
    D.planning.sports[key] = f;
  }
  PLAN_CACHE = {}; persist(); render();
}
/* En jours fixes : semaine du programme qui correspond aux jours choisis */
function versionFromFlex() {
  var ft = flexTypes()[0]; if (!ft) return null; var f = flexOf(ft), want = JSON.stringify(f.jours.slice().sort());
  var ks = keysOf(P.versions).filter(function (k) { var j = []; P.versions[k].jours.forEach(function (x, i) { if (x.indexOf(ft) >= 0) j.push(i); }); return JSON.stringify(j) === want; });
  return ks[0] || null;
}


/* Jours fixes : la séance du jour a déjà été faite plus tôt (par exemple la veille) : autre séance proposée */
function fixedRepeatNote(date) {
  if (autoOn() || !P || !inBlock(date) || date !== todayStr()) return "";
  var pj = plj(date); if (pj.choix || pj.reposOk) return "";
  var removed = (plannedBase(date) || []).filter(function (t) { return doneAhead(date, t); });
  if (!removed.length) return "";
  var t = removed[0], w = weekOf(date), mon = mondayOfDate(date), when = null, yd = addDays(date, -1), y = dayActual(yd), i, d;
  for (i = 0; i < 7; i++) { d = addDays(mon, i); if (d < date && doneTypes(d).indexOf(t) >= 0) when = d; }
  var jour = function (x) { return x === yd ? "hier" : JOURS_L[dow(x)]; };
  var doneWeek = {}; for (i = 0; i < 7; i++) { d = addDays(mon, i); if (d <= date) doneTypes(d).forEach(function (x) { doneWeek[x] = 1; }); }
  var today = (plannedBase(date) || []).filter(function (x) { return removed.indexOf(x) < 0; }), cands = [], seen = {};
  function add(x, why) {
    var df = P.sessions[x]; if (!df || seen[x] || doneWeek[x] || today.indexOf(x) >= 0 || x === t) return;
    if (!(df.kind === "muscu" || df.kind === "course")) return;
    var p = profOf(x, w), r = pairRule(y, p); if (r && r.c >= 3) return;
    var fx = null; today.forEach(function (o) { fx = mergeP(fx, profOf(o, w)); }); if (sameDay(p, fx) === Infinity) return;
    seen[x] = 1; cands.push({ t: x, why: why });
  }
  if (when) (plannedBase(when) || []).forEach(function (x) { add(x, "elle était prévue " + jour(when) + " et n'a pas été faite"); });
  for (i = 0; i < 7; i++) { d = addDays(mon, i); if (d === date) continue; (plannedBase(d) || []).forEach(function (x) { add(x, d < date ? "elle était prévue " + jour(d) + " et n'a pas été faite" : "elle est prévue " + JOURS_L[dow(d)] + " : elle sera faite d'avance"); }); }
  var r0 = pairRule(y, profOf(t, w)), h = '<div class="note warn stack"><p><b>' + esc(shortName(t)) + " déjà fait" + (when ? " " + esc(jour(when)) : "") + ".</b> " + (r0 && r0.c === Infinity ? "Le refaire aujourd'hui irait contre la règle des 48 h entre deux séances des mêmes muscles." : "Il n'est pas reproposé aujourd'hui.") + "</p>";
  if (cands.length) {
    var c = cands[0], p = profOf(c.t, w), extra = "";
    if (p.haut) { var lh = lastWith(date, function (a) { return a.haut; }); if (lh) extra = " ; " + lh.n + " jours depuis ta dernière séance du haut du corps"; }
    h += "<p><b>Proposition pour aujourd'hui : " + esc(shortName(c.t)) + ".</b> " + esc(c.why.charAt(0).toUpperCase() + c.why.slice(1) + extra) + ".</p>" +
      '<div class="row"><button type="button" class="btn small primary" data-act="fxfaire" data-t="' + esc(c.t) + '">Faire ' + esc(shortName(c.t)) + '</button><button type="button" class="btn small" data-act="fxrepos">Repos aujourd\'hui</button></div>';
  } else h += "<p>Aucune autre séance de la semaine ne respecte les temps de récupération aujourd'hui : repos conseillé.</p>";
  return h + "</div>";
}
/* ================= Séance sautée ou remplacée, questionnaire pour toutes les séances ================= */
var MOTIFS_SMOD = [{ v: "fatigue", l: "Fatigue" }, { v: "douleur", l: "Douleur" }, { v: "temps", l: "Manque de temps" }, { v: "imprevu", l: "Imprévu" }, { v: "autre", l: "Autre" }];
var INTENS_RPE = { "Légère": 3, "Normale": 5, "Très dure": 8 };
var CK = null; /* séance en cours d'affichage, pour le questionnaire */
function isCombat(name) { return /sambo|judo|lutte|jjb|jiu|grappling|boxe|mma|karat|taekwondo|kick|muay|combat/i.test(name || ""); }
function readinessFor(r, ctx) {
  if (!r || !ctx || ctx.kind === "muscu") return r;
  var o = Object.assign({}, r), comb = ctx.kind === "sport" && isCombat(ctx.name);
  if (r.level === "ok") o.text = "Séance normale.";
  else if (r.level === "warn") o.text = ctx.kind === "course" ? "Garde l'allure prévue, sans forcer sur la fin." : comb ? "Écoute-toi pendant les combats : tu peux en faire moins." : "Écoute-toi pendant la séance : tu peux lever le pied.";
  else { o.title = "Forme basse"; o.text = (ctx.kind === "course" ? "Conseil : endurance facile ou repos aujourd'hui." : comb ? "Conseil pour cette séance : technique sans combats, ou repos." : "Conseil : séance légère ou repos.") + " C'est un conseil : tu choisis."; }
  return o;
}
/* La séance peut-elle être sautée ou remplacée ? */
function smodKind(date, type, def, s) {
  if (!def || type === "REPOS" || def.kind === "repos" || type === LIBRE || isCardioType(type)) return null;
  if (def.kind === "tests" || def.kind === "mensu") return "saute";
  if (def.kind === "course") { var ci = cardioInfo(s && s.type ? s : { date: date, type: type, programme: progIdFor(type, date), semaine: null }); if (ci && ci.spec && ci.spec.chrono && ci.spec.chrono.race) return "saute"; }
  return "both";
}
function progOfType(type) { return isCompType(type) ? compProg() : P; }
function weekDates(date) { var mon = mondayOfDate(date), out = []; for (var i = 0; i < 7; i++) out.push(addDays(mon, i)); return out; }
function smodProgOptions(date, type) {
  var prog = progOfType(type); if (!prog) return [];
  var today = plannedFor(date) || [], days = weekDates(date);
  return keysOf(prog.sessions).filter(function (t) {
    var d = prog.sessions[t]; return t !== type && d && (d.kind === "muscu" || d.kind === "course" || d.kind === "sport") && today.indexOf(t) < 0 && !(seance(date, t) && (hasData(seance(date, t)) || seance(date, t).ajoutee));
  }).map(function (t) {
    var info = "", later = null;
    days.forEach(function (dd) {
      if (dd < date && (hasData(seance(dd, t)) || replacedDone(dd, t))) info = "faite " + fmtLong(dd).replace(/^(\S+) (\d+) .*$/, "$1 $2");
      if (dd > date && !later && (plannedFor(dd) || []).indexOf(t) >= 0 && !hasData(seance(dd, t))) later = dd;
    });
    var d = prog.sessions[t], n = d.kind === "muscu" ? (d.ex || []).length + " exercices" : d.kind === "course" ? "Course" : "Sport";
    if (later) info = "prévue " + fmtLong(later).replace(/^(\S+) (\d+) .*$/, "$1 $2");
    return { t: t, label: d.name, sub: n + (info ? " · " + info : ""), later: later };
  });
}
function smodPanel(date, type, def, s, id) {
  var m = s.smod || {}, par = m.par || {}, nm = def.short || def.name, h = '<div class="panel">', t = "", d2, j;
  if (m.statut === "remplace") {
    if (par.k === "prog" && par.t) { d2 = sessionDef(par.t); t = "Remplacée par <b>" + esc(d2 ? d2.name : par.t) + "</b>" + (par.from ? ", avancée du " + esc(fmtLong(par.from)) : "") + (par.started ? " : la séance est plus bas." : "."); }
    else if (par.k === "pret" && par.ref) t = "Remplacée par <b>" + esc(par.nom) + "</b>" + (D.seances[seanceId(date, par.ref)] ? " : la séance est plus bas." : ".");
    else if (par.k !== "mob" && par.k !== "sport") t = "Tu n'as pas encore choisi par quoi la remplacer.";
  } else t = def.kind === "tests" ? "Les tests servent à calculer le bloc suivant : fais-les un autre jour avec « Ajouter en plus », « Autre séance »." : def.kind === "mensu" ? "Tu pourras les noter un autre jour avec « Ajouter en plus », « Autre séance »." : autoOn() && inBlock(date) && !isCompType(type) ? "" : "Elle compte comme sautée dans ta semaine. Ton programme ne bouge pas : la séance suivante reste prévue.";
  if (t) h += "<p>" + t + "</p>";
  if (par.k === "mob" || par.k === "sport") {
    h += "<p>Remplacée par <b>" + (par.k === "mob" ? "mobilité, étirements" : "un autre sport") + "</b>.</p>";
    if (par.k === "sport") h += '<label class="field"><span>Quel sport ?</span>' + inp("seances", id, "smod.par.nom", par.nom, 'placeholder="ex. Foot, escalade"') + "</label>";
    h += '<label class="field"><span>Durée (min)</span>' + inp("seances", id, "smod.par.duree", par.duree, 'inputmode="numeric" placeholder="ex. 30"') + "</label>";
    h += '<div class="scale"><div class="scale-q"><span>Intensité</span></div>' + seg("seances", id, "smod.par.intensite", ["Légère", "Normale", "Très dure"], par.intensite) + "</div>";
  }
  /* suite dans la semaine, en jours variables */
  if (autoOn() && inBlock(date) && !isCompType(type) && def.kind !== "tests" && def.kind !== "mensu" && mondayOfDate(date) === mondayOfDate(todayStr())) {
    if (m.suite === "abandon") h += '<p class="small muted">' + esc(nm) + " est abandonnée cette semaine : les autres jours s'organisent sans elle.</p>";
    else { var wp = weekPlan(mondayOfDate(date)); j = prochainJour(wp, date, type);
      var faite = wp.done.some(function (x) { return x.t === type; }) && !wp.pool.some(function (x) { return x.t === type; });
      h += '<p class="small muted">' + (faite ? esc(nm) + " a été faite un autre jour de la semaine." : j ? esc(nm) + " est reportée. Prévision : " + j + "." : esc(nm) + " ne rentre plus cette semaine en respectant la récupération.") + "</p>"; }
  }
  h += '<div class="scale"><div class="scale-q"><span>Pourquoi ? (facultatif)</span></div>' + seg("seances", id, "smod.motif", MOTIFS_SMOD, m.motif) + "</div>";
  if (m.motif === "douleur") h += '<div class="scale"><div class="scale-q"><span>Où ?</span></div>' + zones(id, "smod.zone", m.zone) + "</div>";
  if (m.motif === "autre") h += '<label class="field"><span>Précise</span>' + inp("seances", id, "smod.precision", m.precision, "") + "</label>";
  h += '<div class="row"><button type="button" class="btn small" data-act="chgmenu" data-id="' + esc(id) + '">Modifier mon choix</button><button type="button" class="btn small quiet" data-act="smodundo" data-id="' + esc(id) + '">Revenir à la séance prévue</button></div>';
  return h + "</div>";
}
function smodState(s) { return s.smod && s.smod.statut === "saute" ? '<span class="state warn">Sautée</span>' : s.smod && s.smod.statut === "remplace" ? '<span class="state alt">Remplacée</span>' : ""; }
function smodText(s) {
  var m = s.smod; if (!m || !m.statut) return "";
  var p = m.par || {}, t = m.statut === "saute" ? "sautée" : "remplacée" + (p.k === "prog" ? " par " + shortName(p.t) + (p.from ? " (avancée du " + fmtShort(p.from) + ")" : "") : p.k === "pret" ? " par " + (p.nom || "une séance prête") : p.k === "mob" ? " par mobilité et étirements" : p.k === "sport" ? " par " + (p.nom || "un autre sport") : "");
  if (p.duree && (p.k === "mob" || p.k === "sport")) t += ", " + p.duree + " min" + (p.intensite ? ", " + p.intensite.toLowerCase() : "");
  if (m.motif) t += " (" + motifLabel(MOTIFS_SMOD, m.motif) + (m.zone ? " : " + keysOf(m.zone).filter(function (k) { return m.zone[k]; }).map(labelZone).join("/") : "") + (m.precision ? ", " + m.precision : "") + ")";
  return t;
}
function smodLoad(s) { var p = s.smod && s.smod.statut === "remplace" && s.smod.par; if (!p || (p.k !== "mob" && p.k !== "sport")) return null; var d = toNum(p.duree), r = INTENS_RPE[p.intensite]; return d && r ? d * r : null; }
function smodCleanup(date, s) {
  var p = s.smod && s.smod.par; if (!p) return;
  if (p.k === "prog" && p.t) {
    var x = seance(date, p.t);
    if (x && !hasData(x) && x.pour) delete D.seances[seanceId(date, p.t)];
    if (!(x && hasData(x)) && p.from && D.avances) delete D.avances[p.from + "_" + p.t];
    if (p.choix && !(x && hasData(x))) { var pc = plj(date, true); if (pc.choix === p.t) { delete pc.choix; delete pc.force; } if (p.t === flexTypes()[0] && pc.sambo === "oui") delete pc.sambo; }
  }
  if (p.k === "pret" && p.ref) { var y = D.seances[seanceId(date, p.ref)]; if (y && !hasData(y)) delete D.seances[seanceId(date, p.ref)]; }
}
/* Règle du programme : lendemain d'une séance de sport très dure, une série de moins */
function lendemainDur(date) {
  var r = P && P.regles && P.regles.lendemainDur; if (!r) return null;
  var y = addDays(date, -1), found = null;
  (r.types || []).forEach(function (t) { var x = seance(y, t); if (x && x.intensite === "Très dure") found = sessionDef(t); });
  return found ? { name: found.short || found.name, texte: r.texte } : null;
}
/* Séance prête de musculation à la place de la séance prévue ; onPick(nom) est appelé une fois la séance créée */
function smodPretDialog(date, onPick) {
  var st = { mat: (D.vue && D.vue.matPret) || "salle" };
  function draw() {
    var h = '<h2 id="dlg-t">Choisir une séance prête</h2><div class="scale"><div class="scale-q"><span>Ton matériel</span></div><div class="seg" role="group">' + MATS.map(function (m) { return '<button type="button" data-sh="mat" data-v="' + m.v + '" aria-pressed="' + (st.mat === m.v) + '">' + esc(m.l) + "</button>"; }).join("") + "</div></div>";
    h += '<div class="pick-list">';
    ["fb", "hb", "ppl"].forEach(function (org) { ((MODELES[st.mat] || {})[org] || []).forEach(function (tp, i) {
      var ex = tp[1], names = ex.slice(0, 3).map(function (x) { return CAT[x.k] ? CAT[x.k].n.toLowerCase() : x.k; }).join(" / ");
      h += '<button type="button" class="pick" data-sh="tpl" data-org="' + org + '" data-i="' + i + '"><span><b>' + esc(tp[0]) + '</b><span class="small muted">' + ex.length + " exercices · " + esc(names) + '</span></span><span class="chev" aria-hidden="true">›</span></button>';
    }); });
    return h + '</div><div><button type="button" class="btn wide" data-sh="cancel">Annuler</button></div>';
  }
  openSheet(draw(), function (b, close, back) {
    var a = b.dataset.sh;
    if (a === "mat") { st.mat = b.dataset.v; D.vue.matPret = st.mat; persist(); back.querySelector(".dialog").innerHTML = draw(); var f = back.querySelector('[data-sh="' + a + '"][data-v="' + b.dataset.v + '"]'); if (f) f.focus(); return; }
    if (a === "cancel") { close(); return; }
    if (a === "tpl") {
      var tp = MODELES[st.mat][b.dataset.org][Number(b.dataset.i)], cur = libreOf(date);
      if (cur && hasData(cur)) { close(); dialog("Une séance libre existe déjà", '<p class="small">Tu as déjà noté une séance libre aujourd\'hui. Ajoute les exercices dedans, ou choisis autre chose.</p>', [{ label: "OK", cls: "primary" }]); return; }
      close();
      var L = seance(date, LIBRE, true); L.libre = true; L.lieu = st.mat === "salle" ? "salle" : st.mat === "street" ? "dehors" : "maison"; if (L.lieu === "maison") L.lim = true; L.modele = tp[0]; L.nU = 0; L.liste = [];
      tp[1].forEach(function (x) { L.nU++; var it = { u: "lx" + L.nU, k: x.k, cible: x.s + " × " + x.r }; if (x.note) it.consigne = x.note; L.liste.push(it); });
      onPick(tp[0]);
    }
  }, true);
}
/* ================= « Changer » : une seule entrée pour tout ce qui modifie la séance prévue ================= */
/* ---------- Exercices ajoutés à une séance du programme ----------
   Même format que la séance libre : s.liste = [{ u: "lx1", k: exercice }], séries dans s.sets.lx1. Le programme ne change pas. */
function plusListe(s) { return s && s.type !== LIBRE && s.liste ? s.liste : []; }
function plusN(s) { var n = 0; plusListe(s).forEach(function (it) { n += rowsN(s.sets && s.sets[it.u]); }); return n; }
/* Seul un exercice « en plus » est noté : la séance prévue n'est pas faite */
function plusSeul(s) { return plusN(s) > 0 && plusN(s) === chgCount(s); }
function plusMu(it) { var c = CAT[it.k], o = {}; if (c) return c.mu || {}; if (it.mu) o[it.mu] = 1; return o; }
function plusBloc(s, id, date) {
  return plusListe(s).map(function (it, i) {
    var k = id + "|" + it.u, rows = (s.sets && s.sets[it.u]) || {}, n = rowsN(rows);
    if (S.exOpen && S.exOpen[k]) return libreEx(s, id, it, i, date, true);
    var rirs = valuesOf(rows).map(function (x) { return toNum(x && x.rir); }).filter(function (x) { return x !== null; });
    return '<div class="ex ex-closed" id="ex-' + esc(it.u) + '"><button type="button" class="ex-sum" data-act="exopen" data-k="' + esc(k) + '" aria-expanded="false"><span class="ex-code">+</span>' + (CAT[it.k] ? pictoSvg(catK(it.k)) : "<span></span>") + '<span class="grow"><b>' + esc(libreName(it)) + '</b><span class="tiny ex-plus">En plus</span><span class="small muted">' + esc(n ? rowsTxt(rows) + (rirs.length ? " · RIR " + rirs.map(function (x) { return fmt(x); }).join(", ") : "") : "À noter") + "</span></span>" + (n ? '<span class="tick" aria-hidden="true">✓</span>' : '<span class="btn small primary ex-go">Noter</span>') + "</button></div>";
  }).join("") + '<div class="plus-row"><button type="button" class="btn outline wide" data-act="libreadd" data-id="' + esc(id) + '">+ Ajouter un exercice</button></div>';
}
/* Conseil : l'exercice ajouté aujourd'hui touche des muscles prévus demain */
function plusConseil(date, it) {
  if (!P || date !== todayStr()) return "";
  var dem = addDays(date, 1), mu = plusMu(it), main = keysOf(mu).filter(function (k) { return mu[k] >= 1; }), bas = zonesOf([{ mu: mu, n: 1 }]).bas, w, txt = "";
  if (!main.length || !inBlock(dem)) return "";
  w = weekOf(dem);
  (plannedFor(dem) || []).forEach(function (t) {
    var d = sessionDef(t), p = profOf(t, w), com = []; if (!d || txt) return;
    if (d.kind === "muscu") {
      (d.ex || []).forEach(function (e) { if (!presc(e, w)) return; var m = (CAT[exCat(e)] || {}).mu || e.mu || {}; main.forEach(function (k) { if (m[k] >= 1 && com.indexOf(k) < 0) com.push(k); }); });
      if (com.length) txt = "<b>Demain, " + esc(shortName(t)) + " travaille aussi : " + esc(com.map(function (k) { return muscleName(k).toLowerCase(); }).join(", ")) + ".</b> Ça fait moins de 48 h de récupération";
    } else if (bas && (p.frac || p.sport)) txt = "<b>" + esc(shortName(t)) + " est prévu demain.</b> Tes jambes auront moins de 24 h de récupération";
  });
  return txt ? '<div class="note info">' + txt + " : fais peu de séries, sans aller à l'échec, ou garde cet exercice pour un autre jour.</div>" : "";
}
function sessCount(def, s, w) {
  if (!def || def.kind !== "muscu") return "";
  var items = s.plan ? s.plan.ex.map(function (x) { return { e: x, p: x.p }; }) : (def.ex || []).map(function (e) { return { e: e, p: presc(e, w) }; });
  var n = 0, ex = 0, done = 0;
  items.forEach(function (it) { if (!it.p || !it.p.sets) return; ex++; n += it.p.sets; done += rowsN(s.sets && s.sets[it.e.id]); var rp = s.remp && s.remp[it.e.id]; if (rp) done += rowsN(rp.sets); });
  var pl = plusN(s), pt = pl ? " · " + pl + " en plus" : "";
  return (done ? done + " série" + (done > 1 ? "s" : "") + " notée" + (done > 1 ? "s" : "") + " sur " + n : ex + " exercices · " + n + " séries") + pt;
}
function sessBar(date, type, def, s, id, w) {
  if (s.smod && s.smod.statut) return "";
  var can = smodKind(date, type, def, s) || def.kind === "muscu";
  var info = sessCount(def, s, w), h = "";
  if (can || info) h += '<div class="sess-bar"><span class="small muted grow">' + esc(info) + "</span>" + (can ? '<button type="button" class="btn small" data-act="chgmenu" data-id="' + esc(id) + '">Changer</button>' : "") + "</div>";
  if (def.kind === "muscu" && !s.lim) h += '<div><button type="button" class="linkbtn lim-btn" data-act="toggle" data-col="seances" data-id="' + esc(id) + '" data-path="lim">Charges limitées aujourd\'hui ?</button></div>';
  if (s.lim) h += '<div class="note info stack"><p><b>Charges limitées aujourd\'hui.</b> La séance compte comme faite, mais pas dans tes courbes de force ni pour les charges conseillées.</p><div><button type="button" class="linkbtn" data-act="toggle" data-col="seances" data-id="' + esc(id) + '" data-path="lim">Retirer</button></div></div>';
  return h;
}
/* Bouton « Changer ». Séance commencée : passer à une autre ou terminer. Sinon un seul écran ; rien n'est enregistré avant « Valider ». */
function changerSheet(id) {
  var us = id.lastIndexOf("_"), date = id.slice(0, us), type = id.slice(us + 1), s = seance(date, type) || {}, def = sessionDef(type) || defOf(s);
  if (!def) return;
  if (hasData(s) && !(s.smod && s.smod.statut)) { startedSheet(id, date, type, def, s); return; }
  var k = smodKind(date, type, def, s); if (!k) return;
  remplaceSheet(id, date, type, def, s, k);
}
function startedSheet(id, date, type, def, s) {
  var items = [];
  if (canChange(date, type, def, s)) items.push(["chg", "Passer à une autre séance", "Les séries déjà notées sont gardées ou effacées, au choix."]);
  if (def.kind === "muscu" && !(s.arret && s.arret.motif)) items.push(["arret", "Terminer plus tôt", "Les exercices non notés comptent comme non faits."]);
  var h = '<h2 id="dlg-t">Changer la séance</h2><p class="small muted">' + esc(sessionName(type, date)) + ', déjà commencée.</p><div class="pick-list">';
  items.forEach(function (x) { h += '<button type="button" class="pick" data-sh="' + x[0] + '"><span><b>' + esc(x[1]) + '</b><span class="small">' + esc(x[2]) + '</span></span><span class="chev" aria-hidden="true">›</span></button>'; });
  if (!items.length) h += '<p class="small muted">La séance est notée : corrige-la directement, ou ajoute une activité avec « Ajouter en plus ».</p>';
  openSheet(h + '</div><div><button type="button" class="btn wide" data-sh="cancel">Fermer</button></div>', function (b, close) {
    var a = b.dataset.sh; close();
    if (a === "chg") chgSheet(date, type);
    else if (a === "arret") { seance(date, type, true).arret = { ouvert: true }; persist(); render(); var ar = document.querySelector("#sess-" + CSS.escape(id) + " .panel"); if (ar) ar.scrollIntoView({ block: "center" }); }
  }, true);
}
function remplaceSheet(id, date, type, def, s, k) {
  var nm = def.short || def.name, today = date === todayStr(), auto = autoOn() && inBlock(date) && !isCompType(type), wp = auto ? weekPlan(mondayOfDate(date)) : null, bnd = fcBands();
  var part = !(def.kind === "tests" || def.kind === "mensu") && k === "both", opts = smodProgOptions(date, type), run = sportsOn().some(function (x) { return x.v === "course"; });
  if (auto) opts = opts.filter(function (o) { return wp.pool.some(function (x) { return x.t === o.t; }); });
  opts.forEach(function (o) {
    var e = auto && today ? evalSeance(date, o.t, wp) : null, inf = o.sub.split(" · ")[1] || "";
    o.warn = !!(e && e.st === "warn"); o.why = o.warn ? e.why : "";
    o.txt = e ? (o.warn ? "Déconseillée aujourd'hui : " + e.why + "." : "Possible aujourd'hui.") : inf ? inf.charAt(0).toUpperCase() + inf.slice(1) + "." : o.sub;
  });
  var fcR = bnd ? "Très facile, moins de " + bnd.recupHi + " bpm. " : "Très facile. ", fcZ = bnd ? "Facile, tu peux parler. " + bnd.efLo + " à " + bnd.efHi + " bpm." : "Facile, tu peux tenir une conversation.";
  var G = [];
  if (part) {
    if (opts.length) G.push(["prog", "Une autre séance du programme", opts.map(function (o) { return shortName(o.t); }).join(", "), opts.map(function (o) { return ["p:" + o.t, o.label, o.txt, o.warn]; })]);
    G.push(["cardio", run ? "Un footing ou du cardio" : "Du cardio", (run ? "Récupération, zone 2, " : "") + sportsOn().filter(function (x) { return x.v !== "course"; }).map(function (x) { return x.l.toLowerCase(); }).join(", "),
      (run ? [["recup", "Footing récupération", fcR + "Ressenti 1 à 2 sur 10."], ["ef", "Footing zone 2", fcZ]] : []).concat([["cardio", run ? "Autre cardio" : "Choisir une activité", "Tu choisis la discipline et le type de séance."]])]);
    var A = []; if (def.kind === "muscu" && !libreOf(date)) A.push(["libre", "Séance libre", "Tu composes avec le matériel que tu as."]);
    A.push(["pret", "Séance prête de musculation", "Full body, haut et bas, push pull legs, selon ton matériel."], ["sport", "Autre sport", "Tu notes le sport, la durée et l'intensité."], ["mob", "Mobilité, étirements", "Tu notes la durée et l'intensité."]);
    G.push(["autre", "Autre chose", "Séance libre, séance prête, sport, mobilité", A]);
  }
  G.push(["rien", date < todayStr() ? "Séance non faite" : today ? "Pas de séance aujourd'hui" : "Pas de séance ce jour-là", "Repos, fatigue, imprévu", []]);
  var st = { g: part ? null : "rien", v: part ? null : "rien", suite: "report", mode: "avance" };
  function sel() { return opts.filter(function (o) { return "p:" + o.t === st.v; })[0]; }
  function draw() {
    var o = sel(), h = '<h2 id="dlg-t">' + (part ? "Que fais-tu à la place ?" : "Changer la séance") + '</h2><p class="small muted">Prévu : ' + esc(sessionName(type, date)) + ".</p>";
    if (part) h += '<div class="cg">' + G.map(function (g) {
      var on = st.g === g[0];
      return '<div class="cg-b' + (on ? " on" : "") + '"><button type="button" class="cg-h" data-sh="g" data-v="' + g[0] + '" aria-expanded="' + on + '"><span class="grow"><b>' + esc(g[1]) + "</b>" + (on && g[3].length ? "" : '<span class="small muted">' + esc(g[2]) + "</span>") + "</span>" + (g[3].length ? ICON_V : '<span class="radio' + (on ? " on" : "") + '" aria-hidden="true"></span>') + "</button>" +
        (on && g[3].length ? '<div role="radiogroup" aria-label="' + esc(g[1]) + '">' + g[3].map(function (x) { return '<button type="button" class="opt" role="radio" data-sh="v" data-v="' + esc(x[0]) + '" aria-checked="' + (st.v === x[0]) + '"><span class="radio" aria-hidden="true"></span><span><b>' + esc(x[1]) + '</b><span class="small ' + (x[3] ? "cg-w" : "muted") + '">' + esc(x[2]) + "</span></span></button>"; }).join("") + "</div>" : "") + "</div>";
    }).join("") + "</div>";
    if (o && o.warn) h += '<div class="note warn">Tu peux la faire quand même : la séance risque d\'être moins bonne et la fatigue de s\'accumuler, avec un risque de surmenage si ça se répète.</div>';
    if (o && !auto && o.later) h += '<div class="scale"><div class="scale-q"><span><b>' + esc(shortName(o.t)) + " était prévue " + esc(fmtLong(o.later)) + '</b></span></div><div class="seg stack" role="group">' + [["avance", "L'avancer", "Ce jour-là devient libre."], ["plus", "La faire en plus", "Ce jour-là ne change pas."]].map(function (x) { return '<button type="button" data-sh="mode" data-v="' + x[0] + '" aria-pressed="' + (st.mode === x[0]) + '"><b>' + x[1] + '</b><span class="tiny sub">' + x[2] + "</span></button>"; }).join("") + "</div></div>";
    if (st.v === "libre") { var zt = zoneTxt(profOf(type, P && inBlock(date) ? weekOf(date) : 1)); if (zt) h += '<p class="small muted">Elle peut compter comme ' + esc(nm) + " si tu y travailles surtout " + zt + ".</p>"; }
    else if (st.v && part) h += suiteHtml(o);
    else if (st.v) h += '<p class="small muted">' + (def.kind === "tests" || def.kind === "mensu" ? "Tu pourras la faire un autre jour avec « Ajouter en plus », « Autre séance »." : "Elle compte comme non faite.") + "</p>";
    return h + '<div class="row"><button type="button" class="btn primary grow" data-sh="go"' + (st.v ? "" : " disabled") + ">" + (!part ? "Sauter la séance" : o && o.warn ? "Valider quand même" : st.v === "libre" || st.v === "pret" || st.v === "cardio" ? "Continuer" : "Valider") + '</button><button type="button" class="btn quiet" data-sh="cancel">Annuler</button></div>';
  }
  /* Et la séance prévue ? Reportée dans la semaine ou abandonnée (jours variables seulement) */
  function suiteHtml(o) {
    if (!auto) return '<p class="small muted">' + esc(nm) + " compte comme " + (st.v === "rien" ? "sautée" : "remplacée") + ". Les autres jours de ton programme ne changent pas.</p>";
    if (mondayOfDate(date) !== mondayOfDate(todayStr())) return "";
    var j = reportJour(date, type, o ? o.t : null); st.jour = j;
    if (!j) return '<p class="small muted"><b>' + esc(nm) + "</b> ne rentre plus cette semaine en respectant la récupération : la semaine prochaine repart normalement.</p>";
    return '<div class="scale"><div class="scale-q"><span><b>Et ' + esc(nm) + ' ?</b></span></div><div class="seg stack" role="group">' + [["report", "La reporter", "Prévision : " + j + "."], ["abandon", "L'abandonner cette semaine", "Les autres jours s'organisent sans elle."]].map(function (x) { return '<button type="button" data-sh="suite" data-v="' + x[0] + '" aria-pressed="' + (st.suite === x[0]) + '"><b>' + x[1] + '</b><span class="tiny sub">' + esc(x[2]) + "</span></button>"; }).join("") + "</div></div>";
  }
  function efface() { var x = seance(date, type); if (x && x.smod) { smodCleanup(date, x); delete x.smod; } }
  function note(smod) { efface(); var x = seance(date, type, true); if (auto && st.suite === "abandon" && st.jour) smod.suite = "abandon"; x.smod = smod; return x; }
  function fini(el) { persist(); render(); voirBloc(el); }
  function cardio(sport, ct) { efface(); var c = newCardio(date, sport, ct), n = cardioNom(sport, ct); if (n === listLabel(SPORTS, sport)) n = listLabel(CTYPES, ct) + " (" + n.toLowerCase() + ")"; note({ statut: "remplace", par: { k: "pret", nom: n, ref: c.type } }); fini("c-" + c.type); }
  function go() {
    var o = sel(), v = st.v, x;
    if (v === "recup" || v === "ef") return cardio("course", v);
    if (v === "cardio") return cardioDialog(date, null, cardio);
    if (v === "libre") { efface(); return libreDialog(date, type); }
    if (v === "pret") return smodPretDialog(date, function (nom) { note({ statut: "remplace", par: { k: "pret", nom: nom, ref: LIBRE } }); fini("libre"); });
    if (v === "sport" || v === "mob") { note({ statut: "remplace", par: { k: v } }); return fini("sess-" + id); }
    if (v === "rien") { note({ statut: "saute" }); return fini("sess-" + id); }
    if (auto && today) {
      var ft = flexTypes()[0], pj = plj(date, true);
      if (st.suite === "abandon" && st.jour) note({ statut: "remplace", par: { k: "prog", t: o.t, started: true, choix: 1 } }); else efface();
      pj = plj(date, true); delete pj.choix; delete pj.force;
      if (o.t === ft && flexOf(ft).jours.indexOf(dow(date)) >= 0) pj.sambo = "oui"; else { pj.choix = o.t; if (o.warn) pj.force = true; }
      return fini("sess-" + seanceId(date, o.t));
    }
    x = note({ statut: "remplace", par: { k: "prog", t: o.t, mode: st.mode, started: true } });
    var n = seance(date, o.t, true); n.ajoutee = true; n.pour = type;
    if (o.later && !auto && st.mode === "avance") { D.avances = D.avances || {}; D.avances[o.later + "_" + o.t] = date; x.smod.par.from = o.later; n.avanceDe = o.later; }
    fini("sess-" + seanceId(date, o.t));
  }
  openSheet(draw(), function (b, close, back) {
    var a = b.dataset.sh, v = b.dataset.v;
    if (a === "cancel") { close(); return; }
    if (a === "go") { if (!st.v) return; close(); go(); return; }
    if (a === "g") { if (st.g === v && v !== "rien") { st.g = null; st.v = null; } else { st.g = v; st.v = v === "rien" ? "rien" : null; } }
    else st[a] = v;
    var dl = back.querySelector(".dialog"), y = dl.scrollTop; dl.innerHTML = draw(); dl.scrollTop = y;
    var f = Array.prototype.filter.call(dl.querySelectorAll('[data-sh="' + a + '"]'), function (e) { return e.dataset.v === v; })[0]; if (f) f.focus({ preventScroll: true });
    var go2 = dl.querySelector('[data-sh="go"]'); if (a === "v" || v === "rien") go2.scrollIntoView({ block: "nearest" });
  }, true);
}
/* ================= Changer de séance en cours =================
   Séance du jour déjà commencée : on passe à une autre séance du programme
   ou à une séance libre. Les séries notées sont reprises ou effacées ;
   l'ancien contenu est gardé pour pouvoir annuler le changement. */
function rowsN(rows) { return valuesOf(rows || {}).filter(function (r) { return r && (toNum(r.r) || toNum(r.t)); }).length; }
function rowsTxt(rows) {
  var g = [];
  valuesOf(rows || {}).forEach(function (r) {
    if (!r || !(toNum(r.r) || toNum(r.t))) return;
    var c = toNum(r.c), k = c === null ? "" : fmt(c) + " kg", v = toNum(r.r) || toNum(r.t), last = g[g.length - 1];
    if (last && last.k === k) last.r.push(fmt(v)); else g.push({ k: k, r: [fmt(v)] });
  });
  return g.map(function (x) { return (x.k ? x.k + " × " : "") + x.r.join(", "); }).join(" ; ");
}
function chgDef(date, type, s) {
  var other = !!(s.programme && (!P || s.programme !== P.id));
  return (other && defOf(s)) || sessionDef(type) || defOf(s);
}
/* Exercices déjà notés dans la séance commencée */
function chgItems(date, type, s) {
  var def = chgDef(date, type, s), w = s.semaine || (P && inBlock(date) ? weekOf(date) : 1), out = [];
  if (!def || def.kind !== "muscu") return out;
  var list = s.plan ? s.plan.ex.map(function (x) { return { e: x, p: x.p }; }) : (def.ex || []).map(function (e) { return { e: e, p: presc(e, w) }; });
  list.forEach(function (it) {
    var e = it.e, p = it.p, rows = s.sets && s.sets[e.id], cible = p ? p.sets + " × " + p.reps : "";
    if (rowsN(rows)) out.push({ k: exCat(e), nom: nomEx(e), mu: e.mu || (CAT[exCat(e)] || {}).mu || null, rows: rows, cible: cible });
    var rp = s.remp && s.remp[e.id];
    if (rp && rowsN(rp.sets)) { var rk = rempCat(rp); out.push({ k: rk, nom: rk && CAT[rk] ? CAT[rk].n : rp.nom || e.name, mu: (rk && CAT[rk] ? CAT[rk].mu : null) || e.mu || null, rows: rp.sets, cible: cible }); }
  });
  plusListe(s).forEach(function (it) { var rows = s.sets && s.sets[it.u]; if (rowsN(rows)) out.push({ k: CAT[it.k] ? catK(it.k) : null, nom: libreName(it), mu: plusMu(it), rows: rows, cible: "" }); });
  return out;
}
function chgCount(s) {
  var n = 0; valuesOf(s.sets || {}).forEach(function (r) { n += rowsN(r); }); valuesOf(s.remp || {}).forEach(function (r) { n += rowsN(r && r.sets); });
  return n;
}
function canChange(date, type, def, s) {
  return date === todayStr() && !!s && hasData(s) && !(s.smod && s.smod.statut) && !s.pour && !s.change && smodKind(date, type, def, s) === "both" && (def.kind === "muscu" || def.kind === "course" || def.kind === "sport");
}
function chgLine(date, type, s, id) {
  var n = chgCount(s);
  return '<p class="small muted chg-line">' + (n ? n + (n > 1 ? " séries notées." : " série notée.") : "Séance commencée.") + ' <button type="button" class="linkbtn" data-act="chgopen" data-id="' + esc(id) + '">Changer de séance</button></p>';
}
function zoneTxt(p) { return p.haut && p.bas ? "le haut et le bas du corps" : p.haut ? "le haut du corps" : p.bas ? "le bas du corps" : ""; }
function demainTxt(z) {
  if (!z) return "";
  if (z.haut && z.bas) return "Demain, ni haut ni bas du corps, ni fractionné : il faut 48 h entre deux séances des mêmes muscles.";
  if (z.haut) return "Demain, pas de séance du haut du corps : il faut 48 h entre deux.";
  if (z.bas) return "Demain, ni bas du corps ni fractionné.";
  return "";
}
/* Une séance libre faite à la place d'une séance prévue compte comme elle
   si elle travaille surtout la même partie du corps (séries notées). */
function libreZones(L) { return zonesOf((L.liste || []).map(function (it) { var c = CAT[it.k]; return { mu: c ? c.mu : null, n: 1 }; })); }
function libreCompte(L, t, date) {
  var w = P && inBlock(date) ? weekOf(date) : 1, prof = profDef(t, sessionDef(t), w), hs = 0, bs = 0, tot = 0;
  (L.liste || []).forEach(function (it) {
    var n = rowsN(L.sets && L.sets[it.u]); if (!n) return;
    var c = CAT[it.k], mu = c ? c.mu : it.mu ? (function () { var o = {}; o[it.mu] = 1; return o; })() : {}, h = 0, b = 0;
    keysOf(mu || {}).forEach(function (k) { if (HAUT_M[k]) h += mu[k]; else if (BAS_M[k]) b += mu[k]; });
    tot += n; if (h > b) hs += n; else if (b > h) bs += n;
  });
  var auto = null;
  if (tot) auto = prof.haut && prof.bas ? hs + bs > 0 && Math.min(hs, bs) >= 0.3 * (hs + bs) : prof.haut ? hs > bs : prof.bas ? bs > hs : false;
  var compte = L.compte === true || L.compte === false ? L.compte : !!auto;
  return { prof: prof, hs: hs, bs: bs, tot: tot, auto: auto, compte: compte, force: (L.compte === true || L.compte === false) && L.compte !== !!auto };
}
function seriesTxt(r) {
  function one(n, z) { return n + (n > 1 ? " séries sur " : " série sur ") + r.tot + (n > 1 ? " travaillent " : " travaille ") + z; }
  if (r.prof.haut && r.prof.bas) return one(r.hs, "le haut du corps") + ", " + r.bs + " le bas";
  if (r.hs >= r.bs && r.hs) return one(r.hs, "le haut du corps") + (r.bs ? ", " + r.bs + " le bas" : "");
  if (r.bs) return one(r.bs, "le bas du corps") + (r.hs ? ", " + r.hs + " le haut" : "");
  return "Aucune des " + r.tot + " séries ne travaille surtout le haut ou le bas du corps";
}
function libreCompteNote(date, L) {
  var t = L.remplace, nm = shortName(t), r = libreCompte(L, t, date), z = libreZones(L), dem = demainTxt(z), zt = zoneTxt(r.prof);
  function link(v, lab) { return '<div><button type="button" class="linkbtn" data-act="librecpt" data-v="' + v + '">' + esc(lab) + "</button></div>"; }
  if (!r.tot && !r.force) {
    if (!zt) return '<div class="note info stack"><p><b>Ne compte pas comme ' + esc(nm) + ".</b> Une séance libre de musculation ne remplace pas ce type de séance : " + esc(nm) + " reste à faire cette semaine.</p>" + link("1", "La compter quand même comme " + nm) + "</div>";
    return '<div class="note info"><b>Peut compter comme ' + esc(nm) + ".</b> Si tu y travailles surtout " + zt + ", " + esc(nm) + " sera faite pour la semaine. Pour la récupération, elle compte selon les muscles travaillés.</div>";
  }
  if (r.force && r.compte) return '<div class="note warn stack"><p><b>Comptée comme ' + esc(nm) + ", à ta demande.</b> " + (r.tot ? esc(seriesTxt(r)) + ". " : "") + esc(nm) + " est faite pour cette semaine. Pour la récupération, elle compte selon les muscles travaillés. " + esc(dem) + "</p>" + link("", "Laisser le carnet décider") + "</div>";
  if (r.force) return '<div class="note info stack"><p><b>Pas comptée comme ' + esc(nm) + ", à ta demande.</b> " + esc(nm) + " reste à faire cette semaine. " + esc(dem) + "</p>" + link("", "Laisser le carnet décider") + "</div>";
  if (r.compte) return '<div class="note ok stack"><p><b>Compte comme ' + esc(nm) + ".</b> " + esc(seriesTxt(r)) + " : " + esc(nm) + " est faite pour cette semaine. " + esc(dem) + "</p>" + link("0", "Ne pas la compter comme " + nm) + "</div>";
  return '<div class="note warn stack"><p><b>Ne compte pas comme ' + esc(nm) + ".</b> " + esc(seriesTxt(r)) + " : elle ne remplace pas " + esc(nm) + ", qui reste à faire cette semaine. Pour la récupération, elle compte selon les muscles travaillés. " + esc(dem) + "</p>" + link("1", "La compter quand même comme " + nm) + "</div>";
}
/* Note sur la séance de départ, ou sur la séance libre, après le changement */
function chgNote(date, type, s, id) {
  var c = s.change, nm = shortName(type), to = c.t === LIBRE ? "séance libre" : shortName(c.t), h = "<b>Séance changée : " + esc(to) + " à la place de " + esc(nm) + ".</b> ";
  if (c.t !== LIBRE) h += autoOn() ? esc(nm) + " n'est pas comptée aujourd'hui : le carnet la replace plus tard dans la semaine, si elle rentre. " : esc(nm) + " compte comme remplacée dans ta semaine. ";
  if (c.n) {
    if (!c.garde) h += c.n > 1 ? "Les " + c.n + " séries notées sont effacées." : "La série notée est effacée.";
    else if (c.t === LIBRE) h += c.n > 1 ? "Les " + c.n + " séries notées y sont reprises." : "La série notée y est reprise.";
    else {
      if (c.inT && c.inT.length) h += "Séries de " + esc(c.inT.join(", ")) + " reprises dans " + esc(to) + ". ";
      if (c.inL && c.inL.length) h += "Séries de " + esc(c.inL.join(", ")) + " gardées dans une séance libre.";
    }
  }
  return '<div class="note info stack"><p>' + h + '</p><div><button type="button" class="linkbtn" data-act="chgundo" data-id="' + esc(id) + '">Annuler le changement</button></div></div>';
}
function chgAdvice(date, t) {
  var w = P && inBlock(date) ? weekOf(date) : 1, r = pairRule(dayActual(addDays(date, -1)), profOf(t, w));
  return r && r.c >= 3 ? r.why : "";
}
function chgSheet(date, type) {
  var s = seance(date, type), id = seanceId(date, type); if (!s) return;
  var nm = shortName(type), items = chgItems(date, type, s), opts = smodProgOptions(date, type).map(function (o) { o.why = chgAdvice(date, o.t); o.info = (o.sub.split(" · ")[1] || ""); return o; });
  var lib = libreOf(date), st = { t: null, garde: true };
  function draw() {
    var h = '<h2 id="dlg-t">Changer de séance</h2><p class="small muted">Tu as commencé ' + esc(nm) + ". Choisis la séance que tu fais à la place.</p><div class=\"pick-list\">";
    opts.forEach(function (o) {
      h += '<button type="button" class="pick' + (o.why ? " warn" : "") + (st.t === o.t ? " sel" : "") + '" data-sh="t" data-v="' + esc(o.t) + '" aria-pressed="' + (st.t === o.t) + '"><span><b>' + esc(o.label) + '</b><span class="small">' + esc((o.why ? "Déconseillée aujourd'hui : " + o.why + "." : "Possible aujourd'hui.") + (o.info ? " " + o.info.charAt(0).toUpperCase() + o.info.slice(1) + "." : "")) + '</span></span><span class="chev" aria-hidden="true">›</span></button>';
    });
    h += '<button type="button" class="pick' + (st.t === LIBRE ? " sel" : "") + '" data-sh="t" data-v="' + LIBRE + '" aria-pressed="' + (st.t === LIBRE) + '"><span><b>Séance libre</b><span class="small">' + (lib ? "Tu continues la séance libre d'aujourd'hui." : "Tu composes avec le matériel que tu as.") + '</span></span><span class="chev" aria-hidden="true">›</span></button></div>';
    if (st.t) {
      var o = opts.filter(function (x) { return x.t === st.t; })[0], to = st.t === LIBRE ? "la séance libre" : shortName(st.t);
      if (st.t === LIBRE) {
        var zt = zoneTxt(profOf(type, P && inBlock(date) ? weekOf(date) : 1));
        h += zt ? '<div class="note info"><b>Elle peut compter comme ' + esc(nm) + ".</b> Si tu y travailles surtout " + zt + ", " + esc(nm) + " est faite pour la semaine. Pour la récupération, elle compte selon les muscles travaillés.</div>"
          : '<div class="note info">Elle ne compte pas comme ' + esc(nm) + " : " + esc(nm) + " reste à faire cette semaine. Pour la récupération, elle compte selon les muscles travaillés.</div>";
      }
      if (o && o.why) h += '<div class="note warn">Déconseillée aujourd\'hui : ' + esc(o.why) + ". C'est ton choix : tu peux passer à " + esc(to) + " quand même.</div>";
      if (items.length) {
        var tdef = st.t !== LIBRE ? sessionDef(st.t) : null, tk = {}, n = 0;
        if (tdef) (tdef.ex || []).forEach(function (e) { var k = exCat(e); if (k) tk[k] = true; });
        items.forEach(function (it) { n += rowsN(it.rows); });
        var lines = items.map(function (it) { return esc(CAT[it.k] ? CAT[it.k].n : it.nom) + ", " + esc(rowsTxt(it.rows)) + (tdef ? (it.k && tk[it.k] ? " : dans " + esc(to) : " : dans une séance libre") : ""); }).join("<br>");
        h += "<h3>" + (n > 1 ? "Les " + n + " séries déjà notées" : "La série déjà notée") + '</h3><div role="radiogroup">';
        h += '<button type="button" class="opt" role="radio" data-sh="garde" data-v="1" aria-checked="' + st.garde + '"><span class="radio" aria-hidden="true"></span><span><b>' + (st.t === LIBRE ? "Les reprendre dans la séance libre" : "Les garder") + '</b><span class="small muted">' + lines + (st.t === LIBRE ? "<br>Tu continues à partir de là." : "<br>Elles restent dans ton historique et tes progrès ; " + esc(nm) + " n'est pas comptée comme faite.") + "</span></span></button>";
        h += '<button type="button" class="opt" role="radio" data-sh="garde" data-v="0" aria-checked="' + !st.garde + '"><span class="radio" aria-hidden="true"></span><span><b>Les effacer</b><span class="small muted">Comme si tu n\'avais pas commencé ' + esc(nm) + ".</span></span></button></div>";
      } else h += '<p class="small muted">Ce que tu as noté pour ' + esc(nm) + " sera mis de côté : tu peux annuler le changement tant que la journée n'est pas finie.</p>";
      h += '<div class="row"><button type="button" class="btn primary grow" data-sh="go">Passer à ' + esc(to) + (o && o.why ? " quand même" : "") + '</button><button type="button" class="btn quiet" data-sh="cancel">Annuler</button></div>';
    } else h += '<div><button type="button" class="btn wide" data-sh="cancel">Annuler</button></div>';
    return h;
  }
  openSheet(draw(), function (b, close, back) {
    var a = b.dataset.sh;
    if (a === "cancel") { close(); return; }
    if (a === "t" || a === "garde") {
      if (a === "t") st.t = b.dataset.v; else st.garde = b.dataset.v === "1";
      var dl = back.querySelector(".dialog"), sc = dl.scrollTop; dl.innerHTML = draw(); dl.scrollTop = sc;
      var f = back.querySelector('[data-sh="' + a + '"][data-v="' + b.dataset.v + '"]'); if (f) f.focus();
      return;
    }
    if (a === "go" && st.t) {
      var o = opts.filter(function (x) { return x.t === st.t; })[0];
      close(); chgApply(date, type, st.t, st.garde && items.length > 0, o);
    }
  }, true);
}
function chgApply(date, type, T, garde, o) {
  var s = seance(date, type), id = seanceId(date, type), items = chgItems(date, type, s), c = { t: T, garde: garde, avant: {}, n: 0, u: [], copies: [], inT: [], inL: [] };
  items.forEach(function (it) { c.n += rowsN(it.rows); });
  keysOf(s).forEach(function (k) { if (NOT_DATA.indexOf(k) < 0 && k !== "smod") { c.avant[k] = JSON.parse(JSON.stringify(s[k])); delete s[k]; } });
  if (s.liste) { c.avant.liste = JSON.parse(JSON.stringify(s.liste)); c.avant.nU = s.nU; delete s.liste; delete s.nU; }
  var L = libreOf(date);
  function libre() {
    if (!L) { L = seance(date, LIBRE, true); L.libre = true; L.lieu = "club"; L.liste = []; L.nU = 0; c.libNew = true; }
    if (!L.liste) L.liste = [];
    return L;
  }
  function toLibre(it) {
    var l = libre(); l.nU = (l.nU || 0) + 1; var u = "lx" + l.nU, x = { u: u, k: it.k && CAT[it.k] ? it.k : "autre" };
    if (x.k === "autre") { x.nom = it.nom; var mk = keysOf(it.mu || {})[0]; if (mk) x.mu = mk; }
    if (it.cible) x.cible = it.cible;
    l.liste.push(x); l.sets = l.sets || {}; l.sets[u] = JSON.parse(JSON.stringify(it.rows)); c.u.push(u);
    var ln = CAT[x.k] ? CAT[x.k].n : it.nom; if (c.inL.indexOf(ln) < 0) c.inL.push(ln);
  }
  if (T === LIBRE) {
    libre(); c.libRemp = L.remplace || null; c.libZr = !!L.zr; c.libCompte = L.compte;
    L.remplace = type; L.zr = 1; delete L.compte;
    if (garde) items.forEach(toLibre);
    if (!L.checkin && s.checkin) { L.checkin = JSON.parse(JSON.stringify(s.checkin)); c.ckL = true; }
  } else {
    var x = seance(date, T, true), tdef = sessionDef(T), used = {};
    x.ajoutee = true; x.pour = type;
    if (!x.checkin && s.checkin) x.checkin = JSON.parse(JSON.stringify(s.checkin));
    s.smod = { statut: "remplace", par: { k: "prog", t: T, started: true } };
    if (o && o.later && !autoOn()) { D.avances = D.avances || {}; D.avances[o.later + "_" + T] = date; s.smod.par.from = o.later; x.avanceDe = o.later; c.av = o.later + "_" + T; }
    if (autoOn()) { var pj = plj(date, true); c.pj = { choix: pj.choix, force: pj.force }; pj.choix = T; if (o && o.why) pj.force = true; else delete pj.force; }
    if (garde) items.forEach(function (it) {
      var te = it.k ? (tdef.ex || []).filter(function (e) { return exCat(e) === it.k && !used[e.id]; })[0] : null;
      if (te) { used[te.id] = true; x.sets = x.sets || {}; x.sets[te.id] = JSON.parse(JSON.stringify(it.rows)); c.copies.push(te.id); c.inT.push(te.name); }
      else toLibre(it);
    });
  }
  s.change = c;
  persist(); render();
  var el = document.getElementById(T === LIBRE ? "libre" : "sess-" + seanceId(date, T)); if (el) el.scrollIntoView({ block: "start" });
  toast(T === LIBRE ? "Séance libre à la place de " + shortName(type) + "." : shortName(T) + " à la place de " + shortName(type) + ".");
}
function chgUndo(id) {
  var s = D.seances[id]; if (!s || !s.change) return;
  var us = id.lastIndexOf("_"), date = id.slice(0, us), type = id.slice(us + 1), c = s.change, L = libreOf(date), extra = [];
  function rest(doc, drop) { var x = JSON.parse(JSON.stringify(doc)); (drop || []).forEach(function (k) { if (x.sets) delete x.sets[k]; }); if (x.sets && !keysOf(x.sets).length) delete x.sets; return hasData(x); }
  var X = c.t !== LIBRE ? seance(date, c.t) : null;
  if (X && rest(X, c.copies)) extra.push(shortName(c.t));
  if (L && c.libNew && rest(L, c.u)) extra.push("la séance libre");
  function run() {
    if (c.t !== LIBRE) {
      delete D.seances[seanceId(date, c.t)];
      if (c.av && D.avances) delete D.avances[c.av];
      if (c.pj) { var pj = plj(date, true); if (c.pj.choix) pj.choix = c.pj.choix; else delete pj.choix; if (c.pj.force) pj.force = c.pj.force; else delete pj.force; }
      delete s.smod;
    }
    if (L) {
      if (c.libNew) delete D.seances[seanceId(date, LIBRE)];
      else {
        L.liste = (L.liste || []).filter(function (it) { return c.u.indexOf(it.u) < 0; }); c.u.forEach(function (u) { if (L.sets) delete L.sets[u]; });
        if (c.t === LIBRE) { if (c.libRemp) L.remplace = c.libRemp; else delete L.remplace; if (!c.libZr) delete L.zr; if (c.libCompte === true || c.libCompte === false) L.compte = c.libCompte; else delete L.compte; if (c.ckL) delete L.checkin; }
      }
    }
    keysOf(c.avant).forEach(function (k) { s[k] = c.avant[k]; });
    delete s.change;
    persist(); render(); toast("Changement annulé : retour à " + shortName(type) + ".");
    var el = document.getElementById("sess-" + id); if (el) el.scrollIntoView({ block: "start" });
  }
  if (extra.length) dialog("Annuler le changement ?", '<p class="small">Ce que tu as noté dans ' + esc(extra.join(" et ")) + " depuis le changement sera effacé. Tu retrouves " + esc(shortName(type)) + " comme avant.</p>", [{ label: "Annuler le changement", cls: "danger", run: run }, { label: "Garder", cls: "primary" }]);
  else run();
}
function smodAct(b) {
  var id = b.dataset.id, s = D.seances[id] || null, us = id.lastIndexOf("_"), date = id.slice(0, us);
  if (s) { smodCleanup(date, s); delete s.smod; } persist(); render();
}

/* ================= Claude (sans API) ================= */
function claudeSheet(where) {
  var h = '<section class="sheet"><h2>Demander à Claude</h2><p class="small muted">Le carnet prépare un texte avec ton programme, tes 3 dernières semaines et ta question. Il le copie, puis ouvre Claude : colle-le si la question n\'apparaît pas. Il faut un compte Claude, même gratuit. Rien n\'est envoyé sans que tu le colles toi-même.</p><div class="row">' +
    (where === "jour" ? '<button type="button" class="btn primary" data-act="ask" data-q="jour">Ajuster ma séance du jour</button>' : "") +
    '<button type="button" class="btn ' + (where === "jour" ? "" : "primary") + '" data-act="ask" data-q="semaine">Analyser ma semaine</button></div>' +
    '<label class="field" for="claude-q"><span>Ou pose ta propre question</span><textarea id="claude-q" placeholder="ex. J\'ai mal au coude droit sur les tractions, que faire ?"></textarea></label><div><button type="button" class="btn" data-act="ask" data-q="libre">Préparer ma question</button></div>';
  if (S.prompt) h += '<details><summary class="small">Voir le texte copié</summary><textarea class="prompt-box" readonly>' + esc(S.prompt) + "</textarea></details>";
  return h + "</section>";
}
function summarize(s) {
  var def = sessionDef(s.type), isLib = s.type === LIBRE, ci = cardioInfo(s), cNew = ci && !ci.legacy && !ci.test;
  var parts = [fmtShort(s.date) + " " + (isLib ? "séance libre (" + lieuLabel(s.lieu).toLowerCase() + (s.remplace ? ", remplace " + shortName(s.remplace) : "") + ")" : ci && ci.free ? cardioTitle(s).toLowerCase() : cNew ? (def ? def.short || def.name : "course") + (ci.ctype ? " (" + listLabel(CTYPES, ci.ctype).toLowerCase() + ")" : "") : s.plan ? s.plan.short : def ? def.short || def.name : s.type)];
  if (cNew) { var cs = cardioSummary(s, ci); if (cs) parts.push(cs); }
  if (s.avSem) parts.push("avancée de la semaine " + s.semaine + " du programme");
  if (s.lim) parts.push("charges limitées (matériel de la maison), pas représentative de la force");
  var r = readiness(ckVals(s)), cv = ckVals(s); if (r) parts.push("forme " + fmt(r.avg, 1) + "/5 (" + CHECK.map(function (q) { return q.k + " " + cv[q.k]; }).join(", ") + ")");
  (s.liste || []).forEach(function (it) {
    var c = CAT[it.k], rows = valuesOf((s.sets && s.sets[it.u]) || {}).filter(function (x) { return x && (toNum(x.c) !== null || toNum(x.r) || toNum(x.t)); });
    if (!rows.length) return;
    var nm = libreName(it) + (it.k === "autre" ? " (hors liste" + (it.mu ? ", " + muscleName(it.mu).toLowerCase() : "") + ")" : c && c.per ? " (kg par haltère)" : c && c.bw ? " (lest)" : "");
    parts.push((isLib ? "" : "en plus, ") + nm + " : " + rows.map(function (x) { return c && c.time ? (toNum(x.c) ? "+" + x.c + " kg " : "") + (x.t || "?") + " s, marge " + (x.m !== undefined ? x.m : "?") + " s" : (x.c !== undefined ? x.c : "?") + "×" + (x.r || "?") + "@" + (x.rir !== undefined ? x.rir : "?"); }).join(", "));
  });
  if (!isLib) keysOf(s.sets).forEach(function (k) { if (plusListe(s).some(function (it) { return it.u === k; })) return; var rows = valuesOf(s.sets[k]).filter(function (x) { return toNum(x.c) !== null || toNum(x.r); }); if (rows.length) parts.push(k + " : " + rows.map(function (x) { return (x.c !== undefined ? x.c : "?") + "×" + (x.r || "?") + "@" + (x.rir !== undefined ? x.rir : "?"); }).join(", ")); });
  keysOf(s.mods).forEach(function (k) {
    var m = s.mods[k], rp = s.remp && s.remp[k], t = k + (m.statut === "saute" ? " sauté" : " remplacé" + (rp && rp.nom ? " par " + rp.nom : ""));
    if (m.motif) t += " (" + motifLabel(MOTIFS_EX, m.motif) + (m.zone ? " : " + keysOf(m.zone).map(labelZone).join("/") : "") + (m.precision ? ", " + m.precision : "") + ")";
    if (rp && rp.sets) { var rr = rowsOk(rp.sets); if (rr.length) t += " : " + rr.map(function (x) { return x.c + "×" + x.r + "@" + (x.rir !== undefined ? x.rir : "?"); }).join(", "); }
    parts.push(t);
  });
  if (s.arret && s.arret.motif) parts.push("séance terminée plus tôt : " + motifLabel(MOTIFS_ARRET, s.arret.motif) + (s.arret.zone ? " (" + keysOf(s.arret.zone).map(labelZone).join("/") + ")" : "") + (s.arret.intensite ? ", douleur " + s.arret.intensite + "/10" : "") + (s.arret.note ? ", " + s.arret.note : ""));
  if (s.smod && s.smod.statut) parts.push("séance " + smodText(s));
  if (s.intensite) parts.push("intensité " + s.intensite.toLowerCase() + (s.combats ? ", " + s.combats + " min de combat" : ""));
  if (s.duree && !cNew) parts.push(s.duree + " min" + (s.distance ? ", " + s.distance + " km" : "") + (s.allures ? ", allures tenues : " + s.allures.toLowerCase() : ""));
  if (s.distanceTest) parts.push("test 6 min : " + s.distanceTest + " m");
  if (s.footing) parts.push("footing " + s.footing + " min");
  if (s.tests) parts.push("tests " + JSON.stringify(s.tests));
  if (s.mensu) parts.push("mensurations " + JSON.stringify(s.mensu));
  var b = s.bilan || {};
  if (b.rpe) parts.push("difficulté " + b.rpe + "/10");
  if (b.douleurs) { var dl = keysOf(b.douleurs).filter(function (k) { return b.douleurs[k]; }); if (dl.length) parts.push("douleurs : " + dl.map(labelZone).join(", ")); }
  if (b.note) parts.push("note : " + b.note);
  return "- " + parts.join(" ; ");
}
function planText(date) {
  var w = P ? weekOf(date) : null, types = plannedFor(date) || [], lib = libreOf(date);
  var out = types.map(function (t) {
    var def = P.sessions[t];
    if (!def) return t;
    if (isReplaced(date, t)) return def.name + " : remplacée aujourd'hui par une séance libre (" + lieuLabel(lib.lieu).toLowerCase() + ").";
    if (def.kind === "muscu") return def.name + " :\n" + def.ex.map(function (e) { var p = presc(e, w); if (!p) return null; var sg = suggestion(e, p, date); return "  " + e.id + " " + nomEx(e) + " : " + p.sets + "×" + p.reps + (p.load ? ", " + p.load : "") + ", RIR " + p.rir + (sg ? " (charge conseillée " + loadLabel(e, sg.load) + ")" : ""); }).filter(Boolean).join("\n");
    if (def.kind === "course") { var cp = def.plan[w - 1] || def.plan[def.plan.length - 1], fl = cp.fr ? fmtLine(cp.fr) : ""; return def.name + " : " + cp.texte + (fl ? " (format : " + fl + (cp.fr.viseTxt ? ", visé " + cp.fr.viseTxt + " par répétition" : "") + ")" : ""); }
    return def.name;
  });
  if (lib && !types.some(function (t) { return isReplaced(date, t); })) out.push("Séance libre en plus (" + lieuLabel(lib.lieu).toLowerCase() + ").");
  cardioOf(date).forEach(function (s) { out.push("Activité ajoutée : " + cardioTitle(s).toLowerCase() + "."); });
  return out.join("\n") || "Rien de prévu.";
}
function buildPrompt(kind, question) {
  var date = S.date, mon = mondayOfDate(date), blk = blockWeek(mon), w = blk ? weekOf(mon) : null, from = addDays(date, -21);
  var hist = valuesOf(D.seances).filter(function (s) { return s.date >= from && s.date <= date && (hasData(s) || s.checkin); }).sort(function (a, b) { return a.date < b.date ? -1 : 1; }).map(summarize).join("\n") || "Aucune séance notée.";
  var pes = valuesOf(D.pesees).filter(function (p) { return p.date >= from && toNum(p.kg); }).sort(function (a, b) { return a.date < b.date ? -1 : 1; }).map(function (p) { return fmtShort(p.date) + " " + p.kg + " kg"; }).join(", ") || "aucune";
  var avgs = [], sleeps = []; for (var m = mondayOfDate(addDays(date, -28)); m <= mon; m = addDays(m, 7)) { var a = weekAvg(m), sl = sleepWeek(m); if (a) avgs.push("semaine du " + fmtShort(m) + " " + fmt(a, 2) + " kg"); if (sl.n) sleeps.push("semaine du " + fmtShort(m) + " " + fmtHours(sl.avg) + " (" + sl.n + " nuit" + (sl.n > 1 ? "s" : "") + ")"); }
  var nuits = valuesOf(D.pesees).filter(function (p) { return p.date >= from && p.date <= date && parseHours(p.sommeil) !== null; }).sort(function (a, b) { return a.date < b.date ? -1 : 1; }).map(function (p) { return fmtShort(p.date) + " " + fmtHours(parseHours(p.sommeil)); }).join(", ");
  var bilans = valuesOf(D.semaines).filter(function (b) { return (P && b.programme === P.id) || (b.lundi && b.lundi >= mondayOfDate(from)); }).map(function (b) { return (b.semaine ? "S" + b.semaine : "semaine du " + fmtShort(b.lundi)) + (b.version && P && P.versions[b.version] ? ", " + P.versions[b.version].label.toLowerCase() : "") + (b.fatigue ? ", fatigue " + b.fatigue + "/10" : "") + (b.sommeil ? ", sommeil " + b.sommeil + " h" : "") + (b.douleurs ? ", douleurs : " + b.douleurs : "") + (b.exercices ? ", exercices : " + b.exercices : ""); }).join("\n") || "aucun";
  var ask = kind === "jour" ? "Propose des ajustements concrets pour la séance prévue aujourd'hui (charges en kg, nombre de séries, RIR, exercice à remplacer si besoin), en tenant compte de mon check-in du jour, de mes dernières séances et de mon activité sportive récente."
    : kind === "semaine" ? "Fais le bilan de ma semaine " + (blk ? w : "du " + fmtShort(mon)) + " (progression des charges, forme, poids par rapport à l'objectif, douleurs) et propose 2 ou 3 ajustements précis pour la semaine suivante."
    : "Réponds à ma question : « " + question + " »";
  return "Tu es mon préparateur physique. Réponds en français, en me tutoyant.\n\nMON PROGRAMME ET SES RÈGLES\n" + (P ? (P.contexte || "") + (date > lastDay() ? "\nCe bloc est terminé : je fais des séances libres en attendant le suivant." : "") : "Pas de programme : je compose mes séances moi-même (séances libres) et je suis mon volume par muscle et ma force.") +
    "\n\nAUJOURD'HUI : " + fmtLong(date) + ", " + weekLabel(date).toLowerCase() + ".\nSéance prévue :\n" + planText(date) +
    "\n\nMES SÉANCES DES 21 DERNIERS JOURS (exercice : charge×reps@RIR ; pour les tractions, les dips et les pompes, la charge est le lest ; en séance libre, exercice au temps : durée et marge en secondes ; fractionné : valeur de chaque répétition saisie, FC de fin de répétition entre parenthèses)\n" + hist +
    "\n\nVOLUME DE LA SEMAINE " + (blk ? w : "du " + fmtShort(mon)) + " (séries de travail fractionnées, faites" + (blk ? " / prévues" : "") + ") : " + volText(mon) +
    "\nCHARGE DE LA SEMAINE (durée en min × difficulté sur 10) : " + chargeText(mon) + souTexte(mon) + profilText() +
    "\n\nPESÉES : " + pes + "\nMOYENNES PAR SEMAINE (4 dernières semaines) : " + (avgs.join(", ") || "aucune") + "\nSOMMEIL PAR NUIT : " + (nuits || "non noté") + (sleeps.length ? "\nSOMMEIL MOYEN PAR SEMAINE : " + sleeps.join(", ") : "") + "\nBILANS DE SEMAINE :\n" + bilans + (function () { var fz = fatigueReasons(date); return fz.list.length ? "\nSIGNES DE FATIGUE (alerte de l'application) : " + fz.list.join(" ") : ""; })() +
    "\n\nMA DEMANDE\n" + ask +
    "\n\nFORMAT : 180 mots maximum, phrases courtes ou puces, chiffres précis. Reste dans la logique du programme sans le réécrire. S'il manque des données, dis lesquelles noter. Une séance arrêtée pour manque de temps ou imprévu, ou un exercice remplacé faute de matériel, ne signale pas une baisse de forme. Pas de diagnostic médical : une douleur qui dure ou augmente se montre à un professionnel de santé. Si tu proposes de modifier le programme, rappelle en une ligne que mon coach valide les changements.";
}
function profilText() {
  var b = fcBands(); if (!b) return "";
  return "\nPROFIL CARDIO : FC max " + b.mx.v + " bpm" + (b.mx.est ? " (estimée d'après l'âge)" : " (mesurée)") + ", récupération active < " + b.recupHi + " bpm, endurance fondamentale " + b.efLo + "–" + b.efHi + " bpm.";
}
function copyText(t) {
  function fallback() {
    var ta = document.createElement("textarea"); ta.value = t; ta.setAttribute("readonly", ""); ta.style.position = "fixed"; ta.style.opacity = "0";
    document.body.appendChild(ta); ta.select(); var ok = false; try { ok = document.execCommand("copy"); } catch (err) {} document.body.removeChild(ta); return ok;
  }
  if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(t).then(function () { return true; }, function () { return fallback(); });
  return Promise.resolve(fallback());
}
function ask(kind) {
  var q = document.getElementById("claude-q"), question = q ? q.value.trim() : "";
  if (kind === "libre" && !question) { toast("Écris d'abord ta question."); if (q) q.focus(); return; }
  var text = buildPrompt(kind, question);
  S.prompt = text;
  var url = text.length <= 1800 ? "https://claude.ai/new?q=" + encodeURIComponent(text) : "https://claude.ai/new";
  copyText(text).then(function (ok) { toast(ok ? "Texte copié. Colle-le dans Claude s'il n'apparaît pas." : "Copie impossible : ouvre « Voir le texte copié » et copie-le à la main."); });
  var win = null; try { win = window.open(url, "_blank", "noopener"); } catch (err) {}
  if (!win) { var a = document.createElement("a"); a.href = url; a.target = "_blank"; a.rel = "noopener noreferrer"; document.body.appendChild(a); a.click(); a.remove(); }
  render();
}

/* ================= Export / import ================= */
function sauvCfg() { return D.sauv || (D.sauv = {}); }
function sauvEtat() {
  var c = D.sauv || {}, t = todayStr(), dern = c.le || null, prem = null, n = 0;
  valuesOf(D.seances).forEach(function (s) {
    if (!hasData(s) || (s.smod && s.smod.statut === "saute")) return;
    if (!prem || s.date < prem) prem = s.date;
    if (!dern || s.date >= dern) n++;
  });
  var ref = dern || prem;
  return { le: dern, n: n, jours: ref ? Math.max(0, diffDays(t, ref)) : 0, freq: c.freq === undefined ? 7 : c.freq, tard: c.tard || null };
}
/* Rappel discret en haut du jour : jamais pendant une séance, seulement s'il y a du nouveau à sauvegarder */
function sauvNote() {
  var e = sauvEtat(), t = todayStr();
  if (S.date !== t || !e.freq || !e.n || e.jours < e.freq || (e.tard && t < e.tard)) return "";
  if (valuesOf(D.seances).some(function (s) { return s.date === t && hasData(s); })) return "";
  return '<div class="sauv-mini"><span>' + (e.le ? "Dernière sauvegarde il y a " + e.jours + " j" : "Aucune sauvegarde récente") + '</span><button type="button" class="linkbtn" data-act="export">Exporter</button><button type="button" class="sauv-x" data-act="sauvtard" aria-label="Me le rappeler dans 3 jours">' + ICON_X + "</button></div>";
}
function sauvReglage() {
  var e = sauvEtat();
  return '<p class="small">' + (e.le ? "Dernière sauvegarde : <b>" + esc(e.jours ? fmtLong(e.le) : "aujourd\'hui") + "</b>." + (e.jours && e.n ? " " + e.n + " séance" + (e.n > 1 ? "s notées" : " notée") + " depuis." : "") : "Aucune sauvegarde récente.") + "</p>";
}
function partageFichier(texte, name, type, ok) {
  var blob = new Blob([texte], { type: type }), file = null; try { file = new File([blob], name, { type: type }); } catch (err) {}
  if (file && navigator.canShare && navigator.canShare({ files: [file] })) { navigator.share({ files: [file], title: "Sauvegarde du carnet" }).then(function () { ok(); toast("Sauvegarde exportée."); }, function () {}); return; }
  var url = URL.createObjectURL(blob), a = document.createElement("a");
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
  ok(); toast("Sauvegarde téléchargée : " + name);
}
function exportData() {
  persistNow();
  partageFichier(JSON.stringify({ format: "carnet-muscu-export", v: 1, exporte: new Date().toISOString(), data: D }, null, 1), "carnet-musculation-" + todayStr() + ".json", "application/json", function () { var c = sauvCfg(); c.le = todayStr(); delete c.tard; persistNow(); render(); });
}
function importFile(file) {
  var reader = new FileReader();
  reader.onload = function () {
    var obj; try { obj = JSON.parse(reader.result); } catch (err) { toast("Ce fichier n'est pas lisible."); return; }
    if (obj && obj.format === "carnet-muscu-export" && obj.data) {
      dialog("Restaurer cette sauvegarde ?", '<p class="small">Sauvegarde du ' + esc(new Date(obj.exporte).toLocaleDateString("fr-FR")) + '. Elle remplace toutes les données actuelles de ce téléphone.</p>', [
        { label: "Restaurer", cls: "primary", run: function () { if (ABIME !== null) { try { localStorage.setItem(KEY_ABIME, ABIME); } catch (err) {} ABIME = null; storageOK = true; } D = normalize(obj.data); var dx = new Date(obj.exporte); if (!isNaN(dx)) { sauvCfg().le = ymd(dx); delete sauvCfg().tard; } migrateCardio(); freezeAll(true); persistNow(); setActive(); S.date = initialDate(); S.mon = mondayOfDate(S.date); S.view = "jour"; render(); toast("Sauvegarde restaurée."); } },
        { label: "Annuler" }]);
      return;
    }
    try { var p = validateProgram(obj.programme || obj); confirmInstall(p, null); } catch (err) { toast(err.message); }
  };
  reader.readAsText(file);
}
function confirmInstall(p, link) {
  var body = '<p class="small">' + esc((p.athlete ? p.athlete + ", " : "") + (p.titre || "Programme")) + ", du " + esc(fmtLongFrom(p.debut)) + " pendant " + p.semaines + " semaines.</p>" +
    (D.programmes[p.id] ? '<p class="small muted">Ce programme est déjà installé : il sera mis à jour. Tes séances notées sont conservées.</p>' : '<p class="small muted">Tes éventuelles séances déjà notées sont conservées.</p>');
  dialog("Installer ce programme ?", body, [{ label: "Installer", cls: "primary", run: function () { installProgram(p, link); } }, { label: "Annuler" }]);
}
function fmtLongFrom(s) { return parse(s).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" }); }
function tryInstallFromText(text, link) {
  var code = extractCode(text);
  if (!code) { toast("Lien non reconnu. Copie le lien complet envoyé par ton coach."); return; }
  decodeProgram(code).then(function (p) { confirmInstall(p, link || ("" + location.origin + location.pathname + "#p=" + code)); }, function (err) { toast(err.message); });
}

/* ================= Bilans : une semaine, plusieurs semaines ou un bloc ; vue d'ensemble et détail ; PDF ================= */
function bilProgs() {
  return valuesOf(D.programmes).filter(function (p) { return p && p.debut && p.semaines && p.sessions && p.id !== D.complement && (p === P || valuesOf(D.seances).some(function (s) { return s.programme === p.id && realData(s); })); })
    .sort(function (a, b) { return a.debut < b.debut ? 1 : -1; });
}
function bilProgAt(mon) { var L = bilProgs(); for (var i = 0; i < L.length; i++) if (mon >= mondayOfDate(L[i].debut) && mon <= lastDayProg(L[i])) return L[i]; return null; }
function bilWeeksOf(p) { var out = [], m = mondayOfDate(p.debut); for (var w = 0; w < p.semaines; w++) out.push(addDays(m, w * 7)); return out; }
function bilPlanned(p, w) {
  if (!p || !p.versions) return null; var v = p.versions[keysOf(p.versions)[0]]; if (!v || !v.jours) return null; var n = 0;
  v.jours.forEach(function (j) { (j || []).forEach(function (t) { var d = p.sessions[t]; if (d && d.kind !== "repos" && t !== "REPOS" && !planSkip(p, t, w)) n++; }); });
  return n;
}
function bilName(s) { if (s.type === LIBRE) return "Séance libre"; if (isCardioType(s.type)) return cardioTitle(s); if (s.plan && s.plan.short) return s.plan.short; var d = defOf(s); return d ? d.short || d.name : s.type; }
function bilExList(s) { if (s.plan) return s.plan.ex.map(function (x) { return { e: x, p: x.p }; }); var d = defOf(s); return d && d.ex ? d.ex.map(function (e) { return { e: e, p: presc(e, s.semaine || 1) }; }) : []; }
function bilLine(s) {
  var o = { date: s.date, nom: bilName(s), txt: "", droite: "", ko: false, rpe: toNum((s.bilan || {}).rpe), forme: null };
  var r = readiness(ckVals(s)); if (r) o.forme = r.avg;
  if (s.smod && s.smod.statut) { o.ko = s.smod.statut === "saute"; o.txt = o.ko ? (s.smod.motif ? motifLabel(MOTIFS_SMOD, s.smod.motif) : "") : smodText(s); o.droite = o.ko ? "sautée" : ""; return o; }
  var d = defOf(s) || {};
  if (s.sets && (d.kind === "muscu" || s.plan)) {
    var L = bilExList(s);
    for (var i = 0; i < L.length; i++) {
      var rows = rowsOk(s.sets[L[i].e.id]); if (!rows.length) continue;
      var e = L[i].e, p = L[i].p, top = topLoad(rows), rirs = rows.map(function (x) { return toNum(x.rir); }).filter(function (x) { return x !== null; });
      o.txt = nomEx(e) + " : " + loadLabel(e, top) + " × " + rows.map(function (x) { return toNum(x.r); }).join(", ");
      if (rirs.length) o.droite = "RIR " + fmt(Math.min.apply(null, rirs));
      if (p && p.repsN && !e.time && rows.some(function (x) { return toNum(x.r) < p.repsN; })) { o.ko = true; o.droite = "sous la cible"; }
      break;
    }
  } else if (d.kind === "sport") o.txt = [s.stype ? s.stype.toLowerCase() : "", toNum(s.duree) ? toNum(s.duree) + " min" : "", s.intensite ? s.intensite.toLowerCase() : ""].filter(Boolean).join(", ");
  else if (toNum(s.duree)) o.txt = toNum(s.duree) + " min";
  if (!o.droite && o.rpe) o.droite = "difficulté " + fmt(o.rpe);
  var n = (s.bilan || {}).note; if (n) o.note = n;
  return o;
}
function bilWeek(mon) {
  var sun = addDays(mon, 6), p = bilProgAt(mon), w = p ? weekOfProg(p, mon) : null;
  var ss = valuesOf(D.seances).filter(function (s) { return s.date >= mon && s.date <= sun && s.type !== "REPOS" && (hasData(s) || isSkipped(s)); }).sort(function (a, b) { return a.date < b.date ? -1 : 1; });
  var av = !p ? [] : valuesOf(D.seances).filter(function (s) { return s.avSem && s.programme === p.id && s.semaine === w && s.date < mon && realData(s) && !(s.smod && s.smod.statut); });
  /* une séance avancée compte dans sa semaine ; sa charge reste au jour où elle a été faite */
  var done = ss.filter(function (s) { return realData(s) && !(s.avSem && p && s.programme === p.id && s.semaine > w); }).concat(av), lines = ss.map(bilLine), formes = lines.map(function (l) { return l.forme; }).filter(function (x) { return x !== null; });
  var charge = 0; ss.forEach(function (s) { charge += (s.smod && s.smod.statut ? smodLoad(s) : sessLoad(s)) || 0; });
  var planned = p ? bilPlanned(p, w) : null; if (planned !== null && planned < done.length) planned = done.length;
  var sw = sleepWeek(mon), notes = lines.filter(function (l) { return l.note; }).map(function (l) { return { date: l.date, t: l.note }; });
  var wd = p && p === P ? D.semaines[weekDocId(w)] : null; if (wd && wd.douleurs) notes.push({ date: sun, t: "Douleurs de la semaine : " + wd.douleurs });
  lines.forEach(function (l, i) { if (ss[i].avSem) l.nom += " (sem. " + ss[i].semaine + ")"; });
  lines = av.map(function (s) { return { date: s.date, nom: bilName(s), txt: "faite en avance", droite: "", ko: false, rpe: null, forme: null }; }).concat(lines);
  return { mon: mon, sun: sun, prog: p, w: w, ss: ss, done: done.length, planned: planned, lines: lines, skipped: ss.filter(isSkipped), forme: formes.length ? formes.reduce(function (a, b) { return a + b; }, 0) / formes.length : null,
    charge: charge || null, poids: weekAvg(mon), sommeil: sw.avg, notes: notes, deload: !!(p && p.deload && p.deload.indexOf(w) >= 0) };
}
function bilKeys(p) {
  var out = []; if (!p) return out;
  keysOf(p.sessions).forEach(function (t) { var d = p.sessions[t]; if (d && d.kind === "muscu" && d.ex && d.ex[0] && !d.ex[0].time) out.push({ t: t, id: d.ex[0].id, e: d.ex[0] }); });
  return out.slice(0, 5);
}
function bilBest(wk, k) {
  var best = null;
  wk.ss.forEach(function (s) {
    if (s.type !== k.t || !s.sets || !realData(s) || !forceOk(s)) return;
    rowsOk(s.sets[k.id]).forEach(function (r) { var c = toNum(r.c), sc = e1rm(c + (k.e.bw ? bodyweight(s.date) : 0), toNum(r.r), 0); if (!best || sc > best.sc) best = { c: c, r: toNum(r.r), sc: sc }; });
  });
  return best;
}
function bilEvo(v) { return Math.abs(v) < 0.5 ? "stable" : (v > 0 ? "+" : "-") + fmt(Math.abs(v), Math.abs(v) < 10 ? 1 : 0) + " %"; }
function bilSet(k, b) { return b ? (k.e.bw ? (b.c > 0 ? "+" + fmt(b.c) : "poids du corps") : fmt(b.c) + " kg") + " × " + b.r : "–"; }
var JOURS_LONGS = ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"];
function bilModel(weeks, prog) {
  var today = todayStr(), W = weeks.slice().sort().filter(function (m) { return m <= today; }).map(bilWeek); if (!W.length) return null;
  var m = { W: W, prog: prog, from: W[0].mon, to: W[W.length - 1].sun, done: 0, planned: 0, hasPlan: true, notes: [], skipped: [] };
  var formes = [], poids = [], som = [];
  W.forEach(function (w) { m.done += w.done; if (w.planned === null) m.hasPlan = false; else m.planned += w.planned; if (w.forme !== null) formes.push(w.forme); if (w.poids) poids.push(w.poids); if (w.sommeil !== null) som.push(w.sommeil); m.notes = m.notes.concat(w.notes); m.skipped = m.skipped.concat(w.skipped); });
  var avg = function (a) { return a.length ? a.reduce(function (x, y) { return x + y; }, 0) / a.length : null; };
  m.forme = avg(formes); m.sommeil = avg(som); m.poids = poids.length ? poids[poids.length - 1] : null; m.dPoids = poids.length > 1 ? poids[poids.length - 1] - poids[0] : null;
  var p0 = prog || W[W.length - 1].prog;
  m.ex = bilKeys(p0).map(function (k) {
    var vals = W.map(function (w) { return bilBest(w, k); }), ok = vals.filter(Boolean), a = ok[0], z = ok[ok.length - 1];
    return { k: k, nom: k.e.name, vals: vals, a: a, z: z, n: ok.length, evo: ok.length > 1 ? (z.sc / a.sc - 1) * 100 : null };
  }).filter(function (x) { return x.n; });
  /* à retenir */
  var R = [];
  var fin = W.filter(function (w) { return w.sun < today && w.planned; }), dF = 0, pF = 0; fin.forEach(function (w) { dF += w.done; pF += w.planned; });
  if (m.hasPlan && m.planned) R.push({ ok: !pF || dF / pF >= 0.85, t: m.done + " séance" + (m.done > 1 ? "s" : "") + " faite" + (m.done > 1 ? "s" : "") + " sur " + m.planned + " prévues" + (fin.length < W.length ? ", semaine en cours comprise." : ".") });
  else R.push({ ok: true, t: m.done + " séance" + (m.done > 1 ? "s" : "") + " notée" + (m.done > 1 ? "s" : "") + "." });
  var by = {};
  m.skipped.forEach(function (s) { var n = bilName(s); (by[n] = by[n] || []).push(s); });
  keysOf(by).forEach(function (n) {
    var L = by[n], dj = {}, mo = {}; L.forEach(function (s) { var j = dow(s.date); dj[j] = (dj[j] || 0) + 1; var mt = s.smod.motif; if (mt) mo[mt] = (mo[mt] || 0) + 1; });
    var jm = keysOf(dj).sort(function (a, b) { return dj[b] - dj[a]; })[0], mm = keysOf(mo).sort(function (a, b) { return mo[b] - mo[a]; })[0];
    R.push({ ok: false, b: n, t: L.length + " séance" + (L.length > 1 ? "s" : "") + " sautée" + (L.length > 1 ? "s" : "") + (mm ? " (" + motifLabel(MOTIFS_SMOD, mm) + ")" : "") + (L.length > 1 && dj[jm] > 1 ? ", surtout le " + JOURS_LONGS[jm] : "") + "." });
  });
  var up = m.ex.filter(function (x) { return x.evo !== null && x.evo >= 1; }), flat = m.ex.filter(function (x) { return x.evo !== null && x.evo < 1 && x.n >= 3; });
  if (up.length) R.push({ ok: true, b: "En progression", t: up.map(function (x) { return x.nom + " (" + bilEvo(x.evo) + ")"; }).join(", ") + "." });
  if (flat.length) R.push({ ok: false, b: "Sans progression", t: flat.map(function (x) { return x.nom; }).join(", ") + "." });
  var under = 0; W.forEach(function (w) { w.lines.forEach(function (l) { if (l.ko && l.droite === "sous la cible") under++; }); });
  if (under) R.push({ ok: false, b: "Cible manquée", t: under + " séance" + (under > 1 ? "s" : "") + " avec des répétitions sous la cible." });
  if (m.forme !== null && m.forme < 3) R.push({ ok: false, b: "Forme basse", t: "moyenne de " + fmt(m.forme) + " sur 5 avant les séances." });
  m.retenir = R; m.bref = R.map(function (r) { return (r.b ? r.b + " : " : "") + r.t; }).join(" ");
  var full = prog && W.length === bilWeeksOf(prog).filter(function (x) { return x <= today; }).length && W[0].mon === mondayOfDate(prog.debut);
  m.titre = full ? "Bilan du bloc : " + (prog.titre || "programme") : W.length === 1 ? "Bilan de la semaine" + (W[0].w ? " " + W[0].w : " du " + fmtShort(W[0].mon)) : "Bilan de " + W.length + " semaines";
  m.dates = fmtShort(m.from) + " au " + parse(m.to).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });
  return m;
}
function bilWeekLabel(w) { return w.w ? "Semaine " + w.w + (w.deload ? ", décharge" : "") : "Semaine du " + fmtShort(w.mon); }
function bilRatio(w) { return w.planned !== null ? w.done + " / " + w.planned : String(w.done); }
function bilOverviewHtml(m) {
  var one = m.W.length === 1, h = '<div class="kpis"><div class="kpi"><b>' + (m.hasPlan && m.planned ? m.done + " / " + m.planned : m.done) + "</b><span>séances faites</span></div>";
  h += '<div class="kpi"><b>' + (one || m.dPoids === null ? (m.poids ? fmt(m.poids) : "–") : (m.dPoids >= 0 ? "+" : "") + fmt(m.dPoids)) + "</b><span>" + (one || m.dPoids === null ? "poids moyen (kg)" : "kg, du début à la fin") + "</span></div>";
  h += '<div class="kpi"><b>' + (m.forme !== null ? fmt(m.forme) : "–") + "</b><span>forme sur 5</span></div></div>";
  if (m.ex.length) {
    h += "<h3>" + (one ? "Exercices clés" : "Progression") + '</h3><div class="bil-ex">';
    m.ex.forEach(function (x) {
      h += '<div><b>' + esc(x.nom) + '</b><span class="s">' + esc(one || x.n < 2 ? bilSet(x.k, x.z) : bilSet(x.k, x.a) + " → " + bilSet(x.k, x.z)) + "</span>" + (x.evo !== null ? '<span class="' + (x.evo >= 1 ? "g" : "f") + '">' + bilEvo(x.evo) + "</span>" : "<span></span>") + "</div>";
    });
    h += "</div>" + (one ? "" : '<p class="tiny muted">Meilleure série de la première et de la dernière semaine notées.</p>');
  }
  h += "<h3>À retenir</h3>" + m.retenir.map(function (r) { return '<div class="note ' + (r.ok ? "ok" : "warn") + '">' + (r.b ? "<b>" + esc(r.b) + " :</b> " : "") + esc(r.t) + "</div>"; }).join("");
  return h;
}
function bilDaysHtml(w) {
  if (!w.lines.length) return '<p class="small muted">Aucune séance notée cette semaine.</p>';
  var h = '<div class="bil-det">' + w.lines.map(function (l) { return '<div><span class="j">' + esc(fmtDayName(l.date) + " " + parse(l.date).getDate()) + "</span><span><b>" + esc(l.nom) + "</b>" + (l.txt ? " : " + esc(l.txt.replace(l.nom + " : ", "")) : "") + '</span><span class="r' + (l.ko ? " ko" : "") + '">' + esc(l.droite) + "</span></div>"; }).join("") + "</div>";
  var bits = [w.poids ? "Poids moyen " + fmt(w.poids) + " kg" : "", w.sommeil !== null ? "sommeil " + fmtHours(w.sommeil) : "", w.charge ? "charge " + fmt(w.charge, 0) : ""].filter(Boolean);
  if (bits.length) h += '<p class="tiny muted">' + esc(bits.join(", ")) + ".</p>";
  w.notes.forEach(function (n) { h += '<p class="tiny muted">Remarque du ' + esc(fmtShort(n.date)) + " : « " + esc(n.t) + " »</p>"; });
  return h;
}
function bilDetailHtml(m) {
  if (m.W.length === 1) return bilDaysHtml(m.W[0]);
  return '<div class="bil-weeks">' + m.W.map(function (w) {
    var o = S.bilW === w.mon;
    return '<button type="button" class="bil-w" data-act="bilw" data-d="' + w.mon + '" aria-expanded="' + o + '"><span><b>' + esc(bilWeekLabel(w)) + '</b><span class="small">' + esc(fmtShort(w.mon) + " au " + fmtShort(w.sun)) + '</span></span><span class="small muted">' + esc(bilRatio(w) + (w.forme !== null ? ", forme " + fmt(w.forme) : "")) + '</span><span class="chev2' + (o ? " o" : "") + '" aria-hidden="true"></span></button>' + (o ? '<div class="bil-in">' + bilDaysHtml(w) + "</div>" : "");
  }).join("") + "</div>";
}
function bilDocHtml(m) {
  if (!m) return '<p class="small muted">Rien à montrer pour l\'instant : aucune de ces semaines n\'a commencé.</p>';
  var v = S.bilVue === "det" ? "det" : "ens";
  var h = '<div class="bil-vue" role="group"><button type="button" data-act="bilvue" data-v="ens" aria-pressed="' + (v === "ens") + '">Vue d\'ensemble</button><button type="button" data-act="bilvue" data-v="det" aria-pressed="' + (v === "det") + '">Détail</button></div>';
  h += v === "ens" ? bilOverviewHtml(m) : bilDetailHtml(m);
  return h + '<div class="row"><button type="button" class="btn primary" data-act="bilpdf">Bilan en PDF</button></div><p class="tiny muted">Le PDF contient la vue d\'ensemble, puis le détail. Tu choisis à qui l\'envoyer ; rien ne part sans toi.</p>';
}
function bilCurrent() {
  var b = S.bil; if (!b) return null;
  if (b.k === "prog") { var p = D.programmes[b.id]; return p ? bilModel(bilWeeksOf(p), p) : null; }
  return bilModel(b.weeks, null);
}
function bilPickWeeks() {
  var out = [], today = todayStr();
  bilProgs().forEach(function (p) { bilWeeksOf(p).forEach(function (m) { if (m <= today) out.push({ mon: m, p: p, w: weekOfProg(p, m) }); }); });
  return out.sort(function (a, b) { return a.mon < b.mon ? 1 : -1; }).slice(0, 20);
}
function viewBilans() {
  var h = '<div class="titled"><h1>Bilans</h1><p class="small muted">Tous les documents au même endroit : une semaine, plusieurs semaines ou un bloc entier.</p></div>';
  var cur = mondayOfDate(todayStr()), sel = S.bilSel || {};
  h += '<section class="sheet"><h2>Créer un bilan</h2><div class="pick-list">' +
    '<button type="button" class="pick" data-act="bilsem"><span><b>Cette semaine</b><span class="small muted">Du ' + esc(fmtShort(cur)) + " au " + esc(fmtShort(addDays(cur, 6))) + '</span></span><span class="chev" aria-hidden="true">›</span></button>' +
    '<button type="button" class="pick" data-act="bilpick"><span><b>Plusieurs semaines</b><span class="small muted">Tu coches celles que tu veux</span></span><span class="chev" aria-hidden="true">›</span></button></div>';
  if (S.bilPick) {
    var L = bilPickWeeks(), n = L.filter(function (x) { return sel[x.mon]; }).length;
    h += '<div class="row"><button type="button" class="btn small" data-act="bilsel" data-v="4">Les 4 dernières</button>' + (P ? '<button type="button" class="btn small" data-act="bilsel" data-v="bloc">Tout le bloc</button>' : "") + '<button type="button" class="btn small quiet" data-act="bilsel" data-v="0">Aucune</button></div><div class="bil-chk">';
    L.forEach(function (x) {
      var w = bilWeek(x.mon);
      h += '<button type="button" class="bil-c" data-act="bilchk" data-d="' + x.mon + '" role="checkbox" aria-checked="' + !!sel[x.mon] + '"><span class="box" aria-hidden="true">' + (sel[x.mon] ? "✓" : "") + "</span><span><b>Semaine " + x.w + '</b><span class="small muted">' + esc(fmtShort(x.mon) + " au " + fmtShort(addDays(x.mon, 6)) + (x.mon === cur ? ", en cours" : "") + (x.p !== P ? " · " + (x.p.titre || "autre bloc") : "")) + '</span></span><span class="small muted">' + esc(bilRatio(w)) + "</span></button>";
    });
    h += '</div><div class="row"><button type="button" class="btn primary" data-act="bilvoir"' + (n ? "" : " disabled") + ">Voir le bilan" + (n ? " (" + n + " semaine" + (n > 1 ? "s" : "") + ")" : "") + '</button><button type="button" class="btn" data-act="bilpick">Annuler</button></div>';
  }
  h += "</section>";
  if (S.bil && S.bil.k === "sem") { var m = bilCurrent(); h += '<section class="sheet" id="bil-doc"><div class="sheet-head"><h2>' + esc(m ? m.titre : "Bilan") + '</h2><button type="button" class="linkbtn" data-act="bilclose">Fermer</button></div>' + (m ? '<p class="small muted">' + esc(m.dates) + "</p>" : "") + bilDocHtml(m) + "</section>"; }
  var progs = bilProgs();
  if (progs.length) h += '<div class="section"><h3>Bilans de bloc</h3><p class="small muted">Touche un bloc pour l\'ouvrir ou le refermer.</p></div>';
  progs.forEach(function (p) {
    var o = S.bil && S.bil.k === "prog" && S.bil.id === p.id, today = todayStr(), end = lastDayProg(p), fini = end < today, w = Math.min(p.semaines, Math.max(1, weekOfProg(p, today)));
    h += '<section class="sheet"><button type="button" class="bil-h" data-act="bilprog" data-id="' + esc(p.id) + '" aria-expanded="' + o + '"><span><span class="h2">' + esc(p.titre || "Programme") + '</span><span class="small muted">' + (fini ? "Terminé" : p.debut > today ? "À venir" : "En cours, semaine " + w + " sur " + p.semaines + ", bilan provisoire") + " · " + esc(fmtShort(p.debut) + " au " + fmtShort(end)) + '</span></span><span class="chev2' + (o ? " o" : "") + '" aria-hidden="true"></span></button>';
    if (o) h += bilDocHtml(bilCurrent());
    h += "</section>";
  });
  return h;
}
/* ---------- PDF : écrit à la main (A4, Helvetica), sans bibliothèque, pour marcher hors ligne ---------- */
var HELV = [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584];
var WIN = { "€": 128, "…": 133, "Œ": 140, "‘": 145, "’": 146, "“": 147, "”": 148, "–": 150, "—": 151, "œ": 156 };
function pdfClean(t) { return String(t === undefined || t === null ? "" : t).replace(/[   ]/g, " ").replace(/→/g, "à").replace(/≈/g, "env. ").replace(/ᵉʳ/g, "er").replace(/✓/g, "").replace(/[−]/g, "-"); }
function pdfCode(ch) { var c = ch.charCodeAt(0); if (c < 128 || (c >= 160 && c <= 255)) return c; return WIN[ch] || 63; }
function pdfW(t, size, bold) {
  var w = 0; for (var i = 0; i < t.length; i++) { var c = pdfCode(t[i]); if (c > 126) { var b = t[i].normalize("NFD").charCodeAt(0); c = b >= 32 && b <= 126 ? b : 110; } w += HELV[c - 32] || 556; }
  return w / 1000 * size * (bold ? 1.07 : 1);
}
function pdfHex(t) { var h = ""; for (var i = 0; i < t.length; i++) h += ("0" + pdfCode(t[i]).toString(16)).slice(-2); return "<" + h + ">"; }
function pdfMake() {
  var PW = 595, PH = 842, M = 44, CW = PW - 2 * M, pages = [], cur = null, y = 0;
  var COL = { ink: "0.11 0.125 0.145", steel: "0.38 0.42 0.46", blue: "0.118 0.357 0.839", ok: "0.17 0.48 0.29", ko: "0.66 0.38 0", rule: "0.86 0.87 0.85", soft: "0.9 0.93 0.985" };
  function page() { cur = []; pages.push(cur); y = PH - M; }
  function need(h) { if (!cur || y - h < M + 14) page(); }
  function txt(t, x, yy, size, bold, col) { cur.push((COL[col] || COL.ink) + " rg BT /F" + (bold ? 2 : 1) + " " + size + " Tf " + x.toFixed(1) + " " + yy.toFixed(1) + " Td " + pdfHex(t) + " Tj ET"); }
  function line(x1, yy, x2, col, w) { cur.push((COL[col] || COL.rule) + " RG " + (w || 0.6) + " w " + x1.toFixed(1) + " " + yy.toFixed(1) + " m " + x2.toFixed(1) + " " + yy.toFixed(1) + " l S"); }
  function wrap(t, size, bold, maxw) {
    var out = [], l = "";
    pdfClean(t).split(/\s+/).forEach(function (w) { if (!w) return; var c = l ? l + " " + w : w; if (pdfW(c, size, bold) <= maxw || !l) l = c; else { out.push(l); l = w; } });
    if (l) out.push(l); return out.length ? out : [""];
  }
  var A = {
    title: function (t, right) { need(40); txt(pdfClean(t), M, y - 16, 17, true); if (right) { var r = pdfClean(right); txt(r, PW - M - pdfW(r, 10), y - 16, 10, false, "steel"); } y -= 24; line(M, y, PW - M, "ink", 1.4); y -= 16; },
    h3: function (t) { need(34); y -= 6; txt(pdfClean(t), M, y - 9, 11, true, "blue"); y -= 18; },
    para: function (t, o) { o = o || {}; var s = o.size || 10, L = wrap(t, s, o.bold, CW - (o.pad || 0) * 2); L.forEach(function (l) { need(s + 4); txt(l, M + (o.pad || 0), y - s, s, o.bold, o.col); y -= s + 4; }); y -= o.after === undefined ? 4 : o.after; },
    box: function (label, t) {
      var L = wrap(label + " " + t, 10, false, CW - 20), hgt = L.length * 14 + 14; need(hgt + 6);
      cur.push(COL.soft + " rg " + M + " " + (y - hgt).toFixed(1) + " " + CW + " " + hgt + " re f");
      L.forEach(function (l, i) { var yy = y - 18 - i * 14; if (i === 0 && l.indexOf(label) === 0) { txt(label, M + 10, yy, 10, true); txt(l.slice(label.length), M + 10 + pdfW(label, 10, true), yy, 10); } else txt(l, M + 10, yy, 10); });
      y -= hgt + 12;
    },
    stats: function (items) { need(46); var w = CW / items.length; items.forEach(function (it, i) { txt(pdfClean(it[0]), M + i * w, y - 16, 16, true); txt(pdfClean(it[1]), M + i * w, y - 29, 8.5, false, "steel"); }); y -= 44; },
    table: function (cols, rows) {
      var xs = [], x = M; cols.forEach(function (c) { xs.push(x); x += c.w * CW; });
      need(30); cols.forEach(function (c, i) { txt(pdfClean(c.t), xs[i] + 2, y - 8, 8, false, "steel"); }); y -= 13; line(M, y, PW - M, "rule", 0.8);
      rows.forEach(function (r) {
        var cells = r.map(function (c, i) { var o = typeof c === "object" && c !== null ? c : { t: c }; return { L: wrap(o.t === undefined || o.t === null ? "" : String(o.t), 9, o.b, cols[i].w * CW - 6), o: o }; });
        var hgt = Math.max.apply(null, cells.map(function (c) { return c.L.length; })) * 11.5 + 7; need(hgt);
        cells.forEach(function (c, i) { c.L.forEach(function (l, k) { txt(l, xs[i] + 2, y - 11.5 - k * 11.5, 9, c.o.b, c.o.col); }); });
        y -= hgt; line(M, y, PW - M, "rule", 0.5);
      });
      y -= 8;
    },
    space: function (n) { y -= n; }, page: page,
    bytes: function (footer) {
      var objs = [], n = pages.length, kids = [];
      objs[1] = "<< /Type /Catalog /Pages 2 0 R >>";
      objs[3] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>";
      objs[4] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>";
      pages.forEach(function (pg, i) {
        var f = pdfClean(footer + ", page " + (i + 1) + " sur " + n);
        var st = pg.concat([COL.steel + " rg BT /F1 8 Tf " + M + " 26 Td " + pdfHex(f) + " Tj ET"]).join("\n");
        objs[5 + 2 * i] = "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 " + PW + " " + PH + "] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents " + (6 + 2 * i) + " 0 R >>";
        objs[6 + 2 * i] = "<< /Length " + st.length + " >>\nstream\n" + st + "\nendstream"; kids.push((5 + 2 * i) + " 0 R");
      });
      objs[2] = "<< /Type /Pages /Kids [" + kids.join(" ") + "] /Count " + n + " >>";
      var out = "%PDF-1.4\n", offs = [];
      for (var k = 1; k < objs.length; k++) { offs[k] = out.length; out += k + " 0 obj\n" + objs[k] + "\nendobj\n"; }
      var xr = out.length; out += "xref\n0 " + objs.length + "\n0000000000 65535 f \n";
      for (k = 1; k < objs.length; k++) out += ("0000000000" + offs[k]).slice(-10) + " 00000 n \n";
      out += "trailer\n<< /Size " + objs.length + " /Root 1 0 R >>\nstartxref\n" + xr + "\n%%EOF\n";
      var u = new Uint8Array(out.length); for (k = 0; k < out.length; k++) u[k] = out.charCodeAt(k) & 255; return u;
    }
  };
  page(); return A;
}
function bilPdfBytes(m) {
  var A = pdfMake(), one = m.W.length === 1, ko = function (l) { return l.ko ? "ko" : undefined; };
  A.title(m.titre, m.dates);
  A.box("En bref :", m.bref);
  A.stats([[m.hasPlan && m.planned ? m.done + " / " + m.planned : String(m.done), "séances faites"], [m.poids ? fmt(m.poids) + " kg" : "–", one || m.dPoids === null ? "poids moyen" : "poids (" + (m.dPoids >= 0 ? "+" : "") + fmt(m.dPoids) + " kg)"], [fmtHours(m.sommeil), "sommeil moyen"], [m.forme !== null ? fmt(m.forme) : "–", "forme sur 5 avant les séances"]]);
  if (!one) {
    A.h3("Semaine par semaine");
    A.table([{ t: "Semaine", w: 0.34 }, { t: "Séances", w: 0.14 }, { t: "Forme", w: 0.12 }, { t: "Sommeil", w: 0.14 }, { t: "Poids (kg)", w: 0.13 }, { t: "Charge", w: 0.13 }],
      m.W.map(function (w) { return [bilWeekLabel(w) + ", " + fmtShort(w.mon), bilRatio(w), w.forme !== null ? fmt(w.forme) : "–", fmtHours(w.sommeil), w.poids ? fmt(w.poids) : "–", w.charge ? fmt(w.charge, 0) : "–"]; }));
  }
  if (m.ex.length) {
    A.h3(one ? "Exercices clés : meilleure série" : "Exercices clés : meilleure série de la première et de la dernière semaine");
    if (one) A.table([{ t: "Exercice", w: 0.6 }, { t: "Meilleure série", w: 0.4 }], m.ex.map(function (x) { return [x.nom, bilSet(x.k, x.z)]; }));
    else A.table([{ t: "Exercice", w: 0.4 }, { t: "Début", w: 0.2 }, { t: "Fin", w: 0.2 }, { t: "Évolution", w: 0.2 }], m.ex.map(function (x) { return [x.nom, bilSet(x.k, x.a), x.n > 1 ? bilSet(x.k, x.z) : "–", x.evo === null ? "–" : { t: bilEvo(x.evo), b: true, col: x.evo >= 1 ? "ok" : "ko" }]; }));
  }
  A.h3("À retenir");
  m.retenir.forEach(function (r) { A.para((r.b ? r.b + " : " : "") + r.t, { col: r.ok ? "ink" : "ko", after: 1 }); });
  if (m.skipped.length) { A.h3("Séances sautées ou remplacées"); m.skipped.forEach(function (s) { A.para(fmtDayName(s.date) + " " + fmtShort(s.date) + " : " + bilName(s) + " " + smodText(s) + ".", { after: 1 }); }); }
  if (m.notes.length) { A.h3("Remarques de l'athlète"); m.notes.forEach(function (n) { A.para(fmtShort(n.date) + " : « " + n.t + " »", { after: 1 }); }); }
  m.W.forEach(function (w, i) {
    if (!one || i) A.page(); else A.space(10);
    if (!one) A.title(bilWeekLabel(w), fmtShort(w.mon) + " au " + fmtShort(w.sun)); else A.h3("Détail de la semaine");
    if (!w.lines.length) A.para("Aucune séance notée cette semaine.", { col: "steel" });
    else A.table([{ t: "Jour", w: 0.12 }, { t: "Séance", w: 0.24 }, { t: "Fait", w: 0.46 }, { t: "", w: 0.18 }], w.lines.map(function (l) { return [fmtDayName(l.date) + " " + parse(l.date).getDate(), { t: l.nom, b: true }, l.txt.replace(l.nom + " : ", "") + (l.forme !== null ? " (forme " + fmt(l.forme) + ")" : ""), { t: l.droite, col: ko(l), b: l.ko }]; }));
    var bits = [w.poids ? "Poids moyen " + fmt(w.poids) + " kg" : "", w.sommeil !== null ? "sommeil " + fmtHours(w.sommeil) : "", w.charge ? "charge " + fmt(w.charge, 0) + " (durée × difficulté)" : ""].filter(Boolean);
    if (bits.length) A.para(bits.join(", ") + ".", { col: "steel", size: 9 });
    w.notes.forEach(function (n) { A.para("Remarque du " + fmtShort(n.date) + " : « " + n.t + " »", { size: 9, after: 1 }); });
  });
  return A.bytes("Carnet de musculation, " + m.titre);
}
function bilPdf() {
  var m = bilCurrent(); if (!m) return;
  var bytes = bilPdfBytes(m), name = "bilan-" + m.from + "-" + m.to + ".pdf", blob = new Blob([bytes], { type: "application/pdf" });
  var file = null; try { file = new File([blob], name, { type: "application/pdf" }); } catch (err) {}
  if (file && navigator.canShare && navigator.canShare({ files: [file] })) { navigator.share({ files: [file], title: m.titre }).then(function () { toast("Bilan prêt."); }, function () {}); return; }
  var url = URL.createObjectURL(blob), a = document.createElement("a");
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
  toast("Bilan téléchargé : " + name);
}
function bilAct(b) {
  var a = b.dataset.act, cur = mondayOfDate(todayStr());
  if (a === "bilsem") { S.bil = { k: "sem", weeks: [cur] }; S.bilPick = false; S.bilW = null; }
  else if (a === "bilpick") { S.bilPick = !S.bilPick; if (S.bilPick && !S.bilSel) { S.bilSel = {}; S.bilSel[cur] = true; } }
  else if (a === "bilchk") { S.bilSel = S.bilSel || {}; if (S.bilSel[b.dataset.d]) delete S.bilSel[b.dataset.d]; else S.bilSel[b.dataset.d] = true; }
  else if (a === "bilsel") { S.bilSel = {}; var L = bilPickWeeks(); if (b.dataset.v === "4") L.slice(0, 4).forEach(function (x) { S.bilSel[x.mon] = true; }); else if (b.dataset.v === "bloc") L.forEach(function (x) { if (x.p === P) S.bilSel[x.mon] = true; }); }
  else if (a === "bilvoir") { var w = keysOf(S.bilSel || {}).sort(); if (!w.length) return; S.bil = { k: "sem", weeks: w }; S.bilPick = false; S.bilW = null; }
  else if (a === "bilprog") { S.bil = S.bil && S.bil.k === "prog" && S.bil.id === b.dataset.id ? null : { k: "prog", id: b.dataset.id }; S.bilW = null; }
  else if (a === "bilvue") S.bilVue = b.dataset.v;
  else if (a === "bilw") S.bilW = S.bilW === b.dataset.d ? null : b.dataset.d;
  else if (a === "bilclose") S.bil = null;
  else if (a === "bilpdf") { bilPdf(); return; }
  render();
}

/* ================= Événements ================= */
document.getElementById("tabs").addEventListener("click", function (ev) {
  var b = ev.target.closest(".tab"); if (!b) return;
  S.view = b.dataset.view; if (S.view === "semaine") S.mon = S.stripMon || mondayOfDate(S.date);
  render(); window.scrollTo(0, 0);
});
document.getElementById("masthead").addEventListener("click", function (ev) {
  if (ev.target.closest("[data-act='menu']")) { openMenu(); return; }
  var b = ev.target.closest("[data-act='gotoweek']"); if (!b) return;
  S.mon = mondayOf(Number(b.dataset.w)); S.stripMon = S.mon; S.view = "semaine"; render(); window.scrollTo(0, 0);
});
function edInput(el) {
  if (!S.ed) return;
  var d = S.ed.d, path = el.dataset.path, v = el.value.trim();
  var num = /(^semaines$|\.s$|\.duree$|\.fr\.(effort|recup|reps|series|entre|echauf|calme|vise)$|^run\.(longest|weeks)$)/.test(path);
  setPath(d, path, num ? (v === "" ? null : toNum(v) !== null ? toNum(v) : v) : v);
  var m = path.match(/^seances\.(\d+)\.ex\.(\d+)\.(s|r|rir|rest)$/);
  if (m) { var x = d.seances[Number(m[1])].ex[Number(m[2])]; if (x) x.perso = true; }
  var mp = path.match(/^seances\.(\d+)\.plan\.(\d+)\./);
  if (mp) { var pe = d.seances[Number(mp[1])].plan[Number(mp[2])]; if (pe) pe.perso = true; }
  persist();
}
function edLive() {
  if (!S.ed || !S.ed.sess) return;
  var d = S.ed.d, s = sessByU(d, S.ed.sess); if (!s) return;
  var a = app.querySelector('[data-edlive="sess"]'); if (a && s.kind === "muscu") a.innerHTML = sessNote(d, s);
  var c = app.querySelector('[data-edlive="cardio"]'); if (c && s.kind === "cardio") c.innerHTML = "<b>" + esc(cardioLine(s)) + "</b>";
}
function docFor(col, id) {
  if (col === "seances") { var i = id.lastIndexOf("_"); return seance(id.slice(0, i), id.slice(i + 1), true); }
  if (col === "semaines") {
    if (id.indexOf("L-") === 0) { if (!D.semaines[id]) D.semaines[id] = { lundi: id.slice(2) }; return D.semaines[id]; }
    var w = Number(id.split("-S").pop()); return weekDoc(w, true);
  }
  if (col === "pesees") { if (!D.pesees[id]) D.pesees[id] = { date: id }; return D.pesees[id]; }
  if (col === "profil") { if (!D.profil) D.profil = {}; return D.profil; }
  return null;
}
function onAct(ev) {
  var b = ev.target.closest("[data-act]"); if (!b || b.tagName === "SELECT" || b.tagName === "INPUT") return;
  var a = b.dataset.act, doc;
  switch (a) {
    case "goto": if (b.classList.contains("day") && Date.now() - S.swipeAt < 400) break; S.date = b.dataset.date; S.view = "jour"; S.prompt = ""; render(); if (b.classList.contains("wrow") || b.classList.contains("log-item")) window.scrollTo(0, 0); break;
    case "today": S.date = initialDate(); S.stripMon = null; S.prompt = ""; render(); break;
    case "stripweek": stripWeek(Number(b.dataset.d)); break;
    case "menu": openMenu(); break;
    case "flexans": case "autreseance": case "autreraz": case "forcer": case "hiernote": case "hiersaute": case "fxfaire": case "fxrepos": planAct(b); break;
    case "planmode": case "flexfois": case "flexjour": planRegAct(b); break;
    case "smodundo": smodAct(b); break;
    case "view": D.astuceVue = true; persist(); if (b.dataset.v === "reglages") { openMenu(b.dataset.r); break; } S.view = b.dataset.v; render(); window.scrollTo(0, 0); break;
    case "week": S.mon = addDays(S.mon, 7 * Number(b.dataset.d)); S.stripMon = S.mon; render(); break;
    case "sansprog": D.sansProgramme = true; persistNow(); S.date = todayStr(); S.mon = mondayOfDate(S.date); S.view = "jour"; render(); window.scrollTo(0, 0); break;
    case "version": doc = weekDoc(Number(b.dataset.w), true); doc.version = b.dataset.v; persist(); render(); break;
    case "seg":
      doc = docFor(b.dataset.col, b.dataset.id); var cur = getPath(doc, b.dataset.path), v = b.dataset.v;
      if (/^\d+$/.test(v)) v = Number(v);
      setPath(doc, b.dataset.path, String(cur) === String(v) ? null : v); persist(); render(); break;
    case "bilsem": case "bilpick": case "bilchk": case "bilsel": case "bilvoir": case "bilprog": case "bilvue": case "bilw": case "bilclose": case "bilpdf": bilAct(b); break;
    case "chgset": doc = docFor("seances", b.dataset.id); doc.chg = doc.chg || {}; if (b.dataset.v === "") delete doc.chg[b.dataset.ex]; else doc.chg[b.dataset.ex] = Number(b.dataset.v); if (!keysOf(doc.chg).length) delete doc.chg; persist(); render(); break;
    case "toggle": doc = docFor(b.dataset.col, b.dataset.id); setPath(doc, b.dataset.path, getPath(doc, b.dataset.path) ? null : true); persist(); render(); break;
    case "fill":
      doc = docFor("seances", b.dataset.id);
      if (b.dataset.c !== "") setPath(doc, b.dataset.base + "c", Number(b.dataset.c));
      setPath(doc, b.dataset.base + "r", Number(b.dataset.r)); setPath(doc, b.dataset.base + "rir", Number(b.dataset.rir)); persist(); render(); break;
    case "addset": doc = docFor("seances", b.dataset.id); setPath(doc, b.dataset.base, { c: "" }); render(); break;
    case "rempk": setRemp(b.dataset.id, b.dataset.ex, b.dataset.k); break;
    case "rempchange": setRemp(b.dataset.id, b.dataset.ex, null); break;
    case "rempmenu":
      doc = docFor("seances", b.dataset.id);
      var rex = progEx(doc, b.dataset.ex), pdef = (P && P.sessions[doc.type]) || {}, pe = (pdef.ex || []).filter(function (x) { return x.id === b.dataset.ex; })[0] || (doc.plan && doc.plan.ex.filter(function (x) { return x.id === b.dataset.ex; })[0]);
      rempMenu(b.dataset.id, b.dataset.ex, { id: b.dataset.ex, name: rex ? rex.name : b.dataset.ex, cat: pe ? exCat(pe) : "", mu: pe ? pe.mu : null, alt: pe ? pe.alt : [] }); break;
    case "modopen": doc = docFor("seances", b.dataset.id); setPath(doc, "mods." + b.dataset.ex, { statut: "remplace" }); persist(); render(); break;
    case "varpick": varPick(b.dataset.id, b.dataset.ex); break;
    case "varset": setVariant(b.dataset.id, b.dataset.ex, b.dataset.k); break;
    case "vargarde": varGarde(b.dataset.id, b.dataset.ex, b.dataset.d); break;
    case "modclose": doc = docFor("seances", b.dataset.id); setPath(doc, "mods." + b.dataset.ex, null); setPath(doc, "remp." + b.dataset.ex, null); persist(); render(); break;
    case "arretopen": doc = docFor("seances", b.dataset.id); doc.arret = { ouvert: true }; persist(); render(); break;
    case "arretclose": doc = docFor("seances", b.dataset.id); delete doc.arret; persist(); render(); break;
    case "librestart": libreDialog(S.date, b.dataset.t); break;
    case "chgmenu": changerSheet(b.dataset.id); break;
    case "ckopen": S.ckOpen = S.ckOpen || {}; S.ckOpen[b.dataset.id] = true; render(); break;
    case "exopen": S.exOpen = S.exOpen || {}; if (S.exOpen[b.dataset.k]) delete S.exOpen[b.dataset.k]; else S.exOpen[b.dataset.k] = true; render(); break;
    case "bilplus": S.bilPlus = S.bilPlus || {}; S.bilPlus[b.dataset.id] = true; render(); break;
    case "aide": S.aide = S.aide || {}; S.aide[b.dataset.k] = !S.aide[b.dataset.k]; render(); break;
    case "chgopen": (function () { var cid = b.dataset.id, ci = cid.lastIndexOf("_"); chgSheet(cid.slice(0, ci), cid.slice(ci + 1)); })(); break;
    case "chgundo": chgUndo(b.dataset.id); break;
    case "librecpt": (function () { var L = libreOf(S.date); if (!L) return; var v = b.dataset.v; if (v === "") delete L.compte; else { L.compte = v === "1"; delete L.compte; var au = libreCompte(L, L.remplace, S.date).auto; if (!!au !== (v === "1")) L.compte = v === "1"; } persist(); render(); })(); break;
    case "soupli": case "souex": case "soucoche": case "soufin": case "sourouvre": case "soudel": case "souremp": case "souguide": souAct(b.dataset.act, b); break;
    case "avmarque": (function (id) { var s = D.seances[id]; if (!s) return; s.semaine = weekOf(s.date) + 1; s.avSem = 1; persist(); render(); voirBloc("sess-" + id); })(b.dataset.id); break;
    case "seancedel": (function (id) {
      var s = D.seances[id]; if (!s) return; var nm = s.type === LIBRE ? "la séance libre" : shortName(s.type);
      function del() { delete D.seances[id]; persist(); render(); toast("Séance supprimée."); }
      if (hasData(s) || (s.liste || []).length) dialog("Supprimer " + nm + " ?", '<p class="small">Tout ce que tu as mis dans cette séance sera effacé. Tes autres séances ne changent pas.</p>', [{ label: "Supprimer", cls: "danger", run: del }, { label: "Annuler", cls: "primary" }]); else del();
    })(b.dataset.id); break;
    case "addj": addAct(b.dataset.v); break;
    case "cardiostart": cardioDialog(S.date, null); break;
    case "cardioedit": cardioDialog(S.date, b.dataset.id); break;
    case "fmtmode": doc = docFor("seances", b.dataset.id); setPath(doc, "fmt.mode", b.dataset.v); persist(); render(); break;
    case "addrep": doc = docFor("seances", b.dataset.id); setPath(doc, "nRep." + b.dataset.i, Number(b.dataset.n)); persist(); render(); break;
    case "addser": doc = docFor("seances", b.dataset.id); doc.nSer = Number(b.dataset.n); persist(); render(); break;
    case "pli": plier(b); break;
    case "objadd": objForm(null); break;
    case "objedit": objForm(Number(b.dataset.i)); break;
    case "progvue": D.vue.prog = b.dataset.v; persist(); render(); break;
    case "fracsel": D.vue.frac = b.dataset.k; persist(); render(); break;
    case "sporttog":
      var sv = D.vue.sports || {}, onl = sportsOn();
      if (sv[b.dataset.v] !== false && onl.length <= 1) { toast("Garde au moins une discipline."); break; }
      sv[b.dataset.v] = sv[b.dataset.v] === false; D.vue.sports = sv; persist(); render(); break;
    case "omstog": D.vue.oms = b.dataset.v === "1"; persist(); render(); break;
    case "libreedit": libreDialog(S.date, null); break;
    case "libreadd": libreMenu(b.dataset.id); break;
    case "muscles": atlasLoad().then(function (m) { m.openMuscles(b.dataset.k); }, atlasErr); break;
    case "librerm": libreRemove(b.dataset.id, b.dataset.u); break;
    case "fillvals":
      doc = docFor("seances", b.dataset.id);
      b.dataset.v.split(";").forEach(function (kv) { var p = kv.split("="); if (p[1] !== "") setPath(doc, b.dataset.base + p[0], Number(p[1])); });
      persist(); render(); break;
    case "cbmenu": courbeMenu(b.dataset.k); break;
    case "courbemode": D.vue.mode = b.dataset.v; persist(); render(); break;
    case "volvue": D.vue[b.dataset.k] = b.dataset.v; persist(); render(); break;
    case "volper": D.vue.volPer = b.dataset.v; persist(); render(); break;
    case "ask": ask(b.dataset.q); break;
    case "ed": edAct(b); break;
    case "alerta": applyAlertA(b.dataset.id, b.dataset.v); break;
    case "alertplan": doc = docFor("seances", b.dataset.id); if (b.dataset.v === "garder") doc.alerteA = "garder"; else doc.adapte = { duree: Number(b.dataset.v), raison: "A" }; persist(); render(); break;
    case "unadapt": doc = docFor("seances", b.dataset.id); delete doc.adapte; delete doc.alerteA; if (D.vue.fatigueOk) delete D.vue.fatigueOk[doc.date]; persist(); render(); break;
    case "fatigue": applyFatigue(S.date, b.dataset.v); break;
    case "alertpref": D.vue["alerte" + b.dataset.k] = b.dataset.v === "1"; persist(); render(); break;
    case "alertsens": D.vue.alerteSens = b.dataset.v; persist(); render(); break;
    case "runadj": runAdjust(b.dataset.id); break;
    case "edstartrun": var nr = newDraft(); nr.type = "course"; nr.decharge = false; nr.run = runDefaults(); var lr = lastRef(); if (lr) { nr.run.refDist = lr.dist; nr.run.refTime = lr.t; } nr.nom = "Préparation " + DISTL[nr.run.dist]; regenRun(nr); saveDraft(nr); edOpen(nr, 1); break;
    case "compedit": var Cc = compProg(); if (Cc && Cc.src) { var cd = valuesOf(D.brouillons || {}).filter(function (x) { return x.pid === Cc.id; })[0]; if (!cd) { cd = clone(Cc.src); cd.pid = Cc.id; cd.id = "d" + rndId(6, "abcdefghijkmnpqrstuvwxyz23456789"); saveDraft(cd); } edOpen(cd, 2); } break;
    case "comprm": dialog("Retirer le complément ?", '<p class="small">Ses séances à venir disparaissent d\'Aujourd\'hui. Les séances déjà notées sont conservées.</p>', [{ label: "Retirer", cls: "danger", run: function () { freezeAll(false); D.complement = null; persistNow(); render(); } }, { label: "Annuler", cls: "primary" }]); break;
    case "edstart": edStart(); break;
    case "edresume": if (D.brouillons && D.brouillons[b.dataset.id]) edOpen(D.brouillons[b.dataset.id], 1); break;
    case "edrm":
      var dr = D.brouillons && D.brouillons[b.dataset.id]; if (!dr) break;
      dialog("Supprimer « " + (dr.nom || "ce brouillon") + " » ?", '<p class="small">' + (dr.pid ? "Les modifications en cours sont abandonnées ; le programme installé ne change pas." : "Le brouillon est supprimé de ce téléphone.") + "</p>", [
        { label: "Supprimer", cls: "danger", run: function () { delete D.brouillons[dr.id]; persist(); render(); } }, { label: "Annuler", cls: "primary" }]);
      break;
    case "edcopy": if (P) { var cd = draftFrom(P); saveDraft(cd); edOpen(cd, 1); } break;
    case "edmodify":
      if (!P || !P.src) break;
      var md = valuesOf(D.brouillons || {}).filter(function (x) { return x.pid === P.id; })[0];
      if (!md) { md = clone(P.src); md.pid = P.id; md.id = "d" + rndId(6, "abcdefghijkmnpqrstuvwxyz23456789"); saveDraft(md); }
      edOpen(md, 2); break;
    case "mylink": copyText(location.origin + location.pathname + "#p=0." + bytesToB64u(new TextEncoder().encode(JSON.stringify(P)))).then(function (ok) { toast(ok ? "Lien copié. Ne le partage pas : il contient ton programme." : "Copie impossible sur ce navigateur."); }); break;
    case "objpick": S.objDone = ""; S.objPend = P && P.src && b.dataset.v !== P.src.obj ? b.dataset.v : null; render(); break;
    case "objfrom": S.objFrom = Number(b.dataset.v); render(); break;
    case "objcancel": S.objPend = null; render(); break;
    case "objgo": if (S.objPend) objApply(); break;
    case "export": exportData(); break;
    case "sauvtard": sauvCfg().tard = addDays(todayStr(), 3); persist(); render(); break;
    case "sauvfreq": sauvCfg().freq = Number(b.dataset.v); persist(); render(); break;
    case "secrest": var sc = lireSecours(); if (!sc) break; try { localStorage.setItem(KEY_ABIME, ABIME); } catch (err) {} try { localStorage.setItem(KEY, sc.raw); location.reload(); } catch (err) { toast("Restauration impossible."); } break;
    case "secexport": partageFichier(ABIME, "carnet-donnees-abimees-" + todayStr() + ".txt", "text/plain", function () {}); break;
    case "seczero": dialog("Repartir de zéro ?", '<p class="small">L\'application redevient vide. Les données abîmées restent de côté sur ce téléphone.</p>', [{ label: "Repartir de zéro", cls: "danger", run: function () { try { localStorage.setItem(KEY_ABIME, ABIME); } catch (err) {} ABIME = null; storageOK = true; D = emptyData(); persistNow(); setActive(); render(); } }, { label: "Annuler" }]); break;
    case "copylink": copyText(D.liens[P.id]).then(function (ok) { toast(ok ? "Lien copié." : "Copie impossible sur ce navigateur."); }); break;
    case "paste-install": var ta = document.getElementById("code-in"); tryInstallFromText(ta ? ta.value : ""); break;
    case "switchprog": D.actif = b.dataset.id; persistNow(); setActive(); S.date = initialDate(); S.mon = mondayOfDate(S.date); S.view = "jour"; render(); break;
    case "wipe":
      dialog("Effacer toutes les données ?", '<p class="small">Le programme, les séances, les pesées et les bilans de ce téléphone seront supprimés. Cette action est définitive.</p>', [
        { label: "Effacer", cls: "danger", run: function () { D = emptyData(); try { [KEY, KEY_SEC, KEY_ABIME].forEach(function (k) { localStorage.removeItem(k); }); } catch (err) {} setActive(); S.view = "jour"; render(); toast("Données effacées."); } },
        { label: "Annuler", cls: "primary" }]);
      break;
    case "update": if (swReg && swReg.waiting) swReg.waiting.postMessage("skipWaiting"); break;
  }
}
app.addEventListener("click", onAct);
/* Courbes : toucher ou glisser à l'horizontale. Un geste vertical fait défiler la page (touch-action: pan-y) et n'affiche rien. */
var grDernier = null;
app.addEventListener("pointerdown", function (ev) {
  var svg = ev.target.closest("svg[data-gr]"); GR = null; if (!svg || ev.button > 0 || ev.isPrimary === false) return;
  var d = JSON.parse(svg.dataset.gr), p = grPos(ev, svg), n = grChoix(d, p.x, p.y, grDernier && grDernier.svg === svg && svg.parentNode.classList.contains("on") ? grDernier : null);
  if (n !== null) GR = { svg: svg, d: d, x: p.x, y: p.y, n: n, id: ev.pointerId, glisse: false };
});
document.addEventListener("pointermove", function (ev) {
  if (!GR || ev.pointerId !== GR.id) return;
  var p = grPos(ev, GR.svg);
  if (!GR.glisse && Math.abs(p.x - GR.x) < 6) return;
  if (!GR.glisse) { GR.glisse = true; GR.n = grChoix(GR.d, GR.x, GR.y, null); }
  grMontre(GR.svg, GR.d, GR.n, p.x);
});
document.addEventListener("pointerup", function (ev) {
  if (!GR || ev.pointerId !== GR.id) return;
  if (!GR.glisse) grMontre(GR.svg, GR.d, GR.n, GR.x);
  grDernier = { svg: GR.svg, x: GR.glisse ? -99 : GR.x, y: GR.y, n: GR.n }; GR = null;
});
document.addEventListener("pointercancel", function () { GR = null; });
document.addEventListener("click", function (ev) { if (!ev.target.closest || !ev.target.closest(".gr-w")) grEfface(null); });

/* Bande des jours : glisser vers la gauche ou la droite change de semaine */
function stripWeek(d) { S.stripMon = addDays(S.stripMon || mondayOfDate(S.date), 7 * d); S.mon = S.stripMon; S.slide = d > 0 ? "next" : "prev"; render(); }
function weekNavHtml(mon, act) {
  var sunS = addDays(mon, 6), pm = parse(mon), ps = parse(sunS);
  var range = "Du " + pm.getDate() + (pm.getMonth() === ps.getMonth() ? "" : " " + fmtShort(mon).replace(/^\d+\s*/, "")) + " au " + fmtShort(sunS);
  var wt = blockWeek(mon) ? "Semaine " + weekOf(mon) + (P.deload && P.deload.indexOf(weekOf(mon)) >= 0 ? ", décharge" : "") : P && mon < P.debut ? "Avant le bloc" : P && mon > lastDay() ? "Après le bloc" : "Semaine du " + fmtShort(mon).replace(/\.$/, "");
  function arrow(d, lab, path) { return '<button type="button" class="icon-btn" data-act="' + act + '" data-d="' + d + '" aria-label="' + lab + '"><svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + path + '"/></svg></button>'; }
  return '<div class="weeknav">' + arrow(-1, "Semaine précédente", "M11 3L5 9l6 6") + '<div class="wk"><b>' + esc(wt) + '</b><span class="tiny muted">' + esc(range) + "</span></div>" + arrow(1, "Semaine suivante", "M7 3l6 6-6 6") + "</div>";
}
var swipe = null;
app.addEventListener("pointerdown", function (ev) { var el = ev.target.closest(".daystrip"); swipe = el ? { x: ev.clientX, y: ev.clientY } : null; });
app.addEventListener("pointercancel", function () { swipe = null; });
app.addEventListener("pointerup", function (ev) {
  if (!swipe) return;
  var dx = ev.clientX - swipe.x, dy = ev.clientY - swipe.y; swipe = null;
  if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.5) { S.swipeAt = Date.now(); stripWeek(dx < 0 ? 1 : -1); }
});
function onChange(ev) {
  var el = ev.target;
  if (el.dataset.col === "profil" || (el.dataset.path && /^fmt\./.test(el.dataset.path))) { if (drawerEl().contains(el)) { S.menuDirty = true; S.noMenuSync = true; } render(); return; }
  if (el.dataset.act === "import-file" && el.files && el.files[0]) { importFile(el.files[0]); el.value = ""; return; }
  if (el.dataset.act === "edsel" && S.ed) {
    var dd = S.ed.d;
    if (el.dataset.op === "debut") dd.debut = el.value;
    else if (el.dataset.op === "dayadd" && el.value) dd.jours[Number(el.dataset.d)].push(el.value);
    else if (el.dataset.op === "msem") { dd.semaines = Number(el.value); regenRun(dd); }
    saveDraft(dd); render(); return;
  }
  if (el.dataset.col === "ed" && S.ed) {
    if (/^run\./.test(el.dataset.path)) { var rr = S.ed.d.run; if (el.dataset.path === "run.libre") { rr.obj = el.value.trim() ? "libre" : rr.obj === "libre" ? RUNOBJ[rr.dist][0].k : rr.obj; rr.garder = false; } if (el.dataset.path === "run.date") rr.weeks = ""; rr.force = false; regenRun(S.ed.d); saveDraft(S.ed.d); render(); return; }
    saveDraft(S.ed.d); edLive(); return;
  }
  if (el.dataset.path && ((/\.nom$/.test(el.dataset.path) && !/^smod\./.test(el.dataset.path)) || el.dataset.path === "chrono.temps" || (el.dataset.path === "distanceTest" && el.dataset.col === "seances"))) render();
}
app.addEventListener("change", onChange);

var NUMERIC = /\.(c|r|rir|t|m)$|^kg$|^duree$|^smod\.par\.duree$|^distance$|^distanceTest$|^combats$|^footing$|^sommeil$|^tests\.|^mensu\.|^age$|^fcmax$|^fcrepos$|^deniv$|^fcMoy$|^fcMax$|^puiss$|^distTot$|^reps\.\d+\.\d+\.(d|p|v|fc)$|^fmt\.(effort|recup|reps|series|entre|echauf|calme)$/;
function onInput(ev) {
  var el = ev.target; if (!el.dataset || !el.dataset.path) return;
  if (el.dataset.col === "ed") { edInput(el); return; }
  var doc = docFor(el.dataset.col, el.dataset.id); if (!doc) return;
  var v = el.value.trim();
  if (el.dataset.col === "pesees" && el.dataset.path === "sommeil") setPath(doc, "sommeil", v === "" ? null : parseHours(v) !== null ? parseHours(v) : v);
  else setPath(doc, el.dataset.path, NUMERIC.test(el.dataset.path) ? (v === "" ? null : (toNum(v) !== null ? toNum(v) : v)) : v);
  persist();
  if (el.dataset.col === "pesees") {
    var mon0 = mondayOfDate(el.dataset.id), sw0 = sleepWeek(mon0), a0 = app.querySelector('[data-avg="kg"]'), a1 = app.querySelector('[data-avg="sommeil"]'), a2 = app.querySelector('[data-avg="sommeil-n"]');
    if (a0) a0.textContent = fmt(weekAvg(mon0), 2); if (a1) a1.textContent = fmtHours(sw0.avg); if (a2) a2.textContent = sleepLabel(sw0);
  }
  if (el.dataset.col === "seances") liveUpdate(el.dataset.id);
}
app.addEventListener("input", onInput);
["click", "change", "input"].forEach(function (t) { document.getElementById("drawer").addEventListener(t, t === "click" ? onAct : t === "change" ? onChange : onInput); });


/* ================= Mode hors ligne ================= */
var swReg = null;
if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) {
  navigator.serviceWorker.register("sw.js").then(function (reg) {
    swReg = reg;
    function watch(w) { w.addEventListener("statechange", function () { if (w.state === "installed" && navigator.serviceWorker.controller) { S.updateReady = true; render(); } }); }
    if (reg.waiting && navigator.serviceWorker.controller) { S.updateReady = true; render(); }
    reg.addEventListener("updatefound", function () { if (reg.installing) watch(reg.installing); });
  }).catch(function () {});
  /* Corps en 3D de l'atlas : téléchargé dès l'installation, dans un cache à part (rien n'est envoyé) */
  navigator.serviceWorker.ready.then(function (r) { if (r.active) r.active.postMessage("atlas"); }).catch(function () {});
  var reloading = false, hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener("controllerchange", function () {
    if (reloading || !hadController) { hadController = true; return; }
    reloading = true; persistNow(); location.reload();
  });
}

/* ================= Démarrage ================= */
copieSecours();
var migrated = migrateCardio();
if (freezeAll(true) || migrated) persistNow();
render();
var startCode = extractCode(location.hash);
if (startCode) {
  var link = location.href;
  history.replaceState(null, "", location.pathname + location.search);
  decodeProgram(startCode).then(function (p) { confirmInstall(p, link); }, function (err) { toast(err.message); });
}
})();
