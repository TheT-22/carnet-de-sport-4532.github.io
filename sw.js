/* Service worker : met l'application en cache pour l'utiliser sans réseau.
   Il ne met en cache que les fichiers de l'application, jamais les données de l'utilisateur. */
var CACHE = "carnet-muscu-1.31.0";
/* Le corps en 3D (8 Mo) a son propre cache : il ne se retélécharge pas à chaque mise à jour de l'application. */
var MODELES = "carnet-atlas-modeles-1";
var GLB = ["atlas/muscles.glb", "atlas/squelette.glb"];
var FILES = ["./", "index.html", "styles.css", "app.js", "manifest.webmanifest",
  "fonts/archivo-latin-wdth-normal.woff2", "icons/icon-192.png", "icons/icon-512.png", "icons/apple-touch-icon.png", "icons/icon-maskable-512.png",
  "atlas/atlas.js", "atlas/muscles.json", "atlas/fiches.json", "atlas/faisceaux.json", "atlas/exmap.json"]
  /* Images des étirements et de la mobilité */
  .concat(["et-adduct", "et-avbras", "et-dorsal", "et-epaule", "et-fessiers", "et-flech", "et-ischio", "et-mollets", "et-pecs", "et-quadri", "et-rotation", "et-trapeze", "mo-9090-1", "mo-9090-2", "mo-adduct-1", "mo-adduct-2", "mo-aiguille-1", "mo-aiguille-2", "mo-chat-1", "mo-chat-2", "mo-cheville-1", "mo-cheville-2", "mo-fente-1", "mo-fente-2", "mo-livre-1", "mo-livre-2", "mo-mur-1", "mo-mur-2", "mo-squat-1", "mo-squat-2"].map(function (n) { return "souplesse/" + n + ".webp"; }));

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
