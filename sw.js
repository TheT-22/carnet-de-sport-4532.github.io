/* Service worker : met l'application en cache pour l'utiliser sans réseau.
   Il ne met en cache que les fichiers de l'application, jamais les données de l'utilisateur. */
var CACHE = "carnet-muscu-1.35.0";
/* Le corps en 3D (8 Mo) a son propre cache : il ne se retélécharge pas à chaque mise à jour de l'application. */
var MODELES = "carnet-atlas-modeles-1";
var GLB = ["atlas/muscles.glb", "atlas/squelette.glb"];
var FILES = ["./", "index.html", "styles.css", "app.js", "manifest.webmanifest",
  "fonts/archivo-latin-wdth-normal.woff2", "icons/icon-192.png", "icons/icon-512.png", "icons/apple-touch-icon.png", "icons/icon-maskable-512.png",
  "atlas/atlas.js", "atlas/muscles.json", "atlas/fiches.json", "atlas/faisceaux.json", "atlas/exmap.json"]
  /* Images des étirements et de la mobilité */
  .concat(["et-adduct", "et-soleaire", "et-quadebout", "et-croise", "et-psoaslat", "et-cobratour", "et-lombcote", "et-pecbas", "et-maindos", "et-dorsmur", "et-bicepsl", "et-bicepsc", "et-assis", "et-avbras", "et-cobra", "et-coudes", "et-crochet", "et-debout", "et-dorsal", "et-ecart", "et-epaule", "et-extens", "et-flechis", "et-fessiers", "et-flanc", "et-flech", "et-genou1", "et-genoux", "et-grand", "et-hautdos", "et-ischio", "et-jambesv", "et-laterale", "et-mains", "et-mollets", "et-nuque", "et-papillon", "et-pecs", "et-pigeon", "et-quadpied", "et-quadri", "et-rotation", "et-sumo", "et-talons", "et-torsion", "et-trapeze", "et-triceps", "mo-9090-1", "mo-9090-2", "mo-adduct-1", "mo-adduct-2", "mo-aiguille-1", "mo-aiguille-2", "mo-bascule-1", "mo-bascule-2", "mo-chat-1", "mo-chat-2", "mo-cheville-1", "mo-cheville-2", "mo-coude-1", "mo-coude-2", "mo-epaules-1", "mo-epaules-2", "mo-fente-1", "mo-fente-2", "mo-livre-1", "mo-livre-2", "mo-mur-1", "mo-mur-2", "mo-nageur-1", "mo-nageur-2", "mo-nuque-1", "mo-nuque-2", "mo-squat-1", "mo-squat-2", "mo-tete-1", "mo-tete-2", "mo-vrille-1", "mo-vrille-2", "mo-ouvre-1", "mo-ouvre-2", "mo-essuie-1", "mo-essuie-2", "mo-hanche-1", "mo-hanche-2", "mo-pont-1", "mo-pont-2", "mo-vague-1", "mo-vague-2", "mo-porte-1", "mo-porte-2", "mo-cosaque-1", "mo-cosaque-2", "mo-unsol-1", "mo-unsol-2", "mo-descente-1", "mo-descente-2", "mo-papi-1", "mo-papi-2", "mo-ouvreb-1", "mo-ouvreb-2", "mo-igrec-1", "mo-igrec-2", "mo-obstacle-1", "mo-obstacle-2", "mo-cars-1", "mo-cars-2", "mo-cars-3", "mo-chiencobra-1", "mo-chiencobra-2", "mo-chiencobra-3", "mo-cercleg-1", "mo-cercleg-2", "mo-cercleg-3", "mo-chien-1", "mo-chien-2", "mo-omo-1", "mo-omo-2", "mo-cercles-1", "mo-cercles-2", ].map(function (n) { return "souplesse/" + n + ".webp"; }));

function cacherModeles() {
  return caches.open(MODELES).then(function (c) {
    return Promise.all(GLB.map(function (f) { return c.match(f).then(function (hit) { return hit || c.add(new Request(f, { cache: "reload" })); }); }));
  });
}
self.addEventListener("install", function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(FILES.map(function (f) { return new Request(f, { cache: "reload" }); })); }));
});
self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== CACHE && k !== MODELES; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
/* « atlas » : l'application demande de télécharger le corps en 3D dès l'installation, sans bloquer le reste. */
self.addEventListener("message", function (e) {
  if (e.data === "skipWaiting") self.skipWaiting();
  if (e.data === "atlas") e.waitUntil(cacherModeles().catch(function () {}));
});
self.addEventListener("fetch", function (e) {
  var req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== self.location.origin) return;
  if (req.mode === "navigate") {
    e.respondWith(caches.match("index.html").then(function (hit) {
      return hit || fetch(req);
    }));
    return;
  }
  if (/\/atlas\/[^/]+\.glb$/.test(new URL(req.url).pathname)) {
    e.respondWith(caches.open(MODELES).then(function (c) {
      return c.match(req, { ignoreSearch: true }).then(function (hit) {
        return hit || fetch(req).then(function (r) { if (r.ok) c.put(req, r.clone()); return r; });
      });
    }));
    return;
  }
  e.respondWith(caches.match(req, { ignoreSearch: true }).then(function (hit) { return hit || fetch(req); }));
});
