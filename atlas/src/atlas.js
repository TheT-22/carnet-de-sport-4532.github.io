/* Atlas des muscles : corps en 3D, faisceaux, fiches et muscles de chaque exercice.
   Source du fichier atlas/atlas.js (module autonome, Three.js inclus). Reconstruire avec :
   npx esbuild atlas/src/atlas.js --bundle --minify --format=esm --target=es2020 --legal-comments=eof --outfile=atlas/atlas.js
   Tout reste sur le téléphone : l'atlas lit des fichiers de l'application, il n'envoie rien. */
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const BASE = new URL('./', import.meta.url).href;
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const norm = t => String(t).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const SIDE = { G: 'côté gauche', D: 'côté droit', '': '' };
const GROUPE = { pecs: 'Pectoraux', epaules: 'Épaules', dorsal: 'Grand dorsal', trapezes: 'Trapèzes', biceps: 'Biceps', triceps: 'Triceps', abdos: 'Abdominaux', quadri: 'Quadriceps', ischios: 'Ischio-jambiers', mollets: 'Mollets' };
const REG = ['Tête et face', 'Cou', 'Tronc', 'Ceinture scapulaire', 'Épaule', 'Pectoral et dorsal', 'Bras', 'Avant-bras', 'Main', 'Bassin', 'Hanche', 'Cuisse', 'Jambe', 'Pied'];
const X = '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M3 3l10 10M13 3L3 13"/></svg>';

let API = {}, DATA, FICHES, FAISC, MAP, NOMS = {};
const dataReady = Promise.all(['muscles.json', 'fiches.json', 'faisceaux.json', 'exmap.json'].map(f => fetch(BASE + f).then(r => { if (!r.ok) throw new Error(f); return r.json(); })))
  .then(([a, b, c, d]) => { DATA = a; FICHES = b; FAISC = c; MAP = d; for (const k in DATA) { const i = DATA[k]; if (i[5]) NOMS[i[5]] = i[0]; } });

/* ---------- moteur 3D partagé par l'onglet et la fenêtre « muscles de l'exercice » ---------- */
const COL = new THREE.Color('#a8463c'), DIM = new THREE.Color('#c9aaa4'), TEND = new THREE.Color('#d8cdbd'), HL = new THREE.Color('#d9573f');
const VERT = new THREE.Color('#1f9d55'), BLEU = new THREE.Color('#1e5bd6'), PALE = new THREE.Color('#a9bdeb');
const VIEWS = { face: [0, 0.9, 3.5], dos: [0, 0.9, -3.5], gauche: [3.5, 0.9, 0] };
const st = { meshes: [], bones: null, boneList: [], selected: null, region: null, hidden: new Set(), ex: null, pick: null, sq: true, ref: 0 };
let renderer, canvas, scene, camera, controls, host = null, dirty = true, mode = 'atlas', loading = null, ro;
const cams = {};

function engine() {
  if (renderer) return;
  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true }); canvas = renderer.domElement;
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  scene = new THREE.Scene(); camera = new THREE.PerspectiveCamera(30, 1, 0.01, 20);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8a7f75, 1.1));
  const key = new THREE.DirectionalLight(0xffffff, 1.6); key.position.set(1.5, 2.5, 3); scene.add(key);
  const rim = new THREE.DirectionalLight(0xffffff, 0.7); rim.position.set(-2, 1, -3); scene.add(rim);
  controls = new OrbitControls(camera, canvas); controls.enableDamping = true; controls.minDistance = 0.3; controls.maxDistance = 6;
  controls.addEventListener('change', () => { dirty = true; });
  ro = new ResizeObserver(size);
  (function loop() { requestAnimationFrame(loop); if (!host || !host.isConnected) return; controls.update(); if (dirty) { renderer.render(scene, camera); dirty = false; } })();
  let down = null; const ray = new THREE.Raycaster(), ptr = new THREE.Vector2();
  canvas.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; });
  canvas.addEventListener('pointerup', e => {
    if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) return;
    const r = canvas.getBoundingClientRect(); ptr.set((e.clientX - r.left) / r.width * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); ray.setFromCamera(ptr, camera);
    const pool = st.meshes.filter(m => m.visible && (mode === 'ex' || !(st.region && m.userData.info[2] !== st.region)));
    const hit = ray.intersectObjects(st.bones && st.bones.visible ? pool.concat(st.boneList) : pool, false)[0];
    const o = hit && hit.object.userData.info ? hit.object : null;
    if (mode === 'ex') { const z = o && o.userData.info[5], ex = MAP.ex[st.ex]; if (z && (ex.P.includes(z) || ex.S.includes(z))) pickMx(z); else if (o) API.toast(o.userData.info[0] + ' : peu ou pas sollicité par cet exercice.'); }
    else select(o);
  });
}
function size() { if (!host) return; const w = host.clientWidth, h = host.clientHeight; if (!w || !h) return; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); dirty = true; }
function viewTo(v, scope) { const p = VIEWS[v]; camera.position.set(p[0], p[1], p[2]); controls.target.set(0, 0.8, 0); controls.update(); dirty = true; scope.querySelectorAll('[data-av]').forEach(b => b.setAttribute('aria-pressed', b.dataset.av === v)); }
function frameBox(bx, dir) { const c = bx.getCenter(new THREE.Vector3()); controls.target.copy(c); camera.position.copy(c).add(dir.clone().normalize().setLength(Math.max(1.0, bx.getSize(new THREE.Vector3()).length() * 2.4))); controls.update(); dirty = true; }
function bodyRef() { if (!st.ref) { const all = new THREE.Box3(); st.meshes.forEach(x => all.expandByObject(x)); st.ref = all.getCenter(new THREE.Vector3()).z || 1e-6; } return st.ref; }
function frame(m, scope) {
  let r = m; while (r.parent) r = r.parent; r.updateMatrixWorld(true);
  const bx = new THREE.Box3().setFromObject(m), c = bx.getCenter(new THREE.Vector3()), dz = c.z - bodyRef();
  const side = Math.abs(c.x) > 0.15 && Math.abs(dz) < 0.04;
  frameBox(bx, side ? new THREE.Vector3(Math.sign(c.x), 0.15, dz * 4) : new THREE.Vector3(c.x * 2, 0.15, dz < 0 ? -1 : 1));
  const v = side ? (c.x > 0 ? 'gauche' : '') : dz < 0 ? 'dos' : 'face';
  scope.querySelectorAll('[data-av]').forEach(b => b.setAttribute('aria-pressed', b.dataset.av === v));
}
async function fetchBuf(url, prog) {
  const r = await fetch(url); if (!r.ok) throw new Error(url); const rd = r.body.getReader(), parts = []; let n = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); n += value.length; prog(value.length); }
  const out = new Uint8Array(n); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out.buffer;
}
function load() {
  if (loading) return loading;
  let got = 0; const prog = n => { got += n; document.querySelectorAll('.atl-load .prog').forEach(el => { el.textContent = (got / 1e6).toFixed(1).replace('.', ',') + ' Mo sur 8'; }); };
  loading = (async () => {
    await dataReady;
    const L = new GLTFLoader();
    const [mu, sq] = await Promise.all(['muscles.glb', 'squelette.glb'].map(f => fetchBuf(BASE + f, prog).then(b => L.parseAsync(b, ''))));
    const body = new THREE.Group(); body.rotation.x = -Math.PI / 2; body.scale.setScalar(0.001); scene.add(body);
    const boneMat = new THREE.MeshStandardMaterial({ color: '#e6dfcf', roughness: 0.7 });
    sq.scene.traverse(o => { if (o.isMesh) { o.geometry.computeVertexNormals(); o.material = boneMat; st.boneList.push(o); } });
    st.bones = sq.scene; body.add(st.bones);
    mu.scene.traverse(o => {
      if (!o.isMesh) return; const info = DATA[o.name.replace(/_/g, ' ')] || DATA[(o.parent && o.parent.name || '').replace(/_/g, ' ')]; if (!info) return;
      o.geometry.computeVertexNormals();
      const tendon = /Tendon|Bandelette/.test(info[0]);
      const col = (tendon ? TEND : COL).clone().offsetHSL((Math.random() - 0.5) * 0.02, 0, (Math.random() - 0.5) * 0.07);
      o.material = new THREE.MeshStandardMaterial({ color: col, roughness: tendon ? 0.45 : 0.62 }); o.userData = { info, col }; st.meshes.push(o);
    });
    body.add(mu.scene);
    document.querySelectorAll('.atl-load').forEach(el => { el.hidden = true; });
  })();
  loading.catch(() => { loading = null; document.querySelectorAll('.atl-load').forEach(el => { el.innerHTML = '<div><b>Le corps n’a pas pu être chargé.</b><span>Vérifie ta connexion, puis rouvre l’atlas.</span></div>'; }); });
  return loading;
}
function look(m, ghost) { const mt = m.material; if (mt.transparent !== ghost) { mt.transparent = ghost; mt.depthWrite = !ghost; mt.needsUpdate = true; } mt.opacity = ghost ? 0.12 : 1; }
function paint() {
  if (mode === 'ex') {
    const ex = MAP.ex[st.ex], P = new Set(ex ? ex.P : []), S = new Set(ex ? ex.S : []);
    for (const m of st.meshes) { const z = m.userData.info[5]; look(m, false); m.visible = true; m.material.color.copy(z && z === st.pick ? VERT : P.has(z) ? BLEU : S.has(z) ? PALE : DIM); }
  } else {
    const sel = st.selected, fk = sel && sel.userData.info[4], mk = sel && sel.userData.info[6];
    for (const m of st.meshes) {
      const ghost = !!st.region && m.userData.info[2] !== st.region; look(m, ghost); m.visible = !st.hidden.has(m);
      m.material.color.copy(m.userData.col); if (st.region && !ghost) m.material.color.copy(HL);
      if (!sel) continue;
      if (m === sel) m.material.color.copy(VERT); else if (m.userData.info[6] === mk) m.material.color.copy(BLEU);
      else if (m.userData.info[4] === fk && m.userData.info[1] === sel.userData.info[1]) m.material.color.copy(PALE);
    }
    const rs = root && root.querySelector('[data-aa="reset"]'); if (rs) rs.textContent = st.hidden.size ? 'Tout réafficher (' + st.hidden.size + ')' : 'Tout réafficher';
  }
  if (st.bones) st.bones.visible = mode === 'ex' || st.sq;
  dirty = true;
}
async function attach(stage, m) {
  engine(); mode = m;
  if (host !== stage) { if (host) cams[host.dataset.stage] = [camera.position.clone(), controls.target.clone()]; host = stage; stage.appendChild(canvas); ro.disconnect(); ro.observe(stage); size(); const c = cams[stage.dataset.stage]; if (c) { camera.position.copy(c[0]); controls.target.copy(c[1]); controls.update(); } else viewTo('face', stage.parentElement); }
  await load(); stage.querySelectorAll('.atl-load').forEach(el => { el.hidden = true; }); paint();
}

/* ---------- onglet Atlas ---------- */
let root = null;
function build() {
  root = document.createElement('div'); root.className = 'atl';
  root.innerHTML = '<h1>Atlas</h1><p class="small muted">Touche un faisceau pour lire sa fiche. Fais glisser pour tourner, pince pour zoomer.</p>' +
    '<div class="atl-stage" data-stage="tab"><div class="atl-load"><div><b>Chargement du corps…</b><span class="prog">0 Mo sur 8</span></div></div></div>' +
    '<div class="atl-bar"><div class="seg tight" role="group" aria-label="Vue"><button type="button" data-av="face" aria-pressed="true">Face</button><button type="button" data-av="dos" aria-pressed="false">Dos</button><button type="button" data-av="gauche" aria-pressed="false">Profil</button></div>' +
    '<button type="button" class="btn small quiet" data-aa="sq" aria-pressed="true">Squelette</button><button type="button" class="btn small quiet" data-aa="reset">Tout réafficher</button></div>' +
    '<section class="sheet atl-find"><label class="atl-srch"><span aria-hidden="true">⌕</span><input type="search" placeholder="Chercher un muscle ou un faisceau" autocomplete="off" aria-label="Chercher un muscle ou un faisceau" data-aq></label><div class="atl-res"></div>' +
    '<div class="seg chips" role="group" aria-label="Régions">' + REG.map(r => '<button type="button" aria-pressed="false" data-ar="' + esc(r) + '">' + esc(r) + '</button>').join('') + '</div></section>' +
    '<section class="sheet atl-fiche" aria-live="polite"></section>' +
    '<p class="tiny muted">Modèles 3D : BodyParts3D © DBCLS (licence CC BY-SA 2.1 JP) et Z-Anatomy (CC BY-SA 4.0), via le projet BodyExplorer ; maillages allégés et découpés en faisceaux, sous la même licence. Fiches : études citées dans chaque fiche.</p>';
  root.addEventListener('click', e => {
    const v = e.target.closest('[data-av]'); if (v) { viewTo(v.dataset.av, root); return; }
    const a = e.target.closest('[data-aa]');
    if (a && a.dataset.aa === 'sq') { st.sq = !st.sq; a.setAttribute('aria-pressed', st.sq); paint(); return; }
    if (a && a.dataset.aa === 'reset') { st.hidden.clear(); st.region = null; root.querySelectorAll('[data-ar]').forEach(x => x.setAttribute('aria-pressed', 'false')); paint(); return; }
    if (a && a.dataset.aa === 'hide') { st.hidden.add(st.selected); st.selected = null; paint(); fiche(); return; }
    if (a && a.dataset.aa === 'hidem') { const mk = st.selected.userData.info[6]; st.meshes.forEach(m => { if (m.userData.info[6] === mk) st.hidden.add(m); }); st.selected = null; paint(); fiche(); return; }
    if (a && a.dataset.aa === 'desel') { select(null); return; }
    const r = e.target.closest('[data-ar]');
    if (r) { st.region = st.region === r.dataset.ar ? null : r.dataset.ar; root.querySelectorAll('[data-ar]').forEach(x => x.setAttribute('aria-pressed', x.dataset.ar === st.region)); if (st.selected && st.region && st.selected.userData.info[2] !== st.region) st.selected = null; paint(); fiche(); return; }
    const i = e.target.closest('[data-ai]');
    if (i) { const m = st.meshes[+i.dataset.ai]; st.hidden.delete(m); root.querySelector('[data-aq]').value = ''; root.querySelector('.atl-res').innerHTML = ''; select(m); frame(m, root); return; }
    const k = e.target.closest('[data-akc]'); if (k) actions(k.dataset.akc);
  });
  root.querySelector('[data-aq]').addEventListener('input', e => {
    const w = norm(e.target.value).split(/\s+/).filter(Boolean), out = root.querySelector('.atl-res'); if (!w.length) { out.innerHTML = ''; return; }
    const seen = new Set(), list = [];
    for (const m of st.meshes) { const i = m.userData.info, k = i[0] + i[2]; if (seen.has(k) || !w.every(x => norm(i[0] + ' ' + i[4] + ' ' + i[7]).includes(x))) continue; seen.add(k); list.push(m); }
    out.innerHTML = list.slice(0, 8).map(m => '<button type="button" data-ai="' + st.meshes.indexOf(m) + '">' + esc(m.userData.info[0]) + '<span>' + esc(m.userData.info[2]) + '</span></button>').join('') || '<p class="small muted">' + (st.meshes.length ? 'Aucun faisceau trouvé.' : 'Le corps est en cours de chargement.') + '</p>';
  });
}
const items = v => v.split(/\s*•\s*/).filter(Boolean).map(x => '<p>' + esc(x) + '</p>').join('');
const dl = l => '<dl>' + l.map(([t, v]) => '<div><dt>' + esc(t) + '</dt><dd>' + v + '</dd></div>').join('') + '</dl>';
function etudes(ids) {
  const list = (ids || []).map(k => FAISC._e[k]).filter(Boolean); if (!list.length) return '';
  return '<div class="atl-etu"><p class="tiny muted"><b>Le détail des études (' + list.length + ')</b></p>' + list.map(s => '<details class="atl-st"><summary>' + esc(s.t) + '</summary><div class="atl-sb"><h4>Participants et protocole</h4><p>' + esc(s.d) + '</p><h4>Résultats</h4><ul>' + s.r.map(x => '<li>' + esc(x) + '</li>').join('') + '</ul><h4>À retenir</h4><p>' + esc(s.l) + '</p>' + (s.u ? '<p><a href="' + esc(s.u) + '" target="_blank" rel="noopener noreferrer">Lire la source</a></p>' : '') + '</div></details>').join('') + '</div>';
}
function fiche() {
  if (!root) return; const el = root.querySelector('.atl-fiche'), sel = st.selected;
  if (!sel) { el.innerHTML = '<p class="small muted">Aucun faisceau choisi. Touche le corps, cherche un muscle par son nom, ou choisis une région.</p>'; return; }
  const [fr, side, reg, app, fk, fz, mk, mname] = sel.userData.info, f = FICHES[fk], z = FAISC[fz];
  const parts = st.meshes.filter(m => m.userData.info[6] === mk).length, sibs = st.meshes.some(m => m.userData.info[4] === fk && m.userData.info[6] !== mk && m.userData.info[1] === side);
  let h = '<h2>' + esc(fr) + '</h2><p class="small muted atl-sub">' + esc([parts > 1 ? 'Faisceau du muscle ' + mname : '', SIDE[side], reg].filter(Boolean).join(' · ')) + '</p>';
  h += '<div class="atl-leg"><span><i class="g"></i>' + (parts > 1 ? 'ce faisceau' : 'ce muscle') + '</span>' + (parts > 1 ? '<span><i class="b"></i>reste du muscle</span>' : '') + (sibs ? '<span><i class="p"></i>muscles voisins de la fiche « ' + esc(fk) + ' »</span>' : '') + '</div>';
  h += '<div><span class="atl-pill">' + (app ? 'Suivi dans le carnet : ' + esc(GROUPE[app]) : 'Pas encore suivi dans le carnet') + '</span></div>';
  if (z) {
    const kc = z.c.length ? '<div class="atl-kc">' + z.c.map(k => '<button type="button" data-akc="' + esc(k) + '">' + esc(API.catName(k) || FAISC._c[k] || k) + '</button>').join('') + '</div>' : '<p>Aucun exercice du carnet ne le cible directement.</p>';
    h += '<section class="atl-blk"><h3>' + (parts > 1 ? 'Ce faisceau' : 'Ce muscle') + '</h3>' + dl([['Anatomie', '<p>' + esc(z.a) + '</p>'], ['Rôle', '<p>' + esc(z.f) + '</p>'], ['Exercices, du plus ciblé au moins ciblé', '<ol>' + z.x.map(x => '<li>' + esc(x) + '</li>').join('') + '</ol>'], ['Réglages', '<p>' + esc(z.g) + '</p>'], ['Dans le carnet', kc]]) + '<p class="small muted"><b>Niveau de preuve.</b> ' + esc(z.p) + '</p>' + etudes(z.e) + '</section>';
  }
  if (f) { const b = dl(f.l.map(([t, v]) => [t, items(v)])); h += z ? '<details class="atl-mu"><summary>Fiche du muscle entier : ' + esc(fk) + '</summary>' + b + '</details>' : '<section class="atl-blk"><h3>Fiche : ' + esc(fk) + '</h3>' + b + '</section>'; }
  h += '<div class="row"><button type="button" class="btn small quiet" data-aa="hide">Masquer ' + (parts > 1 ? 'ce faisceau' : 'ce muscle') + '</button>' + (parts > 1 ? '<button type="button" class="btn small quiet" data-aa="hidem">Masquer le muscle</button>' : '') + '<button type="button" class="btn small quiet" data-aa="desel">Fermer la fiche</button></div>';
  el.innerHTML = h;
}
function select(m) { st.selected = m; paint(); fiche(); }
function actions(k) {
  const name = API.catName(k) || k, inMap = !!(MAP.ex[k]);
  const back = overlay('<h2 id="atl-act-t">' + esc(name) + '</h2><div class="seg stack">' +
    (inMap ? '<button type="button" data-ax="mx"><b>Voir les muscles de cet exercice</b><span class="small muted">Principaux et secondaires sur le corps</span></button>' : '') +
    '<button type="button" data-ax="libre"><b>L’ajouter à la séance libre du jour</b><span class="small muted">Tu notes ensuite ses séries comme d’habitude</span></button>' +
    '<button type="button" data-ax="prog"><b>Voir ses progrès</b><span class="small muted">Courbe de force dans l’onglet Progrès</span></button></div><button type="button" class="btn quiet" data-ax="close">Annuler</button>', 'atl-act-t');
  back.addEventListener('click', e => {
    const b = e.target.closest('[data-ax]'); if (!b && e.target !== back) return;
    back.remove(); const a = b && b.dataset.ax;
    if (a === 'mx') openMuscles(k); else if (a === 'libre') API.libre(k); else if (a === 'prog') API.progres(k);
  });
}
function overlay(inner, label) {
  const back = document.createElement('div'); back.className = 'dialog-back atl-back';
  back.innerHTML = '<div class="dialog" role="dialog" aria-modal="true" aria-labelledby="' + label + '">' + inner + '</div>';
  document.body.appendChild(back); const t = back.querySelector('#' + label); if (t) { t.setAttribute('tabindex', '-1'); t.focus(); }
  return back;
}

/* ---------- fenêtre « muscles de l'exercice » ---------- */
let mx = null;
function rows(keys, cls) { return keys.map(k => '<button type="button" class="atl-mrow ' + cls + '" data-az="' + esc(k) + '" aria-pressed="false"><i></i><span>' + esc(NOMS[k] || k) + '</span><span class="muted" aria-hidden="true">›</span></button>').join(''); }
function closeMx() { if (mx) { mx.remove(); mx = null; document.documentElement.classList.remove('atl-noscroll'); if (root && root.isConnected) attach(root.querySelector('.atl-stage'), 'atlas').then(fiche); } }
export async function openMuscles(k) {
  await dataReady; k = MAP.ex[k] ? k : null;
  if (!k) { API.toast('Muscles pas encore décrits pour cet exercice.'); return; }
  const ex = MAP.ex[k]; st.ex = k; st.pick = null; closeMx();
  mx = document.createElement('div'); mx.className = 'dialog-back atl-back';
  mx.innerHTML = '<div class="dialog tall atl-mx" role="dialog" aria-modal="true" aria-labelledby="atl-mx-t"><div class="atl-mx-head"><div><p class="tiny muted">Muscles travaillés</p><h2 id="atl-mx-t">' + esc(API.catName(k) || ex.n) + '</h2></div><button type="button" class="icon-btn" data-am="close" aria-label="Fermer">' + X + '</button></div>' +
    '<div class="atl-stage small" data-stage="ex"><div class="atl-load"' + (st.meshes.length ? ' hidden' : '') + '><div><b>Chargement du corps…</b><span class="prog">0 Mo sur 8</span></div></div></div>' +
    '<div class="atl-leg"><span><i class="b"></i>principal</span><span><i class="p"></i>secondaire</span><span><i class="g"></i>faisceau sélectionné</span></div>' +
    '<div class="seg tight" role="group" aria-label="Vue"><button type="button" data-av="face" aria-pressed="true">Face</button><button type="button" data-av="dos" aria-pressed="false">Dos</button><button type="button" data-av="gauche" aria-pressed="false">Profil</button></div>' +
    '<div class="atl-mgrp"><h3>Principaux · 1 série</h3>' + rows(ex.P, 'p') + '</div>' + (ex.S.length ? '<div class="atl-mgrp"><h3>Secondaires · 0,5 série</h3>' + rows(ex.S, 's') + '</div>' : '') +
    '<div class="atl-mf"></div><p class="small muted">Pourquoi : ' + esc(ex.w) + '</p><p class="tiny muted">Ces muscles servent à l’atlas ; le volume de Progrès et Bilans se calcule comme avant.</p></div>';
  document.body.appendChild(mx); document.documentElement.classList.add('atl-noscroll');
  mx.addEventListener('click', e => {
    if (e.target === mx || e.target.closest('[data-am="close"]')) { closeMx(); return; }
    const v = e.target.closest('[data-av]'); if (v) { viewTo(v.dataset.av, mx); return; }
    const z = e.target.closest('[data-az]'); if (z) { pickMx(z.dataset.az); return; }
    if (e.target.closest('[data-am="fiche"]')) { const zz = st.pick; closeMx(); API.goAtlas(() => { const m = st.meshes.find(x => x.userData.info[5] === zz && x.userData.info[1] !== 'D') || st.meshes.find(x => x.userData.info[5] === zz); if (m) { select(m); frame(m, root); root.querySelector('.atl-stage').scrollIntoView({ block: 'start' }); } }); }
  });
  mx.addEventListener('keydown', e => { if (e.key === 'Escape') closeMx(); });
  const stage = mx.querySelector('.atl-stage'); cams.ex = null; delete cams.ex;
  await attach(stage, 'ex'); if (!mx) return;
  const ms = st.meshes.filter(m => ex.P.includes(m.userData.info[5]));
  if (ms.length) { let r = ms[0]; while (r.parent) r = r.parent; r.updateMatrixWorld(true); const bx = new THREE.Box3(); ms.forEach(m => bx.expandByObject(m)); const back = bx.getCenter(new THREE.Vector3()).z < bodyRef(); frameBox(bx, new THREE.Vector3(0, 0.12, back ? -1 : 1)); mx.querySelectorAll('[data-av]').forEach(b => b.setAttribute('aria-pressed', b.dataset.av === (back ? 'dos' : 'face'))); }
}
function pickMx(z) {
  if (!mx) return; st.pick = st.pick === z ? null : z; paint();
  mx.querySelectorAll('[data-az]').forEach(b => b.setAttribute('aria-pressed', b.dataset.az === st.pick));
  const f = FAISC[st.pick], el = mx.querySelector('.atl-mf');
  if (!st.pick) { el.innerHTML = ''; return; }
  el.innerHTML = '<div class="atl-mfiche"><h3>' + esc(NOMS[z]) + '</h3>' + (f ? '<p><b>Rôle.</b> ' + esc(f.f) + '</p><p><b>À privilégier.</b> ' + esc(f.x.slice(0, 3).join(' ; ')) + '.</p>' : '') + '<div><button type="button" class="btn small outline" data-am="fiche">Fiche complète dans l’onglet Atlas</button></div></div>';
  el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

/* ---------- points d'entrée pour le carnet ---------- */
export function init(api) { API = api; }
export async function mount(slot) {
  if (!root) build();
  slot.replaceWith(root); closeMx();
  await attach(root.querySelector('.atl-stage'), 'atlas'); fiche();
}
